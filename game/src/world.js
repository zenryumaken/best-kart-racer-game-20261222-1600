// world.js — the race simulation: 8 karts, paint-territory physics, drift
// boost, the 6 paint items, AI drivers with rubber-banding, lap/checkpoint
// counting, positions, results and Prism Cup points. Fixed-timestep and
// seeded, with zero DOM access, so the browser game, the staged screenshots
// and the Node autotest all run the exact same code.

import { RACERS, ITEMS, CUP_POINTS, TUNE, makeRng } from './config.js';
import { TRACKS } from './tracks.js';
import { buildRoad, segmentAt, paintSegment, paintRun, territoryPct, curveAhead, clamp } from './road.js';

export { territoryPct };

const wrapZ = (z, len) => ((z % len) + len) % len;

// Create a race. mode: 'cup' | 'quick' | 'trial' (trial = solo, no items).
export function createRace({ trackIndex = 0, seed = 7, laps = TUNE.lapsDefault, mode = 'quick' } = {}) {
  const track = TRACKS[((trackIndex % TRACKS.length) + TRACKS.length) % TRACKS.length];
  const road = buildRoad(track, seed);
  const rng = makeRng(seed * 2654435761);
  const solo = mode === 'trial';
  // Grid slots: two columns behind the line, player starts 5th and hunts.
  const gridOrder = [1, 2, 3, 4, 0, 5, 6, 7];
  const karts = RACERS.map((r, id) => {
    const slot = gridOrder.indexOf(id);
    const row = Math.floor(slot / 2), col = slot % 2; // rows spaced below
    return {
      id, isPlayer: id === 0,
      x: col === 0 ? -0.42 : 0.42,
      total: -(row * 3.4 + 2.5) * TUNE.segLen, // distance along race, may be < 0 on grid
      speed: 0, steerVis: 0, lean: 0,
      lap: 0, passedCheckpoint: false, // lap 0 = on the grid, crossing the line starts lap 1 finished: false, finishTime: 0,
      item: null, itemHeldFor: 0,
      boost: 0, comet: 0, shield: 0, spin: 0, spinAngle: 0,
      drift: { active: false, dir: 0, charge: 0 },
      lastSeg: -1, sprayTimer: 0,
      ai: {
        skill: 0.94 + rng() * 0.10,
        lane: (rng() - 0.5) * 1.1,
        laneTimer: 1 + rng() * 3,
        useIn: 1 + rng() * 3,
        launchDelay: rng() * 0.35,
      },
      active: !solo || id === 0,
    };
  });
  return {
    track, trackIndex, road, seed, rng, mode, laps,
    phase: 'countdown', countdown: TUNE.countdownTime,
    time: 0, raceTime: 0, karts,
    fx: [], events: [], shake: 0, wave: null,
    results: null, finalLapShown: false,
    boxSegs: road.segments.filter((s) => s.boxes.length).map((s) => s.index),
  };
}

export const kartZ = (state, kart) => wrapZ(kart.total, state.road.length);
export const player = (state) => state.karts[0];

// Race order: finishers by time, then everyone else by distance covered.
export function standings(state) {
  return [...state.karts].filter((k) => k.active).sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
}
export const positionOf = (state, id) => standings(state).findIndex((k) => k.id === id) + 1;

// --- effects helpers -------------------------------------------------------
function floatText(state, text, color = '#ffffff', big = false) {
  state.fx.push({ kind: 'text', text, color, big, t: 0, life: big ? 2.2 : 1.5 });
}
function burst(state, kart, count, color, shape = 'drop', spread = 1) {
  for (let i = 0; i < count; i++) {
    state.fx.push({
      kind: 'p', kart: kart.id, shape, color,
      ox: (state.rng() - 0.5) * 0.95, oy: state.rng() * 0.2,
      vx: (state.rng() - 0.5) * 2.4 * spread, vy: 1.2 + state.rng() * 2.6,
      g: -6.5, t: 0, life: 0.45 + state.rng() * 0.55,
      size: 0.018 + state.rng() * 0.03,
    });
  }
}
export function confetti(state, z, x, count = 90) {
  for (let i = 0; i < count; i++) {
    state.fx.push({
      kind: 'confetti', z: z + (state.rng() - 0.5) * 900, x: x + (state.rng() - 0.5) * 1.6,
      y: 500 + state.rng() * 900, vy: -(160 + state.rng() * 260),
      vx: (state.rng() - 0.5) * 0.7, rot: state.rng() * 6.28, vr: (state.rng() - 0.5) * 9,
      color: RACERS[Math.floor(state.rng() * 8)].color,
      t: 0, life: 2.6 + state.rng() * 1.6,
    });
  }
}

// --- items -----------------------------------------------------------------
function grantItem(state, kart) {
  const pos = positionOf(state, kart.id);
  const pool = pos <= 2 ? ['turbo', 'shield', 'slick', 'turbo']
    : pos >= 6 ? ['bomb', 'comet', 'magnet', 'turbo', 'bomb']
    : ITEMS.map((i) => i.id);
  kart.item = pool[Math.floor(state.rng() * pool.length)];
  kart.itemHeldFor = 0;
  kart.ai.useIn = 1 + state.rng() * 3;
  if (kart.isPlayer) state.events.push('item');
}

export function useItem(state, kart) {
  if (!kart.item || kart.spin > 0) return;
  const id = kart.item;
  kart.item = null;
  const segIdx = segmentAt(state.road, kartZ(state, kart)).index;
  const me = RACERS[kart.id];
  if (kart.isPlayer) state.events.push('use:' + id);
  if (id === 'turbo') { kart.boost = Math.max(kart.boost, 2); burst(state, kart, 26, '#ffb400', 'spark'); }
  if (id === 'shield') { kart.shield = 6; }
  if (id === 'comet') { kart.comet = 3; kart.boost = Math.max(kart.boost, 3); }
  if (id === 'slick') {
    const s = state.road.segments[(segIdx - 2 + state.road.segments.length) % state.road.segments.length];
    s.slick = kart.id;
    if (kart.isPlayer) floatText(state, 'INK SLICK!', me.light);
  }
  if (id === 'bomb') {
    const changed = paintRun(state.road, segIdx + 2, TUNE.bombSegments, kart.id);
    state.fx.push({ kind: 'ring', z: kartZ(state, kart) + 12 * TUNE.segLen, x: kart.x, color: me.color, t: 0, life: 0.9 });
    state.fx.push({ kind: 'wave', z: kartZ(state, kart) + 12 * TUNE.segLen, x: kart.x, owner: kart.id, t: 0, life: 0.9 });
    for (const other of state.karts) {
      if (!other.active || other.id === kart.id) continue;
      const ahead = other.total - kart.total;
      if (ahead > 0 && ahead < TUNE.bombSegments * TUNE.segLen && Math.abs(other.x - kart.x) < 0.85)
        spinOut(state, other, kart);
    }
    if (kart.isPlayer) {
      state.shake = Math.max(state.shake, 0.35);
      floatText(state, 'CHROMA BOMB!', me.light, true);
      if (changed > 4) floatText(state, `+${Math.round((changed / state.road.segments.length) * 100)}% TERRITORY`, '#ffffff');
    }
  }
  if (id === 'magnet') {
    const changed = paintRun(state.road, segIdx - 10, TUNE.magnetSegments, kart.id);
    for (let i = 0; i < 22; i++)
      state.fx.push({ kind: 'streak', kart: kart.id, angle: state.rng() * 6.28, dist: 1.6 + state.rng(), t: 0, life: 0.6, color: me.color });
    if (kart.isPlayer) floatText(state, `PAINT MAGNET +${Math.max(1, Math.round((changed / state.road.segments.length) * 100))}%`, me.light, true);
  }
}

function spinOut(state, kart, by) {
  if (kart.shield > 0 || kart.comet > 0) {
    if (kart.isPlayer) floatText(state, 'SHIELD BLOCKED IT!', '#a5f3fc');
    return;
  }
  kart.spin = 1.5;
  kart.drift.active = false; kart.drift.charge = 0;
  burst(state, kart, 30, '#1f2430', 'drop');
  if (kart.isPlayer) { floatText(state, 'SPIN OUT!', '#fca5a5', true); state.shake = Math.max(state.shake, 0.4); state.events.push('spin'); }
  else if (by && by.isPlayer) floatText(state, 'SPIN OUT!', '#fde68a');
}

// --- per-kart physics --------------------------------------------------------
function stepKart(state, kart, dt, input) {
  const stats = RACERS[kart.id];
  const seg = segmentAt(state.road, kartZ(state, kart));
  const speedRatio = kart.speed / TUNE.maxSpeed;
  const offroad = Math.abs(kart.x) > TUNE.roadHalf;

  // Top speed: stats, paint surface, boost, off-road, AI rubber-banding.
  let max = TUNE.maxSpeed * (0.86 + 0.20 * stats.speed);
  if (!kart.isPlayer) {
    max *= kart.ai.skill;
    const gap = player(state).total - kart.total;
    if (gap > 6000) max *= 1.045; else if (gap < -6000) max *= 0.965;
  }
  const surface = kart.surface ?? seg.owner;
  if (surface === kart.id) max *= TUNE.ownColorBonus;
  else if (surface >= 0) max *= TUNE.rivalColorDrag;
  if (kart.boost > 0 || kart.comet > 0) max *= 1.42;
  if (offroad && kart.comet <= 0) max = Math.min(max, TUNE.offroadMax);

  let steer = 0, throttle = false, braking = false;
  if (kart.isPlayer) {
    steer = clamp(input.steer || 0, -1, 1);
    throttle = !!input.accel; braking = !!input.brake;
    if (input.itemPressed) useItem(state, kart);
  } else {
    // AI: hold a wandering lane, brake for sharp bends ahead, use items.
    kart.ai.laneTimer -= dt;
    if (kart.ai.laneTimer <= 0) { kart.ai.laneTimer = 1.5 + state.rng() * 3; kart.ai.lane = (state.rng() - 0.5) * 1.25; }
    const { peak } = curveAhead(state.road, kartZ(state, kart));
    const cornerCap = max * (1 - clamp((peak - 2.4) * 0.085, 0, 0.42) * (1.15 - stats.grip));
    throttle = kart.speed < cornerCap && state.raceTime > kart.ai.launchDelay;
    braking = kart.speed > cornerCap * 1.12;
    steer = clamp((kart.ai.lane - kart.x) * 1.6, -1, 1);
    if (kart.item) { kart.ai.useIn -= dt; if (kart.ai.useIn <= 0) useItem(state, kart); }
  }

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.spinAngle += dt * 14;
    kart.speed = Math.max(0, kart.speed - TUNE.brake * 0.8 * dt);
    steer = 0; throttle = false;
  } else {
    kart.spinAngle *= Math.max(0, 1 - dt * 6);
  }

  // Drift (player): hold drift + steer at speed to charge, release to boost.
  const wantDrift = kart.isPlayer && input.drift && steer !== 0 && (kart.drift.active || speedRatio > TUNE.driftMinSpeed) && kart.spin <= 0;
  if (wantDrift) {
    if (!kart.drift.active) { kart.drift.active = true; kart.drift.dir = Math.sign(steer); kart.drift.charge = 0; }
    kart.drift.charge = Math.min(1.4, kart.drift.charge + dt / TUNE.driftChargeTime);
  } else if (kart.drift.active) {
    if (kart.drift.charge > 0.35) {
      kart.boost = Math.max(kart.boost, 0.55 + kart.drift.charge * 1.15);
      floatText(state, 'DRIFT BOOST!', RACERS[0].light);
      state.events.push('boost');
    }
    kart.drift.active = false; kart.drift.charge = 0;
  }

  // Longitudinal.
  if (throttle) kart.speed += TUNE.accel * (kart.boost > 0 ? 1.7 : 1) * dt;
  else if (braking) kart.speed -= TUNE.brake * dt;
  else kart.speed -= TUNE.coast * dt;
  if (offroad && kart.speed > TUNE.offroadMax) kart.speed -= TUNE.offroadDrag * dt;
  if (kart.drift.active) kart.speed -= 900 * dt;
  kart.speed = clamp(kart.speed, 0, max * 1.06);
  if (kart.speed > max) kart.speed = Math.max(max, kart.speed - 4200 * dt);

  // Lateral: steering plus centrifugal push out of bends.
  const gripRate = TUNE.steerRate * (0.75 + 0.45 * stats.grip) * (kart.drift.active ? 1.45 : 1);
  kart.x += steer * gripRate * Math.min(1, speedRatio * 1.6) * dt;
  kart.x -= seg.curve * TUNE.centrifugal * speedRatio * dt;
  kart.x = clamp(kart.x, -2.3, 2.3);
  kart.steerVis += (steer - kart.steerVis) * Math.min(1, dt * 9);
  kart.lean += ((kart.drift.active ? kart.drift.dir * 0.5 : steer * 0.22) - kart.lean) * Math.min(1, dt * 7);

  // Advance, painting every new segment crossed (wide painters also take the
  // segment behind; comet dash paints three wide).
  const prevTotal = kart.total;
  kart.total += kart.speed * dt;
  const nowSeg = segmentAt(state.road, kartZ(state, kart));
  if (nowSeg.index !== kart.lastSeg && kart.speed > 400) {
    kart.surface = nowSeg.owner; // grip/drag from the paint you drove INTO
    paintSegment(state.road, nowSeg.index, kart.id);
    if (stats.paint > 0.8 || kart.comet > 0) paintSegment(state.road, nowSeg.index + 1, kart.id);
    if (kart.comet > 0) paintSegment(state.road, nowSeg.index + 1, kart.id);
    // Ink slick crossing.
    if (nowSeg.slick >= 0 && nowSeg.slick !== kart.id) { const by = state.karts[nowSeg.slick]; nowSeg.slick = -1; spinOut(state, kart, by); }
    // Item boxes.
    if (!kart.item && state.mode !== 'trial') {
      for (const box of nowSeg.boxes) {
        if (box.cool <= 0 && Math.abs(kart.x - box.x) < 0.3) { box.cool = 9; grantItem(state, kart); break; }
      }
    }
    if (nowSeg.checkpoint) kart.passedCheckpoint = true;
    kart.lastSeg = nowSeg.index;
  }

  // Lap counting, gated by the mid-track checkpoint.
  const len = state.road.length;
  if (Math.floor(prevTotal / len) < Math.floor(kart.total / len) && kart.total > 0) {
    if (kart.passedCheckpoint || kart.lap === 0) {
      kart.lap++;
      kart.passedCheckpoint = false;
      if (kart.isPlayer && !kart.finished) {
        if (kart.lap === state.laps) { floatText(state, 'FINAL LAP!', '#fde68a', true); state.events.push('finallap'); }
        else if (kart.lap <= state.laps) floatText(state, `LAP ${kart.lap}/${state.laps}`, '#ffffff');
        // Colour wave rolls ahead on every lap crossing.
        state.wave = { owner: kart.id, next: nowSeg.index + 2, left: 42, timer: 0 };
      }
      if (kart.lap > state.laps && !kart.finished) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        if (kart.isPlayer) {
          confetti(state, kartZ(state, kart), kart.x, 130);
          state.wave = { owner: kart.id, next: nowSeg.index + 2, left: 70, timer: 0 };
          state.events.push('finish');
        }
      }
    }
  }

  // Timers + paint spray particles while moving fast.
  kart.boost = Math.max(0, kart.boost - dt);
  kart.comet = Math.max(0, kart.comet - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  if (kart.item) kart.itemHeldFor += dt;
  kart.sprayTimer -= dt;
  if (kart.speed > 5200 && kart.sprayTimer <= 0) {
    kart.sprayTimer = kart.isPlayer ? 0.03 : 0.09;
    burst(state, kart, kart.drift.active ? 4 : 2, stats.color, kart.drift.active ? 'spark' : 'drop', kart.drift.active ? 1.7 : 1);
    if (kart.drift.active) burst(state, kart, 2, kart.drift.charge > 0.8 ? '#ff8a00' : '#38bdf8', 'spark', 2);
  }
}

// Simple kart-kart separation so the pack never overlaps visually.
function separate(state) {
  const ks = state.karts.filter((k) => k.active);
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const a = ks[i], b = ks[j];
    const dz = b.total - a.total;
    if (Math.abs(dz) < TUNE.segLen * 0.9 && Math.abs(b.x - a.x) < 0.36) {
      const push = (0.36 - Math.abs(b.x - a.x)) / 2 * Math.sign(b.x - a.x || 1);
      a.x = clamp(a.x - push, -2.3, 2.3); b.x = clamp(b.x + push, -2.3, 2.3);
      const behind = dz > 0 ? a : b;
      behind.speed = Math.min(behind.speed, Math.max(a.speed, b.speed) * 0.985);
    }
  }
}

// Advance the whole race by one fixed step. `input` drives the player kart.
export function step(state, dt, input = {}) {
  state.time += dt;
  // Effects always tick (countdown confetti, staged shots, results).
  for (const f of state.fx) {
    f.t += dt;
    if (f.kind === 'p') { f.ox += f.vx * dt; f.oy += f.vy * dt; f.vy += f.g * dt; }
    if (f.kind === 'confetti') { f.y += f.vy * dt; f.x += f.vx * dt; f.rot += f.vr * dt; }
  }
  state.fx = state.fx.filter((f) => f.t < f.life);
  state.shake = Math.max(0, state.shake - dt * 1.6);
  for (const i of state.boxSegs) for (const box of state.road.segments[i].boxes) box.cool = Math.max(0, box.cool - dt);

  // Colour wave: repaint segment by segment rolling down the road.
  if (state.wave) {
    state.wave.timer -= dt;
    while (state.wave.timer <= 0 && state.wave.left > 0) {
      paintSegment(state.road, state.wave.next, state.wave.owner);
      state.wave.next++; state.wave.left--; state.wave.timer += 0.028;
    }
    if (state.wave.left <= 0) state.wave = null;
  }

  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    if (Math.ceil(state.countdown) !== before && state.countdown > 0) state.events.push('count');
    if (state.countdown <= 0) {
      state.phase = 'race';
      floatText(state, 'GO!', '#4ade80', true);
      state.events.push('go');
      confetti(state, kartZ(state, player(state)) + 600, 0, 60);
    }
    return state;
  }
  if (state.phase !== 'race') return state;

  state.raceTime += dt;
  for (const kart of state.karts) if (kart.active) stepKart(state, kart, dt, input);
  separate(state);

  const p = player(state);
  const allDone = state.karts.every((k) => !k.active || k.finished);
  if ((p.finished && state.raceTime > p.finishTime + 2.2) || allDone) {
    // Estimate unfinished times so the results table is always complete.
    for (const k of state.karts) {
      if (k.active && !k.finished) {
        const remaining = state.laps * state.road.length - k.total;
        k.finishTime = state.raceTime + remaining / Math.max(3000, k.speed);
        k.estimated = true;
      }
    }
    state.results = standings(state).map((k) => k.id);
    state.phase = 'finished';
  }
  return state;
}

// Autopilot used by the autotest and the staged screenshots: steer for a
// racing line, drift the sharp bends, fire items when held.
export function autopilotInput(state) {
  const p = player(state);
  const { avg, peak } = curveAhead(state.road, kartZ(state, p), 18);
  const targetX = clamp(-avg * 0.14, -0.62, 0.62);
  return {
    steer: clamp((targetX - p.x) * 1.7, -1, 1),
    accel: true,
    brake: peak > 5 && p.speed > TUNE.maxSpeed * 0.82,
    drift: peak > 3.4 && p.speed > TUNE.maxSpeed * 0.55,
    itemPressed: !!p.item && p.itemHeldFor > 1.2,
  };
}

// Prism Cup bookkeeping: standings is {kartId: points}.
export function applyCupPoints(standingsMap, results) {
  const next = { ...standingsMap };
  results.forEach((id, place) => { next[id] = (next[id] || 0) + CUP_POINTS[place]; });
  return next;
}
export function cupOrder(standingsMap) {
  return RACERS.map((r, id) => ({ id, name: r.name, pts: standingsMap[id] || 0 }))
    .sort((a, b) => b.pts - a.pts || a.id - b.id);
}
