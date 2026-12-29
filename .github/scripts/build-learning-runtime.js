const fs=require('fs'),vm=require('vm'),zlib=require('zlib'),path=require('path');
const {collectUnfamiliar}=require('./unfamiliar-lesson-pool');
const {collectThemeWords}=require('./theme-word-pool');

const rules=JSON.parse(fs.readFileSync('data/learning-pool-rules.json','utf8'));
if(rules.new_pool_formula!=='M ∩ A − D'||rules.review_pool_formula!=='A ∩ D') throw new Error('Unexpected learning-pool formula');

const ctx={window:{}};vm.createContext(ctx);
for(const p of ['data/master-vocab-data.js','data/master-vocab-data-2.js','data/master-vocab-data-3.js','data/oral-vocab-candidates.js','data/daily-vocab-data.js']){
  const isSeed=p.startsWith('data/master-vocab-data');
  const before=isSeed?(ctx.window.MASTER_VOCAB_DB||[]).length:0;
  vm.runInContext(fs.readFileSync(p,'utf8'),ctx,{filename:p});
  if(isSeed){
    const rows=ctx.window.MASTER_VOCAB_DB;
    if(!Array.isArray(rows)||rows.length<=before||rows.slice(before).some(r=>!String((Array.isArray(r)?r[0]:r?.word)||'').trim()))
      throw new Error('Invalid or empty vocabulary source: '+p);
  }
}

const key=s=>String(s||'').trim().toLowerCase();
const masterRaw=Array.isArray(ctx.window.MASTER_VOCAB_DB)?ctx.window.MASTER_VOCAB_DB:[];
const dailyRaw=Array.isArray(ctx.window.DAILY_VOCAB_DB)?ctx.window.DAILY_VOCAB_DB:[];
const lessonStamps=[];
for(const item of dailyRaw){
  if(Array.isArray(item&&item.lesson_occurrences)){
    for(const stamp of item.lesson_occurrences){
      const s=String(stamp||'').trim();
      if(/^\d{4}-\d{2}-\d{2} (?:08:00|18:00|19:00)$/.test(s))lessonStamps.push(s);
    }
  }else{
    const s=String(item&&item.last_seen||'').trim();
    if(/^\d{4}-\d{2}-\d{2} (?:08:00|18:00|19:00)$/.test(s))lessonStamps.push(s);
  }
}
const lessonWatermark=lessonStamps.sort().pop()||'';
const oralRaw=Array.isArray(ctx.window.ORAL_VOCAB_CANDIDATES)?ctx.window.ORAL_VOCAB_CANDIDATES:[];
const weakDoc=JSON.parse(fs.readFileSync('data/weakness-sync.json','utf8'));
const weakWords=weakDoc&&weakDoc.words&&typeof weakDoc.words==='object'
  ?Object.values(weakDoc.words)
  :(Array.isArray(weakDoc)?weakDoc:Object.values(weakDoc||{}).filter(x=>x&&typeof x==='object'&&x.word));

const master=[],masterMeta=new Map(),seen=new Set();
for(const item of masterRaw){
  const w=Array.isArray(item)?item[0]:(item&&item.word);
  const cn=Array.isArray(item)?(item[1]||''):((item&&item.cn)||'');
  const k=key(w);if(!k||seen.has(k))continue;
  seen.add(k);master.push(String(w).trim());masterMeta.set(k,{cn:String(cn||'').trim()});
}
if(!master.length) throw new Error('Vocabulary seed sources are empty');
const primarySet=new Set(master.map(key));

function loadBipaRaw(){
  if(fs.existsSync('data/bipa-runtime-data.js')){
    const bctx={window:{}};vm.createContext(bctx);
    vm.runInContext(fs.readFileSync('data/bipa-runtime-data.js','utf8'),bctx,{filename:'data/bipa-runtime-data.js'});
    const raw=bctx.window.BIPA_VOCAB_RAW||{};
    if(['A1','A2','B1','B2'].every(lv=>Array.isArray(raw[lv])&&raw[lv].length))return raw;
  }
  const parts=[];
  for(let i=1;i<=8;i++){
    const p=`data/bipa-gz-${String(i).padStart(2,'0')}.js`;
    if(!fs.existsSync(p))continue;
    const s=fs.readFileSync(p,'utf8'),m=s.match(/\+'([^']+)'\s*;?\s*$/);
    if(m)parts.push(m[1]);
  }
  if(parts.length===8){
    const text=zlib.gunzipSync(Buffer.from(parts.join(''),'base64')).toString('utf8');
    const raw=JSON.parse(text);
    if(['A1','A2','B1','B2'].every(lv=>Array.isArray(raw[lv])&&raw[lv].length))return raw;
  }
  throw new Error('BIPA source is incomplete');
}

const bipaRaw=loadBipaRaw();
const secondaryCatalog=[],secondarySeen=new Set();
for(const lv of ['A1','A2','B1','B2']){
  const rows=Array.isArray(bipaRaw[lv])?bipaRaw[lv]:[];
  for(const r of rows){
    if(!Array.isArray(r))continue;
    const word=String(r[0]||'').trim(),k=key(word);if(!k||primarySet.has(k)||secondarySeen.has(k))continue;
    const sab=String(r[8]||'').trim().toUpperCase();
    if(lv==='B2'&&sab!=='S')continue;
    const x={word,cn:String(r[1]||'').trim(),en:String(r[2]||'').trim(),root:String(r[3]||'').trim(),root_cn:'',formation:String(r[4]||'').trim(),bipa_level:lv,sab};
    secondarySeen.add(k);secondaryCatalog.push(x);
  }
}

const { isExcludedRecord, unifiedStatusForRecord } = require('./unified-status');
const dailySet=new Set(dailyRaw.map(x=>key(x&&x.word)).filter(Boolean));
const primaryTaughtUnique=master.reduce((n,w)=>n+(dailySet.has(key(w))?1:0),0);
const primaryUnlearnedTotal=master.length-primaryTaughtUnique;
const dailyMeta=new Map(dailyRaw.map(x=>[key(x&&x.word),x]).filter(([k])=>k));
const weakMap=new Map();for(const x of weakWords){const k=key(x&&x.word);if(k)weakMap.set(k,x)}
const activeMap=new Map([...weakMap].filter(([,x])=>x&&unifiedStatusForRecord(x)==='active'));
const isExcluded=isExcludedRecord;
const masteredCount=[...weakMap.values()].filter(x=>x&&unifiedStatusForRecord(x)==='mastered').length;
const secondaryReason=x=>{
  if(!x||typeof x!=='object')return false;
  const r=Array.isArray(x.reasons)?x.reasons:[];
  const h=Array.isArray(x.reason_history)?x.reason_history:[];
  return [...r,...h].some(v=>v==='bipa_secondary_dont'||v==='bipa_secondary_fuzzy');
};
const newMemoryClass=x=>{
  const reasons=Array.isArray(x&&x.reasons)?x.reasons:[];
  if(reasons.some(r=>['manual_unknown','seed_unfamiliar','memory_dont','bipa_secondary_dont'].includes(r)))return 'dont';
  if(reasons.some(r=>['memory_fuzzy','bipa_secondary_fuzzy'].includes(r)))return 'fuzzy';
  return 'unclassified';
};

// Item 4: Personal bank membership stability — once a secondary word is admitted to master-vocab-secondary.js,
// never drop it when marked mastered, excluded, restored, or taught.
const existingSecondaryMap=new Map();
if(fs.existsSync('data/master-vocab-secondary.js')){
  const sCtx={window:{}};vm.createContext(sCtx);
  vm.runInContext(fs.readFileSync('data/master-vocab-secondary.js','utf8'),sCtx);
  const previous=sCtx.window.SECONDARY_MASTER_VOCAB_DB||sCtx.window.MASTER_VOCAB_SECONDARY_DB;
  if(!Array.isArray(previous)||previous.some(item=>!key(item&&item.word)))throw Error('Invalid previously admitted BIPA bank; refusing destructive rebuild');
  for(const item of previous)existingSecondaryMap.set(key(item.word),item);
}
const secondaryMaster=[];
for(const meta of secondaryCatalog){
  const k=key(meta.word);
  const existing=existingSecondaryMap.get(k);
  const x=weakMap.get(k);
  const newlyQualified=!!(x&&unifiedStatusForRecord(x)==='active'&&secondaryReason(x));
  if(!existing&&!newlyQualified)continue;
  const rList=[...(Array.isArray(x&&x.reasons)?x.reasons:[]),...(Array.isArray(x&&x.reason_history)?x.reason_history:[])];
  const reason=rList.includes('bipa_secondary_dont')?'dont':(rList.includes('bipa_secondary_fuzzy')?'fuzzy':(existing&&existing.selection)||'fuzzy');
  secondaryMaster.push(Object.assign({},existing||{},meta,{selection:reason}));
}
// Catalog corrections or grade changes cannot revoke an existing admission. If now in the
// primary source, the personal registry still retains it via that source.
for(const [k,item] of existingSecondaryMap)if(!secondarySeen.has(k)&&!primarySet.has(k))secondaryMaster.push(item);
fs.writeFileSync('data/master-vocab-secondary.js','window.SECONDARY_MASTER_VOCAB_DB = '+JSON.stringify(secondaryMaster,null,2)+';\n');

// Source admission is distinct from training eligibility. All admitted identities merge here;
// source labels are metadata. No source-specific new-word pool or source-priority ordering.
const themeDoc=fs.existsSync('data/theme-words.json')?JSON.parse(fs.readFileSync('data/theme-words.json','utf8')):{weeks:[]};
const themePool=collectThemeWords({doc:themeDoc,dailySet,weakMap,primarySet,secondarySet:new Set(secondaryMaster.map(x=>key(x.word))),lessonWatermark});
const themeReleaseKeys=new Set(themePool.release.map(x=>key(x.word)));
const themeMeta=new Map(themePool.admitted.map(x=>[key(x.word),x]));
const unfamiliarAdmissions=collectUnfamiliar({weakWords,dailySet:new Set(),primarySet:new Set(),secondarySet:new Set(),includeInactive:true});
const unfamiliarMeta=new Map(unfamiliarAdmissions.map(x=>[key(x.word),x]));
const secondaryMeta=new Map(secondaryMaster.map(x=>[key(x.word),x]));
const registry=new Map();
function admit(word,meta,source){
  const k=key(word);if(!k)return;
  const old=registry.get(k)||{word:String(word).trim(),cn:'',sources:[],taught:dailySet.has(k),status:unifiedStatusForRecord(weakMap.get(k))};
  old.cn=old.cn||String(meta?.cn||'').trim();
  if(!old.sources.includes(source))old.sources.push(source);
  registry.set(k,old);
}
for(const d of dailyRaw)admit(d.word,d,'daily');
for(const w of master)admit(w,masterMeta.get(key(w)),'seed');
for(const x of secondaryMaster)admit(x.word,x,'bipa');
for(const x of themePool.admitted)admit(x.word,x,'theme');
for(const x of unfamiliarAdmissions)admit(x.word,x,'user_unknown');
// New eligibility is one predicate. Theme-only admissions wait for the existing release gate.
// A word independently admitted through a user or existing bank remains eligible on that evidence.
const newEntries=[...registry.values()].filter(x=>{
  if(x.taught||x.status!=='active')return false;
  const k=key(x.word);
  return themeReleaseKeys.has(k)||x.sources.includes('user_unknown')||
    (activeMap.has(k)&&(x.sources.includes('seed')||x.sources.includes('bipa')));
});
const memoryClass=x=>{
  const k=key(x.word),cls=newMemoryClass(weakMap.get(k));
  return cls==='unclassified'&&(themeReleaseKeys.has(k)||x.sources.includes('user_unknown')||activeMap.has(k))?'dont':cls;
};
// Keep explicit approved theme release as a pedagogical priority, not a separate vocabulary bank.
// Within a memory class: released theme, then all other words by normalized identity.
newEntries.sort((a,b)=>Number(themeReleaseKeys.has(key(b.word)))-Number(themeReleaseKeys.has(key(a.word)))||key(a.word).localeCompare(key(b.word)));
const newFull=newEntries.map(x=>x.word);
const primaryNewFull=newEntries.filter(x=>x.sources.includes('seed')).map(x=>x.word);
const secondaryNewFull=newEntries.filter(x=>x.sources.includes('bipa')).map(x=>x.word);
const unfamiliarNewFull=newEntries.filter(x=>x.sources.includes('user_unknown')&&!x.sources.includes('seed')&&!x.sources.includes('bipa')).map(x=>x.word);
const activeMasterPool='unified_personal';
const newDontFull=newEntries.filter(x=>memoryClass(x)==='dont').map(x=>x.word);
const newFuzzyFull=newEntries.filter(x=>memoryClass(x)==='fuzzy').map(x=>x.word);
const newUnclassifiedFull=newEntries.filter(x=>memoryClass(x)==='unclassified').map(x=>x.word);
const personalBank={total:registry.size,active:0,mastered:0,excluded:0};
for(const x of registry.values())personalBank[x.status]++;
// Historical weak marks without current admission evidence are explicitly retained for audit,
// never silently promoted into training (including the retired Top1000).
const bipaCatalogKeys=new Set(Object.values(bipaRaw).flatMap(rows=>rows.map(r=>key(r[0]))));
const pendingHistorical=[...activeMap.entries()].filter(([k])=>!registry.has(k)).map(([k,x])=>[
  x.word,Array.isArray(x.reasons)?x.reasons.join('|'):'',x.source||'',!!String(x.cn||'').trim(),
  bipaCatalogKeys.has(k), 'hold_no_current_admission'
]).sort((a,b)=>key(a[0]).localeCompare(key(b[0])));
const extraAdmissions=[...registry.values()].filter(x=>!x.taught&&!x.sources.includes('seed')&&!x.sources.includes('bipa')).map(x=>[x.word,x.cn,x.sources]);
const newDontSet=new Set(newDontFull.map(key));
const newFuzzySet=new Set(newFuzzyFull.map(key));

const newFullSet=new Set(newFull.map(key));
const oralFull=oralRaw
  .filter(x=>newFullSet.has(key(x&&x.word)))
  .map(x=>[String(x.word||'').trim(),x.register||'',x.oral||'',x.root||'',Number.isFinite(Number(x.rank))?Number(x.rank):999999])
  .sort((a,b)=>((a[1]==='口语'?0:1)-(b[1]==='口语'?0:1))||(a[4]-b[4])||a[0].localeCompare(b[0]));
const oralExposed=oralFull;
const oralDontFull=oralFull.filter(x=>newDontSet.has(key(x[0])));
const oralFuzzyFull=oralFull.filter(x=>newFuzzySet.has(key(x[0])));
const oralDontExposed=oralDontFull;
const oralFuzzyExposed=oralFuzzyFull;
const newDontExposed=newDontFull;
const newFuzzyExposed=newFuzzyFull;
const newUnclassifiedExposed=newUnclassifiedFull;
const newExposed=newFull;
const newMeta=newExposed.map(w=>{
  const k=key(w),meta=themeMeta.get(k)||unfamiliarMeta.get(k)||secondaryMeta.get(k)||masterMeta.get(k)||{};
  return [w,meta.cn||''];
});

const reviewFull=[];
for(const x of activeMap.values()){
  const k=key(x.word);if(!registry.get(k)?.taught||registry.get(k).status!=='active')continue;
  const reasons=Array.isArray(x.reasons)?x.reasons:[];
  let p=4;
  if(reasons.includes('quick_wrong')||reasons.includes('lesson_wrong')||reasons.includes('manual_unknown'))p=1;
  else if(reasons.includes('listening_wrong')||reasons.includes('memory_dont')||reasons.includes('bipa_secondary_dont'))p=2;
  else if(reasons.includes('listening_slow')||reasons.includes('memory_fuzzy')||reasons.includes('bipa_secondary_fuzzy'))p=3;
  const d=dailyMeta.get(k)||{};
  reviewFull.push([
    String(x.word||'').trim(),p,Number(x.wrong_count||0),x.last_wrong||'',x.last_review||'',
    d.cn||x.cn||(secondaryMeta.get(k)||{}).cn||'',d.root||x.root||(secondaryMeta.get(k)||{}).root||'',d.root_cn||x.root_cn||''
  ]);
}
// Taught words without a weakness record (e.g. newly taught theme words) default to active (待强化).
for(const d of dailyRaw){
  const k=key(d&&d.word);if(!k||weakMap.has(k))continue;
  const tm=themeMeta.get(k);
  reviewFull.push([
    String(d.word||'').trim(),tm?2:4,0,'','',
    d.cn||(tm&&tm.cn)||'',d.root||'',d.root_cn||''
  ]);
}
reviewFull.sort((a,b)=>{
  if(a[1]!==b[1])return a[1]-b[1];
  if(a[2]!==b[2])return b[2]-a[2];
  if(a[1]===1&&String(a[3]||'')!==String(b[3]||''))return String(b[3]||'').localeCompare(String(a[3]||''));
  const ar=String(a[4]||''),br=String(b[4]||'');
  if(ar!==br)return ar.localeCompare(br);
  return String(a[0]).localeCompare(String(b[0]));
});
const reviewExposed=reviewFull;

const focusFull=[];
for(const x of activeMap.values()){
  const k=key(x.word);if(!registry.get(k)?.taught||registry.get(k).status!=='active')continue;
  const reasons=Array.isArray(x.reasons)?x.reasons:[];
  let score=0,signals=[];
  if(reasons.includes('automation_fail')){score+=50;signals.push('automation_fail');}
  if(reasons.includes('quick_wrong')){score+=36;signals.push('quick_wrong');}
  if(reasons.includes('lesson_wrong')){score+=36;signals.push('lesson_wrong');}
  if(reasons.includes('listening_wrong')){score+=32;signals.push('listening_wrong');}
  if(reasons.includes('manual_unknown')||reasons.includes('seed_unfamiliar')){score+=30;signals.push('unknown');}
  if(reasons.includes('memory_dont')||reasons.includes('bipa_secondary_dont')){score+=28;signals.push('dont');}
  if(reasons.includes('memory_fuzzy')||reasons.includes('bipa_secondary_fuzzy')){score+=20;signals.push('fuzzy');}
  if(reasons.includes('listening_slow')){score+=14;signals.push('listening_slow');}
  if(!score)continue;
  score+=Math.min(12,Number(x.wrong_count||0)*2);
  const d=dailyMeta.get(k)||{},meta=secondaryMeta.get(k)||{};
  focusFull.push([
    String(x.word||'').trim(),score,signals,Number(x.wrong_count||0),
    x.last_wrong||'',x.last_review||'',d.cn||x.cn||meta.cn||'',
    d.root||x.root||meta.root||'',d.root_cn||x.root_cn||''
  ]);
}
focusFull.sort((a,b)=>{
  if(a[1]!==b[1])return b[1]-a[1];
  if(a[3]!==b[3])return b[3]-a[3];
  const ar=String(a[4]||a[5]||''),br=String(b[4]||b[5]||'');
  if(ar!==br)return br.localeCompare(ar);
  return String(a[0]).localeCompare(String(b[0]));
});
const focusExposed=focusFull.slice(0,30);

const listeningFocusFull=[];
for(const x of weakMap.values()){
  const k=key(x&&x.word);if(!k||!dailySet.has(k)||unifiedStatusForRecord(x)!=='active')continue;
  const reasons=Array.isArray(x.reasons)?x.reasons:[];
  const signals=[];let score=0;
  if(reasons.includes('listening_wrong')){score+=40;signals.push('listening_wrong');}
  if(reasons.includes('listening_slow')){score+=18;signals.push('listening_slow');}
  if(!score)continue;
  const d=dailyMeta.get(k)||{},meta=secondaryMeta.get(k)||{};
  listeningFocusFull.push([
    String(x.word||'').trim(),score,'active',signals,
    d.cn||x.cn||meta.cn||'',d.root||x.root||meta.root||'',d.root_cn||x.root_cn||''
  ]);
}
listeningFocusFull.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
const listeningFocusExposed=listeningFocusFull;

// All taught active words are eligible for ranking; the existing date, goal, cooldown,
// sweep and card-frequency policies still determine the actual lesson. The focus window
// remains a priority label, NOT an eligibility boundary. Old recurrence arrays are kept
// empty for consumers reading historic runtime shapes; review_pool now covers every word.
const legacyFull=[],legacyExposed=[],themeReviewExposed=[],sameDayAmExposed=[],rotationExposed=[];
const recurrenceFull=[],recurrencePool=[];
if(new Set(reviewExposed.map(x=>key(x[0]))).size!==reviewFull.length||
   reviewFull.length!==[...registry.values()].filter(x=>x.taught&&x.status==='active').length)
  throw Error('Unified taught-active coverage mismatch');

const runtime={
  version:4,
  rules_version:Number(rules.version||0),
  generated_at:new Date().toISOString(),
  lesson_watermark:lessonWatermark,
  weakness_updated_at:weakDoc&&weakDoc.updated_at?weakDoc.updated_at:'',
  active_master_pool:activeMasterPool,
  secondary_master_file:'data/master-vocab-secondary.js',
  personal_bank:personalBank,
  additional_admissions:extraAdmissions,
  stats:{
    master_unique:master.length,
    primary_master_unique:master.length,
    secondary_master_unique:secondaryMaster.length,
    secondary_catalog_unique:secondaryCatalog.length,
    weak_active_total:activeMap.size,
    historical_unadmitted_active:pendingHistorical.length,
    weak_mastered_total:masteredCount,
    daily_taught_unique:dailySet.size,
    primary_taught_unique:primaryTaughtUnique,
    primary_unlearned_total:primaryUnlearnedTotal,
    primary_new_pool_total_full:primaryNewFull.length,
    secondary_new_pool_total_full:secondaryNewFull.length,
    unfamiliar_new_pool_total_full:unfamiliarNewFull.length,
    theme_new_eligible_total:themePool.eligible.length,
    theme_new_released:themePool.release.length,
    theme_taught_no_record:themePool.taughtNoRecord.length,
    theme_review_exposed:themeReviewExposed.length,
    new_pool_total_full:newFull.length,
    new_pool_exposed:newExposed.length,
    new_pool_dont_total_full:newDontFull.length,
    new_pool_dont_exposed:newDontExposed.length,
    new_pool_fuzzy_total_full:newFuzzyFull.length,
    new_pool_fuzzy_exposed:newFuzzyExposed.length,
    new_pool_unclassified_total_full:newUnclassifiedFull.length,
    new_pool_unclassified_exposed:newUnclassifiedExposed.length,
    review_pool_total_full:reviewFull.length,
    legacy_unverified_total_full:legacyFull.length,
    legacy_unverified_exposed:legacyExposed.length,
    same_day_am_review_exposed:sameDayAmExposed.length,
    review_rotation_exposed:rotationExposed.length,
    recurrence_pool_total_full:recurrenceFull.length,
    recurrence_pool_exposed:recurrencePool.length,
    review_pool_exposed:reviewExposed.length,
    focus_pool_total_full:focusFull.length,
    focus_pool_exposed:focusExposed.length,
    listening_focus_pool_total_full:listeningFocusFull.length,
    listening_focus_pool_exposed:listeningFocusExposed.length,
    oral_new_pool_total_full:oralFull.length,
    oral_new_pool_exposed:oralExposed.length,
    oral_new_pool_dont_total_full:oralDontFull.length,
    oral_new_pool_dont_exposed:oralDontExposed.length,
    oral_new_pool_fuzzy_total_full:oralFuzzyFull.length,
    oral_new_pool_fuzzy_exposed:oralFuzzyExposed.length
  },
  schema:{
    new_meta:['word','cn'],
    oral:['word','register','counterpart','root','rank'],
    review:['word','priority','wrong_count','last_wrong','last_review','cn','root','root_cn'],
    focus:['word','score','signals','wrong_count','last_wrong','last_review','cn','root','root_cn'],
    listening_focus:['word','score','status','signals','cn','root','root_cn'],
    recurrence:['word','priority','cn'],
    theme_new:['word','cn','formal','note','theme_id']
  },
  new_pool:newExposed,
  unfamiliar_new_pool:unfamiliarNewFull.slice(),
  theme_new_pool:themePool.release.map(x=>[x.word,x.cn,x.formal,x.note,x.theme_id]),
  new_pool_dont:newDontExposed,
  new_pool_fuzzy:newFuzzyExposed,
  new_pool_unclassified:newUnclassifiedExposed,
  new_meta:newMeta,
  oral_new_pool:oralExposed,
  oral_new_pool_dont:oralDontExposed,
  oral_new_pool_fuzzy:oralFuzzyExposed,
  review_pool:reviewExposed,
  focus_pool:focusExposed,
  listening_focus_pool:listeningFocusExposed,
  recurrence_pool:recurrencePool
};

// Repeated recovery checks must not generate new commits solely by changing the clock.
// Keep the last successful generation time when the complete derived payload is identical.
const previousRuntimePath='data/learning-runtime.json';
if(fs.existsSync(previousRuntimePath)){
  const previousRuntime=JSON.parse(fs.readFileSync(previousRuntimePath,'utf8'));
  const withoutGenerationTime=value=>{const copy={...value};delete copy.generated_at;return copy;};
  if(Number.isFinite(Date.parse(previousRuntime.generated_at)) &&
     JSON.stringify(withoutGenerationTime(previousRuntime))===JSON.stringify(withoutGenerationTime(runtime))){
    runtime.generated_at=previousRuntime.generated_at;
    console.log('Runtime unchanged: keeping previous generated_at; no timestamp-only commit.');
  }
}
fs.writeFileSync('data/learning-runtime.json',JSON.stringify(runtime)+'\n');
const audit={
  generated_at:runtime.generated_at,
  lesson_watermark:runtime.lesson_watermark,
  master_unique:master.length,
  primary_new_pool_total:primaryNewFull.length,
  secondary_master_unique:secondaryMaster.length,
  secondary_new_pool_total:secondaryNewFull.length,
  unfamiliar_new_pool_total:runtime.stats.unfamiliar_new_pool_total_full,
  active_master_pool:activeMasterPool,
  weak_active_total:activeMap.size,
  weak_mastered_total:masteredCount,
  daily_taught_unique:dailySet.size,
  primary_taught_unique:primaryTaughtUnique,
  primary_unlearned_total:primaryUnlearnedTotal,
  new_pool_total:runtime.stats.new_pool_total_full,
  new_pool_dont_total:runtime.stats.new_pool_dont_total_full,
  new_pool_fuzzy_total:runtime.stats.new_pool_fuzzy_total_full,
  new_pool_unclassified_total:runtime.stats.new_pool_unclassified_total_full,
  review_pool_total:runtime.stats.review_pool_total_full,
  focus_pool_total:runtime.stats.focus_pool_total_full,
  listening_focus_pool_total:runtime.stats.listening_focus_pool_total_full,
  oral_new_pool_total:runtime.stats.oral_new_pool_total_full,
  historical_unadmitted_schema:['word','reason','source','has_meaning','in_current_bipa_catalog','disposition'],
  historical_unadmitted_active:pendingHistorical,
  rules:{
    new_pool:'one admitted vocabulary index; active and untaught; approved theme release and explicit user admission; source labels never rank',
    review_pool:'all active taught words, no fixed candidate cap; recurrence uses the same set',
    focus_pool:'high-priority subset of weak_active ∩ daily_vocab; automation_fail > quick_wrong > listening_wrong > unknown > dont > fuzzy > listening_slow',
    listening_focus_pool:'auditory weakness overlay for active taught words only',
    secondary:'BIPA人工筛选不会/模糊；B2仅S；与原始来源重复的词去重',
    unfamiliar:'用户主动标记是统一词库的入库证据；不建立独立资格池'
  }
};
fs.writeFileSync('data/learning-pool-audit.json',JSON.stringify(audit,null,2)+'\n');
console.log(runtime.stats,'active_master_pool='+activeMasterPool);
