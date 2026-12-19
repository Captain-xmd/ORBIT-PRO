import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { config } from "./config.js";
import { log } from "./logger.js";

const TAG = "ORBIT~";
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);
const markerFile = () => path.join(config.dataDir, ".logged-out");

/** creds.json -> compact string you can paste into SESSION_ID. */
export function encodeSession(credsPath) {
  return TAG + zlib.gzipSync(fs.readFileSync(credsPath)).toString("base64url");
}

/** SESSION_ID -> creds JSON string. Accepts ORBIT~ (gzip) or plain base64 JSON. */
export function decodeSession(id) {
  const body = id.replace(/^ORBIT~/, "").trim();
  try { return zlib.gunzipSync(Buffer.from(body, "base64url")).toString("utf8"); }
  catch { return Buffer.from(body, "base64").toString("utf8"); }
}

/** Writes creds.json from SESSION_ID when there is no local login yet. */
export function restoreSession() {
  const id = config.sessionId;
  if (!id) return false;
  const creds = path.join(config.authDir, "creds.json");
  if (fs.existsSync(creds)) return false; // local state is always fresher
  try {
    if (fs.existsSync(markerFile()) && fs.readFileSync(markerFile(), "utf8") === hash(id)) {
      log.warn("SESSION_ID was logged out from WhatsApp. Generate a new one (or use PAIRING_NUMBER).");
      return false;
    }
    const json = decodeSession(id);
    JSON.parse(json); // validate
    fs.mkdirSync(config.authDir, { recursive: true });
    fs.writeFileSync(creds, json);
    log.ok("Session restored from SESSION_ID");
    return true;
  } catch (e) {
    log.error("SESSION_ID is invalid or corrupted:", e.message);
    return false;
  }
}

/** Called when WhatsApp logs the device out: wipe local auth and remember not to reuse this SESSION_ID. */
export function clearSession() {
  fs.rmSync(config.authDir, { recursive: true, force: true });
  if (config.sessionId) {
    fs.mkdirSync(config.dataDir, { recursive: true });
    fs.writeFileSync(markerFile(), hash(config.sessionId));
  }
}
