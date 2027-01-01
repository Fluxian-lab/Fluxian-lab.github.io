// node scripts/qa-lab-process-art.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const src = async (name) => {
  const js = await readFile(new URL('../public/labs/unit-operations/' + name + '.js', import.meta.url));
  return 'data:text/javascript;base64,' + js.toString('base64');
};
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 840, height: 600 }, reducedMotion: 'reduce' });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text().slice(0, 200));
  });
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) failures.push('Unexpected network request');
  });
  await page.context().setOffline(true);
  await page.setContent(
    '<style>body{margin:0;--ink:#182735;--muted:#546a7e}main{width:100%;aspect-ratio:1.4} </style><main></main>',
  );
  const report = await page.evaluate(
    async (urls) => {
      const model = await import(urls[0]);
      const { createProcessArt } = await import(urls[1]);
      const must = (ok, label) => {
        if (!ok) throw Error(label);
      };
      const mount = document.querySelector('main');
      const process = (id, changes = {}) => {
        const p = { ...model[id].defaults, ...changes };
        return [p, model[id].solve(p)];
      };
      let tested = 0;
      const scenes = [];
      for (const id of ['pipe', 'filtration']) {
        const scene = createProcessArt(id, ...process(id));
        const svg = scene.element;
        scenes.push(svg);
        mount.replaceChildren(svg);
        const strokes = () =>
          Array.from(svg.querySelectorAll('[data-speed]'), (n) => n.getAttribute('stroke-dashoffset')).join(',');
        scene.frame(2);
        const first = strokes();
        scene.frame(3);
        must(first !== strokes(), id + ' tracers are static');
        scene.frame(2);
        must(first === strokes(), id + ' clock must be deterministic');
        scene.labels(false);
        scene.update(...process(id));
        must(!svg.querySelector('text').getClientRects().length, 'Labels reappeared on update');
        scene.labels(true);
        must(svg.querySelector('text').getClientRects().length, 'Labels did not reappear');
        const variants = [
          ...model[id].presets.map((c) => c.input),
          ...(id === 'pipe'
            ? [{ local: 0 }, { flow: 0.0001, diameter: 3000, length: 0.01 }, { diameter: 3, flow: 1e5, local: 10000 }]
            : [{ time: 0 }, { time: 1e7, pressure: 10000 }, { area: 0.001, pressure: 0.01, time: 20 }]),
        ];
        for (const v of variants) {
          scene.update(...process(id, v));
          scene.frame(37.5);
          must(svg === scene.element, 'Root element was replaced');
          must(!/NaN|undefined|Infinity/.test(svg.outerHTML), 'Invalid geometry');
          const annotations = Array.from(svg.querySelectorAll('text'), (node) => node.getBBox());
          for (const [i, a] of annotations.entries()) {
            must(
              a.x >= 0 && a.x + a.width <= 840 && a.y >= 60 && a.y + a.height <= 540,
              id + ' annotation out of bounds ' + i,
            );
            for (const b of annotations.slice(0, i)) {
              must(
                a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
                id + ' overlapping text ' + i,
              );
            }
          }
          for (const [, id] of svg.outerHTML.matchAll(/url\(#(.*?)\)/g))
            must(svg.querySelector('#' + id), 'Missing paint ' + id);
          tested++;
        }
        if (id === 'pipe') {
          for (const local of [0, 4, 30]) {
            const [p, r] = process(id, { local });
            scene.update(p, r);
            const heights = Array.from(svg.querySelectorAll('ellipse[ry="3"]'), (node) =>
              Number(node.getAttribute('cy')),
            );
            must(heights.length === 4 && heights.every((v, i) => !i || v >= heights[i - 1]), 'Piezometer direction');
            const all = heights[3] - heights[0];
            const along = ((heights[1] - heights[0]) * 637) / 212;
            must(Math.abs(along / all - r.along / r.head) < 1e-8, 'Distributed pressure fraction');
          }
          scene.update(...process(id, { flow: 0.2 }));
          const slow = Number(svg.querySelector('[data-speed]').dataset.speed);
          must(svg.textContent.includes('层流'), 'Laminar label');
          scene.update(...process(id, { flow: 20 }));
          must(Number(svg.querySelector('[data-speed]').dataset.speed) > slow, 'Low flow rendered too fast');
        } else {
          const capture = (time) => {
            scene.update(...process(id, { time }));
            return [
              Number(svg.querySelector('rect[fill$="-cake)"]')?.getAttribute('height') || 0),
              Number(svg.querySelector('ellipse[ry="4"]')?.getAttribute('cy') || 505),
              Number(svg.querySelector('[data-speed]').dataset.speed),
            ];
          };
          const start = capture(0),
            early = capture(60),
            late = capture(600);
          must(!start[0] && early[0] > 0 && late[0] > early[0], 'Cake growth');
          must(start[1] > early[1] && early[1] > late[1], 'Filtrate collection');
          must(start[2] > early[2] && early[2] > late[2], 'Instantaneous rate');
          scene.update(...process(id, { area: 2, time: 600 }));
          must(
            Math.abs(Number(svg.querySelector('rect[fill$="-cake)"]').getAttribute('height')) - late[0]) < 1e-6,
            'Doubling area changed specific cake loading',
          );
        }
      }
      mount.replaceChildren(...scenes);
      const ids = Array.from(mount.querySelectorAll('[id]'), (node) => node.id);
      must(ids.length === new Set(ids).size, 'Duplicate SVG paint IDs');
      return tested;
    },
    [await src('model'), await src('process-art')],
  );
  for (const width of [320, 390, 840, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(failures, []);
  console.log(
    'Process SVG passed',
    report,
    'operating points, pressure partition, cake growth, flow animation, label visibility and 320–1440 px layouts.',
  );
} finally {
  await browser.close();
}
