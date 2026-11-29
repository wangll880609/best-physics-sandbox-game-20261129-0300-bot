// Takes the game's real screenshots: serves game/ on a local port, opens each
// ?shot= scene from shots.json in headless Chromium at 1280x800, waits for the
// scene to paint (window.__shotReady), and saves a JPEG into screenshots/.
// Run from the repository root: `node shoot.mjs` (needs the playwright-core
// package and a Chromium binary; set CHROMIUM_PATH to override the default).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = fileURLToPath(new URL('.', import.meta.url));
const PORT = 8137;
const SHOTS = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const CHROMIUM = process.env.CHROMIUM_PATH ?? `${process.env.HOME}/.cache/ms-playwright/chromium-1187/chrome-linux/chrome`;

async function waitForServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`server did not come up at ${url}`);
}

const server = spawn(process.execPath, ['serve.ts', '--port', String(PORT)], {
  cwd: here, stdio: ['ignore', 'pipe', 'pipe'],
});
server.stdout.on('data', (d) => process.stdout.write(`[serve] ${d}`));
server.stderr.on('data', (d) => process.stderr.write(`[serve] ${d}`));

try {
  await waitForServer(`http://127.0.0.1:${PORT}/`);
  const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
  const outDir = join(here, 'screenshots');
  mkdirSync(outDir, { recursive: true });
  for (const shot of SHOTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const url = `http://127.0.0.1:${PORT}/?shot=${shot.name}&seed=${shot.seed}`;
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 20000 });
    await page.waitForTimeout(150);
    const file = join(outDir, shot.file);
    await page.screenshot({ path: file, type: 'jpeg', quality: 82 });
    const bytes = statSync(file).size;
    console.log(`${shot.file}: ${bytes} bytes <- ${url}`);
    await page.close();
  }
  await browser.close();
} finally {
  server.kill();
}
