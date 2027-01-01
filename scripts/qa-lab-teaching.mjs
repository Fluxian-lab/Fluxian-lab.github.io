// New experiments must pass the same student journey in the site and in the offline package.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { withPreview, previewBase } from './lib/contracts.mjs';
import { challenges as hx } from '../public/labs/heat-exchanger/challenges.js';
import { challenges as units } from '../public/labs/unit-operations/challenges.js';
import * as exchanger from '../public/labs/heat-exchanger/model.js';
import { pump, pipe, filtration } from '../public/labs/unit-operations/model.js';

const offline = process.argv.includes('--offline');
const root = offline ? pathToFileURL(resolve('output/labs-offline')).href + '/' : previewBase + '/labs/';
const out = 'output/playwright/' + (offline ? 'portable' : 'web') + '/';
const models = { exchanger, pump, pipe, filtration };
const tasks = { exchanger: hx, ...units };
function url(id) {
  return (
    root +
    (id === 'exchanger' ? 'heat-exchanger' : 'unit-operations') +
    '/' +
    (offline ? 'index.html' : '') +
    (id === 'exchanger' ? '' : '?experiment=' + id)
  );
}
async function run() {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
  });
  const errors = [];
  // A new view may take several frames to project. An unplaced label must never
  // be a visible or focusable button at the origin, even during a slow first draw.
  await page.addInitScript(() => {
    window.unplacedPins = 0;
    new MutationObserver((changes) => {
      for (const change of changes) {
        if (!change.target.classList?.contains('eq-pins')) continue;
        for (const el of change.addedNodes) {
          if (el.matches?.('.eq-pin') && !el.hidden && !el.style.top) window.unplacedPins++;
        }
      }
    }).observe(document, { subtree: true, childList: true });
  });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200));
  });
  page.on('request', (r) => {
    if (offline && /^https?:/.test(r.url())) errors.push(r.url());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()]);
  });
  if (offline) await page.context().setOffline(true);
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).first().click();
  const act = (id) => click('[data-act="' + id + '"]');
  const field = (selector, v) =>
    $(selector).evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
  const meters = () => $('.eq-meters strong').allTextContents();
  const visible = async (selector) => {
    await $(selector).first().waitFor({ state: 'visible' });
  };
  const snap = async (id) => {
    await page.waitForTimeout(145);
    await page.screenshot({ path: out + id + '.png', animations: 'disabled' });
  };
  const desk = async (id) => {
    await page.goto(url(id));
    await visible('.eq-desk[data-experiment="' + id + '"]');
    await visible('.eq-world>canvas,.eq-world svg');
    await $('.eq-loading').waitFor({ state: 'hidden' });
    if (await $('.eq-flow').count()) {
      assert.equal(await page.evaluate(() => window.unplacedPins), 0, id + ' exposed labels before projection');
      await page.waitForFunction(() => document.querySelectorAll('.eq-pin:not([hidden])').length >= 2);
    }
  };
  async function fits(w, h) {
    if (page.viewportSize().width !== w || page.viewportSize().height !== h)
      await page.setViewportSize({ width: w, height: h });
    await page.evaluate(async () => {
      await document.fonts.ready;
      // Wait until ResizeObserver and the scheduled WebGL projection have both completed.
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
    });
    const over = await page.evaluate(() => {
      const selectors =
        'html,body,.eq-desk,.eq-top,.eq-bottom,.eq-grid,.eq-header,.eq-main,.eq-stage,.eq-side,.eq-tabs,.eq-live,.eq-setup,.eq-meters,.eq-measure,.eq-practice,.eq-label,.eq-prompt,.eq-compare,.eq-board,.eq-quick,.eq-full-nav';
      const issues = Array.from(document.querySelectorAll(selectors))
        .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.className || e.nodeName, e.clientWidth, e.scrollWidth]);
      const stage = getComputedStyle(document.querySelector('.eq-stage'));
      if (parseFloat(stage.paddingTop) + parseFloat(stage.paddingBottom) > 0)
        issues.push(['Unexpected stage margins', stage.paddingTop, stage.paddingBottom]);
      const pins = Array.from(document.querySelectorAll('.eq-pin'))
        .map((el) => el.getBoundingClientRect())
        .filter((b) => b.width > 0);
      const rect = document.querySelector('.eq-world').getBoundingClientRect();
      pins.forEach((a, i) => {
        if (a.left < rect.left - 1 || a.right > rect.right + 1 || a.top < rect.top - 1 || a.bottom > rect.bottom + 1)
          issues.push(['outside', i, a.x, a.y, a.width, a.height, rect.x, rect.y, rect.width, rect.height]);
        pins.slice(i + 1).forEach((b) => {
          if (
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.5 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.5
          )
            issues.push(['overlap', i]);
        });
      });
      return issues;
    });
    assert.deepEqual(over, [], page.url() + ' ' + w + 'px ' + JSON.stringify(over));
    assert.doesNotMatch(await $('body').innerText(), /NaN|undefined|Infinity|\[object Object\]/);
  }
  const markers = async () => {
    await page.waitForTimeout(180);
    return page.evaluate(() => {
      const c = document.querySelector('.eq-flow');
      if (!c) return document.querySelector('[data-speed]').getAttribute('stroke-dashoffset');
      return c.toDataURL();
    });
  };
  let answers = 0;
  try {
    await mkdir(out, { recursive: true });
    for (const [key, list] of Object.entries(tasks)) {
      await desk(key);
      const solid = ['exchanger', 'pump'].includes(key);
      for (const width of [320, 360, 390, 680, 768, 960, 980, 1024, 1180, 1360])
        await fits(width, width === 1024 ? 768 : 900);
      if (solid) {
        assert.equal(
          await page.evaluate(() => window.unplacedPins),
          0,
          key + ' exposed unplaced labels after resizing',
        );
        assert((await $('.eq-pin:visible').count()) >= 2);
      }
      const a = await markers();
      assert(a === (await markers()), key + ' moved in reduced motion');
      await click('.eq-play');
      assert(a !== (await markers()), key + ' did not animate');
      await click('.eq-play');
      const paused = await markers();
      assert(paused === (await markers()), key + ' drift while paused');
      const normal = await meters();
      await act('pin');
      await $('.eq-example select').selectOption('1');
      assert.notDeepEqual(await meters(), normal);
      assert.equal(await $('.eq-measure em:visible').count(), 3);
      await act('recall');
      assert.deepEqual(await meters(), normal);
      await act('pin');
      if (key === 'pump') {
        await field('#eq-speed', 725);
        assert.match(await $('.eq-message').innerText(), /关死扬程/);
        assert.equal(await $('#eq-speed').inputValue(), '1450');
        assert.deepEqual(await meters(), normal);
      }
      await $('.eq-example select').selectOption('1');
      const custom = await meters();
      await click('.eq-top button[title="曲线"]');
      assert.doesNotMatch(await $('.eq-headline').innerText(), /false|true|null|undefined/);
      assert.doesNotMatch(await $('.eq-basis').textContent(), /false|true|null|undefined/);
      const chart = $('.eq-board svg[role="slider"]');
      await chart.focus();
      await page.keyboard.press('Home');
      const smallest = await chart.getAttribute('aria-valuenow');
      await page.keyboard.press('ArrowRight');
      assert.notEqual(await chart.getAttribute('aria-valuenow'), smallest);
      for (const b of await $('.eq-graphs button').all()) {
        await b.click();
        await visible('.eq-board .lb-readout');
        assert.doesNotMatch(await $('.eq-board').innerText(), /NaN|undefined|Infinity/);
      }
      await fits(320, 668);
      await fits(1360, 900);
      await click('[title="返回设备"]');
      for (const [w, h] of [
        [1024, 768],
        [1360, 900],
      ]) {
        await fits(w, h);
        await click('[title="全屏演示"]');
        await visible('.eq-projection');
        await click('.eq-project-toggle');
        await visible('.eq-side');
        await fits(w, h);
        if (w === 1360) await snap(key + '-project');
        await click('.eq-project-toggle');
        await click('[title="退出全屏"]');
        await $('.eq-projection').waitFor({ state: 'detached' });
      }
      await act('practice');
      for (const [i, q] of list.entries()) {
        const before = models[key].solve(q.base),
          after = models[key].solve({ ...q.base, [q.field]: q.target });
        const value = (r) => q.read(r).toFixed(q.digits);
        const reverse = q.target < q.base[q.field];
        const goal = reverse ? 0 : 20;
        assert.equal(await $('.eq-practice h3').textContent(), q.question);
        if (solid) assert.equal(await $('.eq-views [aria-pressed=true]').getAttribute('data-view'), q.view);
        const choose = (index) => click('[data-choice="' + index + '"]');
        await choose((q.correct + 1) % 3);
        assert.equal(await $('.eq-answer').textContent(), '');
        await click('.eq-test button');
        assert.equal(await $('.eq-answer').getAttribute('data-correct'), 'false');
        assert((await $('.eq-answer').innerText()).includes(q.options[q.correct]));
        await click('.eq-finish button');
        await choose((q.correct + 2) % 3);
        await click('.eq-predicted button');
        await choose(q.correct);
        const slider = '#eq-trial';
        assert.equal(await $('.eq-delta strong').innerText(), value(before) + ' → ' + value(before));
        await field(slider, 10);
        assert.equal(await $('.eq-answer').textContent(), '');
        await field(slider, goal);
        assert.equal(await $('.eq-answer').getAttribute('data-correct'), 'true');
        assert.equal(await $('.eq-delta strong').innerText(), value(before) + ' → ' + value(after));
        assert((await $('.eq-answer').innerText()).includes(q.why));
        await field(slider, 10);
        assert.equal(await $('.eq-answer').textContent(), '', 'outdated verdict');
        await field(slider, goal);
        await fits(320, 700);
        await fits(1360, 900);
        answers++;
        if (i === 0) await snap(key + '-verified');
        await click('.eq-finish .eq-cta');
      }
      assert.deepEqual(await meters(), custom, key + ' trial changed free setup');
      await act('calculate');
      await visible('.lb-page');
      await act('inspect');
      await visible('.eq-desk');
      assert.deepEqual(await meters(), custom, key + ' calculation round trip');
      await act('restore');
      assert.deepEqual(await meters(), normal);
      assert.equal(await page.evaluate(() => window.unplacedPins), 0, key + ' exposed unplaced labels on scene change');
      console.log(key, 'passed', list.length, 'questions, pause, baseline, screen sizes, projection and restore');
    }

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await desk('pump');
    await click('.eq-play');
    await act('practice');
    await click('[data-choice="1"]');
    const delayed = await page.evaluate(() => {
      const button = document.querySelector('.eq-test button'),
        slider = document.querySelector('#eq-trial');
      const request = window.requestAnimationFrame;
      let frame;
      const first = slider.valueAsNumber;
      try {
        window.requestAnimationFrame = (fn) => {
          frame = fn;
          return 1;
        };
        button.click();
      } finally {
        window.requestAnimationFrame = request;
      }
      // Simulate a stalled tab or a slow shader compile before the first paint.
      frame(performance.now() + 2600);
      const advanced = Math.abs(slider.valueAsNumber - first);
      if (!button.hidden) button.click();
      return { advanced, paused: !button.hidden && button.textContent === '继续演示' };
    });
    assert.deepEqual(delayed, { advanced: 1, paused: true }, 'a delayed frame must still allow pausing');
    await click('.eq-question-head button');
    await act('practice');
    await click('[data-choice="1"]');
    await click('.eq-test button');
    await page.waitForTimeout(380);
    await click('.eq-test button');
    const stopped = await $('#eq-trial').inputValue();
    assert(+stopped > 0 && +stopped < 20, 'auto run did not travel');
    await page.waitForTimeout(210);
    assert.equal(await $('#eq-trial').inputValue(), stopped);
    await click('.eq-test button');
    await visible('.eq-answer[data-correct=true]');
    await click('.eq-question-head button');
    await act('practice');
    await click('[data-choice="0"]');
    await click('.eq-test button');
    await click('.eq-question-head button');
    await page.waitForTimeout(2100);
    assert.deepEqual(await meters(), ['50', '27', '5.02'], 'exit leaked trial clock');
    await fits(390, 844);
    await $('.eq-views [data-view=seal]').tap();
    assert.equal(await $('.eq-headline strong').innerText(), '机械密封');
    await $('.eq-views [data-view=circulation]').tap();
    await $('.eq-pin:visible').first().tap();
    assert.equal(await $('.eq-parts [aria-pressed=true]').count(), 1);
    await $('.eq-views [data-view=circulation]').tap();
    const cdp = await page.context().newCDPSession(page);
    const box = await $('.eq-world').boundingBox();
    const pair = (d) =>
      [-d, d].map((dx, id) => ({ x: box.x + box.width / 2 + dx, y: box.y + box.height / 2, id: id + 1 }));
    const frame = await markers();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pair(38) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pair(66) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert(frame !== (await markers()), 'two-finger magnification');
    assert.equal(await $('.eq-parts [aria-pressed=true]').count(), 0, 'pinch accidentally selected a part');
    await cdp.detach();
    await click('.eq-experiments button:not([aria-current])');
    await click('.eq-experiments button');
    await visible('.eq-world canvas');
    assert.match(await $('.eq-prompt strong').innerText(), /1 \/ 3/);
    await fits(1360, 900);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'WebGLRenderingContext', { configurable: true, value: undefined });
    });
    await desk('exchanger');
    assert.match(await $('.eq-unavailable').innerText(), /WebGL/);
    await act('practice');
    await click('[data-choice="2"]');
    await field('#eq-trial', 0);
    assert.match(await $('.eq-answer').innerText(), /预测正确/);
    await click('.eq-question-head button');
    await click('[title=曲线]');
    await visible('.eq-board .lb-chart');
    assert.doesNotMatch(await $('.eq-headline').innerText(), /false|true|null|undefined/);
    assert.doesNotMatch(await $('.eq-basis').textContent(), /false|true|null|undefined/);
    await fits(320, 700);
    assert.equal(answers, 10);
    assert.deepEqual(errors, []);
    console.log(
      'Teaching QA passed: 10 questions, wrong/retry/correct, interruptible demonstration, touch picking, fallback.',
    );
  } finally {
    await browser.close();
  }
}
if (offline) await run();
else await withPreview(run);
