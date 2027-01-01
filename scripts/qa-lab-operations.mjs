// From the site root: node scripts/qa-lab-operations.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { pump, filtration, pipe } from '../public/labs/unit-operations/model.js';

function near(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(Math.abs(expected), 1), `${actual} ≠ ${expected}`);
}

test('all 13 teaching cases solve without input mutation, non-finite numbers or missing samples', () => {
  for (const model of [pump, filtration, pipe]) {
    for (const { input } of model.presets) {
      const before = structuredClone(input);
      const result = model.solve(input);
      assert.deepEqual(before, input);
      assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
      assert.ok(result.curve.length >= 101);
      const key = model === filtration ? 'volume' : 'flow';
      assert.ok(result.curve.some((p) => p[key] === result[key]));
      for (let i = 1; i < result.curve.length; i++) {
        assert.ok(result.curve[i][key] > result.curve[i - 1][key]);
      }
    }
  }
});

test('single-pump reference duty, head balance, shaft energy and shutoff limit', () => {
  const r = pump.solve();
  near(r.flow, 50);
  near(r.head, 27);
  near(r.bepFlow, 40);
  near(r.bepEfficiency, 78);
  near(r.efficiency, 73.125);
  near(r.system, r.head);
  near(r.hydraulic, 3.6701387625);
  near(r.power, r.hydraulic / 0.73125);
  near(r.energy, 8 * r.power);
  near(r.specific * 50 * 8, r.energy);
  near(r.fit.r2Efficiency, 1);
  near(r.fit.r2Head, 1);
  near(r.curve[0].power, (998 * 9.80665 * 42) / (3.6e6 * 0.039));
  near(pump.solve({ hours: 0 }).energy, 0);
});

test('throttling and speed control delivering the same 40 m³/h have different losses', () => {
  const throttled = pump.solve({ valve: 50 });
  const slowed = pump.solve({ speed: 1450 * Math.sqrt(31.2 / 42) });
  near(throttled.flow, 40);
  near(slowed.flow, throttled.flow);
  near(throttled.valveHead, 10.8);
  near(throttled.head - slowed.head, throttled.valveHead);
  assert.ok(slowed.specific < throttled.specific);
});

test('affinity laws hold on a purely resistive system for every connection', () => {
  for (const mode of ['single', 'parallel', 'series']) {
    const ref = pump.solve({ mode, staticHead: 0 });
    for (const ratio of [0.5, 0.8, 1.3]) {
      const r = pump.solve({ mode, staticHead: 0, speed: 1450 * ratio });
      near(r.flow / ref.flow, ratio);
      near(r.head / ref.head, ratio ** 2);
      near(r.power / ref.power, ratio ** 3);
      near(r.efficiency, ref.efficiency);
      near(r.perPumpFlow * (mode === 'parallel' ? 2 : 1), r.flow);
      near(r.perPumpHead * (mode === 'series' ? 2 : 1), r.head);
      near(r.hydraulic * 100, r.efficiency * r.power);
      near(r.head, r.system);
    }
  }
});

test('series and parallel characteristics intersect; the higher-flow arrangement depends on lift', () => {
  const series = (staticHead) => pump.solve({ mode: 'series', staticHead });
  const parallel = (staticHead) => pump.solve({ mode: 'parallel', staticHead });
  near(series(12).flow, Math.sqrt(4000));
  near(series(12).flow, parallel(12).flow);
  assert.ok(series(12).power > parallel(12).power);
  assert.ok(series(3).flow < parallel(3).flow);
  assert.ok(series(30).flow > parallel(30).flow);
});

test('pump fit satisfies least-squares normal equations in head and efficiency, including noisy data', () => {
  const data = '50，26，73\n5 42 16\n20\t40\t58.7\r\n30,37,73.125\n65,17,44';
  const { fit, points, flowMin, flowMax, warnings } = pump.solve({ data, mode: 'parallel' });
  near(flowMin, 10);
  near(flowMax, 130);
  assert.match(warnings.join(''), /关死扬程/);
  for (const n of [0, 1]) {
    let h = 0;
    let eta = 0;
    for (const { flow: q, head, efficiency } of points) {
      h += (head - fit.h0 + fit.k * q ** 2) * q ** (2 * n);
      eta += (efficiency - fit.a * q + fit.b * q ** 2) * q ** (n + 1);
    }
    near(h, 0, 1e-8);
    near(eta, 0, 1e-8);
  }
  assert.ok(fit.r2Head < 1 && fit.r2Efficiency < 1);
});

test('fractional efficiencies receive an explicit unit warning without silent rescaling', () => {
  const data = '0,42,0\n20,39.6,0.585\n40,32.4,0.78\n60,20.4,0.585';
  const r = pump.solve({ data });
  assert.match(r.warnings.join(''), /百分数/);
  near(r.efficiency, 0.73125);
});

test('pump rejects invalid measurements, non-positive delivery and off-curve extrapolation', () => {
  for (const [input, error] of [
    [{ staticHead: 42 }, /关死扬程/],
    [{ speed: 725 }, /静扬程/],
    [{ resistance: 0.0001, staticHead: 0 }, /大流量/],
    [{ data: pump.sample.split('\n').slice(4).join('\n'), valve: 20 }, /小流量/],
    [{ data: '0,42,0\n20,39,60\n20,38,58' }, /重复/],
    [{ data: '0,,0\n20,39,60\n40,32,78' }, /第 1 行/],
    [{ data: '0,42,0\n20,39,60\n40,32,101' }, /效率/],
    [{ data: '0,42,10\n20,39,60\n40,32,78' }, /效率/],
    [{ data: '0,42,0\n20,44,60\n40,45,78' }, /扬程/],
    [{ data: '0,42,0\n20,39,5\n40,34,50' }, /效率曲线/],
    [{ mode: 'hybrid' }, /串联/],
    [{ valve: 0 }, /阀门/],
    [{ speed: NaN }, /转速/],
  ])
    assert.throws(() => pump.solve(input), error);
});

test('filter time, volume and instantaneous Darcy rate agree in display and SI units', () => {
  const ref = filtration.solve({ time: 120 });
  near(ref.volume, 100);
  near(ref.cakeResistance, 2e11);
  near(ref.mediumResistance, 2e10);
  near(ref.rate / 60000, 100000 / (0.001 * 2.2e11));
  near(ref.flux, ref.rate);
  near(ref.slope, 0.01);
  near(ref.intercept, 0.2);
  assert.equal(ref.r2, null);
  const larger = filtration.solve({ area: 2, time: 120 });
  near(larger.volume, 200);
  near(larger.flux, ref.flux);
  near(filtration.solve({ pressure: 200, time: 60 }).volume, 100);
  near(filtration.solve({ viscosity: 2, time: 240 }).volume, 100);
  for (const { time, volume, ratio, rate } of ref.curve) {
    near(time, volume * ratio);
    near(rate, 60 / (0.02 * volume + 0.2));
  }
});

test('filter regression handles the zero origin, estimates both resistances and reports extrapolation', () => {
  const data = '0,0\n' + filtration.sample;
  const fit = filtration.solve({ data, time: 440, alpha: 5, medium: 10 });
  near(fit.r2, 1);
  near(fit.volume, 200);
  near(fit.alpha, 1);
  near(fit.medium, 2);
  assert.equal(fit.points.length, 6);
  assert.deepEqual(fit.warnings, []);
  const scaled = filtration.solve({ data, area: 2 });
  near(scaled.alpha, 4);
  near(scaled.medium, 4);
  assert.match(filtration.solve({ data, time: 900 }).warnings.join(''), /外推/);
  const boundary = filtration.solve({
    data: '3,0.6900000000000001\n6,1.56\n9,2.6100000000000003\n12,3.84',
    time: 0.6900000000000001,
  });
  near(boundary.volume, 3);
  assert.deepEqual(boundary.warnings, []);
});

test('filter zero-time limit is finite and invalid regressions cannot masquerade as measurements', () => {
  const start = filtration.solve({ time: 0 });
  near(start.volume, 0);
  near(start.rate, 300);
  near(start.curve[0].ratio, 0.2);
  for (const [input, error] of [
    [{ data: '0,0\n20,8\n40,24' }, /三组/],
    [{ data: '10,40\n20,70\n30,90' }, /斜率/],
    [{ data: '10,10\n20,60\n30,150' }, /截距/],
    [{ data: '10,40\n20,39\n30,80' }, /累计时间/],
    [{ data: '10,1\n20,2\n30,3' }, /斜率/],
    [{ pressure: 0 }, /压差/],
    [{ medium: 0 }, /介质阻力/],
    [{ viscosity: Infinity }, /黏度/],
  ])
    assert.throws(() => filtration.solve(input), error);
});

test('laminar pipe pressure matches Hagen–Poiseuille independently of roughness', () => {
  const input = { flow: 0.2, local: 0 };
  const r = pipe.solve(input);
  assert.equal(r.regime, '层流');
  near(r.friction * r.reynolds, 64);
  near(r.drop * 1000, (128 * 0.001 * 30 * (0.2 / 3600)) / (Math.PI * 0.05 ** 4));
  near(pipe.solve({ ...input, roughness: 1 }).head, r.head);
  near(pipe.solve({ ...input, flow: 0.1 }).head, r.head / 2);
  near(r.minor, 0);
});

test('turbulent pipe satisfies Colebrook, energy balance and the independent minor-loss term', () => {
  for (const roughness of [0, 0.045, 2.5]) {
    const r = pipe.solve({ roughness });
    assert.equal(r.regime, '湍流');
    const x = 1 / Math.sqrt(r.friction);
    near(x, -2 * Math.log10(roughness / 50 / 3.7 + (2.51 * x) / r.reynolds));
    near(r.minor * 2 * 9.80665, 4 * r.velocity ** 2);
    near(r.head, r.along + r.minor);
    near(r.power, (998 * 9.80665 * r.head * 10) / 3.6e6);
    near(pipe.solve({ roughness, local: 0 }).head, r.along);
  }
  near(pipe.solve().drop, 17.590679381293633);
  assert.throws(() => pipe.solve({ roughness: 2.51 }), /粗糙度/);
  assert.throws(() => pipe.solve({ diameter: 0 }), /管内径/);
  assert.throws(() => pipe.solve({ flow: -1 }), /流量/);
});

test('both regime boundaries are continuous, with explicitly marked interpolated values', () => {
  const { laminarFlow, turbulentFlow } = pipe.solve();
  near(pipe.solve({ flow: laminarFlow }).reynolds, 2000);
  near(pipe.solve({ flow: turbulentFlow }).reynolds, 4000);
  for (const q of [laminarFlow, turbulentFlow]) {
    const left = pipe.solve({ flow: q * (1 - 1e-9) });
    const right = pipe.solve({ flow: q * (1 + 1e-9) });
    near(left.friction, right.friction, 1e-9);
    near(left.head, right.head, 1e-9);
  }
  const middle = pipe.solve({ flow: (laminarFlow + turbulentFlow) / 2 });
  assert.equal(middle.regime, '过渡流');
  assert.match(middle.warnings.join(''), /插值/);
  const curve = middle.curve;
  assert.ok(curve.every((p, i) => !i || p.head >= curve[i - 1].head));
});
