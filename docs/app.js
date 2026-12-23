// 單頁網站：#（總頁面）、#join（學生）、#board（投影）、#admin（老師）
(function () {
  const { BOARDS, colorFor, MAX_TEXT, ROOM, backend, ADMIN_PIN } = Bee;
  const app = document.getElementById("app");
  const appendTo = (el, ...kids) => el.append(...kids.filter(k => k != null && k !== false));
  const isDemo = backend.mode === "local";
  let state = null, notes = {}, connected = true, view = null, dbError = null;

  // ---------- 小工具 ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el[k] = v;
      else if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  function toast(msg, err) {
    const t = document.getElementById("toast"); t.textContent = msg; t.classList.toggle("err", !!err); t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  const siteBase = location.origin + location.pathname.replace(/index\.html$/, "");
  const roomQuery = location.search;
  const urlOf = r => siteBase + roomQuery + (r ? "#" + r : "");
  const studentUrl = urlOf("join");
  let qrSrc = "";
  try { const qr = qrcode(0, "M"); qr.addData(studentUrl); qr.make(); qrSrc = qr.createDataURL(10, 2); } catch (e) {}
  const notesOf = board => Object.entries(notes).map(([id, n]) => ({ id, ...n })).filter(n => n.board === board).sort((a, z) => (a.ts || 0) - (z.ts || 0));
  const cellOf = n => { const b = BOARDS[n.board]; return b && b.cells.find(c => c.id === n.cell); };
  const demoBar = cls => isDemo ? h("div", { class: "demo " + (cls || "") }, "示範模式：還沒接上 Firebase，只能在同一台電腦的分頁之間測試") : null;

  // ---------- 總頁面 ----------
  function viewHome() {
    appendTo(app, 
      demoBar(),
      h("div", { class: "hero" },
        h("div", { class: "bee" }, "🐝"),
        h("h1", null, "今天你是養蜂人｜互動白板"),
        h("p", null, "蜂富人生｜華盛頓高中 多元選修：五力分析 × 商業模式九宮格")),
      h("div", { class: "entries" },
        h("a", { class: "entry main", href: "#join" }, h("div", { class: "ic" }, "🙋"), h("h2", null, "學生：貼上白板"), h("p", null, "填組名，選格子，寫一句話送出。手機掃 QR code 也會直接進到這裡。")),
        h("a", { class: "entry", href: "#board" }, h("div", { class: "ic" }, "📽️"), h("h2", null, "投影畫面"), h("p", null, "開在接投影機的電腦上，全螢幕（F11）。便利貼會即時跳出來。")),
        h("a", { class: "entry", href: "#admin" }, h("div", { class: "ic" }, "🧑‍🏫"), h("h2", null, "老師控制台"), h("p", null, "用手機或筆電操作：切換白板、開放／暫停、投影 QR code、放大或刪除便利貼、匯出。需要 PIN。"))),
      h("div", { class: "homeqr" }, h("img", { src: qrSrc, alt: "學生 QR code" }), "學生掃這個 QR code 加入", ROOM !== "class" ? "（白板：" + ROOM + "）" : "")
    );
    return {};
  }

  // ---------- 學生 ----------
  function viewJoin() {
    const GKEY = "beeboard_group_" + ROOM;
    let group = localStorage.getItem(GKEY) || "", pick = null, sel = null, lastBoard = null, lastSend = 0, sending = false;
    const mine = [];
    const whoBtn = h("button", { class: "who hidden" });
    const nameInput = h("input", { type: "text", maxlength: "12", placeholder: "例如：第 3 組、小蜜蜂隊" });
    const stepName = h("section", { class: "card hidden" },
      h("h2", null, "你是哪一組？"), h("p", { class: "hint" }, "填組名或暱稱，會顯示在投影幕的便利貼上。"),
      nameInput, h("button", { class: "btn", onclick: saveName }, "開始"));
    const tabs = h("div", { class: "tabs" });
    const cells = h("div", { class: "cells" });
    const sub = h("p", { class: "hint" });
    const cellQ = h("p", { class: "hint" }, "先選上面的格子");
    const text = h("textarea", { maxlength: String(MAX_TEXT), placeholder: "寫短一點，投影幕上比較好讀", oninput: upd });
    const cnt = h("span", null, "0");
    const send = h("button", { class: "btn", disabled: true, onclick: doSend }, "貼上白板 ✨");
    const lockedCard = h("div", { class: "card locked hidden" }, h("div", { class: "big" }, "⏸️"), h("h2", null, "老師暫停投稿中"), h("p", { class: "hint" }, "先聽老師說，等一下就會開放。"));
    const postCard = h("div", null,
      h("div", { class: "card" }, tabs, h("h2", null, "① 選一個格子"), sub, cells),
      h("div", { class: "card" }, h("h2", null, "② 寫一句話"), cellQ, text, h("div", { class: "count" }, cnt, " / " + MAX_TEXT), send));
    const mineList = h("ul", { class: "mine" });
    const mineCard = h("div", { class: "card hidden" }, h("h2", null, "我貼過的"), mineList);
    const stepPost = h("section", { class: "hidden" }, lockedCard, postCard, mineCard);

    appendTo(app, demoBar(), h("header", { class: "mhead" }, h("h1", null, "🐝 今天你是養蜂人"), whoBtn), h("main", { class: "mmain" }, stepName, stepPost));
    nameInput.addEventListener("keydown", e => { if (e.key === "Enter") saveName(); });
    whoBtn.onclick = () => { nameInput.value = group; group = ""; showStep(); nameInput.focus(); };

    function saveName() {
      const v = nameInput.value.trim().slice(0, 12);
      if (!v) { toast("請填組名或暱稱", true); return; }
      group = v; localStorage.setItem(GKEY, v); showStep();
    }
    function showStep() {
      stepName.classList.toggle("hidden", !!group); stepPost.classList.toggle("hidden", !group);
      whoBtn.classList.toggle("hidden", !group); whoBtn.textContent = group + " ✎";
    }
    function renderBoard() {
      const b = BOARDS[pick] || BOARDS.forces;
      tabs.innerHTML = "";
      Object.entries(BOARDS).forEach(([k, bb]) => tabs.append(h("button", { class: "tab" + (k === pick ? " on" : ""), onclick: () => { pick = k; renderBoard(); } }, bb.emoji + " " + bb.name, h("small", null, bb.cells.length + " 格"))));
      sub.textContent = b.subtitle;
      if (!b.cells.some(c => c.id === sel)) sel = null;
      cells.innerHTML = "";
      b.cells.forEach(c => cells.append(h("button", { class: "pick" + (c.id === sel ? " sel" : ""), onclick: () => { sel = c.id; renderBoard(); text.focus(); } },
        h("b", null, c.no ? h("i", { class: "no" }, c.no) : null, c.title), h("span", null, c.q))));
      const sc = b.cells.find(c => c.id === sel);
      cellQ.textContent = sc ? "「" + sc.title + "」：" + sc.q : "先選上面的格子";
      upd();
    }
    function upd() {
      cnt.textContent = text.value.length;
      send.disabled = sending || !sel || !text.value.trim() || !state || !state.open;
    }
    async function doSend() {
      const t = text.value.trim().slice(0, MAX_TEXT);
      if (!t || !sel) return;
      const wait = 3000 - (Date.now() - lastSend);
      if (wait > 0) { toast("慢一點～ " + Math.ceil(wait / 1000) + " 秒後再貼", true); return; }
      sending = true; upd();
      const board = pick, cell = sel;
      try {
        await backend.addNote({ board, cell, text: t, group });
        lastSend = Date.now(); text.value = "";
        mine.unshift(BOARDS[board].cells.find(x => x.id === cell).title + "：" + t);
        mineList.innerHTML = ""; mine.slice(0, 20).forEach(x => mineList.append(h("li", null, x)));
        mineCard.classList.remove("hidden");
        toast("已貼上 ✓ 可以再貼別格");
      } catch (e) {
        toast(state && !state.open ? "老師暫停投稿中" : "沒貼成功，請再按一次", true);
      } finally { sending = false; upd(); }
    }
    showStep();
    return {
      update() {
        const s = state || { board: "forces", open: false };
        if (s.board !== lastBoard) { lastBoard = s.board; pick = s.board; }
        lockedCard.classList.toggle("hidden", !!s.open); postCard.classList.toggle("hidden", !s.open);
        renderBoard();
      },
      onlyState: true
    };
  }

  // ---------- 投影 ----------
  function viewBoard() {
    const title = h("h1"), subt = h("div", { class: "sub" }), total = h("div", { class: "pill" });
    const lockPill = h("div", { class: "pill lock hidden" }, "⏸ 暫停投稿");
    const conn = h("span", { class: "dot" });
    const grid = h("div", { class: "board" });
    const qrOv = h("div", { class: "overlay", onclick: () => backend.setState({ showQR: false }) },
      h("div", { class: "qrbox" }, h("div", { class: "t" }, "🐝 掃我，把想法貼上白板"), h("img", { src: qrSrc, alt: "QR code" }), h("div", { class: "u" }, studentUrl.replace(/^https?:\/\//, ""))));
    const focusBox = h("div", { class: "focus" });
    const focusOv = h("div", { class: "overlay", onclick: () => backend.setState({ focus: null }) }, focusBox);
    appendTo(app, h("div", { class: "btop" }, title, subt, h("div", { class: "sp" }), total, lockPill, h("div", { class: "pill" }, conn, "掃 QR code 加入")), grid, qrOv, focusOv, demoBar("bdemo"));
    let built = null, seen = null;

    function build() {
      const b = BOARDS[state.board] || BOARDS.forces;
      title.textContent = b.emoji + " " + b.name; subt.textContent = b.subtitle;
      grid.className = "board " + state.board; grid.innerHTML = "";
      b.cells.forEach(c => grid.append(h("div", { class: "cell" + (c.id === "rivalry" ? " center" : ""), style: "grid-area:" + c.id, "data-cell": c.id },
        h("div", { class: "hd" }, c.no ? h("span", { class: "no" }, c.no) : null, h("span", { class: "tt" }, c.title), h("span", { class: "q" }, c.q), h("span", { class: "n" })),
        h("div", { class: "notes" }))));
      if (state.board === "forces") {
        const corner = (a, ...k) => grid.append(h("div", { class: "corner", style: "grid-area:" + a }, ...k));
        corner("c1", h("div", null, h("div", { class: "big" }, "🐝"), "想一想：", h("br"), "哪一股力量", h("br"), "最讓蜂農頭痛？"));
        corner("c2", h("div", null, h("img", { src: qrSrc, alt: "QR" }), h("div", null, "掃我加入")));
        corner("c3", h("div", { class: "legend" }));
        corner("c4", h("div", null, h("div", { class: "big" }, "🍯"), "五股力量越強，", h("br"), "這一行越難賺"));
      }
      built = state.board;
    }
    function render() {
      if (!state) return;
      if (built !== state.board) build();
      const b = BOARDS[state.board];
      const list = notesOf(state.board);
      const first = seen === null; if (first) seen = new Set();
      b.cells.forEach(c => {
        const cellEl = grid.querySelector('[data-cell="' + c.id + '"]'); if (!cellEl) return;
        const items = list.filter(n => n.cell === c.id);
        const box = cellEl.querySelector(".notes");
        const sz = items.length <= 3 ? "sz-lg" : items.length <= 6 ? "sz-md" : items.length <= 12 ? "sz-sm" : "sz-xs";
        box.className = "notes " + sz;
        cellEl.querySelector(".n").textContent = items.length ? items.length + " 張" : "";
        const keep = new Set(items.map(n => n.id));
        [...box.children].forEach(ch => { if (!keep.has(ch.dataset.id)) ch.remove(); });
        items.forEach(n => {
          if (box.querySelector('[data-id="' + n.id + '"]')) return;
          const d = h("div", { class: "note" + (!first && !seen.has(n.id) ? " new" : ""), "data-id": n.id, style: "background:" + colorFor(n.group), onclick: () => backend.setState({ focus: n.id }) },
            n.text, h("span", { class: "g" }, n.group));
          box.append(d);
          if (!first) setTimeout(() => box.scrollTop = box.scrollHeight, 50);
        });
      });
      Object.keys(notes).forEach(id => seen.add(id));
      total.textContent = "共 " + list.length + " 張";
      lockPill.classList.toggle("hidden", !!state.open);
      const lg = grid.querySelector(".legend");
      if (lg) {
        const groups = [...new Set(list.map(n => n.group))];
        lg.innerHTML = "";
        groups.forEach(g => lg.append(h("span", { style: "background:" + colorFor(g) }, g)));
        if (!groups.length) lg.textContent = "等大家貼第一張…";
      }
      qrOv.classList.toggle("show", !!state.showQR);
      const fn = state.focus && notes[state.focus];
      focusOv.classList.toggle("show", !!fn);
      if (fn) {
        const c = cellOf(fn);
        focusBox.style.background = colorFor(fn.group); focusBox.innerHTML = "";
        focusBox.append(h("div", { class: "where" }, c ? (c.no ? c.no + " " : "") + c.title : ""), fn.text, h("div", { class: "g" }, "— " + fn.group));
      }
      conn.classList.toggle("off", !connected);
    }
    // 投影電腦上的快捷鍵（沒有拿手機當控制台時也能操作）
    const onKey = e => {
      if (!state) return;
      const k = e.key.toLowerCase();
      if (k === "1") backend.setState({ board: "forces" });
      else if (k === "2") backend.setState({ board: "bmc" });
      else if (k === "l") backend.setState({ open: !state.open });
      else if (k === "q") backend.setState({ showQR: !state.showQR });
      else if (k === "escape") backend.setState({ showQR: false, focus: null });
    };
    document.addEventListener("keydown", onKey);
    return { update: render, destroy: () => document.removeEventListener("keydown", onKey) };
  }

  // ---------- 老師控制台 ----------
  function viewAdmin() {
    const PKEY = "beeboard_pin";
    const body = h("main", { class: "mmain" });
    appendTo(app, demoBar(), h("header", { class: "mhead" }, h("h1", null, "🧑‍🏫 老師控制台"), h("a", { class: "who", href: "#" }, "總頁面")), body);
    let armed = null, armTimer = null;

    function gate() {
      const inp = h("input", { type: "password", inputmode: "numeric", placeholder: "PIN" });
      const go = () => { if (inp.value === ADMIN_PIN) { localStorage.setItem(PKEY, inp.value); render(); } else toast("PIN 不對", true); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
      body.append(h("section", { class: "card" }, h("h2", null, "請輸入 PIN"), h("p", { class: "hint" }, "老師專用。"), inp, h("button", { class: "btn", onclick: go }, "進入")));
      setTimeout(() => inp.focus(), 50);
    }
    function arm(key, fn) {
      if (armed === key) { clearTimeout(armTimer); armed = null; fn(); render(); return; }
      armed = key; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; render(); }, 3000); render();
    }
    function render() {
      body.innerHTML = "";
      if (localStorage.getItem(PKEY) !== ADMIN_PIN) return gate();
      if (!state) { body.append(h("p", { class: "hint" }, "連線中…")); return; }
      const cntOf = k => notesOf(k).length;
      body.append(
        h("section", { class: "card" }, h("h2", null, "投影上顯示哪個白板"),
          h("div", { class: "seg" }, Object.entries(BOARDS).map(([k, b]) => h("button", { class: state.board === k ? "on" : "", onclick: () => backend.setState({ board: k, focus: null }) }, b.emoji + " " + b.name + "（" + cntOf(k) + "）")))),
        h("section", { class: "card" }, h("h2", null, "學生投稿"),
          h("div", { class: "seg" },
            h("button", { class: state.open ? "on" : "", onclick: () => backend.setState({ open: true }) }, "▶ 開放"),
            h("button", { class: "red" + (!state.open ? " on" : ""), onclick: () => backend.setState({ open: false }) }, "⏸ 暫停"))),
        h("section", { class: "card" }, h("h2", null, "投影畫面"),
          h("div", { class: "seg" },
            h("button", { class: state.showQR ? "on" : "", onclick: () => backend.setState({ showQR: !state.showQR }) }, state.showQR ? "📱 收起 QR code" : "📱 投影 QR code"),
            h("button", { disabled: !state.focus, onclick: () => backend.setState({ focus: null }) }, "🔍 取消放大"))),
        noteList(),
        h("section", { class: "card" }, h("h2", null, "資料"),
          h("div", { class: "seg" }, h("button", { onclick: exportCsv }, "⬇ 匯出 CSV（兩個白板）")),
          h("div", { class: "seg" },
            h("button", { class: "danger" + (armed === "board" ? " armed" : ""), onclick: () => arm("board", clearBoard) }, armed === "board" ? "再按一次確認" : "清空目前白板"),
            h("button", { class: "danger" + (armed === "all" ? " armed" : ""), onclick: () => arm("all", () => backend.clearNotes()) }, armed === "all" ? "再按一次確認" : "清空全部"))),
        h("section", { class: "card links" },
          h("div", null, "學生：", studentUrl), h("div", null, "投影：", urlOf("board")),
          h("div", { style: "margin-top:8px" }, "投影電腦快捷鍵：1／2 切換白板、L 開放或暫停、Q 顯示 QR code、Esc 關閉放大。"),
          h("div", { style: "margin-top:8px" }, h("a", { href: "#", onclick: () => { localStorage.removeItem(PKEY); } }, "登出控制台")))
      );
    }
    function noteList() {
      const b = BOARDS[state.board];
      const list = notesOf(state.board);
      const sec = h("section", { class: "card alist" }, h("h2", null, b.emoji + " " + b.name + "的便利貼（" + list.length + "）"), h("p", { class: "hint" }, "按「放大」會放大在投影上；按「刪除」立刻刪掉。"));
      b.cells.forEach(c => {
        const items = list.filter(n => n.cell === c.id);
        sec.append(h("h3", null, c.no ? h("i", { class: "no" }, c.no) : null, c.title, h("span", { class: "c" }, items.length + " 張")));
        if (!items.length) sec.append(h("p", { class: "empty" }, "還沒有"));
        items.slice().reverse().forEach(n => sec.append(h("div", { class: "arow" + (state.focus === n.id ? " focused" : ""), style: "background:" + colorFor(n.group) },
          h("div", { class: "tx" }, n.text, h("small", null, n.group)),
          h("button", { onclick: () => backend.setState({ focus: state.focus === n.id ? null : n.id }) }, state.focus === n.id ? "取消" : "放大"),
          h("button", { class: "del", onclick: () => { if (state.focus === n.id) backend.setState({ focus: null }); backend.deleteNote(n.id); } }, "刪除"))));
      });
      return sec;
    }
    async function clearBoard() {
      backend.setState({ focus: null });
      for (const n of notesOf(state.board)) await backend.deleteNote(n.id);
    }
    function exportCsv() {
      const esc = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const rows = [["白板", "格子", "組別", "內容", "時間"]];
      Object.values(notes).sort((a, z) => (a.ts || 0) - (z.ts || 0)).forEach(n => {
        const b = BOARDS[n.board], c = cellOf(n);
        rows.push([b ? b.name : n.board, c ? (c.no ? c.no + " " : "") + c.title : n.cell, n.group, n.text, n.ts ? new Date(n.ts).toLocaleString("zh-TW") : ""]);
      });
      const blob = new Blob(["\ufeff" + rows.map(r => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = h("a", { href: URL.createObjectURL(blob), download: "養蜂人白板_" + ROOM + "_" + new Date().toISOString().slice(0, 10) + ".csv" }); a.click();
    }
    render();
    return { update: render, destroy: () => clearTimeout(armTimer) };
  }

  // ---------- 路由 ----------
  const VIEWS = { "": viewHome, join: viewJoin, board: viewBoard, admin: viewAdmin };
  function route() {
    if (view && view.destroy) view.destroy();
    const r = location.hash.replace("#", "");
    const fn = VIEWS[r] || viewHome;
    document.body.className = "v-" + (VIEWS[r] ? r || "home" : "home");
    app.innerHTML = ""; window.scrollTo(0, 0);
    view = fn() || {};
    if (view.update && (state || notes)) view.update();
  }
  window.addEventListener("hashchange", route);
  backend.initState();
  backend.onConnection(ok => { connected = ok; view && view.update && view.update(); });
  const onErr = e => { dbError = e; console.error(e); showDbError(); };
  backend.onState(s => { state = s; dbError = null; view && view.update && view.update(); }, onErr);
  backend.onNotes(n => { notes = n || {}; view && view.update && !view.onlyState && view.update(); }, onErr);
  function showDbError() {
    let bar = document.getElementById("dberr");
    if (!bar) { bar = h("div", { id: "dberr", class: "dberr" }); document.body.prepend(bar); }
    bar.textContent = "⚠️ 連不上資料庫（" + ((dbError && dbError.code) || "錯誤") + "）。請老師確認 Firebase 的 Realtime Database 規則已經貼上 database.rules.json 並發布。";
  }
  route();
})();
