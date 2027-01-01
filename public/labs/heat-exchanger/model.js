/**
 * 列管换热器课程设计。热液走壳，冷液走管；一壳程、偶数管程。
 * 物性取定性温度下的常数，忽略散热及相变。全部面积与热阻折算到管外。
 * 输入与返回值使用 fields 标注的课堂单位，传热和压降公式内部使用 SI。
 */
export const sources = [
  { title: 'Fakheri (2003) · 对数平均温差校正', url: 'https://doi.org/10.1115/1.1571078' },
  { title: 'ht.hx · 单壳程效能与温差校正算例', url: 'https://ht.readthedocs.io/en/stable/ht.hx.html' },
  {
    title: 'ht.conv_internal · Hausen 与 Gnielinski 关联式',
    url: 'https://ht.readthedocs.io/en/release/ht.conv_internal.html',
  },
  { title: 'Energies 10 (2017) 1156 · Kern 法，式 11、13 至 17', url: 'https://doi.org/10.3390/en10081156' },
  {
    title: 'NPTEL · 换热器管壳程压降',
    url: 'https://archive.nptel.ac.in/content/storage2/courses/103103032/module8/lec36/1.html',
  },
];

export const assumptions = [
  '两侧均为单相液体，示例物性为教学假设。按各侧平均温度复核物性，壁面黏度修正取 1。',
  '热侧走单壳程，冷侧走偶数管程。按有效管长计算管外面积，忽略环境散热与轴向导热。',
  '管束采用正三角形排列。壳壁预留 10 mm，按等面积分程，各分隔带宽 10 mm。布管结果仅供初选。',
  '壳侧按 Kern 法估算，弓形折流板近似等距，间隔数取管长与名义间距之比的最近整数，忽略旁流、漏流及接管损失。',
  '管侧按光滑圆管计算，折返等局部损失每程估计为 4 个速度头。管壁热阻按圆筒导热计算。',
  'F ≥ 0.75、管速 0.5～3 m/s 及壳侧横流速度 0.2～1.5 m/s 作为本例筛选条件，可据实际介质重新评估。',
  '建议管数按估算容量的 50%～100% 逐档筛选，取满足面积裕量、流速、压降、关联式与几何约束的最少根数。',
];

const field = (label, unit, min, max, step) => ({ label, unit, min, max, step });

export const fields = {
  hotIn: field('热侧入口', '°C', -100, 500, 1),
  hotOut: field('热侧出口', '°C', -100, 500, 1),
  hotFlow: field('热侧流量', 'kg/s', 0.01, 500, 0.01),
  coldIn: field('冷侧入口', '°C', -100, 500, 1),
  coldOut: field('冷侧出口', '°C', -100, 500, 1),
  coldFlow: field('冷侧流量', 'kg/s', 0.01, 500, 0.01),
  od: field('管外径', 'mm', 12, 60, 0.1),
  wall: field('管壁厚度', 'mm', 0.5, 8, 0.1),
  length: field('有效管长', 'm', 0.5, 15, 0.1),
  pitch: field('管心距', 'mm', 15, 100, 0.1),
  shell: field('壳体内径', 'mm', 150, 1200, 1),
  baffle: field('折流板间距', 'mm', 50, 1200, 1),
  tubes: field('总管数', '根', 2, 6000, 1),
  passes: field('管程数', '程', 2, 8, 2),
  wallK: field('管壁导热系数', 'W/(m·K)', 1, 500, 0.1),
  hotCp: field('热侧比热容', 'kJ/(kg·K)', 0.1, 10, 0.01),
  hotRho: field('热侧密度', 'kg/m³', 100, 3000, 1),
  hotMu: field('热侧动力黏度', 'mPa·s', 0.01, 500, 0.01),
  hotK: field('热侧导热系数', 'W/(m·K)', 0.01, 5, 0.001),
  hotFouling: field('壳程污垢热阻', 'm²·K/W', 0, 0.01, 0.00001),
  coldCp: field('冷侧比热容', 'kJ/(kg·K)', 0.1, 10, 0.01),
  coldRho: field('冷侧密度', 'kg/m³', 100, 3000, 1),
  coldMu: field('冷侧动力黏度', 'mPa·s', 0.01, 500, 0.01),
  coldK: field('冷侧导热系数', 'W/(m·K)', 0.01, 5, 0.001),
  coldFouling: field('管程污垢热阻', 'm²·K/W', 0, 0.01, 0.00001),
  shellLimit: field('壳程允许压降', 'kPa', 0.1, 1000, 0.1),
  tubeLimit: field('管程允许压降', 'kPa', 0.1, 1000, 0.1),
  margin: field('目标面积裕量', '%', 0, 100, 1),
};

export const defaults = {
  mode: 'design',
  hotIn: 85,
  hotOut: 55,
  hotFlow: 8,
  coldIn: 20,
  coldOut: 35,
  coldFlow: 17,
  od: 19,
  wall: 2,
  length: 3,
  pitch: 25,
  shell: 400,
  baffle: 200,
  tubes: 144,
  passes: 2,
  wallK: 45,
  hotCp: 4.19,
  hotRho: 978,
  hotMu: 0.4,
  hotK: 0.66,
  hotFouling: 0.00018,
  coldCp: 4.18,
  coldRho: 996,
  coldMu: 0.85,
  coldK: 0.61,
  coldFouling: 0.00018,
  shellLimit: 50,
  tubeLimit: 50,
  margin: 10,
};

export const presets = [
  { name: '热水冷却', input: { ...defaults } },
  {
    name: '轻油冷却',
    input: {
      ...defaults,
      mode: 'flow',
      hotIn: 115,
      hotOut: 75,
      hotFlow: 5,
      coldOut: 40,
      hotCp: 2.26,
      hotRho: 790,
      hotMu: 1.3,
      hotK: 0.13,
      hotFouling: 0.00035,
      tubes: 100,
      passes: 4,
      baffle: 150,
    },
  },
  {
    name: '结垢后校核',
    input: { ...defaults, mode: 'rating', hotFouling: 0.0005, coldFouling: 0.0007 },
  },
];

const { PI, sqrt, log, hypot } = Math;
function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function validateField(key, value) {
  const { min, max, label, unit } = fields[key];
  ensure(Number.isFinite(value), `${label}需要填写有效数字。`);
  ensure(value >= min && value <= max, `${label}应在 ${min}～${max} ${unit} 之间。`);
}

function validate(p) {
  ensure(['design', 'flow', 'rating'].includes(p.mode), '请选择热量衡算、流量反算或结构校核。');
  for (const key of Object.keys(fields)) {
    if (key === 'hotOut' && p.mode === 'rating') continue;
    if (key === 'coldOut' && p.mode !== 'flow') continue;
    if (key === 'coldFlow' && p.mode === 'flow') continue;
    validateField(key, p[key]);
  }
  ensure(p.hotIn > p.coldIn, '热侧入口必须高于冷侧入口。');
  if (p.mode !== 'rating') {
    ensure(p.hotIn > p.hotOut && p.hotOut > p.coldIn, '热侧出口必须低于热侧入口且高于冷侧入口。');
  }
  if (p.mode === 'flow') {
    ensure(p.coldIn < p.coldOut && p.coldOut < p.hotIn, '冷侧出口必须高于冷侧入口且低于热侧入口。');
  }
  ensure(p.od > 2 * p.wall, '管外径必须大于两倍管壁厚度。');
  ensure(p.pitch > p.od, '管心距必须大于管外径，才能留出壳程通道。');
  ensure([2, 4, 6, 8].includes(p.passes), '单壳程模型支持 2、4、6 或 8 管程。');
  ensure(Number.isInteger(p.tubes) && p.tubes % p.passes === 0, '总管数须为管程数的整数倍，以保证各程分配均匀。');
  ensure(p.baffle <= p.length * 500, '有效管长至少要容纳两个折流间隔，请缩小间距或增加管长。');
}

// 等面积横向分区。由圆弓形面积反解分隔板的纵坐标。
function partition(radius, fraction) {
  if (fraction === 0.5) return 0;
  let low = -1,
    high = 1;
  const target = PI * (fraction - 0.5);
  for (let i = 0; i < 48; i++) {
    const z = (low + high) / 2;
    if (Math.asin(z) + z * sqrt(1 - z * z) < target) low = z;
    else high = z;
  }
  return ((low + high) * radius) / 2;
}

function bundle({ od, shell, pitch, passes, tubes }) {
  const partitionY = Array.from({ length: passes - 1 }, (_, i) => partition(shell / 2, (i + 1) / passes));
  const strips = Array.from({ length: passes }, () => []);
  const radius = (shell - od) / 2 - 10;
  const rowPitch = (pitch * sqrt(3)) / 2;
  const gap = (od + 10) / 2;
  // 从中间分隔带向两侧对称排管。镜像首排的竖向间隔不小于管心距。
  for (let row = 0; ; row++) {
    const y = Math.max(gap, pitch / 2) + row * rowPitch;
    if (y > radius) break;
    if (partitionY.some((cut) => Math.abs(cut - y) < gap)) continue;
    const strip = partitionY.filter((cut) => cut < y).length;
    const xLimit = sqrt(radius * radius - y * y);
    const offset = (row % 2) / 2;
    for (let col = Math.ceil(-xLimit / pitch - offset); col <= xLimit / pitch - offset; col++) {
      const x = (col + offset) * pitch;
      strips[strip].push({ x, y, pass: strip + 1 });
      strips[passes - 1 - strip].push({ x, y: -y, pass: passes - strip });
    }
  }
  const capacity = passes * Math.min(...strips.map((strip) => strip.length));
  ensure(capacity > 0, '分程带内无可用管位，请增大壳径、减小管心距或减少管程。');
  ensure(tubes <= capacity, `按当前分程和间隙最多可排 ${capacity} 根，请减少管数、调整管程或增大壳径。`);
  const points = strips.flatMap((strip) => {
    strip.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));
    return strip.slice(0, tubes / passes);
  });
  return { points, partitionY, capacity };
}

// 三角形单元中自由流通面积的四倍除以润湿周长。压降中的系数为 4 倍 Fanning 系数。
function shellSide(p) {
  const spans = Math.round((p.length * 1000) / p.baffle);
  const baffles = spans - 1;
  const actualBaffle = (p.length * 1000) / spans;
  const de = (4 * ((sqrt(3) * p.pitch ** 2) / 2 - (PI * p.od ** 2) / 4)) / (PI * p.od);
  const shellArea = ((p.shell * actualBaffle * (p.pitch - p.od)) / p.pitch) * 1e-6;
  const shellVelocity = p.hotFlow / (p.hotRho * shellArea);
  const shellRe = (p.hotRho * shellVelocity * de) / p.hotMu;
  const shellPr = (p.hotCp * p.hotMu) / p.hotK;
  const shellNu = 0.36 * shellRe ** 0.55 * Math.cbrt(shellPr);
  const ho = (shellNu * p.hotK * 1000) / de;
  const shellFriction = Math.exp(0.576 - 0.19 * log(shellRe));
  const shellDp = (((shellFriction * spans * p.shell) / de) * p.hotRho * shellVelocity ** 2) / 2000;
  return { baffles, actualBaffle, de, shellArea, shellVelocity, shellRe, shellPr, shellNu, ho, shellFriction, shellDp };
}

// 层流取恒壁温入口段平均 Nu；过渡段在两端值之间插值，以便课堂上连续调节。
function tubeCorrelation(re, pr, aspect) {
  function laminar(r) {
    const gz = (r * pr) / aspect;
    return { nu: 3.66 + (0.0668 * gz) / (1 + 0.04 * gz ** (2 / 3)), friction: 64 / r };
  }
  function turbulent(r) {
    const friction = (0.79 * log(r) - 1.64) ** -2;
    const nu = ((friction / 8) * (r - 1000) * pr) / (1 + 12.7 * sqrt(friction / 8) * (pr ** (2 / 3) - 1));
    return { nu, friction };
  }
  if (re <= 2300) return { ...laminar(re), tubeMethod: 'Hausen' };
  if (re >= 4000) return { ...turbulent(re), tubeMethod: 'Gnielinski' };
  const left = laminar(2300);
  const right = turbulent(4000);
  const t = (re - 2300) / 1700;
  return {
    nu: left.nu * (1 - t) + right.nu * t,
    friction: left.friction * (1 - t) + right.friction * t,
    tubeMethod: '过渡插值',
  };
}

function tubeSide(p, count, ho) {
  const di = p.od - 2 * p.wall;
  const tubeArea = (((count / p.passes) * PI) / 4) * (di / 1000) ** 2;
  const tubeVelocity = p.coldFlow / (p.coldRho * tubeArea);
  const tubeRe = (p.coldRho * tubeVelocity * di) / p.coldMu;
  const tubePr = (p.coldCp * p.coldMu) / p.coldK;
  const aspect = (p.length * 1000) / di;
  const { nu: tubeNu, friction: tubeFriction, tubeMethod } = tubeCorrelation(tubeRe, tubePr, aspect);
  const hi = (tubeNu * p.coldK * 1000) / di;
  const tubeDp = ((tubeFriction * aspect + 4) * p.passes * p.coldRho * tubeVelocity ** 2) / 2000;
  const ratio = p.od / di;
  const wallResistance = ((p.od / 1000) * log(ratio)) / (2 * p.wallK);
  const clean = 1 / ho + wallResistance + ratio / hi;
  const uClean = 1 / clean;
  const u = 1 / (clean + p.hotFouling + p.coldFouling * ratio);
  const area = ((PI * p.od) / 1000) * p.length * count;
  return {
    di,
    tubeArea,
    tubeVelocity,
    tubeRe,
    tubePr,
    tubeNu,
    hi,
    tubeFriction,
    tubeDp,
    tubeMethod,
    wallResistance,
    uClean,
    u,
    area,
  };
}

function resistanceBreakdown(p, tube, shell) {
  const ratio = p.od / tube.di;
  return [
    { label: '壳侧对流', value: 1 / shell.ho },
    { label: '壳侧污垢', value: p.hotFouling },
    { label: '管壁导热', value: tube.wallResistance },
    { label: '管侧污垢', value: p.coldFouling * ratio },
    { label: '管侧对流', value: ratio / tube.hi },
  ].map(({ label, value }) => ({ label, value, percent: value * tube.u * 100 }));
}

// 比热用 kJ/(kg·K)，热容流率即 kW/K，故 Q 用 kW。
function heatBalance(p) {
  const hotCapacity = p.hotFlow * p.hotCp;
  const inletDelta = p.hotIn - p.coldIn;
  let targetQ = null;
  if (p.mode !== 'rating') {
    targetQ = hotCapacity * (p.hotIn - p.hotOut);
    if (p.mode === 'flow') {
      p.coldFlow = targetQ / (p.coldCp * (p.coldOut - p.coldIn));
      validateField('coldFlow', p.coldFlow);
    }
  }
  const coldCapacity = p.coldFlow * p.coldCp;
  const minCapacity = Math.min(hotCapacity, coldCapacity);
  const cr = minCapacity / Math.max(hotCapacity, coldCapacity);
  const epsilonMax = 2 / (1 + cr + hypot(1, cr));
  const qMax = inletDelta * minCapacity;
  if (targetQ !== null) {
    p.coldOut = p.coldIn + targetQ / coldCapacity;
    ensure(p.coldOut < p.hotIn, '所需冷侧出口已达到或超过热侧入口，请增加冷侧流量或减小热负荷。');
    ensure(
      targetQ < qMax * epsilonMax * (1 - 1e-12),
      `目标热负荷超出单壳程极限 ${(qMax * epsilonMax).toFixed(2)} kW。请减小温升或降温幅度，单纯增加面积无效。`,
    );
  }
  return { targetQ, hotCapacity, coldCapacity, minCapacity, cr, qMax, epsilonMax };
}

// 工况校核。单壳程、偶数管程效能，等价于指数形式且不会因 NTU 很大而溢出。
function rate(p, heat, u, area) {
  const { hotCapacity, coldCapacity, minCapacity, cr, qMax } = heat;
  const ntu = (u * area) / (1000 * minCapacity);
  const s = hypot(1, cr);
  const t = Math.tanh((ntu * s) / 2);
  const epsilon = (2 * t) / ((1 + cr) * t + s);
  const q = epsilon * qMax;
  return { ntu, epsilon, q, hotOut: p.hotIn - q / hotCapacity, coldOut: p.coldIn + q / coldCapacity };
}

// 单壳程 F 公式以两股温变表示，避免热容流率相等时 R-1 作分母。
// 求差用 log1p；两个端差完全相等时对数平均值取连续极限。
function temperatureDifference(p, heat, rating) {
  const q = heat.targetQ ?? rating.q;
  const hotChange = q / heat.hotCapacity;
  const coldChange = q / heat.coldCapacity;
  const inletDelta = p.hotIn - p.coldIn;
  const end1 = inletDelta - coldChange;
  const end2 = inletDelta - hotChange;
  const diff = end1 - end2;
  const lmtd = diff === 0 ? end1 : diff / Math.log1p(diff / end2);
  const norm = hypot(hotChange, coldChange);
  const ratio = norm / (end1 + end2);
  // 接近单壳程极限时，出口温度的有限精度已不足以独立反求高 NTU。
  const saturated = p.mode === 'rating' && ratio > 1 - 1e-7;
  const deltaT = saturated ? q / (rating.ntu * heat.minCapacity) : norm / (2 * Math.atanh(ratio));
  ensure(deltaT > 0 && Number.isFinite(deltaT), '当前端温差接近计算极限，请降低换热目标或调整流量。');
  const f = Math.min(1, deltaT / lmtd);
  return { end1, end2, lmtd, deltaT, f, saturated };
}

const tubeRange = (tube) =>
  tube.tubeRe <= 2300 || (tube.tubeRe >= 4000 && tube.tubeRe <= 5e6 && tube.tubePr > 0.5 && tube.tubePr <= 2000);
const tubeSpeed = (tube) => tube.tubeVelocity >= 0.5 && tube.tubeVelocity <= 3;
const shellSpeed = (shell) => shell.shellVelocity >= 0.2 && shell.shellVelocity <= 1.5;
const shellRange = (shell) => shell.shellRe >= 2000 && shell.shellRe < 1e6;
const baffleRange = (p, shell) => shell.actualBaffle >= 0.2 * p.shell && shell.actualBaffle <= p.shell;
const pitchRange = (p) => p.pitch >= 1.25 * p.od;
const areaMargin = (tube, requiredUA) => ((tube.area * tube.u) / requiredUA - 1) * 100;

function review(p, tube, shell, delta, margin, capacity) {
  const warnings = [];
  const checks = [];
  const check = (label, ok, detail) => {
    checks.push({ label, ok, detail });
    if (!ok) warnings.push(`${label}：${detail}`);
  };
  if (p.mode !== 'rating') {
    check('面积裕量', margin + 1e-8 >= p.margin, `实际 ${margin.toFixed(1)}%，目标至少 ${p.margin}%。`);
  }
  check('温差校正', delta.f >= 0.75, `F = ${delta.f.toFixed(3)}，本例按 F ≥ 0.75 筛选。`);
  check('管程压降', tube.tubeDp <= p.tubeLimit, `${tube.tubeDp.toFixed(2)} kPa，上限 ${p.tubeLimit} kPa。`);
  check('壳程压降', shell.shellDp <= p.shellLimit, `${shell.shellDp.toFixed(2)} kPa，上限 ${p.shellLimit} kPa。`);
  check('管内速度', tubeSpeed(tube), `${tube.tubeVelocity.toFixed(2)} m/s，建议 0.5～3 m/s。`);
  check('壳侧速度', shellSpeed(shell), `${shell.shellVelocity.toFixed(2)} m/s，建议 0.2～1.5 m/s。`);
  check(
    '管程关联式',
    tubeRange(tube),
    tube.tubeMethod === '过渡插值'
      ? '管程 Re 介于 2 300 和 4 000 之间，采用层流与湍流端点插值，结果仅供观察趋势。'
      : tube.tubeMethod === 'Hausen'
        ? 'Hausen 层流入口段估算，Re ≤ 2 300，假设管壁恒温且速度分布已发展。'
        : 'Gnielinski 光管估算，本例取 4 000 ≤ Re ≤ 5×10⁶、0.5 < Pr ≤ 2 000。',
  );
  check('壳程关联式', shellRange(shell), 'Kern 法在本例中取 2 000 ≤ Re < 10⁶，超出时仅供观察趋势。');
  check('管心距', pitchRange(p), `管心距与外径之比 ${(p.pitch / p.od).toFixed(2)}，本例取不小于 1.25。`);
  check('折流间距', baffleRange(p, shell), `实际间距 ${shell.actualBaffle.toFixed(1)} mm，建议取壳径的 0.2～1 倍。`);
  if (p.tubes < 0.5 * capacity) warnings.push('当前管数低于估算容量的一半，壳侧旁流可能显著，Kern 估算偏差会增大。');
  if (delta.saturated) warnings.push('出口温度已接近单壳程极限。有效温差由 NTU 回算，闭合差不再是独立校核。');
  return { warnings, checks };
}

// 管数影响流速、压降及 U。逐档重算即可避免将 U 固定后直接按面积取整的偏差。
function selectTubes(p, shell, capacity, requiredUA, f) {
  if (
    p.mode === 'rating' ||
    f < 0.75 ||
    shell.shellDp > p.shellLimit ||
    !shellSpeed(shell) ||
    !shellRange(shell) ||
    !pitchRange(p) ||
    !baffleRange(p, shell)
  )
    return null;
  const first = Math.ceil((0.5 * capacity) / p.passes) * p.passes;
  for (let n = first; n <= capacity; n += p.passes) {
    const tube = tubeSide(p, n, shell.ho);
    if (
      tubeSpeed(tube) &&
      tubeRange(tube) &&
      tube.tubeDp <= p.tubeLimit &&
      areaMargin(tube, requiredUA) + 1e-8 >= p.margin
    )
      return n;
  }
  return null;
}

// 固定壳体、折流间距及三角管心距，按 Kern 法壳侧平均速度保持不变。
function performanceCurve(p, heat, shell, capacity, suggestedTubes) {
  const last = capacity / p.passes;
  const first = Math.max(1, Math.min(p.tubes / p.passes, Math.floor(last / 2)));
  const samples = new Set([p.tubes, capacity]);
  if (suggestedTubes !== null) samples.add(suggestedTubes);
  for (let i = 0; i <= 32; i++) samples.add(Math.round(first + ((last - first) * i) / 32) * p.passes);
  return [...samples]
    .sort((a, b) => a - b)
    .map((tubes) => {
      const { u, area, tubeDp } = tubeSide(p, tubes, shell.ho);
      const { q, hotOut, coldOut } = rate(p, heat, u, area);
      return { tubes, area, q, hotOut, coldOut, tubeDp, shellDp: shell.shellDp, u };
    });
}

export function solve(input = {}) {
  const p = { ...defaults, ...input };
  validate(p);
  const heat = heatBalance(p);
  const geometry = bundle(p);
  const shell = shellSide(p);
  const tube = tubeSide(p, p.tubes, shell.ho);
  const rating = rate(p, heat, tube.u, tube.area);
  const delta = temperatureDifference(p, heat, rating);
  const q = heat.targetQ ?? rating.q;
  const hotOut = p.mode === 'rating' ? rating.hotOut : p.hotOut;
  const coldOut = p.mode === 'rating' ? rating.coldOut : p.coldOut;
  const requiredUA = (q * 1000) / delta.deltaT;
  const requiredArea = requiredUA / tube.u;
  const requiredNtu = requiredUA / (1000 * heat.minCapacity);
  const margin = p.mode === 'rating' ? 0 : areaMargin(tube, requiredUA);
  const checks = review(p, tube, shell, delta, margin, geometry.capacity);
  const suggestedTubes = selectTubes(p, shell, geometry.capacity, requiredUA, delta.f);
  const curve = performanceCurve(p, heat, shell, geometry.capacity, suggestedTubes);
  const balanceError = Math.abs(heat.hotCapacity * (p.hotIn - hotOut) - heat.coldCapacity * (coldOut - p.coldIn));
  const crossError =
    p.mode === 'rating'
      ? Math.abs(q - (tube.u * tube.area * delta.deltaT) / 1000)
      : Math.abs(q - rate(p, heat, tube.u, requiredArea).q);

  return {
    mode: p.mode,
    hotIn: p.hotIn,
    hotOut,
    coldIn: p.coldIn,
    coldOut,
    hotFlow: p.hotFlow,
    coldFlow: p.coldFlow,
    ...heat,
    ...geometry,
    ...shell,
    ...tube,
    ...delta,
    ...checks,
    q,
    epsilon: q / heat.qMax,
    ntu: p.mode === 'rating' ? rating.ntu : requiredNtu,
    requiredUA,
    requiredNtu,
    requiredArea,
    margin,
    suggestedTubes,
    curve,
    rating,
    resistances: resistanceBreakdown(p, tube, shell),
    balanceError,
    crossError,
  };
}
