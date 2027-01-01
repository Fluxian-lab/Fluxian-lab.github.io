import { validRecord, type Question, type RecordState, type Outcome, type Task } from './practiceEngine';

export type SessionMode = 'due' | 'exam';
export type Attempt = {
  value: string;
  selected: number[];
  hinted: boolean;
  unsure: boolean;
  checking: boolean;
  checked: number[];
  outcome?: Outcome;
  error?: string;
};
export type Progress = {
  format: 'fx-study-v1';
  course: string;
  exam: string;
  minutes: number;
  last: string;
  records: Record<string, RecordState>;
  attempts: Record<string, Attempt>;
  session?: { mode: SessionMode; ids: string[]; index: number; answers: Attempt[] };
};

export const emptyAttempt = (): Attempt => ({
  value: '',
  selected: [],
  hinted: false,
  unsure: false,
  checking: false,
  checked: [],
});
export const fresh = (course: string): Progress => ({
  format: 'fx-study-v1',
  course,
  exam: '',
  minutes: 10,
  last: '',
  records: {},
  attempts: {},
});
export const errorOptions = ['概念记混', '思路不清', '漏看条件', '计算或拼写'];
export const timeOptions = [5, 10, 20, 30];

function validAttempt(a: Attempt, task: Task) {
  const indexes = (arr: number[], size: number) =>
    Array.isArray(arr) &&
    arr.length <= size &&
    new Set(arr).size === arr.length &&
    arr.every((i) => Number.isInteger(i) && i >= 0 && i < size);
  return (
    a &&
    typeof a.value === 'string' &&
    a.value.length <= 1800 &&
    [a.hinted, a.unsure, a.checking].every((b) => typeof b === 'boolean') &&
    (!a.checking || task.type === 'recall') &&
    indexes(a.selected, task.options?.length ?? 0) &&
    indexes(a.checked, task.points?.length ?? 0) &&
    (a.outcome === undefined || ['correct', 'self', 'miss', 'reveal', 'assisted'].includes(a.outcome)) &&
    (a.error === undefined || errorOptions.includes(a.error))
  );
}

export function decode(raw: string, course: string, questions: Map<string, Question>): Progress {
  const data: Progress = JSON.parse(raw);
  const assert = (ok: unknown) => {
    if (!ok) throw Error('invalid progress');
  };
  assert(data.format === 'fx-study-v1' && data.course === course && timeOptions.includes(data.minutes));
  assert(data.last === '' || questions.has(data.last));
  assert(
    data.exam === '' ||
      (typeof data.exam === 'string' &&
        /^\d{4}-\d\d-\d\d$/.test(data.exam) &&
        Number.isFinite(Date.parse(data.exam)) &&
        new Date(data.exam).toISOString().slice(0, 10) === data.exam),
  );
  for (const collection of [data.records, data.attempts]) {
    assert(typeof collection === 'object' && collection !== null && !Array.isArray(collection));
    assert(Object.keys(collection).every((key) => questions.has(key)));
  }
  for (const [id, a] of Object.entries(data.attempts)) assert(validAttempt(a, questions.get(id)!));
  assert(Object.values(data.records).every(validRecord));
  const s = data.session;
  if (s !== undefined) {
    assert(
      ['due', 'exam'].includes(s.mode) &&
        Array.isArray(s.ids) &&
        Array.isArray(s.answers) &&
        s.ids.length > 0 &&
        s.ids.length === s.answers.length &&
        new Set(s.ids).size === s.ids.length &&
        Number.isInteger(s.index) &&
        s.index >= 0 &&
        s.index <= s.ids.length,
    );
    s.ids.forEach((id, i) => {
      assert(questions.has(id) && validAttempt(s.answers[i]!, questions.get(id)!.variant));
      if (i < s.index) assert(s.answers[i]?.outcome);
    });
  }
  return data;
}
