// WebGL2 renderer for the landing story. One instance is one HCP1065 streamline, drawn as a lit
// ribbon; every fibre knows two places: its course in the brain (MNI) and its row in the tract index.
// No library: the page never pays for a 3D engine. Shading values come from scripts/bake-landing-fibres.mjs.
const P=28;
const VERT=`#version 300 es
precision highp float;precision highp int;precision highp isampler2D;precision highp sampler2D;
layout(location=0) in vec4 aLine;   // fibre number, bundle, rank inside its row 0..1, length mm
uniform isampler2D uPts;uniform sampler2D uRows;
uniform mat3 uRot;uniform vec3 uCentre;uniform vec2 uView;uniform vec2 uAt;
uniform float uPx,uDist,uUnspool,uGrow,uSegs,uDpr,uInk,uIso;uniform vec3 uAxis;
out float vSide;out vec3 vColor;out vec2 vShade;out float vEmph;out float vDepth;out vec2 vNormal;out float vFlat;
const int W=${P}*64;
ivec4 pt(int line,int i){i=clamp(i,0,${P-1});int k=line*${P}+i;return texelFetch(uPts,ivec2(k%W,k/W),0);}
void course(int line,float u,out vec3 p,out vec3 d){
  float g=u*float(${P-1});int i=min(int(g),${P-2});float t=g-float(i);
  vec3 a=vec3(pt(line,i-1).xyz),b=vec3(pt(line,i).xyz),c=vec3(pt(line,i+1).xyz),e=vec3(pt(line,i+2).xyz);
  if(i==0)a=2.*b-c;if(i==${P-2})e=2.*c-b;
  p=.005*(2.*b+(c-a)*t+(2.*a-5.*b+4.*c-e)*t*t+(3.*b-a-3.*c+e)*t*t*t);
  d=(c-a)+2.*(2.*a-5.*b+4.*c-e)*t+3.*(3.*b-a-3.*c+e)*t*t;
}
float ez(float v){v=clamp(v,0.,1.);return v*v*(3.-2.*v);}
float freed(float u,vec4 row,vec4 state){
  float order=clamp(row.y/uView.y,0.,1.);
  float t=ez(uUnspool*1.95-order*.45-u*.35-aLine.z*.12);
  return t*(1.-state.y);
}
vec3 place(vec3 p,float u,vec4 row,vec4 state){
  vec3 v=uRot*(p-uCentre);float z=uDist-v.z;
  vec2 brain=(uAt*.5*vec2(1.,-1.)+.5)*uView+vec2(v.x,-v.y)*uPx*uDist/z;
  vec2 line=vec2(row.x+u*aLine.w*row.w,row.y+(aLine.z-.5)*row.z);
  float t=freed(u,row,state);
  vec2 q=mix(brain,line,t);
  q.y-=sin(3.14159*t)*uView.y*.05*(aLine.z-.3);
  return vec3(q,mix(.5-v.z/400.,.5,t));
}
void main(){
  int line=int(aLine.x);float u=float(gl_VertexID>>1)/uSegs,side=float(gl_VertexID&1)*2.-1.;
  vec4 row=texelFetch(uRows,ivec2(int(aLine.y),0),0),state=texelFetch(uRows,ivec2(int(aLine.y),1),0);
  vec3 p,d,p2,d2;course(line,u,p,d);
  float du=u>.98?-.012:.012;course(line,u+du,p2,d2);
  vec3 a=place(p,u,row,state),b=place(p2,u+du,row,state);
  vec2 dir=(b.xy-a.xy)*sign(du);float len=length(dir);dir=len>1e-4?dir/len:vec2(1.,0.);
  vec2 n=vec2(-dir.y,dir.x);
  float t=freed(u,row,state);
  float wave=(p.z+62.)/150.+.16*sin(aLine.x*1.7)+.10*sin(p.y*.05);
  float grow=smoothstep(0.,.16,uGrow*1.5-wave);
  float r=mix(max(mix(.25,.36,uIso)*uPx,.5),mix(.55,.8,state.y),t)*grow;
  vec3 w=normalize(d+1e-5);w*=w;
  vColor=w.x*vec3(.80,.105,.085)+w.y*vec3(.075,.50,.17)+w.z*vec3(.095,.27,.86);
  int packed=pt(line,int(u*float(${P-1})+.5)).w&0xffff;
  vShade=vec2(float(packed&255),float(packed>>8))/255.;
  vShade=mix(vShade,vec2(.8,.85),max(t,uIso*step(.5,state.x)*.75));
  float along=dot(w,uAxis);float any=min(1.,uAxis.x+uAxis.y+uAxis.z);
  vEmph=state.x*mix(1.,smoothstep(.5,.68,along),any);
  vSide=side;vNormal=vec2(n.x,-n.y);vDepth=clamp(.5+(uRot*(p-uCentre)).z/170.,0.,1.);vFlat=t;
  vec2 q=a.xy+n*side*(r+.5/uDpr);
  gl_Position=vec4(q.x/uView.x*2.-1.,1.-q.y/uView.y*2.,clamp(a.z,0.,1.)*2.-1.,1.);
  if(grow<=0.)gl_Position=vec4(2.,2.,2.,1.);
}`;
const FRAG=`#version 300 es
precision highp float;
in float vSide;in vec3 vColor;in vec2 vShade;in float vEmph;in float vDepth;in vec2 vNormal;in float vFlat;
uniform float uPass,uInk;uniform vec3 uBg;out vec4 o;
void main(){
  if(uPass<.5?vEmph<.97:vEmph>=.97)discard;
  float up=sqrt(max(0.,1.-vSide*vSide));vec3 n=vec3(vNormal*vSide,up);
  float diff=max(dot(n,normalize(vec3(-.5,.62,.6))),0.),spec=pow(max(dot(n,normalize(vec3(-.28,.36,.9))),0.),26.);
  float ao=mix(.05,1.,smoothstep(.04,.66,vShade.x));
  vec3 lit=vColor*(ao*.50+diff*vShade.y*1.9)+spec*vShade.y*.12;
  lit*=mix(.22,1.15,smoothstep(.12,.88,vDepth));
  vec3 inkCol=vColor*mix(.42+.5*diff,.80,vFlat)*mix(mix(.55,1.,ao),1.,vFlat);
  inkCol=mix(inkCol,uBg,mix((1.-vDepth)*.42,0.,vFlat));
  vec3 c=mix(lit,inkCol,uInk);
  c=mix(c/(1.+c*.22),c,uInk);
  float grey=dot(c,vec3(.3,.55,.15));
  float a=uPass<.5?1.:mix(mix(.085,.05,uInk),1.,smoothstep(.04,1.,vEmph))*(1.+min(vEmph,0.));
  if(uPass>.5)c=mix(vec3(grey)*mix(1.25,.8,uInk),c,max(vEmph,0.));
  o=vec4(pow(c,vec3(1./2.2))*a,a);
}`;

async function unpack(url,meta){
  const res=await fetch(url);if(!res.ok)throw Error('fibre data');
  const packed=new Uint8Array(await res.arrayBuffer());
  // A host may already have undone the gzip layer; the magic number says which one arrived.
  const raw=packed[0]===0x1f&&packed[1]===0x8b
    ?new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):packed;
  const n=meta.lines*P;if(raw.length!==n*8)throw Error('fibre size');
  const rows=Math.ceil(meta.lines/64),pts=new Int16Array(rows*64*P*4),length=new Float32Array(meta.lines);
  for(let l=0;l<meta.lines;l++){
    let x=0,y=0,z=0,sum=0;
    for(let i=0;i<P;i++){
      const v=l*P+i,d=[0,1,2].map(a=>(raw[a*2*n+v]|raw[(a*2+1)*n+v]<<8)<<16>>16);
      x+=d[0];y+=d[1];z+=d[2];if(i)sum+=Math.hypot(d[0],d[1],d[2]);
      pts.set([x,y,z,(raw[6*n+v]|raw[7*n+v]<<8)<<16>>16],v*4);
    }
    length[l]=sum/100;
  }
  return {lines:meta.lines,bundles:meta.bundles.map(([id,first,count])=>({id,first,count})),pts,rows,length};
}
const json=url=>fetch(url).then(r=>{if(!r.ok)throw Error('fibre list');return r.json();});
export async function loadFibres(base,lite){
  const name=`${base}fibres-${lite?'lite':'full'}-20261229`;
  return unpack(`${name}.bin.gz`,await json(`${name}.json`));
}
/** Tract files over the sparse brain: context bundles come back with a leading "~" in their id. */
export async function loadTracts(base,slugs){
  const meta=await json(`${base}manifest.json`),names=['context',...slugs];
  const parts=await Promise.all(names.map(n=>unpack(`${base}${n}.bin.gz`,meta.files[n])));
  const lines=parts.reduce((n,p)=>n+p.lines,0),rows=Math.ceil(lines/64),pts=new Int16Array(rows*64*P*4),length=new Float32Array(lines),bundles=[];
  let at=0;
  parts.forEach((p,i)=>{pts.set(p.pts.subarray(0,p.lines*P*4),at*P*4);length.set(p.length,at);
    for(const b of p.bundles)bundles.push({id:(i?'':'~')+b.id,first:b.first+at,count:b.count});at+=p.lines;});
  return {lines,bundles,pts,rows,length,stats:meta.length_mm};
}

/** rowsOf: bundle id -> row key; fibres of one row (left and right) are stacked by length. */
export function createFibreRenderer(canvas,data,rowOf,{lite=false}={}){
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
  if(!gl)return null;
  const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  const prog=gl.createProgram();gl.attachShader(prog,compile(gl.VERTEX_SHADER,VERT));gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,FRAG));
  gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U=name=>gl.getUniformLocation(prog,name),u=Object.fromEntries(['uPts','uRows','uRot','uCentre','uView','uAt','uPx','uDist','uUnspool','uGrow','uSegs','uDpr','uInk','uIso','uAxis','uPass','uBg'].map(n=>[n,U(n)]));
  const texture=unit=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return t;};
  texture(0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16I,64*P,data.rows,0,gl.RGBA_INTEGER,gl.SHORT,data.pts);
  texture(1);const table=new Float32Array(data.bundles.length*8);
  const groups=new Map();
  data.bundles.forEach((b,i)=>{const k=rowOf(b.id);if(!groups.has(k))groups.set(k,[]);for(let l=0;l<b.count;l++)groups.get(k).push([b.first+l,i]);table[(data.bundles.length+i)*4]=1;});
  const attr=new Float32Array(data.lines*4);
  for(const g of groups.values()){g.sort((a,b)=>data.length[b[0]]-data.length[a[0]]);
    g.forEach(([l,b],i)=>attr.set([l,b,(i+.5)/g.length,data.length[l]],l*4));}
  gl.bindVertexArray(gl.createVertexArray());gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,attr,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.vertexAttribDivisor(0,1);
  const segs=(P-1)*(lite?1:2);
  gl.uniform1i(u.uPts,0);gl.uniform1i(u.uRows,1);gl.uniform1f(u.uSegs,segs);
  gl.enable(gl.DEPTH_TEST);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const DIST=640,HOME=[0,-19,6],at=new Map(data.bundles.map((b,i)=>[b.id,i]));
  let w=1,h=1,dpr=1,last=null;
  const rotation=(az,el)=>{az*=Math.PI/180;el*=Math.PI/180;
    const f=[-Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)],r=[-Math.sin(az),-Math.cos(az),0];
    const v=[f[1]*r[2]-f[2]*r[1],f[2]*r[0]-f[0]*r[2],f[0]*r[1]-f[1]*r[0]];return [r,v,f];};
  const api={
    // The scale of the index: a handful of outliers may run past the end of their row.
    longest:[...data.length].sort((a,b)=>a-b)[Math.floor(data.lines*.998)],
    resize(width,height,ratio){w=width;h=height;dpr=ratio;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);gl.viewport(0,0,canvas.width,canvas.height);},
    /** x, centre y, height and pixels per millimetre of the row a bundle lies in. */
    setRow(id,x,y,height,scale){table.set([x,y,height,scale],at.get(id)*4);},
    /** emphasis 0..1 and how far the bundle has gone back into the brain 0..1. */
    setState(id,emphasis,home){const o=(data.bundles.length+at.get(id))*4;table[o]=emphasis;table[o+1]=home;},
    pixelsPerMm:size=>size*(w<=760?Math.min(w*.98,h*.5):Math.min(w*.62,h*1.02))/178,
    /** Screen position of an MNI point in the last drawn view. */
    project(p){if(!last)return [0,0];const c=p.map((v,i)=>v-last.centre[i]),m=last.m,v=m.map(r=>r[0]*c[0]+r[1]*c[1]+r[2]*c[2]),k=last.px*DIST/(DIST-v[2]);
      return [(last.x*.5+.5)*w+v[0]*k,(.5-last.y*.5)*h-v[1]*k];},
    /** Box around one bundle in MNI millimetres. */
    bounds(id){const b=data.bundles[at.get(id)],lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
      for(let i=b.first*P;i<(b.first+b.count)*P;i++)for(let a=0;a<3;a++){const v=data.pts[i*4+a]/100;lo[a]=Math.min(lo[a],v);hi[a]=Math.max(hi[a],v);}return [lo,hi];},
    /** The point of this bundle nearest to an MNI target: labels touch a fibre, never empty space. */
    anchor(id,target){const b=data.bundles[at.get(id)];let best=null,d=1e9;
      for(let i=b.first*P;i<(b.first+b.count)*P;i++){const q=[0,1,2].map(a=>data.pts[i*4+a]/100),e=Math.hypot(...q.map((v,a)=>v-target[a]));if(e<d){d=e;best=q;}}return best;},
    draw(f){
      const m=rotation(f.az,f.el),px=api.pixelsPerMm(f.size);last={m,px,x:f.x,y:f.y,centre:f.centre||HOME};
      gl.uniform3fv(u.uCentre,last.centre);
      gl.activeTexture(gl.TEXTURE1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,data.bundles.length,2,0,gl.RGBA,gl.FLOAT,table);
      gl.uniformMatrix3fv(u.uRot,true,m.flat());gl.uniform2f(u.uView,w,h);gl.uniform2f(u.uAt,f.x,f.y);
      gl.uniform1f(u.uPx,px);gl.uniform1f(u.uDist,DIST);gl.uniform1f(u.uUnspool,f.unspool);gl.uniform1f(u.uGrow,f.grow);
      gl.uniform1f(u.uDpr,dpr);gl.uniform1f(u.uInk,f.ink);gl.uniform1f(u.uIso,f.isolate);gl.uniform3fv(u.uAxis,f.axisWeights);
      const bg=f.bg.map(v=>v/255);gl.uniform3fv(u.uBg,bg.map(v=>v**2.2));gl.clearColor(...bg,1);
      gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND);gl.uniform1f(u.uPass,0);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,(segs+1)*2,data.lines);
      if(!f.dimmed)return;
      gl.enable(gl.BLEND);gl.depthMask(false);gl.uniform1f(u.uPass,1);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,(segs+1)*2,data.lines);
    },
  };
  return api;
}
