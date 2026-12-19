import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/orbit-menu.jpg");
let cache = null, cachedFor = null;

/**
 * Picture shown with .menu and when the bot connects.
 * MENU_IMAGE: empty = bundled assets/orbit-menu.jpg, a file path, an https:// URL, or "none" to disable.
 * Returns a Buffer, { url }, or null (text only).
 */
export function bannerImage() {
  const v = config.menuImage;
  if (/^(none|off|false)$/i.test(v)) return null;
  if (/^https?:\/\//i.test(v)) return { url: v };
  const file = v ? path.resolve(v) : DEFAULT;
  if (cache && cachedFor === file) return cache;
  try { cache = fs.readFileSync(file); cachedFor = file; return cache; } catch { return null; }
}
