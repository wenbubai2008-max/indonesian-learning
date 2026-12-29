#!/usr/bin/env node
'use strict';
// 2026-10-25 (user decision): the review-phase rules are staged dormant behind data/review-phase.json.
// Off (the committed state) must leave every count, validation result, ranking and context exactly as before;
// on, the new AM/PM structure, theme week and confirmed goals apply.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict');
const repo=path.resolve(__dirname,'..','..'),read=f=>JSON.parse(fs.readFileSync(path.join(repo,f),'utf8'));
const RP=require('./review-phase');
const {validate,collectReviewHistory}=require('./validate-lesson-candidate');
const {rank}=require('./review-rotation');
const {buildLessonContext}=require('./build-lesson-context');
const clone=x=>JSON.parse(JSON.stringify(x));
const codes=r=>new Set(r.errors.map(e=>e.code));
const w=v=>String(v.word).trim().toLowerCase();
let n=0;const t=(name,fn)=>{try{fn();n++;console.log('PASS '+name)}catch(e){e.message=name+': '+e.message;throw e}};
const index=read('data/daily/index.json'),rules=read('data/learning-pool-rules.json'),baseRuntime=read('data/learning-runtime.json'),themes=read('data/themes.json');
const ON={version:1,active:true,activated_at:'2026-10-12',theme_start_date:'2026-10-12',counts:read('data/review-phase.json').counts,recurrence_min:{am:6,pm:8},ranking:{skip_goal:'recognize',fast_bonus:8}};

t('missing or malformed current phase fails closed, pre-activation missing snapshot stays historical',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phase-config-'));
 try{
  assert.deepEqual(RP.load(root,'2026-09-29'),{active:false});
  assert.throws(()=>RP.load(root,'2026-12-29'),/Invalid or missing/);
  fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,'data/review-phase.json'),'{');
  assert.throws(()=>RP.load(root,'2026-12-29'),/Invalid or missing/);
  fs.writeFileSync(path.join(root,'data/review-phase.json'),JSON.stringify({active:false}));
  assert.deepEqual(RP.load(root,'2026-12-29'),{active:false});
  const config=read('data/review-phase.json');
  for(const key of ['pm_lite','am_confusable','pm_interact','weekly_test_size','counts']){
   const broken=clone(config);delete broken[key];
   fs.writeFileSync(path.join(root,'data/review-phase.json'),JSON.stringify(broken));
   assert.throws(()=>RP.load(root,'2026-12-29'),/Invalid or missing/,key);
  }
  fs.writeFileSync(path.join(root,'data/review-phase.json'),JSON.stringify(config));
  assert.equal(RP.load(root,'2026-12-29').active,true);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
// ---------- the switch itself ----------
t('committed switch is on from 2026-11-16 (user 2026-11-14); before that PM keeps historical 3-4 quota and uses five new from Nov 4',()=>{
  const p=RP.load();assert.equal(p.active,true);assert.equal(p.activated_at,'2026-11-16');assert.equal(p.theme_start_date,'2026-11-16');
  assert.deepEqual(RP.counts(p,'2026-11-03'),{am_cards:[10,10],am_reading:[80,120],pm_core:[10,12],pm_new:[3,4],pm_review:[4,6],pm_review_cycle:[4,9],pm_application:[2,3],pm_dialogue:[4,1e9]});
  assert.deepEqual(RP.counts(p,'2026-11-15'),{am_cards:[10,10],am_reading:[80,120],pm_core:[11,14],pm_new:[5,5],pm_review:[4,6],pm_review_cycle:[4,9],pm_application:[2,3],pm_dialogue:[4,1e9]});
  assert.equal(RP.describe('2026-11-15','am').active,false);assert.equal(RP.recurrenceMin(p,'2026-11-15','am'),null);
  assert.equal(RP.describe('2026-11-16','am').active,true);
});
t('phase CLI resolves historical PM quizzes, current lite PM and invalid dates without a crash',()=>{
  const {spawnSync}=require('node:child_process'),script=path.join(__dirname,'review-phase.js');
  const run=(date,session)=>spawnSync(process.execPath,[script,'--date',date,'--session',session],{encoding:'utf8'});
  for(const [date,expected] of [['2026-11-29',{choice:4,fill:3,order:2}],['2026-12-29',{choice:2,fill:1,order:1}]]){
    const r=run(date,'pm');assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout).test,expected);
  }
  const current=JSON.parse(run('2026-12-29','am').stdout);
  assert.deepEqual(current.counts.am_reading,[110,160]);
  assert.deepEqual(current.counts.pm_review_cycle,current.counts.pm_review);
  const invalid=run('2026-13-01','pm');assert.equal(invalid.status,2);assert.match(invalid.stderr,/--date YYYY-MM-DD required/);
});
t('the guard fallback (older trees without review-phase.js) uses the same old numbers',()=>{
  const g=fs.readFileSync(path.join(__dirname,'regression-guard.js'),'utf8').match(/const OLD_COUNTS = (\{[^\n]+\});/);
  assert.ok(g);assert.deepEqual(Function('return '+g[1])(),RP.counts({active:false},'2026-11-03'));
});
t('only active===true from activated_at on counts as on',()=>{
  assert.equal(RP.on({...ON,active:'true'},'2026-10-20'),false);
  assert.equal(RP.on({...ON,activated_at:null},'2026-10-20'),false);
  assert.equal(RP.on(ON,'2026-10-11'),false);assert.equal(RP.on(ON,'2026-10-12'),true);
  assert.equal(RP.on(null,'2026-10-12'),false);
  assert.deepEqual(RP.counts({...ON,activated_at:'2099-01-05'},'2026-10-20'),RP.counts({active:false},'2026-10-20'));
  assert.deepEqual(RP.counts(ON,'2026-10-20').am_cards,[5,7]);assert.equal(RP.recurrenceMin(ON,'2026-10-20','pm'),8);
});
t('theme week: Monday start, 3 core / 2 variation / transfer / weekly test, then the next theme; extends to 14 weeks and dynamically wraps',()=>{
  const role=d=>RP.dayPlan(ON,d,themes);
  assert.equal(role('2026-10-12').theme_id,'online-shop');assert.equal(role('2026-10-14').day_role,'core');
  assert.equal(role('2026-10-16').day_role,'variation');assert.equal(role('2026-10-17').day_role,'transfer');assert.equal(role('2026-10-18').day_role,'weekly_test');
  assert.equal(role('2026-10-19').theme_id,'logistics');assert.equal(role('2026-11-30').theme_id,'restaurant');
  const start=Date.parse(ON.theme_start_date+'T00:00:00Z');
  assert.equal(role(new Date(start+themes.themes.length*7*86400000).toISOString().slice(0,10)).theme_id,'online-shop');
  const actual=RP.load();
  for(const [i,id] of ['restaurant','market','transport','travel','banking-bills','home-services','lifestyle'].entries())assert.equal(RP.dayPlan(actual,new Date(Date.parse('2027-01-04T00:00:00Z')+i*7*86400000).toISOString().slice(0,10),themes).theme_id,id);
  assert.equal(RP.dayPlan({...ON,theme_start_date:'2026-10-13'},'2026-10-14',themes),null,'a start that is not a Monday is ignored');
  assert.equal(RP.dayPlan({active:false},'2026-10-14',themes),null);
});
t('confirmed goals: never opened while off; recognize skipped and fast flagged while on; suggestions file ignored',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rp-'));fs.mkdirSync(path.join(dir,'data'));
  fs.writeFileSync(path.join(dir,'data/vocab-goals.json'),JSON.stringify({words:{Jerapah:{goal:'recognize'},ternyata:{goal:'use',fast:true},namun:{goal:'unsure',fast:true}}}));
  const real=fs.readFileSync;let opened=0;fs.readFileSync=function(p,...a){if(String(p).endsWith('vocab-goals.json'))opened++;return real.call(this,p,...a)};
  try{const g=RP.goals({active:false},'2026-10-20',dir);assert.equal(g.skip.size+g.fast.size,0);assert.equal(opened,0,'goals file not read while off')}finally{fs.readFileSync=real}
  const g=RP.goals(ON,'2026-10-20',dir);
  assert.deepEqual([...g.skip],['jerapah']);assert.deepEqual([...g.fast],['ternyata']);assert.equal(g.bonus,8);
  fs.writeFileSync(path.join(dir,'data/vocab-goals.json'),JSON.stringify({observation_only:true,words:{jerapah:{goal:'recognize'}}}));
  assert.equal(RP.goals(ON,'2026-10-20',dir).skip.size,0,'an observation-only file is never used as confirmed goals');
});

// ---------- off = unchanged on every real lesson ----------
t('off: validator results on the last 14 days of real lessons are identical with and without the switch',()=>{
  const dates=index.dates.map(r=>r.date).sort().slice(-14);let compared=0;
  for(const d of dates)for(const s of ['am','pm']){
    const f='data/daily/'+d+'-'+s+'.json';if(!fs.existsSync(path.join(repo,f)))continue;
    const prev=new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);
    const opt=p=>fs.existsSync(path.join(repo,p))?read(p):null;
    const args={lesson:read(f),index,runtime:baseRuntime,rules,expectedDate:d,expectedSession:s,sameDayAm:opt('data/daily/'+d+'-am.json'),previousPm:opt('data/daily/'+prev+'-pm.json'),reviewHistory:collectReviewHistory(index,d,s,read)};
    // Off is pinned explicitly: lessons on or after the real activation day (2026-11-16) follow the phase rules by
    // default; before it, the committed switch must still give exactly the off result.
    const base=JSON.stringify(validate({...args,reviewPhase:{active:false}}));
    if(d<RP.load().activated_at)assert.equal(JSON.stringify(validate(args)),base,f+' changed by the committed switch before its activation day');
    for(const reviewPhase of [{...ON,active:false},{...ON,activated_at:'2099-01-05'},null])
      assert.equal(JSON.stringify(validate({...args,reviewPhase})),base,f+' changed with '+JSON.stringify(reviewPhase&&{active:reviewPhase.active,at:reviewPhase.activated_at}));
    compared++;
  }
  assert.ok(compared>=20,'compared '+compared+' lessons');
});
t('off: ranking without goals equals ranking with empty goal sets',()=>{
  const d='2026-10-25',hist=collectReviewHistory(index,d,'pm',read),am=read('data/daily/2026-10-25-am.json');
  const base={date:d,session:'pm',runtime:baseRuntime,rotation:rules.review_rotation,reviewHistory:hist,reviewCount:5,amVocab:am.vocab.map(w),amReview:am.review_vocab};
  const g=RP.goals({active:false},d);
  assert.equal(JSON.stringify(rank({...base,goalSkip:g.skip,goalFast:g.fast,goalBonus:g.bonus})),JSON.stringify(rank(base)));
});

// ---------- on: ranking ----------
t('on: recognize words leave the core cards; fast words get the bonus',()=>{
  const d='2026-10-25',hist=collectReviewHistory(index,d,'pm',read),am=read('data/daily/2026-10-25-am.json');
  const base={date:d,session:'pm',runtime:baseRuntime,rotation:rules.review_rotation,reviewHistory:hist,reviewCount:5,amVocab:am.vocab.map(w),amReview:am.review_vocab};
  const plain=rank(base),top=plain.recommended_review[0],other=plain.ranking_top.find(x=>!plain.recommended_review.includes(x.word)).word;
  const r=rank({...base,goalSkip:new Set([top]),goalFast:new Set([other]),goalBonus:8});
  assert.ok(!r.recommended_review.includes(top)&&!r.ranking_top.some(x=>x.word===top),'skipped word gone');
  assert.ok(r.ranking_top.find(x=>x.word===other).reasons.includes('goal_fast(+8)'));
  assert.equal(r.recommended_review.length,plain.recommended_review.length,'slot count kept');
});

// ---------- on: 08:00 表达难点课 ----------
const am14=read('data/daily/2026-10-14-am.json'),amWords=am14.vocab.map(w);
const row=x=>[x,2,0,'','','','',''];
function rtWith(words){const rt=clone(baseRuntime);rt.new_pool=[];rt.new_pool_dont=[];rt.new_pool_fuzzy=[];rt.new_pool_unclassified=[];rt.oral_new_pool=[];rt.oral_new_pool_dont=[];
  const have=new Set(rt.review_pool.map(r=>String(r[0]).toLowerCase()));for(const x of words)if(!have.has(x))rt.review_pool.push(row(x));return rt}
const rtAm=rtWith([...amWords,...am14.review_vocab.map(s=>s.toLowerCase())]);
function phaseAm(){
  const L=clone(am14),six=amWords.slice(0,6);
  L.vocab=L.vocab.slice(0,6);L.vocab.forEach(v=>v.is_oral_new=false);L.cycle_vocab=six;
  L.reading.text=L.reading.text.split(/\s+/).slice(0,70).join(' ');
  L.review_cards={recall:six.slice(0,4).map(x=>({cn:'提示',id:x})),contrasts:[{items:[{id:six[0],cn:'甲'},{id:six[1],cn:'乙'}],note:'区别'}],apply:[{word:six[2],usage:'用法',examples:[{id:'contoh',cn:'例'}]}]};
  L.phase={theme_id:'online-shop',day_role:'core'};
  // One of the two focus patterns is a frame of this week's functions (2026-10-31), with its example in the lesson.
  L.sentences[0].text='Menurut resi, paketnya seharusnya sampai kemarin.';
  L.lesson_focus={words:six.slice(0,3),patterns:[{pattern:'Menurut …, … seharusnya …',function:'state-problem',cn:'按……，……本该……',example:'Menurut resi, paketnya seharusnya sampai kemarin.',example_cn:'根据运单，包裹本该昨天到。'},{pattern:'自由句型',cn:'自由',example:L.sentences[1].text,example_cn:L.sentences[1].cn}]};
  return L;
}
const runAm=(L,reviewPhase=ON)=>codes(validate({lesson:L,index,runtime:rtAm,rules,expectedDate:'2026-10-14',expectedSession:'am',sameDayAm:null,previousPm:null,reviewHistory:[],reviewPhase,themes}));
const PHASE_CODES=['PHASE_FUNCTION_MISSING','PHASE_FUNCTION_INVALID','LESSON_FOCUS_PATTERN','LESSON_FOCUS_INVALID','LESSON_FOCUS_WORD','AM_CORE_COUNT','READING_INVALID','PHASE_AM_CONTRAST_MISSING','PHASE_TAG_MISSING','PHASE_TAG_MISMATCH','CYCLE_NOT_ACTIVE','CYCLE_NEW_REQUIRED','CYCLE_VOCAB_MISMATCH','CYCLE_WORD_INELIGIBLE','CYCLE_ORAL_FLAG','AM_REVIEW_CARDS_INVALID','AM_REVIEW_CARDS_ANSWER'];
t('on AM: 6 cycle cards, 70-word reading, contrast cards and theme tag pass every phase rule',()=>{
  const c=runAm(phaseAm());for(const k of PHASE_CODES)assert.ok(!c.has(k),k);
});
t('on AM: the same lesson is refused while the switch is off (10 cards, 80-120 reading words required)',()=>{
  const c=runAm(phaseAm(),{active:false});assert.ok(c.has('AM_CORE_COUNT')&&c.has('READING_INVALID'));
});
t('on AM: 10 cards, missing contrasts, missing or wrong theme tag are refused',()=>{
  const ten=clone(am14);ten.cycle_vocab=amWords;ten.vocab.forEach(v=>v.is_oral_new=false);ten.phase={theme_id:'online-shop',day_role:'core'};
  assert.ok(runAm(ten).has('AM_CORE_COUNT'));
  const a=phaseAm();delete a.review_cards;assert.ok(runAm(a).has('PHASE_AM_CONTRAST_MISSING'));
  const b=phaseAm();delete b.phase;assert.ok(runAm(b).has('PHASE_TAG_MISSING'));
  const c=phaseAm();c.phase={theme_id:'logistics',day_role:'core'};assert.ok(runAm(c).has('PHASE_TAG_MISMATCH'));
});

t('on: weekly function frames: one focus pattern must be a frame of this week, tagged and really used',()=>{
  const a=phaseAm();delete a.lesson_focus.patterns[0].function;assert.ok(runAm(a).has('PHASE_FUNCTION_MISSING'),'untagged');
  const b=phaseAm();b.lesson_focus.patterns[0].function='ask-status';assert.ok(runAm(b).has('PHASE_FUNCTION_INVALID'),'function of another theme');
  const c=phaseAm();c.lesson_focus.patterns[0].pattern='Menurut …, … harus …';assert.ok(runAm(c).has('PHASE_FUNCTION_INVALID'),'not one of the frames');
  const d=phaseAm();d.sentences[0].text='Menurut resi, paketnya sampai kemarin.';d.lesson_focus.patterns[0].example=d.sentences[0].text;assert.ok(runAm(d).has('PHASE_FUNCTION_INVALID'),'example does not use the frame');
  assert.ok(!runAm(phaseAm(),{active:false}).has('PHASE_FUNCTION_MISSING'),'off: no function rule');
  const plan=RP.dayPlan(ON,'2026-10-19',themes);assert.equal(plan.theme_id,'logistics');assert.ok(plan.functions.length>=2);
  for(const th of themes.themes){assert.ok(th.functions.length>=2&&th.functions.length<=3,th.id);for(const f of th.functions)assert.ok(f.frames.length>=2&&f.frames.every(x=>x.id.includes('…')&&x.cn),th.id+'/'+f.id)}
});

// ---------- on: 08:00 weekly serial story (2026-11-16 user decision, REVIEW-PHASE.md 2.1) ----------
const ONS={...ON,story:{from:'2026-10-13',reading:[110,160]}};
function storyAm(ep,extra={}){const L=phaseAm(),words=am14.reading.text.split(/\s+/);let a=[];while(a.length<120)a=a.concat(words);
  L.reading.text=a.slice(0,120).join(' ');L.reading.title='Paket yang Tersesat · 迷路的包裹';
  L.story={series:'Toko Bu Narti · 纳尔蒂太太的网店',episode:ep,...(ep>1?{previously_cn:'上集：顾客催单。'}:{}),...extra};return L}
const ep=(d,n,series='Toko Bu Narti · 纳尔蒂太太的网店')=>({date:d,session:'am',story:{series,episode:n},reading:{title:'第'+n+'集'}});
const runS=(L,weekAms,reviewPhase=ONS)=>codes(validate({lesson:L,index,runtime:rtAm,rules,expectedDate:'2026-10-14',expectedSession:'am',sameDayAm:null,previousPm:null,reviewHistory:[],reviewPhase,themes,weekAms}));
const STORY=['PHASE_AM_STORY_MISSING','PHASE_AM_STORY_INVALID','PHASE_AM_STORY_EPISODE','PHASE_AM_STORY_SERIES','READING_INVALID'];
t('story: from story.from every review-phase AM is an episode of this week\'s serial, 110-160 reading words',()=>{
  const ok=runS(storyAm(1),[]);for(const k of [...STORY,...PHASE_CODES])assert.ok(!ok.has(k),k);
  const a=runS(phaseAm(),[]);assert.ok(a.has('PHASE_AM_STORY_MISSING')&&a.has('READING_INVALID'),'no story, 70-word reading');
  const b=storyAm(1);b.reading.title='';assert.ok(runS(b,[]).has('PHASE_AM_STORY_INVALID'),'episode title required');
  const c=storyAm(1,{next_cn:''});assert.ok(runS(c,[]).has('PHASE_AM_STORY_INVALID'),'empty next_cn');
});
t('story: episode continues this week\'s published episodes, same series, recap from episode 2',()=>{
  const week=[ep('2026-10-13',1)];
  for(const k of STORY)assert.ok(!runS(storyAm(2),week).has(k),k);
  assert.ok(runS(storyAm(1),week).has('PHASE_AM_STORY_EPISODE'),'episode must be 2');
  const n=storyAm(2);delete n.story.previously_cn;assert.ok(runS(n,week).has('PHASE_AM_STORY_INVALID'),'recap required');
  const s=storyAm(2);s.story.series='Cerita Lain · 另一个故事';assert.ok(runS(s,week).has('PHASE_AM_STORY_SERIES'),'series fixed all week');
  assert.ok(!runS(storyAm(1),[ep('2026-10-11',6)]).has('PHASE_AM_STORY_EPISODE'),'last week\'s episodes do not count');
  assert.ok(!runS(storyAm(1),[{date:'2026-10-13',session:'am'}]).has('PHASE_AM_STORY_EPISODE'),'a lesson without story is not an episode');
  const p=RP.storyPlan(ONS,'2026-10-14',[ep('2026-10-13',1),ep('2026-10-14',2)]);assert.equal(p.episode,2,'the lesson itself is not counted');
  assert.equal(p.week_start,'2026-10-12');assert.equal(p.series,'Toko Bu Narti · 纳尔蒂太太的网店');
});
t('story: off, before story.from or without story config, nothing changes',()=>{
  for(const ph of [{...ONS,active:false},ON,{...ONS,story:{from:'2026-10-15'}}]){const c=runS(phaseAm(),[],ph);assert.ok(!c.has('PHASE_AM_STORY_MISSING'),JSON.stringify(ph.story||null));}
  assert.equal(RP.storyRule({...ONS,active:false},'2026-10-14'),null);assert.equal(RP.storyRule(ONS,'2026-10-12'),null);
  assert.deepEqual(RP.storyRule({...ONS,story:{from:'2026-10-13'}},'2026-10-14').reading,[110,160],'default length');
  const committed=RP.load();assert.equal(committed.story.from,'2026-11-17');assert.deepEqual(committed.story.reading,[110,160]);
});

// ---------- on: slim 08:00 back half (2026-11-17 user decision, REVIEW-PHASE.md 2.2) ----------
const ONA={...ON,am_slim:{from:'2026-10-13'}};
function slimAm(){const L=phaseAm(),rv=(L.review_vocab||[]).slice(0,4);
  L.output={...L.output,frame:'Mohon maaf, Kak, …… . Paketnya …… , jadi …… .'};
  L.review_cards={recall:rv.map(x=>({cn:'提示',id:x})),contrasts:L.review_cards.contrasts.slice(0,1)};return L}
const runA=(L,ph,extra={})=>codes(validate({lesson:L,index,runtime:rtAm,rules,expectedDate:'2026-10-14',expectedSession:'am',sameDayAm:null,previousPm:null,reviewHistory:[],reviewPhase:ph,themes,...extra}));
const ASLIM=['PHASE_AM_SLIM_OUTPUT','PHASE_AM_SLIM_REVIEW_CARDS','AM_REVIEW_CARDS_INVALID','AM_REVIEW_CARDS_ANSWER','AM_OUTPUT_INVALID'];
t('slim AM: framed output, recall only non-card review words, no frames/apply, 1-3 contrasts',()=>{
  const ok=runA(slimAm(),ONA);for(const k of ASLIM)assert.ok(!ok.has(k),k);
  const a=slimAm();delete a.output.frame;assert.ok(runA(a,ONA).has('PHASE_AM_SLIM_OUTPUT'),'frame required');
  const b=slimAm();b.output.frame='Mohon maaf.';assert.ok(runA(b,ONA).has('PHASE_AM_SLIM_OUTPUT'),'frame needs blanks');
  const c=slimAm();c.review_cards.recall.push({cn:'卡片词',id:c.vocab[0].word});assert.ok(runA(c,ONA).has('PHASE_AM_SLIM_REVIEW_CARDS'),'a word card in recall');
  const d=slimAm();d.review_cards.apply=[{word:'x',usage:'u',examples:[{id:'contoh',cn:'例'}]}];assert.ok(runA(d,ONA).has('PHASE_AM_SLIM_REVIEW_CARDS'),'apply removed');
  const e=slimAm();e.review_cards.frames=['Ternyata …'];assert.ok(runA(e,ONA).has('PHASE_AM_SLIM_REVIEW_CARDS'),'frames removed');
  const g=slimAm();const c0=g.review_cards.contrasts[0];g.review_cards.contrasts=[c0,c0,c0,c0];assert.ok(runA(g,ONA).has('PHASE_AM_SLIM_REVIEW_CARDS'),'at most 3 contrasts');
});
t('slim AM: off, before am_slim.from or without the config, the old review_cards contract still applies',()=>{
  for(const ph of [ON,{...ONA,am_slim:{from:'2026-10-15'}}]){assert.ok(runA(slimAm(),ph).has('AM_REVIEW_CARDS_INVALID'),JSON.stringify(ph.am_slim||null)+': apply still required');
    const old=runA(phaseAm(),ph);for(const k of ASLIM)assert.ok(!old.has(k),k);}
  assert.equal(RP.amSlim({...ONA,active:false},'2026-10-14'),false);assert.equal(RP.amSlim(ONA,'2026-10-14'),true);
  assert.equal(RP.load().am_slim.from,'2026-11-18');
});

// ---------- on: 中文 → 选印尼语 sentence quiz (2026-11-17 user decision, REVIEW-PHASE.md 2.5) ----------
const ONZ={...ONA,am_zh2id:{from:'2026-10-13'}};
function zq(target,cn){const t=String(target);return {kind:'zh2id',question:cn,target:t,point:'sudah / pernah',
  options:['Aku sudah '+t+' di sini.','Aku pernah '+t+' di sini.','Aku belum '+t+' di sini.','Aku masih '+t+' di sini.'],
  answer_index:0,answer:'Aku sudah '+t+' di sini.',explain:'sudah 表示已经，pernah 是曾经。'}}
function zhAm(){const L=slimAm();const rv=L.review_vocab,w=L.vocab[0].word;L.quiz=[L.quiz[0],zq(rv[0],'我已经在这里了。'),zq(w,'我已经在这儿做了。')];return L}
const ZH=['PHASE_AM_ZH2ID_COUNT','PHASE_AM_ZH2ID_INVALID','PHASE_AM_ZH2ID_EASY','AM_REVIEW_QUIZ_MISSING','QUESTION_INVALID','ANSWER_MISMATCH','AM_QUIZ_ANSWER_LEAK'];
t('zh2id AM: 2 sentence items with near-miss options; a review_vocab target satisfies the review-quiz rule',()=>{
  const ok=runA(zhAm(),ONZ);for(const k of ZH)assert.ok(!ok.has(k),k);
  const a=zhAm();a.quiz[2]={...a.quiz[0]};assert.ok(runA(a,ONZ).has('PHASE_AM_ZH2ID_COUNT'),'two items required');
  const b=zhAm();b.quiz[1].options[3]='Saya mau pulang ke rumah ibu sekarang juga.';assert.ok(runA(b,ONZ).has('PHASE_AM_ZH2ID_EASY'),'unrelated distractor');
  const c=zhAm();c.quiz[1].target='tidakada';assert.ok(runA(c,ONZ).has('PHASE_AM_ZH2ID_INVALID'),'target must be taught');
  const d=zhAm();d.quiz[1].question='Aku sudah di sini.';assert.ok(runA(d,ONZ).has('PHASE_AM_ZH2ID_INVALID'),'question must be Chinese');
  const e=zhAm();e.quiz[1].options[1]='我曾经在这里。';assert.ok(runA(e,ONZ).has('PHASE_AM_ZH2ID_INVALID'),'options are Indonesian');
  const f=zhAm();delete f.quiz[1].point;assert.ok(runA(f,ONZ).has('PHASE_AM_ZH2ID_INVALID'),'point required');
  const g=zhAm();g.quiz[2].target=g.quiz[1].target;g.quiz[2]=zq(g.quiz[1].target,'我还在这里。');assert.ok(runA(g,ONZ).has('PHASE_AM_ZH2ID_COUNT'),'different targets');
});
t('choice language gate: ordinary AM prompt in Indonesian, active zh2id stays Chinese',()=>{
  const x=zhAm();x.quiz[0].question='Apa yang terjadi?';const extra={choiceLanguageFrom:'2026-10-14'};
  assert.ok(!runA(x,ONZ,extra).has('CHOICE_PROMPT_LANGUAGE'));
  x.quiz[0].question='发生了什么？';assert.ok(runA(x,ONZ,extra).has('CHOICE_PROMPT_LANGUAGE'));
  x.quiz[0].question='Apa yang terjadi?';assert.ok(runA(x,ONA,extra).has('CHOICE_PROMPT_LANGUAGE'),'inactive zh2id tag cannot bypass language gate');
});
t('zh2id AM: off, or before am_zh2id.from, the old quiz contract still applies',()=>{
  for(const ph of [ONA,{...ONZ,am_zh2id:{from:'2026-10-15'}}]){const c=runA(slimAm(),ph);for(const k of ZH)assert.ok(!c.has(k),k);}
  assert.equal(RP.amZh2id({...ONZ,active:false},'2026-10-14'),false);assert.equal(RP.amZh2id(ONZ,'2026-10-14'),true);
  assert.equal(RP.load().am_zh2id.from,'2026-11-18');
});

// ---------- on: 18:00 任务课 ----------
const pm14=read('data/daily/2026-10-14-pm.json');
function phasePm(){
  const L=clone(pm14);
  L.vocab=L.vocab.filter(v=>v.source_group!=='new');L.new_words=[]; // 5 review + 2 application = 7 cards, no new words left
  L.dialogue.lines.push({speaker:'A',id:'Baik, terima kasih.',cn:'好的，谢谢。'});L.dialogue.twist=3;
  L.rewrite[0].kind='twist';L.phase={theme_id:'online-shop',day_role:'core'};
  return L;
}
const sameAm=phaseAm(),rtPm=rtWith([...pm14.vocab.map(w),...amWords]);
const runPm=(L,reviewPhase=ON,extra={})=>codes(validate({lesson:L,index:extra.index||index,runtime:extra.runtime||rtPm,rules,expectedDate:extra.date||'2026-10-14',expectedSession:'pm',sameDayAm:extra.am||sameAm,previousPm:null,reviewHistory:extra.history||[],reviewPhase,themes,themeWords:extra.themeWords}));
const PM_PHASE=['PM_CORE_COUNT','PM_GROUP_COUNT','PM_DIALOGUE_INVALID','PHASE_PM_TWIST','PHASE_TAG_MISSING','PHASE_TAG_MISMATCH'];
t('on PM: 7 cards (0 new / 5 review / 2 application), 8-line dialogue with a twist pass every phase rule',()=>{
  const c=runPm(phasePm());for(const k of PM_PHASE)assert.ok(!c.has(k),k);
});
t('on PM: missing twist, twist on line 0, no twist rewrite, 7-line dialogue, 10 cards are refused',()=>{
  const a=phasePm();delete a.dialogue.twist;assert.ok(runPm(a).has('PHASE_PM_TWIST'));
  const b=phasePm();b.dialogue.twist=0;assert.ok(runPm(b).has('PHASE_PM_TWIST'));
  const c=phasePm();delete c.rewrite[0].kind;assert.ok(runPm(c).has('PHASE_PM_TWIST'));
  const d=phasePm();d.dialogue.lines.pop();assert.ok(runPm(d).has('PM_DIALOGUE_INVALID'));
  assert.ok(runPm(clone(pm14)).has('PM_CORE_COUNT'));
});
// ---------- on: slim 18:00 back half (2026-11-16 user decision, REVIEW-PHASE.md 3.1) ----------
const ONP={...ON,pm_slim:{from:'2026-10-13'}};
function slimPm(){const L=phasePm();L.rewrite=[{...L.rewrite[0],kind:'twist',frame:'Mohon maaf, Kak, …… . Kakak bebas pilih: …… atau …… .'}];
  delete L.daily_test.self_check;
  L.review={title:'可选 · 30 秒复述',steps:['用今天的 3 个词，30 秒说说这件事怎么解决的。'],retell_reference:'Pembeli mau tukar ukuran, tapi ukurannya kosong. Admin minta maaf dan kasih dua pilihan.',retell_reference_cn:'买家想换尺码，但尺码断货了。客服道歉并给了两个选择。'};return L}
const SLIM=['PM_REWRITE_INVALID','PHASE_PM_SLIM_REWRITE','PM_SELF_CHECK_INVALID','PHASE_PM_SLIM_REVIEW','PM_FINAL_REVIEW_INVALID','PHASE_PM_TWIST'];
t('slim PM: one twist rewrite with a frame, no self_check, one retell step with a reference',()=>{
  const ok=runPm(slimPm(),ONP);for(const k of SLIM)assert.ok(!ok.has(k),k);
  const a=slimPm();delete a.rewrite[0].frame;assert.ok(runPm(a,ONP).has('PHASE_PM_SLIM_REWRITE'),'frame required');
  const b=slimPm();b.rewrite[0].frame='Mohon maaf, Kak.';assert.ok(runPm(b,ONP).has('PHASE_PM_SLIM_REWRITE'),'frame needs blanks');
  const c=slimPm();c.rewrite.push({...pm14.rewrite[1]});assert.ok(runPm(c,ONP).has('PHASE_PM_SLIM_REWRITE'),'a second ordinary rewrite');
  const d=slimPm();d.rewrite.push({...pm14.rewrite[1],kind:'challenge'});assert.ok(!runPm(d,ONP).has('PHASE_PM_SLIM_REWRITE'),'Sunday challenge allowed');
  const e=slimPm();e.daily_test.self_check=['x'];assert.ok(runPm(e,ONP).has('PM_SELF_CHECK_INVALID'),'self_check removed');
  const f=slimPm();delete f.review.retell_reference;assert.ok(runPm(f,ONP).has('PHASE_PM_SLIM_REVIEW'),'reference retell');
  const g=slimPm();g.review.steps.push('另一步');assert.ok(runPm(g,ONP).has('PHASE_PM_SLIM_REVIEW'),'one step only');
});
// ---------- 藏台词 practice dialogue (2026-11-17 user decision, REVIEW-PHASE.md 3.1 item 5) ----------
const ONQ={...ONP,pm_practice:{from:'2026-10-13'}};
function practicePm(){const L=slimPm(),dl=L.dialogue.lines,sp=[...new Set(dl.map(l=>l.speaker))];
  L.dialogue.practice={role:sp[1]||sp[0],lines:[
    {speaker:sp[0],id:'Halo, ada yang bisa dibantu?',cn:'你好，有什么能帮你？'},
    {speaker:sp[1]||sp[0],id:'Saya mau tanya soal pesanan.',cn:'我想问一下订单。'},
    {speaker:sp[0],id:dl[2].id.split(/\s+/).slice(0,8).join(' '),cn:'好的。'},
    {speaker:sp[1]||sp[0],id:'Oke, makasih ya.',cn:'好，谢谢。'}]};return L}
t('practice PM: a short reworded practice version of the dialogue is required from pm_practice.from',()=>{
  assert.ok(!runPm(practicePm(),ONQ).has('PHASE_PM_PRACTICE'),'valid practice');
  assert.ok(runPm(slimPm(),ONQ).has('PHASE_PM_PRACTICE'),'missing practice');
  const a=practicePm();a.dialogue.practice.role='Nobody';assert.ok(runPm(a,ONQ).has('PHASE_PM_PRACTICE'),'role must be a speaker');
  const b=practicePm();b.dialogue.practice.lines[1].id='satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas dua belas';assert.ok(runPm(b,ONQ).has('PHASE_PM_PRACTICE'),'≤12 words');
  const c=practicePm();c.dialogue.practice.lines=c.dialogue.lines.slice(0,4).map(l=>({speaker:l.speaker,id:l.id,cn:l.cn}));assert.ok(runPm(c,ONQ).has('PHASE_PM_PRACTICE'),'copied verbatim');
  const d=practicePm();d.dialogue.practice.lines=d.dialogue.practice.lines.slice(0,3);assert.ok(runPm(d,ONQ).has('PHASE_PM_PRACTICE'),'4-6 lines');
  assert.ok(!runPm(slimPm(),ONP).has('PHASE_PM_PRACTICE'),'off before pm_practice.from');
  assert.equal(RP.load().pm_practice.from,'2026-11-18');
});
t('everyday: optional card field, must be a non-empty string when present',()=>{
  const a=slimPm();a.vocab[0].everyday='日常多说 upload / di-upload';assert.ok(!runPm(a,ONP).has('VOCAB_EVERYDAY_INVALID'));
  const b=slimPm();b.vocab[0].everyday='';assert.ok(runPm(b,ONP).has('VOCAB_EVERYDAY_INVALID'));
});
t('slim PM: off, before pm_slim.from or without the config, the old 3-4 rewrite contract still applies',()=>{
  for(const ph of [ON,{...ONP,pm_slim:{from:'2026-10-15'}}]){const c=runPm(slimPm(),ph);assert.ok(c.has('PM_REWRITE_INVALID')&&c.has('PM_SELF_CHECK_INVALID'),JSON.stringify(ph.pm_slim||null));
    const old=runPm(phasePm(),ph);for(const k of SLIM)assert.ok(!old.has(k),k);}
  assert.equal(RP.pmSlim({...ONP,active:false},'2026-10-14'),false);assert.equal(RP.pmSlim(ONP,'2026-10-14'),true);
  assert.equal(RP.load().pm_slim.from,'2026-11-17');
});
t('on PM: the 6-card morning counts as the published same-day AM; off it would not',()=>{
  // AM_PREREQUISITE_MISSING also needs index am=true for 2026-10-14, which the real index has.
  assert.ok(!runPm(phasePm()).has('AM_PREREQUISITE_MISSING'));
  assert.ok(runPm(phasePm(),{active:false}).has('AM_PREREQUISITE_MISSING'));
});
t('on Sunday PM: week_words must come from this week and be tested',()=>{
  const sun='2026-10-18',week=[{date:'2026-10-13',session:'am',vocab:amWords.slice(0,8).map(x=>({word:x})),review_vocab:[]}];
  const base=()=>{const L=phasePm();L.date=sun;L.phase={theme_id:'online-shop',day_role:'weekly_test'};return L};
  const tested=amWords.filter(x=>JSON.stringify(pm14.daily_test.questions).toLowerCase().includes(x));
  const run=L=>runPm(L,ON,{date:sun,history:week,am:{...sameAm,date:sun}});
  const a=base();assert.ok(run(a).has('PHASE_WEEKLY_TEST'),'week_words required');
  const b=base();b.daily_test.week_words=amWords.slice(0,6);
  b.daily_test.questions[0].prompt+=' '+amWords.slice(0,6).join(' ');assert.ok(!run(b).has('PHASE_WEEKLY_TEST'),'6 week words, all tested');
  const c=base();c.daily_test.week_words=[...amWords.slice(0,5),'kata-lain'];c.daily_test.questions[0].prompt+=' '+c.daily_test.week_words.join(' ');assert.ok(run(c).has('PHASE_WEEKLY_TEST'),'word outside the week');
  const d=base();d.daily_test.week_words=amWords.slice(0,6);assert.equal(run(d).has('PHASE_WEEKLY_TEST'),amWords.slice(0,6).some(x=>!tested.includes(x)),'untested word refused');
});
t('on Sunday PM: exactly one open-speaking challenge naming 2+ of this week\'s functions',()=>{
  const sun='2026-10-18',run=L=>runPm(L,ON,{date:sun,am:{...sameAm,date:sun}});
  const base=()=>{const L=phasePm();L.date=sun;L.phase={theme_id:'online-shop',day_role:'weekly_test'};return L};
  assert.ok(run(base()).has('PHASE_WEEKLY_CHALLENGE'),'challenge required on Sunday');
  const ok=base();ok.rewrite.push({kind:'challenge',functions:['state-problem','offer-solution'],task:'t',reference_answer:'r',reference_cn:'c'});ok.rewrite=ok.rewrite.slice(-4);
  assert.ok(!run(ok).has('PHASE_WEEKLY_CHALLENGE'));
  const bad=base();bad.rewrite[1].kind='challenge';bad.rewrite[1].functions=['state-problem','ask-status'];assert.ok(run(bad).has('PHASE_WEEKLY_CHALLENGE'),'function of another week');
  const mon=phasePm();assert.ok(!runPm(mon).has('PHASE_WEEKLY_CHALLENGE'),'not required on other days');
});

// ---------- on: lighter 18:00 lesson around one dialogue (2026-12-01 user decision, REVIEW-PHASE.md 3.2) ----------
const LITE_CFG={...read('data/review-phase.json').pm_lite,from:'2026-10-13'},ONL={...ONQ,pm_lite:LITE_CFG};
const LITE=['PHASE_PM_LITE_CARD','PHASE_PM_LITE_INTRO','PHASE_PM_LITE_DIALOGUE_WORDS','PHASE_PM_LITE_TWIST','PHASE_PM_LITE_EXPLAIN','PHASE_PM_LITE_REVIEW','READING_INVALID','PM_CORE_COUNT','PM_GROUP_COUNT','PM_TEST_SCHEMA','PM_DIALOGUE_INVALID','PM_FINAL_REVIEW_INVALID','PHASE_PM_SLIM_REVIEW'];
function litePm(){const L=practicePm();
  L.vocab=L.vocab.filter(v=>v.source_group==='review'); // 5 review cards, no application cards
  L.vocab.forEach((v,i)=>{v.formation=String(v.formation).slice(0,100);v.synonym_note=i===0?'':String(v.synonym_note).slice(0,100)});
  L.reading={title:'Latar',intro:true,text:'Malam ini Rina chat admin toko online. Paketnya sudah sampai, tapi ukurannya salah. Dia mau tukar, tapi agak sungkan karena sudah dua kali komplain minggu ini.',cn:'今晚 Rina 在网店上联系客服。包裹到了，但尺码不对。她想换，可这周已经投诉过两次，有点不好意思。'};
  L.dialogue.lines=L.dialogue.lines.slice(0,7);L.dialogue.lines.push({speaker:L.dialogue.lines[1].speaker,id:'Jujur saya '+L.vocab.map(v=>v.word).join(', ')+' semua.',cn:'说实话我都……'});L.dialogue.twist=3;
  L.rewrite[0].task=String(L.rewrite[0].task).slice(0,100);
  const q=L.daily_test.questions;L.daily_test.questions=[q[0],q[1],q[3],q[5]].map(x=>({...x,explain:String(x.explain).slice(0,80)}));
  delete L.review;return L}
t('lite PM: 5 thin cards, short background, every card word in the dialogue, 2+1+1 test, no retell pass every rule',()=>{
  const c=runPm(litePm(),ONL);for(const k of LITE)assert.ok(!c.has(k),k);
});
t('lite PM: each lighter rule is enforced',()=>{
  const a=litePm();a.vocab[1].formation='长'.repeat(151);assert.ok(runPm(a,ONL).has('PHASE_PM_LITE_CARD'),'formation length');
  const b=litePm();delete b.vocab[0].synonym_note;assert.ok(runPm(b,ONL).has('PHASE_PM_LITE_CARD'),'synonym_note field kept (may be "")');
  const c=litePm();delete c.reading.intro;assert.ok(runPm(c,ONL).has('PHASE_PM_LITE_INTRO'),'intro flag');
  const d=litePm();d.reading.text=d.reading.text+' '+d.reading.text+' '+d.reading.text;assert.ok(runPm(d,ONL).has('READING_INVALID'),'25-60 words');
  const e=litePm();e.dialogue.lines.pop();e.dialogue.lines.push({speaker:'A',id:'Oke, makasih.',cn:'好，谢谢。'});assert.ok(runPm(e,ONL).has('PHASE_PM_LITE_DIALOGUE_WORDS'),'card words in dialogue');
  const f=litePm();f.rewrite[0].task='长'.repeat(121);assert.ok(runPm(f,ONL).has('PHASE_PM_LITE_TWIST'),'twist task length');
  const g=litePm();g.daily_test.questions[0].explain='长'.repeat(91);assert.ok(runPm(g,ONL).has('PHASE_PM_LITE_EXPLAIN'),'explain length');
  const h=litePm();h.review={title:'可选 · 30 秒复述',steps:['说说'],retell_reference:'x',retell_reference_cn:'y'};assert.ok(runPm(h,ONL).has('PHASE_PM_LITE_REVIEW'),'no retell');
  assert.ok(runPm(practicePm(),ONL).has('PM_GROUP_COUNT'),'application cards refused');
  const missingBlank=litePm();const fill=missingBlank.daily_test.questions.find(q=>q.type==='fill');fill.prompt=fill.prompt.replace(/_{2,}/g,'kata');
  assert.ok(runPm(missingBlank,ONL).has('PM_FILL_INVALID'),'fill needs a real blank');
  const falseOral=litePm();falseOral.vocab.find(v=>v.source_group==='review').is_oral_new=true;
  assert.ok(runPm(falseOral,ONL).has('PM_ORAL_FLAG_INVALID'),'review cannot be flagged oral new');
  const i=litePm();i.daily_test.questions.push(clone(i.daily_test.questions[0]));assert.ok(runPm(i,ONL).has('PM_TEST_SCHEMA'),'2+1+1 test');
});
t('lite PM: before pm_lite.from (or without it) the earlier PM contract is unchanged',()=>{
  const c=runPm(practicePm(),ONQ);for(const k of LITE.filter(k=>k.startsWith('PHASE_PM_LITE')))assert.ok(!c.has(k),k);
  assert.ok(runPm(litePm(),ONQ).has('READING_INVALID')&&runPm(litePm(),ONQ).has('PM_FINAL_REVIEW_INVALID'));
  assert.ok(!runPm(practicePm(),{...ONQ,pm_lite:{...LITE_CFG,from:'2026-10-15'}}).has('PHASE_PM_LITE_INTRO'));
  const p=RP.load();assert.equal(p.pm_lite.from,'2026-12-02');
  assert.deepEqual(RP.counts(p,'2026-12-01').pm_core,[6,8]);assert.deepEqual(RP.counts(p,'2026-12-02').pm_core,[4,6]);assert.deepEqual(RP.counts(p,'2026-12-02').pm_application,[0,0]);
  assert.deepEqual(RP.counts(p,'2026-12-02').am_cards,RP.counts(p,'2026-12-01').am_cards,'08:00 unchanged');
  assert.deepEqual(RP.pmTestShape(p,'2026-12-01',themes),{choice:3,fill:2,order:1});assert.deepEqual(RP.pmTestShape(p,'2026-12-02',themes),{choice:2,fill:1,order:1});
  assert.deepEqual(RP.pmTestShape(p,'2026-12-06',themes),{choice:4,fill:3,order:2},'Sunday weekly quiz keeps 9 questions');
  assert.equal(RP.recurrenceMin(p,'2026-12-01','pm'),8);assert.equal(RP.recurrenceMin(p,'2026-12-02','pm'),6);assert.equal(RP.recurrenceMin(p,'2026-12-02','am'),6);
});
t('lite Sunday PM: the challenge retells this week\'s serial story with 3-6 hint words from this week',()=>{
  const sun='2026-10-18',week=[{date:'2026-10-13',session:'am',vocab:amWords.slice(0,8).map(x=>({word:x})),review_vocab:[]}];
  const run=L=>runPm(L,ONL,{date:sun,history:week,am:{...sameAm,date:sun}});
  const ref=words=>'Minggu ini ceritanya tentang Rina dan tokonya. '+words.join(' dan ')+' muncul terus. Awalnya pesanan kacau, lalu dia belajar sabar, minta maaf, dan menawarkan solusi. Di akhir minggu pelanggannya puas, kasih bintang lima, dan tokonya makin ramai lagi.';
  const base=words=>{const L=litePm();L.date=sun;L.phase={theme_id:'online-shop',day_role:'weekly_test'};
    L.rewrite.push({kind:'challenge',mode:'retell',words,task:'复述本周连载。',reference_answer:ref(words),reference_cn:'本周的故事……'});return L};
  assert.ok(!run(base(amWords.slice(0,4))).has('PHASE_WEEKLY_CHALLENGE'),'retell challenge accepted without functions');
  assert.ok(run(base(['kata-lain',...amWords.slice(0,3)])).has('PHASE_WEEKLY_CHALLENGE'),'hint word outside this week');
  const c=base(amWords.slice(0,4));delete c.rewrite[1].mode;c.rewrite[1].functions=['state-problem','offer-solution'];assert.ok(run(c).has('PHASE_WEEKLY_CHALLENGE'),'mode retell required');
  const d=base(amWords.slice(0,4));d.rewrite[1].reference_answer='Terlalu pendek '+amWords.slice(0,4).join(' ');assert.ok(run(d).has('PHASE_WEEKLY_CHALLENGE'),'40-100-word reference');
});

// ---------- lighter 08:00 writing + 18:00 reuses a morning pattern (2026-12-03 user decision, REVIEW-PHASE.md 2.6 / 3.2) ----------
t('lite AM: thin cards and a 3-sentence framed output with a short task; nothing changes before am_lite.from',()=>{
  const ONAL={...ONA,am_lite:{...read('data/review-phase.json').am_lite,from:'2026-10-13'}};
  const liteAm=()=>{const L=slimAm();L.vocab.forEach((v,i)=>{v.formation=String(v.formation).slice(0,120);v.synonym_note=i===0?'':String(v.synonym_note).slice(0,120)});
    L.output={...L.output,task:'你是买家，跟客服说包裹的问题，请她换货。',frame:'Mohon maaf, Kak, …… . Paketnya …… , jadi tolong ditukar ya.',reference_answer:'Mohon maaf, Kak, ukurannya salah. Paketnya sudah sampai kemarin. Jadi tolong ditukar ya.'};return L};
  const c=runA(liteAm(),ONAL);for(const k of ['PHASE_AM_LITE_CARD','PHASE_AM_LITE_OUTPUT','VOCAB_FIELD_EMPTY',...ASLIM])assert.ok(!c.has(k),k);
  const a=liteAm();a.vocab[2].synonym_note='长'.repeat(151);assert.ok(runA(a,ONAL).has('PHASE_AM_LITE_CARD'));
  const b=liteAm();b.output.task='长'.repeat(101);assert.ok(runA(b,ONAL).has('PHASE_AM_LITE_OUTPUT'),'task length');
  const d=liteAm();d.output.reference_answer+=' Terima kasih.';assert.ok(runA(d,ONAL).has('PHASE_AM_LITE_OUTPUT'),'exactly 3 sentences');
  const e=liteAm();e.output.frame='…… , …… . …… , …… . Jadi tolong ditukar ya.';assert.ok(runA(e,ONAL).has('PHASE_AM_LITE_OUTPUT'),'2-3 blanks');
  assert.ok(!runA(slimAm(),ONA).has('PHASE_AM_LITE_OUTPUT')&&!runA(slimAm(),{...ONA,am_lite:{...ONAL.am_lite,from:'2026-10-15'}}).has('PHASE_AM_LITE_CARD'),'before from: unchanged');
  const p=RP.load();assert.equal(RP.amLite(p,'2026-12-03'),null);assert.equal(RP.amLite(p,'2026-12-04').output_sentences,3);
});
t('lite PM: from am_pattern_from one of the 2 focus patterns is one of today\'s 08:00 patterns',()=>{
  const L=litePm(),ln=L.dialogue.lines;
  L.lesson_focus={words:L.vocab.slice(0,3).map(v=>v.word),patterns:[{pattern:'Bisa tolong …?',cn:'能不能请你……？',example:ln[0].id,example_cn:'x'},{pattern:'Kalau …, …',cn:'如果……就……',example:ln[1].id,example_cn:'y'}]};
  const amP='Bisa tolong …?',am={...sameAm,lesson_focus:{words:sameAm.vocab.slice(0,3).map(v=>v.word),patterns:[{pattern:amP,cn:'x',example:'x',example_cn:'x'},{pattern:'Lain lagi …',cn:'y',example:'y',example_cn:'y'}]}};
  const ph={...ONL,pm_lite:{...LITE_CFG,am_pattern_from:'2026-10-13'}};
  assert.ok(!runPm(L,ph,{am}).has('PHASE_PM_SHARE_AM_PATTERN'),'shares a pattern');
  const other={...am,lesson_focus:{...am.lesson_focus,patterns:am.lesson_focus.patterns.map(p=>({...p,pattern:'Beda … sama sekali'}))}};
  assert.ok(runPm(L,ph,{am:other}).has('PHASE_PM_SHARE_AM_PATTERN'),'no shared pattern');
  assert.ok(!runPm(L,{...ph,pm_lite:{...LITE_CFG,am_pattern_from:'2026-10-15'}},{am:other}).has('PHASE_PM_SHARE_AM_PATTERN'),'before the date');
  assert.equal(RP.load().pm_lite.am_pattern_from,'2026-12-03');
});

// ---------- 先教后用: this week's theme words only after they are taught (2026-12-02 user decision) ----------
t('theme words: an untaught word of this week may not appear before its card; taught, on today\'s cards or before the rule date is fine',()=>{
  const L0=litePm(),card=L0.vocab[0].word;
  const TW=from=>({version:1,per_lesson:2,teach_first_from:from,weeks:[{theme_id:'x',start_date:'2026-10-12',approved:true,words:[{word:card,cn:'今天的词卡'},{word:'nomor antrean',cn:'排队号'},{word:'calo',cn:'黄牛'}]}]});
  const use=()=>{const L=litePm();L.dialogue.lines[2]={...L.dialogue.lines[2],id:'Ambil nomor antrean dulu ya.'};return L};
  assert.ok(!runPm(litePm(),ONL,{themeWords:TW('2026-10-01')}).has('THEME_WORD_NOT_TAUGHT_YET'),'today\'s own card word is taught');
  assert.ok(runPm(use(),ONL,{themeWords:TW('2026-10-01')}).has('THEME_WORD_NOT_TAUGHT_YET'),'untaught word in the dialogue');
  const N=use();N.vocab[1].synonym_note='calo 是黄牛';assert.ok(runPm(N,ONL,{themeWords:TW('2026-10-01')}).has('THEME_WORD_NOT_TAUGHT_YET'),'card notes count too');
  const hist=[{date:'2026-10-13',session:'pm',vocab:[{word:'nomor antrean'}]}];
  assert.ok(!runPm(use(),ONL,{themeWords:TW('2026-10-01'),history:hist}).has('THEME_WORD_NOT_TAUGHT_YET'),'taught earlier this week');
  assert.ok(!runPm(use(),ONL,{themeWords:TW('2026-10-01'),am:{...sameAm,vocab:[...sameAm.vocab,{word:'nomor antrean'}]}}).has('THEME_WORD_NOT_TAUGHT_YET'),'taught this morning');
  assert.ok(!runPm(use(),ONL,{themeWords:TW('2026-10-15')}).has('THEME_WORD_NOT_TAUGHT_YET'),'before teach_first_from');
  assert.ok(!runPm(use(),ONL,{themeWords:{...TW('2026-10-01'),weeks:[{...TW('2026-10-01').weeks[0],start_date:'2026-10-05'}]}}).has('THEME_WORD_NOT_TAUGHT_YET'),'only the week the lesson falls in');
  // A prior week's card or verified runtime old-word pool is positive evidence, not a new-word exemption by absence.
  const oldHist=[{date:'2026-10-10',session:'pm',vocab:[{word:'nomor antrean'}]}];
  assert.ok(!runPm(use(),ONL,{themeWords:TW('2026-10-01'),history:oldHist}).has('THEME_WORD_NOT_TAUGHT_YET'),'card before this week');
  const idx={updated:'2026-10-13',dates:[{date:'2026-10-13',am:true,pm:true}]},rt={...rtPm,lesson_watermark:'2026-10-13 18:00',recurrence_pool:[['nomor antrean',1,'排队号']],new_pool:[]};
  assert.ok(!runPm(use(),ONL,{themeWords:TW('2026-10-01'),index:idx,runtime:rt}).has('THEME_WORD_NOT_TAUGHT_YET'),'synchronized prior recurrence pool');
  assert.ok(runPm(use(),ONL,{themeWords:TW('2026-10-01'),index:idx,runtime:{...rt,lesson_watermark:'2026-10-12 18:00'}}).has('THEME_WORD_NOT_TAUGHT_YET'),'stale runtime cannot authorize');
  assert.ok(runPm(use(),ONL,{themeWords:TW('2026-10-01'),index:idx,runtime:{...rt,new_pool:[['nomor antrean']]}}).has('THEME_WORD_NOT_TAUGHT_YET'),'contradictory new-pool entry cannot authorize');
  assert.equal(read('data/theme-words.json').teach_first_from,'2026-12-02');
});

// ---------- lesson context (fix applies with the switch off too) ----------
t('context: a review-cycle PM with no new words and a cycle AM no longer stop the context builder',()=>{
  const runtime=baseRuntime,rawLoad=p=>read(p);
  const pms=index.dates.filter(r=>r.pm).map(r=>r.date).sort(),lastPm=pms.at(-1);
  const load=p=>{const x=clone(rawLoad(p));if(p==='data/daily/'+lastPm+'-pm.json')x.new_words=[];return x};
  const ctx=buildLessonContext({index,runtime,rules,load});
  assert.ok(ctx&&ctx.target,'context built');
});
console.log('Review phase tests passed: '+n);
