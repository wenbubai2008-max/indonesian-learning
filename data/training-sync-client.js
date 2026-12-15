// 2026-10-14: cross-device sync for the three training schedules (quick practice, listening, automatic training).
// Uses the same Worker address and key as the weakness sync ("弱项强化 → 学习状态同步"). The Worker must have the
// /training endpoint (cloudflare/weakness-sync-worker.js, 2026-10-14); until it is redeployed the endpoint answers
// 404 and this client quietly does nothing, so nothing on the page changes.
(function(){
  if(window.__trainingSyncLoaded)return;
  window.__trainingSyncLoaded=true;
  const CFG_KEY='indo_weak_sync_config_v1',META_KEY='indo_training_sync_meta_v1',DEVICE_KEY='indo_weak_sync_device_v1';
  const MODES={quick:{key:'indo_quick_practice_state',field:'last',event:'quick-practice-updated'},
    listen:{key:'indo_listen_stats_v1',field:'last_at',event:'listening-weakness-updated'},
    auto:{key:'indo_automation_training_state_v1',field:'last_at',event:'automation-training-updated'}};
  const DEBOUNCE_MS=10000,RETRY_404_MS=6*3600000;
  // 2026-10-16: lesson-end recall (indo_lesson_recall_v1 → words). Synced only after the Worker answers GET /training
  // with modes.recall (Worker updated); before that it stays on this device and the lesson shows "仅本机保存".
  // Merge = LessonRecall.mergeRecord: one entry per word per day, the earliest attempt of that day wins on every device.
  const RECALL_KEY='indo_lesson_recall_v1';
  function recallTs(r){return Math.max(0,...((r&&Array.isArray(r.hist)?r.hist:[r]).map(h=>ts(h&&h.at))));}
  function mergeRecallWords(local,remote){
    const fn=window.LessonRecall&&window.LessonRecall.mergeRecord;if(typeof fn!=='function')return {merged:local,changed:0};
    const out=Object.assign({},local);let changed=0;
    Object.keys(remote||{}).forEach(rk=>{const k=norm(rk),m=fn(out[k],remote[rk]);if(m&&JSON.stringify(m)!==JSON.stringify(out[k]||null)){out[k]=m;changed++;}});
    return {merged:out,changed};
  }
  // 2026-12-07 (user-approved, REGRESSION-GUARD §66): lesson completion ("我学完了", localStorage done_YYYY-MM-DD_am|pm = '1')
  // is shared too, once the Worker answers GET /training with modes.done (Worker redeployed). Completion is only ever added.
  const DONE_RE=/^done_(\d{4}-\d{2}-\d{2}_(?:am|pm))$/;
  function doneKeys(){const out=[];try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i),m=DONE_RE.exec(k||'');if(m&&localStorage.getItem(k)==='1')out.push(m[1]);}}catch(e){}return out.sort();}
  let timer=null,busy=false,lastSig='',remoteModes=null;
  function norm(s){return String(s||'').trim().toLowerCase();}
  function ts(v){if(!v)return 0;if(typeof v==='number')return v;const n=Date.parse(String(v).replace(' ','T'));return Number.isFinite(n)?n:0;}
  function readObj(k){try{const x=JSON.parse(localStorage.getItem(k)||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch(e){return {};}}
  function writeObj(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(e){return false;}}
  function cfg(){const x=readObj(CFG_KEY);return {endpoint:String(x.endpoint||'').replace(/\/+$/,''),key:String(x.key||'')};}
  function meta(){return readObj(META_KEY);}
  // Newest practice time wins per word; local keys keep their original spelling.
  function mergeMode(local,remote,field){
    const out=Object.assign({},local),index={};let changed=0;
    Object.keys(out).forEach(k=>{index[norm(k)]=k;});
    Object.keys(remote||{}).forEach(rk=>{
      const r=remote[rk];if(!r||typeof r!=='object'||Array.isArray(r))return;
      const n=norm(rk),lk=index[n],l=lk!==undefined?out[lk]:null;
      if(!l||ts(r[field])>ts(l[field])){const key=lk!==undefined?lk:rk;out[key]=r;index[n]=key;changed++;}
    });
    return {merged:out,changed};
  }
  function indexed(rows){const out=Object.create(null);Object.keys(rows||{}).forEach(k=>{out[norm(k)]=rows[k]});return out;}
  function delta(local,field,remote){const out={},index=indexed(remote);Object.keys(local).forEach(k=>{const r=local[k],old=index[norm(k)];if(r&&typeof r==='object'&&(!old||ts(r[field])>ts(old[field])))out[k]=r;});return out;}
  function recallDelta(local,remote){
    const out={},index=indexed(remote),merge=window.LessonRecall?.mergeRecord;
    Object.keys(local).forEach(k=>{
      const r=local[k],old=index[norm(k)];
      if(!r)return;
      if(!old){out[k]=r;return;}
      if(typeof merge==='function'){
        const merged=merge(old,r),canonical=merge(null,old);
        if(JSON.stringify(merged)!==JSON.stringify(canonical))out[k]=r;
      }else if(recallTs(r)>recallTs(old))out[k]=r;
    });return out;
  }
  async function call(method,body){
    const c=cfg();if(!c.endpoint||!c.key)return null;
    const res=await fetch(c.endpoint+'/training',{method,headers:{'content-type':'application/json','x-sync-key':c.key},body:body?JSON.stringify(body):undefined,cache:'no-store'});
    if(res.status===404){const m=meta();m.unsupported_until=Date.now()+RETRY_404_MS;writeObj(META_KEY,m);return null;}
    if(!res.ok)throw new Error('training sync '+res.status);
    return res.json();
  }
  function supported(){const m=meta();return !(m.unsupported_until&&Date.now()<m.unsupported_until);}
  async function pull(){
    remoteModes=null;const data=await call('GET');if(!data)return 0;
    if(!data.modes||typeof data.modes!=='object'||Array.isArray(data.modes))throw Error('training sync invalid response');
    remoteModes=data.modes;
    // 2026-10-25: remember the last successful pull so the ability panel can say whether its numbers are complete.
    {const m=meta();m.last_pull=new Date().toISOString();writeObj(META_KEY,m);}
    let total=0;
    const m0=meta(),sup=!!(data.modes.recall&&typeof data.modes.recall==='object');
    if(!!m0.recall_supported!==sup){m0.recall_supported=sup;writeObj(META_KEY,m0);try{window.dispatchEvent(new CustomEvent('training-sync-recall'));}catch(e){}}
    if(sup){
      const st=readObj(RECALL_KEY),r=mergeRecallWords(st.words&&typeof st.words==='object'?st.words:{},data.modes.recall);
      if(r.changed){st.version=1;st.words=r.merged;if(writeObj(RECALL_KEY,st)){total+=r.changed;try{window.dispatchEvent(new CustomEvent('lesson-recall-updated',{detail:{source:'training-sync'}}));}catch(e){}}}
    }
    {const m1=meta(),dsup=!!(data.modes.done&&typeof data.modes.done==='object');if(!!m1.done_supported!==dsup){m1.done_supported=dsup;writeObj(META_KEY,m1);}
      if(dsup){let added=0;Object.keys(data.modes.done).forEach(k=>{if(/^\d{4}-\d{2}-\d{2}_(?:am|pm)$/.test(k)&&localStorage.getItem('done_'+k)!=='1'){try{localStorage.setItem('done_'+k,'1');added++;}catch(e){}}});
        if(added){total+=added;try{if(typeof window.updateHome==='function')window.updateHome();window.dispatchEvent(new CustomEvent('lesson-done-synced',{detail:{source:'training-sync',added}}));}catch(e){}}}}
    Object.keys(MODES).forEach(mode=>{
      const def=MODES[mode],r=mergeMode(readObj(def.key),data.modes[mode]||{},def.field);
      if(r.changed&&writeObj(def.key,r.merged)){total+=r.changed;try{window.dispatchEvent(new CustomEvent(def.event,{detail:{source:'training-sync'}}));}catch(e){}}
    });
    return total;
  }
  async function push(){
    if(!remoteModes)await pull();if(!remoteModes)return 0;
    const remote=remoteModes;remoteModes=null;
    const m=meta(),since=m.pushed||{},modes={},next={};let n=0;
    Object.keys(MODES).forEach(mode=>{
      const def=MODES[mode],d=delta(readObj(def.key),def.field,remote[mode]);
      const keys=Object.keys(d);if(!keys.length)return;modes[mode]=d;n+=keys.length;
      next[mode]=Math.max(Number(since[mode]||0),...keys.map(k=>ts(d[k][def.field])));
    });
    if(m.recall_supported){
      const words=readObj(RECALL_KEY).words||{},since0=Number(since.recall||0),d=recallDelta(words,remote.recall);
      const keys=Object.keys(d);if(keys.length){modes.recall=d;n+=keys.length;next.recall=Math.max(since0,...keys.map(k=>recallTs(d[k])));}
    }
    let doneNew=[];
    if(m.done_supported){doneNew=doneKeys().filter(k=>!Object.prototype.hasOwnProperty.call(remote.done||{},k));if(doneNew.length){const at=Date.now();modes.done=Object.fromEntries(doneNew.map(k=>[k,{at}]));n+=doneNew.length;}}
    if(!n)return 0;
    const entries=Object.entries(modes).map(([mode,rows])=>[mode,Object.entries(rows)]);
    const count=Math.max(...entries.map(([,rows])=>Math.ceil(rows.length/5000)));
    for(let i=0;i<count;i++){
      if(i)await new Promise(resolve=>setTimeout(resolve,1200));
      const part=Object.fromEntries(entries.filter(([,rows])=>rows.length>i*5000).map(([mode,rows])=>[mode,Object.fromEntries(rows.slice(i*5000,(i+1)*5000))]));
      const res=await call('POST',{modes:part,device_id:localStorage.getItem(DEVICE_KEY)||''});
      if(!res||!res.ok)throw Error('training sync not acknowledged');
    }
    {const m2=meta();if(doneNew.length)m2.done_pushed=[...new Set([...(Array.isArray(m2.done_pushed)?m2.done_pushed:[]),...doneNew])].sort().slice(-1000);m2.pushed=Object.assign({},m2.pushed||{},next);m2.last_push=new Date().toISOString();writeObj(META_KEY,m2);}
    return n;
  }
  function signature(){return JSON.stringify([Object.keys(MODES).map(m=>MODES[m].key).concat(RECALL_KEY).map(k=>localStorage.getItem(k)||''),doneKeys()]);}
  function recallStatus(){const c=cfg();return c.endpoint&&c.key&&meta().recall_supported?'synced':'local';}
  async function run(){
    const c=cfg();if(busy||!c.endpoint||!c.key||!supported())return;
    busy=true;
    try{await pull();if(!remoteModes)return;const sentSig=signature();await push();if(supported())lastSig=sentSig;}catch(e){}finally{busy=false;}
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(run,DEBOUNCE_MS);}
  Object.keys(MODES).map(m=>MODES[m].event).concat('lesson-recall-updated','listening-answer-recorded').forEach(ev=>window.addEventListener(ev,e=>{if(!(e&&e.detail&&e.detail.source==='training-sync'))schedule();}));
  window.addEventListener('online',()=>schedule());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule();else if(signature()!==lastSig)run();});
  setInterval(()=>{if(signature()!==lastSig)schedule();},60000);
  window.TrainingSync={run,pull,push,mergeMode,mergeRecallWords,recallStatus};
  if(document.readyState==='complete')setTimeout(run,2000);else window.addEventListener('load',()=>setTimeout(run,2000),{once:true});
})();
