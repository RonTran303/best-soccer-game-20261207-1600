// The match itself: kickoff, halves, goals, restarts, golden goal, full time.
// The world is pure simulation (no DOM, no sound): the renderer paints it, the
// input feeds it, and the screenshot autopilot and the headless tests drive it.
import {
  BALL, CELEBRATE_SECONDS, COLOURS, GOAL, HALFTIME_SECONDS, HALF_SECONDS,
  PITCH, PLAYER, RESTART_SECONDS, STEP, TEAMS,
} from './config.js';
import { clamp, distanceTo, length } from './random.js';
import { createBall, containBall, goalMouthBottom, goalMouthTop, inMouth, nearestPlayerToBall, stepBall, stepPlayer } from './physics.js';
import { aiDecide, bestPassTarget, keeperDiveSpeed, nearestOf } from './ai.js';
import { createRandom, pickRandom } from './random.js';
import { createTeams } from './teams.js';

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_RESTART = 'restart';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

const GOAL_LINES = [
  'GOAL! {scorer} smashes it in for {team}!',
  'GOAL! {scorer} finds the top corner!',
  'GOAL! The crowd erupts as {scorer} scores!',
  'GOAL! {scorer} curls it past the keeper!',
];
const SAVE_LINES = [
  '{keeper} gets a strong hand to it!',
  'What a save by {keeper}!',
  '{keeper} dives full stretch to keep it out!',
];

export function createWorld(random) {
  const state = {
    random,
    time: 0, // real seconds of play (not counting stoppages)
    phase: PHASE_KICKOFF,
    phaseTimer: 1.4,
    half: 1,
    attacksRight: true, // home attacks right in the first half
    teams: createTeams(true),
    ball: createBall(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2),
    carrier: null,
    controlled: null, // the home player the human drives
    score: { home: 0, away: 0 },
    stats: {
      home: { shots: 0, passes: 0, tackles: 0 },
      away: { shots: 0, passes: 0, tackles: 0 },
    },
    goldenGoal: false,
    lastEvent: 'Welcome to Ember Coast — kickoff under the lights.',
    lastGoal: null,
    crowd: 0.25, // 0 calm .. 1 roaring
    charge: 0, // shot power 0..1 while the human holds the button
    charging: false,
    particles: [],
    events: [], // {time, text} commentary log
    seed: 0,
  };
  state.teams.home[4].hasBall = true;
  state.carrier = state.teams.home[4];
  state.controlled = state.teams.home[4];
  return state;
}

function goalCentreY() {
  return PITCH.y + PITCH.height / 2;
}
function attackGoalX(team, attacksRight) {
  return (team === 'home') === attacksRight ? PITCH.x + PITCH.width : PITCH.x;
}
function ownGoalX(team, attacksRight) {
  return (team === 'home') === attacksRight ? PITCH.x : PITCH.x + PITCH.width;
}

function say(world, text) {
  world.lastEvent = text;
  world.events.push({ time: world.time, text });
  if (world.events.length > 40) world.events.shift();
}

function burst(world, x, y, colour, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const angle = world.random() * Math.PI * 2;
    const v = speed * (0.4 + world.random() * 0.8);
    world.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 60,
      life: 0.7 + world.random() * 0.7, max: 1.4, colour,
      size: 2 + world.random() * 3,
    });
  }
}

/** Reset both teams to their kickoff shape; `kickingOff` takes the ball. */
export function resetKickoff(world, kickingOff) {
  world.teams = createTeams(world.attacksRight);
  const cx = PITCH.x + PITCH.width / 2;
  const cy = goalCentreY();
  world.ball = createBall(cx, cy);
  const striker = world.teams[kickingOff][4];
  const dir = (kickingOff === 'home') === world.attacksRight ? 1 : -1;
  striker.x = cx - dir * 16;
  striker.y = cy;
  striker.faceX = dir;
  striker.faceY = 0;
  striker.hasBall = true;
  world.carrier = striker;
  world.controlled = kickingOff === 'home' ? striker : world.teams.home[3];
  world.charge = 0;
  world.charging = false;
}

/** Kick the ball from `player` toward (tx, ty) with speed and optional lift. */
export function kickBall(world, player, tx, ty, speed, lift, curl) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = length(dx, dy) || 1;
  const ball = world.ball;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = lift;
  ball.spin = curl || 0;
  ball.lastTouch = player.team;
  ball.lastKicker = player;
  world.aftertouch = 0;
  ball.x = player.x + (dx / d) * 16;
  ball.y = player.y + (dy / d) * 16;
  player.hasBall = false;
  world.carrier = null;
  world.charge = 0;
  world.charging = false;
}

function passBall(world, player) {
  const team = world.teams[player.team];
  const goalX = attackGoalX(player.team, world.attacksRight);
  const mate = bestPassTarget(player, team, goalX);
  if (!mate) return false;
  const lead = 0.12;
  const tx = mate.x + mate.vx * lead;
  const ty = mate.y + mate.vy * lead;
  const dist = distanceTo(player.x, player.y, tx, ty);
  kickBall(world, player, tx, ty, clamp(340 + dist * 0.45, 380, 560), 0, 0);
  world.stats[player.team].passes += 1;
  player.lastPassAt = world.time;
  return true;
}

function shootBall(world, player, power, aimX, aimY) {
  const goalX = attackGoalX(player.team, world.attacksRight);
  const cy = goalCentreY();
  // Aim inside the mouth: near post, far post, or the corner the aim favours.
  const tx = aimX !== null && aimX !== undefined ? aimX : goalX;
  const ty = aimY !== null && aimY !== undefined ? aimY : cy + (player.y < cy ? -38 : 38);
  const mouthY = clamp(ty, goalMouthTop() + 8, goalMouthBottom() - 8);
  const speed = 430 + power * 560;
  const lift = power > 0.55 ? 90 + power * 160 : 0;
  const curl = world.aftertouch || 0;
  kickBall(world, player, goalX, mouthY, speed, lift, curl);
  void tx;
  world.stats[player.team].shots += 1;
  say(world, `${player.name} shoots!`);
  world.crowd = Math.min(1, world.crowd + 0.15);
}

/** A slide tackle: lunge, and steal the ball if the carrier is caught. */
function slideTackle(world, player, dirX, dirY) {
  if (player.tackleCooldown > 0 || player.slideTimer > 0) return;
  player.slideTimer = PLAYER.tackleTime;
  player.tackleCooldown = PLAYER.tackleCooldown;
  player.lastTackleAt = world.time;
  const mag = length(dirX, dirY) || 1;
  player.vx = (dirX / mag) * PLAYER.tackleSpeed;
  player.vy = (dirY / mag) * PLAYER.tackleSpeed;
  world.stats[player.team].tackles += 1;
  const carrier = world.carrier;
  if (carrier && carrier.team !== player.team) {
    const d = distanceTo(player.x, player.y, carrier.x, carrier.y);
    if (d < 26) {
      // Won cleanly: the ball pops loose for anyone to chase.
      const ball = world.ball;
      ball.vx = (ball.x - carrier.x) * 4 + (world.random() - 0.5) * 160;
      ball.vy = (ball.y - carrier.y) * 4 + (world.random() - 0.5) * 160;
      carrier.hasBall = false;
      world.carrier = null;
      say(world, `${player.name} wins it with a sliding tackle!`);
    }
  }
}

/** Whoever runs into a loose ball takes it; a teammate traps a fast pass first. */
function claimBall(world) {
  const ball = world.ball;
  if (world.carrier) return;
  if (ball.z > 10) return;
  const all = [...world.teams.home, ...world.teams.away];
  const { player, distance } = nearestPlayerToBall(all, ball);
  if (!player || distance >= 24) return;
  const speed = length(ball.vx, ball.vy);
  // Trapping: a ball arriving at a player's feet is killed, then claimed.
  if (speed >= 380 && speed < 620) {
    ball.vx *= 0.22;
    ball.vy *= 0.22;
    return;
  }
  if (speed > 380) return;
  player.hasBall = true;
  world.carrier = player;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.z = 0;
  if (player.team === 'home') world.controlled = player;
  // A keeper who gathers it clears upfield at once.
  if (player.role === 'keeper') {
    const mate = nearestOf(world.teams[player.team].filter((p) => p.role === 'defender'), ball.x, ball.y);
    if (mate) {
      kickBall(world, player, mate.x, mate.y, 520, 60, 0);
      say(world, `${player.name} claims it and clears.`);
    }
  }
}

function dribbleBall(world) {
  const carrier = world.carrier;
  if (!carrier) return;
  const ball = world.ball;
  ball.x = carrier.x + carrier.faceX * 15;
  ball.y = carrier.y + carrier.faceY * 15;
  ball.z = 0;
  ball.vx = carrier.vx;
  ball.vy = carrier.vy;
}

function switchControl(world) {
  if (!world.carrier || world.carrier.team !== 'home') {
    const outfield = world.teams.home.filter((p) => p.role !== 'keeper');
    const nearest = nearestOf(outfield, world.ball.x, world.ball.y);
    if (nearest) world.controlled = nearest;
  } else {
    world.controlled = world.carrier;
  }
}

function cycleControl(world) {
  const outfield = world.teams.home.filter((p) => p.role !== 'keeper');
  outfield.sort((a, b) => distanceTo(a.x, a.y, world.ball.x, world.ball.y) - distanceTo(b.x, b.y, world.ball.x, world.ball.y));
  const index = outfield.indexOf(world.controlled);
  world.controlled = outfield[(index + 1) % outfield.length];
}

/** Aim for the human's shot: mouse click, else movement, else facing, else goal. */
function humanAim(world, input) {
  if (input.mouseClick) return { x: input.mouseClick.x, y: input.mouseClick.y };
  if (input.dir && (input.dir.x !== 0 || input.dir.y !== 0)) {
    const p = world.controlled;
    return { x: p.x + input.dir.x * 200, y: p.y + input.dir.y * 200 };
  }
  return null;
}

function stepPlay(world, dt, input) {
  world.time += dt;
  world.crowd += (0.22 - world.crowd) * dt * 0.2;
  const ball = world.ball;

  // --- Human input on the controlled player. ---
  const human = world.controlled;
  const hasBall = world.carrier === human;
  let steerX = 0;
  let steerY = 0;
  let sprint = false;
  if (human && world.phase === PHASE_PLAY) {
    steerX = input.dir ? input.dir.x : 0;
    steerY = input.dir ? input.dir.y : 0;
    sprint = !!input.sprint;
    if (input.switchPressed) cycleControl(world);
    if (input.slidePressed && !hasBall) {
      slideTackle(world, human, steerX || human.faceX, steerY || human.faceY);
    }
    if (hasBall) {
      if (input.shootHeld) {
        world.charging = true;
        world.charge = Math.min(1, world.charge + dt / 0.9);
      } else if (world.charging && input.shootReleased) {
        const aim = humanAim(world, input);
        const goalX = attackGoalX('home', world.attacksRight);
        shootBall(world, human, Math.max(0.25, world.charge), aim ? aim.x : goalX, aim ? aim.y : null);
        world.charging = false;
      } else if (!input.shootHeld) {
        world.charging = false;
        world.charge = 0;
      }
      if (input.passPressed) passBall(world, human);
      if (input.mouseClick) {
        shootBall(world, human, 0.7, input.mouseClick.x, input.mouseClick.y);
      }
    } else if (input.mouseClick) {
      // Clicking the pitch while defending sends the controlled player there.
      human.clickTarget = { x: input.mouseClick.x, y: input.mouseClick.y, at: world.time };
    }
    // Aftertouch: steering while the shot flies bends it (Sensible Soccer's
    // signature move — the ball is already gone, the curl is still yours).
    if (!world.carrier && ball.lastTouch === 'home' && (steerX !== 0 || steerY !== 0)) {
      world.aftertouch = clamp((world.aftertouch || 0) + (steerX * -human.faceY + steerY * human.faceX) * dt * 2, -1, 1);
    }
    if (human.clickTarget && world.time - human.clickTarget.at < 1.2) {
      steerX = human.clickTarget.x - human.x;
      steerY = human.clickTarget.y - human.y;
      if (length(steerX, steerY) < 14) human.clickTarget = null;
    }
  }

  // --- Everyone moves. ---
  for (const key of ['home', 'away']) {
    for (const player of world.teams[key]) {
      if (player === human && world.phase === PHASE_PLAY) {
        stepPlayer(player, dt, steerX, steerY, sprint);
        continue;
      }
      const decision = aiDecide(player, world);
      if (decision.dive) {
        player.vx = 0;
        player.vy = clamp(decision.y, -1, 1) * keeperDiveSpeed();
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        player.y = clamp(player.y, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
        continue;
      }
      if (decision.shoot) {
        shootBall(world, player, decision.shoot.power, decision.shoot.tx, decision.shoot.ty);
        stepPlayer(player, dt, 0, 0, false);
        continue;
      }
      if (decision.pass) {
        const mate = decision.pass;
        kickBall(world, player, mate.x, mate.y, 540, 0, 0);
        world.stats[player.team].passes += 1;
        player.lastPassAt = world.time;
        stepPlayer(player, dt, 0, 0, false);
        continue;
      }
      if (decision.tackle) slideTackle(world, player, decision.x, decision.y);
      stepPlayer(player, dt, decision.x, decision.y, !!decision.sprint);
    }
  }

  // --- The ball. ---
  if (world.carrier) dribbleBall(world);
  else {
    // The human's aftertouch steers a flying ball: spin follows the stick.
    if (ball.lastTouch === 'home') ball.spin = (world.aftertouch || 0) * 1.5;
    stepBall(ball, dt);
  }
  claimBall(world);

  // Keeper save: a diving keeper in the path of a fast ball heading for
  // their goal knocks it away from the goal, never into it.
  if (!world.carrier) {
    for (const key of ['home', 'away']) {
      const keeper = world.teams[key][0];
      const d = distanceTo(keeper.x, keeper.y, ball.x, ball.y - ball.z);
      const speed = length(ball.vx, ball.vy);
      const defendsLeft = (key === 'home') === world.attacksRight;
      const headingForGoal = defendsLeft ? ball.vx < -200 : ball.vx > 200;
      if (d < 26 && ball.z < 40 && speed > 200 && headingForGoal) {
        const clearX = defendsLeft ? 1 : -1; // always away from the keeper's own goal
        ball.vx = clearX * 420 + (world.random() - 0.5) * 200;
        ball.vy = (ball.y - keeper.y) * 6;
        ball.vz = 60;
        ball.spin = 0;
        say(world, pickRandom(world.random, SAVE_LINES).replace('{keeper}', keeper.name));
        burst(world, ball.x, ball.y, '#ffffff', 8, 120);
        world.crowd = Math.min(1, world.crowd + 0.25);
      }
    }
  }

  const outcome = containBall(ball);
  if (outcome === 'goal-home' || outcome === 'goal-away') {
    const scoringTeam = outcome === 'goal-home' ? 'home' : 'away';
    world.score[scoringTeam] += 1;
    // The scorer is the player who struck it; when the ball went in off a
    // deflection, credit the nearest attacker so the banner names a person.
    let scorerName = null;
    if (ball.lastKicker && ball.lastKicker.team === scoringTeam) scorerName = ball.lastKicker.name;
    if (!scorerName) {
      const near = nearestOf(world.teams[scoringTeam].filter((p) => p.role !== 'keeper'), ball.x, ball.y);
      scorerName = near ? near.name : TEAMS[scoringTeam].name;
    }
    world.lastGoal = { team: scoringTeam, scorer: scorerName, at: world.time };
    say(world, pickRandom(world.random, GOAL_LINES).replace('{scorer}', scorerName).replace('{team}', TEAMS[scoringTeam].name));
    burst(world, ball.x, ball.y, COLOURS.gold, 90, 320);
    burst(world, ball.x, ball.y, TEAMS[scoringTeam].colour, 60, 260);
    world.crowd = 1;
    world.phase = PHASE_GOAL;
    world.phaseTimer = CELEBRATE_SECONDS;
    world.carrier = null;
    return;
  }
  if (outcome === 'out') {
    restartAfterOut(world);
    return;
  }

  // --- Clock: half-time, full time, golden goal. ---
  const halfEnd = world.half * HALF_SECONDS;
  if (!world.goldenGoal && world.time >= halfEnd) {
    if (world.half === 1) {
      world.phase = PHASE_HALFTIME;
      world.phaseTimer = HALFTIME_SECONDS;
      say(world, `Half-time: ${TEAMS.home.short} ${world.score.home} — ${world.score.away} ${TEAMS.away.short}. Second half coming up.`);
    } else if (world.score.home !== world.score.away) {
      endMatch(world);
    } else {
      world.goldenGoal = true;
      say(world, 'Full time, all square — GOLDEN GOAL! Next goal wins the cup.');
      world.crowd = 0.8;
    }
  }
  if (world.goldenGoal && world.phase === PHASE_GOAL) return;
}

function restartAfterOut(world) {
  const ball = world.ball;
  const lastTouch = ball.lastTouch || 'home';
  const other = lastTouch === 'home' ? 'away' : 'home';
  const cy = goalCentreY();
  let x = clamp(ball.x, PITCH.x + 20, PITCH.x + PITCH.width - 20);
  let y = clamp(ball.y, PITCH.y + 20, PITCH.y + PITCH.height - 20);
  let taker = other;
  if (ball.x <= PITCH.x + 4 || ball.x >= PITCH.x + PITCH.width - 4) {
    // Over a goal line outside the mouth: goal kick, or a corner.
    const attackedLeft = ball.x <= PITCH.x + 4;
    const attackedX = attackedLeft ? PITCH.x : PITCH.x + PITCH.width;
    const attacking = attackGoalX('home', world.attacksRight) === attackedX ? 'home' : 'away';
    if (lastTouch === attacking) {
      taker = lastTouch === 'home' ? 'away' : 'home'; // goal kick for the defenders
      x = attackedLeft ? PITCH.x + 130 : PITCH.x + PITCH.width - 130;
      y = cy + (ball.y < cy ? -150 : 150);
      say(world, 'Goal kick.');
    } else {
      taker = attacking; // corner for the attackers
      x = attackedLeft ? PITCH.x + 16 : PITCH.x + PITCH.width - 16;
      y = ball.y < cy ? PITCH.y + 16 : PITCH.y + PITCH.height - 16;
      say(world, 'Corner!');
    }
  } else {
    say(world, 'Throw-in.');
  }
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  const takerPlayer = nearestOf(world.teams[taker].filter((p) => p.role !== 'keeper'), x, y);
  if (takerPlayer) {
    takerPlayer.x = clamp(x + (taker === 'home' ? -24 : 24), PITCH.x + 12, PITCH.x + PITCH.width - 12);
    takerPlayer.y = clamp(y, PITCH.y + 12, PITCH.y + PITCH.height - 12);
    takerPlayer.hasBall = true;
    world.carrier = takerPlayer;
    if (taker === 'home') world.controlled = takerPlayer;
  }
  world.phase = PHASE_RESTART;
  world.phaseTimer = RESTART_SECONDS;
}

function endMatch(world) {
  world.phase = PHASE_FULLTIME;
  world.phaseTimer = 0;
  const winner = world.score.home > world.score.away ? 'home' : world.score.home < world.score.away ? 'away' : null;
  say(world, winner
    ? `Full time! ${TEAMS[winner].name} win the Ember Coast Cup ${world.score.home}—${world.score.away}!`
    : `Full time! It ends ${world.score.home}—${world.score.away} — honours even.`);
  world.crowd = 0.9;
}

export function clockText(world) {
  if (world.goldenGoal) {
    const extra = Math.floor((world.time - 2 * HALF_SECONDS) * 0.6);
    return `90:00+${String(extra).padStart(2, '0')}`;
  }
  const shown = world.half === 1
    ? Math.min(world.time, HALF_SECONDS) * 0.6
    : 45 + Math.min(world.time - HALF_SECONDS, HALF_SECONDS) * 0.6;
  const minutes = Math.floor(shown);
  const seconds = Math.floor((shown - minutes) * 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** One fixed step. `input` may be empty (autopilot / tests pass their own). */
export function stepWorld(world, dt, input = {}) {
  // Particles always animate.
  for (const p of world.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
    p.life -= dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);

  if (world.phase === PHASE_KICKOFF) {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.phase = PHASE_PLAY;
      say(world, world.half === 1 ? 'Kickoff! Ember Rovers get us going.' : 'Second half underway!');
    }
    return;
  }
  if (world.phase === PHASE_GOAL) {
    world.phaseTimer -= dt;
    // The scorer's teammates run to celebrate; the ball stays in the net.
    for (const key of ['home', 'away']) {
      for (const player of world.teams[key]) {
        const target = key === world.lastGoal.team ? world.ball : { x: player.homeX, y: player.homeY };
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        if (length(dx, dy) > 30) stepPlayer(player, dt, dx, dy, false);
      }
    }
    if (world.phaseTimer <= 0) {
      if (world.goldenGoal) {
        endMatch(world);
        return;
      }
      const conceder = world.lastGoal.team === 'home' ? 'away' : 'home';
      resetKickoff(world, conceder);
      world.phase = PHASE_KICKOFF;
      world.phaseTimer = 1.2;
    }
    return;
  }
  if (world.phase === PHASE_RESTART) {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) world.phase = PHASE_PLAY;
    return;
  }
  if (world.phase === PHASE_HALFTIME) {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.half = 2;
      world.attacksRight = !world.attacksRight;
      resetKickoff(world, 'away');
      world.phase = PHASE_KICKOFF;
      world.phaseTimer = 1.2;
      say(world, 'Second half — the teams swap ends.');
    }
    return;
  }
  if (world.phase === PHASE_FULLTIME) return;
  stepPlay(world, dt, input);
}

export function stepWorldFixed(world, steps, inputFor) {
  for (let i = 0; i < steps; i += 1) {
    stepWorld(world, STEP, inputFor ? inputFor(world, i) : {});
  }
}

/** A small snapshot for the renderer and for play-test assertions. */
export function snapshot(world) {
  return {
    phase: world.phase,
    half: world.half,
    score: { ...world.score },
    clock: clockText(world),
    time: world.time,
    goldenGoal: world.goldenGoal,
    ball: { x: world.ball.x, y: world.ball.y, z: world.ball.z },
    carrier: world.carrier ? { team: world.carrier.team, name: world.carrier.name } : null,
    controlled: world.controlled ? { team: world.controlled.team, name: world.controlled.name } : null,
    lastEvent: world.lastEvent,
    stats: JSON.parse(JSON.stringify(world.stats)),
  };
}
