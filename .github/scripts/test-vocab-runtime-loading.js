const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'../..'),code=fs.readFileSync(path.join(ROOT,'data/vocab-memory-feedback.js'),'utf8');
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
function harness(){
 const calls=[],pending=new Map(),cache=new Map(),events={},status={},timers=[];let inits=0;
 const window={__masterTop1000WeakMergeLoaded:true,addEventListener:(name,f)=>events[name]=f,
 SiteResources:{script(url){
   if(cache.has(url))return cache.get(url);
   calls.push(url);const p=new Promise((resolve,reject)=>pending.set(url,{resolve,reject})).catch(e=>{cache.delete(url);throw e});cache.set(url,p);return p;
 }}};
 const doc={readyState:'loading',getElementById:()=>status};
 vm.runInNewContext(code,{window,document:doc,setTimeout:f=>timers.push(f),console:{warn(){},error(){}}});
 function finish(file,ok=true){const url=[...pending.keys()].find(k=>k.includes(file));assert(url,'pending '+file);const req=pending.get(url);pending.delete(url);if(ok){if(file.includes('vocab-controller'))window.VocabController={init:async()=>{inits++}};req.resolve()}else req.reject(Error('network'));}
 function startup(){events.load();timers.shift()()}
 return{window,calls,finish,startup,status,inits:()=>inits}
}
(async()=>{
 const a=harness();assert.equal(a.calls.length,0);a.startup();
 assert.equal(a.calls.length,2);assert(a.calls[0].includes('weakness-sync-client'));assert(a.calls[1].includes('bipa-json-loader'));
 const task=a.window.ensureVocabRuntime();assert.strictEqual(task,a.window.ensureVocabRuntime());a.finish('bipa-json-loader',false);
 a.finish('weakness-sync-client');await assert.rejects(task,/network/);assert.equal(a.inits(),0);assert.match(a.status.textContent,/加载失败/);
 const retry=a.window.ensureVocabRuntime();
 for(const f of ['bipa-json-loader','vocab-controller','vocab-unified-renderer','vocab-bipa-toolbar','vocab-unified-ui-guard','vocab-flip-content-fix']){a.finish(f);await tick()}
 await retry;assert.equal(a.inits(),1);assert.equal(a.calls.filter(x=>x.includes('weakness-sync-client')).length,1);
 const b=harness();b.startup();const runtime=b.window.ensureVocabRuntime();b.finish('weakness-sync-client',false);
 for(const f of ['bipa-json-loader','vocab-controller','vocab-unified-renderer','vocab-bipa-toolbar','vocab-unified-ui-guard','vocab-flip-content-fix']){b.finish(f);await tick()}
 await runtime;assert.equal(b.inits(),1,'sync failure cannot block vocabulary UI');
 console.log('Independent sync and vocabulary runtime tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
