#!/usr/bin/env node
'use strict';
/**
 * 2026-10-25 (user decision): the review-phase rules for the time after the new words run out are staged here,
 * DORMANT. The switch is data/review-phase.json. While `active` is not exactly true (or the lesson date is before
 * `activated_at`), every function below returns the current rules unchanged and reads no other file, so lessons,
 * validators, ranking and recurrence checks behave exactly as before. The learner says when to switch it on;
 * docs/tasks/REVIEW-PHASE.md (section 七) lists the activation steps.
 *
 *   node .github/scripts/review-phase.js --date D [--session am|pm]   prints what applies to that lesson
 */
const fs=require('fs'),path=require('path');
const REPO=path.resolve(__dirname,'..','..');
const FILE='data/review-phase.json',THEMES='data/themes.json',GOALS='data/vocab-goals.json';
// Historical contract retained for published lessons before 2026-11-04. pm_dialogue max 1e9 = no upper limit.
const LEGACY=Object.freeze({am_cards:[10,10],am_reading:[80,120],pm_core:[10,12],pm_new:[3,4],pm_review:[4,6],pm_review_cycle:[4,9],pm_application:[2,3],pm_dialogue:[4,1e9]});
const PM_FIVE_FROM='2026-11-04';
const PM_FIVE=Object.freeze({pm_core:[11,14],pm_new:[5,5]});
const ROLES=['core','core','core','variation','variation','transfer','weekly_test']; // Monday .. Sunday of a theme week
const DAY=86400000;
const validDate=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d||'')))return false;const at=new Date(d+'T00:00:00Z');return Number.isFinite(at.getTime())&&at.toISOString().slice(0,10)===d};
function readJson(root,f){try{return JSON.parse(fs.readFileSync(path.join(root,f),'utf8'))}catch(e){return null}}
/** A missing pre-activation historical snapshot can legitimately have no switch. Current tasks fail closed. */
function load(root=REPO,date){
 const p=readJson(root,FILE);
 const valid=p&&typeof p==='object'&&!Array.isArray(p)&&typeof p.active==='boolean'&&(!p.active||validActiveConfig(p,date||'2026-12-28'));
 if(valid)return p;
 if(fs.existsSync(path.join(root,FILE))||!date||date>='2026-11-16')throw Error('Invalid or missing review-phase configuration; do not fall back to historical course rules.');
 return {active:false};
}
/** True only when the learner switched the phase on and the lesson is on/after the activation date. */
function on(phase,date){return !!phase&&phase.active===true&&validDate(phase.activated_at)&&validDate(date)&&date>=phase.activated_at}
const pair=x=>Array.isArray(x)&&x.length===2&&x.every(n=>Number.isInteger(n)&&n>=0)&&x[0]<=x[1];
const positive=x=>Number.isInteger(x)&&x>0;
const nonnegative=x=>Number.isInteger(x)&&x>=0;
const testShape=x=>x&&['choice','fill','order'].every(k=>positive(x[k]));
function validActiveConfig(p,date){
 const c=p.counts;
 if(!validDate(p.activated_at)||!validDate(p.theme_start_date)||new Date(p.theme_start_date+'T00:00:00Z').getUTCDay()!==1||
   !c||!['am_cards','am_reading','pm_core','pm_new','pm_review','pm_application','pm_dialogue'].every(k=>pair(c[k]))||
   !positive(c.am_target)||!positive(c.pm_target)||!['am','pm'].every(k=>nonnegative(p.recurrence_min?.[k]))||
   typeof p.ranking?.skip_goal!=='string'||!Number.isFinite(p.ranking?.fast_bonus))return false;
 // Effective dates are historical contract boundaries, not duplicate numeric quotas.
 const required=(key,from,valid=()=>true)=>date<from||(p[key]&&validDate(p[key].from)&&p[key].from<=from&&valid(p[key]));
 return required('story','2026-11-17',s=>pair(s.reading))&&required('pm_slim','2026-11-17')&&
  ['am_slim','am_zh2id','pm_practice'].every(k=>required(k,'2026-11-18'))&&
  required('weekly_test_size','2026-11-29',testShape)&&
  required('pm_lite','2026-12-02',s=>s.counts&&['pm_core','pm_review','pm_application','pm_dialogue'].every(k=>pair(s.counts[k]))&&positive(s.counts.pm_target)&&pair(s.intro)&&['card_note_max','twist_task_max','explain_max'].every(k=>positive(s[k]))&&testShape(s.test)&&nonnegative(s.recurrence_min)&&(date<'2026-12-03'||validDate(s.am_pattern_from)&&s.am_pattern_from<='2026-12-03'))&&
  required('am_lite','2026-12-04',s=>['card_note_max','output_task_max','output_sentences'].every(k=>positive(s[k])))&&
  required('am_confusable','2026-12-28')&&required('pm_interact','2026-12-28')&&
  required('curriculum_v2','2027-01-03',s=>pair(s.am_reading)&&pair(s.am_paragraphs)&&positive(s.am_patterns)&&pair(s.am_pattern_examples)&&pair(s.am_quiz_word_target)&&positive(s.am_quiz_word_max)&&pair(s.pm_intro)&&pair(s.pm_dialogue)&&pair(s.pm_practice)&&positive(s.pm_practice_word_max)&&pair(s.pm_expression_options)&&positive(s.pm_expression_word_max)&&pair(s.confusable_am_words)&&pair(s.confusable_pm_words));
}
/** Date-aware card counts. Old published PM lessons keep their historical 3-4-new contract. */
function counts(phase,date){
  const out={};for(const k of Object.keys(LEGACY))out[k]=LEGACY[k].slice();
  if(String(date||'')>=PM_FIVE_FROM){for(const k of Object.keys(PM_FIVE))out[k]=PM_FIVE[k].slice()}
  if(!on(phase,date))return out;
  const c=phase.counts||{};
  for(const k of Object.keys(LEGACY))if(pair(c[k]))out[k]=c[k].slice();
  out.am_target=Number.isInteger(c.am_target)?c.am_target:out.am_cards[0];
  out.pm_target=Number.isInteger(c.pm_target)?c.pm_target:out.pm_core[0];
  // 2026-12-01 (user decision, REVIEW-PHASE.md 3.2): from pm_lite.from the 18:00 card counts come from pm_lite.counts.
  const L=pmLite(phase,date);
  if(L){for(const k of Object.keys(LEGACY))if(k.startsWith('pm_')&&pair(L.counts[k]))out[k]=L.counts[k].slice();
    if(Number.isInteger(L.counts.pm_target))out.pm_target=L.counts.pm_target;}
  const story=storyRule(phase,date);
  if(story)out.am_reading=story.reading.slice();
  const V2=curriculumV2(phase,date);
  if(V2){
    out.am_reading=V2.am_reading.slice();
    if(positive(V2.am_cards_target))out.am_target=V2.am_cards_target;
    if(positive(V2.pm_cards_target))out.pm_target=V2.pm_cards_target;
    if(pair(V2.pm_dialogue))out.pm_dialogue=V2.pm_dialogue.slice();
  }
  // Active-phase PM has one review range regardless of remaining new words.
  out.pm_review_cycle=out.pm_review.slice();
  return out;
}
/** Minimum natural recurrence per lesson in the phase; null = keep the rules file value. */
function recurrenceMin(phase,date,session){
  if(!on(phase,date))return null;
  const L=session==='pm'?pmLite(phase,date):null;if(L&&Number.isInteger(L.recurrence_min)&&L.recurrence_min>=0)return L.recurrence_min;
  const n=phase.recurrence_min&&phase.recurrence_min[session];
  return Number.isInteger(n)&&n>=0?n:null;
}
function loadThemes(root=REPO){const t=readJson(root,THEMES);return t&&Array.isArray(t.themes)?t:{themes:[]}}
/** Theme and day role of `date`: weeks start on theme_start_date (a Monday) and walk through the theme list in order. */
function dayPlan(phase,date,themes){
  if(!on(phase,date)||!validDate(phase.theme_start_date)||!themes||!themes.themes.length)return null;
  const start=Date.parse(phase.theme_start_date+'T00:00:00Z'),at=Date.parse(date+'T00:00:00Z');
  if(new Date(start).getUTCDay()!==1||at<start)return null;
  const days=Math.round((at-start)/DAY),week=Math.floor(days/7),theme=themes.themes[week%themes.themes.length];
  return {theme_id:theme.id,theme_cn:theme.cn,day_role:ROLES[days%7],week:week+1,scenes:theme.scenes||[],functions:theme.functions||[]};
}
/**
 * Confirmed learning goals (data/vocab-goals.json, written at activation from the learner-reviewed suggestions).
 * Read only while the phase is on: `recognize` words leave the core review cards (they still appear in texts),
 * `fast` words get a ranking bonus. Off → empty sets, and the goals file is not even opened.
 */
function goals(phase,date,root=REPO){
  const empty={skip:new Set(),fast:new Set(),bonus:0};
  if(!on(phase,date))return empty;
  const g=readJson(root,GOALS);if(!g||!g.words||g.observation_only===true)return empty;
  const r=phase.ranking||{},skipGoal=r.skip_goal||'recognize',bonus=Number.isFinite(r.fast_bonus)?r.fast_bonus:0;
  const out={skip:new Set(),fast:new Set(),bonus};
  for(const [w,x] of Object.entries(g.words)){const k=String(w).trim().toLowerCase();if(!x)continue;if(x.goal===skipGoal)out.skip.add(k);if(x.fast===true&&x.goal==='use')out.fast.add(k);}
  return out;
}
/**
 * 2026-11-16 (user decision, REVIEW-PHASE.md 2.1): from `story.from` on, the reading of every review-phase 08:00 lesson
 * is one episode of a weekly serial story (same cast and place Monday to Sunday). Episode = this theme week's earlier
 * published AM lessons that carry `story`, plus one; the series name stays the same all week. Off / before `from` → null.
 */
function storyRule(phase,date){
  const s=phase&&phase.story;if(!on(phase,date)||!s||typeof s!=='object'||!validDate(s.from)||String(date)<s.from)return null;
  return {from:s.from,reading:pair(s.reading)?s.reading.slice():[110,160]};
}
function weekStart(phase,date){
  if(!on(phase,date)||!validDate(phase.theme_start_date)||!validDate(date))return null;
  const start=Date.parse(phase.theme_start_date+'T00:00:00Z'),at=Date.parse(date+'T00:00:00Z');if(at<start)return null;
  return new Date(at-(Math.round((at-start)/DAY)%7)*DAY).toISOString().slice(0,10);
}
function weekAms(phase,date,root=REPO){
  const ws=weekStart(phase,date),out=[];if(!ws)return out;
  for(let t=Date.parse(ws+'T00:00:00Z');t<Date.parse(date+'T00:00:00Z');t+=DAY){
    const f=path.join(root,'data','daily',new Date(t).toISOString().slice(0,10)+'-am.json');
    if(fs.existsSync(f)){try{out.push(JSON.parse(fs.readFileSync(f,'utf8')))}catch(e){}}
  }
  return out;
}
function storyPlan(phase,date,ams){
  const r=storyRule(phase,date);if(!r)return null;const ws=weekStart(phase,date);
  const prior=(Array.isArray(ams)?ams:[]).filter(l=>l&&l.story&&typeof l.story==='object'&&!Array.isArray(l.story)&&String(l.date)<String(date)&&(!ws||String(l.date)>=ws))
    .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const last=prior[prior.length-1];
  return {...r,week_start:ws,episode:prior.length+1,series:last?String(last.story.series||''):null,
    previous:prior.map(l=>({date:l.date,episode:l.story.episode,title:(l.reading&&l.reading.title)||'',next_cn:l.story.next_cn||''}))};
}
/**
 * 2026-11-16 (user decision, REVIEW-PHASE.md 3.1): from `pm_slim.from` on, the review-phase 18:00 back half is slimmer:
 * one rewrite (the twist, with a fill-in sentence frame; Sunday adds the challenge), no daily_test.self_check, and a single
 * optional 30-second retell with a reference retell. The dialogue's "藏台词" practice replaces the other rewrites (page only).
 */
function pmSlim(phase,date){const s=phase&&phase.pm_slim;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/**
 * 2026-11-17 (user decision, REVIEW-PHASE.md 2.2): from `am_slim.from` on, the review-phase 08:00 back half is slimmer:
 * the active output carries a fill-in sentence frame, review_cards.recall holds only review_vocab words that are not word
 * cards (the cards were just recalled), no review_cards.frames / apply, at most 3 contrast groups.
 */
/**
 * 2026-12-01 (user decision, REVIEW-PHASE.md 3.2): from `pm_lite.from` on, the review-phase 18:00 lesson is built around one
 * dialogue: 4-6 thin word cards (no application cards), a 25-60-word Indonesian background instead of the 80-120-word
 * reading (`reading.intro: true`), every card word used in the dialogue, no retell (`review` omitted), a 2+1+1 test on
 * ordinary days (the Sunday weekly quiz keeps its size), short explanations, and the Sunday challenge retells this week's
 * serial story. Returns the normalised config, or null (off / before `from` / not a valid config) = earlier rules unchanged.
 */
function pmLite(phase,date){
  const s=phase&&phase.pm_lite;if(!(on(phase,date)&&s&&typeof s==='object'&&!Array.isArray(s)&&validDate(s.from)&&String(date)>=s.from))return null;
  const n=(x,d)=>Number.isInteger(x)&&x>0?x:d,t=s.test&&typeof s.test==='object'?s.test:{};
  return {from:s.from,counts:s.counts&&typeof s.counts==='object'?s.counts:{},intro:pair(s.intro)?s.intro.slice():[25,60],
    card_note_max:n(s.card_note_max,150),twist_task_max:n(s.twist_task_max,120),explain_max:n(s.explain_max,90),
    test:{choice:n(t.choice,2),fill:n(t.fill,1),order:n(t.order,1)},recurrence_min:Number.isInteger(s.recurrence_min)?s.recurrence_min:null,
    am_pattern_from:validDate(s.am_pattern_from)?s.am_pattern_from:null};
}
/**
 * 2026-12-03 (user decision, REVIEW-PHASE.md 2.6): from `am_lite.from` the review-phase 08:00 lesson keeps its structure but
 * writes less: thin word cards like the lighter 18:00 lesson, and a 3-sentence framed output with a short task.
 * Returns the normalised config, or null (off / before `from` / not a valid config).
 */
function amLite(phase,date){
  const s=phase&&phase.am_lite;if(!(on(phase,date)&&s&&typeof s==='object'&&!Array.isArray(s)&&validDate(s.from)&&String(date)>=s.from))return null;
  const n=(x,d)=>Number.isInteger(x)&&x>0?x:d;
  return {from:s.from,card_note_max:n(s.card_note_max,150),output_task_max:n(s.output_task_max,100),output_sentences:n(s.output_sentences,3)};
}
function amSlim(phase,date){const s=phase&&phase.am_slim;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/** 2026-11-17 (user decision, REVIEW-PHASE.md 3.1 item 5): from `pm_practice.from` on, the review-phase 18:00 dialogue
 *  carries `dialogue.practice` — a short reworded version for the 藏台词 practice instead of the full dialogue. */
function pmPractice(phase,date){const s=phase&&phase.pm_practice;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/** 2026-11-17 (user decision, REVIEW-PHASE.md 2.6): from `am_zh2id.from` on, 2 of the review-phase 08:00 quiz's 3
 *  questions are 中文 → 选印尼语 sentence items (`kind: "zh2id"`): Chinese sentence, four near-miss Indonesian sentences. */
function amZh2id(phase,date){const s=phase&&phase.am_zh2id;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/** 2026-12-27 (user decision): from `am_confusable.from` on, fixed 3-sentence AM output is retired and replaced by
 *  optional dynamic confusable-word discrimination (`confusable_pair`). Historical AM lessons keep `output`. */
function amConfusable(phase,date){const s=phase&&phase.am_confusable;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/** 2026-12-27 (user decision): from `pm_interact.from` on, shared AM pattern must be used by the learner's role,
 *  practice supports intent_cn/keywords, and rewrite hints/frame are collapsed by default. */
function pmInteract(phase,date){const s=phase&&phase.pm_interact;return !!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from)}
/** 2027-01-02 (curriculum upgrade): date-effective single source of truth for the new 5-module AM/PM structure.
 *  Effective from `curriculum_v2.from` (first full ungenerated Jakarta day after deploy: 2027-01-03). */
function curriculumV2(phase,date){
  const s=phase&&phase.curriculum_v2;
  if(!(on(phase,date)&&s&&typeof s==='object'&&!Array.isArray(s)&&validDate(s.from)&&String(date)>=s.from))return null;
  return {
    from:s.from,
    am_reading:pair(s.am_reading)?s.am_reading.slice():[85,100],
    am_paragraphs:pair(s.am_paragraphs)?s.am_paragraphs.slice():[2,3],
    am_patterns:positive(s.am_patterns)?s.am_patterns:2,
    am_pattern_examples:pair(s.am_pattern_examples)?s.am_pattern_examples.slice():[1,2],
    am_quiz_word_target:pair(s.am_quiz_word_target)?s.am_quiz_word_target.slice():[55,75],
    am_quiz_word_max:positive(s.am_quiz_word_max)?s.am_quiz_word_max:85,
    am_review_target:positive(s.am_review_target)?s.am_review_target:5,
    am_cards_target:positive(s.am_cards_target)?s.am_cards_target:6,
    pm_intro:pair(s.pm_intro)?s.pm_intro.slice():[15,25],
    pm_dialogue:pair(s.pm_dialogue)?s.pm_dialogue.slice():[8,10],
    pm_practice:pair(s.pm_practice)?s.pm_practice.slice():[4,6],
    pm_practice_word_max:positive(s.pm_practice_word_max)?s.pm_practice_word_max:12,
    pm_expression_options:pair(s.pm_expression_options)?s.pm_expression_options.slice():[2,3],
    pm_expression_word_max:positive(s.pm_expression_word_max)?s.pm_expression_word_max:18,
    pm_cards_target:positive(s.pm_cards_target)?s.pm_cards_target:5,
    confusable_am_words:pair(s.confusable_am_words)?s.confusable_am_words.slice():[2,3],
    confusable_pm_words:pair(s.confusable_pm_words)?s.confusable_pm_words.slice():[2,2]
  };
}
/** Shared Indonesian word counter: counts Latin-script word tokens, ignoring Han/Chinese, punctuation, blanks, and standalone numbers. */
function countIndonesianWords(text){
  const s=String(text||'').replace(/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]+/g,' ').replace(/_{2,}|……/g,' ');
  const m=s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[-'][A-Za-zÀ-ÖØ-öø-ÿ]+)*/g);
  return m?m.length:0;
}
/** Shared AM quiz Indonesian word counter: stems + all options only (excludes Chinese, explain, point, target, feedback). */
function countQuizIndonesianWords(quiz){
  if(!Array.isArray(quiz))return 0;
  let total=0;
  for(const q of quiz){
    if(!q||typeof q!=='object')continue;
    total+=countIndonesianWords(q.question||q.prompt||'');
    if(Array.isArray(q.options)){
      for(const o of q.options)total+=countIndonesianWords(o);
    }
  }
  return total;
}
function describe(date,session,root=REPO){
  const phase=load(root,date),active=on(phase,date);
  if(!active)return {date,session:session||null,active:false,note:'复习阶段未启用：按现在的说明书和规则出课，忽略 docs/tasks/REVIEW-PHASE.md。'};
  const plan=dayPlan(phase,date,loadThemes(root));
  return {date,session:session||null,active:true,activated_at:phase.activated_at,counts:counts(phase,date),plan,
    recurrence_min:session?recurrenceMin(phase,date,session):phase.recurrence_min||null,
    ...(session==='am'?{story:storyPlan(phase,date,weekAms(phase,date,root)),am_slim:amSlim(phase,date),am_zh2id:amZh2id(phase,date),am_lite:amLite(phase,date),am_confusable:amConfusable(phase,date),curriculum_v2:curriculumV2(phase,date)}:{}),
    ...(session==='pm'?{pm_slim:pmSlim(phase,date),pm_practice:pmPractice(phase,date),pm_lite:pmLite(phase,date),pm_interact:pmInteract(phase,date),curriculum_v2:curriculumV2(phase,date),test:pmTestShape(phase,date,loadThemes(root))}:{}),
    note:'复习阶段已启用：按 docs/tasks/REVIEW-PHASE.md 出课（数量、结构以本输出为准）。'};
}
/** 2026-11-22 (user decision, REVIEW-PHASE.md 第四节): from `weekly_test_size.from` on, the Sunday (weekly_test) 18:00
 * test is a real weekly quiz of 9 questions (4 choice + 3 fill + 2 order); every other PM keeps 3 + 2 + 1. */
const PM_TEST_STD={choice:3,fill:2,order:1};
function pmTestShape(phase,date,themes){
  const s=phase&&phase.weekly_test_size;
  // 2026-12-01 (REVIEW-PHASE.md 3.2): from pm_lite.from an ordinary 18:00 test is pm_lite.test (2 + 1 + 1).
  const L=pmLite(phase,date),STD=L?{...L.test}:{...PM_TEST_STD};
  if(!(on(phase,date)&&s&&typeof s==='object'&&validDate(s.from)&&String(date)>=s.from))return STD;
  let plan=null;try{plan=dayPlan(phase,date,themes===undefined?loadThemes():themes)}catch(e){plan=null}
  if(!plan||plan.day_role!=='weekly_test')return STD;
  return {choice:s.choice,fill:s.fill,order:s.order};
}
module.exports={pmTestShape,pmLite,amLite,amConfusable,pmInteract,curriculumV2,countIndonesianWords,countQuizIndonesianWords,load,on,counts,recurrenceMin,loadThemes,dayPlan,goals,storyRule,weekStart,weekAms,storyPlan,pmSlim,amSlim,amZh2id,pmPractice,describe,LEGACY,ROLES,PM_FIVE_FROM,PM_FIVE};

if(require.main===module){
  const a={};const v=process.argv.slice(2);for(let i=0;i<v.length;i+=2)a[String(v[i]).replace(/^--/,'')]=v[i+1];
  if(!validDate(a.date)){console.error('--date YYYY-MM-DD required');process.exit(2)}
  if(a.session!==undefined&&!['am','pm'].includes(a.session)){console.error('--session must be am or pm');process.exit(2)}
  const config=readJson(REPO,FILE);
  if(!config||typeof config.active!=='boolean'||(config.active&&(!validDate(config.activated_at)||!validDate(config.theme_start_date)))){
    console.error('Invalid or missing review-phase configuration; do not fall back to historical course rules.');process.exit(2)
  }
  try{console.log(JSON.stringify(describe(a.date,a.session),null,2));}catch(e){console.error(e.message);process.exitCode=2;}
}
