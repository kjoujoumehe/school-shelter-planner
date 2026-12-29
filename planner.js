// School shelter planner. Loaded by app.js after sign-in; the school list comes from the server, never from this public site.
{
const S=window.SHELTER,MAY=S.user.role!=='viewer',ADMIN=S.user.role==='admin',OK='shelter-opts-'+S.user.id;let D=[];
// Places in a building: what it really housed on 15 May 2026 if it was full then; at least that if it still had room; otherwise classrooms x people per classroom
const spaces=(s,o)=>{const e=s.rm*o.ppr;return!o.real||!s.hk?e:s.hf?s.hk:Math.max(s.hk,e)};
const km=(a,b)=>{const r=Math.PI/180,x=(b.x-a.x)*r*Math.cos((a.y+b.y)/2*r),y=(b.y-a.y)*r;return Math.sqrt(x*x+y*y)*6371};
const weak=s=>{const t=s.st,h=c=>t.includes(c);
  const min=s.sec?(h('i')?80:50):h('k')&&!h('e')&&!h('i')?30:h('i')&&!h('e')?30:h('k')?(h('i')?150:120):90;return s.am<min?min:0};
const planned=s=>s.pl;
// schools of the same region and stage within 20 km, worked out once
const nbs=new Map,near=(D,s)=>{let l=nbs.get(s.id);if(!l){l=D.filter(h=>h.id!==s.id&&h.a===s.a&&h.sec===s.sec&&h.x&&h.am>0).map(h=>[h,km(s,h)]).filter(q=>q[1]<=20).sort((a,b)=>a[1]-b[1]);nbs.set(s.id,l)}return l};
// Where everyone is after the activated plans. Plans are cumulative: each one starts from the result of the one before.
// grp[school] = groups of local students taught there: h home school, k shift now, o shift at home, n students
// gst[school] = displaced students taught there: s shelter, k shift, c stage, m boys, f girls, r radius. They are also counted in am/pm. late = groups still waiting
const KS=['k','e','i','s'],cells=c=>Object.fromEntries(KS.map(k=>[k,[0,1].map(j=>Math.max(0,Math.round(c&&c[k]&&c[k][j]||0)))])),stud=c=>KS.reduce((t,k)=>t+c[k][0]+c[k][1],0),plus=(a,b,x=1)=>{for(const k of KS){a[k][0]+=x*b[k][0];a[k][1]+=x*b[k][1]}return a};
// the share of the students that goes with q of the n people: rounded so that nobody is lost or invented
function shareOf(c,n,q){if(q>=n)return cells(c);const S=stud(c),T=Math.max(0,S-(n-q),Math.min(q,S,Math.round(S*q/n))),out=cells(),rest=[];let got=0;
  for(const k of KS)for(const j of[0,1]){const x=c[k][j]*q/n;out[k][j]=Math.floor(x);got+=out[k][j];rest.push([k,j,x-out[k][j]])}
  rest.sort((a,b)=>b[2]-a[2]);while(got<T){let any=0;for(const[k,j]of rest)if(got<T&&out[k][j]<c[k][j]){out[k][j]++;got++;any=1}if(!any)break}return out}
function replay(D,done){const st={am:{},pm:{},grp:{},gst:{},opened:{},left:new Set,host:new Set,wait:0,late:[]};
  for(const s of D){st.am[s.id]=s.am;st.pm[s.id]=s.pm;st.grp[s.id]=[];if(s.am)st.grp[s.id].push({h:s.id,k:'am',o:'am',n:s.am});if(s.pm)st.grp[s.id].push({h:s.id,k:'pm',o:'pm',n:s.pm})}
  const cap=Object.fromEntries(D.map(s=>[s.id,s.cap]));for(const p of done){carry(st,p);tidy(st,cap)}return st}
// A village became safe again after a later plan had given away the places its students had been moved to: they return to their own school, which nobody uses now
function tidy(st,cap){for(const id of[...st.host])for(const g of[...st.grp[id]||[]])if(g.h!==id&&g.n>0&&st.left.has(g.h)&&!st.opened[g.h]){const q=st.opened[id]?g.n:Math.min(g.n,Math.max(0,st[g.k][id]-(cap[id]||0)));if(q)shift(st,id,g.h,g.k,g.o,q,g.h,g.o)}}
const unhost=(st,h)=>{if(!(st.gst[h]||[]).length&&!(st.grp[h]||[]).some(e=>e.h!==h))st.host.delete(h)};
function shift(st,from,home,k,o,n,to,tk){const L=st.grp[from],g=L&&L.find(g=>g.h===home&&g.k===k&&(!o||g.o===o));if(!g||!st.grp[to])return;const q=Math.min(n,g.n);g.n-=q;st[k][from]-=q;if(!g.n)L.splice(L.indexOf(g),1);
  const T=st.grp[to],e=T.find(e=>e.h===home&&e.k===tk&&e.o===g.o);if(e)e.n+=q;else T.push({h:home,k:tk,o:g.o,n:q});st[tk][to]+=q;if(home!==to)st.host.add(to);unhost(st,from)}
function teachAt(st,h,x){const L=st.gst[h]||(st.gst[h]=[]),g=L.find(g=>g.s===x.s&&g.k===x.k&&g.c===x.c&&g.r===x.r);if(g){g.m+=x.m;g.f+=x.f}else L.push({s:x.s,k:x.k,c:x.c,m:x.m,f:x.f,r:x.r});st[x.k][h]=(st[x.k][h]||0)+x.m+x.f;st.host.add(h)}
// a shelter is emptied: its people leave, and so do their students wherever they are taught
function evacuate(st,id){delete st.opened[id];st.left.add(id);for(const h in st.gst){const L=st.gst[h],keep=L.filter(g=>g.s!==id);if(keep.length===L.length)continue;for(const g of L)if(g.s===id)st[g.k][h]-=g.m+g.f;st.gst[h]=keep;unhost(st,+h)}}
function carry(st,p){for(const e of p.evac||[])evacuate(st,e.id);
  for(const g of p.stu||[])shift(st,g.id,g.home,g.from,g.o,g.n,g.h,g.to);
  for(const m of p.moves){for(const g of m.go)shift(st,m.id,m.id,g.from,'',g.n,g.h,g.to);st.opened[m.id]={places:m.places,people:m.people};st.left.delete(m.id)}
  for(const x of p.reuse||[])if(st.opened[x.id])st.opened[x.id].people+=x.people;
  for(const x of p.gfix||[]){const L=st.gst[x.id]||[],g=L.find(g=>g.s===x.s&&g.k===x.k&&g.c===x.c&&g.m>=x.m&&g.f>=x.f);if(!g)continue;g.m-=x.m;g.f-=x.f;st[x.k][x.id]-=x.m+x.f;if(!g.m&&!g.f)L.splice(L.indexOf(g),1);unhost(st,x.id);teachAt(st,x.h,{s:x.s,k:x.to,c:x.c,m:x.m,f:x.f,r:g.r})}
  for(const x of p.gst||[])teachAt(st,x.h,{s:x.s,k:x.to,c:x.c,m:x.m,f:x.f,r:x.r});
  st.wait=p.short||0;st.late=p.late?p.late.map(x=>({...x,c:cells(x.c)})):p.short?[{n:p.short,c:cells(),org:''}]:[]}
const copy=st=>({am:{...st.am},pm:{...st.pm},grp:Object.fromEntries(Object.entries(st.grp).map(([k,l])=>[k,l.map(g=>({...g}))])),gst:Object.fromEntries(Object.entries(st.gst).map(([k,l])=>[k,l.map(g=>({...g}))])),opened:Object.fromEntries(Object.entries(st.opened).map(([k,v])=>[k,{...v}])),left:new Set(st.left),host:new Set(st.host),wait:st.wait,late:st.late.map(x=>({...x,c:cells(x.c)}))});
// shelters that are now red, with the students who live in them
function redShelters(D,status,st){const out=[];for(const s of D)if(status(s)==='war'){const q=st.opened[s.id];let n=0,est=0;if(q)n=q.people;else if(status.occ&&status.occ(s)&&!st.left.has(s.id)){n=s.hk||0;est=1}
    const c=cells();for(const h in st.gst)for(const g of st.gst[h])if(g.s===s.id){c[g.c][0]+=g.m;c[g.c][1]+=g.f}
    if(q||n)out.push({id:s.id,n,c,est,org:s.vi||''})}
  return out}
// everybody who must get a destination: people left over by the last plan. People in shelters that turned red choose for themselves where to go: they are never placed
const groups=st=>[...st.late.map((l,i)=>({key:'w'+i,n:l.n,c:cells(l.c),id:0,...(l.est?{est:1}:{}),org:l.org||''})).filter(l=>l.n>0)];
function waiting(D,status,done){return groups(replay(D,done))}
// The ministry's rules for the local students of a school that opens as a shelter. st is only read; returns the move or null
function opener(D,status,st,o){
  const by=Object.fromEntries(D.map(s=>[s.id,s])),{am,pm,opened,host}=st,full=o.teach===1,named=new Map;
  for(const q of D)if(q.pl)(named.get(q.pl)||named.set(q.pl,[]).get(q.pl)).push(q);
  const promised=new Set(o.clus?D.filter(s=>s.pl&&s.am+s.pm>0).map(s=>s.pl):[]);
  const usable=s=>status(s)==='ok'&&o.lv.includes(s.lv)&&spaces(s,o)>0;
  const shut=h=>['occ','war'].includes(status(h))||!!(status.no&&status.no(h)); // "Do not use" chosen by the administrator also stops a host the ministry named
  const canHost=(h,s)=>h.id!==s.id&&status(h)!=='war'&&h.a===s.a&&!opened[h.id]&&status(h)!=='occ'&&status(h)!=='off'&&h.x&&s.am+s.pm>=0&&h.am>0&&h.sec===s.sec;
  const lang=(h,s)=>s.lang.split('+').every(l=>h.lang.includes(l));
  const stages=(h,s)=>[...s.st].filter(c=>!h.st.includes(c));
  function send(s,n,shift,A,P){
    const ph=by[planned(s)],opts=[];
    const room=(h,k)=>k==='pm'?(h.pm>0?0:h.cap-P[h.id]):h.cap-A[h.id]; // a school with its own afternoon shift gets nobody else in the afternoon
    if(shift==='am'&&ph&&!opened[ph.id]&&!shut(ph)&&room(ph,'am')>=n-(full?0:ph.cap*.05)&&!(full&&(!s.st||!lang(ph,s)||stages(ph,s).length)))return[{h:ph.id,n,from:'am',to:'am',d:s.x&&ph.x?km(s,ph):0,dec:1}];
    // the ministry named the receiving school: with the cluster rule on, morning students go there or stay
    if(o.clus&&ph&&shift==='am')return null;
    if(o.clus&&ph&&shift==='pm'&&!opened[ph.id]&&!shut(ph)&&room(ph,'pm')>=n)return[{h:ph.id,n,from:'pm',to:'pm',d:s.x&&ph.x?km(s,ph):0,dec:1}];
    if(s.x)for(const[h,d]of near(D,s)){if(d>o.km)break;if(!canHost(h,s)||h.lv==='W'||(o.clus&&h.k!==s.k))continue;if(full&&(!s.st||!lang(h,s)||stages(h,s).length))continue;if((shift==='am'&&(!lang(h,s)||stages(h,s).some(c=>c!=='k'&&c!=='i'||s.sec))))continue;
      const pen=d+(usable(h)&&!host.has(h.id)?.7:0)+stages(h,s).length*.5;
      if(room(h,shift)>0)opts.push({h,k:shift,r:room(h,shift),d,pen});
      if(shift==='am'&&o.dbl&&!full&&room(h,'pm')>0)opts.push({h,k:'pm',r:room(h,'pm'),d,pen:pen+5})}
    opts.sort((a,b)=>a.pen-b.pen);
    const mk=(x,q)=>({h:x.h.id,n:q,from:shift,to:x.k,d:x.d});
    const one=opts.find(x=>x.r>=n);if(one)return[mk(one,n)];
    // no single school has room: split over two, whole groups of at least 40
    if(o.split)for(let i=0;i<opts.length;i++)for(let j=i+1;j<opts.length;j++){const a=opts[i],b=opts[j];if(a.h===b.h||a.r+b.r<n)continue;const q=Math.min(a.r,n-40);if(q>=40&&n-q<=b.r)return[mk(a,q),mk(b,n-q)]}
    return null}
  return function tryOpen(s){if(opened[s.id]||host.has(s.id)||!usable(s)||(promised.has(s.id)&&(am[s.id]>0||(named.get(s.id)||[]).some(q=>am[q.id]>0&&status(q)!=='war')))||(o.teach===0&&am[s.id]+pm[s.id]>0))return null;
    const A=Object.create(am),P=Object.create(pm),go=[];
    for(const[k,n]of[['am',am[s.id]],['pm',pm[s.id]]])if(n){const r=send(s,n,k,A,P);if(!r)return null;r.forEach(x=>{const X=x.to==='pm'?P:A;X[x.h]=X[x.h]+x.n});go.push(...r)}
    const n=am[s.id]+pm[s.id];return{id:s.id,places:spaces(s,o),go,n,tier:!n?1:o.clus&&(planned(s)||s.mw||s.ds)?2:s.mb?5:weak(s)?3:4}}}
// boys and girls schools are told apart by their names only
const takes=h=>{const n=h.n||'';return n.includes('مختلط')?[1,1]:n.includes('للبنات')?[0,1]:/للبنين|للصبيان|للذكور/.test(n)?[1,0]:[1,1]};
const atVillage=(s,v)=>{if(!s.x)return 0;return Math.hypot((s.x-35.4)*92.6-v.c[0],-(s.y-33.7)*110.9-v.c[1])};
const inCircle=(s,v,r)=>s.vi===v.i||!!s.x&&atVillage(s,v)<=r;
// Seats for the students c of one shelter. hosts: [school, km from the shelter]. add: seats already promised but not yet in st. Nothing is changed here
function seats(status,st,o,c,hosts,add,used,pmToo){const out=[];let miss=0,low=1;
  const L=hosts.filter(([h])=>h.cap&&h.lv!=='W'&&!st.opened[h.id]&&['ok','new'].includes(status(h))&&(h.am+(h.was||0)>0||st.am[h.id]+st.pm[h.id]>0));
  const room=(h,k)=>k==='pm'&&h.pm>0?0:h.cap-st[k][h.id]-(add[h.id+k]||0);
  for(const g of['s','k','i','e']){let m=c[g][0],f=c[g][1];const want=m+f;if(!want)continue;
    const opts=[];for(const[h,d]of L)if(h.st.includes(g)){const[b,w]=takes(h),pen=d+(status(h)==='ok'&&o.lv.includes(h.lv)&&!st.host.has(h.id)&&spaces(h,o)>0?3:0)-(used.has(h.id)?2:0);
      for(const k of pmToo||o.dbl?['am','pm']:['am'])if(room(h,k)>0)opts.push({h,d,k,b,w,s:pen+(k==='pm'?50:0)})}
    opts.sort((a,b)=>a.s-b.s||a.h.id-b.h.id);
    while(m+f){let best=null,top=0;
      for(const x of opts){const can=Math.min(room(x.h,x.k),(x.b?m:0)+(x.w?f:0));if(can<=0)continue;if(can===m+f){best=x;break}const v=can/(1+Math.max(0,x.s+2)/5);if(v>top){top=v;best=x}}
      if(!best)break;const r=room(best.h,best.k),bm=best.b?m:0,bf=best.w?f:0,q=Math.min(r,bm+bf),a=q===bm+bf?bm:Math.min(bm,Math.max(q-bf,Math.round(q*bm/(bm+bf)))),z=q-a;
      out.push({h:best.h.id,to:best.k,c:g,m:a,f:z,n:q,d:best.d});add[best.h.id+best.k]=(add[best.h.id+best.k]||0)+q;used.add(best.h.id);m-=a;f-=z}
    miss+=m+f;low=Math.min(low,(want-m-f)/want)}
  return{out,miss,low}}
// People of one arrival: shelter after shelter inside the circle, each with its share of the students, who get seats near that shelter
function settle(D,by,status,st,o,v,r,n,c,eid){const circle=D.filter(s=>inCircle(s,v,r)).map(s=>[s,atVillage(s,v)]),tryOpen=opener(D,status,st,o),skip=new Set,used=new Set,got=[],left=cells(c);let rem=n,short=false;
  const far=d=>d>5?1:0,first=(a,b)=>far(a.d)-far(b.d)||a.d-b.d||a.s.id-b.s.id;
  while(rem>0){
    let x=circle.filter(([s])=>st.opened[s.id]&&!skip.has(s.id)&&status(s)==='ok'&&st.opened[s.id].places>st.opened[s.id].people).map(([s,d])=>({s,d,free:st.opened[s.id].places-st.opened[s.id].people})).sort(first)[0];
    if(!x){let L=[];for(const[s,d]of circle)if(!skip.has(s.id)){const m=tryOpen(s);if(m&&m.places>0)L.push({s,d,m,free:m.places})}
      if(!L.length)break;const band=Math.min(...L.map(q=>far(q.d)));L=L.filter(q=>far(q.d)===band);const top=Math.min(...L.map(q=>q.m.tier));L=L.filter(q=>q.m.tier===top); // empty buildings, then the ministry's decisions, then too few students, then the others
      const fit=o.small?[]:L.filter(q=>q.free>=rem),use=q=>Math.min(q.free,rem);x=fit.length?fit.sort((a,b)=>a.m.n-b.m.n||first(a,b))[0]:L.sort((a,b)=>use(b)/(b.m.n+30)-use(a)/(a.m.n+30)||first(a,b))[0]}
    const S=x.s,hosts=circle.filter(([h])=>h.x&&h.id!==S.id).map(([h,d])=>[h,S.x?km(S,h):d]).filter(q=>q[1]<=r);
    let q=Math.min(x.free,rem),res=null,part;
    for(let i=0;q>0&&i<12;i++){part=shareOf(left,rem,q);const add={};if(x.m)for(const g of x.m.go)add[g.h+g.to]=(add[g.h+g.to]||0)+g.n;const u=new Set(used),t=seats(status,st,o,part,hosts,add,u);
      if(!t.miss){res=t;u.forEach(h=>used.add(h));break}
      if(!t.low)break;const nq=Math.floor(q*(i<3?Math.min(t.low,.95):t.low*.8));if(nq<Math.min(20,rem))break;q=nq}
    if(!res){skip.add(S.id);short=true;continue}
    if(x.m){carry1(st,x.m)}
    st.opened[S.id].people+=q;
    for(const g of res.out)teachAt(st,g.h,{s:S.id,k:g.to,c:g.c,m:g.m,f:g.f,r});
    got.push({s:S,q,m:x.m,part,gst:res.out.map(g=>({s:S.id,...g,e:eid,r}))});plus(left,part,-1);rem-=q}
  return{rem,left,got,why:rem?short?'seats':'beds':''}}
const carry1=(st,m)=>{for(const g of m.go)shift(st,m.id,m.id,g.from,'',g.n,g.h,g.to);st.opened[m.id]={places:m.places,people:0};st.left.delete(m.id)};
// Local students taught in a red school although their home school is safe: cluster first, then near home
function localSeats(D,by,status,st,o){const out=[];let lost=0;
  for(const s of D)if(status(s)==='war')for(const g of[...st.grp[s.id]]){const x=by[g.h];if(g.n<=0||status(x)==='war')continue;let n=g.n;const g0={...g},pos=x.x?x:s,d=h=>pos.x?km(pos,h):0;
    const fits=(h,k)=>h.sec===x.sec&&(k==='pm'||x.lang.split('+').every(l=>h.lang.includes(l))&&![...x.st].some(c=>!h.st.includes(c)&&(c!=='k'&&c!=='i'||x.sec)));
    const safe=D.filter(h=>h.x&&h.am>0&&h.cap&&h.lv!=='W'&&!st.opened[h.id]&&['ok','new'].includes(status(h))),room=(h,k)=>k==='pm'?(h.pm>0?0:h.cap-st.pm[h.id]):h.cap-st.am[h.id];
    for(const ok of[h=>o.clus&&h.k===x.k,h=>d(h)<=o.km,h=>d(h)<=10])for(const k of g0.o==='pm'?['pm']:o.dbl?['am','pm']:['am']){if(!n)break;const c=safe.filter(h=>ok(h)&&fits(h,k)&&room(h,k)>0).sort((a,b)=>d(a)-d(b));
      while(n&&c.length){let i=c.findIndex(h=>room(h,k)>=n);if(i<0)i=c.reduce((b,h,j)=>room(h,k)>room(c[b],k)?j:b,0);const h=c[i],q=Math.min(n,room(h,k));
        out.push({id:s.id,home:g0.h,o:g0.o,from:g0.k,to:k,h:h.id,n:q,d:pos.x?km(pos,h):null});shift(st,s.id,g0.h,g0.k,g0.o,q,h.id,k);n-=q;c.splice(i,1)}}
    lost+=n}
  return{out,lost}}
// Displaced students whose shelter is safe but whose school turned red: new seats near their shelter, inside the same radius
function reseat(D,by,status,st,o){const out=[];let lost=0;
  for(const s of D)if(status(s)==='war')for(const g of[...(st.gst[s.id]||[])]){const S=by[g.s];if(!st.opened[g.s])continue;const r=g.r||5,pos=S.x?S:s;
    const hosts=D.filter(h=>h.x&&h.id!==S.id&&pos.x).map(h=>[h,km(pos,h)]).filter(q=>q[1]<=r),c=cells(),sex=[g.m,g.f],used=new Set;c[g.c]=sex;
    const t=seats(status,st,o,c,hosts,{},used,g.k==='pm');lost+=t.miss;
    for(const x of t.out){const item={id:s.id,h:x.h,s:S.id,to:x.to,k:g.k,c:x.c,m:x.m,f:x.f,n:x.n,d:x.d};out.push(item);carry(st,{moves:[],gfix:[item],short:st.wait,late:st.late})}}
  return{out,lost}}
// arr: the arrivals the planner reported. Groups already waiting come first, then the others as entered
function makePlan(D,status,done,o){const by=Object.fromEntries(D.map(s=>[s.id,s])),st=replay(D,done),red=redShelters(D,status,st),pool=groups(st),wait=st.late.reduce((t,l)=>t+l.n,0),evac=red.map(e=>({id:e.id,people:e.n,stu:stud(e.c),...(e.est?{est:1}:{})}));
  for(const e of red)evacuate(st,e.id);
  const stu=localSeats(D,by,status,st,o),gfix=reseat(D,by,status,st,o),out={arr:[],people:0,short:0,lost:stu.lost+gfix.lost,fresh:0,out:0,wait,evac,late:[],moves:[],reuse:[],gst:[],gfix:gfix.out,stu:stu.out},res=new Map,mine=new Map,arr=o.arr||[],W=new Set(o.war||[]);
  for(const e of[...arr.filter(e=>e.g),...arr.filter(e=>!e.g)]){const grp=e.g?pool.find(p=>p.key===e.g):null;let n=Math.max(0,Math.round(+e.n||0)),c=cells(e.c);
    if(e.g){if(!grp){n=0;c=cells()}else{n=Math.min(n,grp.n);if(!grp.est)c=shareOf(grp.c,grp.n,n)}}else out.fresh+=n;
    if(stud(c)>n)c=shareOf(c,stud(c),n);
    const v=e.v?V.find(v=>v.i===e.v):null,r=e.r===10?10:5;let p={rem:n,left:c,got:[],why:e.v?'village':''};
    if(n&&v&&!W.has(e.v)){let t=copy(st);p=settle(D,by,status,t,o,v,r,n,c,e.id);
      // other ways to do it: several small schools instead of one large one, hosts that fit fully. Kept when they house more, or as many with more of them in the schools the ministry chose, then with fewer local students moved
      const cost=q=>{const c=[0,0,0,0];for(const x of q.got)if(x.m&&x.m.tier===2)c[0]-=x.q;else if(x.m&&x.m.tier>1)c[6-x.m.tier]+=x.m.n;return c},less=(a,b)=>{const i=a.findIndex((x,j)=>x!==b[j]);return i>=0&&a[i]<b[i]};for(const w of[{small:1},...(o.teach===2?[{teach:1},{teach:1,small:1}]:[])]){if(!p.rem&&!cost(p).some(x=>x>0))break;const u=copy(st),q=settle(D,by,status,u,{...o,...w},v,r,n,c,e.id);if(q.rem<p.rem||q.rem===p.rem&&less(cost(q),cost(p))){p=q;t=u}}
      Object.assign(st,t)}
    else if(n&&v)p.why='village';else if(!n&&v)p.why='';
    const a={...e,placed:n-p.rem,seats:stud(c)-stud(p.left),short:p.rem,noseat:p.why==='seats'?stud(p.left):0,why:p.rem||!v?p.why:'',shelters:[]};if(e.v)res.set(e,a);
    for(const x of p.got){let z=a.shelters.find(z=>z.id===x.s.id);if(!z)a.shelters.push(z={id:x.s.id,n:0,c:cells()});z.n+=x.q;plus(z.c,x.part);
      if(x.m){const m={...x.m,people:x.q};out.moves.push(m);mine.set(x.s.id,m)}
      else{const m=mine.get(x.s.id)||out.reuse.find(q=>q.id===x.s.id);if(m)m.people+=x.q;else out.reuse.push({id:x.s.id,people:x.q})}
      for(const g of x.gst){const same=out.gst.find(y=>y.s===g.s&&y.h===g.h&&y.to===g.to&&y.c===g.c&&y.e===g.e&&y.r===g.r);if(same){same.m+=g.m;same.f+=g.f;same.n+=g.n}else out.gst.push(g)}}
    // a group with no student record (est) keeps the students the planner typed and could not place
    if(grp){grp.n-=n-p.rem;if(!grp.est)plus(grp.c,c,-1);plus(grp.c,p.left)}
    else if(!e.g&&p.rem)out.late.push({n:p.rem,c:p.left,org:e.org||''})}
  out.late=[...pool.filter(g=>g.n>0).map(g=>({n:g.n,c:g.c,org:g.org,...(g.est&&!stud(g.c)?{est:1}:{})})),...out.late];
  out.arr=arr.filter(e=>res.has(e)).map(e=>res.get(e));out.short=out.late.reduce((t,l)=>t+l.n,0);out.lost+=out.late.reduce((t,l)=>t+stud(l.c),0);out.people=out.fresh+wait;return out}
// How many people could still be housed with the schools in L ([school, distance]) if no student had to be seated
function roomUse(D,status,base,o,L){const run=teach=>{const st=copy(base),tryOpen=opener(D,status,st,{...o,teach});let free=0,max=0;
    for(const[s]of L){const q=st.opened[s.id];if(q&&status(s)==='ok')free+=Math.max(0,q.places-q.people)}
    const c=L.map(([s,d])=>[s,d,spaces(s,o)/(st.am[s.id]+st.pm[s.id]+30),st.am[s.id]+st.pm[s.id]?1:0]).sort((a,b)=>a[3]-b[3]||b[2]-a[2]||a[1]-b[1]);
    for(let pass=0;pass<2;pass++)for(const[s]of c){const m=tryOpen(s);if(m){carry1(st,m);max+=m.places}}
    return{free,max:free+max}};
  const a=run(o.teach);if(o.teach!==2)return a;const b=run(1);return b.max>a.max?b:a}
const redState=(D,status,done)=>{const st=replay(D,done);for(const e of redShelters(D,status,st))evacuate(st,e.id);return st};
function roomAt(D,status,done,o,village,r){const v=V.find(v=>v.i===village);if(!v||(o.war||[]).includes(village))return{free:0,max:0};return roomUse(D,status,redState(D,status,done),o,D.filter(s=>inCircle(s,v,r)).map(s=>[s,atVillage(s,v)]))}
function roomIn(D,status,done,o,test){return roomUse(D,status,redState(D,status,done),o,D.filter(s=>test(s)).map(s=>[s,0])).max}
// a shelter now: opened by an approved plan, or in use since 15 May 2026 and not emptied since
const shelterNow=(s,status,st)=>!!st.opened[s.id]||status(s)==='occ'&&!st.left.has(s.id);
// What the schools in L ([school, distance]) hold now and could hold. Nothing is changed here
function areaFacts(D,status,st,o,L){const f={idp:0,est:false,free:0,more:0,maxPeople:0,students:0,disp:0,maxStudents:0,nocap:0,seats:0,byStage:{k:0,e:0,i:0,s:0},n:L.length,shelters:0};
  for(const[s]of L){const x=status(s),q=st.opened[s.id],am=st.am[s.id]||0,pm=st.pm[s.id]||0,sh=shelterNow(s,status,st),cap=s.cap||0;
    if(sh){f.shelters++;if(q)f.idp+=q.people;else{f.idp+=s.hk||0;f.est=true}} // est: the number is the record of 15 May 2026
    if(x==='war')continue;
    f.students+=am+pm;for(const g of st.gst[s.id]||[])f.disp+=g.m+g.f;
    if(am+pm>0&&!sh){if(cap)f.maxStudents+=o.dbl&&!s.pm?2*cap:cap+pm;else{f.maxStudents+=am+pm;f.nocap++}} // a school with its own afternoon shift gets nobody else in the afternoon
    // free student places: the same schools as in seats()
    if(cap&&s.lv!=='W'&&!q&&(x==='ok'||x==='new')&&(s.am+(s.was||0)>0||am+pm>0)){const r=Math.max(0,cap-am)+(o.dbl&&!s.pm?Math.max(0,cap-pm):0);f.seats+=r;for(const k of KS)if(s.st.includes(k))f.byStage[k]+=r}}
  const u=roomUse(D,status,st,o,L);f.free=u.free;f.more=u.max-u.free;f.maxPeople=f.idp+u.max;return f}
// Villages with a shelter now: 'room' if one of their shelters has a free place, else 'full'. The caller decides the war colour
function villageUse(D,status,st){const M=new Map;for(const s of D)if(s.vi&&shelterNow(s,status,st)){const q=st.opened[s.id];if(q&&status(s)==='ok'&&q.places>q.people)M.set(s.vi,'room');else if(!M.has(s.vi))M.set(s.vi,'full')}return M}
// How many more people a plan would really house around a village, without students: the better of two trial plans with this arrival only. roomAt() is an estimate, sometimes too high and sometimes too low
function canHouse(D,status,done,o,village,r){const max=roomAt(D,status,done,o,village,r).max;if(!max)return 0;
  const run=n=>makePlan(D,status,done,{...o,arr:[{id:'can',v:village,n,c:cells(),r}]}).arr.reduce((t,a)=>t+a.placed,0);return Math.max(run(max),run(2*max+500))}

const $=i=>document.getElementById(i),by={},f=n=>Math.round(n).toLocaleString('en-US'),f1=n=>(+n).toLocaleString('en-US'),esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ar=s=>`<span lang="ar" dir="rtl">${esc(s.n)}</span> (${s.id})`,pl=(n,w)=>f(n)+' '+w+(n===1?'':'s');
// the marked villages and the yellow line come from the server after sign-in, never from this public site
const YL=S.guide.yl;
const YLINE=S.guide.yline;
const DEF={ppr:10,km:3.5,teach:2,real:true,clus:true,split:true,dbl:false,lv:['2','3'],seq:[],war:[...YL],arr:[]};
const stageT={k:'Kindergarten',e:'Grades 1 to 6',i:'Grades 7 to 9',s:'Secondary'},STG=Object.keys(stageT);
const cnt=c=>STG.reduce((a,k)=>a+(c?.[k]?c[k][0]+c[k][1]:0),0),copyC=c=>Object.fromEntries(STG.map(k=>[k,[c?.[k]?.[0]||0,c?.[k]?.[1]||0]]));
const AN={S:'Saida',B:'Beirut',M:'Mount Lebanon',N:'North and Akkar',K:'Bekaa',H:'Baalbek-Hermel',X:'South, Nabatieh and Jezzine'};
const flags=['real','clus','split','dbl'],nums=['ppr','km'],LIM={ppr:[1,30],km:[.5,20]},whole=n=>Number.isInteger(n)&&n>=0&&n<=200000;
let o={...DEF},stat={},plans=[],draft=null,locked=[],edit=null,plan,T=[],t=0,total=1,playing=false,speed=1,last=0;
// settings from this browser or from a saved draft: only what is known and well formed is used. The war areas are never taken from them
const entry=a=>a&&typeof a.id==='string'&&typeof a.v==='string'&&whole(a.n)&&a.n>0&&STG.every(k=>Array.isArray(a.c?.[k])&&a.c[k].length===2&&a.c[k].every(whole))&&cnt(a.c)<=a.n;
const restore=s=>{const n={...DEF,lv:[...DEF.lv],seq:[],war:o.war,arr:[]};if(!s||typeof s!=='object')return n;for(const k of nums)if(s[k]>=LIM[k][0]&&s[k]<=LIM[k][1])n[k]=+s[k];for(const k of flags)if(typeof s[k]==='boolean')n[k]=s[k];if([0,1,2].includes(s.teach))n.teach=s.teach;if(Array.isArray(s.lv))n.lv=s.lv.filter(k=>['0','1','2','3','U','W'].includes(k));
 if(Array.isArray(s.arr))n.arr=s.arr.filter(entry).map(a=>({id:a.id,v:a.v,n:a.n,c:copyC(a.c),r:a.r===10?10:5,est:!!a.est,org:typeof a.org==='string'?a.org:'',g:typeof a.g==='string'?a.g:''}));return n};
try{if(MAY)o=restore(JSON.parse(localStorage.getItem(OK)||'{}'))}catch{}
// war area: a village is marked by its official code; a school with no map position counts when all the others in its caza are marked
const warIds=list=>{const w=new Set(list),ids=new Set(D.filter(s=>s.vi&&w.has(s.vi)).map(s=>s.id)),cz={};for(const s of D)if(s.vi)cz[s.c]=(cz[s.c]??true)&&w.has(s.vi);for(const s of D)if(!s.vi&&cz[s.c])ids.add(s.id);return ids};
let warS=new Set,wkey;const inWar=s=>{if(o.war!==wkey){wkey=o.war;warS=warIds(o.war)}return warS.has(s.id)}; // the list is always replaced, never changed in place
// saved = the red villages on the server. redEdit = the administrator's changes, not saved yet: used only while the War areas page is open
let saved=[...YL],redEdit=null,red0=null,rk,rv;
const raw=s=>stat[s.id]||s.off,status=s=>inWar(s)?'war':raw(s);status.occ=s=>raw(s)==='occ';status.no=s=>stat[s.id]==='off';
function applyRed(){for(const s of D){s.am0??=s.am;s.pm0??=s.pm;const red=inWar(s);s.am=red?0:s.am0;s.pm=red?0:s.pm0;s.was=red?s.am0+s.pm0:0}rk=undefined;nbs.clear()}
function setRed(){const l=redEdit&&!$('v-war').hidden?redEdit:saved;if(l===o.war)return false;o.war=l;applyRed();return true}
// where everyone is now: shelters in the saved war areas are empty
const savedS=()=>{const w=warIds(saved),f=s=>w.has(s.id)?'war':raw(s);f.occ=status.occ;return f};
const now0=()=>{const k=plans.map(p=>p.id).join()+'|'+saved.join()+'|'+JSON.stringify(stat);if(k!==rk){rk=k;rv=redState(D,savedS(),plans)}return rv};
// how each village is used now: 'room' or 'full'. Worked out again only when a plan, the war areas or the availability change
let uk,um;const useNow=()=>{const r=now0();if(uk!==rk){uk=rk;um=villageUse(D,savedS(),r)}return um},useCol=(U,v)=>({room:col.u1,full:col.u2})[U.get(v.i)]||col.land;
// shelters that had people in them when their village became a war area, and are not yet part of an activated plan
const heldRed=()=>redShelters(D,savedS(),replay(D,plans)).filter(e=>e.n>0);
const save=()=>{if(MAY)try{localStorage.setItem(OK,JSON.stringify(o))}catch{}};
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
function shelters(){const m={};for(const[k,v]of Object.entries(now0().opened))m[k]={...v};return m}
function students(){const m={},r=now0();D.forEach(s=>m[s.id]=r.am[s.id]+r.pm[s.id]);return m}
const why=(m,s)=>m.tier===1?'No students in the building.':s.kw?S.guide.merge:m.go.some(g=>g.dec)?'The ministry workbook already decides this move.':m.tier===2&&s.ds?'The ministry already chose this building for displaced people.':m.tier===2?'The ministry list marks this school to move, but names no school number or its host has no room.':m.tier===3?`${f(s.am)} morning students, below the legal minimum of ${weak(s)}.`:s.ds?'The ministry already chose this building for displaced people.':'Good shelter space for few students moved.';
const DMG={2:'Moderate',3:'Severe',4:'Destroyed or severe'};
let repAm=null;function warn(m){const s=by[m.id],w=[];if(s.lv==='0')w.push('Level 0: the ministry list says not to use this school as a shelter.');if(s.mb)w.push('The ministry decided that displaced people leave this school so that it can teach: it is used last.');if(s.lv==='1')w.push('Level 1: only for extreme urgency.');if(s.lv==='W')w.push('Marked as a war zone: people would be sheltered in a risk area.');if(s.est&&!(o.real&&s.hk&&(s.hf||s.hk>=s.rm*o.ppr)))w.push('Places are estimated: the classroom count comes from capacity.');if(o.real&&s.hk>s.rm*20&&s.rm)w.push(`Crowded in May 2026: about ${f(s.hk/s.rm)} people per classroom.`);if(s.dm)w.push(`${DMG[s.dm]} damage recorded: inspect before use.`);if(s.cl)w.push('This school was merged or closed: confirm the building is still available.');if(s.pr)w.push('Works are in progress in this building now.');if(s.w)w.push(`Works planned: ${s.w}. Tell them before people move in.`);if(s.as)w.push('The FMU dashboard still marks this as an active shelter: confirm it is empty.');if(!repAm&&o.war.length&&s.x){const d=Math.min(...D.filter(q=>q.x&&inWar(q)).map(q=>km(q,s)));if(d<3)w.push(`Only ${d.toFixed(1)} km from a school in a war area: check that it is safe.`)}if(s.rent)w.push("Rented building: get the owner's agreement.");
 for(const g of m.go){const h=by[g.h],miss=[...s.st].filter(c=>!h.st.includes(c)).map(c=>({k:'kindergarten',e:'grades 1 to 6',i:'grades 7 to 9',s:'secondary'})[c]);if(g.from==='am'&&miss.length)w.push(`Host ${g.h} has no ${miss.join(' or ')} now.`);if(h.dm)w.push(`Host ${g.h} has ${DMG[h.dm].toLowerCase()} damage recorded.`);if(h.w)w.push(`Host ${g.h} has works planned: ${h.w}.`);if(h.lv==='W')w.push(`Host ${g.h} is marked as a war zone.`);const A=repAm||plan.am;if(g.to==='am'&&A[g.h]>h.cap)w.push(`Host ${g.h} would have ${f(A[g.h])} morning students for ${f(h.cap)} places.`)}return[...new Set(w)]}
const VN=c=>V.find(v=>v.i===c)?.n||'Unnamed village',vfull=c=>{const v=V.find(v=>v.i===c);return v?`${v.n||'Unnamed village'}, ${v.cz}`:'Unnamed village'};
// who goes to each shelter
const from=id=>{const l=plan.arr.flatMap(a=>a.shelters.filter(q=>q.id===id).map(q=>`${f(q.n)} ${a.g?'who were waiting, going to':'arriving in'} ${esc(VN(a.v))}`));return l.length?`<p class="m">${l.join('. ')}.</p>`:''};
const dist=g=>g.d==null?'distance not known':g.d.toFixed(1)+' km',shiftT=g=>g.to==='pm'?(g.from==='pm'?'afternoon shift':'moves to the afternoon shift'):g.from==='pm'?'back to the morning shift':'morning shift';
const sumN=l=>l.reduce((a,g)=>a+g.n,0),shiftD=g=>g.to==='pm'?'afternoon shift':'morning shift';
// the last step: displaced students go from their shelters to their schools, local students of red schools to new ones
function lastMoves(){const m=new Map;for(const[l,key,dp]of[[plan.gst,'s',1],[plan.gfix,'s',1],[plan.stu,'id',0]])for(const g of l){const k=[g[key],g.h,g.to,dp].join(),q=m.get(k);q?q.n+=g.n:m.set(k,{id:g[key],h:g.h,to:g.to,from:g.from,d:g.d,dp,n:g.n})}return[...m.values()].filter(g=>by[g.id]&&by[g.h])}
function warStep(){const l=lastMoves(),k=plan.reuse.length+plan.moves.length;if(!l.length)return'';return`<li data-i="${k}"><button class="n">Step ${k+1}, students go to their schools</button>${l.map(g=>`<div class="mv"><p><b class="g">${f(g.n)} ${g.dp?'displaced':'local'} students</b> to ${ar(by[g.h])}</p><p class="m">From ${g.dp?'the shelter in ':''}${ar(by[g.id])}, ${dist(g)}, ${g.dp?shiftD(g):shiftT(g)}</p></div>`).join('')}</li>`}
const cover=g=>g.from===g.to?(g.to==='pm'?'afternoon shift':'morning shift'):'moves to the afternoon shift';

// one card for each arriving group: where its people sleep and where its students learn
const MISS={beds:'shelter places',seats:'school places',village:'a village that is not in the war area'};
// one block for each school and shelter
// displaced students of all ages together: one line for each shelter, school and shift
const bySchool=l=>{const m=new Map;for(const g of l){const k=[g.e,g.s,g.h,g.to].join(),q=m.get(k);if(q){q.m+=g.m;q.f+=g.f;q.n+=g.n}else m.set(k,{...g})}return[...m.values()]};
function seatList(l){const G=new Map;for(const g of l){const k=[g.s,g.h,g.to].join();(G.get(k)||G.set(k,[]).get(k)).push(g)}
 return`<div class="seats">${[...G.values()].map(r=>{const g=r[0];r.sort((a,b)=>STG.indexOf(a.c)-STG.indexOf(b.c));return`<div class="seat"><p><b>${ar(by[g.h])}</b></p><p class="m">${dist(g)} from the shelter in ${ar(by[g.s])}, ${shiftD(g)}</p><p><b class="g">${f(r.reduce((a,q)=>a+q.m,0))}</b> male, <b class="g">${f(r.reduce((a,q)=>a+q.f,0))}</b> female students</p></div>`}).join('')}</div>`}
function cards(){$('cards').innerHTML=plan.arr.map(a=>{const m=new Map;for(const g of plan.gst.filter(g=>g.e===a.id)){const k=[g.s,g.h,g.c,g.to].join(),q=m.get(k);if(q){q.m+=g.m;q.f+=g.f}else m.set(k,{...g})}
 const short=a.n-a.placed,no=short>0||a.noseat>0;
 return`<article class="card"><h3>${a.g?'Waiting group, going to':'Arriving in'} ${esc(vfull(a.v))}: ${f(a.n)} ${a.n===1?'person':'people'}</h3>
 ${no?`<div class="msg"><p><b>${short>0?`Room for ${f(a.placed)} of ${f(a.n)} people within ${a.r} km.`:`All ${f(a.n)} people have a place to sleep. ${pl(a.noseat,'student')} ${a.noseat===1?'has':'have'} no school place within ${a.r} km.`}</b> Missing: ${MISS[a.why]||(short>0?'shelter places':'school places')}.</p><p class="btn" data-need="">${a.r===5?`<button data-ten="${esc(a.id)}">Look within 10 km</button>`:''}${o.dbl?'':'<button data-dbl="1">Allow afternoon shifts</button>'}${a.placed>0&&short>0?`<button data-split="${esc(a.id)}">Send the rest to another village</button>`:''}</p></div>`:''}
 ${a.shelters.length?`<ul>${a.shelters.map(q=>`<li><b class="r">${f(q.n)} people</b> in ${ar(by[q.id])}</li>`).join('')}</ul>`:'<p>Nobody has a place yet.</p>'}
 ${seatList([...m.values()])}</article>`}).join('')}
function calc(play){
 levels();plan=makePlan(D,status,plans,o);plan.am={...now0().am};
 const need=plan.people,housed=need-plan.short,k=plan.moves.length,local=plan.moves.reduce((a,m)=>a+m.n,0)+sumN(plan.stu),seated=sumN(plan.gst)+sumN(plan.gfix),all=seated+plan.lost;
 $('head').textContent=need?`Plan for ${need===1?'1 person':f(need)+' people'}`:local||seated?'Plan to move students out of the war areas':'Nobody needs to move';
 const K=[['People housed',f(housed),`of ${f(need)} needed`,plan.short?'r':''],['Schools to open',f(k),plan.reuse.length?`and ${pl(plan.reuse.length,'shelter')} with free places`:'as shelters',''],['Displaced students with a school place',f(seated),`of ${f(all)}`,plan.lost?'r':''],['Local students who move',f(local),'from their school to another','']];
 $('kpi').innerHTML=K.map(x=>`<div><dt>${x[0]}</dt><dd class="${x[3]}">${x[1]}</dd><dd class="m">${x[2]}</dd></div>`).join('');
 const miss=[plan.short?`${f(plan.short)} ${plan.short===1?'person':'people'}`:'',plan.lost?pl(plan.lost,'student'):''].filter(Boolean).join(' and ');
 $('msg').hidden=!miss;$('msg').innerHTML=`<b>Without a place: ${miss}.</b> The next plan shows them as waiting groups.`;
 dlok=can=!!(housed||local||seated||plan.gfix.length);$('kw').hidden=!o.war.length;
 for(const a of plan.arr)if(a.short>0||a.noseat>0)tried.add(a.id);cards();lists();
 const bar=(h,add)=>{const a=plan.am[h.id],b=a+add,c=h.cap||1,over=b>c;plan.am[h.id]=b;return`<div class="bar" role="img" aria-label="${f(a)} students before, ${f(b)} after, for ${f(c)} places"><i style="width:${Math.min(100,a/c*100)}%"></i><i class="add" style="width:${Math.max(0,Math.min(100-a/c*100,add/c*100))}%"></i></div><p class="m">Morning: ${f(a)} to <b class="${over?'r':''}">${f(b)}</b> of ${f(c)} places</p>`};
 $('steps').innerHTML=(plan.reuse.map((x,i)=>`<li data-i="${i}"><button class="n">Step ${i+1}</button><p>Send <b class="r">${f(x.people)} people</b> to free places in ${ar(by[x.id])}, already a shelter.</p>${from(x.id)}</li>`).join('')
 +plan.moves.map((m,j)=>{const i=j+plan.reuse.length,s=by[m.id],host=m.go.map(g=>{const h=by[g.h];return`<div class="mv"><p>Move <b class="g">${f(g.n)} students</b> to ${ar(h)}</p><p class="m">${s.v&&s.v.n?esc(s.v.n):'Here'} to ${h.v&&h.v.n?esc(h.v.n):'host'}, ${g.d.toFixed(1)} km, ${cover(g)}${g.dec?', ministry decision':h.k===s.k?`, cluster ${esc(s.k)}`:', <b class="r">outside the cluster</b>'}</p>${g.to==='am'?bar(h,g.n):''}</div>`}).join('');const w=warn(m),hard=w.filter(x=>/^Level 0|war zone|would have|in progress in|in a war area/.test(x)),soft=w.filter(x=>!hard.includes(x));
 return`<li data-i="${i}"><button class="n">Step ${i+1}, ${esc(s.c)}</button><p class="sch">${ar(s)}</p>${host}<p>House <b class="r">${f(m.people)} people</b> here (${f(m.places)} places)</p>${from(m.id)}${hard.map(x=>`<p class="r hard">${esc(x)}</p>`).join('')}<details><summary>Why this school${soft.length?`, and ${pl(soft.length,'check')} first`:''}</summary><ul><li>${why(m,s)}</li>${s.hk?`<li>It housed ${f(s.hk)} people on 15 May 2026${s.hf?' and was full':', with room for more'}.</li>`:''}${soft.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></details></li>`}).join('')+warStep())||`<li class="none"><b>${need?'No school can open with these settings.':'Nothing to move.'}</b><p>${need?'Turn on a school level, or look within 10 km.':'Add a group of arrivals to see the plan.'}</p></li>`;
 timeline();t=play&&!still?0:total;playing=!!play&&!still&&T.length>0;last=0;draw();ui();if(playing)roll()}
// ---- map animation: every frame is a function of t
const cv=$('map'),cx=cv.getContext('2d');let W=0,H=0,cam0,V=[],Sea;
const P=s=>[(s.x-35.4)*92.6,-(s.y-33.7)*110.9];
function fit(ids,min){const p=ids.map(i=>by[i]).filter(s=>s&&s.x).map(P);if(!p.length)return cam0||{x:0,y:0,z:80};const a=p.map(q=>q[0]),b=p.map(q=>q[1]),x0=Math.min(...a),x1=Math.max(...a),y0=Math.min(...b),y1=Math.max(...b);return{x:(x0+x1)/2,y:(y0+y1)/2,z:Math.min((W-Math.min(150,W*.3))/Math.max(x1-x0,min),(H-170)/Math.max(y1-y0,min))}}
function timeline(){T=[];let c=0;const add=x=>{x.t0=c;x.tr=x.go.length?3.2:0;x.t1=c+1.1;x.t2=x.t1+x.tr;x.t3=x.t2+.5;x.t4=x.t3+2.2;c=x.end=x.t4+.8;T.push(x)};
 plan.reuse.forEach(r=>add({id:r.id,people:r.people,places:0,go:[],re:1}));plan.moves.forEach(m=>add({...m}));const l=lastMoves();if(l.length)add({war:1,id:0,people:0,places:0,go:l});total=T.length?c+1.6:1}
const ez=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)},css=v=>getComputedStyle(cv).getPropertyValue(v);
let col={};function colors(){const d=document.createElement('i');cv.after(d);for(const k of['bg','ink','mute','line','red','green','field','sea','land','edge','hot','war','warl','u1','u2']){d.style.color=`var(--${k})`;col[k]=getComputedStyle(d).color}d.remove()}
const ids=x=>x.war?[...new Set(x.go.flatMap(g=>[g.id,g.h]))]:[x.id,...x.go.map(g=>g.h)];
function camera(){const all=fit(T.flatMap(ids),3),reg=x=>fit(ids(x),1.25);if(!T.length)return all;let prev=reg(T[0]);
 for(const x of T){const to=reg(x);if(t<x.end){const k=ez((t-x.t0)/1.1);return{x:prev.x+(to.x-prev.x)*k,y:prev.y+(to.y-prev.y)*k,z:prev.z*Math.pow(to.z/prev.z,k)}}prev=to}
 const e=reg(T.at(-1)),k=ez((t-T.at(-1).end)/1.2);return{x:prev.x+(e.x-prev.x)*k,y:prev.y+(e.y-prev.y)*k,z:prev.z*Math.pow(e.z/prev.z,k)}}
// drawn last on every map so nothing covers it. at(p) turns map km into screen pixels
let ylp;const ylk=()=>ylp??=YLINE.map(l=>{const a=[];for(let i=0;i<l.length;i+=2)a.push(P({x:35+l[i]/1e4,y:33+l[i+1]/1e4}));return a});
function yellow(x,at,w,h,k=1,tag=true,font='"IBM Plex Sans",sans-serif'){let box=[-9,-9,-9,-9];x.save();x.lineJoin=x.lineCap='round';x.setLineDash([]);x.globalAlpha=1;const S=ylk().map(l=>l.map(at));for(const[c,q]of[['#3a2c00',6.5*k],['#ffd000',4*k]]){x.strokeStyle=c;x.lineWidth=q;for(const l of S){x.beginPath();l.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.stroke()}}
 if(tag){const l=S[0],vis=l.filter(p=>p[0]>80&&p[0]<w-80&&p[1]>40&&p[1]<h-40),p=vis[Math.floor(vis.length*.3)];if(p){x.font=`700 ${14*k}px ${font}`;x.direction='ltr';x.textAlign='center';const g=x.measureText('Yellow line').width/2+8*k,Y=p[1]-22*k;x.fillStyle='#ffd000';x.strokeStyle='#3a2c00';x.lineWidth=1.5*k;x.beginPath();x.roundRect(p[0]-g,Y-12*k,2*g,22*k,4*k);x.fill();x.stroke();x.fillStyle='#231a00';x.fillText('Yellow line',p[0],Y+4*k);box=[p[0]-g,Y-12*k,p[0]+g,Y+10*k]}}x.restore();return box}
// villages: real outlines, drawn in km under the schools
function ground(c,S,hot){const wset=new Set(o.war);cx.fillStyle=col.field;cx.fillRect(0,0,W,H);if(!V.length)return;const d=devicePixelRatio||1,ox=W/2-c.x*c.z,oy=H/2+8-c.y*c.z,seen=V.filter(v=>v.b[2]*c.z+ox>0&&v.b[0]*c.z+ox<W&&v.b[3]*c.z+oy>0&&v.b[1]*c.z+oy<H);
 cx.save();cx.setTransform(d*c.z,0,0,d*c.z,d*ox,d*oy);cx.fillStyle=col.sea;cx.fill(Sea.path);cx.lineJoin='round';cx.strokeStyle=col.edge;cx.lineWidth=1/c.z;for(const v of seen){cx.fillStyle=wset.has(v.i)?col.war:hot.some(p=>cx.isPointInPath(v.path,(p[0]*c.z+ox)*d,(p[1]*c.z+oy)*d))?col.hot:col.land;cx.fill(v.path)}for(const v of seen)cx.stroke(v.path);cx.restore();return seen}
function names(c,seen,boxes,ids=[]){if(!seen)return;cx.textAlign='center';cx.direction='ltr';cx.lineJoin='round';const put=(n,x,y,font,color,min)=>{cx.font=font;const w=cx.measureText(n).width/2+3,B=[x-w,y-11,x+w,y+5];if(min<w*1.25||B[0]<4||B[2]>W-4||B[1]<4||B[3]>H-34||boxes.some(q=>B[0]<q[2]&&B[2]>q[0]&&B[1]<q[3]&&B[3]>q[1]))return;boxes.push(B);cx.strokeStyle=col.land;cx.lineWidth=4;if(color===col.ink)cx.strokeText(n,x,y);cx.fillStyle=color;cx.fillText(n,x,y)};
 const at=(x,y)=>[(x-c.x)*c.z+W/2,(y-c.y)*c.z+H/2+8];for(const q of[[35.345,33.557],[35.455,33.885]]){const p=P({x:q[0],y:q[1]});put('Mediterranean Sea',...at(...p),'italic 500 14px "IBM Plex Sans",sans-serif',col.mute,999)}
 for(const v of seen)if(v.n){const[x,y]=at(...v.c);for(const dy of[0,18,-18,34,-34]){const k=boxes.length;put(v.n,x,y+dy,'600 13px "IBM Plex Sans",sans-serif',col.ink,Math.sqrt(v.a)*c.z);if(boxes.length>k){v.on=c;break}}}
 for(const id of ids){const v=by[id].v;if(!v||!v.n||v.on===c)continue;const[x,y]=at(...P(by[id]));for(const[dx,dy]of[[0,40],[0,-34],[0,100],[0,-94],[90,5],[-90,5],[0,130],[0,-125]]){const k=boxes.length;put(v.n,x+dx,y+dy,'600 13px "IBM Plex Sans",sans-serif',col.ink,999);if(boxes.length>k){v.on=c;break}}}}
const villages=()=>fetch('villages.json').then(r=>r.json()).then(j=>{const mk=v=>{const path=new Path2D,b=[1e9,1e9,-1e9,-1e9];for(const g of v.g){for(let i=0;i<g.length;i+=2){const p=P({x:35+g[i]/1e4,y:33+g[i+1]/1e4});i?path.lineTo(...p):path.moveTo(...p);b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1])}path.closePath()}return{n:v.n,i:v.i,cz:v.c,r:v.r||0,a:v.a,c:P({x:v.p[0],y:v.p[1]}),path,b}};Sea=mk(j.find(v=>v.sea));V=j.filter(v=>!v.sea).map(mk).sort((a,b)=>b.a-a.a);cx.save();cx.setTransform(1,0,0,1,0,0);for(const s of D)if(s.x)s.v=V.find(v=>cx.isPointInPath(v.path,...P(s)));cx.restore();villagesIn();if(fresh()){const pt=t,pp=playing;calc(false);t=pp?pt:total;if(pp){playing=true;ui();roll()}}draw();national()}).catch(()=>{});
function dot(s,red,r){const[x,y]=s;cx.fillStyle=red?col.red:col.green;cx.beginPath();if(red){cx.moveTo(x,y-r*1.5);cx.lineTo(x+r*1.25,y-r*.4);cx.lineTo(x+r*1.25,y+r);cx.lineTo(x-r*1.25,y+r);cx.lineTo(x-r*1.25,y-r*.4);cx.closePath()}else cx.arc(x,y,r,0,7);cx.fill();cx.strokeStyle=col.field;cx.lineWidth=1.5;cx.stroke()}
const cross=([x,y],k)=>{cx.strokeStyle=col.warl;cx.lineWidth=k>3?2:1.3;cx.beginPath();cx.moveTo(x-k,y-k);cx.lineTo(x+k,y+k);cx.moveTo(x+k,y-k);cx.lineTo(x-k,y+k);cx.stroke()};
function draw(){if(!W||!plan)return;cx.clearRect(0,0,W,H);const c=camera(),S=s=>{const p=P(s);return[(p[0]-c.x)*c.z+W/2,(p[1]-c.y)*c.z+H/2+8]};
 const now=students(),sh=shelters(),red=new Set(Object.keys(sh).map(Number));D.forEach(s=>status(s)==='occ'&&red.add(s.id));const act=T.find(x=>t<x.end),lab=[];
 for(const x of T){const q=x.go.length?(t-x.t1)/x.tr:1;
  x.go.forEach(g=>{now[g.h]+=g.n*Math.max(0,Math.min(1,(q-.35)/.65));const k=x.war?g.id:x.id;now[k]=Math.max(0,now[k]-g.n*Math.max(0,Math.min(1,q/.65)))});x.in=Math.max(0,Math.min(1,(t-x.t3-.7)/1.5))*x.people;if(t>=x.t2+.1&&!x.war)red.add(x.id)}
 const wx=act&&act.war,hot=act&&!wx?new Set([act.id,...act.go.map(g=>g.h)]):new Set,seen=ground(c,S,[...hot].map(i=>P(by[i])));
 yellow(cx,p=>[(p[0]-c.x)*c.z+W/2,(p[1]-c.y)*c.z+H/2+8],W,H,c.z<9?.6:1,!act||wx);const kmp=c.z>W/3?.2:c.z>W/9?.5:2;cx.strokeStyle=cx.fillStyle=col.mute;cx.lineWidth=2;cx.beginPath();cx.moveTo(14,H-14);cx.lineTo(14+kmp*c.z,H-14);cx.stroke();cx.font='600 13px "IBM Plex Sans",sans-serif';cx.textAlign='left';cx.direction='ltr';cx.fillText(kmp<1?kmp*1000+' m':kmp+' km',14,H-21);
 const pts=[];cx.globalAlpha=act?.55:1;for(const s of D)if(s.x&&!hot.has(s.id)){const p=S(s);if(p[0]<-9||p[1]<-9||p[0]>W+9||p[1]>H+9)continue;pts.push([p[0]-9,p[1]-10,p[0]+9,p[1]+9]);inWar(s)&&!red.has(s.id)?cross(p,c.z<14?2.5:4):dot(p,red.has(s.id),c.z<14?red.has(s.id)?4.5:3:6)}cx.globalAlpha=1;if(!act)names(c,seen,pts);
 if(wx){const q=(t-act.t1)/act.tr;cx.strokeStyle=cx.fillStyle=col.green;for(const g of act.go){if(!by[g.id].x)continue;const a=S(by[g.id]),b=S(by[g.h]),mx=(a[0]+b[0])/2+(b[1]-a[1])*.12,my=(a[1]+b[1])/2-(b[0]-a[0])*.12;cx.lineWidth=1.2;cx.globalAlpha=.3;cx.beginPath();cx.moveTo(...a);cx.quadraticCurveTo(mx,my,...b);cx.stroke();cx.globalAlpha=1;const n=Math.min(8,Math.ceil(g.n/40));for(let i=0;i<n;i++){const k=(q-i/n*.5)/.5;if(k<=0||k>=1)continue;const e=ez(k),u=1-e;cx.beginPath();cx.arc(u*u*a[0]+2*u*e*mx+e*e*b[0],u*u*a[1]+2*u*e*my+e*e*b[1],2.8,0,7);cx.fill()}}names(c,seen,pts)}
 if(act&&!wx){const a=S(by[act.id]);act.go.forEach((g,gi)=>{const b=S(by[g.h]),mx=(a[0]+b[0])/2+(b[1]-a[1])*.22*(gi%2?-1:1),my=(a[1]+b[1])/2-(b[0]-a[0])*.22*(gi%2?-1:1);cx.strokeStyle=col.green;cx.setLineDash([5,6]);cx.lineWidth=2;cx.globalAlpha=t<x3(act)?.6:.25;cx.beginPath();cx.moveTo(...a);cx.quadraticCurveTo(mx,my,...b);cx.stroke();cx.setLineDash([]);cx.globalAlpha=1;
   const q=(t-act.t1)/act.tr,n=Math.min(60,Math.ceil(g.n/5));cx.fillStyle=col.green;for(let i=0;i<n;i++){const k=(q-i/n*.65)/.35;if(k<=0||k>=1)continue;const j=((i*37)%11-5)*1.1,e=ez(k),u=1-e;cx.beginPath();cx.arc(u*u*a[0]+2*u*e*mx+e*e*b[0]+j,u*u*a[1]+2*u*e*my+e*e*b[1]+((i*53)%11-5)*1.1,3.4,0,7);cx.fill()}});
  const q=(t-act.t3)/2.2,n=Math.min(70,Math.ceil(act.people/10)),av=V.find(v=>v.i===plan.arr.find(z=>z.shelters.some(u=>u.id===act.id))?.v);cx.fillStyle=col.red;for(let i=0;i<n;i++){const k=(q-i/n*.65)/.35;if(k<=0||k>=1)continue;const e=ez(k),o0=av?[(av.c[0]-c.x)*c.z+W/2,(av.c[1]-c.y)*c.z+H/2+8]:null,sx=o0?o0[0]+((i*41)%23-11):a[0]+((i*41)%23-11)*7,sy=o0?o0[1]:H+6;cx.beginPath();cx.arc(sx+(a[0]-sx)*e,sy+(a[1]-sy)*e,3.4,0,7);cx.fill()}
  for(const id of hot)dot(S(by[id]),red.has(id),13);
  const boxes=[...hot].map(id=>{const[x,y]=S(by[id]);return[x-18,y-22,x+18,y+18]});
  for(const id of hot){const s=by[id],isS=id===act.id,r=red.has(id),had=act.re?(sh[id]?.people||0):0,L=isS&&r?`${f(had+act.in)} displaced people`:isS?`${f(now[id])} students`:`${f(now[id])} students${s.pm||act.go.some(g=>g.to==='pm')?', both shifts':` / ${f(s.cap)} places`}`;let nm=s.n;cx.font='600 14px "IBM Plex Sans Arabic","IBM Plex Sans",sans-serif';while(cx.measureText(nm).width>Math.min(230,W*.5)&&nm.length>8)nm=nm.slice(0,-2);if(nm!==s.n)nm+='…';const w1=cx.measureText(nm).width;cx.font='700 17px "IBM Plex Sans",sans-serif';const w=Math.max(w1,cx.measureText(L).width)+20,h=52,[x,y]=S(s);
   let best;for(const[bx,by2]of[[x-w/2,y-h-24],[x-w/2,y+22],[x+24,y-h/2],[x-w-24,y-h/2],[x-w/2,y-2*h-30],[x-w/2,y+h+28]]){const X=Math.max(6,Math.min(W-w-6,bx)),Y=Math.max(6,Math.min(H-h-6,by2)),B=[X,Y,X+w,Y+h],hit=boxes.reduce((a,q)=>a+Math.max(0,Math.min(B[2],q[2])-Math.max(B[0],q[0]))*Math.max(0,Math.min(B[3],q[3])-Math.max(B[1],q[1])),0);if(!best||hit<best.hit)best={B,hit};if(!hit)break}
   boxes.push(best.B);const[X,Y]=best.B;cx.fillStyle=col.bg;cx.strokeStyle=r?col.red:col.green;cx.lineWidth=2;cx.beginPath();cx.roundRect(X,Y,w,h,6);cx.fill();cx.stroke();cx.textAlign='center';cx.fillStyle=col.ink;cx.font='600 14px "IBM Plex Sans Arabic","IBM Plex Sans",sans-serif';cx.direction='rtl';cx.fillText(nm,X+w/2,Y+20);cx.direction='ltr';cx.fillStyle=r?col.red:col.green;cx.font='700 17px "IBM Plex Sans",sans-serif';cx.fillText(L,X+w/2,Y+42)}
  names(c,seen,[...boxes,...pts],[...hot]);
 }
 const i=act?T.indexOf(act):-1;$('steps').querySelectorAll(':scope>li')  .forEach((l,k)=>{const on=i>=0&&+l.dataset.i===i;if(on&&!l.classList.contains('on')&&(!l.previousElementSibling||l.previousElementSibling.dataset.i!==l.dataset.i)&&$('steps').scrollHeight>$('steps').clientHeight+4)$('steps').scrollTo({top:l.offsetTop-$('steps').offsetTop,behavior:still?'auto':'smooth'});l.classList.toggle('on',on)});
 let cap='';if(wx)cap=`Step ${i+1} of ${T.length}: ${f(act.go.reduce((a,g)=>a+g.n,0))} students go to ${pl(new Set(act.go.map(g=>g.h)).size,'school')}`;else if(act){const s=ar(by[act.id]);cap=`Step ${i+1} of ${T.length}: `+(act.go.length&&t<act.t2?act.go.map(g=>`${f(g.n)} students move to ${ar(by[g.h])}, which will then have ${f(end(act,g.h))}`).join('. '):t<act.t3?`${s} is ready for displaced people`:`${f(act.people)} displaced people move into ${s}`)}
 else if(T.length)cap=`${f(plan.people-plan.short)} people housed. ${plan.lost?`${pl(plan.lost,'student')} still without a school place.`:'Every student has a school place.'}`;else cap='Nothing to play yet.';if($('cap').dataset.v!==cap){$('cap').dataset.v=cap;$('cap').innerHTML=cap}
 $('seek').value=t/total*1000}
const x3=x=>x.t2;function end(act,h){let n=students()[h];for(const x of T){for(const g of x.go)if(g.h===h)n+=g.n;if(x===act)break}return n}
function ui(){$('pp').textContent=playing?'Pause':t>=total?'Replay':'Play';$('pp').disabled=!T.length}
let raf=0;const roll=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(tick)};
function tick(n){if(!playing)return;if(last)t=Math.min(total,t+Math.min(.1,(n-last)/1000)*speed);last=n;draw();if(t>=total){playing=false;ui()}else roll()}
$('pp').onclick=()=>{playing=!playing;if(playing&&t>=total)t=0;last=0;ui();if(playing)roll()};
$('seek').oninput=e=>{playing=false;t=e.target.value/1000*total;draw();ui()};$('spd').onclick=()=>{speed=speed===1?2:speed===2?.5:1;$('spd').textContent=(speed===.5?'½':speed)+'×'};
$('steps').onclick=e=>{const l=e.target.closest('#steps>li');if(!l||!l.dataset.i||e.target.closest('details'))return;t=T[+l.dataset.i].t0+.01;last=0;if(still){t=T[+l.dataset.i].t4;draw()}else if(!playing){playing=true;roll()}ui();if(innerWidth<1000)cv.scrollIntoView({block:'center'})};
const fitMap=()=>{if(!D.length)return;const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;W=r.width;H=r.height;cv.width=W*d;cv.height=H*d;cx.setTransform(d,0,0,d,0,0);colors();draw()};new ResizeObserver(fitMap).observe(cv);
new MutationObserver(()=>{colors();draw()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>{colors();draw()});document.fonts?.ready.then(()=>draw());

// ---- controls
// what was tested: any change to it means Test plan has to be pressed again before anything can be saved
let tested='',can=false,dlok=false,ready=false;
const state=()=>[[...o.war],plans.map(p=>p.id),Object.entries(stat).sort()];
const sig=()=>JSON.stringify([o.arr,o.ppr,o.km,o.teach,[...o.lv].sort(),flags.map(k=>o[k]),state()]),fresh=()=>!!tested&&V.length>0&&tested===sig();
let wk,wl=[],nk,nn=false;
const waits=()=>{if(!ready||!D.length)return[];const k=JSON.stringify(state());if(k!==wk){wk=k;wl=waiting(D,status,plans)}return wl};
// students can have to move although nobody arrives: a red school whose students or displaced students were taught elsewhere
const mustMove=()=>{if(!ready||!D.length)return false;const k=JSON.stringify([state(),o.ppr,o.km,o.teach,o.lv,flags.map(k=>o[k])]);if(k!==nk){nk=k;const p=makePlan(D,status,plans,{...o,arr:[]});nn=!!(p.stu.length||p.gfix.length)}return nn};
function live(){syncG();levels();lists();room();gate();pmap.draw()}
const close=()=>{tested='';playing=false;$('result').hidden=true;gate()};
function test(){$('result').hidden=false;calc(true);tested=sig();fitMap();gate();cv.scrollIntoView({behavior:still?'auto':'smooth',block:'center'})}
$('test').onclick=()=>test();
const LI={0:['Level 0','Not to be used'],1:['Level 1','Extreme urgency only'],2:['Level 2','Safe zone, never used'],3:['Level 3','Used as shelter before'],U:['Not rated','No level given'],W:['War zone','In a risk area']};
function levels(){const n=k=>D.filter(s=>s.lv===k&&status(s)==='ok').length;
 if(!$('lvb').children.length)$('lvb').innerHTML=['0','1','2','3','U','W'].map(k=>`<label><input type="checkbox" role="switch" id="lv${k}" data-k="${k}"><span><b>${LI[k][0]}</b>${LI[k][1]}</span><em></em></label>`).join('');
 for(const b of $('lvb').querySelectorAll('input')){const c=n(b.dataset.k);b.checked=o.lv.includes(b.dataset.k);b.closest('label').querySelector('em').textContent=pl(c,'school')}
 const bad=['0','W'].filter(k=>o.lv.includes(k));$('lvn').hidden=!bad.length;$('lvn').textContent=`${bad.map(k=>LI[k][0]).join(' and ')} on: these schools are normally kept out of use.`;
 $('reset').hidden=nums.every(k=>o[k]===DEF[k])&&flags.every(k=>o[k]===DEF[k])&&[...o.lv].sort().join()===[...DEF.lv].sort().join()}
$('reset').onclick=()=>{const{teach,war,arr}=o;o={...DEF,lv:[...DEF.lv],seq:[],teach,war,arr};inputs();ch()};
$('lvb').onchange=e=>{const k=e.target.dataset.k;o.lv=o.lv.includes(k)?o.lv.filter(x=>x!==k):[...o.lv,k];ch()};
function inputs(){nums.forEach(k=>$(k).value=o[k]);flags.forEach(k=>$(k).checked=o[k]);$('teach').value=o.teach;$('teachn').textContent=['Only buildings with no students are used.','The host has free places and already teaches every grade, in the same shift.','The host may need a kindergarten or grade 7 to 9 room, or go slightly over capacity where the ministry decided the move.'][o.teach]}
const ch=()=>{save();live()};
nums.forEach(k=>$(k).oninput=e=>{const v=+e.target.value;if(e.target.value===''||!(v>=LIM[k][0])||v>LIM[k][1])return;o[k]=k==='km'?v:Math.round(v);ch()});nums.forEach(k=>$(k).onchange=e=>{const v=+e.target.value;if(e.target.value!==''&&v>=LIM[k][0]&&v<=LIM[k][1]){e.target.value=o[k];return}e.target.value=o[k];toast(`Enter a number from ${f1(LIM[k][0])} to ${f1(LIM[k][1])}. Still using ${f1(o[k])}.`,1)});flags.forEach(k=>$(k).onchange=e=>{o[k]=e.target.checked;ch()});
$('teach').onchange=e=>{o.teach=+e.target.value;inputs();ch()};
// ---- arrivals: the form, the list of groups and the people still waiting for a place
let pick='',editing='',target='',tried=new Set;
const red=c=>o.war.includes(c),named=v=>`${v.n}, ${v.cz}`;
const findV=q=>{q=q.trim().toLowerCase();if(!q)return;const l=V.filter(v=>v.n&&v.cz);return l.find(v=>named(v).toLowerCase()===q)||(m=>m.length===1?m[0]:undefined)(l.filter(v=>v.n.toLowerCase()===q))};
const newA=()=>'a'+[...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('');
const val=e=>e.value.trim()===''?0:+e.value;
// 12, 50, 23 and 15 in every hundred; the parts always add up to the total
const prop=(n,w)=>{const s=w.reduce((a,b)=>a+b,0)||1,x=w.map(q=>n*q/s),r=x.map(Math.floor);let left=n-r.reduce((a,b)=>a+b,0);for(const[,i]of x.map((q,i)=>[q-r[i],i]).sort((a,b)=>b[0]-a[0]||a[1]-b[1]))if(left-->0)r[i]++;return r};
// only the totals are asked. The planner needs a school stage to choose schools, so it spreads them by age itself
const readC=()=>{const p=['aboys','agirls'].map(i=>prop(val($(i)),[12,50,23,15]));return Object.fromEntries(STG.map((k,j)=>[k,[p[0][j],p[1][j]]]))};
function room(){const e=$('aroom'),set=m=>{if(e.textContent!==m)e.textContent=m};panel();chosen();warnRoom();if(!ready||!V.length){e.textContent='';return}const v=V.find(v=>v.i===pick);if(!v){set('Choose a village from the list, or tap it on the map.');return}
 if(red(pick)){e.innerHTML=`<b>${esc(named(v))} is in the war area. People cannot be sent there.</b>`;return}const{r,a,b,can}=facts(v);if(can==null){e.textContent='';return}
 set(`${useNow().get(pick)==='full'?`${VN(pick)} is in use and full. ${a.more?`About ${f(a.more)} more people fit there if other schools become shelters.`:'No other school there can become a shelter with these settings.'} `:''}${can?`Within ${r} km: up to ${f(can)} more people, if no school places are needed (${f(b.free)} now, ${f(b.more)} if other schools become shelters). Fewer if they bring students.`:`There is no room for more people within ${r} km.`} Free student places: ${f(b.seats)}.`)}
// the figures of the chosen village (a) and of the circle around it (b), kept until something they depend on changes.
// can = how many more people a plan would really house, without students. It can take longer, so it is filled in after the panel is drawn; until then it is null
let fk,fv;function facts(v){const st=now0(),r=o.arr.find(a=>a.id===editing)?.r||5,k=JSON.stringify([rk,o.war,v.i,r,o.ppr,o.km,o.teach,o.lv,flags.map(k=>o[k])]);if(k!==fk){const at=t=>areaFacts(D,status,st,o,D.filter(t).map(s=>[s,atVillage(s,v)])),a=at(s=>s.vi===v.i),b=at(s=>inCircle(s,v,r));fk=k;fv={r,can:null,a:{...a,more:null,maxPeople:null},b:{...b,more:null,maxPeople:null}};
  setTimeout(()=>{if(fk!==k)return;const can=canHouse(D,status,plans,o,v.i,r),fix=(x,n)=>({...x,more:Math.max(0,n-x.free),maxPeople:x.idp+n});fv={r,can,a:fix(a,Math.min(a.free+a.more,can)),b:fix(b,can)};room()},30)}return fv}
// the group as it is typed now, exactly as Add this group saves it
const typed=v=>{const old=o.arr.find(a=>a.id===editing),a={id:old?old.id:newA(),v:v.i,n:val($('an')),c:readC(),r:old?old.r:5,est:true,org:$('aorg').value,g:''};return{old,a,arr:old?o.arr.map(q=>q===old?a:q):[...o.arr,a]}};
// a trial plan while the planner types: does this group fit? It changes nothing and blocks nothing. An answer is removed as soon as anything it depends on changes
let ck='',ct;function warnRoom(){const v=ready&&V.find(v=>v.i===pick),n=val($('an')),B=val($('aboys')),G=val($('agirls')),ok=v&&o.war===saved&&!red(pick)&&whole(n)&&n>0&&whole(B)&&whole(G)&&B+G<=n,k=ok?JSON.stringify([pick,n,B,G,editing,o.arr,o.ppr,o.km,o.teach,o.lv,flags.map(k=>o[k]),state()]):'';if(k===ck)return;ck=k;clearTimeout(ct);if($('awarn').textContent)$('awarn').textContent='';if(!ok)return;
 ct=setTimeout(()=>{if(k!==ck)return;const{a,arr}=typed(v),q=makePlan(D,status,plans,{...o,arr}).arr.find(x=>x.id===a.id),S=B+G,bad=q.short>0||q.noseat>0,h=[a.r<10?'10 km, offered after the test':'',o.dbl?'':'afternoon shifts, under Planning rules','another village for some of them'].filter(Boolean);$('awarn').className=bad?'bad':'s';
  $('awarn').textContent=bad?`${q.placed?`Only ${f(q.placed)} of ${f(n)} people fit`:n===1?'This person does not fit':`None of the ${f(n)} people fit`} within ${a.r} km. Missing: ${MISS[q.why]||'shelter places'}. You can still test it. What may help: ${h.length>1?h.slice(0,-1).join('; ')+'; or ':''}${h.at(-1)}.`:`${n===1?'This person fits':`All ${f(n)} people fit`} within ${a.r} km${S?`, and ${S===1?'the student gets':`all ${f(S)} students get`} a school place`:''}.`},400)}
for(const i of['an','aboys','agirls'])$(i).addEventListener('input',warnRoom);
// the panel with the figures of the chosen village. Only what changed is written again, and it is not a live region: the line under the village field is
let shutP=false,lastP='';const pad=()=>$('vp').hidden||getComputedStyle($('vp')).position!=='absolute'?0:$('vp').offsetWidth+80,put=(i,h)=>{const e=$(i);if(e.was!==h){e.was=h;e.innerHTML=h}};
function panel(){if(pick!==lastP){lastP=pick;shutP=false;$('vp').scrollTop=0}const v=ready&&V.find(v=>v.i===pick),on=!!v&&!red(pick)&&!shutP;$('vp').hidden=!on;$('pwrap').classList.toggle('open',on);if(!on)return;
 const{r,a,b}=facts(v),u=useNow().get(pick),ab=x=>x===a?'<small>about</small> ':'',head=`<thead><tr><th scope="col"><span class="vh">Figure</span></th><th scope="col">This village</th><th scope="col">Within ${r} km</th></tr></thead>`,row=(t,k,c='',g=x=>f(x[k]))=>`<tr class="${c}"><th scope="row">${t}</th><td>${g(a)}</td><td>${g(b)}</td></tr>`;
 put('vpt',esc(named(v)));
 put('vps',`<i class="${u||''}"></i>${u==='room'?'In use, space left':u==='full'?`In use, full.${a.more?` About ${f(a.more)} more people fit if other schools here become shelters.`:''}`:a.n?'Not used now':'Not used now. No public school here.'}`);
 put('vpb',`<table>${head}<tbody>${row('Maximum students','maxStudents','main')}${row('Students now','students','main')}${row('Maximum people','','main',x=>x.maxPeople==null?'…':(x.maxPeople?ab(x):'')+f(x.maxPeople))}${row('Displaced people now','','main',x=>f(x.idp)+(x.est?'*':''))}
  <tr class="sub"><th colspan="3" scope="colgroup">More people who can come</th></tr>${row('Now, closing no school','free')}${row('Extra, if other schools become shelters','','',x=>x.more==null?'…':(x.more?ab(x):'')+f(x.more))}${row('Free student places','seats')}</tbody></table>`);
 const N=[b.est?'* Some of these people were counted in May 2026. There is no newer number.':'','Maximum people is without students. Fewer fit when they bring students, who need school places nearby.','Maximum people and maximum students cannot both be reached: a school that becomes a shelter stops teaching.',a.students>a.maxStudents&&a.n?'This village has more students now than recorded places in its teaching schools.':'',b.students>b.maxStudents?`Within ${r} km there are more students now than recorded places in the teaching schools.`:'',draft?'The submitted plan is not counted until it is approved.':''];
 put('vpn',N.filter(Boolean).map(t=>`<p>${t}</p>`).join(''));
 const M=['Up to these numbers: the stages of one school share the same places, so do not add them up.',b.nocap?`${pl(b.nocap,'school')} within ${r} km ${b.nocap===1?'has':'have'} no recorded capacity. Only the students there now are counted in the maximum.`:''];
 put('vpm',`<table>${head}<tbody>${STG.map(k=>row(stageT[k],'','',x=>`<span class="vh">up to </span>${f(x.byStage[k])}`)).join('')}</tbody></table>${M.filter(Boolean).map(t=>`<p>${t}</p>`).join('')}`)}
$('vpx').onclick=()=>{shutP=true;panel();chosen();$('psel').querySelector('[data-show]')?.focus()};
// every village chosen on this page, each with its own way to clear it
function chosen(){const box=$('psel');if(!V.length)return;const l=o.arr.filter(a=>!a.g&&a.v&&a.id!==editing),p=pick&&V.find(v=>v.i===pick);$('aclr').hidden=!p&&!$('av').value.trim();
 box.hidden=!p&&!l.length;box.innerHTML=(p?`<button type="button" data-p="1" aria-label="Clear ${esc(named(p))}">${esc(VN(pick))} ×</button>${shutP&&!red(pick)?'<button type="button" data-show="1">Show figures</button>':''}`:'')+l.map(a=>`<button type="button" data-g="${esc(a.id)}" aria-label="Remove the group of ${f(a.n)} people in ${esc(VN(a.v))}">${esc(VN(a.v))}, ${f(a.n)} people ×</button>`).join('')+((p?1:0)+l.length>1?'<button type="button" class="all" data-all="1">Clear all</button>':'')}
$('psel').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.show){shutP=false;panel();chosen();const v=V.find(v=>v.i===pick);if(v)pmap.show(v);$('vpx').focus({preventScroll:true});return}if(d.p||d.all)clearForm();if(d.g||d.all)o.arr=o.arr.filter(a=>d.all?a.g:a.id!==d.g);$('ph').textContent=d.all?'All chosen villages cleared.':'Village cleared.';ch()};
$('aclr').onclick=()=>{pick='';$('av').value='';$('aerr').textContent='';$('ph').textContent='Village cleared.';room();pmap.draw();$('av').focus()};
function choose(v){pick=v?v.i:'';if(v){$('av').value=named(v);$('ph').textContent=red(v.i)?`${named(v)} is in the war area. People cannot be sent there.`:`${named(v)} chosen for the new group.`}$('aerr').textContent='';room();v?pmap.show(v):pmap.draw()}
$('av').oninput=e=>{const q=e.target.value.trim().toLowerCase(),v=V.find(v=>v.n&&named(v).toLowerCase()===q);pick=v?v.i:'';if(v){choose(v);pmap.go(v)}else{room();pmap.draw()}};
$('av').onchange=e=>{const v=findV(e.target.value);if(v){choose(v);pmap.go(v)}};
function clearForm(){pick='';editing='';for(const i of['av','an','aboys','agirls','aorg'])$(i).value='';$('aadd').textContent='Add this group';$('acancel').hidden=true;$('aerr').textContent='';room()}
$('acancel').onclick=()=>{clearForm();pmap.draw()};
$('aform').onsubmit=e=>{e.preventDefault();const v=V.find(v=>v.i===pick)||findV($('av').value),n=val($('an')),B=val($('aboys')),G=val($('agirls')),bad=(m,i)=>{$('aerr').textContent=m;$(i).focus()};
 if(!v)return bad('Choose the village that receives these people.','av');if(red(v.i))return bad(`${named(v)} is in the war area. Choose another one.`,'av');
 if(!(whole(n)&&n>0))return bad(n>200000?'One group can have up to 200,000 people.':'Type how many people are arriving, as a whole number.','an');if(!whole(B)||!whole(G))return bad('Use whole numbers for the students, 0 or more.',whole(B)?'agirls':'aboys');
 if(B+G>n)return bad(`There are ${f(B+G)} students but only ${f(n)} people. People include the students.`,'an');
 const{old,arr}=typed(v);o.arr=arr;clearForm();$('asay').textContent=`${f(n)} people arriving in ${named(v)} ${old?'saved':'added'}.`;ch()};
// a waiting group follows what is really waiting: if its numbers changed, it starts again as one group
function syncG(){if(!ready||o.war!==saved||!D.length)return;const W=waits(),keys=new Set(o.arr.map(a=>a.g).filter(Boolean));let changed=false;
 for(const k of keys){const w=W.find(w=>w.key===k),l=o.arr.filter(a=>a.g===k);if(w&&l.reduce((a,p)=>a+p.n,0)===w.n&&l.reduce((a,p)=>a+cnt(p.c),0)===cnt(w.c)&&l.every(p=>p.org===(w.org||'')))continue;changed=true;o.arr=o.arr.filter(a=>a.g!==k);if(w)o.arr.push(groupE(w,l[0].v,l[0].r))}
 if(changed)save()}
const groupE=(w,v,r=5)=>({id:newA(),v,n:w.n,c:copyC(w.c),r,est:false,org:w.org||'',g:w.key});
const stus=c=>{const b=STG.reduce((a,k)=>a+c[k][0],0),g=STG.reduce((a,k)=>a+c[k][1],0);return b+g?`${pl(b+g,'student')} (${f(b)} male, ${f(g)} female)`:'no students'};
const radius=a=>a.r===10||tried.has(a.id)?`<div class="seg" role="group" aria-label="Search distance">${[5,10].map(r=>`<button type="button" data-r="${r}" data-id="${esc(a.id)}" aria-pressed="${a.r===r}">${r} km</button>`).join('')}</div>`:'';
const field=(a,key,label)=>`<label>${label}<input list="wd" autocomplete="off" placeholder="Village name" data-id="${a?esc(a.id):''}" data-key="${esc(key)}" value="${a&&a.v&&V.length?esc(vfull(a.v)):''}"></label>${a&&a.v&&red(a.v)?'<p class="bad">This village is red now. Choose another one.</p>':''}`;
function lists(){chosen();$('wadn').textContent=`${pl(saved.length,'village')} marked now.`;const W=waits();$('wsec').hidden=!W.length;
 $('wlist').innerHTML=W.map(w=>{const l=o.arr.filter(a=>a.g===w.key),what='Left without a place by the last plan';
  return`<li><p><b>${f(w.n)} ${w.n===1?'person':'people'}</b>, ${w.est&&!cnt(w.c)?'number of students not known':stus(w.c)}</p><p class="s">${what}${w.org&&!w.id&&V.length?`. From ${esc(VN(w.org))}`:''}.</p>${(l.length?l:[null]).map(a=>`${field(a,w.key,l.length>1?`Where do ${f(a.n)} of them go?`:'Where do they go?')}${a?radius(a):''}`).join('')}${l.length>1?`<button type="button" data-join="${esc(w.key)}">Join them in one group again</button>`:''}</li>`}).join('');
 const l=o.arr.filter(a=>!a.g);$('asec').hidden=!l.length;
 $('alist').innerHTML=l.map(a=>`<li><p><b>${a.v?esc(V.length?vfull(a.v):''):'Village not chosen'}</b></p><p class="s">${f(a.n)} ${a.n===1?'person':'people'}, ${stus(a.c)}${a.org&&V.length?`. From ${esc(VN(a.org))}`:''}.</p>${!a.v||red(a.v)?field(a,'','Where do they go?'):''}${radius(a)}<p class="btn"><button type="button" data-edit="${esc(a.id)}" aria-label="Edit ${f(a.n)} people">Edit</button><button type="button" data-rm="${esc(a.id)}" aria-label="Remove ${f(a.n)} people">Remove</button></p></li>`).join('')}
function setDest(i){const v=findV(i.value),{id,key}=i.dataset,say=m=>{$('asay').textContent=m;toast(m,1)};if(!v){if(i.value.trim())say('Choose a village from the list.');return}if(red(v.i))return say(`${named(v)} is in the war area. Choose another one.`);
 let a=o.arr.find(a=>a.id===id);if(a)o.arr=o.arr.map(q=>q===a?{...a,v:v.i}:q);else{const w=waits().find(w=>w.key===key);if(!w)return;o.arr=[...o.arr,groupE(w,v.i)]}target='';ch();pmap.go(v)}
for(const box of['wlist','alist']){$(box).onchange=e=>{if(e.target.matches('input'))setDest(e.target)};
 $(box).addEventListener('focusin',e=>{if(e.target.matches('input'))target=e.target.dataset.id||'k:'+e.target.dataset.key});
 $(box).onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.r){o.arr=o.arr.map(a=>a.id===d.id?{...a,r:+d.r}:a);tried.add(d.id);ch();$(box).querySelector(`[data-r="${d.r}"][data-id="${d.id}"]`)?.focus()}
  if(d.join){const w=waits().find(w=>w.key===d.join),first=o.arr.find(a=>a.g===d.join);o.arr=[...o.arr.filter(a=>a.g!==d.join),groupE(w,first.v,first.r)];ch()}
  if(d.rm){o.arr=o.arr.filter(a=>a.id!==d.rm);if(editing===d.rm)clearForm();ch();$('av').focus()}
  if(d.edit){const a=o.arr.find(a=>a.id===d.edit);clearForm();editing=a.id;pick=a.v;$('av').value=a.v?vfull(a.v):'';$('an').value=a.n;$('aorg').value=a.org;['aboys','agirls'].forEach((q,i)=>$(q).value=STG.reduce((z,k)=>z+a.c[k][i],0)||'');$('aadd').textContent='Save this group';$('acancel').hidden=false;room();const v=V.find(v=>v.i===a.v);if(v)pmap.go(v);$('an').focus()}}}
// the buttons on a group that does not fit
$('cards').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.ten){o.arr=o.arr.map(a=>a.id===d.ten?{...a,r:10}:a);ch();test()}
 if(d.dbl){o.dbl=true;inputs();ch();test()}
 if(d.split){const a=o.arr.find(a=>a.id===d.split),q=plan.arr.find(p=>p.id===d.split);if(!a||!q)return;
  // every number is divided in the same proportion, and the two parts add up to the group again
  const flat=[...STG.flatMap(k=>a.c[k]),a.n-cnt(a.c)],keep=prop(q.placed,flat),rest=flat.map((x,i)=>x-keep[i]),mk=l=>Object.fromEntries(STG.map((k,j)=>[k,[l[2*j],l[2*j+1]]])),b2={...a,id:newA(),v:'',n:a.n-q.placed,c:mk(rest),r:5};
  o.arr=o.arr.flatMap(p=>p===a?[{...a,n:q.placed,c:mk(keep)},b2]:[p]);close();ch();target=b2.id;const i=document.querySelector(`input[data-id="${b2.id}"]`);$('asay').textContent=`Choose a village for the other ${f(b2.n)} people.`;toast(`Choose a village for the other ${f(b2.n)} people.`);i?.scrollIntoView({block:'center'});i?.focus({preventScroll:true})}};

const plain=()=>{const n=s=>`${s.n} (${s.id})`,who=id=>plan.arr.flatMap(a=>a.shelters.filter(q=>q.id===id).map(q=>`${f(q.n)} from ${VN(a.v)}`)).join('; '),src=id=>who(id)?` ${who(id)}.`:'';
 return[$('head').textContent,...$('kpi').querySelectorAll('div')].map(x=>x.innerText?x.innerText.replace(/\s*\n+\s*/g,', '):x).join('\n')+'\n\n'+[...plan.reuse.map((x,i)=>`Step ${i+1}. Send ${f(x.people)} people to free places in ${n(by[x.id])}.${src(x.id)}`),...plan.moves.map((m,j)=>[`Step ${j+1+plan.reuse.length}. ${n(by[m.id])}`,...m.go.map(g=>`  Move ${f(g.n)} students to ${n(by[g.h])}, ${g.d.toFixed(1)} km, ${cover(g)}.`),`  House ${f(m.people)} people (${f(m.places)} places).${src(m.id)}`,...warn(m).map(w=>'  Check: '+w)].join('\n')),
 ...plan.arr.map(a=>[`Students arriving in ${vfull(a.v)}`,...bySchool(plan.gst.filter(g=>g.e===a.id)).map(g=>`  ${f(g.m)} male, ${f(g.f)} female to ${n(by[g.h])}, ${dist(g)} from the shelter in ${n(by[g.s])}, ${shiftD(g)}.`)].join('\n')),
 ...[plan.gfix.map(g=>`  ${f(g.n)} displaced students from the shelter in ${n(by[g.s])} to ${n(by[g.h])}, ${shiftD(g)}.`),plan.stu.map(g=>`  ${f(g.n)} local students from ${n(by[g.id])} to ${n(by[g.h])}, ${dist(g)}, ${shiftT(g)}.`)].filter(l=>l.length).map(l=>['Students leaving red schools',...l].join('\n'))].join('\n\n')+(plan.short?`\n\n${f(plan.short)} people still have no place.`:'')+(plan.lost?`\n\n${f(plan.lost)} students still have no place.`:'')};

$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(plain());$('copy').textContent='Copied'}catch{$('copy').textContent='Could not copy'}setTimeout(()=>$('copy').textContent='Copy instructions',1800)};
let tt;function toast(m,bad){$('toast').textContent=m;$('toast').className=bad?'bad on':'on';clearTimeout(tt);tt=setTimeout(()=>$('toast').className='',4500)}
let dl=null;
function log(){const S0=D.length?shelters():{},tot=Object.values(S0).reduce((a,p)=>a+p.people,0);$('cnt').textContent=plans.length?` (${plans.length})`:'';$('store').textContent=plans.length?`${f(tot)} people are in ${pl(Object.keys(S0).length,'school')} now. Each plan starts from where the one before left everyone.${ADMIN?' Plans are removed from the latest backwards: an older plan cannot be removed before the ones after it.':''}`:'';
 $('log').innerHTML=plans.map((p,i)=>{const local=sumN(p.stu||[])+(p.moves||[]).reduce((a,m)=>a+(m.n||0),0),disp=sumN(p.gst||[])+sumN(p.gfix||[]);return`<li><span><b>Plan ${i+1}: ${f(p.people)} people</b>${p.where?', '+esc(p.where):''}, ${new Date(p.at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}${p.approvedBy&&p.approvedBy!==p.by?`, by ${esc(p.by)}, approved by ${esc(p.approvedBy)}`:p.by?`, activated by ${esc(p.by)}`:''}${locked.includes(p.id)?', <b>Carried out</b>':''}<br><span class="m">${p.moves.map(m=>by[m.id]?ar(by[m.id]):'').join(', ')||(p.people?'Used free places':'No new shelter')}${disp?`<br>${f(disp)} displaced students got a school place.`:''}${local?`<br>${f(local)} local students moved.`:''}</span></span><span class="btn" style="flex:none">${dl?`<button data-dl="pdf" data-p="${i}" aria-label="Download plan ${i+1} as PDF">PDF</button><button data-dl="xlsx" data-p="${i}" aria-label="Download plan ${i+1} as Excel">Excel</button>`:''}${i===plans.length-1&&ADMIN&&!locked.includes(p.id)?'<button data-u="1">Remove</button>':''}</span></li>`}).join('')||`<li class="none"><b>${ready?'No plan activated yet.':'Loading the plans.'}</b><p>${ready?'When a plan is approved, its schools are marked as shelters and the next plan works around them.':''}</p>${ready?'<a class="btnl" href="#plan">Go to the plan</a>':''}</li>`}
const LV={0:'Level 0',1:'Level 1',2:'Level 2',3:'Level 3',W:'War zone',U:'Not rated'},OP={ok:'Available',new:'Renovated, protect',occ:'Occupied now',off:'Do not use'};
let sort={k:'st',d:-1},page=0;const COL=[['n','School'],['a','District'],['lv','Level'],['st','Students',1],['cap','Places per shift',1],['rm','Classrooms',1],['hk','Housed in May 2026',1],['w','Works and damage'],['now','Now'],['av','Availability']],SZ=20;
const place=s=>s.c;
function table(){const q=$('q').value.trim(),a=$('fa').value,l=$('fl').value,n=$('fn').value,sh=shelters(),st=students(),pm=now0().pm,dp=id=>(now0().gst?.[id]||[]).reduce((a,g)=>a+g.m+g.f,0),R=s=>!!(sh[s.id]||status(s)==='occ');
 const val={n:s=>s.n,a:place,lv:s=>s.lv,st:s=>st[s.id],cap:s=>s.cap,rm:s=>s.rm,hk:s=>s.hk||0,w:s=>s.w?(s.w.includes('major')?'a':s.w.includes('minor')?'b':'c'):'z',now:s=>+R(s),av:raw},v=val[sort.k];
 let rows=D.filter(s=>(!q||s.n.includes(q)||String(s.id).startsWith(q)||(s.v&&s.v.n.toLowerCase().includes(q.toLowerCase()))||s.k.toLowerCase()===q.toLowerCase())&&(!a||(a==='S1'?s.a==='S'&&s.core:a.length===1?s.a===a:s.c===a))&&(!l||s.lv===l)&&(!n||(n==='shelter'?R(s):n==='teach'?!R(s)&&!inWar(s):n==='war'?inWar(s):raw(s)===n))).sort((x,y)=>{const p=v(x),z=v(y);return(typeof p==='string'?p.localeCompare(z,'ar'):p-z)*sort.d||x.id-y.id});
 const N=rows.length,pg=Math.max(1,Math.ceil(N/SZ));page=Math.min(page,pg-1);$('count').textContent=`${pl(N,'school')}${N<D.length?` of ${D.length}`:''}`;$('clear').hidden=!(q||a||l||n);$('pg').textContent=`Page ${page+1} of ${pg}`;$('prev').disabled=!page;$('next').disabled=page>=pg-1;$('pager').hidden=pg<2;
 $('th').innerHTML=COL.map(([k,t,r])=>`<th class="${r?'num':''}" aria-sort="${sort.k===k?(sort.d>0?'ascending':'descending'):'none'}"><button data-k="${k}">${t}<span aria-hidden="true">${sort.k===k?(sort.d>0?' ▲':' ▼'):''}</span></button></th>`).join('');
 $('tb').innerHTML=rows.slice(page*SZ,page*SZ+SZ).map(s=>'<tr>'+[ar(s)+(s.v&&s.v.n?`<span class="m vil">${esc(s.v.n)}</span>`:''),esc(s.c)+`<span class="m vil">Cluster ${esc(s.k.split(' ').pop())}</span>`,LV[s.lv],f(st[s.id])+(dp(s.id)?`<span class="m vil">${f(dp(s.id))} displaced</span>`:'')+(pm[s.id]&&!sh[s.id]?`<span class="m vil">${f(pm[s.id])} afternoon</span>`:'')+(s.was?`<span class="m vil">${f(s.was)} moved or closed</span>`:''),s.cap?f(s.cap):'<span class="m">No data</span>',s.rm?s.rm+(s.est?'<span class="m vil">estimate</span>':''):'<span class="m">No data</span>',s.hk?f(s.hk)+`<span class="m vil">${s.hf?'full':'had room'}</span>`:'<span class="m">No record</span>',`<span class="wk">${esc(s.w)||'<span class="m">None recorded</span>'}</span>${s.dm?`<span class="m vil">${DMG[s.dm]} damage</span>`:''}`,R(s)?`<b class="r tag">Shelter</b>${sh[s.id]?`<span class="m vil">${f(sh[s.id].people)} people</span>`:''}`:inWar(s)?'<b class="r tag">War area</b>':'<b class="g tag">Teaching</b>',`<select id="s${s.id}" data-id="${s.id}" aria-label="Availability of school ${s.id}"${ADMIN?'':' disabled'}>${Object.entries(OP).map(([k,v])=>`<option value="${k}"${raw(s)===k?' selected':''}>${v}</option>`).join('')}</select>`].map((c,i)=>`<td class="${COL[i][2]?'num':''}" data-l="${COL[i][1]}"><span>${c}</span></td>`).join('')+'</tr>').join('')||'<tr class="none"><td colspan="10"><b>No school matches these filters.</b></td></tr>'}
$('th').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.k;sort=sort.k===k?{k,d:-sort.d}:{k,d:['st','cap','rm','hk','now'].includes(k)?-1:1};table();$('th').querySelector(`[data-k=${k}]`).focus()};
$('clear').onclick=()=>{for(const i of['q','fa','fl','fn'])$(i).value='';page=0;table()};$('prev').onclick=()=>{page--;table()};$('next').onclick=()=>{page++;table()};
const VW=['plan','war','lebanon','schools',...(MAY?['draft']:[]),'activated','guide'];let used0=[],nsel='',ncam,lims={},lkey='';const nv=$('nmap'),nx=nv.getContext('2d');
function national(){if($('v-lebanon').hidden||!D.length)return;const box=nv.getBoundingClientRect(),w=box.width,h=box.height,d=devicePixelRatio||1;if(!w)return;if(nv.width!==Math.round(w*d)||nv.height!==Math.round(h*d)){nv.width=Math.round(w*d);nv.height=Math.round(h*d)}colors();
 const inS=s=>!nsel||(nsel.length===1?s.a===nsel:s.c===nsel),p=D.filter(s=>s.x&&inS(s)).map(P),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),z=Math.min((w-60)/Math.max(3,x1-x0),(h-60)/Math.max(3,y1-y0)),ox=w/2-(x0+x1)/2*z,oy=h/2-(y0+y1)/2*z;ncam={z,ox,oy};
 nx.setTransform(d,0,0,d,0,0);nx.fillStyle=col.field;nx.fillRect(0,0,w,h);const seen=V.filter(v=>v.b[2]*z+ox>0&&v.b[0]*z+ox<w&&v.b[3]*z+oy>0&&v.b[1]*z+oy<h);
 nx.setTransform(d*z,0,0,d*z,d*ox,d*oy);if(Sea){nx.fillStyle=col.sea;nx.fill(Sea.path)}const wset=new Set(o.war);nx.strokeStyle=col.edge;nx.lineWidth=(z>12?.8:.35)/z;const U=useNow();for(const v of seen){nx.fillStyle=wset.has(v.i)?col.war:useCol(U,v);nx.fill(v.path);nx.stroke(v.path)}nx.setTransform(d,0,0,d,0,0);
 const R=z>25?6:z>9?4.5:3,dk=getComputedStyle(nv).getPropertyValue('--dk');const e=document.createElement('i');e.style.color='var(--dk)';nv.after(e);const C=getComputedStyle(e).color;e.remove();
 for(const pass of[0,1,2])for(const s of D){const k=s.lv==='3'?2:s.lv==='2'?1:0;if(!s.x||k!==pass)continue;const q=P(s),x=q[0]*z+ox,y=q[1]*z+oy;nx.globalAlpha=inS(s)?1:.25;nx.beginPath();if(k===2){nx.arc(x,y,R,0,7);nx.fillStyle=C;nx.fill();nx.strokeStyle=col.land;nx.lineWidth=.8;nx.stroke()}else if(k===1){nx.arc(x,y,R-.6,0,7);nx.fillStyle=col.land;nx.fill();nx.strokeStyle=C;nx.lineWidth=R>4?2:1.5;nx.stroke()}else{nx.arc(x,y,R*.55,0,7);nx.strokeStyle=col.land;nx.lineWidth=1.6;nx.stroke();nx.fillStyle=col.mute;nx.fill()}}nx.globalAlpha=1;
 if(nsel.length>1||nsel==='B'||nsel==='S'){const K={};for(const s of D)if(s.x&&inS(s))(K[s.k]??=[]).push(P(s));used0=[];for(const[k,l]of Object.entries(K)){const p=[...l].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),half=q=>{const h=[];for(const a of q){while(h.length>1&&cr(h.at(-2),h.at(-1),a)<=0)h.pop();h.push(a)}h.pop();return h},H=l.length>2?[...half(p),...half([...p].reverse())]:p,q=H.map(a=>[a[0]*z+ox,a[1]*z+oy]);nx.beginPath();q.forEach((a,i)=>i?nx.lineTo(...a):nx.moveTo(...a));nx.closePath();nx.lineJoin='round';nx.strokeStyle=C;nx.globalAlpha=.16;nx.lineWidth=z>17?22:14;nx.stroke();nx.fillStyle=C;nx.globalAlpha=.1;nx.fill();nx.globalAlpha=1;const top=q.reduce((a,b)=>b[1]<a[1]?b:a);used0.push([`Cluster ${k.split(' ').pop()}`,top[0],Math.max(18,top[1]-16)])}}else used0=[];
 // names: regions when zoomed out, villages when zoomed in
 const used=[],lab=(n,x,y,font,max)=>{nx.font=font;const g=nx.measureText(n).width/2+3,B=[x-g,y-12,x+g,y+5];if(max<g*1.3||B[0]<3||B[2]>w-3||B[1]<3||B[3]>h-3||used.some(q=>B[0]<q[2]&&B[2]>q[0]&&B[1]<q[3]&&B[3]>q[1]))return;used.push(B);nx.textAlign='center';nx.lineJoin='round';nx.strokeStyle=col.land;nx.lineWidth=4;nx.strokeText(n,x,y);nx.fillStyle=col.ink;nx.fillText(n,x,y)};
 used.push(yellow(nx,p=>[p[0]*z+ox,p[1]*z+oy],w,h,z<9?.6:1));
 for(const[n,x,y]of used0)lab(n,x,y,'700 15px "IBM Plex Sans",sans-serif',999);
 const G={};for(const s of D)if(s.x){const g=G[s.c]??=[0,0,0],q=P(s);g[0]+=q[0];g[1]+=q[1];g[2]++}for(const[n,g]of Object.entries(G))if(z<28)lab(n,g[0]/g[2]*z+ox,g[1]/g[2]*z+oy,'600 13px "IBM Plex Sans",sans-serif',999);
 if(z>=11)for(const v of seen)if(v.n)lab(v.n,v.c[0]*z+ox,v.c[1]*z+oy-8,'500 13px "IBM Plex Sans",sans-serif',Math.sqrt(v.a)*z*1.3);
 ntable()}
function ntable(){const key=JSON.stringify([o.ppr,o.km,o.lv,flags.map(k=>o[k]),state()]);if(key!==lkey){lkey=key;lims={};for(const a of'SBMNKHX')lims[a]=[0,1,2].map(k=>{return roomIn(D,status,plans,{...o,teach:k,arr:[]},s=>s.a===a)})}
 const st=students(),row=(l,t,cls,k,btn)=>{const c=x=>l.filter(s=>s.lv===x).length;return`<tr class="${cls}${nsel===k?' on':''}"><td><button data-k="${esc(k)}" aria-pressed="${nsel===k}">${esc(t)}</button></td><td class="num">${f(l.length)}</td><td class="num">${f(c('3'))}</td><td class="num">${f(c('2'))}</td><td class="num">${f(l.reduce((a,s)=>a+st[s.id],0))}</td>${btn}</tr>`};
 const cur=nsel.length>1?D.find(s=>s.c===nsel)?.a:nsel;$('nb').innerHTML=Object.entries(AN).map(([k,v])=>{const l=D.filter(s=>s.a===k);return row(l,v,'reg',k,lims[k].map(x=>`<td class="num">${f(x)}</td>`).join(''))+(cur===k&&k!=='B'?[...new Set(l.map(s=>s.c))].map(c=>[c,l.filter(s=>s.c===c)]).sort((a,b)=>b[1].filter(s=>s.lv==='3').length-a[1].filter(s=>s.lv==='3').length).filter(e=>e[0]!==v).map(e=>row(e[1],e[0],'cz',e[0],`<td class="num" colspan="3"><button data-l="${esc(e[0])}">See list</button></td>`)).join(''):'')}).join('')+`<tr class="reg"><td>All of Lebanon</td><td class="num">${f(D.length)}</td><td class="num">${f(D.filter(s=>s.lv==='3').length)}</td><td class="num">${f(D.filter(s=>s.lv==='2').length)}</td><td class="num">${f(D.reduce((a,s)=>a+st[s.id],0))}</td>${[0,1,2].map(k=>`<td class="num">${f(Object.values(lims).reduce((a,b)=>a+b[k],0))}</td>`).join('')}</tr>`;$('nh').textContent=nsel?(AN[nsel]||nsel):'All public schools in Lebanon';$('nall').hidden=!nsel}
$('nb').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.l){$('clear').click();$('fa').value=b.dataset.l;sort={k:'lv',d:-1};page=0;table();location.hash='schools';return}nsel=nsel===b.dataset.k?'':b.dataset.k;national()};$('nall').onclick=()=>{nsel='';national()};
nv.onclick=e=>{const b=nv.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;let best,bd=18;for(const s of D)if(s.x){const q=P(s),g=Math.hypot(q[0]*ncam.z+ncam.ox-x,q[1]*ncam.z+ncam.oy-y);if(g<bd){bd=g;best=s}}$('ninfo').innerHTML=best?`<b>${ar(best)}</b><br>${esc(best.c)}, cluster ${esc(best.k.split(' ').pop())}, ${LV[best.lv]}, ${f(students()[best.id])} students, ${best.cap?f(best.cap)+' places per shift':'no capacity recorded'}${best.w?'. '+esc(best.w):''}`:'Tap a school on the map to see its details.'};
new ResizeObserver(()=>national()).observe(nv);matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>national());new MutationObserver(()=>national()).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});

// ---- village maps: one on the Plan page to choose where people go, one on the War areas page
// use: colour the villages by use. pad(): width on the right side that is covered by the panel
function vmap(id,zi,zo,page,tap,extra,use,pad=()=>0){const wv=$(id),x=wv.getContext('2d');let wc={x:14,y:-5,z:0},wd=null;const wp=new Map;
 const fit=l=>{if(!l.length||!wv.clientWidth)return;const b=[1e9,1e9,-1e9,-1e9];for(const v of l){b[0]=Math.min(b[0],v.b[0]);b[1]=Math.min(b[1],v.b[1]);b[2]=Math.max(b[2],v.b[2]);b[3]=Math.max(b[3],v.b[3])}wc={x:(b[0]+b[2])/2,y:(b[1]+b[3])/2,z:Math.min(60,(wv.clientWidth-40)/(b[2]-b[0]),(wv.clientHeight-40)/(b[3]-b[1]))}};
 function draw(){if($(page).hidden||!V.length)return;const b=wv.getBoundingClientRect(),w=b.width,h=b.height,d=devicePixelRatio||1;if(!w)return;if(wv.width!==Math.round(w*d)||wv.height!==Math.round(h*d)){wv.width=Math.round(w*d);wv.height=Math.round(h*d)}colors();if(!wc.z){const m=new Set(o.war),l=V.filter(v=>m.has(v.i));fit(l.length?l:V)}
 const{z}=wc,ox=w/2-wc.x*z,oy=h/2-wc.y*z,W2=new Set(o.war),seen=V.filter(v=>v.b[2]*z+ox>0&&v.b[0]*z+ox<w&&v.b[3]*z+oy>0&&v.b[1]*z+oy<h);
 x.setTransform(d,0,0,d,0,0);x.fillStyle=col.field;x.fillRect(0,0,w,h);x.setTransform(d*z,0,0,d*z,d*ox,d*oy);x.fillStyle=col.sea;x.fill(Sea.path);x.lineJoin='round';x.strokeStyle=col.edge;x.lineWidth=(z>12?1:.4)/z;const U=use?useNow():new Map;for(const v of seen){x.fillStyle=W2.has(v.i)?col.war:useCol(U,v);x.fill(v.path);x.stroke(v.path)}x.strokeStyle=col.warl;x.lineWidth=(z>12?1.8:.8)/z;for(const v of seen)if(W2.has(v.i))x.stroke(v.path);x.setTransform(d,0,0,d,0,0);
 const sh=shelters(),R=z>25?6:z>9?4.5:2.2,used=[];for(const s of D)if(s.x){const p=P(s),X=p[0]*z+ox,Y=p[1]*z+oy;if(X<0||Y<0||X>w||Y>h)continue;const red=sh[s.id]||status.occ(s)&&!now0().left.has(s.id);if(!red&&inWar(s))continue;x.fillStyle=red?col.red:col.green;x.beginPath();red?x.rect(X-R,Y-R,2*R,2*R):x.arc(X,Y,R,0,7);x.strokeStyle=col.land;x.lineWidth=z>9?2.4:1.6;x.stroke();x.fill();if(z>9)used.push([X-R,Y-R,X+R,Y+R])}
 const lab=(n,X,Y,font,max)=>{x.font=font;const g=x.measureText(n).width/2+3,B=[X-g,Y-12,X+g,Y+5];if(max<g*1.3||B[0]<3||B[2]>w-3||B[1]<3||B[3]>h-3||used.some(q=>B[0]<q[2]&&B[2]>q[0]&&B[1]<q[3]&&B[3]>q[1]))return;used.push(B);x.textAlign='center';x.strokeStyle=col.land;x.lineWidth=4;x.strokeText(n,X,Y);x.fillStyle=col.ink;x.fillText(n,X,Y)};
 used.push(yellow(x,p=>[p[0]*z+ox,p[1]*z+oy],w,h,z<9?.6:1));
 if(z<13){const G={};for(const v of V)if(v.cz){const g=G[v.cz]??=[0,0,0];g[0]+=v.c[0]*v.a;g[1]+=v.c[1]*v.a;g[2]+=v.a}for(const[n,g]of Object.entries(G))lab(n,g[0]/g[2]*z+ox,g[1]/g[2]*z+oy,'600 13px "IBM Plex Sans",sans-serif',999)}else for(const v of seen)if(v.n)for(const dy of[0,17,-17]){const k=used.length;lab(v.n,v.c[0]*z+ox,v.c[1]*z+oy+dy,'600 13px "IBM Plex Sans",sans-serif',Math.sqrt(v.a)*z*1.3);if(used.length>k)break}
 extra?.(x,p=>[p[0]*z+ox,p[1]*z+oy],z,lab)}
 const at=(X,Y)=>{const px=(X-wv.clientWidth/2)/wc.z+wc.x,py=(Y-wv.clientHeight/2)/wc.z+wc.y;x.save();x.setTransform(1,0,0,1,0,0);const v=V.find(v=>v.cz&&px>=v.b[0]&&px<=v.b[2]&&py>=v.b[1]&&py<=v.b[3]&&x.isPointInPath(v.path,px,py));x.restore();return v};
 const wz=(k,X=(wv.clientWidth-pad())/2,Y=wv.clientHeight/2)=>{const z=Math.max(2.2,Math.min(140,wc.z*k)),px=(X-wv.clientWidth/2)/wc.z+wc.x,py=(Y-wv.clientHeight/2)/wc.z+wc.y;wc={z,x:px-(X-wv.clientWidth/2)/z,y:py-(Y-wv.clientHeight/2)/z};draw()};
 $(zi).onclick=()=>wz(1.6);$(zo).onclick=()=>wz(1/1.6);wv.addEventListener('wheel',e=>{e.preventDefault();wz(Math.exp(-e.deltaY*.0015),e.offsetX,e.offsetY)},{passive:false});
wv.onpointerdown=e=>{try{wv.setPointerCapture(e.pointerId)}catch{}wp.set(e.pointerId,[e.offsetX,e.offsetY]);wd=wp.size===1?{x:e.offsetX,y:e.offsetY,m:0}:{m:1}};
wv.onpointermove=e=>{const q=wp.get(e.pointerId);if(!q)return;const dx=e.offsetX-q[0],dy=e.offsetY-q[1];if(wp.size===2){const o2=[...wp].find(([k])=>k!==e.pointerId)[1],a=Math.hypot(q[0]-o2[0],q[1]-o2[1]),b=Math.hypot(e.offsetX-o2[0],e.offsetY-o2[1]);wp.set(e.pointerId,[e.offsetX,e.offsetY]);if(a>10)wz(b/a,o2[0],o2[1]);return}if(!wd.m&&Math.hypot(e.offsetX-wd.x,e.offsetY-wd.y)<6)return;wd.m=1;wp.set(e.pointerId,[e.offsetX,e.offsetY]);wc.x-=dx/wc.z;wc.y-=dy/wc.z;draw()};
 wv.onpointerup=e=>{const hit=wp.delete(e.pointerId)&&wd&&!wd.m;if(!hit||wp.size)return;const v=at(e.offsetX,e.offsetY);if(v)tap(v)};wv.onpointercancel=e=>wp.delete(e.pointerId);
 new ResizeObserver(()=>draw()).observe(wv);matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>draw());new MutationObserver(()=>draw()).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 return{draw,fit,go(v){const z=Math.max(wc.z,22);wc={x:v.c[0]+pad()/2/z,y:v.c[1],z};draw()},
  // move the map only as far as needed to keep the village clear of the panel and the buttons
  show(v){const{z}=wc,w=wv.clientWidth-pad(),h=wv.clientHeight,a=Math.min((v.b[2]-v.b[0])/2*z+16,w/2),b=Math.min((v.b[3]-v.b[1])/2*z+16,(h-56)/2),mx=(v.b[0]+v.b[2])/2,my=(v.b[1]+v.b[3])/2,X=(mx-wc.x)*z+wv.clientWidth/2,Y=(my-wc.y)*z+h/2;wc.x-=(Math.max(a,Math.min(w-a,X))-X)/z;wc.y-=(Math.max(56+b,Math.min(h-b,Y))-Y)/z;draw()}}}
// the chosen village, the circle searched around it and the villages already receiving people
const circle=(x,S,z)=>{const ring=(v,w)=>{x.save();const k=z;x.lineJoin='round';x.strokeStyle=col.ink;x.lineWidth=w;const[ox,oy]=S([0,0]),d=devicePixelRatio||1;x.setTransform(d*k,0,0,d*k,d*ox,d*oy);x.strokeStyle=col.land;x.lineWidth=(w+3)/k;x.stroke(v.path);x.strokeStyle=col.ink;x.lineWidth=w/k;x.stroke(v.path);x.restore()};
 for(const a of o.arr){const v=V.find(v=>v.i===a.v);if(v)ring(v,2)}
 const v=V.find(v=>v.i===pick);if(!v)return;const r=o.arr.find(a=>a.id===editing)?.r||5;ring(v,3.5);const[X,Y]=S(v.c);x.beginPath();x.arc(X,Y,r*z,0,7);x.lineWidth=5;x.strokeStyle=col.land;x.globalAlpha=.7;x.stroke();x.globalAlpha=1;x.setLineDash([7,6]);x.lineWidth=2.5;x.strokeStyle=col.ink;x.stroke();x.setLineDash([])};
const pmap=vmap('pmap','pi','po','v-plan',v=>{const i=target&&document.querySelector(`#v-plan input[data-${target.startsWith('k:')?'key':'id'}="${target.replace('k:','')}"]`);
 if(i&&!i.value){i.value=named(v);setDest(i);return}target='';if(red(v.i)){$('ph').textContent=`${named(v)} is in the war area. People cannot be sent there.`;return}if(v.i===pick){$('aclr').click();return}choose(v);
 // on a phone the figures are under the map: bring the main ones into view
 if(!$('vp').hidden&&!pad()){const d=Math.min($('vp').getBoundingClientRect().top+250-innerHeight,$('pmap').getBoundingClientRect().top-8);if(d>0)scrollBy({top:d,behavior:still?'auto':'smooth'})}},circle,true,()=>pad());
// ---- war areas page
const rmap=vmap('wmap','wi','wo','v-war',v=>{if(!ADMIN){$('wh').textContent=`${named(v)}${red(v.i)?' is in the war area':' is not in the war area'}. Only an administrator can change the war areas.`;return}const on=red(v.i);setWar(on?o.war.filter(x=>x!==v.i):[...o.war,v.i],on?`${named(v)} unmarked.`:`${named(v)} marked as war area. About ${f(v.r)} residents.`)});
const warText=(l=o.war)=>{const w=new Set(l),g={};for(const v of V)if(v.cz&&w.has(v.i))(g[v.cz]??=[]).push(v.n||'unnamed village');return Object.entries(g).map(([c,n])=>n.length===V.filter(v=>v.cz===c).length?`all of ${c}`:`${n.length>6?`${n.length} villages`:n.join(', ')} in ${c}`).join('; ')||'none'};
function setWar(l,say,at='wh'){if(!ADMIN)return;const n=[...new Set(l)].sort();if(!redEdit)red0=saved;redEdit=n.join()===saved.join()?null:n;setRed();warList();warInfo();rmap.draw();$('wh').textContent='';$('pmsg').textContent='';if(say)$(at).textContent=say}
const changes=()=>{const a=new Set(saved),b=new Set(redEdit||saved);return{add:[...b].filter(x=>!a.has(x)),del:[...a].filter(x=>!b.has(x))}};
// what saving would close, and the chips for the villages changed
function warList(){if(!V.length)return;const{add,del}=changes(),n=add.length+del.length;
 $('pch').innerHTML=[...add.map(c=>`<button data-v="${esc(c)}" aria-label="Do not mark ${esc(VN(c))}">${esc(VN(c))} ×</button>`),...del.map(c=>`<button data-b="${esc(c)}" aria-label="Keep ${esc(VN(c))} red">${esc(VN(c))}, no longer red ×</button>`)].slice(0,12).join('')+(n>12?`<span class="m">and ${f(n-12)} more</span>`:'');
 $('wbar').hidden=!ADMIN;$('wsave').disabled=$('wx').disabled=!n;$('wn').textContent=n?`You changed ${pl(n,'village')}. Nothing is saved yet.`:'No change yet. Tap a village on the map, search for it, or choose a whole caza.';$('wsum').textContent='';
 if(n){const was=warIds(saved),is=warIds(redEdit),r=now0(),shut=D.filter(s=>is.has(s.id)&&!was.has(s.id)),back=D.filter(s=>was.has(s.id)&&!is.has(s.id)).length,stu=shut.reduce((a,s)=>a+(r.opened[s.id]?0:s.am0+s.pm0),0),ppl=shut.reduce((a,s)=>a+(r.opened[s.id]?r.opened[s.id].people:status.occ({id:s.id,off:s.off})&&!r.left.has(s.id)?s.hk||0:0),0);
  $('wsum').textContent=`Saving closes ${pl(shut.length,'school')} with ${pl(stu,'student')} and ${f(ppl)} ${ppl===1?'person':'people'} in shelters there${back?`, and reopens ${pl(back,'school')}`:''}.${ppl?' The site does not move people in shelters: they choose where to go.':''}`}
 $('rnow').textContent=`Red now: ${warText(saved)}.`}
// students of the red schools who are not yet reported as arrived somewhere
function warInfo(){if(!V.length||!D.length)return;const red=warIds(saved),G=new Map;for(const s of D)if(red.has(s.id)){const k=s.vi||'c:'+s.c,g=G.get(k)||G.set(k,{name:s.vi?vfull(s.vi):`${s.c}, school with no map position`,k,n:0,stu:0,got:0}).get(k);g.n++;g.stu+=s.am0+s.pm0}
 let unknown=0;for(const p of plans)for(const a of p.arr||[])if(!a.g){if(!a.org)unknown+=cnt(a.c);else if(G.has(a.org))G.get(a.org).got+=cnt(a.c)}
 const l=[...G.values()].sort((a,b)=>b.stu-a.stu),sum=k=>l.reduce((a,g)=>a+g[k],0),left=l.reduce((a,g)=>a+Math.max(0,g.stu-g.got),0);
 const row=(name,g,cl='')=>`<tr class="${cl}"><td><span>${esc(name)}</span></td><td class="num" data-l="Schools"><span>${f(g.n)}</span></td><td class="num" data-l="Students"><span>${f(g.stu)}</span></td><td class="num" data-l="Reported arriving"><span>${f(g.got)}</span></td><td class="num" data-l="Not yet located"><span><b>${f(g.left??Math.max(0,g.stu-g.got))}</b>${g.got>g.stu?'<span class="m vil">more arrived than registered</span>':''}</span></td></tr>`;
 $('nyl').innerHTML=l.length?row('All red villages',{n:sum('n'),stu:sum('stu'),got:sum('got'),left},'tot')+l.map(g=>row(g.name,g)).join(''):'<tr><td colspan="5">No red village has a school.</td></tr>';
 heldList(); $('unk').textContent=`${pl(unknown,'student')} arrived from a village that was not given. They are not taken off this table.`;$('unk').hidden=!unknown}
// People who were in a shelter when its village became a war area. The site does not choose a place for them: it only says who was there
const heldRow=e=>{const s=by[e.id],n=e.c?stud(e.c):e.stu||0;return`<li><b>${ar(s)}</b> in ${esc(s.vi&&V.some(v=>v.i===s.vi)?vfull(s.vi):s.c)}: <b class="r">${e.est?'about ':''}${f(e.n)} ${e.n===1?'person':'people'}</b>${n?`, ${pl(n,'student')} among them`:''}</li>`};
const heldAll=()=>{const w=warIds(saved),m=new Map;for(const p of plans)for(const e of p.evac||[])if(e.people>0&&w.has(e.id))m.set(e.id,{id:e.id,n:e.people,stu:e.stu,est:e.est});for(const e of heldRed())m.set(e.id,e);return[...m.values()]};
function heldList(){const L=heldAll();$('rheld').hidden=!L.length;$('rhl').innerHTML=L.map(heldRow).join('')}
const HK='shelter-told-'+S.user.id;let told=[];try{const l=JSON.parse(localStorage.getItem(HK)||'[]');if(Array.isArray(l))told=l}catch{}
const setTold=l=>{told=l;try{localStorage.setItem(HK,JSON.stringify(l))}catch{}};
// the pop-up: once for each shelter and person using the site; again if the village is unmarked and marked later
function tell(){if(!ready||!V.length||!D.length||document.querySelector('dialog[open]'))return;const key=e=>e.id+':'+e.n,L=heldAll(),n=L.filter(e=>!told.includes(key(e))),ids=L.map(key).sort();if(!n.length){if(ids.join()!==told.join())setTold(ids);return}
 const sum=n.reduce((a,e)=>a+e.n,0);$('hs').textContent=`We had ${n.some(e=>e.est)?'about ':''}${f(sum)} ${sum===1?'person':'people'} in ${pl(n.length,'shelter')} in this area.`;$('hl').innerHTML=n.map(heldRow).join('');$('hx').onclick=()=>{setTold(ids);$('hd').close()};$('hd').onclose=()=>setTold(ids);$('hd').showModal();$('hx').focus()}
function villagesIn(){$('wd').innerHTML=V.filter(v=>v.n&&v.cz).map(v=>`<option value="${esc(named(v))}">`).join('');const cz=[...new Set(V.map(v=>v.cz).filter(Boolean))].sort();$('pc').innerHTML='<option value="">Choose a caza</option>'+cz.map(c=>`<option>${esc(c)}</option>`).join('');origins();warList();warInfo();live();rmap.draw();log();tell()}
// the village people came from: red villages first
function origins(){const was=$('aorg').value,l=V.filter(v=>v.n&&v.cz).sort((a,b)=>named(a).localeCompare(named(b))),opt=v=>`<option value="${esc(v.i)}">${esc(named(v))}</option>`,w=new Set(saved);$('aorg').innerHTML=`<option value="">Not known</option><optgroup label="Red villages">${l.filter(v=>w.has(v.i)).map(opt).join('')}</optgroup><optgroup label="Other villages">${l.filter(v=>!w.has(v.i)).map(opt).join('')}</optgroup>`;$('aorg').value=was}
$('pc').onchange=e=>{const c=e.target.value;if(!c)return;const l=V.filter(v=>v.cz===c);rmap.fit(l);if(ADMIN)setWar([...o.war,...l.map(v=>v.i)],`All of ${c} marked as war area.`,'pmsg');else rmap.draw()};
$('pq').oninput=e=>{const q=e.target.value.trim().toLowerCase(),v=V.find(v=>v.n&&named(v).toLowerCase()===q);if(v){e.target.value='';rmap.go(v);if(ADMIN)setWar([...o.war,v.i],`${named(v)} marked as war area. About ${f(v.r)} residents.`,'pmsg');else $('pmsg').textContent=`${named(v)}${red(v.i)?' is in the war area':' is not in the war area'}.`}};
$('pq').onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const q=e.target.value.trim().toLowerCase(),l=V.filter(v=>v.n&&v.n.toLowerCase().startsWith(q));if(!q)return;if(l.length===1){e.target.value=`${l[0].n}, ${l[0].cz}`;$('pq').oninput(e)}else $('pmsg').textContent=l.length?`${l.length} villages start with "${e.target.value}". Choose one from the list.`:/[\u0600-\u06ff]/.test(q)?'Village names here are in English letters.':`No village starts with "${e.target.value}".`};
$('pch').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.v)setWar(o.war.filter(x=>x!==b.dataset.v),'Village removed.','pmsg');else setWar([...o.war,b.dataset.b],'Village stays red.','pmsg')};
const undoRed=()=>{redEdit=null;setRed();warList();warInfo();rmap.draw()};
$('wx').onclick=()=>{undoRed();$('pmsg').textContent='Your changes were removed.'};
function view(){const k=location.hash.slice(1),h=VW.includes(k)?k:'plan';VW.forEach(v=>$('v-'+v).hidden=v!==h);document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+h?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));if(D.length&&setRed()){table();log()}if(h==='lebanon')setTimeout(national);if(h==='plan')setTimeout(()=>{live();pmap.draw()});if(h==='war')setTimeout(()=>{warList();warInfo();rmap.draw()});scrollTo(0,0)}addEventListener('hashchange',view);
$('rules').open=$('levels').open=innerWidth>=1000;
$('tb').onchange=async e=>{const id=e.target.dataset.id,v=e.target.value,was=stat[id];stat[id]=v;try{await S.api('/status',{id,v})}catch(x){stat[id]=was;toast(S.say(x,'That change was not saved. Try again.'),1)}live();table();($('s'+id)||$('q')).focus()};
$('q').oninput=$('fa').onchange=$('fl').onchange=$('fn').onchange=()=>{page=0;table()};function refresh(){log();table();warList();warInfo();live()}
function boot(){if(!ADMIN&&MAY){document.querySelector('nav a[href="#draft"]').firstChild.data='Submitted plan';$('dh').textContent='Submitted plan';$('dp').textContent='Only an administrator can approve it. You can change or delete your own plan while it waits.'}applyRed();view();inputs();$('ro').hidden=ADMIN;if(!ADMIN){$('keep').classList.add('go');$('pq').placeholder='Look up a village'}refresh();
$('fa').innerHTML+=Object.entries(AN).map(([k,v])=>`<optgroup label="${v}"><option value="${k}">All ${v}</option>${k==='S'?'<option value="S1">Saida city area</option>':[...new Set(D.filter(s=>s.a===k).map(s=>s.c))].filter(c=>c!==v).map(c=>`<option>${esc(c)}</option>`).join('')}</optgroup>`).join('');connect()}
// ---- downloads: every file is built here from the plan record, so an archived plan can be downloaded again at any time
// Archived plans made before the arrivals change have no arr, gst, gfix or stu: missing arrays count as empty
const srcT=(id,A)=>(A||[]).flatMap(e=>(e.shelters||[]).filter(s=>String(s.id)===String(id)).map(s=>`${f(s.n)} to ${VN(e.v)}${e.org?' from '+VN(e.org):''}`));
const shT=g=>g.from==='am'&&g.to==='pm'?'Afternoon (was morning)':g.from==='pm'&&g.to==='am'?'Morning (was afternoon)':g.to==='pm'?'Afternoon':'Morning';
const joined=l=>{const m=new Map;for(const g of l){const k=[g.id,g.h,g.from,g.to].join(),e=m.get(k);e?e.n+=g.n:m.set(k,{...g})}return[...m.values()]};
const exRecv=(g,A)=>{const e=A.find(x=>x.id&&x.id===g.e)||A.find(x=>(x.shelters||[]).some(s=>String(s.id)===String(g.s)));return e?VN(e.v):''};
const exSc=(e,x)=>(e.c&&e.c[x])||[0,0];
const exMiss=e=>{const w={beds:'not enough beds',seats:'not enough school seats',village:'no receiving village'}[e.why]||'',t=[e.short?`${f(e.short)} people`:'',e.noseat?`${f(e.noseat)} students without a seat`:''].filter(Boolean).join(', ');return[t,w].filter(Boolean).join('; ')};
function report(p,prev,no){const A=p.arr||[],moves=p.moves||[],gst=p.gst||[],gfix=p.gfix||[];
 const pq={...p,evac:p.evac||[],arr:A,moves,gst,gfix,stu:p.stu||[],reuse:p.reuse||[],late:p.late||[]};
 const b=replay(D,prev),after=copy(b);carry(after,pq);
 const q={...pq,reuse:pq.reuse.map(x=>({...x})),moves:moves.map(m=>({...m})),wait:p.wait??b.wait,fresh:p.fresh??p.people,
  disp:[...bySchool(gst),...bySchool(gfix.map(g=>({...g,from:g.to})))].map(g=>({...g,rv:exRecv(g,A)})),
  loc:[...moves.flatMap(m=>(m.go||[]).map(g=>({...g,id:m.id,why:'School becomes a shelter'}))),...pq.stu.map(g=>({...g,why:'School is in the war area'}))]};
 repAm=after.am;const checks=q.moves.map(m=>[m,warn(m)]);repAm=null;
 const housed=no?p.people:p.people-(p.short||0),war=p.war||o.war,at=no?new Date(p.at):new Date,day=at.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}),tm=at.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}),sum=l=>l.reduce((a,g)=>a+g.n,0),seated=sum(q.disp),locN=sum(q.loc),
  vs=[...new Set(A.map(e=>e.v).filter(Boolean))].map(c=>VN(c)).join(', ')||'none recorded';
 const iso=`${at.getFullYear()}-${String(at.getMonth()+1).padStart(2,'0')}-${String(at.getDate()).padStart(2,'0')}`;
 return{q,checks,war,housed,no,after,where:vs,status:no?`Activated on ${day} at ${tm}`:`Not approved yet. Made on ${day} at ${tm}`,title:no?`School shelter plan ${no}`:'School shelter plan, not approved yet',file:`School shelter plan ${no||'not approved yet'} - ${iso}`,
  facts:[['People housed',housed],['New arrivals',q.fresh],['People who left shelters in war areas on their own',pq.evac.reduce((a,e)=>a+(e.people||0),0)],['Waiting from the plan before',q.wait||0],['People still without a place',p.short||0],['Schools opened as shelters',q.moves.length],['Displaced students with a school place',seated],['Displaced students without a place',p.lost||0],['Local students who move',locN]]}}
// Excel: a small workbook writer (stored zip, inline text, live totals)
function xlsx(sheets){const X=t=>String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),L=i=>i>25?L(Math.floor(i/26)-1)+L(i%26):String.fromCharCode(65+i),files=[],H='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n',NS='http://schemas.openxmlformats.org/',M=`xmlns="${NS}spreadsheetml/2006/main"`;
 sheets.forEach((s,i)=>{const hr=s.head,last=s.rows.length,W=s.cols.length;const rows=s.rows.map((r,y)=>`<row r="${y+1}"${y===hr?' ht="32" customHeight="1"':''}>${r.map((c,x)=>{if(c===''||c==null)return'';const ref=L(x)+(y+1),st=y===hr?1:s.bold&&s.bold.includes(y)?3:0;if(typeof c==='object')return`<c r="${ref}" s="4"><f>${X(c.f)}</f><v>${c.v}</v></c>`;if(typeof c==='number')return`<c r="${ref}" s="${s.plain&&s.plain.includes(x)?6:2}"><v>${c}</v></c>`;return`<c r="${ref}" t="inlineStr" s="${st||(/[\u0600-\u06ff]/.test(c)?5:0)}"><is><t xml:space="preserve">${X(c)}</t></is></c>`}).join('')}</row>`).join('');
  files.push([`xl/worksheets/sheet${i+1}.xml`,`${H}<worksheet ${M}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0">${hr>=0?`<pane ySplit="${hr+1}" topLeftCell="A${hr+2}" activePane="bottomLeft" state="frozen"/>`:''}</sheetView></sheetViews><cols>${s.cols.map((w,x)=>`<col min="${x+1}" max="${x+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${hr>=0&&last>hr+1?`<autoFilter ref="A${hr+1}:${L(W-1)}${last}"/>`:''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`])});
 const F=(b,c,z=10)=>`<font>${b?'<b/>':''}<sz val="${z}"/><color rgb="FF${c}"/><name val="Arial"/></font>`,XF=(f0,fi,n,al)=>`<xf numFmtId="${n}" fontId="${f0}" fillId="${fi}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment ${al}/></xf>`;
 files.push(['xl/styles.xml',`${H}<styleSheet ${M}><fonts count="4">${F(0,'0E2A35')}${F(1,'FFFFFF')}${F(1,'0E2A35')}${F(1,'103C4C',14)}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF103C4C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">${XF(0,0,0,'vertical="top" wrapText="1"')}${XF(1,2,0,'vertical="center" wrapText="1"')}${XF(0,0,3,'vertical="top"')}${XF(3,0,0,'vertical="center"')}${XF(2,0,3,'vertical="top"')}${XF(0,0,0,'vertical="top" horizontal="right" readingOrder="2" wrapText="1"')}${XF(0,0,0,'vertical="top" horizontal="left"')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
 ['xl/workbook.xml',`${H}<workbook ${M} xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${X(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets>${(d=>d?`<definedNames>${d}</definedNames>`:'')(sheets.map((s,i)=>s.head>=0&&s.rows.length>s.head+1?`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${X(s.name)}'!$A$${s.head+1}:$${L(s.cols.length-1)}$${s.rows.length}</definedName>`:'').join(''))}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
 ['xl/_rels/workbook.xml.rels',`${H}<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
 ['_rels/.rels',`${H}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`]);
 files.unshift(['[Content_Types].xml',`${H}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`]);
 const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n}),crc=u=>{let c=-1;for(const b of u)c=T[(c^b)&255]^(c>>>8);return(c^-1)>>>0},out=[],cd=[];let off=0;const le=(...a)=>{const u=[];for(const[v,n]of a)for(let i=0;i<n;i++)u.push(v/2**(8*i)&255);return new Uint8Array(u)};
 for(const[name,txt]of files){const n=new TextEncoder().encode(name),u=new TextEncoder().encode(txt),c=crc(u),h=[[20,2],[0x800,2],[0,2],[0,2],[0x5b9c,2],[c,4],[u.length,4],[u.length,4],[n.length,2],[0,2]];out.push(le([0x04034b50,4],...h),n,u);cd.push(le([0x02014b50,4],[20,2],...h,[0,2],[0,2],[0,2],[0,4],[off,4]),n);off+=30+n.length+u.length}
 const cl=cd.reduce((a,u)=>a+u.length,0);return new Blob([...out,...cd,le([0x06054b50,4],[0,2],[0,2],[files.length,2],[files.length,2],[cl,4],[off,4],[0,2])])}
function book(R){const q=R.q,A=q.arr,w=new Set(R.war),wv2=V.filter(v=>w.has(v.i)),fv=k=>R.facts.find(x=>x[0]===k)[1],ST=['k','e','i','s'];
 const sh=[['Step','Area','Caza','Cluster','CERD no.','School that becomes a shelter','People housed','Places','Where the people come from','Students leaving','Check before use'],...R.checks.map(([m,c],i)=>{const s=by[m.id];return[i+1,AN[s.a],s.c,s.k,s.id,s.n,m.people,m.places,srcT(m.id,A).join('; '),m.go.reduce((a,g)=>a+g.n,0),c.join(' ')]}),...q.reuse.map(x=>{const s=by[x.id];return['Free places',AN[s.a],s.c,s.k,s.id,s.n,x.people,'',srcT(x.id,A).join('; '),0,'Already a shelter']})];
 const ah=['Receiving village','Caza','Came from','People','Housed','Male students','Female students','Total students','Seated','Radius (km)','Missing'],
  arrRows=A.map((e,i)=>{const y=i+2;return[VN(e.v),(V.find(x=>x.i===e.v)||{}).cz||'',e.org?VN(e.org):'',e.n,e.placed||0,...[0,1].map(i=>ST.reduce((a,x)=>a+exSc(e,x)[i],0)),{f:`SUM(F${y}:G${y})`,v:e.c?cnt(e.c):0},e.seats||0,e.r||'',exMiss(e)]});
 const dh=['Receiving village','Shelter CERD no.','Shelter','School CERD no.','School that teaches them','Caza','Male','Female','Total','Shift','Km from shelter'],
  dr=q.disp.map(g=>{const s=by[g.s],h=by[g.h];return[g.rv||'',s.id,s.n,h.id,h.n,h.c,g.m,g.f,g.n,shT(g),g.d==null?'Not known':Math.round(g.d*10)/10]});
 const lh=['Reason','From CERD no.','From school','From caza','From cluster','To CERD no.','To school','To caza','To cluster','Students','Shift','Straight-line distance (km)','Moved by an earlier plan'],
  lr=q.loc.map(g=>{const a=by[g.id],h=by[g.h];return[g.why,a.id,a.n,a.c,a.k,h.id,h.n,h.c,h.k,g.n,shT(g),g.d==null?'Not known':Math.round(g.d*10)/10,g.home!=null&&g.home!==g.id?'Yes, from school '+g.home:'No']});
 const S="'Shelter schools'!",DS="'Displaced students'!",N="'Local student moves'!",
  fx={'People housed':{f:`SUM(${S}G2:G${Math.max(2,sh.length)})`,v:R.housed},'Displaced students with a school place':{f:`SUM(${DS}I2:I${Math.max(2,dr.length+1)})`,v:fv('Displaced students with a school place')},'Local students who move':{f:`SUM(${N}J2:J${Math.max(2,lr.length+1)})`,v:fv('Local students who move')}};
 const sum=[[R.title],[R.status],[`Receiving villages: ${R.where}`],[''],...R.facts.map(([k,n])=>[k,fx[k]||n]),[''],['War areas',warText(R.war)],['Method','Each arriving group is housed within 5 km of its receiving village, or 10 km only when the planner chose it. A group split over several shelters keeps the same share of male and female students, and those students get seats within the same radius of their shelter. The ages of the displaced students are not asked: the site estimates them to choose schools that teach every age. Free beds in open shelters are used first, then empty buildings, then the schools whose closing moves the fewest local students. Afternoon shifts are used only where the school has no afternoon students of its own and the double shift setting is on. Places are from May 2026 counts or 10 people per classroom, so check them on site.']];
 return xlsx([{name:'Summary',cols:[44,70],rows:sum,head:-1,bold:[0]},
  {name:'Arriving groups',cols:[30,18,22,10,10,9,9,9,9,9,9,9,9,12,10,11,11,40],rows:[ah,...arrRows],head:0},
  {name:'Shelter schools',cols:[11,18,17,17,9,44,10,9,38,10,70],rows:sh,head:0,plain:[0,4]},
  {name:'Displaced students',cols:[26,11,40,11,40,17,16,9,9,10,18,12],rows:[dh,...dr],head:0,plain:[1,3]},
  {name:'Local student moves',cols:[25,10,42,17,17,10,42,17,17,10,22,14,24],rows:[lh,...lr],head:0,plain:[1,5]},
  ...(wv2.length?[{name:'War area villages',cols:[30,20,16],rows:[['Village','Caza','Residents, 2025 estimate'],...wv2.sort((a,b)=>a.cz.localeCompare(b.cz)||a.n.localeCompare(b.n)).map(v=>[v.n||'Unnamed',v.cz,v.r])],head:0}]:[])])}
// PDF: pages are drawn on a canvas, so Arabic names are shaped by the browser, then placed one picture per page
function paper(R){const PW=842,PH=595,K=2.4,M=36,pages=[];let c,x,y;const AR=/[\u0600-\u06ff]/,F=(w,z)=>`${w} ${z}px "IBM Plex Sans","IBM Plex Sans Arabic",Arial,sans-serif`,q=R.q;
 const page=()=>{c=document.createElement('canvas');c.width=PW*K;c.height=PH*K;x=c.getContext('2d');x.scale(K,K);x.fillStyle='#fff';x.fillRect(0,0,PW,PH);x.lineJoin='round';pages.push(c);y=M};
 const wrap=(t,w)=>{const out=[];for(const part of String(t).split('\n')){let l='';for(const word of part.split(' ')){const n=l?l+' '+word:word;if(l&&x.measureText(n).width>w){out.push(l);l=word}else l=n}out.push(l)}return out};
 const line=(t,X,Y,w,al,col)=>{const ar=AR.test(t);x.direction=ar&&!/^[\d(]*[a-z]/i.test(t)?'rtl':'ltr';x.textAlign=al||'left';x.fillStyle=col||'#0e2a35';x.fillText(t,al==='right'?X+w:X,Y)};
 const para=(t,X,w,z,wt,col,max=99)=>{x.font=F(wt||400,z);let l=wrap(t,w);if(l.length>max){l=l.slice(0,max);l[max-1]+=' …'}for(const s of l){y+=z*1.35;line(s,X,y,w,'left',col)}};
 const head=t=>{if(y>PH-120)page();y+=y>M?16:0;para(t,M,PW-2*M,15,700,'#103c4c');y+=6};
 const table=(cols,rows)=>{const Z=8.6,LH=11.4,P=4,tw=PW-2*M,k=tw/cols.reduce((a,q)=>a+q[1],0),W=cols.map(q=>q[1]*k),top=()=>{x.fillStyle='#103c4c';x.fillRect(M,y,tw,17);x.font=F(600,Z);let X=M;cols.forEach((q,i)=>{line(q[0],X+P,y+11.8,W[i]-2*P,q[2]==='r'?'right':'left','#fff');X+=W[i]});y+=17};if(y>PH-90)page();top();
  for(const r of rows){x.font=F(400,Z);const L=r.map((v,i)=>[].concat(v).flatMap(s=>wrap(s,W[i]-2*P)));let from=0;const n=Math.max(...L.map(l=>l.length));while(from<n){const room=Math.floor((PH-M-20-y-2*P)/LH);if(room<Math.min(n-from,4)){page();top();continue}const take=Math.min(room,n-from);let X=M;const h=take*LH+2*P-1;L.forEach((l,i)=>{l.slice(from,from+take).forEach((s,j)=>{x.font=F(cols[i][3]&&from+j===0?600:400,Z);const ar=AR.test(s)&&!/[a-z]/i.test(s);line(s,X+P,y+P+7.6+j*LH,W[i]-2*P,cols[i][2]==='r'||ar?'right':'left',cols[i][3])});X+=W[i]});y+=h;x.strokeStyle='#cfdadf';x.lineWidth=.6;x.beginPath();x.moveTo(M,y);x.lineTo(PW-M,y);x.stroke();from+=take;if(from<n){page();top()}}}};
 page();para(R.title,M,500,24,700,'#103c4c');para(R.status+'. Receiving villages: '+R.where+'.',M,PW-2*M,10.5,400,'#4d646e');y+=12;const y0=y;
 // map
 const mw=430,mh=PH-M-24-y0,mv=[...q.moves.flatMap(m=>m.go.map(g=>[m.id,g.h])),...q.stu.map(g=>[g.id,g.h]),...q.gst.map(g=>[g.s,g.h])],ids=[...new Set([...q.moves.map(m=>m.id),...q.reuse.map(e=>e.id),...mv.flat()])].map(i=>by[i]).filter(s=>s&&s.x).map(P),w=new Set(R.war),WV=V.filter(v=>w.has(v.i));
 if(V.length&&(ids.length||WV.length)){const bx=[...ids.map(p=>[p[0],p[1],p[0],p[1]]),...WV.map(v=>v.b)],a=[0,1].map(i=>Math.min(...bx.map(b=>b[i]))),b=[2,3].map(i=>Math.max(...bx.map(b2=>b2[i]))),z=Math.min((mw-50)/Math.max(b[0]-a[0],3),(mh-50)/Math.max(b[1]-a[1],3)),ox=M+mw/2-(a[0]+b[0])/2*z,oy=y0+mh/2-(a[1]+b[1])/2*z,S=s=>{const p=P(s);return[p[0]*z+ox,p[1]*z+oy]};
  x.save();x.beginPath();x.rect(M,y0,mw,mh);x.clip();x.fillStyle='#eef4f6';x.fillRect(M,y0,mw,mh);x.save();x.translate(ox,oy);x.scale(z,z);x.fillStyle='#c9e1ec';x.fill(Sea.path);x.strokeStyle='#b3bfc0';x.lineWidth=(z>9?.6:.3)/z;for(const v of V){if(v.b[2]*z+ox<M||v.b[0]*z+ox>M+mw||v.b[3]*z+oy<y0||v.b[1]*z+oy>y0+mh)continue;x.fillStyle=w.has(v.i)?'#f0c3bd':'#f8f8f5';x.fill(v.path);x.stroke(v.path)}x.restore();
  x.strokeStyle='#08773b';x.lineWidth=.8;x.globalAlpha=mv.length>60?.3:.6;for(const[i,j]of mv){if(!by[i].x||!by[j].x)continue;const p=S(by[i]),e=S(by[j]);x.beginPath();x.moveTo(...p);x.quadraticCurveTo((p[0]+e[0])/2+(e[1]-p[1])*.12,(p[1]+e[1])/2-(e[0]-p[0])*.12,...e);x.stroke()}x.globalAlpha=1;
  const G={};for(const v of V)if(v.cz){const g=G[v.cz]??=[0,0,0];g[0]+=v.c[0]*v.a;g[1]+=v.c[1]*v.a;g[2]+=v.a}x.font=F(600,8.5);x.textAlign='center';x.direction='ltr';for(const[n,g]of Object.entries(G)){const X=g[0]/g[2]*z+ox,Y=g[1]/g[2]*z+oy;x.strokeStyle='#f8f8f5';x.lineWidth=2.5;x.strokeText(n,X,Y);x.fillStyle='#4d646e';x.fillText(n,X,Y)}
  yellow(x,p=>[p[0]*z+ox,p[1]*z+oy],M+mw,y0+mh,.45,false);
  const hosts=new Set(mv.map(e=>e[1]));for(const i of hosts)if(by[i].x){const p=S(by[i]);x.fillStyle='#08773b';x.beginPath();x.arc(...p,2.4,0,7);x.fill()}
  const used=[];for(const i of[...q.moves.map(m=>m.id),...q.reuse.map(e=>e.id)])if(by[i].x){const p=S(by[i]);x.fillStyle='#c4122f';x.fillRect(p[0]-3.2,p[1]-3.2,6.4,6.4);x.font=F(700,8.5);const g=x.measureText(i).width+4;for(const[dx,dy]of[[7,3],[-g-3,3],[-g/2,-6],[-g/2,13]]){const B=[p[0]+dx,p[1]+dy-8,p[0]+dx+g,p[1]+dy+2];if(used.some(u=>B[0]<u[2]&&B[2]>u[0]&&B[1]<u[3]&&B[3]>u[1]))continue;used.push(B);x.textAlign='left';x.strokeStyle='#fff';x.lineWidth=2.5;x.strokeText(i,B[0]+2,p[1]+dy);x.fillStyle='#c4122f';x.fillText(i,B[0]+2,p[1]+dy);break}}
  x.restore();y=PH-M-20;let X=M;x.font=F(400,8.5);for(const[k,n]of[['#c4122f','Shelter'],['#08773b','School that receives students'],['#f0c3bd','War area'],['#ffd000','Yellow line, approximate']]){x.fillStyle=k;x.fillRect(X,y+3,8,8);line(n,X+12,y+10,200,'left','#4d646e');X+=x.measureText(n).width+30}}
 // facts
 y=y0-4;const fxX=M+mw+24,fw=PW-M-fxX;for(const[k,n]of R.facts){if(!n&&k!=='People housed')continue;y+=17;x.font=F(400,10);x.direction='ltr';line(k,fxX,y,fw-60,'left');x.font=F(700,k==='People housed'?16:11);line(f(n),fxX,y,fw,'right',/without/.test(k)?'#c4122f':0);x.strokeStyle='#cfdadf';x.lineWidth=.6;x.beginPath();x.moveTo(fxX,y+6);x.lineTo(PW-M,y+6);x.stroke();y+=3}
 y+=14;if(R.war.length){para('War areas',fxX,fw,11,700);para(warText(R.war)+'.',fxX,fw,9,400,'#4d646e',9);y+=8}para('Before you use this plan',fxX,fw,11,700);para('Check each building on site. Places come from May 2026 counts or 10 people per classroom, and distances are straight lines.',fxX,fw,9,400,'#4d646e');
 // sections: the first starts a new page, later ones start a new page only when the last one is near the bottom
 let first=1;const sec=t=>{if(first||y>PH-200)page();first=0;head(t)};
 if(q.arr.length){sec('Arriving groups');table([['Receiving village',120],['Caza',66],['Came from',84],['People',44,'r'],['Housed',44,'r'],['Students',50,'r'],['Seated',44,'r'],['Radius',44,'r'],['Male',44,'r'],['Female',44,'r'],['Missing',120]],q.arr.map(e=>[VN(e.v),(V.find(x=>x.i===e.v)||{}).cz||'',e.org?VN(e.org):'',f(e.n),f(e.placed||0),f(e.c?cnt(e.c):0),f(e.seats||0),e.r?e.r+' km':'',...[0,1].map(i=>f(['k','e','i','s'].reduce((a,x)=>a+exSc(e,x)[i],0))),exMiss(e)||'None']))}
 if(R.checks.length||q.reuse.length){sec('Schools that shelter people');table([['No.',30],['School',150],['Caza, cluster',74],['People',42,'r','#c4122f'],['Where they come from',118],['Its students move to',190],['Check first',200]],[...q.reuse.map(e=>{const s=by[e.id];return[String(s.id),s.n,[s.c,s.k],f(e.people),srcT(e.id,q.arr),'Already a shelter, no move','']}),...R.checks.map(([m,k])=>{const s=by[m.id];return[String(s.id),s.n,[s.c,s.k],f(m.people),srcT(m.id,q.arr),m.go.length?m.go.flatMap(g=>[`${f(g.n)} students to school ${g.h}, ${shT(g).toLowerCase()}`,by[g.h].n]):'No students in the building',k.length?k:'Nothing recorded']})])}
 if(q.disp.length){sec('Schools for the displaced students');table([['Receiving village',100],['Shelter No.',58],['Shelter',124],['School No.',58],['School that teaches them',124],['Male',40,'r'],['Female',40,'r'],['Total',36,'r','#08773b'],['Shift',70],['Distance',50,'r']],q.disp.map(g=>{const s=by[g.s],h=by[g.h];return[g.rv||'None recorded',String(s.id),s.n,String(h.id),h.n,f(g.m),f(g.f),f(g.n),shT(g),g.d==null?'Not known':g.d.toFixed(1)+' km']}))}
 if(q.loc.length){sec('Local students who move');table([['From',34],['School',150],['Caza',66],['To',34],['School that receives them',150],['Caza',66],['Students',48,'r','#08773b'],['Shift',92],['Distance',56,'r']],joined(q.loc).map(g=>[String(g.id),by[g.id].n,by[g.id].c,String(g.h),by[g.h].n,by[g.h].c,f(g.n),shT(g),g.d==null?'Not known':g.d.toFixed(1)+' km']))}
 pages.forEach((p,i)=>{const g=p.getContext('2d');x=g;x.font=F(400,8.5);line(R.title+'. '+R.status,M,PH-16,600,'left','#4d646e');line(`Page ${i+1} of ${pages.length}`,PW-M-100,PH-16,100,'right','#4d646e')});
 const E=new TextEncoder,out=[];let len=0;const off=[],put=u=>{const b=typeof u==='string'?E.encode(u):u;out.push(b);len+=b.length},obj=(n,...b)=>{off[n]=len;put(`${n} 0 obj\n`);b.forEach(put);put('\nendobj\n')};put('%PDF-1.4\n%\u00e2\u00e3\n');
 obj(1,'<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>>>');obj(2,`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,i)=>`${4+i*3} 0 R`).join(' ')}]>>`);obj(3,`<</Title(${R.title})/Producer(School shelter planner)>>`);
 pages.forEach((p,i)=>{const n=4+i*3,s=atob(p.toDataURL('image/jpeg',.9).split(',')[1]),u=new Uint8Array(s.length);for(let j=0;j<s.length;j++)u[j]=s.charCodeAt(j);const cs=`q ${PW} 0 0 ${PH} 0 0 cm /I Do Q`;obj(n,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</XObject<</I ${n+2} 0 R>>>>/Contents ${n+1} 0 R>>`);obj(n+1,`<</Length ${cs.length}>>stream\n${cs}\nendstream`);obj(n+2,`<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${u.length}>>stream\n`,u,'\nendstream');p.width=p.height=0});
 const at=len,N=off.length;put(`xref\n0 ${N}\n0000000000 65535 f \n${off.slice(1).map(o2=>String(o2).padStart(10,'0')+' 00000 n \n').join('')}trailer<</Size ${N}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${at}\n%%EOF`);return new Blob(out)}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-dl]');if(!b||!dl||b.disabled)return;const was=b.textContent,k=b.dataset.dl,i=b.dataset.p;b.disabled=true;b.textContent='Preparing…';
 try{await Promise.race([Promise.all(['400','600','700'].map(w=>document.fonts.load(`${w} 12px "IBM Plex Sans Arabic"`,'مدرسة'))),new Promise(r=>setTimeout(r,1500))]).catch(()=>{});await new Promise(r=>setTimeout(r,20));if(i==null&&!fresh())throw{code:'changed'};const R=i==null?report({...plan,war:[...o.war]},plans,0):report(plans[+i],plans.slice(0,+i),+i+1);await dl.save({filename:`${R.file}.${k}`,data:k==='pdf'?paper(R):book(R)})}
 catch(x){const m={changed:'You changed something. Press Test plan again.',declined:'',rate_limited:'A download is already waiting for your answer.',host_unavailable:'This app cannot save files. Open the planner in a browser.'}[x&&x.code];if(m!=='')toast(m||'The file could not be saved. Try again.',1);if(!x||!x.code)console.error(x)}
 b.textContent=was;b.disabled=false;if(i==null)gate()});
// ---- shared storage: everyone sees the same draft and activated plans; the server decides who may change them
let syncing=null,tk=0,saving=false;const pfull=new Map,good=p=>p&&Array.isArray(p.moves)&&p.moves.every(m=>by[m.id]&&m.go.every(g=>by[g.h]))&&(p.evac||[]).every(e=>by[e.id])&&(p.reuse||[]).every(e=>by[e.id])&&(p.stu||[]).every(g=>by[g.id]&&by[g.home]&&by[g.h])&&(p.gst||[]).every(g=>by[g.s]&&by[g.h])&&(p.gfix||[]).every(g=>by[g.id]&&by[g.s]&&by[g.h])&&(p.arr||[]).every(a=>(a.shelters||[]).every(q=>by[q.id]));
async function take(st){tk++;const L=await Promise.all(st.plans.map(async id=>{if(!pfull.has(id))pfull.set(id,await S.api('/plans/'+id));return pfull.get(id)}));
 const n=L.filter(good).sort((a,b)=>a.at-b.at),moved=n.map(p=>p.id).join()!==plans.map(p=>p.id).join(),avail=JSON.stringify(st.status)!==JSON.stringify(stat),was=JSON.stringify([draft,locked]),w=[...(st.status.war||YL)].sort(),reds=w.join()!==saved.join();draft=st.draft||null;locked=st.locked||[];const changed=was!==JSON.stringify([draft,locked]),first=!ready;ready=true;$('offline').hidden=true;
 let gone='';if(edit&&!saving&&(!draft||draft.id!==edit.id||draft.rev!==edit.rev)){gone=draft&&draft.id===edit.id?'Someone else changed the submitted plan you were changing.':'The submitted plan you were changing was approved or deleted.';edit=null}
 if(changed)$('dmsg').hidden=true;
 if(avail)stat=st.status;if(moved)plans=n;
 // groups that are now part of an activated plan leave the form, so nobody is counted twice
 if(moved){const used=new Set(plans.flatMap(p=>(p.arr||[]).map(a=>a.id)));if(o.arr.some(a=>used.has(a.id))){o.arr=o.arr.filter(a=>!used.has(a.id));save()}}
 // the war areas changed on the server: changes that are not saved yet are kept on top of them
 if(reds){if(redEdit){const a=new Set(red0),mine=new Set(redEdit),l=new Set(w);for(const x of mine)if(!a.has(x))l.add(x);for(const x of a)if(!mine.has(x))l.delete(x);redEdit=[...l].sort();if(redEdit.join()===w.join())redEdit=null}red0=saved=w;setRed();origins()}
 if(!first&&(moved||reds))close();
 if(first||moved||reds){refresh();rmap.draw()}else if(avail){if(!document.activeElement?.closest?.('#tb'))table();warList();live()}
 if(first||changed||moved||gone){log();dpage();gate();panel()}
 if(gone)toast(gone+' You are no longer changing it.'+(o.arr.length?' Your numbers are still on screen.':''),1);tell()}
const sync=()=>syncing??=(n=>S.api('/state').then(st=>n===tk?take(st):0))(tk).catch(e=>{if(e.code==='signin')return;if(!ready){ready=true;log();dpage()}$('offline').textContent='The shared plans could not be loaded. Trying again shortly.';$('offline').hidden=false}).finally(()=>{syncing=null});
// after a change that the server has accepted: show the new state; if that fails, the next sync does
const show=async st=>{try{await take(st)}catch{sync()}};
const AGAIN=['retest','stale','draft_exists','draft_changed','no_draft','not_latest','locked','recheck'];
const failed=(x,other,box,line)=>{const m=S.say(x,other);if(box&&$(box).open)$(line).textContent=m;else toast(m,1);if(AGAIN.includes(x.code))sync()};
const hold=(box,on)=>{for(const b of $(box).querySelectorAll('button'))b.disabled=on};
for(const i of['kd','cd','rd','sd'])$(i).oncancel=e=>{if([...$(i).querySelectorAll('button')].every(b=>b.disabled))e.preventDefault()};
const when=d=>new Date(d).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}),mine=()=>draft&&(ADMIN||draft.byId===S.user.id),lastId=()=>plans.at(-1)?.id||'';
// a group with no village, or a red one, would be lost: it must be fixed before testing
const unset=()=>o.arr.some(a=>(!a.g||o.arr.filter(q=>q.g===a.g).length>1)&&!a.v||a.v&&o.war.includes(a.v));
function gate(){const ok=fresh(),none=!(ok&&can),d=draft,bad=unset(),go=!bad&&(o.arr.some(a=>a.v)||waits().length>0||mustMove());$('test').disabled=!go||!V.length||!ready;$('why').hidden=go;$('why').textContent=bad?'Choose a village for every group, or remove it. Red villages cannot receive people.':$('an').value?'Press Add this group first.':'Add a group of arrivals first.';$('stale').hidden=!tested||ok;$('copy').disabled=none;for(const b of document.querySelectorAll('[data-dl]:not([data-p])'))b.disabled=!(ok&&dlok);$('act').disabled=$('keep').disabled=none||!!d;$('upd').disabled=none||saving;$('editing').hidden=!edit;$('ename').textContent=edit?edit.name:'';$('dnote').hidden=!d||!!edit;
 $('dnote').innerHTML=d?`A plan by <b>${esc(d.by)}</b> ${d.status==='returned'?'was sent back':'is waiting for approval'}. A new plan can be submitted after it is approved or deleted. <a href="#draft">See the submitted plan</a>`:''}
function dpage(){if(!MAY)return;const d=draft,b=d&&d.back;$('dcnt').textContent=d?' (1)':'';
 $('dlog').innerHTML=d?`<li><span><b>${esc(d.name)}</b><br><span class="m">Saved by ${esc(d.by)}, ${when(d.at)}${d.editedBy?`, changed by ${esc(d.editedBy)}`:''}. ${f(d.people)} people, ${pl(d.schools,'school')} to open.</span><br><b>${d.status==='returned'&&b?`Sent back by ${esc(b.by)}: ${esc(b.note)}`:'Waiting for approval'}</b></span><span class="btn">${mine()?'<button id="dopen">Open and change</button><button id="ddel">Delete</button>':''}${ADMIN?`<button id="dback">Send back</button><button class="go" id="dok"${d.status==='returned'?' disabled':''}>Approve</button>`:''}</span></li>`:`<li class="none">${ready?'<b>No plan is waiting.</b><p>Test a plan, then choose Submit for approval.</p><a class="btnl" href="#plan">Go to the plan</a>':'<b>Loading the submitted plan.</b>'}</li>`}
const setNow=()=>({...o});
// the plan record that is sent to the server, built from a calculated plan and the settings in o
const clean=t=>t.replace(/[<>"&`]/g,' ').slice(0,200);
const record=c=>{const now=Date.now();return{id:'p'+now,at:now,phase:0,seq:[],teach:o.teach,where:clean([...new Set(c.arr.map(a=>VN(a.v)))].join(', ')),people:c.people-c.short,fresh:c.fresh,out:c.out,short:c.short,lost:c.lost,wait:c.wait,set:{lv:[...o.lv],km:o.km,ppr:o.ppr,clus:o.clus,dbl:o.dbl,split:o.split,real:o.real},war:[...o.war],evac:c.evac,arr:c.arr.map(a=>({...a,shelters:a.shelters.map(q=>({id:q.id,n:q.n}))})),gst:c.gst,gfix:c.gfix,late:c.late,stu:c.stu.map(g=>({id:g.id,home:g.home,o:g.o,from:g.from,to:g.to,h:g.h,n:g.n,d:g.d})),moves:c.moves.map(m=>({id:m.id,places:m.places,people:m.people,n:m.n,go:m.go.map(g=>({h:g.h,n:g.n,from:g.from,to:g.to,d:g.d}))})),reuse:c.reuse.map(x=>({id:x.id,people:x.people}))}};
const onScreen=()=>{calc(false);return record(plan)};
// calculate with other settings without changing anything on screen
const withSet=(set,go)=>{const keep=o;o=restore(set);try{return go()}finally{o=keep}};
// what must be the same for an approval: everything in the plan except its number and time
const same=v=>Array.isArray(v)?v.map(same):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,same(v[k])])):v,gist=({id,at,...p})=>JSON.stringify(same(p));
// one box for approving a draft and for activating directly
let yes=null;const ask=(p,go)=>{const stu=p.moves.reduce((a,m)=>a+m.n,0)+sumN(p.stu),seats=sumN(p.gst)+sumN(p.gfix),k=p.moves.length;$('cs').textContent=`${f(p.people)} ${p.people===1?'person':'people'}. ${pl(k,'school')} ${k===1?'becomes a shelter':'become shelters'}. ${pl(stu,'local student')} ${stu===1?'moves':'move'}. ${pl(seats,'displaced student')} ${seats===1?'gets':'get'} a school place.`;$('cl').textContent=noPlace(p)?`Careful: ${noPlace(p)} will still have no place.`:'';$('cl').hidden=!noPlace(p);$('ce').textContent='';yes=go;hold('cd',false);$('cd').showModal();$('cx').focus()};
$('cx').onclick=()=>$('cd').close();
$('cf').onsubmit=async e=>{e.preventDefault();hold('cd',true);try{await yes();$('cd').close()}catch(x){failed(x,'The plan was not activated. Try again.','cd','ce');hold('cd',false);$('cy').disabled=AGAIN.includes(x.code)}};
// the server accepted a new plan: nobody is counted twice
const activated=async(r,say)=>{await show(r.state);o.arr=[];tried.clear();clearForm();save();close();refresh();toast(say)};
$('act').onclick=()=>{if(!fresh())return gate();const p=onScreen(),base=lastId();gate();ask(p,async()=>{await take(await S.api('/state'));if(!fresh())throw{code:'retest'};return activated(await S.api('/plans',{plan:p,base}),'Plan activated and archived. Download it any time from Activated.')})};
async function approve(b){b.disabled=true;$('dmsg').hidden=true;try{if(!V.length)throw{code:'loading'};await take(await S.api('/state'));const r=await S.api('/draft'),d=draft;if(!d||d.id!==r.id||d.rev!==r.rev)throw{code:'draft_changed'};if(d.status==='returned')throw{code:'draft_returned'};
  const p=withSet(d.set,()=>record(makePlan(D,status,plans,o)));if(d.base!==lastId()||gist(p)!==gist(r.plan)){$('dmsg').textContent=S.say({code:'recheck'});$('dmsg').hidden=false}
  else ask(p,async()=>{const a=await S.api('/draft/approve',{id:r.id,rev:r.rev});if(edit&&edit.id===r.id)edit=null;await activated(a,'Plan approved and archived. Download it any time from Activated.')})}catch(x){failed(x,'The submitted plan could not be checked. Try again.')}b.disabled=false}
let back=null;$('sx').onclick=()=>$('sd').close();
$('sf').onsubmit=async e=>{e.preventDefault();hold('sd',true);try{const r=await S.api('/draft/return',{...back,note:$('bn').value.trim()});$('sd').close();await show(r.state);toast('Plan sent back.')}catch(x){failed(x,'The plan was not sent back. Try again.','sd','se');hold('sd',false);$('sy').disabled=AGAIN.includes(x.code)}};
$('dlog').onclick=async e=>{const b=e.target.closest('button');if(!b||!draft)return;const d=draft;
 if(b.id==='dopen'){o=restore(d.set);edit={id:d.id,rev:d.rev,name:d.name};save();inputs();clearForm();live();location.hash='plan';setTimeout(test,60);return}
 if(b.id==='dok')return approve(b);
 if(b.id==='dback'){back={id:d.id,rev:d.rev};$('bn').value='';$('se').textContent='';hold('sd',false);$('sd').showModal();$('bn').focus();return}
 if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Delete? Tap again';setTimeout(()=>{b.dataset.sure='';b.textContent='Delete'},4000);return}
 b.disabled=true;const was=edit;edit=null;try{await show((await S.api('/draft/delete',{id:d.id})).state);gate();toast('Submitted plan deleted.')}catch(x){edit=was;b.disabled=false;failed(x,'The submitted plan was not deleted. Try again.')}};
$('stop').onclick=()=>{edit=null;gate();toast('You stopped changing it. The submitted plan is the same as before.')};
$('upd').onclick=async()=>{const w=edit;if(!w||!fresh())return gate();const p=onScreen();saving=true;gate();try{const r=await S.api('/draft/update',{id:w.id,rev:w.rev,name:w.name,set:setNow(),plan:p,base:lastId()});edit=null;saving=false;await show(r.state);gate();toast('Changes submitted. An administrator has to approve them.')}catch(x){saving=false;gate();failed(x,'The changes were not submitted. Try again.')}};
const newId=()=>'s'+[...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(16).padStart(2,'0')).join('');
// who would still have no place, in words; empty when everybody has one
const noPlace=p=>[p.short?`${f(p.short)} ${p.short===1?'person':'people'}`:'',p.lost?pl(p.lost,'student'):''].filter(Boolean).join(' and ');
// the name offered for a plan
const evName=()=>{const n=[...new Set(o.arr.map(a=>VN(a.v)))];return(!n.length?'':n.length>3?`Arrivals in ${pl(n.length,'village')}`:`Arrivals in ${n.join(', ')}`).slice(0,80)};
let keepId='';$('keep').onclick=()=>{keepId=newId();$('ke').textContent='';$('kn').value=evName();$('ks').textContent=$('head').textContent+'.';hold('kd',false);$('kd').showModal();$('kn').focus()};$('kx').onclick=()=>$('kd').close();
$('kf').onsubmit=async e=>{e.preventDefault();if(!fresh()){$('kd').close();gate();return toast('Something changed. Press Test plan again.',1)}hold('kd',true);try{const p=onScreen();gate();const r=await S.api('/draft',{id:keepId,name:$('kn').value,set:setNow(),plan:p,base:lastId()});$('kd').close();await show(r.state);toast('Plan submitted. An administrator has to approve it.')}catch(x){failed(x,'The plan was not submitted. Try again.','kd','ke')}hold('kd',false)};
// removing the latest plan, or keeping it for good
let gonep=null;$('log').onclick=e=>{if(!e.target.closest('[data-u]'))return;gonep=plans.at(-1);$('rt').textContent=`Remove Plan ${plans.length}?`;$('rn').value='';$('re').textContent='';hold('rd',false);$('rd').showModal();$('rx').focus()};
$('rx').onclick=()=>$('rd').close();
$('rf').onsubmit=async e=>{e.preventDefault();const p=gonep;hold('rd',true);try{const r=await S.api('/plans/undo',{id:p.id,reason:$('rn').value.trim()});$('rd').close();await show(r.state);{const back=restore({arr:p.arr}).arr;o.arr=[...back,...o.arr.filter(a=>!a.g&&!back.some(b=>b.id===a.id))]}clearForm();save();close();refresh();toast('Plan removed.')}catch(x){failed(x,'The plan was not removed. Try again.','rd','re');hold('rd',false);if(AGAIN.includes(x.code))$('ry').disabled=true}};
$('rk').onclick=async()=>{hold('rd',true);try{const r=await S.api('/plans/lock',{id:gonep.id});$('rd').close();await show(r.state);toast('Plan marked as carried out. It cannot be removed.')}catch(x){failed(x,'That was not saved. Try again.','rd','re');hold('rd',false)}};
// saving the war areas, for everyone at once
$('wsave').onclick=async()=>{if(!redEdit)return;const war=[...redEdit];hold('wbar',true);try{const r=await S.api('/war',{war});redEdit=null;setRed();await show(r.state);warList();warInfo();rmap.draw();$('pmsg').textContent='Saved. Everyone now sees these war areas.';toast('War areas saved.')}catch(x){failed(x,'The war areas were not saved. Try again.')}hold('wbar',false);warList()};
const connect=()=>{if(MAY){dl={save:({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}};for(const b of document.querySelectorAll('[data-dl]'))b.hidden=false;$('dln').hidden=false}
 log();dpage();sync();setInterval(()=>{if(!document.hidden)sync()},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})};
$('limits').innerHTML=S.guide.limits;$('wnote').innerHTML=S.guide.warNote;
S.api('/schools').then(j=>{D=j;D.forEach(s=>by[s.id]=s);$('wait').remove();boot();fitMap();villages()}).catch(e=>{console.error(e);$('wait').hidden=false;$('wait').innerHTML='<b>The school list did not load.</b> Check your connection and reload the page.'});
}
