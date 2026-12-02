const DOWNLOAD_URL = "https://github.com/big-rumz/trading-assistant/archive/refs/heads/foundation/phase-1-2.zip";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "Trading Assistant landing site",
        runtime: "Cloudflare Workers"
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    if (url.pathname === "/download" || url.pathname === "/download/") {
      return Response.redirect(DOWNLOAD_URL, 302);
    }

    return env.ASSETS.fetch(request);
  },

  // Lightweight, read-only Supabase Data API request to keep the project active.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
        console.error("Supabase keep-alive skipped: required Worker secrets are missing.");
        return;
      }

      const endpoint = new URL("/rest/v1/analysis_jobs?select=id&limit=1", env.SUPABASE_URL);
      const response = await fetch(endpoint, {
        method: "GET",
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new Error("Supabase keep-alive failed (" + response.status + "): " + detail);
      }

      console.log("Supabase keep-alive succeeded", {
        cron: controller.cron,
        scheduledTime: new Date(controller.scheduledTime).toISOString()
      });
    })());
  }
};
