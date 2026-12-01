# PTT Trader — Backend (`backend/`)

Standalone backend API server, Supabase PostgreSQL migrations, RLS policies, and repository layer ready for independent deployment (Supabase + Render / Railway / Fly.io / Node server).

## Folder Structure

- `backend/package.json` — Standalone backend package & scripts (`npm start`, `npm run dev`).
- `backend/server.mjs` — Node.js HTTP REST API server backed by Supabase Auth & PostgreSQL (`/health`, `/api/auth/*`, `/api/profile`, `/api/accounts`, `/api/trades`, `/api/transactions`).
- `backend/.env.example` — Backend environment variables (`PORT`, `FRONTEND_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`).
- `backend/supabase/migrations/` — PostgreSQL DDL, indexes, onboarding triggers, storage bucket, and Row Level Security (RLS) policies:
  - `001_initial_schema.sql`
  - `002_storage_bucket.sql`
- `backend/repositories/` & `backend/seed/` — Repository interfaces, Supabase/IndexedDB adapters, and seed helpers.

## Deployment

1. Run `backend/supabase/migrations/001_initial_schema.sql` and `002_storage_bucket.sql` in your Supabase project.
2. Deploy `backend/` with Root Directory = `backend`, Start Command = `npm start`.
3. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `FRONTEND_ORIGIN` (your deployed `frontend/` URL) in your backend host environment variables.
