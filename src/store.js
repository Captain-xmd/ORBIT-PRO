import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { log } from "./logger.js";

const file = path.join(config.dataDir, "db.json");
const fresh = () => ({ settings: {}, chats: {}, replies: {}, banned: [], warns: {}, users: [] });
let data = fresh();
let timer = null;

try {
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (fs.existsSync(file)) data = { ...fresh(), ...JSON.parse(fs.readFileSync(file, "utf8")) };
} catch (e) { log.warn("Could not read data/db.json, starting fresh:", e.message); }

export function flush() {
  clearTimeout(timer);
  try {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  } catch (e) { log.error("Failed saving db:", e.message); }
}
const save = () => { clearTimeout(timer); timer = setTimeout(flush, 400); };

export const db = {
  data,
  chat: (jid) => (data.chats[jid] ??= {}),
  setChat(jid, patch) { Object.assign(this.chat(jid), patch); save(); },
  setting: (key, fallback) => (key in data.settings ? data.settings[key] : fallback),
  setSetting(key, value) { data.settings[key] = value; save(); },
  isBanned: (num) => data.banned.includes(num),
  recordUser(num) {
    const value = String(num || "").replace(/\D/g, "");
    if (!value) return;
    if (!Array.isArray(data.users)) data.users = [];
    if (!data.users.includes(value)) { data.users.push(value); save(); }
  },
  userCount: () => Array.isArray(data.users) ? data.users.length : 0,
  ban(num) { if (!data.banned.includes(num)) data.banned.push(num); save(); },
  unban(num) { data.banned = data.banned.filter((n) => n !== num); save(); },
  setReply(trigger, response) { data.replies[trigger.toLowerCase()] = response; save(); },
  delReply(trigger) { const ok = delete data.replies[trigger.toLowerCase()]; save(); return ok; },
  addWarn(key) { data.warns[key] = (data.warns[key] || 0) + 1; save(); return data.warns[key]; },
  resetWarn(key) { delete data.warns[key]; save(); },
};
