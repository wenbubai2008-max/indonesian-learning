'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'..','..','books','index.html'),'utf8');
const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i,a);return source.slice(i,j)};
(async()=>{
  // Test extracted production functions with synthetic data, never the actual private book.
  const storeMap=new Map(),calls=[],nodes={};let fail=false,resolve,reject;
  const scope={editKey:'edits',lastReadKey:'position',bookmarkKey:'bookmark',passKey:'key',lastRead:null,manualBookmark:null,whole:null,opening:false,unlockSequence:0,pendingJump:null,
    read:k=>storeMap.get(k),store:(k,v)=>{if(fail)return false;storeMap.set(k,v);return true},
    localStorage:{setItem:(k,v)=>storeMap.set(k,v),removeItem:k=>{if(fail)throw Error('storage unavailable');storeMap.delete(k)}},
    renderBookmarkBar:()=>{},renderBookmarkButtons:()=>{},positionAt:(chapter,index)=>({chapter,index,ref:'01-001'}),
    $:k=>nodes[k]||(nodes[k]={}),msg:(t,bad)=>calls.push({t,bad}),unlockMsg:(t,bad)=>calls.push({t,bad}),
    applyEdits(){},shelf(){},route(){},decryptPrivate:()=>new Promise((r,j)=>{resolve=r;reject=j})};
  vm.createContext(scope);
  vm.runInContext(cut('function validPosition(pos)','function positionLabel(pos)')+cut('function positionEquals(a,b)','function readPosition(key)')+cut('function saveReadingPosition(pos)','function renderBookmarkButtons()')+cut('function saveEdits(p,value)','function applyEdits()')+cut('async function unlock(password,remember)','function exportBook()')+';this.save=saveEdits;this.position=saveReadingPosition;this.mark=markManualBookmark;this.open=unlock;',scope);
  const p={ref:'01-001',zh:'original'};
  fail=true;assert.equal(scope.save(p,'new'),false);assert.equal(p.zh,'original');assert.equal(storeMap.has('edits'),false);
  scope.position({chapter:1,index:0,ref:'01-001'});assert.equal(scope.lastRead,null);
  scope.mark(1,0);assert.equal(scope.manualBookmark,null);
  fail=false;assert.equal(scope.save(p,'new'),true);assert.equal(p.zh,'new');assert.equal(storeMap.get('edits')['01-001'],'new');
  scope.mark(1,0);assert.equal(scope.manualBookmark.index,0);assert.equal(scope.lastRead.index,0);
  fail=true;scope.mark(1,0);assert.equal(scope.manualBookmark.index,0,'failed bookmark deletion retains marker');fail=false;
  storeMap.set('key','test-key');let a=scope.open('test-key',true);reject(Error('offline'));await a;
  assert.equal(storeMap.get('key'),'test-key','transient failure retains saved key');
  a=scope.open('test-key',true);scope.unlockSequence++;scope.opening=false;storeMap.delete('key');resolve({chapters:[]});await a;
  assert.equal(scope.whole,null,'cancelled unlock cannot restore book');assert.equal(storeMap.has('key'),false,'cancelled unlock cannot restore key');
  assert.ok(source.includes("++unlockSequence;opening=false;$('unlockButton').disabled=false"),'lock invalidates pending unlock');
  console.log('Book storage tests passed');
})().catch(e=>{console.error(e);process.exit(1)});
