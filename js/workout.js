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
// ---------- the figure ----------
// Drawn like a lit sculpture: every muscle is its own top-to-bottom gradient, so the light always comes from above.
// The gradients live once in the page (FIG_DEFS). Set "m" follows the theme; set "n" is for the forest stages. 0 is a muscle
// at rest, 1 to 3 is how strongly it's lit, b is the body itself. Colors come from --m0a, --m0b and so on in app.css.
// The body is one gradient from head to toe, so the shapes it is made of meet without a visible edge. Each muscle has its own.
document.body.insertAdjacentHTML('afterbegin',`<svg class="figdefs" width="0" height="0" aria-hidden="true">${['m','n'].map(g=>`<g class="${g==='n'?'night':''}">${['b',0,1,2,3].map(i=>`<linearGradient id="${g}${i}" x1="0" y1="0" x2="0" ${i==='b'?'y2="198" gradientUnits="userSpaceOnUse"':'y2="1"'}><stop offset="0" style="stop-color:var(--m${i}a)"/><stop offset="1" style="stop-color:var(--m${i}b)"/></linearGradient>`).join('')}</g>`).join('')}</svg>`);
// Only the left half is drawn (x 0 to 50); the right half is the same thing mirrored.
const FIG_BODY=['M50.3 3 C45 3 42 6.6 41.9 11.6 C41.9 14 42.3 15.6 42.9 17.4 C43.8 21 46.2 25.4 50.3 25.4 Z','M50.3 20 L45 20 L44.4 27.6 L50.3 34 Z',
  'M50.3 26 L44.6 25.5 C44.2 30 38 33.2 30 34.9 C24 35 20 38.4 19.4 43.6 C18.8 48.6 19.6 53 20.6 57 C18.6 61 17.8 66 18.2 71 C18.2 74 17.4 77 16.4 80 C14.6 85 13.6 92 13.4 99.6 C11.8 102 11 105.6 11.6 109 C12.2 113 14 116 16.4 116.2 C18.4 116 19.6 112.6 19.4 108.6 C19.3 105.6 18.4 103 18 100.6 C19.8 95.4 22 90.6 23.8 86.2 C25.4 82 25.8 78 25.4 74.4 C27.2 70.4 28.6 65.6 28.8 61 C29.2 59.6 29.6 58.4 29.9 57.4 C30.6 63 31.4 70 32.2 76.6 C32.8 81 32.4 85.6 31.4 89.6 C29 95 27.6 102 27.4 109 C27 121 28.6 133 32 142.6 C32.8 146 32.6 149 32.2 152 C30.4 158.6 30.6 166 32 172.4 C33 177 34.4 181.4 35 185.6 C34.6 188.4 33 190.6 32 192.6 C31.4 194.6 32.4 196 34.4 196 L42 196 C43.6 195.8 44 194 43.6 192 C43 189.4 42.6 187 42.6 184.6 C43 180 44.6 175 45.6 169.6 C46.8 163 46 156.4 43.8 150.4 C43.8 148.6 44.4 147 45.2 145.4 C47.4 138 48.6 128 49.2 118 C49.4 113 49.7 110 50.3 107 Z'];
const FIG_ARMS=[
  ['sdelt','M30 35.6 C24.6 35.4 21 38.6 20.2 43.6 C19.6 48 20.6 52.6 22.6 56 C23.6 56 24.4 55.6 24.9 55 C23 51 22 46.6 22.6 42.6 C23.4 39 26 36.6 30 35.6Z'],
  ['forearms','M21 77.4 C17.8 78.8 15.8 83 15 88.6 C14.5 92.4 14.2 96 14.2 99.4 L17.2 100.2 C18.6 95.4 20.8 90.4 22.6 86 C24 82.4 24.6 79 24.2 75.8 C23.2 77 22 77.4 21 77.4Z']];
const FIG_FRONT=[...FIG_ARMS,
  ['traps','M44.8 26.5 C44 30.6 38 33.4 31 35 C35.4 36 41 36 45.6 35.6 Z'],
  ['fdelt','M31.5 36 C27 36.4 24.4 39 23.4 43 C22.8 46.5 23.6 51 25.4 54.5 C27.6 51 30.6 46 33.4 41.2 C33.4 39 32.6 37 31.5 36Z'],
  ['uchest','M49.5 37.4 C44 36.4 38 36 32.8 36.4 C34 38 34.4 39.8 34.2 41.6 C38.6 42 44.6 43.4 49.5 46.4 Z'],
  ['chest','M49.5 47.4 C44.6 44.4 38.8 43 34 42.6 C32.4 45.4 30.4 48.4 28.4 51.4 C29.6 56 33 59.6 38 60.4 C42.6 61 47 60 49.5 57.6 Z'],
  ['biceps','M25.4 55.6 C22.8 57 21.2 61 20.8 65.6 C20.6 69.6 21 73 22 75.6 C24.4 73.4 26.6 69 27.4 64 C27.9 60.6 27.2 57.4 25.4 55.6Z'],
  ['triceps','M21.4 57.4 C19.4 60.4 18.6 64.8 18.8 69 C18.9 71.4 19.4 73.6 20.4 75.4 C19.8 69 20.2 62.6 22.6 57.6Z'],
  ['obliques','M31 58 C32.4 60.4 34.6 61.8 37 62.3 L36 65 C33.8 64.4 32 62.8 31.2 60.6Z'],
  ['obliques','M31.5 62.8 C32.4 65 34 66.6 35.9 67.2 L35.5 70 C33.7 69.2 32.4 68 31.8 66Z'],
  ['obliques','M32 68.4 C33.4 70.6 35 71.6 36.6 72 L37.6 63 C38.6 63.2 39.6 63.3 40.6 63.2 C40.4 70 40.6 78 41.2 85 C41.6 89 42.4 92.4 43.6 95.4 C39.4 94.4 35.4 92 32.8 88.4 C33.8 84.6 33.8 80.6 33.2 76.6 C32.6 73.8 32.3 71 32 68.4Z'],
  ['abs','M41.8 63.2 C44.6 62.9 47.2 62 49.5 60.4 L49.5 68 C47 68.8 44.4 69 41.8 68.6Z'],
  ['abs','M41.8 69.8 C44.4 70.1 47 69.9 49.5 69.2 L49.5 76 C47 76.6 44.4 76.8 42 76.4Z'],
  ['abs','M42 77.6 C44.4 78 47 77.8 49.5 77.2 L49.5 84.6 C47 85 44.6 84.9 42.4 84.4Z'],
  ['abs','M42.5 85.6 C44.6 86.1 47 86.2 49.5 85.8 L49.5 104.6 C46.4 101 43.4 94 42.5 85.6Z'],
  ['abductors','M32.4 90.4 C30.4 94.6 29.2 99.4 29 105 C31 102 33.6 98.6 36 96 C34.6 94.4 33.2 92.4 32.4 90.4Z'],
  ['quads','M37 97 C35 104 34.4 113 35 122 C35.4 129 36.6 136 38.4 141 C40.4 137 41.6 129 41.6 120 C41.6 111.6 40 103 37 97Z'],
  ['quads','M35.6 98 C32 101.6 29.4 107.6 28.9 115.4 C28.5 124 29.8 133.6 33 141.4 C34 143.6 35.4 144.4 36.9 143.6 C34.6 137 33.6 129 33.3 121 C33 112.6 33.8 104.4 35.6 98Z'],
  ['quads','M42.8 121.6 C42.8 129.4 41.6 136.4 39.6 141.6 C40.2 144.8 42 146.4 43.8 145.6 C46 144 46.8 139.6 46.4 134.6 C46 130 44.6 125.6 42.8 121.6Z'],
  ['adductors','M38.6 97.4 C42.4 100.6 46 103.8 48.8 107.4 C49 113.6 48.4 121.6 47 128.6 C45.6 124.6 44 121 42.7 118 C42.4 110.4 41 103.4 38.6 97.4Z'],
  ['calves','M34.6 151 C32.4 156.6 31.8 163 32.8 169.6 C33.4 174.4 34.6 179 36 183 L37.6 182.6 C37.4 172 37 161 36.8 152Z'],
  ['calves','M42 151 C44.4 155 45.4 160.4 44.8 166 C44.4 170 43.4 174 42 177.4 C41.2 169 41 160 40.6 152.4Z']];
const FIG_BACK=[...FIG_ARMS,
  ['traps','M49.6 25 C47 26 45.6 27.6 44.6 30 C42 32.8 36.6 34.6 31.6 35.6 C36 38 40 41.6 42.6 46 C45.4 51.6 47.8 58 49.6 65Z'],
  ['rdelt','M31 36.2 C26 36.4 22.8 39.4 22.4 44 C22.1 48.6 22.9 52.6 24.8 55.6 C26.6 51 29.4 46 33.6 42.4 C34.6 41 34.2 38 31 36.2Z'],
  ['uback','M34.8 41.6 C38 42.6 41 45.2 42.8 48.6 C44 51 45 53.6 45.8 56.2 C41 56.6 35.6 55.2 31.2 52.6 C29.8 50.8 29.6 48.8 30.4 47 C31.6 45 33 43 34.8 41.6Z'],
  ['lats','M30.6 53.6 C35 56.6 40.6 58 46.2 57.6 C47.4 61.6 48.4 65.6 48.8 70 C47.4 75.6 44.8 80.6 41.4 85 C37.4 82.4 34.4 78.6 32.8 74 C31 67.6 30 60.4 30.6 53.6Z'],
  ['lback','M49.5 71.4 L49.5 95.4 C47.4 94 45 92.4 43.4 90 C42.8 88.4 42.4 86.8 42.2 85.4 C45.6 81.2 48 76.6 49.5 71.4Z'],
  ['obliques','M33 76.4 C34.8 80.2 37.6 83.4 41 85.8 C41.2 87.6 41.8 89.4 42.6 91 C39 91 35.4 89.8 32.6 87.6 C33.4 84 33.4 80.2 33 76.4Z'],
  ['abductors','M32.2 88.8 C35.6 91 39.4 92 43.2 92 C42 94.4 39.2 96 36 97.6 C33.4 99 31 101 29.2 103.6 C29.4 98.4 30.6 93.2 32.2 88.8Z'],
  ['glutes','M49.5 96.6 C47.6 95.4 45.8 94.2 44.4 92.8 C42.6 96 39.4 97.8 36.4 99.2 C32.2 101 29.2 104.4 28.6 109 C28.4 114 31.8 118.2 36.4 119.4 C41.4 120.4 46.6 118.6 49.5 114.6Z'],
  ['hams','M29.6 113.6 C31.4 117.8 34.4 120.2 38.4 120.8 C38 129 37.4 138 35.8 147.4 C32.6 141 30 132 29.2 123 C28.9 119.2 29.2 116 29.6 113.6Z'],
  ['hams','M39.6 120.9 C43.2 121 46.6 119.6 48.9 117.2 C48.6 127.6 47 138.6 44 147.6 C41.6 148 40 146.6 38 144.4 C39 136.6 39.6 129 39.6 120.9Z'],
  ['calves','M34.6 151 C31.8 156.4 31.2 163.6 33 170 C34.4 173 37 173.4 38.4 170.6 C39.2 164.4 38.8 157.4 37.8 151.4 C36.8 150.2 35.6 150.2 34.6 151Z'],
  ['calves','M39 151.2 C40 157.4 40.2 164.4 40 171.4 C41.4 174.6 44 174 45.2 170 C46.4 163.6 45.6 156.6 43.6 151 C42.2 149.8 40.4 150 39 151.2Z'],
  ['calves','M34.4 173.6 C35.6 176 37.6 176.4 39.3 174.6 C41 176.6 43.2 176 44.4 173.6 C43.6 177.6 42.4 181.4 41.6 185 L37 185 C36.4 181.2 35.2 177.6 34.4 173.6Z'],
  ['triceps','M25.2 56.4 C21.8 57.6 19.6 62 19.2 67 C19 70.6 19.4 73.6 20.2 76 C21.4 76.6 22.6 76.6 23.8 76 C26.2 72 28 66.4 28.1 61.6 C28 59.4 27 57.4 25.2 56.4Z']];
// Muscles that sit deeper or aren't tracked: the neck and the kneecaps, drawn as part of the body so the outline reads as a person.
const FIG_PLAIN={front:['M45.6 21 C46 25.4 47.6 30 49.7 34.2 L49.7 36 C47.4 35.8 46 35.4 45.4 34.6 C45.6 30 45.4 25.4 45.6 21 Z','M36.8 145.6 C38.6 144.8 40.6 145.2 41.6 146.6 C41.6 148.6 40.6 150.2 39 150.4 C37.4 150 36.6 148 36.8 145.6 Z'],back:[]};
// lv: {muscle: 0..3}. opts.side: 'front' or 'back' for one figure, otherwise both. opts.night: for the forest stage.
// opts.box: the part of the figure to show, as an SVG viewBox. opts.tap makes muscles tappable (data-mus); opts.sel outlines one.
function bodySVG(lv,cls,opts={}){
  const g=opts.night?'n':'m',one=(list,plain)=>{
    const half=`<g fill="url(#${g}b)">${FIG_BODY.map(d=>`<path d="${d}"/>`).join('')}</g><g class="seam">${plain.map(d=>`<path d="${d}" fill="url(#${g}0)"/>`).join('')}${list.map(([k,d])=>`<path d="${d}" fill="url(#${g}${Math.min(3,lv[k]||0)})"${opts.tap?` data-mus="${k}"`:''}${lv[k]||opts.sel===k?` class="${lv[k]?'lit':''}${opts.sel===k?' msel':''}"`:''}/>`).join('')}</g>`;
    return `<g>${half}</g><g transform="matrix(-1 0 0 1 100 0)">${half}</g>`};
  const F=()=>one(FIG_FRONT,FIG_PLAIN.front),B=()=>one(FIG_BACK,FIG_PLAIN.back);
  return `<svg class="${cls}" viewBox="${opts.box||(opts.side?'10 1 80 197':'10 1 176 197')}" aria-hidden="true">${opts.side==='back'?B():F()}${opts.side?'':`<g transform="translate(96 0)">${B()}</g>`}</svg>`;
}
// Which side of the body a set of lit muscles is mostly on, for the places that only have room for one figure.
const FIG_BACKSIDE=['traps','rdelt','uback','lats','lback','glutes','hams','triceps','calves'],FIG_FRONTSIDE=['uchest','chest','fdelt','biceps','abs','obliques','quads','adductors','calves'];
const figSide=lv=>{const sum=ks=>ks.reduce((a,k)=>a+Math.max(0,(lv[k]||0)-1),0);return sum(FIG_BACKSIDE)>sum(FIG_FRONTSIDE)?'back':'front'};
// The large figure on a stage, framed on what's being trained: the torso, the legs on a leg day, or the whole body when
// it's a real mix. show asks for one of them by name. Legs show from the front, unless the session is all hamstrings and glutes.
const FIG_LEGS=['quads','hams','glutes','adductors','calves'],FIG_CORE=['abs','obliques','lback'];
function stageFig(lv,show=''){
  let legs=0,top=0;for(const k in lv){const n=Math.max(0,lv[k]-1);if(FIG_LEGS.includes(k))legs+=n;else if(!FIG_CORE.includes(k))top+=n}
  const share=legs+top?legs/(legs+top):0,frame=show||(share>=.65?'legs':share>=.3?'whole':'torso');
  const side=frame==='legs'?(lv.quads||0)>=2||(lv.quads||0)>=Math.max(lv.hams||0,lv.glutes||0)?'front':'back':figSide(lv);
  return `<div class="stagefig ${frame}">${bodySVG(lv,'',{night:true,side,box:frame==='legs'?'14 82 72 100':''})}</div>`;
}
// How strongly each muscle is lit for a list of exercises, by its share of the sets. top: main muscles with their sets, most first.
function musLevels(ex){
  const sc={},pc={},lv={};
  for(const e of ex||[]){const mm=musFor(e.n);if(!mm)continue;const n=Array.isArray(e.sets)?e.sets.length:num(e.s)||0;mm.p.forEach(k=>{sc[k]=(sc[k]||0)+n;pc[k]=(pc[k]||0)+n});mm.s.forEach(k=>{sc[k]=(sc[k]||0)+n*.5})}
  const mx=Math.max(0,...Object.values(sc));for(const k in sc){const r=mx?sc[k]/mx:0;lv[k]=r>=.6?3:r>=.3?2:1}
  return {lv,top:Object.entries(pc).sort((a,b)=>b[1]-a[1])};
}
function exFig(name){const mm=musFor(name);if(!mm)return '';const lv={};mm.s.forEach(k=>lv[k]=1);mm.p.forEach(k=>lv[k]=3);return bodySVG(lv,'mfig',{side:figSide(lv)})}
// The top of the Workout tab: pick the day and session, then what it is, the muscles it's for, and how far along you are.
function workoutStage(w,id,picker){
  const {lv,top}=musLevels(w.ex),live=wLive(w),done=w.ex.reduce((a,e)=>a+e.sets.filter(s=>s.d).length,0),all=w.ex.reduce((a,e)=>a+e.sets.length,0),lowSleep=num((S.days[w.date]||{}).sleep)&&num(S.days[w.date].sleep)<6,[name,sub]=stageName(w.title);
  const acts=S.reorder?'':[live&&!w.done&&!w.off?`<button class="small ${lowSleep?'primary':''}" data-act="offask">Off day</button>`:'',live?`<button class="small" data-act="wreset">${done||w.done?'Reset':'Undo start'}</button>`:'',`<button class="small withico" data-act="reorder">${ico('order')}Reorder</button>`].join('');
  return `<section class="stage night wstage ${live?'live':''}">${stageFig(lv)}${picker}
    <div class="stagetxt"><h2>${esc(name)}</h2><div class="muted">${sub?esc(sub)+'<br>':''}${live?`${done} of ${all} sets${w.done?' · finished ✓':''}`:`${w.ex.length} lifts · ${all} sets`}</div></div>
    ${live?bar(done,all||1):top.length?`<ul class="mlist" aria-label="Sets per muscle in this session">${top.slice(0,6).map(([k,n])=>`<li><span>${MUS_NAME[k]}</span><span>${n}</span></li>`).join('')}</ul>`:''}
    ${w.done?summary(w,id,done):''}${acts?`<div class="row wrap actions">${acts}</div>`:''}
    ${live||S.reorder?'':'<button class="primary big" data-act="wstart">Start workout</button>'}</section>`;
}

function viewWorkout(){
  if(!S.wp)S.wp=wpFor(S.wd);
  const P=PROG(),lbl=k=>{const dn=P.sched.map((x,i)=>x===k?DAYNAMES[i]:null).filter(Boolean);return P.days[k].t+(dn.length&&!flowOn()?` (${dn.join(', ')})`:'')};
  const opts=[...P.order.filter(k=>P.days[k]).map(k=>[k,lbl(k)]),['rest','Rest day']];
  if(S.wp!=='rest'&&!P.days[S.wp]){const lw=S.workouts[wid(S.wd,S.wp)];if(lw)opts.unshift([S.wp,lw.title||'Logged workout']);else S.wp='rest'}
  const picker=`<div class="wsel"><input type="date" id="wdate" value="${S.wd}" max="${today()}" aria-label="Date"><select id="wprog" aria-label="Session">${opts.map(([v,l])=>`<option value="${esc(v)}" ${S.wp===v?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`;
  if(S.wp==='rest')return `<section class="stage night wstage"><div class="stagefig">${bodySVG({},'',{night:true,side:'back'})}</div>${picker}<div class="stagetxt"><h2>Rest day</h2><p class="muted" style="max-width:270px">Recovery is when you grow. Get a walk in or hit 8–10k steps, eat your protein, and sleep 7.5+ hours.</p><p class="muted">Want to train anyway? Pick a session above.</p></div></section>`;
  const w=curWorkout(),id=wid(w.date,w.prog);
  let h=workoutStage(w,id,picker);
  if(S.reorder){
    h+=`<div class="card"><div class="row between"><h2 style="margin:0">Drag to match your order</h2><button class="small primary" data-act="reorder">Done</button></div>
      <ul class="list" id="rlist" style="margin-top:6px">${w.ex.map((e,i)=>{const d=e.sets.filter(x=>x.d).length;return `<li class="ritem" data-ri="${i}"><span class="handle" aria-label="drag">${ico('grip')}</span><div class="grow">${esc(e.n)}<div class="muted">${d}/${e.sets.length} sets</div></div><button class="small icon" data-act="mv" data-i="${i}" data-v="-1" ${i===0?'disabled':''} aria-label="Move up">${ico('up')}</button><button class="small icon" data-act="mv" data-i="${i}" data-v="1" ${i===w.ex.length-1?'disabled':''} aria-label="Move down">${ico('down')}</button></li>`}).join('')}</ul>
      <div class="muted" style="margin-top:6px">Only changes today’s workout. Next week starts in the planned order again.</div></div>`;
    return h;
  }
  // Before you start, every exercise stays folded (you can still tap one to open it) and Start workout is the main button.
  // Once started, one exercise is open at a time and it follows you: the first one with sets left, unless you tap another.
  const live=wLive(w),pick=S.exOpen!=null&&w.ex[S.exOpen]?S.exOpen:-1;
  const open=live&&pick<0?w.ex.findIndex(setsLeft):pick;
  if(live&&!w.done){
    if(isOff(w))h+=`<div class="banner" style="margin:0">Off day: ${w.off==='light'?'about 10% lighter on the heavy lifts':'one less set on each exercise'}. Next time aims from your last normal session.${w.off==='light'?' <button class="small link" data-act="offday" data-v="normal">Back to normal</button>':''}</div>`;
    else{const k=offTrigger(w,id);if(k!=null||S.offAsk)h+=offCard(w,k)}
  }
  w.ex.forEach((e,i)=>{h+=exCard(w,id,i,i===open)});
  if(S.addEx){const pk=addPick(),d=addDefaults(S.addNew?'':pk);
    h+=`<div class="card"><div class="row between" style="margin-bottom:10px"><h2 style="margin:0">Add exercise</h2><button class="small" data-act="axclose">Cancel</button></div>${addPicker(pk)}<div class="grid3" style="margin-top:8px"><input id="axs" type="number" inputmode="numeric" value="${d.s}" placeholder="sets" aria-label="Sets"><input id="axr" value="${esc(d.r)}" placeholder="reps (8-12)" aria-label="Rep range"><button class="primary" data-act="axadd">Add</button></div></div>`}
  else h+=`<div class="addrow"><button class="withico" data-act="axopen">${ico('plus')}Add exercise</button></div>`;
  h+=cardioCard(w.date);
  h+=`<div class="finrow"><button class="${live&&!w.done?'primary ':''}big" data-act="finish">${w.done?'Update finished workout':'Finish workout'}</button></div>`;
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
const targetOf=(w,id,e)=>{const last=lastFor(e.n,w.date,id,w.prog),stall=stallOf(e.n,w.date,id,w.prog),ex=withJump(e,w.prog);
  let tg=targetFor(last,ex,stall);if(tg&&offLight(w,e))tg=tg.map(t=>t.w>0&&!t.add?{w:offLower(t.w,ex),r:t.r}:t);return {last,stall,tg}};
// ---------- off days ----------
// When the first 2 sets of the day's first lift both come in under target (2+ reps short at the target weight, or a
// lighter weight), the workout asks whether today is an off day. w.off: 'light' = about 10% off the heavy lifts (rest of
// 2:00 or more in the program) with the same reps; isolation lifts keep their weight. 'sets' = one less set on every
// exercise left. 'no' = keep going. Only today changes, and lastFor/targetOf skip off days afterwards.
const heavyEx=e=>num(e.rest)>=120;
const offLight=(w,e)=>w.off==='light'&&heavyEx(e);
// About 10% lighter, in whole jumps (a plate a side on the Smith, a pin on a stack), so the weight exists.
function offLower(wt,ex){const j=jumpFor(ex,wt),n=Math.max(1,Math.round(wt*0.1/j));return Math.max(0,wt-n*j)}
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
  let W=pw!=null?(t&&pt?Math.max(0,(t.w||0)+pw-(pt.w||0))||'':pw):(t&&t.w?t.w:'');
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
  if(!open)return `<button class="card exrow ${done===e.sets.length?'exdone':''}" data-act="exopen" data-i="${i}"><span class="grow"><b>${tag}${esc(e.n)}</b><span class="muted">${done===e.sets.length?setsDone(e).map(s=>`${wText({w:num(s.w)||0},e.n)}×${s.r}`).join(' · '):tg?targetText(tg,e.n):`${e.sets.length} × ${esc(e.r)}`}</span></span><span class="excount">${done===e.sets.length?ico('check'):`${done}/${e.sets.length}`}</span></button>`;
  const now=e.sets.findIndex(s=>!s.d),inp=(j,f,s,cls='')=>{const t=tg&&tg[j];return `<input class="${cls}" type="number" inputmode="${f==='w'?'decimal':'numeric'}" ${f==='w'?'step="2.5"':''} data-w="${i}" data-s="${j}" data-f="${f}" value="${s[f]}" placeholder="${f==='w'?(t?(t.w?(t.add||bwLift(e.n)?'+'+t.w:t.w):'BW'):'lbs'):(t?t.r:'reps')}" aria-label="Set ${j+1} ${f==='w'?'weight':'reps'}">`};
  const stepper=(j,f,s,unit,by)=>`<div class="stp"><button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-v="-${by}" aria-label="${by} less">${ico('minus')}</button><label>${inp(j,f,s)}<span>${unit}</span></label><button data-act="step" data-i="${i}" data-j="${j}" data-f="${f}" data-v="${by}" aria-label="${by} more">${ico('plus')}</button></div>`;
  let h=`<div class="card exopen ${done===e.sets.length?'exdone':''}"><div class="exhead"><div class="grow"><div class="exname">${tag}${esc(e.n)}</div><div class="muted">${e.sets.length} × ${esc(e.r)} · rest ${Math.floor(restOf(w,e)/60)}:${pad(restOf(w,e)%60)}</div>`;
  // The program note stays on one line; tap it to read the rest.
  {const nt=exNote(w,e),k=liftKey(e.n),op=S.noteOpen&&S.noteOpen[k];if(nt)h+=`<div class="exnote muted ${op?'open':''}" data-act="notetog" data-k="${esc(k)}" role="button" tabindex="0" aria-expanded="${op?'true':'false'}">${esc(nt)}</div>`}
  // Last time, then today's target with its reason in a few words ("+1 rep", "+10 lbs"). Off days and stalls get one short line.
  const why=offLight(w,e)||w.off==='light'?offHint(e,tg):hint(last,withJump(e,w.prog),stall),line=!tg||!last||/class="warn"|^Off day/.test(why);
  h+=`<div class="exmeta"><div class="muted">${last?`Last ${short(last.date)}: ${targetText(last.sets.map(s=>({w:num(s.w)||0,r:num(s.r)})),e.n)}`:'No history yet.'}</div>`
    +(tg?`<div class="target">Today: <b>${targetText(tg,e.n)}</b>${line?'':` <span class="why">${why}</span>`}</div>`:'')
    +(line&&why?`<div class="hint">${why}</div>`:'')
    +(tiredIn(w,e.n)?`<div class="muted" style="margin-top:4px">Tired from ${esc(w.tired[liftKey(e.n)])} earlier: next time’s target stays put.</div>`:'')
    +`</div>`;
  h+=`</div>${exFig(e.n)}</div>`;
  if(S.swap===i){const {mine,more}=swapChoices(e),pick=S.swapNew?'__new':S.swapPick||mine[0]||more[0];
    h+=`<div class="banner">${swapPicker(e)}<div class="muted swapprev" style="margin-top:8px">${swapPreview(w,i,pick)}</div><div class="row wrap" style="margin-top:8px">${e.ti!=null?`<button class="small" data-act="swapall" data-i="${i}">Always</button>`:''}<button class="small primary" data-act="swapone" data-i="${i}">Today only</button><button class="small" data-act="exdel" data-i="${i}">Remove exercise</button><button class="small link" data-act="swapx">Cancel</button></div></div>`}
  h+=`${warmLine(w,i,tg)}<div class="setlist">`;
  e.sets.forEach((s,j)=>{
    // The set you're on gets big − / + controls and a wide Done button. The others stay as compact rows you can still edit.
    if(j===now)h+=`<div class="setnow"><div class="setlabel">Set ${j+1} of ${e.sets.length}</div><div class="stps">${stepper(j,'w',s,'lbs',5)}${stepper(j,'r',s,'reps',1)}</div><div class="plates" id="pl${i}" data-j="${j}">${platesLine(w,i,j)}</div><button class="primary big" data-act="setdone" data-i="${i}" data-j="${j}">Done</button></div>`;
    else h+=`<div class="setrow ${s.d?'isdone':''}"><span>${j+1}</span>${inp(j,'w',s)}${inp(j,'r',s)}<button data-act="setdone" data-i="${i}" data-j="${j}" aria-label="${s.d?`Set ${j+1} done. Tap to undo`:`Set ${j+1} done`}">${s.d?ico('check'):'Done'}</button></div>`});
  return h+`</div><div class="row wrap exfoot"><button class="small" data-act="setadd" data-i="${i}">+ Set</button><button class="small" data-act="setdel" data-i="${i}">− Set</button><button class="small" data-act="rest" data-v="${restOf(w,e)}">Rest timer</button><button class="small" data-act="swap" data-i="${i}">Swap</button></div></div>`;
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
  return `<div class="finish"><div class="gauges"><div class="gauge"><span>Total volume</span><b>${fmt(vol)}</b><small>lbs</small></div>${mins?`<div class="gauge"><span>Time</span><b>${mins}</b><small>min</small></div>`:''}${dv!=null?`<div class="gauge"><span>Volume change</span><b>${dv>=0?'+':'−'}${Math.abs(dv)}%</b><small>vs ${short(prev[1].date)}, same lifts</small></div>`:''}</div>${prs.length?`<div class="good">New bests: ${prs.map(esc).join(', ')}</div>`:''}</div>`;
}

// Weigh-ins and their 7-day average for the last `days` days.
function weightSeries(days=90){
  const end=today(),start=addDays(end,1-days),dots=[],avgp=[];
  for(let i=0;i<days;i++){const k=addDays(start,i),w=num(S.days[k]&&S.days[k].weight);if(w)dots.push([i,w,`${short(k)} · ${r1(w)} lbs`]);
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
// What you've eaten a day on average from `from` up to `end` (not counting `end`), next to the target: {cal, pro, gap, n}.
// gap is cal minus the target. Half-logged days (under DAY_MIN) are left out. Null when under 60% of the days, or under 7, have food.
const EAT_GAP=150;
function intake(from,end){
  const c=[],p=[];let n=0;for(let k=from;k<end;k=addDays(k,1)){n++;const f=foodTotals(S.days[k]||{});if(f.c>=DAY_MIN){c.push(f.c);p.push(f.p)}}
  if(c.length<7||c.length<n*0.6)return null;
  return {cal:Math.round(avg(c)/10)*10,pro:Math.round(avg(p)),gap:avg(c)-T().cal,n:c.length};
}
// The trend against the goal's weekly range. A calorie change is only suggested when the trend is clearly outside the
// range (by 1.5 standard errors), and the trend without the last 4 days says the same, so a few salty or heavy-carb days
// at the end don't move your calories. In a simulation with realistic daily swings (and ±2.5 lb water spikes) this almost
// never pointed the wrong way; comparing one week with the next did about 1 time in 5.
// The target only moves if you've been eating it: when what you logged is 150+ cal off the target in the direction that
// explains the trend, the advice is to hit the target first (eat: true, adj 0). A new number wouldn't fix that.
// Returns {A,B,ch,ok,text,adj,eat}: A and B are the 7-day averages (shown), ch the trend in lbs/week, adj +150, −150 or 0.
const TREND_K=1.5;
function trendBand(g,A){return g==='cut'?[-A*0.01,-A*0.005]:g==='maintain'?[-0.25,0.25]:[0.25,0.5]}
function weightTrend(end){
  const wv=d=>num(d.weight),a=win(end,7,wv),b=win(addDays(end,-7),7,wv),A=avg(a),B=avg(b),g=goalOf();
  const o={A,B,ch:null,ok:null,adj:0,text:'Weigh in 3+ mornings a week (after the bathroom, before eating) to see a trend.'};
  const f=trendFit(end);
  if(!f){const ch=cfg().calAdjOn||cfg().calAdj;if(a.length>=3)o.text=ch&&ch>addDays(end,-14)?'Calories changed recently. The trend shows after 2 weeks of weigh-ins.':'Keep weighing in. The trend shows after 2 weeks of weigh-ins.';return o}
  const [lo,hi]=trendBand(g,A||f.b),r=f.b,lw=v=>`${r1(Math.abs(v))} lbs/wk`,over=`over ${Math.round(f.days/7)>=2?Math.round(f.days/7)+' weeks':f.days+' days'}`;
  const f2=trendFit(end,addDays(end,-4)),out=x=>!x?0:x.b+TREND_K*x.se<lo?-1:x.b-TREND_K*x.se>hi?1:0,side=out(f)===out(f2)?out(f):0;
  const below=side<0,above=side>0,ate=side?intake(f.from,end):null;
  const say=(ok,head,tail,adj=0)=>{const off=!!ate&&ate.gap*adj<0&&Math.abs(ate.gap)>=EAT_GAP;
    return Object.assign(o,{ch:r,ok,adj:off?0:adj,eat:off,text:head+(off?`. You’ve averaged ${fmt(ate.cal)} cal, ${fmt(Math.abs(ate.gap))} ${ate.gap<0?'under':'over'} your ${fmt(T().cal)} target, so hit the target before changing it.`:tail)})};
  const aim=g==='cut'?`aim ${r1(-hi)}–${r1(-lo)} lbs/wk`:g==='maintain'?'aim to hold steady':'aim 0.25–0.5';
  const verb=r>=0?'Gaining':'Losing',now=`${verb} ${lw(r)} ${over}`;
  if(g==='cut'){
    if(below)return say(false,now,`: faster than ${r1(-lo)} lbs/wk risks muscle. Eat about 150 cal more.`,150);
    if(above)return say(false,`${now} (${aim})`,'. Eat about 150 cal less.',-150)}
  else if(g==='maintain'){
    if(above)return say(false,now,'. Eat about 150 cal less.',-150);
    if(below)return say(false,now,'. Eat about 150 cal more.',150)}
  else{
    if(below)return say(false,`${now} (${aim})`,'. Add about 150 cal.',150);
    if(above)return say(false,now,': too fast, more of it is fat. Cut about 150 cal.',-150)}
  if(r>=lo&&r<=hi)return say(true,now,'. On track.');
  return say(null,`${now} (${aim})`,'. Too close to call with normal day-to-day swings, so keep going.');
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
