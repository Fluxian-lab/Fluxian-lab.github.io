// Exercise the links and immutable download bytes that a teacher or student receives.
// Use --published only after the Pages deployment has published the expected release.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { previewBase, withPreview } from './lib/contracts.mjs';

const published = process.argv.includes('--published');
const origin = published ? 'https://fluxian-lab.github.io' : previewBase;
const dest = resolve('output/playwright', published ? 'published' : 'classroom');
const desktop = { width: 1360, height: 900 };
const settings = { viewport: desktop, acceptDownloads: true, reducedMotion: 'reduce', serviceWorkers: 'block' };
const lessons = [
  ['heat-exchanger', 'exchanger', 'hotFlow', '7.35', '8', 'shell', '壳侧横流', '折流板间距'],
  ['unit-operations', 'pump', 'speed', '1432', '1450', 'impeller', '轴功率与效率', '转速不变'],
];
const wait = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))));
  });
async function openEquipment(page, key) {
  await page
    .locator('.eq-desk[data-experiment="' + key + '"] .eq-pin:visible')
    .first()
    .waitFor();
  assert.equal(await page.locator('.eq-views button').count(), 6);
  assert.equal(await page.locator('.eq-tabs button').count(), 5);
  assert.equal(await page.locator('.eq-meters .eq-gauge').count(), 3);
  assert.equal(await page.locator('.eq-lenses [data-lens]').count(), 5);
}
async function checkSize(page, width, height) {
  await page.setViewportSize({ width, height });
  await wait(page);
  const issues = await page.evaluate(() => {
    const selectors =
      'html,body,.sa-nav,.primary-nav,.eq-experiments,.eq-header,.eq-title,.eq-top,.eq-tools,.eq-bottom,.eq-lenses,.eq-formula-link,.eq-prompt,.eq-side,.eq-setup,.eq-label,.eq-measure,.eq-control,.eq-compare,.eq-presets,.eq-live';
    const problems = [...document.querySelectorAll(selectors)]
      .filter((e) => e.clientWidth > 0 && e.scrollWidth - e.clientWidth > 2)
      .map((e) => [e.className || e.nodeName, e.clientWidth, e.scrollWidth]);
    if (innerWidth >= 961) {
      const stage = document.querySelector('.eq-stage').getBoundingClientRect();
      const panel = document.querySelector('.eq-side').getBoundingClientRect();
      const read = document.querySelector('.eq-live');
      if (Math.abs(stage.top - panel.top) > 2 || panel.bottom > innerHeight + 1)
        problems.push(['alignment', stage.top, panel.top, panel.bottom]);
      if (read.scrollHeight > read.clientHeight + 2 && innerHeight >= 720)
        problems.push(['hidden readings', read.scrollHeight, read.clientHeight]);
    }
    return problems;
  });
  assert.deepEqual(issues, [], width + ' × ' + height + ' ' + page.url() + ', ' + JSON.stringify(issues));
}
async function exercise(page, lesson) {
  const [, key, name, value, initial, view, relation, question] = lesson;
  const get = (s) => page.locator(s);
  const click = async (s) => {
    await get(s).first().click();
    await wait(page);
  };
  await openEquipment(page, key);
  for (const [w, h] of [
    [320, 680],
    [390, 844],
    [980, 768],
    [1280, 720],
    [1360, 900],
  ])
    await checkSize(page, w, h);
  const original = await get('.eq-meters strong').allTextContents();
  const edit = get('[data-field="' + name + '"] .eq-precise');
  assert.equal(await edit.inputValue(), initial);
  await click('[data-act=pin]');
  await edit.fill(value);
  await edit.press('Enter');
  assert.equal(await get('#eq-' + name).inputValue(), value);
  assert.notDeepEqual(await get('.eq-meters strong').allTextContents(), original);
  await edit.fill('-1');
  await edit.press('Enter');
  assert.match(await get('.eq-message').innerText(), /有效工况/);
  assert.equal(await edit.inputValue(), value, 'Invalid edit must retain the previous input');
  if (key === 'exchanger') {
    const slider = get('#eq-' + name);
    await slider.press('ArrowRight');
    assert.equal(await edit.inputValue(), '7.4', 'Arrow keys should return a precise value to the next tick');
    await edit.fill('7.35');
    await edit.press('Enter');
    await slider.press('ArrowLeft');
    assert.equal(await edit.inputValue(), '7.3');
    await edit.fill('7.35');
    await edit.press('Enter');
    await slider.evaluate((e) => {
      e.value = '7.734563';
      e.dispatchEvent(new Event('input'));
    });
    assert.equal(await edit.inputValue(), '7.7', 'Returning to the slider should not introduce excess digits');
  }
  await click('[data-act=recall]');
  await click('[data-act=pin]');
  assert.deepEqual(await get('.eq-meters strong').allTextContents(), original);
  await click('[data-pane=review]');
  assert((await get('.eq-review section').count()) >= 3);
  await click('[data-pane=controls]');
  await click('.eq-views [data-view=' + view + ']');
  assert.equal(await get('.eq-formula-name strong').innerText(), relation);
  await click('[data-act=formula]');
  assert.equal(await get('[data-pane=theory]').getAttribute('aria-pressed'), 'true');
  assert.match(await get('.eq-substitution').innerText(), /≈/);
  await click('[data-act=formula]');
  await click('[data-act=basis]');
  assert(await get('.eq-basis').isVisible());
  await page.keyboard.press('Escape');
  assert(!(await get('.eq-basis').isVisible()));
  await click('[data-act=restore]');
  await page.waitForFunction(() => document.querySelector('.eq-views button').getAttribute('aria-pressed') === 'true');
  for (const b of await get('[data-lens]').all()) {
    const name = await b.getAttribute('data-lens');
    await b.click();
    assert.equal(await get('.eq-headline strong').innerText(), name);
    assert.equal(await get('.eq-parts [aria-pressed=true]').getAttribute('data-part'), name);
    await click('[data-act=dismiss]');
    assert.equal(await get('.eq-views button').first().getAttribute('aria-pressed'), 'true');
  }
  await click('[data-act=observe]');
  assert(await get('.eq-headline').isVisible());
  await click('[data-act=dismiss]');
  const flag = (key) => 'button[aria-label="' + key + '"]';
  const world = get('.eq-world');
  const pixels = () => world.screenshot({ animations: 'disabled' });
  await page.mouse.move(2, 2);
  const wet = await pixels();
  await click(flag('介质'));
  assert.equal(await get(flag('介质')).getAttribute('aria-pressed'), 'false');
  assert.equal(await get(flag('流动')).getAttribute('aria-pressed'), 'true');
  assert(!wet.equals(await pixels()), 'The liquid plane should be visible on the section');
  await click(flag('介质'));
  await click(flag('流动'));
  assert.equal(await get(flag('介质')).getAttribute('aria-pressed'), 'true');
  assert.equal(await get(flag('流动')).getAttribute('aria-pressed'), 'false');
  await click(flag('流动'));
  await click('[data-act=practice]');
  assert((await get('.eq-practice h3').innerText()).includes(question));
  await click('.eq-question-head button');
  assert.deepEqual(await get('.eq-meters strong').allTextContents(), original);
  await page.mouse.move(2, 2);
  await wait(page);
  await page.screenshot({ path: resolve(dest, key + '-student.png') });
}
async function run() {
  await mkdir(dest, { recursive: true });
  const errors = [];
  const browser = await chromium.launch({
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    ...(published && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}),
  });
  async function newWindow(disconnected = false) {
    const page = await browser.newPage(settings);
    page.setDefaultTimeout(published ? 35000 : 15000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && (!published || m.location().url.startsWith(origin)))
        errors.push(m.text().slice(0, 180));
    });
    page.on('response', (r) => {
      if (r.url().startsWith(origin) && r.status() >= 400) errors.push([r.status(), r.url()]);
    });
    if (disconnected) {
      await page.context().setOffline(true);
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
    }
    return page;
  }
  try {
    for (const lesson of lessons) {
      const [slug, key] = lesson;
      const page = await newWindow();
      await page.goto(origin + '/labs/', { waitUntil: 'domcontentloaded' });
      await page.locator('.plate[href="/labs/' + slug + '/"]').click();
      await exercise(page, lesson);
      const trigger = page.locator('.sa-nav a[download]');
      assert.equal(await trigger.getAttribute('href'), '/labs/' + slug + '/standalone.html');
      const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
      const bytes = await readFile(await download.path());
      const html = bytes.toString('utf8');
      assert.match(html, /Content-Security-Policy/);
      assert.match(html, /data-standalone="true"/);
      assert(!/<script[^>]* src=|<link[^>]*stylesheet/.test(html));
      assert(bytes.length < 340000, 'Too large for an individual equipment download');
      const file = resolve(dest, slug + '.html');
      await writeFile(file, bytes);
      await page.close();
      const offline = await newWindow(true);
      await offline.goto(pathToFileURL(file).href);
      await openEquipment(offline, key);
      assert.equal(await offline.locator('.eq-back').getAttribute('href'), 'https://fluxian-lab.github.io/labs/');
      await offline.locator('[data-act=practice]').click();
      await offline.locator('[data-choice="0"]').click();
      await offline.locator('.eq-test button').click();
      await offline.locator('.eq-answer strong').waitFor();
      await offline.locator('.eq-question-head button').click();
      await offline.locator('[data-act=calculate]').click();
      await offline.locator('.lb-stats').waitFor();
      await offline.close();
      console.log(slug, bytes.length, 'bytes: direct download, offline practice and calculation verified.');
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    'Classroom checks passed: 10 close-ups, 5 sizes, two liquid controls, invalid entries, comparison, formulas and actual offline downloads.',
  );
}
if (published) await run();
else await withPreview(run);
