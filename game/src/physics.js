// Ball and player physics: a loose ball with momentum, friction, lift and curl,
// never glued to a player's feet (the Sensible Soccer lesson: the ball is an
// actor of its own, so defenders can win it by running into it).
import { BALL, GOAL, PITCH, PLAYER } from './config.js';
import { clamp, length } from './random.js';

export function createBall(x, y) {
  return {
    x, y, z: 0,
    vx: 0, vy: 0, vz: 0,
    spin: 0, // curl applied while the ball flies (aftertouch)
    lastTouch: null, // 'home' | 'away' | null
    rolling: true,
  };
}

/** One fixed step of ball motion: friction, curl, posts, lines and goals. */
export function stepBall(ball, dt) {
  // Aftertouch: while the ball flies, spin bends its path.
  if (ball.spin !== 0 && (Math.abs(ball.vx) > 40 || Math.abs(ball.vy) > 40)) {
    const speed = length(ball.vx, ball.vy);
    const nx = -ball.vy / speed;
    const ny = ball.vx / speed;
    ball.vx += nx * ball.spin * speed * dt * 0.55;
    ball.vy += ny * ball.spin * speed * dt * 0.55;
    ball.spin *= Math.pow(0.35, dt);
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const drag = Math.exp(-BALL.friction * dt);
  ball.vx *= drag;
  ball.vy *= drag;
  if (Math.abs(ball.vx) < 4) ball.vx = 0;
  if (Math.abs(ball.vy) < 4) ball.vy = 0;

  // Lift: the ball rises on a shot, then falls back to the grass.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= 520 * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  ball.rolling = ball.z < 2;
  return ball;
}

export function goalMouthTop() {
  return PITCH.y + (PITCH.height - GOAL.mouth) / 2;
}
export function goalMouthBottom() {
  return goalMouthTop() + GOAL.mouth;
}
export function inMouth(y) {
  return y >= goalMouthTop() && y <= goalMouthBottom();
}

/**
 * Keep the ball inside the pitch. Returns 'goal-home' | 'goal-away' when it
 * crosses a goal line inside the mouth and under the bar, 'out' when it leaves
 * anywhere else, or null while play continues. Posts bounce the ball back.
 */
export function containBall(ball) {
  const r = BALL.radius;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  if (ball.y < top + r) {
    ball.y = top + r;
    ball.vy = Math.abs(ball.vy) * BALL.bounce;
    return 'out';
  }
  if (ball.y > bottom - r) {
    ball.y = bottom - r;
    ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    return 'out';
  }
  if (ball.x < left - GOAL.depth) {
    // Behind the left goal line: a goal only inside the mouth and under the bar.
    if (inMouth(ball.y) && ball.z < GOAL.crossbar) return 'goal-away';
    ball.x = left - GOAL.depth;
    ball.vx = Math.abs(ball.vx) * BALL.bounce;
    return 'out';
  }
  if (ball.x > right + GOAL.depth) {
    if (inMouth(ball.y) && ball.z < GOAL.crossbar) return 'goal-home';
    ball.x = right + GOAL.depth;
    ball.vx = -Math.abs(ball.vx) * BALL.bounce;
    return 'out';
  }
  // Goal posts: the ball bounces off the two posts of each goal.
  for (const gy of [goalMouthTop(), goalMouthBottom()]) {
    for (const gx of [left, right]) {
      const dx = ball.x - gx;
      const dy = ball.y - gy;
      const d = length(dx, dy);
      if (d < r + 4 && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        ball.x = gx + nx * (r + 4);
        ball.y = gy + ny * (r + 4);
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= 0.8;
          ball.vy *= 0.8;
        }
      }
    }
  }
  return null;
}

/** Move a player toward a steering target with acceleration and a speed cap. */
export function stepPlayer(player, dt, steerX, steerY, sprint) {
  const topSpeed = sprint && player.stamina > 1 ? PLAYER.sprintSpeed : PLAYER.maxSpeed;
  const mag = length(steerX, steerY);
  if (mag > 0.01) {
    const nx = steerX / mag;
    const ny = steerY / mag;
    player.vx += nx * PLAYER.accel * dt;
    player.vy += ny * PLAYER.accel * dt;
    player.faceX = nx;
    player.faceY = ny;
  }
  const speed = length(player.vx, player.vy);
  if (speed > topSpeed) {
    player.vx = (player.vx / speed) * topSpeed;
    player.vy = (player.vy / speed) * topSpeed;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  // Players stay on the pitch (keepers may step a little into their goal).
  const minX = PITCH.x - (player.role === 'keeper' ? GOAL.depth - 4 : 0);
  const maxX = PITCH.x + PITCH.width + (player.role === 'keeper' ? GOAL.depth - 4 : 0);
  player.x = clamp(player.x, minX + PLAYER.radius, maxX - PLAYER.radius);
  player.y = clamp(player.y, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
  // Friction when no input: players stop instead of sliding forever.
  if (mag <= 0.01) {
    const f = Math.exp(-6 * dt);
    player.vx *= f;
    player.vy *= f;
  }
  if (sprint && mag > 0.01 && speed > PLAYER.maxSpeed * 0.9) {
    player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + PLAYER.staminaRegen * dt);
  }
  if (player.tackleCooldown > 0) player.tackleCooldown -= dt;
  if (player.slideTimer > 0) player.slideTimer -= dt;
  return player;
}

/** A loose ball is won by whichever player runs into it first. */
export function nearestPlayerToBall(players, ball) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    const d = length(player.x - ball.x, player.y - ball.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return { player: best, distance: bestDistance };
}
