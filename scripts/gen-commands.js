// Writes pair/public/commands.json (command names only) for the pairing site's COMMANDS tab.
import fs from "node:fs";
import { list } from "../src/commands/index.js";
const out = list.map((c) => ({ name: c.name, category: c.category, admin: !!c.admin, group: !!c.group, owner: !!c.owner }));
fs.writeFileSync(new URL("../pair/public/commands.json", import.meta.url), JSON.stringify(out));
console.log(`commands.json written (${out.length} commands)`);
process.exit(0);
