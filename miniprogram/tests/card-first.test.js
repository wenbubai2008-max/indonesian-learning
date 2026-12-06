const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const path = require('node:path');
const { build, focusCards, groups } = require('../client/utils/homeDeck');
const { stableId } = require('../client/utils/cards');
const { jakartaDate } = require('../client/utils/date');
const { checkIdentity, isDevelopment } = require('../client/utils/identity');
const study = require('../client/utils/study');
const srs = require('../client/utils/srs');

const today = '2026-12-06';
const word = (id, kind = 'word') => ({ id, kind, front: '中文', back: 'contoh' });
const due = (lapses, last = '2026-12-03') => ({ ...word(), due: today, last, lapses });
const options = { today, candidates: [], words: [], phraseRows: [], stars: {}, state: {}, rated: new Set() };

test('learner queue separates due cards from forgotten cards and deduplicates today’s cards', () => {
  const result = build({ ...options, candidates: [word('w:new'), word('w:new'), word('s:seen', 'sentence'), word('w:forgot')],
    rated: new Set(['s:seen']), state: { 'w:due': due(0), 'w:forgot': due(1) } });
  assert.deepEqual(result.queues.main.map(card => card.id), ['w:due', 'w:forgot', 'w:new']);
  assert.deepEqual(result.queues.weak.map(card => card.id), ['w:forgot']);
  assert.deepEqual(result.counts, { due: 1, weak: 1, fresh: 1 });
});

test('owner queue sorts focus words by score, skips recent ones, and shares IDs with course words', () => {
  const focus = [['NAMUN', '然而', 3], ['mau', '想要', 20], ['sampai', '直到', 10]]
    .map(([word, cn, score]) => ({ word, cn, score }));
  const state = { 'w:mau': due(5, '2026-12-04') };
  const rows = [{ id: 'Sampaikah?', cn: '错误匹配' }, { id: 'SAMPAI, jam delapan.', cn: '到八点' }];
  const cards = focusCards(focus, rows, state, today);
  assert.deepEqual(cards.map(card => [card.id, card.exampleCn]), [[stableId('w', 'sampai'), '到八点'], ['w:namun', '']]);
  const result = build({ ...options, owner: true, words: focus, state,
    candidates: [word('w:sampai'), word('s:new', 'sentence')], phraseRows: rows });
  assert.deepEqual(result.queues.main.map(card => card.id), ['w:mau', 'w:sampai', 'w:namun', 's:new']);
  assert.deepEqual(result.counts, { due: 1, weak: 2, fresh: 1 });
});

test('focus scoring keeps the shared schedule without copying private examples or translations into public card content', () => {
  const [card] = focusCards([{ word: 'contoh', cn: '例', score: 3 }], [], {}, today);
  const score = srs.schedule(card, 'forgot', '2026-12-05');
  assert.equal(score.front, '');
  assert.equal(score.back, '');
  assert.deepEqual(build({ ...options, state: { [card.id]: score } }).queues.main, []);
  assert.equal(build({ ...options, state: { [card.id]: score },
    candidates: [word(card.id)] }).queues.main[0].id, card.id);
});

test('groups contain up to 15 cards with no triple when the mix permits', () => {
  const cards = Array.from({ length: 34 }, (_, i) => word('card-' + i, i < 15 ? 'word' : i < 26 ? 'sentence' : 'contrast'));
  const result = groups(cards);
  assert.deepEqual(result.map(group => group.length), [15, 15, 4]);
  assert.equal(new Set(result.flat().map(card => card.id)).size, 34);
  for (const group of result) {
    for (let i = 2; i < group.length; i++) {
      assert.equal(group[i].kind === group[i - 1].kind && group[i].kind === group[i - 2].kind, false);
    }
  }
  assert.deepEqual(groups(build(options).queues.main), []);
});

test('daily targets, distinct ratings, and consecutive days follow Jakarta midnight', () => {
  const storage = new Map();
  global.wx = { getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value) };
  const before = jakartaDate(Date.parse('2026-12-06T16:59:59Z'));
  const after = jakartaDate(Date.parse('2026-12-06T17:00:00Z'));
  assert.equal(before, '2026-12-06');
  assert.equal(after, '2026-12-07');
  const old = { 'w:previous': { last: '2026-12-05' } };
  study.record(word('w:a'), before, old);
  study.record(word('w:a'), before, old);
  assert.deepEqual([study.progress(study.history(), before, true).rated, study.progress(study.history(), before, true).target], [1, 30]);
  assert.equal(study.progress(study.history(), after, false).streak, 0);
  study.record(word('w:b'), after, {});
  const result = study.progress(study.history(), after, false);
  assert.deepEqual([result.target, result.studyDays, result.uniqueCards, result.streak], [20, 3, 3, 3]);
});

test('identity falls back on unavailable cloud, rejection, and late response', async () => {
  const api = callFunction => ({ cloud: { callFunction } });
  assert.equal(await checkIdentity({}), false);
  assert.equal(await checkIdentity(api(() => Promise.reject(new Error('offline')))), false);
  assert.equal(await checkIdentity(api(() => new Promise(resolve => setTimeout(() => resolve({ result: { isOwner: true } }), 20))), 1), false);
  assert.equal(await checkIdentity(api(async () => ({ result: { isOwner: true } }))), true);
  for (const envVersion of ['develop', 'trial', 'release']) {
    assert.equal(isDevelopment({ getAccountInfoSync: () => ({ miniProgram: { envVersion } }) }), envVersion === 'develop');
  }
  assert.equal(isDevelopment({}), false);
});

test('preview cannot elevate learner or operate in the trial and release builds, and update stays optional', () => {
  let app;
  let envVersion = 'trial';
  let onReady, modal;
  let applied = 0;
  global.App = model => { app = model; };
  global.wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion } }), canIUse: () => true,
    getUpdateManager: () => ({ onUpdateReady: handler => { onReady = handler; }, onUpdateFailed() {}, applyUpdate() { applied++; } }),
    showModal: options => { modal = options; }
  };
  require('../client/app');
  app.globalData.isOwner = true;
  app.previewLearner(true);
  assert.equal(app.globalData.previewLearner, false);
  envVersion = 'release';
  app.previewLearner(true);
  assert.equal(app.globalData.previewLearner, false);
  envVersion = 'develop';
  app.globalData.isOwner = false;
  app.previewLearner(true);
  assert.equal(app.globalData.previewLearner, false);
  app.globalData.isOwner = app.globalData.canPreview = true;
  app.previewLearner(true);
  assert.equal(app.isOwnerView(), false);
  app.previewLearner(false);
  assert.equal(app.isOwnerView(), true);
  app.listenForUpdate();
  onReady();
  assert.equal(modal.title, '发现新版本');
  modal.success({ confirm: false });
  assert.equal(applied, 0);
  modal.success({ confirm: true });
  assert.equal(applied, 1);
});

test('cloud identity and ownerData trust cloud context only, reject absent configuration and do not read the database for other callers', async () => {
  let openid = 'mock-learner';
  let reads = 0;
  const data = { taught_total: 20, focus_words: [{ word: 'contoh', cn: '例', score: 2, signals: [], extra: 1 }], extra: 2 };
  const sdk = {
    init() {}, getWXContext: () => ({ OPENID: openid }),
    database: () => {
      reads++;
      return { collection: name => {
        assert.equal(name, 'private');
        return { doc: id => { assert.equal(id, 'profile'); return { get: async () => ({ data }) }; } };
      } };
    }
  };
  const originalLoad = Module._load;
  const previousOwner = process.env.OWNER_OPENID;
  try {
    Module._load = function (request, ...args) {
      return request === 'wx-server-sdk' ? sdk : originalLoad.call(this, request, ...args);
    };
    const identity = require(path.join(__dirname, '../cloudfunctions/identity')).main;
    const ownerData = require(path.join(__dirname, '../cloudfunctions/ownerData')).main;
    delete process.env.OWNER_OPENID;
    assert.deepEqual(await identity(), { isOwner: false });
    assert.deepEqual(await ownerData(), { ok: false });
    process.env.OWNER_OPENID = 'mock-owner';
    assert.deepEqual(await identity({ OPENID: 'mock-owner' }), { isOwner: false });
    assert.deepEqual(await ownerData({ OPENID: 'mock-owner' }), { ok: false });
    assert.equal(reads, 0);
    openid = 'mock-owner';
    assert.deepEqual(await identity(), { isOwner: true });
    const result = await ownerData();
    assert.equal(result.ok, true);
    assert.equal(result.profile.extra, undefined);
    assert.deepEqual(result.profile.focus_words, [{ word: 'contoh', cn: '例', score: 2, signals: [] }]);
  } finally {
    Module._load = originalLoad;
    if (previousOwner === undefined) delete process.env.OWNER_OPENID;
    else process.env.OWNER_OPENID = previousOwner;
  }
});
