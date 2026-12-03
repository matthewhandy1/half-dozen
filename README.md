# Half Dozen

Pokémon team builder (React + Vite front end, Express API in `api/index.ts`, Vercel Postgres).

## Run locally

1. `npm install`
2. Put `POSTGRES_URL`, `RESEND_API_KEY` and `SESSION_SECRET` in `.env.local`
3. `npx tsx --env-file=.env.local api/index.ts`, then open http://localhost:3000

Note: `POSTGRES_URL` from Vercel is the live database.

After changing tables, run `npx tsx --env-file=.env.local scripts/db-setup.ts` once. The app doesn't set up tables on start, so Neon can sleep.
