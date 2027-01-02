"use strict";
// Core: small helpers, app state, the save pipeline, the offline copy, and reading the day/workout/settings docs.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- helpers ----------
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const keyOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseKey=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(k,n)=>{const d=parseKey(k);d.setDate(d.getDate()+n);return keyOf(d)};
const today=()=>keyOf(new Date());
// One formatter each, made once: toLocaleDateString() sets a new one up every time, which adds up over a long chart.
const NICE=new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}),SHORT=new Intl.DateTimeFormat(undefined,{month:'numeric',day:'numeric'});
const nice=k=>NICE.format(parseKey(k)),short=k=>SHORT.format(parseKey(k));
const clone=x=>JSON.parse(JSON.stringify(x));
// Same data, whatever order the keys are in (the database sorts them) and with a missing key equal to null.
function same(a,b){
  if(a===b||(a==null&&b==null))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a))return a.length===b.length&&a.every((x,i)=>same(x,b[i]));
  for(const k in a)if(!same(a[k],b[k]))return false;
  for(const k in b)if(!(k in a)&&b[k]!=null)return false;
  return true;
}
// The top-level fields that changed, for a merge. A field that's gone is sent as null.
function patchOf(next,prev){const out={};for(const k of new Set([...Object.keys(next),...Object.keys(prev)]))if(!same(next[k],prev[k]))out[k]=next[k]===undefined?null:next[k];return out}
const num=v=>(v===''||v==null||isNaN(+v))?null:+v;
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const r1=v=>Math.round(v*10)/10;
const fmt=v=>Math.round(v).toLocaleString();
const quarters=v=>Math.round((+v||0)*4)/4;   // food amounts: whole, half or quarter portions
const andList=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
const e1rm=(w,r)=>w*(1+r/30);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- shared card pieces ----------
// Advice always looks the same wherever it shows up: a "Coach" label, a title, then the advice and its buttons.
// Thin-line icons, all on a 24 grid. A button that only shows one needs an aria-label.
const ICON={prev:'M14.5 5 7.5 12l7 7',next:'M9.5 5l7 7-7 7',up:'M12 19V5M6 11l6-6 6 6',down:'M12 5v14M6 13l6 6 6-6',x:'M6 6l12 12M18 6 6 18',check:'M5 12.5l4.5 4.5L19 7.5',minus:'M5 12h14',plus:'M12 5v14M5 12h14',
  cam:'M4 8h3l2-2.5h6L17 8h3v11H4zM12 10a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 0 0 0-6.8z',order:'M8 4v16M8 4 4.5 7.5M8 4l3.5 3.5M16 20V4M16 20l-3.5-3.5M16 20l3.5-3.5',grip:'M4 9h16M4 15h16',star:'M12 3.8l2.5 5.3 5.7.8-4.1 4 1 5.8-5.1-2.8-5.1 2.8 1-5.8-4.1-4 5.7-.8z'};
// "Push (chest priority)" on a stage: the name large, the part in brackets with the details under it.
const stageName=t=>{const m=/^(.+?)\s*\((.+)\)\s*$/.exec(String(t));return m?[m[1],m[2].charAt(0).toUpperCase()+m[2].slice(1)]:[String(t),'']};
const ico=k=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
const coachOpen=(title,attrs='')=>`<div class="card coach" ${attrs}><div class="eyebrow">Coach</div><h2>${title}</h2>`;
// A card title with an (i) button. The explanation stays out of the way until it's tapped.
function titled(id,title,text){const on=!!(S.info&&S.info[id]);return `<div class="row between"><h2 style="margin:0">${title}</h2><button class="ibtn ${on?'on':''}" data-act="info" data-id="${id}" aria-expanded="${on}" aria-label="About ${title}">i</button></div>${on?`<div class="muted infotext">${text}</div>`:''}`}

// ---------- state ----------
const S={db:null,days:{},workouts:{},settings:{},tab:'today',dk:today(),wd:today(),wp:null,note:null,lift:null,swap:null,addEx:false,copied:false,needRender:false,ready:{},boot:true,loaded:false};
const cfg=()=>S.settings||{};
const T=()=>({cal:num(cfg().cal)||2600,pro:num(cfg().pro)||160,goal:num(cfg().goal)||173});
const presets=()=>Array.isArray(cfg().presets)?cfg().presets:(isLegacy()?DEFAULT_PRESETS:STARTER_PRESETS);

// ---------- saving ----------
const pending={};
function setStatus(t){const el=$('#status');el.textContent=t;el.classList.toggle('off',/^(Not|Offline)/.test(t));el.classList.toggle('busy',/…$/.test(t));el.classList.toggle('ok',/^Saved/.test(t))}
function save(path,data,delay=0,patch=null){
  if(!S.db){setStatus('Not saving');return}
  const p=pending[path]||(pending[path]={});
  p.data=clone(data);p.dirty=true;p.since=p.since||Date.now();
  if(patch&&!p.full)p.patch=Object.assign(p.patch||{},clone(patch));else{p.full=true;p.patch=null}
  clearTimeout(p.timer);p.timer=setTimeout(()=>flush(path),delay);
  setStatus('Saving…');keepOutbox();keepCopy();
}
function mapFor(path){const c=path.split('/')[0];return c==='days'?S.days:c==='workouts'?S.workouts:null}
// A patch merges into what the server has (patch_doc creates the doc if it's missing), so it's always safe to send,
// even for a day this phone hasn't synced yet. Only a full write replaces the doc.
async function writeDoc(path,data,patch){const ref=S.db.doc(path);if(patch)await ref.update(patch);else await ref.set(data)}
async function refresh(path){try{const snap=await S.db.doc(path).get();if(pending[path]||!snap.exists||snap.stale)return;const v=snap.data();
  if(path==='settings/main'){if(!same(v,S.settings)){S.settings=clone(v);softRender()}return}
  const m=mapFor(path),id=path.split('/')[1];if(m&&!same(m[id],v)){m[id]=clone(v);softRender()}}catch(e){}}
async function flush(path){
  const p=pending[path];if(!p||!p.dirty)return;
  if(p.inflight){p.again=true;return}
  clearTimeout(p.timer);
  const data=p.data,patch=p.full?null:p.patch;let err=null;
  // `sending` stays in the outbox until the server says yes, so closing the app mid-request loses nothing.
  p.inflight=true;p.dirty=false;p.held=false;p.sending={patch,full:!patch};p.patch=null;p.full=false;
  try{await writeDoc(path,data,patch)}
  catch(e){err=e;
    if(e&&e.code==='unavailable'){await sleep(700+Math.random()*900);try{await writeDoc(path,data,patch);err=null}catch(e2){err=e2}}}
  p.inflight=false;p.sending=null;
  if(err)return hold(path,p,patch,err);
  p.tries=0;if(S.saveNote){S.saveNote=false;S.note=null;softRender()}
  if(p.dirty||p.again){p.again=false;p.since=Date.now();flush(path)}
  else{delete pending[path];keepOutbox();refresh(path);if(!Object.keys(pending).length){setStatus('Saved ✓');queueBoard()}}
}
// The write didn't get through (no signal, a server error, or an expired sign-in). It is never dropped: it stays on the
// phone and is tried again on a timer, when the phone is back online, and the next time the app opens.
const RETRY_SEC=[5,15,30,60,120,300];
function hold(path,p,patch,err){
  if(patch&&!p.full)p.patch=Object.assign({},patch,p.patch||{});else{p.full=true;p.patch=null}
  p.dirty=true;p.again=false;p.held=true;p.tries=(p.tries||0)+1;keepOutbox();
  const off=err&&err.code==='offline';
  clearTimeout(p.timer);p.timer=setTimeout(()=>flush(path),off?20000:RETRY_SEC[Math.min(p.tries,RETRY_SEC.length)-1]*1000);
  if(off){setStatus(OFFLINE_SAVED);return}
  setStatus('Not saved yet…');
  // One failure is usually a blip. From the second one on, say what's going on.
  if(p.tries>1||err.code==='invalid_argument'){S.saveNote=true;S.note=err.code==='invalid_argument'
    ?'Your changes aren’t reaching the server. They’re kept on this phone. If this doesn’t clear up, close the app and sign in again.'
    :'The server isn’t answering right now. Your changes are kept on this phone and will send on their own.';softRender()}
}
const unsent=()=>Object.keys(pending).length;

// ---------- offline copy ----------
// The last synced data and any writes still waiting are kept in localStorage, per person,
// so the app opens and logs with no signal. Supabase stays the source of truth: whatever it sends replaces the copy.
const OFFLINE_SAVED='Offline · saved on this phone';
// Glide back to the top. Used everywhere except the footer tabs and the account button, which jump.
const glideTop=()=>window.scrollTo({top:0,behavior:'smooth'});
const LS={get(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
const lsKey=n=>'gj_'+n+'_'+(ME.user?ME.user.id:'');
// Phones allow about 5 MB here. When the copy no longer fits, it keeps the last COPY_DAYS days (the server has the rest).
const COPY_DAYS=400;
const recentOnly=m=>{const from=addDays(today(),-COPY_DAYS),out={};for(const k in m)if(k.slice(0,10)>=from)out[k]=m[k];return out};
function writeCopy(){const c={days:S.days,workouts:S.workouts,settings:S.settings,profile:ME.profile},k=lsKey('copy');
  if(!LS.set(k,c)&&!LS.set(k,Object.assign(c,{days:recentOnly(S.days),workouts:recentOnly(S.workouts)})))LS.del(k)}
function keepCopy(){if(!ME.user||!S.loaded)return;clearTimeout(keepCopy.t);keepCopy.t=setTimeout(writeCopy,800)}
// Unsent writes matter more than the copy, which can be fetched again: if they don't fit, the copy makes room.
function keepOutbox(){
  if(!ME.user)return;const out={},k=lsKey('out');
  for(const [path,p] of Object.entries(pending)){const s=p.sending,full=!!p.full||!!(s&&s.full);out[path]={data:p.data,patch:full?null:Object.assign({},s&&s.patch,p.patch),full}}
  if(!Object.keys(out).length)LS.del(k);else if(!LS.set(k,out)){LS.del(lsKey('copy'));LS.set(k,out)}
}
// Opens from the copy on the phone, if there is one, and lines up any writes that never got sent.
function openCopy(){
  const c=LS.get(lsKey('copy'));if(!c||!c.settings)return false;
  S.days=c.days||{};S.workouts=c.workouts||{};S.settings=c.settings;if(!ME.profile)ME.profile=c.profile||null;S.loaded=true;
  const out=LS.get(lsKey('out'))||{};
  for(const [path,o] of Object.entries(out)){const m=mapFor(path),id=path.split('/')[1];if(m)m[id]=clone(o.data);else if(path==='settings/main')S.settings=clone(o.data);
    save(path,o.data,2500,o.full?null:o.patch)}
  return true;
}
function forgetCopy(){LS.del(lsKey('copy'));LS.del(lsKey('out'));LS.del('gj_last')}
function flushAll(){for(const k of Object.keys(pending))flush(k)}
document.addEventListener('visibilitychange',()=>flushAll());
// Say so when the phone is offline, and send anything waiting as soon as it's back.
window.addEventListener('offline',()=>setStatus('Offline'));
// Coming back online: the data layer refetches first (so edits merge instead of overwriting), then waiting writes go out.
window.addEventListener('online',()=>{if(Object.keys(pending).length){setStatus('Saving…');setTimeout(flushAll,1500)}else setStatus('Saved ✓')});
window.addEventListener('pagehide',()=>flushAll());
setInterval(()=>{const ps=Object.values(pending);if(ps.some(p=>p.held))return;if(ps.some(p=>p.since&&Date.now()-p.since>5000))setStatus('Not saved yet…')},2000);

// ---------- data access ----------
function dayDoc(k){const d=S.days[k]?clone(S.days[k]):{date:k};if(!Array.isArray(d.food))d.food=[];return d}
// Days and settings send only the fields that changed, so two devices don't overwrite each other's.
function putDay(k,d,delay=0){d.date=k;if(!Array.isArray(d.food))d.food=[];const prev=S.days[k]||{},patch=patchOf(d,prev);
  // An empty food list isn't sent for a day that's new to this phone: another device may have logged food there already.
  if(!prev.food&&!d.food.length)delete patch.food;
  S.days[k]=d;if(Object.keys(patch).length)save('days/'+k,d,delay,patch)}
function putSettings(s,delay=0){const patch=patchOf(s,S.settings||{});S.settings=s;if(Object.keys(patch).length)save('settings/main',s,delay,patch)}
const wid=(date,prog)=>date+'_'+prog;
// A logged exercise plus the "jump" set for it in the program (if it's still the same exercise there).
function withJump(e,prog){const d=dayOf(prog),te=e.ti!=null&&d&&d.ex[e.ti];return te&&te.n===e.n&&num(te.inc)>0?Object.assign({},e,{inc:num(te.inc)}):e}
function template(prog){const d=dayOf(prog);return d?d.ex.map((e,i)=>({n:e.n||'Exercise',s:Math.max(1,num(e.s)||3),r:e.r||'8-12',rest:num(e.rest)||90,ss:e.ss||'',note:e.note||'',i})):[]}
// With carry-over on, a session can land later than the day a trade was made for. The trade follows it for up to a week.
function lateTrade(date,prog){
  const all=cfg().trades;if(!all||!flowOn())return [];
  const k=Object.keys(all).filter(k=>k.slice(11)===prog&&k.slice(0,10)<date&&k.slice(0,10)>=addDays(date,-7)&&!trained(S.workouts[k])).sort().pop();
  return k?all[k]:[];
}
// A new workout is built from the program, with any trade from an earlier swap this week (settings.trades) put in.
function getWorkout(date,prog){
  const id=wid(date,prog);if(S.workouts[id])return clone(S.workouts[id]);
  const tr=(cfg().trades||{})[id]||lateTrade(date,prog);
  const off=[];
  const w={date,prog,title:titleOf(prog),note:'',done:false,ex:template(prog).map(e=>{const t=tr.find(x=>sameLift(x.from,e.n)),o=t?t.to:e,sets=Math.max(1,num(o.s)||e.s);
    const x={n:o.n,s:sets,r:o.r||e.r,rest:num(o.rest)||e.rest,ss:e.ss||'',note:o.note||'',ti:e.i,sets:Array.from({length:sets},()=>({w:'',r:'',d:false}))};if(t&&num(o.inc)>0)x.inc=num(o.inc);if(t&&e.ss)off.push(e.ss);return x})};
  // A traded-in lift wasn't paired for that slot's superset, so the group starts off for the day.
  if(off.length)w.ssOff=[...new Set(off)];
  return w;
}
function putWorkout(w,delay=0){w.updated=Date.now();if(typeof markTired==='function')markTired(w);const id=wid(w.date,w.prog);S.workouts[id]=w;WX={vals:[]};save('workouts/'+id,w,delay)}
function curWorkout(){return getWorkout(S.wd,S.wp)}
// Exercise names match ignoring capitals, spaces, hyphens and other punctuation, plurals, "machine" and "DB" vs "dumbbell",
// so "smith bent over row" shares history with "Smith bent-over row" and "pullups" with "Pull-up".
const LIFT_WORD={db:'dumbbell',dbs:'dumbbell',machine:'',the:''};
const LIFT_KEYS=new Map();
const liftKey=n=>{let k=LIFT_KEYS.get(n);if(k===undefined)LIFT_KEYS.set(n,k=makeLiftKey(n));return k};
const makeLiftKey=n=>String(n||'').toLowerCase().replace(/&/g,' and ').split(/[^a-z0-9]+/).filter(Boolean)
  .map(w=>w in LIFT_WORD?LIFT_WORD[w]:w.length>2&&/[^s]s$/.test(w)?w.slice(0,-1):w).join('');
const sameLift=(a,b)=>liftKey(a)===liftKey(b);
// A typed name snaps to the spelling already in use (the program first, then the most recent logged workout).
function canonLift(n){
  const k=liftKey(n);if(!k)return '';
  for(const d of Object.values(PROG().days||{}))for(const e of d.ex||[])if(liftKey(e.n)===k)return e.n;
  const ws=Object.values(S.workouts).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date));
  for(const w of ws)for(const e of w.ex||[])if(liftKey(e.n)===k)return e.n;
  return String(n).trim().replace(/\s+/g,' ');
}
// The program's own entry for a lift, so a swap can bring its sets, reps and rest. When a lift is in the program more
// than once (a main slot on one day, an optional extra on another), the one with the most sets wins; ties go to today's day.
function progEx(n,dayKey){
  const P=PROG(),keys=[dayKey,...(P.order||[]),...Object.keys(P.days||{})].filter((k,i,a)=>k&&a.indexOf(k)===i);
  let best=null;
  for(const k of keys){const d=P.days&&P.days[k];if(!d)continue;for(const e of d.ex||[])if(sameLift(e.n,n)&&(!best||(+e.s||0)>(+best.s||0)))best=e}
  return best;
}
// Where a swapped-in lift normally lives, so the lift it replaced can go there instead and both still get done.
// Today only: the next day later this week (through Saturday) whose plan has lift n but not `out`, and that isn't started.
// Always: the first other program day that has n but not `out`. Returns {prog, i, e} (and date for a week trade), or null.
function tradeDay(n,out,w,always){
  const ok=k=>{const d=k!==w.prog&&k!=='rest'&&dayOf(k);if(!d)return -1;const i=d.ex.findIndex(x=>sameLift(x.n,n));return i>=0&&!d.ex.some(x=>sameLift(x.n,out))?i:-1};
  if(always){const P=PROG();for(const k of [...(P.order||[]),...Object.keys(P.days||{})]){const i=ok(k);if(i>=0)return {prog:k,i,e:dayOf(k).ex[i]}}return null}
  const end=addDays(weekStart(w.date),6);
  for(let d=addDays(w.date,1);d<=end;d=addDays(d,1)){const k=wpFor(d),i=ok(k);if(i>=0&&!S.workouts[wid(d,k)])return {date:d,prog:k,i,e:dayOf(k).ex[i]}}
  return null;
}
// ---------- workout index ----------
// Every question about a lift (last time, bests, stalls, records) looks through all the workouts. The index does that walk
// once: the sessions of each lift, oldest first, the days trained, and the lift names. It's rebuilt when any workout
// changes (putWorkout() clears it, and a synced change puts a new object in S.workouts), so a year of history stays quick.
let WX={vals:[]},WXheld=false;
function workoutIndex(){
  if(WXheld&&WX.src===S.workouts)return WX;
  const vals=Object.values(S.workouts);
  if(vals.length===WX.vals.length&&WX.src===S.workouts&&vals.every((w,i)=>w===WX.vals[i]))return WX;
  const lifts=new Map(),names=new Map(),days=new Set();
  const list=Object.entries(S.workouts).filter(([,w])=>w&&w.date).sort((a,b)=>a[1].date.localeCompare(b[1].date)||(a[1].updated||0)-(b[1].updated||0));
  for(const [id,w] of list){
    if(trained(w))days.add(w.date);
    for(const e of w.ex||[]){const k=liftKey(e.n);let l=lifts.get(k);if(!l)lifts.set(k,l=[]);
      const last=l[l.length-1];if(last&&last.w===w)last.ex.push(e);else l.push({id,w,ex:[e]});
      if(setsDone(e).length)names.set(k,e.n)}   // the most recent spelling wins
  }
  return WX={vals,src:S.workouts,list,lifts,days,names:[...names.values()].sort()};
}
// Drawing a screen asks hundreds of questions and changes no workout, so render() has the index checked once, not each time.
// putWorkout() still clears it.
function holdIndex(draw){workoutIndex();WXheld=true;try{return draw()}finally{WXheld=false}}
// The sessions that have this lift, oldest first: [{id, w, ex: [the entries for it]}].
const sessionsOf=name=>workoutIndex().lifts.get(liftKey(name))||[];
// The program days a lift is on. A lift on more than one day is usually done in a different place on each (first on Push,
// after flat bench on Chest + back), and a lift done later in a session does fewer reps. So its targets and stalls are
// worked out from that day's sessions only: sessionsFor(name, prog). Until the lift has been done on that day, all of its
// sessions count.
const liftDays=name=>{const P=PROG();return Object.keys(P.days||{}).filter(k=>(P.days[k].ex||[]).some(e=>sameLift(e.n,name)))};
function sessionsFor(name,prog){
  const all=sessionsOf(name);if(!prog||liftDays(name).length<2)return all;
  const mine=all.filter(s=>s.w.prog===prog);return mine.length?mine:all;
}
// The program entry for a lift on one day, else the entry with the most sets anywhere.
const dayEx=(n,prog)=>{const d=prog&&PROG().days&&PROG().days[prog];return (d&&(d.ex||[]).find(e=>sameLift(e.n,n)))||progEx(n)};

// A session marked as an off day (lighter weights or fewer sets) on purpose. It is skipped when picking "last time"
// and when looking for a stall, so a bad day doesn't pull the next targets down.
const isOff=w=>!!w&&(w.off==='light'||w.off==='sets');
// A lift that came in under target because an earlier lift today for the same muscle went well over its target
// (w.tired, set by markTired in workout.js). Skipped the same way as off days, for that lift only.
const tiredIn=(w,name)=>!!(w&&w.tired&&w.tired[liftKey(name)]);
// The last session of a lift: {date, sets, prev}. prev is the sets of the normal session before it, if there is one.
// With prog, a lift that's on more than one day looks only at that day's sessions (sessionsFor).
function lastFor(name,date,excludeId,prog){
  const list=sessionsFor(name,prog).filter(s=>s.id!==excludeId&&s.w.date<=date).reverse();
  // Normal sessions first; off days (and sessions where this lift was tired from earlier work) only when there's nothing else.
  const pick=ok=>{const out=[];for(const {w,ex} of list){if(!ok(w))continue;const sets=setsDone(ex[0]);if(sets.length&&out.push({date:w.date,sets})===2)break}return out};
  const normal=pick(w=>!isOff(w)&&!tiredIn(w,name)),[last,before]=normal.length?normal:pick(()=>true).slice(0,1);
  return last?Object.assign(last,before?{prev:before.sets}:{}):null;
}
