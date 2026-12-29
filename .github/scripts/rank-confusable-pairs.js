#!/usr/bin/env node
'use strict';
/**
 * Daily confusable-pair selector (read-only).
 *
 * Reads ONLY lightweight derived files:
 *   - data/confusable-words-index.json
 *   - data/learning-runtime.json
 *   - data/daily/index.json + recent 14-day published daily lessons
 * Never reads weakness-sync.json or daily-vocab-data.js.
 *
 * Usage:
 *   node .github/scripts/rank-confusable-pairs.js --date YYYY-MM-DD [--lesson-words "w1,w2,..."] [--limit 10]
 */
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const DAY_MS = 86400000;
const COOLDOWN_DAYS = 14;
const RETEST_MIN_DAYS = 3;
const RETEST_MAX_DAYS = 7;
const LOW_CANDIDATE_THRESHOLD = 7;

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,!?;:，。！？；：“”"'‘’()（）]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function daysBetween(d1, d2) {
  if (!d1 || !d2) return 9999;
  const t1 = Date.parse(String(d1).slice(0, 10) + 'T00:00:00Z');
  const t2 = Date.parse(String(d2).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 9999;
  return Math.round((t2 - t1) / DAY_MS);
}

function extractWord(entry) {
  if (typeof entry === 'string') return norm(entry);
  if (Array.isArray(entry)) return norm(entry[0]);
  if (entry && typeof entry === 'object') return norm(entry.word || entry.id);
  return '';
}

function scanRecentConfusableHistory(root, date, lookbackDays = 30, session = 'am') {
  const idx = readJson(path.join(root, 'data/daily/index.json'));
  const explained = new Map(); // pairId -> { lastDate, count, words }
  const retested = new Map();  // pairId -> lastDate
  const rows = (idx && Array.isArray(idx.dates)) ? idx.dates : [];
  for (const row of rows) {
    const d = typeof row === 'string' ? row : row && row.date;
    if (!d || d > date || (d === date && session !== 'pm')) continue;
    const diff = daysBetween(d, date);
    if (diff < 0 || diff > lookbackDays) continue;
    for (const s of ['am', 'pm']) {
      if (d === date && s !== 'am') continue;
      if (typeof row === 'object' && !row[s]) continue;
      const lesson = readJson(path.join(root, 'data/daily', `${d}-${s}.json`));
      if (!lesson) continue;
      const cp = lesson.confusable_pair;
      const cpId = cp && (cp.pair_id || cp.id);
      if (cpId) {
        const prev = explained.get(cpId) || { lastDate: '', count: 0, words: cp.words || [] };
        if (d > prev.lastDate) prev.lastDate = d;
        prev.count++;
        explained.set(cpId, prev);
      }
      const retestIds = Array.isArray(lesson.confusable_retest_ids) ? lesson.confusable_retest_ids : [];
      for (const rid of retestIds) {
        if (!retested.has(rid) || d > retested.get(rid)) retested.set(rid, d);
      }
    }
  }
  return { explained, retested };
}

function rankConfusablePairs(options = {}) {
  const root = options.root || REPO;
  const date = options.date || new Date().toISOString().slice(0, 10);
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 10;
  const lessonWords = new Set((options.lessonWords || []).map(norm).filter(Boolean));
  const confusedEvidence = options.confusedPairs instanceof Map ? options.confusedPairs : new Map();

  const index = options.index || readJson(path.join(root, 'data/confusable-words-index.json'));
  const runtime = options.runtime || readJson(path.join(root, 'data/learning-runtime.json'));

  if (!index || !Array.isArray(index.groups) || !runtime) {
    return {
      ok: false,
      date,
      skip_today: true,
      reason: 'confusable_index_or_runtime_missing',
      recommended: null,
      candidates: [],
      retest_due: []
    };
  }

  const newPool = new Set((runtime.new_pool || []).map(extractWord).filter(Boolean));
  const focusPool = new Set((runtime.focus_pool || []).map(extractWord).filter(Boolean));
  const listeningFocus = new Set((runtime.listening_focus_pool || []).map(extractWord).filter(Boolean));
  const reviewMap = new Map();
  for (const row of runtime.review_pool || []) {
    const w = extractWord(row);
    if (!w) continue;
    const prio = Array.isArray(row) ? Number(row[1]) || 3 : Number(row.priority) || 3;
    const lw = Array.isArray(row) ? String(row[3] || '') : String(row.last_wrong || '');
    reviewMap.set(w, { prio, last_wrong: lw });
  }

  const wordStatus = index.word_status || {};
  const { explained, retested } = options.history || scanRecentConfusableHistory(root, date, 30, options.session || 'am');

  const eligible = [];
  const cooled = [];
  const retestDue = [];

  for (const g of index.groups) {
    if (!g || !Array.isArray(g.words) || g.words.length < 2 || g.words.length > 3) continue;
    const members = g.words.map(norm);

    // Qualification check:
    // - No untaught words unless in today's legal runtime.new_pool
    // - At least 1 active-taught or eligible-new word (cannot be all mastered/excluded)
    // - Excluded (training_excluded) words allowed only as high-value auxiliary contrast (value >= 4)
    let activeOrNewCount = 0;
    let hasMasteredContrast = false;
    let hasExcludedContrast = false;
    let hasUntaughtIllegal = false;
    let hasNewWordPartner = false;
    let recentWrong14d = false;
    let inFocus = false;
    let longTermWeak = false;
    let maxWrongCount = 0;
    let latestWrongDate = '';
    let connectedToLesson = false;

    for (const w of members) {
      const st = wordStatus[w] || { s: 'u' };
      const inNew = newPool.has(w);
      const inRev = reviewMap.has(w);
      const isExcluded = !inNew&&!inRev&&st.s === 'e';
      const isMastered = !inNew&&!inRev&&!isExcluded && st.s === 'm';
      const isTaughtActive = !isExcluded && (inRev || (!runtime.personal_bank&&st.s === 't'));

      if (!isExcluded && !isMastered && !isTaughtActive && !inNew) {
        hasUntaughtIllegal = true;
        break;
      }
      if (isExcluded) hasExcludedContrast = true;
      if (isMastered) hasMasteredContrast = true;
      if (isTaughtActive || inNew) activeOrNewCount++;
      if (inNew) hasNewWordPartner = true;
      if (lessonWords.has(w)) connectedToLesson = true;

      if (isTaughtActive || inNew) {
        const rev = reviewMap.get(w);
        const lw = (rev && rev.last_wrong) || st.lw || '';
        const wc = Number(st.wc) || 0;
        if (wc > maxWrongCount) maxWrongCount = wc;
        if (lw && lw > latestWrongDate) latestWrongDate = lw;
        if ((lw && daysBetween(lw, date) <= 14) || listeningFocus.has(w)) recentWrong14d = true;
        if (focusPool.has(w)) inFocus = true;
        if (wc >= 2 || (rev && rev.prio <= 2)) longTermWeak = true;
      }
    }

    if (hasUntaughtIllegal || activeOrNewCount === 0) continue;
    if (hasExcludedContrast && Number(g.value || 0) < 4) continue;

    // Retest check: explained 3-7 days ago and not yet retested since
    const exp = explained.get(g.id);
    if (exp) {
      const dSince = daysBetween(exp.lastDate, date);
      const lastRetest = retested.get(g.id) || '';
      if (dSince >= RETEST_MIN_DAYS && dSince <= RETEST_MAX_DAYS && lastRetest < exp.lastDate) {
        retestDue.push({
          id: g.id,
          words: members,
          type: g.type,
          core_diff: g.core_diff,
          explained_at: exp.lastDate,
          days_since: dSince
        });
      }
      // 14-day cooldown (fresh wrong after last explanation overrides)
      const freshOverride = !!(latestWrongDate && latestWrongDate.slice(0, 10) > exp.lastDate);
      if (dSince < COOLDOWN_DAYS && !freshOverride) {
        cooled.push({ id: g.id, words: members, last_explained: exp.lastDate, days_since: dSince });
        continue;
      }
    }

    // Simple, transparent 5-tier priority
    const hasConfusion = confusedEvidence.has(g.id) && Number(confusedEvidence.get(g.id)) > 0;
    let tier = 5;
    let reason = 'high_value_unexplained';
    if (hasConfusion) {
      tier = 1;
      reason = 'real_confusion_evidence';
    } else if (recentWrong14d) {
      tier = 2;
      reason = 'recent_14d_error_or_listening';
    } else if (inFocus) {
      tier = 3;
      reason = 'recent_7d_focus_unstable';
    } else if (longTermWeak) {
      tier = 4;
      reason = 'long_term_weak';
    } else if (g.value < 4) {
      // Tier 5 only surfaces high pedagogical value pairs
      continue;
    }

    eligible.push({
      id: g.id,
      words: members,
      type: g.type,
      core_diff: g.core_diff,
      value: g.value,
      tier,
      reason,
      has_confusion_evidence: hasConfusion,
      mastered_contrast: hasMasteredContrast,
      excluded_contrast: hasExcludedContrast,
      new_word_partner: hasNewWordPartner,
      connected_to_lesson: connectedToLesson,
      prior_explanations: exp ? exp.count : 0,
      mode: exp ? 'refresh' : 'first',
      max_wrong_count: maxWrongCount,
      latest_wrong: latestWrongDate || null
    });
  }

  eligible.sort((a, b) =>
    a.tier - b.tier ||
    (b.connected_to_lesson ? 1 : 0) - (a.connected_to_lesson ? 1 : 0) ||
    (b.new_word_partner ? 1 : 0) - (a.new_word_partner ? 1 : 0) ||
    b.value - a.value ||
    a.prior_explanations - b.prior_explanations ||
    b.max_wrong_count - a.max_wrong_count ||
    a.id.localeCompare(b.id)
  );

  const lowCandidate = eligible.length < LOW_CANDIDATE_THRESHOLD;
  const lowCandidateDiagnostic = lowCandidate ? {
    triggered: true,
    eligible_count: eligible.length,
    threshold: LOW_CANDIDATE_THRESHOLD,
    checks: {
      A_new_words_unmatched: false,
      B_missing_vocab_sources: false,
      C_missing_relations_note: 'Run build-confusable-index.js only if vocab_fingerprint changed or >=30d elapsed.',
      D_retest_due_count: retestDue.length,
      E_cooled_count: cooled.length
    }
  } : null;

  return {
    ok: true,
    date,
    index_generated_at: index.generated_at,
    eligible_total: eligible.length,
    cooled_total: cooled.length,
    skip_today: eligible.length === 0,
    recommended: eligible[0] || null,
    candidates: eligible.slice(0, limit),
    retest_due: retestDue.slice(0, options.allRetests ? retestDue.length : 5),
    low_candidate_diagnostic: lowCandidateDiagnostic
  };
}

if (require.main === module) {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    args[String(argv[i]).replace(/^--/, '')] = argv[i + 1];
  }
  const lessonWords = args['lesson-words'] ? String(args['lesson-words']).split(',').map(x => x.trim()).filter(Boolean) : [];
  const limit = args.limit ? Number(args.limit) : 10;
  if (args.session && !['am','pm'].includes(args.session)) throw Error('--session must be am or pm');
  const res = rankConfusablePairs({ date: args.date, session: args.session || 'am', lessonWords, limit });
  console.log(JSON.stringify(res, null, 2));
}

module.exports = { rankConfusablePairs, scanRecentConfusableHistory, COOLDOWN_DAYS, RETEST_MIN_DAYS, RETEST_MAX_DAYS, LOW_CANDIDATE_THRESHOLD };
