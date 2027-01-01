// Horizontal, overhung, single-stage volute pump. Dimensions in mm illustrate
// the topology of a pump, not a drawing of a particular manufacturer's product.
// https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/volute-casing-pump-1117514
// https://www.ksb.com/en-global/centrifugal-pump-lexicon/article/vane-1118440
import { vane, shroud as shroudFace, thickness, lean } from './scenes.js';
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
const ballSteel = '#becdd2';
const oil = '#ae6518';

// Sectioned rotationally symmetrical shrouds stay in the viewing plane.
// The impeller vanes, hub, key and moving seal parts turn with the shaft.
export function rotates({ name, color }) {
  return (
    ['泵轴', '后弯叶片', '叶轮轮毂'].includes(name) ||
    (name === '机械密封' && [steel, graphite, bronze].includes(color))
  );
}

// SKF, Spectrum Analysis, p. 18. Fixed outer race, radial contacts and
// pure rolling: cage speed = (1 - ball diameter / pitch diameter) / 2.
export function speedRatio(batch) {
  if (batch.name !== '滚动轴承') return rotates(batch) ? 1 : 0;
  if (batch.color === iron) return 1;
  return [bronze, ballSteel].includes(batch.color) ? (1 - 12 / 64) / 2 : 0;
}

// A mark on the ball moves relative to its carrier. At the stationary
// outer contact, the orbit velocity and the ball surface velocity cancel.
export function relativeSpin(batch) {
  return batch.name === '滚动轴承' && batch.color === ballSteel ? -(32 / 6 + 1) * speedRatio(batch) : 0;
}

function sideNormal(map, dx, dr, t) {
  const norm = Math.hypot(dx, dr) || 1;
  const r = dx / norm,
    h = -dr / norm;
  return map === outlet ? [r * sin(t), h, r * cos(t)] : [h, r * sin(t), -r * cos(t)];
}

function ring(g, name, color, profile, start, end, map = polar, count = 64, metal = 0.35, cutColor = section) {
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
    for (const k of [0, 1]) {
      for (let j = 1; j < profile.length; j++) {
        const before = j - 1;
        // A groove on one wall doesn't subdivide the opposite cylinder.
        while (
          j + 1 < profile.length &&
          profile[before][k + 1] === profile[j][k + 1] &&
          profile[j][k + 1] === profile[j + 1][k + 1]
        )
          j++;
        const dx = profile[j][0] - profile[before][0],
          dr = profile[j][k + 1] - profile[before][k + 1];
        if (!dx && !dr) continue;
        const u = sideNormal(map, dx, dr, a),
          v = sideNormal(map, dx, dr, b);
        g.quad(atA[before][k], atA[j][k], atB[j][k], atB[before][k], u, u, v, v);
      }
    }
    for (const j of [0, profile.length - 1]) g.quad(...atA[j], atB[j][1], atB[j][0]);
  }
  if (end - start >= turn - 1e-8) return;
  const cap = end - start < pi / 2 ? color : cutColor;
  g.part(name, cap, cap === color ? metal : 0.35);
  for (const t of [start, end]) {
    for (let j = 1; j < profile.length; j++) {
      if (profile[j - 1][0] === profile[j][0]) continue;
      const edge = face(profile[j], t);
      g.quad(...face(profile[j - 1], t), edge[1], edge[0]);
    }
  }
}

// A continuous helical wire. The local frame is perpendicular to the tangent
// of the helix, so adjacent turns have a round, closed cross-section.
function sealSpring(g, cut) {
  const radius = 27,
    wire = 2,
    pitch = 36 / (5 * turn),
    length = Math.hypot(pitch, radius);
  const count = cut ? 160 : 100,
    sides = cut ? 10 : 6;
  function station(j) {
    const t = (5 * turn * j) / count;
    // End coils fit into annular recesses in the two thrust collars.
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

// Mill a flat-bottomed keyseat, then fit a parallel key. The central land
// ends at the sides of the key rather than passing through its solid body.
function keyedLand(g, left, right, radius, half, bottom, top) {
  const split = Math.asin(half / radius),
    shoulder = Math.sqrt(radius ** 2 - half ** 2);
  g.part('泵轴', steel, 0.56);
  g.lathe(
    [
      [left, radius],
      [right, radius],
    ],
    40,
    split,
    turn - split,
  );
  for (const x of [left, right]) {
    g.quad([x, bottom, -half], [x, bottom, half], [x, shoulder, half], [x, shoulder, -half]);
    const point = (t) => [x, radius * cos(t), radius * sin(t)];
    for (let j = 0; j < 4; j++) g.tri([x, shoulder, 0], point(((j - 2) * split) / 2), point(((j - 1) * split) / 2));
  }
  g.part('泵轴', iron, 0.72);
  g.box([(left + right) / 2, (top + bottom) / 2, 0], [right - left, top - bottom, 2 * half]);
}

function drive(g, cut) {
  const shaft = '泵轴',
    seal = '机械密封',
    support = '轴承托架',
    bearing = '滚动轴承';
  const a = cut ? 1.25 * pi : 0,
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
    ],
    36,
  );
  g.lathe(
    [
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
      [410, 16],
    ],
    36,
  );
  g.lathe(
    [
      [458, 16],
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
  keyedLand(g, -20, 20, 15, 3, 11.5, 17.5);
  keyedLand(g, 410, 458, 16, 4.5, 12, 18.5);
  // Helical thread runout ahead of the locking nut.
  const thread = (j) => {
    const t = (j * turn) / 28,
      x = -39 + (j * 1.2) / 28;
    return [polar(x, 11, t), polar(x + 0.43, 11.65, t), polar(x + 0.86, 11, t)];
  };
  for (let j = 0; j < 49; j++) {
    const l = thread(j),
      h = thread(j + 1);
    for (const i of [0, 1]) g.quad(l[i], h[i], h[i + 1], l[i + 1]);
  }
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
  // Tab washer and a slotted locknut retain the outboard inner race.
  g.cylinder([368, 0, 0], [370, 0, 0], 27, 32, 19);
  g.cylinder([370, 0, 0], [379, 0, 0], 24, 32, 19);
  for (let i = 0; i < 4; i++) {
    const phase = (i * pi) / 2;
    ring(
      g,
      shaft,
      iron,
      [
        [370, 24, 27],
        [378, 24, 27],
        [379, 24, 26],
      ],
      phase + 0.11,
      phase + pi / 2 - 0.11,
      polar,
      32,
      0.72,
    );
  }
  g.box([373, 25.5, 0], [6, 3, 4.8]);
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
      [43, 34],
      [44, 35],
      [49, 35],
      [50, 34],
      [50, 29.4],
      [48, 29.4],
      [48, 24.6],
      [50, 24.6],
      [50, 22],
      [43, 22],
    ],
    36,
  );
  g.lathe(
    [
      [86, 22],
      [86, 24.6],
      [88, 24.6],
      [88, 29.4],
      [86, 29.4],
      [86, 34],
      [87, 35],
      [91, 35],
      [91, 22],
      [86, 22],
    ],
    36,
  );
  // Two axial drive pins outside the coil transmit torque, leaving the
  // follower free to move axially. Opposed radial screws lock the collar.
  for (const t of [pi / 2, 1.5 * pi]) {
    g.cylinder(polar(50, 31.8, t), polar(86, 31.8, t), 2, 12);
    g.cylinder(polar(46.5, 34.8, t), polar(46.5, 36.5, t), 3, 10, 1.6);
  }
  g.part(seal, graphite, 0.21);
  for (const t of [pi / 2, 1.5 * pi]) g.cylinder(polar(46.5, 34.9, t), polar(46.5, 36.1, t), 1.6, 6);
  g.lathe(
    [
      [91, 22],
      [91, 33],
      [92, 34],
      [99.6, 34],
      [101, 32.6],
      [101, 25.5],
      [100, 24.5],
      [100, 22],
      [91, 22],
    ],
    40,
  );
  // Section a narrow sector of the fixed seat and its elastomer to show
  // the running face at x=101. Leave the carbon ring continuous: a sector
  // removed from the rotating half would turn away from the cut plane.
  const seatEnd = cut ? 3.03125 * pi : turn;
  ring(
    g,
    seal,
    '#d2cbb0',
    [
      [101, 24, 33],
      [102.5, 24, 36],
      [114, 24, 36],
      [115, 25, 35],
    ],
    a,
    seatEnd,
    polar,
    cut ? 63 : 40,
    0.14,
    '#e8b670',
  );
  ring(
    g,
    seal,
    '#1f292f',
    [
      [105.05, 36, 36.18],
      [105.7, 36, 38.1],
      [106.5, 36, 38.8],
      [108, 36, 39],
      [109.5, 36, 38.8],
      [110.3, 36, 38.1],
      [110.95, 36, 36.18],
    ],
    a,
    seatEnd,
    polar,
    cut ? 63 : 40,
    0.1,
    '#704333',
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
    iron,
  );
  g.part(seal, bronze, 0.52);
  sealSpring(g, cut);
  g.part(seal, '#a0abb1', 0.55);
  for (let j = 0; j < 6; j++) {
    const t = ((j + 0.5) * turn) / 6;
    if (cut && t > b - turn && t < a) continue;
    g.cylinder(polar(123, 51, t), polar(125, 51, t), 7, 12, 3);
    g.cylinder(polar(125, 51, t), polar(131, 51, t), 5.8, 6);
  }
  // Four webs join the rear cover to the bearing carrier, leaving two
  // inspection openings around the exposed shaft and gland.
  for (let j = 0; j < 4; j++) {
    const mid = pi / 4 + (j * pi) / 2;
    if (cut && mid > b - turn && mid <= a) continue;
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
      [55, 67, 96],
      [64, 67, 96],
      [68, 67, 89],
    ],
    a,
    b,
    polar,
    56,
  );
  for (let j = 0; j < 4; j++) {
    const t = (j * pi) / 2;
    if (cut && t > b - turn && t < a) continue;
    g.part(support, iron, 0.5);
    g.cylinder(polar(68, 79, t), polar(70, 79, t), 9, 16);
    g.part(support, steel, 0.66);
    g.cylinder(polar(70, 79, t), polar(79, 79, t), 7.8, 6);
  }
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
    if (cut && mid > b - turn && mid < a) continue;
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
  // Oil drain boss at the low point beside the pedestal.
  g.part(support, trim);
  g.cylinder([237, -61, 0], [237, -74, 0], 11, 20);
  g.part(support, steel, 0.66);
  g.cylinder([237, -74, 0], [237, -81, 0], 9, 6);
  if (!cut) {
    // Top fill plug and oil-level window only on the intact carrier wall.
    g.part(support, trim);
    g.cylinder([288, 57, 0], [288, 69, 0], 16, 24);
    g.part(support, iron, 0.5);
    g.cylinder([288, 69, 0], [288, 72, 0], 14, 24);
    g.part(support, steel, 0.66);
    g.cylinder([288, 72, 0], [288, 80, 0], 12, 6);
    g.cylinder([288, 80, 0], [288, 86, 0], 7, 12);
    g.cylinder([288, 86, 0], [288, 89, 0], 12, 24);
    g.part(support, trim);
    g.cylinder([294, -32, 39], [294, -32, 65], 15, 28);
    g.part(support, steel, 0.66);
    g.cylinder([294, -32, 65], [294, -32, 69], 14, 28, 10);
    for (let i = 0; i < 28; i++) {
      g.part(support, i < 14 ? '#304557' : oil, 0.3);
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
      [397, 17, 38],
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
    if (cut && t > b - turn && t < a) continue;
    g.part(support, steel, 0.66);
    g.cylinder(polar(397, 56, t), polar(404, 56, t), 7, 6);
  }
  // Recessed sealing lips at each end of the oil-filled housing.
  for (const [x, d, r] of [
    [188, -1, 20],
    [403, 1, 16],
  ]) {
    ring(
      g,
      support,
      trim,
      [
        [0, r + 1, 30],
        [2, r, 29],
        [4, r, 26],
        [5, r + 2, 25],
      ].map(([u, i, o]) => [x + u * d, i, o]),
      a,
      b,
      polar,
      36,
    );
  }
  // Two open ball-bearing sections. The races are cut, the rolling elements
  // remain in their pitch circle to make the load path visible.
  for (const x of [229, 358]) {
    // Keep the faceted groove outside the ball's swept envelope, even
    // half-way between circumferential samples of the fixed outer race.
    const race = [
      [-10, 36],
      [-5, 36],
      [-3.75, 37],
      [-1.25, 38.1],
      [1.25, 38.1],
      [3.75, 37],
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
      48,
      0.56,
      steel,
    );
    g.part(bearing, iron, 0.56);
    g.lathe([[x - 10, 20], ...race.map(([u, r]) => [x + u, 64 - r]), [x + 10, 20], [x - 10, 20]], 48);
    g.part(bearing, bronze, 0.46);
    for (const d of [-1, 1]) g.cylinder([x + d * 6.2, 0, 0], [x + d * 7.6, 0, 0], 33.5, 36, 30.5);
    for (let i = 0; i < 12; i++) {
      const t = ((i + 0.5) * turn) / 12;
      g.cylinder(polar(x - 6.2, 32, t), polar(x + 6.2, 32, t), 1.45, 6);
      if (cut) {
        for (const d of [-1, 1]) g.cylinder(polar(x + d * 7.6, 32, t), polar(x + d * 8.4, 32, t), 1.9, 6);
      }
    }
    g.part(bearing, ballSteel, 0.64);
    for (let i = 0; i < 12; i++) {
      const [, y, z] = polar(x, 32, (turn * i) / 12);
      const rows = cut ? 12 : 6,
        sides = cut ? 20 : 8;
      function vertex(j, k) {
        const a = (j * pi) / rows,
          t = (k * turn) / sides;
        const r = j === 0 || j === rows ? 0 : sin(a);
        const normal = [-cos(a), r * cos(t), r * sin(t)];
        return [[x + 6 * normal[0], y + 6 * normal[1], z + 6 * normal[2]], normal];
      }
      for (let j = 0; j < rows; j++)
        for (let k = 0; k < sides; k++) {
          const [a, u] = vertex(j, k),
            [b, v] = vertex(j + 1, k),
            [c, w] = vertex(j + 1, k + 1),
            [d, s] = vertex(j, k + 1);
          if (j !== rows - 1) g.tri(a, b, c, u, v, w);
          if (j !== 0) g.tri(a, c, d, u, w, s);
        }
    }
  }

  // Retaining shoulders back the outer races. A bearing oil bath is at
  // the centre of the lowest ball at rest (SKF, Selecting a suitable oil).
  for (const [x, end] of [
    [214, 219],
    [368, 373],
  ]) {
    ring(
      g,
      support,
      iron,
      [
        [x, 39, 46],
        [end, 39, 46],
      ],
      a,
      b,
      polar,
      36,
      0.5,
    );
  }
  if (cut) {
    // Stop the oil section at the inward faces of the bearing cages.
    // Clip it to the actual sloping bore, keeping the shaft above the oil.
    let last;
    for (const [x, bore] of [
      [239, 46],
      [249, 46],
      [262, 49],
      [324, 49],
      [339, 46],
      [348, 46],
    ]) {
      const z = Math.sqrt((bore - 0.15) ** 2 - 32 ** 2);
      const row = [[x, -32, -z], [x, -32, 32], polar(x, bore, a)];
      if (last) {
        g.part(support, oil, 0.3);
        g.quad(last[0], last[1], row[1], row[0]);
        g.quad(last[1], last[2], row[2], row[1]);
      }
      last = row;
    }
  }
}

// Milled mounting pads with truncated corners and a bevel at the top.
function pad(g, x, y, z, length, height, width, cut) {
  function rim(level, offset) {
    const l = length / 2 - offset,
      w = width / 2 - offset;
    return [
      [l - cut, w],
      [l, w - cut],
      [l, cut - w],
      [l - cut, -w],
      [cut - l, -w],
      [-l, cut - w],
      [-l, w - cut],
      [cut - l, w],
    ].map(([dx, dz]) => [x + dx, y + level, z + dz]);
  }
  const floor = rim(0, 0),
    edge = rim(height - 2, 0),
    top = rim(height, 2);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    g.tri([x, y, z], floor[i], floor[j]);
    g.quad(floor[i], floor[j], edge[j], edge[i]);
    g.quad(edge[i], edge[j], top[j], top[i]);
    g.tri([x, y + height, z], top[i], top[j]);
  }
}

function base(g) {
  const foot = '泵脚与底座';
  g.part(foot, graphite, 0.42);
  pad(g, 161, -275, 0, 540, 24, 387, 10);
  pad(g, 161, -281, 0, 550, 6, 397, 10);
  for (const side of [-1, 1]) {
    g.part(foot, iron);
    g.box([161, -263, side * 193.5], [528, 5, 2]);
    g.part(foot, trim);
    pad(g, 2, -251, side * 127, 143, 20, 106, 12);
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
    pad(g, 294, -251, side * 64, 119, 20, 95, 12);
    // Cast saddle spreading toward the feet, with a central opening.
    const sectionAt = (y, z, w) =>
      [
        [-w, -9],
        [w, -9],
        [w, 9],
        [-w, 9],
      ].map(([dx, dz]) => [294 + dx, y, side * (z + dz)]);
    let cap = sectionAt(-83, 31, 30);
    g.quad(...cap);
    for (const next of [
      sectionAt(-94, 32, 25),
      sectionAt(-204, 58, 25),
      sectionAt(-222, 62, 32),
      sectionAt(-231, 63, 38),
    ]) {
      for (let j = 0; j < 4; j++) g.quad(cap[j], next[j], next[(j + 1) % 4], cap[(j + 1) % 4]);
      cap = next;
    }
    // Gussets carry the bearing pedestal and casing into the machined feet.
    for (const [x, y, z, w, h] of [
      [2, contact, 130, 48, 20],
      [294, -83, 31, 46, 12],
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
      g.cylinder([x, -231, z], [x, -227, z], 14, 16);
      g.part(foot, steel, 0.69);
      g.cylinder([x, -227, z], [x, -215, z], 11, 6);
      g.cylinder([x, -215, z], [x, -211, z], 6, 12);
    }
  }
  g.part(foot, trim);
  pad(g, 294, -83, 0, 70, 28, 92, 5);
  // Bottom drain, sealing washer and removable plug clear the soleplate.
  g.part('渐扩蜗壳', enamel);
  g.cylinder([0, -218, -10], [0, -232, -10], 15, 24);
  g.part('渐扩蜗壳', steel, 0.64);
  g.cylinder([0, -232, -10], [0, -234, -10], 13, 20);
  g.cylinder([0, -234, -10], [0, -244, -10], 11, 6);
}

const scrollRadius = (t) => 153 + (64 * t) / turn;
const blend = (x) => {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
};
// Round both sides of the cutwater, keeping a solid tongue even just
// above its tip. The far wall of the scroll is unchanged.
const nose = (y) => 2.6 * Math.sqrt(1 - Math.exp(-y / 1.8)) * Math.exp(-((y / 31) ** 2));
const wetRadius = (t) => scrollRadius(t) - nose(165 * t);
// Reduce the asymmetric outlet to a round throat, then recover area in
// a shallow diffuser. The liquid section uses the same wall coordinates.
const diffuserRadius = (y) => 26 + 6.5 * blend((y - 110) / 130);
const transition = (y) => blend(y / 110);
const dischargeEdge = (y, side) =>
  mix(-197 + side * 32 - (side > 0 ? nose(y) : 0), -197 + side * diffuserRadius(y), transition(y));
// Section planes follow the bore, rotating vane passages and stationary scroll.
// This is a visual aid; the pump curve determines discharge, not the surface shader.
export function liquid(patch) {
  // Clip the suction section around the shaft nose, locking nut and
  // widening hub. End below the leading edges at any steering angle.
  const eye = [
    [-201, 0, 39.8],
    [-150, 0, 39.8],
    [-81, 0, 41.8],
    [-57, 0, 41.8],
    [-54, 0, 43.8],
    [-42, 0, 43.8],
    [-40.5, 12.5, 43.8],
    [-36.5, 18.5, 43.8],
    [-24, 21.5, 43.8],
    [-19, 21.5, 46.8],
    [-9, 22, 46.8],
  ];
  for (const t of [pi * 1.25, pi * 1.75]) {
    patch('water', 'intake', false, eye.length - 1, 1, (u, v) => {
      const [x, inside, outside] = eye[Math.round(u * (eye.length - 1))];
      return [...polar(x, mix(inside, outside, v), t), x / 21, v * 2.8];
    });
  }
  for (let i = 0; i < 6; i++)
    patch('water', 'wheel', true, 36, 7, (u, v) => {
      const r = 47.2 + 97.6 * u;
      const x = shroudFace(r) + 2,
        shoulder = 5.4 * Math.max(0.9, thickness(r));
      const t = vane(i, r) + (lean(r, x) + shoulder) / r + v * (turn / 6 - (2 * shoulder) / r);
      return [...polar(x, r, t), u * 8, v * 5];
    });
  patch('water', 'scroll', false, 128, 1, (u, v) => {
    const t = u * u * turn;
    // Reserve the sagitta of the straight wall facets between stations.
    const h = wetRadius(t) + 11.45;
    return [...polar(0, 147 + (h - 147) * v, t), (t / turn) * 48, v * 4];
  });
  patch('water', 'discharge', false, 48, 1, (u, v) => {
    const y = u * u * 296;
    return [0, y, mix(dischargeEdge(y, 1) - 0.38, dischargeEdge(y, -1) + 0.38, v), y / 25, v * 4];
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
  if (!cut) {
    // Short folded bracket between the pump and bearing pedestal.
    const owner = '泵脚与底座';
    g.part(owner, iron, 0.52);
    g.box([154, -249.5, 124], [110, 3, 26]);
    g.box([154, -218, 135], [110, 62, 3]);
    g.nameplate(owner, [154, -218, 140], 104, [
      'P-101',
      '卧式离心泵',
      ['进口内径', '80 mm', '出口内径', '65 mm'],
      ['叶轮外径', '290 mm', '叶片数', '6 片'],
      ['级数', '单级', '吸入方式', '单吸'],
    ]);
  }
  return describe(p, r, cut);
}

export function describe(p, r, cut) {
  const parts = {
    吸入口: `液体沿泵轴方向进入叶轮中心。当前每台泵通过 ${r.perPumpFlow.toFixed(2)} m³/h。`,
    后弯叶片: `六片叶片在 ${p.speed} r/min 下随轴转动，把机械能传给液体。叶片出口向旋转方向的后方弯曲。`,
    前后盖板: '两片盖板围成闭式叶轮流道。靠吸入口的前盖板带有入口环，后盖板连接轮毂。',
    叶轮轮毂: '轮毂局部剖开，露出传递转矩的平键。轴端螺母和垫圈将叶轮压在轴肩上。',
    渐扩蜗壳: '叶轮外缘沿周向不断排出液体。蜗壳截面沿收集方向增大，引导液体汇入排出口。',
    隔舌: '隔舌位于小截面起点与排出段之间，分隔刚离开叶轮的液流与已经汇集的液流。',
    排出口: `液体从 52 mm 喉部进入扩散段，到达 65 mm 管口时平均流速降低。当前单泵扬程为 ${r.perPumpHead.toFixed(2)} m。`,
    泵盖: '本例的吸入盖与后盖均可拆。吸入盖内的口环与叶轮入口留有小间隙，限制高压液体回流。后盖连接密封腔。',
    泵轴: '电机经联轴器和轴端平键传递转矩，泵轴带动悬臂端的叶轮。',
    机械密封: '传动销带动动环转动，弹簧将深色动环压向浅色静环。静环外侧的密封圈封住它与压盖之间的间隙。',
    滚动轴承: '两处轴承支承悬臂转子。黄铜保持架隔开钢球。图中用外圈固定、无滑动的几何关系演示公转，不显示钢球自转。',
    轴承托架: '托架把轴承载荷传给支座。本例采用油浴润滑。停机时，油位视窗中心与最低处的钢球中心等高。',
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
  for (let j = 0; j <= 9; j++) {
    const r = mix(57, 145, j / 9);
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
      [35, 8, 17.5],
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
        phi = vane(i, r),
        slope = (38 * (145 - r)) / 98 ** 2;
      const profile = [
        [x - 0.15, -3.2, slope],
        [x + 1, -4.8, slope],
        [6.8, -4.8, 0],
        [8, -7, 0],
        [8, 7, 0],
        [6.8, 4.8, 0],
        [x + 1, 4.8, slope],
        [x - 0.15, 3.2, slope],
      ].map(([u, s, dr]) => {
        const offset = (h) => s * thickness(r + h) + lean(r + h, u + dr * h);
        return [u, offset(0), dr, (offset(0.001) - offset(-0.001)) / 0.002];
      });
      const pts = profile.map(([u, s]) => polar(u, r, phi + s / r));
      const normals = profile.map(([u, s], k) => {
        const next = profile[(k + 1) % 8],
          dx = next[0] - u,
          ds = next[1] - s;
        return [profile[k], next].map(([, arc, dr, da]) => {
          const t = phi + arc / r,
            radial = (-1.58 + da - arc / r) * dx - dr * ds;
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
    for (let j = -1; j <= stations; j++) {
      const next = rim(j === -1 ? 47.45 : j === 0 ? 48.3 : mix(47.1, 144.8, j / stations));
      for (let k = 0; k < 8; k++) {
        if (k === 3) continue; // The root shares its face with the rear shroud.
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
  const profile = [
    [-20, 15, 19],
    [-10, 15, 21],
    [2, 15, 25],
    [8, 15, 35],
    [17.5, 15, 35],
    [20, 15, 25],
  ];
  // The section lifts a narrow sector of the hub to expose the fitted
  // key. The complete hub closes over the key with a flat-bottomed slot.
  const split = stop - start < turn ? 0.36 : Math.asin(3 / 15);
  ring(g, hub, bronze, profile, pi / 2 + split, 2.5 * pi - split, polar, 48, 0.6);
  if (stop - start >= turn) {
    // Four segments trace the two sides and roof of the keyway.
    const slot = (x, r, t) => {
      const step = Math.round((2 * (t - pi / 2)) / split);
      if (r > 15 || Math.abs(step) === 2) return polar(x, r, t);
      return [x, 17.6, step * 3];
    };
    ring(g, hub, bronze, profile, pi / 2 - split, pi / 2 + split, slot, 60, 0.6);
  }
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
  // A removable suction cover registers in the casting. The gasket sits
  // between the two shoulders; the studs terminate in the thickened rim.
  ring(
    g,
    name,
    enamel,
    [
      [-57, 50, 74],
      [-54, 50, 88],
      [-54, 50, 142],
      [-52, 50, 145],
      [-45, 50, 145],
      [-45, 50, 116],
      [-39, 50, 116],
      [-32, 57, 116],
      [-31, 61, 116],
    ],
    start,
    stop,
  );
  ring(
    g,
    name,
    trim,
    [
      [-43, 116, 145],
      [-41, 116, 147],
      [-31, 116, 147],
    ],
    start,
    stop,
  );
  ring(
    g,
    name,
    iron,
    [
      [-45, 116, 144],
      [-43, 116, 144],
    ],
    start,
    stop,
  );
  // A stepped, replaceable labyrinth ring throttles leakage back to
  // the suction eye without touching the rotating shroud (radius 47).
  ring(
    g,
    name,
    steel,
    [
      [-57, 48.8, 50],
      [-55, 47.45, 50],
      [-51, 47.45, 50],
      [-50.5, 48.65, 50],
      [-48, 48.65, 50],
      [-47.5, 47.45, 50],
      [-44, 47.45, 50],
      [-43.5, 48.65, 50],
      [-41, 48.65, 50],
      [-40.5, 47.45, 50],
      [-39, 47.45, 50],
    ],
    start,
    stop,
    polar,
    48,
    0.68,
    steel,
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
      [41, 45, 145],
      [41, 45, 119],
      [46, 45, 116],
      [55, 45, 96],
      [55, 45, 67],
      [60, 45, 67],
    ],
    0,
    turn,
  );
  ring(
    g,
    name,
    iron,
    [
      [41, 119, 144],
      [44, 119, 144],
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
      [240, 32.5, 43],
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
    function stud(x, d, r, angle) {
      const at = (u) => polar(x + d * u, r, angle);
      g.part(name, iron);
      g.cylinder(at(0), at(3), 11, 16);
      g.part(name, steel, 0.68);
      g.cylinder(at(3), at(13), 9.5, 6);
      g.cylinder(at(13), at(16), 5.4, 10);
    }
    stud(44, 1, 131, t);
    const bolt = (j * turn) / 12;
    if (bolt >= start && bolt < stop) stud(-54, -1, 130, bolt);
    if (t <= start || t >= stop) continue;
    g.part(name, enamel);
    const v = (x, r, w) => polar(x, r, t + w / r);
    // The roots land in the nozzle fillet and flare where the rib joins
    // the flange. Both long edges carry a small casting bevel.
    const rib = (r, tip, root, w) => [
      v(root, r, -w - 2),
      v(tip + 1.5, r, -w),
      v(tip, r, -w + 1.5),
      v(tip, r, w - 1.5),
      v(tip + 1.5, r, w),
      v(root, r, w + 2),
    ];
    let last = rib(52, -106, -62, 5);
    for (const edge of [
      rib(58, -101, -60, 4.5),
      rib(78, -82, -54, 4),
      rib(122, -61, -53, 3.5),
      rib(131, -58, -53, 4),
      rib(136, -55, -53, 6),
    ]) {
      for (let k = 0; k < 5; k++) g.quad(last[k], last[k + 1], edge[k + 1], edge[k]);
      last = edge;
    }
    g.quad(last[0], last[1], last[4], last[5]);
    g.quad(last[1], last[2], last[3], last[4]);
  }
}

function flange(g, name, map, x1, x2, bore, rim, boltRadius, start, end) {
  // Fill each annular sector around a real bolt bore. Both nozzle bores and
  // the bolt circle remain open when inspected from either side.
  const count = 8,
    step = turn / count;
  const perArc = 8;
  const at = (x, r, t) => map(x, r, t);
  g.part(name, enamel);
  for (let i = Math.round(start / step); i < Math.round(end / step); i++) {
    const a = step * i,
      b = a + step;
    const boundary = [];
    for (let j = 0; j <= perArc; j++) boundary.push([rim, mix(a, b, j / perArc)]);
    // Subdivide the radial sides too. A single long chord across each
    // side of the sector would flatten the two sides of the bolt bore.
    for (let j = 1; j < 5; j++) boundary.push([mix(rim, bore, j / 5), b]);
    for (let j = 0; j <= perArc; j++) boundary.push([bore, mix(b, a, j / perArc)]);
    for (let j = 1; j < 5; j++) boundary.push([mix(bore, rim, j / 5), a]);
    const normal = (t) => sideNormal(map, 1, 0, t);
    function hole(x, [r, t]) {
      const pt = at(x, r, t),
        center = at(x, boltRadius, (a + b) / 2);
      const v = pt.map((p, k) => p - center[k]);
      return v.map((d, k) => center[k] + (d * 9) / Math.hypot(...v));
    }
    boundary.forEach((p, j) => {
      const q = boundary[(j + 1) % boundary.length];
      for (const x of [x1, x2]) g.quad(at(x, ...p), at(x, ...q), hole(x, q), hole(x, p));
      if (p[0] === q[0]) {
        const u = normal(p[1]),
          v = normal(q[1]);
        g.quad(at(x1, ...p), at(x2, ...p), at(x2, ...q), at(x1, ...q), u, u, v, v);
      }
      const center = at(x1, boltRadius, (a + b) / 2);
      const n = (pt) => hole(x1, pt).map((val, i) => (val - center[i]) / 9);
      const u = n(p),
        v = n(q);
      g.quad(hole(x1, p), hole(x2, p), hole(x2, q), hole(x1, q), u, u, v, v);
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
  const arc = (outside, a, t) =>
    polar((outside ? 41 : 31) * sin(a), (outside ? shoulder(t) : wetRadius(t)) + (outside ? 22 : 12) * cos(a), t);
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
  const levels = [0, 0.4, 1.5, 4, 10, 22, 38, 56, split, 90, 110, 130, 150, 175, 200, 220, 240];
  const joint = levels.indexOf(split);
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
        if (k < joint) return atHeight(levels[k], angles[j], outer);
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
          const growth = outer ? 64 / turn : (wetRadius(t + 1e-5) - wetRadius(t)) / 1e-5;
          const tangent = (-radial * growth) / (shoulder(t) + depth * cos(a));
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
      const tube = (j, y) => {
        const p = throat(j);
        const target = outlet(y, diffuserRadius(y) + (outer ? 10.5 : 0), (sign * pi * j) / (3 * q));
        if (!outer) {
          const v = transition(y);
          if (j === 0 || j === 3 * q) return [0, y, dischargeEdge(y, j === 0 ? 1 : -1)];
          if (j < 2 * q) p[2] -= nose(y) * Math.min(1, 2 - j / q);
          return [mix(p[0], target[0], v), y, mix(p[2], target[2], v)];
        }
        // Follow the casting intersection on both sides of the split.
        // Stretch the flank between the moving seam and the far wall.
        if (j >= q && j < 2 * q) {
          const edge = atHeight(Math.min(y, split), pi / 2, true);
          p[2] = mix(-shoulder(edge) * cos(edge), -217, j / q - 1);
        }
        const v = blend((y - split) / 76);
        return [mix(p[0], target[0], v), y, mix(p[2], target[2], v)];
      };
      g.part(nozzle, enamel);
      const wall = levels.map((y) => Array.from({ length: 3 * q + 1 }, (_, j) => tube(j, y)));
      // Smooth the transition between sections, preserving the sharp
      // junction of the casing with the outside of the rising nozzle.
      const shading = wall.map((row, i) =>
        row.map((_, j) => {
          if (outer && i < joint && j <= q) return [1, 0, 0];
          const lower = wall[Math.max(outer && j < q ? joint : 0, i - 1)][j];
          const upper = wall[Math.min(levels.length - 1, i + 1)][j];
          const dx = upper[0] - lower[0],
            dy = upper[1] - lower[1],
            dz = upper[2] - lower[2];
          const wx = j === 0 ? sign : j === 3 * q ? -sign : row[j + 1][0] - row[j - 1][0];
          const wz = j === 0 || j === 3 * q ? 0 : row[j + 1][2] - row[j - 1][2];
          const n = [-wz * dy, wz * dx - wx * dz, wx * dy];
          const len = Math.hypot(...n);
          return n.map((d) => d / len);
        }),
      );
      if (cut && sign === 1) riser[Number(outer)] = wall.map((row) => [row[0], row[3 * q]]);
      for (let i = 1; i < levels.length; i++) {
        const v = levels[i];
        for (let j = 0; j < 3 * q; j++) {
          if (outer && j < q && v <= split) continue;
          if (j === 0) g.part(!outer && v <= split ? lip : nozzle, enamel);
          if (j === q) g.part(nozzle, enamel);
          const corners = (grid) => [grid[i - 1][j], grid[i - 1][j + 1], grid[i][j + 1], grid[i][j]];
          g.quad(...corners(wall), ...corners(shading));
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
