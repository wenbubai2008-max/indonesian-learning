(function(){
  const base=window.__dailyRender;if(typeof base!=='function')return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const norm=s=>String(s||'').toLowerCase().trim().replace(/[.,!?;:，。！？；：]/g,'').replace(/\s+/g,' ');
  const correctSelector='[data-correct="1"]';

  if(!document.getElementById('dailyLightPatchStyle')){
    const st=document.createElement('style');
    st.id='dailyLightPatchStyle';
    st.textContent='.dailyAmTaught{display:block;margin:0 0 6px;color:#3157d5;font-weight:800}.dailyLightToken{width:auto!important;min-width:72px!important}.dailyLightOrderOut{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.dailyLightExtra .dailyFixAnswer{margin-top:8px}.dailyLightSelf{margin-top:12px;padding:10px 12px;background:#f8faff;border-radius:10px}.dailyLightPromptId{margin:6px 0 8px;padding:8px 11px;background:#f4f7ff;border-left:3px solid #7a9ae0;border-radius:9px;color:#1e3a8a;font-weight:650}.dailyLightFrame{margin:9px 0 4px;padding:9px 12px;background:#f6f8fc;border:1px dashed #c9d4e6;border-radius:10px;color:#1e3a8a;font-weight:600;line-height:1.7}.dailyLightFrame span{display:block;font-size:12.5px;font-weight:500;color:#667085;margin-bottom:2px}.dailyLightHintBox{display:none;margin-top:8px}.dailyFixItem.dailyHintOpen .dailyLightHintBox{display:block}.dailyLightHints{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}.dailyLightHints span{background:#fff7e6;border:1px solid #f0d49b;color:#8a5600;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:650}.dailyLightBtns{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}.dailyLightBtns .dailyFixToggle{margin-top:0}.dailyLightSelf ul{margin:7px 0 0;padding-left:20px}.dailyLightSelf li{margin:4px 0}.dailyLightStuck{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:5px 0 2px;font-size:12px;color:#667085}.dailyLightStuck button{border:1px solid #dce3ef;background:#fff;border-radius:999px;padding:3px 10px;font-size:12px;color:#3b465b;cursor:pointer}.dailyLightStuck button.done{background:#fff4e5;border-color:#f5c27a;color:#7a4b00}.dailyWeekWords{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}.dailyWeekWords span{padding:3px 10px;border-radius:999px;background:#eef3ff;color:#3157d5;font-weight:700;font-size:14px}.dailyChallengeSteps{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 10px;font-weight:700}.dailyChallengeSteps span{padding:3px 10px;border-radius:999px;background:#fff4e5;color:#b45309}.dailyChallengeSteps em{font-style:normal;color:#9ca3af}';
    document.head.appendChild(st);
  }

  function sec(title,body,extraClass=''){return `<div class="dailyFixSec ${extraClass}"><h3><span class="dailyFixNo">✓</span>${esc(title)}</h3>${body}</div>`}
  function choiceAnswerIndex(it){
    if(Number.isInteger(it.answer_index)&&it.answer_index>=0&&it.answer_index<(it.options||[]).length)return it.answer_index;
    if(it.answer!=null){const a=norm(it.answer),idx=(it.options||[]).findIndex(o=>norm(o)===a);if(idx>=0)return idx;}
    return -1;
  }
  function choice(it,i){const ai=choiceAnswerIndex(it);return `<div class="dailyFixItem" data-quiz-target="${esc(it.target||'')}"><b>${i+1}. ${esc(it.prompt||'')}</b><div class="dailyFixChoiceWrap">${(it.options||[]).map((o,j)=>`<button class="dailyFixChoice" data-correct="${j===ai?1:0}" onclick='dailyLightChoice(this,${j===ai},${JSON.stringify(it.explain||'')})'>${String.fromCharCode(65+j)}. ${esc(o)}</button>`).join('')}</div><div class="dailyFixFeedback"></div></div>`}

  const fillHintFallback={
    'aku ___ waktu sebentar buat cek arahnya':'需要',
    'jangan sampai ___ emosi waktu bicara':'被情绪带着走'
  };
  function fillHint(it){
    const explicit=String(it.hint_cn||'').trim();
    if(explicit)return explicit;
    const p=String(it.prompt||'').trim();
    const pm=p.match(/[（(]([^（）()]+)[）)]\s*$/);if(pm&&pm[1])return pm[1].trim();
    const ex=String(it.explain||'').trim();
    const m=ex.match(/=\s*([^。；;]+)[。；;]?$/);if(m&&m[1])return m[1].trim();
    return fillHintFallback[norm(p)]||'';
  }
  function fillPrompt(it){
    const p=String(it.prompt||'').trim(),hint=fillHint(it);
    if(/^填空\s*[：:]/.test(p))return p;
    return `填空： ${p}${hint?`（${hint}）`:''}`;
  }
  function fill(it,i){
    return `<div class="dailyFixItem" data-quiz-target="${esc(it.target||'')}"><b>${i+1}. ${esc(fillPrompt(it))}</b><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input class="dailyLightFill" autocomplete="off" style="flex:1;min-width:180px;border:1px solid #dce3ef;border-radius:10px;padding:9px 11px" placeholder="只补一个词或短词块"><button class="dailyFixToggle" style="margin-top:0" onclick='dailyLightFillCheck(this,${JSON.stringify(it.answer||'')},${JSON.stringify(it.answer_cn||'')})'>检查</button></div><div class="dailyFixFeedback"></div></div>`;
  }

  function shuffleTokens(tokens){
    const src=(tokens||[]).slice(),out=src.slice();
    for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
    if(out.length>1&&out.every((x,i)=>x===src[i]))[out[0],out[1]]=[out[1],out[0]];
    return out;
  }
  function orderTokens(it){
    if(Array.isArray(it.tokens)&&it.tokens.length)return it.tokens.map(x=>String(x).trim()).filter(Boolean);
    const p=String(it.prompt||'').trim();
    let tail=p;
    if(p.includes('：'))tail=p.split('：').slice(1).join('：');
    else if(p.includes(':'))tail=p.split(':').slice(1).join(':');
    if(tail.includes('/'))return tail.split('/').map(x=>x.trim()).filter(Boolean);
    return [];
  }
  const orderCnFallback={'sebaiknya kita cek arah lagi dulu':'我们最好先再确认一下方向。'};
  function orderCn(it){const explicit=String(it.answer_cn||'').trim();if(explicit)return explicit;return orderCnFallback[norm(it.answer||'')]||'';}
  function tokenButtons(tokens){return shuffleTokens(tokens).map(t=>`<button type="button" class="dailyFixChoice dailyLightToken" data-token="${esc(t)}" onclick="dailyLightPick(this)">${esc(t)}</button>`).join('')}
  function orderPrompt(it){
    const p=String(it.prompt||'').trim();
    if(/按照中文|根据中文/.test(p)&&!p.includes('/'))return p;
    const cn=orderCn(it);
    return cn?`按照中文排成自然的印尼语句子：${cn}`:'按照中文排成自然的印尼语句子';
  }
  function order(it,i){
    const tokens=orderTokens(it),cn=orderCn(it);
    return `<div class="dailyFixItem dailyLightOrder" data-order="[]"><b>${i+1}. ${esc(orderPrompt(it))}</b><div class="dailyLightTokenWrap" data-tokens='${esc(JSON.stringify(tokens))}' style="display:flex;gap:7px;flex-wrap:wrap;margin-top:10px">${tokenButtons(tokens)}</div><div class="dailyLightOrderOut" style="min-height:42px;margin-top:10px;padding:9px 11px;background:#f8faff;border-radius:9px"></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="dailyFixToggle" onclick='dailyLightOrderCheck(this,${JSON.stringify(it.answer||'')},${JSON.stringify(cn)})'>检查顺序</button><button type="button" class="dailyFixToggle" onclick="dailyLightOrderReset(this)">重排</button></div><div class="dailyFixFeedback"></div></div>`;
  }

  function selfCheckHtml(items){
    if(!Array.isArray(items)||!items.length)return '';
    // 2026-10-14: under each check, the core words it names get a "卡住了" button that records a dated error
    // (data/lesson-answer-signal.js). The self_check text and the lesson JSON contract are unchanged.
    const lesson=arguments[1]||{},api=window.LessonAnswerSignal;
    const stuck=x=>{const ws=api&&typeof api.mentioned==='function'?api.mentioned(lesson,x):[];return ws.length?`<div class="dailyLightStuck"><span>卡住了就点：</span>${ws.map(v=>`<button type="button" data-word="${esc(v.word)}" data-cn="${esc(v.cn||'')}" data-date="${esc(lesson.date||'')}" onclick="lessonSelfStuck(this)">${esc(v.word)}</button>`).join('')}</div>`:''};
    return `<div class="dailyLightSelf"><b>自检</b><ul>${items.map(x=>`<li>${esc(x)}${stuck(x)}</li>`).join('')}</ul></div>`;
  }
  // 2026-11-22 (user decision): the review-phase Sunday PM test is the weekly quiz — label it and list the week's words.
  function isWeeklyTest(t,x){return !!(x&&x.phase&&x.phase.day_role==='weekly_test'&&t&&Array.isArray(t.week_words)&&t.week_words.length)}
  function renderTest(t,x){
    const wk=isWeeklyTest(t,x);
    let h=wk?`<div class="dailyFixMeta" style="margin-bottom:8px">本周小测：考这一周（周一到今天）课里学过的词，不追求全对，做完对照解析。</div><div class="dailyWeekWords">${t.week_words.map(w=>`<span>${esc(w)}</span>`).join('')}</div>`
      :'<div class="dailyFixMeta" style="margin-bottom:10px">轻量检测今天刚学的内容，不追求全对，也不用写长句。</div>';
    const questions=(Array.isArray(t.items)&&t.items.length)?t.items:(Array.isArray(t.questions)?t.questions:[]);questions.forEach((it,i)=>{if(it.type==='choice')h+=choice(it,i);else if(it.type==='fill')h+=fill(it,i);else if(it.type==='order')h+=order(it,i)});
    h+=selfCheckHtml(t.self_check,x);
    return sec(wk?'📝 本周小测':(t.title||'当日小测 · 5–8分钟'),h,'dailyLightTest');
  }

  function taskHtml(it,i,withSpeech=false){
    const task=it.task||it.prompt||'';
    const ans=it.reference_answer||it.answer||'';
    const cn=it.reference_cn||it.answer_cn||'';
    const promptId=String(it.prompt_id||'').trim();
    const promptBlock=promptId?`<div class="dailyLightPromptId">对方：${esc(promptId)} <button type="button" class="rcSay" data-rc-say="${esc(promptId)}" aria-label="朗读对方的话">🔊</button></div>`:'';
    const hints=Array.isArray(it.hints)?it.hints.map(x=>String(x||'').trim()).filter(Boolean):[];
    const hasHint=!!(hints.length||it.frame);
    const hintInner=(hints.length?`<div class="dailyLightHints">${hints.map(w=>`<span>${esc(w)}</span>`).join('')}</div>`:'')
      +(it.frame?`<div class="dailyLightFrame"><span>句子骨架 · 把 …… 换成你的话，说出来或写下来</span>${esc(it.frame)}</div>`:'');
    const hintBox=hasHint?`<div class="dailyLightHintBox">${hintInner}</div>`:'';
    const btns=(hasHint||ans)?`<div class="dailyLightBtns">${hasHint?`<button type="button" class="dailyFixToggle" onclick="const p=this.closest('.dailyFixItem');const on=p.classList.toggle('dailyHintOpen');this.textContent=on?'收起提示':'提示'">提示</button>`:''}${ans?`<button type="button" class="dailyFixToggle" onclick="const p=this.closest('.dailyFixItem');const on=p.classList.toggle('dailyFixOpen');this.textContent=on?'收起答案':'参考答案'">参考答案</button>`:''}</div>`:'';
    return `<div class="dailyFixItem">${promptBlock}<b>${i+1}. ${esc(task)}</b>${btns}${hintBox}${ans?`<div class="dailyFixAnswer"><div class="dailyFixId">${esc(ans)}${withSpeech&&String(ans).trim()?` <button type="button" class="rcSay" data-rc-say="${esc(ans)}" aria-label="朗读参考答案">🔊</button>`:''}</div>${cn?`<div class="dailyFixCnLine">${esc(cn)}</div>`:''}</div>`:''}</div>`;
  }
  function rewriteHtml(x){
    const rw=Array.isArray(x.rewrite)?x.rewrite.filter(r=>!(r&&r.kind==='challenge')):[];
    if(!rw.length)return '';
    return sec('主动改写 · 应用练习',rw.map((it,i)=>taskHtml(it,i,true)).join(''),'dailyLightExtra dailyRewritePatch');
  }
  // 2026-11-22 (user decision): the Sunday open-speaking challenge gets its own section with the week's three steps.
  function challengeHtml(x,fnNames){
    const ch=Array.isArray(x.rewrite)?x.rewrite.filter(r=>r&&r.kind==='challenge'):[];if(!ch.length)return '';
    return sec('🎤 开口挑战',ch.map((it,i)=>{
      // 2026-12-01 (REVIEW-PHASE.md 3.2): from the lighter 18:00 lessons the challenge retells this week's serial story.
      if(it.mode==='retell'){const ws=Array.isArray(it.words)?it.words.filter(Boolean):[];
        return `<div class="dailyChallengeSteps">复述本周连载：不看参考，按顺序说说这一周发生了什么${ws.length?'，尽量用上：'+ws.map(w=>`<span>${esc(w)}</span>`).join(''):''}</div>`+taskHtml(it,i).replace('<b>1. ','<b>');}
      const steps=(Array.isArray(it.functions)?it.functions:[]).map(id=>fnNames[id]||'').filter(Boolean);
      const head=steps.length?`<div class="dailyChallengeSteps">按顺序说：${steps.map((n,j)=>`<span>${j+1}. ${esc(n)}</span>`).join('<em>→</em>')}</div>`:'';
      return head+taskHtml(it,i).replace('<b>1. ','<b>');
    }).join(''),'dailyLightExtra dailyChallengePatch');
  }
  function finalReviewHtml(x){
    if(!x.review||Array.isArray(x.review))return '';
    const steps=Array.isArray(x.review.steps)?x.review.steps:(Array.isArray(x.review.items)?x.review.items:[]);if(!steps.length)return '';
    // 2026-11-16 (REVIEW-PHASE.md 3.1): a slim review-phase retell carries a reference retell, folded like other answers.
    const ref=x.review.retell_reference?`<div class="dailyFixItem"><button class="dailyFixToggle" onclick="this.parentElement.classList.toggle('dailyFixOpen')">参考复述</button><div class="dailyFixAnswer"><div class="dailyFixId">${esc(x.review.retell_reference)}</div>${x.review.retell_reference_cn?`<div class="dailyFixCnLine">${esc(x.review.retell_reference_cn)}</div>`:''}</div></div>`:'';
    return sec(x.review.title||'最后 5 分钟复盘',steps.map(s=>{const t=typeof s==='string'?s:(s.text||'');return typeof window.reviewReadableHtml==='function'?window.reviewReadableHtml(t,x.vocab):`<div class="dailyFixItem">${esc(t)}</div>`}).join('')+ref,'dailyLightExtra dailyReviewPatch');
  }

  async function markSameDayAm(x,date,s,isCurrent){
    if(s!=='pm'||!Array.isArray(x.vocab)||!x.vocab.some(v=>v.source_group==='application'))return;
    let am;try{am=await fetchJSON(`data/daily/${date}-am.json`)}catch(e){return}
    if(!isCurrent())return;
    const amNew=new Set((am.vocab||[]).map(v=>norm(typeof v==='string'?v:v.word)));
    const amReview=new Set((am.review_vocab||[]).map(v=>norm(typeof v==='string'?v:v.word)));
    const cards=[...document.querySelectorAll('#dailyBody .dailyFixVocab')];
    x.vocab.forEach((v,i)=>{
      if(v.source_group!=='application')return;
      const card=cards[i];if(!card||card.querySelector('.dailyAmTaught'))return;
      const w=norm(v.word);
      const label=amNew.has(w)?'今天 08:00 新学 · 晚课复现'
        :amReview.has(w)?'今天 08:00 复习过 · 老词'
        :'此前已学 · 晚课复现';
      const tag=document.createElement('span');tag.className='dailyAmTaught';tag.textContent=label;
      const meta=card.querySelector('.dailyFixMeta');
      if(meta)meta.insertBefore(tag,meta.firstChild);else{const cn=card.querySelector('.dailyFixCn');if(cn)cn.insertAdjacentElement('afterend',tag);else card.prepend(tag)}
    });
  }

  window.dailyLightChoice=function(btn,ok,explain){const box=btn.closest('.dailyFixItem');if(!box||box.dataset.done)return;box.dataset.done='1';box.querySelectorAll('.dailyFixChoice').forEach(b=>{b.disabled=true});box.querySelectorAll(correctSelector).forEach(b=>b.classList.add('correct'));if(!ok)btn.classList.add('wrong');const fb=box.querySelector('.dailyFixFeedback');if(fb){fb.textContent=(ok?'答对了。':'答错了。')+(explain||'');fb.classList.add('show')}};
  window.dailyLightFillCheck=function(btn,answer,cn){const box=btn.closest('.dailyFixItem'),inp=box.querySelector('.dailyLightFill'),fb=box.querySelector('.dailyFixFeedback');if(!inp||!fb)return;const ok=norm(inp.value)===norm(answer);inp.disabled=true;btn.disabled=true;fb.innerHTML=ok?'答对了。':`参考答案：<b>${esc(answer)}</b>${cn?`<div class="dailyFixCnLine">${esc(cn)}</div>`:''}`;fb.classList.add('show')};
  window.dailyLightPick=function(btn){const box=btn.closest('.dailyLightOrder'),out=box.querySelector('.dailyLightOrderOut'),arr=JSON.parse(box.dataset.order||'[]');arr.push(btn.dataset.token||'');box.dataset.order=JSON.stringify(arr);btn.disabled=true;out.textContent=arr.join(' ')};
  window.dailyLightOrderReset=function(btn){const box=btn.closest('.dailyLightOrder');box.dataset.order='[]';box.querySelector('.dailyLightOrderOut').textContent='';const wrap=box.querySelector('.dailyLightTokenWrap');if(wrap){let tokens=[];try{tokens=JSON.parse(wrap.dataset.tokens||'[]')}catch(e){}wrap.innerHTML=tokenButtons(tokens)}const fb=box.querySelector('.dailyFixFeedback');if(fb){fb.classList.remove('show');fb.textContent=''}};
  window.dailyLightOrderCheck=function(btn,answer,cn){const box=btn.closest('.dailyLightOrder'),arr=JSON.parse(box.dataset.order||'[]'),fb=box.querySelector('.dailyFixFeedback'),ok=norm(arr.join(' '))===norm(answer);fb.innerHTML=ok?'顺序正确。':`参考答案：<b>${esc(answer)}</b>${cn?`<div class="dailyFixCnLine">${esc(cn)}</div>`:''}`;fb.classList.add('show')};
  window.dailyLightSelf=function(btn,key,val){try{localStorage.setItem('daily_light_self_'+key,val)}catch(e){}btn.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('correct'));btn.classList.add('correct')};

  window.__dailyRender=async function(s,d){
    const result=await base(s,d);
    if(!result||!result.isCurrent())return;
    const {date,lesson:x,isCurrent}=result;
    try{
      await markSameDayAm(x,date,s,isCurrent);
      if(!isCurrent())return;
      const body=document.getElementById('dailyBody');if(!body)return;
      const done=body.lastElementChild;
      if(Array.isArray(x.rewrite)&&x.rewrite.some(r=>!(r&&r.kind==='challenge'))&&!x.natural_expressions&&!body.querySelector('.dailyRewritePatch')){
        const wrap=document.createElement('div');wrap.innerHTML=rewriteHtml(x);const node=wrap.firstElementChild;if(node){if(done)body.insertBefore(node,done);else body.appendChild(node)}
      }
      if(Array.isArray(x.rewrite)&&x.rewrite.some(r=>r&&r.kind==='challenge')&&!body.querySelector('.dailyChallengePatch')){
        let fnNames={};try{const th=await fetchJSON('data/themes.json');(th.themes||[]).forEach(t=>(t.functions||[]).forEach(f=>{if(f&&f.id)fnNames[f.id]=f.cn||''}))}catch(e){}
        if(!isCurrent())return;
        const wrap=document.createElement('div');wrap.innerHTML=challengeHtml(x,fnNames);const node=wrap.firstElementChild;if(node){if(done)body.insertBefore(node,done);else body.appendChild(node)}
      }
      if(x.daily_test&&!body.querySelector('.dailyLightTest')){
        const wrap=document.createElement('div');wrap.innerHTML=renderTest(x.daily_test,x);const node=wrap.firstElementChild;if(node){if(done)body.insertBefore(node,done);else body.appendChild(node)}
      }
      if(x.review&&!Array.isArray(x.review)&&!body.querySelector('.dailyReviewPatch')){
        const wrap=document.createElement('div');wrap.innerHTML=finalReviewHtml(x);const node=wrap.firstElementChild;if(node){if(done)body.insertBefore(node,done);else body.appendChild(node)}
      }
    }catch(e){}
    return isCurrent()?result:undefined;
  };
})();
