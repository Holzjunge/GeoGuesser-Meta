// Smoke test: serves the repo root with python's http.server and drives Chromium.
// Run: node tests/e2e/smoke.mjs   (optional SMOKE_SHOTS=<dir> saves screenshots)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Playwright is preinstalled globally (NODE_PATH), which only require() honours.
const { chromium } = createRequire(import.meta.url)('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const flags = JSON.parse(readFileSync(join(root, 'data/q/flags.json'), 'utf8'));
const countries = JSON.parse(readFileSync(join(root, 'data/countries.json'), 'utf8'));
const shots = process.env.SMOKE_SHOTS;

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
      const res = await fetch(base);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

// Missing chapter files are expected (empty chapters); Chromium logs their 404 as a console error.
const expectedMissingChapter = (msg) =>
  /status of 404/.test(msg.text()) && /\/data\/q\/[a-z]+\.json$/.test(msg.location().url ?? '');

async function noHorizontalScroll(page, where) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  assert.ok(sw <= cw, `${where}: horizontal scroll (${sw} > ${cw})`);
}

const headerXp = async (page) => Number((await page.locator('#xp').textContent()).replace(/\D/g, ''));

async function run(browser, base, width, height) {
  const label = `${width}x${height}`;
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  // Keep the test offline: answer the Google Fonts stylesheet with an empty one.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !expectedMissingChapter(msg)) errors.push(`${msg.text()} @ ${msg.location().url}`);
  });
  page.on('pageerror', (err) => errors.push(String(err)));

  // Home
  await page.goto(base + '#home');
  await page.locator('.chapter').first().waitFor();
  assert.equal(await page.locator('.chapter').count(), 11, `${label}: 11 chapters`);
  assert.equal((await page.locator('#rank').textContent()).trim(), 'Anfänger', `${label}: rank`);
  assert.equal(await headerXp(page), 0, `${label}: xp starts at 0`);
  await page.locator('#sync-hint:not([hidden])').waitFor();
  assert.equal(
    (await page.locator('#sync-hint').textContent()).trim(),
    'Nicht angemeldet – Fortschritt nur auf diesem Gerät',
    `${label}: sync hint`,
  );
  await noHorizontalScroll(page, `${label} home`);
  if (shots) await page.screenshot({ path: join(shots, `home-${width}.png`), fullPage: true });

  // Chapter -> quiz
  await page.locator('.chapter', { hasText: 'Flaggen' }).click();
  await page.waitForURL(/#kapitel-flags$/);
  await page.locator('#start').click();
  await page.waitForURL(/#quiz-flags$/);
  const img = page.locator('.pic img');
  await img.waitFor();
  assert.equal(await page.locator('.answer').count(), 4, `${label}: 4 answers`);
  await noHorizontalScroll(page, `${label} quiz`);

  const src = await img.getAttribute('src');
  const q = flags.find((f) => f.image.src === src);
  assert.ok(q, `${label}: image ${src} belongs to a flag question`);
  await page.locator('.answer', { hasText: countries[q.answer] }).click();
  await page.locator('.feedback').waitFor();
  assert.ok((await page.locator('.feedback').textContent()).includes(q.explain), `${label}: explanation shown`);
  const xp = await headerXp(page);
  assert.ok(xp > 0, `${label}: xp > 0 after correct answer`);
  if (shots) await page.screenshot({ path: join(shots, `quiz-${width}.png`), fullPage: true });

  // XP survives reload (localStorage)
  await page.goto(base + '#home');
  await page.reload();
  await page.locator('.chapter').first().waitFor();
  assert.equal(await headerXp(page), xp, `${label}: xp persists after reload`);

  // Missing images
  await page.goto(base + '#fehlend');
  await page.locator('.missing-item').first().waitFor();
  assert.ok((await page.locator('main').textContent()).includes('Flagge von Monaco'), `${label}: missing label`);
  await noHorizontalScroll(page, `${label} fehlend`);

  // Export / import
  await page.goto(base + '#export');
  await page.locator('#export-btn').waitFor();
  assert.equal(await page.locator('#import-file').count(), 1, `${label}: import input`);
  await noHorizontalScroll(page, `${label} export`);

  assert.deepEqual(errors, [], `${label}: console errors`);
  await context.close();
  console.log(`ok ${label}`);
}

const port = await freePort();
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
  cwd: root,
  stdio: 'ignore',
});
let browser;
try {
  const base = `http://127.0.0.1:${port}/`;
  await waitForServer(base);
  browser = await chromium.launch();
  await run(browser, base, 360, 740);
  await run(browser, base, 1280, 800);
  console.log('smoke: all checks passed');
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
