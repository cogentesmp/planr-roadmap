import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

async function build(body) {
  const dir = await mkdtemp(join(tmpdir(), 'planr-validation-'));
  try {
    await mkdir(join(dir, 'scripts'));
    await copyFile(new URL('../build-data.mjs', import.meta.url), join(dir, 'scripts/build-data.mjs'));
    const item = {fieldValueByName:{name:'Todo'},content:{number:42,title:'T1.1 — Private fixture title',body,state:'OPEN',url:'https://example.test/42',labels:{nodes:[]},issueFieldValues:{nodes:[]}}};
    await writeFile(join(dir, 'mock.mjs'), `globalThis.fetch=async()=>({json:async()=>(${JSON.stringify({data:{node:{items:{nodes:[item],pageInfo:{hasNextPage:false}}}}})})});`);
    const result = spawnSync(process.execPath, ['--import',join(dir,'mock.mjs'),join(dir,'scripts/build-data.mjs')], {encoding:'utf8',env:{...process.env,GH_TOKEN:'test-only',PLANR_PASSPHRASE:'test-passphrase'}});
    let data;
    if(result.status===0) data=JSON.parse(await readFile(join(dir,'planr-activities.json'),'utf8'));
    return {...result,data};
  } finally { await rm(dir,{recursive:true,force:true}); }
}

test('valid dependencies publish without exposing task details in logs', async()=>{
  const result=await build('```planr\ndependsOn: [T1.1]\n```');
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(result.data.activities[0].dependsOn,['T1.1']);
  assert.doesNotMatch(result.stdout+result.stderr,/Private fixture title|T1\.1|#42|test-passphrase/);
});

test('invalid dependency types fail clearly before publishing', async()=>{
  for(const value of ['T1.1','true','42','[bad-id]']){
    const result=await build('```planr\ndependsOn: '+value+'\n```');
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Invalid dependsOn for T1\.1: use a list/);
    assert.doesNotMatch(result.stderr,/some is not a function/);
  }
});

test('fetch failures leave a visible error panel', async()=>{
  const html=await readFile(new URL('../../index.html',import.meta.url),'utf8');
  const fn=html.match(/  async function loadPublished\(\)\{[\s\S]*?\n  \}/)[0];
  const handler=html.match(/loadPublished\(\)\.catch\(function\(e\)\{([\s\S]*?)\n    \}\);/)[1];
  for(const fetch of [async()=>({ok:false}),async()=>{throw new Error('offline')},async()=>({ok:true,json:async()=>{throw new Error('invalid JSON')}})]){
    const message={textContent:''}; let gate;
    const ctx={fetch,console:{warn(){}},buildGate:()=>gate={querySelector:()=>message},document:{getElementById:()=>gate}};
    vm.createContext(ctx); vm.runInContext(fn,ctx);
    await ctx.loadPublished().catch(e=>{ctx.e=e;vm.runInContext(handler,ctx)});
    assert.equal(message.textContent,'Roadmap data is unavailable right now.');
  }
});
