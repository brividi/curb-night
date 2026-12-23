# Curb Night

A map of trash pickup zones around Waltham, MA. Pick the night you're going out and the zones whose trash goes to the curb that night light up.

- **Night before** (the default): pick Wednesday and you see Thursday-pickup zones.
- **Morning of**: pick Thursday and you see Thursday-pickup zones.
- The URL remembers your choice, for example `#wed-eve`.

## Data sources (pulled 2026-12-07)

| Town | Source | Detail |
|---|---|---|
| Waltham | City of Waltham ArcGIS, `AGOL_Recycling/FeatureServer/1` | Zones; Private zones and recycling-only zones skipped |
| Newton | `gisweb.newtonma.gov/server/rest/services/Data/MapServer/40` (Garbage Routes) | Routes |
| Boston | `gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/10` | Public Works districts, including twice-a-week areas |
| Concord | Town of Concord ArcGIS, `trash_day_parcels` | Parcel centroids, shown as dots |
| Home values | Census ACS 5-year (2020–2024), tables B25077 and B19013, via censusreporter.org; shapes from Census TIGERweb | Block groups; noisy ones use their census tract |
| Town outlines | MassGIS, Massachusetts Municipalities | |

Arlington publishes a route layer, but it dates from 2017, before the town's July 2025 schedule change, so it is left out. Watertown, Belmont, Cambridge and Somerville only offer address lookups. Wellesley and Needham have no town curbside pickup.

## Updating the data

The raw files are in `data/`. Re-download them with the queries in the table (add `outSR=4326&f=geojson`), then rebuild `data.js`, which bundles them as `window.TRASH_DATA` so the page also works when opened from disk.

Rebuild `wealth.js` with `powershell -ExecutionPolicy Bypass -File tools/build-wealth.ps1` (a few seconds). The map loads it only when the home value filter is turned on.

Holiday weeks shift pickup by a day. The map doesn't account for that.
