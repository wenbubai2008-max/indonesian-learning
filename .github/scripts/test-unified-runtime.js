'use strict';
/**
 * Unified personal-bank & eligibility drill: runs the REAL build-learning-runtime.js against a
 * throw-away isolated copy of data/ to verify:
 *   1. Baseline copy builds cleanly and idempotently with valid unified runtime invariants
 *   2. oral_new_pool is a subset of new_pool
 *   3. Taught words without weakness record default to active in review_pool
 *   4. recurrence_pool holds only pending-review words and is disjoint from review_pool and new_pool
 *   5. Untaught/reactivated primary and secondary words both enter new_pool without phase gating
 *   6. Repository data files remain untouched
 * Never skips based on production handoff phase and never touches repo data files.
 */
const assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path'),vm=require('vm');
const {execFileSync}=require('child_process');
const repo=path.resolve(__dirname,'..','..');
const builder=path.join(repo,'.github','scripts','build-learning-runtime.js');
const key=s=>String(s||'').trim().toLowerCase();

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'unified-runtime-'));
process.on('exit',()=>{try{fs.rmSync(tmp,{recursive:true,force:true})}catch(e){}});
fs.cpSync(path.join(repo,'data'),path.join(tmp,'data'),{recursive:true});

const rd=p=>JSON.parse(fs.readFileSync(path.join(tmp,p),'utf8'));
const build=()=>{execFileSync('node',[builder],{cwd:tmp,stdio:'pipe'});return rd('data/learning-runtime.json')};
const dailyFile=path.join(tmp,'data','daily-vocab-data.js');
const taughtStamp='2026-08-22 08:00';
const markTaught=words=>{
 if(!words.length)return;
 const rows=words.map(w=>({word:w,cn:'drill',last_seen:taughtStamp,lesson_occurrences:[taughtStamp]}));
 fs.appendFileSync(dailyFile,'\nwindow.DAILY_VOCAB_DB.push(...'+JSON.stringify(rows)+');\n');
};
const win=(()=>{const c={window:{}};vm.createContext(c);
 for(const p of ['master-vocab-data.js','master-vocab-data-2.js','master-vocab-data-3.js'])vm.runInContext(fs.readFileSync(path.join(tmp,'data',p),'utf8'),c);
 return c.window})();
const win2=(()=>{const c={window:{}};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(tmp,'data','master-vocab-secondary.js'),'utf8'),c);return c.window})();
const primary=new Set(win.MASTER_VOCAB_DB.map(x=>key(Array.isArray(x)?x[0]:x.word)));
const secondary=new Set((win2.SECONDARY_MASTER_VOCAB_DB||[]).map(x=>key(x.word)));
const taughtKeys=()=>{const c={window:{}};vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(tmp,'data','daily-vocab-data.js'),'utf8'),c);return (c.window.DAILY_VOCAB_DB||[]).map(x=>key(x.word)).filter(Boolean)};
let n=0;const t=(name,fn)=>{try{fn();n++}catch(e){e.message=name+': '+e.message;throw e}};

const realRuntimeBefore=fs.readFileSync(path.join(repo,'data','learning-runtime.json'),'utf8');
const base=build();
const baseline={pool:base.active_master_pool,newCount:base.stats.new_pool_total_full,reviewCount:base.stats.review_pool_total_full};

t('0 baseline copy builds deterministically and satisfies unified runtime invariants',()=>{
 assert.equal(base.version,4);
 assert.equal(base.rules_version,4);
 assert.equal(base.stats.master_unique,primary.size);
 assert.equal(base.active_master_pool,'unified_personal');
 assert.ok(!('handoff' in base));
 const again=build();
 assert.equal(again.active_master_pool,baseline.pool);
 assert.equal(again.stats.new_pool_total_full,baseline.newCount);
 assert.equal(again.stats.review_pool_total_full,baseline.reviewCount);
 assert.equal(again.generated_at,base.generated_at);
});


t('Previously admitted BIPA survives catalog drift and corrupt input fails closed',()=>{
 const file=path.join(tmp,'data','master-vocab-secondary.js'),original=fs.readFileSync(file,'utf8');
 try{
  fs.appendFileSync(file,'\nwindow.SECONDARY_MASTER_VOCAB_DB.push({word:"zzadmittedfixture",cn:"测试",selection:"dont"});');
  const rt=build(),next=fs.readFileSync(file,'utf8');
  assert(next.includes('zzadmittedfixture'),'historical membership survived absent catalog entry');
  assert.equal(rt.personal_bank.total,base.personal_bank.total+1);
  fs.writeFileSync(file,'window.SECONDARY_MASTER_VOCAB_DB = null;');
  assert.throws(build,/Invalid previously admitted BIPA bank/);
  assert.equal(fs.readFileSync(file,'utf8'),'window.SECONDARY_MASTER_VOCAB_DB = null;','no destructive replacement');
 }finally{fs.writeFileSync(file,original);build();}
});
t('Variable source size is allowed; missing or empty source still fails closed',()=>{
 const file=path.join(tmp,'data','master-vocab-data-3.js'),original=fs.readFileSync(file,'utf8');
 try{
  fs.appendFileSync(file,'\nwindow.MASTER_VOCAB_DB.push(["zznewsourcefixture","测试"]);\n');
  assert.equal(build().stats.master_unique,primary.size+1);
  fs.writeFileSync(file,original+'\nwindow.MASTER_VOCAB_DB.pop();\n');
  assert.equal(build().stats.master_unique,primary.size-1);
  fs.writeFileSync(file,'// empty source');
  assert.throws(build,/Invalid or empty vocabulary source/);
 }finally{fs.writeFileSync(file,original);build()}
});
t('A1 oral pool is a legal subset of new_pool',()=>{
 const pool=new Set(base.new_pool.map(key));
 assert.ok(base.oral_new_pool.every(x=>pool.has(key(x[0]))),'oral pool is a subset of new_pool');
});

t('A2 taught words without weakness record default to active in review_pool',()=>{
 const taught=new Set(taughtKeys());
 const weak=rd('data/weakness-sync.json').words,wk=new Set(Object.keys(weak).map(key));
 const {unifiedStatusForRecord}=require('./unified-status');
 const active=[...taught].filter(w=>!wk.has(w)||(unifiedStatusForRecord(weak[w])==='active')).length;
 assert.equal(base.stats.review_pool_total_full,active,'review_pool_total_full includes taught words without weakness record');
 assert.equal(base.stats.legacy_unverified_total_full,0);
 assert.equal(base.stats.legacy_unverified_exposed,0);
 assert.ok(base.review_pool.every(r=>{const w=key(r[0]);return taught.has(w)&&(!wk.has(w)||(unifiedStatusForRecord(weak[w])==='active'));}),'all review_pool rows are active or taught-no-record');
});

t('All three live practice modes and extensive reading share the complete eligible taught set',()=>{
 const app={localStorage:{getItem:()=>null,setItem:()=>{}},addEventListener:()=>{},dispatchEvent:()=>{}};
 const weak=rd('data/weakness-sync.json').words;
 const {unifiedStatusForRecord}=require('./unified-status');
 app.WeaknessPool={all:()=>Object.entries(weak).map(([word,r])=>({...r,word})),unifiedStatusForRecord};
 const ctx={window:app,CustomEvent:function(){},Date,Intl};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(dailyFile,'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(repo,'data/vocab-study-coach.js'),'utf8'),ctx);
 const expected=base.review_pool.map(x=>key(x[0])).sort();
 const coach=app.VocabStudyCoach;
 assert.deepEqual(Array.from(coach.baseWords(),x=>key(x.word)).sort(),expected);
 for(const mode of ['quick','auto','listen']){
   assert.ok(coach.candidates(mode,Date.now()).every(x=>expected.includes(key(x.word))),mode+' must never score outside the unified eligible set');
   for(const w of expected)assert.ok(coach.status(mode,w,Date.now()),mode+' must recognize every taught active identity');
 }
 assert.equal(require('./reading-review').readingReview({date:'2026-12-30',runtime:base}).pool_size,expected.length);
});
t('A3 recurrence_pool holds only pending-review words and never overlaps review_pool',()=>{
 const taught=new Set(taughtKeys()),weak=rd('data/weakness-sync.json').words,wk=Object.fromEntries(Object.keys(weak).map(x=>[key(x),weak[x]]));
 const rows=base.recurrence_pool;
 assert.equal(rows.length,0);
 assert.equal(base.review_pool.length,base.stats.review_pool_total_full);
 assert.equal(base.new_pool.length,base.stats.new_pool_total_full);
 assert.equal(base.stats.recurrence_pool_exposed,rows.length);
 const inReview=new Set(base.review_pool.map(r=>key(r[0])));
 for(const r of rows){
  assert.equal(r.length,3);const w=key(r[0]);
  assert.ok(taught.has(w),'taught: '+w);
  assert.ok(!inReview.has(w),'disjoint from review_pool: '+w);
  const rec=wk[w];
  const { unifiedStatusForRecord } = require('./unified-status');
  assert.equal(unifiedStatusForRecord(rec), 'active', 'recurrence_pool word must be active: '+w);
 }
 const newPool=new Set(base.new_pool.map(key));
 assert.ok(rows.every(r=>!newPool.has(key(r[0]))),'no new word');
 assert.equal(rows.length,base.stats.recurrence_pool_total_full);
});

t('History-only records stay held, and all three modes share full taught-active coverage',()=>{
 const audit=rd('data/learning-pool-audit.json'),held=audit.historical_unadmitted_active;
 assert.equal(held.length,base.stats.historical_unadmitted_active);
 const eligible=new Set([...base.new_pool,...base.review_pool.map(r=>r[0])].map(key));
 assert.ok(held.every(r=>r[5]==='hold_no_current_admission'&&!eligible.has(key(r[0]))));
 assert.equal(base.personal_bank.total,base.personal_bank.active+base.personal_bank.mastered+base.personal_bank.excluded);
});
t('B reactivated untaught primary and secondary words both enter new_pool without phase gating',()=>{
 const taught=new Set(taughtKeys());
 const pWord=[...primary].find(w=>!taught.has(w));
 const bc={window:{}};vm.createContext(bc);
 vm.runInContext(fs.readFileSync(path.join(tmp,'data','bipa-level-a1-gz.js'),'utf8'),bc);
 const bipaA1=JSON.parse(require('zlib').gunzipSync(Buffer.from(bc.window.BIPA_LEVEL_GZ.A1,'base64')).toString('utf8'));
 const sWord=bipaA1.map(r=>key(r[0])).find(w=>w&&!taught.has(w)&&!primary.has(w)&&!secondary.has(w));
 assert.ok(pWord,'untaught primary word exists');
 assert.ok(sWord,'untaught secondary word exists');
 const wkPath=path.join(tmp,'data','weakness-sync.json');
 const wk=JSON.parse(fs.readFileSync(wkPath,'utf8'));
 wk.words[pWord]={word:pWord,status:'active',reasons:['memory_dont']};
 wk.words[sWord]={word:sWord,status:'active',reasons:['bipa_secondary_dont']};
 fs.writeFileSync(wkPath,JSON.stringify(wk));
 const stale=rd('data/learning-runtime.json');assert.ok(!stale.new_pool.map(key).includes(pWord),'stale runtime has not yet seen new marks');
 wk.words.zzfixture={word:'zzfixture',status:'active',cn:'测试词',reasons:['manual_unknown']};
 wk.words.zzhistory={word:'zzhistory',status:'active',cn:'历史词',reasons:['memory_dont']};fs.writeFileSync(wkPath,JSON.stringify(wk));
 const rt=build();assert.equal(rt.active_master_pool,'unified_personal');assert.ok(rt.unfamiliar_new_pool.includes('zzfixture'));assert.equal(rt.stats.unfamiliar_new_pool_total_full,rt.unfamiliar_new_pool.length);
 const np=new Set(rt.new_pool.map(key));
 assert.ok(np.has(pWord),'reactivated untaught primary word enters new_pool regardless of legacy handoff phase');
 assert.ok(np.has(sWord),'untaught secondary word enters new_pool');
 assert.ok(!np.has('zzhistory'),'historical memory label alone cannot revive retired corpus');
 assert.ok(rt.additional_admissions.some(r=>r[0]==='zzfixture'),'user-approved new word enters personal index before teaching');
 markTaught([pWord,sWord]);
 const rt2=build();
 const np2=new Set(rt2.new_pool.map(key));
 assert.ok(!np2.has(pWord)&&!np2.has(sWord),'once taught, both leave new_pool');
});

t('Zero new candidates remain unified; no phase switch',()=>{
 const wkPath=path.join(tmp,'data','weakness-sync.json'),wk=rd('data/weakness-sync.json'),taught=new Set(taughtKeys());
 for(const [k,r] of Object.entries(wk.words))if(!taught.has(key(k)))r.status='mastered';
 fs.writeFileSync(wkPath,JSON.stringify(wk));
 fs.writeFileSync(path.join(tmp,'data','theme-words.json'),JSON.stringify({weeks:[]}));
 const rt=build();assert.equal(rt.active_master_pool,'unified_personal');assert.equal(rt.stats.new_pool_total_full,0);
 assert.deepEqual(rt.new_pool,[]);assert.deepEqual(rt.unfamiliar_new_pool,[]);
});
t('C repository data untouched',()=>{
 assert.ok(!fs.existsSync(path.join(tmp,'data','master-handoff-state.json')));
 assert.equal(fs.readFileSync(path.join(repo,'data','learning-runtime.json'),'utf8'),realRuntimeBefore);
});

console.log(`unified runtime drill: ${n} checks passed (0 skipped)`);
