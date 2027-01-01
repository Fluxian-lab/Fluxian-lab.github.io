// Optional full sweep for release candidates. Use the built files as the route list.
import { chromium } from 'playwright';
import { readdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { withPreview, previewBase } from './lib/contracts.mjs';

const routes = readdirSync('dist', { recursive: true })
  .filter((p) => p.endsWith('.html'))
  .map((p) => p.replaceAll('\\', '/'));
const failures = [];
const report = [];
const errors = new Set();
const onError = (page) => {
  page.on('pageerror', (err) => errors.add(page.url() + ' ' + err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /content security policy|refused to execute|webgl: invalid/i.test(msg.text()))
      errors.add(page.url() + ' ' + msg.text().slice(0, 140));
  });
};

async function sweep(browser, width, height) {
  const mobile = width < 800;
  const p = await browser.newPage({
    baseURL: previewBase,
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  onError(p);
  // The download is exercised as a local file by the laboratory suite.
  for (const file of routes.filter((f) => !f.endsWith('standalone.html')).sort()) {
    const url = '/' + file.replace(/index\.html$/, '');
    const redirected = file.endsWith('observatory/index.html');
    try {
      const res = await p.goto(url);
      if (redirected) await p.waitForURL(previewBase + (url.startsWith('/en/') ? '/en/' : '/'));
      if (!res || (!res.ok() && url != '/404.html' && !redirected)) throw Error('HTTP ' + res?.status());
      if (file.startsWith('labs/')) await p.waitForSelector('#stage canvas');
      const row = await p.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          title: document.title,
          csp: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
          text: document.body.innerText.trim().length,
          images: [...document.images].filter((i) => i.currentSrc && i.complete && !i.naturalWidth).length,
          sky: document.querySelectorAll('.gravity-background').length,
        };
      });
      report.push({ url, width, ...row });
      if (row.overflow > 1 || !row.title || !row.text || !row.csp || row.images || row.sky > 1)
        failures.push({ url, width, ...row });
    } catch (e) {
      failures.push({ url, width, error: e.message.slice(0, 180) });
    }
  }
  await p.close();
  console.log('swept', width, report.filter((x) => x.width === width).length);
}

async function stress(browser) {
  const p = await browser.newPage({
    baseURL: previewBase,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  onError(p);
  const c = await p.context().newCDPSession(p);
  const samples = [];
  await p.goto('/');
  await p.evaluate(() => {
    window.scene = document.querySelector('.gravity-background');
  });
  for (let i = 1; i <= 12; i++) {
    await p.locator('#works a.text-link[href="/projects"]').click();
    await p.waitForURL(/\/projects\/?$/);
    const q = p.locator('[data-project-query]');
    await q.fill('no-such-project');
    await p.locator('[data-project-empty]').waitFor();
    await q.fill('RDKit');
    assert.equal((await p.locator('[data-project]:visible').count()) > 0, true);
    await p.locator('[data-project-reset]').click();
    await p.keyboard.press('Control+k');
    await p.locator('#fluxian-command[open]').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('#fluxian-command').waitFor({ state: 'hidden' });
    await p.goBack();
    await p.locator('.editorial-home').waitFor();
    assert.ok(
      await p.evaluate(
        () =>
          window.scene === document.querySelector('.gravity-background') &&
          document.querySelectorAll('#fluxian-command').length === 1 &&
          document.querySelectorAll('.gravity-background').length === 1,
      ),
    );
    if (i % 3 === 0) {
      await p.waitForTimeout(550);
      await c.send('HeapProfiler.collectGarbage');
      const counters = await c.send('Memory.getDOMCounters');
      samples.push({ round: i, heap: (await c.send('Runtime.getHeapUsage')).usedSize, ...counters });
    }
  }
  console.log('completed 12 round trips', JSON.stringify(samples));
  // serviceWorker.ready never settles here. Detect sustained growth, allowing
  // small differences from one pending transition and browser housekeeping.
  const first = samples[0],
    last = samples.at(-1);
  assert.ok(last.documents <= first.documents + 2, 'Repeated visits retain documents');
  assert.ok(last.nodes <= first.nodes + 4500, 'Repeated visits retain DOM trees');
  assert.ok(last.jsEventListeners <= first.jsEventListeners + 180, 'Repeated visits retain event listeners');
  await p.close();
}

await withPreview(async () => {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--enable-unsafe-swiftshader'] });
  try {
    if (!process.env.STRESS_ONLY) {
      await sweep(browser, 320, 675);
      await sweep(browser, 1440, 900);
    }
    if (!process.env.SWEEP_ONLY) await stress(browser);
  } finally {
    await browser.close();
  }
});
console.log(JSON.stringify({ pages: report.length, failures, errors: [...errors] }, null, 2));
assert.deepEqual([...errors, ...failures], []);
