// PM2: `pm2 start ecosystem.config.cjs && pm2 save && pm2 startup`
module.exports = {
  apps: [{
    name: "orbit-xmd-pro",
    script: "index.js",
    autorestart: true,
    max_restarts: 50,
    restart_delay: 5000,
    max_memory_restart: "500M",
    env: { NODE_ENV: "production" },
  }],
};
