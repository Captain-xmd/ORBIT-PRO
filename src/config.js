import "dotenv/config";
import path from "node:path";

const raw = (k, d = "") => String(process.env[k] ?? d).trim();
const bool = (k, d) => { const v = raw(k); return v === "" ? d : /^(1|true|yes|on|y)$/i.test(v); };
const int = (k, d) => { const n = parseInt(raw(k), 10); return Number.isFinite(n) ? n : d; };
const digits = (s) => String(s).replace(/\D/g, "");
const prefixes = () => {
  const v = process.env.PREFIX === undefined ? "." : process.env.PREFIX.trim();
  if (/^(none|null|no)$/i.test(v)) return [""];
  const list = v.split(",").map((s) => s.trim()).filter(Boolean);
  return list.length ? list : ["."];
};

const provider = raw("AI_PROVIDER", "openai").toLowerCase();
export const config = {
  botName: raw("BOT_NAME", "ORBIT XMD PRO"),
  ownerName: raw("OWNER_NAME", "Owner"),
  ownerNumbers: raw("OWNER_NUMBER").split(",").map(digits).filter(Boolean),
  prefixes: prefixes(),
  menuImage: raw("MENU_IMAGE"),
  mode: raw("MODE", "public").toLowerCase() === "private" ? "private" : "public",

  sessionId: raw("SESSION_ID"),
  pairingNumber: digits(raw("PAIRING_NUMBER")),
  authDir: path.resolve(raw("AUTH_DIR", "auth")),
  dataDir: path.resolve(raw("DATA_DIR", "data")),

  autoRead: bool("AUTO_READ", false),
  autoTyping: bool("AUTO_TYPING", true),
  alwaysOnline: bool("ALWAYS_ONLINE", false),
  autoViewStatus: bool("AUTO_VIEW_STATUS", false),
  antiCall: bool("ANTI_CALL", false),
  startupNotify: bool("STARTUP_NOTIFY", true),
  chatbotDm: bool("CHATBOT_DM", true),
  antilinkMaxWarns: int("ANTILINK_MAX_WARNS", 3),

  ai: {
    provider,
    apiKey: raw("AI_API_KEY") || raw("OPENAI_API_KEY") || raw("ANTHROPIC_API_KEY"),
    baseUrl: raw("AI_BASE_URL", "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: raw("AI_MODEL", provider === "anthropic" ? "claude-haiku-5-5" : "gpt-4o-mini"),
    maxHistory: int("AI_MAX_HISTORY", 12),
    maxTokens: int("AI_MAX_TOKENS", 500),
    systemPrompt: raw("AI_SYSTEM_PROMPT",
      "You are ORBIT, a friendly and concise WhatsApp assistant. Reply in the user's language. " +
      "Keep answers short (under ~120 words) unless asked for more. Use WhatsApp formatting (*bold*, _italic_), no markdown headers or tables."),
  },

  downloads: {
    maxMb: int("DOWNLOAD_MAX_MB", 80),
    timeoutSec: int("DOWNLOAD_TIMEOUT_SEC", 180),
    concurrent: int("DOWNLOAD_CONCURRENCY", 2),
    ytdlpPath: raw("YTDLP_PATH"),
    cookiesFile: raw("YTDLP_COOKIES"),
    autoInstall: bool("YTDLP_AUTO_INSTALL", true),
  },

  rateLimit: { max: int("RATE_LIMIT_MAX", 6), windowSec: int("RATE_LIMIT_WINDOW_SEC", 20) },
  port: int("PORT", 3000),
  logLevel: raw("LOG_LEVEL", "info"),
};

export function validateConfig() {
  const errors = [], warnings = [];
  if (!config.sessionId && !config.pairingNumber)
    warnings.push("No SESSION_ID or PAIRING_NUMBER set: a QR code will be printed in the console on first start.");
  if (!config.ownerNumbers.length)
    warnings.push("OWNER_NUMBER is empty: owner-only commands only work from the linked phone itself.");
  if (!config.ai.apiKey)
    warnings.push("AI_API_KEY is empty: smart chatbot replies are disabled (basic auto-replies still work).");
  if (!["openai", "anthropic"].includes(config.ai.provider))
    errors.push(`AI_PROVIDER must be "openai" or "anthropic" (got "${config.ai.provider}").`);
  return { errors, warnings };
}
