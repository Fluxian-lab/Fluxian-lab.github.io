import { box, el, svg, fmt, action, plot } from './views.js';
const blue = 'var(--lb-blue)',
  orange = 'var(--lb-hot)',
  ink = 'var(--ink)',
  muted = 'var(--muted)';
const line = (x1, y1, x2, y2, stroke, extra = {}) => svg('line', { x1, y1, x2, y2, stroke, ...extra });
const mark = (cx, cy, r, fill) => svg('circle', { cx, cy, r, fill });
const text = (x, y, v, fill = muted, align = 'start') => svg('text', { x, y, fill, 'text-anchor': align }, v);

function streams(p, r, ref) {
  const low = Math.min(p.coldIn, ref?.coldIn ?? Infinity),
    high = Math.max(p.hotIn, ref?.hotIn ?? -Infinity);
  const position = (v) => ((v - low) / (high - low)) * 100;
  function pair(label, from, to, color, prior) {
    const a = position(from),
      b = position(to);
    const track = box(
      'eq-thermo',
      el('i', { style: 'left:' + Math.min(a, b) + '%;width:' + Math.abs(a - b) + '%' }),
      el('i', { class: 'eq-start', style: 'left:' + a + '%' }),
      el('i', { class: 'eq-now', style: 'left:' + b + '%' }),
      prior != null &&
        el('i', { class: 'eq-was', style: 'left:' + position(prior) + '%', title: '基准 ' + fmt(prior, 1) + ' °C' }),
    );
    track.setAttribute('aria-hidden', 'true');
    return box(
      'eq-temperature eq-' + color,
      el('span', { class: 'eq-' + color }, label),
      el('strong', {}, fmt(from, 1) + '°'),
      el('span', { class: 'eq-temp-line', 'aria-hidden': true }, '⟶'),
      el('strong', {}, fmt(to, 1) + ' °C'),
      track,
    );
  }
  return box(
    'eq-streams',
    pair('热侧', p.hotIn, r.rating.hotOut, 'hot', ref?.rating.hotOut),
    pair('冷侧', p.coldIn, r.rating.coldOut, 'cold', ref?.rating.coldOut),
    box(
      'eq-label eq-scale',
      el('span', {}, fmt(low, 1) + '°'),
      el('span', {}, ref ? '空心点为原出口温度' : '实心点为出口温度'),
      el('span', {}, fmt(high, 1) + ' °C'),
    ),
  );
}

export function readout(key, p, r, ref) {
  if (key === 'exchanger') return streams(p, r, ref);
  const pump = key === 'pump',
    pipe = key === 'pipe';
  const k = pump || pipe ? 'flow' : 'time',
    v = pump || pipe ? 'head' : 'volume';
  const xs = k === 'flow' ? 'Q / (m³/h)' : 't / s';
  const ys = pump ? 'H / m' : pipe ? '损失 / m' : 'V / L';
  const dataset = r.curve;
  const xx = key === 'filtration' ? p.time : r.flow;
  const yy = r[v];
  const xmax = Math.max(dataset.at(-1)[k], ref?.curve.at(-1)[k] ?? 0, 1e-9);
  const ymax = Math.max(...dataset.map((d) => d[v]), ref ? Math.max(...ref.curve.map((d) => d[v])) : 0, 1e-9) * 1.12;
  const X = (x) => 22 + (239 * x) / xmax,
    Y = (y) => 112 - (91 * y) / ymax;
  const root = svg('svg', {
    class: 'eq-plot',
    viewBox: '0 0 278 140',
    role: 'img',
    'aria-label': pump ? '泵与管路扬程曲线及工作点' : pipe ? '流量与总损失' : '过滤时间与滤液体积',
  });
  root.append(
    line(22, 18, 22, 112, muted),
    line(22, 112, 264, 112, muted),
    text(10, 12, ys),
    text(268, 133, xs, muted, 'end'),
    text(20, 128, '0', muted, 'end'),
  );
  for (const f of [0.25, 0.5, 0.75])
    root.append(line(22, Y(f * ymax), 263, Y(f * ymax), 'var(--lb-border)', { 'stroke-dasharray': '2 4' }));
  function curve(points, col, color, old = false) {
    const values = points.map((d) => [X(d[k]), Y(d[col])]);
    const coords = [];
    for (const [i, [x, y]] of values.entries()) {
      if (y < 17) {
        const prev = values[i - 1];
        if (prev && prev[1] >= 17) coords.push([prev[0] + ((x - prev[0]) * (17 - prev[1])) / (y - prev[1]), 17]);
        break;
      }
      coords.push([x, y]);
    }
    root.append(
      svg('polyline', {
        points: coords.map((pt) => pt.join(',')).join(' '),
        stroke: color,
        fill: 'none',
        'stroke-linejoin': 'round',
        'stroke-width': old ? 1.1 : 2.2,
        'stroke-dasharray': old ? '3 3' : 'none',
      }),
    );
  }
  if (ref) {
    curve(ref.curve, v, muted, true);
    if (pump) curve(ref.curve, 'system', muted, true);
  }
  curve(dataset, v, pump ? orange : blue);
  if (pump) curve(dataset, 'system', blue);
  const x = X(xx),
    y = Y(yy);
  if (ref) {
    const ox = X(k === 'time' ? (ref.time ?? ref.curve.at(-1).time) : ref.flow),
      oy = Y(ref[v]);
    root.append(svg('circle', { cx: ox, cy: oy, r: 4.8, fill: 'var(--lb-bg)', stroke: muted, 'stroke-width': 1.6 }));
    root.append(svg('circle', { cx: 64, cy: 8, r: 3.5, fill: 'none', stroke: muted }), text(71, 12, '原值'));
  }
  root.append(
    line(22, y, x, y, muted, { 'stroke-dasharray': '3 3' }),
    line(x, y, x, 112, muted, { 'stroke-dasharray': '3 3' }),
  );
  if (pump) {
    root.append(
      line(117, 8, 131, 8, orange, { 'stroke-width': 2.3 }),
      text(136, 12, '泵', orange),
      line(169, 8, 183, 8, blue, { 'stroke-width': 2.3 }),
      text(188, 12, '管路', blue),
    );
  }
  root.append(mark(x, y, 5.5, 'var(--lb-bg)'), mark(x, y, 3.6, ink));
  const point = fmt(xx, 1) + ' / ' + fmt(yy, 1);
  const side = x > 177;
  const top = Math.min(101, Math.max(33, y + (y < 46 ? 20 : -10)));
  const label = text(x + (side ? -7 : 7), top, point, ink, side ? 'end' : 'start');
  label.setAttribute('paint-order', 'stroke');
  label.setAttribute('stroke', 'var(--lb-bg)');
  label.setAttribute('stroke-width', '3');
  root.append(label);
  return root;
}

export function measurements(rows, before, initial) {
  return rows.map(([name, n, unit], i) => {
    const delta = before ? n - before[i][1] : 0;
    const change = Math.abs(delta) < 1e-10 ? '不变' : (delta > 0 ? '+' : '') + fmt(delta);
    const base = (before ?? initial)?.[i]?.[1];
    const gauge =
      base > 0 && Number.isFinite(n)
        ? el('i', {
            class: 'eq-gauge',
            'aria-hidden': 'true',
            title: (before ? '固定读数' : '初始算例') + ' ' + fmt(base) + ' ' + unit + '，满格为其 2 倍',
          })
        : null;
    if (gauge) {
      gauge.style.setProperty('--reading', Math.max(0, Math.min(100, (50 * n) / base)) + '%');
      if (n > base * 2) gauge.dataset.above = 'true';
    }
    return box(
      'eq-measure',
      el('span', {}, name, unit && el('small', {}, ' / ' + unit)),
      el('strong', {}, fmt(n)),
      gauge,
      before && el('em', { title: '基准 ' + fmt(before[i][1]) + ' ' + unit }, change),
    );
  });
}
export function facts(list) {
  return el(
    'dl',
    { class: 'eq-facts' },
    list.map(([k, v, u]) => [el('dt', {}, k), el('dd', {}, fmt(v), u ? ' ' + u : '')]),
  );
}

// Detailed classroom chart with the same model samples as the live readouts.
const charts = {
  pump: [
    [
      '扬程',
      'm',
      [
        ['head', '泵'],
        ['system', '管路'],
      ],
    ],
    ['轴功率', 'kW', [['power', '泵组轴功率']]],
    ['效率', '%', [['efficiency', '泵效率']]],
  ],
  pipe: [
    [
      '水头损失',
      'm',
      [
        ['head', '总损失'],
        ['along', '沿程'],
        ['minor', '局部'],
      ],
    ],
    ['摩阻系数', '', [['friction', '达西摩阻系数']]],
  ],
  filtration: [
    ['累计体积', 'L', [['volume', '滤液量']]],
    ['过滤速率', 'L/min', [['rate', '瞬时速率']]],
  ],
  exchanger: [
    [
      '出口温度',
      '°C',
      [
        ['hotOut', '热侧'],
        ['coldOut', '冷侧'],
      ],
    ],
    ['换热量', 'kW', [['q', '换热量']]],
    ['管程压降', 'kPa', [['tubeDp', '管程压降']]],
  ],
};
export function makeBoard(key) {
  let selected = 0,
    p,
    r,
    ref;
  const body = box('eq-graph-body');
  const tools = box(
    'eq-graphs',
    charts[key].map(([name], i) =>
      action(name, () => {
        selected = i;
        render();
      }),
    ),
  );
  const hint = el('p', {}, '移动指针、轻触曲线或用方向键逐点读数');
  const board = box('eq-board', tools, body, hint);
  const [x, xLabel] =
    key === 'exchanger'
      ? ['tubes', '总管数 / 根']
      : key === 'filtration'
        ? ['time', '时间 / s']
        : ['flow', '流量 / (m³/h)'];
  const xAt = (input, result) => input[x] ?? result[x];
  function render() {
    const [name, unit, lines] = charts[key][selected];
    const previous = ref ? { points: ref.result.curve, focus: xAt(ref.input, ref.result) } : null;
    const cap =
      key === 'pump' && selected === 0
        ? Math.max(r.shutoff, ref?.result.shutoff ?? 0) * 1.25
        : key === 'pipe' && selected === 1
          ? 3 * Math.max(r.friction, ref?.result.friction ?? 0)
          : undefined;
    const yLabel = name + (unit ? ' / ' + unit : '');
    [...tools.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)));
    body.replaceChildren(
      plot({
        points: r.curve,
        x,
        xLabel,
        focus: xAt(p, r),
        lines,
        previous,
        yLabel,
        title: xLabel + '与' + yLabel + '，左右方向键可逐点查阅',
        cap,
        interactive: true,
      }),
    );
    const foot = body.querySelector('.lb-legend');
    foot.prepend(el('strong', {}, xLabel));
  }
  return {
    board,
    show(input, result, baseline, reset = false) {
      if (reset) selected = 0;
      p = input;
      r = result;
      ref = baseline;
      render();
    },
  };
}
