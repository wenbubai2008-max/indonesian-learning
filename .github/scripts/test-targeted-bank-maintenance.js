'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
function harness(quick={},records=[],banks={}){
 const store=new Map([['indo_quick_practice_state',JSON.stringify(quick)],['indo_unknown_words',JSON.stringify({keripik:{cn:'筹码'}})]]),handlers={},sync=[],repairs=[],events=[];
 let reads=0;
 const window={WeaknessPool:{syncSignals:(map,mem,ps)=>sync.push({map,mem,ps}),all:()=>records,enrich:(word,fields)=>repairs.push({word,fields})},addEventListener(){},dispatchEvent:e=>events.push(e.type)};
 for(const key of ['DAILY_VOCAB_DB','EMBEDDED_DB','UNFAMILIAR_VOCAB_DB','MASTER_VOCAB_OBJECTS'])Object.defineProperty(window,key,{get(){reads++;return banks[key]||[]}});
 const document={readyState:'loading',getElementById:()=>null,createElement:()=>({}),head:{appendChild(){}},addEventListener:(ev,fn)=>{(handlers[ev]||=[]).push(fn)}};
 const ctx=vm.createContext({window,document,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},setTimeout(){},clearTimeout(){},CustomEvent:function(type){this.type=type},console});
 for(const file of ['data/training-maintenance.js','data/reading-lookup-maintenance.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx,{filename:file});
 return {window,sync,repairs,events,store,reads:()=>reads,bootWeak:()=>handlers.DOMContentLoaded[0]()};
}
const empty=harness({stable:{wrong:3,streak:3},clean:{wrong:0,streak:0}},[{word:'stable',reasons:['quick_wrong']}]);
empty.bootWeak();assert.equal(empty.window.ReadingLookupRepair(),0);
assert.equal(empty.reads(),0,'no eligible record must not access any full bank');
assert.equal(empty.sync.length,1);assert.deepEqual(Object.keys(empty.sync[0].map),[]);
assert.deepEqual(JSON.parse(JSON.stringify(empty.sync[0].ps)),{stable:{wrong:3,streak:3},clean:{wrong:0,streak:0}});
const banks={DAILY_VOCAB_DB:[{word:'keripik',cn:'薯片',root:'keripik',example:'makan keripik',last_seen:'2026-12-10'},{word:'lain',cn:'其他'}],EMBEDDED_DB:[{word:'keripik',cn:'脆片',root:'',example:''}],UNFAMILIAR_VOCAB_DB:[{word:'keripik',cn:'',example_cn:'吃脆片'}],MASTER_VOCAB_OBJECTS:[{word:'keripik',cn:'炸脆片',last_seen:'2026-12-11'},{word:'lain',cn:'别的'}]};
const actual=harness({KERIPIK:{wrong:2,streak:1},lain:{wrong:1,streak:3}},[{word:'keripik',cn:'筹码',reasons:[],reason_history:['manual_unknown']},{word:'lain',cn:'其他',reasons:['quick_wrong']}],banks);
actual.bootWeak();assert.deepEqual(Object.keys(actual.sync[0].map),['keripik']);
const item=actual.sync[0].map.keripik;assert.equal(item.cn,'炸脆片');assert.equal(item.root,'keripik');assert.equal(item.example,'makan keripik');assert.equal(item.example_cn,'吃脆片');
assert.equal(actual.window.ReadingLookupRepair(),1);assert.equal(actual.repairs[0].word,'keripik');assert.equal(actual.repairs[0].fields.cn,'炸脆片');
assert.equal(JSON.parse(actual.store.get('indo_unknown_words')).keripik.cn,'炸脆片');assert(actual.events.includes('unknown-vocab-changed'));
console.log('Targeted maintenance: no-bank clean start, same metadata precedence, same repair filters');
