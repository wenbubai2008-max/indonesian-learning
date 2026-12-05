const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const source = file => fs.readFileSync(path.join(root, 'data/daily', file), 'utf8');
const index = JSON.parse(source('index.json'));
const latest = index.dates.slice().reverse().find(row => row.am);
const date = latest.date;
const lessons = {};
for (const session of ['am', 'pm']) {
  if (latest[session]) lessons[date + '-' + session] = JSON.parse(source(date + '-' + session + '.json'));
}
Date.now = () => Date.parse(date + 'T12:00:00Z');

// Exercise the same startup code with these newer built-ins absent.
Array.prototype.flatMap = undefined;
String.prototype.matchAll = undefined;
Object.fromEntries = undefined;
Promise.allSettled = undefined;
Promise.prototype.finally = undefined;
const NativeRegExp = RegExp;
global.RegExp = class extends NativeRegExp {
  constructor(pattern, flags) {
    if (typeof pattern === 'string' && pattern.includes('\\p{')) {
      throw new SyntaxError('Invalid property name in character class');
    }
    super(pattern, flags);
  }
};

const storage = new Map();
let indexReads = 0;
global.wx = {
  getStorageSync: key => storage.get(key),
  setStorageSync: (key, value) => storage.set(key, value),
  cloud: {
    database: () => ({
      collection: name => ({
        doc: id => ({
          async get() {
            if (name === 'meta' && id === 'index') {
              indexReads++;
              return { data: index };
            }
            if (name === 'meta' && id === 'readingIndex') return { data: { today: [] } };
            if (name === 'lessons' && lessons[id]) return { data: lessons[id] };
            throw new Error('Unexpected cloud read: ' + name + '/' + id);
          }
        })
      })
    })
  }
};

let page;
global.Page = config => {
  page = { ...config, data: { ...config.data }, setData(next) { Object.assign(this.data, next); } };
};

async function main() {
  const { normalize, stableId } = require('../client/utils/cards');
  assert.equal(normalize('“DITIPU”…💡 ＋ １２３。'), 'ditipu 123');
  assert.equal(stableId('s', 'Ditipu! 💡'), stableId('s', 'ditipu'));
  const { wholeWord } = require('../client/utils/segments');
  const word = wholeWord('ditipu');
  assert(word.test('Saya DITIPU!'));
  assert(!word.test('mudahditipu'));
  assert(!word.test('ditipu2'));
  assert(!word.test('ditipu骗'));
  assert.equal('Saya ditipu.'.replace(word, '$1____'), 'Saya ____.');
  require('../client/pages/today/index');
  page.onLoad();
  page.onShow();
  assert.match(page.data.titleDate, /月\d+日 周/);
  assert(page.refreshTask, 'The cloud refresh starts on a cold launch');
  await page.refreshTask;
  assert.equal(indexReads, 1);
  assert.equal(page.data.busy, false);
  assert.equal(page.data.offline, false);
  assert.equal(page.data.lessonViews[0].available, true);
  assert(page.data.groupCount > 0);
  console.log('通过：无缓存、缺少较新 JavaScript 方法时，首页显示日期、早课和刷卡入口');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
