(function(root){
  'use strict';
  const doc=root.document,requests=new Map(),preloads=new Map(),styles=new Map();
  // Start downloads on a real route entry; execution still uses the original ordered awaits.
  function clearPreload(src){const el=preloads.get(src);if(el){preloads.delete(src);el.remove();}}
  function preloadScripts(urls){
    for(const src of urls){if(requests.has(src)||preloads.has(src))continue;
      const el=doc.createElement("link");el.rel="preload";el.as="script";el.href=src;
      el.onerror=()=>{if(preloads.get(src)===el)clearPreload(src);};preloads.set(src,el);doc.head.appendChild(el);
    }
  }
  function stylesheet(src){
    if(styles.has(src))return styles.get(src);
    const el=doc.createElement("link");el.rel="stylesheet";el.href=src;
    const p=new Promise((resolve,reject)=>{el.onload=()=>resolve(el);el.onerror=()=>{el.remove();reject(Error("样式加载失败："+src));};
      // Preserve the cascade position of the old head stylesheet, before inline styles.
      const before=doc.head.querySelector("style");if(before)doc.head.insertBefore(el,before);else doc.head.appendChild(el);
    }).catch(e=>{styles.delete(src);throw e});styles.set(src,p);return p;
  }
  // Concurrent callers share requests. Failed requests are removed so the next attempt can retry.
  function script(src,ready,independent=false){
    if(requests.has(src))return requests.get(src);
    const el=doc.createElement('script');el.src=src;el.async=independent;
    const p=new Promise((resolve,reject)=>{
      const fail=()=>{el.remove();clearPreload(src);reject(new Error('模块加载失败：'+src));};
      el.onload=()=>{try{if(ready&&!ready())throw new Error('missing module');clearPreload(src);resolve(el)}catch(e){fail()}};
      el.onerror=fail;
      doc.head.appendChild(el);
    }).catch(e=>{requests.delete(src);throw e});
    requests.set(src,p);return p;
  }
  // Each bank has its own readiness contract. No data call starts the vocabulary UI.
  // Inert manifests preserve the generated version URL; bank requests are independent.
  const bankDefs={
    daily:{global:'DAILY_VOCAB_DB',file:'daily-vocab-data.js'},
    master:{global:'EMBEDDED_DB',file:'vocab-data.js'}
  },bankRequests=new Map();
  function bankSource(file){
    const selector='script[src^="data/'+file+'?"]';
    // Accept a future inert manifest without changing existing eager requests.
    const tag=doc.querySelector(selector)||doc.getElementById('vocabBankScripts')?.content?.querySelector(selector);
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
      const wasReady=ready();
      if(!wasReady)await script(bankSource(def.file),ready,true);
      await examples();
      if(!wasReady&&typeof root.dispatchEvent==='function')root.dispatchEvent(new CustomEvent('vocab-bank-ready',{detail:{key}}));
      return root[def.global];
    }).finally(()=>{bankRequests.delete(key)});
    bankRequests.set(key,p);return p;
  }
  function ensureDailyVocab(){return ensureBank('daily')}
  function ensureMasterVocab(){return ensureBank('master')}
  function banksReady(){return validBank('daily')&&validBank('master')}
  function ensureTrainingBanks(){return Promise.all([ensureDailyVocab(),ensureMasterVocab(),typeof root.ensureVocabCore==='function'?root.ensureVocabCore():Promise.resolve()])}
  const routeTickets=new Map();
  function enterWithBanks(page,bodyId,run,label,ready=ensureTrainingBanks){
    const el=doc.getElementById(page),body=doc.getElementById(bodyId);
    if(!el||!body)return Promise.resolve(false);
    if(!el.classList.contains('active')&&typeof root.go==='function')root.go(page);
    const ticket=(routeTickets.get(page)||0)+1;routeTickets.set(page,ticket);
    const current=()=>el.classList.contains('active')&&routeTickets.get(page)===ticket;
    body.innerHTML='<div class="loading">正在准备'+label+'…</div>';
    return Promise.resolve().then(ready).then(()=>{if(current())return run()}).catch(e=>{
      if(current()){body.innerHTML='<div class="empty">'+label+'加载失败。<button type="button" class="primary">重试</button></div>';
        body.querySelector('button').onclick=()=>enterWithBanks(page,bodyId,run,label,ready);}
      console.warn('bank entry failed',e);
    });
  }
  function trainingSource(file){
    const tags=doc.getElementById('trainingModuleScripts')?.content?.querySelectorAll('script[src]');
    const src=Array.from(tags||[],tag=>tag.getAttribute('src')).find(url=>url?.split('?')[0]==='data/'+file);
    if(!src)throw Error('训练模块清单不完整：'+file);return src;
  }
  function ensureAutomationModule(){
    const ready=()=>typeof root.AutomationTrainingPage?.open==='function'&&typeof root.AutomationTraining?.pickDistractors==='function';
    return ready()?Promise.resolve():script(trainingSource('automation-training.js'),ready,true);
  }
  function ensureWeaknessModule(){
    const ready=()=>typeof root.WeaknessPage?.open==='function';
    return ready()?Promise.resolve():script(trainingSource('weakness-paging-roots.js'),ready,true);
  }
  function openAutomation(word){
    return enterWithBanks('automationTraining','automationTrainingBody',()=>word===undefined?root.AutomationTrainingPage.open():root.AutomationTrainingPage.openWord(word),'自动训练',()=>Promise.all([ensureTrainingBanks(),ensureAutomationModule()]));
  }
  function openWeakness(){
    return enterWithBanks('weakness','weaknessBody',()=>root.WeaknessPage.open(),'弱项强化',()=>Promise.all([ensureTrainingBanks(),ensureWeaknessModule()]));
  }
  function ensureQuickModule(){const ready=()=>typeof root.QuickPracticePage?.open==='function';return ready()?Promise.resolve():script(trainingSource('home-learning-upgrade-v2.js'),ready,true);}
  function openQuick(word){return enterWithBanks('quickPractice','quickPracticeBody',()=>root.QuickPracticePage.open(word),'快速练习',()=>Promise.all([ensureTrainingBanks(),ensureAutomationModule(),ensureQuickModule()]));}
  root.openQuickPracticeV2=()=>openQuick();
  root.openQuickPracticeWordV2=word=>openQuick(word);
  function moduleUrl(id,file){
    const tags=doc.getElementById(id)?.content?.querySelectorAll('script[src]');
    const src=Array.from(tags||[],tag=>tag.getAttribute('src')).find(url=>url?.split('?')[0]==='data/'+file);
    if(!src)throw Error('模块清单不完整：'+file);return src;
  }
  const lessonScript=(file,ready)=>script(moduleUrl('lessonModuleScripts',file),ready,true);
  let lessonTask=null,lessonEntrySeq=0;
  function ensureLesson(){
    if(lessonTask)return lessonTask;
    lessonTask=Promise.resolve().then(async()=>{
      const files=['history-layout.js','history-v2.js','daily-light-test.js','daily-ui-polish.js','daily-density-fix.js','lesson-answer-signal.js','lesson-recall-ui.js'];
      preloadScripts(files.map(file=>moduleUrl('lessonModuleScripts',file)));
      await lessonScript('history-layout.js',()=>typeof root.__legacyDailyRenderer==='function');
      await lessonScript('history-v2.js',()=>typeof root.__dailyRender==='function'&&typeof root.__dailyCompare==='function');
      await lessonScript('daily-light-test.js',()=>typeof root.dailyLightChoice==='function');
      await lessonScript('daily-ui-polish.js',()=>root.__dailyLessonCache instanceof Map);
      await lessonScript('daily-density-fix.js');
      await lessonScript('lesson-answer-signal.js',()=>!!root.LessonAnswerSignal);
      await lessonScript('lesson-recall-ui.js',()=>!!root.LessonRecallUI);
    }).catch(e=>{lessonTask=null;throw e;});return lessonTask;
  }
  async function openLesson(session,date,compare=false){
    if(!compare&&!['am','pm'].includes(session))return;
    const page=doc.getElementById('daily'),body=doc.getElementById('dailyBody');if(!page||!body)return;
    const want=/^\d{4}-\d{2}-\d{2}$/.test(date||'')?date:compare?'2026-10-02':TODAY;
    if(!page.classList.contains('active'))root.go('daily');
    const ticket=++lessonEntrySeq,valid=()=>ticket===lessonEntrySeq&&page.classList.contains('active');
    if(history.state?.__indoSite&&history.state.page==='daily')history.replaceState({...history.state,lesson:{session:compare?'am':session,date:want,compare}},'');
    doc.getElementById('dailyTitle').textContent=compare?'08:00 早课｜同日加课':session==='am'?'08:00 早课':pmTimeForDate(want)+' 晚课';
    doc.getElementById('dailyMeta').textContent=want;
    if(!root.__dailyRender){
      body.innerHTML='<div class="loading">正在准备课程…</div>';
      if(!compare&&want===TODAY)void fetchText('data/daily/'+want+'-'+session+'.json').catch(()=>{});
    }
    try{await ensureLesson();if(!valid())return;
      const result=compare?await root.__dailyCompare():await root.__dailyRender(session,want);
      if(valid())root.LessonRecallUI.schedule();return valid()?result:undefined;
    }catch(e){if(valid()){body.innerHTML='<div class="error">课程模块加载失败。<button class="secondary" type="button">重新读取</button></div>';body.querySelector('button').onclick=()=>openLesson(session,date,compare);}console.warn(e);}
  }
  root.openDaily=(session,date)=>openLesson(session,date);
  root.openDailyCompare=()=>openLesson('am','2026-10-02',true);
  root.openCalendarModule=async()=>{try{await lessonScript('history-layout.js',()=>typeof root.__legacyDailyRenderer==='function');if(doc.getElementById('calendar')?.classList.contains('active'))root.renderCalendar();}catch(e){const cal=doc.getElementById('cal');if(cal){cal.innerHTML='<button class="secondary" type="button">日历加载失败，重试</button>';cal.querySelector('button').onclick=root.openCalendarModule;}}};
  const LOOKUP_SCOPE='.rl-text,.dailyFixReading,#daily .reading,#daily .dfSentId';
  let lookupTicket=0,lastSelection='',lastSelectionAt=0;
  function hideLookup(){lookupTicket++;root.ReadingLookupPage?.hide();}
  async function handleSelection(){
    const sel=root.getSelection&&root.getSelection();if(!sel||sel.rangeCount===0||sel.isCollapsed)return;
    const txt=sel.toString().trim();if(!txt||txt.length>40||/\s/.test(txt))return;
    const range=sel.getRangeAt(0),node=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer:range.commonAncestorContainer.parentElement;
    if(!node?.closest||!node.closest(LOOKUP_SCOPE)||!node.closest('.page.active'))return;
    const rect=range.getBoundingClientRect();if(!rect||(!rect.width&&!rect.height))return;
    const sig=root.ReadingLookupMaintenance.norm(txt)+'|'+Math.round(rect.left)+'|'+Math.round(rect.top),now=Date.now();if(sig===lastSelection&&now-lastSelectionAt<350)return;lastSelection=sig;lastSelectionAt=now;
    const ticket=++lookupTicket,ready=()=>typeof root.ReadingLookupPage?.show==='function';
    try{if(!ready())await script(moduleUrl('lookupModuleScripts','reading-word-lookup.js'),ready,true);
      if(ticket===lookupTicket&&node.isConnected&&node.closest('.page.active'))root.ReadingLookupPage.show(txt,rect,node);
    }catch(e){if(ticket===lookupTicket&&node.isConnected&&node.closest('.page.active')){const note=doc.createElement('div');note.className='rw-popup';note.textContent='查词模块加载失败，请重新划词重试';note.style.cssText='position:fixed;z-index:99999;background:#172033;color:white;padding:10px;border-radius:10px;left:'+Math.max(8,rect.left)+'px;top:'+Math.max(8,rect.bottom+8)+'px';doc.body.appendChild(note);setTimeout(()=>note.remove(),2500);}console.warn(e);}
  }
  if(typeof doc.addEventListener==='function'){
    if(root.PointerEvent)doc.addEventListener('pointerup',()=>setTimeout(handleSelection,20));
    else{doc.addEventListener('mouseup',()=>setTimeout(handleSelection,0));doc.addEventListener('touchend',()=>setTimeout(handleSelection,80));}
    doc.addEventListener('mousedown',e=>{if(!e.target.closest('.rw-popup'))hideLookup();});doc.addEventListener('scroll',hideLookup,true);
  }
  root.SiteResources=Object.freeze({script,preloadScripts,ensureDailyVocab,ensureMasterVocab,ensureTrainingBanks,banksReady,enterWithBanks,ensureAutomationModule});
  root.openAutomationTraining=()=>openAutomation();
  root.openAutomationTrainingWord=word=>openAutomation(word);
  root.openWeaknessV2=openWeakness;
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
      await (ready()?Promise.resolve():script(readingSource(def.file),ready,true));
      if(!valid())return;
      const article=root[def.api].open();
      // Vocabulary hints are optional: never block the article on either bank.
      if(def.banks)Promise.allSettled([ensureDailyVocab(),ensureMasterVocab()]).then(()=>{
        if(valid())root[def.api].refreshHints?.();
      }).catch(e=>console.warn('optional reading hints unavailable',e));
      return await article;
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
  // The homepage badge needs only the local daily counter, not the training UI or bank.
  function refreshListeningHomeCard(){
    const progress=doc.getElementById('listenQuickProgress'),rate=doc.getElementById('listenQuickRate');
    if(!progress&&!rate)return;
    let date,rows={};
    try{date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
    catch(e){date=new Date().toISOString().slice(0,10)}
    try{rows=JSON.parse(root.localStorage.getItem('indo_listen_daily_v1')||'{}')||{}}catch(e){}
    const row=rows[date]||{},attempts=Number(row.attempts)||0,correct=Number(row.correct)||0;
    if(progress)progress.textContent='今日已答 '+attempts+' 题';
    if(rate)rate.textContent=attempts?'正确率 '+Math.round(correct/attempts*100)+'%':'只听声音 · 判断意思';
  }
  root.refreshListeningHomeCard=refreshListeningHomeCard;
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',refreshListeningHomeCard,{once:true});else refreshListeningHomeCard();
  let listeningSequence=0;
  async function openListening(word){
    const page=doc.getElementById('listeningWords'),body=doc.getElementById('listeningWordBody');
    if(!page||!body)return;
    // Preserve the old invalid-target behavior when the bank is already available.
    if(word!==undefined&&Array.isArray(root.DAILY_VOCAB_DB)&&root.DAILY_VOCAB_DB.length&&!root.DAILY_VOCAB_DB.some(x=>x?.cn&&String(x.word||'').trim().toLowerCase()===String(word||'').trim().toLowerCase()))return false;
    const current=()=>page.classList.contains('active');
    if(!current()&&typeof root.go==='function')root.go('listeningWords');
    const ticket=++listeningSequence,valid=()=>current()&&ticket===listeningSequence;
    body.innerHTML='<div class="loading">正在准备听词训练…</div>';
    try{
      const ready=()=>typeof root.ListeningWordTraining?.open==='function'&&typeof root.ListeningWordTraining?.openWord==='function';
      const tag=doc.getElementById('listeningModuleScripts')?.content?.querySelector('script[src]'),src=tag?.getAttribute('src');
      if(!src||src.split('?')[0]!=='data/listening-word-training.js')throw Error('听词模块清单不完整');
      const css=doc.getElementById('listeningModuleScripts')?.content?.querySelector('link[rel="stylesheet"]')?.getAttribute('href');
      if(!css||css.split('?')[0]!=='data/listening-word-training.css')throw Error('听词样式清单不完整');
      await Promise.all([ensureDailyVocab(),ready()?Promise.resolve():script(src,ready,true),stylesheet(css)]);
      if(!valid())return;
      if(word!==undefined){
        const result=await root.ListeningWordTraining.openWord(word);
        if(result===false&&valid())body.innerHTML='<div class="empty">这个词不在已学词库中。</div>';
        return result;
      }
      return root.ListeningWordTraining.open();
    }catch(e){
      if(valid()){
        body.innerHTML='<div class="error">听词训练暂时无法加载。<button type="button" class="secondary">重试</button></div>';
        body.querySelector('button').onclick=()=>openListening(word);
      }
      console.warn('listening module unavailable',e);
    }
  }
  root.openListeningWords=()=>openListening();
  root.openListeningWordTarget=word=>openListening(word);
})(window);
