(function(root){
  'use strict';
  const doc=root.document,requests=new Map();
  // Concurrent callers share requests. Failed requests are removed so the next attempt can retry.
  function script(src,ready,independent=false){
    if(requests.has(src))return requests.get(src);
    const el=doc.createElement('script');el.src=src;el.async=independent;
    const p=new Promise((resolve,reject)=>{
      const fail=()=>{el.remove();reject(new Error('模块加载失败：'+src));};
      el.onload=()=>{try{if(ready&&!ready())throw new Error('missing module');resolve(el)}catch(e){fail()}};
      el.onerror=fail;
      doc.head.appendChild(el);
    }).catch(e=>{requests.delete(src);throw e});
    requests.set(src,p);return p;
  }
  // Each bank has its own readiness contract. No data call starts the vocabulary UI.
  // In this migration batch the original eager script tags stay in place. A failed
  // original request can be retried using the same versioned source from HTML.
  const bankDefs={
    daily:{global:'DAILY_VOCAB_DB',file:'daily-vocab-data.js'},
    master:{global:'EMBEDDED_DB',file:'vocab-data.js'}
  },bankRequests=new Map();
  function bankSource(file){
    const tag=doc.querySelector('script[src^="data/'+file+'?"]');
    if(!tag)throw Error('缺少词库资源入口：'+file);
    return tag.getAttribute('src');
  }
  function validBank(key){
    const a=root[bankDefs[key].global];
    return Array.isArray(a)&&a.length>0;
  }
  function ensureBank(key){
    if(bankRequests.has(key))return bankRequests.get(key);
    const def=bankDefs[key];
    // Use the exact existing array, not a copied or derived vocabulary list.
    const ready=()=>validBank(key);
    const examples=async()=>{
      if(key!=='daily')return;
      if(typeof root.applyDailyVocabExamples!=='function')await script(bankSource('daily-vocab-examples.js'),()=>typeof root.applyDailyVocabExamples==='function');
      root.applyDailyVocabExamples();
    };
    const p=Promise.resolve().then(async()=>{
      if(!ready())await script(bankSource(def.file),ready);
      await examples();
      return root[def.global];
    }).finally(()=>{bankRequests.delete(key)});
    bankRequests.set(key,p);return p;
  }
  function ensureDailyVocab(){return ensureBank('daily')}
  function ensureMasterVocab(){return ensureBank('master')}
  root.SiteResources=Object.freeze({script,ensureDailyVocab,ensureMasterVocab});
  // The first four read-only builders do not compute at script evaluation.
  // Evidence collection, scheduling and synchronization remain eager.
  const modules=[
    ['weekly-memory-report.js',()=>!!root.WeeklyMemoryReport],
    ['ability-observation.js',()=>!!root.AbilityObservation],
    ['word-diagnosis.js',()=>!!root.WordDiagnosis],
    ['word-diagnosis-ui.js',()=>!!root.WordDiagnosisUI],
    ['vocab-profile-ui.js',()=>typeof root.openVocabProfileDetail==='function'&&root.openVocabProfileDetail!==openProfile&&typeof root.loadVocabProfileDetail==='function'&&root.loadVocabProfileDetail!==loadProfile&&typeof root.selectVocabProfileTab==='function']
  ];
  let profileTask=null,pendingTab=null;
  const visible=()=>!!doc.getElementById('vocabProfileDetail')?.classList.contains('active');
  function sources(){
    const t=doc.getElementById('profileModuleScripts');
    const list=t?.content?Array.from(t.content.querySelectorAll('script[src]'),el=>el.getAttribute('src')):[];
    if(list.length!==modules.length||list.some((url,i)=>!url||url.split('?')[0]!=='data/'+modules[i][0]))throw new Error('画像模块清单不完整');
    return list;
  }
  function loadProfile(){
    if(!visible())return Promise.resolve();
    if(profileTask)return profileTask;
    const body=doc.getElementById('vpDetailBody');
    if(body)body.innerHTML='<div class="loading">正在准备个人词汇画像…</div>';
    profileTask=Promise.resolve().then(async()=>{
      await ensureDailyVocab();
      const urls=sources();
      await Promise.all(urls.slice(0,4).map((url,i)=>script(url,modules[i][1])));
      await script(urls[4],modules[4][1]);
      if(pendingTab!==null)root.selectVocabProfileTab(pendingTab);
      pendingTab=null;
      if(visible())await root.loadVocabProfileDetail();
    }).catch(e=>{
      profileTask=null;
      console.warn('profile module unavailable',e);
      if(visible()&&body){
        body.innerHTML='<div class="empty">画像暂时无法打开，其他学习功能不受影响。<button type="button" class="primary">重试</button></div>';
        body.querySelector('button').onclick=loadProfile;
      }
    });
    return profileTask;
  }
  function openProfile(tab){
    if(typeof tab==='string')pendingTab=tab;
    if(!visible()&&typeof root.go==='function')root.go('vocabProfileDetail');
    return loadProfile();
  }
  root.openVocabProfileDetail=openProfile;
  root.loadVocabProfileDetail=loadProfile;
  // Reading pages use stable dispatchers. Their modules install private implementations,
  // not replacement entry handlers, so a late script cannot re-open an abandoned page.
  const readingDefs={
    readingPage:{file:'reading-sync.js',api:'ReadingArchivePage',body:'readingBody',label:'历史短文',banks:false},
    extensive:{file:'extensive-reading-history-ui.js',api:'ExtensiveReadingPage',body:'extensiveBody',label:'泛读',banks:true}
  };
  const readingSequence={readingPage:0,extensive:0};
  function readingSource(file){
    const t=doc.getElementById('readingModuleScripts');
    const list=t?.content?Array.from(t.content.querySelectorAll('script[src]'),el=>el.getAttribute('src')):[];
    const src=list.find(url=>url?.split('?')[0]==='data/'+file);
    if(!src)throw Error('阅读模块清单不完整：'+file);
    return src;
  }
  async function openReading(page){
    const def=readingDefs[page],el=doc.getElementById(page),body=doc.getElementById(def.body);
    if(!el||!body)return;
    const current=()=>el.classList.contains('active');
    if(!current()&&typeof root.go==='function')root.go(page);
    const ticket=++readingSequence[page],valid=()=>current()&&readingSequence[page]===ticket;
    body.innerHTML='<div class="loading">正在准备'+def.label+'…</div>';
    try{
      const ready=()=>typeof root[def.api]?.open==='function';
      await Promise.all([
        ready()?Promise.resolve():script(readingSource(def.file),ready,true),
        def.banks?Promise.all([ensureDailyVocab(),ensureMasterVocab()]):Promise.resolve()
      ]);
      if(valid())return await root[def.api].open();
    }catch(e){
      if(valid()){
        body.innerHTML='<div class="error">'+def.label+'暂时无法加载。<button class="secondary" type="button">重试</button></div>';
        body.querySelector('button').onclick=()=>openReading(page);
      }
      console.warn('reading module unavailable',e);
    }
  }
  root.openExtensiveV2=()=>openReading('extensive');
  root.goReading=()=>openReading('readingPage');
  root.loadReading=root.goReading;
})(window);
