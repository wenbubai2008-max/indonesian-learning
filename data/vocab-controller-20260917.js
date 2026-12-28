(function(){
  if(window.__VOCAB_CONTROLLER_20260917__) return;
  window.__VOCAB_CONTROLLER_20260917__=true;

  const $=id=>document.getElementById(id);
  const norm=s=>String(s||'').trim().toLowerCase();
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[m]));
  const MASTER_SCRIPTS=['data/master-vocab-data.js?v=20260917-controller1','data/master-vocab-data-2.js?v=20260917-controller1','data/master-vocab-data-3.js?v=20260917-controller1'];
  const EXPECTED_MASTER_COUNT=977;
  const EXPECTED_BIPA_COUNTS={A1:515,A2:290,B1:204,B2:274};
  const NORMAL_KEYS=['daily','unknown'];
  const BIPA_KEYS=['bipa-a1','bipa-a2','bipa-b1','bipa-b2'];
  const ALL_KEYS=[...NORMAL_KEYS,...BIPA_KEYS];
  let activeKey='daily';
  let batchOpen=false,batchFilter='all',batchQuery='',batchPage=0;
  const batchSelected=new Set(),BATCH_PAGE_SIZE=60;
  let activeView='';
  // 2026-11-17 (review phase, REGRESSION-GUARD §55): the daily-learned library opens on 待掌握 (fuzzy / don't-know words);
  // 未判断 stays one tap away in the stats bar. Other libraries keep opening on 未判断.
  const DEFAULT_VIEW={daily:'review'},defaultViewFor=k=>DEFAULT_VIEW[k]||'';
  let installed=false;
  let initPromise=null;
  let dataReady=false;
  let activeAudio=null;
  let switchSeq=0;
  let vocabOpenObserver=null;
  const meaningAttempts=new Set();
  const memCache=new Map();
  const sourceCache=new Map();
  let pendingCatalog=null,pendingPromise=null,pendingError='',pendingUndo=null,pendingRefreshQueued=false;

  function uniqueByWord(arr){
    const seen=new Set(),out=[];
    (arr||[]).forEach(x=>{if(!x||!x.word)return;const k=norm(x.word);if(!k||seen.has(k))return;seen.add(k);out.push(x)});
    return out;
  }
  function loadScript(src){
    return new Promise(resolve=>{
      const s=document.createElement('script');s.src=src;s.async=false;
      s.onload=()=>resolve(true);s.onerror=()=>resolve(false);document.head.appendChild(s);
    });
  }
  function masterObjects(){
    const seen=new Set(),out=[];
    (window.MASTER_VOCAB_DB||[]).forEach(raw=>{
      let x;
      if(Array.isArray(raw))x={word:String(raw[0]||'').trim(),cn:String(raw[1]||'').trim(),en:'',root:'',root_cn:'',scene:'',note:'',categories:['主学习词库']};
      else if(raw&&typeof raw==='object'){x=Object.assign({},raw);x.categories=Array.isArray(x.categories)?x.categories.slice():[];if(!x.categories.includes('主学习词库'))x.categories.push('主学习词库');}
      else return;
      const k=norm(x.word);if(!k||seen.has(k))return;seen.add(k);out.push(x);
    });
    return out;
  }
  async function ensureMasterData(){
    let current=masterObjects();
    if(current.length===EXPECTED_MASTER_COUNT){window.MASTER_VOCAB_OBJECTS=current;sourceCache.set('master',current);return;}
    window.MASTER_VOCAB_DB=[];
    for(const src of MASTER_SCRIPTS){const ok=await loadScript(src);if(!ok)throw new Error('主学习词库加载失败：'+src)}
    current=masterObjects();
    if(current.length!==EXPECTED_MASTER_COUNT)throw new Error('主学习词库数量异常：'+current.length+' / '+EXPECTED_MASTER_COUNT);
    window.MASTER_VOCAB_OBJECTS=current;sourceCache.set('master',current);
  }
  function bipaCounts(){
    const r=window.BIPA_VOCAB_RAW||{},out={};
    Object.keys(EXPECTED_BIPA_COUNTS).forEach(k=>{out[k]=Array.isArray(r[k])?r[k].length:0});
    return out;
  }
  function bipaReady(level){
    const lv=String(level||'').toUpperCase(),r=window.BIPA_VOCAB_RAW||{};
    if(lv&&EXPECTED_BIPA_COUNTS[lv])return Array.isArray(r[lv])&&r[lv].length===EXPECTED_BIPA_COUNTS[lv];
    return Object.keys(EXPECTED_BIPA_COUNTS).every(k=>Array.isArray(r[k])&&r[k].length===EXPECTED_BIPA_COUNTS[k]);
  }
  async function ensureBipaData(level){
    const lv=String(level||'').toUpperCase();
    if(!EXPECTED_BIPA_COUNTS[lv])throw new Error('未知 BIPA 级别：'+level);
    if(bipaReady(lv))return;
    if(window.BipaDataLoader&&typeof window.BipaDataLoader.load==='function')await window.BipaDataLoader.load(lv);
    if(!bipaReady(lv))throw new Error('BIPA '+lv+' 词库数量异常：'+(bipaCounts()[lv]||0)+' / '+EXPECTED_BIPA_COUNTS[lv]);
    sourceCache.delete('bipa-'+lv.toLowerCase());
  }


  function isPendingKey(key=activeKey){return key==='pending-primary'||key==='pending-secondary'}
  async function ensurePendingData(force=false){
    if(pendingCatalog&&!force)return pendingCatalog;
    if(pendingPromise)return pendingPromise;
    pendingPromise=(async()=>{
      const r=await fetch('data/pending-vocab.json?v='+Date.now(),{cache:'no-store'});
      if(!r.ok)throw new Error('HTTP '+r.status);
      const doc=await r.json();
      if(!doc||doc.version!==1||!Array.isArray(doc.primary)||!Array.isArray(doc.secondary))throw new Error('待学习清单格式错误');
      for(const rows of [doc.primary,doc.secondary]){
        const keys=new Set();
        for(const x of rows){
          if(!x||!String(x.word||'').trim()||keys.has(norm(x.word)))throw new Error('待学习清单包含空词或重复词');
          keys.add(norm(x.word));
        }
      }
      pendingCatalog=doc;pendingError='';return doc;
    })();
    try{return await pendingPromise}
    catch(e){pendingError=e&&e.message||'读取失败';throw e}
    finally{pendingPromise=null}
  }
  // The server snapshot gives the complete M ∩ A − D list, not the truncated
  // lesson runtime window. Local/cloud mastered edits hide immediately here.
  function pendingRows(key){
    if(!pendingCatalog)return [];
    const wp=window.WeaknessPool,states=new Map(),mem=normalMem();
    if(wp&&typeof wp.all==='function')wp.all().forEach(x=>{if(x&&x.word)states.set(norm(x.word),x.status)});
    const source=key==='pending-primary'?pendingCatalog.primary:pendingCatalog.secondary;
    return source.filter(x=>{
      const st=states.get(norm(x.word));
      return st?st!=='mastered':statusFromMemory(x.word,key,mem)!=='know';
    }).map(x=>Object.assign({},x,{
      categories:[key==='pending-primary'?'主词库待学习':'第二词库待学习'],
      note:x.memory_class==='dont'?'当前状态：明确不会':x.memory_class==='fuzzy'?'当前状态：模糊':'当前待学习'
    }));
  }

  function localUnknownMap(){try{return JSON.parse(localStorage.getItem('indo_unknown_words')||'{}')}catch(e){return {}}}
  function missingMeaning(v){const s=String(v||'').trim();return !s||['暂无释义','暂未查到释义','查询中文释义…','查询中文释义...'].includes(s)}
  function localUnknownWords(){
    return Object.values(localUnknownMap()).map(x=>({word:x.word,display:x.display||x.word,cn:x.cn||'',en:x.en||'',root:x.root||'',scene:(x.contexts&&x.contexts.length)?x.contexts[x.contexts.length-1]:'',note:'遇到 '+(x.times_seen||1)+' 次'+(x.source_date?' · '+x.source_date:'')+(x.session?' · '+x.session:''),contexts:x.contexts||[],times_seen:x.times_seen||1,source:'电脑新增'}));
  }
  function sharedUnknownWords(){return Array.isArray(window.UNFAMILIAR_VOCAB_DB)?window.UNFAMILIAR_VOCAB_DB:[]}
  function bipaLevelForKey(key){const m=String(key||'').match(/^bipa-(a1|a2|b1|b2)$/i);return m?m[1].toUpperCase():''}
  function isBipaKey(key=activeKey){return !!bipaLevelForKey(key)}
  function memKeyFor(key=activeKey){const lv=bipaLevelForKey(key);return lv?'indo_bipa_mem_'+lv:'indo_mem'}
  function memoryFor(key=activeKey){
    const mk=memKeyFor(key);
    if(memCache.has(mk))return memCache.get(mk);
    let m={};try{m=JSON.parse(localStorage.getItem(mk)||'{}')||{}}catch(e){m={}}
    memCache.set(mk,m);return m;
  }
  function persistMemory(key,m){const mk=memKeyFor(key);memCache.set(mk,m);localStorage.setItem(mk,JSON.stringify(m))}
  function normalMem(){return memoryFor('top1000')}
  function statusFromMemory(word,key,m){const k=norm(word);return isBipaKey(key)?(m[k]||''):(m[word]||m[k]||'')}
  function statusOf(word,key=activeKey){return statusFromMemory(word,key,memoryFor(key))}
  window.addEventListener('storage',e=>{if(e&&e.key&&(e.key==='indo_mem'||/^indo_bipa_mem_/.test(e.key)))memCache.delete(e.key)});

  function unknownWords(){
    const merged=new Map();
    sharedUnknownWords().forEach(x=>{if(x&&x.word)merged.set(norm(x.word),Object.assign({},x,{source:x.source||'共享陌生词'}))});
    localUnknownWords().forEach(x=>{if(!x||!x.word)return;const k=norm(x.word),old=merged.get(k)||{},cn=!missingMeaning(x.cn)?x.cn:(!missingMeaning(old.cn)?old.cn:(x.cn||old.cn||''));merged.set(k,Object.assign({},old,x,{cn,contexts:[...(old.contexts||[]),...(x.contexts||[])].filter((v,i,a)=>v&&a.indexOf(v)===i),times_seen:Math.max(Number(old.times_seen||0),Number(x.times_seen||0),1)}))});
    const m=normalMem();return [...merged.values()].filter(x=>(m[x.word]||m[norm(x.word)]||'')!=='know');
  }
  function bipaObjects(level){
    const ck='bipa-'+String(level||'').toLowerCase();if(sourceCache.has(ck))return sourceCache.get(ck);
    const rows=(window.BIPA_VOCAB_RAW&&window.BIPA_VOCAB_RAW[level])||[];
    const out=uniqueByWord(rows.map(r=>Array.isArray(r)?({word:String(r[0]||'').trim(),cn:String(r[1]||'').trim(),en:String(r[2]||'').trim(),root:String(r[3]||'').trim(),root_note:String(r[4]||'').trim(),theme:String(r[5]||'').trim(),lesson:String(r[6]||'').trim(),pages:String(r[7]||'').trim(),sab:String(r[8]||'').trim().toUpperCase(),note:String(r[9]||'').trim(),categories:[String(r[5]||'').trim()].filter(Boolean)}):null));
    sourceCache.set(ck,out);return out;
  }
  async function ensureSecondaryData(){
    if(Array.isArray(window.SECONDARY_MASTER_VOCAB_DB)||Array.isArray(window.MASTER_VOCAB_SECONDARY_DB))return;
    await loadScript('data/master-vocab-secondary.js?v=20261228');
  }
  function dailyUnifiedObjects(){
    const byWord=new Map();
    const put=(raw,tag)=>{
      if(!raw)return;
      const obj=Array.isArray(raw)?{word:String(raw[0]||'').trim(),cn:String(raw[1]||'').trim(),en:String(raw[2]||'').trim(),categories:[]}:raw;
      if(!obj.word)return;
      const k=norm(obj.word);if(!k)return;
      const old=byWord.get(k);
      if(!old){
        const cats=Array.isArray(obj.categories)?obj.categories.slice():[];
        if(tag&&!cats.includes(tag))cats.push(tag);
        byWord.set(k,Object.assign({},obj,{categories:cats}));
        return;
      }
      const cats=[...(old.categories||[])];
      if(tag&&!cats.includes(tag))cats.push(tag);
      (obj.categories||[]).forEach(c=>{if(c&&!cats.includes(c))cats.push(c)});
      byWord.set(k,Object.assign({},old,{
        cn:old.cn||obj.cn||'',
        en:old.en||obj.en||'',
        root:old.root||obj.root||'',
        root_cn:old.root_cn||obj.root_cn||'',
        example:old.example||obj.example||'',
        example_cn:old.example_cn||obj.example_cn||'',
        categories:cats
      }));
    };
    (Array.isArray(window.DAILY_VOCAB_DB)?window.DAILY_VOCAB_DB:[]).forEach(x=>put(x,'每日学习'));
    (window.MASTER_VOCAB_OBJECTS||masterObjects()).forEach(x=>put(x,'主词库'));
    (window.SECONDARY_MASTER_VOCAB_DB||window.MASTER_VOCAB_SECONDARY_DB||[]).forEach(x=>put(x,'第二词库'));
    return [...byWord.values()];
  }
  function sourceFor(key=activeKey){
    if(isPendingKey(key))return pendingRows(key);
    if(key==='master'){if(sourceCache.has('master'))return sourceCache.get('master');const out=uniqueByWord(window.MASTER_VOCAB_OBJECTS||masterObjects());sourceCache.set('master',out);return out}
    if(key==='daily'){if(!Array.isArray(window.DAILY_VOCAB_DB))return [];if(sourceCache.has('daily'))return sourceCache.get('daily');const out=dailyUnifiedObjects();sourceCache.set('daily',out);return out}
    if(key==='unknown')return uniqueByWord(unknownWords());
    if(key==='top1000'){if(!Array.isArray(window.EMBEDDED_DB))return [];if(sourceCache.has('top1000'))return sourceCache.get('top1000');const out=uniqueByWord(window.EMBEDDED_DB||[]);sourceCache.set('top1000',out);return out}
    const lv=bipaLevelForKey(key);if(lv)return bipaObjects(lv);
    return [];
  }
  function labelFor(key=activeKey){
    if(key==='master')return '主学习词库';if(key==='pending-primary')return '主词库·待学习';if(key==='pending-secondary')return '第二词库·待学习';if(key==='daily')return '个人词库';if(key==='unknown')return '陌生词汇';
    const lv=bipaLevelForKey(key);return lv?'BIPA（'+lv+'）':'当前词库';
  }
  function canonicalKey(v){
    const s=String(v||'').trim().toLowerCase();
    // Retired personal/master/pending selectors migrate to unified daily library.
    if(s==='personal'||s==='master'||s==='pending-primary'||s==='pending-secondary')return 'daily';
    if(ALL_KEYS.includes(s))return s;
    if(s.includes('bipa')){for(const lv of ['a1','a2','b1','b2'])if(s.includes(lv))return 'bipa-'+lv;}
    return NORMAL_KEYS.includes(s)?s:'daily';
  }
  function currentItem(){try{const a=Array.isArray(FILTER)?FILTER:[];if(!a.length)return null;const i=((Number(idx||0)%a.length)+a.length)%a.length;return a[i]||null}catch(e){return null}}
  function progressKey(key=activeKey){return 'vocab_progress_'+key}
  function saveProgress(){const x=currentItem();if(x&&x.word)try{localStorage.setItem(progressKey(),norm(x.word))}catch(e){}}
  function restoreIndex(arr){const saved=norm(localStorage.getItem(progressKey())||'');if(!saved||!arr.length)return 0;const i=arr.findIndex(x=>norm(x.word)===saved);return i>=0?i:0}

  function ensureGradeSelect(){
    const tb=document.querySelector('#vocab .toolbar');if(!tb)return null;
    let s=$('sabFilterStable');
    if(!s){s=document.createElement('select');s.id='sabFilterStable';s.innerHTML='<option value="">全部分级</option><option value="S">S · 核心</option><option value="A">A · 常用</option><option value="B">B · 低频</option>';const cat=$('cat');if(cat&&cat.nextSibling)tb.insertBefore(s,cat.nextSibling);else tb.appendChild(s);}
    s.style.display=isBipaKey()?'':'none';if(!isBipaKey())s.value='';s.onchange=()=>rebuild(true);return s;
  }
  function rebuildCategories(){
    const cat=$('cat');if(!cat)return;
    const cur=cat.value,src=sourceFor();let values=[];
    if(isBipaKey())values=[...new Set(src.map(x=>x.theme).filter(Boolean))].sort();
    else values=[...new Set(src.flatMap(x=>x.categories||[]).filter(c=>c&&!['每日学习','08:00','19:00','原始课程','历史记录不完整'].includes(c)))].sort();
    cat.innerHTML='<option value="">'+(isBipaKey()?'全部主题':'全部分类')+'</option>'+values.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
    if(values.includes(cur))cat.value=cur;
  }
  function libraryCount(key){if(key==='daily'&&!Array.isArray(window.DAILY_VOCAB_DB))return '按需加载';if(isPendingKey(key)&&!pendingCatalog)return pendingError?'暂不可用':'读取中';const lv=bipaLevelForKey(key);if(lv&&!bipaReady(lv))return EXPECTED_BIPA_COUNTS[lv]||0;return sourceFor(key).length}
  function populateLibraryOptions(){
    const select=$('librarySelect');if(!select)return;
    const cur=canonicalKey(select.value||localStorage.getItem('selected_vocab_library')||activeKey);
    const opts=[
      ['daily','个人词库',libraryCount('daily')],['unknown','陌生词汇',libraryCount('unknown')],
      ...['A1','A2','B1','B2'].map(lv=>['bipa-'+lv.toLowerCase(),'BIPA（'+lv+'）',libraryCount('bipa-'+lv.toLowerCase())])
    ];
    // Keep the native select and existing option nodes stable while its menu is open.
    const wanted=new Set(opts.map(x=>x[0]));
    const existing=new Map([...select.options].map(o=>[o.value,o]));
    opts.forEach(([k,l,n],i)=>{
      let option=existing.get(k);
      if(!option){option=document.createElement('option');option.value=k;select.add(option)}
      // Move only out-of-place native nodes; do not recreate the open selector.
      if(select.options[i]!==option)select.add(option,select.options[i]||null);
      const label=l+'（'+n+'）';
      if(option.textContent!==label)option.textContent=label;
    });
    [...select.options].forEach(option=>{if(!wanted.has(option.value))option.remove()});
    const next=opts.some(x=>x[0]===cur)?cur:'daily';
    if(select.value!==next)select.value=next;
  }
  function ensureLibrarySelect(){const tb=document.querySelector('#vocab .toolbar');if(!tb)return null;let s=$('librarySelect');if(!s){s=document.createElement('select');s.id='librarySelect';tb.insertBefore(s,tb.firstChild)}return s}
  function syncUiMode(){const sec=$('vocab');if(sec){sec.classList.toggle('bipaFinalV7',isBipaKey());sec.classList.remove('bipaStable','bipaSwitching')}ensureGradeSelect()}
  function dailyWordSet(){
    if(!Array.isArray(window.DAILY_VOCAB_DB))return new Set();
    return new Set(window.DAILY_VOCAB_DB.map(x=>norm(x&&x.word)).filter(Boolean));
  }
  let activeDailyCache=null,activeWeakCache=null;
  function weakRecordMap(){
    const wp=window.WeaknessPool;
    if(wp&&typeof wp.unifiedStatusMap==='function'){
      const out=new Map();
      wp.unifiedStatusMap().forEach((v,k)=>{if(v&&v.rec)out.set(k,v.rec);});
      return out;
    }
    const m=new Map();
    (wp?.all?.()||[]).forEach(x=>{if(x&&x.word)m.set(norm(x.word),x)});
    return m;
  }
  function personalUnifiedStatus(word,mem,excludedKeys,dailySet,wMap){
    const k=norm(word);
    if(excludedKeys.has(k))return 'excluded';
    const recs=wMap||activeWeakCache,dSet=dailySet||activeDailyCache,wp=window.WeaknessPool;
    const rec=recs?recs.get(k):wp?.get?.(word);
    if(rec){
      const st=wp&&typeof wp.unifiedStatusForRecord==='function'?wp.unifiedStatusForRecord(rec):((rec.reasons||[]).includes('training_excluded')?'excluded':(rec.status==='mastered'?'mastered':'active'));
      if(st==='excluded')return 'excluded';
      if(st==='mastered')return 'know';
      return 'fuzzy';
    }
    const local=statusFromMemory(word,'daily',mem);
    if(local)return local;
    return dSet&&dSet.has(k)?'fuzzy':'know';
  }
  function computeStats(src=sourceFor(),mem=memoryFor(),excludedKeys=new Set((window.WeaknessPool?.listExcluded?.()||[]).map(x=>norm(x.word)))){
    let known=0,review=0,excluded=0;
    const isDaily=activeKey==='daily',dSet=isDaily?(activeDailyCache||dailyWordSet()):null,recs=isDaily?(activeWeakCache||weakRecordMap()):null;
    src.forEach(x=>{
      if(excludedKeys.has(norm(x.word))){excluded++;return;}
      const s=isDaily?personalUnifiedStatus(x.word,mem,excludedKeys,dSet,recs):statusFromMemory(x.word,activeKey,mem);
      if(s==='excluded'){excluded++;return;}
      if(s==='know')known++;else if(s==='fuzzy'||s==='dont')review++;
    });
    return {total:src.length,known,review,excluded,unchecked:Math.max(0,src.length-known-review-excluded)};
  }
  function updateStats(src=sourceFor(),mem=memoryFor(),excludedKeys){
    const s=computeStats(src,mem,excludedKeys);
    const isDaily=activeKey==='daily';
    const vEl=$('vocabCount'),kEl=$('knownCount'),rEl=$('reviewCount');
    if(vEl){
      vEl.textContent=isDaily?s.excluded:s.unchecked;
      const vBtn=vEl.closest('button'),vSpan=vBtn&&vBtn.querySelector('span');
      if(vSpan)vSpan.textContent=isDaily?'退出训练':'还没测过';
      if(vBtn){vBtn.title=isDaily?'查看已退出训练的词':'查看当前词库还没判断的词';vBtn.onclick=isDaily?(e=>{e&&e.preventDefault();setView('excluded')}):(e=>{e&&e.preventDefault();setView('')});}
    }
    if(kEl)kEl.textContent=s.known;
    if(rEl){
      rEl.textContent=s.review;
      const rBtn=rEl.closest('button'),rSpan=rBtn&&rBtn.querySelector('span');
      if(rSpan)rSpan.textContent=isDaily?'待强化':'待掌握';
    }
    let suffix='';if(activeView==='known')suffix=' · 查看已掌握';else if(activeView==='review')suffix=isDaily?' · 查看待强化':' · 查看待掌握';else if(activeView==='excluded')suffix=' · 查看退出训练';else if(!isPendingKey()&&activeKey!=='unknown')suffix=' · 查看还没测过的词';
    if($('dbStatus'))$('dbStatus').textContent=isDaily
      ? labelFor()+' · '+s.review+' 待强化 · '+s.known+' 已掌握 · '+s.excluded+' 退出训练 · 共 '+s.total+' 词'+suffix
      : isPendingKey()?labelFor()+' · '+s.total+' 个合法待学词 · 会了即可移出（同步后下次课程排除）':activeKey==='unknown'?labelFor()+' · '+s.total+' 个词 · 点击「翻卡」看中文、听发音，再标记会了／模糊／不会':labelFor()+' · '+s.unchecked+' 还没测过 · '+s.review+' 待掌握 · '+s.known+' 已掌握 · '+s.excluded+' 已排除 · '+s.total+' 总词'+suffix;
    if($('vocabTag'))$('vocabTag').textContent=labelFor()+' '+s.total+' 词';return s;
  }
  function currentFilterPredicate(x,mem=memoryFor(),excludedKeys=new Set()){
    if(!x||!x.word)return false;if((x.categories||[]).includes('粗口/俚语'))return false;
    const isDaily=activeKey==='daily';
    const st=isDaily?personalUnifiedStatus(x.word,mem,excludedKeys,activeDailyCache||dailyWordSet(),activeWeakCache||weakRecordMap()):statusFromMemory(x.word,activeKey,mem);
    const excluded=excludedKeys.has(norm(x.word))||st==='excluded';
    if(excluded&&activeView!=='excluded')return false;
    if(activeView==='excluded'){if(!excluded)return false}
    else if(activeView==='known'){if(st!=='know')return false}else if(activeView==='review'){if(st!=='fuzzy'&&st!=='dont')return false}else if(st&&!isPendingKey())return false;
    const q=String($('search')?.value||'').trim().toLowerCase(),cat=String($('cat')?.value||''),sab=isBipaKey()?String($('sabFilterStable')?.value||''):'';
    if(cat){if(isBipaKey()){if(String(x.theme||'')!==cat)return false}else if(!(x.categories||[]).includes(cat))return false}
    if(sab&&String(x.sab||'').toUpperCase()!==sab)return false;
    if(q&&!([x.word,x.cn,x.en,x.root,x.theme,x.example,x.example_cn,x.scene,x.scene_cn,x.note].join(' ').toLowerCase().includes(q)))return false;return true;
  }
  function renderPendingUndo(){
    let bar=$('pendingUndoBar');
    if(!isPendingKey()||!pendingUndo){if(bar)bar.remove();return}
    if(!bar){bar=document.createElement('div');bar.id='pendingUndoBar';const box=$('vocabBox');if(box)box.insertAdjacentElement('afterend',bar)}
    if(!bar)return;
    bar.style.cssText='margin:12px 0;padding:11px 14px;border:1px solid #dce3ef;border-radius:12px;background:#f8faff;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:12px';
    bar.textContent='已将 '+pendingUndo.word+' 标为会了（尚需云端同步）';
    const undo=document.createElement('button');undo.type='button';undo.textContent='撤销';undo.style.cssText='padding:7px 12px;border:1px solid #dce3ef;border-radius:8px;background:white;cursor:pointer';
    undo.onclick=()=>{
      const u=pendingUndo;if(!u)return;pendingUndo=null;
      const m=memoryFor(u.library),k=norm(u.word);
      if(u.oldWord===undefined)delete m[u.word];else m[u.word]=u.oldWord;
      if(u.oldNorm===undefined)delete m[k];else m[k]=u.oldNorm;
      persistMemory(u.library,m);
      const p=window.WeaknessPool;
      if(p){
        if(u.oldRecord&&typeof p.importRecord==='function')p.importRecord(Object.assign({},u.oldRecord,{word:u.word,status:'active'}));
        else if(typeof p.markWeak==='function')p.markWeak(u.word,u.item,u.item.memory_class==='dont'?'memory_dont':'memory_fuzzy');
      }
      populateLibraryOptions();rebuild(false);
    };
    bar.appendChild(undo);
  }
  function renderCurrent(){
    if(window.__VOCAB_UNIFIED_RENDERER_20260917__&&typeof window.renderVocab==='function')window.renderVocab();
    renderPendingUndo();
  }
  function rebuild(reset=false){
    const src=sourceFor(),mem=memoryFor();
    const excludedKeys=new Set((window.WeaknessPool?.listExcluded?.()||[]).map(x=>norm(x.word)));
    const isDaily=activeKey==='daily';
    activeDailyCache=isDaily?dailyWordSet():null;activeWeakCache=isDaily?weakRecordMap():null;
    try{
      try{DB=src.slice()}catch(e){}
      const out=src.filter(x=>currentFilterPredicate(x,mem,excludedKeys));
      try{FILTER=out;if(reset)idx=0;else if(out.length)idx=Math.min(Math.max(0,Number(idx||0)),out.length-1);else idx=0}catch(e){}
      updateStats(src,mem,excludedKeys);renderCurrent();renderBatch();return out;
    }finally{activeDailyCache=null;activeWeakCache=null;}
  }
  function setView(mode=''){
    activeView=['known','review','excluded'].includes(mode)?mode:'';if(activeView)localStorage.setItem('vocab_view_mode',activeView);else localStorage.removeItem('vocab_view_mode');
    if($('search'))$('search').value='';if($('cat'))$('cat').value='';if($('sabFilterStable'))$('sabFilterStable').value='';rebuild(true);
  }
  async function setLibrary(key,opts={}){
    key=canonicalKey(key);const mySeq=++switchSeq,lv=bipaLevelForKey(key);
    if((key==='daily'||key==='personal')&&window.SiteResources){
      if($('dbStatus'))$('dbStatus').textContent=labelFor(key)+' · 正在加载…';
      try{await Promise.all([window.SiteResources.ensureDailyVocab(),ensureSecondaryData()]);}catch(e){
        if(mySeq===switchSeq){if($('dbStatus'))$('dbStatus').textContent='个人词库加载失败，请重新选择重试';const select=$('librarySelect');if(select)select.value=activeKey;}
        return [];
      }
      if(mySeq!==switchSeq)return [];
      sourceCache.delete('daily');populateLibraryOptions();
    }
    if(isPendingKey(key)){
      if($('dbStatus'))$('dbStatus').textContent=labelFor(key)+' · 正在更新完整待学习清单…';
      try{await ensurePendingData(true)}catch(e){
        if(mySeq!==switchSeq)return [];
        const s=$('librarySelect');if(s)s.value=activeKey;
        if($('dbStatus'))$('dbStatus').textContent=labelFor(key)+' · 读取失败：'+pendingError+'（请重试）';
        return [];
      }
      if(mySeq!==switchSeq)return [];
      populateLibraryOptions();
    }
    if(lv&&!bipaReady(lv)){
      if($('dbStatus'))$('dbStatus').textContent=labelFor(key)+' · 正在加载…';
      try{await ensureBipaData(lv)}
      catch(e){
        if(mySeq!==switchSeq)return [];
        const select=$('librarySelect');if(select)select.value=activeKey;
        if($('dbStatus'))$('dbStatus').textContent=labelFor(key)+' · 加载失败：'+(e&&e.message?e.message:'请重试');
        return [];
      }
      if(mySeq!==switchSeq)return [];
    }
    saveProgress();activeKey=key;batchSelected.clear();batchPage=0;if(!isPendingKey(key))pendingUndo=null;activeView=defaultViewFor(key);localStorage.removeItem('vocab_view_mode');
    const select=$('librarySelect');if(select&&select.value!==key)select.value=key;localStorage.setItem('selected_vocab_library',key);
    if($('search'))$('search').value='';
    // The unfamiliar library is a dedicated vocabulary-card practice entry.
    if(key==='unknown'&&$('mode'))$('mode').value='flash';
    syncUiMode();rebuildCategories();if($('cat'))$('cat').value='';if($('sabFilterStable'))$('sabFilterStable').value='';
    const src=sourceFor(),mem=memoryFor(),excludedKeys=new Set((window.WeaknessPool?.listExcluded?.()||[]).map(x=>norm(x.word)));
    const isDaily=key==='daily';
    activeDailyCache=isDaily?dailyWordSet():null;activeWeakCache=isDaily?weakRecordMap():null;
    try{
      try{DB=src.slice()}catch(e){}
      const out=activeView?src.filter(x=>currentFilterPredicate(x,mem,excludedKeys)):src.filter(x=>!excludedKeys.has(norm(x.word))&&(isPendingKey(key)||!statusFromMemory(x.word,activeKey,mem))&&!(x.categories||[]).includes('粗口/俚语')); // a default view (daily → 待掌握) opens on its own filter
      try{FILTER=out;idx=opts.restore===false?0:restoreIndex(out)}catch(e){}
      updateStats(src,mem,excludedKeys);renderCurrent();renderBatch();window.dispatchEvent(new CustomEvent('vocab-library-ready',{detail:{key,total:src.length}}));return out;
    }finally{activeDailyCache=null;activeWeakCache=null;}
  }
  function move(delta){const a=Array.isArray(FILTER)?FILTER:[];if(!a.length)return;try{idx=(Number(idx||0)+delta+a.length)%a.length}catch(e){}saveProgress();renderCurrent()}
  function syncWeakness(item,v){
    if(isBipaKey()||!item||!item.word)return;const p=window.WeaknessPool;if(!p)return;
    if(v==='know'){const reason=isPendingKey()?'manual_preknown':'vocab_known';if(typeof p.markMastered==='function')p.markMastered(item.word,reason);else if(typeof p.markKnown==='function')p.markKnown(item.word,reason)}
    else if(v==='fuzzy'&&typeof p.markWeak==='function')p.markWeak(item.word,item,'memory_fuzzy');else if(v==='dont'&&typeof p.markWeak==='function')p.markWeak(item.word,item,'memory_dont');
  }
  function mark(v){
    if(!['know','fuzzy','dont'].includes(v))return;const x=currentItem();if(!x||!x.word)return;
    const m=memoryFor(),k=norm(x.word),lv=bipaLevelForKey(),pending=isPendingKey();
    if(pending&&v==='know'){
      const old=window.WeaknessPool?.get?.(x.word)||null;
      pendingUndo={word:x.word,item:x,library:activeKey,oldWord:m[x.word],oldNorm:m[k],oldRecord:old?JSON.parse(JSON.stringify(old)):null};
    }
    if(lv)m[k]=v;else{m[x.word]=v;m[k]=v}
    persistMemory(activeKey,m);syncWeakness(x,v);
    if(lv)window.dispatchEvent(new CustomEvent('bipa-memory-changed',{detail:{level:lv,word:x.word,status:v}}));
    if(pending)populateLibraryOptions();
    rebuild(false);
  }
  function emptyMessage(){
    const q=String($('search')?.value||'').trim(),cat=String($('cat')?.value||''),sab=String($('sabFilterStable')?.value||'');
    if(q||cat||sab)return '没有匹配词汇';if(activeView==='known')return '当前词库还没有标记“会了”的词。';if(activeView==='review')return '当前词库没有“模糊 / 不会”的词。';if(isPendingKey())return '此词库待学词已经清零 ✓';return '当前词库的词都测过了 ✓';
  }
  function speak(text){
    if(typeof window.speak==='function'&&window.speak!==speak)return window.speak(text);
    // 统一语音模块未载入时明确失败，不再用本机语音或第三方在线音频回退。
    if(String(text||'').trim())alert('印尼语朗读模块未能载入，已停止播放，请刷新页面后再试。');
  }
  async function translateZh(word){const w=String(word||'').trim();if(!w)return '';try{const r=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=id&tl=zh-CN&dt=t&q='+encodeURIComponent(w),{cache:'no-store'});if(!r.ok)return '';const data=await r.json();return Array.isArray(data?.[0])?data[0].map(x=>Array.isArray(x)?x[0]:'').join('').trim():''}catch(e){return ''}}
  async function fillMissingUnknownMeanings(){
    const map=localUnknownMap();let changed=false;
    for(const [key,item] of Object.entries(map)){if(!item||!item.word||!missingMeaning(item.cn))continue;const shared=sharedUnknownWords().find(x=>norm(x.word)===norm(item.word));if(shared&&!missingMeaning(shared.cn)){item.cn=shared.cn;map[key]=item;changed=true;continue}const k=norm(item.word);if(meaningAttempts.has(k))continue;meaningAttempts.add(k);const zh=await translateZh(item.word);if(zh){item.cn=zh;map[key]=item;changed=true}}
    if(changed){localStorage.setItem('indo_unknown_words',JSON.stringify(map));populateLibraryOptions();if(activeKey==='unknown')setLibrary('unknown')}
  }
  function batchRows(){
    const records=weakRecordMap(),isDaily=activeKey==='daily',dSet=isDaily?dailyWordSet():null;
    const excludedKeys=new Set([...records.entries()].filter(([,x])=>(x.reasons||[]).includes('training_excluded')).map(([k])=>k));
    const base=batchFilter==='excluded'?[...records.values()].filter(x=>(x.reasons||[]).includes('training_excluded')):sourceFor();
    const mem=memoryFor(),q=batchQuery.trim().toLowerCase();
    return base.filter(x=>{
      const word=String(x.word||''),k=norm(word),record=records.get(k);
      const st=isDaily?personalUnifiedStatus(word,mem,excludedKeys,dSet,records):statusFromMemory(word,activeKey,mem);
      const excluded=excludedKeys.has(k)||st==='excluded';
      if(q&&!([word,x.cn||'',x.en||''].join(' ').toLowerCase().includes(q)))return false;
      if(batchFilter==='mastered'&&(excluded||!(isDaily?st==='know':(record?.status==='mastered'||st==='know'))))return false;
      if(batchFilter==='review'&&(excluded||!['fuzzy','dont'].includes(st)))return false;
      return true;
    }).map(x=>Object.assign({},x,{_batchRecord:records.get(norm(x.word))||null,_unifiedState:isDaily?personalUnifiedStatus(x.word,mem,excludedKeys,dSet,records):null}));
  }
  // UI labels only: legacy local "know" is distinct from synced mastered.
  function batchStatusLabel(record,localStatus,unifiedState){
    if((record?.reasons||[]).includes('training_excluded')||unifiedState==='excluded')return '已排除';
    if(unifiedState==='know'||record?.status==='mastered')return '已掌握';
    if(unifiedState==='fuzzy'||unifiedState==='dont')return '待强化';
    if(localStatus==='know')return '本地标记会了';
    if(localStatus==='fuzzy')return '模糊';
    if(localStatus==='dont')return '不会';
    if(record?.status==='active')return '待强化';
    return '未标记';
  }
  function renderBatch(){
    const panel=$('vocabBatchManager'),toggle=$('vocabBatchToggle');if(!panel)return;
    panel.hidden=!batchOpen;if(toggle){toggle.textContent=batchOpen?'收起批量管理':'批量管理';toggle.setAttribute('aria-expanded',String(batchOpen));}
    if(!batchOpen)return;
    const rows=batchRows(),pages=Math.max(1,Math.ceil(rows.length/BATCH_PAGE_SIZE));
    batchPage=Math.min(batchPage,pages-1);const page=rows.slice(batchPage*BATCH_PAGE_SIZE,(batchPage+1)*BATCH_PAGE_SIZE);
    const escAttr=v=>esc(v).replace(/"/g,'&quot;');
    const mem=memoryFor();
    const prevScroll=$('vocabBatchList')?.scrollTop||0;
    panel.innerHTML=
      '<div class="vocabBatchHead"><strong>批量管理</strong><span>仅管理训练资格，不删除词卡或历史记录</span></div>'+
      '<div class="vocabBatchTools"><input id="vocabBatchSearch" aria-label="搜索批量管理词汇" placeholder="搜索词语／中文" value="'+escAttr(batchQuery)+'">'+
      '<select id="vocabBatchFilter" aria-label="筛选词汇"><option value="all">当前词库全部</option><option value="review">待强化（模糊／不会）</option><option value="mastered">已掌握</option><option value="excluded">退出训练（全部）</option></select></div>'+
      '<div class="vocabBatchMeta">共 '+rows.length+' 个词 · 本页 '+page.length+' 个（第 '+(batchPage+1)+'／'+pages+' 页，每页最多 '+BATCH_PAGE_SIZE+' 个）· 已选 '+batchSelected.size+' 个 · 列表可向下滚动</div>'+
      '<div id="vocabBatchList" class="vocabBatchList">'+(page.length?page.map(x=>{
        const word=String(x.word),state=batchStatusLabel(x._batchRecord,statusFromMemory(word,activeKey,mem),x._unifiedState);
        return '<label class="vocabBatchRow"><input type="checkbox" data-batch-word="'+escAttr(word)+'" '+(batchSelected.has(norm(word))?'checked':'')+'><span><b>'+esc(word)+'</b> · '+esc(x.cn||'')+'</span><small>'+esc(state)+'</small></label>';
      }).join(''):'<div class="vocabBatchEmpty">没有匹配的词</div>')+'</div>'+
      '<div class="vocabBatchActions"><button type="button" id="vocabBatchSelectPage">选择本页</button><button type="button" id="vocabBatchClear">清空选择</button><button type="button" id="vocabBatchPrev" '+(batchPage===0?'disabled':'')+'>上一页</button><button type="button" id="vocabBatchNext" '+(batchPage>=pages-1?'disabled':'')+'>下一页</button></div>'+
      '<div class="vocabBatchActions"><select id="vocabBatchReason" aria-label="排除原因"><option value="rare">太冷门／没必要</option><option value="easy">太简单／已熟练</option></select>'+
      '<button type="button" id="vocabBatchExclude">不再训练</button><button type="button" id="vocabBatchMastered">标记已掌握</button><button type="button" id="vocabBatchRestore">恢复训练</button></div>';
    $('vocabBatchFilter').value=batchFilter;
    $('vocabBatchList').scrollTop=prevScroll;
    $('vocabBatchSearch').oninput=function(){const p=this.selectionStart;batchQuery=this.value;batchPage=0;renderBatch();const next=$('vocabBatchSearch');next.focus();try{next.setSelectionRange(p,p)}catch(e){}};
    $('vocabBatchFilter').onchange=function(){batchFilter=this.value;batchPage=0;batchSelected.clear();renderBatch()};
    panel.querySelectorAll('[data-batch-word]').forEach(c=>c.onchange=function(){if(this.checked)batchSelected.add(norm(this.getAttribute('data-batch-word')));else batchSelected.delete(norm(this.getAttribute('data-batch-word')));renderBatch()});
    $('vocabBatchSelectPage').onclick=()=>{page.forEach(x=>batchSelected.add(norm(x.word)));renderBatch()};
    $('vocabBatchClear').onclick=()=>{batchSelected.clear();renderBatch()};
    $('vocabBatchPrev').onclick=()=>{batchPage--;renderBatch()};
    $('vocabBatchNext').onclick=()=>{batchPage++;renderBatch()};
    for(const [id,act] of [['vocabBatchExclude','exclude'],['vocabBatchMastered','mastered'],['vocabBatchRestore','restore']]){
      $(id).onclick=()=>{
        if(!batchSelected.size)return;
        const words=[...batchSelected];
        if(!window.confirm('确认对 '+words.length+' 个词执行'+(act==='exclude'?'「不再训练」':act==='mastered'?'「已掌握」':'「恢复训练」')+'吗？'))return;
        const count=window.WeaknessPool?.updateTrainingBatch?.(words,act,$('vocabBatchReason').value)||0;
        if(act==='mastered'){
          const m=normalMem();words.forEach(w=>m[w]='know');persistMemory('master',m);
          if(isBipaKey()){const b=memoryFor(),inCurrent=new Set(sourceFor().map(x=>norm(x.word)));words.filter(w=>inCurrent.has(w)).forEach(w=>b[w]='know');persistMemory(activeKey,b);}
        }
        batchSelected.clear();rebuild(false);renderBatch();
        if(!count)window.alert('没有需要更改的词');
      };
    }
  }
  function toggleBatch(){batchOpen=!batchOpen;batchSelected.clear();batchPage=0;renderBatch();}
  function excludeCurrent(kind){
    const item=currentItem();if(!item)return;
    window.WeaknessPool?.updateTrainingBatch?.([item.word],'exclude',kind==='easy'?'easy':'rare');
    rebuild(false);
  }
  function restoreCurrent(){
    const item=currentItem();if(!item)return;
    window.WeaknessPool?.updateTrainingBatch?.([item.word],'restore');
    rebuild(false);
  }
  function bindControls(){
    const select=ensureLibrarySelect();if(select)select.onchange=function(){void setLibrary(this.value)};
    const search=$('search');if(search)search.oninput=()=>rebuild(true);const cat=$('cat');if(cat)cat.onchange=()=>rebuild(true);const mode=$('mode');if(mode)mode.onchange=()=>renderCurrent();
    const known=$('knownCount')?.closest('button');if(known)known.onclick=e=>{e&&e.preventDefault();setView('known')};const review=$('reviewCount')?.closest('button');if(review)review.onclick=e=>{e&&e.preventDefault();setView('review')};ensureGradeSelect();
  }
  function installOwnership(){
    window.loadDB=()=>setLibrary(activeKey,{restore:true});try{loadDB=window.loadDB}catch(e){}
    window.applyFilter=()=>rebuild(true);try{applyFilter=window.applyFilter}catch(e){}
    window.showKnownWords=()=>setView('known');try{showKnownWords=window.showKnownWords}catch(e){}
    window.showReviewWords=()=>setView('review');window.showUncheckedWords=()=>setView('');window.mark=mark;try{mark=window.mark}catch(e){}
    window.nextWord=()=>move(1);try{nextWord=window.nextWord}catch(e){}
    window.switchVocabLibrary=setLibrary;window.openMasterVocabulary=()=>setLibrary('master');window.refreshMasterVocabulary=()=>setLibrary('master');
    window.getUnfamiliarVocabulary=unknownWords;window.refreshUnknownLibrary=()=>{sourceCache.delete('unknown');populateLibraryOptions();if(activeKey==='unknown')setLibrary('unknown')};
    if(typeof window.speak!=='function')window.speak=speak;
  }
  function prepareHiddenLibrary(stored){
    activeKey=stored;activeView=defaultViewFor(stored);const select=$('librarySelect');if(select)select.value=stored;syncUiMode();
    const count=libraryCount(stored);if($('vocabTag'))$('vocabTag').textContent=labelFor(stored)+' '+count+' 词';
    const sec=$('vocab');if(!sec)return;
    const open=()=>{if(!sec.classList.contains('active'))return;vocabOpenObserver&&vocabOpenObserver.disconnect();vocabOpenObserver=null;void setLibrary(stored,{restore:true})};
    if(sec.classList.contains('active'))open();else{vocabOpenObserver=new MutationObserver(open);vocabOpenObserver.observe(sec,{attributes:true,attributeFilter:['class']})}
  }
  function init(){
    if(initPromise)return initPromise;
    initPromise=(async function(){
      if(installed)return true;ensureLibrarySelect();await ensureMasterData();
      try{await ensurePendingData()}catch(e){console.warn('[pending vocab]',e)}
      populateLibraryOptions();bindControls();installOwnership();
      const stored=canonicalKey(localStorage.getItem('selected_vocab_library')||$('librarySelect')?.value||'daily');prepareHiddenLibrary(stored);
      window.addEventListener('vocab-bank-ready',()=>{sourceCache.delete('daily');sourceCache.delete('top1000');populateLibraryOptions();if(!$('vocab')?.classList.contains('active')&&$('vocabTag'))$('vocabTag').textContent=labelFor(activeKey)+' '+libraryCount(activeKey)+' 词';});
      window.addEventListener('unknown-vocab-changed',()=>{sourceCache.delete('unknown');populateLibraryOptions();if(activeKey==='unknown'&&$('librarySelect')?.value==='unknown'&&$('vocab')?.classList.contains('active'))void setLibrary('unknown')});
      window.addEventListener('master-core-locked',()=>{sourceCache.delete('master');populateLibraryOptions();if(activeKey==='master'&&$('librarySelect')?.value==='master'&&$('vocab')?.classList.contains('active'))void setLibrary('master')});
      // Batched, local-only refresh: no polling or whole-page MutationObserver.
      const scheduleWeakRefresh=()=>{
        if(pendingRefreshQueued)return;
        pendingRefreshQueued=true;
        queueMicrotask(()=>{
          pendingRefreshQueued=false;populateLibraryOptions();
          if($('vocab')?.classList.contains('active'))rebuild(false);
        });
      };
      window.addEventListener('weak-pool-changed',scheduleWeakRefresh);
      window.addEventListener('weakness-sync-completed',e=>{if(e&&e.detail&&e.detail.changed)scheduleWeakRefresh();});
      window.addEventListener('storage',e=>{if(e&&e.key==='indo_weak_pool_v1')scheduleWeakRefresh();});
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden||!isPendingKey(activeKey)||!$('vocab')?.classList.contains('active'))return;
        ensurePendingData(true).then(()=>{
          populateLibraryOptions();rebuild(false);
        }).catch(e=>{if($('dbStatus'))$('dbStatus').textContent='待学习清单刷新失败：'+(e&&e.message||'网络错误')});
      });
      window.addEventListener('beforeunload',saveProgress);dataReady=true;installed=true;window.dispatchEvent(new CustomEvent('vocab-controller-ready',{detail:{key:activeKey}}));return true;
    })().catch(e=>{initPromise=null;installed=false;dataReady=false;throw e});return initPromise;
  }

  window.VocabController={
    init,rebuild,setLibrary,setView,mark,move,toggleBatch,excludeCurrent,restoreCurrent,renderBatch,sourceFor,statusOf,currentItem,updateStats,emptyMessage,speak,activeKey:()=>activeKey,activeView:()=>activeView,isBipa:()=>isBipaKey(),bipaLevel:()=>bipaLevelForKey(),refresh:function(reset=false){bindControls();installOwnership();syncUiMode();rebuildCategories();return rebuild(reset)},dataReady:()=>dataReady
  };
  if(document.readyState==='complete')setTimeout(init,0);else window.addEventListener('load',()=>setTimeout(init,0),{once:true});
})();
