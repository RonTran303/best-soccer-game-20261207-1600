// Drawing only: the world's state and the current screen in, pixels out. The
// canvas is a fixed 1280x720: stands with a living crowd around a striped,
// floodlit pitch, two goals with nets, readable kits with numbers, a ball that
// reads at speed (shadow, trail, lift), and a scoreboard with a clock.
import { COLOURS, GOAL, PITCH, TEAMS, VIEW } from './config.js';
import { clamp } from './random.js';
import { goalMouthBottom, goalMouthTop } from './physics.js';
import { clockText } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLOURS = ['#f8f9fa', '#ffd43b', '#ff8787', '#69db7c', '#74c0fc', '#e599f7', '#ffa94d'];
const KIT_NUMBERS = true;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const crowdDots = [];
  // The crowd: fixed dots in the stands, each with a phase for the wave.
  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 520; i += 1) {
    const band = i % 4;
    let x = 0;
    let y = 0;
    if (band === 0) { x = 8 + rnd() * (PITCH.x - 20); y = 60 + rnd() * (VIEW.height - 130); }
    else if (band === 1) { x = PITCH.x + PITCH.width + 12 + rnd() * (VIEW.width - PITCH.x - PITCH.width - 24); y = 60 + rnd() * (VIEW.height - 130); }
    else if (band === 2) { x = 8 + rnd() * (VIEW.width - 16); y = 58 + rnd() * 26; }
    else { x = 8 + rnd() * (VIEW.width - 16); y = VIEW.height - 34 + rnd() * 26; }
    crowdDots.push({ x, y, colour: CROWD_COLOURS[i % CROWD_COLOURS.length], phase: rnd() * Math.PI * 2, jump: 0 });
  }

  function drawStands(world, now) {
    ctx.fillStyle = COLOURS.stand;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = COLOURS.standDark;
    ctx.fillRect(0, 0, VIEW.width, 54);
    // Floodlight glow in the corners.
    const glow = ctx.createRadialGradient(60, 60, 10, 60, 60, 260);
    glow.addColorStop(0, 'rgba(255,244,180,0.20)');
    glow.addColorStop(1, 'rgba(255,244,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 320, 320);
    const glow2 = ctx.createRadialGradient(VIEW.width - 60, 60, 10, VIEW.width - 60, 60, 260);
    glow2.addColorStop(0, 'rgba(255,244,180,0.20)');
    glow2.addColorStop(1, 'rgba(255,244,180,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(VIEW.width - 320, 0, 320, 320);
    // The crowd, waving when the crowd level is high.
    const excitement = world ? world.crowd : 0.25;
    for (const dot of crowdDots) {
      const wave = excitement > 0.55 ? Math.sin(now / 130 + dot.phase + dot.x / 90) * 5 * excitement : 0;
      ctx.fillStyle = dot.colour;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(dot.x - 2, dot.y + wave - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawPitch() {
    const { x, y, width, height } = PITCH;
    // Mown stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? COLOURS.grassA : COLOURS.grassB;
      ctx.fillRect(x + (width / stripes) * i, y, width / stripes + 1, height);
    }
    ctx.strokeStyle = COLOURS.line;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(x + width / 2, y);
    ctx.lineTo(x + width / 2, y + height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = COLOURS.line;
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height / 2, 3, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(gx, gx + dir * 150), y + 96, 150, height - 192);
      ctx.strokeRect(Math.min(gx, gx + dir * 62), y + 176, 62, height - 352);
      ctx.beginPath();
      ctx.arc(gx + dir * 108, y + height / 2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(gx + dir * 108, y + height / 2, 52, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
      // Corner arcs: a quarter circle inside the pitch at each corner.
      const cornerX = side === 0 ? x : x + width;
      for (const cy of [y, y + height]) {
        const start = side === 0 ? (cy === y ? 0 : -Math.PI / 2) : (cy === y ? Math.PI / 2 : Math.PI);
        ctx.beginPath();
        ctx.arc(cornerX, cy, 12, start, start + Math.PI / 2);
        ctx.stroke();
      }
    }
  }

  function drawGoal(side) {
    const { x, y, width, height } = PITCH;
    const gx = side === 0 ? x : x + width;
    const dir = side === 0 ? -1 : 1;
    const top = goalMouthTop();
    const bottom = goalMouthBottom();
    // Net: a mesh box behind the line.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(gx, gx + dir * GOAL.depth), top, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const ny = top + (GOAL.mouth / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, ny);
      ctx.lineTo(gx + dir * GOAL.depth, ny);
      ctx.stroke();
    }
    for (let i = 0; i <= 3; i += 1) {
      const nx = gx + dir * (GOAL.depth / 3) * i;
      ctx.beginPath();
      ctx.moveTo(nx, top);
      ctx.lineTo(nx, bottom);
      ctx.stroke();
    }
    // Posts and crossbar, bright white so the mouth reads at a glance.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx, top);
    ctx.lineTo(gx + dir * GOAL.depth, top);
    ctx.lineTo(gx + dir * GOAL.depth, bottom);
    ctx.lineTo(gx, bottom);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gx, top, 4, 0, Math.PI * 2);
    ctx.arc(gx, bottom, 4, 0, Math.PI * 2);
    ctx.fill();
    void y;
    void height;
  }

  function drawPlayer(player, world, now) {
    const team = TEAMS[player.team];
    const sliding = player.slideTimer > 0;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 9, 11, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled-player ring.
    if (world.controlled === player && world.phase === 'play') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, 17 + Math.sin(now / 240) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y - 24);
      ctx.lineTo(player.x - 5, player.y - 31);
      ctx.lineTo(player.x + 5, player.y - 31);
      ctx.closePath();
      ctx.fill();
    }
    // Body: kit colour, darker shorts, head, number.
    ctx.save();
    ctx.translate(player.x, player.y);
    if (sliding) ctx.rotate(player.faceX >= 0 ? 0.5 : -0.5);
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(0, 4, 8, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath();
    ctx.arc(0, -3, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.trim;
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (KIT_NUMBERS) ctx.fillText(String(player.number), 0, 1.5);
    ctx.restore();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(player.x + player.faceX * 13, player.y + player.faceY * 13);
    ctx.stroke();
    // Stamina arc under a tired sprinter.
    if (player.stamina < 45) {
      ctx.strokeStyle = player.stamina < 20 ? '#ff6b6b' : '#ffd43b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 15, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * player.stamina) / 100);
      ctx.stroke();
    }
  }

  function drawBall(world) {
    const ball = world.ball;
    const trail = world.trail || [];
    // Motion trail so the ball reads at speed.
    for (let i = 0; i < trail.length; i += 1) {
      const t = trail[i];
      ctx.globalAlpha = 0.10 + (i / trail.length) * 0.22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Shadow stays on the grass; the ball lifts above it on a shot.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 5, 8 - Math.min(3, ball.z * 0.04), 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - ball.z * 0.85;
    ctx.fillStyle = COLOURS.ball;
    ctx.strokeStyle = '#212529';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ball.x, by, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#212529';
    ctx.beginPath();
    ctx.arc(ball.x, by, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawScoreboard(world) {
    const bar = { x: VIEW.width / 2 - 330, y: 8, width: 660, height: 42 };
    ctx.fillStyle = 'rgba(16,24,40,0.92)';
    ctx.beginPath();
    ctx.roundRect(bar.x, bar.y, bar.width, bar.height, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home block.
    ctx.fillStyle = TEAMS.home.colour;
    ctx.fillRect(bar.x + 8, bar.y + 7, 14, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('EMBER', bar.x + 30, bar.y + 22);
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(world.score.home), bar.x + 150, bar.y + 22);
    ctx.fillText('–', bar.x + 185, bar.y + 22);
    ctx.fillText(String(world.score.away), bar.x + 220, bar.y + 22);
    ctx.fillStyle = TEAMS.away.colour;
    ctx.fillRect(bar.x + 252, bar.y + 7, 14, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TIDE', bar.x + 274, bar.y + 22);
    // Clock.
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(clockText(world), bar.x + 410, bar.y + 22);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = world.goldenGoal ? COLOURS.gold : '#adb5bd';
    ctx.fillText(world.goldenGoal ? 'GOLDEN GOAL' : world.half === 1 ? '1ST HALF' : '2ND HALF', bar.x + 520, bar.y + 22);
  }

  function drawHud(world) {
    // Bottom bar: commentary ticker + controls hint.
    ctx.fillStyle = 'rgba(16,24,40,0.92)';
    ctx.fillRect(0, VIEW.height - 30, VIEW.width, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.lastEvent, 16, VIEW.height - 15);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#adb5bd';
    ctx.fillText('WASD move · Space shoot (hold for power) · X pass · L slide · Shift sprint · P pause', VIEW.width - 16, VIEW.height - 15);
    // Shot power meter while charging, stamina bar under it.
    const human = world.controlled;
    if (world.charging && human) {
      const w = 260;
      const x = VIEW.width / 2 - w / 2;
      const y = VIEW.height - 78;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(x - 10, y - 26, w + 20, 52, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SHOT POWER', VIEW.width / 2, y - 12);
      ctx.fillStyle = '#343a40';
      ctx.fillRect(x, y, w, 12);
      const gradient = ctx.createLinearGradient(x, 0, x + w, 0);
      gradient.addColorStop(0, '#69db7c');
      gradient.addColorStop(0.6, '#ffd43b');
      gradient.addColorStop(1, '#ff6b6b');
      ctx.fillStyle = gradient;
      ctx.fillRect(x, y, w * world.charge, 12);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, 12);
    }
    if (human && world.phase === 'play') {
      const w = 150;
      const x = 16;
      const y = VIEW.height - 58;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(x - 8, y - 18, w + 16, 34, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${human.name} · stamina`, x, y - 8);
      ctx.fillStyle = '#343a40';
      ctx.fillRect(x, y, w, 7);
      ctx.fillStyle = human.stamina < 20 ? '#ff6b6b' : '#69db7c';
      ctx.fillRect(x, y, (w * human.stamina) / 100, 7);
    }
  }

  function drawGoalBanner(world) {
    if (world.phase !== 'goal' || !world.lastGoal) return;
    const team = TEAMS[world.lastGoal.team];
    ctx.save();
    ctx.globalAlpha = clamp((3.2 - world.phaseTimer) * 2, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 240, VIEW.width, 150);
    ctx.fillStyle = team.colour;
    ctx.font = 'bold 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL!', VIEW.width / 2, 295);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${world.lastGoal.scorer} scores for ${team.name}`, VIEW.width / 2, 352);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = COLOURS.gold;
    ctx.fillText(`Ember ${world.score.home} — ${world.score.away} Tide`, VIEW.width / 2, 382);
    ctx.restore();
  }

  function panel(x, y, width, height) {
    ctx.fillStyle = 'rgba(10,16,32,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawTitle(world) {
    panel(290, 130, 700, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLOURS.gold;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('— UNDER THE LIGHTS —', 640, 168);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText('EMBER COAST CUP', 640, 218);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#dee2e6';
    ctx.fillText('Ember Rovers vs Tide United · 5-a-side · two halves', 640, 258);
    ctx.fillText('First to lead at full time lifts the cup. Level? Golden goal.', 640, 286);
    ctx.font = 'bold 17px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('WASD / arrows — move    SPACE — hold & release to shoot', 640, 336);
    ctx.fillText('X — pass    L — slide tackle    SHIFT — sprint', 640, 364);
    ctx.fillText('Click the pitch to shoot at the cursor · steer after a shot to curl it', 640, 392);
    ctx.fillStyle = COLOURS.gold;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('Press ENTER or click to kick off', 640, 448);
    ctx.fillStyle = '#adb5bd';
    ctx.font = '15px sans-serif';
    ctx.fillText('An original game — no real club, player or kit is copied.', 640, 496);
  }

  function drawHalftime(world) {
    panel(340, 250, 600, 170);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('HALF-TIME', 640, 300);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`Ember ${world.score.home} — ${world.score.away} Tide`, 640, 348);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#adb5bd';
    ctx.fillText('The teams swap ends. Second half kicks off shortly…', 640, 382);
  }

  function drawFullTime(world, best) {
    panel(300, 140, 680, 420);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const winner = world.score.home > world.score.away ? 'home' : world.score.home < world.score.away ? 'away' : null;
    ctx.fillStyle = COLOURS.gold;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('FULL TIME', 640, 178);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(`Ember ${world.score.home} — ${world.score.away} Tide`, 640, 232);
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(
      winner ? `${TEAMS[winner].name} lift the Ember Coast Cup!` : 'Honours even — a draw under the lights.',
      640, 282,
    );
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#dee2e6';
    const s = world.stats;
    ctx.fillText(`Shots   Ember ${s.home.shots} — ${s.away.shots} Tide`, 640, 330);
    ctx.fillText(`Passes   Ember ${s.home.passes} — ${s.away.passes} Tide`, 640, 360);
    ctx.fillText(`Tackles   Ember ${s.home.tackles} — ${s.away.tackles} Tide`, 640, 390);
    if (best != null && best > 0) {
      ctx.fillStyle = COLOURS.gold;
      ctx.font = '16px sans-serif';
      ctx.fillText(`Your best winning margin: ${best} goal${best === 1 ? '' : 's'}`, 640, 424);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('Press R or ENTER to play again', 640, 478);
    ctx.fillStyle = '#adb5bd';
    ctx.font = '15px sans-serif';
    ctx.fillText('Every match is a new game — same teams, fresh legs.', 640, 514);
  }

  function drawPaused() {
    panel(440, 280, 400, 130);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText('PAUSED', 640, 325);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#adb5bd';
    ctx.fillText('P to resume · R to restart', 640, 362);
  }

  return {
    draw(world, screen, best, now) {
      ctx.clearRect(0, 0, VIEW.width, VIEW.height);
      drawStands(world, now);
      drawPitch();
      drawGoal(0);
      drawGoal(1);
      // Ball trail: keep the last few ball positions for the speed read.
      if (world.phase === 'play' && !world.carrier) {
        world.trail = world.trail || [];
        world.trail.push({ x: world.ball.x, y: world.ball.y });
        if (world.trail.length > 7) world.trail.shift();
      } else {
        world.trail = [];
      }
      for (const key of ['home', 'away']) {
        for (const player of world.teams[key]) drawPlayer(player, world, now);
      }
      drawBall(world);
      drawParticles(world);
      drawScoreboard(world);
      drawHud(world);
      if (screen === SCREEN_TITLE) drawTitle(world);
      else if (world.phase === 'halftime') drawHalftime(world);
      else if (screen === SCREEN_OVER || world.phase === 'fulltime') drawFullTime(world, best);
      else if (screen === SCREEN_PAUSED) drawPaused();
      drawGoalBanner(world);
    },
  };
}
