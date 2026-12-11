# Tavily Search: project rules

Hackathon project: speed matters. These rules override the global verifier rule
in `~/.claude/CLAUDE.md` for this repo only.

## Stack

- `frontend/`: Next.js (App Router, TypeScript) on port 8000. `/api/*` is proxied to the backend.
- `backend/`: Express + TypeScript on port 8001. It is the only place that calls Tavily.
- `npm run dev` at the root runs both via concurrently.

## Verification (hackathon mode)

**Every change: quick self-checks, no verifier.**
- Run `npm run typecheck` from the root.
- If the change touches behaviour, smoke-test the running app: curl the endpoint
  (for example `curl "localhost:8000/api/search?q=test"`) or load the page.
- Say which checks ran. Mark anything not checked as **unverified**.

**Verifier only at milestones**, and only in the background (never block on it):
- before a demo or submission;
- when the user asks for it;
- after a risky change: auth, secrets/env handling, or data that gets persisted.

Run `npm run build` at milestones too, not on every change.
