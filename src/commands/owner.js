import { userOf } from "../utils.js";
import { flush } from "../store.js";

const numberFrom = (c) => (c.mentioned[0] ? userOf(c.mentioned[0]) : c.quoted?.sender ? userOf(c.quoted.sender) : (c.args[0] || "").replace(/\D/g, ""));
const toggle = (key, label) => ({
  name: key.toLowerCase(), category: "Owner", desc: `${label} on/off`, usage: "<on|off>", owner: true,
  run: (c) => {
    const v = c.args[0]?.toLowerCase();
    if (!["on", "off"].includes(v)) return c.reply(`${label} is *${c.db.setting(key, c.config[key]) ? "on" : "off"}*. Use: ${key.toLowerCase()} on | off`);
    c.db.setSetting(key, v === "on");
    return c.reply(`✅ ${label} ${v}.`);
  },
});

export default [
  {
    name: "mode", aliases: ["botmode"], category: "Owner", desc: "public (everyone) or private (owner only)", usage: "<public|private>", owner: true,
    run: (c) => {
      const v = c.args[0]?.toLowerCase();
      if (!["public", "private"].includes(v)) return c.reply(`Mode is *${c.db.setting("mode", c.config.mode)}*. Use: mode public | private`);
      c.db.setSetting("mode", v);
      return c.reply(`✅ Mode: ${v}`);
    },
  },
  toggle("autoRead", "Auto-read messages"),
  toggle("autoTyping", "Typing indicator"),
  toggle("autoViewStatus", "Auto-view statuses"),
  toggle("antiCall", "Reject calls"),
  {
    name: "ban", category: "Owner", desc: "Block a user from the bot", usage: "<@user | reply | number>", owner: true,
    run: (c) => { const n = numberFrom(c); if (!n) return c.reply("Mention, reply or give a number."); c.db.ban(n); return c.reply(`🚫 ${n} banned from using the bot.`); },
  },
  {
    name: "unban", category: "Owner", desc: "Allow a user again", usage: "<@user | reply | number>", owner: true,
    run: (c) => { const n = numberFrom(c); if (!n) return c.reply("Mention, reply or give a number."); c.db.unban(n); return c.reply(`✅ ${n} unbanned.`); },
  },
  { name: "banlist", category: "Owner", desc: "List banned users", owner: true, run: (c) => c.reply(c.db.data.banned.length ? "🚫 Banned:\n" + c.db.data.banned.map((n) => "• " + n).join("\n") : "No banned users.") },
  {
    name: "block", category: "Owner", desc: "Block a WhatsApp contact", usage: "<@user | reply | number>", owner: true,
    run: async (c) => { const n = numberFrom(c); if (!n) return c.reply("Mention, reply or give a number."); await c.sock.updateBlockStatus(`${n}@s.whatsapp.net`, "block"); return c.reply(`🔒 Blocked ${n}.`); },
  },
  {
    name: "unblock", category: "Owner", desc: "Unblock a WhatsApp contact", usage: "<number>", owner: true,
    run: async (c) => { const n = numberFrom(c); if (!n) return c.reply("Give a number."); await c.sock.updateBlockStatus(`${n}@s.whatsapp.net`, "unblock"); return c.reply(`🔓 Unblocked ${n}.`); },
  },
  {
    name: "addreply", category: "Owner", desc: "Add a keyword auto-reply", usage: "<trigger> | <response>", owner: true,
    run: (c) => {
      const [trigger, ...rest] = c.text.split("|"); const response = rest.join("|").trim();
      if (!trigger?.trim() || !response) return c.reply("Usage: addreply price | Our prices start at $5. Use {name} for the sender's name.");
      c.db.setReply(trigger.trim(), response);
      return c.reply(`✅ Auto-reply saved for "${trigger.trim().toLowerCase()}".`);
    },
  },
  { name: "delreply", category: "Owner", desc: "Remove an auto-reply", usage: "<trigger>", owner: true, run: (c) => c.reply(c.db.delReply(c.text) ? "🗑️ Removed." : "No such trigger.") },
  {
    name: "replies", category: "Owner", desc: "List auto-replies", owner: true,
    run: (c) => { const e = Object.entries(c.db.data.replies); return c.reply(e.length ? "💬 *Auto-replies*\n" + e.map(([k, v]) => `• ${k} → ${v.slice(0, 60)}`).join("\n") : "No auto-replies yet. Add one with *addreply*."); },
  },
  {
    name: "join", category: "Owner", desc: "Join a group by invite link", usage: "<link>", owner: true,
    run: async (c) => { const code = c.text.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/)?.[1]; if (!code) return c.reply("Send a valid invite link."); await c.sock.groupAcceptInvite(code); return c.reply("✅ Joined."); },
  },
  { name: "leave", category: "Owner", desc: "Leave this group", group: true, owner: true, run: async (c) => { await c.reply("👋 Bye!"); await c.sock.groupLeave(c.jid); } },
  { name: "restart", category: "Owner", desc: "Restart the bot (host brings it back)", owner: true, run: async (c) => { await c.reply("♻️ Restarting..."); flush(); setTimeout(() => process.exit(0), 800); } },
];
