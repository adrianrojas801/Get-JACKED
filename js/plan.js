"use strict";
// The Plan tab, the intake form, the program editor, and custom program requests.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- intake requests (custom programs written outside the app) ----------
// The person's answers go to public.intake_requests, the one place an admin can read anything of theirs.
// The admin pastes a written program back; the person chooses to switch to it.
async function sendIntake(){
  const a=cfg().intakePending;if(!a||!SB)return false;
  let error=null;try{({error}=await SB.from('intake_requests').insert({answers:a}))}catch(e){error=e}
  if(error){S.reqSendMsg='Couldn’t send your answers. Check your connection and try again.';render();return false}
  const s=clone(cfg());delete s.intakePending;putSettings(s);S.reqSendMsg='Sent ✓';render();return true;
}
function stripToJson(txt){const t=String(txt||'');const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<a)throw 'Paste the program text, starting with { and ending with }.';return JSON.parse(t.slice(a,b+1))}
// Checks and cleans a written program before it's sent or applied. Throws a message for the admin.
function normPlan(raw){
  let x=raw;if(x&&x.days&&!x.program)x={program:x};
  if(!x||typeof x!=='object'||!x.program||!x.program.days||typeof x.program.days!=='object'||Array.isArray(x.program.days))throw 'It needs a "program" with "days".';
  const P=x.program,days={};
  for(const [k,d] of Object.entries(P.days)){
    if(!/^[A-Za-z0-9_-]{1,20}$/.test(k)||k==='rest')throw `"${k}" can’t be a day key. Use short letters or numbers, like "upA".`;
    if(!d||!Array.isArray(d.ex)||!d.ex.length)throw `Day "${k}" needs an "ex" list of exercises.`;
    days[k]={t:String(d.t||k).slice(0,40),ex:d.ex.slice(0,15).map((e,i)=>{
      if(!e||!String(e.n||'').trim())throw `Day "${k}", exercise ${i+1} needs a name ("n").`;
      const o={n:String(e.n).trim().slice(0,60),s:Math.max(1,Math.min(10,Math.round(num(e.s)||3))),r:String(e.r||'8-12').slice(0,12),rest:Math.max(0,Math.min(600,Math.round(num(e.rest)||90)))};
      if(num(e.inc)>0)o.inc=Math.min(50,num(e.inc));if(e.ss)o.ss=String(e.ss).slice(0,3);if(e.note)o.note=String(e.note).slice(0,300);return o})};
  }
  const keys=Object.keys(days);if(!keys.length)throw 'The program has no days.';if(keys.length>10)throw 'That’s more than 10 days.';
  const order=(Array.isArray(P.order)?P.order:[]).filter((k,i,a)=>days[k]&&a.indexOf(k)===i);for(const k of keys)if(!order.includes(k))order.push(k);
  if(!Array.isArray(P.sched)||P.sched.length!==7)throw '"sched" needs 7 entries, Sunday to Saturday.';
  const sched=P.sched.map(v=>{if(v==='rest'||days[v])return v;throw `"sched" has "${v}", which isn’t one of the days.`});
  const out={program:{days,order,sched}};
  if(Array.isArray(x.presets))out.presets=x.presets.filter(q=>q&&String(q.n||'').trim()).slice(0,60).map(q=>({g:String(q.g||'Meals').slice(0,30),n:String(q.n).trim().slice(0,60),c:Math.max(0,Math.round(num(q.c)||0)),p:Math.max(0,Math.round((num(q.p)||0)*10)/10)}));
  if(Array.isArray(x.focus)){const f=[...new Set(x.focus.filter(k=>MUS_NAME[k]))].slice(0,8);if(f.length)out.focus=f}
  if(num(x.cal)>=1200&&num(x.cal)<=5000)out.cal=Math.round(num(x.cal));
  if(num(x.pro)>=50&&num(x.pro)<=300)out.pro=Math.round(num(x.pro));
  return out;
}
const PLAN_FORMAT=`{"program":{"days":{"upA":{"t":"Upper A","ex":[{"n":"Smith bench press","s":3,"r":"6-10","rest":150,"note":"optional tip"},{"n":"Cable curl","s":3,"r":"10-12","rest":45,"ss":"A"}]}},"order":["upA"],"sched":["rest","upA","rest","rest","rest","rest","rest"]},"focus":["uchest","sdelt"],"presets":[{"g":"Meals","n":"Chipotle chicken bowl","c":650,"p":45}],"cal":2400,"pro":160}`;
function reqPrompt(r,name){
  const a=r.answers||{},line=(l,v)=>v!=null&&v!==''?`- ${l}: ${v}\n`:'';
  return `Write a Get Jacked workout program for ${name||a.name||'this person'}, the same way you wrote Pablo’s: keep what works from their routine, fix what doesn’t, and fit their goal.

About them
${line('Sex',a.sex==='f'?'Female':a.sex==='m'?'Male':'')}${line('Age',a.age)}${line('Height',a.height)}${line('Weight',a.weight?a.weight+' lbs':'')}${line('Goal',a.goal)}${line('Goal weight',a.goalWeight?a.goalWeight+' lbs':'')}${line('Activity outside the gym',a.activity)}${line('Days a week they can lift',a.days)}${line('Lifting for',a.experience)}${line('Targets the app set',a.targets)}
Current routine
${a.routine||'(not given)'}

What they want to improve
${a.focus||'(not given)'}

Injuries or anything that hurts
${a.injuries||'None given'}

When they can train
${a.when||'(not given)'}

Foods they eat a lot
${a.foods||'(not given)'}

Rules
- Planet Fitness only: Smith machine, cable crossover, hack squat, leg press, dumbbells, machines. No free barbell rack.
- Double progression: when every set hits the top of the rep range, add weight. Leading sets at the top two sessions in a row go up on their own.
- The app can carry a missed workout over to the next training day, so put the days in the order they should be done, with the focus muscles spread over the week.
- Most sets 0–2 reps short of failure. Isolation can go to failure; a drop set on the last isolation set is fine. Heavy Smith lifts stay 1–2 reps short.
- Rest 2–3 min on compounds, at least 90 s on isolation. Supersets can rest less between the paired moves.
- "focus" lists the muscles they most want to improve, taken from their answers, using these keys: ${Object.keys(MUS_NAME).join(', ')}. Give each focus muscle about 12–20 hard sets a week (a lift's main muscles count a full set, helping muscles half) and put its lifts early in the session.
- Optional "inc" on an exercise is how many lbs to add when they hit the top of the rep range on every set. Leave it out for the defaults (10 on Smith lifts, 5 on everything else). Use 2.5 for small moves on machines that have add-on weights.
- About 10–20 hard sets per muscle per week. Compounds first. No scheduled deloads.
- Short notes only where they help (setup, what to log, when to go up).

Reply with one JSON block in exactly this shape (ss = superset letter, optional; presets, cal and pro are optional; sched is Sunday to Saturday):
${PLAN_FORMAT}`;
}
async function loadReqs(){
  if(!SB||!(ME.profile&&ME.profile.is_admin))return;
  S.reqErr=null;
  try{
    const [r,n]=await Promise.all([SB.from('intake_requests').select('id,user_id,answers,status,created_at').order('created_at',{ascending:false}).limit(50),SB.from('profiles').select('id,display_name')]);
    if(r.error)throw r.error;S.reqs=r.data||[];S.reqNames={};for(const x of (n.data||[]))S.reqNames[x.id]=x.display_name;
  }catch(e){S.reqErr='Couldn’t load requests. Tap Refresh to try again.'}
  if(S.tab==='account')render();
}
async function sendPlan(id){
  const box=$('#reqplan');let plan;
  try{plan=normPlan(stripToJson(box&&box.value))}catch(e){S.reqMsg={id,t:'That program has a problem: '+(e&&e.message||e)};return render()}
  S.reqDraft=box.value;
  const {error}=await SB.rpc('send_intake_plan',{p_id:id,p_plan:plan});
  if(error){S.reqMsg={id,t:'Couldn’t send it: '+(error.message||'try again.')};return render()}
  S.reqMsg={id,t:'Sent ✓ They’ll see it next time they open the app.'};S.reqOpen=null;S.reqDraft='';loadReqs();
}
function viewRequests(){
  if(!(ME.profile&&ME.profile.is_admin))return '';
  if(S.reqs==null&&!S.reqErr){loadReqs();return `<div class="card"><h2>Intake requests</h2><div class="muted">Loading…</div></div>`}
  const label={new:'New',sent:'Sent, waiting for them to switch',applied:'Using it ✓'};
  let h=`<div class="card"><div class="row between"><h2 style="margin:0">Intake requests</h2><button class="small" data-act="reqload">Refresh</button></div>`;
  if(S.reqErr)h+=`<div class="warn" style="margin-top:8px">${esc(S.reqErr)}</div>`;
  else if(!S.reqs.length)h+=`<div class="muted" style="margin-top:8px">No requests yet.</div>`;
  else h+=`<div class="muted" style="margin-top:6px">Tap <b>Copy for Claude</b>, paste it into Claude, then paste Claude’s program back with <b>Send program</b>.</div><ul class="list" style="margin-top:6px">`+S.reqs.map(r=>{
    const nm=S.reqNames[r.user_id]||(r.answers&&r.answers.name)||'Someone',open=S.reqOpen===r.id,msg=S.reqMsg&&S.reqMsg.id===r.id?S.reqMsg.t:'';
    return `<li style="flex-wrap:wrap"><div class="grow"><b>${esc(nm)}</b><div class="muted">${esc(new Date(r.created_at).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}))} · ${esc(label[r.status]||r.status)}</div></div>
      <button class="small" data-act="reqcopy" data-id="${esc(r.id)}">${S.reqCopied===r.id?'Copied ✓':'Copy for Claude'}</button><button class="small${open?' primary':''}" data-act="reqopen" data-id="${esc(r.id)}">Send program</button>
      ${S.reqCopyText&&S.reqCopyText.id===r.id?`<textarea readonly style="width:100%;height:120px;margin-top:6px">${esc(S.reqCopyText.t)}</textarea><div class="muted" style="width:100%">Couldn’t copy automatically. Select all and copy.</div>`:''}
      ${open?`<div style="width:100%;margin-top:8px"><textarea id="reqplan" rows="6" placeholder="Paste the program Claude wrote">${esc(S.reqDraft||'')}</textarea><div class="row wrap" style="margin-top:6px"><button class="small primary" data-act="reqsend" data-id="${esc(r.id)}">Send to ${esc(nm)}</button><button class="small" data-act="reqopen" data-id="${esc(r.id)}">Cancel</button></div></div>`:''}
      ${msg?`<div class="${/^Sent/.test(msg)?'good':'warn'}" style="width:100%;margin-top:6px">${esc(msg)}</div>`:''}</li>`}).join('')+`</ul>`;
  return h+`</div>`;
}
function pendingCard(){
  if(!cfg().intakePending)return '';
  return `<div class="card"><h2>Setup answers</h2><p class="muted">Your answers for a custom program haven’t been sent yet.</p><div class="row wrap"><button class="small primary" data-act="reqresend">Send now</button><span class="muted">${esc(S.reqSendMsg||'')}</span></div></div>`;
}
// The person's side: is a written program waiting for them?
async function checkPlan(){
  if(!SB||!ME.user)return;
  try{const {data,error}=await SB.from('intake_requests').select('id,plan,status').eq('user_id',ME.user.id).eq('status','sent').order('created_at',{ascending:false}).limit(1);
    if(error)return;const r=data&&data[0];let ok=null;if(r){try{ok={id:r.id,plan:normPlan(r.plan)}}catch(e){}}
    const had=!!S.newPlan;S.newPlan=ok;if(had!==!!ok)softRender();
  }catch(e){}
}
function newPlanCard(){
  const np=S.newPlan;if(!np||(S.planLater&&S.tab==='today'))return '';
  const P=np.plan.program,days=P.order.map(k=>P.days[k].t);
  return coachOpen('Your new program is ready')+`<p>${days.length} days: ${esc(days.join(', '))}.</p><p class="muted">Replaces your program${np.plan.cal||np.plan.pro?' and targets':''}. Everything you logged stays.</p><div class="row wrap"><button class="primary" data-act="planuse">Use it</button>${S.tab==='today'?'<button data-act="planlater">Not now</button>':''}</div></div>`;
}
async function applyPlan(){
  const np=S.newPlan;if(!np)return;
  const s=clone(cfg());s.program=clone(np.plan.program);
  if(np.plan.presets&&np.plan.presets.length){const ps=Array.isArray(s.presets)?s.presets:clone(presets());for(const q of np.plan.presets)if(!ps.some(y=>y.n===q.n))ps.push(q);s.presets=ps;
    const gs=Array.isArray(s.foodGroups)?s.foodGroups:foodGroups().slice();for(const q of np.plan.presets)if(!gs.includes(q.g))gs.push(q.g);s.foodGroups=gs}
  if(np.plan.cal){s.cal=np.plan.cal;s.calAdjOn=today()}if(np.plan.pro)s.pro=np.plan.pro;if(np.plan.focus)s.focus=np.plan.focus;
  putSettings(s);S.newPlan=null;S.wp=null;S.flash='You’re on your new program. You can still change it under Plan.';render();glideTop();
  try{await SB.rpc('mark_intake_applied',{p_id:np.id})}catch(e){}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.loaded){checkPlan();if(S.tab==='account')loadReqs()}});
function viewAccount(){
  let h=`<div class="backrow"><button class="link withico" data-act="meback">${ico('prev')}Back</button></div>`;
  h+=viewRequests();
  h+=pendingCard();
  h+=accountUI()+remindersCard()+stepsCard();
  h+=`<div class="card"><h2>Backup</h2><p class="muted">Your data saves automatically. <b>Copy a summary</b> is the last 8 weeks in plain words, to paste into Claude or send to a coach. <b>Copy all data</b> is everything.</p><div class="row wrap"><button class="small" data-act="copysum">${S.copied==='sum'?'Copied ✓':'Copy a summary'}</button><button class="small" data-act="copy">${S.copied==='all'?'Copied ✓':'Copy all data'}</button></div>${S.copyText?`<textarea readonly style="margin-top:8px;height:120px">${esc(S.copyText)}</textarea>`:''}</div>`;
  return h;
}
function viewPlan(){
  if(S.redo)return viewIntake(true);
  if(S.ask)return viewAsk();
  const t=T(),c=cfg();
  let h=`<section class="stage night targets"><div class="row between"><h2>Targets</h2></div><div class="grid3 nums">
    <label class="f">Calories<input type="number" inputmode="numeric" data-set="cal" value="${t.cal}"></label>
    <label class="f">Protein (g)<input type="number" inputmode="numeric" data-set="pro" value="${t.pro}"></label>
    <label class="f">Goal weight<input type="number" inputmode="decimal" data-set="goal" value="${t.goal}"></label>
    </div><label class="f" style="margin-top:22px">Goal<select id="goalsel">${Object.entries(GOALS).map(([v,l])=>`<option value="${v}" ${goalOf()===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
    <div class="muted" style="margin-top:14px">${esc(phaseLine())}. The goal sets the weekly advice; update your targets to match.</div>
    <ul class="plain muted" style="margin-top:10px">${goalNotes()}</ul></section>`+suggestCard()+roadCard();
  h+=newPlanCard()+viewProgramEditor();
  // The training rules and food tips are reference material, so they stay folded away until asked for.
  h+=`<details class="card how" ${S.howOpen?'open':''}><summary><h2>How this works</h2><span class="muted">Training rules and food tips</span></summary>
    <h3>Training</h3><ul class="plain">
    <li>Keep the same main lifts for 6–8 weeks. Only swap isolation moves.</li>
    <li><b>Double progression:</b> once you hit the top of the rep range on every set, add weight and start again at the bottom of the range.</li>
    <li>If your first sets are at the top two sessions in a row and a later one isn’t, the first ones go up on their own.</li>
    <li>Get every workout in. One you missed still counts if you do it later in the week, in any order.</li>
    <li>Take most sets to 0–2 reps short of failure. Isolation moves can go all the way to failure, and a drop set on the last set is fine. Keep heavy Smith lifts at 1–2 reps left.</li>
    <li>Rest 2–3 min on compounds and at least 90 sec on isolation. Supersets let you rest less without losing quality.</li>
    <li>No scheduled deloads. Take an easier week only if your lifts stall for 2+ weeks or your joints and energy feel beat up.</li>
    <li>Take creatine 3–5 g daily, sleep 7.5–8 h, get 8–10k steps or 2–3 incline walks a week.</li></ul>
    <h3>Food</h3><ul class="plain">${isLegacy()?`
    <li>Get protein at every meal: eggs or yogurt for breakfast, double protein at work, a real meat portion at dinner.</li>
    <li>Add a whey shake whenever you’re behind on protein.</li>
    <li>Six corn tortillas is about 350 cal. Six flour tortillas is about 850. Corn helps you stay lean.</li>
    <li>Jamba is mostly sugar unless you add the protein boost.</li>
    <li>Pozole, ceviche, chicken and beef are great. Rice and beans are your bulking carbs.</li>`:genericFood()}</ul>
    <p class="muted">To change your quick-add foods, tap <b>Add foods</b> on Today, then <b>Edit</b>.</p>
    <h3>Where the rules come from</h3><ul class="plain src">${SOURCES.map(([what,who,url])=>`<li>${what} <a href="${url}" target="_blank" rel="noopener">${who}</a></li>`).join('')}</ul>
    <p class="muted" style="margin-bottom:0">These are common coaching practice, not tested rules: the 10% back-off after a stall, first sets going up on their own, the ±150 calorie steps, the 6–8 week mini-cut, the suggested tape goals and what gets picked to fix first.</p></details>`;
  return h;
}

// A count on the Plan tab when something there waits for you: suggested changes (not put off with Not now) and a new
// program ready to use. It clears as you act on them.
function navBadges(){
  const b=document.querySelector('#nav button[data-tab=plan]');if(!b)return;
  let n=0;try{n=suggestions().length+(S.newPlan?1:0)}catch(e){n=0}
  let el=b.querySelector('.navbadge');
  if(!n){if(el)el.remove();b.removeAttribute('aria-description');return}
  if(!el){el=document.createElement('span');el.className='navbadge';el.setAttribute('aria-hidden','true');b.appendChild(el)}
  el.textContent=n>9?'9+':String(n);b.setAttribute('aria-description',`${n} suggestion${n>1?'s':''} waiting`);
}
// The entrance. If the screen is drawn again while it's running, --el tells the animations how far along they are, so
// they carry on instead of starting over.
let enterAt=0;
function enterMain(){const m=$('#app');enterAt=performance.now();m.style.setProperty('--el','0ms');m.classList.remove('enter');void m.offsetWidth;m.classList.add('enter');clearTimeout(m._et);m._et=setTimeout(()=>m.classList.remove('enter'),1400)}
function render(){
  {const td=today();const hs=$('#hsub');if(hs)hs.textContent=parseKey(td).toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}
  S.needRender=false;
  if(app.classList.contains('enter'))app.style.setProperty('--el',`-${Math.round(performance.now()-enterAt)}ms`);
  let h=S.note?`<div class="banner warn">${esc(S.note)}</div>`:'';
  if(S.boot||(S.db&&!S.loaded&&!S.timedOut)){document.body.classList.add('booting');$('#app').innerHTML=h+`<div class="boot night"><h1>Get Jacked</h1><div class="load"></div><div class="muted">Loading your data…</div></div>`;document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===S.tab));return}
  // The first screen after loading fades in; the muscles on the stage come up last.
  if(document.body.classList.contains('booting')){document.body.classList.remove('booting');enterMain()}
  ensureProgram();
  meBadge();
  if(needsIntake()&&S.tab!=='account'){document.body.classList.add('setup');$('#app').innerHTML=h+viewIntake(false);return}
  document.body.classList.remove('setup');
  if(S.flash)h+=`<div class="banner">${esc(S.flash)}</div>`;
  h+=holdIndex({today:viewToday,workout:viewWorkout,progress:viewProgress,plan:viewPlan,account:viewAccount}[S.tab]||viewToday);
  if(S.tab!=='today')S.sheet=null;
  const keep=S.sheet&&$('.sheet')?$('.sheet').scrollTop:0;
  if(S.sheet==='foods')h+=foodSheet();
  if(S.sheet==='cam')h+=camSheet();
  document.body.classList.toggle('sheeton',!!S.sheet);
  // Every tap redraws the screen. Put the keyboard or VoiceOver focus back on the same button, or into a sheet that just
  // opened (and back to the button that opened it), so nobody who uses one loses their place.
  const at=document.activeElement,was=$('.sheet')?S.sheetWas:null,key=was&&!S.sheet?JSON.stringify({act:was}):at&&at.dataset&&at.dataset.act&&app.contains(at)?JSON.stringify(at.dataset):null;
  $('#app').innerHTML=h;
  if(S.sheet&&!was)$('.sheet').focus({preventScroll:true});
  else if(key){const b=[...app.querySelectorAll('[data-act]')].find(x=>JSON.stringify(x.dataset)===key);if(b)b.focus({preventScroll:true})}
  S.sheetWas=S.sheet;for(const el of [$('header'),$('#nav'),...app.children])el.inert=!!S.sheet&&!el.classList.contains('sheet');
  if(S.sheet==='foods'&&S.fq)filterFoods();
  if(keep){const sh=$('.sheet');if(sh){sh.style.animation='none';sh.scrollTop=keep}}
  document.querySelectorAll('#nav button').forEach(b=>{const on=b.dataset.tab===S.tab;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  holdIndex(navBadges);
}
// The header greets the person by name once it's known. Until then (and when signed out) it says Get Jacked.
// One greeting per app open, picked at random.
const GREETINGS=['Hi','Good day','Howdy','Greetings','Salutations','Wassup wit it','Get working','You got this'],GREETING=GREETINGS[Math.floor(Math.random()*GREETINGS.length)];
function greet(){const t=$('#htitle'),h=$('#hhi');if(!t||!h)return;const nm=((ME.profile&&ME.profile.display_name)||'').trim();h.hidden=!nm;h.textContent=GREETING+',';t.textContent=nm?nm+'!':'Get Jacked'}
function meBadge(){const b=$('#me');if(!b)return;greet();const n=((ME.profile&&ME.profile.display_name)||(ME.user&&ME.user.email)||'').trim();b.textContent=n?n[0]:'?';b.classList.toggle('on',S.tab==='account')}
function toggleAccount(){if(S.tab==='account'){S.tab=S.prevTab||'today'}else{S.prevTab=S.tab==='account'?'today':S.tab;S.tab='account';S.reqs=null;S.reqMsg=null;S.stepLink=undefined;S.push=undefined;S.outAsk=false}S.swap=null;S.redo=false;render();window.scrollTo(0,0)}
$('#me').addEventListener('click',toggleAccount);
function softRender(){const a=document.activeElement;if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&$('#app').contains(a)){S.needRender=true;return}render()}
document.addEventListener('focusout',()=>setTimeout(()=>{if(S.needRender){const a=document.activeElement;if(!(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)))render()}},50));
