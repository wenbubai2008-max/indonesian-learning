(function(root){
  'use strict';
  const doc=root.document;
  const entries=[
    {name:'reading-sync.js',methods:['goReading','loadReading']},
    {name:'extensive-reading-history-ui.js',methods:['openExtensiveV2']},
    {name:'listening-word-training.js',methods:['openListeningWords','openListeningWordTarget']}
  ];
  const stubs=new Map();
  let sequence=0,notice=null;
  const active=()=>doc.querySelector('.page.active');
  function clear(){if(notice){notice.remove();notice=null}}
  function show(message,retry){
    clear();const box=doc.createElement('div');box.id='lazyLearningPageNotice';box.setAttribute('role','status');
    box.style.cssText='position:fixed;left:12px;right:12px;bottom:16px;max-width:420px;margin:auto;z-index:1000;padding:12px 15px;border:1px solid #dbe5ff;background:#fff;border-radius:12px;box-shadow:0 6px 24px #17203326;color:#172033;font-size:14px';
    const label=doc.createElement('span');label.textContent=message;box.appendChild(label);
    if(retry){const b=doc.createElement('button');b.type='button';b.className='primary';b.style.marginLeft='8px';b.textContent='重试';b.onclick=retry;box.appendChild(b)}
    doc.body.appendChild(box);notice=box;
  }
  function source(entry){
    const t=doc.getElementById('learningPageScripts'),urls=t?.content?Array.from(t.content.querySelectorAll('script[src]'),el=>el.getAttribute('src')):[];
    const url=urls.find(u=>u&&u.split('?')[0]==='data/'+entry.name);
    if(!url)throw Error('学习页面加载清单缺失：'+entry.name);
    return url;
  }
  function installed(entry){return entry.methods.every(m=>typeof root[m]==='function'&&root[m]!==stubs.get(m))}
  function open(entry,method,args){
    const seq=++sequence,here=active();
    const valid=()=>seq===sequence&&active()===here;
    const load=async()=>{
      if(!valid())return;
      show('正在准备学习页面…');
      try{
        await root.SiteResources.script(source(entry),()=>installed(entry));
        if(!valid()){if(seq===sequence)clear();return}
        clear();return root[method](...args);
      }catch(e){
        if(!valid()){if(seq===sequence)clear();return}
        show('学习页面加载失败，请重试。',()=>open(entry,method,args));
      }
    };
    return root.LearningData?root.LearningData.run(load):load();
  }
  for(const entry of entries)for(const method of entry.methods){
    const stub=(...args)=>open(entry,method,args);stubs.set(method,stub);root[method]=stub;
  }
})(window);
