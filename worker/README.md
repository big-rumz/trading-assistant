# Trading Assistant landing site (Cloudflare Workers)

This folder contains the public landing page and its Cloudflare Worker entry point. It uses Workers Static Assets, not Cloudflare Pages.

## Deploy

From this folder, with Node.js installed:

```bash
npx wrangler login
npx wrangler deploy
```

The first deployment may prompt you to create/authorize the Worker. Cloudflare will provide a `workers.dev` URL if the account has a workers.dev subdomain enabled.

## Routes

- `/` — landing page and Quetta setup guide.
- `/download` — redirects to the ZIP archive for the configured GitHub branch.
- `/health` — simple Worker health response.

## Before public release

1. Verify the extension on the target Quetta version and Pocket Option chart host.
2. Publish the extension through the Chrome Web Store (or another Quetta-supported official listing) before presenting a direct store-install button.
3. Update the download route to a versioned, reviewed extension package/release asset when one is available.
4. Set a custom domain only after DNS and Worker routing are configured in the Cloudflare account.

The current download is a repository source archive, not a signed CRX or store listing. Quetta's documented installation flow uses the Chrome Web Store or Quetta's extension menu. Do not describe this ZIP as a one-tap Quetta installer.
