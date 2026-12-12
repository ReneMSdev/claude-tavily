# Business site recommendation engine: variables and data sources

Austin, TX. Researched December 2026.

## How to read this

Each source is marked with one of these statuses:

| Mark | Meaning |
|---|---|
| ✅ | A real request was made and it worked |
| 🔸 | Public, but not tested yet |
| ⚠️ | Partial, or only available through a website |
| ❌ | Not available, or paid only |

## 1. User inputs

| Variable | Why it matters |
|---|---|
| Business type (café, bar, salon, retail, food truck, …) | Selects the weight profile in section 9 |
| Price point ($ / $$ / $$$) | Compared against neighborhood income and competitor prices |
| Space needed (sq ft) | Turns rent per sq ft into a monthly cost |
| Budget: startup cash and maximum monthly rent | Filters out areas the user can't afford |
| Alcohol yes/no | Adds TABC rules and the mixed beverage revenue data |
| Hours (day or night) | Daytime businesses weight workers; nighttime businesses weight safety and nightlife |
| Target customer (students, families, office workers, tourists) | Compared against demographics |
| Must-haves (parking, kitchen hood, drive-thru, patio) | Hard filters |

## 2. Demand: who's around

| Variable | Source | Status |
|---|---|---|
| Residents, density, growth | Census ACS 5-year, by tract | ✅ |
| Median household income | ACS `B19013` | ✅ |
| Age mix, households with kids | ACS `B01002` and others | ✅ |
| Daytime workers | Census LEHD LODES (jobs by block) | 🔸 |
| New housing and development being built | Austin issued construction permits `3syk-w9eu` (1921–today, daily) | ✅ |
| Upcoming zoning changes and big projects nearby | Zoning cases `edir-dcnf`, plan review cases `n8ck-xkda` | 🔸 |
| Nearby draws (offices, campuses, gyms, grocery stores) | Google Places | 🔸 |

## 3. Foot traffic and access

| Variable | Source | Status |
|---|---|---|
| Actual foot traffic counts | Placer.ai, Advan | ❌ paid |
| Transit stops and routes | CapMetro GTFS (not on the city portal) | 🔸 |
| Car traffic volume | TxDOT AADT counts 🔸; city camera counts `sh59-i6y9` by intersection, but they stop in July 2024 | ⚠️ |
| Pedestrian and bike counters | Counter sites `4mh3-39w2` + 15-minute counts `u4i6-pw3h` | ⚠️ works, but only about 200 counters citywide; most addresses have none nearby |
| Walkability | Walk Score API (free key) | 🔸 |
| Parking zones, time limits, residential permit zones | Parking zones `2342-grqa` (radius search works) | ✅ |
| Paid parking stations nearby | Paystations `trnj-jx6x` | ✅ |
| Parking demand | Parking transactions `5bb2-gtef` (area level only, can't link to a block) | ⚠️ |
| Parking tickets | Not published | ❌ |
| Parking complaints in reviews | Google Places reviews, plus news via Tavily | ⚠️ |

Real foot traffic data isn't available for free. Build a **foot traffic estimate** from daytime workers, transit, car traffic and nearby draws, and label it as an estimate in the UI.

## 4. Competition and market gaps

| Variable | Source | Status |
|---|---|---|
| Same-type competitors within ¼–1 mile, with rating and review count | Google Places API (New) | 🔸 free tier |
| Competitor price level and hours | Google Places | 🔸 |
| Saturation (competitors per 1,000 residents or workers) | Computed | ✅ |
| Competitor alcohol revenue (bars and restaurants with liquor only) | data.texas.gov Mixed Beverage Gross Receipts `naix-2893`, monthly since 2007 | ✅ |
| Recent openings and closures of the same type | data.texas.gov sales tax locations `3kx8-uryv` (closures since about May 2022), plus news | ✅ |
| Gaps, e.g. "no café open after 6pm within ½ mile" | Computed from competitor hours | 🔸 |

## 5. Site history for a specific address

| Variable | Source | Status |
|---|---|---|
| Past businesses and how long each lasted | Sales tax `3kx8-uryv`, TABC licenses `7hf9-qc9f`, Austin food inspections `ecmv-9xxi` (since Dec 2023), sign permits `8wgz-z8nv` (business names, since 2018) | ✅ |
| Past uses of the building (e.g. "change of use from food prep to restaurant") | Building permit descriptions `3syk-w9eu` | ✅ |
| Turnover rate | Computed from the row above | ✅ |
| Why previous businesses closed | Eater Austin, Austin Chronicle, CultureMap, Community Impact, via Tavily | ✅ sites load; Tavily extract untested |
| Health inspection history | `ecmv-9xxi` | ✅ |
| Building owner, transfer dates, size, year built | Travis Central Appraisal District (travis.prodigycad.com) | ⚠️ website only |
| Property sale price | None | ❌ confidential by law in Texas |

## 6. Costs

| Variable | Source | Status |
|---|---|---|
| Rent per sq ft, area average | Broker quarterly reports (Austin retail about $26–31/sq ft in 2026: Matthews, Transwestern, Partners) | ✅ enter manually |
| Rent per sq ft, specific listings | LoopNet and Crexi snippets via Tavily search | ⚠️ both block direct access |
| Past lease at an address | None | ❌ |
| Permit and license fees | No dataset; city, county and state fee pages via Tavily | 🔸 |
| Staff wages by job, Austin metro | BLS OEWS | 🔸 |
| Cost of living and living wage | MIT Living Wage calculator, ACS median gross rent | 🔸 |
| Property tax passed on to tenants (NNN) | TCAD value × tax rate | ⚠️ |
| Utilities | Austin Energy rate pages via Tavily | 🔸 |
| Build-out cost | No data. Claude gives a labeled estimate range | ❌ |

## 7. Risk

| Variable | Source | Status |
|---|---|---|
| Crime by type and trend, compared with the city average | NIBRS offenses `i7fg-wrk5` (ready-made split: crimes against persons / property / society, 2019 on) or crime reports `fdj4-gpfu` (2003 on) | ⚠️ **no coordinates**: works only by census block group or ZIP code, not by radius |
| 311 complaints (noise, graffiti, parking, music) | Austin 311 `xwdj-i9he` (2014 on, radius search works) | ✅ |
| Homeless encampments | No 311 category exists; Prop B camping offenses `qc59-phn7` (street names only) | ⚠️ |
| Code violations (land use, unsafe structures, work without permit) | Code complaints `6wtj-zbtb` (radius search works) | ✅ |
| Construction and road closures | Roadway work zones `qyfh-gwei` (current and upcoming only, no history), plus Community Impact news for past disruption | ✅ |
| Flood zone | FEMA NFHL | 🔸 |
| Local closure rate | Computed from `3kx8-uryv` | ✅ |

**Fairness rule:** don't show safety as a single score. Show incident counts by type (property vs. violent) and the trend, compared with the city average.

## 8. Rules and permits

| Variable | Source | Status |
|---|---|---|
| Zoning of the parcel | Zoning by address `nbzi-qabm`, or by point `rwvf-3qkm` | ✅ |
| Is the business allowed under that zoning? | Not in any dataset. Map the base zone (e.g. CS) to the Land Development Code use tables ourselves | ⚠️ |
| Permit list, fees and timeline for the business type | austintexas.gov, Travis County and Texas sites, via Tavily | 🔸 |
| Change of use (needs a new certificate of occupancy) | `certificate_of_occupancy` flag in `3syk-w9eu`, plus Claude | ⚠️ |
| Live music / sound permits (bars, venues) | Sound ordinance permits `ryu3-tuin` | 🔸 |
| Alcohol distance rules (e.g. 300 ft from schools and churches) | TABC rules, plus school locations | 🔸 |
| Standard permits: sales tax permit, assumed name (DBA), health permit, sign permit, fire inspection | Tavily | 🔸 |

## 9. Recommendation logic

### 9.1 Weight profiles by business type

| Variable | Café | Bar | Salon | Retail |
|---|---|---|---|---|
| Daytime workers | High | Low | Medium | High |
| Night safety | Low | High | Low | Medium |
| Parking | Medium | Low | High | Medium |
| Competitor revenue | n/a | High | n/a | n/a |
| Resident income | Medium | Medium | High | High |

### 9.2 Scoring

The code computes a 0–100 score from the numbers. Claude does **not** invent the score; it explains it, citing the numbers and their sources.

### 9.3 Outputs

1. **Where:** the top areas in Austin for this business type, with a score and reasons for each.
2. **This address:** a fit score, red flags, past tenants and why they closed.
3. **How:** the permit roadmap, startup and monthly cost estimates, a timeline, and how to stand out (price point, hours, or the gap competitors leave).

## 10. Unstructured sources for Tavily

| Source | Reachable? | Use it for |
|---|---|---|
| Eater Austin, Austin Chronicle, CultureMap, Community Impact | Yes, plain HTML | Closure reasons, owner quotes, construction news |
| Yelp, TripAdvisor, Reddit, KXAN, Austin Business Journal, LoopNet, Crexi, BizBuySell | Blocked to plain curl | Tavily search snippets only. Verify Tavily extract with a key before relying on it |
| Instagram, Facebook | Login required | Skip |

**Tavily credit costs:**
- 1,000 free credits per month, plus event credits.
- Search: 1 credit (basic) or 2 credits (advanced).
- Extract: 1 credit per 5 URLs (basic) or 2 per 5 (advanced). Failed URLs are free.

## 11. Example queries that work

```
# Businesses at an address (sales tax permits; closures since about 2022)
https://data.texas.gov/resource/3kx8-uryv.json?$where=address_number='1500' AND address_text like '%LAMAR%' AND loc_city='AUSTIN'&$order=permit_date

# TABC licenses at an address
https://data.texas.gov/resource/7hf9-qc9f.json?$where=upper(city)='AUSTIN' AND upper(address) like '1500 S LAMAR%'

# Monthly alcohol revenue at an address
https://data.texas.gov/resource/naix-2893.json?$where=location_city='AUSTIN' AND location_address like '1500 S LAMAR%'&$order=obligation_end_date_yyyymmdd DESC

# Food businesses at an address (Austin inspections; history starts Dec 2023)
https://data.austintexas.gov/resource/ecmv-9xxi.json?$select=restaurant_name,min(inspection_date),max(inspection_date)&$where=upper(address) like '1722 S CONGRESS%'&$group=restaurant_name

# Address to census tract (no key)
https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?address=1500+S+Lamar+Blvd,+Austin,+TX+78704&benchmark=Public_AR_Current&vintage=Current_Current&layers=Census+Tracts&format=json

# Income and age by tract (Census Reporter, no key)
https://api.censusreporter.org/1.0/data/show/latest?table_ids=B19013,B01002&geo_ids=14000US48453001310

# 311 requests within 400 m of a point, last year
https://data.austintexas.gov/resource/xwdj-i9he.json?$select=sr_type_desc,count(*)&$where=within_circle(sr_location_lat_long,30.24631,-97.75115,400) AND sr_created_date>'2025-12-01'&$group=sr_type_desc&$order=count(*) DESC

# Zoning by address
https://data.austintexas.gov/resource/nbzi-qabm.json?$where=upper(full_street_name) like '1722 S CONGRESS%'

# Building permits at an address
https://data.austintexas.gov/resource/3syk-w9eu.json?$where=upper(original_address1) like '1722 S CONGRESS%'&$order=issue_date DESC

# Parking zones within 250 m
https://data.austintexas.gov/resource/2342-grqa.json?$where=within_circle(_geometry,30.24631,-97.75115,250)

# Current road work within 400 m
https://data.austintexas.gov/resource/qyfh-gwei.json?$where=within_circle(geometry,30.24631,-97.75115,400)

# Crime by category for a census block group (get the block group from the Census geocoder)
https://data.austintexas.gov/resource/fdj4-gpfu.json?$select=category_description,count(*)&$where=census_block_group='<block group>' AND occ_date>'2025-12-01'&$group=category_description
```

### Gotchas

- **Get coordinates once per address**, from the Census geocoder or from lat/lng in permit rows, then use `within_circle` on datasets that have a point column.
- **The crime datasets have no coordinates.** Plan the safety feature around census block group or ZIP code.
- **"AVE" vs "AVENUE"** differs between datasets. Match on house number plus street root (`like '1722 S CONGRESS%'`).
- Building permits list electrical, mechanical and plumbing permits as separate rows for the same project; dedupe them.
- The Socrata catalog search at `api.us.socrata.com` returned nothing for Austin. Use `https://data.austintexas.gov/api/catalog/v1?search_context=data.austintexas.gov&domains=data.austintexas.gov&only=dataset&q=<term>`.
- **Addresses are formatted differently in every dataset.** Normalize them by matching on the street number plus the street name with `LIKE`, then group by suite.
- **api.census.gov needs a free key.** Census Reporter works without one.
- **Socrata APIs need no key** at low volume. Add an app token if you need more.
