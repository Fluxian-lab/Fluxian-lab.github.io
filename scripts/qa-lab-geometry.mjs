// Geometry is generated with exactly the same physical inputs as the workbook.
import assert from 'node:assert/strict';
import { Solid } from '../public/labs/shared/solid.js';
import { defaults, solve } from '../public/labs/heat-exchanger/model.js';
import { pump } from '../public/labs/unit-operations/model.js';
import * as exchanger from '../public/labs/heat-exchanger/exchanger-geometry.js';
import * as volute from '../public/labs/unit-operations/pump-geometry.js';

function inspect(model, p, r, cut) {
  const solid = new Solid();
  const info = model.build(solid, p, r, cut);
  const batches = [...solid.batches.values()];
  const labels = new Set(batches.map((batch) => batch.name));
  for (const [name, description] of Object.entries(info.parts)) {
    assert.equal(typeof description, 'string');
    assert.doesNotMatch(description, /NaN|Infinity|undefined/);
    assert.ok(info.views[name], name);
    if (cut || !info.internal.includes(name)) assert.ok(labels.has(name), name);
  }
  for (const { name, position, normal } of batches) {
    assert(name in info.parts, name);
    assert.equal(position.length % 9, 0);
    assert.equal(normal.length, position.length);
    assert(position.every(Number.isFinite) && normal.every(Number.isFinite), name);
    for (let i = 0; i < normal.length; i += 3) {
      const length = Math.hypot(normal[i], normal[i + 1], normal[i + 2]);
      assert(Math.abs(1 - length) < 1e-6, name + ' invalid normal');
    }
  }
  return batches;
}

for (const p of [
  defaults,
  { ...defaults, tubes: 136 },
  ...[4, 6, 8].map((passes) => ({ ...defaults, passes, shell: 600 })),
  { ...defaults, mode: 'rating', tubes: 5000, od: 12, wall: 1.5, shell: 1200, pitch: 15, length: 5 },
]) {
  const r = solve(p);
  const bores = exchanger.borePattern(p, r);
  assert.equal(bores.points.length, p.tubes);
  assert(bores.radius > r.di / 2 && bores.radius < p.od / 2);
  assert.equal(bores.diameter, p.shell);
  const batches = inspect(exchanger, p, r, true);
  const tubes = batches.filter((b) => b.name === '直管束');
  const triangles = tubes.reduce((sum, b) => sum + b.position.length / 9, 0);
  // Each tube has one uninterrupted inner and outer wall and two annular ends.
  assert.equal(triangles, 8 * bores.sides * p.tubes);
  const inner = tubes.find((b) => b.metal === 0.14);
  const stride = bores.sides * 18;
  bores.points.forEach(({ x, y }, i) => {
    const v = inner.position;
    assert.equal(v[i * stride + 1], r.di / 2 - y);
    assert.equal(v[i * stride + 2], x);
    assert(v[i * stride] < -500 * p.length && v[i * stride + 3] > 500 * p.length);
  });
  assert(!inspect(exchanger, p, r, false).some((b) => b.name === '直管束'));
}
for (const cut of [true, false]) {
  const batches = inspect(volute, pump.defaults, pump.solve(), cut);
  const moving = new Set(batches.filter(volute.rotates).map((b) => b.name));
  assert.deepEqual(moving, new Set(['泵轴', '后弯叶片', '叶轮轮毂', '机械密封']));
  assert(batches.some((b) => b.name === '机械密封' && !volute.rotates(b)));
}
console.log(
  '3D equipment passed: normals, section visibility, 2–8 passes, up to 5000 through tubes, pump rotor and stationary seal.',
);
