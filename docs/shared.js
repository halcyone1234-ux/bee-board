// 兩端共用：格子定義、顏色、資料層（Firebase 或示範模式）
(function () {
  const BOARDS = {
    forces: {
      name: "五力分析",
      emoji: "🐝",
      subtitle: "把蜂蜜這一行，放進五力分析",
      cells: [
        { id: "entrants",    no: "",  title: "潛在進入者",       q: "別人容不容易也來做這一行？" },
        { id: "suppliers",   no: "",  title: "供應商的議價能力", q: "賣原料給你的人，能漲你價嗎？" },
        { id: "rivalry",     no: "",  title: "現有競爭者",       q: "同行多不多？搶得兇不兇？" },
        { id: "buyers",      no: "",  title: "買方的議價能力",   q: "客人能殺價、說走就走嗎？" },
        { id: "substitutes", no: "",  title: "替代品",           q: "客人不買你的，可以改買什麼？" }
      ]
    },
    bmc: {
      name: "商業模式九宮格",
      emoji: "🍯",
      subtitle: "把養蜂這門生意，放進九宮格",
      cells: [
        { id: "cs", no: "1", title: "目標客層",     q: "賣給誰？" },
        { id: "vp", no: "2", title: "價值主張",     q: "他們為什麼跟你買？" },
        { id: "ch", no: "3", title: "通路",         q: "怎麼讓他們買得到？" },
        { id: "cr", no: "4", title: "顧客關係",     q: "怎麼讓他們再回來？" },
        { id: "rs", no: "5", title: "收益流",       q: "錢從哪裡進來？" },
        { id: "kr", no: "6", title: "關鍵資源",     q: "手上一定要有什麼？" },
        { id: "ka", no: "7", title: "關鍵活動",     q: "每天一定要做什麼？" },
        { id: "kp", no: "8", title: "關鍵合作夥伴", q: "要靠誰幫忙？" },
        { id: "co", no: "9", title: "成本結構",     q: "錢花到哪裡去？" }
      ]
    }
  };

  // 便利貼顏色（依組名決定，同一組永遠同色）
  const COLORS = ["#FFE27A", "#FFC58A", "#FFB3B3", "#F7B5E0", "#D6C2FF", "#B8D4FF",
                  "#A8E6E0", "#BDEB9E", "#E8F08C", "#FFD6A5", "#E3D5C1", "#C9F2FF"];
  function colorFor(group) {
    let h = 0;
    for (const ch of String(group)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  const MAX_TEXT = 60, MAX_GROUP = 12;
  const params = new URLSearchParams(location.search);
  const ROOM = (params.get("room") || "class").replace(/[^\w-]/g, "").slice(0, 30) || "class";
  const DEFAULT_STATE = { board: "forces", open: true, showQR: false };

  // ---------- 資料層 ----------
  function makeFirebaseBackend(cfg) {
    firebase.initializeApp(cfg);
    const db = firebase.database();
    const base = db.ref("beeboard/" + ROOM);
    return {
      mode: "firebase",
      onNotes(cb, err) { base.child("notes").on("value", s => cb(s.val() || {}), err); },
      onState(cb, err) { base.child("state").on("value", s => cb(s.val()), err); },
      onConnection(cb) { db.ref(".info/connected").on("value", s => cb(!!s.val())); },
      addNote(n) { return base.child("notes").push({ ...n, ts: firebase.database.ServerValue.TIMESTAMP }); },
      deleteNote(id) { return base.child("notes/" + id).remove(); },
      setState(p) { return base.child("state").update(p); },
      initState() {
        return base.child("state").once("value").then(s => { if (!s.exists()) return base.child("state").set(DEFAULT_STATE); }).catch(e => console.warn("initState", e));
      },
      clearNotes() { return base.child("notes").remove(); }
    };
  }

  function makeLocalBackend() {
    const KEY = "beeboard_" + ROOM;
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
    const subs = { notes: [], state: [] };
    const emit = () => { const d = load(); subs.notes.forEach(f => f(d.notes || {})); subs.state.forEach(f => f(d.state || null)); };
    const save = mut => { const d = load(); mut(d); localStorage.setItem(KEY, JSON.stringify(d)); emit(); };
    window.addEventListener("storage", e => { if (e.key === KEY) emit(); });
    return {
      mode: "local",
      onNotes(cb) { subs.notes.push(cb); cb(load().notes || {}); },
      onState(cb) { subs.state.push(cb); cb(load().state || null); },
      onConnection(cb) { cb(true); },
      addNote(n) {
        return new Promise((res, rej) => {
          const d = load();
          if (!d.state || !d.state.open) return rej(new Error("locked"));
          save(d2 => { d2.notes = d2.notes || {}; d2.notes["n" + Date.now() + Math.random().toString(36).slice(2, 6)] = { ...n, ts: Date.now() }; });
          res();
        });
      },
      deleteNote(id) { save(d => { if (d.notes) delete d.notes[id]; }); return Promise.resolve(); },
      setState(p) { save(d => { d.state = { ...(d.state || DEFAULT_STATE), ...p }; Object.keys(d.state).forEach(k => d.state[k] === null && delete d.state[k]); }); return Promise.resolve(); },
      initState() { if (!load().state) save(d => { d.state = { ...DEFAULT_STATE }; }); return Promise.resolve(); },
      clearNotes() { save(d => { d.notes = {}; }); return Promise.resolve(); }
    };
  }

  const cfg = window.FIREBASE_CONFIG || {};
  const useFirebase = !params.has("demo") && cfg.apiKey && cfg.apiKey !== "PASTE_HERE" && window.firebase;
  const backend = useFirebase ? makeFirebaseBackend(cfg) : makeLocalBackend();

  window.Bee = { BOARDS, colorFor, MAX_TEXT, MAX_GROUP, ROOM, backend, ADMIN_PIN: String(window.ADMIN_PIN || "1231") };
})();
