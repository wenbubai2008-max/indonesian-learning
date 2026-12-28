(function(){
  if(window.__readingWordLookupLoaded)return;
  window.__readingWordLookupLoaded=true;

  let popup=null,popupSeq=0;
  const {norm,plainNorm,parseStore,saveStore,weakPool,persistentCached,translateZh,overrideExampleCn,unknownMap,enqueueWeakExampleTranslation}=window.ReadingLookupMaintenance;
  // 2026-11-19 (user request): select-to-translate and 加入陌生词 also work on the AM 高频句子 lines and the PM 情景对话 lines (.dfSentId).
  const LOOKUP_SCOPE='.rl-text,.dailyFixReading,#daily .reading,#daily .dfSentId';
  function ensureStyle(){
    if(document.getElementById('readingWordLookupStyle'))return;
    const st=document.createElement('style');
    st.id='readingWordLookupStyle';
    st.textContent=`
      .rw-popup{position:fixed;z-index:99999;min-width:180px;max-width:320px;background:#172033;color:#fff;border-radius:12px;padding:10px 13px;box-shadow:0 8px 28px rgba(0,0,0,.22);font-size:14px;line-height:1.45}
      .rw-word{font-weight:850;font-size:15px;margin-bottom:3px}.rw-cn{color:#f4f6fb}.rw-empty{color:#cbd2df}
      .rw-actions{display:flex;gap:7px;margin-top:9px}.rw-add{border:0;border-radius:8px;padding:6px 9px;background:#eef3ff;color:#3157d5;font-weight:800;cursor:pointer;font-size:12px}.rw-add.added{background:#e8f7ed;color:#18733a}.rw-add:disabled{opacity:.65;cursor:default}
      .rw-popup:after{content:"";position:absolute;left:18px;bottom:-6px;border-width:6px 6px 0;border-style:solid;border-color:#172033 transparent transparent}
      #weaknessBody .v2-excn,#weaknessBody .weak-card .v2-excn{color:#826a57;line-height:1.55;margin:3px 0 9px}
    `;
    document.head.appendChild(st);
  }

  function hide(){popupSeq++;if(popup){popup.remove();popup=null;}}
  function allWords(){
    return [].concat(
      Array.isArray(window.DAILY_VOCAB_DB)?window.DAILY_VOCAB_DB:[],
      Array.isArray(window.UNFAMILIAR_VOCAB_DB)?window.UNFAMILIAR_VOCAB_DB:[],
      Array.isArray(window.MASTER_VOCAB_OBJECTS)?window.MASTER_VOCAB_OBJECTS:[],
      Array.isArray(window.EMBEDDED_DB)?window.EMBEDDED_DB:[]
    );
  }

  function hintLookup(node,raw){
    const hint=node&&node.closest?node.closest('.erHint'):null;if(!hint)return null;
    const shown=String(hint.querySelector('.erHintWord')&&hint.querySelector('.erHintWord').textContent||'').trim();
    if(norm(shown)!==norm(raw))return null;
    const cn=String(hint.querySelector('.erTip b')&&hint.querySelector('.erTip b').textContent||'').trim();if(!cn)return null;
    let root='',formation='';
    Array.from(hint.querySelectorAll('.erTip span')).forEach(function(s){const t=String(s.textContent||'').trim();if(/^词根[：:]/.test(t))root=t.replace(/^词根[：:]\s*/,'');else if(!formation)formation=t;});
    return {word:String(raw).trim(),base:norm(raw),cn:cn,en:'',root:root,root_cn:'',formation:formation,example:'',example_cn:''};
  }
  function hitFromRecord(raw,hit,base){return {word:String(raw).trim(),base:hit.word||base||norm(raw),cn:String(hit.cn||hit.zh||'').trim(),en:String(hit.en||'').trim(),root:String(hit.root||'').trim(),root_cn:String(hit.root_cn||'').trim(),example:String(hit.example||'').trim(),example_cn:String(hit.example_cn||'').trim()};}
  function lookup(raw,node){
    const fromHint=hintLookup(node,raw);if(fromHint)return fromHint;
    const w=norm(raw),plain=plainNorm(raw);if(!w)return null;
    const p=weakPool(),pooled=p&&typeof p.get==='function'?(p.get(w)||(plain!==w?p.get(plain):null)):null;if(pooled&&pooled.cn)return hitFromRecord(raw,pooled,plain||w);
    const variants=[];[w,plain].forEach(function(v){if(v&&!variants.includes(v))variants.push(v);});
    variants.slice().forEach(function(v){if(/-(ku|mu|nya)$/.test(v)){const x=v.replace(/-(ku|mu|nya)$/,'');if(x&&!variants.includes(x))variants.push(x);}if(/(ku|mu|nya)$/.test(v)&&v.length>5){const x=v.replace(/(ku|mu|nya)$/,'');if(x&&!variants.includes(x))variants.push(x);}});
    const words=allWords();
    for(const v of variants){const hit=words.find(x=>x&&(plainNorm(x.word)===v||plainNorm(x.display)===v||plainNorm(x.audio_text)===v));if(hit)return hitFromRecord(raw,hit,v);}
    const base=plain||w;return {word:String(raw).trim(),base:base,cn:persistentCached(base)||persistentCached(w),en:'',root:'',root_cn:'',example:'',example_cn:''};
  }

  function escapeHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
  function sentenceFrom(node,raw){
    const box=node.closest(LOOKUP_SCOPE);const text=(box&&(box.innerText||box.textContent)||'').replace(/🔊/g,' ').replace(/\s+/g,' ').trim();if(!text)return '';
    const p=text.toLowerCase().indexOf(String(raw).toLowerCase());if(p<0)return text.slice(0,220);
    let a=Math.max(0,p-120),b=Math.min(text.length,p+String(raw).length+120);
    const left=text.slice(0,p).search(/[.!?。！？][^.!?。！？]*$/);if(left>=0)a=left+1;
    const rest=text.slice(p+String(raw).length),m=rest.match(/[.!?。！？]/);if(m)b=p+String(raw).length+m.index+1;
    return text.slice(a,b).trim();
  }
  function sourceInfo(node){
    const daily=node.closest('#daily');
    if(daily){const rawDate=(document.getElementById('dailyMeta')&&document.getElementById('dailyMeta').textContent||'').trim();const dm=rawDate.match(/\b(20\d{2}-\d{2}-\d{2})\b/);const date=dm?dm[1]:rawDate;const nav=daily.querySelector('.dailyFixMid span');const title=document.getElementById('dailyTitle');const label=String((nav&&nav.textContent)||(title&&title.textContent)||'');const session=/18:00|19:00|晚间/.test(label)?(date>='2026-09-16'?'18:00':'19:00'):(/08:00|早间/.test(label)?'08:00':'');return {date:date,session:session,source:node.closest('.dfSentId')?(node.closest('.dfSentId').querySelector('b')?'每日学习对话':'每日学习高频句子'):'每日学习阅读'};}
    const readingPage=node.closest('#readingPage');if(readingPage){const meta=String(document.getElementById('readingMeta')&&document.getElementById('readingMeta').textContent||'');const dm=meta.match(/\b(20\d{2}-\d{2}-\d{2})\b/),tm=meta.match(/\b(08:00|18:00|19:00)\b/);const date=dm?dm[1]:'';let session=tm?tm[1]:'';if(session==='19:00'&&date>='2026-09-16')session='18:00';return {date:date,session:session,source:'每日阅读库'};}
    const extensive=node.closest('#extensive');if(extensive)return {date:(document.getElementById('extensiveMeta')&&document.getElementById('extensiveMeta').textContent||'').split('·')[0].trim(),session:'',source:'泛读'};
    return {date:'',session:'',source:'阅读短文'};
  }
  function isUnknown(word){
    const p=weakPool();
    if(p){
      const x=typeof p.get==='function'?p.get(word):null;if(!x||x.status!=='active')return false;
      const r=x.reasons||[],h=x.reason_history||[];
      if(r.includes('manual_unknown')||r.includes('quick_wrong'))return true;
      return r.includes('manual_restore')&&(h.includes('manual_unknown')||h.includes('quick_wrong'));
    }
    return !!unknownMap()[norm(word)];
  }
  function backfillExisting(hit){
    const key=norm(hit.base||hit.word);if(!key||!hit.cn)return;
    const p=weakPool();if(p&&p.get(key))p.enrich(key,{cn:hit.cn,en:hit.en,root:hit.root,root_cn:hit.root_cn,example:hit.example,example_cn:hit.example_cn});
    const m=unknownMap();if(m[key]&&(!m[key].cn||m[key].cn==='暂无释义'||m[key].cn==='暂未查到释义')){m[key].cn=hit.cn;m[key].last_seen=new Date().toISOString();saveStore('indo_unknown_words',m);window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));}
  }
  async function ensureMeaning(hit,cnEl,seq){
    if(hit.cn){backfillExisting(hit);return hit.cn;}
    if(cnEl&&seq===popupSeq){cnEl.textContent='查询中文释义…';cnEl.className='rw-empty';}
    const zh=await translateZh(hit.base||hit.word);
    if(zh){hit.cn=zh;backfillExisting(hit);if(cnEl&&seq===popupSeq&&cnEl.isConnected){cnEl.textContent=zh;cnEl.className='rw-cn';}}
    else if(cnEl&&seq===popupSeq&&cnEl.isConnected){cnEl.textContent='暂未查到释义';cnEl.className='rw-empty';}
    return hit.cn||'';
  }

  function saveUnknown(hit,node){
    const key=norm(hit.base||hit.word);if(!key)return;
    const now=new Date().toISOString(),src=sourceInfo(node),context=sentenceFrom(node,hit.word);
    const cachedContext=context?(overrideExampleCn(context)||persistentCached(context)):'';
    const item={word:hit.base||key,display:hit.word,cn:hit.cn||'暂未查到释义',en:hit.en||'',root:hit.root||'',root_cn:hit.root_cn||'',example:context||hit.example||'',example_cn:cachedContext||(!context?hit.example_cn:'')||'',first_seen:now,last_seen:now,times_seen:1,source:src.source,source_date:src.date,session:src.session,contexts:context?[context]:[]};
    const p=weakPool();if(p){p.markUnknown(item);return;}
    const m=unknownMap();
    if(m[key]){m[key].last_seen=now;m[key].times_seen=(m[key].times_seen||1)+1;if(hit.cn&&(!m[key].cn||m[key].cn==='暂无释义'||m[key].cn==='暂未查到释义'))m[key].cn=hit.cn;if(context&&!(m[key].contexts||[]).includes(context))m[key].contexts=(m[key].contexts||[]).concat(context).slice(-5);if(item.example&&!m[key].example)m[key].example=item.example;if(item.example_cn&&!m[key].example_cn)m[key].example_cn=item.example_cn;}else m[key]=item;
    saveStore('indo_unknown_words',m);window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));enqueueWeakExampleTranslation(item.word,item);
  }

  async function show(raw,rect,node){
    hide();ensureStyle();const ticket=popupSeq;
    if(window.SiteResources&&(!window.SiteResources.banksReady()||!window.MASTER_VOCAB_OBJECTS?.length)){
      try{await window.SiteResources.ensureTrainingBanks();}
      catch(e){if(ticket===popupSeq&&node.isConnected){popup=document.createElement('div');popup.className='rw-popup';popup.textContent='词库加载失败，请重新划词重试';popup.style.left=Math.max(8,rect.left)+'px';popup.style.top=Math.max(8,rect.bottom+8)+'px';document.body.appendChild(popup);}return;}
      if(ticket!==popupSeq||!node.isConnected||!node.closest('.page.active'))return;
    }
    const hit=lookup(raw,node);if(!hit)return;
    const seq=popupSeq,added=isUnknown(hit.base||hit.word);popup=document.createElement('div');popup.className='rw-popup';
    popup.innerHTML='<div class="rw-word">'+escapeHtml(hit.word)+'</div><div class="'+(hit.cn?'rw-cn':'rw-empty')+'">'+escapeHtml(hit.cn||'查询中文释义…')+'</div><div class="rw-actions"><button class="rw-add '+(added?'added':'')+'" type="button">'+(added?'✓ 已在弱项':'＋ 加入陌生词')+'</button></div>';
    const currentPopup=popup,cnEl=popup.children[1],btn=popup.querySelector('.rw-add');
    btn.addEventListener('mousedown',e=>e.stopPropagation());
    btn.addEventListener('click',e=>{e.stopPropagation();if(isUnknown(hit.base||hit.word))return;saveUnknown(hit,node);btn.textContent='✓ 已在弱项';btn.classList.add('added');btn.disabled=true;if(!hit.cn)ensureMeaning(hit,cnEl,seq);});
    document.body.appendChild(popup);if(!hit.cn)ensureMeaning(hit,cnEl,seq);else backfillExisting(hit);
    const pw=popup.offsetWidth,ph=popup.offsetHeight;let left=Math.max(8,Math.min(window.innerWidth-pw-8,rect.left)),top=rect.top-ph-10;if(top<8)top=Math.min(window.innerHeight-ph-8,rect.bottom+10);popup.style.left=left+'px';popup.style.top=top+'px';
  }

  window.ReadingLookupPage=Object.freeze({show,hide});

})();