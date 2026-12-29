#!/usr/bin/env node
'use strict';
/**
 * Confusable-word relation index builder.
 *
 * Pool scope (strictly bounded per user decision 2026-12-27):
 *   1. Original vocabulary sources: data/master-vocab-data*.js
 *   2. Curated BIPA import: data/master-vocab-secondary.js
 *   3. Formally taught daily words (incl. review-phase newly added theme/unfamiliar words): data/daily-vocab-data.js
 *
 * Metadata-only enrichment (never adds outside/untaught words):
 *   - data/weakness-sync.json (status, active/mastered, excluded, wrong_count, last_wrong)
 *   - data/oral-vocab-candidates.js (oral/formal register links)
 *   - root-families/roots.json (root metadata)
 *   - data/relations.json (curated pairs whose members are all inside the bounded pool)
 *
 * Maintenance policy:
 *  - Idempotent: if vocab_fingerprint is unchanged and < 30 days since last_full_scan_at (and no --force),
 *    keeps existing generated_at and makes zero diff.
 *  - Incremental: when words are added or cn/root changed, recomputes relations involving changed words
 *    against the bounded pool and merges cleanly.
 *  - Periodic full scan: automatically runs a full rescan if >= 30 days elapsed or schema version changed.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const REPO = path.resolve(__dirname, '..', '..');
const DEFAULT_OUT = path.join(REPO, 'data', 'confusable-words-index.json');
const SCHEMA_VERSION = 2;
const RESCAN_DAYS = 30;

function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,!?;:，。！？；：“”"'‘’()（）]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sha12(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 12);
}

function loadJsArray(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const code = fs.readFileSync(filePath, 'utf8');
  const sb = { window: {}, globalThis: {} };
  vm.runInNewContext(code, sb);
  for (const k of Object.keys(sb)) {
    if (Array.isArray(sb[k])) return sb[k];
  }
  for (const k of Object.keys(sb.window)) {
    if (Array.isArray(sb.window[k])) return sb.window[k];
  }
  return [];
}

function loadJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function loadAllVocab(root = REPO) {
  const pool = new Map();
  const sourceCounts = {
    seed_vocab: 0,
    bipa_import: 0,
    daily_taught: 0,
    additional_admission: 0,
    weakness_enriched: 0,
    oral_enriched: 0,
    root_families_enriched: 0
  };

  function applyInfo(rec, info, sourceName) {
    rec.sources.add(sourceName);
    if (info.cn && (!rec.cn || info.preferCn)) rec.cn = String(info.cn).trim();
    if (info.en && (!rec.en || info.preferEn)) rec.en = String(info.en).trim();
    if (info.root && !rec.root) rec.root = norm(info.root);
    if (info.oral && !rec.oral) rec.oral = norm(info.oral);
    if (info.formal && !rec.formal) rec.formal = norm(info.formal);
    if (info.register && !rec.register) rec.register = String(info.register).trim();
    if (info.taught) rec.taught = true;
    if (info.status) rec.status = info.status;
    if (info.excluded) rec.excluded = true;
    if (Number.isFinite(info.wrong_count) && info.wrong_count > rec.wrong_count) rec.wrong_count = info.wrong_count;
    if (info.last_wrong && String(info.last_wrong) > rec.last_wrong) rec.last_wrong = String(info.last_wrong);
  }

  function upsert(rawWord, info, sourceName) {
    const w = norm(rawWord);
    if (!w || w.length < 2 || /\d/.test(w)) return;
    let rec = pool.get(w);
    if (!rec) {
      rec = {
        word: w,
        cn: '',
        en: '',
        root: '',
        oral: '',
        formal: '',
        register: '',
        sources: new Set(),
        taught: false,
        status: 'unseen',
        excluded: false,
        wrong_count: 0,
        last_wrong: ''
      };
      pool.set(w, rec);
    }
    applyInfo(rec, info, sourceName);
  }

  function enrichExisting(rawWord, info, sourceName) {
    const w = norm(rawWord);
    if (!w || !pool.has(w)) return false;
    applyInfo(pool.get(w), info, sourceName);
    return true;
  }

  // 1. Original vocabulary sources
  for (const f of ['data/master-vocab-data.js', 'data/master-vocab-data-2.js', 'data/master-vocab-data-3.js']) {
    const arr = loadJsArray(path.join(root, f));
    for (const item of arr) {
      const w = Array.isArray(item) ? item[0] : item && item.word;
      const cn = Array.isArray(item) ? item[1] : item && item.cn;
      if (w) {
        sourceCounts.seed_vocab++;
        upsert(w, { cn }, 'seed_vocab');
      }
    }
  }

  // 2. Curated BIPA import
  for (const item of loadJsArray(path.join(root, 'data/master-vocab-secondary.js'))) {
    if (item && item.word) {
      sourceCounts.bipa_import++;
      upsert(item.word, { cn: item.cn, en: item.en, root: item.root }, 'bipa_import');
    }
  }

  // 3. Formally taught daily lesson words (including review-phase newly added theme/unfamiliar words)
  for (const item of loadJsArray(path.join(root, 'data/daily-vocab-data.js'))) {
    if (item && item.word) {
      sourceCounts.daily_taught++;
      upsert(item.word, { cn: item.cn, en: item.en, root: item.root, taught: true, preferCn: true }, 'daily_taught');
    }
  }

  const runtime=loadJson(path.join(root,'data/learning-runtime.json'));
  for(const row of runtime?.additional_admissions||[]){
    if(row?.[0]){sourceCounts.additional_admission++;upsert(row[0],{cn:row[1]},'additional_admission');}
  }
  // Metadata-only enrichment (never adds unadmitted words to pool)
  for (const item of loadJsArray(path.join(root, 'data/oral-vocab-candidates.js'))) {
    if (item && item.word) {
      if (enrichExisting(item.word, { cn: item.cn, en: item.en, root: item.root, oral: item.oral, register: item.register }, 'oral_enriched')) {
        sourceCounts.oral_enriched++;
      }
      if (item.oral && norm(item.oral) !== norm(item.word)) {
        if (enrichExisting(item.oral, { cn: item.cn, en: item.en, root: item.root, formal: item.word, register: '口语' }, 'oral_enriched')) {
          sourceCounts.oral_enriched++;
        }
      }
    }
  }

  const { isExcludedRecord, unifiedStatusForRecord } = require('./unified-status');
  const wk = loadJson(path.join(root, 'data/weakness-sync.json'));
  const wkWords = (wk && wk.words) || {};
  for (const [k, v] of Object.entries(wkWords)) {
    if (!v || typeof v !== 'object') continue;
    const excluded = isExcludedRecord(v);
    if (enrichExisting(v.word || k, {
      cn: v.cn,
      en: v.en,
      root: v.root,
      status: unifiedStatusForRecord(v),
      excluded,
      wrong_count: Number(v.wrong_count) || 0,
      last_wrong: v.last_wrong || ''
    }, 'weakness_enriched')) {
      sourceCounts.weakness_enriched++;
    }
  }

  const rf = loadJson(path.join(root, 'root-families/roots.json'));
  for (const fam of (rf && rf.families) || []) {
    const r = norm(fam.root || fam.id);
    for (const d of fam.forms || fam.derivatives || fam.words || fam.items || []) {
      const w = norm(typeof d === 'string' ? d : d && (d.word || d.id || d.form));
      if (!w) continue;
      if (enrichExisting(w, { root: r }, 'root_families_enriched')) {
        sourceCounts.root_families_enriched++;
      }
    }
  }

  return { pool, sourceCounts };
}

// ---------- Phonetic & edit-distance helpers ----------
function levenshtein(a, b) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 2) return 99;
  const prev = new Array(lb + 1);
  const curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

function isAdjacentTransposition(a, b) {
  if (a.length !== b.length || a.length < 4) return false;
  const diffs = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length > 2) return false;
  }
  return diffs.length === 2 && diffs[1] === diffs[0] + 1 && a[diffs[0]] === b[diffs[1]] && a[diffs[1]] === b[diffs[0]];
}

function phoneticKey(w) {
  return w
    .replace(/kh/g, 'k')
    .replace(/sy/g, 's')
    .replace(/ny/g, 'N')
    .replace(/ng/g, 'G')
    .replace(/[fv]/g, 'p')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k');
}

function cnTokens(cn) {
  return String(cn || '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .split(/[；;、,，/｜|。\s]+/)
    .map(x => x.trim())
    .filter(x => x.length >= 2);
}

function sameMeaningVariant(a, b) {
  const ta = new Set(cnTokens(a.cn));
  const tb = new Set(cnTokens(b.cn));
  if (!ta.size || !tb.size) return false;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  // Pure spelling variant (e.g. apotek/apotik, antrean/antrian)
  return inter > 0 && inter === Math.min(ta.size, tb.size) && levenshtein(a.word, b.word) <= 1;
}

function posHint(w) {
  if (w.includes(' ')) return 'phrase';
  if (/^(me|ber|ter|di|ke)/.test(w) && /(kan|i)$/.test(w)) return 'verb';
  if (/^(me|ber|di)/.test(w)) return 'verb';
  if (/^(pe|ke).*(an)$/.test(w) || /(an|nya)$/.test(w)) return 'noun';
  return 'other';
}

// Curated high-pedagogical-value seeds (only kept when member words exist in the real unified pool).
const CURATED_SEEDS = [
  // A. look_sound
  { words: ['memilih', 'memilah'], type: 'look_sound', core_diff: 'memilih=从多个选项里挑选；memilah=把混在一起的东西按类别分拣', value: 5 },
  { words: ['mengenali', 'mengenai'], type: 'look_sound', core_diff: 'mengenali=认出、辨认出；mengenai=关于……（介词）或击中', value: 5 },
  { words: ['mencari', 'mencuri'], type: 'look_sound', core_diff: 'mencari=寻找；mencuri=偷窃，仅差一个元音', value: 5 },
  { words: ['menata', 'menatap'], type: 'look_sound', core_diff: 'menata=整理摆放；menatap=凝视、盯着看', value: 5 },
  { words: ['tubuh', 'tumbuh'], type: 'look_sound', core_diff: 'tubuh=身体；tumbuh=生长、成长', value: 5 },
  { words: ['halus', 'hapus'], type: 'look_sound', core_diff: 'halus=细腻/柔和/温和；hapus=删除/擦掉', value: 5 },
  { words: ['mengetik', 'mengetuk'], type: 'look_sound', core_diff: 'mengetik=打字；mengetuk=敲（门、桌）', value: 5 },
  { words: ['menyatakan', 'menyalakan'], type: 'look_sound', core_diff: 'menyatakan=声明/表示；menyalakan=打开（灯、火、电器）', value: 5 },
  { words: ['mematikan', 'memastikan'], type: 'look_sound', core_diff: 'mematikan=关掉（灯/机器）；memastikan=确认/确保', value: 5 },
  { words: ['minta', 'minat'], type: 'look_sound', core_diff: 'minta=请求/要；minat=兴趣/意愿（字母换位）', value: 5 },
  { words: ['beli', 'beri'], type: 'look_sound', core_diff: 'beli=买；beri=给（l/r 音近易混）', value: 5 },
  { words: ['bawa', 'bawah'], type: 'look_sound', core_diff: 'bawa=携带/拿；bawah=下面（末尾 h 发音区别）', value: 5 },
  { words: ['marah', 'murah'], type: 'look_sound', core_diff: 'marah=生气；murah=便宜', value: 5 },
  { words: ['barang', 'bareng'], type: 'look_sound', core_diff: 'barang=物品/货物；bareng=一起（口语）', value: 5 },
  { words: ['keras', 'kertas'], type: 'look_sound', core_diff: 'keras=硬/大声/严厉；kertas=纸', value: 5 },
  { words: ['lupa', 'luka'], type: 'look_sound', core_diff: 'lupa=忘记；luka=伤口/受伤', value: 5 },
  { words: ['salah', 'salat'], type: 'look_sound', core_diff: 'salah=错；salat=礼拜', value: 4 },
  { words: ['tinggal', 'tanggal'], type: 'look_sound', core_diff: 'tinggal=居住/剩下；tanggal=日期', value: 5 },
  { words: ['kirim', 'krim'], type: 'look_sound', core_diff: 'kirim=寄/发送；krim=奶油/乳霜', value: 4 },
  { words: ['tunggu', 'ganggu'], type: 'look_sound', core_diff: 'tunggu=等待；ganggu=打扰/妨碍', value: 4 },
  { words: ['antar', 'antara'], type: 'look_sound', core_diff: 'antar=送/接送；antara=在……之间', value: 5 },
  { words: ['berat', 'berkat'], type: 'look_sound', core_diff: 'berat=重/沉重；berkat=多亏/祝福', value: 4 },
  { words: ['keluar', 'keluarga'], type: 'look_sound', core_diff: 'keluar=出去/出来；keluarga=家人/家庭', value: 4 },
  { words: ['tutup', 'tetap'], type: 'look_sound', core_diff: 'tutup=关闭；tetap=仍然/保持不变', value: 4 },
  { words: ['siap', 'siapa'], type: 'look_sound', core_diff: 'siap=准备好；siapa=谁', value: 4 },
  { words: ['masa', 'masak'], type: 'look_sound', core_diff: 'masa=时期/难道（masa sih）；masak=做饭', value: 5 },
  { words: ['ramai', 'ramah'], type: 'look_sound', core_diff: 'ramai=热闹/人多；ramah=友好/亲切', value: 5 },
  { words: ['sabar', 'kabar'], type: 'look_sound', core_diff: 'sabar=耐心；kabar=消息/近况', value: 4 },
  { words: ['pesan', 'kesan'], type: 'look_sound', core_diff: 'pesan=点单/留言/嘱咐；kesan=印象', value: 5 },
  { words: ['hemat', 'hebat'], type: 'look_sound', core_diff: 'hemat=节省；hebat=厉害/了不起', value: 5 },
  { words: ['ajar', 'wajar'], type: 'look_sound', core_diff: 'ajar=教；wajar=正常/合情合理', value: 4 },
  { words: ['lolos', 'lulus'], type: 'look_sound', core_diff: 'lolos=过关/逃脱/进入下一轮；lulus=通过考试/毕业（选拔场合常可互换）', value: 5 },

  // B. near_synonym
  { words: ['menangani', 'mengatasi', 'menyelesaikan'], type: 'near_synonym', core_diff: 'menangani=接手处理；mengatasi=克服解决难题；menyelesaikan=把事情彻底做完结案', value: 5 },
  { words: ['mengenal', 'mengenali'], type: 'near_synonym', core_diff: 'mengenal=认识/了解（人或事物）；mengenali=一眼认出、辨认出特征', value: 5 },
  { words: ['mendengar', 'mendengarkan'], type: 'near_synonym', core_diff: 'mendengar=无意中听到；mendengarkan=专心倾听（音乐、解释）', value: 5 },
  { words: ['minat', 'niat'], type: 'near_synonym', core_diff: 'minat=兴趣/意愿；niat=打算/初衷/意图', value: 5 },
  { words: ['sungkan', 'malu', 'canggung'], type: 'near_synonym', core_diff: 'sungkan=客气不好意思麻烦别人；malu=害羞/丢脸；canggung=相处尴尬拘束', value: 5 },
  { words: ['capek', 'lelah', 'lemas'], type: 'near_synonym', core_diff: 'capek/lelah=疲劳劳累（口语/书面）；lemas=身体发软没力气', value: 5 },
  { words: ['takut', 'khawatir', 'cemas'], type: 'near_synonym', core_diff: 'takut=害怕恐惧；khawatir=担心出事；cemas=焦虑不安', value: 5 },
  { words: ['mengatur', 'menata', 'merapikan'], type: 'near_synonym', core_diff: 'mengatur=安排管理（时间/规则）；menata=布置摆放；merapikan=把凌乱收拾整齐', value: 5 },
  { words: ['kira', 'tebak'], type: 'near_synonym', core_diff: 'kira=有根据地估计/以为；tebak=凭直觉瞎猜/竞猜', value: 5 },
  { words: ['perlu', 'butuh'], type: 'near_synonym', core_diff: 'perlu=客观上有必要；butuh=个人实际急需/想要（口语更直接）', value: 5 },
  { words: ['gagal', 'kalah'], type: 'near_synonym', core_diff: 'gagal=未达成目标（无对手，如考试/计划）；kalah=在比赛或竞争中输给对手', value: 5 },
  { words: ['kesal', 'marah'], type: 'near_synonym', core_diff: 'kesal=心里烦躁恼火（不一定发火）；marah=真正生气发怒', value: 5 },
  { words: ['ragu', 'curiga'], type: 'near_synonym', core_diff: 'ragu=自己心里犹豫不确定；curiga=对别人动机起疑心、防备', value: 5 },
  { words: ['layanan', 'pelayanan'], type: 'near_synonym', core_diff: 'layanan=具体服务项目（如配送服务）；pelayanan=服务过程与接待态度', value: 5 },
  { words: ['melindungi', 'menjaga'], type: 'near_synonym', core_diff: 'melindungi=保护免受伤害；menjaga=看护/维持安全或健康状态', value: 5 },
  { words: ['pintar', 'cerdas', 'bijak'], type: 'near_synonym', core_diff: 'pintar=聪明会学（口语）；cerdas=聪慧敏捷（偏正式）；bijak=处事明智有分寸', value: 5 },
  { words: ['pegawai', 'karyawan'], type: 'near_synonym', core_diff: 'pegawai=职员/公务员（偏正式或公职）；karyawan=企业员工/公司职员', value: 5 },
  { words: ['memakai', 'menggunakan'], type: 'near_synonym', core_diff: 'memakai=穿戴或日常使用（口语常说 pakai）；menggunakan=使用（偏正式，多用于工具/方法）', value: 4 },
  { words: ['melihat', 'menonton'], type: 'near_synonym', core_diff: 'melihat=看到/查看；menonton=观看演出、电影、比赛', value: 5 },
  { words: ['mengerti', 'memahami'], type: 'near_synonym', core_diff: 'mengerti=听懂/明白意思（口语 ngerti）；memahami=深入理解背后的原因或处境', value: 5 },
  { words: ['tahu', 'kenal'], type: 'near_synonym', core_diff: 'tahu=知道（信息/事实）；kenal=认识（人/地方）', value: 5 },
  { words: ['bisa', 'boleh'], type: 'near_synonym', core_diff: 'bisa=有能力/客观上行得通；boleh=被允许/可以（礼貌请求）', value: 5 },
  { words: ['harus', 'perlu'], type: 'near_synonym', core_diff: 'harus=必须（强制）；perlu=需要（建议/必要性，语气更缓和）', value: 5 },
  { words: ['cepat', 'segera'], type: 'near_synonym', core_diff: 'cepat=速度快；segera=立刻、尽快（强调马上行动）', value: 5 },
  { words: ['kembali', 'pulang'], type: 'near_synonym', core_diff: 'kembali=回到某处/恢复原状；pulang=回家/回住处', value: 5 },
  { words: ['sampah', 'limbah'], type: 'near_synonym', core_diff: 'sampah=日常生活垃圾/杂物；limbah=工业、医疗或污水等废弃物', value: 5 },
  { words: ['pukul', 'menimpa'], type: 'near_synonym', core_diff: 'pukul/memukul=主动击打或敲打；menimpa=从上方掉下来砸到或遭遇灾祸', value: 5 },
  { words: ['rapi', 'bersih'], type: 'near_synonym', core_diff: 'rapi=整齐有条理；bersih=干净没有污垢', value: 5 },
  { words: ['mencoba', 'menguji'], type: 'near_synonym', core_diff: 'mencoba=亲自试试看；menguji=测试/检验质量或能力', value: 4 },
  { words: ['memutuskan', 'memilih'], type: 'near_synonym', core_diff: 'memutuskan=拍板做决定；memilih=在几个选项中挑选', value: 5 },
  { words: ['kebijakan', 'aturan'], type: 'near_synonym', core_diff: 'kebijakan=整体政策/方针；aturan=具体规则/条款', value: 4 },
  { words: ['berhenti', 'mengerem'], type: 'near_synonym', core_diff: 'berhenti=停下来（结果）；mengerem=踩刹车减速或制动（动作）', value: 5 },

  // C. same_root
  { words: ['menyerah', 'menyerahkan'], type: 'same_root', core_diff: 'menyerah=放弃/认输（不及物）；menyerahkan=把某物交给某人（及物）', value: 5 },
  { words: ['berkurang', 'mengurangi', 'kekurangan'], type: 'same_root', core_diff: 'berkurang=自行减少；mengurangi=主动削减；kekurangan=缺点/短缺', value: 5 },
  { words: ['bertambah', 'menambah', 'menambahkan'], type: 'same_root', core_diff: 'bertambah=自行增加；menambah=增加数量；menambahkan=把某项补充进去', value: 5 },
  { words: ['berkumpul', 'mengumpulkan'], type: 'same_root', core_diff: 'berkumpul=大家聚在一起；mengumpulkan=把人或东西收集齐', value: 5 },
  { words: ['bangun', 'membangun', 'bangunan'], type: 'same_root', core_diff: 'bangun=起床/醒来；membangun=建造/建设；bangunan=建筑物', value: 5 },
  { words: ['mengingat', 'mengingatkan'], type: 'same_root', core_diff: 'mengingat=自己记得/回想；mengingatkan=提醒别人', value: 5 },
  { words: ['meminjam', 'meminjamkan'], type: 'same_root', core_diff: 'meminjam=向别人借入；meminjamkan=借出给别人', value: 5 },
  { words: ['mengatur', 'aturan', 'pengaturan'], type: 'same_root', core_diff: 'mengatur=安排管理（动词）；aturan=规则（名词）；pengaturan=设置/调度过程', value: 5 },
  { words: ['pukul', 'memukul'], type: 'same_root', core_diff: 'pukul=数字前表“几点钟”或动词敲打；memukul=主动动词“打、击打”', value: 5 },
  { words: ['menjual', 'penjual', 'penjualan'], type: 'same_root', core_diff: 'menjual=卖（动词）；penjual=卖家（人）；penjualan=销售/销量（名词）', value: 5 },
  { words: ['membeli', 'pembeli', 'pembelian'], type: 'same_root', core_diff: 'membeli=买（动词）；pembeli=买家（人）；pembelian=购买行为（名词）', value: 5 },
  { words: ['mengirim', 'pengirim', 'pengiriman'], type: 'same_root', core_diff: 'mengirim=寄/发送（动词）；pengirim=寄件人；pengiriman=配送/寄送过程', value: 5 },
  { words: ['menulis', 'penulis', 'tulisan'], type: 'same_root', core_diff: 'menulis=写（动词）；penulis=作者；tulisan=字迹/文章', value: 5 },
  { words: ['membuka', 'dibuka', 'terbuka'], type: 'same_root', core_diff: 'membuka=主动打开；dibuka=被打开（动作）；terbuka=开着/开放的状态', value: 5 },
  { words: ['bijak', 'kebijakan'], type: 'same_root', core_diff: 'bijak=明智有分寸（形容词）；kebijakan=政策/规定（名词）', value: 5 },
  { words: ['terbiasa', 'membiasakan'], type: 'same_root', core_diff: 'terbiasa=已经习惯了（状态）；membiasakan=刻意养成习惯（动作）', value: 5 },
  { words: ['mengeluh', 'keluhan'], type: 'same_root', core_diff: 'mengeluh=抱怨（动词）；keluhan=投诉/不满意见（名词）', value: 5 },
  { words: ['berubah', 'mengubah', 'perubahan'], type: 'same_root', core_diff: 'berubah=自己发生变化；mengubah=主动改变某物；perubahan=变化（名词）', value: 5 },
  { words: ['berhenti', 'menghentikan'], type: 'same_root', core_diff: 'berhenti=自己停下；menghentikan=叫停/阻止某事', value: 5 },
  { words: ['belajar', 'mengajar', 'pelajaran'], type: 'same_root', core_diff: 'belajar=学习；mengajar=教；pelajaran=课程/教训', value: 5 },

  // D. oral_standard (non-trivial colloquial traps)
  { words: ['ngurus', 'mengurus'], type: 'oral_standard', core_diff: 'ngurus=雅加达高频口语“办理/料理”；mengurus=标准书面/正式场合用形', value: 5 },
  { words: ['ngitung', 'menghitung'], type: 'oral_standard', core_diff: 'ngitung=口语鼻音变体（非直接用词根 hitung）；menghitung=标准主动式', value: 5 },
  { words: ['nyari', 'mencari'], type: 'oral_standard', core_diff: 'nyari=口语鼻音化（c→ny）；mencari=标准主动式', value: 5 },
  { words: ['ngasih', 'memberikan'], type: 'oral_standard', core_diff: 'ngasih=日常高频口语“给”（源自 kasih）；memberikan=标准正式用词', value: 5 },
  { words: ['nyinggung', 'menyinggung'], type: 'oral_standard', core_diff: 'nyinggung=口语“提到敏感话头/冒犯”；menyinggung=标准书面形', value: 5 },
  { words: ['nentuin', 'menentukan'], type: 'oral_standard', core_diff: 'nentuin=口语“决定/敲定”（-in 对应 -kan）；menentukan=标准形', value: 5 },
  { words: ['ngatasin', 'mengatasi'], type: 'oral_standard', core_diff: 'ngatasin=口语“解决/应付”；mengatasi=标准书面形', value: 5 },
  { words: ['nyelesain', 'menyelesaikan'], type: 'oral_standard', core_diff: 'nyelesain=口语“做完/搞定”；menyelesaikan=标准书面形', value: 5 },
  { words: ['ngeluh', 'mengeluh'], type: 'oral_standard', core_diff: 'ngeluh=口语“发牢骚/抱怨”；mengeluh=标准形', value: 4 },
  { words: ['beresin', 'membereskan'], type: 'oral_standard', core_diff: 'beresin=口语“收拾好/搞定”；membereskan=标准形', value: 5 },
  { words: ['ngerti', 'mengerti'], type: 'oral_standard', core_diff: 'ngerti=日常口语“懂/明白”；mengerti=标准形', value: 4 },
  { words: ['keburu', 'terlanjur'], type: 'oral_standard', core_diff: 'keburu=口语“来得及/已经先一步”；terlanjur=已经来不及挽回、木已成舟', value: 5 },
  { words: ['kepake', 'terpakai'], type: 'oral_standard', core_diff: 'kepake=口语“派得上用场/真用得着”；terpakai=书面被动“被使用/已占用”', value: 5 },
  { words: ['nggak kepegang', 'tidak tertangani'], type: 'oral_standard', core_diff: 'nggak kepegang=口语“忙不过来/顾不上”；tidak tertangani=书面“未能处理”', value: 4 }
];

// Explicit low-value / unrelated pairs that must never be paired mechanically.
const BLOCKED_PAIRS = new Set([
  'putaran|tabrak',
  'memutuskan|minat',
  'menegangkan|saking',
  'menata|menyerahkan'
]);

function pairKey(words) {
  return words.map(norm).sort().join('|');
}

function buildIndex(options = {}) {
  const root = options.root || REPO;
  const outPath = options.outPath || DEFAULT_OUT;
  const force = !!options.force;
  const dryRun = !!options.dryRun;
  const today = options.today || new Date().toISOString().slice(0, 10);

  const { pool, sourceCounts } = loadAllVocab(root);
  const allWords = [...pool.values()];
  allWords.sort((a, b) => a.word.localeCompare(b.word));

  // Build deterministic fingerprint for idempotency & incremental detection
  const wordHashes = {};
  const fpLines = [];
  for (const r of allWords) {
    const h = sha12(`${r.word}|${r.cn}|${r.root}|${r.oral}|${r.formal}|${r.excluded ? 'e' : '0'}`);
    wordHashes[r.word] = h;
    fpLines.push(`${r.word}:${h}`);
  }
  const vocabFingerprint = sha12(fpLines.join('\n'));

  const prev = loadJson(outPath);
  const prevDays = prev && prev.last_full_scan_at
    ? Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(prev.last_full_scan_at + 'T00:00:00Z')) / 86400000)
    : 9999;

  if (!force && prev && prev.version === SCHEMA_VERSION && prev.vocab_fingerprint === vocabFingerprint && prevDays < RESCAN_DAYS) {
    const freshStatus = {};
    for (const g of (prev.groups || [])) {
      for (const w of (g.words || [])) {
        if (freshStatus[w]) continue;
        const r = pool.get(w);
        if (!r) continue;
        const st = r.excluded ? 'e' : (r.status === 'mastered' ? 'm' : (r.taught ? 't' : 'u'));
        const entry = { s: st };
        if (r.cn) entry.cn = r.cn.split(/[；;。]/)[0].slice(0, 32);
        if (r.wrong_count > 0) entry.wc = r.wrong_count;
        if (r.last_wrong) entry.lw = r.last_wrong.slice(0, 10);
        freshStatus[w] = entry;
      }
    }
    const freshExcluded = allWords.filter(r => r.excluded).length;
    if (JSON.stringify(freshStatus) === JSON.stringify(prev.word_status || {}) && freshExcluded === Number(prev.stats && prev.stats.excluded_count) && JSON.stringify(sourceCounts) === JSON.stringify(prev.stats?.source_counts)) {
      return {
        changed: false,
        mode: 'noop_up_to_date',
        index: prev
      };
    }
    const updated = Object.assign({}, prev, {
      generated_at: today,
      stats: Object.assign({}, prev.stats, { excluded_count: freshExcluded, source_counts: sourceCounts }),
      word_status: freshStatus
    });
    if (!dryRun) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(updated) + '\n', 'utf8');
    }
    return {
      changed: true,
      mode: 'status_refresh',
      index: updated
    };
  }

  // Detect incremental changed words if previous index is compatible and < 30 days
  let mode = 'full_scan';
  let changedWords = null;
  if (!force && prev && prev.version === SCHEMA_VERSION && prev.word_hashes && prevDays < RESCAN_DAYS) {
    const diff = new Set();
    for (const [w, h] of Object.entries(wordHashes)) {
      if (prev.word_hashes[w] !== h) diff.add(w);
    }
    for (const w of Object.keys(prev.word_hashes)) {
      if (!wordHashes[w]) diff.add(w);
    }
    if (diff.size > 0 && diff.size <= 200) {
      mode = 'incremental';
      changedWords = diff;
    }
  }

  const rawCandidates = { look_sound: 0, near_synonym: 0, same_root: 0, oral_standard: 0 };
  const byKey = new Map();

  function addGroup(words, type, coreDiff, value, origin) {
    const cleanWords = [...new Set(words.map(norm).filter(w => pool.has(w)))];
    if (cleanWords.length < 2 || cleanWords.length > 3) return;
    const key = pairKey(cleanWords);
    if (BLOCKED_PAIRS.has(key)) return;
    const existing = byKey.get(key);
    if (existing && existing.value >= value) return;
    const sources = [...new Set(cleanWords.flatMap(w => [...pool.get(w).sources]))].sort();
    byKey.set(key, {
      id: `${type}:${cleanWords.slice().sort().join('+')}`,
      words: cleanWords,
      type,
      core_diff: coreDiff,
      value,
      origin,
      sources
    });
  }

  // Keep unchanged groups when running incrementally
  if (mode === 'incremental' && Array.isArray(prev.groups)) {
    for (const g of prev.groups) {
      if (!g.words.some(w => changedWords.has(w)) && g.words.every(w => pool.has(w))) {
        byKey.set(pairKey(g.words), g);
      }
    }
  }

  const targetList = mode === 'incremental' ? allWords.filter(r => changedWords.has(r.word)) : allWords;

  // 1. Curated seeds (always verified against actual unified pool!)
  for (const seed of CURATED_SEEDS) {
    const present = seed.words.filter(w => pool.has(norm(w)));
    if (present.length >= 2) {
      rawCandidates[seed.type]++;
      addGroup(present, seed.type, seed.core_diff, seed.value, 'curated_pool_verified');
    }
  }

  // 2. Existing data/relations.json synonym groups
  const rel = loadJson(path.join(root, 'data/relations.json'));
  if (rel && Array.isArray(rel.synonyms)) {
    // Group consecutive items in relations.json that share a gloss/en cluster
    const synMap = new Map();
    for (const s of rel.synonyms) {
      const w = norm(s.word);
      if (!pool.has(w)) continue;
      for (const tok of cnTokens(s.cn)) {
        if (!synMap.has(tok)) synMap.set(tok, []);
        synMap.get(tok).push({ word: w, cn: s.cn, note: s.note || '' });
      }
    }
    for (const [tok, items] of synMap.entries()) {
      const uniq = [];
      const seen = new Set();
      for (const it of items) {
        if (!seen.has(it.word)) { seen.add(it.word); uniq.push(it); }
      }
      if (uniq.length >= 2) {
        const picked = uniq.slice(0, 3);
        rawCandidates.near_synonym++;
        const diff = picked.map(x => `${x.word}=${(x.note || x.cn).slice(0, 26)}`).join('；');
        addGroup(picked.map(x => x.word), 'near_synonym', diff, 5, 'relations_json');
      }
    }
  }

  // 3. Algorithmic same_root across full pool
  const rootBuckets = new Map();
  for (const r of allWords) {
    const rt = r.root;
    if (!rt || rt.length < 3 || rt.includes(' ')) continue;
    if (!rootBuckets.has(rt)) rootBuckets.set(rt, []);
    rootBuckets.get(rt).push(r);
  }
  for (const [rt, items] of rootBuckets.entries()) {
    if (items.length < 2) continue;
    if (mode === 'incremental' && !items.some(x => changedWords.has(x.word))) continue;
    // Pick up to 3 forms with genuinely different meanings/grammatical functions
    const distinct = [];
    for (const it of items) {
      if (!it.cn) continue;
      if (distinct.some(d => sameMeaningVariant(d, it))) continue;
      // Avoid pairing pure oral variant in same_root (handled by oral_standard)
      if (distinct.some(d => d.oral === it.word || it.oral === d.word || d.formal === it.word || it.formal === d.word)) continue;
      distinct.push(it);
    }
    if (distinct.length >= 2) {
      rawCandidates.same_root++;
      // Prioritize forms with different morphological shapes & taught/primary coverage
      distinct.sort((a, b) => (b.taught ? 1 : 0) - (a.taught ? 1 : 0) || a.word.length - b.word.length);
      const picked = distinct.slice(0, 3);
      // Require genuinely different POS or non-identical glosses
      const glosses = new Set(picked.map(x => cnTokens(x.cn)[0] || x.cn));
      if (glosses.size >= 2 || new Set(picked.map(x => posHint(x.word))).size >= 2) {
        const diff = picked.map(x => `${x.word}=${x.cn.split(/[；;。]/)[0].slice(0, 20)}`).join('；');
        const val = picked.some(x => x.taught) ? 4 : 3;
        addGroup(picked.map(x => x.word), 'same_root', diff, val, 'root_index');
      }
    }
  }

  // 4. Algorithmic look_sound (edit distance 1 or adjacent transposition) across single words >= 4 chars
  const singles = allWords.filter(r => !r.word.includes(' ') && !r.word.includes('-') && r.word.length >= 4 && r.cn);
  const byLen = new Map();
  for (const r of singles) {
    const l = r.word.length;
    if (!byLen.has(l)) byLen.set(l, []);
    byLen.get(l).push(r);
  }
  const targetSingles = mode === 'incremental' ? singles.filter(r => changedWords.has(r.word)) : singles;
  const seenLook = new Set();
  for (const a of targetSingles) {
    const lens = [a.word.length - 1, a.word.length, a.word.length + 1];
    for (const len of lens) {
      for (const b of byLen.get(len) || []) {
        if (a.word === b.word) continue;
        const pk = a.word < b.word ? `${a.word}|${b.word}` : `${b.word}|${a.word}`;
        if (seenLook.has(pk)) continue;
        seenLook.add(pk);
        // Quick first-char or length-based pruning
        const dist = levenshtein(a.word, b.word);
        const transp = dist === 2 && isAdjacentTransposition(a.word, b.word);
        const phonSame = !transp && dist === 2 && phoneticKey(a.word) === phoneticKey(b.word);
        if (dist !== 1 && !transp && !phonSame) continue;
        rawCandidates.look_sound++;
        // Pedagogical quality filters:
        // - Skip same root (handled by same_root / oral_standard)
        if (a.root && b.root && a.root === b.root) continue;
        if (a.oral === b.word || b.oral === a.word || a.formal === b.word || b.formal === a.word) continue;
        // - Skip pure spelling variants with identical meaning
        if (sameMeaningVariant(a, b)) continue;
        // - Skip simple suffix-only morphological pairs (e.g. -a/-i or -an)
        if ((a.word + 's' === b.word) || (b.word + 's' === a.word)) continue;
        // - Require at least one word in core/taught/oral/theme pool (high everyday relevance)
        const highRelA = a.taught || a.sources.has('seed_vocab') || a.sources.has('oral_242') || a.sources.has('theme_words');
        const highRelB = b.taught || b.sources.has('seed_vocab') || b.sources.has('oral_242') || b.sources.has('theme_words');
        if (!highRelA || !highRelB) continue;
        // - Require distinct meanings
        const ta = new Set(cnTokens(a.cn));
        const overlap = cnTokens(b.cn).some(t => ta.has(t));
        if (overlap) continue;
        // - Prefer same first letter or transposition (highest visual/auditory confusion in reading)
        if (a.word[0] !== b.word[0] && !transp && !phonSame) continue;
        const diff = `${a.word}=${a.cn.split(/[；;。]/)[0].slice(0, 18)}；${b.word}=${b.cn.split(/[；;。]/)[0].slice(0, 18)}`;
        addGroup([a.word, b.word], 'look_sound', diff, transp ? 4 : 3, 'edit_phonetic');
      }
    }
  }

  // 5. Algorithmic near_synonym via shared high-frequency core Chinese gloss tokens
  const CORE_GLOSS_SEEDS = new Set([
    '决定', '安排', '担心', '处理', '发现', '希望', '准备', '提醒', '保护', '解释',
    '改变', '增加', '减少', '影响', '适合', '确认', '相信', '怀疑', '抱怨', '同意',
    '拒绝', '避免', '保持', '联系', '比较', '检查', '负责', '帮助', '习惯', '注意',
    '需要', '使用', '开始', '结束', '发生', '出现', '取消', '推迟', '整理', '选择'
  ]);
  const glossBuckets = new Map();
  for (const r of allWords) {
    if (!r.cn) continue;
    const highRel = r.taught || r.sources.has('seed_vocab') || r.sources.has('oral_242') || r.sources.has('theme_words');
    if (!highRel) continue;
    for (const tok of cnTokens(r.cn)) {
      if (!CORE_GLOSS_SEEDS.has(tok)) continue;
      if (!glossBuckets.has(tok)) glossBuckets.set(tok, []);
      glossBuckets.get(tok).push(r);
    }
  }
  for (const [tok, items] of glossBuckets.entries()) {
    if (items.length < 2) continue;
    if (mode === 'incremental' && !items.some(x => changedWords.has(x.word))) continue;
    // Filter out same-root and oral-standard duplicates within the gloss bucket
    const distinct = [];
    for (const it of items) {
      if (distinct.some(d => (d.root && it.root && d.root === it.root) || d.oral === it.word || it.oral === d.word)) continue;
      if (distinct.some(d => d.word === it.word)) continue;
      distinct.push(it);
    }
    if (distinct.length >= 2) {
      rawCandidates.near_synonym++;
      distinct.sort((a, b) => (b.taught ? 1 : 0) - (a.taught ? 1 : 0) || a.word.length - b.word.length);
      const picked = distinct.slice(0, 3);
      const diff = `均含“${tok}”义：${picked.map(x => `${x.word}(${x.cn.split(/[；;。]/)[0].slice(0, 14)})`).join(' vs ')}`;
      addGroup(picked.map(x => x.word), 'near_synonym', diff, 3, 'gloss_cluster');
    }
  }

  // 6. Algorithmic oral_standard for non-trivial nasal/affix shifts in oral_242 & theme_words
  for (const r of targetList) {
    const partnerWord = r.oral || r.formal;
    if (!partnerWord || partnerWord === r.word) continue;
    const p = pool.get(partnerWord);
    if (!p) continue;
    const oralW = r.oral ? partnerWord : r.word;
    const stdW = r.oral ? r.word : partnerWord;
    rawCandidates.oral_standard++;
    // Keep only non-trivial shifts (not simple drop-me- with identical stem, e.g. beli/membeli is trivial in card;
    // keep nasal mutations like ng-/ny- or -in suffix or completely different stem like bikin/membuat, ngasih/memberikan)
    const trivial = stdW === 'mem' + oralW || stdW === 'men' + oralW || stdW === 'meng' + oralW || stdW === 'ber' + oralW;
    if (trivial) continue;
    const diff = `${oralW}（口语）↔ ${stdW}（标准语）：${(r.cn || p.cn).split(/[；;。]/)[0].slice(0, 22)}`;
    addGroup([oralW, stdW], 'oral_standard', diff, 3, 'oral_shift');
  }

  const groups = [...byKey.values()].sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
  const byType = { look_sound: 0, near_synonym: 0, same_root: 0, oral_standard: 0 };
  const wordStatus = {};
  for (const g of groups) {
    if (byType[g.type] != null) byType[g.type]++;
    for (const w of g.words) {
      if (wordStatus[w]) continue;
      const r = pool.get(w);
      if (!r) continue;
      const st = r.excluded ? 'e' : (r.status === 'mastered' ? 'm' : (r.taught ? 't' : 'u'));
      const entry = { s: st };
      if (r.cn) entry.cn = r.cn.split(/[；;。]/)[0].slice(0, 32);
      if (r.wrong_count > 0) entry.wc = r.wrong_count;
      if (r.last_wrong) entry.lw = r.last_wrong.slice(0, 10);
      wordStatus[w] = entry;
    }
  }

  const index = {
    version: SCHEMA_VERSION,
    generated_at: today,
    last_full_scan_at: mode === 'full_scan' ? today : (prev && prev.last_full_scan_at) || today,
    maintenance_policy: {
      rescan_days: RESCAN_DAYS,
      incremental_on_vocab_change: true,
      low_candidate_threshold: 7
    },
    vocab_fingerprint: vocabFingerprint,
    stats: {
      total_unique_pool: allWords.length,
      excluded_count: allWords.filter(r => r.excluded).length,
      source_counts: sourceCounts,
      raw_candidates: rawCandidates,
      raw_candidates_total: Object.values(rawCandidates).reduce((a, b) => a + b, 0),
      valid_groups_total: groups.length,
      by_type: byType
    },
    word_hashes: wordHashes,
    word_status: wordStatus,
    groups
  };

  if (!dryRun) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(index) + '\n', 'utf8');
  }

  return { changed: true, mode, index };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const dryRun = args.includes('--dry-run');
  const outIdx = args.indexOf('--output');
  const outPath = outIdx >= 0 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : DEFAULT_OUT;
  const res = buildIndex({ force, dryRun, outPath });
  console.log(JSON.stringify({
    ok: true,
    changed: res.changed,
    mode: res.mode,
    stats: res.index.stats
  }, null, 2));
}

module.exports = { buildIndex, loadAllVocab, norm, levenshtein, isAdjacentTransposition, BLOCKED_PAIRS };
