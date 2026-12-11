import { importFiles } from './importer.js';
import { filterLists, groupMatches } from './group.js';

/**
 * @typedef {import('./importer.js').ListRecord} ListRecord
 * @typedef {import('./group.js').Match} Match
 */

const state = {
  /** @type {ListRecord[]} */
  lists: [],
  query: '',
  topic: '',
  /** @type {'city' | 'topic' | 'none'} */
  groupBy: 'city',
};

const $ = (id) => document.getElementById(id);

/**
 * Builds DOM nodes without innerHTML: list titles and place names come from
 * the user's files and are rendered as text only.
 */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') el.className = value;
    else if (value !== undefined && value !== false) el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

function isHttpUrl(url) {
  return /^https?:\/\//i.test(url);
}

/** @param {Match} match */
function renderList({ list, places, placeMatch }) {
  const count = placeMatch ? `${places.length} of ${list.places.length}` : plural(list.places.length, 'place');
  const summary = h(
    'summary',
    {},
    h('span', { class: 'title' }, list.title),
    list.topic && h('span', { class: 'chip' }, list.topic),
    list.wishlist && h('span', { class: 'chip' }, 'wishlist'),
    h('span', { class: 'num' }, count),
  );
  const items = places.map((p) =>
    h(
      'li',
      {},
      isHttpUrl(p.url) ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.title) : p.title,
    ),
  );
  return h(
    'details',
    { class: 'list', open: placeMatch },
    summary,
    list.description && h('p', { class: 'description' }, list.description),
    h('ul', {}, items),
  );
}

function render() {
  const matches = filterLists(state.lists, { query: state.query, topic: state.topic });
  const groups = groupMatches(matches, state.groupBy);
  const placeTotal = matches.reduce((n, m) => n + m.places.length, 0);

  $('summary').textContent =
    matches.length === state.lists.length && !state.query && !state.topic
      ? `${plural(state.lists.length, 'list')}, ${plural(placeTotal, 'place')}`
      : `${plural(matches.length, 'list')} of ${state.lists.length}`;

  const results = $('results');
  results.replaceChildren();
  if (matches.length === 0) {
    results.append(h('p', { class: 'empty' }, 'No lists match.'));
    return;
  }
  for (const group of groups) {
    const lists = group.matches.length;
    results.append(
      h(
        'section',
        { class: group.fallback ? 'group fallback' : 'group' },
        state.groupBy === 'none'
          ? null
          : h(
              'h2',
              {},
              group.label,
              group.sublabel && h('span', { class: 'sub' }, group.sublabel),
              h('span', { class: 'count' }, plural(lists, 'list')),
            ),
        group.matches.map(renderList),
      ),
    );
  }
}

function renderTopicOptions() {
  const select = $('topic');
  const topics = [...new Set(state.lists.map((l) => l.topic).filter(Boolean))].sort();
  select.replaceChildren(h('option', { value: '' }, 'All topics'), ...topics.map((t) => h('option', { value: t }, t)));
  select.value = '';
  state.topic = '';
}

function setLists(lists, sourceLabel) {
  state.lists = lists;
  $('viewer').hidden = lists.length === 0;
  if (lists.length === 0) {
    $('status').textContent = `No Takeout lists found in ${sourceLabel}. Expected CSVs with Title, Note, URL columns.`;
    return;
  }
  const places = lists.reduce((n, l) => n + l.places.length, 0);
  $('status').textContent = `Loaded ${plural(lists.length, 'list')} (${plural(places, 'place')}) from ${sourceLabel}.`;
  renderTopicOptions();
  render();
}

/** @param {Array<{file: File, path: string}>} entries */
async function loadEntries(entries, sourceLabel) {
  // Only CSVs are read; a full Takeout archive can hold hundreds of MB of photos.
  const csvs = entries.filter((e) => e.path.toLowerCase().endsWith('.csv'));
  const files = await Promise.all(csvs.map(async (e) => ({ path: e.path, text: await e.file.text() })));
  setLists(importFiles(files), sourceLabel);
}

/** Collects files from a drop, descending into dropped folders. */
async function entriesFromDrop(dataTransfer) {
  // Entries must be read synchronously, before the first await in the handler.
  const roots = [...dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (roots.length === 0) return [...dataTransfer.files].map((file) => ({ file, path: file.name }));

  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      out.push({ file, path: entry.fullPath.replace(/^\//, '') });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        for (const child of batch) await walk(child);
      } while (batch.length > 0);
    }
  };
  for (const root of roots) await walk(root);
  return out;
}

async function loadSample() {
  const base = 'sample/Saved/';
  const names = await (await fetch('sample/manifest.json')).json();
  const files = await Promise.all(
    names.map(async (name) => ({ path: base + name, text: await (await fetch(base + encodeURIComponent(name))).text() })),
  );
  setLists(importFiles(files), 'sample data');
}

function wire() {
  $('pick-folder').addEventListener('change', (e) => {
    const files = [...e.target.files];
    const root = files[0]?.webkitRelativePath.split('/')[0] ?? 'folder';
    loadEntries(files.map((file) => ({ file, path: file.webkitRelativePath || file.name })), root);
  });
  $('pick-files').addEventListener('change', (e) => {
    const files = [...e.target.files];
    loadEntries(files.map((file) => ({ file, path: file.name })), `${plural(files.length, 'file')}`);
  });
  $('load-sample').addEventListener('click', () => {
    loadSample().catch((err) => {
      $('status').textContent = `Could not load sample data: ${err.message}. Serve the project over HTTP (npm start).`;
    });
  });

  const zone = $('dropzone');
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    entriesFromDrop(e.dataTransfer)
      .then((entries) => loadEntries(entries, 'dropped files'))
      .catch((err) => {
        $('status').textContent = `Could not read dropped files: ${err.message}`;
      });
  });

  $('search').addEventListener('input', (e) => {
    state.query = e.target.value;
    render();
  });
  $('group-by').addEventListener('change', (e) => {
    state.groupBy = e.target.value;
    render();
  });
  $('topic').addEventListener('change', (e) => {
    state.topic = e.target.value;
    render();
  });
}

wire();

// "?sample" opens the page with the bundled sample data already loaded.
if (new URLSearchParams(location.search).has('sample')) $('load-sample').click();
