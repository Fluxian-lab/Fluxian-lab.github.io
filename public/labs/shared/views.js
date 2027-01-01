// Insert values as text nodes, including imported records and model diagnostics.
function element(node, attrs, children) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (typeof v === 'function') node.addEventListener(k, v);
    else if (v != null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  node.append(...children.flat(Infinity).filter((v) => v !== null && v !== undefined && v !== false));
  return node;
}
export const el = (tag, attrs, ...children) => element(document.createElement(tag), attrs, children);
export const svg = (tag, attrs, ...children) =>
  element(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, children);
export const box = (cls, ...children) => el('div', { class: cls }, children);
export const action = (title, click, attrs) => el('button', { type: 'button', click, ...attrs }, title);
export const para = (...text) => el('p', {}, text);
export const heading = (title) => el('h3', {}, title);
export const fmt = (v, digits = 2) => {
  if (v == null) return '—';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) throw Error('结果超出可显示范围，请检查参数。');
  if (v !== 0 && (Math.abs(v) < 10 ** -digits || Math.abs(v) >= 1e7)) return v.toExponential(2);
  return Number(v.toFixed(digits)).toString();
};
export function table(labels, rows) {
  return box(
    'lb-scroll',
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          labels.map((title) => el('th', { scope: 'col' }, title)),
        ),
      ),
      el(
        'tbody',
        {},
        rows.map((row) =>
          el(
            'tr',
            {},
            row.map((value, i) => (i ? el('td', {}, value) : el('th', { scope: 'row' }, value))),
          ),
        ),
      ),
    ),
  );
}
export const formulas = (...items) =>
  box(
    'lb-math',
    items.map(([name, eq, comment]) =>
      el('section', {}, heading(name), el('div', { class: 'lb-eq' }, eq), comment && para(comment)),
    ),
  );
export const sources = (items) =>
  el(
    'details',
    { class: 'lb-sources' },
    el('summary', {}, '公式与资料来源'),
    items.map(({ title, url }) => el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, title, ' ↗')),
  );

// A small teaching note stays beside the drawing without covering the equipment or axes.
export function explore(notes, state) {
  const note = el('p', { 'aria-live': 'polite' });
  const buttons = notes.map(([name], i) => action(name, () => choose(i)));
  function choose(i) {
    state.part = i;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    note.textContent = notes[i][1];
  }
  choose(state.part ?? 0);
  return box('lb-explore', box('lb-segment', buttons), note);
}

const lineColors = ['var(--lb-hot)', 'var(--lb-blue)', 'var(--lb-ok)'];
function scale(values, zero) {
  let min = Math.min(...values),
    max = Math.max(...values);
  if (zero) min = Math.min(min, 0);
  if (max === min) {
    min = Math.max(0, min - 1);
    max += 1;
  }
  const rough = (max - min) / 4;
  const place = 10 ** Math.floor(Math.log10(rough));
  const step = place * [1, 2, 2.5, 5, 10].find((n) => n * place >= rough - 1e-14 * rough);
  const start = Math.floor(min / step);
  const end = Math.ceil(max / step);
  return {
    lo: start * step,
    hi: end * step,
    ticks: Array.from({ length: end - start + 1 }, (_, i) => (start + i) * step),
  };
}
const tick = (x) => (x === 0 ? '0' : String(Number(x.toPrecision(4))));
export function plot({
  points,
  x,
  xLabel,
  yLabel,
  lines,
  focus,
  ref,
  dots = [],
  zero = true,
  title,
  cap,
  previous,
  interactive = false,
}) {
  const X = scale(
    [...points, ...dots, ...(previous?.points ?? [])].map((r) => r[x]),
    false,
  );
  const yValues = lines.flatMap(([k]) => points.map((r) => r[k])).concat(dots.map((d) => d.y));
  if (previous) for (const [k] of lines) for (const point of previous.points) yValues.push(point[k]);
  if (ref != null) yValues.push(ref);
  const Y = scale(cap ? yValues.map((n) => Math.min(n, cap)) : yValues, zero);
  const left = 74,
    top = 20,
    right = 619,
    bottom = 263;
  const sx = (v) => left + ((right - left) * (v - X.lo)) / (X.hi - X.lo);
  const sy = (v) => bottom - ((bottom - top) * (v - Y.lo)) / (Y.hi - Y.lo);
  const chart = svg('svg', { viewBox: '0 0 650 304', class: 'lb-chart', role: 'img', 'aria-label': title });
  const text = (x, y, v, anchor = 'middle') => svg('text', { x, y, 'text-anchor': anchor }, v);
  for (const t of Y.ticks)
    chart.append(
      svg('path', { d: `M${left} ${sy(t)}H${right}`, class: 'grid' }),
      text(left - 10, sy(t) + 5, tick(t), 'end'),
    );
  for (const t of X.ticks)
    chart.append(svg('path', { d: `M${sx(t)} ${top}V${bottom}`, class: 'grid' }), text(sx(t), bottom + 25, tick(t)));
  chart.append(svg('path', { d: `M${left} ${top}V${bottom}H${right}`, class: 'axis' }));
  if (ref != null)
    chart.append(svg('path', { d: `M${left} ${sy(ref)}H${right}`, stroke: 'var(--muted)', 'stroke-dasharray': '6 5' }));
  // Clip steep system curves at the plotted scale so the operating point stays visible.
  function series(dataset, k, index, prior) {
    let path = '';
    dataset.forEach((p, i) => {
      const last = dataset[i - 1];
      if (last && last[k] > Y.hi !== p[k] > Y.hi) {
        const at = last[x] + ((Y.hi - last[k]) * (p[x] - last[x])) / (p[k] - last[k]);
        path += (last[k] > Y.hi ? 'M' : 'L') + sx(at) + ' ' + top;
      }
      if (p[k] <= Y.hi) path += (path ? 'L' : 'M') + sx(p[x]) + ' ' + sy(p[k]);
    });
    chart.append(
      svg('path', {
        d: path,
        fill: 'none',
        stroke: lineColors[index],
        'stroke-width': prior ? 1.8 : 3,
        opacity: prior ? 0.68 : 1,
        'stroke-dasharray': prior ? '9 5' : index === 2 && !previous ? '5 4' : null,
      }),
    );
  }
  if (previous) {
    lines.forEach(([k], index) => series(previous.points, k, index, true));
    const old = previous.points.reduce((a, b) =>
      Math.abs(a[x] - previous.focus) < Math.abs(b[x] - previous.focus) ? a : b,
    );
    for (const [k] of lines)
      if (old[k] <= Y.hi)
        chart.append(
          svg('circle', {
            cx: sx(old[x]),
            cy: sy(old[k]),
            r: 6,
            fill: 'var(--lb-bg)',
            stroke: 'var(--muted)',
            'stroke-width': 2,
          }),
        );
  }
  lines.forEach(([k], index) => series(points, k, index, false));
  for (const p of dots) {
    if (p.y <= Y.hi)
      chart.append(
        svg('circle', {
          cx: sx(p[x]),
          cy: sy(p.y),
          r: 4,
          fill: 'var(--lb-bg)',
          stroke: 'var(--ink)',
          'stroke-width': 1.8,
        }),
      );
  }
  const nearest = (v) => points.reduce((a, p) => (Math.abs(p[x] - v) < Math.abs(a[x] - v) ? p : a));
  const mark = nearest(focus);
  const fx = sx(mark[x]),
    fy = sy(mark[lines[0][0]]);
  chart.append(
    svg('path', { d: `M${fx} ${bottom}V${fy}H${left}`, stroke: 'var(--ink)', fill: 'none', 'stroke-dasharray': '3 5' }),
    svg('circle', { cx: fx, cy: fy, r: 7, fill: 'var(--lb-bg)', stroke: 'var(--ink)', 'stroke-width': 2.5 }),
    svg('circle', { cx: fx, cy: fy, r: 3, fill: 'var(--ink)' }),
  );
  if (interactive) {
    for (const [k] of lines.slice(1)) {
      if (mark[k] === mark[lines[0][0]] || mark[k] > Y.hi) continue;
      chart.append(svg('circle', { cx: fx, cy: sy(mark[k]), r: 5, fill: 'var(--ink)' }));
    }
  }
  const cursor = svg('path', { stroke: 'var(--muted)', 'stroke-dasharray': '2 3', visibility: 'hidden' });
  chart.append(cursor);
  // Keep the operating point fixed while a student samples the curves.
  const probes = [];
  if (interactive) {
    cursor.setAttribute('stroke', 'var(--ink)');
    cursor.setAttribute('stroke-width', '1.6');
    cursor.setAttribute('stroke-dasharray', '4 3');
    lines.forEach(([key], i) => {
      const dot = svg('circle', {
        class: 'lb-probe',
        r: 5.5,
        fill: 'var(--lb-bg)',
        stroke: lineColors[i],
        'stroke-width': 3,
        visibility: 'hidden',
      });
      chart.append(dot);
      probes.push([key, dot]);
    });
  }
  const readout = el('div', { class: 'lb-readout' });
  const describe = (p) => {
    const prefix = interactive ? (p === mark ? '工况　' : '查点　') : '';
    readout.textContent = [
      prefix + xLabel + '  ' + fmt(p[x], 3),
      ...lines.map(([key, label]) => label + '  ' + fmt(p[key], 3)),
    ].join('    ·    ');
  };
  let cursorAt = points.indexOf(mark);
  const follow = (p) => {
    cursorAt = points.indexOf(p);
    cursor.setAttribute('d', 'M' + sx(p[x]) + ' ' + top + 'V' + bottom);
    cursor.setAttribute('visibility', interactive && p === mark ? 'hidden' : 'visible');
    for (const [key, dot] of probes) {
      const visible = p !== mark && p[key] >= Y.lo && p[key] <= Y.hi;
      dot.setAttribute('visibility', visible ? 'visible' : 'hidden');
      if (visible) {
        dot.setAttribute('cx', sx(p[x]));
        dot.setAttribute('cy', sy(p[key]));
      }
    }
    describe(p);
    if (interactive) {
      chart.setAttribute('aria-valuetext', readout.textContent);
      chart.setAttribute('aria-valuenow', p[x]);
    }
  };
  describe(mark);
  if (interactive) {
    chart.setAttribute('role', 'slider');
    chart.setAttribute('tabindex', 0);
    chart.setAttribute('aria-valuemin', points[0][x]);
    chart.setAttribute('aria-valuemax', points.at(-1)[x]);
    chart.setAttribute('aria-valuetext', readout.textContent);
    chart.setAttribute('aria-valuenow', mark[x]);
    chart.addEventListener('keydown', (e) => {
      const pos = {
        ArrowRight: cursorAt + 1,
        ArrowUp: cursorAt + 1,
        ArrowLeft: cursorAt - 1,
        ArrowDown: cursorAt - 1,
        Home: 0,
        End: points.length - 1,
        Escape: points.indexOf(mark),
      }[e.key];
      if (pos == null) return;
      e.preventDefault();
      follow(points[Math.max(0, Math.min(points.length - 1, pos))]);
    });
  }
  function pointFrom(e) {
    const m = chart.getScreenCTM();
    if (!m) return;
    const u = (e.clientX - m.e) / m.a;
    const p = nearest(X.lo + ((u - left) * (X.hi - X.lo)) / (right - left));
    follow(p);
  }
  chart.addEventListener('pointermove', pointFrom);
  chart.addEventListener('pointerdown', pointFrom);
  function clear() {
    follow(mark);
    cursor.setAttribute('visibility', 'hidden');
  }
  chart.addEventListener('pointerleave', (e) => {
    if (!interactive || e.pointerType !== 'touch') clear();
  });
  chart.addEventListener('blur', clear);
  return box(
    'lb-plot',
    box(
      'lb-legend',
      el('strong', {}, yLabel),
      lines.map(([, name], i) => el('span', { style: 'color:' + lineColors[i] }, '━ ', name)),
      previous && el('span', {}, '┄ 基准'),
      ref != null ? el('span', {}, '┄ 目标 ', fmt(ref)) : null,
      dots.length ? el('span', {}, '○ 测点') : null,
    ),
    chart,
    readout,
  );
}
