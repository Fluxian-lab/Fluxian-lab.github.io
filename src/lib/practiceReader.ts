import { mountOnPage } from './pageLifecycle';
import { plan, review, retry, type Course, type Question, type RecordState } from './practiceEngine';
import { decode, emptyAttempt, fresh, timeOptions, type Progress, type SessionMode } from './practiceState';
import { button, drawTask, el, labels } from './practiceTask';

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const dateText = (ms: number) => dateFormat.format(ms);
const dateInput = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const nextLabel = (record?: RecordState) =>
  record ? (record.due <= Date.now() ? '已到复测时间' : '下次复测　' + dateText(record.due)) : '';

mountOnPage((signal) => {
  const root = document.querySelector<HTMLElement>('[data-practice]');
  if (!root) return;
  const course: Course = JSON.parse(root.dataset.practice!);
  const questions = course.chapters.flatMap((ch) => ch.questions);
  const bank = new Map(questions.map((q) => [q.id, q]));
  const key = 'fluxian:practice:v1:' + course.slug;
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const storage = get('[data-storage]');
  const reading = get('.fx-reading');
  const modes = get('.fx-modes');
  const index = get<HTMLDetailsElement>('.fx-index');
  const session = get('.fx-session');
  const resume = get<HTMLButtonElement>('[data-continue]');
  const showWarning = (msg: string) => {
    storage.textContent = msg;
    storage.hidden = false;
  };
  let data: Progress = fresh(course.slug);
  let previous: string | null = null;
  let blocked = false;
  try {
    previous = localStorage.getItem(key);
    if (previous) data = decode(previous, course.slug, bank);
  } catch {
    blocked = true;
    showWarning('浏览器存储不可用，或原进度与本版不兼容。本次仅临时保存，可导出备份。');
  }
  function save(force = false) {
    if (blocked && !force) return false;
    try {
      if (!force && previous !== localStorage.getItem(key)) {
        blocked = true;
        showWarning('另一个页面更新了进度。当前页面已暂停写入，可先导出再刷新。');
        return false;
      }
      const raw = JSON.stringify(data);
      localStorage.setItem(key, raw);
      previous = raw;
      blocked = false;
      storage.hidden = true;
      return true;
    } catch {
      showWarning('浏览器未能保存进度，离开前请导出备份。');
      return false;
    }
  }
  let mode: 'read' | SessionMode = 'read';
  let planning = false;
  let timer: number;
  const chapterCounts = course.chapters.map((chapter) => ({
    questions: chapter.questions,
    indicator: get('[data-completion="' + chapter.id + '"]'),
  }));
  const marks = new Map(
    [...root.querySelectorAll<HTMLElement>('[data-mark]')].map((mark) => [mark.dataset.mark!, mark]),
  );
  function updateMark(id: string) {
    const mark = marks.get(id);
    if (!mark) return;
    const a = data.attempts[id];
    const label = a?.outcome ? labels[a.outcome] : a?.value || a?.selected.length || a?.checking ? '有草稿' : '';
    if (mark.textContent !== label) mark.textContent = label;
  }
  function updateResume() {
    const s = data.session;
    const last = bank.get(data.last);
    resume.hidden = !last && !s;
    resume.textContent = s
      ? s.index === s.ids.length
        ? '查看本轮结果 →'
        : '继续' + (s.mode === 'due' ? '复测' : '考前练习') + ' · 第 ' + (s.index + 1) + ' / ' + s.ids.length + ' 题 →'
      : last
        ? (data.attempts[last.id]?.outcome ? '回看作答' : '继续作答') + ' · ' + last.skill + ' →'
        : '';
  }
  const stats = () => {
    schedule();
    const records = Object.values(data.records);
    const now = Date.now();
    let due = 0;
    let weak = 0;
    let tried = 0;
    let next = 0;
    for (const record of records) {
      if (record.due <= now) due++;
      if (!next || record.due < next) next = record.due;
      if (record.last === 'miss' || record.last === 'reveal') weak++;
      if (record.last !== 'reveal') tried++;
    }
    get('[data-count]').textContent = due ? ' · ' + due : '';
    get('[data-progress]').textContent = tried
      ? '已作答 ' + tried + ' / ' + questions.length
      : course.chapters.length + ' 节 · ' + questions.length + ' 题';
    for (const { questions: list, indicator } of chapterCounts) {
      const count = list.filter(({ id }) => data.records[id] && data.records[id]!.last !== 'reveal').length;
      indicator.parentElement?.style.setProperty('--answered', String(count / Math.max(1, list.length)));
      indicator.textContent = count + '/' + list.length;
      indicator.setAttribute('aria-label', '已作答 ' + count + ' 题，共 ' + list.length + ' 题');
      indicator.classList.toggle('fx-complete', count === list.length && count > 0);
    }
    get('[data-next]').textContent =
      (weak ? weak + ' 项待巩固。' : '') + (due ? due + ' 项可复测' : next ? '下次复测 ' + dateText(next) : '');
    for (const note of reading.querySelectorAll<HTMLElement>('[data-scheduled]')) {
      const qid = note.closest<HTMLElement>('[data-q]')?.dataset.q;
      if (qid) note.textContent = nextLabel(data.records[qid]);
    }
    updateResume();
    for (const id of marks.keys()) updateMark(id);
  };
  const jump = (target: HTMLElement) => {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  };
  const jumpQuestion = (q: Question, notes = false) => {
    switchMode('read', false);
    const box = get('[data-q="' + q.id + '"]');
    const details = box.closest('details');
    if (details) details.open = true;
    const chapter = box.closest<HTMLElement>('.fx-part')!;
    const content = chapter.querySelector<HTMLElement>('.fx-notes')!;
    if (notes && content.hidden) {
      content.hidden = false;
      chapter.querySelectorAll<HTMLElement>('[data-q]').forEach(drawInPlace);
    }
    jump(notes ? chapter : box);
  };

  function drawInPlace(box: HTMLElement) {
    const q = bank.get(box.dataset.q!)!;
    const a = (data.attempts[q.id] ??= emptyAttempt());
    const part = box.closest<HTMLElement>('.fx-part')!;
    const notes = part.querySelector<HTMLElement>('.fx-notes')!;
    box.hidden = false;
    drawTask(box, q, a, {
      save() {
        // Each edit must survive an immediate reload. A draft cannot change the review schedule.
        const moved = data.last !== q.id;
        data.last = q.id;
        save();
        if (moved) updateResume();
        updateMark(q.id);
      },
      finish(outcome) {
        data.last = q.id;
        data.records[q.id] = review(data.records[q.id], outcome, Date.now());
        save();
        stats();
      },
      nextTime: () => nextLabel(data.records[q.id]),
      actionName: '重做',
      action() {
        data.attempts[q.id] = emptyAttempt();
        data.last = q.id;
        save();
        stats();
        drawInPlace(box);
        jump(box);
      },
      fold:
        part.querySelector('[data-q]') === box
          ? () => {
              notes.hidden = !notes.hidden;
              if (notes.hidden) jump(part);
            }
          : undefined,
      notesHidden: () => Boolean(notes.hidden),
      revisit: () => jumpQuestion(q, true),
      correction: () => {
        const r = data.records[q.id];
        return Boolean(r && r.last !== 'correct' && Date.now() < r.due);
      },
    });
  }

  function showPlan(targetMode: SessionMode) {
    planning = true;
    const due = targetMode === 'due';
    const title = el('h2', due ? '到期复测' : '考前练习');
    const copy = el(
      'p',
      due ? '只练到期的考点，换一道题独立作答。' : '按考点重要性、错题和考试日期选题。刚练过的考点先间隔 10 分钟。',
      'fx-muted',
    );
    const time = el('div', '', 'fx-row fx-time');
    time.append(el('span', '可用时间'));
    const summary = el('p', '', 'fx-summary');
    summary.setAttribute('role', 'status');
    const list = el('div', '', 'fx-list');
    const controls = el('div', '', 'fx-row');
    const date = el('input');
    date.type = 'date';
    date.min = dateInput(new Date());
    date.max = '9999-12-31';
    date.value = data.exam >= date.min ? data.exam : '';
    const dateLabel = el('label', '考试日期（可选）', 'fx-row');
    dateLabel.append(date);
    const old = data.session;
    session.replaceChildren(title, copy, time);
    if (!due) session.append(dateLabel);
    session.append(summary, controls, list);
    function renderPlan() {
      const now = Date.now();
      const exam = !due && date.value && date.validity.valid ? new Date(date.value + 'T23:59:59').getTime() : undefined;
      const batch = plan(questions, data.records, { now, minutes: data.minutes, exam, mode: targetMode });
      const total = batch.reduce((n, q) => n + q.minutes, 0);
      const earliest = Math.min(...Object.values(data.records).map((r) => r.due));
      summary.textContent = batch.length
        ? batch.length + ' 题，预计 ' + total + ' 分钟' + (total > data.minutes ? '（最短一题）' : '')
        : due
          ? '暂无到期题。' +
            (Number.isFinite(earliest)
              ? '下次复测在 ' + dateText(earliest) + '。'
              : '在讲义里完成一道题后，这里会安排复测。')
          : '刚练过这些考点，休息一下再来。';
      time
        .querySelectorAll('button')
        .forEach((b, i) => b.setAttribute('aria-pressed', String(timeOptions[i] === data.minutes)));
      controls.replaceChildren();
      list.replaceChildren();
      if (batch.length) {
        const start = button(
          '开始练习',
          () => {
            if (old && !confirm('改做这组题会结束未完成的练习，已核对的记录会保留。继续吗？')) return;
            data.session = {
              mode: targetMode,
              ids: batch.map((q) => q.id),
              index: 0,
              answers: batch.map(() => emptyAttempt()),
            };
            save();
            stats();
            showRound();
          },
          'fx-primary',
        );
        start.dataset.start = '';
        controls.append(start);
      } else if (due) controls.append(button('去考前练习', () => switchMode('exam'), 'fx-primary'));
      controls.append(button('回到讲义', () => switchMode('read')));
      if (old) controls.append(button('继续上次练习', () => switchMode(old.mode)));
      batch.forEach((q) => {
        const r = data.records[q.id];
        const row = el('p');
        const reason =
          r?.last === 'miss'
            ? data.attempts[q.id]?.error || '上次答错'
            : r?.last === 'reveal'
              ? '看过答案'
              : r?.last === 'assisted'
                ? '用过提示或没把握'
                : r && r.due <= now
                  ? '已到期'
                  : q.priority === 3
                    ? '重点'
                    : r
                      ? '再练'
                      : '未练';
        row.append(el('span', q.skill), el('span', reason + ' · ' + q.minutes + ' 分钟', 'fx-small'));
        list.append(row);
      });
    }
    timeOptions.forEach((n) =>
      time.append(
        button(n + ' 分钟', () => {
          data.minutes = n;
          save();
          renderPlan();
        }),
      ),
    );
    date.onchange = () => {
      date.setCustomValidity('');
      if (!date.validity.valid) {
        date.reportValidity();
        date.value = '';
      }
      data.exam = date.value;
      save();
      renderPlan();
    };
    renderPlan();
  }
  function showRound() {
    const s = data.session;
    if (!s || mode === 'read') return;
    planning = false;
    session.replaceChildren();
    // Each mark reflects a real attempt, including a resumed, unadvanced answer.
    const track = el('div', '', 'fx-round-track');
    track.setAttribute('aria-hidden', 'true');
    const marks = s.ids.map((_, i) => {
      const mark = el('i');
      const outcome = s.answers[i]?.outcome;
      if (outcome) mark.dataset.answer = outcome;
      if (i === s.index) mark.classList.add('current');
      return mark;
    });
    track.append(...marks);
    const remaining = s.ids.length - s.index;
    if (remaining === 0) {
      const missed = s.ids.filter((_, i) => s.answers[i]?.outcome !== 'correct');
      const independent = s.ids.length - missed.length;
      const copy = el(
        'p',
        '本轮 ' +
          s.ids.length +
          ' 题，独立答对 ' +
          independent +
          ' 题。' +
          (missed.length ? '其余考点可回讲义核对。' : '过一段时间再测一次。'),
      );
      session.append(el('h2', '本轮完成'), track, copy);
      s.ids.forEach((id, i) => {
        const q = bank.get(id)!;
        const a = s.answers[i]!;
        const revisit = button(q.skill + ' ↗', () => jumpQuestion(q, true));
        const line = el('div', '', 'fx-row fx-score');
        line.append(
          revisit,
          el(
            'span',
            labels[a.outcome!] + (a.error ? ' · ' + a.error : '') + ' · ' + nextLabel(data.records[id]),
            'fx-small',
          ),
        );
        session.append(line);
      });
      delete data.session;
      save();
      stats();
      session.append(button('回到讲义', () => switchMode('read'), 'fx-primary'));
    } else {
      const q = bank.get(s.ids[s.index]!)!;
      const a = s.answers[s.index]!;
      const box = el('div', '', 'fx-box');
      box.dataset.variant = q.id;
      const line = el('div', '', 'fx-row fx-type');
      line.append(
        el('h2', '第 ' + (s.index + 1) + ' / ' + s.ids.length + ' 题'),
        button('暂停', () => switchMode('read')),
      );
      session.append(line, track, box);
      drawTask(box, q.variant, a, {
        save: () => save(),
        finish(outcome) {
          marks[s.index]!.dataset.answer = outcome;
          data.records[q.id] = review(data.records[q.id], outcome, Date.now());
          save();
          stats();
        },
        nextTime: () => nextLabel(data.records[q.id]),
        actionName: remaining === 1 ? '完成本轮' : '下一题',
        action() {
          s.index++;
          save();
          showRound();
        },
        revisit: () => jumpQuestion(q, true),
      });
    }
    jump(session);
  }

  function switchMode(next: typeof mode, scroll = true) {
    mode = next;
    planning = false;
    stats();
    reading.hidden = next !== 'read';
    session.hidden = next === 'read';
    for (const b of modes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    if (next !== 'read') {
      if (data.session?.mode === next) {
        showRound();
        return;
      }
      showPlan(next);
    } else session.replaceChildren();
    if (scroll) {
      modes.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      modes.scrollIntoView({ block: 'start' });
    }
  }

  const message = get('[data-message]');
  function loadState(next: Progress) {
    data = next;
    reading.querySelectorAll('.fx-extra').forEach((d) => d.removeAttribute('open'));
    reading.querySelectorAll<HTMLElement>('.fx-notes').forEach((n) => (n.hidden = false));
    reading.querySelectorAll<HTMLElement>('[data-q]').forEach(drawInPlace);
    switchMode('read', false);
  }
  get('[data-backup]').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const link = el('a');
    link.href = url;
    link.download = 'FXJ-' + course.slug + '-' + dateInput(new Date()) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  const upload = get<HTMLInputElement>('input[type="file"]');
  get('[data-restore]').onclick = () => upload.click();
  let selection = 0;
  upload.onchange = async () => {
    const revision = ++selection;
    const file = upload.files?.[0];
    upload.value = '';
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw Error('size');
      const restored = decode(await file.text(), course.slug, bank);
      if (signal.aborted || revision !== selection || !confirm('用备份替换本讲的练习进度和草稿？')) return;
      loadState(restored);
      message.textContent = save(true) ? '已导入本讲进度。' : '仅在本页载入备份，未能写入设备。';
    } catch {
      if (signal.aborted || revision !== selection) return;
      message.textContent = '无法导入。请选择本讲导出的 JSON 备份（不超过 1 MB）。';
    }
  };
  get('[data-reset]').onclick = () => {
    if (!confirm('清空本讲的本机记录和草稿？其他课程不受影响。')) return;
    ++selection;
    loadState(fresh(course.slug));
    message.textContent = save(true) ? '本讲进度已清空。' : '本页已重置，未能清除设备记录。';
  };
  loadState(data);
  const narrow = matchMedia('(max-width: 800px)');
  index.open = !narrow.matches;
  narrow.addEventListener(
    'change',
    () => {
      if (!index.contains(document.activeElement)) index.open = !narrow.matches;
    },
    { signal },
  );
  const parts = [...reading.querySelectorAll<HTMLElement>('.fx-part')];
  const links = [...index.querySelectorAll<HTMLAnchorElement>('nav a')];
  let active = -1;
  const highlight = (i: number) => {
    if (active === i) return;
    links[active]?.removeAttribute('aria-current');
    links[i]?.setAttribute('aria-current', 'location');
    active = i;
  };
  const openIndex = (i: number) => {
    index.open = true;
    highlight(i);
    const current = links[i] ?? index.querySelector('summary')!;
    current.focus({ preventScroll: true });
    current.scrollIntoView({ block: narrow.matches ? 'center' : 'nearest' });
  };
  let frame = 0;
  const markChapter = () => {
    frame = 0;
    if (reading.hidden || (narrow.matches && index.open && index.contains(document.activeElement))) return;
    const line = Math.max(114, innerHeight * 0.28);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i]!.getBoundingClientRect().top <= line) {
        highlight(i);
        return;
      }
    }
    highlight(0);
  };
  const onScroll = () => {
    if (!frame && !reading.hidden) frame = requestAnimationFrame(markChapter);
  };
  window.addEventListener('scroll', onScroll, { passive: true, signal });
  window.addEventListener('resize', onScroll, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });
  parts.forEach((part, i) => {
    part.tabIndex = -1;
    links[i]?.addEventListener(
      'click',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
        if (narrow.matches) index.open = false;
        highlight(i);
        part.focus({ preventScroll: true });
      },
      { signal },
    );
    if (parts.length < 2) return;
    const nav = el('nav', '', 'fx-chapters');
    nav.setAttribute('aria-label', '第 ' + (i + 1) + ' 节导航');
    const neighbour = (target: number, label: string, cls: string) => {
      const chapter = parts[target];
      if (!chapter) return;
      const a = el('a', label, cls);
      a.href = '#' + chapter.id;
      a.setAttribute('aria-label', label + ' · ' + course.chapters[target]!.title);
      nav.append(a);
    };
    neighbour(i - 1, '← 上一节', 'fx-prev');
    if (i < parts.length - 1) nav.append(button('目录', () => openIndex(i)));
    neighbour(i + 1, '下一节 →', 'fx-next');
    part.append(nav);
  });
  get('.fx-end a').addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      openIndex(parts.length - 1);
    },
    { signal },
  );
  for (const shortcut of reading.querySelectorAll<HTMLButtonElement>('[data-go-question]')) {
    const question = bank.get(shortcut.dataset.goQuestion!);
    if (!question) continue;
    shortcut.hidden = false;
    shortcut.addEventListener('click', () => jumpQuestion(question), { signal });
  }
  markChapter();
  root.querySelectorAll<HTMLElement>('.fx-extra,.fx-modes,.fx-data,.fx-end').forEach((n) => (n.hidden = false));
  resume.onclick = () => {
    if (data.session) switchMode(data.session.mode);
    else if (data.last) jumpQuestion(bank.get(data.last)!);
  };
  modes.querySelectorAll('button').forEach((b) => (b.onclick = () => switchMode(b.dataset.mode as typeof mode)));
  get('[data-quick]').onclick = () => switchMode('exam');
  function refresh() {
    stats();
    if (planning && mode !== 'read' && !session.contains(document.activeElement)) showPlan(mode);
  }
  // No polling between reviews. Refresh at the next deadline, including the exam cooldown.
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || signal.aborted) return;
    const now = Date.now();
    let next = Infinity;
    for (const record of Object.values(data.records)) {
      if (record.due > now) next = Math.min(next, record.due);
      if (record.lastAt + retry > now) next = Math.min(next, record.lastAt + retry);
    }
    if (Number.isFinite(next)) timer = window.setTimeout(refresh, Math.min(2_147_483_647, next - now + 1));
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : refresh()), { signal });
  window.addEventListener('focus', refresh, { signal });
});
