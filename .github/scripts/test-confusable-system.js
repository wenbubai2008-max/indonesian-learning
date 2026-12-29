#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '../..');
const { buildIndex, norm, BLOCKED_PAIRS } = require('./build-confusable-index');
const { rankConfusablePairs } = require('./rank-confusable-pairs');
const { validate } = require('./validate-lesson-candidate');
const { amConfusable, pmInteract } = require('./review-phase');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name, err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

const indexPath = path.join(ROOT, 'data/confusable-words-index.json');
const indexData = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/learning-pool-rules.json'), 'utf8'));
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/learning-runtime.json'), 'utf8'));
const dailyIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/index.json'), 'utf8'));
const reviewPhase = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/review-phase.json'), 'utf8'));

test('A1: Confusable pool covers original source, curated BIPA and taught words (no untaught outside sources)', () => {
  const s = indexData.stats.source_counts;
  // A committed derived index may precede a source change; the builder refreshes the counts.
  assert.ok(Number.isSafeInteger(s.seed_vocab ?? s.master_977) && (s.seed_vocab ?? s.master_977)>0);
  assert.ok(Number.isSafeInteger(s.bipa_import ?? s.secondary_191) && (s.bipa_import ?? s.secondary_191)>=0);
  assert.ok(s.daily_taught > 0);
  assert.strictEqual(s.bipa_catalog, undefined, 'untaught bipa_catalog must not be added to pool');
  assert.strictEqual(s.vocab_715, undefined, 'untaught vocab_715 must not be added to pool');
  assert.strictEqual(s.theme_words, undefined, 'untaught theme_words must not be added to pool');
  assert.ok(indexData.stats.total_unique_pool > 0 && indexData.stats.total_unique_pool <= (s.seed_vocab ?? s.master_977)+(s.bipa_import ?? s.secondary_191)+s.daily_taught+(s.additional_admission||0), 'deduplicated pool bounded by actual input counts');
});

test('A2: All 4 confusable relation types populated and mechanical junk pairs blocked', () => {
  const bt = indexData.stats.by_type;
  assert.ok(bt.look_sound > 0, 'look_sound > 0');
  assert.ok(bt.near_synonym > 0, 'near_synonym > 0');
  assert.ok(bt.same_root > 0, 'same_root > 0');
  assert.ok(bt.oral_standard > 0, 'oral_standard > 0');
  const blockedSamples = [
    ['putaran', 'tabrak'],
    ['minat', 'memutuskan'],
    ['saking', 'menegangkan'],
    ['menata', 'menyerahkan'],
  ];
  for (const [a, b] of blockedSamples) {
    const key = [a, b].sort().join('|');
    assert.strictEqual(BLOCKED_PAIRS.has(key), true, `blocked ${a}/${b}`);
    const found = indexData.groups.some(g => {
      const ws = g.words.map(norm);
      return ws.includes(a) && ws.includes(b);
    });
    assert.strictEqual(found, false, `junk pair ${a}/${b} must not be in index`);
  }
});

test('A3: Incremental update & 30-day periodic rescan guard avoids unnecessary full rebuilds', () => {
  // The live vocabulary can legitimately change during Sync, before the index is rebuilt.
  // Exercise every maintenance mode against an isolated, deterministic word bank and index.
  const root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'confusable-maintenance-'));
  try {
    const dataDir = path.join(root, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const bank = path.join(dataDir, 'master-vocab-data.js');
    const outPath = path.join(dataDir, 'confusable-words-index.json');
    const today = '2026-12-28';
    const words = [['mengenai', '关于'], ['mengenali', '辨认'], ['memilih', '选择']];
    const writeBank = () => fs.writeFileSync(bank, 'window.MASTER = ' + JSON.stringify(words) + ';');
    writeBank();
    const initial = buildIndex({ root, outPath, today });
    assert.strictEqual(initial.mode, 'full_scan', 'no previous index requires a full scan');
    assert.ok(initial.index.vocab_fingerprint && initial.index.vocab_fingerprint.length >= 12);
    assert.equal(initial.index.stats.source_counts.seed_vocab,3);
    const before = fs.readFileSync(outPath, 'utf8');
    const noop = buildIndex({ root, outPath, today });
    assert.strictEqual(noop.mode, 'noop_up_to_date', 'unchanged vocab + fresh timestamp skips rebuild');
    assert.strictEqual(noop.changed, false);
    assert.strictEqual(fs.readFileSync(outPath, 'utf8'), before, 'no-op leaves index byte-for-byte unchanged');
    words.push(['memilah', '分类']);
    writeBank();
    const incremental = buildIndex({ root, outPath, today });
    assert.strictEqual(incremental.mode, 'incremental', 'a changed word bank triggers incremental update');
    assert.ok(incremental.index.word_hashes.memilah, 'new word is included in the fingerprint');
    assert.equal(incremental.index.stats.source_counts.seed_vocab,4);
    assert.notStrictEqual(incremental.index.vocab_fingerprint, initial.index.vocab_fingerprint);
    assert.strictEqual(incremental.index.last_full_scan_at, today, 'incremental update preserves full-scan date');
    assert.strictEqual(buildIndex({ root, outPath, today, dryRun: true }).mode, 'noop_up_to_date');
    assert.strictEqual(buildIndex({ root, outPath, today, force: true, dryRun: true }).mode, 'full_scan', 'force triggers full rebuild');
    assert.strictEqual(buildIndex({ root, outPath, today: '2027-01-26', dryRun: true }).mode, 'noop_up_to_date', '29 days does not force periodic rebuild');
    const periodic = buildIndex({ root, outPath, today: '2027-01-27', dryRun: true });
    assert.strictEqual(periodic.mode, 'full_scan', '30 days triggers periodic full rebuild');
    assert.strictEqual(periodic.index.last_full_scan_at, '2027-01-27');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('A4: Daily ranker prioritizes real confusion > 14d fresh errors > 7d focus > long-term weak > unexplained', () => {
  const mockIndex = {
    generated_at: '2026-12-27T00:00:00Z',
    word_status: {
      memilih: { s: 't', wc: 1, lw: '2026-12-20' },
      memilah: { s: 't', wc: 1, lw: '2026-12-20' },
      halus: { s: 't', wc: 3, lw: '2026-12-25' },
      hapus: { s: 'm', wc: 0, lw: '' },
      mencari: { s: 't', wc: 4, lw: '2026-11-01' },
      mencuri: { s: 't', wc: 0, lw: '' },
      menata: { s: 't', wc: 0, lw: '' },
      menatap: { s: 't', wc: 0, lw: '' },
    },
    groups: [
      { id: 'look_sound:menata__menatap', words: ['menata', 'menatap'], type: 'look_sound', core_diff: '整理 vs 凝视', value: 4 },
      { id: 'look_sound:mencari__mencuri', words: ['mencari', 'mencuri'], type: 'look_sound', core_diff: '寻找 vs 偷窃', value: 4 },
      { id: 'look_sound:halus__hapus', words: ['halus', 'hapus'], type: 'look_sound', core_diff: '细腻 vs 删除', value: 4 },
      { id: 'look_sound:memilah__memilih', words: ['memilah', 'memilih'], type: 'look_sound', core_diff: '分拣 vs 选择', value: 5 },
    ],
  };
  const ranked = rankConfusablePairs({
    date: '2026-12-28',
    index: mockIndex,
    runtime: { new_pool: [], focus_pool: [], listening_focus_pool: [], review_pool: [] },
    history: { explained: new Map(), retested: new Map() },
    confusedPairs: new Map([['look_sound:memilah__memilih', 2]]),
  });
  assert.strictEqual(ranked.skip_today, false);
  assert.strictEqual(ranked.candidates[0].id, 'look_sound:memilah__memilih', 'Tier 1 real confusion first');
  assert.strictEqual(ranked.candidates[0].tier, 1);
  assert.strictEqual(ranked.candidates[1].id, 'look_sound:halus__hapus', 'Tier 2 14d fresh wrong + mastered contrast second');
  assert.strictEqual(ranked.candidates[1].tier, 2);
  assert.strictEqual(ranked.candidates[1].mastered_contrast, true, 'mastered word flagged as contrast');
  assert.strictEqual(ranked.candidates[2].id, 'look_sound:mencari__mencuri', 'Tier 4 long-term weak third');
  assert.strictEqual(ranked.candidates[3].id, 'look_sound:menata__menatap', 'Tier 5 unexplained fourth');
});

test('A5: Untaught words, excluded words, 14-day cooldown, 3-7 day retest, and clean skip when 0 eligible', () => {
  const mockIndex = {
    generated_at: '2026-12-27T00:00:00Z',
    word_status: {
      a1: { s: 't', wc: 0 },
      a2: { s: 'u', wc: 0 },
      c1: { s: 't', wc: 0 },
      c2: { s: 't', wc: 0 },
      d1: { s: 't', wc: 0 },
      d2: { s: 't', wc: 0 },
      m1: { s: 'm', wc: 0 },
      m2: { s: 'm', wc: 0 },
    },
    groups: [
      { id: 'g_untaught', words: ['a1', 'a2'], type: 'look_sound', core_diff: 'x', value: 4 },
      { id: 'g_all_mastered', words: ['m1', 'm2'], type: 'look_sound', core_diff: 'x', value: 4 },
      { id: 'g_cooled', words: ['c1', 'c2'], type: 'look_sound', core_diff: 'x', value: 4 },
      { id: 'g_retest', words: ['d1', 'd2'], type: 'look_sound', core_diff: 'x', value: 4 },
    ],
  };
  const history = {
    explained: new Map([
      ['g_cooled', { lastDate: '2026-12-24', count: 1, words: ['c1', 'c2'] }],
      ['g_retest', { lastDate: '2026-12-23', count: 1, words: ['d1', 'd2'] }],
    ]),
    retested: new Map(),
  };
  const ranked = rankConfusablePairs({
    date: '2026-12-28',
    index: mockIndex,
    runtime: { new_pool: [], focus_pool: [], listening_focus_pool: [], review_pool: [] },
    history,
  });
  assert.strictEqual(ranked.eligible_total, 0);
  assert.strictEqual(ranked.skip_today, true, 'skip_today must be true when 0 eligible pairs');
  assert.ok(ranked.low_candidate_diagnostic && ranked.low_candidate_diagnostic.triggered, 'low candidate diagnostic triggered when < 7');
  assert.ok(ranked.retest_due.some(r => r.id === 'g_retest'), 'g_retest (5 days ago) appears in 3-7d retest_due');

  const withNew = rankConfusablePairs({
    date: '2026-12-28',
    index: mockIndex,
    runtime: { new_pool: ['a2'], focus_pool: [], listening_focus_pool: [], review_pool: [] },
    history,
  });
  assert.strictEqual(withNew.eligible_total, 1, 'legal new word unlocks pairing with taught partner');
  assert.strictEqual(withNew.candidates[0].id, 'g_untaught');
});

test('A6: Fresh wrong overrides 14-day cooldown for early retest', () => {
  const mockIndex = {
    generated_at: '2026-12-27T00:00:00Z',
    word_status: {
      c1: { s: 't', wc: 2, lw: '2026-12-27' },
      c2: { s: 't', wc: 0, lw: '' },
    },
    groups: [
      { id: 'g_cooled', words: ['c1', 'c2'], type: 'look_sound', core_diff: 'x', value: 4 },
    ],
  };
  const ranked = rankConfusablePairs({
    date: '2026-12-28',
    index: mockIndex,
    runtime: { new_pool: [], focus_pool: [], listening_focus_pool: [], review_pool: [] },
    history: {
      explained: new Map([['g_cooled', { lastDate: '2026-12-24', count: 1, words: ['c1', 'c2'] }]]),
      retested: new Map(),
    },
  });
  assert.strictEqual(ranked.eligible_total, 1, 'fresh wrong after last explanation overrides 14d cooldown');
});

test('B1: Effective date boundary 2026-12-28 for amConfusable and pmInteract', () => {
  assert.strictEqual(!!amConfusable(reviewPhase, '2026-12-27'), false);
  assert.strictEqual(!!amConfusable(reviewPhase, '2026-12-28'), true);
  assert.strictEqual(!!pmInteract(reviewPhase, '2026-12-27'), false);
  assert.strictEqual(!!pmInteract(reviewPhase, '2026-12-28'), true);
});

test('B2: Historical AM lesson (2026-12-26) with output keeps miniprogram compatibility and new AM renders confusable_pair', () => {
  const am26 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/2026-12-26-am.json'), 'utf8'));
  assert.ok(am26.output && am26.output.reference_answer, 'historical AM has output');
  const { buildLesson } = require(path.join(ROOT, 'miniprogram/client/pages/lesson/content.js'));
  const oldBuilt = buildLesson(am26, 'am');
  assert.ok(oldBuilt.sections.some(s => s.title === '主动输出'), 'miniprogram keeps 主动输出 for historical AM');

  const newAm = JSON.parse(JSON.stringify(am26));
  delete newAm.output;
  newAm.date = '2026-12-28';
  newAm.confusable_pair = {
    pair_id: 'look_sound:memilah__memilih',
    relation_type: 'look_sound',
    mode: 'first',
    words: [
      { word: 'memilih', cn: '选择', en: 'choose', core: '从多个里挑出一个', id_explain: 'Menentukan satu yang kita mau.', collocations: ['memilih warna'] },
      { word: 'memilah', cn: '分拣、分类', en: 'sort', core: '按类别分开', id_explain: 'Memisahkan barang sesuai jenis.', collocations: ['memilah pakaian'] },
    ],
    examples: [
      { word: 'memilah', id: 'Saya memilah pakaian sesuai warna.', cn: '我按颜色把衣服分类。' },
      { word: 'memilih', id: 'Saya memilih kemeja putih hari ini.', cn: '我今天选了白衬衫。' },
    ],
    memory_tip: '选出想要的用 memilih，分类分拣用 memilah。',
    checks: [
      { question: 'Tolong ___ pakaian ini berdasarkan warna.', options: ['memilih', 'memilah'], answer_index: 1, target: 'memilah', explain: '按颜色分类用 memilah。' },
      { question: 'Saya harus ___ satu kemeja untuk besok.', options: ['memilih', 'memilah'], answer_index: 0, target: 'memilih', explain: '挑一件用 memilih。' },
    ],
  };
  const newBuilt = buildLesson(newAm, 'am');
  assert.ok(newBuilt.sections.some(s => s.title === '易混词辨析'), 'miniprogram renders 易混词辨析');
  assert.strictEqual(newBuilt.otherFields, '', 'confusable_pair is registered in miniprogram handled fields');
});

test('same-day AM retest is invisible to AM selection but prevents a second PM retest',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'confusable-sessions-'));
 try {
  fs.mkdirSync(path.join(root,'data/daily'),{recursive:true});
  fs.writeFileSync(path.join(root,'data/daily/index.json'),JSON.stringify({dates:[{date:'2026-12-25',am:true},{date:'2026-12-29',am:true,pm:true}]}));
  for(const [name,value] of [['2026-12-25-am',{confusable_pair:{pair_id:'g'}}],['2026-12-29-am',{confusable_retest_ids:['g']}],['2026-12-29-pm',{confusable_retest_ids:['future']}]])fs.writeFileSync(path.join(root,'data/daily',name+'.json'),JSON.stringify(value));
  const {scanRecentConfusableHistory}=require('./rank-confusable-pairs');
  const am=scanRecentConfusableHistory(root,'2026-12-29',30,'am'),pm=scanRecentConfusableHistory(root,'2026-12-29',30,'pm');
  assert.equal(am.retested.has('g'),false);assert.equal(pm.retested.get('g'),'2026-12-29');assert.equal(pm.retested.has('future'),false);
 } finally{fs.rmSync(root,{recursive:true,force:true})}
});
test('B3: Validator rejects retired output on 2026-12-28+ AM and accepts both clean skip and 3-word confusable_pair', () => {
  const baseAm = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/2026-12-26-am.json'), 'utf8'));
  const withRetiredOutput = JSON.parse(JSON.stringify(baseAm));
  withRetiredOutput.date = '2026-12-28';
  const res1 = validate({
    lesson: withRetiredOutput,
    expectedDate: '2026-12-28',
    expectedSession: 'am',
    rules,
    runtime,
    index: dailyIndex,
    reviewHistory: [],
    reviewPhase,
  });
  assert.ok(res1.errors.some(e => e.code === 'PHASE_AM_OUTPUT_RETIRED'), 'must reject output on 2026-12-28+ AM');

  const cleanSkip = JSON.parse(JSON.stringify(withRetiredOutput));
  delete cleanSkip.output;
  const res2 = validate({
    lesson: cleanSkip,
    expectedDate: '2026-12-28',
    expectedSession: 'am',
    rules,
    runtime,
    index: dailyIndex,
    reviewHistory: [],
    reviewPhase,
  });
  assert.strictEqual(res2.errors.some(e => e.code === 'PHASE_AM_OUTPUT_RETIRED' || e.code === 'AM_OUTPUT'), false, 'clean skip without confusable_pair has no output error');

  const with3 = JSON.parse(JSON.stringify(cleanSkip));
  with3.confusable_pair = {
    pair_id: 'same_root:berkurang__kekurangan__mengurangi',
    relation_type: 'same_root',
    mode: 'first',
    words: [
      { word: 'berkurang', cn: '减少（自动）', core: '数量自己变少' },
      { word: 'mengurangi', cn: '主动减少', core: '人为把某物减掉' },
      { word: 'kekurangan', cn: '缺少、不足', core: '不够用' },
    ],
    examples: [
      { word: 'berkurang', id: 'Stok kopi mulai berkurang.', cn: '咖啡库存开始变少了。' },
      { word: 'mengurangi', id: 'Saya mengurangi gula hari ini.', cn: '我今天少放了糖。' },
      { word: 'kekurangan', id: 'Kami kekurangan gelas bersih.', cn: '我们缺干净杯子。' },
    ],
    memory_tip: '自己变少 berkurang，主动减 mengurangi，不够用 kekurangan。',
    checks: [
      { question: 'Dokter minta saya ___ gula.', options: ['berkurang', 'mengurangi', 'kekurangan'], answer_index: 1, target: 'mengurangi', explain: '主动减少糖分用 mengurangi。' },
      { question: 'Toko kami sedang ___ karyawan.', options: ['berkurang', 'mengurangi', 'kekurangan'], answer_index: 2, target: 'kekurangan', explain: '缺少员工用 kekurangan。' },
    ],
  };
  const res3 = validate({
    lesson: with3,
    expectedDate: '2026-12-28',
    expectedSession: 'am',
    rules,
    runtime,
    index: dailyIndex,
    reviewHistory: [],
    reviewPhase,
  });
  assert.strictEqual(res3.errors.some(e => e.code === 'AM_CONFUSABLE_INVALID'), false, 'valid 3-word confusable_pair passes');

  const badCp = JSON.parse(JSON.stringify(with3));
  badCp.confusable_pair.checks = [badCp.confusable_pair.checks[0]];
  const res4 = validate({
    lesson: badCp,
    expectedDate: '2026-12-28',
    expectedSession: 'am',
    rules,
    runtime,
    index: dailyIndex,
    reviewHistory: [],
    reviewPhase,
  });
  assert.ok(res4.errors.some(e => e.code === 'AM_CONFUSABLE_INVALID'), 'confusable_pair with < 2 checks fails');
  const run = lesson => validate({lesson,expectedDate:'2026-12-28',expectedSession:'am',rules,runtime,index:dailyIndex,reviewHistory:[],reviewPhase});
  const nullPair=JSON.parse(JSON.stringify(cleanSkip));nullPair.confusable_pair=null;
  assert.ok(run(nullPair).errors.some(e=>e.code==='AM_CONFUSABLE_INVALID'),'null is not clean omission');
  const duplicate=JSON.parse(JSON.stringify(with3));
  duplicate.review_cards.contrasts=[{items:[{id:'berkurang',cn:'减少'},{id:'mengurangi',cn:'减掉'}],note:'重复'}];
  assert.ok(run(duplicate).errors.some(e=>e.code==='AM_CONFUSABLE_REVIEW_DUPLICATE'),'same teaching must not be repeated in review cards');
  const wrongTarget=JSON.parse(JSON.stringify(with3));wrongTarget.confusable_pair.checks[0].target='kekurangan';
  assert.ok(run(wrongTarget).errors.some(e=>e.code==='AM_CONFUSABLE_INVALID'),'target must match actual correct option');
  const unrelated=JSON.parse(JSON.stringify(with3));unrelated.confusable_pair.examples[0].id='Saya pergi ke pasar.';
  assert.ok(run(unrelated).errors.some(e=>e.code==='AM_CONFUSABLE_INVALID'),'unrelated examples must fail');
  const sameWord=JSON.parse(JSON.stringify(cleanSkip));sameWord.review_cards.contrasts=[{items:[{id:'berkurang',cn:'减少'},{id:'berkurang',cn:'减少'}],note:'重复'}];
  assert.ok(run(sameWord).errors.some(e=>e.code==='AM_REVIEW_CARDS_INVALID'),'same-word contrast must fail');
  const context={ok:true,candidates:[{id:with3.confusable_pair.pair_id,type:'same_root',mode:'first',words:with3.confusable_pair.words.map(x=>x.word)}],retest_due:[{id:'due',words:['berkurang','mengurangi']}]};
  const gate=l=>validate({lesson:l,expectedDate:'2026-12-28',expectedSession:'am',rules,runtime,index:dailyIndex,reviewHistory:[],reviewPhase,confusableContext:context});
  assert.ok(!gate(with3).errors.some(e=>e.code==='CONFUSABLE_ID_INVALID'));
  const wrongId=JSON.parse(JSON.stringify(with3));wrongId.confusable_pair.pair_id='fake';
  assert.ok(gate(wrongId).errors.some(e=>e.code==='CONFUSABLE_ID_INVALID'));
  delete wrongId.confusable_pair.pair_id;assert.ok(gate(wrongId).errors.some(e=>e.code==='CONFUSABLE_ID_INVALID'));
  const fakeRetest=JSON.parse(JSON.stringify(cleanSkip));fakeRetest.confusable_retest_ids=['due'];
  assert.ok(gate(fakeRetest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'));
  fakeRetest.quiz[0]={question:'Saya ingin ___ gula.',target:'mengurangi',options:['mengurangi','berkurang','memasak','membeli'],answer_index:2,explain:'berkurang 与 mengurangi 的区别'};
  assert.ok(gate(fakeRetest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'),'metadata cannot fabricate a retest');
  fakeRetest.quiz[0].answer_index=0;
  assert.ok(!gate(fakeRetest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'));
  fakeRetest.confusable_retest_ids=['fake'];assert.ok(gate(fakeRetest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'));
  const duplicateRecall=JSON.parse(JSON.stringify(cleanSkip));
  duplicateRecall.review_cards.recall[1]=duplicateRecall.review_cards.recall[0];
  assert.ok(run(duplicateRecall).errors.some(e=>e.code==='AM_REVIEW_CARDS_INVALID'&&e.detail.includes('distinct')),'duplicate recall words do not count as separate words');


});

test('B4: PM 2026-12-28+ enforces learner-role usage of shared AM pattern and accepts hints-only rewrite', () => {
  const am26 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/2026-12-26-am.json'), 'utf8'));
  const pm26 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/2026-12-26-pm.json'), 'utf8'));
  const pm28 = JSON.parse(JSON.stringify(pm26));
  pm28.date = '2026-12-28';
  if (Array.isArray(pm28.rewrite) && pm28.rewrite[0]) {
    delete pm28.rewrite[0].frame;
    pm28.rewrite[0].prompt_id = 'Maaf ya, aku kayaknya nggak bisa datang hari ini.';
    pm28.rewrite[0].hints = ['nggak apa-apa', 'atur waktu lagi'];
  }
  const role = pm28.dialogue && pm28.dialogue.practice && pm28.dialogue.practice.role;
  const badPm = JSON.parse(JSON.stringify(pm28));
  if (role) {
    badPm.dialogue.lines = badPm.dialogue.lines.map(l => l.speaker === role ? Object.assign({}, l, { id: 'Baik, nanti saya cek dulu.' }) : l);
    badPm.dialogue.practice.lines = badPm.dialogue.practice.lines.map(l => l.speaker === role ? Object.assign({}, l, { id: 'Baik, nanti saya cek dulu.' }) : l);
    badPm.rewrite = badPm.rewrite.map(r => Object.assign({}, r, { reference_answer: 'Baik, nanti saya cek dulu.' }));
  }
  const resBad = validate({
    lesson: badPm,
    expectedDate: '2026-12-28',
    expectedSession: 'pm',
    sameDayAm: am26,
    rules,
    runtime,
    index: dailyIndex,
    reviewHistory: [],
    reviewPhase,
  });
  assert.ok(resBad.errors.some(e => e.code === 'PHASE_PM_LEARNER_PATTERN'), 'must fail when learner role never speaks shared AM pattern');
  assert.strictEqual(resBad.errors.some(e => e.code === 'PHASE_PM_SLIM_REWRITE'), false, 'hints-only rewrite accepted on 2026-12-28+');
  const retest=JSON.parse(JSON.stringify(pm28));
  retest.confusable_retest_ids=['first','second'];
  const ctx={ok:true,candidates:[],retest_due:[{id:'first',words:['minat','niat']},{id:'second',words:['minat','minta']}]};
  const gate=l=>validate({lesson:l,expectedDate:'2026-12-28',expectedSession:'pm',sameDayAm:am26,rules,runtime,index:dailyIndex,reviewHistory:[],reviewPhase,confusableContext:ctx});
  retest.daily_test.questions[0]={type:'choice',prompt:'Apa kata yang tepat?',options:['minat','niat','minta'],answer_index:0,explain:'minat 与 niat、minta 不同'};
  assert.ok(gate(retest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'),'one quiz cannot count for two pairs');
  retest.daily_test.questions[1]={type:'choice',prompt:'Apa kata yang tepat?',options:['minat','minta','niat'],answer_index:1,explain:'minta 与 minat 不同'};
  assert.ok(!gate(retest).errors.some(e=>e.code==='CONFUSABLE_RETEST_INVALID'),'two genuine quiz slots count');

});

test('A4: Unified status rules — excluded allowed only as high-value contrast with >=1 active word, never triggers retest/wrong', () => {
  const mockIndex = {
    generated_at: '2026-12-27T00:00:00Z',
    word_status: {
      minat: { s: 't', wc: 1, lw: '2026-12-25' },
      minta: { s: 'e', wc: 9, lw: '2026-12-26' },
      dahaga: { s: 't' },
      haus: { s: 'e' },
      m1: { s: 'm', wc: 5, lw: '2026-12-26' },
      e1: { s: 'e', wc: 5, lw: '2026-12-26' },
    },
    groups: [
      { id: 'g_ex_high', words: ['minat', 'minta'], type: 'look_sound', core_diff: '兴趣 vs 请求', value: 5 },
      { id: 'g_ex_low', words: ['dahaga', 'haus'], type: 'near_synonym', core_diff: '口渴', value: 3 },
      { id: 'g_no_active', words: ['m1', 'e1'], type: 'look_sound', core_diff: 'all non-active', value: 5 },
    ],
  };
  const ranked = rankConfusablePairs({
    date: '2026-12-28',
    index: mockIndex,
    runtime: { new_pool: [], focus_pool: [], listening_focus_pool: [], review_pool: [] },
    history: { explained: new Map(), retested: new Map() },
  });
  const ids = ranked.candidates.map(c => c.id);
  assert.ok(ids.includes('g_ex_high'), 'active + excluded with value>=4 is allowed as contrast');
  assert.ok(!ids.includes('g_ex_low'), 'active + excluded with value<4 is filtered out');
  assert.ok(!ids.includes('g_no_active'), 'mastered + excluded with 0 active words is rejected');
  const high = ranked.candidates.find(c => c.id === 'g_ex_high');
  assert.strictEqual(high.excluded_contrast, true);
  assert.strictEqual(high.max_wrong_count, 1, 'excluded partner wrong_count must not inflate group wrong count');
});

test('A5: Index status_refresh updates word_status when mastery/wrong_count/last_wrong change without vocabFingerprint change', () => {
  const os = require('os');
  const tmpIdx = path.join(os.tmpdir(), 'confusable-status-refresh-' + Date.now() + '.json');
  const first = buildIndex({ root: ROOT, outPath: tmpIdx, force: true, today: '2026-12-28' });
  assert.strictEqual(first.changed, true);
  const loaded = JSON.parse(fs.readFileSync(tmpIdx, 'utf8'));
  const sampleW = Object.keys(loaded.word_status)[0];
  loaded.word_status[sampleW].wc = 999;
  fs.writeFileSync(tmpIdx, JSON.stringify(loaded));
  const second = buildIndex({ root: ROOT, outPath: tmpIdx, force: false, today: '2026-12-28' });
  assert.strictEqual(second.changed, true);
  assert.strictEqual(second.mode, 'status_refresh');
  assert.notStrictEqual(second.index.word_status[sampleW].wc, 999);
  const third = buildIndex({ root: ROOT, outPath: tmpIdx, force: false, today: '2026-12-28' });
  assert.strictEqual(third.changed, false);
  assert.strictEqual(third.mode, 'noop_up_to_date');
  fs.rmSync(tmpIdx, { force: true });
});

console.log(`\nConfusable system tests: ${passed} passed`);
if (process.exitCode) process.exit(process.exitCode);
