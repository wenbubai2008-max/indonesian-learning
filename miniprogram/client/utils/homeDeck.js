const { card, normalize, stableId } = require('./cards');
const { shiftDate } = require('./date');
const { wholeWord } = require('./segments');

const GROUP_SIZE = 15;
const labels = { word: '词卡', sentence: '句卡', recall: '回想卡', contrast: '易混卡' };

function focusCards(words, phraseRows, state, today) {
  const cutoff = shiftDate(today, -2);
  if (!words.length) return [];
  const examples = phraseRows.map(row => ({ ...row, normalized: normalize(row.id) }));
  return words.slice().sort((a, b) => b.score - a.score).map(row => {
    const id = stableId('w', row.word);
    if (id === 'w:' || state[id] && state[id].last >= cutoff) return null;
    const match = wholeWord(normalize(row.word));
    const example = examples.find(phrase => match.test(phrase.normalized));
    return card('word', row.cn, row.word, '网站画像 · 仅你可见', {
      id, privateSource: true, seconds: 20, example: example && example.id || '', exampleCn: example && example.cn || ''
    });
  }).filter(Boolean);
}

function unique(cards) {
  const seen = new Set();
  return cards.filter(item => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function mix(cards) {
  const remaining = cards.slice();
  const mixed = [];
  const counts = {};
  for (const item of remaining) counts[item.kind] = (counts[item.kind] || 0) + 1;
  let last = '';
  let run = 0;
  while (remaining.length) {
    if (mixed.length % GROUP_SIZE === 0) run = 0;
    const chosen = remaining.findIndex((item, index) => {
      if (run >= 2 && item.kind === last) return false;
      if (index > 0 && item.kind === remaining[0].kind) return false;
      const nextRun = run && item.kind === last ? run + 1 : 1;
      return Object.keys(counts).every(kind => {
        const left = counts[kind] - Number(kind === item.kind);
        return left <= (remaining.length - left) * 2 - (kind === item.kind ? nextRun : 0);
      });
    });
    const fallback = run >= 2 ? remaining.findIndex(item => item.kind !== last) : 0;
    const [item] = remaining.splice(chosen >= 0 ? chosen : Math.max(0, fallback), 1);
    counts[item.kind]--;
    run = item.kind === last ? run + 1 : 1;
    last = item.kind;
    mixed.push(item);
  }
  return mixed;
}

function build({ today, owner, candidates, words, phraseRows, stars, state, rated }) {
  const current = new Map(candidates.filter(item => item.id).map(item => [item.id, item]));
  const due = Object.entries(state)
    .filter(([id, value]) => value.due <= today && (current.has(id) || value.front && value.back))
    .sort(([, a], [, b]) => a.due.localeCompare(b.due) || a.last.localeCompare(b.last))
    .map(([id, value]) => current.get(id) || {
      ...value, id, label: labels[value.kind], seconds: value.kind === 'word' ? 20 : 30
    });
  const mistakes = due.filter(item => state[item.id].lapses > 0);
  const weak = owner ? unique(focusCards(words, phraseRows, state, today)) : mistakes;
  const dueIds = new Set(due.map(item => item.id));
  const weakIds = new Set(weak.map(item => item.id));
  const fresh = unique(candidates.filter(item => ['word', 'sentence', 'contrast'].includes(item.kind) &&
    !rated.has(item.id) && !(state[item.id] && state[item.id].last === today)));
  const newWords = fresh.filter(item => item.kind === 'word');
  const sentences = unique(candidates.filter(item => item.kind === 'sentence').concat(
    phraseRows.filter(row => stars[row.key]).map(row =>
      card('sentence', row.cn, row.id, '收藏句子', { id: row.key, note: row.note })).filter(Boolean)));
  const contrast = unique(candidates.filter(item => item.kind === 'contrast'));
  const main = unique(due.concat(weak, fresh));
  return {
    queues: { main, weak, words: newWords, sentences, contrast },
    counts: {
      due: owner ? due.length : due.length - mistakes.length,
      weak: owner ? weak.filter(item => !dueIds.has(item.id)).length : mistakes.length,
      fresh: fresh.filter(item => !dueIds.has(item.id) && !weakIds.has(item.id)).length
    }
  };
}

function groups(cards) {
  const mixed = mix(cards);
  const result = [];
  for (let offset = 0; offset < mixed.length; offset += GROUP_SIZE) result.push(mixed.slice(offset, offset + GROUP_SIZE));
  return result;
}

module.exports = { build, focusCards, groups, GROUP_SIZE };
