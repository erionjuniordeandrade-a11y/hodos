// Landing page behaviour: the hero video plays over the still only when motion is welcome (no
// reduced-motion or data-saver preference), only while on screen, and with a visible control.
// A video without the loop attribute plays once and ends on the still; the control then replays it.
// The still stays the first paint and the fallback.
(function(){
  var video=document.getElementById('heroLoop');
  var toggle=document.getElementById('loopToggle');
  if(!video||!toggle||!('play' in video))return;
  var reduced=matchMedia('(prefers-reduced-motion: reduce)');
  var saveData=Boolean(navigator.connection&&navigator.connection.saveData);
  if(reduced.matches||saveData)return;
  var narrow=matchMedia('(max-width: 700px)').matches;
  var av1Supported=(function(){
    try{var ct=video.canPlayType('video/mp4; codecs="av01.0.05M.08"');if(ct==='probably'||ct==='maybe')return true;}catch(e){}
    try{if(window.MediaSource&&MediaSource.isTypeSupported('video/mp4; codecs="av01.0.05M.08"'))return true;}catch(e){}
    return false;
  })();
  var av1Src=video.getAttribute(narrow?'data-src-av1-narrow':'data-src-av1');
  var fallbackSrc=video.getAttribute(narrow?'data-src-narrow':'data-src');
  var src=(av1Supported&&av1Src)||fallbackSrc;
  if(!src)return;
  var userPaused=narrow, onScreen=true, ready=false, ended=false;
  var label=function(){var playing=!video.paused;toggle.textContent=ended?'Replay':playing?'Pause the walkthrough':'Play the walkthrough';toggle.setAttribute('aria-pressed',String(playing));};
  var settle=function(){if(!ready||ended)return;if(!userPaused&&onScreen&&!reduced.matches){var p=video.play();if(p&&p.catch)p.catch(function(){});}else video.pause();label();};
  video.addEventListener('canplay',function(){if(ready)return;ready=true;toggle.hidden=false;settle();label();},{once:true});
  video.addEventListener('playing',function(){video.parentNode.classList.add('is-live');});
  video.addEventListener('play',label);video.addEventListener('pause',label);
  video.addEventListener('ended',function(){ended=true;label();});
  toggle.addEventListener('click',function(){if(ended){ended=false;userPaused=false;video.currentTime=0;}else userPaused=!video.paused;settle();});
  reduced.addEventListener('change',settle);
  if('IntersectionObserver' in window){new IntersectionObserver(function(entries){onScreen=entries.some(function(e){return e.isIntersecting});settle();},{threshold:0.2}).observe(video);}
  video.src=src;video.load();
})();

// Family tiles: each loop is fetched only as its tile nears the viewport, plays while on screen,
// and one control pauses all of them. Same motion and data-saver conditions as the hero.
(function(){
  var loops=[].slice.call(document.querySelectorAll('.family-loop'));
  var toggle=document.getElementById('familiesToggle');
  if(!loops.length||!toggle||!('IntersectionObserver' in window)||!('play' in loops[0]))return;
  var reduced=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches||(navigator.connection&&navigator.connection.saveData))return;
  var userPaused=false, visible=new Set();
  var label=function(){toggle.textContent=userPaused?'Play the loops':'Pause the loops';toggle.setAttribute('aria-pressed',String(!userPaused));};
  var settle=function(v){if(!v.parentNode.classList.contains('is-live'))return;if(!userPaused&&visible.has(v)&&!reduced.matches){var p=v.play();if(p&&p.catch)p.catch(function(){});}else v.pause();};
  var all=function(){loops.forEach(settle);label();};
  loops.forEach(function(v){v.addEventListener('canplay',function(){v.parentNode.classList.add('is-live');toggle.hidden=false;settle(v);label();},{once:true});});
  var load=new IntersectionObserver(function(entries){entries.forEach(function(e){if(!e.isIntersecting)return;var v=e.target;load.unobserve(v);v.src=v.getAttribute('data-src');v.load();});},{rootMargin:'300px 0px'});
  var watch=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting)visible.add(e.target);else visible.delete(e.target);settle(e.target);});},{threshold:0.25});
  loops.forEach(function(v){load.observe(v);watch.observe(v);});
  toggle.addEventListener('click',function(){userPaused=!userPaused;all();});
  reduced.addEventListener('change',all);
})();

// Lesson demo: a recording of the live lesson player, wide screens only (phones keep the still).
(function(){
  var video=document.getElementById('demoLoop');
  var toggle=document.getElementById('demoToggle');
  if(!video||!toggle||!('play' in video)||!('IntersectionObserver' in window))return;
  var reduced=matchMedia('(prefers-reduced-motion: reduce)');
  if(reduced.matches||(navigator.connection&&navigator.connection.saveData)||matchMedia('(max-width: 700px)').matches)return;
  var userPaused=false, onScreen=false, ready=false, requested=false;
  var label=function(){var playing=!video.paused;toggle.textContent=playing?'Pause the walkthrough':'Play the walkthrough';toggle.setAttribute('aria-pressed',String(playing));};
  var settle=function(){if(!ready)return;if(!userPaused&&onScreen&&!reduced.matches){var p=video.play();if(p&&p.catch)p.catch(function(){});}else video.pause();label();};
  video.addEventListener('canplay',function(){if(ready)return;ready=true;toggle.hidden=false;settle();label();},{once:true});
  video.addEventListener('playing',function(){video.parentNode.classList.add('is-live');});
  video.addEventListener('play',label);video.addEventListener('pause',label);
  toggle.addEventListener('click',function(){userPaused=!video.paused;settle();});
  reduced.addEventListener('change',settle);
  new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting&&!requested){requested=true;video.src=video.getAttribute('data-src');video.load();}});},{rootMargin:'300px 0px'}).observe(video);
  new IntersectionObserver(function(entries){onScreen=entries.some(function(e){return e.isIntersecting});settle();},{threshold:0.3}).observe(video);
})();

// Returning-resident resume: read local-only lesson progress and turn the primary CTA into a
// 1-click resume link without adding accounts, telemetry, or extra copy for first-time visitors.
(function(){
  var cta=document.getElementById('open');
  if(!cta)return;
  var saved=null;
  try{
    var raw=localStorage.getItem('tractlab.anatomy.learning.v1');
    if(raw&&raw.length<50000)saved=JSON.parse(raw);
  }catch(e){return;}
  var id=saved&&typeof saved.lastLesson==='string'?saved.lastLesson:'';
  if(!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id))return;
  var title='',num=0,completed=0;
  try{
    var ld=document.querySelector('script[type="application/ld+json"]');
    var data=ld&&JSON.parse(ld.textContent||'{}');
    var course=data&&Array.isArray(data['@graph'])&&data['@graph'].find(function(n){return n['@type']==='Course'});
    if(course&&Array.isArray(course.hasPart)){
      var ids=course.hasPart.map(function(part){return part.url.split('/').pop();});
      completed=ids.filter(function(key){return saved.lessons?.[key]?.reviewed===true;}).length;
      if(saved.lessons?.[id]?.reviewed===true){
        var after=ids.indexOf(id)+1;
        var next=ids.slice(after).concat(ids).find(function(key){return !saved.lessons?.[key]?.reviewed;});
        if(!next){cta.textContent='Review all lessons';cta.href='./lessons';return;}
        id=next;
      }
      var index=course.hasPart.findIndex(function(part){
        return typeof part?.url==='string'&&part.url.endsWith('/lessons/'+id);
      });
      if(index>=0){
        num=index+1;
        title=typeof course.hasPart[index].name==='string'?course.hasPart[index].name:'';
      }
    }
  }catch(e){}
  if(!title){
    var name=document.querySelector('a.lesson-name[href$="?lesson='+id+'"], a.lesson-card[href$="?lesson='+id+'"] .lesson-name');
    title=name?.textContent.trim();
  }
  if(!title)return;
  var base=(cta.getAttribute('href')||'./atlas.html').split('?')[0];
  var params=new URLSearchParams({lesson:id});
  var record=saved.lessons?.[id];
  if(Number.isInteger(record?.step)&&record.step>=0){
    params.set('step',String(record.step));
    if(['orient','compare','explain'].includes(record.phase))params.set('phase',record.phase);
  }
  cta.setAttribute('href',base+'?'+params.toString());
  // Let a long lesson name wrap separately from the one-line action.
  var resumeTitle=document.createElement('p');
  resumeTitle.id='resumeTitle';
  resumeTitle.textContent=(completed?completed+' reviewed · ':'')+title;
  cta.parentElement.before(resumeTitle);
  cta.textContent=num?(record?'Continue lesson ':'Start lesson ')+String(num).padStart(2,'0'):'Continue lesson';
  cta.setAttribute('aria-labelledby','open resumeTitle');
})();
