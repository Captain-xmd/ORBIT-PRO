import pino from "pino";
import { config } from "./config.js";

const C = { info: "\x1b[36m", warn: "\x1b[33m", error: "\x1b[31m", ok: "\x1b[32m", dim: "\x1b[90m", off: "\x1b[0m" };
const levels = { debug: 0, info: 1, warn: 2, error: 3 };
const min = levels[config.logLevel] ?? 1;
const stamp = () => new Date().toISOString().slice(11, 19);
const out = (lvl, color, args) => {
  if ((levels[lvl] ?? 1) < min) return;
  (lvl === "error" ? console.error : console.log)(`${C.dim}${stamp()}${C.off} ${color}${lvl.toUpperCase().padEnd(5)}${C.off}`, ...args);
};
export const log = {
  debug: (...a) => out("debug", C.dim, a),
  info: (...a) => out("info", C.info, a),
  ok: (...a) => out("info", C.ok, a),
  warn: (...a) => out("warn", C.warn, a),
  error: (...a) => out("error", C.error, a),
};
// Baileys is very chatty; keep it at "warn" unless LOG_LEVEL=debug.
export const baileysLogger = pino({ level: config.logLevel === "debug" ? "debug" : "warn" });
