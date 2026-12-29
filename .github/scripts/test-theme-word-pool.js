'use strict';
const assert=require('node:assert/strict');
const {collectThemeWords,weekForDate,priorTaughtThemeWords,checkDraft,checkDraftLocal}=require('./theme-word-pool');
let checks=0;
const t=(name,fn)=>{try{fn();checks++;}catch(e){e.message=name+': '+e.message;throw e}};
function run(){
const doc={version:1,per_lesson:2,weeks:[
 {theme_id:'logistics',start_date:'2026-11-23',approved:true,words:[
  {word:'resi',cn:'运单号'},{word:'ongkir',cn:'运费',formal:'ongkos kirim'},{word:'paket',cn:'包裹'},
  {word:'gudang',cn:'仓库'},{word:'lacak',cn:'追踪'},{word:'kurir',cn:'快递员'},{word:'bad\nword',cn:'x'},{word:'kosong',cn:''},
  {word:'tertahan',cn:'滞留'}]},
 {theme_id:'government',start_date:'2026-11-30',approved:true,words:[{word:'KTP',cn:'身份证'}]},
 {theme_id:'health',start_date:'2026-12-07',approved:false,words:[{word:'resep',cn:'处方'}]}
]};
const weakMap=new Map([['gudang',{word:'gudang',status:'mastered'}],['lacak',{word:'lacak',status:'active',reasons:['memory_fuzzy']}]]);
const base={doc,dailySet:new Set(),weakMap,primarySet:new Set(['paket']),secondarySet:new Set(['kurir'])};
const at=wm=>collectThemeWords({...base,lessonWatermark:wm});
t('closed before the previous Sunday PM is published',()=>{assert.deepEqual(at('2026-11-22 08:00').release,[]);assert.deepEqual(at('2026-11-22 08:00').eligible,[])});
t('opens after the previous Sunday PM; releases exactly per_lesson words in list order',()=>assert.deepEqual(at('2026-11-22 18:00').release.map(x=>x.word),['resi','ongkir']));
t('skips mastered, garbled and meaning-less entries, not legal overlapping admissions',()=>assert.deepEqual(at('2026-11-22 18:00').eligible.map(x=>x.word),['resi','ongkir','paket','lacak','kurir','tertahan']));
t('teaching the released words moves the release forward',()=>assert.deepEqual(collectThemeWords({...base,dailySet:new Set(['resi','ongkir']),lessonWatermark:'2026-11-23 08:00'}).release.map(x=>x.word),['paket','lacak']));
t('unfinished words carry over before the next week',()=>assert.deepEqual(collectThemeWords({...base,dailySet:new Set(['resi']),lessonWatermark:'2026-11-29 18:00'}).release.map(x=>x.word),['ongkir','paket']));
t('unapproved weeks never release',()=>assert.ok(!collectThemeWords({...base,dailySet:new Set(['resi','ongkir','lacak','tertahan','ktp']),lessonWatermark:'2026-12-08 08:00'}).eligible.some(x=>x.word==='resep')));
t('taught words without a weakness record are returned for review; with a record the weakness rules take over',()=>{
  const r=collectThemeWords({...base,dailySet:new Set(['resi','lacak']),lessonWatermark:'2026-11-23 18:00'});
  assert.deepEqual(r.taughtNoRecord.map(x=>x.word),['resi']);});
t('keeps meta for lesson generation',()=>assert.deepEqual(at('2026-11-22 18:00').release[1],{word:'ongkir',cn:'运费',formal:'ongkos kirim',note:'',theme_id:'logistics'}));
t('weekForDate: the approved week a date falls in (start .. start+6), else null',()=>{
  assert.equal(weekForDate(doc,'2026-11-29').theme_id,'logistics');assert.equal(weekForDate(doc,'2026-11-30').theme_id,'government');
  assert.equal(weekForDate(doc,'2026-12-06').theme_id,'government');assert.equal(weekForDate(doc,'2026-12-07'),null,'unapproved week');assert.equal(weekForDate(doc,'2026-11-22'),null);});
t('prior taught evidence is date-safe and never treats a new-pool word as taught',()=>{
  const rt={lesson_watermark:'2026-12-10 18:00',review_pool:[['lama']],recurrence_pool:[['puskesmas'],['belum']],new_pool:[['belum']]};
  assert.deepEqual([...priorTaughtThemeWords(rt,'2026-12-11','am')],['lama','puskesmas']);
  assert.equal(priorTaughtThemeWords(rt,'2026-12-10','pm').size,0);
  assert.equal(priorTaughtThemeWords(rt,'2026-12-09','am').size,0);
});
t('draft rejects taught, mastered, library, previous-theme and duplicate candidates',()=>{
  const rows=['old','known','primary','secondary','previous','fresh','fresh'].map(word=>({word,cn:'例'}));
  const out=checkDraft(rows,{dailySet:new Set(['old']),weakMap:new Map([['known',{status:'mastered'}]]),primarySet:new Set(['primary']),secondarySet:new Set(['secondary']),priorSet:new Set(['previous'])});
  assert.deepEqual(out.map(x=>x.ok),[false,false,false,false,false,true,false]);
  assert.deepEqual(out.map(x=>x.reasons[0]),['already_taught','mastered','primary_library','secondary_library','prior_theme',undefined,'duplicate_draft']);
});
t('real local draft check excludes puskesmas as already taught',()=>{
  const result=checkDraftLocal(require('path').resolve(__dirname,'..','..'),[{word:'puskesmas',cn:'社区卫生所'}])[0];
  assert.ok(!result.ok&&result.reasons.includes('already_taught'));
});
t('validator: previously taught puskesmas is not blocked, truly untaught listed word still is',()=>{
  const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'..','..');
  const rd=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
  const {validate}=require('./validate-lesson-candidate');
  const lesson=rd('data/daily/2026-12-10-am.json');lesson.date='2026-12-11';
  lesson.reading.text+=' Puskesmas.';
  const runtime=rd('data/learning-runtime.json'),index=rd('data/daily/index.json');
  // Use a fixed, synchronized prior snapshot so this regression stays stable as real courses advance.
  const rt={...runtime,lesson_watermark:'2026-12-10 18:00',review_pool:[],recurrence_pool:[['puskesmas',1,'社区卫生所']],new_pool:[]};
  const idx={...index,updated:'2026-12-10',dates:index.dates.filter(r=>r.date<='2026-12-10')};
  const tw={teach_first_from:'2026-12-02',weeks:[{theme_id:'health',start_date:'2026-12-07',approved:true,words:[{word:'puskesmas',cn:'社区卫生所'}]}]};
  const args={lesson,index:idx,runtime:rt,rules:rd('data/learning-pool-rules.json'),expectedDate:'2026-12-11',expectedSession:'am',reviewHistory:[],themeWords:tw};
  const blocked=r=>r.errors.some(e=>e.code==='THEME_WORD_NOT_TAUGHT_YET');
  assert.equal(blocked(validate(args)),false);
  assert.equal(blocked(validate({...args,runtime:{...rt,recurrence_pool:[]}})),true);
  assert.equal(blocked(validate({...args,runtime:{...rt,new_pool:[['puskesmas']]}})),true);
});
t('per_lesson is capped at 3 and the real data file is well-formed',()=>{
  assert.equal(collectThemeWords({...base,doc:{...doc,per_lesson:9},lessonWatermark:'2026-11-22 18:00'}).perLesson,3);
  const real=JSON.parse(require('fs').readFileSync('data/theme-words.json','utf8'));
  assert.equal(real.per_lesson,2);
  for(const w of real.weeks){assert.match(w.start_date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(w.start_date+'T00:00:00Z').getUTCDay(),1,'start_date must be a Monday');
    const ks=w.words.map(x=>String(x.word).trim().toLowerCase());assert.equal(new Set(ks).size,ks.length,'duplicate word in '+w.theme_id);
    w.words.forEach(x=>assert.ok(String(x.cn||'').trim(),'missing cn: '+x.word));}
});
}
if(require.main===module){run();console.log('Theme new-word pool tests passed: '+checks)}
module.exports={run};
