const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../..');
// Review phase (2026-10-25, dormant): while data/review-phase.json is off, PC(d) returns the old fixed counts.
// The release check also runs this guard inside an older main tree that may not have review-phase.js yet: then the
// phase is simply off.
let RPH = null; try { RPH = require('./review-phase'); } catch (e) { RPH = null; }
const PHASE = RPH ? RPH.load(ROOT) : { active: false };
const OLD_COUNTS = { am_cards:[10,10], am_reading:[80,120], pm_core:[10,12], pm_new:[3,4], pm_review:[4,6], pm_review_cycle:[4,9], pm_application:[2,3], pm_dialogue:[4,1e9] };
const PC = d => RPH ? RPH.counts(PHASE, d) : JSON.parse(JSON.stringify(OLD_COUNTS)), PON = d => !!RPH && RPH.on(PHASE, d);
// Dated review-phase rules (REGRESSION-GUARD §50/§52/§53): the real-lesson checks below follow the rule in force on each date.
const STORY = d => (RPH && typeof RPH.storyRule === 'function') ? RPH.storyRule(PHASE, d) : null;
const PTS = d => (RPH && typeof RPH.pmTestShape === 'function') ? RPH.pmTestShape(PHASE, d) : {choice:3,fill:2,order:1};
const PSLIM = d => !!(RPH && typeof RPH.pmSlim === 'function' && RPH.pmSlim(PHASE, d));
// 2026-12-01 (REVIEW-PHASE.md 3.2): from pm_lite.from the 18:00 lesson is lighter — short background (reading.intro), thin cards, no retell.
const PLITE = d => (RPH && typeof RPH.pmLite === 'function') ? RPH.pmLite(PHASE, d) : null;
// 2026-12-03 (REVIEW-PHASE.md 2.6): from am_lite.from the 08:00 cards are thin like the lighter 18:00 cards.
const ALITE = d => (RPH && typeof RPH.amLite === 'function') ? RPH.amLite(PHASE, d) : null;
// 2026-11-17 (§57): from am_zh2id.from a review-phase AM's review-quiz item may be a 中文→选印尼语 item whose target is review_vocab.
const AZH = d => !!(RPH && typeof RPH.amZh2id === 'function' && RPH.amZh2id(PHASE, d));
// Fixed AM output is retired on the configured am_confusable date; old pinned trees and earlier lessons keep the old contract.
const ACONF = d => !!(RPH && typeof RPH.amConfusable === 'function' && RPH.amConfusable(PHASE, d));
function amOutputCanonical(lesson, d){
  if(ACONF(d)) return lesson.output === undefined; // confusable_pair is optional; never resurrect output.
  const output = lesson.output || {};
  return Boolean(String(output.task || '').trim() && String(output.reference_answer || '').trim() && String(output.reference_cn || '').trim());
}
const failures = [];
const warnings = [];
const passes = [];

function rel(p){ return path.join(ROOT, p); }
function read(p){ return fs.readFileSync(rel(p), 'utf8'); }
function readJSON(p){ return JSON.parse(read(p)); }
function ok(cond, msg){
  if(cond) passes.push(msg);
  else failures.push(msg);
}
function warn(cond, msg){ if(cond) warnings.push(msg); }
function norm(s){ return String(s == null ? '' : s).trim().toLowerCase().replace(/[.,!?;:，。！？；：]/g,'').replace(/\s+/g,' '); }
function wordCount(s){ return String(s || '').trim().split(/\s+/).filter(Boolean).length; }
function inRange(n,a,b){ return Number.isInteger(n) && n >= a && n <= b; }
function unique(arr){ return new Set(arr).size === arr.length; }
function cacheKeyBumpCheck(indexHtml){
  const { execFileSync } = require('child_process');
  const EXEMPT = new Set(['data/daily-vocab-data.js','data/extensive-reading-data.js','data/extensive-reading-history.js','data/vocab-profile-ui.js']);
  const git = (args, opts) => execFileSync('git', args, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }, opts||{}));
  let baseSha = '', baseIndex = '';
  try { baseSha = git(['rev-parse','--verify','--quiet',(process.env.GUARD_CACHE_BASE||'HEAD^')+'^{commit}']).trim(); baseIndex = git(['show', baseSha+':index.html']); }
  catch (e) { console.log('  SKIP  cache-key bump check (no git base commit available)'); return; }
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stale = [];
  for (const m of indexHtml.matchAll(/(?:src|href)="(data\/[^"?]+\.(?:js|css))\?v=([^"]+)"/g)) {
    const file = m[1], key = m[2];
    if (EXEMPT.has(file)) continue;
    const b = baseIndex.match(new RegExp('(?:src|href)="' + esc(file) + '\\?v=([^"]+)"'));
    if (!b || b[1] !== key) continue; // new reference or key already bumped
    let changed = false;
    try { git(['diff','--quiet',baseSha,'--',file]); } catch (e) { changed = e.status === 1; }
    if (changed) stale.push(file);
  }
  ok(!stale.length, 'changed homepage JS/CSS files bump their ?v= cache key' + (stale.length ? ' (not bumped: ' + stale.join(', ') + ')' : ''));
}
function fileHash12(p){ return crypto.createHash('sha256').update(read(p)).digest('hex').slice(0,12); }
function completedStamp(row,session){
  const d=String(row&&row.date||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return '';
  if(session==='am'&&row.am===true)return d+' 08:00';
  if(session==='pm'&&row.pm===true)return d+' '+(d>='2026-09-16'?'18:00':'19:00');
  return '';
}
function latestCompletedStamp(index){
  const stamps=[];
  for(const row of (Array.isArray(index&&index.dates)?index.dates:[])){
    const a=completedStamp(row,'am'),p=completedStamp(row,'pm');
    if(a)stamps.push(a);if(p)stamps.push(p);
  }
  return stamps.sort().pop()||'';
}
function validateRecentDailyWindow(){
  const index=readJSON('data/daily/index.json');
  const rows=Array.isArray(index.dates)?index.dates:[];
  const counts=new Map();
  for(const row of rows){const d=String(row&&row.date||'');counts.set(d,(counts.get(d)||0)+1)}
  const dups=[...counts.entries()].filter(([d,n])=>d&&n>1).map(([d])=>d);
  ok(dups.length===0,'daily index has no duplicate dates'+(dups.length?': '+dups.join(', '):''));
  const dated=rows.filter(r=>r&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.date||''))).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const recent=dated.slice(-7);

  // Full modern-history identity/contract check. The recent-seven-day window
  // remains the deeper check, but older modern lessons must not disappear from it.
  for(const row of dated.filter(x=>String(x.date)>='2026-09-16')){
    for(const session of ['am','pm']){
      if(row[session]!==true)continue;
      const p='data/daily/'+row.date+'-'+session+'.json';
      ok(fs.existsSync(rel(p)),`canonical history ${row.date} ${session}: file exists`);
      if(!fs.existsSync(rel(p)))continue;
      const x=readJSON(p);
      ok(x.date===row.date&&x.session===session&&x.time===(session==='am'?'08:00':'18:00'),`canonical history ${row.date} ${session}: date/session/time`);
      ok(Boolean(String(x.title||'').trim())&&String(x.title).startsWith(session==='am'?'08:00':'18:00'),`canonical history ${row.date} ${session}: title`);
      if(session==='pm'){
        const t=x.daily_test||{};
        const questions=Array.isArray(t.questions)?t.questions:[];
        ok(x.write_status==='lesson_complete',`canonical history ${row.date} pm: lesson_complete`);
        const ts=PTS(row.date);
        ok(!Object.prototype.hasOwnProperty.call(t,'items')&&questions.length===ts.choice+ts.fill+ts.order&&questions.filter(q=>q&&q.type==='choice').length===ts.choice&&questions.filter(q=>q&&q.type==='fill').length===ts.fill&&questions.filter(q=>q&&q.type==='order').length===ts.order,`canonical history ${row.date} pm: only standard ${ts.choice}+${ts.fill}+${ts.order} questions container`);
      }
    }
  }
  const latestDate=dated.length?String(dated[dated.length-1].date):'';
  ok(!latestDate||String(index.updated||'')===latestDate,'daily index.updated matches latest date');
  for(const row of recent){
    const d=String(row.date);
    if(row.am===true){
      const p='data/daily/'+d+'-am.json';
      ok(fs.existsSync(rel(p)),`recent AM ${d}: file exists`);
      if(fs.existsSync(rel(p))){
        const x=readJSON(p),v=Array.isArray(x.vocab)?x.vocab:[],rv=Array.isArray(x.review_vocab)?x.review_vocab:[];
        ok(x.session==='am'&&x.time==='08:00',`recent AM ${d}: session/time canonical`);
        ok(/^08:00/.test(String(x.title||'')),`recent AM ${d}: title canonical`);
        const recentAmWords=v.map(y=>norm(y&&y.word)).filter(Boolean);
        ok(inRange(recentAmWords.length,PC(d).am_cards[0],PC(d).am_cards[1])&&recentAmWords.length===v.length&&unique(recentAmWords),`recent AM ${d}: ${PON(d)?PC(d).am_cards.join('-'):10} unique vocab`);
        ok(inRange(rv.length,4,6)&&rv.every(y=>typeof y==='string'&&y.trim()),`recent AM ${d}: review_vocab canonical`);
        ok(Array.isArray(x.sentences)&&x.sentences.length===5,`recent AM ${d}: 5 sentences`);
        ok(Array.isArray(x.quiz)&&x.quiz.length===3,`recent AM ${d}: 3 quiz questions`);
        if(Array.isArray(x.quiz)&&x.quiz.length===3){
          const recentReviewSet=new Set(rv.map(norm));
          const realReviewQuiz=x.quiz.some(q=>{
            const opts=Array.isArray(q&&q.options)?q.options:[];
            const ai=q&&q.answer_index;
            return (Number.isInteger(ai)&&ai>=0&&ai<opts.length&&recentReviewSet.has(norm(opts[ai])))||(AZH(d)&&q&&q.kind==='zh2id'&&recentReviewSet.has(norm(q.target)));
          });
          ok(realReviewQuiz,`recent AM ${d}: at least one quiz answer is truly in review_vocab`);
        }
        ok(Array.isArray(x.review)&&x.review.length===3,`recent AM ${d}: final review canonical`);
        ok(amOutputCanonical(x,d),ACONF(d)?`recent AM ${d}: retired output absent`:`recent AM ${d}: output canonical`);
        if(d>='2026-09-26'){
          const prev=new Date(d+'T00:00:00Z');prev.setUTCDate(prev.getUTCDate()-1);const pd=prev.toISOString().slice(0,10);
          const pp='data/daily/'+pd+'-pm.json';
          if(fs.existsSync(rel(pp))){
            const pm=readJSON(pp);
            if(pm.write_status==='lesson_complete'){
              const prevNew=new Set((Array.isArray(pm.new_words)?pm.new_words:[]).map(norm));
              const repeated=v.map(y=>norm(y&&y.word)).filter(w=>prevNew.has(w));
              ok(repeated.length===0,`recent AM ${d}: no previous-PM new-word repeat${repeated.length?': '+repeated.join(', '):''}`);
            }
          }
        }
      }
    }
    if(row.pm===true){
      const p='data/daily/'+d+'-pm.json';
      ok(fs.existsSync(rel(p)),`recent PM ${d}: file exists`);
      if(fs.existsSync(rel(p))){
        const x=readJSON(p),v=Array.isArray(x.vocab)?x.vocab:[],test=x.daily_test||{};
        ok(x.session==='pm'&&x.time===(d>='2026-09-16'?'18:00':'19:00'),`recent PM ${d}: session/time canonical`);
        ok(x.write_status==='lesson_complete',`recent PM ${d}: lesson_complete`);
        const recentPmWords=v.map(y=>norm(y&&y.word)).filter(Boolean);
        const count=PC(d),newCount=v.filter(y=>y&&y.source_group==='new').length;
        const cycle=!PON(d)&&newCount<count.pm_new[0],pmCore=cycle?[10,12]:count.pm_core;
        ok(inRange(v.length,pmCore[0],pmCore[1])&&recentPmWords.length===v.length&&unique(recentPmWords),`recent PM ${d}: ${pmCore.join('-')} unique vocab`);
        ok(x.dialogue&&Array.isArray(x.dialogue.lines)&&x.dialogue.lines.length>=PC(d).pm_dialogue[0]&&x.dialogue.lines.length<=PC(d).pm_dialogue[1],`recent PM ${d}: dialogue canonical`);
        ok(Array.isArray(x.rewrite)&&inRange(x.rewrite.length,PSLIM(d)?1:3,PSLIM(d)?2:4),`recent PM ${d}: rewrite canonical`);
        const recentQuestions=Array.isArray(test.questions)?test.questions:[];
        const recentChoice=recentQuestions.filter(q=>q&&q.type==='choice').length;
        const recentFill=recentQuestions.filter(q=>q&&q.type==='fill').length;
        const recentOrder=recentQuestions.filter(q=>q&&q.type==='order').length;
        const rts=PTS(d);
        ok(recentQuestions.length===rts.choice+rts.fill+rts.order&&recentChoice===rts.choice&&recentFill===rts.fill&&recentOrder===rts.order,`recent PM ${d}: daily_test is ${rts.choice} choice + ${rts.fill} fill + ${rts.order} order`);
        if(PLITE(d))ok(x.review===undefined&&x.reading&&x.reading.intro===true,`recent PM ${d}: lighter PM has a short background and no retell`);
        else ok(x.review&&!Array.isArray(x.review)&&Array.isArray(x.review.steps)&&x.review.steps.length>0,`recent PM ${d}: final review canonical`);
        if(d>='2026-09-26'){
          const ap='data/daily/'+d+'-am.json';
          if(fs.existsSync(rel(ap))){
            const am=readJSON(ap),amNew=new Set((Array.isArray(am.vocab)?am.vocab:[]).map(y=>norm(y&&y.word)));
            const pmNew=(Array.isArray(x.new_words)?x.new_words:[]).map(norm).filter(w=>amNew.has(w));
            ok(pmNew.length===0,`recent PM ${d}: no same-day AM new-word repeat${pmNew.length?': '+pmNew.join(', '):''}`);
          }
        }
      }
    }
  }
}

function validateLatestAm(){
  const index = readJSON('data/daily/index.json');
  const rows = (Array.isArray(index.dates) ? index.dates : [])
    .filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) && x.am === true)
    .sort((a,b) => String(a.date).localeCompare(String(b.date)));
  if(!rows.length){ warnings.push('No completed AM lesson entries found in index'); return; }
  const date = String(rows[rows.length - 1].date);
  const amPath = `data/daily/${date}-am.json`;
  if(!fs.existsSync(rel(amPath))){ failures.push(`latest completed AM ${date}: file missing`); return; }
  const am = readJSON(amPath);

  ok((index.dates || []).filter(x => x && x.date === date).length === 1, `latest AM ${date}: index date is unique`);
  ok(am.session === 'am', `latest AM ${date}: session=am`);
  ok(am.time === '08:00', `latest AM ${date}: time=08:00`);
  ok(/^08:00/.test(String(am.title || '')), `latest AM ${date}: title starts with 08:00`);

  const vocab = Array.isArray(am.vocab) ? am.vocab : [];
  const amC = PC(date);
  ok(inRange(vocab.length, amC.am_cards[0], amC.am_cards[1]), PON(date) ? `latest AM ${date}: ${amC.am_cards.join('-')} vocab words (review phase)` : `latest AM ${date}: exactly 10 vocab words`);
  const vocabWords = vocab.map(v => norm(v && v.word)).filter(Boolean);
  ok(vocabWords.length === vocab.length && vocab.length > 0 && unique(vocabWords), `latest AM ${date}: vocab words are non-empty and unique`);

  const requiredFields = ['word','display','audio_text','cn','en','root','root_cn','formation','example','example_cn','synonym_note','is_oral_new'];
  vocab.forEach((v,i) => {
    const label = v && v.word ? v.word : `#${i+1}`;
    for(const f of requiredFields) ok(Object.prototype.hasOwnProperty.call(v || {}, f), `latest AM ${date}: ${label} has ${f}`);
    ok(Boolean(String(v && v.formation || '').trim()), `latest AM ${date}: ${label} formation non-empty`);
    if(ALITE(date)) ok(typeof (v && v.synonym_note) === 'string' && String(v.formation || '').length <= ALITE(date).card_note_max && String(v.synonym_note).length <= ALITE(date).card_note_max, `latest AM ${date}: ${label} thin card (formation / synonym_note ≤ ${ALITE(date).card_note_max} chars, synonym_note may be empty)`);
    else ok(Boolean(String(v && v.synonym_note || '').trim()), `latest AM ${date}: ${label} synonym_note non-empty`);
    if(String(v && v.root || '').trim()) ok(Boolean(String(v && v.root_cn || '').trim()), `latest AM ${date}: ${label} root_cn present`);
  });

  const reviewVocab = Array.isArray(am.review_vocab) ? am.review_vocab : [];
  ok(inRange(reviewVocab.length,4,6), `latest AM ${date}: review_vocab has about 5 words`);
  ok(reviewVocab.every(x => typeof x === 'string' && x.trim()), `latest AM ${date}: review_vocab is a string array`);
  const reviewWords = reviewVocab.map(norm).filter(Boolean);
  ok(unique(reviewWords), `latest AM ${date}: review_vocab is unique`);
  const vocabSet = new Set(vocabWords);
  ok(reviewWords.every(w => !vocabSet.has(w)), `latest AM ${date}: new vocab and review_vocab are disjoint`);

  const sentences = Array.isArray(am.sentences) ? am.sentences : [];
  ok(sentences.length === 5, `latest AM ${date}: exactly 5 sentences`);
  ok(sentences.every(x => String(x && x.text || '').trim() && String(x && x.cn || '').trim()), `latest AM ${date}: sentences have Indonesian and Chinese`);

  const reading = am.reading || {};
  const wc = wordCount(reading.text);
  const amRd = STORY(date) ? STORY(date).reading : amC.am_reading;
  ok(inRange(wc,amRd[0],amRd[1]), `latest AM ${date}: reading is ${amRd.join('-')} words (${wc})`);
  ok(Boolean(String(reading.cn || '').trim()), `latest AM ${date}: reading Chinese translation exists`);

  const quiz = Array.isArray(am.quiz) ? am.quiz : [];
  ok(quiz.length === 3, `latest AM ${date}: exactly 3 quiz questions`);
  const reviewSet = new Set(reviewWords);
  let reviewQuizCount = 0;
  quiz.forEach((q,i) => {
    const options = Array.isArray(q && q.options) ? q.options : [];
    const ai = q && q.answer_index;
    const question = String(q && q.question || '').trim();
    const explain = String(q && q.explain || '').trim();
    const valid = Boolean(question && options.length >= 2 && Number.isInteger(ai) && ai >= 0 && ai < options.length && explain);
    ok(valid, `latest AM ${date}: quiz ${i+1} canonical schema valid`);
    if(valid){
      const answer = String(options[ai] || '').trim();
      if(reviewSet.has(norm(answer)) || (AZH(date) && q.kind === 'zh2id' && reviewSet.has(norm(q.target)))) reviewQuizCount++;
      const recognition = /词义|意思|含义|形式|哪一个词|哪个词|哪种形式|正确形式|识别/.test(question);
      const leaked = Boolean(answer && question.toLowerCase().includes(answer.toLowerCase()));
      ok(!leaked || recognition, `latest AM ${date}: quiz ${i+1} does not leak the answer`);
    }
  });
  ok(reviewQuizCount >= 1, `latest AM ${date}: quiz includes at least one review item`);

  ok(amOutputCanonical(am,date), ACONF(date) ? `latest AM ${date}: retired output absent` : `latest AM ${date}: active output has task + answer + Chinese`);

  // Hard freshness/de-dup gates: yesterday's PM new words must never return as today's AM new words.
  const prevDateObj = new Date(date + 'T00:00:00Z');
  prevDateObj.setUTCDate(prevDateObj.getUTCDate() - 1);
  const prevDate = prevDateObj.toISOString().slice(0,10);
  const prevPmPath = `data/daily/${prevDate}-pm.json`;
  if(fs.existsSync(rel(prevPmPath))){
    const prevPm = readJSON(prevPmPath);
    if(prevPm && prevPm.write_status === 'lesson_complete'){
      const prevNew = new Set((Array.isArray(prevPm.new_words)?prevPm.new_words:[]).map(norm).filter(Boolean));
      const repeated = vocabWords.filter(w => prevNew.has(w));
      ok(repeated.length === 0, `latest AM ${date}: no new word repeats previous PM${repeated.length?': '+repeated.join(', '):''}`);
    }
  }
  const runtimeNow = readJSON('data/learning-runtime.json');
  const runtimeNew = new Set((runtimeNow.new_pool || []).map(x => norm(Array.isArray(x)?x[0]:x && x.word || x)).filter(Boolean));
  const stillNew = vocabWords.filter(w => runtimeNew.has(w));
  ok(stillNew.length === 0, `latest AM ${date}: taught AM words exited runtime.new_pool${stillNew.length?': '+stillNew.join(', '):''}`);

  const review = Array.isArray(am.review) ? am.review : [];
  ok(review.length === 3 && review.every(x => typeof x === 'string' && x.trim()), `latest AM ${date}: final review is exactly 3 strings`);
}

function validateLatestPm(){
  const index = readJSON('data/daily/index.json');
  const rows = (Array.isArray(index.dates) ? index.dates : [])
    .filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) && x.pm === true)
    .sort((a,b) => String(a.date).localeCompare(String(b.date)));
  if(!rows.length){ warnings.push('No completed PM lesson entries found in index'); return; }
  const date = String(rows[rows.length - 1].date);
  const pmPath = `data/daily/${date}-pm.json`;
  if(!fs.existsSync(rel(pmPath))){ failures.push(`latest completed PM ${date}: file missing`); return; }
  const pm = readJSON(pmPath);
  if(date < '2026-09-16') return;
  ok((index.dates || []).filter(x => x && x.date === date).length === 1, `latest PM ${date}: index date is unique`);

  ok(pm.session === 'pm', `latest PM ${date}: session=pm`);
  ok(pm.time === '18:00', `latest PM ${date}: time=18:00`);
  ok(pm.write_status === 'lesson_complete', `latest PM ${date}: write_status=lesson_complete`);
  ok(/^18:00/.test(String(pm.title || '')), `latest PM ${date}: title starts with 18:00`);

  const vocab = Array.isArray(pm.vocab) ? pm.vocab : [];
  const groups = {
    new: vocab.filter(v => v && v.source_group === 'new'),
    review: vocab.filter(v => v && v.source_group === 'review'),
    application: vocab.filter(v => v && v.source_group === 'application')
  };
  const pmC = PC(date);
  const pmCycle=!PON(date)&&groups.new.length<pmC.pm_new[0],pmCore=pmCycle?[10,12]:pmC.pm_core;
  ok(inRange(vocab.length,pmCore[0],pmCore[1]), `latest PM ${date}: ${pmCore.join('-')} core vocab`);
  if(PON(date)){
    ok(inRange(groups.new.length,pmC.pm_new[0],pmC.pm_new[1]), `latest PM ${date}: ${pmC.pm_new.join('-')} new words (review phase)`);
    ok(inRange(groups.review.length,pmC.pm_review[0],pmC.pm_review[1]), `latest PM ${date}: ${pmC.pm_review.join('-')} review words (review phase)`);
    ok(inRange(groups.application.length,pmC.pm_application[0],pmC.pm_application[1]), `latest PM ${date}: ${pmC.pm_application.join('-')} application words (review phase)`);
  }else{
    // Historical PM = 3-4 new; from 2026-11-04 normal PM = exactly 5; review cycle keeps 4-9 reviews.
    ok(inRange(groups.new.length,pmCycle?0:pmC.pm_new[0],pmCycle?pmC.pm_new[0]-1:pmC.pm_new[1]), `latest PM ${date}: ${pmC.pm_new.join('-')} new words (0-${pmC.pm_new[0]-1} in the review cycle)`);
    ok(inRange(groups.review.length,4,pmCycle?9:6), `latest PM ${date}: 4-6 review words (4-9 in the review cycle)`);
    ok(inRange(groups.application.length,2,3), `latest PM ${date}: 2-3 application words`);
  }

  const words = vocab.map(v => norm(v && v.word)).filter(Boolean);
  ok(unique(words), `latest PM ${date}: core vocab has no duplicates`);
  const newSet = new Set(groups.new.map(v => norm(v.word)));
  const reviewSet = new Set(groups.review.map(v => norm(v.word)));
  const appSet = new Set(groups.application.map(v => norm(v.word)));
  const overlap = [...newSet].filter(w => reviewSet.has(w) || appSet.has(w)).concat([...reviewSet].filter(w => appSet.has(w)));
  ok(overlap.length === 0, `latest PM ${date}: new/review/application groups are disjoint`);

  const declaredNew = Array.isArray(pm.new_words) ? pm.new_words.map(norm).filter(Boolean).sort() : [];
  const actualNew = [...newSet].sort();
  ok(JSON.stringify(declaredNew) === JSON.stringify(actualNew), `latest PM ${date}: new_words matches source_group=new`);

  const runtimeNow = readJSON('data/learning-runtime.json');
  const runtimeNew = new Set((runtimeNow.new_pool || []).map(x => norm(Array.isArray(x)?x[0]:x && x.word || x)).filter(Boolean));
  const stillNew = actualNew.filter(w => runtimeNew.has(w));
  ok(stillNew.length === 0, `latest PM ${date}: taught PM new words exited runtime.new_pool${stillNew.length?': '+stillNew.join(', '):''}`);

  const sameDayAmPath = `data/daily/${date}-am.json`;
  if(fs.existsSync(rel(sameDayAmPath))){
    const sameDayAm = readJSON(sameDayAmPath);
    const amNew = new Set((Array.isArray(sameDayAm.vocab)?sameDayAm.vocab:[]).map(v => norm(v && v.word)).filter(Boolean));
    const repeated = actualNew.filter(w => amNew.has(w));
    ok(repeated.length === 0, `latest PM ${date}: PM new words do not repeat same-day AM${repeated.length?': '+repeated.join(', '):''}`);
  }

  const requiredFields = ['word','display','audio_text','cn','en','root','root_cn','formation','example','example_cn','synonym_note','usage_note','source_group','is_new','is_oral_new'];
  vocab.forEach((v,i) => {
    const label = v && v.word ? v.word : `#${i+1}`;
    for(const f of requiredFields){
      ok(Object.prototype.hasOwnProperty.call(v || {}, f), `latest PM ${date}: ${label} has ${f}`);
    }
    ok(Boolean(String(v && v.formation || '').trim()), `latest PM ${date}: ${label} formation non-empty`);
    if(PLITE(date)) ok(typeof (v && v.synonym_note) === 'string' && String(v.formation || '').length <= PLITE(date).card_note_max && String(v.synonym_note).length <= PLITE(date).card_note_max, `latest PM ${date}: ${label} thin card (formation / synonym_note ≤ ${PLITE(date).card_note_max} chars, synonym_note may be empty)`);
    else ok(Boolean(String(v && v.synonym_note || '').trim()), `latest PM ${date}: ${label} synonym_note non-empty`);
    if(String(v && v.root || '').trim()) ok(Boolean(String(v && v.root_cn || '').trim()), `latest PM ${date}: ${label} root_cn present`);
  });

  const reading = pm.reading || {};
  const wc = wordCount(reading.text);
  const pmRd = PLITE(date) ? PLITE(date).intro : [80,120];
  ok(inRange(wc,pmRd[0],pmRd[1]) && (!PLITE(date) || reading.intro === true), PLITE(date) ? `latest PM ${date}: background before the dialogue is ${pmRd.join('-')} words with intro=true (${wc})` : `latest PM ${date}: reading is 80-120 words (${wc})`);
  ok(Boolean(String(reading.cn || '').trim()), `latest PM ${date}: reading Chinese translation exists`);

  const lines = pm.dialogue && Array.isArray(pm.dialogue.lines) ? pm.dialogue.lines : [];
  ok(lines.length >= pmC.pm_dialogue[0] && lines.length <= pmC.pm_dialogue[1], `latest PM ${date}: dialogue exists`);
  ok(lines.length > 0 && lines.every(x => String(x && x.id || '').trim() && String(x && x.cn || '').trim()), `latest PM ${date}: dialogue lines have Indonesian and Chinese`);

  const rewrite = Array.isArray(pm.rewrite) ? pm.rewrite : [];
  ok(PSLIM(date) ? inRange(rewrite.length,1,2) : inRange(rewrite.length,3,4), PSLIM(date) ? `latest PM ${date}: slim rewrite has 1-2 tasks` : `latest PM ${date}: rewrite/application has 3-4 tasks`);
  ok(rewrite.length > 0 && rewrite.every(x => String(x && x.task || '').trim() && String(x && x.reference_answer || '').trim() && String(x && x.reference_cn || '').trim()), `latest PM ${date}: rewrite tasks have answer + Chinese`);

  const test = pm.daily_test || {};
  const items = Array.isArray(test.questions) ? test.questions : [];
  const choices = items.filter(x => x && x.type === 'choice');
  const fills = items.filter(x => x && x.type === 'fill');
  const orders = items.filter(x => x && x.type === 'order');
  const lts = PTS(date);
  ok(items.length === lts.choice + lts.fill + lts.order && choices.length === lts.choice && fills.length === lts.fill && orders.length === lts.order, `latest PM ${date}: daily_test is ${lts.choice} choice + ${lts.fill} fill + ${lts.order} order`);

  choices.forEach((x,i) => {
    const opts = Array.isArray(x.options) ? x.options : [];
    const ai = x.answer_index;
    ok(String(x.prompt || '').trim().length > 0 && opts.length >= 2 && Number.isInteger(ai) && ai >= 0 && ai < opts.length && String(x.explain || '').trim().length > 0, `latest PM ${date}: choice ${i+1} canonical schema valid`);
    if(x.answer != null && Number.isInteger(ai) && ai >= 0 && ai < opts.length){
      ok(norm(opts[ai]) === norm(x.answer), `latest PM ${date}: choice ${i+1} answer_index matches answer`);
    }
  });

  fills.forEach((x,i) => {
    const prompt = String(x.prompt || '');
    ok(/^填空\s*[：:]/.test(prompt) && /[（(][^（）()]+[）)]/.test(prompt) && String(x.answer || '').trim() && String(x.explain || '').trim(), `latest PM ${date}: fill ${i+1} has inline Chinese hint + answer`);
  });

  if(orders.length){
    const x = orders[0];
    const tokens = Array.isArray(x.tokens) ? x.tokens : [];
    ok(/按照中文|根据中文/.test(String(x.prompt || '')) && inRange(tokens.length,5,8) && String(x.answer || '').trim() && String(x.answer_cn || '').trim() && String(x.explain || '').trim(), `latest PM ${date}: order has Chinese prompt + 5-8 tokens + answers`);
  }

  const selfCheck = Array.isArray(test.self_check) ? test.self_check : [];
  if (PSLIM(date)) ok(test.self_check === undefined, `latest PM ${date}: slim PM has no self_check`);
  else ok(selfCheck.length > 0 && selfCheck.every(x => typeof x === 'string' && x.trim()), `latest PM ${date}: self_check is non-empty string array`);
  const review = pm.review;
  if(PLITE(date)) ok(review === undefined, `latest PM ${date}: lighter PM has no retell / review`);
  else ok(review && !Array.isArray(review) && String(review.title || '').trim() && Array.isArray(review.steps) && review.steps.length > 0 && review.steps.every(x => typeof x === 'string' && x.trim()), `latest PM ${date}: final review uses {title, steps[]}`);

  const amPath = `data/daily/${date}-am.json`;
  if(fs.existsSync(rel(amPath))){
    const am = readJSON(amPath);
    // Review-cycle AM cards (cycle_vocab) are old words reviewed at 08:00, as in the validator (2026-10-25 fix).
    const amCycle = new Set((Array.isArray(am.cycle_vocab) ? am.cycle_vocab : []).map(norm).filter(Boolean));
    const amNewWords = new Set((Array.isArray(am.vocab) ? am.vocab : [])
      .map(v => norm(typeof v === 'string' ? v : v && v.word)).filter(w => w && !amCycle.has(w)));
    const amReviewWords = new Set([...(Array.isArray(am.review_vocab) ? am.review_vocab : [])
      .map(v => norm(typeof v === 'string' ? v : v && v.word)).filter(Boolean), ...amCycle]);
    const amWords = new Set([...amNewWords,...amReviewWords]);
    groups.application.forEach(v => {
      const w=norm(v.word),label=String(v.formation || '') + ' ' + String(v.usage_note || '');
      const newly=/今天\s*08:00\s*新学/.test(label);
      const oldReview=/今天\s*08:00\s*复习过的老词/.test(label);
      // Historical PM JSON used this generic marker; preserve its immutability.
      const legacy=/今天\s*08:00\s*已教/.test(label);
      if(amNewWords.has(w)) ok(newly||legacy, `latest PM ${date}: AM new application ${v.word} has correct source marker`);
      if(amReviewWords.has(w)&&!amNewWords.has(w)) ok(oldReview||legacy, `latest PM ${date}: AM old review application ${v.word} has correct source marker`);
      if(newly) ok(amNewWords.has(w),`latest PM ${date}: AM new marker ${v.word} is true`);
      if(oldReview) ok(amReviewWords.has(w)&&!amNewWords.has(w),`latest PM ${date}: AM old review marker ${v.word} is true`);
      if(legacy) ok(amWords.has(w),`latest PM ${date}: historical generic AM marker ${v.word} is true`);
    });
  }
}

try {
  const rules = readJSON('data/learning-pool-rules.json');
  const runtime = readJSON('data/learning-runtime.json');

  ok(rules.version === 4, 'rules.version = 4');
  if(process.env.GUARD_BASELINE_TREE!=='1')ok(!('master_total' in rules), 'no fixed vocabulary source size gate');
  ok(rules.new_pool_formula === 'M ∩ A − D', 'new pool formula unchanged');
  ok(rules.review_pool_formula === 'A ∩ D', 'review pool formula unchanged');
  ok(rules.semantics && /不等于已掌握/.test(rules.semantics.daily_vocab || ''), 'daily-vocab still means taught, not mastered');

  const legacy=rules.current_lesson_contract?readJSON(rules.current_lesson_contract.legacy_contract_file):rules;
  const am = legacy.am_contract || {};
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const state=readJSON('data/learning-state-rules.json'),phase=readJSON('data/review-phase.json');
    ok(JSON.stringify(state.status_priority)===JSON.stringify(['excluded','mastered','active'])&&rules.status_rules_file==='data/learning-state-rules.json','canonical three-state priority');
    ok(!rules.master_handoff&&runtime.active_master_pool==='unified_personal'&&!runtime.handoff&&runtime.stats.unfamiliar_new_pool_total_full===runtime.unfamiliar_new_pool.length,'unified pool with exact unfamiliar count and no stage gate');
    ok(rules.current_lesson_contract.rule_file==='data/review-phase.json'&&phase.counts.am_cards.join(',')==='5,7'&&phase.counts.am_target===6&&phase.pm_lite.counts.pm_core.join(',')==='4,6'&&phase.pm_lite.counts.pm_application.join(',')==='0,0'&&phase.counts.pm_new.join(',')==='0,3'&&phase.pm_lite.test.choice===2&&phase.pm_lite.test.fill===1&&phase.pm_lite.test.order===1&&phase.weekly_test_size.choice===4&&phase.weekly_test_size.fill===3&&phase.weekly_test_size.order===2,'current dated review-phase cards, new words, application and quiz sizes unchanged');
    ok(phase.am_confusable.from==='2026-12-28'&&phase.pm_interact.from==='2026-12-28','current lesson interaction dates unchanged');
  }
  ok(/10/.test(String(am.new_words || '')), 'AM keeps exactly 10 new words');
  ok(/80-120/.test(String(am.reading_words || '')), 'AM reading stays 80-120 words');
  ok(Number(am.sentences) === 5, 'AM keeps 5 sentences');
  ok(/3题/.test(String(am.quiz || '')), 'AM keeps 3 quiz questions');
  ok(Boolean(am.active_output), 'AM active output contract exists');
  ok(Boolean(am.final_review), 'AM final review contract exists');
  ok(/review_vocab/.test(String(am.review_vocab_schema || '')) && /review_pool/.test(String(am.review_vocab_schema || '')), 'AM review_vocab schema is protected');
  ok(/vocab/.test(String(am.root_schema || '')) && /review_vocab/.test(String(am.root_schema || '')) && /quiz/.test(String(am.root_schema || '')), 'AM root schema is protected');
  ok(/前一天PM/.test(String(am.cross_day_dedup || '')) && /runtime\.new_pool/.test(String(am.cross_day_dedup || '')), 'AM cross-day freshness/de-dup contract is protected');

  const pm = legacy.pm_contract || {};
  ok(pm.scheduled_time === '18:00', 'PM scheduled_time = 18:00');
  // The release preflight also runs this newer guard on a pinned old main tree:
  // its old PM contract must not be required to contain future 2026-11-04 quotas.
  const newPmRuleOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
  newPmRuleOk(/11-14/.test(String(pm.core_total || '')), 'PM normal lessons: 11-14 core words');
  newPmRuleOk(/固定5个/.test(String(pm.new_words || '')), 'PM new lessons: exactly 5 new words from 2026-11-04');
  ok(/4-6/.test(String(pm.review_words || '')), 'PM keeps 4-6 review words');
  ok(/focus_pool/.test(String(pm.focus_words || '')) && /2-3/.test(String(pm.focus_words || '')), 'PM focus pool contract exists');
  ok(/2-3/.test(String(pm.application_words || '')), 'PM keeps 2-3 application words');
  ok(Boolean(pm.cooling), 'PM cooling contract exists');
  ok(Boolean(pm.automation_value), 'PM automation-value tie-break rule exists');
  ok(/80-120/.test(String(pm.reading_words || '')), 'PM reading stays 80-120 words');
  ok(Boolean(pm.dialogue), 'PM dialogue contract exists');
  ok(/3-4/.test(String(pm.rewrite || '')) && /根字段.*rewrite|rewrite:\[/.test(String(pm.rewrite || '')), 'PM rewrite root schema stays canonical');
  ok(/3 choice/.test(String(pm.daily_test || '')) && /2 fill/.test(String(pm.daily_test || '')) && /1 order/.test(String(pm.daily_test || '')), 'PM daily_test remains 3 choice + 2 fill + 1 order');
  ok(Boolean(pm.final_review), 'PM final review contract exists');
  ok(/今天08:00已教/.test(String(pm.same_day_am_mark || '')) && /review_vocab/.test(String(pm.same_day_am_mark || '')), 'same-day AM vocab/review marker is protected');
  ok(/(?:括号中文提示|目标词中文提示)/.test(String(pm.fill_style || '')), 'fill question Chinese hint style is protected');
  ok(/tokens/.test(String(pm.order_style || '')) && /answer_cn/.test(String(pm.order_style || '')), 'order question tokens/answer_cn are protected');
  ok(/answer_index/.test(String(pm.choice_schema || '')), 'choice answer_index schema is protected');
  ok(/self_check/.test(String(pm.self_check_schema || '')) && /非空/.test(String(pm.self_check_schema || '')), 'self_check schema is protected');
  ok(/steps/.test(String(pm.final_review_schema || '')) && /items/.test(String(pm.final_review_schema || '')), 'final review steps schema is protected');

  const requiredVocabFields = ['word','display','audio_text','cn','en','root','root_cn','formation','example','example_cn','synonym_note','usage_note','source_group','is_new','is_oral_new'];
  const vocabFields = Array.isArray(pm.vocab_fields) ? pm.vocab_fields : [];
  for(const f of requiredVocabFields){
    ok(vocabFields.includes(f), `PM vocab field protected: ${f}`);
  }

  ok(runtime.version === 4, 'runtime.version = 4');
  ok(runtime.rules_version === 4, 'runtime.rules_version = 4');
  const seedCtx={window:{}};
  const seedVm=require('vm');seedVm.createContext(seedCtx);
  for(const p of ['data/master-vocab-data.js','data/master-vocab-data-2.js','data/master-vocab-data-3.js'])seedVm.runInContext(read(p),seedCtx);
  const seedSize=new Set((seedCtx.window.MASTER_VOCAB_DB||[]).map(r=>norm(Array.isArray(r)?r[0]:r.word)).filter(Boolean)).size;
  ok(seedSize>0&&runtime.stats?.master_unique===seedSize&&runtime.stats.primary_master_unique===seedSize,'runtime provenance counts match current deduplicated input');
  const dailyIndexForWatermark=readJSON('data/daily/index.json');
  const expectedWatermark=latestCompletedStamp(dailyIndexForWatermark);
  ok(Boolean(runtime.lesson_watermark), 'runtime lesson_watermark exists');
  ok(runtime.lesson_watermark===expectedWatermark, 'runtime lesson_watermark matches latest completed lesson ('+expectedWatermark+')');
  ok(Array.isArray(runtime.new_pool), 'runtime.new_pool exists');
  ok(Array.isArray(runtime.review_pool), 'runtime.review_pool exists');
  ok(Array.isArray(runtime.focus_pool), 'runtime.focus_pool exists');
  ok(Array.isArray(runtime.oral_new_pool), 'runtime.oral_new_pool exists');
  const reviewSet = new Set((runtime.review_pool || []).map(x => norm(Array.isArray(x) ? x[0] : x && x.word)).filter(Boolean));
  const focusWords = (runtime.focus_pool || []).map(x => norm(Array.isArray(x) ? x[0] : x && x.word)).filter(Boolean);
  const newSet = new Set((runtime.new_pool || []).map(x => norm(Array.isArray(x) ? x[0] : typeof x==="string"?x:x && x.word)).filter(Boolean));
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(reviewSet.size===runtime.stats.review_pool_total_full&&runtime.review_pool.length===reviewSet.size,'complete review eligibility has no fixed candidate cap');
    ok(newSet.size===runtime.stats.new_pool_total_full,'complete new eligibility has no fixed candidate cap');
    ok(runtime.personal_bank?.total===runtime.personal_bank?.active+runtime.personal_bank?.mastered+runtime.personal_bank?.excluded,'unified bank states partition admitted identities');
  }
  ok(focusWords.length <= 30, 'runtime.focus_pool stays small (<=30 exposed)');
  ok(focusWords.every(w => reviewSet.has(w)), 'runtime.focus_pool is a subset of review_pool');
  ok(focusWords.every(w => !newSet.has(w)), 'runtime.focus_pool never overlaps new_pool');
  ok(Number(runtime.stats.primary_taught_unique)>=0,'runtime primary_taught_unique exists');
  ok(Number(runtime.stats.primary_unlearned_total)>=0,'runtime primary_unlearned_total exists');
  ok(Number(runtime.stats.primary_taught_unique)+Number(runtime.stats.primary_unlearned_total)===Number(runtime.stats.primary_master_unique),'primary taught + unlearned partitions the original source');

  const workflowDir = rel('.github/workflows');
  const workflows = fs.readdirSync(workflowDir).filter(x => /\.ya?ml$/i.test(x)).sort();
  const expectedWorkflows = ['build-learning-runtime.yml','sync-daily-vocab.yml'].sort();
  ok(JSON.stringify(workflows) === JSON.stringify(expectedWorkflows), `workflow set is exactly: ${expectedWorkflows.join(', ')}`);

  const sync = read('.github/workflows/sync-daily-vocab.yml');
  const build = read('.github/workflows/build-learning-runtime.yml');
  ok(/fs\.writeFileSync\(dbPath/.test(sync), 'sync-daily-vocab is the daily-vocab writer');
  ok(/git add data\/daily-vocab-data\.js data\/learning-runtime\.json/.test(sync), 'daily-vocab and runtime are committed together');
  ok(/build-learning-runtime\.js/.test(sync), 'sync workflow rebuilds runtime in the same chain');
  ok(sync.includes("'data/daily/*-am.json'") && sync.includes("'data/daily/*-pm.json'"), 'sync workflow re-runs after completed lesson-file repairs');
  ok(!/fs\.writeFileSync\([^\n]*daily-vocab-data\.js/.test(build), 'build-learning-runtime workflow does not directly write daily-vocab');
  ok(/actions\/checkout@v7/.test(sync)&&/actions\/setup-node@v7/.test(sync)&&/node-version:\s*['\"]24['\"]/.test(sync), 'sync workflow uses Node 24 actions/runtime');
  ok(/actions\/checkout@v7/.test(build)&&/actions\/setup-node@v7/.test(build)&&/node-version:\s*['\"]24['\"]/.test(build), 'build workflow uses Node 24 actions/runtime');
  ok(!/git pull --rebase/.test(build), 'build workflow never rebases generated output');
  ok(/for attempt in 1 2; do/.test(build) && /git reset --hard origin\/main/.test(build) && /git push origin HEAD:main/.test(build), 'build workflow retries by recomputing from current main');
  const syncGroup=sync.split('\n').find(line=>/^\s*group:/.test(line))||'';
  ok(/group:\s*learning-data-write/.test(build) && syncGroup.includes('learning-data-write') && syncGroup.includes('lesson-pr-') && /cancel-in-progress:\s*false/.test(build) && /cancel-in-progress:\s*false/.test(sync), 'build and main sync share a non-cancelling write lock; read-only PR checks have a separate group');
  const scheduleCrons=sync.split('\n').map(x=>x.trim()).filter(x=>x.startsWith('- cron: '));
  ok(scheduleCrons.length===2 && scheduleCrons[0]==="- cron: '30 1 * * *'" &&
    scheduleCrons[1]==="- cron: '5 11 * * *'",
    'sync workflow has only the existing two daily checks, now at 08:30/18:05 Jakarta');
  // The backup generator was permanently removed on 2026-11-16.
  // Pre-change baseline trees may still have the old workflow, so check the proposed tree only.
  const removedOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
  const stepBody=(name)=>{const a=sync.indexOf('      - name: '+name);if(a<0)return '';
    const b=sync.indexOf('\n      - name: ',a+10),c=sync.indexOf('\n  extensive_reading_release:',a+10);
    return sync.slice(a,[b,c].filter(x=>x>0).sort((x,y)=>x-y)[0]||sync.length)};
  const lessonRelease=stepBody('Generate index, validate and squash-merge the lesson release');
  // Pinned pre-change main checks data; the proposed tree must pass these new workflow assertions.
  const releaseWorkflowOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
  releaseWorkflowOk(lessonRelease.includes('for release_attempt in 0 1 2; do') &&
    lessonRelease.includes('git diff --name-only "$release_base" "$latest_main"') &&
    lessonRelease.includes("grep -q '^data/daily/'"),
    'lesson release handles main movement inside the same job with at most two retries');
  releaseWorkflowOk(lessonRelease.includes('regenerate_index=false') &&
    lessonRelease.includes('--main-head "$latest_main"') &&
    lessonRelease.includes('check-release-pr.js" "$latest_main" "$final_sha" "$PR_HEAD_REF"'),
    'main-only changes rerun authoritative planner and validator against the latest main');
  releaseWorkflowOk(lessonRelease.includes('git merge --no-commit --no-ff "$latest_main"') &&
    lessonRelease.includes('[ "$conflicts" != "data/daily/index.json" ]') &&
    lessonRelease.includes('git push origin "HEAD:$PR_HEAD_REF"'),
    'daily changes regenerate index on the original branch and reject lesson conflicts');
  releaseWorkflowOk(!lessonRelease.includes('the synchronize run will recompute the index') &&
    !/git (?:pull --rebase|rebase|reset --hard)|git push[^\n]*(?:--force|-f\b)|\[skip ci\]/.test(lessonRelease),
    'lesson recovery never relies on bot synchronize approval, rebase, force push or skip ci');
  releaseWorkflowOk(lessonRelease.includes('if [ "$main_moved" = "true" ]; then continue; fi') &&
    lessonRelease.includes('Lesson release retry limit') && lessonRelease.includes('dispatch_sync "$merge_sha"'),
    'late main movement shares the same bounded recovery and successful merge dispatches existing Sync');
  // 2026-10-14: cosmetic cleanup of the zero-job bot run created by the index push. It must stay narrow
  // (bot actor + 0 jobs + this release branch), run only after success, and never fail the release.
  const noiseCleanup=stepBody('Remove the zero-job bot run left by the index push');
  releaseWorkflowOk(noiseCleanup.includes("if: ${{ success() }}") && noiseCleanup.includes('continue-on-error: true') &&
    noiseCleanup.includes('.triggering_actor.login == \\"github-actions[bot]\\"') && noiseCleanup.includes('[ "$jobs" = 0 ] || continue') &&
    noiseCleanup.includes('select(.id != $GITHUB_RUN_ID') && noiseCleanup.includes('^lesson-release-') && !/--method DELETE[^\n]*\/git\//.test(noiseCleanup),
    'bot-noise cleanup only deletes zero-job github-actions[bot] runs on the release branch, after success, without failing the release');
  const failedPrStep=stepBody('Recover immediately after an eligible lesson release fails');
  const originalStep=stepBody('Recover saved original lesson and commit the two-file transaction');
  const recoverSource=read('.github/scripts/recover-missing-lesson.js');
  removedOk(!/^  create:\s*$/m.test(sync)&&!sync.includes('watch_release_scaffold:')&&
    !sync.includes('LESSON_V4_FALLBACK')&&!sync.includes('prototype/lesson-engine'),
    'backup generator removed: no create watcher, V4 override or prototype engine in workflow');
  removedOk(failedPrStep.includes('LESSON_RECOVERY_ORIGINAL_ONLY')&&
    !failedPrStep.includes('inputs[recover_date]=$date')&&
    !failedPrStep.includes('inputs[recover_session]=$session'),
    'failed release keeps the original and never dispatches a replacement');
  removedOk(originalStep.includes('ORIGINAL_STAGED_FOUND')&&
    originalStep.includes('ORIGINAL_RECOVERY_NOT_AVAILABLE')&&
    originalStep.includes("no_original|original_invalid")&&
    originalStep.includes("node .github/scripts/recover-missing-lesson.js")&&
    !originalStep.includes('LESSON_V4_FALLBACK'),
    'scheduled recovery only resumes an existing draft; missing/invalid originals fail closed');
  removedOk(recoverSource.includes("status:'no_original'")&&
    recoverSource.includes("status:'original_invalid'")&&
    recoverSource.includes("source:'original_staged'")&&
    !/generate-prototype|engine\.generate|v4FallbackEnabled|LESSON_V4_FALLBACK/.test(recoverSource),
    'original recovery script has no generator, fallback switch or replacement candidate');
  removedOk(!sync.includes('Rehearse actual V2 lesson')&&
    !sync.includes('compare-quality.js')&&
    !sync.includes('LESSON_V4_FALLBACK=1'),
    'V4 test rehearsals and switches have been removed from CI');
  ok(/scheduled_health_check/.test(sync) &&
    /Scheduled check: lesson, index, runtime, context, vocabulary and regression guard healthy; no rebuild or commit/.test(sync) &&
    sync.includes('node .github/scripts/build-lesson-context.js --check > /dev/null; then') &&
    sync.indexOf("scheduled_health_check") < sync.indexOf("node <<'NODE'"),
    'scheduled recovery exits read-only only when canonical runtime and context are both fresh');
  ok(sync.includes('node .github/scripts/build-lesson-context.js --output data/lesson-context.json') &&
    build.includes('node .github/scripts/build-lesson-context.js --output data/lesson-context.json') &&
    sync.includes('data/learning-runtime.json data/lesson-context.json') &&
    build.includes('data/learning-runtime.json data/lesson-context.json') &&
    sync.includes('node .github/scripts/build-lesson-context.js --check') &&
    build.includes('node .github/scripts/build-lesson-context.js --check'),
    'existing Sync and Build atomically generate and verify the lightweight lesson context');
  ok(/remote_readback/.test(sync) && /Sync push and remote read-back validation succeeded/.test(sync), 'sync validates the published commit after push');
  ok(sync.includes("\n          HEALTH\n") && !sync.includes("\n            HEALTH\n"), 'scheduled health-check heredoc delimiter stays flush after YAML block dedent');
  ok(/record_incident_on_exit/.test(sync) && /record_incident_on_exit/.test(build), 'both writers capture incident phase on failure');
  ok(/actions\/upload-artifact@v4/.test(sync) && /actions\/upload-artifact@v4/.test(build), 'both writers preserve failure evidence artifacts');
  ok(/issues:\s*write/.test(sync) && /issues:\s*write/.test(build) && /gh issue create/.test(sync) && /gh issue create/.test(build), 'both writers maintain deduplicated durable incident issues');
  const runtimeBuilderSource=read('.github/scripts/build-learning-runtime.js');
  const profileBuilderSource=read('.github/scripts/build-vocab-profile.js');
  ok(runtimeBuilderSource.includes('JSON.stringify(withoutGenerationTime(previousRuntime))===JSON.stringify(withoutGenerationTime(runtime))'), 'runtime builder preserves generated_at on no-op recovery');
  ok(profileBuilderSource.includes('isDeepStrictEqual(withoutGenerationTime(previousProfile),withoutGenerationTime(out))'), 'profile builder preserves generated_at on no-op recovery');

  const css = read('data/daily-width-fix.css');
  // Baseline simulation replays this guard on the previous main tree. The books module
  // may not exist there yet, so check the original five-card contract in that worktree.
  const hasBooksShelf = fs.existsSync(rel('books/index.html'));

  ok(css.includes('#home .modules{display:grid!important;grid-template-columns:repeat('+(hasBooksShelf?'6':'5')+',minmax(0,1fr))'), 'first-paint desktop remaining-tool layout keeps '+(hasBooksShelf?'6':'5')+' equal columns');
  ok(css.includes('@media (max-width:1050px)') && css.includes('repeat(3,minmax(0,1fr))'), 'first-paint medium layout keeps 3 columns');
  ok(css.includes('@media (max-width:700px)') && css.includes('repeat(2,minmax(0,1fr))'), 'first-paint mobile layout keeps 2 columns');
  ok(css.includes('@media (max-width:430px)') && css.includes('grid-template-columns:1fr'), 'first-paint narrow layout keeps 1 column');
  ok(css.includes('[data-home-module="reading"]{order:1') && css.includes('[data-home-module="vocab"]{order:2') && css.includes('[data-home-module="roots"]{order:3') && css.includes('[data-home-module="weak"]{order:4') && css.includes('[data-home-module="difficulty"]{order:5') && (!hasBooksShelf || css.includes('[data-home-module="books"]{order:6')), 'visible CSS card order matches the single module renderer');

  const homeKeys=(layout0=>{const m=layout0.match(/const HOME_MODULES=\[([\s\S]*?)\n  \];/);return m?[...m[1].matchAll(/\{key:'(\w+)'/g)].map(x=>x[1]).join(','):'';});
  const layout = read('data/home-modules-layout.js');
  // 2026-10-14: the JS-injected compact grid once said 4 columns while first paint said 5, so after load the fifth card wrapped to its own row.
  ok(!/homeModulesCompact|homeMod(?:Vocab|Reading|Quick|Weak|Automation|Difficulty)/.test(layout), '2026-10-14: home-modules-layout.js must not restyle/reorder the tool cards after load (daily-width-fix.css is the single source of the card grid, colours, sizes and order)');
  ok(css.includes('min-height:139px!important') && css.includes('#home .modules>.module:hover{transform:translateY(-2px)'), 'first-paint card CSS owns final card height and hover effect');
  const indexHtml = read('index.html');
  const staticHome=indexHtml.match(/<div class="modules" id="homeModules">([\s\S]*?)<\/div>\s*<\/section>/);
  const cardKeys=staticHome?[...staticHome[1].matchAll(/data-home-module="(\w+)"/g)].map(x=>x[1]).join(','):'';
  ok((process.env.GUARD_BASELINE_TREE==='1'?cardKeys||homeKeys(layout):cardKeys)===(hasBooksShelf?'reading,vocab,roots,weak,difficulty,books':'reading,vocab,roots,weak,difficulty'), 'homepage card order matches protected order');
  if(hasBooksShelf){
    ok((indexHtml.includes('data-home-module="books"')&&indexHtml.includes('books/index.html'))||(process.env.GUARD_BASELINE_TREE==='1'&&layout.includes("key:'books'")&&layout.includes("books/index.html")), 'bilingual bookshelf homepage shortcut exists');
    const bookPage = read('books/index.html');
    ok(bookPage.includes('id="bookGrid"') && bookPage.includes('id="readerPage"'), 'bookshelf and reader entrypoints exist');
    const encryptedBook = 'books/private/seporsi-claude-v1.enc.json';
    if(fs.existsSync(rel(encryptedBook))){
      const pack = readJSON(encryptedBook);
      ok(bookPage.includes('id="unlockPanel"') && bookPage.includes('indo-bilingual-book-v1') && bookPage.includes('seporsi-claude-v1.enc.json'), 'private 12-chapter reader supports local unlock');
      if(process.env.GUARD_BASELINE_TREE!=='1'){
        ok(bookPage.includes('const READING_AIDS=') && bookPage.includes('const READING_HINTS=') && bookPage.includes('id="aidCounter"') && bookPage.includes("section.id='para-'+p.ref") && !bookPage.includes('当前章节暂无已校对词表'), 'all 12 chapters provide contextual reading aids and paragraph jump links');
      }
      ok(pack.version===1 && pack.alg==='AES-GCM' && pack.kdf==='PBKDF2-SHA256' && pack.compression==='gzip' && typeof pack.ciphertext==='string' && pack.ciphertext.length>100000 && !JSON.stringify(pack).includes('印尼语：') && !JSON.stringify(pack).includes('中文：'), 'private book content is encrypted; no plain novel text in public GitHub');
      if(process.env.GUARD_BASELINE_TREE!=='1'){
        const lookupPath='books/selection-translate.js';
        ok(fs.existsSync(rel(lookupPath)), 'bookshelf standalone selection translation module exists');
        if(fs.existsSync(rel(lookupPath))){
          const lookupJs=read(lookupPath);
          let parses=true;
          try{new (require('vm').Script)(lookupJs);}catch(e){parses=false;}
          ok(parses,'selection translation script parses as JavaScript');
          ok(bookPage.includes('selection-translate.js?v=') && bookPage.includes('window.__bookReadingAids=READING_AIDS;'), 'book reader loads selection tool and supplies chapter-specific glossary');
          ok(lookupJs.includes('#readerPage #paragraphs .idText') && lookupJs.includes("addEventListener('selectionchange'") && lookupJs.includes("addEventListener('touchend'"), 'selection translator works only in Indonesian paragraphs and supports mouse/touch');
          ok(lookupJs.includes('translate.googleapis.com/translate_a/single?client=gtx&sl=id&tl=zh-CN') && lookupJs.includes('void onlineTranslation(info.text,localSeq,box);'), 'selection translator auto-translates Indonesian selections only after dictionary miss');
          ok(!lookupJs.includes('api.mymemory.translated.net') && !lookupJs.includes("发送给 MyMemory") && !lookupJs.includes('MyMemory 在线机器翻译'), 'selection translator does not use erroneous MyMemory translations');
          const glossaryLine=lookupJs.split('\n').find(x=>x.trim().startsWith('const COMMON_ID_ZH='));
          let fixed=null;
          try{fixed=glossaryLine&&JSON.parse(glossaryLine.trim().slice('const COMMON_ID_ZH='.length,-1));}catch(e){}
          ok(!!fixed && Array.isArray(fixed.seperti) && fixed.seperti[0].includes('像') && fixed.seperti[0].includes('如同') && fixed.sepertinya[0].includes('似乎') && fixed.nggak[0].includes('不'), 'common-word glossary fixes seperti and other Indonesian function words');
          ok(bookPage.includes('selection-translate.js?v=20261229-top1000'), 'bookshelf cache-buster delivers compact popup');
          ok(lookupJs.includes('void onlineTranslation(info.text,localSeq,box);') && lookupJs.includes('const exact=glossaryHit(info.text);'), 'book lookup checks local dictionaries first, then auto-translates only active selection on miss');
          ok(!!fixed && fixed.sesuatu && fixed.sesuatu[0].includes('某件事') && fixed.sesuatu[0].includes('某个东西'), 'sesuatu has a contextual Chinese local definition');
          ok(lookupJs.includes('翻译失败，请重试') && lookupJs.includes("querySelector('.bsel-retry').addEventListener('click'") && lookupJs.includes('retry.hidden=!!local'), 'minimal popup only shows retry after machine translation failure');
          ok(lookupJs.includes('class="bsel-selected"') && lookupJs.includes('class="bsel-meaning"') && lookupJs.includes('bsel-speak') && lookupJs.includes('bsel-copy') && !lookupJs.includes('bsel-note') && !lookupJs.includes('bsel-device') && !lookupJs.includes('bsel-online'), 'minimal popup removes long labels, instructions, and unnecessary translation buttons');
          ok(!!fixed && Array.isArray(fixed.sepotong) && fixed.sepotong[0].includes('一块') && fixed.sepotong[0].includes('一片'), 'sepotong offers useful piece/slice senses');
          ok(!lookupJs.includes('seporsi-claude-v1.enc.json') && !lookupJs.includes('localStorage.setItem(passKey'), 'selection translator cannot access book ciphertext or unlock secret');
          ok(bookPage.includes('indo-books-seporsi-last-read-v1') && bookPage.includes('indo-books-seporsi-bookmark-v1'), 'book remembers last-read position and manual bookmark using isolated browser storage');
          ok(bookPage.includes('id="resumeReading"') && bookPage.includes('id="jumpBookmark"') && bookPage.includes("function schedulePendingJump()") && bookPage.includes("function markManualBookmark("), 'book offers jump back to last paragraph and manual bookmark');
          ok(bookPage.includes("function trackReadingScroll()") && bookPage.includes("function initReadingPositionTracking()") && bookPage.includes("readingScrollArmed=false"), 'book only saves reading position after deliberate scrolling, not first paint or route reset');
          ok(bookPage.includes("className='tiny bookmarkAction'") && bookPage.includes("section.scrollIntoView({behavior:'auto',block:'start'})"), 'book can mark an exact paragraph and return directly to it');
          ok(!bookPage.includes('MutationObserver') && bookPage.includes('selection-translate.js?v=20261229-top1000'), 'book bookmark implementation preserves existing reader and selection script');
          try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-book-storage.js')],{stdio:'pipe'});ok(true,'book edits and reading position are acknowledged only after storage, transient unlock errors retain keys, locking cancels pending unlock');}
          catch(e){ok(false,'book storage tests: '+String(e.stderr||e.message).slice(-2000));}

        }
      }
    } else {
      ok(bookPage.includes('indo-bilingual-chapter-v1'), 'legacy bookshelf has a local-file bilingual reader');
    }
  }
  // 2026-10-14: the 7 difficulty lessons (~145KB incl. their CSS) load only when the learner opens 难点解释.
  const diffLessons = read('data/difficulty-lessons.js');
  ok(!layout.includes('class="difficultyLesson"') && !layout.includes('difficulty01') && layout.length < 30000, 'home-modules-layout.js must not carry the difficulty lesson content (keeps every homepage load small)');
  ok(layout.includes("data/difficulty-lessons.js?v=") && /window\.showDifficultyList\s*=\s*showDifficultyList/.test(layout), 'homepage script lazy-loads the difficulty lessons from a stub');
  ok(/<section id="difficulty" class="page">/.test(read('index.html')), 'index keeps the difficulty page placeholder (hash/history navigation needs it at load)');
  ok(['difficulty01','difficulty02','difficulty03','difficulty04','difficulty05','difficulty06','difficulty07'].every(id => diffLessons.includes('id="'+id+'"')) && diffLessons.includes('window.__difficultyLessons=') && diffLessons.includes('window.answerDpQuiz=') && diffLessons.includes('window.openDifficulty07='), 'difficulty-lessons.js defines all 7 lessons and their handlers');
  ok((indexHtml.includes('data-home-module="roots"')&&indexHtml.includes('root-families/index.html'))||(process.env.GUARD_BASELINE_TREE==='1'&&layout.includes("key:'roots'")&&layout.includes("root-families/index.html")), 'root family homepage shortcut exists');
  ok(layout.includes('window.renderHomeModules=renderHomeModules')&&(process.env.GUARD_BASELINE_TREE==='1'||!layout.includes('box.replaceChildren()')),'homepage updater preserves static cards');
  ok(!!staticHome||(process.env.GUARD_BASELINE_TREE==='1'&&indexHtml.includes('<div class="modules" id="homeModules"></div>')),'homepage tools exist at first paint');
  const rootData=readJSON('root-families/roots.json');
  const rootPage=read('root-families/index.html');
  ok(rootData.version===1 && Array.isArray(rootData.families) && rootData.families.length>=100, 'root family library has 100+ expandable records');
  const rootIds=new Set(),rootTerms=new Set();
  for(const f of rootData.families||[]){
    ok(typeof f.id==='string' && !!f.id && !rootIds.has(f.id), 'root id is present and unique: '+String(f.id));rootIds.add(f.id);
    ok(Array.isArray(f.forms) && f.forms.length>0 && Array.isArray(f.recommended), 'root family form/recommendation schema: '+String(f.id));
    for(const w of f.forms||[]){
      ok(typeof w.word==='string' && !!w.word && !rootTerms.has(w.word.toLowerCase()), 'root form globally unique: '+String(w.word));
      rootTerms.add(String(w.word).toLowerCase());
    }
  }
  ok(rootPage.includes("fetch('roots.json'") && rootPage.includes('id="cards"') && rootPage.includes('id="detail"'), 'root family library loads independent expandable JSON');
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    try{
      const vm=require('vm'),cut=(a,b)=>{const start=rootPage.indexOf(a),end=rootPage.indexOf(b,start+1);if(start<0||end<0)throw Error('missing '+a);return rootPage.slice(start,end)};
      let fail=true,alerted=0;const ctx={favorites:new Set(['urus']),localStorage:{setItem(){if(fail)throw Error('quota')}},alert(){alerted++}};
      vm.runInNewContext(cut('function toggleFavorite(id)','function speak(t)')+cut('function routeKey(hash)','function showRoute()')+';this.toggle=toggleFavorite;this.route=routeKey;',ctx);
      ok(ctx.route('#%E0%A4%A')===''&&ctx.route('#urus')==='urus','root family malformed hash falls back safely');
      ok(!ctx.toggle('pikir')&&!ctx.favorites.has('pikir')&&alerted===1,'failed favorite save leaves existing state unchanged');
      fail=false;ok(ctx.toggle('pikir')&&ctx.favorites.has('pikir'),'successful favorite persists and updates state');
    }catch(e){ok(false,'root-family route/storage regression: '+e.message)}
  }
  ok(/data\/daily-width-fix\.css\?v=[^"]+"/.test(indexHtml) && /data\/home-modules-layout\.js\?v=[^"]+"/.test(indexHtml),'homepage css and module JS load with a cache key');
  // 2026-11-17: the old assertion pinned exact ?v= strings, so a correct bump failed and a forgotten bump passed.
  // Now: every homepage JS/CSS file that changed since the base commit must carry a different ?v= than the base.
  // Data files rewritten by the lesson/reading bots and the hash-injected profile UI manage their own loading.
  (process.env.GUARD_BASELINE_TREE==='1'?function(){}:cacheKeyBumpCheck)(indexHtml);
  ok(process.env.GUARD_BASELINE_TREE==='1'||(!!staticHome&&cardKeys.split(',').length===6&&!layout.includes('const HOME_MODULES=[')), 'static HTML is the single source of the six tool cards');
  if(fs.existsSync(rel('data/home-modules-stability.js'))){
    const stability = read('data/home-modules-stability.js');
    ok(/Retired 2026-09-19/.test(stability) && !/const ORDER=|MutationObserver/.test(stability), 'retired homepage stability script cannot reorder cards');
  }else{
    ok(!indexHtml.includes('data/home-modules-stability.js'), 'removed homepage stability script cannot load or reorder cards');
  }

  const compat = read('data/vocab-dom-compat.js');
  ok(!/characterData\s*:\s*true/.test(compat), 'compat layer does not observe all character-data changes');
  ok(!/new MutationObserver/.test(compat), 'compat layer has no whole-page MutationObserver');
  ok(!/patchHomeTime|wrapLoadReading|__pm18Compat|PM_SWITCH_DATE/.test(compat), 'compat layer no longer patches PM time after render');

  for(const scriptPath of ['data/history-v2.js','data/daily-light-test.js','data/daily-ui-polish.js','data/vocab-memory-feedback.js']){
    const h=fileHash12(scriptPath);
    ok(indexHtml.includes(scriptPath+'?v='+h), 'index cache-bust hash matches '+scriptPath);
  }

  const historyV2 = read('data/history-v2.js');
  ok(historyV2.includes("const PM_SWITCH_DATE='2026-09-16'") && /pmTimeForDate\(d\)/.test(historyV2), 'loaded lesson renderer handles 18:00/19:00 by lesson date');
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(historyV2.includes('async function resolveDaily(s,want)')&&historyV2.includes('if(exists(want,s))return')&&historyV2.includes('await loadArchive()')&&historyV2.includes('if(want===TODAY)')&&historyV2.includes('if(e.status!==404)throw e'),'current lesson request bypasses index; only confirmed missing lessons fall back');
    ok(historyV2.includes('ticket===dailyLoadSequence')&&historyV2.includes('x.session!==s')&&layout.includes('history.state?.lesson'),'lesson navigation rejects stale responses and restores the requested session');
    try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-daily-navigation.js')],{stdio:'pipe'});ok(true,'daily navigation tests pass')}catch(e){ok(false,'daily navigation tests: '+String(e.stderr||e.message))}
  }

  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(!/\{key:'(?:quick|automation)'/.test(layout)&&!layout.includes('setTimeout(function(){renderHomeModules()')&&!/data-home-module="(?:quick|automation)"[^>]*>/.test(staticHome?.[1]||''),'hidden duplicate training cards are not created');
    ok(indexHtml.indexOf('loadArchive();\n</script>')<indexHtml.indexOf('<template id="vocabBankScripts">')&&indexHtml.includes('window.openHomeLesson=openHomeLesson'),'index starts before vocabulary; early course click is wired');
    try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-home-first-paint.js')],{stdio:'pipe'});ok(true,'homepage early status, click replay and index failure/retry tests pass')}catch(e){ok(false,'homepage early status test: '+String(e.stderr||e.message))}
    // Browser acceptance on frontend PRs; do not add another workflow or touch release jobs.
    if(process.env.GITHUB_EVENT_NAME==='pull_request'){
      let changed=false;
      try{changed=!!require('child_process').execFileSync('git',['diff','--name-only','HEAD^','HEAD','--','index.html','data/home-modules-layout.js','data/history-v2.js','data/site-resource-loader.js','data/vocab-profile-ui.js','data/word-diagnosis-ui.js','.github/scripts/test-home-browser.js'],{encoding:'utf8'}).trim()}catch(e){changed=true}
      if(changed){
        try{const log=require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-home-browser.js')],{stdio:'pipe',timeout:100000});console.log(String(log));ok(true,'real Chromium browser: desktop cold start, index failure/retry and mobile AM/PM clicks')}
        catch(e){ok(false,'real Chromium browser acceptance: '+String(e.stderr||e.message).slice(-4000))}
      }
    }
    try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-home-request-cache.js')],{stdio:'pipe'});ok(true,'homepage request cache shares course responses, keeps independent JSON and retries failures')}catch(e){ok(false,'homepage request cache test: '+String(e.stderr||e.message))}
  }
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(!/<script\s+src="data\/(?:extensive-reading-data|extensive-reading-history|today-mastery-test|deep-teach|guided-lesson)\.js/.test(indexHtml),'reading data and historical extras are not eager-loaded');
    const cutoff=indexHtml.match(/LAST_EXTERNAL_TEACH='(\d{4}-\d{2}-\d{2})'/)?.[1];
    const teachDates=fs.readdirSync(rel('data/teach')).filter(n=>/^\d{4}-\d{2}-\d{2}-(am|pm)\.json$/.test(n));
    ok(!!cutoff&&teachDates.every(n=>n.slice(0,10)<=cutoff),'lazy teaching cutoff covers every published historical deep-teach file; update it if external teaching resumes');
    try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-lazy-lesson-extras.js')],{stdio:'pipe'});ok(true,'historical extra loading tests pass')}catch(e){ok(false,'historical extra loading test: '+String(e.stderr||e.message))}
  }
  const extensiveUi = read('data/extensive-reading-history-ui.js');
  ok(/function loadFreshSource\(path\)/.test(extensiveUi) && /\?v='\+Date\.now\(\)/.test(extensiveUi), 'extensive reading entry bypasses stale browser cache on demand');
  ok(/loadFreshSource\('data\/extensive-reading-data\.js'\)/.test(extensiveUi) && /loadFreshSource\('data\/extensive-reading-history\.js'\)/.test(extensiveUi), 'extensive reading refreshes current article and history index on entry');
  ok(/window\.(?:ExtensiveReadingPage\.open|openExtensiveV2)=async function\(\).*await refreshLatestSources\(\)/s.test(extensiveUi), 'extensive reading loads latest available content when opened');
  ok(!/setInterval\s*\(|new MutationObserver|location\.reload\s*\(/.test(historyV2+extensiveUi), 'on-demand refresh adds no polling, whole-page observer, or forced reload');
  // New with the 2026-10-08 reading change; the PR preflight also runs this guard on the pre-change main tree.
  const readingOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
  readingOk(/function markText\(text,hints,reviewWords\)/.test(extensiveUi) && /class=\\?"erRev\\?"/.test(extensiveUi) && /function dialogueHtml\(x\)/.test(extensiveUi), 'extensive reading marks learned review words and renders the colloquial dialogue');
  const readingPublisher = read('.github/scripts/publish-extensive-reading-candidate.js');
  readingOk(/function failIfAlreadyPublished\(/.test(readingPublisher) && (readingPublisher.match(/failIfAlreadyPublished\(oldArticle, expectedDate, readingContract\(/g) || []).length >= 2, 'extensive reading release refuses a second reading for an already-published date');
  readingOk(/does not appear verbatim in the text or dialogue/.test(readingPublisher) && !/require\('\.\//.test(readingPublisher), 'extensive reading validator checks hint terms and stays self-contained for the release job');

  readingOk(readingPublisher.includes('assertEligible(repo, baseSha, article, eligibilityBase)') &&
    readingPublisher.includes('assertEligible(repo, baseSha, currentArticle, eligibilityBase)') &&
    readingPublisher.includes('oldArticle.date >= expectedDate') &&
    read('.github/workflows/sync-daily-vocab.yml').includes('original-extensive-reading.json'),
    'reading release shares eligibility checks, refuses older dates and recovers only the original candidate');
  readingOk(read('.github/scripts/reading-review.js').includes('contract.targets')&&
    read('.github/scripts/reading-review.js').includes('readingContract(root)'),
    'reading ranker and release share a single target/schedule rule');
  const pronunciation = read('data/pronunciation-fix.js');
  // 2026-12-21: voice chain is Cloud Run voice-service only (Google Cloud TTS);
  // no Edge/Cloudflare TTS, no local speech synthesis, no Google Translate audio fallback.
  // The PR preflight also runs this guard on the pre-change main tree, where the old chain still exists.
  const voiceOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
  voiceOk(/const VOICE_API_BASE='[^']+'/.test(pronunciation) && pronunciation.includes("'/auth'") && pronunciation.includes("'/tts'") && pronunciation.includes("'/quota'"), 'pronunciation module talks to the Cloud Run voice service (/auth, /tts, /quota) via one VOICE_API_BASE');
  voiceOk(!/workers\.dev|msedgeservices|translate_tts|speechSynthesis|SpeechSynthesisUtterance|GadisNeural/.test(pronunciation), 'pronunciation module has no Edge, local-voice, or Translate-TTS fallback');
  voiceOk(pronunciation.includes('window.speak=') && pronunciation.includes('window.speakIndonesianTracked=') && pronunciation.includes('window.speakLongIndonesian=') && pronunciation.includes('window.stopIndonesianSpeech=') && pronunciation.includes('window.prewarmIndonesianVoice=') && pronunciation.includes('window.indonesianVoiceProfile'), 'pronunciation module keeps the global speak contract');
  voiceOk(pronunciation.includes("SETTINGS_KEY='indo_voice_settings_v1'") && pronunciation.includes("SESSION_KEY='indo_voice_session_v1'"), 'voice settings/session use the documented storage keys');
  const voiceVersion='pronunciation-fix.js?v='+require('crypto').createHash('sha256').update(pronunciation).digest('hex').slice(0,12);
  voiceOk(indexHtml.includes('id="voiceSettingsBtn"') && indexHtml.includes(voiceVersion) && read('books/index.html').includes(voiceVersion) && read('root-families/index.html').includes(voiceVersion), 'homepage voice-settings button is static HTML and all three pages load the same pronunciation version');
  voiceOk(!/SpeechSynthesisUtterance|translate_tts/.test(read('data/deep-teach.js')+read('data/vocab-controller-20260917.js')), 'deep-teach and vocab controller have no local/Translate voice fallback');
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-listening-playback.js')],{stdio:'pipe'});ok(true,'listening playback starts the clock only after audio, cancelled requests cannot restart old speech');}
    catch(e){ok(false,'listening playback tests: '+String(e.stderr||e.message).slice(-2000));}
  }
  const extensiveUnified=/window\.speakLongIndonesian\(text\)/.test(extensiveUi) && !/SpeechSynthesisUtterance/.test(extensiveUi);
  const extensiveLegacy=/function getIndonesianVoice\(\)/.test(extensiveUi) && /u\.lang='id-ID'/.test(extensiveUi) && /u\.voice=v/.test(extensiveUi);
  ok(extensiveUnified||(process.env.GUARD_BASELINE_TREE==='1'&&extensiveLegacy), 'extensive-reading paragraph speaker uses the unified Indonesian voice');
  const extensiveUnifiedFallback=/typeof window\.speakLongIndonesian==='function'\?window\.speakLongIndonesian\(text\):window\.speak&&window\.speak\(text\)/.test(extensiveUi);
  const extensiveLegacyFallback=/if\(!v\).*window\.speak\(text\)/s.test(extensiveUi);
  ok(extensiveUnifiedFallback||(process.env.GUARD_BASELINE_TREE==='1'&&extensiveLegacyFallback), 'extensive-reading paragraph falls back through the unified Indonesian speaker');

  const polish = read('data/daily-ui-polish.js');
  ok(/pmTimeForDate\(info\.date\)/.test(polish), 'completion toast uses date-aware PM time');

  const light = read('data/daily-light-test.js');
  ok(/function choiceAnswerIndex/.test(light) && /it\.answer_index/.test(light) && /it\.answer/.test(light), 'PM choice renderer supports canonical answer_index and legacy answer fallback');
  ok(/if\(!ok\)btn\.classList\.add\('wrong'\)/.test(light) && /data-correct=['\"]?1/.test(light), 'PM choice UI distinguishes correct green from wrong red');
  ok(/function selfCheckHtml\(items\)/.test(light) && !/function selfCheckHtml\([^)]*\)\{return ''/.test(light), 'PM self_check is rendered');
  ok(/x\.review\.steps/.test(light) && /x\.review\.items/.test(light), 'PM final review renders steps and legacy items');
  ok(/am\.review_vocab/.test(light), 'same-day AM review_vocab is recognized for application marker');

  validateRecentDailyWindow();
  validateLatestAm();
  validateLatestPm();

  const index = read('index.html');
  ok(index.includes('<span class="slotTime">08:00</span><span id="amStatus"') && index.includes('<span class="slotTime">18:00</span><span id="pmStatus"'), 'index source homepage exposes the 08:00 / 18:00 lesson cards');
  ok(!index.includes('每天 08:00 / 18:00 自动生成到网站。学完后只点一次'), 'homepage obsolete lesson instructions remain removed');
  ok(index.includes('<span class="slotTime">18:00</span><span id="pmStatus"'), 'index source PM card first paint is 18:00');
  // 2026-10-14: every local-storage key is a user-data format contract. A new or renamed indo_* key must be documented in docs/STORAGE-KEYS.md.
  {
    const keysDoc = read('docs/STORAGE-KEYS.md');
    const used = new Set();
    const scan = text => { for (const m of text.matchAll(/['"`](indo_[A-Za-z0-9_]*[A-Za-z0-9_])['"`]/g)) used.add(m[1]); };
    for (const f of fs.readdirSync(path.join(ROOT, 'data')).filter(x => x.endsWith('.js'))) scan(read('data/' + f));
    scan(read('index.html')); scan(read('root-families/index.html'));
    const missing = [...used].filter(k => !keysDoc.includes(k)).sort();
    ok(used.size >= 25, 'storage-key scan finds the known indo_* keys (' + used.size + ')');
    ok(missing.length === 0, 'every indo_* storage key is documented in docs/STORAGE-KEYS.md' + (missing.length ? ': ' + missing.join(', ') : ''));
  }
  // 2026-12-10: static profile and extra-practice entries supersede script-filled dashboard heights.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(/#home \.homePracticeHeader #openVocabProfile\{[^}]*min-height:36px/.test(index)&&!index.includes('id="vocabCoachHome"')&&!index.includes('class="homeLearningGrid"'),'static compact profile entry has bounded first-paint height; daily plan removed');
    ok(!index.includes("openVocabProfileDetail('today')")&&index.includes("openVocabProfileDetail('week')")&&!index.includes('正在核对可选的加练')&&!index.includes('个人词汇画像加载中'),'home entries have real links and no async-stat placeholders');
  }
  ok(index.includes("loadReading('pm')\">18:00短文"), 'index source PM reading button first paint is 18:00');
  ok(index.includes("const PM_SWITCH_DATE='2026-09-16'") && /function pmTimeForDate\(d\)/.test(index), 'index source keeps historical PM switch date');
  ok(/pmTimeForDate\(d\)\+' 晚间学习'/.test(index), 'index source lesson title is date-aware');
  ok(/pmTimeForDate\(TODAY\)/.test(index), 'index source PM reading meta uses current date-aware time');
  ok(!index.includes('每天 08:00 / 19:00') && !index.includes("loadReading('pm')\">19:00短文") && !index.includes("<span class=\"slotTime\">19:00</span><span id=\"pmStatus\""), 'index source has no stale current 19:00 static labels');

  // 2026-10-16 (REGRESSION-GUARD §23): recent-new-word lane in the training scheduler.
  {
    const coach=read('data/vocab-study-coach.js');
    ok(/first:String\(x\.first_seen\|\|''\)/.test(coach)&&/function ageDays\(first,now\)/.test(coach),'coach counts new-word age from first_seen, not last_seen');
    ok(coach.includes("LANE={quick:{page:10,cap:4},auto:{page:8,cap:3}}")&&(process.env.GUARD_BASELINE_TREE==='1'||!coach.includes('PLAN_LANE')),'new-word lane caps stay quick 4/10 and auto 3/8 (listening unchanged); no unified plan');
    ok(coach.includes("RECALL_KEY='indo_lesson_recall_v1'")&&!/recordLessonWrong/.test(coach),'lesson-end recall is read-only in the coach and never written as a lesson error');
  }

  // 2026-10-16 (REGRESSION-GUARD §24): lesson-end recall is a self-report: separate key, first attempt wins, no side effects.
  {
    const rc=read('data/lesson-end-recall.js'),wk=read('cloudflare/weakness-sync-worker.js'),sc=read('data/training-sync-client.js');
    ok(indexHtml.includes('data/lesson-end-recall.js?v=')&&indexHtml.indexOf('data/lesson-end-recall.js')<indexHtml.indexOf('data/training-sync-client.js'),'index loads lesson-end recall before the training sync client');
    ok(!/\.recordLessonWrong\s*\(|markMastered\s*\(|markAnswer\s*\(|indo_automation_training_state_v1|indo_quick_practice_state/.test(rc),'lesson-end recall never writes lesson errors, mastery or training passes');
    ok(rc.includes("KEY='indo_lesson_recall_v1'")&&/if\(todayResult\(word,now\)\)return false;/.test(rc),'lesson-end recall keeps only the first attempt per word per day');
    ok(/taughtOn\(yesterday,session\)/.test(rc)&&!/while\(words\.length</.test(rc),'lesson-end recall uses the real number of yesterday new words (no padding)');
    ok(/function mergeRecall\(a,b\)/.test(wk)&&/tsAny\(h\.at\)<tsAny\(cur\.at\)/.test(wk)&&/modes\.recall\)t\.modes\.recall=\{\}/.test(wk),'Worker keeps the earliest recall per word per day and advertises modes.recall');
    ok(/m\.recall_supported/.test(sc)&&/function recallStatus\(\)/.test(sc),'recall is pushed only to a Worker that supports it; the page says 仅本机保存 otherwise');
  }

  // 2026-10-16 (REGRESSION-GUARD §25): automatic-training progress line is display-only.
  {
    const at=read('data/automation-training.js');
    ok(/function progressText\(st,now,after\)/.test(at)&&/(?:隔天验证|跨日验证) '\+v\+'\/3/.test(at)&&/class="autoProgress"/.test(at),'automatic training shows stage x/4, cross-day verifications x/3 and the next verification time per word');
    const body=at.slice(at.indexOf('  function progressText('),at.indexOf('  function',at.indexOf('  function progressText(')+10));
    ok(body.length>0&&!/saveState|localStorage|record\(/.test(body),'progress line only reads the state');
  }

  // 2026-10-16 (REGRESSION-GUARD §26): weekly memory report is read-only and keeps self-report apart from accuracy.
  {
    const wr=read('data/weekly-memory-report.js'),ui=read('data/vocab-profile-ui.js');
    ok(indexHtml.includes('data/weekly-memory-report.js?v=')&&indexHtml.indexOf('data/weekly-memory-report.js')<indexHtml.indexOf('data/vocab-profile-ui.js'),'profile manifest lists the weekly report before the profile UI');
    ok(!/setItem|removeItem|recordLessonWrong|markMastered/.test(wr),'weekly report never writes');
    ok(/MIN_SAMPLE=10/.test(wr)&&/样本不足/.test(ui)&&/age<7\|\|age>30/.test(wr),'retention uses formal answers on words 7-30 days after first teaching, with a 10-answer minimum');
    ok((process.env.GUARD_BASELINE_TREE==='1'?/\['week','本周'\]|\['week','学习总览'\]/:/\['week','学习总览'\]/).test(ui)&&/weeklyHTML\((data)?\)/.test(ui),'profile overview keeps the weekly report');
    // §57 (2026-11-17, user decision): 中文 → 选印尼语 sentence items in the review-phase AM quiz from am_zh2id.from.
    {const okNew57=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;const vl57=read('.github/scripts/validate-lesson-candidate.js'),hv57=read('data/history-v2.js'),rp57=JSON.parse(read('data/review-phase.json'));
    okNew57(rp57.am_zh2id&&rp57.am_zh2id.from==='2026-11-18'&&['PHASE_AM_ZH2ID_COUNT','PHASE_AM_ZH2ID_INVALID','PHASE_AM_ZH2ID_EASY'].every(c=>vl57.includes(c))&&hv57.includes('function zhQuizHtml(')&&hv57.includes('window.zqAfter=')&&hv57.includes("q.kind==='zh2id'"),'AM quiz 中文→选印尼语 items: dated rule, validator codes and recall-first rendering');}
    // §53 (2026-11-16, user decision): in the review phase the profile reports review, not new words.
    const okNew51=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    okNew51(ui.includes('function reviewWeeklyHTML(r)')&&(ui.includes('本周课程复习到的词')||ui.includes('课程复习词数'))&&ui.includes('data.eligible_new_total')&&!ui.includes("data.active_master_pool==='exhausted'")&&ui.includes('if(!reviewOn(data))out.push([\'新词数量先不自动调整\'')&&read('data/ability-observation.js').includes('复习目标已生效')&&read('.github/scripts/build-vocab-profile.js').includes('review_phase:{active:phaseOn'),'profile uses unified count, weekly review numbers, goals in force');
  }

  // 2026-11-16 (REGRESSION-GUARD §50): weekly serial story in review-phase AM, sentence audio, 会了 on review-cycle cards.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),hv=read('data/history-v2.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(vl.includes('"PHASE_AM_STORY_EPISODE"')&&vl.includes('"PHASE_AM_STORY_SERIES"')&&(vl.includes('const rd=SP?SP.reading:')||vl.includes('const rd=V2?(session==="am"?V2.am_reading:V2.pm_intro):SP?SP.reading:')),'validator checks the weekly story episode, series and episode length');
    okNew(rp.story&&rp.story.from==='2026-11-17'&&Array.isArray(rp.story.reading),'review phase carries the weekly story rule from 2026-11-17');
    okNew(/function storyOf\(x\)/.test(hv)&&hv.includes("if(x.reading&&!st)h+=sec(")&&hv.includes('const sentSay=')&&hv.includes('data-vc-known=')&&hv.includes("wp.markMastered(w,'lesson_known')")&&hv.includes('VC_KNOWN=new Set((x.phase?[]:Array.isArray(x.cycle_vocab)?x.cycle_vocab:[]).map(lfNorm));'),'page: story first, sentence audio, historical 会了 retained but hidden in review-phase cards');
  }

  // 2026-11-16 (REGRESSION-GUARD §51): recall-first review lessons (display only), own localStorage key.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;const hv=read('data/history-v2.js');
    const peekBranch=hv.split("const pk=T.closest('[data-rc-peek]')")[1]?.split("const tg=T.closest")[0]||'';
    const rateBranch=hv.split("const rate=T.closest('[data-rc-rate],[data-rc-redo]')")[1]?.split("const pk=T.closest")[0]||'';
    okNew(hv.includes("RC_STORE='indo_recall_first_v1'")&&!/RC_STORE='indo_lesson_recall_v1'/.test(hv)&&hv.includes('vcRecall')&&hv.includes('data-rc-rate')&&hv.includes('wp.recordLessonWrong(w,item)')&&hv.includes("if(!x||!x.phase||!Array.isArray(x.vocab))return [];")&&peekBranch.includes('st.p.push(k)')&&!/rcSignal\s*\(|recordLessonWrong\s*\(/.test(peekBranch)&&rateBranch.includes("if(r==='bad')rcSignal("),'review lessons: peeking only stores local observation, explicit 忘了 alone records lesson error');
  }

  // Reading recall is independent of the presence of old vocabulary cards.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const hv=read('data/history-v2.js'),vm=require('vm');
    const ctx={lfNorm:w=>String(w).toLowerCase(),rcKeyOf:x=>x.date+'-'+x.session,rcGet:()=>({r:{},p:[],sig:[]}),rcMeaning:(_,w)=>w==='basah'?'湿的':'',esc2:s=>String(s),attr:s=>String(s),displayText:s=>s,lfMarkText:s=>s};
    try{
      const cut=(a,b)=>{const start=hv.indexOf(a),end=hv.indexOf(b,start+1);if(start<0||end<0)throw new Error('missing renderer '+a);return hv.slice(start,end)};
      vm.createContext(ctx);
      vm.runInContext(cut('function rcOldWords(x)','function rcMeaning(x,w)')+cut('function rcSetup(x)','function vcRcCls(w)')+cut('function rcReading(html,R)','if(!window.__rcRecallBound)')+cut('const sentSay=','// 2026-11-16 (user decision, REVIEW-PHASE.md 2.1)')+';this.setup=rcSetup;this.render=readingBody;',ctx);
      const base={date:'2026-12-15',session:'am',phase:{theme_id:'housing'},vocab:[{word:'deposit'}],cycle_vocab:[],review_vocab:['basah'],reading:{text:'Dinding masih basah.',cn:'墙还湿着。'}};
      const a=ctx.setup(base),html=ctx.render(base,null);
      ok(a&&a.cards.size===0&&a.peek.has('basah')&&html.includes('data-rc-cn-toggle')&&html.includes('dailyFixTranslation rcFold')&&html.includes('data-rc-peek="basah"'),'review reading: zero old cards still folds Chinese and enables review-word lookup');
      const paragraphs={...base,reading:{text:'Dinding masih basah.\n\nSaya tunggu.',cn:'中文'}};
      const paraHtml=ctx.render(paragraphs,null);
      ok((paraHtml.match(/aria-label="朗读本段"/g)||[]).length===2&&paraHtml.includes('data-rc-say="Dinding masih basah."')&&paraHtml.includes('data-rc-say="Saya tunggu."')&&!paraHtml.includes('朗读全文'),'AM reading: one pronunciation button per original paragraph');
      ok(ctx.render({...paragraphs,session:'pm'},null).includes('朗读全文'),'PM reading retains full-text pronunciation');
      const mixed={...base,cycle_vocab:['deposit']},m=ctx.setup(mixed);
      ok(m&&m.cards.has('deposit')&&m.peek.has('basah')&&ctx.render(mixed,null).includes('data-rc-cn-toggle'),'review reading: mixed old/new cards retain existing recall');
      const empty={...base,review_vocab:[]};
      ok(ctx.render(empty,null).includes('data-rc-cn-toggle')&&ctx.setup(empty).cards.size===0,'review reading: no old/review words still folds Chinese');
      const historic={...base,phase:undefined};
      ok(ctx.setup(historic)===null&&!ctx.render(historic,null).includes('data-rc-cn-toggle'),'historical reading without phase retains original display');
      ok(hv.includes('VC_RECALL&&VC_RECALL.cards.size?'),'all-new vocabulary cards do not show old-card recall hint');
    }catch(e){ok(false,'review reading renderer regression: '+e.message)}
  }

  if(process.env.GUARD_BASELINE_TREE!=='1'){
    try{require('child_process').execFileSync('python3',[rel('voice-service/test_quota.py')],{stdio:'pipe'});ok(true,'quota GET cannot overwrite concurrent reservation');}
    catch(e){ok(false,'quota race regression: '+(e.stderr||e.message));}
  }
  // Explicit AM targets have one writer; meanings come from lesson data, never from a question.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const hv=read('data/history-v2.js'),sig=read('data/lesson-answer-signal.js'),vm=require('vm');
    try{
      const cut=(a,b)=>{const start=hv.indexOf(a),end=hv.indexOf(b,start+1);if(start<0||end<0)throw Error('missing '+a);return hv.slice(start,end)};
      const lesson={date:'2026-12-15',session:'am',time:'08:00',vocab:[{word:'perjanjian sewa',cn:'租赁协议'}],review_vocab:['basah'],review_cards:{recall:[{id:'basah',cn:'湿的'}]}};
      const calls=[],state={r:{},p:[],sig:[]};
      const box={dataset:{zqKey:'2026-12-15-am',zqTarget:'basah',zqCn:'湿的',zqDate:lesson.date,zqSession:lesson.time},querySelector:s=>({textContent:s==='b'?'窗户下面的墙还湿着。':'C. Dinding di bawah jendela masih basah.'})};
      const btn={closest:()=>box,textContent:'B. Dinding sudah kering.'};
      const root={WeaknessPool:{get:()=>({status:'active',cn:'旧的错误释义'}),unifiedStatusForRecord:r=>r?.status||'active',recordLessonWrong:(w,item)=>calls.push({w,item})},dailyFixGrade:()=>{box.dataset.done='1'},dispatchEvent(){},__dailyLessonCache:new Map([['2026-12-15-am',lesson]])};
      const ctx={window:root,document:{querySelector:()=>({getAttribute:()=>"completeSession('2026-12-15','am')"})},Map,CustomEvent:function(){},lfNorm:w=>String(w||'').toLowerCase(),rcGet:()=>state,rcPut:()=>{},attr:s=>String(s||''),esc2:s=>String(s||''),displayText:s=>s,sentSay:()=>''};
      vm.createContext(ctx);
      vm.runInContext(cut('function rcLessonMeaning(x,w)','function rcSetup(x)')+cut('function rcSignal(key,w,item)','function rcReading(html,R)')+cut('let QZ_CTX=null;','function quizHtml(q,i,list)')+';this.meaning=rcMeaning;this.lessonMeaning=rcLessonMeaning;this.renderQuiz=(q,x)=>{QZ_CTX={lesson:x,key:"2026-12-15-am"};return zhQuizHtml(q,0,x.vocab)};',ctx);
      ok(ctx.meaning(lesson,'basah')==='湿的'&&ctx.lessonMeaning(lesson,'perjanjian sewa')==='租赁协议'&&ctx.lessonMeaning(lesson,'missing')==='','review meanings are available without loading vocabulary banks, and unknown meanings are not invented');
      const q={question:'窗户下面的墙还湿着。',target:'basah',target_cn:'窗户下面的墙还湿着。',options:['Dinding masih basah.','Dinding sudah kering.'],answer_index:0};
      const html=ctx.renderQuiz(q,lesson);
      ok(html.includes('data-zq-cn="湿的"')&&!html.includes('data-zq-cn="窗户下面的墙还湿着。"'),'explicit quiz target uses canonical lesson meaning rather than arbitrary target_cn');
      vm.runInContext(sig,ctx);
      root.dailyFixGrade(btn,false,'');root.zqAfter(btn,false);root.zqAfter(btn,false);
      ok(calls.length===1&&calls[0].w==='basah'&&calls[0].item.cn==='湿的','explicit wrong choice and repeat callback record one correct target only');
      delete box.dataset.done;delete box.dataset.zqKey;delete box.dataset.zqTarget;
      root.dailyFixGrade(btn,false,'');
      ok(calls.length===1,'ordinary comprehension choice without explicit target does not infer a vocabulary error');
      delete box.dataset.done;delete box.dataset.lessonSignal;box.dataset.quizTarget='basah';
      root.dailyFixGrade(btn,false,'');
      ok(calls.length===2&&calls[1].w==='basah','explicit ordinary choice records its target when the incorrect answer lacks it');
      delete box.dataset.done;delete box.dataset.lessonSignal;btn.textContent='A. Atapnya masih basah.';
      root.dailyFixGrade(btn,false,'');
      ok(calls.length===2,'incorrect sentence with correct target does not record a word error');
      btn.textContent='B. Dinding sudah kering.';
      delete box.dataset.done;box.dataset.cpKey='2026-12-15-am';box.dataset.cpTarget='basah';
      root.dailyFixGrade(btn,false,'');
      ok(calls.length===2,'confusable choice bypasses generic recorder, leaving explicit CP callback as sole writer');
      ctx.localStorage={getItem:()=>null,setItem:()=>{}};
      ctx.dailyFixGrade=(...args)=>root.dailyFixGrade(...args);
      vm.runInContext(cut('const CP_STORE=','function confusablePairHtml(cp,x)'),ctx);
      for(const status of ['active','mastered','excluded']){
        delete box.dataset.done;box.dataset.cpKey='2026-12-15-am-cp-'+status;
        root.WeaknessPool.get=()=>({status});root.WeaknessPool.unifiedStatusForRecord=r=>r.status;
        state.sig=[];btn.dataset={cpOpt:'kering'};
        const before=calls.length;root.cpAnswer(btn,false,'');root.cpAnswer(btn,false,'');
        ok(calls.length===before+(status==='active'?1:0),'confusable callback tracks exactly one active wrong and never reactivates '+status);
      }
    }catch(e){ok(false,'lesson signal/meaning regression: '+e.message)}
  }

  // 2026-11-16 (REGRESSION-GUARD §52): slim review-phase PM back half + dialogue "藏台词" practice.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),hv=read('data/history-v2.js'),lt=read('data/daily-light-test.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(vl.includes('"PHASE_PM_SLIM_REWRITE"')&&vl.includes('"PHASE_PM_SLIM_REVIEW"')&&vl.includes('const SL=session==="pm"&&RP.pmSlim(phase,date);'),'validator: slim review-phase PM (one framed twist rewrite, no self_check, one retell with reference)');
    okNew(rp.pm_slim&&rp.pm_slim.from==='2026-11-17','review phase carries the slim PM rule from 2026-11-17');
    okNew(/function dlgPractice\(x\)/.test(hv)&&/<\/div><\/div>`\)\.join\(''\)\+(?:'<\/div>'\+)?dlgPractice\(x\)\);/.test(hv)&&lt.includes('dailyLightFrame')&&lt.includes('x.review.retell_reference'),'page: 藏台词 under review-phase dialogues, sentence frame and folded reference retell');
  }

  // 2026-12-03 (REGRESSION-GUARD §62): lighter 08:00 writing + 18:00 shares one of the morning's focus patterns.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),rph=read('.github/scripts/review-phase.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(['PHASE_AM_LITE_CARD','PHASE_AM_LITE_OUTPUT','PHASE_PM_SHARE_AM_PATTERN'].every(c=>vl.includes('"'+c+'"'))&&/function amLite\(/.test(rph)&&rp.am_lite&&rp.am_lite.from==='2026-12-04'&&rp.pm_lite&&rp.pm_lite.am_pattern_from==='2026-12-03','validator: thin 08:00 cards and 3-sentence output from 2026-12-04; 18:00 reuses a morning focus pattern from 2026-12-03');
  }

  // 2026-12-02 (REGRESSION-GUARD §61): this week's theme words may appear in a lesson only after they are taught.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),tp=read('.github/scripts/theme-word-pool.js'),tw=JSON.parse(read('data/theme-words.json'));
    okNew(vl.includes('"THEME_WORD_NOT_TAUGHT_YET"')&&vl.includes('TWP.weekForDate(TW,date)')&&/function weekForDate\(/.test(tp)&&tp.includes('not_yet_taught')&&tw.teach_first_from==='2026-12-02','validator: theme words teach-first-use-after from 2026-12-02, with a read-only taught / not_yet_taught CLI');
  }

  // 2026-12-01 (REGRESSION-GUARD §60): lighter review-phase PM built around one dialogue.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),rph=read('.github/scripts/review-phase.js'),rk=read('.github/scripts/rank-review-candidates.js'),hv=read('data/history-v2.js'),lt=read('data/daily-light-test.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(['PHASE_PM_LITE_CARD','PHASE_PM_LITE_INTRO','PHASE_PM_LITE_DIALOGUE_WORDS','PHASE_PM_LITE_TWIST','PHASE_PM_LITE_EXPLAIN','PHASE_PM_LITE_REVIEW'].every(c=>vl.includes('"'+c+'"'))&&vl.includes('mode==="retell"'),'validator: lighter PM (thin cards, short background, card words in the dialogue, short twist / explanations, no retell, Sunday retell challenge)');
    okNew(rp.pm_lite&&rp.pm_lite.from==='2026-12-02'&&rp.pm_lite.counts&&JSON.stringify(rp.pm_lite.counts.pm_application)==='[0,0]'&&/function pmLite\(/.test(rph)&&rk.includes('RP.pmLite(phase,a.date)'),'review phase carries the lighter PM rule from 2026-12-02 (no application cards; ranking follows it)');
    okNew(hv.includes("x.reading.intro?'对话背景':'阅读'")&&lt.includes("it.mode==='retell'"),'page: 对话背景 label and the Sunday retell challenge');
  }

  // 2026-11-17 (REGRESSION-GUARD §54): slim review-phase AM back half.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),hv=read('data/history-v2.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(vl.includes('"PHASE_AM_SLIM_OUTPUT"')&&vl.includes('"PHASE_AM_SLIM_REVIEW_CARDS"')&&vl.includes('const AS=session==="am"&&RP.amSlim(phase,date);'),'validator: slim review-phase AM (framed output, recall only non-card review words, no frames/apply, 1-3 contrasts)');
    okNew(rp.am_slim&&rp.am_slim.from==='2026-11-18','review phase carries the slim AM rule from 2026-11-18');
    okNew(hv.includes('${o.frame?`<div class="outFrame">'),'AM page shows the output sentence frame');
  }

  // 2026-11-17 (REGRESSION-GUARD §55): review-phase homepage extra-practice card and vocabulary page defaults.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vc=read('data/vocab-controller-20260917.js'),pu=read('data/vocab-profile-ui.js');
    okNew(!index.includes('id="vocabCoachHome"')&&pu.includes('function todayHTML(')&&!pu.includes('今日针对性建议'),'retired extra plan removed; today retains review statistics');
    okNew(vc.includes("const DEFAULT_VIEW={daily:'review'}")&&vc.includes("window.showUncheckedWords=()=>setView('')")&&index.includes('onclick="showUncheckedWords()"'),'daily library opens on 待掌握; 未判断 stays one tap away');
    okNew(index.includes('#vocab:not(.showEn) .vocabUnifiedEn{display:none!important}')&&index.includes('id="vocabEnToggle"'),'vocab cards hide English by default with a toggle');
  }

  // 2026-11-17 (REGRESSION-GUARD §56): grouped review-cycle cards, everyday usage, short 藏台词 practice dialogue.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const rr=read('.github/scripts/review-rotation.js'),vl=read('.github/scripts/validate-lesson-candidate.js'),hv=read('data/history-v2.js'),rp=JSON.parse(read('data/review-phase.json'));
    okNew(rr.includes('groups:groupsOut')&&rr.includes("chosen[i].tag==='stale'")&&rr.includes("const kindOf=(a,b)=>a===b?null:"),'review cycle groups: same root / look-alike, only stale fillers swapped, never a word with itself');
    okNew(vl.includes('"PHASE_PM_PRACTICE"')&&vl.includes('"VOCAB_EVERYDAY_INVALID"')&&rp.pm_practice&&rp.pm_practice.from==='2026-11-18','validator: PM practice dialogue from 2026-11-18 and the everyday card field');
    okNew(hv.includes('x.dialogue.practice')&&hv.includes('class="vcEveryday"')&&hv.includes('.vcRecall:not(.vcOpen) .vcEveryday'),'page: 藏台词 uses the practice dialogue; 日常常说 on cards, hidden while covered');
  }

  // 2026-11-19 (REGRESSION-GUARD §58): select-to-translate + 加入陌生词 on AM 高频句子 and PM 情景对话 lines.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const lk=read('data/reading-word-lookup.js')+read('data/site-resource-loader.js'),hv=read('data/history-v2.js');
    okNew(lk.includes("const LOOKUP_SCOPE='.rl-text,.dailyFixReading,#daily .reading,#daily .dfSentId'")&&(lk.match(/node\.closest\(LOOKUP_SCOPE\)/g)||[]).length===2&&lk.includes("replace(/🔊/g,' ')"),'lookup: one scope list (reading + .dfSentId) for the gate and the example sentence; 🔊 kept out of the example');
    okNew((hv.match(/class="dailyFixId dfSentId"/g)||[]).length>=2&&/data\/reading-word-lookup\.js\?v=[^"']+/.test(indexHtml),'page: 高频句子 and 情景对话 lines carry .dfSentId; lookup script cache-busted');
  }

  // 2026-11-19 (REGRESSION-GUARD §59): 加入陌生词 records with a machine meaning take the curated lesson/master meaning.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const lk=read(fs.existsSync(rel('data/reading-lookup-maintenance.js'))?'data/reading-lookup-maintenance.js':'data/reading-word-lookup.js');
    okNew(lk.includes('function repairMachineMeanings()')&&lk.includes("includes('manual_unknown')")&&/function curatedMeanings\(targetKeys\)[\s\S]{0,200}DAILY_VOCAB_DB[\s\S]{0,120}MASTER_VOCAB_OBJECTS/.test(lk)&&!/function curatedMeanings\(targetKeys\)[\s\S]{0,300}UNFAMILIAR_VOCAB_DB/.test(lk)&&lk.includes('setTimeout(repairMachineMeanings,1500)')&&lk.includes('meanings.get(k)'),'lookup: curated meanings (lesson + master only) replace machine meanings on 加入陌生词 records at boot');
  }

  if(process.env.GUARD_BASELINE_TREE!=='1'){
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/test-targeted-bank-maintenance.js')],{stdio:'pipe'});ok(true,'targeted maintenance preserves historical signals and curated meanings without empty-bank scans')}
    catch(e){ok(false,'targeted bank maintenance: '+String(e.stderr||e.message))}
  }

  // Keep the PR guard and the post-merge runtime build aligned for frontend changes.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/vocab-ui-regression-guard.js')],{stdio:'pipe'});ok(true,'dedicated vocabulary UI guard also passes before merge')}
    catch(e){ok(false,'dedicated vocabulary UI guard: '+String(e.stderr||e.message).slice(-4000))}
  }

  // 2026-10-18 (REGRESSION-GUARD §33): 带学模式 — a view over the lesson's own content; own progress key only.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const gl=fs.existsSync(rel('data/guided-lesson.js'))?read('data/guided-lesson.js'):'',hv=read('data/history-v2.js');
    okNew(gl.includes("const KEY='indo_guided_lesson_v1'")&&/function buildSteps\(x,am\)/.test(gl)&&!/recordLessonWrong|markAnswer|indo_lesson_recall_v1|indo_automation_training_state_v1|indo_quick_practice_state|markMastered/.test(gl),'guided mode builds steps from the lesson and writes only its own progress');
    okNew(hv.includes('data-guided-start=')&&!/<script\s+src="data\/guided-lesson\.js/.test(indexHtml),'paused guided mode source is retained but not loaded by the homepage');
  }

  // 2026-10-18 (REGRESSION-GUARD §32): word cards — example first, root on one line, details folded, display only.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const hv=read('data/history-v2.js');
    okNew(/function vcCard\(v,i,list,fo\)/.test(hv)&&hv.includes('class="dailyFixGrid vcGrid"')&&hv.includes('.vcCard .vcDetail[hidden]{display:none}')&&hv.includes('class="dailyFixMeta vcRoot"'),'word cards: folded details, root line keeps .dailyFixMeta for the PM application tag');
    okNew(hv.includes('<div class="vcDetail" hidden>')&&!hv.includes("${fo?'':' hidden'}"),'word cards: every card starts folded, focus words too (2026-10-18 user request)');
    okNew(hv.includes("$('dailyBody').innerHTML=h;setTimeout(vcEvenRows,0);")&&/function vcEvenRows\(\)/.test(hv),'collapsed word cards in one row share a height; opened cards grow on their own');
  }

  // 2026-10-18 (REGRESSION-GUARD §31): 今天的重点 — lesson_focus required from the 2026-10-18 PM lesson, display-only on the page.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const vl=read('.github/scripts/validate-lesson-candidate.js'),hv=read('data/history-v2.js'),rc=read('data/lesson-end-recall.js');
    okNew(vl.includes('const FOCUS_REQUIRED_FROM="2026-10-18 18:00";')&&vl.includes('"LESSON_FOCUS_MISSING"')&&vl.includes('"LESSON_FOCUS_WORD"')&&vl.includes('"LESSON_FOCUS_PATTERN"'),'validator requires lesson_focus from 2026-10-19 with words and pattern examples taken from the lesson');
    okNew(/function focusData\(x\)/.test(hv)&&hv.includes('focusCardHtml(x,f)')&&hv.includes('rememberFocus(x,f)'),'lesson page shows 今天的重点 only when the lesson carries lesson_focus');
    okNew(/function focusSet\(\)/.test(rc)&&(rc.includes("const mastered=blockedSet(),yesterday=shift(date,-1);")||process.env.GUARD_BASELINE_TREE==='1'&&rc.includes("const mastered=masteredSet(),yesterday=shift(date,-1);"))&&rc.includes('if(todayResult(word,now))return false;'),'focus words only reorder lesson-end recall; eligibility and first-attempt-wins unchanged');
  }

  // 2026-10-16 (REGRESSION-GUARD §29): optional structured review cards; the page falls back to the three strings.
  {
    // Code checks for this PR's own change; the preflight also runs this guard on the pinned base tree, which predates it.
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const hv=read('data/history-v2.js'),vl=read('.github/scripts/validate-lesson-candidate.js');
    okNew(/function reviewCardsHtml\(rc,vocab\)/.test(hv)&&hv.includes("const rc=reviewCardsHtml(x.review_cards,x.vocab);if(rc)h+=sec(no++,'复习',rc);else if(x.review?.length)"),'AM page shows review_cards when present and falls back to the review strings');
    okNew(vl.includes('if(lesson.review_cards!==undefined){')&&vl.includes('"AM_REVIEW_CARDS_ANSWER"')&&vl.includes('Three final review points required'),'validator keeps the 3 review strings required and checks review_cards only when present');
  }
  // 2026-10-16 (REGRESSION-GUARD §28): review points are shown through the display-only readable renderer.
  {
    const hv=read('data/history-v2.js'),lt=read('data/daily-light-test.js');
    ok(/window\.reviewReadableHtml=function\(raw,vocab\)/.test(hv)&&hv.includes("h+=sec(no++,'复习',x.review.map(r=>window.reviewReadableHtml(")&&lt.includes('window.reviewReadableHtml(t,x.vocab)'),'AM review and PM final review use the readable renderer (display only)');
  }

  // 2026-10-14: the three scheduled tasks' full instructions live in docs/tasks/ (the task prompts only bootstrap).
  // These markers stop a later edit from silently dropping a contract piece (see REGRESSION-GUARD §2.A and §20).
  {
    const taskOk=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const doc=p=>fs.existsSync(rel(p))?read(p):'';
    const need=(name,text,markers)=>{
      const missing=markers.filter(m=>!text.includes(m));
      taskOk(text.length>0&&missing.length===0,'task runbook '+name+' keeps its required markers'+(missing.length?' (missing: '+missing.join(' | ')+')':''));
    };
    need('COMMON',doc('docs/tasks/COMMON.md'),['docs/tasks/AM-LESSON.md','docs/tasks/PM-LESSON.md','docs/tasks/EXTENSIVE-READING.md','TZ=Asia/Jakarta date +%F','REST','一次性 push','force push','不自己合并','LESSON_V4_FALLBACK','SendUserFile','PushNotification','不得禁用','未实际运行的检查不得声称通过']);
    need('AM',doc('docs/tasks/AM-LESSON.md'),['lesson_focus','2026-10-18 晚课起每节必填','逐字取自本课','LESSON_FOCUS_PATTERN','标题双语','印尼语标题 · 中文标题','review_cards','AM_REVIEW_CARDS_INVALID','现行课程不得删除必填的 review_cards','docs/tasks/COMMON.md','lesson-release-D-am','data/daily/D-am.json','AUTO_PUBLISH_LESSON=1','rank-review-candidates.js --date D --session am','validate-lesson-candidate.js','plan-lesson-publication.js','regression-guard.js','check-collocations.js','docs/LESSON-QUALITY.md','docs/LESSON-JSON-SCHEMA.md','docs/LESSON-RECOVERY.md','dont-first','5–7 张','review_vocab','cycle_vocab','exposure_ledger','natural_recurrence','check-recurrence.js --candidate data/daily/D-am.json','review_groups','RELEASE_PREFLIGHT','LESSON_RELEASE_PUBLISHED','VERIFIED_COMPLETE','全课跨句逻辑检查']);
    need('PM',doc('docs/tasks/PM-LESSON.md'),['lesson_focus','2026-10-18 晚课起每节必填','逐字取自本课','LESSON_FOCUS_PATTERN','标题双语','印尼语标题 · 中文标题','docs/tasks/COMMON.md','lesson-release-YYYY-MM-DD-pm','data/daily/D-pm.json','AUTO_PUBLISH_LESSON=1','rank-review-candidates.js --date YYYY-MM-DD --session pm','validate-lesson-candidate.js','plan-lesson-publication.js','regression-guard.js','check-collocations.js','docs/LESSON-QUALITY.md','docs/LESSON-JSON-SCHEMA.md','docs/LESSON-RECOVERY.md','4–6 张词卡','2 选择 + 1 填空 + 1 排序','不写 `review` 和 `self_check`','0 张 application 卡','今天08:00新学','今天08:00复习过的老词','exposure_ledger','natural_recurrence','check-recurrence.js --candidate data/daily/D-pm.json','review_groups','RELEASE_PREFLIGHT','LESSON_RELEASE_PUBLISHED','VERIFIED_COMPLETE','全课跨句逻辑检查']);
    need('EXTENSIVE-READING',doc('docs/tasks/EXTENSIVE-READING.md'),['docs/tasks/COMMON.md','extensive-reading-D','data/extensive-reading-candidate.json','AUTO_PUBLISH_EXTENSIVE_READING=1','reading-review.js --date D','publish-extensive-reading-candidate.js check','regression-guard.js','check-collocations.js','160–220','0–3 天','12–16','至少 4 个 tier=focus','term 必须逐字出现','不得生成第二篇']);
    // 2026-11-18: the next extensive-reading task must consider genuinely varied news topics.
    // Editorial diversity is a generator-side instruction, not a runtime writer or a rigid validator.
    const er=(rules.review_rotation&&rules.review_rotation.extensive_reading_recurrence)||{};
    const topics=er.topic_selection||{},readingDoc=doc('docs/tasks/EXTENSIVE-READING.md');
    const requiredGenres=['娱乐与人物','经济与商业','社会热点','科技与互联网','体育与赛事','趣闻与奇事'];
    taskOk(topics.enabled===true&&topics.effective_date==='2026-11-19'&&
      topics.shortlist_min>=4&&topics.shortlist_max>=topics.shortlist_min&&
      topics.min_shortlist_main_categories>=3&&
      topics.avoid_same_main_category_last_articles>=3&&
      requiredGenres.every(x=>(topics.broad_categories||[]).includes(x)&&readingDoc.includes(x))&&
      readingDoc.includes('最近 3 篇')&&readingDoc.includes('严肃新闻也可以写')&&
      readingDoc.includes('0–3 天')&&readingDoc.includes('12–16'),
      'extensive reading rotates verified entertainment/economy/society/technology/sports/human-interest news without weakening source freshness or vocabulary coverage');
    // 2026-10-15: the natural-recurrence minimum is a generator-side gate; it must not be loosened silently.
    const nrc=(rules.review_rotation&&rules.review_rotation.natural_recurrence)||{};
    const datePhase=require('./review-phase'),activePhase=datePhase.load();
    taskOk(datePhase.recurrenceMin(activePhase,'2026-12-29','am')===6&&datePhase.recurrenceMin(activePhase,'2026-12-29','pm')===6,'current recurrence gate: 6 in both sessions, historical defaults checked separately');
    taskOk(!rules.rules.some(s=>/handoff状态|合法dont候选达到10个|3-4个默认|无论active或mastered，已教词都可进入runtime.listening_focus_pool/.test(s)),'active pool rules no longer describe retired handoff, quota or listening eligibility');
    taskOk(Number(nrc.min_per_lesson&&nrc.min_per_lesson.am)>=10&&Number(nrc.min_per_lesson&&nrc.min_per_lesson.pm)>=15&&Number(nrc.list_size)>=30&&fs.existsSync(rel('.github/scripts/check-recurrence.js')),
      'historical natural recurrence defaults: AM >= 10, PM >= 15; date-effective phase overrides checked separately');
    // 2026-10-15 (user decision): review window doubled (rotation 160) and same-root review groups.
    const rpr=(rules.review_rotation&&rules.review_rotation.review_pool_rotation)||{},rg=(rules.review_rotation&&rules.review_rotation.review_groups)||{};
    if(process.env.GUARD_BASELINE_TREE!=='1')taskOk(rpr.complete_eligibility===true&&runtime.review_pool.length===runtime.stats.review_pool_total_full&&runtime.recurrence_pool.length===0,'all active taught words share one complete review and recurrence eligibility set');
    taskOk(rg.enabled===true&&/review_groups:reviewGroups/.test(read('.github/scripts/review-rotation.js'))&&/evaluateGroup/.test(read('.github/scripts/check-recurrence.js')),'same-root review groups: ranker outputs them and check-recurrence enforces one when available');
  }

  // §34: optional, ephemeral deep teaching; old courses keep the legacy flow.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const exists=fs.existsSync(rel('data/deep-teach.js'));
    const dt=exists?read('data/deep-teach.js'):'';
    okNew(exists&&/data\/deep-teach\.js\?v=[^"']+/.test(indexHtml)&&!/<script\s+src="data\/deep-teach\.js/.test(indexHtml),'deep teach exists and is loaded on demand with a manual cache version');
    okNew(!/localStorage|sessionStorage|indexedDB|recordLessonWrong|markMastered|indo_lesson_recall_v1|indo_automation_training_state_v1|WeaknessPool|LessonRecall|TrainingSync/.test(dt),'deep teach does not write learning, recall, training, mastery or preference records');
    okNew(dt.includes("mode:'none'")&&!dt.includes('GuidedLesson.open')&&dt.includes('revealStarts')&&dt.includes('selectTeach'),'deep teach: no usable teaching data → no start button (old 带学 paused 2026-10-19)');
    okNew(read('data/history-v2.js').includes('class="lfStart" hidden data-guided-start='),'the 带学 start button is rendered hidden and only revealed when teaching data exists');
    const dir=rel('data/teach');
    const files=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.json')):[];
    okNew(files.length>0&&files.every(f=>/^\d{4}-\d{2}-\d{2}-(am|pm)\.json$/.test(f)&&fs.existsSync(rel('data/daily/'+f))),'every pilot teach sidecar has a corresponding daily lesson');

    // §36 (2026-10-21, user decision): deep-teach is written for every lesson and published through teach_release.
    const swf=read('.github/workflows/sync-daily-vocab.yml'),tr=(swf.split('\n  teach_release:')[1]||'').split('\n  sync:')[0];
    okNew(tr.includes("startsWith(github.head_ref, 'teach-')")&&tr.includes('AUTO_PUBLISH_TEACH=1')&&/\^teach-\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}-\(am\|pm\)\$/.test(tr),'teach_release is gated on branch teach-D-am|pm, same repo/owner and the AUTO_PUBLISH_TEACH=1 marker');
    okNew(tr.includes('Unexpected deep-teach PR paths')&&tr.includes('Lesson not published')&&tr.includes('Deep-teach already published')&&tr.includes('git worktree add --detach "$trusted" origin/main')&&tr.includes('check-teach.js'),'teach_release: one file only, waits for the lesson on main, never overwrites, validates with trusted main scripts');
    okNew(/group: teach-release-/.test(tr)&&!/learning-data-write/.test(tr)&&!/lesson_release|daily-vocab-data|learning-runtime/.test(tr.replace(/#[^\n]*/g,'')),'teach_release has its own concurrency group and touches no learning data');
    okNew(swf.includes("!startsWith(github.head_ref, 'teach-')")&&swf.includes("- 'data/teach/*.json'"),'teach PRs wake the workflow and skip the generic preflight');
    const dtDoc=fs.existsSync(rel('docs/tasks/DEEP-TEACH.md'))?read('docs/tasks/DEEP-TEACH.md'):'';
    okNew(['teach-D-am','check-teach.js','不得影响','历史深讲说明','禁止生成'].every(m=>dtDoc.includes(m))&&fs.existsSync(rel('docs/archive/2026-12-29-before-rule-consolidation/DEEP-TEACH.md'))&&tr.includes('2026-11-11')&&read('docs/tasks/COMMON.md').includes('docs/tasks/DEEP-TEACH.md')&&read('docs/tasks/AM-LESSON.md').includes('docs/tasks/DEEP-TEACH.md')&&read('docs/tasks/PM-LESSON.md').includes('docs/tasks/DEEP-TEACH.md'),'historical deep-teach format remains available; current runbooks reference it only as history');
    // §49 (2026-11-10, user decision): deep-teach is cancelled for both lessons; runbooks must say so.
    okNew(dtDoc.includes('2026-11-10 用户决定：早课、晚课的深讲（带学）全部取消')&&['docs/tasks/COMMON.md','docs/tasks/AM-LESSON.md','docs/tasks/PM-LESSON.md'].every(f=>/深讲[^\n]*2026-11-10[^\n]*取消|2026-11-10[^\n]*深讲[^\n]*取消/.test(read(f))),'deep-teach is cancelled (2026-11-10): DEEP-TEACH, COMMON and both lesson runbooks say not to write it');
    okNew(read('docs/LESSON-QUALITY.md').includes('晚课换场景'),'LESSON-QUALITY keeps the PM different-scene rule');
    // §37 (2026-10-22 review): natural reading, non-absolute contrasts, quiz stems without the answer's Chinese, no system words.
    const lq=read('docs/LESSON-QUALITY.md'),vlc=read('.github/scripts/validate-lesson-candidate.js');
    okNew(['只把自然放得进去的词写进阅读','情节合理性检查','近义辨析不绝对化','题干不给答案的中文','至少 1 道是完整情境判断','不让系统用语出现在课程里'].every(m=>lq.includes(m)),'LESSON-QUALITY keeps the 2026-10-22 review rules');
    okNew(vlc.includes('"LEARNER_JARGON"')&&vlc.includes('const JARGON_FROM="2026-10-23"')&&read('.github/scripts/validate-teach.js').includes('TEACH_JARGON'),'validators refuse internal system words in lessons (from 2026-10-23) and deep-teach files');
    // §38 (2026-10-25, user-approved phase 1): observation only. The ability panel is read-only and the goal suggestions
    // are read by nothing that selects words, schedules reviews, judges mastery or generates/publishes content.
    const obs=fs.existsSync(rel('data/ability-observation.js'))?read('data/ability-observation.js'):'';
    okNew(obs.length>0&&!/setItem|removeItem|recordLessonWrong|markMastered|markWeak|removeReasons|recordPractice|markAnswer|requestVerification|\.round\(/.test(obs)&&indexHtml.includes('data/ability-observation.js?v='),'ability observation panel exists, is loaded, and writes nothing');
    const consumers=['.github/scripts/build-learning-runtime.js','.github/scripts/rank-review-candidates.js','.github/scripts/review-rotation.js','.github/scripts/validate-lesson-candidate.js','.github/scripts/plan-lesson-publication.js','.github/scripts/build-lesson-context.js','.github/scripts/reading-review.js','.github/scripts/check-recurrence.js','.github/scripts/publish-extensive-reading-candidate.js','data/vocab-study-coach.js','data/automation-training.js','data/home-learning-upgrade-v2.js','data/listening-word-training.js','data/lesson-end-recall.js','data/weakness-pool.js','docs/tasks/AM-LESSON.md','docs/tasks/PM-LESSON.md','docs/tasks/EXTENSIVE-READING.md','docs/tasks/DEEP-TEACH.md','docs/tasks/COMMON.md'];
    const leak=consumers.filter(f=>fs.existsSync(rel(f))&&/vocab-goals/.test(read(f)));
    okNew(leak.length===0,'goal suggestions are not read by selection, scheduling, mastery or generation'+(leak.length?' (found in: '+leak.join(', ')+')':''));
    // §39 (2026-10-25, user decision): review-phase rules staged dormant behind data/review-phase.json.
    const rpSw=(()=>{try{return readJSON('data/review-phase.json')}catch(e){return null}})(),rpThemes=(()=>{try{return readJSON('data/themes.json')}catch(e){return null}})();
    const isDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d||''));
    okNew(rpSw&&typeof rpSw.active==='boolean'&&(rpSw.active===false||(isDate(rpSw.activated_at)&&isDate(rpSw.theme_start_date)&&new Date(rpSw.theme_start_date+'T00:00:00Z').getUTCDay()===1)),'review-phase switch: boolean active; when on, activated_at and a Monday theme_start_date');
    okNew(rpThemes&&Array.isArray(rpThemes.themes)&&rpThemes.themes.length>=14&&new Set(rpThemes.themes.map(x=>x&&x.id)).size===rpThemes.themes.length&&rpThemes.themes.every(x=>x&&x.id&&x.cn&&Array.isArray(x.scenes)&&x.scenes.length>=2),'theme table: at least 14 distinct themes, each with scenes');
    okNew(rpThemes&&Array.isArray(rpThemes.themes)&&rpThemes.themes.every(x=>Array.isArray(x.functions)&&x.functions.length>=2&&x.functions.length<=3&&new Set(x.functions.map(f=>f&&f.id)).size===x.functions.length&&x.functions.every(f=>f&&f.id&&f.cn&&Array.isArray(f.frames)&&f.frames.length>=2&&f.frames.length<=3&&f.frames.every(fr=>fr&&String(fr.id).includes('…')&&fr.cn))),'theme table: every week has 2-3 communication functions with 2-3 frames each');
    okNew(['本周交流动作','"kind": "challenge"','至少 1 个必须逐字是本周的某个句型'].every(m=>fs.existsSync(rel('docs/tasks/REVIEW-PHASE.md'))&&read('docs/tasks/REVIEW-PHASE.md').includes(m))&&read('.github/scripts/validate-lesson-candidate.js').includes('"PHASE_FUNCTION_MISSING"')&&read('.github/scripts/validate-lesson-candidate.js').includes('"PHASE_WEEKLY_CHALLENGE"'),'weekly functions and the Sunday challenge are written down and checked (only while the phase is on)');
    const rpDoc=fs.existsSync(rel('docs/tasks/REVIEW-PHASE.md'))?read('docs/tasks/REVIEW-PHASE.md'):'';
    okNew(['"active": false','忽略本说明书','七、启用步骤','八、停用','不重置、不覆盖'].every(m=>rpDoc.includes(m)),'REVIEW-PHASE.md: switch first, activation steps, rollback, no data reset');
    okNew(['AM-LESSON.md','PM-LESSON.md'].every(f=>{const t=read('docs/tasks/'+f);return t.includes('review-phase.js --date D')&&t.includes('active=false')&&t.includes('docs/tasks/REVIEW-PHASE.md')}),'AM/PM runbooks read REVIEW-PHASE.md only when the switch is on');
    const rpJs=fs.existsSync(rel('.github/scripts/review-phase.js'))?read('.github/scripts/review-phase.js'):'';
    okNew(/function goals\([^)]*\)\{\s*const empty=[^;]+;\s*if\(!on\(phase,date\)\)return empty;/.test(rpJs)&&!rpJs.includes('vocab-goals-suggested'),'confirmed goals are read only while the phase is on; suggestions never');
    okNew(['validate-lesson-candidate.js','rank-review-candidates.js','build-lesson-context.js'].every(f=>/require\('\.\/review-phase'\)/.test(read('.github/scripts/'+f))),'validator, ranking and context use the shared review-phase switch');
    // §40 (2026-10-25, profile redesign step A, user-approved): word diagnosis is a pure read-only function. It must not
    // write storage, and nothing that selects words, schedules reviews, judges mastery or generates content may read it.
    const wd=fs.existsSync(rel('data/word-diagnosis.js'))?read('data/word-diagnosis.js'):'';
    okNew(wd.length>0&&!/setItem|removeItem|localStorage\.|recordLessonWrong|markMastered|markWeak|removeReasons|recordPractice|markAnswer|requestVerification|MutationObserver|fetch\(/.test(wd),'word diagnosis exists and is read-only (no storage writes, no observers, no network)');
    const wdConsumers=[...(consumers),'data/vocab-study-coach.js','data/weakness-pool.js','data/automation-training.js','data/listening-word-training.js','data/home-learning-upgrade-v2.js','data/training-sync-client.js'];
    const wdLeak=wdConsumers.filter(f=>fs.existsSync(rel(f))&&/word-diagnosis|WordDiagnosis/.test(read(f)));
    okNew(wdLeak.length===0,'word diagnosis is not read by selection, scheduling, mastery, training or generation scripts'+(wdLeak.length?' (found in: '+wdLeak.join(', ')+')':''));
    // §41 (2026-10-25, profile redesign step B1): the home card and detail section come from word-diagnosis-ui.js (pure builders, read-only).
    const wdui=fs.existsSync(rel('data/word-diagnosis-ui.js'))?read('data/word-diagnosis-ui.js'):'';
    okNew(wdui.length>0&&!/setItem|removeItem|localStorage\.(set|remove|clear)|MutationObserver|fetch\(|XMLHttpRequest/.test(wdui),'word diagnosis UI exists and is read-only (no storage writes, no observers, no network)');
    okNew(/word-diagnosis\.js\?v=[^"]+"><\/script>\s*<script src="data\/word-diagnosis-ui\.js\?v=[^"]+"><\/script>\s*<script src="data\/vocab-profile-ui\.js/.test(indexHtml),'profile manifest lists diagnosis modules before the profile UI');
    const vpui=read('data/vocab-profile-ui.js');
    okNew(vpui.includes('WordDiagnosisUI.detail(data)')&&vpui.includes('function detailVisible()')&&vpui.includes('if(!detailVisible())return;')&&!vpui.includes('function renderHomeCard('),'diagnosis remains on the profile detail page; homepage does not compute or render it');
    okNew(!vpui.includes('planSummary')&&vpui.includes('if(detailVisible())renderDetail()')&&!read('data/vocab-study-coach.js').includes('dailySession'),'no homepage plan computation; profile only renders when visible');
    // §42 (2026-10-25, step B2): word page diagnosis block, task-row tags (home tag only while the home page is visible), "掌握后又答错" naming.
    okNew(vpui.includes('WordDiagnosisUI.word(detail.word)')&&read('data/word-diagnosis.js').includes("forgetting:'掌握后又答错'")&&!/forgetting:'反复遗忘'/.test(read('data/word-diagnosis.js')+read('data/word-diagnosis-ui.js')),'word page shows the diagnosis block, and the diagnosis never reuses the weekly report\'s name 反复遗忘');
  }


  // 2026-11-05: the user-marked unfamiliar words can enter regular AM/PM new cards.
  // Pinned historical baseline trees lack this source; never assert the future rule there.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(typeof rules.runtime.unfamiliar_lesson_pool==='string'&&rules.runtime.unfamiliar_lesson_pool.includes('unfamiliar_new_pool'),
      'regular AM/PM new-word pool includes opted-in unfamiliar words in secondary phase');
    const builder=read('.github/scripts/build-learning-runtime.js');
    ok(builder.includes("require('./unfamiliar-lesson-pool')")&&builder.includes("unfamiliar_new_pool:")&&builder.includes("unfamiliar_new_pool_total_full:"),
      'runtime builder exposes explicitly filtered unfamiliar first-learning pool');
    try{require('./test-unfamiliar-lesson-pool').run();ok(true,'unfamiliar learning eligibility tests')}
    catch(e){ok(false,'unfamiliar learning eligibility tests: '+e.message)}
  }

  // 2026-11-22: the Sunday PM weekly quiz is labelled on the page and grows to 4+3+2 from weekly_test_size.from.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const lt2=read('data/daily-light-test.js'),rp2=JSON.parse(read('data/review-phase.json')),RPx=require('./review-phase');
    ok(lt2.includes("'📝 本周小测'")&&lt2.includes('dailyWeekWords')&&lt2.includes("'🎤 开口挑战'")&&lt2.includes('dailyChallengePatch')&&lt2.includes("r.kind==='challenge'"),
      'lesson page labels the Sunday weekly quiz (week words) and the open-speaking challenge separately');
    const ws=rp2.weekly_test_size,sh=RPx.pmTestShape(rp2,'2026-11-29'),sh0=RPx.pmTestShape(rp2,'2026-11-22'),sh1=RPx.pmTestShape(rp2,'2026-11-30');
    ok(ws&&ws.from==='2026-11-29'&&sh.choice===4&&sh.fill===3&&sh.order===2&&sh0.choice===3&&sh0.order===1&&sh1.choice===3&&sh1.fill===2,
      'weekly test is 4+3+2 only on review-phase Sundays from 2026-11-29; other PMs stay 3+2+1');
    ok(read('.github/scripts/validate-lesson-candidate.js').includes('const TS=RP.pmTestShape(phase,date,themes);'),'validator uses the Sunday weekly-test shape');
  }

  // 2026-11-21: user-approved theme-week words enter new_pool a couple at a time (data/theme-words.json).
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    ok(typeof rules.runtime.theme_word_pool==='string'&&rules.runtime.theme_word_pool.includes('theme_new_pool'),
      'learning rules document the bounded theme new-word pool');
    const builderT=read('.github/scripts/build-learning-runtime.js');
    ok(builderT.includes("require('./theme-word-pool')")&&builderT.includes('theme_new_pool:')&&builderT.includes('themeReviewExposed'),
      'runtime builder releases theme words a few at a time and reviews taught ones');
    try{require('./test-theme-word-pool').run();ok(true,'theme new-word eligibility tests')}
    catch(e){ok(false,'theme new-word eligibility tests: '+e.message)}
  }

  // 2026-11-04: the three highlighted lesson_focus words rotate independently of core review.
  // In a pinned old-main baseline tree, the new helper/test does not exist yet.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const cfg=rules.lesson_focus_rotation||{};
    ok(cfg.enabled===true&&cfg.effective_date==='2026-11-04'&&cfg.cooldown_hours===72&&cfg.window_days===7&&cfg.max_prior_focus===2,
      'focus highlight cooldown is configured for 72 hours / two in seven days from 2026-11-04');
    ok(cfg.am_new_first_from==='2026-11-05'&&/新词/.test(String(cfg.am_new_first_rule||''))&&/cycle_vocab/.test(String(cfg.am_cycle_fallback||'')),
      'AM focus highlights must be newly taught words from 2026-11-05, then review-cycle fallback');
    ok(read('docs/tasks/AM-LESSON.md').includes('AM_FOCUS_NEW_REQUIRED')&&read('docs/tasks/AM-LESSON.md').includes('AM_FOCUS_CYCLE_REQUIRED'),
      'AM generation runbook explicitly guards three focus words from old reviews');
    const validator=read('.github/scripts/validate-lesson-candidate.js');
    ok(validator.includes("require('./lesson-focus-rotation')")&&validator.includes('checkFocus({lesson,reviewHistory,runtime,config:rules.lesson_focus_rotation})'),
      'candidate validator applies focus cooldown to published seven-day lesson history');
    ok(['docs/tasks/AM-LESSON.md','docs/tasks/PM-LESSON.md'].every(p=>read(p).includes('LESSON_FOCUS_COOLDOWN')&&read(p).includes('2026-11-04')),
      'both course runbooks explain focus cooldown and exception handling');
    try{
      require('./test-lesson-focus-rotation').run();
      ok(true,'lesson focus cooldown unit tests (real error, stale error, fallback, history)');
    }catch(e){ok(false,'lesson focus cooldown unit tests: '+e.message)}
  }


  // 2026-12-07 (REGRESSION-GUARD §63): site review fixes, display only.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const hv=read('data/history-v2.js'),pol=read('data/daily-ui-polish.js'),idx=read('index.html'),css=read('data/daily-width-fix.css');
    const quick=read('data/home-learning-upgrade-v2.js'),auto=read('data/automation-training.js');
    okNew(!pol.includes('installDailyFallback()')&&hv.includes('const want=')&&/function fallbackNotice\(want,d,s\)/.test(hv)&&hv.includes('if(d!==want)h+=fallbackNotice(want,d,s);'),
      'lesson page says when today\'s lesson is not out yet and an earlier one is shown');
    okNew(!hv.includes('if(x.source_note)h+='),'internal source_note is not shown on lesson pages');
    okNew(hv.includes('x.additional_lessons.forEach(')&&/function pickerOptions\(a,d,s\)/.test(hv)&&hv.includes('<optgroup label=')&&hv.includes("' · 早期记录'"),
      'same-date extra lessons are shown; date picker is grouped by month, newest first, early records marked');
    okNew(idx.includes('<div id="dailyBody"><div class="loading">加载中…</div></div>')&&idx.includes('<div id="readingBody"><div class="loading">读取中…</div></div>')&&!idx.includes('id="dailyBody" class="loading"'),
      'lesson containers do not keep the .loading padding after content loads');
    okNew(/@media \(max-width:520px\)\{\s*#extensive>\.card\{padding:14px 10px!important\}/.test(css),'extensive reading uses narrower padding on phones');
    okNew(read(fs.existsSync(rel('data/training-maintenance.js'))?'data/training-maintenance.js':'data/home-learning-upgrade-v2.js').includes('window.cnPromptWithoutWord=cnPromptWithoutWord;')&&quick.includes('esc(cnPromptWithoutWord(x.cn,x.word))')&&auto.includes('function promptCn(item,word)')&&!auto.includes("esc(item.cn||'')"),
      'Chinese prompts in quick practice and automation training hide the answer word');
    if(process.env.GUARD_BASELINE_TREE!=='1'){
      try{
        const vm=require('vm');const ctx={window:{}};vm.createContext(ctx);
        const shared=read('data/training-maintenance.js'),start=shared.indexOf('function cnPromptWithoutWord('),end=shared.indexOf('window.cnPromptWithoutWord=cnPromptWithoutWord;');
        vm.runInContext(shared.slice(start,end)+';window.f=cnPromptWithoutWord;',ctx);
        const f=ctx.window.f;
        ok(f('奉献；服务；尽心履责，常见于 kerja bakti','bakti')==='奉献；服务；尽心履责'&&f('国家医保（BPJS Kesehatan）','BPJS')==='国家医保'&&f('以及；（baik…maupun…）……和……都','maupun')==='以及；……和……都'&&f('打扰','ganggu')==='打扰'&&f('robot 机器人','bot')==='robot 机器人',
          'cnPromptWithoutWord removes only the clause or bracket that contains the answer');
      }catch(e){ok(false,'cnPromptWithoutWord behaviour: '+e.message)}
    }
  }


  // 2026-12-07 (REGRESSION-GUARD §64): second batch of site review fixes.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const hv=read('data/history-v2.js'),idx=read('index.html'),quick=read('data/home-learning-upgrade-v2.js'),auto=read('data/automation-training.js');
    const coach=read('data/vocab-study-coach.js'),ren=read('data/vocab-unified-renderer-20260917.js'),lq=read('docs/LESSON-QUALITY.md');
    okNew(/function quizOrder\(q\)/.test(hv)&&/function quizExplain\(e,ord\)/.test(hv)&&hv.includes('ord=quizOrder(q),ex=quizExplain(q.explain||\'\',ord)'),
      'AM reading questions show options in a fixed shuffled order and rename letters in the explanation');
    okNew(lq.includes('读懂本集的理解题不能靠“挑最长的、挑照抄原文的”猜对'),'lesson quality checklist forbids longest / copied-text answers in reading questions');
    okNew(auto.includes('pickDistractors:pickDistractors}')&&quick.includes('window.AutomationTraining.pickDistractors')&&quick.includes('sameRoot&&sh>=1'),
      'quick practice uses the automation distractor picker and skips near-synonyms');
    okNew(idx.includes('<p>短文 · 词汇 · 核心表达 · 辨析 · 复习</p>')&&idx.includes('<p>对话 · 藏台词 · 地道表达 · 辨析 · 测试</p>'),'home lesson cards describe the current AM / PM sections');
    okNew(!/主动提取|延迟验证|跨日验证|视觉识别|剩余到期|到期词/.test(idx+quick+auto+read('data/vocab-profile-ui.js')+coach+read('data/listening-word-training.js'))&&idx.includes('<span>还没测过</span>'),
      'visible training wording is plain (no 主动提取 / 跨日验证 / 到期词 jargon)');
    okNew(ren.includes('<details class="vocabUnifiedMoreBox"><summary>更多</summary>')&&ren.includes('vocabUnifiedMark(\\\'know\\\')'),'word card shows 会了/模糊/不会 and keeps 不再训练 under 更多');
    okNew(/const STALE=\{quick:\{cap:4,days:30\}\}/.test(coach)&&coach.includes('stalePicks(mode,rows,picks,now,cfg.page-picks.size-4)'),'quick practice reserves first-page places for words longest without a lesson');
    if(process.env.GUARD_BASELINE_TREE!=='1'){
      try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-vocab-study-coach.js')],{stdio:'pipe'});ok(true,'study coach tests incl. stale-word reservation')}
      catch(e){ok(false,'study coach tests: '+String(e.stderr||e.message).slice(0,300))}
    }
  }


  // 2026-12-11: compact profile link in the training header, preserving the phone tile layout.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;const idx=read('index.html');
    const m=idx.indexOf('compact PHONE home only (<=760px)'),blk=m>0?idx.slice(m,idx.indexOf('</style>',m)):'';
    okNew(m>0&&blk.includes('#home.active{display:flex;flex-direction:column}')&&blk.includes('#home .homePracticeHeader{order:2')&&blk.includes('#home .homeShortcuts{order:3;grid-template-columns:repeat(3,minmax(0,1fr))')&&blk.includes('#home #homeModules{order:6;grid-template-columns:repeat(3,minmax(0,1fr))'),
      'phone home order: lessons, training header with profile, three practice buttons, 3-column tool tiles');
    okNew(blk.startsWith('compact PHONE home only (<=760px)')&&blk.includes('@media(max-width:760px){')&&!blk.includes('@media(min-width:'),'compact home rules are phone-only (max-width:760px)');
    okNew(blk.includes('#home .homePracticeHeader #openVocabProfile{min-height:36px')&&idx.includes('id="openVocabProfile" onclick="openVocabProfileDetail(\'week\')"'),'phone profile entry stays compact and opens the existing detail route');
    okNew(blk.includes('#home .homeShortcuts .listenQuickRight')&&blk.includes('#home .modules>.module p,#home .modules>.module .tag{display:none!important}'),'phone training and tool cards retain their compact presentation');
  }


  // 2026-12-07 (REGRESSION-GUARD §66): third batch of site review fixes.
  {
    const okNew=process.env.GUARD_BASELINE_TREE==='1'?()=>{}:ok;
    const hv=read('data/history-v2.js'),lw=read('data/listening-word-training.js'),tsc=read('data/training-sync-client.js'),wk=read('cloudflare/weakness-sync-worker.js');
    okNew(lw.includes('soundSimilarity(item.word,x.word)')&&/function cnSet\(t\)/.test(lw)&&lw.includes('if(picked.length<2&&ok(o.x))picked.push(o.x)'),'listening drill takes up to 2 wrong options from similar-sounding words');
    okNew(hv.includes('<div class="dlgFold">')&&hv.includes('window.dlgFoldAll=function(btn)')&&hv.includes('.dlgFold:not(.showCn) .dailyFixItem:not(.cnOpen)>.dailyFixCnLine{display:none}')&&hv.includes('class="dailyFixId dfSentId"><b>${esc2(l.speaker'),
      'evening dialogue folds the Chinese (per line + show all); the Indonesian line stays a dfSentId for word lookup');
    okNew(hv.includes('class="secJumpBtn" onclick="secJumpToggle(this)"')&&hv.includes('window.secJumpToggle=function(btn)')&&hv.includes("document.querySelectorAll('#dailyBody h3')"),'lesson pages have a 目录 button listing the sections on the page');
    okNew(!hv.includes('备用 V2 · 正式早课')&&!hv.includes('ChatGPT · 临时加课')&&!read('data/vocab-profile-ui.js').includes('网站快照'),'no developer wording on the 10-02 lesson tabs or the profile page');
    okNew(wk.includes("const TRAIN_FIELDS={quick:'last',listen:'last_at',auto:'last_at',done:'at'};")&&wk.includes('if(!t.modes.done)t.modes.done={};')&&tsc.includes('const DONE_RE=/^done_(\\d{4}-\\d{2}-\\d{2}_(?:am|pm))$/;')&&tsc.includes('m.done_supported'),
      'lesson completion syncs through /training only after the Worker announces modes.done');
    okNew(read('cloudflare/WEAKNESS_SYNC_SETUP.md').includes('2026-12-07 更新：“我学完了”跨设备同步'),'Worker setup notes say a redeploy is needed for completion sync');
    if(process.env.GUARD_BASELINE_TREE!=='1'){
      try{require('child_process').execFileSync(process.execPath,[require('path').join(__dirname,'test-training-sync.js')],{stdio:'pipe'});ok(true,'training sync tests: older/missing records, legacy batch limits, completion, bounded retries and backup recovery')}
      catch(e){ok(false,'training sync tests: '+String(e.stderr||e.message).slice(0,300))}
    }
  }

  // 2026-12-10 phase two: inert profile manifest plus shared retryable script loading.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const profileTemplate=indexHtml.match(/<template id="profileModuleScripts">([\s\S]*?)<\/template>/);
    const profileScripts=[...(profileTemplate?.[1]||'').matchAll(/<script\s+src="([^"]+)"><\/script>/g)].map(m=>m[1].split('?')[0]);
    const expectedProfile=['data/weekly-memory-report.js','data/ability-observation.js','data/word-diagnosis.js','data/word-diagnosis-ui.js','data/vocab-profile-ui.js'];
    const eager=indexHtml.replace(/<template\b[^>]*>[\s\S]*?<\/template>/g,'');
    ok(JSON.stringify(profileScripts)===JSON.stringify(expectedProfile)&&expectedProfile.every(f=>!eager.includes('<script src="'+f+'?')),'all five profile scripts are inert on home and retain manifest dependency order');
    ok(eager.includes('id="vocabProfileDetail"')&&eager.includes('id="vpDetailBody"')&&eager.includes('data/site-resource-loader.js?v='),'static profile route and shared loader are available before history restore');
    const bankTemplate=indexHtml.match(/<template id="vocabBankScripts">([\s\S]*?)<\/template>/);
    const bankFiles=['data/daily-vocab-data.js','data/daily-vocab-examples.js'];
    ok(bankFiles.every(f=>bankTemplate?.[1].includes(f+'?')&&!eager.includes('<script src="'+f+'?')),'daily bank and example data must be absent from the eager homepage execution chain');
    ok(!indexHtml.includes('data/vocab-data.js'),'retired Top1000 base bank (EMBEDDED_DB) must not be referenced by index.html');
    const readingTemplate=indexHtml.match(/<template id="readingModuleScripts">([\s\S]*?)<\/template>/);
    const readingScripts=[...(readingTemplate?.[1]||'').matchAll(/<script\s+src="([^"]+)"><\/script>/g)].map(m=>m[1].split('?')[0]);
    ok(JSON.stringify(readingScripts)===JSON.stringify(['data/reading-sync.js','data/extensive-reading-history-ui.js'])&&readingScripts.every(f=>!eager.includes('<script src="'+f+'?')),'both reading UI scripts are inert until a reading route is opened');
    const listeningTemplate=indexHtml.match(/<template id="listeningModuleScripts">([\s\S]*?)<\/template>/);
    ok(listeningTemplate?.[1].includes('data/listening-word-training.js?v=')&&!eager.includes('<script src="data/listening-word-training.js?')&&read('data/site-resource-loader.js').includes('root.refreshListeningHomeCard=refreshListeningHomeCard'),'listening UI is inert; homepage badge reads the local counter independently');
    const trainingTemplate=indexHtml.match(/<template id="trainingModuleScripts">([\s\S]*?)<\/template>/);
    ok(['automation-training.js','weakness-paging-roots.js'].every(f=>trainingTemplate?.[1].includes('data/'+f+'?')&&!eager.includes('<script src="data/'+f+'?'))&&eager.includes('data/training-maintenance.js?v='),'automatic and weakness presentation are inert; data maintenance remains eager');
    ok(['history-layout.js','history-v2.js','daily-light-test.js','daily-ui-polish.js','daily-density-fix.js','lesson-answer-signal.js','lesson-recall-ui.js','home-learning-upgrade-v2.js','reading-word-lookup.js'].every(f=>!eager.includes('<script src="data/'+f+'?')&&indexHtml.includes('data/'+f+'?')),'course, quick and lookup UI all absent from home execution; retained in manifests');
    ok(!eager.includes('data/vocab-review-ui.js?')&&!eager.includes('data/listening-word-training.css?')&&indexHtml.includes('<link rel="icon" href="data:,">')&&indexHtml.includes('#statsBar{grid-template-columns:repeat(3,minmax(0,1fr))}'),'no retired review or listening training CSS on home; static three-column stats and favicon retained');
    const runtimeLoader=read('data/vocab-memory-feedback.js');
    ok(runtimeLoader.includes('window.ensureVocabCore=ensureVocabCore')&&runtimeLoader.includes('window.prepareVocabPage=prepareVocabPage')&&layout.includes("actual==='vocab'&&typeof window.prepareVocabPage"),'only vocabulary route starts presentation, and other consumers can request the shared core');
    ok(runtimeLoader.includes('window.ensureVocabRuntime=ensureVocabRuntime')&&!runtimeLoader.includes("await load('data/weakness-sync-client.js"),'vocabulary runtime and weakness synchronization have separate startup paths');
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/test-vocab-runtime-loading.js')],{stdio:'pipe'});ok(true,'vocabulary runtime coalescing, retry and independent sync failure tests pass')}catch(e){ok(false,'vocabulary runtime loading: '+String(e.stderr||e.message))}
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/test-site-resource-loader.js')],{stdio:'pipe'});ok(true,'lazy profile and reading routes, optional bank failure, quick distractor filter and version injection tests pass')}
    catch(e){ok(false,'site resource loader tests: '+String(e.stderr||e.message).slice(0,600))}
  }

  // 2026-12-27 (user-approved): full-pool confusable-word index, AM dynamic confusable_pair (replacing fixed output from 2026-12-28),
  // and PM interaction upgrades (learner-spoken shared pattern, intent/keywords practice, collapsed rewrite hints).
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const rp=JSON.parse(read('data/review-phase.json'));
    ok(rp&&rp.am_confusable&&rp.am_confusable.from==='2026-12-28'&&rp.pm_interact&&rp.pm_interact.from==='2026-12-28','review-phase.json enables am_confusable and pm_interact from 2026-12-28');
    // Boundary regression: neither the historical output requirement nor the new retirement rule may regress.
    const legacyOutput={task:'task',reference_answer:'answer',reference_cn:'中文'};
    ok(amOutputCanonical({output:legacyOutput},'2026-12-27')&&!amOutputCanonical({},'2026-12-27')&&
      !amOutputCanonical({output:{task:'task'}},'2026-12-27')&&amOutputCanonical({},'2026-12-28')&&
      amOutputCanonical({confusable_pair:{}},'2026-12-28')&&!amOutputCanonical({output:legacyOutput},'2026-12-28')&&
      !amOutputCanonical({output:null},'2026-12-28')&&amOutputCanonical({},'2026-12-29'),
      'AM fixed output is required before 2026-12-28 and forbidden from that date; omitted confusable_pair is valid');
    const cidx=JSON.parse(read('data/confusable-words-index.json'));
    ok(cidx&&cidx.stats&&cidx.stats.total_unique_pool>0&&cidx.stats.total_unique_pool<=((cidx.stats.source_counts?.seed_vocab??cidx.stats.source_counts?.master_977??0)+(cidx.stats.source_counts?.bipa_import??cidx.stats.source_counts?.secondary_191??0)+(cidx.stats.source_counts?.daily_taught??0))&&cidx.stats.source_counts&&cidx.stats.source_counts.bipa_catalog===undefined&&cidx.stats.by_type&&cidx.stats.by_type.look_sound>0&&cidx.stats.by_type.near_synonym>0&&cidx.stats.by_type.same_root>0&&cidx.stats.by_type.oral_standard>0,'confusable-words-index.json covers deduplicated original source+BIPA+taught pool (no untaught outside sources) and all 4 relation types');
    ok(!indexHtml.includes('confusable-words-index.json'),'homepage never loads confusable-words-index.json');
    const hv=read('data/history-v2.js'),dlt=read('data/daily-light-test.js');
    ok(hv.includes('function confusablePairHtml(')&&hv.includes("rec.status!=='mastered'")&&hv.includes('else if(x.output)')&&hv.includes('intent_cn')&&dlt.includes('dailyHintOpen'),'frontend renders confusable_pair without downgrading mastered words, preserves historical output, and supports PM intent/keywords & collapsed hints');
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/test-confusable-system.js')],{stdio:'pipe'});ok(true,'confusable index, ranker, AM/PM validator and miniprogram compatibility tests pass')}
    catch(e){ok(false,'confusable system tests: '+String(e.stderr||e.message).slice(0,600))}
  }

  // 2027-01-02 (curriculum upgrade): date-effective curriculum_v2 (from 2027-01-03) 5-module AM/PM structure,
  // natural_expressions replacing daily twist, PM quick confusable pair with same-day AM dedup, and 14-day simulation.
  if(process.env.GUARD_BASELINE_TREE!=='1'){
    const rp=JSON.parse(read('data/review-phase.json'));
    const hv=read('data/history-v2.js'),dlt=read('data/daily-light-test.js');
    const v2FromMatch=hv.match(/const V2_FROM='(\d{4}-\d{2}-\d{2})'/);
    ok(rp&&rp.curriculum_v2&&rp.curriculum_v2.from==='2027-01-03'&&v2FromMatch&&v2FromMatch[1]===rp.curriculum_v2.from,'review-phase.json enables curriculum_v2 from 2027-01-03 and frontend V2_FROM matches config');
    ok(hv.includes('function v2Card(')&&hv.includes('function fillQuizHtml(')&&hv.includes('window.amFillCheck=')&&hv.includes('b.dataset.label||')&&hv.includes('function v2CoreExpressionsHtml(')&&hv.includes('function naturalExpressionsHtml(')&&hv.includes('function confusablePairQuickHtml(')&&dlt.includes('!x.natural_expressions'),'frontend renders V2 5-module AM/PM layout, AM fill input, preserves V2 toggle label, and suppresses retired twist rewrite');
    ok(indexHtml.includes('短文 · 词汇 · 核心表达 · 辨析 · 复习')&&indexHtml.includes('对话 · 藏台词 · 地道表达 · 辨析 · 测试'),'homepage AM/PM descriptions match curriculum_v2 5-module structure');
    try{require('child_process').execFileSync(process.execPath,[rel('.github/scripts/test-curriculum-v2.js')],{stdio:'pipe'});ok(true,'curriculum_v2 date boundary, AM fill, confusable skip-reason, ledger, negative tests and history readability pass')}
    catch(e){ok(false,'curriculum_v2 tests: '+String(e.stderr||e.message).slice(0,600))}
  }

} catch (e) {
  failures.push('guard script crashed: ' + (e && e.stack ? e.stack : e));
}

console.log(`Regression guard: ${passes.length} passed, ${warnings.length} warning(s), ${failures.length} failure(s)`);
for(const p of passes) console.log('  PASS  ' + p);
for(const w of warnings) console.log('  WARN  ' + w);
for(const f of failures) console.error('  FAIL  ' + f);

if(failures.length){
  process.exit(1);
}
