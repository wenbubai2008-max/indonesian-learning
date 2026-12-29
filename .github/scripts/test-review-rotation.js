'use strict';
/** Regression tests for the executable review rotation (recent-4-day cap, focus quota, AM-review application ban). Read-only. */
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const {checkPm,rank}=require('./review-rotation');
const clone=x=>JSON.parse(JSON.stringify(x));
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','review-rotation-2026-10-03.json'),'utf8'));
const ON={enabled:true,effective_date:'2026-09-28'};
const rotation={enabled:true,effective_date:'2026-09-28',lookback_days:7,recent_core:{...ON,window_days:4,max_per_pm:2},focus_quota:{...ON,min:2,max:3},application_am_review:{...ON}};
const history=()=>fx.history.map(h=>h.session==='am'?{date:h.date,session:'am',review_vocab:h.review_vocab}:{date:h.date,session:'pm',vocab:h.review_core.map(word=>({word,source_group:'review'}))});
const runtime=()=>({generated_at:fx.generated_at,review_pool:clone(fx.review_pool),focus_pool:fx.focus_pool.map(w=>[w])});
const codes=r=>r.map(e=>e.code).sort();
const run=(rt,sel)=>checkPm({date:fx.date,runtime:rt,rotation,reviewHistory:history(),review:sel.review,application:sel.application,newWords:sel.new,amReview:fx.same_day_am.review_vocab});
let n=0;const t=(name,fn)=>{try{fn();n++}catch(e){e.message=name+': '+e.message;throw e}};

// A. the real 2026-10-03 selection is rejected for all three reasons while legal alternatives exist.
t('A real Oct-3 selection is rejected',()=>{
 const r=run(runtime(),fx.published_selection);
 assert.deepEqual(codes(r),['PM_APPLICATION_AM_REVIEW_REPEAT','PM_FOCUS_MIX_HIGH','PM_RECENT_CORE_LIMIT']);
});
// A2. the ranker, run on the same inputs, yields a compliant set that the validator accepts.
t('A ranker output passes its own rules on the Oct-3 data',()=>{
 const out=rank({date:fx.date,runtime:runtime(),rotation,reviewHistory:history(),reviewCount:5,amVocab:fx.same_day_am.vocab,amReview:fx.same_day_am.review_vocab});
 assert.equal(out.recommended_review.length,5);
 const d=out.recommended_detail;
 assert.ok(d.filter(x=>x.recent4).length<=2,'recent4 cap');
 assert.ok(d.filter(x=>x.focus).length>=2&&d.filter(x=>x.focus).length<=3,'focus 2-3');
 assert.ok(d.every(x=>!x.blocked&&!x.am_core),'no cooldown / same-day AM core');
 assert.ok(d.filter(x=>x.count>=3).length<=1,'at most one 3+ exposure word');
 assert.ok(out.application_candidates.length>=2&&out.application_candidates.every(x=>!fx.same_day_am.review_vocab.includes(x.word)));
 const rt=runtime(),pool=new Set(rt.review_pool.map(r=>r[0]));
 assert.ok(out.recommended_review.every(w=>pool.has(w)),'only review_pool words');
 const apps=out.application_candidates.slice(0,2).map(x=>x.word);
 assert.deepEqual(run(rt,{review:out.recommended_review,application:apps,new:fx.published_selection.new}),[]);
 // old-focus words are not boosted by stale tags: ranking never gives credit to a wrong older than the last review
 assert.ok(!d.some(x=>x.fresh));
});
// B. a real NEW error (after the latest core review, not after runtime generation) lifts the limits for that word.
t('B new error after last core review releases the cap',()=>{
 const rt=runtime();
 const set=(w,iso)=>{const r=rt.review_pool.find(x=>x[0]===w);r[3]=iso};
 set('upaya','2026-10-02T10:00:00.000Z'); // after 09-29 18:00 PM review, before generated_at
 const sel={review:['upaya','berarti','sebel','bakal','nanggung'],application:['bentuk','kelepasan'],new:fx.published_selection.new};
 const r=run(rt,sel);
 assert.ok(!codes(r).includes('PM_RECENT_CORE_LIMIT'),'upaya fresh => only berarti+sebel count');
 set('layak','2026-10-03T01:30:00.000Z'); // after 08:00 WIB AM review, before generated_at
 const r2=run(rt,{review:['bakal','nanggung','kelepasan','kelewat','beliau'],application:['bentuk','layak'],new:fx.published_selection.new});
 assert.ok(!codes(r2).includes('PM_APPLICATION_AM_REVIEW_REPEAT'),'fresh layak may repeat as application');
});
// C. an OLD wrong answer (before the latest core review, or after runtime generation) never releases anything.
t('C old or future wrong answers do not count as new',()=>{
 const rt=runtime();
 const sel=clone(fx.published_selection);
 assert.ok(codes(run(rt,sel)).includes('PM_RECENT_CORE_LIMIT'));
 rt.review_pool.find(x=>x[0]==='upaya')[3]='2026-09-29T10:00:00.000Z'; // before the 09-29 18:00 review
 rt.review_pool.find(x=>x[0]==='layak')[3]='2026-10-03T00:30:00.000Z'; // before the 08:00 WIB review (01:00Z)
 rt.review_pool.find(x=>x[0]==='sebel')[3]='2026-10-05T00:00:00.000Z'; // after runtime generation: not valid evidence
 const r=run(rt,sel);
 assert.ok(codes(r).includes('PM_RECENT_CORE_LIMIT'));
 assert.ok(codes(r).includes('PM_APPLICATION_AM_REVIEW_REPEAT'));
});
// D. insufficient legal alternatives never forces illegal words nor blocks the release.
t('D scarce alternatives: no deadlock, only legal words',()=>{
 const rt=runtime();
 const keep=new Set(['upaya','bakal','berarti','sebel','ngabarin','bentuk','layak']); // no unused legal word left
 rt.review_pool=rt.review_pool.filter(r=>keep.has(r[0]));
 const r=run(rt,fx.published_selection);
 assert.deepEqual(codes(r),[]);
 const out=rank({date:fx.date,runtime:rt,rotation,reviewHistory:history(),reviewCount:5,amVocab:fx.same_day_am.vocab,amReview:fx.same_day_am.review_vocab});
 const pool=new Set(rt.review_pool.map(r=>r[0]));
 assert.ok(out.recommended_review.every(w=>pool.has(w)));
 assert.ok(out.recommended_review.length<=5);
});
// E. nothing changes before the effective date or when the new rules are absent (old lessons / old fixtures).
t('E rules disabled or not yet effective',()=>{
 const sel=fx.published_selection;
 const old={enabled:true,effective_date:'2026-09-28',lookback_days:7};
 assert.deepEqual(checkPm({date:fx.date,runtime:runtime(),rotation:old,reviewHistory:history(),review:sel.review,application:sel.application,newWords:sel.new,amReview:fx.same_day_am.review_vocab}),[]);
 const future=clone(rotation);for(const k of ['recent_core','focus_quota','application_am_review'])future[k].effective_date='2026-10-04';
 assert.deepEqual(checkPm({date:fx.date,runtime:runtime(),rotation:future,reviewHistory:history(),review:sel.review,application:sel.application,newWords:sel.new,amReview:fx.same_day_am.review_vocab}),[]);
});

// F. stale-word bonus (2026-10-07): ranking only; applies beyond the 7-day window, capped, never beats a fresh error, off without long history.
const {lastExposureDays,staleBonus}=require('./review-rotation');
const rankArgs=lh=>({date:fx.date,runtime:runtime(),rotation,reviewHistory:history(),longHistory:lh,reviewCount:5,amVocab:fx.same_day_am.vocab,amReview:fx.same_day_am.review_vocab});
t('F1 no long history => no stale effect (identical to legacy ranking)',()=>{
 const a=rank(rankArgs(null)),b=rank({...rankArgs(undefined),longHistory:undefined});
 assert.deepEqual(a.recommended_review,b.recommended_review);
 assert.ok(a.ranking_top.every(x=>x.stale_days==null&&!x.reasons.some(r=>r.startsWith('stale_'))));
});
t('F2 bonus curve: 0 inside 7d, grows after, capped at 30 (< fresh error 100)',()=>{
 assert.equal(staleBonus(null),0);assert.equal(staleBonus(7),0);assert.equal(staleBonus(8),1);
 assert.equal(staleBonus(47),30);assert.equal(staleBonus(10000),30);assert.ok(staleBonus(10000)<100);
});
t('F3 lastExposureDays: counts taught/AM review/PM new+review, ignores application and same/future dates',()=>{
 const lh=[
  {date:'2026-08-30',session:'am',vocab:[{word:'Aaa'}],review_vocab:['bbb']},
  {date:'2026-09-20',session:'pm',vocab:[{word:'ccc',source_group:'review'},{word:'ddd',source_group:'application'},{word:'eee',source_group:'new',is_new:true}]},
  {date:fx.date,session:'am',vocab:[{word:'zzz'}]},
 ];
 const m=lastExposureDays(fx.date,lh);
 assert.equal(m.get('aaa'),34);assert.equal(m.get('bbb'),34);assert.equal(m.get('ccc'),13);assert.equal(m.get('eee'),13);
 assert.ok(!m.has('ddd')&&!m.has('zzz'));
});
t('F4 a long-unseen legal word gains exactly its bonus and still obeys every rule',()=>{
 const base=rank(rankArgs(null));
 const target=base.ranking_top.find(x=>!x.blocked&&!x.focus&&x.count===0&&!x.recent4);
 assert.ok(target,'fixture has an unblocked non-focus word');
 const lh=[{date:'2026-08-24',session:'am',vocab:[],review_vocab:[target.word]}];
 const out=rank(rankArgs(lh));
 const after=out.ranking_top.find(x=>x.word===target.word)||out.recommended_detail.find(x=>x.word===target.word);
 assert.equal(after.score-target.score,staleBonus(40));
 assert.equal(after.stale_days,40);
 const rt=runtime(),pool=new Set(rt.review_pool.map(r=>r[0]));
 assert.ok(out.recommended_review.every(w=>pool.has(w)));
 assert.deepEqual(run(rt,{review:out.recommended_review,application:out.application_candidates.slice(0,2).map(x=>x.word),new:fx.published_selection.new}),[]);
});

// G. legacy unverified words (taught, no weakness record, priority 5): ranked by staleness but at most ONE per PM and never an application word.
t('G legacy words: at most one per PM, never application candidates',()=>{
 const rt=runtime();
 rt.review_pool=rt.review_pool.slice(0,30); // smaller pool of normal words so the four legacy words compete for the top
 const legacy=['lga','lgb','lgc','lgd'];
 for(const w of legacy)rt.review_pool.push([w,5,0,'','','cn','','']);
 const lh=legacy.map(w=>({date:'2026-08-24',session:'am',vocab:[],review_vocab:[w]}));
 const out=rank({...rankArgs(lh),runtime:rt});
 const top=out.ranking_top.filter(x=>legacy.includes(x.word));
 assert.equal(top.length,4,'all four legacy words are eligible and ranked');
 assert.ok(top.every(x=>x.stale_days===40&&x.legacy));
 const picked=out.recommended_detail.filter(x=>x.legacy);
 assert.equal(picked.length,1,'exactly one legacy word is taken, got '+picked.length);
 assert.ok(out.recommended_review.length<=5);
 assert.ok(out.application_candidates.every(x=>!legacy.includes(x.word)),'legacy words are not application words');
 const pool=new Set(rt.review_pool.map(r=>r[0]));
 assert.ok(out.recommended_review.every(w=>pool.has(w)));
});

t('G2 legacy cap also holds in the scarce-alternatives fallback (fewer words beat padding with unverified ones)',()=>{
 const rt=runtime();
 rt.review_pool=[...rt.review_pool.slice(0,2)];
 const legacy=['lge','lgf','lgg','lgh','lgi'];
 for(const w of legacy)rt.review_pool.push([w,5,0,'','','cn','','']);
 const out=rank({...rankArgs([]),runtime:rt});
 assert.ok(out.recommended_detail.filter(x=>x.legacy).length<=1,'legacy words in fallback: '+out.recommended_review.join(','));
 assert.ok(out.recommended_review.length<=5);
});

// H. natural recurrence (2026-10-07): pending-review words ranked by how long since they last appeared ANYWHERE in a lesson.
const {naturalRecurrence,lessonText}=require('./review-rotation');
const NR_RT={review_pool:[['alpha',1,0,'','','甲','',''],['beta',2,0,'','','乙','',''],['gamma',3,0,'','','丙','','']],
 recurrence_pool:[['delta',4,'丁'],['eps',5,'戊'],['zeta',4,'己']]};
const nrLesson=(date,session,extra)=>({date,session,vocab:[],review_vocab:[],sentences:[],...extra});
t('H1 text appearances count: a word used in a recent reading drops down, an old one rises',()=>{
 const lh=[
  nrLesson('2026-09-01','am',{vocab:[{word:'alpha'},{word:'beta'},{word:'gamma'},{word:'delta'},{word:'eps'},{word:'zeta'}]}),
  nrLesson('2026-10-05','pm',{reading:{text:'Saya makan Alpha dan zeta setiap hari.'}}), // alpha + zeta reappear in free text
  nrLesson('2026-10-06','am',{dialogue:{lines:[{id:'Beta, kamu di mana?'}]}}),
 ];
 const out=naturalRecurrence({date:'2026-10-07',runtime:NR_RT,longHistory:lh,count:6});
 const d=Object.fromEntries(out.candidates.map(x=>[x.word,x.days_since_any_appearance]));
 assert.deepEqual(d,{alpha:2,beta:1,gamma:36,delta:36,eps:36,zeta:2});
 assert.deepEqual(out.candidates.slice(0,3).map(x=>x.word).sort(),['delta','eps','gamma'],'the three untouched words are the stalest');
 assert.equal(out.pool_size,6);
});
t('H2 exclusions, count, determinism, unknown history, no mastered/outside-pool words',()=>{
 const base={date:'2026-10-07',runtime:NR_RT,longHistory:[]};
 const all=naturalRecurrence({...base,count:50});
 assert.deepEqual(all.candidates.map(x=>x.word).sort(),['alpha','beta','delta','eps','gamma','zeta']);
 assert.ok(all.candidates.every(x=>x.days_since_any_appearance===null),'unknown history is reported as null');
 assert.deepEqual(naturalRecurrence({...base,count:50}).candidates,all.candidates,'deterministic for the same date');
 const ex=naturalRecurrence({...base,count:50,exclude:['ALPHA','Beta']});
 assert.ok(!ex.candidates.some(x=>['alpha','beta'].includes(x.word)));
 assert.equal(naturalRecurrence({...base,count:2}).candidates.length,2);
 assert.ok(!all.candidates.some(x=>x.word==='mastered-word'));
});
t('H3 legacy flag follows priority 5; lessonText covers reading, sentences, dialogue, examples and core lists',()=>{
 assert.equal(naturalRecurrence({date:'2026-10-07',runtime:NR_RT,longHistory:[],count:9}).candidates.find(x=>x.word==='eps').legacy,true);
 const txt=lessonText({reading:{text:'R1'},sentences:['S1',{id:'S2'}],dialogue:{lines:[{id:'D1'}]},vocab:[{word:'W1',example:'E1'}],review_vocab:['V1']});
 for(const x of ['r1','s1','s2','d1','e1','w1','v1'])assert.ok(txt.includes(x),x);
});

// L. Exposure ledger (2026-10-08): application counts as an active exposure; 3-day streaks cool down; fresh-error quota.
// Real case behind it: nggak heran was a PM application on 10-04, 10-05, 10-06 and became a core review on 10-07.
{
const {checkExposure,rank:rankL}=require('./review-rotation');
const LEDGER={enabled:true,effective_date:'2026-10-08',recent_active_lessons:2,streak_days:3,fresh_error_cap:{min:2,max:3,min_due:3},hard_word_wrong_count:3};
const rotL={...rotation,exposure_ledger:LEDGER};
const POOL=['nggak heran','ngerjain','mengatur','keberatan','menurut','biar','a1','a2','a3','a4','a5','a6','a7','a8','am1','am2'];
const rtL=(over={})=>({generated_at:'2026-10-10T10:00:00.000Z',review_pool:POOL.map(w=>[w,1,over[w]&&over[w].wrongs||1,over[w]&&over[w].wrong||'2026-09-29T10:00:00.000Z','','中','','']),focus_pool:[]});
const amL=(date,review=[],extra={})=>({date,session:'am',vocab:[],review_vocab:review,...extra});
const pmL=(date,groups={},extra={})=>({date,session:'pm',vocab:Object.entries(groups).flatMap(([g,ws])=>ws.map(word=>({word,source_group:g}))),...extra});
// 10-07..10-09 history: nggak heran is application on 10-07 and 10-08 PM (two nights in a row).
const histApp=()=>[amL('2026-10-07'),pmL('2026-10-07',{application:['nggak heran']}),amL('2026-10-08'),pmL('2026-10-08',{application:['nggak heran']}),amL('2026-10-09',[],{vocab:[{word:'am1'},{word:'am2'}]})];
const exp=(sel,hist,rt=rtL(),date='2026-10-09',session='pm')=>checkExposure({date,session,runtime:rt,rotation:rotL,reviewHistory:hist,review:sel.review||[],application:sel.application||[],newWords:sel.new||[],amVocab:sel.amVocab||[]});
t('L1 an application last night blocks tonight\'s core review (the nggak heran case)',()=>{
 const r=exp({review:['nggak heran','a1','a2','a3'],application:['am1','am2']},histApp());
 assert.deepEqual(codes(r),['PM_EXPOSURE_COOLDOWN']);
 assert.match(r[0].detail,/nggak heran\(.*active_last_2_lessons/);
});
t('L2 the same word cannot take a third application card either; today\'s AM new words stay allowed',()=>{
 assert.deepEqual(codes(exp({review:['a1','a2','a3','a4'],application:['nggak heran','am1']},histApp())),['PM_APPLICATION_EXPOSURE_COOLDOWN']);
 assert.deepEqual(exp({review:['a1','a2','a3','a4'],application:['am1','am2'],amVocab:['am1','am2']},histApp()),[]);
});
t('L3 a fresh real error after the last ACTIVE exposure (application included) releases the word',()=>{
 const after=rtL({'nggak heran':{wrong:'2026-10-08T12:00:00.000Z'}}); // 19:00 WIB, after the 18:00 application
 assert.deepEqual(exp({review:['nggak heran','a1','a2','a3'],application:['am1','am2']},histApp(),after),[]);
 const before=rtL({'nggak heran':{wrong:'2026-10-08T10:30:00.000Z'}}); // 17:30 WIB, before that application: not new
 assert.deepEqual(codes(exp({review:['nggak heran','a1','a2','a3'],application:['am1','am2']},histApp(),before)),['PM_EXPOSURE_COOLDOWN']);
});
t('L4 three days in a row in any form (with one active exposure) is blocked; a pure-text streak is not',()=>{
 const hist=[amL('2026-10-07'),pmL('2026-10-07',{application:['ngerjain']}),amL('2026-10-08'),pmL('2026-10-08',{},{reading:{text:'Aku lagi ngerjain PR, biar cepat.'}}),amL('2026-10-09',[],{reading:{text:'Biar aman, kita pulang.'}})];
 const r=exp({review:['ngerjain','a1','a2','a3'],application:['am1','am2']},hist);
 assert.deepEqual(codes(r),['PM_EXPOSURE_COOLDOWN']);assert.match(r[0].detail,/ngerjain\(streak_3_days\)/);
 const hist2=[amL('2026-10-07',[],{reading:{text:'biar'}}),pmL('2026-10-07',{},{reading:{text:'biar'}}),amL('2026-10-08',[],{reading:{text:'biar'}}),pmL('2026-10-08',{},{reading:{text:'biar'}}),amL('2026-10-09',[],{reading:{text:'biar'}})];
 assert.deepEqual(exp({review:['biar','a1','a2','a3'],application:['am1','am2']},hist2),[],'everyday text words are never locked out of review');
});
t('L5 no deadlock: blocked words are allowed when legal alternatives are insufficient',()=>{
 const rt=rtL();rt.review_pool=rt.review_pool.filter(r=>['nggak heran','a1','a2','a3','am1','am2'].includes(r[0]));
 assert.deepEqual(exp({review:['nggak heran','a1','a2','a3'],application:['am1','am2']},histApp(),rt),[]);
});
t('L6 ledger off (absent or before 2026-10-08) changes nothing',()=>{
 const sel={review:['nggak heran','a1','a2','a3'],application:['nggak heran']};
 assert.deepEqual(checkExposure({date:'2026-10-09',session:'pm',runtime:rtL(),rotation,reviewHistory:histApp(),...sel,newWords:[]}),[]);
 assert.deepEqual(checkExposure({date:'2026-10-07',session:'pm',runtime:rtL(),rotation:rotL,reviewHistory:histApp(),...sel,newWords:[]}),[]);
 const off=rankL({date:'2026-10-09',runtime:rtL(),rotation,reviewHistory:histApp(),reviewCount:5});
 assert.deepEqual(off.avoid_in_text,[]);assert.equal(off.counts.fresh_error_cap,null);
});
t('L7 ranking: never recommends a cooling word, lists it in avoid_in_text, and passes its own checks (AM and PM)',()=>{
 const out=rankL({date:'2026-10-09',runtime:rtL(),rotation:rotL,reviewHistory:histApp(),reviewCount:5,amVocab:['am1','am2']});
 assert.ok(!out.recommended_review.includes('nggak heran'));
 assert.ok(!out.application_candidates.some(x=>x.word==='nggak heran'));
 assert.deepEqual(out.avoid_in_text,['nggak heran']);
 const apps=out.application_candidates.slice(0,2).map(x=>x.word);
 assert.deepEqual(apps,['am1','am2'],'today\'s AM new words lead the application list');
 assert.deepEqual(exp({review:out.recommended_review,application:apps,amVocab:['am1','am2']},histApp()),[]);
 const amHist=histApp().slice(0,4); // tomorrow-morning view: last two lessons are 10-08 AM and 10-08 PM
 const amOut=rankL({date:'2026-10-09',session:'am',runtime:rtL(),rotation:rotL,reviewHistory:amHist,reviewCount:5});
 assert.equal(amOut.session,'am');assert.ok(!amOut.recommended_review.includes('nggak heran'));assert.deepEqual(amOut.application_candidates,[]);
 assert.deepEqual(exp({review:amOut.recommended_review},amHist,rtL(),'2026-10-09','am'),[]);
 assert.deepEqual(codes(exp({review:['nggak heran','a1','a2','a3']},amHist,rtL(),'2026-10-09','am')),['AM_EXPOSURE_COOLDOWN']);
});
t('L8 fresh-error quota: at most 2 of 5 (3 of 6) go to errors, the rest to due words; extras are deferred, hard words flagged',()=>{
 const over={};for(const w of ['a1','a2','a3','a4'])over[w]={wrong:'2026-10-09T12:00:00.000Z'}; // all after any exposure
 over.a1.wrongs=4;
 const hist=[amL('2026-10-08'),pmL('2026-10-08',{review:['a1','a2','a3','a4']}),amL('2026-10-09')];
 const five=rankL({date:'2026-10-09',runtime:rtL(over),rotation:rotL,reviewHistory:hist,reviewCount:5});
 assert.equal(five.recommended_detail.filter(x=>x.fresh).length,2);assert.equal(five.counts.fresh_error_cap,2);
 assert.equal(five.recommended_review.length,5);assert.equal(five.fresh_errors_deferred.length,2);
 const six=rankL({date:'2026-10-09',runtime:rtL(over),rotation:rotL,reviewHistory:hist,reviewCount:6});
 assert.equal(six.recommended_detail.filter(x=>x.fresh).length,3);
 assert.ok(five.recommended_detail.find(x=>x.word==='a1').hard,'4 wrongs => hard word');
 const legacy=rankL({date:'2026-10-09',runtime:rtL(over),rotation,reviewHistory:hist,reviewCount:5});
 assert.equal(legacy.recommended_detail.filter(x=>x.fresh).length,4,'without the ledger the old behaviour (errors first, no cap) is kept');
});
t('L9 a recent training error on a word with no lesson exposure in 7 days joins the error pool (ledger only)',()=>{
 const over={a5:{wrong:'2026-10-07T03:00:00.000Z'},a6:{wrong:'2026-09-20T03:00:00.000Z'}};
 const hist=[amL('2026-10-08'),pmL('2026-10-08',{review:['a1']}),amL('2026-10-09')];
 const on=rankL({date:'2026-10-09',runtime:rtL(over),rotation:rotL,reviewHistory:hist,reviewCount:5});
 assert.ok(on.recommended_detail.find(x=>x.word==='a5').fresh,'wrong 2 days ago, never re-practised => fresh');
 assert.ok(!on.ranking_top.find(x=>x.word==='a6').fresh,'wrong outside the 7-day window => not fresh');
 const off=rankL({date:'2026-10-09',runtime:rtL(over),rotation,reviewHistory:hist,reviewCount:5});
 assert.ok(!off.ranking_top.find(x=>x.word==='a5').fresh,'legacy semantics unchanged without the ledger');
});
t('L10 a noon extensive reading fills a streak day for ranking (PM only on the same day); validator unaffected',()=>{
 // mengatur was active on 10-07 only; 10-08 had no lesson appearance
 const hist2=[amL('2026-10-07'),pmL('2026-10-07',{application:['mengatur']}),amL('2026-10-08'),pmL('2026-10-08'),amL('2026-10-09')];
 const base=rankL({date:'2026-10-09',runtime:rtL(),rotation:rotL,reviewHistory:hist2,reviewCount:5});
 assert.ok(!base.avoid_in_text.includes('mengatur'),'no streak without a 10-08 appearance');
 const withReading=rankL({date:'2026-10-09',runtime:rtL(),rotation:rotL,reviewHistory:hist2,reviewCount:5,passiveTexts:[{date:'2026-10-08',text:'Pemerintah mengatur harga beras.'}]});
 assert.ok(withReading.avoid_in_text.includes('mengatur'),'active 10-07 + reading 10-08 => 3rd day in a row on 10-09');
 const amSame=rankL({date:'2026-10-09',session:'am',runtime:rtL(),rotation:rotL,reviewHistory:hist2.slice(0,4),reviewCount:5,passiveTexts:[{date:'2026-10-09',text:'mengatur'}]});
 assert.ok(!amSame.avoid_in_text.includes('mengatur'),'a same-day reading is after 08:00, so it never counts for AM');
 assert.deepEqual(exp({review:['mengatur','a1','a2','a3'],application:['am1','am2']},hist2),[],'validator ignores readings');
});
t('L11 today\'s 08:00 new words in review_pool are PM application candidates first, never PM core review',()=>{
 const hist=[amL('2026-10-07'),pmL('2026-10-07'),amL('2026-10-08',[],{vocab:[{word:'am1'},{word:'am2'}]})];
 const out=rankL({date:'2026-10-08',runtime:rtL(),rotation:rotL,reviewHistory:hist,reviewCount:5,amVocab:['am1','am2']});
 assert.ok(!out.recommended_review.some(w=>['am1','am2'].includes(w)),'AM new words are not PM review');
 assert.deepEqual(out.application_candidates.slice(0,2).map(x=>x.word),['am1','am2']);
 const am=rankL({date:'2026-10-09',session:'am',runtime:rtL(),rotation:rotL,reviewHistory:hist,reviewCount:5,amVocab:['am1','am2']});
 assert.equal(am.recommended_review.length,5,'AM ranking unaffected');
});
// L12 fresh-error spacing (2026-11-20, user feedback 11-19: "review words keep repeating"). Real case: berteriak was a
// core word 6 times in 9 days because every new wrong answer (often in that lesson's own quiz) lifted all cooldowns.
t('L12 fresh-error spacing: skip one lesson after an active exposure; no override at 3 active exposures in 7 days',()=>{
 const SP={...LEDGER,fresh_error_spacing:{enabled:true,effective_date:'2026-10-09',gap_lessons:1,max_active_7d:3}};
 const rotS={...rotation,exposure_ledger:SP};
 const after=rtL({'nggak heran':{wrong:'2026-10-08T12:00:00.000Z'}}); // wrong after its 10-08 18:00 application
 // previous lesson (10-09 AM) had no exposure, 10-08 PM did: gap of one lesson already kept -> released as before
 const exS=(sel,hist,rt,date='2026-10-09',session='pm')=>checkExposure({date,session,runtime:rt,rotation:rotS,reviewHistory:hist,review:sel.review||[],application:sel.application||[],newWords:sel.new||[],amVocab:sel.amVocab||[]});
 assert.deepEqual(exS({review:['nggak heran','a1','a2','a3'],application:['am1','am2']},histApp(),after),[]);
 // same-day case: reviewed at 08:00, wrong at 10:00 -> not tonight, but back at the next AM with the fresh bonus
 const hist=[amL('2026-10-08'),pmL('2026-10-08'),amL('2026-10-09',['a5'])];
 const rt=rtL({a5:{wrong:'2026-10-09T03:00:00.000Z'}});
 const r=exS({review:['a5','a1','a2','a3'],application:['am1','am2']},hist,rt);
 assert.deepEqual(codes(r),['PM_EXPOSURE_COOLDOWN']);assert.match(r[0].detail,/a5\(fresh_gap_1_lesson\)/);
 const pmOut=rankL({date:'2026-10-09',runtime:rt,rotation:rotS,reviewHistory:hist,reviewCount:4});
 assert.ok(!pmOut.recommended_review.includes('a5')&&!pmOut.application_candidates.some(x=>x.word==='a5'),'not tonight');
 assert.ok(!pmOut.avoid_in_text.includes('a5'),'may still appear naturally in the text');
 const nextAm=rankL({date:'2026-10-10',session:'am',runtime:rt,rotation:rotS,reviewHistory:[...hist,pmL('2026-10-09',{review:['a1']})],reviewCount:4});
 assert.ok(nextAm.recommended_review.includes('a5')&&nextAm.recommended_detail.find(x=>x.word==='a5').fresh,'back one lesson later, still fresh');
 // three active exposures in 7 days: a new error no longer lifts the cooldown
 const h3=[amL('2026-10-04',['a6']),pmL('2026-10-05',{review:['a6']}),amL('2026-10-07',['a6']),pmL('2026-10-07'),amL('2026-10-08'),pmL('2026-10-08'),amL('2026-10-09')];
 const rt3=rtL({a6:{wrong:'2026-10-09T03:00:00.000Z',wrongs:5}});
 const cap=rankL({date:'2026-10-09',runtime:rt3,rotation:rotS,reviewHistory:h3,reviewCount:4});
 assert.ok(!cap.recommended_review.includes('a6'));assert.ok(cap.ranking_top.every(x=>x.word!=='a6'));
 const old=rankL({date:'2026-10-09',runtime:rt3,rotation:rotL,reviewHistory:h3,reviewCount:4});
 assert.ok(old.recommended_review.includes('a6'),'without the spacing block the old behaviour is kept');
 const early=rankL({date:'2026-10-08',runtime:rtL({a6:{wrong:'2026-10-08T03:00:00.000Z',wrongs:5}}),rotation:rotS,reviewHistory:h3.slice(0,5),reviewCount:4});
 assert.ok(early.recommended_review.includes('a6'),'before effective_date nothing changes');
});
// L13 review sweep (2026-11-20, user decision): a word that came through its last review without a new wrong answer
// is "passed" for pass_days; words answered wrong since stay in; passed words only refill a short pool.
t('L13 review sweep: passed words wait, wrong-since words stay, the oldest passed refill a short pool',()=>{
 const rotW={...rotation,exposure_ledger:LEDGER,review_sweep:{enabled:true,effective_date:'2026-10-01',pass_days:30}};
 // a1 reviewed 09-20 and never wrong since (passed); a2 reviewed 09-20, wrong 09-25 (stays); a3 reviewed 08-20 (>30 days: open)
 const long=[amL('2026-08-20',['a3']),amL('2026-09-20',['a1','a2'])];
 const rt=rtL({a1:{wrong:'2026-09-10T03:00:00.000Z',wrongs:6},a2:{wrong:'2026-09-25T03:00:00.000Z',wrongs:2},a3:{wrong:'2026-08-10T03:00:00.000Z',wrongs:4}});
 const hist=[amL('2026-10-08'),pmL('2026-10-08'),amL('2026-10-09')];
 const out=rankL({date:'2026-10-09',runtime:rt,rotation:rotW,reviewHistory:hist,longHistory:long,reviewCount:4});
 assert.ok(out.review_sweep&&out.review_sweep.passed.includes('a1')&&!out.review_sweep.passed.includes('a2')&&!out.review_sweep.passed.includes('a3'));
 assert.ok(!out.recommended_review.includes('a1'),'passed word waits even though it has the most wrongs');
 assert.ok(out.recommended_review.includes('a2'),'wrong after its last review => still in the queue');
 assert.ok(!out.application_candidates.slice(0,3).some(x=>x.word==='a1'),'passed words are not application picks while others exist');
 const old=rankL({date:'2026-10-09',runtime:rt,rotation:{...rotation,exposure_ledger:LEDGER},reviewHistory:hist,longHistory:long,reviewCount:4});
 assert.equal(old.review_sweep,null,'off without the review_sweep block');
 // AM cycle: weak half no longer re-picks a passed word
 const am=rankL({date:'2026-10-09',session:'am',runtime:rt,rotation:rotW,reviewHistory:hist.slice(0,2),longHistory:long,reviewCount:4,cycleCount:4});
 assert.ok(!am.review_cycle.cycle_words.includes('a1')&&!am.recommended_review.includes('a1'));
 // tiny pool: passed words refill (oldest review first) so a lesson is never short
 const small={generated_at:'2026-10-10T10:00:00.000Z',review_pool:['p1','p2','p3','o1'].map(w=>[w,1,1,'2026-09-01T03:00:00.000Z','','中','','']),focus_pool:[]};
 const sl=[amL('2026-09-15',['p1']),amL('2026-09-25',['p2','p3'])];
 const s2=rankL({date:'2026-10-09',runtime:small,rotation:rotW,reviewHistory:hist,longHistory:sl,reviewCount:4});
 assert.equal(s2.recommended_review.length,4);assert.equal(s2.review_sweep.refilled[0],'p1');
});
t('PM focus quota uses the final pool after sweep and weekly card filters',()=>{
 const date='2026-10-09';
 const config={...rotation,card_weekly:{enabled:true,effective_date:'2026-10-01',days:7},
  review_sweep:{enabled:true,effective_date:'2026-10-01',pass_days:30}};
 const rt=rtL();
 rt.focus_pool=['a1','a2'].map(w=>[w]);
 const recent=amL('2026-10-03',[],{vocab:[{word:'a1'}]});
 const passed=amL('2026-10-01',['a2']);
 const rankInput={date,runtime:rt,rotation:config,reviewCount:4,reviewHistory:[recent],longHistory:[passed,recent]};
 const ranked=rank(rankInput);
 assert.ok(!ranked.eligible_review.includes('a1'),'weekly card rule excludes a1');
 assert.ok(!ranked.eligible_review.includes('a2'),'review sweep excludes a2');
 const input={...rankInput,review:ranked.recommended_review,application:[],newWords:[],amReview:[]};
 assert.ok(checkPm(input).some(e=>e.code==='PM_FOCUS_MIX_LOW'),'unfiltered alternatives reproduce false rejection');
 assert.ok(!checkPm({...input,eligibleReview:ranked.eligible_review}).some(e=>e.code==='PM_FOCUS_MIX_LOW'));
 const available=rank({...rankInput,reviewHistory:[],longHistory:[]}).eligible_review;
 assert.ok(checkPm({...input,reviewHistory:[],eligibleReview:available}).some(e=>e.code==='PM_FOCUS_MIX_LOW'),
  'two genuinely selectable focus words still trigger the minimum');
});
t('PM-lite focus minimum applies to two and three cards; historical rule and legal shortage remain unchanged',()=>{
 const rt=rtL();rt.focus_pool=['a1','a2'].map(w=>[w]);
 const input={date:'2026-12-29',runtime:rt,rotation,reviewHistory:[],review:['a3','a4'],application:[],newWords:[],amReview:[],eligibleReview:['a1','a2','a3','a4','a5']};
 assert.ok(!checkPm(input).some(e=>e.code==='PM_FOCUS_MIX_LOW'),'historical four-card threshold');
 for(const review of [['a3','a4'],['a3','a4','a5']])assert.ok(checkPm({...input,review,pmLite:true}).some(e=>e.code==='PM_FOCUS_MIX_LOW'));
 assert.ok(!checkPm({...input,pmLite:true,eligibleReview:['a1','a3','a4']}).some(e=>e.code==='PM_FOCUS_MIX_LOW'));
 const out=rank({date:input.date,runtime:rt,rotation,reviewHistory:[],reviewCount:2,applicationCount:0});
 assert.deepStrictEqual(out.application_candidates,[]);
});
// L14 card once a week (2026-11-20, user decision): a word carded in the last 7 days gets no card now, even with a new
// wrong answer; it may still be an AM review_vocab word; today's AM new words are no longer PM application cards.
t('L14 card once a week: no second card within 7 days (errors included); AM review_vocab and text still allowed',()=>{
 const rotC={...rotation,exposure_ledger:LEDGER,card_weekly:{enabled:true,effective_date:'2026-10-01',days:7}};
 // a1 was a PM card 4 days ago and answered wrong since (fresh); a2 was a card 8 days ago
 const long=[pmL('2026-10-01',{review:['a2']}),pmL('2026-10-05',{review:['a1']})];
 const hist=[pmL('2026-10-05',{review:['a1']}),amL('2026-10-08'),pmL('2026-10-08'),amL('2026-10-09',[],{vocab:[{word:'am1'},{word:'am2'}]})];
 const rt=rtL({a1:{wrong:'2026-10-07T03:00:00.000Z',wrongs:4}});
 const pm=rankL({date:'2026-10-09',runtime:rt,rotation:rotC,reviewHistory:hist,longHistory:[...long,...hist.slice(1)],reviewCount:4,amVocab:['am1','am2']});
 assert.ok(pm.card_weekly.blocked.includes('a1')&&!pm.card_weekly.blocked.includes('a2'));
 assert.ok(!pm.recommended_review.includes('a1'),'fresh error does not bring a card back within 7 days');
 assert.ok(!pm.application_candidates.some(x=>['a1','am1','am2'].includes(x.word)),'no application card for carded words, today\'s AM new words included');
 assert.ok(!pm.avoid_in_text.includes('a1'),'it may still appear in the text');
 const off=rankL({date:'2026-10-09',runtime:rt,rotation:{...rotation,exposure_ledger:LEDGER},reviewHistory:hist,longHistory:[...long,...hist.slice(1)],reviewCount:4,amVocab:['am1','am2']});
 assert.equal(off.card_weekly,null);assert.deepEqual(off.application_candidates.slice(0,2).map(x=>x.word),['am1','am2'],'old behaviour without the block');
 // AM: carded word can still be review_vocab (not a card) but not a cycle card
 const am=rankL({date:'2026-10-09',session:'am',runtime:rt,rotation:rotC,reviewHistory:hist.slice(0,3),longHistory:[...long,...hist.slice(1,3)],reviewCount:4,cycleCount:4});
 assert.ok(!am.review_cycle.cycle_words.includes('a1'));
 assert.ok(am.recommended_review.includes('a1'),'AM review_vocab is not a card, so the fresh error still gets practised there');
});
}

// Integration through the real validator() using the shared PM fixture of test-lesson-candidate.js.
module.exports=function integration(makePm,validate){
 const day='2026-09-28';
 const base=()=>{
  const x=makePm();
  x.rules.review_rotation={enabled:true,effective_date:day,lookback_days:7,recent_core:{...ON,window_days:4,max_per_pm:2},focus_quota:{enabled:true,effective_date:day,min:2,max:3},application_am_review:{...ON}};
  x.sameDayAm.review_vocab=[];
  x.reviewHistory=[{date:'2026-09-27',session:'am',review_vocab:[]},{date:'2026-09-27',session:'pm',vocab:['review1','review2','review3'].map(word=>({word,source_group:'review'}))},{...x.sameDayAm,review_vocab:[]}];
  return x;
 };
 const withAlts=n=>{const x=base();const alts=Array.from({length:n},(_,i)=>'alt'+i);x.runtime.review_pool=x.runtime.review_pool.concat(alts.map(w=>[w]));return x};
 const bad=(name,x,code)=>{const r=validate(x);assert.ok(!r.ok&&r.errors.some(e=>e.code===code),name+' expected '+code+' got '+JSON.stringify(r.errors));n++};
 const ok=(name,x)=>{const r=validate(x);assert.ok(r.ok,name+' '+JSON.stringify(r.errors));n++};
 bad('validator rejects 3 recent-4-day core words when alternatives exist',withAlts(5),'PM_RECENT_CORE_LIMIT');
 ok('validator accepts scarce alternatives (no deadlock)',base());
 {const x=withAlts(5);const c=x.lesson.vocab.find(v=>v.word==='review3');c.word=c.display=c.audio_text='alt0';ok('validator accepts 2 recent + 1 alternative',x)}
 {const x=withAlts(5);x.runtime.focus_pool=['review0','review1','review2','review4'].map(w=>[w,50,['dont']]);x.reviewHistory[1].vocab=[];bad('validator rejects 4 focus words when non-focus alternatives exist',x,'PM_FOCUS_MIX_HIGH')}
 {const x=withAlts(5);x.reviewHistory[1].vocab=[];x.sameDayAm.review_vocab=['app0'];x.reviewHistory[2].review_vocab=['app0'];bad('validator rejects application repeating the 08:00 review core',x,'PM_APPLICATION_AM_REVIEW_REPEAT')}
 return n;
};
const standalone=n;
module.exports.standalone=standalone;
