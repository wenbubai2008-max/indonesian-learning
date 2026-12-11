(function(){
  'use strict';
  let PROFILE=null,profileRequest=null,detailLoadPromise=null,activeTab='week',historyState='idle',selectedWord='',wordQuery='',wordFilter='weak';
  // 2026-10-16: seven tabs merged into three (今天 / 本周 / 查词). Old tab names still open the tab that now holds them.
  const TAB_ALIAS={today:'today',overview:'week',trend:'week',weekly:'week',advice:'week',week:'week',ability:'ability',words:'ability',weak:'ability'};
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[m]));
  const signalLabel={automation_fail:'自动训练失败',quick_wrong:'快速练习答错',lesson_wrong:'课程中答错或卡住',dont:'明确不会',fuzzy:'标记模糊',unknown:'陌生词',manual_unknown:'陌生词'};
  function evidenceData(){
    return window.VocabProfileEvidence?window.VocabProfileEvidence.summarize():{attempts:0,observed:0,active:0,passive:0,forgotten:0,relearned:0};
  }
  const localCoach=()=>window.VocabStudyCoach||null;
  const modeNames={auto:'看中文说',quick:'看中文选词',listen:'听音认意思'};
  const normWord=s=>String(s||'').trim().toLowerCase();
  function jakartaTime(ms){
    if(!ms||!Number.isFinite(Number(ms)))return '尚未安排';
    if(Number(ms)<1e12)return '现在可练'; // never practised: the scheduler's due time is only a placeholder near 1970
    return new Date(ms).toLocaleString('zh-CN',{timeZone:'Asia/Jakarta',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  }
  function openCoachTask(word,mode){
    const api=localCoach(),item=api&&(mode?api.status(mode,word):api.detail(word));
    if(!item||!item.ready)return;
    if(item.mode==='listen'&&typeof window.openListeningWordTarget==='function')window.openListeningWordTarget(item.word);
    else if(item.mode==='quick'&&typeof window.openQuickPracticeWordV2==='function')window.openQuickPracticeWordV2(item.word);
    else if(typeof window.openAutomationTrainingWord==='function')window.openAutomationTrainingWord(item.word);
  }
  function bindCoachActions(root){
    root.querySelectorAll('[data-coach-start]').forEach(b=>b.onclick=()=>openCoachTask(b.dataset.coachStart,b.dataset.coachMode));
    root.querySelectorAll('[data-coach-known]').forEach(b=>b.onclick=()=>{
      const api=localCoach();if(api&&api.requestVerification(b.dataset.coachKnown)){renderDetail();}
    });
  }
  function todayHTML(){
    const api=localCoach();
    const cov=api&&api.newWordCoverage?api.newWordCoverage():null;
    const covLine=cov&&cov.total?'<p class="vpCoverageNote" data-new-word-coverage>最近 7 天新学 '+cov.total+' 个词，已做过“看中文说” '+cov.auto+' 个、快速练习 '+cov.quick+' 个（本机记录）。新词会按上限优先进入训练：快速练习每轮最多 4 个、自动训练最多 3 个。</p>':'';
    const due='<div class="vpTodayGrid">'+[['listen','听词训练','听声音判断词义'],['quick','快速练习','看中文选印尼语'],['auto','自动训练','看中文回忆印尼语']].map(([mode,label,desc])=>{const s=api?api.statistics(mode):null;return '<div class="vpTodayCard"><h4>'+esc(label)+'</h4><p>'+esc(desc)+'</p><div class="vpTodayNums"><div><b>'+esc(s?s.due:'—')+'</b><small>该复习</small></div><div><b>'+esc(s?s.today:'—')+'</b><small>今日已练</small></div></div><button type="button" class="vpActionPrimary" data-vp-train="'+mode+'">开始训练 →</button></div>'}).join('')+'</div>';
    return '<div class="vpSection"><h3>三项练习各有多少词该复习</h3>'+due+'<p class="vpCoverageNote">本机练习记录 · 三项各自安排复习时间，互不影响。不另外生成统一加练计划。</p>'+covLine+'</div>';
  }
  function wordCandidates(){
    const api=localCoach();return new Map((api?api.words():[]).map(x=>[normWord(x.word),x]));
  }
  // Default list by filter: 弱词 (snapshot focus words + words forgotten on >= 2 days), 到期 (due in any skill), 最近练过.
  function filterWords(filter){
    const api=localCoach(),out=[],seen=new Set(),add=(w,tag)=>{const k=normWord(w);if(!k||seen.has(k))return;seen.add(k);out.push({k,tag})};
    if(filter==='weak'){
      let wk=null;try{wk=window.WeeklyMemoryReport&&window.WeeklyMemoryReport.compute()}catch(e){}
      (wk&&wk.forgotten||[]).forEach(x=>add(x.word,x.days+' 天出错'));
      ((PROFILE&&PROFILE.focus_words)||[]).forEach(w=>add(w.word,((w.signals||[]).map(s=>signalLabel[s]||s)[0])||'重点弱词'));
    }else if(filter==='due'){
      if(api)['auto','quick','listen'].forEach(m=>api.candidates(m).filter(x=>x.ready).slice(0,15).forEach(x=>add(x.word,modeNames[m]+'到期')));
    }else if(window.VocabProfileEvidence){
      const names={auto:'自动训练',quick:'快速练习',listen:'听词训练'};
      window.VocabProfileEvidence.records().slice(-80).reverse().forEach(x=>add(x.word,names[x.source]||''));
    }
    return out.slice(0,30);
  }
  function wordSearchHTML(q){
    const items=wordCandidates(),needle=normWord(q);
    const rows=needle?[...items.values()].filter(x=>normWord(x.word).includes(needle)||String(x.cn).includes(q)).slice(0,30).map(x=>({x,tag:''}))
      :filterWords(wordFilter).map(r=>({x:items.get(r.k),tag:r.tag})).filter(r=>r.x);
    const empty=needle?'没有匹配的正式已学词。可输入印尼语或中文搜索。':wordFilter==='weak'?'目前没有重点弱词。':wordFilter==='due'?'现在没有到期的词。':'本机还没有训练记录。';
    return rows.length?rows.map(({x,tag})=>'<button type="button" data-coach-select="'+esc(x.word)+'"'+(normWord(x.word)===normWord(selectedWord)?' class="active"':'')+'><b>'+esc(x.word)+'</b><small>'+esc(x.cn)+(tag?' · '+esc(tag):'')+'</small></button>').join(''):'<div class="vpEmpty">'+empty+'</div>';
  }
  function wordProfileHTML(word){
    const api=localCoach(),detail=api&&api.detail(word);
    if(!detail)return '<div class="vpEmpty">选择一个正式学过的词，查看下一步训练和实际记录。</div>';
    const ev=detail.events.slice(-12).reverse(),ability=detail.ability||{};
    const status=ability.forgotten?'曾通过验证，后来又遗忘':ability.active?'本机主动验证通过':ability.passive?'本机稳定识别':detail.requested?'已预约跨日确认':'继续积累证据';
    const skillModes=[['quick','看中文选词'],['listen','听音认意思'],['auto','看中文说']];
    const skillInfo='<div class="vpMiniStats vpSkillStats">'+skillModes.map(([m,label])=>{
      const x=api&&api.status(m,word);if(!x)return '';
      const state=x.last_today?'今日已作答':x.stable?'专项稳定／低频抽查':x.ready?'现在到期':x.kind==='new'?'等待首次验证':'尚未到期';
      return '<div><b style="font-size:15px">'+esc(label)+'</b><span>'+esc(state)+'</span><small style="display:block;color:#667085;margin-top:4px">'+esc(x.due_at&&Number.isFinite(x.due_at)?jakartaTime(x.due_at):'按当前状态安排')+'</small></div>';
    }).join('')+'</div>';
    const names={auto:'自动训练',quick:'快速练习',listen:'听词训练'};
    const resultNames={direct:'快速提取',slow:'提取较慢',right:'正确',self_checked:'本人核对表达',stable:'延迟通过',hinted:'使用提示',fail:'未能提取',wrong:'答错',fast_first:'首次听懂'};
    const fw=((PROFILE&&PROFILE.focus_words)||[]).find(w=>normWord(w.word)===normWord(detail.word));
    const weakLine=fw?weakDetailHTML(fw):'';
    return '<div class="vpSection"><h3>'+esc(detail.word)+' · '+esc(detail.cn)+'</h3><span class="vpSignal">复习进度：'+esc(status)+'</span>'+(window.WordDiagnosisUI?window.WordDiagnosisUI.word(detail.word):'')+weakLine+'<div class="vpCoverageNote">下一次建议：'+esc(Number.isFinite(detail.due_at)?jakartaTime(detail.due_at):'常规训练暂停或尚未安排')+'（雅加达） · '+esc(detail.note)+'</div><div class="vpCoachButtons"><button type="button" data-coach-start="'+esc(detail.word)+'" data-coach-mode="'+esc(detail.mode)+'" '+(!detail.ready?'disabled':'')+'>到期后练这个 · '+esc(modeNames[detail.mode])+'</button><button type="button" class="secondary" data-coach-known="'+esc(detail.word)+'">我会了 · 明天验证</button></div>'+skillInfo+'<h3 style="margin-top:15px">真实学习轨迹</h3>'+(ev.length?'<div class="vpWordTrail">'+ev.map(e=>'<div><b>'+esc(e.at.slice(0,16).replace('T',' '))+' UTC</b> · '+esc(names[e.source]||e.source)+' · '+esc(resultNames[e.result]||e.result)+'</div>').join('')+'</div>':'<div class="vpEmpty">还没有本机答题事件。正式学过不等于已经掌握，也不补造旧记录。</div>')+'</div>';
  }
  function wordsHTML(){
    const chips=[['weak','弱词'],['due','到期'],['recent','最近练过']].map(f=>'<button type="button" class="vpFilter'+(wordFilter===f[0]?' active':'')+'" data-vp-filter="'+f[0]+'">'+f[1]+'</button>').join('');
    return '<div class="vpSection"><h3>逐词能力档案</h3><p class="vpCoverageNote">输入印尼语或中文，或按下面的分类看词；点开可看识别、听音、“看中文说”三项各练到哪一步、下次什么时候练。</p><input class="vpWordSearch" id="vpWordSearch" type="search" placeholder="搜索已学印尼语 / 中文" value="'+esc(wordQuery)+'"><div class="vpFilters">'+chips+'</div><div class="vpWordRows" id="vpSearchResults">'+wordSearchHTML(wordQuery)+'</div></div><div id="vpSelectedWord">'+wordProfileHTML(selectedWord)+'</div>';
  }
  function wireWordSearch(body){
    body.querySelectorAll('[data-coach-select]').forEach(b=>b.onclick=()=>{
      selectedWord=b.dataset.coachSelect;
      const el=body.querySelector('#vpSelectedWord');if(!el)return;
      el.hidden=false;el.innerHTML='<div class="vpWordClose"><button type="button" data-vp-close-word>关闭词汇详情 ×</button></div>'+wordProfileHTML(selectedWord);
      bindCoachActions(el);bindWordActions(el);
      el.querySelector('[data-vp-close-word]').onclick=()=>{selectedWord='';el.hidden=true;el.innerHTML='';b.focus()};
      if(el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'});
    });
  }
  function bindWordActions(root){
    root.querySelectorAll('[data-vp-action]').forEach(btn=>btn.onclick=()=>{const word=btn.dataset.vpWord;if(btn.dataset.vpAction==='automation'&&typeof window.openAutomationTrainingWord==='function')window.openAutomationTrainingWord(word);else if(btn.dataset.vpAction==='quick'&&typeof window.openQuickPracticeWordV2==='function')window.openQuickPracticeWordV2(word)});
  }
  function ensureStyle(){
    if(document.getElementById('vocabProfileStyle'))return;
    const s=document.createElement('style');s.id='vocabProfileStyle';
    s.textContent=`
      .vocabProfile{background:#fff;border:1px solid var(--line,#e5e9f1);border-radius:20px;padding:18px;margin:0 0 14px}
      .vpHead{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.vpHead h3{margin:0 0 4px;font-size:20px}
      .vpGrid{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin:14px 0}.vpMetric{background:#f7f9fc;border-radius:13px;padding:11px}.vpMetric b{display:block;font-size:22px}.vpMetric span{font-size:12px;color:var(--muted,#6b7280)}
      .vpCoverageSummary{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:2px 0 12px;padding:10px 12px;border-radius:12px;background:#fafbfe;color:#475467;font-size:12px}.vpCoverageSummary b{color:#172033}.vpCoverageSummary span:last-child{white-space:nowrap}
      .vpCoverageBox{margin-top:12px;border:1px solid #e6eaf1;border-radius:15px;padding:14px;background:#fbfcff}.vpCoverageHead{display:flex;justify-content:space-between;gap:12px;align-items:baseline}.vpCoverageHead b{font-size:18px}.vpCoverageHead span{font-size:12px;color:#667085}.vpCoverageTrack{height:8px;background:#e9edf4;border-radius:999px;overflow:hidden;margin:10px 0 8px}.vpCoverageTrack i{display:block;height:100%;background:#3157d5;border-radius:999px}.vpCoverageMeta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;color:#667085}.vpCoverageNote{font-size:12px;color:#667085;line-height:1.55;margin-top:8px}
      .vpProgress{height:9px;background:#edf0f5;border-radius:999px;overflow:hidden}.vpProgress i{display:block;height:100%;background:#3157d5;border-radius:999px}
      .vpFoot{display:flex;justify-content:space-between;gap:12px;margin-top:8px;font-size:12px;color:var(--muted,#6b7280)}
      .vpFocus{margin-top:12px;font-size:13px;line-height:1.8}.vpFocus b{color:#172033}.vpChip{display:inline-block;background:#eef3ff;color:#3157d5;border-radius:999px;padding:3px 8px;margin:2px 4px 2px 0}
      .vpOpen{width:100%;margin-top:12px;border:1px solid #dbe5ff;background:#f8faff;color:#3157d5;border-radius:11px;padding:9px 12px;font-weight:800;cursor:pointer;text-align:center}.vpOpen:hover{background:#eef3ff}
      .vpDetailCard{max-width:920px;margin:0 auto}.vpDetailHero{display:flex;justify-content:space-between;gap:18px;align-items:flex-start}.vpDetailHero h2{margin:0 0 5px}.vpDetailHero p{margin:0;color:#667085;line-height:1.55}
      .vpTabs{display:flex;gap:7px;flex-wrap:wrap;margin:18px 0 14px}.vpTab{border:1px solid #e1e6ef;background:#fff;border-radius:999px;padding:8px 12px;font-weight:750;color:#566275;cursor:pointer}.vpTab.active{background:#3157d5;color:#fff;border-color:#3157d5}
      .vpPanel{display:none}.vpPanel.active{display:block}.vpSection{border:1px solid #e6eaf1;border-radius:16px;background:#fff;padding:16px;margin-top:12px}.vpSection h3{margin:0 0 10px;font-size:18px}
      .vpAbility{display:grid;grid-template-columns:1fr 1fr;gap:10px}.vpAbilityCard{border-radius:15px;padding:15px;background:#f7f9fc}.vpAbilityCard b{display:block;font-size:25px;margin:5px 0 3px}.vpAbilityCard small{color:#667085;line-height:1.45}
      .vpMiniStats{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:10px}.vpMiniStats>div{background:#f8fafc;border-radius:12px;padding:11px}.vpMiniStats b{display:block;font-size:20px}.vpMiniStats span{font-size:12px;color:#667085}
      .vpEmpty{background:#f8faff;border:1px dashed #cfd9ef;border-radius:14px;padding:18px;color:#667085;line-height:1.65}
      .vpChart{display:block;width:100%;max-width:560px;height:auto}.vpTrendNote{font-size:12px;color:#667085;line-height:1.6;margin:8px 0}.vpTrendNote b{color:#344054}
      .vpTrendRow{display:flex;align-items:center;gap:10px;margin:9px 0}.vpTrendDate{width:76px;font-size:12px;color:#667085}.vpTrendBar{height:9px;background:#e9edf4;border-radius:999px;flex:1;overflow:hidden}.vpTrendBar i{display:block;height:100%;background:#3157d5}.vpTrendValue{width:70px;text-align:right;font-size:12px;color:#475467}
      .vpWeakList{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.vpWeakItem{border:1px solid #e3e8f0;background:#fff;border-radius:13px;padding:12px;text-align:left;cursor:pointer;color:#172033}.vpWeakItem:hover,.vpWeakItem.active{border-color:#9fb4ef;background:#f8faff}.vpWeakItem b{font-size:17px}.vpWeakItem span{display:block;color:#667085;font-size:12px;margin-top:4px}.vpWeakDetail{margin-top:11px;background:#fafbfe;border-radius:14px;padding:14px}.vpSignals{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}.vpSignal{font-size:11px;background:#eef3ff;color:#3157d5;border-radius:999px;padding:5px 8px}
      .vpAdviceGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.vpAdvice{border-radius:15px;padding:15px;border:1px solid #e5e9f1;background:#fbfcff}.vpAdvice b{display:block;margin-bottom:6px}.vpAdvice p{margin:0;color:#5f6c7d;line-height:1.55;font-size:13px}
      .vpCoachHome{margin:0 0 14px;padding:18px;border-radius:18px;border:1px solid #dce6fa;background:#f9fbff}.vpCoachTop{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.vpCoachTop h3{margin:0 0 3px;font-size:19px}.vpCoachTop p{margin:0;color:#65748b;font-size:12px;line-height:1.5}.vpCoachList{display:grid;gap:8px;margin-top:12px}.vpCoachRow{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid #e1e9f6;background:#fff;padding:10px 12px;border-radius:12px}.vpCoachRow b{display:block}.vpCoachRow small{display:block;color:#667085;line-height:1.5}.vpCoachRow button,.vpCoachTop button{flex-shrink:0;border:0;border-radius:9px;background:#3157d5;color:white;padding:8px 11px;cursor:pointer;font-weight:750}.vpCoachRow button:disabled{background:#d8dce4;color:#687184;cursor:default}.vpCoachIntro{font-size:12px;color:#667085;margin-top:8px;line-height:1.55}.vpCoachEmpty{background:#eef7f0;padding:12px;border-radius:12px;margin-top:10px;color:#276646;font-size:13px}.vpWordSearch{width:100%;padding:12px;border:1px solid #dce3ef;border-radius:10px;margin:8px 0 12px;font:inherit}.vpWordRows{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.vpWordRows button{border:1px solid #e4e9f3;background:#fff;border-radius:10px;padding:9px;text-align:left;cursor:pointer}.vpWordRows button small{display:block;color:#667085}.vpWordRows button.active{border-color:#9fb4ef;background:#f8faff}.vpFilters{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}.vpFilter{border:1px solid #dfe5ef;background:#fff;border-radius:999px;padding:5px 12px;font-size:13px;color:#566275;cursor:pointer}.vpFilter.active{background:#eef3ff;border-color:#9fb4ef;color:#3157d5;font-weight:700}.vpConclusion{border-radius:14px;background:#f4f7ff;border:1px solid #dbe5ff;padding:13px 15px;margin-top:12px;line-height:1.65;color:#243150;font-size:14px}.vpWordTrail{display:grid;gap:8px;margin-top:10px}.vpWordTrail div{padding:9px 11px;background:#f7f9fc;border-radius:10px;font-size:12px;color:#526071}.vpWordTrail b{color:#1d2e4f}.vpCoachButtons{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.vpCoachButtons button{padding:9px 13px;border:0;border-radius:9px;background:#3157d5;color:#fff;font-weight:700;cursor:pointer}.vpCoachButtons button.secondary{background:#edf3ff;color:#3157d5}.vpCoachButtons button:disabled{background:#dce1e9;color:#687184;cursor:default}
      /* Compact dashboard only; the full task list and evidence stay in the detail page. */
      #home .vpHomeProgress{height:6px;background:#e8eef9;border-radius:20px;overflow:hidden;margin:12px 0 9px}#home .vpHomeProgress span{display:block;height:100%;background:#3157d5;border-radius:20px}
      #home .vpHomeNext{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0}#home .vpHomeNext small{font-size:12px;color:#667085;flex-basis:100%}#home .vpHomeNext b{font-size:19px;color:#172033;overflow-wrap:anywhere}#home .vpHomeNext span{font-size:12px;color:#667085}
      #home .vpHomeDone{font-size:13px;color:#54705b;line-height:1.5;margin-top:8px}#home .vpHomeMore{border:0;background:transparent;color:#3157d5;padding:5px 0;font-size:12px;font-weight:750;cursor:pointer;margin-top:7px}
      #home .homeLearningGrid .vpCoachTop{align-items:flex-start;gap:8px}#home .homeLearningGrid .vpCoachTop h3{font-size:19px;margin:0 0 3px}#home .homeLearningGrid .vpCoachTop button{font-size:13px;padding:10px 12px;white-space:nowrap}#home .homeLearningGrid .vpCoachTop button:disabled{background:#d8dce4;color:#687184;cursor:default}
      #home .vpWeekDelta:empty{display:none}#home .vpWeekDelta{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:12px;color:#667085;margin:0 0 10px}#home .vpWeekDelta b{font-weight:700;color:#344054}#home .vpWeekDelta b.vpWarn{color:#c2410c}
      #home .vpHomeNumbers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 12px;margin:10px 0}#home .vpHomeNumbers>div{display:flex;align-items:baseline;justify-content:space-between;gap:5px;padding:3px 0;border-bottom:1px solid #edf0f6}#home .vpHomeNumbers span{font-size:12px;color:#667085;white-space:nowrap}#home .vpHomeNumbers b{font-size:16px;color:#172033}#home .vpHomeNumbers .vpHomeNumbersLast{grid-column:1/-1}#home .homeLearningGrid .vocabProfile .vpOpen{padding:8px 10px;font-size:12px;margin-top:6px}
      @media(max-width:760px){#home .homeLearningGrid .vpCoachTop button{white-space:normal}#home .homeLearningGrid .vpCoachTop{flex-direction:row}#home .vpHomeNumbers{grid-template-columns:repeat(2,minmax(0,1fr))}}
      .vpActionRow{display:flex;gap:8px;flex-wrap:wrap;margin-top:13px}.vpActionRow button{border:0;border-radius:10px;padding:9px 12px;font-weight:800;cursor:pointer}.vpActionPrimary{background:#3157d5;color:#fff}.vpActionSoft{background:#eef1f6;color:#344054}
      
      .vpReviewOverview{padding:19px}.vpReviewTitle{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.vpReviewTitle h3{margin-bottom:3px}.vpReviewTitle p{font-size:13px;line-height:1.55;color:#667085;margin:0}.vpReviewStage{flex-shrink:0;background:#edf4ff;color:#3157d5;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:700}
      .vpReviewGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:18px 0}.vpReviewMetric{min-width:0;background:#f7f9fc;border:1px solid #f0f3f8;border-radius:13px;padding:14px 12px;display:flex;flex-direction:column;gap:4px}.vpReviewMetric strong{font-size:26px;line-height:1.2;color:#172033;font-variant-numeric:tabular-nums}.vpReviewMetric b{font-size:13px;color:#344054}.vpReviewMetric small{font-size:11px;line-height:1.5;color:#667085}
      .vpReviewProgress{border-top:1px solid #edf0f5;padding-top:14px}.vpReviewProgressHead{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px}.vpReviewProgressHead strong{font-size:17px;color:#2258b6}.vpReviewTrack{height:9px;background:#e6ebf3;border-radius:99px;overflow:hidden;margin:9px 0}.vpReviewTrack i{display:block;height:100%;background:#4069d6;border-radius:99px}.vpReviewProgress p{color:#667085;font-size:12px;line-height:1.6;margin:4px 0 0}
      .vpReviewSmall{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:15px}.vpReviewSmall>div{padding:10px 12px;border-radius:11px;background:#fbfcff;border:1px solid #edf0f6;display:flex;align-items:baseline;gap:8px}.vpReviewSmall strong{font-size:18px;color:#253a64;font-variant-numeric:tabular-nums}.vpReviewSmall span{font-size:12px;color:#667085}.vpSectionHeading{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.vpSectionHeading h3{margin:0}.vpCountLabel{color:#667085;font-size:12px}.vpReviewWeak .vpCoverageNote{margin:2px 0 12px}
      .vpFold{border:1px solid #e6eaf1;border-radius:16px;background:#fff;margin-top:12px;overflow:hidden}.vpFold>summary{display:flex;justify-content:space-between;align-items:center;gap:12px;cursor:pointer;list-style:none;padding:15px 18px;font-size:15px;font-weight:750;color:#243150}.vpFold>summary::-webkit-details-marker{display:none}.vpFold>summary:after{content:'⌄';color:#7a88a1;margin-left:auto;order:1}.vpFold[open]>summary:after{transform:rotate(180deg)}.vpFold>summary span{font-weight:400;font-size:12px;color:#667085;text-align:right}.vpFold[open]>summary{border-bottom:1px solid #edf0f5}.vpFold>.vpSection{border:0;margin:0;border-radius:0}.vpFoldBody{padding:14px 18px}.vpFoldBody h4{font-size:14px;margin:0 0 5px}.vpFoldBody h4:not(:first-child){margin-top:18px}.vpFoldBody p{font-size:13px;color:#667085;line-height:1.65;margin:0}.vpPracticeStrip{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:3px;align-items:end;height:56px;margin:12px 0 4px}.vpPracticeStrip>div{border-radius:3px}.vpStripAxis{display:flex;justify-content:space-between;font-size:12px;color:#667085}.vpSourceNote{font-size:12px;line-height:1.6;color:#667085;margin:12px 2px 2px}
      @media(max-width:650px){.vpReviewOverview{padding:14px}.vpReviewTitle{align-items:center}.vpReviewTitle p{font-size:12px}.vpReviewMetric{padding:12px 10px}.vpReviewMetric strong{font-size:23px}.vpFold>summary{padding:14px}}
      @media(max-width:800px){.vpReviewGrid{grid-template-columns:repeat(2,minmax(0,1fr))}.vpReviewSmall{grid-template-columns:1fr;gap:7px}.vpReviewSmall>div{justify-content:space-between}}
      .vpDetailCard #vpDetailBody .vpSection{padding:16px 0;border:0;border-top:1px solid #e6eaf1;border-radius:0;margin-top:12px}
      .vpDetailCard #vpDetailBody .vpTabs{margin:16px 0 8px}
      .vpDashboardGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0}
      .vpDashboardGrid>div{min-width:0;padding:12px 10px;background:#f6f8fb;border-radius:10px}
      .vpDashboardGrid strong{display:block;font-size:25px;font-variant-numeric:tabular-nums;line-height:1.3}.vpDashboardGrid b{display:block;font-size:13px;margin-top:3px}.vpDashboardGrid small{display:block;font-size:11px;color:#667085;line-height:1.5;margin-top:3px}
      .vpMasterTrack{display:flex;height:11px;overflow:hidden;background:#e6ebf3;border-radius:20px;margin:9px 0}.vpMasterTrack i{display:block;height:100%}
      .vpRecentDelta{display:flex;gap:8px 20px;flex-wrap:wrap;color:#667085;font-size:13px;margin:10px 0}.vpRecentDelta b{color:#172033}
      .vpTodayGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.vpTodayCard{background:#f7f9fc;border:1px solid #e6eaf1;border-radius:12px;padding:14px}.vpTodayCard h4{margin:0}.vpTodayCard p{font-size:12px;color:#667085;margin:5px 0 12px}.vpTodayNums{display:flex;gap:20px;margin:10px 0}.vpTodayNums b{display:block;font-size:25px}.vpTodayNums small{color:#667085;font-size:12px}.vpTodayCard button,.vpWordClose button{border:0;border-radius:8px;padding:9px 12px;font-size:13px;font-weight:700;cursor:pointer}.vpWordClose{text-align:right;margin-top:12px}.vpWordClose button{background:#eef3ff;color:#3157d5}
      .vpWeakList.vpCompactWords{display:block}.vpCompactWords .vpWeakItem{display:flex;width:100%;justify-content:space-between;gap:12px;align-items:center;border:0;border-bottom:1px solid #e6eaf1;border-radius:0;padding:10px 4px}.vpCompactWords .vpWeakItem>div{min-width:0}.vpCompactWords .vpWeakItem>small{white-space:nowrap;color:#a15c00;font-size:12px}.vpCompactWords .vpWeakItem b{overflow-wrap:anywhere}.vpMoreWords{margin:10px 0}.vpMoreWords summary{cursor:pointer;color:#3157d5;font-size:13px;font-weight:700}
      @media(max-width:650px){.vpDashboardGrid{grid-template-columns:repeat(2,minmax(0,1fr))}.vpTodayGrid{grid-template-columns:1fr}.vpTodayCard{padding:12px}.vpDashboardGrid strong{font-size:23px}.vpDetailCard #vpDetailBody .vpSection{padding:12px 0}.vpDetailCard #vpDetailBody .vpTab{padding:8px 10px}}
      @media(max-width:650px){.vpGrid,.vpMiniStats{grid-template-columns:repeat(2,1fr)}.vpFoot{flex-direction:column;gap:3px}.vpCoverageSummary{align-items:flex-start;flex-direction:column;gap:4px}.vpCoverageSummary span:last-child{white-space:normal}.vpAbility,.vpWeakList,.vpAdviceGrid,.vpWordRows{grid-template-columns:1fr}.vpCoachTop{flex-direction:column}.vpCoachRow{align-items:flex-start}.vpDetailHero{flex-direction:column;gap:8px}}
    `;
    document.head.appendChild(s);
  }
  function ensureDetailPage(){
    let page=document.getElementById('vocabProfileDetail');if(page)return page;
    const app=document.querySelector('.app');if(!app)return null;
    page=document.createElement('section');page.id='vocabProfileDetail';page.className='page';
    page.innerHTML='<button class="back" onclick="go(\'home\')">← 返回首页</button><div class="card vpDetailCard"><div id="vpDetailBody"></div></div>';
    app.appendChild(page);
    if(typeof window.installSiteNavBars==='function')window.installSiteNavBars();
    return page;
  }
  // Display the live teaching pool's eligible first-learning remainder; never sum it
  // with another pool or mistake the 330 ineligible primary words for new candidates.
  // 2026-11-16 (user decision): when both banks are used up (runtime active_master_pool 'exhausted') the card says the
  // new words are finished instead of showing a bare 0.
  function pendingPoolStat(data){
    if(data.active_master_pool==='exhausted')return {label:'新词（现在是复习阶段）',count:'已学完'};
    const secondary=data.active_master_pool==='secondary_bipa';
    const count=Number(secondary?data.secondary_eligible_new_total:data.primary_eligible_new_total);
    return {label:secondary?'第二词库当前待学习':'主词库当前待学习',
      count:Number.isFinite(count)&&count>=0?count:0};
  }
  function trendHTML(data){
    if(historyState==='idle'||historyState==='loading')return '<div class="vpEmpty">正在读取历史记录…</div>';
    if(historyState==='error')return '<div class="vpEmpty">历史记录读取失败，重新打开详情页再试一次。</div>';
    const rows=Array.isArray(data.history)?data.history:[];
    if(rows.length<2)return '<div class="vpEmpty"><b>趋势数据正在积累</b><br>目前有 '+rows.length+' 天的记录。至少要有两天的记录，才会画出学习趋势。</div>';
    return trendChartsHTML(rows.slice(-30));
  }
  // Inline-SVG trend: three lines (taught / confirmed mastered / needs reinforcement) + daily net change of needs_reinforcement.
  function trendChartsHTML(rows){
    const W=460,H=200,L=32,R=90,T=12,B=22,pw=W-L-R,ph=H-T-B,n=rows.length;
    const top=Math.max(50,Math.ceil(Math.max(...rows.map(x=>x.taught_total))/50)*50);
    const X=i=>L+i/(n-1)*pw,Y=v=>T+ph-v/top*ph;
    const series=[['taught_total','已教','#667085'],['confirmed_mastered','确认掌握','#15803d'],['needs_reinforcement','需要加强','#c2410c']];
    let g='';
    for(let k=0;k<=4;k++){const v=top/4*k,y=Y(v);g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="#e5e9f1"/><text x="'+(L-6)+'" y="'+(y+4).toFixed(1)+'" text-anchor="end" font-size="11" fill="#667085">'+Math.round(v)+'</text>'}
    const labels=[];
    series.forEach(s=>{
      const pts=rows.map((x,i)=>X(i).toFixed(1)+','+Y(x[s[0]]).toFixed(1)).join(' ');
      g+='<polyline fill="none" stroke="'+s[2]+'" stroke-width="2" stroke-linejoin="round" points="'+pts+'"/>';
      labels.push({y:Y(rows[n-1][s[0]]),text:s[1]+' '+rows[n-1][s[0]],color:s[2]});
    });
    labels.sort((a,b)=>a.y-b.y);for(let i=1;i<labels.length;i++)if(labels[i].y-labels[i-1].y<13)labels[i].y=labels[i-1].y+13;
    labels.forEach(l=>{g+='<text x="'+(W-R+6)+'" y="'+(l.y+4).toFixed(1)+'" font-size="12" fill="'+l.color+'">'+esc(l.text)+'</text>'});
    g+='<text x="'+L+'" y="'+(H-6)+'" font-size="11" fill="#667085">'+esc(rows[0].date.slice(5))+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end" font-size="11" fill="#667085">'+esc(rows[n-1].date.slice(5))+'</text>';
    const d=k=>rows[n-1][k]-rows[0][k],sign=v=>(v>0?'+':'')+v;
    const summary='自 '+rows[0].date+' 起：已教 '+sign(d('taught_total'))+'，确认掌握 '+sign(d('confirmed_mastered'))+'，需要加强 '+sign(d('needs_reinforcement'));
    const line='<svg class="vpChart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(summary)+'">'+g+'</svg>';
    // daily net change of needs_reinforcement (positive = backlog grows)
    const ch=rows.slice(1).map((x,i)=>x.needs_reinforcement-rows[i].needs_reinforcement),hasNeg=ch.some(v=>v<0),BH=hasNeg?104:80,mid=hasNeg?BH/2:BH-6,upRoom=mid-16,downRoom=hasNeg?BH-mid-14:0,amp=Math.max(10,...ch.map(Math.abs)); // baseline sits at the bottom while nothing is negative
    const bw=pw/ch.length;let b='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+mid+'" y2="'+mid+'" stroke="#cfd6e4"/>';
    ch.forEach((v,i)=>{const h=Math.abs(v)/amp*(v>=0?upRoom:downRoom),y=v>=0?mid-h:mid;b+='<rect x="'+(L+i*bw+bw*0.15).toFixed(1)+'" y="'+y.toFixed(1)+'" width="'+(bw*0.7).toFixed(1)+'" height="'+Math.max(h,v?1:0).toFixed(1)+'" fill="'+(v>0?'#c2410c':v<0?'#15803d':'#cfd6e4')+'"><title>'+esc(rows[i+1].date+'：'+sign(v))+'</title></rect>'+(v&&(i===ch.findIndex(z=>Math.abs(z)===amp)||i===ch.length-1)?'<text x="'+(L+i*bw+bw/2).toFixed(1)+'" y="'+(v>0?y-3:y+h+10).toFixed(1)+'" text-anchor="middle" font-size="11" fill="#667085">'+sign(v)+'</text>':'')});
    const bars='<svg class="vpChart" viewBox="0 0 '+W+' '+BH+'" role="img" aria-label="每天“需要加强”的净增减">'+b+'</svg>';
    return '<div class="vpTrendNote"><b>'+esc(summary)+'</b></div>'+line+
      '<div class="vpTrendNote" style="margin-top:14px"><b>每天“需要加强”净增减</b>（橙色向上=积压增加，绿色向下=清账；只标出最大和最近一天，指向柱子可看每天的数）</div>'+bars+
      '<div class="vpTrendNote">口径：“确认掌握”只统计你在练习中标记为已掌握的词，不是客观测验；“需要加强”是已教但仍需复习的词。</div>';
  }
  function weakDetailHTML(w){
    if(!w)return '';
    const sig=(w.signals||[]).map(x=>'<span class="vpSignal">'+esc(signalLabel[x]||x)+'</span>').join('');
    const advice=(w.signals||[]).includes('automation_fail')?'优先做“看中文说印尼语”和隔天再测；不要只重复看答案。':(w.signals||[]).includes('quick_wrong')?'先做短时识别练习，再回到“看中文说”验证。':'继续用间隔复现确认是否已经稳定。';
    const details=[];if(Number.isSafeInteger(w.wrong_count)&&w.wrong_count>0)details.push('累计答错 '+w.wrong_count+' 次');if(w.last_wrong)details.push('最近答错 '+w.last_wrong.slice(0,10));if(w.last_review)details.push('最近复习 '+w.last_review.slice(0,10));
    return '<div class="vpWeakDetail"><b>为什么算弱词</b><div class="vpSignals">'+sig+'</div>'+(details.length?'<div style="font-size:12px;color:#667085;margin-top:8px">'+details.map(esc).join(' · ')+'</div>':'')+'<div style="margin-top:11px;font-size:13px;line-height:1.6;color:#5f6c7d"><b>当前判断：</b>'+esc(advice)+'</div><div class="vpActionRow"><button class="vpActionPrimary" type="button" data-vp-action="automation" data-vp-word="'+esc(w.word)+'">去自动训练</button><button class="vpActionSoft" type="button" data-vp-action="quick" data-vp-word="'+esc(w.word)+'">去快速练习</button></div></div>';
  }
  // 2026-11-16 (user decision): the review phase is on (data/vocab-profile.json review_phase, built from data/review-phase.json).
  function reviewOn(data){return !!(data&&data.review_phase&&data.review_phase.active===true);}
  function suggestions(data){
    const f=data.focus_words||[],counts={auto:0,quick:0,dont:0,fuzzy:0};
    const records=window.VocabProfileEvidence?window.VocabProfileEvidence.records():[];
    const cutoff=Date.now()-7*86400000,recent=records.filter(x=>Date.parse(x.at)>=cutoff);
    const local={auto:recent.filter(x=>x.source==='auto'&&x.result==='fail').length,quick:recent.filter(x=>x.source==='quick'&&x.result==='wrong').length,listen:recent.filter(x=>x.source==='listen'&&['wrong','slow'].includes(x.result)).length};
    f.forEach(w=>(w.signals||[]).forEach(s=>{if(s==='automation_fail')counts.auto++;if(s==='quick_wrong')counts.quick++;if(s==='dont')counts.dont++;if(s==='fuzzy')counts.fuzzy++;}));
    const out=[];
    if(recent.length){
      if(local.auto)out.push(['无提示提取','最近7天自动训练有 '+local.auto+' 次提取失败。到期后优先进行对应词的无提示提取。']);
      if(local.listen)out.push(['听音认意思','最近7天听词有 '+local.listen+' 次答错或反应较慢，优先练对应声音，不把这类错误直接改写为未掌握。']);
      if(local.quick)out.push(['识别到表达','最近7天快速练习有 '+local.quick+' 次答错。冷却后用“看中文说”确认，而不是马上重复相同选择题。']);
      if(!out.length)out.push(['保持间隔','最近7天已有 '+recent.length+' 次本机答题，没有记录到上述失败；按到期任务训练，不必额外加量。']);
    }
    if(!recent.length&&counts.auto)out.push(['看中文说优先','当前重点弱词中有 '+counts.auto+' 个带有自动训练失败信号。接下来应优先练“看到意思就能主动调出印尼语”，而不是继续增加被动曝光。']);
    if(!recent.length&&counts.quick)out.push(['识别稳定度仍需巩固','当前重点弱词中有 '+counts.quick+' 个近期快速练习答错。建议短时复现后再进入隔天再测。']);
    if(!out.length)out.push(['继续观察','当前证据还不足以判断主要瓶颈，先保持现有学习节奏，等待更多跨日记录。']);
    if(!reviewOn(data))out.push(['新词数量先不自动调整','目前画像只给学习方向建议，不会擅自改变08:00或18:00的新词配额。']);
    return out;
  }
  // 2026-10-16 (PR 4): weekly memory report, computed on this device by data/weekly-memory-report.js. Read-only.
  function weeklyHTML(data){
    const api=window.WeeklyMemoryReport;let r=null;try{r=api&&api.compute()}catch(e){}
    if(!r)return '<div class="vpSection"><div class="vpEmpty">本周报告暂时无法计算。</div></div>';
    if(reviewOn(data)&&r.reviewed)return reviewWeeklyHTML(r);
    const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—',s=r.recall.split;
    const card=(v,label,note)=>'<div><b>'+esc(v)+'</b><span>'+esc(label)+'</span>'+(note?'<small style="display:block;color:#667085">'+esc(note)+'</small>':'')+'</div>';
    const ret=r.retention.enough?r.retention.rate+'%':'样本不足';
    const retNote=r.retention.enough?r.retention.right+'/'+r.retention.n+' 次正式作答答对':'只有 '+r.retention.n+' 次正式作答，至少 '+r.retention.min+' 次才计算';
    const max=Math.max(1,...r.days.map(x=>x.formal));
    const strip='<div style="display:grid;grid-template-columns:repeat(14,1fr);gap:3px;align-items:end;height:56px;margin:8px 0 4px">'+r.days.map(x=>'<div title="'+esc(x.day+' 正式作答 '+x.formal+' 次，课末回想 '+x.recall+' 个')+'" style="background:'+(x.formal?'#6d5bd0':'#e6e8ef')+';height:'+(x.formal?Math.max(12,Math.round(x.formal*100/max)):8)+'%;border-radius:3px"></div>').join('')+'</div><div style="display:flex;justify-content:space-between;font-size:12px;color:#7a8396"><span>'+esc(r.days[0].day.slice(5))+'</span><span>今天</span></div>';
    return '<div class="vpSection"><h3>本周（'+esc(r.weekStart.slice(5))+' 至 '+esc(r.today.slice(5))+'）</h3><div class="vpMiniStats">'+
      card(r.newThisWeek,'本周新学的词','早课和晚课首次学习')+
      card(r.mastered,'本周新增确认掌握','按掌握记录日期')+
      card(r.verified+'/'+r.recentTotal,'近 7 天新词已正式验证',pct(r.verified,r.recentTotal)+' 做过快速练习、听词或自动训练')+
      card(ret,'学后 7–30 天的词 · 正式测试正确率',retNote)+
      '</div></div>'+
      '<div class="vpSection"><h3>课末回想（自评，单独统计）</h3><p class="vpCoverageNote">近 7 天新学 '+r.recentTotal+' 个词，课末回想过 '+r.recall.covered+' 个（'+pct(r.recall.covered,r.recentTotal)+'）。第一次回想：马上想到 '+s.fast+' · 想得慢 '+s.slow+' · 没想起来 '+s.fail+'。自评不计入上面的正确率，也不计入掌握。</p></div>'+
      '<div class="vpSection"><h3>反复遗忘的词（近 14 天至少 2 天出错）</h3>'+(r.forgotten.length?'<div class="vpWeakList">'+r.forgotten.slice(0,12).map(x=>'<button type="button" class="vpWeakItem" data-coach-select="'+esc(x.word)+'"><b>'+esc(x.word)+'</b><span>'+esc(x.cn)+' · '+x.days+' 天出错</span></button>').join('')+'</div>':'<div class="vpEmpty">近 14 天没有在两天以上出错的词。</div>')+'</div>'+
      '<div class="vpSection"><h3>近 14 天练习</h3><p class="vpCoverageNote">练了 '+r.activeDays+' 天，正式作答 '+r.formalTotal+' 次（快速练习、听词、自动训练）。</p>'+strip+'</div>'+
      '<div class="vpSection"><div class="vpEmpty">只统计本机记录。没有测试过的词不算掌握，也不算遗忘；正确率只用正式训练的作答，课末自评单独列出。</div></div>';
  }
  // 2026-11-16 (user decision): review-phase version of 本周 — what came back in lessons, new masteries, the reinforcement
  // backlog change and accuracy on words learned 7+ days ago. Repeated forgetting and the practice strip stay the same.
  function reviewWeeklyHTML(r){
    const v=r.reviewed,s=v.recall.split,forgotten=r.forgotten||[];
    const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—';
    const row=x=>'<button type="button" class="vpWeakItem" data-coach-select="'+esc(x.word)+'"><div><b>'+esc(x.word)+'</b><span>'+esc(x.cn)+'</span></div><small>'+x.days+' 天出错 →</small></button>';
    const list=forgotten.length?'<div class="vpWeakList vpCompactWords">'+forgotten.slice(0,6).map(row).join('')+'</div>':'<div class="vpEmpty">近 14 天没有在两个不同日期出现失败的词。</div>';
    const more=forgotten.length>6?'<details class="vpMoreWords"><summary>查看全部 '+forgotten.length+' 个词</summary><div class="vpWeakList vpCompactWords">'+forgotten.slice(6).map(row).join('')+'</div></details>':'';
    const max=Math.max(1,...r.days.map(x=>x.formal));
    const strip='<div class="vpPracticeStrip">'+r.days.map(x=>'<div title="'+esc(x.day+' 正式作答 '+x.formal+' 次，课末回想 '+x.recall+' 个')+'" style="background:'+(x.formal?'#6d5bd0':'#e6e8ef')+';height:'+(x.formal?Math.max(12,Math.round(x.formal*100/max)):8)+'%"></div>').join('')+'</div><div class="vpStripAxis"><span>'+esc(r.days[0].day.slice(5))+'</span><span>今天</span></div>';
    return '<div class="vpSection vpReviewWeak"><div class="vpSectionHeading"><h3>反复遗忘的词</h3><span class="vpCountLabel">近 14 天 '+forgotten.length+' 个</span></div><p class="vpCoverageNote">至少在两个不同日期答错或课末回想失败。点击词汇查看原因和可用训练。</p>'+list+more+'</div>'+
      '<details class="vpFold"><summary>课末回想与近 14 天练习 <span>本机记录</span></summary><div class="vpFoldBody">'+
      '<h4>课末回想（自评）</h4><p>近 7 天课程复习到 '+v.words+' 个词，课末回想过 '+v.recall.covered+' 个（'+pct(v.recall.covered,v.words)+'）。首次回想：马上想到 '+s.fast+' · 想得慢 '+s.slow+' · 没想起来 '+s.fail+'。自评不计入掌握或正式测试正确率。</p>'+
      '<h4>近 14 天练习</h4><p>练了 '+r.activeDays+' 天，正式作答 '+r.formalTotal+' 次（快速练习、听词、自动训练）。</p>'+strip+'</div></details>';
  }
  function reviewOverviewHTML(data,r){
    const confirmed=Math.max(0,Number(data.confirmed_mastered)||0),needs=Math.max(0,Number(data.needs_reinforcement)||0);
    const unverified=Math.max(0,Number(data.unverified)||0),excluded=Math.max(0,Number(data.excluded_from_training)||0);
    const eligible=confirmed+needs+unverified,percent=eligible?Math.round(confirmed/eligible*1000)/10:null;
    const metric=(n,label,note='',color='')=>'<div><strong'+(color?' style="color:'+color+'"':'')+'>'+esc(n)+'</strong><b>'+esc(label)+'</b>'+(note?'<small>'+esc(note)+'</small>':'')+'</div>';
    const cards=metric(data.taught_total,'正式学习')+metric(confirmed,'确认掌握','','#25865b')+metric(needs,'待强化','','#a15c00')+metric(unverified,'尚待验证');
    const progress=eligible?'<div class="vpMasterTrack" role="img" aria-label="确认掌握 '+confirmed+'，待强化 '+needs+'，尚待验证 '+unverified+'">'+[[confirmed,'#42a578'],[needs,'#e5b36b'],[unverified,'#d8dee8']].map(([n,c])=>'<i style="width:'+n/eligible*100+'%;background:'+c+'"></i>').join('')+'</div>':'';
    const weekly=r&&r.reviewed,ret=weekly&&weekly.retention;
    const accuracy=ret?(ret.enough?ret.rate+'%':'样本不足'):'—';
    const note=ret?(ret.enough?ret.right+'/'+ret.n+' 次正式作答答对':'只有 '+ret.n+' 次有效作答'):'本机报告尚不可用';
    const sign=n=>(n>0?'+':'')+n;
    const delta=weekDelta?'<div class="vpRecentDelta"><span>正式学习净变化 <b>'+esc(sign(weekDelta.taught))+'</b></span><span>待强化净变化 <b>'+esc(sign(weekDelta.needs))+'</b></span></div>':'<p class="vpCoverageNote">网站历史变化暂未取得。</p>';
    return '<section class="vpSection" aria-label="累计词汇掌握情况"><div class="vpSectionHeading"><h3>累计词汇掌握情况</h3><span class="vpCountLabel">网站学习记录</span></div><div class="vpDashboardGrid">'+cards+'</div>'+
      '<div class="vpReviewProgressHead"><b>可训练词汇的确认掌握比例</b><strong>'+(percent===null?'—':percent.toFixed(1)+'%')+'</strong></div>'+progress+'<p class="vpCoverageNote">可训练 '+eligible+' 个 · 已退出训练 '+excluded+' 个。确认掌握是网站学习状态，不代表三项能力都已测过。</p></section>'+
      '<section class="vpSection" aria-label="最近7天学习表现"><div class="vpSectionHeading"><h3>最近7天学习表现</h3><span class="vpCountLabel">'+(r?esc(r.weekStart+' 至 '+r.today):'本机报告暂不可用')+'</span></div><div class="vpDashboardGrid">'+
      metric(weekly?weekly.words:'—','课程复习词数',weekly?'共复现 '+weekly.times+' 次':'课程记录')+
      metric(accuracy,'学过7天以上 · 正确率',note)+
      metric(weekDelta?sign(weekDelta.mastered):'—','网站掌握数净变化',weekDelta?'最近 '+weekDelta.days+' 天':'历史记录尚未取得')+
      metric(r&&Number.isFinite(r.mastered)?r.mastered:'—','本机新增确认掌握','按掌握记录日期')+'</div>'+delta+'<p class="vpCoverageNote">正确率仅来自本机有效作答；网站净变化与本机新增掌握不是同一统计口径。'+(weekDelta&&weekDelta.days!==7?'网站变化实际跨 '+weekDelta.days+' 天。':'')+'</p></section>';
  }
  function foldSection(label,key,sub=''){
    return '<details class="vpFold" data-vp-lazy="'+key+'"><summary>'+esc(label)+(sub?' <span>'+esc(sub)+'</span>':'')+'</summary><div class="vpFoldBody"></div></details>';
  }
  function longStatsHTML(data){
    const ev=evidenceData(),active=ev.attempts?String(ev.active):'待积累',passive=ev.attempts?String(ev.passive):'待积累',pending=pendingPoolStat(data);
    return '<div class="vpMiniStats"><div><b>'+active+'</b><span>本机验证的主动词汇</span></div><div><b>'+passive+'</b><span>本机稳定识别词汇</span></div><div><b>'+pending.count+'</b><span>'+pending.label+'</span></div><div><b>'+(ev.relearned||0)+'/'+(ev.forgotten||0)+'</b><span>再次通过 / 验证后又忘</span></div></div><p class="vpCoverageNote">主动词汇：无提示提取、语境补词、自我表达都完成，并在两个不同日期通过隔天再测。稳定识别：最近一次错误后至少三次正确、覆盖两个日期。两者不重复统计，也不把原有 mastered 自动算入。</p>';
  }
  function weekHTML(data){
    let r=null;try{r=window.WeeklyMemoryReport&&window.WeeklyMemoryReport.compute()}catch(e){}
    const overview=reviewOverviewHTML(data,r);
    return overview+(r?(reviewOn(data)&&r.reviewed?reviewWeeklyHTML(r):weeklyHTML(data)):'<div class="vpSection"><div class="vpEmpty">本机复习报告暂不可用。</div></div>')+
      foldSection('最近30天学习趋势','trend')+foldSection('详细学习统计与数据口径','stats');
  }
  function abilityHTML(data){
    const diagnosis=window.WordDiagnosisUI?window.WordDiagnosisUI.detail(data):'<div class="vpEmpty">能力诊断暂不可用。</div>';
    return '<p class="vpCoverageNote">覆盖进度表示测过多少词，不是正确率。没有测试过不等于不会，主动回忆不等于真实口语能力。</p>'+diagnosis+foldSection('能力指标与复习目标','observation');
  }
  function wireLazyFolds(body,data,openKeys){
    body.querySelectorAll('[data-vp-lazy]').forEach(el=>{
      const show=()=>{
        if(!el.open||el.dataset.rendered)return;
        el.dataset.rendered='1';const target=el.querySelector('.vpFoldBody'),key=el.dataset.vpLazy;
        target.innerHTML=key==='trend'?trendHTML(data):key==='stats'?longStatsHTML(data):window.AbilityObservation?window.AbilityObservation.html(Date.now(),data):'<div class="vpEmpty">暂不可用</div>';
        if(key==='observation'&&window.AbilityObservation)window.AbilityObservation.refreshGoals();
      };
      el.addEventListener('toggle',show);if(openKeys.has(el.dataset.vpLazy)){el.open=true;show()}
    });
  }
  function renderDetail(){
    const data=PROFILE,body=document.getElementById('vpDetailBody');if(!body||!data)return;
    activeTab=TAB_ALIAS[activeTab]||'week';
    const openKeys=new Set(Array.from(body.querySelectorAll('[data-vp-lazy][open]'),x=>x.dataset.vpLazy));
    body.innerHTML='<div class="vpDetailHero"><div><h2>个人词汇画像</h2><p>学习进度、复习效果与能力诊断</p></div></div>'+
      '<div class="vpTabs">'+[['week','学习总览'],['today','今日复习'],['ability','能力诊断']].map(x=>'<button class="vpTab '+(activeTab===x[0]?'active':'')+'" data-vp-tab="'+x[0]+'" type="button">'+x[1]+'</button>').join('')+'</div>'+
      '<section class="vpPanel active" data-vp-panel="'+activeTab+'">'+(activeTab==='today'?todayHTML():activeTab==='ability'?abilityHTML(data):weekHTML(data))+'</section>'+
      '<div id="vpSelectedWord" hidden></div>';
    body.querySelectorAll('[data-vp-tab]').forEach(btn=>btn.onclick=()=>{selectedWord='';activeTab=btn.dataset.vpTab;renderDetail()});
    body.querySelectorAll('[data-vp-train]').forEach(btn=>btn.onclick=()=>{const mode=btn.dataset.vpTrain;if(mode==='listen')window.openListeningWords();else if(mode==='quick')window.openQuickPracticeV2();else window.openAutomationTraining()});
    bindCoachActions(body);wireWordSearch(body);bindWordActions(body);wireLazyFolds(body,data,openKeys);
    if(selectedWord&&activeTab!=='today'){
      const btn=Array.from(body.querySelectorAll('[data-coach-select]')).find(b=>b.dataset.coachSelect===selectedWord);
      if(btn)btn.click();
    }
  }
  // 2026-10-14: a one-line 7-day change on the home card, so a stalled mastery count is visible without opening the trend tab.
  let weekDelta=null,weekDeltaLoading=false,profileHistoryRequest=null;
  function readProfileHistory(){
    if(!profileHistoryRequest)profileHistoryRequest=fetch('data/vocab-profile-history.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).catch(e=>{profileHistoryRequest=null;throw e});
    return profileHistoryRequest;
  }
  function weekDeltaHTML(x){
    if(!x)return '';
    const sign=n=>(n>0?'+':'')+n,warn=x.taught>0&&x.mastered<=0;
    return '<span>近 '+x.days+' 天</span><b>正式学习 '+sign(x.taught)+'</b><b class="'+(warn?'vpWarn':'')+'">确认掌握 '+sign(x.mastered)+'</b><b>待强化 '+sign(x.needs)+'</b>';
  }
  async function renderWeekDelta(){
    if(weekDelta)return;
    if(weekDeltaLoading)return;weekDeltaLoading=true;
    try{
      const doc=await readProfileHistory();
      const rows=(doc.snapshots||[]).filter(x=>x&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)).sort((a,b)=>a.date.localeCompare(b.date));
      if(rows.length<2)return;
      const last=rows[rows.length-1],cut=new Date(Date.parse(last.date+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
      const base=rows.filter(x=>x.date<=cut).pop()||rows[0];
      const days=Math.round((Date.parse(last.date)-Date.parse(base.date))/86400000);if(days<1)return;
      weekDelta={days,taught:last.taught_total-base.taught_total,mastered:last.confirmed_mastered-base.confirmed_mastered,needs:last.needs_reinforcement-base.needs_reinforcement};
      const page=document.getElementById('vocabProfileDetail');if(activeTab==='week'&&page&&page.classList.contains('active'))renderDetail();
    }catch(e){}finally{weekDeltaLoading=false}
  }
  async function loadHistory(){
    if(historyState==='loading'||historyState==='ready')return;
    historyState='loading';if(detailVisible())renderDetail();
    try{
      const doc=await readProfileHistory();
      if(!doc||doc.version!==1||doc.timezone!=='Asia/Jakarta'||!Array.isArray(doc.snapshots))throw new Error('Invalid history schema');
      const seen=new Set(),rows=[];
      doc.snapshots.forEach(x=>{
        if(!x||typeof x.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||seen.has(x.date))throw new Error('Invalid/duplicate history date');
        if(['taught_total','confirmed_mastered','needs_reinforcement','unverified'].some(k=>!Number.isSafeInteger(x[k])||x[k]<0))throw new Error('Invalid history count');
        const ex=Object.hasOwn(x,'excluded_from_training')?x.excluded_from_training:0; // snapshots before 2026-10-24 lack this field
        if(!Number.isSafeInteger(ex)||ex<0)throw new Error('Invalid history excluded count');
        if(x.confirmed_mastered+x.needs_reinforcement+x.unverified+ex!==x.taught_total)throw new Error('History partition mismatch');
        seen.add(x.date);rows.push(x);
      });
      if(PROFILE)PROFILE.history=rows.sort((a,b)=>a.date.localeCompare(b.date));
      historyState='ready';
    }catch(e){profileHistoryRequest=null;historyState='error';console.warn('vocab profile history unavailable',e)}
    if(detailVisible())renderDetail();
  }
  function detailVisible(){return !!document.getElementById('vocabProfileDetail')?.classList.contains('active')}
  function loadDetail(){
    if(!detailVisible())return Promise.resolve();
    if(!detailLoadPromise)detailLoadPromise=Promise.resolve().then(readDetail).finally(()=>{detailLoadPromise=null});
    return detailLoadPromise;
  }
  async function readDetail(){
    if(!detailVisible())return;
    ensureStyle();
    const body=document.getElementById('vpDetailBody');
    if(!PROFILE){
      if(body)body.innerHTML='<div class="loading">正在读取个人词汇画像…</div>';
      if(!profileRequest)profileRequest=fetch('data/vocab-profile.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(data=>{PROFILE=data;return data}).catch(e=>{profileRequest=null;throw e});
      try{await profileRequest}catch(e){
        if(detailVisible()&&body){body.innerHTML='<div class="vpEmpty">暂时无法读取画像，其他学习功能不受影响。<button type="button" class="primary">重试</button></div>';body.querySelector('button').onclick=loadDetail}
        return;
      }
    }
    if(!detailVisible())return;
    if(window.WordDiagnosisUI)window.WordDiagnosisUI.reset();
    renderDetail();
    loadHistory();
    renderWeekDelta();
  }
  function selectDetailTab(tab){if(typeof tab==='string'&&TAB_ALIAS[tab]){activeTab=TAB_ALIAS[tab];selectedWord='';}}
  function openDetail(tab){
    selectDetailTab(tab);
    ensureDetailPage();
    if(!detailVisible()&&typeof window.go==='function')window.go('vocabProfileDetail');
    return loadDetail();
  }
  window.selectVocabProfileTab=selectDetailTab;
  window.openVocabProfileDetail=openDetail;
  window.loadVocabProfileDetail=loadDetail;
  function refreshCoachView(){
    if(window.WordDiagnosisUI)window.WordDiagnosisUI.reset();
    if(detailVisible())renderDetail();
  }
  window.addEventListener('vocab-coach-updated',refreshCoachView);
  window.addEventListener('vocab-profile-evidence-updated',refreshCoachView);
  // Install the empty route before history navigation restores a direct hash. No fetch or computation on home.
  ensureDetailPage();
})();
