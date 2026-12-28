# Catch ATL

![Catch ATL — Live Atlanta Rail & CQ400 Tracker](public/og-card.png)

**Live site:** [https://catch-atl.cloud.run](https://catch-atl.cloud.run) · **Widgets & Rollout Watch:** [https://catch-atl.cloud.run/widgets/](https://catch-atl.cloud.run/widgets/)

An open-source, ultra-lightweight live rail companion and **Stadler CQ400 new-train tracker** for Atlanta — built as a free community gift, with embeddable widgets for all 38 stations and a fleet rollout tracker.

Just open it in a browser. Nothing to install, tiny payload, works cleanly on low-storage phones, and your location never leaves your device.

> **Unofficial & Not Affiliated:** Catch ATL is a free, open-source community project (MIT), maintained on a best-effort basis. It is **not** affiliated with, endorsed by, or sponsored by MARTA, and uses **no** MARTA logos or trademarked graphics.

---

## What It Does

- **Shows the new CQ400 trains live on the map (default view)**
  - Pre-seeded **North–South** CQ400 runs:
    - **`#404`** — Red Line (North Springs ↔ Airport / Lindbergh)
    - **`#305`** — Gold Line (Doraville ↔ Airport)
  - Toggle **All trains** anytime to see every live train across all four lines.
  - **East–West (Blue Line `1xx`)** CQ400 IDs aren't pre-seeded yet — and MARTA's feed exposes run numbers rather than car numbers, so IDs may rotate. Any rider can tap a train and report *"It's a new train"*; once **2 distinct riders** confirm, it lights up with the pink CQ400 star. (Green Line `2xx` cannot run 4-car CQ400s until Bankhead's platform is extended.)
  - Briefly retains known/confirmed CQ400s as **last seen** (up to 15 min) when they transiently drop out of MARTA's live feed.
- **Tells you when to leave (never tells you to run):** *Get on*, *Walk a bit faster*, *Leave now*, *Leave in X min*, or *Take the long way*.
- **Daylight-only scenic detours:** When you have extra minutes before sunset, suggests a park, art piece, or landmark along your walk (from `public/data/packs/walks.json`).
- **Line gap warnings:** Spots >20-minute headways and timetable-only lines before you head downstairs.
- **Share your train:** One-tap link (`#train=404&line=RED&at=midtown`) so a friend can follow the exact train you're on.
- **Embeddable widgets & rollout tracker** under [`public/widgets/`](public/widgets/):
  - **CQ400 Live Radar** (`widgets/cq400-radar.html`)
  - **Station "Leave Now" Card** for all 38 stations (`widgets/station-card.html?station=five-points&dir=N&walk=5`)
  - **CQ400 Fleet Rollout Watch** (`widgets/rollout-dashboard.html`)
  - **Interactive Gallery & Copyable Embed Codes** (`widgets/index.html`)

---

## Help Make It Better (Coders & Non-Coders)

You don't need to write code to contribute:

1. **Spot an East–West (Blue Line `1xx`) CQ400 — or notice `#404` / `#305` moved to a new run ID?**
   Open the [**Spot a New Train**](../../issues/new?template=spot-new-train.yml) issue template (or tap the train right in the app).
2. **Know a great daylight detour, park, mural, or landmark near a station?**
   Use the [**Add a Detour Place**](../../issues/new?template=add-detour-place.yml) template, or paste a prompt from [`docs/PROMPT-CONTRIBUTING.md`](docs/PROMPT-CONTRIBUTING.md) into any AI assistant to generate a ready-to-merge JSON entry.
3. **Want an official CQ400 field in MARTA's feed?**
   See [`docs/ASK-MARTA.md`](docs/ASK-MARTA.md) for a polite, ready-to-send request for a vehicle-series field.
4. **Developers:** Good starter areas include cartography & label polish, accessibility, multi-city adapters (for other cities rolling out new fleets), and widget themes. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

---

## Quick Start (Local, Zero Runtime Dependencies)

Requires **Node.js 22+**.

```bash
git clone https://github.com/paul202030/catch-atl.git
cd catch-atl
cp .env.example .env
# Add your free MARTA_API_KEY (https://itsmarta.com/developer-reg-rtt.aspx) — or skip it to run in demo mode
npm start
```

Open `http://localhost:8787` (main app) or `http://localhost:8787/widgets/` (widgets & rollout tracker).

> **Note on API key activation:** Newly issued MARTA keys can take up to 24 hours to activate. Catch ATL automatically falls back to deterministic simulated trains (`Simulated · key activating`) and switches to live data as soon as MARTA activates your key — no restart needed.

---

## Deploy Your Own

Works identically on **Node 22**, **Google Cloud Run**, or **Cloudflare Workers** (free tier). See [`docs/DEPLOY.md`](docs/DEPLOY.md).

```bash
# Cloudflare Workers
npx wrangler secret put MARTA_API_KEY
npx wrangler deploy
```

---

## API Endpoints

| Endpoint | Description |
| --- | --- |
| `GET /api/arrivals` | Normalized arrivals + `newTrains` (`mode: "live" \| "demo"`) |
| `GET /api/cq400` | Focused CQ400 feed (`knownTrains`, active/last-seen CQ400s, fleet stats) |
| `POST /api/new-train` | Submit a rider CQ400 sighting (`{ trainId, line }`), rate-limited |
| `GET /api/health` | Status check (`mode`, `hasKey`, `knownCq400Ids`) — never exposes secrets |

---

## Run Tests

```bash
npm test
npm run validate:data
```

## License & Credit

Created by **Paul Holzapfel** and contributors. Code is [MIT](LICENSE). Detour place packs (`public/data/packs/walks.json`) are dedicated to the public domain under CC0-1.0. Please respect MARTA's website Terms & Conditions regarding trademarks and commercial use — see [`docs/ASK-MARTA.md`](docs/ASK-MARTA.md).
