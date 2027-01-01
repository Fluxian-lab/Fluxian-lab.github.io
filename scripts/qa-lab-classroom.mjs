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
  await click('.eq-question-head button:not(.eq-to-model)');
  assert.deepEqual(await get('.eq-meters strong').allTextContents(), original);
  await page.mouse.move(2, 2);
  await wait(page);
  await page.screenshot({ path: resolve(dest, key + '-student.png') });
}
// Check the user's viewport before the next action. Locator.click() would scroll a
// missing control into view and mask a covered button or a verdict below the fold.
async function inReach(locator, name) {
  const bounds = await locator.evaluate((el) => {
    const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    if (left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1 && el.contains(hit))
      return null;
    return { left, right, top, bottom, hit: hit?.nodeName, element: el.className || el.id };
  });
  assert.equal(bounds, null, name + ' is out of reach: ' + JSON.stringify(bounds));
}
async function checkLessonFlow(page, slug) {
  const tower = slug === 'distillation';
  const first = (selector) => page.locator(selector).first();
  const key = (a, b) => first(tower ? a : b);
  const ready = key('#stage:not([data-sighting]) canvas', '.eq-pin:visible');
  const quiz = key('#projectQuiz', '.eq-project-practice');
  const choice = key('[data-prediction="0"]', '[data-choice="0"]');
  const verify = key('[data-load="2"]', '.eq-test button');
  const answer = key('#trialFeedback[data-correct]', '.eq-answer[data-correct]');
  const end = key('#trialDone', '.eq-finish .eq-cta');
  const leave = key('#trialDone', '.eq-question-head button:not(.eq-to-model)');
  const readings = page.locator(tower ? '#metrics b' : '.eq-meters strong');
  const values = () => readings.allTextContents();
  const field = key('#panel input[type=range]:visible', '.eq-setup input[type=range]:visible');
  const goBack = key('#toModel', '.eq-to-model');
  const nav = page.locator(tower ? '#nav button' : '.eq-views button');
  const active = () => key('#nav button.active', '.eq-views button[aria-pressed=true]').innerText();
  const project = key('body.fx-project', '.eq-classroom');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin + '/labs/' + slug + '/', { waitUntil: 'domcontentloaded' });
  await ready.waitFor();
  await wait(page);
  const baseline = await values();
  assert.equal(baseline.length, 3);
  await key('#full', '[title="全屏演示"]').click();
  await project.waitFor();
  await wait(page);
  await inReach(quiz, slug + ' projector quiz');
  assert.equal(await nav.count(), 6);
  for (const item of await nav.all()) await inReach(item, slug + ' projector view');
  const initialView = await active();
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await active(), initialView);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await active(), initialView);
  await quiz.click();
  await wait(page);
  await inReach(choice, slug + ' prediction');
  await choice.click();
  await verify.click();
  await answer.waitFor();
  await wait(page);
  await inReach(end, slug + ' projector result');
  await page.screenshot({ path: resolve(dest, slug + '-lesson.png') });
  await leave.click();
  assert.deepEqual(await values(), baseline, slug + ' practice changed free exploration');
  await field.focus();
  const view = await active();
  await field.press('ArrowLeft');
  assert.equal(await active(), view, 'The presenter shortcut must not override a slider');
  await page.keyboard.press('Escape');
  await project.waitFor({ state: 'detached' });

  await page.setViewportSize({ width: 320, height: 640 });
  await wait(page);
  const menu = key('#siteMenu', '#lab-menu');
  await menu.tap();
  await inReach(first('.primary-nav a'), slug + ' main navigation');
  await menu.tap();
  const layers = key('#layerMenu', '.eq-layers');
  await inReach(layers, slug + ' layer menu');
  await layers.tap();
  const tag = key('#switches [data-key=labels]', '#eq-layers [title=标注]');
  await inReach(tag, slug + ' layer switch');
  await tag.tap();
  assert.equal(await tag.getAttribute('aria-pressed'), 'false');
  await tag.tap();
  await layers.tap();
  // At the narrowest width the extra close-up must stay reachable alongside
  // playback. The material labels should return when the camera pulls back.
  const beforeInspection = await values();
  await nav.nth(5).tap();
  await wait(page);
  const plate = key('#lenses [data-view=plate]', '[data-angle=tag]');
  await inReach(plate, slug + ' nameplate');
  await plate.tap();
  await wait(page);
  assert.equal(await plate.getAttribute('aria-pressed'), 'true');
  assert.match(
    await plate.getAttribute('aria-label'),
    tower ? /T-101/ : slug === 'unit-operations' ? /P-101/ : /E-101/,
  );
  if (tower) {
    assert.ok((await first('#floor').boundingBox()).width >= 120, 'clipped tray selector');
  } else assert.equal(await page.locator('.eq-pin:visible').count(), 0);
  await plate.tap();
  await wait(page);
  assert.equal(await plate.getAttribute('aria-pressed'), 'false');
  if (!tower) {
    assert.ok(await page.locator('.eq-pin:visible').count());
    const focus = first('[data-angle=detail]');
    const canvas = first('.eq-world canvas');
    for (const idx of slug === 'unit-operations' ? [2, 3, 4] : [2, 3]) {
      await nav.nth(idx).tap();
      await wait(page);
      await inReach(focus, slug + ' close-up ' + idx);
      const target = await focus.boundingBox();
      assert(target.width >= 44 && target.height >= 44, slug + ' compact close-up target');
      const feature = await focus.innerText();
      assert.equal(feature, (slug === 'unit-operations' ? ['隔舌', '端面', '钢球'] : ['窗口', '管口'])[idx - 2]);
      await focus.tap();
      await wait(page);
      assert.equal(await focus.innerText(), '返回');
      assert.equal(await first('.eq-flow').isVisible(), idx === 2, 'stale streamlines');
      assert.ok((await page.locator('.eq-pin:visible').count()) >= 2);
      if (idx === 3) {
        const client = await page.context().newCDPSession(page);
        const close = await focus.boundingBox();
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ id: 0, x: close.x + close.width / 2, y: close.y + close.height / 2 }],
        });
        await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        assert.equal(await focus.innerText(), '返回', 'a cancelled touch exited inspection');
        const image = await canvas.screenshot();
        const box = await canvas.boundingBox();
        for (const [type, gap, pan] of [
          ['touchStart', 36, 0],
          ['touchMove', 48, 7],
          ['touchMove', 62, 13],
          ['touchEnd', 0, 0],
        ]) {
          const touchPoints = gap
            ? [-1, 1].map((sign, id) => ({
                id,
                x: box.x + box.width / 2 + sign * gap + pan,
                y: box.y + box.height * 0.52,
              }))
            : [];
          await client.send('Input.dispatchTouchEvent', { type, touchPoints });
        }
        await client.detach();
        await wait(page);
        assert.equal(await page.evaluate(() => window.visualViewport.scale), 1, 'pinch zoomed the document');
        assert.ok(!image.equals(await canvas.screenshot()), 'two-finger inspection did not move the camera');
        assert.equal(await page.locator('.eq-parts [aria-pressed=true]').count(), 0, 'pinching selected a part');
      }
      await inReach(focus, slug + ' return from ' + feature);
      await focus.tap();
      await wait(page);
      assert.equal(await focus.innerText(), feature, slug + ' return from ' + feature);
      assert.equal(await focus.getAttribute('aria-pressed'), 'false');
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await wait(page);
    await nav.nth(3).tap();
    await wait(page);
    await focus.tap();
    await wait(page);
    const rect = await canvas.boundingBox();
    assert.ok(rect.y >= 0 && rect.y + rect.height <= 391, slug + ' cropped landscape detail');
    await inReach(focus, slug + ' landscape return');
    await focus.tap();
    await wait(page);
    assert.equal(await focus.getAttribute('aria-pressed'), 'false');
    await page.setViewportSize({ width: 320, height: 640 });
  }
  await nav.first().tap();
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(page);
  assert.deepEqual(await values(), beforeInspection, slug + ' close-up changed the lesson');
  await key('#toParams', '.eq-to-panel').tap();
  await wait(page);
  const canvas = key('#stage canvas', '.eq-world canvas');
  await inReach(goBack, slug + ' return');
  await inReach(field, slug + ' first slider');
  await inReach(readings.first(), slug + ' live measurement');
  const collision = await page.evaluate(() => {
    const tags = [...document.querySelectorAll('.eq-pin, #tags .tag')]
      .filter((node) => node.offsetWidth && getComputedStyle(node).visibility === 'visible')
      .map((node) => node.getBoundingClientRect());
    if (tags.length < 2) return 'not enough annotations';
    for (const [i, a] of tags.entries()) {
      for (const b of tags.slice(i + 1)) {
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
          return 'annotations overlap';
      }
    }
    return null;
  });
  assert.equal(collision, null, slug + ' compact labels');
  const box = await canvas.boundingBox();
  assert(box?.y >= -1 && box.height >= 150 && box.y + box.height < (await field.boundingBox()).y, slug + ' split view');
  const previous = await values();
  const grip = await field.boundingBox();
  const client = await page.context().newCDPSession(page);
  for (const [type, ratio] of [
    ['touchStart', 0.51],
    ['touchMove', 0.59],
    ['touchMove', 0.68],
    ['touchEnd', null],
  ]) {
    const touchPoints = ratio === null ? [] : [{ x: grip.x + grip.width * ratio, y: grip.y + grip.height / 2 }];
    await client.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  await client.detach();
  await wait(page);
  assert.notDeepEqual(await values(), previous, slug + ' drag did not update readings');
  const adjusted = await values();
  await page.screenshot({ path: resolve(dest, slug + '-tuning.png') });
  for (const [width, height] of [
    [568, 320],
    [932, 430],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await wait(page);
    await inReach(goBack, slug + ' rotated exit at ' + width);
    const scene = await canvas.boundingBox();
    const pane = await key('#panel', '.eq-live').boundingBox();
    assert(scene?.height >= height * 0.75 && scene.width >= 230, slug + ' collapsed landscape model');
    assert(scene.x + scene.width <= pane.x + 1, slug + ' landscape controls cover the model');
    assert(pane.y + pane.height <= height + 1, slug + ' landscape controls extend below the screen');
    assert(pane.height >= 120 && pane.y + 120 <= height, slug + ' no room to adjust in landscape');
    assert.deepEqual(await values(), adjusted);
  }
  if (!tower) {
    await goBack.tap();
    await page.setViewportSize({ width: 320, height: 568 });
    await first('[title=曲线]').tap();
    await first('.eq-to-panel').tap();
    const chart = first('.eq-board .lb-chart');
    const readout = first('.eq-board .lb-readout');
    for (const [width, height] of [
      [768, 1024],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height });
      await wait(page);
      await inReach(chart, slug + ' compact chart');
      await inReach(readout, slug + ' compact chart reading');
      await inReach(first('.eq-example select'), slug + ' select below the plot');
      const curve = await chart.boundingBox();
      const bar = await first('.eq-instruments').boundingBox();
      const valueBox = await readout.boundingBox();
      assert(curve.height >= 100 && valueBox.y + valueBox.height <= bar.y + 1, 'chart obscured by the meter bar');
      await chart.tap({ position: { x: curve.width * 0.78, y: curve.height / 2 } });
      const previousPoint = await readout.innerText();
      await chart.tap({ position: { x: curve.width * 0.24, y: curve.height / 2 } });
      assert.notEqual(await readout.innerText(), previousPoint, 'tapping another point must update the reading');
      assert.match(await readout.innerText(), /^查点/);
      assert(await chart.locator('.lb-probe[visibility=visible]').count());
      assert.deepEqual(await values(), adjusted, 'probing a curve must not change the operating point');
      const suffix = width === 320 ? 'chart-tuning' : 'tablet-chart';
      await page.screenshot({ path: resolve(dest, slug + '-' + suffix + '.png') });
      await chart.press('Escape');
      assert.match(await readout.innerText(), /^工况/);
      assert.equal(await chart.locator('.lb-probe[visibility=visible]').count(), 0);
    }
    await goBack.tap();
    await first('[title=返回设备]').tap();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(page);
  if (tower) await goBack.tap();
  await key('#predictLoad', '[data-act=practice]').tap();
  await key('#trialShow', '.eq-question-head .eq-to-model').tap();
  await key('#toParams', '.eq-to-panel').tap();
  await choice.tap();
  await verify.tap();
  await answer.waitFor();
  await wait(page);
  await inReach(end, slug + ' next step after mobile verification');
  await leave.tap();
  assert.deepEqual(await values(), adjusted, slug + ' failed to restore the student settings');
  if (tower) {
    await wait(page);
    const initial = await canvas.evaluate((node) => [node.width, node.height, node.clientWidth, node.clientHeight]);
    const play = first('#play');
    assert.equal(await play.getAttribute('aria-label'), '播放');
    // Simulate slow frames in this document only. Count submitted draws,
    // independent of how long the real GPU takes to release a fence.
    await canvas.evaluate((node) => {
      const gl = node.getContext('webgl2');
      const fence = gl.fenceSync.bind(gl);
      const frame = requestAnimationFrame.bind(window);
      let stamp = performance.now() + 90;
      gl.fenceSync = (...args) => {
        stamp += 90;
        return fence(...args);
      };
      window.requestAnimationFrame = (draw) => frame(() => draw(stamp));
    });
    await play.tap();
    const resized = (down) =>
      page.waitForFunction(
        ([width, shrink]) => {
          const buffer = document.querySelector('#stage canvas').width;
          return shrink ? buffer < width : buffer === width;
        },
        [initial[0], down],
        { timeout: 45000 },
      );
    await resized(true);
    await play.tap();
    await resized(false);
    assert.deepEqual(
      await canvas.evaluate((node) => [node.width, node.height, node.clientWidth, node.clientHeight]),
      initial,
    );
    assert.deepEqual(await values(), adjusted, 'pausing the model changed the readings');
  }
  console.log(slug, 'projector, keyboard, fallback, layer menu, real touch drag, rotation and practice passed');
}
async function run() {
  await mkdir(dest, { recursive: true });
  const errors = [];
  const browser = await chromium.launch({
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
    ...(published && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}),
  });
  async function newWindow(disconnected = false, options = {}) {
    const page = await browser.newPage({ ...settings, ...options });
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
    const lessonPage = await newWindow(false, { hasTouch: true, isMobile: true });
    await lessonPage.addInitScript(() => {
      Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined });
    });
    for (const slug of ['distillation', ...lessons.map(([id]) => id)]) await checkLessonFlow(lessonPage, slug);
    await lessonPage.close();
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
      await offline.getByRole('button', { name: '退出练习', exact: true }).click();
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
