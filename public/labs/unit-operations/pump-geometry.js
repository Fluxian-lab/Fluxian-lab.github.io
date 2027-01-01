// Horizontal, overhung, single-stage volute pump. Dimensions in mm illustrate
// the topology of a pump, not a drawing of a particular manufacturer's product.
// https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/volute-casing-pump-1117514
// https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/vane-1118440
const pi = Math.PI;
export { scenes } from './scenes.js';
const turn = 2 * pi;
const { sin, cos } = Math;
const mix = (a, b, u) => a + (b - a) * u;
const polar = (x, r, t) => [x, r * sin(t), -r * cos(t)];
const outlet = (y, r, t) => [r * sin(t), y, -197 + r * cos(t)];
const enamel = '#256e83';
const trim = '#1b475b';
const wet = '#307380';
const section = '#f59b47';
const bronze = '#c98b43';
const brass = '#e3b86d';
const steel = '#879daa';
const iron = '#526a7a';
const graphite = '#283640';

// Sectioned rotationally symmetrical shrouds stay in the viewing plane.
// The impeller vanes, hub, key and moving seal parts turn with the shaft.
export function rotates({ name, color }) {
  return (
    ['泵轴', '后弯叶片', '叶轮轮毂'].includes(name) ||
    (name === '机械密封' && [steel, graphite, bronze].includes(color))
  );
}

function sideNormal(map, dx, dr, t) {
  const norm = Math.hypot(dx, dr) || 1;
  const r = dx / norm,
    h = -dr / norm;
  return map === outlet ? [r * sin(t), h, r * cos(t)] : [h, r * sin(t), -r * cos(t)];
}

function ring(g, name, color, profile, start, end, map = polar, count = 64, metal = 0.35) {
  // Each profile station is [axis, bore, outside]. Include the two annular
  // ends and, for a cut body, the actual wall thickness on the cut planes.
  const n = Math.ceil((count * (end - start)) / turn);
  const face = (p, t) => [map(p[0], p[1], t), map(p[0], p[2], t)];
  g.part(name, color, metal);
  for (let i = 0; i < n; i++) {
    const a = mix(start, end, i / n),
      b = mix(start, end, (i + 1) / n);
    const atA = profile.map((p) => face(p, a)),
      atB = profile.map((p) => face(p, b));
    for (let j = 1; j < profile.length; j++) {
      for (const k of [0, 1]) {
        const dx = profile[j][0] - profile[j - 1][0],
          dr = profile[j][k + 1] - profile[j - 1][k + 1];
        if (!dx && !dr) continue;
        const u = sideNormal(map, dx, dr, a),
          v = sideNormal(map, dx, dr, b);
        g.quad(atA[j - 1][k], atA[j][k], atB[j][k], atB[j - 1][k], u, u, v, v);
      }
    }
    for (const j of [0, profile.length - 1]) g.quad(...atA[j], atB[j][1], atB[j][0]);
  }
  if (end - start >= turn - 1e-8) return;
  g.part(name, end - start < pi / 2 ? color : section);
  for (const t of [start, end]) {
    for (let j = 1; j < profile.length; j++) {
      const edge = face(profile[j], t);
      g.quad(...face(profile[j - 1], t), edge[1], edge[0]);
    }
  }
}

// A continuous helical wire. The local frame is perpendicular to the tangent
// of the helix, so adjacent turns have a round, closed cross-section.
function sealSpring(g) {
  const radius = 27,
    wire = 2,
    pitch = 36 / (5 * turn),
    length = Math.hypot(pitch, radius);
  const count = 160,
    sides = 10;
  function station(j) {
    const t = (5 * turn * j) / count;
    const center = polar(50 + pitch * t, radius, t);
    const radial = [0, sin(t), -cos(t)];
    const binormal = [radius / length, (-pitch * cos(t)) / length, (-pitch * sin(t)) / length];
    const loop = Array.from({ length: sides }, (_, k) => {
      const u = (turn * k) / sides;
      const n = radial.map((v, i) => v * cos(u) + binormal[i] * sin(u));
      return { n, v: center.map((c, i) => c + wire * n[i]) };
    });
    if (j === 0 || j === count) {
      for (let k = 0; k < sides; k++) g.tri(center, loop[k].v, loop[(k + 1) % sides].v);
    }
    return loop;
  }
  let last = station(0);
  for (let j = 1; j <= count; j++) {
    const next = station(j);
    for (let k = 0; k < sides; k++) {
      const l = (k + 1) % sides;
      g.quad(last[k].v, last[l].v, next[l].v, next[k].v, last[k].n, last[l].n, next[l].n, next[k].n);
    }
    last = next;
  }
}

function drive(g, cut) {
  const shaft = '泵轴',
    seal = '机械密封',
    support = '轴承托架',
    bearing = '滚动轴承';
  const a = cut ? 1.15 * pi : 0,
    b = cut ? 2.35 * pi : turn;
  // Turned shaft, reduced threaded nose, bearing lands and centre drills.
  g.part(shaft, steel, 0.56);
  g.lathe(
    [
      [-36, 3],
      [-40, 4.5],
      [-40, 10],
      [-39, 11],
      [-20, 11],
      [-20, 15],
      [20, 15],
      [20, 18],
      [150, 18],
      [150, 20],
      [214, 20],
      [214, 23],
      [219, 23],
      [219, 20],
      [368, 20],
      [368, 19],
      [387, 19],
      [387, 16],
      [465, 16],
      [467, 14],
      [467, 6],
      [464, 3],
      [460, 3],
    ],
    36,
  );
  for (const x of [-36, 460])
    for (let i = 0; i < 36; i++) g.tri([x, 0, 0], polar(x, 3, (i * turn) / 36), polar(x, 3, ((i + 1) * turn) / 36));
  g.part(shaft, iron, 0.72);
  g.box([434, 16, 0], [48, 5, 9]);
  g.lathe(
    [
      [-39, 11],
      [-38.3, 11.7],
      [-37.6, 11],
      [-36.9, 11.7],
      [-36.2, 11],
    ],
    24,
  );
  g.lathe(
    [
      [154, 20],
      [154, 26],
      [157, 33],
      [160, 33],
      [160, 20],
    ],
    32,
  );
  g.cylinder([368, 0, 0], [376, 0, 0], 26, 12, 19);
  // Seal chamber, rotating sleeve, compression spring and mating ring faces.
  ring(
    g,
    seal,
    trim,
    [
      [60, 45, 67],
      [71, 45, 62],
      [106, 42, 55],
      [115, 42, 64],
    ],
    a,
    b,
    polar,
    44,
  );
  ring(
    g,
    seal,
    iron,
    [
      [115, 24, 64],
      [123, 24, 64],
    ],
    a,
    b,
    polar,
    40,
    0.56,
  );
  g.part(seal, steel, 0.54);
  g.lathe(
    [
      [20, 18],
      [20, 21],
      [21, 22],
      [135, 22],
      [137, 20],
      [137, 18],
      [20, 18],
    ],
    40,
  );
  g.lathe(
    [
      [43, 22],
      [43, 30],
      [44, 31],
      [50, 31],
      [50, 22],
      [43, 22],
    ],
    36,
  );
  g.lathe(
    [
      [86, 22],
      [86, 33],
      [88, 35],
      [91, 35],
      [91, 22],
      [86, 22],
    ],
    36,
  );
  g.part(seal, graphite, 0.21);
  g.lathe(
    [
      [91, 22],
      [91, 33],
      [92, 34],
      [99.6, 34],
      [101, 32.6],
      [101, 22],
      [91, 22],
    ],
    40,
  );
  // The stationary face contacts the carbon ring at x=101. The elastomer
  // seals its OD against the gland. Keep both mating faces in the cutaway.
  g.part(seal, '#d2cbb0', 0.14);
  g.lathe(
    [
      [101, 24],
      [101, 33],
      [102.5, 36],
      [115, 36],
      [115, 24],
      [101, 24],
    ],
    40,
  );
  g.part(seal, '#1f292f', 0.1);
  g.lathe(
    [
      [105, 36],
      [105.7, 38.4],
      [108, 39],
      [110.3, 38.4],
      [111, 36],
      [105, 36],
    ],
    40,
  );
  ring(
    g,
    seal,
    iron,
    [
      [103, 36, 41],
      [105, 36, 42],
      [106, 39, 42],
      [110, 39, 42],
      [111, 36, 42],
      [115, 36, 42],
    ],
    a,
    b,
    polar,
    36,
    0.56,
  );
  g.part(seal, bronze, 0.52);
  sealSpring(g);
  g.part(seal, '#a0abb1', 0.55);
  for (let j = 0; j < 6; j++) {
    const t = ((j + 0.5) * turn) / 6;
    if (cut && t > pi * 0.35 && t < pi * 1.15) continue;
    g.cylinder(polar(123, 51, t), polar(125, 51, t), 7, 12, 3);
    g.cylinder(polar(125, 51, t), polar(131, 51, t), 5.8, 6);
  }
  // Four webs join the rear cover to the bearing carrier, leaving two
  // inspection openings around the exposed shaft and gland.
  for (let j = 0; j < 4; j++) {
    const mid = pi / 4 + (j * pi) / 2;
    if (cut && mid > pi * 0.35 && mid < pi * 1.15) continue;
    ring(
      g,
      support,
      enamel,
      [
        [52, 72, 91],
        [85, 67, 83],
        [185, 59, 74],
        [205, 59, 76],
      ],
      mid - 0.22,
      mid + 0.22,
      polar,
      80,
    );
  }
  ring(
    g,
    support,
    trim,
    [
      [51, 67, 96],
      [64, 67, 96],
      [68, 67, 89],
    ],
    a,
    b,
    polar,
    56,
  );
  ring(
    g,
    support,
    enamel,
    [
      [197, 46, 76],
      [210, 46, 76],
      [219, 46, 65],
      [249, 46, 65],
      [262, 49, 60],
      [324, 49, 60],
      [339, 46, 65],
      [374, 46, 65],
      [379, 46, 70],
      [389, 46, 70],
    ],
    a,
    b,
    polar,
    56,
  );
  for (let i = 0; i < 8; i++) {
    const mid = ((i + 0.5) * turn) / 8;
    if (cut && mid > pi * 0.35 && mid < pi * 1.15) continue;
    ring(
      g,
      support,
      trim,
      [
        [254, 60, 63],
        [263, 59, 69],
        [320, 59, 69],
        [335, 60, 63],
      ],
      mid - 0.04,
      mid + 0.04,
      polar,
      120,
    );
  }
  if (!cut) {
    // Top fill plug and oil-level window only on the intact carrier wall.
    g.part(support, trim);
    g.cylinder([288, 57, 0], [288, 69, 0], 16, 24);
    g.part(support, iron, 0.55);
    g.cylinder([288, 69, 0], [288, 72, 0], 14, 24);
    g.part(support, steel, 0.56);
    g.cylinder([288, 72, 0], [288, 80, 0], 12, 6);
    g.part(support, trim);
    g.cylinder([294, -32, 39], [294, -32, 65], 15, 28);
    g.part(support, steel, 0.55);
    g.cylinder([294, -32, 65], [294, -32, 69], 14, 28, 10);
    for (let i = 0; i < 28; i++) {
      g.part(support, i < 14 ? '#304557' : '#da8737', 0.3);
      const rim = (t) => [294 + 10 * cos(t), -32 + 10 * sin(t), 67];
      g.tri([294, -32, 67], rim((i * turn) / 28), rim(((i + 1) * turn) / 28));
    }
  }
  ring(
    g,
    support,
    iron,
    [
      [188, 21, 62],
      [197, 21, 62],
    ],
    a,
    b,
    polar,
    36,
    0.5,
  );
  ring(
    g,
    support,
    iron,
    [
      [389, 17, 70],
      [397, 17, 70],
      [403, 17, 32],
    ],
    a,
    b,
    polar,
    36,
    0.5,
  );
  for (let i = 0; i < 8; i++) {
    const t = ((i + 0.5) * turn) / 8;
    if (cut && t > pi * 0.35 && t < pi * 1.15) continue;
    g.part(support, steel, 0.66);
    g.cylinder(polar(397, 56, t), polar(404, 56, t), 7, 6);
  }
  // Two open ball-bearing sections. The races are cut, the rolling elements
  // remain in their pitch circle to make the load path visible.
  for (const x of [229, 358]) {
    // Raceway shoulders locate the balls; a two-piece brass cage separates
    // adjacent rolling elements without filling in the viewing windows.
    const race = [
      [-10, 36],
      [-5, 36],
      [-3, 37.5],
      [0, 38.3],
      [3, 37.5],
      [5, 36],
      [10, 36],
    ];
    ring(
      g,
      bearing,
      steel,
      race.map(([u, r]) => [x + u, r, 46]),
      a,
      b,
      polar,
      40,
      0.56,
    );
    g.part(bearing, iron, 0.56);
    g.lathe([[x - 10, 20], ...race.map(([u, r]) => [x + u, 64 - r]), [x + 10, 20], [x - 10, 20]], 40);
    g.part(bearing, bronze, 0.46);
    for (const d of [-1, 1]) g.cylinder([x + d * 6.2, 0, 0], [x + d * 7.6, 0, 0], 33.5, 36, 30.5);
    for (let i = 0; i < 12; i++) {
      const t = ((i + 0.5) * turn) / 12;
      g.cylinder(polar(x - 6.2, 32, t), polar(x + 6.2, 32, t), 1.45, 6);
    }
    g.part(bearing, '#becdd2', 0.64);
    for (let i = 0; i < 12; i++) {
      const [, y, z] = polar(x, 32, (turn * i) / 12);
      function vertex(j, k) {
        const a = (j * pi) / 8,
          t = (k * turn) / 12;
        const r = j === 0 || j === 8 ? 0 : sin(a);
        const normal = [-cos(a), r * cos(t), r * sin(t)];
        return [[x + 6 * normal[0], y + 6 * normal[1], z + 6 * normal[2]], normal];
      }
      for (let j = 0; j < 8; j++)
        for (let k = 0; k < 12; k++) {
          const [a, u] = vertex(j, k),
            [b, v] = vertex(j + 1, k),
            [c, w] = vertex(j + 1, k + 1),
            [d, s] = vertex(j, k + 1);
          if (j !== 7) g.tri(a, b, c, u, v, w);
          if (j !== 0) g.tri(a, c, d, u, w, s);
        }
    }
  }
}

function base(g) {
  const foot = '泵脚与底座';
  g.part(foot, graphite, 0.42);
  g.box([161, -263, 0], [540, 24, 387]);
  g.box([161, -277, 0], [550, 8, 397]);
  for (const side of [-1, 1]) {
    g.part(foot, iron);
    g.box([161, -263, side * 193.5], [528, 5, 2]);
    g.part(foot, trim);
    g.box([2, -241, side * 127], [143, 20, 106]);
    const contact = side > 0 ? -167 : -182;
    const footWidth = 42;
    for (let j = 0; j < 6; j++) {
      // Conform the pump foot to the low point of the casting at this depth.
      const edge = (u) => {
        const z = side * (112 + 36 * u);
        const r = (side > 0 ? 194 : 209) + 22 * Math.sqrt(1 - (footWidth / 82) ** 2);
        const y = -Math.sqrt(r * r - z * z) + 3;
        return [
          [2 - footWidth / 2, -231, z],
          [2 + footWidth / 2, -231, z],
          [2 + footWidth / 2, y, z],
          [2 - footWidth / 2, y, z],
        ];
      };
      const left = edge(j / 6),
        right = edge((j + 1) / 6);
      if (j === 0) g.quad(...left);
      if (j === 5) g.quad(...right);
      for (let i = 0; i < 4; i++) g.quad(left[i], right[i], right[(i + 1) % 4], left[(i + 1) % 4]);
    }
    g.box([294, -241, side * 64], [119, 20, 95]);
    g.box([294, -147, side * 39], [53, 168, 15]);
    // Gussets carry the bearing pedestal and casing into the machined feet.
    for (const [x, y, z, w, h] of [
      [2, contact, 130, 48, 20],
      [294, -67, 39, 43, 24],
    ]) {
      g.part(foot, enamel);
      for (const d of [-1, 1]) {
        const v = (dz) => [
          [x, y, side * z + dz],
          [x, -231, side * z + dz],
          [x + d * w, -231, side * z + dz],
        ];
        const l = v(-h / 2),
          u = v(h / 2);
        g.tri(...l);
        g.tri(...u);
        for (let j = 1; j < 3; j++) g.quad(l[j], l[(j + 1) % 3], u[(j + 1) % 3], u[j]);
      }
    }
    for (const x of [-48, 52, 254, 334]) {
      const z = side * (x < 100 ? 162 : 90);
      g.part(foot, iron, 0.65);
      g.cylinder([x, -231, z], [x, -227, z], 14, 16, 7);
      g.part(foot, steel, 0.69);
      g.cylinder([x, -227, z], [x, -215, z], 11, 6);
      g.cylinder([x, -215, z], [x, -211, z], 6, 12);
    }
  }
  g.part(foot, trim);
  g.box([294, -69, 0], [70, 28, 92]);
}

const shroudFace = (r) => -6 - 19 * ((145 - r) / 98) ** 2;
const bladeAngle = (r, i) => (turn * i) / 6 - 1.58 * Math.log(r / 47);
const scrollRadius = (t) => 153 + (64 * t) / turn;
// Section planes follow the bore, rotating vane passages and stationary scroll.
// This is a visual aid; the pump curve determines discharge, not the surface shader.
export function liquid(patch) {
  for (const t of [pi * 1.25, pi * 1.75]) {
    patch('water', 'intake', false, 1, 1, (u, v) => {
      const x = -201 + 143 * u;
      return [...polar(x, 40 * v, t), x / 21, v * 2.8];
    });
  }
  for (let i = 0; i < 6; i++)
    patch('water', 'wheel', true, 36, 7, (u, v) => {
      const r = 47.2 + 97.6 * u;
      const t = bladeAngle(r, i) + 4.9 / r + v * (turn / 6 - 9.8 / r);
      return [...polar(shroudFace(r) + 2, r, t), u * 8, v * 5];
    });
  patch('water', 'scroll', false, 100, 1, (u, v) => {
    const t = u * turn;
    const h = scrollRadius(t) + 11.8;
    return [...polar(0, 147 + (h - 147) * v, t), u * 48, v * 4];
  });
  patch('water', 'discharge', false, 28, 1, (u, v) => {
    const y = u * 296,
      k = Math.min(1, y / 200),
      w = k * k * (3 - 2 * k);
    return [0, y, -165 + 0.5 * w - v * (64 + w), y / 25, v * 4];
  });
}

export function build(g, p, r, cut) {
  const keep = cut ? pi * 1.25 : 0,
    stop = cut ? pi * 1.75 : turn;
  volute(g, cut, keep, stop);
  impeller(g, keep, stop);
  suctionAndCovers(g, cut, keep, stop);
  drive(g, cut);
  base(g);
  return describe(p, r, cut);
}

export function describe(p, r, cut) {
  const parts = {
    吸入口: `液体沿泵轴方向进入叶轮中心。当前每台泵通过 ${r.perPumpFlow.toFixed(2)} m³/h。`,
    后弯叶片: `六片叶片在 ${p.speed} r/min 下随轴转动，把机械能传给液体。叶片出口向旋转方向的后方弯曲。`,
    前后盖板: '两片盖板围成闭式叶轮流道。靠吸入口的前盖板带有入口环，后盖板连接轮毂。',
    叶轮轮毂: '轮毂将泵轴扭矩传给叶轮，轴端螺母保持叶轮的轴向位置。',
    渐扩蜗壳: '叶轮外缘沿周向不断排出液体。蜗壳截面沿收集方向增大，引导液体汇入排出口。',
    隔舌: '隔舌位于小截面起点与排出段之间，分隔刚离开叶轮的液流与已经汇集的液流。',
    排出口: `液体在蜗壳末端转入切向排出管。当前单泵扬程 ${r.perPumpHead.toFixed(2)} m，表示单位重量液体获得的机械能。`,
    泵盖: '前侧连接吸入短管，后侧可拆泵盖和密封腔隔开过流部件与轴承。',
    泵轴: '电机经联轴器和轴端平键传递转矩，泵轴带动悬臂端的叶轮。',
    机械密封: '压紧弹簧推动深色动环贴合浅色静环。静环外侧的密封圈封住静环与压盖之间的间隙。',
    滚动轴承: '钢球沿内外圈滚道承载，黄铜保持架让相邻钢球保持间距。两处轴承共同支承悬臂转子。',
    轴承托架: '托架把轴承载荷传给支承结构。整机侧面的圆窗用于观察润滑油位，顶部设加油口。',
    泵脚与底座: '泵脚以螺栓固定在公共底座上，承担泵体自重和运转时的载荷。',
  };
  // Position the eye over the two distinct openings: from -X into the
  // pump chamber and from +Z through the inspection side of the carrier.
  const views = {
    吸入口: [[-130, -20, 0], -1.02, 0.45, 1.74],
    后弯叶片: [[0, 18, 0], -1.43, 0.16, 1.98],
    前后盖板: [[0, 0, 0], -1.1, 0.37, 1.81],
    叶轮轮毂: [[-12, 0, 0], -1.54, 0.25, 2],
    渐扩蜗壳: [[0, 8, -15], -1.46, 0.1, 1.56],
    隔舌: [[0, 60, -171], -1.5, 0.05, 2],
    排出口: [[0, 149, -191], -1.29, 0.25, 1.72],
    泵盖: [[2, 0, 0], 0.98, 0.28, 1.56],
    泵轴: [[250, 0, 0], 0.15, 0.21, 1.62],
    机械密封: [[87, 0, 0], 0.13, 0.23, 2],
    滚动轴承: [[292, 0, 0], 0.1, 0.22, 2],
    轴承托架: [[240, 0, 0], 0.44, 0.34, 1.77],
    泵脚与底座: [[150, -180, 0], -0.42, 0.16, 1.36],
  };
  // Aim below the bounding-box centre to allow for the near edge of the baseplate.
  return {
    parts,
    views,
    target: [133, -45, -41],
    yaw: cut ? -0.91 : -0.76,
    pitch: cut ? 0.23 : 0.28,
    internal: ['后弯叶片', '前后盖板', '叶轮轮毂', '隔舌', '机械密封', '滚动轴承', '泵轴'],
    feet: [[161, -281, 275, 198.5]],
    note: '显示单台卧式单吸泵。结构尺寸为教学示意，运行数据按单台折算。',
  };
}

function impeller(g, start, stop) {
  const blade = '后弯叶片',
    covers = '前后盖板',
    hub = '叶轮轮毂';
  const stations = 32;
  const front = shroudFace;
  const phase = bladeAngle;
  // The front shroud follows the decreasing channel width. Strip away
  // only the near side in section so the rear disk remains behind the vanes.
  const frontPath = [
    [44, -55, -25],
    [47, -55, -25],
  ];
  for (const [r, fillet] of [
    [47.1, 6],
    [48.5, 3.1],
    [51, 1.3],
    [54, 0.46],
  ]) {
    frontPath.push([r, front(r) - 5 - fillet, front(r)]);
  }
  for (let j = 0; j <= 12; j++) {
    const r = mix(57, 145, j / 12);
    frontPath.push([r, front(r) - 5, front(r)]);
  }
  function disk(path, from, to, color) {
    const n = Math.ceil((72 * (to - from)) / turn);
    const edge = (t, j) => {
      const [r, l, h] = path[j];
      return [polar(l, r, t), polar(h, r, t)];
    };
    g.part(covers, color, 0.57);
    for (let i = 0; i < n; i++) {
      const a = mix(from, to, i / n),
        b = mix(from, to, (i + 1) / n);
      for (let j = 1; j < path.length; j++) {
        const u = edge(a, j - 1),
          v = edge(a, j),
          w = edge(b, j),
          x = edge(b, j - 1);
        for (const side of [0, 1]) {
          const normal = (k, t) => {
            const [r0, l0, h0] = path[j - 1],
              [r1, l1, h1] = path[j];
            const slope =
              path === frontPath && j >= 6
                ? (38 * (145 - path[k][0])) / 98 ** 2
                : (side ? h1 - h0 : l1 - l0) / (r1 - r0);
            return sideNormal(polar, slope, 1, t);
          };
          g.quad(u[side], v[side], w[side], x[side], normal(j - 1, a), normal(j, a), normal(j, b), normal(j - 1, b));
        }
      }
      for (const j of [0, path.length - 1]) {
        const u = edge(a, j),
          v = edge(b, j);
        g.quad(...u, v[1], v[0]);
      }
    }
    if (to - from < turn - 1e-8) {
      g.part(covers, brass, 0.48);
      for (const t of [from, to])
        for (let j = 1; j < path.length; j++) {
          const u = edge(t, j - 1),
            v = edge(t, j);
          g.quad(...u, v[1], v[0]);
        }
    }
  }
  disk(frontPath, start, stop, bronze);
  disk(
    [
      [25, 8, 19],
      [45, 8, 16],
      [145, 8, 14],
    ],
    0,
    turn,
    '#a86434',
  );
  g.part(blade, brass, 0.43);
  for (let i = 0; i < 6; i++) {
    // A bevel at the front edge and a flared root against the rear shroud.
    // Differentiate the swept surface to keep the vane sides smooth, but
    // use independent normals on each side of the machined edges.
    const rim = (r) => {
      const x = front(r),
        phi = phase(r, i),
        slope = (38 * (145 - r)) / 98 ** 2;
      const profile = [
        [x - 0.15, -3.2, slope],
        [x + 1, -4.8, slope],
        [6.8, -4.8, 0],
        [8.3, -6.4, 0],
        [8.3, 6.4, 0],
        [6.8, 4.8, 0],
        [x + 1, 4.8, slope],
        [x - 0.15, 3.2, slope],
      ];
      const pts = profile.map(([u, s]) => polar(u, r, phi + s / r));
      const normals = profile.map(([u, s], k) => {
        const next = profile[(k + 1) % 8],
          dx = next[0] - u,
          ds = next[1] - s;
        return [profile[k], next].map(([, arc, dr]) => {
          const t = phi + arc / r,
            radial = (-1.58 - arc / r) * dx - dr * ds;
          const norm = Math.hypot(ds, radial, dx);
          return [ds / norm, (radial * sin(t) - dx * cos(t)) / norm, (-radial * cos(t) - dx * sin(t)) / norm];
        });
      });
      return { pts, normals };
    };
    const close = ({ pts }) => {
      for (let k = 0; k < 3; k++) g.quad(pts[k], pts[k + 1], pts[6 - k], pts[7 - k]);
    };
    let last = rim(47.1);
    close(last);
    for (let j = 1; j <= stations; j++) {
      const next = rim(mix(47.1, 144.8, j / stations));
      for (let k = 0; k < 8; k++) {
        const other = (k + 1) % 8;
        g.quad(
          last.pts[k],
          last.pts[other],
          next.pts[other],
          next.pts[k],
          last.normals[k][0],
          last.normals[k][1],
          next.normals[k][1],
          next.normals[k][0],
        );
      }
      last = next;
    }
    close(last);
  }
  ring(
    g,
    hub,
    bronze,
    [
      [-20, 15, 19],
      [-10, 15, 21],
      [2, 15, 25],
      [8, 15, 35],
      [11, 15, 35],
      [20, 15, 25],
    ],
    0,
    turn,
    polar,
    48,
    0.6,
  );
  g.part(hub, iron, 0.6);
  g.cylinder([-23, 0, 0], [-20, 0, 0], 21, 32, 11);
  g.part(hub, steel, 0.53);
  g.cylinder([-36, 0, 0], [-23, 0, 0], 18, 6, 11);
}

function suctionAndCovers(g, cut, start, stop) {
  const intake = '吸入口',
    name = '泵盖',
    port = '排出口';
  flange(g, intake, polar, -198, -176, 40, 100, 80, start, stop);
  ring(
    g,
    intake,
    steel,
    [
      [-201, 40, 62],
      [-199, 40, 64],
      [-198, 40, 64],
    ],
    start,
    stop,
    polar,
    64,
    0.68,
  );
  ring(
    g,
    intake,
    enamel,
    [
      [-176, 40, 66],
      [-165, 40, 54],
      [-150, 40, 52],
      [-81, 42, 54],
      [-65, 42, 66],
      [-57, 42, 74],
    ],
    start,
    stop,
  );
  ring(
    g,
    intake,
    trim,
    [
      [-146, 52.2, 55],
      [-139, 52.5, 55],
    ],
    start,
    stop,
  );
  // Front plate transitions from the suction neck to the volute shoulder.
  ring(
    g,
    name,
    enamel,
    [
      [-57, 50, 74],
      [-54, 50, 80],
      [-49, 50, 106],
      [-41, 50, 147],
      [-32, 57, 147],
      [-31, 61, 147],
    ],
    start,
    stop,
  );
  ring(
    g,
    name,
    steel,
    [
      [-57, 47.5, 50],
      [-36, 47.5, 50],
    ],
    start,
    stop,
    polar,
    64,
    0.66,
  );
  // Rear plate and removable bearing carrier. A separate opening at +Z
  // exposes the shaft seal; the cover itself closes the full wet perimeter.
  ring(
    g,
    name,
    trim,
    [
      [31, 45, 147],
      [39, 45, 147],
      [42, 45, 142],
      [46, 45, 121],
      [55, 45, 79],
      [60, 45, 68],
    ],
    0,
    turn,
  );
  ring(
    g,
    name,
    iron,
    [
      [41, 136, 144],
      [44, 136, 144],
    ],
    0,
    turn,
  );
  // Keep +X half of the tangential outlet, with the same opening as the volute.
  const end = cut ? pi : turn;
  ring(
    g,
    port,
    enamel,
    [
      [200, 32.5, 43],
      [259, 32.5, 43],
      [273, 32.5, 55],
    ],
    0,
    end,
    outlet,
  );
  flange(g, port, outlet, 273, 293, 32.5, 92.5, 72.5, 0, end);
  ring(
    g,
    port,
    steel,
    [
      [293, 32.5, 60],
      [294, 32.5, 60],
      [296, 32.5, 58],
    ],
    0,
    end,
    outlet,
    64,
    0.68,
  );
  // Retaining bolts and cast ribs on the front cover and back plate.
  for (let j = 0; j < 12; j++) {
    const t = ((j + 0.5) * turn) / 12;
    g.part(name, steel, 0.68);
    g.cylinder(polar(44, 131, t), polar(47, 131, t), 10, 16, 5);
    g.cylinder(polar(47, 131, t), polar(57, 131, t), 8.8, 6);
    if (t <= start || t >= stop) continue;
    g.part(name, trim, 0.28);
    const v = (x, r, w) => polar(x, r, t + w / r);
    const left = [v(-94, 53, -4), v(-57, 53, -4), v(-40, 143, -4), v(-52, 143, -4)];
    const right = [v(-94, 53, 4), v(-57, 53, 4), v(-40, 143, 4), v(-52, 143, 4)];
    g.quad(...left);
    g.quad(...right);
    for (let k = 0; k < 4; k++) g.quad(left[k], right[k], right[(k + 1) % 4], left[(k + 1) % 4]);
  }
}

function flange(g, name, map, x1, x2, bore, rim, boltRadius, start, end) {
  // Fill each annular sector around a real bolt bore. Both nozzle bores and
  // the bolt circle remain open when inspected from either side.
  const count = 8,
    step = turn / count;
  const perArc = 10;
  const at = (x, r, t) => map(x, r, t);
  g.part(name, enamel);
  for (let i = Math.round(start / step); i < Math.round(end / step); i++) {
    const a = step * i,
      b = a + step;
    const boundary = [];
    for (let j = 0; j <= perArc; j++) boundary.push([rim, mix(a, b, j / perArc)]);
    for (let j = 0; j <= perArc; j++) boundary.push([bore, mix(b, a, j / perArc)]);
    function hole(x, [r, t]) {
      const pt = at(x, r, t),
        center = at(x, boltRadius, (a + b) / 2);
      const v = pt.map((p, k) => p - center[k]);
      return v.map((d, k) => center[k] + (d * 9) / Math.hypot(...v));
    }
    boundary.forEach((p, j) => {
      const q = boundary[(j + 1) % boundary.length];
      for (const x of [x1, x2]) g.quad(at(x, ...p), at(x, ...q), hole(x, q), hole(x, p));
      if (p[0] === q[0]) g.quad(at(x1, ...p), at(x2, ...p), at(x2, ...q), at(x1, ...q));
      g.quad(hole(x1, p), hole(x2, p), hole(x2, q), hole(x1, q));
    });
  }
  if (end - start < turn - 1e-8) {
    g.part(name, section);
    for (const t of [start, end]) g.quad(at(x1, bore, t), at(x2, bore, t), at(x2, rim, t), at(x1, rim, t));
  }
}

// The spiral starts at -Z and wraps in the +X rotation direction. Its final
// section continues tangentially into the riser. The tongue is the solid
// wedge between the first turn of the spiral and the near wall of the riser.
function volute(g, cut, keep, stop) {
  const name = '渐扩蜗壳',
    nozzle = '排出口',
    lip = '隔舌';
  const shoulder = scrollRadius;
  const split = 74;
  const arc = (outside, a, t) => polar((outside ? 41 : 31) * sin(a), shoulder(t) + (outside ? 22 : 12) * cos(a), t);
  function atHeight(y, a, outside) {
    if (!y) return 0;
    let lo = 0,
      hi = pi / 3;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (arc(outside, a, mid)[1] < y) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const quarter = 10;
  // The cut surfaces reuse the exact casting and nozzle edge vertices.
  // Stations 60 to 84 cover the lower quarter left intact in the section.
  const levels = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, split / 200, 0.5, 0.65, 0.8, 1];
  const joint = levels.indexOf(split / 200);
  const crown = [[], []],
    riser = [[], []];
  for (const sign of [1, -1]) {
    const opened = cut && sign < 0;
    for (const outer of [false, true]) {
      const color = outer ? enamel : wet;
      const width = sign * (outer ? 41 : 31);
      const angles = Array.from({ length: quarter + 1 }, (_, i) => (sign * i * pi) / (2 * quarter));
      const a0 = angles.map((a) => atHeight(split, a, outer));
      function angle(j, k) {
        if (k < joint) return atHeight(levels[k] * 200, angles[j], outer);
        if (k < 60) return mix(a0[j], pi * 1.25, (k - joint) / (60 - joint));
        return (turn * k) / 96;
      }
      // Sweep one quadrant of the channel. The outside starts above the
      // tongue where the discharge passage separates from the casing.
      function strip(k) {
        const row = angles.map((a, j) => arc(outer, a, angle(j, k)));
        row.push(polar(width, 147, angle(quarter, k)));
        if (cut && sign === 1) crown[Number(outer)][k] = row[0];
        return row;
      }
      // Differentiate the elliptical spiral, including its growth along the sweep.
      function normals(k) {
        return angles.map((a, j) => {
          const t = angle(j, k),
            depth = outer ? 22 : 12;
          const axial = depth * sin(a),
            radial = Math.abs(width) * cos(a);
          const tangent = (-radial * 64) / turn / (shoulder(t) + depth * cos(a));
          const len = Math.hypot(axial, radial, tangent);
          return [axial / len, (radial * sin(t) + tangent * cos(t)) / len, (-radial * cos(t) + tangent * sin(t)) / len];
        });
      }
      const begin = opened ? 60 : outer ? joint : 0;
      let last = strip(begin);
      let normal = normals(begin);
      g.part(name, color);
      for (let i = begin + 1; i <= (opened ? 84 : 96); i++) {
        const next = strip(i),
          nextNormal = normals(i);
        for (let j = 1; j < next.length; j++) {
          const shading = j <= quarter ? [normal[j - 1], normal[j], nextNormal[j], nextNormal[j - 1]] : [];
          g.quad(last[j - 1], last[j], next[j], next[j - 1], ...shading);
        }
        last = next;
        normal = nextNormal;
      }
      if (opened) continue;
      if (outer) {
        for (let i = 0; i < joint; i++) {
          const a = angle(quarter, i),
            b = angle(quarter, i + 1);
          g.quad(
            polar(width, 147, a),
            polar(width, 147, b),
            polar(width, shoulder(b), b),
            polar(width, shoulder(a), a),
          );
        }
      }

      // Transition from the asymmetric volute throat to a round DN65 bore.
      const q = quarter;
      function throat(j) {
        if (j <= q) return arc(outer, (((sign * pi) / 2) * j) / q, outer ? a0[j] : 0);
        if (j >= 2 * q) return arc(outer, ((sign * pi) / 2) * (3 - j / q), turn);
        const k = (j - q) / q;
        return [width, 0, -153 - 64 * k];
      }
      const tube = (j, u) => {
        const p = throat(j);
        const target = outlet(200, outer ? 43 : 32.5, (sign * pi * j) / (3 * q));
        // Along the near edge the outside meets the spiral above y=0.
        // Trace the side from its actual intersection with the first turn.
        if (outer && j === q && u < split / 200)
          return arc(true, (sign * pi) / 2, atHeight(u * 200, (sign * pi) / 2, true));
        const v = outer && j <= q ? Math.max(0, (u * 200 - split) / (200 - split)) : u;
        const smooth = v * v * (3 - 2 * v);
        const z = p[2] + (target[2] - p[2]) * smooth;
        return [mix(p[0], target[0], smooth), mix(p[1], target[1], v), z];
      };
      g.part(nozzle, enamel);
      if (cut && sign === 1) riser[Number(outer)] = levels.map((u) => [tube(0, u), tube(3 * q, u)]);
      for (let i = 1; i < levels.length; i++) {
        const u = levels[i - 1],
          v = levels[i];
        for (let j = 0; j < 3 * q; j++) {
          if (outer && j < q && v <= split / 200) continue;
          if (j === 0) g.part(!outer && v <= split / 200 ? lip : nozzle, enamel);
          if (j === q) g.part(nozzle, enamel);
          g.quad(tube(j, u), tube(j + 1, u), tube(j + 1, v), tube(j, v));
        }
      }
    }
  }
  if (!cut) return;
  g.part(name, section);
  for (let i = joint; i < 96; i++) {
    if (i >= 60 && i < 84) continue;
    g.quad(crown[0][i], crown[1][i], crown[1][i + 1], crown[0][i + 1]);
  }
  for (const t of [keep, stop]) {
    for (let j = 0; j < quarter; j++) {
      const a = (-pi * j) / (2 * quarter),
        b = (-pi * (j + 1)) / (2 * quarter);
      g.quad(arc(false, a, t), arc(false, b, t), arc(true, b, t), arc(true, a, t));
    }
    g.quad(polar(-31, 147, t), polar(-41, 147, t), polar(-41, shoulder(t), t), polar(-31, shoulder(t), t));
  }
  for (let j = 1; j < levels.length; j++) {
    g.part(nozzle, section);
    for (const k of [0, 1]) {
      if (k === 0 && j <= joint) continue;
      g.quad(riser[0][j - 1][k], riser[0][j][k], riser[1][j][k], riser[1][j - 1][k]);
    }
    if (j <= joint) {
      g.part(lip, '#ed7948');
      const previous = crown[0][j - 1];
      if (j === joint) {
        g.tri(previous, crown[0][j], crown[1][j]);
        g.tri(previous, crown[1][j], riser[0][j][0]);
        g.tri(previous, riser[0][j][0], riser[0][j - 1][0]);
      } else g.quad(previous, crown[0][j], riser[0][j][0], riser[0][j - 1][0]);
    }
  }
}
