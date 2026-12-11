# Experiment: deriving city and topic from list names

Question: list titles are the only list-level metadata Takeout exports (see [takeout-format.md](takeout-format.md)). How far can we get grouping lists by city and topic from the title alone, before spending anything on the Places API?

Method: run a rule-based parser over all 276 list titles from one real export, then review its output by hand and label the leftovers the way a language model would. The parser is in [`experiments/list-name-parsing/heuristic.py`](../experiments/list-name-parsing/heuristic.py).

## Caveats

- One account, 276 titles. Results will differ for other users.
- The city table in the script was written by looking at these same titles, so the numbers below are optimistic. A real implementation needs a general city gazetteer (for example GeoNames) plus alias handling.
- No actual language model API was called. The "model" step is my own labeling of the residual titles, which shows what a model would need to handle but not its error rate. Measure that separately.
- Accuracy was judged by eye, not against a ground-truth set.

## Results

| Metric | Count | Share |
| --- | --- | --- |
| Lists | 276 | |
| City or country found | 259 | 94% |
| City found | 244 | 88% |
| Topic found | 244 | 88% |
| Both city and topic | 230 | 83% |
| Needed a second pass (no city/country, no topic, or wrong) | about 40 | about 15% |

Roughly 85% of lists were handled by rules alone, and the first-token convention (`City Category`) does most of the work.

## Where rules failed

**No city or country (17 lists).**

- System defaults: `Default list` and its numbered copies, `Favorite places`, `Want to go`. These have no signal in the name at all.
- Utility lists: `Images`, `Screenshots`. These are not travel lists.
- Personal-name lists. Ambiguous without looking at members.
- Place names the table did not know: `Shimanami Kaido`, `Hiroshima Prefecture`, `PC Bang`.
- Generic names with no location: `Lodging`, `Women's Vintage Designer`, `Cycling Pilgrimage Sites`.
- Non-English: `温泉旅館` (onsen inns). The script found no match, but the Japanese itself points to Japan and to stays.

**City but no topic (19 lists).**

- Intent rather than topic: `Tokyo Want To Visit`, `JP Want To Go`, `HK Want To Visit`, `Sydney Want To Go`, and similar.
- Country-only lists: `DE`, `DK`, `JP Destinations`.
- Typos: `Kyoto Nighlife`.
- Uncommon topics: `NYC Postal`, `NYC Offices`, `NYC pottery`, `NYC Centers + Insitutes`, `Berlin Venues`, `New York Music Venues`.

**Wrong topic (spot-checked).**

- `Tokyo Co-Working Spaces` became wellness because "spa" matched inside "spaces". Word boundaries would fix this case, and it shows why keyword matching is brittle.
- `Ice Rinks` became wellness. It is an activity.
- `Tokyo Cocktail _ Listening - Bars` became nightlife because "listening" matched first. Bars is more natural.
- `NYC Markets` became shopping. It may be food markets.

## Findings

### 1. City and topic are not enough: list names carry other facets

Several titles describe something other than a place category. A single `topic` field forces these into the wrong bucket. At least these facets showed up:

- **Intent**: `Want To Visit`, `Want To Eat`, `Want To Go`, `Go-To`. This describes state (wishlist or favorites), not content. It spans every topic and is worth filtering on directly.
- **Trip**: `Seoul Trip`, `Mallorca Bike Trip`, `Japan Architecture Trip`, `NYC Day Trips`. A bounded plan, not a category.
- **Kind**: system defaults, utility lists, personal lists, and ordinary place lists. System and utility lists should be hidden by default.

Suggested list record: `{ city, country, topic, intent, kind, tags[] }`.

### 2. The topic vocabulary needs to be closed but not tiny

Nine topics plus `general` covered the data: food, bars, cafes, nightlife, stays, shopping, culture, outdoors, wellness. About a dozen lists sit awkwardly (services, work, music venues, activities). Options are an `other` bucket, or more topics (services, activities, music). Free-form `tags` catch the rest, so the controlled vocabulary does not have to be exhaustive.

### 3. Multilingual and misspelled titles are the clearest case for a model

Titles like `Tokyo お寿司`, `Tokyo パン屋 _ Bakeries`, `Tokyo 本屋`, `Tapei Eats`, and `Kyoto Nighlife` are trivial for a model and awkward for rules.

### 4. Some lists cannot be labeled from the name at all

`Default list` (25 places) and a few personal or generic lists carry no information in the title. Only member places can classify them, which is the case for the Places API enrichment step.

### 5. Duplicate-suffixed lists need a decision

`Paris(1)`, `NYC Pizza(1)`, `Default list(2)` and so on are separate lists with the same name. They should inherit labels from the base title but remain separate entities.

## Recommended split

1. **Rules**: strip the `(n)` suffix, normalize `_` and spacing, match against a city gazetteer and a topic keyword table with word boundaries. Cheap and offline. Expected to settle about 80 to 85% of lists.
2. **Model pass** for the residual: one batched call over only the unresolved titles, with a closed topic list and the facet schema above, returning a confidence per label. Cache the result.
3. **Member enrichment** only for lists still unlabeled after both (for example the default lists). This is the only step that needs the Places API.
4. **User edits always win**, and each label records its source (`rule`, `model`, `members`, `user`).

## Next steps

- Build a labeled ground-truth sample (50 to 100 titles) to measure rule and model accuracy instead of judging by eye.
- Replace the hand-built city table with a gazetteer and test on a second account's titles.
- Run an actual model pass on the residual and compare against the by-eye labels.
- Decide the intent and kind vocabularies.
