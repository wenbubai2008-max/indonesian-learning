#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {checkCore,checkPm,checkExposure,config}=require('./review-rotation');
const {checkFocus}=require('./lesson-focus-rotation');
const RP=require('./review-phase');
const TWP=require('./theme-word-pool');
const {lessonDay}=require('./lesson-day');
// Allow Indonesian attached possessives/particles, e.g. niatnya, without substring matches.
const hasMember=(txt,w)=>{
 const tokens=v=>String(v||'').toLowerCase().split(/[^a-z]+/).filter(Boolean).join(' ');
 const text=' '+tokens(txt)+' ';
 w=tokens(w);if(!w)return false;
 return ['', 'nya','ku','mu','lah','kah','pun'].some(s=>text.includes(' '+w+s+' '));
};
// Only a real correct answer may demonstrate a selected vocabulary target.
function quizTargetEligible(q,allowed){
 const target=String(q?.target||'').trim().toLowerCase();
 if(!target||!allowed.has(target))return false;
 const options=Array.isArray(q?.options)?q.options:[];
 const answer=options.length&&Number.isInteger(q?.answer_index)?options[q.answer_index]:q?.answer;
 return typeof answer==='string'&&hasMember(answer,target);
}
// data/theme-words.json, read once per process; a missing / broken file means no theme-word rule (null).
let THEME_WORDS_CACHE;
function loadThemeWords(){if(THEME_WORDS_CACHE===undefined){try{THEME_WORDS_CACHE=JSON.parse(fs.readFileSync(path.join(__dirname,'..','..','data','theme-words.json'),'utf8'))}catch(e){THEME_WORDS_CACHE=null}}return THEME_WORDS_CACHE}

/** Only completed core-review exposures count; a PM application is not another core review. */
function collectReviewHistory(index,targetDate,targetSession,load){
 const at=Date.parse(targetDate+'T00:00:00Z');
 if(!Number.isFinite(at))throw Error('Invalid target date for review history');
 const history=[];
 for(const row of index.dates||[]){
  const d=Date.parse(String(row.date||'')+'T00:00:00Z');
  if(!Number.isFinite(d)||d<at-7*86400000||d>at)continue;
  for(const session of ['am','pm']){
   if(row[session]!==true)continue;
   if(row.date===targetDate&&(targetSession==='am'||session!=='am'))continue;
   const p='data/daily/'+row.date+'-'+session+'.json';
   const lesson=load(p);
   if(!lesson||lesson.date!==row.date||lesson.session!==session)throw Error('Completed review history missing or mismatched: '+p);
   history.push(lesson);
  }
 }
 return history;
}

// 2026-10-18 (user decision): every lesson from this date carries lesson_focus — 3 of the lesson's own words and 2
// sentence patterns whose example is taken word for word from the lesson. Earlier lessons may lack it (optional there).
const FOCUS_REQUIRED_FROM="2026-10-18 18:00"; // first required lesson (that morning was already published)
// 2026-10-22 (user review, LESSON-QUALITY 7d): learner-facing text must not carry the generator's internal vocabulary
// (the 10-21 PM showed "runtime.oral_new_pool", "（hard）", "application" in usage notes). Field values only; the
// English gloss (en) and structural fields are not checked. Applies to lessons dated from JARGON_FROM.
const JARGON_FROM="2026-10-23";
const CHOICE_LANGUAGE_FROM="2026-12-17";
const JARGON=/runtime|\b[a-z]+_pool\b|source_group|is_oral_new|\bis_new\b|exposure_ledger|natural_recurrence|review_cycle|cycle_vocab|review_vocab|lesson_focus|validator|（hard）|\(hard\)|hard\s*词|hard=|\bapplication\b/i;
const JARGON_SKIP=new Set(["en","source_group","session","write_status","date","time","day","group"]);
const validate=function validate({lesson,index,runtime,rules,expectedDate,expectedSession,sameDayAm,previousPm,reviewHistory,getEligibleReview,focusRequiredFrom,jargonFrom,choiceLanguageFrom,reviewPhase,themes,weekAms,themeWords,baselineRoot,confusableContext}) {
  const errors=[], add=(code,detail)=>errors.push({code,detail});
  const check=(c,code,detail)=>{if(!c)add(code,detail);return !!c};
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
  const str=x=>typeof x==="string"&&!!x.trim();
  const norm=x=>String(x==null?"":x).trim().toLowerCase().replace(/[.,!?;:，。！？；：]/g,"").replace(/\s+/g," ");
  const word=x=>norm(Array.isArray(x)?x[0]:typeof x==="string"?x:x&&x.word);
  const ws=x=>Array.isArray(x)?x.map(word).filter(Boolean):[];
  const range=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
  const count=x=>String(x||"").trim().split(/\s+/).filter(Boolean).length;
  const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d||""))&&!isNaN(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
  if(!lesson||typeof lesson!=="object"||Array.isArray(lesson))return {ok:false,errors:[{code:"LESSON_INVALID",detail:"Candidate must be a JSON object"}]};
  if(!index||!Array.isArray(index.dates)||!runtime||!rules)return {ok:false,errors:[{code:"INPUT_INVALID",detail:"Index, runtime and rules required"}]};
  const date=expectedDate, session=expectedSession,time=session==="am"?"08:00":"18:00";
  if(!validDate(date)||!["am","pm"].includes(session))return {ok:false,errors:[{code:"TARGET_INVALID",detail:"Explicit date/session required"}]};
  // Review phase (2026-10-25, dormant until the learner switches data/review-phase.json on): P=false keeps every
  // count and rule below exactly as before; C then equals the old hard-coded numbers.
  const phase=reviewPhase===undefined?RP.load(baselineRoot,date):reviewPhase,P=RP.on(phase,date),C=RP.counts(phase,date);
  // Weekly serial story (2026-11-16 user decision, REVIEW-PHASE.md 2.1): from story.from on, a review-phase 08:00 lesson's
  // reading is one episode of this week's story. SP=null (off, before story.from, or 18:00) keeps every rule below unchanged.
  // weekAms = this theme week's earlier AM lessons; when the caller does not pass them they are read from data/daily.
  // Optional card field everyday (2026-11-17, LESSON-QUALITY.md 7e): how Indonesians usually say it day to day.
  check((Array.isArray(lesson.vocab)?lesson.vocab:[]).every(v=>!v||v.everyday===undefined||str(v.everyday)),"VOCAB_EVERYDAY_INVALID","vocab[].everyday, when present, is a non-empty string");
  // Slim 18:00 back half (2026-11-16 user decision, REVIEW-PHASE.md 3.1). SL=false keeps the old PM contract unchanged.
  const SL=session==="pm"&&RP.pmSlim(phase,date);
  // Lighter 18:00 lesson built around one dialogue (2026-12-01 user decision, REVIEW-PHASE.md 3.2). PL=null keeps every PM rule unchanged.
  const PL=session==="pm"&&typeof RP.pmLite==="function"?RP.pmLite(phase,date):null;
  // Lighter 08:00 writing (2026-12-03 user decision, REVIEW-PHASE.md 2.6): same structure, thin cards, 3-sentence output.
  const AL=session==="am"&&typeof RP.amLite==="function"?RP.amLite(phase,date):null,TC=PL||AL;
  // Slim 08:00 back half (2026-11-17 user decision, REVIEW-PHASE.md 2.2). AS=false keeps the old AM contract unchanged.
  const AS=session==="am"&&RP.amSlim(phase,date);
  // 中文 → 选印尼语 sentence quiz items (2026-11-17 user decision, REVIEW-PHASE.md 2.5). AZ=false keeps the old AM quiz contract.
  const AZ=session==="am"&&typeof RP.amZh2id==="function"&&RP.amZh2id(phase,date);
  // 2026-12-27 (user decision): from am_confusable.from, fixed AM output is retired and replaced by optional confusable_pair.
  const AC=session==="am"&&typeof RP.amConfusable==="function"&&RP.amConfusable(phase,date);
  // 2026-12-27 (user decision): from pm_interact.from, learner uses shared AM pattern, practice supports intent/keywords, rewrite hints/frame collapsed.
  const PI=session==="pm"&&typeof RP.pmInteract==="function"&&RP.pmInteract(phase,date);
  // 2027-01-02 (curriculum upgrade): date-effective 5-module AM/PM contract from curriculum_v2.from (2027-01-03).
  const V2=typeof RP.curriculumV2==="function"?RP.curriculumV2(phase,date):null;
  const SP=session==="am"&&RP.storyRule(phase,date)?RP.storyPlan(phase,date,weekAms===undefined?RP.weekAms(phase,date):weekAms):null;
  check(rules.version===4&&runtime.version===4&&runtime.rules_version===4&&Number.isSafeInteger(runtime.stats?.master_unique)&&runtime.stats.master_unique>0,"RULE_RUNTIME_MISMATCH","Rules/runtime v4 and valid source statistics required");
  check(Number.isFinite(Date.parse(runtime.generated_at||"")),"RUNTIME_INVALID","Runtime generated_at invalid");
  const seen=new Set(),stamps=[];
  for(const row of index.dates){
    if(!row||!validDate(row.date)||seen.has(row.date))add("INDEX_INVALID","Invalid/duplicate index date");
    if(row&&validDate(row.date)){
      seen.add(row.date);
      if(row.am===true)stamps.push(row.date+" 08:00");
      if(row.pm===true)stamps.push(row.date+(row.date>="2026-09-16"?" 18:00":" 19:00"));
    }
  }
  const latest=[...seen].sort().at(-1),watermark=stamps.sort().at(-1)||"";
  check(index.updated===latest,"INDEX_INVALID","index.updated must be newest index date");
  check(runtime.lesson_watermark===watermark,"BASELINE_SYNC_STALE","Runtime watermark differs from completed index: expected "+watermark);
  const existing=index.dates.find(r=>r?.date===date);
  check(!existing||existing[session]!==true,"ALREADY_PUBLISHED","This lesson session is already marked published");
  check(lesson.date===date&&lesson.session===session&&lesson.time===time,"IDENTITY_MISMATCH","Lesson date/session/time differs from target");
  check(str(lesson.title)&&lesson.title.startsWith(time),"TITLE_INVALID","Title must start with canonical time");
  check(Number.isInteger(lesson.day)&&lesson.day>0,"DAY_INVALID","Lesson day must be positive integer");
  const canonicalDay=lessonDay(index,date);
  if(canonicalDay!==null)check(lesson.day===canonicalDay,"DAY_MISMATCH","Expected index-derived Day "+canonicalDay);
  const newPool=new Set(ws(runtime.new_pool)),dont=new Set(ws(runtime.new_pool_dont)),fuzzy=new Set(ws(runtime.new_pool_fuzzy)),unclassified=new Set(ws(runtime.new_pool_unclassified)),reviewPool=new Set(ws(runtime.review_pool)),oral=new Set(ws(runtime.oral_new_pool)),oralDont=new Set(ws(runtime.oral_new_pool_dont));
  const unifiedQuiz=!!runtime.personal_bank&&typeof rules.quiz_target_eligibility_from==="string"&&date>=rules.quiz_target_eligibility_from;
  const pool=(w,set,code)=>check(set.has(w),code,"Ineligible word: "+w);
  const vocab=Array.isArray(lesson.vocab)?lesson.vocab:[],vw=vocab.map(v=>word(v));
  check(vw.length===vocab.length&&vw.every(Boolean)&&new Set(vw).size===vw.length,"CORE_WORDS_INVALID","Core vocab must have non-empty, unique identities");
  const fields=session==="am"?["word","display","audio_text","cn","en","root","root_cn","formation","example","example_cn","synonym_note","is_oral_new"]:["word","display","audio_text","cn","en","root","root_cn","formation","example","example_cn","synonym_note","usage_note","source_group","is_new","is_oral_new"];
  vocab.forEach((v,i)=>{
    fields.forEach(f=>check(has(v,f),"VOCAB_FIELD_MISSING","vocab["+i+"] "+f));
    ["word","display","audio_text","cn","en","formation","example","example_cn",...(TC?[]:["synonym_note"])].forEach(f=>check(str(v?.[f]),"VOCAB_FIELD_EMPTY","vocab["+i+"] "+f));
    if(AL)check(typeof v?.synonym_note==="string"&&String(v.formation||"").length<=AL.card_note_max&&String(v.synonym_note).length<=AL.card_note_max,"PHASE_AM_LITE_CARD","vocab["+i+"] "+word(v)+": formation and synonym_note at most "+AL.card_note_max+" characters each (synonym_note may be \"\")");
    // Thin cards (3.2): formation one short line; synonym_note only when a word really has a confusable partner ("" otherwise).
    if(PL)check(typeof v?.synonym_note==="string"&&String(v.formation||"").length<=PL.card_note_max&&String(v.synonym_note).length<=PL.card_note_max,"PHASE_PM_LITE_CARD","vocab["+i+"] "+word(v)+": formation and synonym_note at most "+PL.card_note_max+" characters each (synonym_note may be \"\")");
    if(str(v?.root))check(str(v.root_cn),"ROOT_CN_MISSING","vocab["+i+"] root_cn");
    check(typeof v?.is_oral_new==="boolean","VOCAB_ORAL_FLAG","vocab["+i+"] flag");
    if(V2&&str(v?.example))check(hasMember(v.example,word(v)),"V2_VOCAB_EXAMPLE_MISSING","vocab["+i+"] example must contain the word "+word(v));
  });
  {const rd=V2?(session==="am"?V2.am_reading:V2.pm_intro):SP?SP.reading:PL?PL.intro:session==="am"?C.am_reading:RP.LEGACY.am_reading;
  const rwc=V2?RP.countIndonesianWords(lesson.reading?.text):count(lesson.reading?.text);
  check(range(rwc,rd[0],rd[1])&&str(lesson.reading?.cn),"READING_INVALID",(PL||V2&&session==="pm"?"Background before the dialogue: ":"")+rd[0]+"-"+rd[1]+" Indonesian words plus Chinese required (got "+rwc+")");
  if(V2&&session==="am"){
    const paras=String(lesson.reading?.text||"").split(/\r?\n\s*\r?\n/).map(p=>p.trim()).filter(Boolean);
    check(range(paras.length,V2.am_paragraphs[0],V2.am_paragraphs[1]),"V2_AM_PARAGRAPHS","AM reading must have "+V2.am_paragraphs.join("-")+" natural paragraphs (got "+paras.length+")");
  }
  if(PL)check(lesson.reading?.intro===true,"PHASE_PM_LITE_INTRO","reading.intro must be true: the 18:00 reading is now the background shown before the dialogue");}
  const choice=(q,i,label)=>{
    const opts=Array.isArray(q?.options)?q.options:[],a=q?.answer_index;
    const valid=opts.length>=2&&opts.every(str)&&new Set(opts.map(norm)).size===opts.length&&Number.isInteger(a)&&a>=0&&a<opts.length;
    check(valid&&str(q?.[label])&&str(q?.explain),"QUESTION_INVALID","Question "+(i+1)+" schema");
    // Only the ordinary AM quiz and PM choice enter this helper. The active AM translation contract is exempt.
    if(date>=(choiceLanguageFrom??CHOICE_LANGUAGE_FROM)&&!(session==="am"&&AZ&&q?.kind==="zh2id")){
      const prompt=q?.[label];
      check(str(prompt)&&/[A-Za-z]/.test(prompt)&&!/\p{Script=Han}/u.test(prompt),"CHOICE_PROMPT_LANGUAGE","Question "+(i+1)+": ordinary choice prompt must be Indonesian, without Chinese; preserve AM zh2id and PM fill/order");
    }
    if(valid&&has(q,"answer"))check(norm(q.answer)===norm(opts[a]),"ANSWER_MISMATCH","Question "+(i+1)+" answer vs index");
    return valid?norm(opts[a]):"";
  };
  // Review cycle (2026-10-14): words in the same-day AM's cycle_vocab are old words reviewed at 08:00, not new words.
  const amCycleWords=new Set(ws(sameDayAm?.cycle_vocab));
  const amNewWords=new Set(ws(sameDayAm?.vocab).filter(w=>!amCycleWords.has(w))),amReviewWords=new Set([...ws(sameDayAm?.review_vocab),...amCycleWords]);
  const amWords=new Set([...amNewWords,...amReviewWords]);
  if(session==="am"){
    if(!P)check(vocab.length===10,"AM_CORE_COUNT","Exactly 10 new words required");
    else check(range(vocab.length,C.am_cards[0],C.am_cards[1]),"AM_CORE_COUNT","Review phase: "+C.am_cards.join("-")+" word cards");
    const N=P?vocab.length:10; // cards to fill (review phase: whatever the lesson has within its range)
    const prevDate=new Date(Date.parse(date+"T00:00:00Z")-86400000).toISOString().slice(0,10);
    const previousPublished=index.dates.some(r=>r?.date===prevDate&&r.pm===true);
    if(!previousPublished)previousPm=undefined;
    if(previousPublished)check(previousPm?.write_status==="lesson_complete","PREVIOUS_PM_INVALID","Indexed previous PM must be available and complete");
    const prevNew=new Set(previousPm?.write_status==="lesson_complete"?ws(previousPm.new_words):[]);
    if(previousPm){
      check(previousPm.date===prevDate&&previousPm.session==="pm","PREVIOUS_PM_INVALID","Previous PM date/session mismatch");
      prevNew.forEach(w=>check(!newPool.has(w),"BASELINE_SYNC_STALE","Previous PM word still new: "+w));
    }
    const availDont=[...dont].filter(w=>newPool.has(w)&&!prevNew.has(w));
    // Review cycle (2026-10-14, user decision): when fewer than 10 legal new words remain, the AM teaches every remaining
    // new word and fills the rest of its 10 cards with review-cycle words, listed in root cycle_vocab (all from review_pool).
    const availNew=[...newPool].filter(w=>!prevNew.has(w)&&!unclassified.has(w)&&(dont.has(w)||fuzzy.has(w)));
    const amCycle=availNew.length<N,cycleVocab=ws(lesson.cycle_vocab);
    const newPart=amCycle?vw.filter(w=>newPool.has(w)):vw;
    if(!amCycle)check(!has(lesson,"cycle_vocab")||cycleVocab.length===0,"CYCLE_NOT_ACTIVE","cycle_vocab is only allowed when fewer than "+N+" legal new words remain ("+availNew.length+" available)");
    else{
      const cyc=vw.filter(w=>!newPool.has(w));
      check(availNew.every(w=>vw.includes(w)),"CYCLE_NEW_REQUIRED","Review cycle: teach every remaining new word first; missing "+availNew.filter(w=>!vw.includes(w)).join(", "));
      check(Array.isArray(lesson.cycle_vocab)&&JSON.stringify([...cyc].sort())===JSON.stringify([...cycleVocab].sort()),"CYCLE_VOCAB_MISMATCH","cycle_vocab must list exactly the vocab words that are not new: "+cyc.join(", "));
      cyc.forEach(w=>{pool(w,reviewPool,"CYCLE_WORD_INELIGIBLE");const v=vocab.find(x=>word(x)===w);check(v&&v.is_oral_new===false,"CYCLE_ORAL_FLAG",w)});
    }
    newPart.forEach(w=>{pool(w,newPool,"NEW_WORD_INELIGIBLE");check(dont.has(w)||fuzzy.has(w),"NEW_MEMORY_POOL_INVALID",w);check(!unclassified.has(w),"UNCLASSIFIED_NEW_WORD",w);check(!prevNew.has(w),"CROSS_DAY_NEW_REPEAT",w)});
    if(!amCycle){
      if(availDont.length>=N)check(vw.every(w=>dont.has(w)),"AM_DONT_PRIORITY",N+" available dont -> choose "+N+" dont");
      else check(vw.filter(w=>dont.has(w)).length===availDont.length,"AM_DONT_PRIORITY","Exhaust dont before fuzzy fallback");
    }
    const oralEligible=[...oral].filter(w=>newPool.has(w)&&!prevNew.has(w));
    const oralDontEligible=oralEligible.filter(w=>dont.has(w));
    const oralFuzzyEligible=oralEligible.filter(w=>fuzzy.has(w));
    const dontSlots=Math.min(N,availDont.length),fuzzySlots=N-dontSlots;
    // Oral priority must never require a fuzzy word when AM's dont-first contract forbids it.
    const feasibleOral=Math.min(dontSlots,oralDontEligible.length)+Math.min(fuzzySlots,oralFuzzyEligible.length);
    const marked=vocab.filter(v=>v?.is_oral_new).map(word);
    marked.forEach(w=>pool(w,oral,"ORAL_INELIGIBLE"));
    if(feasibleOral>=2)check(marked.length>=2,"ORAL_COUNT","Two oral new words feasible within AM dont/fuzzy slots");
    if(oralDontEligible.length>0)check(marked.filter(w=>oralDont.has(w)).length>=Math.min(2,oralDontEligible.length,dontSlots),"ORAL_DONT_PRIORITY","Oral dont first");
    const rv=lesson.review_vocab,rw=Array.isArray(rv)?rv.map(norm):[];
    check(Array.isArray(rv)&&range(rv.length,4,6)&&rv.every(str)&&new Set(rw).size===rw.length,"AM_REVIEW_INVALID","4-6 unique review_vocab strings required");
    rw.forEach(w=>{pool(w,reviewPool,"REVIEW_INELIGIBLE");check(!vw.includes(w),"REVIEW_NEW_OVERLAP",w)});
    if(V2){
      // 2027-01-02 (curriculum_v2): fixed 5 sentences retired; if legacy sentences is provided it must be an array of bilingual objects, never forced to 5.
      if(lesson.sentences!==undefined){
        check(Array.isArray(lesson.sentences)&&lesson.sentences.every(x=>str(x?.text)&&str(x?.cn)),"AM_SENTENCES_INVALID","Optional sentences must be bilingual {text, cn} objects");
      }
      // 100% effective teaching-text coverage for formal review_vocab (excluding review_vocab list, Chinese, quiz options, metadata).
      const teachingParts=[
        lesson.reading?.text,
        ...vocab.map(v=>v?.example),
        ...(Array.isArray(lesson.sentences)?lesson.sentences.map(x=>x?.text||x?.id):[]),
        ...(Array.isArray(lesson.lesson_focus?.patterns)?lesson.lesson_focus.patterns.flatMap(p=>[p?.example,...(Array.isArray(p?.extra_examples)?p.extra_examples.map(e=>e?.id||e?.text):[])]):[]),
        ...(lesson.confusable_pair&&Array.isArray(lesson.confusable_pair.examples)?lesson.confusable_pair.examples.map(e=>e?.id):[]),
        lesson.confusable_pair?.summary_id
      ].filter(str).join(" \n ");
      const missingRv=rw.filter(w=>!hasMember(teachingParts,w));
      check(!missingRv.length,"V2_AM_REVIEW_COVERAGE","All review_vocab words must appear naturally in effective teaching text (reading, core pattern examples, card examples, confusable examples): "+missingRv.join(", "));
    }else{
      check(Array.isArray(lesson.sentences)&&lesson.sentences.length===5&&lesson.sentences.every(x=>str(x?.text)&&str(x?.cn)),"AM_SENTENCES_INVALID","Five bilingual sentences required");
    }
    const quiz=Array.isArray(lesson.quiz)?lesson.quiz:[];
    check(quiz.length===3,"AM_QUIZ_COUNT","3 AM quiz questions required");
    const ans=quiz.map((q,i)=>(V2&&i===2&&q?.type==="fill")?norm(q.answer):choice(q,i,"question"));
    const zq=quiz.filter(q=>q&&q.kind==="zh2id");
    const targetQs=quiz.filter(q=>q&&str(q.target));
    check(ans.some(a=>rw.includes(a))||((AZ||V2)&&targetQs.some(q=>rw.includes(norm(q.target)))),"AM_REVIEW_QUIZ_MISSING","One correct answer (or target) must be review_vocab");
    if(V2){
      const CJK=/[\u3400-\u9fff]/,taught=new Set([...rw,...vw]);
      const qWords=RP.countQuizIndonesianWords(quiz);
      check(qWords<=V2.am_quiz_word_max,"V2_AM_QUIZ_WORD_MAX","AM quiz Indonesian words (stems + options) must be <= "+V2.am_quiz_word_max+" (got "+qWords+")");
      // Q1: reading comprehension (Indonesian prompt, 4 short options)
      if(quiz[0])check(Array.isArray(quiz[0].options)&&quiz[0].options.length===4&&!CJK.test(String(quiz[0].question||"")),"V2_AM_QUIZ_SHAPE","Q1 must be Indonesian reading comprehension with 4 short options");
      // Q2: Chinese -> Indonesian sentence (zh2id, 4 options)
      if(quiz[1])check(quiz[1].kind==="zh2id"&&CJK.test(String(quiz[1].question||""))&&Array.isArray(quiz[1].options)&&quiz[1].options.length===4&&str(quiz[1].target)&&taught.has(norm(quiz[1].target)),"V2_AM_QUIZ_SHAPE","Q2 must be zh2id with Chinese prompt, 4 Indonesian options, and valid target");
      // Q3: vocab / collocation / context (fill or short choice options, valid distinct target)
      if(quiz[2]){
        const q3=quiz[2],isFill=q3.type==="fill",isChoice=Array.isArray(q3.options)&&q3.options.length>=2;
        if(isFill){
          const stem=String(q3.question||q3.prompt||"");
          const blanks=(stem.match(/_{2,}/g)||[]).length;
          check(str(stem)&&blanks===1&&str(q3.answer)&&str(q3.explain)&&str(q3.target)&&taught.has(norm(q3.target))&&hasMember(q3.answer,norm(q3.target)),"V2_AM_QUIZ_SHAPE","Q3 fill must have non-empty prompt with exactly one ___ blank, non-empty answer, explain, and eligible target matching answer");
        }else{
          check(isChoice&&str(q3.target)&&taught.has(norm(q3.target))&&str(q3.explain),"V2_AM_QUIZ_SHAPE","Q3 must be a valid vocab/collocation/context item (fill or choice) with target and explain");
        }
      }
      if(quiz[1]&&quiz[2]&&str(quiz[1].target)&&str(quiz[2].target)){
        const t1=norm(quiz[1].target),t2=norm(quiz[2].target);
        check(t1!==t2,"V2_AM_QUIZ_TARGETS","Q2 and Q3 must use distinct target words");
        check(rw.includes(t1)||rw.includes(t2),"V2_AM_QUIZ_TARGETS","At least one of Q2/Q3 target words must come from review_vocab");
      }
    }else if(AZ){
      const CJK=/[\u3400-\u9fff]/,toks=t=>new Set(norm(t).split(" ").filter(Boolean)),sim=(a,b)=>{const A=toks(a),B=toks(b);let n=0;A.forEach(x=>{if(B.has(x))n++});const u=A.size+B.size-n;return u?n/u:0};
      const taught=new Set([...rw,...vw]),targets=zq.map(q=>norm(q.target));
      check(zq.length===2&&new Set(targets).size===2,"PHASE_AM_ZH2ID_COUNT","Review phase: exactly 2 of the 3 quiz items are kind \"zh2id\" (中文 → 选印尼语) with different targets");
      zq.forEach((q,j)=>{const opts=Array.isArray(q.options)?q.options:[],a=q.answer_index,ok=opts.length===4&&Number.isInteger(a)&&a>=0&&a<4,ansText=ok?String(opts[a]):"";
        check(ok&&str(q.question)&&CJK.test(q.question)&&!q.question.toLowerCase().includes(norm(ansText))&&opts.every(o=>str(o)&&!CJK.test(o)&&toks(o).size>=3)&&str(q.target)&&taught.has(norm(q.target))&&(" "+norm(ansText)+" ").includes(" "+norm(q.target)+" ")&&str(q.point)&&str(q.explain)&&CJK.test(q.explain),
          "PHASE_AM_ZH2ID_INVALID","zh2id item "+(j+1)+": Chinese question, 4 Indonesian sentence options (3+ words, no Chinese), target = a card or review_vocab word inside the correct sentence, point and Chinese explain");
        if(ok)check(opts.every((o,k)=>k===a||sim(o,ansText)>=0.4),"PHASE_AM_ZH2ID_EASY","zh2id item "+(j+1)+": every wrong option must stay close to the correct sentence (differ in one point), not be guessable by meaning");});
    }
    quiz.forEach((q,i)=>{if(q?.type==="fill")return;const recognition=/词义|意思|含义|形式|哪一个词|哪个词|哪种形式|正确形式|识别/.test(q?.question||"");if(ans[i])check(!String(q.question||"").toLowerCase().includes(ans[i])||recognition,"AM_QUIZ_ANSWER_LEAK","Question "+(i+1)+" leaks answer")});
    if(AC){
      check(lesson.output===undefined,"PHASE_AM_OUTPUT_RETIRED","From "+phase.am_confusable.from+", fixed AM output is replaced by optional confusable_pair; omit output instead of writing placeholders");
      if(lesson.confusable_pair!==undefined){
        const cp=lesson.confusable_pair,okObj=cp&&typeof cp==="object"&&!Array.isArray(cp);
        const rawWords=okObj&&Array.isArray(cp.words)?cp.words:[];
        const cws=rawWords.map(w=>typeof w==="string"?norm(w):norm(w&&w.word)).filter(Boolean);
        const cex=okObj&&Array.isArray(cp.examples)?cp.examples:[];
        const cchk=okObj&&Array.isArray(cp.checks)?cp.checks:[];
        const cwSet=new Set(cws);
        check(okObj&&range(cws.length,2,3)&&cwSet.size===cws.length,"AM_CONFUSABLE_INVALID","confusable_pair.words must have 2-3 distinct words");
        check(rawWords.every(x=>x&&typeof x==="object"&&str(x.word)&&str(x.cn)&&str(x.core)),"AM_CONFUSABLE_INVALID","confusable_pair.words items must include {word, cn, core}");
        check(cex.length>=2&&cex.every(x=>x&&str(x.id)&&str(x.cn)),"AM_CONFUSABLE_INVALID","confusable_pair.examples must have at least 2 bilingual {id, cn} sentences");
        check(cex.every(x=>cws.some(w=>hasMember(x?.id,w))&&(!x?.word||cwSet.has(norm(x.word))&&hasMember(x.id,norm(x.word))))&&cws.every(w=>cex.some(x=>hasMember(x?.id,w))),"AM_CONFUSABLE_INVALID","Examples must use and cover the actual pair members");
        check(str(cp?.memory_tip),"AM_CONFUSABLE_INVALID","confusable_pair.memory_tip (one-sentence Chinese memory logic) required");
        check(range(cchk.length,2,3)&&cchk.every(q=>{
          const stem=q&&(q.question||q.prompt);
          if(!q||!str(stem)||!Array.isArray(q.options)||!range(q.options.length,2,3)||!q.options.every(str)||new Set(q.options.map(norm)).size!==q.options.length)return false;
          if(!Number.isInteger(q.answer_index)||q.answer_index<0||q.answer_index>=q.options.length)return false;
          const a=q.options[q.answer_index];
          const target=q.target;
          return cwSet.has(norm(target))&&norm(target)===norm(a)&&str(q.explain)&&!norm(stem).includes(norm(a))&&(!unifiedQuiz||newPool.has(norm(target))||reviewPool.has(norm(target)));
        }),"AM_CONFUSABLE_INVALID","confusable_pair.checks: 2-3 items {question (no answer leak), options (2-3), answer_index, target (in words), explain}");
      }
    }else{
      check(["task","reference_answer","reference_cn"].every(k=>str(lesson.output?.[k])),"AM_OUTPUT_INVALID","Active output incomplete");
      if(AS)check(str(lesson.output?.frame)&&/……|___/.test(lesson.output.frame),"PHASE_AM_SLIM_OUTPUT","Review phase: output.frame = the reference answer's sentence skeleton with …… blanks");
      if(AL){const o=lesson.output||{},blanks=(String(o.frame||"").match(/……|___/g)||[]).length,sents=String(o.reference_answer||"").split(/(?<=[.!?])\s+/).filter(x=>x.trim()).length;
        check(String(o.task||"").length<=AL.output_task_max&&range(blanks,2,AL.output_sentences)&&sents===AL.output_sentences,"PHASE_AM_LITE_OUTPUT","Output: task at most "+AL.output_task_max+" characters (who you are, who you talk to, what you need), a frame with 2-"+AL.output_sentences+" blanks and a "+AL.output_sentences+"-sentence reference answer (got "+blanks+" blanks / "+sents+" sentences)");}
    }
    check(Array.isArray(lesson.review)&&lesson.review.length===3&&lesson.review.every(str),"AM_FINAL_REVIEW_INVALID","Three final review points required");
    // 2026-10-16 (user decision): optional structured copy of the same three review points, for the review cards on the
    // page. Absent = fine (the page shows the three strings). Present = must be well formed; every recall answer must be
    // one of today's words, so the page never shows an answer that was not taught. On failure the generator removes it.
    // Review phase AM = 表达难点课: the easily confused words are shown as contrast cards (review_cards.contrasts).
    if(P)check(lesson.review_cards!==undefined,"PHASE_AM_CONTRAST_MISSING","Review phase: review_cards with contrasts (1-6 groups) required");
    if(SP){const s=lesson.story,obj=s&&typeof s==="object"&&!Array.isArray(s);
      check(obj,"PHASE_AM_STORY_MISSING","Review phase from "+SP.from+": root story {series, episode, previously_cn, next_cn?} required (this week's serial)");
      if(obj){
        check(str(s.series)&&Number.isInteger(s.episode)&&s.episode>=1&&(s.episode===1||str(s.previously_cn))&&(s.previously_cn===undefined||typeof s.previously_cn==="string")&&(s.next_cn===undefined||str(s.next_cn))&&str(lesson.reading?.title),"PHASE_AM_STORY_INVALID","story: series, integer episode, previously_cn (from episode 2), optional next_cn; reading.title is the episode title");
        check(s.episode===SP.episode,"PHASE_AM_STORY_EPISODE","Expected episode "+SP.episode+" (this week's published episodes + 1)");
        if(SP.series)check(norm(s.series)===norm(SP.series),"PHASE_AM_STORY_SERIES","The series stays the same all week: "+SP.series);
      }}
    if(lesson.review_cards!==undefined){
      const rc=lesson.review_cards,pair=x=>x&&str(x.id)&&str(x.cn),today=new Set(vocab.map(word).concat(rw,(Array.isArray(lesson.cycle_vocab)?lesson.cycle_vocab:[]).map(norm)));
      const recall=rc&&rc.recall,contrasts=rc&&rc.contrasts,apply=rc&&rc.apply,frames=rc&&rc.frames;
      check(rc&&typeof rc==="object"&&!Array.isArray(rc),"AM_REVIEW_CARDS_INVALID","review_cards must be an object {recall, contrasts, apply}");
      check(Array.isArray(recall)&&range(recall.length,4,12)&&recall.every(pair),"AM_REVIEW_CARDS_INVALID","review_cards.recall: 4-12 {cn,id}");
      if(Array.isArray(recall))recall.filter(pair).forEach(x=>check(today.has(norm(x.id)),"AM_REVIEW_CARDS_ANSWER","recall answer is not one of today's words: "+x.id));
      check(frames===undefined||(Array.isArray(frames)&&frames.length<=6&&frames.every(str)),"AM_REVIEW_CARDS_INVALID","review_cards.frames: up to 6 strings");
      if(V2){
        // On curriculum_v2 AM, contrasts are optional (module 04 handles confusable contrast without duplicating).
        if(contrasts!==undefined)check(Array.isArray(contrasts)&&range(contrasts.length,0,3)&&contrasts.every(g=>g&&Array.isArray(g.items)&&range(g.items.length,2,3)&&g.items.every(pair)&&new Set(g.items.map(x=>norm(x.id))).size===g.items.length&&str(g.note)),"AM_REVIEW_CARDS_INVALID","review_cards.contrasts: 0-3 groups of 2-3 {id,cn} with a note");
      }else{
        check(Array.isArray(contrasts)&&range(contrasts.length,1,6)&&contrasts.every(g=>g&&Array.isArray(g.items)&&range(g.items.length,2,3)&&g.items.every(pair)&&new Set(g.items.map(x=>norm(x.id))).size===g.items.length&&str(g.note)),"AM_REVIEW_CARDS_INVALID","review_cards.contrasts: 1-6 groups of 2-3 {id,cn} with a note");
      }
      if(AS){const rv=new Set(rw),cards=new Set(vocab.map(word));
        check(Array.isArray(recall)&&range(recall.length,2,6)&&recall.every(x=>pair(x)&&rv.has(norm(x.id))&&!cards.has(norm(x.id)))&&frames===undefined&&apply===undefined&&(V2?(contrasts===undefined||Array.isArray(contrasts)&&contrasts.length<=3):(Array.isArray(contrasts)&&range(contrasts.length,1,3))),"PHASE_AM_SLIM_REVIEW_CARDS","Review phase: recall 2-6 review_vocab words that are not word cards; no frames, no apply; contrasts "+(V2?"0-3 (optional)":"1-3")+" groups");}
      else check(Array.isArray(apply)&&range(apply.length,1,4)&&apply.every(a=>a&&str(a.word)&&str(a.usage)&&Array.isArray(a.examples)&&range(a.examples.length,1,3)&&a.examples.every(pair)),"AM_REVIEW_CARDS_INVALID","review_cards.apply: 1-4 {word,usage,examples:[{id,cn}]}");
      if(AC&&Array.isArray(recall))check(new Set(recall.map(x=>norm(x?.id))).size===recall.length,"AM_REVIEW_CARDS_INVALID","Recall words must be distinct");
      if(AC&&Array.isArray(lesson.confusable_pair?.words)&&Array.isArray(contrasts)){
        const taughtPair=new Set(lesson.confusable_pair.words.map(w=>norm(w?.word)).filter(Boolean));
        for(const g of contrasts){
          const overlap=new Set((Array.isArray(g?.items)?g.items:[]).map(x=>norm(x?.id)).filter(w=>taughtPair.has(w)));
          check(overlap.size<2,"AM_CONFUSABLE_REVIEW_DUPLICATE","Do not repeat the confusable_pair teaching in review_cards.contrasts");
        }
      }
    }
  } else {
    check(lesson.write_status==="lesson_complete","PM_STATUS_INVALID","PM status incomplete");
    const groups={new:vocab.filter(v=>v?.source_group==="new"),review:vocab.filter(v=>v?.source_group==="review"),application:vocab.filter(v=>v?.source_group==="application")};
    check(vocab.every(v=>["new","review","application"].includes(v?.source_group)),"PM_GROUP_INVALID","Invalid PM source_group");
    // From 2026-11-04: exactly five new words when available. Earlier PM lessons retain their historic 3-4 quota.
    // When fewer than the quota remain, teach them all and keep the pre-existing 10-12-card review-cycle layout.
    const availNewPm=[...newPool].filter(w=>!amWords.has(w)&&!unclassified.has(w)&&(dont.has(w)||fuzzy.has(w)));
    const pmCycle=!P&&availNewPm.length<C.pm_new[0],pmCore=pmCycle?[10,12]:C.pm_core;
    check(range(vocab.length,pmCore[0],pmCore[1]),"PM_CORE_COUNT",pmCore.join("-")+" core words required");
    if(P){const nn=Math.min(availNewPm.length,C.pm_new[1]);
      check(groups.new.length===nn&&range(groups.review.length,C.pm_review[0],C.pm_review[1])&&range(groups.application.length,C.pm_application[0],C.pm_application[1]),"PM_GROUP_COUNT","Review phase: "+nn+" new, "+C.pm_review.join("-")+" review, "+C.pm_application.join("-")+" application");}
    else if(!pmCycle)check(range(groups.new.length,C.pm_new[0],C.pm_new[1])&&range(groups.review.length,4,6)&&range(groups.application.length,2,3),"PM_GROUP_COUNT",C.pm_new.join("-")+" new, 4-6 review, 2-3 application");
    else check(groups.new.length===availNewPm.length&&range(groups.review.length,4,9)&&range(groups.application.length,2,3),"PM_GROUP_COUNT","Review cycle: all "+availNewPm.length+" remaining new words, 4-9 review, 2-3 application");
    const actualNew=ws(groups.new),declared=ws(lesson.new_words);
    check(declared.length===actualNew.length&&JSON.stringify([...declared].sort())===JSON.stringify([...actualNew].sort()),"PM_NEW_WORDS_MISMATCH","new_words differs from new vocab group");
    check(existing?.am===true&&sameDayAm?.date===date&&sameDayAm?.session==="am"&&sameDayAm?.time==="08:00"&&(P?range(sameDayAm?.vocab?.length,C.am_cards[0],C.am_cards[1]):sameDayAm?.vocab?.length===10),"AM_PREREQUISITE_MISSING","Published same-day AM must exist");
    vocab.forEach(v=>{
      const w=word(v),g=v?.source_group;
      check(typeof v?.is_new==="boolean"&&v.is_new===(g==="new"),"PM_NEW_FLAG_INVALID",w);
      if(g==="new"){
        pool(w,newPool,"NEW_WORD_INELIGIBLE");
        check(dont.has(w)||fuzzy.has(w),"NEW_MEMORY_POOL_INVALID",w);
        check(!unclassified.has(w),"UNCLASSIFIED_NEW_WORD",w);
        check(!amWords.has(w),"SAME_DAY_NEW_REPEAT",w);
        if(v.is_oral_new)pool(w,oral,"ORAL_INELIGIBLE");
      }
      if(g==="review"||g==="application"){pool(w,reviewPool,"TAUGHT_ACTIVE_INELIGIBLE");check(v.is_oral_new===false,"PM_ORAL_FLAG_INVALID",w);}
      if(g==="application"){
        const label=String(v.formation||"")+" "+String(v.usage_note||"");
        const newly=/今天\s*08:00\s*新学/.test(label);
        const oldReview=/今天\s*08:00\s*复习过的老词/.test(label);
        // Accept the generic marker in older published lessons and normal ChatGPT
        // drafts; precise new/review markers must match their actual AM provenance.
        const legacy=/今天\s*08:00\s*已教/.test(label);
        if(amNewWords.has(w))check(newly||legacy,"AM_MARKER_MISSING",w);
        else if(amReviewWords.has(w))check(oldReview||legacy,"AM_MARKER_MISSING",w);
        if(newly)check(amNewWords.has(w),"AM_MARKER_FALSE",w);
        if(oldReview)check(amReviewWords.has(w)&&!amNewWords.has(w),"AM_MARKER_FALSE",w);
        if(legacy)check(amWords.has(w),"AM_MARKER_FALSE",w);
      }
    });
    const usableFuzzy=[...fuzzy].filter(w=>newPool.has(w)&&!amWords.has(w));
    const usableDont=[...dont].filter(w=>newPool.has(w)&&!amWords.has(w));
    if(usableFuzzy.length>=2&&usableDont.length>=1){
      check(actualNew.filter(w=>fuzzy.has(w)).length>=2,"PM_FUZZY_PRIORITY","2 fuzzy expected");
      check(actualNew.some(w=>dont.has(w)),"PM_DONT_REQUIRED","1 dont expected");
    }
    const pmEligibleOral=[...oral].some(w=>newPool.has(w)&&!amWords.has(w)&&(dont.has(w)||fuzzy.has(w)));
    if(pmEligibleOral)check(groups.new.some(v=>v.is_oral_new),"PM_ORAL_COUNT","Use eligible oral new word");
    check(lesson.dialogue&&!Array.isArray(lesson.dialogue)&&str(lesson.dialogue.title)&&Array.isArray(lesson.dialogue.lines)&&range(lesson.dialogue.lines.length,C.pm_dialogue[0],C.pm_dialogue[1])&&lesson.dialogue.lines.every(x=>str(x?.speaker)&&str(x?.id)&&str(x?.cn)),"PM_DIALOGUE_INVALID",P?"Review phase: dialogue with "+C.pm_dialogue.join("-")+" bilingual lines":"Dialogue object with 4+ bilingual lines");
    // Review phase PM = 任务课: the dialogue has one turn where the situation changes (dialogue.twist = its line index),
    // and at least one rewrite task (kind "twist") asks the learner to handle that change.
    // 藏台词 practice (2026-11-17 user decision, REVIEW-PHASE.md 3.1 item 5): a short reworded version of the dialogue.
    if(session==="pm"&&RP.pmPractice(phase,date)){const dl=Array.isArray(lesson.dialogue?.lines)?lesson.dialogue.lines:[],sp=new Set(dl.map(l=>l&&String(l.speaker))),pr=lesson.dialogue?.practice,pl=Array.isArray(pr?.lines)?pr.lines:[];
      const same=new Set(dl.map(l=>norm(l&&l.id).replace(/[.,!?…"“”]/g,"").trim())),verbatim=pl.filter(l=>same.has(norm(l&&l.id).replace(/[.,!?…"“”]/g,"").trim())).length;
      check(pr&&!Array.isArray(pr)&&sp.has(String(pr.role))&&range(pl.length,4,6)&&pl.every(l=>l&&sp.has(String(l.speaker))&&str(l.id)&&str(l.cn)&&String(l.id).trim().split(/\s+/).length<=12)&&pl.filter(l=>String(l.speaker)===String(pr.role)).length>=2&&verbatim<=Math.floor(pl.length/2),"PHASE_PM_PRACTICE","Review phase: dialogue.practice {role (a dialogue speaker), lines: 4-6 {speaker,id,cn}, each id ≤12 words, role ≥2 lines, at most half copied verbatim from the dialogue}");}
    if(PL){const esc=x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),dtext=" "+(Array.isArray(lesson.dialogue?.lines)?lesson.dialogue.lines:[]).map(l=>norm(l&&l.id)).join(" | ")+" ";
      const missing=vw.filter(w=>w&&!new RegExp("(^|[^a-z])"+esc(w)+"(?:nya|lah|kah|pun|ku|mu)?([^a-z]|$)").test(dtext));
      check(!missing.length,"PHASE_PM_LITE_DIALOGUE_WORDS","Every word card must be used in the dialogue (the background reading is too short to carry them): "+missing.join(", "));}
    if(V2){
      // 2027-01-02 (curriculum_v2): daily twist rewrite is retired and replaced by natural_expressions linked to dialogue/practice.
      const L=Array.isArray(lesson.dialogue?.lines)?lesson.dialogue.lines.length:0,tw=lesson.dialogue?.twist;
      check(Number.isInteger(tw)&&tw>=1&&tw<L,"PHASE_PM_TWIST","Review phase: dialogue.twist must be the index (1.."+(L-1)+") of the line where the situation changes");
      check(!has(lesson,"rewrite_application"),"PM_LEGACY_REWRITE","Use root rewrite");
      const rwList=Array.isArray(lesson.rewrite)?lesson.rewrite:[];
      check(!rwList.some(x=>x&&x.kind==="twist"),"V2_PM_TWIST_RETIRED","Daily twist rewrite is retired from "+V2.from+"; use natural_expressions instead (Sunday challenge is preserved)");
      if(lesson.rewrite!==undefined){
        check(Array.isArray(lesson.rewrite)&&rwList.every(x=>x&&x.kind==="challenge"&&["task","reference_answer","reference_cn"].every(k=>str(x[k]))),"V2_PM_TWIST_RETIRED","Only Sunday challenge rewrite is allowed from "+V2.from);
      }
      // Validate natural_expressions node linked to a real dialogue or practice line.
      const ne=lesson.natural_expressions,neOk=ne&&typeof ne==="object"&&!Array.isArray(ne);
      check(neOk&&["dialogue","practice"].includes(ne.source_type)&&Number.isInteger(ne.line_index)&&str(ne.speaker)&&str(ne.original_id)&&str(ne.context_cn)&&str(ne.direction),"V2_PM_EXPRESSIONS_INVALID","natural_expressions must specify source_type (dialogue|practice), line_index, speaker, original_id, context_cn, and direction");
      if(neOk&&["dialogue","practice"].includes(ne.source_type)&&Number.isInteger(ne.line_index)){
        const srcArr=ne.source_type==="dialogue"?(Array.isArray(lesson.dialogue?.lines)?lesson.dialogue.lines:[]):(Array.isArray(lesson.dialogue?.practice?.lines)?lesson.dialogue.practice.lines:[]);
        const srcLine=srcArr[ne.line_index];
        check(!!srcLine&&norm(srcLine.speaker)===norm(ne.speaker)&&norm(srcLine.id)===norm(ne.original_id),"V2_PM_EXPRESSIONS_INVALID","natural_expressions must exactly match the referenced "+ne.source_type+" line["+ne.line_index+"] (speaker and original_id)");
      }
      const opts=neOk&&Array.isArray(ne.options)?ne.options:[];
      check(range(opts.length,V2.pm_expression_options[0],V2.pm_expression_options[1]),"V2_PM_EXPRESSIONS_INVALID","natural_expressions.options must contain "+V2.pm_expression_options.join("-")+" expressions");
      const seenLabels=new Set(),seenIds=new Set(),seenCores=new Set();
      const FILLERS=new Set(["ya","aja","saja","nih","sih","dong","kok","deh","loh","lho","banget","kan"]);
      opts.forEach((o,idx)=>{
        const wc=RP.countIndonesianWords(o?.id);
        check(o&&str(o.label)&&str(o.id)&&str(o.cn)&&wc>=2&&wc<=V2.pm_expression_word_max,"V2_PM_EXPRESSIONS_INVALID","natural_expressions.options["+idx+"] must have label, id (2-"+V2.pm_expression_word_max+" Indonesian words), and cn");
        if(o&&str(o.label)){const lk=norm(o.label);check(!seenLabels.has(lk),"V2_PM_EXPRESSIONS_INVALID","Duplicate natural_expressions label: "+o.label);seenLabels.add(lk);}
        if(o&&str(o.id)){
          const ik=norm(o.id);
          check(!seenIds.has(ik),"V2_PM_EXPRESSIONS_INVALID","Duplicate natural_expressions expression: "+o.id);
          seenIds.add(ik);
          const core=ik.split(" ").filter(t=>t&&!FILLERS.has(t)).join(" ");
          check(core&&!seenCores.has(core),"V2_PM_EXPRESSIONS_INVALID","natural_expressions options must differ meaningfully, not only by filler words: "+o.id);
          seenCores.add(core);
        }
      });
    }else{
      if(P){const L=Array.isArray(lesson.dialogue?.lines)?lesson.dialogue.lines.length:0,tw=lesson.dialogue?.twist;
        check(Number.isInteger(tw)&&tw>=1&&tw<L,"PHASE_PM_TWIST","Review phase: dialogue.twist must be the index (1.."+(L-1)+") of the line where the situation changes");
        check(Array.isArray(lesson.rewrite)&&lesson.rewrite.some(x=>x&&x.kind==="twist"),"PHASE_PM_TWIST","Review phase: one rewrite task with kind \"twist\" (respond to the change)");}
      check(!has(lesson,"rewrite_application"),"PM_LEGACY_REWRITE","Use root rewrite");
      check(Array.isArray(lesson.rewrite)&&range(lesson.rewrite.length,SL?1:3,SL?2:4)&&lesson.rewrite.every(x=>["task","reference_answer","reference_cn"].every(k=>str(x?.[k]))),"PM_REWRITE_INVALID",SL?"Review phase: 1 rewrite (the twist; Sunday also the challenge), each bilingual":"3-4 bilingual rewrite tasks required");
      if(SL){const rw=Array.isArray(lesson.rewrite)?lesson.rewrite:[],tw=rw.filter(x=>x&&x.kind==="twist");
        const hasHintOrFrame=t=>t&&((str(t.frame)&&/……|___/.test(t.frame))||(PI&&Array.isArray(t.hints)&&range(t.hints.length,1,4)&&t.hints.every(str)));
        check(tw.length===1&&hasHintOrFrame(tw[0])&&rw.every(x=>x&&(x.kind==="twist"||x.kind==="challenge")),"PHASE_PM_SLIM_REWRITE","Review phase: exactly one rewrite with kind \"twist\" and a fill-in frame (or hints from pm_interact); any other rewrite must be the Sunday challenge");
        if(PL&&tw.length)check(String(tw[0].task||"").length<=PL.twist_task_max,"PHASE_PM_LITE_TWIST","The twist task text is at most "+PL.twist_task_max+" characters (2-3 short sentences; the frame/hints carry the rest)");}
    }
    const test=lesson.daily_test,qs=Array.isArray(test?.questions)?test.questions:[];
    // 2026-11-22: the Sunday weekly test is 4 choice + 3 fill + 2 order from weekly_test_size.from; every other PM 3 + 2 + 1.
    const TS=RP.pmTestShape(phase,date,themes);
    check(!has(test,"items")&&qs.length===TS.choice+TS.fill+TS.order&&qs.filter(q=>q?.type==="choice").length===TS.choice&&qs.filter(q=>q?.type==="fill").length===TS.fill&&qs.filter(q=>q?.type==="order").length===TS.order,"PM_TEST_SCHEMA","Only "+TS.choice+" choice + "+TS.fill+" fill + "+TS.order+" order in questions");
    qs.filter(q=>q?.type==="choice").forEach((q,i)=>choice(q,i,"prompt"));
    if(PL)qs.forEach((q,i)=>check(String(q?.explain||"").length<=PL.explain_max,"PHASE_PM_LITE_EXPLAIN","Question "+(i+1)+": explain at most "+PL.explain_max+" characters (one or two sentences)"));
    qs.filter(q=>q?.type==="fill").forEach((q,i)=>check(/^填空\s*[：:]/.test(q.prompt||"")&&/[（(][^（）()]+[）)]/.test(q.prompt||"")&&(!PL||(String(q.prompt||"").match(/_{2,}/g)||[]).length===1)&&str(q.answer)&&str(q.explain),"PM_FILL_INVALID","Fill "+(i+1)));
    qs.filter(q=>q?.type==="order").forEach(q=>{
      check(/按照中文|根据中文/.test(q.prompt||"")&&range(q.tokens?.length,5,8)&&q.tokens.every(str)&&str(q.answer)&&str(q.answer_cn)&&str(q.explain),"PM_ORDER_INVALID","Order structure");
      if(Array.isArray(q.tokens)&&str(q.answer))check(norm(q.tokens.join(" "))===norm(q.answer),"PM_ORDER_ANSWER_MISMATCH","Reconstruction from tokens");
    });
    if(SL)check(test?.self_check===undefined,"PM_SELF_CHECK_INVALID","Review phase: no self_check (the lesson-end recall and the card ratings cover it)");
    else check(Array.isArray(test?.self_check)&&test.self_check.length>0&&test.self_check.every(str),"PM_SELF_CHECK_INVALID","Nonempty self_check");
    if(PL)check(lesson.review===undefined,"PHASE_PM_LITE_REVIEW","No review / retell in the lighter 18:00 lesson (the retell moved to the Sunday challenge)");
    else check(lesson.review&&!Array.isArray(lesson.review)&&str(lesson.review.title)&&Array.isArray(lesson.review.steps)&&lesson.review.steps.length>0&&lesson.review.steps.every(str),"PM_FINAL_REVIEW_INVALID","Review {title,steps[]}");
    if(SL&&!PL)check(lesson.review&&Array.isArray(lesson.review.steps)&&lesson.review.steps.length===1&&str(lesson.review.retell_reference)&&str(lesson.review.retell_reference_cn),"PHASE_PM_SLIM_REVIEW","Review phase: review = one optional 30-second retell step + retell_reference (Indonesian) + retell_reference_cn");
  }

  // Review phase: every lesson names its theme and day role, which must match data/themes.json for this date.
  if(P){
    const themeTable=themes===undefined?RP.loadThemes():themes,plan=RP.dayPlan(phase,date,themeTable);
    const ph=lesson.phase;
    check(ph&&typeof ph==="object"&&!Array.isArray(ph)&&str(ph.theme_id)&&str(ph.day_role),"PHASE_TAG_MISSING","Review phase: root phase {theme_id, day_role} required");
    if(plan&&ph)check(ph.theme_id===plan.theme_id&&ph.day_role===plan.day_role,"PHASE_TAG_MISMATCH","Review phase: expected theme "+plan.theme_id+" / "+plan.day_role+" for "+date);
    // 先教后用 (2026-12-02 user decision, REVIEW-PHASE.md 第四节): from theme-words.json teach_first_from on, a theme word of
    // this week may appear only once there is positive formal-learning evidence: a prior card, a synchronized
    // prior runtime taught-word pool, or this lesson's own card (18:00: also today's 08:00). The 11-30 story used five of the week's words days before their cards.
    {const TW=themeWords===undefined?loadThemeWords():themeWords,from=TW&&TW.teach_first_from;
      const wk=validDate(from)&&date>=from?TWP.weekForDate(TW,date):null;
      if(wk){const taught=TWP.priorTaughtThemeWords(runtime.lesson_watermark===watermark?runtime:null,date,session);
        for(const h of [...(Array.isArray(reviewHistory)?reviewHistory:[]),session==="pm"?sameDayAm:null,lesson].filter(Boolean))
          if(validDate(h.date)&&(h.date<date||(h.date===date&&(h===lesson||(session==='pm'&&h.session==='am')))))ws(h.vocab).forEach(w=>taught.add(w));
        const esc=x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),texts=[];
        const walk=(o,p)=>{if(typeof o==="string")texts.push([p,o.toLowerCase()]);else if(Array.isArray(o))o.forEach((x,i)=>walk(x,p+"["+i+"]"));else if(o&&typeof o==="object")for(const k of Object.keys(o))if(k!=="phase")walk(o[k],p?p+"."+k:k);};
        walk(lesson,"");
        const bad=[];
        for(const x of Array.isArray(wk.words)?wk.words:[]){const w=norm(x&&x.word);if(!w||taught.has(w))continue;
          const re=new RegExp("(^|[^a-z])"+esc(w)+"([^a-z]|$)"),hit=texts.find(([,t])=>re.test(t));
          if(hit)bad.push(w+" ("+hit[0]+")");}
        check(!bad.length,"THEME_WORD_NOT_TAUGHT_YET","This week's theme words appear before they are taught (teach first, use after: write around them with words already learned, e.g. tempat tinggal for domisili): "+bad.join("; "));}}
    // Weekly communication functions (2026-10-31, user decision): the week's theme lists 2-3 functions (state a problem,
    // explain the cause, offer a solution ...) with fixed frames. At least one of the lesson's two lesson_focus patterns
    // must be one of those frames (tagged with its function id) and its example must really use the frame, so the same
    // few frames come back all week in different situations. They take no review-word slot.
    const fns=plan&&Array.isArray(plan.functions)?plan.functions:[];
    if(fns.length){
      const fp=Array.isArray(lesson.lesson_focus?.patterns)?lesson.lesson_focus.patterns:[],tagged=fp.filter(p=>p&&p.function!==undefined);
      const frameOk=(frame,example)=>{let at=0;const ex=norm(example);for(const part of String(frame).split("…").map(norm).filter(Boolean)){const i=ex.indexOf(part,at);if(i<0)return false;at=i+part.length;}return true;};
      check(tagged.length>=1,"PHASE_FUNCTION_MISSING","Review phase: at least one lesson_focus pattern must be a frame of this week's functions ("+fns.map(f=>f.id).join(", ")+"), tagged with \"function\"");
      tagged.forEach(p=>{
        const f=fns.find(x=>x.id===p.function),frames=f&&Array.isArray(f.frames)?f.frames:[];
        const fr=frames.find(x=>norm(x.id)===norm(p.pattern));
        check(!!fr,"PHASE_FUNCTION_INVALID","pattern \""+p.pattern+"\" is not a frame of function "+p.function+" ("+frames.map(x=>x.id).join(" | ")+")");
        if(fr)check(frameOk(fr.id,p.example),"PHASE_FUNCTION_INVALID","example does not use the frame \""+fr.id+"\": "+p.example);
      });
    }
    if(plan&&plan.day_role==="weekly_test"&&session==="pm"){
      // Sunday open-speaking challenge: one rewrite with kind "challenge" naming 2+ of this week's functions it practises.
      const ch=Array.isArray(lesson.rewrite)?lesson.rewrite.filter(r=>r&&r.kind==="challenge"):[];
      // Sunday PM test covers this theme week: 6-12 week words, each taught or reviewed in a lesson since Monday, each tested.
      const weekStart=new Date(Date.parse(date+"T00:00:00Z")-6*86400000).toISOString().slice(0,10);
      const weekSet=new Set();
      for(const h of [...(Array.isArray(reviewHistory)?reviewHistory:[]),sameDayAm].filter(Boolean))
        if(h.date>=weekStart&&h.date<=date)[...ws(h.vocab),...ws(h.review_vocab),...ws(h.cycle_vocab)].forEach(w=>weekSet.add(w));
      if(PL){ // 3.2: the challenge retells this week's serial story (08:00 episodes), with 3-6 hint words from this week's lessons.
        const c=ch[0],hw=ws(c&&c.words),ref=" "+norm(c&&c.reference_answer)+" ";
        check(ch.length===1&&c.mode==="retell"&&range(hw.length,3,6)&&new Set(hw).size===hw.length&&range(count(c.reference_answer),40,100),"PHASE_WEEKLY_CHALLENGE","Weekly test: exactly one rewrite with kind \"challenge\", mode \"retell\" (retell this week's serial story), words: 3-6 hint words, a 40-100-word reference retell");
        hw.forEach(w=>{check(weekSet.has(w),"PHASE_WEEKLY_CHALLENGE","Retell hint word not in this week's lessons: "+w);check(ref.includes(" "+w),"PHASE_WEEKLY_CHALLENGE","Retell hint word not used in the reference retell: "+w)});
      }
      else check(ch.length===1&&Array.isArray(ch[0].functions)&&new Set(ch[0].functions).size>=2&&ch[0].functions.every(id=>fns.some(f=>f.id===id)),"PHASE_WEEKLY_CHALLENGE","Weekly test: exactly one rewrite with kind \"challenge\" listing 2+ of this week's function ids in functions");
      const ww=ws(lesson.daily_test?.week_words),qs=Array.isArray(lesson.daily_test?.questions)?lesson.daily_test.questions:[];
      const qtext=norm(JSON.stringify(qs));
      check(range(ww.length,6,12)&&new Set(ww).size===ww.length,"PHASE_WEEKLY_TEST","Weekly test: daily_test.week_words lists 6-12 distinct words");
      ww.forEach(w=>{check(weekSet.has(w),"PHASE_WEEKLY_TEST","Weekly test word not in this week's lessons: "+w);check(qtext.includes(w),"PHASE_WEEKLY_TEST","Weekly test word is not tested by any question: "+w)});
    }
  }
  if(unifiedQuiz&&session==='pm'){
    const shape=RP.pmTestShape(phase,date,themes);
    const isWeekly=shape.choice===4&&shape.fill===3&&shape.order===2;
    const test=lesson.daily_test,questions=Array.isArray(test?.questions)?test.questions:[];
    const active=new Set([...reviewPool,...newPool]);
    const own=new Set(vw.filter(w=>active.has(w)));
    let allowed=own;
    if(isWeekly){
      const start=new Date(Date.parse(date+'T00:00:00Z')-6*86400000).toISOString().slice(0,10);
      const week=new Set([...own]);
      for(const h of [...(Array.isArray(reviewHistory)?reviewHistory:[]),sameDayAm].filter(Boolean))
        if(h.date>=start&&h.date<=date)[...ws(h.vocab),...ws(h.review_vocab),...ws(h.cycle_vocab)].forEach(w=>{if(active.has(w))week.add(w)});
      const wanted=ws(test?.week_words);
      allowed=new Set(wanted.filter(w=>week.has(w)));
      for(const w of wanted)check(allowed.has(w),'QUIZ_TARGET_INELIGIBLE','Weekly target is not active and taught this week: '+w);
      for(const w of wanted)check(questions.some(q=>quizTargetEligible({...q,target:w},allowed)),'QUIZ_TARGET_NOT_TESTED','Weekly target not in genuine correct answer: '+w);
    }
    questions.forEach((q,i)=>check(quizTargetEligible(q,allowed),'QUIZ_TARGET_INELIGIBLE','PM question '+(i+1)+' must declare a current eligible target present in its correct answer'));
  }
  // An ordinary AM reading comprehension item remains an understanding question; the two vocabulary items
  // already carry the stricter current-lesson target contract. Any additional explicit target must also be eligible.
  if(unifiedQuiz&&session==='am'){
    const own=new Set([...vw,...ws(lesson.review_vocab)].filter(w=>newPool.has(w)||reviewPool.has(w)));
    (Array.isArray(lesson.quiz)?lesson.quiz:[]).filter(q=>q?.target).forEach((q,i)=>check(quizTargetEligible(q,own),'QUIZ_TARGET_INELIGIBLE','AM vocabulary question must target an active/new word of this lesson'));
  }
  // Today's focus: chosen from this lesson only; it adds no words and no tasks.
  {
    const lf=lesson.lesson_focus,from=focusRequiredFrom||FOCUS_REQUIRED_FROM;
    if(lf===undefined)check(date+" "+time<(from.length===10?from+" 00:00":from),"LESSON_FOCUS_MISSING","lesson_focus (3 words + 2 patterns) required from "+from);
    else{
      const own=new Set(session==="am"?[...vocab.map(word),...ws(lesson.review_vocab),...ws(lesson.cycle_vocab)]:vocab.map(word));
      const cpTexts=session==="am"&&lesson.confusable_pair&&typeof lesson.confusable_pair==="object"
        ?[...(Array.isArray(lesson.confusable_pair.examples)?lesson.confusable_pair.examples.map(e=>e&&e.id):[]),lesson.confusable_pair.summary_id]:[];
      const texts=[...(session==="am"?(Array.isArray(lesson.sentences)?lesson.sentences.map(x=>x&&x.text):[]):[]),lesson.reading&&lesson.reading.text,
        ...vocab.map(v=>v&&v.example),...(session==="am"?[lesson.output&&lesson.output.reference_answer,...cpTexts]:[]),
        ...(session==="pm"?[...(lesson.dialogue&&Array.isArray(lesson.dialogue.lines)?lesson.dialogue.lines.map(l=>l&&l.id):[]),...(Array.isArray(lesson.rewrite)?lesson.rewrite.map(r=>r&&r.reference_answer):[]),...(lesson.review&&lesson.review.retell_reference?[lesson.review.retell_reference]:[])]:[])]
        .filter(str).map(norm).join(" | ");
      const fw=lf&&Array.isArray(lf.words)?lf.words:[],fp=lf&&Array.isArray(lf.patterns)?lf.patterns:[];
      check(lf&&typeof lf==="object"&&!Array.isArray(lf)&&fw.length===3&&fw.every(str)&&new Set(fw.map(norm)).size===3,"LESSON_FOCUS_INVALID","lesson_focus.words: exactly 3 distinct words");
      fw.filter(str).forEach(w=>check(own.has(norm(w)),"LESSON_FOCUS_WORD","focus word is not one of this lesson's words: "+w));
      check(fp.length===2&&fp.every(p=>p&&str(p.pattern)&&str(p.cn)&&str(p.example)&&str(p.example_cn)),"LESSON_FOCUS_INVALID","lesson_focus.patterns: exactly 2 {pattern, cn, example, example_cn}");
      if(V2&&session==="am"){
        // On curriculum_v2 AM, module 03 (核心表达) may provide fresh usage examples instead of verbatim-repeating the story.
        fp.forEach((p,idx)=>{
          const extra=Array.isArray(p?.extra_examples)?p.extra_examples:[];
          check(p&&extra.every(e=>e&&str(e.id||e.text)&&str(e.cn))&&extra.length<=Math.max(0,V2.am_pattern_examples[1]-1),"V2_AM_PATTERN_EXAMPLES","Pattern "+(idx+1)+" supports 1-2 examples total (example + up to 1 extra_example)");
        });
      }else{
        fp.filter(p=>p&&str(p.example)).forEach(p=>check(texts.includes(norm(p.example)),"LESSON_FOCUS_PATTERN","pattern example must be copied from this lesson: "+p.example));
      }
      for(const e of checkFocus({lesson,reviewHistory,runtime,config:rules.lesson_focus_rotation}))add(e.code,e.detail);
      // 2026-12-03 (REVIEW-PHASE.md 3.2): the 18:00 lesson says out loud at least one pattern read in today's 08:00 lesson.
      if(PL&&PL.am_pattern_from&&date>=PL.am_pattern_from){const amp=(sameDayAm&&sameDayAm.lesson_focus&&Array.isArray(sameDayAm.lesson_focus.patterns)?sameDayAm.lesson_focus.patterns:[]).map(p=>norm(p&&p.pattern)).filter(Boolean);
        if(amp.length){
          const sharedPats=fp.filter(p=>p&&amp.includes(norm(p.pattern)));
          check(sharedPats.length>0,"PHASE_PM_SHARE_AM_PATTERN","At least one of the 2 focus patterns must be one of today's 08:00 focus patterns (copied as written): "+amp.join(" / "));
          if(PI&&sharedPats.length>0){
            const patOk=(pat,line)=>{const ps=String(pat||"").split(/(?:\.\.\.|……|_+)/).map(norm).filter(Boolean);if(!ps.length)return false;let at=0,s=norm(line);for(const p of ps){const i=s.indexOf(p,at);if(i<0)return false;at=i+p.length;}return true;};
            const role=lesson.dialogue&&lesson.dialogue.practice&&str(lesson.dialogue.practice.role)?norm(lesson.dialogue.practice.role):"";
            const learnerLines=[
              ...(role&&lesson.dialogue&&Array.isArray(lesson.dialogue.lines)?lesson.dialogue.lines.filter(l=>l&&norm(l.speaker)===role).map(l=>l.id):[]),
              ...(role&&lesson.dialogue&&lesson.dialogue.practice&&Array.isArray(lesson.dialogue.practice.lines)?lesson.dialogue.practice.lines.filter(l=>l&&norm(l.speaker)===role).map(l=>l.id):[]),
              ...(Array.isArray(lesson.rewrite)?lesson.rewrite.map(r=>r&&r.reference_answer):[]),
              ...(V2&&lesson.natural_expressions&&Array.isArray(lesson.natural_expressions.options)?lesson.natural_expressions.options.map(o=>o&&o.id):[])
            ].filter(str);
            const usedByLearner=sharedPats.some(sp=>learnerLines.some(line=>patOk(sp.pattern,line)||norm(line).includes(norm(sp.example))));
            check(usedByLearner,"PHASE_PM_LEARNER_PATTERN","At least one shared 08:00 pattern must be spoken by the learner role ("+(role||"dialogue.practice.role")+") in dialogue/practice, natural_expressions, or rewrite.reference_answer");
          }
        }
      }
    }
  }
  // IDs are part of the release contract: otherwise future cooldown/retest history can be forged or lost.
  if(RP.amConfusable(phase,date)||V2||lesson.confusable_pair!==undefined||lesson.confusable_retest_ids!==undefined||lesson.confusable_skip_reason!==undefined){
    const shouldCheck=V2||lesson.confusable_pair!==undefined||lesson.confusable_retest_ids!==undefined||lesson.confusable_skip_reason!==undefined;
    if(shouldCheck&&(RP.amConfusable(phase,date)||V2)){
    const root=baselineRoot||path.resolve(__dirname,'../..');
    const {rankConfusablePairs}=require('./rank-confusable-pairs');
    let ranked=confusableContext;
    if(!ranked){
      let ci;
      try{ci=JSON.parse(fs.readFileSync(path.join(root,'data/confusable-words-index.json'),'utf8'))}catch(e){}
      ranked=ci&&rankConfusablePairs({root,date,session,runtime,index:ci,sameDayAm,limit:ci.groups.length,allRetests:true});
    }
    check(!!ranked&&ranked.ok,'CONFUSABLE_BASELINE_REQUIRED','Trusted confusable index and ranking required');
    if(ranked?.ok){
      const cp=lesson.confusable_pair;
      if(V2){
        if(cp!==undefined){
          check(lesson.confusable_skip_reason===undefined,'CONFUSABLE_SKIP_REASON_INVALID','Do not set confusable_skip_reason when confusable_pair is present');
        }else{
          const sr=lesson.confusable_skip_reason;
          if(!ranked.skip_today){
            check(false,'CONFUSABLE_REQUIRED_OR_REASON','Eligible confusable pair candidates exist ('+ranked.eligible_total+'); include confusable_pair instead of skipping'+(str(sr)?' (got skip_reason: '+sr+')':''));
          }else{
            check(str(sr)&&sr===ranked.skip_reason,'CONFUSABLE_SKIP_REASON_INVALID','Missing or invalid confusable_skip_reason; expected '+String(ranked.skip_reason));
          }
        }
      }
      if(cp!==undefined){
        const g=ranked.candidates.find(x=>x.id===cp?.pair_id);
        const members=ws(cp?.words).sort();
        const allowSession=session==='am'||(V2&&session==='pm');
        check(allowSession&&!!g&&g.type===cp?.relation_type&&g.mode===cp?.mode&&
          JSON.stringify(members)===JSON.stringify((g?.words||[]).map(norm).sort()),
          'CONFUSABLE_ID_INVALID','Use an eligible ranked pair_id, matching relation_type, mode and complete word set');
        if(V2&&session==='pm'){
          // Same-day AM pair must never be repeated in PM.
          const amPairId=sameDayAm?.confusable_pair?.pair_id||sameDayAm?.confusable_pair?.id;
          if(amPairId)check(cp?.pair_id!==amPairId,'CONFUSABLE_SAME_DAY_DUPLICATE','PM confusable_pair.pair_id must differ from same-day AM: '+amPairId);
          // PM quick contrast schema: 2 words, short examples covering both, memory_tip (checks/id_explain optional).
          const okObj=cp&&typeof cp==="object"&&!Array.isArray(cp);
          const rawWords=okObj&&Array.isArray(cp.words)?cp.words:[];
          const cws=rawWords.map(w=>typeof w==="string"?norm(w):norm(w&&w.word)).filter(Boolean);
          const cex=okObj&&Array.isArray(cp.examples)?cp.examples:[];
          check(okObj&&range(cws.length,V2.confusable_pm_words[0],V2.confusable_pm_words[1])&&new Set(cws).size===cws.length,"PM_CONFUSABLE_INVALID","PM quick confusable_pair must have "+V2.confusable_pm_words.join("-")+" distinct words");
          check(rawWords.every(x=>x&&typeof x==="object"&&str(x.word)&&str(x.cn)&&str(x.core)),"PM_CONFUSABLE_INVALID","PM confusable_pair.words items must include {word, cn, core}");
          check(cex.length>=2&&cex.every(x=>x&&str(x.id)&&str(x.cn))&&cws.every(w=>cex.some(x=>hasMember(x?.id,w))),"PM_CONFUSABLE_INVALID","PM confusable_pair.examples must cover every member word");
          check(str(cp?.memory_tip),"PM_CONFUSABLE_INVALID","PM confusable_pair.memory_tip required");
        }
      }
      if(lesson.confusable_retest_ids!==undefined){
        const ids=lesson.confusable_retest_ids;
        const due=new Map(ranked.retest_due.map(g=>[g.id,g]));
        const max=session==='am'?1:2;
        const questions=session==='am'?(lesson.quiz||[]):(lesson.daily_test?.questions||[]);
        const amRetests=session==='pm'&&Array.isArray(sameDayAm?.confusable_retest_ids)?new Set(sameDayAm.confusable_retest_ids):new Set();
        const actual=(g,q)=>{
          if(!q||!str(q.question||q.prompt)||!str(q.explain))return false;
          const choices=Array.isArray(q.options)&&Number.isInteger(q.answer_index)&&q.answer_index>=0&&q.answer_index<q.options.length;
          const answer=choices?q.options[q.answer_index]:['fill','order'].includes(q.type)?q.answer:null;
          if(!str(answer))return false;
          return g.words.some(w=>hasMember(answer,w)&&(!q.target||hasMember(answer,norm(q.target)))&&(!unifiedQuiz||((reviewPool.has(norm(w))||newPool.has(norm(w)))&&norm(q.target)===norm(w)))&&g.words.some(other=>other!==w&&hasMember(q.explain,other)));
        };
        // A distinct genuine quiz item must substantiate each due pair, not metadata or the same item twice.
        const match=(at,used)=>{
          if(at===ids.length)return true;
          const g=due.get(ids[at]);return !!g&&!amRetests.has(ids[at])&&questions.some((q,i)=>!used.has(i)&&actual(g,q)&&match(at+1,new Set([...used,i])));
        };
        check(Array.isArray(ids)&&range(ids.length,1,max)&&new Set(ids).size===ids.length&&Array.isArray(questions)&&match(0,new Set()),
          'CONFUSABLE_RETEST_INVALID','Each due pair needs its own actual correct quiz answer and a contrasting explanation (and must not repeat same-day AM retest)');
      }
    }
    }
  }
  if(String(date||"")>=(jargonFrom||JARGON_FROM)){
    const seen=[];
    const walk=(o,at)=>{if(typeof o==="string"){const m=o.match(JARGON);if(m)seen.push(at+": "+m[0]);}
      else if(Array.isArray(o))o.forEach((x,i)=>walk(x,at+"["+i+"]"));
      else if(o&&typeof o==="object")Object.keys(o).forEach(k=>{if(!JARGON_SKIP.has(k))walk(o[k],at?at+"."+k:k)});};
    walk(lesson,"");
    check(!seen.length,"LEARNER_JARGON","internal system words in learner-facing text (write it for the learner): "+seen.slice(0,5).join("; "));
  }
  // Enforce new review rotation only for unpublished lessons on/after its effective date.
  const rotation=rules.review_rotation;
  if(rotation&&rotation.enabled===true&&date>=(rotation.effective_date||'2026-09-28')){
   if(!Array.isArray(reviewHistory)){
    add('REVIEW_HISTORY_MISSING','The completed seven-day AM/PM review history is required');
   }else{
    const at=Date.parse(date+'T00:00:00Z'),from=at-7*86400000;
    const expected=[];
    for(const row of index.dates||[]){
     const d=Date.parse(String(row.date||'')+'T00:00:00Z');
     if(!Number.isFinite(d)||d<from||d>at)continue;
     for(const slot of ['am','pm'])if(row[slot]===true&&!(row.date===date&&(session==='am'||slot!=='am')))expected.push(row.date+'-'+slot);
    }
    const ids=reviewHistory.map(h=>String(h?.date||'')+'-'+String(h?.session||''));
    check(expected.length===ids.length&&expected.every(id=>ids.includes(id))&&new Set(ids).size===ids.length,'REVIEW_HISTORY_INCOMPLETE','The seven-day completed index coverage is incomplete or duplicated');
    // Original hard core-review rules: single shared implementation in review-rotation.js (core-only, unchanged).
    const selected=session==='am'?[...ws(lesson.review_vocab),...ws(lesson.cycle_vocab)]:ws(vocab.filter(v=>v?.source_group==='review'));
    for(const e of checkCore({date,session,runtime,reviewHistory,selected}))add(e.code,e.detail);
    if(session==='pm'){ // executable recent-4-day / focus-mix / application rules (see review-rotation.js)
     const groupWords=g=>ws(vocab.filter(v=>v?.source_group===g));
     const eligibleReview=getEligibleReview?.();
     for(const e of checkPm({date,runtime,rotation,reviewHistory,eligibleReview,pmLite:!!PL,review:groupWords('review'),application:groupWords('application'),newWords:groupWords('new'),amReview:[...amReviewWords]}))add(e.code,e.detail);
    }
    // Exposure ledger (2026-10-08+): application counts as an active exposure; no core slot right after an active
    // exposure or on the third day in a row. Only raised when enough legal alternatives exist (see review-rotation.js).
    {const g=gr=>ws(vocab.filter(v=>v?.source_group===gr));
     const amCyc=new Set(ws(lesson.cycle_vocab));
     const sel=session==='am'?{review:[...ws(lesson.review_vocab),...amCyc],application:[],newWords:vw.filter(w=>!amCyc.has(w))}:{review:g('review'),application:g('application'),newWords:g('new')};
     for(const e of checkExposure({date,session,runtime,rotation,reviewHistory,...sel,amVocab:[...amNewWords]}))add(e.code,e.detail);}
   }
  }
  return {ok:errors.length===0,errors,date,session,baselineWatermark:runtime.lesson_watermark,proposedFlag:date+"."+session+"=true"};
};
function cli(argv){const a={};for(let i=0;i<argv.length;i++){if(!argv[i].startsWith('--')||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('Expected --key value');a[argv[i++].slice(2)]=argv[i]}return a}
function read(f){return JSON.parse(fs.readFileSync(path.resolve(process.cwd(),f),'utf8'))}
function optional(f){return fs.existsSync(path.resolve(process.cwd(),f))?read(f):null}
// Use the same production ranker and trusted baseline as the lesson generator.
function pmReviewCandidates(date,session,rules,root=process.cwd()){
 const {cardWeek,sweep}=config(rules.review_rotation,date);
 if(session!=='pm'||(!cardWeek&&!sweep))return undefined;
 return ()=>require('./rank-review-candidates').main(['--date',date,'--session',session,'--root',root]).eligible_review;
}
module.exports={quizTargetEligible,pmReviewCandidates,validate,collectReviewHistory,FOCUS_REQUIRED_FROM,JARGON_FROM};
if(require.main===module){try{const a=cli(process.argv.slice(2));if(!a.candidate||!a.date||!a.session)throw Error('--candidate, --date, --session required');const date=a.date;const prev=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);const lesson=read(a.candidate),index=read(a.index||'data/daily/index.json'),runtime=read(a.runtime||'data/learning-runtime.json'),rules=read(a.rules||'data/learning-pool-rules.json');const result=validate({lesson,index,runtime,rules,expectedDate:date,expectedSession:a.session,sameDayAm:optional(a['same-day-am']||'data/daily/'+date+'-am.json'),previousPm:optional(a['previous-pm']||'data/daily/'+prev+'-pm.json'),getEligibleReview:pmReviewCandidates(date,a.session,rules),reviewHistory:collectReviewHistory(index,date,a.session,p=>read(p))});result.baselineFingerprint=crypto.createHash('sha256').update(JSON.stringify({index,runtime,rules})).digest('hex');console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1}catch(e){console.error(JSON.stringify({ok:false,errors:[{code:'VALIDATOR_INPUT_ERROR',detail:e.message}]}));process.exitCode=2}}
