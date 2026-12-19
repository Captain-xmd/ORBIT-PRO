// Prints a SESSION_ID for the logged-in WhatsApp session in ./auth
import fs from "node:fs";
import path from "node:path";
import { config } from "../src/config.js";
import { encodeSession } from "../src/session.js";

const creds = path.join(config.authDir, "creds.json");
if (!fs.existsSync(creds)) {
  console.error(`No logged-in session found in ${config.authDir}.\nStart the bot once (npm start) and link your phone first, then run this again.`);
  process.exit(1);
}
const id = encodeSession(creds);
console.log("\nYour SESSION_ID (keep it SECRET - it gives full access to the WhatsApp account):\n");
console.log(id + "\n");
console.log("Paste it into your host's environment variables as SESSION_ID.");
