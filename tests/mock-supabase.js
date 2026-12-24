// Fake supabase-js used by tests/smoke.py. Served in place of vendor/supabase.js.
// Stores docs in window.__docs (kept in sessionStorage so they survive a reload) and accepts one password: pw12345678.
window.__docs=JSON.parse(sessionStorage.getItem('mockdocs')||'{}');window.__calls=[];
// intake_requests rows, also kept across reloads. Every user in the mock is the same admin.
window.__reqs=JSON.parse(sessionStorage.getItem('mockreqs')||'[]');
// Shared board rows and the steps link, also kept across reloads.
window.__photos=[];
// When each doc last changed, like docs.updated_at. A test that edits __docs by hand can call __stamp(key) to be noticed.
window.__at={};window.__stamp=k=>{__at[k]=new Date().toISOString()};
// Set __fail to an error (e.g. {message:'upstream error'}) to make every docs write fail the way a server error does.
window.__fail=null;
// __live({coll,id,data}) delivers a change from another device, the way Realtime does.
window.__live=null;
window.__board=JSON.parse(sessionStorage.getItem('mockboard')||'[]');window.__steptok=JSON.parse(sessionStorage.getItem('mocksteptok')||'null');
const persist=()=>{sessionStorage.setItem('mockdocs',JSON.stringify(__docs));sessionStorage.setItem('mockreqs',JSON.stringify(__reqs));sessionStorage.setItem('mockboard',JSON.stringify(__board));sessionStorage.setItem('mocksteptok',JSON.stringify(__steptok))};
// Set sessionStorage.mockoffline = '1' to make every request fail the way it does with no signal.
const offline=()=>sessionStorage.getItem('mockoffline')==='1';
window.supabase={createClient(){
  let session=JSON.parse(localStorage.getItem('mocksess')||'null');
  const key=(c,i)=>c+'/'+i;
  function qb(table){
    const f={};let mode='select',payload=null,single=false,after=null,page=null;
    const b={
      select(){mode=mode==='select'?'select':mode;return b},
      eq(k,v){f[k]=v;return b},gte(){return b},gt(k,v){after=v;return b},limit(){return b},order(){return b},range(x,y){page=[x,y];return b},
      delete(){mode='delete';return b},
      insert(rows){mode='insert';payload=Array.isArray(rows)?rows:[rows];return b},
      maybeSingle(){single=true;return b},
      upsert(rows){mode='upsert';payload=Array.isArray(rows)?rows:[rows];return b},
      update(p){mode='update';payload=p;return b},
      then(res,rej){return Promise.resolve(run()).then(res,rej)}
    };
    function run(){
      __calls.push([table,mode]);
      if(offline())return {data:null,error:{message:'TypeError: Failed to fetch'}};
      if(!session)return {data:null,error:{status:401,message:'no auth'}};
      if(table==='profiles'){if(mode==='update')return {error:null};const me={id:'u1',display_name:'pablo',is_admin:true};return {data:single?me:[me],error:null}}
      if(table==='intake_requests'){
        if(mode==='insert'&&window.__failInsert)return {error:{message:'Failed to fetch'}};
        if(mode==='insert'){for(const r of payload)__reqs.unshift({id:'r'+(__reqs.length+1),user_id:session.user.id,answers:r.answers,plan:null,status:'new',created_at:new Date().toISOString()});persist();return {error:null}}
        return {data:__reqs.filter(r=>(!f.user_id||r.user_id===f.user_id)&&(!f.status||r.status===f.status)).map(r=>JSON.parse(JSON.stringify(r))),error:null}}
      if(table==='board'){
        if(mode==='upsert'){for(const r of payload){const i=__board.findIndex(x=>x.user_id===r.user_id&&x.week===r.week);if(i<0)__board.push(r);else __board[i]=r}persist();return {error:null}}
        if(mode==='delete'){__board=__board.filter(x=>x.user_id!==f.user_id);persist();return {error:null}}
        return {data:JSON.parse(JSON.stringify(__board)),error:null}}
      if(table==='push_subs')return {data:null,error:null};
      if(table==='step_tokens'){
        if(mode==='delete'){__steptok=null;persist();return {error:null}}
        return {data:__steptok,error:null}}
      if(mode==='upsert'){if(window.__fail)return {error:window.__fail};for(const r of payload){__docs[key(r.coll,r.id)]=JSON.parse(JSON.stringify(r.data));__stamp(key(r.coll,r.id))}persist();return {error:null}}
      const rows=Object.entries(__docs).filter(([k])=>!f.coll||k.startsWith(f.coll+'/')).map(([k,d])=>({id:k.split('/')[1],data:JSON.parse(JSON.stringify(d)),updated_at:__at[k]||'2026-01-01T00:00:00Z'}))
        .filter(r=>(!f.id||r.id===f.id)&&(!after||r.updated_at>after)).sort((x,y)=>x.id<y.id?-1:1);
      if(single)return {data:rows[0]||null,error:null};
      window.__lastPull={coll:f.coll,after,n:rows.length};
      return {data:page?rows.slice(page[0],Math.min(page[1]+1,page[0]+1000)):rows.slice(0,1000),error:null};   // the API's own cap: 1,000 rows a request
    }
    return b;
  }
  return {
    auth:{
      getSession:async()=>({data:{session}}),
      signInWithPassword:async({email,password})=>{if(password!=='pw12345678')return {error:{message:'Invalid login credentials'}};session={user:{id:'u1',email}};localStorage.setItem('mocksess',JSON.stringify(session));return {data:{session},error:null}},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},
      signOut:async()=>{session=null;localStorage.removeItem('mocksess')},
      updateUser:async()=>({error:null}),resetPasswordForEmail:async()=>({error:null})
    },
    from:qb,
    rpc:async(n,a)=>{__calls.push(['rpc',n]);
      if(offline())return {data:null,error:{message:'TypeError: Failed to fetch'}};
      if(n==='send_intake_plan'){const r=__reqs.find(x=>x.id===a.p_id);if(!r)return {error:{message:'Request not found'}};r.plan=JSON.parse(JSON.stringify(a.p_plan));r.status='sent';persist();return {error:null}}
      if(n==='new_steps_token'){__steptok={created_at:new Date().toISOString(),last_used:null};persist();return {data:'tok_'+'a'.repeat(60),error:null}}
      if(n==='mark_intake_applied'){const r=__reqs.find(x=>x.id===a.p_id&&x.status==='sent');if(r){r.status='applied';persist()}return {error:null}}
      if(window.__fail)return {error:window.__fail};
      const k=key(a.p_coll,a.p_id);__stamp(k);__docs[k]=Object.assign(__docs[k]||{},JSON.parse(JSON.stringify(a.p_patch)));persist();return {error:null}},
    // Storage keeps only file paths; every signed link is the same 1×1 image.
    storage:{from(){const fail=()=>({data:null,error:{message:'TypeError: Failed to fetch'}});return {
      list:async prefix=>offline()?fail():{data:__photos.filter(p=>p.startsWith(prefix+'/')).sort().map(p=>({name:p.slice(prefix.length+1)})),error:null},
      upload:async(path,blob)=>{if(offline())return fail();window.__lastUpload={path,type:blob&&blob.type,size:blob&&blob.size};__photos.push(path);return {data:{path},error:null}},
      createSignedUrls:async paths=>offline()?fail():{data:paths.map(()=>({signedUrl:'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='})),error:null},
      remove:async paths=>{if(offline())return fail();__photos=__photos.filter(p=>!paths.includes(p));return {data:[],error:null}}}}},
    // Edge Functions. Photo estimates report "ready" only when sessionStorage.mockest is '1'.
    functions:{invoke:async(name,{body})=>{__calls.push(['fn',name]);
      if(offline())return {data:null,error:{message:'Failed to send a request to the Edge Function'}};
      if(name==='rest-alert')return {data:{ok:true,status:201},error:null};
      if(name!=='food-estimate')return {data:null,error:{message:'not found'}};
      if(body.ping)return {data:{ready:sessionStorage.getItem('mockest')==='1'},error:null};
      window.__lastEstimate=body;return {data:{items:[{n:'Test taco',c:150,p:9,q:3}],note:'Assumed corn tortillas.'},error:null}}},
    channel(){const c={on(ev,opt,fn){window.__live=row=>{__docs[key(row.coll,row.id)]=row.data;__stamp(key(row.coll,row.id));fn({eventType:'UPDATE',new:row,old:{}})};return c},subscribe(fn){if(fn)setTimeout(()=>fn('SUBSCRIBED'),0);return c}};return c}
  };
}};
