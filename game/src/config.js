// Every tuning number and colour in one place. The playfield is a fixed 1280x720
// logical area: a floodlit pitch framed by stands, with the scoreboard across the top.
export const VIEW = { width: 1280, height: 720 };

// The pitch itself, inside the stands. Goals sit on the left and right edges.
export const PITCH = { x: 88, y: 92, width: 1104, height: 548 };
export const GOAL = { mouth: 132, depth: 26, crossbar: 34 };
export const STEP = 1 / 60;

// A match is two halves of 75 real seconds; the clock shows 45 game-minutes a half.
export const HALF_SECONDS = 75;
export const HALFTIME_SECONDS = 6;
export const CELEBRATE_SECONDS = 3.2;
export const RESTART_SECONDS = 1.2;

export const BALL = { radius: 6, friction: 1.1, bounce: 0.62, maxSpeed: 980 };
export const PLAYER = {
  radius: 11,
  accel: 1500,
  maxSpeed: 235,
  sprintSpeed: 305,
  staminaDrain: 34,
  staminaRegen: 16,
  tackleCooldown: 1.0,
  tackleTime: 0.38,
  tackleSpeed: 520,
};

export const COLOURS = {
  grassA: '#2f9e44',
  grassB: '#2b8f3e',
  line: 'rgba(255,255,255,0.92)',
  stand: '#14213d',
  standDark: '#0f1930',
  home: '#e8590c',
  homeTrim: '#ffd43b',
  away: '#0ca678',
  awayTrim: '#ffffff',
  ball: '#f8f9fa',
  hud: '#101828',
  gold: '#ffd43b',
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Ember Rovers',
    short: 'EMB',
    colour: COLOURS.home,
    trim: COLOURS.homeTrim,
    attacksRight: true,
  },
  away: {
    key: 'away',
    name: 'Tide United',
    short: 'TID',
    colour: COLOURS.away,
    trim: COLOURS.awayTrim,
    attacksRight: false,
  },
};

// Fictional squads, invented for this game: no real club, player or kit is copied.
export const SQUADS = {
  home: [
    { name: 'Ashford', number: 1, role: 'keeper' },
    { name: 'Bramley', number: 4, role: 'defender' },
    { name: 'Cato', number: 5, role: 'defender' },
    { name: 'Dune', number: 8, role: 'midfield' },
    { name: 'Ember', number: 9, role: 'striker' },
  ],
  away: [
    { name: 'Marlow', number: 1, role: 'keeper' },
    { name: 'Fenn', number: 3, role: 'defender' },
    { name: 'Gale', number: 6, role: 'defender' },
    { name: 'Harbor', number: 7, role: 'midfield' },
    { name: 'Kestrel', number: 10, role: 'striker' },
  ],
};
