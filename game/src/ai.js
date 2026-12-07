// The AI brain: teammates hold shape and make runs, opponents press and mark,
// keepers hold their line and dive at shots. The same brain steers the away team
// in a real match and the home team in the screenshot autopilot.
import { GOAL, PITCH, PLAYER } from './config.js';
import { clamp, distanceTo, length } from './random.js';
import { anchorFor } from './teams.js';

function goalX(team, attacksRight) {
  const attacks = (team === 'home') === attacksRight;
  return attacks ? PITCH.x + PITCH.width : PITCH.x;
}
function ownGoalX(team, attacksRight) {
  const attacks = (team === 'home') === attacksRight;
  return attacks ? PITCH.x : PITCH.x + PITCH.width;
}
function goalCentreY() {
  return PITCH.y + PITCH.height / 2;
}

/** Keeper positioning: shuffle along the line between ball and goal centre. */
export function keeperSteer(player, ball, attacksRight) {
  // A team defends the goal opposite to the one it attacks.
  const defendsLeft = (player.team === 'home') === attacksRight;
  const lineX = defendsLeft ? PITCH.x + 26 : PITCH.x + PITCH.width - 26;
  const targetY = clamp(
    goalCentreY() + (ball.y - goalCentreY()) * 0.32,
    PITCH.y + 70,
    PITCH.y + PITCH.height - 70,
  );
  return { x: (lineX - player.x) * 2.2, y: (targetY - player.y) * 3 };
}

/**
 * Decide what an AI-controlled player does this step. Returns steering plus
 * intents the world acts on: {x, y, sprint, shoot, pass, tackle}.
 */
export function aiDecide(player, world) {
  const { ball, teams, attacksRight } = world;
  const myTeam = teams[player.team];
  const otherTeam = teams[player.team === 'home' ? 'away' : 'home'];
  const myGoal = goalX(player.team, attacksRight);
  const distBall = distanceTo(player.x, player.y, ball.x, ball.y);
  const carrier = world.carrier;
  const myTeamHasBall = carrier && carrier.team === player.team;

  // --- Keeper: hold the line, dive when a fast ball comes at the goal. ---
  if (player.role === 'keeper') {
    const steer = keeperSteer(player, ball, attacksRight);
    const centreX = PITCH.x + PITCH.width / 2;
    const ownLeft = ownGoalX(player.team, attacksRight) === PITCH.x;
    const ballComing = ownLeft
      ? ball.vx < -260 && ball.x < centreX
      : ball.vx > 260 && ball.x > centreX;
    if (ballComing && distBall < 200 && ball.z < 40) {
      return { x: 0, y: clamp(ball.y - player.y, -1, 1) * 2.4, sprint: true, dive: true };
    }
    return { ...steer, sprint: false };
  }

  // --- Ball carrier: dribble at goal, pass when pressed, shoot in range. ---
  if (carrier === player) {
    const goalY = goalCentreY() + (player.y < goalCentreY() ? -34 : 34);
    const distGoal = distanceTo(player.x, player.y, myGoal, goalCentreY());
    const nearestFoe = nearestOf(otherTeam, player.x, player.y);
    const pressed = nearestFoe && distanceTo(player.x, player.y, nearestFoe.x, nearestFoe.y) < 64;
    if (distGoal < 320 && Math.abs(ball.z) < 2) {
      return { x: 0, y: 0, shoot: { power: 0.62 + Math.min(0.3, (250 - distGoal) / 600), tx: myGoal, ty: goalY } };
    }
    if (pressed && world.time - (player.lastPassAt ?? -9) > 1.4) {
      const mate = bestPassTarget(player, myTeam, myGoal);
      if (mate) return { x: 0, y: 0, pass: mate };
    }
    // Dribble: toward goal, but swing wide of the nearest defender.
    let tx = myGoal;
    let ty = goalCentreY();
    if (nearestFoe) {
      const away = Math.atan2(player.y - nearestFoe.y, player.x - nearestFoe.x);
      tx = player.x + Math.cos(away) * 60 + (myGoal - player.x) * 0.4;
      ty = player.y + Math.sin(away) * 60;
    }
    return { x: tx - player.x, y: ty - player.y, sprint: distGoal > 320 };
  }

  // --- Teammates of the carrier: push up, offer a lane, stay onside of shape. ---
  if (myTeamHasBall) {
    const anchor = anchorFor(player, ball.x);
    const forward = (player.team === 'home') === attacksRight ? 1 : -1;
    const tx = anchor.x + forward * 70;
    const ty = anchor.y + (player.role === 'striker' ? (ball.y > goalCentreY() ? -70 : 70) * 0.4 : 0);
    const dx = tx - player.x;
    const dy = ty - player.y;
    if (length(dx, dy) < 24) return { x: 0, y: 0 };
    return { x: dx, y: dy, sprint: false };
  }

  // --- Defending: nearest outfielder presses the ball, the rest mark goal-side. ---
  const outfield = myTeam.filter((p) => p.role !== 'keeper');
  const presser = nearestOf(outfield, ball.x, ball.y);
  if (presser === player) {
    const dx = ball.x - player.x;
    const dy = ball.y - player.y;
    const tackle = distBall < 24 && world.time - (player.lastTackleAt ?? -9) > 1;
    return { x: dx, y: dy, sprint: distBall > 90, tackle };
  }
  const anchor = anchorFor(player, ball.x);
  const gx = ownGoalX(player.team, attacksRight);
  const tx = anchor.x * 0.6 + gx * 0.18 + ball.x * 0.22;
  const ty = anchor.y * 0.6 + goalCentreY() * 0.12 + ball.y * 0.28;
  const dx = tx - player.x;
  const dy = ty - player.y;
  if (length(dx, dy) < 20) return { x: 0, y: 0 };
  return { x: dx, y: dy, sprint: false };
}

export function nearestOf(players, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    const d = distanceTo(player.x, player.y, x, y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

/** The teammate best placed to receive a pass in the carrier's facing direction. */
export function bestPassTarget(carrier, team, goalXPos) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of team) {
    if (mate === carrier || mate.role === 'keeper') continue;
    const dx = mate.x - carrier.x;
    const dy = mate.y - carrier.y;
    const d = length(dx, dy);
    if (d < 40 || d > 520) continue;
    const forward = (carrier.team === 'home' ? 1 : -1) * (goalXPos > carrier.x ? 1 : -1);
    const progress = (dx * Math.sign(goalXPos - carrier.x)) / d;
    const score = progress * 2 - d / 520 + (mate.role === 'striker' ? 0.25 : 0);
    void forward;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Keeper dive: a burst toward the ball's line when a shot is on its way. */
export function keeperDiveSpeed() {
  return PLAYER.sprintSpeed * 1.35;
}
