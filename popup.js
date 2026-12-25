// 弹窗：管理家人和每个家人的主题词
(function () {
  const Store = self.BTFStore;
  let state = null;
  let editingUserId = null; // 正在改名的用户
  let editingKwIndex = -1;  // 正在修改的主题词

  const $ = (id) => document.getElementById(id);

  function user() { return Store.currentUser(state); }

  async function save() {
    state = await Store.saveState(state);
    render();
  }

  function render() {
    const cur = user();
    $("currentName").textContent = cur ? cur.name : (state.users.length ? "未选择（请点下面的家人）" : "还没有用户");
    $("currentBox").classList.toggle("none", !cur);

    // 家人列表
    const list = $("userList");
    list.textContent = "";
    if (!state.users.length) {
      const d = document.createElement("div");
      d.className = "kw-empty";
      d.textContent = "先新建一个用户，再给这个用户添加主题词。";
      list.appendChild(d);
    }
    state.users.forEach((u) => {
      const item = document.createElement("div");
      item.className = "user-item" + (u.id === state.currentUserId ? " is-current" : "");
      if (editingUserId === u.id) {
        const inp = document.createElement("input");
        inp.type = "text";
        inp.maxLength = 12;
        inp.value = u.name;
        const ok = document.createElement("button");
        ok.className = "btn small primary";
        ok.textContent = "保存";
        const cancel = document.createElement("button");
        cancel.className = "btn small";
        cancel.textContent = "取消";
        const commit = async () => {
          const n = inp.value.trim();
          if (n) u.name = n;
          editingUserId = null;
          await save();
        };
        ok.addEventListener("click", commit);
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") { editingUserId = null; render(); } });
        cancel.addEventListener("click", () => { editingUserId = null; render(); });
        item.append(inp, ok, cancel);
        list.appendChild(item);
        setTimeout(() => inp.focus(), 0);
        return;
      }
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = u.name;
      nm.title = "点击切换为当前用户";
      nm.addEventListener("click", async () => {
        state.currentUserId = u.id;
        state.pickerAckUserId = u.id;
        editingKwIndex = -1;
        await save();
      });
      item.appendChild(nm);
      if (u.id === state.currentUserId) {
        const b = document.createElement("span");
        b.className = "badge";
        b.textContent = "当前";
        item.appendChild(b);
      }
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = u.keywords.length + " 词" + (u.enabled ? "" : " · 关");
      item.appendChild(meta);
      const ren = document.createElement("button");
      ren.className = "btn small";
      ren.textContent = "改名";
      ren.addEventListener("click", () => { editingUserId = u.id; render(); });
      const del = document.createElement("button");
      del.className = "btn small danger";
      del.textContent = "删除";
      del.addEventListener("click", async () => {
        if (!confirm("删除用户「" + u.name + "」？他的主题词也会一起删除。")) return;
        state.users = state.users.filter((x) => x.id !== u.id);
        if (state.currentUserId === u.id) {
          state.currentUserId = state.users.length === 1 ? state.users[0].id : null;
        }
        await save();
      });
      item.append(ren, del);
      list.appendChild(item);
    });

    // 主题词
    const sec = $("kwSection");
    sec.classList.toggle("disabled", !cur);
    $("kwOwner").textContent = cur ? "「" + cur.name + "」" : "当前用户";
    $("enabledToggle").checked = cur ? cur.enabled : false;
    const kwList = $("kwList");
    kwList.textContent = "";
    if (cur && !cur.keywords.length) {
      const li = document.createElement("li");
      li.className = "kw-empty";
      li.style.background = "none";
      li.textContent = "还没有主题词，此时不隐藏任何视频。";
      kwList.appendChild(li);
    }
    if (cur) {
      cur.keywords.forEach((k, i) => {
        const li = document.createElement("li");
        if (editingKwIndex === i) {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.maxLength = 30;
          inp.value = k;
          const commit = async () => {
            const n = inp.value.trim();
            if (n) {
              const dup = cur.keywords.some((x, j) => j !== i && x.toLowerCase() === n.toLowerCase());
              if (dup) cur.keywords.splice(i, 1);
              else cur.keywords[i] = n;
            }
            editingKwIndex = -1;
            await save();
          };
          inp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") { editingKwIndex = -1; render(); }
          });
          inp.addEventListener("blur", commit);
          li.appendChild(inp);
          kwList.appendChild(li);
          setTimeout(() => inp.focus(), 0);
          return;
        }
        const s = document.createElement("span");
        s.className = "kw";
        s.textContent = k;
        s.title = "点击修改";
        s.addEventListener("click", () => { editingKwIndex = i; render(); });
        const x = document.createElement("button");
        x.type = "button";
        x.textContent = "×";
        x.title = "删除";
        x.addEventListener("click", async () => {
          cur.keywords.splice(i, 1);
          editingKwIndex = -1;
          await save();
        });
        li.append(s, x);
        kwList.appendChild(li);
      });
    }
  }

  $("addUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const n = $("newUserName").value.trim();
    if (!n) return;
    const u = { id: Store.uid(), name: n, keywords: [], enabled: true };
    state.users.push(u);
    // 第一个用户直接设为当前；之后新建的不自动切换，避免误改别人的词
    if (state.users.length === 1) {
      state.currentUserId = u.id;
      state.pickerAckUserId = u.id;
    }
    $("newUserName").value = "";
    await save();
  });

  $("addKwForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const cur = user();
    if (!cur) return;
    // 允许一次输入多个，用逗号、顿号或空格分开
    const parts = $("newKw").value.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    cur.keywords = Store.cleanKeywords(cur.keywords.concat(parts));
    $("newKw").value = "";
    await save();
  });

  $("enabledToggle").addEventListener("change", async () => {
    const cur = user();
    if (!cur) return;
    cur.enabled = $("enabledToggle").checked;
    await save();
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local" || !changes[Store.KEY]) return;
    // 页面上选了人时同步显示
    const next = Store.normalizeState(changes[Store.KEY].newValue || {});
    if (JSON.stringify(next) !== JSON.stringify(state)) {
      state = next;
      render();
    }
  });


  // ---------- 导出 / 导入 ----------
  const BACKUP_TYPE = "bili-topic-filter-backup";

  function showMsg(text, isErr) {
    const m = $("backupMsg");
    m.hidden = !text;
    m.textContent = text || "";
    m.classList.toggle("err", !!isErr);
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  $("exportBtn").addEventListener("click", async () => {
    state = await Store.loadState();
    const data = {
      type: BACKUP_TYPE,
      version: 2,
      exportedAt: new Date().toISOString(),
      users: state.users.map((u) => ({ id: u.id, name: u.name, keywords: u.keywords.slice(), enabled: u.enabled })),
      currentUserId: state.currentUserId,
      currentUserName: (Store.currentUser(state) || {}).name || null
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const a = document.createElement("a");
    a.href = url;
    a.download = "主题过滤-备份-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showMsg("已导出 " + state.users.length + " 个用户。文件保存在浏览器的下载文件夹。");
  });

  // 检查导入文件，返回 { ok, error, state }
  function parseBackup(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: "文件不是有效的 JSON，没有导入。" }; }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, error: "文件内容格式不对，没有导入。" };
    if (obj.type !== BACKUP_TYPE) return { ok: false, error: "这不是本插件导出的备份文件，没有导入。" };
    if (!Array.isArray(obj.users)) return { ok: false, error: "备份文件里没有用户列表，没有导入。" };
    const users = [];
    const ids = new Set();
    for (let i = 0; i < obj.users.length; i++) {
      const u = obj.users[i];
      if (!u || typeof u !== "object" || typeof u.name !== "string" || !u.name.trim()) {
        return { ok: false, error: "第 " + (i + 1) + " 个用户的数据不对，没有导入。" };
      }
      if (!Array.isArray(u.keywords) || u.keywords.some((k) => typeof k !== "string")) {
        return { ok: false, error: "用户「" + u.name + "」的主题词格式不对，没有导入。" };
      }
      if (u.enabled !== undefined && typeof u.enabled !== "boolean") {
        return { ok: false, error: "用户「" + u.name + "」的过滤开关格式不对，没有导入。" };
      }
      let id = typeof u.id === "string" && u.id ? u.id : Store.uid();
      if (ids.has(id)) id = Store.uid();
      ids.add(id);
      users.push({ id, name: u.name.trim(), keywords: Store.cleanKeywords(u.keywords), enabled: u.enabled !== false });
    }
    let currentUserId = null;
    if (typeof obj.currentUserId === "string" && users.some((u) => u.id === obj.currentUserId)) {
      currentUserId = obj.currentUserId;
    } else if (typeof obj.currentUserName === "string") {
      const hit = users.find((u) => u.name === obj.currentUserName);
      if (hit) currentUserId = hit.id;
    }
    if (!currentUserId && users.length === 1) currentUserId = users[0].id;
    return { ok: true, state: { version: 2, users, currentUserId, pickerAckUserId: currentUserId } };
  }

  let pendingImport = null;

  async function applyImport(next) {
    state = await Store.saveState(next);
    pendingImport = null;
    $("importConfirm").hidden = true;
    editingUserId = null;
    editingKwIndex = -1;
    render();
    const cur = Store.currentUser(state);
    showMsg("已导入 " + state.users.length + " 个用户" + (cur ? "，当前用户：「" + cur.name + "」" : "") + "。已打开的 B 站页面会按导入的设置过滤。");
  }

  $("importBtn").addEventListener("click", () => {
    showMsg("");
    $("importConfirm").hidden = true;
    pendingImport = null;
    $("importFile").value = "";
    $("importFile").click();
  });

  $("importFile").addEventListener("change", async () => {
    const f = $("importFile").files && $("importFile").files[0];
    if (!f) return;
    let text;
    try { text = await f.text(); } catch (e) { showMsg("读不到这个文件，没有导入。", true); return; }
    const res = parseBackup(text);
    if (!res.ok) { showMsg(res.error, true); return; }
    state = await Store.loadState();
    if (state.users.length) {
      pendingImport = res.state;
      const names = res.state.users.map((u) => u.name).join("、") || "（没有用户）";
      $("importConfirmText").textContent = "文件里有 " + res.state.users.length + " 个用户：" + names + "。现在已有 " + state.users.length + " 个用户，导入会替换掉现有的全部用户和主题词。要替换吗？";
      $("importConfirm").hidden = false;
      showMsg("");
      return;
    }
    await applyImport(res.state);
  });

  $("importReplace").addEventListener("click", async () => {
    if (pendingImport) await applyImport(pendingImport);
  });
  $("importCancel").addEventListener("click", () => {
    pendingImport = null;
    $("importConfirm").hidden = true;
    $("importFile").value = "";
    showMsg("已取消导入，现有设置没有改动。");
  });

  (async function init() {
    state = await Store.loadState();
    render();
  })();
})();
