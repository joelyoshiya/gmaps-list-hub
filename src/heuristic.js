/**
 * Rule-based pass over a list title. Derives city, country, topic and intent
 * from the title alone; see docs/list-name-experiment.md for the evaluation.
 *
 * The city table is deliberately small. A real gazetteer should replace it.
 */

/** @type {Record<string, {city: string | null, country: string}>} */
const CITIES = {
  'new york': { city: 'New York', country: 'US' },
  nyc: { city: 'New York', country: 'US' },
  ny: { city: 'New York', country: 'US' },
  la: { city: 'Los Angeles', country: 'US' },
  'los angeles': { city: 'Los Angeles', country: 'US' },
  sf: { city: 'San Francisco', country: 'US' },
  'san francisco': { city: 'San Francisco', country: 'US' },
  dc: { city: 'Washington DC', country: 'US' },
  chicago: { city: 'Chicago', country: 'US' },
  seattle: { city: 'Seattle', country: 'US' },
  boston: { city: 'Boston', country: 'US' },
  philly: { city: 'Philadelphia', country: 'US' },
  philadelphia: { city: 'Philadelphia', country: 'US' },
  milwaukee: { city: 'Milwaukee', country: 'US' },
  'fort lee': { city: 'Fort Lee', country: 'US' },
  hawaii: { city: 'Hawaii', country: 'US' },
  'twin cities': { city: 'Twin Cities', country: 'US' },
  austin: { city: 'Austin', country: 'US' },
  portland: { city: 'Portland', country: 'US' },
  miami: { city: 'Miami', country: 'US' },
  tokyo: { city: 'Tokyo', country: 'JP' },
  shibuya: { city: 'Tokyo', country: 'JP' },
  kyoto: { city: 'Kyoto', country: 'JP' },
  osaka: { city: 'Osaka', country: 'JP' },
  fukuoka: { city: 'Fukuoka', country: 'JP' },
  kanazawa: { city: 'Kanazawa', country: 'JP' },
  hakone: { city: 'Hakone', country: 'JP' },
  kamakura: { city: 'Kamakura', country: 'JP' },
  karuizawa: { city: 'Karuizawa', country: 'JP' },
  okinawa: { city: 'Okinawa', country: 'JP' },
  takamatsu: { city: 'Takamatsu', country: 'JP' },
  takayama: { city: 'Takayama', country: 'JP' },
  toyama: { city: 'Toyama', country: 'JP' },
  hakuba: { city: 'Hakuba', country: 'JP' },
  izu: { city: 'Izu', country: 'JP' },
  aomori: { city: 'Aomori', country: 'JP' },
  sapporo: { city: 'Sapporo', country: 'JP' },
  berlin: { city: 'Berlin', country: 'DE' },
  london: { city: 'London', country: 'GB' },
  paris: { city: 'Paris', country: 'FR' },
  barcelona: { city: 'Barcelona', country: 'ES' },
  madrid: { city: 'Madrid', country: 'ES' },
  girona: { city: 'Girona', country: 'ES' },
  mallorca: { city: 'Mallorca', country: 'ES' },
  lisbon: { city: 'Lisbon', country: 'PT' },
  amsterdam: { city: 'Amsterdam', country: 'NL' },
  rome: { city: 'Rome', country: 'IT' },
  copenhagen: { city: 'Copenhagen', country: 'DK' },
  vienna: { city: 'Vienna', country: 'AT' },
  bangkok: { city: 'Bangkok', country: 'TH' },
  singapore: { city: 'Singapore', country: 'SG' },
  seoul: { city: 'Seoul', country: 'KR' },
  jeju: { city: 'Jeju', country: 'KR' },
  beijing: { city: 'Beijing', country: 'CN' },
  shanghai: { city: 'Shanghai', country: 'CN' },
  hk: { city: 'Hong Kong', country: 'HK' },
  'hong kong': { city: 'Hong Kong', country: 'HK' },
  taipei: { city: 'Taipei', country: 'TW' },
  tapei: { city: 'Taipei', country: 'TW' },
  taiwan: { city: 'Taiwan', country: 'TW' },
  vancouver: { city: 'Vancouver', country: 'CA' },
  toronto: { city: 'Toronto', country: 'CA' },
  montreal: { city: 'Montreal', country: 'CA' },
  sydney: { city: 'Sydney', country: 'AU' },
  melbourne: { city: 'Melbourne', country: 'AU' },
  cdmx: { city: 'Mexico City', country: 'MX' },
  // Country-only prefixes: the list belongs to a country but names no city.
  jp: { city: null, country: 'JP' },
  japan: { city: null, country: 'JP' },
  de: { city: null, country: 'DE' },
  dk: { city: null, country: 'DK' },
};

// Longest key first so "new york" wins over "ny" and "twin cities" over "t".
const CITY_KEYS = Object.keys(CITIES).sort((a, b) => b.length - a.length);

/**
 * First match wins, so order matters: bars before nightlife keeps
 * "Cocktail / Listening Bars" under bars, and stays before shopping keeps
 * "Boutique Hotels" under stays.
 *
 * @type {Array<[string, RegExp]>}
 */
const TOPICS = [
  ['bars', /\bbars?\b|\bpubs?\b|cocktail|izakaya|\bsake\b|\bwine\b|speakeasies/],
  ['nightlife', /\bclubs?\b|clubbing|karaoke|nigh?t?life|listening|\bjazz\b|venues?/],
  ['cafes', /cafes?|coffee|kissa|matcha|\btea\b|boba|bakeries|bakery|パン屋/],
  [
    'food',
    /\beats?\b|restaurants?|ramen|sushi|pizza|tacos|banh mi|bistro|italian|chinese|udon|tonkatsu|desserts?|wagashi|\bfood\b|night market|お寿司/,
  ],
  ['stays', /\bstays?\b|hotels?|hostels?|lodg|ryokan|旅館/],
  ['services', /co-?working|\boffices?\b|postal/],
  [
    'shopping',
    /fashion|shopping|\bshops?\b|stores?|retail|\bmalls?\b|boutique|vintage|furniture|kitchenware|clothing|goods|flowers|plant|supermarkets|\bmarkets?\b|record|vinyl|books?|本屋|parfum|pharmacy|flea|thrift|camera|pottery|designer/,
  ],
  [
    'culture',
    /museums?|\bart\b|galler|theat|cinema|libraries|architecture|temples?|\bsites?\b|pilgrimage|institutes?|centers?/,
  ],
  [
    'outdoors',
    /parks?|beach|climbing|\bski\b|running|run spots|\bhik|cycling|\bbike\b|cherry blossom|day trips|getaways|\btrips?\b|badminton|ice rinks|gardens/,
  ],
  ['wellness', /wellness|sento|hair|salons?|\bgyms?\b|\bspa\b|retreat|onsen/],
];

const WISHLIST = /want to|go-to|\bwishlist\b|to visit/;

/**
 * @typedef {Object} ListTitleInfo
 * @property {string} displayTitle  Title with the duplicate-name suffix removed and "_" shown as "/".
 * @property {string | null} city
 * @property {string | null} country  ISO 3166-1 alpha-2.
 * @property {string | null} topic
 * @property {boolean} wishlist
 */

/**
 * @param {string} title  List title as it appears in the Takeout filename.
 * @returns {ListTitleInfo}
 */
export function parseListTitle(title) {
  // Takeout appends "(1)" to duplicate names and replaces "/" with "_". The
  // suffix stays in the display title so duplicates remain distinguishable,
  // but is ignored when matching.
  const displayTitle = title.replace(/(\S)\((\d+)\)$/, '$1 ($2)').replace(/_/g, '/').trim();
  const lower = displayTitle.replace(/\s*\(\d+\)$/, '').toLowerCase();

  let city = null;
  let country = null;
  let rest = lower;
  for (const key of CITY_KEYS) {
    if (lower === key || lower.startsWith(key + ' ') || lower.startsWith(key + '-')) {
      ({ city, country } = CITIES[key]);
      rest = lower.slice(key.length).replace(/^[\s\-/]+/, '');
      break;
    }
  }

  let topic = null;
  for (const [name, pattern] of TOPICS) {
    if (pattern.test(rest)) {
      topic = name;
      break;
    }
  }
  if (topic === null && city !== null && rest === '') topic = 'general';

  return { displayTitle, city, country, topic, wishlist: WISHLIST.test(rest) };
}

export const TOPIC_NAMES = [...TOPICS.map(([name]) => name), 'general'];
