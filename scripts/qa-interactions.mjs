// Additional release smoke tests. Run after npm run build: node scripts/qa-interactions.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { previewBase, withPreview } from './lib/contracts.mjs';

await withPreview(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    for (const [width, height, prefix] of [
      [320, 675, ''],
      [768, 950, '/en'],
      [1366, 870, ''],
    ]) {
      const touch = width < 900;
      const page = await browser.newPage({
        viewport: { width, height },
        baseURL: previewBase,
        hasTouch: touch,
        isMobile: touch,
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(12000);
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async () => {
              throw new Error('denied');
            },
          },
        });
      });
      const go = async (path) => {
        const result = await page.goto(prefix + path);
        assert.ok(result.ok(), path);
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          path + ' overflow',
        );
      };
      const press = async (target) => {
        const control = page.locator(target).first();
        return touch ? control.tap() : control.click();
      };
      const focused = (selector) => page.waitForFunction((s) => document.activeElement.matches(s), selector);
      await go('/');
      const opener = '.sidebar-contact [data-contact-dialog="contact-email"]';
      await press(opener);
      await press('#contact-email [data-copy-control]');
      const fallback = page.locator('#contact-email input.manual-copy');
      await fallback.waitFor();
      assert.ok(await fallback.evaluate((el) => el.selectionEnd === el.value.length && !el.selectionStart));
      await page.keyboard.press('Escape');
      await focused(opener);
      await fallback.waitFor({ state: 'detached' });
      await page.keyboard.press('Control+k');
      const search = page.locator('#fluxian-command input');
      await search.fill('ＣｈｅｍＥｘａｍ');
      await page.locator('#fluxian-command .command-item[href$="/chemexam"]').first().waitFor();
      await press('[data-command-clear]');
      assert.equal(await search.inputValue(), '');
      await page.keyboard.press('Escape');
      await press('.section-links [href="#experience"]');
      await page.waitForSelector('.section-links [href="#experience"][aria-current]');
      console.log(width, 'contact, palette, home');
      await go('/projects');
      await press('[data-project-group="research"]');
      const query = page.locator('[data-project-query]');
      await query.fill('Ｇａｕｓｓｉａｎ');
      assert.equal(await page.locator('[data-project]:visible').count(), 1);
      await query.fill('nothing-__-here');
      await page.locator('[data-project-empty]').waitFor();
      await press('[data-project-reset]');
      assert.equal(await page.locator('[data-project]:visible').count(), await page.locator('[data-project]').count());
      await query.fill('chemexam');
      await query.press('Enter');
      await focused('[data-project="chemexam"]');
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === prefix + '/chemexam');
      await page.locator('.case-toc [aria-current]').waitFor();
      await press('.case-toc [href="#implementation"]');
      await page.waitForSelector('.case-toc [href="#implementation"][aria-current]');
      await page.waitForFunction(
        () =>
          document.querySelector('#implementation').getBoundingClientRect().top >=
          document.querySelector('.case-toc').getBoundingClientRect().bottom - 1,
      );
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const up = page.locator('[data-back-top]');
      await up.waitFor();
      const before = await page.evaluate(() => scrollY);
      await press('[data-back-top]');
      await page.locator('[data-back-top][data-return]').waitFor();
      assert.equal(await page.evaluate(() => scrollY), 0);
      await press('[data-back-top]');
      assert.ok(Math.abs((await page.evaluate(() => scrollY)) - before) < 2);
      console.log(width, 'filter, case, return');
      await go('/profile');
      await press('.section-nav [href="#education"]');
      await page.locator('.section-nav [href="#education"][aria-current]').waitFor();
      if (touch) assert.ok(await page.locator('.section-nav').evaluate((n) => n.getBoundingClientRect().top < 110));
      await page.locator('.section-nav a').first().focus();
      await page.keyboard.press('End');
      await focused('.section-nav a:last-child');
      await go('/resources/');
      await press('[data-study-favorite]');
      await press('[data-only-saved]');
      assert.equal(await page.locator('[data-study-file]:visible').count(), 1);
      await press('[data-only-saved]');
      await page.locator('[data-study-format]').selectOption('practice');
      await page.locator('a[data-course-link]').first().waitFor();
      assert.equal(await page.locator('[data-study-file]:visible').count(), 0);
      await page.locator('[data-study-query]').fill('no-__-match');
      await press('[data-empty-reset]');
      assert.ok(await page.locator('[data-study-file]:visible').count());
      await page.locator('[data-study-format]').selectOption('practice');
      await press('.language-link');
      await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === (prefix ? '' : '/en') + '/resources');
      assert.equal(await page.locator('[data-study-format]').inputValue(), 'practice');
      await go('/topics/');
      await press('.topic-catalog li a');
      await page.locator('.topic-group a').first().waitFor();
      await go('/materials');
      const card = page.locator('a.cert-card').first();
      const src = await card.getAttribute('href');
      await press('a.cert-card');
      assert.equal(await page.locator('#lb-img').getAttribute('src'), src);
      await press('#lb-zoom');
      assert.equal(await page.locator('#lb-zoom').getAttribute('aria-pressed'), 'true');
      await press('#lb-next');
      assert.equal(await page.locator('#lb-zoom').getAttribute('aria-pressed'), 'false');
      await page.keyboard.press('Escape');
      await focused('a.cert-card');
      console.log(width, 'profile, resources, topics, gallery');
      if (!prefix) {
        await go('/silicon-ashes/courses/ai-research-efficiency/01-ai-history/');
        assert.equal(
          await page.locator('.language-link').getAttribute('href'),
          '/en/silicon-ashes/courses/ai-research-efficiency/',
        );
        await page.locator('.course-prose [data-reading-tools]').waitFor();
        if (!touch) assert.ok((await page.locator('.course-prose').boundingBox()).width > 500);
        await press('[data-reading-outline] summary');
        await press('[data-reading-outline] a:nth-child(2)');
        await page.waitForFunction(() => !document.querySelector('[data-reading-outline]').open);
        await page.waitForFunction(() => {
          const heading = document.getElementById(decodeURIComponent(location.hash.slice(1)));
          return (
            heading &&
            heading.getBoundingClientRect().top >=
              document.querySelector('[data-reading-tools]').getBoundingClientRect().bottom - 2
          );
        });
        console.log(width, 'course');
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('Interaction checks passed');
  } finally {
    await browser.close();
  }
});
