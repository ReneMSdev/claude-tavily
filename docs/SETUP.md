# Setup: keys, data sources, and who needs what

There are two roles:

- **Interface:** owns everything in `frontend/`. Called "C" in [`PLAN.md`](PLAN.md).
- **Backend:** owns everything in `backend/`, `scripts/` and `data/`. Called "A + B" in `PLAN.md`.

See [`VARIABLES.md`](VARIABLES.md) for what each data source can and can't tell us.

## Quick answer

| Key | Interface | Backend | Cost | Get it at |
|---|---|---|---|---|
| `TAVILY_API_KEY` | ❌ not needed | ✅ required | Free: 1,000 credits/mo, plus the event code | app.tavily.com |
| `ANTHROPIC_API_KEY` (or `ant auth login`) | ❌ | ✅ required | Event credits ($100) | console.anthropic.com |
| `GOOGLE_PLACES_API_KEY` | ❌ | ✅ required | Free monthly caps, but a **billing card is needed** | console.cloud.google.com |
| `SOCRATA_APP_TOKEN` | ❌ | Optional | Free | data.austintexas.gov → sign in → Developer settings |
| `CENSUS_API_KEY` | ❌ | Optional | Free | api.census.gov/data/key_signup.html |

**The interface person needs no keys.** They run the app with `MOCK=1`, which serves sample data from `shared/mocks/`.

---

## Interface: what you need

### Setup
```bash
git clone https://github.com/ReneMSdev/claude-tavily && cd claude-tavily
npm install
cp .env.example .env          # leave MOCK=1, no keys needed
npm install leaflet react-leaflet -w frontend
npm install -D @types/leaflet -w frontend
npm run dev                   # http://localhost:8000
```

### What you use
| Thing | Where | Key? | Notes |
|---|---|---|---|
| The backend API | `fetch("/api/...")` | No | Next forwards `/api/*` to Express. Never call outside services from the browser |
| Data types | `import type { … } from "../../shared/types"` | No | The contract; see `PLAN.md` §4 |
| Sample data | `shared/mocks/*.json` | No | What the API returns while `MOCK=1` |
| Map tiles | OpenStreetMap: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | No | You **must** show the "© OpenStreetMap contributors" attribution. Fine at demo volume |
| Census tract shapes | `frontend/public/austin-tracts.geojson` | No | Made once from Census TIGER/Line files (see Backend → one-time data prep). Join on `GEOID` = `areaId` |

### Rules
- **No keys in the frontend, ever.** Don't create `NEXT_PUBLIC_*` variables for keys, because anything with that prefix ships to every visitor's browser.
- Build every screen against the mocks first. When the backend person says an endpoint is live, set `MOCK=0`. You'll need a `.env` with real keys from them, shared privately (see "Sharing keys" below).

---

## Backend: what you need

### Setup
```bash
npm install
cp .env.example .env
npm install @anthropic-ai/sdk -w backend
# then fill in the keys below
```

All keys go in the **`.env` file at the repo root**. It's gitignored, and `backend/src/server.ts` already loads it. Read keys with `process.env.NAME`, and only in `backend/`.

### 1. Tavily: `TAVILY_API_KEY` (required)
- **Get it:** sign up at app.tavily.com, then redeem the event code your host gave you for extra credits.
- **Used for:**
  - why past businesses closed (`/api/site/closures`)
  - building the permit roadmaps (`data/permits/*.json`, one-time)
  - asking-rent snippets
- **How:**
  ```ts
  import { tavily } from "@tavily/core";
  const tv = tavily({ apiKey: process.env.TAVILY_API_KEY! });

  const found = await tv.search("Barlata 1500 S Lamar closed", {
    includeDomains: ["austin.eater.com", "austinchronicle.com", "austin.culturemap.com", "communityimpact.com"],
    maxResults: 8,
  });
  const pages = await tv.extract(found.results.map((r) => r.url));
  // pages.results = succeeded, pages.failedResults = blocked. Always check both.
  ```
- **Costs:**
  - Search: 1 credit (basic) or 2 (advanced).
  - Extract: 1 credit per 5 URLs (basic). Failed URLs are free.
  - **Cache every result** in `backend/.cache/`.
- **Works well with:** Eater Austin, Austin Chronicle, CultureMap and Community Impact. Yelp, Reddit, LoopNet and BizBuySell block direct page reads, so use only the snippets from search results there.

### 2. Claude: `ANTHROPIC_API_KEY` (required)
- **Get it:** claim the event credits first using the link your host shares. Then either:
  - **Easiest on your own laptop:** run `ant auth login` (a browser sign-in to the same Console organization). No key to copy; the SDK picks it up automatically. Leave `ANTHROPIC_API_KEY` empty.
  - **Or:** create a key in console.anthropic.com in that same organization and put it in `.env`. A key is required anywhere other than your laptop, e.g. if you deploy.

  If Claude Code warns that its own `/login` is expiring or has ended, run `/login` before continuing. Otherwise it may switch to the `ant` sign-in without asking and bill this conversation to that Console organization.
- **Used for:** parsing the user's sentence (`/api/profile`), reading articles for closure reasons, writing score summaries and tips, and building the permit roadmaps.
- **How:**
  ```ts
  import Anthropic from "@anthropic-ai/sdk";
  const claude = new Anthropic(); // reads ANTHROPIC_API_KEY or the `ant auth login` profile

  const msg = await claude.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium" },     // use "low" for simple parsing
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",                     // retries on another model if a request is declined
    messages: [{ role: "user", content: "…" }],
  });
  ```
  For JSON that must match our types (profile, closure reasons, permits), use structured outputs: `output_config.format` with a JSON schema.
- **Budget:** about $0.35–0.50 for a fresh site report and close to $0 for a cached one, so $100 covers roughly 200 fresh reports. Preload the cache for the demo addresses.

### 3. Google Places: `GOOGLE_PLACES_API_KEY` (required)
- **Get it:**
  1. In console.cloud.google.com, create a project.
  2. Enable **Places API (New)**.
  3. Add a billing account. A card is required even within the free caps.
  4. Under Credentials, create an API key and **restrict it to Places API (New)**.
- **Used for:** nearby competitors, ratings, review counts, price level, hours ("open late?") and permanently closed places (`/api/site/competition`), plus competitor counts in the area data prep.
- **How:**
  ```ts
  const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY!,
      // Only ask for what you need. The field list decides the price tier.
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.priceLevel,places.businessStatus,places.regularOpeningHours",
    },
    body: JSON.stringify({
      includedTypes: ["restaurant"],
      maxResultCount: 20,
      locationRestriction: { circle: { center: { latitude: 30.2463, longitude: -97.7511 }, radius: 800 } },
    }),
  });
  ```
- **Costs:**
  - Requesting `places.reviews` moves the call to a pricier tier (about 1,000 free calls a month).
  - Fetch reviews only for the top few competitors, and cache everything.

### 4. Public data with no key
Everything below works without a key. Add `SOCRATA_APP_TOKEN` as an `X-App-Token` header on the Socrata portals if you hit rate limits.

| Source | Base URL | Used for | Endpoint |
|---|---|---|---|
| Austin open data (Socrata) | `https://data.austintexas.gov/resource/<id>.json` | Inspections `ecmv-9xxi`, crime `i7fg-wrk5` / `fdj4-gpfu`, building permits `3syk-w9eu`, sign permits `8wgz-z8nv`, zoning `nbzi-qabm`, 311 `xwdj-i9he`, code complaints `6wtj-zbtb`, parking `2342-grqa` / `trnj-jx6x`, road work `qyfh-gwei`, pedestrian counters `4mh3-39w2` / `u4i6-pw3h` | site, history, area |
| Texas open data (Socrata) | `https://data.texas.gov/resource/<id>.json` | Sales tax locations `3kx8-uryv`, TABC licenses `7hf9-qc9f`, alcohol revenue `naix-2893` | history, competition, area prep |
| Census geocoder | `https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress` | Address → coordinates, tract, block group | site |
| Census Reporter | `https://api.censusreporter.org/1.0/data/show/latest` | Income, age, population by tract (no key) | area |
| api.census.gov | `https://api.census.gov/data/2024/acs/acs5` | Same data, official. **Needs `CENSUS_API_KEY`** | area prep (optional) |

Example queries for each source are in `VARIABLES.md` §11.

### 5. One-time data prep: downloads, no keys
These run once (in `scripts/`), and the results are committed to `data/` or `frontend/public/`.

| File | Source | How |
|---|---|---|
| `frontend/public/austin-tracts.geojson` | Census TIGER/Line cartographic boundary tracts for Texas | Download `cb_2024_48_tract_500k`, keep county `453` (Travis), convert to GeoJSON (e.g. with mapshaper), and simplify to under 2 MB |
| `data/areas.json` | All of the above, per tract | `scripts/build-areas.ts` |
| `data/rent.json` | Broker quarterly reports (Matthews, Transwestern, Partners) | Typed in by hand: submarket → $/sq ft, with a source URL |
| `data/permits/<type>.json` | austintexas.gov, Travis County, Texas Comptroller, TABC, via Tavily + Claude | A script per business type; check the output by hand |
| Daytime workers (optional) | Census LEHD LODES (`lehd.ces.census.gov`) | Download the Texas workplace file and sum by tract. Untested |
| Transit stops (optional) | CapMetro GTFS feed | Download the zip and count stops within 400 m. Untested |

Mock mode: `backend/src/server.ts` currently exits if `TAVILY_API_KEY` is missing. As part of step 0 in `PLAN.md`, make it skip that check when `MOCK=1`, so the interface person can run the app without keys.

---

## Sharing keys within the team
- **Each Tavily and Anthropic key only needs to exist once per team.** The backend person creates them and shares them privately (password manager or a direct message). Never post them in a group chat or commit them.
- Never put keys in code, mocks, docs, screenshots or commit messages. If one leaks, revoke it in that service's console and create a new one.
- Before every push, run `git status` and make sure `.env` isn't staged. It's gitignored, but check anyway.
