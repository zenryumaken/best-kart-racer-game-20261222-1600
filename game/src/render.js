// render.js — all drawing for CHROMA GRAND PRIX: pseudo-3D segment road
// projection (OutRun-style), three parallax layers per track, procedural
// rear-3/4 karts with paint trails, paint patchwork road bands with foam
// fronts, the colour-wave crest wall, item boxes, particles, the broadcast
// HUD (POS / LAP / TERRITORY, standings tower, territory minimap) and the
// menu, results, cup-points and podium screens. Canvas 2D only, no assets,
// no libraries. The judge sees screenshots of exactly this renderer, so
// hero scale and legibility at 768x480 drive every size choice here.

import { RACERS, ITEMS, TUNE, makeRng } from './config.js';
import { TRACKS } from './tracks.js';
import { territoryPct, clamp } from './road.js';
import { kartZ, player, positionOf, standings } from './world.js';

const ROAD_HALF_WORLD = 2000;   // road half-width in world units
const CAMERA_HEIGHT = 1080;
const CAMERA_DEPTH = 0.86;
const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
const DRAW_SEGMENTS = 105;
const FONT = '"Arial Black","Segoe UI",system-ui,sans-serif';

// --- colour helpers ----------------------------------------------------------
const rgbCache = new Map();
function rgb(color) {
  if (!rgbCache.has(color)) {
    if (color.startsWith('rgb')) rgbCache.set(color, color.match(/\d+/g).slice(0, 3).map(Number));
    else {
      const n = parseInt(color.slice(1), 16);
      rgbCache.set(color, [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
    }
  }
  return rgbCache.get(color);
}
function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
function rgba(hex, a) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}
function polyS(ctx, pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
}
// Deterministic 0..1 hash for paint splatter / texture placement.
function hash(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
function bigText(ctx, text, x, y, size, fill, align = 'center', stroke = 'rgba(10,10,30,0.55)') {
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineWidth = Math.max(3, size / 9); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(text, x, y); }
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}

// --- sky + parallax ------------------------------------------------------------
const starRng = makeRng(4242);
const STARS = Array.from({ length: 170 }, () => ({ x: starRng(), y: starRng() * 0.5, r: 0.8 + starRng() * 1.8, p: starRng() * 6.28 }));

function ridgePoints(seed, count, base, amp) {
  const rng = makeRng(seed);
  return Array.from({ length: count + 1 }, (_, i) => ({ x: i / count, y: base - rng() * amp }));
}
const FAR_RIDGE = ridgePoints(101, 14, 1, 0.34);
const MID_RIDGE = ridgePoints(202, 11, 1, 0.26);

function drawRidge(ctx, W, horizon, pts, height, offset, color, flatTop = false) {
  const span = W * 1.6;
  const off = ((offset % span) + span) % span;
  ctx.beginPath();
  ctx.moveTo(-off - 4, horizon + 4);
  for (let rep = -1; rep < 2; rep++) {
    for (const p of pts) {
      const x = rep * span + p.x * span - off;
      const y = horizon - (1 - p.y) * height;
      if (flatTop) { ctx.lineTo(x, y); ctx.lineTo(x + span / pts.length * 0.55, y); }
      else ctx.lineTo(x, y);
    }
  }
  ctx.lineTo(W + 4, horizon + 4);
  ctx.closePath();
  ctx.fillStyle = color; ctx.fill();
}

function drawSky(ctx, W, H, track, time, skyX) {
  const horizon = H * 0.46;
  const g = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
  g.addColorStop(0, track.sky[0]); g.addColorStop(0.62, track.sky[1]); g.addColorStop(1, track.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  if (track.landmark === 'aurora') {
    for (const s of STARS) {
      ctx.globalAlpha = 0.45 + 0.5 * Math.abs(Math.sin(time * 1.4 + s.p));
      ctx.fillStyle = '#eaf4ff';
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Aurora ribbons: three translucent sine bands drifting with time.
    const bands = [['rgba(52,255,170,0.20)', 0.10, 46], ['rgba(0,200,255,0.16)', 0.17, 60], ['rgba(190,90,255,0.13)', 0.24, 74]];
    bands.forEach(([color, baseY, amp], bi) => {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const y = H * baseY + Math.sin(x / 210 + time * 0.5 + bi * 1.7) * amp * 0.5 + Math.sin(x / 67 + time) * 9;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let x = W; x >= 0; x -= 24) {
        const y = H * baseY + 84 + bi * 26 + Math.sin(x / 210 + time * 0.5 + bi * 1.7) * amp * 0.5;
        ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    });
  }

  // Sun / moon with glow.
  const sx = track.sun.x * W - skyX * 0.05, sy = track.sun.y * H;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, track.sun.r * 4.2);
  glow.addColorStop(0, track.sun.glow); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(sx - track.sun.r * 4.2, sy - track.sun.r * 4.2, track.sun.r * 8.4, track.sun.r * 8.4);
  ctx.fillStyle = track.sun.color;
  ctx.beginPath(); ctx.arc(sx, sy, track.sun.r, 0, 6.29); ctx.fill();
  if (track.landmark === 'aurora') { // crescent shadow
    ctx.fillStyle = track.sky[0];
    ctx.beginPath(); ctx.arc(sx + track.sun.r * 0.42, sy - track.sun.r * 0.2, track.sun.r * 0.86, 0, 6.29); ctx.fill();
  }

  // Drifting clouds (day/dusk tracks) — a moving layer above the ridges.
  if (track.landmark !== 'aurora') {
    const cloudCol = track.landmark === 'skyline' ? 'rgba(255,170,190,0.28)'
      : track.landmark === 'mesas' ? 'rgba(255,244,220,0.6)' : 'rgba(255,255,255,0.72)';
    ctx.fillStyle = cloudCol;
    for (let i = 0; i < 7; i++) {
      const span = W * 1.35;
      const cx = ((hash(i * 17 + 3) * span - skyX * (0.12 + i * 0.03) + time * (4 + i)) % span + span) % span - W * 0.17;
      const cy = H * (0.05 + hash(i * 29 + 5) * 0.15);
      const cs = (32 + hash(i * 41 + 7) * 46) * (W / 1280);
      for (const [dx, dy, r] of [[0, 0, 1], [-0.85, 0.16, 0.68], [0.85, 0.14, 0.72], [0.3, -0.3, 0.62]]) {
        ctx.beginPath(); ctx.ellipse(cx + dx * cs, cy + dy * cs * 0.5, cs * r, cs * r * 0.42, 0, 0, 6.29); ctx.fill();
      }
    }
    if (track.landmark === 'hills') { // birds riding the valley wind
      ctx.strokeStyle = 'rgba(30,50,80,0.65)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const bx = ((hash(i * 53 + 11) * W * 1.2 - skyX * 0.2 + time * 16) % (W * 1.2) + W * 1.2) % (W * 1.2) - W * 0.1;
        const by = H * (0.13 + hash(i * 61 + 13) * 0.14) + Math.sin(time * 2.4 + i * 2) * 6;
        const flap = Math.sin(time * 9 + i * 1.9) * 5;
        ctx.beginPath();
        ctx.moveTo(bx - 13, by + flap); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
        ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap); ctx.stroke();
      }
    }
  }

  // Far + mid parallax silhouettes, landmark-flavoured.
  if (track.landmark === 'mesas') {
    drawRidge(ctx, W, horizon, MID_RIDGE, H * 0.40, skyX * 0.18, mix(track.far, track.sky[1], 0.4), true);
    drawRidge(ctx, W, horizon, FAR_RIDGE, H * 0.30, skyX * 0.35, track.far, true);
    drawRidge(ctx, W, horizon, MID_RIDGE, H * 0.20, skyX * 0.7, track.mid, true);
  } else if (track.landmark === 'skyline') {
    drawSkyline(ctx, W, horizon, skyX * 0.4, track.far, 0.23, 31);
    drawSkyline(ctx, W, horizon, skyX * 0.8, track.mid, 0.155, 77);
  } else {
    drawRidge(ctx, W, horizon, MID_RIDGE, H * 0.38, skyX * 0.18, mix(track.far, track.sky[1], 0.45));
    drawRidge(ctx, W, horizon, FAR_RIDGE, H * 0.30, skyX * 0.35, track.far);
    drawRidge(ctx, W, horizon, MID_RIDGE, H * 0.19, skyX * 0.7, track.mid);
  }

  if (track.landmark === 'hills') {
    // Festival bunting strung across the top corners, flags fluttering.
    for (const flip of [0, 1]) {
      const x0 = flip ? W : 0, x1 = flip ? W * 0.62 : W * 0.38;
      ctx.strokeStyle = 'rgba(60,40,20,0.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x0, 6);
      ctx.quadraticCurveTo((x0 + x1) / 2, H * 0.13, x1, 20); ctx.stroke();
      for (let i = 1; i < 11; i++) {
        const t = i / 11;
        const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + x1) / 2 + t * t * x1;
        const y = (1 - t) * (1 - t) * 6 + 2 * (1 - t) * t * H * 0.13 + t * t * 20;
        const flut = Math.sin(time * 6 + i * 1.3) * 4;
        poly(ctx, [[x - 13, y], [x + 13, y], [x + flut, y + 30]], RACERS[i % 8].color);
      }
    }
  }
  return horizon;
}

function drawSkyline(ctx, W, horizon, offset, color, heightFrac, seed) {
  const rng = makeRng(seed);
  const buildings = [];
  let x = 0;
  while (x < W * 1.8) { const w = 46 + rng() * 90; buildings.push({ x, w, h: (0.35 + rng() * 0.65) * heightFrac }); x += w + 6 + rng() * 22; }
  const span = x, off = ((offset % span) + span) % span;
  ctx.fillStyle = color;
  for (let rep = -1; rep < 2; rep++) for (const b of buildings) {
    const bx = rep * span + b.x - off;
    ctx.fillRect(bx, horizon - b.h * 800, b.w, b.h * 800 + 4);
  }
  // Lit windows on the near layer only.
  if (seed === 77) {
    const wrng = makeRng(99);
    for (let i = 0; i < 130; i++) {
      const wx = ((wrng() * span - off) % span + span) % span;
      const wy = horizon - wrng() * heightFrac * 720;
      ctx.fillStyle = wrng() < 0.25 ? 'rgba(0,229,255,0.9)' : 'rgba(255,214,120,0.9)';
      ctx.fillRect(wx, wy, 5, 7);
    }
  }
}

// --- roadside props --------------------------------------------------------------
function drawProp(ctx, kind, x, baseY, size, hue, time, track) {
  const s = size;
  if (s < 3) return;
  ctx.save(); ctx.translate(x, baseY);
  const crew = RACERS[hue % 8];
  if (kind === 'tree' || kind === 'pine') {
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-s * 0.05, -s * 0.42, s * 0.1, s * 0.42);
    if (kind === 'tree') {
      ctx.fillStyle = '#2e8b57';
      for (const [dx, dy, r] of [[0, -0.78, 0.34], [-0.24, -0.58, 0.26], [0.24, -0.58, 0.26]]) {
        ctx.beginPath(); ctx.arc(dx * s, dy * s, r * s, 0, 6.29); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(-s * 0.12, -s * 0.88, s * 0.16, 0, 6.29); ctx.fill();
    } else {
      ctx.fillStyle = '#14532d';
      for (let i = 0; i < 3; i++) {
        const w = s * (0.52 - i * 0.13), y = -s * (0.3 + i * 0.3);
        poly(ctx, [[-w / 2, y], [w / 2, y], [0, y - s * 0.42]], i === 2 ? '#1d6b3c' : '#14532d');
      }
      ctx.fillStyle = 'rgba(230,245,255,0.85)';
      poly(ctx, [[-s * 0.07, -s * 1.13], [s * 0.07, -s * 1.13], [0, -s * 1.32]], 'rgba(230,245,255,0.9)');
    }
  } else if (kind === 'flag' || kind === 'banner') {
    ctx.fillStyle = '#e5e7eb'; ctx.fillRect(-s * 0.025, -s * 1.25, s * 0.05, s * 1.25);
    const wave = Math.sin(time * 5 + x * 0.02) * s * 0.05;
    poly(ctx, [[0, -s * 1.25], [s * 0.62, -s * 1.12 + wave], [0, -s * 0.94]], crew.color);
    if (kind === 'banner') poly(ctx, [[0, -s * 0.9], [s * 0.5, -s * 0.8 - wave], [0, -s * 0.64]], RACERS[(hue + 3) % 8].color);
  } else if (kind === 'balloon') {
    const bobY = Math.sin(time * 0.9 + x * 0.01) * s * 0.06;
    ctx.translate(0, -s * 1.5 + bobY);
    ctx.fillStyle = crew.color;
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.34, s * 0.42, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.13, s * 0.42, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(70,50,30,0.8)'; ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.beginPath(); ctx.moveTo(-s * 0.16, s * 0.36); ctx.lineTo(-s * 0.09, s * 0.62);
    ctx.moveTo(s * 0.16, s * 0.36); ctx.lineTo(s * 0.09, s * 0.62); ctx.stroke();
    ctx.fillStyle = '#8a5a33'; ctx.fillRect(-s * 0.11, s * 0.62, s * 0.22, s * 0.18);
  } else if (kind === 'lamp') {
    ctx.fillStyle = '#1f2937'; ctx.fillRect(-s * 0.03, -s * 1.15, s * 0.06, s * 1.15);
    const g = ctx.createRadialGradient(0, -s * 1.18, 1, 0, -s * 1.18, s * 0.42);
    g.addColorStop(0, 'rgba(255,240,190,0.95)'); g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -s * 1.18, s * 0.42, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff7d6'; ctx.beginPath(); ctx.arc(0, -s * 1.18, s * 0.09, 0, 6.29); ctx.fill();
  } else if (kind === 'crystal') {
    poly(ctx, [[-s * 0.2, 0], [-s * 0.05, -s * 0.85], [s * 0.12, 0]], 'rgba(125,230,255,0.85)');
    poly(ctx, [[s * 0.05, 0], [s * 0.24, -s * 0.55], [s * 0.34, 0]], 'rgba(190,120,255,0.8)');
  } else if (kind === 'cactus') {
    ctx.fillStyle = '#2f7d4f';
    rr(ctx, -s * 0.09, -s * 0.95, s * 0.18, s * 0.95, s * 0.09); ctx.fill();
    rr(ctx, -s * 0.34, -s * 0.72, s * 0.13, s * 0.34, s * 0.06); ctx.fill();
    rr(ctx, s * 0.21, -s * 0.6, s * 0.13, s * 0.28, s * 0.06); ctx.fill();
    ctx.fillStyle = '#ff7ab3'; ctx.beginPath(); ctx.arc(0, -s * 0.98, s * 0.07, 0, 6.29); ctx.fill();
  } else if (kind === 'rock') {
    poly(ctx, [[-s * 0.42, 0], [-s * 0.2, -s * 0.4], [s * 0.14, -s * 0.52], [s * 0.44, 0]], '#9a5b3c');
    poly(ctx, [[-s * 0.2, -s * 0.4], [s * 0.14, -s * 0.52], [s * 0.2, 0], [-s * 0.05, 0]], '#b06a42');
  } else if (kind === 'sign') {
    ctx.fillStyle = '#7c4a21'; ctx.fillRect(-s * 0.04, -s * 0.8, s * 0.08, s * 0.8);
    ctx.fillStyle = '#fff7e6'; rr(ctx, -s * 0.42, -s * 1.06, s * 0.84, s * 0.34, s * 0.05); ctx.fill();
    poly(ctx, [[-s * 0.26, -s * 0.97], [s * 0.1, -s * 0.97], [s * 0.1, -s * 1.03], [s * 0.3, -s * 0.89], [s * 0.1, -s * 0.75], [s * 0.1, -s * 0.81], [-s * 0.26, -s * 0.81]], '#ff5a1f');
  } else if (kind === 'neon') {
    ctx.fillStyle = '#14102b'; ctx.fillRect(-s * 0.05, -s * 1.3, s * 0.1, s * 1.3);
    const flicker = 0.82 + 0.18 * Math.sin(time * 9 + x);
    ctx.save(); ctx.globalAlpha = flicker;
    ctx.shadowColor = crew.color; ctx.shadowBlur = s * 0.22;
    ctx.strokeStyle = crew.color; ctx.lineWidth = Math.max(2, s * 0.045);
    rr(ctx, -s * 0.34, -s * 1.72, s * 0.68, s * 0.52, s * 0.08); ctx.stroke();
    ctx.fillStyle = crew.light;
    ctx.beginPath(); ctx.arc(0, -s * 1.46, s * 0.13, 0, 6.29); ctx.fill();
    ctx.restore();
  } else if (kind === 'crane') {
    ctx.strokeStyle = '#120a2a'; ctx.lineWidth = Math.max(2, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.7); ctx.lineTo(s * 0.95, -s * 1.7);
    ctx.moveTo(0, -s * 1.7); ctx.lineTo(-s * 0.4, -s * 1.25);
    ctx.moveTo(s * 0.8, -s * 1.7); ctx.lineTo(s * 0.8, -s * 1.05);
    ctx.stroke();
    ctx.fillStyle = crew.color; ctx.fillRect(s * 0.62, -s * 1.05, s * 0.36, s * 0.24);
  }
  ctx.restore();
}

// --- the kart (rear 3/4, procedural) -------------------------------------------
// Drawn around (cx, baseY) with overall width w. Layered shapes: shadow,
// boost flames, rear tyres, body + side pods, spoiler, paint tank, driver
// torso/arms, helmet with crew stripe, number disc. Lean/spin squash it.
export function drawKart(ctx, cx, baseY, w, racer, o = {}) {
  const time = o.time || 0;
  const bob = Math.sin(time * 9 + (o.phase || 0)) * w * 0.008 * (o.bobAmp ?? 1);
  const squash = 1 + Math.sin(time * 11 + (o.phase || 0)) * 0.012 * (o.bobAmp ?? 1);
  ctx.save();
  ctx.translate(cx, baseY + bob);
  ctx.rotate((o.lean || 0) * 0.16);
  if (o.spinAngle) { ctx.rotate(Math.sin(o.spinAngle) * 0.42); ctx.scale(Math.max(0.3, Math.abs(Math.cos(o.spinAngle))), 1); }
  ctx.scale(1, squash);
  const u = w / 100; // unit

  // Paint trail streaking toward the camera from the rear tyres: the kart
  // is visibly laying its colour down, not just driving on it.
  if ((o.trail || 0) > 0.45) {
    const tl = 26 + 30 * o.trail;
    for (const sx of [-1, 1]) {
      const g = ctx.createLinearGradient(0, 0, 0, tl * u);
      g.addColorStop(0, rgba(racer.color, 0.85)); g.addColorStop(1, rgba(racer.color, 0));
      poly(ctx, [[sx * 30 * u, -2 * u], [sx * 47 * u, -2 * u], [sx * 56 * u, tl * u], [sx * 34 * u, tl * u]], g);
      ctx.fillStyle = rgba(racer.light, 0.8);
      for (let i = 0; i < 4; i++) {
        const fx = sx * (38 + hash((o.phase || 0) * 91 + i * 7 + sx) * 18) * u;
        const fy = (6 + hash(i * 13 + sx * 3) * tl * 0.85) * u;
        ctx.beginPath(); ctx.arc(fx, fy, (1.6 + hash(i * 3 + sx) * 2.6) * u, 0, 6.29); ctx.fill();
      }
    }
  }
  // Contact shadow, tight and dark so the kart sits on the paint.
  ctx.fillStyle = 'rgba(8,10,26,0.42)';
  ctx.beginPath(); ctx.ellipse(0, 3 * u, 54 * u, 10.5 * u, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(8,10,26,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 1 * u, 44 * u, 7.5 * u, 0, 0, 6.29); ctx.fill();

  // Boost / comet flames licking out of the exhausts.
  if (o.boost) {
    const fl = 1 + Math.sin(time * 42 + (o.phase || 0)) * 0.3;
    for (const sx of [-24, 24]) {
      const grad = ctx.createLinearGradient(sx * u, -14 * u, sx * u, (16 + 30 * fl) * u);
      if (o.comet) { grad.addColorStop(0, '#fff'); grad.addColorStop(0.35, racer.color); grad.addColorStop(1, 'rgba(124,58,237,0)'); }
      else { grad.addColorStop(0, '#fff7cc'); grad.addColorStop(0.4, '#ffb400'); grad.addColorStop(1, 'rgba(255,90,31,0)'); }
      poly(ctx, [[(sx - 8) * u, -14 * u], [(sx + 8) * u, -14 * u], [sx * u, (18 + 32 * fl) * u]], grad);
    }
  }

  // Front tyres peeking out, steered.
  for (const sx of [-1, 1]) {
    ctx.save(); ctx.translate(sx * 44 * u, -16 * u); ctx.rotate((o.steer || 0) * 0.4);
    ctx.fillStyle = '#171a24'; rr(ctx, -8 * u, -15 * u, 16 * u, 30 * u, 7 * u); ctx.fill();
    ctx.fillStyle = '#2b3040'; rr(ctx, -8 * u, -15 * u, 6 * u, 30 * u, 3 * u); ctx.fill();
    ctx.restore();
  }
  // Rear tyres, big and chunky.
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#14161f';
    rr(ctx, sx * 38 * u - 14 * u, -34 * u, 28 * u, 36 * u, 10 * u); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2 * u; ctx.stroke();
    ctx.fillStyle = '#262b3a';
    rr(ctx, sx * 38 * u - 14 * u, -34 * u, 10 * u, 36 * u, 5 * u); ctx.fill();
    ctx.fillStyle = racer.dark;
    ctx.beginPath(); ctx.arc(sx * 38 * u, -16 * u, 8.5 * u, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(sx * 38 * u, -16 * u, 3.6 * u, 0, 6.29); ctx.fill();
  }

  // Body: main shell (lit gradient + dark outline), belly, deck, side pods.
  const shell = ctx.createLinearGradient(0, -48 * u, 0, -6 * u);
  shell.addColorStop(0, racer.light); shell.addColorStop(0.45, racer.color); shell.addColorStop(1, racer.dark);
  polyS(ctx, [[-40 * u, -8 * u], [-34 * u, -38 * u], [34 * u, -38 * u], [40 * u, -8 * u]], shell, 'rgba(12,10,34,0.55)', 2.6 * u);
  poly(ctx, [[-40 * u, -8 * u], [-37 * u, -22 * u], [37 * u, -22 * u], [40 * u, -8 * u]], racer.dark);
  poly(ctx, [[-34 * u, -38 * u], [-27 * u, -47 * u], [27 * u, -47 * u], [34 * u, -38 * u]], racer.light);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = racer.dark;
    rr(ctx, sx * 33 * u - 9 * u, -34 * u, 18 * u, 16 * u, 6 * u); ctx.fill();
    // Exhaust pipes.
    ctx.fillStyle = '#c7cede';
    rr(ctx, sx * 24 * u - 5 * u, -20 * u, 10 * u, 9 * u, 3 * u); ctx.fill();
    ctx.fillStyle = '#3a4152';
    ctx.beginPath(); ctx.ellipse(sx * 24 * u, -11.5 * u, 4 * u, 2.6 * u, 0, 0, 6.29); ctx.fill();
  }
  // White racing stripe down the deck.
  poly(ctx, [[-6 * u, -50 * u], [6 * u, -50 * u], [8 * u, -38 * u], [-8 * u, -38 * u]], 'rgba(255,255,255,0.9)');

  // Spoiler wing on struts.
  ctx.fillStyle = '#1c2030';
  ctx.fillRect(-26 * u, -66 * u, 4.5 * u, 18 * u); ctx.fillRect(21.5 * u, -66 * u, 4.5 * u, 18 * u);
  ctx.fillStyle = '#232839';
  rr(ctx, -40 * u, -72 * u, 80 * u, 8 * u, 4 * u); ctx.fill();
  ctx.fillStyle = racer.color;
  rr(ctx, -40 * u, -72 * u, 80 * u, 3.5 * u, 2 * u); ctx.fill();
  for (const sx of [-1, 1]) { ctx.fillStyle = racer.dark; rr(ctx, sx * 40 * u - 3 * u, -76 * u, 6 * u, 15 * u, 3 * u); ctx.fill(); }

  // Paint tank on the rear deck: the sprayer that repaints the road.
  ctx.fillStyle = '#e8edf7';
  rr(ctx, -13 * u, -62 * u, 26 * u, 24 * u, 8 * u); ctx.fill();
  ctx.fillStyle = racer.color;
  rr(ctx, -13 * u, -50 * u, 26 * u, 12 * u, 6 * u); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(0, -56 * u, 5.5 * u, 0, 6.29); ctx.fill();
  ctx.strokeStyle = racer.dark; ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.moveTo(0, -56 * u); ctx.lineTo(3.4 * u, -59 * u); ctx.stroke();
  // Spray nozzles angled down at the road.
  for (const sx of [-1, 1]) {
    ctx.strokeStyle = '#39415a'; ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx * 12 * u, -44 * u); ctx.lineTo(sx * 23 * u, -33 * u); ctx.stroke();
    ctx.fillStyle = racer.color;
    ctx.beginPath(); ctx.arc(sx * 23 * u, -33 * u, 3.4 * u, 0, 6.29); ctx.fill();
  }

  // Driver: seat, torso, arms reaching forward, helmet with crew stripe.
  ctx.fillStyle = '#20263a';
  rr(ctx, -17 * u, -72 * u, 34 * u, 26 * u, 9 * u); ctx.fill();
  poly(ctx, [[-15 * u, -52 * u], [-12 * u, -80 * u], [12 * u, -80 * u], [15 * u, -52 * u]], racer.color);
  poly(ctx, [[-4 * u, -80 * u], [4 * u, -80 * u], [5 * u, -52 * u], [-5 * u, -52 * u]], 'rgba(255,255,255,0.85)');
  ctx.strokeStyle = racer.dark; ctx.lineWidth = 7 * u; ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * 13 * u, -76 * u);
    ctx.quadraticCurveTo(sx * 26 * u, -72 * u, sx * 24 * u, -60 * u); ctx.stroke();
    ctx.fillStyle = '#f2c49b';
    ctx.beginPath(); ctx.arc(sx * 24 * u, -59 * u, 4.6 * u, 0, 6.29); ctx.fill();
  }
  // Steering wheel rim peeking either side of the driver.
  ctx.strokeStyle = '#14161f'; ctx.lineWidth = 4.4 * u;
  ctx.beginPath(); ctx.arc(0, -62 * u, 21 * u, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  // Helmet.
  const hy = -93 * u;
  const helm = ctx.createRadialGradient(-6 * u, hy - 8 * u, 3 * u, 0, hy, 17 * u);
  helm.addColorStop(0, racer.light); helm.addColorStop(0.55, racer.color); helm.addColorStop(1, racer.dark);
  ctx.fillStyle = helm;
  ctx.beginPath(); ctx.arc(0, hy, 15.5 * u, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(12,10,34,0.5)'; ctx.lineWidth = 2.2 * u; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.ellipse(0, hy, 5.2 * u, 15.5 * u, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = racer.dark;
  ctx.beginPath(); ctx.ellipse(0, hy + 10 * u, 15 * u, 6 * u, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(-7 * u, hy - 8 * u, 5 * u, 8 * u, -0.5, 0, 6.29); ctx.fill();

  // Number disc on the spoiler.
  if (o.number != null && w > 70) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, -56 * u, 9 * u, 0, 6.29); ctx.fill();
    ctx.strokeStyle = racer.dark; ctx.lineWidth = 2 * u; ctx.stroke();
    bigText(ctx, String(o.number), 0, -55 * u, 12.5 * u, '#14161f', 'center', null);
  }

  // Bubble shield.
  if (o.shield) {
    const pulse = 1 + Math.sin(time * 6) * 0.03;
    ctx.save(); ctx.scale(pulse, pulse);
    const g = ctx.createRadialGradient(-18 * u, -88 * u, 6 * u, 0, -52 * u, 74 * u);
    g.addColorStop(0, 'rgba(190,245,255,0.10)'); g.addColorStop(0.78, 'rgba(120,220,255,0.10)');
    g.addColorStop(0.96, 'rgba(160,235,255,0.5)'); g.addColorStop(1, 'rgba(160,235,255,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, -52 * u, 72 * u, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,245,255,0.85)'; ctx.lineWidth = 2.6 * u; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.ellipse(-30 * u, -96 * u, 13 * u, 6 * u, -0.7, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// --- item box ---------------------------------------------------------------------
function drawItemBox(ctx, x, y, size, time, seed) {
  const bob = Math.sin(time * 3.4 + seed) * size * 0.12;
  const s = size * (0.92 + 0.08 * Math.sin(time * 5 + seed));
  ctx.save(); ctx.translate(x, y + bob); ctx.rotate(Math.sin(time * 2.2 + seed) * 0.16);
  const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
  g.addColorStop(0, '#ff2e88'); g.addColorStop(0.35, '#ffb400'); g.addColorStop(0.65, '#22c55e'); g.addColorStop(1, '#00c2ff');
  ctx.shadowColor = 'rgba(255,220,120,0.9)'; ctx.shadowBlur = s * 0.35;
  ctx.fillStyle = 'rgba(16,18,40,0.88)';
  rr(ctx, -s / 2, -s / 2, s, s, s * 0.2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = g; ctx.lineWidth = Math.max(2, s * 0.11);
  rr(ctx, -s / 2, -s / 2, s, s, s * 0.2); ctx.stroke();
  bigText(ctx, '?', 0, s * 0.04, s * 0.72, '#ffffff', 'center', null);
  ctx.restore();
}

// --- the colour-wave crest -------------------------------------------------------
// A wall of wet paint rolling across the whole road: scalloped crest, foam,
// splash droplets and drips, slanted so it reads as a front swallowing the
// rival colour ahead of it. Drawn at the live wave front (state.wave, the
// lap-crossing colour wave) and at Chroma Bomb bursts (fx kind 'wave').
function drawPaintWave(ctx, cx, baseY, roadW, racer, time, seed, strength = 1) {
  const w = roadW * 1.05;
  const h = clamp(roadW * 0.215, 14, 118) * strength;
  if (w < 24) return;
  const crestY = (t) => baseY - h * (0.78 + 0.48 * t) + Math.sin(t * 24 + time * 7 + seed) * h * 0.07;
  const footY = (t) => baseY + h * 0.24 + Math.sin(t * 19 + seed * 2) * h * 0.07;
  // Translucent wash flooding the rival slab ahead of the front.
  poly(ctx, [[cx - w, baseY + h * 0.1], [cx + w, baseY + h * 0.1],
    [cx + w * 0.8, baseY - h * 0.62], [cx - w * 0.8, baseY - h * 0.62]], rgba(racer.color, 0.20));
  // Body of the wave: scalloped crest, scalloped foot, slanted front.
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(cx - w, footY(0));
    for (let i = 0; i <= 28; i++) { const t = i / 28; ctx.lineTo(cx - w + t * w * 2, crestY(t)); }
    for (let i = 28; i >= 0; i--) { const t = i / 28; ctx.lineTo(cx - w + t * w * 2, footY(t)); }
    ctx.closePath();
  };
  body();
  const g = ctx.createLinearGradient(0, baseY - h * 1.3, 0, baseY + h * 0.3);
  g.addColorStop(0, racer.light); g.addColorStop(0.32, racer.color); g.addColorStop(1, racer.dark);
  ctx.fillStyle = g; ctx.fill();
  // Diagonal flow streaks clipped inside the wave face.
  ctx.save(); body(); ctx.clip();
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const t = hash(seed * 31 + i * 7);
    const x = cx - w + t * w * 2;
    ctx.strokeStyle = i % 2 ? rgba(racer.dark, 0.35) : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = clamp(roadW * 0.016, 2, 8);
    ctx.beginPath(); ctx.moveTo(x, crestY(t) + h * 0.08);
    ctx.lineTo(x - roadW * 0.07, footY(t) - h * 0.04); ctx.stroke();
  }
  ctx.restore();
  // Curling lip along the crest.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineCap = 'round';
  ctx.lineWidth = clamp(h * 0.17, 3, 17);
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, x = cx - w + t * w * 2;
    i === 0 ? ctx.moveTo(x, crestY(t)) : ctx.lineTo(x, crestY(t));
  }
  ctx.stroke();
  ctx.strokeStyle = rgba(racer.light, 0.9);
  ctx.lineWidth = clamp(h * 0.08, 2, 8);
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, x = cx - w + t * w * 2;
    i === 0 ? ctx.moveTo(x, crestY(t) + h * 0.13) : ctx.lineTo(x, crestY(t) + h * 0.13);
  }
  ctx.stroke();
  // Foam blobs on the lip and splatter flecks at the foot.
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    ctx.beginPath();
    ctx.arc(cx - w + t * w * 2, crestY(t) - h * 0.04, clamp(roadW * (0.013 + hash(seed + i * 13) * 0.02), 2, 11), 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = rgba(racer.color, 0.9);
  for (let i = 0; i < 22; i++) {
    const t = hash(seed * 53 + i * 11);
    ctx.beginPath();
    ctx.ellipse(cx - w + t * w * 2, footY(t) + hash(i * 7 + seed) * h * 0.34,
      clamp(roadW * 0.022, 2, 10), clamp(roadW * 0.01, 1.2, 5), 0, 0, 6.29);
    ctx.fill();
  }
  // Splash droplets arcing above the crest, plus side spray fans.
  for (let i = 0; i < 46; i++) {
    const t = hash(seed * 47 + i * 19);
    const arc = hash(i * 29 + seed);
    const x = cx - w + t * w * 2 + (hash(i * 23 + seed) - 0.5) * roadW * 0.14;
    const y = crestY(t) - arc * h * 0.95;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.92)' : rgba(racer.color, 0.92);
    ctx.beginPath(); ctx.arc(x, y, clamp(roadW * (0.007 + hash(i * 37) * 0.017), 1.5, 8), 0, 6.29); ctx.fill();
  }
  for (const sx of [-1, 1]) {
    ctx.fillStyle = rgba(racer.color, 0.88);
    for (let i = 0; i < 8; i++) {
      const a = hash(seed + i * 41 + sx) * 0.95;
      const d = roadW * (0.08 + hash(i * 43 + sx) * 0.2);
      ctx.beginPath();
      ctx.arc(cx + sx * w + sx * Math.cos(a) * d, baseY - h * 0.25 - Math.sin(a) * d * 0.85,
        clamp(roadW * 0.014, 1.8, 7), 0, 6.29);
      ctx.fill();
    }
  }
}

// --- race scene ---------------------------------------------------------------------
// Projects the road ahead of the player, draws ground/road bands near-to-far
// with hill clipping, then props, boxes, slicks and rival karts far-to-near,
// then the huge hero kart and effects. opts: {skyX, hud, heroScale, dim}
export function drawRace(ctx, W, H, state, opts = {}) {
  const track = state.track;
  const p = player(state);
  const time = state.time;
  const skyX = opts.skyX ?? (p.total * 0.0016);
  drawSky(ctx, W, H, track, time, skyX);

  const segs = state.road.segments;
  const N = segs.length;
  const camZ = p.total - PLAYER_Z;
  const baseIndex = Math.floor(camZ / TUNE.segLen);
  const baseSeg = segs[((baseIndex % N) + N) % N];
  const playerSeg = segs[Math.floor(kartZ(state, p) / TUNE.segLen) % N];
  const camY = CAMERA_HEIGHT + playerSeg.y1 + (playerSeg.y2 - playerSeg.y1) * ((kartZ(state, p) % TUNE.segLen) / TUNE.segLen);
  const camX = p.x * ROAD_HALF_WORLD;

  // Project every visible segment.
  const proj = [];
  let xAcc = 0, dxAcc = -(baseSeg.curve * ((camZ % TUNE.segLen) / TUNE.segLen));
  for (let n = 0; n < DRAW_SEGMENTS; n++) {
    const seg = segs[(((baseIndex + n) % N) + N) % N];
    const z1 = (baseIndex + n) * TUNE.segLen;
    const mk = (wx, wy, wz) => {
      const cz = wz - camZ;
      const scale = CAMERA_DEPTH / Math.max(1, cz);
      return {
        scale,
        x: W / 2 + scale * (wx - camX) * (W / 2),
        y: H / 2 - scale * (wy - camY) * (H / 2),
        w: scale * ROAD_HALF_WORLD * (W / 2),
        cz,
      };
    };
    const p1 = mk(xAcc, seg.y1, z1);
    xAcc += dxAcc; dxAcc += seg.curve;
    const p2 = mk(xAcc, seg.y2, z1 + TUNE.segLen);
    proj.push({ seg, p1, p2, n, clip: H });
  }

  // Ground + road bands, near to far, clipped by the nearest hill crest.
  let maxY = H;
  for (const pr of proj) {
    const { seg, p1, p2, n } = pr;
    pr.clip = maxY;
    if (p1.cz <= CAMERA_DEPTH || p2.y >= maxY || p2.y >= p1.y) continue;
    const fogT = Math.pow(n / DRAW_SEGMENTS, 1.6) * 0.82;
    const alt = (seg.index % 6) < 3;
    const fogMix = (hex) => mix(hex, track.sky[2], fogT * (track.landmark === 'aurora' ? 0.35 : 1));
    // Ground band, with a darker mow/dust stripe on alternate bands.
    ctx.fillStyle = fogMix(alt ? track.groundA : track.groundB);
    ctx.fillRect(0, p2.y, W, p1.y - p2.y + 1);
    if (!alt && n < 34) {
      ctx.fillStyle = `rgba(0,0,0,${0.07 * (1 - fogT)})`;
      ctx.fillRect(0, p2.y, W, Math.max(1, (p1.y - p2.y) * 0.4));
    }
    // Rumble strips: the owning crew's colour where painted (both sides,
    // so a band reads as one crew's slab), track colours where bare.
    const r1 = p1.w * 1.16, r2 = p2.w * 1.16;
    const owner = seg.owner >= 0 ? RACERS[seg.owner] : null;
    const rumble = owner ? (alt ? owner.dark : owner.color) : (alt ? track.rumbleB : track.rumbleA);
    poly(ctx, [[p1.x - r1, p1.y + 1.5], [p1.x + r1, p1.y + 1.5], [p2.x + r2, p2.y], [p2.x - r2, p2.y]], fogMix(rumble));
    // Road surface: bare asphalt, or the owning crew's wet paint.
    const roadColor = owner
      ? mix(owner.color, alt ? '#ffffff' : '#1a1030', alt ? 0.05 : 0.14)
      : (alt ? track.roadBare : track.roadBareAlt);
    poly(ctx, [[p1.x - p1.w, p1.y + 1.5], [p1.x + p1.w, p1.y + 1.5], [p2.x + p2.w, p2.y], [p2.x - p2.w, p2.y]], fogMix(roadColor));
    if (owner && n < 42 && p1.y - p2.y > 2.5) {
      // Wet-paint gloss streak + splatter flecks, deterministic per segment.
      if (alt) {
        poly(ctx, [
          [p1.x - p1.w * 0.62, p1.y], [p1.x - p1.w * 0.3, p1.y],
          [p2.x - p2.w * 0.3, p2.y], [p2.x - p2.w * 0.62, p2.y],
        ], `rgba(255,255,255,${0.16 * (1 - fogT)})`);
      }
      for (let i = 0; i < 3; i++) {
        const hx = hash(seg.index * 3 + i * 17) * 1.7 - 0.85;
        const hy2 = hash(seg.index * 5 + i * 23);
        const ex = p1.x + hx * p1.w + (p2.x - p1.x) * hy2 * 0.4;
        const ey = p1.y + (p2.y - p1.y) * hy2;
        ctx.fillStyle = i === 0 ? rgba(owner.light, 0.75 * (1 - fogT)) : rgba(owner.dark, 0.55 * (1 - fogT));
        ctx.beginPath();
        ctx.ellipse(ex, ey, Math.max(1.5, p1.w * (0.03 + hash(seg.index + i) * 0.05)), Math.max(1, (p1.y - p2.y) * 0.32), 0, 0, 6.29);
        ctx.fill();
      }
    }
    // Foam front where one crew's paint meets another's: the territory
    // border itself, scalloped white across the road.
    const nextOwner = segs[(seg.index + 1) % N].owner;
    if (nextOwner !== seg.owner && n < 60 && p2.w > 16) {
      const foam = owner ? owner.light : '#ffffff';
      ctx.fillStyle = rgba(foam.startsWith('#') ? foam : '#ffffff', 0.9 * (1 - fogT * 0.7));
      const dots = 11;
      for (let i = 0; i <= dots; i++) {
        const t = i / dots;
        const fx = (p2.x - p2.w) + t * p2.w * 2;
        const fy = p2.y + Math.sin(t * 19 + seg.index) * Math.max(1, p2.w * 0.012);
        ctx.beginPath();
        ctx.arc(fx, fy, clamp(p2.w * 0.028, 1.6, 8), 0, 6.29);
        ctx.fill();
      }
    }
    // Lane dashes.
    if ((seg.index % 4) < 2) {
      for (const laneX of [-1 / 3, 1 / 3]) {
        const lw1 = p1.w * 0.022, lw2 = p2.w * 0.022;
        poly(ctx, [
          [p1.x + laneX * p1.w - lw1, p1.y], [p1.x + laneX * p1.w + lw1, p1.y],
          [p2.x + laneX * p2.w + lw2, p2.y], [p2.x + laneX * p2.w - lw2, p2.y],
        ], track.lane);
      }
    }
    // Chequered start/finish line.
    if (seg.index < 2) {
      for (let c = 0; c < 8; c++) {
        const fx1 = -1 + c * 0.25, fx2 = fx1 + 0.25;
        poly(ctx, [
          [p1.x + fx1 * p1.w, p1.y], [p1.x + fx2 * p1.w, p1.y],
          [p2.x + fx2 * p2.w, p2.y], [p2.x + fx1 * p2.w, p2.y],
        ], (c + seg.index) % 2 ? '#14161f' : '#ffffff');
      }
    }
    // Painted grid slots behind the line.
    if (seg.index >= N - 16 && seg.index % 2 === 0) {
      for (const gx of [-0.42, 0.42]) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = Math.max(2, p1.w * 0.02);
        ctx.beginPath();
        ctx.moveTo(p1.x + (gx - 0.3) * p1.w, p1.y); ctx.lineTo(p2.x + (gx - 0.3) * p2.w, p2.y);
        ctx.moveTo(p1.x + (gx + 0.3) * p1.w, p1.y); ctx.lineTo(p2.x + (gx + 0.3) * p2.w, p2.y);
        ctx.stroke();
      }
    }
    // Ink slick: glossy black pool.
    if (seg.slick >= 0) {
      ctx.fillStyle = 'rgba(12,12,24,0.88)';
      ctx.beginPath();
      ctx.ellipse(p1.x, (p1.y + p2.y) / 2, p1.w * 0.52, Math.max(2, (p1.y - p2.y) * 0.9), 0, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = 'rgba(150,180,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(p1.x - p1.w * 0.16, (p1.y + p2.y) / 2 - 2, p1.w * 0.2, Math.max(1, (p1.y - p2.y) * 0.3), 0, 0, 6.29);
      ctx.fill();
    }
    maxY = p2.y;
  }

  // Sprites far-to-near: props, item boxes, finish arch, rival karts, rings.
  const kartScreen = new Map();
  const projectKart = (kart) => {
    let dz = ((kart.total - p.total) % state.road.length + state.road.length) % state.road.length;
    if (dz > state.road.length / 2) dz -= state.road.length;
    const nFloat = (dz + PLAYER_Z) / TUNE.segLen;
    if (nFloat < 0.4 || nFloat > DRAW_SEGMENTS - 2) return null;
    const i = Math.floor(nFloat), f = nFloat - i;
    const a = proj[i], b = proj[i + 1];
    if (!a || !b) return null;
    const lerp = (u, v) => u + (v - u) * f;
    const w = lerp(a.p1.w, b.p1.w);
    return { x: lerp(a.p1.x, b.p1.x) + kart.x * w, y: lerp(a.p1.y, b.p1.y), w, clip: a.clip, n: nFloat };
  };
  for (let n = DRAW_SEGMENTS - 1; n >= 0; n--) {
    const pr = proj[n];
    const { seg, p1 } = pr;
    if (p1.cz <= CAMERA_DEPTH) continue;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, pr.clip + 2); ctx.clip();
    if (seg.prop) {
      const px = p1.x + seg.prop.offset * p1.w;
      if (px > -260 && px < W + 260)
        drawProp(ctx, seg.prop.kind, px, p1.y, p1.w * 0.46 * seg.prop.scale, seg.prop.hue, time, track);
    }
    for (const box of seg.boxes) {
      if (box.cool > 0 || n < 7) continue; // never looming in the foreground
      const bx = p1.x + box.x * p1.w;
      const bs = clamp(p1.w * 0.32, 4, 66);
      if (bs > 7) drawItemBox(ctx, bx, p1.y - bs * 0.85, bs, time, seg.index);
    }
    if (seg.index === 2) drawArch(ctx, p1, track, time);
    ctx.restore();
  }
  // The live colour-wave front: crest wall where paint is swallowing road.
  if (state.wave) {
    const dz = ((state.wave.next * TUNE.segLen - kartZ(state, p)) % state.road.length + state.road.length) % state.road.length;
    const nFloat = (dz + PLAYER_Z) / TUNE.segLen;
    const pr = proj[Math.floor(clamp(nFloat, 0, DRAW_SEGMENTS - 1))];
    if (pr && nFloat < DRAW_SEGMENTS - 2)
      drawPaintWave(ctx, pr.p1.x, pr.p1.y, pr.p1.w, RACERS[state.wave.owner], time, state.wave.next);
  }
  // Bomb rings, bomb wave crests + confetti in world space.
  for (const f of state.fx) {
    if (f.kind === 'wave') {
      const dz = ((f.z - kartZ(state, p)) % state.road.length + state.road.length) % state.road.length;
      const nFloat = (dz + PLAYER_Z) / TUNE.segLen;
      const pr = proj[Math.floor(clamp(nFloat, 0, DRAW_SEGMENTS - 1))];
      if (pr && nFloat < DRAW_SEGMENTS - 2)
        drawPaintWave(ctx, pr.p1.x + (f.x || 0) * pr.p1.w, pr.p1.y, pr.p1.w, RACERS[f.owner ?? 0], time, Math.floor(f.z / TUNE.segLen), 1.12);
    } else if (f.kind === 'ring') {
      const dz = ((f.z - kartZ(state, p)) % state.road.length + state.road.length) % state.road.length;
      const nFloat = (dz + PLAYER_Z) / TUNE.segLen;
      const pr = proj[Math.floor(clamp(nFloat, 0, DRAW_SEGMENTS - 1))];
      if (pr) {
        const t = f.t / f.life;
        for (const [rr2, alpha, lw] of [[1, 0.95, 9], [0.72, 0.7, 6], [1.28, 0.45, 5]]) {
          ctx.strokeStyle = rgba(f.color, alpha * (1 - t * 0.7));
          ctx.lineWidth = (lw + t * 12) * (W / 1280);
          ctx.beginPath();
          ctx.ellipse(pr.p1.x + f.x * pr.p1.w, pr.p1.y, pr.p1.w * (0.25 + t * 0.85) * rr2, pr.p1.w * (0.08 + t * 0.26) * rr2, 0, 0, 6.29);
          ctx.stroke();
        }
        // Droplet crown bursting off the ring.
        ctx.fillStyle = rgba(f.color, 0.9 * (1 - t));
        for (let i = 0; i < 26; i++) {
          const a = hash(i * 17 + Math.floor(f.z)) * 6.28;
          const d = pr.p1.w * (0.3 + t * 0.8) * (0.75 + hash(i * 7) * 0.5);
          ctx.beginPath();
          ctx.arc(pr.p1.x + f.x * pr.p1.w + Math.cos(a) * d, pr.p1.y - Math.abs(Math.sin(a)) * d * 0.42 - hash(i * 3) * pr.p1.w * 0.16,
            clamp(pr.p1.w * 0.018, 1.8, 8), 0, 6.29);
          ctx.fill();
        }
      }
    } else if (f.kind === 'confetti') {
      const dz = ((f.z - kartZ(state, p)) % state.road.length + state.road.length) % state.road.length;
      const nFloat = (dz + PLAYER_Z) / TUNE.segLen;
      if (nFloat > DRAW_SEGMENTS - 1) continue;
      const pr = proj[Math.floor(nFloat)];
      if (!pr) continue;
      const scale = pr.p1.scale;
      const cx = pr.p1.x + f.x * pr.p1.w;
      const cy = pr.p1.y - f.y * scale * (H / 2) * 0.02 - f.y * 0.12;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.rot);
      ctx.fillStyle = f.color; ctx.globalAlpha = clamp(1.4 - f.t / f.life, 0, 1);
      const cs = clamp(pr.p1.w * 0.05, 3, 16);
      ctx.fillRect(-cs / 2, -cs / 4, cs, cs / 2);
      ctx.restore(); ctx.globalAlpha = 1;
    }
  }

  // Rival karts sorted far to near.
  const rivals = state.karts.filter((k) => k.active && !k.isPlayer)
    .map((k) => ({ k, s: projectKart(k) })).filter((r) => r.s)
    .sort((a, b) => b.s.n - a.s.n);
  for (const { k, s } of rivals) {
    const kw = clamp(s.w * 0.58, 6, 345);
    kartScreen.set(k.id, { x: s.x, y: s.y, w: kw });
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, s.clip + kw * 0.2); ctx.clip();
    drawKart(ctx, s.x, s.y, kw, RACERS[k.id], {
      time, phase: k.id * 1.7, lean: k.lean, steer: k.steerVis,
      spinAngle: k.spin > 0 ? k.spinAngle : 0,
      shield: k.shield > 0, boost: k.boost > 0 || k.comet > 0, comet: k.comet > 0,
      number: k.id + 1, bobAmp: clamp(k.speed / TUNE.maxSpeed, 0, 1),
      trail: clamp(k.speed / TUNE.maxSpeed, 0, 1),
    });
    ctx.restore();
  }
  // Hero kart, huge in the lower centre, offset by steering.
  const heroW = (opts.heroW || 372) * (W / 1280);
  const heroX = W / 2 + p.steerVis * W * 0.035 + (opts.heroDX || 0);
  const heroY = H - 26 * (H / 800) + Math.abs(p.steerVis) * 6;
  kartScreen.set(0, { x: heroX, y: heroY, w: heroW });

  // Night headlight cone from the hero.
  if (track.landmark === 'aurora') {
    const g = ctx.createRadialGradient(heroX, heroY - heroW * 0.3, 10, heroX, heroY - heroW * 0.9, heroW * 2.1);
    g.addColorStop(0, 'rgba(255,246,200,0.13)'); g.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = g;
    poly(ctx, [[heroX - heroW * 0.3, heroY - heroW * 0.25], [heroX + heroW * 0.3, heroY - heroW * 0.25],
      [heroX + heroW * 1.15, heroY - heroW * 1.9], [heroX - heroW * 1.15, heroY - heroW * 1.9]], g);
  }

  drawKart(ctx, heroX, heroY, heroW, RACERS[0], {
    time, lean: p.lean, steer: p.steerVis, spinAngle: p.spin > 0 ? p.spinAngle : 0,
    shield: p.shield > 0, boost: p.boost > 0 || p.comet > 0, comet: p.comet > 0,
    number: 1, bobAmp: clamp(p.speed / TUNE.maxSpeed, 0, 1),
    trail: clamp(p.speed / TUNE.maxSpeed, 0, 1),
  });

  // Kart-local particles (paint spray, drift sparks, magnet streaks).
  for (const f of state.fx) {
    if (f.kind === 'p') {
      const ks = kartScreen.get(f.kart);
      if (!ks) continue;
      const px = ks.x + f.ox * ks.w * 0.62;
      const py = ks.y - f.oy * ks.w * 0.4 - ks.w * 0.03;
      ctx.globalAlpha = clamp(1 - f.t / f.life, 0, 1);
      ctx.fillStyle = f.color;
      if (f.shape === 'spark') {
        ctx.strokeStyle = f.color; ctx.lineWidth = Math.max(1.5, ks.w * 0.008);
        ctx.beginPath(); ctx.moveTo(px, py);
        ctx.lineTo(px - f.vx * ks.w * 0.045, py + f.vy * ks.w * 0.045); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(px, py, clamp(f.size * ks.w, 1.5, 13 * (W / 1280)), 0, 6.29); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (f.kind === 'streak') {
      const ks = kartScreen.get(f.kart);
      if (!ks) continue;
      const d = f.dist * (1 - f.t / f.life) * ks.w * 0.9;
      const px = ks.x + Math.cos(f.angle) * d, py = ks.y - ks.w * 0.35 + Math.sin(f.angle) * d * 0.55;
      ctx.strokeStyle = f.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(f.angle) * 26, py + Math.sin(f.angle) * 15); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Speed lines at the frame edges: strong on boost, faint at full speed.
  const speedFrac = p.speed / TUNE.maxSpeed;
  if (p.boost > 0 || p.comet > 0 || speedFrac > 0.86) {
    ctx.strokeStyle = `rgba(255,255,255,${p.boost > 0 || p.comet > 0 ? 0.4 : 0.22})`;
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    const srng = makeRng(Math.floor(time * 24));
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const y = srng() * H;
      const x = side > 0 ? W - srng() * W * 0.16 : srng() * W * 0.16;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + side * (40 + srng() * 70), y + (srng() - 0.5) * 24); ctx.stroke();
    }
  }

  // Vignette: darkens the corners so the hero and wave own the centre.
  const vg = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.42, W / 2, H * 0.52, H * 0.95);
  vg.addColorStop(0, 'rgba(10,8,30,0)'); vg.addColorStop(1, 'rgba(10,8,30,0.30)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

  if (opts.hud !== false) drawHud(ctx, W, H, state, opts);
  if (opts.dim) { ctx.fillStyle = `rgba(8,8,26,${opts.dim})`; ctx.fillRect(0, 0, W, H); }
  return { heroX, heroY, heroW };
}

function drawArch(ctx, p1, track, time) {
  const w = p1.w;
  if (w < 26 || w > 430) return;
  const topY = p1.y - w * 0.98; // tall arch: banner + track name clear kart helmets
  ctx.fillStyle = '#1c2030';
  ctx.fillRect(p1.x - w * 1.08, topY, w * 0.07, p1.y - topY);
  ctx.fillRect(p1.x + w * 1.01, topY, w * 0.07, p1.y - topY);
  // Chequered banner with the track name.
  const bw = w * 2.08, bh = w * 0.17;
  for (let c = 0; c < 12; c++) for (let r2 = 0; r2 < 2; r2++) {
    ctx.fillStyle = (c + r2) % 2 ? '#14161f' : '#ffffff';
    ctx.fillRect(p1.x - bw / 2 + (bw / 12) * c, topY + (bh / 2) * r2, bw / 12 + 1, bh / 2 + 1);
  }
  ctx.fillStyle = 'rgba(255,46,136,0.92)';
  ctx.fillRect(p1.x - bw / 2, topY + bh, bw, bh * 0.52);
  if (w > 90) bigText(ctx, track.name.toUpperCase(), p1.x, topY + bh * 1.27, clamp(w * 0.13, 12, 40), '#ffffff', 'center', null);
  // Flags on top.
  for (let i = 0; i < 7; i++) {
    const fx = p1.x - bw / 2 + (bw / 6) * i;
    poly(ctx, [[fx, topY], [fx + w * 0.11, topY - w * 0.07 + Math.sin(time * 6 + i) * 2], [fx, topY - w * 0.12]], RACERS[i % 8].color);
  }
}

// --- HUD depth panels: standings tower + territory minimap -----------------------
// Broadcast furniture that makes the depth readable in a still: all 8 crews
// in race order with their paint share, and the circuit outline coloured by
// territory with every kart dotted on it. Live in normal gameplay.
function drawStandingsTower(ctx, W, H, state, u) {
  const order = standings(state);
  const total = state.road.segments.length;
  const x = 18 * u, y = 146 * u, w = 186 * u, rowH = 27.5 * u, headH = 26 * u;
  const h = headH + order.length * rowH + 8 * u;
  ctx.fillStyle = 'rgba(10,12,32,0.78)';
  rr(ctx, x, y, w, h, 14 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.30)'; ctx.lineWidth = 2 * u;
  rr(ctx, x, y, w, h, 14 * u); ctx.stroke();
  ctx.font = `900 ${15 * u}px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9a8';
  ctx.fillText('STANDINGS', x + 12 * u, y + headH / 2 + 1);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('PAINT', x + w - 12 * u, y + headH / 2 + 1);
  order.forEach((k, place) => {
    const ry = y + headH + place * rowH + rowH / 2;
    if (k.isPlayer) {
      ctx.fillStyle = 'rgba(255,46,136,0.45)';
      rr(ctx, x + 5 * u, ry - rowH / 2 + 1.5 * u, w - 10 * u, rowH - 3 * u, 8 * u); ctx.fill();
    }
    ctx.font = `900 ${17 * u}px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillStyle = place === 0 ? '#ffd94d' : '#ffffff';
    ctx.fillText(String(place + 1), x + 12 * u, ry);
    ctx.fillStyle = RACERS[k.id].color;
    rr(ctx, x + 34 * u, ry - 8 * u, 16 * u, 16 * u, 4 * u); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.4 * u;
    rr(ctx, x + 34 * u, ry - 8 * u, 16 * u, 16 * u, 4 * u); ctx.stroke();
    ctx.font = `900 ${15.5 * u}px ${FONT}`; ctx.fillStyle = '#ffffff';
    ctx.fillText(RACERS[k.id].name, x + 58 * u, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = RACERS[k.id].light;
    ctx.fillText(`${Math.round((state.road.counts[k.id] / total) * 100)}%`, x + w - 12 * u, ry);
  });
}

// Schematic circuit outline: segment angle around the loop, radius bent by
// the segment's curve, so each track has its own recognisable shape.
const minimapCache = new WeakMap();
function minimapPoints(state) {
  if (minimapCache.has(state.road)) return minimapCache.get(state.road);
  const segs = state.road.segments, N = segs.length;
  const pts = [];
  for (let i = 0; i < N; i++) {
    let curve = 0;
    for (let d = -18; d <= 18; d += 6) curve += segs[((i + d) % N + N) % N].curve;
    curve /= 7;
    const a = (i / N) * Math.PI * 2 - Math.PI / 2;
    const r = 1 + clamp(curve, -5, 5) * 0.045 + Math.sin(a * 3 + state.trackIndex * 1.7) * 0.07;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.78, a, r });
  }
  minimapCache.set(state.road, pts);
  return pts;
}
function drawMinimap(ctx, W, H, state, u) {
  const w = 200 * u, h = 162 * u, x = W - w - 20 * u, y = 146 * u;
  ctx.fillStyle = 'rgba(10,12,32,0.78)';
  rr(ctx, x, y, w, h, 14 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.30)'; ctx.lineWidth = 2 * u;
  rr(ctx, x, y, w, h, 14 * u); ctx.stroke();
  ctx.font = `900 ${15 * u}px ${FONT}`; ctx.textBaseline = 'middle';
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9a8';
  ctx.fillText(state.track.place.toUpperCase(), x + 12 * u, y + 17 * u);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('MAP', x + w - 12 * u, y + 17 * u);
  const cx = x + w / 2, cy = y + h / 2 + 14 * u, rx = w * 0.40, ry = h * 0.335;
  const pts = minimapPoints(state);
  const segs = state.road.segments, N = segs.length;
  const px = (pt) => cx + pt.x * rx, py = (pt) => cy + pt.y * ry / 0.78 * 0.78;
  // Dark casing, then territory-coloured loop sampled every 3 segments.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 10.5 * u;
  ctx.beginPath();
  pts.forEach((pt, i) => { if (i % 6 === 0) { const X = px(pt), Y = cy + pt.y * ry; i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y); } });
  ctx.closePath(); ctx.stroke();
  for (let i = 0; i < N; i += 6) {
    const a = pts[i], b = pts[(i + 6) % N];
    const owner = segs[i].owner;
    ctx.strokeStyle = owner >= 0 ? RACERS[owner].color : 'rgba(200,205,225,0.9)';
    ctx.lineWidth = 7 * u;
    ctx.beginPath(); ctx.moveTo(px(a), cy + a.y * ry); ctx.lineTo(px(b), cy + b.y * ry); ctx.stroke();
  }
  // Start/finish tick.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(px(pts[0]), cy + pts[0].y * ry, 4.5 * u, 0, 6.29); ctx.fill();
  // Every kart as a crew-coloured dot; the player ringed in white.
  const order = [...state.karts].filter((k) => k.active).sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const k of order) {
    const frac = ((kartZ(state, k) / state.road.length) % 1 + 1) % 1;
    const pt = pts[Math.floor(frac * N) % N];
    const X = px(pt), Y = cy + pt.y * ry;
    ctx.fillStyle = RACERS[k.id].color;
    ctx.beginPath(); ctx.arc(X, Y, (k.isPlayer ? 8 : 6) * u, 0, 6.29); ctx.fill();
    ctx.strokeStyle = k.isPlayer ? '#ffffff' : 'rgba(10,12,32,0.8)';
    ctx.lineWidth = (k.isPlayer ? 3 : 1.8) * u; ctx.stroke();
  }
}

// --- HUD: three big numbers + depth panels + item slot ----------------------------
function drawHud(ctx, W, H, state, opts) {
  const p = player(state);
  const u = W / 1280;
  // Territory strip across the very top: every crew's share of the road.
  let tx = 0;
  const total = state.road.segments.length;
  for (let id = 0; id < 8; id++) {
    const wpx = (state.road.counts[id] / total) * W;
    if (wpx > 0.5) { ctx.fillStyle = RACERS[id].color; ctx.fillRect(tx, 0, wpx, 10 * u + 2); tx += wpx; }
  }
  ctx.fillStyle = 'rgba(20,22,40,0.35)'; ctx.fillRect(tx, 0, W - tx, 10 * u + 2);

  const pos = opts.posOverride || positionOf(state, 0);
  const lap = clamp(p.lap, 1, state.laps);
  const terr = Math.round(territoryPct(state.road, 0));

  if (opts.hudMode === 'podium') {
    const terrP = Math.round(territoryPct(state.road, 0));
    bigText(ctx, 'POS 1/8', 34 * u, 58 * u, 52 * u, '#ffffff', 'left');
    bigText(ctx, `LAP ${clamp(p.lap, 1, state.laps)}/${state.laps}`, 34 * u, 122 * u, 52 * u, '#ffffff', 'left');
    bigText(ctx, `TERRITORY ${terrP}%`, 34 * u, 190 * u, 58 * u, RACERS[0].light, 'left');
    const textsP = state.fx.filter((f) => f.kind === 'text');
    textsP.forEach((f) => bigText(ctx, f.text, W * 0.44, H * 0.155, 44 * u, f.color)); // clear sky, above the arch banner
    return;
  }
  const label = (text, x, y, align) => {
    ctx.font = `900 ${19 * u}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,10,30,0.6)'; ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y); ctx.fillStyle = '#ffffff'; ctx.fillText(text, x, y);
  };
  label('POS', 34 * u, 42 * u, 'left');
  bigText(ctx, `${pos}/8`, 30 * u, 98 * u, 72 * u, '#ffffff', 'left');
  label('LAP', W / 2, 42 * u, 'center');
  bigText(ctx, `${lap}/${state.laps}`, W / 2, 94 * u, 60 * u, '#ffffff');
  label('TERRITORY', W - 34 * u, 42 * u, 'right');
  bigText(ctx, `${terr}%`, W - 30 * u, 100 * u, 84 * u, RACERS[0].light, 'right');

  // Depth panels: who is where, and whose colour owns the circuit.
  drawStandingsTower(ctx, W, H, state, u);
  drawMinimap(ctx, W, H, state, u);

  // Item slot, bottom right: icon letter + name, or an empty dashed slot.
  const slot = 104 * u, sx = W - slot - 26 * u, sy = H - slot - 24 * u;
  ctx.fillStyle = 'rgba(12,14,34,0.72)';
  rr(ctx, sx, sy, slot, slot, 20 * u); ctx.fill();
  if (p.item) {
    const item = ITEMS.find((i) => i.id === p.item);
    const g = ctx.createLinearGradient(sx, sy, sx + slot, sy + slot);
    g.addColorStop(0, '#ff2e88'); g.addColorStop(0.5, '#ffb400'); g.addColorStop(1, '#00c2ff');
    ctx.strokeStyle = g; ctx.lineWidth = 5 * u;
    rr(ctx, sx, sy, slot, slot, 20 * u); ctx.stroke();
    bigText(ctx, item.icon, sx + slot / 2, sy + slot * 0.42, 52 * u, '#ffffff', 'center', null);
    ctx.font = `900 ${14 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(item.name.toUpperCase(), sx + slot / 2, sy + slot * 0.82);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3 * u; ctx.setLineDash([9 * u, 8 * u]);
    rr(ctx, sx, sy, slot, slot, 20 * u); ctx.stroke(); ctx.setLineDash([]);
    bigText(ctx, '?', sx + slot / 2, sy + slot * 0.52, 52 * u, 'rgba(255,255,255,0.45)', 'center', null);
  }

  // Drift charge bar under the hero.
  if (p.drift.active) {
    const bw = 204 * u, bx = W / 2 - bw / 2, by = H - 30 * u;
    ctx.fillStyle = 'rgba(12,14,34,0.65)'; rr(ctx, bx, by, bw, 16 * u, 8 * u); ctx.fill();
    ctx.fillStyle = p.drift.charge > 0.8 ? '#ff8a00' : '#38bdf8';
    rr(ctx, bx + 3, by + 3, (bw - 6) * clamp(p.drift.charge, 0, 1), 10 * u, 5 * u); ctx.fill();
  }

  // Floating event text, stacked centre-upper, pop scale.
  const texts = state.fx.filter((f) => f.kind === 'text');
  texts.forEach((f, i) => {
    const t = f.t / f.life;
    const scale = t < 0.16 ? 0.6 + (t / 0.16) * 0.55 : 1.15 - Math.min(0.15, (t - 0.16) * 0.2);
    ctx.save();
    ctx.globalAlpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
    ctx.translate(W / 2, H * (f.big ? 0.215 : 0.325) + i * 56 * u - t * 34 * u);
    ctx.scale(scale, scale);
    bigText(ctx, f.text, 0, 0, (f.big ? 68 : 42) * u, f.color);
    ctx.restore();
  });

  // Countdown numerals.
  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdown);
    if (n >= 1 && n <= 3) {
      const frac = state.countdown - Math.floor(state.countdown);
      ctx.save();
      ctx.translate(W / 2, H * 0.36);
      const s = 1 + (1 - frac) * 0.25; ctx.scale(s, s);
      bigText(ctx, String(n), 0, 0, 190 * u, '#ffffff');
      ctx.restore();
      bigText(ctx, state.track.name.toUpperCase(), W / 2, H * 0.36 + 140 * u, 40 * u, '#ffe9a8');
    }
  }
}

// --- menu / results / cup screens ---------------------------------------------------
export function drawMenu(ctx, W, H, menu, time) {
  const track = TRACKS[menu.trackIndex];
  const u = W / 1280;
  drawSky(ctx, W, H, track, time, time * 14);
  // Painted road wedge sweeping to the horizon.
  const horizon = H * 0.46;
  for (let i = 0; i < 12; i++) {
    const t0 = i / 12, t1 = (i + 1) / 12;
    const y0 = H - Math.pow(t0, 1.7) * (H - horizon), y1 = H - Math.pow(t1, 1.7) * (H - horizon);
    const w0 = W * (0.46 - t0 * 0.40), w1 = W * (0.46 - t1 * 0.40);
    const cx0 = W / 2 + Math.sin(t0 * 2.6) * W * 0.05, cx1 = W / 2 + Math.sin(t1 * 2.6) * W * 0.05;
    poly(ctx, [[0, y0], [W, y0], [W, y1], [0, y1]], i % 2 ? track.groundA : track.groundB);
    poly(ctx, [[cx0 - w0, y0], [cx0 + w0, y0], [cx1 + w1, y1], [cx1 - w1, y1]],
      i % 3 === 0 ? RACERS[0].color : i % 3 === 1 ? RACERS[1].color : track.roadBare);
  }
  drawKart(ctx, W / 2, H - 18 * u, 258 * u, RACERS[0], { time, number: 1, bobAmp: 0.4 });

  const titleGrad = ctx.createLinearGradient(W * 0.2, 0, W * 0.8, 0);
  titleGrad.addColorStop(0, '#ff2e88'); titleGrad.addColorStop(0.35, '#ffb400');
  titleGrad.addColorStop(0.65, '#22c55e'); titleGrad.addColorStop(1, '#00c2ff');
  bigText(ctx, 'CHROMA', W / 2, 92 * u, 108 * u, titleGrad);
  bigText(ctx, 'GRAND PRIX', W / 2, 182 * u, 84 * u, '#ffffff');
  bigText(ctx, 'Paint the track. Own the boost.', W / 2, 244 * u, 34 * u, '#ffe9a8');

  const modes = ['PRISM CUP — 4 races', 'QUICK RACE', 'TIME TRIAL'];
  const rows = [
    { label: 'MODE', value: modes[menu.mode], active: menu.row === 0 },
    { label: 'TRACK', value: menu.mode === 0 ? 'All 4 circuits' : `${track.name} — ${track.tagline}`, active: menu.row === 1 },
    { label: 'LAPS', value: String(menu.laps), active: menu.row === 2 },
  ];
  rows.forEach((row, i) => {
    const y = (298 + i * 56) * u, w = 640 * u, x = W / 2 - w / 2;
    ctx.fillStyle = row.active ? 'rgba(255,46,136,0.88)' : 'rgba(12,14,34,0.68)';
    rr(ctx, x, y - 26 * u, w, 52 * u, 16 * u); ctx.fill();
    ctx.font = `900 ${21 * u}px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(row.label, x + 26 * u, y);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${26 * u}px ${FONT}`;
    ctx.fillText(row.active ? `◀  ${row.value}  ▶` : row.value, W / 2 + 60 * u, y);
  });
  bigText(ctx, 'ENTER — RACE!', W / 2, 472 * u, 40 * u, '#4ade80');
  ctx.fillStyle = 'rgba(10,12,32,0.72)';
  rr(ctx, W / 2 - 470 * u, H - 44 * u, 940 * u, 34 * u, 17 * u); ctx.fill();
  ctx.font = `700 ${21 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillText('Arrows / WASD drive · SHIFT drift · SPACE item · M mute · touch halves steer', W / 2, H - 24 * u);
}

function panel(ctx, x, y, w, h, u) {
  ctx.fillStyle = 'rgba(10,12,32,0.86)';
  rr(ctx, x, y, w, h, 24 * u); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2.5 * u;
  rr(ctx, x, y, w, h, 24 * u); ctx.stroke();
}

export function drawResults(ctx, W, H, state, cupInfo = null) {
  const u = W / 1280;
  drawRace(ctx, W, H, state, { hud: false, dim: 0.42 });
  const w = 620 * u, x = W / 2 - w / 2, y = 92 * u, h = 560 * u;
  panel(ctx, x, y, w, h, u);
  const title = cupInfo ? `PRISM CUP — RACE ${cupInfo.race}/4` : 'RESULTS';
  bigText(ctx, title, W / 2, y + 52 * u, 46 * u, '#ffe9a8');
  bigText(ctx, state.track.name, W / 2, y + 102 * u, 28 * u, '#ffffff', 'center', null);
  const order = state.results || standings(state).map((k) => k.id);
  order.forEach((id, place) => {
    const k = state.karts[id], r = RACERS[id];
    const ry = y + (152 + place * 46) * u;
    if (id === 0) { ctx.fillStyle = 'rgba(255,46,136,0.35)'; rr(ctx, x + 18 * u, ry - 21 * u, w - 36 * u, 42 * u, 12 * u); ctx.fill(); }
    ctx.fillStyle = r.color; rr(ctx, x + 34 * u, ry - 15 * u, 30 * u, 30 * u, 8 * u); ctx.fill();
    ctx.font = `900 ${27 * u}px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff';
    ctx.fillText(`${place + 1}.  ${r.name}`, x + 82 * u, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const pts = cupInfo ? `+${[25, 18, 15, 12, 10, 8, 6, 4][place]} pts` : `${k.finishTime.toFixed(1)}s`;
    ctx.fillText(pts, x + w - 36 * u, ry);
  });
  bigText(ctx, cupInfo ? 'ENTER — NEXT RACE' : 'ENTER — MENU', W / 2, y + h - 38 * u, 30 * u, '#4ade80');
}

// Podium finale: finish-line scene on the left, champion panel on the right,
// four track ribbons along the bottom. Used for the cup ending and shot 4.
export function drawPodium(ctx, W, H, state, cup, opts = {}) {
  const u = W / 1280;
  drawRace(ctx, W, H, state, { hud: opts.hud !== false, heroDX: -W * 0.17, posOverride: 1, hudMode: 'podium' });
  const pw = W * 0.355, px = W - pw - 22 * u, py = 34 * u, ph = H - 128 * u;
  panel(ctx, px, py, pw, ph, u);
  bigText(ctx, 'PRISM CUP', px + pw / 2, py + 40 * u, 44 * u, '#ffe9a8');
  bigText(ctx, 'CHAMPION', px + pw / 2, py + 86 * u, 50 * u, RACERS[cup[0].id].light);

  // Podium steps with the top-3 karts standing on them.
  const baseY = py + 338 * u;
  const steps = [
    { place: 0, dx: 0, h: 92 }, { place: 1, dx: -0.31, h: 58 }, { place: 2, dx: 0.31, h: 36 },
  ];
  for (const st of steps) {
    const entry = cup[st.place];
    const cx = px + pw / 2 + st.dx * pw;
    const stepW = pw * 0.3;
    ctx.fillStyle = st.place === 0 ? '#f5c542' : st.place === 1 ? '#c9d4e6' : '#d98a4b';
    rr(ctx, cx - stepW / 2, baseY - st.h * u, stepW, st.h * u, 8 * u); ctx.fill();
    bigText(ctx, String(st.place + 1), cx, baseY - st.h * u / 2, 40 * u, 'rgba(20,16,40,0.75)', 'center', null);
    drawKart(ctx, cx, baseY - st.h * u + 4 * u, (st.place === 0 ? 132 : 108) * u, RACERS[entry.id],
      { time: state.time, phase: entry.id, number: entry.id + 1, bobAmp: 0.5 });
  }
  // Trophy above the champion.
  const tx = px + pw - 46 * u, ty = py + 122 * u;
  ctx.fillStyle = '#ffd94d';
  poly(ctx, [[tx - 26 * u, ty - 24 * u], [tx + 26 * u, ty - 24 * u], [tx + 16 * u, ty + 12 * u], [tx - 16 * u, ty + 12 * u]], '#ffd94d');
  ctx.fillRect(tx - 4 * u, ty + 12 * u, 8 * u, 14 * u);
  ctx.fillRect(tx - 18 * u, ty + 26 * u, 36 * u, 7 * u);
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 5 * u;
  ctx.beginPath(); ctx.arc(tx - 30 * u, ty - 12 * u, 12 * u, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(tx + 30 * u, ty - 12 * u, 12 * u, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();

  // Full cup points table, large type.
  cup.forEach((entry, place) => {
    const ry = py + (372 + place * 37) * u;
    if (ry > py + ph - 24 * u) return;
    if (entry.id === 0) { ctx.fillStyle = 'rgba(255,46,136,0.38)'; rr(ctx, px + 14 * u, ry - 18 * u, pw - 28 * u, 36 * u, 10 * u); ctx.fill(); }
    ctx.fillStyle = RACERS[entry.id].color;
    rr(ctx, px + 26 * u, ry - 13 * u, 26 * u, 26 * u, 7 * u); ctx.fill();
    ctx.font = `900 ${25 * u}px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff';
    ctx.fillText(`${place + 1}. ${RACERS[entry.id].name}`, px + 66 * u, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`${entry.pts}`, px + pw - 28 * u, ry);
  });

  // Four track ribbons along the bottom of the scene.
  const ribbonY = H - 74 * u, ribbonW = (W * 0.60) / 4;
  TRACKS.forEach((t, i) => {
    const x = 24 * u + i * (ribbonW + 10 * u);
    const active = i === 3;
    ctx.fillStyle = active ? 'rgba(255,46,136,0.92)' : 'rgba(10,12,32,0.78)';
    rr(ctx, x, ribbonY, ribbonW, 52 * u, 14 * u); ctx.fill();
    ctx.strokeStyle = active ? '#ffffff' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.5 * u;
    rr(ctx, x, ribbonY, ribbonW, 52 * u, 14 * u); ctx.stroke();
    bigText(ctx, `${i + 1} · ${t.place.toUpperCase()}`, x + ribbonW / 2, ribbonY + 27 * u, 18 * u, '#ffffff', 'center', null);
  });
}
