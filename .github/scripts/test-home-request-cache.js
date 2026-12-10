'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
const code=html.slice(html.indexOf('const lessonTextCache='),html.indexOf('function loadDB()'));
let now=100000,calls=[],fail=false;
class XHR{open(method,url){this.url=url;calls.push(this)}setRequestHeader(k,v){this[k]=v}send(){Promise.resolve().then(()=>{this.status=fail?500:200;this.responseText='{"v":1}';this.onload()})}}
const ctx=vm.createContext({XMLHttpRequest:XHR,BASE:'/indonesian-learning/',TODAY:'2026-12-10',Date:{now:()=>now}});
vm.runInContext(code,ctx);
(async()=>{
 const current='data/daily/2026-12-10-am.json',past='data/daily/2026-12-09-pm.json',index='data/daily/index.json';
 const [a,b]=await Promise.all([ctx.fetchJSON(current),ctx.fetchJSON(current)]);
 assert.equal(calls.length,1);assert.match(calls[0].url,/\?v=/);a.v=2;assert.equal(b.v,1);
 now+=60000;await ctx.fetchJSON(current);assert.equal(calls.length,1);
 now+=60001;await ctx.fetchJSON(current);assert.equal(calls.length,2);
 await ctx.fetchJSON(index);await ctx.fetchJSON(index);assert.equal(calls.length,4);
 await ctx.fetchJSON(past);assert.equal(calls[4].url,'/indonesian-learning/'+past);assert.equal(calls[4]['Cache-Control'],'no-cache');
 now+=120001;fail=true;await assert.rejects(ctx.fetchJSON(past));fail=false;await ctx.fetchJSON(past);assert.equal(calls.length,7);
 for(let i=1;i<=20;i++)await ctx.fetchJSON('data/daily/2026-11-'+String(i).padStart(2,'0')+'-am.json');
 assert.equal(vm.runInContext('lessonTextCache.size',ctx),16);
 console.log('Homepage request cache tests passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
