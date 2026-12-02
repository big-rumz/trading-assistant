# Trading Assistant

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
