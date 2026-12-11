# List record and import enrichment pipeline

Design decision, based on [list-name-experiment.md](list-name-experiment.md): every imported list gets a **list record** that the user can edit. On import the record is filled by a rule-based pass and, optionally, a language model pass.

## Why a list record

Takeout exports a list as a CSV whose filename is the only list-level metadata (see [takeout-format.md](takeout-format.md)). That is not enough to group, filter, or sort lists. The list record is where derived and user-supplied metadata lives, separate from the raw import.

## Record shape

```ts
interface ListRecord {
  id: string;              // stable key, derived from the source filename (including any "(n)" suffix)
  sourceTitle: string;     // filename without .csv, unmodified
  title: string;           // display title, user-editable, defaults to the cleaned sourceTitle
  description?: string;    // list description when the CSV carries one

  city?: Labeled<string>;
  country?: Labeled<string>;       // ISO 3166-1 alpha-2
  topic?: Labeled<Topic>;          // closed vocabulary
  intent?: Labeled<Intent>;        // wishlist, favorites, none
  kind?: Labeled<Kind>;            // place-list, trip, system-default, utility, personal
  tags: Labeled<string>[];         // free-form

  placeIds: string[];              // feature IDs of member places
}

interface Labeled<T> {
  value: T;
  source: "rule" | "model" | "members" | "user";
  confidence?: number;             // 0 to 1, absent for "user"
}
```

Facets:

- `topic`: food, bars, cafes, nightlife, stays, shopping, culture, outdoors, wellness, general, other. The vocabulary is closed so grouping does not drift. Anything that does not fit goes in `tags`.
- `intent`: titles like "Want To Visit" or "Go-To" describe state, not content.
- `kind`: lists that are not ordinary place lists (defaults, screenshots, personal lists, bounded trips) can be hidden or grouped separately.

## Import pipeline

Each stage fills only fields that are still empty or lower confidence, and none of them may overwrite a `user` label.

1. **Parse.** Read the CSV, build the record, set `sourceTitle`, `id`, and `placeIds`.
2. **Rules (always on, offline).** Strip the `(n)` suffix, normalize `_` and spacing, match the leading token against a city gazetteer and the rest against a topic keyword table with word boundaries. Detect intent phrases and trip words. Expected to settle most lists.
3. **Model (optional).** One batched call over only the lists the rules left unresolved or low-confidence. Input is the list titles, the closed vocabularies, and the schema. Output is a label and confidence per field. Needs a user-supplied key and explicit opt-in, because list titles leave the device.
4. **Members (optional, later).** For lists still unlabeled, derive city and topic from member places. This depends on place data, see the geo grouping research.
5. **User.** Edits at any time. A `user` label is never replaced by re-running any stage.

Stages 2 and 3 are re-runnable. Re-running should be a no-op for labels the user has edited.

## Persistence

The app stays stateless. List records, including user edits, are saved by exporting one JSON file and restored by importing it alongside a Takeout export. Records are matched to lists by `id`. A list that exists in the file but not in the new export is kept and marked orphaned rather than deleted, since a re-export may simply be partial.

## Rules for labels

- Every label carries its source. The UI can show where a value came from and offer to revert to the derived one.
- Low-confidence model output is shown as a suggestion, not applied silently.
- Duplicate-suffixed lists (`Paris(1)`) inherit labels from the base title but remain separate records.

## Open questions

- Final vocabularies for `intent` and `kind`.
- Whether a list may have more than one city or topic (for example a multi-city trip list), and whether `city` should become an array.
- Confidence threshold for auto-applying model labels versus presenting them as suggestions.
- How `id` behaves when Takeout changes the duplicate suffix between exports.
