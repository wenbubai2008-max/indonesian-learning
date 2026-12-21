'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..','..',f),'utf8');
(async()=>{
  // 2026-12-21: pronunciation goes through the Cloud Run voice service only.
  // Mock /tts (no real backend, no characters consumed) with a preset session,
  // and verify tracked semantics: resolve(true) only after playback really starts.
  const voiceSource=read('data/pronunciation-fix.js').replace(/const VOICE_API_BASE='[^']+'/,"const VOICE_API_BASE='https://voice.example.test'");
  const audios=[],requests=[];
  class AudioMock{constructor(){this.duration=1;audios.push(this)} play(){return Promise.resolve()} pause(){this.paused=true}}
  const store=new Map([['indo_voice_session_v1',JSON.stringify({token:'test-token',expires_at:Date.now()+86400000})]]);
  const window={localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}};
  let failNext=false;
  const ctx={window,Audio:AudioMock,AbortController,setTimeout,clearTimeout,
    URL:{createObjectURL:()=>'blob:mock',revokeObjectURL(){}},
    document:{addEventListener(){},getElementById:()=>null,body:null},
    fetch:async(url,opts)=>{
      requests.push({url,body:JSON.parse(opts.body),auth:opts.headers.authorization});
      if(failNext){failNext=false;return{ok:false,status:429,headers:{get:()=>null,forEach(){}},clone(){return this},json:async()=>({error:{code:'rate_limited',message:'too many'}}),blob:async()=>({size:0})};}
      return{ok:true,status:200,headers:{get:k=>k==='content-type'?'audio/mpeg':null,forEach(){}},clone(){return this},json:async()=>({}),blob:async()=>({size:123,type:'audio/mpeg'})};
    }};
  vm.runInNewContext(voiceSource,ctx);
  const tick=()=>new Promise(r=>setImmediate(r));
  const a=window.speakIndonesianTracked('lama');
  const dup=window.speakIndonesianTracked('lama');
  assert.equal(a,dup,'duplicate in-flight click is deduped, not parallel');
  await tick();await tick();
  assert.equal(requests.length,1,'one /tts request for the deduped click');
  assert.equal(requests[0].url,'https://voice.example.test/tts');
  assert.deepEqual(requests[0].body,{text:'lama',voice:'auto',rate:0.9});
  assert.equal(requests[0].auth,'Bearer test-token');
  assert.equal(audios.length,1);
  let done=false;a.then(()=>{done=true});await tick();
  assert.equal(done,false,'not resolved before playback starts');
  const b=window.speakIndonesianTracked('baru');await tick();await tick();
  assert.equal(await a,false,'superseded request resolves false');
  assert.equal(audios.length,2,'new click stops the old audio instead of overlapping');
  audios[1].onplaying();assert.equal(await b,true,'real playback starts the clock');
  audios[1].onended();await tick();
  failNext=true;
  const c=window.speakIndonesianTracked('uji');
  assert.equal(await c,false,'backend failure resolves false (no silent fallback)');
  assert.equal(requests.length,3,'429 is not auto-retried');
  const d=window.speakIndonesianTracked('baru');await tick();await tick();
  assert.equal(requests.length,3,'cache hit does not refetch');
  window.stopIndonesianSpeech();
  assert.equal(await d,false,'stop resolves false');

  // Test the actual listening renderer's playback and scoring guards.
  const source=read('data/listening-word-training.js');
  const start=source.indexOf('  async function speakWord(manual)'),end=source.indexOf('  function renderQuestion()',start);
  assert.ok(start>=0&&end>start);
  const options=[{disabled:true},{disabled:true}],hint={textContent:''},state={current:{word:'uji'},startedAt:0,replays:0,answered:false};
  const body={querySelector:()=>hint,querySelectorAll:()=>options},page={classList:{contains:()=>true}};
  let resolve;const root={speakIndonesianTracked:()=>new Promise(r=>resolve=r)};
  let now=12345;const scope={window:root,state,$:k=>k==='listeningWords'?page:body,Date:{now:()=>now},audioSequence:0};
  vm.runInNewContext(source.slice(start,end)+';this.play=speakWord;',scope);
  let p=scope.play(false);assert.equal(state.startedAt,0);assert.ok(options.every(x=>x.disabled));resolve(false);await p;
  assert.equal(state.startedAt,0);assert.ok(options.every(x=>x.disabled),'failure leaves scoring disabled');
  p=scope.play(true);resolve(true);await p;
  assert.equal(state.startedAt,12345);assert.equal(state.replays,0,'first successful retry is not a replay');assert.ok(options.every(x=>!x.disabled));
  now+=1000;p=scope.play(true);now+=8000;resolve(true);await p;assert.equal(state.replays,1);assert.equal(now-state.startedAt,1000,'replay network delay does not inflate reaction time');
  now+=500;p=scope.play(true);now+=5000;resolve(false);await p;assert.equal(now-state.startedAt,1500,'failed replay delay is excluded too');assert.equal(state.replays,1);
  const reading=read('data/extensive-reading-history-ui.js');const a0=reading.indexOf('  function stopReadingSpeech()'),b0=reading.indexOf('  function doSpeak(',a0);let stops=0;
  const rc={window:{stopIndonesianSpeech(){stops++}},activeUtterance:{}};vm.runInNewContext(reading.slice(a0,b0)+';stopReadingSpeech();',rc);assert.equal(stops,1);assert.equal(rc.activeUtterance,null);assert.ok(reading.includes('extensiveHistoryMove=function(delta){stopReadingSpeech();')&&reading.includes('extensiveHistorySelect=function(i){stopReadingSpeech();'));
  assert.ok(read('data/home-modules-layout.js').includes("from==='extensive'||from==='listeningWords'"),'leaving audio page stops pending playback');
  assert.ok(source.includes('if(state.answered||!state.startedAt)return;'),'unplayed question cannot record an answer');
  console.log('Listening playback tests passed');
})().catch(e=>{console.error(e);process.exit(1)});
