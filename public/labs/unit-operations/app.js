import { pump, pipe, filtration } from './model.js';
import { challenges } from './challenges.js';
import { mount } from '../shared/bench.js';
import { action, box, el, explore, fmt, formulas, heading, para, plot, sources, table } from '../shared/views.js';

const field = (label, unit, min, max, slide) => ({ label, unit, min, max, slide });
const density = field('流体密度', 'kg/m³', 1, 30000);
const viscosity = field('动力黏度', 'mPa·s', 0.001, 1e5);
const data = (label, help) => ({ label, help: help + '。每行一组，至少三组，不含表头。' });
const rows = (list, keys) => list.map((p) => keys.map((k) => p[k]));
function figure(title, charts, state, ctx) {
  const current = state.chart ?? 0;
  return box(
    'lb-figure',
    box(
      'lb-bar',
      heading(title),
      box(
        'lb-segment',
        charts.map(([label], i) =>
          action(
            label,
            () => {
              state.chart = i;
              ctx.redraw();
              document.querySelectorAll('.lb-output .lb-bar button')[i]?.focus({ preventScroll: true });
            },
            { 'aria-pressed': String(current === i) },
          ),
        ),
      ),
    ),
    plot({ ...charts[current][1], title: charts[current][0] + ' · ' + title }),
  );
}

const pumping = {
  model: pump,
  geometry: () => import('./pump-geometry.js'),
  title: '离心泵',
  lesson: {
    name: '离心泵',
    subtitle: '单级单吸 · 蜗壳泵',
    challenges: challenges.pump,
    legend: [
      ['cold', '液体流向'],
      ['hot', '叶轮'],
    ],
    controls: [['valve'], ['speed'], ['staticHead', 0, 35, 0.5]],
    structure: [['mode'], ['resistance', 0.001, 0.02, 0.0005], ['density', 750, 1250, 1]],
    meters: (p, r) => [
      ['流量', r.flow, 'm³/h'],
      ['扬程', r.head, 'm'],
      ['轴功率', r.power, 'kW'],
    ],
    facts: (p, r) => [
      ['单泵流量', r.perPumpFlow, 'm³/h'],
      ['单泵扬程', r.perPumpHead, 'm'],
      ['泵效率', r.efficiency, '%'],
      ['阀门附加损失', r.valveHead, 'm'],
      ['关死扬程', r.shutoff, 'm'],
    ],
    formula: 'H泵(Q) = H管路(Q)',
    note: '画面为其中一台泵。上方读数和曲线为泵组工作点。叶轮按实际转速的 1/150 慢放。',
    concept: '出口阀改变管路阻力，转速改变泵特性。让两条曲线重新相交，比较同一输量下两种调节方式的轴功率。',
  },
  tabs: ['特性曲线'],
  fields: {
    mode: { label: '连接方式', options: { single: '单泵', series: '双泵串联', parallel: '双泵并联' } },
    speed: field('转速', 'r/min', 725, 1885, [725, 1885, 5]),
    valve: field('阀门开度', '%', 10, 100, [10, 100, 1]),
    staticHead: field('静扬程', 'm', 0, 100, [0, 50, 0.5]),
    resistance: field('管路阻力系数', 'm/(m³/h)²', 0.0001, 0.1, [0.0001, 0.03, 0.0001]),
    hours: field('运行时间', 'h', 0, 8760),
    density,
    data: data('单泵测点 · 1450 r/min', '流量 m³/h、扬程 m、效率 %。空白时采用教学样本'),
  },
  groups: [
    ['工作点调节', ['mode', 'speed', 'valve', 'staticHead', 'resistance']],
    ['运行条件', ['density', 'hours']],
    ['特性曲线拟合', ['data']],
  ],
  metrics: (_, r) => [
    ['流量 Q', r.flow, 'm³/h'],
    ['扬程 H', r.head, 'm'],
    ['效率 η', r.efficiency, '%'],
    ['总轴功率', r.power, 'kW'],
  ],
  summary: (p, r) => [
    ...pumping.metrics(p, r),
    ['单泵流量', r.perPumpFlow, 'm³/h'],
    ['单泵扬程', r.perPumpHead, 'm'],
    ['阀门附加损失', r.valveHead, 'm'],
    ['水力功率', r.hydraulic, 'kW'],
    ['轴功耗能', r.energy, 'kWh'],
    ['单位输量轴功耗', r.specific, 'kWh/m³'],
    ['扬程拟合 R²', r.fit.r2Head, ''],
    ['效率拟合 R²', r.fit.r2Efficiency, ''],
  ],
  view(p, r, _, state, ctx) {
    const spec = { x: 'flow', xLabel: '流量 / (m³/h)', points: r.curve, focus: r.flow };
    const dots = (k) =>
      r.points.map((point) => ({
        flow: point.flow * (p.speed / 1450) * (p.mode === 'parallel' ? 2 : 1),
        y: k === 'head' ? point.head * (p.speed / 1450) ** 2 * (p.mode === 'series' ? 2 : 1) : point.efficiency,
      }));
    const charts = [
      [
        '扬程',
        {
          ...spec,
          yLabel: '扬程 / m',
          lines: [
            ['head', '泵'],
            ['system', '管路'],
          ],
          dots: dots('head'),
          cap: 1.25 * r.shutoff,
        },
      ],
      ['效率', { ...spec, yLabel: '效率 / %', lines: [['efficiency', '泵效率']], dots: dots('efficiency') }],
      ['轴功率', { ...spec, yLabel: '轴功率 / kW', lines: [['power', '总轴功率']] }],
    ];
    const kWh = fmt(r.specific, 4);
    return box(
      'lb-pump',
      figure('工作点与特性曲线', charts, state, ctx),
      box(
        'lb-annotation',
        state.chart === 1
          ? para('拟合效率峰值为 ' + fmt(r.bepEfficiency) + '%，对应总流量 ' + fmt(r.bepFlow) + ' m³/h。')
          : state.chart === 2
            ? para('运行 ' + fmt(p.hours) + ' h 的轴功耗能为 ' + fmt(r.energy) + ' kWh，未计入电机损失。')
            : para(
                '泵与管路在 ' +
                  fmt(r.flow) +
                  ' m³/h 相交。阀门附加损失 ' +
                  fmt(r.valveHead) +
                  ' m，单位输量轴功耗 ' +
                  kWh +
                  ' kWh/m³。',
              ),
      ),
      explore(
        [
          ['阀门', '关小阀门，管路曲线变陡。试着把开度调到 50%，观察交点向哪边移。'],
          [
            '转速',
            '泵的转速降低时，扬程曲线下移。分别记录“节流至 50%”和“调速至 1250 r/min”，在接近相同的流量下比较轴功率。',
          ],
          [
            '串并联',
            p.mode === 'single'
              ? '切换到双泵。串联时同流量下扬程相加，并联时同扬程下流量相加。'
              : '每台泵承担 ' +
                fmt(r.perPumpFlow) +
                ' m³/h、' +
                fmt(r.perPumpHead) +
                ' m。改变静扬程，再比较两种连接方式。',
          ],
        ],
        state,
      ),
      el(
        'small',
        {},
        (p.data.trim() ? '输入测点' : '合成教学样本') +
          '按当前转速及连接方式折算。实心标记为工作点，曲线限于测点流量范围。',
      ),
    );
  },
  detail(p, r) {
    const f = r.fit;
    return box(
      'lb-section',
      formulas(
        [
          '01   单泵拟合 · 1450 r/min',
          `H = ${fmt(f.h0, 5)} − ${fmt(f.k, 6)} Q²    ·    η(%) = ${fmt(f.a, 5)} Q − ${fmt(f.b, 6)} Q²`,
          `流量 Q 用 m³/h，扬程用 m。按最小二乘法拟合，扬程 R² = ${fmt(f.r2Head, 5)}，效率 R² = ${fmt(f.r2Efficiency, 5)}。`,
        ],
        [
          '02   转速与管路',
          `n/n₀ = ${fmt(p.speed / 1450, 4)}    ·    H管 = ${p.staticHead} + ${fmt(r.kSystem, 6)} Q²`,
          '相似工况下，流量随转速成比例，扬程随转速平方变化，效率近似不变。相同泵串联叠加扬程，并联叠加流量。阀门附加阻力系数取 0.00225 × [(100/开度)² − 1]。',
        ],
        [
          '03   联立两条曲线',
          `H泵 = H管 = ${fmt(r.head, 4)} m    ·    Q = ${fmt(r.flow, 4)} m³/h`,
          `折算后的测点范围为 ${fmt(r.flowMin)} ～ ${fmt(r.flowMax)} m³/h。关死扬程估算为 ${fmt(r.shutoff)} m。`,
        ],
        [
          '04   功率与耗能',
          `P轴 = ρgQH / (3.6 × 10⁶ η) = ${fmt(r.power, 4)} kW`,
          `效率按小数代入。轴功耗能 ${fmt(r.energy, 3)} kWh，单位输量 ${fmt(r.specific, 5)} kWh/m³。关死点轴功率按拟合模型取极限。`,
        ],
      ),
      heading(p.data.trim() ? '输入单泵测点' : '合成单泵样本'),
      table(['流量 / (m³/h)', '扬程 / m', '效率 / %'], rows(r.points, ['flow', 'head', 'efficiency'])),
      sources([
        {
          title: 'Hydraulic Institute · 离心泵特性曲线',
          url: 'https://datatool.pumps.org/pump-fundamentals/pump-curves',
        },
        { title: 'Hydraulic Institute · 串联和并联', url: 'https://datatool.pumps.org/pump-fundamentals/combined' },
      ]),
    );
  },
  csv: (r) => [
    ['原始单泵 Q (m³/h)', 'H (m)', 'η (%)'],
    ...rows(r.points, ['flow', 'head', 'efficiency']),
    [],
    ['流量 (m³/h)', '泵扬程 (m)', '管路扬程 (m)', '泵效率 (%)', '总轴功率 (kW)'],
    ...rows(r.curve, ['flow', 'head', 'system', 'efficiency', 'power']),
  ],
};

const piping = {
  model: pipe,
  title: '管路阻力',
  lesson: {
    name: '管路阻力',
    subtitle: '等径水平管 · 测压管',
    challenges: challenges.pipe,
    art: () => import('./process-art.js'),
    legend: [
      ['cold', '流动方向'],
      ['hot', '局部阻力'],
    ],
    controls: [['flow'], ['diameter'], ['local', 0, 20, 0.5]],
    structure: [['length'], ['roughness', 0, 0.5, 0.005], ['viscosity', 0.1, 5, 0.1]],
    meters: (p, r) => [
      ['流速', r.velocity, 'm/s'],
      ['总损失', r.head, 'm'],
      ['压降', r.drop, 'kPa'],
    ],
    facts: (p, r) => [
      ['流型', r.regime, ''],
      ['雷诺数', Math.round(r.reynolds), ''],
      ['沿程损失', r.along, 'm'],
      ['局部损失', r.minor, 'm'],
      ['达西摩阻系数', fmt(r.friction, 5), ''],
    ],
    formula: 'h = (λ L / d + Σζ) u² / (2g)',
    note: '测压管表示相对压头。阀件代表等效局部阻力，图中的开度只作示意。',
    concept: '同一水平管段内，测压管的液面差反映水头损失。改变内径时，流速、雷诺数和沿程摩阻系数都会改变。',
  },
  tabs: ['阻力曲线'],
  fields: {
    flow: field('体积流量', 'm³/h', 0.0001, 1e5, [0.01, 30, 0.01]),
    diameter: field('管内径', 'mm', 3, 3000, [10, 200, 1]),
    length: field('管长', 'm', 0.01, 1e6, [1, 200, 1]),
    roughness: field('绝对粗糙度', 'mm', 0, 150),
    local: field('局部阻力系数之和 Σζ', '', 0, 1e4),
    density,
    viscosity,
  },
  groups: [
    ['管路与流量', ['flow', 'diameter', 'length', 'roughness', 'local']],
    ['流体物性', ['density', 'viscosity']],
  ],
  metrics: (_, r) => [
    ['流速', r.velocity, 'm/s'],
    ['雷诺数 Re', fmt(r.reynolds, 0), ''],
    ['流型', r.regime, ''],
    ['压降', r.drop, 'kPa'],
  ],
  summary: (p, r) => [
    ...piping.metrics(p, r),
    ['达西摩阻系数', r.friction, ''],
    ['沿程损失', r.along, 'm'],
    ['局部损失', r.minor, 'm'],
    ['总损失', r.head, 'm'],
    ['水力功率损失', r.power, 'kW'],
  ],
  view(p, r, _, state, ctx) {
    const spec = { x: 'flow', xLabel: '流量 / (m³/h)', points: r.curve, focus: p.flow };
    return box(
      'lb-pipe',
      figure(
        '管路特性',
        [
          [
            '水头损失',
            {
              ...spec,
              yLabel: '损失 / m',
              lines: [
                ['head', '总损失'],
                ['along', '沿程'],
                ['minor', '局部'],
              ],
            },
          ],
          ['摩阻系数', { ...spec, yLabel: 'Darcy f', lines: [['friction', '摩阻系数']], cap: r.friction * 3 }],
        ],
        state,
        ctx,
      ),
      box(
        'lb-annotation',
        para(
          `沿程损失占 ${fmt((100 * r.along) / r.head, 1)}%，局部损失占 ${fmt((100 * r.minor) / r.head, 1)}%。当前水力功率损失 ${fmt(r.power, 4)} kW。`,
        ),
      ),
      explore(
        [
          [
            '流型',
            `本管路在 ${fmt(r.laminarFlow, 4)} m³/h 时 Re = 2 000，在 ${fmt(r.turbulentFlow, 4)} m³/h 时 Re = 4 000。试试低流量算例。`,
          ],
          ['管径', '保持流量不变，减小管径会同时增大流速和长径比。观察压降随之如何变化。'],
          ['局部阻力', '把 Σζ 设为零，观察总损失曲线与沿程损失曲线是否重合。'],
        ],
        state,
      ),
    );
  },
  detail(p, r) {
    return box(
      'lb-section',
      formulas(
        [
          '01   管内平均流速',
          `u = 4Q / (3600πd²) = ${fmt(r.velocity, 5)} m/s`,
          '将内径换为 ' + fmt(p.diameter / 1000, 5) + ' m，流量按 m³/h 输入。',
        ],
        [
          '02   流型与摩阻',
          `Re = ρud/μ = ${fmt(r.reynolds, 1)}    ·    f = ${fmt(r.friction, 6)}`,
          '层流区 Re ≤ 2 000 时取 64/Re。Re ≥ 4 000 时求解 Colebrook 方程。中间用三次插值展示趋势。相对粗糙度为 ' +
            fmt(p.roughness / p.diameter, 6) +
            '。',
        ],
        [
          '03   阻力叠加',
          `h = (fL/d + Σζ) u²/(2g) = ${fmt(r.along, 5)} + ${fmt(r.minor, 5)} = ${fmt(r.head, 5)} m`,
          '按满管、稳态、不可压缩流体计算，仅计沿程及局部损失。',
        ],
        [
          '04   压力与功率',
          `Δp = ρgh = ${fmt(r.drop, 5)} kPa    ·    P = ${fmt(r.power, 5)} kW`,
          '压降换算为 kPa 后，乘以 m³/s 表示的体积流量得到水力功率损失。',
        ],
      ),
      sources([
        { title: 'US EPA · EPANET 水力学模型', url: 'https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P10113EM.txt' },
        { title: 'Cornell · Colebrook 方程', url: 'https://www.cs.cornell.edu/courses/cs4220/2022sp/hw/hw4.jl.html' },
      ]),
    );
  },
  csv: (r) => [
    ['流量 (m³/h)', '流速 (m/s)', 'Re', 'Darcy f', '沿程损失 (m)', '局部损失 (m)', '总损失 (m)'],
    ...rows(r.curve, ['flow', 'velocity', 'reynolds', 'friction', 'along', 'minor', 'head']),
  ],
};

const filtering = {
  model: filtration,
  title: '恒压过滤',
  lesson: {
    name: '恒压过滤',
    subtitle: '加压过滤 · 滤饼形成',
    challenges: challenges.filtration,
    art: () => import('./process-art.js'),
    legend: [
      ['cold', '滤液'],
      ['hot', '滤饼'],
    ],
    controls: [['time'], ['pressure'], ['area']],
    structure: [
      ['viscosity', 0.1, 4, 0.1],
      ['solids', 5, 80, 1],
      ['alpha', 0.2, 4, 0.1],
    ],
    meters: (p, r) => [
      ['滤液体积', r.volume, 'L'],
      ['瞬时速率', r.rate, 'L/min'],
      ['时间', p.time, 's'],
    ],
    facts: (p, r) => [
      ['滤饼比阻', r.alpha, '10¹¹ m/kg'],
      ['介质阻力', r.medium, '10¹⁰ m⁻¹'],
      ['过滤通量', r.flux, 'L/(m²·min)'],
      ['拟合优度', r.r2 ?? '未拟合', ''],
    ],
    formula: 't / V = aV + b',
    note: '拖动过滤时间改变滤饼与量筒液位。流迹演示当前瞬时速率。',
    concept: '在恒定压差下，滤饼逐渐增厚，流动阻力升高。累计滤液仍会增加，但滤液流出的瞬时速率逐渐降低。',
  },
  tabs: ['过滤曲线'],
  fields: {
    area: field('过滤面积', 'm²', 0.001, 1e4, [0.1, 5, 0.1]),
    pressure: field('过滤压差', 'kPa', 0.01, 1e4, [10, 500, 5]),
    time: field('过滤时间', 's', 0, 1e7, [0, 1800, 5]),
    viscosity,
    alpha: { ...field('滤饼比阻', '10¹¹ m/kg', 0.0001, 1e5), show: (p) => !p.data.trim() },
    medium: { ...field('过滤介质阻力', '10¹⁰ m⁻¹', 0.0001, 1e5), show: (p) => !p.data.trim() },
    solids: field('单位滤液干固体量', 'kg/m³', 0.001, 5000),
    data: data('累计体积与时间', '累计滤液 L、累计时间 s。提供测点后由回归求比阻与介质阻力'),
  },
  groups: [
    ['过滤条件', ['area', 'pressure', 'time']],
    ['物性与阻力', ['viscosity', 'solids', 'alpha', 'medium']],
    ['测点回归', ['data']],
  ],
  metrics: (_, r) => [
    ['滤液体积', r.volume, 'L'],
    ['瞬时速率', r.rate, 'L/min'],
    ['比阻', r.alpha, '10¹¹ m/kg'],
    ['介质阻力', r.medium, '10¹⁰ m⁻¹'],
  ],
  summary: (p, r) => [
    ...filtering.metrics(p, r),
    ['通量', r.flux, 'L/(m²·min)'],
    ['滤饼阻力', r.cakeResistance, 'm⁻¹'],
    ['斜率', r.slope, 's/L²'],
    ['截距', r.intercept, 's/L'],
    ['回归 R²', r.r2, ''],
  ],
  view(p, r, _, state, ctx) {
    const spec = { x: 'time', xLabel: '时间 / s', points: r.curve, focus: p.time };
    const dots = (k) => r.points.map((d) => ({ ...d, y: d[k] }));
    return box(
      'lb-filter',
      figure(
        '恒压过滤',
        [
          ['滤液量', { ...spec, yLabel: '累计体积 / L', lines: [['volume', '滤液']], dots: dots('volume') }],
          ['速率', { ...spec, yLabel: '速率 / (L/min)', lines: [['rate', '瞬时速率']] }],
          [
            '线性化',
            {
              x: 'volume',
              xLabel: '体积 / L',
              points: r.curve,
              focus: r.volume,
              yLabel: 't/V / (s/L)',
              lines: [['ratio', 't/V']],
              dots: dots('ratio'),
            },
          ],
        ],
        state,
        ctx,
      ),
      box(
        'lb-annotation',
        para(
          `t/V = ${fmt(r.slope, 6)} V + ${fmt(r.intercept, 5)}${r.r2 == null ? '，由给定阻力计算。' : '，测点回归 R² = ' + fmt(r.r2, 5) + '。改变实验条件会重新拟合阻力。'}`,
        ),
      ),
      explore(
        [
          ['滤饼', '恒定压差下，滤饼逐渐变厚。切换“速率”，观察单位时间内的滤液增量。'],
          ['介质', '在 t/V 对 V 图上，纵轴截距反映初始介质阻力。零过滤量处显示的是极限值。'],
          ['测点', '选择“测点回归”，在线性化图上核对测点。要比较压差，请先清空测点并固定两项阻力。'],
        ],
        state,
      ),
    );
  },
  detail(p, r) {
    return box(
      'lb-section',
      formulas(
        [
          '01   恒压过滤方程',
          't = aV² + bV    ·    t/V = aV + b',
          '假定滤饼不可压缩，过滤面积与压差恒定。以 L 和 s 代入，a = ' +
            fmt(r.slope, 7) +
            ' s/L²，b = ' +
            fmt(r.intercept, 7) +
            ' s/L。',
        ],
        [
          '02   反算物性',
          'a = μαc / (2Δp A² × 10⁶)    ·    b = μRₘ / (Δp A × 10³)',
          '物性与压差换成 SI 单位，体积从 m³ 换算到 L。输入测点时最小二乘拟合 t/V 对 V，否则由给定物性求斜率和截距。',
        ],
        [
          '03   滤液与通量',
          `dV/dt = 60 / (2aV + b) = ${fmt(r.rate, 4)} L/min`,
          `在 ${p.time} s 已收集 ${fmt(r.volume, 4)} L 滤液，当前通量为 ${fmt(r.flux, 4)} L/(m²·min)。`,
        ],
      ),
      r.points.length
        ? table(
            ['滤液 / L', '时间 / s', 't/V · s/L'],
            r.points.map((d) => [d.volume, d.time, fmt(d.ratio, 5)]),
          )
        : null,
      sources([
        {
          title: 'University of South Wales · 恒压过滤方程',
          url: 'https://pure.southwales.ac.uk/ws/portalfiles/portal/3112497/PhD_Ivo_Oliveira.pdf#page=54',
        },
      ]),
    );
  },
  csv: (r) => [
    ['测点体积 (L)', '累计时间 (s)', 't/V (s/L)'],
    ...rows(r.points, ['volume', 'time', 'ratio']),
    [],
    ['时间 (s)', '体积 (L)', '速率 (L/min)', 't/V (s/L)'],
    ...rows(r.curve, ['time', 'volume', 'rate', 'ratio']),
  ],
};

export function start(root, signal, graphics) {
  mount(root, signal, '化工原理单元操作交互实验软件', { pump: pumping, pipe: piping, filtration: filtering }, graphics);
}
