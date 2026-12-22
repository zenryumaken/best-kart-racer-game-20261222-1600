// road.js — builds a circuit's segment list from its section script and owns
// the paint-territory bookkeeping. A segment is the unit of the whole game:
// it has a curve, a height, roadside props, item boxes, an optional ink
// slick, and a paint owner (the crew who last drove over it, -1 = bare).
// Pure logic, no DOM — the Node autotest imports this directly.

import { TUNE, makeRng } from './config.js';

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Expand a track's [enter, hold, leave, curve, hill] sections into segments.
// Curve eases in/out so bends feel like real corners; hill is spread across
// the section with a cosine ease. A final linear correction closes the loop
// so the last segment meets the first at the same height.
export function buildRoad(track, seed = 7) {
  const rng = makeRng(seed * 7919 + track.id.length * 131);
  const segments = [];
  let y = 0;
  const push = (curve, y1, y2) => {
    segments.push({
      index: segments.length, curve, y1, y2,
      owner: -1, slick: -1, boxes: [], prop: null, checkpoint: false,
    });
  };
  for (const [enter, hold, leave, curve, hill] of track.sections) {
    const total = enter + hold + leave;
    const startY = y, endY = y + hill;
    let n = 0;
    for (let i = 0; i < enter; i++, n++)
      push(easeIn(0, curve, i / enter), easeInOut(startY, endY, n / total), easeInOut(startY, endY, (n + 1) / total));
    for (let i = 0; i < hold; i++, n++)
      push(curve, easeInOut(startY, endY, n / total), easeInOut(startY, endY, (n + 1) / total));
    for (let i = 0; i < leave; i++, n++)
      push(easeInOut(curve, 0, i / leave), easeInOut(startY, endY, n / total), easeInOut(startY, endY, (n + 1) / total));
    y = endY;
  }
  // Close the height loop.
  const drift = segments[segments.length - 1].y2 - segments[0].y1;
  if (drift !== 0) {
    segments.forEach((s, i) => {
      const f = i / segments.length, g = (i + 1) / segments.length;
      s.y1 -= drift * f; s.y2 -= drift * g;
    });
  }
  // Roadside props and item-box rows, seeded so every run matches.
  const n = segments.length;
  for (let i = 14; i < n; i++) {
    const s = segments[i];
    if (rng() < 0.42) {
      const side = rng() < 0.5 ? -1 : 1;
      s.prop = {
        kind: track.props[Math.floor(rng() * track.props.length)],
        offset: side * (1.7 + rng() * 2.6),
        scale: 0.85 + rng() * 0.7,
        hue: Math.floor(rng() * 8),
      };
    }
    if (i % TUNE.itemBoxEvery === 20) {
      s.boxes = [-0.55, 0, 0.55].map((x) => ({ x, cool: 0 }));
    }
  }
  segments[Math.floor(n / 2)].checkpoint = true;
  return {
    segments,
    length: n * TUNE.segLen,
    counts: new Array(8).fill(0), // painted segments per crew
    bare: n,
  };
}

// Segment containing world distance z (wraps around the circuit).
export function segmentAt(road, z) {
  const n = road.segments.length;
  const i = Math.floor(z / TUNE.segLen) % n;
  return road.segments[i < 0 ? i + n : i];
}

// Repaint one segment for a crew, keeping territory counts exact.
export function paintSegment(road, index, owner) {
  const n = road.segments.length;
  const s = road.segments[((index % n) + n) % n];
  if (s.owner === owner) return false;
  if (s.owner >= 0) road.counts[s.owner]--; else road.bare--;
  s.owner = owner;
  if (owner >= 0) road.counts[owner]++; else road.bare++;
  return true;
}

// Paint a run of segments (Chroma Bomb / Paint Magnet / colour wave).
export function paintRun(road, fromIndex, count, owner) {
  let changed = 0;
  for (let i = 0; i < count; i++) if (paintSegment(road, fromIndex + i, owner)) changed++;
  return changed;
}

// Territory share of the whole circuit, 0..100.
export function territoryPct(road, owner) {
  return (road.counts[owner] / road.segments.length) * 100;
}

// Average curve over the next few segments — AI braking and camera lean.
export function curveAhead(road, z, span = 14) {
  const base = Math.floor(z / TUNE.segLen);
  let sum = 0, peak = 0;
  for (let i = 2; i < span; i++) {
    const s = road.segments[(base + i) % road.segments.length];
    sum += s.curve;
    peak = Math.max(peak, Math.abs(s.curve));
  }
  return { avg: sum / (span - 2), peak };
}

export { clamp };
