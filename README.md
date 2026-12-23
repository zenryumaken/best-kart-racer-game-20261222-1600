# CHROMA GRAND PRIX — paint the track to own the boost: 4 tracks, 8 racers, 6 paint items, Prism Cup

[![Make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounties/best-kart-racer-game-20261222-1600)
[![Rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zenryumaken/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounties/best-kart-racer-game-20261222-1600/leaderboard)
[![Reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zenryumaken/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounties/best-kart-racer-game-20261222-1600/leaderboard)

Eight paint-kart crews race the Prism Cup, and the road itself is the
scoreboard. Every kart sprays its crew colour as it drives, permanently
repainting the road segments it crosses. Driving on **your** colour gives
boost grip and top speed; driving on a **rival's** colour drags. The giant
**TERRITORY %** HUD — and the patchwork war-map the track becomes — says who
owns the road. Route choice is the game: repaint the racing line, steal a
rival's corner, or fire a Chroma Bomb and watch a colour wave swallow the
straight ahead.

## What's in the game

- **4 tracks** — Prism Vale Sprint (festival valley S-curves), Aurora Ridge
  (night downhill under the aurora), Ember Mesa (desert hairpins and dust),
  Neon Harbor GP (dusk chicanes, cup finale). Each with its own palette,
  three parallax layers and roadside props.
- **8 racers** on track at once (you + 7 AI with rubber-banding), each a
  named crew with its own colour and speed / grip / paint-width stats:
  VEX, ORIN, SOLA, JUNIPER, KOBALT, EMBER, LUMEN, NOCTIS.
- **6 paint items** from item boxes, granted position-weighted so leaders
  get weaker ones: Turbo Can (boost flames), Chroma Bomb (repaints the
  corner ahead and spins rivals), Bubble Shield, Ink Slick (spin-out pool),
  Paint Magnet (vacuums nearby road to your colour), Comet Dash
  (invincible rainbow dash that paints wide).
- **Prism Cup** — all 4 tracks in sequence, points table between races
  (25/18/15/12/10/8/6/4), podium finale with trophy and full standings.
  Plus Quick Race on any track and solo Time Trial. 1/3/5 laps selectable.
- **Drift with charge boost** (sparks blue → orange), off-road slowdown,
  3-2-1-GO countdown from a painted start grid, checkpoint-gated lap
  counting, colour waves on lap crossings (a foam-crested paint front
  rolling across the road), a broadcast HUD with standings tower and
  territory minimap, confetti, paint spray particles, screen shake,
  floating event text, and WebAudio synth SFX (engine, items,
  bombs) with mute. Pseudo-3D segment road renderer on plain canvas 2D —
  no libraries, no network, no external assets; all art is procedural.

## Controls

| Input | Action |
|---|---|
| ↑ / W | Accelerate |
| ↓ / S | Brake |
| ← → / A D | Steer |
| Shift (hold + steer) | Drift — release for boost |
| Space | Use item |
| Enter | Confirm / start |
| P / Esc | Pause |
| M | Mute |
| Touch | Left/right halves steer, centre tap uses item |

Menu: ↑↓ choose row, ←→ change mode / track / laps, Enter races.

## Run / test

```sh
node serve.ts            # play at http://localhost:8080
node tools/sim-test.mjs  # headless autotest: counts, territory, laps, cup, items, determinism
node tools/shots.mjs     # regenerate the 4 screenshots (1280x800, deterministic seed 7)
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

Screenshots are real race states staged deterministically via
`?shot=cover|chaos|grid|podium&seed=7` (see `game/src/shots.js` and
`shots.json`): the cover colour wave in Prism Vale, item chaos under the
aurora, the Ember Mesa start grid launch, and the Neon Harbor cup podium.

## Layout

- `game/index.html` + `game/src/` — config (crews/items/tuning), tracks,
  road (segments + paint territory), world (race simulation), render
  (pseudo-3D renderer + HUD + screens), audio, input, shots, main.
- `main.ts` — copies `game/` + `screenshots/` to the output dir and writes
  `dossier.json` via the vendored `vendor/makefun-game.ts`.
- `tools/` — sim autotest and screenshot capture.
