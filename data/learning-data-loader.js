(function(root){
  'use strict';
  const doc=root.document;
  let task=null,ready=false,published=false,ticket=0,notice=null;
  const valid=x=>Array.isArray(x)&&x.length>0;
  function sources(){
    const t=doc.getElementById('learningDataScripts'),list=t?.content?Array.from(t.content.querySelectorAll('script[src]'),el=>el.getAttribute('src')):[];
    if(list.length!==2||list[0].split('?')[0]!=='data/vocab-data.js'||list[1].split('?')[0]!=='data/daily-vocab-data.js')throw new Error('词库加载清单异常');
    return list;
  }
  function ensure(){
    if(ready)return Promise.resolve();
    if(task)return task;
    task=Promise.resolve().then(async()=>{
      const urls=sources();
      await Promise.all([root.SiteResources.script(urls[0],()=>valid(root.EMBEDDED_DB)),root.SiteResources.script(urls[1],()=>valid(root.DAILY_VOCAB_DB))]);
      if(!valid(root.EMBEDDED_DB)||!valid(root.DAILY_VOCAB_DB))throw new Error('词库未完整加载');
      if(!published){published=true;root.dispatchEvent(new CustomEvent('learning-data-ready'))}
      if(typeof root.ensureVocabRuntime!=='function')throw new Error('词汇模块尚未就绪');
      await root.ensureVocabRuntime();ready=true;
    }).catch(e=>{task=null;throw e});
    return task;
  }
  const active=()=>doc.querySelector('.page.active');
  function clearNotice(){if(notice){notice.remove();notice=null}}
  function showNotice(message,retry){
    clearNotice();const box=doc.createElement('div');box.id='learningDataNotice';
    box.setAttribute('role','status');
    box.style.cssText='position:fixed;left:12px;right:12px;bottom:16px;max-width:420px;margin:auto;z-index:1000;padding:12px 15px;border:1px solid #dbe5ff;background:#fff;border-radius:12px;box-shadow:0 6px 24px #17203326;color:#172033;font-size:14px';
    const text=doc.createElement('span');text.textContent=message;box.appendChild(text);
    if(retry){const button=doc.createElement('button');button.type='button';button.className='primary';button.style.marginLeft='8px';button.textContent='重试';button.onclick=retry;box.appendChild(button)}
    doc.body.appendChild(box);notice=box;
  }
  function run(action){
    if(ready)return action();
    const here=active(),id=++ticket;
    showNotice('正在读取学习词库…');
    return ensure().then(()=>{
      if(id!==ticket)return;
      clearNotice();
      if(active()===here)return action();
    },()=>{
      if(id!==ticket)return;
      if(active()!==here){clearNotice();return}
      showNotice('词库读取失败，未生成新的练习记录。',()=>run(action));
    });
  }
  root.LearningData=Object.freeze({ensure,run,isReady:()=>ready});
})(window);
