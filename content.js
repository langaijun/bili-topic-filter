// 主题过滤：内容脚本（B站 / 小红书发现 / 抖音精选）
(function () {
  "use strict";
  if (window.__btfLoaded) return;
  window.__btfLoaded = true;

  const Store = self.BTFStore;
  const HIDE_CLASS = "btf-hidden";
  const KEEP_CLASS = "btf-keep";

  let state = { version: 2, users: [], currentUserId: null, pickerAckUserId: null };
  let showAllTemp = false; // 临时显示全部，只在本页有效，刷新后恢复过滤
  let pickerOpen = false;  // 用户点了「换人」
  let hiddenCount = 0;
  let scheduled = false;


  function hostKind() {
    const h = location.hostname;
    if (h === "www.bilibili.com" || h.endsWith(".bilibili.com")) return "bili";
    if (h === "www.xiaohongshu.com" || h.endsWith(".xiaohongshu.com")) return "xhs";
    if (h === "www.douyin.com" || h.endsWith(".douyin.com")) return "dy";
    return "other";
  }

  // 首页标记：只在首页隐藏轮播图和栏目区，视频页等其他页面不加这个标记
  function markHome() {
    const home = hostKind() === "bili" && (location.pathname === "/" || location.pathname === "/index.html");
    document.documentElement.classList.toggle("btf-home", home);
  }
  markHome();

  // ---------- 页面类型 ----------
  function pageKind() {
    const host = hostKind();
    const p = location.pathname;
    if (host === "bili") {
      if (p === "/" || p === "/index.html") return "home";
      if (/^\/video\//.test(p) || /^\/list\//.test(p) || /^\/bangumi\/play\//.test(p)) return "video";
      return "other";
    }
    if (host === "xhs") {
      if (p === "/explore" || p === "/") return "xhs-feed";
      return "other";
    }
    if (host === "dy") {
      if (p === "/jingxuan" || p.startsWith("/jingxuan/")) return "dy-jingxuan";
      return "other";
    }
    return "other";
  }

  function filterablePage() {
    const k = pageKind();
    return k === "home" || k === "video" || k === "xhs-feed" || k === "dy-jingxuan";
  }


  // ---------- 找卡片 ----------
  // 首页（已用 2026-12-14 真实页面核对）：
  //   .recommended-container_floor-aside > .container.is-version8 的直接子元素里，
  //   首屏是 .feed-card > .bili-feed-card > .bili-video-card.is-rcmd，
  //   往下滚动后新加载的是直接子元素 .bili-feed-card，
  //   另有穿插的分区推荐 .floor-single-card（直播/番剧/国创/综艺）。
  //   隐藏的是这些直接子元素（网格项），display:none 后网格自动补位。
  const HOME_CONTAINERS = ".recommended-container_floor-aside .container, .recommended-container_overseas .container, .container.is-version8";

  // 视频页右侧相关推荐：本机打开视频页被 B 站返回「出错啦」（412），未能用真实页面核对，使用通用选择器
  const VIDEO_CONTAINERS = [
    ".recommend-list-v1",
    ".rec-list",
    "#reco_list",
    ".recommend-list"
  ].join(",");
  const VIDEO_ITEM_CANDIDATES = [
    ".video-page-card-small",
    ".video-card-reco",
    ".video-page-special-card-small",
    ".card-box"
  ].join(",");

  function isSkeleton(el) {
    return !!el.querySelector(".bili-video-card__skeleton, .floor-skeleton") || el.classList.contains("floor-skeleton");
  }

  function collectItems() {
    const kind = pageKind();
    const items = [];
    const seen = new Set();
    const add = (el) => { if (!seen.has(el)) { seen.add(el); items.push(el); } };
    if (kind === "home") {
      const containers = document.querySelectorAll(HOME_CONTAINERS);
      containers.forEach((c) => {
        Array.from(c.children).forEach((el) => {
          const cls = el.classList;
          if (cls.contains("feed-card") || cls.contains("bili-feed-card") || cls.contains("floor-single-card")) {
            if (isSkeleton(el)) return;
            if (!el.querySelector("a[href]")) return; // 还没内容
            add(el);
          }
        });
      });
      // 容器类名变化时的兜底
      if (!items.length) {
        document.querySelectorAll(".feed-card, .bili-feed-card").forEach((el) => {
          if (el.parentElement && el.parentElement.classList.contains("feed-card")) return;
          if (el.closest(".recommended-swipe")) return;
          if (isSkeleton(el) || !el.querySelector(".bili-video-card")) return;
          add(el);
        });
      }
    } else if (kind === "video") {
      const containers = document.querySelectorAll(VIDEO_CONTAINERS);
      containers.forEach((c) => {
        Array.from(c.querySelectorAll(VIDEO_ITEM_CANDIDATES)).forEach((el) => {
          // 若候选外层还有候选（如 .card-box 包着 .video-page-card-small），取最外层候选
          let top = el;
          let p = el.parentElement;
          while (p && p !== c) {
            if (p.matches(VIDEO_ITEM_CANDIDATES)) top = p;
            p = p.parentElement;
          }
          if (isSkeleton(top)) return;
          add(top);
        });
      });
      // 容器类名变化时的兜底：右侧栏里的小卡片
      if (!items.length) {
        document.querySelectorAll(".right-container .video-page-card-small, .right-container-inner .video-page-card-small").forEach((el) => {
          if (!isSkeleton(el)) add(el);
        });
      }
    } else if (kind === "xhs-feed") {
      document.querySelectorAll("section.note-item").forEach((el) => {
        if (!el.querySelector("a[href]")) return;
        add(el);
      });
      if (!items.length) {
        document.querySelectorAll(".note-item, [data-note-id]").forEach((el) => {
          const card = el.closest("section.note-item") || el;
          if (!card.querySelector("a[href]") && !card.getAttribute("data-note-id")) return;
          add(card);
        });
      }
    } else if (kind === "dy-jingxuan") {
      document.querySelectorAll(".discover-video-card-item").forEach((el) => {
        if (el.querySelector(".waterfall-videoCardContainer, .jingxuanVideoCard")) add(el);
      });
      if (!items.length) {
        document.querySelectorAll(".waterfall-videoCardContainer, .jingxuanVideoCard").forEach((el) => {
          add(el.closest(".discover-video-card-item") || el);
        });
      }
    }
    return items;
  }

  // ---------- 取可见文字：标题、UP 主、标签/推荐理由 ----------
  const TITLE_SEL = [
    ".bili-video-card__info--tit",
    ".floor-single-card p.title",
    ".video-page-card-small .title",
    ".video-card-reco .title",
    ".info .title",
    "p.title",
    ".title",
    "a.title",
    ".footer .title"
  ].join(",");
  const AUTHOR_SEL = [
    ".bili-video-card__info--author",
    ".bili-video-card__info--owner",
    ".floor-single-card .sub-title",
    ".upname .name",
    ".up-name",
    ".upname",
    ".name",
    ".author-wrapper .name",
    "a.author",
    ".author .name"
  ].join(",");
  const TAG_SEL = [
    ".bili-video-card__info--rcmd-reason",
    ".floor-single-card .floor-title",
    ".bili-video-card__info--tit + .bili-video-card__info--tag",
    ".rcmd-reason",
    ".tag",
    ".label"
  ].join(",");

  function textOf(el) {
    let t = el.textContent || "";
    const title = el.getAttribute && el.getAttribute("title");
    if (title) t += " " + title;
    return t;
  }

  function cardText(item) {
    const parts = [];
    item.querySelectorAll(TITLE_SEL).forEach((el) => parts.push(textOf(el)));
    item.querySelectorAll(AUTHOR_SEL).forEach((el) => parts.push(textOf(el)));
    item.querySelectorAll(TAG_SEL).forEach((el) => parts.push(textOf(el)));
    item.querySelectorAll("img[alt]").forEach((el) => {
      const alt = el.getAttribute("alt");
      if (alt) parts.push(alt);
    });
    let text = parts.join(" ").replace(/\s+/g, " ").trim();
    if (!text) {
      // 标题选择器没命中时退回整张卡片文字（去掉时长、播放数影响不大）
      text = (item.textContent || "").replace(/\s+/g, " ").trim();
      const a = item.querySelector("a[title]");
      if (a) text += " " + a.getAttribute("title");
    }
    return text.toLowerCase();
  }

  function matches(text, keywords) {
    return keywords.some((k) => text.includes(k.toLowerCase()));
  }

  // ---------- 过滤后自动补加载 ----------
  // 首页往下滚才加载下一批。藏掉大部分卡片后页面变短，底部的加载骨架露出来，
  // 但没有滚动就不会加载，留下大片灰色骨架。过滤开启、且骨架还露在屏幕里（说明留下的
  // 符合视频还没铺满屏幕）时，定时主动发 scroll 事件，让 B 站继续加载下一批。
  // 停止条件：骨架被挤到屏幕下方（已铺满）、连续多次没有新卡片、或达到次数上限。
  // 停止后若屏幕里仍有灰色骨架，就把这些底部骨架藏起来，不留大片灰色。
  let autoLoads = 0;
  let stallCount = 0;
  let loadingExhausted = false;
  let loopTimer = null;
  let busy = false;
  const MAX_AUTO_LOADS = 60;
  const MAX_STALLS = 4;
  const LOADER_HIDE = "btf-loader-hidden";

  function homeContainer() {
    return document.querySelector(".recommended-container_floor-aside .container, .recommended-container_overseas .container, .container.is-version8");
  }

  // 底部用于触发加载的骨架（视频骨架和 load-more-anchor），不含中间卡住的分区骨架
  function trailingSkeletons() {
    const c = homeContainer();
    if (!c) return [];
    return Array.from(c.children).filter((el) => {
      if (el.classList.contains("load-more-anchor")) return true;
      if (el.classList.contains("bili-video-card") && el.querySelector(".bili-video-card__skeleton")) return true;
      return false;
    });
  }

  // 过滤开启时，底部骨架一律「隐形但不移除」：元素仍在布局里、仍有尺寸，
  // B 站的加载触发不受影响，但页面上看不到灰色占位块。
  const LOADER_GHOST = "btf-loader-ghost";
  function setLoaderGhost(on) {
    trailingSkeletons().forEach((el) => el.classList.toggle(LOADER_GHOST, on));
    const c = homeContainer();
    if (c) {
      Array.from(c.children).forEach((el) => {
        if (el.classList.contains("floor-single-card") && el.querySelector(".floor-skeleton")) {
          el.classList.toggle(LOADER_GHOST, on);
        }
      });
    }
  }

  function setLoaderHidden(hide) {
    setLoaderGhost(filteringOn());
    trailingSkeletons().forEach((el) => el.classList.toggle(LOADER_HIDE, hide));
    const c = homeContainer();
    if (c) {
      // 底部骨架里的分区占位
      Array.from(c.children).forEach((el) => {
        if (el.classList.contains("floor-single-card") && el.querySelector(".floor-skeleton")) {
          // 只处理位于底部骨架区域的分区占位：它后面没有已加载的卡片
          let n = el.nextElementSibling;
          let trailing = true;
          while (n) {
            if (!isSkeleton(n) && !n.classList.contains("load-more-anchor") && n.matches(".feed-card,.bili-feed-card,.floor-single-card")) { trailing = false; break; }
            n = n.nextElementSibling;
          }
          if (trailing) el.classList.toggle(LOADER_HIDE, hide);
        }
      });
    }
  }

  function skeletonInView() {
    const list = trailingSkeletons();
    for (const host of list) {
      if (getComputedStyle(host).display === "none" && !host.classList.contains(LOADER_HIDE)) continue;
      const r = host.getBoundingClientRect();
      // 被藏起来的骨架没有尺寸，用它前面最后一个可见元素的底部判断
      if (host.classList.contains(LOADER_HIDE)) {
        let p = host.previousElementSibling;
        while (p && getComputedStyle(p).display === "none") p = p.previousElementSibling;
        const bottom = p ? p.getBoundingClientRect().bottom : 0;
        if (bottom < window.innerHeight) return true;
        continue;
      }
      if (r.top < window.innerHeight + 100 && r.bottom > 0) return true;
    }
    return false;
  }

  function childCount() {
    const c = homeContainer();
    return c ? c.children.length : 0;
  }

  async function waitForGrowth(before, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 250));
      if (childCount() > before) return true;
    }
    return childCount() > before;
  }

  function filteringOn() {
    const user = activeUser();
    return !!user && user.enabled && user.keywords.length > 0 && !showAllTemp && pageKind() === "home";
  }

  async function autoLoadStep() {
    if (busy) return;
    busy = true;
    try {
      if (!filteringOn()) { setLoaderHidden(false); return; }
      if (!skeletonInView()) {
        // 留下的视频已铺满屏幕
        setLoaderHidden(false);
        return;
      }
      if (loadingExhausted || autoLoads >= MAX_AUTO_LOADS) {
        setLoaderHidden(true);
        return;
      }
      setLoaderHidden(false);
      const before = childCount();
      autoLoads++;
      window.dispatchEvent(new Event("scroll"));
      const grew = await waitForGrowth(before, 3500);
      if (grew) stallCount = 0;
      else {
        stallCount++;
        if (stallCount >= MAX_STALLS) loadingExhausted = true;
      }
      schedule();
    } finally {
      busy = false;
      loopTimer = setTimeout(autoLoadStep, 400);
    }
  }

  function startAutoLoadLoop() {
    if (loopTimer || busy) return;
    loopTimer = setTimeout(() => { loopTimer = null; autoLoadStep(); }, 300);
  }

  function resetAutoLoad() {
    autoLoads = 0;
    stallCount = 0;
    loadingExhausted = false;
    setLoaderHidden(false);
  }

  // 用户主动往下滚时，再给几次补加载机会
  let lastUserScroll = 0;
  function onUserScroll() {
    const now = Date.now();
    if (now - lastUserScroll < 1500) return;
    lastUserScroll = now;
    if (!filteringOn()) return;
    if (loadingExhausted || autoLoads >= MAX_AUTO_LOADS) {
      autoLoads = Math.max(0, MAX_AUTO_LOADS - 10);
      loadingExhausted = false;
      stallCount = 0;
      setLoaderHidden(false);
      startAutoLoadLoop();
    }
  }

  function setLoaderHiddenSafe() {
    document.querySelectorAll("." + LOADER_HIDE).forEach((el) => el.classList.remove(LOADER_HIDE));
  }

  // ---------- 过滤 ----------
  function activeUser() {
    return Store.currentUser(state);
  }

  function applyFilter() {
    const user = activeUser();
    const kws = user ? user.keywords : [];
    const on = !!user && user.enabled && kws.length > 0 && !showAllTemp;
    const items = collectItems();
    let hidden = 0;
    items.forEach((el) => {
      let hide = false;
      if (on && filterablePage()) {
        const text = cardText(el);
        if (!text) hide = false; // 还没渲染出文字，先不藏
        else hide = !matches(text, kws);
      }
      el.classList.toggle(HIDE_CLASS, hide);
      // 过滤开启时，卡片默认先藏（见 content.css），符合的加 btf-keep 才显示。
      const kindNow = pageKind();
      if (kindNow === "home" || kindNow === "xhs-feed" || kindNow === "dy-jingxuan") {
        el.classList.toggle(KEEP_CLASS, on && !hide);
      }
      if (hide) hidden++;
    });
    // 首页：分区推荐偶尔会一直停在骨架状态（没有链接、没有文字），夹在卡片中间成一块空白。
    // 过滤开启时把这种空骨架藏掉。实测只藏分区骨架不影响继续加载；
    // 底部的视频骨架和 load-more-anchor 不能藏，藏了就不再加载新卡片。
    document.querySelectorAll(".btf-hidden-skel").forEach((el) => el.classList.remove("btf-hidden-skel"));
    if (on && pageKind() === "home") {
      document.querySelectorAll(".recommended-container_floor-aside .container > .floor-single-card").forEach((el) => {
        if (el.querySelector(".floor-skeleton") && !el.querySelector("a[href]")) el.classList.add("btf-hidden-skel");
      });
    }
    // 清掉已经不在候选里但仍带标记的元素
    document.querySelectorAll("." + HIDE_CLASS).forEach((el) => {
      if (!items.includes(el)) el.classList.remove(HIDE_CLASS);
    });
    hiddenCount = hidden;
    const kind = pageKind();
    if (kind === "home") setLoaderGhost(on);
    document.documentElement.classList.toggle("btf-filtering", on && kind === "home");
    document.documentElement.classList.toggle("btf-filtering-xhs", on && kind === "xhs-feed");
    document.documentElement.classList.toggle("btf-filtering-dy", on && kind === "dy-jingxuan");
    if (!on) document.querySelectorAll("." + KEEP_CLASS).forEach((el) => el.classList.remove(KEEP_CLASS));
    renderPanel();
    if (on && pageKind() === "home") startAutoLoadLoop();
    else if (!on) setLoaderHiddenSafe();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      applyFilter();
    }, 120);
  }

  // ---------- 页面右下角小面板 ----------
  let panel = null;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function ensurePanel() {
    if (panel && document.documentElement.contains(panel)) return panel;
    panel = el("div", "btf-panel");
    panel.id = "btf-panel";
    (document.body || document.documentElement).appendChild(panel);
    return panel;
  }

  function needsPick() {
    if (!state.users.length) return false;
    if (!state.currentUserId) return true;
    if (state.users.length > 1) return pickerOpen;
    return false;
  }

  async function chooseUser(id) {
    state.currentUserId = id;
    state.pickerAckUserId = id;
    pickerOpen = false;
    showAllTemp = false;
    await Store.saveState(state);
    applyFilter();
  }

  function renderPicker(p) {
    const box = el("div", "btf-picker");
    const site = hostKind() === "xhs" ? "小红书" : (hostKind() === "dy" ? "抖音" : "B站");
    box.appendChild(el("div", "btf-picker-title", state.currentUserId ? "切换当前用户" : "现在是谁在看" + site + "？"));
    const list = el("div", "btf-picker-list");
    state.users.forEach((u) => {
      const b = el("button", "btf-user-btn" + (u.id === state.currentUserId ? " is-current" : ""));
      b.type = "button";
      b.appendChild(el("span", "btf-user-name", u.name));
      const sub = u.keywords.length ? u.keywords.length + " 个主题词" + (u.enabled ? "" : " · 过滤关") : "没有主题词";
      b.appendChild(el("span", "btf-user-sub", sub));
      b.addEventListener("click", () => chooseUser(u.id));
      list.appendChild(b);
    });
    box.appendChild(list);
    if (pickerOpen && state.currentUserId) {
      const c = el("button", "btf-link", "取消");
      c.type = "button";
      c.addEventListener("click", () => { pickerOpen = false; renderPanel(); });
      box.appendChild(c);
    }
    box.appendChild(el("div", "btf-picker-tip", "添加家人、修改主题词：点浏览器工具栏的「主题过滤」图标"));
    p.appendChild(box);
  }

  function renderPanel() {
    if (!filterablePage()) {
      if (panel) panel.remove();
      return;
    }
    const p = ensurePanel();
    p.textContent = "";
    p.classList.remove("btf-panel-hidden");

    if (!state.users.length) {
      p.classList.add("btf-panel-hidden");
      return;
    }

    if (needsPick()) {
      renderPicker(p);
      return;
    }

    const user = activeUser();
    const bar = el("div", "btf-bar");
    if (!user) {
      // 只有一个用户但还没确认过：给个小入口
      const b = el("button", "btf-link", "选择用户");
      b.type = "button";
      b.addEventListener("click", () => { pickerOpen = true; renderPanel(); });
      bar.appendChild(b);
    } else {
      const who = el("button", "btf-who", "当前：" + user.name);
      who.type = "button";
      who.title = "点击切换用户";
      who.addEventListener("click", () => { pickerOpen = true; renderPanel(); });
      bar.appendChild(who);

      let status;
      if (!user.enabled) status = "过滤已关";
      else if (!user.keywords.length) status = "没有主题词";
      else if (showAllTemp) status = "已临时显示全部";
      else status = "已藏 " + hiddenCount + " 条";
      bar.appendChild(el("span", "btf-status", status));

      if (user.enabled && user.keywords.length) {
        const t = el("button", "btf-link", showAllTemp ? "恢复过滤" : "显示全部");
        t.type = "button";
        t.addEventListener("click", () => { showAllTemp = !showAllTemp; applyFilter(); });
        bar.appendChild(t);
      }
    }
    p.appendChild(bar);
  }

  // ---------- 监听 ----------
  const observer = new MutationObserver((muts) => {
    // 忽略我们自己面板里的变化
    for (const m of muts) {
      if (panel && (m.target === panel || panel.contains(m.target))) continue;
      // 立刻判定一次，不等 120ms 防抖，减少新卡片闪现
      applyFilter();
      schedule();
      return;
    }
  });

  function startObserver() {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["title", "href", "alt"]
    });
  }

  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      markHome();
      showAllTemp = false;
      resetAutoLoad();
      schedule();
    }
  }, 800);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("wheel", onUserScroll, { passive: true });
  window.addEventListener("touchmove", onUserScroll, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (["ArrowDown", "PageDown", "End", " "].includes(e.key)) onUserScroll();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[Store.KEY]) return;
    const next = Store.normalizeState(changes[Store.KEY].newValue || {});
    if (next.currentUserId !== state.currentUserId) showAllTemp = false;
    resetAutoLoad();
    state = next;
    pickerOpen = false;
    applyFilter();
  });

  async function init() {
    state = await Store.loadState();
    if (!document.body) {
      await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
    }
    startObserver();
    applyFilter();
  }
  init();
})();
