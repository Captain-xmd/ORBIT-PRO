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
let pending = null;
let active = 0;
const queue = [];

// YouTube requires a JavaScript runtime. yt-dlp only enables Deno by default, so point it at this Node.
const jsRuntime = ["--js-runtimes", `node:${process.execPath}`];

// Passing the flag here also rejects old yt-dlp builds that don't know it.
const works = (cmd) => new Promise((resolve) => {
  const p = spawn(cmd, [...jsRuntime, "--version"], { stdio: "ignore" });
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
export function ensureYtdlp() {
  if (bin) return Promise.resolve(bin);
  // Share one lookup so two callers never write the binary at the same time.
  pending ??= findYtdlp().finally(() => (pending = null));
  return pending;
}

async function findYtdlp() {
  if (Number(process.versions.node.split(".")[0]) < 22)
    throw new Error("Downloads need Node.js 22 or newer (current: " + process.version + ").");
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
  fs.writeFileSync(localBin + ".tmp", Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
  fs.renameSync(localBin + ".tmp", localBin);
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
    const p = spawn(cmd, [...jsRuntime, ...args], { stdio: ["ignore", "pipe", "pipe"] });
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
  if (/Sign in to confirm|not a bot/i.test(err)) return "The site asked for a login/bot check (set YTDLP_COOKIES to fix).";
  if (/Requested format is not available|No video formats/i.test(err)) return "No downloadable format found. Update yt-dlp and try again.";
  if (/HTTP Error 403/i.test(err)) return "The site blocked the download (HTTP 403). Try again, or set YTDLP_COOKIES.";
  if (/private video|video unavailable|has been removed/i.test(err)) return "That video is private or unavailable.";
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

const tooBig = () => Object.assign(new Error(`File is larger than ${config.downloads.maxMb} MB.`), { tooBig: true });

function runFfmpeg(args, timeoutSec) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutSec * 1000);
    p.stderr.on("data", (d) => (err = (err + d).slice(-20000)));
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); resolve({ code, err }); });
  });
}

/** WhatsApp plays H.264 + AAC MP4. Copy streams that already match, convert the rest. */
async function toWhatsappMp4(file, dir) {
  const { err } = await runFfmpeg(["-hide_banner", "-i", file], 30); // exits non-zero by design
  if (!/Stream #.*Video:/.test(err)) throw new Error("That link has no video.");
  const h264 = /Video: h264.*yuv420p/.test(err);
  const aac = !/Stream #.*Audio:/.test(err) || /Audio: aac/.test(err);
  const out = path.join(dir, "whatsapp.mp4");
  const res = await runFfmpeg([
    "-y", "-i", file, "-map", "0:v:0", "-map", "0:a:0?",
    ...(h264 ? ["-c:v", "copy"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]),
    ...(aac ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", "128k"]),
    "-movflags", "+faststart", out,
  ], config.downloads.timeoutSec);
  if (res.code !== 0) throw new Error("Could not convert the video for WhatsApp.");
  return out;
}

async function fetchMedia(url, dir, audio, height) {
  const { maxMb, timeoutSec } = config.downloads;
  const out = await run([
    "--no-playlist", "--no-warnings", "--no-simulate", "--restrict-filenames",
    "--max-filesize", `${maxMb}M`, "--socket-timeout", "20", "--retries", "3",
    "--ffmpeg-location", ffmpeg, ...cookies(),
    "-o", path.join(dir, `%(id).60s-${height}.%(ext)s`),
    "--print", "after_move:%(title)s\t%(filepath)s",
    ...(audio
      ? ["-f", "bestaudio/best", "-x", "--audio-format", "mp3", "--audio-quality", "2"]
      : ["-f", "bv*+ba/b", "-S", `vcodec:h264,res:${height},acodec:aac`, "--merge-output-format", "mp4"]),
    url,
  ], timeoutSec);
  const line = out.trim().split("\n").filter(Boolean).pop() || "";
  const [title, file] = line.split("\t");
  // yt-dlp exits successfully but writes nothing when --max-filesize skips a file.
  if (!file || !fs.existsSync(file)) throw tooBig();
  return { title: title || "media", file };
}

/** Downloads audio (mp3) or video (mp4). Returns { path, title, size, cleanup }. */
export function download(url, { audio = false } = {}) {
  return limited(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbit-"));
    const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
    try {
      // A video that is too large at 720p gets a second try at 360p.
      const heights = audio ? [0] : [720, 360];
      for (const height of heights) {
        try {
          const got = await fetchMedia(url, dir, audio, height);
          const file = audio ? got.file : await toWhatsappMp4(got.file, dir);
          const size = fs.statSync(file).size;
          if (size > config.downloads.maxMb * 1048576) throw tooBig();
          return { path: file, title: got.title, size, cleanup };
        } catch (e) {
          if (!e.tooBig || height === heights.at(-1)) throw e;
        }
      }
    } catch (e) { cleanup(); throw e; }
  });
}
