(function(){
  const STATE_KEY='indo_automation_training_state_v1';
  const PLAN_KEY='indo_automation_training_plan_v1';
  const MAX_DAILY=8;
  const HOUR=3600000;
  const DAY=86400000;

  function norm(s){return String(s||'').trim().toLowerCase();}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function parse(key,fallback){try{const x=JSON.parse(localStorage.getItem(key)||'');return x&&typeof x==='object'?x:fallback;}catch(e){return fallback;}}
  function write(key,value){localStorage.setItem(key,JSON.stringify(value));}
  function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
  function ts(v){if(!v)return 0;if(typeof v==='number')return v;const n=Date.parse(String(v).replace(' ','T'));return Number.isFinite(n)?n:0;}
  function daysSince(v){const t=ts(v);return t?Math.max(0,Math.floor((Date.now()-t)/DAY)):999;}
  function stateMap(){return parse(STATE_KEY,{});}
  function saveState(s){write(STATE_KEY,s);}
  function quickState(){return parse('indo_quick_practice_state',{});}
  function memory(){return parse('indo_mem',{});}
  function weakMap(){try{return window.WeaknessPool?(typeof window.WeaknessPool.focusMap==='function'?window.WeaknessPool.focusMap():(typeof window.WeaknessPool.activeMap==='function'?window.WeaknessPool.activeMap():{})):{};}catch(e){return {};}}
  function allSources(){return [].concat(window.DAILY_VOCAB_DB||[],window.UNFAMILIAR_VOCAB_DB||[],window.MASTER_VOCAB_OBJECTS||[],window.EMBEDDED_DB||[]);}
  function wordMap(){
    const out={};
    allSources().forEach(function(x){
      if(!x||!x.word)return;
      const k=norm(x.word),old=out[k]||{};
      out[k]=Object.assign({},old,x);
      if(!out[k].cn)out[k].cn=old.cn||'';
      if(!out[k].example)out[k].example=x.example||old.example||'';
      if(!out[k].example_cn)out[k].example_cn=x.example_cn||old.example_cn||'';
      if(Array.isArray(old.contexts)||Array.isArray(x.contexts))out[k].contexts=[].concat(old.contexts||[],x.contexts||[]).filter(Boolean).slice(-8);
    });
    try{
      if(window.WeaknessPool&&typeof window.WeaknessPool.all==='function'){
        window.WeaknessPool.all().forEach(function(x){
          if(!x||!x.word)return;
          const k=norm(x.word),old=out[k]||{};
          out[k]=Object.assign({},old,x);
          if(!out[k].cn)out[k].cn=old.cn||'';
          if(!out[k].example)out[k].example=((x.contexts||[]).slice(-1)[0])||old.example||'';
          if(!out[k].example_cn)out[k].example_cn=old.example_cn||'';
        });
      }
    }catch(e){}
    return out;
  }
  function dailyWords(){
    const seen={},out=[];
    (window.DAILY_VOCAB_DB||[]).forEach(function(x){
      if(!x||!x.word||!x.cn)return;
      const k=norm(x.word);if(!k)return;
      if(!seen[k]){seen[k]=Object.assign({},x);out.push(seen[k]);}
      else{
        const old=seen[k];
        if(ts(x.last_seen)>ts(old.last_seen))Object.assign(old,x);
        old.times_seen=Math.max(Number(old.times_seen||0),Number(x.times_seen||0));
      }
    });
    return out;
  }
  function memState(mm,word){return mm[word]||mm[norm(word)]||'';}
  function completedLesson(x){
    const dates=[];
    (x&&x.dates||[]).forEach(function(d){d=String(d||'').slice(0,10);if(d&&!dates.includes(d))dates.push(d);});
    [x&&x.first_seen,x&&x.last_seen].forEach(function(v){const d=String(v||'').slice(0,10);if(d&&!dates.includes(d))dates.push(d);});
    const sessions=(x&&x.sessions||[]).map(String);
    return dates.some(function(d){
      if(!sessions.length)return localStorage.getItem('done_'+d+'_am')==='1'||localStorage.getItem('done_'+d+'_pm')==='1';
      return sessions.some(function(s){const key=/08:00|早间/.test(s)?'am':(/18:00|19:00|晚间/.test(s)?'pm':'');return key&&localStorage.getItem('done_'+d+'_'+key)==='1';});
    });
  }
  function candidateList(){
    if(window.VocabStudyCoach){
      return window.VocabStudyCoach.candidates('auto').map(x=>({word:x.word,cn:x.cn,score:x.score,stage:x.stage,reasons:[x.kind==='verification'?'已约好隔天验证':x.kind==='stable'?'长期主动抽查':'看中文说或用法练习'],item:x,last_seen:x.last_at||''}));
    }
    const now=Date.now(),states=stateMap(),qs=quickState(),mm=memory(),wm=weakMap(),out=[];
    const eligible=window.VocabStudyCoach?window.VocabStudyCoach.eligibleSet(now):null;
    dailyWords().forEach(function(x){
      const k=norm(x.word),p=qs[k]||{},st=states[k]||null,w=wm[k]||null;
      if(eligible&&!eligible.has(k))return;
      const age=daysSince(x.last_seen||x.first_seen),m=memState(mm,x.word);
      const lastWrong=Number(p.last_wrong||((p.last_result==='wrong')?p.last:0)||0),autoLast=Number(st&&st.last_at||0);
      const hardWrong=!!lastWrong&&(!autoLast||lastWrong>autoLast);
      const weak=!!w;
      const weakSignal=w?Math.max(ts(w.last_wrong),ts(w.last_seen),ts(w.last_review)):0;
      const freshFailure=hardWrong||!!(weakSignal&&(!autoLast||weakSignal>autoLast));
      const fuzzy=m==='fuzzy',dont=m==='dont';
      const strong=hardWrong||weak||fuzzy||dont;
      const learned=completedLesson(x)||!!p.last||!!w||!!m||!!st;
      if(!learned)return;
      if(m==='know'&&!strong&&(!st||st.status==='stable'))return;
      if(st&&st.status==='stable'&&!strong)return;
      if(age===0&&!strong&&!st)return;
      if(st&&Number(st.next_due||0)>now&&!freshFailure)return;
      let score=0,reasons=[];
      if(hardWrong){score+=24;reasons.push('快速练习刚答错');}
      if(weak){
        score+=18;reasons.push('当前弱项');
        const wr=Array.isArray(w.reasons)?w.reasons:[];
        if(wr.includes('listening_wrong')){score+=12;reasons.push('听音连续答错');}
        else if(wr.includes('listening_slow')){score+=6;reasons.push('听音反应慢');}
      }
      if(dont){score+=18;reasons.push('标记不会');}
      else if(fuzzy){score+=13;reasons.push('标记模糊');}
      if(st){
        if(st.last_result==='fail'||st.last_result==='hinted'||st.last_result==='slow'){score+=14;reasons.push('自动训练仍不稳');}
        if(Number(st.next_due||0)<=now){score+=10;reasons.push('到了验证时间');}
        score+=Math.min(8,Number(st.failures||0)*2);
      }else{
        score+=8;reasons.push('已学但尚未验证稳定');
      }
      if(age<=3)score+=5;else if(age<=7)score+=3;else if(age<=14)score+=1;
      score+=Math.min(3,Number(x.times_seen||1));
      if(Number(p.streak||0)>=3&&!strong)score-=6;
      if(score<=0)return;
      let stage=Number(st&&st.stage||1);
      if(strong&&st&&st.status==='stable')stage=1;
      out.push({word:x.word,cn:x.cn||'',score:score,stage:Math.max(1,Math.min(4,stage)),reasons:reasons,item:x,last_seen:x.last_seen||x.first_seen||''});
    });
    out.sort(function(a,b){return b.score-a.score||ts(b.last_seen)-ts(a.last_seen)||a.word.localeCompare(b.word);});
    return out;
  }
  function loadPlan(){
    const plan=parse(PLAN_KEY,{});
    if(!Array.isArray(plan.words)||!window.WeaknessPool?.all)return plan;
    const blocked=new Set(window.WeaknessPool.all().filter(x=>x&&x.status==='mastered').map(x=>norm(x.word)));
    if(!blocked.size)return plan;
    const words=plan.words.filter(x=>!blocked.has(norm(x.word)));
    if(words.length===plan.words.length)return plan;
    const allowed=new Set(words.map(x=>norm(x.word)));
    return Object.assign({},plan,{words:words,results:Object.fromEntries(Object.entries(plan.results||{}).filter(([k])=>allowed.has(norm(k))))});
  }
  function buildPlan(force){
    const d=today(),old=loadPlan();
    if(old.date===d&&Array.isArray(old.words)&&old.words.length&&(!force||old.words.some(x=>!(old.results||{})[norm(x.word)])))return old; // Only advance a fully answered round on explicit request.
    const list=candidateList().slice(0,MAX_DAILY);
    const previous=old.date===d&&old.results&&typeof old.results==='object'?old.results:{};
    const plan={date:d,generated_at:Date.now(),words:list.map(function(x){return {word:x.word,stage:x.stage,score:x.score,reasons:x.reasons};}),results:{}};
    plan.words.forEach(x=>{if(previous[norm(x.word)])plan.results[norm(x.word)]=previous[norm(x.word)];});
    if(old.date===d&&JSON.stringify(old.words||[])===JSON.stringify(plan.words)&&JSON.stringify(old.results||{})===JSON.stringify(plan.results))return old;
    write(PLAN_KEY,plan);return plan;
  }
  function savePlan(plan){write(PLAN_KEY,plan);}
  function stageName(n){return n===1?'看中文选词':n===2?'句子选词':n===3?'点词拼句子':'先想再选';}
  function reasonText(list){return (list||[]).slice(0,2).join(' · ');}
  // 2026-10-16 (PR 3, display only): per-word progress = stage x/4, cross-day verifications x/3 (stage-4 passes at least
  // 2 days apart; 3 → stable), next verification time in Jakarta. Reads the state, never changes it.
  function whenText(ms,now){
    if(!Number.isFinite(ms)||ms<=0)return '';if(ms<=now)return '现在到期';
    const f=function(t,o){return new Intl.DateTimeFormat('zh-CN',Object.assign({timeZone:'Asia/Jakarta'},o)).format(new Date(t));};
    const day=function(t){return f(t,{year:'numeric',month:'2-digit',day:'2-digit'});},hm=f(ms,{hour:'2-digit',minute:'2-digit',hour12:false});
    if(day(ms)===day(now))return '今天 '+hm;if(day(ms)===day(now+24*3600000))return '明天 '+hm;
    return f(ms,{month:'numeric',day:'numeric'})+' '+hm;
  }
  function progressText(st,now,after){
    st=st||{};now=now||Date.now();
    // 2026-11-30: a fast-lane word (stage 1 answered within 5 s) needs 2 cross-day verifications instead of 3.
    const fast=!!st.fast_track,stage=Math.max(1,Math.min(4,Number(st.stage)||1)),v=Math.max(0,Math.min(fast?2:3,Number(st.verify_streak)||0)),next=whenText(Number(st.next_due),now);
    if(!Number(st.attempts||0)&&!st.last_at)return '第一次训练 · 阶段 1/4 · 隔天验证 0/3';
    if(st.status==='stable')return '已稳定 · '+(fast?'隔天验证 2/2':'隔天验证 3/3')+(next?' · 下次抽查 '+next:'');
    const head=after?(st.last_result==='fail'?'这次没通过 · 阶段 '+stage+'/4':'进入阶段 '+stage+'/4'):'阶段 '+stage+'/4';
    return head+' · '+(fast?'隔天验证 '+v+'/2 · 快车道':'隔天验证 '+v+'/3')+(next&&(after||next!=='现在到期')?' · 下次 '+next:'');
  }
  function examplesFor(item){
    const arr=[];
    if(item&&item.example)arr.push(item.example);
    (item&&item.contexts||[]).forEach(function(x){if(x)arr.push(x);});
    return Array.from(new Set(arr.map(String).map(function(x){return x.trim();}).filter(Boolean)));
  }
  function blankSentence(sentence,word){
    if(!sentence)return '';
    const escaped=String(word).replace(/[.*+?^$()|[\]\\{}]/g,'\\$&');
    try{
      const re=new RegExp('\\b'+escaped+'\\b','i');
      if(re.test(sentence))return sentence.replace(re,'______');
    }catch(e){}
    return '';
  }
  function contextFor(word,item,state){
    const arr=examplesFor(item),idx=Number(state&&state.context_index||0);
    for(let i=0;i<arr.length;i++){
      const s=arr[(idx+i)%arr.length],blank=blankSentence(s,word);
      if(blank)return {text:blank,index:(idx+i)%arr.length,total:arr.length};
    }
    return {text:'',index:0,total:0};
  }
  function record(word,stage,result,item){
    const states=stateMap(),k=norm(word),old=states[k]||{},now=Date.now();
    const st=Object.assign({word:word,stage:stage,status:'active',attempts:0,successes:0,failures:0,fail_streak:0,verify_streak:0,context_index:0},old);
    st.word=word;st.attempts=Number(st.attempts||0)+1;st.last_at=now;st.last_stage=stage;
    if(result.ok){
      st.status='active';
      st.successes=Number(st.successes||0)+1;
      st.fail_streak=0;
      st.last_result=result.kind||'right';
      if(stage===1){
        st.verify_streak=0; // A fresh recall path cannot inherit old delayed-verification streaks.
        if(Number.isFinite(Number(result.recall_ms)))st.last_recall_ms=Math.max(0,Number(result.recall_ms));
        // 2026-11-30 fast lane: a choice within 5 s skips the sentence-choice stage and needs 2 (not 3) verifications.
        if(result.kind==='direct'){st.stage=3;st.fast_track=true;st.next_due=now+20*HOUR;}
        else{st.stage=2;st.fast_track=false;st.next_due=now+12*HOUR;}
      }else if(stage===2){
        st.context_index=Number(st.context_index||0)+1;
        if(Number(result.hints||0)===0){st.stage=3;st.next_due=now+30*HOUR;st.last_result='right';}
        else{st.stage=2;st.next_due=now+20*HOUR;st.last_result='hinted';}
      }else if(stage===3){
        if(result.kind==='hinted'){st.stage=3;st.next_due=now+20*HOUR;st.last_result='hinted';} // sentence built on the second try
        else{st.stage=4;st.next_due=now+48*HOUR;st.last_result=result.kind==='self_checked'?'self_checked':'right';}
      }else if(result.kind==='hinted'){
        st.stage=4;st.next_due=now+DAY;st.last_result='hinted'; // right but slower than 3 s: “模糊”, the streak does not grow
      }else{
        st.verify_streak=Number(st.verify_streak||0)+1;
        if(st.verify_streak>=(st.fast_track?2:3)){st.status='stable';st.stage=4;st.next_due=now+14*DAY;st.last_result='stable';}
        else{const gaps=[2*DAY,4*DAY,7*DAY];st.stage=4;st.next_due=now+gaps[Math.min(st.verify_streak-1,gaps.length-1)];st.last_result='right';}
      }
    }else{
      st.failures=Number(st.failures||0)+1;st.fail_streak=Number(st.fail_streak||0)+1;st.status='active';st.verify_streak=0;st.fast_track=false;st.last_result='fail';
      st.next_due=now+(st.fail_streak>=3?1*HOUR:(st.fail_streak===2?3*HOUR:6*HOUR));
      if(stage>=3)st.stage=2;else if(stage===2)st.stage=1;else st.stage=1;
    }
    states[k]=st;saveState(states);
    if(window.VocabStudyCoach)window.VocabStudyCoach.markAnswer('auto',word,result.ok,now);
    try{
      const wp=window.WeaknessPool;
      if(wp){
        if(!result.ok&&typeof wp.markWeak==='function')wp.markWeak(word,item||{word:word},'automation_fail');
        else if(st.status==='stable')certifyStable(wp,word);
      }
    }catch(e){}
    window.dispatchEvent(new CustomEvent('automation-training-updated',{detail:{word:word,state:st}}));
    return st;
  }
  // 2026-10-14: three delayed active verifications (2/4/7 days apart) are the independent proof of mastery.
  // Before this fix only automation_fail was removed, so a word that also carried its first-sight
  // "不会/模糊" label (memory_*, bipa_secondary_*) could never leave active. Listening reasons stay:
  // listening is a separate ability with its own verification.
  const STABLE_CLEARS=['automation_fail','memory_dont','memory_fuzzy','bipa_secondary_dont','bipa_secondary_fuzzy','manual_unknown','seed_unfamiliar','quick_wrong','lesson_wrong','weak'];
  function certifyStable(wp,word){
    if(!wp||typeof wp.removeReasons!=='function')return;
    wp.removeReasons(word,STABLE_CLEARS,true,'automation_stable');
    const x=typeof wp.get==='function'?wp.get(word):null;
    if(x&&x.status==='active'&&!(x.reasons||[]).length&&typeof wp.markMastered==='function')wp.markMastered(word,'automation_stable');
  }
  // Words that already reached stable before the fix: apply the same certification once they are loaded.
  function backfillStable(){
    const wp=window.WeaknessPool;if(!wp||typeof wp.get!=='function')return;
    const states=stateMap();
    Object.keys(states).forEach(function(k){
      const st=states[k];if(!st||st.status!=='stable')return;
      const x=wp.get(st.word||k);if(x&&x.status==='active')certifyStable(wp,st.word||k);
    });
  }
  function markPlanDone(word,result){
    const plan=loadPlan();if(plan.date!==today())return;
    if(!Array.isArray(plan.words)||!plan.words.some(x=>norm(x.word)===norm(word)))return;
    plan.results=plan.results||{};plan.results[norm(word)]={at:Date.now(),result:result};savePlan(plan);
  }
  function releaseDueRetries(plan,states){
    if(!plan||plan.date!==today()||!Array.isArray(plan.words))return false;
    plan.results=plan.results||{};let changed=false,now=Date.now();
    plan.words.forEach(function(p){
      const k=norm(p.word),r=plan.results[k],st=states[k]||{};
      if(r&&r.result==='fail'&&Number(st.next_due||0)>0&&Number(st.next_due)<=now){
        delete plan.results[k];
        p.stage=Math.max(1,Math.min(4,Number(st.stage||p.stage||1)));
        changed=true;
      }
    });
    if(changed)savePlan(plan);
    return changed;
  }
  function resultBox(card,text,ok){const box=card.querySelector('.autoResult');if(box){box.textContent=text;box.className='autoResult '+(ok?'ok':'bad');}}
  function clearResult(card){const box=card.querySelector('.autoResult');if(box){box.textContent='';box.className='autoResult';}}
  // 2026-11-30: one card at a time. A word missed in this round comes back once at the end as practice:
  // that retry never calls record(), so it cannot change stage, due date, mastery or evidence.
  let SESSION={plan:0,retryQueue:[],retried:{}};
  function stopClock(card){card.querySelectorAll('.autoClock i').forEach(function(i){i.style.animationPlayState='paused';});}
  function startClock(card){const c=card.querySelector('.autoClock');if(c&&!c.classList.contains('run')){void c.offsetWidth;c.classList.add('run');}}
  function addNext(host){
    if(!host||host.querySelector('.autoNextRow'))return;
    const row=document.createElement('div');row.className='autoNextRow';
    row.innerHTML='<button class="primary autoNext" type="button">'+(host.dataset.single==='1'?'返回今日训练':'继续 →')+'</button>';
    host.appendChild(row);const btn=row.querySelector('button');
    btn.onclick=function(){render();const sec=document.getElementById('automationTraining');if(sec&&sec.scrollIntoView)sec.scrollIntoView({block:'start'});};
    try{btn.focus({preventScroll:true});}catch(e){}
  }
  function finishCard(card,word,stage,result,item,message){
    const k=norm(word);if(card.dataset.done)return stateMap()[k]||{};card.dataset.done='1';
    card.querySelectorAll('input,textarea,button').forEach(function(el){if(!el.classList.contains('autoSound'))el.disabled=true;});
    stopClock(card);
    const host=card.closest('.autoCard')||card;
    if(host.dataset.retry==='1'){
      SESSION.retried[k]=result.ok?'right':'fail';
      resultBox(card,result.ok?'✓ 这次对了。回炉练习不改进度，按原计划复习。':'还是没想起来。这次不改进度，它会优先再出现。',result.ok);
      addNext(host);return Object.assign({},stateMap()[k]||{});
    }
    const newState=record(word,stage,result,item);markPlanDone(word,result.ok?(result.kind||'right'):'fail');if(message)resultBox(card,message,result.ok);else clearResult(card);
    if(!result.ok&&host.dataset.single!=='1'&&SESSION.retryQueue.indexOf(k)<0)SESSION.retryQueue.push(k);
    const prog=host.querySelector('.autoProgress');if(prog){prog.textContent=progressText(newState,Date.now(),true);prog.classList.add('after');}
    addNext(host);
    refreshMeta();refreshTag();return newState;
  }
  function failureHelp(card,word,item,newState,wrongAnswer){
    const box=card.querySelector('.autoRescue');if(!box)return;
    const streak=Number(newState&&newState.fail_streak||1),parts=[];
    parts.push('<div class="autoRescueTop"><span>答案</span><b>'+esc(word)+'</b></div>');
    if(item&&item.cn)parts.push('<div class="autoRescueRow"><span>意思</span><strong>'+esc(item.cn)+'</strong></div>');
    if(item&&item.root&&norm(item.root)!==norm(word)){
      parts.push('<div class="autoRescueRow"><span>词根</span><strong>'+esc(item.root)+(item.root_cn?' = '+esc(item.root_cn):'')+'</strong></div>');
    }else if(item&&item.root_cn&&norm(item.root_cn)!==norm(item.cn||'')){
      parts.push('<div class="autoRescueRow"><span>相关义</span><strong>'+esc(item.root_cn)+'</strong></div>');
    }
    const wrong=norm(wrongAnswer);
    if(wrong&&wrong!==norm(word)){
      const other=wordMap()[wrong];
      if(other&&other.cn)parts.push('<div class="autoRescueCompare"><span>你答的</span><b>'+esc(wrongAnswer)+'</b> = '+esc(other.cn)+'<br><span>目标词</span><b>'+esc(word)+'</b> = '+esc(item&&item.cn||'')+'</div>');
    }
    if(item&&item.example)parts.push('<div class="autoRescueExample"><span>例句</span>'+esc(item.example)+(item.example_cn?'<small>'+esc(item.example_cn)+'</small>':'')+'</div>');
    if(streak===2)parts.push('<div class="autoRescueNote">这个词已经连续 2 次没提取出来。先看清“意思 + 用法”，下次不要只认答案。</div>');
    else if(streak>=3)parts.push('<div class="autoRescueNote strong">顽固词 · 连续 '+streak+' 次没提取出来。系统会缩短再次训练的间隔。</div>');
    box.innerHTML=parts.join('');
  }
  // 2026-12-07 (user-approved): hide the answer word if the Chinese meaning quotes it (helper lives in home-learning-upgrade-v2.js).
  function promptCn(item,word){const cn=(item&&item.cn)||'',f=window.cnPromptWithoutWord;return typeof f==='function'?f(cn,word||(item&&item.word)):cn;}
  function renderStage1Typing(card,word,item,state){
    let start=0,firstInputAt=0;
    card.innerHTML+='<div class="autoRecallBox"><div class="autoRecallWord">'+esc(promptCn(item,word)||'看中文，想印尼语')+'</div><div class="autoRecallTip">尽量在 3–5 秒内想起答案；输入长短不作为主要判断。</div></div><div class="autoInputRow"><input class="autoAnswer" autocomplete="off" placeholder="输入印尼语"><button class="primary autoSubmit" type="button">确认</button><button class="secondary autoGiveUp" type="button">想不出</button></div><div class="autoResult"></div><div class="autoRescue"></div>';
    const input=card.querySelector('.autoAnswer');
    function begin(){if(!start)start=Date.now();}
    function recallMs(){return firstInputAt&&start?Math.max(0,firstInputAt-start):0;}
    input.addEventListener('focus',begin);
    input.addEventListener('input',function(){begin();if(!firstInputAt&&input.value.trim())firstInputAt=Date.now();clearResult(card);});
    function finishCorrect(){
      const ms=recallMs(),kind=ms>0&&ms<=5000?'direct':'slow';
      const msg=kind==='direct'?'✓ 一下就想起来了':'✓ 答对了；想到答案稍慢，但输入时长不影响升级，下一次进入语境补词';
      finishCard(card,word,1,{ok:true,kind:kind,recall_ms:ms},item,msg);
    }
    function submit(){if(card.dataset.done)return;begin();if(norm(input.value)!==norm(word)){resultBox(card,'还不对，再想一下；也可以点“想不出”。',false);return;}finishCorrect();}
    card.querySelector('.autoSubmit').onclick=submit;
    card.querySelector('.autoGiveUp').onclick=function(){if(card.dataset.done)return;begin();if(norm(input.value)===norm(word)){finishCorrect();return;}const wrong=input.value.trim(),newState=finishCard(card,word,1,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,wrong);};
  }
  function renderStage2Typing(card,word,item,state){
    const ctx=contextFor(word,item,state);
    const sentence=ctx.text||'请用 ______ 表达：「'+(promptCn(item,word)||'这个意思')+'」';
    card.innerHTML+='<div class="autoPrompt"><b>'+esc(sentence)+'</b><small>中文提示：'+esc(promptCn(item,word))+'。没有选项，先自己提取；需要时再逐级看提示。</small></div><div class="autoHintLine" data-level="0"></div><div class="autoInputRow"><input class="autoAnswer" autocomplete="off" placeholder="填入目标词"><button class="primary autoSubmit" type="button">确认</button><button class="secondary autoHint" type="button">提示</button></div><div class="autoResult"></div>';
    const input=card.querySelector('.autoAnswer'),hint=card.querySelector('.autoHintLine');
    card.querySelector('.autoHint').onclick=function(){let level=Number(hint.dataset.level||0)+1;hint.dataset.level=String(Math.min(level,3));if(level===1)hint.textContent='提示 1：'+word.slice(0,1)+'…';else if(level===2)hint.textContent='提示 2：'+word.slice(0,Math.min(3,word.length))+'…';else{hint.textContent='答案：'+word;this.disabled=true;let rescue=card.querySelector('.autoRescue');if(!rescue){rescue=document.createElement('div');rescue.className='autoRescue';card.appendChild(rescue);}failureHelp(card,word,item,Object.assign({},state,{fail_streak:Number(state&&state.fail_streak||0)}),'');}};
    function submit(){if(card.dataset.done)return;const good=norm(input.value)===norm(word);if(!good){resultBox(card,'还不对，可以继续想或点“提示”。',false);return;}const hints=Number(hint.dataset.level||0);finishCard(card,word,2,{ok:true,kind:hints?'hinted':'right',hints:hints},item,hints?'✓ 借助提示答出，暂时不升级，隔一段时间再测':'✓ 无提示完成，下一次进入主动表达');}
    input.addEventListener('input',function(){clearResult(card);});
    card.querySelector('.autoSubmit').onclick=submit;
  }
  // 2026-11-17: stages 1 and 2 are four-option choices (typing felt like a chore). Distractors are deliberately
  // confusable — same root, look-alike spelling, overlapping meaning — so choosing still trains discrimination.
  // 2026-11-30: no stage needs typing any more — stage 3 builds a sentence, stage 4 is think-then-choose on a clock.
  // Typing remains only as a fallback when a word has too few usable distractors.
  function cnParts(s){return String(s||'').replace(/[（(][^）)]*[）)]/g,'').split(/[；;，,、\/／]+/).map(function(x){return x.trim();}).filter(Boolean);}
  const CN_STOP=new Set('的了地得是在把被一个；，、（）()…/／ 和或等让使有'.split(''));
  function cnChars(s){const out=new Set();String(s||'').replace(/[（(][^）)]*[）)]/g,'').split('').forEach(function(c){if(/[一-鿿]/.test(c)&&!CN_STOP.has(c))out.add(c);});return out;}
  function lev(a,b){
    if(a===b)return 0;const m=a.length,n=b.length;if(!m||!n)return Math.max(m,n);
    let prev=new Array(n+1);for(let j=0;j<=n;j++)prev[j]=j;
    for(let i=1;i<=m;i++){const cur=[i];for(let j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=cur;}
    return prev[n];
  }
  function pickDistractors(word,item,n){
    const k=norm(word),map=wordMap(),taught=new Set(dailyWords().map(function(x){return norm(x.word);}));
    const tParts=new Set(cnParts(item&&item.cn)),tChars=cnChars(item&&item.cn),tRoot=norm(item&&item.root),tCount=k.split(/\s+/).length;
    function usable(x){
      if(!x||!x.word||!x.cn)return false;const w=norm(x.word);
      if(!w||w===k||norm(x.cn)===norm(item&&item.cn))return false;
      if(cnParts(x.cn).some(function(p){return tParts.has(p);}))return false; // would also be a correct answer
      return true;
    }
    let pool=Object.values(map).filter(usable);
    const taughtPool=pool.filter(function(x){return taught.has(norm(x.word));});
    if(taughtPool.length>=20)pool=taughtPool;
    const scored=pool.map(function(x){
      const w=norm(x.word),r=norm(x.root);let sc=0;
      if(tRoot&&(r===tRoot||w===tRoot||r===k))sc+=6;
      const d=lev(w,k),ml=Math.max(w.length,k.length);
      if(d<=2)sc+=5;else if(d<=3)sc+=3;else if(d/ml<=0.45)sc+=2;
      if(w.slice(0,3)===k.slice(0,3))sc+=2;if(w.slice(-3)===k.slice(-3))sc+=1;
      let shared=0;cnChars(x.cn).forEach(function(c){if(tChars.has(c))shared++;});sc+=Math.min(3,shared)*1.5;
      if(w.split(/\s+/).length===tCount)sc+=2;if(Math.abs(w.length-k.length)<=3)sc+=1;
      sc+=Math.random()*1.5;
      return {word:x.word,cn:x.cn,score:sc};
    }).sort(function(a,b){return b.score-a.score;});
    const out=[],seenCn=new Set();
    for(let i=0;i<scored.length&&out.length<n;i++){
      const x=scored[i],c=norm(x.cn);if(seenCn.has(c)||out.some(function(o){return norm(o.word)===norm(x.word);}))continue;
      seenCn.add(c);out.push(x);
    }
    return out;
  }
  function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));const t=a[i];a[i]=a[j];a[j]=t;}return a;}
  function choicesHtml(word,item){
    const ds=pickDistractors(word,item,3);if(ds.length<2)return '';
    const opts=shuffle([word].concat(ds.map(function(x){return x.word;})));
    return '<div class="autoChoices">'+opts.map(function(w){return '<button type="button" class="autoChoice" data-w="'+esc(w)+'">'+esc(w)+'</button>';}).join('')+'</div><div class="autoChoiceFoot"><button class="secondary autoGiveUp" type="button">不知道</button></div><div class="autoResult"></div><div class="autoRescue"></div>';
  }
  function wireChoices(card,word,item,onRight,onWrong){
    card.querySelectorAll('.autoChoice').forEach(function(btn){
      btn.onclick=function(){
        if(card.dataset.done)return;const picked=btn.dataset.w,good=norm(picked)===norm(word);
        card.querySelectorAll('.autoChoice').forEach(function(b){if(norm(b.dataset.w)===norm(word))b.classList.add('right');});
        if(good)onRight();else{btn.classList.add('wrong');onWrong(picked);}
      };
    });
    card.querySelector('.autoGiveUp').onclick=function(){
      if(card.dataset.done)return;
      card.querySelectorAll('.autoChoice').forEach(function(b){if(norm(b.dataset.w)===norm(word))b.classList.add('right');});
      onWrong('');
    };
  }
  function cleanCn(s){return String(s||'').replace(/（[^）]*[A-Za-z=][^）]*）/g,'').replace(/\([^)]*[A-Za-z=][^)]*\)/g,'').trim();}
  function renderStage1(card,word,item,state){
    const opts=choicesHtml(word,item);if(!opts)return renderStage1Typing(card,word,item,state);
    card.innerHTML+='<div class="autoRecallBox"><div class="autoRecallWord">'+esc(promptCn(item,word)||'看中文，想印尼语')+'</div><div class="autoRecallTip">先在心里说出印尼语，再点选项；5 秒内选对算“秒答”，熟词直接跳到第 3 关。</div></div><div class="autoClock" style="--d:5000ms"><i></i></div>'+opts;
    let start=0;const host=card.closest('.autoCard')||card;
    function begin(){if(!start){start=Date.now();startClock(card);}}
    if('IntersectionObserver' in window){const io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){begin();io.disconnect();}});},{threshold:0.6});io.observe(host);}else begin();
    host.addEventListener('pointerenter',begin,{once:true});
    wireChoices(card,word,item,function(){
      const ms=start?Math.max(0,Date.now()-start):0,kind=ms>0&&ms<=5000?'direct':'slow';
      finishCard(card,word,1,{ok:true,kind:kind,recall_ms:ms},item,kind==='direct'?'✓ 秒答（'+(ms/1000).toFixed(1)+' 秒）· 熟词快车道：下次直接拼句子':'✓ 选对了，稍慢一点；下次到期进入句子选词');
    },function(picked){const newState=finishCard(card,word,1,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,picked);});
  }
  // Stage 2 (2026-11-30): when the blanked sentence is the word's own example, show the whole sentence's Chinese
  // instead of the word's meaning, so the choice needs reading the sentence rather than repeating stage 1.
  function renderStage2(card,word,item,state){
    const ctx=contextFor(word,item,state);
    const opts=choicesHtml(word,item);if(!opts)return renderStage2Typing(card,word,item,state);
    const sentence=ctx.text||'请用 ______ 表达：「'+(promptCn(item,word)||'这个意思')+'」';
    const ex=examplesFor(item),useCn=!!(ctx.text&&item.example_cn&&ex[ctx.index]===String(item.example||'').trim()&&cleanCn(item.example_cn));
    const help=useCn?'<span class="autoSentCn">'+esc(cleanCn(item.example_cn))+'</span>读懂整句，再选一个放进空格。':'中文提示：'+esc(promptCn(item,word))+'。从下面选一个放进空格。';
    card.innerHTML+='<div class="autoPrompt"><b>'+esc(sentence)+'</b><small>'+help+'</small></div>'+opts;
    wireChoices(card,word,item,function(){
      finishCard(card,word,2,{ok:true,kind:'right',hints:0},item,'✓ 选对了，下一次进入拼句子');
    },function(picked){const newState=finishCard(card,word,2,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,picked);});
  }
  // Stage 3 (2026-11-30): build the word's example sentence from shuffled chunks plus one unused word.
  // Machine-graded; the first wrong check shows where it goes wrong and allows one more try (that pass is “hinted”).
  const TRAPS=['sudah','akan','tidak','dari','ke','yang','juga','lagi','untuk','dengan','belum','masih'];
  function buildSentence(item){
    const s=String(item&&item.example||'').trim(),cn=cleanCn(item&&item.example_cn);
    if(!s||!cn)return null;
    const toks=s.split(/\s+/).filter(Boolean);if(toks.length<3||toks.length>16)return null;
    while(toks.length>8){let best=0,bl=Infinity;for(let i=0;i<toks.length-1;i++){const l=toks[i].length+toks[i+1].length;if(l<bl){bl=l;best=i;}}toks.splice(best,2,toks[best]+' '+toks[best+1]);}
    const low=new Set(s.toLowerCase().replace(/[.,!?;:"'()…-]/g,' ').split(/\s+/));
    const trap=shuffle(TRAPS.slice()).find(function(t){return !low.has(t);})||'';
    return {cn:cn,toks:toks,trap:trap};
  }
  function renderStage3(card,word,item,state){
    const b=buildSentence(item);if(!b)return renderStage3Choice(card,word,item,state);
    const all=b.toks.concat(b.trap?[b.trap]:[]),pool=shuffle(all.map(function(w,i){return {w:w,i:i};}));
    card.innerHTML+='<div class="autoRecallBox"><div class="autoRecallWord autoBuildCn">'+esc(b.cn)+'</div><div class="autoRecallTip">按顺序点出印尼语'+(b.trap?'，里面混了一个用不上的词':'')+'。点上面已选的词可以拿回来。</div></div><div class="autoSlot"></div><div class="autoBank">'+
      pool.map(function(x){return '<button type="button" class="autoTok" data-i="'+x.i+'">'+esc(x.w)+'</button>';}).join('')+
      '</div><div class="autoInputRow autoBuildRow"><button class="secondary autoGiveUp" type="button">不知道</button><button class="secondary autoClear" type="button">清空</button><button class="primary autoSubmit" type="button">检查</button></div><div class="autoResult"></div><div class="autoRescue"></div>';
    const slot=card.querySelector('.autoSlot'),bank=card.querySelector('.autoBank');let tries=0;
    function unmark(){slot.querySelectorAll('.autoTok').forEach(function(x){x.classList.remove('bad','good');});clearResult(card);}
    bank.querySelectorAll('.autoTok').forEach(function(btn){btn.onclick=function(){
      if(card.dataset.done||btn.classList.contains('used'))return;btn.classList.add('used');unmark();
      const c=document.createElement('button');c.type='button';c.className='autoTok';c.textContent=btn.textContent;c.dataset.i=btn.dataset.i;
      c.onclick=function(){if(card.dataset.done)return;c.remove();btn.classList.remove('used');unmark();};slot.appendChild(c);
    };});
    card.querySelector('.autoClear').onclick=function(){if(card.dataset.done)return;slot.innerHTML='';bank.querySelectorAll('.autoTok').forEach(function(x){x.classList.remove('used');});clearResult(card);};
    function fail(){const newState=finishCard(card,word,3,{ok:false,kind:'fail'},item,'没拼出来，先看一下正确的句子。');failureHelp(card,word,item,newState,'');}
    card.querySelector('.autoGiveUp').onclick=function(){if(!card.dataset.done)fail();};
    card.querySelector('.autoSubmit').onclick=function(){
      if(card.dataset.done)return;const chips=Array.from(slot.querySelectorAll('.autoTok'));if(!chips.length){resultBox(card,'先点下面的词拼句子。',false);return;}
      const got=chips.map(function(x){return all[Number(x.dataset.i)];});let bad=-1;
      for(let i=0;i<Math.max(got.length,b.toks.length);i++){if(got[i]!==b.toks[i]){bad=i;break;}}
      if(bad<0){chips.forEach(function(x){x.classList.add('good');});finishCard(card,word,3,{ok:true,kind:tries?'hinted':'right'},item,tries?'✓ 第二次拼对了。明天再拼一次，暂不升级':'✓ 拼对了，下一次进入“先想再选”');return;}
      tries++;chips.forEach(function(x,i){x.classList.toggle('good',i<bad);x.classList.toggle('bad',i>=bad);});
      if(tries<2)resultBox(card,bad>=chips.length?'前面都对，但句子还没拼完。':'前 '+bad+' 块对了，从第 '+(bad+1)+' 块开始不对。点红色的拿回来，再试一次。',false);else fail();
    };
  }
  function renderStage3Choice(card,word,item,state){
    const opts=choicesHtml(word,item);if(!opts)return renderStage4Typing(card,word,item,state,3);
    const ctx=contextFor(word,item,state),sentence=ctx.text||'请用 ______ 表达：「'+(promptCn(item,word)||'这个意思')+'」';
    card.innerHTML+='<div class="autoPrompt"><b>'+esc(sentence)+'</b><small>中文提示：'+esc(promptCn(item,word))+'。这个词没有可拼的例句，先用选词代替。</small></div>'+opts;
    wireChoices(card,word,item,function(){finishCard(card,word,3,{ok:true,kind:'right'},item,'✓ 选对了，下一次进入“先想再选”');},
      function(picked){const newState=finishCard(card,word,3,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,picked);});
  }
  // Stage 4 (2026-11-30): think first, then reveal four options with a 3-second clock. Right within 3 s = 记得
  // (a cross-day verification); right but slower = 模糊 (“hinted”, stays at stage 4, no streak); wrong = 忘了.
  function renderStage4(card,word,item,state){
    const opts=choicesHtml(word,item);if(!opts)return renderStage4Typing(card,word,item,state,4);
    card.innerHTML+='<div class="autoRecallBox"><div class="autoRecallWord">'+esc(promptCn(item,word))+'</div><div class="autoRecallTip">先在心里把印尼语说出来，想好了再出选项。出选项后 3 秒内选对算“记得”。</div></div>'+
      '<div class="autoInputRow autoGate"><button class="primary autoReady" type="button">想好了，出选项</button><button class="secondary autoNoIdea" type="button">想不起来</button></div><div class="autoGated" hidden><div class="autoClock" style="--d:3000ms"><i></i></div>'+opts+'</div>';
    let start=0;const gated=card.querySelector('.autoGated');
    function reveal(){const g=card.querySelector('.autoGate');if(g)g.remove();gated.hidden=false;}
    card.querySelector('.autoReady').onclick=function(){if(card.dataset.done)return;reveal();start=Date.now();startClock(card);};
    function wrong(picked){const newState=finishCard(card,word,4,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,picked);}
    card.querySelector('.autoNoIdea').onclick=function(){if(card.dataset.done)return;reveal();card.querySelectorAll('.autoChoice').forEach(function(b){if(norm(b.dataset.w)===norm(word))b.classList.add('right');});wrong('');};
    wireChoices(card,word,item,function(){
      const ms=start?Date.now()-start:0,sec=(ms/1000).toFixed(1);
      if(ms<=3000)finishCard(card,word,4,{ok:true,kind:'right'},item,'✓ 记得（'+sec+' 秒）· 隔天验证 +1');
      else finishCard(card,word,4,{ok:true,kind:'hinted'},item,'选对了，但用了 '+sec+' 秒，算“模糊”：明天再验证一次，这次不计入隔天验证。');
    },wrong);
  }
  function renderStage4Typing(card,word,item,state,stage){
    const ctx=contextFor(word,item,state),prompt=ctx.text||('中文：'+(item.cn||''));
    card.innerHTML+='<div class="autoPrompt"><b>'+esc(prompt)+'</b><small>这个词暂时凑不出选项，请自己输入印尼语。</small></div><div class="autoInputRow"><input class="autoAnswer" autocomplete="off" placeholder="输入印尼语"><button class="primary autoSubmit" type="button">确认</button><button class="secondary autoGiveUp" type="button">想不出</button></div><div class="autoResult"></div><div class="autoRescue"></div>';
    const input=card.querySelector('.autoAnswer');
    function submit(){if(card.dataset.done)return;const good=norm(input.value)===norm(word);if(!good){resultBox(card,'还不对。想不出来就点“想不出”，系统会重新提高这个词的优先级。',false);return;}finishCard(card,word,stage,{ok:true,kind:'right'},item,'✓ 答对了');}
    input.addEventListener('input',function(){clearResult(card);});
    card.querySelector('.autoSubmit').onclick=submit;card.querySelector('.autoGiveUp').onclick=function(){if(card.dataset.done)return;if(norm(input.value)===norm(word)){submit();return;}const wrong=input.value.trim(),newState=finishCard(card,word,stage,{ok:false,kind:'fail'},item,'');failureHelp(card,word,item,newState,wrong);};
  }
  function ensurePage(){
    if(document.getElementById('automationTraining'))return;
    const app=document.querySelector('.app');if(!app)return;
    const sec=document.createElement('section');sec.id='automationTraining';sec.className='page';
    sec.innerHTML='<button class="back" onclick="go(\'home\')">← 返回首页</button><div class="card"><div class="sectionHead"><div><h2>自动训练</h2><div class="muted">把“看着眼熟”练成“需要时能主动说出来”。</div></div><span class="pill" id="automationTrainingMeta"></span></div><div id="automationTrainingBody"></div></div>';
    app.appendChild(sec);
    if(typeof window.installSiteNavBars==='function')window.installSiteNavBars();
  }
  function refreshMeta(){
    const meta=document.getElementById('automationTrainingMeta');if(!meta)return;
    const plan=loadPlan(),total=Array.isArray(plan.words)?plan.words.length:0,done=plan.results?Object.keys(plan.results).length:0;
    const stats=window.VocabStudyCoach&&window.VocabStudyCoach.statistics('auto');
    // Entering by a single word (openWord) can run before today's round exists; then show only the due count.
    const parts=[];if(total&&plan.date===today())parts.push('本轮 '+done+'/'+total);if(stats)parts.push('还要复习 '+stats.due);
    meta.textContent=parts.join(' · ');
  }
  // 2026-11-30: one card at a time with a progress rail. Order: today's unanswered plan words, then practice retries
  // of words missed this round, then a summary. Answers are still persisted in the plan, so a refresh resumes.
  function cardHtml(p,i,item,st,retry){
    return '<div class="autoCard" data-word="'+esc(p.word)+'" data-stage="'+p.stage+'"'+(retry?' data-retry="1"':'')+'><div class="autoHead"><div><span class="autoNo">'+(i+1)+'</span><b>'+esc(stageName(p.stage))+'</b></div><small>'+esc(retry?'回炉 · 刚才没答对，再练一次（不改进度）':reasonText(p.reasons))+'</small></div><div class="autoProgress">'+esc(progressText(st,Date.now(),false))+'</div><div class="autoTask"></div></div>';
  }
  function renderTask(task,stage,word,item,st){if(stage===1)renderStage1(task,word,item,st);else if(stage===2)renderStage2(task,word,item,st);else if(stage===3)renderStage3(task,word,item,st);else renderStage4(task,word,item,st);}
  function summaryHtml(queue,done,states){
    let right=0,ups=0,mastered=0;const stubborn=[];
    const rows=queue.map(function(p){
      const k=norm(p.word),r=done[k],st=states[k]||{},res=r&&r.result||'',now=Number(st.stage)||1;let txt,cls;
      if(res==='fail'){txt='没通过 · 回到阶段 '+now;cls='down';}
      else if(p.stage===4&&st.status==='stable'){txt='已掌握';cls='master';mastered++;}
      else if(res==='hinted'){txt=p.stage===4?'模糊 · 明天再验证':'留在阶段 '+now;cls='stay';}
      else if(now>p.stage){txt='阶段 '+p.stage+' → '+now+(now-p.stage>1?'（快车道）':'');cls='up';ups++;}
      else{txt=p.stage===4?'隔天验证 '+(Number(st.verify_streak)||0)+'/'+(st.fast_track?2:3):'阶段 '+now;cls='up';ups++;}
      if(res&&res!=='fail'&&res!=='hinted')right++;
      if(SESSION.retried[k]==='fail'||Number(st.fail_streak||0)>=2)stubborn.push(p.word);
      const rt=SESSION.retried[k];
      return '<li><span><b>'+esc(p.word)+'</b>'+(rt?'<small> · 回炉'+(rt==='right'?'已对':'仍错')+'</small>':'')+'</span><span class="autoSum'+cls+'">'+esc(txt)+'</span></li>';
    }).join('');
    const stats=window.VocabStudyCoach&&window.VocabStudyCoach.statistics('auto'),due=stats?Number(stats.due)||0:0;
    return '<div class="autoSummary"><div class="autoSumScore">'+right+' / '+queue.length+'</div><div class="autoSumNote">第一次就答对 · 本轮结果今天已记录</div>'+
      '<div class="autoSumStats"><div><b>'+ups+'</b>个词升关</div><div><b>'+mastered+'</b>个词掌握</div><div><b>'+Object.keys(SESSION.retried).length+'</b>道回炉题</div></div>'+
      '<ul class="autoSumList">'+rows+'</ul>'+
      (stubborn.length?'<div class="autoSumWarn">顽固词：'+stubborn.map(esc).join('、')+'。会缩短间隔优先再出现。</div>':'')+
      '<div class="autoNextRow">'+(due?'<button class="primary" type="button" id="autoRebuildPlan">继续到期训练（还有 '+due+' 个）→</button>':'<span class="autoSumNote">今天到期的词都练完了。</span>')+'</div></div>';
  }
  function render(){
    ensurePage();const body=document.getElementById('automationTrainingBody');if(!body)return;
    const plan=buildPlan(false),map=wordMap(),states=stateMap();if(!window.VocabStudyCoach)releaseDueRetries(plan,states);
    if(SESSION.plan!==plan.generated_at)SESSION={plan:plan.generated_at,retryQueue:[],retried:{}};
    const done=plan.results||{},coach=window.VocabStudyCoach;
    refreshMeta();
    let html='<div class="autoIntro"><b>一题接一题，全程点选。</b><span>每轮最多 8 个词；第 1 关 5 秒内选对的熟词直接跳到第 3 关。答错的词在本轮最后再练一次，不改进度。</span></div>';
    html+='<div class="autoStages"><span>1 看中文选词</span><span>2 句子选词</span><span>3 点词拼句子</span><span>4 先想再选</span></div>';
    if(!plan.words||!plan.words.length){html+='<div class="empty"><b>当前没有可练的主动词。</b><div style="margin-top:8px">所有该复习的“看中文说”训练已完成；其余词仍按原定日期再练。</div></div>';body.innerHTML=html;return;}
    // Words answered today stay in the round; unanswered ones are kept only while still due (今天已记录 / cooldown rule).
    const queue=plan.words.filter(function(p){const word=p.word;return !!done[norm(word)]||!coach||coach.eligible(word,Date.now(),'auto');});
    let cur=queue.find(function(p){return !done[norm(p.word)];}),retry=false;
    if(!cur){const rk=SESSION.retryQueue.find(function(k){return !SESSION.retried[k];});if(rk){cur=queue.find(function(p){return norm(p.word)===rk;})||null;retry=!!cur;if(!cur)SESSION.retried[rk]='skip';}}
    const total=queue.length+SESSION.retryQueue.length,pos=queue.filter(function(p){return done[norm(p.word)];}).length+Object.keys(SESSION.retried).length;
    html+='<div class="autoRail"><i style="width:'+(total?Math.round(Math.min(pos,total)/total*100):100)+'%"></i></div><div class="autoRailTxt"><span>'+(cur?'第 '+(pos+1)+' / '+total+' 题':'本轮完成')+'</span><span>'+(retry?'回炉练习':'')+'</span></div>';
    if(!cur){html+=summaryHtml(queue,done,states);body.innerHTML=html;const rb=body.querySelector('#autoRebuildPlan');if(rb)rb.onclick=rebuildPlan;return;}
    const item=map[norm(cur.word)]||{word:cur.word,cn:''},st=states[norm(cur.word)]||{};
    html+=cardHtml(cur,pos,item,st,retry);body.innerHTML=html;
    renderTask(body.querySelector('.autoTask'),Math.max(1,Math.min(4,Number(cur.stage)||1)),cur.word,item,st);
  }
  function openWord(word){
    const k=norm(word),taught=new Set(dailyWords().map(x=>norm(x.word))),coach=window.VocabStudyCoach;
    if(!taught.has(k))return false;
    ensurePage();if(typeof window.go==='function')window.go('automationTraining');
    refreshMeta();
    const body=document.getElementById('automationTrainingBody');if(!body)return false;
    const detail=coach?coach.status('auto',k):null;
    if(detail&&!detail.ready){
      const when=Number.isFinite(detail.due_at)?new Date(detail.due_at).toLocaleString('zh-CN',{timeZone:'Asia/Jakarta',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'暂无普通训练安排';
      body.innerHTML='<div class="autoIntro"><b>这一个词还在冷却</b><span>下一次验证时间（雅加达）：'+esc(when)+'。不因为反复点击就增加无效复习。'+esc(progressText(stateMap()[k],Date.now(),false))+'。</span></div>';return true;
    }
    const item=wordMap()[k]||dailyWords().find(x=>norm(x.word)===k)||{word:k,cn:''};
    const st=stateMap()[k]||{},stage=detail?detail.stage:Math.max(1,Math.min(4,Number(st.stage)||1));
    body.innerHTML='<div class="autoIntro"><b>指定词训练 · '+esc(item.word)+'</b><span>从画像直接进入这个词，不会重新抽随机题。完成后本机画像立即更新。</span><button class="secondary" type="button" id="autoBackToPlan">返回今日训练</button></div><div class="autoCard" data-single="1" data-word="'+esc(item.word)+'"><div class="autoHead"><b>'+esc(stageName(stage))+'</b><small>'+esc(detail&&detail.note||'针对性训练')+'</small></div><div class="autoProgress">'+esc(progressText(st,Date.now(),false))+'</div><div class="autoTask"></div></div>';
    body.querySelector('#autoBackToPlan').onclick=render;
    const task=body.querySelector('.autoTask');
    renderTask(task,stage,item.word,item,st);
    return true;
  }
  function dueCount(){const coach=window.VocabStudyCoach;if(coach)return coach.statistics('auto').due;const p=loadPlan();return p.date===today()&&Array.isArray(p.words)?p.words.filter(x=>!(p.results||{})[norm(x.word)]).length:Math.min(MAX_DAILY,candidateList().length);}
  function refreshTag(){const tag=document.getElementById('automationTag');if(tag){const n=dueCount();tag.textContent=n?n+' 个待训练':'暂无该复习的词';}}
  function open(){ensurePage();if(typeof window.go==='function')window.go('automationTraining');render();}
  function openWithBanks(word){ensurePage();if(window.SiteResources)return window.SiteResources.enterWithBanks('automationTraining','automationTrainingBody',()=>word===undefined?render():openWord(word),'自动训练');return word===undefined?open():openWord(word);}
  function rebuildPlan(){buildPlan(true);render();refreshTag();}
  function style(){
    if(document.getElementById('automationTrainingStyle'))return;
    const s=document.createElement('style');s.id='automationTrainingStyle';s.textContent='.autoChoices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:12px}.autoChoice{border:1px solid #d9dfea;background:#fff;border-radius:12px;padding:13px 12px;font-size:17px;font-weight:700;color:#1f2937;cursor:pointer;text-align:center;transition:background .15s,border-color .15s}.autoChoice:hover:not(:disabled){border-color:#3a5bd9;background:#f3f6ff}.autoChoice.right{background:#e8f6ec;border-color:#3b9b5a;color:#17652d}.autoChoice.wrong{background:#fdecea;border-color:#d0574c;color:#9d2f28}.autoChoice:disabled{cursor:default;opacity:1}.autoChoiceFoot{display:flex;justify-content:flex-end;margin-top:9px}@media(max-width:520px){.autoChoices{grid-template-columns:1fr}}.autoProgress{margin:-4px 0 10px;font-size:13px;color:#5b6475;background:#f6f7fb;border-radius:8px;padding:5px 9px;display:inline-block}.autoProgress.after{background:#eef6ff;color:#1e4f9a}.autoIntro{display:grid;grid-template-columns:1fr auto;gap:6px 12px;align-items:center;background:#f8f6ff;border:1px solid #e4def5;border-radius:14px;padding:14px 15px}.autoIntro>b{font-size:16px}.autoIntro>span{grid-column:1/2;color:#667085;font-size:13px;line-height:1.6}.autoIntro>button{grid-column:2;grid-row:1/3}.autoStages{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:13px 0}.autoStages span{background:#fff;border:1px solid #e2e6ee;border-radius:10px;padding:9px 8px;text-align:center;font-size:12px;font-weight:800;color:#596579}.autoList{display:grid;gap:11px}.autoCard{border:1px solid #e1e6ef;border-radius:15px;background:#fff;padding:14px}.autoHead{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:11px}.autoHead>div{display:flex;align-items:center;gap:8px}.autoNo{display:inline-flex;width:25px;height:25px;border-radius:8px;background:#eee9ff;color:#6549a3;align-items:center;justify-content:center;font-size:12px;font-weight:900}.autoHead small{color:#7a8493;text-align:right}.autoPrompt{background:#f8faff;border-radius:12px;padding:13px 14px;line-height:1.65}.autoPrompt b{display:block;font-size:17px}.autoPrompt small{display:block;color:#667085;margin-top:4px}.autoRecallBox{padding:4px 0 2px}.autoRecallWord{display:inline-block;background:#fff4cf;border:1px solid #f2df96;border-radius:12px;padding:10px 14px;font-size:22px;line-height:1.35;font-weight:900;color:#1f2937;letter-spacing:.01em}.autoRecallTip{margin-top:8px;color:#98a2b3;font-size:12px;line-height:1.45}.autoCard[data-stage="1"] .autoHead b{font-size:15px;font-weight:800;color:#667085}.autoCard[data-stage="1"] .autoHead{margin-bottom:8px}.autoInputRow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.autoInputRow input,.autoSentence{border:1px solid #dfe4ec;border-radius:10px;padding:10px 11px;background:#fff}.autoInputRow input{flex:1;min-width:180px}.autoSentence{width:100%;resize:vertical}.autoHintLine{min-height:23px;color:#6b4fa4;font-weight:800;font-size:13px;margin-top:8px}.autoResult{min-height:22px;font-size:13px;margin-top:8px;color:#64748b}.autoResult.ok{color:#17652d}.autoResult.bad{color:#9d2f28}.autoRescue{margin-top:10px}.autoRescue:empty{display:none}.autoRescueTop{display:flex;align-items:center;gap:10px;background:#fff8df;border:1px solid #f1df9b;border-radius:12px;padding:10px 12px}.autoRescueTop span,.autoRescueRow span,.autoRescueExample>span,.autoRescueCompare span{font-size:11px;font-weight:800;color:#8a6d1d;margin-right:8px}.autoRescueTop b{font-size:20px;color:#1f2937}.autoRescueRow{padding:8px 12px 0;font-size:13px;color:#475467}.autoRescueRow strong{color:#1f2937}.autoRescueExample{margin-top:8px;background:#f8faff;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.55;color:#344054}.autoRescueExample small{display:block;margin-top:3px;color:#7a8493}.autoRescueCompare{margin-top:8px;border-left:3px solid #d8cdf8;background:#faf8ff;border-radius:8px;padding:9px 11px;font-size:13px;line-height:1.6;color:#475467}.autoRescueCompare b{color:#2d3748}.autoRescueNote{margin-top:8px;font-size:12px;color:#667085;padding:7px 10px;background:#f7f8fa;border-radius:8px}.autoRescueNote.strong{color:#7a4b00;background:#fff4e5}.autoDone{background:#f3faf5;color:#287341;border-radius:10px;padding:11px 12px;font-size:13px}.autoSample{font-size:13px;color:#667085;margin-top:8px}.autoCard[data-done="1"]{opacity:.72}#automationTraining .sectionHead{flex-wrap:wrap;gap:8px}#automationTrainingMeta{white-space:nowrap}.autoRail{height:8px;border-radius:99px;background:#ece9f5;overflow:hidden;margin:14px 0 5px}.autoRail i{display:block;height:100%;background:#6549a3;border-radius:99px;transition:width .3s}.autoRailTxt{display:flex;justify-content:space-between;font-size:13px;color:#667085;margin-bottom:10px}.autoCard[data-retry="1"]{border-color:#f1df9b;background:#fffdf5}.autoClock{height:4px;border-radius:99px;background:#e9edf3;overflow:hidden;margin:12px 0 0}.autoClock i{display:block;height:100%;width:100%;background:#6549a3;transform-origin:left}.autoClock.run i{animation:autoShrink var(--d) linear forwards}@keyframes autoShrink{to{transform:scaleX(0)}}.autoSentCn{display:block;color:#344054;font-size:15px;margin-bottom:3px}.autoBuildCn{font-size:18px}.autoSlot{min-height:56px;border:2px dashed #dfe4ec;border-radius:12px;padding:8px;display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}.autoSlot:empty::before{content:"点下面的词，按顺序拼出句子";color:#98a2b3;font-size:13px;padding-left:4px}.autoBank{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.autoTok{border:1px solid #d9dfea;background:#fff;border-radius:10px;padding:7px 12px;min-height:40px;font-size:16px;font-weight:700;color:#1f2937;cursor:pointer}.autoTok.used{visibility:hidden}.autoTok.good{background:#e8f6ec;border-color:#3b9b5a;color:#17652d}.autoTok.bad{background:#fdecea;border-color:#d0574c;color:#9d2f28}.autoTok:disabled{cursor:default;opacity:1}.autoBuildRow{justify-content:flex-end}.autoGate{margin-top:12px}.autoNextRow{display:flex;justify-content:flex-end;align-items:center;margin-top:12px}.autoNextRow .primary{min-height:44px}.autoSumScore{font-size:44px;font-weight:900;line-height:1;color:#6549a3;margin-top:6px}.autoSumNote{color:#667085;font-size:13px;margin-top:4px}.autoSumStats{display:flex;gap:18px;flex-wrap:wrap;margin:12px 0 4px;color:#667085;font-size:13px}.autoSumStats b{display:block;font-size:20px;color:#1f2937}.autoSumList{list-style:none;padding:0;margin:10px 0 0}.autoSumList li{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid #eef0f4;font-size:15px}.autoSumList small{color:#98a2b3}.autoSumList li>span:last-child{white-space:nowrap;font-size:13px;font-weight:800}.autoSumup{color:#17652d}.autoSumdown{color:#9d2f28}.autoSumstay{color:#667085}.autoSummaster{color:#6549a3}.autoSumWarn{margin-top:10px;background:#fdecea;color:#9d2f28;border-radius:10px;padding:9px 12px;font-size:13px}@media(prefers-reduced-motion:reduce){.autoRail i{transition:none}}@media(max-width:700px){.autoIntro{grid-template-columns:1fr}.autoIntro>span,.autoIntro>button{grid-column:1;grid-row:auto}.autoStages{display:none}.autoHead{align-items:flex-start;flex-direction:column}.autoHead small{text-align:left}}';document.head.appendChild(s);
  }
  window.openAutomationTraining=()=>openWithBanks();
  window.AutomationTraining={open:window.openAutomationTraining,openWord:word=>openWithBanks(word),render:render,rebuildPlan:rebuildPlan,refreshTag:refreshTag,candidates:candidateList,progressText:progressText,pickDistractors:pickDistractors};
  window.openAutomationTrainingWord=word=>openWithBanks(word);
  window.addEventListener('quick-practice-updated',function(){refreshTag();});
  window.addEventListener('weak-pool-changed',function(){refreshTag();});
  window.addEventListener('listening-weakness-updated',function(){
    refreshTag();
    const page=document.getElementById('automationTraining');
    if(page&&page.classList.contains('active')&&(!window.SiteResources||window.SiteResources.banksReady()))render();
  });
  ensurePage();
  style();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(refreshTag,250);},{once:true});else setTimeout(refreshTag,250);
  setTimeout(function(){try{backfillStable();}catch(e){}},1500);
})();