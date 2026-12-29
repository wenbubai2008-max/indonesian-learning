(function(){
  const cnPromptWithoutWord=window.cnPromptWithoutWord;
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function norm(s){return String(s||'').trim().toLowerCase();}
  function shuffle(a){return a.slice().sort(function(){return Math.random()-0.5;});}
  function weakPool(){return window.WeaknessPool||null;}
  function setupHome(){
    var tag=document.getElementById('vocabTag');
    if(!tag)return;
    var count=(window.DAILY_VOCAB_DB||[]).length||0;
    if(window.VocabController&&typeof window.VocabController.updateStats==='function')window.VocabController.updateStats(); // the controller owns this label once loaded
    else if(count)tag.textContent=count+' 个词';
  }
  function ensurePage(id,title,bodyId){if(document.getElementById(id))return;var app=document.querySelector('.app');if(!app)return;var sec=document.createElement('section');sec.id=id;sec.className='page';sec.innerHTML='<button class="back" onclick="go(\'home\')">← 返回首页</button><div class="card"><div class="sectionHead"><h2>'+title+'</h2><span class="pill" id="'+id+'Meta"></span></div><div id="'+bodyId+'"></div></div>';app.appendChild(sec);}
  function setupPages(){ensurePage('quickPractice','快速练习','quickPracticeBody');ensurePage('weakness','弱项强化','weaknessBody');ensurePage('extensive','泛读','extensiveBody');}
  function allSources(){return [].concat(window.DAILY_VOCAB_DB||[],window.UNFAMILIAR_VOCAB_DB||[]);}
  function wordMap(){var m={};allSources().forEach(function(x){if(!x||!x.word)return;var k=norm(x.word),old=m[k]||{};m[k]=Object.assign({},old,x);if(!m[k].cn&&old.cn)m[k].cn=old.cn;if(!m[k].example){m[k].example=x.example||((x.contexts||[]).slice(-1)[0])||old.example||'';}if(!m[k].example_cn)m[k].example_cn=x.example_cn||old.example_cn||'';});return m;}
  function practiceState(){try{return JSON.parse(localStorage.getItem('indo_quick_practice_state')||'{}');}catch(e){return {};}}
  function savePracticeState(s){localStorage.setItem('indo_quick_practice_state',JSON.stringify(s));}
  // 2026-10-15: show where the word stands on the cross-day ladder (2/7/30/90/180 days, one count per Jakarta day,
  // 3 passes = visual recognition stable). Text only: levels and due dates come from VocabStudyCoach.markAnswer.
  function jktDay(t){var m={};new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(t)).forEach(function(x){m[x.type]=x.value;});return m.year+'-'+m.month+'-'+m.day;}
  function mdLabel(d){var a=String(d).split('-');return a.length===3?Number(a[1])+'月'+Number(a[2])+'日':'';}
  function dayDiff(a,b){var x=Date.parse(a+'T00:00:00Z'),y=Date.parse(b+'T00:00:00Z');return Number.isFinite(x)&&Number.isFinite(y)?Math.round((y-x)/86400000):null;}
  function quickResultText(ok,ans,prev,p,now){
    try{
      var today=jktDay(now),level=Number(p.review_level||0),due=Number(p.review_due||0);
      var dueDay=due?jktDay(due):'',gap=dueDay?dayDiff(today,dueDay):null;
      var next=dueDay?(dueDay.slice(0,4)!==today.slice(0,4)?dueDay.slice(0,4)+'年':'')+mdLabel(dueDay)+(gap>0?'（'+gap+' 天后）':''):'';
      if(prev.countedToday){
        return ok?'答对了。今天已经记过一次（第 '+level+' 次），同一天重复答对不再计数。'+(next?'下次验证：'+next+'。':'')
          :'正确答案：'+ans+'。今天已经记过一次（第 '+level+' 次），这次答错不改变进度。'+(next?'下次验证：'+next+'。':'');
      }
      if(!ok)return prev.level>0?'正确答案：'+ans+'。连续验证中断（原来已到第 '+prev.level+' 次），明天重新从第 1 次开始。'
        :'正确答案：'+ans+'。已记入错题，明天重新验证。';
      var first=p.review_first_day||'',n=first?dayDiff(first,today):null,dayNo=n!=null&&n>=0?n+1:null;
      if(level===1)return '答对了。第 1 次验证通过（共需 3 次）。'+(next?'下次验证：'+next+'。':'');
      if(level===2)return '答对了。第 2 次验证通过'+(dayNo?'，距第一次答对第 '+dayNo+' 天':'')+'。'+(next?'下次验证：'+next+'。':'');
      if(level===3)return '答对了。第 3 次验证通过，看词认意思已稳定'+(dayNo?'（从 '+mdLabel(first)+' 开始，共 '+dayNo+' 天）':'')+'。'+(next?'下次抽查：'+next+'。':'');
      if(level>=4)return '答对了。'+(level===5&&prev.level===5?'已连续验证 5 次以上':'第 '+level+' 次验证通过')+'，已稳定。'+(next?'下次抽查：'+next+'。':'');
    }catch(e){}
    return ok?'答对了。已记录这次看词认意思的结果，按自身复习周期再次验证。':'正确答案：'+ans+'。已记录识别错题，次日重新验证，并向弱项池提供信号。';
  }
  function localUnknown(){try{return JSON.parse(localStorage.getItem('indo_unknown_words')||'{}');}catch(e){return {};}}
  function mem(){try{return JSON.parse(localStorage.getItem('indo_mem')||'{}');}catch(e){return {};}}
  function taughtSet(){var s=new Set();(window.DAILY_VOCAB_DB||[]).forEach(function(x){if(x&&x.word)s.add(norm(x.word));});return s;}
  function weightedPool(){
    if(window.VocabStudyCoach){
      const map=wordMap();
      return window.VocabStudyCoach.candidates('quick').map(x=>({x:map[norm(x.word)]||{word:x.word,cn:x.cn},w:x.score,due:x.due_at,kind:x.kind})).filter(x=>!!x.x.cn);
    }
    return []; // Do not create a second scoring pool if the shared scheduler is unavailable.
  }
  function sampleWeighted(items,n){var src=items.slice(),out=[];while(src.length&&out.length<n){var total=src.reduce(function(s,a){return s+a.w;},0),r=Math.random()*total,idx=0;for(;idx<src.length;idx++){r-=src[idx].w;if(r<=0)break;}out.push(src[Math.min(idx,src.length-1)].x);src.splice(Math.min(idx,src.length-1),1);}return out;}
  // Apply the same ambiguity check to both the smart picker and the random fallback.
  function pickQuickDistractors(x,all,smart){
    const cnUsed=new Set([String(x.cn).trim()]),wrong=[];
    const cc=t=>new Set(String(t||'').replace(/[（(][^）)]*[）)]/g,'').split('').filter(c=>/[\u4e00-\u9fff]/.test(c)&&'的了地得是在把被一个和或等让使有某事物'.indexOf(c)<0));
    const tc=cc(x.cn),rt=norm(x.root);
    function add(y){
      if(!y||!y.word||!y.cn||wrong.length>=3||norm(y.word)===norm(x.word)||wrong.some(w=>norm(w)===norm(y.word)))return;
      const v=String(y.cn).trim();if(!v||cnUsed.has(v))return;
      let sh=0;cc(v).forEach(c=>{if(tc.has(c))sh++});
      const sameRoot=rt.length>=3&&(norm(y.root)===rt||norm(y.word).indexOf(rt)>=0);
      if(sh>=2||(sameRoot&&sh>=1))return;
      cnUsed.add(v);wrong.push(y.word);
    }
    try{if(typeof smart==='function')(smart(x.word,x,8)||[]).forEach(add)}catch(e){}
    if(wrong.length<3)shuffle(all.slice()).forEach(add);
    return wrong;
  }
  function ensureQuickMeaningStyle(){
    if(document.getElementById('quickMeaningStyle'))return;
    var s=document.createElement('style');s.id='quickMeaningStyle';
    s.textContent='.v2-q[data-done="1"] .v2-opts button{min-width:128px;text-align:left;display:flex;flex-direction:column;align-items:flex-start;gap:3px}.quickMeaning{display:block;font-size:12px;line-height:1.35;font-weight:500;color:#6b7280;white-space:normal}.v2-opts .v2-ok .quickMeaning{color:#3f7650}.v2-opts .v2-bad .quickMeaning{color:#a05049}@media(max-width:700px){.v2-q[data-done="1"] .v2-opts button{min-width:0;flex:1 1 45%}}';
    document.head.appendChild(s);
  }
  function renderQuick(focusWord,nextBatch){
    ensureQuickMeaningStyle();
    var body=document.getElementById('quickPracticeBody');if(!body)return;
    var meanings=wordMap();
    var pool=weightedPool(),coach=window.VocabStudyCoach,meta=document.getElementById('quickPracticeMeta');
    var wanted=norm(focusWord),target=wanted&&taughtSet().has(wanted)?meanings[wanted]:null;
    if(wanted&&(!target||!coach||!coach.eligible(wanted,Date.now(),'quick'))){body.innerHTML='<div class="empty">这个词尚未到复习时间，或者不在正式学习词库中。系统不会为了凑题重复测试。</div>';return;}
    const stats=coach?coach.statistics('quick'):null;
    if(meta)meta.textContent=stats?'今日已练 '+stats.today+' · 还要复习 '+stats.due+' · 已稳定 '+stats.stable:'到期 '+pool.length+' 词 · 本轮最多10题';
    if(!pool.length&&!target){
      body.innerHTML='<div class="empty"><b>当前没有到期的快速识别词。</b><div style="margin-top:8px">未到期的词保留原定复习日期，不会因为继续点击而重复计分。</div></div>';return;
    }
    const round=coach&&!target?coach.round('quick',Date.now(),!!nextBatch,10):[];
    const picks=target?[target]:(coach?round.map(x=>meanings[norm(x.word)]||{word:x.word,cn:x.cn}):sampleWeighted(pool,Math.min(10,pool.length)));
    if(!picks.length){
      body.innerHTML='<div class="empty"><b>本轮已经完成。</b><div style="margin-top:8px">还要复习 '+(stats?stats.due:pool.length)+' 个，可以继续下一组。</div><button class="primary" type="button" id="quickContinueBtn">继续下一组 →</button></div>';
      body.querySelector('#quickContinueBtn').onclick=function(){renderQuick('',true)};return;
    }
    const all=Array.from(new Map((window.DAILY_VOCAB_DB||[]).filter(x=>x&&x.word&&x.cn).map(x=>[norm(x.word),x])).values());
    let html='<div class="v2-refresh"><button class="secondary" type="button" onclick="refreshQuickPracticeV2()">↻ 重看未完成题</button></div><div class="v2-note">每轮最多10题，可继续下一组。隔天再答对，下次复习就往后推：2、7、30、90、180 天；已经稳定的词只偶尔抽查。同一种练习一天只算一次，其他练习分开算。</div><div id="quickBatchResult"></div>';
    picks.forEach(function(x,i){
      const wrong=pickQuickDistractors(x,all,window.AutomationTraining&&window.AutomationTraining.pickDistractors);
      var opts=shuffle([x.word].concat(wrong));
      html+='<div class="v2-q" data-answer="'+esc(x.word)+'"><b>'+(i+1)+'. '+esc(cnPromptWithoutWord(x.cn,x.word))+'</b><div class="v2-opts">';
      opts.forEach(function(o){html+='<button type="button" data-v="'+esc(o)+'">'+esc(o)+'</button>';});
      html+='</div><div class="v2-result"></div></div>';
    });
    body.innerHTML=html;
    body.querySelectorAll('.v2-opts button').forEach(function(btn){
      btn.onclick=function(){
        var row=btn.closest('.v2-q');if(row.dataset.done)return;row.dataset.done='1';
        var ans=row.dataset.answer,ok=btn.dataset.v===ans,k=norm(ans),s=practiceState(),p=s[k]||{right:0,wrong:0,streak:0},now=Date.now();
        var prev={level:Number(p.review_level||0),countedToday:p.review_last_counted_day===jktDay(now)};
        if(ok){p.right++;p.streak++;p.last_result='right';p.last_right=now;}
        else{p.wrong++;p.streak=0;p.last_result='wrong';p.last_wrong=now;}
        p.last=now;s[k]=p;savePracticeState(s);
        if(coach)coach.markAnswer('quick',ans,ok,now);
        p=practiceState()[k]||p;
        var wp=weakPool(),item=(meanings[k]||{word:ans});if(wp){wp.recordPractice(ans,ok,item);if(ok&&coach&&p.review_level>=3&&typeof wp.removeReasons==='function')wp.removeReasons(ans,'quick_wrong',false,'visual_recognition_stable');}
        try{window.dispatchEvent(new CustomEvent('quick-practice-updated',{detail:{word:ans,ok:ok,state:p}}));}catch(e){}
        btn.classList.add(ok?'v2-ok':'v2-bad');
        row.querySelectorAll('.v2-opts button').forEach(function(b){
          b.disabled=true;
          if(b.dataset.v===ans)b.classList.add('v2-ok');
          if(!b.querySelector('.quickMeaning')){
            var entry=meanings[norm(b.dataset.v)],cn=String((entry&&(entry.cn||entry.meaning_cn||entry.zh))||'').trim();
            if(cn){var sp=document.createElement('span');sp.className='quickMeaning';sp.textContent=cn;b.appendChild(sp);}
          }
        });
        row.querySelector('.v2-result').textContent=coach?quickResultText(ok,ans,prev,p,now):(ok?'答对了。已记录这次看词认意思的结果，按自身复习周期再次验证。':'正确答案：'+ans+'。已记录识别错题，次日重新验证，并向弱项池提供信号。');
        if(coach){
          const s=coach.statistics('quick'),box=body.querySelector('#quickBatchResult');
          if(meta)meta.textContent='今日已练 '+s.today+' · 还要复习 '+s.due+' · 已稳定 '+s.stable;
          if(box&&Array.from(body.querySelectorAll('.v2-q')).every(x=>x.dataset.done))box.innerHTML='<div class="v2-note">本轮完成 · 还有 '+s.due+' 个该复习的词。'+(s.due?'<button class="primary" type="button" id="quickContinueBtn">继续下一组 →</button>':'今天可练的该复习的词已完成。')+'</div>';
          const next=body.querySelector('#quickContinueBtn');if(next)next.onclick=()=>renderQuick('',true);
        }
      };
    });
  }
  function fallbackMeaning(k){var m={kebuang:'被浪费掉；白白浪费',tunda:'推迟；延期',supaya:'为了；以便',keberatan:'有异议；介意'};return m[k]||'';}
  function fallbackExample(k){var m={kebuang:['Jangan sampai waktunya kebuang sia-sia.','别让时间白白浪费。'],tunda:['Meeting-nya ditunda sampai besok pagi.','会议推迟到明天早上。'],supaya:['Aku catat dulu supaya nggak lupa.','我先记下来，免得忘记。'],keberatan:['Kalau kamu keberatan, bilang aja dari awal.','如果你介意，一开始就直接说。']};return m[k]||['',''];}
  function weaknessList(){
    var map=wordMap(),mm=mem(),ps=practiceState(),wp=weakPool(),out=[],taught=taughtSet();
    if(wp){
      wp.syncSignals(map,mm,ps);
      var records=typeof wp.focusMap==='function'?Object.values(wp.focusMap()):wp.listActive(),added={};
      records.filter(function(x){return taught.has(norm(x.word));}).forEach(function(x){var k=norm(x.word);if(added[k])return;added[k]=1;var base=map[k]||{},fb=fallbackExample(k);out.push({word:x.word||base.word||k,cn:x.cn||base.cn||fallbackMeaning(k)||'待补释义',example:x.example||((x.contexts||[]).slice(-1)[0])||base.example||fb[0],example_cn:x.example_cn||base.example_cn||fb[1],reason:wp.primaryReason(x)});});
      return out;
    }
    var unknown=localUnknown(),keys={};Object.keys(map).forEach(function(k){if(!taught.has(k))return;var x=map[k],st=mm[x.word],p=ps[k]||{},reason='';if(st==='dont')reason='不会';else if(st==='fuzzy')reason='模糊';else if(unknown[k]||((window.UNFAMILIAR_VOCAB_DB||[]).some(function(u){return norm(u.word)===k;})))reason='陌生词';else if((p.wrong||0)>0&&(p.streak||0)<3)reason='快速练习错题';if(reason&&!keys[k]){keys[k]=1;var fb=fallbackExample(k);out.push({word:x.word,cn:x.cn||fallbackMeaning(k)||'待补释义',example:x.example||((x.contexts||[]).slice(-1)[0])||fb[0],example_cn:x.example_cn||fb[1],reason:reason});}});Object.keys(unknown).forEach(function(k){if(keys[k]||!taught.has(k))return;var u=unknown[k]||{},fb=fallbackExample(k),base=map[k]||{};out.push({word:u.word||base.word||k,cn:u.cn&&!/暂无|暂未/.test(u.cn)?u.cn:(base.cn||fallbackMeaning(k)||'待补释义'),example:(u.contexts||[]).slice(-1)[0]||base.example||fb[0],example_cn:base.example_cn||fb[1],reason:'陌生词'});});return out;
  }
  function renderWeak(){var body=document.getElementById('weaknessBody');if(!body)return;var arr=weaknessList(),meta=document.getElementById('weaknessMeta');if(meta)meta.textContent=arr.length+' 个';if(!arr.length){body.innerHTML='<div class="empty"><b>目前没有需要复习的已学弱项 ✓</b><div style="margin-top:8px">这里只显示已经正式学过、但当前仍是模糊 / 不会 / 答错的词。</div></div>';return;}body.innerHTML='<div class="v2-note">这里只强化已经正式学过的词。普通弱项来自 active 状态；另外，已掌握词如果连续听错或听音反应慢，也会以“听觉弱项”出现在这里，但不会因此自动取消已掌握状态。</div><div class="v2-weak">'+arr.slice(0,30).map(function(x){return '<div class="v2-card"><div><b>'+esc(x.word)+'</b><span>'+esc(x.reason)+'</span></div><strong>'+esc(x.cn)+'</strong>'+(x.example?'<p class="v2-ex">'+esc(x.example)+'</p>':'')+(x.example_cn?'<p class="v2-excn">'+esc(x.example_cn)+'</p>':'')+'<button class="sound" onclick=\'speak('+JSON.stringify(x.word)+')\'>🔊</button></div>';}).join('')+'</div>';}
  var readingIndex=0;
  function renderExtensive(){var body=document.getElementById('extensiveBody');if(!body)return;var db=window.EXTENSIVE_READING_DB||[],meta=document.getElementById('extensiveMeta');if(!db.length){body.innerHTML='<div class="empty">今日泛读正在加载。</div>';return;}readingIndex=Math.min(Math.max(readingIndex,0),db.length-1);var x=db[readingIndex];if(meta)meta.textContent=(x.date||'今日')+' · '+x.level;body.innerHTML='<div class="v2-rhead"><span class="tag">'+esc(x.category)+'</span><span class="tag">约 '+esc(x.minutes)+' 分钟</span><h3 class="rl-text v2-title">'+esc(x.title)+'</h3><div class="v2-title-cn">'+esc(x.title_cn)+'</div></div><div class="v2-note">每天只显示 1 篇今日泛读。优先选真实新闻或生活热点，再按你的 A2+→B1 水平改写；旧文章进入历史，不占当前页。</div><div class="rl-text v2-reading">'+esc(x.text).replace(/\n/g,'<br>')+'</div><div class="v2-actions"><button class="secondary" onclick=\'speak('+JSON.stringify(x.text)+')\'>🔊 朗读全文</button><button class="secondary" onclick="toggleExtensiveCnV2()">显示 / 隐藏中文</button></div><div class="v2-cn" id="extensiveCnV2">'+esc(x.cn).replace(/\n/g,'<br>')+'</div>'+(x.source_name?'<div class="muted" style="margin-top:12px">改写来源：'+esc(x.source_name)+(x.source_date?' · '+esc(x.source_date):'')+'</div>':'');}
  window.refreshQuickPracticeV2=function(){renderQuick();window.scrollTo({top:0,behavior:'smooth'});};
  window.QuickPracticePage=Object.freeze({open:renderQuick});

})();