// The one shared site shell: canonical interface names, the header and the footer link set.
// GLOSSARY.md ("Canonical interface names") is the human reference; tests/js/site_shell.test.js
// fails when a page, this module and the glossary disagree. Pages carry a literal copy of the
// header (static HTML, no runtime include) written by scripts/sync-site-shell.mjs.

export const DRAFT_BADGE={label:'Educational draft',href:'./atlas-sources.html#draft'};

// The four modes, in header order. `href` uses the source (viewer/) spelling; the exporter rewrites
// it to the clean public route the same way it does for every other link.
export const SITE_NAV=Object.freeze([
  {key:'lessons',label:'Lessons',href:'./lessons'},
  {key:'atlas',label:'Atlas',href:'./atlas.html'},
  {key:'tracts',label:'Tracts',href:'./tracts.html'},
  {key:'practice',label:'Practice',href:'./practice.html'},
]);
export const SOURCES_LINK={key:'sources',label:'Sources',href:'./atlas-sources.html'};

// One row per practice tool. `duration` is stated only where the tool itself states one.
export const PRACTICE_TOOLS=Object.freeze([
  {key:'lesion-lab',name:'Lesion Lab',href:'./labs/lesion-lab.html',purpose:'Place a lesion sphere in group-average white matter and read which sampled bundles it cuts.',duration:null},
  {key:'awake-sim',name:'Awake Mapping Simulator',href:'./labs/awake-sim.html',purpose:'Interpret fictional mapping responses across four anatomies, each with low-grade, high-grade and redo variants.',duration:null},
  {key:'testing',name:'Testing Guide',href:'./testing.html',purpose:'Match tracts and cortical territories to mapping tasks and continuous monitoring.',duration:null},
  {key:'drills',name:'90-Second Puzzles',href:'./labs/drills.html',purpose:'Timed fictional scenarios on the reference brain.',duration:'90 seconds each'},
  {key:'case-conference',name:'Case Conference',href:'./case-conference.html',purpose:'Commit to an anatomical interpretation of a fictional glioma case, then compare it with the debrief.',duration:null},
  {key:'mips',name:'MIPS Corridors',href:'./mips.html',purpose:'Compare two illustrative access corridors to one fictional deep target.',duration:null},
  {key:'connections',name:'Connections',href:'./connections.html',purpose:'Explore published anatomical and functional relationships and open each study.',duration:null},
]);

// Every page and the header item that marks it. Pages not listed (the landing page, the 404) mark none.
export const PAGE_CURRENT=Object.freeze({
  'atlas.html':'atlas',
  'atlas-sources.html':'sources',
  'practice.html':'practice',
  'testing.html':'practice',
  'case-conference.html':'practice',
  'mips.html':'practice',
  'connections.html':'practice',
  'labs/lesion-lab.html':'practice',
  'labs/awake-sim.html':'practice',
  'labs/drills.html':'practice',
});

// Names that must never appear in interface text again; the sweep in the shell test uses this list.
export const RETIRED_LABELS=Object.freeze([
  'Atlas &amp; lessons','Atlas & lessons','Lesion &amp; testing','Lesion & testing','NETWORKS &amp; TRACTS',
  '90-Sec Puzzles','90-Sec Surgical Puzzles','90-Second Surgical Puzzles','Awake Mapping Sim','Awake Sim',
  'Monitoring vs mapping · Hodos','2D Testing Map','3D Lesion Lab','Awake Testing Guide','Lesion and testing views',
]);

const BRAND_MARK='<svg class="brand-mark" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true" focusable="false"><path d="M10 46 C 24 44, 30 30, 40 24 S 54 16, 56 14" fill="none" stroke-width="4" stroke-linecap="round"/><path class="f" d="M8 40 C 22 40, 28 26, 38 20 S 50 12, 54 10" fill="none" stroke-width="3" stroke-linecap="round"/><path class="f" d="M12 52 C 26 50, 34 36, 44 30 S 56 22, 58 20" fill="none" stroke-width="3" stroke-linecap="round"/><circle class="n" cx="10" cy="46" r="5"/><circle class="n" cx="40" cy="24" r="5"/><circle class="d" cx="56" cy="14" r="5"/></svg>';

const link=({key,label,href},current,className='')=>
  `<a${className?` class="${className}"`:''} href="${href}" data-site-nav="${key}"${key===current?' aria-current="page"':''}>${label}</a>`;

// Wordmark, draft badge, then (inside one popover so a phone can fold it behind a Menu button) the
// four modes and Sources. Desktop CSS shows the popover inline; below 761 px it is a menu.
export function siteHeaderHTML(current=null){
  return `<header class="studio-header"><a class="brand" href="./index.html" title="Brain networks and white matter tracts for intra-axial surgery">${BRAND_MARK}<span class="brand-name">Hodos</span></a>`+
    `<a class="draft-badge" href="${DRAFT_BADGE.href}">${DRAFT_BADGE.label}</a>`+
    `<button type="button" class="menu-button" popovertarget="siteMenu" aria-label="Site menu">Menu</button>`+
    `<div id="siteMenu" class="site-menu" popover><nav aria-label="Site">${SITE_NAV.map(item=>link(item,current)).join('')}</nav>${link(SOURCES_LINK,current,'header-sources')}</div></header>`;
}

// Re-mark the current item on a header taken from another page (lesson pages, tract pages, the 404).
export function withCurrent(headerHTML,current){
  let html=headerHTML.replaceAll(' aria-current="page"','');
  if(current){
    const marker=`data-site-nav="${current}"`;
    if(!html.includes(marker))throw Error(`Header has no item ${current}`);
    html=html.replace(marker,`${marker} aria-current="page"`);
  }
  return html;
}

export const HEADER_PATTERN=/<header class="studio-header">[\s\S]*?<\/header>/;

// The shared footer's list of destinations, in one fixed order. Every page that carries the
// source footer lists exactly these, so the awake simulator drawer and the landing page agree.
export const FOOTER_DESTINATIONS=Object.freeze([
  {label:'Lessons',href:'./lessons'},
  {label:'Atlas',href:'./atlas.html'},
  {label:'Tracts',href:'./tracts.html'},
  {label:'Practice',href:'./practice.html'},
  ...PRACTICE_TOOLS.map(({name,href})=>({label:name,href})),
]);

export function footerDestinationsHTML(){
  return FOOTER_DESTINATIONS.map(({label,href})=>`<p><a href="${href}">${label}</a></p>`).join('');
}
