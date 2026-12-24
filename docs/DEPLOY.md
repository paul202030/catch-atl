# Deploying Catch ATL

Catch ATL has **zero runtime dependencies** and can run locally on Node 22, on Cloudflare Workers (free tier), or in any container host.

> **Never commit `MARTA_API_KEY` to git.** Always store it in `.env` (gitignored), Cloudflare Secrets, or your host's environment variables.

---

## Option 1: Cloudflare Workers (Recommended Free Hosting)

1. Install Wrangler or use `npx`:
   ```bash
   npx wrangler login
   ```
2. Set your MARTA Rail Realtime API key as an encrypted Worker secret:
   ```bash
   npx wrangler secret put MARTA_API_KEY
   ```
3. *(Optional)* Persist crowd-spotted CQ400 reports across Cloudflare edge isolates with KV:
   ```bash
   npx wrangler kv namespace create REPORTS_KV
   ```
   Copy the returned `id` into `wrangler.toml` under `[[kv_namespaces]]`.
4. Deploy both the `/api/*` proxy and the static `./public` app + widgets:
   ```bash
   npx wrangler deploy
   ```

Your app will be live at `https://catch-atl.<your-subdomain>.workers.dev`, and embeddable widgets at `/widgets/`.

---

## Option 2: Self-Host on Node.js 22+

```bash
cp .env.example .env
# Add your MARTA_API_KEY in .env
npm start
```

Serves on `http://localhost:8787` (override with `PORT`).

---

## Option 3: API Key Activation Behavior

Newly registered keys from <https://itsmarta.com/developer-reg-rtt.aspx> take up to **24 hours** to activate.

- Before activation (HTTP 400 `Invalid API Key`), `/api/arrivals` automatically serves deterministic simulated trains with `mode: "demo"` and `reason: "key_pending"`.
- The moment MARTA returns a valid JSON array, Catch ATL switches to `mode: "live"` automatically — **no redeploy or restart needed**.
- Check status anytime at `GET /api/health` (never exposes the key value).
