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
