'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..','..',f),'utf8');
(async()=>{
  // No Indonesian local voice: online fallback can resolve only when playing fires.
  const audios=[],timers=new Map();let id=0;
  class AudioMock{constructor(){audios.push(this)} play(){return Promise.resolve()} pause(){this.paused=true}}
  const window={};
  const ctx={window,Audio:AudioMock,document:{addEventListener(){}},setTimeout:f=>{timers.set(++id,f);return id},clearTimeout:k=>timers.delete(k)};
  vm.runInNewContext(read('data/pronunciation-fix.js'),ctx);
  const tick=()=>new Promise(r=>setImmediate(r));
  const a=window.speakIndonesianTracked('lama');await tick();
  assert.equal(audios.length,1);let done=false;a.then(()=>{done=true});await tick();assert.equal(done,false,'not resolved before playback');
  const oldError=audios[0].onerror;
  const b=window.speakIndonesianTracked('baru');await tick();
  assert.equal(audios.length,2);oldError();assert.equal(await a,false,'obsolete request is cancelled');
  assert.equal(audios.length,2,'cancelled request cannot start another audio');
  audios[1].onplaying();assert.equal(await b,true,'real playback starts');
  const c=window.speakIndonesianTracked('uji');await tick();
  const e=audios[2].onerror;e();e();assert.equal(audios.length,4,'duplicate errors from previous attempt cannot skip a source');
  audios[3].onerror();audios[4].onerror();assert.equal(await c,false,'all playback sources failed');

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
