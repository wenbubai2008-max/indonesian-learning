(function(){
  if(window.__VOCAB_UNIFIED_RENDERER_20260917__) return;
  window.__VOCAB_UNIFIED_RENDERER_20260917__=true;

  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const norm=s=>String(s||'').trim().toLowerCase();
  function arr(){try{return (FILTER||[]).slice()}catch(e){return []}}
  function pos(){try{return Number(idx||0)}catch(e){return 0}}
  function current(){const a=arr();if(!a.length)return null;const i=((pos()%a.length)+a.length)%a.length;return a[i]||a[0]}
  function isBipa(){return !!window.VocabController?.isBipa?.()}
  function bipaLevel(){return window.VocabController?.bipaLevel?.()||''}
  function rawBipa(word){const rows=(window.BIPA_VOCAB_RAW&&window.BIPA_VOCAB_RAW[bipaLevel()])||[];const r=rows.find(x=>Array.isArray(x)&&norm(x[0])===norm(word));if(!r)return null;return {word:r[0]||'',cn:r[1]||'',en:r[2]||'',root:r[3]||'',theme:r[5]||'',sab:String(r[8]||'').trim().toUpperCase()}}
  function info(x){const r=isBipa()?rawBipa(x&&x.word):null;return {word:(r&&r.word)||(x&&x.word)||'',cn:(r&&r.cn)||(x&&x.cn)||'',en:(r&&r.en)||(x&&x.en)||'',root:(r&&r.root)||(x&&x.root)||'',theme:(r&&r.theme)||(x&&x.theme)||'',sab:(r&&r.sab)||String((x&&(x.sab||x.grade||x.priority))||'').toUpperCase(),example:(x&&(x.example||x.scene))||'',exampleCn:(x&&(x.example_cn||x.scene_cn))||'',note:(x&&x.note)||''}}

  function installStyle(){
    ['vocabCleanStyle','vocabFinalFixStyle','bipaStableStyle','bipaFinalV7Style','bipaV8BadgeStyle','bipaFlipLayoutFix20260913','bipaSwitchPolishStyle'].forEach(id=>{const n=$(id);if(n)n.remove()});
    let st=$('vocabUnifiedStyle20260917');if(st)st.remove();
    st=document.createElement('style');st.id='vocabUnifiedStyle20260917';st.textContent=`
      #vocab .vocabUnifiedCard{min-height:510px;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:#fbfcff;border:1px solid #dfe5f1;border-radius:24px;padding:66px 38px 54px;overflow:hidden}
      #vocab .vocabUnifiedProgress{position:absolute;left:38px;top:30px;color:#8a94a8;font-size:16px;font-weight:800}
      #vocab .vocabUnifiedTopic{position:absolute;right:32px;top:26px;background:#eef3ff;color:#3157d5;border-radius:999px;padding:8px 13px;font-size:14px;font-weight:800;max-width:42%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #vocab .vocabUnifiedBadge{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 18px;font-size:16px;font-weight:900;border:1px solid transparent;box-shadow:0 4px 14px rgba(23,32,51,.08)}
      #vocab .vocabUnifiedBadge.S{background:#e8f7ed;color:#17743a;border-color:#bfe8cb}#vocab .vocabUnifiedBadge.A{background:#fff5dd;color:#9a6500;border-color:#f4dda1}#vocab .vocabUnifiedBadge.B{background:#eef1f6;color:#647084;border-color:#dfe4ec}
      #vocab .vocabUnifiedWordLine{display:flex;align-items:center;justify-content:center;gap:18px;max-width:100%}
      #vocab .vocabUnifiedWord{font-size:52px;line-height:1.12;font-weight:880;color:#626d83;overflow-wrap:anywhere}
      #vocab .vocabUnifiedSound{width:58px!important;height:58px!important;min-width:58px!important;border-radius:16px;border:1px solid #dde3ee;background:#fff;box-shadow:0 6px 18px rgba(23,32,51,.06);cursor:pointer;font-size:26px;display:flex;align-items:center;justify-content:center;padding:0!important}
      #vocab .vocabUnifiedMeaning{display:none;margin-top:34px;max-width:760px}
      #vocab .vocabUnifiedCard.revealed .vocabUnifiedMeaning{display:block}
      #vocab .vocabUnifiedCn{font-size:27px;font-weight:850;color:#5d687e;line-height:1.45}.vocabUnifiedEn{font-size:20px;color:#778197;margin-top:11px;line-height:1.45}.vocabUnifiedRoot{font-size:16px;color:#8a94a8;font-weight:750;margin-top:20px}
      #vocab .vocabUnifiedExample{font-size:17px;color:#566174;line-height:1.65;margin-top:18px}.vocabUnifiedExampleCn{font-size:14px;color:#8a94a8;line-height:1.6;margin-top:4px}.vocabUnifiedNote{font-size:14px;color:#8a94a8;line-height:1.6;margin-top:9px}
      #vocab .vocabUnifiedActions,#vocab .vocabUnifiedMemory{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:18px}
      #vocab .vocabUnifiedActions button,#vocab .vocabUnifiedMemory button{border-radius:14px;padding:12px 22px;font-weight:800;cursor:pointer}.vocabUnifiedActions .nav{border:0;background:#eef1f6;color:#172033}.vocabUnifiedActions .next{border:0;background:#3157d5;color:#fff}.vocabUnifiedMemory{border-top:1px solid #e5e9f1;padding-top:17px}.vocabUnifiedMemory button{background:#fff;border:1px solid #e0e5ee;color:#283246}
      #vocab .vocabUnifiedMemory .know{border-color:#bfe8cb}#vocab .vocabUnifiedMemory .fuzzy{border-color:#f2d89c}#vocab .vocabUnifiedMemory .dont{border-color:#efc8c4}
      #vocab .vocabUnifiedMoreBox{margin-top:10px;text-align:center;font-size:13px;color:#647084}.vocabUnifiedMoreBox>summary{cursor:pointer;display:inline-block;padding:4px 10px;list-style:none}.vocabUnifiedMoreBox>summary::-webkit-details-marker{display:none}.vocabUnifiedMoreBox>summary::after{content:' ▾'}.vocabUnifiedMoreBox[open]>summary::after{content:' ▴'}.vocabUnifiedMoreBox .vocabUnifiedExclude{margin-top:6px}
.vocabUnifiedExclude{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;margin-top:12px;font-size:13px;color:#647084}
      #vocab .vocabUnifiedExclude button,#vocab .vocabUnifiedExclude select{border:1px solid #dce3ee;border-radius:8px;background:white;color:#43516b;padding:7px 10px;cursor:pointer}
      #vocab #vocabBatchManager{margin:16px 0;padding:15px;background:#fafbff;border:1px solid #dce3ee;border-radius:14px}
      #vocab #vocabBatchManager[hidden]{display:none}
      #vocab .vocabBatchHead{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.vocabBatchHead span{font-size:12px;color:#647084}
      #vocab .vocabBatchTools,#vocab .vocabBatchActions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:11px}
      #vocab .vocabBatchTools input{min-width:160px;flex:1}#vocab .vocabBatchTools input,#vocab .vocabBatchTools select,#vocab .vocabBatchActions select{padding:9px;border:1px solid #dce3ee;border-radius:8px;background:white}
      #vocab .vocabBatchMeta{margin:12px 0 8px;font-size:12px;color:#566174}
      #vocab .vocabBatchList{max-height:300px;overflow-y:auto;background:white;border:1px solid #e5e9f1;border-radius:9px}
      #vocab .vocabBatchRow{display:flex;gap:9px;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f3f8;cursor:pointer;font-size:13px}
      #vocab .vocabBatchRow span{flex:1;min-width:0;overflow-wrap:anywhere}#vocab .vocabBatchRow small{color:#7a8495}
      #vocab .vocabBatchActions button{padding:8px 10px;border:1px solid #dce3ee;border-radius:8px;background:white;cursor:pointer;color:#263855}
      #vocab .vocabBatchActions button:disabled{opacity:.4;cursor:default}
      #vocab .vocabBatchEmpty{padding:16px;font-size:13px;color:#647084}
      #vocabBox>.flash,#vocabBox>.cleanFlash,#vocabBox>.bipaV7Card,#vocabBox>.bipaStableCard{display:none!important}
      @media(max-width:700px){#vocab .vocabUnifiedCard{min-height:430px;padding:68px 20px 36px}#vocab .vocabUnifiedProgress{left:20px;top:24px;font-size:14px}#vocab .vocabUnifiedTopic{right:18px;top:19px;max-width:55%;font-size:12px;padding:7px 10px}#vocab .vocabUnifiedWord{font-size:38px}#vocab .vocabUnifiedSound{width:50px!important;height:50px!important;min-width:50px!important}#vocab .vocabUnifiedCn{font-size:23px}}
    `;document.head.appendChild(st);
  }
  let audio=null;
  window.vocabUnifiedSpeak=function(text){
    text=String(text||'').trim();if(!text)return;
    if(window.VocabController&&typeof window.VocabController.speak==='function')return window.VocabController.speak(text);
    try{if(audio){audio.pause();audio=null}}catch(e){}try{if(window.speechSynthesis)window.speechSynthesis.cancel()}catch(e){}
    try{if(window.speechSynthesis&&typeof SpeechSynthesisUtterance!=='undefined'){const u=new SpeechSynthesisUtterance(text);u.lang='id-ID';u.rate=.88;window.speechSynthesis.speak(u);return}}catch(e){}
    try{audio=new Audio('https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=id&q='+encodeURIComponent(text));audio.play().catch(()=>{})}catch(e){}
  };
  function render(){
    installStyle();const box=$('vocabBox');if(!box)return;const a=arr(),x=current();
    if(!a.length||!x){const msg=window.VocabController?.emptyMessage?.()||'没有匹配词汇';box.innerHTML='<div class="empty">'+esc(msg)+'</div>';return}
    if(($('mode')?.value||'flash')==='quiz'){
      const d=info(x),others=a.filter(y=>y.word!==x.word&&(info(y).cn||info(y).en)).sort(()=>Math.random()-.5).slice(0,3),opts=[x,...others].sort(()=>Math.random()-.5);
      box.innerHTML='<div class="q">“'+esc(d.word)+'” 最接近哪个意思？ <button class="sound" type="button" onclick="vocabUnifiedSpeak('+JSON.stringify(d.word).replace(/"/g,'&quot;')+')">🔊</button></div><div class="opts">'+opts.map(o=>{const z=info(o);return '<button class="opt" onclick="answerQuiz(this,'+JSON.stringify(o.word===x.word)+')">'+esc(z.cn||z.en||'—')+'</button>'}).join('')+'</div><div class="actions"><button class="primary" onclick="vocabUnifiedNext()">下一题</button></div>';return;
    }
    const d=info(x),p=((pos()%a.length)+a.length)%a.length+1;
    const topic=isBipa()&&d.theme?'<div class="vocabUnifiedTopic">'+esc(d.theme)+'</div>':'';
    const badge=isBipa()&&['S','A','B'].includes(d.sab)?'<div class="vocabUnifiedBadge '+d.sab+'">'+d.sab+'</div>':'';
    const root=d.root?'<div class="vocabUnifiedRoot">词根 · '+esc(d.root)+'</div>':'';
    const en=d.en?'<div class="vocabUnifiedEn">'+esc(d.en)+'</div>':'';
    const example=!isBipa()&&d.example?'<div class="vocabUnifiedExample">'+esc(d.example)+'</div>':'';
    const exampleCn=!isBipa()&&d.exampleCn?'<div class="vocabUnifiedExampleCn">'+esc(d.exampleCn)+'</div>':'';
    const note=!isBipa()&&d.note?'<div class="vocabUnifiedNote">'+esc(d.note)+'</div>':'';
    box.innerHTML='<div id="vocabUnifiedCard" class="vocabUnifiedCard'+(isBipa()?' vocabUnifiedBipa':'')+'"><div class="vocabUnifiedProgress">第 '+p+' / '+a.length+' 个</div>'+topic+'<div class="vocabUnifiedCore">'+badge+'<div class="vocabUnifiedWordLine"><div class="vocabUnifiedWord">'+esc(d.word)+'</div><button class="vocabUnifiedSound" type="button" onclick="event.preventDefault();event.stopPropagation();vocabUnifiedSpeak('+JSON.stringify(d.word).replace(/"/g,'&quot;')+')">🔊</button></div><div class="vocabUnifiedMeaning"><div class="vocabUnifiedCn">'+esc(d.cn||'暂无中文')+'</div>'+en+root+example+exampleCn+note+'</div></div></div><div class="vocabUnifiedActions"><button class="nav" type="button" onclick="vocabUnifiedPrev()">上一个</button><button class="nav" id="vocabUnifiedFlipBtn" type="button" onclick="vocabUnifiedFlip()">翻卡</button><button class="next" type="button" onclick="vocabUnifiedNext()">下一个</button></div><div class="vocabUnifiedMemory"><button class="know" type="button" onclick="vocabUnifiedMark(\'know\')">会了</button><button class="fuzzy" type="button" onclick="vocabUnifiedMark(\'fuzzy\')">模糊</button><button class="dont" type="button" onclick="vocabUnifiedMark(\'dont\')">不会</button></div>'+
      (window.WeaknessPool?.isExcluded?.(x.word)
        ?'<div class="vocabUnifiedExclude"><span>该词已退出训练</span><button type="button" onclick="vocabUnifiedRestore()">恢复训练</button></div>'
        :'<details class="vocabUnifiedMoreBox"><summary>更多</summary><div class="vocabUnifiedExclude"><select id="vocabSkipReason" aria-label="不再训练原因"><option value="rare">太冷门</option><option value="easy">太简单</option></select><button type="button" onclick="vocabUnifiedExclude()">不再训练</button></div></details>');
  }
  window.vocabUnifiedExclude=function(){window.VocabController?.excludeCurrent?.($('vocabSkipReason')?.value||'rare')};
  window.vocabUnifiedRestore=function(){window.VocabController?.restoreCurrent?.()};
  window.vocabUnifiedFlip=function(){const c=$('vocabUnifiedCard'),b=$('vocabUnifiedFlipBtn');if(!c)return;c.classList.toggle('revealed');const opened=c.classList.contains('revealed'),m=c.querySelector('.vocabUnifiedMeaning');if(m)m.style.display=opened?'block':'none';if(b)b.textContent=opened?'收起':'翻卡'};
  window.vocabUnifiedPrev=function(){window.VocabController?.move?.(-1)};
  window.vocabUnifiedNext=function(){window.VocabController?.move?.(1)};
  window.vocabUnifiedMark=function(v){window.VocabController?.mark?.(v)};
  function enforce(){
    installStyle();window.renderVocab=render;try{renderVocab=render}catch(e){}
    if(window.VocabController){window.applyFilter=()=>window.VocabController.rebuild(true);try{applyFilter=window.applyFilter}catch(e){}window.showKnownWords=()=>window.VocabController.setView('known');try{showKnownWords=window.showKnownWords}catch(e){}window.showReviewWords=()=>window.VocabController.setView('review')}
    const sec=$('vocab');if(sec)sec.classList.remove('bipaStable','bipaSwitching');document.querySelectorAll('#vocabBox>.flash,#vocabBox>.cleanFlash,#vocabBox>.bipaV7Card,#vocabBox>.bipaStableCard').forEach(n=>n.remove());
  }
  let fixing=false;const obs=new MutationObserver(()=>{if(fixing)return;const box=$('vocabBox');if(!box)return;if(box.querySelector(':scope>.flash,:scope>.cleanFlash,:scope>.bipaV7Card,:scope>.bipaStableCard')){fixing=true;render();queueMicrotask(()=>{fixing=false})}});
  function boot(){enforce();const box=$('vocabBox');if(box)obs.observe(box,{childList:true,subtree:false});window.VocabController?.refresh?.(false);render()}
  // Install the renderer synchronously before the subsequent UI guard captures it.
  if(document.readyState!=='loading')boot();else document.addEventListener('DOMContentLoaded',boot,{once:true});
  window.addEventListener('vocab-controller-ready',()=>setTimeout(()=>{enforce();window.VocabController?.refresh?.(false);render()},0));
  window.addEventListener('vocab-library-ready',()=>setTimeout(render,0));
})();
