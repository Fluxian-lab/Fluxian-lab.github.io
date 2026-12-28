import './admin-boundary-qa.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const dir='public/admin/resources/';
const html=fs.readFileSync(dir+'index.html','utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size,'Duplicate admin element IDs');
for(const file of fs.readdirSync(dir).filter(n=>n.endsWith('.js'))){
  const result=spawnSync(process.execPath,['--check',dir+file],{stdio:'inherit'});
  assert.equal(result.status,0,'Syntax error in '+file);
  const source=fs.readFileSync(dir+file,'utf8');
  for(const match of source.matchAll(/\$\('([a-z][a-z0-9-]*)'\)/g))assert.ok(ids.includes(match[1]),file+' references missing element '+match[1]);
}
assert.ok(!/unpkg\.com|decap-cms/i.test(fs.readFileSync('public/admin/index.html','utf8')),'Legacy external admin remains');
assert.equal(spawnSync(process.execPath,['--check','public/scripts/phase-shift.js'],{stdio:'inherit'}).status,0,'Phase shift syntax error');
assert.equal(spawnSync(process.execPath,['scripts/private-workspace-qa.mjs'],{stdio:'inherit'}).status,0,'Private workspace checks failed');
assert.equal(spawnSync(process.execPath,['scripts/study-identity-qa.mjs'],{stdio:'inherit'}).status,0,'Resource identity checks failed');
assert.equal(spawnSync(process.execPath,['scripts/riverbound-qa.mjs'],{stdio:'inherit'}).status,0,'Riverbound content checks failed');
assert.equal(spawnSync(process.execPath,['--check','scripts/admin-server.mjs'],{stdio:'inherit'}).status,0,'Admin server syntax error');
console.log('Admin script syntax and DOM contracts passed.');
