"use strict";
// Every tap, change and input in the app is handled here, plus drag to reorder.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- events ----------
$('#nav').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const same=S.tab===b.dataset.tab;S.tab=b.dataset.tab;S.swap=null;S.flash=null;S.redo=false;S.ask=false;const y0=scrollY;render();
  // Workout with an open exercise: stay where you were and glide to it, with no fade-in, so it doesn't feel like a new page.
  const c=S.tab==='workout'&&S.wp!=='rest'&&wLive(curWorkout())&&$('.exopen'),m=$('#app');m.classList.remove('enter');
  if(c){window.scrollTo(0,Math.min(y0,Math.max(0,document.documentElement.scrollHeight-innerHeight)));c.scrollIntoView({block:'start',behavior:'smooth'})}
  // Tapping the tab you're already on glides to the top. Switching to another tab jumps.
  else if(same){window.scrollTo(0,Math.min(y0,Math.max(0,document.documentElement.scrollHeight-innerHeight)));glideTop()}
  else{window.scrollTo(0,0);enterMain()}});
const app=$('#app');
// Keyboard: Escape closes a sheet, and Enter or Space taps things that act as buttons but aren't one.
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&S.sheet){const b=$('.sheet [data-act=camx],.sheet [data-act=sheetx]');if(b){e.preventDefault();b.click()}}
  else if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('[role=button]')){e.preventDefault();e.target.click()}
});
app.addEventListener('input',e=>{
  const el=e.target,ds=el.dataset;
  if(el.id==='snaptxt'||el.id==='camnote'){S.snapTxt=el.value;return}
  if(el.id==='fsearch'){S.fq=el.value;filterFoods();return}
  if(el.id==='cn'){el.dataset.auto='';return}
  if(el.id&&el.id.startsWith('in_')){S.draft=Object.assign({},S.draft,{[el.id]:el.value});return}
  if(el.id==='reqplan'){S.reqDraft=el.value;return}
  if(ds.sched!=null){const s=clone(cfg());if(!s.program)return;s.program.sched[+ds.sched]=el.value;putSettings(s);render();return}
  if(ds.pd!=null){const s=clone(cfg());const d=s.program&&s.program.days[ds.pd];if(!d)return;S.openDay=ds.pd;
    if(ds.pe==null)d.t=el.value;
    else{const x=d.ex[+ds.pe];if(!x)return;
      if(ds.pf==='n'){if(x.n!==el.value){x.n=el.value;delete x.note}}
      else if(ds.pf==='r')x.r=el.value;
      else if(ds.pf==='inc'){const v=num(el.value);if(v>0)x.inc=Math.min(50,v);else delete x.inc}
      else{const v=num(el.value);if(v==null)return;x[ds.pf]=ds.pf==='s'?Math.max(1,Math.min(10,Math.round(v))):Math.max(0,Math.min(600,Math.round(v)))}}
    putSettings(s,700);return}
  if(ds.sn!=null&&S.snap&&S.snap.items){const x=S.snap.items[+ds.sn];if(x){x[ds.sf]=ds.sf==='n'?el.value:(num(el.value)||0);const t=$('#snaptot');if(t)t.textContent=snapTotal(S.snap.items)}return}
  if(ds.day){const d=dayDoc(S.dk);d[ds.day]=el.type==='checkbox'?el.checked:(ds.day==='note'?el.value:num(el.value));putDay(S.dk,d,el.type==='checkbox'?0:700);if(el.type==='checkbox')render();else if(ds.day==='steps')S.needRender=true}
  else if(ds.w!=null&&ds.f){const w=curWorkout();const s=w.ex[+ds.w].sets[+ds.s];s[ds.f]=el.value===''?'':+el.value;putWorkout(w,700);if(ds.f==='w')refreshPlates(w,+ds.w,+ds.s)}
  else if(ds.pre!=null){const s=clone(cfg());const ps=clone(presets());const p=ps[+ds.pre];p[ds.pf]=ds.pf==='n'||ds.pf==='g'?el.value:(num(el.value)||0);s.presets=ps;putSettings(s,700)}
});
app.addEventListener('change',e=>{
  const el=e.target,ds=el.dataset;
  if(el.id==='photofile'){const f=el.files&&el.files[0];if(f)addPhoto(f,POSES.some(p=>p[0]===S.pose)?S.pose:'front');return}
  if(el.id==='camfile'||el.id==='camretake'){const f=el.files&&el.files[0];if(f){setSnaps([f]);if(el.id==='camfile')S.snapTxt='';S.snap=null;S.sheet='cam';render()}return}
  if(el.id==='snapfile'){const fs=Array.from(el.files||[]);if(fs.length){setSnaps(fs,true);S.snap=null;render()}el.value='';return}
  if(ds.flow!=null){const before=clone(cfg()),s=clone(cfg());if(el.checked)s.flow=today();else delete s.flow;S.wp=null;putSettings(s);render();toast(el.checked?'Missed workouts carry over':'Back to fixed days',()=>{S.wp=null;putSettings(before)});return}
  if(ds.push){pushHour(ds.push,+el.value);return}
  if(ds.pushn){pushToggle(ds.pushn,el.checked);return}
  if(el.id==='acboard'){setSharing(el.checked);return}
  if(el.id==='wdate'){if(el.value){S.reorder=false;S.wd=el.value;S.wp=wpFor(S.wd);S.swap=null;S.exOpen=null;render()}}
  else if(el.id==='wprog'){S.reorder=false;S.wp=el.value;wpSave(S.wd,S.wp);S.swap=null;S.exOpen=null;render()}
  else if(el.id==='liftsel'){S.lift=el.value;render()}
  else if(el.id==='axsel'){if(el.value==='__new'){S.addNew=true;render();const t=$('#axn');if(t)t.focus()}else{S.addNew=false;S.addPick=el.value;render()}}
  else if(el.id==='swapsel'){if(el.value==='__new'){S.swapNew=true;render();const t=$('#swapname');if(t)t.focus()}else{S.swapNew=false;S.swapPick=el.value;render()}}
  // A new goal or calorie target starts the weight trend over (calAdjOn), so the advice isn't judging the old one.
  else if(el.id==='goalsel'){const s=clone(cfg());s.profile=Object.assign({},s.profile,{goal:el.value});s.phaseStart=s.calAdjOn=today();putSettings(s);render()}
  else if(ds.set){const s=clone(cfg()),was=T().cal;s[ds.set]=num(el.value);if(ds.set==='cal'&&Math.abs((s.cal||0)-was)>=50)s.calAdjOn=today();putSettings(s);render()}
  else if(ds.pre!=null&&ds.pf==='g')render();
});
app.addEventListener('click',e=>{
  {const m=e.target.closest('[data-mus]');if(m){S.mus=S.mus===m.dataset.mus?null:m.dataset.mus;render();return}}
  // The superset badge on an exercise turns that superset off (or back on) for the day. It sits inside a button, so it is a span.
  {const t=e.target.closest('.tag[data-act=sstoggle]');if(t){const before=clone(curWorkout()),w=curWorkout(),g=(w.ex[+t.dataset.i]||{}).ss;if(!g)return;
    const off=(w.ssOff||[]).includes(g);w.ssOff=off?w.ssOff.filter(x=>x!==g):[...(w.ssOff||[]),g];putWorkout(w);render();
    toast(off?`Superset ${g} back on`:`Superset ${g} off for today`,()=>putWorkout(before));return}}
  // A note cut to one line isn't a button (its text should still be selectable), but tapping it opens it.
  const b=e.target.closest('button,.exnote');if(!b||!b.dataset.act)return;const ds=b.dataset,act=ds.act,i=+ds.i;
  if(act==='day'){S.dk=addDays(S.dk,+ds.v);if(S.dk>today())S.dk=today();render()}
  else if(act==='offask'){S.offAsk=!S.offAsk;render()}
  else if(act==='offday'){const before=clone(curWorkout()),w=curWorkout(),v=ds.v;S.offAsk=false;
    // Fewer sets: drop the last set of every exercise that still has one left (never a done set, never the only set).
    if(v==='sets')for(const e of w.ex){const d=e.sets.filter(s=>s.d).length;if(e.sets.length>1&&e.sets.length>d&&!e.sets[e.sets.length-1].d)e.sets.pop()}
    w.off=v==='normal'?'no':v;putWorkout(w);render();
    toast({light:'Off day: lighter on the heavy lifts',sets:'Off day: one less set on each exercise',no:'Keeping today’s targets',normal:'Back to normal targets'}[v],()=>putWorkout(before))}
  else if(act==='gotoday'){S.dk=today();render()}
  else if(act==='startw'){S.wd=S.dk;S.wp=wpFor(S.dk);S.exOpen=null;S.tab='workout';render();glideTop()}
  else if(act==='qedit'){S.qedit=!S.qedit;render()}
  else if(act==='foods'){S.sheet='foods';S.fq='';S.qedit=false;render();probeEstimates()}
  else if(act==='sheetx'){S.sheet=null;S.qedit=false;render()}
  else if(act==='intake')submitIntake();
  else if(act==='meback')toggleAccount();
  else if(act==='reqload'){S.reqs=null;S.reqErr=null;render()}
  else if(act==='reqopen'){const id=ds.id;if(S.reqOpen===id){S.reqOpen=null}else{S.reqOpen=id;S.reqDraft=''}S.reqMsg=null;render();if(S.reqOpen){const t=$('#reqplan');if(t)t.focus()}}
  else if(act==='reqsend')sendPlan(ds.id);
  else if(act==='reqcopy'){const r=(S.reqs||[]).find(x=>x.id===ds.id);if(!r)return;const txt=reqPrompt(r,S.reqNames[r.user_id]);S.reqCopyText=null;
    Promise.resolve().then(()=>navigator.clipboard.writeText(txt)).then(()=>{S.reqCopied=r.id;render();setTimeout(()=>{S.reqCopied=null;render()},2500)}).catch(()=>{S.reqCopyText={id:r.id,t:txt};render()})}
  else if(act==='reqresend'){S.reqSendMsg='Sending…';render();sendIntake()}
  else if(act==='planuse')applyPlan();
  else if(act==='planlater'){S.planLater=true;render()}
  else if(act==='redo'){S.redo=true;S.draft=null;render();glideTop()}
  else if(act==='ask'){S.ask=true;S.redo=false;S.draft=null;render();glideTop()}
  else if(act==='askx'){S.ask=false;S.draft=null;render()}
  else if(act==='asksend'){submitAsk()}
  else if(act==='redox'){S.redo=false;S.draft=null;render()}
  else if(act==='pexmv'||act==='pexdel'||act==='pexadd'){const s=clone(cfg());const d=s.program&&s.program.days[ds.k];if(!d)return;S.openDay=ds.k;
    if(act==='pexmv'){const j=i+(+ds.v);if(j<0||j>=d.ex.length)return;[d.ex[i],d.ex[j]]=[d.ex[j],d.ex[i]]}
    else if(act==='pexdel'){const before=clone(cfg()),gone=d.ex.splice(i,1)[0];putSettings(s);render();if(gone)undoSettings(before,gone.n);return}
    else d.ex.push({n:'New exercise',s:3,r:'8-12',rest:90});
    putSettings(s);render()}
  else if(act==='pdayadd'){const s=clone(cfg());if(!s.program)return;let n=1,k;do{k='day'+n++}while(s.program.days[k]);s.program.days[k]={t:'New day',ex:[]};s.program.order.push(k);S.openDay=k;putSettings(s);render()}
  else if(act==='pdaydel'){if(S.delDay!==ds.k){S.delDay=ds.k;S.openDay=ds.k;render();return}
    const s=clone(cfg());if(!s.program)return;delete s.program.days[ds.k];s.program.order=s.program.order.filter(x=>x!==ds.k);s.program.sched=s.program.sched.map(x=>x===ds.k?'rest':x);S.delDay=null;putSettings(s);render()}
  else if(act==='qmove'){const ps=clone(presets());const p=ps[i];if(!p)return;const g=p.g||'Other';const dir=+ds.v;let j=i+dir;while(j>=0&&j<ps.length&&(ps[j].g||'Other')!==g)j+=dir;if(j<0||j>=ps.length)return;[ps[i],ps[j]]=[ps[j],ps[i]];const s=clone(cfg());s.presets=ps;putSettings(s);render()}
  else if(act==='qdel'){const p=presets()[i];if(!p)return;const before=clone(cfg()),s=clone(cfg());const ps=clone(presets());ps.splice(i,1);s.presets=ps;putSettings(s);render();undoSettings(before,p.n)}
  else if(FOOD_SRC[act]){const p=FOOD_SRC[act]()[i];if(!p)return;const d=addFood(dayDoc(S.dk),p);putDay(S.dk,d);refreshFood(d,p.n);
    const sp=b.querySelector('.qn');if(sp){sp.classList.remove('pop');void sp.offsetWidth;sp.classList.add('pop')}
    try{navigator.vibrate&&navigator.vibrate(15)}catch(x){}}
  else if(act==='rckeep'){const p=recentFoods(S.dk)[i];if(!p)return;const s=clone(cfg());const ps=clone(presets());const gs=foodGroups();ps.push(Object.assign({g:gs.includes('Snacks')?'Snacks':gs[0]||'Other'},p));s.presets=ps;putSettings(s);render()}
  else if(act==='copyday'){const y=S.days[addDays(S.dk,-1)];if(!y)return;const d=dayDoc(S.dk);for(const f of y.food||[])addFood(d,f,f.q||1);putDay(S.dk,d);render()}
  else if(act==='fedit'){S.fedit={k:S.dk,i};render()}
  else if(act==='fex'){S.fedit=null;render()}
  else if(act==='fesave'){saveFoodEdit(S.dk,i);render()}
  else if(act==='fedel'){const before=dayDoc(S.dk),d=dayDoc(S.dk),f=d.food[i];S.fedit=null;if(f){d.food.splice(i,1);putDay(S.dk,d);undoDay(S.dk,before,f.n)}render()}
  else if(act==='fq'){S.fedit=null;const before=dayDoc(S.dk),d=dayDoc(S.dk);const f=d.food[i];if(!f)return;f.q=(f.q||1)+(+ds.v);const gone=f.q<=0;if(gone)d.food.splice(i,1);putDay(S.dk,d);refreshFood(d,gone?null:f.n);if(gone)undoDay(S.dk,before,f.n)}
  else if(act==='snap'){if(!(S.snap&&S.snap.busy))runSnap()}
  else if(act==='snapdrop'){dropSnap(i);S.snap=null;render()}
  else if(act==='snapdel'){if(S.snap&&S.snap.items){S.snap.items.splice(i,1);render()}}
  else if(act==='snapcancel'||act==='camx'){clearSnap();if(S.sheet==='cam')S.sheet=null;render()}
  else if(act==='snapadd'){const items=(S.snap&&S.snap.items||[]).filter(x=>String(x.n).trim()&&quarters(x.q)>0);if(!items.length)return;
    const d=dayDoc(S.dk);for(const x of items)addFood(d,x,quarters(x.q));
    putDay(S.dk,d);
    const sv=$('#snapsave');if(sv&&sv.checked){const st=clone(cfg());const ps=clone(presets());for(const x of items){const n=String(x.n).trim();if(!ps.some(y=>y.n===n))ps.push({g:'Snapped',n,c:+x.c||0,p:+x.p||0})}st.presets=ps;putSettings(st)}
    clearSnap();S.sheet=null;S.qedit=false;render()}
  else if(act==='custom'){const n=$('#cn').value.trim(),c=num($('#cc').value),p=num($('#cp').value);if(!n||(c==null&&p==null))return;const d=addFood(dayDoc(S.dk),{n,c,p});putDay(S.dk,d);S.sheet=null;S.qedit=false;render()}
  else if(act==='setdone'){const w=curWorkout(),ex=w.ex[i],s=ex.sets[+ds.j];
    if(!s.d){const df=setDefault(w,i,+ds.j);if(s.w==='')s.w=df.w;if(s.r==='')s.r=df.r;
      if(s.r===''){const inp=app.querySelector(`input[data-w="${i}"][data-s="${ds.j}"][data-f="r"]`);inp&&inp.focus();return}
      s.d=true;if(!w.t0)w.t0=Date.now();
      const b=bestSet({sets:[s]}),before=bestSet({sets:ex.sets.filter(x=>x!==s)});
      const pr=b&&(!before||before.bw!==b.bw||b.v>before.v)&&isBest(b,ex.n,w.date,wid(w.date,w.prog));
      const nx=nextOpen(w,i);S.exOpen=nx;
      putWorkout(w);render();if(nx<0)stopTimer();else startTimer(restOf(w,ex));   // nothing left to rest for after the last set
      if(nx!==i){const c=$('.exopen');if(c)c.scrollIntoView({block:'start',behavior:'smooth'})}
      if(pr){toast(`New best: ${ex.n} ${b.top}`);try{navigator.vibrate&&navigator.vibrate([60,40,120])}catch(x){}}}
    else{s.d=false;putWorkout(w);render()}}
  // Undo start: clears the start time. If sets were logged, they are cleared too (Undo puts it all back).
  else if(act==='wreset'){const before=curWorkout(),w=curWorkout(),had=w.ex.some(e=>e.sets.some(x=>x.d));
    delete w.t0;delete w.t1;w.done=false;w.ex.forEach(e=>e.sets.forEach(x=>{x.w='';x.r='';x.d=false}));
    S.exOpen=null;S.swap=null;stopTimer();putWorkout(w);render();toast(had?'Workout reset':'Start undone',()=>putWorkout(before))}
  else if(act==='exopen'){S.exOpen=i;S.swap=null;render()}
  else if(act==='wstart'){const w=curWorkout();if(!w.t0)w.t0=Date.now();S.exOpen=w.ex.findIndex(setsLeft);S.swap=null;putWorkout(w);render();const c=$('.exopen');if(c)c.scrollIntoView({block:'start',behavior:'smooth'})}
  // − / + on the set you're on. An empty field starts from today's target, so one tap means "one more (or less) than planned".
  else if(act==='step'){const w=curWorkout(),j=+ds.j,s=w.ex[i].sets[j],f=ds.f;if(!s)return;
    const cur=s[f]===''?(num(setDefault(w,i,j)[f])||0):+s[f];s[f]=Math.max(f==='r'?1:0,cur+(+ds.v));putWorkout(w,700);
    const el=app.querySelector(`input[data-w="${i}"][data-s="${j}"][data-f="${f}"]`);if(el)el.value=s[f];if(f==='w')refreshPlates(w,i,j)}
  else if(act==='setadd'){const w=curWorkout();const st=w.ex[i].sets;const l=st[st.length-1];st.push({w:l?l.w:'',r:'',d:false});putWorkout(w);render()}
  else if(act==='setdel'){const w=curWorkout();const st=w.ex[i].sets;if(st.length>1&&!st[st.length-1].d){st.pop();putWorkout(w);render()}}
  else if(act==='rest')startTimer(+ds.v);
  else if(act==='warmgo'){S.warmDone=S.warmDone||{};S.warmDone[ds.k]=true;render();startTimer(+ds.v)}
  else if(act==='swap'){S.swap=S.swap===i?null:i;S.swapNew=false;S.swapPick=null;render()}
  else if(act==='reorder'){S.reorder=!S.reorder;S.swap=null;S.exOpen=null;render()}
  else if(act==='mv'){const w=curWorkout();const j=i+(+ds.v);if(j<0||j>=w.ex.length)return;const t=w.ex[i];w.ex[i]=w.ex[j];w.ex[j]=t;S.exOpen=null;putWorkout(w);render()}
  else if(act==='swapx'){S.swap=null;render()}
  else if(act==='swapone'||act==='swapall'){const n=canonLift(swapName());if(!n||n==='__new')return;S.swapNew=false;S.swapPick=null;const w=curWorkout();
    const before=clone(w),beforeS=clone(cfg()),msg=swapTo(w,i,n,act==='swapall');putWorkout(w);S.swap=null;render();
    if(msg)toast(msg,()=>{putWorkout(before);if(JSON.stringify(cfg())!==JSON.stringify(beforeS))putSettings(beforeS)})}
  else if(act==='exdel'){const before=curWorkout(),w=curWorkout(),gone=w.ex.splice(i,1)[0];putWorkout(w);S.swap=null;S.exOpen=null;render();if(gone)undoWorkout(before,gone.n)}
  else if(act==='axclose'){S.addEx=false;S.addNew=false;S.addPick=null;render()}
  else if(act==='axopen'){S.addEx=true;S.addNew=false;S.addPick=null;render();const x=$('#axn');x&&x.focus()}
  else if(act==='axadd'){const t=$('#axn'),sel=$('#axsel'),n=canonLift(t?t.value:sel?sel.value:'');if(!n||n==='__new')return;const dflt=addDefaults(n);S.addNew=false;S.addPick=null;const sets=Math.max(1,Math.min(10,num($('#axs').value)||3));const r=($('#axr').value||'8-12').replace(/[–—]/g,'-');const w=curWorkout();
    w.ex.push({n,s:sets,r:/^\d+-\d+$/.test(r)?r:'8-12',rest:dflt.rest,ss:'',note:'',ti:null,sets:Array.from({length:sets},()=>({w:'',r:'',d:false}))});putWorkout(w);S.addEx=false;S.exOpen=w.ex.length-1;render()}
  else if(act==='finish'){const w=curWorkout();if(!w.done)w.t1=Date.now();w.done=true;putWorkout(w);flushAll();stopTimer();render();glideTop()}
  else if(act==='pushon')pushOn();
  else if(act==='pushoff')pushOff();
  else if(act==='pushtest')pushTest();
  else if(act==='stepnew')newStepLink();
  else if(act==='stepoff')stopStepLink();
  else if(act==='stepdone'){S.stepTok=null;render()}
  else if(act==='sleephelp'){S.sleepHelp=!S.sleepHelp;render()}
  else if(act==='logall'){S.logOpen=S.logOpen===S.dk?null:S.dk;render()}
  else if(act==='notetog'){S.noteOpen=S.noteOpen||{};S.noteOpen[ds.k]=!S.noteOpen[ds.k];render()}
  else if(act==='stepshelp'){S.stepsHelp=!S.stepsHelp;render()}
  else if(act==='cp'){Promise.resolve().then(()=>navigator.clipboard.writeText(ds.cp)).then(()=>toast('Copied'),()=>toast('Press and hold the text to copy it'))}
  else if(act==='boardwk'){S.boardWeek=ds.v;render()}
  else if(act==='lwall'){S.lwAll=!S.lwAll;render()}
  else if(act==='lview'){S.lview=ds.v;render()}
  else if(act==='psec'){S.psec=ds.v;S.showCheckin=false;render();glideTop()}
  else if(act==='wrange'){S.wrange=+ds.v;render()}
  else if(act==='hmonth'){const d=parseKey(ds.m+'-01');d.setMonth(d.getMonth()+(+ds.v));S.hMonth=keyOf(d).slice(0,7);S.hDay=null;render()}
  else if(act==='hday'){S.hDay=S.hDay===ds.d?null:ds.d;render()}
  else if(act==='hopen'){const w=S.workouts[ds.id];if(!w)return;S.wd=w.date;S.wp=w.prog;S.exOpen=null;S.swap=null;S.reorder=false;S.tab='workout';render();scrollTo(0,0)}
  else if(act==='musall'){S.musAll=!S.musAll;render()}
  else if(act==='recall'){S.recAll=!S.recAll;render()}
  else if(act==='adjcal'){const s=clone(cfg());s.cal=T().cal+(+ds.v);s.calAdj=weekStart(today());s.calAdjOn=today();putSettings(s);render()}
  else if(act==='focus'){const s=clone(cfg()),f=focusList();s.focus=f.includes(ds.k)?f.filter(k=>k!==ds.k):[...f,ds.k];putSettings(s);render()}
  else if(act==='pose'){S.pose=ds.v;S.photoDel=null;render()}
  else if(act==='photoall'){S.photoAll=!S.photoAll;S.photoDel=null;render()}
  // Deleting a photo is permanent, so it takes a second tap on the same button.
  else if(act==='photodel'){if(S.photoDel===ds.p)delPhoto(ds.p);else{S.photoDel=ds.p;render()}}
  else if(act==='sugdo'){const sg=suggestions().find(x=>x.id===ds.id);if(!sg)return;const before=clone(cfg()),s=clone(cfg());sg.apply(s);putSettings(s);render();toast('Plan updated: '+sg.text,()=>putSettings(before))}
  else if(act==='gosug'){S.tab='plan';render();glideTop()}
  else if(act==='sugskip'){const s=clone(cfg());s.skipSug=Object.assign({},s.skipSug,{[ds.id]:weekStart(today())});putSettings(s);render()}
  // Missed workouts: carry them over from now on, or do one today (or rest) just this once.
  else if(act==='flowon'){const before=clone(cfg()),s=clone(cfg());s.flow=today();S.wp=null;putSettings(s);render();toast('Missed workouts carry over',()=>{S.wp=null;putSettings(before)})}
  else if(act==='makeup'){const td=today(),k=ds.k;if(!dayOf(k))return;wpSave(td,k);S.wp=null;render();glideTop();toast(`Today is ${titleOf(k)}`,()=>{S.wp=null;wpSave(td,schedOn(td))})}
  else if(act==='makeupx'){const before=clone(cfg()),s=clone(cfg());s.skipSug=Object.assign({},s.skipSug,{makeup:today()});putSettings(s);render();toast('Rest day it is',()=>putSettings(before))}
  // Tape goals: empty means no goal for that one.
  else if(act==='tapeset'||act==='tapex'){S.tapeEdit=act==='tapeset';render()}
  else if(act==='tapesave'){const before=clone(cfg()),s=clone(cfg()),t={};for(const [f] of MEAS){const v=num(($('#tg_'+f)||{}).value);if(v>=5&&v<=100)t[f]=v}
    if(Object.keys(t).length)s.tape=t;else delete s.tape;S.tapeEdit=false;putSettings(s);render();toast('Tape goals saved',()=>putSettings(before))}
  else if(act==='tapeall'){S.tapeAll=!S.tapeAll;render()}
  else if(act==='cardio'){const before=dayDoc(S.wd),d=dayDoc(S.wd);if(num(d.cardio)>0){delete d.cardio;putDay(S.wd,d);render();undoDay(S.wd,before,'cardio')}else{d.cardio=20;putDay(S.wd,d);render()}}
  else if(act==='info'){S.info=Object.assign({},S.info,{[ds.id]:!(S.info&&S.info[ds.id])});render()}
  else if(act==='welcomed'){const s=clone(cfg());s.welcomed=true;putSettings(s);render()}
  else if(act==='checkok'){const s=clone(cfg());s.checkin=weekStart(today());putSettings(s);render()}
  else if(act==='checkshow'||act==='checkhide'){S.showCheckin=act==='checkshow';render()}
  else if(act==='phase'){const p=nextPhases()[i];if(!p||!goalReached())return;const s=clone(cfg());s.profile=Object.assign({},s.profile,{goal:p.goal});s.cal=p.cal;s.pro=p.pro;s.goal=p.gw;s.phaseStart=s.calAdjOn=today();putSettings(s);toast(p.label+': targets updated');render()}
  else if(act==='preadd'){const s=clone(cfg());const ps=clone(presets());ps.push({g:'Snacks',n:'New food',c:100,p:10});s.presets=ps;putSettings(s);render()}
  else if(act==='prereset'){const s=clone(cfg());delete s.presets;putSettings(s);render()}
  else if(act==='signout'){signOut()}
  else if(act==='pwchange'){changePassword()}
  else if(act==='namesave'){saveName()}
  else if(act==='copy'||act==='copysum'){const txt=act==='copy'?JSON.stringify({settings:S.settings,days:S.days,workouts:S.workouts}):summaryText();S.copyText=null;
    Promise.resolve().then(()=>navigator.clipboard.writeText(txt)).then(()=>{S.copied=act==='copy'?'all':'sum';render();setTimeout(()=>{S.copied=false;softRender()},2500)}).catch(()=>{S.copyText=txt;render()})}
});

// ---------- swipe a sheet down to close it ----------
// Same as Done or Cancel. Starts from the header, or from anywhere once the sheet is scrolled to the top. Never from a text field.
function closeSheet(){if(S.sheet==='cam')clearSnap();S.sheet=null;S.qedit=false;render()}
let SW=null;
app.addEventListener('touchstart',e=>{
  SW=null;const sh=e.target.closest('.sheet');
  if(!sh||e.touches.length!==1||e.target.closest('input,textarea,select'))return;
  const head=!!e.target.closest('.sheethead');
  if(!head&&sh.scrollTop>0)return;
  SW={sh,head,y:e.touches[0].clientY,dy:0,on:false,t:Date.now()};
},{passive:true});
app.addEventListener('touchmove',e=>{
  if(!SW)return;
  const dy=e.touches[0].clientY-SW.y;SW.dy=dy;
  if(!SW.on){
    if(dy<-8){SW=null;return}
    if(dy>10&&(SW.head||SW.sh.scrollTop<=0))SW.on=true;else return;
  }
  e.preventDefault();
  SW.sh.style.animation='none';SW.sh.style.transition='none';SW.sh.style.transform=`translateY(${Math.max(0,dy)}px)`;
},{passive:false});
function endSwipe(){
  if(!SW)return;const s=SW;SW=null;if(!s.on)return;
  const quick=Date.now()-s.t<300&&s.dy>50;
  s.sh.style.transition='transform .18s ease-out';
  if(s.dy>110||quick){s.sh.style.transform='translateY(100%)';setTimeout(closeSheet,170)}
  else{s.sh.style.transform='translateY(0)';setTimeout(()=>{s.sh.style.transition=''},200)}
}
app.addEventListener('touchend',endSwipe);app.addEventListener('touchcancel',endSwipe);

// ---------- swipe left or right between screens ----------
// The screens sit in a row like the tab bar (except on Today's stage, which moves through the days, see swipeDay()): Today, Workout, Progress (Body, Lifts, Friends), Plan. A swipe moves one step:
// on Progress it moves between the sections first and leaves the tab past either end, landing on the section nearest the
// side you came from. Listens on the whole page, because a short screen leaves empty space below #app. Never from a text
// field, a chart (dragging along it reads it), a drag handle, the tab bar, the rest timer or an open sheet, and not from
// the screen's edges, where iOS has its own gestures.
let PS=null;const PSEC=['body','lifts','friends'],TABS=['today','workout','progress','plan'];
document.addEventListener('touchstart',e=>{
  PS=null;if(!TABS.includes(S.tab)||S.sheet||S.reorder||e.touches.length!==1)return;
  const x=e.touches[0].clientX;if(x<20||x>innerWidth-20)return;
  if(e.target.closest('input,textarea,select,.sheet,.chart,.handle,#nav,#timer'))return;
  PS={x,y:e.touches[0].clientY,t:Date.now(),day:S.tab==='today'&&!!e.target.closest('.stage')};
},{passive:true});
document.addEventListener('touchend',e=>{
  if(!PS||!e.changedTouches.length)return;const s=PS;PS=null;
  const dx=e.changedTouches[0].clientX-s.x,dy=e.changedTouches[0].clientY-s.y;
  if(Math.abs(dx)<60||Math.abs(dx)<Math.abs(dy)*1.5||Date.now()-s.t>800)return;
  if(s.day)swipeDay(dx<0?1:-1);else swipeTo(dx<0?1:-1);
},{passive:true});
// On Today's stage (the day, its session and the week strip) a swipe moves through the days instead, like its arrows:
// right goes back a day, left goes forward, and it stops at today.
function swipeDay(step){const k=addDays(S.dk,step);if(k>today())return;S.dk=k;render()}
function swipeTo(step){
  if(S.tab==='progress'){
    const cur=PSEC.includes(S.psec)?S.psec:(liftNames().length?'lifts':'body'),i=PSEC.indexOf(cur)+step;
    if(i>=0&&i<PSEC.length){S.psec=PSEC[i];S.showCheckin=false;render();glideTop();return}
  }
  const t=TABS[TABS.indexOf(S.tab)+step];if(!t)return;
  if(t==='progress')S.psec=step>0?'body':'friends';
  const b=document.querySelector(`#nav button[data-tab=${t}]`);if(b)b.click();  // same as tapping the tab
}

// ---------- drag to reorder ----------
let DR=null;
app.addEventListener('pointerdown',e=>{const h=e.target.closest('.handle');if(!h)return;const li=h.closest('.ritem');if(!li)return;e.preventDefault();DR={li,list:li.parentElement,id:e.pointerId};li.classList.add('dragging');try{h.setPointerCapture(e.pointerId)}catch(x){}});
app.addEventListener('pointermove',e=>{if(!DR||e.pointerId!==DR.id)return;e.preventDefault();const y=e.clientY;let before=null;
  for(const it of DR.list.children){if(it===DR.li)continue;const r=it.getBoundingClientRect();if(y<r.top+r.height/2){before=it;break}}
  if(before){if(before!==DR.li.nextElementSibling)DR.list.insertBefore(DR.li,before)}else if(DR.list.lastElementChild!==DR.li)DR.list.appendChild(DR.li)});
function endDrag(e){if(!DR||e.pointerId!==DR.id)return;const order=[...DR.list.children].map(x=>+x.dataset.ri);DR.li.classList.remove('dragging');DR=null;
  const w=curWorkout();if(order.length===w.ex.length&&!order.every((v,k)=>v===k)){w.ex=order.map(k=>w.ex[k]);putWorkout(w)}render()}
app.addEventListener('pointerup',endDrag);app.addEventListener('pointercancel',endDrag);

// The day changes while the app is open or in the background. Whatever was showing the old "today" moves to the new one,
// except a workout still under way at midnight, which keeps logging to the day it started.
const LIVE_MS=3*3600*1000;let dayNow=today();
const midWorkout=()=>{const w=S.wp&&S.workouts[wid(S.wd,S.wp)];return !!(w&&wLive(w)&&!w.done&&Date.now()-(w.updated||0)<LIVE_MS)};
function rollDay(){
  const was=dayNow,td=today();if(td===was)return;dayNow=td;
  if(S.dk===was)S.dk=td;
  if(S.wd===was&&!midWorkout()){S.wd=td;S.wp=null;S.exOpen=null;S.swap=null}
  if(S.loaded)softRender();
}
setInterval(rollDay,30000);

// Coming back after a while: start again at the top of Today. A fresh launch always opens on Today (S.tab starts as 'today').
// Skipped while a rest timer is running, so a workout isn't pulled out from under you.
const AWAY_MS=10*60*1000;let hiddenAt=0;
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'){hiddenAt=Date.now();return}
  const away=hiddenAt?Date.now()-hiddenAt:0;hiddenAt=0;rollDay();
  if(away<AWAY_MS||!S.loaded||TM.iv)return;
  S.tab='today';S.sheet=null;S.swap=null;S.flash=null;S.dk=today();if(!midWorkout()){S.wd=today();S.wp=null;S.exOpen=null}render();scrollTo(0,0);
});
