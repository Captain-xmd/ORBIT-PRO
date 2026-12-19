import { userOf } from "../utils.js";

const targets = (c) => {
  const list = [...c.mentioned];
  if (c.quoted?.sender) list.push(c.quoted.sender);
  const nums = c.args.map((a) => a.replace(/\D/g, "")).filter((n) => n.length >= 7).map((n) => `${n}@s.whatsapp.net`);
  return [...new Set([...list, ...nums])];
};
const mention = (jids) => jids.map((j) => `@${userOf(j)}`).join(" ");

export default [
  {
    name: "tagall", aliases: ["everyone"], category: "Group", desc: "Mention every member", usage: "[message]", group: true, admin: true,
    run: (c) => {
      const ids = c.meta.participants.map((p) => p.id);
      return c.send({ text: `📢 *${c.text || "Attention everyone!"}*\n\n${ids.map((j) => "• @" + userOf(j)).join("\n")}`, mentions: ids });
    },
  },
  {
    name: "hidetag", aliases: ["announce"], category: "Group", desc: "Silently notify everyone with a message", usage: "<message>", group: true, admin: true,
    run: (c) => c.sock.sendMessage(c.jid, { text: c.text || c.quoted?.text || "📢", mentions: c.meta.participants.map((p) => p.id) }),
  },
  {
    name: "kick", aliases: ["remove"], category: "Group", desc: "Remove member(s)", usage: "<@user | reply>", group: true, admin: true, botAdmin: true,
    async run(c) {
      const t = targets(c); if (!t.length) return c.reply("Mention or reply to the person to remove.");
      await c.sock.groupParticipantsUpdate(c.jid, t, "remove");
      return c.send({ text: `👢 Removed ${mention(t)}`, mentions: t });
    },
  },
  {
    name: "add", category: "Group", desc: "Add a number", usage: "<number>", group: true, admin: true, botAdmin: true,
    async run(c) {
      const t = c.args.map((a) => a.replace(/\D/g, "")).filter((n) => n.length >= 7).map((n) => `${n}@s.whatsapp.net`);
      if (!t.length) return c.reply("Usage: add 2547XXXXXXXX");
      const res = await c.sock.groupParticipantsUpdate(c.jid, t, "add");
      return c.reply(res.every((r) => String(r.status) === "200") ? "✅ Added." : "⚠️ Couldn't add some numbers (privacy settings or invalid).");
    },
  },
  ...["promote", "demote"].map((action) => ({
    name: action, category: "Group", desc: `${action === "promote" ? "Make" : "Remove"} admin`, usage: "<@user | reply>", group: true, admin: true, botAdmin: true,
    async run(c) {
      const t = targets(c); if (!t.length) return c.reply("Mention or reply to the person.");
      await c.sock.groupParticipantsUpdate(c.jid, t, action);
      return c.send({ text: `${action === "promote" ? "⬆️ Promoted" : "⬇️ Demoted"} ${mention(t)}`, mentions: t });
    },
  })),
  {
    name: "mute", aliases: ["close", "lock"], category: "Group", desc: "Only admins can send messages", group: true, admin: true, botAdmin: true,
    run: async (c) => { await c.sock.groupSettingUpdate(c.jid, "announcement"); return c.reply("🔇 Group closed. Only admins can send messages."); },
  },
  {
    name: "unmute", aliases: ["open", "unlock"], category: "Group", desc: "Everyone can send messages", group: true, admin: true, botAdmin: true,
    run: async (c) => { await c.sock.groupSettingUpdate(c.jid, "not_announcement"); return c.reply("🔊 Group opened for everyone."); },
  },
  {
    name: "link", aliases: ["invite"], category: "Group", desc: "Get the group invite link", group: true, admin: true, botAdmin: true,
    run: async (c) => c.reply(`🔗 https://chat.whatsapp.com/${await c.sock.groupInviteCode(c.jid)}`),
  },
  {
    name: "revoke", aliases: ["resetlink"], category: "Group", desc: "Reset the invite link", group: true, admin: true, botAdmin: true,
    run: async (c) => { await c.sock.groupRevokeInvite(c.jid); return c.reply("♻️ Invite link reset."); },
  },
  {
    name: "del", aliases: ["delete"], category: "Group", desc: "Delete the replied message", group: true, admin: true, botAdmin: true,
    run: (c) => c.quoted ? c.sock.sendMessage(c.jid, { delete: c.quoted.key }) : c.reply("Reply to the message you want deleted."),
  },
  {
    name: "antilink", category: "Group", desc: "Block links: off | delete | kick", usage: "<off|delete|kick>", group: true, admin: true,
    run: (c) => {
      const m = c.args[0]?.toLowerCase();
      if (!["off", "delete", "kick"].includes(m)) return c.reply(`Antilink is *${c.db.chat(c.jid).antilink || "off"}*.\nUse: antilink off | delete | kick`);
      c.db.setChat(c.jid, { antilink: m });
      return c.reply(m === "off" ? "🔗 Antilink off." : `🛡️ Antilink on (${m}). I need to be admin for this to work.`);
    },
  },
  {
    name: "welcome", category: "Group", desc: "Welcome/goodbye messages", usage: "<on|off>", group: true, admin: true,
    run: (c) => {
      const v = c.args[0]?.toLowerCase();
      if (!["on", "off"].includes(v)) return c.reply(`Welcome messages are *${c.db.chat(c.jid).welcome ? "on" : "off"}*. Use: welcome on | off`);
      c.db.setChat(c.jid, { welcome: v === "on" });
      return c.reply(`👋 Welcome messages ${v}.`);
    },
  },
  {
    name: "groupinfo", aliases: ["ginfo"], category: "Group", desc: "Group details", group: true,
    run: (c) => {
      const m = c.meta, admins = m.participants.filter((p) => p.admin);
      return c.reply(`👥 *${m.subject}*\nMembers: ${m.participants.length}\nAdmins: ${admins.length}\nCreated: ${m.creation ? new Date(m.creation * 1000).toDateString() : "?"}\nMessages: ${m.announce ? "admins only" : "everyone"}\n\n${m.desc || "No description."}`);
    },
  },
  {
    name: "admins", category: "Group", desc: "Ping all admins", group: true,
    run: (c) => { const a = c.meta.participants.filter((p) => p.admin).map((p) => p.id); return c.send({ text: `🛡️ *Admins*\n${a.map((j) => "• @" + userOf(j)).join("\n")}`, mentions: a }); },
  },
];
