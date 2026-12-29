import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = process.cwd();
const host = '127.0.0.1';
const port = Number(process.env.VISUAL_QA_PORT || 4339);
const base = `http://${host}:${port}`;
const screenshotDir = path.join(root, 'local-only', 'qa-screenshots');
const failures = [];
const checks = [];

fs.mkdirSync(screenshotDir, { recursive: true });

function startPreview() {
  return spawn(`npm run preview -- --host ${host} --port ${port}`, [], {
    cwd: root,
    stdio: 'ignore',
    shell: true,
    windowsHide: true,
  });
}

function stopPreview(child) {
  if (child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  } else {
    child.kill('SIGTERM');
  }
}

async function waitForPreview(child) {
  let lastError = '';
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) throw new Error(`Preview exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(base);
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (error) {
      lastError = error.message;
    }
    await wait(250);
  }
  throw new Error(`Preview server did not become ready: ${lastError}`);
}

async function waitForSettledPage(page) {
  await page.waitForLoadState('load');
  await page
    .locator('#skeleton')
    .waitFor({ state: 'detached', timeout: 2000 })
    .catch(() => {});
  await page.waitForTimeout(150);
}

function fail(message) {
  failures.push(message);
}

async function checkLightweightPhase(browser) {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const phasePage = await browser.newPage({ viewport, serviceWorkers: 'block' });
    try {
      await phasePage.emulateMedia({ reducedMotion: 'no-preference' });
      await phasePage.goto(base + '/', { waitUntil: 'load' });
      await waitForSettledPage(phasePage);
      await phasePage.evaluate(() => window.dispatchEvent(new CustomEvent('fluxian:theme', { detail: 'dark' })));
      for (const target of ['light', 'dark']) {
        // Install the probe before the click, then capture in the page's own animation loop.
        // Cross-process locator polling can miss the entire sub-second effect on loaded CI.
        const sample = await phasePage.evaluate(async () => {
          const toggle = document.querySelector('[data-theme-toggle]');
          if (!toggle) return { error: 'no toggle' };
          const initial = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
          toggle.click();
          const state = window.__fluxianPhaseField;
          const canvas = document.querySelector('.phase-shift-layer canvas');
          if (!state || !canvas) return { error: 'phase did not start' };
          const firstLift = document.documentElement.style.getPropertyValue('--glacier-lift');
          const duration = state.duration, mode = canvas.parentElement.dataset.phaseMode;
          const { width, height } = canvas;
          const rect = canvas.getBoundingClientRect();
          const fullViewport = Math.abs(rect.width - innerWidth) <= 1 && Math.abs(rect.height - innerHeight) <= 1;
          const context = canvas.getContext('2d');
          if (!context) return { error: 'no canvas context' };
          const counts = [0, 0, 0, 0];
          let sampled = 0, firstBg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
          const end = performance.now() + duration + 120;
          while (performance.now() < end && window.__fluxianPhaseField) {
            await new Promise(resolve => requestAnimationFrame(resolve));
            const live = window.__fluxianPhaseField;
            if (!live || live.energy < 0.35) continue;
            const pixels = context.getImageData(0, 0, width, height).data;
            for (let y = 0; y < height; y += 2) {
              for (let x = 0; x < width; x += 2) {
                if (pixels[(y * width + x) * 4 + 3] > 38)
                  counts[(y >= height / 2 ? 2 : 0) + (x >= width / 2 ? 1 : 0)]++;
              }
            }
            sampled++;
            if (counts.every(n => n >= 8) || sampled >= 3) break;
          }
          return { counts, pixels: width * height, duration, fullViewport, mode, sampled, firstLift, firstBg, initial };
        });
        if (!sample || sample.error || sample.mode !== 'canvas' || !sample.fullViewport || sample.pixels > 910000 ||
            sample.duration !== (viewport.width <= 720 ? 550 : 700) ||
            (target === 'light' && (sample.counts.some(count => count < 8) || sample.firstLift !== '0%')) ||
            sample.counts.reduce((total, count) => total + count, 0) < 32) {
          fail('Lightweight phase visual coverage ' + viewport.width + ' ' + target + ': ' + JSON.stringify(sample));
        }
        checks.push({ phase: target, viewport: viewport.width, sample });
        await phasePage.screenshot({ path: path.join(screenshotDir, 'phase-' + target + '-' + viewport.width + '.png'), fullPage: false });
        await phasePage.waitForFunction(() => !document.documentElement.dataset.phaseActive);
        const final = await phasePage.evaluate(() => ({
          lift: document.documentElement.style.getPropertyValue('--glacier-lift'),
          bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
        }));
        if (final.lift || final.bg !== (target === 'light' ? '#e1edf6' : '#080a0b')) fail('Phase palette did not settle: ' + JSON.stringify(final));
      }
    } finally {
      await phasePage.close();
    }
  }
}

async function checkDarkRoute(page, route, options = {}) {
  await page.setViewportSize({ width: options.width || 1440, height: options.height || 1000 });
  await page.goto(`${base}${route}`, { waitUntil: 'load' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await waitForSettledPage(page);
  const check = await page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    const h1 = document.querySelector('h1');
    const cards = [...document.querySelectorAll('.card, .material-card, .blog-card, .legend-item')];
    const lightCards = cards
      .map((card) => getComputedStyle(card).backgroundColor)
      .filter((color) => color === 'rgb(255, 255, 255)');
    const bodyText = document.body.innerText;
    return {
      route: location.pathname,
      theme: document.documentElement.getAttribute('data-theme'),
      h1: h1?.textContent?.trim() || '',
      paper: rootStyle.getPropertyValue('--paper').trim(),
      cardCount: cards.length,
      lightCardCount: lightCards.length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      skeletonVisible: !!document.querySelector('#skeleton'),
      forbiddenText: /\b(?:lorem ipsum|todo|debug|placeholder|undefined|null|NaN)\b/i.test(bodyText),
    };
  });
  if (check.theme !== 'dark') fail(`${route} did not keep dark theme`);
  if (!check.h1) fail(`${route} rendered without H1`);
  if (check.paper === '#ffffff') fail(`${route} kept a light paper token in dark mode`);
  if (check.lightCardCount) fail(`${route} has ${check.lightCardCount} light cards in dark mode`);
  if (check.overflow) fail(`${route} has horizontal overflow`);
  if (check.skeletonVisible) fail(`${route} skeleton remained visible`);
  if (check.forbiddenText) fail(`${route} includes forbidden placeholder/debug text`);
  checks.push(check);
}

async function checkBrandHomeBounds(page) {
  for (const [retired, home] of [['/observatory/', '/'], ['/en/observatory/', '/en/']]) {
    await page.goto(base + retired, { waitUntil: 'load' });
    await page.waitForURL(base + home);
    if (await page.locator('a[href$="/observatory/"]').count()) fail(home + ': retired observatory is linked');
  }
  for (const route of ['/', '/en/']) {
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + route, { waitUntil: 'load' });
      await waitForSettledPage(page);
      for (const theme of ['light', 'dark']) {
        await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), theme);
        const geometry = await page.evaluate(() => {
          const background = document.querySelector('.gravity-background');
          const scene = document.querySelector('.black-hole-scene');
          const horizon = document.querySelector('.event-horizon');
          const box = scene?.getBoundingClientRect();
          return {
            count: document.querySelectorAll('.black-hole-scene').length,
            centered: !!box && Math.abs(box.left + box.width / 2 - innerWidth / 2) <= 3 && Math.abs(box.top + box.height / 2 - innerHeight / 2) <= 3,
            shadowRatio: box ? horizon.getBoundingClientRect().width / box.width : 0,
            opacity: background ? Number(getComputedStyle(background).opacity) : 0,
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            passThrough: background && getComputedStyle(background).pointerEvents === 'none',
          };
        });
        const expectedOpacity = width <= 900 ? (theme === 'dark' ? 0.62 : 0.58) : (theme === 'dark' ? 0.84 : 0.78);
        if (geometry.count !== 1 || !geometry.centered || !geometry.passThrough || geometry.overflow || Math.abs(geometry.shadowRatio - 0.377) > 0.002 || Math.abs(geometry.opacity - expectedOpacity) > 0.01) {
          fail(`${route} ${width}px ${theme} invalid homepage gravity field: ${JSON.stringify(geometry)}`);
        }
        checks.push({ route, width, theme, gravity: geometry });
      }
    }
  }
}

async function checkAccretionOcclusion(browser) {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      for (const theme of ['dark', 'light']) {
        await page.goto(`${base}/`, { waitUntil: 'load' });
        await waitForSettledPage(page);
        await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), theme);
        await page.addStyleTag({
          content: `* { transition: none !important; }
            .gravity-background { opacity: 1 !important; }
            .editorial-identity, .editorial-content, .sa-nav, .sa-footer { visibility: hidden !important; }
            .depth-far, .depth-fluid, [data-ember-canvas], .depth-near { visibility: hidden !important; }`,
        });
        const scene = page.locator('.black-hole-scene');
        const geometry = await page.evaluate(() => {
          const scene = document.querySelector('.black-hole-scene').getBoundingClientRect();
          const horizon = document.querySelector('.event-horizon').getBoundingClientRect();
          return {
            x: horizon.x + horizon.width / 2 - scene.x,
            y: horizon.y + horizon.height / 2 - scene.y,
            radius: horizon.width / 2,
          };
        });
        const captures = {};
        for (const [name, rear, event, front] of [
          ['full', true, true, true],
          ['rear', true, true, false],
          ['shadow', false, true, false],
          ['revealed', true, false, false],
          ['bare', false, false, false],
        ]) {
          await page.evaluate(
            ({ rear, event, front }) => {
              for (const [layer, visible] of Object.entries({ rear, event, front })) {
                document.querySelector(`.depth-${layer}`).style.visibility = visible ? '' : 'hidden';
              }
            },
            { rear, event, front },
          );
          captures[name] = (await scene.screenshot({ animations: 'disabled', scale: 'css' })).toString('base64');
        }
        const pixels = await page.evaluate(
          async ({ captures, geometry }) => {
            const samples = {};
            let width = 0;
            let height = 0;
            for (const [name, encoded] of Object.entries(captures)) {
              const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
              const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
              const canvas = document.createElement('canvas');
              canvas.width = width = bitmap.width;
              canvas.height = height = bitmap.height;
              const context = canvas.getContext('2d');
              context.drawImage(bitmap, 0, 0);
              samples[name] = context.getImageData(0, 0, width, height).data;
              bitmap.close();
            }
            const result = { rearHidden: 0, rearRevealed: 0, frontVisible: 0, frontArea: 0, rearArea: 0 };
            const angle = (12 * Math.PI) / 180;
            const changed = (a, b, i) =>
              (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3 > 12;
            for (let y = 0; y < height; y += 1) {
              for (let x = 0; x < width; x += 1) {
                const dx = (x + 0.5 - geometry.x) / geometry.radius;
                const dy = (y + 0.5 - geometry.y) / geometry.radius;
                if (Math.hypot(dx, dy) > 0.88) continue;
                const planeX = dx * Math.cos(angle) - dy * Math.sin(angle);
                const planeY = dx * Math.sin(angle) + dy * Math.cos(angle);
                const i = (y * width + x) * 4;
                if (changed(samples.rear, samples.shadow, i)) result.rearHidden += 1;
                if (Math.abs(planeX) > 0.55 || Math.abs(planeY) < 0.4 || Math.abs(planeY) > 0.84) continue;
                if (planeY < 0) {
                  result.rearArea += 1;
                  if (changed(samples.revealed, samples.bare, i)) result.rearRevealed += 1;
                } else {
                  result.frontArea += 1;
                  if (changed(samples.full, samples.rear, i)) result.frontVisible += 1;
                }
              }
            }
            return result;
          },
          { captures, geometry },
        );
        if (pixels.rearHidden > 2) fail(`${theme} ${width}px rear ring shines through the opaque shadow`);
        // The glacier light palette intentionally keeps the rear disc lower-contrast than the dark theme.
        // Require the ring to be visible, but do not impose the dark-theme contrast budget on it.
        const rearRevealRatio = theme === 'light' ? 0.015 : 0.05;
        if (pixels.rearRevealed < pixels.rearArea * rearRevealRatio) {
          fail(`${theme} ${width}px rear ring does not pass behind the upper shadow`);
        }
        if (pixels.frontVisible < pixels.frontArea * 0.05) {
          fail(`${theme} ${width}px front ring does not visibly cross the lower shadow`);
        }
        checks.push({ accretionOcclusion: { width, theme, ...pixels } });
      }
    }
  } finally {
    await page.close();
  }
}

async function checkEmberAnimationHotPath(browser) {
  const probePage = await browser.newPage({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });

  try {
    await probePage.addInitScript(() => {
      const sample = { rectReads: 0, clearRectFrames: 0 };
      const getBoundingClientRect = Element.prototype.getBoundingClientRect;
      const clearRect = CanvasRenderingContext2D.prototype.clearRect;

      Element.prototype.getBoundingClientRect = function (...args) {
        if (this.matches('.ember-stage, .black-hole-scene')) sample.rectReads += 1;
        return Reflect.apply(getBoundingClientRect, this, args);
      };

      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas.matches('[data-ember-canvas]')) sample.clearRectFrames += 1;
        return Reflect.apply(clearRect, this, args);
      };

      Object.defineProperty(window, '__emberPerformanceProbe', {
        value: {
          reset() {
            sample.rectReads = 0;
            sample.clearRectFrames = 0;
          },
          snapshot() {
            return { ...sample };
          },
        },
      });
    });
    await probePage.route('https://cloud.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
    await probePage.route('https://gateway.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
    await probePage.goto(`${base}/`, { waitUntil: 'load' });
    await waitForSettledPage(probePage);
    await probePage.waitForFunction(
      () => document.querySelector('[data-ember-canvas]')?.getAttribute('data-ember-ready') === 'true',
    );
    await probePage.bringToFront();

    const sampleFrameCount = async (duration = 350) => {
      await probePage.evaluate(() => window.__emberPerformanceProbe.reset());
      await probePage.waitForTimeout(duration);
      return probePage.evaluate(() => window.__emberPerformanceProbe.snapshot().clearRectFrames);
    };
    const waitForMinimumFrameCount = async (minimum = 2, timeout = 1500, pollInterval = 100) => {
      await probePage.evaluate(() => window.__emberPerformanceProbe.reset());
      const deadline = Date.now() + timeout;
      let frames = 0;
      do {
        await probePage.waitForTimeout(pollInterval);
        frames = await probePage.evaluate(() => window.__emberPerformanceProbe.snapshot().clearRectFrames);
      } while (frames < minimum && Date.now() < deadline);
      return frames;
    };
    const waitForCanvasIdle = async () => {
      let previous = await probePage.evaluate(() => window.__emberPerformanceProbe.snapshot().clearRectFrames);
      for (let attempt = 0; attempt < 6; attempt += 1) {
        await probePage.waitForTimeout(225);
        const current = await probePage.evaluate(() => window.__emberPerformanceProbe.snapshot().clearRectFrames);
        if (current === previous) return true;
        previous = current;
      }
      return false;
    };

    // Headless CI can throttle rAF to 100ms+; sample by frame count instead of a
    // fixed wall-clock window so runner pacing cannot fail the animation gate.
    const hotPathStartedAt = Date.now();
    const hotPathFrames = await waitForMinimumFrameCount(5, 5000, 100);
    const hotPathDurationMs = Date.now() - hotPathStartedAt;
    const sample = await probePage.evaluate(() => window.__emberPerformanceProbe.snapshot());

    if (hotPathFrames < 5) {
      fail(`ember canvas rendered only ${hotPathFrames} frames within ${hotPathDurationMs}ms hot-path sample`);
    }
    if (sample.rectReads !== 0) {
      fail(`ember animation performed ${sample.rectReads} stage/scene layout reads during the hot-path sample`);
    }
    checks.push({ route: '/', emberHotPath: sample, sampleDurationMs: hotPathDurationMs });

    const visibleFrames = await waitForMinimumFrameCount();
    if (visibleFrames < 2) fail('ember canvas does not animate while visible');

    await probePage.evaluate(() => {
      document.querySelector('.gravity-background').style.transform = 'translateY(-200vh)';
    });
    await probePage.waitForFunction(() => document.querySelector('.ember-stage')?.getBoundingClientRect().bottom <= 0);
    if (!(await waitForCanvasIdle())) fail('ember canvas did not become idle after leaving the viewport');
    const offscreenFrames = await sampleFrameCount();
    if (offscreenFrames !== 0) fail(`ember canvas drew ${offscreenFrames} frames while offscreen`);

    await probePage.evaluate(() => {
      document.querySelector('.gravity-background').style.transform = '';
    });
    await probePage.waitForFunction(() => {
      const rect = document.querySelector('.ember-stage')?.getBoundingClientRect();
      return rect && rect.top < innerHeight && rect.bottom > 0;
    });
    const resumedFrames = await waitForMinimumFrameCount();
    if (resumedFrames < 2) fail('ember canvas does not resume after returning onscreen');

    // Chromium can acknowledge emulateMedia before dispatching the media change.
    // Wait for the actual mode switch before measuring the idle window. The
    // transition draws one static frame. Any subsequent drawing must still fail.
    await probePage.evaluate(() => {
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      window.__emberReductionApplied = false;
      motion.addEventListener('change', (event) => {
        window.__emberReductionApplied = event.matches;
      }, { once: true });
    });
    await probePage.emulateMedia({ reducedMotion: 'reduce' });
    await probePage.waitForFunction(() => window.__emberReductionApplied, undefined, { timeout: 4000 });
    if (!(await waitForCanvasIdle())) fail('reduced-motion ember canvas did not become idle');
    const reducedMotionFrames = await sampleFrameCount();
    if (reducedMotionFrames !== 0) fail(`reduced-motion ember canvas drew ${reducedMotionFrames} continuing frames`);

    await probePage.emulateMedia({ reducedMotion: 'no-preference' });
    const restoredFrames = await waitForMinimumFrameCount();
    if (restoredFrames < 2) fail('ember canvas does not resume after reduced motion is disabled');

    await probePage.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    if (!(await waitForCanvasIdle())) fail('pagehide ember canvas did not become idle');
    const pagehideFrames = await sampleFrameCount();
    if (pagehideFrames !== 0) fail(`pagehide ember canvas drew ${pagehideFrames} continuing frames`);
    if ((await probePage.locator('[data-ember-ready]').count()) !== 0) {
      fail('pagehide did not clear ember canvas readiness');
    }
    checks.push({
      route: '/',
      emberLifecycle: {
        visibleFrames,
        offscreenFrames,
        resumedFrames,
        reducedMotionFrames,
        restoredFrames,
        pagehideFrames,
      },
    });
  } finally {
    await probePage.close();
  }
}

async function checkEmberParticlePresence(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const particlePage = await context.newPage();

  try {
    await particlePage.route('https://cloud.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
    await particlePage.route('https://gateway.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await particlePage.setViewportSize(viewport);
      await particlePage.goto(`${base}/`, { waitUntil: 'load' });
      await waitForSettledPage(particlePage);
      await particlePage.waitForFunction(
        () => document.querySelector('[data-ember-canvas]')?.getAttribute('data-ember-ready') === 'true',
      );

      const metrics = await particlePage.locator('[data-ember-canvas]').evaluate((canvas) => {
        const context = canvas.getContext('2d');
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const canvasRect = canvas.getBoundingClientRect();
        const horizon = document.querySelector('.event-horizon').getBoundingClientRect();
        const scale = canvas.width / canvasRect.width;
        const centerX = (horizon.left + horizon.width / 2 - canvasRect.left) * scale;
        const centerY = (horizon.top + horizon.height / 2 - canvasRect.top) * scale;
        const coreRadius = horizon.width * 0.45 * scale;
        let alphaEnergy = 0;
        let vividPixels = 0;
        let maxAlpha = 0;
        let corePixels = 0;

        for (let index = 3; index < pixels.length; index += 4) {
          const alpha = pixels[index];
          alphaEnergy += alpha;
          if (alpha >= 24) vividPixels += 1;
          maxAlpha = Math.max(maxAlpha, alpha);
          if (alpha > 0) {
            const pixel = (index - 3) / 4;
            const dx = (pixel % canvas.width) + 0.5 - centerX;
            const dy = Math.floor(pixel / canvas.width) + 0.5 - centerY;
            if (dx * dx + dy * dy < coreRadius * coreRadius) corePixels += 1;
          }
        }

        return { alphaEnergy, vividPixels, maxAlpha, corePixels };
      });

      if (metrics.corePixels !== 0) {
        fail(`${viewport.width}px particles shine through ${metrics.corePixels} pixels of the central shadow`);
      }
      // The 30% larger shadow occludes more of the seeded field; keep the core fully dark.
      if (metrics.alphaEnergy < 7000 || metrics.alphaEnergy > 18000) {
        fail(`${viewport.width}px ember particle alpha energy is ${metrics.alphaEnergy.toFixed(1)}`);
      }
      if (metrics.vividPixels < 70 || metrics.vividPixels > 200) {
        fail(`${viewport.width}px ember particle vivid pixel count is ${metrics.vividPixels}`);
      }
      if (metrics.maxAlpha < 145 || metrics.maxAlpha > 210) {
        fail(`${viewport.width}px ember particle max alpha is ${metrics.maxAlpha}`);
      }
      checks.push({ route: '/', viewport: `${viewport.width}x${viewport.height}`, emberParticles: metrics });
    }
  } finally {
    await context.close();
  }
}

async function checkAtmosphere(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  try {
    await page.addInitScript(() => {
      localStorage.setItem('resume-theme', 'light');
      localStorage.setItem('fluxian-motion', 'full');
    });
    await page.goto(base + '/', { waitUntil: 'load' });
    const canvas = page.locator('[data-ember-canvas]');
    // The count can be reset to 0 by a static frame between polls, so capture the
    // value from inside the predicate that actually observed the animated state.
    let full = 0;
    try {
      const handle = await page.waitForFunction(() => {
        const canvas = document.querySelector('[data-ember-canvas]');
        if (canvas?.dataset.atmosphereMaterial !== 'snow') return false;
        const count = Number(canvas.dataset.atmosphereCount);
        return count === 135 ? count : false;
      });
      full = await handle.jsonValue();
    } catch {
      // Report the observed value below instead of throwing a raw timeout.
    }
    if (full !== 135) fail('Desktop snow particle budget: ' + full);
    // The pool count alone cannot prove that snow is actually visible. Sample
    // the painted canvas away from the central orbital dust and account for
    // the parent opacity over the pale glacier background.
    const checkSnowPixels = async (minimum) => {
      // Read the material, count and actual painted pixels in the same browser task.
      // A static/lifecycle frame can clear the canvas after the count predicate resolves.
      // Keep the original contrast and visible-pixel thresholds; allow the live frame
      // and 300ms material blend to settle rather than accepting a blank capture.
      await page.evaluate(() => { window.__snowPixelProbe = null; });
      let metrics;
      try {
        const handle = await page.waitForFunction((minimum) => {
          const node = document.querySelector('[data-ember-canvas]');
          if (!node || node.dataset.atmosphereMaterial !== 'snow' || Number(node.dataset.atmosphereCount) < 1) return false;
          const ctx = node.getContext('2d');
          const { width, height } = node;
          const pixels = ctx.getImageData(0, 0, width, height).data;
          const opacity =
            Number(getComputedStyle(node.closest('.gravity-background')).opacity) *
            Number(getComputedStyle(node.closest('.ember-stage')).opacity);
          let visible = 0;
          for (let y = Math.floor(height * 0.18); y < height * 0.82; y++) {
            for (let x = Math.floor(width * 0.14); x < width * 0.86; x++) {
              if (x > width * 0.34 && x < width * 0.66) continue;
              const i = (y * width + x) * 4;
              const contrast = Math.abs(235 - pixels[i]) * (pixels[i + 3] / 255) * opacity;
              if (contrast >= 12) visible++;
            }
          }
          const sample = { visible, opacity, count: Number(node.dataset.atmosphereCount) };
          if (!window.__snowPixelProbe || visible > window.__snowPixelProbe.visible) window.__snowPixelProbe = sample;
          return visible >= minimum ? sample : false;
        }, minimum, { polling: 100, timeout: 6000 });
        metrics = await handle.jsonValue();
      } catch {
        metrics = await page.evaluate(() => window.__snowPixelProbe);
        fail('Snow has insufficient painted contrast: ' + JSON.stringify(metrics));
      }
      checks.push({ snowPixels: metrics });
    };
    await checkSnowPixels(60);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('fluxian:theme', { detail: 'dark' })));
    await page.waitForFunction(() => {
      const node = document.querySelector('[data-ember-canvas]');
      return node?.dataset.atmosphereMaterial === 'ember' && node.dataset.atmosphereCount === '135';
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('[data-ember-canvas]')?.dataset.atmosphereCount === '88');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('fluxian:theme', { detail: 'light' })));
    await page.waitForFunction(() => {
      const node = document.querySelector('[data-ember-canvas]');
      return node?.dataset.atmosphereMaterial === 'snow' && node.dataset.atmosphereCount === '88';
    });
    await checkSnowPixels(20);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForFunction(() => document.querySelector('[data-ember-canvas]')?.dataset.atmosphereCount === '135');
    await page.evaluate(() => {
      document.documentElement.dataset.motion = 'simple';
      window.dispatchEvent(new Event('fluxian:preferences'));
    });
    await page.waitForFunction(() => {
      const n = Number(document.querySelector('[data-ember-canvas]')?.dataset.atmosphereCount);
      return n > 0 && n < 40;
    });
    const simple = Number(await canvas.getAttribute('data-atmosphere-count'));
    if (await page.locator('[data-atmosphere-pause]').count()) fail('Background pause control must not be rendered');
    await page.evaluate(() => {
      document.documentElement.dataset.motion = 'off';
      window.dispatchEvent(new Event('fluxian:preferences'));
    });
    await page.waitForFunction(() => document.querySelector('[data-ember-canvas]')?.dataset.atmosphereCount === '0');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
      document.documentElement.dataset.motion = 'full';
      window.dispatchEvent(new Event('fluxian:preferences'));
    });
    if (await canvas.getAttribute('data-atmosphere-count') !== '0') fail('Reduced motion must disable atmospheric fall');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.querySelector('[data-ember-canvas]')?.dataset.atmosphereCount === '135');
    checks.push({ atmosphere: { full, simple, mobileSnow: 88, mobileEmber: 88, reducedMotion: true, themeSwitch: true } });
  } finally {
    await page.close();
  }
}

async function checkEmberFrameBudget(browser) {
  const sampleCount = 120;
  const sample = async (reducedMotion) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion,
      serviceWorkers: 'block',
    });
    await context.addInitScript(() => {
      const originalClear = CanvasRenderingContext2D.prototype.clearRect;
      const originalRestore = CanvasRenderingContext2D.prototype.restore;
      window.__emberFrameBudgetProbe = { canvasFrames: 0, drawStartedAt: 0, drawDurations: [] };
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        if (this.canvas?.matches?.('[data-ember-canvas]')) {
          window.__emberFrameBudgetProbe.canvasFrames += 1;
          window.__emberFrameBudgetProbe.drawStartedAt = performance.now();
        }
        return originalClear.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.restore = function (...args) {
        const result = originalRestore.apply(this, args);
        if (this.canvas?.matches?.('[data-ember-canvas]') && window.__emberFrameBudgetProbe.drawStartedAt) {
          window.__emberFrameBudgetProbe.drawDurations.push(
            performance.now() - window.__emberFrameBudgetProbe.drawStartedAt,
          );
          window.__emberFrameBudgetProbe.drawStartedAt = 0;
        }
        return result;
      };
    });
    const samplePage = await context.newPage();

    try {
      await samplePage.route('https://cloud.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
      await samplePage.route('https://gateway.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
      await samplePage.goto(`${base}/`, { waitUntil: 'load' });
      await waitForSettledPage(samplePage);
      await samplePage.bringToFront();
      await samplePage.locator('[data-ember-ready]').waitFor();
      await samplePage.evaluate(() => document.fonts.ready);

      const sampleResult = await samplePage.evaluate(
        (targetCount) =>
          new Promise((resolve) => {
            const samples = [];
            let previous;
            let warmupFrames = 45;
            const record = (time) => {
              if (warmupFrames > 0) {
                warmupFrames -= 1;
                requestAnimationFrame(record);
                return;
              }
              if (previous === undefined) {
                window.__emberFrameBudgetProbe.canvasFrames = 0;
                window.__emberFrameBudgetProbe.drawDurations = [];
              }
              if (previous !== undefined) samples.push(time - previous);
              previous = time;
              if (samples.length >= targetCount) {
                resolve({
                  intervals: samples,
                  canvasFrames: window.__emberFrameBudgetProbe.canvasFrames,
                  drawDurations: window.__emberFrameBudgetProbe.drawDurations,
                });
              } else requestAnimationFrame(record);
            };
            requestAnimationFrame(record);
          }),
        sampleCount,
      );
      const sorted = [...sampleResult.intervals].sort((left, right) => left - right);
      const drawSorted = [...sampleResult.drawDurations].sort((left, right) => left - right);
      return {
        rafP50: sorted[Math.floor(sorted.length * 0.5)],
        rafP95: sorted[Math.floor(sorted.length * 0.95)],
        intervals: sampleResult.intervals,
        canvasFrames: sampleResult.canvasFrames,
        drawP50: drawSorted[Math.floor(drawSorted.length * 0.5)] ?? 0,
        drawP95: drawSorted[Math.floor(drawSorted.length * 0.95)] ?? 0,
      };
    } finally {
      await context.close();
    }
  };

  const staticFrames = await sample('reduce');
  const animatedFrames = await sample('no-preference');
  if (animatedFrames.canvasFrames < sampleCount * 0.9) {
    fail(`ember canvas rendered only ${animatedFrames.canvasFrames}/${sampleCount} sampled frames`);
  }
  if (animatedFrames.drawP50 > 1) {
    fail(`ember canvas draw p50 ${animatedFrames.drawP50.toFixed(2)}ms exceeds 1ms`);
  }
  if (animatedFrames.drawP95 > 2) {
    fail(`ember canvas draw p95 ${animatedFrames.drawP95.toFixed(2)}ms exceeds 2ms`);
  }
  // Headless Chromium software-composites the full CSS scene and may throttle rAF;
  // keep pacing as a diagnostic while gating the application-owned Canvas work.
  const pacingBudget = Math.max(20, staticFrames.rafP95 * 1.25);
  const missedVsyncRatio =
    animatedFrames.intervals.filter((interval) => interval > pacingBudget).length / animatedFrames.intervals.length;
  delete staticFrames.intervals;
  delete animatedFrames.intervals;
  checks.push({
    route: '/',
    emberFrameBudget: { staticFrames, animatedFrames, pacingBudget, missedVsyncRatio },
  });
}

async function checkFooterVariants(page) {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const cases = [
    { route: '/', expected: 'contact' },
    { route: '/en/', expected: 'contact' },
    { route: '/resources/', expected: 'default' },
    { route: '/silicon-ashes/courses/ai-research-efficiency/', expected: 'default' },
  ];

  for (const { route, expected } of cases) {
    await page.goto(`${base}${route}`, { waitUntil: 'load' });
    await waitForSettledPage(page);
    const state = await page.evaluate(() => {
      const footer = document.querySelector('.sa-footer');
      const sidebar = document.querySelector('.editorial-identity .sidebar-contact');
      return {
        className: footer?.className || '',
        height: footer?.getBoundingClientRect().height || 0,
        viewportHeight: innerHeight,
        sidebarLinks: sidebar?.querySelectorAll('.contact-button').length || 0,
        linkCount: footer?.querySelectorAll('.footer-link').length || 0,
      };
    });
    if (!state.className.split(/\s+/).includes(expected)) fail(`${route} footer must use the ${expected} variant`);
    if (expected === 'contact') {
      if (state.sidebarLinks !== 5) fail(`${route} sidebar must expose five contacts`);
      if (state.height > 380) fail(`${route} contact footer is excessively tall`);
      if (state.linkCount > 1) fail(`${route} footer duplicates the sidebar contact buttons`);
    } else {
      if (state.sidebarLinks) fail(`${route} interior page exposes the home sidebar`);
      if (state.height >= state.viewportHeight * 0.4)
        fail(`${route} default footer inherited the contact-stage height`);
    }
    checks.push({ route, footerVariant: expected });
  }
}

async function checkProjectEvidenceLayout(page) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/', '/en/', '/projects', '/en/projects', '/research/bioisosteres', '/en/research/bioisosteres', '/research/cellulose-cof', '/engiflow']) {
      await page.goto(base + route, { waitUntil: 'load' });
      if (await page.locator('.themed-project-diagram, img[src*="/assets/project-diagrams/"]').count()) {
        fail(route + ': obsolete technical illustration rendered');
      }
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2)) {
        fail(route + ': project layout overflows at ' + width + 'px');
      }
      for (const card of await page.locator('.project-row:not(.has-cover)').all()) {
        const compact = await card.evaluate(el => !el.querySelector('.project-visual') && getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length === 1);
        if (!compact) fail(route + ': empty cover column remains');
      }
    }
  }
}

async function checkBrandLightThemeAndAlignment(page) {
  const cases = [
    { route: '/', lead: null },
    { route: '/resources/', lead: '.study-lead' },
    { route: '/en/resources/', lead: '.study-lead' },
  ];

  for (const { route, lead } of cases) {
    for (const width of [360, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`${base}${route}`, { waitUntil: 'load' });
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-theme');
        document.documentElement.classList.remove('dark');
      });
      await waitForSettledPage(page);
      const result = await page.evaluate((leadSelector) => {
        const rect = (selector) => {
          const element = document.querySelector(selector);
          const bounds = element?.getBoundingClientRect();
          return bounds && { left: bounds.left, right: bounds.right };
        };
        const bounds = { nav: rect('.sa-nav'), main: rect('.sa-frame-main'), footer: rect('.sa-footer') };
        if (!leadSelector) return { bounds, contrast: [] };

        const shell = document.querySelector('.sa-shell');
        const shellStyle = getComputedStyle(shell);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        const rgba = (color) => {
          if (!CSS.supports('color', color)) throw new Error(`Cannot resolve contrast color: ${color}`);
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
          return [r, g, b, a / 255];
        };
        const composite = (foreground, background) => [
          ...foreground.slice(0, 3).map((channel, i) => channel * foreground[3] + background[i] * (1 - foreground[3])),
          1,
        ];
        const luminance = (color) =>
          color.slice(0, 3).reduce((sum, channel, i) => {
            const value = channel / 255;
            const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
            return sum + linear * [0.2126, 0.7152, 0.0722][i];
          }, 0);
        // Check both shell gradient base stops; this guards theme readability, not decorative pixel noise.
        const backgrounds = ['--coal', '--coal-2'].map((token) => rgba(shellStyle.getPropertyValue(token).trim()));
        const contrast = [
          { selector: 'h1', minimum: 3 },
          { selector: leadSelector, minimum: 4.5 },
        ].map(({ selector, minimum }) => {
          const element = document.querySelector(selector);
          if (!element) return { selector, minimum, ratio: 0 };
          const layers = [];
          for (let ancestor = element; ancestor && ancestor !== shell; ancestor = ancestor.parentElement) {
            layers.unshift(rgba(getComputedStyle(ancestor).backgroundColor));
          }
          const color = getComputedStyle(element).color;
          const foreground = rgba(color);
          const ratio = Math.min(
            ...backgrounds.map((baseColor) => {
              const background = layers.reduce((result, layer) => composite(layer, result), baseColor);
              const bg = luminance(background);
              const fg = luminance(composite(foreground, background));
              return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
            }),
          );
          return { selector, minimum, ratio, color };
        });
        return { bounds, contrast };
      }, lead);

      const { nav, main, footer } = result.bounds;
      if (!nav || !main || !footer) fail(`${route} ${width}px is missing brand frame geometry`);
      else if (
        [nav, footer].some((bounds) => ['left', 'right'].some((edge) => Math.abs(bounds[edge] - main[edge]) > 1))
      ) {
        fail(`${route} ${width}px navigation, main and footer edges differ by more than 1px`);
      }
      for (const { selector, minimum, ratio, color } of result.contrast) {
        if (ratio < minimum)
          fail(
            `${route} ${width}px light ${selector} contrast is ${ratio.toFixed(2)}:1 (minimum ${minimum}:1; ${color || 'missing element'})`,
          );
      }
      checks.push({ route, width, lightTheme: result });
    }
  }
}


async function checkTouchResponsiveRoutes(browser) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 2, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => localStorage.setItem('resume-theme', 'dark'));
    const routes = ['/', '/en/', '/projects/', '/en/projects/', '/profile/', '/en/profile/',
      '/resources/', '/en/resources/', '/research/bioisosteres/', '/en/research/bioisosteres/',
      '/engineering/wood-architecture/', '/silicon-ashes/courses/ai-research-efficiency/'];
    for (const viewport of [{ width: 320, height: 640 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      for (const route of routes) {
        await page.goto(base + route, { waitUntil: 'load' });
        await waitForSettledPage(page);
        await page.evaluate(() => document.fonts.ready);
        const result = await page.evaluate(() => {
          const masthead = document.querySelector('.sa-nav');
          const brand = masthead?.querySelector('.brand-name');
          const tools = masthead?.querySelector('.fx-header-tools');
          const nav = masthead?.querySelector('.primary-nav');
          const controls = [...(masthead?.querySelectorAll('.primary-link, .fx-theme-toggle, .search-trigger, .language-link') || [])];
          const fits = element => {
            const rect = element.getBoundingClientRect();
            return rect.left >= -1 && rect.right <= innerWidth + 1;
          };
          const brandRect = brand?.getBoundingClientRect();
          const navRect = nav?.getBoundingClientRect();
          return {
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            brandFits: !!brandRect && !!tools && fits(brand) && brandRect.right <= tools.getBoundingClientRect().left + 1,
            controlsFit: controls.length >= 6 && controls.every(el => fits(el) && el.getBoundingClientRect().height >= 43),
            landscapeCompact: innerWidth < 650 || innerHeight > 500 || (!!navRect && !!masthead && masthead.getBoundingClientRect().height <= 65 && navRect.top < 20),
          };
        });
        if (result.overflow || !result.brandFits || !result.controlsFit || !result.landscapeCompact)
          fail(route + ' touch viewport ' + viewport.width + 'x' + viewport.height + ': ' + JSON.stringify(result));
        checks.push({ route, touchViewport: viewport, ...result });
      }
      await page.goto(base + '/', { waitUntil: 'load' });
      await waitForSettledPage(page);
      // Display settings was deliberately retired. Test the public contract,
      // not an obsolete control, and prevent it from returning accidentally.
      if (await page.locator('[data-display-open], [data-display-dialog]').count()) {
        fail('Retired display settings must not appear on the public homepage');
      }
      for (const [trigger, selector] of [
        ['[data-command-open]', '#fluxian-command'],
        ['.sidebar-contact [data-contact-dialog="wecom"]', '#wecom'],
        ['.sidebar-contact [data-contact-dialog="contact-profile"]', '#contact-profile'],
      ]) {
        await page.locator(trigger).first().click();
        await page.waitForSelector(selector + '[open]');
        const fits = await page.locator(selector).evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
        });
        if (!fits) fail(selector + ' overflows touch viewport ' + viewport.width + 'x' + viewport.height);
        await page.screenshot({ path: path.join(screenshotDir, 'touch-' + selector.replace(/[^a-z]/g, '') + '-' + viewport.width + '.png') });
        await page.keyboard.press('Escape');
        await page.waitForSelector(selector, { state: 'hidden' });
      }
    }
  } finally {
    await context.close();
  }
}

const child = startPreview();

try {
  await waitForPreview(child);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => localStorage.setItem('resume-theme', 'dark'));
  await page.route('https://cloud.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('https://gateway.umami.is/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('https://api.github.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  page.on('console', (msg) => {
    if (msg.type() === 'error') fail(`console error on ${page.url()}: ${msg.text()}`);
  });
  page.on('pageerror', (error) => fail(`page error on ${page.url()}: ${error.message}`));

  for (const route of ['/projects#ai-km', '/en/projects#ai-km']) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${base}${route}`, { waitUntil: 'load' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await waitForSettledPage(page);
    const check = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const card = document.querySelector('.claim-card');
      const h1 = document.querySelector('h1');
      const linkHeights = [...document.querySelectorAll('.claim-links a')].map((a) =>
        Math.round(a.getBoundingClientRect().height),
      );
      const bodyText = document.body.innerText;
      return {
        route: location.pathname,
        theme: document.documentElement.getAttribute('data-theme'),
        h1: h1?.textContent?.trim() || '',
        h1Color: h1 ? getComputedStyle(h1).color : '',
        paper: rootStyle.getPropertyValue('--paper').trim(),
        cardBg: card ? getComputedStyle(card).backgroundColor : '',
        minLinkHeight: Math.min(...linkHeights),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        skeletonVisible: !!document.querySelector('#skeleton'),
        forbiddenText: /\b(?:lorem ipsum|todo|debug|placeholder|undefined|null|NaN)\b/i.test(bodyText),
      };
    });
    if (check.theme !== 'dark') fail(`${route} did not keep dark theme`);
    if (!check.h1) fail(`${route} rendered without H1`);
    if (check.paper === '#ffffff' || check.cardBg === 'rgb(255, 255, 255)') fail(`${route} has light card background`);
    if (check.minLinkHeight < 36) fail(`${route} claim links are below 36px`);
    if (check.overflow) fail(`${route} has horizontal overflow`);
    if (check.skeletonVisible) fail(`${route} skeleton remained visible`);
    if (check.forbiddenText) fail(`${route} includes forbidden placeholder/debug text`);
    checks.push(check);
  }

  for (const route of ['/materials', '/en/materials', '/projects#chem-ai-lab', '/en/projects#chem-ai-lab', '/resources/', '/en/resources/']) {
    await checkDarkRoute(page, route);
  }

  await checkAccretionOcclusion(browser);
  await checkEmberAnimationHotPath(browser);
  await checkEmberParticlePresence(browser);
  await checkEmberFrameBudget(browser);
  await checkAtmosphere(browser);
  await checkBrandHomeBounds(page);
  // All screen routes share the homepage gravity intensity; print remains clean.
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [route, profile, strength] of [
    ['/projects', 'portfolio', 1],
    ['/en/profile', 'profile', 1],
    ['/research/bioisosteres', 'project', 1],
    ['/resources/', 'resources', 1],
    ['/silicon-ashes/courses/ai-research-efficiency/', 'resources', 1],
    ['/resume-onepage', 'resume', 1],
  ]) {
    await page.goto(base + route, { waitUntil: 'load' });
    await waitForSettledPage(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const scene = page.locator('.gravity-background');
    if ((await scene.count()) !== 1 || (await scene.getAttribute('data-gravity-profile')) !== profile) {
      fail(`${route}: wrong gravity profile`);
    }
    const opacity = await scene.evaluate((element) => Number(getComputedStyle(element).opacity));
    if (Math.abs(opacity - 0.84 * strength) > 0.01) fail(`${route}: incorrect gravity strength ${opacity}`);
    await page.emulateMedia({ media: 'print' });
    if (await scene.isVisible()) fail(`${route}: gravity must be absent in print`);
    await page.emulateMedia({ media: 'screen' });
  }
  await page.goto(base + '/projects', { waitUntil: 'load' });
  await page.locator('[data-command-open]').click();
  await page.waitForFunction(() => document.documentElement.dataset.gravitySuspended === 'true');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.documentElement.dataset.gravitySuspended === 'false');
  if (!(await page.locator('.gravity-background').isVisible())) fail('Gravity did not resume after search closed');
  await page.goto(base + '/resources/', { waitUntil: 'load' });
  if (!(await page.locator('.gravity-background').isVisible())) fail('Gravity missing on resource route');
  for (const route of ['/', '/en/']) {
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${base}${route}`, { waitUntil: 'load' });
      await waitForSettledPage(page);
      const layout = await page.evaluate(() => {
        const left = document.querySelector('.editorial-identity');
        const right = document.querySelector('.editorial-content');
        const gravity = document.querySelector('.gravity-background');
        const scene = document.querySelector('.black-hole-scene')?.getBoundingClientRect();
        const a = left?.getBoundingClientRect();
        const b = right?.getBoundingClientRect();
        return {
          separated: !!a && !!b && (innerWidth > 900 ? a.right <= b.left : a.bottom <= b.top),
          wordmarkFits: (() => {
            const text = left?.querySelector('.fuzzy-text__fallback');
            const name = document.querySelector('.sa-nav .brand-name');
            const tools = document.querySelector('.fx-header-tools');
            const r = text?.getBoundingClientRect();
            return !!a && !!r && text?.textContent?.trim() === 'FLUXIAN-LAB' && r.left >= a.left - 2 && r.right <= a.right + 2 && !!name && name.textContent?.trim() === 'FLUXIAN-LAB' && !!tools && name.getBoundingClientRect().right <= tools.getBoundingClientRect().left + 1;
          })(),
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          centered: !!scene && Math.abs(scene.left + scene.width / 2 - innerWidth / 2) < 3 &&
            Math.abs(scene.top + scene.height / 2 - innerHeight / 2) < 3,
          passThrough: gravity && getComputedStyle(gravity).pointerEvents === 'none',
        };
      });
      if (!layout.separated || layout.overflow || !layout.centered || !layout.passThrough || !layout.wordmarkFits) {
        fail(`${route} ${width}px invalid responsive editorial layout: ${JSON.stringify(layout)}`);
      }
      await page.screenshot({ path: path.join(screenshotDir, `fluxian-${route === '/' ? 'zh' : 'en'}-${width}.png`) });
    }
  }
  for (const route of ['/', '/en/']) {
    for (const width of [320, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${base}${route}`, { waitUntil: 'load' });
      await waitForSettledPage(page);
      const mobile = await page.evaluate(() => {
        const contacts = [...document.querySelectorAll('.sidebar-contact .contact-button')];
        const rects = contacts.map((el) => el.getBoundingClientRect());
        const sectionLinks = [...document.querySelectorAll('.section-links a')];
        const tabRects = sectionLinks.map((el) => el.getBoundingClientRect());
        const frame = document.querySelector('.sa-frame-main').getBoundingClientRect();
        const nav = document.querySelector('.sa-nav').getBoundingClientRect();
        const footer = document.querySelector('.sa-footer').getBoundingClientRect();
        const equalWidths = (items) => Math.max(...items.map((r) => r.width)) - Math.min(...items.map((r) => r.width)) <= 1;
        const equalGaps = (items) => {
          const gaps = items.slice(1).map((r, i) => r.left - items[i].right);
          return Math.max(...gaps) - Math.min(...gaps) <= 1;
        };
        return {
          equalContacts: equalWidths(rects) && equalGaps(rects),
          equalTabs: equalWidths(tabRects) && equalGaps(tabRects),
          alignedFrame: [nav, footer].every((r) => Math.abs(r.left - frame.left) <= 1 && Math.abs(r.right - frame.right) <= 1),
          contactEdges: Math.abs(rects[0].left - frame.left) <= 1 && Math.abs(rects.at(-1).right - frame.right) <= 1,
          contactCount: contacts.length,
          labelsBelow: contacts.every((el) => {
            const label = el.querySelector('.contact-label');
            const icon = el.querySelector('svg');
            return label && icon && label.getBoundingClientRect().top >= icon.getBoundingClientRect().bottom && label.getBoundingClientRect().height > 0;
          }),
          motto: (() => {
            const quote = document.querySelector('.motto blockquote');
            const signature = document.querySelector('.motto figcaption');
            const range = document.createRange();
            range.selectNodeContents(quote);
            const lines = range.getClientRects();
            const quoteRect = quote.getBoundingClientRect();
            const signatureRect = signature.getBoundingClientRect();
            const signatureRange = document.createRange();
            signatureRange.selectNodeContents(signature);
            const signatureText = signatureRange.getBoundingClientRect();
            return lines.length === 1 && lines[0].width <= quoteRect.width + 1 &&
              signatureRect.top >= quoteRect.bottom && getComputedStyle(signature).textAlign === 'right' &&
              Math.abs(signatureText.right - frame.right) <= 2;
          })(),
          contactOrder: contacts.map((el) => el.getAttribute('aria-label')).join(','),
          oneRow: new Set(rects.map((r) => Math.round(r.top))).size === 1,
          touchTargets: rects.every((r) => r.width >= 44 && r.height >= 44),
          tabs: sectionLinks.length,
          noOverflow: document.documentElement.scrollWidth <= innerWidth + 1,
        };
      });
      if (!mobile.motto || mobile.contactCount !== 5 || !mobile.oneRow || !mobile.touchTargets || mobile.tabs !== 3 || !mobile.noOverflow || !mobile.labelsBelow || mobile.contactOrder !== (route === '/' ? '个人信息,企业微信,邮箱,GitHub,微信公众号' : 'Personal info,WeCom,Email,GitHub,WeChat official account') || !mobile.equalContacts || !mobile.equalTabs || !mobile.alignedFrame || !mobile.contactEdges) {
        fail(`${route} mobile app layout at ${width}px: ${JSON.stringify(mobile)}`);
      }
      await page.locator('.sidebar-contact [data-contact-dialog="wecom"]').click();
      await page.waitForSelector('#wecom[open]');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#wecom', { state: 'hidden' });
      await page.screenshot({ path: path.join(screenshotDir, `mobile-app-${route === '/' ? 'zh' : 'en'}-${width}.png`) });
      const wordmark = page.locator('.editorial-identity h1 [data-fuzzy-text]');
      if ((await wordmark.count()) !== 1) fail(`${route}: animated FLUXIAN-LAB wordmark missing`);
      const initialGravity = await page.locator('.gravity-background').evaluate((el) => Number(getComputedStyle(el).opacity));
      await page.locator('#experience').scrollIntoViewIfNeeded();
      await page.waitForSelector('.section-dock[data-docked]');
      await page.waitForTimeout(300);
      const reading = await page.evaluate(() => ({
        opacity: Number(getComputedStyle(document.querySelector('.gravity-background')).opacity),
        dockTop: document.querySelector('.section-links').getBoundingClientRect().top,
        fixed: getComputedStyle(document.querySelector('.section-links')).position === 'fixed',
      }));
      if (Math.abs(reading.opacity - initialGravity) > 0.01 || !reading.fixed || reading.dockTop > 20) {
        fail(`${route} ${width}px reading state did not settle: ${JSON.stringify(reading)}`);
      }
    }
  }
  await checkFooterVariants(page);
  await checkBrandLightThemeAndAlignment(page);
  await checkProjectEvidenceLayout(page);
  await checkLightweightPhase(browser);
  await checkTouchResponsiveRoutes(browser);

  await page.screenshot({ path: path.join(screenshotDir, 'ai-km-dark-desktop.png'), fullPage: false });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/en/projects#ai-km`, { waitUntil: 'load' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await waitForSettledPage(page);
  const mobileNav = await page.locator('.sa-nav').evaluate((el) => ({
    links: el.querySelectorAll('.primary-nav .primary-link').length,
    legacy: el.querySelectorAll('.secondary-toggle, .secondary-nav').length,
    grid: getComputedStyle(el).display,
  }));
  if (mobileNav.links !== 4 || mobileNav.legacy || mobileNav.grid !== 'grid')
    fail('/en/projects#ai-km does not use the homepage mobile masthead');
  checks.push({ route: '/en/projects#ai-km', viewport: '390x844', mobileNav });
  await page.screenshot({ path: path.join(screenshotDir, 'en-ai-km-dark-mobile-nav.png'), fullPage: false });

  await page.goto(`${base}/materials`, { waitUntil: 'load' });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await waitForSettledPage(page);
  await page.locator('a.cert-card').first().click();
  await page.waitForSelector('#lightbox[open]');
  await page.waitForFunction(
    () => {
      const lb = document.querySelector('#lightbox');
      const img = document.querySelector('#lb-img');
      return lb instanceof HTMLDialogElement && lb.open && !!img && img.complete && img.naturalWidth > 1;
    },
    { timeout: 10000 },
  );
  checks.push({ route: '/materials', lightboxReady: true });
  await page.screenshot({ path: path.join(screenshotDir, 'evidence-dark-lightbox.png'), fullPage: false });

  await browser.close();
} finally {
  stopPreview(child);
}

const result = { failures, checks, screenshotDir };
if (failures.length) {
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
}

console.log(JSON.stringify(result, null, 2));
