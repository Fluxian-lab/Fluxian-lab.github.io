// Teaching models use the units printed on the controls. No implicit string conversion.
const g = 9.80665;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function range(value, min, max, name) {
  check(Number.isFinite(value) && min <= value && value <= max, `${name}应在 ${min} 至 ${max} 之间。`);
}

function experiment(defaults, cases, solve, sample) {
  const presets = cases.map(([name, changes]) => ({ name, input: { ...defaults, ...changes } }));
  return {
    defaults,
    presets,
    ...(sample ? { sample } : {}),
    solve(input = {}) {
      check(input && typeof input === 'object' && !Array.isArray(input), '请提供一组实验参数。');
      return solve({ ...defaults, ...input });
    },
  };
}

// Parse copied numeric columns without evaluating formulas or collapsing empty CSV cells.
function rows(data, labels) {
  check(typeof data === 'string', '实验记录应为分行文本。');
  check(data.length <= 50000, '单次记录过长，请分组拟合。');
  const result = [];
  for (const [i, line] of data.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) continue;
    const cells = line.trim().split(/\s*[,，]\s*|\s+/);
    check(
      cells.length === labels.length && cells.every((s) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)),
      `第 ${i + 1} 行请依次填入${labels.join('、')}，以逗号或空格分隔，不含表头与单位。`,
    );
    const values = cells.map(Number);
    values.forEach((x, j) => range(x, 0, 1e9, `第 ${i + 1} 行${labels[j]}`));
    result.push(values);
  }
  check(result.length >= 3, '至少需要三组不同的实验记录。');
  result.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < result.length; i++) {
    check(result[i][0] > result[i - 1][0], `${labels[0]}有重复，请合并同一测点后再拟合。`);
  }
  return result;
}

const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0);

// Centering avoids subtracting nearly equal raw second moments.
function lineFit(points, x, y, weight = () => 1) {
  const w = sum(points, weight);
  const mx = sum(points, (p) => weight(p) * x(p)) / w;
  const my = sum(points, (p) => weight(p) * y(p)) / w;
  const xx = sum(points, (p) => weight(p) * (x(p) - mx) ** 2);
  check(xx > Number.EPSILON * w * mx ** 2, '测点过于集中，请扩大实验范围。');
  const slope = sum(points, (p) => weight(p) * (x(p) - mx) * (y(p) - my)) / xx;
  const intercept = my - slope * mx;
  check(Number.isFinite(slope) && Number.isFinite(intercept), '实验数据数量级异常，请核对输入单位。');
  return { slope, intercept };
}

function score(points, measured, predicted) {
  const mean = sum(points, measured) / points.length;
  const total = sum(points, (p) => (measured(p) - mean) ** 2);
  check(total > Number.EPSILON * mean ** 2, '观测值变化太小，无法计算拟合优度。');
  const r2 = 1 - sum(points, (p) => (measured(p) - predicted(p)) ** 2) / total;
  check(Number.isFinite(r2), '无法计算拟合优度，请核对实验记录。');
  return r2;
}

// Include the exact operating point and any regime changes among the chart samples.
function scale(min, max, anchors = []) {
  const xs = new Set([min, max]);
  for (let i = 1; i < 100; i++) xs.add(min + ((max - min) * i) / 100);
  for (const x of anchors) if (min <= x && x <= max) xs.add(x);
  return Array.from(xs).sort((a, b) => a - b);
}

// Synthetic points at 1450 rpm. H in m, Q in m³/h, η in percent.
// https://datatool.pumps.org/pump-fundamentals/pump-curves
// https://datatool.pumps.org/pump-fundamentals/combined
const pumpSample = `0, 42, 0
10, 41.4, 34.125
20, 39.6, 58.5
30, 36.6, 73.125
40, 32.4, 78
50, 27, 73.125
60, 20.4, 58.5
70, 12.6, 34.125`;

function fitPump(data) {
  check(typeof data === 'string', '泵实验记录应为分行文本。');
  const points = rows(data.trim() || pumpSample, ['流量', '扬程', '效率']).map(([flow, head, efficiency]) => {
    check(head > 0, '请提供扬程大于零的测点。');
    check(
      flow === 0 ? efficiency === 0 : efficiency > 0 && efficiency <= 100,
      '零流量时效率应为零，其余测点效率应大于零且不超过 100%。',
    );
    return { flow, head, efficiency };
  });
  const h = lineFit(
    points,
    (p) => p.flow ** 2,
    (p) => p.head,
  );
  // Weighted fit of η/Q against Q is least squares in η, constrained to η(0)=0.
  const eta = lineFit(
    points.filter((p) => p.flow > 0),
    (p) => p.flow,
    (p) => p.efficiency / p.flow,
    (p) => p.flow ** 2,
  );
  const h0 = h.intercept;
  const k = -h.slope;
  const a = eta.intercept;
  const b = -eta.slope;
  const qMax = points.at(-1).flow;
  check(k > 0 && h0 > k * qMax ** 2, '测点范围内需要正值且递减的扬程曲线，请检查数据或缩小范围。');
  check(
    b > 0 && a > b * qMax && a ** 2 / (4 * b) <= 100 + 1e-10,
    '效率曲线应开口向下、峰值不超过 100%，且在非零测量区间为正。',
  );
  const r2Head = score(
    points,
    (p) => p.head,
    (p) => h0 - k * p.flow ** 2,
  );
  const r2Efficiency = score(
    points,
    (p) => p.efficiency,
    (p) => p.flow * (a - b * p.flow),
  );
  return { points, fit: { h0, k, a, b, r2Head, r2Efficiency } };
}

function solvePump({ mode, speed, staticHead, resistance, valve, density, hours, data }) {
  check(['single', 'series', 'parallel'].includes(mode), '请选择单泵、双泵串联或双泵并联。');
  range(speed, 725, 1885, '转速');
  range(staticHead, 0, 100, '静扬程');
  range(resistance, 0.0001, 0.1, '管路阻力系数');
  range(valve, 10, 100, '阀门开度');
  range(density, 1, 30000, '密度');
  range(hours, 0, 8760, '运行时间');
  const { points, fit } = fitPump(data);
  const { h0, k, a, b } = fit;
  const ratio = speed / 1450;
  const parallel = mode === 'parallel' ? 2 : 1;
  const series = mode === 'series' ? 2 : 1;
  const flowScale = parallel * ratio;
  const shutoff = series * ratio ** 2 * h0;
  const flowMin = points[0].flow * flowScale;
  const flowMax = points.at(-1).flow * flowScale;
  // Linear effective valve area assumption; full-open losses are already in resistance.
  const kValve = 0.00225 * ((100 / valve) ** 2 - 1);
  const kSystem = resistance + kValve;
  const kPump = (series * k) / parallel ** 2;
  check(
    shutoff > staticHead,
    `关死扬程 ${shutoff.toFixed(2)} m 不足以克服静扬程，无法维持正流量。请提高转速或降低静扬程。`,
  );
  const root = Math.sqrt((shutoff - staticHead) / (kPump + kSystem));
  const tolerance = 1e-12 * flowMax;
  check(
    root >= flowMin - tolerance && root <= flowMax + tolerance,
    `工作点超出换算后的流量范围 ${flowMin.toFixed(2)}–${flowMax.toFixed(2)} m³/h。请补充${root > flowMax ? '大' : '小'}流量测点或调整阻力。`,
  );
  const flow = Math.max(flowMin, Math.min(root, flowMax));
  const bepFlow = (flowScale * a) / (2 * b);
  const bepEfficiency = a ** 2 / (4 * b);
  function at(q) {
    const ref = q / flowScale;
    const head = shutoff - kPump * q ** 2;
    const efficiency = ref * (a - b * ref);
    const system = staticHead + kSystem * q ** 2;
    // Cancel Q before division for the finite shaft power limit at shutoff.
    const power = (density * g * head * flowScale * 100) / (3.6e6 * (a - b * ref));
    return { flow: q, head, system, efficiency, power };
  }
  const operating = at(flow);
  const hydraulic = (density * g * flow * operating.head) / 3.6e6;
  const warnings = [];
  if (points.every((p) => p.efficiency <= 1)) {
    warnings.push('所有测点效率均不超过 1%，请核对百分数。若效率为 78%，应输入 78。');
  }
  if (fit.r2Head < 0.95 || fit.r2Efficiency < 0.95) warnings.push('拟合优度低于 0.95，请对照测点核查二次模型。');
  if (flowMin > 0) warnings.push('未提供零流量测点，关死扬程由拟合截距估算。');
  if (bepFlow < flowMin || bepFlow > flowMax) warnings.push('拟合效率峰值在测量区间外，需补测才能验证最佳效率点。');
  else if (operating.efficiency < 0.9 * bepEfficiency)
    warnings.push('效率低于拟合峰值的 90%，可比较调速与节流的单位能耗。');
  const curve = scale(flowMin, flowMax, [flow, bepFlow]).map(at);
  check(
    [operating.power / flow, ...curve.map((p) => p.power)].every((p) => p > 0 && Number.isFinite(p)),
    '轴功率不可用，请检查测点数量级与效率。',
  );
  return {
    ...operating,
    hydraulic,
    energy: operating.power * hours,
    specific: operating.power / flow,
    perPumpFlow: flow / parallel,
    perPumpHead: operating.head / series,
    bepFlow,
    bepEfficiency,
    flowMin,
    flowMax,
    shutoff,
    kSystem,
    valveHead: kValve * flow ** 2,
    fit,
    points,
    curve,
    warnings,
  };
}

export const pump = experiment(
  { mode: 'single', speed: 1450, staticHead: 12, resistance: 0.006, valve: 100, density: 998, hours: 8, data: '' },
  [
    ['单泵全开', {}],
    ['节流至 50%', { valve: 50 }],
    ['调速至 1250 r/min', { speed: 1250 }],
    ['双泵串联', { mode: 'series' }],
    ['双泵并联', { mode: 'parallel' }],
  ],
  solvePump,
  pumpSample,
);

// Incompressible cake, constant pressure; c is dry solids per m³ of filtrate.
// https://pure.southwales.ac.uk/ws/portalfiles/portal/3112497/PhD_Ivo_Oliveira.pdf#page=54
// Synthetic measurements: cumulative filtrate (L), elapsed time (s).
const filterSample = `20, 8
50, 35
100, 120
150, 255
200, 440
250, 675`;

function solveFiltration({ area, pressure, viscosity, alpha, solids, medium, time, data }) {
  range(area, 0.001, 1e4, '过滤面积');
  range(pressure, 0.01, 1e4, '压差');
  range(viscosity, 0.001, 1e5, '滤液黏度');
  range(solids, 0.001, 5000, '单位滤液干固体量');
  range(time, 0, 1e7, '过滤时间');
  check(typeof data === 'string', '过滤记录应为分行文本。');
  const mu = viscosity / 1000;
  const dp = pressure * 1000;
  // Convert s/m⁶ and s/m³ to s/L² and s/L respectively; alpha, medium use display units.
  const slopeFactor = (1e11 * mu * solids) / (2 * dp * area ** 2 * 1e6);
  const interceptFactor = (1e10 * mu) / (dp * area * 1000);
  const warnings = [];
  let points = [];
  let r2 = null;
  if (data.trim()) {
    const records = rows(data, ['累计体积', '累计时间']).filter(([v, t]) => v !== 0 || t !== 0);
    check(records.length >= 3, '请至少提供三组体积大于零的记录，零点无法计算 t/V。');
    points = records.map(([v, t], i) => {
      check(v > 0 && t > 0 && (!i || t > records[i - 1][1]), '体积和时间必须为正，累计体积增大时，累计时间也应增大。');
      return { volume: v, time: t, ratio: t / v };
    });
    const line = lineFit(
      points,
      (p) => p.volume,
      (p) => p.ratio,
    );
    check(line.slope > 0 && line.intercept > 0, 't/V 对 V 的斜率和截距应均为正，请检查累计量和起始时间。');
    alpha = line.slope / slopeFactor;
    medium = line.intercept / interceptFactor;
    r2 = score(
      points,
      (p) => p.ratio,
      (p) => line.slope * p.volume + line.intercept,
    );
    if (r2 < 0.95) warnings.push('拟合优度低于 0.95，请检查压差是否恒定、滤饼是否可压缩。');
  }
  range(alpha, 0.0001, 1e5, '滤饼比阻（10¹¹ m/kg）');
  range(medium, 0.0001, 1e5, '介质阻力（10¹⁰ m⁻¹）');
  const slope = alpha * slopeFactor;
  const intercept = medium * interceptFactor;
  const at = (volume) => {
    const ratio = slope * volume + intercept;
    return { volume, time: volume * ratio, rate: 60 / (2 * slope * volume + intercept), ratio };
  };
  // Positive root of t = slope V² + intercept V, stable even at the start.
  const volume = (2 * time) / (Math.sqrt(intercept ** 2 + 4 * slope * time) + intercept);
  const rate = at(volume).rate;
  if (points.length && (volume < points[0].volume * (1 - 1e-12) || volume > points.at(-1).volume * (1 + 1e-12))) {
    warnings.push('当前体积在实验区间外，属于模型外推。');
  }
  const finalVolume = Math.max(volume, points.at(-1)?.volume ?? 0);
  const curve = scale(0, finalVolume, [volume]).map(at);
  return {
    volume,
    rate,
    flux: rate / area,
    cakeResistance: (alpha * 1e11 * solids * volume) / (1000 * area),
    mediumResistance: medium * 1e10,
    alpha,
    medium,
    slope,
    intercept,
    r2,
    points,
    curve,
    warnings,
  };
}

export const filtration = experiment(
  { area: 1, pressure: 100, viscosity: 1, alpha: 1, solids: 20, medium: 2, time: 600, data: '' },
  [
    ['基准过滤', {}],
    ['面积加倍', { area: 2 }],
    ['压差加倍', { pressure: 200 }],
    ['测点回归', { data: filterSample }],
  ],
  solveFiltration,
  filterSample,
);

// Darcy friction factor. EPANET's 2000/4000 thresholds with our own Hermite bridge.
// https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P10113EM.txt
// Colebrook equation: https://www.cs.cornell.edu/courses/cs4220/2022sp/hw/hw4.jl.html
function colebrook(re, relative) {
  // Solve for x=1/sqrt(f); residual is strictly increasing on the bracket.
  let lo = 0;
  let hi = 32;
  for (let i = 0; i < 52; i++) {
    const x = (lo + hi) / 2;
    if (x + 2 * Math.log10(relative / 3.7 + (2.51 * x) / re) > 0) hi = x;
    else lo = x;
  }
  return 4 / (lo + hi) ** 2;
}

function frictionLaw(relative) {
  const low = 64 / 2000;
  const high = colebrook(4000, relative);
  const lowSlope = -low;
  const highSlope = 1000 * (colebrook(4001, relative) - colebrook(3999, relative));
  return (re) => {
    if (re <= 2000) return 64 / re;
    if (re >= 4000) return colebrook(re, relative);
    const t = (re - 2000) / 2000;
    return low + (high - low) * t ** 2 * (3 - 2 * t) + t * (1 - t) * ((1 - t) * lowSlope - t * highSlope);
  };
}

function solvePipe({ flow, diameter, length, roughness, local, density, viscosity }) {
  range(flow, 0.0001, 1e5, '体积流量');
  range(diameter, 3, 3000, '管内径');
  range(length, 0.01, 1e6, '管长');
  range(roughness, 0, diameter * 0.05, '绝对粗糙度（mm，不超过管径的 5%）');
  range(local, 0, 1e4, '局部阻力系数之和');
  range(density, 1, 30000, '密度');
  range(viscosity, 0.001, 1e5, '动力黏度');
  const d = diameter / 1000;
  const area = (Math.PI * d ** 2) / 4;
  const rePerFlow = (density * d) / (3600 * area * (viscosity / 1000));
  const laminarFlow = 2000 / rePerFlow;
  const turbulentFlow = 4000 / rePerFlow;
  const factor = frictionLaw(roughness / diameter);
  function at(q) {
    const velocity = q / (3600 * area);
    const reynolds = q * rePerFlow;
    const friction = factor(reynolds);
    const dynamic = velocity ** 2 / (2 * g);
    const along = (friction * length * dynamic) / d;
    const minor = local * dynamic;
    return { flow: q, velocity, reynolds, friction, along, minor, head: along + minor };
  }
  const current = at(flow);
  const regime = flow <= laminarFlow ? '层流' : flow >= turbulentFlow ? '湍流' : '过渡流';
  const warnings = [];
  if (regime === '过渡流') warnings.push('过渡区流动不稳定，摩擦因子采用三次插值，仅用于观察趋势。');
  if (current.reynolds > 1e8) warnings.push('雷诺数超过 10⁸，超出常用摩阻图范围，请核对物性和单位。');
  const drop = (density * g * current.head) / 1000;
  // f is undefined at Q=0. Start just above zero and anchor the exact break points.
  const curve = scale(flow / 100, flow * 2, [flow, laminarFlow, turbulentFlow]).map(at);
  return {
    ...current,
    regime,
    drop,
    power: (drop * flow) / 3600,
    laminarFlow,
    turbulentFlow,
    curve,
    warnings,
  };
}

export const pipe = experiment(
  { flow: 10, diameter: 50, length: 30, roughness: 0.045, local: 4, density: 998, viscosity: 1 },
  [
    ['清水湍流', {}],
    ['低流量层流', { flow: 0.2 }],
    ['过渡区', { flow: 0.42 }],
    ['粗糙管壁', { roughness: 0.5 }],
  ],
  solvePipe,
);
