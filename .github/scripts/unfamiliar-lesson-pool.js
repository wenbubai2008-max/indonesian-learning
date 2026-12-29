'use strict';
const { unifiedStatusForRecord } = require('./unified-status');
// Explicit user-marked unfamiliar vocabulary that is not already in an active master
// bank can be first-taught in regular lessons. This is a small, bounded supplement,
// not an expansion of the original vocabulary source or the curated BIPA import.
const key=s=>String(s||'').trim().toLowerCase();
const reasons=x=>Array.isArray(x&&x.reasons)?x.reasons:[];
function collectUnfamiliar({weakWords,dailySet,primarySet,secondarySet,includeInactive=false}){
 const out=[],seen=new Set();
 for(const x of Array.isArray(weakWords)?weakWords:[]){
  const word=String(x&&x.word||'').trim(),k=key(word);
  if(!k||seen.has(k)||(!includeInactive&&unifiedStatusForRecord(x)!=='active'))continue;
  if(![...reasons(x),...(includeInactive&&Array.isArray(x.reason_history)?x.reason_history:[])].some(r=>r==='manual_unknown'||r==='seed_unfamiliar'))continue;
  if(dailySet.has(k)||primarySet.has(k)||secondarySet.has(k))continue;
  // Avoid automatically teaching incomplete/garbled local marks as new vocabulary.
  const cn=String(x.cn||'').trim();
  if(!cn||['暂无释义','暂未查到释义','查询中文释义…'].includes(cn))continue;
  if(word.length>80||/[<>\r\n\t]/.test(word))continue;
  seen.add(k);out.push({word,cn,root:String(x.root||'').trim(),root_cn:String(x.root_cn||'').trim()});
 }
 return out;
}
module.exports={collectUnfamiliar};
