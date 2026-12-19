// `npm run doctor` - checks your setup before you deploy
import fs from "node:fs";
import { config, validateConfig } from "../src/config.js";
import { ensureYtdlp, ffmpeg } from "../src/downloader.js";
import { oneShot, aiEnabled } from "../src/ai.js";

const ok = (m) => console.log("  ✅", m), bad = (m) => console.log("  ❌", m), warn = (m) => console.log("  ⚠️ ", m);
console.log(`\n${config.botName} doctor\n`);
Number(process.versions.node.split(".")[0]) >= 20 ? ok(`Node ${process.version}`) : bad(`Node ${process.version} (need 20+)`);
const { errors, warnings } = validateConfig();
errors.forEach(bad); warnings.forEach(warn);
config.sessionId ? ok("SESSION_ID set") : config.pairingNumber ? ok("PAIRING_NUMBER set") : warn("Login will use a QR code");
fs.existsSync(`${config.authDir}/creds.json`) ? ok("Local session found") : warn("No local session yet (will log in on first start)");
fs.existsSync(ffmpeg) ? ok("ffmpeg available") : bad("ffmpeg missing - run npm install");
try { ok(`yt-dlp: ${await ensureYtdlp()}`); } catch (e) { bad(e.message); }
if (aiEnabled()) { const r = await oneShot("Reply with the single word OK", 10); r ? ok(`AI reachable (${config.ai.provider}/${config.ai.model})`) : bad("AI key set but the request failed - check AI_API_KEY / AI_BASE_URL / AI_MODEL"); }
console.log("");
