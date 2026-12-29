(function(){
  const KEY='indo_weak_pool_v1';
  const LEGACY_UNKNOWN='indo_unknown_words';
  const LEGACY_DISMISSED='indo_weakness_dismissed';
  const LEGACY_MEM='indo_mem';
  let legacyMigrated=false;
  let legacyMigrating=false;
  let excludedLookup=null; // Rebuilt only after a weak-pool write or another tab's update.

  function norm(s){return String(s||'').trim().toLowerCase();}
  function parse(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{};}catch(e){return {};}}
  function load(){return parse(KEY);}
  function nowISO(){return new Date().toISOString();}
  function uniq(a){return Array.from(new Set((a||[]).filter(Boolean)));}
  function same(a,b){try{return JSON.stringify(a||null)===JSON.stringify(b||null);}catch(e){return false;}}
  function save(pool){
    excludedLookup=null;
    localStorage.setItem(KEY,JSON.stringify(pool));
    window.dispatchEvent(new CustomEvent('weak-pool-changed'));
    return pool;
  }
  function ms(v){
    if(!v)return 0;
    if(typeof v==='number')return v;
    const n=Date.parse(v);return Number.isFinite(n)?n:0;
  }
  function mergeItem(old,item){
    const x=Object.assign({},old||{}),src=item||{};
    ['word','display','cn','en','root','root_cn','example','example_cn','source','source_date','session'].forEach(function(k){if(src[k]!==undefined&&src[k]!==null&&String(src[k]).trim()!=='')x[k]=src[k];});
    if(Array.isArray(src.contexts))x.contexts=uniq((x.contexts||[]).concat(src.contexts)).slice(-8);
    return x;
  }
  function ensureRecord(pool,word,item){
    const k=norm(word||(item||{}).word);if(!k)return [null,null];
    let x=mergeItem(pool[k]||{},item||{});
    x.word=x.word||word||k;x.display=x.display||x.word;
    x.status=x.status||'active';x.reasons=uniq(x.reasons||[]);x.reason_history=uniq(x.reason_history||[]);
    x.first_seen=x.first_seen||nowISO();x.last_seen=x.last_seen||x.first_seen;
    x.times_seen=Number(x.times_seen||0);
    x.wrong_count=Number(x.wrong_count||0);x.right_streak=Number(x.right_streak||0);
    pool[k]=x;return [k,x];
  }
  const EXCLUDE='training_excluded';
  const exclusionFlags=['training_excluded','training_excluded_easy','training_excluded_rare','training_excluded_was_mastered'];
  function isExcludedRecord(x){
    if(!x||typeof x!=='object')return false;
    if(x.excluded===true||x.dismissed===true||x.skip_training===true)return true;
    if(x.status==='excluded'||x.status==='dismissed')return true;
    return (Array.isArray(x.reasons)?x.reasons:[]).some(r=>r===EXCLUDE||r==='excluded'||r==='dismissed');
  }
  function clearExclusion(x){
    delete x.excluded;delete x.dismissed;delete x.skip_training;
    x.reasons=(x.reasons||[]).filter(r=>!exclusionFlags.includes(r)&&r!=='excluded'&&r!=='dismissed');
  }
  function exclusionKind(x){return isExcludedRecord(x)?((x.reasons||[]).includes('training_excluded_easy')?'easy':'rare'):'';}
  function isExcluded(word){
    const k=norm(word);if(!k)return false;
    if(!excludedLookup){
      const records=migrate();
      excludedLookup=new Set(Object.keys(records).filter(x=>isExcludedRecord(records[x])));
    }
    return excludedLookup.has(k);
  }
  window.addEventListener('storage',function(e){
    if(e&&e.key===KEY)excludedLookup=null;
  });
  // Reuse the existing cloud-synced status and reasons. An excluded word is NOT counted as mastered.
  // This avoids adding a second cloud schema or another state store.
  function updateTrainingBatch(words,action,kind){
    if(!['exclude','restore','mastered'].includes(action))return 0;
    const pool=migrate(),dismissed=parse(LEGACY_DISMISSED),seen=new Set();let changed=0;
    (words||[]).forEach(function(word){
      const k=norm(word);if(!k||seen.has(k))return;seen.add(k);
      let x=pool[k];if(action==='restore'&&!isExcludedRecord(x))return;
      if(!x){const pair=ensureRecord(pool,word,{word:word});x=pair[1];}
      if(!x)return;
      const now=nowISO(),wasExcluded=isExcludedRecord(x);
      if(action==='exclude'){
        if(wasExcluded&&exclusionKind(x)===(kind==='easy'?'easy':'rare'))return;
        const previouslyMastered=wasExcluded?x.reasons.includes('training_excluded_was_mastered'):unifiedStatusForRecord(x)==='mastered';
        clearExclusion(x);
        x.reasons=uniq([EXCLUDE,kind==='easy'?'training_excluded_easy':'training_excluded_rare',...(previouslyMastered?['training_excluded_was_mastered']:[]),...(x.reasons||[]).filter(r=>!exclusionFlags.includes(r))]);
        x.status='mastered';if(!previouslyMastered)x.last_mastered=now;x.last_review=now;if(!previouslyMastered)x.mastered_reason='';removeLegacyUnknown(k);
        dismissed[k]={word:x.word,at:Date.now()};
      }else if(action==='restore'){
        const previousMastered=x.reasons.includes('training_excluded_was_mastered');
        clearExclusion(x);
        x.status=previousMastered?'mastered':'active';x.last_review=now;
        if(!previousMastered){delete x.last_mastered;x.mastered_reason='';delete dismissed[k];}
      }else{
        x.status='mastered';x.last_mastered=now;x.last_review=now;
        x.right_streak=Math.max(3,x.right_streak||0);x.mastered_reason='user_mastered';
        clearExclusion(x);archiveReasons(x);removeLegacyUnknown(k);
        dismissed[k]={word:x.word,at:Date.now()};
      }
      x.updated_at=now;changed++;
    });
    if(changed){
      localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(dismissed));
      save(pool);window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));
    }
    return changed;
  }
  function setReason(x,reason){if(reason)x.reasons=uniq((x.reasons||[]).concat(reason));}
  function archiveReasons(x){x.reason_history=uniq((x.reason_history||[]).concat(x.reasons||[]));x.reasons=[];}
  function clearLegacyDismissed(k){const d=parse(LEGACY_DISMISSED);if(d[k]){delete d[k];localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(d));}}
  function removeLegacyUnknown(k){const u=parse(LEGACY_UNKNOWN);let changed=false;Object.keys(u).forEach(function(a){if(norm(a)===k||norm((u[a]||{}).word)===k){delete u[a];changed=true;}});if(changed)localStorage.setItem(LEGACY_UNKNOWN,JSON.stringify(u));}
  function queueExampleTranslation(x){
    if(!x||!x.word||x.example_cn)return;
    const example=String(x.example||((x.contexts||[]).slice(-1)[0])||'').trim();if(!example)return;
    if(typeof window.enqueueWeakExampleTranslation==='function'){
      try{window.enqueueWeakExampleTranslation(x.word,Object.assign({},x,{example:example}));}catch(e){}
    }
  }

  function mergeCandidate(pool,word,item,reason,meta){
    const k=norm(word||(item||{}).word);if(!k)return false;
    if(pool[k]&&unifiedStatusForRecord(pool[k])!=='active')return false;
    const before=pool[k]?JSON.parse(JSON.stringify(pool[k])):null;
    const pair=ensureRecord(pool,word,item),x=pair[1];if(!x)return false;
    if(!before)x.updated_at=ms(meta?.last_seen)?new Date(ms(meta.last_seen)).toISOString():'1970-01-01T00:00:00.001Z';
    x.status='active';setReason(x,reason);
    if(meta&&meta.last_seen&&ms(meta.last_seen)>ms(x.last_seen))x.last_seen=meta.last_seen;
    if(meta&&meta.times_seen!==undefined)x.times_seen=Math.max(x.times_seen||0,Number(meta.times_seen||0));
    return !same(before,x);
  }

  function migrate(){
    if(legacyMigrated||legacyMigrating)return load();
    legacyMigrating=true;
    const pool=load();let changed=false;
    const unknown=parse(LEGACY_UNKNOWN);
    Object.keys(unknown).forEach(function(k0){
      const u=unknown[k0]||{},k=norm(u.word||k0);if(!k)return;
      if(mergeCandidate(pool,u.word||k,u,'manual_unknown',{last_seen:u.last_seen,times_seen:Number(u.times_seen||1)}))changed=true;
    });
    (window.UNFAMILIAR_VOCAB_DB||[]).forEach(function(u){
      if(!u||!u.word)return;
      if(mergeCandidate(pool,u.word,u,'seed_unfamiliar',{last_seen:u.last_seen,times_seen:Number(u.times_seen||1)}))changed=true;
    });
    const dismissed=parse(LEGACY_DISMISSED);
    Object.keys(dismissed).forEach(function(k0){
      const d=dismissed[k0]||{},k=norm(d.word||k0);if(!k)return;
      const before=pool[k]?JSON.parse(JSON.stringify(pool[k])):null;
      const pair=ensureRecord(pool,d.word||k,{}),x=pair[1];if(!x)return;
      const t=Number(d.at||0);
      const priorAt=before?Math.max(ms(before.updated_at),ms(before.last_seen),ms(before.last_review),ms(before.last_wrong),ms(before.last_mastered)):0;
      if(!isExcludedRecord(x)&&(!before||t>priorAt)){
        x.status='mastered';if(t)x.updated_at=new Date(t).toISOString();
        if(!x.last_mastered)x.last_mastered=t?new Date(t).toISOString():nowISO();
        x.mastered_reason=x.mastered_reason||'legacy_dismiss';
        if(!isExcludedRecord(x))archiveReasons(x);
      }
      if(!same(before,x))changed=true;
    });
    const memory=parse(LEGACY_MEM);
    Object.keys(memory).forEach(function(k0){
      if(memory[k0]!=='know')return;
      const k=norm(k0);if(!k||pool[k])return;
      const pair=ensureRecord(pool,k,{word:k}),x=pair[1];if(!x)return;
      const n=nowISO();
      x.status='mastered';x.updated_at='1970-01-01T00:00:00.001Z';x.last_mastered=n;x.last_review=n;x.right_streak=Math.max(3,x.right_streak||0);
      x.mastered_reason='memory_know_backfill';archiveReasons(x);changed=true;
    });
    legacyMigrated=true;legacyMigrating=false;
    if(changed)save(pool);return pool;
  }

  function get(word){const pool=migrate(),k=norm(word);return pool[k]||null;}
  function all(){return Object.values(migrate());}
  function list(status){return all().filter(function(x){return unifiedStatusForRecord(x)===status;});}
  function isActive(word){const x=get(word);return !!x&&unifiedStatusForRecord(x)==='active';}

  function activate(word,item,reason){
    const pool=migrate(),pair=ensureRecord(pool,word,item),k=pair[0],x=pair[1];if(!x)return null;
    if(isExcludedRecord(x))return x;
    const n=nowISO();x.updated_at=n;x.status='active';x.last_seen=n;x.times_seen=(x.times_seen||0)+1;x.mastered_reason='';setReason(x,reason||'manual_unknown');clearLegacyDismissed(k);save(pool);return x;
  }
  function markUnknown(item){
    const x=activate((item||{}).word,item,'manual_unknown');
    if(x&&unifiedStatusForRecord(x)==='active'){
      const u=parse(LEGACY_UNKNOWN),k=norm(x.word);u[k]=Object.assign({},u[k]||{},x,{status:undefined,reasons:undefined,reason_history:undefined,wrong_count:undefined,right_streak:undefined,last_wrong:undefined,last_review:undefined,last_mastered:undefined,mastered_reason:undefined});
      Object.keys(u[k]).forEach(function(a){if(u[k][a]===undefined)delete u[k][a];});localStorage.setItem(LEGACY_UNKNOWN,JSON.stringify(u));window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));
      queueExampleTranslation(x);
    }
    return x;
  }
  function enrich(word,item){
    const pool=migrate(),k=norm(word);if(!pool[k])return null;const before=pool[k];const merged=mergeItem(before,item||{});if(same(before,merged))return before;pool[k]=merged;save(pool);return pool[k];
  }
  function markWeak(word,item,reason){return activate(word,item,reason||'weak');}
  function markMastered(word,reason){
    const pool=migrate(),k=norm(word);if(!k)return null;const pair=ensureRecord(pool,word,{}),x=pair[1];if(!x)return null;
    if(isExcludedRecord(x))return x;
    const n=nowISO();x.updated_at=n;x.status='mastered';x.last_mastered=n;x.last_review=n;x.right_streak=Math.max(3,x.right_streak||0);x.mastered_reason=reason||'user_mastered';archiveReasons(x);removeLegacyUnknown(k);
    const d=parse(LEGACY_DISMISSED);d[k]={word:x.word,at:Date.now()};localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(d));save(pool);window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));return x;
  }
  function markKnown(word,reason){return markMastered(word,reason||'known');}
  function reactivate(word,reason){const x=get(word);return activate(word,x||{word:word},reason||'manual_reactivate');}
  function removeReasons(word,reasons,masterIfEmpty,masterReason){
    const pool=migrate(),k=norm(word),x=pool[k];if(!k||!x)return null;
    const wanted=new Set((Array.isArray(reasons)?reasons:[reasons]).filter(Boolean));if(!wanted.size)return x;
    const current=Array.isArray(x.reasons)?x.reasons:[],removed=current.filter(r=>wanted.has(r));if(!removed.length)return x;
    x.reason_history=uniq((x.reason_history||[]).concat(removed));x.reasons=current.filter(r=>!wanted.has(r));
    let becameMastered=false;
    if(masterIfEmpty&&unifiedStatusForRecord(x)==='active'&&!x.reasons.length){
      const n=nowISO();x.updated_at=n;x.status='mastered';x.last_mastered=n;x.last_review=n;x.right_streak=Math.max(3,x.right_streak||0);x.mastered_reason=masterReason||'reasons_cleared';removeLegacyUnknown(k);
      const d=parse(LEGACY_DISMISSED);d[k]={word:x.word,at:Date.now()};localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(d));becameMastered=true;
    }
    save(pool);if(becameMastered)window.dispatchEvent(new CustomEvent('unknown-vocab-changed'));return x;
  }
  // Applies one cloud record to an already loaded pool. No storage write of the pool and no change event here.
  function applyImportedRecord(pool,record){
    const previous=pool[norm(record.word)];
    if(ms(record.updated_at)&&ms(previous?.updated_at)>ms(record.updated_at))return null;
    const pair=ensureRecord(pool,record.word,record),k=pair[0],x=pair[1];if(!x)return null;
    clearExclusion(x);
    if(ms(record.updated_at))x.updated_at=record.updated_at;
    const status=unifiedStatusForRecord(record);
    x.status=status==='active'?'active':'mastered';
    x.reasons=uniq([...(status==='excluded'?[EXCLUDE]:[]),...(Array.isArray(record.reasons)?record.reasons:[])]);
    x.reason_history=uniq([...(x.reason_history||[]),...(Array.isArray(record.reason_history)?record.reason_history:[])]);
    x.wrong_count=Math.max(0,Number(record.wrong_count||0));x.right_streak=Math.max(0,Number(record.right_streak||0));
    ['last_wrong','last_review','last_mastered'].forEach(function(a){if(record[a])x[a]=record[a];else if(a==='last_mastered'&&x.status!=='mastered')delete x[a];});
    if(x.status==='mastered'){
      x.mastered_reason=x.mastered_reason||'cloud_sync';removeLegacyUnknown(k);
      const d=parse(LEGACY_DISMISSED);d[k]={word:x.word,at:ms(x.last_mastered)||Date.now()};localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(d));
    }else{x.mastered_reason='';clearLegacyDismissed(k);}
    return x;
  }
  function importRecord(record){
    if(!record||!record.word)return null;
    const pool=migrate(),x=applyImportedRecord(pool,record);if(!x)return null;
    save(pool);return x;
  }
  // 2026-10-14: batch import for the cloud pull. The pool is ~800KB: the old per-record path re-read it, re-wrote it and fired
  // the change event once PER record (~50ms each), so a pull with hundreds of newer records froze the page for many seconds
  // and, because the pull never finished, froze it again on every page load. One read, one write, one event.
  function importRecords(records){
    const list=(records||[]).filter(function(r){return r&&r.word;});if(!list.length)return 0;
    const pool=migrate();let n=0;
    list.forEach(function(r){if(applyImportedRecord(pool,r))n++;});
    if(n)save(pool);return n;
  }

  // 2026-10-14: a wrong answer in the 08:00 quiz / 18:00 test is a real, dated error on a core word.
  function recordLessonWrong(word,item){
    const pool=migrate(),k=norm(word);if(!k)return null;
    if(isExcludedRecord(pool[k]))return pool[k];
    const pair=ensureRecord(pool,word,item||{}),x=pair[1];if(!x)return null;
    x.status='active';x.mastered_reason='';setReason(x,'lesson_wrong');x.wrong_count=(x.wrong_count||0)+1;x.right_streak=0;
    x.last_wrong=nowISO();x.updated_at=x.last_wrong;x.last_review=x.last_wrong;x.last_seen=x.last_wrong;clearLegacyDismissed(k);save(pool);return x;
  }
  function recordPractice(word,ok,item){
    const pool=migrate(),k=norm(word);if(!k)return null;
    if(isExcludedRecord(pool[k]))return pool[k];
    let x=pool[k]||null;
    if(!ok){
      const pair=ensureRecord(pool,word,item||{});x=pair[1];x.status='active';setReason(x,'quick_wrong');x.wrong_count=(x.wrong_count||0)+1;x.right_streak=0;x.last_wrong=nowISO();x.updated_at=x.last_wrong;x.last_review=x.last_wrong;x.last_seen=x.last_wrong;clearLegacyDismissed(k);save(pool);queueExampleTranslation(x);return x;
    }
    if(!x)return null;
    x.last_review=nowISO();x.right_streak=(x.right_streak||0)+1;
    const hardReasons=(x.reasons||[]).filter(function(r){return r!=='quick_wrong';});
    // Recognition practice alone cannot certify mastery. Keep the streak as evidence,
    // but require explicit/manual mastery or independent delayed active verification.
    if(unifiedStatusForRecord(x)==='active'&&x.right_streak>=3&&!hardReasons.length)x.mastered_reason='';
    save(pool);return x;
  }

  function syncSignals(wordMap,mem,practice){
    const pool=migrate(),mm=mem||{},ps=practice||{};let changed=false;
    Object.keys(mm).forEach(function(raw){
      const st=mm[raw],k=norm(raw);if(st!=='dont'&&st!=='fuzzy')return;
      const existing=pool[k];if(existing)return; // legacy memory has no timestamp; never overwrite a canonical record
      const before=existing?JSON.parse(JSON.stringify(existing)):null;
      const item=(wordMap||{})[k]||{word:raw};const pair=ensureRecord(pool,item.word||raw,item),x=pair[1];
      x.status='active';x.updated_at='1970-01-01T00:00:00.001Z';setReason(x,st==='dont'?'memory_dont':'memory_fuzzy');
      if(!same(before,x))changed=true;
    });
    Object.keys(ps).forEach(function(k0){
      const p=ps[k0]||{},k=norm(k0);if(!k||!(p.wrong>0)||Number(p.streak||0)>=3)return;
      const existing=pool[k],signalAt=ms(p.last_wrong||p.last);
      if(existing&&(isExcludedRecord(existing)||!signalAt||signalAt<=Math.max(ms(existing.updated_at),ms(existing.last_mastered),ms(existing.last_wrong),ms(existing.last_review),ms(existing.last_seen))))return;
      const before=existing?JSON.parse(JSON.stringify(existing)):null;
      const item=(wordMap||{})[k]||{word:k};const pair=ensureRecord(pool,item.word||k,item),x=pair[1];x.status='active';if(signalAt)x.updated_at=new Date(signalAt).toISOString();setReason(x,'quick_wrong');x.wrong_count=Math.max(x.wrong_count||0,Number(p.wrong||0));x.right_streak=Number(p.streak||0);
      if(p.last_wrong&&Number(p.last_wrong)>ms(x.last_wrong))x.last_wrong=new Date(Number(p.last_wrong)).toISOString();
      if(!same(before,x))changed=true;
    });
    if(changed)save(pool);return pool;
  }

  function primaryReason(x){
    const r=x&&x.reasons||[];
    if(r.includes('memory_dont'))return '不会';
    if(r.includes('memory_fuzzy'))return '模糊';
    if(r.includes('manual_unknown')||r.includes('seed_unfamiliar'))return '陌生词';
    if(r.includes('quick_wrong'))return '快速练习错题';
    if(r.includes('lesson_wrong'))return '课程中答错或卡住';
    if(r.includes('listening_wrong'))return '听音连续答错';
    if(r.includes('listening_slow'))return '听音反应慢';
    if(r.includes('automation_fail'))return '自动训练不稳';
    return '待强化';
  }
  function activeMap(){const out={};list('active').forEach(function(x){out[norm(x.word)]=x;});return out;}
  function hasListeningReason(x){const r=x&&x.reasons||[];return r.includes('listening_wrong')||r.includes('listening_slow');}
  function listeningWeak(){return all().filter(function(x){return unifiedStatusForRecord(x)==='active'&&hasListeningReason(x);});}
  function focusMap(){const out={};all().forEach(function(x){if(x&&x.word&&unifiedStatusForRecord(x)==='active')out[norm(x.word)]=x;});return out;}
  function recordListening(word,item,signal){
    const allowed=new Set(['listening_wrong','listening_slow','clear_listening']);if(!allowed.has(signal))return get(word);
    const pool=migrate(),k=norm(word||(item||{}).word);if(!k)return null;const existing=pool[k]||null;
    if(isExcludedRecord(existing))return existing;
    if(signal==='clear_listening'){
      if(!existing)return null;const before=(existing.reasons||[]).slice();existing.reason_history=uniq((existing.reason_history||[]).concat(before.filter(function(r){return r==='listening_wrong'||r==='listening_slow';})));existing.reasons=before.filter(function(r){return r!=='listening_wrong'&&r!=='listening_slow';});
      if(!same(before,existing.reasons))save(pool);return existing;
    }
    const wasMastered=!!(existing&&unifiedStatusForRecord(existing)==='mastered'),pair=ensureRecord(pool,word,item||{}),x=pair[1];if(!x)return null;
    if(wasMastered)x.status='mastered';else x.status='active';setReason(x,signal);x.last_review=nowISO();x.last_seen=x.last_review;x.times_seen=(x.times_seen||0)+1;
    if(!wasMastered){x.mastered_reason='';clearLegacyDismissed(k);}save(pool);return x;
  }
  function restoreDismissed(onlyReasons){
    const d=parse(LEGACY_DISMISSED),pool=migrate(),wanted=Array.isArray(onlyReasons)?onlyReasons.filter(Boolean):[];
    let restored=0,changed=false;
    Object.keys(d).forEach(function(k0){
      const item=d[k0]||{},k=norm(item.word||k0),existing=pool[k];if(!k||isExcludedRecord(existing))return;
      if(wanted.length){const h=existing&&existing.reason_history||[];if(!wanted.some(function(r){return h.includes(r);}))return;}
      const pair=ensureRecord(pool,item.word||k,existing||{}),x=pair[1];if(!x)return;
      x.status='active';x.last_seen=nowISO();x.updated_at=x.last_seen;x.times_seen=(x.times_seen||0)+1;x.mastered_reason='';setReason(x,'manual_restore');
      delete d[k0];restored++;changed=true;
    });
    if(Object.keys(d).length)localStorage.setItem(LEGACY_DISMISSED,JSON.stringify(d));else localStorage.removeItem(LEGACY_DISMISSED);
    if(changed)save(pool);return restored;
  }
  function unifiedStatusForRecord(rec){
    if(isExcludedRecord(rec))return 'excluded';
    if(rec&&rec.status==='mastered')return 'mastered';
    return 'active';
  }
  function unifiedStatus(word){
    return unifiedStatusForRecord(get(word));
  }
  function unifiedStatusMap(){
    const pool=migrate(),out=new Map();
    Object.keys(pool).forEach(function(k){
      const rec=pool[k];
      if(rec&&rec.word)out.set(norm(rec.word),{status:unifiedStatusForRecord(rec),rec:rec});
    });
    return out;
  }
  function exportActive(){return list('active').map(function(x){return Object.assign({},x);});}

  window.WeaknessPool={KEY:KEY,norm:norm,migrate:migrate,get:get,all:all,isExcluded:isExcluded,unifiedStatus:unifiedStatus,unifiedStatusForRecord:unifiedStatusForRecord,unifiedStatusMap:unifiedStatusMap,exclusionKind:exclusionKind,listExcluded:function(){return all().filter(isExcludedRecord);},updateTrainingBatch:updateTrainingBatch,listActive:function(){return list('active');},listMastered:function(){return list('mastered');},listListeningWeak:listeningWeak,activeMap:activeMap,focusMap:focusMap,isActive:isActive,markUnknown:markUnknown,enrich:enrich,markWeak:markWeak,markMastered:markMastered,markKnown:markKnown,reactivate:reactivate,removeReasons:removeReasons,importRecord:importRecord,importRecords:importRecords,recordPractice:recordPractice,recordLessonWrong:recordLessonWrong,recordListening:recordListening,syncSignals:syncSignals,primaryReason:primaryReason,restoreDismissed:restoreDismissed,exportActive:exportActive};
  migrate();
})();