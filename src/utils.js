import NodeCache from "node-cache";
import { extractMessageContent, getContentType } from "@whiskeysockets/baileys";

export const groupCache = new NodeCache({ stdTTL: 300, useClones: false });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const userOf = (jid) => String(jid || "").split("@")[0].split(":")[0];
export const bytes = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
export const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function uptime(sec = process.uptime()) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).join(" ");
}
export function duration(sec) {
  sec = Number(sec) || 0;
  const m = Math.floor(sec / 60), s = String(Math.floor(sec % 60)).padStart(2, "0");
  return `${m}:${s}`;
}

/** Small LRU-ish set for message-id dedupe. */
export class IdSet {
  constructor(max = 2000) { this.max = max; this.set = new Set(); }
  has(id) { return this.set.has(id); }
  add(id) { this.set.add(id); if (this.set.size > this.max) this.set.delete(this.set.values().next().value); }
}

export function unwrap(message) { return extractMessageContent(message) || {}; }
export function typeOf(content) { return getContentType(content); }
export function textOf(c) {
  return c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption ||
    c.documentMessage?.caption || c.buttonsResponseMessage?.selectedButtonId || c.listResponseMessage?.singleSelectReply?.selectedRowId ||
    c.templateButtonReplyMessage?.selectedId || "";
}

const BLOCKED_HOST = /^(localhost|.*\.local|.*\.internal)$/i;
const PRIVATE_IP = /^(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;
/** Accept only public http(s) URLs (basic SSRF guard before handing links to yt-dlp). */
export function safeUrl(input) {
  try {
    const u = new URL(input);
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (BLOCKED_HOST.test(host) || PRIVATE_IP.test(host)) return null;
    return u.toString();
  } catch { return null; }
}
export const findUrl = (text) => (text.match(/https?:\/\/[^\s]+/i) || [])[0] || null;

/** Mentioned users or the author of a quoted message in a WhatsApp command. */
export function getTargets(msg) {
  const m = unwrap(msg?.message ?? {});
  const content = m.extendedTextMessage || m.imageMessage || m.videoMessage || m.documentMessage || {};
  const info = content.contextInfo || {};
  const targets = [...(info.mentionedJid || [])];
  if (!targets.length && info.participant) targets.push(info.participant);
  return [...new Set(targets)];
}
export function formatUptime(seconds = process.uptime()) {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)

  return `${d ? d + 'd ' : ''}${h}h ${m}m ${s}s`
}