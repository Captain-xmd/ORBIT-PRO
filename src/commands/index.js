import general from "./general.js";
import ai from "./ai.js";
import media from "./media.js";
import group from "./group.js";
import owner from "./owner.js";

export const list = [...general, ...ai, ...media, ...group, ...owner];
export const commands = new Map();
for (const cmd of list) {
  commands.set(cmd.name, cmd);
  for (const a of cmd.aliases ?? []) commands.set(a, cmd);
}

// Additional commands ported from the supplied src.zip command collection.
import alive from "./alive.js";
import calc from "./calc.js";
import dice from "./dice.js";
import flip from "./flip.js";
import quote from "./quote.js";
import joke from "./joke.js";
import say from "./say.js";
import ping from "./ping.js";
import id from "./id.js";
import groupinfo from "./groupinfo.js";
import link from "./link.js";
import tagall from "./tagall.js";
import hidetag from "./hidetag.js";
import promote from "./promote.js";
import demote from "./demote.js";
import kick from "./kick.js";
import time from "./time.js";

const extras = [alive, calc, dice, flip, quote, joke, say, ping, id, groupinfo, link, tagall, hidetag, promote, demote, kick, time];
for (const cmd of extras) {
  if (list.some((existing) => existing.name === cmd.name)) continue;
  list.push(cmd);
  commands.set(cmd.name, cmd);
  for (const alias of cmd.aliases ?? []) commands.set(alias, cmd);
}
