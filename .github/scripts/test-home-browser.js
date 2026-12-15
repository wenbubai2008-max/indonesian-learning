'use strict';
// Full browser smoke test using the runner's Chrome/Chromium and Node's native WebSocket.
// No real learning records, no remote service, no writeable server, no production URL.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),net=require('node:net'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..'),prefix='/indonesian-learning/';
const index=JSON.parse(fs.readFileSync(path.join(root,'data/daily/index.json'),'utf8'));
const today=index.dates.filter(x=>x.am&&x.pm).map(x=>x.date).sort().at(-1);
assert(today,'need a real published AM and PM pair');
const lessons=Object.fromEntries(['am','pm'].map(s=>[s,JSON.parse(fs.readFileSync(path.join(root,'data/daily/'+today+'-'+s+'.json'),'utf8'))]));
const browser=process.env.HOME_BROWSER_BIN||['google-chrome','chromium','chromium-browser','google-chrome-stable'].map(x=>{try{return cp.execFileSync('which',[x],{encoding:'utf8'}).trim()}catch(e){return ''}}).find(Boolean);
assert(browser,'Chrome/Chromium required for front-end browser acceptance');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'indo-home-browser-'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const requests=[],bankPending=[],indexPending=[],syncPending=[],lessonPending=[],vocabPending=[];let holdLesson=true,holdVocab=true,holdBank=true,holdIndex=true,holdSync=true,chrome,ws,server,chromeLog='';
const isBank=p=>p===prefix+'data/vocab-data.js'||p===prefix+'data/daily-vocab-data.js';
function sendFile(res,file){
 const ext=path.extname(file),mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'}[ext]||'application/octet-stream';
 try{const bytes=fs.readFileSync(file);res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store'});res.end(bytes)}
 catch(e){res.writeHead(404);res.end('Not found')}
}
async function wait(test,label,timeout=10000){
 const until=Date.now()+timeout;let last;
 while(Date.now()<until){try{if(await test())return}catch(e){last=e}await delay(60)}
 throw Error('Browser timeout: '+label+(last?' / '+last.message:''));
}
async function connect(url){
 ws=new WebSocket(url);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let id=0;const inflight=new Map();
 ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id&&inflight.has(m.id)){const x=inflight.get(m.id);inflight.delete(m.id);m.error?x.reject(Error(m.error.message)):x.resolve(m.result)}});
 return (method,params={})=>new Promise((resolve,reject)=>{const n=++id;inflight.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}))});
}
(async()=>{
 server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');const p=url.pathname;requests.push(p);
  if(req.method!=='GET'||!p.startsWith(prefix)){res.writeHead(403);res.end();return}
  const file=path.resolve(root,decodeURIComponent(p.slice(prefix.length)||'index.html'));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return}
  if(p.endsWith('/history-layout.js')&&holdLesson){lessonPending.push(()=>sendFile(res,file));return}
  if(p.endsWith('/vocab-unified-renderer-20260917.js')&&holdVocab){vocabPending.push(()=>sendFile(res,file));return}
  if(isBank(p)&&holdBank){bankPending.push(()=>sendFile(res,file));return}
  if(p===prefix+'data/daily/index.json'&&holdIndex){indexPending.push(ok=>{if(ok)sendFile(res,file);else{res.writeHead(500);res.end('Simulated index failure')}});return}
  if(p===prefix+'data/weakness-sync-client.js'&&holdSync){syncPending.push(()=>sendFile(res,file));return}
  sendFile(res,file);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const probe=net.createServer();
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));
 const port=probe.address().port;
 await new Promise(r=>probe.close(r));
 chrome=cp.spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1','--disable-gpu','--disable-extensions','--disable-component-update','--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
 chrome.stderr.on('data',x=>chromeLog=(chromeLog+String(x)).slice(-2000));
 let targets=[];
 await wait(async()=>{
   if(chrome.exitCode!==null)throw Error('Chrome exited '+chrome.exitCode);
   const r=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)});
   targets=await r.json();return targets.some(t=>t.type==='page'&&t.webSocketDebuggerUrl);
 },'Chrome debugger startup',30000);
 const c=await connect(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await c('Page.enable');await c('Runtime.enable');await c('Network.enable');
 // Block all requests to external HTTPS services (including the real sync worker).
 await c('Network.setBlockedURLs',{urls:['https://*','http://github.com/*','http://*.github.io/*']});
 await c('Network.setCacheDisabled',{cacheDisabled:true});
 const stamp=Date.parse(today+'T20:00:00+07:00');
 await c('Page.addScriptToEvaluateOnNewDocument',{source:'{const D=Date,off='+stamp+'-D.now();globalThis.Date=new Proxy(D,{construct(t,a){return Reflect.construct(t,a.length?a:[D.now()+off])},apply(){return new D(D.now()+off).toString()},get(t,k){return k==="now"?()=>D.now()+off:Reflect.get(t,k)}})}'});
 const evalJS=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const click=async selector=>{
   const pt=await evalJS('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');if(!e)throw Error("missing button");e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()');
   assert(pt.w>0&&pt.h>0,'button actually visible: '+selector);
   await c('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:pt.x,y:pt.y});
   await c('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:pt.x,y:pt.y});
 };
 const visibleCards=()=>evalJS("Array.from(document.querySelectorAll('#homeModules [data-home-module]')).filter(e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0).length===6");
 const trainingLayout=()=>evalJS("(()=>{const h=document.querySelector('.homePracticeHeader'),p=document.querySelector('#openVocabProfile'),g=document.querySelector('.homeShortcuts'),hero=document.querySelector('#home>.hero');if(!h||!p||!g||!hero||g.children.length!==3)return false;const r=h.getBoundingClientRect(),b=p.getBoundingClientRect(),t=g.getBoundingClientRect(),a=hero.getBoundingClientRect(),cards=Array.from(g.children,e=>e.getBoundingClientRect());return h.contains(p)&&r.height<=48&&b.width>0&&b.right<=r.right+1&&a.bottom<=r.top+1&&r.bottom<=t.top+1&&Math.abs(a.width-t.width)<=1&&cards.every(c=>c.width>0&&Math.abs(c.top-cards[0].top)<=1)})()");
 const status=(s,t)=>evalJS("document.getElementById("+JSON.stringify(s+'Status')+")?.textContent==="+JSON.stringify(t));
 const lessonVisible=s=>evalJS("document.getElementById('daily')?.classList.contains('active')&&document.getElementById('dailyTitle')?.textContent==="+JSON.stringify(lessons[s].title)+"&&document.querySelectorAll('#dailyBody .dailyFixSec').length>0");
 const navHome=()=>click('#daily .navHome');
 const testOrder=async()=>{
   const q='#dailyBody .dailyLightOrder',top=q+' .dailyLightTokenWrap',bottom=q+' .dailyLightOrderOut';
   await wait(()=>evalJS("!!document.querySelector('#dailyBody .dailyLightOrder .dailyLightTokenWrap button')"),'sentence order exercise rendered');
   const tokens=await evalJS("Array.from(document.querySelectorAll("+JSON.stringify(top+' button')+"),b=>b.dataset.token)");
   assert(tokens.length>=2,'order exercise has multiple tokens');
   await click(top+' button');
   assert.equal(await evalJS("document.querySelectorAll("+JSON.stringify(top+' button')+").length"),tokens.length-1,'selected token disappears from source');
   assert.equal(await evalJS("document.querySelector("+JSON.stringify(bottom+' button')+").dataset.token"),tokens[0],'selected token is clickable in answer area');
   await click(top+' button');
   assert.deepEqual(await evalJS("JSON.parse(document.querySelector("+JSON.stringify(q)+").dataset.order)"),tokens.slice(0,2),'selected words retain click order');
   await click(bottom+' button');
   assert.deepEqual(await evalJS("JSON.parse(document.querySelector("+JSON.stringify(q)+").dataset.order)"),[tokens[1]],'clicking answer token returns it to source');
   assert.equal(await evalJS("document.querySelectorAll("+JSON.stringify(top+' button')+").length"),tokens.length-1,'one returned token visible above');
   await click(q+' button[onclick*="dailyLightOrderReset"]');
   assert.equal(await evalJS("document.querySelectorAll("+JSON.stringify(bottom+' button')+").length"),0,'reset clears selected tokens');
   assert.deepEqual((await evalJS("Array.from(document.querySelectorAll("+JSON.stringify(top+' button')+"),b=>b.dataset.token)")).sort(),tokens.slice().sort(),'reset restores all token instances including duplicates');
   // Use the original question's canonical token list to verify grading without changing the answer rule.
   const expected=await evalJS("JSON.parse(document.querySelector("+JSON.stringify(top)+").dataset.tokens)");
   for(const token of expected){
     const pos=await evalJS("Array.from(document.querySelectorAll("+JSON.stringify(top+' button')+")).findIndex(b=>b.dataset.token==="+JSON.stringify(token)+")");
     assert(pos>=0,'every canonical token available');await click(top+' button:nth-child('+(pos+1)+')');
   }
   await click(q+' button[onclick*="dailyLightOrderCheck"]');
   assert(await evalJS("document.querySelector("+JSON.stringify(q+' .dailyFixFeedback')+").textContent.startsWith('顺序正确')"),'original correct order is accepted');
   await click(bottom+' button');
   assert.equal(await evalJS("document.querySelector("+JSON.stringify(q+' .dailyFixFeedback')+").textContent"),'','editing clears outdated feedback');
   console.log('BROWSER PASS: sentence order move, return, reset, original grading');
 };

 await c('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 await c('Page.navigate',{url:origin+prefix+'index.html'});
 await wait(()=>evalJS("typeof openHomeLesson==='function'&&document.readyState==='complete'"),'homepage ready while bank responses would be blocked');
 await wait(()=>indexPending.length,'index starts independently');
 await delay(2200);
 assert.equal(requests.filter(isBank).length,0,'cold homepage must make zero requests for both complete banks');
 assert(!requests.some(p=>/\/master-vocab-data(?:-2|-3)?\.js$/.test(p)),'cold homepage does not fetch 977 master bank either');
 assert(!requests.some(p=>/\/(automation-training|weakness-paging-roots)\.js$/.test(p)),'no automatic/weakness UI on the cold homepage');
 const deferredUI=p=>/\/(history-layout|history-v2|daily-light-test|daily-ui-polish|daily-density-fix|lesson-answer-signal|lesson-recall-ui|home-learning-upgrade-v2|reading-word-lookup)\.js$/.test(p);
 assert(!requests.some(deferredUI),'cold homepage does not request course, quick or lookup presentation');
 assert(!requests.some(p=>p.endsWith('/listening-word-training.css')||p.endsWith('/vocab-review-ui.js')||p.endsWith('/favicon.ico')),'no listening stylesheet, retired review stub or default favicon request on home');
 console.log('BROWSER PASS: cold homepage makes zero full or master vocabulary bank requests and no automatic/weakness UI requests');
 assert(await visibleCards(),'all six tool cards visible before script chain finishes');
 assert(await trainingLayout(),'desktop profile link is compact, three shortcuts share a row and keep hero width');
 assert(!requests.some(p=>p.endsWith('/vocab-profile-ui.js')),'profile UI is not requested by the homepage');
 assert(await evalJS("!document.getElementById('vocabCoachHome')"),'retired daily plan card absent from first paint');
 assert(await status('pm','正在检查'),'pending index is checking, not missing');
 await click('#pmEntry');
 await wait(()=>requests.includes(prefix+'data/daily/'+today+'-pm.json'),'early click requests actual PM while banks/index blocked');
 await wait(()=>lessonPending.length&&requests.some(p=>p.endsWith('/daily-light-test.js')),'later lesson scripts start downloading while first is held');
 assert(await evalJS("typeof window.__dailyRender==='undefined'"),'later course code is not executed out of order');
 holdLesson=false;lessonPending.splice(0).forEach(fn=>fn());
 await wait(()=>lessonVisible('pm'),'actual PM body rendered before index or either bank returns');
 assert(requests.some(p=>p.endsWith('/history-v2.js')),'lesson renderer requested on real course entry');
 assert(!requests.some(p=>p.endsWith('/home-learning-upgrade-v2.js')||p.endsWith('/reading-word-lookup.js')),'course entry does not request quick or lookup UI');
 assert(holdBank,'lesson opens while both full bank responses are still blocked');
 await testOrder();
 assert(!requests.includes(prefix+'data/vocab-data.js'),'ordinary course never requests the old base bank');
 await wait(()=>evalJS("!!document.querySelector('#dailyBody .dailyFixChoice[data-correct=\"1\"]')"),'actual lesson test available while banks held');
 await click('#dailyBody .dailyFixChoice[data-correct="1"]');
 assert(await evalJS("Array.from(document.querySelectorAll('#dailyBody .dailyFixFeedback')).some(e=>e.textContent.trim())"),'actual lesson answer works without banks');
 holdBank=false;bankPending.splice(0).forEach(fn=>fn());
 assert(holdIndex&&indexPending.length>0,'PM is independent from the pending index');
 console.log('BROWSER PASS: desktop cold start, all tools visible, early PM click, lesson before index');
 holdIndex=false;indexPending.splice(0).forEach(fn=>fn(false));
 await navHome();
 await wait(()=>status('am','暂时无法确认'),'failed index status');
 assert(await status('pm','已生成'),'confirmed PM remains ready despite index failure');
 assert(await evalJS("!document.getElementById('amStatusRetry').hidden"),'retry is available');
 await click('#amStatusRetry');await wait(()=>status('am','已生成'),'index retry succeeds');
 await click('#amEntry');await wait(()=>lessonVisible('am'),'actual AM click after retry');
 console.log('BROWSER PASS: index failure and real retry, AM and PM navigation');
 await evalJS("localStorage.setItem('done_"+today+"_am','1');true");
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await c('Page.navigate',{url:origin+prefix+'index.html?mobile=1'});
 await wait(()=>evalJS("document.readyState==='complete'&&typeof openHomeLesson==='function'"),'mobile load');
 await wait(visibleCards,'six mobile cards');
 assert(await trainingLayout(),'390px profile header and all three compact shortcuts remain in one row');
 assert(await status('am','已完成'),'local completed record survives reload');
 await click('#pmEntry');await wait(()=>lessonVisible('pm'),'mobile PM entry');
 await testOrder();
 await navHome();await click('#amEntry');await wait(()=>lessonVisible('am'),'mobile AM entry');
 console.log('BROWSER PASS: mobile 390px, completion record, real AM/PM clicks');
 await navHome();
 assert(!requests.includes(prefix+'data/vocab-data.js'),'old base bank absent until a real consumer requests it');
 assert(!requests.some(p=>/\/(automation-training|weakness-paging-roots)\.js$/.test(p)),'courses do not load training presentation');
 await click('.homeShortcutQuick');
 await wait(()=>evalJS("!!document.querySelector('#quickPracticeBody .v2-opts button')"),'first actual quick practice fetches missing bank');
 assert(requests.filter(p=>p.endsWith('/home-learning-upgrade-v2.js')).length===1,'quick UI requested only on first quick entry');
 assert(requests.filter(p=>p.endsWith('/automation-training.js')).length===1,'quick practice loads its shared distractor provider once');
 assert(!requests.some(p=>p.endsWith('/weakness-paging-roots.js')),'quick practice does not load weakness UI');
 assert.equal(requests.filter(p=>p===prefix+'data/vocab-data.js').length,1,'quick practice fetches old bank once');
 await click('#quickPractice .navHome');
 const before=requests.filter(isBank).length;
 assert(await evalJS("Promise.all([SiteResources.ensureDailyVocab(),SiteResources.ensureMasterVocab()]).then(([d,m])=>d===DAILY_VOCAB_DB&&m===EMBEDDED_DB&&d.length>0&&m.length>0)"),'real bank APIs return original arrays');
 assert.equal(requests.filter(isBank).length,before,'no duplicate bank fetch');
 await click('#openVocabProfile');
 await wait(()=>evalJS("document.getElementById('vocabProfileDetail')?.classList.contains('active')&&typeof window.WordDiagnosisUI==='object'&&document.querySelector('#vpDetailBody')?.innerText.includes('学习总览')"),'profile opens through the shared daily bank');
 assert(await evalJS("Array.from(document.querySelectorAll('#vpDetailBody [data-vp-tab]'),b=>b.textContent).join('|')==='学习总览|今日复习|能力诊断'"),'exactly three profile tabs, no search tab');
 assert(await evalJS("document.querySelector('#vpDetailBody [data-vp-lazy=trend] .vpFoldBody').innerHTML===''"),'trend not rendered before expansion');
 await click('#vpDetailBody [data-vp-lazy=trend] summary');
 await wait(()=>evalJS("document.querySelector('#vpDetailBody [data-vp-lazy=trend] .vpFoldBody').innerHTML.length>0"),'trend renders on expansion');
 await click('#vpDetailBody [data-vp-tab=ability]');
 await wait(()=>evalJS("!!document.querySelector('#vpDetailBody [data-word-diagnosis]')"),'ability diagnosis is an independent tab');
 await click('#vpDetailBody [data-vp-tab=week]');
 console.log('BROWSER PASS: original bank arrays reused and actual profile click');
 await click('#vocabProfileDetail .navHome');
 assert(await trainingLayout(),'profile lazy CSS does not change home layout after returning');
 await click('#openVocabProfile');
 await wait(()=>evalJS("document.getElementById('vocabProfileDetail')?.classList.contains('active')&&document.querySelector('#vpDetailBody')?.innerText.includes('学习总览')"),'profile reopens normally');
 assert(await evalJS("localStorage.getItem('indo_vocab_coach_daily_session_v1')===null"),'home and profile never generate a daily plan');
 await click('#vocabProfileDetail [data-vp-tab="today"]');
 await wait(()=>evalJS("document.getElementById('vpDetailBody')?.innerText.includes('三项练习各有多少词该复习')&&!document.getElementById('vpDetailBody').innerText.includes('今日针对性建议')"),'today review statistics retained without unified plan');
 assert(await evalJS("localStorage.getItem('indo_vocab_coach_daily_session_v1')===null"),'today statistics do not generate a plan');
 console.log('BROWSER PASS: retired daily plan absent, today statistics retained');
 await wait(()=>syncPending.length>0,'sync request made even while its response is delayed');
 assert(await evalJS("typeof window.WeaknessSync==='undefined'"),'sync response remains blocked');
 assert(await evalJS("ensureVocabCore()===ensureVocabCore()"),'core requests coalesce');
 await wait(()=>evalJS("window.VocabController?.dataReady()===true"),'existing vocabulary controller initializes');
 assert(!requests.some(p=>/\/vocab-(unified-renderer|bipa-toolbar-compact|unified-ui-guard|flip-content-fix)-/.test(p)),'no word-card presentation requests before vocabulary entry');
 await click('#vocabProfileDetail .navHome');
 await click('[data-home-module="vocab"]');
 await wait(()=>vocabPending.length&&requests.some(p=>p.endsWith('/vocab-flip-content-fix-20260917.js')),'later vocab scripts start downloading while renderer is held');
 assert(await evalJS("!window.__VOCAB_FLIP_CONTENT_FIX_20260917__"),'dependent vocabulary code has not executed early');
 holdVocab=false;vocabPending.splice(0).forEach(fn=>fn());
 await wait(()=>evalJS("document.getElementById('vocab').classList.contains('active')&&!!document.getElementById('librarySelect')&&window.VocabController.dataReady()&&!!document.getElementById('vocabUnifiedFlipBtn')&&window.__VOCAB_FLIP_CONTENT_FIX_20260917__"),'actual vocabulary entry and flash card after lazy presentation');
 await click('#vocabUnifiedFlipBtn');
 await wait(()=>evalJS("document.getElementById('vocabUnifiedCard')?.classList.contains('revealed')&&!!document.querySelector('#vocabUnifiedCard .vocabUnifiedCn')?.textContent.trim()"),'actual flip reveals meaning');
 assert(requests.some(p=>/\/vocab-unified-renderer-/.test(p)),'presentation requested on first entry');
 console.log('BROWSER PASS: no eager word-card presentation; actual click and flip');
 assert(holdSync,'vocabulary opens while sync request remains blocked');
 holdSync=false;syncPending.splice(0).forEach(fn=>fn());
 await wait(()=>evalJS("typeof window.WeaknessSync?.pull==='function'"),'independent weakness sync finishes');
 console.log('BROWSER PASS: vocabulary entry while sync is blocked; sync finishes independently');
 const readingRequest=p=>/\/(reading-sync|extensive-reading-history-ui)\.js$/.test(p);
 assert(!requests.some(readingRequest),'neither reading UI requested by home, courses, profile or vocabulary');
 await click('#vocab .navHome');
 await click('[data-home-module="reading"]');
 await wait(()=>evalJS("document.getElementById('extensive').classList.contains('active')&&!!document.querySelector('#extensiveBody .erParaText')?.textContent.trim()"),'actual extensive reading article');
 assert(requests.some(p=>p.endsWith('/extensive-reading-history-ui.js'))&&!requests.some(p=>p.endsWith('/reading-sync.js')),'only the chosen reading UI requested');
 await click('#extensive .erParaActions button[onclick*="toggleExtensiveParagraphCn"]');
 await wait(()=>evalJS("!!document.querySelector('#extensiveBody .erParaCn.show')"),'actual paragraph translation toggle');
 assert(!requests.some(p=>p.endsWith('/reading-word-lookup.js')),'reading does not request popup until word selection');
 await evalJS("(()=>{const e=document.querySelector('#extensiveBody .erParaText');const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const m=n.textContent.match(/[A-Za-z]{3,}/);if(m){const r=document.createRange();r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);getSelection().removeAllRanges();getSelection().addRange(r);document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));return true}}return false})()");
 await wait(()=>evalJS("!!document.querySelector('.rw-popup .rw-word')"),'actual selection opens lazy lookup');
 assert(requests.filter(p=>p.endsWith('/reading-word-lookup.js')).length===1,'lookup UI requested only on selection');
 console.log('BROWSER PASS: on-demand extensive reading and paragraph translation; real selection opens lazy lookup');
 await c('Page.navigate',{url:origin+prefix+'index.html?archive=1#readingPage'});
 await wait(()=>evalJS("document.getElementById('readingPage')?.classList.contains('active')&&!!document.querySelector('#readingBody .rl-text')?.textContent.trim()"),'direct historical reading route restores and renders',20000);
 assert(requests.some(p=>p.endsWith('/reading-sync.js')),'legacy archive UI requested only on entry');
 console.log('BROWSER PASS: direct historical reading route');
 assert(!requests.some(p=>p.endsWith('/listening-word-training.js')),'listening UI is not loaded by any earlier module');
 await click('#readingPage .navHome');
 assert(await evalJS("document.getElementById('listenQuickProgress').textContent==='今日已答 0 题'"),'homepage listening counter is available without UI');
 assert(!requests.some(p=>p.endsWith('/listening-word-training.css')),'listening stylesheet remains deferred through other routes');
 await click('#listenQuickCard');
 await wait(()=>evalJS("document.getElementById('listeningWords').classList.contains('active')&&!!document.getElementById('listenStartBtn')"),'actual listening entry');
 assert(requests.some(p=>p.endsWith('/listening-word-training.js')),'listening script requested on entry');
 assert(requests.some(p=>p.endsWith('/listening-word-training.css')),'listening stylesheet loaded on real entry');
 await click('#listenStartBtn');
 await wait(()=>evalJS("!!document.querySelector('#listeningWordBody .listenOption')"),'actual listening exercise has answer options');
 const answer=await evalJS("document.querySelector('#listeningWordBody .listenOption')?.textContent");assert(answer?.trim(),'nonempty real answer choices');
 console.log('BROWSER PASS: lazy listening entry and real exercise options');
 // Before moving either vocabulary bank off the homepage, cover the remaining consumers.
 await click('#listeningWords .navHome');
 const autoRequestsBefore=requests.filter(p=>p.endsWith('/automation-training.js')).length;
 assert.equal(await evalJS("typeof window.AutomationTrainingPage"),'undefined','fresh document has not requested automatic UI');
 await click('.homeShortcutQuick');
 await wait(()=>evalJS("document.getElementById('quickPractice')?.classList.contains('active')&&!!document.querySelector('#quickPracticeBody .v2-q .v2-opts button')?.textContent.trim()"),'actual quick practice answer options');
 await click('#quickPractice .navHome');
 await click('.homeShortcutAuto');
 await wait(()=>evalJS("document.getElementById('automationTraining')?.classList.contains('active')&&!!document.querySelector('#automationTrainingBody .autoCard .autoTask')?.textContent.trim()"),'actual automatic training task');
 await click('#automationTraining .navHome');
 await click('[data-home-module="weak"]');
 await wait(()=>evalJS("document.getElementById('weakness')?.classList.contains('active')&&!!document.querySelector('#weaknessBody .weakRestoreBtn')"),'actual weakness entry');
 assert.equal(requests.filter(p=>p.endsWith('/automation-training.js')).length,autoRequestsBefore+1,'automatic entry reuses the shared module in the same document');
 assert(requests.filter(p=>p.endsWith('/weakness-paging-roots.js')).length===1,'weakness UI is requested only on entry');
 console.log('BROWSER PASS: quick practice, automatic training and weakness entry; lazy modules each requested once');

})().catch(e=>{console.error(e.stack||e);console.error(chromeLog);process.exitCode=1}).finally(async()=>{
 try{ws?.close()}catch(e){}
 try{chrome?.kill('SIGKILL')}catch(e){}
 if(server){server.closeAllConnections?.();server.close()}
 await delay(150);try{fs.rmSync(profile,{recursive:true,force:true})}catch(e){}
});
