const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'../..'),code=fs.readFileSync(path.join(ROOT,'data/vocab-memory-feedback.js'),'utf8');
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
const ui=['vocab-unified-renderer','vocab-bipa-toolbar','vocab-unified-ui-guard','vocab-flip-content-fix'];
function harness(){
 const preloads=[],calls=[],pending=new Map(),cache=new Map(),events={},status={},timers=[],retry={};let inits=0,active=false;
 const page={classList:{contains:()=>active}},box={innerHTML:'',querySelector:()=>retry};
 const window={__masterTop1000WeakMergeLoaded:true,addEventListener:(name,f)=>events[name]=f,
 SiteResources:{preloadScripts(urls){preloads.push(...urls)},script(url){
   if(cache.has(url))return cache.get(url);
   calls.push(url);const p=new Promise((resolve,reject)=>pending.set(url,{resolve,reject})).catch(e=>{cache.delete(url);throw e});cache.set(url,p);return p;
 }}};
 const doc={readyState:'loading',getElementById:id=>id==='vocab'?page:id==='vocabBox'?box:status};
 vm.runInNewContext(code,{window,document:doc,setTimeout:f=>timers.push(f),console:{warn(){},error(){}}});
 function finish(file,ok=true){const url=[...pending.keys()].find(k=>k.includes(file));assert(url,'pending '+file);const req=pending.get(url);pending.delete(url);if(ok){if(file.includes('vocab-controller'))window.VocabController={init:async()=>{inits++}};req.resolve()}else req.reject(Error('network'));}
 function startup(){events.load();timers.shift()()}
 return{window,calls,preloads,finish,startup,status,box,retry,setActive:v=>active=v,inits:()=>inits}
}
// Execute the actual controller loader in a browser-like script harness without
// starting the rest of its UI. Each source is independently loaded and validated.
function controllerHarness(parts){
 const controller=fs.readFileSync(path.join(ROOT,'data/vocab-controller-20260917.js'),'utf8')
   .replace('  function bipaCounts(){','  window.testLoadSeedSources=ensureMasterData;\n  function bipaCounts(){');
 let part=0;
 const window={MASTER_VOCAB_DB:[['partial-old','旧']],addEventListener(){}};
 const document={readyState:'loading',createElement(){return {}},head:{appendChild(script){
   const chunk=parts[part++%parts.length];
   if(chunk===null){script.onerror();return}
   window.MASTER_VOCAB_DB=window.MASTER_VOCAB_DB.concat(chunk);script.onload();
 }}};
 vm.runInNewContext(controller,{window,document});
 return window;
}
(async()=>{
 const small=controllerHarness([[['satu','一']],[['dua','二']],[['tiga','三']]]);
 await small.testLoadSeedSources();assert.equal(small.MASTER_VOCAB_OBJECTS.length,3);
 assert(!small.MASTER_VOCAB_OBJECTS.some(x=>x.word==='partial-old'));
 const larger=controllerHarness([[['satu','一'],['empat','四']],[['dua','二'],['Satu','一']],[['tiga','三'],['lima','五']]]);
 await larger.testLoadSeedSources();assert.equal(larger.MASTER_VOCAB_OBJECTS.length,5,'variable counts and normalized duplicates');
 const partial=controllerHarness([[['satu','一']],[],[['tiga','三']]]);
 await assert.rejects(partial.testLoadSeedSources(),/加载失败或内容无效/);
 assert.equal(partial.MASTER_VOCAB_OBJECTS,undefined,'do not publish a partial source');
 const missing=controllerHarness([[['satu','一']],null,[['tiga','三']]]);
 await assert.rejects(missing.testLoadSeedSources(),/加载失败或内容无效/);
 const a=harness();assert.equal(a.calls.length,0);assert.equal(a.preloads.length,0);a.startup();
 assert.equal(a.calls.length,1);assert(a.calls[0].includes('weakness-sync-client'));
 const core=a.window.ensureVocabCore();assert.strictEqual(core,a.window.ensureVocabCore());assert.equal(a.preloads.length,2);assert(!a.preloads.some(x=>ui.some(f=>x.includes(f))));a.finish('bipa-json-loader',false);
 a.finish('weakness-sync-client');await assert.rejects(core,/network/);assert.equal(a.inits(),0);assert.equal(a.status.textContent,undefined);
 const retry=a.window.ensureVocabCore();
 for(const f of ['bipa-json-loader','vocab-controller']){a.finish(f);await tick()}
 await retry;assert.equal(a.inits(),1);assert.equal(a.calls.filter(x=>x.includes('weakness-sync-client')).length,1);
 assert(!a.calls.some(x=>ui.some(f=>x.includes(f))),'no presentation requests on home');
 await a.window.prepareVocabPage();assert(!a.calls.some(x=>ui.some(f=>x.includes(f))));
 a.setActive(true);const first=a.window.prepareVocabPage();assert.strictEqual(first,a.window.prepareVocabPage());await tick();
 assert(ui.every(f=>a.preloads.some(x=>x.includes(f))),'all UI downloads hinted before first renderer executes');a.finish(ui[0],false);await first;assert.match(a.box.innerHTML,/重试/);
 const resume=a.retry.onclick();await tick();for(const f of ui){a.finish(f);await tick()}await resume;
 assert.equal(a.inits(),1);assert.strictEqual(a.window.ensureVocabRuntime(),a.window.ensureVocabRuntime());
 const b=harness();b.startup();const task=b.window.ensureVocabCore();b.finish('weakness-sync-client',false);
 for(const f of ['bipa-json-loader','vocab-controller']){b.finish(f);await tick()}
 await task;assert.equal(b.inits(),1,'sync failure cannot block vocabulary core');
 b.setActive(true);const runtime=b.window.prepareVocabPage();await tick();for(const f of ui){b.finish(f);await tick()}await runtime;
 console.log('Independent sync, lazy vocabulary core and lazy presentation tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
