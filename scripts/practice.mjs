// Offline authoring. Nothing here uploads, replaces a PDF or writes into the site.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const courses = resolve(root, 'src/data/practice');
const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validId = (value) => typeof value === 'string' && id.test(value) && value !== 'constructor';
const text = (value) =>
  typeof value === 'string' && value.trim() && !/[\u0000-\u0008\uFFFD]|\{\{|\}\}|\bTODO\b/u.test(value);
const list = (value, min = 1) => Array.isArray(value) && value.length >= min;
const unique = (values) => new Set(values).size === values.length;
const labels = (values, min = 1) => list(values, min) && values.every(text) && unique(values.map((s) => s.trim()));
function fields(obj, allowed, path) {
  assert(obj && typeof obj === 'object' && !Array.isArray(obj), path + ' 应为对象');
  for (const key of Object.keys(obj)) assert(allowed.includes(key), path + ' 未知字段 ' + key);
}
const taskFields = {
  choice: ['options', 'answer'],
  multi: ['options', 'answer'],
  sequence: ['options', 'answer'],
  input: ['answer', 'caseSensitive'],
  number: ['answer', 'tolerance', 'unit'],
  recall: ['points'],
};
function checkTask(task, path, main = false) {
  assert(Object.hasOwn(taskFields, task?.type) && typeof task.type === 'string', path + ' 题型无效');
  fields(
    task,
    [
      'type',
      'prompt',
      'hint',
      'explanation',
      'mistakes',
      ...taskFields[task.type],
      ...(main ? ['id', 'skill', 'priority', 'minutes', 'variant'] : []),
    ],
    path,
  );
  const { type, options, answer, caseSensitive, tolerance, unit, mistakes } = task;
  assert(
    text(task.prompt) && text(task.hint) && text(task.explanation),
    path + ' 题干、提示、解析不能为空或含未填标记',
  );
  if (type === 'input') {
    assert(caseSensitive === undefined || typeof caseSensitive === 'boolean', path + ' caseSensitive 应为布尔值');
    assert(labels(answer), path + ' 缺少可接受的写法或有重复答案');
  } else if (type === 'number') {
    assert(Number.isFinite(answer) && (unit === undefined || text(unit)), path + ' 核对数值或单位');
    assert(tolerance === undefined || (Number.isFinite(tolerance) && tolerance >= 0), path + ' 核对绝对误差');
  } else if (type === 'recall') {
    assert(labels(task.points), path + ' 缺少自评要点或有重复');
  } else {
    assert(labels(options, 2), path + ' 选项不足或重复');
    assert(
      list(answer) && unique(answer) && answer.every((i) => Number.isInteger(i) && i >= 0 && i < options.length),
      path + ' 答案索引重复、越界或缺失',
    );
    if (type === 'choice') assert(answer.length === 1, path + ' 单选只接受一个答案');
    if (type === 'sequence') assert(answer.length === options.length, path + ' 排序必须包含全部选项');
  }
  if (mistakes !== undefined) {
    assert(Array.isArray(mistakes), path + ' mistakes 应为数组');
    for (const item of mistakes) {
      fields(item, ['value', 'feedback'], path);
      assert(text(item.value) && text(item.feedback), path + ' 错误值或反馈为空');
    }
    assert(unique(mistakes.map((m) => m.value)), path + ' 错误值重复');
  }
}

function check(file) {
  const course = JSON.parse(read(file));
  fields(course, ['slug', 'subject', 'title', 'description', 'materialId', 'chapters'], file);
  assert(validId(course.slug) && basename(file) === course.slug + '.json', '文件名必须与小写短横线 slug 相符');
  assert(
    text(course.subject) && text(course.title) && text(course.description) && list(course.chapters),
    '补全科目、标题、简介与章节',
  );
  if (course.materialId !== undefined) {
    const materials = JSON.parse(read(resolve(root, 'src/data/study-index.json')));
    assert(
      materials.some((m) => m.id === course.materialId && m.format === 'PDF'),
      '找不到原 PDF，请检查 materialId 和资料索引',
    );
  }
  const chapters = new Set(),
    questions = new Set();
  for (const ch of course.chapters) {
    fields(ch, ['id', 'title', 'paragraphs', 'formula', 'page', 'questions', 'split'], '章节');
    assert(validId(ch.id) && !chapters.has(ch.id), '章节 ID 无效或重复 ' + ch.id);
    chapters.add(ch.id);
    assert(
      text(ch.title) &&
        list(ch.paragraphs) &&
        ch.paragraphs.every(text) &&
        (ch.formula === undefined || text(ch.formula)),
      ch.id + ' 核对标题、正文与公式',
    );
    assert(
      ch.page === undefined || (course.materialId && Number.isInteger(ch.page) && ch.page >= 1),
      ch.id + ' 页码须为正整数且需关联 PDF',
    );
    if (ch.split !== undefined) {
      const pic = ch.split;
      fields(pic, ['title', 'labels', 'values', 'unit'], '组成图');
      assert(
        text(pic.title) &&
          text(pic.unit) &&
          labels(pic.labels, 2) &&
          pic.labels.length === 2 &&
          Array.isArray(pic.values) &&
          pic.values.length === 2 &&
          pic.values.every((n) => Number.isFinite(n) && n > 0),
        ch.id + ' 组成图需要两项正数与标签',
      );
    }
    assert(list(ch.questions) && ch.questions[0]?.priority === 3, ch.id + ' 缺少首道重点题');
    for (const q of ch.questions) {
      const path = ch.id + '/' + q?.id;
      assert(validId(q?.id) && !questions.has(q.id), path + ' 题号无效或重复');
      questions.add(q.id);
      assert(
        text(q.skill) && [1, 2, 3].includes(q.priority) && Number.isFinite(q.minutes) && q.minutes > 0,
        path + ' 核对考点、优先级与预计分钟数',
      );
      checkTask(q, path, true);
      checkTask(q.variant, path + ' 复测');
      assert(q.prompt.trim() !== q.variant.prompt.trim(), path + ' 复测题需更换问法');
    }
  }
  console.log(course.slug + '  ' + chapters.size + ' 节，' + questions.size + ' 组练习与复测');
  return course;
}

// Deliberately leave unprovided answers and explanations blank for editorial review.
function parseTask(line, at) {
  const blanks = [...line.matchAll(/\{\{([^{}]+)\}\}/g)];
  assert(blanks.length <= 1, at + ' 每道填空题只设一处空');
  if (blanks.length) {
    const [match, content] = blanks[0];
    return {
      type: 'input',
      prompt: line.replace(match, '____'),
      answer: content.split('|').map((s) => s.trim()),
      caseSensitive: true,
    };
  }
  const [prompt, ...points] = line.split('||').map((s) => s.trim());
  return { type: 'recall', prompt, points };
}
function draft(raw, slug) {
  const course = { slug, subject: '', title: '', description: '', chapters: [] };
  let chapter, question;
  for (const [index, row] of raw.split(/\r?\n/).entries()) {
    const line = row.trim();
    if (!line) continue;
    const at = '第 ' + (index + 1) + ' 行';
    if (line.startsWith('# ')) {
      assert(!course.title && !chapter, at + ' 只能有一个文档标题');
      const [first, second] = line
        .slice(2)
        .split(/\s*\|\s*(.*)$/)
        .map((s) => s.trim());
      course.subject = second ? first : '';
      course.title = second || first;
    } else if (line.startsWith('## ')) {
      const [, key, title] = line.match(/^## (?:\[([a-z0-9-]+)\] )?(.+)$/);
      chapter = { id: key || 'section-' + (course.chapters.length + 1), title, paragraphs: [], questions: [] };
      course.chapters.push(chapter);
      question = null;
    } else if (line.startsWith('### ')) {
      assert(chapter, at + ' 需先定义二级标题');
      const match = line.match(/^### \[([a-z0-9-]+)\] (.+)$/);
      assert(match, at + ' 按 ### [id] 考点名 编写');
      question = {
        id: match[1],
        skill: match[2],
        priority: chapter.questions.length ? 2 : 3,
        minutes: 1,
        hint: '',
        explanation: '',
        variant: {},
      };
      chapter.questions.push(question);
    } else if (question) {
      const match = line.match(/^([QVHE])[:：]\s*(.+)$/);
      assert(match, at + ' 题目区只接受 Q、V、H、E 行');
      const [, tag, body] = match;
      if (tag === 'Q' || tag === 'V') {
        const target = tag === 'Q' ? question : question.variant;
        assert(!target.type, at + ' 重复题干');
        Object.assign(target, parseTask(body, at));
      } else {
        const field = tag === 'H' ? 'hint' : 'explanation';
        assert(!question[field], at + ' 重复提示或解析');
        question[field] = question.variant[field] = body;
      }
    } else if (chapter) chapter.paragraphs.push(line);
    else if (course.title) course.description += (course.description ? ' ' : '') + line;
    else {
      chapter = { id: 'section-1', title: '', paragraphs: [line], questions: [] };
      course.chapters.push(chapter);
    }
  }
  return JSON.stringify(course, null, 2) + '\n';
}

const md = (value) => String(value).replace(/[\\`*_{}[\]<>|~#!]/g, '\\$&');
function answerText(task) {
  if (task.type === 'recall') return task.points.join(' ／ ');
  if (task.type === 'number')
    return task.answer + (task.tolerance ? ' ± ' + task.tolerance : '') + ' ' + (task.unit || '');
  if (task.type === 'input') return task.answer.join(' ／ ');
  return task.answer.map((i) => task.options[i]).join(task.type === 'sequence' ? ' → ' : ' ／ ');
}
function print(course) {
  const out = ['# ' + md(course.subject) + ' · ' + md(course.title), md(course.description)];
  const tests = ['# 闭卷复测'],
    key = ['# 参考答案与解析'];
  const kinds = { choice: '单选', multi: '多选', sequence: '排序', input: '填空', number: '计算', recall: '简答' };
  let n = 0;
  function exercise(task, to, label) {
    to.push(
      '**' +
        label +
        ' · ' +
        kinds[task.type] +
        '** ' +
        md(task.prompt) +
        (task.unit ? '（' + md(task.unit) + '）' : ''),
    );
    if (task.options) to.push(task.options.map((s, i) => '- （' + (i + 1) + '）' + md(s)).join('\n'));
    key.push('**' + label + '** ' + md(answerText(task)) + '　' + md(task.explanation));
  }
  for (const ch of course.chapters) {
    out.push('## ' + md(ch.title) + (ch.page ? '（原讲义第 ' + ch.page + ' 页）' : ''), ...ch.paragraphs.map(md));
    if (ch.split) {
      const { title, labels, values, unit } = ch.split;
      out.push(
        md(
          title +
            ' ' +
            (values[0] + values[1]) +
            ' ' +
            unit +
            ' = ' +
            labels.map((s, i) => s + ' ' + values[i] + ' ' + unit).join(' + '),
        ),
      );
    }
    if (ch.formula) out.push(md(ch.formula));
    for (const q of ch.questions) {
      exercise(q, out, '练 ' + ++n);
      exercise(q.variant, tests, '测 ' + n);
    }
  }
  const divider = '\n\n---\n\n';
  return [out, tests, key].map((section) => section.join('\n\n')).join(divider) + '\n';
}

const [command, file, target, ...extra] = process.argv.slice(2);
try {
  if (command === 'check' && !target) {
    const files = file
      ? [file]
      : readdirSync(courses)
          .filter((f) => f.endsWith('.json'))
          .sort()
          .map((f) => resolve(courses, f));
    assert(files.length, '没有练习文件');
    for (const f of files) {
      try {
        check(f);
      } catch (error) {
        throw Error(basename(f) + '  ' + error.message);
      }
    }
  } else if (['draft', 'print'].includes(command) && target && !extra.length) {
    const dir = realpathSync(dirname(resolve(target)));
    assert(dir !== root && !dir.startsWith(root + sep), '请输出到站点仓库之外的私人目录');
    const isDraft = command === 'draft';
    assert(
      isDraft
        ? /\.(md|txt)$/i.test(file) && target.endsWith('.json') && validId(basename(target, '.json'))
        : target.endsWith('.md'),
      '请检查输入、输出扩展名和课程 slug',
    );
    const body = isDraft ? draft(read(file), basename(target, '.json')) : print(check(file));
    writeFileSync(target, body, { flag: 'wx', mode: 0o600 });
    console.log(isDraft ? '已写入待审草稿，请核实内容后运行 check。' : '已导出讲义、复测与答案。');
  } else
    throw Error(
      '用法  node scripts/practice.mjs check [课程.json] | draft 原稿.md 课程.json | print 课程.json 讲义.md',
    );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
