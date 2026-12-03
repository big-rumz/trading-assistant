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

The AI provider credentials used by that Edge Function belong in **Supabase Edge Function Secrets**, not in the dashboard's Vite variables:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `GROQ_API_KEY` (required only when selecting Groq)
- `GEMINI_API_KEY` (required only when selecting Google Gemini)

The extension sends only a fixed model-selection ID. Provider API keys remain server-side and are never shipped to the browser. Do not commit backend secrets to GitHub.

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

## 8. Durable chart-analysis jobs

The extension now sends screenshot jobs to the landing Worker API. The Worker uploads each screenshot to the private `chart-screenshots` bucket, creates an `analysis_jobs` row, and starts the `trading-assistant-analysis` Cloudflare Workflow. The Workflow calls the multi-provider `analyze-chart` function using the selected vision model and atomically saves the analysis session and signal. The popup polls job status and reconnects using the saved job ID when reopened. Closing the popup does not cancel the job; use **Cancel analysis job** to request cancellation.

### Required shared secret

The analysis function is configured for server-to-server authentication. Create a long random secret (at least 32 random bytes) using a password manager or secure secret generator. Configure the exact same value in both places:

1. **Cloudflare → Workers & Pages → trading-assistant → Settings → Variables and Secrets**: add `ANALYSIS_WORKER_SECRET` as a **Secret**.
2. **Supabase → Project Settings → Edge Functions → Secrets**: add `ANALYSIS_WORKER_SECRET` with the same value.

Do not put this value in GitHub, extension/config.js, dashboard build variables, or this document. Do not send it in chat. The existing `SUPABASE_SERVICE_ROLE_KEY` must also remain a Cloudflare Worker secret. `SUPABASE_URL` may remain a regular Worker variable. The Worker sends the Supabase key in the `apikey` header; it does not treat a new `sb_secret_` key as a JWT bearer token.

### Deploy the Supabase function

The function now checks `x-analysis-worker-secret` itself. Its Supabase gateway JWT verification is disabled in `supabase/config.toml` so that the trusted Workflow can call it without carrying an expiring user JWT. The function rejects requests without the shared secret. After configuring the Supabase secret, deploy the function from the repository root:

```bash
supabase functions deploy analyze-chart --no-verify-jwt
```

Do not remove the secret check in `supabase/functions/analyze-chart/index.ts`. Do not expose the shared secret to the extension.

### Deploy the Worker and Workflow

The `worker/wrangler.toml` file declares the `ANALYSIS_WORKFLOW` binding and `AnalysisWorkflow` class. Deploy the landing Worker from the existing Workers Build configured with root directory `worker` and deploy command `npx wrangler deploy`. Confirm the deployment log reports a successful Workflow binding/class deployment. Keep these Worker values configured:

- `SUPABASE_URL` (regular variable)
- `SUPABASE_SERVICE_ROLE_KEY` (Secret)
- `ANALYSIS_WORKER_SECRET` (Secret)

The existing cron schedule remains 07:00 and 20:00 Lagos time. The extension's `WORKER_API_URL` points to the landing Worker URL; do not change it unless the Worker hostname changes.

### Selectable vision models

The extension popup offers these server-validated choices:
- Cloudflare Workers AI: Qwen 3.8 27B (default) and Gemma 4 26B.
- Groq: Qwen 3.8 27B.
- Google Gemini: Gemini 3.5 Flash-Lite and Gemini 3.1 Flash-Lite.

To enable the additional providers, open **Supabase → Project Settings → Edge Functions → Secrets** and add `GROQ_API_KEY` and/or `GEMINI_API_KEY`. Use the API keys from the respective provider consoles. Cloudflare model choices continue to use the existing `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` secrets. Secrets take effect without another Edge Function deployment.

The Gemini Flash-Lite models support image input and have free-tier access, subject to Google's current model eligibility and quota limits. Groq Qwen supports image input and JSON mode; Groq free-plan rate limits are account-specific and may change. Cloudflare's daily Workers AI Neuron allowance is shared across its models, so switching from Qwen to Gemma does not reset or bypass that allowance.

### Database migration

The migration `supabase/migrations/20261202210000_durable_analysis_jobs_and_atomic_completion.sql` defines the durable jobs table, Realtime publication, and the atomic `complete_analysis_job` RPC. The table and publication were provisioned in the connected Supabase project, and the atomic RPC was applied there during implementation. When syncing a fresh environment, apply the repository migrations before deploying the Worker. The RPC grants execution only to `service_role`.

### Job API

- `POST /api/jobs`: authenticated screenshot upload and Workflow start.
- `GET /api/jobs/{jobId}`: authenticated status/result retrieval; users can only retrieve their own jobs.
- `POST /api/jobs/{jobId}/cancel`: authenticated cancellation request.

The Workflow event contains only the job ID; the screenshot remains in private Supabase Storage. The Worker does not send the service-role key or shared secret to the browser. Signal persistence is performed by a single database transaction that locks the job row and refuses to save a signal if cancellation was requested first.

