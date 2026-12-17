import { readDraft, writeDraft, clearDraft } from './draft-store.js';
const paths = {
  articles: 'src/data/articles.json',
  settings: 'src/data/admin-settings.json',
  profile: 'src/data/common.json',
};
const titles = { articles: '文章管理', settings: '站点设置', profile: '个人档案' };
const labels = { articles: '文章', settings: '站点设置', profile: '个人档案' };
const profileFields = [
  ['email', '邮箱'],
  ['githubUser', 'GitHub 用户名'],
  ['avatar', '头像路径'],
  ['wechatPublicName', '公众号名称'],
  ['wechatPublicQr', '公众号二维码路径'],
  ['wecomQr', '企业微信二维码路径'],
];

export function createDataModules({ api, route, adminApi, level = () => 'L1', say, onPublished }) {
  const $ = (id) => document.getElementById(id);
  const state = {};
  let current = '';
  let generation = 0;

  let publishing = false;
  const draftKey = path => 'data:' + path;
  let saving = Promise.resolve();
  async function load(path) {
    const {data} = await adminApi('data');
    if (!Object.hasOwn(data, path)) throw Error('远端缺少 ' + path + '，请先发布数据文件。');
    const text = JSON.stringify(data[path], null, 2) + '\n';
    const draft=await readDraft(draftKey(path));
    state[path] = draft?.text && typeof draft.original==='string' ? {text:draft.text,original:draft.original,conflict:draft.original!==text} : {text,original:text,conflict:false};
  }

  function field(host, label, value, onChange, type = 'text') {
    const wrap = document.createElement('label');
    wrap.textContent = label;
    const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    if (type === 'textarea') input.rows = 4;
    else input.type = type;
    input.value = value;
    input.oninput = () => onChange(input.value);
    wrap.append(input);
    host.append(wrap);
    return input;
  }

  function parse(path) {
    try {
      return JSON.parse(state[path].text);
    } catch {
      return null;
    }
  }

  function sync(path, value) {
    state[path].text = JSON.stringify(value, null, 2) + '\n';
    const draft={text:state[path].text,original:state[path].original};
    saving=saving.catch(()=>{}).then(()=>draft.text===draft.original?clearDraft(draftKey(path)):writeDraft(draft,draftKey(path))).catch(e=>say('草稿保存失败：'+e.message));
    update();
  }

  function renderArticles(host, path, ticket) {
    import('./articles.js').then(({ renderArticles: render }) => {
      if (ticket !== generation) return;
      const data = parse(path);
      if (!Array.isArray(data)) {
        host.textContent = '文章清单格式错误，请先修复 src/data/articles.json。';
        return;
      }
      render(host, {
        data: { [path]: data },
        changed: () => sync(path, data),
      });
    });
  }

  function renderSettings(host, path) {
    const data = parse(path);
    if (!data || !Array.isArray(data.nav)) {
      host.textContent = '站点设置格式错误，请先修复 src/data/admin-settings.json。';
      return;
    }
    const themeWrap = document.createElement('label');
    themeWrap.textContent = '默认主题';
    const theme = document.createElement('select');
    for (const value of ['dark', 'light']) theme.add(new Option(value, value));
    theme.value = data.theme;
    theme.onchange = () => {
      data.theme = theme.value;
      sync(path, data);
    };
    themeWrap.append(theme);
    host.append(themeWrap);
    const list = document.createElement('div');
    list.className = 'data-nav';
    data.nav.forEach((item) => {
      const row = document.createElement('fieldset');
      row.append(Object.assign(document.createElement('legend'), { textContent: item.id }));
      field(row, '中文', item.zh, (value) => {
        item.zh = value;
        sync(path, data);
      });
      field(row, 'English', item.en, (value) => {
        item.en = value;
        sync(path, data);
      });
      list.append(row);
    });
    host.append(list);
  }

  function renderProfile(host, path) {
    const data = parse(path);
    if (!data || !data.person) {
      host.textContent = '公共资料格式错误，请先修复 src/data/common.json。';
      return;
    }
    for (const [key, label] of profileFields) {
      field(host, label, data.person[key] || '', (value) => {
        data.person[key] = value;
        sync(path, data);
      });
    }
  }

  async function show(kind) {
    const ticket = ++generation;
    current = kind;
    const path = paths[kind];
    $('data-title').textContent = titles[kind];
    const host = $('data-host');
    host.replaceChildren();
    $('data-status').textContent = '正在读取…';
    try {
      if (!state[path]) await load(path);
    } catch (error) {
      if (ticket === generation) $('data-status').textContent = error.message;
      return;
    }
    if (ticket !== generation) return;
    if (kind === 'articles') renderArticles(host, path, ticket);
    else if (kind === 'settings') renderSettings(host, path);
    else renderProfile(host, path);
    update();
  }

  function update() {
    const dirty = Object.entries(state).filter(([, value]) => value.text !== value.original);
    const conflicts=dirty.filter(([,value])=>value.conflict);
    $('data-publish').disabled = publishing || !dirty.length || Boolean(conflicts.length);
    $('data-discard').disabled = publishing || !state[paths[current]];
    $('data-copy-draft').disabled = !state[paths[current]];
    $('data-status').textContent = conflicts.length?'远端存在冲突，本机草稿已保留；请备份后重新读取合并。':dirty.length?'有 '+dirty.length+' 项本机草稿待发布':'没有未发布修改';
  }

  async function publish() {
    const dirty=Object.entries(state).filter(([,value])=>value.text!==value.original);
    if(publishing||!dirty.length||dirty.some(([,value])=>value.conflict))return;
    publishing=true;update();
    const sent=dirty.map(([path,value])=>({path,text:value.text,original:value.original}));
    $('data-status').textContent='正在发布…';
    try{
      await saving;
      const result=await adminApi('dataupdate',{changes:sent,level:level()});
      for(const change of sent){
        const value=state[change.path];value.original=change.text;value.conflict=false;
        await saving;
        if(value.text===change.text)await clearDraft(draftKey(change.path));
        else await writeDraft({text:value.text,original:value.original},draftKey(change.path));
      }
      onPublished(result.sha);
      update();$('data-status').textContent='已提交，等待部署检查。';
    }catch(error){
      $('data-status').textContent=error.message;
      say(error.message);
      if(/远端/.test(error.message))for(const [,value] of dirty)value.conflict=true;
    }finally{publishing=false;$('data-publish').disabled=!Object.values(state).some(value=>value.text!==value.original)||Object.values(state).some(value=>value.conflict);$('data-discard').disabled=false;}
  }
  $('data-discard').onclick=async()=>{
    if(publishing||!current||!confirm('放弃此模块的本机草稿，重新读取远端内容？'))return;
    try{await saving;const path=paths[current];await clearDraft(draftKey(path));delete state[path];await show(current);}
    catch(error){say(error.message);}
  };
  $('data-copy-draft').onclick=async()=>{
    const value=state[paths[current]];
    if(!value)return;
    try{await navigator.clipboard.writeText(value.text);say('已复制当前模块草稿 JSON。');}
    catch{const url=URL.createObjectURL(new Blob([value.text],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='fluxian-'+current+'-draft.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  };
  $('data-publish').onclick = publish;
  return { show };
}
