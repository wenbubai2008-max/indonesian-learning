'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
const start=html.indexOf('const BASE='),end=html.indexOf('</script>',start),code=html.slice(start,end);
assert(start>=0&&end>start&&end<html.indexOf('<template id="vocabBankScripts">'));
const tick=()=>new Promise(r=>setImmediate(r));
function harness(done=false){
 const els=new Map(),events=new Map(),requests=[],pending=[],opens=[],timers=[];
 const el=id=>{if(!els.has(id))els.set(id,{textContent:'',className:'',hidden:true,classList:{contains:()=>true}});return els.get(id)};
 const doc={getElementById:el,addEventListener:(name,fn)=>events.set(name,fn)};
 const root={};let today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 class XHR{open(method,url){this.url=url;requests.push(url)}setRequestHeader(){}send(){pending.push(this)}}
 const ctx=vm.createContext({window:root,document:doc,localStorage:{getItem:k=>done&&k==='done_'+today+'_am'?'1':null},XMLHttpRequest:XHR,Intl,Date,setTimeout:fn=>timers.push(fn),console});
 vm.runInContext(code,ctx);root.openDaily=s=>opens.push(s);
 function respond(req,status,body){req.status=status;req.responseText=JSON.stringify(body);req.onload()}
 function ready(){events.get('DOMContentLoaded')();while(timers.length)timers.shift()()}
 return {el,root,ctx,today,requests,pending,opens,respond,ready};
}
(async()=>{
 const a=harness(true);
 assert.equal(a.requests.length,1);assert.match(a.requests[0],/daily\/index\.json/);
 assert.equal(a.el('amStatus').textContent,'已完成');assert.equal(a.el('pmStatus').textContent,'正在检查');
 a.root.openHomeLesson('am');assert.match(a.requests[1],/-am\.json/);assert.equal(a.el('amEntry').textContent,'正在读取课程…');
 a.root.openHomeLesson('pm');assert.match(a.requests[2],/-pm\.json/);assert.equal(a.el('amEntry').textContent,'打开早间学习 →');
 assert.deepEqual(a.opens,[]);a.ready();assert.deepEqual(a.opens,['pm'],'only the last early click is replayed');
 a.respond(a.pending[0],500,{});await tick();assert.equal(a.el('amStatus').textContent,'已完成');assert.equal(a.el('pmStatus').textContent,'暂时无法确认');assert.equal(a.el('pmStatusRetry').hidden,false);
 const retry=a.ctx.loadArchive();assert.equal(a.el('pmStatus').textContent,'正在检查');assert.equal(a.el('pmStatusRetry').hidden,true);
 a.respond(a.pending.at(-1),200,{dates:[{date:a.today,am:true,pm:false}]});assert.equal(await retry,true);assert.equal(a.el('pmStatus').textContent,'待生成');
 a.ctx.confirmPublished(a.today,'pm');assert.equal(a.el('pmStatus').textContent,'已生成','verified lesson body wins over stale missing index');
 a.root.openHomeLesson('am');assert.deepEqual(a.opens,['pm','am']);
 const b=harness();const q=b.ctx.loadArchive();assert.equal(b.requests.length,1,'concurrent index queries share one request');b.respond(b.pending[0],200,{dates:[{date:b.today,am:true,pm:true}]});await q;assert.equal(b.el('amStatus').textContent,'已生成');assert.equal(b.el('pmStatus').textContent,'已生成');
 console.log('Homepage early index, click replay, completion, failure/retry and stale index tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
