# DONE: Austin business site recommender

DRAFT, not yet agreed by the team. Taken from `docs/PLAN.md`.

The project is done when every statement below passes. Each one says how to check it.
Demo addresses: **1500 S Lamar Blvd** and **1722 S Congress Ave**.
Demo sentence: *"Late-night taco spot with beer, ~1,200 sq ft, under $8k/month rent, mostly students."*

## D1. Describe (screen 1)
- **D1.1** The demo sentence returns a profile in **under 4 seconds**, with all 8 user inputs filled in
  or listed as assumptions. *Check: curl `POST /api/profile` and time it.*
- **D1.2** Every profile field shows as an editable chip. *Check: load `/`.*

## D2. Where? (screen 2)
- **D2.1** `POST /api/areas` returns **exactly 5** ranked areas in **under 3 seconds**. Each has a
  score from 0 to 100 and a written summary. *Check: curl and time it.*
- **D2.2** The map shows the 5 areas as numbered markers that match the list. The list works
  without the map. *Check: load `/areas`.*

## D3. Site report (screen 3), both demo addresses
- **D3.1** These 4 endpoints each answer in **under 3 seconds**: site (under 2s), history, area,
  competition. *Check: curl each and time it.*
- **D3.2** Fit score answers in **under 5 seconds**. Its factor weights add up to 1.
- **D3.3** Closures answers in **under 25 seconds** the first time and **under 1 second** when it's
  cached.
- **D3.4** For 1500 S Lamar Blvd, the history shows **Barlata (2013–2023)** and then **El Raval**.
- **D3.5** If one section fails, the other 5 still load. *Check: stop one endpoint and load `/site`.*

## D4. Plan (screen 4)
- **D4.1** `POST /api/plan` answers in **under 6 seconds** for **3 business types**: café, bar,
  food truck.
- **D4.2** The plan shows permits by phase, a cost range, a timeline in weeks, and the disclaimer.

## D5. Trust: applies to every screen
- **D5.1** **0 facts without a source link.** *Check: spot-check 10 facts across the 4 screens.*
- **D5.2** **0 blanks or 0s standing in for missing data.** Each gap shows a reason.
- **D5.3** Foot traffic is always labeled "Estimate". There is no single "safety score" anywhere.

## D6. Works for everyone
- **D6.1** Text contrast meets WCAG AA (4.5:1). The base font is at least 16px.
- **D6.2** All 4 screens can be used by keyboard alone, with focus visible.
- **D6.3** All 4 screens work at **360px** wide (phone size).
- **D6.4** Every map and chart has a text or table version on the same page.

## D7. Ready to demo
- **D7.1** `npm run typecheck` and `npm run build` both finish with **0 errors**.
- **D7.2** The full flow (describe, areas, site, plan) for both demo addresses runs end to end in
  **under 60 seconds** with a warm cache.
- **D7.3** No API key appears anywhere in git. *Check: search the git history for key patterns.*
