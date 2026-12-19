import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, makeCacheableSignalKeyStore,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import { config } from "./config.js";
import { log, baileysLogger } from "./logger.js";
import { restoreSession, clearSession } from "./session.js";
import { handleMessage, onParticipants, sentIds, setting } from "./handler.js";
import { groupCache } from "./utils.js";
import { state as health } from "./health.js";
import { flush } from "./store.js";
import { bannerImage } from "./banner.js";
import { aiEnabled } from "./ai.js";
import { list as commandList } from "./commands/index.js";

let sock = null, retries = 0, stopping = false, announced = false, lastPair = 0;

export async function startBot() {
  restoreSession();
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); } catch { log.warn("Could not fetch latest WA version, using library default."); }

  sock = makeWASocket({
    version,
    logger: baileysLogger,
    browser: Browsers.ubuntu("Chrome"),
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, baileysLogger) },
    markOnlineOnConnect: config.alwaysOnline,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false,
    cachedGroupMetadata: async (jid) => groupCache.get(jid),
    getMessage: async () => undefined,
  });

  // remember every id we send so we never react to our own messages
  const rawSend = sock.sendMessage.bind(sock);
  sock.sendMessage = async (...a) => { const r = await rawSend(...a); if (r?.key?.id) sentIds.add(r.key.id); return r; };

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr && !sock.authState.creds.registered) {
      if (config.pairingNumber) {
        if (Date.now() - lastPair > 55_000) {
          lastPair = Date.now();
          try {
            const code = await sock.requestPairingCode(config.pairingNumber);
            const pretty = code.match(/.{1,4}/g)?.join("-") ?? code;
            console.log(`\n  ┌──────────────────────────────────────────┐\n  │  PAIRING CODE:  ${pretty.padEnd(25)}│\n  └──────────────────────────────────────────┘`);
            console.log("  WhatsApp > Settings > Linked devices > Link a device > Link with phone number instead\n");
          } catch (e) { log.error("Pairing code request failed:", e.message); }
        }
      } else {
        log.info("Scan this QR in WhatsApp > Linked devices (or set PAIRING_NUMBER to use a code instead):");
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === "open") {
      retries = 0; health.connected = true; health.number = sock.user?.id?.split(":")[0] ?? null;
      log.ok(`${config.botName} connected as ${health.number}`);
      if (!announced && config.startupNotify) {
        announced = true;
        const to = config.ownerNumbers[0] ? `${config.ownerNumbers[0]}@s.whatsapp.net` : sock.user?.id?.replace(/:\d+@/, "@");
        const caption = `❄️ ╼━━━━━━━━━━━━━━━━━━━╾ ❄️\n      🧊 *${config.botName}*\n   _is online and ice cold_\n❄️ ╼━━━━━━━━━━━━━━━━━━━╾ ❄️\n\n╭──🧊 *STATUS*\n│ ❅ *Number* ⇢ ${health.number}\n│ ❅ *Prefix* ⇢ ${config.prefixes.map((p) => p || "(none)").join(" ")}\n│ ❅ *Mode* ⇢ ${setting("mode")}\n│ ❅ *Commands* ⇢ ${commandList.length}\n│ ❅ *AI chat* ⇢ ${aiEnabled() ? "on" : "off (set AI_API_KEY)"}\n╰${"─".repeat(18)}\n\nSend *${config.prefixes[0]}menu* to begin.`;
        const img = bannerImage();
        (img ? sock.sendMessage(to, { image: img, caption }) : sock.sendMessage(to, { text: caption })).catch(() => {});
      }
    }

    if (connection === "close") {
      health.connected = false;
      if (stopping) return;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden) {
        log.error("WhatsApp logged this device out. Clearing session; pair again (PAIRING_NUMBER / QR / a new SESSION_ID).");
        clearSession(); process.exit(1);
      }
      if (code === DisconnectReason.connectionReplaced) {
        log.error("Another instance is using this session. Stop the duplicate (local copy / old deployment) and restart.");
        process.exit(1);
      }
      const wait = code === DisconnectReason.restartRequired ? 500 : Math.min(2 ** retries++ * 1000, 30_000);
      log.warn(`Connection closed (${code ?? "unknown"}). Reconnecting in ${Math.round(wait / 1000)}s...`);
      setTimeout(() => startBot().catch((e) => log.error("Reconnect failed:", e.message)), wait);
    }
  });

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type !== "notify") return;
    for (const m of messages) handleMessage(sock, m).catch((e) => log.error("Handler error:", e.stack || e.message));
  });
  sock.ev.on("group-participants.update", (e) => onParticipants(sock, e).catch(() => {}));
  sock.ev.on("groups.update", async (ups) => {
    for (const u of ups) { try { groupCache.set(u.id, await sock.groupMetadata(u.id)); } catch { groupCache.del(u.id); } }
  });
  sock.ev.on("call", async (calls) => {
    if (!setting("antiCall")) return;
    for (const c of calls) if (c.status === "offer") {
      await sock.rejectCall(c.id, c.from).catch(() => {});
      await sock.sendMessage(c.from, { text: "📵 Calls aren't accepted on this number. Please send a text message instead." }).catch(() => {});
    }
  });
}

export async function stopBot() {
  stopping = true;
  flush();
  try { sock?.end(undefined); } catch {}
}
