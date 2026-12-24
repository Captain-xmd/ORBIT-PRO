import fs from "node:fs";
import { search, download } from "../downloader.js";
import { findUrl, safeUrl, duration, bytes } from "../utils.js";

const VIDEO_AS_VIDEO_MAX = 50 * 1048576;

async function deliver(c, { url, audio, meta }) {
  c.react("⏳");
  let file;
  try {
    file = await download(url, { audio });
    const title = meta?.title || file.title;
    if (audio) {
      if (meta?.thumb) await c.send({ image: { url: meta.thumb }, caption: `🎵 *${title}*\n${meta.channel ?? ""} ${meta.duration ? "• " + duration(meta.duration) : ""}\n📦 ${bytes(file.size)}` }).catch(() => {});
      await c.send({ audio: { url: file.path }, mimetype: "audio/mpeg", fileName: `${title}.mp3` });
    } else if (file.size <= VIDEO_AS_VIDEO_MAX) {
      await c.send({ video: { url: file.path }, mimetype: "video/mp4", caption: `🎬 ${title}` });
    } else {
      await c.send({ document: { url: file.path }, mimetype: "video/mp4", fileName: `${title}.mp4`, caption: `🎬 ${title}` });
    }
    c.react("✅");
  } catch (e) {
    c.react("❌");
    await c.reply(`❌ ${e.message}`);
  } finally { file?.cleanup(); }
}

/** Accepts a link, a replied-to link, or (when allowed) a search phrase. */
async function resolve(c, allowSearch) {
  const raw = c.text || c.quoted?.text || "";
  const link = findUrl(raw);
  if (link) {
    const ok = safeUrl(link);
    if (!ok) { await c.reply("❌ That link isn't allowed."); return null; }
    return { url: ok };
  }
  if (!allowSearch || !raw) return null;
  let hit;
  try { hit = await search(raw); }
  catch (e) { await c.reply(`❌ Search failed: ${e.message}`); return null; }
  if (!hit) await c.reply("❌ I couldn't find anything for that.");
  return hit ? { url: hit.url, meta: hit } : null;
}

const usage = (c, text) => c.reply(text);

export default [
  {
    name: "play", aliases: ["song", "music", "mp3"], category: "Media", desc: "Search & send a song as audio", usage: "<song name or link>",
    async run(c) {
      if (!(c.text || c.quoted?.text)) return usage(c, "Usage: play burna boy last last");
      const r = await resolve(c, true);
      if (r) await deliver(c, { ...r, audio: true });
    },
  },
  {
    name: "ytmp3", category: "Media", desc: "Link → mp3 audio", usage: "<link>",
    async run(c) { const r = await resolve(c, false); if (!r) return usage(c, "Usage: ytmp3 <link>"); await deliver(c, { ...r, audio: true }); },
  },
  {
    name: "video", aliases: ["ytv", "mp4", "ytmp4"], category: "Media", desc: "Search/link → video (720p max)", usage: "<name or link>",
    async run(c) {
      if (!(c.text || c.quoted?.text)) return usage(c, "Usage: video funny cat compilation");
      const r = await resolve(c, true);
      if (r) await deliver(c, { ...r, audio: false });
    },
  },
  {
    name: "dl", aliases: ["download", "tiktok", "tt", "instagram", "ig", "facebook", "fb", "twitter", "x"], category: "Media",
    desc: "Download a video from TikTok, Instagram, Facebook, X, YouTube…", usage: "<link>",
    async run(c) { const r = await resolve(c, false); if (!r) return usage(c, "Send a link, e.g. dl https://vm.tiktok.com/..."); await deliver(c, { ...r, audio: false }); },
  },
];
