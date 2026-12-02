# Cloudflare Workers Deployment Guide

This repository deploys two separate Cloudflare Workers. Both are connected to GitHub through **Workers Builds** and deploy from the `main` branch.

## 1. Landing / download Worker

**Worker name:** `trading-assistant`  
**Repository:** `big-rumz/trading-assistant`  
**Root directory:** `worker`  
**Build command:** leave blank  
**Deploy command:**

```bash
npx wrangler deploy
```

The Worker configuration is `worker/wrangler.toml`. It serves static files from `worker/public` through the `ASSETS` binding and handles the `/health` route.

**Live URL:** https://trading-assistant.rumedaniel165.workers.dev  
**Health check:** https://trading-assistant.rumedaniel165.workers.dev/health

### Configure or repair the build

In Cloudflare:
1. Open **Workers & Pages** and select `trading-assistant`.
2. Open **Settings → Build**.
3. Confirm the Git repository is `big-rumz/trading-assistant` and the production branch is `main`.
4. Set the root directory to `worker`.
5. Leave the build command empty.
6. Set the deploy command to `npx wrangler deploy`.
7. Save. A new commit in the watched branch, or a manual retry/deploy, runs the build.

## 2. Dashboard Worker

**Worker name:** `trading-assistant-dashboard`  
**Repository:** `big-rumz/trading-assistant`  
**Root directory:** leave blank (the dashboard is an npm/Bun workspace in the repository root).

**Build command:**

```bash
bun run --filter @trading-assistant/dashboard build
```

**Deploy command:**

```bash
npx wrangler deploy --config dashboard/wrangler.toml
```

The Worker configuration is `dashboard/wrangler.toml`. Vite builds the React dashboard into `dashboard/dist`; Wrangler uploads those static assets and the Worker serves them using the `ASSETS` binding.

**Live URL:** https://trading-assistant-dashboard.rumedaniel165.workers.dev

### Required dashboard build variables

Vite reads these values at **build time**. Configure them on the dashboard Worker (not on the landing Worker):

1. In Cloudflare, open **Workers & Pages → trading-assistant-dashboard**.
2. Open **Settings → Build**.
3. Find **Build variables and secrets**.
4. Add these two variables:

| Variable name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://ykfkhqgenvymrsyoxxaa.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The Supabase project's publishable key (the same browser-safe key configured in `extension/config.js`) |

5. Save the build settings.
6. Start a new deployment / retry the latest build so Vite embeds the values in the new dashboard bundle.

The Supabase publishable key is intended for browser clients and will be visible in the built JavaScript. Never use a Supabase secret key or legacy service-role key here. Never put the Cloudflare API token or other backend secrets in a `VITE_*` variable.

### Local dashboard development

Copy `dashboard/.env.example` to `dashboard/.env.local` and set the same two `VITE_*` values. Then, from the repository root, run:

```bash
npm install
npm run dev
```

The `.env.local` file is ignored by Git. Do not commit it. Cloudflare Workers Builds does not read your phone/computer's local `.env.local`; use the Build variables and secrets section above for the live deployment.

## 3. Supabase and AI backend configuration

The dashboard and extension use Supabase Auth and the Supabase project configured in the client. Chart analysis runs through the Supabase Edge Function:

`https://ykfkhqgenvymrsyoxxaa.supabase.co/functions/v1/analyze-chart`

The Cloudflare account credentials used by that Edge Function belong in **Supabase Edge Function Secrets**, not in the dashboard's Vite variables:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`

Keep JWT verification enabled for the authenticated analysis function. Do not commit backend secrets to GitHub.

## 4. Deployment verification

After deploying each Worker:

1. Open the landing Worker URL and check that the landing page loads.
2. Open the landing Worker `/health` URL and confirm it returns JSON with `"ok": true`.
3. Open the dashboard Worker URL and confirm the dashboard renders.
4. Sign in with a Supabase Auth account. Confirm that authentication and dashboard data load.
5. Test an authenticated chart analysis only after sign-in and confirm the Edge Function responds.

A successful static build and deployment confirms hosting, not that Supabase authentication or live AI inference has been fully tested.

## 5. How updates deploy

Workers Builds watches the configured Git branch and deploys when a commit affecting the watched project is pushed. The landing Worker is rooted at `worker/`; the dashboard Worker is rooted at the repository root and builds the `@trading-assistant/dashboard` workspace. If a build does not run after a commit, check the Worker’s **Settings → Build** branch and build-watch paths, then retry the latest build.

## 6. Troubleshooting

- **Dashboard says “Connect your Supabase project”:** Check the two exact `VITE_*` names under the dashboard Worker's **Settings → Build → Build variables and secrets**, then redeploy. Runtime variables under **Settings → Variables and Secrets** do not substitute for Vite build-time variables.
- **Bun says script not found:** Use exactly `bun run --filter @trading-assistant/dashboard build`.
- **npm reports `Unsupported URL Type "workspace:*"`:** Do not add `npm install` to the Cloudflare build command. Workers Builds already installs this repository with Bun.
- **Dashboard loads but sign-in fails:** Verify the Supabase URL and publishable key, Auth provider settings, and allowed redirect URLs in Supabase.
- **Analysis fails after sign-in:** Check the Supabase `analyze-chart` Edge Function logs and its Cloudflare account/token secrets. Do not expose those secrets in browser code.

## 7. Supabase keep-alive schedule

The landing Worker has a Cloudflare Cron Trigger configured for `0 6,19 * * *` UTC. This corresponds to **07:00 and 20:00 Africa/Lagos** (UTC+1). It makes a small, read-only GET request to the Supabase Data API and logs success or failure.

Before the next deployment, configure these **Worker secrets** on the `trading-assistant` Worker under **Settings → Variables and Secrets**:

- `SUPABASE_URL` = `https://ykfkhqgenvymrsyoxxaa.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` = the project's service-role/secret key

Use the secret key only as a Cloudflare Worker secret. Never put it in GitHub source, extension files, dashboard Vite variables, or a browser client.

The scheduled handler reads at most one `analysis_jobs` row and does not modify application data. Check **Workers & Pages → trading-assistant → Settings → Triggers → Cron Triggers** and confirm both UTC schedule entries are present after deployment. Cron execution history is available under the Worker's Trigger Events / Cron Events.

This activity is a best-effort keep-alive, not a Supabase guarantee against inactivity pausing. If the project is on a plan that pauses after inactivity, verify its current plan and pause policy separately.
