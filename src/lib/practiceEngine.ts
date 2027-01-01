// Content is shared by the static lecture and the closed-book practice view.
export type Task = {
  type: 'choice' | 'multi' | 'input' | 'number' | 'recall' | 'sequence';
  prompt: string;
  options?: string[];
  answer?: number | number[] | string[];
  caseSensitive?: boolean;
  unit?: string;
  tolerance?: number;
  points?: string[];
  hint: string;
  explanation: string;
  mistakes?: { value: string; feedback: string }[];
};

export type Question = Task & {
  id: string;
  skill: string;
  priority: 1 | 2 | 3;
  minutes: number;
  variant: Task;
};
export type Chapter = {
  id: string;
  title: string;
  page?: number;
  paragraphs: string[];
  formula?: string;
  split?: { title: string; labels: [string, string]; values: [number, number]; unit: string };
  questions: Question[];
};
export type Course = {
  slug: string;
  subject: string;
  title: string;
  description: string;
  materialId?: string;
  chapters: Chapter[];
};

function text(value: string, exact = false): string {
  const normalized = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return exact ? normalized : normalized.toLowerCase();
}

// Units belong beside the field. Reject partial parses, hexadecimal, infinity and empty input.
function decimal(value: string): number {
  const clean = text(value).replace(/^−/, '-');
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/.test(clean) ? Number(clean) : NaN;
}

export function evaluate(task: Task, response: string | number[]): { correct: boolean; feedback?: string } {
  const { answer, type, options = [] } = task;
  const miss = (matches: (_value: string) => boolean) => {
    const detail = task.mistakes?.find(({ value }) => matches(value));
    return detail ? { correct: false, feedback: detail.feedback } : { correct: false };
  };
  if (type === 'input' && typeof response === 'string' && Array.isArray(answer)) {
    const value = text(response, task.caseSensitive);
    if (value && answer.some((alias) => typeof alias === 'string' && text(alias, task.caseSensitive) === value)) {
      return { correct: true };
    }
    return miss((key) => text(key, task.caseSensitive) === value);
  }
  if (type === 'number' && typeof response === 'string' && typeof answer === 'number') {
    const value = decimal(response);
    const tolerance = task.tolerance ?? 0;
    if (!Number.isFinite(value) || !Number.isFinite(answer) || !Number.isFinite(tolerance) || tolerance < 0) {
      return { correct: false };
    }
    // Absorb rounding at an inclusive tolerance boundary, preserving exact equality for tolerance 0.
    const rounding = tolerance ? Number.EPSILON * Math.max(Math.abs(answer), Math.abs(value)) : 0;
    if (Math.abs(value - answer) <= tolerance + rounding) return { correct: true };
    return miss((key) => decimal(key) === value);
  }
  if (
    (type === 'multi' || type === 'choice' || type === 'sequence') &&
    Array.isArray(response) &&
    Array.isArray(answer)
  ) {
    if (
      !response.length ||
      (type === 'choice' && response.length !== 1) ||
      (type === 'sequence' && response.length !== options.length) ||
      new Set(response).size !== response.length ||
      !response.every((i) => Number.isInteger(i) && i >= 0 && i < options.length)
    )
      return { correct: false };
    const key = (indexes: (string | number)[]) =>
      (type === 'multi' ? [...indexes].sort((a, b) => Number(a) - Number(b)) : indexes).join(',');
    const selection = key(response);
    if (selection === key(answer)) return { correct: true };
    return miss((expected) => expected === selection);
  }
  // Recall uses explicit, per-point self-checking in the reader.
  return { correct: false };
}

export type Outcome = 'miss' | 'reveal' | 'assisted' | 'self' | 'correct';
export type RecordState = {
  due: number;
  attempts: number;
  lapses: number;
  streak: number;
  last: Outcome;
  lastAt: number;
};

const minute = 60_000;
const day = 1440 * minute;
export const retry = 10 * minute;
const intervals = [1, 3, 7, 14, 30];

export function validRecord(value: unknown): value is RecordState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as RecordState;
  return (
    Object.keys(r).length === 6 &&
    ['miss', 'reveal', 'assisted', 'self', 'correct'].includes(r.last) &&
    Number.isSafeInteger(r.attempts) &&
    r.attempts > 0 &&
    Number.isSafeInteger(r.lapses) &&
    r.lapses >= 0 &&
    r.lapses <= r.attempts &&
    (r.last === 'miss' ? r.lapses > 0 : r.lapses < r.attempts) &&
    Number.isSafeInteger(r.streak) &&
    r.streak >= 0 &&
    (r.streak === 0 || r.streak < r.attempts - r.lapses) &&
    (r.last === 'correct' || r.streak === 0) &&
    Number.isSafeInteger(r.lastAt) &&
    r.lastAt >= 0 &&
    Number.isSafeInteger(r.due) &&
    r.due >= r.lastAt &&
    r.due <= 8.64e15
  );
}

// A short retry checks the correction. Only a due, unaided success at least a day
// after a correct attempt advances the spacing. A preview never counts as a miss.
export function review(previous: RecordState | undefined, outcome: Outcome, now: number): RecordState {
  const early = previous && now < previous.due;
  const delayed = previous?.last === 'correct' && !early && now - previous.lastAt >= day;
  let streak = 0;
  let delay = retry;
  if (outcome === 'correct') {
    streak = (previous?.streak ?? 0) + Number(delayed);
    delay = delayed || early ? (intervals[streak] ?? 30) * day : day;
  } else if (outcome === 'self') {
    delay = day;
  } else if (outcome === 'assisted') {
    delay = 4 * 60 * minute;
  }
  return {
    due: early && delay !== retry ? Math.min(previous.due, now + delay) : now + delay,
    attempts: (previous?.attempts ?? 0) + 1,
    lapses: (previous?.lapses ?? 0) + Number(outcome === 'miss'),
    streak,
    last: outcome,
    lastAt: now,
  };
}

type PlanConfig = { now: number; minutes: number; exam?: number; mode: 'due' | 'exam' };

// A scheduling heuristic, not a retention probability. Close to the exam, prefer
// high-priority topics and catch items that would come due only after the exam.
export function plan(questions: Question[], records: Record<string, RecordState>, config: PlanConfig): Question[] {
  const { now, exam, minutes, mode } = config;
  if (!Number.isFinite(minutes) || minutes <= 0) return [];
  const remaining = mode === 'exam' && exam && exam > now ? exam - now : Infinity;
  const priorityWeight = remaining <= day ? 7 : remaining <= 3 * day ? 4 : 2;
  const need = { miss: 9, reveal: 7, assisted: 5, self: 2, correct: 0 };
  const ranked: { question: Question; score: number }[] = [];
  for (const question of questions) {
    const state = Object.hasOwn(records, question.id) ? records[question.id] : undefined;
    const due = state && state.due <= now;
    if (!due && (mode === 'due' || (state && now - state.lastAt < retry))) continue;
    let score = question.priority * priorityWeight;
    if (state) {
      score += need[state.last] + Math.min(state.lapses, 3) - Math.min(state.streak, 3);
      if (due) score += 5 + Math.min((now - state.due) / day, 4);
      else if (state.due - now >= remaining) score += 2;
    } else {
      score += 6;
    }
    ranked.push({ question, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  const result: Question[] = [];
  let budget = minutes;
  for (const { question } of ranked) {
    if (question.minutes > budget) continue;
    result.push(question);
    budget -= question.minutes;
  }
  // One useful exercise even when the shortest task exceeds a positive budget.
  if (!result.length && ranked.length) {
    result.push(ranked.reduce((a, b) => (a.question.minutes <= b.question.minutes ? a : b)).question);
  }
  return result;
}
