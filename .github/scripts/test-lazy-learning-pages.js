const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.resolve(__dirname,'../..'),read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const html=read('index.html'),code=read('data/lazy-learning-pages.js');
const tpl=html.match(/<template id="learningPageScripts">([\s\S]*?)<\/template>/);assert(tpl);
const urls=[...tpl[1].matchAll(/<script src="([^"]+)"><\/script>/g)].map(x=>x[1]);
assert.deepStrictEqual(urls.map(u=>u.split('?')[0]),['data/reading-sync.js','data/extensive-reading-history-ui.js','data/listening-word-training.js']);
const eager=html.replace(/<template\b[^>]*>[\s\S]*?<\/template>/g,'');assert(urls.every(u=>!eager.includes('<script src="'+u+'"')));
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
function harness(){
  const requests=[],pending=new Map(),cache=new Map(),calls=[],home={id:'home'};let active=home,waitData=null;
  const make=()=>({style:{},children:[],setAttribute(){},appendChild(x){this.children.push(x)},remove(){this.removed=true}});
  const doc={body:make(),createElement:make,querySelector:()=>active,getElementById:id=>id==='learningPageScripts'?{content:{querySelectorAll:()=>urls.map(u=>({getAttribute:()=>u}))}}:null};
  const root={document:doc,LearningData:{run(fn){return waitData?waitData.then(fn):fn()}},SiteResources:{script(url,validate){if(cache.has(url))return cache.get(url);requests.push(url);const p=new Promise((res,rej)=>pending.set(url,{res,rej,validate})).catch(e=>{cache.delete(url);throw e});cache.set(url,p);return p}}};
  vm.runInNewContext(code,{window:root,Map,Promise,Array});
  function finish(i,success=true){
    const u=urls[i],req=pending.get(u);assert(req);pending.delete(u);
    if(!success){req.rej(Error('failed'));return;}
    for(const m of [['goReading','loadReading'],['openExtensiveV2'],['openListeningWords','openListeningWordTarget']][i])root[m]=(...args)=>calls.push([m,...args]);
    assert(req.validate());req.res();
  }
  return {root,doc,requests,calls,finish,setActive:id=>{active={id}},blockData:()=>{let release;waitData=new Promise(r=>release=r);return ()=>{waitData=null;release()}}};
}
(async()=>{
  const h=harness(),w=h.root;assert.equal(h.requests.length,0);
  const first=w.openListeningWordTarget('tingkat'),last=w.openListeningWordTarget('rumah');await tick();
  assert.deepStrictEqual(h.requests,[urls[2]]);h.finish(2);await Promise.all([first,last]);assert.deepStrictEqual(h.calls,[['openListeningWordTarget','rumah']]);
  w.openListeningWords();assert.deepStrictEqual(h.calls[1],['openListeningWords']);assert.equal(h.requests.length,1);
  const a=harness(),p=a.root.openExtensiveV2();await tick();a.setActive('difficulty');a.finish(1);await p;assert.equal(a.calls.length,0,'late response does not open a departed page');
  const b=harness(),fail=b.root.goReading();await tick();b.finish(0,false);await fail;
  const retry=b.doc.body.children.at(-1).children.at(-1);assert.equal(retry.textContent,'重试');const again=retry.onclick();await tick();b.finish(0);await again;assert.deepStrictEqual(b.calls,[['goReading']]);
  b.root.loadReading('pm');assert.deepStrictEqual(b.calls.at(-1),['loadReading','pm']);
  const c=harness(),release=c.blockData(),before=c.root.openListeningWords();await tick();assert.equal(c.requests.length,0,'page waits for shared learning data');release();await tick();c.finish(2);await before;assert.deepStrictEqual(c.calls,[['openListeningWords']]);
  console.log('Lazy learning page tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
