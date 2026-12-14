# Land Registry (agrlandarch)

Agricultural land registry: branches, parcels (with splits via parent/root), owners,
transactions (sale, inheritance, split...), the parties to each transaction, and contracts.

## Stack
- **Database & auth:** Supabase (project `land-registry`)
- **Server:** Node.js + Express (`server/`)
- **Client:** `client/` (not started yet)

## Setup
1. `cd server && npm install`
2. Copy `server/.env.example` to `server/.env` and fill in the keys from the Supabase dashboard
   (Project Settings → API). Never commit `.env`.
3. The database schema is in `supabase/migrations/`.
