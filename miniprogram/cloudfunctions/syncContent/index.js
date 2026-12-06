const https = require('https');
const crypto = require('crypto');
const zlib = require('zlib');
const cloud = require('wx-server-sdk');
const { parseAssignment } = require('./lib/jsliteral');
const phrases = require('./lib/phrases');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const ORIGIN = 'https://wenbubai2008-max.github.io/indonesian-learning/';
const FALLBACKS = [
  'https://raw.githubusercontent.com/wenbubai2008-max/indonesian-learning/main/',
  'https://api.github.com/repos/wenbubai2008-max/indonesian-learning/contents/'
];
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_DOC_BYTES = 8 * 1024 * 1024;
const HASH_FIELD = '_syncHash';
const LESSON_BATCH_SIZE = 10;
const LESSON_AUDIT_SIZE = 2;
const PHRASE_RULES_VERSION = 2;

function allowedPath(path) {
  return typeof path === 'string' && path.length <= 180 && !path.includes('..') &&
    !path.includes('\\') && !path.includes('?') && !path.includes('#') && (
      path === 'data/daily/index.json' ||
      /^data\/daily\/\d{4}-\d{2}-\d{2}-(am|pm)\.json$/.test(path) ||
      path === 'data/vocab-profile.json' ||
      path === 'data/extensive-reading-data.js' ||
      path === 'data/extensive-reading-history.js' ||
      /^data\/extensive-reading-history\/[\w-]+\.js$/.test(path)
    );
}

function requestText(url, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    let request;
    let responseStream;
    let settled = false;
    const finish = (handler, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      handler(value);
    };
    const deadline = setTimeout(() => {
      finish(reject, new Error('timeout'));
      if (responseStream) responseStream.destroy();
      if (request) request.destroy();
    }, timeoutMs);
    request = https.get(url, { headers: {
      'User-Agent': 'indo-learning-mini-sync',
      'Accept-Encoding': 'gzip, deflate'
    } }, response => {
      responseStream = response;
      if (response.statusCode !== 200) {
        response.resume();
        finish(reject, new Error('HTTP ' + response.statusCode));
        return;
      }
      const encoding = String(response.headers['content-encoding'] || '').toLowerCase();
      const stream = encoding === 'gzip' ? response.pipe(zlib.createGunzip()) :
        encoding === 'deflate' ? response.pipe(zlib.createInflate()) : response;
      let size = 0;
      const chunks = [];
      stream.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) request.destroy(new Error('file too large'));
        else chunks.push(chunk);
      });
      stream.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')));
      stream.on('error', error => finish(reject, error));
      if (stream !== response) response.on('error', error => finish(reject, error));
    });
    request.on('error', error => finish(reject, error));
  });
}

function apiContentsUrl(base, path) {
  return base + path + (base.includes('api.github.com') ? '?ref=main' : '');
}

async function fetchAllowed(path, failures) {
  if (!allowedPath(path)) throw new Error('path not allowed');
  const candidates = [ORIGIN].concat(FALLBACKS);
  let last;
  for (const base of candidates) {
    try {
      const response = await requestText(apiContentsUrl(base, path), path === 'data/vocab-profile.json' ? 20000 : 2500);
      if (base.includes('api.github.com')) {
        const body = JSON.parse(response);
        if (!body || typeof body.content !== 'string' || body.encoding !== 'base64') throw new Error('invalid GitHub API response');
        return Buffer.from(body.content.replace(/\n/g, ''), 'base64').toString('utf8');
      }
      return response;
    } catch (error) {
      last = error;
      failures.push(base + path + ': ' + (error.message || 'request failed'));
    }
  }
  throw last || new Error('upstream failed');
}

function hash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function chunksOf(list, limit) {
  const chunks = [];
  let current = [];
  let bytes = 2;
  for (const row of list) {
    const rowBytes = Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;
    if (current.length && bytes + rowBytes > limit) {
      chunks.push(current);
      current = [];
      bytes = 2;
    }
    current.push(row);
    bytes += rowBytes;
  }
  if (current.length || !chunks.length) chunks.push(current);
  return chunks;
}

async function getDoc(collection, id) {
  try { return (await db.collection(collection).doc(id).get()).data || null; }
  catch (_) { return null; }
}

function documentFields(row) {
  if (!row || typeof row !== 'object') return {};
  const { _id, ...fields } = row;
  return fields;
}

async function putDoc(collection, id, data) {
  await db.collection(collection).doc(id).set({ data });
}

async function allDocs(collection, fields) {
  const result = [];
  let lastId;
  for (;;) {
    let query = db.collection(collection);
    if (lastId) query = query.where({ _id: db.command.gt(lastId) });
    query = query.orderBy('_id', 'asc').limit(100);
    if (fields) query = query.field(fields);
    const page = await query.get();
    const rows = page.data || [];
    result.push(...rows);
    if (rows.length < 100) return result;
    lastId = rows[rows.length - 1]._id;
  }
}

async function boundedMap(items, concurrency, worker) {
  let next = 0;
  const errors = [];
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      try { await worker(items[index], index); }
      catch (error) { errors.push({ item: items[index], error: error.message || 'failed' }); }
    }
  }));
  return errors;
}

function jsonOrThrow(text, label) {
  try { return JSON.parse(text); }
  catch (_) { throw new Error(label + ' JSON parse failed'); }
}

async function syncLesson(id, counts, failures) {
  const path = 'data/daily/' + id + '.json';
  const source = await fetchAllowed(path, failures);
  const data = jsonOrThrow(source, path);
  if (!data || data.date + '-' + data.session !== id) throw new Error('invalid lesson identity');
  const digest = hash(data);
  const previous = await getDoc('lessons', id);
  if (previous && previous[HASH_FIELD] === digest) return;
  await putDoc('lessons', id, { ...data, [HASH_FIELD]: digest });
  counts.lessonsUpdated++;
  if (!previous) counts.lessonsAdded++;
}

async function syncReadingItem(item, counts) {
  if (!item || typeof item.id !== 'string' || !/^[\w-]{1,120}$/.test(item.id) || !item.date || !item.text) {
    throw new Error('invalid reading item');
  }
  const digest = hash(item);
  const previous = await getDoc('reading', item.id);
  if (previous && previous[HASH_FIELD] === digest) return;
  await putDoc('reading', item.id, { ...item, [HASH_FIELD]: digest });
  counts.readingUpdated++;
  if (!previous) counts.readingAdded++;
}

async function writePhrases(rows, counts) {
  const chunks = chunksOf(rows, MAX_DOC_BYTES);
  const ids = chunks.length === 1 ? ['phrases'] : chunks.map((_, index) => 'phrases_' + index);
  const phraseErrors = await boundedMap(chunks, 4, async (items, index) => {
    await putDoc('meta', ids[index], { items, count: items.length, part: index, parts: chunks.length, syncedAt: new Date().toISOString() });
  });
  if (phraseErrors.length) throw new Error('phrase shard write failed: ' + phraseErrors[0].error);
  const currentMeta = await allDocs('meta');
  const staleIds = currentMeta.map(row => row._id).filter(id =>
    (chunks.length === 1 && /^phrases_\d+$/.test(id)) || (chunks.length > 1 && id === 'phrases'));
  for (const id of staleIds) {
    if (ids.includes(id)) continue;
    try { await db.collection('meta').doc(id).remove(); } catch (_) {}
  }
  await putDoc('meta', 'phrasesIndex', { ids, count: rows.length, syncedAt: new Date().toISOString() });
  counts.phraseCount = rows.length;
}

async function syncProfile() {
  const source = await fetchAllowed('data/vocab-profile.json', []);
  const snapshot = jsonOrThrow(source, 'vocab-profile');
  const { taught_total, confirmed_mastered, needs_reinforcement, mastery_percent, source_updated_at } = snapshot;
  const metrics = [taught_total, confirmed_mastered, needs_reinforcement, mastery_percent];
  if (!metrics.every(value => Number.isFinite(value) && value >= 0) || typeof source_updated_at !== 'string' ||
      !Array.isArray(snapshot.focus_words)) throw new Error('invalid vocabulary profile');

  const focus_words = snapshot.focus_words.slice(0, 200)
    .filter(row => row && typeof row.word === 'string' && typeof row.cn === 'string')
    .map(({ word, cn, score, signals }) => ({
      word, cn, score: Number.isFinite(score) ? score : 0,
      signals: Array.isArray(signals) ? signals.filter(signal => typeof signal === 'string') : []
    }));
  const profile = { taught_total, confirmed_mastered, needs_reinforcement, mastery_percent, source_updated_at, focus_words };
  const hash = crypto.createHash('sha256').update(JSON.stringify(profile)).digest('hex');
  const previous = await getDoc('private', 'profile');
  if (!previous || previous[HASH_FIELD] !== hash) {
    await putDoc('private', 'profile', { ...profile, [HASH_FIELD]: hash });
  }
}

async function syncLessons(index, previousState, counts, failures) {
  const published = [];
  for (const row of index.dates) {
    if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    for (const session of ['am', 'pm']) {
      if (row[session] === true) published.push(row.date + '-' + session);
    }
  }
  published.sort();
  const ready = new Set((await allDocs('lessons', { _id: true })).map(row => row._id));
  const missing = published.filter(id => !ready.has(id));
  const priority = missing.slice(-LESSON_BATCH_SIZE).reverse();

  // Check older documents for upstream edits without restarting on each new lesson.
  const historical = published.filter(id => ready.has(id));
  const auditSize = Math.min(LESSON_AUDIT_SIZE, LESSON_BATCH_SIZE - priority.length);
  const nextAudit = historical.findIndex(id => id > (previousState.lessonAuditAfter || ''));
  const start = Math.max(0, nextAudit);
  const audit = historical.slice(start, start + auditSize);
  const errors = await boundedMap(priority.concat(audit), 4, async id => {
    await syncLesson(id, counts, failures);
    ready.add(id);
  });
  errors.forEach(row => failures.push('data/daily/' + row.item + '.json: ' + row.error));

  // A published slot is only advertised once its document can be read from the database.
  const dates = index.dates.map(row => {
    if (!row) return row;
    const available = { ...row };
    for (const session of ['am', 'pm']) {
      if (row[session] === true && !ready.has(row.date + '-' + session)) available[session] = false;
    }
    return available;
  });
  await putDoc('meta', 'index', { ...index, dates, syncedAt: new Date().toISOString() });
  return {
    lessonAuditAfter: audit.length ? audit[audit.length - 1] : previousState.lessonAuditAfter || '',
    lessonsPending: missing.filter(id => !ready.has(id)).length
  };
}

exports.main = async event => {
  const startedAt = new Date().toISOString();
  const failures = [];
  const counts = { lessonsUpdated: 0, lessonsAdded: 0, readingUpdated: 0, readingAdded: 0, phraseCount: 0 };
  const previousState = await getDoc('meta', 'sourceState') || {};
  const indexText = await fetchAllowed('data/daily/index.json', failures);
  const index = jsonOrThrow(indexText, 'daily index');
  if (!index || !Array.isArray(index.dates)) throw new Error('invalid daily index');
  const lessonState = await syncLessons(index, previousState, counts, failures);
  const { lessonsPending } = lessonState;
  let contentChanged = !!previousState.contentChanged || counts.lessonsUpdated > 0;
  await putDoc('meta', 'sourceState', {
    ...documentFields(previousState), ...lessonState, contentChanged, updatedAt: new Date().toISOString()
  });

  try { await syncProfile(); }
  catch (_) { failures.push('data/vocab-profile.json: 私人画像同步失败'); }

  let latest = [];
  let history = [];
  let latestHash = previousState.latestHash;
  let historyHash = previousState.historyHash;
  let latestRead = false;
  let historyRead = false;
  try {
    const latestText = await fetchAllowed('data/extensive-reading-data.js', failures);
    latestHash = crypto.createHash('sha256').update(latestText).digest('hex');
    latest = parseAssignment(latestText, 'EXTENSIVE_READING_DB');
    if (!Array.isArray(latest)) throw new Error('invalid latest reading data');
    latestRead = true;
  } catch (error) { failures.push('data/extensive-reading-data.js: ' + error.message); }
  try {
    const historyText = await fetchAllowed('data/extensive-reading-history.js', failures);
    historyHash = crypto.createHash('sha256').update(historyText).digest('hex');
    history = parseAssignment(historyText, 'EXTENSIVE_READING_HISTORY_INDEX');
    if (!Array.isArray(history)) throw new Error('invalid reading history index');
    historyRead = true;
  } catch (error) { failures.push('data/extensive-reading-history.js: ' + error.message); }

  let archiveScanComplete = historyRead && previousState.historyHash === historyHash;
  let latestSyncComplete = latestRead;
  if (latestRead || historyRead) {
    const previousReadingIndex = await getDoc('meta', 'readingIndex') || { today: [], history: [] };
    const readingIndex = {
      today: latestRead ? latest.map(item => ({ id: item.id, date: item.date, title: item.title, title_cn: item.title_cn,
        category: item.category || '', level: item.level || '', minutes: item.minutes || 0 })) : previousReadingIndex.today || [],
      history: historyRead ? history : previousReadingIndex.history || []
    };
    await putDoc('meta', 'readingIndex', { ...readingIndex, syncedAt: new Date().toISOString() });
    const pendingArchiveRun = previousState.pendingHistoryHash === historyHash;
    const scanArchives = historyRead && previousState.historyHash !== historyHash;
    let archiveCursor = pendingArchiveRun ? previousState.archiveCursor || 0 : 0;
    archiveScanComplete = archiveScanComplete || !scanArchives;
    if (scanArchives) {
      const archivePaths = history.map(item => item.path).filter(path => allowedPath(path) && /^data\/extensive-reading-history\/[\w-]+\.js$/.test(path));
      const archiveBatch = archivePaths.slice(archiveCursor, Math.min(archiveCursor + 1, archivePaths.length));
      const readingItems = latestRead ? latest.slice() : [];
      const archiveErrors = await boundedMap(archiveBatch, 3, async path => {
        const text = await fetchAllowed(path, failures);
        const items = parseAssignment(text, 'EXTENSIVE_READING_ARCHIVE_ITEM');
        readingItems.push(...(Array.isArray(items) ? items : [items]));
      });
      archiveErrors.forEach(row => failures.push(row.item + ': ' + row.error));
      const itemErrors = await boundedMap(readingItems, 3, item => syncReadingItem(item, counts));
      itemErrors.forEach(row => failures.push('reading item: ' + row.error));
      if (itemErrors.length) latestSyncComplete = false;
      contentChanged = contentChanged || counts.readingUpdated > 0 || itemErrors.length > 0;
      if (!archiveErrors.length && !itemErrors.length) archiveCursor += archiveBatch.length;
      archiveScanComplete = archiveCursor >= archivePaths.length;
      await putDoc('meta', 'sourceState', {
        ...documentFields(previousState),
        ...lessonState,
        pendingHistoryHash: archiveScanComplete ? '' : historyHash,
        archiveCursor: archiveScanComplete ? 0 : archiveCursor,
        historyHash: archiveScanComplete ? historyHash : previousState.historyHash || '',
        latestHash: latestSyncComplete ? latestHash : previousState.latestHash || '',
        contentChanged,
        phrasesReady: !!previousState.phrasesReady,
        updatedAt: new Date().toISOString()
      });
      if (!archiveScanComplete) {
        const log = { startedAt, finishedAt: new Date().toISOString(), lessonsAdded: counts.lessonsAdded,
          lessonsUpdated: counts.lessonsUpdated, readingAdded: counts.readingAdded, readingUpdated: counts.readingUpdated,
          phraseCount: 0, lessonsPending, phase: 'reading', progress: archiveCursor + '/' + archivePaths.length,
          failedAddresses: failures.slice(0, 100) };
        await putDoc('meta', 'syncLogLatest', log);
        const oldLog = await getDoc('meta', 'syncLog');
        const rows = Array.isArray(oldLog && oldLog.rows) ? oldLog.rows : [];
        rows.unshift(log);
        await putDoc('meta', 'syncLog', { rows: rows.slice(0, 20), syncedAt: new Date().toISOString() });
        return { ...counts, lessonsPending, phase: 'reading', progress: archiveCursor + '/' + archivePaths.length,
          failureCount: failures.length, failedAddresses: failures.slice(0, 100) };
      }
    } else {
      archiveScanComplete = true;
      const readingItems = latestRead ? latest : [];
      const itemErrors = await boundedMap(readingItems, 8, item => syncReadingItem(item, counts));
      itemErrors.forEach(row => failures.push('reading item: ' + row.error));
      if (itemErrors.length) latestSyncComplete = false;
      contentChanged = contentChanged || counts.readingUpdated > 0 || itemErrors.length > 0;
    }
  }

  if (contentChanged || !previousState.phrasesReady || previousState.phraseRulesVersion !== PHRASE_RULES_VERSION) {
    const lessonDocs = await allDocs('lessons');
    const storedReading = await allDocs('reading');
    const phraseRows = [];
    lessonDocs.forEach(lesson => {
      if (lesson && lesson.date && lesson.session) phraseRows.push(...phrases.collect({ lesson }));
    });
    storedReading.forEach(item => phraseRows.push(...phrases.collect({ reading: item })));
    await writePhrases(phrases.dedupe(phraseRows), counts);
  } else {
    const phraseIndex = await getDoc('meta', 'phrasesIndex');
    counts.phraseCount = phraseIndex && phraseIndex.count || 0;
  }
  await putDoc('meta', 'sourceState', {
    ...lessonState,
    latestHash: latestSyncComplete ? latestHash : previousState.latestHash || '',
    historyHash: archiveScanComplete ? historyHash : previousState.historyHash || '',
    pendingHistoryHash: '',
    archiveCursor: 0,
    contentChanged: false,
    phrasesReady: true,
    phraseRulesVersion: PHRASE_RULES_VERSION,
    updatedAt: new Date().toISOString()
  });

  const log = { startedAt, finishedAt: new Date().toISOString(), lessonsAdded: counts.lessonsAdded,
    lessonsUpdated: counts.lessonsUpdated, readingAdded: counts.readingAdded, readingUpdated: counts.readingUpdated,
    phraseCount: counts.phraseCount, lessonsPending, failedAddresses: failures.slice(0, 100) };
  await putDoc('meta', 'syncLogLatest', log);
  const oldLog = await getDoc('meta', 'syncLog');
  const rows = Array.isArray(oldLog && oldLog.rows) ? oldLog.rows : [];
  rows.unshift(log);
  await putDoc('meta', 'syncLog', { rows: rows.slice(0, 20), syncedAt: new Date().toISOString() });
  return { ...counts, lessonsPending, failureCount: failures.length, failedAddresses: failures.slice(0, 100) };
};
