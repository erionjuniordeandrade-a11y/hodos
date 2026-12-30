// Records the landing walkthrough and its stills from the real lesson player.
// Usage: node scripts/record-lesson-demo.mjs --url=http://127.0.0.1:PORT   (needs ffmpeg)
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
const url=process.argv.find(a=>a.startsWith('--url='))?.slice(6);if(!url)throw Error('Pass --url=');
const out=new URL('../viewer/media/landing/',import.meta.url).pathname,STAMP='20261229';
const lesson='/atlas?lesson=motor-cst&step=0&phase=orient';
const browser=await chromium.launch({args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
const tmp=await mkdtemp(path.join(tmpdir(),'hodos-demo-'));
async function open(options){
  const page=await browser.newPage(options);await page.goto(url+lesson);
  await page.waitForFunction(()=>document.getElementById('atlasLoading')?.hidden===true,null,{timeout:60000});
  await page.waitForTimeout(2500);return page;
}
const jpeg=(png,jpg)=>execFileSync('ffmpeg',['-v','error','-y','-i',png,'-q:v','3',jpg]);
try{
  const phone=await open({viewport:{width:430,height:780},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await phone.screenshot({path:tmp+'/phone.png'});jpeg(tmp+'/phone.png',`${out}lesson-demo-phone-${STAMP}.jpg`);
  await phone.close();
  const page=await open({viewport:{width:1440,height:900}});
  await page.screenshot({path:tmp+'/wide.png'});jpeg(tmp+'/wide.png',`${out}lesson-demo-${STAMP}.jpg`);
  const cdp=await page.context().newCDPSession(page),frames=[];
  cdp.on('Page.screencastFrame',f=>{frames.push([f.metadata.timestamp,Buffer.from(f.data,'base64')]);cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId});});
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:95,maxWidth:1440,maxHeight:900});
  const start=Date.now()/1000,at=async(s,act)=>{await page.waitForTimeout(Math.max(0,(start+s)*1000-Date.now()));await act?.();};
  const target=name=>()=>page.getByRole('button',{name}).first().click();
  await at(2,target(/^3b/));await at(4,target(/^1 · postcentral/));
  await at(6,()=>page.locator('#phase-compare').click());await at(9.2,()=>page.locator('#phase-explain').click());
  await at(12.7);await cdp.send('Page.stopScreencast');
  const kept=[[start,frames.find(f=>f[0]>=start-.5)?.[1]||frames[0][1]],...frames.filter(f=>f[0]>start)];
  let list='';
  for(const [i,[t,data]] of kept.entries()){
    const file=`${tmp}/${String(i).padStart(5,'0')}.jpg`;await writeFile(file,data);
    list+=`file '${file}'\nduration ${Math.max(.001,(kept[i+1]?.[0]??start+12.7)-t).toFixed(4)}\n`;
  }
  list+=`file '${tmp}/${String(kept.length-1).padStart(5,'0')}.jpg'\n`; // ffmpeg ignores the last duration unless the file repeats
  await writeFile(tmp+'/list.txt',list);
  execFileSync('ffmpeg',['-v','error','-y','-f','concat','-safe','0','-i',tmp+'/list.txt','-t','12.72','-vf','fps=25,scale=1440:900','-c:v','libx264','-crf','23','-preset','slow','-pix_fmt','yuv420p','-movflags','+faststart','-an',`${out}lesson-demo-loop-${STAMP}.mp4`]);
  console.log(kept.length,'frames recorded');
}finally{await browser.close();await rm(tmp,{recursive:true,force:true});}
