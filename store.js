// 多人设置的读写与迁移。弹窗和内容脚本共用。
// 存储结构（chrome.storage.local）：
// {
//   btfState: {
//     version: 2,
//     users: [{ id, name, keywords: [..], enabled: true }],
//     currentUserId: "u_xxx" | null,
//     pickerAckUserId: "u_xxx" | null   // 单人时在页面上点过「开始」的用户
//   }
// }
(function (root) {
  const KEY = "btfState";
  const LEGACY_KEYS = [
    "keywords", "topics", "btfKeywords", "topicWords", "words",
    "enabled", "filterEnabled", "btfEnabled",
    "btfSettings", "settings"
  ];

  function uid() {
    return "u_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function cleanKeywords(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach((k) => {
      if (typeof k !== "string") return;
      const t = k.trim();
      if (!t) return;
      const low = t.toLowerCase();
      if (seen.has(low)) return;
      seen.add(low);
      out.push(t);
    });
    return out;
  }

  function normalizeUser(u) {
    if (!u || typeof u !== "object") return null;
    return {
      id: typeof u.id === "string" && u.id ? u.id : uid(),
      name: typeof u.name === "string" && u.name.trim() ? u.name.trim() : "未命名",
      keywords: cleanKeywords(u.keywords),
      enabled: u.enabled !== false
    };
  }

  function normalizeState(s) {
    const users = (Array.isArray(s && s.users) ? s.users : []).map(normalizeUser).filter(Boolean);
    let currentUserId = s && typeof s.currentUserId === "string" ? s.currentUserId : null;
    if (currentUserId && !users.some((u) => u.id === currentUserId)) currentUserId = null;
    let pickerAckUserId = s && typeof s.pickerAckUserId === "string" ? s.pickerAckUserId : null;
    return { version: 2, users, currentUserId, pickerAckUserId };
  }

  // 从旧的单用户设置里找出主题词和开关
  function readLegacy(all) {
    let keywords = null;
    let enabled = null;
    const pickFrom = (obj) => {
      if (!obj || typeof obj !== "object") return;
      for (const k of ["keywords", "topics", "topicWords", "words"]) {
        if (keywords === null && Array.isArray(obj[k])) keywords = obj[k];
      }
      for (const k of ["enabled", "filterEnabled"]) {
        if (enabled === null && typeof obj[k] === "boolean") enabled = obj[k];
      }
    };
    for (const k of ["keywords", "topics", "btfKeywords", "topicWords", "words"]) {
      if (keywords === null && Array.isArray(all[k])) keywords = all[k];
    }
    for (const k of ["enabled", "filterEnabled", "btfEnabled"]) {
      if (enabled === null && typeof all[k] === "boolean") enabled = all[k];
    }
    pickFrom(all.btfSettings);
    pickFrom(all.settings);
    if (keywords === null && enabled === null) return null;
    return { keywords: cleanKeywords(keywords || []), enabled: enabled !== false };
  }

  function getAll() {
    return new Promise((resolve) => chrome.storage.local.get(null, (all) => resolve(all || {})));
  }
  function setItems(obj) {
    return new Promise((resolve) => chrome.storage.local.set(obj, () => resolve()));
  }
  function removeItems(keys) {
    return new Promise((resolve) => chrome.storage.local.remove(keys, () => resolve()));
  }

  // 读取状态；若只有旧的单用户设置，迁移成第一个用户
  async function loadState() {
    const all = await getAll();
    if (all[KEY] && typeof all[KEY] === "object") {
      return normalizeState(all[KEY]);
    }
    const legacy = readLegacy(all);
    if (legacy) {
      const user = { id: uid(), name: "我", keywords: legacy.keywords, enabled: legacy.enabled };
      const state = { version: 2, users: [user], currentUserId: user.id, pickerAckUserId: user.id };
      await setItems({ [KEY]: state });
      const toRemove = LEGACY_KEYS.filter((k) => k in all);
      if (toRemove.length) await removeItems(toRemove);
      return state;
    }
    return { version: 2, users: [], currentUserId: null, pickerAckUserId: null };
  }

  async function saveState(state) {
    const s = normalizeState(state);
    await setItems({ [KEY]: s });
    return s;
  }

  function currentUser(state) {
    if (!state || !state.currentUserId) return null;
    return state.users.find((u) => u.id === state.currentUserId) || null;
  }

  root.BTFStore = { KEY, uid, cleanKeywords, loadState, saveState, currentUser, normalizeState };
})(typeof self !== "undefined" ? self : this);
