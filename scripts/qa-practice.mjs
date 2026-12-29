import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { withPreview, previewBase } from './lib/contracts.mjs';

await withPreview(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: previewBase, viewport: { width: 1200, height: 860 } });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const ready = () => page.locator('.fx-modes').waitFor();
    const quiz = (id) => page.locator('[data-q="' + id + '"]');
    const button = (box, name) => box.getByRole('button', { name, exact: true }).click();
    const result = (box, outcome) =>
      box
        .locator('[data-outcome="' + outcome + '"]')
        .first()
        .waitFor();
    const submit = async (box, answer, outcome) => {
      await box.locator('input[type="text"]').fill(answer);
      await button(box, '核对');
      await result(box, outcome);
    };
    const mode = (value) => page.locator('.fx-modes [data-mode="' + value + '"]').click();
    const fits = async () => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, page.url() + ' overflowed by ' + overflow + 'px');
    };

    await page.goto('/resources/');
    await page.locator('a[data-course-link="drying"]').click();
    await ready();
    assert.equal(new URL(page.url()).pathname, '/resources/practice/drying/');
    await page.locator('a.fx-original[href$=".pdf"]').waitFor();
    await fits();

    // Reload a draft, then check that help is distinguished from independent recall.
    const basis = quiz('dry-basis');
    const field = basis.locator('input[type="text"]');
    await field.fill('0.25');
    await page.reload();
    await ready();
    assert.equal(await field.inputValue(), '0.25');
    await button(basis, '提示');
    await button(basis, '核对');
    await result(basis, 'assisted');

    // Only that one exercise should be due tomorrow. Hide the lecture during the test.
    await page.clock.setFixedTime(new Date(Date.now() + 86_400_000));
    await page.reload();
    await ready();
    await mode('due');
    const session = page.locator('.fx-session');
    await session.locator('[data-start]').click();
    await session.locator('[data-variant]').first().waitFor();
    assert.equal(await page.locator('.fx-reading').isVisible(), false);
    await submit(session, '0.333', 'correct');
    await button(session, '完成本轮');
    await mode('read');

    const evaporation = quiz('evaporation');
    await submit(evaporation, '630', 'miss');
    await button(evaporation, '重做');
    await button(evaporation, '看答案');
    await result(evaporation, 'reveal');

    const recall = quiz('balance-logic');
    await page.locator('details.fx-extra').filter({ has: recall }).locator('summary').click();
    await button(recall, '已在纸上作答');
    const points = recall.locator('input[type="checkbox"]');
    assert.ok((await points.count()) > 1);
    for (const point of await points.all()) await point.check();
    await button(recall, '完成自评');
    await result(recall, 'self');

    const dew = quiz('dew-point');
    for (const i of [3, 0, 2]) await dew.locator('.fx-options input').nth(i).check();
    await button(dew, '核对');
    await result(dew, 'correct');

    const order = quiz('balance-order');
    await page.locator('details.fx-extra').filter({ has: order }).locator('summary').click();
    for (const i of [2, 0, 3, 1]) await order.locator('button.fx-step').nth(i).click();
    await button(order, '核对');
    await result(order, 'correct');

    // Switch subjects in the same browser and test the narrowest supported layout.
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto('/resources/practice/english/');
    await ready();
    await fits();
    const head = quiz('write-head');
    await submit(head, 'read', 'miss');
    await button(head, '重做');
    await submit(head, 'read/write head', 'assisted');
    await submit(quiz('byte-symbol'), 'Tb', 'miss');
    await fits();
    await mode('exam');
    await session.locator('[data-start]').click();
    await session.locator('[data-variant]').first().waitFor();
    await fits();
    assert.deepEqual(errors, []);
    console.log('Practice browser checks passed');
  } finally {
    await browser.close();
  }
});
