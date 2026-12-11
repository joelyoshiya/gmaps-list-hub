import { parseCsv } from './csv.js';
import { parseListTitle } from './heuristic.js';

const HEADER = ['title', 'note', 'url'];

/**
 * @typedef {Object} Place
 * @property {string} title
 * @property {string} url
 * @property {string | null} cid  Google's numeric place id, from the feature id in the URL.
 */

/**
 * @typedef {Object} ListRecord
 * @property {string} id           Source filename without ".csv"; unique per export.
 * @property {string} title        Display title.
 * @property {string} description
 * @property {string | null} city
 * @property {string | null} country
 * @property {string | null} topic
 * @property {boolean} wishlist
 * @property {Place[]} places
 */

/**
 * The feature id in a Takeout place URL is "0x<hi>:0x<lo>". The decimal value
 * of <lo> is the cid used in "maps.google.com/?cid=" links.
 *
 * @param {string} url
 * @returns {string | null}
 */
export function cidFromUrl(url) {
  const feature = /!1s0x[0-9a-f]+:(0x[0-9a-f]+)/i.exec(url);
  if (feature) return BigInt(feature[1]).toString();
  const cid = /[?&]cid=(\d+)/.exec(url);
  return cid ? cid[1] : null;
}

/**
 * Keeps only the Takeout "Saved" folder when the selection includes one, so
 * unrelated CSVs elsewhere in a full archive are not picked up.
 *
 * @param {Array<{path: string, text: string}>} files
 */
function selectListFiles(files) {
  const csvs = files.filter((f) => f.path.toLowerCase().endsWith('.csv'));
  const saved = csvs.filter((f) => /(^|\/)saved\//i.test(f.path));
  return saved.length > 0 ? saved : csvs;
}

/**
 * Parses one list file. Returns null when the file is not a Takeout list.
 * Some lists begin with a description and a blank row before the header, so
 * the header is located by content, not by position.
 *
 * @param {string} filename  Path or filename.
 * @param {string} text
 * @returns {ListRecord | null}
 */
export function parseListFile(filename, text) {
  const rows = parseCsv(text);
  const headerAt = rows.findIndex(
    (r) => r.length >= 3 && HEADER.every((h, i) => r[i].trim().toLowerCase() === h),
  );
  if (headerAt === -1) return null;

  const description = rows
    .slice(0, headerAt)
    .map((r) => r[0] ?? '')
    .join('\n')
    .trim();

  /** @type {Place[]} */
  const places = [];
  for (const row of rows.slice(headerAt + 1)) {
    const title = (row[0] ?? '').trim();
    const url = (row[2] ?? '').trim();
    if (!title && !url) continue;
    places.push({ title: title || url, url, cid: cidFromUrl(url) });
  }

  const id = filename.replace(/^.*\//, '').replace(/\.csv$/i, '');
  const info = parseListTitle(id);
  return {
    id,
    title: info.displayTitle,
    description,
    city: info.city,
    country: info.country,
    topic: info.topic,
    wishlist: info.wishlist,
    places,
  };
}

/**
 * @param {Array<{path: string, text: string}>} files
 * @returns {ListRecord[]}
 */
export function importFiles(files) {
  /** @type {ListRecord[]} */
  const records = [];
  for (const file of selectListFiles(files)) {
    const record = parseListFile(file.path, file.text);
    if (record) records.push(record);
  }
  return records;
}
