import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { config } from "./config.js";
import { log } from "./logger.js";

export const ffmpeg = ffmpegPath;
const binDir = path.resolve("bin");
const isWin = process.platform === "win32";
const localBin = path.join(binDir, isWin ? "yt-dlp.exe" : "yt-dlp");
let bin = null;
let active = 0;
const queue = [];

const works = (cmd) => new Promise((resolve) => {
  const p = spawn(cmd, ["--version"], { stdio: "ignore" });
  p.on("error", () => resolve(false));
  p.on("close", (c) => resolve(c === 0));
});

function assetName() {
  if (isWin) return "yt-dlp.exe";
  if (process.platform === "darwin") return "yt-dlp_macos";
  if (process.platform === "linux") {
    if (process.arch === "arm64") return "yt-dlp_linux_aarch64";
    if (process.arch === "arm") return "yt-dlp_linux_armv7l";
    return "yt-dlp_linux";
  }
  return null;
}

/** Finds yt-dlp (env path, ./bin, PATH) or downloads the official standalone binary. */
export async function ensureYtdlp() {
  if (bin) return bin;
  for (const c of [config.downloads.ytdlpPath, localBin, "yt-dlp"].filter(Boolean)) {
    if (await works(c)) return (bin = c);
  }
  const asset = assetName();
  if (!config.downloads.autoInstall || !asset)
    throw new Error("yt-dlp not found. Install it (pip install yt-dlp) or set YTDLP_PATH.");
  log.info("Downloading yt-dlp (one-time)...");
  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, { redirect: "follow" });
  if (!res.ok) throw new Error(`Could not download yt-dlp (HTTP ${res.status})`);
  fs.mkdirSync(binDir, { recursive: true });
  fs.writeFileSync(localBin, Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
  if (!(await works(localBin))) throw new Error("Downloaded yt-dlp does not run on this system. Install it manually.");
  log.ok("yt-dlp installed");
  return (bin = localBin);
}

/** Keeps the bundled binary fresh (sites change often). Best-effort. */
export async function autoUpdateYtdlp() {
  try {
    const b = await ensureYtdlp();
    if (b !== localBin) return;
    await run(["-U"], 60);
  } catch (e) { log.debug("yt-dlp update skipped:", e.message); }
}

function run(args, timeoutSec) {
  return new Promise(async (resolve, reject) => {
    const cmd = await ensureYtdlp().catch(reject);
    if (!cmd) return;
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("Timed out")); }, timeoutSec * 1000);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve(out) : reject(new Error(friendlyError(err)));
    });
  });
}

function friendlyError(err) {
  if (/max-filesize|larger than max/i.test(err)) return `File is larger than ${config.downloads.maxMb} MB.`;
  if (/Sign in to confirm|bot/i.test(err)) return "The site asked for a login/bot check (set YTDLP_COOKIES to fix).";
  if (/private|unavailable|removed|not available/i.test(err)) return "That video is private or unavailable.";
  if (/Unsupported URL/i.test(err)) return "That link is not supported.";
  const line = err.trim().split("\n").filter((l) => /ERROR/.test(l)).pop();
  return line ? line.replace(/^.*ERROR:\s*/, "").slice(0, 160) : "Download failed.";
}

/** Run at most `concurrent` heavy jobs at once; others wait their turn. */
async function limited(fn) {
  if (active >= config.downloads.concurrent) await new Promise((r) => queue.push(r));
  active++;
  try { return await fn(); } finally { active--; queue.shift()?.(); }
}

const cookies = () => (config.downloads.cookiesFile ? ["--cookies", config.downloads.cookiesFile] : []);

export async function search(query) {
  const out = await limited(() => run(["ytsearch1:" + query, "--flat-playlist", "-J", "--no-warnings", ...cookies()], 40));
  const e = JSON.parse(out).entries?.[0];
  if (!e) return null;
  return {
    title: e.title, id: e.id, url: `https://www.youtube.com/watch?v=${e.id}`,
    duration: e.duration, channel: e.channel || e.uploader,
    thumb: e.thumbnails?.length ? e.thumbnails[e.thumbnails.length - 1].url : null,
  };
}

/** Downloads audio (mp3) or video (mp4). Returns { path, title, size, cleanup }. */
export function download(url, { audio = false } = {}) {
  return limited(async () => {
    const { maxMb, timeoutSec } = config.downloads;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbit-"));
    const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
    const args = [
      "--no-playlist", "--no-warnings", "--no-simulate", "--restrict-filenames",
      "--max-filesize", `${maxMb}M`, "--socket-timeout", "20", "--retries", "3",
      "--ffmpeg-location", ffmpeg, ...cookies(),
      "-o", path.join(dir, "%(id).60s.%(ext)s"),
      "--print", "after_move:%(title)s\t%(filepath)s",
      ...(audio
        ? ["-f", "bestaudio/best", "-x", "--audio-format", "mp3", "--audio-quality", "0"]
        : ["-f", "bv*[height<=720]+ba/b[height<=720]/b", "--merge-output-format", "mp4"]),
      url,
    ];
    try {
      const out = await run(args, timeoutSec);
      const line = out.trim().split("\n").filter(Boolean).pop() || "";
      const [title, file] = line.split("\t");
      if (!file || !fs.existsSync(file)) throw new Error("Download finished but the file is missing.");
      const size = fs.statSync(file).size;
      if (size > maxMb * 1048576) throw new Error(`File is larger than ${maxMb} MB.`);
      return { path: file, title: title || "media", size, cleanup };
    } catch (e) { cleanup(); throw e; }
  });
}
