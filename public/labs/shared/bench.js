import { el, box, action, heading, table, fmt, para } from './views.js';
import { createLesson } from './lesson.js';

const version = '1.0';
function download(file, type, body) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = el('a', { href: url, download: file });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function csv(rows) {
  return (
    '\uFEFF' +
    rows.map((row) => row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',')).join('\r\n')
  );
}
const matches = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);
const locality = 'fluxian:labs:v' + version + ':';
const option = (value, label) => el('option', { value }, label);
const select = (label, entries, change) =>
  el(
    'select',
    { 'aria-label': label, change },
    entries.map(([value, text]) => option(value, text)),
  );

export function mount(root, signal, name, experiments, graphics) {
  const ids = Object.keys(experiments);
  const states = new Map();
  const currentId = () => {
    const id = new URL(location.href).searchParams.get('experiment');
    return ids.includes(id) ? id : ids[0];
  };
  let id;
  let printReport;
  let lesson;
  let calculating = location.hash === '#calc';
  signal.addEventListener('abort', () => lesson?.dispose(), { once: true });
  window.addEventListener(
    'popstate',
    () => {
      calculating = location.hash === '#calc';
      show(currentId());
    },
    { signal },
  );
  window.addEventListener('beforeprint', () => printReport?.(), { signal });
  window.addEventListener('afterprint', () => root.querySelector('.lb-print')?.replaceChildren(), { signal });
  function show(key) {
    lesson?.dispose();
    lesson = null;
    id = key;
    const config = experiments[key];
    const { title, model, fields, groups } = config;
    const storage = locality + key;
    const titleText = name + ' V' + version;
    const keys = Object.keys(model.defaults);
    const visible = (k, p) => !fields[k].show || fields[k].show(p);
    const checkInput = (input) => {
      if (
        !input ||
        Array.isArray(input) ||
        typeof input !== 'object' ||
        keys.length !== Object.keys(input).length ||
        keys.some(
          (k) =>
            !Object.hasOwn(input, k) ||
            typeof input[k] !== typeof model.defaults[k] ||
            (fields[k].options && !Object.hasOwn(fields[k].options, input[k])),
        )
      ) {
        throw Error('参数不完整或类型有误，请使用本实验导出的工况文件。');
      }
      for (const k of keys) {
        const f = fields[k],
          v = input[k];
        if (typeof v === 'number' && (!Number.isFinite(v) || v < f.min || v > f.max))
          throw Error(f.label + '超出可用范围。');
      }
      model.solve(input);
      return input;
    };
    let storageNote = '';
    if (!states.has(id)) {
      let records = [];
      try {
        const saved = JSON.parse(localStorage.getItem(storage) ?? '[]');
        if (!Array.isArray(saved) || saved.length > 6) throw Error('记录格式不匹配');
        records = saved.map(checkInput);
      } catch {
        storageNote = '无法读取本机记录，可用工况文件保留参数。';
      }
      states.set(id, { input: { ...model.defaults }, records, tab: 0, visual: {}, progress: new Set() });
    }
    const state = states.get(id);
    const { records } = state;
    const controls = new Map();
    let result;
    const page = box('lb-page');
    const report = box('lb-print');
    const notice = el('div', { class: 'lb-notice', role: 'status' }, storageNote);
    const tell = (text) => {
      notice.textContent = text;
    };
    const back = root.dataset.standalone
      ? 'https://fluxian-lab.github.io/labs/'
      : root.dataset.offline
        ? '../index.html'
        : '/labs/';
    const breadcrumb = el('a', { href: back, class: 'lb-back' }, '← 全部实验');
    function chooseExperiment(k) {
      if (key === k) return;
      const url = new URL(location.href);
      url.searchParams.set('experiment', k);
      try {
        history.pushState(null, '', url);
      } catch {
        /* Some local-file browsers restrict navigation. */
      }
      show(k);
      root
        .querySelector(calculating ? '.lb-switch [aria-current=page]' : '.eq-experiments [aria-current=page]')
        ?.focus({ preventScroll: true });
    }
    const subnav =
      ids.length > 1
        ? el(
            'nav',
            { 'aria-label': '选择实验', class: 'lb-switch' },
            ids.map((k) =>
              action(experiments[k].title, () => chooseExperiment(k), { 'aria-current': key === k ? 'page' : null }),
            ),
          )
        : null;
    const presets = select('选择算例', [['', '自定工况'], ...model.presets.map((p, i) => [i, p.name])], (e) => {
      if (e.target.value !== '') apply(model.presets[Number(e.target.value)].input, true);
    });
    const stats = box('lb-stats');
    const output = box('lb-output');
    const error = el('div', { class: 'lb-error', role: 'alert', hidden: true });
    const note = box('lb-warning');
    const capture = action('记录工况', save, { 'data-act': 'save', class: 'lb-primary' });
    const restoreFile = el('input', { type: 'file', accept: '.json,application/json', hidden: true, change: readFile });
    const write = action('保存参数 JSON', () =>
      download(
        title + '-V1.0.json',
        'application/json',
        JSON.stringify({ experiment: key, version, input: state.input }, null, 2),
      ),
    );
    const exportData = action('导出数据 CSV', () =>
      download(
        title + '-V1.0.csv',
        'text/csv;charset=utf-8',
        csv([
          [titleText, title],
          ['输入项', '数值', '单位'],
          ...parameters(state.input),
          [],
          ['结果项', '数值', '单位'],
          ...config.summary(state.input, result),
          [],
          ...config.csv(result),
          ...(records.length ? [[], ...comparison()] : []),
        ]),
      ),
    );
    const print = action('打印 / PDF', () => window.print());
    const files = el(
      'details',
      { class: 'lb-files' },
      el('summary', {}, '文件与打印'),
      box(
        'lb-menu',
        action('导入工况 JSON', () => restoreFile.click()),
        write,
        exportData,
        print,
      ),
    );
    files.addEventListener('click', (e) => {
      if (e.target.closest('button')) files.open = false;
    });
    files.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        files.open = false;
        files.querySelector('summary').focus();
      }
    });
    files.addEventListener('focusout', (e) => {
      if (!files.contains(e.relatedTarget)) files.open = false;
    });
    const inspect = action(config.geometry ? '设备剖视' : '设备示意', () => screen(false), { 'data-act': 'inspect' });
    const tools = box(
      'lb-tools',
      presets,
      action('重置', () => apply(model.defaults, true), { 'data-act': 'reset' }),
      inspect,
      capture,
      files,
      restoreFile,
    );
    const form = el('div', { class: 'lb-controls' });
    const tabs = [...config.tabs, '计算过程', '工况对照'];
    const nav = el(
      'nav',
      { class: 'lb-tabs', 'aria-label': '查看结果' },
      tabs.map((text, i) => action(text, () => go(i), { 'data-tab': i })),
    );
    const work = box('lb-work', stats, nav, error, note, output);
    page.append(
      box('lb-crumb', breadcrumb, el('span', {}, titleText)),
      box('lb-top', ids.length > 1 ? subnav : el('h1', {}, title), tools),
      notice,
    );
    if (ids.length > 1) page.prepend(el('h1', { class: 'lb-visually-hidden' }, name));
    const jump = action('查看计算结果 ↓', () => work.scrollIntoView({ block: 'start' }), { class: 'lb-jump' });
    form.append(box('lb-caption', heading('输入条件'), jump));
    for (const [i, [group, list]] of groups.entries()) {
      const fieldList = box('lb-field-list');
      const section = el('details', { class: 'lb-fields', open: i === 0 }, el('summary', {}, group), fieldList);
      for (const k of list) {
        const f = fields[k];
        const nodeId = 'lb-' + k;
        let field, range;
        if (f.options) {
          field = select(f.label, Object.entries(f.options), () =>
            change(k, typeof model.defaults[k] === 'number' ? Number(field.value) : field.value, true),
          );
        } else if (k === 'data') {
          field = el('textarea', {
            rows: 5,
            spellcheck: 'false',
            maxlength: 50000,
            placeholder: '每行一组，用逗号或空格分列',
            input: () => change(k, field.value, true),
          });
        } else {
          field = el('input', {
            type: 'number',
            step: f.step ?? 'any',
            min: f.min,
            max: f.max,
            input: () => change(k, field.valueAsNumber),
          });
          if (f.slide) {
            const [min, max, step] = f.slide;
            range = el('input', {
              type: 'range',
              min,
              max,
              step,
              'aria-label': f.label + '滑块',
              input: () => {
                field.value = range.value;
                change(k, range.valueAsNumber);
              },
            });
          }
        }
        field.id = nodeId;
        field.name = k;
        const line = box(
          'lb-input' + (k === 'data' ? ' lb-data' : ''),
          el('label', { for: nodeId }, f.label, f.unit && el('small', {}, f.unit)),
          field,
          range,
          f.help && el('small', {}, f.help),
          k === 'data' &&
            box(
              'lb-actions',
              action('填入示例', () => {
                field.value = model.sample;
                change(k, field.value, true);
              }),
              action('清空测点', () => {
                field.value = '';
                change(k, '', true);
              }),
            ),
        );
        fieldList.append(line);
        controls.set(k, { line, field, range });
      }
      form.append(section);
    }
    page.append(
      box('lb-grid', form, work),
      action('↑ 返回输入条件', () => form.scrollIntoView(), { class: 'lb-jump lb-up' }),
    );
    const desk = box('eq-desk');
    root.replaceChildren(desk, page, report);
    function screen(calc, initial = false) {
      if (!result) calc = true;
      calculating = calc;
      page.hidden = !calc;
      desk.hidden = calc;
      if (!initial) {
        try {
          const url = new URL(location.href);
          url.hash = calc ? 'calc' : '';
          history.replaceState(null, '', url);
        } catch {
          /* The current screen remains available under file://. */
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      if (calc) {
        lesson?.pause();
        render();
        if (!initial) inspect.focus({ preventScroll: true });
        return;
      }
      if (!lesson)
        lesson = createLesson(desk, {
          key,
          config,
          experiments,
          graphics,
          back,
          titleText,
          chooseExperiment,
          progress: state.progress,
          commit(p, solution) {
            state.input = { ...p };
            result = solution;
            sync();
          },
          calculate(tab) {
            if (tab != null) state.tab = tab;
            screen(true);
          },
          fail(message) {
            if (!desk.isConnected) return;
            lesson?.dispose();
            lesson = null;
            desk.replaceChildren();
            screen(true);
            tell(message);
          },
        });
      lesson.start(state.input, result);
    }
    function sync() {
      for (const [k, { field, range, line }] of controls) {
        line.hidden = !visible(k, state.input);
        if (document.activeElement !== field) field.value = Number.isNaN(state.input[k]) ? '' : state.input[k];
        if (range) {
          if (fields[k].multipleOf) {
            const multiple = state.input[fields[k].multipleOf];
            range.min = field.min = multiple;
            range.step = field.step = multiple;
          }
          range.value = state.input[k];
          range.disabled = state.input[k] < +range.min || state.input[k] > +range.max;
        }
      }
    }
    function change(k, value, refresh = false) {
      state.input[k] = value;
      const { range } = controls.get(k);
      if (range) {
        range.value = value;
        range.disabled = value < +range.min || value > +range.max;
      }
      if (refresh) {
        for (const key of keys) {
          const f = fields[key],
            v = state.input[key];
          if (!visible(key, state.input) && (!Number.isFinite(v) || v < f.min || v > f.max))
            state.input[key] = model.defaults[key];
        }
        sync();
      }
      tell('');
      render();
    }
    function apply(p, reset = false) {
      state.input = { ...p };
      if (reset) {
        state.tab = 0;
        state.visual = {};
      }
      sync();
      tell('');
      render();
    }
    function go(i) {
      state.tab = i;
      render();
    }
    const ctx = { redraw: () => render(), set: (p) => apply({ ...state.input, ...p }), go };
    function parameters(p) {
      return keys
        .filter((k) => visible(k, p) && k !== 'data')
        .map((k) => [fields[k].label, fields[k].options?.[p[k]] ?? p[k], fields[k].unit ?? '']);
    }
    function metrics(p, r) {
      return config
        .metrics(p, r)
        .map(([label, value, unit]) =>
          box('lb-metric', el('span', {}, label), el('strong', {}, fmt(value), unit && el('small', {}, unit))),
        );
    }
    function comparison() {
      const inputs = [...(result ? [state.input] : []), ...records];
      const solved = inputs.map((p) => config.summary(p, model.solve(p)));
      if (!solved.length) return [];
      const rows = [['工况', ...(result ? ['当前'] : []), ...records.map((_, i) => '记录 ' + (i + 1))]];
      for (const k of keys) {
        if (k === 'data' || !inputs.some((p) => visible(k, p))) continue;
        const f = fields[k];
        const vals = inputs.map((p) => (visible(k, p) ? (f.options?.[p[k]] ?? p[k]) : '—'));
        if (new Set(vals).size > 1) rows.push([f.label + (f.unit ? ' / ' + f.unit : ''), ...vals]);
      }
      if (inputs.some((p) => p.data?.trim()))
        rows.push(['测点来源', ...inputs.map((p) => (p.data?.trim() ? '输入测点' : '默认'))]);
      const labels = new Map(solved.flat().map(([label, , unit]) => [label, unit]));
      for (const [label, unit] of labels)
        rows.push([
          label + (unit ? ' / ' + unit : ''),
          ...solved.map((group) => fmt(group.find((row) => row[0] === label)?.[1], 4)),
        ]);
      return rows;
    }
    function persist() {
      try {
        localStorage.setItem(storage, JSON.stringify(records));
        return true;
      } catch {
        tell('当前浏览器禁止本机保存，记录仅本次有效。请导出 JSON。');
        return false;
      }
    }
    function save() {
      if (!result) return;
      if (records.some((p) => matches(state.input, p))) {
        go(tabs.length - 1);
        tell('此工况已有记录。');
        return;
      }
      if (records.length >= 6) {
        go(tabs.length - 1);
        tell('已记录六组工况。移除一组后可继续记录。');
        return;
      }
      records.push({ ...state.input });
      if (persist()) tell('已记录第 ' + records.length + ' 组，可继续调参后打开“工况对照”。');
      render();
    }
    function showRecords() {
      if (!records.length) return para('点击“记录工况”保留当前参数，改变条件后在这里逐项比较。');
      const [head, ...rows] = comparison();
      return box(
        'lb-records',
        para('记录保存在当前浏览器，最多六组。上部列出变化的条件，下部按当前模型复算结果。'),
        box(
          'lb-actions',
          records.map((p, i) =>
            box(
              'lb-record',
              action('恢复 ' + (i + 1), () => apply(p, true)),
              action(
                '移除',
                () => {
                  records.splice(i, 1);
                  persist();
                  render();
                },
                { 'aria-label': '移除记录 ' + (i + 1) },
              ),
            ),
          ),
        ),
        table(head, rows),
      );
    }
    async function readFile() {
      const file = restoreFile.files?.[0];
      if (!file) return;
      restoreFile.value = '';
      try {
        if (file.size > 256000) throw Error('工况文件应小于 256 KB。');
        const record = JSON.parse(await file.text());
        if (record.version !== version || record.experiment !== key) throw Error('文件的实验或版本不符。');
        const p = checkInput(record.input);
        apply(p, true);
        tell('已从文件载入参数并重新计算。');
      } catch (e) {
        tell('未载入文件。' + (e instanceof SyntaxError ? 'JSON 格式错误。' : e.message));
      }
    }
    function render() {
      const p = state.input;
      const selected = model.presets.findIndex((item) => matches(item.input, p));
      presets.value = selected < 0 ? '' : String(selected);
      [...nav.children].forEach((btn, i) => {
        btn.setAttribute('aria-pressed', String(i === state.tab));
        btn.textContent = tabs[i] + (i === tabs.length - 1 && records.length ? ' · ' + records.length : '');
      });
      result = null;
      error.hidden = true;
      stats.replaceChildren();
      output.replaceChildren();
      note.replaceChildren();
      for (const { field } of controls.values()) field.removeAttribute('aria-invalid');
      try {
        for (const [k, { field, line }] of controls) {
          if (
            !line.hidden &&
            field.type === 'number' &&
            (!Number.isFinite(p[k]) || p[k] < fields[k].min || p[k] > fields[k].max)
          ) {
            field.setAttribute('aria-invalid', 'true');
            throw Error(
              '请填写' +
                fields[k].label +
                '，范围 ' +
                fields[k].min +
                ' ～ ' +
                fields[k].max +
                ' ' +
                fields[k].unit +
                '。',
            );
          }
        }
        result = model.solve(p);
      } catch (e) {
        error.hidden = false;
        error.textContent = e.message;
      }
      for (const btn of [capture, write, exportData, print, inspect]) btn.disabled = !result;
      if (result) {
        stats.append(...metrics(p, result));
        if (result.warnings.length) note.append(el('strong', {}, '请复核  '), result.warnings.join(' '));
      }
      if (state.tab === tabs.length - 1) output.append(showRecords());
      else if (result)
        output.append(
          state.tab === tabs.length - 2
            ? config.detail(p, result)
            : config.view(p, result, state.tab, state.visual, ctx),
        );
    }
    printReport = () => {
      report.replaceChildren(el('h1', {}, titleText), heading(title));
      if (!result) {
        report.append(para(error.textContent));
        return;
      }
      const p = state.input;
      const data = parameters(p);
      report.append(
        heading('输入条件'),
        table(
          ['输入项', '数值', '单位', '输入项', '数值', '单位'],
          data.filter((_, i) => i % 2 === 0).map((v, i) => [...v, ...(data[2 * i + 1] ?? ['', '', ''])]),
        ),
        heading('计算结果'),
        table(
          ['项目', '数值', '单位'],
          config.summary(p, result).map(([label, v, u]) => [label, fmt(v, 5), u]),
        ),
        result.warnings.length ? para(result.warnings.join(' ')) : box('lb-none'),
        config.view(p, result, 0, { ...state.visual }, ctx),
        config.detail(p, result),
      );
      if (records.some((item) => !matches(item, p))) {
        const [head, ...rows] = comparison();
        report.append(box('lb-record-sheet', heading('工况对照'), table(head, rows)));
      }
    };
    sync();
    render();
    screen(calculating, true);
  }
  show(currentId());
}
