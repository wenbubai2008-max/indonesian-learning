'use strict';
const assert=require('node:assert/strict'),path=require('path'),{DatabaseSync}=require('node:sqlite');
(async()=>{
  const {default:worker,DurableSyncStore}=await import(path.join(__dirname,'..','..','cloudflare','durable-sync-worker.js'));
  const weakKey='weakness-state-v1',trainKey='training-state-v1';
  const at='2026-12-01T00:00:00.000Z';
  const original={version:1,updated_at:at,dirty:false,words:Object.fromEntries(Array.from({length:3100},(_,i)=>['word'+i,{word:'word'+i,cn:'测试😀'.repeat(25),updated_at:at,status:'active'}]))};
  const training={version:1,updated_at:at,modes:{quick:{old:{last:123}},listen:{},auto:{},done:{'2026-12-01_am':{at:123}}}};
  const source=new Map([[weakKey,JSON.stringify(original)],[trainKey,JSON.stringify(training)]]);
  let kvReads=0,kvWrites=0;
  const kv={get:async(k)=>{kvReads++;return source.has(k)?JSON.parse(source.get(k)):null;},put:async()=>{kvWrites++;throw Error('legacy KV must stay frozen')}};
  const base={WEAK_SYNC_KV:kv,SYNC_KEY:'synthetic',GITHUB_TOKEN:'synthetic'};
  const database=new DatabaseSync(':memory:');
  function context(db){
    const storage={sql:{exec(sql,...args){const stmt=db.prepare(sql);return /^SELECT/i.test(sql)?stmt.all(...args):stmt.run(...args)}},transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
    const ctx={storage,ready:null,blockConcurrencyWhile(f){this.ready=f();return this.ready}};
    return ctx;
  }
  let ctx=context(database),obj=new DurableSyncStore(ctx,base);
  const ns={idFromName:n=>n,get:id=>{assert.equal(id,'indonesian-learning-sync-v1');return {fetch:async(req)=>{await ctx.ready;return obj.fetch(req)}}}};
  const env={...base,SYNC_STORE_MODE:'durable',SYNC_COORDINATOR:ns};
  const req=(p,body,key='synthetic',e=env)=>worker.fetch(new Request('https://staging.example'+p,{method:body===undefined?'GET':'POST',headers:{'x-sync-key':key,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),e);
  try{
    assert.deepEqual((await (await req('/state')).json()).words,original.words,'large source copied exactly, including Unicode');
    assert.ok(database.prepare('SELECT count(*) AS n FROM sync_snapshots WHERE name=?').get(weakKey).n>1,'large snapshot is chunked');
    assert.equal(kvReads,2);assert.equal(kvWrites,0);
    const word=k=>({word:k,updated_at:'2026-12-15T00:00:00.000Z',status:'active'});
    const results=await Promise.all(Array.from({length:12},(_,i)=>req('/sync',{words:{['added'+i]:word('added'+i)}},'synthetic',{...env})));
    assert.ok(results.every(r=>r.ok),'distinct caller requests all succeed');
    let current=await (await req('/state')).json();assert.equal(Object.keys(current.words).length,3112);
    assert.ok(Array.from({length:12},(_,i)=>current.words['added'+i]).every(Boolean),'all concurrent changes retained');
    await Promise.all([req('/training',{modes:{listen:{one:{last_at:100}},done:{'2026-12-15_am':{at:100}}}}),req('/training',{modes:{listen:{two:{last_at:200}},done:{'2026-12-15_pm':{at:200}}}})]);
    let t=(await (await req('/training')).json()).modes;assert.ok(t.listen.one&&t.listen.two&&t.quick.old&&t.done['2026-12-01_am']&&t.done['2026-12-15_am']&&t.done['2026-12-15_pm']);
    // Restart the Durable Object: never re-import old KV after the migration marker.
    ctx=context(database);obj=new DurableSyncStore(ctx,base);
    current=await (await req('/state')).json();assert.equal(Object.keys(current.words).length,3112);assert.equal(kvReads,2);
    assert.equal((await req('/sync',{words:{bad:word('bad')}},'wrong')).status,401);
    assert.equal((await req('/sync',{words:{bad:word('bad')}},'synthetic',{...env,SYNC_COORDINATOR:undefined})).status,503);
    assert.equal(kvWrites,0,'no legacy KV writes on success or unavailable coordinator');
    // A failed import leaves no migration marker and no partial snapshot.
    const badDb=new DatabaseSync(':memory:'),badCtx=context(badDb);
    new DurableSyncStore(badCtx,{...base,WEAK_SYNC_KV:{get:async(k)=>k===weakKey?original:null}});
    await assert.rejects(badCtx.ready,/Migration source invalid/);
    assert.equal(badDb.prepare('SELECT count(*) AS n FROM sync_snapshots').get().n,0);badDb.close();
    // Simulate a scheduled GitHub flush without live requests.
    const realFetch=globalThis.fetch;let puts=0;
    globalThis.fetch=async(u,o)=>{if(o.method==='PUT'){puts++;const payload=JSON.parse(Buffer.from(JSON.parse(o.body).content,'base64').toString('utf8'));assert.equal(Object.keys(payload.words).length,3112);return new Response('{}',{status:200})}return new Response(JSON.stringify({sha:'synthetic',encoding:'base64',content:Buffer.from(JSON.stringify(original)).toString('base64')}))};
    try{
      let jobs=[];await worker.scheduled({scheduledTime:Date.UTC(2026,11,15,6,0)},env,{waitUntil:p=>jobs.push(p)});assert.equal(jobs.length,0);
      jobs=[];await worker.scheduled({scheduledTime:Date.UTC(2026,11,15,0,0)},env,{waitUntil:p=>jobs.push(p)});await Promise.all(jobs);assert.equal(puts,1);
    }finally{globalThis.fetch=realFetch}
    console.log('Durable-sync prototype: SQLite atomic import, 3100 records, concurrent updates, restart, closed fallback and scheduled backup passed.');
  }finally{database.close()}
})().catch(e=>{console.error(e);process.exit(1)});
