// Turbo Tumble GP tuning: race format, kart handling numbers and the roster.
// Distances are world units (roughly one kart length = 34), speeds units/second.

export const RACE = {
  laps: 3,
  racers: 8,
  countdownSeconds: 3.6,
  gridRows: 4,
};

export const KART = {
  radius: 17,
  length: 38,
  width: 26,
  topSpeed: 335, // on tarmac, no boost
  boostTopSpeed: 470,
  reverseTopSpeed: 95,
  engineAccel: 255,
  brakeDecel: 430,
  drag: 0.32, // quadratic-ish air drag factor
  rollingDrag: 26,
  gripRoad: 9.5, // how fast sideways velocity is killed on tarmac
  gripDrift: 3.1, // ...while drifting, so the kart slides with intent
  gripDirt: 5.2,
  gripOffroad: 4.2,
  steerRate: 2.55, // rad/s of heading change at full lock, mid speed
  driftSteerRate: 2.05,
  offroadTopSpeed: 150,
  dirtTopSpeed: 245,
  spinSeconds: 1.15,
  driftChargeBlue: 0.55, // seconds of drift for the small boost
  driftChargeOrange: 1.15, // ...and the big one
  driftBoostBlue: 0.75, // boost duration granted
  driftBoostOrange: 1.35,
};

export const ITEMS = {
  boost: { name: 'Pepper Boost', icon: 'boost', blurb: 'A burst of speed' },
  triple: { name: 'Triple Pepper', icon: 'triple', blurb: 'Three bursts of speed' },
  peel: { name: 'Banana Peel', icon: 'peel', blurb: 'Drop it behind you' },
  bee: { name: 'Seeker Bee', icon: 'bee', blurb: 'Hunts the kart ahead' },
  shield: { name: 'Bubble Shield', icon: 'shield', blurb: 'Blocks one hit' },
  comet: { name: 'Comet Star', icon: 'comet', blurb: 'Fast, glowing, untouchable' },
};

// The eight drivers. Colours are deliberately far apart so every kart reads at
// a glance; skill is the AI's base pace (the player drives the first kart).
export const ROSTER = [
  { name: 'YOU', driver: 'Pip', body: '#e63b2e', trim: '#ffd23f', helmet: '#ffffff', skill: 1.0 },
  { name: 'MOSS', driver: 'Moss', body: '#2fa84f', trim: '#eaffea', helmet: '#14532d', skill: 0.985 },
  { name: 'AZUL', driver: 'Azul', body: '#2470e0', trim: '#bfe3ff', helmet: '#0b2a5b', skill: 0.975 },
  { name: 'PLUM', driver: 'Plum', body: '#8b3fbf', trim: '#ffd6f2', helmet: '#3b1054', skill: 0.965 },
  { name: 'TANGO', driver: 'Tango', body: '#f07d18', trim: '#fff3d6', helmet: '#5c2a00', skill: 0.955 },
  { name: 'MINT', driver: 'Mint', body: '#18b8a6', trim: '#e6fffa', helmet: '#064e45', skill: 0.945 },
  { name: 'ROSE', driver: 'Rose', body: '#ef5da8', trim: '#ffe3f1', helmet: '#6d103c', skill: 0.935 },
  { name: 'INK', driver: 'Ink', body: '#2b3245', trim: '#9fb4d8', helmet: '#e8eefc', skill: 0.925 },
];

export const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

/** Format seconds as m:ss.mmm for lap and race times. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Format seconds as m:ss for the running race clock. */
export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds - m * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
