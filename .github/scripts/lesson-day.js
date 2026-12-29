'use strict';
// One day identity contract for generation, validation and publication.
function lessonDay(index,date){
 const rows=(index.dates||[]).filter(r=>r&&r.date<=date).sort((a,b)=>a.date.localeCompare(b.date));
 const last=rows.at(-1);
 if(!last||!Number.isInteger(last.day)||last.day<=0)return null;
 return last.day+(last.date===date?0:1);
}
module.exports={lessonDay};
