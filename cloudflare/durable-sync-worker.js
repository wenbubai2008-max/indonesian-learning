// STAGING PROTOTYPE. Never deploy as production until the migration runbook is signed off.
// Use a separate SQLite-backed Durable Object namespace and test KV/backup credentials.
import legacyWorker,{inFlushWindow} from './weakness-sync-worker.js';
const KEYS=['weakness-state-v1','training-state-v1'];
const MARKER='__sync_migrated_v1';
const CHUNK=128*1024; // code units; safely below the SQLite row size limit even for UTF-8
const isMap=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
function chunks(s){
  const out=[];
  for(let i=0;i<s.length;){
    let end=Math.min(s.length,i+CHUNK);
    if(end<s.length&&s.charCodeAt(end-1)>=0xd800&&s.charCodeAt(end-1)<=0xdbff)end--;
    out.push(s.slice(i,end));i=end;
  }
  return out;
}
function validSnapshot(key,x){
  if(!isMap(x)||x.version!==1)return false;
  if(key===KEYS[0])return isMap(x.words)&&typeof x.dirty==='boolean';
  return isMap(x.modes)&&Object.values(x.modes).every(isMap);
}
function readRaw(sql,key){
  const rows=[...sql.exec('SELECT seq, data FROM sync_snapshots WHERE name=? ORDER BY seq',key)];
  if(!rows.length)return null;
  if(rows.some((r,i)=>r.seq!==i||typeof r.data!=='string'))throw Error('Durable snapshot chunks are incomplete');
  return rows.map(r=>r.data).join('');
}
function writeRaw(sql,key,raw){
  sql.exec('DELETE FROM sync_snapshots WHERE name=?',key);
  chunks(raw).forEach((s,i)=>sql.exec('INSERT INTO sync_snapshots(name,seq,data) VALUES (?,?,?)',key,i,s));
}
export class DurableSyncStore{
  constructor(ctx,env){
    this.ctx=ctx;this.env=env;
    const storage=ctx.storage,sql=storage.sql;
    ctx.blockConcurrencyWhile(async()=>{
      sql.exec('CREATE TABLE IF NOT EXISTS sync_snapshots(name TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(name,seq))');
      if(readRaw(sql,MARKER)!==null){
        for(const key of KEYS){const raw=readRaw(sql,key);if(raw===null||!validSnapshot(key,JSON.parse(raw)))throw Error('Migrated snapshot is missing or invalid');}
        return;
      }
      if(!env.WEAK_SYNC_KV)throw Error('Migration source KV missing');
      // First boot only, after an operator has stopped all legacy writers and
      // verified both snapshots. Missing data must not be initialized as empty.
      const snapshots=await Promise.all(KEYS.map(key=>env.WEAK_SYNC_KV.get(key,'json')));
      if(snapshots.some((x,i)=>!validSnapshot(KEYS[i],x)))throw Error('Migration source invalid or missing; restore/verify before cutover');
      storage.transactionSync(()=>{
        KEYS.forEach((key,i)=>writeRaw(sql,key,JSON.stringify(snapshots[i])));
        writeRaw(sql,MARKER,JSON.stringify({version:1,imported_at:new Date().toISOString()}));
      });
    });
    const adapter={
      get:async(key,type)=>{
        if(!KEYS.includes(key))throw Error('Unknown storage key');
        const raw=readRaw(sql,key);
        if(raw===null)throw Error('Durable snapshot missing after migration');
        return type==='json'?JSON.parse(raw):raw;
      },
      put:async(key,raw)=>{
        if(!KEYS.includes(key)||!validSnapshot(key,JSON.parse(raw)))throw Error('Invalid durable snapshot write');
        storage.transactionSync(()=>writeRaw(sql,key,raw));
      }
    };
    // A single Durable Object handles all legacy reads, updates and flushes.
    // The existing serial queue is keyed to this stable adapter, not to KV.
    this.innerEnv={...env,WEAK_SYNC_KV:adapter};
  }
  async fetch(request){return legacyWorker.fetch(request,this.innerEnv);}
}
function coordinator(env){
  if(env.SYNC_STORE_MODE!=='durable'||!env.SYNC_COORDINATOR)throw Error('Durable mode not explicitly configured');
  return env.SYNC_COORDINATOR.get(env.SYNC_COORDINATOR.idFromName('indonesian-learning-sync-v1'));
}
function unavailable(){return new Response(JSON.stringify({error:'durable_sync_unavailable'}),{status:503,headers:{'content-type':'application/json'}});}
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    // Preserve CORS, authorization and unknown-route handling without touching data.
    if(request.method==='OPTIONS'||!env.SYNC_KEY||request.headers.get('x-sync-key')!==env.SYNC_KEY
      ||!['GET /state','POST /sync','GET /training','POST /training','POST /flush'].includes(request.method+' '+path)){
      return legacyWorker.fetch(request,env);
    }
    // Never fall back to stale legacy KV after a Durable Object is active.
    try{return await coordinator(env).fetch(request);}catch(e){return unavailable();}
  },
  async scheduled(event,env,ctx){
    if(!inFlushWindow(event?.scheduledTime||Date.now()))return;
    ctx.waitUntil((async()=>{
      const response=await coordinator(env).fetch(new Request('https://sync.internal/flush',{method:'POST',headers:{'x-sync-key':env.SYNC_KEY}}));
      if(!response.ok)throw Error('Durable scheduled flush failed: '+response.status);
    })());
  }
};
