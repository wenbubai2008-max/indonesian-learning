'use strict';
const {validate,quizTargetEligible}=require('./validate-lesson-candidate');
const assert=require('node:assert/strict');
const eligibleQuizWords=new Set(['anak-anak','nggak usah','niat','belajar']);
assert.equal(quizTargetEligible({target:'anak-anak',answer:'Anak-anaknya datang.'},eligibleQuizWords),true);
assert.equal(quizTargetEligible({target:'nggak usah',answer:'Nggak usah khawatir.'},eligibleQuizWords),true);
assert.equal(quizTargetEligible({target:'niat',options:['niat','belajar'],answer_index:1},eligibleQuizWords),false);
assert.equal(quizTargetEligible({target:'mastered',answer:'mastered'},eligibleQuizWords),false);
assert.equal(quizTargetEligible({target:'niat',answer:'berniat'},eligibleQuizWords),false);

const runTests=function runTests(validate){
 const clone=x=>JSON.parse(JSON.stringify(x)),day="2026-09-28",wctext=Array(85).fill("Saya").join(" ");
 const card=(w)=>({word:w,display:w,audio_text:w,cn:"中文",en:"English",root:w,root_cn:"词根",formation:"派生词形",example:"Saya ingin belajar.",example_cn:"我想学习",synonym_note:"与近义词辨析",usage_note:"练习中",source_group:"review",is_new:false,is_oral_new:false});
 function AM(){
   const words=Array.from({length:10},(_,i)=>"new"+i),review=Array.from({length:5},(_,i)=>"rev"+i);
   const runtime={version:4,rules_version:4,generated_at:"2026-09-27T18:00:00Z",stats:{master_unique:17},lesson_watermark:"2026-09-27 18:00",new_pool:words.concat(["f0"]),new_pool_dont:words,new_pool_fuzzy:["f0"],oral_new_pool:[["new0"],["new1"]],oral_new_pool_dont:[["new0"],["new1"]],review_pool:review.map(x=>[x])};
   const lesson={date:day,session:"am",time:"08:00",day:38,title:"08:00 早课",vocab:words.map((w,i)=>({...card(w),is_oral_new:i<2})),review_vocab:review,sentences:Array.from({length:5},()=>({text:"Saya bekerja hari ini.",cn:"我今天工作"})),reading:{text:wctext,cn:"中文"},quiz:[{question:"复习词选择",options:["rev0","other"],answer_index:0,explain:"解释"},{question:"词义选择",options:["new0","new1"],answer_index:0,explain:"解释"},{question:"词义选择",options:["new2","new3"],answer_index:0,explain:"解释"}],output:{task:"造句",reference_answer:"Saya bekerja.",reference_cn:"我工作"},review:["第一","第二","第三"]};
   return {lesson,index:{dates:[{date:"2026-09-27",am:true,pm:true},{date:day,am:false,pm:false}],updated:day},runtime,rules:{version:4},expectedDate:day,expectedSession:"am",previousPm:{date:"2026-09-27",session:"pm",write_status:"lesson_complete",new_words:["oldpm"]}};
 }
 function PM(){
   const nw=["f0","f1","n0","n1"],rv=Array.from({length:5},(_,i)=>"review"+i),app=["app0","app1","app2"];
   const runtime={version:4,rules_version:4,generated_at:"2026-09-28T01:00:00Z",stats:{master_unique:17},lesson_watermark:day+" 08:00",new_pool:[...nw],new_pool_dont:["n0","n1"],new_pool_fuzzy:["f0","f1"],oral_new_pool:[["f0"]],review_pool:rv.concat(app).map(x=>[x])};
   const v=nw.map((x,i)=>({...card(x),source_group:"new",is_new:true,is_oral_new:i===0})).concat(rv.map(card),app.map(x=>({...card(x),source_group:"application",usage_note:"今天08:00已教；应用复现"})));
   const q=[0,1,2].map(i=>({type:"choice",prompt:"哪个词正确",options:["f0","n0","f1"],answer_index:i,answer:["f0","n0","f1"][i],explain:"解释"})).concat([0,1].map(i=>({type:"fill",prompt:"填空：Saya ____ hari ini.（提示）",answer:"belajar",explain:"解释"})),[{type:"order",prompt:"按照中文排列印尼语：我想学习",tokens:["Saya","ingin","belajar","hari","ini."],answer:"Saya ingin belajar hari ini.",answer_cn:"我今天想学习",explain:"解释"}]);
   const lesson={date:day,session:"pm",time:"18:00",day:38,title:"18:00 晚课",write_status:"lesson_complete",new_words:[...nw],vocab:v,reading:{text:wctext,cn:"中文"},dialogue:{title:"对话",lines:Array.from({length:4},(_,i)=>({speaker:i%2?"B":"A",id:"Saya ingin belajar.",cn:"我想学习"}))},rewrite:Array.from({length:3},()=>({task:"翻译",reference_answer:"Saya bekerja.",reference_cn:"我工作"})),daily_test:{questions:q,self_check:["自己复盘"]},review:{title:"最后复盘",steps:["第一","第二"]}};
   return {lesson,index:{dates:[{date:"2026-09-27",am:true,pm:true},{date:day,am:true,pm:false}],updated:day},runtime,rules:{version:4},expectedDate:day,expectedSession:"pm",sameDayAm:{date:day,session:"am",time:"08:00",vocab:app.concat(Array.from({length:7},(_,i)=>"other"+i)).map(word=>({word})),review_vocab:["review0"]}};
 }
 let count=0;const ok=(name,input)=>{const r=validate(input);if(!r.ok)throw Error(name+" valid failed "+JSON.stringify(r.errors));count++};const bad=(name,input,code)=>{const r=validate(input);if(r.ok||!r.errors.some(x=>x.code===code))throw Error(name+" expected "+code+" got "+JSON.stringify(r.errors));count++};
 ok("normal AM",AM());ok("normal PM",PM());
 // Ordinary choice language: old lessons stay valid; the dated gate rejects Chinese and mixed prompts.
 for(const session of ["am","pm"]){
   const x=session==="am"?AM():PM(),key=session==="am"?"question":"prompt",qs=session==="am"?x.lesson.quiz:x.lesson.daily_test.questions.filter(q=>q.type==="choice");
   x.choiceLanguageFrom=x.expectedDate;
   bad(session+" Chinese choice prompt",x,"CHOICE_PROMPT_LANGUAGE");
   qs.forEach(q=>q[key]="Kalimat mana yang tepat?");
   ok(session+" Indonesian choices; Chinese explanations and PM fill/order unchanged",x);
   qs[0][key]+="（请选择）";bad(session+" mixed-language choice prompt",x,"CHOICE_PROMPT_LANGUAGE");
   qs[0][key]="123?";bad(session+" choice prompt must contain letters",x,"CHOICE_PROMPT_LANGUAGE");
   qs[0][key]="请选择";x.choiceLanguageFrom="2026-12-17";ok(session+" historical language not retroactively rejected",x);
 }
 // 2026-10-18: lesson_focus — required from FOCUS_REQUIRED_FROM (fixtures predate it unless focusRequiredFrom is set).
 {const fAM=x=>({words:x.lesson.vocab.slice(0,3).map(v=>v.word),patterns:[0,1].map(i=>({pattern:"Saya … hari ini",cn:"我……今天",example:x.lesson.sentences[i].text,example_cn:x.lesson.sentences[i].cn}))});
  const fPM=x=>({words:x.lesson.new_words.slice(0,3),patterns:[0,1].map(i=>({pattern:"…",cn:"对话",example:x.lesson.dialogue.lines[i].id,example_cn:x.lesson.dialogue.lines[i].cn||"中文"}))});
  ok("old lesson without lesson_focus stays valid",AM());
  {const x=AM();x.focusRequiredFrom=x.expectedDate;bad("AM after the cutoff needs lesson_focus",x,"LESSON_FOCUS_MISSING");}
  {const x=AM();x.focusRequiredFrom=x.expectedDate;x.lesson.lesson_focus=fAM(x);ok("AM with lesson_focus from its own words and sentences",x);}
  {const x=PM();x.focusRequiredFrom=x.expectedDate;x.lesson.lesson_focus=fPM(x);ok("PM with lesson_focus from its own words and dialogue",x);}
  {const x=AM();x.lesson.lesson_focus=fAM(x);x.lesson.lesson_focus.words[0]="belum diajar";bad("focus word must be a lesson word",x,"LESSON_FOCUS_WORD");}
  {const x=AM();x.lesson.lesson_focus=fAM(x);x.lesson.lesson_focus.patterns[0].example="Kalimat ini tidak ada di pelajaran.";bad("pattern example must be copied from the lesson",x,"LESSON_FOCUS_PATTERN");}
  {const x=AM();x.lesson.lesson_focus=fAM(x);x.lesson.lesson_focus.words.pop();bad("exactly 3 focus words",x,"LESSON_FOCUS_INVALID");}
  {const x=PM();x.lesson.lesson_focus=fPM(x);x.lesson.lesson_focus.patterns.pop();bad("exactly 2 patterns",x,"LESSON_FOCUS_INVALID");}}
 // 2026-10-22: internal system words must not reach the learner (LESSON-QUALITY 7d), from JARGON_FROM.
 {const j=x=>{x.jargonFrom=x.expectedDate;return x};
  ok("AM and PM fixtures have no system words",j(AM()));ok("PM fixture has no system words (application stays a group value)",j(PM()));
  {const x=j(PM());x.lesson.vocab[0].usage_note="在 runtime.oral_new_pool 中具备合法口语新词资格";bad("runtime/pool wording in a word card is refused",x,"LEARNER_JARGON");}
  {const x=j(PM());x.lesson.vocab[0].usage_note="重点复习，当前真实错题压力较高（hard）";bad("(hard) label is refused",x,"LEARNER_JARGON");}
  {const x=j(AM());x.lesson.review=[x.lesson.review[0],"复习 application 词",x.lesson.review[2]];bad("application as a group name is refused",x,"LEARNER_JARGON");}
  {const x=j(AM());x.lesson.vocab[0].en="application; use";ok("the English gloss may say application",x);}
  {const x=AM();x.lesson.vocab[0].usage_note="runtime";ok("lessons before the cutoff are not re-judged",x);}}
 // 2026-10-16: optional review_cards.
 {const cards=()=>({recall:[0,1,2,3].map(i=>({cn:"中文"+i,id:"new"+i})),frames:["Saya … hari ini."],contrasts:[{items:[{id:"new0",cn:"甲"},{id:"rev0",cn:"乙"}],note:"区别"}],apply:[{word:"rev0",usage:"用法",examples:[{id:"Saya pakai rev0.",cn:"我用。"}]}]});
  const x=AM();x.lesson.review_cards=cards();ok("AM with review_cards",x);
  const y=AM();y.lesson.review_cards=cards();y.lesson.review_cards.recall[0].id="belum diajar";bad("review_cards recall answer must be taught today",y,"AM_REVIEW_CARDS_ANSWER");
  const z=AM();z.lesson.review_cards=cards();z.lesson.review_cards.contrasts[0].items.pop();bad("review_cards contrast needs 2-3 words",z,"AM_REVIEW_CARDS_INVALID");
  const w=AM();w.lesson.review_cards=["x"];bad("review_cards must be an object",w,"AM_REVIEW_CARDS_INVALID");}
 {const x=AM();x.runtime.new_pool.push("f1");x.runtime.new_pool_fuzzy.push("f1");x.runtime.oral_new_pool=[["f0"],["f1"]];x.runtime.oral_new_pool_dont=[];x.lesson.vocab.forEach(v=>v.is_oral_new=false);ok("AM all fuzzy oral cannot override ten dont",x)}
 {const x=AM();x.runtime.new_pool=x.runtime.new_pool.filter(w=>w!=="new9").concat(["f1"]);x.runtime.new_pool_dont.pop();x.runtime.new_pool_fuzzy.push("f1");x.runtime.oral_new_pool=[["f0"],["f1"]];x.runtime.oral_new_pool_dont=[];x.lesson.vocab.forEach(v=>v.is_oral_new=false);x.lesson.vocab[9]={...card("f0"),is_oral_new:true};ok("AM one fuzzy slot cannot force two oral",x)}
 {const x=AM();x.lesson.vocab.forEach(v=>v.is_oral_new=false);bad("AM still requires two eligible oral dont",x,"ORAL_COUNT")}
 {const make=()=>{const x=AM();x.runtime.new_pool=x.runtime.new_pool.filter(w=>w!=="new9").concat(["f1"]);x.runtime.new_pool_dont.pop();x.runtime.new_pool_fuzzy.push("f1");x.runtime.oral_new_pool=[["new0"],["f0"]];x.runtime.oral_new_pool_dont=[["new0"]];x.lesson.vocab.forEach(v=>v.is_oral_new=false);x.lesson.vocab[9]={...card("f0"),is_oral_new:true};return x};
  const x=make();x.lesson.vocab[0].is_oral_new=true;ok("AM can combine one oral dont and one oral fuzzy when both slots exist",x);
  bad("AM cannot ignore its only legal oral dont",make(),"ORAL_DONT_PRIORITY")}
 {const x=PM();x.runtime.new_pool.push("u0");x.runtime.new_pool_unclassified=["u0"];x.runtime.oral_new_pool=[["u0"]];x.lesson.vocab[0].is_oral_new=false;ok("PM unclassified-only oral cannot force ineligible new word",x)}
 {const x=PM();x.lesson.vocab[0].is_oral_new=false;bad("PM still requires a genuinely eligible oral word",x,"PM_ORAL_COUNT")}
 // Regression for 2026-09-28: generated content incorrectly mixed AM and PM keys.
 const matrix=[
  ["AM card missing display","am",x=>delete x.lesson.vocab[0].display,"VOCAB_FIELD_MISSING"],
  ["AM card missing audio_text","am",x=>delete x.lesson.vocab[0].audio_text,"VOCAB_FIELD_MISSING"],
  ["AM PM-style sentence id instead of text","am",x=>{x.lesson.sentences[0].id=x.lesson.sentences[0].text;delete x.lesson.sentences[0].text},"AM_SENTENCES_INVALID"],
  ["AM PM-style quiz prompt instead of question","am",x=>{x.lesson.quiz[0].prompt=x.lesson.quiz[0].question;delete x.lesson.quiz[0].question},"QUESTION_INVALID"],
  ["AM fill question rather than third choice","am",x=>{x.lesson.quiz[2]={type:"fill",prompt:"填空：____",answer:"new2",explain:"解释"}},"QUESTION_INVALID"],
  ["PM card missing audio_text","pm",x=>delete x.lesson.vocab[0].audio_text,"VOCAB_FIELD_MISSING"],
  ["PM dialogue written as array instead of object","pm",x=>x.lesson.dialogue=x.lesson.dialogue.lines,"PM_DIALOGUE_INVALID"],
  ["PM AM-style choice question instead of prompt","pm",x=>{const q=x.lesson.daily_test.questions[0];q.question=q.prompt;delete q.prompt},"QUESTION_INVALID"],
  ["PM fill without inline Chinese hint","pm",x=>x.lesson.daily_test.questions[3].prompt="填空：Saya bekerja.","PM_FILL_INVALID"],
  ["PM final review items instead of steps","pm",x=>{x.lesson.review.items=x.lesson.review.steps;delete x.lesson.review.steps},"PM_FINAL_REVIEW_INVALID"],
  ["AM duplicate","am",x=>x.lesson.vocab[9].word=x.lesson.vocab[0].word,"CORE_WORDS_INVALID"],
  ["AM unknown new","am",x=>x.lesson.vocab[0].word="unknown","NEW_WORD_INELIGIBLE"],
  ["AM fuzzy when dont sufficient","am",x=>x.lesson.vocab[9].word="f0","AM_DONT_PRIORITY"],
  ["AM missing root_cn","am",x=>x.lesson.vocab[0].root_cn="","ROOT_CN_MISSING"],
  ["AM old runtime","am",x=>x.runtime.lesson_watermark="2026-09-26 18:00","BASELINE_SYNC_STALE"],
  ["AM wrong identity","am",x=>x.lesson.date="2026-09-29","IDENTITY_MISMATCH"],
  ["AM duplicate index date","am",x=>x.index.dates.push({...x.index.dates.at(-1)}),"INDEX_INVALID"],
  ["AM already published","am",x=>x.index.dates.at(-1).am=true,"ALREADY_PUBLISHED"],
  ["AM review ineligible","am",x=>x.lesson.review_vocab[0]="invalid","REVIEW_INELIGIBLE"],
  ["AM quiz no real review answer","am",x=>x.lesson.quiz[0].options=["new0","new1"],"AM_REVIEW_QUIZ_MISSING"],
  ["AM answer leak","am",x=>x.lesson.quiz[0].question="rev0 对吗","AM_QUIZ_ANSWER_LEAK"],
  ["AM reading short","am",x=>x.lesson.reading.text="short","READING_INVALID"],
  ["AM previous PM repetition","am",x=>x.previousPm.new_words=["new0"],"CROSS_DAY_NEW_REPEAT"],
  ["AM no output","am",x=>delete x.lesson.output,"AM_OUTPUT_INVALID"],
  ["PM no dialogue","pm",x=>delete x.lesson.dialogue,"PM_DIALOGUE_INVALID"],
  ["PM missing rewrite","pm",x=>delete x.lesson.rewrite,"PM_REWRITE_INVALID"],
  ["PM old rewrite_application","pm",x=>x.lesson.rewrite_application=x.lesson.rewrite,"PM_LEGACY_REWRITE"],
  ["PM bad answer index","pm",x=>x.lesson.daily_test.questions[0].answer_index=99,"QUESTION_INVALID"],
  ["PM answer mismatch","pm",x=>x.lesson.daily_test.questions[0].answer="wrong","ANSWER_MISMATCH"],
  ["PM items legacy","pm",x=>x.lesson.daily_test.items=x.lesson.daily_test.questions,"PM_TEST_SCHEMA"],
  ["PM new unknown","pm",x=>x.lesson.vocab[0].word="unknown","NEW_WORD_INELIGIBLE"],
  ["PM AM overlap","pm",x=>x.lesson.vocab[0].word="app0","SAME_DAY_NEW_REPEAT"],
  ["PM false application marker","pm",x=>x.lesson.vocab.at(-1).usage_note="none","AM_MARKER_MISSING"],
  ["PM group repeat","pm",x=>x.lesson.vocab.at(-1).word="review0","CORE_WORDS_INVALID"],
  ["PM no AM prerequisite","pm",x=>x.index.dates.at(-1).am=false,"AM_PREREQUISITE_MISSING"],
  ["PM no self check","pm",x=>x.lesson.daily_test.self_check=[],"PM_SELF_CHECK_INVALID"],
  ["PM malformed order answer","pm",x=>x.lesson.daily_test.questions[5].answer="I forgot.","PM_ORDER_ANSWER_MISMATCH"],
  ["PM bad status","pm",x=>x.lesson.write_status="draft","PM_STATUS_INVALID"]
 ];
 for(const [name,sess,mutate,code] of matrix){const x=sess==="am"?AM():PM();mutate(x);bad(name,x,code)}

 // Rotation tests use a real seven-day-shaped completed history and reject repeats without fresh errors.
 const rota={enabled:true,effective_date:"2026-09-28",lookback_days:7};
 {const x=PM();x.rules.review_rotation=rota;bad("PM missing review history",x,"REVIEW_HISTORY_MISSING")}
 {const x=PM();x.rules.review_rotation=rota;x.reviewHistory=[{...x.sameDayAm,review_vocab:["review0"]},{date:"2026-09-27",session:"am",review_vocab:[]},{date:"2026-09-27",session:"pm",vocab:[]}];bad("PM same-day core review",x,"PM_SAME_DAY_REVIEW_REPEAT")}
 {const x=PM();x.rules.review_rotation=rota;x.reviewHistory=[{date:"2026-09-27",session:"am",review_vocab:[]},{date:"2026-09-27",session:"pm",vocab:[]},{...x.sameDayAm,review_vocab:["review0"]}];x.runtime.review_pool[0]=["review0",1,0,"2026-09-28T03:00:00.000Z"];x.runtime.generated_at="2026-09-28T04:00:00.000Z";ok("PM new wrong signal overrides same-day cooldown",x)}
 {const x=AM();x.rules.review_rotation=rota;x.reviewHistory=[{date:"2026-09-27",session:"am",review_vocab:[]},{date:"2026-09-27",session:"pm",vocab:[{word:"rev0",source_group:"review"}]}];bad("AM repeats previous PM without new wrong",x,"AM_PREVIOUS_PM_REVIEW_REPEAT")}
 return {passed:count,failed:0,makeAm:AM,makePm:PM};
};
const results=runTests(validate);
const rotationIntegration=require('./test-review-rotation')(results.makePm,validate);
console.log('Review rotation tests (recent-4-day cap, focus quota, AM-review application):',rotationIntegration,'passed');
console.log('Stage 1 pre-publication guard:',JSON.stringify(results));
// Read-only phase-1 lesson context regression, no context output committed by this runner.
require('./test-build-lesson-context');
module.exports={makeAm:results.makeAm,makePm:results.makePm};
