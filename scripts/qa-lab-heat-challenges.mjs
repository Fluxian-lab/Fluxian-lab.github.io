// node scripts/qa-lab-heat-challenges.mjs
import assert from 'node:assert/strict';
import { challenges } from '../public/labs/heat-exchanger/challenges.js';
import { defaults, fields, solve } from '../public/labs/heat-exchanger/model.js';
import { scenes } from '../public/labs/heat-exchanger/scenes.js';

const expected = [
  ['baffle', 'shell', 'shellDp', '增大', 'kPa', '4.93', '48.13'],
  ['tubes', 'tubes', 'tubeVelocity', '变慢', 'm/s', '1.86', '1.34'],
  ['coldFouling', 'overview', 'hotOut', '升高', '°C', '52.3', '62.9'],
];
assert.equal(challenges.length, expected.length);
assert.equal(challenges[0].question, '折流板间距减小，壳程压降怎样变化？');
for (const [index, c] of challenges.entries()) {
  const [field, view, metric, answer, unit, start, end] = expected[index];
  const before = structuredClone(c.base);
  assert.deepEqual(Object.keys(c.base).sort(), Object.keys(defaults).sort());
  assert.equal(c.base.mode, 'rating');
  assert.equal(c.field, field);
  assert.equal(c.view, view);
  assert.equal(c.unit, unit);
  assert.ok(c.title.length >= 4 && c.title.length <= 6 && c.question.endsWith('？'));
  assert.ok(c.why && c.instruction && c.metric);
  assert.equal(c.options.length, 3);
  assert.equal(new Set(c.options).size, 3);
  assert.equal(c.options[c.correct], answer);
  const baseline = c.base[field],
    direction = Math.sign(Number(end) - Number(start));
  let previous = null;
  for (let i = 0; i <= 20; i++) {
    const value = baseline + ((c.target - baseline) * i) / 20;
    const steps = (value - fields[field].min) / fields[field].step;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-7);
    const p = { ...c.base, [field]: value };
    assert.equal(p.tubes % p.passes, 0);
    const r = solve(p);
    assert.deepEqual(r.warnings, []);
    assert.equal(c.read(r), r[metric]);
    const reading = c.read(r).toFixed(c.digits);
    if (i === 0) assert.equal(reading, start);
    if (i === 20) assert.equal(reading, end);
    const scene = scenes(p, r).views.find((v) => v.id === view);
    assert.ok(scene && scene.cut && scene.flow.length);
    if (field === 'baffle') {
      const n = Math.ceil(r.baffles / 2);
      const x = n * r.actualBaffle - p.length * 500;
      assert.ok(Math.abs(scene.pose[0][0] - x) < 1e-8);
      assert.ok(
        scene.labels.some(
          (l) => l.part === '弓形折流板' && l.value === '第 ' + n + ' 块' && Math.abs(l.point[0] - x) < 1e-8,
        ),
      );
    }
    if (previous) {
      // The screen value must visibly change, even when baffle spacing is rounded to whole bays.
      assert.equal(Math.sign(Number(reading) - Number(previous.reading)), direction);
      if (field === 'baffle') assert.ok(r.baffles > previous.r.baffles && r.shellVelocity > previous.r.shellVelocity);
      if (field === 'tubes') assert.ok(r.tubeArea > previous.r.tubeArea && r.coldFlow === previous.r.coldFlow);
      if (field === 'coldFouling') assert.ok(r.u < previous.r.u && r.q < previous.r.q);
    }
    previous = { r, reading };
  }
  assert.deepEqual(c.base, before);
}
console.log('Heat teaching: 3 predictions, 63 solved states, visible increments and live scene anchors passed.');
