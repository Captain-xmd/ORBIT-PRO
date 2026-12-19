import * as ai from "../ai.js";

const needKey = (c) => c.reply("🤖 AI isn't configured. Set *AI_API_KEY* in the .env file.");

export default [
  {
    name: "ai", aliases: ["ask", "gpt", "bot"], category: "AI", desc: "Ask the AI anything", usage: "<question>",
    async run(c) {
      if (!ai.aiEnabled()) return needKey(c);
      const q = c.text || c.quoted?.text;
      if (!q) return c.reply("Ask me something, e.g. *ai explain blockchain simply*");
      const out = await ai.chat(c.jid, q, c.isGroup ? c.pushName : "");
      return c.reply(out ?? "⚠️ The AI service didn't respond. Try again shortly.");
    },
  },
  {
    name: "chatbot", category: "AI", desc: "Turn auto-chat on/off in this chat", usage: "<on|off>",
    async run(c) {
      const v = c.args[0]?.toLowerCase();
      if (!["on", "off"].includes(v)) return c.reply(`Chatbot is *${(c.db.chat(c.jid).chatbot ?? (!c.isGroup && c.config.chatbotDm)) ? "on" : "off"}* here.\nUse: chatbot on | off`);
      if (c.isGroup && !(c.isAdmin || c.isOwner)) return c.reply("🛡️ Only admins can change this in groups.");
      c.db.setChat(c.jid, { chatbot: v === "on" });
      return c.reply(v === "on"
        ? (c.isGroup ? "🤖 Chatbot on. Mention me or reply to my messages to chat." : "🤖 Chatbot on. Just talk to me!")
        : "🔕 Chatbot off.");
    },
  },
  { name: "reset", aliases: ["forget"], category: "AI", desc: "Clear AI memory for this chat", run: (c) => { ai.resetChat(c.jid); return c.reply("🧹 Memory cleared."); } },
  {
    name: "translate", aliases: ["tr"], category: "AI", desc: "Translate text (or a replied message)", usage: "<language> <text>",
    async run(c) {
      if (!ai.aiEnabled()) return needKey(c);
      const lang = c.args[0];
      const text = c.args.slice(1).join(" ") || c.quoted?.text;
      if (!lang || !text) return c.reply("Usage: translate french Good morning\n(or reply to a message: translate swahili)");
      return c.reply((await ai.oneShot(`Translate to ${lang}:\n\n${text}`)) ?? "⚠️ Translation failed.");
    },
  },
  {
    name: "summarize", aliases: ["tldr"], category: "AI", desc: "Summarize text (or a replied message)", usage: "<text>",
    async run(c) {
      if (!ai.aiEnabled()) return needKey(c);
      const text = c.text || c.quoted?.text;
      if (!text) return c.reply("Reply to a long message with *summarize*, or paste text after it.");
      return c.reply((await ai.oneShot(`Summarize in a few short bullet points:\n\n${text}`)) ?? "⚠️ Summary failed.");
    },
  },
];
