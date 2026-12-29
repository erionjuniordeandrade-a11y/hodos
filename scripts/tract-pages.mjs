import {teachingFor} from './tract-teaching.mjs';
import {SITE_ORIGIN, extractSingleElement, rootAbsoluteMarkup} from './lesson-pages.mjs';
import {withCurrent} from './site-shell.mjs';
import {TESTING_MODES} from '../viewer/testing_protocol_data.js';
import {TRACT_GROUPS, tractAtlasURL, tractSlug} from './tract-data-projection.mjs';

const author = {
  '@type': 'Person',
  '@id': SITE_ORIGIN + '/#erion',
  name: 'Dr. Erion de Andrade',
  url: 'https://www.dreriondeandrade.com.br/',
};
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const json = value => JSON.stringify(value).replace(/[<>&]/g, char => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026',
})[char]);
const link = (url, label, className) => '<a href="' + escape(url) + '"' +
  (className ? ' class="' + className + '"' : '') + '>' + escape(label) + '</a>';
const list = (items, render, className) => '<ul' + (className ? ' class="' + className + '"' : '') + '>' +
  items.map(item => '<li>' + render(item) + '</li>').join('') + '</ul>';

const notice = '<p class="lesson-draft-notice">Educational draft, not a clinical tool. ' +
  'Group HCP1065 reference anatomy, not patient-specific localization. Awaiting independent clinical review.</p>';
const credit = '<p class="tract-credit">HCP1065 population-average tractography · ' +
  link('https://doi.org/10.1038/s41467-022-32595-4', 'Yeh 2022') + ' · ' +
  link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0') + ' · ' +
  link('/atlas-sources', 'Sources and use terms') + '</p>';

export function tractHasEvidence(tract) {
  return teachingFor(tract.id).length > 0 || [tract.connections, tract.functions, tract.deficits, tract.monitoring, tract.models,
    tract.lesions, tract.protocols].some(items => items.length);
}

const SAMPLE_FIDELITY_NOTES = Object.freeze({
  EMC: 'Atlas sample note: in this HCP1065 sample, the bundle lands across parietal (7AL, 7PC, VIP) and insular-opercular cortex rather than isolating a classical temporal-frontal extreme capsule trajectory.',
  AC: 'Atlas sample note: in this HCP1065 sample, most shipped streamlines terminate posteriorly (behind MNI y = -60) rather than isolating the compact temporal-stem anterior commissure.',
  AR: 'Atlas sample note: in this HCP1065 sample, the acoustic radiation streamlines are sparse and may not represent the full medial geniculate to Heschl gyrus trajectory.',
});

function page({title, description, path, types, header, footer, body, noindex = false}) {
  const url = SITE_ORIGIN + path;
  const pageTitle = title + ' · Hodos';
  const metadata = {
    '@context': 'https://schema.org',
    '@type': types,
    name: title,
    description, url, author, inLanguage: 'en', isAccessibleForFree: true,
  };
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    (noindex ? '<meta name="robots" content="noindex">' : '') +
    '<title>' + escape(pageTitle) + '</title><meta name="description" content="' + escape(description) + '">' +
    '<meta name="author" content="' + escape(author.name) + '">' +
    '<link rel="canonical" href="' + escape(url) + '"><link rel="icon" href="/brand/hodos-favicon.svg">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Hodos">' +
    '<meta property="og:title" content="' + escape(pageTitle) + '">' +
    '<meta property="og:description" content="' + escape(description) + '">' +
    '<meta property="og:url" content="' + escape(url) + '">' +
    '<meta property="og:image" content="' + SITE_ORIGIN + '/brand/hodos-og.png">' +
    ['tokens', 'hodos', 'lesson-page', 'tract-page'].map(name =>
      '<link rel="stylesheet" href="/' + name + '.css">').join('') +
    '<script type="application/ld+json">' + json(metadata) + '</script></head><body>' +
    '<a class="skip-link" href="#tractMain">Skip to content</a>' + header +
    '<main id="tractMain" class="prose tract-page">' + body + '</main>' + footer + '</body></html>\n';
}

function breadcrumbs(tract) {
  const current = '<span aria-current="page">' + escape(tract?.title ?? 'Tracts') + '</span>';
  const items = tract ? [link('/', 'Home'), link('/tracts', 'Tracts'), current] : [link('/', 'Home'), current];
  return '<nav class="breadcrumbs" aria-label="Breadcrumb">' +
    '<ol>' + items.map(item => '<li>' + item + '</li>').join('') + '</ol></nav>';
}

function section(title, body) {
  return body ? '<section class="tract-section"><h2>' + title + '</h2>' + body + '</section>' : '';
}

function quote({target, quote, section, subject}) {
  return '<figure class="tract-quote"><blockquote>' + escape(quote) + '</blockquote>' +
    '<figcaption>' + escape(subject) + ' → ' + escape(target) + ' · Author\'s teaching notes, ' +
    escape(section) + '</figcaption></figure>';
}

function lesionQuote({target, quote, subject, side, scope, sourceSection, sources}) {
  const source = ['Author\'s teaching notes', sourceSection].filter(Boolean).join(' · ');
  const context = [subject, target, side === 'L' ? 'Left' : side === 'R' ? 'Right' : '', scope]
    .filter(Boolean).join(' · ');
  return '<figure class="tract-quote"><blockquote>' + escape(quote) + '</blockquote><figcaption>' +
    escape(context) + ' · ' + escape(source) + (sources.length ? '<br>' + sources.map(({pmid, citation}) =>
      link('https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/', citation || 'PMID ' + pmid)).join('<br>') : '') +
    '</figcaption></figure>';
}

function testingSources(sources) {
  return sources.map(source => link(source.url, source.title)).join(' · ');
}

function task({name, timing, carrierPhrase, caveat, sources}) {
  return '<strong>' + escape(name) + '</strong> · ' + escape(timing) + '<p>' +
    escape(carrierPhrase) + '</p><p>' + escape(caveat) + '</p>' +
    '<p class="tract-source">' + testingSources(sources) + '</p>';
}

const hemiName = {L: 'Left hemisphere', R: 'Right hemisphere', both: 'Left and right hemispheres'};
const modeNames = new Map(TESTING_MODES.map(({id, label}) => [id, label]));
const testingGuideURL = protocol => '/testing' +
  (protocol ? '?target=' + encodeURIComponent(protocol.id) : '') + '#lookupSection';
function protocol(protocol) {
  const modes = [protocol.mode, ...protocol.secondaryModes].map(id => modeNames.get(id));
  const field = (label, value) => '<h4>' + label + '</h4><p>' + escape(value) + '</p>';
  const tasks = (label, items, empty) => '<h4>' + label + '</h4>' +
    (items.length ? list(items, task, 'tract-tasks') : '<p>' + empty + '</p>');
  return '<article class="tract-protocol"><h3>' + escape(protocol.name) + '</h3><p class="tract-source">' +
    escape([hemiName[protocol.hemi], protocol.families.join(', '), ...modes].join(' · ')) + '</p>' +
    tasks('Mapping tasks', protocol.mappingTasks, 'No mapping tasks listed in this protocol.') +
    tasks('Monitoring tasks', protocol.monitoringTasks, 'No monitoring tasks listed in this protocol.') +
    field('Execution', protocol.execution) + field('Error or warning signature', protocol.errorSignature) +
    field('Blind spot', protocol.blindSpot) + '<p class="tract-source">' + testingSources(protocol.sources) + '</p>' +
    '<p>' + link(testingGuideURL(protocol), 'Open this protocol in the Testing Guide') + '</p></article>';
}

function actions(tract) {
  const guide = testingGuideURL(tract.protocols.length === 1 ? tract.protocols[0] : null);
  return '<nav class="tract-links" aria-label="Tract tools">' +
    link(tractAtlasURL(tract.bundleIds), 'Open in 3D Atlas', 'lesson-primary-link') +
    link('/labs/lesion-lab', 'Lesion Lab') + link(guide, 'Testing Guide') +
    link('/labs/awake-sim', 'Awake Mapping Simulator') + '</nav>';
}

const groupDec = group => group === 'Association' ? 'association'
  : group === 'Projection & Limbic' ? 'projection'
  : group === 'Commissural & Cerebellar' ? 'commissural' : '';
const decAttr = group => { const dec = groupDec(group); return dec ? ' data-dec="' + dec + '"' : ''; };

function tractPlateFigure(tract, plate) {
  if (!plate) return '';
  const src = `/media/tracts/${plate.file}?v=${plate.sha}`;
  const alt = `${tract.title} (${plate.bundles.join(', ')}) in direction-encoded colour inside translucent glass cortex, ${plate.view.toLowerCase()}.`;
  return '<figure class="tract-plate">' +
    '<div class="tract-plate-frame"><img src="' + escape(src) + '" alt="' + escape(alt) + '" width="900" height="600" decoding="async"></div>' +
    '<figcaption><strong>' + escape(plate.view) + '</strong> · HCP1065 ' +
    plate.bundles.map(id => '<code>' + escape(id) + '</code>').join(' ') +
    ' in direction-encoded colour (red left to right, green front to back, blue up to down) inside glass cortex. Group reference template, not patient-specific localization.</figcaption></figure>';
}

function studyNote({text, pmids}) {
  return '<p>' + escape(text) + '</p><p class="tract-source">' +
    pmids.map(id => link('https://pubmed.ncbi.nlm.nih.gov/' + id + '/', 'PMID ' + id)).join(' · ') + '</p>';
}

function tractBody(tract, plate) {
  const hasEvidence = tractHasEvidence(tract);
  const fidelityNote = SAMPLE_FIDELITY_NOTES[tract.id]
    ? '<p class="tract-fidelity-note">' + escape(SAMPLE_FIDELITY_NOTES[tract.id]) + '</p>'
    : '';
  const rail = '<aside class="tract-rail">' +
    '<p class="tract-meta"' + decAttr(tract.group) + '><span class="tract-code"' + decAttr(tract.group) + '>' + escape(tract.id) + '</span> ' + escape(tract.group) + '</p>' +
    '<h1>' + escape(tract.title) + '</h1>' +
    '<p class="tract-meta tract-bundles"><span>HCP1065 bundles</span> ' +
    tract.bundleIds.map(id => '<code>' + escape(id) + '</code>').join(' ') + '</p>' +
    actions(tract) + notice + '</aside>';
  const normQuote = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const lesionQuotes = new Set(tract.lesions.map(item => normQuote(item.quote)));
  const uniqueDeficits = tract.deficits.filter(item => !lesionQuotes.has(normQuote(item.quote)));
  const content = '<div class="tract-content">' + tractPlateFigure(tract, plate) + fidelityNote +
    (hasEvidence ? '' : '<p class="tract-empty">No quoted teaching-series evidence in current draft.</p>') +
    section('What to look for', teachingFor(tract.id).map(studyNote).join('')) +
    section('Mapping and monitoring examples', tract.protocols.map(protocol).join('')) +
    section('Reported Deficits &amp; Clinical Consequences', tract.lesions.map(lesionQuote).join('') +
      uniqueDeficits.map(quote).join('')) +
    section('Anatomical Connections &amp; Networks', tract.connections.map(quote).join('')) +
    section('Functions', tract.functions.map(quote).join('')) +
    section('Intraoperative Tests &amp; Monitoring in the Teaching Series', tract.monitoring.map(quote).join('')) +
    section('Competing &amp; Contested Models', tract.models.map(quote).join('')) +
    section('Related Guided Lessons', tract.lessons.length ? list(tract.lessons, lesson =>
      link('/lessons/' + lesson.id, lesson.title) + ' · ' +
      link('/atlas?lesson=' + lesson.id, 'Open in atlas'), 'tract-lessons') : '') + credit + '</div>';
  return breadcrumbs(tract) + '<div class="tract-layout">' + rail + content + '</div>';
}

function tractCard(tract, plate) {
  const tags = [...new Set(tract.deficits.map(note => note.target))].slice(0, 3);
  const thumb = plate
    ? '<a class="tract-thumb" href="/tracts/' + escape(tract.slug) + '" tabindex="-1" aria-hidden="true"><img src="' +
      escape(`/media/tracts/${plate.file}?v=${plate.sha}`) + '" alt="" width="900" height="600" loading="lazy" decoding="async"></a>'
    : '';
  return thumb + '<div class="tract-card-head"><h3>' + link('/tracts/' + tract.slug, tract.title) + '</h3>' +
    '<span class="tract-code"' + decAttr(tract.group) + '>' + escape(tract.id) + '</span></div>' +
    (tags.length ? list(tags, escape, 'tract-tags') : '');
}

function indexBody(tracts, plates) {
  const bundleCount = tracts.reduce((n, t) => n + t.bundleIds.length, 0);
  const protocolCount = new Set(tracts.flatMap(t => t.protocols.map(p => p.id))).size;
  return breadcrumbs() +
    '<header class="tract-masthead">' +
    '<div class="tract-masthead-copy"><p class="tract-kicker">HCP1065 WHITE-MATTER REFERENCE ATLAS</p><h1>Tracts</h1>' +
    '<p class="tract-lede">Every sampled white-matter family in Hodos: anatomical plates, bundle IDs, intraoperative DES mapping protocols, quoted clinical deficits, and direct 3D atlas launch.</p></div>' +
    '<dl class="tract-stats"><div><dt>' + tracts.length + '</dt><dd>tract families</dd></div>' +
    '<div><dt>' + bundleCount + '</dt><dd>HCP1065 bundles</dd></div>' +
    '<div><dt>' + protocolCount + '</dt><dd>protocols</dd></div></dl></header>' +
    notice +
    '<nav class="tract-links tract-cat-nav" aria-label="Tract categories">' +
    TRACT_GROUPS.map(group => '<a href="#' + tractSlug(group) + '"' + decAttr(group) + '>' + escape(group) + '</a>').join('') + '</nav>' +
    TRACT_GROUPS.map(group => '<section class="tract-section" id="' + tractSlug(group) + '"' + decAttr(group) + '>' +
      '<h2>' + escape(group) + '</h2>' +
      list(tracts.filter(tract => tract.group === group), tract => tractCard(tract, plates[tract.slug]), 'tract-grid') + '</section>').join('') + credit;
}

export function generateTractPages({tracts, headerSourceHTML, footerSourceHTML, plates = {}}) {
  const header = rootAbsoluteMarkup(withCurrent(extractSingleElement(headerSourceHTML, 'header', 'atlas-sources header'), 'tracts'));
  const footer = rootAbsoluteMarkup(extractSingleElement(footerSourceHTML, 'footer', 'case-conference footer', 'source-footer'));
  const pages = new Map([['tracts.html', page({
    title: 'Tracts', description: 'Browse HCP1065 white matter tracts and Hodos teaching references.',
    path: '/tracts', types: 'CollectionPage', header, footer, body: indexBody(tracts, plates),
  })]]);
  for (const tract of tracts) {
    const name = 'tracts/' + tract.slug;
    if (pages.has(name + '.html')) throw Error('Duplicate tract page: ' + name);
    pages.set(name + '.html', page({
      title: tract.title,
      description: tract.title + ' (' + tract.id + ') in the Hodos HCP1065 reference atlas.',
      path: '/' + name, types: ['MedicalWebPage', 'LearningResource'], header, footer, body: tractBody(tract, plates[tract.slug]),
      noindex: !tractHasEvidence(tract),
    }));
  }
  return pages;
}
