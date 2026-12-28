import { createRiverbound } from './riverbound.js';
import { legacyResourceId, newResourceId, resourceOrder, validResourceId } from './study-identity.js';
import { createContentOverview } from './content-overview.js';
import { createInbox } from './inbox.js';
import { createStudio } from './content-studio.js';
import { createDataModules } from './data-modules.js';
import { readDraft, writeDraft, clearDraft } from './draft-store.js';
const repo='Fluxian-lab/Fluxian-lab.github.io',root='public/study-materials/',manifest='study-order.json';
const $=id=>document.getElementById(id),S={token:'',head:'',tree:'',files:[],folders:[],before:[],original:'',folder:'',undo:[],redo:[],selected:new Set(),busy:false,scope:'',pending:'',lastCommit:'',conflict:false,connected:false,storageReady:false};
const ext=/\.(pdf|docx|pptx|xlsx|txt|md|zip|png|jpe?g)$/i,parent=p=>p.split('/').slice(0,-1).join('/'),name=p=>p.split('/').at(-1);
const valid=n=>Boolean(typeof n==='string'&&n&&n.length<=120&&!/^\./.test(n)&&!/[\\/:*?"<>|\x00-\x1f]/.test(n)&&!/[. ]$/.test(n)),validPath=p=>typeof p==='string'&&p.split('/').every(valid);
const say=t=>{$('status').textContent=t},order=()=>JSON.stringify(resourceOrder(S.folders,S.files,S.before,S.identityBase||{}),null,2)+'\n';
function delta(){const old=new Map(S.before.map(f=>[f.path,f.sha])),now=new Set(S.files.map(f=>f.path));return{removed:S.before.filter(f=>!now.has(f.path)),added:S.files.filter(f=>f.file||old.get(f.path)!==f.sha),sorted:(()=>{try{return order()!==S.original}catch{return true}})()}}
const dirty=()=>{const d=delta();return !!(d.removed.length||d.added.length||d.sorted)};
const level=()=>$('release-level')?.value||'L1';
const snap=()=>({files:S.files.map(f=>({...f})),folders:[...S.folders],folder:S.folder});
function save(){S.undo.push(snap());if(S.undo.length>30)S.undo.shift();S.redo=[]}
function restore(a,b){if(S.busy)return;const x=a.pop();if(x){b.push(snap());Object.assign(S,x);S.selected.clear();render()}}
function busy(v){S.busy=v;render()}
const route=p=>'/repos/'+repo+p;
async function api(path,method='GET',body){let r;try{r=await fetch('/api/github',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(120000),headers:{'Content-Type':'application/json','X-Fluxian':'1'},body:JSON.stringify({path,method,body})})}catch{throw Error('无法连接本机后台。请确认已运行 npm run admin；草稿仍保留在当前页面。')}const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'本机后台请求失败，请查看终端日志。');return data}
function ancestors(p){const a=p.split('/').filter(Boolean);for(let i=1;i<=a.length;i++){const x=a.slice(0,i).join('/');if(!S.folders.includes(x))S.folders.push(x)}}
async function remote(){const ref=await api(route('/git/ref/heads/main')),c=await api(route('/git/commits/'+ref.object.sha)),t=await api(route('/git/trees/'+c.tree.sha+'?recursive=1'));if(t.truncated)throw Error('仓库文件列表不完整，停止操作。');let meta={folders:[],files:[]};const entry=t.tree.find(x=>x.path===manifest);if(entry){const b=await api(route('/git/blobs/'+entry.sha));meta=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b.content.replace(/\s/g,'')),x=>x.charCodeAt(0))));if(!Array.isArray(meta.folders)||!Array.isArray(meta.files))throw Error('排序文件格式错误。')}const all=t.tree.filter(x=>x.type==='blob'&&x.path.startsWith(root)),scope=JSON.stringify([entry?.sha||'',...all.map(x=>[x.path,x.sha]).sort((a,b)=>a[0].localeCompare(b[0]))]);const files=all.filter(x=>validPath(x.path.slice(root.length))&&ext.test(x.path)).map(x=>({path:x.path.slice(root.length),sha:x.sha,size:x.size})),rank=new Map(meta.files.map((p,i)=>[p,i]));for(const f of files)f.id=validResourceId(meta.ids?.[f.path])?meta.ids[f.path]:await legacyResourceId(f.path);files.sort((a,b)=>(rank.get(a.path)??Infinity)-(rank.get(b.path)??Infinity)||a.path.localeCompare(b.path,'zh-CN'));return{head:ref.object.sha,tree:c.tree.sha,scope,files,identityBase:meta,folders:[...new Set(meta.folders.filter(validPath))]}}
function applyRemote(r){Object.assign(S,r,{conflict:false,pending:''});for(const p of [...S.folders])ancestors(p);for(const f of S.files)ancestors(parent(f.path));S.before=S.files.map(f=>({...f}));S.original=order();S.folder=S.folders.includes(S.folder)?S.folder:S.folders[0]||'';S.undo=[];S.redo=[];S.selected.clear();fileClipboard=null}
function draftValue(){return {version:1,scope:S.scope,head:S.head,tree:S.tree,before:S.before,original:S.original,identityBase:S.identityBase,pending:S.pending,lastCommit:S.lastCommit,...snap()}}
function validateDraft(d){if(!d||d.version!==1||typeof d.scope!=='string'||!Array.isArray(d.files)||!Array.isArray(d.folders)||!Array.isArray(d.before)||typeof d.original!=='string')throw Error('备份格式不正确');for(const x of [...d.files,...d.before])if(!validPath(x.path)||!ext.test(x.path)||(!x.file&&!/^[a-f0-9]{40}$/i.test(x.sha||'')))throw Error('备份包含无效资料路径或文件');if(d.folders.some(p=>!validPath(p)))throw Error('备份目录无效');return d}
async function hydrateDraft(d,r){validateDraft(d);for(const f of [...d.files,...d.before])if(!validResourceId(f.id))f.id=r.files.find(x=>x.path===f.path)?.id||await legacyResourceId(f.path);return d}
function restoreDraft(d,r){S.files=d.files;S.folders=d.folders;S.before=d.before;S.original=d.original;S.identityBase=d.identityBase||r.identityBase;S.scope=d.scope;S.pending=d.pending||'';S.lastCommit=d.lastCommit||'';S.folder=S.folders.includes(d.folder)?d.folder:'';S.undo=[];S.redo=[];S.selected.clear();S.conflict=r.scope!==d.scope;S.head=S.conflict?d.head:r.head;S.tree=S.conflict?d.tree:r.tree}
let persistence=Promise.resolve(),timer,saveRevision=0;
function persistNow(){clearTimeout(timer);if(!S.storageReady||!S.connected)return Promise.resolve();const revision=++saveRevision,d=dirty()||S.pending?draftValue():null;$('draft-status').textContent='正在保存本地草稿…';persistence=(d?writeDraft(d):clearDraft()).then(()=>{if(revision!==saveRevision)return;$('draft-status').textContent=d?'草稿已保存于本机 · 可刷新后恢复':'无待发布草稿'}).catch(()=>{if(revision!==saveRevision)return;$('draft-status').textContent='本地保存失败（空间不足或浏览器限制）。请保持页面打开并备份草稿。'});return persistence}
function schedulePersist(){if(!S.storageReady||!S.connected)return;clearTimeout(timer);saveRevision++;$('draft-status').textContent='正在保存本地草稿…';timer=setTimeout(()=>void persistNow(),120)}
async function load(recover=false){const r=await remote();let d=null;if(recover){try{d=await readDraft();S.storageReady=true}catch{$('draft-status').textContent='浏览器无法保存本地草稿，请使用备份功能。'}}applyRemote(r);if(d){if(d.pending&&d.pending===r.head){S.lastCommit=r.head;await clearDraft();say('已确认上次发布提交成功。')}else{restoreDraft(await hydrateDraft(d,r),r);say(S.conflict?'已恢复草稿，但远端资料发生变化，发布已暂停。':'已恢复上次未发布的草稿。')}}else say('已连接。整理完成后统一发布。');S.connected=true;$('login').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;render();if(!S.lastCommit){try{const saved=localStorage.getItem('fluxian-study-last-commit');if(/^[a-f0-9]{40}$/i.test(saved||''))S.lastCommit=saved}catch{}}if(S.lastCommit)showDeployment(S.lastCommit)}
function showDeployment(sha){S.lastCommit=sha;try{localStorage.setItem('fluxian-study-last-commit',sha)}catch{};$('deployment').hidden=false;$('commit-link').href='https://github.com/'+repo+'/commit/'+sha;$('deploy-status').textContent='已提交 '+sha.slice(0,7)+'，尚未确认上线。';void checkDeployment()}
async function checkDeployment(){const sha=S.lastCommit;if(!sha)return;try{const response=await fetch('/build-meta.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(10000)});if(response.ok){const m=await response.json();if(m.commitHash&&m.commitHash!=='unknown'&&sha.startsWith(m.commitHash)){$('deploy-status').textContent='已上线 · '+sha.slice(0,7);return}}}catch{}try{const runs=await api(route('/actions/runs?head_sha='+encodeURIComponent(sha)));const r=runs.workflow_runs?.find(x=>x.name==='Deploy to GitHub Pages');if(r){$('deploy-status').textContent=r.status==='completed'?(r.conclusion==='success'?'部署已成功，正在等待公开版本核验。':'部署未成功：'+r.conclusion+'。请查看日志；已提交资料仍在仓库。'):'已提交 · 部署 '+r.status;return}}catch{}$('deploy-status').textContent='已提交 '+sha.slice(0,7)+' · 尚未确认上线。请查看部署日志（Actions 读取权限可选）。'}
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function btn(text,fn,label){const n=el('button',text);n.type='button';n.disabled=S.busy;if(label){n.setAttribute('aria-label',label);n.title=label;n.className='mini'}n.onclick=async()=>{try{await fn()}catch(e){say(e.message)}};return n}
function reorder(list,a,b,key=x=>x){const i=list.findIndex(x=>key(x)===a),j=list.findIndex(x=>key(x)===b);if(i<0||j<0||i===j)return;save();list.splice(j,0,...list.splice(i,1));render()}
function drag(row,kind,p,fn){row.draggable=!S.busy&&!!p;row.ondragstart=e=>{e.dataTransfer.setData('application/x-fluxian-'+kind,p);e.dataTransfer.effectAllowed='move'};row.ondragover=e=>{if(!S.busy){e.preventDefault();row.dataset.drop=''}};row.ondragleave=()=>delete row.dataset.drop;row.ondrop=async e=>{e.preventDefault();e.stopPropagation();delete row.dataset.drop;if(!S.busy)try{await fn(e.dataTransfer)}catch(err){say(err.message)}}}
const visible=()=>S.files.filter(f=>parent(f.path)===S.folder&&name(f.path).toLowerCase().includes($('filter').value.toLowerCase()));
let fileClipboard=null;
function selectState(){const rows=visible(),n=rows.filter(f=>S.selected.has(f.path)).length;$('all').checked=rows.length>0&&n===rows.length;$('all').indeterminate=n>0&&n<rows.length;$('all').disabled=S.busy||!rows.length;$('selected-count').textContent='已选 '+n+' 份';$('move-selected').disabled=$('delete-selected').disabled=$('copy-selected').disabled=$('cut-selected').disabled=$('rename-selected').disabled=S.busy||!n;$('paste-selected').disabled=S.busy||!fileClipboard;$('clipboard-status').textContent=fileClipboard?(fileClipboard.cut?'剪切':'复制')+' '+fileClipboard.paths.length+' 份资料 · 选择目标目录后粘贴':''}
function render(){if($('workspace').hidden)return;$('summary').textContent=S.folders.length+' 个文件夹 · '+S.files.length+' 份资料 · '+(dirty()?'有未发布修改':'与仓库一致');$('publish').disabled=S.busy||S.conflict||!dirty();$('conflict').hidden=!S.conflict;$('backup').disabled=S.busy||!dirty();$('restore-backup').disabled=S.busy;$('undo').disabled=S.busy||!S.undo.length;$('redo').disabled=S.busy||!S.redo.length;for(const id of ['logout','reload','new-course','new-folder','pick-files','pick-folder','paste','filter','open-content'])$(id).disabled=S.busy;$('rename-folder').disabled=$('delete-folder').disabled=S.busy||!S.folder;$('breadcrumb').textContent='资料库 / '+(S.folder||'根目录');$('folder-title').textContent=name(S.folder)||'未分类资料';$('folders').replaceChildren();
function folder(p,host){const row=el('div',undefined,'row'),pick=btn((p?'▸ ':'')+(name(p)||'根目录')+' · '+S.files.filter(f=>parent(f.path)===p).length,()=>{S.folder=p;S.selected.clear();$('filter').value='';render()});pick.className='pick';pick.setAttribute('aria-pressed',String(S.folder===p));if(S.folder===p)row.dataset.active='';if(p)row.append(el('span','⠿','grip'));row.append(pick);const siblings=S.folders.filter(x=>parent(x)===parent(p)),i=siblings.indexOf(p);if(i>0)row.append(btn('↑',()=>reorder(S.folders,p,siblings[i-1]),'上移目录'));if(i>=0&&i<siblings.length-1)row.append(btn('↓',()=>reorder(S.folders,p,siblings[i+1]),'下移目录'));drag(row,'folder',p,async d=>{if(d.files.length||[...d.items].some(x=>x.kind==='file'))return dropped(d,p);const f=d.getData('application/x-fluxian-file'),x=d.getData('application/x-fluxian-folder');if(f)move(S.selected.has(f)?[...S.selected]:[f],p);else if(x&&p&&parent(x)===parent(p))reorder(S.folders,x,p)});host.append(row);const children=S.folders.filter(x=>parent(x)===p);if(children.length){const nest=el('div',undefined,p?'nested':'');for(const c of children)folder(c,nest);host.append(nest)}}
folder('',$('folders'));const all=S.files.filter(f=>parent(f.path)===S.folder),rows=visible();$('file-list').replaceChildren();if(!rows.length)$('file-list').append(el('p','暂无匹配资料，可以拖入或粘贴文件。','muted'));for(const f of rows){const row=el('div',undefined,'row file-row'),ck=el('input');ck.type='checkbox';ck.checked=S.selected.has(f.path);ck.disabled=S.busy;ck.setAttribute('aria-label','选择 '+name(f.path));row.toggleAttribute('data-selected',ck.checked);ck.onchange=()=>{if(ck.checked)S.selected.add(f.path);else S.selected.delete(f.path);row.toggleAttribute('data-selected',ck.checked);selectState()};const copy=el('div',undefined,'file-copy');copy.append(el('strong',name(f.path)),el('small',(f.file?'待上传 · ':'')+Math.ceil((f.size||0)/1024)+' KB'));const ops=el('div',undefined,'tools'),i=all.indexOf(f);if(i>0)ops.append(btn('↑',()=>reorder(S.files,f.path,all[i-1].path,x=>x.path),'上移资料'));if(i<all.length-1)ops.append(btn('↓',()=>reorder(S.files,f.path,all[i+1].path,x=>x.path),'下移资料'));ops.append(btn('历史',()=>historyFor(f.path)),btn('替换',()=>chooseReplacement(f.path)),btn('改名',()=>edit('重命名资料',name(f.path),v=>renameFile(f.path,v))),btn('移动',()=>edit('移动资料',S.folder,v=>move([f.path],v),true)),btn('删除',()=>remove([f.path])));row.append(ck,el('span','⠿','grip'),copy,ops);drag(row,'file',f.path,async d=>{const src=d.getData('application/x-fluxian-file');if(src&&parent(src)===S.folder)reorder(S.files,src,f.path,x=>x.path)});$('file-list').append(row)}selectState();schedulePersist()}
let action;function edit(title,value,fn,select=false){$('edit-title').textContent=title;$('edit-error').textContent='';$('edit-label').textContent=select?'目标目录':'名称';$('edit-value').hidden=select;$('edit-value').required=!select;$('edit-select').hidden=!select;if(select){$('edit-select').replaceChildren(...['',...S.folders].map(p=>{const o=el('option',p||'根目录');o.value=p;return o}));$('edit-select').value=value}else $('edit-value').value=value;action=()=>fn(select?$('edit-select').value:$('edit-value').value.trim());$('editor').showModal();(select?$('edit-select'):$('edit-value')).focus()}
function join(p,n){if(!valid(n))throw Error('名称不合法，请避免斜杠、特殊字符或前导点。');return p?p+'/'+n:n}
const exists=p=>S.folders.includes(p)||S.files.some(f=>f.path===p);
function newFolder(p,n){const dest=join(p,n);if(exists(dest))throw Error('名称已存在。');save();S.folders.push(dest);S.folder=dest;S.selected.clear();render()}
function renameFolder(n){const old=S.folder,dest=join(parent(old),n);if(dest===old)return;if(exists(dest))throw Error('名称已存在。');save();const rep=p=>p===old||p.startsWith(old+'/')?dest+p.slice(old.length):p;S.folders=S.folders.map(rep);S.files=S.files.map(f=>({...f,path:rep(f.path)}));S.folder=dest;S.selected.clear();render()}
function renameFile(p,n){if(!ext.test(n)||name(p).split('.').at(-1).toLowerCase()!==n.split('.').at(-1).toLowerCase())throw Error('保留原文件扩展名，避免格式与内容不一致。');const dest=join(parent(p),n);if(dest===p)return;if(exists(dest))throw Error('名称已存在。');save();S.files=S.files.map(f=>f.path===p?{...f,path:dest}:f);S.selected.clear();render()}
function move(paths,dest){if(dest&&!S.folders.includes(dest))throw Error('目标目录不存在。');const m=new Map(paths.map(p=>[p,join(dest,name(p))]).filter(([a,b])=>a!==b));if(!m.size)return;if(new Set(m.values()).size!==m.size||[...m.values()].some(exists))throw Error('目标目录有同名资料。');save();S.files=S.files.map(f=>m.has(f.path)?{...f,path:m.get(f.path)}:f);S.selected.clear();render();say('已移动 '+m.size+' 份资料。')}
function remove(paths){if(!paths.length)return;save();S.files=S.files.filter(f=>!paths.includes(f.path));S.selected.clear();render();say('已从草稿删除 '+paths.length+' 份，可撤销。')}
function copySelection(cut=false){
  const paths=visible().filter(f=>S.selected.has(f.path)).map(f=>f.path);
  if(!paths.length||S.busy)return;
  fileClipboard={cut,paths};selectState();
}
function pasteSelection(){
  if(!fileClipboard||S.busy)return;
  const {cut,paths}=fileClipboard;
  const source=paths.map(path=>S.files.find(f=>f.path===path));
  if(source.some(f=>!f)){fileClipboard=null;selectState();throw Error('剪贴板中的资料已修改或移除，请重新选择。')}
  if(cut){move(paths,S.folder);fileClipboard=null;selectState();return;}
  const names=new Set([...S.files.map(f=>f.path),...S.folders]);
  const added=source.map(f=>{
    const filename=name(f.path),dot=filename.lastIndexOf('.');
    const stem=filename.slice(0,dot),extension=filename.slice(dot);
    let candidate=join(S.folder,filename);
    let i=1;
    while(names.has(candidate)){
      const suffix=i===1?' - 副本':' - 副本 '+i;
      candidate=join(S.folder,stem.slice(0,120-extension.length-suffix.length)+suffix+extension);
      i++;
    }
    names.add(candidate);
    return {...f,path:candidate,id:newResourceId()};
  });
  save();S.files.push(...added);S.selected=new Set(added.map(f=>f.path));render();say('已复制 '+added.length+' 份资料至草稿。');
}
function batchRename(prefix){
  if(!valid(prefix))throw Error('请输入合法前缀。');
  const chosen=visible().filter(f=>S.selected.has(f.path));
  const width=Math.max(2,String(chosen.length).length);
  const mapping=new Map(chosen.map((f,i)=>[f.path,join(parent(f.path),prefix+'-'+String(i+1).padStart(width,'0')+'.'+name(f.path).split('.').at(-1))]));
  const occupied=new Set([...S.folders,...S.files.filter(f=>!mapping.has(f.path)).map(f=>f.path)]);
  if(new Set(mapping.values()).size!==mapping.size||[...mapping.values()].some(p=>occupied.has(p)))throw Error('存在重名文件或目录。');
  if(!confirm('按当前排列顺序将 '+chosen.length+' 份资料改为 '+prefix+'-01 等名称？扩展名保留；旧下载地址将保留。'))return;
  save();S.files=S.files.map(f=>mapping.has(f.path)?{...f,path:mapping.get(f.path)}:f);
  S.selected=new Set(mapping.values());render();say('批量重命名已保存至草稿，可撤销。');
}
$('copy-selected').onclick=()=>copySelection(false);
$('cut-selected').onclick=()=>copySelection(true);
$('paste-selected').onclick=()=>{try{pasteSelection()}catch(error){say(error.message)}};
$('rename-selected').onclick=()=>edit('批量重命名 · 输入统一前缀','',batchRename);
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||S.busy||$('workspace').hidden||document.querySelector('.layout').hidden||document.querySelector('dialog[open]'))return;
  if(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  const key=e.key.toLowerCase();
  if(key==='a'){e.preventDefault();S.selected=new Set(visible().map(f=>f.path));render();}
  else if((key==='c'||key==='x')&&S.selected.size){e.preventDefault();copySelection(key==='x');}
  else if(key==='v'&&fileClipboard){e.preventDefault();try{pasteSelection()}catch(error){say(error.message)}}
  else if(key==='z'){e.preventDefault();restore(S.undo,S.redo);}
  else if(key==='y'){e.preventDefault();restore(S.redo,S.undo);}
});
let replacementPath='';
function chooseReplacement(path){if(S.busy)return;replacementPath=path;const input=$('replace-file');input.accept='.'+name(path).split('.').at(-1).toLowerCase();input.value='';input.click()}
$('replace-file').onchange=async e=>{const file=e.target.files[0],path=replacementPath;replacementPath='';e.target.value='';if(!file||!path||S.busy)return;const current=S.files.find(f=>f.path===path);if(!current)return say('原资料已不存在。');const suffix=p=>name(p).split('.').at(-1).toLowerCase();if(suffix(file.name)!==suffix(path))return say('替换文件的格式必须与原资料相同。');if(!file.size||file.size>25*1024*1024)return say('文件为空或超过 25 MiB。');busy(true);try{if(suffix(path)==='pdf'&&new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')return say('文件不是有效的 PDF。');if(!confirm('替换 '+name(path)+'？原名称、排序和公开下载地址保持不变。'))return;save();S.files=S.files.map(f=>f.path===path?{...f,path,file,size:file.size}:f);say('已替换为草稿，原下载地址不变。')}catch(err){say('替换失败：'+err.message)}finally{busy(false)}};
async function add(items,folder){if(S.busy)return;busy(true);try{const accepted=[],skipped=[];for(const {file,relative} of items){const p=[folder,relative||file.name].filter(Boolean).join('/');if(!validPath(p)||!ext.test(p)||!file.size||file.size>25*1024*1024||S.folders.includes(p)||[...S.files,...accepted].some(f=>f.path.startsWith(p+'/')||p.startsWith(f.path+'/'))||accepted.some(f=>f.path===p)){skipped.push(file.name);continue}if(/\.pdf$/i.test(p)&&new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-'){skipped.push(file.name);continue}accepted.push({path:p,file,size:file.size,id:S.files.find(f=>f.path===p)?.id||newResourceId()})}const duplicates=accepted.filter(f=>S.files.some(x=>x.path===f.path));if(duplicates.length&&!confirm(duplicates.length+' 份同名文件，替换并保留下载路径？')){say('已取消本次导入。');return}if(accepted.length){save();for(const f of accepted){ancestors(parent(f.path));const i=S.files.findIndex(x=>x.path===f.path);if(i<0)S.files.push(f);else S.files[i]=f}}say('已加入草稿 '+accepted.length+' 份。'+(skipped.length?'\n跳过（重复、格式、大小、路径或 PDF 签名）：'+skipped.join('、'):''))}finally{busy(false)}}
async function dropped(d,folder){const entries=[...d.items].map(i=>i.webkitGetAsEntry?.()).filter(Boolean),fallback=[...d.files].map(file=>({file,relative:file.name})),items=[];async function walk(e,p=''){if(e.isFile){const file=await new Promise((yes,no)=>e.file(yes,no));items.push({file,relative:p+file.name})}else if(e.isDirectory){const r=e.createReader();for(;;){const batch=await new Promise((yes,no)=>r.readEntries(yes,no));if(!batch.length)break;for(const x of batch)await walk(x,p+e.name+'/')}}}for(const e of entries)await walk(e);await add(entries.length?items:fallback,folder)}
async function pasteFiles(files){if(!files.length){say('剪贴板没有可读取的文件。请从资源管理器拖入，或使用选择文件。');return}await add(files.map((file,i)=>({file,relative:file.name||'clipboard-'+Date.now()+'-'+i+'.png'})),S.folder)}
document.addEventListener('paste',async e=>{if($('workspace').hidden||S.busy||document.querySelector('dialog[open]'))return;const files=[...(e.clipboardData?.files||[])];if(files.length){e.preventDefault();await pasteFiles(files)}});
$('paste').onclick=async()=>{try{const items=await navigator.clipboard.read(),files=[];for(const item of items){for(const type of item.types){if(!['image/png','image/jpeg','application/pdf'].includes(type))continue;const b=await item.getType(type),suffix=type==='application/pdf'?'pdf':type==='image/jpeg'?'jpg':'png';files.push(new File([b],'clipboard-'+Date.now()+'-'+files.length+'.'+suffix,{type}));break}}await pasteFiles(files)}catch{say('浏览器未授权读取剪贴板，请直接 Ctrl / ⌘ + V，或使用拖拽上传。')}};
async function publish(){if(S.busy||S.conflict||!dirty()||!$('approved').checked)return;$('review').close();busy(true);let committed='';try{await persistNow();const r=await remote();if(S.pending&&r.head===S.pending){committed=r.head;applyRemote(r);showDeployment(committed);await persistNow();say('已确认此前提交成功，无需重复发布。');return}if(r.scope!==S.scope){S.conflict=true;throw Error('远端资料或排序已变更，已暂停发布。请备份草稿后重新读取。')}S.head=r.head;S.tree=r.tree;const manifestContent=order();const d=delta(),entries=d.removed.map(f=>({path:root+f.path,mode:'100644',type:'blob',sha:null}));for(const [i,f] of d.added.entries()){say('准备 '+(i+1)+' / '+d.added.length+'：'+name(f.path));let sha=f.sha;if(f.file){const bytes=new Uint8Array(await f.file.arrayBuffer());let binary='';for(let k=0;k<bytes.length;k+=16384)binary+=String.fromCharCode(...bytes.subarray(k,k+16384));sha=(await api(route('/git/blobs'),'POST',{path:root+f.path,content:btoa(binary),encoding:'base64'})).sha}entries.push({path:root+f.path,mode:'100644',type:'blob',sha})}entries.push({path:manifest,mode:'100644',type:'blob',content:manifestContent});const tree=await api(route('/git/trees'),'POST',{base_tree:S.tree,tree:entries}),c=await api(route('/git/commits'),'POST',{message:'Update study archive\n\n[FLUXIAN:'+level()+']',tree:tree.sha,parents:[S.head]});S.pending=c.sha;await persistNow();try{await api(route('/git/refs/heads/main'),'PATCH',{sha:c.sha,force:false})}catch(error){const check=await api(route('/git/ref/heads/main')).catch(()=>null);if(check?.object?.sha!==c.sha)throw error}committed=c.sha;showDeployment(committed);const updated=await remote();if(updated.head!==committed)throw Error('提交后远端又有更新，请核对。');applyRemote(updated);await persistNow();say('提交成功 '+c.sha.slice(0,7)+'。正式网站需通过部署检查后更新。')}catch(e){say((committed?'已提交但重新读取失败：':'发布未确认成功：')+e.message+'\n请核对 GitHub；草稿仍在当前页面。')}finally{busy(false)}}
$('connect').onsubmit=async e=>{e.preventDefault();if(S.busy)return;S.busy=true;$('connect-button').disabled=true;say('正在连接本机后台…');try{const r=await fetch('/api/connect',{method:'POST',headers:{'Content-Type':'application/json','X-Fluxian':'1'},body:'{}'}),info=await r.json();if(!r.ok)throw Error(info.error||'连接失败');await load(true)}catch(e){say(e.message+'\n请确认本机已安装并登录 GitHub CLI，并已运行 npm run admin。')}finally{S.busy=false;$('connect-button').disabled=false;render()}};
$('logout').onclick=async()=>{if(dirty()&&!confirm('断开授权？本地草稿保留在当前浏览器，敏感资料请先备份或清除。'))return;await persistNow();S.token='';S.connected=false;location.reload()};
$('reload').onclick=async()=>{if(dirty()&&!confirm('重新读取将丢弃本地草稿，请先备份。继续？'))return;busy(true);try{await load();await persistNow()}catch(e){say(e.message)}finally{busy(false)}};
$('undo').onclick=()=>restore(S.undo,S.redo);$('redo').onclick=()=>restore(S.redo,S.undo);
$('new-course').onclick=()=>edit('新建课程','',v=>newFolder('',v));$('new-folder').onclick=()=>edit('新建文件夹','',v=>newFolder(S.folder,v));$('rename-folder').onclick=()=>edit('重命名目录',name(S.folder),renameFolder);
$('delete-folder').onclick=()=>{const p=S.folder;if(!p||!confirm('从草稿移除该目录及所有资料？'))return;save();S.files=S.files.filter(f=>!f.path.startsWith(p+'/'));S.folders=S.folders.filter(x=>x!==p&&!x.startsWith(p+'/'));S.folder=parent(p);S.selected.clear();render()};
$('edit-form').onsubmit=e=>{e.preventDefault();try{action();$('editor').close()}catch(e){$('edit-error').textContent=e.message}};$('cancel-edit').onclick=()=>$('editor').close();
$('filter').oninput=()=>{S.selected.clear();render()};$('all').onchange=()=>{S.selected=new Set($('all').checked?visible().map(f=>f.path):[]);render()};$('move-selected').onclick=()=>edit('移动所选资料',S.folder,v=>move([...S.selected],v),true);$('delete-selected').onclick=()=>remove([...S.selected]);
$('pick-files').onclick=()=>$('files').click();$('pick-folder').onclick=()=>$('directory').click();for(const id of ['files','directory'])$(id).onchange=async e=>{const files=[...e.target.files].map(file=>({file,relative:file.webkitRelativePath||file.name}));e.target.value='';await add(files,S.folder)};
$('dropzone').ondragover=e=>{e.preventDefault();if(!S.busy)$('dropzone').dataset.drop=''};$('dropzone').ondragleave=()=>delete $('dropzone').dataset.drop;$('dropzone').ondrop=async e=>{e.preventDefault();delete $('dropzone').dataset.drop;if(!S.busy)try{await dropped(e.dataTransfer,S.folder)}catch(err){say(err.message)}};window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('drop',e=>e.preventDefault());
$('publish').onclick=()=>{const d=delta();$('review-summary').textContent=d.added.length+' 份新增或替换 · '+d.removed.length+' 份移除 · '+(d.sorted?'顺序有变':'顺序不变');$('changes').replaceChildren(...d.added.map(f=>el('li','新增/更新：'+f.path)),...d.removed.map(f=>el('li','移除：'+f.path)));$('approved').checked=false;$('confirm-publish').disabled=true;$('review').showModal()};$('approved').onchange=()=>{$('confirm-publish').disabled=!$('approved').checked};$('cancel-review').onclick=()=>$('review').close();$('confirm-publish').onclick=publish;
window.addEventListener('beforeunload',e=>{if(S.connected&&dirty()&&!$('workspace').hidden){e.preventDefault();e.returnValue=''}});window.addEventListener('keydown',e=>{if($('workspace').hidden||S.busy||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();restore(e.shiftKey?S.redo:S.undo,e.shiftKey?S.undo:S.redo)}});

$('check-deploy').onclick=checkDeployment;
async function backup(){try{const d=draftValue();d.files=await Promise.all(d.files.map(async f=>{if(!f.file)return f;const bytes=new Uint8Array(await f.file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));const {file,...rest}=f;return {...rest,content:btoa(binary),mime:file.type}}));const blob=new Blob([JSON.stringify(d)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='fluxian-draft-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say('已生成草稿备份（包含待上传文件，不含令牌）。')}catch(e){say('备份失败：'+e.message)}}
$('backup').onclick=backup;$('restore-backup').onclick=()=>$('backup-file').click();$('backup-file').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file||S.busy)return;if(dirty()&&!confirm('恢复备份会替换当前草稿，继续？'))return;busy(true);try{const d=JSON.parse(await file.text());if(!Array.isArray(d.files))throw Error('备份无效');d.files=d.files.map(f=>{if(typeof f.content!=='string')return f;const bytes=Uint8Array.from(atob(f.content),x=>x.charCodeAt(0));if(bytes.length>25*1024*1024)throw Error('备份文件过大');const {content,mime,...rest}=f;return {...rest,file:new File([bytes],name(f.path),{type:mime||'application/octet-stream'}),size:bytes.length}});validateDraft(d);const r=await remote();restoreDraft(await hydrateDraft(d,r),r);await persistNow();say(S.conflict?'备份已恢复，但远端资料已变化，暂不能直接发布。':'备份已恢复。')}catch(err){say('恢复失败：'+err.message)}finally{busy(false)}};

$('open-content').onclick=createStudio({api,route,receipt:showDeployment,level,canOpen:()=>S.connected&&!S.busy});
$('close-history').onclick=()=>$('file-history').close();
let historyRequest=0;
async function historyFor(path){
  if(S.busy||!S.connected)return;
  const dialog=$('file-history'),ticket=++historyRequest;
  $('history-path').textContent=path;$('history-status').textContent='读取仓库历史…';$('history-list').replaceChildren();dialog.showModal();
  try{
    const commits=await api(route('/commits?sha=main&per_page=15&path='+encodeURIComponent(root+path)));
    if(ticket!==historyRequest||!dialog.open)return;
    $('history-status').textContent=commits.length?'最近 '+commits.length+' 个相关提交':'暂无已提交版本';
    for(const c of commits){
      const row=el('div',undefined,'history-row');
      const copy=el('div');copy.append(el('strong',c.commit.message.split('\n')[0]),el('small',(c.commit.committer?.date||'').slice(0,10)+' · '+c.sha.slice(0,7)));
      const restoreButton=btn('恢复到草稿',async()=>{
        if(!confirm('将此提交中的文件恢复为草稿？不会立即公开。'))return;
        restoreButton.disabled=true;
        try{const commit=await api(route('/git/commits/'+c.sha)),tree=await api(route('/git/trees/'+commit.tree.sha+'?recursive=1'));
          if(tree.truncated)throw Error('历史目录不完整');
          const old=tree.tree.find(x=>x.type==='blob'&&x.path===root+path);
          if(!old||!old.size||old.size>25*1024*1024)throw Error('此版本没有可恢复的有效文件');
          if(!S.files.some(x=>x.path===path))throw Error('当前资料已不存在');
          save();S.files=S.files.map(f=>f.path===path?{...f,path,sha:old.sha,size:old.size}:f);dialog.close();render();say('已恢复历史版本到草稿，原路径不变。');
        }catch(e){$('history-status').textContent=e.message;}finally{restoreButton.disabled=false;}
      });row.append(copy,restoreButton);$('history-list').append(row);
    }
  }catch(e){if(ticket===historyRequest)$('history-status').textContent=e.message;}
}

async function adminApi(action, input = {}) {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Fluxian': '1' },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || '本机后台请求失败，请查看终端日志。');
  return data;
}

const inbox = createInbox(adminApi);
const riverbound = createRiverbound(adminApi,showDeployment);
const contentOverview = createContentOverview(adminApi);
const dataModules = createDataModules({ api, route, adminApi, level, say, onPublished: showDeployment });

async function showDashboard() {
  $('dashboard-status').textContent = '正在读取发布记录…';
  $('dashboard-list').replaceChildren();
  try {
    const { history } = await adminApi('dashboard');
    if (!history.length) {
      $('dashboard-status').textContent = '暂无发布记录。';
      return;
    }
    for (const item of history) {
      const row = el('div', undefined, 'history-row');
      const copy = el('div');
      copy.append(
        el('strong', item.state + (item.rollback ? ' · 回滚 ' + item.rollback : '')),
        el('small', (item.date || '').slice(0, 16).replace('T', ' ') + ' · ' + item.sha.slice(0, 7)),
      );
      row.append(copy);
      if (item.state === '已部署') {
        const restore = btn('恢复此版本', async () => {
          if (!confirm('将主分支恢复为该版本内容？会创建一个新的回滚提交并重新部署。')) return;
          restore.disabled = true;
          try {
            const result = await adminApi('rollback', { id: item.id });
            showDeployment(result.sha);
            $('dashboard-status').textContent = '已创建回滚提交，等待部署。';
          } catch (error) {
            $('dashboard-status').textContent = error.message;
          } finally {
            restore.disabled = false;
          }
        });
        row.append(restore);
      }
      $('dashboard-list').append(row);
    }
    $('dashboard-status').textContent = '最近 ' + history.length + ' 次发布记录。';
  } catch (error) {
    $('dashboard-status').textContent = error.message + ' 请确认 npm run admin 正在运行。';
  }
}

function showModule(name) {
  const dataModulesList = ['articles', 'settings', 'profile'];
  $('overview').hidden = name !== 'overview';
  $('riverbound-panel').hidden = name !== 'riverbound';
  if(name === 'riverbound') void riverbound.load();
  document.querySelector('.layout').hidden = name !== 'resources';
  $('data-panel').hidden = !dataModulesList.includes(name);
  for (const tab of document.querySelectorAll('[data-module]')) {
    tab.setAttribute('aria-current', String(tab.dataset.module === name));
  }
  if (name === 'overview') { void showDashboard(); void contentOverview.refresh(); void inbox.refresh(); }
  if (dataModulesList.includes(name)) void dataModules.show(name);
  if (name === 'works') {
    showModule('resources');
    $('open-content').click();
  }
}

for (const tab of document.querySelectorAll('[data-module]')) {
  tab.onclick = () => showModule(tab.dataset.module);
}

$('dashboard-refresh').onclick=()=>void showDashboard();

// Double-click launcher: if the local service is already running, skip the connect screen.
(async () => {
  try {
    const response = await fetch('/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fluxian': '1' },
      body: '{}',
    });
    if (response.ok) await load(true);
  } catch {}
})();
