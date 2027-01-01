// Run from the site root: node scripts/qa-lab-pump-scenes.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Solid } from '../public/labs/shared/solid.js';
import { pump } from '../public/labs/unit-operations/model.js';
import { build, liquid, rotates, speedRatio, relativeSpin } from '../public/labs/unit-operations/pump-geometry.js';
import { scenes } from '../public/labs/unit-operations/scenes.js';

const p = pump.defaults,
  r = pump.solve(p),
  { views, flows, dimensions } = scenes(p, r);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const same = (a, b) => Math.hypot(...sub(a, b)) < 1e-8;
const radius = ([, y, z]) => Math.hypot(y, z);
const point = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const inlet = flows.filter((f) => f.points[0][0] === -201);
const wheel = flows.filter((f) => f.rotor);
const scroll = flows.filter((f) => f.points.at(-1)[1] === 296);

test('six teaching modes use valid parts, dimensions, poses and bounded traces', () => {
  assert.equal(views.length, 6);
  const ids = new Set(views.map((v) => v.id));
  assert.equal(ids.size, 6);
  assert.equal(views[0].cut, true);
  assert.equal(views.at(-1).cut, false);
  assert.ok(dimensions.length <= 5);
  assert.ok(flows.length >= 10 && flows.length <= 16);
  for (const view of views) {
    assert.ok(point(view.pose[0]));
    assert.ok(view.pose.slice(1).every(Number.isFinite));
    assert.ok(view.title && view.hint);
    assert.ok(view.labels.length >= 4 && view.labels.length <= 6);
    assert.equal(
      view.flow.includes('water'),
      flows.some((f) => f.views.includes(view.id)),
    );
  }
  for (const { a, b, text, views: visible } of dimensions) {
    assert.ok(point(a) && point(b) && visible.every((id) => ids.has(id)));
    assert.ok(Math.abs(Math.hypot(...sub(a, b)) - Number(text.match(/([\d.]+) mm/)[1])) < 1e-7);
  }
  for (const f of flows) {
    assert.equal(f.kind, 'water');
    assert.ok(f.points.every(point) && f.points.length >= 20);
    assert.ok(f.speed > 0 && f.weight >= 0.6 && f.weight <= 1.4);
    assert.ok(f.views.every((id) => ids.has(id)));
    for (let j = 1; j < f.points.length; j++) {
      const d = sub(f.points[j], f.points[j - 1]);
      const step = Math.hypot(...d);
      assert.ok(step > 0 && step < 8);
      if (j < 2) continue;
      const last = sub(f.points[j - 1], f.points[j - 2]);
      assert.ok(dot(d, last) / (step * Math.hypot(...last)) > 0.94, 'trajectory has a sharp kink');
    }
  }
});

test('axial suction bends into six distinct passages between backward-swept blades', () => {
  assert.equal(inlet.length, 6);
  assert.equal(wheel.length, 6);
  for (const { points } of inlet) {
    assert.equal(points.at(-1)[0], -58);
    assert.ok(wheel.some((f) => same(f.points[0], points.at(-1))));
    points.forEach(([x, y, z], i) => {
      assert.ok(!i || x > points[i - 1][0]);
      assert.ok(Math.hypot(y, z) < 40);
    });
  }
  const channels = new Set();
  for (const { points } of wheel) {
    let last = 0;
    let previous;
    for (const pt of points) {
      const [x, y, z] = pt,
        q = radius(pt);
      assert.ok(q >= last - 1e-8 && q > 25);
      last = q;
      if (q < 47.1 - 1e-8) continue;
      if (previous) assert.ok(previous[1] * z - previous[2] * y < 0, 'relative flow must sweep back from +X rotation');
      previous = pt;
      const t = Math.atan2(y, -z) + 1.58 * Math.log(q / 47);
      const pitch = Math.PI / 3;
      const lane = Math.floor((t + 2 * Math.PI) / pitch) % 6;
      channels.add(lane);
      const fromVane = q * Math.abs(t - pitch * Math.round(t / pitch));
      assert.ok(fromVane > 4.8);
      assert.ok(x > -6 - 19 * ((145 - q) / 98) ** 2 && x < 8);
    }
    assert.ok(Math.abs(last - 147.5) < 1e-8);
  }
  assert.equal(channels.size, 6);
});

test('spirals move with the collector, clear the tongue and exit through the 65 mm bore', () => {
  assert.equal(scroll.length, 4);
  for (const { points } of scroll) {
    assert.ok(wheel.some((f) => same(f.points.at(-1), points[0])));
    const tangent = points.findIndex(([, y, z]) => Math.abs(y) < 1e-8 && z < -165);
    assert.ok(tangent > 0);
    for (let i = 0; i < tangent; i++) {
      const [x, y, z] = points[i];
      const t = (Math.atan2(y, -z) + 2 * Math.PI) % (2 * Math.PI);
      const maxRadius = 153 + (64 * t) / (2 * Math.PI) + 12 * Math.sqrt(1 - (x / 31) ** 2);
      assert.ok(radius(points[i]) < maxRadius - 2 && radius(points[i]) > 145);
      assert.ok(y * points[i + 1][2] - z * points[i + 1][1] > 0);
    }
    for (let i = tangent; i < points.length; i++) {
      const [x, y, z] = points[i];
      assert.ok(Math.hypot(x, z + 197) < 32.5);
      assert.ok(y > points[i - 1][1]);
    }
    const d = sub(points[tangent], points[tangent - 1]);
    assert.ok(d[1] / Math.hypot(...d) > 0.998);
  }
});

test('every outlet tracer has the same section velocity and conserves the inlet volume rate', () => {
  for (const { input } of pump.presets) {
    const { flows } = scenes(input, pump.solve(input));
    const tracerSpeed = ({ points, speed }) => {
      let length = 0;
      for (let j = 1; j < points.length; j++) length += Math.hypot(...sub(points[j], points[j - 1]));
      return length * speed;
    };
    const fluxes = flows
      .filter((f) => !f.rotor)
      .map((f) => {
        const diameter = f.points[0][0] === -201 ? 80 : 65;
        return tracerSpeed(f) * diameter ** 2;
      });
    assert.ok(fluxes.every((f) => Math.abs(f / fluxes[0] - 1) < 1e-10));
  }
});

test('speed and readings follow one pump, including stopped, throttled and combined cases', () => {
  for (const { input } of pump.presets) {
    const solved = pump.solve(input),
      data = scenes(input, solved);
    const labels = data.views[0].labels.map((x) => x.value);
    assert.ok(labels.includes(solved.perPumpFlow.toFixed(2) + ' m³/h'));
    assert.ok(labels.includes(solved.perPumpHead.toFixed(2) + ' m'));
    assert.ok(labels.includes(input.speed + ' r/min'));
    data.flows.forEach((f, i) =>
      assert.equal(Math.sign(f.speed - flows[i].speed), Math.sign(solved.perPumpFlow - r.perPumpFlow)),
    );
  }
  const stopped = scenes({ ...p, speed: 0 }, { ...r, perPumpFlow: 0, perPumpHead: 0 });
  assert.ok(stopped.flows.every((f) => f.speed === 0));
});

// Check actual triangles, not only analytic radii. A segment is tested
// against its local cells; a surface hit on either side counts.
function cells(a, b, c = b) {
  const keys = [];
  const bound = [0, 1, 2].map((i) => [
    Math.floor(Math.min(a[i], b[i], c[i]) / 24),
    Math.floor(Math.max(a[i], b[i], c[i]) / 24),
  ]);
  for (let x = bound[0][0]; x <= bound[0][1]; x++)
    for (let y = bound[1][0]; y <= bound[1][1]; y++)
      for (let z = bound[2][0]; z <= bound[2][1]; z++) keys.push(x * 4096 + y * 64 + z);
  return keys;
}

function hits(from, delta, { a, e1, e2 }) {
  const h = cross(delta, e2),
    det = dot(e1, h);
  if (Math.abs(det) < 1e-10) return false;
  const s = sub(from, a),
    u = dot(s, h) / det;
  if (u < -1e-8 || u > 1 + 1e-8) return false;
  const q = cross(s, e1),
    v = dot(delta, q) / det;
  if (v < -1e-8 || u + v > 1 + 1e-8) return false;
  const t = dot(e2, q) / det;
  return t >= -1e-8 && t <= 1 + 1e-8;
}

function indexMesh(solid) {
  const bins = new Map();
  for (const batch of solid.batches.values()) {
    const { position, name } = batch;
    const rotor = rotates(batch),
      ratio = speedRatio(batch);
    for (let i = 0; i < position.length; i += 9) {
      const a = position.slice(i, i + 3),
        b = position.slice(i + 3, i + 6),
        c = position.slice(i + 6, i + 9);
      const face = { name, rotor, ratio, a, e1: sub(b, a), e2: sub(c, a) };
      for (const key of cells(a, b, c)) {
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(face);
      }
    }
  }
  return (a, b, include) => {
    const d = sub(b, a);
    for (const key of cells(a, b)) {
      for (const face of bins.get(key) ?? []) if (include(face) && hits(a, d, face)) return face.name;
    }
    return null;
  };
}

for (const cut of [true, false]) {
  test('labels touch visible geometry and water stays in the ' + (cut ? 'sectioned' : 'complete') + ' passages', () => {
    const solid = new Solid();
    const info = build(solid, p, r, cut);
    const collide = indexMesh(solid);
    const shots = views
      .filter((v) => v.cut === cut)
      .flatMap((v) => {
        if (!v.detail) return [v];
        const d = v.detail;
        const zoom = (1790 * 2 * Math.tan((13 * Math.PI) / 180)) / d.height;
        for (const line of d.dimensions) {
          const distance = Math.hypot(...sub(line.a, line.b));
          assert.ok(Math.abs(distance - Number(line.text.match(/[\d.]+/)[0])) < 1e-5, line.text);
        }
        return [v, { ...v, ...d, pose: [d.point, d.yaw, d.pitch, zoom], id: v.id + ' close-up' }];
      });
    for (const v of shots) {
      const hidden = new Set(v.hide);
      for (const part of hidden) assert.ok(info.parts[part]);
      if (v.focus) assert.ok(info.parts[v.focus] && !hidden.has(v.focus));
      const anchors = new Set();
      for (const tag of v.labels) {
        assert.ok(tag.title && tag.value && point(tag.point) && !hidden.has(tag.part));
        assert.ok(info.parts[tag.part]);
        assert.ok(!anchors.has(tag.point.join(',')));
        anchors.add(tag.point.join(','));
        const touch = [0, 1, 2].some((axis) => {
          const low = [...tag.point],
            high = [...tag.point];
          low[axis] -= 0.02;
          high[axis] += 0.02;
          return collide(low, high, (f) => f.name === tag.part);
        });
        assert.ok(touch, v.id + ': missing surface under ' + tag.title + ' ' + tag.point.join(','));
        // Initial desktop view, 26° vertical FOV, with a 0.3 mm allowance
        // at the labelled surface to ignore the anchor's own triangle.
        const [target, yaw, pitch, zoom] = v.pose;
        for (const [azimuth, elevation, distance] of [
          [yaw, pitch, 1790],
          [yaw - 0.04, pitch + 0.04, 1790],
          [yaw + 0.04, pitch - 0.04, 2300],
        ]) {
          const axis = [
            Math.sin(azimuth) * Math.cos(elevation),
            Math.sin(elevation),
            Math.cos(azimuth) * Math.cos(elevation),
          ];
          const camera = target.map((x, i) => x + (distance * axis[i]) / zoom);
          const ray = sub(tag.point, camera);
          const depth = -dot(ray, axis);
          const up = cross(axis, [Math.cos(azimuth), 0, -Math.sin(azimuth)]);
          assert.ok(depth > 0 && Math.abs(dot(ray, up)) < depth * Math.tan((13 * Math.PI) / 180));
          const before = tag.point.map((x, i) => x - (0.3 * ray[i]) / depth);
          const blocked = collide(camera, before, (f) => !hidden.has(f.name));
          assert.equal(blocked, null, v.id + ': ' + tag.title + ' obscured by ' + blocked);
        }
      }
    }
    // In the appropriate frame the water path and the rotating blades are
    // stationary relative to one another. Recheck against the opposite
    // frame at additional shaft angles to catch intermediate collisions.
    for (const trace of flows) {
      for (let index = 0; index < 24; index++) {
        const angle = (index * Math.PI) / 12;
        const path = trace.points.map(([x, y, z]) => [
          x,
          y * Math.cos(angle) - z * Math.sin(angle),
          z * Math.cos(angle) + y * Math.sin(angle),
        ]);
        for (let j = 1; j < path.length; j++) {
          const part = collide(path[j - 1], path[j], (f) => angle === 0 || f.rotor !== !!trace.rotor);
          assert.equal(part, null, 'flow hits ' + part + ' at ' + path[j].join(','));
        }
      }
    }
  });
}

test('seal halves touch, the helical spring is continuous, and the balls have a cage and two races', () => {
  const solid = new Solid();
  build(solid, p, r, true);
  const touch = indexMesh(solid);
  const seal = (f) => f.name === '机械密封';
  const roller = (f) => f.name === '滚动轴承';
  // At this radius the carbon and stationary seat meet. Both must have
  // a contact face at x=101, with the stationary face retained in section.
  for (const rotating of [true, false]) {
    assert.ok(touch([100.95, 0, 29], [101.05, 0, 29], (f) => seal(f) && f.rotor === rotating));
  }
  // Sample the wire away from the two seats. The outer generatrix of the
  // five-turn spring follows the sleeve without penetrating it.
  for (let i = 1; i < 80; i++) {
    const t = i / 80,
      angle = t * 10 * Math.PI;
    const probe = (radius) => [50 + 36 * t, radius * Math.sin(angle), -radius * Math.cos(angle)];
    assert.ok(touch(probe(28.95), probe(29.05), (f) => seal(f) && f.rotor));
    assert.equal(touch(probe(22.15), probe(24), seal), null);
  }
  for (const x of [229, 358]) {
    // Retaining windows run between neighbouring balls on their pitch circle.
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const pt = (u, t) => [x + u, 32 * Math.sin(t), -32 * Math.cos(t)];
      assert.ok(touch(pt(-6.1, a), pt(-5.9, a), roller));
      assert.ok(touch(pt(6.1, a), pt(6.4, a), roller));
      const gap = (t) => [x, t * Math.sin(a + Math.PI / 12), -t * Math.cos(a + Math.PI / 12)];
      assert.ok(touch(gap(29), gap(32), roller));
    }
    assert.ok(touch([x, 0, -25], [x, 0, -27], roller));
    assert.ok(touch([x, 0, -38], [x, 0, -39], roller));
  }
});

test('bearing races, cages and rolling elements retain distinct speeds and radial clearance', () => {
  const g = new Solid();
  build(g, p, r, true);
  const touch = indexMesh(g);
  const bearing = (rate) => (f) => f.name === '滚动轴承' && f.ratio === rate;
  const cage = (1 - 12 / 64) / 2;
  const balls = [...g.batches.values()].filter((b) => relativeSpin(b));
  assert.equal(balls.length, 1);
  const spin = relativeSpin(balls[0]) + cage;
  assert.ok(Math.abs(cage * 32 + spin * 6) < 1e-10, 'no slip against the fixed outer race');
  assert.ok(Math.abs(cage * 32 - spin * 6 - 26) < 1e-10, 'no slip against the rotating inner race');
  const race = (f) => f.name === '滚动轴承' && (f.ratio === 0 || f.ratio === 1);
  for (const x of [229, 358]) {
    assert.ok(touch([x, 0, -45], [x, 0, -47], bearing(0)), 'fixed outer race');
    assert.ok(touch([x, 0, -19], [x, 0, -21], bearing(1)), 'inner race on shaft');
    assert.ok(touch([x + 5.8, 0, -32], [x + 6.1, 0, -32], bearing(cage)), 'orbiting ball');
    assert.ok(touch([x + 6.1, 0, -32], [x + 6.5, 0, -32], bearing(cage)), 'cage flange');
    // Pass a 12 mm spherical envelope through the grooved races at both
    // the mesh vertices and the chord midpoints. Probe in each race frame.
    for (let j = 0; j <= 16; j++) {
      const a = (j * Math.PI) / 48;
      for (let u = -5.875; u <= 5.875; u += 0.125) {
        const radial = Math.sqrt(36 - u * u);
        const at = (d) => [x + u, d * Math.sin(a), -d * Math.cos(a)];
        assert.equal(touch(at(32 - radial), at(32 + radial), race), null);
      }
    }
  }
  assert.ok(touch([293, -31, 0], [293, -33, 0], (f) => f.name === '轴承托架' && f.ratio === 0));
});

test('suction wear ring clears the eye and the cutwater opens into a circular expanding nozzle', () => {
  const g = new Solid();
  build(g, p, r, false);
  const touch = indexMesh(g);
  for (let i = 0; i < 72; i++) {
    const t = (i * Math.PI) / 36;
    const at = (d) => [-52, d * Math.sin(t), -d * Math.cos(t)];
    assert.ok(touch(at(46.8), at(47.1), (f) => f.name === '前后盖板'));
    assert.equal(
      touch(at(47.1), at(47.3), () => true),
      null,
    );
    assert.ok(touch(at(47.3), at(47.6), (f) => f.name === '泵盖'));
  }
  for (const [y, radius] of [
    [110, 26],
    [175, 29.25],
    [240, 32.5],
  ]) {
    for (let i = 0; i < 32; i++) {
      const t = (i * Math.PI) / 16;
      const at = (d) => [d * Math.sin(t), y, -197 + d * Math.cos(t)];
      const outlet = (f) => f.name === '排出口';
      assert.equal(touch(at(0), at(radius - 0.1), outlet), null);
      assert.ok(touch(at(radius - 0.1), at(radius + 0.1), outlet));
    }
  }
  // Probe each edge of the actual liquid triangles, including the diagonals
  // of the curved strips next to the leading edges and the tongue.
  const zones = new Set();
  liquid((kind, zone, rotor, n, m, sample) => {
    zones.add(zone);
    assert.equal(kind, 'water');
    assert.equal(rotor, zone === 'wheel');
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const a = sample(i / n, j / m).slice(0, 3);
        assert.ok(point(a));
        for (const [du, dv] of [
          [0, 1],
          [1, 0],
          [1, 1],
        ]) {
          if (i + du > n || j + dv > m) continue;
          const b = sample((i + du) / n, (j + dv) / m).slice(0, 3);
          assert.equal(
            touch(a, b, () => true),
            null,
            zone + ' liquid section intersects the wall between ' + a.join(',') + ' and ' + b.join(','),
          );
        }
      }
  });
  assert.deepEqual(zones, new Set(['intake', 'wheel', 'scroll', 'discharge']));
});

test('both meshes fit the lightweight viewer and have no collapsed triangles', () => {
  for (const cut of [true, false]) {
    const solid = new Solid();
    const info = build(solid, p, r, cut);
    assert.equal(Object.keys(info.parts).length, 13);
    let triangles = 0;
    for (const { position: v, name } of solid.batches.values()) {
      triangles += v.length / 9;
      for (let i = 0; i < v.length; i += 9) {
        const a = v.slice(i, i + 3);
        const area = Math.hypot(...cross(sub(v.slice(i + 3, i + 6), a), sub(v.slice(i + 6, i + 9), a)));
        assert.ok(area > 1e-5 && Number.isFinite(area), name + ' has a collapsed triangle');
      }
    }
    assert.ok(triangles < 70000);
  }
});
