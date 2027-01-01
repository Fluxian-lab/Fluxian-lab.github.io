const tasks = [
  {
    name: '浮阀精馏塔',
    title: '漏液裕量',
    question: '负荷降至 95% 时，哪一段塔板的漏液裕量更小？',
    options: ['精馏段', '提馏段', '一样大'],
    instruction: '从“随堂预测”进入，选好塔段后切到 95%，分别点两段的读数。',
    metric: '漏液裕量',
    unit: 'Pa½',
    labels: ['精馏段', '提馏段'],
    tower: true,
    link: 'distillation/index.html',
  },
  {
    name: '列管换热器',
    title: '调密折流板',
    question: '折流板间距减小，壳程压降怎样变化？',
    options: ['减小', '不变', '增大'],
    instruction: '保持热水流量不变，把折流板间距从 180 mm 缩到 80 mm，观察流路和壳程压降。',
    metric: '壳程压降',
    unit: 'kPa',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'heat-exchanger/index.html',
  },
  {
    name: '离心泵',
    title: '关小出口阀',
    question: '转速不变，关小出口阀时工作点怎样移动？',
    options: ['流量减小，扬程降低', '流量减小，扬程升高', '流量增大，扬程降低'],
    instruction: '把出口阀开度从 100% 调到 50%，观察流量和扬程。',
    metric: '工作点流量',
    unit: 'm³/h',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=pump',
  },
  {
    name: '管路阻力',
    title: '观察流型',
    question: '在这根 50 mm 管内，流量从 0.20 增到 0.80 m³/h，最终是什么流型？',
    options: ['层流', '过渡流', '湍流'],
    instruction: '把流量从 0.20 调到 0.80 m³/h，留意雷诺数越过的两个界限。',
    metric: '雷诺数 Re',
    unit: '',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=pipe',
  },
  {
    name: '恒压过滤',
    title: '过滤面积加倍',
    question: '压差和时间不变，过滤面积加倍，累计滤液量变为原来的多少？',
    options: ['2 倍', '4 倍', '约 1.4 倍'],
    instruction: '保持过滤时间 600 s，把过滤面积从 1 m² 调到 2 m²。',
    metric: '累计滤液量',
    unit: 'L',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=filtration',
  },
  {
    name: '列管换热器',
    title: '增加管数',
    question: '冷水总流量和管程数不变，多装一些并联的换热管，管内水流会怎样？',
    options: ['变快', '变慢', '不变'],
    instruction: '把总管数从 104 根调到 144 根，观察每程的管数和管内流速。',
    metric: '管内流速',
    unit: 'm/s',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'heat-exchanger/index.html',
  },
  {
    name: '列管换热器',
    title: '管内结垢',
    question: '进水温度和流量都不变，管内水垢增加，热水流出时的温度会怎样？',
    options: ['升高', '降低', '不变'],
    instruction: '把管程污垢热阻从 0.00018 调到 0.00078 m²·K/W，观察热水出口温度。',
    metric: '热水出口温度',
    unit: '°C',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'heat-exchanger/index.html',
  },
  {
    name: '离心泵',
    title: '降低转速',
    question: '出口阀保持全开，降低转速使流量降至约 40 m³/h，工作扬程怎么变？',
    options: ['降低', '不变', '升高'],
    instruction: '把转速从 1450 调到 1250 r/min，比较调速与节流时的扬程。',
    metric: '工作扬程',
    unit: 'm',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=pump',
  },
  {
    name: '离心泵',
    title: '提高静扬程',
    question: '本工况下静扬程增加 10 m，工作扬程会增加多少？',
    options: ['不增加', '增加 10 m', '增加 5 m'],
    instruction: '把静扬程从 12 m 调到 22 m，比较工作扬程的增量。',
    metric: '工作扬程',
    unit: 'm',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=pump',
  },
  {
    name: '管路阻力',
    title: '管径加倍',
    question: '保持 10 m³/h 的流量，管内径加倍后，本段总压降约为原来的多少？',
    options: ['一半', '4%', '25%'],
    instruction: '把内径从 50 mm 调到 100 mm，比较两次总压降。',
    metric: '总压降',
    unit: 'kPa',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=pipe',
  },
  {
    name: '恒压过滤',
    title: '延长过滤',
    question: '保持压差不变，把过滤时间从 600 s 延长到 1200 s，瞬时过滤速率怎么变？',
    options: ['升高', '降低', '不变'],
    instruction: '把过滤时间从 600 s 调到 1200 s，区分累计滤液量和瞬时速率。',
    metric: '瞬时过滤速率',
    unit: 'L/min',
    labels: ['调节前', '调节后'],
    tower: false,
    link: 'unit-operations/index.html?experiment=filtration',
  },
];
const web = location.protocol !== 'file:';
if (web) document.querySelector('header a').setAttribute('href', '/labs/');
const byId = (id) => document.getElementById(id);
const text = (id, value) => {
  const node = byId(id);
  if (node.textContent !== value) node.textContent = value;
};
function notifyBefore(anchor, message) {
  const notice = byId('notice');
  if (anchor.previousElementSibling !== notice) anchor.before(notice);
  text('notice', message);
}
const add = (tag, parent, value) => {
  const item = document.createElement(tag);
  if (value !== undefined) item.textContent = value;
  parent.append(item);
  return item;
};
const sections = ['A　从设备看流动', 'B　只改变一个条件'];
const key = 'fluxian-class-worksheet-v1';
const number = (i) => String(i + 1).padStart(2, '0');
const blanks = () => tasks.map(() => ({ prediction: -1, before: '', after: '', why: '' }));
let entries = blanks(),
  current = 0,
  canStore = true;
function noSession() {
  canStore = false;
  text('privacy', '当前环境不能暂存，请在刷新或离开前下载记录。所有内容只在本页处理。');
}
try {
  const draft = JSON.parse(sessionStorage.getItem(key));
  if (
    draft &&
    Number.isInteger(draft.current) &&
    tasks[draft.current] &&
    Array.isArray(draft.entries) &&
    draft.entries.length === tasks.length &&
    draft.entries.every(
      (r) =>
        r &&
        Number.isInteger(r.prediction) &&
        r.prediction >= -1 &&
        r.prediction <= 2 &&
        ['before', 'after', 'why'].every((k) => typeof r[k] === 'string' && r[k].length <= 180),
    )
  ) {
    current = draft.current;
    entries = draft.entries;
  }
} catch {
  noSession();
}
const isNumber = (v) => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim());
const complete = (r) => r.prediction >= 0 && isNumber(r.before) && isNumber(r.after) && r.why.trim().length > 0;
const links = [],
  items = [];
let group;
tasks.forEach((q, i) => {
  if (i === 0 || i === 5) {
    const title = sections[Number(i > 0)];
    add('h3', byId('list'), title);
    group = add('optgroup', byId('choice'));
    group.label = title;
  }
  const label = q.name + ' · ' + q.title;
  const b = add('button', byId('list'));
  add('span', b, number(i));
  b.append(label);
  b.onclick = () => display(i, true);
  links.push(b);
  const o = add('option', group);
  o.value = i;
  items.push(o);
});
function update() {
  if (canStore)
    try {
      sessionStorage.setItem(key, JSON.stringify({ current, entries }));
    } catch {
      noSession();
    }
  const count = entries.filter(complete).length;
  text('progress', '已记录 ' + count + ' / ' + tasks.length + ' 题');
  entries.forEach((r, i) => {
    const done = complete(r);
    const label = number(i) + ' ' + tasks[i].name + ' · ' + tasks[i].title;
    links[i].dataset.done = done ? 'yes' : 'no';
    links[i].setAttribute('aria-label', label + (done ? ' 已记录' : ''));
    items[i].textContent = (done ? '✓ ' : '') + label;
  });
  const ok = complete(entries[current]);
  text('saved', ok ? '本题已记录' : '');
  byId('saved').classList.toggle('done', ok);
  let invalid = false;
  for (const k of ['before', 'after']) {
    const input = byId(k);
    const bad = !!input.value.trim() && !isNumber(input.value);
    input.setAttribute('aria-invalid', bad ? 'true' : 'false');
    invalid = invalid || bad;
  }
  text('invalid', invalid ? '读数只填数字，单位见上方。' : '');
  if (count === tasks.length) notifyBefore(byId('next'), '已完成全部记录，请下载保存。');
  else text('notice', '');
  text('next', current < tasks.length - 1 ? '下一题 →' : count === tasks.length ? '下载记录' : '查看未填项');
}
function display(i, focus) {
  current = i;
  const q = tasks[i],
    r = entries[i];
  text('name', number(i) + ' / 11　' + q.name + ' · ' + q.title);
  text('question', q.question);
  byId('options').replaceChildren();
  q.options.forEach((v, j) => {
    const l = add('label', byId('options'));
    const input = add('input', l);
    input.type = 'radio';
    input.name = 'prediction';
    input.checked = r.prediction === j;
    input.value = j;
    input.onchange = () => {
      r.prediction = j;
      update();
    };
    l.append('ABC'[j] + '　' + v);
  });
  text('instruction', q.instruction);
  text('route', q.tower ? '随堂预测' : '随堂预测 → ' + q.title);
  text('metric', '记录' + q.metric);
  byId('open').setAttribute('href', web ? '/labs/' + q.link.replace('index.html', '') : q.link);
  for (let k = 0; k < 2; k++) text('label' + k, q.labels[k] + (q.unit ? ' / ' + q.unit : ''));
  for (const k of ['before', 'after', 'why']) byId(k).value = r[k];
  byId('prev').disabled = i === 0;
  byId('choice').value = i;
  links.forEach((b, j) => (i === j ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
  update();
  if (focus) {
    byId('question').focus({ preventScroll: true });
    if (byId('stage').getBoundingClientRect().top < 0) byId('stage').scrollIntoView({ block: 'start' });
  }
}
for (const k of ['before', 'after', 'why']) {
  byId(k).oninput = (e) => {
    entries[current][k] = e.target.value;
    update();
  };
}
byId('prev').onclick = () => display(current - 1, true);
byId('next').onclick = () => {
  if (current < tasks.length - 1) return display(current + 1, true);
  const missing = entries.findIndex((r) => !complete(r));
  if (missing < 0) return save();
  display(missing, false);
  const r = entries[missing];
  const prefix = number(missing) + ' ' + tasks[missing].name + ' · ';
  let target;
  if (r.prediction < 0) {
    target = byId('options').querySelector('input');
    notifyBefore(byId('options'), prefix + '请选择预测。');
  } else if (!isNumber(r.before) || !isNumber(r.after)) {
    const index = isNumber(r.before) ? 1 : 0;
    target = byId(index ? 'after' : 'before');
    const verb = target.value.trim() ? '请更正' : '请填写';
    notifyBefore(target.closest('.two'), prefix + verb + tasks[missing].labels[index] + '读数。');
  } else {
    target = byId('why');
    notifyBefore(document.querySelector('.explanation'), prefix + '请用自己的话说明原因。');
  }
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'center' });
};
byId('choice').onchange = (e) => display(Number(e.target.value), true);
function output() {
  byId('paper').replaceChildren();
  const lines = ['FLUXIAN-LAB　化工原理实验室　随堂观察单', '已记录 ' + entries.filter(complete).length + ' / 11 题'];
  let sheet;
  for (const [i, q] of tasks.entries()) {
    const r = entries[i];
    if (i === 0 || i === 5) {
      sheet = add('section', byId('paper'));
      const title = '随堂观察单　' + sections[Number(i > 0)] + '　　　姓名 __________';
      add('h1', sheet, title);
      lines.push('', title);
    }
    const row = add('article', sheet);
    const title = number(i) + '　' + q.name + '　' + q.question;
    add('h2', row, title);
    lines.push('', title);
    const prediction =
      r.prediction < 0
        ? q.options.map((v, j) => 'ABC'[j] + ' ' + v).join('　')
        : 'ABC'[r.prediction] + ' ' + q.options[r.prediction];
    const num = (k) => (r[k].trim() || '________') + (q.unit ? ' ' + q.unit : '');
    for (const value of [
      q.instruction,
      '预测　' +
        prediction +
        (r.prediction < 0 ? '\n' : '　　　') +
        q.metric +
        '　' +
        q.labels[0] +
        ' ' +
        num('before') +
        '　' +
        q.labels[1] +
        ' ' +
        num('after'),
      '理由　' + (r.why.trim() || '______________________________________'),
    ]) {
      add('p', row, value);
      lines.push(value);
    }
  }
  return lines.join('\r\n');
}
function save(anchor = byId('next')) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff', output()], { type: 'text/plain;charset=utf-8' }));
  link.download = '化工原理_随堂观察记录.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  notifyBefore(anchor, '已生成记录，请确认文件保存成功。');
}
byId('export').onclick = () => save(document.querySelector('.heading'));
byId('print').onclick = () => window.print();
window.addEventListener('beforeprint', output);
display(current, false);
