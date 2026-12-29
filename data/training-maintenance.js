(function(){
  'use strict';
  // 2026-12-07 (user-approved): "看中文选印尼语" prompts must not contain the answer word itself
  // (e.g. bakti = "奉献；服务；尽心履责，常见于 kerja bakti"). Drops the bracket / clause that holds the word; display only.
  function cnPromptWithoutWord(cn,word){
    cn=String(cn==null?'':cn);const w=String(word==null?'':word).trim();if(!cn||!w)return cn;
    const L='A-Za-z\\u00C0-\\u024F';
    const re=new RegExp('(^|[^'+L+'])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^'+L+'])','i');
    if(!re.test(cn))return cn;
    let out=cn.replace(/[（(][^（）()]*[）)]/g,function(g){return re.test(g)?'':g;});
    out=out.split(/([；;])/).map(function(seg){
      if(/^[；;]$/.test(seg)||!re.test(seg))return seg;
      return seg.split(/([，,、])/).filter(function(p,i,a){return !re.test(p);}).join('').replace(/^[，,、\s]+|[，,、\s]+$/g,'');
    }).join('');
    out=out.replace(/([；;]\s*){2,}/g,'；').replace(/^[；;，,、\s]+|[；;，,、\s（(]+$/g,'').trim();
    if(!out||re.test(out))out=cn.replace(new RegExp(re.source,'gi'),'$1…');
    return out;
  }
  window.cnPromptWithoutWord=cnPromptWithoutWord;
  function style(){if(document.getElementById('homeUpgradeV2Style'))return;var s=document.createElement('style');s.id='homeUpgradeV2Style';s.textContent='#home .v2-wide{grid-column:1/-1}.v2-refresh{display:flex;justify-content:flex-end;margin-bottom:10px}.v2-note{background:#f8faff;border-radius:12px;padding:12px 14px;color:#4b5a70;line-height:1.65}.v2-q{border:1px solid var(--line);border-radius:13px;padding:13px;margin-top:10px}.v2-opts{display:flex;gap:7px;flex-wrap:wrap;margin-top:9px}.v2-opts button{border:1px solid var(--line);background:#fff;border-radius:9px;padding:8px 11px}.v2-opts .v2-ok{background:#edf9f0;border-color:#74be86;color:#17652d}.v2-opts .v2-bad{background:#fff0ef;border-color:#dd8a83;color:#9d2f28}.v2-result{font-size:13px;color:#607087;margin-top:7px}.v2-weak{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}.v2-card{border:1px solid var(--line);border-radius:13px;padding:12px;background:#fbfcff}.v2-card>div{display:flex;justify-content:space-between;gap:8px}.v2-card b{font-size:19px}.v2-card span{font-size:12px;color:var(--blue);background:#eef3ff;border-radius:999px;padding:4px 7px}.v2-card strong{display:block;margin-top:7px}.v2-ex{color:#58677d;line-height:1.6;margin:10px 0 3px}.v2-excn{color:#826a57;line-height:1.5;margin:0 0 9px}.v2-rhead h3{font-size:25px;margin:12px 0 4px}.v2-title{cursor:text}.v2-title-cn{color:#667085;font-size:16px;margin-top:4px}.v2-reading{font-size:20px;line-height:2;background:#f8faff;border-left:4px solid #91ace8;border-radius:14px;padding:20px;margin-top:14px;text-align:left}.v2-actions{display:flex;gap:8px;margin-top:11px;flex-wrap:wrap}.v2-cn{display:none;background:#fffaf4;color:#705a47;border-radius:12px;padding:15px;line-height:1.8;margin-top:10px}.v2-cn.show{display:block}@media(max-width:700px){#home .v2-wide{grid-column:auto}.v2-weak{grid-template-columns:1fr}.v2-reading{font-size:18px;padding:15px}}';document.head.appendChild(s);}
  style();

  // Data-only startup migrations. UI modules are not required for the original signal/certification timing.
  let didInitialQuickSync=false,quickMetadataPending=false;
  function norm(s){return String(s||'').trim().toLowerCase();}
  function pool(){return window.WeaknessPool||null;}
  function practiceState(){try{return JSON.parse(localStorage.getItem('indo_quick_practice_state')||'{}')||{};}catch(e){return {};}}
  function stateMap(){try{const x=JSON.parse(localStorage.getItem('indo_automation_training_state_v1')||'');return x&&typeof x==='object'?x:{};}catch(e){return {};}}
  function buildSourceMap(targetKeys=null){
    const out={};
    [].concat(window.DAILY_VOCAB_DB||[],window.UNFAMILIAR_VOCAB_DB||[],window.MASTER_VOCAB_OBJECTS||[]).forEach(function(x){
      if(!x||!x.word)return;
      const k=norm(x.word);if(targetKeys&&!targetKeys.has(k))return;
      const old=out[k]||{};
      out[k]=Object.assign({},old,x);
      if(!out[k].cn&&old.cn)out[k].cn=old.cn;
      if(!out[k].root&&old.root)out[k].root=old.root;
      if(!out[k].root_cn&&old.root_cn)out[k].root_cn=old.root_cn;
      if(!out[k].example)out[k].example=x.example||((x.contexts||[]).slice(-1)[0])||old.example||'';
      if(!out[k].example_cn)out[k].example_cn=x.example_cn||old.example_cn||'';
    });
    return out;
  }
  function initialQuickSync(){
    if(didInitialQuickSync)return;didInitialQuickSync=true;
    const wp=pool();if(!wp||typeof wp.syncSignals!=='function')return;
    try{
      const ps=practiceState(),targets=new Set(Object.entries(ps).filter(([k,p])=>norm(k)&&p&&p.wrong>0&&Number(p.streak||0)<3).map(([k])=>norm(k)));
      // Use the exact syncSignals predicate. No eligible history means no bank read;
      // otherwise copy only matching word metadata, with the original merge precedence.
      const pending=targets.size&&window.SiteResources&&(!window.SiteResources.banksReady()||!window.MASTER_VOCAB_OBJECTS?.length);
      quickMetadataPending=!!pending;
      wp.syncSignals(targets.size&&!pending?buildSourceMap(targets):{}, {}, ps);
    }catch(e){}
  }

  function enrichQuickHistory(){
    if(!quickMetadataPending||!window.SiteResources?.banksReady()||!window.MASTER_VOCAB_OBJECTS?.length)return;
    const wp=pool();if(!wp||typeof wp.enrich!=='function')return;
    const ps=practiceState(),targets=new Set(Object.entries(ps).filter(([k,p])=>norm(k)&&p&&p.wrong>0&&Number(p.streak||0)<3).map(([k])=>norm(k)));
    const map=buildSourceMap(targets);
    for(const k of targets)if(map[k]&&wp.get(k))wp.enrich(k,map[k]);
    quickMetadataPending=false;
  }
  const STABLE_CLEARS=['automation_fail','memory_dont','memory_fuzzy','bipa_secondary_dont','bipa_secondary_fuzzy','manual_unknown','seed_unfamiliar','quick_wrong','lesson_wrong','weak'];
  function certifyStable(wp,word){
    if(!wp||typeof wp.removeReasons!=='function')return;
    wp.removeReasons(word,STABLE_CLEARS,true,'automation_stable');
    const x=typeof wp.get==='function'?wp.get(word):null;
    if(x&&wp.unifiedStatusForRecord(x)==='active'&&!(x.reasons||[]).length&&typeof wp.markMastered==='function')wp.markMastered(word,'automation_stable');
  }
  // Words that already reached stable before the fix: apply the same certification once they are loaded.
  function backfillStable(){
    const wp=window.WeaknessPool;if(!wp||typeof wp.get!=='function')return;
    const states=stateMap();
    Object.keys(states).forEach(function(k){
      const st=states[k];if(!st||st.status!=='stable')return;
      const x=wp.get(st.word||k);
      const ts=v=>typeof v==='number'?v:(Date.parse(v||'')||0);
      const verified=ts(st.last_at);
      if(x&&verified&&wp.unifiedStatusForRecord(x)==='active'&&verified>=Math.max(ts(x.updated_at),ts(x.last_seen),ts(x.last_wrong),ts(x.last_review),ts(x.last_mastered)))certifyStable(wp,st.word||k);
    });
  }
  function boot(){if(!pool()){setTimeout(boot,80);return;}initialQuickSync();}
  window.TrainingMaintenance=Object.freeze({buildSourceMap,certifyStable,enrichQuickHistory});
  ['vocab-bank-ready','vocab-controller-ready'].forEach(ev=>window.addEventListener(ev,enrichQuickHistory));
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  setTimeout(function(){try{backfillStable();}catch(e){}},1500);
})();
