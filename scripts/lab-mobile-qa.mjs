// Run after npm run build with node scripts/lab-mobile-qa.mjs.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { checkLabRegression } from './lib/lab-regression.mjs';
import { previewBase, withPreview } from './lib/contracts.mjs';

await withPreview(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    const failures = [];
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') failures.push(message.text().slice(0, 200));
    });
    // Exercise the in-page fallback even on engines with native fullscreen.
    await page.addInitScript(() => {
      Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined });
    });
    await page.goto(previewBase + '/labs/distillation/');
    const tap = (selector) => page.locator(selector).tap({ timeout: 15000 });
    const visible = (selector) => page.locator(selector).isVisible();
    const checkWidth = async (selectors) => {
      const overflow = await page
        .locator(selectors)
        .evaluateAll((nodes) =>
          nodes.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map((el) => el.id || el.tagName),
        );
      assert.deepEqual(overflow, [], 'Horizontal overflow at ' + page.viewportSize().width + 'px: ' + overflow);
    };
    const model = 'body, .sa-nav, body>header, #nav, .tools, #lenses, #quick, #metrics, #tabs, #panel';
    await page.waitForSelector('#stage canvas');
    const theme = page.locator('[data-theme-toggle]');
    for (const name of ['light', 'dark']) {
      await theme.tap();
      assert.equal(await theme.getAttribute('data-theme-state'), name);
      assert.equal(await theme.getAttribute('aria-pressed'), String(name === 'dark'));
    }
    await tap('#siteMenu');
    assert(await visible('#siteLinks'));
    await tap('#siteMenu');
    await tap('#layerMenu');
    await tap('#switches [data-key=labels]');
    assert.equal(await page.locator('#switches [data-key=labels]').getAttribute('aria-pressed'), 'false');
    await tap('#layerMenu');
    await tap('#full');
    assert(await visible('#stage.expanded'));
    await tap('#full');
    assert(!(await visible('#stage.expanded')));
    assert.equal(await page.locator('#nav button').count(), 6);
    for (let i = 1; i <= 6; ++i) {
      await tap('#nav button:nth-child(' + i + ')');
      assert(await visible('#nav button.active:nth-child(' + i + ')'));
      await checkWidth(model);
    }
    await tap('#toParams');
    for (let i = 1; i <= 5; ++i) {
      await tap('#tabs button:nth-child(' + i + ')');
      await checkWidth(model);
    }
    await tap('#toModel');
    await tap('#predictLoad');
    await tap('[data-prediction="0"]');
    await tap('[data-load="2"]');
    assert.equal(await page.locator('#trialFeedback').getAttribute('data-correct'), 'true');
    await checkWidth('#loadTrial, #trialMeasure, #trialGraph');
    await tap('#trialDone');
    assert(!(await visible('#loadTrial')));
    await tap('#openBench');
    assert.equal(await page.locator('#bnav button').count(), 8);
    for (let i = 1; i <= 8; ++i) {
      await tap('#bnav button:nth-child(' + i + ')');
      assert(await visible('#paper'));
      await checkWidth('#bench, .btop, #paper, #output');
      await tap('#mobileParam');
      assert(await visible('#bside'));
      assert(!(await visible('#paper')));
      await checkWidth('#bside, #inputs, #inputs .field');
      await tap('#mobileParam');
      assert(await visible('#paper'));
    }
    await tap('[data-act=back]');
    for (const [width, height] of [
      [390, 844],
      [568, 320],
      [768, 1024],
      [844, 390],
      [932, 430],
      [1024, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await checkWidth(model);
      const stage = await page.locator('#stage').boundingBox();
      const panel = await page.locator('#modelPanel').boundingBox();
      if (width >= 700 && height < 500) {
        assert(stage.x + stage.width <= panel.x && Math.abs(stage.y - panel.y) < 2);
        assert(stage.height >= 250);
      } else if (width < 860) {
        assert(panel.y > stage.y + stage.height);
      }
    }
    assert.deepEqual(failures, []);
    await page.close();
    await checkLabRegression(browser, previewBase);
    console.log('Lab mobile controls, model views, calculation panes and rotation passed.');
  } finally {
    await browser.close();
  }
});
