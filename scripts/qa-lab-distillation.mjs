// Run with node scripts/qa-lab-distillation.mjs against the portable source.
// No server, network connection or external benchmark service is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright';

const file = new URL('../public/labs/distillation/index.html', import.meta.url);
const html = await readFile(file, 'utf8');
const fragment = (start, end) => {
  const left = html.indexOf(start);
  const right = html.indexOf(end, left);
  assert(left >= 0 && right > left, 'Missing workbook component ' + start);
  return html.slice(left, right);
};
// Execute the exact solver and validation routine delivered inside index.html.
const { engine, defaults, check } = runInNewContext(
  [
    fragment('const engine=(()=>{', 'const $=id=>document.getElementById(id),bench='),
    fragment('const defs={', 'const sourceTables='),
    fragment('function defaults(){', 'function modified(){'),
    fragment('function check(o){', 'const basis=()=>'),
    '({ engine, defaults, check })',
  ].join('\n'),
);
function close(actual, expected, tolerance = 1e-7) {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, actual + ' ≠ ' + expected);
}
function design(overrides = {}) {
  const inputs = { ...defaults(), ...overrides };
  check(inputs);
  return engine.run(inputs);
}
const initial = design();
const [feed, product, waste] = initial.streams;
close(product.m, (19000 * 1000) / 7920);
close(feed.m, (product.m * (0.96 - 0.005)) / (0.375 - 0.005));
close(feed.m, product.m + waste.m);
close(feed.b, product.b + waste.b);
close(initial.F * initial.xf, initial.D * initial.xd + initial.W * initial.xw);
const { qc, qr, hf, hd, hw } = initial.heat;
close((qr - qc) * 3600, initial.D * hd + initial.W * hw - initial.F * hf);
assert.deepEqual([initial.N, initial.nr, initial.ns], [17, 11, 18]);
for (const [basis, rate] of Object.entries({
  feed: feed.m / 1000,
  annual: feed.m * 7.92,
  product: product.m / 1000,
  benz: product.b / 1000,
})) {
  const converted = design({ basis, rate });
  close(converted.F, initial.F);
  close(converted.dp, initial.dp);
}
close(design({ comp: 'mole', wf: 100 * initial.xf, wd: 100 * initial.xd, ww: 100 * initial.xw }).dp, initial.dp);

const baseline = engine.ratingSet(initial);
assert.deepEqual(
  Array.from(baseline, (t) => t.percent),
  [100, 98, 95],
);
for (const [index, t] of baseline.entries()) {
  assert(t.passed, 'Expected two sections to pass at ' + t.percent);
  close(t.dp, [15.81502829, 15.53319521, 15.11824023][index], 1e-6);
  close(t.R, initial.R);
  close(t.annual, (19000 * t.percent) / 100);
  close(t.F, t.D + t.W);
  close(t.mean, initial.top + t.dp / 2, 1e-6);
  close(t.dp, t.sections.reduce((sum, h) => sum + h.installed * h.a.dp, 0) / 1000);
  for (const [j, h] of t.sections.entries()) {
    assert.equal(h.p.n, 116);
    assert.equal(h.cadPitch, 83);
    assert.equal(h.coords.length, 116);
    assert.equal(h.installed, [11, 18][j]);
    const vapor = (1 + t.R) * t.D + j * (t.q - 1) * t.F;
    const liquid = t.R * t.D + j * t.q * t.F;
    close(h.V, vapor);
    close(h.L, liquid);
    close(h.v, (vapor * 8.314462618 * (h.t + 273.15)) / t.mean / 3600);
    const speed = (4 * h.v) / (116 * Math.PI * 0.039 ** 2);
    close(h.kineticMargin, speed * Math.sqrt(h.rv) - 5);
    close(h.a.dp, (h.a.hc + 0.5 * h.a.hl) * h.rl * 9.81);
    close(h.pressureMargin, 700 - h.a.dp);
    close(h.floodMargin, 1000 * (0.6 * (0.45 + 0.04) - h.a.Hd));
    close(h.mistMargin, 80 - 100 * h.a.psi);
  }
}
assert.notEqual(baseline[0].sections[1].rv, baseline[2].sections[1].rv);
assert.equal(initial.z.rate, 19000 / 7920);
const fixed = engine.ratingSet(design({ pm: 'fixed' }));
for (const t of fixed) {
  close(t.mean, 105.325);
  close(t.sections[0].v, (fixed[0].sections[0].v * t.percent) / 100);
}
const shifted = engine.ratingSet(design({ mult: 1.69 }))[2];
assert.equal(shifted.sections[1].installed, 18);
assert.equal(shifted.sections[1].required, 20);
assert(!shifted.passed && shifted.sections[1].risks.includes('所需板数超过装设数'));
close(shifted.dp, (11 * shifted.sections[0].a.dp + 18 * shifted.sections[1].a.dp) / 1000);
const low = engine.ratingSet(design({ rate: 11000 }));
assert(!low[0].sections[0].risks.includes('漏液风险'));
assert(low[2].sections[0].risks.includes('漏液风险'));
assert(engine.ratingSet(design({ rate: 25500 }))[0].sections[1].risks.includes('压降偏高'));
assert(
  engine
    .ratingSet(design({ d: 1000, n: 144 }))
    .every((t) => t.sections.every((h) => h.p.n === 126 && h.risks.includes('实排孔数不足'))),
);
assert(engine.ratingSet(design({ wf: 95.5, method: 'manual', q: 0 })).every((t) => !t.passed && t.error));
assert.equal(design({ co: 20 }).heat.ac, null);
assert.throws(() => design({ n: 117 }), /偶数/);
assert.throws(() => design({ rate: NaN }), /流量输入/);
assert.throws(() => design({ wf: 96 }), /组成/);
assert.throws(() => design({ control: 'direct', reflux: 1 }), /Rmin/);
assert.throws(() => design({ tf: 125 }), /泡点/);
console.log('Distillation balances, three load points, fixed tray counts, hydraulic margins and limits passed.');

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const errors = [];
try {
  for (const gpu of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 820 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 160));
    });
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) errors.push('Offline network request ' + req.url());
    });
    if (!gpu)
      await page.addInitScript(() => {
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type.includes('webgl') ? null : context.call(this, type, ...args);
        };
      });
    page.setDefaultTimeout(15000);
    await page.goto(file.href);
    assert.equal(
      await page.getAttribute('#siteLinks .primary-link:last-child', 'href'),
      'https://fluxian-lab.github.io/labs/',
    );
    const click = (selector) => page.locator(selector).first().click();
    const output = () => page.innerText('#output');
    if (gpu) {
      await page.waitForSelector('#stage canvas');
      assert.equal(await page.locator('#nav button').count(), 6);
      const model = () => page.evaluate(() => window.readCurrentModel());
      const trial = page.locator('#loadTrial');
      const step = (i) => click('[data-load="' + i + '"]');
      const zone = (i) => click('[data-zone="' + i + '"]');
      const original = await model();
      await click('#predictLoad');
      assert(await trial.isVisible());
      assert(!(await page.locator('#bench').isVisible()));
      assert(await page.locator('#trialStart').isVisible());
      assert(!(await page.locator('#trialGraph').isVisible()));
      await page.keyboard.press('Enter');
      assert.match(await page.innerText('#trialPick'), /精馏段/);
      await click('#trialRetry');
      await click('[data-prediction="1"]');
      for (const i of [0, 1, 2]) {
        await step(i);
        assert.equal(await page.locator('#trialFeedback').getAttribute('data-correct'), i === 2 ? 'false' : null);
        for (const j of [0, 1]) {
          await zone(j);
          const h = baseline[i].sections[j];
          const view = await model();
          for (const [actual, target] of [
            [view.a.dp, h.a.dp],
            [view.a.F, h.a.F],
            [view.p.rv, h.rv],
            [view.p.l, h.l],
            [view.p.v, h.v],
          ]) {
            close(actual, target);
          }
          assert.equal(view.p.plates, 29);
          assert.equal(view.p.feed, 12);
          assert.equal(await page.locator('#trialGraph b').nth(j).textContent(), h.kineticMargin.toFixed(4));
        }
      }
      await step(1);
      assert.equal(await page.locator('#trialFeedback').getAttribute('data-correct'), null);
      await step(2);
      await click('#trialAgain');
      await click('[data-prediction="0"]');
      await step(2);
      assert.equal(await page.locator('#trialFeedback').getAttribute('data-correct'), 'true');
      await click('#trialDone');
      assert.deepEqual((await model()).p, original.p);
      await click('#presets button:nth-child(3)');
      const adjusted = (await model()).p;
      await click('#predictLoad');
      await click('#nav button:nth-child(1)');
      await click('[data-prediction="2"]');
      await step(1);
      assert.equal(await page.locator('#nav button').first().getAttribute('aria-current'), 'page');
      await page.keyboard.press('Escape');
      assert(!(await trial.isVisible()));
      assert.deepEqual((await model()).p, adjusted);
      await click('#predictLoad');
      await click('#nav button:nth-child(2)');
      assert(!(await trial.isVisible()));
      assert.equal(await page.locator('#nav button').nth(1).getAttribute('aria-current'), 'page');
      await click('#predictLoad');
      await click('#trialExit');
      assert.equal(await page.locator('#nav button').nth(1).getAttribute('aria-current'), 'page');
      await click('#nav button:first-child');
      console.log(
        'In-scene tower lesson passed: six card/model states, changed selection, wrong, retry, correct, Escape, view switching, restore.',
      );
      await click('#info');
      await click('#lessonLink');
    } else {
      await click('#warn button');
      await click('#bnav [data-act=nav7]');
    }
    assert.equal(await page.locator('#bnav button').count(), 8);
    assert.match(await output(), /三档负荷复核/);
    assert.match(await output(), /557\.5/);
    await click('[data-answer="1"]');
    assert.equal(await page.getAttribute('#quizFeedback', 'data-correct'), 'false');
    await page.focus('[data-answer="0"]');
    await page.keyboard.press('Enter');
    assert.equal(await page.getAttribute('#quizFeedback', 'data-correct'), 'true');
    await click('[data-act=sec0]');
    assert.match(await output(), /462\.06/);
    assert.match(await page.innerText('#quizFeedback'), /3\.5620/);
    await click('[data-act=sec1]');
    assert.match(await output(), /557\.53/);
    if (gpu) {
      await click('#output [data-act=nav4]');
      await click('[data-act=apply]');
      assert(!(await page.locator('#bench').isVisible()));
      close(await page.evaluate(() => window.readCurrentModel().a.dp), initial.sections[1].a.dp);
      await page.close();
      continue;
    }
    async function getDownload(selector) {
      const [download] = await Promise.all([page.waitForEvent('download'), click(selector)]);
      assert.equal(await download.failure(), null);
      return readFile(await download.path(), 'utf8');
    }
    const csv = await getDownload('[data-act=loadCsv]');
    for (const token of [
      '100%',
      '98%',
      '95%',
      '精馏段',
      '提馏段',
      '压降裕量',
      '板均压降',
      String(baseline[2].sections[1].a.dp),
    ])
      assert(csv.includes(token), 'Missing report field ' + token);
    assert(!/NaN|undefined|Infinity/.test(csv));
    const archived = await getDownload('#bside [data-act=save]');
    const load = async (text) => {
      await page.evaluate(() => (document.getElementById('status').textContent = ''));
      await page.setInputFiles('#configFile', {
        name: 'case.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      });
      await page.waitForFunction(() => document.getElementById('status').textContent.length);
    };
    await page.fill('#z_rate', '11000');
    assert.match(await output(), /漏液风险/);
    await load(JSON.stringify({ ...JSON.parse(archived), inputs: { ...JSON.parse(archived).inputs, n: 111 } }));
    assert.match(await page.innerText('#status'), /已保留/);
    assert.equal(await page.inputValue('#z_rate'), '11000');
    await page.fill('#z_rate', '');
    assert(await page.isDisabled('.btop [data-act=csv]'));
    assert.equal(await page.locator('[data-act=loadCsv]').count(), 0);
    await load(archived);
    assert.equal(await page.inputValue('#z_rate'), '19000');
    assert.match(await output(), /三档负荷均通过/);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [768, 1024],
      [820, 820],
      [1024, 768],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      const overflow = await page
        .locator('#bench,.btop,#paper,#output,.loadCards,.lessonBox,.loadTable')
        .evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth + 2).map((n) => n.id || n.className));
      assert.deepEqual(overflow, [], width + 'px overflow ' + overflow);
      if (height > 440) assert(await page.locator('#bnav').evaluate((n) => n.scrollWidth <= n.clientWidth + 2));
      if (width < 780) {
        await click('#mobileParam');
        assert(await page.locator('#bside').isVisible());
        await click('#mobileParam');
      }
    }
    await page.evaluate(
      () =>
        (window.print = () => {
          window.printReady = true;
        }),
    );
    await click('[data-act=loadPrint]');
    await page.waitForFunction(() => window.printReady);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('.loadSheet').count(), 4);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 4);
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('Portable workbook, WebGL fallback, keyboard quiz, JSON round trip, CSV and four-page PDF passed.');
} finally {
  await browser.close();
}
