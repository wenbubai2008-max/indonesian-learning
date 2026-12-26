(function(){
  'use strict';
  // 全站唯一印尼语语音模块（2026-12-21 Google Cloud TTS 升级）。
  // 链路只有一条：本模块 -> Cloud Run voice-service（/auth、/tts、/quota）。
  // 没有本机语音、没有第三方在线音频回退；失败时明确提示并可重试，不静默降级。
  // Cloud Run voice-service 地址（不要带末尾斜杠）。
  const VOICE_API_BASE='https://indo-voice-884288492615.asia-southeast2.run.app';
  const CACHE_VERSION='gtts2';
  const SETTINGS_KEY='indo_voice_settings_v1';
  const SESSION_KEY='indo_voice_session_v1';
  const PREVIEW_TEXT='Selamat pagi, apa kabar hari ini? Saya sedang belajar bahasa Indonesia.';
  const RATES=[0.7,0.8,0.9,1.0,1.1,1.2];
  const DEFAULT_RATE=0.9;
  const MAX_SEGMENT_CHARS=600;
  const MEMORY_CACHE_MAX_ITEMS=60;
  const MEMORY_CACHE_MAX_BYTES=20*1024*1024;
  const IDB_CACHE_MAX_ITEMS=300;
  const IDB_CACHE_MAX_BYTES=50*1024*1024;
  // auto = 后端优先 Chirp 3 HD，额度到安全上限后由后端自动切换；其余七个为可手动选的音色。
  const PUCK='id-ID-Chirp3-HD-Puck';
  const VOICES=[
    {id:'auto',label:'自动选择',gender:'',model:'优先 Chirp 3 HD，额度不足时自动切换'},
    {id:'id-ID-Chirp3-HD-Aoede',label:'Aoede',gender:'女声',model:'Chirp 3 HD'},
    {id:'id-ID-Chirp3-HD-Kore',label:'Kore',gender:'女声',model:'Chirp 3 HD'},
    {id:'id-ID-Chirp3-HD-Zephyr',label:'Zephyr',gender:'女声',model:'Chirp 3 HD'},
    {id:PUCK,label:'Puck',gender:'男声',model:'Chirp 3 HD'},
    {id:'id-ID-Wavenet-A',label:'WaveNet A',gender:'女声',model:'WaveNet'},
    {id:'id-ID-Wavenet-D',label:'WaveNet D',gender:'女声',model:'WaveNet'},
    {id:'id-ID-Wavenet-C',label:'WaveNet C',gender:'男声',model:'WaveNet'}
  ];

  let playToken=0;
  let activeAudio=null;
  let activeCancel=null; // 取消当前正在播放/等待开始的音频，并让等待者落定
  let currentCall=null;  // {key,token,promise,started,mode} 用于同按钮重复点击去重
  const activeControllers=new Set();
  const inFlightFetches=new Map(); // cacheKey -> Promise<Blob>
  const memoryCache=new Map();     // cacheKey -> {blob,size,lastUsed,actualVoice}
  let settings=loadSettings();
  let lastActualVoice='';
  let lastQuota=null;
  let puckAvailable=false;
  let lastQuotaHeaders=null;
  let authPromise=null;
  let closeAuthDialog=null;
  let settingsEl=null;
  let quotaPromise=null;

  function apiConfigured(){return /^https:\/\//i.test(VOICE_API_BASE);}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function storageGet(key){try{return window.localStorage?window.localStorage.getItem(key):null;}catch(e){return null;}}
  function storageSet(key,value){try{if(window.localStorage)window.localStorage.setItem(key,value);}catch(e){}}
  function storageRemove(key){try{if(window.localStorage)window.localStorage.removeItem(key);}catch(e){}}
  function voiceLabel(id){
    const v=VOICES.find(x=>x.id===id);
    if(v)return v.id==='auto'?'自动选择':(v.label+'（'+v.gender+' · '+v.model+'）');
    return id||'';
  }

  // ---------- 设置与会话（同域名 localStorage，首页/书籍/词根页共享） ----------
  function loadSettings(){
    let raw=null;
    try{raw=JSON.parse(storageGet(SETTINGS_KEY)||'null');}catch(e){}
    const voice=raw&&VOICES.some(v=>v.id===raw.voice)?raw.voice:'auto';
    const rate=raw&&RATES.includes(Number(raw.rate))?Number(raw.rate):DEFAULT_RATE;
    return {voice,rate};
  }
  function saveSettings(){
    storageSet(SETTINGS_KEY,JSON.stringify(settings));
    window.indonesianVoiceProfile={
      provider:'google-cloud-tts',
      voice:settings.voice,
      rate:settings.rate,
      voices:VOICES.map(v=>v.id),
      rates:RATES.slice(),
      apiConfigured:apiConfigured()
    };
  }
  function parseExpiry(value){
    if(value==null||value==='')return 0;
    if(typeof value==='number')return value>1e12?value:(value>1e9?value*1000:0);
    const t=Date.parse(String(value));
    return Number.isFinite(t)?t:0;
  }
  function loadSession(){
    let raw=null;
    try{raw=JSON.parse(storageGet(SESSION_KEY)||'null');}catch(e){}
    const token=raw&&typeof raw.token==='string'?raw.token:'';
    if(!token)return null;
    // Session is permanent until revoked server-side (password rotation /
    // revoke-sessions); expires_at is metadata only, never a local cutoff.
    return {token,expires_at:raw.expires_at||null};
  }
  function saveSession(token,expiresAt){
    storageSet(SESSION_KEY,JSON.stringify({token,expires_at:expiresAt||null}));
  }
  function clearSession(){storageRemove(SESSION_KEY);}

  // ---------- toast（沿用 #ttsStatusBox） ----------
  function status(msg,bad,retryFn){
    if(typeof document==='undefined'||!document.body)return;
    let el=document.getElementById('ttsStatusBox');
    if(!el){
      el=document.createElement('div');
      el.id='ttsStatusBox';
      el.setAttribute('role','status');
      document.body.appendChild(el);
    }
    el.style.cssText='position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:100000;padding:10px 14px;border-radius:12px;background:'+(bad?'#b42318':'#172033')+';color:#fff;font-size:14px;box-shadow:0 8px 30px rgba(0,0,0,.18);max-width:88vw;text-align:center;display:flex;align-items:center;gap:10px;';
    el.textContent='';
    const span=document.createElement('span');
    span.textContent=msg;
    el.appendChild(span);
    if(typeof retryFn==='function'){
      const btn=document.createElement('button');
      btn.type='button';
      btn.textContent='重试';
      btn.style.cssText='flex:none;border:1px solid rgba(255,255,255,.6);background:transparent;color:#fff;border-radius:8px;padding:4px 10px;font:inherit;cursor:pointer;';
      btn.addEventListener('click',()=>{el.remove();retryFn();});
      el.appendChild(btn);
    }
    clearTimeout(el._timer);
    el._timer=setTimeout(()=>{if(el&&el.remove)el.remove();},retryFn?6000:2600);
  }

  // ---------- 弹窗样式（设置 + 密码共用，只注入一次） ----------
  function ensureStyle(){
    if(document.getElementById('indonesianVoiceStyle'))return;
    const style=document.createElement('style');
    style.id='indonesianVoiceStyle';
    style.textContent=[
      '.iv-overlay{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:99998;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}',
      '.iv-overlay.iv-auth{z-index:99999}',
      '.iv-panel{background:#fff;color:#172033;border-radius:18px;width:min(560px,100%);max-height:min(88vh,760px);overflow:auto;padding:20px;box-sizing:border-box;box-shadow:0 18px 50px rgba(0,0,0,.25);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '.iv-panel h2{margin:0;font-size:20px}',
      '.iv-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}',
      '.iv-close{border:0;background:#eef1f6;border-radius:10px;padding:7px 12px;cursor:pointer;font:inherit;font-weight:700}',
      '.iv-sub{color:#667085;font-size:13px;line-height:1.55;margin:4px 0 14px}',
      '.iv-section{margin-top:16px}',
      '.iv-section h3{margin:0 0 9px;font-size:15px}',
      '.iv-voice{display:flex;align-items:center;gap:10px;border:1px solid #e5e9f1;border-radius:12px;padding:10px 12px;margin-bottom:8px;cursor:pointer}',
      '.iv-voice:has(input:checked){border-color:#3157d5;background:#f3f7ff}',
      '.iv-voice input{flex:none;width:18px;height:18px}',
      '.iv-voice-main{flex:1;min-width:0}',
      '.iv-voice-main b{display:block;font-size:15px}',
      '.iv-voice-main small{color:#667085;font-size:12px}',
      '.iv-preview{flex:none;border:1px solid #d5def5;background:#fff;color:#3157d5;border-radius:9px;padding:6px 11px;cursor:pointer;font:inherit;font-size:13px;font-weight:700}',
      '.iv-rates{display:flex;flex-wrap:wrap;gap:8px}',
      '.iv-rate{border:1px solid #e5e9f1;border-radius:999px;padding:7px 13px;cursor:pointer;font-size:14px}',
      '.iv-rate:has(input:checked){border-color:#3157d5;background:#3157d5;color:#fff;font-weight:700}',
      '.iv-rate input{position:absolute;opacity:0;pointer-events:none}',
      '.iv-quota{border:1px solid #e5e9f1;border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.65}',
      '.iv-quota-row{margin-bottom:10px}',
      '.iv-quota-row:last-child{margin-bottom:0}',
      '.iv-bar{height:8px;border-radius:999px;background:#eef1f6;overflow:hidden;margin:4px 0}',
      '.iv-bar i{display:block;height:100%;background:#3157d5;border-radius:999px}',
      '.iv-bar.warn i{background:#d97706}',
      '.iv-muted{color:#667085}',
      '.iv-refresh{border:1px solid #d5def5;background:#fff;color:#3157d5;border-radius:9px;padding:6px 12px;cursor:pointer;font:inherit;font-size:13px;font-weight:700}',
      '.iv-saved{color:#16803b;font-size:13px;min-height:18px;margin-top:10px}',
      '.iv-password{width:100%;box-sizing:border-box;border:1px solid #d0d7e6;border-radius:11px;padding:11px 12px;font:inherit;font-size:16px}',
      '.iv-error{color:#b42318;font-size:13px;line-height:1.55;min-height:20px;margin:8px 0}',
      '.iv-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:6px}',
      '.iv-primary{border:0;background:#3157d5;color:#fff;border-radius:11px;padding:10px 18px;cursor:pointer;font:inherit;font-weight:800}',
      '.iv-primary:disabled{opacity:.55;cursor:default}',
      '.iv-secondary{border:0;background:#eef1f6;border-radius:11px;padding:10px 16px;cursor:pointer;font:inherit;font-weight:700}',
      '@media(max-width:650px){.iv-overlay{align-items:flex-end;padding:0}.iv-panel{width:100%;max-height:92vh;border-radius:20px 20px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom))}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // ---------- 访问密码 ----------
  // 首次真正需要后端（播放未缓存音频/试听/查额度）且无有效会话时才弹；
  // 进站和学习功能不需要密码。并发请求共用同一个弹窗。
  function promptPassword(){
    if(authPromise)return authPromise;
    if(!apiConfigured())return Promise.resolve(null);
    ensureStyle();
    authPromise=new Promise(resolve=>{
      const overlay=document.createElement('div');
      overlay.className='iv-overlay iv-auth';
      overlay.innerHTML=
        '<div class="iv-panel" role="dialog" aria-modal="true" aria-label="语音访问密码" style="width:min(420px,100%)">'+
        '<div class="iv-head"><h2>🔊 语音访问密码</h2></div>'+
        '<p class="iv-sub">第一次使用语音需要输入访问密码，只需输一次，之后约 30 天内不用再输。学习功能本身不需要密码。</p>'+
        '<input class="iv-password" type="password" autocomplete="current-password" placeholder="请输入访问密码" aria-label="访问密码">'+
        '<div class="iv-error" role="alert"></div>'+
        '<div class="iv-actions"><button type="button" class="iv-secondary" data-iv-cancel>取消</button>'+
        '<button type="button" class="iv-primary" data-iv-submit>确认并继续</button></div></div>';
      document.body.appendChild(overlay);
      const input=overlay.querySelector('.iv-password');
      const errorEl=overlay.querySelector('.iv-error');
      const submitBtn=overlay.querySelector('[data-iv-submit]');
      let settled=false;
      const finish=token=>{
        if(settled)return;
        settled=true;
        overlay.remove();
        document.removeEventListener('keydown',onKey,true);
        if(closeAuthDialog===finish)closeAuthDialog=null;
        authPromise=null;
        resolve(token||null);
      };
      closeAuthDialog=()=>finish(null);
      const onKey=ev=>{
        if(ev.key==='Escape'){ev.preventDefault();finish(null);}
        else if(ev.key==='Enter'&&document.activeElement===input){ev.preventDefault();submit();}
      };
      document.addEventListener('keydown',onKey,true);
      overlay.addEventListener('click',ev=>{if(ev.target===overlay)finish(null);});
      overlay.querySelector('[data-iv-cancel]').addEventListener('click',()=>finish(null));
      async function submit(){
        const password=input.value;
        if(!password){errorEl.textContent='请输入访问密码。';input.focus();return;}
        submitBtn.disabled=true;
        errorEl.textContent='';
        try{
          const res=await fetch(VOICE_API_BASE+'/auth',{
            method:'POST',
            headers:{'content-type':'application/json'},
            body:JSON.stringify({password}),
            cache:'no-store'
          });
          const data=await res.json().catch(()=>null);
          if(!res.ok){
            // 后端 message 原样透传（含输错次数/锁定提示），不自己编。
            const message=(data&&data.error&&data.error.message)||('验证失败（'+res.status+'），请稍后重试。');
            errorEl.textContent=message;
            submitBtn.disabled=false;
            input.select();
            return;
          }
          const token=data&&(data.token||data.access_token||data.session_token);
          if(!token){
            errorEl.textContent='验证服务返回异常，请稍后重试。';
            submitBtn.disabled=false;
            return;
          }
          saveSession(token,data.expires_at);
          finish(token);
        }catch(e){
          errorEl.textContent='网络连接失败，请检查网络后重试。';
          submitBtn.disabled=false;
        }
      }
      submitBtn.addEventListener('click',submit);
      setTimeout(()=>{try{input.focus();}catch(e){}},30);
    });
    return authPromise;
  }
  async function ensureSession(interactive){
    const session=loadSession();
    if(session)return session.token;
    if(!interactive)return null;
    return promptPassword();
  }

  function voiceError(code,message,statusCode){
    const err=new Error(message||code);
    err.code=code;
    if(statusCode)err.status=statusCode;
    return err;
  }
  function isCancelled(err){return !!err&&(err.code==='cancelled'||err.name==='AbortError');}

  async function readError(res){
    let data=null;
    try{data=await res.clone().json();}catch(e){}
    const message=(data&&data.error&&data.error.message)||(data&&data.message)||'';
    const code=(data&&data.error&&data.error.code)||'';
    return {message,code};
  }
  function captureQuotaHeaders(res){
    try{
      const actual=res.headers.get('x-voice-actual');
      if(actual)lastActualVoice=actual;
      const found={};
      if(typeof res.headers.forEach==='function'){
        res.headers.forEach((value,key)=>{
          if(/^x-(quota|voice|model|auto)/i.test(key))found[key.toLowerCase()]=value;
        });
      }
      if(Object.keys(found).length){
        lastQuotaHeaders=found;
        updateQuotaHeaderLine();
      }
      updateCurrentVoiceLine();
    }catch(e){}
  }

  // 带鉴权的后端请求：401 清会话并重新弹密码框后重试一次；
  // 网络失败/5xx 最多自动重试 1 次；401/429 不走自动重试。
  async function apiRequest(path,options){
    const opts=options||{};
    if(!apiConfigured())throw voiceError('not-configured','语音服务尚未配置完成，请稍后再试。');
    let authRetried=false;
    let autoRetried=false;
    for(;;){
      const token=await ensureSession(opts.interactive!==false);
      if(!token)throw voiceError('auth-cancelled','需要先输入语音访问密码。');
      if(opts.token!=null&&opts.token!==playToken)throw voiceError('cancelled','cancelled');
      const controller=typeof AbortController!=='undefined'?new AbortController():null;
      if(controller)activeControllers.add(controller);
      let res=null;
      try{
        res=await fetch(VOICE_API_BASE+path,{
          method:opts.method||'GET',
          headers:Object.assign(
            {authorization:'Bearer '+token},
            opts.body?{'content-type':'application/json'}:{}
          ),
          body:opts.body?JSON.stringify(opts.body):undefined,
          signal:controller?controller.signal:undefined,
          cache:'no-store'
        });
      }catch(e){
        if(controller)activeControllers.delete(controller);
        if(isCancelled(e)||(opts.token!=null&&opts.token!==playToken))throw voiceError('cancelled','cancelled');
        if(!autoRetried){autoRetried=true;await delay(600,opts.token);continue;}
        throw voiceError('network','网络连接失败，请检查网络后重试。');
      }
      if(controller)activeControllers.delete(controller);
      captureQuotaHeaders(res);
      if(res.status===401){
        clearSession();
        if(!authRetried&&opts.interactive!==false){
          authRetried=true;
          continue; // 下一轮 ensureSession 会弹密码框
        }
        const info=await readError(res);
        throw voiceError('unauthorized',info.message||'语音会话已失效，请重新输入访问密码。',401);
      }
      if(res.status>=500&&!autoRetried){
        autoRetried=true;
        await delay(600,opts.token);
        continue;
      }
      if(!res.ok){
        const info=await readError(res);
        const fallback=res.status===429
          ?'请求太频繁或本月额度已用完，请稍后再试。'
          :('语音服务请求失败（'+res.status+'），请稍后重试。');
        throw voiceError(info.code||('http-'+res.status),info.message||fallback,res.status);
      }
      return res;
    }
  }
  function delay(ms,token){
    return new Promise((resolve,reject)=>{
      setTimeout(()=>{
        if(token!=null&&token!==playToken)reject(voiceError('cancelled','cancelled'));
        else resolve();
      },ms);
    });
  }

  // ---------- 音频缓存：内存 Map + IndexedDB ----------
  // 键含版本/语言/请求音色/语速/文本。auto 模式下实际音色可能被后端切换，
  // 键仍用请求音色（auto），实际音色只记录在条目里用于额度区显示；
  // 这样额度切换前后同一句可能命中旧实际音色的缓存，属已知取舍。
  function cacheKey(text,voice,rate){
    return CACHE_VERSION+'|id-ID|'+voice+'|'+rate+'|'+text;
  }
  function memoryPut(key,blob,actualVoice){
    memoryCache.delete(key);
    memoryCache.set(key,{blob,size:blob.size||0,lastUsed:Date.now(),actualVoice:actualVoice||''});
    let total=0;
    memoryCache.forEach(v=>{total+=v.size;});
    while(memoryCache.size>MEMORY_CACHE_MAX_ITEMS||total>MEMORY_CACHE_MAX_BYTES){
      const oldestKey=memoryCache.keys().next().value;
      if(oldestKey===key)break;
      total-=memoryCache.get(oldestKey).size;
      memoryCache.delete(oldestKey);
    }
  }
  let idbPromise=null;
  function openIdb(){
    if(idbPromise)return idbPromise;
    idbPromise=new Promise(resolve=>{
      try{
        if(typeof indexedDB==='undefined')return resolve(null);
        const req=indexedDB.open('indonesian-voice-cache',1);
        req.onupgradeneeded=()=>{
          const db=req.result;
          if(!db.objectStoreNames.contains('audio'))db.createObjectStore('audio');
          if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta');
        };
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>resolve(null);
        req.onblocked=()=>resolve(null);
      }catch(e){resolve(null);}
    });
    return idbPromise;
  }
  function idbRequest(storeName,mode,run){
    return openIdb().then(db=>{
      if(!db)return null;
      return new Promise(resolve=>{
        try{
          const tx=db.transaction(storeName,mode);
          const req=run(tx.objectStore(storeName));
          req.onsuccess=()=>resolve(req.result);
          req.onerror=()=>resolve(null);
          tx.onerror=()=>resolve(null);
        }catch(e){resolve(null);}
      });
    });
  }
  async function idbGet(key){
    const blob=await idbRequest('audio','readonly',store=>store.get(key));
    if(!blob||typeof blob.size!=='number'||blob.size<=0){
      if(blob)idbDelete(key); // 损坏条目删除，之后重新取
      return null;
    }
    const meta=await idbRequest('meta','readonly',store=>store.get(key));
    idbRequest('meta','readwrite',store=>store.put(
      {size:blob.size,lastUsed:Date.now(),actualVoice:(meta&&meta.actualVoice)||''},key));
    return {blob,actualVoice:(meta&&meta.actualVoice)||''};
  }
  function idbDelete(key){
    idbRequest('audio','readwrite',store=>store.delete(key));
    idbRequest('meta','readwrite',store=>store.delete(key));
  }
  async function idbPut(key,blob,actualVoice){
    const db=await openIdb();
    if(!db)return;
    await idbRequest('audio','readwrite',store=>store.put(blob,key));
    await idbRequest('meta','readwrite',store=>store.put(
      {size:blob.size||0,lastUsed:Date.now(),actualVoice:actualVoice||''},key));
    // LRU 清理：只读 meta（不加载音频本体）判断条数与总大小。
    const keys=await idbRequest('meta','readonly',store=>store.getAllKeys());
    const metas=await idbRequest('meta','readonly',store=>store.getAll());
    if(!Array.isArray(keys)||!Array.isArray(metas))return;
    const rows=keys.map((k,i)=>({key:k,size:(metas[i]&&metas[i].size)||0,lastUsed:(metas[i]&&metas[i].lastUsed)||0}));
    let total=rows.reduce((sum,r)=>sum+r.size,0);
    rows.sort((a,b)=>a.lastUsed-b.lastUsed);
    let count=rows.length;
    for(const row of rows){
      if(count<=IDB_CACHE_MAX_ITEMS&&total<=IDB_CACHE_MAX_BYTES)break;
      if(row.key===key)continue;
      idbDelete(row.key);
      count--;total-=row.size;
    }
  }
  async function clearAudioCache(){
    memoryCache.clear();
    inFlightFetches.clear();
    await idbRequest('audio','readwrite',store=>store.clear());
    await idbRequest('meta','readwrite',store=>store.clear());
  }

  async function fetchAudio(text,voice,rate,token,interactive){
    const res=await apiRequest('/tts',{
      method:'POST',
      body:{text,voice,rate},
      token,
      interactive
    });
    const type=(res.headers.get('content-type')||'').toLowerCase();
    const blob=await res.blob();
    if(!blob||!blob.size)throw voiceError('empty-audio','语音服务返回了空音频，请重试。');
    if(type&&!/^audio\//.test(type)&&type.indexOf('octet-stream')<0){
      throw voiceError('bad-audio','语音服务返回了无法播放的内容，请重试。');
    }
    const actual=res.headers.get('x-voice-actual')||'';
    if(actual)lastActualVoice=actual;
    return {blob,actualVoice:actual};
  }
  // 命中缓存不发请求、也不需要密码（音频已在本机）；未命中才走后端。
  function getAudio(text,voice,rate,token,interactive){
    const key=cacheKey(text,voice,rate);
    const hit=memoryCache.get(key);
    if(hit){
      hit.lastUsed=Date.now();
      memoryCache.delete(key);
      memoryCache.set(key,hit);
      return Promise.resolve(hit.blob);
    }
    const pending=inFlightFetches.get(key);
    if(pending)return pending;
    const promise=(async()=>{
      const stored=await idbGet(key).catch(()=>null);
      if(stored){
        memoryPut(key,stored.blob,stored.actualVoice);
        if(stored.actualVoice)lastActualVoice=stored.actualVoice;
        return stored.blob;
      }
      const fetched=await fetchAudio(text,voice,rate,token,interactive);
      memoryPut(key,fetched.blob,fetched.actualVoice);
      idbPut(key,fetched.blob,fetched.actualVoice).catch(()=>{});
      return fetched.blob;
    })();
    inFlightFetches.set(key,promise);
    const cleanup=()=>{if(inFlightFetches.get(key)===promise)inFlightFetches.delete(key);};
    promise.then(cleanup,cleanup);
    return promise;
  }

  // ---------- 长文本拆分：按自然句打包到约 600 字符，不截断词或拆分闭合引号 ----------
  function splitText(text,maxLen){
    const limit=maxLen||MAX_SEGMENT_CHARS;
    const clean=String(text||'').replace(/\s+/g,' ').trim();
    if(!clean)return [];
    if(clean.length<=limit)return [clean];
    const sentences=clean.match(/[^.!?…。！？;；]+(?:[.!?…。！？;；]+[”’"'\)\）]*)?/g)||[clean];
    const out=[];
    let cur='';
    const pushCur=()=>{if(cur){out.push(cur);cur='';}};
    const addPiece=piece=>{
      if(!piece)return;
      if(piece.length>limit){
        pushCur();
        let rest=piece;
        while(rest.length>limit){
          let cut=rest.lastIndexOf(' ',limit);
          if(cut<limit*0.4)cut=limit; // 单个超长词只能硬切，避免整段请求失败
          out.push(rest.slice(0,cut).trim());
          rest=rest.slice(cut).trim();
        }
        if(rest)cur=rest;
        return;
      }
      if(cur&&(cur.length+1+piece.length)>limit)pushCur();
      cur=cur?(cur+' '+piece):piece;
    };
    sentences.forEach(s=>{
      s=s.trim();
      if(!s)return;
      if(s.length<=limit){addPiece(s);return;}
      // 长句先按逗号等停顿切，再按词打包。
      const clauses=s.match(/[^,，、:：]+[,，、:：]*/g)||[s];
      clauses.forEach(clause=>{
        clause=clause.trim();
        if(!clause)return;
        if(clause.length<=limit){addPiece(clause);return;}
        let piece='';
        clause.split(/\s+/).forEach(word=>{
          if(piece&&(piece.length+1+word.length)>limit){addPiece(piece);piece=word;}
          else piece=piece?(piece+' '+word):word;
        });
        if(piece)addPiece(piece);
      });
    });
    pushCur();
    return out.filter(Boolean);
  }

  // ---------- 播放 ----------
  function cancelPlayback(){
    playToken++;
    currentCall=null;
    inFlightFetches.clear();
    activeControllers.forEach(controller=>{try{controller.abort();}catch(e){}});
    activeControllers.clear();
    if(activeCancel){const cancel=activeCancel;activeCancel=null;cancel();}
    if(activeAudio){
      try{activeAudio.pause();activeAudio.src='';}catch(e){}
      activeAudio=null;
    }
  }
  function stopAll(){
    cancelPlayback();
    if(closeAuthDialog)closeAuthDialog();
  }
  function playBlob(blob,token,onStarted){
    return new Promise((resolve,reject)=>{
      if(token!==playToken)return reject(voiceError('cancelled','cancelled'));
      let url='';
      try{url=URL.createObjectURL(blob);}catch(e){return reject(voiceError('bad-audio','音频无法播放，请重试。'));}
      const audio=new Audio(url);
      activeAudio=audio;
      audio.preload='auto';
      let settled=false;
      let started=false;
      let startTimer=null;
      let endTimer=null;
      const cleanup=()=>{
        clearTimeout(startTimer);
        clearTimeout(endTimer);
        try{URL.revokeObjectURL(url);}catch(e){}
        if(activeAudio===audio)activeAudio=null;
        if(activeCancel===cancel)activeCancel=null;
      };
      const done=(ok,err)=>{
        if(settled)return;
        settled=true;
        cleanup();
        if(ok)resolve(true);
        else reject(err||voiceError('play-failed','音频播放失败，请重试。'));
      };
      const cancel=()=>{
        try{audio.pause();audio.src='';}catch(e){}
        done(false,voiceError('cancelled','cancelled'));
      };
      activeCancel=cancel;
      startTimer=setTimeout(()=>done(false,voiceError('start-timeout','音频迟迟没有开始播放，请重试。')),10000);
      audio.onplaying=()=>{
        if(token!==playToken){cancel();return;}
        if(started)return;
        started=true;
        clearTimeout(startTimer);
        const seconds=Number(audio.duration);
        const limit=Number.isFinite(seconds)&&seconds>0?seconds*1000+15000:180000;
        endTimer=setTimeout(()=>done(false,voiceError('end-timeout','音频播放超时，请重试。')),limit);
        if(onStarted)onStarted();
      };
      audio.onended=()=>{
        if(started&&token===playToken)done(true);
        else done(false,voiceError('cancelled','cancelled'));
      };
      audio.onerror=()=>done(false,voiceError('play-failed','音频播放失败，请重试。'));
      try{
        const p=audio.play();
        if(p&&typeof p.catch==='function')p.catch(err=>{
          if(!started)done(false,voiceError('play-blocked','浏览器阻止了播放，请再点一次。'));
        });
      }catch(e){
        done(false,voiceError('play-blocked','浏览器阻止了播放，请再点一次。'));
      }
    });
  }

  async function runSegments(chunks,voice,rate,token,onFirstStart){
    let started=false;
    let nextPromise=null;
    for(let i=0;i<chunks.length;i++){
      if(token!==playToken)throw voiceError('cancelled','cancelled');
      const wasPrefetch=!!nextPromise;
      const audioPromise=nextPromise||getAudio(chunks[i],voice,rate,token,true);
      nextPromise=null;
      let blob;
      try{
        blob=await audioPromise;
      }catch(e){
        // 预取阶段不弹密码框；真正轮到这一段时若因鉴权失败，再交互式重试一次。
        if(wasPrefetch&&e&&(e.code==='unauthorized'||e.code==='auth-cancelled')&&token===playToken){
          blob=await getAudio(chunks[i],voice,rate,token,true);
        }else throw e;
      }
      if(token!==playToken)throw voiceError('cancelled','cancelled');
      if(i+1<chunks.length){
        // 预取下一段（请求并行，播放仍严格顺序、不重叠）。
        nextPromise=getAudio(chunks[i+1],voice,rate,token,false);
        nextPromise.catch(()=>{});
      }
      await playBlob(blob,token,()=>{
        if(!started){started=true;if(onFirstStart)onFirstStart();}
      });
    }
    return true;
  }

  // mode: 'start' = 音频真正开始播放后 resolve(true)（speak/tracked）；
  //       'end'   = 全部播完才 resolve(true)（speakLongIndonesian，按钮恢复依赖它）。
  // 失败/被取消一律 resolve(false)，不抛错给调用方。
  function speakInternal(text,options){
    const opts=options||{};
    const clean=String(text||'').replace(/\s+/g,' ').trim();
    if(!clean)return Promise.resolve(false);
    const voice=opts.voice||settings.voice;
    const rate=opts.rate||settings.rate;
    const mode=opts.mode||'start';
    const quiet=!!opts.quiet;
    const key=mode+'|'+voice+'|'+rate+'|'+clean;
    if(currentCall&&currentCall.key===key&&!currentCall.started)return currentCall.promise;
    if(currentCall&&currentCall.key===key&&mode==='end')return currentCall.promise;
    cancelPlayback(); // 新点击停旧音频/旧请求；密码弹窗保留，鉴权后只播最新一条
    const token=playToken;
    const chunks=splitText(clean);
    let resolveOuter;
    const outer=new Promise(resolve=>{resolveOuter=resolve;});
    let outerSettled=false;
    const settleOuter=value=>{
      if(outerSettled)return;
      outerSettled=true;
      resolveOuter(value);
    };
    const call={key,token,promise:outer,started:false,mode};
    currentCall=call;
    if(!quiet){
      status(chunks.length>1
        ?'🔊 开始朗读全文 · '+chunks.length+' 段'
        :'正在准备印尼语语音：'+(clean.length>50?clean.slice(0,50)+'…':clean));
    }
    runSegments(chunks,voice,rate,token,()=>{
      call.started=true;
      if(mode==='start'){
        if(currentCall===call)currentCall=null; // 已开始播放后再次点击 = 重新播放
        settleOuter(true);
      }
    }).then(()=>{
      if(currentCall===call)currentCall=null;
      if(mode==='end')settleOuter(token===playToken);
      if(!quiet&&chunks.length>1&&token===playToken)status('✓ 全文朗读完成');
    }).catch(err=>{
      if(currentCall===call)currentCall=null;
      settleOuter(false);
      if(quiet||isCancelled(err)||token!==playToken)return;
      const message=(err&&err.message)||'发音失败，请重试。';
      status('发音失败：'+message,true,()=>{speakInternal(clean,opts);});
    });
    return outer;
  }

  // ---------- 额度 ----------
  function num(value){
    const n=Number(value);
    return Number.isFinite(n)?n:null;
  }
  function pickNumber(obj,names){
    if(!obj||typeof obj!=='object')return null;
    for(const name of names){
      const value=num(obj[name]);
      if(value!=null)return value;
    }
    return null;
  }
  function normalizeQuotaTier(raw,flatPrefix,data){
    const tier=(raw&&typeof raw==='object')?raw:{};
    const flat=name=>data?num(data[flatPrefix+'_'+name]):null;
    const used=pickNumber(tier,['used','used_chars','chars_used','usage'])??flat('used');
    const officialFree=pickNumber(tier,['official_free','official_free_limit','free_limit','free_chars','free'])??flat('official_free')??flat('free_limit');
    const safetyCap=pickNumber(tier,['safety_cap','safety_limit','cap','limit'])??flat('safety_cap')??flat('safety_limit');
    let ratio=pickNumber(tier,['ratio','percent','percentage','used_ratio'])??flat('ratio');
    if(ratio!=null&&ratio>1)ratio=ratio/100;
    if(ratio==null&&used!=null&&safetyCap)ratio=used/safetyCap;
    return {used,officialFree,safetyCap,ratio};
  }
  function normalizeQuota(data){
    if(!data||typeof data!=='object')return null;
    const chirpRaw=data.chirp||data.chirp3_hd||data.chirp3||null;
    const wavenetRaw=data.wavenet||data.wave_net||data.standard||null;
    let autoSwitch=data.auto_switch;
    if(autoSwitch==null)autoSwitch=data.autoSwitch;
    let autoText='—';
    if(typeof autoSwitch==='boolean')autoText=autoSwitch?'已启用（额度到安全上限后自动切换）':'未启用';
    else if(autoSwitch&&typeof autoSwitch==='object'){
      if(autoSwitch.switched||autoSwitch.active)autoText='已切换到 WaveNet';
      else if(autoSwitch.enabled)autoText='已启用，尚未切换';
      else autoText='未启用';
    }else if(typeof autoSwitch==='string')autoText=autoSwitch;
    return {
      chirp:normalizeQuotaTier(chirpRaw,'chirp',data),
      wavenet:normalizeQuotaTier(wavenetRaw,'wavenet',data),
      autoText,
      checkedAt:data.checked_at||data.checkedAt||data.updated_at||'',
      baselineNote:data.baseline_note||data.baselineNote||data.note||'',
      currentVoice:data.current_voice||data.actual_voice||data.voice_actual||data.current_model||data.model||''
    };
  }
  function formatCount(value){
    return value==null?'—':Math.round(value).toLocaleString('zh-CN');
  }
  function quotaTierHtml(title,tier){
    const used=tier.used;
    const cap=tier.safetyCap;
    const remaining=(used!=null&&cap!=null)?Math.max(0,cap-used):null;
    const pct=tier.ratio==null?null:Math.max(0,Math.min(100,tier.ratio*100));
    return '<div class="iv-quota-row"><b>'+esc(title)+'</b>'+
      '<div class="iv-bar'+(pct!=null&&pct>=85?' warn':'')+'"><i style="width:'+(pct==null?0:pct.toFixed(1))+'%"></i></div>'+
      '<div>已用 '+formatCount(used)+' 字符 · 安全上限内剩余 '+formatCount(remaining)+
      (pct==null?'':'（已用 '+pct.toFixed(1)+'%）')+'</div>'+
      '<div class="iv-muted">本站安全上限 '+formatCount(cap)+' 字符；Google 官方免费额度 '+formatCount(tier.officialFree)+' 字符（两者不同，网站按安全上限控制）</div></div>';
  }
  function formatCheckedAt(value){
    if(!value)return '—';
    const t=parseExpiry(value)||Date.parse(String(value));
    if(!t)return String(value);
    return new Date(t).toLocaleString('zh-CN',{hour12:false});
  }
  function renderQuota(html){
    if(!settingsEl)return;
    const box=settingsEl.querySelector('[data-iv-quota]');
    if(box)box.innerHTML=html;
  }
  function renderQuotaData(){
    if(!lastQuota){
      renderQuota('<div class="iv-muted">还没有额度数据。点「刷新额度」查看本月用量（首次需要输入访问密码）。</div>');
      return;
    }
    const q=lastQuota;
    renderQuota(
      quotaTierHtml('Chirp 3 HD',q.chirp)+
      quotaTierHtml('WaveNet',q.wavenet)+
      '<div class="iv-quota-row">当前实际模型/音色：<b data-iv-current-voice>'+esc(voiceLabel(q.currentVoice||lastActualVoice)||'—')+'</b></div>'+
      '<div class="iv-quota-row">自动切换：'+esc(q.autoText)+'</div>'+
      '<div class="iv-quota-row iv-muted">最近核对：'+esc(formatCheckedAt(q.checkedAt))+'</div>'+
      (q.baselineNote?'<div class="iv-quota-row iv-muted">'+esc(q.baselineNote)+'</div>':'')+
      '<div class="iv-quota-row iv-muted" data-iv-quota-headers></div>'
    );
    updateQuotaHeaderLine();
  }
  function updateCurrentVoiceLine(){
    if(!settingsEl)return;
    const el=settingsEl.querySelector('[data-iv-current-voice]');
    if(el&&(lastActualVoice||(lastQuota&&lastQuota.currentVoice))){
      el.textContent=voiceLabel((lastQuota&&lastQuota.currentVoice)||lastActualVoice);
    }
  }
  function updateQuotaHeaderLine(){
    if(!settingsEl||!lastQuotaHeaders)return;
    const el=settingsEl.querySelector('[data-iv-quota-headers]');
    if(!el)return;
    const parts=Object.keys(lastQuotaHeaders)
      .filter(k=>k!=='x-voice-actual')
      .map(k=>k.replace(/^x-/,'')+': '+lastQuotaHeaders[k]);
    el.textContent=parts.length?('最近一次播放后服务端返回：'+parts.join(' · ')):'';
  }
  async function refreshQuota(interactive){
    if(quotaPromise)return quotaPromise;
    quotaPromise=(async()=>{
      renderQuota('<div class="iv-muted">正在查询本月额度…</div>');
      try{
        const res=await apiRequest('/quota',{method:'GET',interactive:interactive!==false});
        const data=await res.json().catch(()=>null);
        lastQuota=normalizeQuota(data);
        if(!lastQuota)throw voiceError('bad-quota','额度服务返回异常，请稍后重试。');
        puckAvailable=Array.isArray(data.voices)&&data.voices.includes(PUCK);
        syncSettingsUi();
        renderQuotaData();
        return true;
      }catch(err){
        if(err&&err.code==='auth-cancelled'){
          renderQuota('<div class="iv-muted">需要先输入访问密码才能查看额度。点「刷新额度」重新尝试。</div>');
        }else{
          renderQuota('<div style="color:#b42318">额度查询失败：'+esc((err&&err.message)||'请稍后重试。')+'</div>');
        }
        return false;
      }finally{
        quotaPromise=null;
      }
    })();
    return quotaPromise;
  }

  // ---------- 语音设置弹窗 ----------
  function openSettings(){
    if(typeof document==='undefined'||!document.body)return;
    ensureStyle();
    if(settingsEl){
      settingsEl.style.display='flex';
      syncSettingsUi();
      if(loadSession())refreshQuota(false);
      else renderQuotaData();
      return;
    }
    const overlay=document.createElement('div');
    overlay.className='iv-overlay';
    const voiceRows=VOICES.map(v=>
      '<label class="iv-voice"><input type="radio" name="ivVoice" value="'+esc(v.id)+'">'+
      '<span class="iv-voice-main"><b>'+esc(v.id==='auto'?'自动选择（默认）':v.label)+'</b>'+
      '<small>'+esc([v.gender,v.model].filter(Boolean).join(' · '))+(v.id==='auto'?'':' · '+esc(v.id))+'</small>'+(v.id===PUCK?'<small data-iv-puck-status>刷新额度以确认后端支持</small>':'')+'</span>'+
      '<button type="button" class="iv-preview" data-iv-preview="'+esc(v.id)+'">试听</button></label>'
    ).join('');
    const ratePills=RATES.map(r=>
      '<label class="iv-rate"><input type="radio" name="ivRate" value="'+r+'">'+r.toFixed(1)+'×</label>'
    ).join('');
    overlay.innerHTML=
      '<div class="iv-panel" role="dialog" aria-modal="true" aria-label="语音设置">'+
      '<div class="iv-head"><h2>🔊 语音设置</h2><button type="button" class="iv-close" data-iv-close>关闭</button></div>'+
      '<p class="iv-sub">设置保存在这台设备上，切换后立即生效，不用刷新；书籍和词根页也会共用同一设置。</p>'+
      '<div class="iv-section"><h3>音色</h3>'+voiceRows+'</div>'+
      '<div class="iv-section"><h3>语速</h3><div class="iv-rates">'+ratePills+'</div>'+
      '<p class="iv-sub" style="margin:8px 0 0">默认 0.9×，和原来的学习速度接近。</p></div>'+
      '<div class="iv-section"><h3>本月额度 <button type="button" class="iv-refresh" data-iv-refresh-quota>刷新额度</button></h3>'+
      '<div class="iv-quota" data-iv-quota></div></div>'+
      '<div class="iv-section"><button type="button" class="iv-refresh" data-iv-clear-cache>清除本地语音缓存</button>'+
      '<p class="iv-sub" style="margin:6px 0 0">若某段朗读偶尔出现多读或漏读，可清缓存后重新合成；不影响音色设置和登录状态。</p></div>'+
      '<div class="iv-saved" data-iv-saved></div>'+
      '</div>';
    document.body.appendChild(overlay);
    settingsEl=overlay;
    const close=()=>{overlay.style.display='none';};
    overlay.addEventListener('click',ev=>{
      if(ev.target===overlay){close();return;}
      const preview=ev.target.closest&&ev.target.closest('[data-iv-preview]');
      if(preview){
        ev.preventDefault();
        speakInternal(PREVIEW_TEXT,{voice:preview.getAttribute('data-iv-preview')});
        return;
      }
      if(ev.target.closest&&ev.target.closest('[data-iv-close]'))close();
      if(ev.target.closest&&ev.target.closest('[data-iv-refresh-quota]'))refreshQuota(true);
      if(ev.target.closest&&ev.target.closest('[data-iv-clear-cache]')){
        clearAudioCache().then(()=>{
          const saved=overlay.querySelector('[data-iv-saved]');
          if(saved)saved.textContent='✓ 已清除本地语音缓存，下次点击朗读将重新合成。';
        });
      }
    });
    overlay.addEventListener('change',ev=>{
      const input=ev.target;
      if(input.name==='ivVoice')settings.voice=input.value;
      else if(input.name==='ivRate')settings.rate=Number(input.value);
      else return;
      saveSettings();
      const saved=overlay.querySelector('[data-iv-saved]');
      if(saved)saved.textContent='✓ 已保存，立即生效：'+voiceLabel(settings.voice)+' · '+settings.rate.toFixed(1)+'×';
    });
    document.addEventListener('keydown',ev=>{
      if(ev.key==='Escape'&&settingsEl&&settingsEl.style.display!=='none'&&!authPromise)close();
    });
    syncSettingsUi();
    if(loadSession())refreshQuota(false);
    else renderQuotaData();
  }
  function syncSettingsUi(){
    if(!settingsEl)return;
    settingsEl.querySelectorAll('input[name="ivVoice"]').forEach(input=>{
      input.checked=input.value===settings.voice;
      if(input.value===PUCK)input.disabled=!puckAvailable;
    });
    const puckPreview=settingsEl.querySelector('[data-iv-preview="'+PUCK+'"]');
    if(puckPreview)puckPreview.disabled=!puckAvailable;
    const puckStatus=settingsEl.querySelector('[data-iv-puck-status]');
    if(puckStatus){puckStatus.hidden=puckAvailable;puckStatus.textContent=lastQuota?'等待语音后端更新':'刷新额度以确认后端支持';}
    settingsEl.querySelectorAll('input[name="ivRate"]').forEach(input=>{
      input.checked=Number(input.value)===settings.rate;
    });
  }

  // ---------- 全局契约（与旧模块一致，调用方不用改） ----------
  function textFromButton(btn){
    if(!btn)return '';
    const direct=btn.getAttribute('data-tts-text');
    if(direct)return direct;
    const raw=btn.getAttribute('onclick')||'';
    const m=raw.match(/speak\((.+)\)/);
    if(m){
      try{return JSON.parse(m[1]);}
      catch(e){
        const q=m[1].match(/^['"](.*)['"]$/);
        if(q)return q[1];
      }
    }
    const sec=btn.closest('.dailyFixSec');
    if(sec){
      const reading=sec.querySelector('.dailyFixReading');
      if(reading)return (reading.textContent||'').trim();
    }
    const article=btn.closest('.rl-article');
    if(article){
      const reading=article.querySelector('.rl-text');
      if(reading)return (reading.textContent||'').trim();
    }
    const word=btn.closest('.word,.hv-word,.vocabRow,.item');
    if(word){
      const clone=word.cloneNode(true);
      clone.querySelectorAll('button').forEach(x=>x.remove());
      return (clone.textContent||'').trim().split(/\s+/)[0];
    }
    return '';
  }

  window.speak=text=>speakInternal(text,{});
  // 听词计时依赖：音频真正开始播放后才 resolve(true)，失败/取消 resolve(false)，且不弹 toast 暴露单词。
  window.speakIndonesianTracked=text=>speakInternal(text,{quiet:true});
  window.speakLongIndonesian=text=>speakInternal(text,{mode:'end'});
  window.stopIndonesianSpeech=stopAll;
  window.prewarmIndonesianVoice=()=>{openIdb();return true;};
  window.openIndonesianVoiceSettings=openSettings;
  saveSettings();

  if(typeof document!=='undefined'&&document.addEventListener){
    document.addEventListener('click',function(ev){
      const btn=ev.target.closest&&ev.target.closest('.sound,button[onclick*="speak("],button[data-tts-text]');
      if(!btn)return;
      const text=textFromButton(btn);
      if(!text)return;
      ev.preventDefault();
      ev.stopPropagation();
      if(ev.stopImmediatePropagation)ev.stopImmediatePropagation();
      speakInternal(text,{});
    },true);
    const settingsBtn=document.getElementById&&document.getElementById('voiceSettingsBtn');
    if(settingsBtn)settingsBtn.addEventListener('click',openSettings);
  }
})();
