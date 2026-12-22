// tracks.js — the four Prism Cup circuits. Each track is a hand-authored
// script of road sections (curve + hill over a run of segments) plus a full
// palette and parallax/prop vocabulary, so the same renderer produces a
// festival valley at noon, an aurora ridge at night, a desert mesa and a
// neon harbour at dusk. Pure data: no DOM, importable from Node tests.
//
// Section tuple: [enter, hold, leave, curve, hill]
//   enter/hold/leave = segment counts easing curve+hill in, holding, easing out
//   curve = signed bend strength (negative = left), hill = height change
//           across the whole section in world units.

export const TRACKS = [
  {
    id: 'prism-vale',
    name: 'Prism Vale Sprint',
    place: 'Prism Vale',
    tagline: 'Festival valley S-curves',
    sky: ['#4db8ff', '#aee6ff', '#eafcff'],
    sun: { x: 0.78, y: 0.16, r: 52, color: '#fff3b0', glow: 'rgba(255,240,170,0.55)' },
    far: '#7fb8d8', mid: '#4da86a', near: '#2f7d4f',
    groundA: '#55b468', groundB: '#4fae62',
    roadBare: '#cfd3e6', roadBareAlt: '#c2c7dd',
    rumbleA: '#ffffff', rumbleB: '#ff2e88',
    lane: 'rgba(255,255,255,0.85)',
    fog: 'rgba(190,235,255,',
    props: ['tree', 'flag', 'balloon', 'banner'],
    landmark: 'hills',
    sections: [
      [25, 25, 25, 0, 0], [30, 30, 30, 2, 900], [30, 30, 30, -3, -600],
      [25, 25, 25, 0, 1400], [35, 35, 35, 4, -1400], [30, 30, 30, -2, 500],
      [25, 25, 25, 0, -500], [30, 30, 30, 3, 1100], [35, 35, 35, -4, -1100],
      [30, 30, 30, 1, 0], [25, 25, 25, 0, 0],
    ],
  },
  {
    id: 'aurora-ridge',
    name: 'Aurora Ridge',
    place: 'Aurora Ridge',
    tagline: 'Night downhill under the aurora',
    sky: ['#050914', '#0b1e3f', '#173a5e'],
    sun: { x: 0.28, y: 0.13, r: 34, color: '#f4f7ff', glow: 'rgba(200,220,255,0.35)' },
    far: '#16324f', mid: '#1d4258', near: '#12303e',
    groundA: '#1d4a52', groundB: '#194148',
    roadBare: '#9aa3c4', roadBareAlt: '#8b94b6',
    rumbleA: '#e8f6ff', rumbleB: '#00c2ff',
    lane: 'rgba(230,250,255,0.9)',
    fog: 'rgba(10,30,60,',
    props: ['pine', 'lamp', 'pine', 'crystal'],
    landmark: 'aurora',
    sections: [
      [25, 25, 25, 0, 0], [35, 35, 35, -2, 1800], [40, 40, 40, 2, -2400],
      [30, 30, 30, 0, -900], [35, 35, 35, 5, 700], [35, 35, 35, -5, -700],
      [30, 30, 30, 3, 1200], [30, 30, 30, -3, -1200], [25, 25, 25, 0, 600],
      [30, 30, 30, 2, -600], [25, 25, 25, 0, 0],
    ],
  },
  {
    id: 'ember-mesa',
    name: 'Ember Mesa',
    place: 'Ember Mesa',
    tagline: 'Desert hairpins and dust',
    sky: ['#ff9a3d', '#ffc46b', '#ffe9b8'],
    sun: { x: 0.17, y: 0.18, r: 58, color: '#fff0c0', glow: 'rgba(255,180,80,0.6)' },
    far: '#c96f4a', mid: '#b3542e', near: '#8f3d20',
    groundA: '#e0a458', groundB: '#d69647',
    roadBare: '#d8cdb8', roadBareAlt: '#cabfa6',
    rumbleA: '#fff7e6', rumbleB: '#ff5a1f',
    lane: 'rgba(255,250,235,0.9)',
    fog: 'rgba(255,205,140,',
    props: ['cactus', 'rock', 'cactus', 'sign'],
    landmark: 'mesas',
    sections: [
      [25, 25, 25, 0, 0], [30, 30, 30, 3, 600], [25, 25, 25, -6, 400],
      [25, 25, 25, 6, -400], [30, 30, 30, 0, 1000], [35, 35, 35, -4, -1000],
      [25, 25, 25, 5, 300], [25, 25, 25, -5, -300], [30, 30, 30, 2, 800],
      [30, 30, 30, -2, -800], [25, 25, 25, 0, 0],
    ],
  },
  {
    id: 'neon-harbor',
    name: 'Neon Harbor GP',
    place: 'Neon Harbor',
    tagline: 'Dusk chicanes, cup finale',
    sky: ['#2a1052', '#6d28a8', '#ff7a59'],
    sun: { x: 0.5, y: 0.34, r: 70, color: '#ffb37a', glow: 'rgba(255,120,90,0.55)' },
    far: '#3b1d63', mid: '#2c1550', near: '#1e0f3d',
    groundA: '#26356e', groundB: '#212f61',
    roadBare: '#b9bde0', roadBareAlt: '#a8add2',
    rumbleA: '#ffffff', rumbleB: '#00e5ff',
    lane: 'rgba(255,255,255,0.9)',
    fog: 'rgba(70,40,120,',
    props: ['neon', 'lamp', 'neon', 'crane'],
    landmark: 'skyline',
    sections: [
      [25, 25, 25, 0, 0], [25, 25, 25, 4, 300], [25, 25, 25, -4, -300],
      [30, 30, 30, 0, 900], [25, 25, 25, -5, 200], [25, 25, 25, 5, -200],
      [35, 35, 35, 3, -900], [30, 30, 30, -3, 500], [25, 25, 25, 0, -500],
      [30, 30, 30, 2, 0], [25, 25, 25, 0, 0],
    ],
  },
];

export const trackByIndex = (i) => TRACKS[((i % TRACKS.length) + TRACKS.length) % TRACKS.length];
