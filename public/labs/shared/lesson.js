import { el, box, action, fmt } from './views.js';
import { buildStage, icon } from './stage.js';
import { facts, measurements, readout } from './readout.js';
import { closeups, equation, formulaFor, review } from './teaching.js';
import { practice } from './practice.js';

export function createLesson(desk, ctx) {
  const { key, config, experiments } = ctx;
  const { model, lesson, fields } = config;
  const solids = !!config.geometry;
  const ids = Object.keys(experiments);
  const inputs = new Map();
  let p,
    r,
    activeTab = 'controls',
    testing = false,
    savedView,
    savedChart,
    reference,
    trial;
  const teachingInput = (input, result) =>
    key === 'exchanger' && result.coldFlow >= fields.coldFlow.min && result.coldFlow <= fields.coldFlow.max
      ? { ...input, mode: 'rating', coldFlow: result.coldFlow }
      : { ...input };
  const presets = model.presets.map((item) => ({ ...item, input: teachingInput(item.input, model.solve(item.input)) }));
  const baseResult = model.solve(presets[0].input);
  const meters = box('eq-meters');
  const compare = action(
    '固定当前读数',
    () => {
      reference = reference ? null : { input: { ...p }, result: r };
      refresh();
      scene.chart();
    },
    { 'data-act': 'pin' },
  );
  const restoreRef = action(
    '恢复基准',
    () => {
      p = { ...reference.input };
      r = reference.result;
      ctx.commit(p, r);
      message('');
      refresh();
      scene.update(p, r, undefined, false);
    },
    { 'data-act': 'recall' },
  );
  const baseline = box('eq-compare', compare, restoreRef);
  const overview = box('eq-overview');
  const more = box('eq-info');
  const parts = box('eq-parts');
  const detail = box('eq-detail');
  const safety = el('div', { class: 'eq-message', role: 'status' });
  const prompt = box('eq-prompt');
  const headline = box('eq-headline');
  const experiment =
    ids.length > 1
      ? el(
          'nav',
          { class: 'eq-experiments', 'aria-label': '选择单元操作' },
          ids.map((id) =>
            action(experiments[id].lesson.name, () => ctx.chooseExperiment(id), {
              'aria-current': key === id ? 'page' : null,
            }),
          ),
        )
      : null;
  const back = el(
    'a',
    { href: ctx.back, class: 'eq-back', 'aria-label': '返回全部实验', title: '全部实验' },
    icon('back'),
  );
  const compute = action('工艺计算 ↗', () => ctx.calculate(), { 'data-act': 'calculate' });
  const reset = action('', restore, { 'data-act': 'restore', title: '恢复默认工况与视角', 'aria-label': '恢复默认' });
  reset.append(icon('reset'), el('span', {}, '恢复默认'));
  const scene = buildStage(config, key, {
    desk,
    returnToModel,
    graphics: ctx.graphics,
    fail: ctx.fail,
    changed: describe,
    reference: () => (testing ? trial : reference),
    readings: (current, solution) => measurements(lesson.meters(current, solution)),
    flat: (current, solution) => lesson.flat?.(current, solution) ?? readout(key, current, solution),
  });
  const live = box('eq-live');
  const panel = box('eq-panel');
  const task = box('eq-practice');
  task.hidden = true;
  const guide = practice(
    task,
    key,
    config,
    (input, result, viewId) => {
      if (viewId) trial = { input, result };
      scene.update(input, result, viewId, false);
      meters.replaceChildren(
        ...measurements(lesson.meters(input, result), null, lesson.meters(trial.input, trial.result)),
      );
    },
    endTask,
    ctx.progress,
    returnToModel,
  );
  const setup = box('eq-setup');
  const construction = box('eq-setup');
  const partsBody = box('eq-explain', el('p', {}, '选择名称定位部件，再点一次回到当前视图。'), parts, detail);
  const basis = el('dialog', { class: 'eq-basis', 'aria-labelledby': 'eq-basis-title' });
  const basisContent = box('eq-basis-content');
  const close = action('', () => basis.close(), { 'aria-label': '关闭模型依据' });
  close.append(icon('close'));
  const basisLink = action('', () => basis.showModal(), { 'data-act': 'basis' });
  basisLink.append(icon('book'), el('span', {}, '模型依据'));
  basis.append(box('eq-label', el('h3', { id: 'eq-basis-title' }, '模型依据'), close), basisContent);
  basis.addEventListener('click', (e) => {
    if (e.target === basis) {
      const b = basis.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) basis.close();
    }
  });
  const exercise = action('', () => begin(guide.nextIncomplete()), { class: 'eq-cta', 'data-act': 'practice' });
  function resumePractice() {
    const active =
      task.querySelector('.eq-finish:not([hidden]) .eq-cta, [data-choice]') ?? task.querySelector('#eq-trial');
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: 'nearest' });
  }
  const projectExercise = action(
    '随堂预测',
    () => {
      scene.showPanel(true);
      if (!testing) begin(guide.nextIncomplete());
      else resumePractice();
    },
    { class: 'eq-project-practice', 'aria-controls': 'eq-side' },
  );
  const equationName = el('strong', {});
  const relation = el('span', { class: 'eq-relation' });
  const formulaLink = action(
    '',
    () => {
      const dest = activeTab === 'theory' ? 'controls' : 'theory';
      tab(dest);
      if (innerWidth <= 960) instruments.scrollIntoView({ block: 'start' });
    },
    { class: 'eq-formula-link', 'data-act': 'formula', 'aria-controls': 'eq-formulas' },
  );
  const equationAction = el('span', { class: 'eq-explore-formula' });
  formulaLink.append(
    box('eq-formula-name', el('i', { 'aria-hidden': 'true' }, 'ƒ'), equationName),
    relation,
    equationAction,
  );
  const liveFormula = box('eq-worked');
  const checks = box('eq-review');
  const focusTools = box('eq-lenses');
  const reading = box('eq-observation', focusTools, headline);
  let observing = false;
  const actions = closeups[key] ?? [];
  const lens = (code, label, handler, attrs = {}) => {
    const b = action('', handler, attrs);
    b.append(icon(code), el('span', {}, label));
    return b;
  };
  for (const [code, label, part] of actions)
    focusTools.append(lens(code, label, () => scene.pick(part), { 'data-lens': part, 'aria-label': '定位' + part }));
  const hint = lens(
    'info',
    '观察提示',
    () => {
      observing = true;
      describe();
    },
    { 'data-act': 'observe' },
  );
  focusTools.append(hint);
  const releaseFocus = action(
    '',
    () => {
      const selected = scene.viewer?.chosen;
      observing = false;
      if (selected) scene.pick(selected);
      else describe();
      const trigger = [...focusTools.children].find((b) => b.dataset.lens === selected) ?? hint;
      if (!focusTools.hidden) trigger.focus({ preventScroll: true });
    },
    { 'aria-label': '收起观察提示', 'data-act': 'dismiss' },
  );
  releaseFocus.append(icon('close'));
  const note = box(
    'eq-principle',
    liveFormula,
    more,
    el('p', {}, lesson.note),
    action('查看计算过程 ↗', () => ctx.calculate(config.tabs.length)),
  );
  note.id = 'eq-formulas';
  const panels = { controls: setup, structure: construction, parts: partsBody, review: checks, theory: note };
  const tabName = {
    controls: '工况',
    structure: key === 'exchanger' ? '结构' : key === 'pump' ? '系统' : '物性',
    parts: '部件',
    review: '校核',
    theory: '公式',
  };
  const menu = el(
    'nav',
    { class: 'eq-tabs', 'aria-label': '实验工具' },
    Object.keys(panels)
      .filter((k) => solids || k !== 'parts')
      .map((k) => action(tabName[k], () => tab(k), { 'data-pane': k })),
  );
  const tune = action(
    '同屏调节',
    () => {
      if (testing) {
        task.scrollIntoView({ block: 'start' });
        resumePractice();
        return;
      }
      if (activeTab !== 'controls' && activeTab !== 'structure') tab('controls');
      desk.classList.add('eq-tuning');
      scene.dockPlayback(backToModel);
      live.scrollTop = 0;
      backToModel.textContent = '退出同屏';
      backToModel.focus({ preventScroll: true });
    },
    { class: 'eq-to-panel', 'aria-controls': 'eq-side' },
  );
  const backToModel = action('↑ 模型', returnToModel, { class: 'eq-to-model' });
  const instruments = box('eq-instruments', meters, box('eq-tabbar', menu, backToModel));
  function returnToModel() {
    desk.classList.remove('eq-tuning');
    scene.dockPlayback();
    backToModel.textContent = '↑ 模型';
    header.scrollIntoView({ block: 'start' });
    tune.focus({ preventScroll: true });
  }
  function tab(k) {
    activeTab = k;
    for (const [name, body] of Object.entries(panels)) body.hidden = name !== k;
    for (const b of menu.children) b.setAttribute('aria-pressed', String(b.dataset.pane === k));
    overview.hidden = k !== 'controls' && k !== 'structure';
    safety.hidden = overview.hidden;
    formulaLink.setAttribute('aria-expanded', String(k === 'theory'));
    equationAction.replaceChildren(k === 'theory' ? '返回工况' : '公式详解', icon(k === 'theory' ? 'minus' : 'plus'));
    live.scrollTop = 0;
  }
  function showRelation() {
    if (!p || !r || testing) return;
    const viewer = scene.viewer;
    const [label, math, why, worked, extra] = formulaFor(
      key,
      p,
      r,
      scene.charting ? '' : viewer?.view.id,
      scene.charting ? '' : viewer?.chosen,
    );
    equationName.textContent = label;
    relation.replaceChildren(equation(math));
    liveFormula.replaceChildren(
      el('h3', {}, label),
      box('eq-equation', equation(math)),
      el('p', {}, why),
      box('eq-substitution', worked),
      el('p', {}, extra),
    );
  }
  function describe() {
    const viewer = scene.viewer;
    showRelation();

    if (p && r && key !== 'exchanger') {
      if (scene.charting) overview.replaceChildren(facts(lesson.facts(p, r)));
      else if (overview.querySelector('.eq-facts'))
        overview.replaceChildren(readout(key, p, r, reference && { ...reference.result, time: reference.input.time }));
    }
    if (scene.fallback) {
      if (activeTab === 'parts') tab('controls');
      const b = menu.querySelector('[data-pane=parts]');
      if (b) b.hidden = true;
    }
    const selected = viewer?.chosen,
      partsInfo = viewer?.info.parts;
    const title = scene.charting ? '曲线读数' : selected || viewer?.view.title || lesson.name;
    const text = scene.charting ? scene.description : partsInfo?.[selected] || viewer?.view.hint || lesson.note;
    const collapsed = !!viewer && !selected && !scene.charting && !observing;
    focusTools.hidden = !collapsed;
    headline.hidden = collapsed;
    headline.replaceChildren(el('strong', {}, title), el('span', {}, text));
    if (viewer && !scene.charting) headline.append(releaseFocus);
    basisContent.replaceChildren(
      el('p', {}, lesson.concept),
      el('p', {}, lesson.note),
      ...(viewer ? [el('p', {}, viewer.info.note)] : []),
      el('p', {}, '每条读数条的中线代表初始算例，固定读数后改作本次基准。满格对应基准的两倍，超过量程时请看数字。'),
      el('small', {}, ctx.titleText),
    );
    if (!viewer) return;
    if (!parts.children.length)
      for (const name of Object.keys(partsInfo)) {
        parts.append(action(name, () => scene.pick(name), { 'data-part': name }));
      }
    for (const b of parts.children) b.setAttribute('aria-pressed', String(b.dataset.part === selected));
    detail.replaceChildren(el('h3', {}, title), el('p', {}, text), el('small', {}, viewer.info.note));
  }
  function ask() {
    const n = guide.nextIncomplete();
    const current = ctx.progress.size;
    const finished = current === lesson.challenges.length;
    const status = current ? '已验证 ' + current + ' / ' + lesson.challenges.length : '初始算例';
    const text = finished ? '本实验的预测题已完成。试试固定一组读数，再改变一个条件。' : lesson.challenges[n].question;
    exercise.textContent = finished ? '再练习 ↻' : current ? '继续预测 →' : '随堂预测 →';
    projectExercise.textContent = finished ? '再练习' : current ? '继续预测' : '随堂预测';
    exercise.title = text;
    exercise.setAttribute('aria-label', exercise.textContent + ' · ' + text);
    prompt.replaceChildren(
      el('strong', { class: current ? '' : 'eq-preset-name' }, status),
      el('span', { class: 'lb-visually-hidden' }, text),
      exercise,
      basisLink,
    );
  }
  function begin(i) {
    if (!testing) {
      savedView = scene.viewer?.view.id;
      savedChart = scene.charting;
    }
    testing = true;
    tune.textContent = '练习 ↓';
    projectExercise.textContent = '继续练习';
    desk.classList.add('eq-guided');
    panel.hidden = compute.hidden = formulaLink.hidden = true;
    task.hidden = false;
    prompt.replaceChildren(el('small', {}, '练习使用独立算例，退出后恢复原工况。'), action('返回调节', endTask));
    guide.start(i);
    task.querySelector('button[data-choice]')?.focus({ preventScroll: true });
  }
  function endTask() {
    guide.stop();
    testing = false;
    tune.textContent = '同屏调节';
    desk.classList.remove('eq-guided');
    panel.hidden = compute.hidden = formulaLink.hidden = false;
    task.hidden = true;
    task.replaceChildren();
    ask();
    refresh();
    scene.update(p, r, savedView, false);
    if (scene.charting !== savedChart) scene.toggleChart(savedChart);
    prompt.querySelector('button').focus({ preventScroll: true });
    live.scrollTop = 0;
    if (innerWidth <= 960) prompt.scrollIntoView({ block: 'nearest' });
  }
  function message(s) {
    safety.replaceChildren();
    if (s) {
      safety.append(el('strong', {}, '保留上一次有效工况。'), s);
      if (innerWidth > 960 || desk.classList.contains('eq-tuning')) live.scrollTop = 0;
      else safety.scrollIntoView({ block: 'nearest' });
    }
  }
  function adjust(k, v) {
    const next = { ...p, [k]: v };
    if (k === 'passes' && next.tubes % v) next.tubes = v * Math.max(1, Math.floor(next.tubes / v));
    let solution;
    try {
      solution = model.solve(next);
    } catch (e) {
      message(e.message);
      sync();
      return;
    }
    p = next;
    r = solution;
    message('');
    ctx.commit(p, r);
    refresh();
    scene.update(p, r, undefined, !['shell', 'length', 'baffle', 'tubes', 'passes'].includes(k));
  }
  function usePreset(n, resetView = false) {
    const initial = presets[n].input;
    p = { ...initial };
    r = model.solve(p);
    ctx.commit(p, r);
    message('');
    refresh();
    scene.update(p, r, resetView ? (key === 'pump' ? 'circulation' : 'overview') : undefined, false);
  }
  function restore() {
    if (testing) endTask();
    observing = false;
    reference = null;
    if (scene.charting) scene.toggleChart(false);
    usePreset(0, true);
    tab('controls');
  }
  function addControl(list, [k, a, b, step]) {
    const f = fields[k];
    const label = el('label', { for: 'eq-' + k }, f.label);
    const value = el('strong', { class: 'eq-value' });
    let control;
    if (f.options) {
      control = el(
        'select',
        {
          id: 'eq-' + k,
          change: () => adjust(k, typeof model.defaults[k] === 'number' ? +control.value : control.value),
        },
        Object.entries(f.options).map(([v, name]) => el('option', { value: v }, name + (f.unit ? ' ' + f.unit : ''))),
      );
    } else {
      const [min, max, d] = a === undefined ? f.slide : [a, b, step];
      // Preserve an exact typed value until the student moves back onto the slider's ticks.
      function moveToTick(tick) {
        const value = +(min + d * tick).toPrecision(12);
        adjust(k, Math.max(+control.min, Math.min(+control.max, value)));
      }
      control = el('input', {
        id: 'eq-' + k,
        type: 'range',
        min,
        max,
        step: d,
        input: () => {
          const value = control.valueAsNumber;
          if (control.step === 'any') moveToTick(Math.round((value - min) / d));
          else adjust(k, value);
        },
        keydown: (e) => {
          if (control.step !== 'any') return;
          const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
          if (!up && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const tick = (p[k] - min) / d;
          moveToTick(up ? Math.floor(tick + 1e-7) + 1 : Math.ceil(tick - 1e-7) - 1);
        },
      });
    }
    const precise = f.options
      ? null
      : el('input', {
          class: 'eq-precise',
          type: 'number',
          step: 'any',
          inputmode: 'decimal',
          'aria-label': f.label + (f.unit ? '，单位' + f.unit : ''),
          focus: () => precise.select(),
          keydown: (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              precise.blur();
            }
            if (e.key === 'Escape') {
              precise.value = String(p[k]);
              precise.blur();
              message('');
              e.stopPropagation();
            }
          },
          change: () => {
            const n = precise.valueAsNumber;
            const lo = Number(precise.min),
              hi = Number(precise.max);
            if (!Number.isFinite(n) || n < lo || n > hi || (f.multipleOf && n % p[f.multipleOf])) {
              message(
                f.label +
                  '应为 ' +
                  lo +
                  '～' +
                  hi +
                  (f.unit ? ' ' + f.unit : '') +
                  (f.multipleOf ? '，且为 ' + p[f.multipleOf] + ' 的整数倍。' : '。'),
              );
              sync();
              return;
            }
            adjust(k, n);
          },
        });
    if (precise) value.append(precise, el('span', {}, f.unit || ''));
    const line = box('eq-control', box('eq-label', label, f.options ? control : value), !f.options && control);
    line.dataset.field = k;
    list.append(line);
    inputs.set(k, { f, line, control, precise, range: a === undefined ? f.slide : [a, b, step] });
  }
  const examples = el(
    'select',
    {
      'aria-label': '演示算例',
      change: () => {
        if (examples.value !== '') usePreset(Number(examples.value));
      },
    },
    el('option', { value: '', disabled: true }, '自定工况'),
    presets.map((x, i) => el('option', { value: i }, x.name)),
  );
  const shortcuts = {
    exchanger: [
      ['fluid', '热水'],
      ['cool', '轻油'],
      ['shell', '结垢'],
    ],
    pump: [
      ['pump', '全开'],
      ['valve', '节流'],
      ['speed', '调速'],
      ['series', '串联'],
      ['parallel', '并联'],
    ],
    pipe: [
      ['flow', '湍流'],
      ['tubes', '层流'],
      ['valve', '过渡'],
      ['shell', '粗糙管'],
    ],
    filtration: [
      ['fluid', '基准'],
      ['plate', '增面积'],
      ['speed', '增压差'],
      ['measure', '回归'],
    ],
  }[key];
  const presetRow = box(
    'eq-presets',
    presets.map((item, i) => {
      const [code, label] = shortcuts[i] ?? ['flow', item.name];
      return lens(code, label, () => usePreset(i), { title: item.name, 'aria-label': item.name, 'data-preset': i });
    }),
  );
  const caption = box('eq-label eq-example', examples, baseline);
  setup.append(caption, presetRow);

  lesson.controls.forEach((c) => addControl(setup, c));
  lesson.structure.forEach((c) => addControl(construction, c));
  if (key === 'exchanger')
    construction.append(el('small', {}, '管数需按管程平均分配。调整管程数时，余数会从总管数中扣除。'));
  function sync() {
    const preset = presets.findIndex(({ input }) => Object.keys(input).every((k) => p[k] === input[k]));
    examples.value = preset < 0 ? '' : String(preset);
    const summary = prompt.querySelector('.eq-preset-name');
    if (summary)
      summary.textContent = reference
        ? '对照中'
        : preset === 0
          ? '初始算例'
          : preset < 0
            ? '自定工况'
            : (shortcuts[preset]?.[1] ?? '演示算例');
    [...presetRow.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === preset)));
    for (const [k, { line, f, control, precise, range }] of inputs) {
      line.hidden = f.show && !f.show(p);
      if (f.options) {
        control.value = p[k];
        continue;
      }
      const [a, b, s] = range;
      const multi = f.multipleOf ? p[f.multipleOf] : null;
      control.min = multi ?? Math.min(a, p[k]);
      control.max = multi ? Math.min(f.max, r.capacity) : Math.max(b, p[k]);
      const current = fmt(p[k], 5) + (f.unit ? ' ' + f.unit : '');
      precise.min = multi ?? f.min ?? control.min;
      precise.max = multi ? Math.min(f.max, r.capacity) : (f.max ?? control.max);
      precise.value = String(+p[k].toPrecision(10));
      precise.style.width = Math.max(3, precise.value.length + 1.25) + 'ch';
      control.step = multi ?? (p[k] >= a && Math.abs((p[k] - a) / s - Math.round((p[k] - a) / s)) < 1e-7 ? s : 'any');
      control.value = p[k];
      control.setAttribute('aria-valuetext', current);
      control.style.setProperty(
        '--fill',
        (100 * (+control.value - +control.min)) / (+control.max - +control.min || 1) + '%',
      );
    }
  }
  function refresh() {
    sync();
    const old = reference && lesson.meters(reference.input, reference.result);
    const initialMeters = lesson.meters(presets[0].input, baseResult);
    meters.replaceChildren(...measurements(lesson.meters(p, r), old, initialMeters));
    compare.replaceChildren(icon('pin'), el('span', {}, reference ? '结束对照' : '固定读数'));
    compare.title = reference ? '取消固定，结束对照' : '固定当前读数';
    compare.setAttribute('aria-label', compare.title);
    checks.replaceChildren(...review(key, p, r));
    const nWarnings = r.warnings?.length ?? 0;
    const checkButton = menu.querySelector('[data-pane=review]');
    checkButton.classList.toggle('eq-caution', !!nWarnings);
    checkButton.title = nWarnings ? '有 ' + nWarnings + ' 项需要留意' : '查看工况校核';
    showRelation();
    compare.setAttribute('aria-pressed', String(!!reference));
    restoreRef.hidden = !reference;
    overview.replaceChildren(readout(key, p, r, reference && { ...reference.result, time: reference.input.time }));
    more.replaceChildren(facts(lesson.facts(p, r)));
  }
  const names = { pump: '离心泵', pipe: '管路', filtration: '过滤' };
  if (experiment)
    for (const [i, b] of [...experiment.children].entries()) {
      b.title = b.textContent;
      b.setAttribute('aria-label', b.title);
      b.textContent = names[ids[i]] ?? b.title;
    }
  const title = box(
    'eq-title',
    box('eq-name', back, el('h1', {}, lesson.name)),
    experiment ?? el('small', {}, lesson.subtitle),
    solids && el('span', { class: 'eq-key-hint' }, '← → 切换视图'),
  );
  title.title = lesson.subtitle;
  const header = box('eq-header', title, scene.viewNav, box('eq-actions', tune, compute, reset, projectExercise));
  const left = box('eq-main', scene.stage, reading, formulaLink);
  panel.append(live);
  live.append(safety, ...Object.values(panels), overview);
  const right = el(
    'aside',
    { id: 'eq-side', class: 'eq-side', 'aria-label': '数据与实验' },
    instruments,
    panel,
    task,
    prompt,
  );
  desk.dataset.experiment = key;
  desk.append(header, box('eq-grid', left, right), basis);
  tab('controls');
  ask();
  describe();
  function start(input, result) {
    p = teachingInput(input, result);
    r = key === 'exchanger' ? model.solve(p) : result;
    message('');
    refresh();
    scene.start(p, r);
  }
  return {
    start,
    pause() {
      desk.classList.remove('eq-tuning');
      scene.dockPlayback();
      backToModel.textContent = '↑ 模型';
      guide.stop();
      scene.pause();
    },
    dispose() {
      guide.stop();
      scene.dispose();
    },
  };
}
