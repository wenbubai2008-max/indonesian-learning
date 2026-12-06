const { jakartaDate } = require('../../utils/date');
const { fetchIndex } = require('../../utils/data');
const { splitTitle } = require('../../utils/cards');
const { version } = require('../../utils/config');
const courses = require('../../utils/course');
const reading = require('../../utils/reading');
const srs = require('../../utils/srs');
const study = require('../../utils/study');

const PAGE_SIZE = 4;

Page({
  data: {
    owner: false, canPreview: false, previewLearner: false, profile: null, profileFailed: false,
    local: {}, day: 0, historyItems: [], historyMore: false, historyMode: 'latest',
    historyBusy: true, readingCount: 0, version
  },

  onLoad() {
    this.historyLimit = PAGE_SIZE;
    this.index = courses.cachedIndex();
    this.titles = new Map();
    this.pendingTitles = new Set();
    this.setData({ readingCount: reading.cache().history.length });
    this.unsubscribe = getApp().subscribeIdentity(() => { if (this.visible) this.refreshRole(); });
  },

  onShow() {
    this.visible = true;
    const app = getApp();
    const archive = app.globalData.openArchive;
    app.globalData.openArchive = '';
    if (archive) {
      this.historyLimit = PAGE_SIZE;
      this.setData({ historyMode: archive });
    }
    this.renderHistory();
    this.refreshRole();
    this.refresh();
    if (archive) this.scrollArchive();
  },

  onHide() {
    this.visible = false;
    this.setData({ profile: null });
  },
  onUnload() { this.unsubscribe(); },

  async refresh() {
    this.setData({ historyBusy: !this.index });
    const tasks = [
      fetchIndex().then(entry => {
        const scroll = !this.index && this.data.historyMode === 'earliest';
        this.index = entry.data;
        this.renderHistory();
        if (scroll && this.visible) this.scrollArchive();
      }),
      reading.history().then(rows => this.setData({ readingCount: rows.length }))
    ];
    try { await Promise.all(tasks.map(task => task.catch(() => {}))); }
    finally { this.setData({ historyBusy: false }); }
  },

  async refreshRole() {
    const app = getApp();
    const owner = app.isOwnerView();
    const generation = this.roleGeneration = (this.roleGeneration || 0) + 1;
    const state = srs.saved();
    const local = study.progress(study.history(state), jakartaDate(), false);
    local.mistakes = Object.values(state).filter(row => row.lapses > 0 && row.front && row.back).length;
    this.setData({
      owner, local, canPreview: app.globalData.canPreview, previewLearner: app.globalData.previewLearner,
      profile: null, profileFailed: false
    });
    if (!owner) return;
    const profile = await app.ownerProfile();
    if (this.visible && app.isOwnerView() && generation === this.roleGeneration) {
      this.setData({ profile, profileFailed: !profile });
    }
  },

  renderHistory() {
    const rows = (this.index && this.index.dates || [])
      .filter(row => row && row.date && (row.am === true || row.pm === true))
      .sort((a, b) => b.date.localeCompare(a.date));
    const newest = rows[0];
    const today = jakartaDate();
    const current = rows.find(row => row.date === today) || newest;
    const items = [];
    for (const row of rows) {
      if (row.date >= today) continue;
      if (row.pm === true) items.push({ key: row.date + '-pm', date: row.date, session: 'pm', label: '晚课' });
      if (row.am === true) items.push({ key: row.date + '-am', date: row.date, session: 'am', label: '早课' });
    }
    const earliest = this.data.historyMode === 'earliest';
    const result = earliest ? items.slice(-this.historyLimit) : items.slice(0, this.historyLimit);
    for (const item of result) {
      const cached = courses.cachedLesson(item.date, item.session);
      item.title = this.titles.get(item.key) || (cached && splitTitle(cached.title)) || {};
    }
    this.setData({
      day: current && (current.day || current.am_day || current.pm_day) || 0,
      historyItems: result, historyMore: items.length > result.length
    });
    this.loadTitles(result);
  },

  async loadTitles(items) {
    const missing = items.filter(item => !item.title.id && !this.pendingTitles.has(item.key));
    missing.forEach(item => this.pendingTitles.add(item.key));
    try {
      await Promise.all(missing.map(async ({ key, date, session }) => {
        try {
          const lesson = await courses.load(date, session);
          this.titles.set(key, splitTitle(lesson.title));
        } catch (_) {}
      }));
      const current = this.data.historyItems.map(item => ({ ...item, title: this.titles.get(item.key) || item.title }));
      if (missing.length) this.setData({ historyItems: current });
    } finally {
      missing.forEach(item => this.pendingTitles.delete(item.key));
    }
  },

  scrollArchive() {
    if (typeof wx.pageScrollTo === 'function') wx.nextTick(() => {
      const earliest = this.data.historyMode === 'earliest' && this.data.historyItems.length;
      wx.pageScrollTo({ selector: earliest ? '#first-course' : '#course-archive', duration: 160 });
    });
  },

  moreHistory() { this.historyLimit += PAGE_SIZE; this.renderHistory(); },
  earliest() {
    this.historyLimit = PAGE_SIZE;
    this.setData({ historyMode: 'earliest' }, () => { this.renderHistory(); this.scrollArchive(); });
  },
  latest() {
    this.historyLimit = PAGE_SIZE;
    this.setData({ historyMode: 'latest' }, () => { this.renderHistory(); this.scrollArchive(); });
  },
  preview(event) { getApp().previewLearner(event.detail.value); },
  openLesson(event) {
    const { date, session } = event.currentTarget.dataset;
    courses.openLesson(date, session);
  },
  stars() {
    getApp().globalData.showStars = true;
    wx.switchTab({ url: '/pages/phrases/index' });
  }
});
