import { el, box, fmt } from './views.js';

// Match each physical close-up with a quantity already calculated by the lesson model.
// Units remain those of the displayed model, including m³/h for the pump curves.
export const closeups = {
  exchanger: [
    ['tubes', '管内流动', '直管束'],
    ['shell', '横掠管束', '弓形折流板'],
    ['head', '管箱折返', '管箱与分程隔板'],
    ['plate', '管口密封', '固定管板'],
    ['supports', '支座', '鞍式支座'],
  ],
  pump: [
    ['impeller', '叶片做功', '后弯叶片'],
    ['pump', '蜗壳集流', '渐扩蜗壳'],
    ['volute', '隔舌', '隔舌'],
    ['seal', '轴封', '机械密封'],
    ['shaft', '轴承', '滚动轴承'],
  ],
};

export function formulaFor(key, p, r, view = '', part = '') {
  if (key === 'exchanger') {
    if (['弓形折流板', '壳程接管', '壳体'].includes(part) || (!part && view === 'shell'))
      return [
        '壳侧横流',
        'uₛ = ṁₕ / (ρₕ Aₛ)',
        '折流板间距决定横流截面。流量相同，截面越小，壳侧平均横流速度越高。',
        `${fmt(p.hotFlow)} / (${fmt(p.hotRho)} × ${fmt(r.shellArea, 5)}) ≈ ${fmt(r.shellVelocity, 3)} m/s`,
        `实际间距 ${fmt(r.actualBaffle, 1)} mm，壳程压降 ${fmt(r.shellDp)} kPa。`,
      ];
    if (['直管束', '管程接管', '管箱与分程隔板'].includes(part) || (!part && ['tubes', 'head'].includes(view)))
      return [
        '管内流速',
        'uₜ = ṁᶜ / (ρᶜ Aₜ)',
        '把冷流体的体积流量除以单程流通面积。各程串联，一程中的各管并联。',
        `${fmt(r.coldFlow)} / (${fmt(p.coldRho)} × ${fmt(r.tubeArea, 5)}) ≈ ${fmt(r.tubeVelocity, 3)} m/s`,
        `共 ${p.tubes} 根管，分 ${p.passes} 程，每程 ${p.tubes / p.passes} 根。`,
      ];
    if (part === '固定管板' || (!part && view === 'plate'))
      return [
        '换热面积',
        'A = π dₒ L N',
        '按每根直管的管外圆周长与有效管长计算。总管数已包含所有管程。',
        `π × ${fmt(p.od / 1000, 5)} × ${fmt(p.length)} × ${p.tubes} ≈ ${fmt(r.area)} m²`,
        `管外径 ${p.od} mm，管心距 ${p.pitch} mm，当前布管容量 ${r.capacity} 根。`,
      ];
    if (p.mode !== 'rating')
      return [
        '结构校核',
        'Q = ε Qₘ',
        '当前输入属于反算条件。按已有结构与两侧流量，最大可传热量乘以换热效能得到设备换热量。',
        `${fmt(r.rating.epsilon, 5)} × ${fmt(r.qMax)} ≈ ${fmt(r.rating.q)} kW`,
        `校核出口为热侧 ${fmt(r.rating.hotOut)} °C、冷侧 ${fmt(r.rating.coldOut)} °C。`,
      ];
    const delta = r.deltaT;
    return [
      '传热速率',
      'Q = U A ΔTₘ',
      '总传热系数按管外面积折算。ΔTₘ 是校正后的平均温差，U 用 W/(m²·K)，换算为 kW 时除以 1 000。',
      `${fmt(r.u)} × ${fmt(r.area, 3)} × ${fmt(delta, 3)} / 1 000 ≈ ${fmt(r.q)} kW`,
      `热侧降温 ${fmt(p.hotIn - r.hotOut)} °C，冷侧升温 ${fmt(r.coldOut - p.coldIn)} °C。`,
    ];
  }
  if (key === 'pump') {
    if (
      ['后弯叶片', '叶轮轮毂', '前后盖板', '泵轴', '机械密封', '滚动轴承'].includes(part) ||
      (!part && ['impeller', 'seal', 'bearings'].includes(view))
    )
      return [
        '轴功率与效率',
        'P = Pₕ / η',
        '水力功率是液体获得的功率。把百分数效率换成小数，再反推泵组所需的轴功率。',
        `${fmt(r.hydraulic, 3)} / ${fmt(r.efficiency / 100, 4)} ≈ ${fmt(r.power, 3)} kW`,
        `单台泵流量 ${fmt(r.perPumpFlow)} m³/h，扬程 ${fmt(r.perPumpHead)} m。`,
      ];
    if (['渐扩蜗壳', '隔舌', '排出口'].includes(part) || (!part && view === 'volute'))
      return [
        '管路扬程',
        'Hₛ = H₀ + K Q²',
        '静扬程由系统给定。K 合并管路与阀门阻力，Q 用 m³/h，阻力损失随流量平方变化。',
        `${fmt(p.staticHead)} + ${fmt(r.kSystem, 6)} × ${fmt(r.flow, 3)}² ≈ ${fmt(r.system, 3)} m`,
        `出口阀相对全开增加 ${fmt(r.valveHead)} m 水头损失。`,
      ];
    return [
      '工作点',
      'Hₚ(Q) = Hₛ(Q)',
      '沿流量轴找到泵组扬程与管路所需扬程相等的位置。调整转速改变泵曲线，改变阀门开度移动管路曲线。',
      `Q = ${fmt(r.flow)} m³/h，Hₚ = Hₛ = ${fmt(r.head)} m`,
      `${fmt(r.shutoff)} − ${fmt((r.shutoff - r.head) / r.flow ** 2, 6)} Q² = ${fmt(p.staticHead)} + ${fmt(r.kSystem, 6)} Q²`,
    ];
  }
  if (key === 'pipe')
    return [
      '水头损失',
      'h = hᶠ + hⱼ',
      '总水头损失由沿程损失与局部损失相加。测压管液面差反映等径水平管的损失。',
      `${fmt(r.along, 4)} + ${fmt(r.minor, 4)} ≈ ${fmt(r.head, 4)} m`,
      `沿程损失取决于达西摩阻系数，当前 λ = ${fmt(r.friction, 5)}。`,
    ];
  return [
    '恒压过滤',
    't = a V² + b V',
    'V 为累计滤液体积，a 项反映滤饼阻力，b 项反映过滤介质阻力。对体积求导，取倒数并换算至每分钟，可得瞬时速率。',
    `${fmt(r.slope, 5)} × ${fmt(r.volume, 3)}² + ${fmt(r.intercept, 5)} × ${fmt(r.volume, 3)} ≈ ${fmt(p.time)} s`,
    `体积按 L 计，当前斜率 dV/dt = ${fmt(r.rate)} L/min。`,
  ];
}

// The tab and the strip use the same typeset equation. Keep text selectable and accessible.
export function equation(value) {
  const symbols = { ₕ: 'h', ₛ: 's', ₜ: 't', ₚ: 'p', ᶜ: 'c', ₘ: 'm', ₒ: 'o', '₀': '0', ᶠ: 'f', ⱼ: 'j' };
  return el(
    'span',
    { class: 'eq-math' },
    Array.from(value, (c) => (symbols[c] ? el('sub', {}, symbols[c]) : c)),
  );
}

export function review(key, p, r) {
  const entries = [];
  if (key === 'exchanger') {
    const hot = r.hotCapacity * (p.hotIn - r.rating.hotOut);
    const cold = r.coldCapacity * (r.rating.coldOut - p.coldIn);
    entries.push([
      '两侧热量',
      Math.abs(hot - cold) < 1e-6 * Math.max(1, hot),
      `放热 ${fmt(hot)} kW，吸热 ${fmt(cold)} kW。`,
    ]);
  } else if (key === 'pump') {
    entries.push(
      ['工作点交会', Math.abs(r.head - r.system) < 1e-6, `泵组 ${fmt(r.head, 3)} m，管路 ${fmt(r.system, 3)} m。`],
      [
        '流量范围',
        r.flow >= r.flowMin && r.flow <= r.flowMax,
        `当前 ${fmt(r.flow)} m³/h，换算测点覆盖 ${fmt(r.flowMin)}～${fmt(r.flowMax)} m³/h。`,
      ],
      [
        '功率关系',
        r.power >= r.hydraulic && r.power > 0,
        `水力功率 ${fmt(r.hydraulic)} kW，轴功率 ${fmt(r.power)} kW，效率 ${fmt(r.efficiency)}%。`,
      ],
    );
  } else if (key === 'pipe') {
    entries.push(
      ['流动状态', null, `Re = ${fmt(r.reynolds, 0)}，${r.regime}。`],
      ['损失构成', null, `沿程 ${fmt(r.along, 3)} m，局部 ${fmt(r.minor, 3)} m。`],
    );
  } else {
    entries.push(
      ['阻力组成', null, `滤饼 ${fmt(r.cakeResistance)} m⁻¹，介质 ${fmt(r.mediumResistance)} m⁻¹。`],
      [
        '过滤曲线',
        null,
        r.points.length ? `测点 ${r.points.length} 组，R² = ${fmt(r.r2, 4)}。` : '使用给定阻力参数计算。',
      ],
    );
  }
  const list = r.checks ?? [];
  for (const { label, ok, detail } of list) entries.push([label, ok, detail]);
  for (const warning of r.warnings ?? []) {
    if (!list.some(({ detail }) => warning.endsWith(detail))) entries.push(['适用范围', false, warning]);
  }
  return entries.map(([title, ok, text]) =>
    el(
      'section',
      { 'data-state': ok == null ? 'note' : ok ? 'ok' : 'review' },
      box('eq-check-title', el('strong', {}, title), el('small', {}, ok == null ? '读数' : ok ? '符合' : '留意')),
      el('p', {}, text),
    ),
  );
}
