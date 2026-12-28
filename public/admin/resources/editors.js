const names = ['zh', 'en', 'common', 'portfolio', 'admin-settings', 'articles'];
const pathOf = (name) => 'src/data/' + name + '.json';
const navIds = new Set(['home', 'resources', 'projects', 'labs']);
const themes = new Set(['dark', 'light']);

const fail = (message) => {
  throw Error(message);
};
const isText = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 5000;
const sameKeys = (value, base) =>
  value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify(Object.keys(base).sort());

function checkSiteCopy(data, base, label) {
  if (!sameKeys(data, base)) fail(`${label}的结构被修改，请保持原有字段。`);
  for (const [key, value] of Object.entries(data)) {
    const previous = base[key];
    if (typeof previous === 'string') {
      if (!isText(value)) fail(`${label}的「${key}」不能为空。`);
    } else if (Array.isArray(previous)) {
      if (!Array.isArray(value) || value.length !== previous.length) fail(`${label}的「${key}」数量不能改变。`);
    } else if (previous && typeof previous === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label}的「${key}」格式错误。`);
    }
  }
}

function checkPortfolio(data, base) {
  if (!Array.isArray(data) || data.length !== base.length) fail('作品数量不能通过后台改变。');
  data.forEach((item, index) => {
    const before = base[index];
    if (!item || item.id !== before.id || item.path !== before.path || item.group !== before.group) {
      fail('作品的标识、路径和分组必须保持不变。');
    }
    for (const lang of ['zh', 'en']) {
      const record = item[lang];
      if (!record || typeof record !== 'object' || Array.isArray(record)) fail('作品的中英文内容格式错误。');
      for (const [key, value] of Object.entries(record)) {
        if (typeof value !== 'string' || (!value.trim() && key !== 'status')) fail(`作品「${item.id}」的「${key}」不能为空。`);
      }
    }
  });
}

function checkSettings(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('站点设置格式错误。');
  if (!themes.has(data.theme)) fail('主题只能是 dark 或 light。');
  if (!Array.isArray(data.nav) || !data.nav.length || data.nav.length > 5) fail('导航需保留 1–5 个入口。');
  const seen = new Set();
  for (const item of data.nav) {
    if (!item || !navIds.has(item.id) || !isText(item.zh) || !isText(item.en)) fail('导航入口无效。');
    if (seen.has(item.id)) fail('导航入口不能重复。');
    seen.add(item.id);
  }
}

export function validateEditors(data, base) {
  if (!data || typeof data !== 'object') fail('编辑数据格式错误。');
  for (const name of names) {
    if (!Object.hasOwn(data, pathOf(name))) fail(`缺少 ${name} 数据。`);
  }
  const pick = (source, name) => source[pathOf(name)];
  checkSiteCopy(pick(data, 'zh'), pick(base, 'zh'), '中文站点');
  checkSiteCopy(pick(data, 'en'), pick(base, 'en'), '英文站点');
  checkSiteCopy(pick(data, 'common'), pick(base, 'common'), '公共资料');
  checkPortfolio(pick(data, 'portfolio'), pick(base, 'portfolio'));
  checkSettings(pick(data, 'admin-settings'));
  return data;
}
