(function(){
  function load(src){return window.SiteResources.script(src);}
  let runtimeTask=null;
  async function boot(){
      /*
       * 性能原则：BIPA 数据只在真正进入/切换到对应级别时加载。
       * A1/A2/B1/B2 各自独立压缩；进入 B2 只请求和解压 B2，不加载其他三个级别。
       * 第二主词库已经固化到 GitHub，不在页面刷新时重新扫描或生成。
       */
      await load('data/bipa-json-loader-20260917.js?v=20260917-level1');
      await load('data/vocab-controller-20260917.js?v=8d10c708fe4b');
      await load('data/vocab-unified-renderer-20260917.js?v=20261207-more1');
      await load('data/vocab-bipa-toolbar-compact-20260917.js?v=20261014-mobile');
      await load('data/vocab-unified-ui-guard-20260917.js?v=20260917-level1');
      await load('data/vocab-flip-content-fix-20260917.js?v=20260917-level1');
      if(!window.VocabController||typeof window.VocabController.init!=='function')throw Error('词汇控制器未就绪');
      await window.VocabController.init();
  }
  function ensureVocabRuntime(){
    if(!runtimeTask)runtimeTask=boot().catch(e=>{runtimeTask=null;throw e});
    return runtimeTask;
  }
  window.ensureVocabRuntime=ensureVocabRuntime;
  // Weakness synchronization has no dependency on the vocabulary renderer.
  // Retain the existing startup event; start both independent paths even if one fails.
  function start(){
    window.SiteResources.script('data/weakness-sync-client.js?v=20261014-batch1',()=>typeof window.WeaknessSync?.pull==='function',true).catch(e=>console.warn('[weakness sync boot]',e));
    ensureVocabRuntime().catch(e=>{console.error('[vocab controller boot]',e);var st=document.getElementById('dbStatus');if(st)st.textContent='词汇页面加载失败，请刷新页面重试';});
  }
  if(document.readyState==='complete')setTimeout(start,40);else window.addEventListener('load',function(){setTimeout(start,40)},{once:true});
})();
(function(){
  if(window.__masterTop1000WeakMergeLoaded||window.lockMasterToCore||document.querySelector('script[data-master-core-guard]'))return;
  var s=document.createElement('script');s.src='data/master-top1000-weak-merge.js?v=20260917-level1';s.dataset.masterCoreGuard='1';document.head.appendChild(s);
})();
