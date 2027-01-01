// Run against the protected Astro output or the self-contained files with --offline.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { previewBase, withPreview } from './lib/contracts.mjs';
import { challenges as heat } from '../public/labs/heat-exchanger/challenges.js';
import { challenges as units } from '../public/labs/unit-operations/challenges.js';

const offline = process.argv.includes('--offline');
const base = offline ? pathToFileURL(resolve('output/labs-offline')).href + '/' : previewBase + '/labs/';
const file = offline ? 'index.html' : '';
const out = 'output/playwright/' + (offline ? 'portable' : 'web');
await mkdir(out, { recursive: true });
const url = (slug) => base + (slug ? slug + '/' : '') + file;
const run = async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 970 },
    acceptDownloads: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const issues = [],
    requests = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => issues.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 140));
  });
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push([r.status(), r.url()]);
  });
  page.on('request', (req) => {
    requests.push(req.url());
    if (offline && /^https?:/.test(req.url())) issues.push('External request ' + req.url());
  });
  if (offline) await page.context().setOffline(true);
  const $ = (s) => page.locator(s);
  const btn = (name) => page.getByRole('button', { name, exact: true }).first();
  const click = (selector) => $(selector).first().click();
  const preset = (n) => $('.lb-tools select').selectOption(String(n));
  const input = (field, value) => $('#lb-' + field).fill(String(value));
  const tab = (n) => click('[data-tab="' + n + '"]');
  const stats = () => $('.lb-stats').innerText();
  const text = () => $('.lb-output').innerText();
  const fit = async (width, height = 900) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const hot = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'html,body,.lab-index,.plate,.lab-bench,.lb-page,.lb-top,.lb-work,.lb-stats,.lb-output,.lb-field-list,.eq-desk,.eq-header,.eq-views,.eq-side,.eq-stage,.eq-world,.eq-top,.eq-bottom,.eq-live,.eq-headline,.eq-prompt,.eq-meters,.eq-practice,#loadTrial,#trialGraph,#trialOptions',
        ),
      ]
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.className, e.clientWidth, e.scrollWidth]),
    );
    assert.deepEqual(hot, [], width + 'px overflow ' + JSON.stringify(hot));
    assert.doesNotMatch(await page.locator('body').innerText(), /NaN|Infinity|undefined|\[object Object\]/);
  };
  const shot = async (name) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(280);
    await page.screenshot({ path: out + '/' + name + '.png', animations: 'disabled' });
  };
  async function download(name) {
    await click('.lb-files summary');
    const [d] = await Promise.all([page.waitForEvent('download'), btn(name).click()]);
    assert.equal(await d.failure(), null);
    return readFile(await d.path(), 'utf8');
  }
  async function upload(data) {
    await $('input[type=file]').setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    });
    await page.waitForFunction(() => document.querySelector('.lb-notice').textContent.includes('载入'));
  }
  async function print(name) {
    const pdf = await page.pdf({ path: out + '/' + name + '.pdf', preferCSSPageSize: true, printBackground: true });
    assert(pdf.length > 10000);
    assert.equal(await $('.lb-print').textContent(), '');
  }

  async function model(slug, count, part) {
    await click('[data-act=inspect]');
    const stage = $('.eq-world canvas').first();
    await stage.waitFor();
    assert.equal(await $('.eq-parts button').count(), count);
    const views = $('.eq-views button');
    assert.equal(await views.count(), 6);
    await shot(slug + '-cut');
    if (slug === 'pump') {
      await btn('盘车 15°').click();
      assert.match(await $('.eq-stage [role=status]').textContent(), /角度约 15°/);
      await btn('盘车 15°').click();
      assert.match(await $('.eq-stage [role=status]').textContent(), /角度约 30°/);
      await shot('pump-jog');
    } else assert.equal(await btn('盘车 15°').count(), 0);
    for (const v of await views.all()) {
      await v.click();
      assert.equal(await v.getAttribute('aria-pressed'), 'true');
      const title = await v.innerText();
      assert.equal(await $('.eq-headline strong').innerText(), title);
      await page.waitForFunction(() => document.querySelectorAll('.eq-pin:not([hidden])').length >= 2);
      const sceneName = await v.getAttribute('data-view');
      if (!offline) await shot(slug + '-view-' + sceneName);
    }
    assert.equal(await btn('剖开').getAttribute('aria-pressed'), 'false');
    await shot(slug + '-whole');
    await click('[data-pane=parts]');
    await click('[data-part="' + part + '"]');
    assert.equal(await $('[data-part="' + part + '"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await btn('剖开').getAttribute('aria-pressed'), 'true');
    assert.equal(await $('.eq-headline strong').textContent(), part);
    await shot(slug + '-focus');
    await views.first().click();
    await btn('尺寸').click();
    assert.equal(await btn('尺寸').getAttribute('aria-pressed'), 'true');
    await btn('标注').click();
    assert.equal(await btn('标注').getAttribute('aria-pressed'), 'true');
    await stage.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('+');
    const pos = await stage.boundingBox();
    await page.mouse.move(pos.x + pos.width * 0.52, pos.y + pos.height * 0.54);
    await page.mouse.down();
    await page.mouse.move(pos.x + pos.width * 0.48, pos.y + pos.height * 0.46, { steps: 4 });
    await page.mouse.up();
    await btn('复位').click();
    await page.waitForTimeout(160);
    for (const fraction of [0.5, 0.42, 0.48, 0.36, 0.6]) {
      await page.mouse.click(pos.x + pos.width * fraction, pos.y + pos.height * 0.5);
      if (await $('.eq-parts [aria-pressed=true]').count()) break;
    }
    assert.equal(await $('.eq-parts [aria-pressed=true]').count(), 1, 'Mesh picking');
    await click('[data-pane=controls]');
    await fit(320, 658);
    await btn('复位').click();
    await shot(slug + '-mobile-3d');
    await fit(1360, 970);
    await click('[data-act=calculate]');
  }
  try {
    if (!offline) {
      for (const lang of ['', 'en/']) {
        await page.goto(previewBase + '/' + lang);
        assert.equal(await $('.primary-nav .primary-link').last().getAttribute('href'), '/' + lang + 'labs/');
        await $('.primary-nav .primary-link').last().click();
        await $('.lab-index').waitFor();
        assert.equal(await $('.plate').count(), 3);
      }
      const search = await (await page.request.get(previewBase + '/search-index.json')).json();
      for (const slug of ['distillation', 'unit-operations', 'heat-exchanger']) {
        assert.equal(search.filter((x) => x.href === '/labs/' + slug + '/').length, 2);
      }
    }
    await page.goto(url(''));
    await shot('index');
    const link = $('.lab-sheet');
    assert.equal(await link.getAttribute('target'), '_blank');
    const sheetUrl = await link.evaluate((a) => a.href);
    assert.equal(new URL(sheetUrl).protocol, offline ? 'file:' : 'http:');
    await page.goto(sheetUrl);
    await $('#question').waitFor();
    const { pump, pipe, filtration } = units;
    const expected = [
      null,
      heat[0],
      pump[0],
      pipe[0],
      filtration[0],
      ...heat.slice(1),
      ...pump.slice(1),
      pipe[1],
      filtration[1],
    ];
    const prompts = await page.evaluate(() => tasks);
    assert.equal(prompts.length, 11);
    for (const link of await page.locator('a[target="_blank"]').all()) {
      const rel = await link.getAttribute('rel');
      assert.match(rel, /\bnoopener\b/);
      assert.match(rel, /\bnoreferrer\b/);
    }
    assert.match(prompts[0].question, /95%/);
    for (const [i, task] of prompts.entries()) {
      assert(!['correct', 'why', 'values', 'base'].some((k) => k in task));
      const q = expected[i];
      if (q)
        for (const key of ['title', 'question', 'instruction', 'metric', 'unit', 'options'])
          assert.deepEqual(task[key], q[key], 'Observation ' + (i + 1) + ' ' + key);
      await $('#list button').nth(i).click();
      const source = await $('#open').evaluate((a) => a.href);
      const path = offline ? task.link : task.link.replace('index.html', '');
      assert.equal(source, base + path);
    }
    await $('#next').click();
    assert.match(await $('#name').textContent(), /01/);
    assert.match(await $('#notice').textContent(), /请选择预测/);
    assert(await page.evaluate(() => document.activeElement === document.querySelector('#options input')));
    await click('#options label');
    await $('#list button').last().click();
    await $('#next').click();
    assert.match(await $('#notice').textContent(), /请填写.*读数/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'before');
    await $('#before').fill('3.562');
    await $('#after').fill('5.86');
    await $('#why').fill('精馏段的裕量较小。');
    assert.equal(await $('#progress').innerText(), '已记录 1 / 11 题');
    await $('#next').click();
    await $('#prev').click();
    assert.equal(await $('#why').inputValue(), '精馏段的裕量较小。');
    for (const w of [320, 390, 768, 1360]) await fit(w, 970);
    await shot('worksheet');
    assert((await page.pdf({ preferCSSPageSize: true, printBackground: true })).length > 10000);
    console.log('Worksheet prompts, question order, experiment links, navigation, progress and printing passed.');
    await page.goto(url(''));
    for (const w of [320, 390, 768, 1024, 1360]) await fit(w, 970);
    await $('.plate').nth(1).click();
    await $('.eq-world canvas').first().waitFor();
    assert(!requests.some((r) => r.includes('pump-geometry.js')), 'Pump loaded with exchanger');
    assert.match(await $('.eq-meters').innerText(), /1095\.99/);
    await click('[data-act=calculate]');
    await $('#lb-hotIn').waitFor();
    assert.match(await stats(), /1005\.6/);
    assert.match(await stats(), /16\.34/);
    await shot('heat');
    await btn('壳程').click();
    assert.match(await text(), /8\.53/);
    await model('heat', 9, '固定管板');
    await click('[data-act=save]');
    await tab(1);
    assert.equal(await $('.lb-plate circle').count(), 145);
    await shot('heat-plate');
    await btn('采用 136 根').click();
    assert.equal(await $('#lb-tubes').inputValue(), '136');
    await tab(3);
    assert.match(await text(), /144/);
    await click('.lb-fields:nth-of-type(2) summary');
    await $('#lb-passes').selectOption('4');
    await input('tubes', 137);
    assert.match(await $('.lb-error').innerText(), /整数倍/);
    assert.equal(await stats(), '');
    await preset(0);
    await input('hotOut', 86);
    assert(await $('.lb-error').isVisible());
    assert(await $('[data-act=save]').isDisabled());
    await preset(1);
    assert(!(await $('#lb-coldFlow').isVisible()));
    await preset(2);
    assert.match(await stats(), /677\.55/);
    await preset(0);
    const heatFile = await download('保存参数 JSON');
    assert.equal(JSON.parse(heatFile).input.tubes, 144);
    const heatCsv = await download('导出数据 CSV');
    assert.match(heatCsv, /管心 x/);
    assert.doesNotMatch(heatCsv, /2 程.*程/);
    await tab(2);
    await print('heat-report');
    for (const w of [320, 375, 768, 850, 1280]) {
      await fit(w);
      for (const n of [0, 1, 2, 3]) {
        await tab(n);
        await fit(w);
      }
    }
    await click('.lb-back');
    await $('.plate').last().click();
    await $('.eq-world canvas').first().waitFor();
    await click('[data-act=calculate]');
    await $('#lb-speed').waitFor();
    await fit(1360, 970);
    await shot('pump');
    assert.match(await stats(), /5\.02/);
    await model('pump', 13, '机械密封');
    await preset(1);
    assert.match(await stats(), /4\.52/);
    await click('[data-act=save]');
    const paramFile = await download('保存参数 JSON');
    assert.equal(JSON.parse(paramFile).input.valve, 50);
    await preset(2);
    assert.match(await stats(), /3\.09/);
    await tab(2);
    assert.match(await text(), /记录 1/);
    await shot('pump-compare');
    await page.reload();
    await tab(2);
    await btn('恢复 1').click();
    assert.equal(await $('#lb-valve').inputValue(), '50');
    await click('[data-act=reset]');
    await upload(heatFile);
    assert.match(await $('.lb-notice').innerText(), /未载入/);
    assert.equal(await $('#lb-valve').inputValue(), '100');
    await input('speed', 1300);
    await upload(paramFile);
    assert.equal(await $('#lb-valve').inputValue(), '50');
    await input('staticHead', 75);
    assert.match(await $('.lb-error').innerText(), /关死/);
    await preset(0);
    await btn('效率').first().click();
    assert.match(await text(), /峰值/);
    await btn('轴功率').click();
    assert.match(await text(), /耗能/);
    await $('.lb-fields summary').last().click();
    await input('data', '<b>invalid</b>');
    assert(await $('.lb-error').isVisible());
    await btn('填入示例').click();
    assert.match(await stats(), /73\.13/);
    await btn('扬程').click();
    assert.match(await download('导出数据 CSV'), /管路扬程/);
    await print('pump-report');
    for (const [id, title, token] of [
      ['pipe', '管路阻力', /17\.59/],
      ['filtration', '恒压过滤', /235\.15/],
    ]) {
      await btn(title).click();
      assert.match(await stats(), token);
      await click('[data-act=inspect]');
      await $('.eq-world > svg').waitFor();
      await shot(id + '-art');
      await click('[data-act=calculate]');
      if (id === 'filtration') {
        await preset(3);
        await btn('线性化').click();
        assert.match(await text(), /R² = 1/);
      }
      await shot(id);
      await print(id + '-report');
      for (const w of [320, 390, 768, 860, 1360])
        for (const n of [0, 1, 2]) {
          await tab(n);
          await fit(w);
        }
    }
    await btn('离心泵').click();
    await page
      .locator(offline ? '#theme' : '[data-theme-toggle]')
      .first()
      .click();
    await page.waitForTimeout(300);
    await shot('pump-light');
    assert.notEqual(await $('html').getAttribute('data-theme'), 'dark');
    await page.evaluate(() =>
      Object.defineProperty(window, 'WebGLRenderingContext', { configurable: true, value: undefined }),
    );
    await click('[data-act=inspect]');
    await page.waitForFunction(() => document.querySelector('.eq-unavailable')?.textContent.includes('WebGL'));
    assert.equal(await $('.eq-world canvas').count(), 0);
    await $('.eq-world .eq-plot').waitFor();
    await click('[data-act=practice]');
    await click('[data-choice="1"]');
    await click('.eq-test button');
    assert.equal(await $('.eq-answer').getAttribute('data-correct'), 'true');
    await click('.eq-question-head button:not(.eq-to-model)');
    await click('[data-act=calculate]');
    await preset(1);
    assert.match(await stats(), /4\.52/);
    await page.goto(url('') + '');
    await $('.plate').first().click();
    await $('#stage canvas').waitFor();
    await shot('tower');
    await click('#predictLoad');
    await $('#loadTrial').waitFor();
    await click('[data-prediction="0"]');
    await click('[data-load="1"]');
    assert.equal(await $('#trialFeedback').getAttribute('data-correct'), null);
    await click('[data-load="2"]');
    assert.equal(await $('#trialFeedback').getAttribute('data-correct'), 'true');
    assert.deepEqual(await $('#trialGraph b').allTextContents(), ['3.5620', '5.8600']);
    await shot('tower-prediction');
    for (const w of [320, 390, 820, 1024, 1280, 1360]) await fit(w, w === 1360 ? 970 : 760);
    await click('#trialDone');
    assert(!(await $('#loadTrial').isVisible()));
    await click('#openBench');
    await click('#bnav [data-act=nav7]');
    assert.match(await $('#output').innerText(), /三档负荷均通过/);
    await shot('tower-load');
    await click('[data-act=back]');
    assert.equal(
      new URL(
        await $('#siteLinks .primary-link')
          .last()
          .evaluate((a) => a.href),
      ).href,
      url(''),
    );
    assert.deepEqual(issues, []);
    console.log(
      (offline ? 'Offline' : 'Site') +
        ' labs passed: navigation, 3D picking, load cases, input checks, JSON/CSV/PDF, light and dark, 320–1360px.',
    );
  } finally {
    await browser.close();
  }
};
if (offline) await run();
else await withPreview(run);
