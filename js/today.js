"use strict";
// The Today tab: food logging, the food sheet, and photo food estimates.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- views ----------
function foodTotals(d){let c=0,p=0;for(const f of d.food||[]){c+=(f.c||0)*(f.q||1);p+=(f.p||0)*(f.q||1)}return {c,p}}
function bar(v,t){const pct=Math.min(100,Math.round(v/t*100));return `<div class="bar ${v>=t?'done':''}"><div style="width:${pct}%"></div></div>`}

// ---------- food log ----------
const foodKey=f=>f.n+'|'+(+f.c||0)+'|'+(+f.p||0);
const sameFood=(f,p)=>f.n===p.n&&f.c===(+p.c||0)&&f.p===(+p.p||0);
// Adds q of a food to a day (bumps the count if it's already there). Every way of logging food goes through here.
// A new entry also notes the hour (h) when it's logged on the day itself, so topFoods() can learn what you eat when.
function addFood(d,p,q=1){const n=String(p.n).trim(),x={n,c:+p.c||0,p:+p.p||0};const ex=d.food.find(f=>sameFood(f,x));if(ex)ex.q=(ex.q||1)+q;else{const h=p.h!=null?p.h:(d.date===today()?new Date().getHours():null);d.food.push(Object.assign(x,{q},h!=null?{h}:{}))}return d}
// Foods logged in the last 3 weeks that aren't quick-add buttons yet, newest first.
function recentFoods(k){
  const ps=presets(),out=[];
  for(let i=1;i<=21&&out.length<8;i++)for(const f of (S.days[addDays(k,-i)]||{}).food||[])
    if(out.length<8&&!ps.some(p=>sameFood(f,p))&&!out.some(o=>sameFood(f,o)))out.push({n:f.n,c:f.c,p:f.p});
  return out;
}
// One quick-add food that closes the most of the protein gap without blowing the calories left. On a bulk, once protein
// is there but calories aren't, the one that fills most of what's left.
function foodIdea(d,t){
  const tot=foodTotals(d),gap=t.pro-tot.p,left=t.cal-tot.c;
  if(gap<15){
    if(goalOf()!=='bulk'||left<250)return '';
    const p=presets().filter(p=>p.c>=150&&p.c<=left+100).sort((a,b)=>b.c-a.c)[0];
    return p?`<div class="muted" style="margin-top:4px">You still need the calories to grow. Try ${esc(p.n)}: ${fmt(p.c)} cal.</div>`:'';
  }
  const fits=presets().filter(p=>p.p>=8&&p.c<=Math.max(left,0)+200);if(!fits.length)return '';
  const pick=fits.sort((a,b)=>Math.min(b.p,gap)-Math.min(a.p,gap)||a.c-b.c)[0];
  return `<div class="muted" style="margin-top:4px">Try ${esc(pick.n)}: +${fmt(Math.min(pick.p,gap))} g for ${fmt(pick.c)} cal.</div>`;
}
function pq(d,p){return ((d.food||[]).find(f=>sameFood(f,p))||{}).q||0}
function foodSum(d,t){const tot=foodTotals(d);return `<div class="fsum"><div class="muted">${tot.p>=t.pro?'<span class="good">Protein hit ✓</span>':`${fmt(t.pro-tot.p)} g protein to go`} · ${tot.c>=t.cal?'calories hit':fmt(t.cal-tot.c)+' cal left'}</div>${S.dk===today()?foodIdea(d,t):''}</div>`}
// The log shows the 3 most recent foods; Show all opens the rest (per day, for this visit). Short logs show in full.
const LOG_SHOW=3;
function foodLog(d){
  const food=d.food||[];if(!food.length)return '<div id="flog"></div>';
  const open=S.logOpen===S.dk||food.length<=LOG_SHOW+1,from=open?0:food.length-LOG_SHOW;
  const row=(f,i)=>S.fedit&&S.fedit.k===S.dk&&S.fedit.i===i?foodEditor(f,i)
    :`<li data-fn="${esc(f.n)}"><button class="fline grow" data-act="fedit" data-i="${i}">${esc(f.n)}${(f.q||1)!==1?` <b>×${f.q}</b>`:''}<div class="muted">${fmt(f.c*(f.q||1))} cal · ${r1(f.p*(f.q||1))} g</div></button><button class="small icon" data-act="fq" data-i="${i}" data-v="-1" aria-label="One less ${esc(f.n)}">${ico('minus')}</button><button class="small icon" data-act="fq" data-i="${i}" data-v="1" aria-label="One more ${esc(f.n)}">${ico('plus')}</button></li>`;
  return `<div id="flog"><div class="row between"><h3>Logged · ${food.length}</h3>${food.length>LOG_SHOW+1?`<button class="link" data-act="logall" aria-expanded="${open}">${open?'Show less':`Show all ${food.length}`}</button>`:''}</div>`
    +`<ul class="list">${food.map((f,i)=>i>=from?row(f,i):'').join('')}</ul></div>`;
}
// Tap a logged food to fix it: the name, calories and protein for one, and how many (halves and quarters too, like ½ a
// burrito). Save merges it into an identical entry if there is one; 0 removes it. Both have Undo.
function foodEditor(f,i){
  return `<li class="fedit" data-fn="${esc(f.n)}"><div class="grow"><input id="fe_n" maxlength="60" value="${esc(f.n)}" aria-label="Food name">
    <div class="row fe3"><label class="f">Calories (each)<input id="fe_c" type="number" inputmode="numeric" value="${f.c}"></label><label class="f">Protein g (each)<input id="fe_p" type="number" inputmode="decimal" step="0.1" value="${f.p}"></label><label class="f">How many<input id="fe_q" type="number" inputmode="decimal" step="0.5" min="0" value="${f.q||1}"></label></div>
    <div class="row" style="margin-top:8px"><button class="small primary" data-act="fesave" data-i="${i}">Save</button><button class="small" data-act="fedel" data-i="${i}">Remove</button><button class="small link" data-act="fex">Cancel</button></div></div></li>`;
}
// Save the food editor: q is rounded to quarters; 0 or less removes the food.
function saveFoodEdit(k,i){
  const before=dayDoc(k),d=dayDoc(k),f=d.food[i];S.fedit=null;if(!f)return;
  const n=String($('#fe_n').value||'').trim().slice(0,60)||f.n,c=Math.max(0,Math.round(+$('#fe_c').value||0)),p=Math.max(0,r1(+$('#fe_p').value||0)),q=quarters($('#fe_q').value);
  if(q<=0){d.food.splice(i,1);putDay(k,d);undoDay(k,before,f.n);return}
  Object.assign(f,{n,c,p,q});
  const j=d.food.findIndex((g,x)=>x!==i&&sameFood(g,f));if(j>=0){d.food[j].q=(d.food[j].q||1)+q;d.food.splice(i,1)}
  if(JSON.stringify(d.food)===JSON.stringify(before.food))return;
  putDay(k,d);toast(`Updated ${n}`,()=>putDay(k,before));
}
// The six food buttons on Today. Once you've saved your own quick-add list, those foods always come first (the ones you
// log most, and around this time of day, lead) and foods you log often fill any spots left. Until then the starter
// foods only fill gaps after what you log. Only earlier days count, so the buttons don't move while you're logging.
function topFoods(k,n=6){
  const hr=new Date().getHours(),score=new Map(),key=foodKey;
  for(let i=1;i<=30;i++)for(const f of (S.days[addDays(k,-i)]||{}).food||[]){
    const gap=f.h==null?99:Math.abs(f.h-hr),near=Math.min(gap,24-gap)<=3;
    const e=score.get(key(f))||{f:{n:f.n,c:f.c,p:f.p},s:0};e.s+=(near?3:1)*(i<=7?2:1);score.set(key(f),e)}
  const logged=[...score.values()].sort((x,y)=>y.s-x.s||x.f.n.localeCompare(y.f.n)).map(e=>e.f);
  const quick=presets().map((p,i)=>({f:{n:p.n,c:+p.c||0,p:+p.p||0},s:(score.get(key(p))||{}).s||0,i}));
  if(Array.isArray(cfg().presets))quick.sort((x,y)=>y.s-x.s||x.i-y.i);
  const first=Array.isArray(cfg().presets)?quick.map(e=>e.f):logged,rest=first===logged?quick.map(e=>e.f):logged;
  return first.concat(rest.filter(f=>!first.some(o=>sameFood(o,f)))).slice(0,n);
}
// Foods from your whole log that match the search (S.fq) and don't already have a button in the sheet, newest first.
// Only earlier days count, so the buttons don't move while you're logging.
function foodHits(n=12){
  const q=(S.fq||'').trim().toLowerCase();if(!q)return [];
  const seen=new Set([...presets(),...recentFoods(S.dk)].map(foodKey)),out=[];
  for(const k of Object.keys(S.days).filter(k=>k<S.dk).sort().reverse())for(const f of S.days[k].food||[]){
    if(!String(f.n).toLowerCase().includes(q)||seen.has(foodKey(f)))continue;
    seen.add(foodKey(f));out.push({n:f.n,c:+f.c||0,p:+f.p||0});if(out.length>=n)return out}
  return out;
}
// Runs as you type in Search foods: hides the buttons that don't match and adds matches from your whole log.
function filterFoods(){
  const q=(S.fq||'').trim().toLowerCase(),hist=$('#fhist');if(!hist)return;let any=false;
  app.querySelectorAll('.sheet .fgroup:not(#fhist)').forEach(g=>{let on=false;g.querySelectorAll('.chips button').forEach(b=>{b.hidden=!!q&&!b.dataset.n.includes(q);on=on||!b.hidden});g.hidden=!on;any=any||on});
  const hits=foodHits(),d=dayDoc(S.dk);
  hist.innerHTML=hits.length?`<h3>Logged before</h3><div class="chips">${hits.map((p,i)=>chip('hist',i,p,d)).join('')}</div>`:'';hist.hidden=!hits.length;
  // Nothing matches: the name goes into the box below, ready for its calories.
  const none=!!q&&!any&&!hits.length,msg=$('#fnone'),cn=$('#cn');msg.hidden=!none;
  if(cn&&(!cn.value||cn.dataset.auto)){cn.value=none?S.fq.trim():'';cn.dataset.auto=none?'1':''}
}
// Where each kind of food button gets its list. The click handler and refreshFood both read from here.
const FOOD_SRC={preset:()=>presets(),recent:()=>recentFoods(S.dk),quick:()=>topFoods(S.dk),hist:()=>foodHits()};
// One line per food: its name, a portion in brackets at the end of the name shown smaller ("Rolled oats (15g)", not "Eggs (3)"), the
// numbers, and a plus that becomes how many once it's logged. data-n is what Search foods looks through.
const chip=(act,i,p,d)=>{const q=pq(d,p),m=/^(.*\S)\s*\(([^()]*[a-z][^()]*)\)$/i.exec(p.n);
  return `<button class="${q?'has':''}" data-act="${act}" data-i="${i}" data-n="${esc(String(p.n).toLowerCase())}"><span class="fn"><span>${esc(m?m[1]:p.n)}</span>${m?` <small>${esc(m[2])}</small>`:''}</span> <span class="fm">${fmt(p.c)} cal · ${p.p} g</span> <span class="qn">×${q}</span><span class="addon" aria-hidden="true">${ico('plus')}</span></button>`};
// After a food tap: update the totals, rings, log and button counts in place, without redrawing the screen.
function refreshFood(d,changed){
  if(!$('.fsum')||!$('#flog')){render();return}
  app.querySelectorAll('.fsum').forEach(x=>{x.outerHTML=foodSum(d,T())});$('#flog').outerHTML=foodLog(d);
  // The rings move from where they were to the new total.
  {const hr=$('#hero');if(hr){const was=[...hr.querySelectorAll('.arc')].map(a=>a.style.strokeDashoffset);hr.outerHTML=hero(d,T());
    $('#hero').querySelectorAll('.arc').forEach((a,i)=>{const to=a.style.strokeDashoffset;if(was[i]===to)return;a.style.strokeDashoffset=was[i];a.getBoundingClientRect();a.style.strokeDashoffset=to})}}
  if(changed){const li=[...$('#flog').querySelectorAll('li')].find(l=>l.dataset.fn===changed);if(li)li.classList.add('pop')}
  app.querySelectorAll('.chips button[data-i]').forEach(c=>{const src=FOOD_SRC[c.dataset.act],p=src&&src()[+c.dataset.i];if(!p)return;const q=pq(d,p);c.classList.toggle('has',q>0);const sp=c.querySelector('.qn');if(sp)sp.textContent='×'+q});
}
// Everything you can log about the day, always in the same place. Measurements are every 2 weeks, so they're one small row
// that shows the last numbers in gray, and says how to measure when it's time.
function bodyCard(k,d){
  const fld=(f,l,ph,step='0.1')=>`<label class="f">${l}<input type="number" inputmode="decimal" step="${step}" data-day="${f}" value="${d[f]??''}" placeholder="${ph}"></label>`;
  const before=Object.keys(S.days).filter(x=>x<k).sort(),lastOf=f=>{for(let i=before.length-1;i>=0;i--){const v=num(S.days[before[i]][f]);if(v)return v}return null};
  const lw=lastOf('weight')||(cfg().profile&&cfg().profile.weight),due=k===today()&&measDue(),ds=measDays();
  const when=due?'Due now':k===today()&&ds.length?'Next '+short(addDays(ds[ds.length-1].date,14)):'';
  return `<div class="card"><div class="row between"><h2 style="margin:0">Body</h2><label class="check"><input type="checkbox" data-day="creatine" ${d.creatine?'checked':''}> Creatine</label></div>
    <div class="grid2 nums" style="margin-top:18px">${fld('weight','Weight (lbs)',lw?Number(lw).toFixed(1):'lbs')}${fld('steps','Steps','8000','1')}${fld('sleep','Sleep (hrs)','7.5')}${fld('cardio','Cardio (min)','20','1')}</div>
    <div class="row between measrow"><h3>Measurements (in)</h3>${when?`<span class="muted">${when}</span>`:''}</div>
    <div class="nums four">${MEAS.map(([f,l])=>fld(f,l,lastOf(f)||'–')).join('')}</div>
    ${due?'<div class="muted" style="margin-top:12px">Every 2 weeks. Chest at the nipple line, shoulders at the widest point, arm flexed at its peak, waist at the belly button.</div>':''}</div>`;
}
// ---------- getting set up ----------
// A short checklist on Today for anyone who hasn't done the basics yet. It goes away when they're done, or on Hide.
const firstSteps=()=>[
  ['Log a workout',Object.values(S.workouts).some(trained),'Tap Open workout and log your sets.'],
  ['Weigh in',Object.values(S.days).some(d=>d&&num(d.weight)),'In the morning, before you eat. It goes under Body.'],
  ['Log a day of food',Object.values(S.days).some(d=>d&&(d.food||[]).length),'Tap a food under Food, or Add foods for the full list.'],
  ['Take your starting measurements',measDays().length>0,'At the bottom of Body.']];
function firstStepsCard(){
  if(cfg().welcomed)return '';
  const st=firstSteps(),done=st.filter(x=>x[1]).length;if(done===st.length)return '';
  return coachOpen('Getting set up','id="firststeps"')+`<div class="muted">${done} of ${st.length} done</div>${bar(done,st.length)}
    <ul class="plain ticks" style="margin-top:8px">${st.map(([t,ok,how])=>`<li><span class="${ok?'good':'muted'}">${ok?'✓':'○'}</span> ${ok?`<span class="muted">${t}</span>`:`<b>${t}</b><div class="muted">${how}</div>`}</li>`).join('')}</ul>
    <button class="link" data-act="welcomed">Hide this</button></div>`;
}
// The top of Today: the session, the muscles it's for, and the week. The figure shows whichever side does most of the work.
// On a rest day the figure is at rest too, with nothing lit, and the line says what's next.
function todayStage(k,prog,isToday){
  const rest=prog==='rest',w=rest?null:S.workouts[wid(k,prog)],trainedToday=trainedDates().has(k),ex=w?w.ex:rest?[]:(dayOf(prog)||{ex:[]}).ex;
  let lv=musLevels(ex).lv,line='';
  if(rest){
    const nx=[1,2,3,4,5,6,7].find(i=>schedOn(addDays(k,i))!=='rest');
    line=(isToday?'Walk or 8–10k steps. ':'')+(nx?`Next: ${esc(titleOf(schedOn(addDays(k,nx))))}, ${nx===1&&isToday?'tomorrow':parseKey(addDays(k,nx)).toLocaleDateString(undefined,{weekday:'long'})}.`:'');
  }else{
    const sets=ex.reduce((a,e)=>a+(Array.isArray(e.sets)?e.sets.length:num(e.s)||0),0),n=ex.length;
    if(w&&w.done)line=['Finished',minutesOf(w)?minutesOf(w)+' min':'',volumeOf(w)?fmt(volumeOf(w))+' lbs':''].filter(Boolean).join(' · ');
    else if(wLive(w))line=`${w.ex.reduce((a,e)=>a+e.sets.filter(x=>x.d).length,0)} of ${sets} sets done`;
    else{const mins=usualMinutes(prog,k);line=`${n} lift${n===1?'':'s'} · ${sets} sets${mins?` · about ${mins} min`:''}`}
  }
  const sk=streaks(),plan=plannedPerWeek(),wk=weekStats(weekStart(k)),[name,sub]=stageName(titleOn(k,prog));if(sub)line=`${esc(sub)}<br>${line}`;
  return `<section class="stage night tstage">${stageFig(lv,rest?'whole':'')}
    <div class="daynav"><button data-act="day" data-v="-1" aria-label="Previous day">${ico('prev')}</button><b>${isToday?'Today':nice(k)}</b>${isToday?'':`<button data-act="day" data-v="1" aria-label="Next day">${ico('next')}</button><button class="link" data-act="gotoday">Jump to today</button>`}</div>
    <div class="stagetxt"><h2>${esc(name)}</h2><div class="muted">${line}</div></div>
    ${weekStrip(k)}${rest?'':`<button class="primary big" data-act="startw">${w&&w.done?'See workout':wLive(w)&&trainedToday?'Continue workout':'Open workout'}</button>`}
    <div class="stagefoot">${wk.workouts} of ${plan||'–'} workouts this week${sk.weeks>1?` · ${sk.weeks} weeks in a row on plan`:''}${sk.pro>1?` · protein hit ${sk.pro} days in a row`:''}${isToday?buddyLine():''}</div></section>`;
}
// How long this session usually takes: the middle of its last 5 finished times, to the nearest 5 minutes. Null until there are 2.
function usualMinutes(prog,before){
  const L=workoutIndex().list,ms=[];
  for(let i=L.length-1,end=Math.max(0,L.length-80);i>=end&&ms.length<5;i--){const w=L[i][1],m=w.prog===prog&&w.date<before?minutesOf(w):0;if(m>=10)ms.push(m)}
  ms.sort((a,b)=>a-b);
  return ms.length>1?Math.round(ms[Math.floor(ms.length/2)]/5)*5:null;
}
function viewToday(){
  const k=S.dk,d=dayDoc(k),t=T();
  const isToday=k===today();const prog=wpFor(k);
  let h=todayStage(k,prog,isToday)+hero(d,t)+newPlanCard();
  if(isToday)h+=behindCard()+firstStepsCard();
  if(isToday&&checkinDue())h+=checkinCard(true);
  const yd=S.days[addDays(k,-1)],yt=yd&&(yd.food||[]).length?foodTotals(yd):null;
  h+=`<div class="card foodcard"><div class="row between"><h2 style="margin:0">Food</h2><div class="row">${camButton()}<button class="small primary" data-act="foods">Add foods</button></div></div>
    <div style="margin-top:10px">${foodSum(d,t)}</div>
    <div class="chips">${topFoods(k).map((p,i)=>chip('quick',i,p,d)).join('')}</div>
    ${yt&&!(d.food||[]).length?`<button class="small" data-act="copyday" style="margin-top:12px">Log the same as yesterday (${fmt(yt.c)} cal · ${fmt(yt.p)} g)</button>`:''}${foodLog(d)}</div>`;
  h+=bodyCard(k,d);
  return h;
}
// The full food list, opened from Today: search, every quick-add group, recent foods, a custom entry, and Edit.
function foodSheet(){
  const k=S.dk,d=dayDoc(k),ps=presets(),groups={};
  foodGroups().forEach(g=>{groups[g]=[]});ps.forEach((p,i)=>{(groups[p.g||'Other']=groups[p.g||'Other']||[]).push([p,i])});
  const allGroups=Object.keys(groups),rc=recentFoods(k);
  let h=`<div class="sheet" role="dialog" aria-modal="true" tabindex="-1" aria-label="Add foods"><div class="sheethead"><h2>${S.qedit?'Edit foods':'Add foods'}</h2><div class="row"><button class="small" data-act="qedit">${S.qedit?'Back to list':'Edit'}</button><button class="small primary" data-act="sheetx">Done</button></div></div>`;
  if(S.qedit){
    h+=`<div class="muted">Change the numbers so they match what you actually eat. Changes save automatically.</div>`;
    for(const g of allGroups){const arr=groups[g];if(!arr.length)continue;h+=`<h3>${esc(g)}</h3><ul class="list qlist">`+arr.map(([p,i],j)=>`<li class="qrow"><div class="row"><input data-pre="${i}" data-pf="n" value="${esc(p.n)}" class="grow" aria-label="Name"><button class="small icon" data-act="qmove" data-i="${i}" data-v="-1" ${j===0?'disabled':''} aria-label="Move up">${ico('up')}</button><button class="small icon" data-act="qmove" data-i="${i}" data-v="1" ${j===arr.length-1?'disabled':''} aria-label="Move down">${ico('down')}</button><button class="small icon qx" data-act="qdel" data-i="${i}" aria-label="Delete">${ico('x')}</button></div><div class="row"><input data-pre="${i}" data-pf="c" type="number" inputmode="numeric" value="${p.c}" style="width:52px" aria-label="Calories"><span class="muted">cal</span><input data-pre="${i}" data-pf="p" type="number" inputmode="decimal" value="${p.p}" style="width:44px" aria-label="Protein"><span class="muted">g</span><select data-pre="${i}" data-pf="g" class="grow" aria-label="Group">${allGroups.map(x=>`<option ${x===(p.g||'Other')?'selected':''}>${esc(x)}</option>`).join('')}</select></div></li>`).join('')+`</ul>`}
    if(rc.length)h+=`<h3>Recent</h3><ul class="list qlist">`+rc.map((p,i)=>`<li><div class="grow">${esc(p.n)}<div class="muted">${p.c} cal · ${p.p}g</div></div><button class="small" data-act="rckeep" data-i="${i}">Keep as quick add</button></li>`).join('')+`</ul>`;
    return h+`<div class="row wrap" style="margin-top:12px"><button class="small" data-act="preadd">+ Add food</button>${Array.isArray(cfg().presets)?`<button class="small" data-act="prereset">Reset to defaults</button>`:''}</div></div>`;
  }
  h+=`<div class="fsumrow">${foodSum(d,T())}</div><input id="fsearch" type="search" placeholder="Search foods" aria-label="Search foods" value="${esc(S.fq||'')}" autocomplete="off" style="margin:10px 0 2px"><p class="muted" id="fnone" style="margin:8px 0 0" hidden>Nothing by that name yet. Add its calories under Something else.</p>`+snapUI();
  for(const g of allGroups){const arr=groups[g];if(!arr.length)continue;h+=`<div class="fgroup"><h3>${esc(g)}</h3><div class="chips">${arr.map(([p,i])=>chip('preset',i,p,d)).join('')}</div></div>`}
  if(rc.length)h+=`<div class="fgroup"><h3>Recent</h3><div class="chips">${rc.map((p,i)=>chip('recent',i,p,d)).join('')}</div></div>`;
  h+=`<div class="fgroup" id="fhist" hidden></div><h3>Something else</h3><div class="row"><input id="cn" placeholder="Food" class="grow"><input id="cc" type="number" inputmode="numeric" placeholder="cal" style="width:70px"><input id="cp" type="number" inputmode="decimal" placeholder="prot (g)" style="width:86px"><button data-act="custom">Add</button></div>
    <div class="muted" style="margin-top:8px">The numbers are estimates. Tap Edit to change them.</div></div>`;
  return h;
}

const snapTotal=items=>{const t=foodTotals({food:items.filter(x=>+x.q>0)});return `Total ≈ ${fmt(t.c)} cal · ${fmt(t.p)} g protein`};
// The estimate and its review rows, shared by the Add foods sheet and the camera sheet.
function snapResult(sn,save){
  let h='';
  if(sn.err)h+=`<div class="warn" style="margin-top:6px">${esc(sn.err)}</div>`;
  if(sn.items){
    if(!sn.items.length)h+=`<div class="muted" style="margin-top:6px">${esc(sn.note||'Nothing to add.')}</div>`;
    else{h+=`<div class="banner" style="margin-top:8px"><div class="snaprow muted" style="margin-top:0"><span>Food</span><span>cal</span><span>prot g</span><span>qty</span><span></span></div>`+
      sn.items.map((x,i)=>`<div class="snaprow"><input data-sn="${i}" data-sf="n" value="${esc(x.n)}"><input data-sn="${i}" data-sf="c" type="number" inputmode="numeric" value="${x.c}"><input data-sn="${i}" data-sf="p" type="number" inputmode="decimal" value="${x.p}"><input data-sn="${i}" data-sf="q" type="number" inputmode="decimal" step="0.25" min="0" value="${x.q}" aria-label="How many"><button class="small" data-act="snapdel" data-i="${i}" aria-label="Remove ${esc(x.n)}">${ico('x')}</button></div>`).join('')+
      `<div class="muted" style="margin-top:6px"><span id="snaptot">${snapTotal(sn.items)}</span>${sn.note?' · '+esc(sn.note):''}</div>
      ${save?`<label class="check" style="margin-top:8px;font-size:14px"><input type="checkbox" id="snapsave"> Also save these as quick-add buttons</label>`:''}
      <div class="row" style="margin-top:8px"><button class="primary" data-act="snapadd">Add to log</button><button data-act="snapcancel">Discard</button></div></div>`}
  }
  return h;
}
// The camera button on the Food card: opens the phone's camera, then the sheet below asks to send the photo.
// Hidden until the function says it's ready (same rule as Snap or describe).
function camButton(){
  if(!S.sample||!S.imgOK||S.sampleOff)return '';
  return `<label class="btn camb" for="camfile" aria-label="Snap a photo of your food">${ico('cam')}</label><input type="file" id="camfile" accept="image/*" capture="environment" hidden>`;
}
function camSheet(){
  const sn=S.snap||{};
  let h=`<div class="sheet" role="dialog" aria-modal="true" tabindex="-1" aria-label="Food photo"><div class="sheethead"><h2>Food photo</h2><div class="row"><button class="small" data-act="camx">Cancel</button></div></div>`;
  if(S.snaps&&S.snaps[0])h+=`<img class="campic" src="${S.snaps[0].url}" alt="Your food photo">`;
  if(!sn.items)h+=`<input id="camnote" maxlength="60" placeholder="Optional note, e.g. double chicken" value="${esc(S.snapTxt||'')}" ${sn.busy?'disabled':''} style="margin-top:10px;width:100%"><div class="row" style="margin-top:10px"><button class="primary grow" data-act="snap" ${sn.busy?'disabled':''}>${sn.busy?'Estimating… (can take ~30 sec)':'Send'}</button>${sn.busy?'':'<label class="btn" for="camretake">Retake</label><input type="file" id="camretake" accept="image/*" capture="environment" hidden>'}</div>`;
  return h+snapResult(sn,false)+`</div>`;
}
function snapUI(){
  if(!S.sample||S.sampleOff)return '';
  const sn=S.snap||{};
  let h=`<h3>Snap or describe</h3><div class="muted">${S.imgOK?'A photo of your plate, receipt, order screen or nutrition label, and/or a quick description. You review it before it’s added.':'Describe what you ate. You review it before it’s added.'}</div>`;
  if(S.imgOK){const sn2=S.snaps||[];
    h+=`<div class="row wrap" style="margin-top:8px">${sn2.length<SNAP_MAX?`<label class="btn" for="snapfile">${ico('cam')}${sn2.length?'Add another':'Add photos'}</label><input type="file" id="snapfile" accept="image/*" multiple hidden>`:''}${sn2.map((x,i)=>`<span class="snapwrap"><img class="snapimg" src="${x.url}" alt="food photo ${i+1}"><button class="snapx" data-act="snapdrop" data-i="${i}" aria-label="Remove photo ${i+1}">${ico('x')}</button></span>`).join('')}</div>`;
    if(sn2.length>1)h+=`<div class="muted" style="margin-top:4px">${sn2.length} photos go in one estimate, e.g. the plate and its label. Up to ${SNAP_MAX}.</div>`}
  h+=`<textarea id="snaptxt" style="margin-top:8px" placeholder="e.g. Cava bowl, double chicken, brown rice, hummus · or: 2 plates, 6 corn tortillas">${esc(S.snapTxt||'')}</textarea>
   <button class="primary" data-act="snap" style="width:100%;margin-top:6px" ${sn.busy?'disabled':''}>${sn.busy?'Estimating… (can take ~30 sec)':'Estimate'}</button>`;
  return h+snapResult(sn,true);
}
// ---------- photo food estimates (off until the food-estimate function has its key; README, "Optional features") ----------
// Who is eating, so portions are judged for the right person. The estimating rules themselves live in the Edge Function.
function eaterLine(){
  if(isLegacy())return `A 5'8", 165 lb man near Chicago who mostly eats restaurant food (Sweetgreen, Cava, Chick-fil-A, Portillo's, Jamba) and home-cooked Mexican food.`;
  const p=cfg().profile||{};return `${p.sex==='f'?'A woman':p.sex==='m'?'A man':'An adult'}${p.weight?`, about ${p.weight} lb`:''}, ${GOALS[goalOf()].toLowerCase()}.`;
}
const blobToBase64=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=()=>rej(new Error('read'));r.readAsDataURL(b)});
// Talks to the food-estimate Edge Function. Errors carry a short code that runSnap() turns into plain English.
const edgeSampler=()=>({async estimate({note,who,images}){
  const body={note,who};
  // Every photo is redrawn smaller as a JPEG, which also drops its location and other metadata.
  if(images&&images.length){try{body.images=[];for(const f of images.slice(0,SNAP_MAX))body.images.push(await blobToBase64(await shrinkImage(f,1024,0.8)))}catch(e){throw {code:'image_rejected'}}
    body.image=body.images[0]}  // older versions of the function read only this one
  const {data,error}=await SB.functions.invoke('food-estimate',{body});
  if(error){let code='failed';try{code=(await error.context.json()).error||code}catch(e){}throw {code}}
  if(!data||data.error)throw {code:(data&&data.error)||'failed'};
  return data;
}});
// Asked when Today loads and each time Add foods opens, until the function says it's ready: the feature only shows up then.
async function probeEstimates(){
  if(S.sample||S.estBusy||!SB||!SB.functions)return;S.estBusy=true;
  try{const {data,error}=await SB.functions.invoke('food-estimate',{body:{ping:true}});if(!error&&data&&data.ready){S.sample=edgeSampler();S.imgOK=true;softRender()}}catch(e){}
  S.estBusy=false;
}
// The estimate's note, whole. A very long one is cut at the end of a sentence or word, never mid-word.
function shortNote(t,max=600){t=String(t).trim();if(t.length<=max)return t;const cut=t.slice(0,max),end=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf(' '));return cut.slice(0,end>max/2?end+1:max).trim()+'…'}
async function runSnap(){
  const txt=(S.snapTxt||'').trim();
  const files=(S.snaps||[]).map(x=>x.f);
  if(!files.length&&!txt){S.snap={err:'Add a photo or a description first.'};render();return}
  S.snap={busy:true};render();
  try{
    const r=await S.sample.estimate({note:txt,who:eaterLine(),images:files});
    const items=(r&&Array.isArray(r.items)?r.items:[]).slice(0,15).map(x=>({n:String((x&&x.n)||'Food').slice(0,60),c:Math.max(0,Math.round(+(x&&x.c)||0)),p:Math.max(0,r1(+(x&&x.p)||0)),q:quarters(x&&x.q)||1}));
    S.snap={items,note:shortNote((r&&r.note)||'')};
  }catch(e){
    const c=e&&e.code;
    const m={rate_limited:'You’ve used today’s estimates. Try again tomorrow, or add it by hand below.',image_rejected:'That photo couldn’t be read. Try a different one.',session_expired:'Your sign-in ran out. Sign in again.',invalid_json:'Couldn’t read the estimate. Try again.',not_configured:'Photo estimates aren’t set up yet.'};
    if(c==='not_configured')S.sampleOff=true;
    S.snap={err:m[c]||'Estimate failed. Try again.'};
  }
  render();
}
function clearSnap(){setSnaps([]);S.snapTxt='';S.snap=null}
// Photos for one estimate (S.snaps: [{f, url}]), at most SNAP_MAX. The gallery picker lets you choose several at once,
// so nothing is added until you tap its checkmark, and photos you deselect there aren't added. The camera gives one.
const SNAP_MAX=3;
function setSnaps(files,add){
  if(!add)for(const x of S.snaps||[]){try{URL.revokeObjectURL(x.url)}catch(e){}}
  const out=add?(S.snaps||[]).slice():[];
  for(const f of files||[]){if(out.length>=SNAP_MAX)break;if(out.some(x=>x.f.name===f.name&&x.f.size===f.size&&x.f.lastModified===f.lastModified))continue;
    let url='';try{url=URL.createObjectURL(f)}catch(e){}out.push({f,url})}
  S.snaps=out;
}
function dropSnap(i){const x=(S.snaps||[])[i];if(!x)return;try{URL.revokeObjectURL(x.url)}catch(e){}S.snaps.splice(i,1)}
