// ORBIT XMD PRO - pairing site backend.
// Links a phone number with a WhatsApp pairing code and hands the owner a SESSION_ID for their own deployment.
// Privacy design: nothing is written to your project or database. Credentials live in a temp folder + memory only,
// are deleted as soon as the SESSION_ID is acknowledged (or after PAIR_RESULT_TTL_SEC), and numbers are never logged in full.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore,
} from "@whiskeysockets/baileys";
import pino from "pino";
import { encodeSession } from "../src/session.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const num = (k, d) => { const n = parseInt(process.env[k] ?? "", 10); return Number.isFinite(n) && n > 0 ? n : d; };
const flag = (k, d) => (process.env[k] === undefined || process.env[k] === "" ? d : /^(1|true|yes|on)$/i.test(process.env[k]));

export const settings = () => ({
  port: num("PAIR_PORT", num("PORT", 3100)),
  ttlSec: num("PAIR_TTL_SEC", 150),            // how long a pairing attempt may wait for the phone
  resultTtlSec: num("PAIR_RESULT_TTL_SEC", 300), // how long a finished SESSION_ID stays in memory
  maxActive: num("PAIR_MAX_ACTIVE", 8),
  rateMax: num("PAIR_RATE_MAX", 5),             // attempts per IP ...
  rateWindowSec: num("PAIR_RATE_WINDOW_SEC", 600), // ... per window
  numberCooldownSec: num("PAIR_NUMBER_COOLDOWN_SEC", 20),
  sendToChat: flag("PAIR_SEND_TO_CHAT", true),
  trustProxy: flag("PAIR_TRUST_PROXY", false),
  tmpRoot: process.env.PAIR_TMP_DIR || path.join(os.tmpdir(), "orbit-pair"),
});

const mask = (n) => (n.length > 6 ? n.slice(0, 3) + "***" + n.slice(-3) : "***");
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), "[pair]", ...a);

/** The real WhatsApp connection. Swappable in tests. */
export async function realSocketFactory(dir, handlers) {
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const silent = pino({ level: "silent" });
  let version; try { ({ version } = await fetchLatestBaileysVersion()); } catch {}
  const sock = makeWASocket({
    version, logger: silent, browser: Browsers.ubuntu("Chrome"),
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, silent) },
    syncFullHistory: false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false,
    getMessage: async () => undefined,
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", handlers.onUpdate);
  return sock;
}

export function createPairServer(opts = {}) {
  const cfg = { ...settings(), ...opts };
  const socketFactory = opts.socketFactory || realSocketFactory;
  const jobs = new Map();           // id -> job
  const lastByNumber = new Map();   // number -> ts
  const hits = new Map();           // ip -> [ts]
  const stats = { startedAt: Date.now(), linked: 0, attempts: 0, failed: 0 };
  fs.mkdirSync(cfg.tmpRoot, { recursive: true });

  const active = () => [...jobs.values()].filter((j) => !["done", "error", "expired"].includes(j.status)).length;
  const wipe = (j) => { try { fs.rmSync(j.dir, { recursive: true, force: true }); } catch {} };
  const closeSock = (j) => { try { j.sock?.end(undefined); } catch {} j.sock = null; };

  function finish(j, status, error) {
    if (["done", "error", "expired"].includes(j.status)) return;
    j.status = status; if (error) j.error = error;
    if (status !== "done") stats.failed++;
    j.endedAt = Date.now(); clearTimeout(j.timer);
    closeSock(j); wipe(j);
    j.purge = setTimeout(() => jobs.delete(j.id), (status === "done" ? cfg.resultTtlSec : 60) * 1000);
    j.purge.unref?.();
  }

  async function connect(j) {
    const gen = (j.gen = (j.gen || 0) + 1);
    if (j.sock) closeSock(j);
    j.sock = await socketFactory(j.dir, {
      onUpdate: async ({ connection, lastDisconnect, qr }) => {
        if (gen !== j.gen) return; // event from a replaced socket
        if (j.status === "done" || j.status === "error" || j.status === "expired") return;
        if (qr && !j.code) {
          try {
            const raw = await j.sock.requestPairingCode(j.number);
            j.code = raw.match(/.{1,4}/g)?.join("-") ?? raw; j.status = "code"; j.codeAt = Date.now();
          } catch (e) { say("code request failed for", mask(j.number), e.message); finish(j, "error", "WhatsApp refused the pairing request. Check the number and try again in a minute."); }
        }
        if (connection === "open") {
          j.status = "linked";
          try {
            await new Promise((r) => setTimeout(r, 1500)); // let creds.json flush
            j.session = encodeSession(path.join(j.dir, "creds.json"));
            if (cfg.sendToChat) {
              const to = `${j.number}@s.whatsapp.net`;
              await j.sock.sendMessage(to, { text: "🧊 *ORBIT XMD PRO* — session ready.\n\nYour SESSION_ID is in the next message. Paste it into your host's SESSION_ID variable.\n\n⚠️ It is full access to this WhatsApp account. Never share it." });
              await j.sock.sendMessage(to, { text: j.session });
            }
            stats.linked++; say("linked", mask(j.number));
            j.status = "done"; j.endedAt = Date.now(); clearTimeout(j.timer);
            // keep the device linked (no logout) - just drop our socket and the temp files
            setTimeout(() => { closeSock(j); wipe(j); }, 2500);
            j.purge = setTimeout(() => jobs.delete(j.id), cfg.resultTtlSec * 1000); j.purge.unref?.();
          } catch (e) { say("finalize failed", e.message); finish(j, "error", "Linked, but the session could not be created. Remove the linked device on your phone and try again."); }
        }
        if (connection === "close") {
          const code = lastDisconnect?.error?.output?.statusCode;
          if (j.status === "done") return;
          if (code === DisconnectReason.restartRequired || (j.status === "linked" && code !== DisconnectReason.loggedOut)) {
            setTimeout(() => connect(j).catch((e) => finish(j, "error", "Connection lost while linking: " + e.message)), 400);
          } else if (code === DisconnectReason.loggedOut) finish(j, "error", "The link was removed from the phone. Start again.");
          else if (j.status === "starting" || j.status === "code") finish(j, "error", "Connection to WhatsApp dropped. Please try again.");
        }
      },
    });
  }

  async function startJob(number) {
    const id = crypto.randomBytes(16).toString("hex");
    const dir = fs.mkdtempSync(path.join(cfg.tmpRoot, "s-"));
    const j = { id, number, dir, status: "starting", code: null, session: null, error: null, createdAt: Date.now(), sock: null };
    jobs.set(id, j); stats.attempts++;
    j.timer = setTimeout(() => finish(j, "expired", "Pairing window closed. Start again to get a fresh code."), cfg.ttlSec * 1000);
    j.timer.unref?.();
    connect(j).catch((e) => finish(j, "error", "Could not reach WhatsApp: " + e.message));
    return j;
  }

  const view = (j) => ({
    status: j.status, code: j.status === "code" || j.status === "linked" ? j.code : null,
    expiresIn: Math.max(0, cfg.ttlSec - Math.floor((Date.now() - j.createdAt) / 1000)),
    session: j.status === "done" ? j.session : null, delivered: cfg.sendToChat && j.status === "done", error: j.error,
  });

  const ipOf = (req) => (cfg.trustProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "?";
  function limited(ip) {
    const now = Date.now(), win = cfg.rateWindowSec * 1000;
    const list = (hits.get(ip) || []).filter((t) => now - t < win);
    if (list.length >= cfg.rateMax) { hits.set(ip, list); return true; }
    list.push(now); hits.set(ip, list); return false;
  }

  const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };
  const SEC = {
    "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  };
  const json = (res, code, obj) => res.writeHead(code, { ...SEC, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(obj));
  const body = (req) => new Promise((resolve, reject) => {
    let s = ""; req.on("data", (d) => { s += d; if (s.length > 2048) { reject(new Error("too large")); req.destroy(); } });
    req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { reject(new Error("bad json")); } });
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    try {
      if (p === "/healthz") return json(res, 200, { ok: true });
      if (p === "/api/stats" && req.method === "GET") {
        return json(res, 200, { active: active(), linked: stats.linked, attempts: stats.attempts, uptimeSec: Math.floor((Date.now() - stats.startedAt) / 1000), ttlSec: cfg.ttlSec, maxActive: cfg.maxActive, sendToChat: cfg.sendToChat });
      }
      if (p === "/api/pair" && req.method === "POST") {
        let b; try { b = await body(req); } catch { return json(res, 400, { error: "Bad request." }); }
        const number = String(b.number ?? "").replace(/\D/g, "");
        if (!/^[1-9]\d{7,14}$/.test(number)) return json(res, 400, { error: "Enter your number with country code, digits only (e.g. 254712345678)." });
        if (limited(ipOf(req))) return json(res, 429, { error: "Too many attempts from your network. Wait a few minutes." });
        if (Date.now() - (lastByNumber.get(number) || 0) < cfg.numberCooldownSec * 1000) return json(res, 429, { error: `Slow down. Try again in ${cfg.numberCooldownSec}s.` });
        if (active() >= cfg.maxActive) return json(res, 503, { error: "The lab is full right now. Try again in a minute." });
        lastByNumber.set(number, Date.now());
        const j = await startJob(number);
        return json(res, 202, { id: j.id });
      }
      const m = p.match(/^\/api\/pair\/([a-f0-9]{32})(\/ack)?$/);
      if (m) {
        const j = jobs.get(m[1]);
        if (!j) return json(res, 404, { error: "Unknown or expired attempt.", status: "expired" });
        if (m[2] && req.method === "POST") { j.session = null; clearTimeout(j.purge); jobs.delete(j.id); return json(res, 200, { ok: true }); }
        if (req.method === "DELETE") { finish(j, "expired", "Cancelled."); jobs.delete(j.id); return json(res, 200, { ok: true }); }
        if (req.method === "GET") return json(res, 200, view(j));
      }
      if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "Method not allowed." });
      // static files
      let rel = decodeURIComponent(p === "/" ? "/index.html" : p);
      const file = path.normalize(path.join(PUBLIC, rel));
      if (!file.startsWith(PUBLIC + path.sep)) return json(res, 403, { error: "Forbidden." });
      fs.readFile(file, (err, data) => {
        if (err) return json(res, 404, { error: "Not found." });
        res.writeHead(200, { ...SEC, "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" }).end(req.method === "HEAD" ? undefined : data);
      });
    } catch (e) { say("error", e.message); json(res, 500, { error: "Server error." }); }
  });

  const sweep = setInterval(() => {
    const now = Date.now(), win = cfg.rateWindowSec * 1000;
    for (const [ip, l] of hits) { const k = l.filter((t) => now - t < win); k.length ? hits.set(ip, k) : hits.delete(ip); }
    for (const [n, t] of lastByNumber) if (now - t > 3600_000) lastByNumber.delete(n);
  }, 60_000); sweep.unref?.();

  const shutdown = () => { clearInterval(sweep); for (const j of jobs.values()) { closeSock(j); wipe(j); } jobs.clear(); };
  return { server, cfg, jobs, stats, shutdown };
}
