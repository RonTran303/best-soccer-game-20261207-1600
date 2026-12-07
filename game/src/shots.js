// The screenshot scenes behind ?shot=kickoff|play|goal|fulltime. Each one plays
// the real rules forward from a fresh world for a fixed number of steps, steered
// by the same AI brain that plays the away team — so every frame is what a real
// match looks like, and the same seed always gives the same frame.
import { STEP } from './config.js';
import { aiDecide } from './ai.js';
import { createWorld, stepWorld } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** The autopilot's input for one step: the AI drives the home team too. */
function autopilotInput(world) {
  const human = world.controlled;
  if (!human || world.phase !== 'play') return { dir: { x: 0, y: 0 } };
  const decision = aiDecide(human, world);
  if (decision.shoot) {
    return {
      dir: { x: 0, y: 0 },
      shootHeld: false,
      shootReleased: true,
      // The shot is struck by the world step itself; give it a fixed power.
      __shot: decision.shoot,
    };
  }
  if (decision.pass) return { dir: { x: 0, y: 0 }, passPressed: true };
  if (decision.tackle) return { dir: { x: decision.x, y: decision.y }, slidePressed: true };
  const mag = Math.hypot(decision.x, decision.y) || 1;
  return {
    dir: { x: decision.x / mag, y: decision.y / mag },
    sprint: !!decision.sprint,
  };
}

/** Run the world forward `seconds`, letting the autopilot drive the home team. */
function simulate(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = autopilotInput(world);
    if (input.__shot && world.carrier === world.controlled) {
      // The AI chose a shot: charge it to the AI's power, then release.
      world.charge = input.__shot.power;
      world.charging = true;
      stepWorld(world, STEP, { dir: { x: 0, y: 0 }, shootReleased: true });
      continue;
    }
    stepWorld(world, STEP, input);
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * kickoff: the title over the lined-up teams. play: open play, ball travelling.
 * goal: frozen just after a goal, banner up. fulltime: the result screen.
 */
export function stageShot(name, world) {
  const fresh = createWorld(world.random);
  Object.assign(world, fresh);
  if (name === 'play') {
    simulate(world, 26);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    // Play until someone scores (or two minutes pass), then hold the banner.
    for (let t = 0; t < 150; t += 1) {
      simulate(world, 1);
      if (world.phase === 'goal') {
        stepWorld(world, STEP, {});
        return { screen: SCREEN_PLAY };
      }
      if (world.phase === 'fulltime') break;
    }
    // No goal came: fall back to open play rather than an empty frame.
    return { screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    // Play the whole match out, fast, then show the result.
    for (let t = 0; t < 260; t += 1) {
      simulate(world, 1);
      if (world.phase === 'fulltime') break;
    }
    if (world.phase !== 'fulltime') {
      // Force the whistle on a draw so the scene always shows an ending.
      world.score.home += 1;
      world.phase = 'fulltime';
    }
    return { screen: SCREEN_OVER };
  }
  simulate(world, 0);
  return { screen: SCREEN_TITLE };
}
