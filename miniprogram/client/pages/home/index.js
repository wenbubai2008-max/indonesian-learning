const { jakartaDate } = require('../../utils/date');
const { fetchIndex, isPublished } = require('../../utils/data');
const courses = require('../../utils/course');
const { segments } = require('../../utils/segments');
const { read } = require('../../utils/storage');
const srs = require('../../utils/srs');
const study = require('../../utils/study');
const decks = require('../../utils/homeDeck');

const sessions = ['am', 'pm'];
const dayNames = '日一二三四五六';

Page({
  data: { dateLabel: '', day: 0, owner: false, daily: null, lessons: [], modes: [],
    counts: {}, total: 0, profileWords: [], onboarding: false, busy: true, courseUnavailable: false },

  onLoad() {
    this.unsubscribe = getApp().subscribeIdentity(() => {
      if (this.visible) this.refreshRole();
    });
  },

  onShow() {
    this.visible = true;
    const date = jakartaDate();
    if (date !== this.date) {
      this.date = date;
      this.index = courses.cachedIndex();
      this.lessons = {};
      this.setData({ dateLabel: Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日 周' +
        dayNames[new Date(date + 'T00:00:00Z').getUTCDay()] });
    }
    this.refreshRole();
    this.refresh();
  },

  onHide() {
    this.visible = false;
    this.profile = null;
    this.setData({ profileWords: [] });
  },
  onUnload() { this.unsubscribe(); },

  async onPullDownRefresh() {
    try { await Promise.all([this.refreshRole(), this.refresh()]); }
    finally { wx.stopPullDownRefresh(); }
  },

  async refreshRole() {
    const version = this.roleVersion = (this.roleVersion || 0) + 1;
    const app = getApp();
    this.profile = null;
    this.render();
    if (!app.isOwnerView()) return;
    const profile = await app.ownerProfile();
    if (!this.visible || version !== this.roleVersion || !app.isOwnerView()) return;
    this.profile = profile;
    this.render();
  },

  refresh() {
    if (this.refreshDate === this.date && this.refreshTask) return this.refreshTask;
    this.refreshDate = this.date;
    this.refreshTask = this.readCourses(this.date);
    return this.refreshTask;
  },

  async readCourses(date) {
    this.setData({ busy: true, courseUnavailable: false });
    let failed = false;
    try {
      try {
        const { data } = await fetchIndex();
        if (date !== this.date) return;
        this.index = data;
        this.render();
      } catch (_) { failed = true; }
      await Promise.all(sessions.map(async session => {
        if (date !== this.date || !isPublished(this.index, date, session)) return;
        try {
          const lesson = await courses.load(date, session, true);
          if (date === this.date) this.lessons[session] = lesson;
        } catch (_) { failed = true; }
      }));
    } finally {
      if (date === this.date) {
        this.refreshTask = null;
        this.render();
        this.setData({ busy: false, courseUnavailable: failed && !this.index });
      }
    }
  },

  render() {
    const date = this.date;
    const owner = getApp().isOwnerView();
    const state = srs.saved();
    const history = study.history(state);
    const daily = study.progress(history, date, owner);
    const row = (this.index && this.index.dates || []).find(item => item.date === date);
    const published = sessions.map(session => isPublished(this.index, date, session));
    const lessons = sessions.map((session, i) => published[i] ?
      this.lessons[session] || courses.cachedLesson(date, session) : null);
    const candidates = [];
    lessons.forEach(lesson => {
      if (lesson) segments(lesson, lessons[0]).forEach(group => candidates.push(...group.cards));
    });
    const words = owner && this.profile && this.profile.focus_words || [];
    const phraseRows = read('mini_v11:phrases', { rows: [] }).rows || [];
    const { queues, counts } = decks.build({
      today: date, owner, candidates, words, phraseRows, stars: read('mini_v11:stars', {}),
      state, rated: history[date] || new Set()
    });
    this.queues = queues;
    const modes = [
      ['weak', owner ? '最该复习的词' : '我的错题', owner ? '画像暂未提供练习词' : '暂无到期的错题'],
      ['words', '今日新词', '今天暂无新词卡'],
      ['sentences', '句子卡', '暂无高频句或收藏'],
      ['contrast', '易混词', '今天暂无易混卡']
    ].map(([key, label, empty]) => ({ key, label, empty, count: queues[key].length }));
    this.setData({
      owner, daily, day: row && (row.day || row.am_day || row.pm_day) || 0,
      counts, total: queues.main.length, modes, profileWords: words.slice(0, 3),
      onboarding: !owner && daily.studyDays < 3 && !study.onboardingSeen(),
      lessons: sessions.map((session, i) => courses.courseView(date, session, lessons[i], lessons[0], published[i]))
    });
  },

  openDeck(event) {
    const mode = event.currentTarget.dataset.mode || 'main';
    const queue = this.queues[mode];
    if (!queue.length) {
      if (mode === 'main') this.archive(false);
      return;
    }
    getApp().globalData.homeDeck = { groups: decks.groups(queue), day: this.date };
    wx.navigateTo({ url: '/pages/deck/index?group=home' });
  },

  archive(earliest) {
    getApp().globalData.openArchive = earliest === true ? 'earliest' : 'latest';
    wx.switchTab({ url: '/pages/me/index' });
  },
  earliest() { this.archive(true); },
  dismiss() { study.dismissOnboarding(); this.render(); },
  todayPage() { wx.switchTab({ url: '/pages/today/index' }); }
});
