import os from "node:os";
import { config } from "../config.js";
import { uptime, userOf } from "../utils.js";
import { setting } from "../handler.js";
import { db } from "../store.js";
import { bannerImage } from "../banner.js";

const ORDER = ["Owner", "Group", "AI", "Admin", "General", "Status", "Fun", "Pranks", "Text", "Info", "Download", "Tools"];
const ICONS = { Owner: "👑", Group: "👥", AI: "🤖", Admin: "🛡️", General: "🌐", Status: "📡", Fun: "🎲", Pranks: "🎭", Text: "✍️", Info: "ℹ️", Download: "⬇️", Tools: "🧰" };
const RULE = "══════════════════";

function menuCategory(cmd) {
  if (cmd.category === "Owner" && ["autoRead", "autoTyping", "autoViewStatus", "antiCall"].some((x) => cmd.name === x.toLowerCase())) return "Status";
  if (cmd.category === "Media") return "Download";
  if (["stats", "owner", "jid", "groupinfo", "admins"].includes(cmd.name)) return "Info";
  if (["calc", "weather", "sticker"].includes(cmd.name)) return "Tools";
  return cmd.category === "General" ? "General" : cmd.category;
}

function grouped(c) {
  const out = new Map(ORDER.map((k) => [k, []]));
  const seen = new Set();
  for (const cmd of c.commandList) {
    if (seen.has(cmd.name) || (cmd.owner && !c.isOwner)) continue;
    seen.add(cmd.name);
    const category = menuCategory(cmd);
    if (out.has(category)) out.get(category).push(cmd);
  }
  for (const items of out.values()) items.sort((a, b) => a.name.localeCompare(b.name));
  return new Map([...out].filter(([, items]) => items.length));
}

function section(prefix, category, items) {
  const rows = items.map((cmd, index) => {
    const last = index === items.length - 1;
    const tags = (cmd.owner ? " 👑" : "") + (cmd.admin ? " 🛡️" : "") + (cmd.group ? " 👥" : "");
    return `│✾${last ? "└" : "├"}─⋄ ${prefix}${cmd.name}${tags}`;
  });
  return `╭─⧼ ${category.toUpperCase()} ⧽─┈≽\n${rows.join("\n")}\n╰──────────┈⊷`;
}

function detail(prefix, cmd) {
  const aliases = cmd.aliases?.length ? cmd.aliases.map((a) => prefix + a).join(", ") : "None";
  return `╭─⧼ ${prefix}${cmd.name} ⧽─┈≽\n│✾ ${cmd.desc ?? "No description."}\n│✾ Usage: ${prefix}${cmd.name}${cmd.usage ? " " + cmd.usage : ""}\n│✾ Aliases: ${aliases}\n╰──────────┈⊷`;
}

export default [
  {
    name: "menu", aliases: ["help", "commands", "cmds"], category: "General", desc: "Show the ORBIT menu, a section, or command details", usage: "[section | command]",
    async run(c) {
      const prefix = c.config.prefixes[0];
      const categories = grouped(c);
      const pick = c.args[0]?.toLowerCase().replace(/^[^a-z0-9]+/, "");
      if (pick && pick !== "all") {
        const hit = [...categories].find(([name]) => name.toLowerCase() === pick);
        if (hit) return c.reply(section(prefix, hit[0], hit[1]));
        const cmd = c.commandList.find((item) => item.name === pick || item.aliases?.includes(pick));
        if (cmd && !(cmd.owner && !c.isOwner)) return c.reply(detail(prefix, cmd));
        return c.reply(`No active command or section named *${pick}*.\nSections: ${[...categories.keys()].map((name) => name.toLowerCase()).join(" · ")}`);
      }

      const total = [...categories.values()].reduce((n, items) => n + items.length, 0);
      const platform = os.platform().toUpperCase();
      const mode = String(setting("mode")).toUpperCase();
      const owner = c.config.ownerName || "Captain";
      const time = new Date().toLocaleString("en-GB", { timeZone: "Africa/Nairobi" });
      const header =
        `╭─${RULE}⊷❍\n` +
        `┋ ʙᴏᴛ ɴᴀᴍᴇ: *${config.botName}*\n` +
        `┋ ᴄᴏᴍᴍᴀɴᴅs: *${total}*\n` +
        `┋ ᴘʟᴀᴛғᴏʀᴍ: *${platform}*\n` +
        `┋ ᴏᴡɴᴇʀ: *${owner}*\n` +
        `┋ ᴍᴏᴅᴇ: *${mode}*\n` +
        `┋ ᴜsᴇʀs: *${db.userCount()}*\n` +
        `┋ ᴜᴘᴛɪᴍᴇ: *${uptime()}*\n` +
        `┋ ᴛɪᴍᴇ: *${time}*\n` +
        `╰══════════════════⍟`;
      const body = [...categories].map(([name, items]) => section(prefix, name, items)).join("\n\n");
      const footer =
        `\n\n╭─〔 ☠️ COMMUNITY ACCESS ☠️ 〕─╮\n` +
        `│ ⛓️ GROUP ➜ https://chat.whatsapp.com/LpHONqMdieVAqj42x2mIKi\n` +
        `│ ⌬ CHANNEL ➜ https://whatsapp.com/channel/0029VbBwDHQG8l5I2Tjvv51G\n` +
        `╰────────────────────╯\n\n` +
        `> 𝐏ᴏᴡᴇʀᴇᴅ 𝐁ʏ ${owner}\n` +
        `Use ${prefix}menu <section> or ${prefix}menu <command> for details.\n` +
        `Only working commands are listed; unavailable requested features are not counted.`;
      const img = bannerImage();
      if (img) await c.send({ image: img, caption: header }); else await c.reply(header);
      await c.reply(body + footer);
    },
  },
  {
    name: "ping", aliases: ["speed"], category: "General", desc: "Check bot latency",
    async run(c) {
      const t = Date.now();
      const m = await c.reply("❄️ Scanning the ice...");
      await c.sock.sendMessage(c.jid, { text: `🧊 *Pong!* ${Date.now() - t} ms  ❄️`, edit: m.key });
    },
  },
  { name: "alive", category: "General", desc: "Is the bot online?", run: (c) => c.reply(`🧊 *${config.botName}* is awake and ice cold.\n❄️ Uptime: ${uptime()}`) },
  { name: "uptime", aliases: ["runtime"], category: "General", desc: "How long the bot has been up", run: (c) => c.reply(`❄️ Uptime: *${uptime()}*`) },
  {
    name: "stats", aliases: ["report"], category: "General", desc: "Server & bot stats",
    run: (c) => c.reply(
      `🧊 *Stats*\n• Node: ${process.version}\n• Platform: ${os.platform()} ${os.arch()}\n• RAM: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB / ${(os.totalmem() / 1073741824).toFixed(1)} GB\n• Uptime: ${uptime()}\n• Chats configured: ${Object.keys(db.data.chats).length}\n• Auto-replies: ${Object.keys(db.data.replies).length}`),
  },
  {
    name: "owner", category: "General", desc: "Contact the owner",
    run: (c) => c.reply(c.config.ownerNumbers.length ? `👑 *${c.config.ownerName}*\nwa.me/${c.config.ownerNumbers[0]}` : "Owner contact is not configured."),
  },
  {
    name: "count", category: "Info", desc: "Show the number of unique users who have messaged the bot",
    run: (c) => c.reply(`👥 Unique users recorded: *${db.userCount()}*`),
  },
  {
    name: "time", category: "General", desc: "Show the current East Africa time",
    run: (c) => c.reply(`🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })} (EAT)`),
  },
  {
    name: "say", category: "Tools", desc: "Repeat a message", usage: "<message>",
    run: (c) => c.text ? c.reply(c.text) : c.reply("Usage: say Hello everyone"),
  },
  {
    name: "jid", aliases: ["id"], category: "General", desc: "Show chat and sender ID",
    run: (c) => c.reply(`Chat: ${c.jid}\nYou: ${c.sender}\nNumber: ${c.senderNum}`),
  },
  {
    name: "calc", category: "Tools", desc: "Calculator", usage: "<2+2*5>",
    run: async (c) => {
      const expr = c.text.replace(/\^/g, "**");
      if (!expr || !/^[\d+\-*/%().\s*]+$/.test(expr)) return c.reply("Usage: calc 12*(3+4)");
      try { const v = Function(`"use strict";return (${expr})`)(); return c.reply(`🧮 ${c.text} = *${Number.isFinite(v) ? +v.toFixed(8) : "undefined"}*`); }
      catch { return c.reply("That expression isn't valid."); }
    },
  },
  {
    name: "weather", category: "Tools", desc: "Current weather", usage: "<city>",
    async run(c) {
      if (!c.text) return c.reply("Usage: weather Nairobi");
      const r = await fetch(`https://wttr.in/${encodeURIComponent(c.text)}?format=%l:+%c+%t+(feels+%f),+%h+humidity,+wind+%w`, { signal: AbortSignal.timeout(10_000) });
      const t = (await r.text()).trim();
      return c.reply(r.ok && t ? `🌤️ ${t}` : "Couldn't find that place.");
    },
  },
  {
    name: "sticker", aliases: ["s"], category: "Tools", desc: "Image/video → sticker (send or reply to media)",
    async run(c) {
      const media = await c.media();
      if (!media || media.kind === "sticker") return c.reply("Send or reply to an image/short video with *sticker*.");
      const { toSticker } = await import("../sticker.js");
      await c.send({ sticker: await toSticker(media.buffer, media.kind === "video") });
    },
  },
];
