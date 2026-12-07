import {createHash} from 'node:crypto';

export function addPublicHeaders(files, keyed, add) {
  // Content-Security-Policy: first-party only. The import map is the one inline script and is
  // allowed by hash; Draco decodes meshes in blob workers with WebAssembly; recordings play from
  // blob URLs; the case reference dialog frames the same origin. A <script type="application/ld+json">
  // block is inert data, not a JavaScript/module/importmap MIME type, so CSP's script-src never
  // applies to it and it needs no hash; every other bare <script> still does.
  const isLdJson=attributes=>/\btype\s*=\s*(['"])application\/ld\+json\1/i.test(attributes);
  for(const name of ['atlas-sources.html','case-conference.html','connections.html','testing.html','practice.html'])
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
  for(const [name,label] of [['index.html','The landing page'],['labs/drills.html','The surgical puzzles']]){
    const inline=[...files.get(name).toString().matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>!isLdJson(m[1])).map(m=>m[2]);
    if(inline.length!==1||inline[0]!==inlineScripts[0])throw Error(`${label} must use the same single import map as the atlas`);
  }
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
}
