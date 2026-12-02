# Trading Assistant

A mobile-friendly chart analysis assistant for **REAL** and **OTC** markets.

## Architecture

- **Dashboard:** React + Vite + TypeScript, Tailwind CSS, shadcn/ui conventions, and Lucide icons.
- **Browser extension:** Manifest V3 with a compact Shadow DOM overlay (built in a later phase).
- **Backend:** Supabase Edge Functions.
- **Data:** Supabase PostgreSQL, Auth, and private Storage.
- **Shared contracts:** TypeScript types for market modes, analysis requests, and signals.

REAL and OTC analyses are stored separately and evaluated independently. The product is an analytical aid, not an automated trading system or a guarantee of outcomes.

## Repository status

Phase 1–2 foundation is being established. See the Supabase migration in `supabase/migrations/`.

## Local development

Requirements: Node.js LTS, npm, and Supabase CLI.

1. Install dependencies with `npm install`.
2. Copy `dashboard/.env.example` to `dashboard/.env.local` and set the Supabase project URL and publishable key.
3. Run `npm run dev`.

Never put Supabase secret/service-role keys or AI provider keys in browser or extension code.

## Market modes

- `REAL`: live-market chart analysis, with verified market data where available.
- `OTC`: separate screenshot/chart interpretation and separately tracked outcomes.

A confidence score is not a calibrated win probability until validated against sufficiently large forward-tested samples.
