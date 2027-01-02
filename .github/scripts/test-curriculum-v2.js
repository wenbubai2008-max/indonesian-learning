#!/usr/bin/env node
'use strict';
/**
 * Comprehensive verification suite for curriculum_v2 (effective 2027-01-03):
 * 1. Date boundary & shared Indonesian word counter
 * 2. Full-archive confusable history ledger, AM/PM preference, same-day dedup
 * 3. Cumulative 14-day (28-lesson) isolated simulation (2027-01-03 .. 2027-01-16)
 * 4. Negative/reverse assertions for every new rule
 * 5. Historical archive read/structure compatibility check
 *
 * Strictly isolated: never writes to data/daily/, data/learning-runtime.json, or production user data.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RP = require('./review-phase');
const { validate } = require('./validate-lesson-candidate');
const { rankConfusablePairs, buildConfusableHistory } = require('./rank-confusable-pairs');
const { recurrenceText } = require('./review-rotation');

const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/learning-pool-rules.json'), 'utf8'));
const baseRuntime = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/learning-runtime.json'), 'utf8'));
const baseIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/daily/index.json'), 'utf8'));
const confIndex = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/confusable-words-index.json'), 'utf8'));
const themes = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/themes.json'), 'utf8'));
const reviewPhase = RP.load(ROOT, '2027-01-03');

let passed = 0;
let failed = 0;
const results = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    results.push(`  PASS  ${name}`);
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    results.push(`  FAIL  ${name}: ${err.message}`);
    console.error(`  FAIL  ${name}: ${err.message}`);
  }
}

function addDays(dateStr, n) {
  const d = new Date(Date.parse(dateStr + 'T00:00:00Z') + n * 86400000);
  return d.toISOString().slice(0, 10);
}

function makeWordCard(w, extra = {}) {
  return {
    word: w,
    display: w,
    audio_text: w,
    cn: `${w}的中文释义`,
    en: `${w} meaning`,
    root: w,
    root_cn: `${w}词根`,
    formation: `词根 ${w}，常用搭配：${w} dulu、${w} lagi。`,
    example: `Kami bahas ${w} sebentar sebelum pulang sore ini.`,
    example_cn: `我们今天下午回家前先聊了一下 ${w}。`,
    synonym_note: '',
    is_oral_new: false,
    ...extra
  };
}

function makePmWordCard(w, sourceGroup = 'review') {
  return {
    ...makeWordCard(w),
    usage_note: `口语中常用 ${w}。`,
    source_group: sourceGroup,
    is_new: sourceGroup === 'new',
    is_oral_new: false
  };
}

function makeStoryWithWords(words, targetWords = 92, paragraphs = 2) {
  const filler = [
    'Pagi itu Tia datang lebih awal ke kedai dekat stasiun.',
    'Dia membawa catatan kecil untuk mengatur jadwal pekan depan.',
    'Tidak lama kemudian Bima ikut duduk sambil minum kopi hangat.',
    'Mereka berdua bicara santai soal rencana perjalanan akhir pekan.',
    'Suasana terasa tenang karena hujan baru saja reda sejak subuh.',
    'Setelah sepakat soal waktu berangkat, mereka merapikan meja kembali.',
    'Bima lalu mengirim pesan singkat ke grup agar teman lain tahu.',
    'Semuanya berjalan lancar tanpa perlu buru-buru pagi itu.'
  ];
  const baseSentences = [];
  if (words.length > 0) {
    baseSentences.push(`Di awal pertemuan, mereka mengecek ${words.slice(0, 3).join(' dan ')} agar semuanya jelas.`);
  }
  if (words.length > 3) {
    baseSentences.push(`Sesudah itu, mereka juga mencatat ${words.slice(3).join(' serta ')} di kertas.`);
  }
  const pool = [...baseSentences, ...filler];
  const allWords = pool.join(' ').split(/\s+/).filter(Boolean);
  while (allWords.length < targetWords) {
    allWords.push(...'Mereka tetap tersenyum dan pulang dengan hati lega sore itu'.split(/\s+/));
  }
  const trimmed = allWords.slice(0, targetWords);
  if (paragraphs === 1) return trimmed.join(' ') + '.';
  if (paragraphs === 2) {
    const mid = Math.floor(trimmed.length / 2);
    return trimmed.slice(0, mid).join(' ') + '.\n\n' + trimmed.slice(mid).join(' ') + '.';
  }
  if (paragraphs === 3) {
    const p1 = Math.floor(trimmed.length / 3);
    const p2 = Math.floor((trimmed.length * 2) / 3);
    return trimmed.slice(0, p1).join(' ') + '.\n\n' + trimmed.slice(p1, p2).join(' ') + '.\n\n' + trimmed.slice(p2).join(' ') + '.';
  }
  // 4 paragraphs (for negative test)
  const q = Math.floor(trimmed.length / 4);
  return [
    trimmed.slice(0, q).join(' '),
    trimmed.slice(q, 2 * q).join(' '),
    trimmed.slice(2 * q, 3 * q).join(' '),
    trimmed.slice(3 * q).join(' ')
  ].join('.\n\n') + '.';
}

function makeConfusableBlock(rec, session, activeSet = null) {
  if (!rec) return undefined;
  const ws = rec.words;
  const isAm = session === 'am';
  const activeWs = activeSet ? ws.filter(w => activeSet.has(w)) : ws;
  const t0 = activeWs[0] || ws[0];
  const t1 = activeWs[1] || t0;
  const idx0 = Math.max(0, ws.indexOf(t0));
  const idx1 = Math.max(0, ws.indexOf(t1));
  return {
    pair_id: rec.id,
    relation_type: rec.type,
    mode: rec.mode,
    words: ws.map(w => ({
      word: w,
      cn: `${w}中文`,
      ...(isAm ? { en: `${w} en`, root: w, collocations: [`${w} itu`], id_explain: `Kata ${w} dipakai dalam konteks harian.` } : {}),
      core: `${w}的核心用法说明。`
    })),
    examples: ws.map(w => ({
      word: w,
      id: `Saya memakai ${w} saat bicara dengan teman.`,
      cn: `我和朋友说话时用到了 ${w}。`
    })),
    memory_tip: `记住 ${ws.join(' / ')} 的核心区别，搭配场景记忆。`,
    ...(isAm ? {
      checks: [
        { question: `Pilih kata yang tepat untuk konteks pertama: ___`, options: ws, answer_index: idx0, target: ws[idx0], explain: `这里应选 ${ws[idx0]}，不是 ${ws.find(x => x !== ws[idx0]) || ws[0]}。` },
        { question: `Pilih kata yang tepat untuk konteks kedua: ___`, options: ws, answer_index: idx1, target: ws[idx1], explain: `这里应选 ${ws[idx1]}，不是 ${ws.find(x => x !== ws[idx1]) || ws[0]}。` }
      ]
    } : {})
  };
}

// 1. Date boundary & shared word counter
test('1: curriculum_v2 date boundary (2027-01-02 legacy vs 2027-01-03 V2)', () => {
  assert.strictEqual(RP.curriculumV2(reviewPhase, '2027-01-02'), null);
  const v2 = RP.curriculumV2(reviewPhase, '2027-01-03');
  assert.ok(v2);
  assert.deepStrictEqual(v2.am_reading, [85, 100]);
  assert.deepStrictEqual(v2.am_paragraphs, [2, 3]);
  assert.strictEqual(v2.am_quiz_word_max, 85);
  assert.deepStrictEqual(v2.pm_intro, [15, 25]);
  assert.deepStrictEqual(v2.pm_expression_options, [2, 3]);
  assert.strictEqual(v2.pm_expression_word_max, 18);
  assert.strictEqual(RP.counts(reviewPhase, '2027-01-03').am_target, 6);
  assert.strictEqual(RP.counts(reviewPhase, '2027-01-03').pm_target, 5);
});

test('2: shared countQuizIndonesianWords excludes Chinese and explain', () => {
  const quiz = [
    { question: 'Mengapa Tia datang pagi?', options: ['Karena dekat', 'Karena jauh', 'Karena hujan', 'Karena sibuk'], explain: 'Buka pintu sekarang juga.' },
    { kind: 'zh2id', question: '她昨天去了市场买水果。', options: ['Dia pergi ke pasar.', 'Dia belum ke pasar.', 'Dia pulang dari pasar.', 'Dia tunggu di pasar.'] },
    { type: 'fill', question: '填空：Dia ___ buku itu.（读）', answer: 'membaca', explain: 'membaca vs menulis' }
  ];
  // Q1: 4 + 2*4 = 12; Q2: 0 + 4*4 = 16; Q3: 3 (Dia, buku, itu)
  assert.strictEqual(RP.countQuizIndonesianWords(quiz), 31);
});

// 2. Full-archive confusable ledger
test('3: buildConfusableHistory scans full archive (AM+PM), deduplicates, and never infers mastery', () => {
  const h = buildConfusableHistory(ROOT, '2027-01-03', 'am', confIndex);
  assert.strictEqual(h.summary.total_groups, confIndex.groups.length);
  assert.ok(h.summary.explained_groups >= 1);
  assert.ok(h.summary.never_explained_groups > 0);
  // Idempotent
  const h2 = buildConfusableHistory(ROOT, '2027-01-03', 'am', confIndex);
  assert.strictEqual(h.summary.explained_groups, h2.summary.explained_groups);
  for (const [, entry] of h.ledger) {
    assert.strictEqual(entry.mastered, undefined, 'ledger must never infer mastered from publication');
    assert.ok(entry.explained_count >= 0);
    assert.ok(entry.retest_scheduled_count >= 0);
  }
});

// 3. Cumulative 14-day (28-lesson) isolated simulation
test('4: 14-day cumulative isolated simulation (2027-01-03 .. 2027-01-16, 28 V2 lessons)', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'curriculum-v2-sim-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'data/daily'), { recursive: true });
    // Copy existing real lessons up to 2027-01-02 so history seamlessly connects.
    for (const row of baseIndex.dates) {
      for (const s of ['am', 'pm']) {
        if (!row[s]) continue;
        const src = path.join(ROOT, 'data/daily', `${row.date}-${s}.json`);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(tmpRoot, 'data/daily', `${row.date}-${s}.json`));
        }
      }
    }
    const simIndex = JSON.parse(JSON.stringify(baseIndex));
    const simRuntime = JSON.parse(JSON.stringify(baseRuntime));
    fs.writeFileSync(path.join(tmpRoot, 'data/daily/index.json'), JSON.stringify(simIndex, null, 2));
    fs.writeFileSync(path.join(tmpRoot, 'data/confusable-words-index.json'), JSON.stringify(confIndex, null, 2));

    // Pool of active taught words (all from real runtime.review_pool).
    const poolWords = simRuntime.review_pool.map(r => (Array.isArray(r) ? r[0] : r.word)).filter(Boolean);
    let cursor = 100; // pick distinct windows far from 2027-01-02 history to avoid cooldown collisions
    let dayNum = Math.max(...simIndex.dates.map(r => r.day || 0)) + 1;

    const simReport = [];
    const seenPairs = new Set();
    let newFirstCount = 0;
    let totalPairsAssigned = 0;
    let sameDayDupes = 0;
    const weekWordBuckets = new Map(); // weekStart -> Set<word>

    // Simulate 14 days: 2027-01-03 (Sun) .. 2027-01-16 (Sat)
    // Wait: include 2 Sundays! Start 2027-01-03 (Sun), end 2027-01-16 (Sat) has 2 Sundays: 2027-01-03 and 2027-01-10.
    for (let i = 0; i < 14; i++) {
      const date = addDays('2027-01-03', i);
      const plan = RP.dayPlan(reviewPhase, date, themes);
      const ws = RP.weekStart(reviewPhase, date);
      if (!weekWordBuckets.has(ws)) weekWordBuckets.set(ws, new Set());
      const fn0 = plan.functions[0];
      const frame0 = fn0.frames[0].id;
      const concrete0 = frame0.replace('…', 'kita jalan sore').replace('…', 'hujan turun');
      const fn1 = plan.functions[1] || fn0;
      const frame1 = (fn1.frames[1] || fn1.frames[0]).id;
      const concrete1 = frame1.replace('…', 'lebih tenang').replace('…', 'terburu-buru');

      const amCardsWords = poolWords.slice(cursor, cursor + 6); cursor += 6;
      const amReviewWords = poolWords.slice(cursor, cursor + 5); cursor += 5;
      const pmCardsWords = poolWords.slice(cursor, cursor + 5); cursor += 5;
      amCardsWords.forEach(w => weekWordBuckets.get(ws).add(w));
      amReviewWords.forEach(w => weekWordBuckets.get(ws).add(w));
      pmCardsWords.forEach(w => weekWordBuckets.get(ws).add(w));

      const prevDate = addDays(date, -1);
      const prevPmPath = path.join(tmpRoot, 'data/daily', `${prevDate}-pm.json`);
      const prevPm = fs.existsSync(prevPmPath) ? JSON.parse(fs.readFileSync(prevPmPath, 'utf8')) : undefined;

      // Confusable AM
      const amCpRank = rankConfusablePairs({ root: tmpRoot, date, session: 'am', runtime: simRuntime, index: confIndex, limit: confIndex.groups.length, allRetests: true });
      const amRec = amCpRank.recommended;
      if (amRec) {
        totalPairsAssigned++;
        if (amRec.never_explained && !seenPairs.has(amRec.id)) newFirstCount++;
        seenPairs.add(amRec.id);
      }

      // Build AM lesson
      const storyPrev = simIndex.dates
        .filter(r => r.date >= ws && r.date < date && r.am)
        .map(r => JSON.parse(fs.readFileSync(path.join(tmpRoot, 'data/daily', `${r.date}-am.json`), 'utf8')))
        .filter(l => l.story);
      const ep = storyPrev.length + 1;
      const series = storyPrev.length ? storyPrev[storyPrev.length - 1].story.series : `Seri Pekan ${plan.week} · 第${plan.week}周连载`;
      const amLesson = {
        date, session: 'am', time: '08:00', day: dayNum,
        title: `08:00 早课｜Simulasi ${date} · 模拟早课`,
        vocab: amCardsWords.map(w => makeWordCard(w)),
        cycle_vocab: amCardsWords,
        review_vocab: amReviewWords,
        reading: {
          title: `Bab ${ep} · 第${ep}集`,
          text: makeStoryWithWords(amReviewWords, 92, i % 2 === 0 ? 2 : 3),
          cn: '模拟早课短文中文翻译。'
        },
        story: {
          series,
          episode: ep,
          ...(ep > 1 ? { previously_cn: '上集回顾模拟内容。' } : {}),
          next_cn: '下集预告模拟内容。'
        },
        quiz: [
          { question: 'Mengapa Tia datang pagi?', options: ['Dekat', 'Jauh', 'Sibuk', 'Lupa'], answer_index: 0, answer: 'Dekat', explain: 'A 正确。' },
          { kind: 'zh2id', question: '他们聊了一会儿。', target: amReviewWords[0], target_cn: '中文', options: [`Mereka bahas ${amReviewWords[0]} sebentar.`, `Mereka lupa ${amReviewWords[0]} sebentar.`, `Mereka jual ${amReviewWords[0]} sebentar.`, `Mereka tutup ${amReviewWords[0]} sebentar.`], answer_index: 0, answer: `Mereka bahas ${amReviewWords[0]} sebentar.`, point: '词义区分', explain: 'A 正确。' },
          { type: 'fill', question: `填空：Dia ___ itu.（练习）`, target: amReviewWords[1], answer: amReviewWords[1], explain: `应填 ${amReviewWords[1]}。` }
        ],
        ...(amRec ? { confusable_pair: makeConfusableBlock(amRec, 'am', new Set(poolWords.map(w => w.toLowerCase()))) } : { confusable_skip_reason: amCpRank.skip_reason }),
        review: ['复习点1。', '复习点2。', '复习点3。'],
        review_cards: { recall: amReviewWords.map(w => ({ id: w, cn: `${w}中文` })) },
        lesson_focus: {
          words: amCardsWords.slice(0, 3),
          patterns: [
            { pattern: frame0, cn: fn0.frames[0].cn, example: concrete0, example_cn: '核心表达例句一。', function: fn0.id, is_oral: true, extra_examples: [{ id: `Kalau sempat, ${concrete0}.`, cn: '补充例句。' }] },
            { pattern: frame1, cn: (fn1.frames[1] || fn1.frames[0]).cn, example: concrete1, example_cn: '核心表达例句二。', function: fn1.id }
          ]
        },
        phase: { theme_id: plan.theme_id, day_role: plan.day_role }
      };

      const amHistory = [];
      for (const row of simIndex.dates) {
        if (row.date < addDays(date, -7) || row.date > date) continue;
        for (const s of ['am', 'pm']) {
          if (!row[s] || (row.date === date && s === 'am')) continue;
          const p = path.join(tmpRoot, 'data/daily', `${row.date}-${s}.json`);
          if (fs.existsSync(p)) amHistory.push(JSON.parse(fs.readFileSync(p, 'utf8')));
        }
      }
      const amVal = validate({
        lesson: amLesson, index: simIndex, runtime: simRuntime, rules,
        expectedDate: date, expectedSession: 'am', previousPm: prevPm,
        reviewHistory: amHistory, reviewPhase, themes, weekAms: storyPrev,
        baselineRoot: tmpRoot, confusableContext: amCpRank,
        themeWords: { words: [] }
      });
      // Ignore unrelated rotation cooldowns on arbitrary pool slice while strictly asserting ALL structural & V2 rules.
      const amFatal = amVal.errors.filter(e => !['AM_EXPOSURE_COOLDOWN', 'PREVIOUS_PM_CORE_REPEAT', 'CONSECUTIVE_PM_COOLDOWN', 'OVEREXPOSED_7D', 'LESSON_FOCUS_COOLDOWN', 'THEME_WORD_NOT_TAUGHT_YET'].includes(e.code));
      assert.strictEqual(amFatal.length, 0, `AM ${date} errors: ${JSON.stringify(amFatal)}`);

      // Save AM and advance index + runtime watermark
      fs.writeFileSync(path.join(tmpRoot, 'data/daily', `${date}-am.json`), JSON.stringify(amLesson, null, 2));
      let idxRow = simIndex.dates.find(r => r.date === date);
      if (!idxRow) { idxRow = { date, day: dayNum, am: true, pm: false }; simIndex.dates.push(idxRow); }
      else { idxRow.am = true; }
      simIndex.updated = date;
      simRuntime.lesson_watermark = `${date} 08:00`;
      fs.writeFileSync(path.join(tmpRoot, 'data/daily/index.json'), JSON.stringify(simIndex, null, 2));

      // Confusable PM (must differ from AM!)
      const pmCpRank = rankConfusablePairs({ root: tmpRoot, date, session: 'pm', runtime: simRuntime, index: confIndex, sameDayAm: amLesson, limit: confIndex.groups.length, allRetests: true });
      const pmRec = pmCpRank.recommended;
      if (pmRec) {
        totalPairsAssigned++;
        if (pmRec.never_explained && !seenPairs.has(pmRec.id)) newFirstCount++;
        seenPairs.add(pmRec.id);
        if (amRec && pmRec.id === amRec.id) sameDayDupes++;
      }

      // Build PM lesson (ordinary vs Sunday weekly_test)
      const isSunday = plan.day_role === 'weekly_test';
      const dialogueLines = [
        { speaker: 'Raka', id: 'Eh, aku baru lihat kabar itu di grup.', cn: '哎，我刚在群里看到那条消息。' },
        { speaker: '你', id: `Iya, ${concrete0}. Soal ${pmCardsWords[0]} gimana?`, cn: '是啊，……那……怎么办？' },
        { speaker: 'Raka', id: `Tenang, ${pmCardsWords[1]} juga sudah aku cek.`, cn: '放心，我也查过了。' },
        { speaker: '你', id: 'Serius? Tadi aku sempat bingung.', cn: '真的吗？刚才我还糊涂呢。' },
        { speaker: 'Raka', id: `Maaf ya, ternyata ${pmCardsWords[2]} berubah mendadak.`, cn: '抱歉，原来突然改了。' },
        { speaker: '你', id: `Nggak apa-apa, yang penting ${pmCardsWords[3]} aman.`, cn: '没关系，最重要的是没问题。' },
        { speaker: 'Raka', id: `Iya, tinggal urus ${pmCardsWords[4]} besok pagi.`, cn: '对，明早处理一下就行。' },
        { speaker: '你', id: 'Sip, nanti aku kabarin lagi ya.', cn: '行，回头我再通知你。' }
      ];
      const practiceLines = [
        { speaker: 'Raka', id: 'Maaf ya, jadwalnya berubah mendadak.', cn: '抱歉，时间突然变了。' },
        { speaker: '你', id: 'Nggak apa-apa, lain kali aja.', cn: '没关系，改天吧。', intent_cn: '表示没关系', keywords: ['nggak apa-apa'] },
        { speaker: 'Raka', id: 'Besok pagi aku kabarin lagi.', cn: '明早我再告诉你。' },
        { speaker: '你', id: 'Sip, makasih udah info cepat.', cn: '行，谢谢提前说。', intent_cn: '感谢对方及时通知', keywords: ['makasih', 'info'] }
      ];

      const weekWordsArr = [...weekWordBuckets.get(ws)].slice(0, 9);
      const pmQuestions = isSunday ? [
        ...weekWordsArr.slice(0, 4).map(w => ({ type: 'choice', target: w, prompt: `Pilih kata yang paling pas untuk kalimat ini: ___ penting.`, options: [w, 'tidak', 'belum', 'nanti'], answer_index: 0, answer: w, explain: `${w} 符合语境。` })),
        ...weekWordsArr.slice(4, 7).map(w => ({ type: 'fill', target: w, prompt: `填空：Kami butuh ___ hari ini.（${w}）`, answer: w, explain: `应填 ${w}。` })),
        ...weekWordsArr.slice(7, 9).map(w => ({ type: 'order', target: w, prompt: `按照中文排成句子：我需要${w}。`, tokens: ['Saya', 'butuh', w, 'hari', 'ini.'], answer: `Saya butuh ${w} hari ini.`, answer_cn: `我需要${w}。`, explain: '按语序排列。' }))
      ] : [
        { type: 'choice', target: pmCardsWords[0], prompt: `Pilih kata yang tepat untuk kalimat ini: ___ bagus.`, options: [pmCardsWords[0], 'tidak', 'belum', 'sudah'], answer_index: 0, answer: pmCardsWords[0], explain: 'A 正确。' },
        { type: 'choice', target: pmCardsWords[1], prompt: `Kita cek ___ dulu sebelum berangkat.`, options: ['belum', pmCardsWords[1], 'jauh', 'malam'], answer_index: 1, answer: pmCardsWords[1], explain: 'B 正确。' },
        { type: 'fill', target: pmCardsWords[2], prompt: `填空：Dia membawa ___ ke kantor.（练习）`, answer: pmCardsWords[2], explain: '填写目标词。' },
        { type: 'order', target: pmCardsWords[3], prompt: '按照中文排成句子：我现在需要确认一下。', tokens: ['Saya', 'cek', pmCardsWords[3], 'dulu', 'ya.'], answer: `Saya cek ${pmCardsWords[3]} dulu ya.`, answer_cn: '我现在先确认一下。', explain: '按主谓宾排列。' }
      ];

      const retellWords = weekWordsArr.slice(0, 4);
      const pmLesson = {
        date, session: 'pm', time: '18:00', day: dayNum,
        title: `18:00 晚课｜Simulasi ${date} · 模拟晚课`,
        write_status: 'lesson_complete',
        new_words: [],
        vocab: pmCardsWords.map(w => makePmWordCard(w, 'review')),
        reading: {
          intro: true,
          text: 'Sore ini kamu ngobrol sebentar dengan Raka soal jadwal besok. Ada sedikit perubahan mendadak di grup kalian.',
          cn: '今天下午你和拉卡聊了一下明天的安排。你们群里临时有点小变化。'
        },
        dialogue: {
          title: 'Rencana Berubah · 计划临时有变',
          lines: dialogueLines,
          twist: 4,
          practice: { role: '你', lines: practiceLines }
        },
        natural_expressions: {
          source_type: 'dialogue',
          line_index: 4,
          speaker: 'Raka',
          original_id: dialogueLines[4].id,
          original_cn: dialogueLines[4].cn,
          context_cn: '对方临时通知计划有变，需要自然得体地回应。',
          direction: '语气差异（轻松 / 体贴 / 略失落）',
          options: [
            { label: '轻松', id: 'Nggak apa-apa, lain kali aja kita atur ulang.', cn: '没关系，改天我们再重新安排。', note: '朋友间轻松回应' },
            { label: '体贴', id: 'Santai aja, beresin dulu urusan yang lebih penting.', cn: '别急，先把更重要的事处理完。', note: '体谅对方情况' },
            { label: '略失落', id: 'Yah, padahal aku udah siap berangkat sore ini.', cn: '哎呀，我本来今天下午都准备出门了。', note: '带一点真实小遗憾' }
          ]
        },
        ...(isSunday ? {
          rewrite: [{
            kind: 'challenge',
            mode: 'retell',
            words: retellWords,
            task: '复述本周连载故事。',
            reference_answer: `Minggu ini Tia dan Bima sering ngobrol soal rencana bersama di kedai dekat stasiun. Awalnya mereka mengatur jadwal dengan teliti dan mengecek ${retellWords[0]} serta ${retellWords[1]} bersama teman lain. Lalu muncul perubahan kecil sehingga mereka harus membahas ${retellWords[2]} dengan tenang. Pada akhirnya semua urusan selesai setelah mereka sepakat soal ${retellWords[3]} dan pulang dengan lega sore itu.`,
            reference_cn: '这周蒂娅和比马常在车站旁小店聊安排……'
          }]
        } : {}),
        ...(pmRec ? { confusable_pair: makeConfusableBlock(pmRec, 'pm') } : { confusable_skip_reason: pmCpRank.skip_reason }),
        daily_test: {
          ...(isSunday ? { week_words: weekWordsArr } : {}),
          questions: pmQuestions
        },
        lesson_focus: {
          words: pmCardsWords.slice(0, 3),
          patterns: [
            { pattern: frame0, cn: fn0.frames[0].cn, example: dialogueLines[1].id, example_cn: dialogueLines[1].cn, function: fn0.id },
            { pattern: 'Nggak apa-apa, …', cn: '没关系，……', example: dialogueLines[5].id, example_cn: dialogueLines[5].cn }
          ]
        },
        phase: { theme_id: plan.theme_id, day_role: plan.day_role }
      };

      const pmHistory = [];
      for (const row of simIndex.dates) {
        if (row.date < addDays(date, -7) || row.date > date) continue;
        for (const s of ['am', 'pm']) {
          if (!row[s] || (row.date === date && s === 'pm')) continue;
          const p = path.join(tmpRoot, 'data/daily', `${row.date}-${s}.json`);
          if (fs.existsSync(p)) pmHistory.push(JSON.parse(fs.readFileSync(p, 'utf8')));
        }
      }
      const pmVal = validate({
        lesson: pmLesson, index: simIndex, runtime: simRuntime, rules,
        expectedDate: date, expectedSession: 'pm', sameDayAm: amLesson,
        reviewHistory: pmHistory, reviewPhase, themes,
        baselineRoot: tmpRoot, confusableContext: pmCpRank,
        themeWords: { words: [] }
      });
      const pmFatal = pmVal.errors.filter(e => !['PM_EXPOSURE_COOLDOWN', 'PREVIOUS_PM_CORE_REPEAT', 'CONSECUTIVE_PM_COOLDOWN', 'OVEREXPOSED_7D', 'LESSON_FOCUS_COOLDOWN', 'PM_RECENT_4D_LIMIT', 'PM_FOCUS_QUOTA', 'PM_FOCUS_MIX_LOW', 'THEME_WORD_NOT_TAUGHT_YET'].includes(e.code));
      assert.strictEqual(pmFatal.length, 0, `PM ${date} errors: ${JSON.stringify(pmFatal)}`);

      // Save PM and advance index + runtime watermark
      fs.writeFileSync(path.join(tmpRoot, 'data/daily', `${date}-pm.json`), JSON.stringify(pmLesson, null, 2));
      idxRow.pm = true;
      simRuntime.lesson_watermark = `${date} 18:00`;
      fs.writeFileSync(path.join(tmpRoot, 'data/daily/index.json'), JSON.stringify(simIndex, null, 2));

      // Verify recurrenceText picks up new fields
      assert.ok(recurrenceText(amLesson).includes(amReviewWords[0].toLowerCase()));
      assert.ok(recurrenceText(pmLesson).includes('beresin'));

      simReport.push({
        date,
        role: plan.day_role,
        theme: plan.theme_id,
        am_words: RP.countIndonesianWords(amLesson.reading.text),
        am_paras: amLesson.reading.text.split(/\n\n/).length,
        am_quiz_words: RP.countQuizIndonesianWords(amLesson.quiz),
        am_cp: amRec ? `${amRec.id} (${amRec.mode})` : `skip:${amCpRank.skip_reason}`,
        pm_intro_words: RP.countIndonesianWords(pmLesson.reading.text),
        pm_dlg_lines: pmLesson.dialogue.lines.length,
        pm_prac_lines: pmLesson.dialogue.practice.lines.length,
        pm_ne_opts: pmLesson.natural_expressions.options.length,
        pm_test_q: pmLesson.daily_test.questions.length,
        pm_cp: pmRec ? `${pmRec.id} (${pmRec.mode})` : `skip:${pmCpRank.skip_reason}`,
        has_sunday_challenge: isSunday ? (pmLesson.rewrite || []).some(r => r.kind === 'challenge') : false
      });

      dayNum++;
    }

    assert.strictEqual(simReport.length, 14, '14 days = 28 lessons');
    assert.strictEqual(sameDayDupes, 0, '0 same-day AM/PM duplicate confusable pairs');
    const firstRoundRatio = totalPairsAssigned ? (newFirstCount / totalPairsAssigned) : 1;
    assert.ok(firstRoundRatio >= 0.8, `First-round unexplained confusable ratio must be >= 80% (got ${(firstRoundRatio * 100).toFixed(1)}%)`);
    assert.strictEqual(simReport.filter(r => r.has_sunday_challenge).length, 2, '2 Sunday challenges preserved');

    // Save isolated report to stdout summary (and optional env path)
    if (process.env.V2_SIM_OUT) {
      fs.writeFileSync(process.env.V2_SIM_OUT, JSON.stringify({
        summary: { days: 14, lessons: 28, same_day_dupes: sameDayDupes, total_pairs: totalPairsAssigned, first_round_new: newFirstCount, first_round_ratio: Number((firstRoundRatio * 100).toFixed(1)) },
        rows: simReport
      }, null, 2));
    }
    console.log(`    SIM_SUMMARY: 28/28 passed, sameDayDupes=${sameDayDupes}, confusableFirstRound=${newFirstCount}/${totalPairsAssigned} (${(firstRoundRatio * 100).toFixed(1)}%)`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

// 4. Reverse / Negative tests
test('5: negative assertions catch every curriculum_v2 violation', () => {
  const date = '2027-01-03';
  const plan = RP.dayPlan(reviewPhase, date, themes);
  const frame0 = plan.functions[0].frames[0].id;
  const ex0 = frame0.replace('…', 'kita jalan sore').replace('…', 'hujan');
  const poolWords = baseRuntime.review_pool.map(r => (Array.isArray(r) ? r[0] : r.word)).filter(Boolean);
  const cards = poolWords.slice(300, 306);
  const rvw = poolWords.slice(306, 311);
  const baseAm = {
    date, session: 'am', time: '08:00', day: 135, title: '08:00 早课｜Neg · 反向测试',
    vocab: cards.map(w => makeWordCard(w)), cycle_vocab: cards, review_vocab: rvw,
    reading: { title: 'Ep 1 · 第一集', text: makeStoryWithWords(rvw, 92, 2), cn: '中文' },
    story: { series: 'Neg', episode: 1 },
    quiz: [
      { question: 'Mengapa dia datang?', options: ['A', 'B', 'C', 'D'], answer_index: 0, answer: 'A', explain: '说明' },
      { kind: 'zh2id', question: '他们聊了一会儿。', target: rvw[0], options: [`Bah ${rvw[0]} ini.`, `Lupa ${rvw[0]} ini.`, `Jual ${rvw[0]} ini.`, `Tutup ${rvw[0]} ini.`], answer_index: 0, answer: `Bah ${rvw[0]} ini.`, explain: '说明' },
      { type: 'fill', question: '填空：Dia ___ itu.（练）', target: rvw[1], answer: rvw[1], explain: '说明' }
    ],
    review: ['a', 'b', 'c'],
    review_cards: { recall: rvw.map(w => ({ id: w, cn: '中文' })) },
    lesson_focus: { words: cards.slice(0, 3), patterns: [{ pattern: frame0, cn: '中文', example: ex0, example_cn: '中文', function: plan.functions[0].id }, { pattern: 'Mending … daripada …', cn: '口语', example: 'Mending jalan daripada diam.', example_cn: '中文' }] },
    phase: { theme_id: plan.theme_id, day_role: plan.day_role }
  };
  const vAm = l => validate({ lesson: l, index: baseIndex, runtime: baseRuntime, rules, expectedDate: date, expectedSession: 'am', reviewHistory: [], reviewPhase, themes, weekAms: [], themeWords: { words: [] } }).errors.map(e => e.code);

  // 84 words
  const am84 = JSON.parse(JSON.stringify(baseAm));
  am84.reading.text = makeStoryWithWords(rvw, 84, 2);
  assert.ok(vAm(am84).includes('READING_INVALID'), '84 words rejected');

  // 101 words
  const am101 = JSON.parse(JSON.stringify(baseAm));
  am101.reading.text = makeStoryWithWords(rvw, 101, 2);
  assert.ok(vAm(am101).includes('READING_INVALID'), '101 words rejected');

  // 1 paragraph & 4 paragraphs
  const am1p = JSON.parse(JSON.stringify(baseAm));
  am1p.reading.text = makeStoryWithWords(rvw, 92, 1);
  assert.ok(vAm(am1p).includes('V2_AM_PARAGRAPHS'), '1 paragraph rejected');
  const am4p = JSON.parse(JSON.stringify(baseAm));
  am4p.reading.text = makeStoryWithWords(rvw, 92, 4);
  assert.ok(vAm(am4p).includes('V2_AM_PARAGRAPHS'), '4 paragraphs rejected');

  // Missing sentences must NOT fail AM_SENTENCES_INVALID on V2
  assert.ok(!vAm(baseAm).includes('AM_SENTENCES_INVALID'), 'V2 AM allows omitted sentences');

  // Uncovered review_vocab (even if present in quiz options / Chinese / metadata)
  const amUncov = JSON.parse(JSON.stringify(baseAm));
  amUncov.reading.text = makeStoryWithWords([], 92, 2);
  amUncov.quiz[0].options[0] = rvw[0];
  assert.ok(vAm(amUncov).includes('V2_AM_REVIEW_COVERAGE'), 'review_vocab only in quiz/metadata rejected');

  // Quiz > 85 Indonesian words
  const amBigQuiz = JSON.parse(JSON.stringify(baseAm));
  amBigQuiz.quiz[0].question = 'Satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas dua belas tiga belas empat belas lima belas enam belas tujuh belas delapan belas sembilan belas dua puluh?';
  amBigQuiz.quiz[0].options = [
    'Pilihan panjang sekali satu dua tiga empat lima enam tujuh delapan sembilan sepuluh',
    'Pilihan panjang kedua satu dua tiga empat lima enam tujuh delapan sembilan sepuluh',
    'Pilihan panjang ketiga satu dua tiga empat lima enam tujuh delapan sembilan sepuluh',
    'Pilihan panjang keempat satu dua tiga empat lima enam tujuh delapan sembilan sepuluh'
  ];
  assert.ok(vAm(amBigQuiz).includes('V2_AM_QUIZ_WORD_MAX'), '>85 quiz Indonesian words rejected');

  // PM negative checks (use ordinary weekday 2027-01-04)
  const pmDate = '2027-01-04';
  const pmPlan = RP.dayPlan(reviewPhase, pmDate, themes);
  const pmFrame = pmPlan.functions[0].frames[0].id;
  const pmConc = pmFrame.replace('…', 'kita jalan sore').replace('…', 'hujan');
  const pmCards = poolWords.slice(320, 325);
  const pmAm = { ...baseAm, date: pmDate, day: 136, phase: { theme_id: pmPlan.theme_id, day_role: pmPlan.day_role }, confusable_pair: { pair_id: 'same_root:test+tested' }, lesson_focus: { words: cards.slice(0, 3), patterns: [{ pattern: pmFrame, cn: '中文', example: pmConc, example_cn: '中文', function: pmPlan.functions[0].id }, { pattern: 'Mending … daripada …', cn: '口语', example: 'Mending jalan daripada diam.', example_cn: '中文' }] } };
  const pmIndex = { updated: pmDate, dates: [{ date: pmDate, day: 136, am: true, pm: false }] };
  const pmRt = { ...baseRuntime, lesson_watermark: `${pmDate} 08:00` };
  const basePm = {
    date: pmDate, session: 'pm', time: '18:00', day: 136, title: '18:00 晚课｜Neg · 反向测试',
    write_status: 'lesson_complete', new_words: [],
    vocab: pmCards.map(w => makePmWordCard(w, 'review')),
    reading: { intro: true, text: 'Sore ini kamu ngobrol sebentar dengan Raka soal jadwal besok. Ada perubahan mendadak.', cn: '背景' },
    dialogue: {
      title: 'T', twist: 2,
      lines: [
        { speaker: 'Raka', id: `Halo, ${pmCards[0]} ${pmCards[1]}.`, cn: '中文' },
        { speaker: '你', id: `Oh, ${pmConc} ${pmCards[2]}.`, cn: '中文' },
        { speaker: 'Raka', id: `Maaf, ${pmCards[3]} berubah.`, cn: '中文' },
        { speaker: '你', id: `Nggak apa-apa, ${pmCards[4]} aman.`, cn: '中文' },
        { speaker: 'Raka', id: 'Oke sip.', cn: '中文' },
        { speaker: '你', id: 'Makasih ya.', cn: '中文' },
        { speaker: 'Raka', id: 'Sama-sama.', cn: '中文' },
        { speaker: '你', id: 'Sampai nanti.', cn: '中文' }
      ],
      practice: { role: '你', lines: [
        { speaker: 'Raka', id: 'Jadwalnya geser ya.', cn: '中文' },
        { speaker: '你', id: 'Nggak apa-apa, lain kali.', cn: '中文', intent_cn: '没关系', keywords: ['nggak apa-apa'] },
        { speaker: 'Raka', id: 'Nanti aku kabarin.', cn: '中文' },
        { speaker: '你', id: 'Oke, terima kasih infonya.', cn: '中文', intent_cn: '致谢', keywords: ['terima kasih'] }
      ] }
    },
    natural_expressions: {
      source_type: 'dialogue', line_index: 2, speaker: 'Raka', original_id: `Maaf, ${pmCards[3]} berubah.`, original_cn: '抱歉',
      context_cn: '回应变化', direction: '语气差异',
      options: [
        { label: '轻松', id: 'Nggak apa-apa, lain kali aja.', cn: '没关系，改天吧。' },
        { label: '体贴', id: 'Urus dulu yang penting, nanti kita atur.', cn: '先忙重要的，回头再约。' }
      ]
    },
    daily_test: { questions: [
      { type: 'choice', target: pmCards[0], prompt: 'Pilih ___', options: [pmCards[0], 'tidak'], answer_index: 0, answer: pmCards[0], explain: 'A' },
      { type: 'choice', target: pmCards[1], prompt: 'Pilih ___', options: [pmCards[1], 'belum'], answer_index: 0, answer: pmCards[1], explain: 'A' },
      { type: 'fill', target: pmCards[2], prompt: '填空：Dia ___ itu.（练）', answer: pmCards[2], explain: 'A' },
      { type: 'order', target: pmCards[3], prompt: '按照中文排成句子：我先看。', tokens: ['Saya', 'lihat', pmCards[3], 'dulu', 'ya.'], answer: `Saya lihat ${pmCards[3]} dulu ya.`, answer_cn: '我先看。', explain: 'A' }
    ] },
    lesson_focus: { words: pmCards.slice(0, 3), patterns: [{ pattern: pmFrame, cn: '中文', example: `Oh, ${pmConc} ${pmCards[2]}.`, example_cn: '中文', function: pmPlan.functions[0].id }, { pattern: 'Nggak apa-apa, …', cn: '中文', example: `Nggak apa-apa, ${pmCards[4]} aman.`, example_cn: '中文' }] },
    phase: { theme_id: pmPlan.theme_id, day_role: pmPlan.day_role }
  };
  const vPm = (l, ctx) => validate({ lesson: l, index: pmIndex, runtime: pmRt, rules, expectedDate: pmDate, expectedSession: 'pm', sameDayAm: pmAm, reviewHistory: [pmAm], reviewPhase, themes, confusableContext: ctx, themeWords: { words: [] } }).errors.map(e => e.code);

  // Retired twist rewrite rejected
  const pmTwist = JSON.parse(JSON.stringify(basePm));
  pmTwist.rewrite = [{ kind: 'twist', task: '改写', reference_answer: 'Halo.', reference_cn: '你好。' }];
  assert.ok(vPm(pmTwist).includes('V2_PM_TWIST_RETIRED'), 'daily twist rewrite rejected on V2');

  // Unlinked natural_expressions rejected
  const pmBadNe = JSON.parse(JSON.stringify(basePm));
  pmBadNe.natural_expressions.original_id = 'Kalimat yang tidak ada di dialog.';
  assert.ok(vPm(pmBadNe).includes('V2_PM_EXPRESSIONS_INVALID'), 'unlinked natural_expressions rejected');

  // Only 1 option rejected
  const pmOneNe = JSON.parse(JSON.stringify(basePm));
  pmOneNe.natural_expressions.options = [pmOneNe.natural_expressions.options[0]];
  assert.ok(vPm(pmOneNe).includes('V2_PM_EXPRESSIONS_INVALID'), '1-option natural_expressions rejected');

  // Filler-only clone rejected
  const pmCloneNe = JSON.parse(JSON.stringify(basePm));
  pmCloneNe.natural_expressions.options = [
    { label: '普通', id: 'Nggak apa-apa lain kali.', cn: '没关系。' },
    { label: '口语', id: 'Nggak apa-apa lain kali aja ya.', cn: '没关系吧。' }
  ];
  assert.ok(vPm(pmCloneNe).includes('V2_PM_EXPRESSIONS_INVALID'), 'filler-only clone rejected');

  // Same-day AM duplicate confusable pair rejected
  const pmDupCp = JSON.parse(JSON.stringify(basePm));
  pmDupCp.confusable_pair = {
    pair_id: 'same_root:test+tested', relation_type: 'same_root', mode: 'first',
    words: [{ word: 'test', cn: '测试', core: '测试' }, { word: 'tested', cn: '已测', core: '已测' }],
    examples: [{ word: 'test', id: 'Saya test ini.', cn: '我测一下。' }, { word: 'tested', id: 'Ini tested.', cn: '这已测。' }],
    memory_tip: 'tip'
  };
  const fakeCtx = { ok: true, candidates: [{ id: 'same_root:test+tested', type: 'same_root', mode: 'first', words: ['test', 'tested'] }], retest_due: [] };
  assert.ok(vPm(pmDupCp, fakeCtx).includes('CONFUSABLE_SAME_DAY_DUPLICATE'), 'same-day duplicate confusable pair rejected');
});

// 5. Historical compatibility check
test('6: all historical published lessons in data/daily/ remain readable JSON', () => {
  let count = 0;
  for (const row of baseIndex.dates) {
    for (const s of ['am', 'pm']) {
      if (!row[s]) continue;
      const p = path.join(ROOT, 'data/daily', `${row.date}-${s}.json`);
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      assert.strictEqual(parsed.date, row.date, `${p} date matches index`);
      count++;
    }
  }
  assert.ok(count >= 200, `Expected 200+ historical lessons readable (got ${count})`);
  console.log(`    HISTORY_READABLE: ${count} lessons verified`);
});

console.log(`\nCURRICULUM_V2_TESTS: passed=${passed} failed=${failed}`);
process.exitCode = failed ? 1 : 0;
