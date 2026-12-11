/**
 * Search, filter and grouping over list records. Pure functions, no DOM.
 *
 * @typedef {import('./importer.js').ListRecord} ListRecord
 * @typedef {import('./importer.js').Place} Place
 */

/**
 * @typedef {Object} Match
 * @property {ListRecord} list
 * @property {Place[]} places       Places to show: all of them, or only those that matched the query.
 * @property {boolean} placeMatch   True when the query matched member places, not the list itself.
 */

/**
 * @typedef {Object} Group
 * @property {string} key
 * @property {string} label
 * @property {string} [sublabel]
 * @property {boolean} fallback  True for the catch-all group, always listed last.
 * @property {Match[]} matches
 */

export const NO_CITY_LABEL = 'No city';

/** Lowercase and strip diacritics so "cafe" finds "Café". */
function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Every whitespace-separated term must match. A query that matches the list's
 * own text (title, city, topic) shows the whole list; otherwise the list is
 * included only for the member places that match, and only those are shown.
 *
 * @param {ListRecord[]} lists
 * @param {{query?: string, topic?: string}} filter
 * @returns {Match[]}
 */
export function filterLists(lists, { query = '', topic = '' } = {}) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  /** @type {Match[]} */
  const out = [];
  for (const list of lists) {
    if (topic && list.topic !== topic) continue;
    if (terms.length === 0) {
      out.push({ list, places: list.places, placeMatch: false });
      continue;
    }
    const listText = normalize(
      [list.title, list.city ?? '', list.country ?? '', list.topic ?? ''].join(' '),
    );
    if (terms.every((t) => listText.includes(t))) {
      out.push({ list, places: list.places, placeMatch: false });
      continue;
    }
    const places = list.places.filter((p) => {
      const text = listText + ' ' + normalize(p.title);
      return terms.every((t) => text.includes(t));
    });
    if (places.length > 0) out.push({ list, places, placeMatch: true });
  }
  return out;
}

/** @param {Match[]} matches */
function placeCount(matches) {
  return matches.reduce((n, m) => n + m.places.length, 0);
}

/**
 * @param {Match[]} matches
 * @param {'city' | 'topic' | 'none'} by
 * @returns {Group[]}
 */
export function groupMatches(matches, by) {
  if (by === 'none') {
    const sorted = [...matches].sort((a, b) => a.list.title.localeCompare(b.list.title));
    return [{ key: 'all', label: 'All lists', fallback: false, matches: sorted }];
  }

  /** @type {Map<string, Group>} */
  const groups = new Map();
  for (const match of matches) {
    const value = by === 'city' ? match.list.city : match.list.topic;
    const key = value ?? '';
    let group = groups.get(key);
    if (!group) {
      group = {
        key: key || '__none__',
        label: value ?? (by === 'city' ? NO_CITY_LABEL : 'No topic'),
        fallback: value === null,
        matches: [],
      };
      if (by === 'city' && value !== null) group.sublabel = match.list.country ?? undefined;
      groups.set(key, group);
    }
    group.matches.push(match);
  }

  for (const group of groups.values()) {
    group.matches.sort((a, b) => b.list.places.length - a.list.places.length || a.list.title.localeCompare(b.list.title));
  }

  // Largest groups first; the catch-all group is always last.
  return [...groups.values()].sort((a, b) => {
    if (a.fallback !== b.fallback) return a.fallback ? 1 : -1;
    return placeCount(b.matches) - placeCount(a.matches) || a.label.localeCompare(b.label);
  });
}
