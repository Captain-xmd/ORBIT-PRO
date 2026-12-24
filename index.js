import { config, validateConfig } from "./src/config.js";
import { log } from "./src/logger.js";

if (Number(process.versions.node.split(".")[0]) < 22) {
  console.error("ORBIT XMD PRO needs Node.js 22 or newer. Current:", process.version);
  process.exit(1);
}

console.log("\x1b[96m" + `
   ____  ____  ____ ___ _____   __  ____  __ ____    ____  ____   ___
  / __ \\/ __ \\/ __ )_ _|_   _|  \\ \\/ /  \\/  |  _ \\  |  _ \\|  _ \\ / _ \\
 | |  | | |_) |  _ \\| |  | |     \\  /| |\\/| | | | | | |_) | |_) | | | |
 | |__| |  _ <| |_) | |  | |     /  \\| |  | | |_| | |  __/|  _ <| |_| |
  \\____/|_| \\_\\____/___| |_|    /_/\\_\\_|  |_|____/  |_|   |_| \\_\\\\___/
` + "\x1b[0m\x1b[36m   ❄  ICE EDITION — cold-blooded fast\x1b[0m\n");

const { errors, warnings } = validateConfig();
warnings.forEach((w) => log.warn(w));
if (errors.length) { errors.forEach((e) => log.error(e)); process.exit(1); }

const { startHealth } = await import("./src/health.js");
const { startBot, stopBot } = await import("./src/bot.js");
const { autoUpdateYtdlp } = await import("./src/downloader.js");

startHealth();
await startBot();
autoUpdateYtdlp();
setInterval(autoUpdateYtdlp, 24 * 3600 * 1000).unref();

const shutdown = async (sig) => { log.info(`${sig} received, shutting down...`); await stopBot(); setTimeout(() => process.exit(0), 300); };
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (e) => log.error("Unhandled rejection:", e?.stack || e));
process.on("uncaughtException", (e) => { log.error("Uncaught exception:", e?.stack || e); });
