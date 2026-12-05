const { jakartaDate } = require('../../utils/date');
const { fetchIndex } = require('../../utils/data');
const remote = require('../../utils/remote');
const courses = require('../../utils/course');
const reading = require('../../utils/reading');
const { read, write } = require('../../utils/storage');

const STATS = 'mini_v11:stats';
const HISTORY_PAGE_SIZE = 12;

Page({
  data: { historyOpen: false, historyItems: [], historyMore: false,
    totalDays: 0, stats: null, readingCount: 0, version: '1.2.4' },

  onLoad() {
    this.historyLimit = HISTORY_PAGE_SIZE;
    this.index = courses.cachedIndex();
    this.setData({ stats: read(STATS, {}).result || null, readingCount: reading.cache().history.length });
  },

  onShow() {
    this.render();
    this.refresh();
  },

  async refresh() {
    const tasks = [
      fetchIndex().then(entry => { this.index = entry.data; this.render(); }),
      reading.history().then(rows => { this.setData({ readingCount: rows.length }); }),
      this.readStats()
    ];
    await Promise.all(tasks.map(task => task.catch(() => {})));
  },

  async readStats() {
    try {
      const result = await remote.stats();
      write(STATS, { result }, 2048);
      this.setData({ stats: result });
    } catch (_) {
      const saved = read(STATS, {});
      if (saved.result) this.setData({ stats: saved.result });
    }
  },

  render() {
    const rows = (this.index && this.index.dates || [])
      .filter(row => row && typeof row.date === 'string' && (row.am === true || row.pm === true))
      .sort((a, b) => b.date.localeCompare(a.date));
    const newest = rows[0];
    this.setData({ totalDays: newest && (newest.day || newest.am_day || newest.pm_day) || 0 });
    if (!this.data.historyOpen) return;
    const today = jakartaDate();
    const items = [];
    for (const row of rows) {
      if (row.date >= today) continue;
      if (row.pm === true) items.push({ key: row.date + '-pm', date: row.date, session: 'pm', label: '晚课' });
      if (row.am === true) items.push({ key: row.date + '-am', date: row.date, session: 'am', label: '早课' });
      if (items.length > this.historyLimit) break;
    }
    this.setData({ historyItems: items.slice(0, this.historyLimit), historyMore: items.length > this.historyLimit });
  },

  toggleHistory() {
    this.setData({ historyOpen: !this.data.historyOpen });
    this.render();
  },
  moreHistory() {
    this.historyLimit += HISTORY_PAGE_SIZE;
    this.render();
  },
  openLesson(event) {
    const { date, session } = event.currentTarget.dataset;
    courses.openLesson(date, session);
  },
  stars() {
    getApp().globalData.showStars = true;
    wx.switchTab({ url: '/pages/phrases/index' });
  }
});
