import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {failureSummary,runChecks} from '../mcp/checks.mjs';
import {foldHeadTail,execAsync} from '../mcp/utils.mjs';
import {recallHistory} from '../mcp/memory.mjs';

test('UTF-8 budgets',()=>{
 for(const size of [20,32,319,320,2200]) {
  const s=foldHeadTail('中文🌙'.repeat(900),4,size);
  assert(Buffer.byteLength(s)<=size && !s.includes('�'));
 }
});
test('middle compiler diagnostic',()=>{
 const lines=Array.from({length:200},(_,i)=>'building '+i);
 lines[100]='error[E0042]: broken';
 assert.match(failureSummary(lines.join('\n')),/E0042/);
});
test('long command tail',async()=>{
 const r=await execAsync(process.execPath,['-e',"console.log('x'.repeat(500000)+'TAIL')"],{keepTail:true});
 assert(r.stdout.length<=262144 && r.stdout.includes('TAIL'));
});
test('compact ordering and quiet output',async()=>{
 const r=await runChecks({commands:[{command:'echo quiet123'},{command:'exit 1'}],successPreview:false});
 assert(!r.includes('quiet123') && r.indexOf('[FAIL')>=0 && r.indexOf('[FAIL')<r.indexOf('[PASS'));
});
test('history scope, compressed input, source lines',async t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'ctest-'));
 const dir=path.join(home,'sessions');
 fs.mkdirSync(dir);
 const a=path.join(dir,'a.jsonl'),b=zlib.zstdCompressSync?a+'.zst':path.join(dir,'b.jsonl');
 t.after(()=>{for(const f of [a,b])fs.unlinkSync(f);fs.rmdirSync(dir);fs.rmdirSync(home)});
 const s=JSON.stringify({type:'event_msg',payload:{message:'中文needle'}});
 fs.writeFileSync(a,'x'.repeat(262143)+'\r\n'+s);
 fs.writeFileSync(b,(zlib.zstdCompressSync ?? (x=>x))(s.replace('中文','older')));
 fs.utimesSync(b,new Date(),new Date(Date.now()-60000));
 const opts={query:'needle',codexHome:home};
 const r=await recallHistory({...opts,maxSessions:1});
 assert(r.includes('a.jsonl:2')&&!r.includes('older'));
 assert.match(await recallHistory(opts),/older/);
});
test('MCP schema and invocation',()=>{
 const input=[{id:1,method:'tools/list'},{id:2,method:'tools/call',params:{name:'run_checks',arguments:{commands:[{command:'echo hello123'}]}}}].map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n';
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))],{input,encoding:'utf8',timeout:20000});
 assert.equal(r.status,0,r.stderr);
 const rows=r.stdout.trim().split('\n').map(s=>JSON.parse(s));
 const tools=rows.find(x=>x.id===1).result.tools;
 assert(tools.find(x=>x.name==='recall_history').inputSchema.properties.maxSessions);
 assert(tools.find(x=>x.name==='run_checks').inputSchema.properties.successPreview);
 assert.match(rows.find(x=>x.id===2).result.content[0].text,/hello123/);
});
