import http from "node:http";
import { config } from "./config.js";
import { log } from "./logger.js";

export const state = { connected: false, startedAt: Date.now(), number: null };

/** Tiny HTTP server so web hosts (Render, Railway, Koyeb, Heroku...) see a healthy service. */
export function startHealth() {
  const server = http.createServer((req, res) => {
    const body = JSON.stringify({
      name: config.botName, status: state.connected ? "connected" : "connecting",
      number: state.number, uptimeSec: Math.floor((Date.now() - state.startedAt) / 1000),
    });
    res.writeHead(200, { "content-type": "application/json" }).end(body);
  });
  server.on("error", (e) => log.warn("Health server not started:", e.message));
  server.listen(config.port, "0.0.0.0", () => log.info(`Health endpoint on :${config.port}`));
  return server;
}
