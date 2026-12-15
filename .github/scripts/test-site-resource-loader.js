const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),os=require('os'),cp=require('child_process');
const ROOT=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const index=read('index.html'),source=read('data/site-resource-loader.js');
const urls=[...index.match(/<template id="profileModuleScripts">([\s\S]*?)<\/template>/)[1].matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
function harness(startActive=false,inertBanks=false){
  let active=startActive,selected='today',renders=0;
  const pending=new Map(),requests=[],preloads=[],retry={},body={innerHTML:'',querySelector:()=>retry};
  const root={DAILY_VOCAB_DB:[{word:'satu',cn:'一'}],EMBEDDED_DB:[{word:'dua',cn:'二'}],applyDailyVocabExamples(){},console:{warn(){}},go(id){active=id==='vocabProfileDetail';if(active)root.loadVocabProfileDetail();}};
  const banks=['daily-vocab-data.js','vocab-data.js','daily-vocab-examples.js'].map(file=>index.match(new RegExp('<script src="(data/'+file.replace('.','\\.')+'\\?[^"]+)"'))[1]);
  function bankTag(q){const file=banks.find(x=>q.includes(x.split('?')[0]+'?'));return file?{getAttribute:()=>file}:null}
  const doc={querySelector(q){return inertBanks?null:bankTag(q)},getElementById(id){
    if(id==='vocabBankScripts'&&inertBanks)return {content:{querySelector:bankTag}};
    if(id==='vocabProfileDetail')return {classList:{contains:k=>k==='active'&&active}};
    if(id==='vpDetailBody')return body;
    if(id==='profileModuleScripts')return {content:{querySelectorAll:()=>urls.map(url=>({getAttribute:()=>url}))}};
    return null;
  },createElement(){return {remove(){this.removed=true}}},head:{appendChild(s){if(s.rel==='preload'){preloads.push(s);return;}requests.push(s.src);pending.set(s.src,s)}}};
  root.document=doc;
  vm.runInNewContext(source,{window:root,console:root.console,Promise,Map,Object,Array});
  function finish(i,ok=true){
    const url=urls[i],s=pending.get(url);assert(s,'script requested '+i);pending.delete(url);
    if(!ok){s.onerror();return;}
    if(i===0)root.WeeklyMemoryReport={};
    if(i===1)root.AbilityObservation={};
    if(i===2)root.WordDiagnosis={};
    if(i===3)root.WordDiagnosisUI={};
    if(i===4){
      root.selectVocabProfileTab=tab=>{selected=tab};
      root.loadVocabProfileDetail=async()=>{if(active)renders++};
      root.openVocabProfileDetail=async tab=>{selected=tab;active=true;renders++};
    }
    s.onload();
  }
  return {root,requests,preloads,pending,body,retry,finish,banks,selected:()=>selected,renders:()=>renders,active:()=>active,setActive:v=>active=v};
}
(async()=>{
  const a=harness();
  assert.equal(a.requests.length,0,'nothing requested at home');
  const one=a.root.openVocabProfileDetail('week'),two=a.root.openVocabProfileDetail('today');
  assert.strictEqual(one,two,'concurrent route calls share work');await tick();
  assert.deepStrictEqual(a.requests,urls.slice(0,4),'four read-only modules requested concurrently');
  for(let i=0;i<4;i++)a.finish(i);await tick();
  assert.deepStrictEqual(a.requests,urls,'profile UI is requested only after all four modules installed');
  a.finish(4);await one;assert.equal(a.selected(),'today','latest requested tab wins');assert.equal(a.renders(),1);
  await a.root.openVocabProfileDetail('week');assert.equal(a.requests.length,5);assert.equal(a.selected(),'week');
  const b=harness(true);const direct=b.root.loadVocabProfileDetail();await tick();for(let i=0;i<4;i++)b.finish(i);await tick();b.setActive(false);b.finish(4);await direct;
  assert.equal(b.renders(),0,'leaving before load completes never renders hidden page');
  b.setActive(true);await b.root.loadVocabProfileDetail();assert.equal(b.renders(),1,'direct link or history restore uses loaded module');
  const c=harness();const fail=c.root.openVocabProfileDetail('week');await tick();c.finish(0,false);for(let i=1;i<4;i++)c.finish(i);await fail;
  assert(c.body.innerHTML.includes('重试'));assert.equal(c.requests.length,4,'UI is not loaded with missing dependencies');
  const retry=c.retry.onclick();await tick();assert.equal(c.requests.length,5,'only failed script retried');assert.equal(c.requests[4],urls[0]);c.finish(0);await tick();c.finish(4);await retry;assert.equal(c.renders(),1);
  const pre=harness();pre.root.SiteResources.preloadScripts(['a.js','b.js','a.js']);assert.deepStrictEqual(pre.preloads.map(x=>x.href),['a.js','b.js']);assert.equal(pre.requests.length,0,'preload does not execute');pre.preloads[1].onerror();pre.root.SiteResources.preloadScripts(['b.js']);assert.equal(pre.preloads.length,3,'failed preload can retry');const ordered=pre.root.SiteResources.script('a.js');pre.pending.get('a.js').onload();await ordered;assert(pre.preloads[0].removed);pre.root.SiteResources.preloadScripts(['a.js']);assert.equal(pre.preloads.length,3,'executed script is not preloaded again');
  const d=harness();const generic=d.root.SiteResources.script('data/example.js',()=>false);assert.strictEqual(generic,d.root.SiteResources.script('data/example.js'));d.pending.get('data/example.js').onload();
  await assert.rejects(generic,/模块加载失败/);const again=d.root.SiteResources.script('data/example.js',()=>true);assert.equal(d.requests.length,2);d.pending.get('data/example.js').onload();await again;
  const e=harness(),api=e.root.SiteResources,daily=e.root.DAILY_VOCAB_DB,master=e.root.EMBEDDED_DB;
  assert.strictEqual(await api.ensureDailyVocab(),daily);assert.strictEqual(await api.ensureMasterVocab(),master);
  assert.equal(e.requests.length,0,'existing data arrays are returned without network or UI initialization');
  delete e.root.DAILY_VOCAB_DB;delete e.root.EMBEDDED_DB;
  const dp=api.ensureDailyVocab(),mp=api.ensureMasterVocab();assert.strictEqual(dp,api.ensureDailyVocab());await tick();
  assert.deepStrictEqual(e.requests,e.banks.slice(0,2),'daily and master can load independently');
  e.root.DAILY_VOCAB_DB=daily;e.pending.get(e.banks[0]).onload();assert.strictEqual(await dp,daily);
  assert.equal(e.root.EMBEDDED_DB,undefined,'daily completion does not wait for master');
  const failed=assert.rejects(mp,/模块加载失败/);e.pending.get(e.banks[1]).onerror();await failed;
  const retryMaster=api.ensureMasterVocab();await tick();e.root.EMBEDDED_DB=master;e.pending.get(e.banks[1]).onload();assert.strictEqual(await retryMaster,master);
  assert(!e.root.VocabController,'data readiness never installs the vocabulary controller');
  const inert=harness(false,true);
  delete inert.root.EMBEDDED_DB;delete inert.root.DAILY_VOCAB_DB;
  assert.equal(inert.requests.length,0,'inert manifest does not initiate requests');
  const onlyOld=inert.root.SiteResources.ensureMasterVocab();await tick();
  assert.deepStrictEqual(inert.requests,[inert.banks[1]],'only the requested bank loads from the inert manifest');
  inert.root.EMBEDDED_DB=master;inert.pending.get(inert.banks[1]).onload();assert.strictEqual(await onlyOld,master);
  assert.equal(inert.root.DAILY_VOCAB_DB,undefined,'the other bank remains unloaded');
  const f=harness();delete f.root.DAILY_VOCAB_DB;delete f.root.applyDailyVocabExamples;
  const recover=f.root.SiteResources.ensureDailyVocab();await tick();f.root.DAILY_VOCAB_DB=daily;f.pending.get(f.banks[0]).onload();await tick();assert.deepStrictEqual(f.requests,[f.banks[0],f.banks[2]]);
  let applied=0;f.root.applyDailyVocabExamples=()=>applied++;f.pending.get(f.banks[2]).onload();assert.strictEqual(await recover,daily);assert.equal(applied,1);
  const independent=e.root.SiteResources.script('data/independent.js',()=>true,true);assert.equal(e.pending.get('data/independent.js').async,true);e.pending.get('data/independent.js').onload();await independent;
  // The actual extensive route must render even if optional vocabulary requests stall or fail.
  {
    const begin=source.indexOf('  const readingDefs='),end=source.indexOf('  // The homepage badge',begin);
    const requests=[],body={innerHTML:'',querySelector:()=>({})},page={classList:{contains:()=>true}};
    let opened=0,hints=0,failDaily,finishMaster;
    const root={ExtensiveReadingPage:{open:async()=>{opened++;body.innerHTML='article'},refreshHints:()=>hints++}};
    const ctx={root,doc:{getElementById:k=>k==='extensive'?page:body},console:{warn(){}},ensureDailyVocab:()=>new Promise((_,r)=>{requests.push('daily');failDaily=r}),ensureMasterVocab:()=>new Promise(r=>{requests.push('master');finishMaster=r})};
    vm.runInNewContext(source.slice(begin,end),ctx);
    await root.openExtensiveV2();
    assert.equal(opened,1);assert.equal(body.innerHTML,'article');assert.deepStrictEqual(requests,['daily','master']);
    failDaily(Error('offline'));finishMaster([]);await tick();
    assert.equal(body.innerHTML,'article','bank failure never replaces the article');assert.equal(hints,1);
  }
  // The quick-practice fallback must reject the same ambiguous candidates as the smart picker.
  {
    const q=read('data/home-learning-upgrade-v2.js'),start=q.indexOf('  function pickQuickDistractors('),end=q.indexOf('  function renderQuick(',start);
    assert(start>=0&&end>start);
    const ctx={norm:s=>String(s||'').trim().toLowerCase(),shuffle:a=>a};
    vm.runInNewContext(q.slice(start,end)+';this.pick=pickQuickDistractors;',ctx);
    const item={word:'mencoba',root:'coba',cn:'尝试'},near={word:'cobain',root:'coba',cn:'试试'},same={word:'uji',cn:'尝试'},safe=[{word:'lari',cn:'跑步'},{word:'tidur',cn:'睡觉'},{word:'makan',cn:'吃饭'}];
    const got=ctx.pick(item,[near,same,...safe],()=>[near,same]);assert.deepStrictEqual(Array.from(got),safe.map(x=>x.word));
    const fallback=ctx.pick(item,[near,same,...safe],null);assert.deepStrictEqual(Array.from(fallback),safe.map(x=>x.word));
  }
  {
    const er=read('data/extensive-reading-history-ui.js');
    assert(er.includes('navHtml(arr)+\'<div class="error">泛读加载失败')&&er.includes('onclick="ExtensiveReadingPage.retry()"'),'history error preserves navigation and retry');
  }
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'indo-profile-version-'));
  try{
    fs.mkdirSync(path.join(tmp,'data'));fs.writeFileSync(path.join(tmp,'index.html'),index);fs.writeFileSync(path.join(tmp,'data/vocab-profile-ui.js'),read('data/vocab-profile-ui.js'));
    cp.execFileSync(process.execPath,[path.join(ROOT,'.github/scripts/inject-vocab-profile.js')],{cwd:tmp});
    const result=fs.readFileSync(path.join(tmp,'index.html'),'utf8'),template=result.match(/<template id="profileModuleScripts">([\s\S]*?)<\/template>/);
    assert(template&&/data\/vocab-profile-ui\.js\?v=[a-f0-9]{12}"/.test(template[1]));assert(!result.replace(template[0],'').includes('<script src="data/vocab-profile-ui.js?'),'injector never restores eager loading');
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
  console.log('Site resource loader tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
