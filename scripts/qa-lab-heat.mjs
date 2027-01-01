// Run from the project root with node scripts/qa-lab-heat.mjs.
import assert from 'node:assert/strict';
import { defaults, fields, presets, solve } from '../public/labs/heat-exchanger/model.js';

function near(actual, expected, tol = 1e-10) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol * Math.max(Math.abs(expected), 1),
    `Expected ${expected}, got ${actual}`,
  );
}

function finiteResult(r) {
  JSON.stringify(r, (key, value) => {
    if (typeof value === 'number') assert.ok(Number.isFinite(value), key);
    return value;
  });
  assert.ok(r.hotIn > r.hotOut && r.hotOut > r.coldIn);
  assert.ok(r.coldIn < r.coldOut && r.coldOut < r.hotIn);
  assert.ok(r.epsilon > 0 && r.epsilon <= r.epsilonMax + 1e-12);
  assert.ok(r.f > 0 && r.f <= 1);
  assert.ok(r.u > 0 && r.u <= r.uClean && r.requiredArea > 0);
  near(r.q, (r.hotIn - r.hotOut) * r.hotCapacity);
  near(r.q, (r.coldOut - r.coldIn) * r.coldCapacity);
  near(
    r.resistances.reduce((sum, x) => sum + x.value, 0),
    1 / r.u,
  );
  near(
    r.resistances.reduce((sum, x) => sum + x.percent, 0),
    100,
  );
  near(r.q, (r.requiredArea * r.u * r.lmtd * r.f) / 1000);
  near(r.q, r.requiredNtu * r.minCapacity * r.deltaT);
  near(r.balanceError, 0, 1e-8);
  near(r.crossError / r.q, 0, 1e-8);
}

function checkLayout(p, r) {
  assert.equal(r.points.length, p.tubes);
  assert.equal(r.capacity % p.passes, 0);
  assert.equal(r.partitionY.length, p.passes - 1);
  for (let pass = 1; pass <= p.passes; pass++) {
    assert.equal(r.points.filter((point) => point.pass === pass).length, p.tubes / p.passes);
  }
  for (const [index, point] of r.points.entries()) {
    assert.ok(Math.hypot(point.x, point.y) + p.od / 2 + 10 <= p.shell / 2 + 1e-9);
    assert.ok(r.partitionY.every((cut) => Math.abs(cut - point.y) >= p.od / 2 + 5 - 1e-9));
    for (let i = 0; i < index; i++) {
      const earlier = r.points[i];
      assert.ok(Math.hypot(point.x - earlier.x, point.y - earlier.y) >= p.pitch - 1e-9);
    }
  }
}

// External reference: ht.hx.F_LMTD_Fakheri(Thi=130, Tho=110, Tci=15, Tco=85, shells=1).
// https://ht.readthedocs.io/en/stable/ht.hx.html#ht.hx.F_LMTD_Fakheri
const reference = solve({ mode: 'flow', hotIn: 130, hotOut: 110, coldIn: 15, coldOut: 85 });
near(reference.f, 0.9438358829645933, 1e-13);
near(reference.lmtd, 50 / Math.log(95 / 45));
near(reference.cr, 2 / 7);
finiteResult(reference);

// Equal capacity rates: both terminal gaps are 50 K. Neither LMTD nor F may divide by zero.
const equal = { hotIn: 100, hotOut: 50, coldIn: 0, hotFlow: 10, coldFlow: 10, hotCp: 4, coldCp: 4 };
const balanced = solve(equal);
near(balanced.q, 2000);
near(balanced.lmtd, 50);
near(balanced.coldOut, 50);
near(balanced.epsilonMax, 2 / (2 + Math.SQRT2));
near(balanced.f, Math.SQRT2 / Math.log((2 + Math.SQRT2) / (2 - Math.SQRT2)));
near(solve({ ...equal, coldFlow: 10 + 1e-10 }).f, balanced.f);
finiteResult(balanced);
// A temperature cross can be feasible. The exclusion criterion is the one-shell limit.
const crossed = solve({ ...equal, hotOut: 45 });
assert.ok(crossed.hotOut < crossed.coldOut && crossed.f < 0.75);
assert.equal(crossed.suggestedTubes, null);
finiteResult(crossed);

const standard = solve();
assert.deepEqual(
  Object.keys(fields).sort(),
  Object.keys(defaults)
    .filter((k) => k !== 'mode')
    .sort(),
);
near(standard.q, 1005.6);
near(standard.di, 15);
near(standard.area, Math.PI * 0.019 * 144 * 3);
near(standard.tubeArea, 72 * Math.PI * 0.0075 ** 2);
near(standard.shellArea, (0.4 * 0.2 * 6) / 25);
near(standard.de, (4 * ((25 ** 2 * Math.sqrt(3)) / 4 - (Math.PI * 19 ** 2) / 8)) / ((Math.PI * 19) / 2));
near(standard.tubeRe, (4 * 17) / (Math.PI * 0.015 * 72 * 0.00085));
near(standard.shellRe, (8 * standard.de) / (0.0192 * 0.4));
near(standard.hi, 6472.213617193832);
near(standard.ho, 4108.72617594858);
near(standard.tubeDp, 16.1619504201184);
near(standard.shellDp, 8.525467037113724);
near(standard.u, 1114.8307469138879);
near(standard.requiredArea, 22.164934555217);
near(standard.margin, 16.337778649545687);
near(standard.rating.q, 1095.9920823683394);
assert.equal(standard.suggestedTubes, 136);
assert.equal(standard.capacity, 180);
assert.equal(standard.baffles, 14);
assert.equal(standard.tubeMethod, 'Gnielinski');
const adjusted = solve({ baffle: 202 });
near(adjusted.actualBaffle, 200);
near(adjusted.shellDp, standard.shellDp);
assert.ok(solve({ baffle: 100 }).shellDp > standard.shellDp);
assert.ok(solve({ tubes: 100 }).tubeDp > standard.tubeDp);

for (const { input } of presets) {
  const before = structuredClone(input);
  const r = solve(input);
  assert.deepEqual(input, before);
  assert.deepEqual(r.warnings, []);
  finiteResult(r);
  checkLayout(input, r);
  assert.ok(r.curve.some(({ tubes }) => tubes === input.tubes));
  let prevCount = 0;
  for (const row of r.curve) {
    assert.ok(row.tubes > prevCount && row.tubes <= r.capacity && row.tubes % input.passes === 0);
    const trial = solve({ ...input, mode: 'rating', coldFlow: r.coldFlow, tubes: row.tubes });
    for (const key of ['area', 'q', 'hotOut', 'coldOut', 'tubeDp', 'shellDp', 'u']) near(row[key], trial[key]);
    prevCount = row.tubes;
  }
  const rating = solve({ ...input, mode: 'rating', coldFlow: r.coldFlow, hotOut: null, coldOut: null });
  for (const key of ['q', 'hotOut', 'coldOut', 'epsilon', 'ntu']) near(r.rating[key], rating[key]);
  near(rating.margin, 0);
  assert.equal(rating.suggestedTubes, null);
  if (input.mode !== 'rating') {
    const trial = solve({ ...input, tubes: r.suggestedTubes });
    assert.ok(trial.checks.every((x) => x.ok));
    assert.ok(trial.margin >= input.margin);
    assert.ok(solve({ ...input, tubes: r.suggestedTubes - input.passes }).checks.some((x) => !x.ok));
    const reverse = solve({ ...input, mode: 'flow', coldFlow: null, coldOut: r.coldOut });
    near(reverse.coldFlow, r.coldFlow);
    near(reverse.tubeDp, r.tubeDp);
  }
}

const clean = solve({ mode: 'rating', hotFouling: 0, coldFouling: 0 });
const dirty = solve(presets[2].input);
near(clean.u, clean.uClean);
near(1 / standard.u - 1 / clean.u, defaults.hotFouling + (defaults.coldFouling * 19) / 15);
assert.ok(clean.q > standard.rating.q && standard.rating.q > dirty.q);
assert.ok(clean.hotOut < dirty.hotOut && clean.coldOut > dirty.coldOut);
for (const key of ['shellLimit', 'tubeLimit']) {
  const limited = solve({ [key]: 0.1 });
  assert.equal(limited.suggestedTubes, null);
  assert.ok(limited.warnings.some((s) => s.includes('压降')));
}

// Pressure-drop and heat-transfer correlations must approach both transition limits continuously.
const atRe = (re) => solve({ mode: 'rating', coldFlow: (17 * re) / standard.tubeRe });
assert.equal(atRe(1200).tubeMethod, 'Hausen');
assert.equal(atRe(3000).tubeMethod, '过渡插值');
assert.equal(atRe(12000).tubeMethod, 'Gnielinski');
for (const re of [2300, 4000]) {
  const lower = atRe(re - 0.00001);
  const upper = atRe(re + 0.00001);
  near(lower.tubeNu, upper.tubeNu, 1e-7);
  near(lower.tubeDp, upper.tubeDp, 1e-7);
}

const saturated = solve({ mode: 'rating', coldFlow: 0.01, length: 15 });
finiteResult(saturated);
assert.ok(saturated.saturated && saturated.warnings.some((s) => s.includes('极限')));
const small = solve({ shell: 150, od: 40, pitch: 60, tubes: 2 });
assert.equal(small.curve.length, 1);
finiteResult(small);

for (const [input, re] of [
  [{ mode: 'foo' }, /请选择/],
  [{ hotFlow: Infinity }, /热侧流量/],
  [{ coldFlow: '17' }, /冷侧流量/],
  [{ hotK: NaN }, /热侧导热/],
  [{ coldMu: 0 }, /冷侧动力黏度/],
  [{ coldFouling: -0.01 }, /管程污垢/],
  [{ hotIn: 20 }, /热侧入口/],
  [{ hotOut: 85 }, /热侧出口/],
  [{ coldFlow: 2 }, /所需冷侧出口/],
  [{ mode: 'flow', coldOut: 20 }, /冷侧出口/],
  [{ mode: 'flow', coldOut: 20.001 }, /冷侧流量/],
  [{ ...equal, hotOut: 40 }, /单壳程极限/],
  [{ pitch: 19 }, /管心距/],
  [{ od: 12, wall: 6 }, /两倍管壁/],
  [{ passes: 3 }, /偶数|管程/],
  [{ tubes: 145 }, /整数倍/],
  [{ tubes: 182 }, /180 根/],
  [{ baffle: 800, length: 1 }, /折流间隔/],
  [{ shell: 150, od: 60, pitch: 80 }, /管位/],
])
  assert.throws(() => solve(input), re);

// Forward rating → inverse sizing across four pass counts and both Cmin choices.
let count = 0;
for (const passes of [2, 4, 6, 8]) {
  const geometry = { ...defaults, shell: 600, passes, tubes: 144, mode: 'rating' };
  checkLayout(geometry, solve(geometry));
  for (const coldFlow of [1, 4, 8, 12, 30]) {
    for (const hotFlow of [2, 7, 12, 23]) {
      for (const length of [1, 3.5, 6]) {
        const p = { ...geometry, hotFlow, coldFlow, length };
        const rated = solve(p);
        finiteResult(rated);
        if (!rated.saturated) {
          const design = solve({ ...p, mode: 'design', hotOut: rated.hotOut });
          finiteResult(design);
          near(design.requiredArea, rated.area, 1e-7);
          near(design.coldOut, rated.coldOut, 1e-7);
        }
        count++;
      }
    }
  }
}
console.log(
  `Heat exchanger: reference F, balance, geometry, pressure, boundaries and ${count} sizing/rating cases passed.`,
);
