(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 1800); };
  const copy = async (text, ok = "Copied ❄") => { try { await navigator.clipboard.writeText(text); toast(ok); } catch { toast("Copy failed — select and copy manually"); } };

  /* ---------- boot sequence ---------- */
  (function boot() {
    const el = $("#boot"), pre = $("#bootLog");
    const lines = ["ORBIT-LAB BIOS v1.0 ................ OK", "mounting /dev/ice ................. OK", "loading baileys-core 7.x .......... OK", "starting pairing daemon ........... OK", "wiping scratch memory ............. OK", "arming rate limiter ............... OK", "", "welcome, operator ❄"];
    const done = () => { el.classList.add("gone"); setTimeout(() => el.remove(), 700); };
    if (reduce || sessionStorage.getItem("booted")) return el.remove();
    sessionStorage.setItem("booted", "1");
    let i = 0; const t = setInterval(() => { pre.textContent += lines[i++] + "\n"; if (i >= lines.length) { clearInterval(t); setTimeout(done, 450); } }, 170);
    $("#bootSkip").onclick = () => { clearInterval(t); done(); };
  })();

  /* ---------- matrix / snow rain ---------- */
  const cv = $("#rain"), ctx = cv.getContext("2d");
  let rainOn = store.get("rain") !== "off", cols = [], fs = 16, W = 0, H = 0;
  const glyphs = "01ORBITXMD<>/{}[]*+=❄❅";
  function size() { W = cv.width = innerWidth; H = cv.height = innerHeight; cols = Array.from({ length: Math.ceil(W / fs) }, () => Math.random() * -50); }
  function color(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#66e6ff"; }
  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!rainOn || reduce || document.hidden || ts - last < 55) return; last = ts;
    ctx.fillStyle = "rgba(3,8,13,.14)"; ctx.fillRect(0, 0, W, H);
    ctx.font = fs + "px monospace";
    const main = color("--ice"), head = color("--ice2");
    cols.forEach((y, i) => {
      const g = glyphs[Math.random() * glyphs.length | 0];
      ctx.fillStyle = main; ctx.fillText(g, i * fs, y * fs);
      ctx.fillStyle = head; ctx.fillText(glyphs[Math.random() * glyphs.length | 0], i * fs, (y + 1) * fs);
      cols[i] = y * fs > H && Math.random() > .975 ? 0 : y + 1;
    });
  }
  size(); addEventListener("resize", size); requestAnimationFrame(frame);
  const rainBtn = $("#rainBtn");
  function paintRainBtn() { rainBtn.textContent = "RAIN: " + (rainOn ? "ON" : "OFF"); rainBtn.setAttribute("aria-pressed", String(rainOn)); if (!rainOn) ctx.clearRect(0, 0, W, H); }
  rainBtn.onclick = () => { rainOn = !rainOn; store.set("rain", rainOn ? "on" : "off"); paintRainBtn(); };
  paintRainBtn();

  /* ---------- theme ---------- */
  const themeBtn = $("#themeBtn");
  function setTheme(t) { document.documentElement.dataset.theme = t; themeBtn.textContent = "THEME: " + t.toUpperCase(); store.set("theme", t); }
  setTheme(store.get("theme") === "matrix" ? "matrix" : "ice");
  themeBtn.onclick = () => setTheme(document.documentElement.dataset.theme === "ice" ? "matrix" : "ice");

  /* ---------- typed tagline ---------- */
  (function typed() {
    const el = $("#typed"), phrases = ["Link your number. Get your SESSION_ID. Deploy your bot.", "No QR scanning. Just an 8-character code.", "Sessions are wiped from memory after delivery.", "Cold-blooded fast. ❄"];
    if (reduce) { el.textContent = phrases[0]; return; }
    let p = 0, c = 0, del = false;
    (function tick() {
      const s = phrases[p]; c += del ? -1 : 1; el.textContent = s.slice(0, c);
      let wait = del ? 18 : 42;
      if (!del && c === s.length) { del = true; wait = 1700; } else if (del && c === 0) { del = false; p = (p + 1) % phrases.length; wait = 350; }
      setTimeout(tick, wait);
    })();
  })();

  /* ---------- tabs ---------- */
  const tabs = $$('[role="tab"]');
  function openTab(id, focus) {
    tabs.forEach((t) => { const on = t.dataset.tab === id; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    $$('[role="tabpanel"]').forEach((p) => (p.hidden = p.id !== "p-" + id));
    $("#tbPath").textContent = "./" + id + " --ice";
    if (id === "cmds") loadCommands();
  }
  tabs.forEach((t, i) => {
    t.onclick = () => openTab(t.dataset.tab);
    t.onkeydown = (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); openTab(tabs[(i + d + tabs.length) % tabs.length].dataset.tab, true); } };
  });

  /* ---------- live metrics ---------- */
  const hms = (s) => [s / 3600 | 0, (s % 3600) / 60 | 0, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
  let upBase = 0, upAt = Date.now();
  async function stats() {
    try {
      const r = await fetch("/api/stats", { cache: "no-store" }); const s = await r.json();
      $("#mActive").textContent = s.active; $("#mLinked").textContent = s.linked; upBase = s.uptimeSec; upAt = Date.now();
      $("#tbState").textContent = s.active >= s.maxActive ? "LAB FULL" : "ONLINE"; $(".pill .dot").classList.remove("off");
      $("#wipeMin").textContent = "5"; window.__ttl = s.ttlSec;
    } catch { $("#tbState").textContent = "OFFLINE"; $(".pill .dot").classList.add("off"); }
  }
  stats(); setInterval(stats, 10000);
  setInterval(() => { $("#mUp").textContent = hms(upBase + Math.floor((Date.now() - upAt) / 1000)); $("#mClock").textContent = new Date().toLocaleTimeString("en-GB"); }, 1000);

  /* ---------- terminal log ---------- */
  const term = $("#term");
  function log(msg, cls = "c") {
    const d = document.createElement("div"), t = document.createElement("span"), m = document.createElement("span");
    t.className = "t"; t.textContent = new Date().toLocaleTimeString("en-GB") + " "; m.className = cls; m.textContent = msg;
    d.append(t, m); term.append(d); term.scrollTop = term.scrollHeight;
  }
  log("orbit-lab ready. waiting for target…", "g"); log("tip: use a spare number, not your main one.", "w");

  /* ---------- country select ---------- */
  const countries = [["254", "🇰🇪 Kenya"], ["255", "🇹🇿 Tanzania"], ["256", "🇺🇬 Uganda"], ["250", "🇷🇼 Rwanda"], ["251", "🇪🇹 Ethiopia"], ["234", "🇳🇬 Nigeria"], ["233", "🇬🇭 Ghana"], ["27", "🇿🇦 South Africa"], ["20", "🇪🇬 Egypt"], ["212", "🇲🇦 Morocco"], ["1", "🇺🇸 US / Canada"], ["44", "🇬🇧 UK"], ["49", "🇩🇪 Germany"], ["33", "🇫🇷 France"], ["34", "🇪🇸 Spain"], ["39", "🇮🇹 Italy"], ["55", "🇧🇷 Brazil"], ["52", "🇲🇽 Mexico"], ["91", "🇮🇳 India"], ["92", "🇵🇰 Pakistan"], ["880", "🇧🇩 Bangladesh"], ["62", "🇮🇩 Indonesia"], ["63", "🇵🇭 Philippines"], ["60", "🇲🇾 Malaysia"], ["971", "🇦🇪 UAE"], ["966", "🇸🇦 Saudi Arabia"], ["90", "🇹🇷 Turkey"], ["7", "🇷🇺 Russia"], ["61", "🇦🇺 Australia"]];
  const cc = $("#cc"), phone = $("#phone");
  countries.forEach(([c, n]) => cc.append(new Option(`${n} +${c}`, c)));
  cc.value = store.get("cc") || "254";
  const fullNumber = () => { let n = phone.value.replace(/\D/g, ""); if (n.startsWith(cc.value) && n.length > cc.value.length + 6) n = n.slice(cc.value.length); n = n.replace(/^0+/, ""); return cc.value + n; };
  const paintFull = () => { $("#fullNum").textContent = "+" + fullNumber(); store.set("cc", cc.value); };
  cc.onchange = paintFull; phone.oninput = paintFull; paintFull();

  /* ---------- pairing flow ---------- */
  const form = $("#pairForm"), goBtn = $("#goBtn"), errEl = $("#formErr");
  let job = null, lastJobId = null, poll = null, tick = null, lastStatus = "", secret = "";
  const reset = () => { clearInterval(poll); clearInterval(tick); job = null; lastStatus = ""; };

  function drawCode(code) {
    const box = $("#codeChars"); box.textContent = "";
    [...code].forEach((ch, i) => { const s = document.createElement("span"); s.textContent = ch; if (ch === "-") s.className = "sep"; s.style.animationDelay = i * 45 + "ms"; box.append(s); });
  }
  function countdown(sec, total) {
    clearInterval(tick); let left = sec;
    const paint = () => { $("#cdown").textContent = left; $("#barFill").style.width = Math.max(0, left / total * 100) + "%"; };
    paint(); tick = setInterval(() => { left = Math.max(0, left - 1); paint(); }, 1000);
  }
  function fail(msg) { reset(); log("✖ " + msg, "r"); errEl.textContent = msg; goBtn.disabled = false; $("#codeBox").hidden = true; form.hidden = false; }

  async function check() {
    if (!job) return;
    let s; try { const r = await fetch("/api/pair/" + job, { cache: "no-store" }); s = await r.json(); } catch { return; }
    if (s.status === lastStatus && s.status !== "done") return;
    const first = s.status !== lastStatus; lastStatus = s.status;
    if (s.status === "code" && first) {
      log("pairing code issued by WhatsApp", "g"); log("awaiting device link… enter the code on your phone", "c");
      drawCode(s.code); form.hidden = true; $("#codeBox").hidden = false; countdown(s.expiresIn, window.__ttl || 150);
    } else if (s.status === "linked" && first) { log("device linked ✔ — forging SESSION_ID…", "g"); clearInterval(tick); }
    else if (s.status === "done") {
      reset(); secret = s.session; log("SESSION_ID generated (" + secret.length + " chars)", "g");
      if (s.delivered) log("copy also sent to your WhatsApp chat", "g");
      log("wipe scheduled — copy it now.", "w");
      $("#codeBox").hidden = true; form.hidden = true; $("#doneBox").hidden = false;
      const out = $("#sessionOut"); out.value = secret; out.classList.add("blur"); $("#revealBtn").textContent = "👁 REVEAL";
      $("#doneNote").textContent = s.delivered ? "A copy was also sent to your own WhatsApp chat." : "Copy it now — it is not stored anywhere.";
    } else if (s.status === "error" || s.status === "expired") fail(s.error || "Attempt ended. Start again.");
  }

  form.onsubmit = async (e) => {
    e.preventDefault(); errEl.textContent = "";
    const number = fullNumber();
    if (!/^[1-9]\d{7,14}$/.test(number)) { errEl.textContent = "Enter a valid number (8–15 digits with country code)."; return; }
    goBtn.disabled = true; term.textContent = "";
    log("$ ./pair --target +" + number.slice(0, 3) + "•••••" + number.slice(-2), "c"); log("opening socket to WhatsApp…", "c");
    try {
      const r = await fetch("/api/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ number }) });
      const j = await r.json(); if (!r.ok) return fail(j.error || "Request failed.");
      job = lastJobId = j.id; poll = setInterval(check, 1500); check();
    } catch { fail("Cannot reach the server."); }
  };

  function resetUI() { reset(); secret = ""; $("#sessionOut").value = ""; $("#doneBox").hidden = true; $("#codeBox").hidden = true; form.hidden = false; goBtn.disabled = false; errEl.textContent = ""; }
  const ack = () => { if (lastJobId) fetch("/api/pair/" + lastJobId + "/ack", { method: "POST" }).catch(() => {}); };
  $("#againBtn").onclick = () => { ack(); lastJobId = null; log("session wiped from server memory", "g"); resetUI(); };

  $("#copyCode").onclick = () => copy($("#codeChars").textContent.replace(/-/g, ""), "Code copied ❄");
  $("#revealBtn").onclick = () => { const o = $("#sessionOut"), on = o.classList.toggle("blur"); $("#revealBtn").textContent = on ? "👁 REVEAL" : "🙈 HIDE"; };
  $("#copySession").onclick = () => { copy(secret, "SESSION_ID copied ❄"); ack(); log("SESSION_ID copied — server copy wiped", "g"); };
  $("#dlSession").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([secret + "\n"], { type: "text/plain" })); a.download = "orbit-session.txt"; a.click(); URL.revokeObjectURL(a.href); };
  $$("[data-copy]").forEach((b) => (b.onclick = () => copy($("#" + b.dataset.copy).textContent)));

  /* ---------- commands tab (names only) ---------- */
  const icons = { General: "🧭", AI: "🤖", Media: "🎧", Tools: "🛠️", Group: "👥", Owner: "👑" };
  let cmds = null, cat = "all";
  async function loadCommands() {
    if (cmds) return;
    try { cmds = await (await fetch("commands.json")).json(); } catch { $("#cmdCount").textContent = "Could not load commands. Run: npm run pair:build"; return; }
    const cats = [...new Set(cmds.map((c) => c.category))];
    const chips = $("#cmdChips");
    ["all", ...cats].forEach((c) => { const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = c === "all" ? "ALL" : (icons[c] || "•") + " " + c.toUpperCase(); b.setAttribute("aria-pressed", String(c === "all")); b.onclick = () => { cat = c; $$(".chip", chips).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); paintCmds(); }; chips.append(b); });
    $("#cmdSearch").oninput = paintCmds; paintCmds();
  }
  function paintCmds() {
    const q = $("#cmdSearch").value.trim().toLowerCase(), grid = $("#cmdGrid"); grid.textContent = "";
    const list = cmds.filter((c) => (cat === "all" || c.category === cat) && c.name.includes(q));
    list.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    list.forEach((c) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "cmd"; b.title = "Click to copy";
      const n = document.createElement("b"); n.textContent = "." + c.name; const s = document.createElement("small"); s.textContent = (c.admin ? "🛡 " : "") + (c.owner ? "👑" : c.category.toLowerCase());
      b.append(n, s); b.onclick = () => copy("." + c.name, "." + c.name + " copied"); grid.append(b);
    });
    $("#cmdCount").textContent = list.length + " command" + (list.length === 1 ? "" : "s") + " · send .menu <command> in WhatsApp for details";
  }

  /* ---------- features ---------- */
  [["🤖", "AI CHATBOT", "Smart replies with memory. Works with OpenAI-compatible APIs or Claude."], ["🎧", "MUSIC & VIDEO", "Download audio and video from YouTube, TikTok, Instagram, Facebook and X."], ["👥", "GROUP CONTROL", "Tag all, kick, promote, mute, welcome messages and anti-link protection."], ["🖼️", "STICKERS", "Turn images and short videos into stickers instantly."], ["🌐", "TRANSLATE", "Translate and summarise text in any language."], ["⚡", "AUTO REPLIES", "Keyword triggers with {name} placeholders. Set up in one command."], ["🛡️", "ANTI-SPAM", "Per-user rate limiting, ban list and anti-call protection."], ["🔁", "SESSION RESTORE", "Rebuilds the login from SESSION_ID after every host restart."], ["📟", "HEALTH ENDPOINT", "JSON status page on $PORT for Railway, Render, Koyeb and more."], ["❄️", "ICE MENU", "Clean sectioned menu with banner. Names only, details on demand."]]
    .forEach(([i, t, d]) => { const a = document.createElement("article"), ic = document.createElement("div"), h = document.createElement("h3"), p = document.createElement("p"); ic.className = "ic"; ic.textContent = i; h.textContent = t; p.textContent = d; a.append(ic, h, p); $("#featGrid").append(a); });
})();
