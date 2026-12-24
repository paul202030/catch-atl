# Catch ATL

An open-source, ultra-lightweight live rail companion and **CQ400 new-train tracker** for Atlanta — plus small, embeddable widgets and a fleet rollout dashboard.

Just open it in a browser. Nothing to install, tiny payload, works great on low-storage phones, and your location never leaves your device.

> **Unofficial & Not Affiliated:** Catch ATL is a free, open-source community project (MIT). It is **not** affiliated with, endorsed by, or sponsored by MARTA, and uses **no** MARTA logos or trademarked graphics.

---

## What It Does

- **Highlights the new CQ400 trains right now**
  - Pre-seeded confirmed **North–South** CQ400 train IDs:
    - **`#404`** — Red Line (North Springs ↔ Airport / Lindbergh)
    - **`#305`** — Gold Line (Doraville ↔ Airport)
  - **East–West (Blue Line `1xx`)** CQ400 IDs aren't pre-seeded yet — any rider can tap a train and report *"It's a new train"*. Once **2 distinct riders** confirm, it lights up with the pink CQ400 star! (Green Line `2xx` cannot run 4-car CQ400s until Bankhead's platform is extended.)
  - Briefly retains known/confirmed CQ400s as **last seen** (up to 15 min) when they transiently drop out of MARTA's live feed.
- **Tells you when to leave (never tells you to run):** *Get on*, *Walk a bit faster*, *Leave now*, *Leave in X min*, or *Take the long way*.
- **Daylight-only scenic detours:** When you have extra minutes before sunset, suggests a park, art piece, or landmark along your walk (from `public/data/packs/walks.json`).
- **Line gap warnings:** Spots >20-minute headways and timetable-only lines before you head downstairs.
- **Share your train:** One-tap URL hash (`#train=404&line=RED&at=midtown`) so a friend can track the exact train you're on.
- **Embeddable widgets & rollout dashboard** under [`public/widgets/`](public/widgets/):
  - **CQ400 Live Radar** (`widgets/cq400-radar.html`)
  - **Station "Leave Now" Card** (`widgets/station-card.html?station=five-points&dir=N&walk=5`)
  - **CQ400 Rollout & Station Watch Dashboard** (`widgets/rollout-dashboard.html`)
  - **Interactive Gallery & Copyable Embed Codes** (`widgets/index.html`)

---

## Quick Start (Local, Zero Dependencies)

Requires **Node.js 22+**.

```bash
git clone https://github.com/paul202030/catch-atl.git
cd catch-atl
cp .env.example .env
# Edit .env and add your MARTA_API_KEY (free at https://itsmarta.com/developer-reg-rtt.aspx)
npm start
```

Open `http://localhost:8787` (main app) or `http://localhost:8787/widgets/` (widgets & rollout dashboard).

> **Note on API key activation:** Newly issued MARTA keys can take up to 24 hours to activate (returning HTTP 400 `Invalid API Key` in the meantime). Catch ATL automatically falls back to deterministic simulated trains (`Simulated · key activating`) and switches straight to live data as soon as MARTA activates your key — no restart or redeploy needed.

---

## Deploy Free to Cloudflare Workers

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for full instructions. Short version:

```bash
npx wrangler secret put MARTA_API_KEY
npx wrangler deploy
```

The shared Fetch-standard proxy (`worker/proxy.js`) runs identically in Cloudflare Workers and Node 22.

---

## API Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /api/arrivals` | Normalized arrivals + `newTrains` (`mode: "live" \| "demo"`) |
| `GET /api/cq400` | Focused CQ400 feed (`knownTrains`, active/last-seen CQ400s, fleet stats) |
| `POST /api/new-train` | Submit a rider CQ400 sighting (`{ trainId, line }`), rate-limited |
| `GET /api/health` | Status check (`mode`, `hasKey`, `knownCq400Ids`) — never exposes secrets |

---

## Built for Public Contribution (Coders & Non-Coders)

You don't need to write code to make Catch ATL better:

- **Spotted an East–West (Blue Line `1xx`) CQ400 train ID?** Open the [Spot a New Train](.github/ISSUE_TEMPLATE/spot-new-train.yml) issue template.
- **Know a great daylight detour, café landmark, or neighborhood event near a station?** Use the [Add a Detour Place](.github/ISSUE_TEMPLATE/add-detour-place.yml) issue template or paste a ready-made prompt from [`docs/PROMPT-CONTRIBUTING.md`](docs/PROMPT-CONTRIBUTING.md) into your favorite AI assistant.
- Every pull request is validated automatically by Node's built-in test runner (`npm test`).

---

## Repository Map

```text
public/
  index.html              Main live rail companion app
  styles.css              Swiss-transit stylesheet (light/dark)
  sw.js                   Offline shell service worker
  data/
    network.json          38 stations & 4 rail line paths
    cq400.json            Confirmed CQ400 seed IDs (#404 Red, #305 Gold)
    packs/walks.json      Daylight scenic detours (CC0-1.0)
  js/core/                Pure ES modules (feed, trains, cq400, nudge, scenic, demo...)
  js/ui/                  App controller, SVG map renderer, API client
  widgets/
    index.html            Embeddable widgets gallery + iframe snippets
    cq400-radar.html      Live CQ400 Radar widget
    station-card.html     Station Leave-Now card
    rollout-dashboard.html CQ400 Fleet Rollout & Station Watch dashboard
worker/
  proxy.js                Shared live API proxy + caching + rate-limited spotting
  index.js                Cloudflare Workers entrypoint
server.mjs                Zero-dependency Node 22 dev/self-host server
docs/
  ASK-MARTA.md            Draft email requesting an official CQ400 field
  DEPLOY.md               Cloudflare Workers, Node, and Cloud Run deploy guide
  PROMPT-CONTRIBUTING.md  Copy-paste prompts for non-coders
  MARTA_ROLLOUT_WATCH.md  CQ400 rollout baseline & station watch notes
tests/                    node:test suites for core logic, proxy, and data schemas
```

---

## Run Tests

```bash
npm test
npm run validate:data
```

## License

Code is [MIT](LICENSE). Detour place packs (`public/data/packs/walks.json`) are dedicated to the public domain under CC0-1.0. Please respect MARTA's website Terms & Conditions regarding trademarks and commercial use before building commercial products on top of MARTA data — see [`docs/ASK-MARTA.md`](docs/ASK-MARTA.md).
