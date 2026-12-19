import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ffmpeg } from "./downloader.js";

/** Converts an image/video buffer to a 512x512 WebP sticker using the bundled ffmpeg. */
export async function toSticker(buffer, isVideo = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbit-st-"));
  const inp = path.join(dir, "in"), out = path.join(dir, "out.webp");
  fs.writeFileSync(inp, buffer);
  const scale = "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000,format=rgba";
  const args = ["-y", "-i", inp, ...(isVideo ? ["-t", "8", "-vf", `fps=12,${scale}`, "-loop", "0", "-an"] : ["-vf", scale, "-frames:v", "1"]),
    "-c:v", "libwebp", "-q:v", "60", out];
  try {
    await new Promise((res, rej) => {
      const p = spawn(ffmpeg, args, { stdio: "ignore" });
      const t = setTimeout(() => { p.kill("SIGKILL"); rej(new Error("Sticker conversion timed out")); }, 45_000);
      p.on("error", rej);
      p.on("close", (code) => { clearTimeout(t); code === 0 ? res() : rej(new Error("Sticker conversion failed")); });
    });
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
