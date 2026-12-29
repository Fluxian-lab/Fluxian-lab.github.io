// Run with node --experimental-strip-types scripts/qa-practice-engine.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { evaluate, plan, review, validRecord } from '../src/lib/practiceEngine.ts';

const spelling = {
  type: 'input',
  answer: ['read/write head', 'read-write head'],
  mistakes: [{ value: 'read', feedback: '缺少写入功能' }],
};
assert.equal(evaluate(spelling, '  Read/Write   HEAD ').correct, true);
assert.equal(evaluate(spelling, 'read-write head').correct, true);
assert.deepEqual(evaluate(spelling, 'Read'), { correct: false, feedback: '缺少写入功能' });
assert.equal(evaluate(spelling, 'read write').correct, false);
const symbol = { type: 'input', caseSensitive: true, answer: ['TB'] };
assert.equal(evaluate(symbol, 'Tb').correct, false);
assert.equal(evaluate(symbol, 'ＴＢ').correct, true);

const mass = {
  type: 'number',
  answer: 642.86,
  tolerance: 0.01,
  mistakes: [{ value: '630', feedback: '注意湿基分母' }],
};
assert.equal(evaluate(mass, '642.85').correct, true);
assert.equal(evaluate(mass, '6.42857e2').correct, true);
assert.equal(evaluate(mass, '642.8701').correct, false);
assert.equal(evaluate(mass, '630.0').feedback, '注意湿基分母');
assert.equal(evaluate({ type: 'number', answer: -0.5 }, '−.５').correct, true);
for (const bad of ['', ' ', '0kg', '0x0', '1e999', 'Infinity', '0 0', '0%', '０．０．０', 'NaN']) {
  assert.equal(evaluate({ type: 'number', answer: 0 }, bad).correct, false);
}

const options = ['甲', '乙', '丙'];
const multi = { type: 'multi', options, answer: [1, 0] };
assert.equal(evaluate(multi, [0, 1]).correct, true);
assert.equal(evaluate(multi, [1, 1]).correct, false);
assert.deepEqual(multi.answer, [1, 0]);
const order = { type: 'sequence', options, answer: [1, 0, 2] };
assert.equal(evaluate(order, [1, 0, 2]).correct, true);
assert.equal(evaluate(order, [0, 1, 2]).correct, false);
assert.equal(evaluate(order, [1, 0]).correct, false);
const choice = { type: 'choice', options, answer: [2], mistakes: [{ value: '0', feedback: '单位' }] };
assert.equal(evaluate(choice, [2]).correct, true);
assert.equal(evaluate(choice, [0]).feedback, '单位');
assert.equal(evaluate(choice, [2, 1]).correct, false);
assert.equal(evaluate({ type: 'recall', points: ['甲'] }, '甲').correct, false);

const minute = 60_000;
const day = 1440 * minute;
const now = Date.UTC(2026, 11, 1);
const miss = review(undefined, 'miss', now);
assert.equal(miss.due, now + 10 * minute);
assert.equal(miss.lapses, 1);
const preview = review(undefined, 'reveal', now);
assert.equal(preview.lapses, 0);
assert.equal(preview.due, miss.due);
const correction = review(miss, 'correct', miss.due);
assert.equal(correction.streak, 0);
assert.equal(correction.due, miss.due + day);
const first = review(undefined, 'correct', now);
assert.equal(first.streak, 0);
assert.equal(first.due, now + day);
const immediate = review(first, 'correct', now + minute);
assert.equal(immediate.due, first.due);
assert.equal(immediate.streak, 0);
let spaced = first;
for (const interval of [3, 7, 14, 30, 30]) {
  const next = review(spaced, 'correct', spaced.due);
  assert.equal(next.due, spaced.due + interval * day);
  assert.equal(next.streak, spaced.streak + 1);
  assert.equal(next.attempts, spaced.attempts + 1);
  spaced = next;
}
const assisted = review(spaced, 'assisted', spaced.due);
assert.equal(assisted.due, spaced.due + 240 * minute);
assert.equal(assisted.streak, 0);
const self = review(spaced, 'self', spaced.due);
assert.equal(self.streak, 0);
assert.equal(self.due, spaced.due + day);
assert.equal(review(self, 'correct', self.due).streak, 0);
for (const r of [miss, preview, correction, first, immediate, spaced, assisted, self]) {
  assert.ok(validRecord(JSON.parse(JSON.stringify(r))));
}
for (const invalid of [
  null,
  [],
  {},
  { ...first, last: 'pass' },
  { ...first, attempts: -1 },
  { ...miss, lapses: 0 },
  { ...first, due: NaN },
  { ...first, due: now - 1 },
  { ...first, streak: 1 },
  { ...first, score: 100 },
  { ...first, due: Number.MAX_SAFE_INTEGER },
])
  assert.equal(validRecord(invalid), false);

const qs = [
  { id: 'key', priority: 3, minutes: 4 },
  { id: 'weak', priority: 1, minutes: 2 },
  { id: 'recent', priority: 3, minutes: 3 },
  { id: 'other', priority: 2, minutes: 2 },
];
const rs = { weak: miss, recent: review(undefined, 'correct', miss.due) };
const ids = (config) => plan(qs, rs, { now: miss.due, minutes: 16, mode: 'due', ...config }).map((q) => q.id);
assert.deepEqual(ids({ now: miss.due - 1 }), []);
assert.deepEqual(ids({}), ['weak']);
assert.deepEqual(ids({ minutes: 0 }), []);
assert.deepEqual(ids({ mode: 'exam' }), ['weak', 'key', 'other']);
assert.deepEqual(ids({ mode: 'exam', minutes: 4 }), ['weak', 'other']);
assert.deepEqual(ids({ mode: 'exam', minutes: 1 }), ['weak']);
assert.deepEqual(ids({ mode: 'exam', exam: now + day, minutes: 4 }), ['key']);
assert.deepEqual(ids({ mode: 'exam', exam: now - day, minutes: 4 }), ['weak', 'other']);
assert.deepEqual(ids({ now: rs.recent.due }), ['weak', 'recent']);
assert.deepEqual(ids({ mode: 'exam', now: now + day }), ['weak', 'key', 'other', 'recent']);
assert.deepEqual(
  qs.map((q) => q.id),
  ['key', 'weak', 'recent', 'other'],
);
// Check that all published answer aliases work and each authored misconception
// actually reaches its feedback, including closed-book variants.
const courses = new URL('../src/data/practice/', import.meta.url);
for (const file of readdirSync(courses).filter((name) => name.endsWith('.json'))) {
  const { chapters } = JSON.parse(readFileSync(new URL(file, courses), 'utf8'));
  for (const question of chapters.flatMap((chapter) => chapter.questions)) {
    for (const task of [question, question.variant]) {
      if (task.type === 'recall') continue;
      const label = file + ' / ' + question.id + ' / ' + task.prompt;
      const answers =
        task.type === 'input' ? task.answer : [task.type === 'number' ? String(task.answer) : task.answer];
      for (const response of answers) assert.ok(evaluate(task, response).correct, label);
      for (const { value, feedback } of task.mistakes ?? []) {
        const response = task.type === 'input' || task.type === 'number' ? value : value.split(',').map(Number);
        assert.deepEqual(evaluate(task, response), { correct: false, feedback }, label);
      }
    }
  }
}
console.log('Practice engine checks passed');
