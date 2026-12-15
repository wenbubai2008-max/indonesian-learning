(function(){
  // Fixed tool cards are defined once in index.html; only the existing dynamic count is refreshed.
  function renderHomeModules(){
    const vt=document.getElementById('vocabTag'),count=(window.DAILY_VOCAB_DB||[]).length||(window.EMBEDDED_DB||[]).length||0;
    // The library-aware VocabController owns this label once loaded; re-rendering the card must not replace it.
    if(vt&&window.VocabController&&typeof window.VocabController.updateStats==='function')window.VocabController.updateStats();
    else if(vt&&count)vt.textContent=count+' 个词';
  }
  window.renderHomeModules=renderHomeModules;

  // 难点解释的 7 篇课文及其样式在 difficulty-lessons.js 里，点进"难点解释"时才加载。
  let difficultyQueue=null;
  function loadDifficulty(done){
    if(window.__difficultyLessons){if(done)done();return;}
    if(done)(difficultyQueue=difficultyQueue||[]).push(done);
    if(document.getElementById('difficultyLessonsScript'))return;
    const sc=document.createElement('script');
    sc.id='difficultyLessonsScript';
    sc.src='data/difficulty-lessons.js?v=20261014-lazy1';
    sc.onload=function(){
      const q=difficultyQueue||[];difficultyQueue=null;
      q.forEach(function(fn){fn();});
    };
    sc.onerror=function(){
      sc.remove();difficultyQueue=null;
      const box=document.querySelector('#difficulty .card');
      if(box)box.innerHTML='<div class="muted">难点解释加载失败，请检查网络后刷新重试。</div>';
    };
    document.head.appendChild(sc);
  }

  function showDifficultyList(){
    loadDifficulty(function(){window.__difficultyLessons.showList();});
  }
  window.showDifficultyList=showDifficultyList;

  function pickIndoVoice(){
    if(!window.speechSynthesis)return null;
    const voices=window.speechSynthesis.getVoices()||[];
    // Bahasa Melayu (ms) is not Bahasa Indonesia (id).
    return voices.find(function(v){return /^id(?:[-_]|$)/i.test(v.lang||'');})||null;
  }

  window.speakIdText=function(text,btn){
    if(!text)return;
    // Use the site's guarded Indonesian-only online fallback if local TTS is absent.
    if(!window.speechSynthesis){
      if(typeof window.speak==='function')window.speak(text);
      return;
    }
    const synth=window.speechSynthesis;
    let finished=false;
    function restore(){
      if(finished)return;
      finished=true;
      if(btn){btn.disabled=false;btn.classList.remove('isSpeaking');}
    }
    function run(){
      try{
        synth.cancel();
        const u=new SpeechSynthesisUtterance(text);
        u.lang='id-ID';
        u.rate=.88;
        u.pitch=1;
        const voice=pickIndoVoice();
        if(!voice){
          restore();
          if(typeof window.speak==='function')window.speak(text);
          return;
        }
        u.voice=voice;
        if(btn){btn.disabled=true;btn.classList.add('isSpeaking');}
        u.onend=restore;
        u.onerror=restore;
        synth.speak(u);
        setTimeout(function(){if(synth.paused)try{synth.resume();}catch(e){}},120);
        setTimeout(restore,15000);
      }catch(e){restore();}
    }
    const voices=synth.getVoices()||[];
    if(voices.length){run();return;}
    let started=false;
    const startOnce=function(){if(started)return;started=true;run();};
    if('onvoiceschanged' in synth)synth.onvoiceschanged=startOnce;
    setTimeout(startOnce,350);
  };

  function style(){
    if(document.getElementById('siteNavStyle'))return;
    const s=document.createElement('style');
    s.id='siteNavStyle';
    s.textContent=`
      .siteNav{display:flex;align-items:center;gap:8px;margin:0 0 12px;min-height:38px}
      .siteNav button{appearance:none;border:1px solid #dfe4ee;background:#fff;color:#3157d5;border-radius:10px;padding:8px 12px;font-weight:750;cursor:pointer;box-shadow:0 1px 2px rgba(23,32,51,.03)}
      .siteNav button:hover{background:#f5f7ff;border-color:#b9c7f1}
      .siteNav button:active{transform:translateY(1px)}
      .siteNav .navHome{color:#4b5563}
      .page>.back{display:none!important}
      @media(max-width:700px){.siteNav{position:sticky;top:0;z-index:50;background:rgba(245,247,251,.94);backdrop-filter:blur(10px);padding:8px 0;margin-top:-8px}.siteNav button{padding:8px 10px}}
    `;
    document.head.appendChild(s);
  }

  function currentPage(){
    const el=document.querySelector('.page.active');
    return el?el.id:'home';
  }

  function renderPage(id){
    const el=document.getElementById(id)||document.getElementById('home');
    if(!el)return;
    const from=currentPage();if(from!==el.id&&(from==='extensive'||from==='listeningWords')){if(typeof window.stopIndonesianSpeech==='function')window.stopIndonesianSpeech();else try{window.speechSynthesis.cancel();}catch(e){}}
    document.querySelectorAll('.page').forEach(function(x){x.classList.remove('active');});
    el.classList.add('active');
    const actual=el.id;const app=document.querySelector('.app');if(app)app.classList.toggle('learningMode',actual==='daily');
    const sb=document.getElementById('statsBar');
    if(sb)sb.style.display=actual==='home'?'none':'grid';
    if(actual==='vocab'&&typeof window.prepareVocabPage==='function')void window.prepareVocabPage();
    if(actual==='difficulty')showDifficultyList();
    if(actual==='vocabProfileDetail'&&typeof window.loadVocabProfileDetail==='function')void window.loadVocabProfileDetail();
    window.scrollTo(0,0);
    if(actual==='calendar'&&typeof window.openCalendarModule==='function')void window.openCalendarModule();
    if(actual==='review'&&typeof window.renderReview==='function')window.renderReview();
  }

  function refreshHistoryPage(id){
    if(id==='daily'){
      const lesson=history.state?.lesson;
      setTimeout(function(){
        if(currentPage()!=='daily')return;
        if(lesson?.compare&&typeof window.openDailyCompare==='function')window.openDailyCompare();
        else if(lesson&&['am','pm'].includes(lesson.session)&&typeof window.openDaily==='function')window.openDaily(lesson.session,lesson.date);
        else{
          document.getElementById('dailyTitle').textContent='每日学习';
          document.getElementById('dailyMeta').textContent='';
          document.getElementById('dailyBody').innerHTML='<div class="empty">请选择课程<br><button class="primary" onclick="openDaily(\'am\')">打开早课</button> <button class="primary" onclick="openDaily(\'pm\')">打开晚课</button></div>';
        }
      },0);
    }
    if(id==='extensive'&&typeof window.openExtensiveV2==='function')setTimeout(()=>{if(currentPage()==='extensive')window.openExtensiveV2()},0);
    if(id==='readingPage'&&typeof window.goReading==='function')setTimeout(()=>{if(currentPage()==='readingPage')window.goReading()},0);
    if(id==='listeningWords'&&typeof window.openListeningWords==='function')setTimeout(()=>{if(currentPage()==='listeningWords')window.openListeningWords()},0);
    if(id==='quickPractice'&&typeof window.openQuickPracticeV2==='function')setTimeout(()=>{if(currentPage()===id)window.openQuickPracticeV2()},0);
    if(id==='automationTraining'&&typeof window.openAutomationTraining==='function')setTimeout(()=>{if(currentPage()===id)window.openAutomationTraining()},0);
    if(id==='weakness'&&typeof window.openWeaknessV2==='function'){
      setTimeout(function(){
        if(currentPage()==='weakness')window.openWeaknessV2();
      },0);
    }
  }

  function installHistoryNavigation(){
    if(window.__indoHistoryNavInstalled||typeof window.go!=='function')return;
    window.__indoHistoryNavInstalled=true;
    const initial=currentPage();
    const hashPage=(location.hash||'').replace(/^#/,'');
    const wanted=document.getElementById(hashPage)&&document.getElementById(hashPage).classList.contains('page')?hashPage:initial;
    const saved=history.state;
    const restore=wanted==='daily'&&saved?.__indoSite&&saved.page==='daily'?saved.lesson:undefined;
    history.replaceState({__indoSite:true,page:wanted,depth:0,...(restore?{lesson:restore}:{})},'',wanted==='home'?location.pathname+location.search:'#'+wanted);
    if(wanted!==initial)renderPage(wanted);
    if(wanted!==initial||wanted==='daily')refreshHistoryPage(wanted);

    window.go=function(id,options){
      options=options||{};
      if(!document.getElementById(id))id='home';
      const from=currentPage();
      if(from===id){renderPage(id);return;}
      renderPage(id);
      if(options.history===false)return;
      const prevDepth=(history.state&&history.state.__indoSite)?Number(history.state.depth||0):0;
      history.pushState({__indoSite:true,page:id,depth:prevDepth+1},'',id==='home'?location.pathname+location.search:'#'+id);
    };

    window.siteBack=function(){
      const st=history.state;
      if(st&&st.__indoSite&&Number(st.depth||0)>0)history.back();
      else if(currentPage()!=='home')window.go('home');
    };

    window.addEventListener('popstate',function(e){
      const st=e.state;
      let target='home';
      if(st&&st.__indoSite&&st.page)target=st.page;
      else{
        const hp=(location.hash||'').replace(/^#/,'');
        target=document.getElementById(hp)?hp:'home';
      }
      renderPage(target);
      refreshHistoryPage(target);
    });
  }

  function installNavBars(){
    document.querySelectorAll('.page').forEach(function(page){
      if(page.id==='home'||page.querySelector(':scope > .siteNav'))return;
      const nav=document.createElement('div');
      nav.className='siteNav';
      nav.setAttribute('aria-label','页面导航');
      nav.innerHTML='<button type="button" class="navBack" title="返回上一页">← 上一页</button><button type="button" class="navHome" title="返回首页">⌂ 首页</button>';
      nav.querySelector('.navBack').addEventListener('click',function(){window.siteBack?window.siteBack():window.go('home');});
      nav.querySelector('.navHome').addEventListener('click',function(){window.go('home');});
      page.insertBefore(nav,page.firstChild);
    });
  }

  window.installSiteNavBars=installNavBars;

  function boot(){
    renderHomeModules();
    style();
    installHistoryNavigation();
    installNavBars();
    setTimeout(installNavBars,180);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else setTimeout(boot,0);
})();