// config.js — CHROMA GRAND PRIX static data: the 8 paint crews, the 6 paint
// items, cup points and every tuning constant the simulation reads. Pure data
// plus a seeded RNG, so this module runs identically in the browser and in
// the headless Node autotest (tools/sim-test.mjs).

// Deterministic PRNG (mulberry32). All race randomness flows through an
// instance of this so a seed always reproduces the same race and the same
// staged screenshots.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The eight crews. `color` is the paint they spray on the road; `dark`/`light`
// are its shading pair for karts and road bands. Stats are 0..1: top speed,
// grip (steering + drift charge) and paint width (how greedily they repaint).
export const RACERS = [
  { name: 'VEX',    crew: 'Magenta Riot',   color: '#ff2e88', dark: '#c2145f', light: '#ff7ab3', speed: 0.82, grip: 0.80, paint: 0.90 },
  { name: 'ORIN',   crew: 'Cyan Surge',     color: '#00c2ff', dark: '#0088b8', light: '#6fe0ff', speed: 0.88, grip: 0.72, paint: 0.70 },
  { name: 'SOLA',   crew: 'Solar Flare',    color: '#ffb400', dark: '#c47f00', light: '#ffd35c', speed: 0.85, grip: 0.78, paint: 0.66 },
  { name: 'JUNIPER',crew: 'Verdant Vandal', color: '#22c55e', dark: '#15803d', light: '#6ee7a0', speed: 0.78, grip: 0.92, paint: 0.74 },
  { name: 'KOBALT', crew: 'Ultra Violet',   color: '#7c3aed', dark: '#5525b0', light: '#a87ffb', speed: 0.90, grip: 0.68, paint: 0.62 },
  { name: 'EMBER',  crew: 'Emberline',      color: '#ff5a1f', dark: '#c23c0c', light: '#ff9666', speed: 0.84, grip: 0.76, paint: 0.80 },
  { name: 'LUMEN',  crew: 'Lumen Works',    color: '#facc15', dark: '#c79a06', light: '#fde68a', speed: 0.76, grip: 0.88, paint: 0.86 },
  { name: 'NOCTIS', crew: 'Midnight Ink',   color: '#2563eb', dark: '#173f9e', light: '#6b9bff', speed: 0.87, grip: 0.74, paint: 0.68 },
];

// The six paint items. Every one changes the colour war, not just speed:
// bombs and magnets repaint road, slicks punish rivals who cross them.
export const ITEMS = [
  { id: 'turbo',  name: 'Turbo Can',    icon: 'T', blurb: 'Boost flames, 2s' },
  { id: 'bomb',   name: 'Chroma Bomb',  icon: 'B', blurb: 'Repaints the corner ahead, spins rivals' },
  { id: 'shield', name: 'Bubble Shield',icon: 'S', blurb: 'Paint bubble blocks spins, 6s' },
  { id: 'slick',  name: 'Ink Slick',    icon: 'I', blurb: 'Drops a spin-out slick behind you' },
  { id: 'magnet', name: 'Paint Magnet', icon: 'M', blurb: 'Vacuums nearby road to your colour' },
  { id: 'comet',  name: 'Comet Dash',   icon: 'C', blurb: 'Invincible rainbow dash, paints wide' },
];
export const itemById = (id) => ITEMS.find((i) => i.id === id) || null;

// Prism Cup points per finishing place (1st..8th).
export const CUP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

// Simulation tuning. Distances are in world units; one road segment is
// SEG_LEN long and the road half-width is 1.0 in lateral (x) space.
export const TUNE = {
  segLen: 200,          // length of one road segment
  roadHalf: 1.0,        // |x| <= 1 is on the road
  maxSpeed: 12000,      // world units / second at full throttle
  accel: 5200,          // throttle acceleration
  brake: 11000,         // brake deceleration
  coast: 2600,          // lift-off deceleration
  offroadMax: 4200,     // speed cap on grass/dust
  offroadDrag: 7000,
  steerRate: 2.15,      // lateral units / second at full lock, full speed
  centrifugal: 0.31,    // how hard curves push a kart outward
  ownColorBonus: 1.14,  // top-speed multiplier on your own paint
  rivalColorDrag: 0.84, // top-speed multiplier on a rival's paint
  driftMinSpeed: 0.45,  // fraction of max speed needed to start a drift
  driftChargeTime: 1.1, // seconds of drift for a full boost charge
  lapsDefault: 3,
  countdownTime: 3.2,   // 3-2-1-GO
  itemBoxEvery: 34,     // segments between item-box rows
  bombSegments: 26,     // road segments a Chroma Bomb repaints
  magnetSegments: 20,   // road segments a Paint Magnet steals
};
