(function(root){
  'use strict';
  const doc=root.document,requests=new Map();
  // Concurrent callers share requests. Failed requests are removed so the next attempt can retry.
  function script(src,ready){
    if(requests.has(src))return requests.get(src);
    const el=doc.createElement('script');el.src=src;el.async=false;
    const p=new Promise((resolve,reject)=>{
      const fail=()=>{el.remove();reject(new Error('模块加载失败：'+src));};
      el.onload=()=>{try{if(ready&&!ready())throw new Error('missing module');resolve(el)}catch(e){fail()}};
      el.onerror=fail;
      doc.head.appendChild(el);
    }).catch(e=>{requests.delete(src);throw e});
    requests.set(src,p);return p;
  }
  root.SiteResources=Object.freeze({script});
  // The first four read-only builders do not compute at script evaluation.
  // Evidence collection, scheduling and synchronization remain eager.
  const modules=[
    ['weekly-memory-report.js',()=>!!root.WeeklyMemoryReport],
    ['ability-observation.js',()=>!!root.AbilityObservation],
    ['word-diagnosis.js',()=>!!root.WordDiagnosis],
    ['word-diagnosis-ui.js',()=>!!root.WordDiagnosisUI],
    ['vocab-profile-ui.js',()=>typeof root.openVocabProfileDetail==='function'&&root.openVocabProfileDetail!==openProfile&&typeof root.loadVocabProfileDetail==='function'&&root.loadVocabProfileDetail!==loadProfile&&typeof root.selectVocabProfileTab==='function']
  ];
  let profileTask=null,pendingTab=null;
  const visible=()=>!!doc.getElementById('vocabProfileDetail')?.classList.contains('active');
  function sources(){
    const t=doc.getElementById('profileModuleScripts');
    const list=t?.content?Array.from(t.content.querySelectorAll('script[src]'),el=>el.getAttribute('src')):[];
    if(list.length!==modules.length||list.some((url,i)=>!url||url.split('?')[0]!=='data/'+modules[i][0]))throw new Error('画像模块清单不完整');
    return list;
  }
  function loadProfile(){
    if(!visible())return Promise.resolve();
    if(profileTask)return profileTask;
    const body=doc.getElementById('vpDetailBody');
    if(body)body.innerHTML='<div class="loading">正在准备个人词汇画像…</div>';
    profileTask=Promise.resolve().then(async()=>{
      if(root.LearningData)await root.LearningData.ensure();
      if(!visible()){profileTask=null;return;}
      const urls=sources();
      await Promise.all(urls.slice(0,4).map((url,i)=>script(url,modules[i][1])));
      await script(urls[4],modules[4][1]);
      if(pendingTab!==null)root.selectVocabProfileTab(pendingTab);
      pendingTab=null;
      if(visible())await root.loadVocabProfileDetail();
    }).catch(e=>{
      profileTask=null;
      console.warn('profile module unavailable',e);
      if(visible()&&body){
        body.innerHTML='<div class="empty">画像暂时无法打开，其他学习功能不受影响。<button type="button" class="primary">重试</button></div>';
        body.querySelector('button').onclick=loadProfile;
      }
    });
    return profileTask;
  }
  function openProfile(tab){
    if(typeof tab==='string')pendingTab=tab;
    if(!visible()&&typeof root.go==='function')root.go('vocabProfileDetail');
    return loadProfile();
  }
  root.openVocabProfileDetail=openProfile;
  root.loadVocabProfileDetail=loadProfile;
})(window);
