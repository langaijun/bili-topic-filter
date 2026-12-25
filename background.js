// 安装或升级时做一次迁移，避免旧的单用户主题词丢失
importScripts("store.js");
chrome.runtime.onInstalled.addListener(() => {
  self.BTFStore.loadState();
});
