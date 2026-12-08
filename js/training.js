"use strict";
// Training logic: today's targets, lift history and bests, stalls, and the rest timer.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- today's targets (double progression) ----------
// How much to add when it's time to go up: the exercise's own "jump" if set in the program,
// otherwise 10 lbs on the Smith (a 5 on each side) and 5 lbs on everything else.
const jumpFor=ex=>num(ex.inc)>0?num(ex.inc):(/smith/i.test(ex.n)?10:5);
const repRange=ex=>{const m=String(ex.r||'').match(/(\d+)\D+(\d+)/);return m?[+m[1],+m[2]]:[8,12]};
// What to aim for today, one {w,r} per set, or null with no history.
//  - hit the top of the range on every set last time: add the jump and start again at the bottom of the range
//  - stalled: about 10% off, top of the range
//  - otherwise: same weight, one more rep on the first set that isn't at the top yet
function targetFor(last,ex,stall){
  if(!last)return null;
  const [lo,hi]=repRange(ex),n=ex.sets?ex.sets.length:ex.s;
  const base=Array.from({length:n},(_,j)=>last.sets[Math.min(j,last.sets.length-1)]);
  const top=Math.max(...last.sets.map(s=>num(s.w)||0));
  const all=last.sets.length>=ex.s&&last.sets.every(s=>num(s.r)>=hi);
  if(all)return base.map(()=>({w:top+jumpFor(ex),r:lo}));
  if(stall&&top>0)return base.map(()=>({w:Math.round(top*0.9/5)*5,r:hi}));
  let bumped=false;
  return base.map(s=>{let r=num(s.r);if(!bumped&&r<hi){r++;bumped=true}return {w:num(s.w)||0,r}});
}
// ---------- plates ----------
// Smith lifts are logged as the total: plates on both sides + the 25 lb bar. Hack squat is logged as plates only.
// The set you're on shows what goes on each side, so nobody has to do the math at the machine.
const SMITH_BAR=25,PLATES=[45,25,10,5,2.5];
const plateBar=ex=>/hack squat/i.test(ex.n)?0:(/smith/i.test(ex.n)||/^smith\b/i.test(ex.note||''))?SMITH_BAR:null;
function platesFor(total,bar){let side=(num(total)-bar)/2;if(!(side>0))return null;const out=[];for(const p of PLATES)while(side>=p-1e-9){out.push(p);side-=p}return side>1e-9?null:out}
// "45 + two 10s": repeated plates are counted in words, so "10 + 10" can't be read as one 10 on each side.
const COUNT=['','','two','three','four','five','six'];
function plateList(p){const g=[];for(const v of p){const last=g[g.length-1];if(last&&last[0]===v)last[1]++;else g.push([v,1])}
  return g.map(([v,c])=>c>1?`${COUNT[c]||c} ${v}s`:`${v}`).join(' + ')}
function platesText(ex,w){
  const bar=plateBar(ex),t=num(w);if(bar==null||!t)return '';
  if(bar&&t===bar)return `Just the ${bar} lb bar`;
  const p=platesFor(t,bar);return p?(bar?`${bar} lb bar + `:'')+plateList(p)+' each side':'';
}
const targetText=t=>{const same=t.every(x=>x.w===t[0].w);return same?`${t[0].w||'BW'} × ${t.map(x=>x.r).join(', ')}`:t.map(x=>`${x.w||'BW'}×${x.r}`).join(' · ')};
// The short reason next to today's target: "+1 rep", "+10 lbs", or a back-off after a stall. First time: what to pick.
// The target line already shows the numbers, so this stays a few words.
function hint(last,ex,stall){
  if(!last)return `First time: a weight you can do for ${ex.r.split('-')[0]} reps with 1–2 left.`;
  const hi=+ex.r.split('-')[1],top=Math.max(...last.sets.map(s=>num(s.w)||0));
  const all=last.sets.length>=ex.s&&last.sets.every(s=>num(s.r)>=hi);
  if(stall&&!all&&top>0)return `<span class="warn">No new best since ${short(stall.since)}: 10% lighter, then build back up.</span>`;
  if(all)return top>0?`<span class="good">+${jumpFor(ex)} lbs</span>`:`<span class="good">Top of the range: add weight</span>`;
  return '+1 rep';
}
// ---------- lift stats (shared by the workout hints, finish summary, Progress and records) ----------
const setsDone=e=>(e.sets||[]).filter(s=>s.d&&num(s.r));
// Best finished set of one exercise. Weighted sets rank by estimated 1-rep max; bodyweight-only sets rank by reps.
function bestSet(e){
  const sets=setsDone(e),wt=sets.filter(s=>num(s.w)>0);let b=null;
  for(const s of (wt.length?wt:sets)){const W=num(s.w)||0,R=num(s.r),v=W?e1rm(W,R):R;if(!b||v>b.v)b={v,bw:!W,top:`${W||'BW'}×${R}`}}
  return b;
}
// One entry per session the lift was done in, oldest first: {id,date,v,bw,top,skip}. skip: an off day, or tired from earlier work.
// Once a lift has weighted sessions, bodyweight-only ones are left out so the numbers stay comparable.
function liftHistory(name,upTo,excludeId){
  const out=[];
  for(const [id,w] of Object.entries(S.workouts)){
    if(!w||id===excludeId||(upTo&&w.date>upTo))continue;
    let b=null;for(const e of w.ex||[])if(sameLift(e.n,name)){const x=bestSet(e);if(x&&(!b||x.v>b.v))b=x}
    if(b)out.push(Object.assign({id,date:w.date,skip:isOff(w)||tiredIn(w,name)},b));
  }
  out.sort((a,b)=>a.date.localeCompare(b.date));
  return out.some(x=>!x.bw)?out.filter(x=>!x.bw):out;
}
const bestOf=hist=>hist.reduce((m,x)=>!m||x.v>m.v?x:m,null);
const daysBetween=(a,b)=>Math.round((parseKey(b)-parseKey(a))/864e5);
// A stall is 3+ sessions and 2+ weeks without beating the best. Returns {n,since} or null.
// Off days and sessions tired from earlier work don't count toward a stall.
function stallOf(hist){
  hist=hist.filter(x=>!x.skip);
  const top=bestOf(hist);if(!top)return null;
  const after=hist.filter(x=>x.date>top.date);
  return after.length>=3&&daysBetween(top.date,after[after.length-1].date)>=14?{n:after.length,since:top.date}:null;
}
// One entry per lift (names that differ only in capitals or spaces count once), spelled as most recently logged.
const liftNames=()=>{const m=new Map();for(const w of Object.values(S.workouts).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)))
  for(const e of w.ex||[])if(setsDone(e).length&&!m.has(liftKey(e.n)))m.set(liftKey(e.n),e.n);return [...m.values()].sort()};
const volumeOf=w=>(w.ex||[]).reduce((a,e)=>a+setsDone(e).reduce((x,s)=>x+(num(s.w)||0)*num(s.r),0),0);
const trained=w=>!!w&&(w.ex||[]).some(e=>setsDone(e).length);

// ---------- timer ----------
const TM={end:0,iv:null};
function startTimer(sec){pushEndpoint();TM.end=Date.now()+sec*1000;TM.buzzed=false;$('#timer').classList.add('show');$('#timer').classList.remove('over');clearInterval(TM.iv);TM.iv=setInterval(tick,250);tick()}
function tick(){const left=Math.round((TM.end-Date.now())/1000);const el=$('#tleft');
  if(left<=0){el.textContent='Rest done. Go!';$('#timer').classList.add('over');if(!TM.buzzed){TM.buzzed=true;try{navigator.vibrate&&navigator.vibrate([200,100,200])}catch(e){}}if(left<-90)stopTimer();return}
  el.textContent=Math.floor(left/60)+':'+pad(left%60)}
function stopTimer(){clearInterval(TM.iv);TM.iv=null;$('#timer').classList.remove('show','over');disarmRest()}
// Rest alert: the page can't run while the phone is locked, so when you leave the app mid-rest the rest-alert function pushes "Rest done" at the end time.
// Needs reminders turned on (the same push subscription). Coming back to the app cancels it, since the timer is on screen again.
async function armRest(){
  if(!TM.iv||TM.end-Date.now()<3000||!SB||!SB.functions)return;
  try{const ep=await pushEndpoint();if(ep)await SB.functions.invoke('rest-alert',{body:{endpoint:ep,at:TM.end}})}catch(e){}
}
async function disarmRest(){
  try{const ep=await pushEndpoint();if(ep&&TM.armed){TM.armed=false;await SB.from('push_subs').update({rest_until:null}).eq('endpoint',ep)}}catch(e){}
}
async function pushEndpoint(){
  if(TM.ep!==undefined)return TM.ep;
  try{if(!(typeof pushReady==='function'&&pushReady())||Notification.permission!=='granted'){TM.ep=null;return null}
    const sub=await (await navigator.serviceWorker.ready).pushManager.getSubscription();TM.ep=sub?sub.endpoint:null}catch(e){TM.ep=null}
  return TM.ep;
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(TM.iv&&TM.end-Date.now()>=3000){TM.armed=true;armRest()}}
  else if(TM.armed)disarmRest();
});
$('#timer').addEventListener('click',e=>{const t=e.target.dataset.t;if(!t)return;if(t==='stop')return stopTimer();TM.end+= +t*1000;if(TM.end-Date.now()>0)$('#timer').classList.remove('over');tick()});
