(function(){
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function splitParas(s){return String(s||'').trim().split(/\n\s*\n+/).map(function(x){return x.trim();}).filter(Boolean);}
  function norm(s){return String(s||'').trim().toLowerCase();}
  var currentIndex=0,currentParagraphs=[],activeUtterance=null,archiveCache={},openSequence=0,renderSequence=0,currentArticle=null;
  function base(){try{return typeof BASE!=='undefined'?BASE:'/indonesian-learning/';}catch(e){return '/indonesian-learning/';}}
  function loadFreshSource(path){return new Promise(function(resolve,reject){var s=document.createElement('script');s.src=base()+path+'?v='+Date.now();s.onload=function(){s.remove();resolve();};s.onerror=function(){s.remove();reject(new Error('最新内容读取失败：'+path));};document.head.appendChild(s);});}
  async function refreshLatestSources(){return Promise.all([loadFreshSource('data/extensive-reading-data.js').then(()=>true,()=>false),loadFreshSource('data/extensive-reading-history.js').then(()=>true,()=>false)]);}
  function records(){
    var cur=(window.EXTENSIVE_READING_DB||[])[0]||null;
    var arr=[];
    if(cur)arr.push({id:cur.id,date:cur.date,title:cur.title,title_cn:cur.title_cn,current:true,article:cur});
    (window.EXTENSIVE_READING_HISTORY_INDEX||[]).forEach(function(x){if(!x)return;if(cur&&(x.id===cur.id||x.date===cur.date))return;arr.push(x);});
    arr.sort(function(a,b){var d=String(b.date||'').localeCompare(String(a.date||''));if(d)return d;return String(b.id||'').localeCompare(String(a.id||''));});
    return arr;
  }
  function loadArchive(meta){
    if(meta.current&&meta.article)return Promise.resolve(meta.article);
    if(archiveCache[meta.path])return Promise.resolve(archiveCache[meta.path]);
    return new Promise(function(resolve,reject){
      window.EXTENSIVE_READING_ARCHIVE_ITEM=null;
      var s=document.createElement('script');
      s.src=base()+meta.path+'?v='+Date.now();
      s.onload=function(){var x=window.EXTENSIVE_READING_ARCHIVE_ITEM;s.remove();if(x&&(!meta.id||x.id===meta.id)&&(!meta.date||x.date===meta.date)){archiveCache[meta.path]=x;resolve(x);}else reject(new Error('历史文章加载为空或日期不匹配'));};
      s.onerror=function(){s.remove();reject(new Error('历史文章加载失败'));};
      document.head.appendChild(s);
    });
  }
  function learnedMap(){var m={};[].concat(window.EMBEDDED_DB||[],window.DAILY_VOCAB_DB||[]).forEach(function(x){if(x&&x.word)m[norm(x.word)]=1;});return m;}
  function mem(){try{return JSON.parse(localStorage.getItem('indo_mem')||'{}');}catch(e){return {};}}
  function shouldHint(h,learned,mm){if(!h||!h.term)return false;var k=norm(h.term);if(mm[h.term]==='dont'||mm[h.term]==='fuzzy')return true;if(mm[h.term]==='know')return false;if(learned[k]&&!h.force)return false;return true;}
  function reEsc(w){return w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}
  // Hints (unknown words, dotted) and review words (learned but not mastered, solid green; tap to reveal Chinese).
  function markText(text,hints,reviewWords){var learned=learnedMap(),mm=mem(),hs=(hints||[]).filter(function(h){return shouldHint(h,learned,mm);}).sort(function(a,b){return b.term.length-a.term.length;});var rws=(reviewWords||[]).filter(function(r){return r&&r.word;});if(!hs.length&&!rws.length)return esc(text);var low=text.toLowerCase(),ranges=[];function free(a,b){return !ranges.some(function(r){return a<r.end&&b>r.start;});}hs.forEach(function(h){var needle=h.term.toLowerCase(),pos=0;while((pos=low.indexOf(needle,pos))!==-1){var end=pos+needle.length;if(free(pos,end))ranges.push({start:pos,end:end,h:h});pos=end;}});rws.forEach(function(r){var re=new RegExp('(^|[^a-z])('+reEsc(norm(r.word))+'(?:-?(?:nya|lah|kah|pun|ku|mu))?)(?=[^a-z]|$)','g'),m;while((m=re.exec(low))!==null){var start=m.index+m[1].length,end=start+m[2].length;if(free(start,end))ranges.push({start:start,end:end,r:r});re.lastIndex=end;}});ranges.sort(function(a,b){return a.start-b.start;});var out='',last=0;ranges.forEach(function(x){out+=esc(text.slice(last,x.start));var shown=esc(text.slice(x.start,x.end));if(x.h)out+='<span class="erHint"><span class="erHintWord">'+shown+'</span><span class="erTip"><b>'+esc(x.h.cn||'')+'</b>'+(x.h.root?'<span>词根：'+esc(x.h.root)+'</span>':'')+(x.h.formation?'<span>'+esc(x.h.formation)+'</span>':'')+'</span></span>';else out+='<span class="erRev" data-cn="'+esc(x.r.cn||'')+'" onclick="toggleExtensiveReview(this)">'+shown+'</span>';last=x.end;});out+=esc(text.slice(last));return out;}
  function stopReadingSpeech(){if(typeof window.stopIndonesianSpeech==='function')window.stopIndonesianSpeech();else try{window.speechSynthesis.cancel();}catch(e){}activeUtterance=null;}
  function doSpeak(text,btn){stopReadingSpeech();var old=btn?btn.textContent:'';if(btn){btn.textContent='⏹ 停止朗读';btn.dataset.speaking='1';}var restore=function(){if(btn){btn.textContent=old||'🔊 朗读本段';delete btn.dataset.speaking;}activeUtterance=null;};try{var p=typeof window.speakLongIndonesian==='function'?window.speakLongIndonesian(text):window.speak&&window.speak(text);Promise.resolve(p).finally(restore);}catch(e){restore();alert('朗读启动失败，请刷新页面后再试。');}}
  window.speakExtensiveParagraph=function(i,btn){if(btn&&btn.dataset.speaking==='1'){stopReadingSpeech();btn.textContent='🔊 朗读本段';delete btn.dataset.speaking;activeUtterance=null;return;}var text=currentParagraphs[Number(i)]||'';if(text)doSpeak(text,btn);};
  function paragraphHtml(x){var ids=splitParas(x.text),cns=splitParas(x.cn);currentParagraphs=ids.slice();return ids.map(function(p,i){var cn=cns[i]||'',cid='erCnPara'+i;return '<div class="erPara"><div class="rl-text erParaText">'+markText(p,x.hints||[],x.review_words||[])+'</div><div class="erParaActions"><button class="secondary" type="button" onclick="speakExtensiveParagraph('+i+',this)">🔊 朗读本段</button>'+(cn?'<button class="secondary" type="button" onclick="toggleExtensiveParagraphCn(\''+cid+'\',this)">查看中文翻译</button>':'')+'</div>'+(cn?'<div class="erParaCn" id="'+cid+'">'+esc(cn)+'</div>':'')+'</div>';}).join('');}
  function dialogueHtml(x){var d=x.dialogue;if(!d||!Array.isArray(d.lines)||!d.lines.length)return '';var idx=currentParagraphs.length;currentParagraphs.push(d.lines.map(function(l){return l.text||'';}).join(' '));return '<div class="erDialog"><div class="erDialogHead"><b>💬 生活对话</b>'+(d.title?'<span>'+esc(d.title)+'</span>':'')+'</div>'+d.lines.map(function(l){return '<div class="erLine"><span class="erSpk">'+esc(l.speaker||'')+'</span><div class="erLineBody"><div class="rl-text erLineText">'+markText(String(l.text||''),x.hints||[],x.review_words||[])+'</div><div class="erLineCn">'+esc(l.cn||'')+'</div></div></div>';}).join('')+'<div class="erParaActions"><button class="secondary" type="button" onclick="speakExtensiveParagraph('+idx+',this)">🔊 朗读对话</button><button class="secondary" type="button" onclick="toggleExtensiveDialogCn(this)">查看中文翻译</button></div></div>';}
  function reviewSummaryHtml(x){var r=(x.review_words||[]).filter(function(w){return w&&w.word;});if(!r.length)return '';return '<div class="erRevSum"><b>本篇复现了 '+r.length+' 个学过的词</b><span>'+r.map(function(w){return esc(w.word);}).join(' · ')+'</span></div>';}
  function navHtml(arr){
var options=arr.map(function(a,i){return '<option value="'+i+'" '+(i===currentIndex?'selected':'')+'>'+esc((a.date||'历史')+' · '+(a.title_cn||a.title||''))+'</option>';}).join('');
    return '<div class="erHistNav"><button class="secondary" type="button" '+(currentIndex>=arr.length-1?'disabled':'')+' onclick="extensiveHistoryMove(1)">← 上一篇</button><select onchange="extensiveHistorySelect(this.value)">'+options+'</select><button class="secondary" type="button" '+(currentIndex<=0?'disabled':'')+' onclick="extensiveHistoryMove(-1)">下一篇 →</button></div>';
  }
  function refreshHints(){
    var body=document.getElementById('extensiveBody'),x=currentArticle;
    if(!x||!body||!document.getElementById('extensive')?.classList.contains('active'))return;
    // Never replace selected text or an already-open review gloss.
    var sel=window.getSelection?.();if(sel&&!sel.isCollapsed||body.querySelector('.erRev.show'))return;
    var texts=splitParas(x.text),lines=x.dialogue?.lines||[];
    body.querySelectorAll('.erParaText').forEach((el,i)=>{if(texts[i]!=null)el.innerHTML=markText(texts[i],x.hints||[],x.review_words||[])});
    body.querySelectorAll('.erLineText').forEach((el,i)=>{if(lines[i])el.innerHTML=markText(String(lines[i].text||''),x.hints||[],x.review_words||[])});
  }
  async function render(){
    var body=document.getElementById('extensiveBody');if(!body)return;
    currentArticle=null;var ticket=++renderSequence,visible=()=>document.getElementById('extensive')?.classList.contains('active')&&ticket===renderSequence;
    var arr=records();if(!arr.length){body.innerHTML='<div class="empty">暂无泛读内容</div>';return;}
    currentIndex=Math.max(0,Math.min(currentIndex,arr.length-1));var meta=arr[currentIndex];
    body.innerHTML=navHtml(arr)+'<div class="loading">正在读取泛读…</div>';
    try{
      var x=await loadArchive(meta);if(!visible())return;currentArticle=x;var pill=document.getElementById('extensiveMeta');if(pill)pill.textContent=(x.date||'历史')+' · '+(x.level||'');
      body.innerHTML=navHtml(arr)+'<div class="v2-rhead"><span class="tag">'+esc(x.category||'泛读')+'</span><span class="tag">约 '+esc(x.minutes||5)+' 分钟</span><h3 class="rl-text v2-title">'+esc(x.title||'')+'</h3><div class="v2-title-cn">'+esc(x.title_cn||'')+'</div></div><div class="v2-note">正文淡虚线是可能不认识的词；电脑鼠标停留可看中文、词根和构词。'+((x.review_words||[]).length?'<br>绿色实线是你学过但还没掌握的词：先自己想意思，再点一下看中文。':'')+'</div><div class="erParaList">'+paragraphHtml(x)+'</div>'+dialogueHtml(x)+reviewSummaryHtml(x)+(x.source_name?'<div class="muted" style="margin-top:12px">改写来源：'+esc(x.source_name)+(x.source_date?' · '+esc(x.source_date):'')+'</div>':'');
    }catch(e){if(visible())body.innerHTML=navHtml(arr)+'<div class="error">泛读加载失败<div class="diag">'+esc(e.message)+'</div><button type="button" class="secondary" onclick="ExtensiveReadingPage.retry()">重新读取本篇</button></div>';}
  }
  window.extensiveHistoryMove=function(delta){stopReadingSpeech();currentIndex+=delta;render();window.scrollTo({top:0,behavior:'smooth'});};
  window.extensiveHistorySelect=function(i){stopReadingSpeech();currentIndex=Number(i)||0;render();};
  window.toggleExtensiveReview=function(el){if(el&&el.classList)el.classList.toggle('show');};
  window.toggleExtensiveDialogCn=function(btn){var box=btn&&btn.closest?btn.closest('.erDialog'):null;if(!box)return;box.classList.toggle('showCn');btn.textContent=box.classList.contains('showCn')?'隐藏中文翻译':'查看中文翻译';};
  window.toggleExtensiveParagraphCn=function(id,btn){var e=document.getElementById(id);if(!e)return;e.classList.toggle('show');if(btn)btn.textContent=e.classList.contains('show')?'隐藏中文翻译':'查看中文翻译';};
  window.ExtensiveReadingPage={retry:render,refreshHints:refreshHints};
  window.ExtensiveReadingPage.open=async function(){if(window.setupPages)window.setupPages();if(window.go)go('extensive');var ticket=++openSequence;++renderSequence;var body=document.getElementById('extensiveBody');if(body)body.innerHTML='<div class="loading">正在读取最新泛读…</div>';var status=await refreshLatestSources();if(ticket!==openSequence||!document.getElementById('extensive')?.classList.contains('active'))return;if(!status.every(Boolean)&&!records().length){if(body)body.innerHTML='<div class="error">泛读读取失败，请检查网络后重试。<button class="secondary" type="button" onclick="openExtensiveV2()">重新读取</button></div>';return;}currentIndex=0;return render();};
  var s=document.createElement('style');s.textContent='.erRev{text-decoration:underline solid #5fae8a 2px;text-underline-offset:5px;cursor:pointer}.erRev.show:after{content:attr(data-cn);display:inline-block;margin-left:4px;padding:0 6px;border-radius:6px;background:#e8f6ef;color:#2f6b50;font-size:13px;line-height:1.6;vertical-align:middle}.erDialog{background:#f6fbf8;border-left:4px solid #8cc7a8;border-radius:14px;padding:18px 20px;margin-top:18px}.erDialogHead{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:8px}.erDialogHead span{color:#6b7c72;font-size:14px}.erLine{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:start;margin-top:10px}.erSpk{min-width:28px;text-align:center;background:#dff1e7;color:#2f6b50;border-radius:8px;padding:2px 8px;font-size:14px;font-weight:600;line-height:1.9}.erLineText{font-size:19px;line-height:1.8}.erLineCn{display:none;color:#705a47;font-size:15px;line-height:1.6;margin-top:2px}.erDialog.showCn .erLineCn{display:block}.erRevSum{margin-top:16px;padding:12px 14px;border-radius:12px;background:#f3f7f5;color:#4d5f55;font-size:14px;line-height:1.7}.erRevSum b{display:block;color:#2f6b50;margin-bottom:2px}.erHistNav{display:grid;grid-template-columns:auto minmax(220px,1fr) auto;gap:8px;align-items:center;margin-bottom:14px}.erHistNav select{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff;min-width:0}.erHistNav button:disabled{opacity:.35}.erParaList{margin-top:14px}.erPara{background:#f8faff;border-left:4px solid #91ace8;border-radius:14px;padding:20px;margin-top:14px}.erParaText{font-size:20px;line-height:2;text-align:left}.erParaActions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.erParaCn{display:none;background:#fffaf4;color:#705a47;border-radius:12px;padding:15px;line-height:1.8;margin-top:10px}.erParaCn.show{display:block}.erHint{position:relative;display:inline}.erHintWord{border-bottom:1.5px dotted #8da0bd;cursor:help}.erTip{display:none;position:absolute;z-index:50;left:50%;bottom:calc(100% + 9px);transform:translateX(-50%);min-width:180px;max-width:280px;background:#182235;color:#fff;border-radius:10px;padding:10px 12px;box-shadow:0 8px 24px rgba(20,30,50,.18);font-size:14px;line-height:1.5;white-space:normal}.erTip b{display:block;font-size:15px;margin-bottom:3px}.erTip span{display:block;color:#dbe4f2;font-size:12px;margin-top:2px}.erTip:after{content:"";position:absolute;top:100%;left:50%;margin-left:-6px;border:6px solid transparent;border-top-color:#182235}.erHint:hover .erTip{display:block}@media(max-width:700px){.erHintWord{border-bottom:none;cursor:text}.erTip{display:none!important}.erHistNav{grid-template-columns:1fr 1fr}.erHistNav select{grid-column:1/-1;grid-row:1}.erHistNav button{grid-row:2}.erPara{padding:15px}.erParaText{font-size:18px}.erDialog{padding:15px}.erLineText{font-size:17px}}';document.head.appendChild(s);
})();
