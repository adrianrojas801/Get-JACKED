"use strict";
// Coaching toward the goal physique: missed workouts, what the last 4 weeks say to fix first, each body part and tape
// measurement against its goal, the phases ahead, and lift milestones.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- missed workouts ----------
// Sets a session has for the focus muscles (main muscles count a full set, helpers half): what missing it costs.
function focusSets(k){
  const f=focusList();if(!f.length)return 0;
  return (dayOf(k)||{ex:[]}).ex.reduce((a,e)=>{const m=musFor(e.n);return m?a+(m.p.some(x=>f.includes(x))?num(e.s)||0:m.s.some(x=>f.includes(x))?(num(e.s)||0)/2:0):a},0);
}
// How often each planned session got done from `from` up to `end` (not counting `end`): [{k, did, plan}], in weekly order.
function sessionRate(from,end){
  const did={},plan={};
  for(let d=from;d<end;d=addDays(d,1)){const k=weekdayOn(d);if(k!=='rest')plan[k]=(plan[k]||0)+1}
  for(const [,w] of workoutIndex().list)if(w.date>=from&&w.date<end&&trained(w))did[w.prog]=(did[w.prog]||0)+1;
  return [...new Set(weekKeys())].map(k=>({k,did:did[k]||0,plan:plan[k]||0}));
}
// Sessions whose turn went past in the last 7 days without getting done, and that aren't today's: the ones that matter
// most for the focus muscles first. Empty in the first week, and after a week with nothing at all (that's a break).
function missedLately(){
  const td=today(),from=addDays(td,-7);if(startDay()>from)return [];
  const rate=sessionRate(from,td);if(!rate.some(x=>x.did))return [];
  if(flowOn()){const did=[...trainedDates()].filter(d=>d>=from&&d<td).length;return did<weekKeys().length?[lineOn(td)[0]].filter(Boolean):[]}
  const now=weekdayOn(td);
  return rate.filter(x=>x.did<x.plan&&x.k!==now).sort((a,b)=>focusSets(b.k)-focusSets(a.k)).map(x=>x.k);
}
// The line there would be today if carry-over were on, for offering it.
const lineIf=()=>lineFrom(today(),today());
// On Today. A rest day with a missed session: offer it. A training day right after a miss, without carry-over: offer to
// turn that on. Nothing once you've trained or picked a session yourself, or after 4 training days in a row.
function behindCard(){
  const td=today(),tr=trainedDates(),skip=cfg().skipSug||{};
  if(tr.has(td)||(LS.get(lsKey('wp'))||{})[td])return '';
  const miss=missedLately();if(!miss.length)return '';
  const box=(title,text,btns)=>coachOpen(title,'id="behind"')+`<p>${text}</p><div class="row wrap">${btns}</div></div>`;
  if(schedOn(td)==='rest'){
    if(skip.makeup===td||[1,2,3,4].every(i=>tr.has(addDays(td,-i))))return '';
    const k=miss[0],n=focusSets(k);
    return box(`Make up ${esc(stageName(titleOf(k))[0])} today?`,`Today is a rest day, and ${flowOn()?'it’s next in line':'you missed it this week'}.${n>=6?` It has ${r1(n)} sets for your focus muscles.`:''}`,
      `<button class="small primary" data-act="makeup" data-k="${esc(k)}">Do it today</button><button class="small" data-act="makeupx">Rest today</button>`);
  }
  if(flowOn()||skip.flow===weekStart(td))return '';
  const late=[1,2].map(i=>addDays(td,-i)).find(d=>weekdayOn(d)!=='rest'&&!tr.has(d)&&miss.includes(weekdayOn(d)));if(!late)return '';
  const nx=lineIf()[0];
  return box(`${esc(stageName(titleOf(weekdayOn(late)))[0])} was missed`,`Turn on carry-over and a missed workout waits for your next training day instead of being skipped.${nx&&nx!==schedOn(td)?` Today becomes ${esc(titleOf(nx))}.`:''}`,
    '<button class="small primary" data-act="flowon">Carry them over</button><button class="small" data-act="sugskip" data-id="flow">Not now</button>');
}
// The suggestion behind it, for Plan and the check-in: a session that got done 60% of the time or less in the last 4 weeks.
function flowIdea(){
  if(flowOn()||new Set(weekKeys()).size<2)return null;
  const td=today(),from=addDays(td,-28);if(startDay()>from)return null;
  const worst=sessionRate(from,td).filter(x=>x.plan>=3&&x.did<=x.plan*0.6).sort((a,b)=>a.did/a.plan-b.did/b.plan||focusSets(b.k)-focusSets(a.k))[0];
  if(!worst||!sessionRate(from,td).some(x=>x.did>worst.did))return null;
  return {id:'flow',text:'Carry missed workouts over',why:`${titleOf(worst.k)} got done ${worst.did} of the last ${worst.plan} times it was planned. With this on, a missed workout waits for your next training day instead of being skipped.`,apply:s=>{s.flow=today()}};
}
// The switch under the weekly split, with what's next in line when it's on.
function flowRow(){
  const td=today(),on=!!flowOn(),line=on?lineOn(trainedDates().has(td)?addDays(td,1):td):[];
  return `<label class="check" style="margin-top:18px"><input type="checkbox" data-flow="1" ${on?'checked':''}> Carry missed workouts over</label>
    <div class="muted" style="margin-top:6px">${on?`The table sets your training days and the order. Next in line: ${esc(andList(line.slice(0,3).map(titleOf)))}.`:'A missed workout waits for your next training day instead of being skipped.'}</div>`;
}

// Text out of a bit of HTML, for the copied summary.
const plain=h=>{const d=document.createElement('div');d.innerHTML=h;return d.textContent};

// ---------- what to fix first ----------
// The last 4 weeks (or since you started, once that's 2 weeks) against the plan: workouts, calories, protein and sleep.
// Each one: {k, name, now (the numbers), pct (for the line), ok, cost (how much it holds you back, for picking one), fix}.
// The order comes from what research says matters for growth: enough work and enough food first, then protein, then sleep.
const COACH_DAYS=28,DONE_OK=0.85,SLEEP_OK=7,PRO_FLOOR=0.7;   // PRO_FLOOR: g per lb a day, about where gains level off
function levers(){
  const td=today(),a=addDays(td,-COACH_DAYS),first=startDay(),from=first>a?first:a;if(daysBetween(from,td)<14)return [];
  const out=[],t=T(),g=goalOf(),rate=sessionRate(from,td),plan=rate.reduce((s,x)=>s+x.plan,0),did=Math.min(plan,[...trainedDates()].filter(d=>d>=from&&d<td).length);
  if(plan){
    const worst=rate.filter(x=>x.plan).sort((x,y)=>x.did/x.plan-y.did/y.plan||focusSets(y.k)-focusSets(x.k))[0],most=worst&&worst.did<worst.plan*0.75?` ${esc(titleOf(worst.k))} got done ${worst.did} of ${worst.plan} times.`:'';
    out.push({k:'train',name:'Workouts',now:`${did} of ${plan}`,pct:did/plan,ok:did/plan>=DONE_OK,cost:(1-did/plan)*1.5,
      fix:`Get your workouts in.${most}`});
  }
  const tr=weightTrend(td),ch=cfg().calAdjOn,food=intake(ch&&ch>from&&ch<td?addDays(ch,1):from,td);
  if(food){
    // Eating off target only holds you back if your weight isn't doing what it should (you may just log a bit low).
    const off=tr.ok===true?0:g==='bulk'?-food.gap:g==='cut'?food.gap:Math.abs(food.gap),n=Math.round(Math.abs(food.gap)/50)*50;
    out.push({k:'cal',name:'Calories',now:`${fmt(food.cal)} of ${fmt(t.cal)}`,pct:food.cal/t.cal,ok:off<EAT_GAP,cost:off/t.cal*2.5,
      fix:food.gap<0?`Eat about ${fmt(n)} more a day.${oneMore('c',n)}`:`Eat about ${fmt(n)} less a day. Drinks, sauces and snacks go first.`});
    const floor=(tr.A||num((cfg().profile||{}).weight)||t.goal)*PRO_FLOOR,miss=Math.round((t.pro-food.pro)/5)*5;
    out.push({k:'pro',name:'Protein',now:`${food.pro} of ${t.pro} g`,pct:food.pro/t.pro,ok:food.pro>=t.pro*0.9,cost:food.pro<floor?0.3+(1-food.pro/floor):(1-food.pro/t.pro)*0.8,
      fix:`Eat about ${miss} g more protein a day.${oneMore('p',miss)}`});
  }else out.push({k:'log',name:'Food logged',now:'too few days',pct:0,ok:false,cost:0.2,fix:'Log your food most days, so the calorie advice fits you.'});
  const sl=[];for(let d=from;d<td;d=addDays(d,1)){const v=num((S.days[d]||{}).sleep);if(v)sl.push(v)}
  if(sl.length>=7){const h=avg(sl);out.push({k:'sleep',name:'Sleep',now:`${r1(h)} h a night`,pct:h/7.5,ok:r1(h)>=SLEEP_OK,cost:(SLEEP_OK-h)/SLEEP_OK*1.5,fix:`Get to bed about ${Math.max(15,Math.round((7.5-h)*60/15)*15)} minutes earlier.`})}
  return out;
}
// "That’s about one Whey shake.": the quick-add food that comes closest to closing a daily gap (f: 'c' calories, 'p' grams).
function oneMore(f,gap){
  const p=presets().filter(x=>(+x[f]||0)>=gap*0.6&&(+x[f]||0)<=gap*1.4).sort((a,b)=>Math.abs((+a[f]||0)-gap)-Math.abs((+b[f]||0)-gap))[0];
  return p?` One ${esc(p.n)} covers it (${fmt(+p[f])} ${f==='c'?'cal':'g'}).`:'';
}
const fixFirst=ls=>ls.filter(x=>!x.ok).sort((a,b)=>b.cost-a.cost)[0]||null;
function fixCard(){
  const ls=levers(),top=fixFirst(ls);if(!top)return '';
  return coachOpen('What to fix first')+`<p style="margin:0 0 4px"><b>${top.fix}</b></p>
    <ul class="mlist levers">${ls.map(x=>`<li class="meter" style="--w:${Math.round(Math.max(0,Math.min(1,x.pct))*100)}%"><span class="grow">${x.name}</span><span class="${x.ok?'':'warn'}">${x.now}</span></li>`).join('')}</ul>
    <div class="muted" style="margin-top:12px">${daysBetween(startDay(),today())>=COACH_DAYS?'The last 4 weeks':'Since you started'}, against your plan.</div>${top.k==='train'&&flowIdea()?'<button class="small primary" data-act="flowon" style="margin-top:12px">Carry missed workouts over</button>':''}</div>`;
}

// ---------- goal physique ----------
// Each part of the body: [key, name, muscles].
const AREAS=[['chest','Chest',['uchest','chest']],['shoulders','Shoulders',['sdelt','rdelt']],['arms','Arms',['biceps','triceps']],['back','Back',['lats','uback']],['legs','Legs',['quads','hams','glutes']],['abs','Abs',['abs']]];
// How each part is doing over the last 4 weeks: hard sets a week done and planned (the average of its muscles, or of the focus ones), how much
// its lifts moved against the 4 weeks before, whether it's a focus, and what that adds up to.
const MOVED=1;   // % change in a part's best sets that counts as moving
function areas(){
  const td=today(),first=startDay(),days=Math.min(COACH_DAYS,daysBetween(first,td));if(days<14||!liftNames().length)return [];
  const did=muscleWork(td,days).sets,plan=plannedSets(),f=focusList(),gains=liftNames().map(n=>[(musFor(n)||{p:[]}).p,liftGain(n,td)]).filter(x=>x[1]!=null);
  const out=AREAS.map(([k,name,all])=>{
    // With a focus in this part (say side delts), only the focus muscles are judged, or the rest would hide them.
    const mine=all.filter(m=>f.includes(m)),focus=mine.length>0,ms=focus?mine:all,per=o=>ms.reduce((a,m)=>a+(o[m]||0),0)/ms.length,sets=per(did)/(days/7),want=per(plan),lo=focus?SETS_LO:SETS_MIN;
    const gs=gains.filter(([p])=>p.some(m=>ms.includes(m))).map(x=>x[1]),gain=gs.length?r1(avg(gs)):null;
    const [cls,say]=sets<lo?[focus?'warn':'muted',want>=lo?'missed workouts':focus?'needs more sets in the plan':'few sets in the plan']:gain==null?['muted','too early to tell']:gain>=MOVED?['good','getting stronger']:gain>-MOVED?['muted','holding']:['warn','slipping'];
    return {k,name,sets,want,focus,gain,cls,say};
  }).filter(a=>a.want>0||a.sets>0||a.focus);
  return out.sort((a,b)=>b.focus-a.focus);
}
// Tape goals live in settings.tape ({chest, shoulders, arm, waist} in inches). A starting point for them: about 3.5% on
// chest, shoulders and arm, and the waist within an inch on a bulk; on a cut, 2 inches off the waist and the rest held.
function tapeIdea(f,v){
  const g=goalOf(),q=f==='arm'?4:2;
  return f==='waist'?v+({bulk:1,cut:-2,maintain:0}[g]||0):Math.round(v*(g==='cut'?1:1.035)*q)/q;
}
const in2=v=>+v.toFixed(2);   // tape is read to a quarter inch
const tapeGoals=()=>{const t=cfg().tape;return t&&typeof t==='object'?t:null};
const tapeOf=f=>measDays().filter(d=>num(d[f])).map(d=>({date:d.date,v:num(d[f])}));
function tapeRows(){
  const goals=tapeGoals()||{};
  return MEAS.map(([f,name])=>{const xs=tapeOf(f);if(!xs.length)return '';
    const a=xs[0].v,b=xs[xs.length-1].v,goal=num(goals[f]),ch=in2(b-a),diff=xs.length>1?` <span class="muted">${ch>0?'+':''}${ch}"</span>`:'';
    // On a bulk the waist goal is a limit, not something to grow into.
    const cap=f==='waist'&&goal>=a,pct=!goal||cap?null:goal===a?1:(b-a)/(goal-a);
    const right=goal?cap?`<span class="${b>goal?'warn':''}">${b>goal?'over':'under'} ${goal}"</span>`:(goal>=a?b>=goal:b<=goal)?`<span class="good">${goal}" ✓</span>`:`<span>goal ${goal}"</span>`:'';
    return `<li class="${pct==null?'':'meter'}" ${pct==null?'':`style="--w:${Math.round(Math.max(0,Math.min(1,pct))*100)}%"`}><span class="grow">${name} <b>${b}"</b>${diff}</span>${right}</li>`}).join('');
}
// The whole path in one place: what each part of the body is getting, and the tape against its goals.
function goalCard(){
  const ar=areas(),ds=measDays(),goals=tapeGoals();if(!ar.length&&!ds.length)return '';
  let h=`<div class="card" id="goalcard">${titled('physique','Goal physique',`Body parts look at the last 4 weeks: hard sets a week (the average of that part’s muscles, or of the ones you focus on), and how much your best sets on its lifts moved against the 4 weeks before. The line is sets done against your plan. Tape changes slowly: about every 2 weeks is enough, and half an inch on the arms takes months. The suggested goals are starting points, not promises.`)}`;
  if(ar.length){
    const row=a=>`<li class="meter" style="--w:${Math.round(Math.max(0,Math.min(1,a.want?a.sets/a.want:1))*100)}%"><span class="grow">${a.name}<small class="${a.cls}">${a.say}</small></span><span>${r1(a.sets)}${a.want?` of ${r1(a.want)}`:''} sets${a.gain!=null?`<small class="muted">lifts ${a.gain>0?'+':''}${a.gain}%</small>`:''}</span></li>`;
    h+=`<h3>Sets a week, last 4 weeks</h3><ul class="mlist areas">${ar.map(row).join('')}</ul>`;
  }
  if(ds.length){
    if(S.tapeEdit)h+=`<h3>Tape goals (in)</h3><div class="nums four">${MEAS.map(([f,l])=>{const xs=tapeOf(f),v=num((goals||{})[f])||(xs.length?tapeIdea(f,xs[xs.length-1].v):'');return `<label class="f">${l}<input type="number" inputmode="decimal" step="0.25" id="tg_${f}" value="${v}" placeholder="–"></label>`}).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="small primary" data-act="tapesave">Save goals</button><button class="small" data-act="tapex">Cancel</button></div>`;
    else{
      const sh=tapeOf('shoulders').pop(),wa=tapeOf('waist').pop(),x=(a,b)=>(a/b).toFixed(2);
      h+=`<div class="row between" style="margin-top:26px"><h3>Tape</h3><button class="link" data-act="tapeset">${goals?'Edit goals':'Set goals'}</button></div><ul class="mlist">${tapeRows()}</ul>`;
      if(sh&&wa)h+=`<div class="muted" style="margin-top:10px">Your shoulders are ${x(sh.v,wa.v)} times your waist${goals&&num(goals.shoulders)&&num(goals.waist)?`. At your goals: ${x(num(goals.shoulders),num(goals.waist))}`:''}.</div>`;
      const wn=waistNote();if(wn)h+=`<p style="margin:10px 0 0">${wn}</p>`;
      h+=`<div class="muted" style="margin-top:6px">${measDue()?'A new measurement is due. Log it on Today under Body.':'Next measurement: '+short(addDays(ds[ds.length-1].date,14))+'.'}${ds.length>1?` <button class="link" data-act="tapeall">${S.tapeAll?'Hide the list':'All measurements'}</button>`:''}</div>`;
      if(S.tapeAll&&ds.length>1)h+=`<table class="simple"><tr><th>Date</th>${MEAS.map(m=>`<th>${m[1]}</th>`).join('')}</tr>${ds.slice(-12).reverse().map(d=>`<tr><td>${short(d.date)}</td>${MEAS.map(([f])=>`<td>${num(d[f])??'–'}</td>`).join('')}</tr>`).join('')}</table>`;
    }
  }
  return h+`</div>`;
}
// Waist against weight gained since the first waist measurement: whether a bulk is going on as muscle. It needs 2 lbs
// gained to say anything, and half an inch to warn, because a tape is easily a quarter inch off.
function waistNote(){
  const xs=tapeOf('waist');if(goalOf()!=='bulk'||xs.length<2)return '';
  const f=xs[0],l=xs[xs.length-1],dw=l.v-f.v,wv=d=>num(d.weight),a=win(f.date,7,wv),b=win(l.date,7,wv);if(!a.length||!b.length)return '';
  const dWt=avg(b)-avg(a);if(dWt<2)return '';
  return dw>=0.5&&dw/dWt>0.125?`<span class="warn">Waist is up ${in2(dw)}" for ${r1(dWt)} lbs gained, which is faster than ideal. Pull calories back a bit.</span>`:`<span class="good">Waist ${dw>=0?'+':''}${in2(dw)}" for ${r1(dWt)} lbs gained. That’s a clean bulk.</span>`;
}

// ---------- the road ahead ----------
// The phases from here, with rough dates: this one to its goal weight (at your current pace if that's in range, else at
// the pace the goal asks for), then what usually comes next. Dates are ranges on purpose.
function road(){
  const g=goalOf(),t=T(),tr=weightTrend(today()),A=tr.A;if(!A||g==='maintain')return [];
  const [lo,hi]=trendBand(g,A).map(Math.abs).sort((a,b)=>a-b),gap=Math.abs(t.goal-A),there=g==='bulk'?A>=t.goal:A<=t.goal;
  // "Feb to Apr 2027": the year only when it isn't this one.
  const mon=k=>parseKey(k).toLocaleDateString(undefined,{month:'short'}),yr=k=>k.slice(0,4)===today().slice(0,4)?'':' '+k.slice(0,4),at=w=>addDays(today(),Math.round(w*7));
  const span=(a,b)=>a.slice(0,7)===b.slice(0,7)?mon(a)+yr(a):`${mon(a)}${a.slice(0,4)===b.slice(0,4)?'':yr(a)} to ${mon(b)}${yr(b)}`;
  const on=tr.ch!=null&&Math.abs(tr.ch)>=lo*0.8&&Math.abs(tr.ch)<=hi*1.2&&(g==='bulk')===(tr.ch>0),w1=there?0:on?gap/Math.abs(tr.ch):gap/hi,w2=there?0:on?w1*1.15:gap/lo,out=[];
  out.push([g==='bulk'?`Lean bulk to ${t.goal} lbs`:`Cut to ${t.goal} lbs`,there?'You’re there':`${span(at(w1),at(w2))}, ${on?'at your current pace':g==='bulk'?`at ${lo}–${hi} lb a week`:`at ${r1(lo)}–${r1(hi)} lbs a week`}`]);
  if(g==='bulk'){const m=Math.round(t.goal*0.95);
    out.push([`Mini-cut to about ${m} lbs`,`6 to 8 weeks, ${span(at(w1+6),at(w2+8))}. Shows the muscle and makes room for the next bulk`],isLegacy()&&t.goal<175?['Lean bulk to about 175 lbs','Your long-term target, as lean as you are now or leaner']:[`Lean bulk again, past ${t.goal} lbs`,'Leaner than this time at the same weight'])}
  else out.push(['Hold the new weight','2 to 4 weeks at maintenance'],['Lean bulk','Add muscle from a leaner start']);
  return out;
}
function roadCard(){
  const r=road();if(!r.length)return '';
  return `<div class="card">${titled('road','The road ahead','Rough dates, worked out from your weight and the pace your goal asks for. They move as your weight does. The mini-cut is common coaching practice, not a tested plan. When you reach the goal weight, the app offers the next phase and sets its targets.')}
    <ol class="road">${r.map(([a,b],i)=>`<li class="${i?'':'now'}"><b>${a}</b><span class="muted">${b}.</span></li>`).join('')}</ol></div>`;
}

// ---------- lift milestones ----------
// The next number worth chasing on a lift: the owner's own goal for it until it's reached, else about 5% over the best
// estimated 1-rep max, at the top of the rep range (at most 10 reps), rounded up to a weight that exists. {w, r, pct}.
const LIFT_GOALS={'Smith bench press':[225,8]};
function milestone(n){
  const b=bestOf(liftHistory(n)),ex=progEx(n);if(!b||b.bw||!ex)return null;
  const r=Math.min(10,repRange(ex)[1]),own=isLegacy()&&LIFT_GOALS[n],j=jumpFor(ex,b.v),to=(w,r)=>({w,r,pct:Math.min(99,Math.floor(b.v/e1rm(w,r)*100))});
  if(own&&e1rm(own[0],own[1])>b.v+0.01)return to(own[0],own[1]);
  return to(Math.ceil(b.v*1.05/(1+r/30)/j)*j,r);
}
