// Millimetres, +X along the shaft from suction to drive. Angles increase
// with the rotor about +X; the cutwater starts on the -Z ray.
const turn = Math.PI * 2;
const polar = (x, r, t) => [x, r * Math.sin(t), -r * Math.cos(t)];
const stations = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
const ease = (u) => u * u * (3 - 2 * u);
const vane = (i, r) => (turn * i) / 6 - 1.58 * Math.log(r / 47);
const shroud = (r) => -6 - 19 * ((145 - r) / 98) ** 2;
const channel = (i, r) => vane(i + 0.5, r);
const eye = 47.1;
const exit = 147.5;
const midpoint = (r) => (8 + shroud(Math.min(r, 145))) / 2;

// The liquid turns from axial to radial before reaching the blade leading
// edges. Match the slope of the logarithmic passages at the join.
const bend = (1.58 * 10) / eye;
function entry(i, u) {
  const v = 1 - u;
  const x =
    -58 * v ** 3 -
    3 * 38 * v * v * u +
    3 * (midpoint(eye) - (10 * 19 * (145 - eye)) / 98 ** 2) * v * u * u +
    midpoint(eye) * u ** 3;
  const r = 29 * v * v * (1 + 2 * u) + 3 * (eye - 10) * v * u * u + eye * u ** 3;
  return polar(x, r, channel(i, eye) + bend * (1 - u ** 3));
}

function wheelPath(i) {
  const bendPoints = stations(20, (u) => entry(i, u));
  const passage = stations(64, (u) => {
    const r = eye + (exit - eye) * u;
    return polar(midpoint(r), r, channel(i, r));
  });
  return [...bendPoints, ...passage.slice(1)];
}

function casingPath(i, outerRadius, offset) {
  // Earlier arrivals occupy the outside of the growing scroll. Taper the
  // radial slope to zero at the tangent to make the riser join vertical.
  const start = (channel(i, exit) + turn) % turn;
  const arc = stations(Math.ceil((turn - start) * 32), (u) => {
    const t = start + (turn - start) * u;
    const radius = exit + (outerRadius - exit) * Math.sin((Math.PI * u) / 2);
    const x = midpoint(exit) + (offset - midpoint(exit)) * ease(u);
    return polar(x, radius, t);
  });
  const riser = stations(48, (u) => {
    const s = ease(Math.min(1, (u * 296) / 200));
    return [offset * (1 - 0.24 * s), 296 * u, -outerRadius + 0.14 * (outerRadius - 197) * s];
  });
  return [...arc, ...riser.slice(1)];
}

function water(perPumpFlow) {
  const flows = [];
  // Teaching traces, not CFD. The visual time scale compresses the range
  // of flow rates; nozzle speeds approximate the mean over each section.
  // Passage traces are relative to the rotor and only illustrate direction.
  const pace = (2 * perPumpFlow) / (50 + perPumpFlow);
  for (let i = 0; i < 6; i++) {
    const [, y, z] = entry(i, 0);
    flows.push({
      kind: 'water',
      points: stations(24, (u) => [-201 + 143 * u, y, z]),
      views: ['circulation'],
      speed: pace,
      weight: 0.82,
      primary: i === 2,
    });
    flows.push({
      kind: 'water',
      points: wheelPath(i),
      rotor: true,
      views: ['circulation', 'impeller', 'volute'],
      speed: 1.12 * pace,
      weight: 1,
      primary: i === 2,
    });
  }
  for (const [i, radius, offset] of [
    [2, 212, 6],
    [3, 202, -5],
    [4, 191, 7],
    [0, 179, -5],
  ]) {
    const points = casingPath(i, radius, offset);
    // The renderer animates a fraction of the whole 3D path. Convert mean
    // speed to a fraction using each path's length so the four discharges
    // agree, including at the 80 mm to 65 mm nozzle area ratio.
    let length = 0;
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    flows.push({
      kind: 'water',
      points,
      views: ['circulation', 'volute'],
      speed: (143 * pace * (80 / 65) ** 2) / length,
      weight: i === 2 ? 1.24 : 1,
      primary: i === 2,
    });
  }
  return flows;
}

const label = (part, title, point, value) => ({ part, title, point, value });
function blade(i, j) {
  const r = eye + ((144.8 - eye) * j) / 32;
  return polar(shroud(r) - 0.15, r, vane(i, r) + 3.2 / r);
}

export function scenes(p, r) {
  const q = r.perPumpFlow;
  const velocity = (d) => (q / 3600 / (Math.PI * (d / 2000) ** 2)).toFixed(2) + ' m/s';
  const rpm = p.speed + ' r/min';
  const speed = ((Math.PI * 0.29 * p.speed) / 60).toFixed(2) + ' m/s';
  const head = r.perPumpHead.toFixed(2) + ' m';
  const inlet = label('吸入口', '轴向吸入', [-201, -40, 0], q.toFixed(2) + ' m³/h');
  const discharge = label('排出口', '切向排出', [0, 296, -229.5], velocity(65));
  const key = { ...label('泵轴', '轴端平键', [454, 18.5, 4.5], rpm), rotor: true };
  const tongue = label('隔舌', '隔舌尖端', [0, 0, -165], '分隔进、出流道');
  const cover = label('前后盖板', '前盖板', polar(-10, 145, 1.25 * Math.PI), '围成闭式流道');
  const wetEnd = ['吸入口', '泵盖', '隔舌', '排出口', '渐扩蜗壳', '后弯叶片', '前后盖板', '叶轮轮毂'];
  const views = [
    {
      id: 'circulation',
      title: '泵内流动',
      pose: [[120, -26, -34], -0.72, 0.24, 1.04],
      cut: true,
      flow: ['water'],
      labels: [
        inlet,
        label('后弯叶片', '叶片做功', blade(3, 13), rpm),
        label('渐扩蜗壳', '蜗壳集流', polar(0, 210, 1.25 * Math.PI), '截面渐扩'),
        label('排出口', '单泵扬程', [0, 296, -229.5], head),
        label('泵轴', '驱动端', [462, 0, 16], '输入转矩'),
      ],
      hint: '沿吸入口进入叶轮，追踪液体从轴向转为径向，再沿蜗壳汇入排出管。改变开度或转速，比较单泵流量与扬程。',
    },
    {
      id: 'impeller',
      title: '叶轮与叶道',
      pose: [[0, 0, 0], -1.32, 0.18, 2.14],
      cut: true,
      flow: ['water'],
      hide: ['吸入口', '泵盖', '渐扩蜗壳', '隔舌', '排出口', '机械密封', '滚动轴承', '轴承托架', '泵脚与底座'],
      labels: [
        label('叶轮轮毂', '锁紧螺母', [-36, 0, 18], '固定叶轮'),
        label('后弯叶片', '叶片进口', blade(1, 0), '相邻叶片隔 60°'),
        label('前后盖板', '出口圆周速度', [8, 0, 145], speed),
        cover,
        label('前后盖板', '后盖板', [8, 145, 0], '连接轮毂'),
      ],
      hint: '从吸入口看，叶轮顺时针转动，叶片向反方向弯曲。流线表示相对叶轮的流动，盘车可逐步观察叶道位置。',
    },
    {
      id: 'volute',
      title: '蜗壳与隔舌',
      pose: [[0, 34, -43], -1.49, 0.06, 1.34],
      cut: true,
      flow: ['water'],
      hide: ['吸入口', '泵盖', '轴承托架', '滚动轴承', '泵脚与底座'],
      labels: [
        tongue,
        label('渐扩蜗壳', '起始小截面', [0, 125, -125], '靠近隔舌'),
        label('渐扩蜗壳', '蜗壳末端', [0, 0, -229], '汇集叶轮出流'),
        label('排出口', '排出管口', [0, 296, -229.5], velocity(65)),
        label('前后盖板', '叶轮外缘', [8, 0, 145], '液体进入蜗壳'),
      ],
      hint: '从隔舌沿周向观察，蜗壳沿程收集叶轮排液，截面逐渐扩大。隔舌把起始小截面与切向排出段分开。',
    },
    {
      id: 'seal',
      title: '机械密封',
      pose: [[86, 2, 0], 0.14, 0.16, 4.92],
      cut: true,
      flow: [],
      hide: [...wetEnd, '泵脚与底座', '轴承托架', '滚动轴承'],
      labels: [
        label('机械密封', '弹簧座', [46, 0, 31], '支承弹簧'),
        { ...label('机械密封', '压紧弹簧', [68, 0, 29], '补偿磨损'), rotor: true },
        label('机械密封', '动环', [96, 0, 34], '随轴旋转'),
        label('机械密封', '静环', [113, 0, 36], '固定在压盖内'),
        label('机械密封', '轴套', [130, 0, 22], '保护轴表面'),
        label('泵轴', '泵轴', [145, 0, 18], rpm),
      ],
      hint: '观察动环与静环贴合的端面。弹簧保持轴向压紧力，限制液体沿旋转轴向外泄漏。',
    },
    {
      id: 'bearings',
      title: '轴承与传动',
      pose: [[244, -9, 0], 0.18, 0.22, 1.72],
      cut: true,
      flow: [],
      hide: [...wetEnd, '泵脚与底座'],
      labels: [
        key,
        label('滚动轴承', '驱动端轴承', [358, 0, 38], '支承驱动端'),
        label('滚动轴承', '泵端轴承', [229, 0, 38], '靠近叶轮'),
        label('轴承托架', '轴承座', polar(324, 60, 1.15 * Math.PI), '传递支承载荷'),
        label('机械密封', '轴封', [96, 0, 34], '隔开液体与轴承'),
      ],
      hint: '从轴端平键向叶轮追踪转矩传递路径。两处轴承支承转轴，黄铜保持架隔开钢球。剖视固定展示钢球与滚道的位置。',
    },
    {
      id: 'assembly',
      title: '泵体总装',
      pose: [[133, -36, -41], -0.53, 0.29, 1.02],
      cut: false,
      flow: [],
      labels: [
        label('吸入口', '吸入法兰', [-201, 40, 0], velocity(80)),
        discharge,
        label('渐扩蜗壳', '铸造泵壳', polar(0, 215, 1.25 * Math.PI), '单级单吸'),
        label('轴承托架', '油位视窗', [294, -32, 67], '观察润滑油位'),
        key,
        label('泵脚与底座', '地脚连接', [-48, -211, 162], '固定泵体'),
      ],
      hint: '对照吸入口、顶部排出口和驱动端，辨认卧式单吸泵的安装方向。法兰平均流速按当前单泵流量和示意通径折算。',
    },
  ];
  const dimensions = [
    { a: [-201, 0, -40], b: [-201, 0, 40], text: '吸入口内径 80 mm', views: ['assembly'] },
    {
      a: [0, 296, -229.5],
      b: [0, 296, -164.5],
      text: '排出口内径 65 mm',
      views: ['circulation', 'volute', 'assembly'],
    },
    { a: [8, 0, -145], b: [8, 0, 145], text: '叶轮外径 290 mm', views: ['impeller'] },
    { a: [50, 0, 27], b: [86, 0, 27], text: '弹簧座间距 36 mm', views: ['seal'] },
    { a: [229, 32, 0], b: [358, 32, 0], text: '轴承中心距 129 mm', views: ['bearings'] },
  ];
  return { views, flows: water(q), dimensions };
}
