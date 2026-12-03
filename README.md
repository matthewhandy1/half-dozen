<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Half Dozen

Pokémon team builder (React + Vite front end, Express API in `api/index.ts`, Vercel Postgres).

## Run locally

1. `npm install`
2. Put `POSTGRES_URL`, `RESEND_API_KEY` and `SESSION_SECRET` in `.env.local`
3. `npx tsx --env-file=.env.local api/index.ts`, then open http://localhost:3000

Note: `POSTGRES_URL` from Vercel is the live database.

After changing tables, run `npx tsx --env-file=.env.local scripts/db-setup.ts` once. The app doesn't set up tables on start, so Neon can sleep.
