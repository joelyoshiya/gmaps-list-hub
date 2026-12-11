import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/csv.js';
import { parseListTitle } from '../src/heuristic.js';
import { cidFromUrl, parseListFile, importFiles } from '../src/importer.js';
import { filterLists, groupMatches } from '../src/group.js';

const HEADER = 'Title,Note,URL,Tags,Comment';
const url = (lo) => `https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x1:0x${lo}`;

test('parseCsv handles BOM, quotes, escaped quotes, embedded newlines and CRLF', () => {
  const rows = parseCsv('﻿a,"b ""q"" c","d\ne"\r\nx,y,z\r\n');
  assert.deepEqual(rows, [
    ['a', 'b "q" c', 'd\ne'],
    ['x', 'y', 'z'],
  ]);
});

test('parseCsv keeps a mid-field quote literal', () => {
  assert.deepEqual(parseCsv('5" pizza,x\n'), [['5" pizza', 'x']]);
});

test('parseCsv keeps empty trailing fields', () => {
  assert.deepEqual(parseCsv(',,,,\n'), [['', '', '', '', '']]);
});

test('parseListTitle extracts city, topic and display title', () => {
  assert.deepEqual(parseListTitle('Berlin Cafes'), {
    displayTitle: 'Berlin Cafes',
    city: 'Berlin',
    country: 'DE',
    topic: 'cafes',
    wishlist: false,
  });
});

test('parseListTitle resolves aliases and prefers the longest city key', () => {
  assert.equal(parseListTitle('NYC Ramen').city, 'New York');
  assert.equal(parseListTitle('New York Eats').city, 'New York');
  assert.equal(parseListTitle('New York _ Bars').topic, 'bars');
});

test('parseListTitle ignores the duplicate suffix when matching but keeps it visible', () => {
  const info = parseListTitle('London Pubs _ Bars(1)');
  assert.equal(info.displayTitle, 'London Pubs / Bars (1)');
  assert.equal(info.city, 'London');
  assert.equal(info.topic, 'bars');
});

test('parseListTitle flags wishlists and leaves topic unset', () => {
  const info = parseListTitle('Tokyo Want To Visit');
  assert.equal(info.city, 'Tokyo');
  assert.equal(info.wishlist, true);
  assert.equal(info.topic, null);
});

test('parseListTitle uses a general topic for a bare city', () => {
  assert.equal(parseListTitle('Kyoto').topic, 'general');
});

test('parseListTitle leaves non-city lists without a city', () => {
  for (const title of ['Default list', 'Favorite places', 'Screenshots']) {
    assert.equal(parseListTitle(title).city, null, title);
  }
});

test('parseListTitle keeps country-only prefixes out of the city field', () => {
  const info = parseListTitle('JP Hotels');
  assert.equal(info.city, null);
  assert.equal(info.country, 'JP');
  assert.equal(info.topic, 'stays');
});

test('parseListTitle does not match "spa" inside "spaces"', () => {
  assert.equal(parseListTitle('Tokyo Co-Working Spaces').topic, 'services');
});

test('parseListTitle files cocktail/listening bars under bars', () => {
  assert.equal(parseListTitle('Tokyo Cocktail _ Listening - Bars').topic, 'bars');
});

test('parseListTitle recognizes "Shopping" as shopping', () => {
  assert.equal(parseListTitle('DC Shopping').topic, 'shopping');
});

test('parseListTitle tolerates the Nighlife typo', () => {
  assert.equal(parseListTitle('Kyoto Nighlife').topic, 'nightlife');
});

test('cidFromUrl converts the feature id low half to decimal', () => {
  assert.equal(cidFromUrl(url('ff')), '255');
  assert.equal(cidFromUrl('http://maps.google.com/?cid=123'), '123');
  assert.equal(cidFromUrl('https://www.google.com'), null);
});

test('cidFromUrl keeps precision beyond 2^53', () => {
  assert.equal(cidFromUrl(url('8586562bec6789a8')), '9621472400573434280');
});

test('parseListFile skips blank rows and builds places', () => {
  const text = `${HEADER}\n,,,,\nCafe A,,${url('1')},,\nCafe B,,${url('2')},,\n`;
  const list = parseListFile('Berlin Cafes.csv', text);
  assert.equal(list.id, 'Berlin Cafes');
  assert.deepEqual(list.places.map((p) => p.title), ['Cafe A', 'Cafe B']);
  assert.equal(list.places[0].cid, '1');
});

test('parseListFile finds the header after a description and blank row', () => {
  const text = `"My favorite shops\n\nMore info: x"\n\n${HEADER}\n,,,,\nShop,,${url('3')},,\n`;
  const list = parseListFile('Tokyo Fashion.csv', text);
  assert.equal(list.places.length, 1);
  assert.match(list.description, /My favorite shops/);
});

test('parseListFile rejects CSVs that are not lists', () => {
  assert.equal(parseListFile('followed.csv', 'Place,Address,URL\n'), null);
});

test('importFiles uses only the Saved folder when one is present', () => {
  const list = `${HEADER}\nA,,${url('1')},,\n`;
  const records = importFiles([
    { path: 'Takeout/Saved/Berlin Cafes.csv', text: list },
    { path: 'Takeout/Saved/Default list.csv', text: list },
    { path: 'Takeout/Maps/Followed.csv', text: list },
    { path: 'Takeout/Maps (your places)/Saved Places.json', text: '{}' },
  ]);
  assert.deepEqual(records.map((r) => r.id).sort(), ['Berlin Cafes', 'Default list']);
});

test('importFiles accepts loose CSV files with no folder', () => {
  const list = `${HEADER}\nA,,${url('1')},,\n`;
  assert.equal(importFiles([{ path: 'Paris Bars.csv', text: list }]).length, 1);
});

function lists() {
  const mk = (id, places) =>
    parseListFile(`${id}.csv`, `${HEADER}\n` + places.map((p) => `${p},,${url('1')},,`).join('\n') + '\n');
  return [
    mk('Berlin Cafes', ['Roasting Co', 'Bean There']),
    mk('Berlin Bars', ['Night Owl']),
    mk('Tokyo Ramen', ['Menya Ichi', 'Ramen Jiro', 'Noodle House']),
    mk('Default list', ['Corner Store']),
    mk('Cycling Pilgrimage Sites', ['Hill Chapel']),
  ];
}

test('filterLists with no query returns every list', () => {
  assert.equal(filterLists(lists()).length, 5);
});

test('filterLists matches list text and shows the whole list', () => {
  const [m] = filterLists(lists(), { query: 'berlin cafes' });
  assert.equal(m.list.id, 'Berlin Cafes');
  assert.equal(m.placeMatch, false);
  assert.equal(m.places.length, 2);
});

test('filterLists matches member places and shows only those', () => {
  const [m] = filterLists(lists(), { query: 'jiro' });
  assert.equal(m.list.id, 'Tokyo Ramen');
  assert.equal(m.placeMatch, true);
  assert.deepEqual(m.places.map((p) => p.title), ['Ramen Jiro']);
});

test('filterLists combines list terms and place terms', () => {
  const found = filterLists(lists(), { query: 'tokyo noodle' });
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].places.map((p) => p.title), ['Noodle House']);
});

test('filterLists ignores case and diacritics', () => {
  assert.equal(filterLists(lists(), { query: 'MENYA' }).length, 1);
  const withAccent = parseListFile('Paris Cafes.csv', `${HEADER}\nCafé Oberkampf,,${url('9')},,\n`);
  assert.equal(filterLists([withAccent], { query: 'cafe oberkampf' }).length, 1);
});

test('filterLists filters by topic', () => {
  const found = filterLists(lists(), { topic: 'cafes' });
  assert.deepEqual(found.map((m) => m.list.id), ['Berlin Cafes']);
});

test('groupMatches by city puts lists without a city last', () => {
  const groups = groupMatches(filterLists(lists()), 'city');
  assert.deepEqual(groups.map((g) => g.label), ['Berlin', 'Tokyo', 'No city']);
  assert.equal(groups.at(-1).fallback, true);
  assert.deepEqual(
    groups.at(-1).matches.map((m) => m.list.id).sort(),
    ['Cycling Pilgrimage Sites', 'Default list'],
  );
});

test('groupMatches orders cities by place count, largest first', () => {
  const groups = groupMatches(filterLists(lists()), 'city');
  // Tokyo has 3 places, Berlin has 3 (2 + 1): tie broken alphabetically.
  assert.deepEqual(groups.slice(0, 2).map((g) => g.label), ['Berlin', 'Tokyo']);
});

test('groupMatches by topic and none', () => {
  const byTopic = groupMatches(filterLists(lists()), 'topic');
  assert.equal(byTopic.at(-1).fallback, true);
  const flat = groupMatches(filterLists(lists()), 'none');
  assert.equal(flat.length, 1);
  assert.equal(flat[0].matches.length, 5);
});
