# Google Takeout data: shape, schema, and relevance

What a Google Takeout export contains for Google Maps, which parts this project uses, and the schema of those parts.

Everything here was observed from real exports taken in December 2026, not from Google documentation. Google does not publish a schema for these files, so treat every field as optional and expect the format to change. All example values below are fictional.

## Which Takeout products to select

Two products matter. Select only these to keep the export small:

| Takeout product | Folder in archive | Contains |
| --- | --- | --- |
| **Saved** | `Saved/` | One CSV per list. Source of list names and list membership. |
| **Maps (your places)** | `Maps (your places)/` | `Saved Places.json` and `Reviews.json`. |

The product named **Maps** (as opposed to **Maps (your places)**) produces a `Maps/` folder with many unrelated subfolders. None of it is useful here (see [Irrelevant data](#irrelevant-data)).

Takeout lists products alphabetically, so **Saved** is easy to miss. Selecting only **Maps (your places)** gives you places but no lists.

## Relevance summary

| File | Use | Why |
| --- | --- | --- |
| `Saved/*.csv` | **Required** | Only source of list names and which places belong to which list. |
| `Maps (your places)/Saved Places.json` | **Required** | Only source of coordinates, address, country, and saved date. |
| `Maps (your places)/Reviews.json` | Optional | The user's own reviews. Small, possible later feature. |
| Everything under `Maps/` | Ignore | Photos, commute, vehicle settings, edits. Labeled places hold home and work addresses and must not be imported. |

## The two sources are different sets of places

The list CSVs and `Saved Places.json` are not two views of the same data. In the observed export:

- The CSVs contain about 4,000 unique places across 276 lists.
- `Saved Places.json` contains 1,919 places.
- Only about 3% of the JSON places also appear in a CSV.
- The union is roughly 5,900 places. About 1,650 JSON places belong to no list.

Why the JSON is a separate set is unconfirmed. The default lists (`Want to go`, `Favorite places`) are nearly empty in the CSVs, so the JSON is not simply their contents. The importer should treat the two files as independent inputs and merge them by identity (below), not assume one is a subset of the other.

## Place identity

Both sources reference places by Google's feature ID, in different encodings. A feature ID is two 64-bit halves written as `0x<hi>:0x<lo>`.

- The JSON uses the **CID**: `http://maps.google.com/?cid=<decimal>`. The CID is the decimal value of the `lo` half.
- The CSVs embed the full feature ID in the path: `.../data=!4m2!3m1!1s0x<hi>:0x<lo>`.

So the join key between the sources is `parseInt(lo, 16)` from the CSV, compared to the JSON `cid`. Use BigInt or a string; the values exceed 2^53.

Verified in the observed export: 57 places match across both sources this way.

A second URL form appears in the JSON: `http://maps.google.com/?q=<text>&ftid=0x<hi>:0x<lo>`. It carries the same feature ID in the `ftid` parameter, so the same `lo` half applies.

The feature ID is not a Places API `place_id`. Whether a CID can be resolved to a `place_id` through the Places API has not been tested.

## `Saved/*.csv`: lists

### Layout

- One file per list. The **list title is the filename** without `.csv`. There is no other metadata file.
- Observed export: 276 files, about 4,255 place rows.

### Filename handling

- `/` and `|` in titles are replaced with `_`. `London Pubs _ Bars` was probably "London Pubs / Bars". The original character is unrecoverable.
- Duplicate titles get a numeric suffix: `Paris.csv`, `Paris(1).csv`. The suffixed files had no rows in common with the base file in the cases checked, so they are distinct lists that share a name. Strip the suffix for display, but keep it for identity.
- Titles may be non-ASCII (for example Japanese). Read and write as UTF-8.
- Titles are free text but often follow `<City> <Category>` (`Berlin Cafes`, `NYC Ramen`). This makes the city and topic inferable by heuristic, but it is a convention of this user's data, not a guarantee.

### Row schema

Header: `Title,Note,URL,Tags,Comment`

| Column | Type | Notes |
| --- | --- | --- |
| `Title` | string | Place name as saved. May be blank. |
| `Note` | string | The user's note on the place. Populated in only 6 rows of about 4,250 in the observed export. |
| `URL` | string | Google Maps URL. See forms below. |
| `Tags` | string | Always empty in the observed export. |
| `Comment` | string | Always empty in the observed export. |

There are no coordinates, address, category, `place_id`, or saved date in the CSVs. Getting any of those requires the JSON (when the place is in both) or enrichment through the Places API.

### URL forms

| Form | Example | Share of rows | Handling |
| --- | --- | --- | --- |
| Place with feature ID | `https://www.google.com/maps/place/Example+Cafe/data=!4m2!3m1!1s0x47a8511cfce9a687:0x8586562bec6789a8` | about 99.7% | Extract feature ID. |
| Coordinate search | `https://www.google.com/maps/search/39.92,116.39` | rare | No feature ID. Has coordinates in the URL. |
| Junk | `https://www.google.com`, or a direct image URL | rare | Skip the row, or keep as an unresolved place. |

### Quirks

- **Blank row.** Every file has one blank row (`,,,,`) directly after the header. Skip rows where all fields are empty.
- **Description before the header.** In two files the first line is not the header. It is a multi-line list description in one quoted field, followed by a blank row, and the header row comes after that (row 3). Detect the header by content (`Title,Note,URL,Tags,Comment`) rather than assuming line 1. The description is the only list-level metadata Takeout exports, so keep it when present.
- **Multi-membership.** A place can be in several lists. In the observed export, about 200 places appear in more than one list, up to four.
- **No ordering guarantee.** Row order within a list is not documented. Do not rely on it.
- **Empty lists.** 10 of 274 lists with a header contain no places, only the header and blank row.

## `Maps (your places)/Saved Places.json`: places

### Schema

GeoJSON `FeatureCollection`. Every feature is a `Point`.

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": { "type": "Point", "coordinates": [139.7000, 35.6600] },
      "properties": {
        "date": "2025-03-14T09:21:07Z",
        "google_maps_url": "http://maps.google.com/?cid=1234567890123456789",
        "location": {
          "name": "Example Cafe",
          "address": "Japan, 〒150-0001 Tokyo, Shibuya, Jingumae 1-1-1",
          "country_code": "JP"
        }
      }
    }
  ]
}
```

| Path | Type | Presence | Notes |
| --- | --- | --- | --- |
| `geometry.coordinates` | `[lng, lat]` | always | **Longitude first**, per GeoJSON. `[0, 0]` marks a placeholder (below). |
| `properties.date` | ISO 8601 string, UTC | always | When the place was saved. |
| `properties.google_maps_url` | string | always, unique | `?cid=` form, or `?q=...&ftid=` form for placeholders. |
| `properties.location.name` | string | most | Absent on placeholders. |
| `properties.location.address` | string | most | Free-text, language varies by place. Not structured. |
| `properties.location.country_code` | ISO 3166-1 alpha-2 | most, but not all | Missing on some entries that otherwise have a location. |
| `properties.Comment` | string | placeholders only | Capital `C`. Holds the placeholder message, not a user note. |

There is no `place_id`, category, rating, phone, or website, and no list membership.

### Placeholder entries

About 11% of entries in the observed export are placeholders:

- `geometry.coordinates` is `[0, 0]` (a point in the ocean off West Africa).
- `properties.location` is absent.
- `properties.Comment` is `"No location information is available for this saved place"`.
- `google_maps_url` is the `?q=<place text>&ftid=0x...:0x...` form. The place name and region are in the `q` parameter, URL-encoded.

Never plot or sort by distance using the `[0, 0]` coordinates. Recover a name from `q`, and resolve location through enrichment.

### Address and country

- `address` is a single display string, not components, and its format varies by country. Parsing a city out of it is unreliable. Prefer reverse geocoding or enrichment when a city is needed.
- `country_code` is the only structured geographic field.

## `Maps (your places)/Reviews.json`: reviews (optional)

GeoJSON `FeatureCollection` of the user's own reviews. 12 entries in the observed export.

Properties per feature: `date`, `google_maps_url`, `location` (`name`, `address`, `country_code`), `five_star_rating_published`, `review_text_published`. Coordinates are in `geometry.coordinates`.

Not needed for the first version.

## Irrelevant data

The **Maps** product adds a `Maps/` folder. Contents seen, none used by this project:

- `Photos and videos/`: image files with metadata JSON. Large (over 140 MB in the observed export).
- `My labeled places/Labeled places.json`: contains the user's **home and work addresses**. The importer must ignore this file and must not log or display it.
- `Commute routes/`, `Commute settings/`, `Electric vehicle settings/`, `Vehicle profiles/`
- `Answers to automated questions/`, `Questions and Answers/`
- `Added dishes, products, activities/`, `Suggested edits to business establishments/`, `Requests for services/`, `Traffic incident reports and votes/`
- `Your local followed places/`, `Your personalization feedback/`: CSVs, empty in the observed export.

If a user uploads a full archive, the importer should pick out only the paths it recognizes and ignore the rest.

## Implications for the importer

1. Accept `Saved/*.csv` and `Maps (your places)/Saved Places.json` independently. Either alone is valid input.
2. Match files by folder and content, not by exact English names. Folder and file names can be localized.
3. Normalize every place to a common record keyed by feature ID (`lo` half as a string), keeping the raw URL.
4. Merge records from both sources by that key. A place gets coordinates from the JSON when available, and list names from the CSVs.
5. Keep placeholders, but flag them as having no coordinates.
6. Tolerate unknown columns and properties. Preserve them rather than failing.
7. Report rows that could not be parsed instead of dropping them silently.

## Open questions

- Why is the JSON largely disjoint from the CSVs? Is it a default "saved" bucket, starred places, or something else?
- Can a CID or feature ID be resolved to a Places API `place_id`? If not, enrichment must go through text search.
- Do `Tags` and `Comment` ever get populated? They were always empty in the observed export, and `Note` was rare, so these columns are unverified.
- How are `/` and `|` in list titles handled in other locales?
- Does the filename of `Saved Places.json` and the `Saved/` folder change with the account language?

## Provenance

Observed from three Takeout archives of one account, exported in December 2026. Archive 1 held only `Maps (your places)`. Archive 2 held only `Saved`. Archive 3 held `Maps` and `Maps (your places)`, with the latter byte-identical to archive 1. Counts quoted above come from that account and will differ elsewhere.
