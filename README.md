# ORBIT XMD PRO ❄ Ice Edition

A production-ready WhatsApp bot built on [Baileys 7](https://github.com/WhiskeySockets/Baileys) (multi-device, no browser needed).

**Features:** hacking-lab **pairing website** · ice-themed menu · session-code login · pairing code or QR · AI chatbot (OpenAI-compatible or Claude) with memory · keyword auto-replies · group management (tagall, kick, promote, antilink, welcome...) · music & video downloads (YouTube, TikTok, Instagram, Facebook, X) · stickers · translate/summarize · rate limiting · owner controls · health endpoint · Docker/PM2 ready.

> ⚠️ **Read first:** Baileys is an *unofficial* WhatsApp client. WhatsApp can ban numbers that automate heavily or spam. Use a spare number, don't mass-message, and keep rate limits on. Only download content you have the right to download.

---

## 1. Quick start (3 minutes)

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Edit `.env` (at minimum `OWNER_NUMBER`, and `AI_API_KEY` if you want the smart chatbot), then:

```bash
npm start
```

First login, pick one:

| Method | How |
|---|---|
| **Pairing code** | Set `PAIRING_NUMBER=2547...` (the number you are linking). A code like `ABCD-1234` appears in the console. On the phone: **WhatsApp → Settings → Linked devices → Link a device → Link with phone number instead**, then type it. |
| **QR code** | Leave `PAIRING_NUMBER` empty. Scan the QR printed in the console. |

After linking, the session is saved in `auth/`. Restarts reconnect automatically.

## 2. Get a SESSION_ID (for hosting)

Hosts often wipe files on restart, so move the login into an environment variable:

1. Link once locally (step 1).
2. Run `npm run session`.
3. Copy the `ORBIT~...` string into the host's env var `SESSION_ID`.

On a host with no saved `auth/` folder, the bot rebuilds the login from `SESSION_ID` at startup. If a local `auth/` exists it always wins (it is fresher).

> 🔐 `SESSION_ID` is full access to that WhatsApp account. Treat it like a password. **Never paste it into third-party "session generator" websites**, and never share it.
>
> Only run **one** copy per session. Two running copies kick each other off (the bot exits with a clear message if it detects that).

## 3. Settings (`.env`)

Everything is documented in `.env.example`. Key ones:

| Variable | Purpose |
|---|---|
| `OWNER_NUMBER` | Owner(s), digits only, comma-separated |
| `PREFIX` | `.` by default; `.,!` for several; `none` for no prefix |
| `MODE` | `public` or `private` (owner only). Change live with `.mode` |
| `SESSION_ID` / `PAIRING_NUMBER` | Login method |
| `AI_PROVIDER` / `AI_API_KEY` / `AI_MODEL` / `AI_BASE_URL` | Chatbot brain. `openai` works with OpenAI, Groq, OpenRouter, etc.; `anthropic` uses Claude |
| `CHATBOT_DM` | AI replies to normal DMs (groups: `.chatbot on`, then mention/reply to the bot) |
| `DOWNLOAD_MAX_MB` | Max file size for downloads |
| `YTDLP_COOKIES` | Cookies file if a host's IP gets "confirm you're not a bot" |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_SEC` | Anti-spam per user |

Run `npm run doctor` to validate your setup (Node, ffmpeg, yt-dlp, AI key).

## 4. Commands

Send `.menu` in WhatsApp: an ice-blue banner with your status, then every command in its own frosty box per section (General, AI, Media, Tools, Group, Owner), sorted A-Z. The menu lists **names only**: no long descriptions.

- `.menu media` (or `ai`, `group`, `tools`...) shows one section.
- `.menu play` shows the details for one command (usage, aliases, section) on demand.
- The picture is `assets/orbit-menu.jpg` - replace it, or set `MENU_IMAGE` to a file path / image URL (or `none`). The same picture is sent to the owner when the bot connects.

Highlights:

- **AI:** `.ai <question>`, `.chatbot on|off`, `.reset`, `.translate <lang> <text>`, `.summarize`
- **Media:** `.play <song>`, `.ytmp3 <link>`, `.video <name or link>`, `.dl <link>`
- **Tools:** `.sticker`, `.weather <city>`, `.calc 2+2`
- **Group (admins):** `.tagall`, `.hidetag`, `.kick`, `.add`, `.promote`, `.demote`, `.mute`/`.unmute`, `.antilink off|delete|kick`, `.welcome on|off`, `.link`, `.del`
- **Extra commands:** `.alive`, `.ping`, `.time`, `.id`, `.owner`, `.calc`, `.dice`, `.flip`, `.quote`, `.joke`, `.say`, `.groupinfo`, `.link`, `.tagall`, `.hidetag`, `.promote`, `.demote`, `.kick`.
- **Owner:** `.mode`, `.ban`/`.unban`, `.block`, `.addreply trigger | response`, `.replies`, `.autoread on|off`, `.anticall on|off`, `.join`, `.leave`, `.restart`

Auto-replies: `.addreply price | Hi {name}, prices start at $5` - the bot answers whenever someone says "price".

## 4b. Pairing website (hacking-lab style)

A self-hosted site where you enter a number, get an 8-character pairing code, link the phone, and receive your `SESSION_ID`. No QR scanning, no console needed.

```bash
npm run pair          # http://localhost:3100
```

- Tabs: **Pair**, How it works, **Commands** (searchable, names only), Features, Deploy, FAQ.
- Live terminal log, countdown, blurred-until-revealed session box, copy/download.
- Matrix/snow rain background, `ICE` and `MATRIX` colour themes (toggle in the top bar).
- The SESSION_ID is also sent to the linked WhatsApp chat (`PAIR_SEND_TO_CHAT=false` to disable).
- After changing commands, run `npm run pair:build` to refresh the Commands tab.

**Security model:** nothing is saved to a database or your project folders. Credentials live in the OS temp folder and memory only and are wiped when the user copies the SESSION_ID (or after `PAIR_RESULT_TTL_SEC`). Numbers are masked in logs. There is per-IP rate limiting, a cap on simultaneous attempts, strict security headers and a CSP.

> 🔐 A pairing site hands out full WhatsApp account access, so **host it yourself and serve it over HTTPS** (Railway/Render/Koyeb do this for you, or put Nginx/Caddy in front on a VPS). Never use or advertise a pairing site you don't control, and only pair numbers you own or have permission to link. Settings are in `.env.example` under "Pairing site".

## 5. Deploy

The bot is a long-running process and exposes `GET /` (JSON status) on `$PORT` for health checks.

**Docker**
```bash
docker build -t orbit-xmd-pro .
docker run -d --name orbit --restart unless-stopped --env-file .env \
  -v orbit-auth:/app/auth -v orbit-data:/app/data -p 3000:3000 orbit-xmd-pro
```

**VPS with PM2**
```bash
npm install && npm i -g pm2
pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
```

**Railway / Render / Koyeb / Heroku / panels**
- Start command: `npm start` (a `Procfile` is included). Node 20+.
- Paste your `.env` values into the host's environment variables, including `SESSION_ID`.
- If the host has persistent disk/volume, mount it at `auth/` and `data/` so settings survive.
- Free tiers that sleep when idle will disconnect the bot. Use an always-on plan.

**Updating yt-dlp:** the bot downloads the official yt-dlp binary on first use and refreshes it every 24 hours. If a host can't run it, install yt-dlp yourself and set `YTDLP_PATH`.

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| No pairing code appears | Number must be digits with country code; delete `auth/` and restart; make sure `SESSION_ID` is empty |
| "Logged out" and exit | Device was removed on the phone. Pair again or create a new `SESSION_ID` |
| "Another instance is using this session" | Stop the duplicate deployment/local copy |
| Downloads fail with "sign in / bot" | Set `YTDLP_COOKIES` to an exported cookies.txt |
| Bot replies twice | Two copies running |
| `EPERM` on Windows Desktop | Move the project out of Desktop/OneDrive (e.g. `C:\dev\orbit`) |

## 7. Project layout

```
index.js            entry point
src/bot.js          connection, pairing, reconnect
src/handler.js      message routing, permissions, antilink, chatbot
src/commands/       general, ai, media, group, owner
src/ai.js           chatbot (OpenAI-compatible / Claude)
src/downloader.js   yt-dlp + ffmpeg wrapper
src/session.js      SESSION_ID encode/restore
src/banner.js       menu / connected picture
pair/               pairing website (server.js, index.js, public/)
assets/orbit-menu.jpg  the picture
scripts/            doctor, session, gen-commands
```


### Added commands from the supplied `src.zip`

The ORBIT PRO build now includes 18 additional commands: `alive`, `calc`, `dice`, `flip`, `quote`, `joke`, `say`, `ping`, `owner`, `id`, `groupinfo`, `link`, `tagall`, `hidetag`, `promote`, `demote`, `kick`, and `time`. Group-management actions require the sender to be a group admin (or bot owner) and require the bot to be a group admin where WhatsApp requires it.
