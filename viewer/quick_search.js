import {QUICK_SEARCH_KINDS, matchQuickSearch, prepareSearchIndex, quickSearchAtlasURL} from './quick_search_match.js';

const byId = id => document.getElementById(id);
const home = byId('quickSurgicalLookup');
const atlas = byId('anatomySearch');

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function resultRow(hit, inAtlas) {
  const row = element('li');
  const title = hit.id && (hit.k === 'tract' || hit.k === 'parcel') ? hit.id + ' · ' + hit.t : hit.t;
  const reference = element('a', title);
  reference.href = hit.u;
  const description = element('div', '', 'quick-result-label');
  description.append(reference);
  if (hit.context) description.append(element('small', hit.context));
  if (hit.related?.length) {
    const related = element('small', 'Related tract sheets ');
    hit.related.forEach(({id, title, url}, index) => {
      const link = element('a', id);
      link.href = url;
      link.setAttribute('aria-label', title + ' tract sheet');
      related.append(index ? ' · ' : '', link);
    });
    description.append(related);
  }
  row.append(description);

  const url = quickSearchAtlasURL(hit);
  if (inAtlas && url) {
    const select = element('button', 'Show in atlas');
    select.type = 'button';
    select.setAttribute('aria-label', 'Show ' + title + ' in atlas');
    select.addEventListener('click', () => {
      // An atlas listener can handle the hit in place and cancel the URL fallback.
      const unhandled = select.dispatchEvent(new CustomEvent('hodos:quick-select', {
        detail: hit, bubbles: true, cancelable: true,
      }));
      if (unhandled) location.assign(url);
    });
    row.append(select);
  } else if (hit.k === 'lesson') {
    const open = element('a', 'Open in atlas', 'quick-result-action');
    open.href = url;
    open.setAttribute('aria-label', 'Open ' + title + ' in atlas');
    row.append(open);
  }
  return row;
}

function renderHits(hits, container, inAtlas) {
  const groups = new Map();
  for (const hit of hits) {
    if (!groups.has(hit.k)) groups.set(hit.k, []);
    groups.get(hit.k).push(hit);
  }
  const fragment = document.createDocumentFragment();
  for (const [kind, matches] of groups) {
    const section = element('section', '', 'quick-result-group');
    const list = element('ul');
    list.append(...matches.map(hit => resultRow(hit, inAtlas)));
    section.append(element('h3', QUICK_SEARCH_KINDS[kind]), list);
    fragment.append(section);
  }
  container.replaceChildren(fragment);
}

function mountLookup({input, panel, results, status}) {
  let index;
  let failed = false;
  const render = () => {
    const query = input.value.trim();
    results.hidden = !query;
    status.hidden = !query;
    if (!query) {
      status.textContent = '';
      results.replaceChildren();
      return;
    }
    const hits = index ? matchQuickSearch(index, query) : [];
    renderHits(hits, results, Boolean(atlas));
    if (atlas) {
      panel.dataset.quickHits = String(hits.length);
      const anatomyStatus = byId('anatomySearchStatus');
      const anatomyResults = byId('anatomyResults');
      if (anatomyStatus && anatomyResults) {
        anatomyStatus.hidden = hits.length > 0 && anatomyResults.childElementCount === 0;
      }
    }
    status.textContent = failed ? 'Quick lookup unavailable. Browse all tract sheets.' :
      !index ? 'Loading quick lookup…' :
      hits[0]?.suggested ? 'Similar spellings. Check the structure before opening.' :
      hits.length ? hits.length + (hits.length === 1 ? ' quick match' : ' quick matches') : 'No quick matches.';
  };

  input.addEventListener('input', render);
  if (home) {
    for (const button of panel.querySelectorAll('[data-quick-query]')) {
      button.addEventListener('click', () => {
        input.value = button.dataset.quickQuery;
        render();
        input.focus();
      });
    }
  }
  if (atlas) {
    const find = byId('openAnatomySearch');
    function showSearch(open) {
      panel.hidden = !open;
      find.setAttribute('aria-expanded', String(open));
      (open ? input : find).focus();
    }
    // Own the toggle even while the native atlas script is still loading.
    find.addEventListener('click', event => {
      event.stopImmediatePropagation();
      showSearch(panel.hidden);
    }, {capture: true});
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      showSearch(false);
    });
    byId('clearAnatomySearch').addEventListener('click', () => {
      input.value = '';
      render();
      input.focus();
    });
    // The native pathway picker also exposes its own clear control.
    byId('pathwayStatus').addEventListener('click', event => {
      if (event.target.id === 'pathwayFilterClear') render();
    });
  }

  // Fetch eagerly and keep the normalized index in this page for all subsequent input.
  fetch(new URL('./search-index.json', import.meta.url))
    .then(response => {
      if (!response.ok) throw Error('Hodos search index: ' + response.status);
      return response.json();
    })
    .then(entries => {
      index = prepareSearchIndex(entries);
      render();
    })
    .catch(() => {
      failed = true;
      render();
    });
  render();
}

if (home || atlas) mountLookup({
  input: byId(atlas ? 'pathwayFilter' : 'quickLookupInput'),
  panel: atlas || home,
  results: byId('quickSearchResults'),
  status: byId('quickSearchStatus'),
});
