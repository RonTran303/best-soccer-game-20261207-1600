// Team shapes: where each player stands at kickoff and where they drift back to.
// Home attacks right in the first half, away attacks left; the sides swap after
// half-time, like a real match. Formations are 1 keeper, 2 defenders, 1 midfield,
// 1 striker — small enough to read at a glance, big enough to pass around.
import { PITCH, SQUADS } from './config.js';

function formationSpots(attacksRight) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  const w = PITCH.width;
  const h = PITCH.height;
  const dir = attacksRight ? 1 : -1;
  const side = (fraction) => cx + dir * (fraction - 0.5) * w;
  return [
    { x: side(0.04), y: cy, role: 'keeper' },
    { x: side(0.26), y: cy - h * 0.24, role: 'defender' },
    { x: side(0.26), y: cy + h * 0.24, role: 'defender' },
    { x: side(0.48), y: cy, role: 'midfield' },
    { x: side(0.68), y: cy, role: 'striker' },
  ];
}

/** Build both teams for a kickoff: `homeAttacksRight` flips after half-time. */
export function createTeams(homeAttacksRight) {
  const teams = {};
  for (const key of ['home', 'away']) {
    const attacksRight = key === 'home' ? homeAttacksRight : !homeAttacksRight;
    const spots = formationSpots(attacksRight);
    teams[key] = SQUADS[key].map((member, index) => ({
      team: key,
      name: member.name,
      number: member.number,
      role: member.role,
      x: spots[index].x,
      y: spots[index].y,
      homeX: spots[index].x,
      homeY: spots[index].y,
      vx: 0,
      vy: 0,
      faceX: attacksRight ? 1 : -1,
      faceY: 0,
      stamina: 100,
      tackleCooldown: 0,
      slideTimer: 0,
      hasBall: false,
    }));
  }
  return teams;
}

/** The spot a player drifts back toward when the ball is far away. */
export function anchorFor(player, ballX) {
  const shift = (ballX - (PITCH.x + PITCH.width / 2)) * 0.22;
  return { x: player.homeX + shift * 0.55, y: player.homeY };
}
