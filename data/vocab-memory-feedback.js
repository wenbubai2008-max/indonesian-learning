(function(){
  function load(src){return window.SiteResources.script(src);}
  let coreTask=null,runtimeTask=null;
  async function bootCore(){
      /*
       * 性能原则：BIPA 数据只在真正进入/切换到对应级别时加载。
       * A1/A2/B1/B2 各自独立压缩；进入 B2 只请求和解压 B2，不加载其他三个级别。
       * 已筛选的 BIPA 导入词已保存到 GitHub，不在页面刷新时重新扫描或生成。
       */
      window.SiteResources.preloadScripts(["data/bipa-json-loader-20260917.js?v=20260917-level1","data/vocab-controller-20260917.js?v=825a030f96fa"]);
      await load('data/bipa-json-loader-20260917.js?v=20260917-level1');
      await load('data/vocab-controller-20260917.js?v=825a030f96fa');
      if(!window.VocabController||typeof window.VocabController.init!=='function')throw Error('词汇控制器未就绪');
      await window.VocabController.init();
  }
  function ensureVocabCore(){
    if(!coreTask)coreTask=bootCore().catch(e=>{coreTask=null;throw e});
    return coreTask;
  }
  async function boot(){
      window.SiteResources.preloadScripts(["data/bipa-json-loader-20260917.js?v=20260917-level1","data/vocab-controller-20260917.js?v=825a030f96fa","data/vocab-unified-renderer-20260917.js?v=20261219-edge1","data/vocab-bipa-toolbar-compact-20260917.js?v=20261014-mobile","data/vocab-unified-ui-guard-20260917.js?v=20260917-level1","data/vocab-flip-content-fix-20260917.js?v=20260917-level1"]);
      await ensureVocabCore();
      await load('data/vocab-unified-renderer-20260917.js?v=20261219-edge1');
      await load('data/vocab-bipa-toolbar-compact-20260917.js?v=20261014-mobile');
      await load('data/vocab-unified-ui-guard-20260917.js?v=20260917-level1');
      await load('data/vocab-flip-content-fix-20260917.js?v=20260917-level1');
  }
  function ensureVocabRuntime(){
    if(!runtimeTask)runtimeTask=boot().catch(e=>{runtimeTask=null;throw e});
    return runtimeTask;
  }
  window.ensureVocabRuntime=ensureVocabRuntime;
  window.ensureVocabCore=ensureVocabCore;
  // Only the vocabulary route requests the four presentation scripts.
  let presentationTask=null;
  function prepareVocabPage(){
    const page=document.getElementById('vocab'),box=document.getElementById('vocabBox');
    if(!page?.classList.contains('active'))return Promise.resolve();
    if(presentationTask)return presentationTask;
    presentationTask=ensureVocabRuntime().catch(e=>{
      presentationTask=null;
      console.warn('[vocab presentation]',e);
      if(page.classList.contains('active')&&box){
        box.innerHTML='<div class="empty">词卡界面暂时无法加载。<button type="button" class="primary">重试</button></div>';
        box.querySelector('button').onclick=prepareVocabPage;
      }
    });
    return presentationTask;
  }
  window.prepareVocabPage=prepareVocabPage;
  // Weakness synchronization has no dependency on the vocabulary renderer.
  // The original vocabulary source also loads only when vocabulary/metadata consumers ask for it.
  // The presentation is not loaded until the vocabulary route is entered.
  function start(){
    window.SiteResources.script('data/weakness-sync-client.js?v=fe8b82d3e432',()=>typeof window.WeaknessSync?.pull==='function',true).catch(e=>console.warn('[weakness sync boot]',e));
    // No vocabulary controller or bank requests on the homepage.
  }
  if(document.readyState==='complete')setTimeout(start,40);else window.addEventListener('load',function(){setTimeout(start,40)},{once:true});
})();
(function(){
  if(window.__masterTop1000WeakMergeLoaded||window.lockMasterToCore||document.querySelector('script[data-master-core-guard]'))return;
  var s=document.createElement('script');s.src='data/master-top1000-weak-merge.js?v=e509307c229a';s.dataset.masterCoreGuard='1';document.head.appendChild(s);
})();
