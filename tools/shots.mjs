// shots.mjs — deterministic screenshot capture for CHROMA GRAND PRIX.
// Serves game/ on localhost, renders each shots.json scene (?shot=...&seed=7)
// in headless Chromium at 1280x800, and converts PNG to JPEG with ffmpeg,
// stepping quality down until every file is <= 250000 bytes (dossier cap is
// 262144). Run: node tools/shots.mjs   Output: screenshots/<name>.jpg

import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile); // async: execFileSync would block the server below and deadlock
import { readFileSync, statSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameDir = join(root, 'game');
const outDir = join(root, 'screenshots');
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));
const CHROME = join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const MAX_BYTES = 250000;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = join(gameDir, normalize(path));
  if (!file.startsWith(gameDir) || !existsSync(file)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
mkdirSync(outDir, { recursive: true });

try {
  for (const shot of shots) {
    const png = join(outDir, `${shot.name}.png`);
    const jpg = join(outDir, `${shot.name}.jpg`);
    const url = `http://127.0.0.1:${port}/index.html${shot.query}`;
    await run(CHROME, [
      '--disable-gpu', '--no-sandbox', '--no-proxy-server', '--hide-scrollbars',
      '--window-size=1280,800', '--virtual-time-budget=4000',
      `--screenshot=${png}`, url,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    if (!existsSync(png)) throw new Error(`chromium produced no screenshot for ${shot.name}`);
    // JPEG quality loop: start high, step down until under the byte cap.
    let quality = 4;
    for (;;) {
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-q:v', String(quality), jpg]);
      const size = statSync(jpg).size;
      if (size <= MAX_BYTES || quality >= 18) {
        console.log(`${shot.name}.jpg  ${size} bytes  (ffmpeg q=${quality})`);
        if (size > MAX_BYTES) throw new Error(`${shot.name}.jpg still ${size} bytes at q=${quality}`);
        break;
      }
      quality += 2;
    }
    rmSync(png);
  }
} finally {
  server.close();
}
console.log(`done: ${shots.length} screenshots in screenshots/`);
