export const QUICK_SEARCH_KINDS = Object.freeze({
  tract: 'Tract',
  deficit: 'Deficit',
  parcel: 'Parcel',
  lesson: 'Lesson',
  practice: 'Practice',
  topic: 'Surgical topics',
});

export function normalizeQuickSearch(text) {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function referenceURL(hit) {
  if (hit.k === 'tract') return '/tracts/' + hit.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (hit.k === 'parcel' && Number.isInteger(hit.p)) return '/atlas?area=' + hit.p;
  if (hit.k === 'lesson') return '/lessons/' + hit.id;
  return hit.u;
}

export function prepareSearchIndex(entries) {
  const byId = new Map(entries.filter(hit => hit.k === 'tract' || hit.k === 'lesson').map(hit => [hit.id, hit]));
  return entries.map(entry => {
    const related = (entry.v ?? []).map(id => byId.get(id)).filter(Boolean)
      .map(tract => ({id: tract.id, title: tract.t, url: referenceURL(tract)}));
    const target = byId.get(entry.r);
    const hit = target ? {
      ...entry,
      u: referenceURL(target),
      b: target.b,
      a: quickSearchAtlasURL(target),
      context: target.k === 'tract' ? target.id + ' · ' + target.t : target.t,
      related,
    } : {...entry, u: referenceURL(entry)};
    return {
      hit,
      labels: [entry.id, entry.t, ...(entry.b ?? []), ...(entry.s ?? [])].filter(Boolean).map(normalizeQuickSearch),
      keywords: (entry.q ?? []).map(normalizeQuickSearch),
    };
  });
}

function score({labels, keywords}, query) {
  if (labels.includes(query)) return 4;
  if (labels.some(label => label.startsWith(query))) return 3;
  if (keywords.some(keyword => (' ' + keyword).includes(' ' + query))) return 2;
  if (labels.some(label => label.includes(query)) || keywords.some(keyword => keyword.includes(query))) return 1;
  return 0;
}

// Only correct a single edit in long words after an exact lookup returned nothing.
// Never infer laterality or approximate a short anatomical code.
function closeWord(word, query) {
  if (Math.abs(word.length - query.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === query[i]) i++;
  if (word.length === query.length) {
    return word.slice(i+1) === query.slice(i+1) ||
      (word[i] === query[i+1] && word[i+1] === query[i] && word.slice(i+2) === query.slice(i+2));
  }
  return word.length > query.length ? word.slice(i+1) === query.slice(i) : word.slice(i) === query.slice(i+1);
}

export function matchQuickSearch(index, value) {
  const query = normalizeQuickSearch(value.slice(0, 160));
  if (!query) return [];
  const hits = index.map(entry => ({hit: entry.hit, score: score(entry, query)}))
    .filter(result => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(result => result.hit);
  if (hits.length || !/^[a-z]{7,30}$/.test(query)) return hits;
  return index.filter(({labels}) => labels.some(label => label.split(' ').some(word => closeWord(word, query))))
    .slice(0, 4).map(({hit}) => ({...hit, suggested:true}));
}

export function quickSearchAtlasURL(hit) {
  if (hit.a) return hit.a;
  if (hit.k === 'lesson') return '/atlas?lesson=' + hit.id;
  if (hit.b?.length) return '/atlas?tracts=' + hit.b.join(',') + '&view=cinematic';
  return hit.k === 'parcel' ? referenceURL(hit) : null;
}
