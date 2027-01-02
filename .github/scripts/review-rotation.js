'use strict';
/**
 * Executable core-review rotation: ONE source of truth shared by
 *  - validate-lesson-candidate.js (rejects violations), and
 *  - rank-review-candidates.js (what the PM generator must pick from).
 * It only reads runtime/index/lesson history. It never writes data and never changes pool eligibility.
 */
const norm=x=>String(x==null?'':x).trim().toLowerCase().replace(/[.,!?;:，。！？；：]/g,'').replace(/\s+/g,' ');
const word=x=>norm(Array.isArray(x)?x[0]:typeof x==='string'?x:x&&x.word);
const ws=x=>Array.isArray(x)?x.map(word).filter(Boolean):[];
const DAY=86400000;

function config(rotation,date){
 const r=rotation||{};
 const on=(c,def)=>{const x=c&&typeof c==='object'?c:null;return !!(x&&x.enabled===true&&date>=(x.effective_date||def))};
 return {
  recent:on(r.recent_core,'2026-10-04')?{days:Number(r.recent_core.window_days)||4,max:Number.isInteger(r.recent_core.max_per_pm)?r.recent_core.max_per_pm:2}:null,
  focus:on(r.focus_quota,'2026-10-04')?{min:Number.isInteger(r.focus_quota.min)?r.focus_quota.min:2,max:Number.isInteger(r.focus_quota.max)?r.focus_quota.max:3}:null,
  appAm:on(r.application_am_review,'2026-10-04'),
  ledger:ledgerConfig(r,date),
  cardWeek:on(r.card_weekly,'9999-12-31')?{days:Number.isInteger(r.card_weekly.days)&&r.card_weekly.days>0?r.card_weekly.days:7}:null,
  sweep:on(r.review_sweep,'9999-12-31')?{passDays:Number.isInteger(r.review_sweep.pass_days)&&r.review_sweep.pass_days>0?r.review_sweep.pass_days:30}:null
 };
}

/**
 * Exposure ledger (2026-10-08): an application card is an ACTIVE exposure just like a core review, and a word that
 * keeps appearing (any slot, text included) on consecutive days is cooled down. Off when the rules block is absent.
 */
function ledgerConfig(r,date){
 const x=r&&r.exposure_ledger;
 if(!(x&&typeof x==='object'&&x.enabled===true&&date>=(x.effective_date||'2026-10-08')))return null;
 const int=(v,d)=>Number.isInteger(v)&&v>0?v:d,cap=x.fresh_error_cap||{};
 // Fresh-error spacing (2026-11-20, user decision): a new wrong answer no longer brings a word back in the very next
 // lesson, and no longer lifts the cooldown of a word that already had max_active_7d active exposures in 7 days.
 const sp=x.fresh_error_spacing,spacing=sp&&typeof sp==='object'&&sp.enabled===true&&date>=(sp.effective_date||'9999-12-31')?{gap:int(sp.gap_lessons,1),max7d:int(sp.max_active_7d,3)}:null;
 return {lessons:int(x.recent_active_lessons,2),streak:int(x.streak_days,3),
  capMin:int(cap.min,2),capMax:int(cap.max,3),minDue:int(cap.min_due,3),hard:int(x.hard_word_wrong_count,3),spacing};
}
const lessonTime=h=>Date.parse(h.date+'T'+(h.session==='am'?'08:00:00':h.date<'2026-09-16'?'19:00:00':'18:00:00')+'+07:00');
/** Active exposures of one lesson: AM.review_vocab; PM review, plus PM application when the ledger is on. */
function activeWords(h,ledger){
 if(h.session==='am')return [...ws(h.review_vocab),...ws(h.cycle_vocab)]; // review-cycle words (2026-10-14) are active reviews too
 return ws((h.vocab||[]).filter(v=>v&&(v.source_group==='review'||(ledger&&v.source_group==='application'))));
}

/** reviewHistory: completed AM/PM lesson JSON objects of the last 7 days (same shape as collectReviewHistory). */
function analyze({date,session,runtime,reviewHistory,ledger=null,passiveTexts=[]}){
 const at=Date.parse(date+'T00:00:00Z');
 const exposures=new Map(),stamps=[];
 const completed=(reviewHistory||[]).slice().sort((a,b)=>(a.date+' '+a.session).localeCompare(b.date+' '+b.session));
 for(const h of completed){
  if(!h||!['am','pm'].includes(h.session))continue;
  const time=lessonTime(h);
  const words=activeWords(h,ledger);
  const rec={date:h.date,session:h.session,time,words:new Set(words),lesson:h};
  stamps.push(rec);
  for(const w of words){if(!exposures.has(w))exposures.set(w,[]);exposures.get(w).push(rec)}
 }
 const rows=new Map((runtime.review_pool||[]).map(v=>[word(v),v]));
 const focus=new Set(ws(runtime.focus_pool));
 const generatedAt=Date.parse(runtime.generated_at||'');
 const sameDayAm=stamps.find(x=>x.date===date&&x.session==='am')||null;
 const latest=stamps.at(-1)||null;
 const pms=stamps.filter(x=>x.session==='pm').slice(-2);
 const info=w=>{
  const list=exposures.get(w)||[],last=list.length?list[list.length-1]:null;
  const row=rows.get(w),wrong=Array.isArray(row)?Date.parse(row[3]||''):NaN;
  // A wrong answer is "new" only if it is later than the latest formal core review of that word.
  // Ledger: a word with no active exposure in the 7-day window but a wrong answer inside that window is also a
  // fresh error (wrong in training, never re-practised in a lesson since) -> it belongs to the error pool.
  const valid=Number.isFinite(wrong)&&Number.isFinite(generatedAt)&&wrong<=generatedAt+300000;
  const fresh=valid&&(last?wrong>last.time:!!ledger&&wrong>=at-7*DAY);
  const daysAgo=last?Math.round((at-Date.parse(last.date+'T00:00:00Z'))/DAY):null;
  return {word:w,count:list.length,last,daysAgo,fresh,wrong,priority:Array.isArray(row)?Number(row[1]):9,wrongCount:Array.isArray(row)?Number(row[2])||0:0,focus:focus.has(w)};
 };
 const original=w=>{ // original cooldowns, unchanged (with the ledger on, PM application counts as an exposure)
  if(session==='pm'&&sameDayAm&&sameDayAm.words.has(w))return true;
  if(session==='am'&&latest&&latest.session==='pm'&&latest.words.has(w))return true;
  return pms.length===2&&pms.every(x=>x.words.has(w))&&(at-Date.parse(pms[1].date+'T00:00:00Z'))<=3*DAY;
 };
 // Ledger 1: active in any of the last N completed lessons (AM review / PM review / PM application) -> no core slot now.
 const lastLessons=ledger?stamps.slice(-ledger.lessons):[];
 const activeRecent=w=>!!ledger&&lastLessons.some(x=>x.words.has(w));
 // Ledger 2: appearing in ANY form (core list, reading, dialogue, sentences, examples) on each of the previous
 // streak-1 days, with at least one active exposure among them, would make this lesson the streak-th day in a row.
 const dayOf=x=>Math.round((at-Date.parse(x.date+'T00:00:00Z'))/DAY);
 const texts=ledger?stamps.map(x=>({day:dayOf(x),words:x.words,text:lessonText(x.lesson)})):[];
 // Optional passive texts (e.g. the 12:00 extensive reading, ranking only): they fill a "seen" day, never an active one.
 // A same-day text counts only for PM (the noon reading comes before 18:00, after 08:00).
 if(ledger)for(const p of passiveTexts||[]){if(!p||!p.date||!p.text)continue;const d=dayOf(p);if(d<0||d>7||(d===0&&session!=='pm'))continue;texts.push({day:d,words:new Set(),text:String(p.text).toLowerCase()})}
 const streakCache=new Map();
 const streak=w=>{
  if(!ledger)return false;
  if(streakCache.has(w))return streakCache.get(w);
  const re=new RegExp('(^|[^a-z])'+reEsc(w)+'([^a-z]|$)');
  const seen=new Set(),act=new Set();
  for(const x of texts){if(x.words.has(w)){seen.add(x.day);act.add(x.day)}else if(re.test(x.text))seen.add(x.day)}
  const need=ledger.streak-1,ends=session==='pm'?[0,1]:[1];
  let hit=false;
  for(const e of ends){const days=Array.from({length:need},(_,k)=>e+k);if(days.every(d=>seen.has(d))&&days.some(d=>act.has(d))){hit=true;break}}
  streakCache.set(w,hit);return hit;
 };
 const why=w=>{const i=info(w);
  if(i.fresh){const sp=ledger&&ledger.spacing,r=[];if(!sp)return r;
   if(stamps.slice(-sp.gap).some(x=>x.words.has(w)))r.push('fresh_gap_'+sp.gap+'_lesson');
   if(i.count>=sp.max7d)r.push('fresh_max_'+sp.max7d+'_in_7d');
   return r;}
  const r=[];if(original(w))r.push('cooldown');if(activeRecent(w))r.push('active_last_'+ledger.lessons+'_lessons');if(streak(w))r.push('streak_'+ledger.streak+'_days');return r};
 const blocked=w=>why(w).length>0;
 return {info,blocked,why,activeRecent,streak,sameDayAm,exposures,stamps,reviewPool:new Set(rows.keys()),focus,ledger};
}

const isRecent=(i,days)=>i.count>0&&i.daysAgo!=null&&i.daysAgo<=days;

/**
 * Words that may still take a core-review slot: legal, not cooling down, not over-exposed (>=3 in 7 days
 * unless a fresh error), not already used by another group.
 */
function eligibleAlternatives(ctx,used,cfg){
 const out=[];
 for(const w of ctx.reviewPool){
  if(used.has(w))continue;
  const i=ctx.info(w);
  if(ctx.blocked(w))continue;
  if(i.count>=3&&!i.fresh)continue;
  if(cfg.recent&&isRecent(i,cfg.recent.days)&&!i.fresh)continue;
  out.push(w);
 }
 return out;
}

/**
 * The original hard core-review rules (since 2026-09-28), kept on their ORIGINAL core-only semantics on purpose:
 * same-day AM core repeated at PM, previous PM core repeated at AM, two consecutive PM cores -> 3-day cooldown, and
 * at most one 3+-exposure word when alternatives exist. These are hard errors (no alternatives guard), so they stay
 * core-only; the stricter exposure-ledger rules live in checkExposure(), which is alternatives-guarded.
 * Single source of truth for validate-lesson-candidate.js (moved here 2026-10-07, behaviour unchanged).
 */
function checkCore({date,session,runtime,reviewHistory,selected}){
 const errors=[],add=(code,detail)=>errors.push({code,detail});
 const ctx=analyze({date,session,runtime,reviewHistory,ledger:null});
 const at=Date.parse(date+'T00:00:00Z');
 const pms=ctx.stamps.filter(x=>x.session==='pm').slice(-2),latest=ctx.stamps.at(-1);
 const fresh=w=>ctx.info(w).fresh,count=w=>(ctx.exposures.get(w)||[]).length;
 for(const w of selected){
  if(fresh(w))continue;
  if(session==='pm'&&ctx.sameDayAm&&ctx.sameDayAm.words.has(w))add('PM_SAME_DAY_REVIEW_REPEAT',w+' was already a core review at 08:00; no new wrong answer');
  else if(session==='am'&&latest&&latest.session==='pm'&&latest.words.has(w))add('AM_PREVIOUS_PM_REVIEW_REPEAT',w+' was a core review in the preceding PM session');
  else if(pms.length===2&&pms.every(x=>x.words.has(w))&&(at-Date.parse(pms[1].date+'T00:00:00Z'))<=3*DAY)add('PM_REVIEW_COOLDOWN',w+' was in both previous PM core-review sets; allow three days unless a new wrong answer');
 }
 const frequent=selected.filter(w=>count(w)>=3&&!fresh(w));
 const alternatives=[...ctx.reviewPool].filter(w=>!selected.includes(w)&&count(w)<3&&!ctx.blocked(w));
 if(frequent.length>1&&alternatives.length>=frequent.length-1)
  add('REVIEW_OVEREXPOSURE','At most one word with three or more core-review exposures in the last seven days when eligible alternatives exist: '+frequent.join(', '));
 return errors;
}

/** Returns validator errors [{code,detail}] for a PM candidate; empty when compliant or when alternatives are insufficient. */
function checkPm({date,runtime,rotation,reviewHistory,review,application,newWords,amReview,eligibleReview,pmLite=false}){
 const cfg=config(rotation,date),errors=[];
 if(!cfg.recent&&!cfg.focus&&!cfg.appAm)return errors;
 const ctx=analyze({date,session:'pm',runtime,reviewHistory,ledger:cfg.ledger});
 const used=new Set([...review,...application,...newWords]);
 const alts=eligibleAlternatives(ctx,used,cfg);
 if(cfg.recent){
  const recent=review.filter(w=>{const i=ctx.info(w);return isRecent(i,cfg.recent.days)&&!i.fresh});
  const excess=recent.length-cfg.recent.max;
  if(excess>0&&alts.length>=excess)errors.push({code:'PM_RECENT_CORE_LIMIT',detail:'At most '+cfg.recent.max+' core-review words may come from the last '+cfg.recent.days+' days while '+alts.length+' eligible low-exposure alternatives exist; selected: '+recent.join(', ')});
 }
 if(cfg.focus){
  const selectable=eligibleReview?new Set(eligibleReview):null;
  const focusAlternatives=selectable?alts.filter(w=>selectable.has(w)):alts;
  const focusSel=review.filter(w=>ctx.focus.has(w));
  const excess=focusSel.length-cfg.focus.max;
  const nonFocusAlts=focusAlternatives.filter(w=>!ctx.focus.has(w));
  if(excess>0&&nonFocusAlts.length>=excess)errors.push({code:'PM_FOCUS_MIX_HIGH',detail:'Use at most '+cfg.focus.max+' focus_pool words among the core reviews when non-focus eligible alternatives exist; selected '+focusSel.length+': '+focusSel.join(', ')});
  const minimum=pmLite?Math.min(cfg.focus.min,review.length):cfg.focus.min;
  const lack=minimum-focusSel.length;
  const focusAlts=focusAlternatives.filter(w=>ctx.focus.has(w));
  if(lack>0&&focusAlts.length>=lack&&(pmLite||review.length>=4))errors.push({code:'PM_FOCUS_MIX_LOW',detail:'Use at least '+minimum+' focus_pool words when eligible focus alternatives exist; selected '+focusSel.length});
 }
 if(cfg.appAm){
  const am=new Set((amReview||[]).map(norm));
  const repeats=application.filter(w=>am.has(w)&&!ctx.info(w).fresh);
  const appAlts=[...ctx.reviewPool].filter(w=>!used.has(w)&&!am.has(w));
  if(repeats.length&&appAlts.length>=repeats.length)errors.push({code:'PM_APPLICATION_AM_REVIEW_REPEAT',detail:'Full application cards must not repeat words already reviewed at 08:00 when other legal application words exist; use reading/dialogue instead: '+repeats.join(', ')});
 }
 return errors;
}

/**
 * Exposure-ledger validator errors for AM review_vocab or PM review/application. Only raised when enough legal,
 * non-cooling alternatives exist, so it never deadlocks publication; a fresh real error always exempts the word.
 */
function checkExposure({date,session,runtime,rotation,reviewHistory,review=[],application=[],newWords=[],amVocab=[]}){
 const cfg=config(rotation,date),errors=[];
 if(!cfg.ledger)return errors;
 const ctx=analyze({date,session,runtime,reviewHistory,ledger:cfg.ledger});
 const used=new Set([...review,...application,...newWords]);
 const alts=eligibleAlternatives(ctx,used,cfg);
 const hits=review.filter(w=>ctx.blocked(w));
 if(hits.length&&alts.length>=hits.length)errors.push({code:session==='am'?'AM_EXPOSURE_COOLDOWN':'PM_EXPOSURE_COOLDOWN',
  detail:'Core-review words still cooling down under the exposure ledger (application counts as an exposure; a word may not be active in the last '+cfg.ledger.lessons+' lessons or appear '+cfg.ledger.streak+' days in a row) while '+alts.length+' eligible alternatives exist: '+hits.map(w=>w+'('+ctx.why(w).join('+')+')').join(', ')});
 if(session==='pm'){
  const am=new Set(amVocab.map(norm));
  const appHits=application.filter(w=>ctx.blocked(w)&&!am.has(w));
  const appAlts=[...new Set([...alts,...[...am].filter(w=>ctx.reviewPool.has(w)&&!used.has(w))])];
  if(appHits.length&&appAlts.length>=appHits.length)errors.push({code:'PM_APPLICATION_EXPOSURE_COOLDOWN',
   detail:'Full application cards must not reuse words that were active in the last '+cfg.ledger.lessons+' lessons or appeared '+cfg.ledger.streak+' days in a row when other legal application words exist: '+appHits.map(w=>w+'('+ctx.why(w).join('+')+')').join(', ')});
 }
 return errors;
}

/**
 * Deterministic candidate ranking + recommended PM selection (what the 17:30 generator must start from).
 * Score favours: fresh real error > never/long-ago core exposure > lower exposure count > memory priority.
 */
/** Days since each word's last lesson exposure (taught / AM review / PM new+review; application excluded), from a long lesson history. */
function lastExposureDays(date,longHistory,includeApplication=false){
 const last=new Map(),at=Date.parse(date+'T00:00:00Z');
 for(const h of longHistory||[]){
  if(!h||!['am','pm'].includes(h.session)||!(h.date<date))continue;
  const list=h.session==='am'?[...(h.vocab||[]),...(h.review_vocab||[])]:(h.vocab||[]).filter(v=>includeApplication||!(v&&v.source_group==='application'));
  for(const v of list){const w=word(v);if(w&&(!last.has(w)||last.get(w)<h.date))last.set(w,h.date)}
 }
 return new Map([...last].map(([w,d])=>[w,Math.round((at-Date.parse(d+'T00:00:00Z'))/DAY)]));
}
// Stale bonus: only beyond the 7-day window, capped (30) so it never outranks a fresh real error (+100).
const staleBonus=d=>d==null||d<=7?0:Math.min(30,Math.round((d-7)*0.75));

// goalSkip / goalFast / goalBonus: review phase only (review-phase.js goals(); empty while the phase is off = unchanged).
function rank({date,session='pm',runtime,rotation,reviewHistory,longHistory=null,reviewCount=5,amVocab=[],amReview=[],passiveTexts=[],cycleCount=0,applicationCount=3,goalSkip=null,goalFast=null,goalBonus=0}){
 const cfg=config(rotation,date),L=cfg.ledger,ctx=analyze({date,session,runtime,reviewHistory,ledger:L,passiveTexts});
 const pmRules=session==='pm'; // recent-4-day cap and focus quota are PM rules
 const recentCfg=pmRules?cfg.recent:null,focusCfg=pmRules?cfg.focus:null;
 const stale=longHistory?lastExposureDays(date,longHistory,!!L):new Map();
 const am=new Set(amReview.map(norm)),penalty={0:0,1:12,2:25};
 const skipGoal=goalSkip&&goalSkip.size?goalSkip:null,fastGoal=goalFast&&goalFast.size&&goalBonus?goalFast:null;
 const items=[...ctx.reviewPool].filter(w=>!skipGoal||!skipGoal.has(w)).map(w=>{
  const i=ctx.info(w),reasons=[];
  let score=0;
  if(i.fresh){score+=100;reasons.push(L?'fresh_error_after_last_active_exposure':'fresh_error_after_last_core_review')}
  const p=i.count>=3?45:(penalty[i.count]||0);score-=p;if(p)reasons.push('exposure_'+i.count+'_in_7d(-'+p+')');
  if(i.daysAgo==null){score+=10;reasons.push('no_core_review_in_7d')}else score+=Math.min(i.daysAgo,7);
  if(i.priority===1){score+=6;reasons.push('priority1')}
  if(i.wrongCount>0&&!i.fresh)reasons.push('older_wrong_not_counted_as_new');
  score+=Math.min(i.wrongCount,3);
  const hard=!!L&&i.wrongCount>=L.hard;
  if(hard)reasons.push('hard_word_'+i.wrongCount+'_wrongs(换题型/辨析讲解)');
  const staleDays=stale.has(w)?stale.get(w):null,sb=staleBonus(staleDays);
  if(sb){score+=sb;reasons.push('stale_'+staleDays+'d(+'+sb+')')}
  if(fastGoal&&fastGoal.has(w)){score+=goalBonus;reasons.push('goal_fast(+'+goalBonus+')')}
  const why=ctx.why(w),blocked=why.length>0,recent=recentCfg?isRecent(i,recentCfg.days)&&!i.fresh:false;
  if(blocked)reasons.push('blocked:'+why.join('+'));
  return {word:w,score,stale_days:staleDays,priority:i.priority,wrong_count:i.wrongCount,legacy:i.priority===5,count:i.count,days_ago:i.daysAgo,fresh:i.fresh,hard,focus:i.focus,recent4:recent,blocked,blocked_by:why,am_core:am.has(w),reasons};
 }).sort((a,b)=>b.score-a.score||a.word.localeCompare(b.word));
 const amNew=new Set(amVocab.map(norm)); // today's 08:00 new words are PM application material, never PM core review
 // Review sweep (2026-11-20, user decision): go through the review words in order, and a word that came through its
 // last review (active exposure: AM review/cycle, PM review/application) without a wrong answer since is "passed":
 // it waits pass_days before it may take a core slot again, so the weakest words stop recycling while the rest of the
 // pool waits. Words answered wrong after their last review stay in (spacing rules above still apply). Ranking only;
 // the validator and the mastered definition are unchanged. When too few unpassed words remain, the passed words
 // that were reviewed longest ago fill in, so a lesson is never short.
 const SW=cfg.sweep&&longHistory?cfg.sweep:null,sweepInfo=SW?{active:true,pass_days:SW.passDays,passed:[]}:null;
 if(SW){
  const at=Date.parse(date+'T00:00:00Z'),lastAct=new Map();
  const lessons=[...(longHistory||[]),...(reviewHistory||[])].filter(h=>h&&['am','pm'].includes(h.session)&&h.date<=date&&!(h.date===date&&(session==='am'||h.session==='pm')));
  for(const h of lessons){const t=lessonTime(h);for(const w of activeWords(h,true)){if(!(lastAct.get(w)>=t))lastAct.set(w,t)}}
  const rows=new Map((runtime.review_pool||[]).map(v=>[word(v),v]));
  for(const x of items){
   const t=lastAct.get(x.word);if(!t)continue;
   const row=rows.get(x.word),wrong=Array.isArray(row)?Date.parse(row[3]||''):NaN;
   const days=(at-t)/DAY;
   if(days<SW.passDays&&!(Number.isFinite(wrong)&&wrong>t)){x.passed=true;x.passed_days=Math.max(0,Math.round(days));x.reasons.push('sweep_passed_'+x.passed_days+'d')}
  }
  sweepInfo.passed=items.filter(x=>x.passed).map(x=>x.word);
 }
 const usableAll=items.filter(x=>!x.blocked&&(x.count<3||x.fresh)&&!(pmRules&&amNew.has(x.word)));
 let usable=usableAll;
 if(SW){
  const open=usableAll.filter(x=>!x.passed),need=reviewCount+cycleCount+(pmRules?applicationCount:0)+2;
  const fill=open.length<need?usableAll.filter(x=>x.passed).sort((a,b)=>b.passed_days-a.passed_days||b.score-a.score||a.word.localeCompare(b.word)).slice(0,need-open.length):[];
  usable=[...open,...fill];sweepInfo.open=open.length;sweepInfo.refilled=fill.map(x=>x.word);
 }
 // Card once a week (2026-11-20, user decision): a word that was on a vocab card (AM vocab incl. cycle words, any PM
 // card) in the last `days` days does not get another card now, not even after a new wrong answer; it may still appear
 // in the AM review_vocab (sentences, quiz, recall), reading, dialogue and examples. Today's 08:00 new words included:
 // they are no longer tonight's application cards (they recur in the PM text instead). Too few card words -> oldest refill.
 const CW=cfg.cardWeek&&longHistory?cfg.cardWeek:null,cardInfo=CW?{active:true,days:CW.days,blocked:[],refilled:[]}:null;
 let cardUsable=usable;
 if(CW){
  const at=Date.parse(date+'T00:00:00Z'),lastCard=new Map();
  const lessons=[...(longHistory||[]),...(reviewHistory||[])].filter(h=>h&&['am','pm'].includes(h.session)&&h.date<=date&&!(h.date===date&&(session==='am'||h.session==='pm')));
  for(const h of lessons)for(const v of (h.vocab||[])){const w=word(v);if(w&&!(lastCard.get(w)>=h.date))lastCard.set(w,h.date)}
  for(const x of items){const d=lastCard.get(x.word);if(!d)continue;const days=Math.round((at-Date.parse(d+'T00:00:00Z'))/DAY);
   if(days<CW.days){x.card_recent=true;x.card_days=days;x.reasons.push('card_'+days+'d_ago')}}
  cardInfo.blocked=items.filter(x=>x.card_recent).map(x=>x.word);
  const open=usable.filter(x=>!x.card_recent),need=(pmRules?reviewCount+applicationCount:cycleCount)+2;
  const fill=open.length<need?usable.filter(x=>x.card_recent).sort((a,b)=>b.card_days-a.card_days||b.score-a.score||a.word.localeCompare(b.word)).slice(0,need-open.length):[];
  cardUsable=[...open,...fill];cardInfo.refilled=fill.map(x=>x.word);
  if(pmRules)usable=cardUsable; // every PM core word is a card; AM review_vocab is not, so the AM pick keeps `usable`
 }
 // Fresh-error quota: errors come back next lesson, but never crowd out the due words (ledger only).
 const errCap=L?Math.min(L.capMax,Math.max(L.capMin,reviewCount-L.minDue)):Infinity;
 // Selection is a function so a same-root group can be tried as a seed (2026-10-15) and compared with the plain pick.
 const focusMin=focusCfg?focusCfg.min:0;
 function select(seed){
  const pick=[],notes=[];let recentUsed=0,heavyUsed=0,focusUsed=0,legacyUsed=0,freshUsed=0; // legacy = taught words without a weakness record (priority 5): at most 1 per lesson
  const fits=(x,ignoreFocusCap)=>{
   if(x.recent4&&recentCfg&&recentUsed>=recentCfg.max)return false;
   if(x.count>=3&&heavyUsed>=1)return false;
   if(x.legacy&&legacyUsed>=1)return false;
   if(x.fresh&&freshUsed>=errCap)return false;
   if(!ignoreFocusCap&&focusCfg&&x.focus&&focusUsed>=focusCfg.max)return false;
   return true;
  };
  const take=x=>{pick.push(x);if(x.recent4)recentUsed++;if(x.count>=3)heavyUsed++;if(x.focus)focusUsed++;if(x.legacy)legacyUsed++;if(x.fresh)freshUsed++};
  for(const x of usable){if(pick.length>=focusMin)break;if(x.focus&&fits(x))take(x)}
  for(const x of seed){if(pick.length>=reviewCount)break;if(!pick.includes(x)&&fits(x))take(x)}
  for(const x of usable){if(pick.length>=reviewCount)break;if(!pick.includes(x)&&fits(x))take(x)}
  if(pick.length<reviewCount){ // legal fallback only: never mastered, never outside review_pool, never cooling-down words
   for(const x of usable){if(pick.length>=reviewCount)break;if(x.legacy&&legacyUsed>=1)continue; // the legacy cap is strict even in fallback: fewer words beats padding with unverified ones
    if(!pick.includes(x)){take(x);notes.push('fallback_used:'+x.word)}}
  }
  return {pick,notes,recentUsed,heavyUsed,focusUsed,freshUsed};
 }
 const base=select([]);
 // Same-root review groups (2026-10-15, user decision): put 2-3 words sharing a root into one lesson's core review.
 // Built from usable (eligible, not cooling) words only; a group is applied only if every fresh error of the plain
 // pick stays and the PM focus quota (focus_quota.min) still holds, so answered-wrong words are never pushed out by a group.
 const rootOf=new Map();
 for(const v of (runtime.review_pool||[]))if(Array.isArray(v)){const r=norm(v[6]||'');if(r)rootOf.set(word(v),r)}
 const byRoot=new Map();
 for(const x of usable){if(x.legacy)continue;const r=rootOf.get(x.word);if(!r)continue;if(!byRoot.has(r))byRoot.set(r,[]);byRoot.get(r).push(x)}
 const groups=[...byRoot].filter(([,xs])=>xs.length>=2).map(([root,xs])=>({root,members:xs.slice().sort((a,b)=>b.score-a.score||a.word.localeCompare(b.word))}))
  .sort((a,b)=>(b.members[0].score+b.members[1].score)-(a.members[0].score+a.members[1].score)||a.root.localeCompare(b.root));
 const hasPair=p=>{const c=new Map();for(const x of p){const r=rootOf.get(x.word);if(r)c.set(r,(c.get(r)||0)+1)}return [...c].some(([,n])=>n>=2)};
 let chosenSel=base,groupApplied=hasPair(base.pick)?'already_in_pick':null;
 if(!groupApplied&&reviewCount>=3){
  const keepFresh=base.pick.filter(x=>x.fresh).map(x=>x.word);
  for(const g of groups){
   for(const size of [3,2]){
    if(g.members.length<size)continue;
    const trial=select(g.members.slice(0,size));
    const inPick=g.members.filter(x=>trial.pick.includes(x)).length;
    if(inPick>=2&&trial.pick.length===base.pick.length&&keepFresh.every(w=>trial.pick.some(x=>x.word===w))&&trial.focusUsed>=Math.min(focusMin,base.focusUsed)){
     chosenSel=trial;groupApplied=g.root;break;
    }
   }
   if(groupApplied)break;
  }
 }
 const pick=chosenSel.pick,notes=chosenSel.notes;
 let {recentUsed,heavyUsed,focusUsed,freshUsed}=chosenSel;
 const reviewGroups=groups.slice(0,6).map(g=>({root:g.root,words:g.members.map(x=>x.word),in_recommendation:g.members.filter(x=>pick.includes(x)).map(x=>x.word)}));
 const used=new Set(pick.map(x=>x.word));
 // Review cycle (2026-10-14, user decision): when the AM has fewer than 10 new words, the free cards go to review-cycle
 // words, half to the weakest words and half to the words longest unseen in any lesson; either half fills the other's gap.
 let cycle=null;
 if(!pmRules&&cycleCount>0){
  const rest=cardUsable.filter(x=>!used.has(x.word)&&!x.legacy);
  const weakScore=x=>(x.fresh?100:0)+(x.focus?30:0)+({1:20,2:12,3:6}[x.priority]||0)+Math.min(x.wrong_count||0,5)*3;
  const staleOf=x=>x.stale_days==null?60:x.stale_days; // never seen in the long history = treat as very stale
  const weak=rest.slice().sort((a,b)=>(!!a.passed-!!b.passed)||weakScore(b)-weakScore(a)||b.score-a.score||a.word.localeCompare(b.word));
  const stale=rest.slice().sort((a,b)=>(!!a.passed-!!b.passed)||staleOf(b)-staleOf(a)||b.score-a.score||a.word.localeCompare(b.word));
  const chosen=[],taken=new Set();let heavy=pick.filter(x=>x.count>=3).length;
  const grab=(list,n,tag)=>{for(const x of list){if(chosen.filter(c=>c.tag===tag).length>=n)break;if(taken.has(x.word))continue;if(x.count>=3&&heavy>=1)continue;if(x.count>=3)heavy++;taken.add(x.word);chosen.push({word:x.word,tag,weak_score:weakScore(x),stale_days:x.stale_days})}};
  const nWeak=Math.ceil(cycleCount/2);
  grab(weak,nWeak,'weak');grab(stale,cycleCount-chosen.length,'stale');
  if(chosen.length<cycleCount)grab(weak,cycleCount-chosen.filter(c=>c.tag==='stale').length,'weak');
  // Card groups (2026-11-17, user decision, REVIEW-PHASE.md 2.3): words that belong together are learned together. Up to
  // two groups of 2-3: same root first, then look-alike spellings (anagram, or one letter apart at 5+ letters). A group
  // is formed from words already chosen, or by swapping a 'stale' filler for a partner from the same eligible pool;
  // 'weak' picks (errors, weakest words) are never swapped out. Group members are listed next to each other.
  const groupsOut=[],inGroup=w=>groupsOut.some(g=>g.words.includes(w));
  const lev=(a,b)=>{const m=a.length,n=b.length,d=Array.from({length:m+1},(_,i)=>[i]);for(let j=1;j<=n;j++)d[0][j]=j;for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n]};
  const sameRoot=(a,b)=>!!rootOf.get(a)&&rootOf.get(a)===rootOf.get(b);
  const lookAlike=(a,b)=>{if(a===b||/\s/.test(a+b)||a[0]!==b[0]||sameRoot(a,b)||Math.min(a.length,b.length)<4)return false;
   if(a.length===b.length&&[...a].sort().join('')===[...b].sort().join(''))return true;return Math.min(a.length,b.length)>=5&&lev(a,b)===1};
  const kindOf=(a,b)=>a===b?null:sameRoot(a,b)?'same_root':lookAlike(a,b)?'look_alike':null;
  if(chosen.length>=2)for(const groupKind of ['same_root','look_alike'])for(const anchor of chosen.slice()){
   if(groupsOut.length>=2)break;if(!chosen.includes(anchor)||inGroup(anchor.word))continue;
   const mates=chosen.filter(c=>c!==anchor&&!inGroup(c.word)&&kindOf(anchor.word,c.word)===groupKind);
   if(mates.length){const g=[anchor,...mates].slice(0,3);groupsOut.push({kind:kindOf(anchor.word,mates[0].word),key:rootOf.get(anchor.word)||anchor.word,words:g.map(c=>c.word)});continue}
   const partner=rest.find(x=>!taken.has(x.word)&&kindOf(anchor.word,x.word)===groupKind&&!(x.count>=3&&heavy>=1));if(!partner)continue;
   let slot=-1;for(let i=chosen.length-1;i>=0;i--)if(chosen[i].tag==='stale'&&chosen[i]!==anchor&&!inGroup(chosen[i].word)){slot=i;break}
   if(slot<0)continue;
   taken.delete(chosen[slot].word);taken.add(partner.word);if(partner.count>=3)heavy++;
   chosen[slot]={word:partner.word,tag:'group',group_with:anchor.word,weak_score:weakScore(partner),stale_days:partner.stale_days};
   groupsOut.push({kind:kindOf(anchor.word,partner.word),key:rootOf.get(anchor.word)||anchor.word,words:[anchor.word,partner.word]});
  }
  if(groupsOut.length){const order=[];for(const c of chosen){if(order.includes(c))continue;const g=groupsOut.find(g=>g.words.includes(c.word));
   if(g)g.words.forEach(w=>{const m=chosen.find(x=>x.word===w);if(m&&!order.includes(m))order.push(m)});else order.push(c)}chosen.splice(0,chosen.length,...order)}
  cycle={active:true,cycle_count:cycleCount,cycle_words:chosen.map(c=>c.word),weak:chosen.filter(c=>c.tag==='weak').map(c=>c.word),stale:chosen.filter(c=>c.tag==='stale').map(c=>c.word),group:chosen.filter(c=>c.tag==='group').map(c=>c.word),groups:groupsOut,detail:chosen};
  if(chosen.length<cycleCount)notes.push('review_cycle_short:'+chosen.length+'/'+cycleCount);
  chosen.forEach(c=>used.add(c.word));
 }
 const deferred=usable.filter(x=>x.fresh&&!used.has(x.word)).map(x=>x.word);
 if(deferred.length)notes.push('fresh_errors_deferred_to_next_lesson:'+deferred.join(','));
 const amSet=new Set(amVocab.map(norm));
 const appBase=items.filter(x=>!used.has(x.word)&&!x.am_core&&!x.legacy&&!(L&&x.blocked&&!amSet.has(x.word))),appOpen=appBase.filter(x=>!x.card_recent);
 const apps=pmRules&&applicationCount>0?(appOpen.length>=applicationCount?appOpen:appBase).sort((a,b)=>(amSet.has(b.word)-amSet.has(a.word))||(!!a.passed-!!b.passed)||b.score-a.score||a.word.localeCompare(b.word))
  .slice(0,6).map(x=>({word:x.word,from_today_am_vocab:amSet.has(x.word),fresh:x.fresh,hard:x.hard})):[];
 // Words actively used very recently (or on a streak): keep them out of tonight's reading/dialogue/examples too.
 const avoid=L?items.filter(x=>!used.has(x.word)&&!amSet.has(x.word)&&x.blocked_by.some(r=>r.startsWith('active_')||r.startsWith('streak_'))).map(x=>x.word).sort():[];
 return {date,session,review_cycle:cycle,card_weekly:cardInfo?{...cardInfo,blocked_count:cardInfo.blocked.length,blocked:cardInfo.blocked.slice(0,40)}:null,review_sweep:sweepInfo?{...sweepInfo,passed_count:sweepInfo.passed.length,passed:sweepInfo.passed.slice(0,40)}:null,review_pool_size:items.length,recent_window_days:recentCfg?recentCfg.days:null,
  eligible_review:usable.map(x=>x.word),recommended_review:pick.map(x=>x.word),recommended_detail:pick,
  counts:{recent4:recentUsed,focus:focusUsed,heavy_3plus:heavyUsed,fresh_errors:freshUsed,fresh_error_cap:Number.isFinite(errCap)?errCap:null},
  fresh_errors_deferred:deferred,application_candidates:apps,avoid_in_text:avoid,notes,ranking_top:items.filter(x=>!x.blocked).slice(0,25),
  review_groups:reviewGroups,review_group_applied:groupApplied};
}

/** All Indonesian text of a lesson (reading, sentences, dialogue, example sentences) plus the core word lists. Lower-cased. */
function lessonText(L){
 const t=[];
 if(L&&L.reading&&L.reading.text)t.push(L.reading.text);
 for(const x of (L&&L.sentences)||[])t.push(typeof x==='string'?x:(x&&(x.id||x.text||x.indo))||'');
 if(L&&L.dialogue&&Array.isArray(L.dialogue.lines))for(const l of L.dialogue.lines)t.push((l&&l.id)||'');
 for(const v of (L&&L.vocab)||[])t.push((v&&(v.example||''))+' '+word(v));
 for(const v of (L&&L.review_vocab)||[])t.push(word(v));
 return t.join(' \n ').toLowerCase();
}
/** Text used for natural recurrence only (2026-10-15): lessonText plus the AM output and PM rewrite reference answers,
 * where extra review words may also be placed. The exposure ledger keeps using lessonText, so validator cooldowns do
 * not change. */
function recurrenceText(L){
 const t=[lessonText(L)];
 if(L&&L.output&&L.output.reference_answer)t.push(String(L.output.reference_answer));
 if(L&&L.confusable_pair&&typeof L.confusable_pair==='object'){
  for(const ex of (L.confusable_pair.examples||[]))if(ex&&ex.id)t.push(String(ex.id));
  if(L.confusable_pair.summary_id)t.push(String(L.confusable_pair.summary_id));
 }
 if(L&&L.lesson_focus&&Array.isArray(L.lesson_focus.patterns)){
  for(const p of L.lesson_focus.patterns){
   if(p&&p.example)t.push(String(p.example));
   if(p&&Array.isArray(p.extra_examples)){
    for(const ex of p.extra_examples){const s=ex&&(ex.id||ex.text);if(s)t.push(String(s));}
   }
  }
 }
 if(L&&L.natural_expressions&&Array.isArray(L.natural_expressions.options)){
  for(const o of L.natural_expressions.options)if(o&&o.id)t.push(String(o.id));
 }
 for(const r of (L&&L.rewrite)||[])t.push(String((r&&r.reference_answer)||''));
 if(L&&L.review&&!Array.isArray(L.review)&&L.review.retell_reference)t.push(String(L.review.retell_reference)); // 2026-11-16 slim PM retell (REVIEW-PHASE.md 3.1)
 return t.join(' \n ').toLowerCase();
}
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// Whole-word match that also accepts the enclitics -nya/-lah/-kah/-pun/-ku/-mu (2026-10-15: 'kendalanya' counts as kendala).
// Lessons completed before the target slot: earlier dates, plus the same day's 08:00 when the target is 18:00.
const before=(h,date,session)=>h.date<date||(session==='pm'&&h.date===date&&h.session==='am');
const wordRe=w=>new RegExp('(^|[^a-z])'+reEsc(w)+'(?:nya|lah|kah|pun|ku|mu)?([^a-z]|$)');
const hashStr=x=>{let h=0;for(const c of x)h=(h*31+c.charCodeAt(0))>>>0;return h};

/**
 * Natural recurrence: pending-review words (A ∩ D, from runtime.review_pool + runtime.recurrence_pool) ranked by how long
 * ago they last appeared ANYWHERE in a lesson (text or core). Used to weave them into reading / dialogue / examples.
 * Never counts as core review, never overrides eligibility; mastered words are not in these pools.
 * Unknown history is treated as 45 days so a matching miss (inflection) cannot lock a word at the top forever.
 */
function naturalRecurrence({date,runtime,longHistory,exclude=[],count=12,session='am'}){
 const at=Date.parse(date+'T00:00:00Z'),ex=new Set(exclude.map(norm));
 const rows=new Map();
 for(const v of (runtime.review_pool||[]))rows.set(word(v),{word:word(v),priority:Number(v[1]),cn:String(v[5]||'')});
 for(const v of (runtime.recurrence_pool||[]))if(!rows.has(word(v)))rows.set(word(v),{word:word(v),priority:Number(v[1]),cn:String(v[2]||'')});
 const res=[...rows.values()].filter(r=>r.word&&!ex.has(r.word)).map(r=>[r,wordRe(r.word)]);
 const last=new Map(),n14=new Map();
 // For an evening lesson the same day's 08:00 text counts too (2026-10-15 fix: words used that morning were recommended again).
 const lessons=(longHistory||[]).filter(h=>h&&['am','pm'].includes(h.session)&&before(h,date,session)).sort((a,b)=>(a.date+a.session).localeCompare(b.date+b.session));
 for(const h of lessons){
  const text=recurrenceText(h),age=Math.round((at-Date.parse(h.date+'T00:00:00Z'))/DAY);
  for(const [r,re] of res)if(re.test(text)){last.set(r.word,age);if(age<=14)n14.set(r.word,(n14.get(r.word)||0)+1)}
  // later lessons overwrite earlier ones, so `last` ends up as the most recent appearance
 }
 const out=res.map(([r])=>({word:r.word,cn:r.cn,priority:r.priority,legacy:r.priority===5,days_since_any_appearance:last.has(r.word)?last.get(r.word):null,appearances_14d:n14.get(r.word)||0}))
  .map(x=>({...x,_d:x.days_since_any_appearance==null?45:x.days_since_any_appearance}))
  .sort((a,b)=>b._d-a._d||a.priority-b.priority||(hashStr(a.word+date)-hashStr(b.word+date))||a.word.localeCompare(b.word))
  .slice(0,count).map(({_d,...x})=>x);
 return {date,pool_size:rows.size,count:out.length,candidates:out,
  guidance:'Weave these into reading / dialogue / example sentences (about 6-8 per lesson, earlier entries first). They do not count as core review or application and never replace them.'};
}

/**
 * Overused in text (2026-10-15): pending-review words that already appeared in the free text of at least `max` of the
 * last `window` completed lessons. Not banned (common words must stay natural), but never woven in on purpose, so the
 * text budget goes to stale words instead.
 */
function overusedInText({date,runtime,longHistory,window=6,max=3,session='am'}){
 const pend=new Set();
 for(const v of [...(runtime.review_pool||[]),...(runtime.recurrence_pool||[])]){const w=word(v);if(w)pend.add(w)}
 const lessons=(longHistory||[]).filter(h=>h&&['am','pm'].includes(h.session)&&before(h,date,session))
  .sort((a,b)=>(a.date+a.session).localeCompare(b.date+b.session)).slice(-window);
 const n=new Map(),res=[...pend].map(w=>[w,wordRe(w)]);
 for(const h of lessons){const text=recurrenceText(h);for(const [w,re] of res)if(re.test(text))n.set(w,(n.get(w)||0)+1)}
 return [...n].filter(([,c])=>c>=max).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([w,c])=>({word:w,lessons:c}));
}

module.exports={config,analyze,checkCore,checkPm,checkExposure,activeWords,rank,naturalRecurrence,overusedInText,wordRe,lessonText,recurrenceText,lastExposureDays,staleBonus,eligibleAlternatives,word,ws,norm};
