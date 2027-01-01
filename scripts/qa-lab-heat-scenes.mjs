// node scripts/qa-lab-heat-scenes.mjs
import assert from 'node:assert/strict';
import { Solid } from '../public/labs/shared/solid.js';
import { defaults, presets, solve } from '../public/labs/heat-exchanger/model.js';
import { build, borePattern, liquid } from '../public/labs/heat-exchanger/exchanger-geometry.js';
import { scenes, layout } from '../public/labs/heat-exchanger/scenes.js';

const eps = 1e-7;
const near = (a, b) => assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);
const xyz = (p) => assert.ok(p.length === 3 && p.every(Number.isFinite));

// Ray test on just one part. A matching ring of coloured decals cannot pass this
// test if the sheet or base underneath is still solid.
function intersects(g, part, axis, accept) {
  const triangles = [];
  const u = axis === 0 ? 1 : 0;
  for (const { name, position: v } of g.batches.values()) {
    if (name !== part) continue;
    for (let i = 0; i < v.length; i += 9) {
      if (!accept(v[i + axis], v[i + 3 + axis], v[i + 6 + axis])) continue;
      const x = v[i + u],
        y = v[i + 2],
        a = v[i + 3 + u] - x,
        b = v[i + 5] - y,
        c = v[i + 6 + u] - x,
        d = v[i + 8] - y;
      const det = a * d - b * c;
      if (Math.abs(det) > eps) triangles.push({ x, y, a, b, c, d, det });
    }
  }
  return (p, q) =>
    triangles.some(({ x, y, a, b, c, d, det }) => {
      const s = ((p - x) * d - (q - y) * c) / det;
      const t = ((q - y) * a - (p - x) * b) / det;
      return s >= -eps && t >= -eps && s + t <= 1 + eps;
    });
}

function inspectHardware(g, p, r, data, cut) {
  const { ri, ro, lip, half, supportX, thick } = layout(p, r);
  const count = ro > 450 ? 28 : ro > 250 ? 20 : 16;
  const pitch = ro + 0.56 * lip,
    d = 0.16 * lip;
  const label = data.views.find((v) => v.id === 'plate').labels.find((l) => l.title === '螺柱孔');
  near(Math.hypot(label.point[1], label.point[2]), pitch);
  const w = Math.min(0.5 * ro, 0.3 * half);
  const base = -1.96 * ro;
  const baseFace = intersects(g, '鞍式支座', 1, (...ys) => ys.every((y) => Math.abs(y - base) < eps));
  for (const side of [-1, 1]) {
    const sheet = intersects(g, '固定管板', 0, (x) => x * side > 0);
    assert.equal(sheet(label.point[1], label.point[2]), false);
    const end = half + thick + (side < 0 ? 1.52 : 1.04) * ri;
    const atFace = (part, offset) =>
      intersects(g, part, 0, (...xs) => xs.every((x) => Math.abs(x - side * offset) < eps));
    const faces = [
      atFace('法兰与紧固件', half + 1.11 * thick),
      atFace('法兰与紧固件', end),
      atFace('管箱与分程隔板', end + 0.11 * thick),
    ];
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.5) * Math.PI * 2) / count;
      const at = (k) => sheet((pitch + k * d) * Math.cos(angle), (pitch + k * d) * Math.sin(angle));
      for (const k of [-1, 0, 1]) assert.equal(at(k), false, 'Stud cannot pass through tube sheet');
      for (const k of [-1.6, 1.6]) assert.equal(at(k), true, 'Missing tube sheet land outside stud hole');
      if (cut && angle > 0.39 && angle < Math.PI - 0.39) continue;
      for (const face of faces) {
        const hit = (k) => face((pitch + k * d) * Math.cos(angle), (pitch + k * d) * Math.sin(angle));
        for (const k of [-1, 0, 1]) assert.equal(hit(k), false, 'Blind stud hole in flange or cover');
        for (const k of [-1.6, 1.6]) assert.equal(hit(k), true, 'Missing flange land');
      }
    }
    for (const dx of [-1, 1])
      for (const dz of [-1, 1]) {
        const cx = side * supportX + dx * 0.38 * w,
          cz = dz * 0.938 * ro;
        for (const sign of [-1, 1]) {
          assert.equal(baseFace(cx + sign * 0.13 * w, cz), side < 0, 'Only the right saddle has axial slots');
          assert.equal(baseFace(cx + sign * 0.27 * w, cz), true, 'Open edge on saddle foot');
        }
      }
  }
}

// Measure both open faces of each nozzle from its rendered geometry, independent of layout().
function openings(g, name) {
  const positions = [...g.batches.values()].filter((b) => b.name === name).map((b) => b.position);
  return [1, -1].map((sign) => {
    let height = -Infinity;
    for (const v of positions) for (let i = 1; i < v.length; i += 3) height = Math.max(height, v[i] * sign);
    let lo = Infinity,
      hi = -Infinity;
    for (const v of positions)
      for (let i = 0; i < v.length; i += 3)
        if (Math.abs(v[i + 1] * sign - height) < eps) {
          lo = Math.min(lo, v[i]);
          hi = Math.max(hi, v[i]);
        }
    const x = (hi + lo) / 2;
    let bore = Infinity;
    for (const v of positions)
      for (let i = 0; i < v.length; i += 3)
        if (Math.abs(v[i + 1] * sign - height) < eps) {
          bore = Math.min(bore, Math.hypot(v[i] - x, v[i + 2]));
        }
    return { x, y: sign * height, bore };
  });
}

function inspect(p, r, data) {
  const g = new Solid();
  const { parts } = build(g, p, r, true);
  inspectHardware(g, p, r, data, true);
  const full = new Solid();
  build(full, p, r, false);
  inspectHardware(full, p, r, data, false);
  const bays = [];
  liquid(
    (kind, zone, rotor, rows, cols, sample) => {
      for (let i = 0; i <= rows; i++)
        for (let j = 0; j <= cols; j++) assert.ok(sample(i / rows, j / cols).every(Number.isFinite));
      if (kind === 'hot') bays.push(sample);
    },
    p,
    r,
  );
  assert.equal(bays.length, r.baffles + 1);
  for (let i = 1; i < bays.length; i++) {
    const edge = i % 2 ? 0 : 1;
    const exit = bays[i - 1](edge, 1);
    const entry = bays[i](edge, 0);
    exit.forEach((v, j) => near(v, entry[j]));
    assert.ok(bays[i](edge, 1)[3] > entry[3], 'Liquid should advance across baffle window');
  }
  assert.ok(bays.at(-1)(0, 1)[3] > bays.at(-1)(1, 1)[3], 'Last bay should drain down');
  const triangles = [...g.batches.values()].reduce((n, b) => n + b.position.length / 9, 0);
  assert.ok(triangles < 310000);
  if (p.tubes === 144 && r.baffles === 14) assert.ok(triangles < 55000);
  const ports = { hot: openings(g, '壳程接管'), cold: openings(g, '管程接管') };
  for (const { points, kind, primary } of data.flows) {
    for (const [index, point] of [points[0], points.at(-1)].entries()) {
      const { x, y, bore } = ports[kind][index];
      near(point[0], x);
      near(point[1], y);
      assert.ok(Math.abs(point[2]) < bore);
      if (primary) near(point[2], 0);
    }
  }
  for (const { labels, pose, focus, hide = [], flow = [] } of data.views) {
    assert.ok(labels.length >= 4 && labels.length <= 6);
    xyz(pose[0]);
    assert.ok(pose.slice(1).every(Number.isFinite) && pose[3] >= 1 && pose[3] <= 8);
    if (focus) assert.ok(parts[focus]);
    assert.ok(hide.every((part) => parts[part]));
    assert.ok(flow.every((kind) => ports[kind]));
    for (const pin of labels) {
      assert.ok(parts[pin.part] && !hide.includes(pin.part) && pin.title && pin.value);
      xyz(pin.point);
      assert.ok(pin.point.every((v, i) => v >= g.min[i] - eps && v <= g.max[i] + eps));
    }
  }
  const faces = new Set();
  for (const { name, position } of g.batches.values())
    if (name === '弓形折流板') {
      for (let i = 0; i < position.length; i += 3)
        if (Math.abs(position[i]) < p.length * 500 - eps) faces.add(position[i]);
    }
  assert.equal(faces.size, r.baffles * 2);
  assert.deepEqual(borePattern(p, r).points, r.points);
  return [...faces].sort((a, b) => a - b);
}

function cold(p, r, points, primary) {
  const half = p.length * 500;
  const ri = p.shell / 2;
  let pass = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y, z] = points[i - 1],
      [u, v, w] = points[i];
    if (x * u < 0) {
      assert.ok(pass % 2 === 0 ? x < 0 : x > 0);
      near(y, v);
      near(z, w);
      near(u, -x);
      near(Math.abs(x), half + Math.max(14, 0.115 * ri) + 2);
      pass++;
      const match = r.points.find((t) => t.pass === pass && Math.hypot(t.x - z, t.y + y) < r.di / 2);
      assert.ok(match, `Trace missed pass ${pass}`);
      if (primary) {
        near(z, match.x);
        near(y, -match.y);
      }
    } else {
      assert.ok(Math.min(Math.abs(x), Math.abs(u)) > half);
      // No turn is allowed to cross a partition on its own side.
      for (let j = x < 0 ? 0 : 1; j < r.partitionY.length; j += 2) {
        const d = r.partitionY[j];
        assert.ok((y + d) * (v + d) > 0 && Math.min(Math.abs(y + d), Math.abs(v + d)) > Math.min(4, 0.023 * ri));
      }
    }
    if (i < points.length - 1) assert.ok(Math.hypot(v, w) <= ri + eps);
  }
  assert.equal(pass, p.passes);
}

function hot(p, r, points, faces) {
  const ri = p.shell / 2;
  const rods = [-0.21, 0.21, Math.PI - 0.21, Math.PI + 0.21].map((a) => [
    (ri - 6) * Math.sin(a),
    (ri - 6) * Math.cos(a),
  ]);
  const sections = new Set();
  let face = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, y, z] = points[i - 1],
      [u, v, w] = points[i];
    assert.ok(u >= x - eps && Math.abs(u) < p.length * 500);
    if (i < points.length - 1) assert.ok(Math.hypot(v, w) <= ri + eps);
    while (face < faces.length && faces[face] <= u) {
      assert.ok(faces[face] >= x);
      near(y, v);
      near(z, w);
      const sign = Math.floor(face / 2) % 2 ? 1 : -1;
      assert.ok(y * sign > (ri - 2) / 2, 'Trace crossed a baffle outside its window');
      face++;
    }
    // Check the whole segment, not just its vertices. Repeated bays use the same cross section.
    const key = [y, z, v, w].join('/');
    if (sections.has(key)) continue;
    sections.add(key);
    const dy = v - y,
      dz = w - z;
    function gap2(a, b) {
      const t = Math.max(0, Math.min(1, ((a - y) * dy + (b - z) * dz) / (dy * dy + dz * dz || 1)));
      return (a - y - t * dy) ** 2 + (b - z - t * dz) ** 2;
    }
    for (const t of r.points) {
      if (gap2(-t.y, t.x) < (p.od / 2) ** 2 - eps) assert.fail(`Hot trace hits tube ${t.x},${t.y} on ${key}`);
    }
    for (const [a, b] of rods) assert.ok(gap2(a, b) > 9, 'Hot trace hits tie rod');
  }
  assert.equal(face, 2 * r.baffles);
}

function test(input, measure = true) {
  const p = Object.freeze({ ...defaults, ...input });
  const r = solve(p);
  const data = scenes(p, r);
  const { views, flows, dimensions } = data;
  assert.deepEqual(
    views.map((v) => v.id),
    ['overview', 'tubes', 'shell', 'plate', 'head', 'supports'],
  );
  assert.ok(views[0].cut && !views.at(-1).cut);
  assert.equal(flows.length, 6);
  const width = Math.min(10, Math.max(4, p.shell * 0.015));
  const faces = measure
    ? inspect(p, r, data)
    : Array.from(
        { length: r.baffles * 2 },
        (_, i) => (1 + Math.floor(i / 2)) * r.actualBaffle - p.length * 500 + ((i % 2 ? 1 : -1) * width) / 2,
      );
  for (const kind of ['hot', 'cold']) {
    const paths = flows.filter((f) => f.kind === kind);
    assert.equal(paths.length, 3);
    assert.equal(paths.filter((f) => f.primary).length, 1);
    for (const { points, speed, weight, primary } of paths) {
      assert.ok(points.length > 3 && points.length < 3200);
      assert.ok(Number.isFinite(speed) && speed > 0 && weight >= 0.6 && weight <= 1.4);
      points.forEach(xyz);
      for (let i = 1; i < points.length; i++) assert.notDeepEqual(points[i], points[i - 1]);
      if (kind === 'hot') hot(p, r, points, faces);
      else cold(p, r, points, primary);
    }
  }
  assert.ok(dimensions.length <= 6);
  for (const { a, b, text, views: ids } of dimensions) {
    xyz(a);
    xyz(b);
    assert.ok(ids.every((id) => views.some((v) => v.id === id)));
    assert.ok(Math.abs(Math.hypot(...a.map((n, i) => n - b[i])) - Number(text.match(/[\d.]+/)[0])) <= 0.005 + eps);
  }
  assert.ok(views.every((v) => dimensions.some((d) => d.views.includes(v.id))));
  for (const { detail, hide } of views.filter((v) => v.detail)) {
    xyz(detail.point);
    assert.ok(detail.height > 0 && detail.labels.length >= 2 && !hide.includes(detail.part));
    for (const pin of detail.labels) {
      xyz(pin.point);
      assert.ok(pin.title && pin.value && !hide.includes(pin.part));
    }
    for (const { a, b, text } of detail.dimensions) {
      xyz(a);
      xyz(b);
      assert.ok(
        Math.abs(Math.hypot(...a.map((n, i) => n - b[i])) - Number(text.match(/[\d.]+/)[0])) <= 0.005 + eps,
        text,
      );
    }
    if (!detail.refine) continue;
    const pattern = borePattern(p, r, detail.point);
    const sides = r.points.map(pattern.refine);
    assert.ok(sides.includes(48));
    assert.ok(sides.filter((n) => n > pattern.sides).length <= 180, 'local tessellation must stay bounded');
    if (p.tubes > 800) assert.ok(sides.includes(pattern.sides));
    const pair = detail.dimensions.find((d) => d.text.startsWith('管心距'));
    if (pair)
      for (const [, y, z] of [pair.a, pair.b]) {
        const t = r.points.find((t) => t.x === z && t.y === -y);
        assert.ok(t && pattern.refine(t) === 48, 'close-up refers to an actual high-resolution tube');
      }
    if (measure && (p.tubes === 144 || p.tubes === 5000)) {
      const g = new Solid();
      build(g, p, r, true, pattern);
      const batches = [...g.batches.values()];
      const wall = batches.find((b) => b.name === '直管束' && b.metal === 0.14);
      assert.equal(wall.position.length / 9, 2 * sides.reduce((sum, n) => sum + n, 0), 'one continuous bore per tube');
      const total = batches.reduce((sum, b) => sum + b.position.length / 9, 0);
      assert.ok(total < (p.tubes === 5000 ? 400000 : 155000), 'inspection mesh budget: ' + total);
    }
  }
  return data;
}
for (const { input } of presets) test(input);
for (const passes of [2, 4, 6, 8]) test({ passes, shell: 600, tubes: 144 });
test({ shell: 150, pitch: 60, od: 40, tubes: 2, length: 0.5, baffle: 250 });
test({ shell: 1200, pitch: 15, od: 14, tubes: 5000, length: 15, baffle: 50 });
test({ shell: 1200, pitch: 15, od: 12, tubes: 5000, length: 0.5, baffle: 250 });
const initial = test(defaults, false);
const visible = (view) =>
  initial.flows.filter((f) => view.flow.includes(f.kind) && (!f.views || f.views.includes(view.id)));
assert.deepEqual(
  initial.views.map((v) => visible(v).length),
  [2, 3, 3, 0, 3, 0],
);
assert.ok(visible(initial.views[0]).every((f) => f.primary));
for (const sign of [-1, 1]) {
  const rows = visible(initial.views[1]).map(
    ({ points }) => points.find(([x], i) => i && x * sign > 0 && points[i - 1][0] * sign < 0)[1],
  );
  assert.equal(new Set(rows).size, 3, 'Default tube traces should occupy three distinct rows per pass');
}
const increased = test({ hotFlow: 9, coldFlow: 20 }, false);
for (const [i, path] of initial.flows.entries()) {
  near(path.speed, 1);
  assert.ok(increased.flows[i].speed > path.speed);
}

let count = 0;
for (const shell of [150, 260, 400, 600, 1200])
  for (const [pitch, od] of [
    [15, 12],
    [15, 14.99],
    [25, 19],
    [31.75, 25.4],
    [50, 48],
    [100, 60],
  ]) {
    for (const baffle of [50, 180, 500]) {
      const input = { mode: 'rating', tubes: 2, length: 3, pitch, od, shell, baffle };
      if ((shell - od) / 2 - 10 < Math.max((od + 10) / 2, pitch / 2)) continue;
      const r = solve(input);
      test({ ...input, tubes: r.capacity }, false);
      count++;
    }
  }
console.log(
  `Heat scenes: nozzle faces, real pass bores, turn partitions and all baffle windows verified across 10 meshes and ${count} packed layouts.`,
);
