// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=kickoff|play|goal|fulltime (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?autoplay=1 lets the AI drive the home
// team too, for hands-free play-testing.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_PLAY, snapshot, stepWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_SWITCH, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { aiDecide } from './ai.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;
const BEST_KEY = 'ember-coast-cup-best-margin';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const autoplay = params.get('autoplay') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}
function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best margin then lasts this visit only.
  }
}

/** The autopilot's input when ?autoplay=1: the AI drives the home team. */
function autoplayInput() {
  const human = world.controlled;
  if (!human || world.phase !== PHASE_PLAY) return { dir: { x: 0, y: 0 } };
  const decision = aiDecide(human, world);
  if (decision.shoot) {
    world.charge = decision.shoot.power;
    world.charging = true;
    return { dir: { x: 0, y: 0 }, shootReleased: true };
  }
  if (decision.pass) return { dir: { x: 0, y: 0 }, passPressed: true };
  if (decision.tackle) return { dir: { x: decision.x, y: decision.y }, slidePressed: true };
  const mag = Math.hypot(decision.x, decision.y) || 1;
  return { dir: { x: decision.x / mag, y: decision.y / mag }, sprint: !!decision.sprint };
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, 0, performance.now());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastPhase = world.phase;
  let lastScoreHome = 0;
  let lastScoreAway = 0;
  let restarts = 0;
  let frameActions = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    // A fresh match on a fresh seed, so no two matches play the same.
    restarts += 1;
    const fresh = createWorld(createRandom((seed + restarts * 7919) >>> 0));
    Object.assign(world, fresh);
    accumulator = 0;
    screen = SCREEN_PLAY;
    lastPhase = world.phase;
    audio.unlock();
    audio.whistle(false);
    announce('Playing. Ember Rovers kick off.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const margin = world.score.home - world.score.away;
    if (margin > best) {
      best = margin;
      saveBest(best);
    }
    audio.whistle(true);
    announce(`Full time. Ember ${world.score.home}, Tide ${world.score.away}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    frameActions = actions;
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (screen === SCREEN_PAUSED) return;
    const frameInput = autoplay
      ? autoplayInput()
      : {
          dir: input.direction(),
          sprint: input.sprint,
          shootHeld: input.shootHeld,
          shootReleased: input.takeShootRelease(),
          passPressed: input.takePass(),
          slidePressed: input.takeSlide(),
          switchPressed: !!(frameActions & ACTION_SWITCH),
          mouseClick: input.takeMouseClick(),
        };
    stepWorld(world, STEP, frameInput);
    // Sound follows the match: whistle at the breaks, cheer at a goal.
    if (world.phase !== lastPhase) {
      if (world.phase === PHASE_GOAL) audio.cheer();
      if (world.phase === PHASE_HALFTIME) audio.whistle(true);
      if (world.phase === PHASE_FULLTIME) endGame();
      lastPhase = world.phase;
    }
    if (world.score.home !== lastScoreHome || world.score.away !== lastScoreAway) {
      lastScoreHome = world.score.home;
      lastScoreAway = world.score.away;
    }
    audio.setCrowd(world.crowd);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_OVER) {
      while (accumulator >= STEP && (screen === SCREEN_PLAY || screen === SCREEN_TITLE)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, now);
  }

  // Clicking the title or the full-time panel starts (or restarts) the match.
  canvas.addEventListener('mousedown', () => {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
  });

  // The play-test hook: state, score and clock for scripted checks.
  window.__emberCup = () => ({
    screen,
    ...snapshot(world),
    seed,
    autoplay,
  });
  window.__emberCup.start = startGame;

  announce('Ember Coast Cup. Press Enter to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
