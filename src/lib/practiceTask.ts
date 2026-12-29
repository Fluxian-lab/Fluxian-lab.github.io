import { evaluate, type Task, type Outcome } from './practiceEngine';
import { errorOptions, type Attempt } from './practiceState';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function button(label: string, action: () => void, cls = '') {
  const b = el('button', label, cls);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

export const labels: Record<Outcome, string> = {
  correct: '独立答对',
  miss: '需要再练',
  reveal: '已看答案',
  self: '自评齐全',
  assisted: '有帮助或把握不足',
};
const types = { input: '填空', number: '计算', choice: '单选', multi: '多选', sequence: '排序', recall: '简答' };
function answerText(task: Task) {
  const { answer, unit, options } = task;
  if (typeof answer === 'number') return Number(answer.toPrecision(6)) + ' ' + (unit ?? '');
  if (task.type === 'input') return String(answer?.[0]);
  return (answer ?? []).map((i) => options?.[Number(i)]).join(task.type === 'sequence' ? ' → ' : '、');
}
function checkbox(text: string, checked: boolean, onChange: (_value: boolean) => void) {
  const label = el('label', '', 'fx-choice');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = checked;
  box.onchange = () => onChange(box.checked);
  label.append(box, el('span', text));
  return label;
}
function toggle(values: number[], index: number) {
  if (values.includes(index)) values.splice(values.indexOf(index), 1);
  else values.push(index);
}
type Events = {
  save: () => void;
  finish: (_outcome: Outcome) => void;
  action: () => void;
  actionName: string;
  fold?: () => void;
  notesHidden?: () => boolean;
  revisit?: () => void;
  nextTime: () => string;
  correction?: () => boolean;
};

export function drawTask(root: HTMLElement, task: Task, a: Attempt, events: Events) {
  const { save, finish, action, actionName, fold, revisit } = events;
  const options = task.options ?? [];
  const head = el('div', '', 'fx-row fx-small fx-type');
  head.append(el('span', types[task.type] + (task.caseSensitive ? ' · 区分大小写' : '')));
  if (fold) {
    const name = () => (events.notesHidden?.() ? '展开讲义' : '收起讲义');
    const control = button(name(), () => {
      fold();
      control.textContent = name();
    });
    head.append(control);
  }
  const prompt = el('p', task.prompt, 'fx-prompt');
  root.replaceChildren(head, prompt);
  const moveFocus = (node: HTMLElement) => {
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  };
  const row = el('div', '', 'fx-row fx-actions');
  const reply = () =>
    task.type === 'number' || task.type === 'input' || task.type === 'recall'
      ? a.value.trim()
      : a.selected.map((i) => options[i]).join(task.type === 'sequence' ? ' → ' : '、');
  const redraw = () => drawTask(root, task, a, events);
  const complete = (outcome: Outcome) => {
    if (a.outcome) return;
    if (outcome === 'correct' && events.correction?.()) outcome = 'assisted';
    a.outcome = outcome;
    finish(outcome);
    redraw();
    moveFocus(root.querySelector<HTMLElement>('[data-outcome]')!);
  };

  if (a.outcome) {
    const result = el('div', '', 'fx-result');
    result.dataset.outcome = a.outcome;
    const title = el(
      'strong',
      a.outcome !== 'assisted'
        ? labels[a.outcome]
        : a.hinted
          ? '提示后答对'
          : a.unsure
            ? '答对了，还没把握'
            : '订正答对，稍后复测',
    );
    result.append(title);
    const submitted = reply();
    if (submitted) result.append(el('p', '你的作答　' + submitted, 'fx-small fx-reply'));
    if (a.outcome === 'miss') {
      const detail = evaluate(task, task.type === 'input' || task.type === 'number' ? a.value : a.selected).feedback;
      if (detail) result.append(el('p', detail, 'fx-feedback'));
    }
    if (task.points) {
      const points = el('ul');
      task.points.forEach((point, i) =>
        points.append(el('li', (a.checking && !a.checked.includes(i) ? '遗漏　' : '') + point)),
      );
      result.append(points);
    } else if (a.outcome !== 'correct') {
      result.append(el('p', '参考答案　' + answerText(task)));
    }
    result.append(el('p', task.explanation));
    if (a.outcome === 'miss') {
      const label = el('label', '错因　', 'fx-small');
      const picker = el('select');
      picker.append(new Option('选填', ''), ...errorOptions.map((text) => new Option(text, text)));
      picker.value = a.error ?? '';
      picker.onchange = () => {
        a.error = picker.value || undefined;
        save();
      };
      label.append(picker);
      result.append(label);
    }
    const scheduled = el('p', events.nextTime(), 'fx-small');
    scheduled.dataset.scheduled = '';
    result.append(scheduled);
    row.append(button(actionName, action, 'fx-primary'));
    if (revisit && (a.outcome === 'miss' || a.outcome === 'reveal')) row.append(button('回看本节', revisit));
    root.append(result, row);
    return;
  }
  if (a.checking) {
    const key = el('div', '', 'fx-rubric');
    if (a.value) key.append(el('p', a.value, 'fx-reply'));
    key.append(el('strong', '勾出你已经答到的要点'));
    task.points?.forEach((p, i) =>
      key.append(
        checkbox(p, a.checked.includes(i), () => {
          toggle(a.checked, i);
          save();
        }),
      ),
    );
    row.append(
      button(
        '完成自评',
        () => complete(a.checked.length !== task.points?.length ? 'miss' : a.hinted || a.unsure ? 'assisted' : 'self'),
        'fx-primary',
      ),
    );
    root.append(key, row);
    return;
  }
  const check = () => {
    a.checking = true;
    save();
    redraw();
    moveFocus(root.querySelector<HTMLElement>('.fx-rubric')!);
  };
  const warn = el('p', '', 'fx-small fx-warning');
  warn.setAttribute('role', 'alert');
  const submit = () => {
    if (!reply() || (task.type === 'sequence' && a.selected.length !== options.length)) {
      warn.textContent = task.type === 'sequence' ? '请排完全部步骤。' : '还没作答。也可以先看提示。';
      return;
    }
    if (task.type === 'recall') {
      check();
      return;
    }
    if (
      task.type === 'number' &&
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(a.value.normalize('NFKC').trim().replace(/^−/, '-'))
    ) {
      warn.textContent = '只填数值，单位不用重复写。';
      return;
    }
    const { correct } = evaluate(task, options.length ? a.selected : a.value);
    complete(!correct ? 'miss' : a.hinted || a.unsure ? 'assisted' : 'correct');
  };
  if (task.type === 'sequence') {
    const order = el('div', '', 'fx-order');
    const update = () => {
      const picked = a.selected.map((i) => options[i]).join(' → ');
      order.textContent = picked || '依次点选步骤，再点一次可撤回。';
    };
    update();
    root.append(order);
    const steps = el('div', '', 'fx-steps');
    const buttons = options.map((opt, i) =>
      button(
        opt,
        () => {
          toggle(a.selected, i);
          save();
          update();
          labelSteps();
        },
        'fx-step',
      ),
    );
    const labelSteps = () =>
      buttons.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(a.selected.includes(i)));
        b.textContent = (a.selected.includes(i) ? a.selected.indexOf(i) + 1 + '　' : '') + options[i];
      });
    labelSteps();
    steps.append(...buttons);
    root.append(steps);
  } else if (options.length) {
    const choices = el('div', '', 'fx-options');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', task.prompt);
    options.forEach((opt, i) => {
      const label = el('label', '', 'fx-choice');
      const box = el('input');
      box.type = task.type === 'choice' ? 'radio' : 'checkbox';
      box.name = 'answer-' + (root.dataset.q ?? 'variant');
      box.checked = a.selected.includes(i);
      box.onchange = () => {
        if (task.type === 'choice') a.selected = [i];
        else toggle(a.selected, i);
        save();
      };
      label.append(box, el('span', opt));
      choices.append(label);
    });
    root.append(choices);
  } else {
    const field = el('div', '', 'fx-row fx-entry');
    const input = task.type === 'recall' ? el('textarea') : el('input');
    if (input instanceof HTMLInputElement) {
      input.type = 'text';
      if (task.type === 'number') input.inputMode = 'decimal';
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          submit();
        }
      });
    } else input.rows = 3;
    input.maxLength = 1800;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('aria-label', task.prompt);
    input.value = a.value;
    input.oninput = () => {
      a.value = input.value;
      warn.textContent = '';
      save();
    };
    field.append(input);
    if (task.unit) field.append(el('span', task.unit, 'fx-unit'));
    root.append(field);
  }
  const hint = el('p', task.hint, 'fx-hint');
  hint.hidden = !a.hinted;
  const hintButton = button('提示', () => {
    a.hinted = true;
    save();
    hint.hidden = false;
    hintButton.hidden = true;
    moveFocus(hint);
  });
  hintButton.hidden = a.hinted;
  row.append(button(task.type === 'recall' ? '对照要点' : '核对', submit, 'fx-primary'));
  if (task.type === 'recall') row.append(button('已在纸上作答', check));
  row.append(
    hintButton,
    button('看答案', () => complete('reveal')),
  );
  if (task.type !== 'recall') {
    const unsure = checkbox('没把握', a.unsure, (v) => {
      a.unsure = v;
      save();
    });
    unsure.classList.add('fx-unsure');
    row.append(unsure);
  }
  root.append(warn, hint, row);
}
