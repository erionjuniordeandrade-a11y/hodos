// Public reference-atlas export. Never copy the viewer or repository wholesale.
import {readFile,writeFile,mkdir,lstat,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateLessonPages,lessonIdsFromLanding,lessonIdsInCurriculum,rootAbsoluteMarkup,extractSingleElement} from './lesson-pages.mjs';
import {resolveDependency,bundleEntries} from './bundle-esm.mjs';

const repoRoot=fileURLToPath(new URL('../',import.meta.url));
const modules=[
  'case_images.js',
  'mips.js','mips_content.js','corridor_geometry.js','corridor_overlay.js',
  'connections.js','connections_route.js','connections_graph.js','connections_data.js',
  'lesion_lab.js','lesion_model.js','lesion_evidence.js','lesion_story.js','lesion_labels.js',
  'awake_sim.js',
  'sim/sim_spatial.js','sim/sim_spatial_build.js',
  'sim/sim_fsm.js','sim/sim_fsm_state.js','sim/sim_fsm_ops.js','sim/sim_fsm_stim.js','sim/sim_fsm_events.js','sim/sim_fsm_replay.js',
  'sim/sim_neurophys.js','sim/sim_neurophys_core.js','sim/sim_neurophys_stim.js','sim/sim_neurophys_resect.js','sim/sim_neurophys_score.js',
  'sim/sim_scenarios.js','sim/sim_scenarios_cases.js',
  'sim/sim_dulip.js','sim/sim_dulip_responses.js','sim/sim_dulip_audio.js',
  'sim/sim_ecog.js','sim/sim_mri_preview.js',
  'sim/sim_viewport.js','sim/sim_viewport_cortex.js','sim/sim_viewport_shader.js','sim/sim_viewport_tumor.js','sim/sim_viewport_tracts.js','sim/sim_viewport_overlays.js','sim/sim_viewport_input.js','sim/sim_probes.js',
  'sim/sim_ui_preop.js','sim/sim_ui_hud.js','sim/sim_ui_console.js','sim/sim_ui_patient.js','sim/sim_ui_stimulus.js','sim/sim_ui_debrief.js','sim/sim_ui_events.js',
  'testing_sources_data.js','testing_tasks_data.js','testing_protocol_data.js','testing_tracts_data.js','testing_cortex_data.js','testing_targets_data.js','testing_presets_data.js','testing_lens_model.js','testing_sheet_model.js','testing_map_geometry.js','testing_map.js','testing_sheet.js','testing_model.js','testing.js',
  'case_content.js','case_state.js','case_audio.js','case_conference.js','case_reference.js','case_lesions.js',
  'atlas_app.js','atlas_scene.js','tract_ranges.js','atlas_data.js','atlas_catalog.js','atlas_parcel_names.js','atlas_glossary.js',
  'atlas_networks.js','atlas_arterial.js','cortex_wash.js','atlas_workspace.js','atlas_camera_frame.js','atlas_cinematic.js','atlas_labels.js','atlas_deeplink.js','atlas_slice.js','atlas_slice_panel.js','anatomy_lesson_player.js','anatomy_learning.js','lesson_briefings.js','teachback.js',
  'dissection_references.js','landing.js','lesson_previews.js',
  'lesson_scene.js','lesson_content.js','lesson_state.js','lesson_references.js','bundle_picker.js',
  'lessons/resident-anatomy.js','lessons/network-lectures.js','lessons/corpus-callosum.js','lessons/internal-capsule.js','lessons/ventral-stream.js','lessons/brainstem-corridors.js','lessons/limen-crossroads.js','lessons/insular-floor.js','lessons/medial-system.js','lessons/motor-beyond-m1.js','lessons/control-network.js','lessons/reading-route.js','render_pipeline.js','scene_materials.js','lit_streamlines.js','cortex_peel.js',
  'vendor/three.module.js','vendor/three.core.js',
  'vendor/addons/loaders/GLTFLoader.js','vendor/addons/loaders/DRACOLoader.js',
  'vendor/addons/utils/BufferGeometryUtils.js','vendor/addons/utils/SkeletonUtils.js',
  'vendor/addons/shaders/GTAOShader.js','vendor/addons/shaders/PoissonDenoiseShader.js',
  'vendor/addons/lines/Line2.js','vendor/addons/lines/LineGeometry.js','vendor/addons/lines/LineMaterial.js','vendor/addons/lines/LineSegments2.js','vendor/addons/lines/LineSegmentsGeometry.js',
  'vendor/addons/libs/meshopt_decoder.module.js','vendor/three-mesh-bvh.js','vendor/camera-controls.js',
];
const supportingFiles=[
  'case-images/medial-frontal.webp','case-images/insular.webp','case-images/temporoparietal.webp','case-images/right-medial-frontal.webp',
  'case-images/medial-frontal-t1c.webp','case-images/insular-t1c.webp','case-images/temporoparietal-t1c.webp','case-images/right-medial-frontal-t1c.webp','case-images/README.md',
  'case_conference.css','mips.css','connections.css','lesion-lab.css','testing.css','testing_sheet.css','awake_sim.css','awake_sim_panels.css','awake_sim_print.css',
  'vendor/vis-data.min.js','vendor/vis-network.min.js','vendor/vis-LICENSE.md',
  'tokens.css','hodos.css','landing.css','lesson-page.css',
  'media/landing/hero-blender-s1-1080-20261107.jpg','media/landing/hero-blender-s1-880-20261107.jpg',
  'media/landing/hero-cortex-strip-1080-20261107.mp4','media/landing/hero-cortex-strip-880-20261107.mp4',
  'media/landing/hero-cortex-strip-1080-av1-20261107.mp4','media/landing/hero-cortex-strip-880-av1-20261107.mp4',
  'media/landing/hero-cortex-strip-start-1080-20261107.jpg','media/landing/hero-cortex-strip-start-880-20261107.jpg',
  'media/landing/family-association-loop-20260926.jpg','media/landing/family-projection-loop-20260926.jpg',
  'media/landing/family-language-loop-20260926.jpg','media/landing/family-networks-loop-20260926.jpg',
  'media/landing/family-association-loop-20260926.mp4','media/landing/family-projection-loop-20260926.mp4',
  'media/landing/family-language-loop-20260926.mp4','media/landing/family-networks-loop-20260926.mp4',
  'media/landing/lesson-evidence-classes-20260914.jpg',
  'media/landing/lesson-sampling-support-20260914.jpg',
  'media/landing/lesson-motor-cst-20260914.jpg',
  'media/landing/lesson-fat-language-20260914.jpg',
  'media/landing/lesson-optic-radiation-20260914.jpg',
  'media/landing/lesson-interoception-20260914.jpg',
  'media/landing/lesson-attention-networks-20260914.jpg',
  'media/landing/lesson-language-networks-20260914.jpg',
  'media/landing/lesson-default-mode-network-20260914.jpg',
  'media/landing/lesson-salience-network-20260914.jpg',
  'media/landing/lesson-demo-20260926.jpg','media/landing/lesson-demo-loop-20260926.mp4','media/landing/lesson-demo-phone-20260926.jpg',
  'media/landing/lesson-demo-20260928.jpg','media/landing/lesson-demo-phone-20260928.jpg','media/landing/lesson-demo-phone-20261003.jpg',
  'media/landing/case-right-medial-frontal-20260914.jpg',
  'media/landing/lesion-lab-20260928.jpg',
  'media/lesson-previews/plate-motor-cst-20260919.jpg',
  'media/lesson-previews/plate-fat-language-20260919.jpg',
  'media/lesson-previews/plate-default-mode-network-20260919.jpg',
  'media/lesson-previews/plate-motor-cst-20260928.jpg',
  'media/lesson-previews/plate-fat-language-20260928.jpg',
  'media/lesson-previews/plate-default-mode-network-20260928.jpg',
  'media/lesson-previews/README.md',
  'brand/hodos-mark.svg','brand/hodos-mark-light.svg','brand/hodos-favicon.svg','brand/hodos-og.png',
  'brand/og/atlas.jpg','brand/og/lesion-lab.jpg','brand/og/mips.jpg','brand/og/case-conference.jpg','brand/og/connections.jpg','brand/og/testing.jpg',
  ...lessonIdsInCurriculum().map(id=>`brand/og/lesson-${id}.jpg`),
  'vendor/LICENSE.md','vendor/three-mesh-bvh-LICENSE.md','vendor/camera-controls-LICENSE.md','vendor/VENDOR.json',
  'vendor/fonts/archivo-latin.woff2','vendor/fonts/Archivo-OFL.txt',
  
  'vendor/addons/libs/draco/gltf/draco_decoder.js',
  'vendor/addons/libs/draco/gltf/draco_wasm_wrapper.js',
  'vendor/addons/libs/draco/gltf/draco_decoder.wasm',
  'vendor/addons/libs/draco/LICENSE','vendor/addons/libs/draco/AUTHORS',
  'atlas/licenses/hcp-data-use-terms.txt','atlas/licenses/melbourne-subcortex.txt',
  'atlas/licenses/mni-template-license.txt','atlas/licenses/freesurfer-atlas-license.txt',
  'atlas/tracts-ranges.json',
  'favicon.ico','apple-touch-icon.png','icon-192.png','icon-512.png','site.webmanifest',
];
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

function publicHTML(html){
  html=html.replace(/(?: · )?<a href="\.\/\?profile=clinical">Case reconstruction<\/a>/g,'');
  // Pages serves the coursebook at the site root and strips .html; public links use those paths
  // so the canonical URL, the wordmark and the sources link all agree.
  // The landing page is the site root; the atlas lives at /atlas (query strings on lesson links survive).
  html=html.replaceAll('href="./lessons.html"','href="./lessons"');
  html=html.replace(/href="\.\/atlas\.html(\?[^"]*)?"/g,(m,q)=>`href="./atlas${q||''}"`).replaceAll('href="./index.html"','href="./"').replace(/href="\.\/atlas-sources\.html(#[^"]*)?"/g,(m,h)=>`href="./atlas-sources${h||''}"`).replaceAll('href="./case-conference.html"','href="./case-conference"');
  html=html.replace('THIRD_PARTY_NOTICES.md in the source checkout','<a href="./THIRD_PARTY_NOTICES.md">Third-party notices and software licenses</a>');
  html=html.replaceAll('href="./mips.html"','href="./mips"');
  html=html.replaceAll('href="./connections.html"','href="./connections"');
  html=html.replaceAll('href="./labs/lesion-lab.html"','href="./labs/lesion-lab"');
  html=html.replaceAll('href="#limitsTitle"','href="./labs/lesion-lab#limitsTitle"');
  html=html.replace(/href="\.\/labs\/awake-sim\.html(\?[^"]*)?"/g,(m,q)=>`href="./labs/awake-sim${q||''}"`);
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
  for(const name of ['index.html','atlas.html','atlas-sources.html','case-conference.html','mips.html','connections.html','testing.html','labs/lesion-lab.html','labs/awake-sim.html']){
    let html=publicHTML((await safeRead(viewer,name)).toString());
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
  add('THIRD_PARTY_NOTICES.md',(await safeRead(root,'THIRD_PARTY_NOTICES.md')).toString().replaceAll('(viewer/atlas/','(atlas/'));
  add('LICENSE',await safeRead(root,'LICENSE'));
  // The 404 page carries the shared header and colophon (same extraction as the lesson pages) so a
  // dead link still offers a way back; Pages keeps serving it with status 404.
  const notFoundHeader=rootAbsoluteMarkup(extractSingleElement(processedPages.get('atlas-sources.html'),'header','atlas-sources header'));
  const notFoundFooter=rootAbsoluteMarkup(extractSingleElement(processedPages.get('case-conference.html'),'footer','case-conference footer','source-footer'));
  add('404.html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found · Hodos</title><meta name="theme-color" content="#1E2227"><link rel="icon" href="/brand/hodos-favicon.svg"><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/hodos.css"></head><body><a class="skip-link" href="#notFoundMain">Skip to content</a>${notFoundHeader}<main id="notFoundMain" class="prose"><h1>Page not found.</h1><p><a href="/">Return to the anatomy coursebook</a></p></main>${notFoundFooter}</body></html>\n`);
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
  const sitemapUrls=[`${SITE_ORIGIN}/`,`${SITE_ORIGIN}/atlas`,`${SITE_ORIGIN}/atlas-sources`,`${SITE_ORIGIN}/case-conference`,`${SITE_ORIGIN}/mips`,`${SITE_ORIGIN}/connections`,`${SITE_ORIGIN}/testing`,`${SITE_ORIGIN}/labs/lesion-lab`,`${SITE_ORIGIN}/labs/awake-sim`,`${SITE_ORIGIN}/lessons`,
    ...lessonIds.map(id=>`${SITE_ORIGIN}/lessons/${id}`)];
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
  // Content-Security-Policy: first-party only. The import map is the one inline script and is
  // allowed by hash; Draco decodes meshes in blob workers with WebAssembly; recordings play from
  // blob URLs; the case reference dialog frames the same origin. A <script type="application/ld+json">
  // block is inert data, not a JavaScript/module/importmap MIME type, so CSP's script-src never
  // applies to it and it needs no hash; every other bare <script> still does.
  const isLdJson=attributes=>/\btype\s*=\s*(['"])application\/ld\+json\1/i.test(attributes);
  for(const name of ['index.html','atlas-sources.html','case-conference.html','connections.html','testing.html'])
    for(const tag of files.get(name).toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/gi))
      if(!isLdJson(tag[1]))throw Error(`Inline script in ${name} needs a CSP hash`);
  const inlineScripts=[...files.get('atlas.html').toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!isLdJson(m[1])).map(m=>m[2]);
  if(inlineScripts.length!==1)throw Error('Expected exactly one inline script (the import map) in atlas.html');
  const mipsInline=[...files.get('mips.html').toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!isLdJson(m[1])).map(m=>m[2]);
  if(mipsInline.length!==1||mipsInline[0]!==inlineScripts[0])throw Error('MIPS must use the same single import map as the atlas');
  const labInline=[...files.get('labs/lesion-lab.html').toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!isLdJson(m[1])).map(m=>m[2]);
  if(labInline.length!==1||labInline[0]!==inlineScripts[0])throw Error('The lesion lab must use the same single import map as the atlas');
  const simInline=[...files.get('labs/awake-sim.html').toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!isLdJson(m[1])).map(m=>m[2]);
  if(simInline.length!==1||simInline[0]!==inlineScripts[0])throw Error('The awake simulator must use the same single import map as the atlas');
  const scriptHashes=inlineScripts.map(s=>`'sha256-${createHash('sha256').update(s).digest('base64')}'`);
  // Cloudflare Web Analytics (auto-injected beacon) is the only third-party script allowed; it is
  // the site's usage signal and carries no user identity beyond Cloudflare's own privacy terms.
  const csp=`default-src 'self'; script-src 'self' ${scriptHashes.join(' ')} 'wasm-unsafe-eval' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' https://cloudflareinsights.com; worker-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`;
  // Pages are revalidated on every visit; hashed or key-versioned assets are cached for 30 days.
  // Vendor scripts are referenced by plain path, so they revalidate like the page. Pages applies
  // every matching rule and appends same-named headers, so the asset rules detach the page-level
  // Cache-Control ("! Header") before setting their own.
  const cached=['  ! Cache-Control','  Cache-Control: public, max-age=2592000'];
  const vendorCached=['  ! Cache-Control','  Cache-Control: public, max-age=14400, must-revalidate'];
  add('_headers',['/*','  X-Content-Type-Options: nosniff','  Referrer-Policy: strict-origin-when-cross-origin','  Strict-Transport-Security: max-age=15552000',`  Content-Security-Policy: ${csp}`,
    '  Permissions-Policy: microphone=(self), camera=(), geolocation=(), payment=(), usb=()','  Cache-Control: public, max-age=0, must-revalidate',
    '/LICENSE','  ! Content-Type','  Content-Type: text/plain; charset=utf-8','/THIRD_PARTY_NOTICES.md','  ! Content-Type','  Content-Type: text/plain; charset=utf-8',
    '/atlas/*',...cached,'/vendor/fonts/*',...cached,'/reference-plates/*',...cached,'/brand/*',...cached,'/media/*',...cached,
    '/case-images/*',...vendorCached,
    '/chunks/*','  ! Cache-Control','  Cache-Control: public, max-age=31536000, immutable',
    '/vendor/addons/*',...vendorCached,'/vendor/addons/libs/draco/*',...vendorCached,
    'https://hodos-atlas.pages.dev/*','  X-Robots-Tag: noindex','https://:version.hodos-atlas.pages.dev/*','  X-Robots-Tag: noindex','https://www.hodosatlas.com/*','  X-Robots-Tag: noindex',
    ...keyed.filter(n=>n.endsWith('.css')||n.endsWith('.js')).flatMap(n=>['/'+n,...cached]),''].join('\n'));
  // Static rules only today (no splat); a splat rule, if one is ever added, must stay below
  // every static rule since Pages matches _redirects top-to-bottom.
  add('_redirects','/sources /atlas-sources 301\n/cases /case-conference 301\n');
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
