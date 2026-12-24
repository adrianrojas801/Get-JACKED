"use strict";
// The muscle figure and the Workout tab.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- muscle map (cosmetic) ----------
const MUS_NAME={chest:'Chest',uchest:'Upper chest',fdelt:'Front delts',sdelt:'Side delts',rdelt:'Rear delts',biceps:'Biceps',triceps:'Triceps',forearms:'Forearms',abs:'Abs',obliques:'Obliques',traps:'Traps',uback:'Upper back',lats:'Lats',lback:'Lower back',glutes:'Glutes',abductors:'Outer hips',adductors:'Inner thighs',quads:'Quads',hams:'Hamstrings',calves:'Calves'};
// First match wins, so the specific names come before the general ones. [pattern, main muscles, helping muscles]
const MUS_RULES=[
 [/leg curl|hamstring curl/,['hams'],[]],
 [/leg extension/,['quads'],[]],
 [/back extension|hyperextension/,['lback','glutes'],['hams']],
 [/adduct/,['adductors'],[]],
 [/abduct|clamshell/,['abductors'],['glutes']],
 [/leg press|squat|hack/,['quads','glutes'],['hams','adductors']],
 [/lunge|step-?up/,['quads','glutes'],['hams','adductors']],
 [/\brdl\b|romanian|deadlift|good morning/,['hams','glutes'],['lback','forearms']],
 [/hip thrust|glute/,['glutes'],['hams']],
 [/calf/,['calves'],[]],
 [/oblique|twist|woodchop|side bend|pallof/,['obliques'],['abs']],
 [/plank|ab wheel|rollout/,['abs'],['obliques']],
 [/crunch|\babs?\b|leg raise|knee raise|sit-?up/,['abs'],['obliques']],
 [/farmer|carry/,['forearms','traps'],['abs']],
 [/shrug/,['traps'],[]],
 [/upright row/,['sdelt','traps'],['biceps']],
 [/rear delt|reverse pec|face pull/,['rdelt'],['uback','traps']],
 [/lateral raise|side raise/,['sdelt'],[]],
 [/front raise/,['fdelt'],[]],
 [/shoulder press|overhead press|military|arnold/,['fdelt','sdelt'],['triceps']],
 [/pullover/,['lats'],['chest','triceps']],
 [/pull-?up|chin-?up|pulldown/,['lats'],['biceps','uback','forearms']],
 [/bent-?over row/,['uback','lats'],['rdelt','biceps','lback']],
 [/row/,['uback','lats'],['rdelt','biceps']],
 [/close-?grip.*(bench|press)/,['triceps'],['chest','fdelt']],
 [/incline.*(press|bench)/,['uchest'],['fdelt','triceps']],
 [/low-to-high/,['uchest'],['chest','fdelt']],
 [/fly|pec deck/,['chest'],['uchest','fdelt']],
 [/\bdips?\b/,['chest','triceps'],['fdelt']],
 [/bench|chest press|push-?up/,['chest'],['uchest','fdelt','triceps']],
 [/pushdown|tricep|skull|kickback/,['triceps'],[]],
 [/reverse curl|wrist/,['forearms'],['biceps']],
 [/hammer/,['biceps','forearms'],[]],
 [/curl/,['biceps'],['forearms']]
];
const MUS_SEEN=new Map();   // the answer for a name never changes, and this is asked thousands of times
function musFor(name){let m=MUS_SEEN.get(name);if(m===undefined){const n=String(name||'').toLowerCase(),r=MUS_RULES.find(([re])=>re.test(n));MUS_SEEN.set(name,m=r?{p:r[1],s:r[2]}:null)}return m}
// Front and back figure. lv: {muscle: 0..3} sets how strongly each muscle is lit.
// Each half is drawn once (x 0–50) and mirrored. opts.tap makes muscles tappable (data-mus); opts.sel outlines one.
function bodySVG(lv,cls,opts={}){
  const f=k=>{const v=lv[k]||0;return v>=3?'var(--hot)':v===2?'var(--hot2)':v===1?'var(--hot1)':'var(--mus)'};
  const P=(k,d)=>`<path d="${d}" fill="${f(k)}"${opts.tap?` data-mus="${k}"`:''}${opts.sel===k?' class="msel"':''}/>`;
  const side=g=>`<g>${g}</g><g transform="matrix(-1 0 0 1 100 0)">${g}</g>`;
  const outline='M50 27 L46 27 Q40 29.5 33 31 Q24.5 32.5 22 40 Q20.5 46 20 53 Q18.5 60 18.3 66 Q15.2 73 15 80 L14.4 91 Q12.2 95 12.4 100 Q12.6 106 15 108 Q18 108.5 18.8 105 Q19.8 99 19.6 92.5 Q22.5 84 24 76 Q25.5 70 25.4 66 Q27.5 60 28.6 53 Q29.8 58 30.6 64 Q32.4 74 33.2 82 Q32 89 31.4 96 Q29.4 104 29.4 113 Q29.2 128 31 137 Q32.2 142 33 147 Q30.8 158 32.2 168 Q33.6 177 35.6 184 Q33.4 189 33.4 191.5 Q33.6 194 36 194 L43.6 194 Q45.4 193.5 45 190.5 Q44.2 187 43.6 184 Q45.6 172 45.6 162 Q45.4 153 45.6 147 Q47.2 132 48.4 118 Q49.2 110 50 104 Z';
  const base=`<ellipse cx="50" cy="13" rx="7.4" ry="9.2"/><path d="M45.6 19 L45.2 28 L54.8 28 L54.4 19 Z"/>`+side(`<path d="${outline}"/>`);
  const arms=P('sdelt','M28.5 32.2 Q22.8 34 22 41 Q21.8 46 23.4 50 Q23 42.5 26.8 36.5 Z')
    +P('forearms','M22.6 70 Q17.6 73.5 16.2 82 L15.6 90.6 L19 91 Q22.4 82 24.4 71.4 Z');
  const front=side(arms
    +P('traps','M45.4 23.5 Q41 28.5 35 30.6 L45.4 30.6 Z')
    +P('fdelt','M33 32.4 Q27 33 24.4 38.6 Q23.6 44.6 25.4 49 Q28.6 45.6 32.6 40.4 Z')
    +P('uchest','M49.5 33 L40.4 32.4 Q35.2 33.4 33.4 38 L33.8 41 Q41 38.6 49.5 39.6 Z')
    +P('chest','M49.5 40.6 Q41 39.6 33.8 42 Q31.4 48 33.8 52.6 Q41 56.6 49.5 54 Z')
    +P('biceps','M26 50.4 Q21.6 54.4 20.8 61 Q21 66 22.6 68.4 Q26 64 27 58 Q27.6 53.4 26 50.4 Z')
    +P('obliques','M34.2 54.6 Q32.8 64 34.2 76 Q36.2 86 42.4 92.4 L42.4 58.4 Q38.4 56.4 34.2 54.6 Z')
    +P('abs','M43.6 56.6 h5.9 v6.6 h-5.9 Z')+P('abs','M43.6 64.6 h5.9 v6.8 h-5.9 Z')+P('abs','M43.6 72.8 h5.9 v7.2 h-5.9 Z')+P('abs','M43.6 81.4 L49.5 81.4 L49.5 98 Q46 96 44.4 89.6 Z')
    +P('quads','M32.2 104 Q30 118 31.6 134 Q33.6 143 36.6 146.4 Q36.2 126 38.2 105 Z')
    +P('quads','M39.2 104.4 Q37.2 124 39.6 145.8 L43.2 145.8 Q44.8 124 44 104.4 Z')
    +P('quads','M44.6 126.6 Q47.2 134 46.2 144.6 Q44.4 147 44.2 142.4 Q43.8 134 44.6 126.6 Z')
    +P('adductors','M45.2 104.6 L49.2 106 L48.2 124.6 Q46.2 120.6 45.2 114 Z')
    +P('calves','M34.6 152 Q33 164 35.6 178 L37.8 178 Q38.8 164 37.6 152 Z')
    +P('calves','M40.2 150.6 Q44.6 158 44.6 170 L42.6 176 Q40 164 40.2 150.6 Z'));
  const back=side(arms
    +P('traps','M50 21.6 L45.4 27 Q39 30 33.6 32 Q40 36 44.6 43 L50 60 Z')
    +P('rdelt','M33 33 Q26.4 33.4 23.8 39 Q23.2 45 25.6 49 Q28 42.4 32.6 38.4 Z')
    +P('uback','M44 44 Q38 39.4 33.2 39.4 Q30.8 44 32.6 49 Q39 51.6 46 51 Z')
    +P('lats','M32.6 50.6 Q30.8 58 32.2 66 Q35.6 77 42.6 83 L45.8 72 Q44.8 60 46.4 52.6 Q39 53 32.6 50.6 Z')
    +P('lback','M46.6 62 L49.5 62 L49.5 91.6 L45.4 91.6 Q44.6 78 46.6 62 Z')
    +P('triceps','M26 49.4 Q21.6 53.4 20.8 60 Q21.2 66 23 69 Q26.6 63 27.6 56 Q27.6 51.4 26 49.4 Z')
    +P('abductors','M33.6 84.6 Q31.6 90 32.4 96.4 Q38 92.6 44.6 92.2 Q43 87 43.6 84 Q38 85.6 33.6 84.6 Z')
    +P('glutes','M32.4 98 Q31.4 106 34.4 112.6 Q42 116.6 49.5 112.6 L49.5 93.4 Q40 93 32.4 98 Z')
    +P('hams','M33.6 115 Q32 129 35 144 L39.8 146 Q38.8 130 40 116 Z')
    +P('hams','M41 116 Q40 130 41 146 L45.4 146 Q47.6 130 48 115.6 Z')
    +P('calves','M35 151 Q32.8 160 35.6 171 Q38.8 173.6 40 167 Q40.2 157 39.2 151 Z')
    +P('calves','M40.8 151 Q40.6 158 41.6 168 Q44.4 170.6 45.2 164 Q46 156 44.6 151 Z'));
  const fig=g=>`<g fill="var(--body)">${base}</g><g stroke="var(--card)" stroke-width=".7" stroke-linejoin="round">${g}</g>`;
  return `<svg class="${cls}" viewBox="10 2 180 194" aria-hidden="true">${fig(front)}<g transform="translate(100 0)">${fig(back)}</g></svg>`;
}
function exFig(name){const mm=musFor(name);if(!mm)return '';const lv={};mm.s.forEach(k=>lv[k]=1);mm.p.forEach(k=>lv[k]=3);return bodySVG(lv,'mfig')}
function sessionFig(w){
  const sc={},pc={};
  for(const e of w.ex){const mm=musFor(e.n);if(!mm)continue;const n=e.sets.length;mm.p.forEach(k=>{sc[k]=(sc[k]||0)+n;pc[k]=(pc[k]||0)+n});mm.s.forEach(k=>{sc[k]=(sc[k]||0)+n*.5})}
  const mx=Math.max(0,...Object.values(sc));if(!mx)return '';
  const lv={};for(const k in sc){const r=sc[k]/mx;lv[k]=r>=.6?3:r>=.3?2:1}
  const top=Object.entries(pc).sort((a,b)=>b[1]-a[1]);
  return `<div class="card mcard">${bodySVG(lv,'mfig-lg')}<div class="grow"><h3 style="margin:0 0 6px">Muscles today</h3><ul class="mlist">${top.map(([k,n])=>`<li><span>${MUS_NAME[k]}</span><span class="muted">${n} sets</span></li>`).join('')}</ul><div class="muted mleg"><i style="background:var(--hot)"></i>main <i style="background:var(--hot1)"></i>helping</div></div></div>`;
}

function viewWorkout(){
  if(!S.wp)S.wp=wpFor(S.wd);
  const P=PROG(),lbl=k=>{const dn=P.sched.map((x,i)=>x===k?DAYNAMES[i]:null).filter(Boolean);return P.days[k].t+(dn.length?` (${dn.join(', ')})`:'')};
  const opts=[...P.order.filter(k=>P.days[k]).map(k=>[k,lbl(k)]),['rest','Rest day']];
  if(S.wp!=='rest'&&!P.days[S.wp]){const lw=S.workouts[wid(S.wd,S.wp)];if(lw)opts.unshift([S.wp,lw.title||'Logged workout']);else S.wp='rest'}
  let h=`<div class="card"><div class="grid2 wsel"><label class="f">Date<input type="date" id="wdate" value="${S.wd}" max="${today()}"></label>
    <label class="f">Session<select id="wprog">${opts.map(([v,l])=>`<option value="${esc(v)}" ${S.wp===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label></div></div>`;
  if(S.wp==='rest')return h+`<div class="card"><h2>Rest day</h2><p>Recovery is when you grow. Get a walk in or hit 8–10k steps, eat your protein, and sleep 7.5+ hours.</p><p class="muted">Want to train anyway? Pick a session above.</p></div>`;
  const w=curWorkout(),id=wid(w.date,w.prog);
  const doneSets=w.ex.reduce((a,e)=>a+e.sets.filter(s=>s.d).length,0),allSets=w.ex.reduce((a,e)=>a+e.sets.length,0);
  h+=`<div class="row between" style="margin:8px 4px"><div><b>${esc(w.title)}</b><div class="muted">${doneSets}/${allSets} sets${w.done?' · finished ✓':''}</div></div>${S.reorder?'':`<div class="row">${wLive(w)&&!w.done&&!w.off?`<button class="small ${num((S.days[w.date]||{}).sleep)&&num(S.days[w.date].sleep)<6?'primary':''}" data-act="offask">Off day</button>`:''}${wLive(w)?`<button class="small" data-act="wreset">${doneSets||w.done?'Reset':'Undo start'}</button>`:''}<button class="small" data-act="reorder"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v16M8 4 4.5 7.5M8 4l3.5 3.5M16 20V4M16 20l-3.5-3.5M16 20l3.5-3.5"/></svg>Reorder</button></div>`}</div>`;
  if(S.reorder){
    h+=`<div class="card"><div class="row between"><h2 style="margin:0">Drag ⠿ to match your order</h2><button class="small primary" data-act="reorder">Done</button></div>
      <ul class="list" id="rlist" style="margin-top:6px">${w.ex.map((e,i)=>{const d=e.sets.filter(x=>x.d).length;return `<li class="ritem" data-ri="${i}"><span class="handle" aria-label="drag">⠿</span><div class="grow">${esc(e.n)}<div class="muted">${d}/${e.sets.length} sets</div></div><button class="small" data-act="mv" data-i="${i}" data-v="-1" ${i===0?'disabled':''}>↑</button><button class="small" data-act="mv" data-i="${i}" data-v="1" ${i===w.ex.length-1?'disabled':''}>↓</button></li>`}).join('')}</ul>
      <div class="muted" style="margin-top:6px">Only changes today’s workout. Next week starts in the planned order again.</div></div>`;
    return h;
  }
  h+=`<div style="margin:0 4px">${bar(doneSets,allSets||1)}</div>`;
  h+=sessionFig(w);
  if(w.done)h+=summary(w,id);
  // Before you start, every exercise stays folded (you can still tap one to open it) and Start workout is the main button.
  // Once started, one exercise is open at a time and it follows you: the first one with sets left, unless you tap another.
  const live=wLive(w),pick=S.exOpen!=null&&w.ex[S.exOpen]?S.exOpen:-1;
  if(!live)h+=`<button class="primary big" data-act="wstart">Start workout</button>`;
  const open=live&&pick<0?w.ex.findIndex(setsLeft):pick;
  if(live&&!w.done){
    if(isOff(w))h+=`<div class="muted" style="margin:0 4px 8px">Off day: ${w.off==='light'?'about 10% lighter on the heavy lifts':'one less set on each exercise'}. Next time aims from your last normal session.${w.off==='light'?' <button class="small link" data-act="offday" data-v="normal">Back to normal</button>':''}</div>`;
    else{const k=offTrigger(w,id);if(k!=null||S.offAsk)h+=offCard(w,k)}
  }
  w.ex.forEach((e,i)=>{h+=exCard(w,id,i,i===open)});
  if(S.addEx){const pk=addPick(),d=addDefaults(S.addNew?'':pk);
    h+=`<div class="card"><div class="row between" style="margin-bottom:10px"><h2 style="margin:0">Add exercise</h2><button class="small" data-act="axclose">Cancel</button></div>${addPicker(pk)}<div class="grid3" style="margin-top:8px"><input id="axs" type="number" inputmode="numeric" value="${d.s}" placeholder="sets" aria-label="Sets"><input id="axr" value="${esc(d.r)}" placeholder="reps (8-12)" aria-label="Rep range"><button class="primary" data-act="axadd">Add</button></div></div>`}
  else h+=`<button data-act="axopen" style="width:100%;margin:4px 0">+ Add exercise</button>`;
  h+=cardioCard(w.date);
  h+=`<button class="primary" data-act="finish" style="width:100%;padding:12px">${w.done?'Update finished workout':'Finish workout'}</button>`;
  return h;
}
// Optional 20 minute incline walk. One tap logs 20 minutes as the day's cardio (the same field as Cardio under Today > Body).
function cardioCard(date){
  const mins=num((S.days[date]||{}).cardio)||0;
  return `<div class="card">${titled('cardio','Cardio (optional)','A steady incline walk raises your heart rate with little leg fatigue, so it won’t get in the way of your next lifting day. Pick the incline where you can still talk. Don’t hold the handrails. This is common practice, not a tested protocol. Tapping the button logs 20 minutes under Cardio on Today.')}
    <table class="simple"><tr><td>3 min</td><td>2.5 mph</td><td>0–5% incline</td></tr><tr><td>15 min</td><td>3.0 mph</td><td>10–12% incline</td></tr><tr><td>2 min</td><td>2.5 mph</td><td>0–3% incline</td></tr></table>
    ${mins>0?`<div class="row between" style="margin-top:10px"><b>Done · ${mins} min ✓</b><button class="small" data-act="cardio">Remove</button></div>`:`<button class="primary" data-act="cardio" style="width:100%;margin-top:10px">Did it · 20 min</button>`}</div>`;
}
const setsLeft=e=>e.sets.some(s=>!s.d);
// A workout is under way once Start workout is tapped (or a set is logged), and stays that way when finished.
const wLive=w=>!!w&&!!(w.t0||w.done);
const targetOf=(w,id,e)=>{const last=lastFor(e.n,w.date,id),stall=stallOf(e.n,w.date,id),ex=withJump(e,w.prog);
  let tg=targetFor(last,ex,stall);if(tg&&offLight(w,e))tg=tg.map(t=>t.w>0&&!t.add?{w:offLower(t.w,ex),r:t.r}:t);return {last,stall,tg}};
// ---------- off days ----------
// When the first 2 sets of the day's first lift both come in under target (2+ reps short at the target weight, or a
// lighter weight), the workout asks whether today is an off day. w.off: 'light' = about 10% off the heavy lifts (rest of
// 2:00 or more in the program) with the same reps; isolation lifts keep their weight. 'sets' = one less set on every
// exercise left. 'no' = keep going. Only today changes, and lastFor/targetOf skip off days afterwards.
const heavyEx=e=>num(e.rest)>=120;
const offLight=(w,e)=>w.off==='light'&&heavyEx(e);
// About 10% lighter, in whole jumps (a plate a side on the Smith, a pin on a stack), so the weight exists.
function offLower(wt,ex){const j=jumpFor(ex),n=Math.max(1,Math.round(wt*0.1/j));return Math.max(0,wt-n*j)}
function offTrigger(w,id){
  if(w.off||w.done)return null;
  const i=w.ex.findIndex(e=>e.sets.some(s=>s.d));if(i<0)return null;
  const e=w.ex[i],idx=e.sets.map((s,j)=>s.d?j:-1).filter(j=>j>=0);if(idx.length<2)return null;
  const tg=targetOf(w,id,e).tg;if(!tg)return null;
  const miss=j=>{const t=tg[j],s=e.sets[j];if(!t)return false;const W=num(s.w)||0,R=num(s.r)||0;return (t.w>0&&W<t.w)||(W===t.w&&R<=t.r-2)};
  return miss(idx[0])&&miss(idx[1])?i:null;
}
// ---------- tired from earlier work ----------
// A lift that comes in under target after an earlier lift today for the same main muscle went well over its target
// (2+ reps more than planned in total, counting extra sets) was tired from that extra work, not going backwards.
// w.tired maps the lift (liftKey) to the earlier lift's name. lastFor skips it and stallOf leaves it out, so next time
// aims from the last normal session. Only once in a row: if that lift was already marked last session, this one counts.
const TIRED_EXTRA=2;
// Done sets against today's target, in reps at the target weight (estimated from e1rm, so a heavier or lighter weight
// counts fairly). Negative: under target. Extra sets count in full. null without a target or a done set.
function vsTarget(e,tg){
  if(!tg||!tg.length)return null;
  const eq=(s,t)=>{const W=num(s.w)||0,R=num(s.r)||0;return t.w>0&&W>0?30*(e1rm(W,R)/t.w-1):R};
  let d=0,any=false;
  e.sets.forEach((s,j)=>{if(!s.d||!num(s.r))return;any=true;const t=tg[j];d+=t?eq(s,t)-t.r:eq(s,tg[tg.length-1])});
  return any?d:null;
}
function tiredOf(w,id){
  const out={};if(isOff(w))return out;
  const score=(e)=>vsTarget(e,targetOf(w,id,e).tg);
  w.ex.forEach((e,i)=>{
    const d=score(e);if(d==null||d>-0.5)return;
    const main=(musFor(e.n)||{p:[]}).p;if(!main.length)return;
    const by=w.ex.slice(0,i).find(x=>(musFor(x.n)||{p:[]}).p.some(k=>main.includes(k))&&(score(x)||0)>=TIRED_EXTRA);
    if(!by)return;
    // Once in a row: the lift's previous session (any kind) mustn't already be marked.
    const prev=sessionsOf(e.n).filter(x=>x.id!==id&&x.w.date<=w.date&&x.ex.some(y=>setsDone(y).length)).pop();
    if(prev&&tiredIn(prev.w,e.n))return;
    out[liftKey(e.n)]=by.n;
  });
  return out;
}
// Called by putWorkout on every change, so the mark follows edits to either lift.
function markTired(w){if(!w||!w.date||!Array.isArray(w.ex))return;const t=tiredOf(w,wid(w.date,w.prog));if(Object.keys(t).length)w.tired=t;else delete w.tired}
// ---------- swap picker ----------
// Swap picks from a list instead of free typing, so the name always matches your history: lifts you've done or have in
// your program that train the same main muscle (most recent first), then a few more the gym has for it (MOVES).
// "Other" opens a box to type a new one, which still goes through canonLift().
function swapChoices(e){
  const main=(musFor(e.n)||{p:[]}).p,hit=n=>!main.length||(musFor(n)||{p:[]}).p.some(k=>main.includes(k));
  const seen=new Set([liftKey(e.n)]),mine=[],more=[];
  const add=(list,n)=>{const k=liftKey(n);if(!n||seen.has(k)||!hit(n))return;seen.add(k);list.push(n)};
  liftNames().forEach(n=>add(mine,n));
  Object.values(PROG().days).forEach(d=>d.ex.forEach(x=>add(mine,x.n)));
  main.forEach(k=>(MOVES[k]||[]).forEach(([n])=>add(more,n)));
  return {mine,more};
}
function swapPicker(e){
  const {mine,more}=swapChoices(e),typing=S.swapNew||!(mine.length+more.length),pick=S.swapPick||mine[0]||more[0];
  const opt=n=>`<option ${!typing&&n===pick?'selected':''}>${esc(n)}</option>`;
  return `<label class="f">Replace with<select id="swapsel">${mine.length?`<optgroup label="You’ve done">${mine.map(opt).join('')}</optgroup>`:''}${more.length?`<optgroup label="More for this muscle">${more.map(opt).join('')}</optgroup>`:''}<option value="__new" ${typing?'selected':''}>Other: type a new one…</option></select></label>`
    +(typing?`<label class="f" style="margin-top:8px">New exercise<input id="swapname" placeholder="Exercise name" autocomplete="off"></label>`:'');
}
// Add exercise picks the same way: lifts you've done or have in your program (most recent first, minus what's already
// in this workout), then everything the gym has by muscle (MOVES), then Other to type. Sets and reps fill in from the
// program, else MOVES, else 3 × 8-12.
function addChoices(){
  const w=curWorkout(),seen=new Set((w.ex||[]).map(x=>liftKey(x.n))),mine=[],more={};
  const fresh=n=>{const k=liftKey(n);if(!n||seen.has(k))return false;seen.add(k);return true};
  liftNames().forEach(n=>fresh(n)&&mine.push(n));
  Object.values(PROG().days).forEach(d=>d.ex.forEach(x=>fresh(x.n)&&mine.push(x.n)));
  Object.entries(MOVES).forEach(([k,l])=>l.forEach(([n])=>{if(fresh(n))(more[k]=more[k]||[]).push(n)}));
  return {mine,more};
}
const addPick=()=>{const c=addChoices(),first=c.mine[0]||Object.values(c.more).flat()[0]||'';return S.addPick&&[...c.mine,...Object.values(c.more).flat()].includes(S.addPick)?S.addPick:first};
function addDefaults(n){
  if(n){for(const d of Object.values(PROG().days)){const x=d.ex.find(y=>sameLift(y.n,n));if(x)return {s:x.s,r:x.r,rest:x.rest}}
    for(const l of Object.values(MOVES)){const x=l.find(([m])=>sameLift(m,n));if(x)return {s:3,r:x[1],rest:x[2]}}}
  return {s:3,r:'8-12',rest:90};
}
function addPicker(pk){
  const {mine,more}=addChoices(),typing=S.addNew||!pk,opt=n=>`<option ${!typing&&n===pk?'selected':''}>${esc(n)}</option>`;
  return `<label class="f">Exercise<select id="axsel">${mine.length?`<optgroup label="You’ve done">${mine.map(opt).join('')}</optgroup>`:''}${Object.entries(more).map(([k,l])=>`<optgroup label="${esc(MUS_NAME[k]||k)}">${l.map(opt).join('')}</optgroup>`).join('')}<option value="__new" ${typing?'selected':''}>Other: type a new one…</option></select></label>`
    +(typing?`<label class="f" style="margin-top:8px">New exercise<input id="axn" placeholder="Exercise name" autocomplete="off"></label>`:'');
}
const swapName=()=>{const t=$('#swapname'),sel=$('#swapsel');return t?t.value:sel?sel.value:''};
function offCard(w,k){
  const e=k!=null?w.ex[k]:null;
  return coachOpen('Off day?')+`<p>${e?`First 2 sets of ${esc(e.n)} came in under target. `:''}Take it easier today?</p>
    <div class="row wrap"><button class="small primary" data-act="offday" data-v="light">Lighter weight</button><button class="small" data-act="offday" data-v="sets">Fewer sets</button><button class="small" data-act="offday" data-v="no">Keep going</button></div>
    <div class="muted" style="margin-top:6px">Lighter: about 10% off heavy lifts. Fewer sets: one less on each exercise. Next time’s targets don’t drop.</div></div>`;
}
// ---------- warm-ups ----------
// Before the first set of a heavy lift (program rest 2:00+), show one warm-up set worked out from today's first target:
// about 70% × 5. Warm-ups are never logged.
function warmStep(e,v){const bar=plateBar(e),st=num(e.inc)>0?num(e.inc):5;let x=Math.round(v/st+1e-9)*st;if(bar&&x<bar)x=bar;return x}
function warmupFor(w,i,tw){
  const e=w.ex[i];if(!heavyEx(e)||!(tw>0))return null;
  const plan=[[.7,5]];
  const pe={n:e.n,note:exNote(w,e),inc:e.inc},out=[];
  for(const [f,r] of plan){const v=warmStep(pe,tw*f);if(v>0&&v<tw&&(!out.length||v>out[out.length-1].w))out.push({w:v,r})}
  return out.length?out:null;
}
function warmPlates(e,v){const bar=plateBar(e);if(bar==null)return '';if(bar&&v===bar)return 'just the bar';const p=platesFor(v,bar);return p?plateList(p)+' each side':''}
function warmLine(w,i,tg){
  const e=w.ex[i];if(!heavyEx(e)||e.sets.some(s=>s.d))return '';
  const tw=tg&&tg[0]?num(tg[0].w):null;
  if(!tg)return `<div class="warm"><b>Warm-up</b> <span class="muted">(don’t log)</span><div>1 light set of 5 at about two-thirds of your working weight.</div></div>`;
  const steps=warmupFor(w,i,tw);if(!steps)return '';
  const pe={n:e.n,note:exNote(w,e)};
  const done=S.warmDone||{},key=k=>wid(w.date,w.prog)+'_'+i+'_'+k;
  return `<div class="warm"><b>Warm-up</b> <span class="muted">(don’t log)</span>${steps.map((x,k)=>{const p=warmPlates(pe,x.w),last=k===steps.length-1;
    return `<div class="warmrow"><span>${x.w} × ${x.r}${p?` <span class="muted">· ${p}</span>`:''}</span>${done[key(k)]?'<span class="warmok">✓</span>'
      :`<button class="small" data-act="warmgo" data-k="${esc(key(k))}" data-v="${last?WARM_REST[1]:WARM_REST[0]}" aria-label="Warm-up set ${k+1} done, start ${last?WARM_REST[1]:WARM_REST[0]} seconds">Done</button>`}</div>`}).join('')}</div>`;
}
// Rest after the warm-up set, before the first work set: short, so you don't cool down. (The first value is for a
// warm-up that isn't the last, if there's ever more than one.)
const WARM_REST=[60,90];
function offHint(e,tg){
  if(!heavyEx(e))return 'Off day: same weight, a rep or two fewer is fine.';
  return `<span class="warn">Off day: about 10% lighter, same reps.</span>`;
}
// What a blank set gets logged as: today's target, or the weight you used on the set before if you changed it.
// The note the program gives this exercise (a swapped-in lift keeps its own). Plates need it: "Calf raise" says Smith only in its note.
function exNote(w,e){const te=e.ti!=null&&dayOf(w.prog)&&dayOf(w.prog).ex[e.ti];return (te&&te.n===e.n)?(te.note||''):(e.note||'')}
// What goes on each side for the set you're on: its weight, or what an empty field means (setDefault).
function platesLine(w,i,j){const e=w.ex[i],s=e.sets[j];if(!s)return '';const v=s.w===''?setDefault(w,i,j).w:s.w;return platesText({n:e.n,note:exNote(w,e)},v)}
function refreshPlates(w,i,j){const el=app.querySelector(`#pl${i}`);if(el&&+el.dataset.j===j)el.textContent=platesLine(w,i,j)}
function setDefault(w,i,j){
  const ex=w.ex[i],tg=targetOf(w,wid(w.date,w.prog),ex).tg||[],t=tg[j],pt=tg[j-1],prev=j>0?ex.sets[j-1]:null,pw=prev&&prev.d&&num(prev.w)!=null?num(prev.w):null;
  // A weight you changed on the last set carries over. When the plan steps up between sets (95 then 115), the step is kept:
  // the last set done at its target means this set's target, and a change you made shifts it by the same amount.
  let W=pw!=null?(t&&t.w&&pt&&pt.w?Math.max(0,t.w+pw-pt.w):pw):(t&&t.w?t.w:'');
  // On a lighter off day the heavier weight from before doesn't carry over; a weight you lowered yourself does.
  if(offLight(w,ex)&&t&&t.w&&pw!=null)W=Math.min(W,t.w);
  return {w:W,r:t?t.r:(prev&&prev.d?num(prev.r):'')};
}
// Which exercise to open after finishing a set: the superset partner, else stay until it's done, else the next one with sets left.
// A superset can be switched off for the day (w.ssOff holds the group letters that are off). The exercises then run one after another.
const ssOn=(w,e)=>!!e.ss&&!(w.ssOff||[]).includes(e.ss);
// Rests inside a superset can be short. With the superset off, an exercise stands alone, so it rests at least 2:00.
const restOf=(w,e)=>{const r=e.rest||90;return e.ss&&!ssOn(w,e)?Math.max(r,120):r};
function nextOpen(w,i){
  const ex=w.ex[i],n=w.ex.length;
  if(ssOn(w,ex))for(let k=1;k<n;k++){const j=(i+k)%n;if(w.ex[j].ss===ex.ss&&setsLeft(w.ex[j]))return j}
  if(setsLeft(ex))return i;
  const after=w.ex.findIndex((e,k)=>k>i&&setsLeft(e));return after>=0?after:w.ex.findIndex(setsLeft);
}
function exCard(w,id,i,open){
  const e=w.ex[i],{last,stall,tg}=targetOf(w,id,e),done=e.sets.filter(s=>s.d).length,tag=e.ss?`<span class="tag ${ssOn(w,e)?'':'off'}" data-act="sstoggle" data-i="${i}" role="button" ${open?'tabindex="0" ':''}aria-label="${ssOn(w,e)?'Turn off':'Turn on'} the superset for today">${esc(e.ss)}${w.ex.filter((x,j)=>x.ss===e.ss&&j<=i).length}</span>`:'';
  if(!open)return `<button class="card exrow ${done===e.sets.length?'exdone':''}" data-act="exopen" data-i="${i}"><span class="grow"><b>${tag}${esc(e.n)}</b><span class="muted">${done===e.sets.length?setsDone(e).map(s=>`${wText({w:num(s.w)||0},e.n)}×${s.r}`).join(' · '):tg?'Today: '+targetText(tg,e.n):`${e.sets.length} × ${esc(e.r)}`}</span></span><span class="excount">${done}/${e.sets.length}${done===e.sets.length?' ✓':''}</span></button>`;
  const now=e.sets.findIndex(s=>!s.d),inp=(j,f,s,cls='')=>{const t=tg&&tg[j];return `<input class="${cls}" type="number" inputmode="${f==='w'?'decimal':'numeric'}" ${f==='w'?'step="2.5"':''} data-w="${i}" data-s="${j}" data-f="${f}" value="${s[f]}" placeholder="${f==='w'?(t?(t.w?(t.add||bwLift(e.n)?'+'+t.w:t.w):'BW'):'lbs'):(t?t.r:'reps')}" aria-label="Set ${j+1} ${f==='w'?'weight':'reps'}">`};
  const stepper=(j,f,s,unit,by)=>`<div class="stp"><button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-v="-${by}" aria-label="${by} less">−</button><label>${inp(j,f,s)}<span>${unit}</span></label><button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-v="${by}" aria-label="${by} more">+</button></div>`;
  let h=`<div class="card exopen ${done===e.sets.length?'exdone':''}"><div class="row between"><div class="grow"><b>${tag}${esc(e.n)}</b><div class="muted">${e.sets.length} × ${esc(e.r)} · rest ${Math.floor(restOf(w,e)/60)}:${pad(restOf(w,e)%60)}</div></div>${exFig(e.n)}<button class="small" data-act="swap" data-i="${i}">Swap</button></div>`;
  // The program note stays on one line; tap it to read the rest.
  {const nt=exNote(w,e),k=liftKey(e.n),op=S.noteOpen&&S.noteOpen[k];if(nt)h+=`<div class="exnote muted ${op?'open':''}" data-act="notetog" data-k="${esc(k)}" role="button" tabindex="0" aria-expanded="${op?'true':'false'}">${esc(nt)}</div>`}
  if(S.swap===i){const {mine,more}=swapChoices(e),pick=S.swapNew?'__new':S.swapPick||mine[0]||more[0];
    h+=`<div class="banner">${swapPicker(e)}<div class="muted swapprev" style="margin-top:8px">${swapPreview(w,i,pick)}</div><div class="row wrap" style="margin-top:8px">${e.ti!=null?`<button class="small" data-act="swapall" data-i="${i}">Always</button>`:''}<button class="small primary" data-act="swapone" data-i="${i}">Today only</button><button class="small" data-act="exdel" data-i="${i}">Remove exercise</button><button class="small link" data-act="swapx">Cancel</button></div></div>`}
  // Last time, then today's target with its reason in a few words ("+1 rep", "+10 lbs"). Off days and stalls get one short line.
  const why=offLight(w,e)||w.off==='light'?offHint(e,tg):hint(last,withJump(e,w.prog),stall),line=!tg||!last||/class="warn"|^Off day/.test(why);
  h+=`<div class="muted" style="margin-top:6px">${last?`Last ${short(last.date)}: ${targetText(last.sets.map(s=>({w:num(s.w)||0,r:num(s.r)})),e.n)}`:'No history yet.'}</div>`
    +(tg?`<div class="target">Today: <b>${targetText(tg,e.n)}</b>${line?'':` <span class="why">${why}</span>`}</div>`:'')
    +(line&&why?`<div class="hint">${why}</div>`:'')
    +(tiredIn(w,e.n)?`<div class="muted" style="margin-top:4px">Tired from ${esc(w.tired[liftKey(e.n)])} earlier: next time’s target stays put.</div>`:'')
    +`${warmLine(w,i,tg)}<div class="setlist">`;
  e.sets.forEach((s,j)=>{
    // The set you're on gets big − / + controls and a wide Done button. The others stay as compact rows you can still edit.
    if(j===now)h+=`<div class="setnow"><div class="setlabel">Set ${j+1} of ${e.sets.length}</div><div class="stps">${stepper(j,'w',s,'lbs',5)}${stepper(j,'r',s,'reps',1)}</div><div class="plates" id="pl${i}" data-j="${j}">${platesLine(w,i,j)}</div><button class="primary big" data-act="setdone" data-i="${i}" data-j="${j}">Done</button></div>`;
    else h+=`<div class="setrow ${s.d?'isdone':''}"><span>${j+1}</span>${inp(j,'w',s)}${inp(j,'r',s)}<button data-act="setdone" data-i="${i}" data-j="${j}">${s.d?'✓':'Done'}</button></div>`});
  return h+`</div><div class="row" style="margin-top:8px"><button class="small" data-act="setadd" data-i="${i}">+ Set</button><button class="small" data-act="setdel" data-i="${i}">− Set</button><button class="small" data-act="rest" data-v="${restOf(w,e)}">Rest timer</button></div></div>`;
}
// True when this exercise entry beats every earlier session of the same lift (same kind: weighted or bodyweight).
function isBest(b,name,date,id){const prev=bestOf(liftHistory(name,date,id).filter(x=>x.bw===b.bw));return !!prev&&b.v>prev.v+0.01}
// How long a finished workout took, or null (never finished, or left open for hours).
function minutesOf(w){const m=w.t0&&w.t1&&w.t1>w.t0?Math.round((w.t1-w.t0)/6e4):0;return m>0&&m<300?m:null}
function summary(w,id){
  const vol=volumeOf(w),prs=[];
  for(const e of w.ex){const b=bestSet(e);if(b&&isBest(b,e.n,w.date,id))prs.push(`${e.n} ${b.top}`)}
  // Compared on the lifts done both times, so a skipped exercise or a swap doesn't read as a big drop.
  const prev=Object.entries(S.workouts).filter(([oid,o])=>oid!==id&&o.prog===w.prog&&o.date<w.date&&trained(o)).sort((a,b)=>b[1].date.localeCompare(a[1].date))[0];
  const both=o=>({ex:(o.ex||[]).filter(e=>setsDone(e).length&&(o===w?prev[1]:w).ex.some(x=>sameLift(x.n,e.n)&&setsDone(x).length))});
  const pv=prev?volumeOf(both(prev[1])):0,dv=pv?Math.round((volumeOf(both(w))/pv-1)*100):null;
  const mins=minutesOf(w);
  return `<div class="banner"><b>Workout finished ✓</b><div>Total volume: ${fmt(vol)} lbs${dv!=null?` (${dv>=0?'+':''}${dv}% vs ${short(prev[1].date)} on the same lifts)`:''}${mins?` · ${mins} min`:''}</div>${prs.length?`<div class="good">New bests: ${prs.map(esc).join(', ')}</div>`:''}</div>`;
}

// Weigh-ins and their 7-day average for the last `days` days.
function weightSeries(days=90){
  const end=today(),start=addDays(end,1-days),dots=[],avgp=[];
  for(let i=0;i<days;i++){const k=addDays(start,i),w=num(S.days[k]&&S.days[k].weight);if(w)dots.push([i,w]);
    const win=[];for(let j=0;j<7;j++){const v=num(S.days[addDays(k,-j)]&&S.days[addDays(k,-j)].weight);if(v)win.push(v)}if(win.length>=3&&w)avgp.push([i,avg(win)])}
  return {dots,avgp,start,end};
}
function win(endKey,n,f){const out=[];for(let i=0;i<n;i++){const d=S.days[addDays(endKey,-i)];if(!d)continue;const v=f(d);if(v!=null&&!isNaN(v))out.push(v)}return out}
// Calories added to (or taken off) maintenance for each goal. Used by the intake and when switching phase.
const GOAL_ADJ={bulk:250,cut:-400,maintain:0};
// Day-to-day weight swings (water, food, salt) are about 0.5% of body weight, so one week against the week before
// mostly measures noise. The trend is a straight line fitted through the weigh-ins of the last 4 weeks (or since the
// last calorie change, so the change gets a fair test). It needs 8+ weigh-ins over 2+ weeks.
// Returns {b: lbs/week, se, n, days, from: the day of its first weigh-in} or null.
const TREND_DAYS=28;
function trendFit(end,stop=end){
  const ch=cfg().calAdjOn||cfg().calAdj,start=ch&&ch>addDays(end,-TREND_DAYS)&&ch<=end?addDays(ch,1):addDays(end,-(TREND_DAYS-1)),pts=[];
  for(let k=start;k<=stop;k=addDays(k,1)){const v=num(S.days[k]&&S.days[k].weight);if(v)pts.push([daysBetween(start,k)/7,v])}
  if(pts.length<8||(pts[pts.length-1][0]-pts[0][0])*7<14)return null;
  const mx=avg(pts.map(p=>p[0])),my=avg(pts.map(p=>p[1]));let sxy=0,sxx=0;for(const [x,y] of pts){sxy+=(x-mx)*(y-my);sxx+=(x-mx)**2}
  const b=sxy/sxx,a0=my-b*mx,res=pts.reduce((t,[x,y])=>t+(y-a0-b*x)**2,0);
  return {b,from:addDays(start,Math.round(pts[0][0]*7)),se:Math.sqrt(res/(pts.length-2)/sxx),n:pts.length,days:Math.round((pts[pts.length-1][0]-pts[0][0])*7)};
}
// What you burn in a day, measured from your own log: the calories you ate on average, minus what your weight trend says
// was stored (or plus what came off). A pound is about 3,500 cal, so 1 lb a week is 500 a day. Uses the same days as the
// trend, up to yesterday. A day under DAY_MIN looks half logged and is left out. If you log a bit low the result reads a bit low
// too, so it still fits a target you log against. Returns {cal, err} (± 2 standard errors of the trend), or null when
// under 70% of the days (or under 14) have food, or the trend is too noisy to say (over ±300).
const CAL_LB=3500,DAY_MIN=800;
function dailyBurn(end){
  const f=trendFit(end);if(!f)return null;
  const ate=[];let n=0;for(let k=f.from;k<end;k=addDays(k,1)){n++;const c=foodTotals(S.days[k]||{}).c;if(c>=DAY_MIN)ate.push(c)}
  const r50=v=>Math.round(v/50)*50,err=2*f.se*CAL_LB/7;
  if(ate.length<14||ate.length<n*0.7||err>300)return null;
  return {cal:r50(avg(ate)-f.b*CAL_LB/7),err:Math.max(50,r50(err))};
}
// The trend against the goal's weekly range. A calorie change is only suggested when the trend is clearly outside the
// range (by 1.5 standard errors), and the trend without the last 4 days says the same, so a few salty or heavy-carb days
// at the end don't move your calories. In a simulation with realistic daily swings (and ±2.5 lb water spikes) this almost
// never pointed the wrong way; comparing one week with the next did about 1 time in 5.
// Returns {A,B,ch,ok,text,adj}: A and B are the 7-day averages (shown), ch the trend in lbs/week, adj +150, −150 or 0.
const TREND_K=1.5;
function trendBand(g,A){return g==='cut'?[-A*0.01,-A*0.005]:g==='maintain'?[-0.25,0.25]:[0.25,0.5]}
function weightTrend(end){
  const wv=d=>num(d.weight),a=win(end,7,wv),b=win(addDays(end,-7),7,wv),A=avg(a),B=avg(b),g=goalOf();
  const o={A,B,ch:null,ok:null,adj:0,text:'Weigh in 3+ mornings a week (after the bathroom, before eating) to see a trend.'};
  const f=trendFit(end);
  if(!f){const ch=cfg().calAdjOn||cfg().calAdj;if(a.length>=3)o.text=ch&&ch>addDays(end,-14)?'Calories changed recently. The trend shows after 2 weeks of weigh-ins.':'Keep weighing in. The trend shows after 2 weeks of weigh-ins.';return o}
  const [lo,hi]=trendBand(g,A||f.b),r=f.b,lw=v=>`${r1(Math.abs(v))} lbs/wk`,over=`over ${Math.round(f.days/7)>=2?Math.round(f.days/7)+' weeks':f.days+' days'}`;
  const f2=trendFit(end,addDays(end,-4)),out=x=>!x?0:x.b+TREND_K*x.se<lo?-1:x.b-TREND_K*x.se>hi?1:0,side=out(f)===out(f2)?out(f):0;
  const below=side<0,above=side>0,say=(ok,text,adj=0)=>Object.assign(o,{ch:r,ok,text,adj});
  const aim=g==='cut'?`aim ${r1(-hi)}–${r1(-lo)} lbs/wk`:g==='maintain'?'aim to hold steady':'aim 0.25–0.5';
  const verb=r>=0?'Gaining':'Losing',now=`${verb} ${lw(r)} ${over}`;
  if(g==='cut'){
    if(below)return say(false,`${now}: faster than ${r1(-lo)} lbs/wk risks muscle. Eat about 150 cal more.`,150);
    if(above)return say(false,`${now} (${aim}). Eat about 150 cal less.`,-150)}
  else if(g==='maintain'){
    if(above)return say(false,`${now}. Eat about 150 cal less.`,-150);
    if(below)return say(false,`${now}. Eat about 150 cal more.`,150)}
  else{
    if(below)return say(false,`${now} (${aim}). Add about 150 cal.`,150);
    if(above)return say(false,`${now}: too fast, more of it is fat. Cut about 150 cal.`,-150)}
  if(r>=lo&&r<=hi)return say(true,`${now}. On track.`);
  return say(null,`${now} (${aim}). Too close to call with normal day-to-day swings, so keep going.`);
}
const trendText=tr=>tr.ok==null?tr.text:`<span class="${tr.ok?'good':'warn'}">${tr.text}</span>`;
// After a change the button turns into a note until next Sunday, and the trend starts over from the change (trendFit),
// so the next suggestion comes after 2+ weeks of weigh-ins on the new target.
function calButton(adj){
  if(!adj)return '';
  if(cfg().calAdj===weekStart(today()))return '<div class="muted">Calorie target changed this week ✓ The trend starts fresh from the change.</div>';
  return `<button class="small" data-act="adjcal" data-v="${adj}">${adj>0?'Raise':'Lower'} target to ${fmt(T().cal+adj)}</button>`;
}
// A program day's superset letters that only one exercise still has are removed, and that exercise rests at least 1:30.
function soloSS(ex){for(const e of ex)if(e.ss&&ex.filter(x=>x.ss===e.ss).length<2){delete e.ss;e.rest=Math.max(num(e.rest)||90,90)}}
// Swap exercise i of workout w for lift n, today only or for good (always). A lift that's in the program brings its own
// sets, reps, rest, jump and note; a new lift keeps the slot's. When the swapped-in lift is normally on another day, the
// planned lift trades places with it there (this week's workout for today only, the program for always), so both still
// get done. Returns the toast to show, or ''. Changes w and, when needed, settings; the caller saves w. dry: change w
// only, never settings (used by swapPreview).
function swapTo(w,i,n,always,dry){
  const ex=w.ex[i],slot=ex.ti!=null&&dayOf(w.prog)?dayOf(w.prog).ex[ex.ti]:null,tag=wid(w.date,w.prog)+':'+(ex.ti!=null?ex.ti:'x'+i);
  let s=null;const set=()=>s||(s=clone(cfg()));
  // A new swap on the same slot replaces its earlier trade. Trades for days already gone are dropped.
  if(cfg().trades){set();for(const k of Object.keys(s.trades)){s.trades[k]=s.trades[k].filter(t=>t.tag!==tag&&k.slice(0,10)>=today());if(!s.trades[k].length)delete s.trades[k]}
    if(!Object.keys(s.trades).length)delete s.trades}
  const trade=slot&&!sameLift(slot.n,n)?tradeDay(n,slot.n,w,always):null;
  const src=trade?trade.e:progEx(n,w.prog),own=src?clone(src):slot?Object.assign(clone(slot),{note:'',inc:undefined}):null;
  // A rest taken from a superset is short because the partner lift fills it. Out of the superset, rest at least 1:30.
  if(own&&own.ss)own.rest=Math.max(num(own.rest)||90,90);
  let msg='';
  if(always&&ex.ti!=null){set();const days=s.program&&s.program.days,pe=days&&days[w.prog]&&days[w.prog].ex[ex.ti];
    if(pe){const was=clone(pe);pe.n=n;delete pe.note;if(src){pe.s=own.s;pe.r=own.r;pe.rest=own.rest;if(own.note)pe.note=own.note;if(own.inc)pe.inc=own.inc;else delete pe.inc}
      if(pe.ss){delete pe.ss;pe.rest=Math.max(num(pe.rest)||90,90)}if(trade){delete was.ss;days[trade.prog].ex[trade.i]=was;soloSS(days[trade.prog].ex);msg=`${was.n} moved to ${titleOf(trade.prog)}`}
      soloSS(days[w.prog].ex)}}
  else if(trade){set();s.trades=s.trades||{};const k=wid(trade.date,trade.prog),to={n:slot.n,s:slot.s,r:slot.r,rest:slot.rest};if(slot.note)to.note=slot.note;if(slot.inc)to.inc=slot.inc;
    (s.trades[k]=s.trades[k]||[]).push({tag,from:n,to});
    msg=`${slot.n} moved to ${parseKey(trade.date).toLocaleDateString('en-US',{weekday:'long'})}'s ${titleOf(trade.prog)}`}
  if(s&&!dry)putSettings(s);
  // A superset was paired for the lift that was planned, so a swap turns its group off for today (each lift then rests
  // at least 2:00, like tapping the badge). Swapping back to the planned lift turns it on again.
  if(ex.ss){const off=new Set(w.ssOff||[]);if(slot&&sameLift(slot.n,n))off.delete(ex.ss);else off.add(ex.ss);w.ssOff=[...off];if(!w.ssOff.length)delete w.ssOff}
  const out=ex.n;ex.n=n;ex.note='';delete ex.inc;
  if(own){ex.r=own.r;ex.rest=own.rest;ex.note=own.note||'';if(num(own.inc)>0)ex.inc=num(own.inc);
    const want=Math.max(1,num(own.s)||ex.sets.length),done=ex.sets.filter(x=>x.d).length;ex.s=want;
    while(ex.sets.length<want)ex.sets.push({w:'',r:'',d:false});
    while(ex.sets.length>Math.max(want,done)&&!ex.sets[ex.sets.length-1].d)ex.sets.pop()}
  // If the swapped-in lift is also later in today's workout and not started, that copy becomes another lift for the same
  // muscle that isn't in today's workout (one you've done and that isn't on another day first), so no slot is lost.
  const j=w.ex.findIndex((x,k)=>k>i&&sameLift(x.n,n)&&!x.sets.some(st=>st.d));
  if(j>=0){const c=w.ex[j],{mine,more}=swapChoices(c),inProg=x=>planHas(x);
    const near=(a,b)=>sameLift(a,b)||liftCore(a)===liftCore(b),skip=x=>near(x,out)||(slot&&near(x,slot.n))||w.ex.some(y=>near(y.n,x));
    const alt=[...mine.filter(x=>!inProg(x)),...more,...mine.filter(inProg)].find(x=>!skip(x));
    if(alt){const pe=progEx(alt,w.prog);c.n=alt;c.note=pe&&pe.note||'';delete c.inc;if(pe){c.r=pe.r;c.rest=pe.ss?Math.max(num(pe.rest)||90,90):pe.rest;if(num(pe.inc)>0)c.inc=num(pe.inc)}
      if(c.ss){w.ssOff=[...new Set([...(w.ssOff||[]),c.ss])]}
      msg=(msg?msg+'. ':'')+`${n} was already later today, so that one is now ${alt}`}}
  return msg;
}
// What a swap to lift n would do, in one line, shown above the buttons before you choose: the sets, reps and rest you'd
// get, the superset it turns off, and what moves where. Works on copies, so nothing changes until you tap a button.
function swapPreview(w,i,n){
  if(!n||n==='__new')return 'A new lift keeps this slot’s sets, reps and rest.';
  const now=(t)=>String(t).replace(/ moved to /g,' moves to ').replace(/ was already later today, so that one is now /g,' is also later today, so that one becomes ');
  const a=clone(w),m1=swapTo(a,i,n,false,true),e=a.ex[i],ss=w.ex[i].ss,r=restOf(a,e);
  const parts=[`${e.sets.length} × ${e.r}, rest ${Math.floor(r/60)}:${pad(r%60)}`];
  if(ss&&(a.ssOff||[]).includes(ss)&&!(w.ssOff||[]).includes(ss))parts.push(`Superset ${ss} off today`);
  if(m1)parts.push(now(m1));
  let h=`<b>Today only:</b> ${esc(parts.join('. '))}.`;
  if(w.ex[i].ti!=null){const b=clone(w),tr=now(swapTo(b,i,n,true,true));
    h+=`<br><b>Always:</b> ${esc(n+' takes this spot in your program'+(tr?'. '+tr:''))}.`}
  return h;
}
