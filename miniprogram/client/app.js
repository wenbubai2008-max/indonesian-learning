const CONFIG = require('./utils/config');
const { cloudResult, checkIdentity, isDevelopment } = require('./utils/identity');

App({
  globalData: { cloudError: '', showStars: false, isOwner: false, canPreview: false, previewLearner: false },
  identityListeners: new Set(),

  onLaunch() {
    this.listenForUpdate();
    if (CONFIG.cloudEnv === 'TODO_ENV_ID') return;
    try {
      wx.cloud.init({ env: CONFIG.cloudEnv, traceUser: false });
      checkIdentity(wx).then(isOwner => {
        this.globalData.isOwner = isOwner;
        this.globalData.canPreview = isOwner && isDevelopment(wx);
        this.notifyIdentity();
      });
    } catch (error) {
      this.globalData.cloudError = error.errMsg || error.message || '初始化失败';
    }
  },

  listenForUpdate() {
    if (typeof wx.canIUse !== 'function' || !wx.canIUse('getUpdateManager')) return;
    const manager = wx.getUpdateManager();
    manager.onUpdateReady(() => {
      wx.showModal({
        title: '发现新版本',
        content: '新版本已经准备好，重启小程序后使用。你的刷卡记录和收藏不会丢失。',
        confirmText: '立即重启',
        cancelText: '稍后',
        success(result) { if (result.confirm) manager.applyUpdate(); }
      });
    });
    manager.onUpdateFailed(() => {});
  },

  isOwnerView() {
    return this.globalData.isOwner && !(this.globalData.canPreview && this.globalData.previewLearner);
  },

  previewLearner(enabled) {
    if (!this.globalData.isOwner || !isDevelopment(wx)) return;
    this.globalData.previewLearner = Boolean(enabled);
    this.notifyIdentity();
  },

  notifyIdentity() {
    this.identityListeners.forEach(listener => listener());
  },

  subscribeIdentity(listener) {
    this.identityListeners.add(listener);
    return () => this.identityListeners.delete(listener);
  },

  async ownerProfile() {
    if (!this.isOwnerView()) return null;
    if (!this.profileRequest) this.profileRequest = cloudResult(wx, 'ownerData');
    const pending = this.profileRequest;
    const result = await pending;
    if (this.profileRequest === pending) this.profileRequest = null;
    return this.isOwnerView() && result && result.ok === true ? result.profile : null;
  }
});
