import { el, box, action } from './views.js';
import { readout } from './readout.js';

// Every question runs on its own baseline. A wrong prediction never locks the student out.
export function practice(parent, key, config, preview, close, progress, returnToModel) {
  const tasks = config.lesson.challenges;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0,
    animation = 0;
  function stop() {
    cancelAnimationFrame(animation);
    animation = 0;
  }
  function start(which) {
    stop();
    index = which;
    const item = tasks[index],
      f = config.fields[item.field];
    const heading = box(
      'eq-question-head',
      el('span', {}, '预测实验 ' + (index + 1) + ' / ' + tasks.length),
      action('退出练习', close),
      action('↑ 模型', returnToModel, { class: 'eq-to-model' }),
    );
    const options = box('eq-choices');
    const stage = box('eq-test');
    const answer = el('div', { class: 'eq-answer', role: 'status' });
    const next = action(
      '下一题',
      () => {
        if (progress.size === tasks.length) close();
        else start(tasks.findIndex((_, i) => !progress.has(i)));
      },
      { class: 'eq-cta' },
    );
    const finish = box(
      'eq-finish',
      action('重新预测', () => start(index)),
      next,
    );
    finish.hidden = true;
    const tabs = el(
      'nav',
      { 'aria-label': '选择预测实验', class: 'eq-subtasks' },
      tasks.map((task, i) =>
        action((progress.has(i) ? '✓ ' : '') + task.title, () => start(i), { 'aria-pressed': String(i === index) }),
      ),
    );
    const question = el('h3', {}, item.question);
    parent.replaceChildren(heading, tabs, question, options, stage, answer, finish);
    const before = config.model.solve(item.base);
    preview(item.base, before, item.view);
    const from = item.base[item.field],
      to = item.target;
    const reversed = from > to;
    const unit = f.unit ? ' ' + f.unit : '';
    const value = (v) => Number(v.toPrecision(9)).toString() + unit;
    function pick(choice) {
      const correct = choice === item.correct;
      const output = el('strong', {}, value(from));
      const slide = el('input', {
        type: 'range',
        id: 'eq-trial',
        min: 0,
        max: 20,
        step: 1,
        'aria-label': f.label + '实验调节',
      });
      slide.value = reversed ? '20' : '0';
      const delta = box('eq-delta');
      const mini = box('eq-mini');
      const end = action('演示到目标值', animate);
      const instruction = el('p', {}, item.instruction);
      const retry = action('改选', () => start(index));
      tabs.hidden = question.hidden = true;
      options.replaceChildren(box('eq-predicted', el('span', {}, '你的预测　' + item.options[choice]), retry));
      stage.replaceChildren(
        instruction,
        box('eq-label', el('label', { for: slide.id }, f.label), output),
        slide,
        box('eq-label eq-scale', el('span', {}, value(Math.min(from, to))), el('span', {}, value(Math.max(from, to)))),
        delta,
        mini,
        end,
      );
      let done = false;
      const target = reversed ? 0 : 20;
      function animate() {
        if (animation) {
          stop();
          end.textContent = '继续演示';
          return;
        }
        const origin = slide.valueAsNumber;
        let previous = performance.now();
        let elapsed = 0;
        const dir = reversed ? -1 : 1;
        function step(now) {
          if (!parent.isConnected) {
            stop();
            return;
          }
          // Never catch up a throttled tab or a slow first render in one
          // jump. The class must see the intermediate readings and have
          // a chance to pause before the answer is displayed.
          elapsed += Math.max(0, Math.min(85, now - previous));
          previous = now;
          const n = Math.min(Math.abs(target - origin), Math.floor(elapsed / 85));
          if (n > 0 && slide.valueAsNumber !== origin + dir * n) {
            slide.value = String(origin + dir * n);
            adjust();
          }
          if (slide.valueAsNumber !== target) animation = requestAnimationFrame(step);
          else stop();
        }
        if (reduced.matches) {
          slide.value = String(target);
          adjust();
          return;
        }
        end.textContent = '暂停演示';
        animation = requestAnimationFrame(step);
      }
      function adjust() {
        const frac = reversed ? 1 - slide.valueAsNumber / 20 : slide.valueAsNumber / 20;
        const v = frac === 1 ? to : frac === 0 ? from : Number((from + (to - from) * frac).toPrecision(12));
        const p = { ...item.base, [item.field]: v };
        const r = config.model.solve(p);
        output.textContent = value(v);
        slide.setAttribute('aria-valuetext', value(v));
        preview(p, r);
        const first = item.read(before),
          last = item.read(r);
        const number = (x) => x.toFixed(item.digits);
        delta.replaceChildren(
          el('small', {}, item.metric),
          el('strong', {}, number(first) + ' → ' + number(last)),
          el('small', {}, item.unit),
        );
        if (key !== 'exchanger') mini.replaceChildren(readout(key, p, r, { ...before, time: item.base.time }));
        const reached = slide.valueAsNumber === target;
        if (reached && !done) {
          const moveFocus = document.activeElement === end;
          done = true;
          progress.add(index);
          next.textContent = progress.size === tasks.length ? '完成练习' : '下一题';
          answer.dataset.correct = String(correct);
          answer.replaceChildren(
            el('strong', {}, correct ? '预测正确' : '观察结果　' + item.options[item.correct]),
            el('p', {}, item.why),
          );
          finish.hidden = false;
          end.hidden = instruction.hidden = retry.hidden = true;
          tabs.children[index].textContent = '✓ ' + item.title;
          if (moveFocus) next.focus({ preventScroll: true });
          if (parent.clientHeight + 1 < parent.scrollHeight) parent.scrollTop = parent.scrollHeight;
          else if (finish.getBoundingClientRect().bottom > innerHeight - 8) finish.scrollIntoView({ block: 'end' });
        } else if (!reached && done) {
          done = false;
          answer.replaceChildren();
          delete answer.dataset.correct;
          finish.hidden = true;
          end.hidden = instruction.hidden = retry.hidden = false;
          end.textContent = '演示到目标值';
        }
      }
      slide.addEventListener('input', () => {
        stop();
        end.textContent = '演示到目标值';
        adjust();
      });
      adjust();
      slide.focus({ preventScroll: true });
      parent.scrollTop = 0;
      if (parent.clientHeight + 1 < parent.scrollHeight) {
        if (end.offsetTop + end.offsetHeight > parent.clientHeight) end.scrollIntoView({ block: 'nearest' });
      } else if (end.getBoundingClientRect().bottom > innerHeight - 8) end.scrollIntoView({ block: 'end' });
    }
    for (const [i, title] of item.options.entries()) {
      options.append(action(title, () => pick(i), { 'data-choice': i }));
    }
    parent.scrollTop = 0;
    options.firstElementChild.focus({ preventScroll: true });
    if (innerWidth <= 960 && !parent.closest('.eq-classroom')) {
      if (options.getBoundingClientRect().bottom > innerHeight - 8 || heading.getBoundingClientRect().top < 80)
        options.scrollIntoView({ block: 'end' });
    }
  }
  return {
    start,
    stop,
    nextIncomplete() {
      const i = tasks.findIndex((_, k) => !progress.has(k));
      return i < 0 ? 0 : i;
    },
  };
}
