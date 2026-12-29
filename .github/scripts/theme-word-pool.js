'use strict';
const { unifiedStatusForRecord } = require('./unified-status');
// Theme new words (2026-11-21, user decision): each review-phase theme week brings a short, user-approved list of
// high-frequency words for that scene that the user has not learned yet (data/theme-words.json). They are a small,
// bounded supplement like the unfamiliar pool, not an expansion of the original vocabulary source or the BIPA import.
//
// - A week's list becomes eligible only after the PM lesson of the day before its start_date is published
//   (lesson watermark >= "<start-1> 18:00"), so the Sunday PM is validated against the old runtime and the Monday AM
//   is the first lesson that can teach them.
// - Only the next `per_lesson` untaught words are released into runtime.new_pool at a time. The existing review-cycle
//   rules then teach exactly those words in the next AM (rest of the cards = review cycle) and the next PM
//   (new = min(available, pm_new max)), which keeps the daily card total unchanged.
// - Taught theme words with no weakness record are exposed for review (they cannot be in A ∩ D); the A ∩ D totals that
//   the vocab profile checks stay untouched. Mastered words never come back.
const key=s=>String(s||'').trim().toLowerCase();
const DAY=86400000;
function prevDay(d){return new Date(Date.parse(d+'T00:00:00Z')-DAY).toISOString().slice(0,10)}
function validWord(w){return w&&w.length<=60&&!/[<>\r\n\t]/.test(w)}

function readThemeWeeks(doc){
  const weeks=Array.isArray(doc&&doc.weeks)?doc.weeks:[];
  return weeks.filter(x=>x&&x.approved===true&&/^\d{4}-\d{2}-\d{2}$/.test(String(x.start_date||'')))
    .slice().sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)));
}

function collectThemeWords({doc,dailySet,weakMap,primarySet,secondarySet,lessonWatermark}){
  const perLesson=Math.max(0,Math.min(3,Number.isInteger(doc&&doc.per_lesson)?doc.per_lesson:2));
  const wm=String(lessonWatermark||'');
  const eligible=[],taught=[],seen=new Set();
  for(const week of readThemeWeeks(doc)){
    const open=wm>=prevDay(week.start_date)+' 18:00';
    for(const x of Array.isArray(week.words)?week.words:[]){
      const word=String(x&&x.word||'').trim(),k=key(word),cn=String(x&&x.cn||'').trim();
      if(!validWord(word)||!cn||seen.has(k))continue;
      seen.add(k);
      const weak=weakMap.get(k);
      if(unifiedStatusForRecord(weak)!=='active')continue;               // already known: never teach or review again
      if(primarySet.has(k)||secondarySet.has(k))continue;      // library words keep their own rules
      const meta={word,cn,formal:String(x.formal||'').trim(),note:String(x.note||'').trim(),theme_id:String(week.theme_id||'')};
      if(dailySet.has(k)){if(!weak)taught.push(meta);continue;}  // taught: review via weakness if it has a record
      if(open)eligible.push(meta);
    }
  }
  return {perLesson,eligible,release:eligible.slice(0,perLesson),taughtNoRecord:taught};
}
// 2026-12-02 (user decision, REVIEW-PHASE.md 第四节「先教后用」): the approved theme week that `date` falls in
// (start_date <= date < start_date + 7), or null. Lessons may only use this week's theme words once they are taught.
function weekForDate(doc,date){
  const at=Date.parse(String(date||'')+'T00:00:00Z');if(!Number.isFinite(at))return null;
  let hit=null;
  for(const w of readThemeWeeks(doc)){const s=Date.parse(w.start_date+'T00:00:00Z');if(s<=at&&at<s+7*DAY)hit=w;}
  return hit;
}
// Positive evidence only: these runtime pools are taught-word pools, never infer teaching from absence in new_pool.
// Do not use a snapshot from this lesson or a future lesson when validating historical candidates.
function priorTaughtThemeWords(runtime,date,session){
  const target=String(date||'')+' '+(session==='am'?'08:00':'18:00'),wm=String(runtime&&runtime.lesson_watermark||'');
  if(!/^\d{4}-\d{2}-\d{2} (08:00|18:00|19:00)$/.test(wm)||wm>=target)return new Set();
  const names=x=>Array.isArray(x)?x.map(v=>key(Array.isArray(v)?v[0]:typeof v==='string'?v:v&&v.word)).filter(Boolean):[];
  const fresh=new Set(names(runtime.new_pool));
  return new Set([...names(runtime.review_pool),...names(runtime.recurrence_pool)].filter(w=>!fresh.has(w)));
}

// Independent theme-list maintenance only. Reads local sources and emits candidate-level decisions, never source data.
function checkDraft(words,{dailySet,weakMap,primarySet,secondarySet,priorSet}){
  if(!Array.isArray(words))throw Error('Draft must be a JSON array of word objects');
  const seen=new Set();
  return words.map(x=>{
    const word=String(x&&x.word||'').trim(),k=key(word),reasons=[];
    if(!validWord(word)||!String(x&&x.cn||'').trim())reasons.push('invalid');
    if(seen.has(k))reasons.push('duplicate_draft');seen.add(k);
    if(dailySet.has(k))reasons.push('already_taught');
    const status=unifiedStatusForRecord(weakMap.get(k));if(status!=='active')reasons.push(status);
    if(primarySet.has(k))reasons.push('primary_library');
    if(secondarySet.has(k))reasons.push('secondary_library');
    if(priorSet.has(k))reasons.push('prior_theme');
    return {word,ok:reasons.length===0,reasons};
  });
}
function checkDraftLocal(root,words){
  const fs=require('fs'),path=require('path'),vm=require('vm');
  const rd=f=>fs.readFileSync(path.join(root,f),'utf8'),ctx={window:{}};vm.createContext(ctx);
  for(const f of ['data/master-vocab-data.js','data/master-vocab-data-2.js','data/master-vocab-data-3.js','data/master-vocab-secondary.js','data/daily-vocab-data.js'])vm.runInContext(rd(f),ctx,{filename:f});
  const names=x=>{if(!Array.isArray(x))throw Error('Missing vocabulary source');return new Set(x.map(v=>key(Array.isArray(v)?v[0]:v&&v.word)).filter(Boolean))};
  const weak=JSON.parse(rd('data/weakness-sync.json')),rows=weak&&weak.words&&typeof weak.words==='object'?Object.values(weak.words):Array.isArray(weak)?weak:Object.values(weak||{}).filter(v=>v&&typeof v==='object'&&v.word);
  const doc=JSON.parse(rd('data/theme-words.json')),priorSet=new Set((doc.weeks||[]).flatMap(w=>(w.words||[]).map(v=>key(v.word))));
  return checkDraft(words,{dailySet:names(ctx.window.DAILY_VOCAB_DB),weakMap:new Map(rows.filter(v=>v&&v.word).map(v=>[key(v.word),v])),primarySet:names(ctx.window.MASTER_VOCAB_DB),secondarySet:names(ctx.window.SECONDARY_MASTER_VOCAB_DB),priorSet});
}
module.exports={collectThemeWords,readThemeWeeks,weekForDate,priorTaughtThemeWords,checkDraft,checkDraftLocal};

// CLI for lesson generators (2026-12-02, 先教后用): node .github/scripts/theme-word-pool.js --date D --session am|pm
// prints this week's theme words split into taught (on a card of an earlier lesson this week, or of today's 08:00 for an
// 18:00 lesson) and not_yet_taught, including positive prior-taught evidence from the synchronized runtime. Words in not_yet_taught must not appear in the lesson unless they are on its own cards
// (normally exactly runtime.theme_new_pool). Read-only.
if(require.main===module){
  const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..','..');
  const arg=k=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:undefined};
  const draft=arg('check-draft');
  if(draft){try{const results=checkDraftLocal(root,JSON.parse(fs.readFileSync(draft,'utf8')));console.log(JSON.stringify({results,accepted:results.filter(x=>x.ok).length},null,1));}catch(e){console.error(e.message);process.exitCode=2;}return;}
  const date=arg('date'),session=arg('session');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))||!['am','pm'].includes(session)){console.error('usage: --date YYYY-MM-DD --session am|pm');process.exit(2);}
  const rd=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
  const doc=rd('data/theme-words.json'),week=weekForDate(doc,date);
  const out={date,session,teach_first_from:doc.teach_first_from||null,rule_on:!!(doc.teach_first_from&&date>=doc.teach_first_from&&week),theme_id:week?week.theme_id:null,start_date:week?week.start_date:null,taught:[],not_yet_taught:[]};
  if(week){
    const index=rd('data/daily/index.json'),runtime=rd('data/learning-runtime.json');
    const taught=priorTaughtThemeWords(runtime.lesson_watermark===index.dates.flatMap(r=>[...(r.am?[r.date+' 08:00']:[]),...(r.pm?[r.date+(r.date>='2026-09-16'?' 18:00':' 19:00')]:[])]).sort().at(-1)?runtime:null,date,session);
    const from=new Date(Date.parse(date+'T00:00:00Z')-7*DAY).toISOString().slice(0,10);
    for(const row of index.dates||[]){
      if(!row||row.date<from||row.date>date)continue;
      for(const s of ['am','pm']){
        if(row[s]!==true||(row.date===date&&(s==='pm'||session==='am')))continue;
        const f=path.join(root,'data','daily',row.date+'-'+s+'.json');if(!fs.existsSync(f))continue;
        for(const v of rd(path.relative(root,f)).vocab||[])taught.add(key(v&&v.word));
      }
    }
    for(const x of week.words||[]){const w=String(x&&x.word||'').trim();if(w)(taught.has(key(w))?out.taught:out.not_yet_taught).push(w);}
  }
  console.log(JSON.stringify(out,null,1));
}
