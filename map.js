// The cluster map: one canvas with villages, cluster territories, schools, arrows and the yellow line.
// window.ClusterMap(box, ground, on) -> {set, fit, draw, destroy}
// Also: ClusterMap.project, .prepare, .symbol, .drawSymbol
'use strict';
(()=>{
// lon, lat -> km (x east, y south)
const P=s=>[(s.x-35.4)*92.6,-(s.y-33.7)*110.9];

// The village borders. In the file each point is written as the step from the point before it, which makes it much smaller.
// The browser keeps the file until its name changes: after a change of the borders, give the file the next number.
const loads=new Map;
function load(url){
 const unpack=json=>{for(const v of json)for(const r of v.g)for(let i=2;i<r.length;i++)r[i]+=r[i-2];return json};
 const get=async()=>{
  let kept=null;
  try{kept=await caches.open('shelter-map');const hit=await kept.match(url);if(hit)return unpack(await hit.json())}catch{}
  const r=await fetch(url);if(!r.ok)throw new Error('borders '+r.status);
  const copy=r.clone(),json=unpack(await r.json());
  try{for(const k of await kept.keys())await kept.delete(k);await kept.put(url,copy)}catch{}
  return json};
 if(!loads.has(url))loads.set(url,get().catch(e=>{loads.delete(url);throw e}));
 return loads.get(url)}

// village borders -> real outlines as Path2D in km, biggest first
function prepare(json){
 const mk=v=>{const path=new Path2D,b=[1e9,1e9,-1e9,-1e9],rings=[];
  for(const g of v.g){const ring=[];rings.push(ring);for(let i=0;i<g.length;i+=2){const p=P({x:35+g[i]/1e4,y:33+g[i+1]/1e4});ring.push(p);i?path.lineTo(p[0],p[1]):path.moveTo(p[0],p[1]);b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1])}path.closePath()}
  // far out: the same outline without the points closer than 200 m, much quicker to draw
  const low=new Path2D;for(const ring of rings){let q=ring[0];if(!q)continue;low.moveTo(q[0],q[1]);for(const p of ring)if(Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1])>.25){low.lineTo(p[0],p[1]);q=p}low.closePath()}
  return{low,n:v.n,i:v.i,cz:v.c,r:v.r||0,a:v.a||0,c:v.p?P({x:v.p[0],y:v.p[1]}):[(b[0]+b[2])/2,(b[1]+b[3])/2],path,b,rings}};
 const sea=json.find(v=>v.sea);
 return{villages:json.filter(v=>!v.sea).map(mk).sort((a,b)=>b.a-a.a),sea:sea?mk(sea):null}}

// A cluster is the villages where its schools are. Where these do not touch, the villages between them that
// have no public school are added, so that the cluster shows as one piece. Changes nothing but the drawing.
// lists: Map of cluster name -> village codes; the villages are added to these lists
function connect(villages,lists){
 const at=new Map,near=villages.map(()=>new Map),index=new Map(villages.map((v,i)=>[v.i,i])),owner=new Map;
 villages.forEach((v,i)=>{for(const r of v.rings)for(const p of r){const k=p[0]+','+p[1],l=at.get(k);l?l.includes(i)||l.push(i):at.set(k,[i])}});
 for(const l of at.values())if(l.length>1)for(const a of l)for(const b of l)if(a!==b)near[a].set(b,(near[a].get(b)||0)+1);
 // neighbours share a border, not just one point
 const next=near.map(m=>[...m].filter(e=>e[1]>1).map(e=>e[0]));
 for(const[name,codes]of lists)for(const c of codes)if(index.has(c))owner.set(index.get(c),name);
 const piece=(own,from)=>{const got=new Set([from]),todo=[from];while(todo.length)for(const n of next[todo.pop()])if(own.has(n)&&!got.has(n)){got.add(n);todo.push(n)}return got};
 for(const[name,codes]of lists){
  const own=new Set(codes.filter(c=>index.has(c)).map(c=>index.get(c)));
  for(;;){
   // from each piece, the way to another piece over the least land
   let best=null;const left=new Set(own);
   while(left.size){
    const from=piece(own,left.values().next().value);for(const i of from)left.delete(i);if(from.size===own.size)break;
    const cost=new Map([...from].map(i=>[i,0])),back=new Map,done=new Set;
    for(;;){let u=-1,c=1e9;for(const[i,d]of cost)if(!done.has(i)&&d<c){c=d;u=i}
     if(u<0||best&&c>=best.c)break;done.add(u);
     if(own.has(u)&&!from.has(u)){const way=[];for(let q=back.get(u);!from.has(q);q=back.get(q))way.push(q);best={c,way};break}
     for(const n of next[u]){if(owner.has(n)&&owner.get(n)!==name)continue;const d=c+1+villages[n].a/20;if(!(cost.get(n)<=d)){cost.set(n,d);back.set(n,u)}}}}
   if(!best)break;
   for(const i of best.way){own.add(i);owner.set(i,name);codes.push(villages[i].i)}}}
 return lists}

// ---- symbols: one description for the canvas, the legends and the PDF
const LIGHT={green:'#08773b',orange:'#e07000',outl:'#5c2d00',door:'#5c2d00',blue:'#1b3f94',grey:'#747e85',war:'#f0c3bd',warl:'#a8301f',act:'#fde8ce',clu:'#eceee4',land:'#f8f8f5',sea:'#c9e1ec',edge:'#b3bfc0',ink:'#0e2a35',ring:'#ffffff',glyph:'#ffffff'};
const circle=r=>`M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;
// below r = 6 the inner drawing is left out: shape and colour stay
function parts(role,r){
 const full=r>=6,w=full?2:1;
 if(role==='green')return[{d:circle(r),fill:'green',stroke:'ring',w},full&&{d:`M${-r*.45} 0H${r*.45}M0 ${-r*.45}V${r*.45}`,stroke:'glyph',w:r*.22,cap:'round'}].filter(Boolean);
 if(role==='orange')return[{d:`M0 ${-r*1.5}L${r*1.45} ${-r*.3}V${r*1.15}H${-r*1.45}V${-r*.3}Z`,fill:'orange',stroke:'outl',w},full&&{d:`M${-r*.36} ${r*1.1}V${r*.1}H${r*.36}V${r*1.1}Z`,fill:'door'}].filter(Boolean);
 if(role==='blue'){const k=Math.min(2,r*.3),box=`M${-r+k} ${-r}H${r-k}Q${r} ${-r} ${r} ${-r+k}V${r-k}Q${r} ${r} ${r-k} ${r}H${-r+k}Q${-r} ${r} ${-r} ${r-k}V${-r+k}Q${-r} ${-r} ${-r+k} ${-r}Z`;
  return[{d:box,fill:'blue',stroke:'ring',w},full&&{d:`M0 ${-r*.4}C${-r*.3} ${-r*.65} ${-r*.6} ${-r*.6} ${-r*.65} ${-r*.5}V${r*.45}C${-r*.4} ${r*.35} ${-r*.2} ${r*.4} 0 ${r*.6}C${r*.2} ${r*.4} ${r*.4} ${r*.35} ${r*.65} ${r*.45}V${-r*.5}C${r*.6} ${-r*.6} ${r*.3} ${-r*.65} 0 ${-r*.4}Z`,fill:'glyph'}].filter(Boolean)}
 if(role==='war'){const d=`M${-r*.6} ${-r*.6}L${r*.6} ${r*.6}M${r*.6} ${-r*.6}L${-r*.6} ${r*.6}`;return[{d,stroke:'ring',w:r*.3+2,cap:'round'},{d,stroke:'ink',w:r*.3,cap:'round'}]}
 return[{d:circle(r*.75),fill:'grey',stroke:'ring',w},full&&{d:`M${-r*.35} 0H${r*.35}`,stroke:'glyph',w:r*.22}].filter(Boolean)}

// an <svg> string that follows the theme through the CSS names
function symbol(role,size=28){
 const v=k=>`var(--${k},${LIGHT[k]})`;
 return`<svg width="${size}" height="${size}" viewBox="-17 -18 34 34" aria-hidden="true" focusable="false">${parts(role,10).map(p=>`<path d="${p.d}" style="fill:${p.fill?v(p.fill):'none'}${p.stroke?`;stroke:${v(p.stroke)};stroke-width:${p.w};stroke-linejoin:round;stroke-linecap:${p.cap||'butt'}`:''}"/>`).join('')}</svg>`}

function drawSymbol(ctx,role,x,y,r,colours){
 const c=colours||LIGHT;ctx.save();ctx.translate(x,y);ctx.setLineDash([]);ctx.lineJoin='round';
 for(const p of parts(role,r)){const path=new Path2D(p.d);if(p.fill){ctx.fillStyle=c[p.fill]||LIGHT[p.fill];ctx.fill(path)}if(p.stroke){ctx.strokeStyle=c[p.stroke]||LIGHT[p.stroke];ctx.lineWidth=p.w;ctx.lineCap=p.cap||'butt';ctx.stroke(path)}}
 ctx.restore()}

const CSS=`:where(.cm-box){position:relative;overflow:hidden;min-height:420px}
.cm-canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;cursor:grab}
.cm-canvas:focus-visible{outline:3px solid var(--ink,#0e2a35);outline-offset:-3px}
.cm-zoom{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:6px;z-index:2}
.cm-zoom button{width:44px;height:44px;min-height:44px;padding:0;display:grid;place-items:center;font:600 22px/1 "IBM Plex Sans","Segoe UI",system-ui,sans-serif;color:var(--ink,#0e2a35);background:var(--ring,#fff);border:1px solid var(--grey,#747e85);border-radius:6px;cursor:pointer}
.cm-clear{position:absolute;left:8px;top:8px;height:44px;min-height:44px;padding:0 14px;font:600 15px/1 "IBM Plex Sans","Segoe UI",system-ui,sans-serif;color:var(--ink,#0e2a35);background:var(--ring,#fff);border:1px solid var(--grey,#747e85);border-radius:6px;cursor:pointer;z-index:2}
.cm-clear[hidden]{display:none}
.cm-clear:focus-visible,.cm-zoom button:focus-visible{outline:3px solid var(--ink,#0e2a35);outline-offset:2px}
.cm-box button.cm-school{position:absolute;width:44px;height:44px;min-height:44px;margin:-22px 0 0 -22px;padding:0;border:0;border-radius:50%;background:transparent;pointer-events:none;z-index:1}
.cm-box button.cm-school:focus{outline:none}
.cm-box button.cm-school:focus-visible{outline:3px solid var(--ink,#0e2a35);outline-offset:0}
.cm-tip{position:absolute;display:none;max-width:270px;width:max-content;background:var(--ring,#fff);color:var(--ink,#0e2a35);border:1px solid var(--grey,#747e85);border-radius:6px;padding:8px 10px;font-size:14px;line-height:1.4;pointer-events:none;z-index:3}
.cm-tip [lang=ar]{unicode-bidi:isolate}`;

const FONT='"IBM Plex Sans","Segoe UI",system-ui,sans-serif';
const escapeText=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let uid=0;

function ClusterMap(box,ground,on={}){
 if(!document.getElementById('cm-css')){const s=document.createElement('style');s.id='cm-css';s.textContent=CSS;document.head.appendChild(s)}
 const V=ground.villages||[],SEA=ground.sea||null,byCode=new Map(V.map(v=>[v.i,v]));
 // yellow line: the raw list from the guide ([lon,lat,...] as whole numbers) or points already in km
 const YL=(ground.yellow||[]).map(l=>{if(typeof l[0]!=='number')return l;const a=[];for(let i=0;i<l.length;i+=2)a.push(P({x:35+l[i]/1e4,y:33+l[i+1]/1e4}));return a}).filter(l=>l.length);
 const allLand=new Path2D,allLow=new Path2D;for(const v of V){allLand.addPath(v.path);allLow.addPath(v.low)}
 const still=matchMedia('(prefers-reduced-motion:reduce)');
 const abort=new AbortController,opt={signal:abort.signal};

 box.classList.add('cm-box');
 const canvas=document.createElement('canvas');canvas.className='cm-canvas';canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Map');
 const ctx=canvas.getContext('2d'),probe=document.createElement('canvas').getContext('2d');
 const marks=document.createElement('div');
 const zoomBox=document.createElement('div');zoomBox.className='cm-zoom';
 const tip=document.createElement('div');tip.className='cm-tip';tip.id='cm-tip-'+(++uid);tip.setAttribute('role','tooltip');
 const clear=document.createElement('button');clear.type='button';clear.className='cm-clear';clear.hidden=true;clear.textContent='\u2715 Clear cluster';
 box.append(canvas,marks,clear,zoomBox,tip);

 let W=0,H=0,cam={x:0,y:0,z:8},lastFit='all',pending=false,moved=false,destroyed=false,raf=0;
 let state={mode:'clusters',clusters:[],schools:[],arrows:[],war:new Set,note:'',dim:true};
 let byId=new Map,geo=[],villageCluster=new Map,selected=new Set,hover=null;
 let spreadKey='',spreadMap=new Map,strip=new Map;
 const buttons=new Map,freshAt=new Map,geoCache=new Map,widths=new Map;
 let col={...LIGHT},outside='#eee',pattern=null,dimFill='#eee';

 // ---- colours
 function colours(){
  const cs=getComputedStyle(box);for(const k in LIGHT)col[k]=cs.getPropertyValue('--'+k).trim()||LIGHT[k];
  const hex=c=>{probe.fillStyle='#000';probe.fillStyle=c;return probe.fillStyle},mix=(a,b,t)=>{a=hex(a);b=hex(b);if(a[0]!=='#'||b[0]!=='#')return a;return'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')};
  outside=mix(col.land,col.edge,.3);dimFill=mix(col.clu,col.land,.55);
  const t=document.createElement('canvas');t.width=t.height=8;const c=t.getContext('2d');c.fillStyle=col.warl;c.fillRect(0,0,3,8);pattern=ctx.createPattern(t,'repeat')}

 // ---- geometry
 const toScreen=p=>[(p[0]-cam.x)*cam.z+W/2,(p[1]-cam.y)*cam.z+H/2];
 const toKm=(x,y)=>[(x-W/2)/cam.z+cam.x,(y-H/2)/cam.z+cam.y];
 const inside=(path,p)=>probe.isPointInPath(path,p[0],p[1]);
 const grow=(b,p,r=0)=>{b[0]=Math.min(b[0],p[0]-r);b[1]=Math.min(b[1],p[1]-r);b[2]=Math.max(b[2],p[0]+r);b[3]=Math.max(b[3],p[1]+r);return b};
 const empty=()=>[1e9,1e9,-1e9,-1e9];
 const hasPlace=s=>!!(s.x&&s.y);
 const villageAt=(x,y)=>{const p=toKm(x,y);for(let i=V.length-1;i>=0;i--){const v=V[i];if(p[0]>=v.b[0]&&p[0]<=v.b[2]&&p[1]>=v.b[1]&&p[1]<=v.b[3]&&inside(v.path,p))return v}return null};

 // nearest point of a village outline to p, as [distance, point]
 function nearest(vill,p){
  let best=1e9,at=null;
  for(const v of vill)for(const ring of v.rings)for(let i=0,k=ring.length-1;i<ring.length;k=i++){
   const a=ring[k],b=ring[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1))),q=[a[0]+t*dx,a[1]+t*dy],d=Math.hypot(p[0]-q[0],p[1]-q[1]);
   if(d<best){best=d;at=q}}
  return[best,at]}
 // the shortest tree that joins the outlying schools to each other and to the villages
 function joins(vill,pts){
  if(!pts.length)return null;const path=new Path2D,seg=(a,b)=>{path.moveTo(a[0],a[1]);path.lineTo(b[0],b[1])};
  for(const p of pts)seg(p,[p[0]+1e-4,p[1]]); // a dot at each school
  // for each school not yet joined: how far it is from the tree, and the point to join it to
  const left=pts.map((p,i)=>{if(vill.length){const[d,q]=nearest(vill,p);return{p,d,q}}return{p,d:i?1e9:0,q:p}});
  while(left.length){let n=0;for(let i=1;i<left.length;i++)if(left[i].d<left[n].d)n=i;const[x]=left.splice(n,1);seg(x.p,x.q);
   for(const o of left){const d=Math.hypot(o.p[0]-x.p[0],o.p[1]-x.p[1]);if(d<o.d){o.d=d;o.q=x.p}}}
  return path}
 // half the width of the joins in km: about 150 m, and never too thin to see
 const reach=(c,z)=>Math.max(.15,(c.selected?8:c.active?5:2.5)/z);

 // one territory per cluster: its villages, with its schools outside them joined on
 function territories(){
  villageCluster=new Map;
  geo=state.clusters.map(c=>{
   const codes=(c.villages||[]).filter(i=>byCode.has(i)&&!villageCluster.has(i));for(const i of codes)villageCluster.set(i,c.name);
   const own=(c.schools||[]).map(id=>byId.get(id)).filter(s=>s&&hasPlace(s));
   const key=codes.join()+'|'+own.map(s=>s.id+':'+s.x+':'+s.y).join();
   let g=geoCache.get(c.name);
   if(!g||g.key!==key){
    const path=new Path2D,low=new Path2D,b=empty(),vill=codes.map(i=>byCode.get(i)),out=[];let lx=0,ly=0,la=0;
    for(const v of vill){path.addPath(v.path);low.addPath(v.low);grow(b,[v.b[0],v.b[1]]);grow(b,[v.b[2],v.b[3]]);const a=v.a||.1;lx+=v.c[0]*a;ly+=v.c[1]*a;la+=a}
    for(const s of own){const p=P(s);if(vill.some(v=>p[0]>=v.b[0]&&p[0]<=v.b[2]&&p[1]>=v.b[1]&&p[1]<=v.b[3]&&inside(v.path,p)))continue;out.push(p);grow(b,p,.15)}
    let at=la?[lx/la,ly/la]:null;
    // no village: the name goes to the school nearest to the middle
    if(!at&&out.length){const m=out.reduce((t,p)=>[t[0]+p[0]/out.length,t[1]+p[1]/out.length],[0,0]);at=out.reduce((a,p)=>Math.hypot(p[0]-m[0],p[1]-m[1])<Math.hypot(a[0]-m[0],a[1]-m[1])?p:a)}
    g={key,path,low,join:joins(vill,out),b,vill,at};geoCache.set(c.name,g)}
   return{c,g}});
  // idle first, so that the stronger outlines lie on top
  const rank=t=>(t.c.active?2:0)+(t.c.selected?1:0);geo.sort((a,b)=>rank(a)-rank(b))}
 // ---- where each school is drawn
 const isSel=s=>selected.has(s.cluster);
 // schools that would cover each other are moved apart. Positions are in pixels at zoom z, without the pan
 function spread(list,z){
  const pts=list.map(s=>{const p=P(s);return{id:s.id,x:p[0]*z,y:p[1]*z,x0:p[0]*z,y0:p[1]*z}});
  for(let n=0;n<300;n++){let still=true;for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){const a=pts[i],b=pts[j];let dx=b.x-a.x,dy=b.y-a.y;if(Math.abs(dx)>=34||Math.abs(dy)>=34)continue;let d=Math.hypot(dx,dy);if(d>=33.5)continue;if(d<.1){dx=1;dy=.3;d=1}const k=(34-d)/2/d*.5;a.x-=dx*k;a.y-=dy*k;b.x+=dx*k;b.y+=dy*k;still=false}if(still)break}
  return pts}
 function layout(){
  const list=state.schools.filter(isSel),placed=list.filter(hasPlace);
  const key=cam.z.toFixed(4)+'|'+placed.map(s=>s.id+':'+s.x+':'+s.y).join();
  if(key!==spreadKey){spreadKey=key;spreadMap=new Map(spread(placed,cam.z).map(p=>[p.id,p]))}
  // schools without a position: a strip in the top left corner
  strip=new Map;const per=Math.max(1,Math.floor((W-80)/44));
  list.filter(s=>!hasPlace(s)).forEach((s,i)=>strip.set(s.id,[30+(i%per)*44,100+Math.floor(i/per)*44]))}
 const fullMarks=()=>cam.z>=90;
 const smallR=()=>Math.max(3,Math.min(5,cam.z/12));
 // screen position and size of a school, or null
 function place(s){
  if(isSel(s)){const q=spreadMap.get(s.id);if(q)return{x:q.x-cam.x*cam.z+W/2,y:q.y-cam.y*cam.z+H/2,x0:q.x0-cam.x*cam.z+W/2,y0:q.y0-cam.y*cam.z+H/2,r:11,full:true};const t=strip.get(s.id);return t?{x:t[0],y:t[1],x0:t[0],y0:t[1],r:11,full:true}:null}
  if(!hasPlace(s))return null;const[x,y]=toScreen(P(s)),full=fullMarks();return{x,y,x0:x,y0:y,r:full?9:smallR(),full}}

 // ---- fitting
 function fitPoints(t){
  let pts=[],ids=[];
  const corners=b=>[[b[0],b[1]],[b[2],b[3]]];
  if(t&&t.cluster){const x=geo.find(g=>g.c.name===t.cluster);const own=state.schools.filter(s=>s.cluster===t.cluster||x?.c.schools?.includes(s.id));ids=own;pts=own.filter(hasPlace).map(P);if(x&&x.g.b[0]<=x.g.b[2])pts.push(...corners(x.g.b))}
  else if(t&&t.schools){const set=new Set(t.schools);ids=state.schools.filter(s=>set.has(s.id));pts=ids.filter(hasPlace).map(P)}
  else if(t&&t.villages){for(const c of t.villages){const v=byCode.get(c);if(v)pts.push(...corners(v.b))}}
  if(!pts.length){const all=state.schools.filter(hasPlace);pts=all.length?all.map(P):V.flatMap(v=>corners(v.b));ids=[]}
  return{pts,ids}}
 function applyFit(t){
  const{pts,ids}=fitPoints(t);if(!pts.length||!W||!H)return;
  const b=empty();for(const p of pts)grow(b,p);
  const own=ids.filter(isSel),lost=own.filter(s=>!hasPlace(s)).length,side=Math.max(28,Math.min(56,W*.08));
  const padL=side,padR=Math.max(side,60),padT=lost?100+44*Math.ceil(lost/Math.max(1,Math.floor((W-80)/44))):Math.max(side,selected.size?60:0),padB=60;
  const aw=Math.max(60,W-padL-padR),ah=Math.max(60,H-padT-padB);
  let z=Math.min(330,aw/Math.max(.3,b[2]-b[0]),ah/Math.max(.3,b[3]-b[1])),cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;
  // the schools that are moved apart must stay inside too
  const near=own.filter(hasPlace);
  if(near.length)for(let n=0;n<8;n++){
   const e=[b[0]*z,b[1]*z,b[2]*z,b[3]*z];for(const p of spread(near,z))grow(e,[p.x,p.y],18);
   const w=e[2]-e[0],h=e[3]-e[1];cx=(e[0]+e[2])/2/z;cy=(e[1]+e[3])/2/z;
   if(w<=aw+1&&h<=ah+1)break;z*=Math.max(.7,Math.min(.95,aw/w,ah/h))}
  cam={x:cx-(padL-padR)/2/z,y:cy-(padT-padB)/2/z,z};request()}
 // asked while the map is hidden: done as soon as it is shown
 function fit(target='all'){lastFit=target;moved=false;pending=!size();if(!pending)applyFit(target)}

 // ---- drawing
 function size(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=devicePixelRatio||1;if(!w||!h)return false;
  W=w;H=h;const pw=Math.round(w*d),ph=Math.round(h*d);if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}return true}
 const request=()=>{if(!raf&&!destroyed)raf=requestAnimationFrame(()=>{raf=0;render()})};
 // label boxes kept in a grid, so that checking for overlap stays quick
 let cells=new Map;
 const eachCell=(B,fn)=>{for(let i=Math.floor(B[0]/80);i<=Math.floor(B[2]/80);i++)for(let j=Math.floor(B[1]/80);j<=Math.floor(B[3]/80);j++)if(fn(i*4096+j))return true;return false};
 const taken=B=>eachCell(B,k=>cells.get(k)?.some(q=>B[0]<q[2]&&B[2]>q[0]&&B[1]<q[3]&&B[3]>q[1]));
 const take=B=>{eachCell(B,k=>{(cells.get(k)||cells.set(k,[]).get(k)).push(B)})};
 function label(text,x,y,font,fill,halo){
  ctx.font=font;const key=font+text;let w=widths.get(key);if(w===undefined){w=ctx.measureText(text).width;widths.set(key,w)}
  const B=[x-w/2-3,y-13,x+w/2+3,y+5];if(B[0]<4||B[2]>W-4||B[1]<4||B[3]>H-4||taken(B))return false;take(B);
  ctx.textAlign='center';ctx.lineJoin='round';ctx.strokeStyle=halo;ctx.lineWidth=3.5;ctx.strokeText(text,x,y);ctx.fillStyle=fill;ctx.fillText(text,x,y);return true}
 const width=(text,font)=>{ctx.font=font;return ctx.measureText(text).width};

 // the yellow line: where its name goes, and the line itself
 function yellowTag(k){
  if(!YL.length)return null;const vis=YL[0].map(toScreen).filter(p=>p[0]>80&&p[0]<W-80&&p[1]>40&&p[1]<H-40),p=vis[Math.floor(vis.length*.3)];if(!p)return null;
  ctx.font=`700 ${14*k}px ${FONT}`;const g=ctx.measureText('Yellow line').width/2+8*k,Y=p[1]-22*k;return{x:p[0],Y,g,box:[p[0]-g,Y-12*k,p[0]+g,Y+10*k]}}
 function yellow(k,tag){
  ctx.lineJoin=ctx.lineCap='round';
  for(const[c,q]of[['#3a2c00',6.5*k],['#ffd000',4*k]]){ctx.strokeStyle=c;ctx.lineWidth=q;for(const l of YL){ctx.beginPath();l.forEach((p,i)=>{const s=toScreen(p);i?ctx.lineTo(s[0],s[1]):ctx.moveTo(s[0],s[1])});ctx.stroke()}}
  if(tag){ctx.fillStyle='#ffd000';ctx.strokeStyle='#3a2c00';ctx.lineWidth=1.5*k;ctx.beginPath();ctx.roundRect(tag.box[0],tag.box[1],2*tag.g,22*k,4*k);ctx.fill();ctx.stroke();ctx.fillStyle='#231a00';ctx.font=`700 ${14*k}px ${FONT}`;ctx.textAlign='center';ctx.fillText('Yellow line',tag.x,tag.Y+4*k)}}

 // school symbols are drawn once into small pictures and then stamped
 const sprites=new Map;
 function stamp(role,x,y,r){
  const d=devicePixelRatio||1,key=role+r.toFixed(1)+'@'+d;let s=sprites.get(key);
  if(!s){const half=Math.ceil(r*1.6+3);s=document.createElement('canvas');s.width=s.height=Math.ceil(half*2*d);const c=s.getContext('2d');c.scale(d,d);drawSymbol(c,role,half,half,r,col);s.half=half;s.css=s.width/d;sprites.set(key,s)}
  ctx.drawImage(s,x-s.half,y-s.half,s.css,s.css)}

 // an arrow curves a little and stops at the edge of the school it points to
 function curve(a,b){
  const m=[(a.x+b.x)/2+(b.y-a.y)*.18,(a.y+b.y)/2-(b.x-a.x)*.18];
  const toward=(p,q,n)=>{const d=Math.hypot(q[0]-p.x,q[1]-p.y)||1,k=Math.min(n,d*.6)/d;return[p.x+(q[0]-p.x)*k,p.y+(q[1]-p.y)*k]};
  return{a:toward(a,m,a.r*1.2+2),m,b:toward(b,m,b.r*1.45+3)}}
 function arrows(now){
  let again=false;
  for(const w of state.arrows){
   const s=byId.get(w.from),h=byId.get(w.to);if(!s||!h)continue;const a=place(s),b=place(h);if(!a||!b||Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r)continue;
   const q=curve(a,b),small=!a.full&&!b.full;
   ctx.globalAlpha=state.dim!==false&&selected.size&&!isSel(s)&&!isSel(h)?.25:1;
   const line=()=>{ctx.beginPath();ctx.moveTo(q.a[0],q.a[1]);ctx.quadraticCurveTo(q.m[0],q.m[1],q.b[0],q.b[1]);ctx.stroke()};
   ctx.lineCap='butt';ctx.strokeStyle=col.ring;ctx.lineWidth=small?3:4.5;ctx.setLineDash([]);line();
   ctx.strokeStyle=col.ink;ctx.lineWidth=small?1.2:2;ctx.setLineDash(small?[]:[6,5]);line();ctx.setLineDash([]);
   const d=Math.hypot(q.b[0]-q.m[0],q.b[1]-q.m[1])||1,ux=(q.b[0]-q.m[0])/d,uy=(q.b[1]-q.m[1])/d,n=small?6:10;
   ctx.beginPath();ctx.moveTo(q.b[0]+ux*2,q.b[1]+uy*2);ctx.lineTo(q.b[0]-ux*n-uy*n*.55,q.b[1]-uy*n+ux*n*.55);ctx.lineTo(q.b[0]-ux*n+uy*n*.55,q.b[1]-uy*n-ux*n*.55);ctx.closePath();ctx.fillStyle=col.ink;ctx.fill();
   const t0=freshAt.get(w.from+'>'+w.to);
   if(w.fresh&&t0!==undefined&&now-t0<3000&&!still.matches){again=true;
    for(let i=0;i<3;i++){const t=((now-t0)/1100+i/3)%1,u=1-t,x=u*u*q.a[0]+2*u*t*q.m[0]+t*t*q.b[0],y=u*u*q.a[1]+2*u*t*q.m[1]+t*t*q.b[1];ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fillStyle=col.ink;ctx.fill();ctx.strokeStyle=col.ring;ctx.lineWidth=1.5;ctx.stroke()}}
   ctx.globalAlpha=1}
  return again}

 // ground, territories and war areas are kept as one picture, a bit wider than the screen, so that moving the map is quick
 const base=document.createElement('canvas'),bg=base.getContext('2d');let version=0,kept=null,zoomed=-1e9,settle=0;
 function background(d,z){
  const mx=Math.round(W*.2),my=Math.round(H*.2),key=[z,version,W,H,d].join();
  let dx=kept?(kept.x-cam.x)*z:0,dy=kept?(kept.y-cam.y)*z:0;
  if(kept&&kept.z!==z&&kept.rest===[version,W,H,d].join()&&performance.now()-zoomed<150){
   const s=z/kept.z;if(s>.4&&s<2.5){ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle=SEA?outside:col.sea;ctx.fillRect(0,0,W,H);ctx.drawImage(base,dx+W/2-(W/2+mx)*s,dy+H/2-(H/2+my)*s,(W+2*mx)*s,(H+2*my)*s);return}}
  if(!kept||kept.key!==key||Math.abs(dx)>mx||Math.abs(dy)>my){
   const w=W+2*mx,h=H+2*my,ox=w/2-cam.x*z,oy=h/2-cam.y*z;base.width=Math.round(w*d);base.height=Math.round(h*d);
   const seen=V.filter(v=>v.b[2]*z+ox>0&&v.b[0]*z+ox<w&&v.b[3]*z+oy>0&&v.b[1]*z+oy<h);
   land(bg,d,z,ox,oy,w,h,seen);territory(bg,d,z,ox,oy,w,h);war(bg,d,z,ox,oy,seen);kept={key,rest:[version,W,H,d].join(),z,x:cam.x,y:cam.y};dx=dy=0}
  ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(base,Math.round((dx-mx)*d),Math.round((dy-my)*d))}

 function land(g,d,z,ox,oy,w,h,seen){
  g.setTransform(d,0,0,d,0,0);g.fillStyle=SEA?outside:col.sea;g.fillRect(0,0,w,h);
  g.setTransform(d*z,0,0,d*z,d*ox,d*oy);g.lineJoin='round';
  if(SEA){g.fillStyle=col.sea;g.fill(SEA.path)}
  g.fillStyle=col.land;g.strokeStyle=col.edge;g.lineWidth=(z>12?1:.45)/z;
  const far=z<10;
  if(seen.length>V.length*.6){g.fill(far?allLow:allLand);for(const v of seen)g.stroke(far?v.low:v.path)}
  else for(const v of seen){const p=far?v.low:v.path;g.fill(p);g.stroke(p)}}

 function territory(g,d,z,ox,oy,w,h){
  g.setTransform(d*z,0,0,d*z,d*ox,d*oy);g.lineJoin=g.lineCap='round';
  const dimming=state.dim!==false&&selected.size;
  for(const{c,g:t}of geo){
   if(t.b[2]*z+ox<-20||t.b[0]*z+ox>w+20||t.b[3]*z+oy<-20||t.b[1]*z+oy>h+20)continue;
   const dim=dimming&&!c.selected&&!c.active,far=Math.max(.6,Math.min(1,z/20)),wide=2*reach(c,z);
   const line=(c.active?(c.selected?11:8):c.selected?7:dim?2.4:3.6)*far/z;
   // the outline first, then the fill over its inner half: one line round the whole shape, none inside
   g.strokeStyle=c.active?col.outl:c.selected?col.ink:col.grey;
   const shape=z<10?t.low:t.path;g.lineWidth=line;g.stroke(shape);
   if(t.join){g.lineWidth=wide+line;g.stroke(t.join)}
   const fill=c.active?col.act:dim?dimFill:col.clu;g.fillStyle=g.strokeStyle=fill;g.fill(shape);
   if(z>7){g.strokeStyle=col.edge;g.lineWidth=.8/z;g.stroke(shape);g.strokeStyle=fill}
   if(t.join){g.lineWidth=wide;g.stroke(t.join)}}}
 function war(g,d,z,ox,oy,seen){
  if(!state.war.size)return;const l=seen.filter(v=>state.war.has(v.i));if(!l.length)return;
  g.setTransform(d*z,0,0,d*z,d*ox,d*oy);
  pattern.setTransform(new DOMMatrix().scale(1/z).rotate(45));
  for(const v of l){g.fillStyle=col.war;g.fill(v.path);g.fillStyle=pattern;g.fill(v.path)}
  g.strokeStyle=col.warl;g.lineWidth=(z>12?1.8:.9)/z;for(const v of l)g.stroke(v.path)}

 const BOLD=`600 13px ${FONT}`;
 // one name for the sea, in open water and clear of everything else
 function seaName(z,seen){
  if(!SEA)return;const font=`italic 500 14px ${FONT}`,want=toScreen(P({x:35.28,y:34.05}));
  const wet=(x,y)=>{const p=toKm(x,y);return inside(SEA.path,p)&&!seen.some(v=>p[0]>=v.b[0]&&p[0]<=v.b[2]&&p[1]>=v.b[1]&&p[1]<=v.b[3]&&inside(v.path,p))};
  for(const lines of[['Mediterranean Sea'],['Mediterranean','Sea']]){
   const w=Math.max(...lines.map(t=>width(t,font)))/2+6,up=16,down=8+(lines.length-1)*17,spots=[];
   for(let y=up+6;y<H-down-6;y+=24)for(let x=w+6;x<W-w-6;x+=24)spots.push([x,y,Math.hypot(x-want[0],y-want[1])]);
   spots.sort((a,b)=>a[2]-b[2]);
   for(const[x,y]of spots){const B=[x-w,y-up,x+w,y+down];if(taken(B)||![B[0],x-w/2,x,x+w/2,B[2]].every(i=>wet(i,B[1])&&wet(i,y)&&wet(i,B[3])))continue;
    take(B);ctx.font=font;ctx.textAlign='center';ctx.fillStyle=col.ink;lines.forEach((t,i)=>ctx.fillText(t,x,y+i*17));return}}}
 // caza names, for the places where there is no room for anything more exact
 function cazaNames(skip,marks){
  const G=new Map;for(const v of V)if(v.cz&&!skip.has(v.cz)){const g=G.get(v.cz)||G.set(v.cz,[0,0,0]).get(v.cz),a=v.a||.1;g[0]+=v.c[0]*a;g[1]+=v.c[1]*a;g[2]+=a}
  // Beirut, then biggest first. Of a few places near the middle, the one over the fewest schools.
  // A name never moves more than 5 km from its real place: with no room there, it is left out
  const far=Math.min(28,5*cam.z);
  for(const[n,g]of[...G].sort((a,b)=>(b[0]==='Beirut')-(a[0]==='Beirut')||b[1][2]-a[1][2])){
   const[x,y]=toScreen([g[0]/g[2],g[1]/g[2]]),w=width(n,BOLD)/2;if(x<0||x>W||y<0||y>H)continue;
   const spots=[0,-far/2,far/2,-far,far].map(dy=>({dy,n:marks.filter(m=>Math.abs(m.x-x)<w&&Math.abs(m.y-(y+dy-4))<9).length})).sort((a,b)=>a.n-b.n);
   for(const s of spots)if(label(n,x,y+s.dy,BOLD,col.ink,col.land))break}}
 // names that lie under the school marks
 function names(z,seen){
  if(state.mode==='villages'){if(z>=13)villageNames(seen,z,col.ink,col.land);return}
  const chosen=geo.filter(t=>t.c.selected),mine=new Set(chosen.flatMap(t=>t.g.vill));
  for(const{c,g}of chosen)villageNames(seen.filter(v=>g.vill.includes(v)),z,col.ink,c.active?col.act:col.clu);
  if(z>=30&&selected.size)villageNames(seen.filter(v=>!mine.has(v)),z,col.ink,col.land)}
 // cluster names only where they fit without touching anything: the ones in shelter use first
 function clusterNames(z,marks){
  const named=new Set;
  for(let i=geo.length-1;i>=0;i--){const{c,g}=geo[i];if(c.selected||!g.at)continue;
   const w=width(c.name,BOLD)/2+4;if(g.vill.length&&(g.b[2]-g.b[0])*z<w*2)continue;
   const p=toScreen(g.at);
   for(const dy of[4,-12,20]){
    // all of it inside the cluster's own villages
    if(g.vill.length&&![[-w,-13],[w,-13],[-w,4],[w,4]].every(q=>inside(g.path,toKm(p[0]+q[0],p[1]+dy+q[1]))))continue;
    if(marks.some(m=>Math.abs(m.x-p[0])<w+m.r&&Math.abs(m.y-(p[1]+dy-4))<9+m.r))continue;
    if(label(c.name,p[0],p[1]+dy,BOLD,col.ink,c.active?col.act:col.clu)){for(const v of g.vill)named.add(v.cz);break}}}
  return named}
 function villageNames(list,z,fill,halo){
  for(const v of list){if(!v.n||v.a*z*z<3600)continue;const[x,y]=toScreen(v.c);if(x<0||x>W||y<0||y>H)continue;for(const dy of[0,20,-20,36])if(label(v.n,x,y+dy,BOLD,fill,halo))break}}
 const ORDER={grey:0,war:1,blue:2,green:3,orange:4};
 function render(){
  if(destroyed||!size())return;
  const d=devicePixelRatio||1,z=cam.z,ox=W/2-cam.x*z,oy=H/2-cam.y*z;
  const seen=V.filter(v=>v.b[2]*z+ox>0&&v.b[0]*z+ox<W&&v.b[3]*z+oy>0&&v.b[1]*z+oy<H);
  layout();cells=new Map;
  background(d,z);
  ctx.setTransform(d,0,0,d,0,0);ctx.lineCap='butt';ctx.direction='ltr';

  const shown=[];for(const s of state.schools){const p=place(s);if(p&&p.x>-30&&p.y>-30&&p.x<W+30&&p.y<H+30)shown.push({s,p,sel:isSel(s)})}
  shown.sort((a,b)=>a.sel-b.sel||(ORDER[a.s.role]??0)-(ORDER[b.s.role]??0));
  // lines back to the real place
  ctx.strokeStyle=ctx.fillStyle=col.ink;ctx.lineWidth=1;
  for(const{p}of shown)if(Math.hypot(p.x-p.x0,p.y-p.y0)>6){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x0,p.y0);ctx.stroke();ctx.beginPath();ctx.arc(p.x0,p.y0,2.5,0,7);ctx.fill()}
  // places that labels must leave free
  take([W-60,0,W,160]);if(!clear.hidden)take([0,0,clear.offsetWidth+14,58]);if(strip.size)take([0,54,150,82]);
  const noteFont=`600 14px ${FONT}`,noteW=state.note?Math.min(W-16,width(state.note,noteFont)+24):0,noteBox=[W-10-noteW,H-38,W-10,H-10];
  if(noteW)take(noteBox);take([0,H-44,130,H]);
  for(const{p,sel}of shown)if(p.full||sel)take([p.x-p.r-3,p.y-p.r-6,p.x+p.r+3,p.y+p.r+4]);
  const k=z<9?.6:1,tag=yellowTag(k);if(tag)take(tag.box);
  names(z,seen);
  const again=arrows(performance.now());
  // far out, marks of one colour that fall on the same spot are drawn once
  const marks=[],spot=new Set;
  for(const{s,p}of shown){if(p.full)continue;if(z<25&&s.role!=='orange'){const k=s.role+Math.round((p.x-ox)/5)+','+Math.round((p.y-oy)/5);if(spot.has(k)){p.skip=true;continue}spot.add(k)}marks.push(p)}
  const dimming=state.dim!==false&&selected.size;
  // hundreds of small marks: one path for each role, much quicker than drawing them one by one
  const batch=new Map;
  for(const{s,p,sel}of shown){if(p.full||p.skip)continue;const key=s.role+(dimming&&!sel?'-':'');let q=batch.get(key);if(!q)batch.set(key,q={role:s.role,dim:dimming&&!sel,r:p.r,path:new Path2D,shape:parts(s.role,p.r).map(x=>({...x,w:p.r<=3.5&&x.fill?.6:x.w,one:new Path2D(x.d),all:new Path2D}))});const m=new DOMMatrix([1,0,0,1,p.x,p.y]);for(const x of q.shape)x.all.addPath(x.one,m)}
  ctx.lineJoin='round';
  for(const q of batch.values()){ctx.globalAlpha=q.dim?.3:1;for(const x of q.shape){if(x.fill){ctx.fillStyle=col[x.fill];ctx.fill(x.all)}if(x.stroke){ctx.strokeStyle=col[x.stroke];ctx.lineWidth=x.w;ctx.lineCap=x.cap||'butt';ctx.stroke(x.all)}}}
  ctx.lineCap='butt';
  for(const{s,p,sel}of shown){ctx.globalAlpha=dimming&&!sel?.3:1;if(p.full)stamp(s.role,p.x,p.y,p.r);
   if(hover===s.id){ctx.strokeStyle=col.ink;ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,p.r*1.5+4,0,7);ctx.stroke()}}
  ctx.globalAlpha=1;
  if(YL.length)yellow(k,tag);
  // cluster and caza names go on top of the small marks
  if(state.mode==='villages'){if(z<13)cazaNames(new Set,marks)}
  else{
   const named=clusterNames(z,marks);if(!selected.size&&z<30)cazaNames(named,marks)}
  seaName(z,seen);

  if(strip.size){ctx.font=`600 13px ${FONT}`;ctx.textAlign='left';ctx.lineJoin='round';ctx.strokeStyle=col.land;ctx.lineWidth=4;ctx.strokeText('No map position',12,74);ctx.fillStyle=col.ink;ctx.fillText('No map position',12,74)}
  // scale bar
  const km=[50,20,10,5,2,1,.5,.2,.1,.05].find(v=>v*z<=110)||.05,len=km*z,text=km<1?km*1000+' m':km+' km';
  ctx.lineCap='butt';for(const[c,w]of[[col.land,5],[col.ink,2]]){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(14,H-14);ctx.lineTo(14+len,H-14);ctx.stroke()}
  ctx.font=`600 13px ${FONT}`;ctx.textAlign='left';ctx.lineJoin='round';ctx.strokeStyle=col.land;ctx.lineWidth=3.5;ctx.strokeText(text,14,H-21);ctx.fillStyle=col.ink;ctx.fillText(text,14,H-21);
  if(noteW){const y=strip.size||noteBox[0]>150?noteBox[1]:H-72;ctx.fillStyle=col.ink;ctx.beginPath();ctx.roundRect(noteBox[0],y,noteW,28,4);ctx.fill();ctx.fillStyle=col.ring;ctx.font=noteFont;ctx.textAlign='center';ctx.fillText(state.note,noteBox[0]+noteW/2,y+19,noteW-12)}

  placeButtons();if(hover!==null&&tip.dataset.id===String(hover))moveTip();
  if(again)request()}

 // ---- keyboard and screen reader: one button for each school of the selected cluster
 function syncButtons(){
  const list=state.mode==='villages'?[]:state.schools.filter(isSel),keep=new Set(list.map(s=>s.id));
  for(const[id,b]of buttons)if(!keep.has(id)){b.remove();buttons.delete(id)}
  for(const s of list){let b=buttons.get(s.id);
   if(!b){b=document.createElement('button');b.type='button';b.className='cm-school';const id=s.id;
    b.addEventListener('click',()=>{const q=byId.get(id);if(q){tap(q);if(q.can===false)showTip(q)}});
    b.addEventListener('focus',()=>{const q=byId.get(id);if(!q)return;layout();const p=place(q);if(p&&(p.x<30||p.y<30||p.x>W-30||p.y>H-30)){cam.x+=(p.x-W/2)/cam.z;cam.y+=(p.y-H/2)/cam.z;moved=true}hover=id;render();showTip(q)});
    b.addEventListener('blur',()=>hideTip());
    buttons.set(s.id,b);marks.appendChild(b)}
   b.setAttribute('aria-label',s.label||String(s.id));b.setAttribute('aria-describedby',tip.id);
   s.can===false?b.setAttribute('aria-disabled','true'):b.removeAttribute('aria-disabled')}}
 function placeButtons(){for(const[id,b]of buttons){const s=byId.get(id),p=s&&place(s);if(!p){b.style.display='none';continue}b.style.display='';
   // never outside the box: the browser would scroll the box to show a focused button
   b.style.left=Math.max(22,Math.min(W-22,p.x))+'px';b.style.top=Math.max(22,Math.min(H-22,p.y))+'px'}}

 // ---- tip
 let tipAt=null;
 function moveTip(){
  let x,y,r=11;if(tipAt){[x,y]=tipAt}else{const s=byId.get(hover),p=s&&place(s);if(!p)return hideTip();x=p.x;y=p.y;r=p.r}
  const w=tip.offsetWidth,h=tip.offsetHeight,above=y-r*1.5-6-h;
  tip.style.left=Math.max(6,Math.min(W-w-6,x-w/2))+'px';tip.style.top=Math.max(4,above>=4?above:Math.min(H-h-4,y+r+10))+'px'}
 function showTip(s){if(!s.tip)return;tipAt=null;hover=s.id;tip.dataset.id=String(s.id);if(tip.was!==s.tip){tip.was=s.tip;tip.innerHTML=s.tip}tip.style.display='block';moveTip()}
 function showName(key,text,x,y){tipAt=[x,y];tip.dataset.id=key;tip.was=null;tip.textContent=text;tip.style.display='block';moveTip()}
 function hideTip(){const had=hover!==null;hover=null;tipAt=null;tip.dataset.id='';tip.style.display='none';if(had)request()}

 // ---- pointer
 function schoolAt(x,y,touch){
  let best=null,bd=1e9;
  for(const s of state.schools){const p=place(s);if(!p)continue;const d=Math.hypot(p.x-x,p.y-y),reach=p.full?22:touch?16:9;
   const score=d+(isSel(s)?0:selected.size?30:0);if(d<=reach&&score<bd){bd=score;best=s}}
  return best}
 const clusterKnown=n=>geo.some(t=>t.c.name===n);
 // what a tap or the pointer is on
 function at(x,y,touch){
  if(state.mode==='villages'){const v=villageAt(x,y);return v?{village:v}:null}
  const s=schoolAt(x,y,touch);if(s)return clusterKnown(s.cluster)&&!selected.has(s.cluster)?{cluster:s.cluster,school:s}:{school:s};
  const v=villageAt(x,y),p=toKm(x,y);let n=v&&villageCluster.get(v.i);
  if(!n)for(let i=geo.length-1;i>=0&&!n;i--){const{c,g}=geo[i];if(!g.join)continue;probe.lineCap=probe.lineJoin='round';probe.lineWidth=2*Math.max(reach(c,cam.z),8/cam.z);if(probe.isPointInStroke(g.join,p[0],p[1]))n=c.name}
  return n?{cluster:n,village:v}:null}
 function tap(s){clusterKnown(s.cluster)&&!selected.has(s.cluster)?on.cluster?.(s.cluster):on.school?.(s.id)}
 function click(x,y,touch){
  const h=at(x,y,touch);hideTip();
  if(!h)return on.empty?.();
  if(state.mode==='villages')return on.village?.(h.village.i);
  // a second tap on the ground of the selected cluster clears it. Not while its schools are being chosen: a near miss would do it
  if(h.cluster){if(!selected.has(h.cluster))on.cluster?.(h.cluster);else if(!geo.some(t=>t.c.name===h.cluster&&t.c.active))on.cluster?.('');return}
  const s=h.school;on.school?.(s.id);const now=byId.get(s.id);if(touch&&now&&now.can===false){showTip(now);request()}}
 function zoom(k,x=W/2,y=H/2){
  if(!W)return;const p=toKm(x,y),z=Math.max(2,Math.min(2000,cam.z*k));cam={z,x:p[0]-(x-W/2)/z,y:p[1]-(y-H/2)/z};moved=true;zoomed=performance.now();clearTimeout(settle);settle=setTimeout(request,160);request()}
 const pan=(dx,dy)=>{cam.x-=dx/cam.z;cam.y-=dy/cam.z;moved=true;request()};

 const pointers=new Map;let drag=null;
 const xy=e=>{const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 canvas.addEventListener('pointerdown',e=>{
  if(e.button)return;try{canvas.setPointerCapture(e.pointerId)}catch{}
  const p=xy(e);pointers.set(e.pointerId,p);drag=pointers.size===1?{x:p[0],y:p[1],moved:false}:{moved:true};if(pointers.size>1)hideTip()},opt);
 canvas.addEventListener('pointermove',e=>{
  const p=xy(e),q=pointers.get(e.pointerId),touch=e.pointerType==='touch';
  if(!q){if(touch)return;
   const h=at(p[0],p[1],false);canvas.style.cursor=h&&(!h.school||h.school.can!==false||h.cluster)?'pointer':'grab';
   if(h?.school&&!h.cluster){if(hover!==h.school.id||tip.style.display==='none'){showTip(h.school);request()}}
   else if(h?.cluster&&!selected.has(h.cluster)){hover=null;showName('c',h.cluster,p[0],p[1]);request()}
   else if(state.mode==='villages'&&h?.village?.n){showName('v',h.village.n,p[0],p[1])}
   else if(tip.style.display!=='none')hideTip();
   return}
  if(pointers.size>1){
   // two fingers: zoom around the middle and follow it
   const other=[...pointers].find(([k])=>k!==e.pointerId)[1],a=Math.hypot(q[0]-other[0],q[1]-other[1]),b=Math.hypot(p[0]-other[0],p[1]-other[1]);
   pointers.set(e.pointerId,p);pan((p[0]-q[0])/2,(p[1]-q[1])/2);if(a>10&&b>10)zoom(b/a,(p[0]+other[0])/2,(p[1]+other[1])/2);return}
  if(!drag.moved){const dx=p[0]-drag.x,dy=p[1]-drag.y;if(Math.hypot(dx,dy)<(touch?10:5))return;
   // one finger going up or down scrolls the page, unless a cluster is selected
   if(touch&&!selected.size&&Math.abs(dy)>Math.abs(dx)){drag.moved=true;return}
   drag.moved=true;hideTip();canvas.style.cursor='grabbing'}
  pointers.set(e.pointerId,p);pan(p[0]-q[0],p[1]-q[1])},opt);
 canvas.addEventListener('pointerup',e=>{
  if(!pointers.delete(e.pointerId))return;canvas.style.cursor='grab';
  if(!pointers.size&&drag&&!drag.moved){const p=xy(e);click(p[0],p[1],e.pointerType==='touch')}},opt);
 canvas.addEventListener('pointercancel',e=>pointers.delete(e.pointerId),opt);
 canvas.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch'&&!pointers.size&&!marks.contains(document.activeElement))hideTip()},opt);
 canvas.addEventListener('touchmove',e=>{if(e.touches.length>1||selected.size)e.preventDefault()},{passive:false,signal:abort.signal});
 canvas.addEventListener('wheel',e=>{e.preventDefault();hideTip();const p=xy(e);zoom(Math.exp(-e.deltaY*(e.deltaMode?.05:.0015)),p[0],p[1])},{passive:false,signal:abort.signal});
 box.addEventListener('keydown',e=>{
  if(e.target!==canvas&&!marks.contains(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key,step={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[k];
  if(step)pan(...step);else if(k==='+'||k==='=')zoom(1.5);else if(k==='-'||k==='_')zoom(1/1.5);else if(k==='0')fit('all');else if(k==='Escape'){if(tip.style.display==='block')hideTip();else if(selected.size)unselect()}else return;
  e.preventDefault()},opt);
 for(const[text,name,fn]of[['+','Zoom in',()=>zoom(1.6)],['\u2212','Zoom out',()=>zoom(1/1.6)],['<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>','Show the whole map',()=>fit('all')]]){
  const b=document.createElement('button');b.type='button';b.innerHTML=text;b.setAttribute('aria-label',name);b.title=name;b.addEventListener('click',fn,opt);zoomBox.appendChild(b)}

 const unselect=()=>{canvas.focus({preventScroll:true});on.cluster?.('')};clear.addEventListener('click',unselect,opt);

 // ---- size and theme
 const observer=new ResizeObserver(()=>{const w=W,h=H;if(!size())return;if(pending||!moved&&(W!==w||H!==h)){pending=false;applyFit(lastFit)}render()});observer.observe(box);
 const theme=()=>{colours();sprites.clear();version++;request()};
 const themeWatch=new MutationObserver(theme);themeWatch.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class']});
 matchMedia('(prefers-color-scheme:dark)').addEventListener('change',theme,opt);
 document.fonts?.ready.then(()=>{widths.clear();request()});
 colours();

 function set(next){
  state={mode:'clusters',clusters:[],schools:[],arrows:[],note:'',dim:true,...next};
  state.war=new Set(next.war||[]);
  byId=new Map(state.schools.map(s=>[s.id,s]));
  selected=new Set(state.mode==='villages'?[]:state.clusters.filter(c=>c.selected).map(c=>c.name));
  if(state.mode==='villages')state.clusters=[];
  territories();spreadKey='';version++;
  const live=new Set,now=performance.now();
  for(const a of state.arrows)if(a.fresh){const k=a.from+'>'+a.to;live.add(k);if(!freshAt.has(k))freshAt.set(k,now)}
  for(const k of freshAt.keys())if(!live.has(k))freshAt.delete(k);
  canvas.style.touchAction=selected.size?'none':'pan-y';
  const chosen=[...selected];clear.hidden=!chosen.length||!on.cluster;clear.setAttribute('aria-label',`Clear cluster ${chosen.join(', ')} and show all of Lebanon`);
  canvas.setAttribute('aria-label',(state.mode==='villages'?'Map of the villages.':chosen.length?`Map of cluster ${chosen.join(', ')}. Press Tab to reach its schools.`:'Map of the school clusters. Choose a cluster on the map or in the list.')+(state.note?' '+state.note+'.':'')+' Plus and minus zoom, arrow keys move, 0 shows everything.');
  syncButtons();
  const s=hover!==null&&byId.get(hover);if(hover!==null){s&&tip.style.display!=='none'?showTip(s):hideTip()}
  request()}

 function draw(){colours();sprites.clear();version++;if(raf){cancelAnimationFrame(raf);raf=0}if(size()&&!moved){pending=false;applyFit(lastFit)}if(raf){cancelAnimationFrame(raf);raf=0}render()}
 function destroy(){destroyed=true;cancelAnimationFrame(raf);clearTimeout(settle);abort.abort();observer.disconnect();themeWatch.disconnect();canvas.remove();marks.remove();clear.remove();zoomBox.remove();tip.remove();box.classList.remove('cm-box')}
 return{set,fit,draw,destroy}}

ClusterMap.project=P;
ClusterMap.prepare=prepare;
ClusterMap.connect=connect;
ClusterMap.load=()=>load('borders-1.json');
ClusterMap.symbol=symbol;
ClusterMap.drawSymbol=drawSymbol;
window.ClusterMap=ClusterMap;
})();
