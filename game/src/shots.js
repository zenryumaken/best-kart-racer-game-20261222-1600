// shots.js — deterministic staged screenshot scenes (?shot=cover|chaos|grid|
// podium&seed=7). Each scene is a real race state from world.js — same road,
// karts, paint counts and HUD the player sees — posed at peak juice. The
// visible road is an explicit patchwork of rival colour bands with the
// player's paint front rolling through it (the colour wave crest is the
// live state.wave mechanic), the territory share is exact, and rivals are
// placed for the exact race position. Nothing here is a poster
// illustration; remove the staging and it is mid-race gameplay.

import { RACERS, TUNE } from './config.js';
import { createRace, confetti, cupOrder } from './world.js';
import { paintSegment } from './road.js';

// Paint the circuit so the VISIBLE road tells the territory war: an
// explicit band pattern from just behind the kart to the horizon (rival
// slabs of cyan/amber/green/violet with the player's pink front rolling
// through them), rival patchwork everywhere else, and the player's exact
// territory share filled in bands away from the camera window so the HUD
// number and the pink share of the visible road agree.
function paintScene(state, pct, seg, pattern) {
  const segs = state.road.segments;
  const N = segs.length;
  for (let i = 0; i < N; i++) paintSegment(state.road, i, -1);
  const protectedSegs = new Set();
  let cur = seg - 3;
  for (const [owner, count] of pattern) {
    for (let j = 0; j < count; j++) {
      const idx = ((cur % N) + N) % N;
      paintSegment(state.road, idx, owner);
      protectedSegs.add(idx);
      cur++;
    }
  }
  const target = Math.round((pct / 100) * N);
  const inWindow = (i) => {
    const d = ((i - seg) % N + N) % N;
    return d <= 92 || d >= N - 6;
  };
  // Fill the player's exact share in long blocks away from the camera
  // window, spread evenly so rival arcs survive between pink ones.
  const outside = [];
  for (let d = 0; d < N; d++) {
    const i = (seg + 93 + d) % N;
    if (!inWindow(i)) outside.push(i);
  }
  const need = target - state.road.counts[0];
  if (need > 0 && outside.length) {
    const blockLen = 24;
    const blocks = Math.ceil(outside.length / blockLen);
    const takeBlocks = Math.min(blocks, Math.ceil((need / outside.length) * blocks));
    for (let b = 0; b < blocks && state.road.counts[0] < target; b++) {
      if (takeBlocks < blocks &&
          Math.floor((b * takeBlocks) / blocks) === Math.floor(((b + 1) * takeBlocks) / blocks)) continue;
      for (let j = 0; j < blockLen && state.road.counts[0] < target; j++) {
        const i = outside[b * blockLen + j];
        if (i !== undefined) { paintSegment(state.road, i, 0); protectedSegs.add(i); }
      }
    }
    for (const i of outside) {
      if (state.road.counts[0] >= target) break;
      paintSegment(state.road, i, 0); protectedSegs.add(i);
    }
  }
  // Rival patchwork over everything else: long rotating crew bands, so
  // every crew's share is believable and the minimap reads as arcs.
  let bandOwner = 1, bandLeft = 24;
  for (let d = 0; d < N; d++) {
    const i = (seg + 93 + d) % N;
    if (protectedSegs.has(i)) continue;
    paintSegment(state.road, i, bandOwner);
    if (--bandLeft <= 0) { bandOwner = bandOwner % 7 + 1; bandLeft = 24; }
  }
  return state.road.counts[0];
}

function spray(state, kartId, count, color, shape = 'drop', power = 1) {
  for (let i = 0; i < count; i++) {
    state.fx.push({
      kind: 'p', kart: kartId, shape, color,
      ox: (state.rng() - 0.5) * 1.15, oy: state.rng() * 0.3,
      vx: (state.rng() - 0.5) * 2.8 * power, vy: 1.2 + state.rng() * 3.2,
      g: -6.5, t: state.rng() * 0.4, life: 0.7 + state.rng() * 0.5,
      size: 0.02 + state.rng() * 0.028,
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

// Find a photogenic segment: bending the right way, with NO item-box row
// in the action zone (boxes must not occlude rivals or the wave front);
// a distant box row near the horizon is welcome depth.
function scenicSegment(state, minCurve, maxCurve) {
  const segs = state.road.segments;
  let best = 120, bestScore = -1;
  for (let i = 60; i < segs.length - 110; i++) {
    const c = segs[i + 12].curve;
    if (c < minCurve || c > maxCurve) continue;
    let boxAhead = 99;
    for (let d = 0; d < 70; d++) if (segs[i + d].boxes.length) { boxAhead = d; break; }
    if (boxAhead < 30) continue;
    const score = 60 - Math.abs(boxAhead - 44) - Math.abs(c - (minCurve + maxCurve) / 2) * 4;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

function baseScene(trackIndex, seed, lap, terrPct, pattern, curveRange, segOverride = null) {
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
  paintScene(state, terrPct, seg, pattern);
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
    // Prism Vale, lap 2: the colour wave crest is mid-roll across the road,
    // pink swallowing cyan/amber slabs ahead, a lapped rival spinning out
    // on our paint in the foreground. Visible pink share ~= HUD 47%.
    // Pattern from seg-3: pink | cyan | amber | PINK WAVE | green | violet
    // | pink | blue | orange | pink | cyan | yellow | pink | amber | green
    const pattern = [[0, 7], [1, 5], [2, 7], [0, 6], [3, 7], [4, 6], [0, 7],
      [7, 6], [5, 6], [0, 8], [1, 6], [6, 6], [0, 9], [2, 7], [3, 7]];
    const { state, seg } = baseScene(0, seed, 2, 47, pattern, [1.6, 3.6]);
    const p = state.karts[0];
    p.steerVis = 0.7; p.lean = 0.45;
    p.drift = { active: true, dir: 1, charge: 0.92 };
    p.boost = 0.8; p.item = 'turbo';
    // Live colour-wave front at the pink band boundary (seg+16).
    state.wave = { owner: 0, next: seg + 16, left: 28, timer: 0 };
    // Lapped rivals ahead on their own colour slabs; ORIN is spinning out
    // on our pink in the left foreground, wheels cocked, paint flying.
    const spinner = place(state, 1, 7.2, -0.66, -1);
    spinner.spin = 1.1; spinner.spinAngle = 0.72; spinner.speed = TUNE.maxSpeed * 0.32;
    place(state, 2, 14, 0.52, -1);     // SOLA on the amber slab, wave at its heels
    place(state, 3, 23, -0.35, -1);    // JUNIPER on green beyond the crest
    place(state, 4, 31, 0.42, -1);     // KOBALT on violet
    place(state, 5, 42, -0.4, -1);     // EMBER on orange
    place(state, 6, 55, 0.3, -1);      // LUMEN far
    place(state, 7, 68, -0.25, -1);    // NOCTIS at the horizon
    spray(state, 0, 18, RACERS[0].color, 'drop', 1.3);
    spray(state, 0, 22, '#ff8a00', 'spark', 1.8);
    spray(state, 1, 36, RACERS[0].color, 'drop', 1.5); // our paint off his tyres
    spray(state, 1, 16, RACERS[1].color, 'drop', 1.2);
    spray(state, 2, 12, RACERS[2].color);
    freezeConfetti(state, seg * TUNE.segLen + 1600, 0, 24);
    floatText(state, 'COLOUR WAVE!', '#ffffff');
    return { state, view: 'race' };
  }

  if (name === 'chaos') {
    // Aurora Ridge night, final lap: Chroma Bomb crest bursting over the
    // corner, bubble shield up, JUNIPER spinning on the green/pink border.
    // Visible pink share ~= HUD 31%: rival slabs own most of the road ahead.
    const pattern = [[0, 6], [3, 5], [1, 5], [0, 5], [2, 6], [4, 6], [0, 5],
      [5, 6], [7, 6], [0, 6], [6, 6], [1, 7], [0, 6], [3, 7]];
    const { state, seg } = baseScene(1, seed, 3, 31, pattern, [-3.6, -1.4]);
    const p = state.karts[0];
    p.shield = 4.5; p.item = 'magnet'; p.steerVis = -0.5; p.lean = -0.18;
    // ORIN, SOLA and the spinning JUNIPER are genuinely ahead (POS 4/8).
    place(state, 1, 16, 0.45); place(state, 2, 24, -0.38); place(state, 4, 33, 0.3, -1);
    const spinner = place(state, 3, 7.6, -0.66);
    spinner.spin = 1.1; spinner.spinAngle = 0.85; spinner.speed = TUNE.maxSpeed * 0.3;
    // Lapped traffic filling the frame on their own colours.
    place(state, 6, 11.5, 0.64, -1); place(state, 7, 20, -0.58, -1);
    place(state, 5, 29, 0.58, -1);
    // Bomb crest + rings bursting where pink meets the cyan slab (seg+13).
    state.fx.push({ kind: 'wave', z: (seg + 13) * TUNE.segLen, x: 0, owner: 0, t: 0.2, life: 1.1 });
    state.fx.push({ kind: 'ring', z: (seg + 13) * TUNE.segLen, x: -0.1, color: RACERS[0].color, t: 0.34, life: 1.15 });
    state.fx.push({ kind: 'ring', z: (seg + 13) * TUNE.segLen, x: -0.1, color: '#00c2ff', t: 0.12, life: 1.15 });
    spray(state, 0, 20, RACERS[0].color);
    spray(state, 3, 36, '#22c55e', 'drop', 1.5);
    spray(state, 3, 18, RACERS[0].color, 'drop', 1.3);
    spray(state, 1, 12, RACERS[1].color);
    floatText(state, 'CHROMA BOMB!', RACERS[0].light);
    state.shake = 0.2;
    return { state, view: 'race' };
  }

  if (name === 'grid') {
    // Ember Mesa start grid: all 8 karts in four readable rows on a
    // patchwork of crew-colour slabs, arch and track name clear above the
    // helmets, GO! launch. POS 5/8, territory just 12%.
    const state = createRace({ trackIndex: 2, seed, laps: 3, mode: 'cup' });
    state.phase = 'race'; state.countdown = 0; state.time = 9.83; state.raceTime = 0.4;
    const p = state.karts[0];
    for (const k of state.karts) {
      k.speed = TUNE.maxSpeed * (0.42 + (k.id % 3) * 0.05);
      k.lap = 1;
    }
    p.boost = 0.7; p.steerVis = 0.2; p.x = 0;
    p.total = -13.5 * TUNE.segLen; // chase camera pulled back: whole grid fits
    const len = state.road.length;
    const gridPlace = (id, dzSegs, x, behind) => {
      const k = state.karts[id];
      k.total = p.total + dzSegs * TUNE.segLen - (behind ? len : 0);
      k.x = x;
    };
    // Four genuinely ahead (POS 5/8); the back rows are staged in frame
    // via a lap offset so the camera sees the full 8-kart grid.
    gridPlace(1, 15, -0.58, false); gridPlace(2, 15, 0.58, false);
    gridPlace(3, 11.5, -0.34, false); gridPlace(4, 11.5, 0.34, false);
    gridPlace(7, 10.5, -0.62, true);
    gridPlace(6, 6.4, -0.62, true); gridPlace(5, 6.4, 0.62, true);
    const playerSeg = state.road.segments.length - 14;
    // Crew-colour slabs under the rows, pink only a sliver (12%).
    const pattern = [[6, 3], [5, 3], [7, 3], [0, 3], [3, 3], [4, 3], [1, 3],
      [2, 3], [0, 2], [3, 4], [4, 4], [1, 4], [2, 4], [5, 4], [0, 3], [6, 4]];
    paintScene(state, 12, playerSeg, pattern);
    spray(state, 0, 22, RACERS[0].color, 'drop', 1.3);
    spray(state, 0, 16, '#ffb400', 'spark', 1.4);
    for (const id of [1, 2, 3, 4, 5, 6]) spray(state, id, 9, RACERS[id].color);
    freezeConfetti(state, 900, 0, 40);
    floatText(state, 'GO!', '#4ade80');
    return { state, view: 'race' };
  }

  if (name === 'podium') {
    // Neon Harbor finish: crossing first, wave crest rolling under the
    // arch, confetti, Prism Cup champion panel beside. Pink owns 58% and
    // the visible road agrees, with cyan/amber slabs still fighting.
    const pattern = [[0, 8], [1, 5], [0, 7], [2, 5], [0, 8], [3, 6], [0, 9],
      [4, 6], [0, 10], [5, 6], [0, 8]];
    const { state, seg } = baseScene(3, seed, 3, 58, pattern, [0.6, 2.4], (s) => s.road.segments.length - 10);
    const p = state.karts[0];
    p.boost = 1.4; p.item = 'comet'; p.steerVis = 0.3; p.lean = 0.12;
    state.wave = { owner: 0, next: seg + 10, left: 40, timer: 0 };
    place(state, 1, 19, -0.62, -1); place(state, 2, 28, 0.34, -1);
    place(state, 3, -10, 0.62, 0, 0.88); place(state, 4, -18, -0.6, 0, 0.86);
    place(state, 5, 40, -0.2, -1); place(state, 6, -27, 0.25, 0, 0.84);
    place(state, 7, -36, -0.3, 0, 0.82);
    spray(state, 0, 24, RACERS[0].color, 'drop', 1.35);
    spray(state, 0, 20, '#ffb400', 'spark', 1.6);
    freezeConfetti(state, seg * TUNE.segLen + 1100, 0, 80);
    floatText(state, 'FINISH — 1ST!', '#ffe9a8');
    const cup = cupOrder({ 0: 93, 1: 74, 2: 66, 3: 58, 4: 49, 5: 41, 6: 33, 7: 24 });
    return { state, view: 'podium', cup };
  }

  return null;
}

export const SHOT_NAMES = ['cover', 'chaos', 'grid', 'podium'];
