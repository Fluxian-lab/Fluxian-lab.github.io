// Golden outputs exported by Chromium from commit 55b964c before splitting the
// laboratory. Review these fixtures together with any intentional equation change.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const expected = {
  model: 'ae9640f4fcb00cc8adfc6eb87ca2147689eb5eb15d9bb73dcf9bf8f9939ef30d',
  save: '38b54414dd95a0ddc0251d6bcea005937cfb14832e7da19f6ad2395babe73cf2',
  csv: '59cc02969fb4524f6b6e4c24f38dfe720ee3033094732486ee79c1d3345378f8',
  // The eighth pane appends its own table to the unchanged seven-pane CSV.
  loads: '1388ed2d7a2869a1fc203b8a552bdf3879108af3bc9750e13937b4ba88fd5334',
};
const hash = (data) => createHash('sha256').update(data).digest('hex');
const config = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' };

async function download(page, selector) {
  const saved = page.waitForEvent('download', { timeout: 15000 });
  await page.locator(selector).evaluate((button) => button.click());
  return (await saved).path();
}

async function checkResults(page) {
  const model = await page.evaluate(() => window.readCurrentModel());
  assert.equal(model.p.n, 116, 'Initial model must use the actual calculation, not the fallback tray');
  assert.equal(hash(JSON.stringify(model)), expected.model, 'Default geometry or physical data changed');
  await page.locator('#openBench').click();
  const saved = await readFile(await download(page, '[data-act=save]'));
  assert.equal(hash(saved), expected.save, 'JSON export differs from the reference calculation');
  const csv = await readFile(await download(page, '[data-act=csv]'));
  await page.locator('#bnav [data-act=nav7]').click();
  const loads = await readFile(await download(page, '[data-act=loadCsv]'));
  assert.equal(hash(loads), expected.loads, 'Three-load table changed');
  // Combined CSV uses CRLF in place of the standalone table's UTF-8 BOM.
  const suffix = Buffer.concat([Buffer.from('\r\n'), loads.subarray(3)]);
  assert(csv.subarray(-suffix.length).equals(suffix), 'Combined CSV differs from the separate load table');
  assert.equal(hash(csv.subarray(0, -suffix.length)), expected.csv, 'Original CSV calculation changed');
  await page.locator('[data-act=back]').click();
}

async function checkImportWithoutGpu(page, url) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : getContext.call(this, type, ...args);
    };
    const text = File.prototype.text;
    File.prototype.text = async function () {
      if (this.name === 'slow.json') await new Promise((resolve) => (window.finishOldFile = resolve));
      const data = await text.call(this);
      if (this.name === 'slow.json') window.oldReadDone = true;
      return data;
    };
  });
  await page.goto(url);
  await page.locator('#warn button').click();
  const saved = JSON.parse(await readFile(await download(page, '[data-act="save"]'), 'utf8'));
  const select = (name, rate) =>
    page.locator('#configFile').setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(rate ? JSON.stringify({ ...saved, inputs: { ...saved.inputs, rate } }) : 'invalid'),
    });
  await select('slow.json', 18980);
  await page.waitForFunction(() => window.finishOldFile !== undefined);
  await select('new.json', 19030);
  await page.waitForFunction(() => document.getElementById('z_rate').value === '19030');
  await page.evaluate(() => window.finishOldFile());
  await page.waitForFunction(() => window.oldReadDone);
  assert.equal(await page.locator('#z_rate').inputValue(), '19030', 'Stale read overwrote the newer file');
  await select('corrupt.json');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('已保留'));
  assert.equal(await page.locator('#z_rate').inputValue(), '19030');
  assert.equal(await page.locator('#bnav button').count(), 8);
  await page.locator('#bnav [data-act=nav7]').click();
  await page.locator('[data-answer="0"]').click();
  assert.equal(await page.locator('#quizFeedback').getAttribute('data-correct'), 'true');
  assert(await page.locator('[data-act="csv"]').isEnabled());
}

async function checkDegradedBundles(page, url) {
  // A failed model request skips all its code, unlike WebGL context creation failure.
  await page.route(/\/lab-(katex|model)\.[a-f0-9]+\.js$/, (route) => route.abort());
  await page.goto(url);
  assert.match(await page.locator('#warn').innerText(), /原始文本/);
  await page.locator('#warn button').click();
  await page.locator('#bnav [data-act=nav7]').click();
  assert.match(await page.locator('#output').innerText(), /三档负荷均通过/);
  await page.unrouteAll();
  await page.route('**/lab-workbench.*.js', (route) => route.abort());
  await page.goto(url);
  assert.match(await page.locator('#warn').innerText(), /计算模块未能加载/);
  assert.equal(await page.locator('#stage canvas').count(), 1);
  for (const control of ['#openBench', '#predictLoad', '#lessonLink']) assert(await page.locator(control).isDisabled());
}

export async function checkLabRegression(browser, base) {
  const url = base + '/labs/distillation/';
  const failures = [];
  const open = async () => {
    const page = await browser.newPage(config);
    page.on('pageerror', (error) => failures.push(error.message));
    return page;
  };
  const online = await open();
  await online.goto(url);
  await online.waitForSelector('#stage:not([data-sighting]) canvas');
  await checkResults(online);
  // Synchronous replacements stress the disposal queue before the next GPU draw.
  await online.evaluate(() => {
    for (let i = 0; i < 12; i++) document.querySelectorAll('#nav button')[(i + 1) % 6].click();
  });
  assert.equal(await online.locator('#stage canvas').count(), 1);
  assert.equal(await online.locator('#nav button.active').count(), 1);
  await checkResults(online);

  // Exercise the actual header download in a fresh, disconnected browser context.
  const offline = await open();
  await offline.context().setOffline(true);
  offline.on('request', (request) => {
    if (/^https?:/.test(request.url())) failures.push('Network request from portable file: ' + request.url());
  });
  const path = await download(online, '.sa-nav a[download]');
  // Playwright stores downloads under an extensionless name; restore the file type.
  const tmp = await mkdtemp(join(tmpdir(), 'fluxian-download-'));
  try {
    const file = join(tmp, 'lab.html');
    await copyFile(path, file);
    await online.close();
    await offline.goto(pathToFileURL(file).href);
    await offline.waitForSelector('html[data-offline] #stage:not([data-sighting]) canvas');
    await checkResults(offline);
  } finally {
    await offline.close();
    await rm(tmp, { force: true, recursive: true });
  }
  const fallback = await open();
  await checkImportWithoutGpu(fallback, url);
  await fallback.close();
  const degraded = await open();
  await checkDegradedBundles(degraded, url);
  await degraded.close();
  assert.deepEqual(failures, []);
  console.log(
    'Lab geometry, CSV/JSON parity, 12 scene swaps, offline download, no WebGL, missing bundles and import races passed.',
  );
}
