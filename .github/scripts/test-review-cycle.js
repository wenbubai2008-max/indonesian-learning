'use strict';
// 2026-10-14: review-cycle mode (user decision). When fewer than 10 legal new words remain, the 08:00 lesson teaches
// every remaining new word and fills its other cards with cycle_vocab words; when fewer than 3 remain for 18:00, the PM
// teaches all of them and grows its review group (4-9). Normal lessons must behave exactly as before.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const repo=path.resolve(__dirname,'..','..'),read=f=>JSON.parse(fs.readFileSync(path.join(repo,f),'utf8'));
const {validate}=require('./validate-lesson-candidate');
const {rank,activeWords}=require('./review-rotation');
const clone=x=>JSON.parse(JSON.stringify(x));
const index=read('data/daily/index.json'),rules=read('data/learning-pool-rules.json'),baseRuntime=read('data/learning-runtime.json');
const codes=r=>new Set(r.errors.map(e=>e.code));
const CYCLE=['CYCLE_NOT_ACTIVE','CYCLE_NEW_REQUIRED','CYCLE_VOCAB_MISMATCH','CYCLE_WORD_INELIGIBLE','CYCLE_ORAL_FLAG'];
const w=v=>String(v.word).trim().toLowerCase();
const row=x=>[x,2,0,'','','','',''];
let n=0;const t=(name,fn)=>{try{fn();n++}catch(e){e.message=name+': '+e.message;throw e}};

// ---------- 08:00 ----------
const am=read('data/daily/2026-10-14-am.json'),amWords=am.vocab.map(w);
function amRuntime(newWords){
 const rt=clone(baseRuntime);
 rt.new_pool=newWords.map(x=>[x,'']);rt.new_pool_dont=newWords.slice();rt.new_pool_fuzzy=[];rt.new_pool_unclassified=[];rt.oral_new_pool=[];rt.oral_new_pool_dont=[];
 const have=new Set(rt.review_pool.map(r=>String(r[0]).toLowerCase()));
 for(const x of [...amWords,...am.review_vocab.map(s=>s.toLowerCase())])if(!have.has(x)&&!newWords.includes(x))rt.review_pool.push(row(x));
 return rt;
}
const runAm=(lesson,rt)=>validate({lesson,index,runtime:rt,rules,expectedDate:'2026-10-14',expectedSession:'am',sameDayAm:null,previousPm:null,reviewHistory:[]});
const four=amWords.slice(0,4),six=amWords.slice(4);
t('A1 cycle AM: 4 remaining new words + 6 cycle words passes every cycle rule',()=>{
 const L=clone(am);L.cycle_vocab=six;L.vocab.forEach(v=>{if(six.includes(w(v)))v.is_oral_new=false});
 const c=codes(runAm(L,amRuntime(four)));
 for(const k of [...CYCLE,'AM_CORE_COUNT','NEW_WORD_INELIGIBLE','AM_DONT_PRIORITY','NEW_MEMORY_POOL_INVALID'])assert.ok(!c.has(k),k);
});
t('A2 cycle AM without cycle_vocab is rejected',()=>{assert.ok(codes(runAm(clone(am),amRuntime(four))).has('CYCLE_VOCAB_MISMATCH'))});
t('A3 cycle AM must teach every remaining new word first',()=>{
 const L=clone(am);L.cycle_vocab=six;const rt=amRuntime([...four,'kata-baru-lain']);
 assert.ok(codes(runAm(L,rt)).has('CYCLE_NEW_REQUIRED'));
});
t('A4 a cycle word must come from review_pool',()=>{
 const L=clone(am);L.cycle_vocab=six;const rt=amRuntime(four);rt.review_pool=rt.review_pool.filter(r=>String(r[0]).toLowerCase()!==six[0]);
 assert.ok(codes(runAm(L,rt)).has('CYCLE_WORD_INELIGIBLE'));
});
t('A5 normal mode: cycle_vocab is refused and the 10-new-word contract is unchanged',()=>{
 const L=clone(am);L.cycle_vocab=six;const c=codes(runAm(L,amRuntime(amWords.concat(['x1','x2']))));
 assert.ok(c.has('CYCLE_NOT_ACTIVE'));
 const c2=codes(runAm(clone(am),amRuntime(amWords.concat(['x1','x2']))));
 for(const k of CYCLE)assert.ok(!c2.has(k),k);
 assert.ok(!c2.has('NEW_WORD_INELIGIBLE'));
});

// ---------- 18:00 ----------
const pm=read('data/daily/2026-10-13-pm.json'),sameAm=read('data/daily/2026-10-13-am.json');
function pmRuntime(newWords,extraReview){
 const rt=clone(baseRuntime);rt.new_pool=newWords.map(x=>[x,'']);rt.new_pool_dont=newWords.slice();rt.new_pool_fuzzy=[];rt.new_pool_unclassified=[];rt.oral_new_pool=[];rt.oral_new_pool_dont=[];
 const have=new Set(rt.review_pool.map(r=>String(r[0]).toLowerCase()));
 for(const x of [...pm.vocab.map(w),...extraReview])if(!have.has(x)&&!newWords.includes(x))rt.review_pool.push(row(x));
 return rt;
}
const runPm=(lesson,rt,amLesson=sameAm)=>validate({lesson,index,runtime:rt,rules,expectedDate:'2026-10-13',expectedSession:'pm',sameDayAm:amLesson,previousPm:null,reviewHistory:[]});
const toReview=L=>{const x=clone(L);x.vocab.forEach(v=>{if(v.source_group==='new'){v.source_group='review';v.is_new=false;v.is_oral_new=false}});x.new_words=[];return x};
t('P1 cycle PM: no new words left, review group grows to keep 10-12 cards',()=>{
 const c=codes(runPm(toReview(pm),pmRuntime([],[])));assert.ok(!c.has('PM_GROUP_COUNT'),'group count');assert.ok(!c.has('PM_NEW_WORDS_MISMATCH'));
});
t('P2 cycle PM still teaching new words that do not exist is rejected',()=>{assert.ok(codes(runPm(clone(pm),pmRuntime([],[]))).has('PM_GROUP_COUNT'))});
t('P3 normal PM keeps 3-4 new words',()=>{
 const pool=pm.new_words.map(s=>s.toLowerCase()).concat(['x1','x2','x3']);
 assert.ok(!codes(runPm(clone(pm),pmRuntime(pool,[]))).has('PM_GROUP_COUNT'));
 assert.ok(codes(runPm(toReview(pm),pmRuntime(pool,[]))).has('PM_GROUP_COUNT'));
});
t('P4 a same-day AM cycle word is an old word reviewed at 08:00, not a new word',()=>{
 const L=toReview(pm),app=L.vocab.find(v=>v.source_group==='application');
 const amX=clone(sameAm),cw=w(app);
 if(!amX.vocab.some(v=>w(v)===cw))amX.vocab[0]=Object.assign({},amX.vocab[0],{word:app.word});
 amX.cycle_vocab=[app.word];
 app.usage_note='今天08:00复习过的老词。';app.formation=String(app.formation||'').replace(/今天\s*08:00\s*(新学|已教)[^。]*。?/g,'');
 const c=codes(runPm(L,pmRuntime([],[]),amX));
 assert.ok(!c.has('AM_MARKER_FALSE')&&!c.has('AM_MARKER_MISSING'),'cycle word marked as 08:00 old review');
 delete amX.cycle_vocab;assert.ok(codes(runPm(L,pmRuntime([],[]),amX)).has('AM_MARKER_FALSE'),'without cycle_vocab the same word counts as an 08:00 new word');
});

// ---------- 2026-11-04: five new PM words, unchanged review/application slots ----------
const modernDate='2026-11-04';
function modernPm(){
 const L=clone(pm);L.date=modernDate;L.day=75;L.time='18:00';
 const samples=L.vocab.filter(v=>v.source_group==='new');
 const added=['synthetic-novel-04a','synthetic-novel-04b'].map((name,i)=>{
  const v=clone(samples[i]);v.word=name;v.display=name;v.audio_text=name;
  v.is_oral_new=false;v.is_new=true;return v;
 });
 L.vocab.push(...added);L.new_words.push(...added.map(v=>v.word));
 return L;
}
const modernAm=clone(sameAm);modernAm.date=modernDate;
const modernRun=(L,newPool)=>validate({lesson:L,index,runtime:pmRuntime(newPool,[]),rules,expectedDate:modernDate,expectedSession:'pm',sameDayAm:modernAm,previousPm:null,reviewHistory:[]});
t('P5 normal PM on Nov 4 requires 5 new, retains 5 review + 2 application, 12 total',()=>{
 const L=modernPm(),c=codes(modernRun(L,L.new_words));
 assert.equal(L.vocab.length,12);assert.equal(L.vocab.filter(x=>x.source_group==='review').length,5);
 assert.equal(L.vocab.filter(x=>x.source_group==='application').length,2);
 assert.ok(!c.has('PM_CORE_COUNT')&&!c.has('PM_GROUP_COUNT'),[...c].join(','));
});
t('P6 four new words are rejected as normal when five legal new words exist',()=>{
 const L=modernPm(),v=L.vocab.find(x=>x.word==='synthetic-novel-04b');v.source_group='review';v.is_new=false;
 L.new_words=L.new_words.filter(w=>w!==v.word);
 assert.ok(codes(modernRun(L,modernPm().new_words)).has('PM_GROUP_COUNT'));
});
t('P7 with only four legal new words the PM teaches all four in the existing 10-12-card review cycle',()=>{
 const L=modernPm(),v=L.vocab.find(x=>x.word==='synthetic-novel-04b');v.source_group='review';v.is_new=false;
 L.new_words=L.new_words.filter(w=>w!==v.word);
 const c=codes(modernRun(L,L.new_words));
 assert.ok(!c.has('PM_GROUP_COUNT')&&!c.has('PM_CORE_COUNT'),[...c].join(','));
});

// ---------- ranking and ledger ----------
t('R1 cycle words are active reviews in the exposure ledger',()=>{
 assert.deepEqual(activeWords({session:'am',review_vocab:['a'],cycle_vocab:['B']},null),['a','b']);
});
t('R2 ranking fills cycle slots half weakest, half longest unseen, disjoint from review_vocab',()=>{
 const out=rank({date:'2026-10-15',session:'am',runtime:baseRuntime,rotation:rules.review_rotation,reviewHistory:[],longHistory:[],reviewCount:5,cycleCount:6});
 const c=out.review_cycle;assert.ok(c&&c.active);assert.equal(c.cycle_words.length,6);
 assert.equal(new Set(c.cycle_words).size,6);assert.equal(c.weak.length,3);
 // A same-root or look-alike partner can replace a stale filler, but not a weak pick.
 assert.equal(c.stale.length+c.group.length,3);
 assert.ok(c.cycle_words.every(x=>!out.recommended_review.includes(x)),'disjoint from review_vocab');
 const none=rank({date:'2026-10-15',session:'am',runtime:baseRuntime,rotation:rules.review_rotation,reviewHistory:[],longHistory:[],reviewCount:5});
 assert.equal(none.review_cycle,null,'no cycle in normal mode');
 assert.deepEqual(none.recommended_review,out.recommended_review,'review_vocab picks unchanged by the cycle');
});
// 2026-11-17 (user decision, REVIEW-PHASE.md 2.3): cycle cards come in groups — same root, then look-alike spellings.
// The real expanded pool can already contain competing groups. A controlled ranking fixture tests the
// exact contract independently of changing daily learning records.
const groupRuntime=()=>({...clone(baseRuntime),review_pool:Array.from({length:20},(_,i)=>[String.fromCharCode(97+i)+'fixture',1,10-i/2,'','','',i<2?'fixed_core_pair':'','']),focus_pool:[],recurrence_pool:[]});

t('cycle groups: a same-root partner replaces a stale filler, weak picks stay, members sit together',()=>{
 const R=o=>rank({date:'2026-10-15',session:'am',runtime:o,rotation:rules.review_rotation,reviewHistory:[],longHistory:[],reviewCount:5,cycleCount:6}).review_cycle;
 const base=R(groupRuntime()),A=base.weak[0];assert.ok(A&&base.stale.length,'fixture has weak and stale picks');
 const rt=groupRuntime();const rA=rt.review_pool.find(r=>String(r[0]).toLowerCase()===A);rA[6]='zzroot';
 rt.review_pool.push([A.slice(0,-1)+'z',1,0,'','','','','']);
 rt.review_pool.push(['zzpartner',2,0,'','','','zzroot','']);
 const c=R(rt);
 assert.ok(c.cycle_words.includes('zzpartner'),'partner pulled in');assert.deepEqual(c.weak,base.weak,'weak picks unchanged');
 assert.equal(c.cycle_words.length,6);assert.ok(c.group.includes('zzpartner'));assert.ok(c.groups.length<=2);
 assert.deepEqual(c.groups[0],{kind:'same_root',key:'zzroot',words:[A,'zzpartner']});
 for(const g of c.groups){const ix=g.words.map(w=>c.cycle_words.indexOf(w)).sort((a,b)=>a-b);assert.ok(ix[0]>=0&&ix[ix.length-1]-ix[0]===ix.length-1,'group members adjacent: '+g.words)}
 assert.ok(c.stale.length<base.stale.length,'stale fillers were swapped, never weak picks');
});
t('cycle groups: look-alike spellings pair up; unrelated words and multi-word phrases do not',()=>{
 const R=o=>rank({date:'2026-10-15',session:'am',runtime:o,rotation:rules.review_rotation,reviewHistory:[],longHistory:[],reviewCount:5,cycleCount:6}).review_cycle;
 const base=R(groupRuntime()),A=base.weak[0];
 const rt=groupRuntime();rt.review_pool.find(r=>String(r[0]).toLowerCase()===A)[6]='';
 const one=A.slice(0,-1)+(A.endsWith('z')?'y':'z'),two=A.slice(0,-2)+'zy';   // one letter apart vs two letters apart
 rt.review_pool.push([two,2,0,'','','','','']);rt.review_pool.push([one,2,0,'','','','','']);rt.review_pool.push(['zz phrase',2,0,'','','','','']);
 const c=R(rt);const g=c.groups.find(g=>g.kind==='look_alike');
 assert.ok(g&&g.words[0]===A&&g.words.includes(one),JSON.stringify(c.groups));
 assert.ok(!c.groups.some(g=>g.words.includes(two)||g.words.includes('zz phrase')),'two letters apart / phrases are not look-alike');
 const {rank:_r}=require('./review-rotation');
});

console.log('Review cycle tests passed: '+n+' checks (AM 4+6 cycle, cycle_vocab required, remaining new first, review_pool only, normal mode unchanged, PM 0-new growth, 08:00 old-review marker, ledger, ranking split).');
