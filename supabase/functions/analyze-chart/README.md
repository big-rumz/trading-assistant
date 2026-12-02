## analyze-chart

Authenticated Supabase Edge Function for chart screenshot analysis with Cloudflare Workers AI.

- Provider: Cloudflare Workers AI
- Model: `@cf/qwen/qwen3.8-27b`
- Required server secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`
- JWT verification enabled
- JPEG, PNG and WebP images up to 8 MiB
- Poor/ambiguous screenshots are forced to WAIT
- Confidence is setup-interpretation confidence, not win probability

Cloudflare credentials must only be stored as Supabase Edge Function secrets, never in browser or extension code.
