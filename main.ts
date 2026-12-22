// main.ts — CHROMA GRAND PRIX entry point (Node 22, standard library only).
//
// The game itself is the static site in game/ (index.html + ES modules, no
// libraries, no network, no external assets): eight paint crews race a
// four-track Prism Cup where every kart repaints the road its crew colour —
// own colour boosts, rival colour drags, and the TERRITORY % HUD says who
// owns the track. This program hands the entry in: it copies game/ and
// screenshots/ beside this file into the output directory (MAKEFUN_OUTPUT_DIR
// locally, /output in the grader) and writes dossier.json there with the
// vendored make.fun library, under the scorer's caps.
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:    node serve.ts   then open http://localhost:8080
// Autotest:   node tools/sim-test.mjs      Screenshots: node tools/shots.mjs

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: text_max_bytes shapes the dossier text budget; the rest
// refuse an entry the scorer would refuse (screenshot count/size, game file
// count/size, path length).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}

function countFiles(dir: string): { files: number; bytes: number } {
  let files = 0, bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countFiles(path);
      files += sub.files; bytes += sub.bytes;
    } else {
      files++; bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

copyTree(join(here, 'game'), join(out, 'game'));
if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(out, 'screenshots'));
} else {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const game = countFiles(join(out, 'game'));
  const shots = existsSync(join(out, 'screenshots'))
    ? readdirSync(join(out, 'screenshots')).filter((f) => /\.(jpe?g|png)$/i.test(f))
    : [];
  console.log('CHROMA GRAND PRIX — paint the track to own the boost');
  console.log('  content : 4 tracks, 8 racers, 6 paint items, Prism Cup (4 races + podium)');
  console.log(`  game/   : ${game.files} files, ${game.bytes} bytes`);
  console.log(`  shots   : ${shots.length} (${shots.sort().join(', ')})`);
  console.log(`  dossier : ${dossier.length} bytes -> ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
