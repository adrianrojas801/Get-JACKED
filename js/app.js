"use strict";
// Start-up: the Supabase data layer, account, automatic steps, reminders, sign-in, and loading.
// Loaded by index.html in a fixed order (see the <script> tags there). All files share one global scope.

// ---------- Supabase data layer (same interface the tracker already uses) ----------
const CFG=window.GJ_CONFIG||{};
const SB=(window.supabase&&CFG.url&&CFG.key)?window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const AUTH_HASH=location.hash||'';
const NEEDS_PW=/type=(invite|recovery)/.test(AUTH_HASH);
const ME={user:null,profile:null};
function dbErr(e){const st=e&&(e.status||e.code);if(st===401||st==='401'||st==='PGRST301'||st==='42501')return {code:'invalid_argument',message:String(e.message||e)};
  const msg=String((e&&e.message)||e);return {code:navigator.onLine===false||/failed to fetch|networkerror|load failed|network request failed/i.test(msg)?'offline':'unavailable',message:msg}}
// How it stays in step with the server:
//  - the first pull of each kind of doc gets all of them, a page at a time (the API returns at most 1,000 rows a request)
//  - after that a pull asks only for docs changed since the newest one it has seen, so coming back to the app is quick on
//    a weak signal; everything is fetched again if the last full pull is over FULL_EVERY old
//  - a live change arrives with its data and is applied as is, with no extra download
//  - an answer that was already on its way when this phone saved the same doc is out of date, so it's dropped (`wrote`)
// updated_at is set by the database (touch_docs), so a phone with a wrong clock can't hide a change.
const PAGE=1000,OVERLAP_MS=2*60000,FULL_EVERY=12*3600000,ECHO_MS=15000;
function makeDb(uid){
  const L={days:[],workouts:[],settings:[]},timers={},mark={},fullAt={},busy={},again={},wrote={};
  const snapOf=(rows,full)=>{const docs=rows.map(r=>({id:r.id,exists:true,data:()=>r.data,metadata:{fromCache:false,hasPendingWrites:false}}));return {docs,full,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>[]}};
  const emit=(coll,rows,full)=>{const qs=snapOf(rows,full);for(const f of L[coll])f.next(qs)};
  async function pull(coll){
    if(busy[coll]){again[coll]=true;return}
    busy[coll]=true;
    const t0=Date.now(),full=!mark[coll]||Date.now()-fullAt[coll]>FULL_EVERY,rows=[];let err=null;
    try{for(let from=0;;from+=PAGE){
      let q=SB.from('docs').select('id,data,updated_at').eq('coll',coll);
      if(!full)q=q.gt('updated_at',new Date(Date.parse(mark[coll])-OVERLAP_MS).toISOString());
      const {data,error}=await q.order('id').range(from,from+PAGE-1);
      if(error){err=error;break}
      rows.push(...(data||[]));if((data||[]).length<PAGE)break}}
    catch(e){err=e}
    busy[coll]=false;
    if(err)for(const f of L[coll])f.err&&f.err(dbErr(err));
    else{
      for(const r of rows)if(r.updated_at&&(!mark[coll]||Date.parse(r.updated_at)>Date.parse(mark[coll])))mark[coll]=r.updated_at;
      if(full)fullAt[coll]=Date.now();
      const ok=rows.filter(r=>!((wrote[coll+'/'+r.id]||0)>=t0));if(ok.length<rows.length)again[coll]=true;
      if(full||ok.length)emit(coll,ok,full)}
    if(again[coll]){again[coll]=false;later(coll)}
  }
  const later=coll=>{clearTimeout(timers[coll]);timers[coll]=setTimeout(()=>pull(coll),250)};
  const pullAll=()=>{for(const c of Object.keys(L))if(L[c].length)later(c)};
  // A big doc can arrive without its data, and just after a save the event may be about an older save of the same doc.
  // Both are fetched with the next pull instead.
  const live=p=>{const r=p.new||{},c=r.coll||(p.old&&p.old.coll);if(!c||!L[c])return pullAll();
    if(r.id&&r.data&&typeof r.data==='object'&&Date.now()-(wrote[c+'/'+r.id]||0)>ECHO_MS)emit(c,[{id:r.id,data:r.data}],false);else later(c)};
  let joined=false;
  try{SB.channel('docs-'+uid).on('postgres_changes',{event:'*',schema:'public',table:'docs',filter:'user_id=eq.'+uid},live)
    .subscribe(st=>{if(st!=='SUBSCRIBED')return;if(joined)pullAll();joined=true})}catch(e){}   // reconnected: catch up on what was missed
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pullAll()});
  window.addEventListener('online',pullAll);
  const doc=path=>{const [coll,id]=path.split('/');return {
    id,path,
    async get(){const t0=Date.now(),{data,error}=await SB.from('docs').select('data').eq('coll',coll).eq('id',id).maybeSingle();if(error)throw dbErr(error);return {id,exists:!!data,stale:(wrote[path]||0)>t0,data:()=>data?data.data:undefined,metadata:{fromCache:false,hasPendingWrites:false}}},
    async set(d){const {error}=await SB.from('docs').upsert({user_id:uid,coll,id,data:d,updated_at:new Date().toISOString()},{onConflict:'user_id,coll,id'});wrote[path]=Date.now();if(error)throw dbErr(error)},
    async update(p){const {error}=await SB.rpc('patch_doc',{p_coll:coll,p_id:id,p_patch:p});wrote[path]=Date.now();if(error)throw dbErr(error)},
    onSnapshot(next,err){L[coll].push({next:qs=>{const d=qs.docs.find(x=>x.id===id);if(!d&&!qs.full)return;next(d?{id,exists:true,data:d.data,metadata:qs.metadata}:{id,exists:false,data:()=>undefined,metadata:qs.metadata})},err});pull(coll);return ()=>{}}
  }};
  const collection=coll=>{const q={where:()=>q,orderBy:()=>q,limit:()=>q,doc:id=>doc(coll+'/'+id),onSnapshot(next,err){L[coll].push({next,err});pull(coll);return ()=>{}}};return q};
  return {doc,collection,pullAll};
}

// ---------- account ----------
function accountUI(){
  if(!ME.user)return '';
  const nm=(ME.profile&&ME.profile.display_name)||'';
  return `<div class="card"><h2>Account</h2><div class="muted">Signed in as ${esc(ME.user.email||'')}${ME.profile&&ME.profile.is_admin?' · admin':''}</div>
   <label class="f" style="margin-top:10px">Display name<input id="acname" value="${esc(nm)}" maxlength="40"></label>
   <div class="row" style="margin-top:8px"><button class="small" data-act="namesave">Save name</button><span class="muted">${esc(S.nameMsg||'')}</span></div>
   <label class="f" style="margin-top:12px">New password<input id="acpw" type="password" autocomplete="new-password" placeholder="at least 8 characters"></label>
   <div class="row" style="margin-top:8px"><button class="small" data-act="pwchange">Change password</button><span class="muted">${esc(S.pwMsg||'')}</span></div>
   <label class="check" style="margin-top:14px"><input type="checkbox" id="acboard" ${sharing()?'checked':''}> Show me on the board</label>
   <div class="muted" style="margin-top:4px">Shares weekly totals: workouts, protein days, steps, strength change and your latest session. Never your food, weight or lifts.</div>
   ${S.outAsk&&unsent()?`<div class="err" style="margin-top:14px">Some changes haven’t been sent yet. Signing out now loses them.</div>`:''}<button class="small" data-act="signout" style="margin-top:${S.outAsk&&unsent()?8:14}px">${S.outAsk&&unsent()?'Sign out anyway':'Sign out'}</button></div>`;
}
async function saveName(){const v=($('#acname').value||'').trim().slice(0,40);const {error}=await SB.from('profiles').update({display_name:v}).eq('id',ME.user.id);S.nameMsg=error?'Couldn’t save the name.':'Saved ✓';if(!error&&ME.profile)ME.profile.display_name=v;render()}
async function changePassword(){const v=$('#acpw').value||'';if(v.length<8){S.pwMsg='Use at least 8 characters.';return render()}const {error}=await SB.auth.updateUser({password:v});S.pwMsg=error?(error.message||'Couldn’t change it.'):'Password changed ✓';render()}
// Signing out clears this phone's copy, so anything unsent would be gone. Try to send it first, and ask again if it won't go.
async function signOut(){
  flushAll();for(let i=0;i<15&&unsent();i++)await sleep(200);
  if(unsent()&&!S.outAsk){S.outAsk=true;render();return}
  forgetCopy();try{await SB.auth.signOut()}catch(e){}location.replace(location.pathname);
}

// ---------- automatic steps and sleep (an iOS Shortcut posts raw Health samples with a personal token) ----------
// Steps go to log_step_samples() and sleep to log_sleep(). Both get raw samples and do the math on the server:
// steps are merged across iPhone and Apple Watch the way the Health app does, so nothing is counted twice.
// log_steps() (a single summed number) still works for Shortcuts set up before this, but double counts with a Watch.
async function loadStepLink(){try{const {data}=await SB.from('step_tokens').select('created_at,last_used').maybeSingle();S.stepLink=data||false}catch(e){S.stepLink=false}if(S.tab==='account')softRender()}
async function newStepLink(){const {data,error}=await SB.rpc('new_steps_token');if(error||!data){S.stepMsg='Couldn’t make the link. Try again in a minute.';return render()}S.stepMsg='';S.stepTok=data;S.stepLink={created_at:new Date().toISOString(),last_used:null};render()}
async function stopStepLink(){try{await SB.from('step_tokens').delete().eq('user_id',ME.user.id)}catch(e){}S.stepTok=null;S.stepLink=false;render()}
const copyRow=(label,v)=>`<label class="f" style="margin-top:8px">${label}<span class="row"><input readonly value="${esc(v)}" class="grow"><button class="small" type="button" data-act="cp" data-cp="${esc(v)}">Copy</button></span></label>`;
// The Repeat that turns each Health sample into one line of text, spelled out tap by tap (people build this on a phone).
// parts: the sample details, in order, joined by |.
const repeatSteps=parts=>`<li>Search for <b>Repeat with Each</b> and add it under Find Health Samples. It should say <b>Repeat with each item in Health Samples</b>.</li>
     <li>Search for <b>Text</b> and add it. Press and hold it, and drag it <b>between</b> “Repeat with each item in” and “End Repeat”.</li>
     <li>Fill in the Text box with ${parts.length} details from <b>Repeat Item</b>, with a <code>|</code> between them and no spaces:
      <ul>
       <li>Tap inside the box. In the bar above the keyboard, tap <b>Repeat Item</b>. Don’t see it? Swipe that bar left. Still not there? Tap <b>Select Variable</b>, then tap the “Repeat with each item in” block. Don’t pick “Health Samples”: that’s the whole list.</li>
       <li>Tap the blue <b>Repeat Item</b> bubble and pick <b>Start Date</b>. In the same menu set <b>Date Format</b> to <b>ISO 8601</b> and turn on <b>Include ISO 8601 Time</b>.</li>
       <li>Type <code>|</code> (tap <b>123</b>, then <b>#+=</b>).</li>
       <li>Add Repeat Item again, tap it, pick <b>End Date</b>, same ISO 8601 settings. Type <code>|</code>.</li>
       <li>Add Repeat Item again and leave it on <b>Value</b> (the menu shows a check next to Value; the bubble still says “Repeat Item”, which is fine).${parts.includes('Source')?' Type <code>|</code>, add Repeat Item once more, tap it and pick <b>Source</b>.':''}</li>
      </ul>
      It should read <b>${parts.join('|')}</b>.</li>
     <li>Search for <b>Combine Text</b> and drag it just under <b>End Repeat</b>. Set it to <b>Repeat Results</b> with <b>New Lines</b>.</li>`;
const repeatTip=`<p class="muted">If you can’t pick a detail inside the Text action, add <b>Get Details of Health Sample</b> (and <b>Format Date</b> for the dates) before the Text instead.</p>`;
const urlTip=end=>`Copy the URL with the button below instead of typing it: it must end in <code>${end}</code> exactly.`;
// tok: true while the token is on screen (first setup), false when changing a Shortcut that already works.
function stepsHelp(tok){
  return `<ol class="plain" style="padding-left:20px">
     ${tok?'<li>Open the <b>Shortcuts</b> app, tap <b>+</b> and name it “Send steps”.</li>':''}
     <li>${tok?'Add <b>Find Health Samples</b> with':'In <b>Find Health Samples</b>, set'} <b>Type is Steps</b> and <b>Start Date is in the last 2 days</b>. Two days means the first run each morning finishes yesterday’s count. Leave <b>Group by</b> on <b>None</b>: grouping adds your iPhone and Watch together.${tok?' Allow Health access if asked.':' Delete the <b>Calculate Statistics</b> action if you have one.'}</li>
     ${repeatSteps(['Start Date','End Date','Value','Source'])}
     ${tok?'<li>Add <b>Date</b> and leave it on <b>Current Date</b>. Then add <b>Format Date</b>, set Date Format to <b>Custom</b> and type <code>yyyy-MM-dd</code>.</li>':''}
     <li>${tok?'Add <b>Get Contents of URL</b>. '+urlTip('log_step_samples')+' Tap the <b>&gt;</b> next to it, set Method to <b>POST</b>, and under Headers add <code>apikey</code> with the key below.':'In the steps <b>Get Contents of URL</b>, replace the URL with the one below. '+urlTip('log_step_samples')}</li>
     <li>${tok?'Set Request Body to <b>JSON</b> and add three Text fields: <code>p_token</code> (the token below), <code>p_samples</code> (pick <b>Combined Text</b>) and <code>p_date</code> (pick <b>Formatted Date</b>).':'Tap the <b>&gt;</b> next to the URL. Under Request Body, swipe left on <code>p_steps</code> to delete it, tap <b>Add new field → Text</b>, type <code>p_samples</code> and pick <b>Combined Text</b> as the value. Keep <code>p_token</code> and <code>p_date</code>.'}</li>
     <li>Tap ▶. You should see something like <b>ok: 6200 steps</b>. Compare it with today’s Steps in the Health app: they should be close.</li>
     ${tok?'<li>Open the <b>Automation</b> tab, tap <b>+</b>, choose <b>App</b>, and pick an app you open every day, ideally one you use before bed. Set it to <b>Is Opened</b>, choose <b>Run Immediately</b>, and have it run “Send steps”. Don’t use Time of Day: your iPhone can’t read Health while it’s locked, so a timed run can send nothing. Each time you open that app it sends your steps so far, and the last one of the day is what counts.</li>':''}
    </ol>${repeatTip}
    <p class="muted">With an Apple Watch, your iPhone and Watch both count the same walking. The app merges them like the Health app: Watch steps first, iPhone steps only for times the Watch wasn’t recording.</p>
    ${copyRow(tok?'URL':'Steps URL',CFG.url+'/rest/v1/rpc/log_step_samples')}`;
}
// Sleep rides on the same Shortcut and token: it sends the raw Health samples and log_sleep() does the math.
function sleepHelp(tok){
  return `<h3 style="margin:14px 0 4px">Add sleep from your Apple Watch</h3>
    <p class="muted" style="margin-top:0">First, set up the Watch: in the iPhone <b>Watch</b> app, open <b>Sleep</b> and turn on <b>Track Sleep with Apple Watch</b>. In <b>Health → Browse → Sleep → Full Schedule &amp; Options</b>, make sure your sleep schedule covers <b>every night</b>, Friday and Saturday too. Then wear the Watch to bed with at least 30% battery.</p>
    <p class="muted">${tok?'Add these to the same Shortcut, after the steps.':'Open your “Send steps” Shortcut and add these at the end, after the steps. Use the same token: it’s in the steps <b>Get Contents of URL</b>, under <code>p_token</code>.'}</p>
    <ol class="plain" style="padding-left:20px">
     <li>Search for <b>Find Health Samples</b> and add it. Set <b>Type is Sleep</b> (older iPhones call it Sleep Analysis) and change the date filter to <b>Start Date is in the last 2 days</b>. Leave Group by on None.</li>
     <li>Search for <b>If</b> and add it right under. Set it to <b>Health Samples has any value</b>. Everything below goes between <b>If</b> and <b>End If</b>, so a night without the Watch doesn’t stop the Shortcut with a pop-up.</li>
     ${repeatSteps(['Start Date','End Date','Value'])}
     <li>Add a second <b>Get Contents of URL</b> with the sleep URL below. ${urlTip('log_sleep')} Tap <b>&gt;</b>: Method <b>POST</b>, header <code>apikey</code> (the same key as the steps one), Request Body <b>JSON</b> with two Text fields: <code>p_token</code> (your token) and <code>p_samples</code> (pick this second <b>Combined Text</b>).</li>
     <li>The morning after a night with the Watch, tap ▶. You should see <b>ok: 7.4 h of sleep</b>, and Sleep fills in on Today. “No Samples Found” means there’s no Watch sleep yet; if it keeps happening, go to <b>Health → Sharing → Apps → Shortcuts</b> and turn on <b>Sleep</b>.</li>
    </ol>${repeatTip}
    <p class="muted">Only time asleep counts. Time in bed and time awake are left out, and if both your Watch and iPhone recorded the same night it’s counted once.</p>
    ${copyRow('Sleep URL',CFG.url+'/rest/v1/rpc/log_sleep')}`;
}
function stepsCard(){
  if(!ME.user)return '';
  if(S.stepLink===undefined){loadStepLink();return ''}
  let h=`<div class="card"><h2>Automatic steps and sleep</h2>`;
  if(S.stepTok)h+=`<p class="muted" style="margin-top:0">Set this up once on your iPhone. The token below is only shown now, so finish before you leave this page.</p>
    ${stepsHelp(true)}${copyRow('apikey header',CFG.key)}${copyRow('p_token',S.stepTok)}${sleepHelp(true)}
    <div class="row" style="margin-top:10px"><button class="small" data-act="stepdone">Done</button></div>`;
  else if(S.stepLink)h+=`<p class="muted" style="margin-top:0">Automatic steps are on. ${S.stepLink.last_used?'Last received '+new Date(S.stepLink.last_used).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'.':'Nothing received yet.'}</p>
    <div class="row wrap"><button class="small" data-act="stepshelp">${S.stepsHelp?'Hide steps update':'Update steps for Apple Watch'}</button><button class="small" data-act="sleephelp">${S.sleepHelp?'Hide sleep setup':'Add sleep'}</button><button class="small" data-act="stepnew">Make a new link</button><button class="small" data-act="stepoff">Turn off</button></div>
    <div class="muted" style="margin-top:6px">A new link stops the old Shortcut until you paste the new token into it.</div>${S.stepsHelp?`<h3 style="margin:14px 0 4px">Update steps for Apple Watch</h3><p class="muted" style="margin-top:0">If your Shortcut adds up steps with <b>Calculate Statistics</b>, it counts your iPhone and Watch twice. Change the steps part like this:</p>${stepsHelp(false)}`:''}${S.sleepHelp?sleepHelp(false):''}`;
  else h+=`<p class="muted" style="margin-top:0">Send your steps and Apple Watch sleep automatically. About 5 minutes in the Shortcuts app.</p><button class="small primary" data-act="stepnew">Set up automatic steps</button>`;
  if(S.stepMsg)h+=`<div class="err">${esc(S.stepMsg)}</div>`;
  return h+`</div>`;
}

// ---------- reminders (off until config.js has vapidPublicKey; README, "Optional features") ----------
// A morning weigh-in nudge and an evening workout nudge, sent as push notifications by the send-reminders function.
const pushReady=()=>!!CFG.vapidPublicKey&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const keyBytes=b64=>Uint8Array.from(atob((b64+'='.repeat((4-b64.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const hourLabel=h=>`${h%12||12} ${h<12?'AM':'PM'}`;
async function loadPush(){
  try{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
    if(!sub){S.push={on:false};return softRender()}
    const {data}=await SB.from('push_subs').select('*').eq('endpoint',sub.endpoint).maybeSingle();
    S.push=data?Object.assign({on:true,endpoint:sub.endpoint},pushPick(data)):{on:false};pushKeep()}
  catch(e){S.push={on:false}}
  if(S.tab==='account')softRender();
}
// Subscribes this phone and saves it with the given settings. The phone must already allow notifications.
async function pushRegister(st){
  const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(CFG.vapidPublicKey)}),j=sub.toJSON();
  const row=Object.assign({endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'America/Chicago'},st);
  const {error}=await SB.from('push_subs').upsert(row,{onConflict:'endpoint'});if(error)throw error;
  return row;
}
const PUSH_DEF={morning:8,evening:18,notify_weigh:true,notify_train:true,notify_rest:true};
// The food check (notify_food, night) is left out until the database has it, which hides its switch too.
const pushPick=r=>Object.assign({morning:r.morning,evening:r.evening,notify_weigh:r.notify_weigh!==false,notify_train:r.notify_train!==false,notify_rest:r.notify_rest!==false},r.night==null?{}:{night:r.night,notify_food:r.notify_food!==false});
// Remember that reminders are on, and how, so the app can set them up again if the phone or server drops them.
const pushKeep=()=>{if(S.push&&S.push.on)LS.set(lsKey('pushwant'),pushPick(S.push))};
async function pushOn(){
  try{if(await Notification.requestPermission()!=='granted'){S.pushMsg='Notifications are blocked for this app. Allow them in your phone’s settings, then try again.';return render()}
    const row=await pushRegister(PUSH_DEF);
    S.pushMsg='';TM.ep=undefined;S.push=Object.assign({on:true,endpoint:row.endpoint},PUSH_DEF);pushKeep();loadPush()}
  catch(e){S.pushMsg='Couldn’t turn reminders on. On an iPhone, add the app to your home screen first and open it from there.'}
  render();
}
async function pushOff(){
  LS.del(lsKey('pushwant'));
  try{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
    if(sub){await SB.from('push_subs').delete().eq('endpoint',sub.endpoint);await sub.unsubscribe()}}catch(e){}
  TM.ep=undefined;S.push={on:false};render();
}
// Runs each time the app opens. If reminders were on but the phone or the server lost the subscription (iOS can drop it), set it up again quietly.
// It does nothing unless reminders were turned on here before, notifications are still allowed, and the check itself worked.
async function pushHeal(){
  if(!ME.user||!pushReady()||Notification.permission!=='granted')return;
  const want=LS.get(lsKey('pushwant'));
  try{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
    if(sub){const {data,error}=await SB.from('push_subs').select('*').eq('endpoint',sub.endpoint).maybeSingle();
      if(error)return;
      if(data){LS.set(lsKey('pushwant'),pushPick(data));
        const tz=Intl.DateTimeFormat().resolvedOptions().timeZone;   // reminders follow you when you travel
        if(tz&&data.tz&&tz!==data.tz)await SB.from('push_subs').update({tz}).eq('endpoint',sub.endpoint);return}}
    if(!want)return;
    const row=await pushRegister(Object.assign({},PUSH_DEF,want));
    TM.ep=undefined;S.push=Object.assign({on:true,endpoint:row.endpoint},pushPick(row));if(S.tab==='account')softRender()}
  catch(e){}
}
// Sends a test notification to this phone through the rest-alert function and says what happened.
async function pushTest(){
  if(!S.push||!S.push.on||S.pushBusy)return;S.pushBusy=true;S.pushMsg='';S.pushNote='';render();
  try{const {data,error}=await SB.functions.invoke('rest-alert',{body:{endpoint:S.push.endpoint,test:true}});
    let r=data,code=0;
    if(error){const c=error.context;code=c&&c.status||0;r=null;try{r=c&&await c.json()}catch(e){}}
    if(r&&r.ok)S.pushNote='Sent. If nothing shows up in a few seconds, open your phone’s Settings → Notifications → Get Jacked and allow banners.';
    else if(r&&r.error==='push_failed')S.pushMsg=r.status===404||r.status===410?'This phone’s subscription expired. Turn reminders off and on again.':`The push service refused it (code ${r.status||'none'}). The push keys on the server may not match config.js.`;
    else if(r&&r.error==='not_configured'||code===503)S.pushMsg='The push keys aren’t set up on the server. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY under Supabase → Edge Functions → Secrets.';
    else if(r&&(r.error==='server_error'||r.error==='failed'))S.pushMsg='The server hit an error: '+(r.detail||'unknown')+'. If it mentions a key or subject, check the VAPID secrets in Supabase.';
    else if(r&&r.error==='not_found')S.pushMsg='The server doesn’t have this phone’s subscription. Turn reminders off and on again.';
    else if(code===404)S.pushMsg='The rest-alert function isn’t deployed on Supabase yet.';
    else if(code===401)S.pushMsg='You’re signed out. Sign in again and retry.';
    else if(code)S.pushMsg=`The server answered with an error (${code}). Check Supabase → Edge Functions → rest-alert → Logs.`;
    else S.pushMsg='Couldn’t reach the server. Check your connection and try again.'}
  catch(e){S.pushMsg='Couldn’t send it. Try again.'}
  S.pushBusy=false;render();
}
async function pushToggle(field,on){if(!S.push||!S.push.on)return;S.push[field]=on;pushKeep();try{await SB.from('push_subs').update({[field]:on}).eq('endpoint',S.push.endpoint)}catch(e){}render()}
async function pushHour(field,h){if(!S.push||!S.push.on)return;S.push[field]=h;pushKeep();try{await SB.from('push_subs').update({[field]:h}).eq('endpoint',S.push.endpoint)}catch(e){}render()}
function remindersCard(){
  if(!ME.user||!pushReady())return '';
  if(S.push===undefined){loadPush();return ''}
  const row=(n,label,f,v)=>`<div class="row between" style="margin-top:10px"><label class="check"><input type="checkbox" data-pushn="${n}" ${S.push[n]?'checked':''}> ${label}</label>${f?`<select data-push="${f}" style="width:auto" ${S.push[n]?'':'disabled'} aria-label="${label} time">${Array.from({length:24},(_,h)=>`<option value="${h}" ${h===v?'selected':''}>${hourLabel(h)}</option>`).join('')}</select>`:''}</div>`;
  let h=`<div class="card"><h2>Reminders</h2>`;
  if(S.push.on)h+=`<p class="muted" style="margin-top:0">On for this phone.</p>
    ${row('notify_weigh','Weigh-in nudge','morning',S.push.morning)}<div class="muted">Only if you haven’t logged your weight yet. It also says when measurements are due.</div>
    ${row('notify_train','Workout nudge','evening',S.push.evening)}<div class="muted">Only on a training day when nothing’s logged.</div>
    ${S.push.night==null?'':row('notify_food','Food check','night',S.push.night)+'<div class="muted">What’s left of today’s protein and calories, if you usually log your food.</div>'}
    ${row('notify_rest','Rest done alert',null)}<div class="muted">When your rest timer ends while the app is closed.</div>
    <div class="row wrap" style="margin-top:12px"><button class="small" data-act="pushtest">${S.pushBusy?'Sending…':'Send a test'}</button><button class="small" data-act="pushoff">Turn off</button></div>`;
  else h+=`<p class="muted" style="margin-top:0">A morning weigh-in nudge, an evening workout nudge, a food check, and a rest-done alert. Works from the home-screen app.</p><button class="small primary" data-act="pushon">Turn on reminders</button>`;
  if(S.pushMsg)h+=`<div class="err">${esc(S.pushMsg)}</div>`;
  if(S.pushNote)h+=`<div class="muted" style="margin-top:8px">${esc(S.pushNote)}</div>`;
  return h+`</div>`;
}

// ---------- sign-in screens ----------
function authScreen(mode,msg){
  document.body.classList.add('signedout');document.body.classList.remove('booting');
  // The figure behind the form: a full back day, the same drawing the app opens on.
  $('#auth').innerHTML=`<div class="stagefig">${bodySVG({lats:3,uback:3,traps:2,rdelt:2,triceps:1,sdelt:1,lback:1},'',{night:true,side:'back'})}</div><div class="authbox"></div>`;
  const box=$('#auth .authbox');
  if(mode==='setpw'){
    box.innerHTML=`<h2>Set your password</h2><div class="muted">Pick a password you’ll use to sign in on your phone.</div>
     <form id="pwform"><label class="f">New password<input id="np1" type="password" autocomplete="new-password" required minlength="8"></label>
     <label class="f">Confirm password<input id="np2" type="password" autocomplete="new-password" required minlength="8"></label>
     <div class="err" id="aerr">${esc(msg||'')}</div><button class="primary" type="submit">Save password</button></form>`;
    $('#pwform').onsubmit=async e=>{e.preventDefault();const a=$('#np1').value,b=$('#np2').value;if(a!==b){$('#aerr').textContent='Passwords don’t match.';return}
      const {error}=await SB.auth.updateUser({password:a});if(error){$('#aerr').textContent=error.message||'Couldn’t save it.';return}
      history.replaceState(null,'',location.pathname);start()};
    return;
  }
  if(mode==='forgot'){
    box.innerHTML=`<h2>Reset password</h2><div class="muted">We’ll email you a link to set a new password.</div>
     <form id="fform"><label class="f">Email<input id="fem" type="email" autocomplete="email" required></label><div class="err" id="aerr">${esc(msg||'')}</div>
     <button class="primary" type="submit">Send link</button><button type="button" class="link" id="back">Back to sign in</button></form>`;
    $('#back').onclick=()=>authScreen('login');
    $('#fform').onsubmit=async e=>{e.preventDefault();const {error}=await SB.auth.resetPasswordForEmail($('#fem').value.trim(),{redirectTo:location.origin+location.pathname});
      $('#aerr').className=error?'err':'ok';$('#aerr').textContent=error?(error.message||'Couldn’t send it.'):'Check your email for the link.'};
    return;
  }
  box.innerHTML=`<h1>Get Jacked</h1><div class="muted">Sign in with the account you were given.</div>
   <form id="lform"><label class="f">Email<input id="lem" type="email" autocomplete="email" required></label>
   <label class="f">Password<input id="lpw" type="password" autocomplete="current-password" required></label>
   <div class="err" id="aerr">${esc(msg||'')}</div><button class="primary" type="submit" id="lbtn">Sign in</button>
   <button type="button" class="link" id="forgot">Forgot password?</button></form>`;
  $('#forgot').onclick=()=>authScreen('forgot');
  $('#lform').onsubmit=async e=>{e.preventDefault();$('#lbtn').disabled=true;$('#aerr').textContent='';
    const {error}=await SB.auth.signInWithPassword({email:$('#lem').value.trim(),password:$('#lpw').value});
    $('#lbtn').disabled=false;if(error){$('#aerr').textContent=error.message==='Invalid login credentials'?'Wrong email or password.':(error.message||'Couldn’t sign in.');return}
    start()};
}

// ---------- load ----------
// Takes in what the server sent. A doc with a change still on its way out keeps the phone's version until it's sent.
function applySnap(snap,col,map){let ch=false;for(const d of snap.docs){if(pending[col+'/'+d.id])continue;const v=d.data();if(!same(map[d.id],v)){map[d.id]=clone(v);ch=true}}return ch}
function onErr(e){if(S.loaded&&e&&e.code==='offline'){setStatus(Object.keys(pending).length?OFFLINE_SAVED:'Offline');return}S.note='Lost the connection to your saved data. It will retry when the app comes back into view.';setStatus('Offline');render()}
let STARTED=false;
async function start(){
  if(STARTED)return;
  let session=null,netErr=false;
  try{const r=await SB.auth.getSession();session=r.data&&r.data.session;netErr=!!r.error&&/fetch|network/i.test((r.error.name||'')+(r.error.message||''))}catch(e){netErr=true}
  // With no signal the sign-in can't be refreshed. If this phone was signed in, open its saved copy; nothing sends until it's back online.
  const user=session?session.user:((navigator.onLine===false||netErr)?LS.get('gj_last'):null);
  if(!user){S.boot=false;return authScreen('login')}
  if(NEEDS_PW&&!S.pwDone){S.pwDone=true;return authScreen('setpw')}
  STARTED=true;
  document.body.classList.remove('signedout');$('#auth').innerHTML='';
  ME.user=user;LS.set('gj_last',{id:user.id,email:user.email});
  S.sample=null;S.estBusy=false;S.boot=false;
  const db=makeDb(ME.user.id);S.db=db;
  if(openCopy())setStatus(navigator.onLine===false?'Offline':'Syncing…');
  render();restoreTimer();
  SB.from('profiles').select('display_name,is_admin').eq('id',ME.user.id).maybeSingle().then(({data})=>{if(data){ME.profile=data;keepCopy();meBadge()}},()=>{});
  pushHeal();
  const timer=setTimeout(()=>{if(!S.loaded){S.timedOut=true;S.note='Still connecting, so some saved data may be missing. Check your connection; it will fill in once it connects.';setStatus('Connecting…');render()}},10000);
  const got=k=>{S.ready[k]=true;keepCopy();if(!S.synced&&S.ready.days&&S.ready.workouts&&S.ready.settings){S.synced=S.loaded=true;clearTimeout(timer);if(S.note&&S.note.startsWith('Still'))S.note=null;if(!Object.keys(pending).length)setStatus('Saved ✓');keepCopy();render();checkPlan();queueBoard();ensureFocus();probeEstimates();return true}return false};
  db.collection('days').onSnapshot(s=>{const ch=applySnap(s,'days',S.days);if(!got('days')&&ch)softRender()},onErr);
  db.collection('workouts').onSnapshot(s=>{const ch=applySnap(s,'workouts',S.workouts);if(!got('workouts')&&ch)softRender()},onErr);
  db.doc('settings/main').onSnapshot(s=>{let ch=false;if(!pending['settings/main']){const v=s.exists?s.data():{};if(!same(v,S.settings)){S.settings=clone(v);ch=true}}if(!got('settings')&&ch)softRender()},onErr);
}
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});
render();
// Keep the rest timer on top of the keyboard (the tab bar stays behind it). iOS doesn't resize the page for it, so measure the gap and set --kb.
{const vv=window.visualViewport;if(vv){let raf=0;
  // Only count the keyboard while a text field has focus. iOS can leave a stale value behind after it closes, which parked the timer mid-screen.
  const kb=()=>{raf=0;const a=document.activeElement,typing=!!a&&(a.tagName==='TEXTAREA'||a.tagName==='INPUT'&&!/^(checkbox|radio|button|submit|file|range)$/.test(a.type));
    let h=typing?Math.round(innerHeight-vv.height-vv.offsetTop):0;if(h<80)h=0;
    document.documentElement.style.setProperty('--kb',h+'px');document.body.classList.toggle('kb',h>0)};
  const soon=()=>{if(!raf)raf=requestAnimationFrame(kb)};
  const settle=()=>{soon();setTimeout(soon,120);setTimeout(soon,400)};
  vv.addEventListener('resize',soon);vv.addEventListener('scroll',soon);
  addEventListener('focusin',settle);addEventListener('focusout',settle);addEventListener('orientationchange',settle);kb()}}
if(!SB){S.boot=false;S.note='App isn’t configured: check config.js.';render()}
else{
  SB.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT'&&STARTED)location.replace(location.pathname)});
  start();
}
