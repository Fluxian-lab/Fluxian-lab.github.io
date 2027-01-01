// Run from the site root with node scripts/qa-lab-operations-challenges.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { challenges } from '../public/labs/unit-operations/challenges.js';
import { pump, pipe, filtration } from '../public/labs/unit-operations/model.js';
import { scenes } from '../public/labs/unit-operations/scenes.js';

const models = { pump, pipe, filtration };
const ids = scenes(pump.defaults, pump.solve()).views.map((v) => v.id);
const near = (a, b) => Math.abs(a - b) < 1e-8;

// Identify the correct choice from the solved endpoints, independently
// of the answer key. Lock the readouts shown in the explanatory copy.
const checks = {
  valve: {
    key: 'flow',
    unit: 'm³/h',
    start: '50.00',
    end: '40.00',
    answer: (a, b) => (b.flow < a.flow && b.head > a.head ? '流量减小，扬程升高' : ''),
    confirm: (a, b) => {
      assert.ok(near(a.head, 27) && near(b.head, 32.4));
      assert.ok(b.kSystem > a.kSystem && near(b.shutoff, a.shutoff));
    },
  },
  speed: {
    key: 'head',
    unit: 'm',
    start: '27.00',
    end: '21.61',
    answer: (a, b) => (b.head < a.head ? '降低' : ''),
    confirm: (a, b) => {
      assert.ok(b.shutoff < a.shutoff && near(a.kSystem, b.kSystem));
      assert.ok(Math.abs(b.flow - pump.solve({ valve: 50 }).flow) < 0.02);
    },
  },
  staticHead: {
    key: 'head',
    unit: 'm',
    start: '27.00',
    end: '32.00',
    answer: (a, b) => '增加 ' + (b.head - a.head).toFixed(0) + ' m',
    confirm: (a, b) => {
      assert.ok(near(a.kSystem * a.flow ** 2, 15));
      assert.ok(near(b.kSystem * b.flow ** 2, 10));
      assert.ok(near(a.shutoff, b.shutoff));
    },
  },
  flow: {
    key: 'reynolds',
    unit: '',
    start: '1412',
    end: '5648',
    answer: (_, b) => b.regime,
    confirm: (a, b, steps) => {
      assert.deepEqual([...new Set(steps.map((r) => r.regime))], ['层流', '过渡流', '湍流']);
      assert.ok(near(b.reynolds / a.reynolds, 4));
    },
  },
  diameter: {
    key: 'drop',
    unit: 'kPa',
    start: '17.591',
    end: '0.697',
    answer: (a, b) => Math.round((100 * b.drop) / a.drop) + '%',
    confirm: (a, b) => {
      assert.ok(near(a.velocity / b.velocity, 4));
      assert.ok(near(a.minor / b.minor, 16));
    },
  },
  area: {
    key: 'volume',
    unit: 'L',
    start: '235.15',
    end: '470.31',
    answer: (a, b) => b.volume / a.volume + ' 倍',
    confirm: (a, b) => {
      assert.ok(near(a.flux, b.flux));
      assert.ok(near(a.cakeResistance, b.cakeResistance));
    },
  },
  time: {
    key: 'rate',
    unit: 'L/min',
    start: '12.24',
    end: '8.66',
    answer: (a, b) => (b.rate < a.rate ? '降低' : ''),
    confirm: (a, b) => assert.ok(b.volume > a.volume && b.cakeResistance > a.cakeResistance),
  },
};

test('all seven distinct comparisons are assigned to the correct experiments', () => {
  assert.deepEqual(Object.keys(challenges).sort(), Object.keys(models).sort());
  assert.deepEqual(
    challenges.pump.map((c) => c.field),
    ['valve', 'speed', 'staticHead'],
  );
  assert.deepEqual(
    challenges.pipe.map((c) => c.field),
    ['flow', 'diameter'],
  );
  assert.deepEqual(
    challenges.filtration.map((c) => c.field),
    ['area', 'time'],
  );
});

for (const [group, items] of Object.entries(challenges))
  for (const item of items) {
    test(group + ' · ' + item.title + ' · 20 slider steps', () => {
      const { base, field, target, options, correct, digits, read, view } = item;
      const model = models[group],
        check = checks[field];
      const original = structuredClone(base);
      assert.ok(item.title.length >= 4 && item.title.length <= 6);
      assert.ok(item.question.endsWith('？') && item.instruction && item.metric && item.why);
      assert.ok(group === 'pump' ? ids.includes(view) : view === 'overview');
      assert.equal(options.length, 3);
      assert.equal(new Set(options).size, 3);
      assert.ok(Number.isInteger(correct) && correct >= 0 && correct < 3);
      assert.equal(item.unit, check.unit);
      assert.deepEqual(Object.keys(base).sort(), Object.keys(model.defaults).sort());
      assert.notEqual(target, base[field]);
      const steps = Array.from({ length: 21 }, (_, i) => {
        const value = i === 20 ? target : base[field] + ((target - base[field]) * i) / 20;
        const input = { ...base, [field]: value };
        assert.deepEqual(
          Object.keys(base).filter((k) => input[k] !== base[k]),
          i ? [field] : [],
        );
        const result = model.solve(input);
        assert.ok(Number.isFinite(read(result)));
        assert.equal(read(result), result[check.key]);
        if (group === 'pump') assert.ok(near(result.head, result.system));
        return result;
      });
      const from = steps[0],
        to = steps.at(-1);
      assert.equal(read(from).toFixed(digits), check.start);
      assert.equal(read(to).toFixed(digits), check.end);
      const direction = Math.sign(read(to) - read(from));
      for (let i = 1; i < steps.length; i++) assert.equal(Math.sign(read(steps[i]) - read(steps[i - 1])), direction);
      assert.equal(options[correct], check.answer(from, to));
      check.confirm(from, to, steps);
      assert.deepEqual(base, original);
    });
  }
