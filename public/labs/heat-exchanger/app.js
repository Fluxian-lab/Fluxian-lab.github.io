import * as model from './model.js';
import { challenges } from './challenges.js';
import { mount } from '../shared/bench.js';
import { action, box, el, fmt, formulas, heading, para, plot, sources, svg, table } from '../shared/views.js';

const fields = {
  ...model.fields,
  mode: { label: '计算任务', options: { design: '求冷侧出口', flow: '求冷侧流量', rating: '校核双侧出口' } },
  hotOut: { ...model.fields.hotOut, show: (p) => p.mode !== 'rating' },
  coldOut: { ...model.fields.coldOut, show: (p) => p.mode === 'flow' },
  coldFlow: { ...model.fields.coldFlow, show: (p) => p.mode !== 'flow' },
  margin: { ...model.fields.margin, show: (p) => p.mode !== 'rating' },
  passes: { ...model.fields.passes, options: { 2: '2', 4: '4', 6: '6', 8: '8' } },
  tubes: { ...model.fields.tubes, slide: [2, 400, 2], multipleOf: 'passes' },
  baffle: { ...model.fields.baffle, slide: [50, 600, 5] },
};
const groups = [
  ['冷热流体', ['mode', 'hotIn', 'hotOut', 'hotFlow', 'coldIn', 'coldOut', 'coldFlow']],
  ['管束与壳体', ['tubes', 'passes', 'shell', 'length', 'baffle', 'od', 'wall', 'pitch', 'wallK']],
  ['热侧物性 · 壳程', ['hotCp', 'hotRho', 'hotMu', 'hotK', 'hotFouling']],
  ['冷侧物性 · 管程', ['coldCp', 'coldRho', 'coldMu', 'coldK', 'coldFouling']],
  ['筛选条件', ['margin', 'tubeLimit', 'shellLimit']],
];
const hot = 'var(--lb-hot)',
  cold = 'var(--lb-blue)',
  fg = 'var(--ink)';
const path = (d, stroke = fg, width = 1.6) => svg('path', { d, stroke, 'stroke-width': width, fill: 'none' });
const label = (x, y, text, color = fg, align = 'middle') =>
  svg('text', { x, y, fill: color, 'text-anchor': align }, text);
const seq = (n) => Array.from({ length: n }, (_, i) => i);

// Longitudinal cutaway. One line stands for a tube pass; the plate view uses actual tube coordinates.
function drawing(p, r, state) {
  const art = svg('svg', {
    viewBox: '0 0 660 257',
    class: 'lb-hx',
    'aria-label': '一壳程 ' + p.passes + ' 管程换热器剖面示意',
  });
  const shell = svg(
    'g',
    {},
    path('M63 56H73M91 56H133M151 56H597V200H527M509 200H91M73 200H63V56'),
    path('M73 56V25h18v31M68 25h28M73 200v31h18v-31M68 231h28'),
    path('M133 56V25h18v31M128 25h28M509 200v31h18v-31M504 231h28'),
    path('M143 201l-8 16h46l-8-16m283 0-8 16h46l-8-16'),
  );
  for (const x of [58, 101, 111, 544, 554, 597])
    shell.append(svg('rect', { x, y: 49, width: 5, height: 158, stroke: fg, fill: 'var(--lb-bg)' }));
  art.append(shell);
  const n = Math.min(32, r.baffles);
  const plates = svg('g', {}),
    tubes = svg('g', {}),
    fluid = svg('g', {});
  // Two end nozzles and alternating baffle windows.
  let stream = 'M142 22V73';
  for (let i = 0; i < n; i++) {
    const x = 162 + (336 * (i + 0.5)) / n;
    const y = i % 2 ? 74 : 182;
    plates.append(path(`M${x} ${i % 2 ? 200 : 56}V${i % 2 ? 93 : 163}`, fg, Math.min(4, 70 / n)));
    const inset = Math.min(9, 85 / n);
    stream += ` L${x - inset} ${y}h${2 * inset}`;
  }
  stream += ' L518 181V235m-5-8 5 8 5-8';
  fluid.append(
    path(stream, hot, 3.3),
    label(142, 16, `热进  ${fmt(p.hotIn, 1)} °C`, hot),
    label(518, 253, `热出  ${fmt(r.hotOut, 1)} °C`, hot),
    path('M137 42l5 8 5-8', hot, 2.2),
  );
  const dy = 120 / p.passes;
  for (let i = 0; i < p.passes; i++) {
    const y = 68 + dy * (i + 0.5),
      dir = i % 2 ? -1 : 1;
    const start = i === 0 ? 82 : dir > 0 ? 110 : 548;
    const end = i === p.passes - 1 ? 82 : dir > 0 ? 548 : 110;
    tubes.append(
      path(`M${start} ${y}H${end}`, cold, 2.5),
      path(`M${330 - 7 * dir} ${y - 4}l${7 * dir} 4 ${-7 * dir} 4`, cold, 2),
    );
    if (i < p.passes - 1) {
      const edge = dir > 0 ? 548 : 110;
      tubes.append(
        path(`M${edge} ${y}c${39 * dir} 0 ${39 * dir} ${dy} 0 ${dy}`, cold, 2.5),
        path(`M${dir > 0 ? 64 : 596} ${y + dy / 2}H${dir > 0 ? 109 : 550}`),
      );
    }
  }
  tubes.append(
    path(`M82 21V${68 + dy / 2}M82 ${188 - dy / 2}V235M77 43l5 8 5-8M77 227l5 8 5-8`, cold, 2.5),
    label(58, 28, '冷进', cold, 'end'),
    label(58, 47, fmt(p.coldIn, 1) + ' °C', cold, 'end'),
    label(62, 222, '冷出', cold, 'end'),
    label(62, 241, fmt(r.coldOut, 1) + ' °C', cold, 'end'),
  );
  art.append(
    plates,
    fluid,
    tubes,
    label(330, 35, `${p.tubes} 根  ×  ${fmt(p.length)} m`),
    label(330, 229, '折流板 ' + r.baffles + ' 块'),
  );
  const notes = [
    [
      '壳程',
      fluid,
      `热流体横掠管束，流速 ${fmt(r.shellVelocity, 3)} m/s。壳侧压降 ${fmt(r.shellDp)} kPa，允许 ${p.shellLimit} kPa。`,
    ],
    [
      '管程',
      tubes,
      `冷流体分 ${p.passes} 程，每程 ${p.tubes / p.passes} 根。管内流速 ${fmt(r.tubeVelocity, 3)} m/s，管程压降 ${fmt(r.tubeDp)} kPa。`,
    ],
    [
      '折流板',
      plates,
      `共 ${r.baffles} 块，实际间隔 ${fmt(r.actualBaffle, 1)} mm。减小间距可提高壳侧流速，也会增加压降。`,
    ],
  ];
  const note = el('p', { 'aria-live': 'polite' });
  function choose(i) {
    state.part = i;
    notes.forEach(([, g], j) => {
      g.setAttribute('opacity', i === j ? 1 : 0.48);
      buttons[j].setAttribute('aria-pressed', String(i === j));
    });
    note.textContent = notes[i][2];
  }
  const buttons = notes.map(([name, g], i) => {
    g.style.cursor = 'pointer';
    g.addEventListener('click', () => choose(i));
    return action(name, () => choose(i));
  });
  if (state.part != null) choose(state.part);
  else
    note.textContent =
      '点选流路或部件，查看流速和压降。蓝线表示管程。' + (r.baffles > n ? '折流板简绘，完整数量见设备剖视。' : '');
  return box(
    'lb-drawing',
    box(
      'lb-bar',
      heading(p.mode === 'rating' ? '结构校核 · 出口温度' : '设计工况 · 目标温度'),
      box(
        'lb-legend',
        el('span', { style: 'color:' + hot }, '━ 热流体'),
        el('span', { style: 'color:' + cold }, '━ 冷流体'),
      ),
    ),
    art,
    box('lb-explore', box('lb-segment', buttons), note),
  );
}

function plate(p, r) {
  const radius = p.shell / 2,
    size = p.shell * 1.06;
  const disc = svg(
    'svg',
    {
      viewBox: [-size / 2, -size / 2, size, size].join(' '),
      class: 'lb-plate',
      role: 'img',
      'aria-label': '实际排管投影，共 ' + p.tubes + ' 个孔，分为 ' + p.passes + ' 程',
    },
    svg('circle', { cx: 0, cy: 0, r: radius, stroke: fg, 'stroke-width': p.shell / 180, fill: 'var(--lb-bg)' }),
  );
  for (const y of r.partitionY) {
    const end = Math.sqrt(radius ** 2 - y ** 2);
    disc.append(path(`M${-end} ${y}H${end}`, fg, p.shell / 330));
  }
  for (const { x, y, pass } of r.points) {
    const color = pass % 2 ? cold : hot;
    disc.append(
      svg(
        'circle',
        { cx: x, cy: y, r: p.od / 2, stroke: color, 'stroke-width': p.od * 0.08, fill: color, 'fill-opacity': 0.14 },
        svg('title', {}, `第 ${pass} 程   x = ${fmt(x)} mm   y = ${fmt(y)} mm`),
      ),
    );
  }
  return disc;
}

const metrics = (p, r) => [
  [p.mode === 'rating' ? '实际热负荷' : '设计热负荷', r.q, 'kW'],
  ['总传热系数', fmt(r.u, 1), 'W/(m²·K)'],
  [p.mode === 'rating' ? '管外面积' : '所需面积', r.requiredArea, 'm²'],
  p.mode === 'rating' ? ['换热效能', r.epsilon * 100, '%'] : ['面积裕量', r.margin, '%'],
];
function summary(p, r) {
  return [
    ['热负荷', r.q, 'kW'],
    ['热侧出口', r.hotOut, '°C'],
    ['冷侧出口', r.coldOut, '°C'],
    ['冷侧流量', r.coldFlow, 'kg/s'],
    ['总传热系数', r.u, 'W/(m²·K)'],
    ['校正系数 F', r.f, ''],
    ['有效温差', r.deltaT, 'K'],
    ['现有面积', r.area, 'm²'],
    ...(p.mode === 'rating'
      ? []
      : [
          ['所需面积', r.requiredArea, 'm²'],
          ['面积裕量', r.margin, '%'],
        ]),
    ['管程压降', r.tubeDp, 'kPa'],
    ['壳程压降', r.shellDp, 'kPa'],
    ['现有结构热负荷', r.rating.q, 'kW'],
    ['现有结构热出口', r.rating.hotOut, '°C'],
    ['现有结构冷出口', r.rating.coldOut, '°C'],
    ['复核提示', r.warnings.length, '项'],
  ];
}

function view(p, r, tab, state, ctx) {
  const rating = p.mode === 'rating';
  const suggestion = rating
    ? null
    : box(
        'lb-suggest',
        r.suggestedTubes == null
          ? para('当前壳径和管程下，筛选区间内没有可行管数。请复核流速、温差或压降。')
          : para(`满足筛选条件的最少管数为 ${r.suggestedTubes} 根，当前 ${p.tubes} 根。`),
        r.suggestedTubes != null &&
          r.suggestedTubes !== p.tubes &&
          action('采用 ' + r.suggestedTubes + ' 根', () => ctx.set({ tubes: r.suggestedTubes })),
      );
  if (tab === 1) {
    const mode = state.trend ?? 0;
    return box(
      'lb-layout',
      box(
        'lb-plate-row',
        plate(p, r),
        box(
          'lb-key',
          heading('正三角形排管'),
          para(
            `壳径 ${p.shell} mm，管心距 ${p.pitch} mm。每程 ${p.tubes / p.passes} 根，可排总数 ${r.capacity} 根。图中相邻管程以不同颜色区分。`,
          ),
          suggestion,
          para('在估算容量的 50%～100% 内按整管程逐档复算，保持其余结构参数不变。'),
        ),
      ),
      box(
        'lb-bar',
        heading('管数与实际性能'),
        box(
          'lb-segment',
          ['热负荷', '压降'].map((name, i) =>
            action(
              name,
              () => {
                state.trend = i;
                ctx.redraw();
                document.querySelectorAll('.lb-output .lb-bar button')[i]?.focus({ preventScroll: true });
              },
              { 'aria-pressed': String(i === mode) },
            ),
          ),
        ),
      ),
      plot({
        title: '不同总管数下的实际性能',
        points: r.curve,
        x: 'tubes',
        xLabel: '总管数 / 根',
        focus: p.tubes,
        ...(!mode
          ? { lines: [['q', '实际热负荷']], yLabel: '热负荷 / kW', zero: false, ref: rating ? null : r.q }
          : {
              lines: [
                ['tubeDp', '管程'],
                ['shellDp', '壳程'],
              ],
              yLabel: '压降 / kPa',
            }),
      }),
      para('改变左侧管数，图中圆点跟随当前结构。按 Kern 法固定管心距和壳径时，壳程平均流速不随总管数改变。'),
    );
  }
  return box(
    'lb-overview',
    drawing(p, r, state),
    box(
      'lb-annotation',
      para(
        `热侧 ${fmt(r.hotFlow, 3)} kg/s，冷侧 ${fmt(r.coldFlow, 3)} kg/s。现有面积 ${fmt(r.area)} m²，按现有结构校核可传热 ${fmt(r.rating.q)} kW，热侧出口 ${fmt(r.rating.hotOut)} °C，冷侧出口 ${fmt(r.rating.coldOut)} °C。`,
      ),
    ),
    suggestion,
    el(
      'details',
      { class: 'lb-checks' },
      el('summary', {}, '逐项校核 · ' + r.checks.filter((c) => c.ok).length + ' / ' + r.checks.length + ' 满足'),
      table(
        ['项目', '判断', '依据'],
        r.checks.map((c) => [c.label, c.ok ? '满足' : '复核', c.detail]),
      ),
    ),
  );
}
function detail(p, r) {
  return box(
    'lb-section',
    formulas(
      [
        '01   热量衡算',
        `Q = Cₕ (T₁ − T₂) = C冷 (t₂ − t₁) = ${fmt(r.q, 3)} kW`,
        `Cₕ = ${fmt(r.hotCapacity, 3)} kW/K，冷侧热容流率 ${fmt(r.coldCapacity, 3)} kW/K。两侧热量差 ${fmt(r.balanceError, 6)} kW。`,
      ],
      [
        '02   温差校正',
        `ΔTₘ = F × ΔTₗₘ = ${fmt(r.f, 5)} × ${fmt(r.lmtd, 4)} = ${fmt(r.deltaT, 4)} K`,
        `逆流端差为 ${fmt(r.end1, 4)} K 和 ${fmt(r.end2, 4)} K。对数平均温差为两端差之差除以其比值的自然对数，端差相等时取该端差。按一壳程偶数管程校正。`,
      ],
      [
        '03   管外基准热阻',
        `1/Uₒ = 1/hₒ + Rₒ + dₒ ln(dₒ/dᵢ)/(2λ) + (Rᵢ + 1/hᵢ)dₒ/dᵢ`,
        `清洁传热系数 ${fmt(r.uClean)} W/(m²·K)，计入污垢后为 ${fmt(r.u)} W/(m²·K)。`,
      ],
    ),
    table(
      ['热阻项', '热阻 / (m²·K/W)', '占比'],
      r.resistances.map((v) => [v.label, fmt(v.value, 7), fmt(v.percent, 1) + '%']),
    ),
    formulas(
      [
        '04   面积与效能',
        `A = πdₒLN = ${fmt(r.area, 4)} m²    ·    ε = ${fmt(r.rating.epsilon, 5)}    ·    NTU = ${fmt(r.rating.ntu, 5)}`,
        (p.mode === 'rating'
          ? '按现有结构用效能法求出口，再用温差法核对。'
          : `按目标 Q 求 A需 = Q/(UₒΔTₘ) = ${fmt(r.requiredArea, 4)} m²，再以所需面积用效能法反算。`) +
          (r.saturated ? '接近极限温差。' : `两种方法差 ${fmt(r.crossError, 6)} kW。`),
      ],
      [
        '05   流动与传热',
        `Δp管 = (f L/dᵢ + 4) Nₚ ρu²/2    ·    Δp壳 = fₛ (Nᵦ+1) Dₛ ρu²/(2dₑ)`,
        `管内径 ${fmt(r.di)} mm，壳侧当量直径 ${fmt(r.de)} mm。管侧用 ${r.tubeMethod}，壳侧用 Kern。`,
      ],
    ),
    table(
      ['参数', '管程', '壳程'],
      [
        ['速度 / (m/s)', r.tubeVelocity, r.shellVelocity],
        ['Re', r.tubeRe, r.shellRe],
        ['Pr', r.tubePr, r.shellPr],
        ['Nu', r.tubeNu, r.shellNu],
        ['h / (W/(m²·K))', r.hi, r.ho],
        ['摩擦因子', r.tubeFriction, r.shellFriction],
        ['压降 / kPa', r.tubeDp, r.shellDp],
      ].map(([name, a, b]) => [name, fmt(a, 4), fmt(b, 4)]),
    ),
    heading('模型范围'),
    el(
      'ul',
      {},
      model.assumptions.map((t) => el('li', {}, t)),
    ),
    sources(model.sources),
  );
}
function csv(r) {
  return [
    ['校核项', '判断', '依据'],
    ...r.checks.map((c) => [c.label, c.ok ? '满足' : '复核', c.detail]),
    [],
    ['管数', '面积 (m²)', '实际热负荷 (kW)', '热出 (°C)', '冷出 (°C)', '管降 (kPa)', '壳降 (kPa)', 'U (W/m²K)'],
    ...r.curve.map((v) => [v.tubes, v.area, v.q, v.hotOut, v.coldOut, v.tubeDp, v.shellDp, v.u]),
    [],
    ['管程', '管心 x (mm)', '管心 y (mm)'],
    ...r.points.map((v) => [v.pass, v.x, v.y]),
  ];
}
export function start(root, signal, graphics) {
  mount(
    root,
    signal,
    '列管换热器交互设计软件',
    {
      exchanger: {
        model,
        geometry: () => import('./exchanger-geometry.js'),
        title: '列管换热器设计',
        lesson: {
          name: '列管换热器',
          subtitle: '固定管板 · 一壳程',
          challenges,
          flat: (p, r) => drawing({ ...p, mode: 'rating' }, { ...r, ...r.rating }, {}),
          legend: [
            ['hot', '热流体'],
            ['cold', '冷流体'],
          ],
          controls: [
            ['hotFlow', 2, 16, 0.1],
            ['coldFlow', 5, 35, 0.5],
            ['baffle', 50, 500, 10],
            ['hotIn', 20, 140, 1],
            ['coldIn', 0, 60, 1],
          ],
          structure: [['passes'], ['tubes', 2, 180, 2], ['length', 1, 6, 0.1], ['shell', 300, 700, 10]],
          meters: (p, r) => [
            ['换热量', r.rating.q, 'kW'],
            ['管程压降', r.tubeDp, 'kPa'],
            ['壳程压降', r.shellDp, 'kPa'],
          ],
          facts: (p, r) => [
            ['热侧出口', r.rating.hotOut, '°C'],
            ['冷侧出口', r.rating.coldOut, '°C'],
            ['折流板', r.baffles, '块'],
            ['壳侧横流速度', r.shellVelocity, 'm/s'],
            ['管内流速', r.tubeVelocity, 'm/s'],
            ['每程根数', p.tubes / p.passes, '根'],
          ],
          note: '图中按现有结构校核出口温度。流线表示走向，疏密和速度用于对比。',
          formula: 'Q = U A ΔTₘ',
          concept: '折流板让热流体反复横掠管束。减小间距会加快壳侧流动，也会增加压降。计算时以管外面积为基准。',
        },
        tabs: ['工况总览', '布管与选型'],
        fields,
        groups,
        metrics,
        summary,
        view,
        detail,
        csv,
      },
    },
    graphics,
  );
}
