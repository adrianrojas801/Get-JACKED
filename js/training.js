"use strict";
// Training logic: today's targets, lift history and bests, stalls, and the rest timer.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- today's targets (double progression) ----------
// How much to add when it's time to go up: the exercise's own "jump" if set in the program, otherwise 10 lbs on the Smith
// (a 5 on each side) and 5 lbs on everything else. Pass the weight you're at (`at`): when that jump is over 10% of it and
// you've logged this lift in smaller steps before (a cable with add-on weights), the smaller step is used instead.
const JUMP_BIG=0.1;
function jumpFor(ex,at){
  if(num(ex.inc)>0)return num(ex.inc);
  const usual=/smith/i.test(ex.n)?10:5;
  return at>0&&usual>at*JUMP_BIG?Math.min(usual,smallStep(ex.n)||usual):usual;
}
// The smallest step between weights you've used on a lift, or null. Gaps under 2 lbs are the same pin on another machine
// (12.5 and 12), so they don't count, and a step is rounded to the nearest 2.5, the smallest add-on weight.
function smallStep(name){
  const ws=[...new Set(sessionsOf(name).flatMap(s=>s.ex.flatMap(setsDone)).map(s=>num(s.w)||0).filter(w=>w>0))].sort((a,b)=>a-b);
  let m=null;for(let i=1;i<ws.length;i++){const g=ws[i]-ws[i-1];if(g>=2&&(m==null||g<m))m=g}
  return m==null?null:Math.max(2.5,Math.round(m/2.5)*2.5);
}
const repRange=ex=>{const m=String(ex.r||'').match(/(\d+)\D+(\d+)/);return m?[+m[1],+m[2]]:[8,12]};
// The planned sets of the last session: extra sets after them (a drop set, a burnout) don't decide whether you go up.
const planned=(last,ex)=>last.sets.slice(0,Math.max(1,num(ex.s)||last.sets.length));
// After a stall: about 10% lighter, in whole jumps so the weight exists (a plate a side on the Smith, a pin on a stack).
// null when the smallest jump would take off more than 20% (a light cable or dumbbell move): then the weight stays.
function backoffW(top,ex){const j=jumpFor(ex,top),w=top-Math.max(1,Math.round(top*0.1/j))*j;return w>0&&w>=top*0.8?w:null}
// The back-off applies once, while you're still at the weight you got stuck on. After it, progress counts from the
// lighter weight (stallOf starts over), so targets build back up instead of dropping 10% again every session.
const backoffFor=(last,ex,stall)=>{if(!last||!stall)return null;const top=Math.max(...last.sets.map(s=>num(s.w)||0));return top>0&&top>=stall.w*0.95?backoffW(top,ex):null};
// What to aim for today, one {w,r} per set, or null with no history.
//  - hit the top of the range on every planned set last time: every set adds the jump and starts at the bottom of the
//    range (a bodyweight lift adds its first weight: {add:true} means pounds on top of bodyweight)
//  - some sets have been at the top two sessions in a row while the others lag: those sets go up on their own and the
//    rest repeat last time (readySets). Waiting for the last, most tired set would hold the whole lift back
//  - stalled: about 10% off (backoffFor), top of the range
//  - otherwise: same weight, one more rep on the first set that isn't at the top yet
function targetFor(last,ex,stall){
  if(!last)return null;
  const [lo,hi]=repRange(ex),n=ex.sets?ex.sets.length:ex.s;
  const base=Array.from({length:n},(_,j)=>last.sets[Math.min(j,last.sets.length-1)]);
  const top=Math.max(...last.sets.map(s=>num(s.w)||0)),up=s=>{const w=num(s.w)||0;return w>0||top>0?{w:w+jumpFor(ex,w||top),r:lo}:{w:jumpFor(ex),r:lo,add:true}};
  if(allTop(last,ex))return base.map(up);
  const ready=readySets(last,ex);
  if(ready.length)return base.map((s,j)=>ready.includes(j)?up(s):{w:num(s.w)||0,r:num(s.r)});
  const bo=backoffFor(last,ex,stall);
  if(bo!=null)return base.map(()=>({w:bo,r:hi}));
  let bumped=false;
  return base.map(s=>{let r=num(s.r);if(!bumped&&r<hi){r++;bumped=true}return {w:num(s.w)||0,r}});
}
const allTop=(last,ex)=>{const hi=repRange(ex)[1],plan=planned(last,ex);return plan.length>=ex.s&&plan.every(s=>num(s.r)>=hi)};
// The first planned sets, up to the first one that isn't there yet, that were at the top of the range last time and the
// time before at the same weight. `last.prev` is the session before (lastFor). Two sessions, so one good day doesn't
// decide it. Only the first sets: they're done fresh, and going up in weight after a lighter set makes little sense.
function readySets(last,ex){
  const hi=repRange(ex)[1],was=last&&last.prev;if(!was)return [];
  const at=planned(last,ex).map((s,j)=>{const p=was[j];return !!p&&num(s.r)>=hi&&num(p.r)>=hi&&(num(s.w)||0)===(num(p.w)||0)}),n=at.indexOf(false);
  return at.slice(0,n<0?at.length:n).map((_,j)=>j);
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
// Lifts done with bodyweight, where a number in the weight field is weight added on top (a dumbbell between the feet).
const bwLift=n=>/\b(dips?|pull-?ups?|chin-?ups?|push-?ups?)\b/i.test(String(n||''));
const wText=(x,n)=>x.add||(x.w>0&&bwLift(n))?`BW+${x.w}`:(x.w||'BW');
const targetText=(t,n)=>{const same=t.every(x=>x.w===t[0].w);return same?`${wText(t[0],n)} × ${t.map(x=>x.r).join(', ')}`:t.map(x=>`${wText(x,n)}×${x.r}`).join(' · ')};
// "set 1", "sets 1 and 2"
const setNames=js=>(js.length>1?'sets ':'set ')+andList(js.map(j=>String(j+1)));
const stallWhy=st=>st.down?`Down 2 sessions in a row since ${short(st.since)}`:`No progress since ${short(st.since)}`;
// The short reason next to today's target: "+1 rep", "+10 lbs", or a back-off after a stall. First time: what to pick.
// The target line already shows the numbers, so this stays a few words.
function hint(last,ex,stall){
  if(!last)return `First time: a weight you can do for ${repRange(ex)[0]} reps with 1–2 left.`;
  const top=Math.max(...last.sets.map(s=>num(s.w)||0)),j=jumpFor(ex,top);
  if(allTop(last,ex))return top>0?`<span class="good">+${j} lbs</span>`:`<span class="good">Top of the range: add ${j} lbs</span>`;
  const ready=readySets(last,ex);
  if(ready.length)return `<span class="good">+${jumpFor(ex,num(last.sets[ready[0]].w)||0)} lbs on ${setNames(ready)}</span>`;
  if(stall){if(backoffFor(last,ex,stall)!=null)return `<span class="warn">${stallWhy(stall)}: about 10% lighter, then build back up.</span>`;
    if(top>=stall.w*0.95)return `<span class="warn">${stallWhy(stall)}: beat one set by a rep, or swap it.</span>`}
  return '+1 rep';
}
// What a stalled lift should do next, for Progress: {w} to drop to, {rep:true} to beat one set by a rep, or null when
// it's already lighter and building back up. Same decision as the target on the Workout tab.
function stallNext(n){
  const st=stallOf(n),last=st&&lastFor(n,today(),undefined,st.prog);if(!last)return null;
  const ex=dayEx(n,st.prog)||{n,r:'8-12',s:last.sets.length},w=backoffFor(last,ex,st);
  return w!=null?{w}:Math.max(...last.sets.map(s=>num(s.w)||0))>=st.w*0.95?{rep:true}:null;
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
  for(const {id,w,ex} of sessionsOf(name)){
    if(id===excludeId||(upTo&&w.date>upTo))continue;
    let b=null;for(const e of ex){const x=bestSet(e);if(x&&(!b||x.v>b.v))b=x}
    if(b)out.push(Object.assign({id,date:w.date,skip:isOff(w)||tiredIn(w,name)},b));
  }
  return out.some(x=>!x.bw)?out.filter(x=>!x.bw):out;
}
const bestOf=hist=>hist.reduce((m,x)=>!m||x.v>m.v?x:m,null);
const daysBetween=(a,b)=>Math.round((parseKey(b)-parseKey(a))/864e5);
// Each session of a lift, oldest first, for the stall check: the top weight W, the reps of every set done at W (in
// order), the best set's e1rm v, and skip (an off day, or tired from earlier work).
function liftSessions(name,upTo,excludeId,prog){
  const out=[];
  for(const {id,w,ex} of sessionsFor(name,prog)){
    if(id===excludeId||(upTo&&w.date>upTo))continue;
    const sets=ex.flatMap(setsDone);if(!sets.length)continue;
    const W=Math.max(...sets.map(s=>num(s.w)||0)),reps=sets.filter(s=>(num(s.w)||0)===W).map(s=>num(s.r));
    out.push({id,date:w.date,W,reps,all:sets.map(s=>[num(s.w)||0,num(s.r)]),v:Math.max(...sets.map(s=>num(s.w)>0?e1rm(num(s.w),num(s.r)):num(s.r))),skip:isOff(w)||tiredIn(w,name)});
  }
  return out;
}
// Progress, the double-progression way (adding reps and adding weight both count): a session moves the lift forward
// when it uses more weight than the last session that moved it, or the same weights for more total reps over the same
// number of sets, or sets a new best estimated 1-rep max. A session about 8%+ lighter is a deliberate back-off and the
// count starts over from it. A stall is 3+ sessions over 2+ weeks without progress. Going backwards doesn't need the third
// session: the last 2 both 15%+ under that session's reps at the same weight is a stall too (down: true). Off days and
// sessions tired from earlier work are left out. Returns {n, since (the last session that moved it), w (its weight), best, down} or null.
// A lift on more than one program day is checked day by day (sessionsFor): with prog, that day's sessions; without it,
// it's stalled only when it's stalled on every day it has been done on, and the result says which day (prog).
const DOWN=0.85;
function stallOf(name,upTo,excludeId,prog){
  const days=liftDays(name);
  if(days.length>1&&!prog){
    const done=days.filter(d=>sessionsOf(name).some(s=>s.w.prog===d));
    if(done.length){const sts=done.map(d=>stallOf(name,upTo,excludeId,d));if(sts.some(x=>!x))return null;
      return sts.sort((a,b)=>b.since.localeCompare(a.since))[0]}
  }
  const ss=liftSessions(name,upTo,excludeId,prog).filter(x=>!x.skip);if(!ss.length)return null;
  const sum=(r,k)=>r.slice(0,k).reduce((a,b)=>a+b,0),reps=x=>x.all.map(s=>s[1]);
  let ref=ss[0],best=ss[0],after=[];
  for(const s of ss.slice(1)){
    const k=Math.min(s.reps.length,ref.reps.length),n=Math.min(s.all.length,ref.all.length),record=s.v>best.v+0.01;if(s.v>best.v)best=s;
    // Sets can carry different weights (one set went up on its own), so reps are compared set by set when the weights match.
    const same=s.all.slice(0,n).every((x,j)=>x[0]===ref.all[j][0]);
    if(record||s.W>ref.W||(s.W===ref.W&&sum(s.reps,k)>sum(ref.reps,k))||(same&&sum(reps(s),n)>sum(reps(ref),n))||(ref.W>0&&s.W<=ref.W*0.92)){ref=s;after=[]}
    else after.push(s);
  }
  const last=ss[ss.length-1],two=after.slice(-2),low=x=>{const n=Math.min(x.all.length,ref.all.length);return n>1&&x.W===ref.W&&sum(reps(x),n)<=sum(reps(ref),n)*DOWN};
  const down=two.length===2&&ref.W>0&&two.every(low)&&daysBetween(ref.date,last.date)>=7;
  const flat=after.length>=3&&daysBetween(ref.date,last.date)>=14;if(!down&&!flat)return null;
  // Every planned set at the top of the range last time, or a set ready to go up on its own, means the next step is more
  // weight, not a stall.
  const pe=dayEx(name,prog);
  if(pe){const hi=repRange(pe)[1],k=Math.max(1,num(pe.s)||3);if(last.reps.length>=k&&last.reps.slice(0,k).every(r=>r>=hi))return null;
    if(readySets(lastFor(name,upTo||today(),excludeId,prog),pe).length)return null}
  return Object.assign({n:after.length,since:ref.date,w:ref.W,best:best.date},flat?{}:{down:true},prog&&days.length>1?{prog}:{});
}
// One entry per lift (names that differ only in capitals or spaces count once), spelled as most recently logged.
const liftNames=()=>workoutIndex().names;
const volumeOf=w=>(w.ex||[]).reduce((a,e)=>a+setsDone(e).reduce((x,s)=>x+(num(s.w)||0)*num(s.r),0),0);
const trained=w=>!!w&&(w.ex||[]).some(e=>setsDone(e).length);

// ---------- timer ----------
// The end time is also kept on the phone (keepRest), so a rest carries on if the phone closes the app in the middle of it.
const TM={end:0,iv:null},REST_OVER=90;   // seconds the "Rest done" bar stays up
function startTimer(sec){TM.total=sec*1000;pushEndpoint();runTimer(Date.now()+sec*1000)}
function runTimer(end){TM.end=end;TM.total=Math.max(TM.total||0,end-Date.now());TM.buzzed=false;$('#timer').classList.add('show');$('#timer').classList.remove('over');clearInterval(TM.iv);TM.iv=setInterval(tick,250);keepRest();tick()}
const keepRest=()=>LS.set(lsKey('rest'),TM.end);
function restoreTimer(){const end=num(LS.get(lsKey('rest')));if(!end||TM.iv)return;
  if(Date.now()-end>REST_OVER*1000){LS.del(lsKey('rest'));return}
  runTimer(end);TM.buzzed=end<Date.now();TM.armed=true;disarmRest()}   // the bar is on screen again, so no push for this rest
function tick(){const left=Math.round((TM.end-Date.now())/1000);const el=$('#tleft');
  $('#timer').style.setProperty('--left',Math.max(0,Math.min(1,(TM.end-Date.now())/(TM.total||1))).toFixed(4));   // the line across the top runs out with the rest
  if(left<=0){el.textContent='Rest done. Go!';$('#timer').classList.add('over');if(!TM.buzzed){TM.buzzed=true;try{navigator.vibrate&&navigator.vibrate([200,100,200])}catch(e){}}if(left<-REST_OVER)stopTimer();return}
  el.textContent=Math.floor(left/60)+':'+pad(left%60)}
function stopTimer(){clearInterval(TM.iv);TM.iv=null;TM.total=0;LS.del(lsKey('rest'));$('#timer').classList.remove('show','over');disarmRest()}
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
$('#timer').addEventListener('click',e=>{const t=e.target.dataset.t;if(!t)return;if(t==='stop')return stopTimer();TM.end+= +t*1000;if(+t>0)TM.total=Math.max(TM.total||0,TM.end-Date.now());keepRest();if(TM.end-Date.now()>0)$('#timer').classList.remove('over');tick()});
