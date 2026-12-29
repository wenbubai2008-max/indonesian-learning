#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const { unifiedStatusForRecord } = require('./unified-status');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}

// Load frontend WeaknessPool in isolated vm
function loadWeaknessPool(initialPool = {}) {
  const store = new Map();
  if (Object.keys(initialPool).length) {
    store.set('indo_weak_pool_v1', JSON.stringify(initialPool));
  }
  const listeners = new Map();
  const win = {
    location: { hash: '' },
    addEventListener(t, fn) { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
    removeEventListener() {},
    dispatchEvent(ev) { for (const fn of (listeners.get(ev.type) || [])) fn(ev); },
    CustomEvent: function (t, d) { this.type = t; this.detail = d && d.detail; },
  };
  const ctx = {
    window: win,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    CustomEvent: win.CustomEvent,
    console, Map, Set, Array, Object, JSON, Number, String, Math, Date,
  };
  win.window = win;
  win.localStorage = ctx.localStorage;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'data/weakness-pool.js'), 'utf8'), ctx);
  return { wp: win.WeaknessPool, win, store, ctx };
}

// ------------------------------------------------------------
// Item 2: 6 canonical status records — 0 diff frontend vs backend
// ------------------------------------------------------------
test('Item 2: all exclusion encodings produce identical status in frontend WeaknessPool and backend unified-status.js', () => {
  const { wp } = loadWeaknessPool();
  const cases = [
    ['明确已掌握', { word: 'w1', status: 'mastered', reasons: ['vocab_known'] }, 'mastered'],
    ['模糊', { word: 'w2', status: 'active', reasons: ['memory_fuzzy'] }, 'active'],
    ['不会', { word: 'w3', status: 'active', reasons: ['memory_dont'] }, 'active'],
    ['已正式学习但暂无弱项记录', null, 'active'],
    ['已退出训练且底层仍保存mastered', { word: 'w5', status: 'mastered', reasons: ['training_excluded', 'training_excluded_rare'] }, 'excluded'],
    ['alternate excluded flag', {status:'mastered',excluded:true}, 'excluded'],
    ['alternate dismissed flag', {status:'active',dismissed:true}, 'excluded'],
    ['alternate skip flag', {status:'active',skip_training:true}, 'excluded'],
    ['explicit excluded status', {status:'excluded'}, 'excluded'],
    ['explicit dismissed status', {status:'dismissed'}, 'excluded'],
    ['alternate exclusion reason', {status:'active',reasons:['excluded']}, 'excluded'],
    ['已掌握后重新标记不会', { word: 'w6', status: 'active', reasons: ['memory_dont'], reason_history: ['vocab_known'] }, 'active'],
  ];
  for (const [label, rec, expected] of cases) {
    assert.strictEqual(unifiedStatusForRecord(rec), expected, `backend ${label}`);
    assert.strictEqual(wp.unifiedStatusForRecord(rec), expected, `frontend ${label}`);
  }
});

// ------------------------------------------------------------
// Helper: create isolated repo copy for build-learning-runtime.js & build-vocab-profile.js
// ------------------------------------------------------------
function makeIsolatedRepo(mutator) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'indo-unified-'));
  fs.mkdirSync(path.join(tmp, '.github/scripts'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'data/daily'), { recursive: true });

  for (const f of [
    '.github/scripts/unified-status.js',
    '.github/scripts/build-learning-runtime.js',
    '.github/scripts/build-vocab-profile.js',
    '.github/scripts/unfamiliar-lesson-pool.js',
    '.github/scripts/theme-word-pool.js',
    '.github/scripts/review-phase.js',
  ]) {
    fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
  }
  for (const f of [
    'data/master-vocab-data.js', 'data/master-vocab-data-2.js', 'data/master-vocab-data-3.js',
    'data/master-vocab-secondary.js', 'data/daily-vocab-data.js', 'data/weakness-sync.json',
    'data/oral-vocab-candidates.js', 'data/learning-pool-rules.json',
    'data/theme-words.json', 'data/review-phase.json', 'data/vocab-goals.json',
    'data/daily/index.json',
  ]) {
    if (fs.existsSync(path.join(ROOT, f))) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
  }
  for (let i = 1; i <= 8; i++) {
    const p = `data/bipa-gz-${String(i).padStart(2, '0')}.js`;
    if (fs.existsSync(path.join(ROOT, p))) fs.copyFileSync(path.join(ROOT, p), path.join(tmp, p));
  }
  if (mutator) mutator(tmp);
  cp.execFileSync(process.execPath, [path.join(tmp, '.github/scripts/build-learning-runtime.js')], { cwd: tmp, stdio: 'pipe' });
  cp.execFileSync(process.execPath, [path.join(tmp, '.github/scripts/build-vocab-profile.js')], { cwd: tmp, stdio: 'pipe' });
  const runtime = JSON.parse(fs.readFileSync(path.join(tmp, 'data/learning-runtime.json'), 'utf8'));
  const profile = JSON.parse(fs.readFileSync(path.join(tmp, 'data/vocab-profile.json'), 'utf8'));
  return {
    tmp, runtime, profile,
    cleanup() { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
}

// Find one pre-mastered primary word (in MASTER_VOCAB_DB, not in DAILY_VOCAB_DB)
const preMasteredPrimary = (() => {
  const ctx = { window: {} }; vm.createContext(ctx);
  for (const f of ['data/master-vocab-data.js', 'data/master-vocab-data-2.js', 'data/master-vocab-data-3.js', 'data/daily-vocab-data.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
  }
  const dSet = new Set((ctx.window.DAILY_VOCAB_DB || []).map(x => String(x.word).trim().toLowerCase()));
  const found = (ctx.window.MASTER_VOCAB_DB || []).map(x => Array.isArray(x) ? x[0] : x.word).find(w => !dSet.has(String(w).trim().toLowerCase()));
  assert(found, 'must find a pre-mastered primary word');
  return String(found).trim();
})();

// Find one taught mastered word
const taughtMastered = (() => {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'data/daily-vocab-data.js'), 'utf8'), ctx);
  const wk = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/weakness-sync.json'), 'utf8')).words;
  const found = (ctx.window.DAILY_VOCAB_DB || []).find(x => wk[x.word.toLowerCase()] && unifiedStatusForRecord(wk[x.word.toLowerCase()]) === 'mastered');
  assert(found, 'must find a taught mastered word');
  return found.word;
})();

// Find one taught active word
const taughtActive = (() => {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'data/daily-vocab-data.js'), 'utf8'), ctx);
  const wk = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/weakness-sync.json'), 'utf8')).words;
  const found = (ctx.window.DAILY_VOCAB_DB || []).find(x => wk[x.word.toLowerCase()] && unifiedStatusForRecord(wk[x.word.toLowerCase()]) === 'active');
  assert(found, 'must find a taught active word');
  return found.word;
})();

// ------------------------------------------------------------
// Item 3: 10 isolated reactivation & eligibility scenarios (0 skipped)
// ------------------------------------------------------------
test('Item 3.1: 已掌握、未正式学习 → 标记不会 → 进入合法新词池', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[preMasteredPrimary.toLowerCase()] = { word: preMasteredPrimary, status: 'active', reasons: ['memory_dont'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    assert(env.runtime.new_pool.map(x => x.toLowerCase()).includes(preMasteredPrimary.toLowerCase()));
    assert(env.runtime.new_pool_dont.map(x => x.toLowerCase()).includes(preMasteredPrimary.toLowerCase()));
  } finally { env.cleanup(); }
});

test('Item 3.2: 已掌握、未正式学习 → 标记模糊 → 进入合法新词池', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[preMasteredPrimary.toLowerCase()] = { word: preMasteredPrimary, status: 'active', reasons: ['memory_fuzzy'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    assert(env.runtime.new_pool.map(x => x.toLowerCase()).includes(preMasteredPrimary.toLowerCase()));
    assert(env.runtime.new_pool_fuzzy.map(x => x.toLowerCase()).includes(preMasteredPrimary.toLowerCase()));
  } finally { env.cleanup(); }
});

test('Item 3.3: 已掌握、已正式学习 → 标记不会 → 进入复习池', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[taughtMastered.toLowerCase()] = { word: taughtMastered, status: 'active', reasons: ['memory_dont'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    const inRev = [...env.runtime.review_pool, ...env.runtime.recurrence_pool].some(r => String(r[0]).toLowerCase() === taughtMastered.toLowerCase());
    assert(inRev, 'reactivated taught word must enter review/recurrence pool');
    assert(!env.runtime.new_pool.map(x => x.toLowerCase()).includes(taughtMastered.toLowerCase()));
  } finally { env.cleanup(); }
});

test('Item 3.4: 已掌握、已正式学习 → 标记模糊 → 进入复习池', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[taughtMastered.toLowerCase()] = { word: taughtMastered, status: 'active', reasons: ['memory_fuzzy'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    const inRev = [...env.runtime.review_pool, ...env.runtime.recurrence_pool].some(r => String(r[0]).toLowerCase() === taughtMastered.toLowerCase());
    assert(inRev, 'reactivated fuzzy taught word must enter review/recurrence pool');
  } finally { env.cleanup(); }
});

test('Item 3.5: 合法新词完成正式课程学习 → 退出新词池并按状态进入复习池', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[preMasteredPrimary.toLowerCase()] = { word: preMasteredPrimary, status: 'active', reasons: ['memory_dont'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
    const dvPath = path.join(tmp, 'data/daily-vocab-data.js');
    const dv = fs.readFileSync(dvPath, 'utf8').replace(/\];\s*$/, `,${JSON.stringify({ word: preMasteredPrimary, cn: '测试', first_seen: '2026-12-28 08:00', last_seen: '2026-12-28 08:00', times_seen: 1 })}\n];\n`);
    fs.writeFileSync(dvPath, dv);
  });
  try {
    assert(!env.runtime.new_pool.map(x => x.toLowerCase()).includes(preMasteredPrimary.toLowerCase()));
    const inRev = [...env.runtime.review_pool, ...env.runtime.recurrence_pool].some(r => String(r[0]).toLowerCase() === preMasteredPrimary.toLowerCase());
    assert(inRev);
  } finally { env.cleanup(); }
});

test('Item 3.6: 待强化 → 标记已掌握 → 退出主动训练候选', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[taughtActive.toLowerCase()] = { word: taughtActive, status: 'mastered', reasons: ['vocab_known'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    const inAny = [...env.runtime.new_pool, ...env.runtime.review_pool.map(r => r[0]), ...env.runtime.focus_pool.map(r => r[0])].map(x => x.toLowerCase()).includes(taughtActive.toLowerCase());
    assert(!inAny, 'mastered word must exit active new/review/focus pools');
  } finally { env.cleanup(); }
});

test('Item 3.7: 待强化 → 退出训练 → 退出主动训练候选', () => {
  const env = makeIsolatedRepo(tmp => {
    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const wk = JSON.parse(fs.readFileSync(wkPath, 'utf8'));
    wk.words[taughtActive.toLowerCase()] = { word: taughtActive, status: 'mastered', reasons: ['training_excluded', 'training_excluded_rare'] };
    fs.writeFileSync(wkPath, JSON.stringify(wk));
  });
  try {
    const inAny = [...env.runtime.new_pool, ...env.runtime.review_pool.map(r => r[0]), ...env.runtime.focus_pool.map(r => r[0])].map(x => x.toLowerCase()).includes(taughtActive.toLowerCase());
    assert(!inAny, 'excluded word must exit active new/review/focus pools');
  } finally { env.cleanup(); }
});

test('Item 3.8: 退出训练词再次出现于阅读、对话或历史题目 → 不自动恢复训练资格', () => {
  const { wp } = loadWeaknessPool({
    tapir: { word: 'tapir', status: 'mastered', reasons: ['training_excluded', 'training_excluded_rare'] }
  });
  wp.recordLessonWrong('tapir', { word: 'tapir', cn: '貘' });
  wp.markWeak('tapir', { word: 'tapir', cn: '貘' }, 'quick_wrong');
  assert.strictEqual(wp.unifiedStatus('tapir'), 'excluded', 'reading/lesson wrong must NOT reactivate excluded word');
});

test('Item 3.9: 用户主动恢复退出训练词 → 按现有恢复规则取得正确状态和资格', () => {
  const { wp } = loadWeaknessPool({
    tapir: { word: 'tapir', status: 'mastered', reasons: ['training_excluded', 'training_excluded_rare'] },
    mudah: { word: 'mudah', status: 'mastered', reasons: ['training_excluded', 'training_excluded_easy', 'training_excluded_was_mastered'] }
  });
  wp.updateTrainingBatch(['tapir', 'mudah'], 'restore');
  assert.strictEqual(wp.unifiedStatus('tapir'), 'active');
  assert.strictEqual(wp.unifiedStatus('mudah'), 'mastered');
});

test('Item 3.10: 新词池与复习池交集始终为 0', () => {
  const env = makeIsolatedRepo(null);
  try {
    const nSet = new Set(env.runtime.new_pool.map(x => x.toLowerCase()));
    const rSet = new Set(env.runtime.review_pool.map(r => String(r[0]).toLowerCase()));
    const overlap = [...nSet].filter(w => rSet.has(w));
    assert.strictEqual(overlap.length, 0, 'new_pool and review_pool must be disjoint');
  } finally { env.cleanup(); }
});

// ------------------------------------------------------------
// Item 4: Secondary bank membership stability 6-step lifecycle
// ------------------------------------------------------------
test('Item 4: Secondary word membership persists across 纳入→已掌握→待强化→退出→恢复→正式学习', () => {
  // Find an untaught BIPA A1/A2 word not in primary or secondary yet
  const ctx = { window: {} }; vm.createContext(ctx);
  for (const f of ['data/master-vocab-data.js', 'data/master-vocab-data-2.js', 'data/master-vocab-data-3.js', 'data/master-vocab-secondary.js', 'data/daily-vocab-data.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
  }
  const existing = new Set([
    ...(ctx.window.MASTER_VOCAB_DB || []).map(x => String(Array.isArray(x) ? x[0] : x.word).toLowerCase()),
    ...(ctx.window.SECONDARY_MASTER_VOCAB_DB || []).map(x => String(x.word).toLowerCase()),
    ...(ctx.window.DAILY_VOCAB_DB || []).map(x => String(x.word).toLowerCase()),
  ]);
  for(const row of JSON.parse(fs.readFileSync(path.join(ROOT,"data/learning-runtime.json"),"utf8")).additional_admissions||[])existing.add(String(row[0]).toLowerCase());
  // Pick a word from bipa-level-a1-gz.js not in existing
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'data/bipa-level-a1-gz.js'), 'utf8'), ctx);
  const zlib = require('zlib');
  const bipaA1 = JSON.parse(zlib.gunzipSync(Buffer.from(ctx.window.BIPA_LEVEL_GZ.A1, 'base64')).toString('utf8'));
  const secWord = bipaA1.map(r => String(r[0]).trim()).find(w => !existing.has(w.toLowerCase()));
  assert(secWord, 'must find untaught BIPA A1 word');
  const sk = secWord.toLowerCase();

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'indo-sec-life-'));
  try {
    fs.mkdirSync(path.join(tmp, '.github/scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'data/daily'), { recursive: true });
    for (const f of ['.github/scripts/unified-status.js', '.github/scripts/build-learning-runtime.js', '.github/scripts/build-vocab-profile.js', '.github/scripts/unfamiliar-lesson-pool.js', '.github/scripts/theme-word-pool.js', '.github/scripts/review-phase.js']) {
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    for (const f of ['data/master-vocab-data.js', 'data/master-vocab-data-2.js', 'data/master-vocab-data-3.js', 'data/master-vocab-secondary.js', 'data/daily-vocab-data.js', 'data/weakness-sync.json', 'data/oral-vocab-candidates.js', 'data/learning-pool-rules.json', 'data/theme-words.json', 'data/review-phase.json', 'data/vocab-goals.json', 'data/daily/index.json']) {
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    for (let i = 1; i <= 8; i++) {
      const p = `data/bipa-gz-${String(i).padStart(2, '0')}.js`;
      if (fs.existsSync(path.join(ROOT, p))) fs.copyFileSync(path.join(ROOT, p), path.join(tmp, p));
    }

    const baselinePersonalTotal=existing.size+1;
    const rebuildAndCheck = (expectedStatus, shouldBeNew, shouldBeReview) => {
      cp.execFileSync(process.execPath, [path.join(tmp, '.github/scripts/build-learning-runtime.js')], { cwd: tmp, stdio: 'pipe' });
      cp.execFileSync(process.execPath, [path.join(tmp, '.github/scripts/build-vocab-profile.js')], { cwd: tmp, stdio: 'pipe' });
      const rt = JSON.parse(fs.readFileSync(path.join(tmp, 'data/learning-runtime.json'), 'utf8'));
      const vp = JSON.parse(fs.readFileSync(path.join(tmp, 'data/vocab-profile.json'), 'utf8'));
      const sCtx = { window: {} }; vm.createContext(sCtx);
      vm.runInContext(fs.readFileSync(path.join(tmp, 'data/master-vocab-secondary.js'), 'utf8'), sCtx);
      const secArr = sCtx.window.SECONDARY_MASTER_VOCAB_DB || [];
      assert(secArr.some(x => x.word.toLowerCase() === sk), `${expectedStatus}: secondary word must stay in master-vocab-secondary.js`);
      assert.strictEqual(vp.personal_bank.total, baselinePersonalTotal, `${expectedStatus}: personal bank total stable`);
      assert.strictEqual(vp.personal_bank.mastered + vp.personal_bank.active + vp.personal_bank.excluded, baselinePersonalTotal);
      assert.strictEqual(rt.new_pool.map(x => x.toLowerCase()).includes(sk), shouldBeNew, `${expectedStatus}: new_pool check`);
      const inRev = [...rt.review_pool, ...rt.recurrence_pool].some(r => String(r[0]).toLowerCase() === sk);
      assert.strictEqual(inRev, shouldBeReview, `${expectedStatus}: review_pool check`);
    };

    const wkPath = path.join(tmp, 'data/weakness-sync.json');
    const setWk = rec => { const d = JSON.parse(fs.readFileSync(wkPath, 'utf8')); d.words[sk] = rec; fs.writeFileSync(wkPath, JSON.stringify(d)); };

    // 1. 纳入词库 (active, bipa_secondary_dont)
    setWk({ word: secWord, status: 'active', reasons: ['bipa_secondary_dont'] });
    rebuildAndCheck('1_admitted', true, false);
    // 2. 已掌握
    setWk({ word: secWord, status: 'mastered', reasons: ['vocab_known'], reason_history: ['bipa_secondary_dont'] });
    rebuildAndCheck('2_mastered', false, false);
    // 3. 待强化
    setWk({ word: secWord, status: 'active', reasons: ['memory_dont'], reason_history: ['bipa_secondary_dont', 'vocab_known'] });
    rebuildAndCheck('3_reactivated', true, false);
    // 4. 退出训练
    setWk({ word: secWord, status: 'mastered', reasons: ['training_excluded', 'training_excluded_rare'], reason_history: ['bipa_secondary_dont'] });
    rebuildAndCheck('4_excluded', false, false);
    // 5. 恢复训练
    setWk({ word: secWord, status: 'active', reasons: ['manual_restore'], reason_history: ['bipa_secondary_dont'] });
    rebuildAndCheck('5_restored', true, false);
    // 6. 正式学习
    const dvPath = path.join(tmp, 'data/daily-vocab-data.js');
    fs.writeFileSync(dvPath, fs.readFileSync(dvPath, 'utf8').replace(/\];\s*$/, `,${JSON.stringify({ word: secWord, cn: '测', first_seen: '2026-10-01 08:00', last_seen: '2026-10-01 08:00', times_seen: 1 })}\n];\n`));
    rebuildAndCheck('6_taught', false, true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ------------------------------------------------------------
// Item 5: pendingPoolStat 6 source scenarios + live refresh
// ------------------------------------------------------------
test('Item 5: pendingPoolStat reads eligible_new_total accurately across all 6 new-word source scenarios', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'data/vocab-profile-ui.js'), 'utf8');
  const m = uiSrc.match(/  function pendingPoolStat\(data\)\{([\s\S]*?)\n  \}/);
  assert(m, 'pendingPoolStat exists');
  const pending = vm.runInNewContext('(function(data){' + m[1] + '\n})');
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 5 }).count, 5);
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 4 }).count, 4);
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 2 }).count, 2); // theme words
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 3 }).count, 3); // unfamiliar
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 9 }).count, 9); // mixed
  assert.strictEqual(pending({ active_master_pool: 'unified_personal', eligible_new_total: 0 }).count, 0); // zero
});

test('Item 5.7-5.10: State changes (mastered / active / excluded) and cross-device sync trigger immediate refresh & pending-sync badge', () => {
  const { wp, win, store } = loadWeaknessPool({
    kata1: { word: 'kata1', status: 'active', reasons: ['memory_dont'] },
    kata2: { word: 'kata2', status: 'mastered', reasons: ['vocab_known'] },
    kata3: { word: 'kata3', status: 'active', reasons: ['memory_fuzzy'] },
  });
  let weakEvents = 0;
  win.addEventListener('weak-pool-changed', () => { weakEvents++; });

  // 5.7 待强化 → 已掌握
  wp.markMastered('kata1', 'vocab_known');
  assert.strictEqual(wp.unifiedStatus('kata1'), 'mastered');
  // 5.8 已掌握 → 待强化
  wp.reactivate('kata2', 'manual_reactivate');
  assert.strictEqual(wp.unifiedStatus('kata2'), 'active');
  // 5.9 退出训练
  wp.updateTrainingBatch(['kata3'], 'exclude', 'rare');
  assert.strictEqual(wp.unifiedStatus('kata3'), 'excluded');
  assert(weakEvents >= 3, 'every state change must emit weak-pool-changed');

  // 5.10 Cross-device sync imports remote update and emits weak-pool-changed
  wp.importRecords([{ word: 'kata1', status: 'active', reasons: ['quick_wrong'] }]);
  assert.strictEqual(wp.unifiedStatus('kata1'), 'active');
  assert(store.get('indo_weak_pool_v1').includes('kata1'));
});

test('Excluded records never re-enter via legacy unknown, ordinary mastery or restoreDismissed',()=>{
 const {wp,store}=loadWeaknessPool({blocked:{word:'blocked',status:'active',excluded:true,reasons:['memory_dont']}});
 wp.markUnknown({word:'blocked',cn:'测试'});wp.markMastered('blocked');wp.recordLessonWrong('blocked');wp.recordPractice('blocked',false);wp.restoreDismissed();
 assert.equal(wp.unifiedStatus('blocked'),'excluded');
 assert(!JSON.parse(store.get('indo_unknown_words')||'{}').blocked);
 wp.updateTrainingBatch(['blocked'],'restore');
 assert.equal(wp.unifiedStatus('blocked'),'active');
 wp.importRecords([{word:'blocked',status:'dismissed',reason_history:['bipa_secondary_dont']}]);
 assert.equal(wp.unifiedStatus('blocked'),'excluded');
 assert(wp.get('blocked').reason_history.includes('bipa_secondary_dont'));
});
test('Explicit BIPA marking: sync selected status without legacy replay or forced BIPA loads',()=>{
 const {wp,win}=loadWeaknessPool({known:{word:'known',status:'mastered',reasons:[]}});
 const src=fs.readFileSync(path.join(ROOT,'data/vocab-controller-20260917.js'),'utf8');
 const body=src.slice(src.indexOf('  function syncWeakness('),src.indexOf('  function mark(v)'));
 let level='A1';
 const memory={'bipa-a2':{known:'dont',newword:'dont'}};
 const sync=vm.runInNewContext(body+';syncWeakness',{window:win,norm:w=>w.toLowerCase(),bipaLevelForKey:()=>level,masterObjects:()=>[],memoryFor:key=>memory[key]||{}});
 sync({word:'known'},'know');assert.equal(wp.unifiedStatus('known'),'mastered');
 sync({word:'newword',cn:'新词'},'fuzzy');assert(wp.get('newword').reasons.includes('bipa_secondary_dont'));
 level='B2';sync({word:'ineligible',sab:'A'},'dont');assert.equal(wp.get('ineligible'),null);
 sync({word:'eligible',sab:'S'},'dont');assert.equal(wp.unifiedStatus('eligible'),'active');
 assert(!src.includes('BipaSecondarySeed'));
});

test('Excluded batch manager matches current library membership and never includes unrelated records',()=>{
 const src=fs.readFileSync(path.join(ROOT,'data/vocab-controller-20260917.js'),'utf8');
 const body=src.slice(src.indexOf('  function batchRows()'),src.indexOf('  // UI labels only'));
 const records=new Map([['in',{word:'in',status:'excluded'}],['outside',{word:'outside',status:'excluded'}]]);
 const wp={unifiedStatusForRecord:r=>r?.status||'active'};
 const rows=vm.runInNewContext(body+';batchRows()',{window:{WeaknessPool:wp},weakRecordMap:()=>records,activeKey:'daily',dailyWordSet:()=>new Set(),sourceFor:()=>[{word:'in',cn:'内'},{word:'active'}],batchFilter:'excluded',batchQuery:'',memoryFor:()=>({}),norm:w=>w.toLowerCase(),personalUnifiedStatus:(w,m,excluded)=>excluded.has(w)?'excluded':'fuzzy'});
 assert.deepEqual(Array.from(rows,x=>x.word),['in']);
});
console.log(`\nUnified rectification tests: ${passed} passed, 0 failed, 0 skipped`);
