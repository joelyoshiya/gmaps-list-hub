# gmaps-list-hub

A lightweight, stateless viewer for Google Maps saved places and lists, built on the data you export from Google Takeout.

## Why

Google Maps lists are a good place to *collect* spots and a poor place to *use* them:

- No search across or within lists.
- No tags, and no way to group lists by city, topic (food, bars, hikes), or any other criteria.
- No supported API to read or manage saved places, so no third-party tool can fix this.

Google Takeout is the one sanctioned way to get the data out. This project turns that export into a fast, searchable, filterable browser for your own places.

## Goals

- Import a Takeout export and make it immediately useful, with no account and no setup.
- Search and filter across all lists at once.
- Group and tag places in ways Google Maps doesn't allow.
- Stay stateless: your data stays in the browser or a file you control. Nothing is uploaded to a server.
- Link out to Google Maps for navigation and live details rather than rebuilding a map product.

## Non-goals

- Writing back to Google Maps. There is no supported API for it.
- Replacing Google Maps. Map view is secondary.
- Accounts, sync, or multi-user features (for now).
- Automating the Takeout export itself. It is manual by design and automating it would mean scraping a logged-in session.

## Input data

Google Takeout, "Maps (your places)" and "Saved":

- `Saved Places.json`: GeoJSON of starred and saved places (name, coordinates, address, Maps URL, dates).
- Per-list CSVs: title, note, URL, comment.

Known quirks the importer must tolerate:

- Entries often lack a stable `place_id`.
- Some rows have only a name and a URL.
- Formats change without notice, so parsing is defensive and unknown fields are preserved.

## Architecture

Stateless, client-side single-page app. No backend.

```
Takeout export (.zip / .json / .csv)
        |
        v
  Importer  --->  Normalizer  --->  In-memory store
 (parse files)   (common Place     (lists, places,
                  schema, dedupe)   tags, search index)
                                        |
                       +----------------+----------------+
                       v                v                v
                 Search / filter    Group / tag       Views
                 (full-text, by     (city, topic,     (table, cards,
                  list, tag)         custom)           optional map)
                                        |
                                        v
                              Optional enrichment
                          (Places API, user-supplied key)
                                        |
                                        v
                         Export (JSON with tags) / link out
```

Components:

- **Importer**: reads the zip or individual files in the browser, detects format per file, and never sends data off-device.
- **Normalizer**: maps both formats to one `Place` schema, preserves raw source fields, and merges duplicates across lists.
- **Store**: in-memory for now. Tags and groupings are persisted by exporting and re-importing a single JSON file, which keeps the app stateless. Local storage is a possible later convenience.
- **Search index**: client-side full-text over name, address, notes, comments, and tags.
- **Enrichment (optional)**: resolve `place_id` and fetch details (category, hours, rating) through the Places API using a key the user provides. Off by default; the app works without it.
- **Link-out**: build Google Maps URLs (`https://www.google.com/maps/search/?api=1&query=...&query_place_id=...`) for each place.

Stack is not decided. The leading candidate is TypeScript with a static bundler, deployable as plain static files.

## Feature set

### Import

- [ ] Import a Takeout `.zip` directly
- [ ] Import `Saved Places.json`
- [ ] Import per-list CSVs
- [ ] Tolerate missing and unknown fields without failing
- [ ] Report rows that could not be parsed
- [ ] Merge duplicates of the same place across lists

### Browse and search

- [ ] Full-text search across all lists
- [ ] Filter by list
- [ ] Filter by tag
- [ ] Filter by city or region
- [ ] Sort by name, date saved, or distance from a point
- [ ] Table and card views

### Organize

- [ ] Add and remove tags on places
- [ ] Bulk tag a selection
- [ ] Auto-group by city (from address or coordinates)
- [ ] Topic grouping (food, bars, parks, ...) via tags or inferred category
- [ ] Custom saved views (a filter plus sort that can be reopened)

### Persist and share

- [ ] Export tags and groupings as a single JSON file
- [ ] Re-import that file to restore state
- [ ] Export a filtered view as CSV
- [ ] Export a filtered view as KML or CSV for My Maps

### Google Maps integration

- [ ] Link out to each place in Google Maps
- [ ] Optional Places API enrichment with a user-supplied key
- [ ] Resolve missing `place_id` values
- [ ] Show category, hours, and rating from enrichment
- [ ] Optional map view

## Open questions

- Which fields does the current Takeout export actually contain? Check against a real export before locking the schema.
- Is city detectable reliably from addresses alone, or is reverse geocoding needed?
- Places API terms limit caching of results. How much enrichment can be stored in the exported tags file?
- Local storage convenience versus a strictly file-based model.

## Status

Proof of concept. A no-build web app that imports the Takeout `Saved/` list CSVs and gives you:

- Search across list titles, derived city and topic, and the names of the places in each list.
- Group by city, topic, or nothing. Lists with no city fall into a "No city" group at the bottom.
- A topic filter, and expandable lists that link out to each place in Google Maps.

City and topic come from the rule-based list-name parser in [`src/heuristic.js`](src/heuristic.js) (see [docs/list-name-experiment.md](docs/list-name-experiment.md)). Not built yet: user-editable list records, the model pass, `Saved Places.json` import, and Places API enrichment.

### Run it

No dependencies to install.

```sh
npm start        # serves http://localhost:5173 (python3 -m http.server)
npm test         # unit tests, node's built-in runner
```

Open the page and drop your unzipped Takeout folder on it (or use the pickers). **Load sample data** loads fictional lists from `sample/`. Your files are read in the browser and never uploaded.

Code layout: `src/csv.js` (parser), `src/heuristic.js` (title parsing), `src/importer.js` (files to list records), `src/group.js` (search, filter, grouping), `src/app.js` (DOM).
