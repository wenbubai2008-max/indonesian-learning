const KV_KEY='weakness-state-v1';
const MAX_RECORDS_PER_REQUEST=10000;
const isMap=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
class BadRequest extends Error{constructor(message,status=400){super(message);this.status=status;}}
function checkedMap(x,label){
  if(!isMap(x))throw new BadRequest(label+' must be an object');
  if(Object.keys(x).length>MAX_RECORDS_PER_REQUEST)throw new BadRequest(label+' exceeds '+MAX_RECORDS_PER_REQUEST+' records; split the request',413);
  return x;
}
// This queue only serializes requests sharing one Worker isolate. It is not
// a distributed lock; a Durable Object is needed for cross-location atomicity.
const queues=new WeakMap();
function serial(env,job){
  const key=env.WEAK_SYNC_KV;
  const previous=queues.get(key)||Promise.resolve();
  const next=previous.catch(()=>{}).then(job);
  queues.set(key,next);
  return next.finally(()=>{if(queues.get(key)===next)queues.delete(key)});
}
function nextStamp(previous){return new Date(Math.max(Date.now(),(Date.parse(previous||'')||0)+1)).toISOString();}


function cors(env,origin){
  const allowed=String(env.ALLOWED_ORIGIN||'https://wenbubai2008-max.github.io').split(',').map(s=>s.trim()).filter(Boolean);
  const ok=allowed.includes(origin)?origin:allowed[0]||'*';
  return {'access-control-allow-origin':ok,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,x-sync-key','access-control-max-age':'86400','vary':'Origin'};
}
function json(data,status,env,origin){return new Response(JSON.stringify(data),{status:status||200,headers:Object.assign({'content-type':'application/json; charset=utf-8'},cors(env,origin))});}
function authorized(req,env){return !!env.SYNC_KEY&&req.headers.get('x-sync-key')===env.SYNC_KEY;}
function iso(v){if(!v)return '';const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)?new Date(n).toISOString():'';}
function norm(s){return String(s||'').trim().toLowerCase();}
function pick(x,k,max){const v=x&&x[k];if(v===undefined||v===null)return undefined;if(Array.isArray(v))return v.slice(0,max||8).map(a=>String(a).slice(0,120));return String(v).slice(0,max||500);}
function cleanRecord(r,key){
  const reasons=Array.isArray(r&&r.reasons)?r.reasons.map(x=>String(x).slice(0,80)):[];
  const excluded=!!r&&(r.excluded===true||r.dismissed===true||r.skip_training===true||['excluded','dismissed'].includes(r.status)||reasons.some(x=>['training_excluded','excluded','dismissed'].includes(x)));
  const flags=excluded?['training_excluded',...reasons.filter(x=>x.startsWith('training_excluded_'))]:[];
  const out={word:pick(r,'word',120)||key,status:excluded||r&&r.status==='mastered'?'mastered':'active',updated_at:iso(r&&r.updated_at)||new Date().toISOString()};
  ['display','cn','root','root_cn','last_wrong','last_review','last_mastered','source','source_date','session'].forEach(k=>{const v=pick(r,k,k==='cn'?300:160);if(v!==undefined&&v!=='')out[k]=v;});
  if(excluded||Array.isArray(r&&r.reasons))out.reasons=[...new Set([...flags,...reasons])].slice(0,8);
  if(Array.isArray(r&&r.reason_history))out.reason_history=r.reason_history.slice(-32).map(x=>String(x).slice(0,80));
  out.wrong_count=Math.max(0,Math.min(9999,Number(r&&r.wrong_count||0)));
  out.right_streak=Math.max(0,Math.min(9999,Number(r&&r.right_streak||0)));
  return out;
}
async function loadState(env){
  if(!env.WEAK_SYNC_KV)throw new Error('Missing WEAK_SYNC_KV binding');
  const x=await env.WEAK_SYNC_KV.get(KV_KEY,'json');
  if(x==null)return {version:1,updated_at:null,dirty:false,words:{}};
  if(!isMap(x)||!isMap(x.words))throw Error('Invalid weakness KV snapshot; restore from backup before writing');
  return x;
}
async function saveState(env,state){await env.WEAK_SYNC_KV.put(KV_KEY,JSON.stringify(state));}
function mergeWords(base,incoming){
  const out=Object.assign(Object.create(null),base||{});
  Object.keys(incoming||{}).forEach(k0=>{
    const raw=incoming[k0]||{},k=norm(raw.word||k0);if(!k)return;
    const r=cleanRecord(raw,k),old=out[k];
    const rt=Date.parse(r.updated_at||0)||0,ot=Date.parse(old&&old.updated_at||0)||0;
    if(!old||rt>=ot)out[k]=r;
  });
  return out;
}
function ghBase(env){const owner=env.GITHUB_OWNER||'wenbubai2008-max',repo=env.GITHUB_REPO||'indonesian-learning',path=env.SYNC_FILE||'data/weakness-sync.json';return {owner,repo,path,branch:env.GITHUB_BRANCH||'main'};}
async function ghFetch(env,url,opt){
  const r=await fetch(url,Object.assign({},opt||{},{headers:Object.assign({'authorization':'Bearer '+env.GITHUB_TOKEN,'accept':'application/vnd.github+json','x-github-api-version':'2022-11-28','user-agent':'indo-learning-sync-worker'},opt&&opt.headers||{})}));
  return r;
}
async function readGitHub(env){
  const g=ghBase(env),u=`https://api.github.com/repos/${g.owner}/${g.repo}/contents/${g.path}?ref=${encodeURIComponent(g.branch)}`;
  const r=await ghFetch(env,u,{headers:{accept:'application/vnd.github.object+json'}});
  if(!r.ok)throw Error('GitHub backup read '+r.status+'; refusing empty-state recovery');
  const j=await r.json();if(!j.sha)throw Error('GitHub backup metadata has no SHA');
  let text;
  if(j.encoding==='base64'&&j.content){
    const bytes=Uint8Array.from(atob(String(j.content).replace(/\n/g,'')),c=>c.charCodeAt(0));
    text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }else{
    // Contents API omits base64 for files over 1 MB. Read the raw blob
    // at the exact SHA, not a moving branch URL.
    const raw=await ghFetch(env,`https://api.github.com/repos/${g.owner}/${g.repo}/git/blobs/${j.sha}`,{headers:{accept:'application/vnd.github.raw+json'}});
    if(!raw.ok)throw Error('GitHub raw backup read '+raw.status);
    text=await raw.text();
  }
  const data=JSON.parse(text);
  if(!isMap(data)||!isMap(data.words))throw Error('Invalid GitHub backup; refusing empty-state recovery');
  return {sha:j.sha,data};
}
function b64(s){const bytes=new TextEncoder().encode(s);let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(bin);}
async function writeGitHub(env,snapshot){
  if(!env.GITHUB_TOKEN)throw new Error('Missing GITHUB_TOKEN');
  const g=ghBase(env),old=await readGitHub(env);
  // A stale/partial KV snapshot must never erase a word already backed up.
  // Stop and reconcile rather than silently claiming a successful flush.
  for(const [k,r] of Object.entries(old.data.words)){
    const local=snapshot.words&&Object.prototype.hasOwnProperty.call(snapshot.words,k)&&snapshot.words[k];
    if(!local||(Date.parse(r.updated_at||'')||0)>(Date.parse(local.updated_at||'')||0))throw Error('GitHub backup contains missing or newer records; reconcile before flush');
  }
  const published={version:1,updated_at:snapshot.updated_at||new Date().toISOString(),words:snapshot.words||{}};
  const body={message:'chore: sync learning weakness state',content:b64(JSON.stringify(published,null,2)),branch:g.branch};if(old.sha)body.sha=old.sha;
  const u=`https://api.github.com/repos/${g.owner}/${g.repo}/contents/${g.path}`;
  const r=await ghFetch(env,u,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok){const t=await r.text();throw new Error('GitHub write '+r.status+' '+t.slice(0,160));}return true;
}
// 2026-10-14: per-device training schedules (quick / listen / auto) synced across devices. Stored only in KV
// (never written to GitHub). Each word keeps the record with the newest practice time.
const TRAIN_KEY='training-state-v1';
// 2026-12-07: done = lesson completion ("我学完了"), key YYYY-MM-DD_am|pm, value {at}. Completion is never undone, so any record counts.
const TRAIN_FIELDS={quick:'last',listen:'last_at',auto:'last_at',done:'at'};
function tsAny(v){if(!v)return 0;if(typeof v==='number')return v;const n=Date.parse(String(v).replace(' ','T'));return Number.isFinite(n)?n:0;}
// 2026-10-16: lesson-end recall (self-report). Per word one history entry per day; the EARLIEST attempt of a day wins,
// so a later answer on another device never replaces the day's first recall. Same rule as data/lesson-end-recall.js.
function mergeRecall(a,b){
  const by={};
  [a,b].forEach(r=>{if(!r||typeof r!=='object')return;const hist=Array.isArray(r.hist)&&r.hist.length?r.hist:(r.day?[{day:r.day,result:r.result,at:r.at,lesson:r.lesson}]:[]);
    hist.slice(0,60).forEach(h=>{if(!h||!/^\d{4}-\d{2}-\d{2}$/.test(h.day||'')||!['fast','slow','fail'].includes(h.result))return;const cur=by[h.day];if(!cur||tsAny(h.at)<tsAny(cur.at))by[h.day]={day:h.day,result:h.result,at:String(h.at||'').slice(0,40),lesson:String(h.lesson||'').slice(0,20)};});});
  const hist=Object.keys(by).sort().slice(-20).map(d=>by[d]);if(!hist.length)return null;
  const top=hist[hist.length-1];return {day:top.day,result:top.result,at:top.at,lesson:top.lesson,hist};
}
function mergeTraining(base,incoming){
  const out={};
  const rc=Object.assign(Object.create(null),base&&base.recall||{}),ri=incoming&&incoming.recall||{};
  Object.keys(ri).forEach(k0=>{const k=norm(k0);if(!k||JSON.stringify(ri[k0]||null).length>4000)return;const m=mergeRecall(rc[k],ri[k0]);if(m)rc[k]=m;});
  out.recall=rc;
  Object.keys(TRAIN_FIELDS).forEach(mode=>{
    const field=TRAIN_FIELDS[mode],cur=Object.assign(Object.create(null),base&&base[mode]||{}),inc=incoming&&incoming[mode]||{};
    Object.keys(inc).forEach(k0=>{
      const r=inc[k0],k=norm(k0);if(!k||!r||typeof r!=='object'||Array.isArray(r))return;
      if(JSON.stringify(r).length>4000)return;
      if(!cur[k]||tsAny(r[field])>tsAny(cur[k][field]))cur[k]=r;
    });
    out[mode]=cur;
  });
  return out;
}
async function loadTraining(env){
  if(!env.WEAK_SYNC_KV)throw new Error('Missing WEAK_SYNC_KV binding');
  const x=await env.WEAK_SYNC_KV.get(TRAIN_KEY,'json');
  if(x!=null&&(!isMap(x)||!isMap(x.modes)))throw Error('Invalid training KV snapshot; restore before writing');
  const t=x||{version:1,updated_at:null,modes:{quick:{},listen:{},auto:{}}};
  for(const mode of [...Object.keys(TRAIN_FIELDS),'recall'])if(t.modes[mode]!=null&&!isMap(t.modes[mode]))throw Error('Invalid training mode '+mode);
  if(!t.modes.recall)t.modes.recall={}; // presence of modes.recall tells the page this Worker can sync lesson-end recall
  if(!t.modes.done)t.modes.done={}; // 2026-12-07: presence of modes.done tells the page this Worker can sync lesson completion
  return t;
}
// 2026-10-14 (user decision): the 5-minute cron used to write every change to GitHub, so practice sessions produced a
// commit (and a runtime rebuild) every few minutes. Devices sync through KV directly, so GitHub only needs the state
// before each generator reads the runtime: 07:24 AM lesson, 11:24 reading, 17:30 PM lesson (Jakarta, UTC+7), plus
// one evening snapshot. The cron keeps firing every 5 minutes; outside these windows it does nothing. A window has
// several 5-minute ticks, so a failed write is retried, and a clean state (dirty=false) never writes.
// "立即同步" (POST /flush) still writes at once.
const FLUSH_WINDOWS_WIB=[[6*60+40,7*60+15],[10*60+40,11*60+15],[16*60+40,17*60+20],[21*60,21*60+10]];
function inFlushWindow(ms){const d=new Date(Number(ms)+7*3600000),m=d.getUTCHours()*60+d.getUTCMinutes();return FLUSH_WINDOWS_WIB.some(w=>m>=w[0]&&m<w[1]);}
async function ensureState(env){
  const state=await loadState(env);
  if(state.updated_at||Object.keys(state.words).length)return state;
  // Both GET and first POST must hydrate the existing backup. Do not create
  // an empty KV record if GitHub is unavailable or returns malformed data.
  const gh=await readGitHub(env);
  return {version:1,updated_at:gh.data.updated_at||nextStamp(null),dirty:false,words:gh.data.words};
}
async function flush(env){
  const state=await loadState(env);if(!state.dirty)return {flushed:false};
  const stamp=state.updated_at||new Date().toISOString(),snapshot={version:1,updated_at:stamp,words:state.words||{}};
  await writeGitHub(env,snapshot);
  const latest=await loadState(env);if(latest.updated_at===stamp){latest.dirty=false;await saveState(env,latest);}return {flushed:true,updated_at:stamp};
}

// Edge Read Aloud TTS. The browser calls this authenticated route because
// Chrome/Safari cannot set the WebSocket headers required by the Edge service.
// The voice is deliberately fixed: website content must always use the same
// Indonesian female voice instead of accepting arbitrary public relay input.
const TTS_VOICE='id-ID-GadisNeural';
const TTS_TOKEN='6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const TTS_VERSION='1-159.0.4402.55';
const TTS_URL='https://api.msedgeservices.com/tts/cognitiveservices/websocket/v1';
const TTS_RATES=new Set(['-10%','-5%','-3%','+0%']);
function ttsHex(bytes){return Array.from(bytes).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();}
function ttsId(){return crypto.randomUUID().replace(/-/g,'');}
function ttsXml(text){return String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');}
async function ttsSignature(){
  const seconds=Math.floor(Date.now()/1000)+11644473600,rounded=seconds-seconds%300,ticks=rounded*10000000;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticks.toFixed(0)+TTS_TOKEN));
  return ttsHex(new Uint8Array(digest));
}
function ttsConfig(stamp){
  return `X-Timestamp:${stamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`+
    '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}';
}
function ttsSsml(id,stamp,text,rate){
  const body=`<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="id-ID"><voice name="${TTS_VOICE}"><prosody pitch="+0Hz" rate="${rate}" volume="+0%">${ttsXml(text)}</prosody></voice></speak>`;
  return `X-RequestId:${id}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${stamp}\r\nPath:ssml\r\n\r\n${body}`;
}
function ttsTextPath(data){const m=/Path:([^\r\n]+)/i.exec(String(data||''));return m?m[1].trim():'';}
function ttsBinary(data){
  const bytes=data instanceof ArrayBuffer?new Uint8Array(data):ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):null;
  if(!bytes||bytes.length<2)throw new Error('Invalid TTS audio frame');
  const n=(bytes[0]<<8)|bytes[1];if(bytes.length<2+n)throw new Error('Truncated TTS audio frame');
  const head=new TextDecoder().decode(bytes.subarray(2,2+n));
  return {path:ttsTextPath(head),body:bytes.slice(2+n)};
}
function ttsJoin(chunks){const size=chunks.reduce((n,x)=>n+x.length,0),out=new Uint8Array(size);let at=0;for(const x of chunks){out.set(x,at);at+=x.length;}return out;}
async function synthesizeTts(text,rate){
  const id=ttsId(),url=new URL(TTS_URL);url.searchParams.set('Ocp-Apim-Subscription-Key',TTS_TOKEN);url.searchParams.set('Sec-MS-GEC',await ttsSignature());url.searchParams.set('Sec-MS-GEC-Version',TTS_VERSION);url.searchParams.set('ConnectionId',id);
  const muid=ttsHex(crypto.getRandomValues(new Uint8Array(16)));
  const response=await fetch(url.toString(),{headers:{Upgrade:'websocket','Sec-WebSocket-Version':'13','User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0','Accept-Language':'en-US,en;q=0.9',Pragma:'no-cache','Cache-Control':'no-cache',Origin:'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',Cookie:'MUID='+muid}});
  if(response.status!==101||!response.webSocket)throw new Error('TTS WebSocket '+response.status);
  const socket=response.webSocket;socket.binaryType='arraybuffer';socket.accept();
  return await new Promise((resolve,reject)=>{
    const chunks=[];let done=false;
    const timer=setTimeout(()=>finish(new Error('TTS timeout')),20000);
    const cleanup=()=>{clearTimeout(timer);socket.removeEventListener('message',onMessage);socket.removeEventListener('close',onClose);socket.removeEventListener('error',onError);};
    const finish=err=>{if(done)return;done=true;cleanup();try{socket.close(1000,'done');}catch(e){}if(err)reject(err);else if(!chunks.length)reject(new Error('TTS returned no audio'));else resolve(ttsJoin(chunks));};
    const onMessage=event=>{try{if(typeof event.data==='string'){if(ttsTextPath(event.data)==='turn.end')finish();return;}const frame=ttsBinary(event.data);if(frame.path==='audio'&&frame.body.length)chunks.push(frame.body);}catch(e){finish(e);}};
    const onClose=()=>finish(chunks.length?undefined:new Error('TTS closed without audio'));
    const onError=()=>finish(new Error('TTS WebSocket error'));
    socket.addEventListener('message',onMessage);socket.addEventListener('close',onClose);socket.addEventListener('error',onError);
    const stamp=new Date().toUTCString();socket.send(ttsConfig(stamp));socket.send(ttsSsml(ttsId(),stamp,text,rate));
  });
}
async function ttsCacheKey(text,rate){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(TTS_VOICE+'\n'+rate+'\n'+text));return ttsHex(new Uint8Array(digest));}
function ttsResponse(audio,env,origin,hit){return new Response(audio,{status:200,headers:Object.assign({'content-type':'audio/mpeg','cache-control':'public, max-age=31536000, immutable','x-tts-voice':TTS_VOICE,'x-tts-cache':hit?'HIT':'MISS'},cors(env,origin))});}
async function handleTts(request,env,origin,ctx){
  const body=await request.json();const text=String(body&&body.text||'').replace(/\s+/g,' ').trim(),rate=String(body&&body.rate||'-5%');
  if(!text)throw new BadRequest('text is required');if(text.length>1200)throw new BadRequest('text exceeds 1200 characters',413);if(!TTS_RATES.has(rate))throw new BadRequest('unsupported speech rate');
  const cache=globalThis.caches&&globalThis.caches.default,key=await ttsCacheKey(text,rate),cacheRequest=new Request('https://tts-cache.invalid/'+key);
  if(cache){const saved=await cache.match(cacheRequest);if(saved)return ttsResponse(await saved.arrayBuffer(),env,origin,true);}
  const audio=await synthesizeTts(text,rate),response=ttsResponse(audio,env,origin,false);
  if(cache){const put=cache.put(cacheRequest,response.clone());if(ctx&&ctx.waitUntil)ctx.waitUntil(put);else await put;}
  return response;
}

export default {
  async fetch(request,env,ctx){
    const origin=request.headers.get('origin')||'';
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(env,origin)});
    if(!authorized(request,env))return json({error:'unauthorized'},401,env,origin);
    const url=new URL(request.url);
    try{
      if(request.method==='GET'&&url.pathname==='/state'){
        const state=await serial(env,()=>ensureState(env));
        return json({version:1,updated_at:state.updated_at||null,words:state.words||{}},200,env,origin);
      }
      if(request.method==='POST'&&url.pathname==='/sync'){
        const body=await request.json(),incoming=checkedMap(body&&body.words,'words');
        return await serial(env,async()=>{
          const state=await ensureState(env),words=mergeWords(state.words,incoming);
          if(JSON.stringify(words)!==JSON.stringify(state.words)){
            state.words=words;state.updated_at=nextStamp(state.updated_at);state.dirty=true;state.last_device=String(body.device_id||'').slice(0,120);await saveState(env,state);
          }
          return json({ok:true,queued:!!state.dirty,updated_at:state.updated_at,count:Object.keys(state.words).length},200,env,origin);
        });
      }
      if(request.method==='GET'&&url.pathname==='/training'){
        const t=await serial(env,()=>loadTraining(env));return json({version:1,updated_at:t.updated_at||null,modes:t.modes},200,env,origin);
      }
      if(request.method==='POST'&&url.pathname==='/training'){
        const body=await request.json(),modes=checkedMap(body&&body.modes,'modes');
        for(const [mode,records] of Object.entries(modes)){
          if(!Object.prototype.hasOwnProperty.call(TRAIN_FIELDS,mode)&&mode!=='recall')throw new BadRequest('Unknown training mode '+mode);
          for(const r of Object.values(checkedMap(records,mode))){
            if(!isMap(r))throw new BadRequest('Invalid training record in '+mode);
            if(JSON.stringify(r).length>4000)throw new BadRequest('Training record exceeds size limit',413);
          }
        }
        return await serial(env,async()=>{
          const t=await loadTraining(env),merged=mergeTraining(t.modes,modes);
          if(JSON.stringify(merged)!==JSON.stringify(t.modes)){
            t.modes=merged;t.updated_at=nextStamp(t.updated_at);t.last_device=String(body.device_id||'').slice(0,120);
            await env.WEAK_SYNC_KV.put(TRAIN_KEY,JSON.stringify(t));
          }
          return json({ok:true,updated_at:t.updated_at||null,counts:Object.fromEntries(Object.keys(t.modes).map(m=>[m,Object.keys(t.modes[m]).length]))},200,env,origin);
        });
      }
      if(request.method==='POST'&&url.pathname==='/flush')return json(Object.assign({ok:true},await serial(env,()=>flush(env))),200,env,origin);
      if(request.method==='POST'&&url.pathname==='/tts')return await handleTts(request,env,origin,ctx);
      return json({error:'not_found'},404,env,origin);
    }catch(e){return json({error:String(e&&e.message||e)},e instanceof BadRequest?e.status:(url.pathname==='/tts'?502:500),env,origin);}
  },
  async scheduled(event,env,ctx){if(!inFlushWindow(event&&event.scheduledTime||Date.now()))return;ctx.waitUntil(serial(env,()=>flush(env)));}
};
