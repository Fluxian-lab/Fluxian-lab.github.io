// Run after build with node scripts/qa-reliability.mjs. Browser data is isolated and ephemeral.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { previewBase, withPreview } from './lib/contracts.mjs';

async function checkOffline(page) {
  // Install without warming any application JS in the HTTP cache.
  await page.goto('/offline.html');
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await page.context().route('**/*', (route) => route.abort('internetdisconnected'));
  await page.context().setOffline(true);
  await page.goto('/resources/?format=practice');
  const controls = page.locator('[data-study-controls]').first();
  assert.equal(await controls.isVisible(), true, 'Cold offline archive must keep its controls');
  assert.equal(await page.locator('[data-study-file]:visible').count(), 0);
  assert.ok((await page.locator('[data-course-link]:visible').count()) > 0);
  await page.keyboard.press('Control+k');
  await page.locator('#fluxian-command input').fill('干燥');
  await page.locator('#fluxian-command a[href*="/practice/drying/"]').waitFor();
  await page.goto('/profile/');
  assert.equal(await page.locator('.fx-masthead').count(), 1, 'Trailing slash lost cached profile');
  assert.equal(
    await page.evaluate(async () => {
      const keys = (
        await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()))
      ).flat();
      return keys.some((key) => key.url.includes('/study-materials/'));
    }),
    false,
    'Visiting the archive must not download study documents',
  );
}

async function checkFocusRace(page) {
  await page.goto('/resources/#offline-study');
  await page.locator('[data-offline-study][open] [data-offline-usage]').filter({ hasText: '容量' }).waitFor();
  const fixture = '/study-materials/fixture.txt';
  await page.evaluate(async (path) => {
    const saved = await caches.open('fluxian-saved-study-v1');
    await saved.put(path, new Response('qa'));
    // Pause the first metadata read until another refresh has finished.
    const match = Cache.prototype.match;
    let block = true;
    Cache.prototype.match = async function (request, options) {
      const result = await match.call(this, request, options);
      if (block && request.url.endsWith(path)) {
        block = false;
        await new Promise((resolve) => {
          window.resumeMetadata = resolve;
        });
      }
      return result;
    };
    window.dispatchEvent(new Event('focus'));
  }, fixture);
  await page.waitForFunction(() => !!window.resumeMetadata);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.locator('[data-offline-list] a').first().waitFor();
  await page.evaluate(() => window.resumeMetadata());
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))));
  assert.equal(await page.locator('[data-offline-list] li').count(), 1, 'Overlapping refresh duplicated a file');
  await page.locator('[data-offline-list] button').click();
  await page.locator('[data-offline-list] li').waitFor({ state: 'detached' });
}

async function checkWriteOrder(page) {
  await page.goto('/offline.html');
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const path = '/study-materials/qa-slow.txt';
  await page.context().route('**' + path, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 160));
    await route.fulfill({ body: 'fixture', contentType: 'text/plain' });
  });
  const outcome = await page.evaluate(async (href) => {
    function send(type) {
      return new Promise((resolve) => {
        const channel = new MessageChannel();
        const timeout = setTimeout(() => resolve(false), 5000);
        channel.port1.onmessage = (event) => {
          clearTimeout(timeout);
          channel.port1.close();
          resolve(event.data.ok);
        };
        navigator.serviceWorker.controller.postMessage({ type, href }, [channel.port2]);
      });
    }
    const replies = await Promise.all([send('FLUXIAN_SAVE_STUDY'), send('FLUXIAN_REMOVE_STUDY')]);
    return { replies, stale: Boolean(await caches.match(href)) };
  }, path);
  assert.deepEqual(outcome, { replies: [true, true], stale: false }, 'A slow save resurrected a removed file');
}

async function checkSearch(page) {
  await page.route('**/search-index.json', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto('/resources/');
  await page.keyboard.press('Control+k');
  const input = page.locator('#fluxian-command input');
  await input.fill('干燥');
  await page.locator('[data-command-retry]').click();
  await page.locator('#fluxian-command a[href*="/practice/drying/"]').waitFor();
  await input.fill('ＣＨＥＭＥＸＡＭ');
  await page.locator('#fluxian-command a[href*="chemexam"]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#fluxian-command').isVisible(), false);
}

async function checkProgress(page) {
  await page.goto('/resources/practice/drying/');
  await page.locator('.fx-modes').waitFor();
  const key = 'fluxian:practice:v1:drying';
  const read = () => page.evaluate((k) => localStorage.getItem(k), key);
  const input = page.locator('[data-q=dry-basis] input[type=text]');
  await input.fill('0.25');
  const first = await read();
  await input.fill('0.2');
  const second = await read();
  assert.notEqual(first, second);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, first]);
  await input.fill('0.4');
  assert.equal(await read(), first, 'Stale tab overwrote another draft');
  await page.locator('[data-storage]').filter({ hasText: '另一个页面' }).waitFor();
  await page.reload();
  assert.equal(await input.inputValue(), '0.25');
  await page.locator('.fx-data summary').click();
  page.on('dialog', (d) => d.accept());
  const backup = (data) =>
    page.locator('.fx-data input[type=file]').setInputFiles({
      name: 'practice.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    });
  await backup('{"format":"broken"}');
  await page.locator('[data-message]').filter({ hasText: '无法导入' }).waitFor();
  assert.equal(await read(), first);
  await page.evaluate((key) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key) throw new DOMException('Test quota exceeded', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  }, key);
  await backup(second);
  await page.locator('[data-storage]').filter({ hasText: '未能保存' }).waitFor();
  assert.equal(await read(), first);
  assert.doesNotMatch(
    await page.locator('[data-message]').innerText(),
    /已导入/,
    'False import success on storage failure',
  );
  await page.locator('[data-reset]').click();
  assert.equal(await read(), first);
  assert.doesNotMatch(
    await page.locator('[data-message]').innerText(),
    /已清空/,
    'False clear success on storage failure',
  );
}

await withPreview(async () => {
  const browser = await chromium.launch({ args: ['--disable-webgl'] });
  try {
    for (const fn of [checkOffline, checkFocusRace, checkWriteOrder, checkSearch, checkProgress]) {
      const page = await browser.newPage({
        baseURL: previewBase,
        viewport: { width: 390, height: 844 },
        reducedMotion: 'reduce',
        serviceWorkers: [checkOffline, checkFocusRace, checkWriteOrder].includes(fn) ? 'allow' : 'block',
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(15000);
      try {
        await fn(page);
        assert.deepEqual(errors, []);
        console.log(fn.name, 'PASS');
      } catch (e) {
        console.error(fn.name, e.message);
        process.exitCode = 1;
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});
