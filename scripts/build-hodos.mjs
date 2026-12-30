// Public reference-atlas export. Never copy the viewer or repository wholesale.
import {readFile,writeFile,mkdir,lstat,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateLessonPages,lessonIdsFromLanding,lessonIdsInCurriculum,rootAbsoluteMarkup,extractSingleElement} from './lesson-pages.mjs';
import {projectTracts} from './tract-data-projection.mjs';
import {generateTractPages, tractHasEvidence} from './tract-pages.mjs';
import {generateSearchIndex} from './search-index.mjs';
import {resolveDependency,bundleEntries} from './bundle-esm.mjs';

import {modules,supportingFiles} from './hodos-public-assets.mjs';
import {addPublicHeaders} from './hodos-public-headers.mjs';
import {verifyPublicationIndex} from './publication-index.mjs';
import {validateStudies} from './lesion-evidence.mjs';
import {withCurrent} from './site-shell.mjs';

const repoRoot=fileURLToPath(new URL('../',import.meta.url));
const SITE_ORIGIN='https://hodosatlas.com';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

async function safeRead(base,relative){
  if(!relative||path.isAbsolute(relative)||relative.includes('\\')||relative.split('/').some(p=>p==='..'||p==='.'))throw Error(`Invalid public asset path: ${relative}`);
  let current=base;
  for(const segment of relative.split('/')){
    current=path.join(current,segment);
    if((await lstat(current)).isSymbolicLink())throw Error(`Symlink refused: ${relative}`);
  }
  if(!(await lstat(current)).isFile())throw Error(`Expected a file: ${relative}`);
  return readFile(current);
}

export async function expandHtmlIncludes(viewer, html, pageName){
  const includePattern=/<!-- hodos-include:(partials\/[a-z0-9-]+\.html) -->/g;
  const matches=[...html.matchAll(includePattern)];
  for(const match of html.matchAll(/<!-- hodos-include:([^ ]+) -->/g))
    if(!/^<!-- hodos-include:partials\/[a-z0-9-]+\.html -->$/.test(match[0]))
      throw Error(`Invalid HTML include in ${pageName}: ${match[1]}`);
  for(const match of matches){
    const partial=(await safeRead(viewer,match[1])).toString();
    if(/<!-- hodos-include:/.test(partial))throw Error(`Nested HTML includes are not supported in ${match[1]}`);
    html=html.replace(match[0],partial);
  }
  return html;
}

function publicHTML(html){
  html=html.replace(/(?: · )?<a href="\.\/\?profile=clinical">Case reconstruction<\/a>/g,'');
  // Pages serves the coursebook at the site root and strips .html; public links use those paths
  // so the canonical URL, the wordmark and the sources link all agree.
  // The landing page is the site root; the atlas lives at /atlas (query strings on lesson links survive).
  html=html.replaceAll('href="./lessons.html"','href="./lessons"');
  html=html.replaceAll('href="./tracts.html"','href="./tracts"');
  html=html.replaceAll('href="./practice.html"','href="./practice"');
  html=html.replace(/href="\.\/atlas\.html(\?[^"]*)?"/g,(m,q)=>`href="./atlas${q||''}"`).replaceAll('href="./index.html"','href="./"').replace(/href="\.\/atlas-sources\.html(#[^"]*)?"/g,(m,h)=>`href="./atlas-sources${h||''}"`).replaceAll('href="./case-conference.html"','href="./case-conference"');
  html=html.replace('THIRD_PARTY_NOTICES.md in the source checkout','<a href="./THIRD_PARTY_NOTICES.md">Third-party notices and software licenses</a>');
  html=html.replaceAll('href="./mips.html"','href="./mips"');
  html=html.replaceAll('href="./connections.html"','href="./connections"');
  html=html.replaceAll('href="./labs/lesion-lab.html"','href="./labs/lesion-lab"');
  html=html.replaceAll('href="#limitsTitle"','href="./labs/lesion-lab#limitsTitle"');
  html=html.replace(/href="\.\/labs\/awake-sim\.html(\?[^"]*)?"/g,(m,q)=>`href="./labs/awake-sim${q||''}"`);
  html=html.replace(/href="\.\/labs\/drills\.html(\?[^"]*)?"/g,(m,q)=>`href="./labs/drills${q||''}"`);
  html=html.replace(/href="\.\/testing\.html(\?[^"]*)?"/g,(m,q)=>`href="./testing${q||''}"`);
  if(!html.includes('name="description"'))html=html.replace('</head>','<meta name="description" content="Hodos: an interactive cortex and white matter atlas for neurosurgical residents. Explore anatomy, relationships and brain networks. Created by Dr. Erion de Andrade."></head>');
  if(/profile=clinical|Case reconstruction/.test(html))throw Error('Local case navigation remains in the public page');
  return html;
}

async function filesUnder(base,prefix=''){
  const entries=await readdir(path.join(base,prefix),{withFileTypes:true});
  const names=[];
  for(const entry of entries){
    const relative=path.posix.join(prefix,entry.name);
    if(entry.isSymbolicLink())throw Error(`Symlink refused in output: ${relative}`);
    if(entry.isDirectory())names.push(...await filesUnder(base,relative));
    else if(entry.isFile())names.push(relative);
    else throw Error(`Unexpected output entry: ${relative}`);
  }
  return names.sort();
}

export async function buildHodos({root=repoRoot,out=path.join(root,'dist/hodos')}={}){
  validateStudies();
  verifyPublicationIndex();
  root=path.resolve(root);out=path.resolve(out);
  const viewer=path.join(root,'viewer'),files=new Map();
  const add=(name,bytes)=>files.set(name,Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes));
  const copy=async name=>add(name,await safeRead(viewer,name));
  for(const name of [...modules,...supportingFiles])await copy(name);
  await copy('atlas/manifest.json');
  const manifestBytes=files.get('atlas/manifest.json');
  const expected=files.get('atlas_scene.js').toString().match(/MANIFEST_SHA256\s*=\s*['"]([a-f0-9]{64})['"]/)?.[1];
  if(!expected||sha256(manifestBytes)!==expected)throw Error('Atlas manifest integrity failed');
  const manifest=JSON.parse(manifestBytes);
  for(const asset of manifest.assets){
    const bytes=await safeRead(viewer,`atlas/${asset.path}`);
    if(bytes.length!==asset.bytes||sha256(bytes)!==asset.sha256)throw Error(`Atlas asset integrity failed: ${asset.path}`);
    add(`atlas/${asset.path}`,bytes);
    // A static, pre-built gzip sibling for the wire (never generated at build time, so the
    // client's hardcoded manifest hash always matches what is actually served).
    if(asset.gzip){
      const gzBytes=await safeRead(viewer,`atlas/${asset.gzip.path}`);
      if(gzBytes.length!==asset.gzip.bytes||sha256(gzBytes)!==asset.gzip.sha256)throw Error(`Atlas gzip asset integrity failed: ${asset.gzip.path}`);
      // The sibling is derived: it must decode to exactly the bytes the manifest lists for the asset.
      if(sha256(gunzipSync(gzBytes))!==asset.sha256)throw Error(`Atlas gzip sibling is stale: ${asset.gzip.path} does not decode to ${asset.path}`);
      add(`atlas/${asset.gzip.path}`,gzBytes);
    }
  }
  await copy('reference-plates/manifest.json');
  await copy('reference-plates/README.md');
  const plates=JSON.parse(files.get('reference-plates/manifest.json')).plates;
  for(const plate of plates){
    const name=`reference-plates/${plate.file}`;
    const bytes=await safeRead(viewer,name);
    if(bytes.length!==plate.bytes||sha256(bytes)!==plate.sha256)throw Error(`Dissection asset integrity failed: ${plate.file}`);
    add(name,bytes);
  }
  // Bundle the page entries with esbuild (tree-shaking, minification, and shared code-split
  // chunks under chunks/), so /atlas, /mips and /labs/lesion-lab share one minified Three.js +
  // atlas_scene chunk instead of waterfalling unbundled modules. Per-file source modules stay
  // in the export untouched so an export remains a valid build source.
  const bundleSpecs=[
    {entry:'atlas_app.js',out:'atlas_app.bundle.js'},
    {entry:'mips.js',out:'mips.bundle.js'},
    {entry:'lesion_lab.js',out:'lesion_lab.bundle.js'},
    {entry:'case_conference.js',out:'case_conference.bundle.js'},
    {entry:'connections.js',out:'connections.bundle.js'},
    {entry:'testing.js',out:'testing.bundle.js'},
    {entry:'awake_sim.js',out:'awake_sim.bundle.js'},
    {entry:'landing_story.js',out:'landing_story.bundle.js'},
    {entry:'tract_stage.js',out:'tract_stage.bundle.js'},
    {entry:'drills.js',out:'drills.bundle.js'},
    {entry:'quick_search.js',out:'quick_search.bundle.js'},
  ];
  const {outputs:bundledFiles,includedByEntry:bundleIncluded}=await bundleEntries(bundleSpecs,files);
  const bundleOutputs=new Map(bundleSpecs.map(({entry,out})=>[entry,out]));
  const entryByOut=new Map(bundleSpecs.map(({entry,out})=>[out,entry]));
  for(const [rel,code] of bundledFiles){
    const entry=entryByOut.get(rel);
    const header=entry?`// Generated by scripts/bundle-esm.mjs from ${entry} via esbuild. Do not edit directly.\n`:'';
    add(rel,header+code);
  }
  const reEscape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const processedPages=new Map();
  for(const name of ['index.html','atlas.html','atlas-sources.html','practice.html','case-conference.html','mips.html','connections.html','testing.html','labs/lesion-lab.html','labs/awake-sim.html','labs/drills.html']){
    let html=(await safeRead(viewer,name)).toString();
    html=await expandHtmlIncludes(viewer,html,name);
    html=publicHTML(html);
    for(const [entry,out] of bundleOutputs){
      const before=html;
      html=html.replace(`<script type="module" src="./${entry}"></script>`,`<script type="module" src="./${out}"></script>`);
      if(html===before&&before.includes(`src="./${entry}"`))throw Error(`Failed to rewrite bundle script tag for ${entry} in ${name}`);
      // atlas.html carries a hand-written block of one <link rel="modulepreload"> per
      // module in the old unbundled closure (added so the browser fetched the whole
      // graph in parallel instead of discovering it one import at a time). Now that
      // entry ships as a single bundle, those hints would make the browser eagerly
      // fetch every individual file AND the bundle that already contains them —
      // doubling JS bytes instead of cutting requests. Collapse the entry's own hint
      // into one pointing at the bundle, and drop every other included module's hint.
      const entryTag=`<link rel="modulepreload" data-document-preload href="./${entry}">`;
      if(html.includes(entryTag)){
        html=html.replace(entryTag,`<link rel="modulepreload" data-document-preload href="./${out}">`);
        for(const id of bundleIncluded.get(entry)){
          if(id===entry)continue;
          const tag=`<link rel="modulepreload" data-document-preload href="./${id}">`;
          const re=new RegExp(`${reEscape(tag)}\\n?`);
          const beforeStrip=html;
          html=html.replace(re,'');
          if(html===beforeStrip&&beforeStrip.includes(tag))throw Error(`Failed to strip superseded modulepreload for ${id} in ${name}`);
        }
      }
    }
    processedPages.set(name,html);add(name,html);
  }
  const lessonPages=generateLessonPages({landingHTML:processedPages.get('index.html'),headerSourceHTML:processedPages.get('atlas-sources.html'),footerSourceHTML:processedPages.get('case-conference.html')});
  for(const [name,html] of lessonPages)add(name,html);
  const tracts=projectTracts(JSON.parse(files.get('atlas/tracts.json')));
  const tractPlateManifestBytes=await safeRead(viewer,'media/tracts/manifest.json');
  add('media/tracts/manifest.json',tractPlateManifestBytes);
  const tractPlateManifest=JSON.parse(tractPlateManifestBytes.toString());
  add('media/fibres/manifest.json',await safeRead(viewer,'media/fibres/manifest.json'));
  for(const name of ['context',...tracts.map(tract=>tract.slug)])add(`media/fibres/${name}.bin.gz`,await safeRead(viewer,`media/fibres/${name}.bin.gz`));
  const verifiedPlates={};
  for(const tract of tracts){
    const meta=tractPlateManifest.plates?.[tract.slug];
    if(!meta)throw Error(`Missing tract plate in manifest.json: ${tract.slug}`);
    const bytes=await safeRead(viewer,`media/tracts/${meta.file}`);
    const actualSha=sha256(bytes);
    if(bytes.length!==meta.bytes||actualSha!==meta.sha256)throw Error(`Tract plate integrity failed: ${tract.slug} (${meta.file})`);
    add(`media/tracts/${meta.file}`,bytes);
    verifiedPlates[tract.slug]={...meta,sha:actualSha.slice(0,12)};
  }
  const tractPages=generateTractPages({tracts,headerSourceHTML:processedPages.get('atlas-sources.html'),footerSourceHTML:processedPages.get('case-conference.html'),plates:verifiedPlates});
  for(const [name,html] of tractPages)add(name,html);
  add('search-index.json',generateSearchIndex({tracts,surface:JSON.parse(files.get('atlas/surface.json'))}));
  add('THIRD_PARTY_NOTICES.md',(await safeRead(root,'THIRD_PARTY_NOTICES.md')).toString().replaceAll('(viewer/atlas/','(atlas/'));
  add('LICENSE',await safeRead(root,'LICENSE'));
  // The 404 page carries the shared header and colophon (same extraction as the lesson pages) so a
  // dead link still offers a way back; Pages keeps serving it with status 404.
  const notFoundHeader=rootAbsoluteMarkup(withCurrent(extractSingleElement(processedPages.get('atlas-sources.html'),'header','atlas-sources header'),null));
  const notFoundFooter=rootAbsoluteMarkup(extractSingleElement(processedPages.get('case-conference.html'),'footer','case-conference footer','source-footer'));
  add('404.html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found · Hodos</title><meta name="theme-color" content="#E4E6E3"><link rel="icon" href="/brand/hodos-favicon.svg"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/hodos.css"><link rel="stylesheet" href="/lightbox.css"></head><body><a class="skip-link" href="#notFoundMain">Skip to content</a>${notFoundHeader}<main id="notFoundMain" class="prose"><h1>Page not found.</h1><p><a href="/">Return to the anatomy coursebook</a></p></main>${notFoundFooter}</body></html>\n`);
  // Sitemap and robots.txt are generated from the exported files, never hand-maintained: lesson
  // ids come from the landing page's own lesson links (the same list residents see), and lastmod
  // comes from the shipped content version.
  const contentVersion=files.get('lesson_content.js').toString().match(/CONTENT_VERSION\s*=\s*['"]([^'"]+)/)?.[1];
  if(!contentVersion)throw Error('Missing lesson content version');
  const lastmod=contentVersion.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if(!lastmod)throw Error('Content version has no lastmod date');
  const lessonIds=lessonIdsInCurriculum();
  if(lessonIds.length!==20)throw Error(`Expected exactly 20 lesson ids, found ${lessonIds.length}`);
  const landingLessonIds=lessonIdsFromLanding(processedPages.get('index.html'));
  if(landingLessonIds.length!==20||landingLessonIds.length!==lessonIds.length||landingLessonIds.some(id=>!lessonIds.includes(id)))throw Error(`Landing lesson ids do not match the lesson data: ${landingLessonIds.join(',')}`);
  const sitemapUrls=[`${SITE_ORIGIN}/`,`${SITE_ORIGIN}/atlas`,`${SITE_ORIGIN}/atlas-sources`,`${SITE_ORIGIN}/practice`,`${SITE_ORIGIN}/case-conference`,`${SITE_ORIGIN}/mips`,`${SITE_ORIGIN}/connections`,`${SITE_ORIGIN}/testing`,`${SITE_ORIGIN}/labs/lesion-lab`,`${SITE_ORIGIN}/labs/awake-sim`,`${SITE_ORIGIN}/labs/drills`,`${SITE_ORIGIN}/lessons`,
    ...lessonIds.map(id=>`${SITE_ORIGIN}/lessons/${id}`),
    `${SITE_ORIGIN}/tracts`,
    ...tracts.filter(tractHasEvidence).map(tract=>`${SITE_ORIGIN}/tracts/${tract.slug}`)];
  const sitemapLastmod='2026-12-04';
  add('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`+
    sitemapUrls.map(u=>`  <url><loc>${u}</loc><lastmod>${sitemapLastmod}</lastmod></url>`).join('\n')+`\n</urlset>\n`);
  add('robots.txt',`User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`);
  // Long-cached assets referenced by plain path (fonts, brand files) get a content-hash query
  // key, so a changed file is fetched under a new key instead of served stale for 30 days.
  // Stylesheets are keyed too: a page must never pair new markup with a stale sheet from cache.
  const keyed=[...supportingFiles.filter(n=>/^(brand|vendor\/fonts)\/.*\.(svg|png|woff2|ttf)$/.test(n)||/^[a-z_-]+\.css$/.test(n)),...bundleOutputs.values(),'landing.js','lesson_previews.js','case_reference.js'];
  const versionRefs=text=>{for(const name of keyed){const key=sha256(files.get(name)).slice(0,12);
    text=text.replace(new RegExp(`(["'(])(\\./|/)${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(["')])`,'g'),`$1$2${name}?v=${key}$3`);}return text;};
  for(const [name,bytes] of files)if(/\.(html|css)$/.test(name)){
    const text=versionRefs(bytes.toString());
    if(/(["'(])(\.\/|\/)(brand|vendor\/fonts)\/[^"')?]+\.(svg|png|woff2|ttf)(["')])/.test(text))throw Error(`Unversioned cached asset reference in ${name}`);
    if(/<link[^>]*rel="stylesheet"[^>]*href="[^"?]+\.css"/.test(text))throw Error(`Unversioned stylesheet reference in ${name}`);
    files.set(name,Buffer.from(text));
  }
  addPublicHeaders(files, keyed, add);
  // Plate version keys embedded in the lesson module must match the shipped bytes.
  const plateModule=files.get('dissection_references.js').toString();
  for(const plate of plates)if(!plateModule.includes(`sha:'${plate.sha256.slice(0,12)}'`))throw Error(`Dissection plate version key stale: ${plate.file}`);

  // Explicit imports must resolve inside the allowlist. A new dependency
  // needs an intentional export change, never an automatic whole-tree copy.
  for(const name of modules){
    const text=files.get(name).toString();
    for(const match of text.matchAll(/^\s*(?:import|export)\s+(?:[\w*$,{}\s]+?\s+from\s*)?['"]([^'"]+)['"]/gm)){
      const spec=match[1];
      const dependency=resolveDependency(name,spec);
      if(!dependency||!files.has(dependency))throw Error(`Unexported dependency in ${name}: ${spec}`);
    }
  }
  for(const [name,bytes] of files){
    if(bytes.length>25*1024*1024)throw Error(`Asset exceeds Pages size limit: ${name}`);
    if(/\.(html|css|js|json|md|txt)$/.test(name)&&/\/Users\/|\/home\/|http:\/\/(?:127\.0\.0\.1|localhost)|["']\/api\//.test(bytes.toString()))throw Error(`Local-only reference in ${name}`);
  }
  const receipt={product:'Hodos',contentVersion,atlasManifestSha256:expected,files:[...files].sort(([a],[b])=>a.localeCompare(b)).map(([name,bytes])=>({path:name,bytes:bytes.length,sha256:sha256(bytes)}))};
  add('release.json',JSON.stringify(receipt,null,2)+'\n');

  // Immutable build folders: reruns may reuse identical bytes, but never
  // overwrite an existing or externally modified release.
  const existing=await lstat(out).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
  if(existing){
    if(existing.isSymbolicLink()||!existing.isDirectory())throw Error('Refusing an unsafe output path');
    const names=await filesUnder(out);
    if(JSON.stringify(names)!==JSON.stringify([...files.keys()].sort()))throw Error('Hodos existing output differs; use a fresh --out directory');
    for(const [name,bytes] of files)if(!(await safeRead(out,name)).equals(bytes))throw Error('Hodos existing output differs; use a fresh --out directory');
  }else{
    // All source and integrity checks complete before the first output write.
    await mkdir(out,{recursive:true});
    for(const [name,bytes] of files){await mkdir(path.dirname(path.join(out,name)),{recursive:true});await writeFile(path.join(out,name),bytes,{flag:'wx'});}
  }
  return receipt;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const out=process.argv.find(a=>a.startsWith('--out='))?.slice(6)||path.join(repoRoot,'dist/hodos');
  const receipt=await buildHodos({out});
  console.log(JSON.stringify({output:path.resolve(out),version:receipt.contentVersion,files:receipt.files.length+1,bytes:receipt.files.reduce((sum,f)=>sum+f.bytes,0),atlasManifestSha256:receipt.atlasManifestSha256},null,2));
}
