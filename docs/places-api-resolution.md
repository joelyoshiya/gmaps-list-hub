# Resolving Takeout places through the Places API

Test of the open question in [geo-grouping.md](geo-grouping.md): can a place from a list CSV be resolved to a Places API record, and how reliably?

Run against real data from one account, using a throwaway key restricted to Places API (New). About 75 requests in total. Sample sizes are small, so treat the rates as indicative, not precise.

## Questions

1. Does the legacy Place Details endpoint accept `cid`? (Third-party guides disagree.)
2. Can Text Search (New) find a place from the title saved in a CSV?
3. Can we tell whether a result is the *right* place, instead of guessing?

## Results

### 1. Legacy `cid` lookup: inconclusive

All 10 requests returned `REQUEST_DENIED` with "You're calling a legacy API, which is not enabled for your project." The result says nothing about whether `cid` works. Legacy is the deprecated surface, so it is a poor foundation even if it does work. Not retested, since it would mean enabling the legacy API on the project.

### 2. Text Search (New) finds most places

`POST https://places.googleapis.com/v1/places:searchText` with the place title as `textQuery`.

### 3. Results can be verified exactly

The new API returns `googleMapsUri` in the form `https://maps.google.com/?cid=<decimal>`. That `cid` is the same identifier we already hold for every place:

- JSON places: `google_maps_url` contains `cid=<decimal>`.
- CSV places: the URL contains the feature ID `0x<hi>:0x<lo>`, and `lo` in decimal is the `cid`.

So each Text Search result can be checked against the known `cid`. A match is certain, not a name-similarity guess. This removes the main risk of Text Search (returning a different place with a similar name).

### Match rates (top result's `cid` equals the known `cid`)

| Query | Sample | Exact match on top result |
| --- | --- | --- |
| JSON place, title plus 5 km location bias from its own coordinates | 20 | 20 (100%) |
| CSV place, title only | 30 | 22 (73%) |
| CSV place, title plus the list's city appended to the query | 30 | 28 (93%) |

The list city came from the rule-based parser in [list-name-experiment.md](list-name-experiment.md). One of the 30 sampled places had no derived city and used the title alone.

Misses:

- **Title only:** generic or short names matched a different place (`FINAL`, `PIZZA SLICE`, `gallery stoop`), and chains returned a nearby branch. The right place was sometimes present at a lower rank.
- **Title plus city:** the two misses were a renamed shop (`Together (now EQUIPMENT)`) and a chain (`Uniqlo`, correct place at rank 4). In both cases the correct place was still in the returned results.

## What this means

- **The list-name city is useful for resolution as well as grouping.** Adding it to the query raised exact matches from about 73% to 93% in this sample. This ties the rules stage of the list record to the enrichment stage.
- **Resolve, then verify.** Accept a result only if its `cid` equals the place's known `cid`. If the top result fails, check the other returned results for a match before giving up. Anything still unmatched goes to the user as a flagged place, not a silent wrong answer.
- **Coordinates for CSV places are reachable.** Once a place resolves, `location` and address components are available, which unblocks geo grouping of lists by their members.
- **Store the verified `place_id`** with the `cid`. Place IDs are reported to go stale, and the `cid` stays usable for re-resolution.

## Not tested

- The cost and billing tier. Requests used a field mask of `places.id,places.displayName,places.googleMapsUri`. Billing is by highest tier in the mask, and `displayName` was reported as Pro in the sources. Check the Cloud Console billing report to see what these requests actually cost before scaling to about 4,000 places.
- Whether `location` and `addressComponents` fit a cheaper tier than `googleMapsUri`.
- Chains with many branches, closed or renamed places, and places in non-Latin scripts beyond the few seen here.
- Whether the Google terms allow storing the results. The earlier caching concern in [geo-grouping.md](geo-grouping.md) still applies.
- Behavior at volume: rate limits, quota errors, and retries.

## Suggested resolution procedure

1. Build the query from the CSV title plus the list's derived city, when one exists.
2. Request `places.id`, `places.displayName`, `places.googleMapsUri`, and the location fields needed.
3. Take the result whose `googleMapsUri` `cid` equals the place's `cid`, checking all returned results.
4. If none match, mark the place unresolved and keep the Google Maps link-out as the fallback.
5. Cache the verified `place_id` and `cid`, subject to the terms.
