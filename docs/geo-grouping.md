# Research: grouping by geo data

How could places and lists be grouped by location, given what Takeout actually contains? This extends [list-record.md](list-record.md) (the `members` enrichment stage) and builds on [takeout-format.md](takeout-format.md).

Findings come from one real export plus web research. The web sources are mostly third-party blogs, so claims about Google's terms and pricing need checking against Google's own documents before anything depends on them.

## The central constraint: most places have no coordinates

| Source | Places | Has coordinates |
| --- | --- | --- |
| `Saved Places.json` | 1,919 | 1,711 (the other 208 are `[0, 0]` placeholders) |
| `Saved/*.csv` lists | about 4,030 unique | **none** |
| Overlap between the two | 57 | |

The list CSVs, which are the reason this project exists, carry only a title and a URL. The URL holds a feature ID and a URL-encoded name, but no coordinates and no address. So:

- Geo grouping of **places** works offline for the JSON set only.
- Geo grouping of **lists** from their members cannot work without getting coordinates for the CSV places somewhere else.
- Roughly 3 in 4 places that matter for lists need enrichment before any geo grouping is possible.

The JSON and CSV sets also cover different parts of the world in this export. The JSON clusters (below) are dominated by Tokyo, Chicago, and Los Angeles. New York, Berlin, and London are heavy in the CSV list names but nearly absent from the JSON. So the JSON is not a usable stand-in for the list members' locations.

## Getting coordinates for list members

Options, in order of cost:

1. **Reuse the JSON.** If a CSV place's `lo` feature ID half matches a JSON `cid`, take its coordinates. Free, but only 57 matches here.
2. **Places API.** Search by name plus a location bias, or resolve an ID, then read `location` and address components. Costs money and has caching limits (below).
3. **Infer from the list name.** A list titled `Berlin Cafes` implies Berlin. No coordinates, but enough for city-level grouping. This is the rules stage already designed.
4. **User supplied.** The user fixes a city by hand in the list record.

### Resolving a CSV place to a Places API record

- There is no documented way to turn a feature ID or CID into a `place_id`. Google's docs point to searching by name and coordinates, or to the Place ID finder.
- Several third-party guides claim the legacy Place Details endpoint accepts a `cid` parameter. Others say the Places API never accepts a CID. The sources conflict and the behavior is undocumented, so treat it as unreliable until tested.
- Place IDs are reported to go stale. One guide reports nearly half of one developer's converted IDs stopped working after six months. Keep the CID or feature ID next to any `place_id`.
- The dependable path is Text Search using the saved title plus the list's city. That costs a request per place and can mismatch common names.
- **Tested** in [places-api-resolution.md](places-api-resolution.md): the legacy `cid` call was denied (legacy API not enabled), so it stays unconfirmed. Text Search with title plus city matched the exact place for 28 of 30 sampled CSV places, and each result can be verified because `googleMapsUri` carries the `cid`. So mismatches can be detected instead of needing confidence scoring.

### Cost and caching (verify before relying)

- Billing is per request at the highest tier of any field in the mask. Reported prices per 1,000 calls: Essentials about $5 (10,000 free per month), Pro about $17 (5,000 free), Enterprise about $20 (1,000 free). A request for IDs only is reported to be free.
- For about 4,000 places, an Essentials-level request would fall within one month's free allowance if the fields needed (location, address components) are in that tier. I did not confirm which tier those fields belong to. The sources mention that `displayName` and `primaryType` are Pro.
- Reported caching rules: `place_id` may be stored indefinitely, latitude and longitude for up to 30 days, and most other content not at all. This is widely repeated but I did not find Google's own policy page. If true, **persisting coordinates from the API in the exported file would breach the terms**, so the persisted record should hold only `place_id`, the user's own labels, and a city name the user accepted.

Sources:
- [Places (New) SKU details](https://developers.google.com/maps/billing-and-pricing/sku-details/places)
- [Places API usage and billing](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing)
- [Place Details (New)](https://developers.google.com/maps/documentation/places/web-service/place-details)
- [Place ID vs CID vs Google ID](https://scrap.io/place-id-google-id-cid-complete-guide)
- [Google Map cid to placeid](http://leonbbs.blogspot.com/2018/03/google-map-cid-to-placeid-or-get.html)
- [Google Maps Place ID finder](https://wiremo.co/google-place-id-finder/)

## Grouping approaches for places that do have coordinates

### 1. Administrative hierarchy (country, region, city)

Resolve each point to a named place with an offline gazetteer.

- GeoNames `cities1000` is reported at roughly 150,000 places and about 5 MB. A browser library, [`browser-geocoder-geonames`](https://github.com/AshKyd/browser-geocoder-geonames), reports a 3.6 MB payload and 50 to 80 ms lookups using geohash buckets. Node options use a k-d tree ([`local-reverse-geocoder`](https://www.npmjs.com/package/local-reverse-geocoder)).
- Nearest-city lookup is cheap but approximate. A point in a suburb names the nearest large place, which may be the wrong side of an administrative border. Fine for "Tokyo", weaker for "Kawasaki versus Yokohama".
- It gives clean, human-readable group names and works without any API.
- `country_code` already exists on most JSON entries (missing on about 4% of those with a location), which gives country grouping for free.

### 2. Distance-based clustering

Group points by proximity with no names. I tried single-linkage clustering (points within a radius chain together) on the 1,711 JSON points:

| Radius | Clusters | Clusters with 5 or more places | Places in those clusters |
| --- | --- | --- | --- |
| 5 km | 157 | 27 | 1,541 |
| 15 km | 105 | 20 | 1,601 |
| 30 km | 75 | 20 | 1,630 |
| 60 km | 53 | 19 | 1,661 |

- Between 15 and 30 km, about 20 clusters hold 95% of the places. That matches how people think about cities.
- At 5 km a metro area splits into districts (157 clusters), which suggests a two-level scheme: city clusters at about 30 km and district clusters inside them at about 5 km.
- Single linkage **chains**. The largest cluster at 30 km has a maximum radius of about 100 km from its centroid, so nearby cities merged into one. A tighter method such as DBSCAN with a minimum point count, or hierarchical splitting of oversized clusters, would be needed.
- About 70 singletons at 15 km are places far from everything else (trips, one-offs).
- Clusters need names. Label each from the nearest gazetteer city to its centroid, or from the dominant list-name city when available.

### 3. Fixed grid indexing (geohash or H3)

Bucket points into a grid at a few resolutions.

- Trivial to implement offline, and fast for "show places in this area" and zoom-based grouping.
- Cells have arbitrary borders, so one city can span several cells. Better as an index and for map zoom levels than as the user-facing grouping.

### 4. Sub-city areas (neighborhoods)

- Needs polygon data (OpenStreetMap or Overture boundaries) or the Places API address components. Heavy for a lightweight app. Probably out of scope for the first version, and district clusters at about 5 km are a rough substitute.

### 5. Distance sorting and "near me"

- Sort or filter by distance from the browser's location, or from a chosen city. Needs only coordinates and the haversine formula. Cheap and high value for a "what can I eat near here" use.

## Grouping lists by geography

A list takes its geo attributes from its members, once they have coordinates:

- **Centroid and spread**: mean location and the maximum distance from it.
- **Dominant city**: the most common city among members, with its share. A `Berlin Cafes` list where 90% of members resolve to Berlin confirms the name. A list at 30% each across three cities is a multi-city list.
- **Multi-city flag**: a high spread or low dominant-city share marks trips and thematic lists such as `Cycling Pilgrimage Sites`. This feeds the `kind` field in the list record.
- **Disagreement check**: when the name-derived city and the member-derived city differ, surface it to the user rather than choosing silently.

The list record has `city` as a single labeled value. Multi-city lists are common enough that this likely becomes an array.

## What the data says about feasibility

- Distance clustering works well on the places that have coordinates. About 20 clusters cover the great majority.
- The constraint is data, not algorithm. Without coordinates for CSV places, geo grouping of lists falls back to the list name.
- Name-based city grouping already reaches about 88% of lists (see [list-name-experiment.md](list-name-experiment.md)), so member-derived geo is best framed as **validation and gap-filling**, not the primary mechanism.

## Recommended approach

1. **Lists, now:** group by city and country from list names (rules, then model). No coordinates needed.
2. **Places with coordinates, now:** offline gazetteer for country, region and city, plus clustering for map views and "near me". No API.
3. **Enrichment, opt-in:** for CSV places, resolve through Text Search with the list city as a bias, cache only what the terms allow, and compute list-level centroid, spread, and dominant city to confirm or correct the name-derived labels.
4. **Persistence:** store `place_id`, the user's labels, and accepted city names. Do not store API-returned coordinates in the exported file unless the terms are confirmed to allow it.

## Open questions

- Does the legacy Place Details `cid` parameter still work? Not determined: the legacy API was not enabled on the test key (see [places-api-resolution.md](places-api-resolution.md)). Text Search with `cid` verification makes the answer less important.
- Which Places API tier do `location` and `addressComponents` belong to, and what are the current prices and free allowances?
- What do Google's terms actually permit for storing coordinates and address components?
- Can resolution beat 93% exact matches (title plus city), for example by searching again with a different query when the `cid` check fails?
- Is a nearest-city gazetteer accurate enough, or does a boundary dataset matter for cities that border each other?
- What clustering method avoids chaining without a per-user radius setting?
