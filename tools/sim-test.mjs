// sim-test.mjs — headless autotest for CHROMA GRAND PRIX. Imports the pure
// simulation modules (no DOM) and asserts the shipped counts, paint
// territory, lap/race completion, cup points, item effects, drift boost,
// surface speed rules and same-seed determinism. Run: node tools/sim-test.mjs

import { RACERS, ITEMS, CUP_POINTS, TUNE } from '../game/src/config.js';
import { TRACKS } from '../game/src/tracks.js';
import { buildRoad, paintSegment, territoryPct } from '../game/src/road.js';
import { createRace, step, autopilotInput, useItem, applyCupPoints, cupOrder, player, positionOf } from '../game/src/world.js';
import { buildShot } from '../game/src/shots.js';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${detail}`); }
}
const DT = 1 / 60;
function drive(state, seconds, inputFn = autopilotInput) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps && state.phase !== 'finished'; i++) step(state, DT, inputFn(state));
  return state;
}

console.log('CHROMA GRAND PRIX — sim autotest');

// Shipped counts.
check('4 tracks', TRACKS.length === 4);
check('8 racers', RACERS.length === 8);
check('6 paint items', ITEMS.length === 6);
check('cup points table has 8 places', CUP_POINTS.length === 8);

// Every circuit builds a closed loop of segments.
for (const [i, track] of TRACKS.entries()) {
  const road = buildRoad(track, 7);
  check(`track ${i + 1} ${track.name}: ${road.segments.length} segments, loop closed`,
    road.segments.length > 500 && Math.abs(road.segments.at(-1).y2 - road.segments[0].y1) < 1);
  check(`track ${i + 1} has item boxes + checkpoint`,
    road.segments.some((s) => s.boxes.length) && road.segments.some((s) => s.checkpoint));
}

// Territory changes while driving.
{
  const s = drive(createRace({ trackIndex: 0, seed: 7, laps: 3 }), 14);
  const terr = territoryPct(s.road, 0);
  check(`paint territory grows while driving (${terr.toFixed(1)}%)`, terr > 2);
  const painted = s.road.counts.reduce((a, b) => a + b, 0);
  check(`rivals paint too (${painted} segments owned)`, painted > s.road.segments.length * 0.5);
  check('player position is a real race position', positionOf(s, 0) >= 1 && positionOf(s, 0) <= 8);
}

// Lap counting completes a full 3-lap race with a full results table.
{
  const s = drive(createRace({ trackIndex: 0, seed: 11, laps: 3 }), 240);
  check('3-lap race finishes', s.phase === 'finished', `phase=${s.phase} lap=${player(s).lap}`);
  check('results list all 8 racers once',
    Array.isArray(s.results) && s.results.length === 8 && new Set(s.results).size === 8);
  check(`player finish time recorded (${player(s).finishTime.toFixed(1)}s)`, player(s).finishTime > 20);
}

// Prism Cup: four 1-lap races accumulate points to a champion.
{
  let points = {};
  for (let t = 0; t < 4; t++) {
    const s = drive(createRace({ trackIndex: t, seed: 21 + t, laps: 1, mode: 'cup' }), 160);
    check(`cup race ${t + 1} (${TRACKS[t].name}) finishes`, s.phase === 'finished');
    points = applyCupPoints(points, s.results);
  }
  const total = Object.values(points).reduce((a, b) => a + b, 0);
  check('cup points total = 4 races x table', total === 4 * CUP_POINTS.reduce((a, b) => a + b, 0), `total=${total}`);
  const order = cupOrder(points);
  check(`cup champion decided (${order[0].name} ${order[0].pts} pts)`, order[0].pts >= order[1].pts && order.length === 8);
}

// Determinism: same seed + same inputs = identical outcome.
{
  const run = () => {
    const s = drive(createRace({ trackIndex: 2, seed: 99, laps: 3 }), 45);
    return [Math.round(player(s).total), s.road.counts.join(','), positionOf(s, 0)].join('|');
  };
  const a = run(), b = run();
  check('same seed reproduces identical race', a === b, `${a} vs ${b}`);
}

// Item effects.
{
  const s = createRace({ trackIndex: 0, seed: 5, laps: 3 });
  s.phase = 'race'; s.countdown = 0;
  const p = player(s);
  p.total = 300 * TUNE.segLen; p.speed = 9000;
  const before = s.road.counts[0];
  p.item = 'bomb'; useItem(s, p);
  check('chroma bomb repaints the corner', s.road.counts[0] >= before + 20);
  p.item = 'shield'; useItem(s, p);
  check('bubble shield arms', p.shield > 0);
  p.item = 'slick'; useItem(s, p);
  check('ink slick drops behind', s.road.segments.some((seg) => seg.slick === 0));
  const beforeMagnet = s.road.counts[0];
  p.item = 'magnet'; useItem(s, p);
  check('paint magnet steals road', s.road.counts[0] >= beforeMagnet);
  p.item = 'turbo'; useItem(s, p);
  check('turbo can boosts', p.boost > 0);
  p.item = 'comet'; useItem(s, p);
  check('comet dash engages', p.comet > 0 && p.boost > 0);
}

// Drift charge converts to boost on release.
{
  const s = createRace({ trackIndex: 0, seed: 5, laps: 3 });
  s.phase = 'race'; s.countdown = 0;
  const p = player(s);
  p.total = 200 * TUNE.segLen; p.speed = TUNE.maxSpeed * 0.9; p.x = -0.6;
  for (let i = 0; i < 80; i++) step(s, DT, { steer: 0.55, accel: true, drift: true });
  const charged = p.drift.charge;
  step(s, DT, { steer: 0, accel: true, drift: false });
  check(`drift charges (${charged.toFixed(2)}) and releases into boost`, charged > 0.5 && p.boost > 0);
}

// Surface rules: own colour is faster than rival colour.
{
  const speedOn = (owner) => {
    const s = createRace({ trackIndex: 0, seed: 5, laps: 3 });
    s.phase = 'race'; s.countdown = 0;
    for (let i = 0; i < s.road.segments.length; i++) paintSegment(s.road, i, owner);
    const p = player(s);
    p.total = 200 * TUNE.segLen; p.speed = TUNE.maxSpeed * 0.95; p.x = 0;
    // AI repainting is disabled by parking them far behind at zero speed.
    for (const k of s.karts) if (!k.isPlayer) { k.total = -5000; k.speed = 0; }
    for (let i = 0; i < 150; i++) step(s, DT, { steer: 0, accel: true });
    return p.speed;
  };
  const own = speedOn(0), rival = speedOn(1);
  check(`own colour outruns rival colour (${Math.round(own)} > ${Math.round(rival)})`, own > rival * 1.12);
}

// Staged screenshot scenes carry the exact HUD states the storyboard locks.
{
  const expect = {
    cover: { pos: 1, lap: 2, terr: 47 },
    chaos: { pos: 4, lap: 3, terr: 31 },
    grid: { pos: 5, lap: 1, terr: 12 },
    podium: { pos: 1, lap: 3, terr: 58 },
  };
  for (const [name, want] of Object.entries(expect)) {
    const { state } = buildShot(name, 7);
    const pos = positionOf(state, 0);
    const terr = Math.round(territoryPct(state.road, 0));
    check(`shot ${name}: POS ${pos}/8 LAP ${player(state).lap}/3 TERRITORY ${terr}%`,
      pos === want.pos && player(state).lap === want.lap && terr === want.terr);
    check(`shot ${name}: all 8 karts active`, state.karts.every((k) => k.active));
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
