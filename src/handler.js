import { downloadMediaMessage } from "@whiskeysockets/baileys";
import { config } from "./config.js";
import { db } from "./store.js";
import { log, baileysLogger } from "./logger.js";
import * as ai from "./ai.js";
import { commands, list as commandList } from "./commands/index.js";
import { IdSet, groupCache, unwrap, typeOf, textOf, userOf } from "./utils.js";

export const sentIds = new IdSet(3000); // ids of messages the bot itself sent (loop guard)
const seen = new IdSet(3000);
const hits = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now - v.at > 120_000) hits.delete(k); }, 60_000).unref();

const LINK = /(https?:\/\/|www\.|chat\.whatsapp\.com\/)\S+/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const users = (arr) => new Set(arr.filter(Boolean).map(userOf));
const matches = (p, set) => [p.id, p.lid, p.phoneNumber].some((x) => x && set.has(userOf(x)));
export const setting = (key) => db.setting(key, config[key]);

function rateLimited(user) {
  const now = Date.now(), win = config.rateLimit.windowSec * 1000;
  const e = hits.get(user) ?? { at: now, times: [] };
  e.times = e.times.filter((t) => now - t < win); e.times.push(now); e.at = now;
  hits.set(user, e);
  return e.times.length > config.rateLimit.max;
}

async function getMeta(sock, jid) {
  let m = groupCache.get(jid);
  if (!m) { m = await sock.groupMetadata(jid); groupCache.set(jid, m); }
  return m;
}

function autoReplyFor(text) {
  const t = text.toLowerCase().trim();
  for (const [k, v] of Object.entries(db.data.replies)) {
    if (t === k || (k.length >= 3 && new RegExp(`(^|\\W)${esc(k)}(\\W|$)`, "i").test(t))) return v;
  }
  return null;
}

export async function handleMessage(sock, msg) {
  const key = msg.key;
  const jid = key.remoteJid;
  if (!jid || !msg.message) return;

  if (jid === "status@broadcast") {
    if (setting("autoViewStatus")) await sock.readMessages([key]).catch(() => {});
    return;
  }
  if (jid.endsWith("@newsletter") || jid.endsWith("@broadcast")) return;
  if (key.id && (seen.has(key.id) || sentIds.has(key.id))) return;
  if (key.id) seen.add(key.id);

  const content = unwrap(msg.message);
  const type = typeOf(content);
  if (!type || ["protocolMessage", "senderKeyDistributionMessage", "reactionMessage"].includes(type)) return;

  const text = textOf(content).trim();
  const fromMe = Boolean(key.fromMe);
  const isGroup = jid.endsWith("@g.us");
  const prefix = config.prefixes.find((p) => text.startsWith(p)) ?? null;
  if (fromMe && prefix === null) return; // never chat with ourselves, only accept owner commands

  // who is this?
  const me = users([sock.user?.id, sock.user?.lid]);
  const ids = isGroup ? [key.participant, key.participantAlt] : [key.remoteJid, key.remoteJidAlt];
  const senderSet = fromMe ? me : users(ids);
  const sender = fromMe ? sock.user?.id : (key.participant || key.remoteJid);
  const phone = [...ids, sender].find((j) => j?.endsWith("@s.whatsapp.net"));
  const senderNum = userOf(phone || sender);
  if (!fromMe && senderNum) db.recordUser(senderNum);
  const isOwner = fromMe || config.ownerNumbers.some((n) => senderSet.has(n));

  if (!isOwner && (setting("mode") === "private" || db.isBanned(senderNum))) return;
  if (setting("autoRead")) sock.readMessages([key]).catch(() => {});

  let meta = null;
  if (isGroup) meta = await getMeta(sock, jid).catch(() => null);
  const isAdmin = Boolean(meta?.participants.some((p) => p.admin && matches(p, senderSet)));
  const isBotAdmin = Boolean(meta?.participants.some((p) => p.admin && matches(p, me)));

  const info = content[type]?.contextInfo;
  const qc = info?.quotedMessage ? unwrap(info.quotedMessage) : null;
  const quoted = qc ? {
    content: qc, raw: info.quotedMessage, type: typeOf(qc), text: textOf(qc),
    key: { remoteJid: jid, id: info.stanzaId, participant: info.participant, fromMe: me.has(userOf(info.participant)) },
    sender: info.participant,
  } : null;
  const mentioned = info?.mentionedJid ?? [];

  const ctx = {
    sock, msg, jid, isGroup, meta, sender, senderNum, pushName: msg.pushName || "", fromMe,
    botName: config.botName, owners: config.ownerNumbers, args: [], text: "",
    group: async () => ({ meta: meta || await getMeta(sock, jid), isAdmin, isBotAdmin }),
    isOwner, isAdmin, isBotAdmin, content, type, quoted, mentioned, config, db, prefix, commandList,
    reply: (t, o = {}) => sock.sendMessage(jid, { text: t, ...o }, { quoted: msg }),
    send: (c, o = {}) => sock.sendMessage(jid, c, { quoted: msg, ...o }),
    react: (e) => sock.sendMessage(jid, { react: { text: e, key } }).catch(() => {}),
    typing: (on = true) => sock.sendPresenceUpdate(on ? "composing" : "paused", jid).catch(() => {}),
    /** Buffer of the image/video/sticker in this message or the one it replies to. */
    async media() {
      const own = ["imageMessage", "videoMessage", "stickerMessage"].includes(type) ? msg : null;
      const q = quoted && ["imageMessage", "videoMessage", "stickerMessage"].includes(quoted.type)
        ? { key: quoted.key, message: quoted.raw } : null;
      const target = own || q;
      if (!target) return null;
      const kind = (own ? type : quoted.type).replace("Message", "");
      const buffer = await downloadMediaMessage(target, "buffer", {}, { logger: baileysLogger, reuploadRequest: sock.updateMediaMessage });
      return { buffer, kind };
    },
  };

  // ---- commands ----
  if (prefix !== null) {
    const [name, ...args] = text.slice(prefix.length).trim().split(/\s+/);
    const cmd = commands.get((name || "").toLowerCase());
    if (!cmd) return;
    if (!isOwner && rateLimited(senderNum)) return;
    if ((cmd.owner || cmd.ownerOnly) && !isOwner) return ctx.reply("🔒 This command is for the bot owner only.");
    if ((cmd.group || cmd.groupOnly || cmd.adminOnly) && !isGroup) return ctx.reply("👥 This command only works in groups.");
    if ((cmd.admin || cmd.adminOnly) && !(isAdmin || isOwner)) return ctx.reply("🛡️ Only group admins can use this.");
    if ((cmd.botAdmin || cmd.needsBotAdmin) && !isBotAdmin) return ctx.reply("⚠️ Make me a group admin first, then try again.");
    Object.assign(ctx, { cmd: cmd.name, args, text: args.join(" ") });
    if (setting("autoTyping")) ctx.typing();
    try { await cmd.run(ctx); }
    catch (e) { log.error(`Command ${cmd.name} failed:`, e.message); await ctx.reply("⚠️ Something went wrong running that command.").catch(() => {}); }
    finally { if (setting("autoTyping")) ctx.typing(false); }
    return;
  }

  if (!text) return;

  // ---- group protection ----
  if (isGroup && !isAdmin && !isOwner && LINK.test(text)) {
    const mode = db.chat(jid).antilink;
    if (mode && mode !== "off" && isBotAdmin) {
      await sock.sendMessage(jid, { delete: key }).catch(() => {});
      const warnKey = `${jid}:${senderNum}`;
      const n = db.addWarn(warnKey);
      if (mode === "kick" && n >= config.antilinkMaxWarns) {
        db.resetWarn(warnKey);
        await sock.groupParticipantsUpdate(jid, [sender], "remove").catch(() => {});
        await sock.sendMessage(jid, { text: `🚫 @${senderNum} was removed for sending links.`, mentions: [sender] });
      } else {
        await sock.sendMessage(jid, { text: `⚠️ @${senderNum} links are not allowed here${mode === "kick" ? ` (warning ${n}/${config.antilinkMaxWarns})` : ""}.`, mentions: [sender] });
      }
      return;
    }
  }

  if (isOwner && fromMe) return;
  if (rateLimited(senderNum)) return;

  // ---- keyword auto-replies ----
  if (isGroup ? db.chat(jid).autoreply !== false : true) {
    const r = autoReplyFor(text);
    if (r) return ctx.reply(r.replace(/\{name\}/gi, ctx.pushName || "there").replace(/\{time\}/gi, new Date().toLocaleTimeString()));
  }

  // ---- smart chatbot ----
  const enabled = db.chat(jid).chatbot ?? (isGroup ? false : config.chatbotDm);
  const botSet = me;
  const addressed = !isGroup || mentioned.some((j) => botSet.has(userOf(j))) || botSet.has(userOf(info?.participant));
  if (!enabled || !addressed) return;

  if (!ai.aiEnabled()) {
    const r = ai.smalltalk(text);
    if (r && !isGroup) await ctx.reply(r);
    return;
  }
  const clean = text.replace(/@\d+/g, "").trim() || text;
  ctx.typing();
  const out = await ai.chat(jid, clean, isGroup ? ctx.pushName : "");
  ctx.typing(false);
  await ctx.reply(out ?? "⚠️ I couldn't reach my AI brain right now. Please try again in a moment.");
}

export async function onParticipants(sock, { id, participants, action }) {
  groupCache.del(id);
  const c = db.chat(id);
  if (!c.welcome || !["add", "remove"].includes(action)) return;
  const meta = await getMeta(sock, id).catch(() => null);
  for (const p of participants) {
    const jid = typeof p === "string" ? p : p.id;
    const tag = `@${userOf(jid)}`;
    const text = action === "add"
      ? `👋 Welcome ${tag} to *${meta?.subject ?? "the group"}*!\nSend *${config.prefixes[0]}menu* to see what I can do.`
      : `👋 ${tag} left the group. Goodbye!`;
    await sock.sendMessage(id, { text, mentions: [jid] }).catch(() => {});
  }
}
