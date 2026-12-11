# Tavily Search

A Google-style search page that gets its results from [Tavily](https://tavily.com).

```
frontend/   Next.js (App Router, TypeScript) on http://localhost:8000
backend/    Express + TypeScript API on http://localhost:8001, calls Tavily
```

The browser only talks to Next. Next forwards `/api/*` to the backend (see `frontend/next.config.ts`),
so the Tavily key stays on the server.

## Setup

```bash
npm install                 # installs both workspaces
cp .env.example .env        # then add TAVILY_API_KEY
npm run dev                 # runs backend + frontend together via concurrently
```

Open http://localhost:8000.

## Scripts (from the repo root)

| Command | What it does |
|---|---|
| `npm run dev` | Backend (`tsx watch`) and frontend (`next dev`) together |
| `npm run build` | Compiles the backend and builds the frontend |
| `npm start` | Runs the production builds together |
| `npm run typecheck` | `tsc --noEmit` in both workspaces |

## API

`GET /api/search?q=<query>[&topic=news]` returns
`{ query, answer?, results: [{ title, url, content, score, publishedDate? }], responseTime }`.

## Config

- `TAVILY_API_KEY` (required): read from `.env` at the repo root (or `backend/.env`).
- `BACKEND_PORT` (default `8001`): backend port.
- `BACKEND_URL` (default `http://localhost:8001`): where Next proxies `/api/*`. For `npm start`, set it
  when you run `npm run build`; the value is baked in at build time.

The previous Python/Claude agent starter is in `legacy-python/`.
