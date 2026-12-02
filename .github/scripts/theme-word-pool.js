'use strict';
// Theme new words (2026-11-21, user decision): each review-phase theme week brings a short, user-approved list of
// high-frequency words for that scene that the user has not learned yet (data/theme-words.json). They are a small,
// bounded supplement like the unfamiliar pool, not an expansion of the 977 primary library or the BIPA library.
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
      if(weak&&weak.status==='mastered')continue;               // already known: never teach or review again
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
module.exports={collectThemeWords,readThemeWeeks,weekForDate};

// CLI for lesson generators (2026-12-02, 先教后用): node .github/scripts/theme-word-pool.js --date D --session am|pm
// prints this week's theme words split into taught (on a card of an earlier lesson this week, or of today's 08:00 for an
// 18:00 lesson) and not_yet_taught. Words in not_yet_taught must not appear in the lesson unless they are on its own cards
// (normally exactly runtime.theme_new_pool). Read-only.
if(require.main===module){
  const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..','..');
  const arg=k=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:undefined};
  const date=arg('date'),session=arg('session');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))||!['am','pm'].includes(session)){console.error('usage: --date YYYY-MM-DD --session am|pm');process.exit(2);}
  const rd=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
  const doc=rd('data/theme-words.json'),week=weekForDate(doc,date);
  const out={date,session,teach_first_from:doc.teach_first_from||null,rule_on:!!(doc.teach_first_from&&date>=doc.teach_first_from&&week),theme_id:week?week.theme_id:null,start_date:week?week.start_date:null,taught:[],not_yet_taught:[]};
  if(week){
    const taught=new Set(),index=rd('data/daily/index.json');
    for(const row of index.dates||[]){
      if(!row||row.date<week.start_date||row.date>date)continue;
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
