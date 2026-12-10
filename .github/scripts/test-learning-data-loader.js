const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const html=read('index.html'),source=read('data/learning-data-loader.js'),coachCode=read('data/vocab-study-coach.js');
const template=html.match(/<template id="learningDataScripts">([\s\S]*?)<\/template>/);
assert(template,'learning-data manifest exists');
const urls=[...template[1].matchAll(/<script src="([^"]+)"><\/script>/g)].map(x=>x[1]);
assert.deepStrictEqual(urls.map(x=>x.split('?')[0]),['data/vocab-data.js','data/daily-vocab-data.js']);
assert(!html.replace(template[0],'').match(/<script src="data\/(?:daily-)?vocab-data\.js/),'both complete banks are inert at home');
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
const KEY='indo_vocab_coach_daily_session_v1',ROUND='indo_vocab_skill_rounds_v1';
function harness(){
  const events=new Map(),domEvents=new Map(),store=new Map(),requests=[],pending=new Map(),cached=new Map();
  let active={id:'home'},runtime=0,published=0,failRuntime=false;
  function el(){return {style:{},children:[],appendChild(x){this.children.push(x)},setAttribute(){},remove(){this.removed=true}}}
  const doc={readyState:'loading',body:el(),createElement:el,querySelector:()=>active,
    getElementById:id=>id==='learningDataScripts'?{content:{querySelectorAll:()=>urls.map(url=>({getAttribute:()=>url}))}}:null,
    addEventListener:(name,fn)=>domEvents.set(name,fn)};
  class Event{constructor(type,opts){this.type=type;this.detail=opts?.detail}}
  const root={document:doc,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
    addEventListener(name,fn){const a=events.get(name)||[];a.push(fn);events.set(name,a)},
    dispatchEvent(e){if(e.type==='learning-data-ready')published++;for(const fn of events.get(e.type)||[])fn(e)},
    SiteResources:{script(url,validate){if(cached.has(url))return cached.get(url);requests.push(url);const p=new Promise((resolve,reject)=>pending.set(url,{resolve,reject,validate})).catch(e=>{cached.delete(url);throw e});cached.set(url,p);return p}},
    ensureVocabRuntime:async()=>{runtime++;if(failRuntime)throw Error('controller unavailable')}};
  const ctx={window:root,CustomEvent:Event,console,Intl,Date,Map,Set,Promise,Math};
  vm.runInNewContext(coachCode,ctx);vm.runInNewContext(source,ctx);
  domEvents.get('DOMContentLoaded')?.();doc.readyState='complete';
  function finish(i,ok=true){const url=urls[i],x=pending.get(url);assert(x,'requested bank '+i);pending.delete(url);
    if(!ok){x.reject(Error('network failure'));return}
    if(i===0)root.EMBEDDED_DB=[{word:'satu',cn:'一'}];else root.DAILY_VOCAB_DB=[{word:'satu',cn:'一',first_seen:'2026-08-22',last_seen:'2026-08-22'}];
    assert(x.validate());x.resolve();
  }
  return {root,store,requests,doc,finish,published:()=>published,runtime:()=>runtime,failRuntime:v=>failRuntime=v,setActive:id=>{active={id}}}
}
(async()=>{
  const a=harness(),ld=a.root.LearningData;
  assert.equal(a.requests.length,0,'home downloads no complete bank');
  assert(!a.store.has(KEY)&&!a.store.has(ROUND),'home does not freeze an empty plan or round');
  assert.throws(()=>a.root.VocabStudyCoach.planSummary(),/尚未就绪/);
  assert.throws(()=>a.root.VocabStudyCoach.round('quick'),/尚未就绪/);
  assert(!a.store.has(KEY)&&!a.store.has(ROUND),'premature calls cannot persist empty schedules');
  const first=ld.ensure();assert.strictEqual(first,ld.ensure(),'same in-flight promise');await tick();
  assert.deepStrictEqual(a.requests,urls);a.finish(0,false);a.finish(1);await assert.rejects(first,/network failure/);
  assert.equal(a.published(),0);assert.equal(a.runtime(),0);assert(!a.store.has(KEY),'partial bank failure does not publish readiness');
  const retry=ld.ensure();await tick();assert.equal(a.requests.length,3);assert.equal(a.requests[2],urls[0]);a.finish(0);await retry;
  assert(ld.isReady());assert.equal(a.published(),1);assert.equal(a.runtime(),1);
  assert(a.store.has(KEY),'recommendation freezes only after complete banks exist');assert(JSON.parse(a.store.get(KEY)).items.length>0,'eligible fixture word survives');
  await ld.ensure();assert.equal(a.requests.length,3);assert.equal(a.published(),1);
  const b=harness();b.failRuntime(true);const p=b.root.LearningData.ensure();await tick();b.finish(0);b.finish(1);await assert.rejects(p,/controller unavailable/);
  assert(!b.root.LearningData.isReady());b.failRuntime(false);await b.root.LearningData.ensure();assert.equal(b.requests.length,2);assert.equal(b.published(),1);assert.equal(b.runtime(),2);
  const c=harness();let actions=0;const entry=c.root.LearningData.run(()=>actions++);await tick();c.setActive('difficulty');c.finish(0);c.finish(1);await entry;assert.equal(actions,0,'leaving cancels old page action');
  const d=harness();let latest='';const p1=d.root.LearningData.run(()=>latest='old'),p2=d.root.LearningData.run(()=>latest='new');await tick();d.finish(0);d.finish(1);await Promise.all([p1,p2]);assert.equal(latest,'new','last clicked entry wins');
  console.log('Learning data lazy loading tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
