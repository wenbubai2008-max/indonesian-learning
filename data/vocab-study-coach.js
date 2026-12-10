(function(root){
  'use strict';
  // One scheduler over three existing local skill records. Never changes lesson eligibility.
  const KNOWN_KEY='indo_vocab_coach_verify_requests_v1';
  const SESSION_KEY='indo_vocab_coach_daily_session_v1';
  const ROUND_KEY='indo_vocab_skill_rounds_v1';
  const HOUR=3600000,DAY=24*HOUR;
  // 2026-10-15 (user-approved plan): words first taught 1-30 days ago that a skill has never checked get a capped share of
  // every round, so new words are recalled within days instead of waiting weeks. Caps are upper bounds; unused slots go
  // back to the normal order. Listening is unchanged. RECALL_KEY is written by the lesson-end recall (self-report only):
  // it only reorders training, never counts as a pass, never touches mastery or due dates.
  const RECALL_KEY='indo_lesson_recall_v1';
  const LANE={quick:{page:10,cap:4},auto:{page:8,cap:3}},LANE_MAX_AGE=30,PLAN_LANE={auto:1,quick:1};
  const RECALL_RANK={fail:0,slow:1,'':2,fast:3};
  const norm=s=>String(s||'').trim().toLowerCase();
  const time=v=>{const n=typeof v==='number'?v:Date.parse(String(v||''));return Number.isFinite(n)&&n>0?n:0};
  const read=(key,fallback)=>{try{const x=JSON.parse(root.localStorage.getItem(key)||'null');return x&&typeof x==='object'?x:fallback}catch(e){return fallback}};
  const write=(key,x)=>{try{root.localStorage.setItem(key,JSON.stringify(x));return true}catch(e){return false}};
  function day(now){const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)),m=Object.fromEntries(p.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return m.year+'-'+m.month+'-'+m.day}
  function taught(){const m=new Map();(root.DAILY_VOCAB_DB||[]).forEach(x=>{const k=norm(x&&x.word);if(k&&x.cn&&!m.has(k))m.set(k,{word:x.word,cn:x.cn,last_seen:x.last_seen||x.first_seen||'',first:String(x.first_seen||'').slice(0,10)})});return m}
  // Age in Jakarta days since the word was FIRST formally taught (first_seen), not since it last appeared in a lesson.
  function ageDays(first,now){if(!/^\d{4}-\d{2}-\d{2}$/.test(first||''))return null;const a=Date.parse(first+'T00:00:00Z'),b=Date.parse(day(now)+'T00:00:00Z');return Number.isFinite(a)&&Number.isFinite(b)?Math.round((b-a)/DAY):null}
  function recallMap(){const x=read(RECALL_KEY,{});return x&&x.words&&typeof x.words==='object'?x.words:{}}
  function snapshot(){
    const mastered={},weak={};let excluded=null;
    try{
      const pool=root.WeaknessPool;
      if(pool&&typeof pool.all==='function'){
        // One snapshot per candidate batch: never parse the large persisted pool for each word.
        excluded=new Set();
        pool.all().forEach(x=>{
          if(!x||!x.word)return;
          const k=norm(x.word);
          if(Array.isArray(x.reasons)&&x.reasons.includes('training_excluded')){excluded.add(k);return;}
          if(x.status==='mastered')mastered[k]=x;
          else if(x.status==='active')weak[k]=x;
        });
      }else if(pool){
        if(pool.listMastered)pool.listMastered().forEach(x=>{mastered[norm(x.word)]=x});
        const prev=pool.focusMap?pool.focusMap():pool.activeMap?pool.activeMap():{};
        Object.assign(weak,prev||{});
      }
    }catch(e){}
    return {items:taught(),mastered,weak,excluded,quick:read('indo_quick_practice_state',{}),listen:read('indo_listen_stats_v1',{}),auto:read('indo_automation_training_state_v1',{}),requests:read(KNOWN_KEY,{}),recall:recallMap()};
  }
  function status(mode,word,now=Date.now(),src){
    const s=src||snapshot(),k=norm(word),item=s.items.get(k);if(!item||!['quick','listen','auto'].includes(mode)||s.mastered[k]||(s.excluded?s.excluded.has(k):root.WeaknessPool?.isExcluded?.(word)))return null;
    const old=s[mode][k]||s[mode][item.word]||{},mastered=s.mastered[k]||null,weak=s.weak[k]||null;
    let last=0,due=0,level=0,stable=false,kind='new',lastResult='',score=0;
    if(mode==='quick'){
      last=time(old.last);level=Number(old.review_level||0);lastResult=old.last_result||'';
      if(last){due=time(old.review_due)||last+(lastResult==='wrong'?15*60000:Number(old.streak)>=3?48*HOUR:Number(old.streak)===2?20*HOUR:6*HOUR);kind='review'}
      else if(mastered){due=time(mastered.last_mastered)+30*DAY||0;kind='legacy_stable'}
      const priorMastered=!!mastered&&time(mastered.last_mastered)>0&&time(old.last_wrong)<=time(mastered.last_mastered);
      if(priorMastered&&level<3){stable=true;kind='legacy_stable';due=Math.max(due,time(mastered.last_mastered)+30*DAY)}
      else stable=level>=3;
      if(level>=3)kind='stable';
      score=(lastResult==='wrong'?95:0)+(weak&&weak.reasons&&weak.reasons.includes('quick_wrong')?65:0)+(!last&&!mastered?25:0);
    }else if(mode==='listen'){
      last=time(old.last_at);level=Number(old.review_level||0);lastResult=old.last_result||'';
      if(last){due=time(old.review_due)||last+(lastResult==='wrong'?3*HOUR:Number(old.last_replays)>0||Number(old.last_ms)>3000?5*HOUR:8*HOUR);kind='review'}
      stable=level>=3;if(stable)kind='stable';
      score=(lastResult==='wrong'?100:0)+(Number(old.wrong_streak)>=2?90:0)+(Number(old.slow_streak)>=2?55:0)+(!last?25:0);
    }else{
      last=time(old.last_at);level=Number(old.stage||1);lastResult=old.last_result||'';
      due=time(old.next_due)||last+(lastResult==='fail'?6*HOUR:20*HOUR);
      stable=old.status==='stable'||!!mastered&&!last;
      if(mastered&&!last)due=Infinity;
      kind=stable?'stable':last?'review':'new';
      const req=s.requests[k];if(req){due=Number(req.due_at)||time(req.requested_at)+DAY;kind='verification'}
      score=(lastResult==='fail'?110:0)+(old.status==='active'?55:0)+(weak&&weak.reasons&&weak.reasons.includes('automation_fail')?90:0)+(req?130:0)+(!last&&!mastered?22:0);
    }
    // Lesson-end recall (self-report, quick/auto only) counts while it is newer than this skill's own last practice:
    // 想不起来 first, 有点慢 next, 马上想到 lowest. Without recall data (before PR 2 / other device) nothing changes.
    const rc=LANE[mode]&&s.recall&&s.recall[k],recall=rc&&['fail','slow','fast'].includes(rc.result)&&time(rc.at)>last?rc.result:'';
    if(recall==='fail')score+=40;else if(recall==='slow')score+=15;else if(recall==='fast')score-=15;
    const age=ageDays(item.first,now),lane=!!LANE[mode]&&kind==='new'&&!mastered&&age!=null&&age>=1&&age<=LANE_MAX_AGE;
    const lastToday=last>0&&day(last)===day(now);
    const overdue=due&&due!==Infinity?Math.max(0,Math.floor((now-due)/DAY)):0;
    score+=Math.min(110,overdue*3)+(stable?0:18);
    const ready=now>=due&&(mode==='auto'||!lastToday); // Stage failures may be retried after their own 1/3/6h delay.
    return {word:item.word,cn:item.cn,taught_at:item.last_seen||'',mode,stage:mode==='auto'?(s.requests[k]?1:Math.max(1,Math.min(4,level))):1,score,due_at:due,last_at:last,ready,stable,kind,last_result:lastResult,level,weak:!!weak,last_today:lastToday,age,lane,recall};
  }
  function candidates(mode,now=Date.now()){
    const s=snapshot(),rows=[];s.items.forEach((_,k)=>{const x=status(mode,k,now,s);if(x&&x.ready)rows.push(x)});
    rows.sort((a,b)=>{
      const category=x=>x.kind==='stable'||x.kind==='legacy_stable'?2:x.kind==='new'?1:0;
      if(category(a)!==category(b))return category(a)-category(b);
      // Ties (typically words never practiced in this mode) go to the word that has gone longest without a lesson
      // appearance, weak words first, instead of alphabetical order (which always served "a…" words first).
      return b.score-a.score||(a.due_at||0)-(b.due_at||0)||Number(b.weak)-Number(a.weak)||String(a.taught_at).localeCompare(String(b.taught_at))||a.word.localeCompare(b.word);
    });
    // Due/weak words first, then unverified words and long-term checks. No random starvation.
    return arrange(mode,rows,now);
  }
  // Recent-new-word lane: three age groups — taught 1-2 days ago, 3-7 days ago, 8-30 days ago (backlog is never dropped
  // after day 7). Quotas cap 4 → 2/1/1, cap 3 → 1/1/1, cap 1 → first non-empty group; unused quota refills in the same
  // group order. Inside a group: 想不起来 > 有点慢 > no record > 马上想到, then older first.
  function laneSort(a,b){return (RECALL_RANK[a.recall||'']-RECALL_RANK[b.recall||''])||(b.age-a.age)||a.word.localeCompare(b.word)}
  function lanePicks(rows,cap,skip){
    const lane=rows.filter(x=>x.lane&&!(skip&&skip.has(norm(x.word))));
    const groups=[lane.filter(x=>x.age<=2),lane.filter(x=>x.age>=3&&x.age<=7),lane.filter(x=>x.age>=8)].map(g=>g.sort(laneSort));
    const quota=cap>=4?[cap-2,1,1]:cap===3?[1,1,1]:[cap,0,0],take=groups.map((g,i)=>Math.min(g.length,quota[i]));
    let left=cap-take.reduce((a,b)=>a+b,0);
    for(let i=0;i<3&&left>0;i++){const more=Math.min(left,groups[i].length-take[i]);take[i]+=more;left-=more}
    return groups.flatMap((g,i)=>g.slice(0,take[i]));
  }
  // 2026-12-07 (user-approved, REGRESSION-GUARD §64): about half of the words under review had not been in a lesson for 30+ days.
  // Quick practice keeps up to 4 places on its first page for ready, not-yet-stable words that have gone longest without a
  // lesson appearance (taught_at = daily-vocab last_seen). Only the order changes; readiness, spacing and scoring stay the same.
  const STALE={quick:{cap:4,days:30}};
  function staleDays(x,now){const t=time(x&&x.taught_at);return t?Math.floor((now-t)/DAY):-1}
  function stalePicks(mode,rows,skip,now=Date.now(),room=4){const cfg=STALE[mode];if(!cfg||room<=0)return [];
    return rows.filter(x=>!skip.has(x)&&!x.lane&&!x.stable&&x.kind!=='stable'&&x.kind!=='legacy_stable'&&staleDays(x,now)>=cfg.days)
      .sort((a,b)=>staleDays(b,now)-staleDays(a,now)||String(a.word).localeCompare(String(b.word))).slice(0,Math.min(cfg.cap,room))}
  function arrange(mode,rows,now=Date.now()){
    const cfg=LANE[mode];if(!cfg)return rows;
    const picks=new Set(rows.some(x=>x.lane)?lanePicks(rows,cfg.cap):[]);
    stalePicks(mode,rows,picks,now,cfg.page-picks.size-4).forEach(x=>picks.add(x)); // keep 4+ places for the highest-scoring (wrong / weak) words
    if(!picks.size)return rows;
    const rest=rows.filter(x=>!x.lane&&!picks.has(x)),top=new Set([...rest.slice(0,Math.max(0,cfg.page-picks.size)),...picks]);
    // First page = the best non-lane rows plus at most `cap` lane picks, in the original order; everything else follows unchanged.
    return [...rows.filter(x=>top.has(x)),...rows.filter(x=>!top.has(x))];
  }
  // Words first taught in the last 7 days (today excluded) and how many each skill has already checked at least once.
  function newWordCoverage(now=Date.now()){
    const s=snapshot(),out={days:7,total:0,auto:0,quick:0};
    s.items.forEach((item,k)=>{const age=ageDays(item.first,now);if(age==null||age<1||age>7)return;out.total++;
      const a=s.auto[k]||s.auto[item.word]||{},q=s.quick[k]||s.quick[item.word]||{};if(time(a.last_at))out.auto++;if(time(q.last))out.quick++;});
    return out;
  }
  function statistics(mode,now=Date.now()){
    const s=snapshot(),result={taught:s.items.size,due:0,future:0,stable:0,unverified:0,today:0};
    s.items.forEach((_,k)=>{const x=status(mode,k,now,s);if(!x)return;if(x.stable)result.stable++;if(x.kind==='new')result.unverified++;if(x.last_today)result.today++;if(x.ready)result.due++;else result.future++});return result;
  }
  function round(mode,now=Date.now(),advance=false,max=10){
    if(!Array.isArray(root.DAILY_VOCAB_DB))throw new Error('正式教学词库尚未就绪');
    if(!['quick','listen','auto'].includes(mode))return [];
    const all=read(ROUND_KEY,{}),d=day(now),old=all[mode],valid=old&&old.version===1&&old.day===d&&Array.isArray(old.items);
    const pending=valid?old.items.filter(k=>!old.done||!old.done[k]).filter(k=>{const x=status(mode,k,now);return x&&x.ready}):[];
    if(valid&&pending.length)return pending.map(k=>status(mode,k,now)).filter(Boolean);
    if(valid&&!advance)return [];
    const next=candidates(mode,now).slice(0,Math.max(0,max));
    all[mode]={version:1,day:d,items:next.map(x=>norm(x.word)),done:{}};write(ROUND_KEY,all);return next;
  }
  function markAnswer(mode,word,ok,now=Date.now(),quality){
    const k=norm(word);if(!taught().has(k))return null;
    if(mode==='quick'||mode==='listen'){
      const key=mode==='quick'?'indo_quick_practice_state':'indo_listen_stats_v1',all=read(key,{}),storedKey=Object.keys(all).find(x=>norm(x)===k)||k,p=all[storedKey]||{},d=day(now);
      // Keep original totals intact; old undated streaks are not invented as cross-day successes.
      if(p.review_last_counted_day!==d){
        if(mode==='quick'&&ok||mode==='listen'&&ok&&quality==='fast_first'){
          let level=Math.max(0,Number(p.review_level||0));
          if(level===0)p.review_first_day=d;
          level=Math.min(5,level+1);
          p.review_level=level;p.review_due=now+([0,2,7,30,90,180][level]||180)*DAY;
        }else{
          if(!ok){p.review_level=0;p.review_first_day=''}
          p.review_due=now+(ok?2:1)*DAY;
        }
        p.review_last_counted_day=d;
        all[storedKey]=p;write(key,all);
      }
    }
    const all=read(ROUND_KEY,{}),r=all[mode];if(r&&r.day===day(now)&&r.items&&r.items.includes(k)){r.done=r.done||{};r.done[k]=true;write(ROUND_KEY,all)}
    const session=read(SESSION_KEY,{});if(session&&session.version===2&&session.day===day(now)&&session.items){
      const id=mode+'|'+k;if(session.items.some(x=>x.mode===mode&&norm(x.word)===k)){session.done=session.done||{};session.done[id]=true;write(SESSION_KEY,session)}
    }
    try{root.dispatchEvent(new CustomEvent('vocab-coach-updated',{detail:{word:k,mode}}))}catch(e){}
    return status(mode,k,now);
  }
  function dailySession(now=Date.now()){
    if(!Array.isArray(root.DAILY_VOCAB_DB))throw new Error('正式教学词库尚未就绪');
    const old=read(SESSION_KEY,{}),d=day(now);
    if(old.version===2&&old.day===d&&Array.isArray(old.items))return old;
    const all=[],laneUsed=new Set();for(const mode of ['auto','listen','quick']){
      const quota=mode==='auto'?3:mode==='listen'?3:2,rows=candidates(mode,now);
      // At most PLAN_LANE[mode] recent new words per skill (<= 2 of the 8); a word already picked for another skill is skipped.
      // Today's words are age 0 and never in the lane, so a plan frozen before today's lesson publishes misses nothing and
      // is never reset; yesterday's words are already age 1 at midnight.
      const lanes=PLAN_LANE[mode]?lanePicks(rows,PLAN_LANE[mode],laneUsed):[];
      lanes.forEach(x=>laneUsed.add(norm(x.word)));
      const pick=[...lanes,...rows.filter(x=>!x.lane)].slice(0,quota);
      if(pick.length<quota)rows.filter(x=>x.lane&&!pick.includes(x)).slice(0,quota-pick.length).forEach(x=>pick.push(x));
      pick.forEach(x=>all.push({word:x.word,mode,stage:x.stage}));
    }
    const s={version:2,day:d,items:all,done:{}};write(SESSION_KEY,s);return s;
  }
  function readyPlan(s,now){
    const src=snapshot();return s.items.filter(x=>!s.done[x.mode+'|'+norm(x.word)]).map(x=>{
      const v=status(x.mode,x.word,now,src);return v&&v.ready?Object.assign({},v,{note:x.mode==='quick'?'该复习':x.mode==='listen'?'该复习':'该复习或隔天验证'}):null;
    }).filter(Boolean);
  }
  function plan(now=Date.now()){return readyPlan(dailySession(now),now)}
  // Compute the visible plan and its progress from the same snapshot, once per render.
  function planSummary(now=Date.now()){const s=dailySession(now),rows=readyPlan(s,now),done=Object.keys(s.done||{}).length;return {rows,progress:{total:s.items.length,done,remaining:rows.length,waiting:s.items.length-done-rows.length}}}
  function progress(now=Date.now()){return planSummary(now).progress}
  function detail(word,now=Date.now()){
    const s=snapshot(),rows=['auto','listen','quick'].map(m=>status(m,word,now,s)).filter(Boolean);if(!rows.length)return null;
    rows.sort((a,b)=>Number(b.ready)-Number(a.ready)||b.score-a.score);
    const x=rows[0],ev=root.VocabProfileEvidence?root.VocabProfileEvidence.records().filter(y=>norm(y.word)===norm(word)):[];
    const ability=root.VocabProfileEvidence?root.VocabProfileEvidence.summarize().words.find(y=>norm(y.word)===norm(word)):null;
    const req=s.requests[norm(word)];return Object.assign({},x,{events:ev,ability,requested:!!req,skills:Object.fromEntries(rows.map(y=>[y.mode,y])),note:x.mode==='auto'?'检查看中文说与语境应用':x.mode==='listen'?'检查首次听音识别':'检查选择识别'});
  }
  function requestVerification(word,now=Date.now()){
    const k=norm(word);if(!taught().has(k))return false;const x=read(KNOWN_KEY,{});x[k]={requested_at:new Date(now).toISOString(),due_at:now+DAY};if(!write(KNOWN_KEY,x))return false;
    try{root.dispatchEvent(new CustomEvent('vocab-coach-updated',{detail:{word:k}}))}catch(e){}return true;
  }
  function clearRequest(word,at){const k=norm(word),all=read(KNOWN_KEY,{});if(!all[k]||time(at)<Number(all[k].due_at))return;delete all[k];write(KNOWN_KEY,all)}
  const assigned=(mode,now=Date.now())=>plan(now).filter(x=>x.mode===mode);
  const eligible=(word,now=Date.now(),mode='auto')=>{const x=status(mode,word,now);return !!x&&x.ready};
  const eligibleSet=(now=Date.now(),mode='auto')=>new Set(candidates(mode,now).map(x=>norm(x.word)));
  root.VocabStudyCoach={day,status,candidates,statistics,round,markAnswer,plan,assigned,assignedSet:(mode,now=Date.now())=>new Set(assigned(mode,now).map(x=>norm(x.word))),dailyProgress:progress,planSummary,detail,eligible,eligibleSet,supplement:(mode,now=Date.now(),max=10)=>candidates(mode,now).slice(0,max),quickSupplement:(now=Date.now(),max=10)=>candidates('quick',now).slice(0,max),pendingSet:()=>new Set(Object.keys(read(KNOWN_KEY,{}))),requestVerification,clearRequest,newWordCoverage,words:()=>[...taught().values()]};
  root.addEventListener('automation-training-updated',e=>{const d=e&&e.detail||{};if(d.word&&d.state)clearRequest(d.word,d.state.last_at)});
  // Freeze only the small recommendation list, never freeze any mode's full eligible vocabulary.
  if(root.document){
    const freeze=()=>{if(Array.isArray(root.DAILY_VOCAB_DB))dailySession()};
    if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',freeze,{once:true});else freeze();
    root.addEventListener('learning-data-ready',freeze,{once:true});
  }
})(window);
