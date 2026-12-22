// shots.js — deterministic staged screenshot scenes (?shot=cover|chaos|grid|
// podium&seed=7). Each scene is a real race state from world.js — same road,
// karts, paint counts and HUD the player sees — posed at peak juice:
// pre-painted patchwork road with an exact territory share, rivals placed
// for the exact race position, item effects frozen mid-burst. Nothing here
// is a poster illustration; remove the staging and it is mid-race gameplay.

import { RACERS, TUNE } from './config.js';
import { createRace, confetti, cupOrder } from './world.js';
import { paintSegment } from './road.js';

// Paint the whole circuit as a rival patchwork, then give the player an
// exact territory share: a solid run around/behind the kart (the colour
// wave) plus bands elsewhere, so the visible road matches the HUD number.
function paintTerritory(state, pct, playerSeg, aheadRun) {
  const segs = state.road.segments;
  const N = segs.length;
  for (let i = 0; i < N; i++) {
    const band = Math.floor(i / 17) % 9;
    paintSegment(state.road, i, band === 8 ? -1 : 1 + (band % 7));
  }
  const target = Math.round((pct / 100) * N);
  const chosen = new Set();
  const add = (idx) => { if (chosen.size < target) chosen.add(((idx % N) + N) % N); };
  for (let d = aheadRun; d >= -14; d--) add(playerSeg + d);
  for (let i = 0; chosen.size < target && i < N * 2; i++) {
    const idx = (playerSeg + aheadRun + 9 + i) % N;
    if (Math.floor(i / 11) % 2 === 0) add(idx);
  }
  for (let d = -15; chosen.size < target && d >= -170; d--) add(playerSeg + d);
  for (const idx of chosen) paintSegment(state.road, idx, 0);
  return state.road.counts[0];
}

function spray(state, kartId, count, color, shape = 'drop', power = 1) {
  for (let i = 0; i < count; i++) {
    state.fx.push({
      kind: 'p', kart: kartId, shape, color,
      ox: (state.rng() - 0.5) * 1.05, oy: state.rng() * 0.22,
      vx: (state.rng() - 0.5) * 2.6 * power, vy: 1 + state.rng() * 2.8,
      g: -6.5, t: state.rng() * 0.4, life: 0.7 + state.rng() * 0.5,
      size: 0.02 + state.rng() * 0.032,
    });
  }
}

function floatText(state, text, color, big = true) {
  state.fx.push({ kind: 'text', text, color, big, t: 0.22, life: 2.4 });
}

function freezeConfetti(state, z, x, count) {
  const before = state.fx.length;
  confetti(state, z, x, count);
  for (let i = before; i < state.fx.length; i++) {
    state.fx[i].t = state.rng() * 0.7;
    state.fx[i].y = 250 + state.rng() * 950;
  }
}

// Find a photogenic segment: bending the right way, with an item-box row
// shortly ahead so boxes read in frame.
function scenicSegment(state, minCurve, maxCurve) {
  const segs = state.road.segments;
  let best = 120, bestScore = -1;
  for (let i = 60; i < segs.length - 80; i++) {
    const c = segs[i + 12].curve;
    if (c < minCurve || c > maxCurve) continue;
    let boxAhead = 99;
    for (let d = 8; d < 42; d++) if (segs[i + d].boxes.length) { boxAhead = d; break; }
    const score = 60 - Math.abs(boxAhead - 24) - Math.abs(c - (minCurve + maxCurve) / 2) * 4;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

function baseScene(trackIndex, seed, lap, terrPct, aheadRun, curveRange, segOverride = null) {
  const state = createRace({ trackIndex, seed, laps: 3, mode: 'cup' });
  state.phase = 'race';
  state.countdown = 0;
  state.time = 14.37;
  state.raceTime = 74;
  const seg = segOverride !== null ? segOverride(state) : scenicSegment(state, curveRange[0], curveRange[1]);
  const p = state.karts[0];
  p.total = (lap - 1) * state.road.length + seg * TUNE.segLen + 90;
  p.lap = lap;
  p.x = 0.08;
  p.speed = TUNE.maxSpeed * 0.94;
  p.passedCheckpoint = true;
  paintTerritory(state, terrPct, seg, aheadRun);
  return { state, seg };
}

// Place a rival relative to the player: dzSegs ahead (visual), lapOffset
// keeps race position honest (a lapped rival can be ahead in frame while
// the player still leads the race).
function place(state, id, dzSegs, x, lapOffset = 0, speedFrac = 0.9) {
  const p = state.karts[0], k = state.karts[id];
  k.total = p.total + dzSegs * TUNE.segLen + lapOffset * state.road.length;
  k.x = x;
  k.speed = TUNE.maxSpeed * speedFrac;
  k.lap = Math.max(1, p.lap + lapOffset);
  k.passedCheckpoint = true;
  return k;
}

export function buildShot(name, seed = 7) {
  if (name === 'cover') {
    // Prism Vale, colour wave mid-roll, hero drifting in P1 on lap 2.
    const { state, seg } = baseScene(0, seed, 2, 47, 14, [1.6, 3.6]);
    const p = state.karts[0];
    p.steerVis = 0.85; p.lean = 0.5;
    p.drift = { active: true, dir: 1, charge: 0.92 };
    p.boost = 0.8; p.item = 'turbo';
    // Lapped rivals ahead on their own colour patches.
    place(state, 1, 10, -0.52, -1); place(state, 2, 16, 0.55, -1);
    place(state, 3, 24, -0.2, -1); place(state, 4, 34, 0.5, -1);
    place(state, 5, 47, -0.45, -1); place(state, 6, -9, 0.6, -1);
    place(state, 7, -16, -0.55, -1);
    // Foreground rival bands at the frame edges: cyan/yellow segments the
    // magenta wave has just rolled over, so the territory war reads in the
    // nearest road too, not only at the horizon. Compensate far ahead so
    // the territory share (and HUD 47%) stays exact.
    // (seg / seg+1 are the nearest bands the chase camera actually shows)
    let owed = 0;
    if (paintSegment(state.road, seg, 1)) owed++;     // ORIN cyan, bottom corners
    if (paintSegment(state.road, seg + 1, 2)) owed++; // SOLA amber band above it
    for (let d = 44; owed > 0 && d < 140; d++) {
      if (state.road.segments[(seg + d) % state.road.segments.length].owner !== 0) {
        paintSegment(state.road, seg + d, 0); owed--;
      }
    }
    // Wave front glow ring where magenta is swallowing the road.
    state.fx.push({ kind: 'ring', z: (seg + 14) * TUNE.segLen, x: 0, color: RACERS[0].color, t: 0.3, life: 1.1 });
    spray(state, 0, 40, RACERS[0].color, 'drop', 1.25);
    spray(state, 0, 30, '#ff8a00', 'spark', 1.8);
    spray(state, 1, 12, RACERS[1].color);
    freezeConfetti(state, seg * TUNE.segLen + 1400, 0, 55);
    floatText(state, '+BOOST — YOUR COLOUR', '#ffffff');
    return { state, view: 'race' };
  }

  if (name === 'chaos') {
    // Aurora Ridge night: bubble shield, chroma bomb repainting the corner.
    const { state, seg } = baseScene(1, seed, 3, 30, 8, [-3.6, -1.4]);
    const p = state.karts[0];
    p.shield = 4.5; p.item = 'magnet'; p.steerVis = -0.5; p.lean = -0.18;
    place(state, 1, 17, 0.45); place(state, 2, 29, -0.4); place(state, 4, -13, 0.55);
    const spinner = place(state, 3, 10, -0.62);
    spinner.spin = 1.1; spinner.spinAngle = 2.4; spinner.speed = TUNE.maxSpeed * 0.3;
    place(state, 5, -8, 0.62); place(state, 6, -15, -0.5); place(state, 7, -24, 0.3);
    // Bomb ring bursting over the corner, repainting it cyan-magenta.
    for (let d = 6; d < 30; d++) paintSegment(state.road, seg + d, 0);
    state.fx.push({ kind: 'ring', z: (seg + 15) * TUNE.segLen, x: -0.1, color: RACERS[0].color, t: 0.34, life: 1.15 });
    state.fx.push({ kind: 'ring', z: (seg + 15) * TUNE.segLen, x: -0.1, color: '#00c2ff', t: 0.12, life: 1.15 });
    spray(state, 0, 30, RACERS[0].color);
    spray(state, 3, 34, '#22c55e', 'drop', 1.5);
    spray(state, 1, 12, RACERS[1].color);
    floatText(state, 'CHROMA BOMB!', RACERS[0].light);
    state.shake = 0.2;
    return { state, view: 'race' };
  }

  if (name === 'grid') {
    // Ember Mesa start grid: all 8 karts on painted slots, GO! launch.
    const state = createRace({ trackIndex: 2, seed, laps: 3, mode: 'cup' });
    state.phase = 'race'; state.countdown = 0; state.time = 9.83; state.raceTime = 0.4;
    const p = state.karts[0];
    for (const k of state.karts) {
      k.speed = TUNE.maxSpeed * (0.42 + (k.id % 3) * 0.05);
      k.lap = 1;
    }
    p.boost = 0.7; p.steerVis = 0.25;
    // Launch scramble: all 8 karts in frame. Four are genuinely ahead
    // (POS 5/8); the back row is staged at the frame edges via a lap
    // offset so the chase camera can see the whole grid.
    const len = state.road.length;
    // Centre the chase camera and sit a touch further back so the whole
    // grid (and the arch banner above it) fits inside the frame.
    p.x = 0;
    p.total -= 1.2 * TUNE.segLen;
    const gridPlace = (id, dzSegs, x, behind) => {
      const k = state.karts[id];
      k.total = p.total + dzSegs * TUNE.segLen - (behind ? len : 0);
      k.x = x;
    };
    gridPlace(1, 10.5, -0.42, false); gridPlace(2, 10.5, 0.42, false);
    gridPlace(3, 8.6, -0.48, false); gridPlace(4, 8.6, 0.48, false);
    gridPlace(7, 6.4, -0.70, true);
    gridPlace(6, 3.9, -0.60, true); gridPlace(5, 3.9, 0.60, true);
    const startSeg = state.road.segments.length - 8;
    paintTerritory(state, 12, startSeg, 6);
    spray(state, 0, 40, RACERS[0].color, 'drop', 1.3);
    spray(state, 0, 18, '#ffb400', 'spark', 1.4);
    for (const id of [1, 2, 3, 4]) spray(state, id, 10, RACERS[id].color);
    freezeConfetti(state, 900, 0, 85);
    floatText(state, 'GO!', '#4ade80');
    return { state, view: 'race' };
  }

  if (name === 'podium') {
    // Neon Harbor finish: crossing first under confetti, cup panel beside.
    const { state, seg } = baseScene(3, seed, 3, 58, 46, [0.6, 2.4], (s) => s.road.segments.length - 7);
    const p = state.karts[0];
    p.boost = 1.4; p.item = 'comet'; p.steerVis = 0.3; p.lean = 0.12;
    place(state, 1, 16, -0.5, -1); place(state, 2, 27, 0.52, -1);
    place(state, 3, -10, 0.62, 0, 0.88); place(state, 4, -18, -0.6, 0, 0.86);
    place(state, 5, 40, -0.2, -1); place(state, 6, -27, 0.25, 0, 0.84);
    place(state, 7, -36, -0.3, 0, 0.82);
    state.fx.push({ kind: 'ring', z: (seg + 40) * TUNE.segLen, x: 0, color: RACERS[0].color, t: 0.3, life: 1.1 });
    spray(state, 0, 52, RACERS[0].color, 'drop', 1.35);
    spray(state, 0, 22, '#ffb400', 'spark', 1.6);
    freezeConfetti(state, seg * TUNE.segLen + 1100, 0, 130);
    floatText(state, 'FINISH — 1ST!', '#ffe9a8');
    const cup = cupOrder({ 0: 93, 1: 74, 2: 66, 3: 58, 4: 49, 5: 41, 6: 33, 7: 24 });
    return { state, view: 'podium', cup };
  }

  return null;
}

export const SHOT_NAMES = ['cover', 'chaos', 'grid', 'podium'];
