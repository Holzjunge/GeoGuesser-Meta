// E2E: a save that never settles must not block navigation (refresh waits at most 3 s)
// and the quiz shows its error note once the save times out.
// The real modules are served, except: the local store's saveProgress hangs, and the
// save timeout is shortened to 6 s (the 3 s refresh limit stays as shipped).
// Run: node tests/e2e/hung-save.mjs
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAVE_TIMEOUT_MS = 6000;

const localSrc = readFileSync(join(root, 'src/store/store-local.js'), 'utf8')
  .replace('export function createLocalStore(', 'function realLocalStore(')
  + `\nexport function createLocalStore(...a) {
  const s = realLocalStore(...a);
  s.saveProgress = () => new Promise(() => {});
  return s;
}\n`;
const queueSrc = readFileSync(join(root, 'src/save-queue.js'), 'utf8')
  .replace('saveTimeoutMs = 15000', `saveTimeoutMs = ${SAVE_TIMEOUT_MS}`);
assert.ok(queueSrc.includes(`saveTimeoutMs = ${SAVE_TIMEOUT_MS}`), 'save-queue default found');

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function waitForServer(base) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

const port = await freePort();
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
let browser;
try {
  const base = `http://127.0.0.1:${port}/`;
  await waitForServer(base);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**/src/store/store-local.js', (r) => r.fulfill({ contentType: 'text/javascript', body: localSrc }));
  await page.route('**/src/save-queue.js', (r) => r.fulfill({ contentType: 'text/javascript', body: queueSrc }));

  await page.goto(base + '#quiz-flags');
  await page.locator('.answer').first().waitFor();

  // 1) Stay on the feedback: the error note appears once the hung save times out.
  let t0 = Date.now();
  await page.locator('.answer').first().click();
  await page.locator('.feedback').waitFor();
  const note = page.locator('.feedback .note.error');
  await note.waitFor({ timeout: SAVE_TIMEOUT_MS + 3000 });
  const noteMs = Date.now() - t0;
  assert.ok(noteMs >= SAVE_TIMEOUT_MS - 200, `error note not before the save timeout (${noteMs} ms)`);
  assert.equal((await note.textContent()).trim(), 'Die Antwort konnte nicht gespeichert werden.');

  // 2) Answer again (hangs again), then navigate at once: home renders within ~3 s.
  await page.locator('.feedback .actions .btn').click();
  await page.locator('.answer').first().click();
  await page.locator('.feedback').waitFor();
  t0 = Date.now();
  await page.evaluate(() => { location.hash = '#home'; });
  await page.locator('.chapter').first().waitFor({ timeout: SAVE_TIMEOUT_MS });
  const navMs = Date.now() - t0;
  assert.ok(navMs < 4500, `navigation took ${navMs} ms`);
  console.log(`ok error note after ${noteMs} ms, navigation after ${navMs} ms`);
  console.log('hung-save: all checks passed');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
