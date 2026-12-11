(function(){
  'use strict';
  // Data-only startup migrations. UI modules are not required for the original signal/certification timing.
  let didInitialQuickSync=false,quickMetadataPending=false;
  function norm(s){return String(s||'').trim().toLowerCase();}
  function pool(){return window.WeaknessPool||null;}
  function practiceState(){try{return JSON.parse(localStorage.getItem('indo_quick_practice_state')||'{}')||{};}catch(e){return {};}}
  function stateMap(){try{const x=JSON.parse(localStorage.getItem('indo_automation_training_state_v1')||'');return x&&typeof x==='object'?x:{};}catch(e){return {};}}
  function buildSourceMap(targetKeys=null){
    const out={};
    [].concat(window.DAILY_VOCAB_DB||[],window.EMBEDDED_DB||[],window.UNFAMILIAR_VOCAB_DB||[],window.MASTER_VOCAB_OBJECTS||[]).forEach(function(x){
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
  function boot(){if(!pool()){setTimeout(boot,80);return;}initialQuickSync();}
  window.TrainingMaintenance=Object.freeze({buildSourceMap,certifyStable,enrichQuickHistory});
  ['vocab-bank-ready','vocab-controller-ready'].forEach(ev=>window.addEventListener(ev,enrichQuickHistory));
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  setTimeout(function(){try{backfillStable();}catch(e){}},1500);
})();
