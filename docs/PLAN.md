# Team plan: Austin business site recommender

This is the working agreement for three people building in this repo at the same time. It covers:

- **What we build**
- **The data model:** [`shared/types.d.ts`](../shared/types.d.ts)
- **The API contract**
- **Interface requirements**
- **Who owns which files**

If this document and the code disagree, `shared/types.d.ts` wins for data shapes and this document wins for everything else.

Related reading: [`VARIABLES.md`](VARIABLES.md) lists every data source, along with what works and what doesn't.

---

## 1. Product in one paragraph

Someone describes the business they want to open in one sentence. The app then does three things:

- **Recommends areas:** shows the best Austin areas for that business, on a map.
- **Reports on an address:** explains how a specific address fits. That covers who was there before, why they closed, the competition, safety, parking and rent.
- **Plans the opening:** lays out the permits, costs and timeline, and how to stand out.

**Ground rule: code calculates, Claude explains.** Scores, counts and costs come from data and math. Claude reads the user's sentence, reads articles to find closure reasons, and writes explanations. Every fact in the UI links to its source.

## 2. The flow

```
 ┌─────────────┐    ┌─────────────┐    ┌──────────────┐    ┌─────────────┐
 │ 1. Describe │ ─► │ 2. Where?   │ ─► │ 3. Site      │ ─► │ 4. Plan     │
 │ one sentence│    │ map + top 5 │    │ report       │    │ permits,    │
 │ → profile   │    │ areas       │    │ one address  │    │ costs, tips │
 └─────────────┘    └─────────────┘    └──────────────┘    └─────────────┘
        │                                    ▲
        └──── "I already have an address" ───┘
```

| Screen | Route | Calls |
|---|---|---|
| 1. Describe | `/` | `POST /api/profile` |
| 2. Where? | `/areas?p=` | `POST /api/areas` |
| 3. Site report | `/site?address=&p=` | All in parallel: `GET /api/site`, `/api/site/history`, `/api/site/area`, `/api/site/competition`, `/api/site/closures`, `POST /api/site/fit` |
| 4. Plan | `/plan?address=&p=` | `POST /api/plan` |

**State lives in the URL.** `p` is the `BusinessProfile` as base64url-encoded JSON. Every page is shareable and the backend stays stateless. Helpers go in `frontend/lib/profile-url.ts`, owned by C.

## 3. Team roles and file ownership

**Only edit files you own.** If you need a change in someone else's file, ask them.

| | **A: Data** | **B: Intelligence** | **C: Interface** |
|---|---|---|---|
| Builds | Open data and Places lookups, the area data prep script | Claude + Tavily features, scoring, permits, plan | Every screen and component |
| Endpoints | `GET /api/site`, `/api/site/history`, `/api/site/area`, `/api/site/competition` | `POST /api/profile`, `/api/areas`, `/api/site/fit`, `/api/plan`, `GET /api/site/closures` | — |
| Owns | `backend/src/sources/**`<br>`backend/src/routes/site.ts`<br>`scripts/build-areas.ts`<br>`data/areas.json`<br>`frontend/public/austin-tracts.geojson` | `backend/src/ai/**`<br>`backend/src/scoring/**`<br>`backend/src/routes/profile.ts`<br>`backend/src/routes/areas.ts` (also `/api/site/fit`)<br>`backend/src/routes/fit.ts`<br>`backend/src/routes/closures.ts`<br>`backend/src/routes/plan.ts`<br>`data/permits/*.json`<br>`data/rent.json` | `frontend/**`, except the GeoJSON file A owns |
| Mocks | `shared/mocks/site*.json`, except closures and fit | `shared/mocks/{profile,areas,site-closures,site-fit,plan}.json` | — |

**Shared files.** Change these only by following §8:

- `shared/types.d.ts`
- `backend/src/server.ts`, `backend/src/mock.ts` and `backend/src/lib/**` (env, cache, HTTP helpers)
- `scripts/check-mocks.mjs`
- `package.json` files and `package-lock.json`
- `.env.example`
- `docs/**`

**Scoring note:** B owns the scoring code. It reads A's `data/areas.json` and the `/api/site/*` results. If B needs a field that doesn't exist yet, A adds it (see §8).

## 4. Data model

The full model with comments lives in [`shared/types.d.ts`](../shared/types.d.ts). Import it with type-only imports:

```ts
// backend
import type { SiteHistory } from "../../shared/types.js";
// frontend
import type { SiteHistory } from "../../shared/types";
```

It's a `.d.ts` file on purpose. It holds types only and no runtime code, so it works with the backend's `rootDir` and with Next.js without build changes. Both `npm run typecheck` and the backend build pass with it.

### 4.1 How the main types fit together

```
BusinessProfile ──► AreasResponse ──► AreaRecommendation { area: AreaFeatures, fit: FitScore, candidateSites }
       │
       ├──► Site            (address, location, census tract, zoning)
       ├──► SiteHistory     (tenancies[], useChanges[], inspections[], owner)
       ├──► SiteClosures    (reasons per business name, pattern across the area)
       ├──► SiteCompetition (competitors[], counts, gaps[])
       ├──► AreaContext     (demographics, crime, 311, parking, road work, foot traffic, rent)
       ├──► FitScore        (total, factors[], redFlags[], summary)
       └──► Plan            (permits[], costs, timeline, tips[])
```

### 4.2 Conventions every endpoint follows

- **`Sourced<T>`** wraps any fact that might be missing or partial. Its `status` is `ok`, `partial` or `unavailable`, and `note` explains the gap. The UI never shows a bare `null`; it shows the note, e.g. *"Not public in Texas"*.
- **`Source`** is required on every fact. No source, no display.
- **Dates** are `"YYYY-MM-DD"` strings. Months are `"YYYY-MM"`.
- **Money** is whole US dollars. Rent per sq ft is the annual figure, as brokers quote it.
- **Distances** are meters in the API. The UI converts to miles.
- **Errors:** a non-2xx status with an `ApiError` body (`{ "error": "..." }`). Each site report section fails on its own; one failure never breaks the page.
- **Scores** run 0–100, higher is better *for this business*. Factor weights sum to 1.

## 5. API contract

The base URL is `/api`. The frontend calls Next, which forwards requests to Express on port 8001.

| Method & path | Request | Response | Owner | Target time | Notes |
|---|---|---|---|---|---|
| `POST /api/profile` | `ProfileRequest` | `ProfileResponse` | B | < 4s | Claude call with structured output |
| `POST /api/areas` | `AreasRequest` | `AreasResponse` | B | < 3s | Scores the prepared `data/areas.json`; Claude writes `summary` for the top 5 only |
| `GET /api/site?address=&type=` | query | `Site` | A | < 2s | Geocode + zoning. `type` is optional (`BusinessType`); without it `allowsUse` is `"unknown"` |
| `GET /api/site/history?address=` | query | `SiteHistory` | A | < 3s | Sales tax, TABC, inspections, sign and building permits |
| `GET /api/site/area?address=` | query | `AreaContext` | A | < 3s | Census, crime (block group), 311, code, parking, road work |
| `GET /api/site/competition?address=&type=` | query | `SiteCompetition` | A | < 3s | Google Places + alcohol revenue |
| `GET /api/site/closures?address=` | query | `SiteClosures` | B | < 25s | Tavily + Claude. **Cache it**; the UI shows a loading state |
| `POST /api/site/fit` | `SiteFitRequest` | `SiteFitResponse` | B | < 5s | Uses the same weights as `/api/areas` |
| `POST /api/plan` | `PlanRequest` | `Plan` | B | < 6s | Permit steps come from the prepared `data/permits/<type>.json`, plus checks for the specific address |

**Caching:** every slow endpoint caches by its inputs in `backend/.cache/` (gitignored). Repeat calls are instant and free.

**Mock mode:** with `MOCK=1` in `.env`, every endpoint returns `shared/mocks/<name>.json` instead of calling real services. Mock names match the path: `profile`, `areas`, `site`, `site-history`, `site-area`, `site-competition`, `site-closures`, `site-fit`, `plan`. C builds against mocks from hour 1, and the mocks must match the types: run `npm run check:mocks`. `MOCK` also takes a list of names (e.g. `MOCK=site,site-history,site-area,site-competition`) to mock only some endpoints, and `AI_OFFLINE=1` stops all Claude and Tavily calls so you can test without spending credits.

**Optional data files** the intelligence layer reads if present: `data/areas.json` (falls back to the sample `shared/mocks/area-features.json`), `data/candidate-sites.json` (`{ [areaId]: CandidateSite[] }`), `data/rent.json`, and `data/permits/<type>.json` (built automatically from official sites the first time a plan is requested for that type; review it and set `"reviewed": true`).

## 6. Interface requirements (owner: C)

### 6.1 Global
- A **stepper** at the top: `1 Describe › 2 Where › 3 Site › 4 Plan`, with the current step highlighted. Later steps are clickable once their inputs exist.
- A **profile bar** under the stepper on screens 2–4. It shows the profile as chips, e.g. `Taco spot · $ · 1,200 sq ft · ≤ $8k/mo · Beer · Late night`. Clicking a chip edits it and reruns the current screen.
- Every section uses one **`<Section>` wrapper** with four states: loading (skeleton), loaded, partial (shows the `note`) and error (message + Retry).
- **`<SourceBadge>`** goes next to every fact: a small "Source" link that opens the URL, with the label on hover or focus.
- The existing `/search` page stays as it is. Removing it is C's call.

### 6.2 Screen 1: Describe (`/`)
```
┌──────────────────────────────────────────────────────────────┐
│  What business do you want to open in Austin?                │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Late-night taco spot with beer, ~1,200 sq ft, under    │  │
│  │ $8k/month rent, mostly students                        │  │
│  └────────────────────────────────────────────────────────┘  │
│  [ Find the best areas ]      or   [ I have an address ▸ ]   │
│                                                              │
│  We understood:  Taco spot ✎  $ ✎  1,200 sq ft ✎  Beer ✎ …   │
│  We assumed: "No parking requirement mentioned" ✎            │
└──────────────────────────────────────────────────────────────┘
```
- One large text box with 3 example prompts the user can click to fill it.
- After `/api/profile` returns, show editable chips for every profile field and list the `assumptions`.
- **"I have an address"** opens an address field that goes straight to `/site`.

### 6.3 Screen 2: Where? (`/areas`)
```
┌───────────────────────────────────┬──────────────────────────┐
│                                   │ 1  Bouldin / S Lamar  86 │
│        MAP (Leaflet + OSM)        │    4,200 daytime workers │
│   tracts shaded by fit score      │    No late-night tacos   │
│   top 5 numbered                  │    [View sites ▸]        │
│                                   │ 2  East Cesar Chavez  81 │
│   Legend: fit  low ▢▢▢▢▢ high     │ …                        │
└───────────────────────────────────┴──────────────────────────┘
```
- Shade the map by `scores` with a single-hue sequential scale (light to dark), plus a legend.
- The top 5 have numbered markers that match the list.
- Each area card shows the total score, the top 3 factors and the `summary`. **View sites** expands `candidateSites`, and clicking one opens `/site`.
- **List alternative:** the ranked list carries all the information on its own, so the map is optional for keyboard and screen reader users.

### 6.4 Screen 3: Site report (`/site`)
```
┌──────────────────────────────────────────────────────────────┐
│ 1500 S LAMAR BLVD · Zoning CS (allowed ✓)       Fit 78/100   │
│ "Strong evening demand; 3 tenants in 10 years; rent cited"   │
├───────────────────────────── Fit breakdown ──────────────────┤
│ Daytime workers  ████████░░ 82 ▲   Safety     ██████░░░░ 61 ● │
│ Competition gap  █████████░ 90 ▲   Parking    ███░░░░░░░ 34 ▼ │
├───────────────────────────── History ────────────────────────┤
│ 2013 ───────── Barlata ───────── 2023 ✕ [rent 💬]            │
│                                  2023 ── El Raval ── now     │
│ Why places close within ½ mile:  rent ███ 3  parking ██ 2 …  │
├──────────────────────── Competition ─────────┬── Area ───────┤
│ mini map + table: name, distance, ★, $,      │ Crime vs city │
│ open late?, alcohol revenue                  │ 311 top types │
│ Gaps: "No taco spot open after 10pm"         │ Parking, road │
│                                              │ work, foot    │
│                                              │ traffic (est.)│
└──────────────────────────────────────────────┴───────────────┘
                                 [ Build my plan ▸ ]
```
- Fire all six calls in parallel when the page loads, and render each section as soon as its response arrives.
- **Fit breakdown:** one horizontal bar per factor, with `rawValue` as the text and a ▲ ● ▼ icon for `direction`, so it never relies on color alone. `redFlags` go in a warning box.
- **History timeline:** one bar per `Tenancy` from `start` to `end`.
  - Closure reasons from `/api/site/closures` show as icon chips on the bar's end. Join them on the uppercased name.
  - Hovering or focusing a chip shows the `evidence` quote, who said it, the confidence and the source.
  - Below the timeline, the "Why places close here" bar chart uses `areaPattern`.
- **Competition:** a small map with the site and competitors, plus a table sortable by distance and rating. `gaps` appear as callouts.
- **Area panel:**
  - Crime as counts per 1,000 people by category, compared with the city average, plus a 12-month sparkline. **No single "safety score" anywhere.**
  - Top 311 complaint types, parking zones and road work.
  - Foot traffic always labeled **"Estimate"**, with its `basis`.
- `Sourced` fields with `unavailable` status show their `note`. Never show a blank or a 0 in place of a missing value.

### 6.5 Screen 4: Plan (`/plan`)
```
┌───────────── Permit roadmap ─────────────────────────────────┐
│ Phase 1          Phase 2           Phase 3         Phase 4   │
│ [State] Sales    [City] Building   [City] Health   [City]    │
│  tax permit  ──► permit / CO   ──► permit      ──► Final     │
│ [County] DBA     [State] TABC                      inspection│
├──── Costs ───────────────────────┬──── Timeline ─────────────┤
│ Startup   $85k – $140k           │ ▓▓▓▓▓▓▓▓▓▓▓▓░░  14–22 wks │
│ Monthly   $14k – $19k            │ critical path highlighted │
│ (table: line · range · basis)    │                           │
├──── How to win ──────────────────┴───────────────────────────┤
│ ★ Stay open late: all 6 taco spots within ½ mi close by 10pm │
└──────────────────────────────────────────────────────────────┘
  Disclaimer: verify fees and requirements with the city before applying.
```
- **Permit roadmap:**
  - Columns by `phase`. Each card shows the title, an agency badge, the fee range and weeks.
  - Agency badges pair a color with an icon/text label: City, County, State, Federal.
  - `appliesBecause` shows as a tag, e.g. "Because: alcohol sales".
  - Clicking a card expands `plainLanguage`, `documents` and the source.
  - A **"Checklist view"** toggle shows the same steps as a printable list.
- **Costs:** a table with columns line, range, basis, and a "data" or "estimate" tag.
- **Timeline:** a simple bar using `totalWeeks`, with `criticalPath` steps highlighted.
- **How to win:** `tips` with their evidence.
- **Disclaimer:** always visible.

### 6.6 Accessibility and "works for everyone" (acceptance criteria)
- [ ] Text contrast meets WCAG AA. The base font is ≥ 16px.
- [ ] Color is never the only signal: every color is paired with an icon, pattern or text.
- [ ] Everything is reachable and usable by keyboard, with visible focus.
- [ ] Every map and chart has a text or table equivalent on the same page.
- [ ] Plain language: no jargon without a one-line explanation (e.g. "Certificate of Occupancy: the city's OK to use the space for your business").
- [ ] Usable at a 360px-wide phone screen.
- [ ] Honors `prefers-reduced-motion`.
- [ ] Missing data says why, using `Sourced.note`.

### 6.7 Libraries (agreed, to avoid duplicates)
- **Maps:** `leaflet` + `react-leaflet` with OpenStreetMap tiles. Free, no key.
- **Charts:** plain SVG/CSS bars. Add a chart library only if C decides it's needed.
- **Claude:** `@anthropic-ai/sdk` with model `claude-opus-5-5` (B adds it to `backend`).
- **Tavily:** `@tavily/core`, already installed.
- **Google Places:** plain `fetch` to the Places API (New) (A).

## 7. Getting started

**Step 0** ✅ done: route files, mock mode (`backend/src/mock.ts`), `.gitignore`, `.env.example`. The original checklist, for reference:
1. Create empty route files `backend/src/routes/{site,profile,areas,closures,plan}.ts`, each exporting an Express `Router`.
2. Mount them in `backend/src/server.ts` and add `MOCK=1` support that serves `shared/mocks/<name>.json`.
3. Add `backend/.cache/` to `.gitignore`, and `MOCK=1`, `ANTHROPIC_API_KEY` and `GOOGLE_PLACES_API_KEY` to `.env.example`.
4. Push to `main` and tell the team. After this, nobody else edits `server.ts`.

**Milestones:**

| When | A | B | C |
|---|---|---|---|
| Hour 1 | Mocks for `site`, `site-history`, `site-area`, `site-competition` | Mocks for `profile`, `areas`, `site-closures`, `site-fit`, `plan` | Layout, stepper, `<Section>`, `<SourceBadge>`, screen 1 against mocks |
| Hours 2–4 | Real endpoints; `build-areas.ts` → `data/areas.json` | Profile parsing, scoring, closures, permit roadmaps for café, bar, food truck | Screens 2–4 against mocks |
| Hour 5 | Integration: set `MOCK=0`, fix mismatches together | | |
| Hour 6 | Preload the cache for the demo addresses, freeze features, rehearse | | |

**Demo addresses:** use these in mocks and the demo.

- `1500 S Lamar Blvd`: Barlata, open 2013–2023 with $5.98M in alcohol sales, then El Raval.
- `1722 S Congress Ave`

**An endpoint is done when:**

- [ ] The response matches its type exactly and `npm run typecheck` passes.
- [ ] Its mock file exists and matches the type.
- [ ] Every fact has a `Source`, and missing data uses `Sourced` with a `note`.
- [ ] `curl` against the running app works, and the response time is within the target in §5.

## 8. Avoiding conflicts

- **Branches:** `a/<topic>`, `b/<topic>`, `c/<topic>`. Keep them small and merge to `main` at least every couple of hours. Run `git pull --rebase origin main` before you push.
- **Changing the shared types:**
  - **Add only:** new optional fields or new types. Never rename or remove a field without agreeing in the team chat.
  - Change `shared/types.d.ts` in its own small commit, update the affected mock in the same commit, and post in the team chat.
  - Whoever needs the field asks the endpoint's owner, who adds it.
- **Dependencies:** install with `npm install <pkg> -w backend` or `-w frontend`. If `package-lock.json` conflicts, take `main`'s version and run `npm install` again. Don't merge the lockfile by hand.
- **Secrets:** keys go only in `.env`, which is gitignored. Never commit a key; add only placeholders to `.env.example`.
- **Before every push:** run `npm run typecheck`. At milestones, also run `npm run build`.
