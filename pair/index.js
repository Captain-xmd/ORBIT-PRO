import fs from "node:fs";
import { createPairServer } from "./server.js";

const app = createPairServer();
// remove leftovers from a previous crash (they may contain credentials)
try { for (const d of fs.readdirSync(app.cfg.tmpRoot)) fs.rmSync(`${app.cfg.tmpRoot}/${d}`, { recursive: true, force: true }); } catch {}

app.server.listen(app.cfg.port, "0.0.0.0", () => {
  console.log(`\n  ❄  ORBIT PAIRING LAB online → http://localhost:${app.cfg.port}\n  Sessions live in memory + temp files only. Serve over HTTPS in production.\n`);
});
const stop = () => { app.shutdown(); app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
process.on("unhandledRejection", (e) => console.error("[pair] unhandled:", e?.message || e));
