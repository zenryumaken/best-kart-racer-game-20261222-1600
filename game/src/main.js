// main.js — boot and game flow for CHROMA GRAND PRIX. Owns the canvas, the
// fixed-timestep loop (60 Hz simulation, render every animation frame),
// screen flow (menu → countdown → race → results → cup points → podium),
// pause/mute, and the deterministic ?shot= screenshot mode used by
// tools/shots.mjs. Simulation lives in world.js, drawing in render.js.

import { TUNE } from './config.js';
import { createRace, step, player, applyCupPoints, cupOrder } from './world.js';
import { drawRace, drawMenu, drawResults, drawPodium } from './render.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { buildShot } from './shots.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// --- screenshot mode: one deterministic staged frame, then stop -------------
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
if (shotName) {
  const seed = Number(params.get('seed') || 7);
  const shot = buildShot(shotName, seed);
  if (shot) {
    if (shot.view === 'podium') drawPodium(ctx, W, H, shot.state, shot.cup);
    else drawRace(ctx, W, H, shot.state);
    document.title = `CHROMA GRAND PRIX — ${shotName}`;
    window.__shotReady = true;
  }
} else {
  startGame();
}

function startGame() {
  const input = new Input(canvas);
  const audio = new GameAudio();
  const menu = { mode: 0, trackIndex: 0, laps: 3, row: 0 }; // mode 0 cup, 1 quick, 2 trial
  let screen = 'menu'; // menu | race | results | podium
  let state = null;
  let cup = null;      // { race: 1..4, points: {id: pts} }
  let paused = false;
  let menuTime = 0;
  let lastResultsFor = null;

  const modeName = () => ['cup', 'quick', 'trial'][menu.mode];

  function startRace(trackIndex) {
    state = createRace({
      trackIndex,
      seed: (Date.now() % 100000) + trackIndex * 17,
      laps: menu.laps,
      mode: modeName(),
    });
    screen = 'race';
    paused = false;
    lastResultsFor = null;
  }

  function confirm() {
    audio.ensure();
    if (screen === 'menu') {
      cup = menu.mode === 0 ? { race: 1, points: {} } : null;
      startRace(menu.mode === 0 ? 0 : menu.trackIndex);
    } else if (screen === 'results') {
      if (cup && cup.race < 4) { cup.race++; startRace(cup.race - 1); }
      else if (cup) screen = 'podium';
      else screen = 'menu';
    } else if (screen === 'podium') {
      screen = 'menu'; cup = null;
    }
  }

  function handleEvents() {
    for (const ev of input.drainEvents()) {
      if (ev === 'mute') { audio.ensure(); audio.toggleMute(); }
      else if (ev === 'pause' && screen === 'race') paused = !paused;
      else if (ev === 'confirm') confirm();
      else if (screen === 'menu') {
        if (ev === 'up') menu.row = (menu.row + 2) % 3;
        if (ev === 'down') menu.row = (menu.row + 1) % 3;
        const dir = ev === 'left' ? -1 : ev === 'right' ? 1 : 0;
        if (dir && menu.row === 0) menu.mode = (menu.mode + dir + 3) % 3;
        if (dir && menu.row === 1) menu.trackIndex = (menu.trackIndex + dir + 4) % 4;
        if (dir && menu.row === 2) menu.laps = [1, 3, 5][([1, 3, 5].indexOf(menu.laps) + dir + 3) % 3];
      }
    }
  }

  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    handleEvents();
    menuTime += dt;

    if (screen === 'menu') {
      drawMenu(ctx, W, H, menu, menuTime);
      audio.setEngine(0, false);
      return;
    }
    if (!state) { screen = 'menu'; return; }

    if (screen === 'race' && !paused) {
      acc += dt;
      let guard = 0;
      while (acc >= STEP && guard++ < 5) {
        step(state, STEP, input.snapshot());
        acc -= STEP;
        for (const ev of state.events.splice(0)) audio.play(ev);
        if (state.phase === 'finished' && lastResultsFor !== state) {
          lastResultsFor = state;
          if (cup) cup.points = applyCupPoints(cup.points, state.results);
          screen = 'results';
          break;
        }
      }
      if (guard >= 5) acc = 0;
    } else {
      input.snapshot(); // drain queued item presses outside races
    }

    // Screen shake from bombs/spins.
    ctx.save();
    if (state.shake > 0) {
      const m = state.shake * 14;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    if (screen === 'results') {
      drawResults(ctx, W, H, state, cup ? { race: cup.race } : null);
    } else if (screen === 'podium') {
      state.time += dt; // keep confetti/flags alive behind the panel
      drawPodium(ctx, W, H, state, cupOrder(cup ? cup.points : {}));
    } else {
      drawRace(ctx, W, H, state);
      if (paused) {
        ctx.fillStyle = 'rgba(8,8,26,0.55)'; ctx.fillRect(0, 0, W, H);
        ctx.font = 'italic 900 84px "Arial Black",sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff'; ctx.fillText('PAUSED', W / 2, H / 2);
      }
    }
    ctx.restore();
    audio.setEngine(player(state).speed / TUNE.maxSpeed, screen === 'race' && !paused);
  }
  requestAnimationFrame(frame);
}
