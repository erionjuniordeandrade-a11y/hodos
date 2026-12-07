// Writes the shared header, the footer destination list and the Practice index rows into the
// static pages from scripts/site-shell.mjs, so no page keeps its own copy of a name or a link.
// Run after changing the shell: node scripts/sync-site-shell.mjs  (tests/js/site_shell.test.js checks it).
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {PAGE_CURRENT,PRACTICE_TOOLS,HEADER_PATTERN,siteHeaderHTML,footerDestinationsHTML} from './site-shell.mjs';

const viewer=fileURLToPath(new URL('../viewer/',import.meta.url));
export const SHELL_PAGES=['index.html','atlas.html','atlas-sources.html','practice.html','testing.html','case-conference.html','mips.html','connections.html','labs/lesion-lab.html','labs/awake-sim.html','labs/drills.html'];
export const FOOTER_FILES=[...SHELL_PAGES,'partials/index-tail.html','partials/awake-footer.html','partials/atlas-footer.html'];

const esc=value=>value.replaceAll('&','&amp;');
export function practiceRows(){
  return PRACTICE_TOOLS.map(tool=>`<li><h2><a href="${tool.href}">${esc(tool.name)}</a></h2><p>${esc(tool.purpose)}</p>${tool.duration?`<p class="practice-duration">${esc(tool.duration)}</p>`:''}</li>`).join('\n');
}

export function syncHeader(html,name){
  if(name==='partials/index-tail.html'||name.startsWith('partials/'))return html;
  const matches=html.match(new RegExp(HEADER_PATTERN.source,'g'))||[];
  if(matches.length!==1)throw Error(`${name}: expected one site header, found ${matches.length}`);
  return html.replace(HEADER_PATTERN,()=>siteHeaderHTML(PAGE_CURRENT[name]??null));
}

const FOOTER_LINKS=/<p><a href="\.\/atlas-sources\.html">(?:Atlas sources|Sources) and use terms<\/a><\/p>\s*<p><a href="\.\/atlas-sources\.html#privacy">Privacy<\/a><\/p>[\s\S]*?(?=<p><a href="mailto:)/g;
export function syncFooter(html){
  return html.replace(FOOTER_LINKS,()=>`<p><a href="./atlas-sources.html">Sources and use terms</a></p><p><a href="./atlas-sources.html#privacy">Privacy</a></p>${footerDestinationsHTML()}`);
}

export function syncPracticeList(html){
  return html.replace(/(<ol class="practice-index"[^>]*>)[\s\S]*?(<\/ol>)/,(m,open,close)=>`${open}\n${practiceRows()}\n${close}`);
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  for(const name of new Set([...SHELL_PAGES,...FOOTER_FILES])){
    const file=new URL(name,`file://${viewer}`);
    const before=await readFile(file,'utf8');
    let html=before;
    if(SHELL_PAGES.includes(name))html=syncHeader(html,name);
    if(name==='practice.html')html=syncPracticeList(html);
    html=syncFooter(html);
    if(html!==before){await writeFile(file,html);console.log(`synced ${name}`);}
  }
}
