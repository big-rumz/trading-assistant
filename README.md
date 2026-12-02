# Trading Assistant

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete Cloudflare Workers deployment instructions for both the landing Worker and the dashboard Worker, including the dashboard's Supabase build variables.

A mobile-first chart-analysis workspace for Pocket Option-style screenshots. REAL and OTC are explicitly separated in settings and signal history.

## Stack
- Dashboard: React 19, Vite, TypeScript, Tailwind CSS 4 and Lucide.
- Backend: Supabase Auth, PostgreSQL, private Storage and Edge Functions.
- Vision: Cloudflare Workers AI `@cf/qwen/qwen3.8-27b`.
- Cloudflare credentials stay in Supabase Function Secrets, never in the browser.

## Dashboard setup
1. Use Node.js 22 or newer.
2. Copy `dashboard/.env.example` to `dashboard/.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Only the publishable key belongs in the browser.
4. From the repository root run `npm install`, then `npm run dev`.
5. Create an account using the dashboard sign-up form. Confirm your email if Supabase email confirmation is enabled.

## Supabase configuration
Project ref: `ykfkhqgenvymrsyoxxaa`.

The `analyze-chart` Edge Function must keep JWT verification enabled. Function secrets:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`

Never commit these secrets or put them in frontend environment variables.

## Current workflow
1. Sign in through Supabase Auth.
2. Select REAL or OTC.
3. Upload JPEG, PNG or WebP (maximum 8 MiB).
4. Choose timeframe, expiry, payout threshold, sensitivity and indicators.
5. The dashboard creates an analysis session, uploads the screenshot to private Storage, invokes the vision function and saves the result.
6. Review recent signals in Signal History.

## Safety and known limitations
- Confidence means visual/setup interpretation confidence, not probability of winning.
- No trades are executed. No broker credentials are requested or stored.
- Outcome tracking, statistical calibration/backtesting, automated candle extraction and the Manifest V3 browser extension remain unfinished.
- Screenshots remain in private Storage until deleted. Configure retention and deletion controls before public launch.
- Validate live inference with an authenticated account and representative REAL and OTC charts before relying on it.

## Build checks
```bash
npm install
npm run typecheck
npm run build
```

## Browser extension (Manifest V3 MVP)

The `extension/` folder contains a capture-and-analyze extension for Chromium browsers that support Manifest V3 content scripts and extension popups.

1. In `extension/config.js`, replace `YOUR_SUPABASE_PUBLISHABLE_KEY` with the project's Supabase publishable key. This is a browser-safe key; do not use a secret/service-role key.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the repository's `extension/` folder.
3. Sign in from the extension popup using the same Supabase Auth account used in the dashboard.
4. Open a Pocket Option chart, choose the correct REAL or OTC mode and settings in the extension popup, then choose **Capture & analyze current chart**.
5. The extension captures the visible tab, calls the authenticated Edge Function, displays the result in the page's draggable Shadow DOM panel, and writes the session/signal to the signed-in user's history.

The current content-script match pattern targets `*.pocketoption.com`. Confirm the actual chart host used by your account before loading the extension. Android browser support depends on whether that browser supports installing desktop-style Manifest V3 extensions; this has not been device-tested.

The extension does not place trades or access broker credentials. The chart screenshot is sent to the Supabase Edge Function for inference and is not uploaded to Storage by the extension MVP. The dashboard upload flow stores screenshots in the private bucket.
