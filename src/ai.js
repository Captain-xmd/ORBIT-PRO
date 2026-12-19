import { config } from "./config.js";
import { log } from "./logger.js";

const histories = new Map(); // chatId -> [{role, content}]
const { ai } = config;
export const aiEnabled = () => Boolean(ai.apiKey);

async function callModel(messages, system, maxTokens = ai.maxTokens) {
  const signal = AbortSignal.timeout(30_000);
  if (ai.provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal,
      headers: { "content-type": "application/json", "x-api-key": ai.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: ai.model, max_tokens: maxTokens, system, messages }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error?.message || `HTTP ${res.status}`);
    return j.content?.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  }
  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: "POST", signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${ai.apiKey}` },
    body: JSON.stringify({ model: ai.model, max_tokens: maxTokens, messages: [{ role: "system", content: system }, ...messages] }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message || `HTTP ${res.status}`);
  return j.choices?.[0]?.message?.content?.trim();
}

/** Conversational reply with per-chat memory. */
export async function chat(chatId, text, name = "") {
  const hist = histories.get(chatId) ?? [];
  const content = name ? `${name}: ${text}` : text;
  const messages = [...hist, { role: "user", content }];
  try {
    const reply = await callModel(messages, ai.systemPrompt);
    if (!reply) throw new Error("empty response");
    hist.push({ role: "user", content }, { role: "assistant", content: reply });
    while (hist.length > ai.maxHistory) hist.splice(0, 2);
    histories.set(chatId, hist);
    return reply;
  } catch (e) {
    log.warn("AI error:", e.message);
    return null;
  }
}

/** One-shot task (translate, summarize) with no memory. */
export async function oneShot(instruction, maxTokens = 700) {
  try { return await callModel([{ role: "user", content: instruction }], "You are a precise assistant. Reply with only the result.", maxTokens); }
  catch (e) { log.warn("AI error:", e.message); return null; }
}
export const resetChat = (chatId) => histories.delete(chatId);

/** Tiny rule-based fallback when no AI key is configured. */
export function smalltalk(text) {
  const t = text.toLowerCase().trim();
  if (/^(hi|hello|hey|hola|yo|sup|good (morning|afternoon|evening))\b/.test(t)) return "Hey! 👋 I'm ORBIT. Send *.menu* to see what I can do.";
  if (/how are you|how r u/.test(t)) return "Running at full power ⚡ How can I help?";
  if (/^(thanks|thank you|thx|ty)\b/.test(t)) return "Anytime! 🙌";
  if (/^(help|\?)$/.test(t)) return "Send *.menu* for all commands.";
  return null;
}
