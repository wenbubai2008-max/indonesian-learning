'use strict';
// 2026-10-14: two simulated devices sync quick / listen / auto training state through the real Worker code.
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('node:assert/strict');
const repo=path.resolve(__dirname,'..','..');
(async()=>{
  const worker=(await import(path.join(repo,'cloudflare','weakness-sync-worker.js'))).default;
  const kv=new Map(),env={SYNC_KEY:'k',ALLOWED_ORIGIN:'https://wenbubai2008-max.github.io',
    WEAK_SYNC_KV:{get:async(k,t)=>kv.has(k)?(t==='json'?JSON.parse(kv.get(k)):kv.get(k)):null,put:async(k,v)=>{kv.set(k,v)}}};
  const src=fs.readFileSync(path.join(repo,'data','training-sync-client.js'),'utf8');
  function device(name,{supported=true}={}){
    const store=new Map(),events=[],listeners={},intervals=[],timeouts=[];
    store.set('indo_weak_sync_config_v1',JSON.stringify({endpoint:'https://w.example',key:'k'}));
    const localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),get length(){return store.size},key:i=>[...store.keys()][i]??null};
    const fetch=async(url,opt)=>{
      if(!supported)return {status:404,ok:false,json:async()=>({error:'not_found'})};
      const req=new Request(url,{method:opt.method,headers:Object.assign({origin:'https://wenbubai2008-max.github.io'},opt.headers),body:opt.body});
      const res=await worker.fetch(req,env);return {status:res.status,ok:res.ok,json:()=>res.json()};
    };
    const win={addEventListener(n,f){(listeners[n]||(listeners[n]=[])).push(f)},dispatchEvent(e){events.push(e.type);return true}};
    const ctx={window:win,document:{readyState:'loading',addEventListener(){},visibilityState:'visible'},localStorage,fetch,CustomEvent:function(t,o){this.type=t;this.detail=o&&o.detail},
      setTimeout:f=>{timeouts.push(f);return timeouts.length},clearTimeout(){},setInterval:f=>{intervals.push(f);return intervals.length},Date,JSON,Object,Number,String,Math,Array};
    vm.runInNewContext(src,ctx,{filename:name+'-training-sync-client.js'});
    const read=k=>JSON.parse(store.get(k)||'{}'),write=(k,v)=>store.set(k,JSON.stringify(v));
    return {api:win.TrainingSync,store,read,write,events,listeners,intervals,timeouts};
  }
  const phone=device('phone'),laptop=device('laptop');
  phone.write('indo_quick_practice_state',{tunda:{last:1000,review_level:2,review_due:5000}});
  phone.write('indo_automation_training_state_v1',{baru:{word:'baru',stage:3,status:'active',last_at:2000}});
  laptop.write('indo_quick_practice_state',{Tunda:{last:500,review_level:1},lain:{last:3000,review_level:1}});
  laptop.write('indo_listen_stats_v1',{lain:{last_at:'2026-10-14T05:00:00.000Z',review_level:1}});
  await phone.api.run();await laptop.api.run();await phone.api.run();
  for(const d of [phone,laptop]){
    const q=d.read('indo_quick_practice_state'),tunda=q.tunda||q.Tunda;
    assert.equal(tunda.review_level,2,'the newer quick record (phone, last=1000) wins on both devices');
    assert.equal(q.lain.review_level,1,'a word practiced only on the laptop reaches the phone');
    assert.equal(d.read('indo_automation_training_state_v1').baru.stage,3,'automatic training state is shared');
    assert.equal(d.read('indo_listen_stats_v1').lain.review_level,1,'listening state is shared');
  }
  assert.ok(laptop.read('indo_quick_practice_state').Tunda&&!laptop.read('indo_quick_practice_state').tunda,'local key spelling is kept');
  assert.ok(laptop.events.includes('quick-practice-updated'),'modules are told to refresh after a pull');
  assert.ok(Date.parse(laptop.read('indo_training_sync_meta_v1').last_pull)>0,'a successful pull is time-stamped (ability panel completeness, 2026-10-25)');
  const before=JSON.parse(kv.get('training-state-v1')).modes.quick.tunda.review_level;
  laptop.write('indo_quick_practice_state',Object.assign(laptop.read('indo_quick_practice_state'),{Tunda:{last:9000,review_level:3}}));
  await laptop.api.run();await phone.api.run();
  assert.equal(before,2);assert.equal(phone.read('indo_quick_practice_state').tunda.review_level,3,'a later answer on the laptop updates the phone');
  // 2026-12-07 (REGRESSION-GUARD §66): "我学完了" marks (done_YYYY-MM-DD_am|pm) reach the other device; nothing is ever un-done.
  phone.store.set('done_2026-12-07_am','1');laptop.store.set('done_2026-12-06_pm','1');laptop.store.set('done_note','1');
  await phone.api.run();await laptop.api.run();await phone.api.run();
  for(const d of [phone,laptop]){assert.equal(d.store.get('done_2026-12-07_am'),'1','AM completion from the phone is shared');assert.equal(d.store.get('done_2026-12-06_pm'),'1','PM completion from the laptop is shared');}
  assert.equal(phone.store.has('done_note'),false,'only done_YYYY-MM-DD_am|pm keys are synced');
  assert.ok(phone.events.includes('lesson-done-synced'),'the page is told to refresh completion marks');
  assert.ok(Object.keys(JSON.parse(kv.get('training-state-v1')).modes.done).length===2,'the Worker keeps completion in KV');
  {const before=phone.events.length;await phone.api.run();assert.equal(JSON.parse(phone.store.get('indo_training_sync_meta_v1')).done_pushed.length>=1,true,'pushed completion keys are remembered, not re-sent');}
  // An older newly restored record must not be skipped by a global high-water mark.
  laptop.write('indo_quick_practice_state',Object.assign(laptop.read('indo_quick_practice_state'),{restored:{last:5,review_level:1}}));
  await laptop.api.run();assert.equal(JSON.parse(kv.get('training-state-v1')).modes.quick.restored.last,5);
  // Recover a previously acknowledged record missing from the server.
  {const cloud=JSON.parse(kv.get('training-state-v1'));delete cloud.modes.quick.restored;kv.set('training-state-v1',JSON.stringify(cloud));}
  await laptop.api.run();assert.equal(JSON.parse(kv.get('training-state-v1')).modes.quick.restored.last,5);
  // A Worker without /training (not yet redeployed): the client does nothing and backs off.
  const old=device('old',{supported:false});old.write('indo_quick_practice_state',{x:{last:1}});
  await old.api.run();assert.ok(JSON.parse(old.store.get('indo_training_sync_meta_v1')).unsupported_until>Date.now(),'404 is remembered, no retries every minute');
  assert.deepEqual(old.read('indo_quick_practice_state'),{x:{last:1}},'local state untouched');
  // QR setup (data/sync-device-setup.js): the computer's link configures a new phone, the fragment is removed from
  // the address bar before the page's own navigation reads it, and a phone stuck in the 404 back-off syncs at once.
  const setupSrc=fs.readFileSync(path.join(repo,'data','sync-device-setup.js'),'utf8');
  function setupCtx(hash,store){
    const urls=[],win={};
    const ctx={window:win,localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
      location:{hash,pathname:'/indonesian-learning/',search:'',origin:'https://wenbubai2008-max.github.io'},
      history:{replaceState:(s,t,u)=>urls.push(u)},document:{readyState:'loading',addEventListener(){}},
      btoa,atob,escape,unescape,JSON,Object,String,Promise,Array,setTimeout:()=>0,clearTimeout(){}};
    vm.runInNewContext(setupSrc,ctx,{filename:'sync-device-setup.js'});return {api:win.SyncDeviceSetup,urls,win};
  }
  const pc=setupCtx('',new Map([['indo_weak_sync_config_v1',JSON.stringify({endpoint:'https://w.example/',key:'k'})]]));
  const link=pc.api.link({endpoint:'https://w.example',key:'k'},'https://wenbubai2008-max.github.io/indonesian-learning/');
  assert.match(link,/^https:\/\/wenbubai2008-max\.github\.io\/indonesian-learning\/#sync-setup=[A-Za-z0-9_-]+$/,'setup link is a URL fragment, never a query string');
  assert.equal(pc.urls.length,0,'a normal visit leaves the address bar alone');
  const newPhone=device('new-phone');newPhone.store.delete('indo_weak_sync_config_v1');
  newPhone.store.set('indo_training_sync_meta_v1',JSON.stringify({unsupported_until:Date.now()+3600000}));
  const rc=setupCtx(link.slice(link.indexOf('#')),newPhone.store);
  assert.equal(rc.urls.join(),'/indonesian-learning/','the key is removed from the address bar at once');
  assert.equal(newPhone.store.get('indo_weak_sync_config_v1'),undefined,'nothing is saved before the learner taps 启用');
  assert.equal(JSON.stringify(rc.api.parse(link.slice(link.indexOf('#')))),JSON.stringify({endpoint:'https://w.example',key:'k'}));
  assert.equal(rc.api.parse('#sync-setup='+Buffer.from(JSON.stringify({e:'http://w.example',k:'k'})).toString('base64url')),null,'plain http endpoints are refused');
  assert.equal(rc.api.parse('#sync-setup=%%%'),null,'a damaged link is refused');
  rc.win.TrainingSync=newPhone.api;await rc.api.accept(rc.api.parse(link.slice(link.indexOf('#'))));
  assert.deepEqual(JSON.parse(newPhone.store.get('indo_weak_sync_config_v1')),{endpoint:'https://w.example',key:'k'});
  assert.ok(!JSON.parse(newPhone.store.get('indo_training_sync_meta_v1')).unsupported_until,'setting up lifts the 404 back-off');
  assert.equal(newPhone.read('indo_quick_practice_state').tunda.review_level,3,'the newly set-up phone receives the existing training state');
  // GitHub writes only in the pre-generator windows (Jakarta 06:40-07:15, 10:40-11:15, 16:40-17:20, 21:00-21:10).
  {
    const calls=[],realFetch=globalThis.fetch;
    globalThis.fetch=async(u,o)=>{calls.push((o&&o.method||'GET')+' '+u);return (o&&o.method==='PUT')?new Response('{}',{status:200}):new Response(JSON.stringify({sha:'test-backup',encoding:'base64',content:Buffer.from(JSON.stringify({version:1,words:{}})).toString('base64')}),{status:200});};
    const genv=Object.assign({},env,{GITHUB_TOKEN:'t'});
    const tick=async(utcH,utcM)=>{const jobs=[];kv.set('weakness-state-v1',JSON.stringify({version:1,updated_at:'2026-10-14T05:00:00.000Z',dirty:true,words:{x:{word:'x'}}}));calls.length=0;
      await worker.scheduled({scheduledTime:Date.UTC(2026,9,14,utcH,utcM)},genv,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);return calls.some(c=>c.startsWith('PUT'));};
    try{
      for(const [h,m,want,label] of [[6,0,false,'13:00'],[23,35,false,'06:35'],[23,40,true,'06:40'],[0,10,true,'07:10'],[0,15,false,'07:15'],[3,45,true,'10:45'],[9,40,true,'16:40'],[10,15,true,'17:15'],[10,20,false,'17:20'],[14,0,true,'21:00'],[14,10,false,'21:10'],[18,0,false,'01:00']])
        assert.equal(await tick(h,m),want,'Jakarta '+label+' GitHub write='+want);
      kv.set('weakness-state-v1',JSON.stringify({version:1,updated_at:'x',dirty:false,words:{}}));calls.length=0;
      const jobs=[];await worker.scheduled({scheduledTime:Date.UTC(2026,9,14,0,0)},genv,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);
      assert.equal(calls.length,0,'a clean state never writes, even inside a window');
      const res=await worker.fetch(new Request('https://w.example/flush',{method:'POST',headers:{'x-sync-key':'k'},body:'{}'}),(kv.set('weakness-state-v1',JSON.stringify({version:1,updated_at:'y',dirty:true,words:{}})),genv));
      assert.equal(res.status,200);assert.ok(calls.some(c=>c.startsWith('PUT')),'立即同步 (/flush) still writes at once');
    }finally{globalThis.fetch=realFetch;}
  }
  // Equal-size edits away from the final 64 characters must schedule another sync.
  {
    const d=device('signature');
    d.write('indo_quick_practice_state',{head:{last:100,review_level:1},tail:{last:200,example:'x'.repeat(100)}});
    await d.api.run();d.timeouts.length=0;
    const before=d.store.get('indo_quick_practice_state');
    d.write('indo_quick_practice_state',Object.assign(d.read('indo_quick_practice_state'),{head:{last:300,review_level:2}}));
    const after=d.store.get('indo_quick_practice_state');
    assert.equal(before.length,after.length);assert.equal(before.slice(-64),after.slice(-64));
    d.intervals[0]();assert.equal(d.timeouts.length,1,'middle-only change triggers sync');
    assert.ok(d.listeners['listening-answer-recorded']?.length,'every listening answer schedules sync');
  }
  // Pagehide uses a bounded dirty subset; failed/partial uploads remain queued
  // and the next page load retries through the unchanged full-sync endpoint.
  {
    const src=fs.readFileSync(path.join(repo,'data','weakness-sync-client.js'),'utf8'),store=new Map(),events={},requests=[],timers=[];
    const rows=Array.from({length:300},(_,i)=>({word:'word'+i,cn:'中文'.repeat(60),status:'active',wrong_count:0}));
    store.set('indo_weak_sync_config_v1',JSON.stringify({endpoint:'https://w.example',key:'k'}));
    const ls={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
    let rejectPost=false;
    function page(){
      const handlers={};let boot;
      const win={WeaknessPool:{all:()=>rows,importRecords(){}},addEventListener:(k,f)=>handlers[k]=f};
      vm.runInNewContext(src,{window:win,document:{readyState:'loading',addEventListener:(_,f)=>boot=f,getElementById:()=>null},localStorage:ls,navigator:{onLine:true},crypto:{randomUUID:()=>'test'},TextEncoder,Date,setTimeout:f=>{timers.push(f);return timers.length},clearTimeout(){},fetch:async(u,o)=>{requests.push({u,o});if(rejectPost&&o.method==='POST')throw Error('offline');return {ok:true,status:200,json:async()=>u.endsWith('/state')?{words:{}}:{ok:true}}}});
      boot();return {win,handlers};
    }
    const a=page();await new Promise(r=>setImmediate(r));
    rows.forEach(x=>x.wrong_count++);a.handlers['weak-pool-changed']();
    assert.equal(JSON.parse(store.get('indo_weak_sync_pending_v1')),true);
    a.handlers.pagehide();await new Promise(r=>setImmediate(r));
    const req=requests.find(x=>x.o.keepalive);
    assert.ok(req&&Buffer.byteLength(req.o.body)<=48*1024,'keepalive payload fits budget');
    assert.ok(Object.keys(JSON.parse(req.o.body).words).length<rows.length,'pagehide does not upload whole vocabulary');
    assert.equal(JSON.parse(store.get('indo_weak_sync_pending_v1')),true,'partial upload never clears durable pending flag');
    timers.length=0;const b=page();await new Promise(r=>setImmediate(r));
    assert.ok(timers.length,'reload schedules pending upload');
    rejectPost=true;await timers[timers.length-1]();assert.equal(JSON.parse(store.get('indo_weak_sync_pending_v1')),true,'failed normal upload remains pending');
    rejectPost=false;await b.win.WeaknessSync.syncNow();
    assert.equal(JSON.parse(store.get('indo_weak_sync_pending_v1')),false,'successful normal upload acknowledges queue');
    assert.equal(Object.keys(JSON.parse(store.get('indo_weak_sync_dirty_v1'))).length,0);
  }
  // Test the production Worker with a fresh synthetic KV; no real account writes.
  {
    const realFetch=globalThis.fetch,kv2=new Map(),writes=[],calls=[];
    const env2={...env,GITHUB_TOKEN:'test',WEAK_SYNC_KV:{get:async(k)=>{await new Promise(r=>setImmediate(r));return kv2.has(k)?JSON.parse(kv2.get(k)):null},put:async(k,v)=>{await new Promise(r=>setImmediate(r));writes.push(k);kv2.set(k,v)}}};
    const backup={version:1,updated_at:'2026-12-01T00:00:00.000Z',words:{old:{word:'old',updated_at:'2026-12-01T00:00:00.000Z'}}};
    let remote=backup,broken=false,rawMode=false;
    globalThis.fetch=async(u,o={})=>{
      calls.push([u,o.method||'GET']);
      if(o.method==='PUT')return new Response('{}',{status:200});
      if(broken)return new Response('broken',{status:503});
      if(u.includes('/git/blobs/'))return new Response(JSON.stringify(remote));
      return new Response(JSON.stringify(rawMode?{sha:'test-sha',encoding:'none',content:''}:{sha:'test-sha',encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')}));
    };
    const request=(url,body)=>worker.fetch(new Request('https://w.example'+url,{method:body===undefined?'GET':'POST',headers:{'x-sync-key':'k','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env2);
    const word=k=>({word:k,updated_at:'2026-12-14T00:00:00.000Z'});
    try{
      broken=true;assert.equal((await request('/sync',{words:{a:word('a')}})).status,500);assert.equal(writes.length,0,'unavailable backup cannot create a partial KV state');
      broken=false;rawMode=true;
      const batch=Object.fromEntries(Array.from({length:3001},(_,i)=>['w'+i,word('w'+i)]));
      assert.equal((await request('/sync',{words:batch})).status,200);
      let data=await (await request('/state')).json();assert.equal(Object.keys(data.words).length,3002);assert.ok(data.words.old&&data.words.w3000,'first POST restores old records and accepts all 3001 new ones');
      assert.ok(calls.some(([u])=>u.endsWith('/git/blobs/test-sha')),'large backup uses exact raw blob SHA');
      const n=writes.length;await request('/sync',{words:batch});assert.equal(writes.length,n,'identical upload does not rewrite KV');
      await Promise.all([request('/sync',{words:{a:word('a')}}),request('/sync',{words:{b:word('b')}})]);
      data=await (await request('/state')).json();assert.ok(data.words.a&&data.words.b,'same-isolate concurrent uploads retain both records');
      const large=Object.fromEntries(Array.from({length:10001},(_,i)=>['x'+i,word('x'+i)]));
      const before=writes.length;assert.equal((await request('/sync',{words:large})).status,413);assert.equal(writes.length,before,'oversize request is rejected atomically');
      const trains=Object.fromEntries(Array.from({length:5001},(_,i)=>['t'+i,{last:i+1}]));
      assert.equal((await request('/training',{modes:{quick:trains}})).status,200);
      assert.equal(Object.keys((await (await request('/training')).json()).modes.quick).length,5001);
      await Promise.all([request('/training',{modes:{listen:{a:{last_at:1}}}}),request('/training',{modes:{listen:{b:{last_at:2}}}})]);
      const t=await (await request('/training')).json();assert.ok(t.modes.listen.a&&t.modes.listen.b);
      assert.equal((await request('/training',{modes:{quick:{bad:{last:1,extra:'x'.repeat(4001)}}}})).status,413);
      remote={...backup,words:{...backup.words,unseen:word('unseen')}};
      const puts=calls.filter(x=>x[1]==='PUT').length;assert.equal((await request('/flush',{})).status,500);assert.equal(calls.filter(x=>x[1]==='PUT').length,puts,'partial state must not overwrite a more complete backup');
      remote=backup;assert.equal((await request('/flush',{})).status,200);
      kv2.set('weakness-state-v1',JSON.stringify({invalid:true}));assert.equal((await request('/sync',{words:{z:word('z')}})).status,500,'malformed KV is never overwritten');
    }finally{globalThis.fetch=realFetch;}
  }
  // Exercise the exact batching helper against the existing legacy limit.
  {
    const src=fs.readFileSync(path.join(repo,'data','weakness-sync-client.js'),'utf8');
    const begin=src.indexOf('  function batches(full)'),end=src.indexOf('  async function pushState',begin);
    const ctx={LEGACY_BATCH:3000};vm.runInNewContext(src.slice(begin,end)+';this.split=batches;',ctx);
    const words=Object.fromEntries(Array.from({length:3001},(_,i)=>['w'+i,{word:'w'+i}]));
    const parts=ctx.split({version:1,words});
    assert.deepEqual(Array.from(parts,p=>Object.keys(p.words).length),[3000,1]);assert.ok(parts[1].words.w3000);
  }
  // Unauthorized requests are rejected by the Worker.
  const res=await worker.fetch(new Request('https://w.example/training',{headers:{'x-sync-key':'bad'}}),env);
  assert.equal(res.status,401);
  // The authenticated TTS route fixes the Indonesian female voice and forwards
  // the requested learning rate without exposing a general-purpose voice relay.
  {
    const realFetch=globalThis.fetch,listeners={},sent=[];
    const socket={binaryType:'',accept(){},addEventListener(n,f){(listeners[n]||(listeners[n]=new Set())).add(f)},removeEventListener(n,f){listeners[n]?.delete(f)},
      close(){},send(data){sent.push(String(data));if(sent.length===2)queueMicrotask(()=>{
        const head=new TextEncoder().encode('Path:audio\r\nContent-Type:audio/mpeg\r\n'),frame=new Uint8Array(2+head.length+3);frame[0]=head.length>>8;frame[1]=head.length&255;frame.set(head,2);frame.set([1,2,3],2+head.length);
        for(const f of listeners.message||[])f({data:frame.buffer});for(const f of listeners.message||[])f({data:'Path:turn.end\r\n\r\n'});
      })}};
    globalThis.fetch=async()=>({status:101,webSocket:socket});
    try{
      const req=new Request('https://w.example/tts',{method:'POST',headers:{origin:'https://wenbubai2008-max.github.io','content-type':'application/json','x-sync-key':'k'},body:JSON.stringify({text:'Saya sedang belajar bahasa Indonesia.',rate:'-5%'})});
      const audio=await worker.fetch(req,env);assert.equal(audio.status,200);assert.equal(audio.headers.get('content-type'),'audio/mpeg');assert.equal(audio.headers.get('x-tts-voice'),'id-ID-GadisNeural');assert.deepEqual([...new Uint8Array(await audio.arrayBuffer())],[1,2,3]);
      assert.match(sent[1],/voice name="id-ID-GadisNeural"/);assert.match(sent[1],/rate="-5%"/);
      const bad=await worker.fetch(new Request('https://w.example/tts',{method:'POST',headers:{'content-type':'application/json','x-sync-key':'k'},body:JSON.stringify({text:'x',rate:'+80%'})}),env);assert.equal(bad.status,400);
    }finally{globalThis.fetch=realFetch;}
  }
  console.log('Training sync tests passed: newest record wins per word, three modes shared, key spelling kept, 404 back-off, QR setup link, GitHub write windows, auth.');
})().catch(e=>{console.error(e);process.exit(1)});
