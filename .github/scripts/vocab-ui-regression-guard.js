const fs=require('fs');
const path=require('path');
const vm=require('vm');
const zlib=require('zlib');
const crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const exists=p=>fs.existsSync(path.join(ROOT,p));
const failures=[];
const EXPECTED_BIPA={A1:515,A2:290,B1:204,B2:274};
function ok(cond,msg){if(!cond)failures.push(msg)}

try{
  const index=read('index.html');
  const loader=read('data/vocab-memory-feedback.js');
  const bipaLoader=read('data/bipa-json-loader-20260917.js');
  const controller=read('data/vocab-controller-20260917.js');
  const unified=read('data/vocab-unified-renderer-20260917.js');
  const toolbar=read('data/vocab-bipa-toolbar-compact-20260917.js');
  const guard=read('data/vocab-unified-ui-guard-20260917.js');
  const flip=read('data/vocab-flip-content-fix-20260917.js');
  const weaknessPool=read('data/weakness-pool.js');
  const weaknessSync=read('data/weakness-sync-client.js');
  const reviewStub=read('data/vocab-review-ui.js');
  const levelManifest=JSON.parse(read('data/bipa-level-manifest.json'));

  [
    ['data/vocab-memory-feedback.js',loader],
    ['data/bipa-json-loader-20260917.js',bipaLoader],
    ['data/vocab-controller-20260917.js',controller],
    ['data/vocab-unified-renderer-20260917.js',unified],
    ['data/vocab-bipa-toolbar-compact-20260917.js',toolbar],
    ['data/vocab-unified-ui-guard-20260917.js',guard],
    ['data/vocab-flip-content-fix-20260917.js',flip],
    ['data/weakness-pool.js',weaknessPool],
    ['data/weakness-sync-client.js',weaknessSync],
    ['data/vocab-review-ui.js',reviewStub]
  ].forEach(([name,code])=>new vm.Script(code,{filename:name}));

  const profileTemplate=index.match(/<template id="profileModuleScripts">([\s\S]*?)<\/template>/);
  const profileScripts=[...(profileTemplate?.[1]||'').matchAll(/<script\s+src=["']([^"']+)["']/g)].map(m=>m[1]);
  const executableIndex=index.replace(/<template\b[^>]*>[\s\S]*?<\/template>/g,'');
  const externalScripts=[...executableIndex.matchAll(/<script\s+src=["']([^"']+)["']/g)].map(m=>m[1]);
  const memoryPos=externalScripts.findIndex(x=>x.includes('vocab-memory-feedback.js'));
  ok(memoryPos>=0,'index must load vocab-memory-feedback.js');
  ok(memoryPos===externalScripts.length-1,'vocab-memory-feedback.js must remain the last external script in index.html');
  // Homepage is one entry point: index owns the structural slots, each module only fills its own container.
  const heroPos=index.indexOf('<div class="hero">'),profilePos=index.indexOf('id="vocabProfile"'),listenPos=index.indexOf('id="listenQuickCard"'),modsPos=index.indexOf('id="homeModules"');
  const coachHomePos=index.indexOf('id="vocabCoachHome"');
  ok(heroPos>=0&&coachHomePos===-1&&heroPos<profilePos&&profilePos<listenPos&&listenPos<modsPos,'homepage order: lessons, compact profile, training, other tools; no extra plan');
  ok(index.includes('#home .homePracticeHeader #openVocabProfile{display:inline-flex')&&index.includes('min-height:36px;margin:0;padding:7px 12px')&&!index.includes('查看加练')&&!index.includes('class="homeLearningGrid"'),'profile link has compact first-paint layout without extra plan');
  ok((index.match(/id="vocabProfile"/g)||[]).length===1,'homepage profile must have exactly one mount container');
  const gridPos=index.indexOf('class="homePracticeHeader"'),shortcutPos=index.indexOf('class="homeShortcuts"'),otherTitlePos=index.indexOf('其他学习工具');
  ok(heroPos<gridPos&&gridPos<profilePos&&profilePos<shortcutPos&&shortcutPos<listenPos&&listenPos<otherTitlePos&&otherTitlePos<modsPos,'homepage shows training header with profile, three shortcuts, then remaining tools');
  ok(index.includes('#home .homePracticeHeader{display:flex;align-items:center;justify-content:space-between')&&index.includes('#home .homeShortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))'),'single profile entry and three shortcuts must exist in first-paint CSS');
  ok(index.includes('onclick="openListeningWords()"')&&index.includes('onclick="openQuickPracticeV2()"')&&index.includes('onclick="openAutomationTraining()"'),'all three shortcut cards must open the existing training modules');
  ok(index.includes('#home #homeModules>.module[data-home-module="quick"],#home #homeModules>.module[data-home-module="automation"]{display:none!important}'),'old duplicate quick/automation tool cards must stay hidden at first paint');
  ok((index.match(/id="listenQuickCard"/g)||[]).length===1,'listening shortcut must have one live-card container');
  ok(index.includes('#home .homeShortcuts>#listenQuickCard{margin:0;height:100%}'),'listening card must cancel legacy bottom margin and align with adjacent shortcuts at first paint');

  ok(!index.includes('A2+ → B1 · 雅加达真实口语优先 · 你的个人词库'),'retired homepage subtitle must stay removed');
  ok(!index.includes('每天 08:00 / 18:00 自动生成到网站。学完后只点一次'),'retired homepage lesson instructions must stay removed');
  const profileUi=read('data/vocab-profile-ui.js');
  const profileEvidence=read('data/vocab-profile-evidence.js');
  const studyCoach=read('data/vocab-study-coach.js');
  const automation=read('data/automation-training.js');
  const quick=read('data/home-learning-upgrade-v2.js');
  const listenUi=read('data/listening-word-training.js');
  const weakPage=read('data/weakness-paging-roots.js');
  new vm.Script(weakPage,{filename:'data/weakness-paging-roots.js'});
  new vm.Script(profileUi,{filename:'data/vocab-profile-ui.js'});
  new vm.Script(profileEvidence,{filename:'data/vocab-profile-evidence.js'});
  new vm.Script(studyCoach,{filename:'data/vocab-study-coach.js'});
  new vm.Script(automation,{filename:'data/automation-training.js'});
  new vm.Script(quick,{filename:'data/home-learning-upgrade-v2.js'});
  new vm.Script(listenUi,{filename:'data/listening-word-training.js'});
  const evidencePos=externalScripts.findIndex(x=>x.includes('data/vocab-profile-evidence.js'));
  const profileScriptPos=externalScripts.findIndex(x=>x.includes('data/site-resource-loader.js'));
  ok(evidencePos>=0&&profileScriptPos>evidencePos&&profileScripts.some(x=>x.includes('data/vocab-profile-ui.js'))&&!externalScripts.some(x=>x.includes('data/vocab-profile-ui.js')),'local profile evidence starts before the lazy profile route; profile UI is not eager-loaded');
  const coachPos=externalScripts.findIndex(x=>x.includes('data/vocab-study-coach.js'));
  const autoPos=externalScripts.findIndex(x=>x.includes('data/automation-training.js'));
  const quickPos=externalScripts.findIndex(x=>x.includes('data/home-learning-upgrade-v2.js'));
  const listeningTemplate=index.match(/<template id="listeningModuleScripts">([\s\S]*?)<\/template>/);
  const listeningPos=externalScripts.findIndex(x=>x.includes('data/listening-word-training.js'));
  const trainingTemplate=index.match(/<template id="trainingModuleScripts">([\s\S]*?)<\/template>/),maintenancePos=externalScripts.findIndex(x=>x.includes('data/training-maintenance.js'));
  ok(evidencePos>=0&&coachPos>evidencePos&&autoPos===-1&&quickPos===-1&&trainingTemplate?.[1].includes('data/home-learning-upgrade-v2.js')&&listeningPos===-1&&maintenancePos>coachPos&&profileScriptPos>maintenancePos&&trainingTemplate?.[1].includes('data/automation-training.js')&&trainingTemplate?.[1].includes('data/weakness-paging-roots.js')&&listeningTemplate?.[1].includes('data/listening-word-training.js'),'shared coach and data-only maintenance precede the loader; automatic, weakness and listening UI stay inert until needed');
  ok(studyCoach.includes('eligibleSet')&&studyCoach.includes('requestVerification'),'coach must keep targeted self-verification and typed eligibility');
  ok(studyCoach.includes('indo_vocab_skill_rounds_v1')&&studyCoach.includes('round(mode,')&&studyCoach.includes('markAnswer(mode,'),'three modes must share a small stable round mechanism');
  ok(studyCoach.includes("status(mode,word")&&studyCoach.includes("mode==='quick'")&&studyCoach.includes("mode==='listen'")&&studyCoach.includes("mode==='auto'"),'skill states must have independent eligibility and due dates');
  ok(studyCoach.includes('review_level')&&studyCoach.includes('review_due')&&studyCoach.includes('review_last_counted_day'),'quick and listening ladders must use real cross-day events and distinct dates');
  ok(!studyCoach.includes('dailySession')&&!studyCoach.includes('indo_vocab_coach_daily_session_v1')&&studyCoach.includes('const ROUND_KEY='),'retired daily plan is absent; per-mode rounds remain');
  ok(profileEvidence.includes('indo_vocab_profile_longterm_v1')&&profileEvidence.includes('compactSummary(longterm())'),'long-term ability must not depend on 1500 most recent events');
  ok(automation.includes("VocabStudyCoach.candidates('auto')")&&quick.includes("window.VocabStudyCoach.candidates('quick')")&&listenUi.includes("coach.round('listen'"),'all three entrypoints must use their own due queues without taking other module words');
  ok(quick.includes("coach.round('quick'")&&quick.includes('继续下一组')&&quick.includes("coach.markAnswer('quick'"),'quick can continue ten-word rounds and records independent visual results');
  ok(automation.includes('old.words.length&&(!force||old.words.some')&&automation.includes('今天已记录')&&automation.includes("coach.eligible(word,Date.now(),'auto')"),'automation persists unanswered cards and honors active-only cooldown');
  ok(listenUi.includes('state.queue=coach.round')&&listenUi.includes('查看今日剩余听词')&&listenUi.includes("VocabStudyCoach.markAnswer('listen'"),'listening uses stable per-mode batches and records first-hear quality');
  ok(!index.includes('id="vocabCoachHome"')&&profileUi.includes('wordProfileHTML(selectedWord)')&&profileUi.includes('data-coach-start')&&profileUi.includes('网站学习记录')&&profileUi.includes('本机练习记录'),'profile must distinguish remote mastery from local skill progress');
  ok(!index.includes("openVocabProfileDetail('today')")&&index.includes("openVocabProfileDetail('week')")&&profileUi.includes('function loadDetail()')&&!profileUi.includes('function renderHomeCoach(')&&!profileUi.includes('function renderHomeCard('),'home profile is a static entry without extra plan; detailed statistics load on entry only');
  ok(automation.includes('openAutomationTrainingWord')&&automation.includes('function buildSentence(item)')&&automation.includes('data-retry'),'automation must directly train selected words, grade stage-three sentence building and keep end-of-round retries practice-only');

  ok(studyCoach.includes('overdue')&&studyCoach.includes('category(a)')&&studyCoach.includes('statistics(mode'),'due backlog, unverified and low-frequency review must be globally visible');
  ok(studyCoach.includes('pendingSet')&&weakPage.includes('coach.requestVerification(word)')&&!weakPage.includes("wp.markMastered(word,'weakness_done')"),'weak-page known button only reserves delayed verification');
  ok(weakPage.includes('PAUSE_KEY')&&weakPage.includes('weakRestoreBtn')&&weakPage.includes('data-pause-word'),'untaught reader words may be paused and restored without fake mastery');
  ok(!weaknessPool.includes("x.mastered_reason='3_correct'"),'three recognition answers must not auto-master the word');
  ok(listenUi.includes('const allowed=rootCoachEligible(),used=new Set(state.queue.map')&&listenUi.includes('allowed&&!allowed.has(k)')&&!listenUi.includes('state.queue.splice('),'listening contrasts must not inject unreserved scored questions');
  ok(automation.includes("st.last_result=result.kind==='self_checked'?'self_checked':'right'"),'stage-three self-assessment must retain its own evidence type');

  ok(read('data/site-resource-loader.js').includes('root.openQuickPracticeWordV2=word=>openQuick(word)')&&listenUi.includes('openWord:openWord')&&read('data/site-resource-loader.js').includes('root.openListeningWordTarget=word=>openListening(word)'),'quick and listening practice must support exact-word entry');
  ok(profileEvidence.includes('indo_vocab_profile_evidence_v2')&&profileEvidence.includes('DAILY_VOCAB_DB'),'local evidence must limit observations to formally taught words');
  ok(profileEvidence.includes('quick-practice-updated')&&profileEvidence.includes('listening-answer-recorded')&&profileEvidence.includes('automation-training-updated'),'profile must capture all three actual training result events');
  ok(listenUi.includes("new CustomEvent('listening-answer-recorded'"),'listening module must emit per-answer evidence');
  ok(profileUi.includes('VocabProfileEvidence.summarize()'),'profile detail ability totals must use local verified evidence');
  ok(profileUi.includes('ensureDetailPage();')&&profileUi.includes('window.loadVocabProfileDetail=loadDetail'),'profile installs its empty detail route and exposes on-demand initialization');
  ok(!profileUi.includes('DAILY_VOCAB_DB')&&!profileUi.includes('WeaknessPool'),'profile homepage must not recompute full vocab databases');
  ok(profileUi.includes('openVocabProfileDetail'),'profile summary must expose a clickable detail entry');
  ok(profileUi.includes('主词库当前待学习')&&profileUi.includes('第二词库当前待学习')&&
    profileUi.includes('primary_eligible_new_total')&&profileUi.includes('secondary_eligible_new_total')&&
    profileUi.includes("data.active_master_pool==='secondary_bipa'")&&
    !profileUi.includes('尚未正式学习 '+"'+data.primary_unlearned_total+'"),
    'profile displays eligible new words for the active primary/secondary pool, never ineligible primary leftovers');
  const poolStat=profileUi.match(/  function pendingPoolStat\(data\)\{([\s\S]*?)\n  \}/);
  ok(!!poolStat,'current vocabulary bank display helper exists');
  if(poolStat){
    try{
      const pending=vm.runInNewContext('(function(data){'+poolStat[1]+'\n})');
      const first=pending({active_master_pool:'primary',primary_eligible_new_total:9,secondary_eligible_new_total:167});
      const second=pending({active_master_pool:'secondary_bipa',primary_eligible_new_total:0,secondary_eligible_new_total:167});
      const exhausted=pending({active_master_pool:'secondary_bipa',primary_eligible_new_total:0,secondary_eligible_new_total:0});
      ok(first.label==='主词库当前待学习'&&first.count===9,'profile primary display uses primary remainder');
      ok(second.label==='第二词库当前待学习'&&second.count===167,'profile after handoff uses secondary remainder');
      ok(exhausted.count===0,'secondary bank exhaustion still displays accurate zero');
      const done=pending({active_master_pool:'exhausted',primary_eligible_new_total:0,secondary_eligible_new_total:0});
      ok(done.count==='已学完'&&/复习阶段/.test(done.label),'both banks used up: profile says the new words are finished (2026-11-16)');
    }catch(e){ok(false,'profile active-bank display contract: '+e.message)}
  }
  const profile=JSON.parse(read('data/vocab-profile.json')),runtime=JSON.parse(read('data/learning-runtime.json'));
  ok(profile.active_master_pool===runtime.active_master_pool &&
    profile.primary_eligible_new_total===runtime.stats.primary_new_pool_total_full &&
    profile.secondary_eligible_new_total===runtime.stats.secondary_new_pool_total_full,
    'built profile must copy active pool and both complete eligible new-word counts directly from runtime');
  ok(profile.review_phase&&typeof profile.review_phase.active==='boolean'&&(!profile.review_phase.active||(profile.review_phase.goals&&profile.review_phase.goals.use+profile.review_phase.goals.recognize+profile.review_phase.goals.none===profile.needs_reinforcement)),
    'built profile review_phase goals split exactly the words needing reinforcement');
  // 2026-12-11: overview, today, diagnosis; individual word detail opens from the problem list.
  ok(profileUi.includes("page.id='vocabProfileDetail'")&&profileUi.includes("[['week','学习总览'],['today','今日复习'],['ability','能力诊断']]")&&profileUi.includes("words:'ability',weak:'ability'"),'profile has three visible tabs and compatibility aliases');
  ok(profileUi.includes('function weekHTML(')&&profileUi.includes('本机验证的主动词汇')&&profileUi.includes('本机稳定识别词汇')&&profileUi.includes('trendHTML(data)')&&profileUi.includes('weeklyHTML(data)'),'overview preserves long-term statistics, weekly report and trend');
  ok(profileUi.includes('data-coach-select')&&profileUi.includes('data-vp-close-word')&&profileUi.includes('查看全部')&&profileUi.includes('data-vp-lazy'),'problem words open contextual detail; history and statistics render on expansion');
  ok(profileUi.includes('data-vp-action="automation"')&&profileUi.includes('data-vp-action="quick"'),'weak-word detail keeps direct training actions');
  ok(!externalScripts.some(x=>x.includes('library-switcher.js')),'legacy library-switcher must not be loaded by index.html');
  ok(!index.includes('sessionCount'),'retired 今日完成 vocab stat must not exist in index.html');
  ok(index.includes('grid-template-columns:repeat(3,1fr)'),'vocabulary stats bar must be three columns');

  const pData=loader.indexOf('bipa-json-loader-20260917.js');
  const pController=loader.indexOf('vocab-controller-20260917.js');
  ok(pData>=0&&pController>pData,'BIPA loader definition must load before VocabController');
  ok(!loader.includes('await window.BipaDataLoader.load()'),'homepage boot must not eagerly decompress BIPA data');
  ok(!loader.includes('bipa-secondary-seed-20260917.js'),'completed BIPA secondary migration must not reseed on every page load');
  ok(!loader.includes('VocabController.refresh'),'hidden vocabulary page must not be rebuilt again during global boot');
  ok(loader.includes('进入 B2 只请求和解压 B2'),'loader contract must document per-level BIPA loading');

  const activeOrder=['vocab-controller-20260917.js','vocab-unified-renderer-20260917.js','vocab-bipa-toolbar-compact-20260917.js','vocab-unified-ui-guard-20260917.js','vocab-flip-content-fix-20260917.js'];
  let last=-1;activeOrder.forEach(name=>{const p=loader.indexOf(name);ok(p>last,'active vocabulary chain order broken at '+name);last=p;});
  ['vocab-upgrade-gz-01.js','vocab-upgrade-gz-02.js','library-switcher.js','vocab-bipa-state-20260917.js'].forEach(name=>ok(!loader.includes(name),'loader must not execute retired controller/state module: '+name));

  ok(bipaLoader.includes("const EXPECTED={A1:515,A2:290,B1:204,B2:274}"),'BIPA loader must pin complete counts');
  ok(bipaLoader.includes("function levelScript(lv){return 'data/bipa-level-'"),'BIPA loader must address one level file at a time');
  ok(bipaLoader.includes('async function loadOne(level)'),'BIPA loader must expose one-level loading');
  ok(bipaLoader.includes('async function load(level)'),'BIPA loader must keep compatible load API');
  ok(bipaLoader.includes('if(lv)return loadOne(lv)'),'load(level) must only load the requested BIPA level');
  ok(bipaLoader.includes('window.BIPA_VOCAB_RAW[lv]=rows'),'BIPA loader must publish only the loaded level');
  ok(!bipaLoader.includes("data/bipa-gz-"),'browser BIPA loader must not request the combined all-level payload');

  const chunks=[];
  for(let i=1;i<=8;i++){
    const p=`data/bipa-gz-${String(i).padStart(2,'0')}.js`,s=read(p),m=s.match(/\+'([^']+)'\s*;?\s*$/);
    ok(!!m,'canonical BIPA compressed chunk cannot be parsed: '+p);if(m)chunks.push(m[1]);
  }
  let canonical=null;
  if(chunks.length===8){
    try{canonical=JSON.parse(zlib.gunzipSync(Buffer.from(chunks.join(''),'base64')).toString('utf8'))}catch(e){failures.push('canonical BIPA compressed JSON decode failed: '+e.message)}
    if(canonical){const counts={};Object.keys(EXPECTED_BIPA).forEach(lv=>{counts[lv]=Array.isArray(canonical[lv])?canonical[lv].length:0;ok(counts[lv]===EXPECTED_BIPA[lv],`canonical BIPA ${lv} count mismatch: ${counts[lv]} / ${EXPECTED_BIPA[lv]}`)});console.log('BIPA canonical counts:',counts)}
  }

  ok(levelManifest&&levelManifest.version===1,'BIPA level manifest version must be 1');
  for(const [lv,count] of Object.entries(EXPECTED_BIPA)){
    const p=`data/bipa-level-${lv.toLowerCase()}-gz.js`;
    ok(exists(p),'missing per-level BIPA payload: '+p);
    if(!exists(p))continue;
    const s=read(p);new vm.Script(s,{filename:p});
    const m=s.match(new RegExp('BIPA_LEVEL_GZ\\.'+lv+"='([^']+)'"));
    ok(!!m,'cannot parse per-level BIPA payload: '+p);if(!m)continue;
    let rows=null;try{rows=JSON.parse(zlib.gunzipSync(Buffer.from(m[1],'base64')).toString('utf8'))}catch(e){failures.push('per-level '+lv+' decode failed: '+e.message)}
    if(!rows)continue;
    ok(Array.isArray(rows)&&rows.length===count,`per-level BIPA ${lv} count mismatch: ${Array.isArray(rows)?rows.length:0} / ${count}`);
    if(canonical)ok(JSON.stringify(rows)===JSON.stringify(canonical[lv]),'per-level BIPA '+lv+' must exactly match canonical source');
    const meta=levelManifest.levels&&levelManifest.levels[lv];
    ok(meta&&meta.count===count,'manifest count mismatch for '+lv);
    const hash=crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    ok(meta&&meta.sha256===hash,'manifest hash mismatch for '+lv);
  }

  // A controller change must bump its URL in the lazy loader; otherwise browser cache can
  // keep an obsolete selector despite a correctly merged UI commit.
  const controllerBlob=crypto.createHash('sha1').update('blob '+Buffer.byteLength(controller)+'\0'+controller).digest('hex').slice(0,12);
  ok(loader.includes('data/vocab-controller-20260917.js?v='+controllerBlob),
    'vocabulary controller URL version must match the controller Git blob');
  ok(!controller.includes("['top1000','Top1000'"),'retired Top1000 option must not reappear');
  ok(!controller.includes("['pending-primary','主词库·待学习',libraryCount('pending-primary')]")&&
    !controller.includes("['pending-secondary','第二词库·待学习',libraryCount('pending-secondary')]")&&
    !controller.includes("['master','主学习词库'")&&
    !controller.includes("['personal','个人词库（统一）'")&&
    controller.includes("const NORMAL_KEYS=['daily','unknown']"),
    'retired pending/master/personal options must be absent from the vocabulary selector');
  ok(controller.includes("if(s==='personal'||s==='master'||s==='pending-primary'||s==='pending-secondary')return 'daily'"),
    'older pending/master/personal selections must migrate to the unified daily library');
  ok(controller.includes("if(key==='unknown'&&$('mode'))$('mode').value='flash'")&&
    controller.includes("activeKey==='unknown'?labelFor()")&&
    controller.includes('点击「翻卡」看中文'),
    'unfamiliar vocabulary must open in flashcard mode with explicit learning guidance');
  ok(controller.includes("if(key==='unknown')return uniqueByWord(unknownWords())")&&
    unified.includes('vocabUnifiedFlip')&&unified.includes('vocabUnifiedMark')&&
    unified.includes("onclick=\"vocabUnifiedFlip()\""),
    'unfamiliar entries must retain the shared flip/speech/memory-card learning flow');
  ok(controller.includes('data/pending-vocab.json')&&controller.includes('async function ensurePendingData')&&controller.includes('function pendingRows'),'pending libraries must read the complete generated snapshot');
  ok(controller.includes("manual_preknown")&&controller.includes("pendingUndo=")&&controller.includes('weak-pool-changed'),'pending manually known state must sync and support undo/live counts');
  ok(controller.includes('const EXPECTED_MASTER_COUNT=977'),'controller must pin master count to 977');
  ok(controller.includes('const EXPECTED_BIPA_COUNTS={A1:515,A2:290,B1:204,B2:274}'),'controller must pin all BIPA counts');
  ok(controller.includes('const memCache=new Map()'),'controller must cache parsed memory maps');
  ok(controller.includes('const sourceCache=new Map()'),'controller must cache static vocabulary sources');
  ok(controller.includes('function statusFromMemory'),'status filtering must reuse one parsed memory map');
  ok(controller.includes('function computeStats(src=sourceFor(),mem=memoryFor(),excludedKeys='),'stats must reuse cached memory');
  ok(controller.includes('function currentFilterPredicate(x,mem=memoryFor(),excludedKeys='),'FILTER predicate must accept cached memory');
  ok(controller.includes('src.filter(x=>currentFilterPredicate(x,mem,excludedKeys))'),'rebuild must not parse localStorage once per word');
  ok(controller.includes('function bipaReady(level)'),'controller must support per-level BIPA readiness');
  ok(controller.includes('async function ensureBipaData(level)'),'controller must load one BIPA level on demand');
  ok(controller.includes("await window.BipaDataLoader.load(lv)"),'controller must request only the selected BIPA level');
  ok(controller.includes('const mySeq=++switchSeq,lv=bipaLevelForKey(key)'),'library switch must resolve the selected BIPA level');
  ok(controller.includes('if(lv&&!bipaReady(lv))'),'BIPA switch must test readiness for that level only');
  ok(controller.includes('await ensureBipaData(lv)'),'BIPA switch must await only that selected level');
  ok(controller.includes('function prepareHiddenLibrary'),'hidden vocabulary page must defer heavy library rendering until opened');
  ok(controller.includes("return lv?'indo_bipa_mem_'+lv:'indo_mem'"),'BIPA must keep independent per-level memory');
  ok(controller.includes("if(activeView==='known'){if(st!=='know')return false}"),'known view must filter current-library status');
  ok(controller.includes("else if(activeView==='review'){if(st!=='fuzzy'&&st!=='dont')return false}"),'review view must filter fuzzy/dont');
  ok(controller.includes('FILTER=out'),'controller must own FILTER writes');
  ok(controller.includes('DB=src.slice()'),'controller must own DB writes');
  ok(controller.includes('window.VocabController={'),'single VocabController API must be installed');
  ok(controller.includes('const excludedKeys=new Set(')&&controller.includes('renderBatch();'),'exclusion is cached per rebuild and batch UI stays in existing controller');
  // The "mastered" batch filter includes older local know records; never mislabel them
  // as authoritative mastered or leak the raw storage token into the UI.
  const labelStart=controller.indexOf('  function batchStatusLabel(');
  const labelEnd=controller.indexOf('  function renderBatch(){',labelStart);
  ok(labelStart>0&&labelEnd>labelStart,'batch status label helper exists');
  if(labelStart>0&&labelEnd>labelStart){
    const label=vm.runInNewContext(controller.slice(labelStart,labelEnd)+';batchStatusLabel',{});
    ok(label({status:'mastered',reasons:[]},'know')==='已掌握','authoritative mastered label is retained');
    ok(label({status:'active',reasons:['memory_fuzzy']},'know')==='本地标记会了','legacy local know is not falsely labeled mastered');
    ok(label({status:'mastered',reasons:['training_excluded']},'know')==='已排除','excluded words are not labeled mastered');
    ok(label(null,'fuzzy')==='模糊'&&label(null,'dont')==='不会','legacy memory tokens are translated to Chinese');
  }
  ok(controller.includes("本页 '+page.length+' 个（第 '")&&controller.includes("BATCH_PAGE_SIZE=60"),'batch counter states the actual page item count and the page size');
  ok(!controller.includes('runGzipPayload'),'controller must never execute decompressed BIPA JSON as JS');
  ok(!controller.includes('bipaV7Card'),'controller must not render legacy BIPA cards');

  ok(weaknessPool.includes('removeReasons:removeReasons'),'WeaknessPool must support scoped reason removal');
  ok(weaknessPool.includes('importRecord:importRecord'),'WeaknessPool must support remote record import');
  ok(weaknessSync.includes("typeof p.importRecord==='function'"),'cloud pull must preserve weakness state');

  ok(unified.includes('vocabUnifiedCard'),'unified renderer must output vocabUnifiedCard');
  ok(/window\.renderVocab\s*=\s*render/.test(unified),'unified renderer must own window.renderVocab');
  ok(unified.includes("window.vocabUnifiedPrev=function(){window.VocabController?.move?.(-1)}"),'previous action must use VocabController');
  ok(unified.includes("window.vocabUnifiedNext=function(){window.VocabController?.move?.(1)}"),'next action must use VocabController');
  ok(unified.includes("window.vocabUnifiedMark=function(v){window.VocabController?.mark?.(v)}"),'mark action must use VocabController');

  ok(guard.includes('const unifiedRender=window.renderVocab'),'UI guard must capture unified renderer');
  ok(guard.includes('new MutationObserver(restore)'),'UI guard must detect DOM rewrites');
  ok(flip.includes('BIPA：中文 → 英文 → 词根'),'BIPA detail order must stay Chinese, English, then root');


  // Regression: selecting a library must not recreate all native <option> nodes.
  const masterCore=read('data/master-top1000-weak-merge.js');
  ok(!controller.includes('select.innerHTML=opts.map'),'library selector must preserve existing option nodes');
  ok(controller.includes("if(option.textContent!==label)option.textContent=label"),'library selector labels must update only when changed');
  ok(controller.includes("if(activeKey==='master'&&$('librarySelect')?.value==='master'"),'master-core refresh must not cancel a pending BIPA switch');
  ok(controller.includes("if(activeKey==='unknown'&&$('librarySelect')?.value==='unknown'"),'unknown refresh must not cancel a pending BIPA switch');
  ok(controller.includes("if(mySeq!==switchSeq)return []"),'outdated asynchronous library loads must be ignored');
  ok(!masterCore.includes("'vocab-library-ready'"),'master-core lock must not listen to ordinary library changes');
  ok(masterCore.includes('if(changed){'),'master-core event must require a real data change');
  new vm.Script(masterCore,{filename:'data/master-top1000-weak-merge.js'});
  {
    const handlers={},tasks=[],values=new Map(),option={value:'master',textContent:'主学习词库（977）'};
    const fakeCore=Array.from({length:977},(_,i)=>({word:'core_'+i,categories:[]}));
    const emit=ev=>(handlers[ev.type]||[]).slice().forEach(fn=>fn(ev));
    const fakeWindow={MASTER_VOCAB_OBJECTS:fakeCore,addEventListener:(t,fn)=>{(handlers[t]||(handlers[t]=[])).push(fn)},dispatchEvent:emit};
    const fakeDocument={readyState:'complete',getElementById:id=>id==='librarySelect'?{querySelector:q=>q==='option[value="master"]'?option:null}:null};
    const store={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
    const CE=function(type,init){this.type=type;this.detail=init?.detail};
    vm.runInNewContext(masterCore,{window:fakeWindow,document:fakeDocument,localStorage:store,CustomEvent:CE,setTimeout:fn=>{tasks.push(fn);return tasks.length}});
    const drain=()=>{let steps=0;while(tasks.length&&steps++<25)tasks.shift()();ok(steps<25,'master-core scheduling must terminate')};
    let changedEvents=0;fakeWindow.addEventListener('master-core-locked',()=>changedEvents++);
    drain();
    for(let i=0;i<20;i++)emit(new CE('vocab-library-ready',{detail:{key:i%2?'master':'bipa-a1'}}));
    drain();
    ok(changedEvents===0&&option.textContent==='主学习词库（977）','ordinary library switches must not refire master-core events');
    fakeWindow.MASTER_VOCAB_OBJECTS=[...fakeCore,{word:'legacy_added',categories:['Top1000不会补充']}];
    emit(new CE('master-vocab-ready'));drain();
    ok(changedEvents===1&&fakeWindow.MASTER_VOCAB_OBJECTS.length===977,'a real legacy master change must refresh exactly once');
    emit(new CE('master-vocab-ready'));drain();
    ok(changedEvents===1,'a stable master must not dispatch duplicate master-core-locked events');
  }

  // Retirement now means absent, with no loader path that could restore competing ownership.
  for(const name of ['library-switcher.js','vocab-bipa-state-20260917.js']){
    ok(!exists('data/'+name),'retired controller/state module must remain removed: '+name);
    ok(!externalScripts.some(src=>src.split('?')[0]==='data/'+name),'retired controller/state module must not load from index: '+name);
    ok(!loader.includes(name),'retired controller/state module must not load dynamically: '+name);
  }
  ok(reviewStub.includes('__VOCAB_REVIEW_UI_RETIRED_20260917__'),'old review UI must remain retired');
  ok(!externalScripts.some(src=>src.includes('vocab-review-ui.js'))&&index.includes('#statsBar{grid-template-columns:repeat(3,minmax(0,1fr))}'),'retired review stub is not requested; three-column stats is static');

  const retired=['vocab-bipa-badge-audio-fix-20260913.js','vocab-bipa-final-20260913.js','vocab-bipa-flip-layout-fix-20260913.js','vocab-bipa-progress-fix-20260913.js','vocab-bipa-stable-20260913.js','vocab-bipa-switch-polish-20260913.js','vocab-final-fix-20260913.js','vocab-final-hotfix-20260913.js','vocab-ui-cleanup-20260913.js','vocab-scoped-stats.js'];
  retired.forEach(name=>{ok(!loader.includes(name),'retired script must not be loaded: '+name);ok(!index.includes('data/'+name),'retired script must not be in index: '+name);ok(!exists('data/'+name),'retired script must not remain active: '+name);ok(exists('archive/vocab-legacy/'+name),'retired script must be archived: '+name)});

  const workflows=fs.readdirSync(path.join(ROOT,'.github/workflows')).filter(x=>/\.ya?ml$/i.test(x)).sort();
  const expected=['build-learning-runtime.yml','sync-daily-vocab.yml'].sort();
  ok(JSON.stringify(workflows)===JSON.stringify(expected),'temporary one-shot workflows must not remain');
}catch(e){failures.push('vocab UI guard crashed: '+(e&&e.stack?e.stack:e))}

if(failures.length){console.error('Vocabulary UI regression guard failed:');failures.forEach(x=>console.error('  FAIL  '+x));process.exit(1)}
console.log('Vocabulary UI regression guard passed');
