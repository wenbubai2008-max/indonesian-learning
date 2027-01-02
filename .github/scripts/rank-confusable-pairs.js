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

function buildConfusableHistory(root, date, session = 'am', indexData = null) {
  const idx = readJson(path.join(root, 'data/daily/index.json'));
  const ledger = new Map(); // pairId -> { pair_id, explained_count, first_explained_date, last_explained_date, last_explained_session, retest_scheduled_count, last_retest_date, words }
  const explained = new Map(); // pairId -> { lastDate, count, words, firstDate, lastSession }
  const retested = new Map();  // pairId -> lastDate
  const seenExplain = new Set(); // dedupe: date|session|pairId
  const seenRetest = new Set();  // dedupe: date|session|pairId
  let sameDayAmPairId = null;
  const sameDayAmMembers = new Set();
  const sameDayAmRetestIds = new Set();

  const rows = (idx && Array.isArray(idx.dates)) ? idx.dates : [];
  const sortedRows = rows.slice().sort((a, b) => {
    const da = typeof a === 'string' ? a : (a && a.date) || '';
    const db = typeof b === 'string' ? b : (b && b.date) || '';
    return da.localeCompare(db);
  });

  for (const row of sortedRows) {
    const d = typeof row === 'string' ? row : row && row.date;
    if (!d || (date && (d > date || (d === date && session !== 'pm')))) continue;
    for (const s of ['am', 'pm']) {
      if (date && d === date && s !== 'am') continue;
      if (typeof row === 'object' && !row[s]) continue;
      const lesson = readJson(path.join(root, 'data/daily', `${d}-${s}.json`));
      if (!lesson) continue;
      const cp = lesson.confusable_pair;
      const cpId = cp && (cp.pair_id || cp.id);
      if (cpId) {
        if (date && d === date && s === 'am' && session === 'pm') {
          sameDayAmPairId = cpId;
          for (const w of cp.words || []) {
            const nw = extractWord(w);
            if (nw) sameDayAmMembers.add(nw);
          }
        }
        const ek = `${d}|${s}|${cpId}`;
        if (!seenExplain.has(ek)) {
          seenExplain.add(ek);
          const prev = explained.get(cpId) || { lastDate: '', firstDate: d, lastSession: s, count: 0, words: cp.words || [] };
          if (!prev.firstDate || d < prev.firstDate) prev.firstDate = d;
          if (d > prev.lastDate || (d === prev.lastDate && s >= prev.lastSession)) {
            prev.lastDate = d;
            prev.lastSession = s;
          }
          prev.count++;
          explained.set(cpId, prev);

          const lp = ledger.get(cpId) || {
            pair_id: cpId,
            explained_count: 0,
            first_explained_date: d,
            last_explained_date: d,
            last_explained_session: s,
            retest_scheduled_count: 0,
            last_retest_date: null,
            words: (cp.words || []).map(extractWord).filter(Boolean)
          };
          lp.explained_count = prev.count;
          lp.first_explained_date = prev.firstDate;
          lp.last_explained_date = prev.lastDate;
          lp.last_explained_session = prev.lastSession;
          ledger.set(cpId, lp);
        }
      }
      const retestIds = Array.isArray(lesson.confusable_retest_ids) ? lesson.confusable_retest_ids : [];
      for (const rid of retestIds) {
        if (!rid) continue;
        if (date && d === date && s === 'am' && session === 'pm') {
          sameDayAmRetestIds.add(rid);
        }
        const rk = `${d}|${s}|${rid}`;
        if (!seenRetest.has(rk)) {
          seenRetest.add(rk);
          if (!retested.has(rid) || d > retested.get(rid)) retested.set(rid, d);
          const lp = ledger.get(rid) || {
            pair_id: rid,
            explained_count: 0,
            first_explained_date: null,
            last_explained_date: null,
            last_explained_session: null,
            retest_scheduled_count: 0,
            last_retest_date: null,
            words: []
          };
          lp.retest_scheduled_count++;
          if (!lp.last_retest_date || d > lp.last_retest_date) lp.last_retest_date = d;
          ledger.set(rid, lp);
        }
      }
    }
  }

  const allGroups = indexData && Array.isArray(indexData.groups) ? indexData.groups : [];
  const explainedIds = new Set([...explained.keys()]);
  let neverExplainedCount = 0;
  for (const g of allGroups) {
    if (g && g.id && !explainedIds.has(g.id)) neverExplainedCount++;
  }

  return {
    explained,
    retested,
    ledger,
    sameDayAmPairId,
    sameDayAmMembers,
    sameDayAmRetestIds,
    summary: {
      total_groups: allGroups.length || null,
      explained_groups: explainedIds.size,
      never_explained_groups: allGroups.length ? neverExplainedCount : null,
      retest_scheduled_groups: retested.size
    }
  };
}

function scanRecentConfusableHistory(root, date, lookbackDays = 30, session = 'am') {
  // Retained for backward compatibility; now delegates to full archive scan so long-term coverage is never truncated at 30d.
  // lookbackDays is kept in signature for existing callers.
  const full = buildConfusableHistory(root, date, session, null);
  return {
    explained: full.explained,
    retested: full.retested,
    ledger: full.ledger,
    sameDayAmPairId: full.sameDayAmPairId,
    sameDayAmMembers: full.sameDayAmMembers,
    sameDayAmRetestIds: full.sameDayAmRetestIds
  };
}

function sessionTypeScore(session, type) {
  if (session === 'pm') {
    if (type === 'look_sound') return 2;
    if (type === 'oral_standard') return 2;
    return 0;
  }
  // am deep contrast prefers same_root / near_synonym
  if (type === 'same_root') return 2;
  if (type === 'near_synonym') return 2;
  return 0;
}

function rankConfusablePairs(options = {}) {
  const root = options.root || REPO;
  const date = options.date || new Date().toISOString().slice(0, 10);
  const session = options.session === 'pm' ? 'pm' : 'am';
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 10;
  const lessonWords = new Set((options.lessonWords || []).map(norm).filter(Boolean));
  const confusedEvidence = options.confusedPairs instanceof Map ? options.confusedPairs : new Map();

  const index = options.index || readJson(path.join(root, 'data/confusable-words-index.json'));
  const runtime = options.runtime || readJson(path.join(root, 'data/learning-runtime.json'));

  if (!index || !Array.isArray(index.groups) || !runtime) {
    return {
      ok: false,
      date,
      session,
      skip_today: true,
      skip_reason: 'confusable_index_or_runtime_missing',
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
  const hist = options.history || buildConfusableHistory(root, date, session, index);
  const explained = hist.explained || new Map();
  const retested = hist.retested || new Map();

  // Same-day AM exclusions for PM (either from caller options or scanned from disk).
  let amPairId = hist.sameDayAmPairId || null;
  const amMembers = new Set(hist.sameDayAmMembers || []);
  const amRetestIds = new Set(hist.sameDayAmRetestIds || []);
  if (session === 'pm' && options.sameDayAm && typeof options.sameDayAm === 'object') {
    const acp = options.sameDayAm.confusable_pair;
    if (acp && (acp.pair_id || acp.id)) {
      amPairId = acp.pair_id || acp.id;
      for (const w of acp.words || []) {
        const nw = extractWord(w);
        if (nw) amMembers.add(nw);
      }
    }
    for (const rid of options.sameDayAm.confusable_retest_ids || []) {
      if (rid) amRetestIds.add(rid);
    }
  }

  const eligible = [];
  const cooled = [];
  const retestDue = [];
  let sameDayAmExcluded = 0;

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
      const isExcluded = !inNew && !inRev && st.s === 'e';
      const isMastered = !inNew && !inRev && !isExcluded && st.s === 'm';
      const isTaughtActive = !isExcluded && (inRev || (!runtime.personal_bank && st.s === 't'));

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

    // Retest check: explained 3-7 days ago and not yet retested since (and not already retested in same-day AM).
    const exp = explained.get(g.id);
    if (exp) {
      const dSince = daysBetween(exp.lastDate, date);
      const lastRetest = retested.get(g.id) || '';
      if (dSince >= RETEST_MIN_DAYS && dSince <= RETEST_MAX_DAYS && lastRetest < exp.lastDate && !(session === 'pm' && amRetestIds.has(g.id))) {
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

    // Same-day AM pair must never be repeated in PM.
    if (session === 'pm' && amPairId && g.id === amPairId) {
      sameDayAmExcluded++;
      continue;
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
    } else if (Number(g.value || 0) < 4) {
      // Tier 5 only surfaces high pedagogical value pairs
      continue;
    }

    const overlapsSameDayAm = session === 'pm' && amMembers.size > 0 && members.some(w => amMembers.has(w));
    const priorCount = exp ? exp.count : 0;
    const isPmQuickFit = session === 'pm' ? (members.length === 2 ? 1 : 0) : 1;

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
      overlaps_same_day_am: overlapsSameDayAm,
      prior_explanations: priorCount,
      never_explained: priorCount === 0,
      first_explained_date: exp ? exp.firstDate || null : null,
      last_explained_date: exp ? exp.lastDate || null : null,
      mode: priorCount > 0 ? 'refresh' : 'first',
      max_wrong_count: maxWrongCount,
      latest_wrong: latestWrongDate || null,
      session_type_pref: sessionTypeScore(session, g.type),
      pm_quick_fit: isPmQuickFit
    });
  }

  // Ranking order:
  // 1. Avoid overlapping same-day AM members when non-overlapping eligible pairs exist (for PM).
  // 2. For PM quick contrast, prefer 2-word groups when available.
  // 3. Real confusion / recent error tiers (1-2) always win.
  // 4. First-round coverage: unexplained pairs (prior_explanations === 0) rank ahead of already-explained pairs.
  // 5. Session type preference (AM: same_root/near_synonym; PM: look_sound/oral_standard).
  // 6. Tier, lesson connection, new-word partner, value, fewest prior explanations, wrong count, deterministic id.
  eligible.sort((a, b) =>
    (a.overlaps_same_day_am ? 1 : 0) - (b.overlaps_same_day_am ? 1 : 0) ||
    (session === 'pm' ? b.pm_quick_fit - a.pm_quick_fit : 0) ||
    ((a.tier <= 2 ? a.tier : 3) - (b.tier <= 2 ? b.tier : 3)) ||
    (a.never_explained === b.never_explained ? 0 : (a.never_explained ? -1 : 1)) ||
    (b.session_type_pref - a.session_type_pref) ||
    a.tier - b.tier ||
    (b.connected_to_lesson ? 1 : 0) - (a.connected_to_lesson ? 1 : 0) ||
    (b.new_word_partner ? 1 : 0) - (a.new_word_partner ? 1 : 0) ||
    b.value - a.value ||
    a.prior_explanations - b.prior_explanations ||
    b.max_wrong_count - a.max_wrong_count ||
    a.id.localeCompare(b.id)
  );

  // PM quick contrast recommends 2-word pairs when any exist.
  const recommended = session === 'pm'
    ? (eligible.find(x => x.words.length === 2) || eligible[0] || null)
    : (eligible[0] || null);

  const unexplainedEligible = eligible.filter(x => x.never_explained).length;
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
      E_cooled_count: cooled.length,
      F_same_day_am_excluded: sameDayAmExcluded
    }
  } : null;

  const skipToday = !recommended;
  const skipReason = skipToday
    ? (cooled.length > 0 ? 'all_eligible_pairs_in_cooldown' : (sameDayAmExcluded > 0 ? 'only_same_day_am_pair_available' : 'no_eligible_pairs'))
    : null;

  return {
    ok: true,
    date,
    session,
    index_generated_at: index.generated_at,
    eligible_total: eligible.length,
    cooled_total: cooled.length,
    same_day_am_pair_id: amPairId,
    same_day_am_excluded: sameDayAmExcluded,
    skip_today: skipToday,
    skip_reason: skipReason,
    recommended,
    candidates: eligible.slice(0, limit),
    retest_due: retestDue.slice(0, options.allRetests ? retestDue.length : 5),
    coverage_stats: {
      total_groups: index.groups.length,
      eligible_total: eligible.length,
      unexplained_eligible: unexplainedEligible,
      explained_groups_ever: explained.size,
      never_explained_total: index.groups.filter(g => g && g.id && !explained.has(g.id)).length,
      retest_scheduled_groups: retested.size
    },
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
  if (args.session && !['am', 'pm'].includes(args.session)) throw Error('--session must be am or pm');
  if (args['history-report']) {
    const idx = readJson(path.join(REPO, 'data/confusable-words-index.json'));
    const h = buildConfusableHistory(REPO, args.date || null, args.session || 'pm', idx);
    console.log(JSON.stringify({ summary: h.summary, entries: [...h.ledger.values()] }, null, 2));
    process.exit(0);
  }
  const res = rankConfusablePairs({ date: args.date, session: args.session || 'am', lessonWords, limit });
  console.log(JSON.stringify(res, null, 2));
}

module.exports = { rankConfusablePairs, scanRecentConfusableHistory, buildConfusableHistory, COOLDOWN_DAYS, RETEST_MIN_DAYS, RETEST_MAX_DAYS, LOW_CANDIDATE_THRESHOLD };
