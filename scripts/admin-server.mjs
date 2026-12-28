import { editorGateway, adminHeaders } from './lib/admin-boundary.mjs';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { micromark } from 'micromark';
import { format } from 'prettier';
import { createHash } from 'node:crypto';
import { resourceOrder, validResourceId } from '../public/admin/resources/study-identity.js';
import { createPrivateWorkspace } from './lib/private-workspace.mjs';
import { validateRiverbound } from '../src/lib/riverbound-schema.mjs';
import { validateArticles } from '../src/lib/article-schema.mjs';
import { validateEditors } from '../public/admin/resources/editors.js';

const repo = 'repos/Fluxian-lab/Fluxian-lab.github.io';
// Defaults to main; set FLUXIAN_ADMIN_BRANCH only for a rehearsal against a feature branch.
const branch = process.env.FLUXIAN_ADMIN_BRANCH || 'main';
const root = 'public/study-materials/';
const keys = ['zh','en','common','portfolio','admin-settings','articles'].map(k=>'src/data/'+k+'.json');
const orderPath = 'study-order.json';
const dataKey = keys.at(-1);
const validSha = s => /^[a-f0-9]{40}$/.test(s);
const validPath = p => typeof p==='string' && p.split('/').every(n => n && n.length<=120 && !/^\.\s*|[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(n));
const study = p => validPath(p) && /\.(pdf|docx|pptx|xlsx|txt|md|zip|png|jpe?g)$/i.test(p);
function requireValid(ok,message='请求格式有误'){ if(!ok)throw new Error(message) }

// Use the pre-authenticated CLI. The browser never receives a GitHub credential or a general API proxy.
function gh(path,body,method='POST'){
  const args = ['api',path,...(body?['--method',method,'--input','-']:[])];
  return new Promise((yes,no)=>{
    const proc=spawn('gh',args,{windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
    let out='',err='';
    proc.stdout.setEncoding('utf8').on('data',s=>out+=s);
    proc.stderr.on('data',s=>err+=s);
    proc.on('error',()=>no(Error('请先安装并登录 GitHub CLI。')));
    proc.stdin.on('error',()=>{});
    proc.stdin.end(body?JSON.stringify(body):undefined);
    proc.on('close',code=>{
      if(code) return no(Error(/401|403/.test(err)?'GitHub 授权不足或已过期，请检查本机登录。':/409|422/.test(err)?'远端版本已更新，请保留草稿并重新读取。':'GitHub 请求失败，请检查网络和授权。'));
      try{yes(out?JSON.parse(out):{})}catch{no(Error('GitHub 响应无法解析。'))}
    });
  });
}
const api=(path,body,method)=>gh(repo+path,body,method);
const main=async()=> (await api('/git/ref/heads/'+branch)).object.sha;
const treeAt=async head=>{
  const commit=await api('/git/commits/'+head);
  const tree=await api('/git/trees/'+commit.tree.sha+'?recursive=1');
  requireValid(!tree.truncated,'远端目录不完整，已暂停发布。');
  return tree;
};
const readJSON=async sha=>JSON.parse(Buffer.from((await api('/git/blobs/'+sha)).content,'base64').toString('utf8'));
async function snapshot(){
  const head=await main(), tree=await treeAt(head);
  const files=tree.tree.filter(e=>e.type==='blob'&&e.path.startsWith(root)&&study(e.path.slice(root.length))).map(e=>({path:e.path.slice(root.length),sha:e.sha,size:e.size}));
  const values = await Promise.all([...keys,orderPath].map(async path=>{
    const entry=tree.tree.find(e=>e.path===path);
    requireValid(entry,'主分支缺少 '+path+'，请检查网站版本。');
    return [path,await readJSON(entry.sha)];
  }));
  const [ ,order]=values.pop();
  return {head,tree:tree.sha,files,order,data:Object.fromEntries(values)};
}
function checkText(text){
  requireValid(!/(?:github_pat_[\w]{35,}|gh[pousr]_[\w]{30,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{32,})/.test(text),'内容疑似包含密钥，已停止提交。');
}
export function checkFile(path,content){
  const cover=/^public\/assets\/project-covers\/[a-z0-9-]+\.(png|jpg|webp)$/.test(path);
  requireValid(cover||path==='public/assets/resume/profile.pdf'||(path.startsWith(root)&&study(path.slice(root.length))),'不允许写入该文件。');
  const b=Buffer.from(content,'base64');
  requireValid(b.length>0&&b.length<=(cover?10:25)*1024*1024,'附件为空或过大。');
  const ext=extname(path).toLowerCase();
  const magic={'.pdf':'255044462d','.png':'89504e470d0a1a0a','.jpg':'ffd8ff','.jpeg':'ffd8ff','.webp':'52494646','.docx':'504b','.pptx':'504b','.xlsx':'504b','.zip':'504b'}[ext];
  if(magic) requireValid(b.subarray(0,8).toString('hex').startsWith(magic)&&(ext!=='.webp'||b.toString('ascii',8,12)==='WEBP'),'附件内容与扩展名不符。');
  else checkText(b.toString());
}
export async function makeChanges(input,base,readHistorical){
  requireValid(input.head===base.head,'远端已更新，草稿仍在本机。请重新读取后合并。');
  const {data,files,folders,uploads,message,level}=input;
  requireValid(Object.keys(data).length===keys.length&&keys.every(k=>Object.hasOwn(data,k)),'编辑数据不完整。');
  validateEditors(data,base.data);
  validateArticles(data[dataKey]);
  requireValid(['L1','L2','L3'].includes(level)&&typeof message==='string'&&message.trim()&&message.length<=160&&!/[\r\n]|\[skip ci\]|\[ci skip\]|\[no ci\]|\[skip actions\]|\[actions skip\]/i.test(message),'请检查发布说明和发布级别。');
  checkText(message);
  requireValid(Array.isArray(files)&&Array.isArray(folders)&&folders.every(validPath)&&files.every(f=>study(f.path)),'资料路径无效。');
  const legacyId=path=>'study-'+createHash('sha256').update(path).digest('hex').slice(0,16);
  const before=base.files.map(f=>({...f,id:base.order.ids?.[f.path]||legacyId(f.path)}));
  const identified=files.map(f=>({...f,id:validResourceId(f.id)?f.id:before.find(b=>b.path===f.path)?.id||legacyId(f.path)}));
  const order=resourceOrder(folders,identified,before,base.order);
  const paths=new Set([...folders,...order.files]);
  requireValid(paths.size===folders.length+files.length,'目录或文件重名。');
  const previous=new Map(base.files.map(f=>[f.path,f.sha]));
  const original=new Set(previous.values());
  const changes=[];
  for(const path of [...keys,orderPath]){
    const value=path===orderPath?order:data[path], before=path===orderPath?base.order:base.data[path];
    if(JSON.stringify(value)===JSON.stringify(before))continue;
    const content=await format(JSON.stringify(value),{parser:'json',printWidth:100});
    checkText(content);
    changes.push({path,content});
  }
  for(const path of previous.keys())if(!order.files.includes(path))changes.push({path:root+path,sha:null});
  for(const f of files){
    const path=root+f.path;
    if(Object.hasOwn(uploads,path))continue;
    if(!original.has(f.sha)){
      requireValid(validSha(f.history)&&validSha(f.sha),'资料缺少有效版本。');
      const old=await readHistorical(f.history);
      requireValid(old.tree.some(e=>e.path===path&&e.sha===f.sha&&e.type==='blob'),'未找到该资料的历史版本。');
    }
    if(f.sha!==previous.get(f.path))changes.push({path,sha:f.sha});
  }
  for(const [path,content] of Object.entries(uploads)){
    checkFile(path,content);
    if(path.startsWith(root))requireValid(order.files.includes(path.slice(root.length)));
    changes.push({path,upload:content});
  }
  requireValid(changes.length,'没有待发布的修改。');
  return changes;
}
async function publish(input){
  const base=await snapshot();
  const changes=await makeChanges(input,base,treeAt);
  const tree=[];
  for(const {path,upload,...value} of changes){
    if(upload)value.sha=(await api('/git/blobs',{content:upload,encoding:'base64'})).sha;
    tree.push({path,mode:'100644',type:'blob',...value});
  }
  const result=await api('/git/trees',{base_tree:base.tree,tree});
  requireValid(result.sha!==base.tree,'内容与仓库一致，无需发布。');
  const commit=await api('/git/commits',{message:input.message.trim()+'\n\n[FLUXIAN:'+input.level+']',tree:result.sha,parents:[base.head]});
  try{await api('/git/refs/heads/'+branch,{sha:commit.sha,force:false},'PATCH')}
  catch(error){if(await main()!==commit.sha)throw error}
  return {sha:commit.sha};
}

const workflow='/actions/workflows/deploy.yml';
async function dashboard(){
  const [runs,commits]=await Promise.all([api(workflow+'/runs?branch='+branch+'&per_page=15'),api('/commits?sha='+branch+'&per_page=5')]);
  const history=[];
  for(const r of runs.workflow_runs.filter(r=>r.event!=='schedule').slice(0,10)){
    const rollback=r.display_title.match(/^rollback:(\d+)$/)?.[1];
    let state='发布中';
    if(r.status==='completed'){
      if(r.conclusion==='cancelled')state='已取消';
      else{
        const jobs=(await api('/actions/runs/'+r.id+'/jobs')).jobs;
        const passed=name=>jobs.some(j=>j.name===name&&j.conclusion==='success');
        const step=jobs.flatMap(j=>j.steps??[]).find(s=>s.conclusion==='failure')?.name||'';
        const reason=/install|dependenc|npm ci/i.test(step)?'依赖安装失败':/deploy/i.test(step)?'Pages 部署失败':/permission|secret|security/i.test(step)?'权限或敏感信息检查失败':/test|check|qa/i.test(step)?'质量检查失败':'构建或发布失败';
        state=passed('deploy')?'已部署':passed('preview')?'待确认':reason+(step?' · '+step:'');
      }
    }
    history.push({id:r.id,sha:r.head_sha,state,rollback,date:r.created_at,url:r.html_url});
    if(history.filter(r=>r.state==='已部署').length>=2&&history.length>=4)break;
  }
  return {history,commits:commits.map(c=>({sha:c.sha,title:c.commit.message.split('\n')[0],url:c.html_url}))};
}
const workspace = createPrivateWorkspace();
const galleryManifest='src/data/riverbound.json';
const galleryRoot='public/assets/riverbound/';
async function gallerySnapshot(){
  const head=await main(),tree=await treeAt(head);
  const entry=tree.tree.find(e=>e.path===galleryManifest);
  requireValid(entry,'仓库缺少川行清单。');
  return {head,tree,revision:entry.sha,rows:validateRiverbound(await readJSON(entry.sha))};
}
async function galleryPublish(input){
  requireValid(input.privacyReviewed===true,'请确认本地成品已完成隐私和版权检查。');
  const base=await gallerySnapshot();
  requireValid(input.revision===base.revision,'远端川行专题已改变，请保留草稿后重新读取。');
  const rows=validateRiverbound(input.rows);
  const assets=new Set(rows.flatMap(r=>r.photos.map(p=>'public'+p.src)));
  const uploads=input.uploads||{};
  const entries=[];
  for(const [path,content] of Object.entries(uploads)){
    requireValid(assets.has(path)&&path.startsWith(galleryRoot)&&typeof content==='string','照片未被专题引用或路径不合法。');
    const bytes=Buffer.from(content,'base64');
    requireValid(bytes.length>0&&bytes.length<=25*1024*1024,'成品照片不能超过25 MiB。');
    const ext=extname(path),hash=createHash('sha256').update(bytes).digest('hex');
    requireValid(path===galleryRoot+hash+ext,'照片内容哈希不匹配。');
    const magic=bytes.subarray(0,8).toString('hex');
    requireValid(ext==='.jpg'&&magic.startsWith('ffd8ff')||ext==='.png'&&magic==='89504e470d0a1a0a'||ext==='.webp'&&magic.startsWith('52494646')&&bytes.toString('ascii',8,12)==='WEBP','成品图片格式无效。');
    if(!base.tree.tree.some(e=>e.path===path&&e.type==='blob')){
      entries.push({path,mode:'100644',type:'blob',sha:(await api('/git/blobs',{content,encoding:'base64'})).sha});
    }
  }
  for(const path of assets)requireValid(Object.hasOwn(uploads,path)||base.tree.tree.some(e=>e.path===path&&e.type==='blob'),'专题引用了不存在的照片。');
  for(const entry of base.tree.tree.filter(e=>e.type==='blob'&&e.path.startsWith(galleryRoot)&&/\.(jpg|png|webp)$/.test(e.path))){
    if(!assets.has(entry.path))entries.push({path:entry.path,mode:'100644',type:'blob',sha:null});
  }
  const content=await format(JSON.stringify(rows),{parser:'json',printWidth:100});
  checkText(content);
  entries.push({path:galleryManifest,mode:'100644',type:'blob',content});
  requireValid(await main()===base.head,'发布期间远端已更新，已停止。');
  const tree=await api('/git/trees',{base_tree:base.tree.sha,tree:entries});
  requireValid(tree.sha!==base.tree.sha,'没有待发布的修改。');
  const commit=await api('/git/commits',{message:'Update Riverbound collections\n\n[FLUXIAN:L3]',tree:tree.sha,parents:[base.head]});
  await api('/git/refs/heads/'+branch,{sha:commit.sha,force:false},'PATCH');
  return {sha:commit.sha};
}
async function publishDataModules(input){
  const allowed=new Set(['src/data/articles.json','src/data/admin-settings.json','src/data/common.json']);
  const changes=input.changes;
  requireValid(Array.isArray(changes)&&changes.length>0&&changes.length<=allowed.size&&new Set(changes.map(c=>c.path)).size===changes.length,'内容编辑清单无效。');
  const base=await snapshot();
  const data=structuredClone(base.data);
  for(const change of changes){
    requireValid(allowed.has(change.path)&&typeof change.original==='string'&&typeof change.text==='string','内容编辑路径无效。');
    requireValid(JSON.stringify(JSON.parse(change.original))===JSON.stringify(base.data[change.path]),'远端内容已更新，请保留本地草稿后重新合并。');
    checkText(change.text);
    data[change.path]=JSON.parse(change.text);
  }
  validateEditors(data,base.data);validateArticles(data[dataKey]);
  const entries=[];
  for(const change of changes){
    if(JSON.stringify(data[change.path])===JSON.stringify(base.data[change.path]))continue;
    entries.push({path:change.path,mode:'100644',type:'blob',content:await format(JSON.stringify(data[change.path]),{parser:'json',printWidth:100})});
  }
  requireValid(entries.length,'没有待发布修改。');
  requireValid(await main()===base.head,'发布期间仓库已更新，草稿保留。');
  const result=await api('/git/trees',{base_tree:base.tree,tree:entries});
  const level=['L1','L2','L3'].includes(input.level)?input.level:'L3';
  const commit=await api('/git/commits',{message:'Update public content\n\n[FLUXIAN:'+level+']',tree:result.sha,parents:[base.head]});
  await api('/git/refs/heads/'+branch,{sha:commit.sha,force:false},'PATCH');
  return {sha:commit.sha};
}
const editorRequest=editorGateway({api,repo,branch,study,checkText,checkFile,validateEditors,snapshot});
let ownerUntil=0;
async function verifyOwner(){
  if(Date.now()<ownerUntil)return;
  const [user,info]=await Promise.all([gh('user'),gh(repo)]);
  requireValid(user.login.toLowerCase()==='fluxian-lab'&&info.permissions?.push,'仅允许站点所有者通过 GitHub CLI 连接。');
  ownerUntil=Date.now()+30000;
}
async function handle(action,input){
  await verifyOwner();
  if(action==='gallerylist'){const {head,revision,rows}=await gallerySnapshot();return {head,revision,rows};}
  if(action==='galleryasset'){
    const current=await gallerySnapshot();
    requireValid(typeof input.src==='string'&&current.rows.some(r=>r.photos.some(p=>p.src===input.src)),'未找到已保存照片。');
    const entry=current.tree.tree.find(e=>e.path==='public'+input.src&&e.type==='blob');
    requireValid(entry&&entry.size<=25*1024*1024,'照片缺失或超出预览限制。');
    const blob=await api('/git/blobs/'+entry.sha);
    return {content:blob.content.replace(/\s/g,''),mime:input.src.endsWith('.jpg')?'image/jpeg':input.src.endsWith('.png')?'image/png':'image/webp'};
  }
  if(action==='dataupdate')return publishDataModules(input);
  if(action==='gallerypublish')return galleryPublish(input);
  if(action==='inboxlist') return {items:await workspace.list()};
  if(action==='inboxadd') return workspace.add(input);
  if(action==='inboxupdate') return workspace.update(input);
  if(action==='inboxread') return workspace.read(input);
  if(action==='contentoverview'){
    const current=await snapshot();
    const projects=current.data['src/data/portfolio.json'];
    const articles=current.data['src/data/articles.json'];
    const tree=await treeAt(current.head);
    const galleryEntry=tree.tree.find(e=>e.path===galleryManifest);
    const gallery=galleryEntry?validateRiverbound(await readJSON(galleryEntry.sha)):[];
    return {head:current.head,items:[
      ...gallery.map(r=>({type:'riverbound',title:r.title,detail:r.date+' · '+r.photos.length+' 张',path:'/riverbound/'+r.slug+'/'})),
      ...projects.map(p=>({type:'project',title:p.zh.title,detail:p.en.title,path:p.path})),
      ...articles.map(a=>({type:'article',title:a.title,detail:a.date,path:'/articles/'+a.slug+'/'})),
      ...current.files.map(f=>({type:'resource',title:f.path.split('/').pop(),detail:f.path,path:'/study-materials/'+f.path.split('/').map(encodeURIComponent).join('/')})),
    ]};
  }
  if(action==='connect')return snapshot();
  if(action==='markdown'){
    requireValid(typeof input.body==='string'&&input.body.length<=500000);
    return {html:micromark(input.body)};
  }
  if(action==='history'){
    requireValid(study(input.path));
    return api('/commits?sha='+branch+'&per_page=15&path='+encodeURIComponent(root+input.path));
  }
  if(action==='version'){
    requireValid(validSha(input.sha)&&study(input.path));
    const old=(await treeAt(input.sha)).tree.find(e=>e.path===root+input.path&&e.type==='blob');
    requireValid(old,'此版本没有可恢复的文件。');
    return old;
  }
  if(action==='github')return editorRequest(input);
  if(action==='data'){
    const current=await snapshot();
    return {head:current.head,data:current.data,order:current.order};
  }
  if(action==='publish')return publish(input);
  if(action==='dashboard')return dashboard();
  if(action==='rollback'){
    const {history}=await dashboard();
    const target=history.find(item=>item.id===input.id&&item.state==='已部署');
    requireValid(target,'只能恢复已验证上线的版本。');
    const head=await main();
    requireValid(target.sha!==head,'当前已经是该版本。');
    const previous=await treeAt(target.sha);
    const commit=await api('/git/commits',{message:'rollback:'+target.id,tree:previous.sha,parents:[head]});
    try{await api('/git/refs/heads/'+branch,{sha:commit.sha,force:false},'PATCH')}catch(error){if(await main()!==commit.sha)throw error}
    return {sha:commit.sha};
  }
  throw Error('未知请求。');
}
export function createAdminServer(port,handler=handle){
  const privateHost=process.env.FLUXIAN_TAILSCALE_HOST, owner=process.env.FLUXIAN_TAILSCALE_USER;
  return http.createServer({headersTimeout:15000,requestTimeout:120000},async(req,res)=>{
    const local='127.0.0.1:'+(port||req.socket.localPort);
    for(const [key,value] of Object.entries(adminHeaders))res.setHeader(key,value);
    const host=req.headers.host;
    const privateAccess=privateHost&&owner&&host===privateHost&&host.endsWith('.ts.net')&&req.headers['tailscale-user-login']===owner;
    if(!(host===local&&!req.headers['x-forwarded-for']&&!req.headers['x-forwarded-host']||privateAccess)){res.writeHead(403);return res.end()}
    const path=req.url.split('?')[0];
    if(req.method==='POST'){
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if((req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')||req.headers.origin!==(privateAccess?'https://':'http://')+host||req.headers['x-fluxian']!=='1'||req.headers['content-type']!=='application/json'||!/^\/api\/[a-z]+$/.test(path)){res.writeHead(403);return res.end()}
      try{
        const max=/^\/api\/(github|publish|gallerypublish|inboxadd)$/.test(path)?128*1024*1024:4*1024*1024;
        if(Number(req.headers['content-length'])>max){res.writeHead(413);return res.end()}
        let size=0;
        const chunks=[];
        for await(const b of req){size+=b.length;requireValid(size<=max,'本次附件太多，请分批发布。');chunks.push(b)}
        const result=await handler(path.slice(5),JSON.parse(Buffer.concat(chunks).toString()));
        return res.end(JSON.stringify(result));
      }catch(e){res.statusCode=400;return res.end(JSON.stringify({error:e.message}))}
    }
    if(req.method!=='GET'){res.writeHead(405,{Allow:'GET, POST'});return res.end()}
    if(path==='/'||path==='/admin/'||path==='/admin'){res.writeHead(302,{location:'/admin/resources/'});return res.end()}
    const file=path==='/admin/resources/'?path+'index.html':path;
    if(req.method==='GET'&&/^\/(admin\/resources\/[\w-]+\.(html|css|js)|styles\/[\w-]+\.css|assets\/brand\/favicon\.svg|assets\/fonts\/[\w/-]+\.(woff2|css))$/.test(file)){
      try{
        const bytes=await readFile(resolve('public'+file));
        res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'})[extname(file)]);
        return res.end(bytes);
      }catch{}
    }
    res.writeHead(404);res.end();
  });
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const url='http://127.0.0.1:4317/admin/';
  createAdminServer(4317).listen(4317,'127.0.0.1',()=>{
    console.log('FLUXIAN · '+url);
    // Double-click launcher: open the browser only once the server is listening.
    if(process.env.FLUXIAN_OPEN==='1'&&process.platform==='win32'){
      spawn('cmd',['/c','start','',url],{windowsHide:true,detached:true,stdio:'ignore'}).unref();
    }
  });
}
