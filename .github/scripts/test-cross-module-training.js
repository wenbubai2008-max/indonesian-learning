'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../data/'+name),'utf8');
const eventHandlers=new Map(),store=new Map();
const root={
 DAILY_VOCAB_DB:[{word:'tunda',cn:'推迟'}],UNFAMILIAR_VOCAB_DB:[],
 localStorage:{getItem(k){return store.get(k)||null},setItem(k,v){store.set(k,String(v))},removeItem(k){store.delete(k)}},
 addEventListener(k,fn){const arr=eventHandlers.get(k)||[];arr.push(fn);eventHandlers.set(k,arr)},
 dispatchEvent(e){(eventHandlers.get(e.type)||[]).forEach(fn=>fn(e));return true}
};
const CustomEvent=function(type,o){this.type=type;this.detail=o&&o.detail};
vm.runInNewContext(read('weakness-pool.js'),{window:root,localStorage:root.localStorage,CustomEvent,Date,Map,Set,Object,String,Number,Array},{filename:'weakness-pool.js'});
const wp=root.WeaknessPool;
wp.recordPractice('tunda',false,{word:'tunda',cn:'推迟'});
for(let i=0;i<3;i++)wp.recordPractice('tunda',true,{word:'tunda',cn:'推迟'});
assert.equal(wp.get('tunda').right_streak,3);
assert.equal(wp.get('tunda').status,'active','Three recognition choices must not falsely mark a word mastered');
assert.equal(wp.get('tunda').mastered_reason,'');
wp.markMastered('tunda','explicit_user_mastered');
assert.equal(wp.get('tunda').status,'mastered','Explicit manual marking still works outside automatic practice');

// Weak-list filtering and its "I know" button must not mutate the authoritative mastery state.
const weakPage=read('weakness-paging-roots.js'),eligStart=weakPage.indexOf('  function eligibleRecords(){'),eligEnd=weakPage.indexOf('  function activeMapSnapshot(){',eligStart);
assert.ok(eligStart>0&&eligEnd>eligStart);
const weakRecords=[
 {word:'tunda',status:'active',reasons:['quick_wrong']},
 {word:'baru',status:'active',reasons:['manual_unknown']},
 {word:'lain',status:'active',reasons:['quick_wrong']}
];
let pending=new Set(['tunda']),hidden={baru:true};
const pageContext={
 pool:()=>({listActive:()=>weakRecords}),taughtSet:()=>new Set(['tunda','lain']),activeFilter:'all',signalGroups:x=>x.reasons,allowedSource:(x,taught)=>taught.has(x.word)&&x.status==='active'&&x.reasons.some(r=>['quick_wrong','manual_unknown'].includes(r)),
 window:{VocabStudyCoach:{pendingSet:()=>pending}},norm:s=>String(s||'').toLowerCase(),Set
};
const visible=vm.runInNewContext(weakPage.slice(eligStart,eligEnd)+"\neligibleRecords()",pageContext);
assert.deepEqual(Array.from(visible.map(x=>x.word)),['lain'],'Pending verification and untaught words are excluded from this view without changing status');
const actionStart=weakPage.indexOf('  function dismiss(word){'),actionEnd=weakPage.indexOf('  function pauseWord(word){',actionStart);
assert.ok(actionStart>0&&actionEnd>actionStart);
let requested=0,rendered=0;
vm.runInNewContext(weakPage.slice(actionStart,actionEnd)+"\ndismiss('tunda')",{
 window:{VocabStudyCoach:{requestVerification(word){requested++;return word==='tunda'}}},
 makeSession(){},render(){rendered++}
});
assert.equal(requested,1);
assert.equal(rendered,1,'Requesting verification should refresh the weak list');
assert.equal(wp.get('tunda').status,'mastered','The isolated button test must not independently change authoritative status');

// Extract the actual listening contrast chooser and supply a deterministic candidate pool.
const listening=read('listening-word-training.js'),start=listening.indexOf('  function nearestUnused(word){'),end=listening.indexOf('  function choicesFor(item){',start);
assert.ok(start>0&&end>start,'Listening contrast chooser boundaries must remain identifiable');
const fragment=listening.slice(start,end);
const pool=[{word:'mendukung'},{word:'menunduk'}],state={pool,queue:[pool[0]],pos:0};
const contrast=(allowed)=>vm.runInNewContext(fragment+"\nnearestUnused('mendukung')",{state,rootCoachEligible:()=>new Set(allowed),soundSimilarity:()=>0.85,Set});
assert.equal(contrast(['mendukung']),null,'An unassigned similar word cannot be inserted as a scored question');
assert.equal(contrast(['mendukung','menunduk']).word,'menunduk','A genuinely assigned similar word may be selected');
state.queue.push(pool[1]);
assert.equal(contrast(['mendukung','menunduk']),null,'A word already in the queue cannot be duplicated');

// Run the real automatic-training recorder on stage 3, preserving the self-check origin.
const automation=read('automation-training.js'),a=automation.indexOf('  function record(word,stage,result,item){'),b=automation.indexOf('  function markPlanDone(word,result){',a);
assert.ok(a>0&&b>a,'Automatic recorder boundaries must remain identifiable');
const states={},recordSrc=automation.slice(a,b);
const maintenance=read('training-maintenance.js'),startCert=maintenance.indexOf('  const STABLE_CLEARS='),endCert=maintenance.indexOf('  function backfillStable()',startCert);
assert(startCert>=0&&endCert>startCert);
const certifyStable=vm.runInNewContext(maintenance.slice(startCert,endCert)+';certifyStable;');
const recorded=vm.runInNewContext(recordSrc+"\nrecord('tunda',3,{ok:true,kind:'self_checked'},{word:'tunda'})",{
 stateMap:()=>states,saveState:s=>Object.assign(states,s),norm:s=>String(s||'').toLowerCase(),Date,
 HOUR:3600000,DAY:86400000,window:{dispatchEvent(){return true},WeaknessPool:null},CustomEvent,Number,Object
});
assert.equal(recorded.last_result,'self_checked','Stage 3 must retain user-confirmed status, not rewrite to machine-graded right');
assert.equal(recorded.stage,4,'Self-checked practice advances to delayed verification');

// 2026-10-14: the third delayed verification certifies mastery even when the word still carries its
// first-sight memory label; a listening weakness is a separate ability and keeps the word active.
wp.markWeak('lain',{word:'lain',cn:'别的'},'memory_fuzzy');
wp.markWeak('baru',{word:'baru',cn:'新'},'memory_dont');wp.markWeak('baru',{word:'baru',cn:'新'},'listening_wrong');
const stableCtx=()=>({stateMap:()=>states,saveState:s=>Object.assign(states,s),norm:s=>String(s||'').toLowerCase(),Date,
 HOUR:3600000,DAY:86400000,window:{dispatchEvent(){return true},WeaknessPool:wp,TrainingMaintenance:{certifyStable}},CustomEvent,Number,Object});
states.lain={word:'lain',stage:4,status:'active',verify_streak:2};states.baru={word:'baru',stage:4,status:'active',verify_streak:2};
assert.equal(vm.runInNewContext(recordSrc+"\nrecord('lain',4,{ok:true},{word:'lain'})",stableCtx()).status,'stable');
assert.equal(wp.get('lain').status,'mastered','Three delayed active verifications must clear memory_fuzzy and master the word');
assert.equal(wp.get('lain').mastered_reason,'automation_stable');
vm.runInNewContext(recordSrc+"\nrecord('baru',4,{ok:true},{word:'baru'})",stableCtx());
assert.equal(wp.get('baru').status,'active','A listening weakness keeps the word active after automation is stable');
assert.deepEqual(Array.from(wp.get('baru').reasons),['listening_wrong'],'Only non-listening reasons are cleared');
states.lain={word:'lain',stage:4,status:'active',verify_streak:1};
vm.runInNewContext(recordSrc+"\nrecord('lain',4,{ok:true},{word:'lain'})",stableCtx());

// 2026-11-30: fast lane (stage 1 within 5 s → stage 3, two verifications) and the stage-4 “模糊” result.
{
  const fs={},fctx=()=>({stateMap:()=>fs,saveState:x=>Object.assign(fs,x),norm:x=>String(x||'').toLowerCase(),Date,
   HOUR:3600000,DAY:86400000,window:{dispatchEvent(){return true},WeaknessPool:null},CustomEvent,Number,Object});
  const run=c=>vm.runInNewContext(recordSrc+'\n'+c,fctx());
  const quickOne=run("record('cepat',1,{ok:true,kind:'direct',recall_ms:2000},{word:'cepat'})");
  assert.equal(quickOne.stage,3,'A stage-1 answer within 5 s skips sentence choice');
  assert.equal(quickOne.fast_track,true);
  const slowOne=run("record('pelan',1,{ok:true,kind:'slow',recall_ms:8000},{word:'pelan'})");
  assert.equal(slowOne.stage,2,'A slower stage-1 answer keeps the normal path');
  assert.equal(slowOne.fast_track,false);
  fs.cepat.stage=4;fs.cepat.verify_streak=1;
  const fuzzy=run("record('cepat',4,{ok:true,kind:'hinted'},{word:'cepat'})");
  assert.equal(fuzzy.verify_streak,1,'A slow stage-4 choice (模糊) does not count as a verification');
  assert.equal(fuzzy.stage,4);assert.equal(fuzzy.last_result,'hinted');
  assert.equal(run("record('cepat',4,{ok:true,kind:'right'},{word:'cepat'})").status,'stable','Fast-lane words are stable after two verifications');
  fs.pelan.stage=4;fs.pelan.verify_streak=1;
  assert.equal(run("record('pelan',4,{ok:true,kind:'right'},{word:'pelan'})").status,'active','Normal words still need three verifications');
  const second=run("record('bangun',3,{ok:true,kind:'hinted'},{word:'bangun'})");
  assert.equal(second.stage,3,'A sentence built on the second try stays at stage 3');
  fs.bangun.fast_track=true;
  const lost=run("record('bangun',3,{ok:false,kind:'fail'},{word:'bangun'})");
  assert.equal(lost.fast_track,false,'Any failure leaves the fast lane');assert.equal(lost.stage,2);
}

// Exercise each real entrypoint's selection logic when its priority assignment is empty.
const quick=read('home-learning-upgrade-v2.js');
const qw=quick.indexOf('  function weightedPool(){'),qend=quick.indexOf('  function sampleWeighted(',qw);
assert.ok(qw>0&&qend>qw);
const optionalQuick=vm.runInNewContext(quick.slice(qw,qend)+'\nweightedPool()',{
  window:{VocabStudyCoach:{candidates(){return [{word:'tunda',cn:'推迟',score:5,kind:'new'}]}}},
  wordMap:()=>({tunda:{word:'tunda',cn:'推迟'}}),norm:x=>String(x).toLowerCase()
});
assert.equal(optionalQuick.length,1,'Quick choices still exist with zero quick priority tasks');

const enStart=listening.indexOf('  function rootCoachEligible(){'),enEnd=listening.indexOf('  function buildQueue(nextBatch){',enStart);
const assignedListen=vm.runInNewContext(listening.slice(enStart,enEnd)+'\nrootCoachEligible()',{
  window:{VocabStudyCoach:{candidates(){return [{word:'tunda'},{word:'supaya'}]}}},
  Date,Set,String
});
assert.deepEqual(Array.from(assignedListen).sort(),['supaya','tunda'],'Listening entrypoint lists only its own due candidates');

const ca=automation.indexOf('  function candidateList(){'),cb=automation.indexOf('  function loadPlan(){',ca);
assert.ok(ca>0&&cb>ca);
const optionalAuto=vm.runInNewContext(automation.slice(ca,cb)+'\ncandidateList()',{
  window:{VocabStudyCoach:{candidates(){return [{word:'tunda',cn:'推迟',score:5,stage:1,kind:'new'}]}}},
  norm:s=>String(s||'').toLowerCase()
});
assert.equal(optionalAuto.length,1,'Automatic training receives its independent due candidates');
assert.equal(vm.runInNewContext(automation.slice(ca,cb)+'\ncandidateList()', {window:{}}).length,0,'No independent auto selection if the shared scheduler is unavailable');
assert.equal(vm.runInNewContext(quick.slice(qw,qend)+'\nweightedPool()', {window:{}}).length,0,'No independent quick selection if the shared scheduler is unavailable');
assert.equal(vm.runInNewContext(listening.slice(enStart,enEnd)+'\nrootCoachEligible()', {window:{},Set}).size,0,'No independent listening selection if the shared scheduler is unavailable');

const ba=automation.indexOf('  function buildPlan(force){'),bb=automation.indexOf('  function savePlan(plan){',ba);
assert.ok(ba>0&&bb>ba);
const oldPlan={date:'2026-09-28',generated_at:1,words:[{word:'tunda',stage:1}],results:{tunda:{at:2,result:'right'}}};
let generated=0;
const persistentAuto=vm.runInNewContext(automation.slice(ba,bb)+'\nbuildPlan(false)',{
 today:()=>oldPlan.date,loadPlan:()=>oldPlan,candidateList(){generated++;return []},
 MAX_DAILY:8,Date,JSON,norm:s=>String(s||'').toLowerCase(),write(){throw Error('same-day plan must not be rewritten')}
});
assert.equal(persistentAuto,oldPlan,'Finished automation cards persist on refresh');
assert.equal(generated,0,'Refreshing an answered session must not call the unstable dynamic candidate list');

// 2026-10-14: lesson quiz errors map to exactly one core word (vocab or AM review_vocab), never a guess.
const signalCtx={window:{},document:{querySelector:()=>null},Map,CustomEvent};
vm.runInNewContext(read('lesson-answer-signal.js'),signalCtx);
const pick=signalCtx.window.LessonAnswerSignal.target;
const lessonAm={vocab:[{word:'menerapkan'},{word:'entahlah'},{word:'khas'}],review_vocab:['ngaret','nggak usah']};
assert.equal(pick(lessonAm,'ngarét','印尼人会说他又 ___ 了。').word,'ngaret','Accented display options and review_vocab words are matched');
assert.equal(pick(lessonAm,'Nggak usah','___ panik.').word,'nggak usah','Multi-word core words are matched');
assert.equal(pick(lessonAm,'menerapkannya','Toko ___ sistem baru.').word,'menerapkan','Clitic suffixes are allowed');
assert.equal(pick(lessonAm,'Entahlah, khas sekali','Pilih ___'),null,'Two candidates and no unique blank records nothing');
assert.equal(pick(lessonAm,'Entahlah, khas sekali','Pilih: entahlah ___').word,'khas','The core word missing from the question is the blank');
assert.equal(pick(lessonAm,'中文意思','khas 是什么意思？').word,'khas','A Chinese-answer question falls back to the single Indonesian word in the prompt');
const attribute=signalCtx.window.LessonAnswerSignal.attributable, current={...lessonAm,date:'2026-12-29'};
assert.equal(attribute(current,'Saya menerapkan aturan','Apa yang dilakukan?','Tidak tahu','','choice'),null,'comprehension answer is not lexical evidence');
assert.equal(attribute(current,'Saya menerapkan aturan','','Saya menerapkan cara lain','menerapkan','choice'),null,'wrong distractor preserves target word');
assert.equal(attribute(current,'Saya menerapkan aturan','','Saya melupakan aturan','menerapkan','choice').word,'menerapkan');
assert.equal(attribute(current,'menerapkannya','','','menerapkan','fill').word,'menerapkan');
assert.equal(attribute(current,'menerapkannya','','menerapkan','menerapkan','fill'),null,'clitic mistake alone is not evidence of forgetting the word');
assert.equal(attribute(current,'Saya menerapkan aturan','','aturan menerapkan saya','menerapkan','order'),null);
assert.equal(attribute(current,'Saya tahu','','tidak','menerapkan','choice'),null,'target must appear in answer');
assert.equal(attribute({...current,daily_test:{week_words:['tunda']}},'tunda','','batal','tunda','choice').word,'tunda','weekly target can be from earlier lesson');


// 2026-10-16 PR 3: automatic-training progress line (display only; reads the state, never writes it).
{
  const src=read('automation-training.js'),a=src.indexOf('  function whenText(ms,now){'),b=src.indexOf('  function',src.indexOf('  function progressText(st,now,after){')+10);
  assert.ok(a>0&&b>a,'progress helpers exist');
  const ctx={Intl,Date,Number,Math,Object};vm.runInNewContext(src.slice(a,b)+';this.p=progressText;',ctx);
  const p=ctx.p,now=Date.parse('2026-10-16T03:00:00Z'),H=3600000,Dd=24*H; // 10:00 Jakarta
  assert.equal(p(undefined,now,false),'第一次训练 · 阶段 1/4 · 隔天验证 0/3');
  assert.equal(p({attempts:1,last_at:now,stage:2,verify_streak:0,next_due:now+20*H,last_result:'direct'},now,true),'进入阶段 2/4 · 隔天验证 0/3 · 下次 明天 06:00');
  assert.equal(p({attempts:4,last_at:now,stage:4,verify_streak:2,next_due:now+4*Dd,last_result:'right'},now,true),'进入阶段 4/4 · 隔天验证 2/3 · 下次 10/20 10:00','cross-day count and date');
  assert.equal(p({attempts:3,last_at:now,stage:1,verify_streak:0,next_due:now+6*H,last_result:'fail'},now,true),'这次没通过 · 阶段 1/4 · 隔天验证 0/3 · 下次 今天 16:00');
  assert.match(p({attempts:6,last_at:now,stage:4,status:'stable',verify_streak:3,next_due:now+14*Dd},now,false),/^已稳定 · 隔天验证 3\/3 · 下次抽查 /);
  assert.equal(p({attempts:2,last_at:now-2*Dd,stage:3,verify_streak:1,next_due:now-H},now,false),'阶段 3/4 · 隔天验证 1/3','a due card does not repeat "现在到期"');
  assert.equal(p({attempts:3,last_at:now-2*Dd,stage:4,verify_streak:1,fast_track:true,next_due:now-H},now,false),'阶段 4/4 · 隔天验证 1/2 · 快车道','fast-lane words count to two');
}

// Exclusion is synced using existing weakness records. A skipped word is not mastered,
// is not eligible for training, and can be restored without losing its old state.
{
  wp.markWeak('tapir',{word:'tapir',cn:'貘'},'memory_fuzzy');
  wp.updateTrainingBatch(['tapir'],'exclude','rare');
  assert.equal(wp.isExcluded('tapir'),true);
  assert.equal(wp.listMastered().some(x=>x.word==='tapir'),false,'Skipping an obscure word is not mastery');
  assert.equal(wp.listActive().some(x=>x.word==='tapir'),false,'Excluded word leaves weak training');
  wp.recordPractice('tapir',false,{word:'tapir'});
  wp.recordListening('tapir',{word:'tapir'},'listening_wrong');
  assert.equal(wp.isExcluded('tapir'),true,'Practice cannot silently reactivate an excluded word');
  vm.runInNewContext(read('weakness-pool.js'),{window:root,localStorage:root.localStorage,CustomEvent,Date,Map,Set,Object,String,Number,Array},{filename:'weakness-pool.js'});
  const restored=root.WeaknessPool;
  assert.equal(restored.isExcluded('tapir'),true,'Exclusion survives reload/migration');
  restored.updateTrainingBatch(['tapir'],'restore');
  assert.equal(restored.get('tapir').status,'active');
  assert.ok(restored.get('tapir').reasons.includes('memory_fuzzy'),'Restored word keeps previous weak reasons');
  restored.updateTrainingBatch(['tunda'],'exclude','easy');
  assert.equal(restored.listMastered().some(x=>x.word==='tunda'),false);
  restored.updateTrainingBatch(['tunda'],'restore');
  assert.equal(restored.get('tunda').status,'mastered','Restored mastered state remains mastered');
  restored.updateTrainingBatch(['tapir'],'mastered');
  assert.equal(restored.listMastered().some(x=>x.word==='tapir'),true,'Explicit mastery clears training exclusion');
}
// Regression: each card or training lookup must NOT deserialize the full weakness pool again.
{
  const fresh=root.WeaknessPool;
  const originalGet=root.localStorage.getItem.bind(root.localStorage);
  let wholeReads=0;
  root.localStorage.getItem=k=>{if(k===fresh.KEY)wholeReads++;return originalGet(k)};
  for(let i=0;i<120;i++)fresh.isExcluded(i%2?'tapir':'tunda');
  assert.ok(wholeReads<=1,'Repeated isExcluded lookups share one cached Set');
  fresh.updateTrainingBatch(['tapir'],'exclude','rare');
  const afterWrite=wholeReads;
  assert.equal(fresh.isExcluded('tapir'),true,'A write invalidates the exclusion cache');
  assert.equal(wholeReads,afterWrite+1,'Cache rebuild reads the pool exactly once after a write');
  const beforeStorage=wholeReads;
  root.dispatchEvent({type:'storage',key:fresh.KEY});
  fresh.isExcluded('tapir');
  assert.equal(wholeReads,beforeStorage+1,'Cross-tab storage event invalidates the cache');
  fresh.updateTrainingBatch(['tapir'],'restore');
  assert.equal(fresh.isExcluded('tapir'),false);
  root.localStorage.getItem=originalGet;
}
console.log('Cross-module tests passed: exclusions, cached lookup, independent skill selectors and integrity.');
