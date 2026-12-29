const fs=require('fs'),vm=require('vm');
const {isDeepStrictEqual}=require('util');
const ctx={window:{}};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('data/daily-vocab-data.js','utf8'),ctx,{filename:'data/daily-vocab-data.js'});
for(const mf of ['data/master-vocab-data.js','data/master-vocab-data-2.js','data/master-vocab-data-3.js','data/master-vocab-secondary.js']){
  if(fs.existsSync(mf))vm.runInContext(fs.readFileSync(mf,'utf8'),ctx,{filename:mf});
}
const daily=Array.isArray(ctx.window.DAILY_VOCAB_DB)?ctx.window.DAILY_VOCAB_DB:[];
const weakDoc=JSON.parse(fs.readFileSync('data/weakness-sync.json','utf8'));
const runtime=JSON.parse(fs.readFileSync('data/learning-runtime.json','utf8'));
const key=s=>String(s||'').trim().toLowerCase();
const taught=new Map();
for(const x of daily){const k=key(x&&x.word);if(k&&!taught.has(k))taught.set(k,x)}
const personalSet=new Set(taught.keys());
for(const x of (ctx.window.MASTER_VOCAB_DB||[])){const k=key(Array.isArray(x)?x[0]:x&&x.word);if(k)personalSet.add(k);}
for(const x of (ctx.window.SECONDARY_MASTER_VOCAB_DB||ctx.window.MASTER_VOCAB_SECONDARY_DB||[])){const k=key(Array.isArray(x)?x[0]:x&&x.word);if(k)personalSet.add(k);}
const { unifiedStatusForRecord } = require('./unified-status');
const weak=weakDoc&&weakDoc.words&&typeof weakDoc.words==='object'?weakDoc.words:{};
let mastered=0,active=0,unverified=0,excluded=0;
for(const k of taught.keys()){
  const st=unifiedStatusForRecord(weak[k]);
  if(st==='excluded')excluded++;
  else if(st==='mastered')mastered++;
  else active++;
}
let pMastered=0,pActive=0,pExcluded=0,preTaughtMastered=0;
for(const k of personalSet){
  const st=unifiedStatusForRecord(weak[k]);
  if(st==='excluded')pExcluded++;
  else if(st==='mastered'){pMastered++;if(!taught.has(k))preTaughtMastered++;}
  else pActive++;
}
const personalBank=runtime.personal_bank||{total:personalSet.size,mastered:pMastered,active:pActive,excluded:pExcluded};
if(runtime.additional_admissions){for(const row of runtime.additional_admissions){if(unifiedStatusForRecord(weak[key(row[0])])==='mastered')preTaughtMastered++;}}
const total=taught.size;
const primaryMasterTotal=Number(runtime.stats&&runtime.stats.primary_master_unique||0);
const primaryTaughtUnique=Number(runtime.stats&&runtime.stats.primary_taught_unique||0);
const primaryUnlearnedTotal=Number(runtime.stats&&runtime.stats.primary_unlearned_total||0);
const primaryEligibleNewTotal=Number(runtime.stats&&runtime.stats.primary_new_pool_total_full||0);
const secondaryEligibleNewTotal=Number(runtime.stats&&runtime.stats.secondary_new_pool_total_full||0);
const activeMasterPool='unified_personal';
if(!primaryMasterTotal||primaryTaughtUnique<0||primaryUnlearnedTotal<0||primaryTaughtUnique+primaryUnlearnedTotal!==primaryMasterTotal)throw new Error('Profile primary coverage mismatch');
const primaryCoveragePercent=Math.round(primaryTaughtUnique/primaryMasterTotal*1000)/10;
if(active!==Number(runtime.stats&&runtime.stats.review_pool_total_full||0))throw new Error(`Profile active mismatch: ${active} != runtime review ${runtime.stats&&runtime.stats.review_pool_total_full}`);
if(total!==Number(runtime.stats&&runtime.stats.daily_taught_unique||0))throw new Error(`Profile taught mismatch: ${total} != runtime taught ${runtime.stats&&runtime.stats.daily_taught_unique}`);
// 2026-11-16 (user decision): display-only review-phase state for the profile — whether the phase is on today
// (Jakarta) and how the confirmed goals (data/vocab-goals.json) split the words still needing reinforcement.
// Nothing here feeds word selection, scheduling or mastery; those keep reading review-phase.js themselves.
const reviewPhase=require('./review-phase.js');
const jktToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const phaseDoc=reviewPhase.load(),phaseOn=reviewPhase.on(phaseDoc,jktToday);
let phaseGoals=null;
if(phaseOn){
  const gDoc=fs.existsSync('data/vocab-goals.json')?JSON.parse(fs.readFileSync('data/vocab-goals.json','utf8')):null;
  const gw={};if(gDoc&&gDoc.words)for(const [w,x] of Object.entries(gDoc.words))gw[key(w)]=x;
  phaseGoals={use:0,fast:0,recognize:0,none:0};
  for(const k of taught.keys()){
    if(unifiedStatusForRecord(weak[k])!=='active')continue;
    const g=gw[k];
    if(g&&g.goal==='recognize')phaseGoals.recognize++;
    else if(g&&(g.goal==='use'||g.goal==='unsure')){phaseGoals.use++;if(g.fast===true)phaseGoals.fast++;}
    else phaseGoals.none++;
  }
}
const focus=(Array.isArray(runtime.focus_pool)?runtime.focus_pool:[]).slice(0,8).map(x=>({word:String(x[0]||''),score:Number(x[1]||0),signals:Array.isArray(x[2])?x[2]:[],wrong_count:Math.max(0,Number(x[3]||0)),last_wrong:String(x[4]||''),last_review:String(x[5]||''),cn:String(x[6]||'')}));
const out={version:1,generated_at:new Date().toISOString(),source_updated_at:weakDoc.updated_at||'',personal_bank:personalBank,pre_taught_mastered:preTaughtMastered,taught_total:total,confirmed_mastered:mastered,needs_reinforcement:active,excluded_from_training:excluded,unverified,mastery_percent:total?Math.round(mastered/total*1000)/10:0,primary_master_total:primaryMasterTotal,primary_taught_unique:primaryTaughtUnique,primary_unlearned_total:primaryUnlearnedTotal,primary_coverage_percent:primaryCoveragePercent,primary_eligible_new_total:primaryEligibleNewTotal,secondary_eligible_new_total:secondaryEligibleNewTotal,eligible_new_total:Number(runtime.stats&&runtime.stats.new_pool_total_full||0),active_master_pool:activeMasterPool,review_phase:{active:phaseOn,activated_at:phaseOn?String(phaseDoc.activated_at):'',goals:phaseGoals},focus_total:Number(runtime.stats&&runtime.stats.focus_pool_total_full||0),focus_words:focus,definitions:{personal_bank:'唯一派生词汇索引（已学、历史入库、已批准主题、主动陌生词）去重及三状态统计',taught_total:'已正式进入每日学习词库的去重词数',confirmed_mastered:'已正式学习且统一状态为mastered',needs_reinforcement:'已正式学习且统一状态仍为active',excluded_from_training:'主动退出所有训练，不属于真实掌握',unverified:'历史兼容字段，三状态模型下固定为0',mastery_percent:'confirmed_mastered / taught_total；仅表示已学词中的确认掌握比例',primary_taught_unique:'原始词汇来源中已经正式进入每日学习的去重词数',primary_unlearned_total:'原始词汇来源中尚未正式进入每日学习的词数',primary_coverage_percent:'primary_taught_unique / primary_master_total',primary_eligible_new_total:'原始词汇来源尚未学习词中，当前同时满足新词资格规则的数量',secondary_eligible_new_total:'BIPA导入词中当前符合新词资格且尚未正式学习的数量',eligible_new_total:'当前合法待学新词总候选数（含主题新词、陌生词及重新激活词）',active_master_pool:'统一个人词库，不按来源或待学余量切换',review_phase:'复习阶段是否已生效（data/review-phase.json），以及待强化词按已确认目标（data/vocab-goals.json）的分布；只用于显示'}};
if(mastered+active+excluded+unverified!==total)throw new Error('Profile partition mismatch');
// The profile is a derived view; a recovery check alone must not invalidate site caches.
const oldProfilePath='data/vocab-profile.json';
if(fs.existsSync(oldProfilePath)){
  const previousProfile=JSON.parse(fs.readFileSync(oldProfilePath,'utf8'));
  const withoutGenerationTime=value=>{const copy={...value};delete copy.generated_at;return copy;};
  if(Number.isFinite(Date.parse(previousProfile.generated_at)) &&
     isDeepStrictEqual(withoutGenerationTime(previousProfile),withoutGenerationTime(out))){
    out.generated_at=previousProfile.generated_at;
    console.log('Profile unchanged: keeping previous generated_at; no timestamp-only commit.');
  }
}
fs.writeFileSync('data/vocab-profile.json',JSON.stringify(out,null,2)+'\n');
console.log(out);
