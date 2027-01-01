// 固定管板、平盖管箱。构件命名参照 TEMA Table N-2 / Figure N-2。
// https://support.tema.org/images/TEMA_TableN-2AndFigureN-2.pdf
// 轴向为 X，所有尺寸以 mm 计。筒体内径、有效管长、布管和折流板取自热工模型；
// 壁厚、法兰、鞍座、接管及紧固件比例用于剖视教学，不作为机械加工尺寸。
import { boltCircle, layout } from './scenes.js';
export { scenes } from './scenes.js';
const { PI, sin, cos, hypot, sqrt, min, max } = Math;
const turn = 2 * PI;
const steel = '#a6bec9';
const rim = '#c3d3d9';
const face = '#f7ad53';
const dark = '#284052';
const shell = '壳体';
const bundle = '直管束';
const baffle = '弓形折流板';
const plate = '固定管板';
const channel = '管箱与分程隔板';
const bolts = '法兰与紧固件';
const saddle = '鞍式支座';
const cold = '管程接管';
const hot = '壳程接管';
const point = (x, r, a) => [x, r * cos(a), r * sin(a)];
const xAxis = [1, 0, 0];
const negativeX = [-1, 0, 0];

// 厚壁圆筒，沿剖切处封边。上、下接管处按相贯线留孔。
function barrel(g, name, tint, left, right, inner, outer, ports, view) {
  const { start, end, cut } = view;
  for (const radius of [outer, inner]) {
    const sign = radius === outer ? 1 : -1;
    g.part(name, sign > 0 ? tint : '#537080', 0.44);
    const normal = (a) => [0, sign * cos(a), sign * sin(a)];
    function strip(a, b, l0 = left, l1 = left, r0 = right, r1 = right) {
      const na = normal(a),
        nb = normal(b);
      g.quad(point(l0, radius, a), point(r0, radius, a), point(r1, radius, b), point(l1, radius, b), na, na, nb, nb);
    }
    function sector(a, b) {
      const n = Math.ceil((b - a) * 12);
      for (let i = 0; i < n; i++) strip(a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n);
    }
    // 从下接管绕壳背至上接管。以角度切片，偏移量由圆形孔的两交点确定。
    let next = start;
    for (const { x, dir, bore } of ports) {
      const center = dir < 0 ? PI : turn;
      const aperture = (i) => center + Math.asin((bore * sin((i * PI) / 16)) / radius);
      sector(next, aperture(-8));
      for (let i = -8; i < 8; i++) {
        const a = aperture(i),
          b = aperture(i + 1);
        const s = bore * cos((i * PI) / 16),
          t = bore * cos(((i + 1) * PI) / 16);
        strip(a, b, left, left, x - s, x - t);
        strip(a, b, x + s, x + t, right, right);
      }
      next = aperture(8);
    }
    sector(next, end);
  }
  if (cut) {
    g.part(name, face);
    for (const a of [start, end])
      g.quad(point(left, outer, a), point(right, outer, a), point(right, inner, a), point(left, inner, a));
  }
}

// 接管法兰按每个螺栓孔划分扇区。孔壁和两个密封面共用同一轮廓。
function flange(g, name, x, y, dir, bore, neck) {
  const holes = neck < 30 ? 4 : 8;
  const radius = neck * 1.85,
    circle = neck * 1.5,
    depth = neck * 0.35;
  const bottom = y + dir * depth;
  const pos = (r, a) => [x + r * cos(a), y, r * sin(a)];
  const off = ([u, , v]) => [u, bottom, v];
  const surface = [0, dir, 0],
    back = [0, -dir, 0];
  const radial = ([u, , v], ox, oz, sign) => {
    const f = sign / hypot(u - ox, v - oz);
    return [(u - ox) * f, 0, (v - oz) * f];
  };
  for (let i = 0; i < holes; i++) {
    const a = (i * turn) / holes,
      b = ((i + 1) * turn) / holes;
    const [cx, , cz] = pos(circle, (a + b) / 2);
    function hole([u, , v]) {
      const k = (neck * 0.145) / hypot(u - cx, v - cz);
      return [cx + (u - cx) * k, y, cz + (v - cz) * k];
    }
    const steps = 32 / holes;
    const path = [];
    for (let j = 0; j < steps; j++) path.push(pos(bore, a + ((b - a) * j) / steps));
    path.push(pos(bore, b), pos(circle, b));
    for (let j = 0; j < steps; j++) path.push(pos(radius, b - ((b - a) * j) / steps));
    path.push(pos(radius, a), pos(circle, a));
    for (let j = 0; j < path.length; j++) {
      const p = path[j],
        q = path[(j + 1) % path.length],
        s = hole(p),
        t = hole(q);
      g.part(name, rim, 0.57);
      g.quad(p, q, t, s, back, back, back, back);
      g.quad(off(p), off(q), off(t), off(s), surface, surface, surface, surface);
      if (j < steps || (j >= steps + 2 && j < 2 * steps + 2)) {
        const sign = j < steps ? -1 : 1;
        const m = radial(p, x, 0, sign),
          n = radial(q, x, 0, sign);
        g.quad(p, q, off(q), off(p), m, n, n, m);
      }
      g.part(name, dark, 0.25);
      const u = radial(s, cx, cz, -1),
        v = radial(t, cx, cz, -1);
      g.quad(s, t, off(t), off(s), u, v, v, u);
    }
  }
  g.part(name, steel, 0.55);
  g.cylinder([x, bottom, 0], [x, bottom + dir * neck * 0.07, 0], neck * 1.17, 32, bore);
}

function nozzle(g, name, { x, dir, bore }, ri, ro) {
  const neck = bore * 1.14;
  const y = dir * (ro + ri * 0.53);
  const ring = (radius, i, base) => {
    const a = (turn * i) / 32,
      z = radius * sin(a);
    return [x + radius * cos(a), base ? dir * sqrt(base * base - z * z) : y, z];
  };
  // 管根真实相贯。壳内侧孔边与接管内壁沿同一组 32 个顶点连接。
  for (const radius of [neck, bore]) {
    const r = radius === neck ? ro : ri;
    const sign = radius === neck ? 1 : -1;
    g.part(name, sign > 0 ? steel : dark, 0.42);
    for (let i = 0; i < 32; i++) {
      const n = (j) => [sign * cos((turn * j) / 32), 0, sign * sin((turn * j) / 32)];
      g.quad(
        ring(radius, i, r),
        ring(radius, i + 1, r),
        ring(radius, i + 1, 0),
        ring(radius, i, 0),
        n(i),
        n(i + 1),
        n(i + 1),
        n(i),
      );
    }
  }
  // 彩色识别环和焊颈。
  g.part(name, name === hot ? '#eb783a' : '#25b3cf', 0.24);
  g.cylinder([x, dir * (ro + ri * 0.12), 0], [x, dir * (ro + ri * 0.24), 0], neck * 1.045, 32, neck * 0.98);
  g.part(name, steel, 0.58);
  const slope = (i, dy, dr) => {
    const a = (turn * i) / 32,
      length = hypot(dy, dr);
    return [(dy * cos(a)) / length, (-dir * dr) / length, (dy * sin(a)) / length];
  };
  for (let i = 0; i < 32; i++) {
    const base = (j) => [x + neck * cos((turn * j) / 32), y - dir * neck * 0.58, neck * sin((turn * j) / 32)];
    const u = slope(i, 0.58, 0.24),
      v = slope(i + 1, 0.58, 0.24);
    g.quad(base(i), base(i + 1), ring(neck * 1.24, i + 1, 0), ring(neck * 1.24, i, 0), u, v, v, u);
  }
  // 连续角焊缝的两条相贯线。接管根部位于筒体表面，焊趾沿筒壁展开。
  g.part(name, '#74919c', 0.53);
  const toe = neck * 1.17;
  const weld = (i) => {
    const [u, v, w] = ring(neck, i, ro);
    return [u, v + dir * neck * 0.14, w];
  };
  for (let i = 0; i < 32; i++) {
    const u = slope(i, 0.14, -0.17),
      v = slope(i + 1, 0.14, -0.17);
    g.quad(ring(toe, i, ro), ring(toe, i + 1, ro), weld(i + 1), weld(i), u, v, v, u);
  }
  flange(g, name, x, y, dir, bore, neck);
}

// 截面是矩形的环带，剖面用暖色识别。
function ring(g, name, tint, left, right, inner, outer, view) {
  const { start, end, cut } = view;
  const arc = [
    [left, inner],
    [left, outer],
    [right, outer],
    [right, inner],
  ];
  g.part(name, tint, 0.51);
  const steps = name === saddle ? 20 : cut ? 42 : 64;
  g.lathe([...arc, arc[0]], steps, start, end);
  if (cut) {
    if (name !== saddle) g.part(name, face);
    for (const a of [start, end]) g.quad(...arc.map(([x, r]) => point(x, r, a)));
  }
}

// 管板、管箱两道法兰与平盖共用螺孔节圆。平盖封心，管箱留内腔，
// 管板的中心圆盘由着色器按实际布管表开孔。剖切时保留整张管板。
function drilledDisk(g, name, side, { ri, ro, lip }, near, far, view) {
  const { pitch, d, count } = boltCircle(ro, lip);
  const sheet = name === plate;
  const back = side * near,
    front = side * far;
  const inner = name === bolts ? ri : ro + lip * 0.14,
    outer = ro + lip * 0.94;
  const sections = sheet ? 4 : 2;
  const tint = name === channel ? '#92adba' : steel;
  const step = turn / count;
  const first = view.cut ? Math.round(view.start / step) : 0;
  const last = view.cut ? Math.round(view.end / step) : count;
  const faceNormal = [side, 0, 0],
    backNormal = [-side, 0, 0];
  for (let i = first; i < last; i++) {
    const start = view.cut && i === first ? view.start : i * step;
    const stop = view.cut && i + 1 === last ? view.end : (i + 1) * step;
    const span = stop - start;
    const center = (i + 0.5) * step;
    const cy = pitch * cos(center),
      cz = pitch * sin(center);
    const arc = (r, j) => point(front, r, start + (span * j) / sections);
    const border = [];
    for (let j = 0; j < sections; j++) border.push(arc(inner, j));
    for (let j = 0; j < sections; j++) border.push(arc(inner + ((outer - inner) * j) / sections, sections));
    for (let j = 0; j < sections; j++) border.push(arc(outer, sections - j));
    for (let j = 0; j < sections; j++) border.push(arc(outer - ((outer - inner) * j) / sections, 0));
    const hole = (j, x, r) => {
      const a = center + 1.25 * PI - (j * turn) / border.length;
      return [x, cy + r * cos(a), cz + r * sin(a)];
    };
    const other = ([, y, z]) => [back, y, z];
    for (let j = 0; j < border.length; j++) {
      const a = border[j],
        b = border[(j + 1) % border.length];
      const fa = hole(j, front - side * d * (sheet ? 0.23 : 0), 1.14 * d),
        fb = hole(j + 1, front - side * d * (sheet ? 0.23 : 0), 1.14 * d);
      const ca = sheet ? hole(j, front, 1.37 * d) : fa,
        cb = sheet ? hole(j + 1, front, 1.37 * d) : fb;
      if (sheet) g.part(plate, '#849fac', 0.55);
      else g.part(name, tint, 0.51);
      g.quad(a, b, cb, ca, faceNormal, faceNormal, faceNormal, faceNormal);
      g.quad(other(a), other(b), other(fb), other(fa), backNormal, backNormal, backNormal, backNormal);
      if (j < sections && name === bolts) g.quad(a, b, other(b), other(a));
      else if (j < sections) {
        if (sheet) g.part(plate, steel, 0.52);
        g.tri([front, 0, 0], a, b, faceNormal, faceNormal, faceNormal);
        g.tri([back, 0, 0], other(a), other(b), backNormal, backNormal, backNormal);
      }
      if (sheet) {
        g.part(plate, rim, 0.59);
        g.quad(ca, cb, fb, fa);
      }
      g.part(name, dark, sheet ? 0.29 : 0.51);
      g.quad(fa, fb, other(fb), other(fa));
    }
    const edge = 0.06 * lip;
    g.part(name, tint, sheet ? 0.52 : 0.51);
    g.lathe(
      [
        [back, outer],
        [back + side * edge, outer + edge],
        [front - side * edge, outer + edge],
        [front, outer],
      ],
      sections,
      start,
      stop,
    );
  }
  if (view.cut) {
    g.part(name, face);
    const root = name === bolts ? ri : 0;
    for (const a of [view.start, view.end]) {
      const p = (x, r) => point(x, r, a);
      const e = 0.06 * lip;
      g.quad(p(back, root), p(front, root), p(front, outer), p(back, outer));
      g.quad(p(back, outer), p(front, outer), p(front - side * e, outer + e), p(back + side * e, outer + e));
    }
  }
  if (!sheet) return;
  const n = count * sections;
  // 管口以外、紧固圈以内的环形密封面。微小轴向错层避免与管板共面。
  g.part(plate, rim, 0.59);
  const land = ri - 4;
  const top = front + side * 0.8;
  g.lathe(
    [
      [front, land - 1],
      [top, land],
      [top, ri - 1],
    ],
    n,
  );
  g.lathe(
    [
      [top, ri + 0.8],
      [top, inner - 1.5],
      [front, inner],
    ],
    n,
  );
  g.part(plate, dark, 0.29);
  g.lathe(
    [
      [top, ri - 1],
      [top - side * 0.4, ri - 0.5],
      [top - side * 0.4, ri + 0.3],
      [top, ri + 0.8],
    ],
    n,
  );
}

function joint(g, left, right, ro, lip, view) {
  const { pitch, d, count } = boltCircle(ro, lip);
  for (let i = 0; i < count; i++) {
    const angle = ((i + 0.5) * turn) / count;
    if (view.cut && angle > view.end - turn && angle < view.start) continue;
    const [, cy, cz] = point(0, pitch, angle);
    g.part(bolts, dark, 0.43);
    g.cylinder([left - 2.4 * d, cy, cz], [right + 2.4 * d, cy, cz], d, 8);
    for (const side of [-1, 1]) {
      const x = (h) => (side < 0 ? left : right) + side * d * h;
      // 垫圈与六角螺母只绘制外露面，保留棱边与端部倒角。
      g.part(bolts, '#6a818b', 0.58);
      g.lathe(
        [
          [x(0), 1.85 * d],
          [x(0.28), 1.85 * d],
          [x(0.28), 1.38 * d],
        ],
        8,
        0,
        turn,
        cy,
        cz,
      );
      g.part(bolts, '#d7dddf', 0.61);
      const nut = (j, h, k) => {
        const a = angle + (j * turn) / 6;
        return [x(h), cy + k * d * cos(a), cz + k * d * sin(a)];
      };
      for (let j = 0; j < 6; j++) {
        const k = j + 1;
        const a = nut(j, 1.6, 1.64),
          b = nut(k, 1.6, 1.64),
          c = nut(k, 1.83, 1.38),
          e = nut(j, 1.83, 1.38);
        g.quad(nut(j, 0.28, 1.64), nut(k, 0.28, 1.64), b, a);
        g.quad(a, b, c, e);
        g.quad(e, c, nut(k, 1.83, 0.9), nut(j, 1.83, 0.9));
      }
    }
  }
}

// 板上开 25% 弓形缺口，沿 X 轴上下交替，首板下开窗。
function segment(g, x, ri, width, flip, steps) {
  const a = x - width / 2,
    b = a + width;
  const edge = (u, i) => point(u, ri, (flip ? PI : 0) + ((i / steps - 0.5) * turn * 2) / 3);
  for (let i = 0; i <= steps; i++) {
    const j = (i + 1) % (steps + 1);
    const p = edge(a, i),
      q = edge(a, j),
      s = edge(b, j),
      t = edge(b, i);
    g.part(baffle, '#518b9c', 0.4);
    g.tri([a, 0, 0], p, q, negativeX, negativeX, negativeX);
    g.tri([b, 0, 0], s, t, xAxis, xAxis, xAxis);
    g.part(baffle, '#b2d6d9', 0.44);
    g.quad(p, t, s, q);
  }
}

const tubeSides = (n) => (n > 800 ? 6 : n > 360 ? 8 : 12);

// The same transverse pattern drills both tube sheets and all the baffles.
// Cut inside the tube wall, so a plate can neither cap the bore nor leave a daylight gap.
export function borePattern(p, r, focus) {
  return {
    parts: [plate, baffle],
    diameter: p.shell,
    radius: (p.od + r.di) / 4,
    sides: tubeSides(p.tubes),
    // The close-up has its own budget. Keep distant tubes coarse so that
    // inspecting two bores never triggers a full high-poly 5,000-tube bank.
    refine:
      focus &&
      (({ x, y }) => {
        const distance = hypot(x - focus[2], y + focus[1]) / p.pitch;
        return distance < 3.25 ? 48 : distance < 6.5 ? 28 : tubeSides(p.tubes);
      }),
    points: r.points,
  };
}

function internals(g, p, r, half, ri, thick, pattern) {
  const steps = r.baffles > 100 ? 12 : r.baffles > 35 ? 20 : 34;
  const width = min(10, max(4, ri * 0.03));
  for (let i = 1; i <= r.baffles; i++) segment(g, i * r.actualBaffle - half, ri - 2, width, i % 2 === 0, steps);
  // 四根边缘拉杆穿过各板，套管在板面之间定距。密集板组简化为套管外包络。
  for (const a of [-0.21, 0.21, PI - 0.21, PI + 0.21]) {
    const y = (ri - 6) * sin(a),
      z = (ri - 6) * cos(a);
    const stop = r.baffles * r.actualBaffle - half - width / 2 + width;
    g.part(baffle, steel, 0.58);
    if (r.baffles > 40) g.cylinder([-half, y, z], [stop, y, z], 3, 8);
    else {
      let start = -half;
      for (let i = 1; i <= r.baffles; i++) {
        const x = i * r.actualBaffle - half - width / 2;
        g.lathe(
          [
            [start, 3],
            [x, 3],
          ],
          8,
          0,
          turn,
          y,
          z,
        );
        start = x + width;
      }
    }
    g.part(baffle, '#518b9c', 0.4);
    g.cylinder([-half, y, z], [half, y, z], 1.9, 6);
  }
  // 每个管位均保留两端的管口。密集管束降低周向细分，不改变坐标和总管数。
  const end = half + thick + 2;
  for (const tube of r.points) {
    const { x: z, y: down, pass } = tube;
    const y = -down;
    const slices = pattern.refine?.(tube) ?? pattern.sides;
    const close = slices >= 28;
    // 管板端面的小焊脚。只细画能分辨的焊趾，避免跨入相邻管孔或分程带。
    const toe = min(1.2, (p.pitch - p.od) * 0.35);
    if (close || (toe >= 0.005 * ri && p.tubes <= 150)) {
      g.part(plate, rim, 0.59);
      for (const side of [-1, 1]) {
        let width = toe;
        for (let j = side < 0 ? 0 : 1; j < r.partitionY.length; j += 2)
          width = min(width, Math.abs(down - r.partitionY[j]) - p.od / 2 - 4.7);
        if (width <= 0) continue;
        const x = side * (half + thick);
        g.lathe(
          [
            [x, p.od / 2 + width],
            ...(close ? [[x + side * 0.62 * width, p.od / 2 + width * 0.58]] : []),
            [x + side * width, p.od / 2],
          ],
          slices,
          0,
          turn,
          y,
          z,
        );
      }
    }
    // Break both sharp edges of the inspected tube end without altering
    // the long bore diameter or the nominal seating depth.
    const edge = close ? min(0.24, (p.od - r.di) * 0.08) : 0;
    g.part(bundle, pass % 2 ? '#eac17b' : '#cf9957', 0.57);
    g.lathe(
      [
        ...(edge ? [[-end + edge, r.di / 2]] : []),
        [-end, r.di / 2 + edge],
        [-end, p.od / 2 - edge],
        ...(edge ? [[-end + edge, p.od / 2]] : []),
        [end, p.od / 2],
        [end, r.di / 2],
      ],
      slices,
      0,
      turn,
      y,
      z,
    );
    g.part(bundle, '#25364a', 0.14);
    g.lathe(
      [
        [-end + edge, r.di / 2],
        [end, r.di / 2],
      ],
      slices,
      0,
      turn,
      y,
      z,
    );
  }
}

// 底板上的四个地脚通孔。左座定位，右座沿轴向开长圆孔，给受热伸长留出空间。
// https://www.ndt.net/article/mendt2012/papers/NDT-050.pdf
function footPlate(g, x, base, w, t, ro) {
  const top = base + t,
    edge = 0.68 * w,
    depth = 1.07 * ro;
  const split = 0.806 * ro,
    slot = x > 0 ? 0.145 * w : 0;
  const tint = '#385565';
  g.part(saddle, tint, 0.43);
  const v = (p, level) => [p[0], level, p[1]];
  const wall = (p, q) => g.quad(v(p, base), v(q, base), v(q, top), v(p, top));
  for (const side of [-1, 1]) {
    wall([x - edge, side * depth], [x + edge, side * depth]);
    wall([x + side * edge, -depth], [x + side * edge, depth]);
  }
  for (const level of [base, top]) {
    g.quad([x - edge, level, -split], [x + edge, level, -split], [x + edge, level, split], [x - edge, level, split]);
  }
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      const cx = x + dx * 0.38 * w,
        cz = dz * 0.938 * ro;
      const hole = [],
        block = [];
      for (const side of [1, -1]) {
        const end = cx + side * slot;
        const opposite = x + ((dx + side) * edge) / 2;
        const half = (depth - split) / 2;
        // Each half-circle is paired with three sides of its surrounding rectangle.
        for (let j = 0; j <= 8; j++) {
          if (!slot && j === 8) continue;
          const a = PI * (j / 8 - 0.5);
          hole.push([end + side * 0.78 * t * cos(a), cz + side * 0.78 * t * sin(a)]);
          block.push([
            end + (opposite - end) * min(j / 2, 1, (8 - j) / 2),
            cz + side * half * max(-1, min(1, (j - 4) / 2)),
          ]);
        }
      }
      for (let i = 0; i < hole.length; i++) {
        const j = (i + 1) % hole.length;
        g.part(saddle, tint, 0.43);
        for (const level of [base, top])
          g.quad(v(block[i], level), v(block[j], level), v(hole[j], level), v(hole[i], level));
        g.part(saddle, dark, 0.55);
        wall(hole[i], hole[j]);
      }
      g.part(saddle, dark, 0.55);
      g.cylinder([cx, base, cz], [cx, top + 1.56 * t, cz], 0.6 * t, 8);
      g.part(saddle, rim, 0.58);
      g.cylinder([cx, top, cz], [cx, top + 0.24 * t, cz], 1.12 * t, 12);
      g.cylinder([cx, top + 0.24 * t, cz], [cx, top + 1.12 * t, cz], t, 6);
    }
}

// 两片对称弧形垫板，腹板沿壳体轮廓贴合，加劲板与地脚固定于底板。
function support(g, x, ro, half, view) {
  const w = min(0.5 * ro, 0.3 * half),
    t = min(w * 0.12, ro * 0.055);
  const base = -1.96 * ro;
  const contact = ro + 0.04 * ro;
  // 剖开时前侧鞍座垫板、腹板与筒体同角截断，保留完整底板和地脚。
  const seat = { start: view.cut ? view.start : PI - 1.03, end: PI + 1.03, cut: true };
  ring(g, saddle, '#395b6c', x - w * 0.6, x + w * 0.6, ro, contact, seat);
  g.part(saddle, '#457789', 0.39);
  const a = x - t / 2,
    b = x + t / 2;
  const depth = contact * sin(1.03);
  const foot = base + t;
  const arc = (u, i) => point(u, contact, seat.start + ((seat.end - seat.start) * i) / 20);
  for (let i = 0; i < 20; i++) {
    const l = arc(a, i),
      r = arc(a, i + 1),
      s = arc(b, i + 1),
      q = arc(b, i);
    g.quad(l, r, [a, foot, r[2]], [a, foot, l[2]]);
    g.quad(q, s, [b, foot, s[2]], [b, foot, q[2]]);
    g.quad(l, q, s, r);
  }
  for (const angle of [seat.start, seat.end]) {
    const z = contact * sin(angle);
    const h = contact * cos(angle);
    g.quad([a, foot, z], [b, foot, z], [b, h, z], [a, h, z]);
  }
  for (const ratio of view.cut ? [-0.74, 0] : [-0.74, 0, 0.74]) {
    const z = ratio * depth;
    // 腹板两侧的加劲板向上收窄，顶边顺鞍座弧面，底边留出焊脚。
    for (const side of [-1, 1]) {
      const section = (s) => {
        const u = z + (s * t) / 2;
        const h = -sqrt(contact ** 2 - u ** 2);
        const v = (dx, y) => [x + side * dx, y, u];
        return [
          v(t / 2, foot),
          v(w * 0.56, foot),
          v(w * 0.56, foot + 2 * t),
          v(w * 0.37, h - 2 * t),
          v(w * 0.37, h),
          v(t / 2, h),
        ];
      };
      const front = section(1),
        back = section(-1);
      for (const points of [front, back]) for (let i = 1; i < 5; i++) g.tri(points[0], points[i], points[i + 1]);
      for (let i = 1; i < 4; i++) g.quad(front[i], front[i + 1], back[i + 1], back[i]);
      g.part(saddle, '#395b6c', 0.51);
      for (const s of [-1, 1]) {
        const edge = z + (s * t) / 2;
        const seam = (dx, dy) => [x + side * dx, foot + dy, edge + s * (0.32 * t - dy)];
        g.quad(seam(t / 2, 0), seam(w * 0.56, 0), seam(w * 0.56, 0.32 * t), seam(t / 2, 0.32 * t));
      }
      g.part(saddle, '#457789', 0.39);
    }
  }
  footPlate(g, x, base, w, t, ro);
}

// 吊耳孔贯穿耳板。弧形补强垫板贴合筒体，避开两端的接管与法兰。
function liftingLug(g, x, ro, r) {
  const h = ro + 1.55 * r;
  const root = ro + 0.14 * r;
  const a = (0.6 * r) / ro;
  g.part(shell, '#397991', 0.44);
  g.lathe(
    [
      [x - 1.9 * r, ro],
      [x - 1.8 * r, root],
      [x + 1.8 * r, root],
      [x + 1.9 * r, ro],
    ],
    6,
    -a,
    a,
  );
  for (const angle of [-a, a])
    g.quad(
      point(x - 1.9 * r, ro, angle),
      point(x - 1.8 * r, root, angle),
      point(x + 1.8 * r, root, angle),
      point(x + 1.9 * r, ro, angle),
    );
  const edges = (i, side) => {
    const angle = (i * turn) / 24;
    const z = side * r * 0.21;
    const outer =
      i <= 12
        ? [x + r * cos(angle), h + r * sin(angle), z]
        : [x + (1.48 * r * (i - 18)) / 5, sqrt(root ** 2 - z ** 2), z];
    return [outer, [x + 0.45 * r * cos(angle), h + 0.45 * r * sin(angle), z]];
  };
  for (let i = 0; i < 24; i++) {
    const [p, q] = edges(i, 1),
      [s, t] = edges((i + 1) % 24, 1),
      [u, v] = edges(i, -1),
      [w, z] = edges((i + 1) % 24, -1);
    g.part(shell, '#397991', 0.44);
    g.quad(p, s, t, q);
    g.quad(u, w, z, v);
    if (i <= 12 || i === 23) g.quad(p, s, w, u);
    g.part(shell, '#537080', 0.44);
    g.quad(q, t, z, v);
  }
}

const partitionHeight = (ri) => min(8, ri * 0.046);

function head(g, side, shape, r, view, tubeBore) {
  const { half, ri, ro, thick, lip } = shape;
  const front = side < 0;
  const depth = ri * (front ? 1.52 : 1.04);
  const start = half + thick;
  const end = start + depth;
  const x = side * (start + depth * 0.5);
  const flange = thick * 0.82;
  const seal = thick * 0.11;
  const ports = front ? [-1, 1].map((dir) => ({ dir, x, bore: tubeBore })) : [];
  const at = (u, v) => (front ? [-v, -u] : [u, v]);
  const gasket = (u, v) => ring(g, bolts, dark, ...at(u, v), ri, ro + lip * 0.3, view);
  const full = { cut: false, start: 0, end: turn };
  // 管板与壳焊接，管箱、外侧平盖用螺栓和垫片压紧。保留完整管板以展示全部管口。
  drilledDisk(g, plate, side, shape, half, start, full);
  g.part(plate, '#607c88', 0.51);
  g.lathe(
    [
      [side * (half - shape.weld), ro],
      [side * half, ro + shape.weld],
    ],
    64,
  );
  gasket(start + 0.8, start + seal);
  drilledDisk(g, bolts, side, shape, start + seal, start + seal + flange, view);
  joint(g, ...at(half, start + seal + flange), ro, lip, view);
  barrel(g, channel, '#588ca1', ...at(start + seal + flange, end - flange), ri, ro, ports, view);
  for (const port of ports) nozzle(g, cold, port, ri, ro);
  drilledDisk(g, bolts, side, shape, end - flange, end, view);
  gasket(end, end + seal);
  drilledDisk(g, channel, side, shape, end + seal, end + seal + thick, view);
  joint(g, ...at(end - flange, end + seal + thick), ro, lip, view);
  // 前管箱阻断 1/2、3/4 … 程，后管箱阻断 2/3、4/5 … 程。
  // 其余相邻管程通过同一管箱空腔折返，第一程在最上方。
  for (let i = front ? 0 : 1; i < r.partitionY.length; i += 2) {
    const y = -r.partitionY[i];
    const bar = (name, tint, u, v, height) => {
      const radius = name === plate ? ri - 4 : ri;
      const section = (h) => {
        const z = sqrt(radius ** 2 - h ** 2);
        const tip = view.cut && name !== plate ? Math.abs(h) * Math.tan(0.39) : z;
        return [
          [side * u, h, -z],
          [side * v, h, -z],
          [side * v, h, tip],
          [side * u, h, tip],
        ];
      };
      const low = section(y - height / 2),
        high = section(y + height / 2),
        mid = section(y);
      g.part(name, tint, name === plate ? 0.4 : name === bolts ? 0.51 : 0.48);
      g.quad(...low);
      g.quad(...high);
      for (const j of [0, 1, 3, 2]) {
        if (j === 2 && view.cut && name === channel) g.part(channel, face);
        const k = (j + 1) % 4;
        for (const edge of [low, high]) g.quad(edge[j], mid[j], mid[k], edge[k]);
      }
    };
    // 保留完整管板分程带，管箱隔板通过两道横向垫片分别压在带面与平盖上。
    bar(plate, '#527281', start, start + 0.43, 9.4);
    bar(bolts, dark, start + 0.43, start + seal, 9);
    bar(channel, '#4794a0', start + seal, end, partitionHeight(ri));
    bar(bolts, dark, end, end + seal, 9);
  }
}

// Section through both water boxes and each baffle bay. The solid tubes, partitions
// and baffles write the depth buffer first and stay in front of the liquid.
export function liquid(patch, p, r) {
  const { ri, half, thick } = layout(p, r);
  const ymax = (ri - 2) * cos(0.39);
  const z = (y) => Math.abs(y) * Math.tan(0.39);
  const spans = r.baffles + 1;
  const windowY = (ri - 2) / 2;
  for (let i = 0; i < spans; i++) {
    const a = -half + i * r.actualBaffle;
    const dir = i % 2 ? 1 : -1;
    // 在缺口边缘接续前一格的流动相位。末板下开窗时直接转向下出口。
    const lowerExit = i === r.baffles && i % 2;
    const levels = [-ymax, -windowY, 0, windowY, ymax];
    patch('hot', 'shell', false, 4, 1, (u, v) => {
      const y = levels[4 * u];
      const x = a + v * r.actualBaffle;
      const transverse = lowerExit ? (ri - y) * v * 0.36 : windowY + dir * max(-windowY, min(windowY, y));
      return [x, y, z(y), (2 * i * windowY + transverse + 0.36 * x) / 42, x / 38];
    });
  }
  for (const side of [-1, 1]) {
    const front = side === -1;
    const left = half + thick + 2;
    const depth = ri * (front ? 1.52 : 1.04) - 3;
    const bounds = [ymax, ...r.partitionY.filter((_, i) => i % 2 === (front ? 0 : 1)).map((y) => -y), -ymax];
    for (let i = 1; i < bounds.length; i++) {
      const clearance = partitionHeight(ri) / 2;
      const top = Math.min(ymax, bounds[i - 1] - (i === 1 ? 0 : clearance));
      const low = Math.max(-ymax, bounds[i] + (i === bounds.length - 1 ? 0 : clearance));
      if (top <= low) continue;
      const upstream = front && i === 1,
        end = front && i === bounds.length - 1;
      const stops = [top, ...(top > 0 && low < 0 ? [0] : []), low];
      for (let j = 1; j < stops.length; j++)
        patch('cold', 'head', false, 1, 1, (u, v) => {
          const y = stops[j - 1] * (1 - u) + stops[j] * u;
          const x = side * (left + depth * v);
          const turn = (y - (top + low) / 2) * 0.75 * v;
          return [x, y, z(y), (-y + (upstream ? x : end ? -x : turn)) / 49, x / 45];
        });
    }
  }
}

export function build(g, p, r, cut, pattern = borePattern(p, r)) {
  const { ri, ro, half, thick, lip, tubeBore, shellBore, inset, supportX, lugRadius } = layout(p, r);
  const view = cut ? { start: PI - 0.39, end: turn + 0.39, cut } : { start: PI / 2, end: turn + PI / 2, cut };
  const shape = { ri, ro, half, thick, lip, weld: min(0.3 * thick, inset - 1.2 * shellBore) };
  const ports = [
    { x: half - inset, dir: -1, bore: shellBore },
    { x: inset - half, dir: 1, bore: shellBore },
  ];
  barrel(g, shell, '#397991', -half, half, ri, ro, ports, view);
  for (const port of ports) nozzle(g, hot, port, ri, ro);
  if (cut) internals(g, p, r, half, ri, thick, pattern);
  else {
    // Two offset rails keep the plate tangent to the shell.
    const size = min(310, ro * 1.32, half * 0.52),
      x = -half * 0.26;
    const z = ro + 0.068 * size,
      back = sqrt(ro ** 2 - (size * 0.127) ** 2) - 0.01 * size;
    g.part(shell, '#385565', 0.43);
    for (const sign of [-1, 1])
      g.box([x, sign * 0.15 * size, (back + z - 0.03 * size) / 2], [0.86 * size, 0.045 * size, z - back - 0.03 * size]);
    g.nameplate(shell, [x, 0, z], size, [
      'E-101',
      '固定管板换热器',
      ['壳内径', p.shell + ' mm', '管程数', p.passes + ' 程'],
      ['管外径', p.od + ' mm', '壁厚', p.wall + ' mm'],
      ['有效管长', p.length + ' m', '管数', p.tubes + ' 根'],
    ]);
  }
  for (const side of [-1, 1]) {
    head(g, side, shape, r, view, tubeBore);
    support(g, side * supportX, ro, half, view);
    liftingLug(g, side * supportX, ro, lugRadius);
  }
  const parts = {
    [shell]: `热流体走单壳程，筒体内径 ${p.shell} mm。剖开前侧可观察流体穿过管束的空间。`,
    [bundle]: `共 ${p.tubes} 根直管，每程 ${p.tubes / p.passes} 根。管外径 ${p.od} mm，壁厚 ${p.wall} mm，有效长度 ${p.length} m。相邻管程以深浅两色区分。`,
    [baffle]: `${r.baffles} 块弓形板，板间距 ${r.actualBaffle.toFixed(1)} mm。拉杆上的定距套管定位折流板，缺口高度约为壳径的四分之一。沿窗口追踪热流体如何横掠管束。`,
    [plate]: `管板固定 ${p.tubes} 根换热管，隔开管程与壳程。管心距为 ${p.pitch} mm，外圈 ${boltCircle(ro, lip).count} 个孔供法兰螺柱穿过。`,
    [channel]:
      p.passes === 2
        ? '前管箱由水平隔板分为上下两腔。冷流体经上半管束到达右端，在后管箱折返，从下半管束流回左端。'
        : `前后管箱中的分程隔板交错安装，使冷流体走 ${p.passes} 程。第一程从左上方流向右端，最后一程回到左下方。`,
    [hot]: `热流体由左上方橙色管口进入壳体，绕过折流板后从右下方流出。壳程流量 ${r.hotFlow.toFixed(2)} kg/s。`,
    [cold]: `冷流体从左管箱上方的蓝色管口进入，在管内折返后由左下方流出。管程流量 ${r.coldFlow.toFixed(2)} kg/s。`,
    [bolts]: '螺柱穿过法兰孔，两端螺母压紧垫片。环形垫片防外漏，分程隔板两端的横向垫片防止相邻腔室串流。',
    [saddle]: '弧形垫板承托筒体，腹板和加劲板把载荷传到底板。左鞍座定位，右鞍座的长圆孔给筒体受热伸长留出轴向位移。',
  };
  // 选中部件后，围绕相应截面转动。缩短设备时限制放大倍数，避免两端脱离视野。
  const zoom = min(8, max(1.3, half / (2.5 * ri)));
  const front = -half - thick;
  const middle = Math.ceil(r.baffles / 2) * r.actualBaffle - half;
  const views = {
    [shell]: [[0, 0, 0], -0.44, 0.26, 1],
    [bundle]: [[0, 0, 0], -0.35, 0.19, Math.max(1, zoom * 0.66)],
    [baffle]: [[middle, 0, 0], -0.63, 0.08, zoom],
    [plate]: [[front, 0, 0], -0.84, 0.1, zoom],
    [channel]: [[front - 0.76 * ri, 0, 0], -0.31, 0.2, zoom],
    [hot]: [[-half + inset, 1.3 * ri, 0], 0.4, 0.48, min(8, zoom * 1.2)],
    [cold]: [[front - 0.76 * ri, 0, 0], -0.37, 0.45, max(1, zoom * 0.77)],
    [bolts]: [[front - 1.52 * ri, 0, 0], -0.83, 0.18, zoom],
    [saddle]: [[supportX, -1.65 * ro, 0.69 * ro], -0.52, 0.47, min(8, zoom * 1.85)],
  };
  return {
    parts,
    views,
    yaw: -0.44,
    pitch: 0.26,
    internal: [bundle, baffle, channel, plate],
    feet: [-supportX, supportX].map((x) => [x, -1.96 * ro, min(0.5 * ro, 0.3 * half) * 0.68, ro * 1.07]),
    note: '管束采用当前排管坐标，接管、支座和紧固件按比例示意。',
  };
}
