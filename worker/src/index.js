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
  }
};
