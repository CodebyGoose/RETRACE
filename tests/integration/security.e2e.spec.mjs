import {test,expect} from '@playwright/test'
import assert from 'node:assert/strict'
import {randomUUID,createHmac} from 'node:crypto'
import fs from 'node:fs'
import {API,FRONTEND,runtime,accounts,signed,client,must,png,sql} from '../../scripts/local-integration/runtime.mjs'
const u=accounts(),rt=runtime(),tag=`SEC6-${Date.now()}`,yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10)
const claim=(c,id,path=null)=>c.rpc('submit_claim',{p_item_id:id,p_lost_place:'Library',p_lost_date:yesterday,p_lost_time:'10:00',p_identifying_details:'Synthetic private mark',p_evidence_path:path})
async function report(c,id,reporter){must(await c.from('items').insert({id,name:id,status:'found',custody_status:'pending_turnover',category:'Electronics',place:'Main Library',date:yesterday,reported_by:reporter,collection_point:'Library office'}),'security report')}

test('real HTTP concurrent submissions approvals and releases serialize correctly',async()=>{
 const {c:a}=await signed('studentA'),{c:b}=await signed('studentB'),{c:c}=await signed('adminC'),{c:d}=await signed('adminD');const id=`${tag}-race`;await report(d,id,u.adminD.id)
 const submissions=await Promise.all([claim(a,id),claim(a,id)]);assert.equal(submissions.filter(r=>!r.error).length,1);const ac=submissions.find(r=>!r.error).data,bc=must(await claim(b,id),'rival')
 must(await d.rpc('admin_confirm_turnover',{p_item_id:id}),'own report turnover')
 const approvals=await Promise.all([[c,ac.id],[d,bc.id]].map(([who,claimId])=>who.rpc('admin_review_claim',{p_claim_id:claimId,p_decision:'approved',p_review_note:null,p_collection_point:'Library office weekdays'})));assert.equal(approvals.filter(r=>!r.error).length,1)
 const winner=approvals.find(r=>!r.error).data;const studentId=winner.claimant_id===u.studentA.id?u.studentA.studentId:u.studentB.studentId
 const releases=await Promise.all([c,d].map(who=>who.rpc('admin_release_claim',{p_claim_id:winner.id,p_verified_student_id:studentId})));assert.equal(releases.filter(r=>!r.error).length,1)
 const rows=must(await c.from('claims').select('status,released_at').eq('item_id',id),'race final state');assert.equal(rows.filter(r=>r.status==='approved').length,1);assert.equal(rows.filter(r=>r.status==='pending_review').length,0);assert.equal(rows.filter(r=>r.released_at).length,1);assert.equal(must(await c.from('item_events').select('id').eq('item_id',id).eq('action','item_released'),'race events').length,1)
})

test('actual Storage evidence policies enforce owner paths MIME size immutability retention and proxy authorization',async()=>{
 const {c:a}=await signed('studentA'),{c:b}=await signed('studentB'),{c:c,jwt}=await signed('adminC'),{c:d}=await signed('adminD');const id=`${tag}-evidence`;await report(d,id,u.adminD.id)
 const path=`${u.studentA.id}/${randomUUID()}.png`;must(await a.storage.from('claim-evidence').upload(path,png,{contentType:'image/png'}),'evidence upload');const ac=must(await claim(a,id,path),'attach evidence')
 assert.ok((await claim(b,id,path)).error);assert.ok((await b.storage.from('claim-evidence').download(path)).error);assert.ok((await c.storage.from('claim-evidence').createSignedUrl(path,600)).error)
 const publicEvidence=await fetch(`${API}/storage/v1/object/public/claim-evidence/${path}`);assert.ok(!publicEvidence.ok)
 const anon=client(rt.ANON_KEY);const listing=must(await anon.storage.from('claim-evidence').list(u.studentA.id),'anonymous evidence listing');assert.equal(listing.length,0)
 assert.ok((await a.storage.from('claim-evidence').upload(`${u.studentA.id}/${randomUUID()}.svg`,Buffer.from('<svg/>'),{contentType:'image/svg+xml'})).error)
 assert.ok((await a.storage.from('claim-evidence').upload(`${u.studentA.id}/${randomUUID()}.png`,Buffer.alloc(5242881),{contentType:'image/png'})).error)
 assert.ok((await a.storage.from('claim-evidence').update(path,png,{contentType:'image/png'})).error)
 await a.storage.from('claim-evidence').remove([path]);assert.deepEqual(Buffer.from(await must(await a.storage.from('claim-evidence').download(path),'retained evidence').arrayBuffer()),png)
 const r=await fetch(`${API}/functions/v1/get-claim-evidence`,{method:'POST',headers:{apikey:rt.ANON_KEY,Authorization:`Bearer ${jwt}`,'Content-Type':'application/json',Origin:FRONTEND},body:JSON.stringify({claimId:ac.id})});assert.equal(r.status,200);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await r.arrayBuffer()),png)
 const student=await a.functions.invoke('get-claim-evidence',{body:{claimId:ac.id}});assert.ok(student.error)
})

test('ordinary metadata cannot forge roles or trusted identity; stale administrator JWT loses privileges immediately',async()=>{
 const {c:a}=await signed('studentA'),{c:c}=await signed('adminC'),{c:d,jwt}=await signed('adminD');const privileged=client(rt.SERVICE_ROLE_KEY)
 must(await a.auth.updateUser({data:{role:'admin',student_id:'FORGED-EDITABLE-ID'}}),'editable metadata')
 assert.equal(must(await a.from('university_identities').select('student_id').eq('user_id',u.studentA.id).single(),'trusted identity').student_id,u.studentA.studentId)
 assert.ok((await a.rpc('admin_get_items')).error);assert.ok((await a.from('items').update({custody_status:'claimed'}).eq('id',`${tag}-race`)).error);assert.ok((await a.from('claims').insert({item_id:`${tag}-race`,claimant_id:u.studentA.id,lost_place:'X',lost_date:yesterday,lost_time:'10:00',identifying_details:'X'})).error)
 const current=must(await privileged.auth.admin.getUserById(u.adminD.id),'synthetic administrator').user
 try {
  must(await privileged.auth.admin.updateUserById(u.adminD.id,{app_metadata:{...current.app_metadata,role:'user'}}),'local demotion')
  assert.ok((await d.rpc('admin_get_items')).error)
  const response=await fetch(`${API}/functions/v1/list-admin-data`,{method:'POST',headers:{apikey:rt.ANON_KEY,Authorization:`Bearer ${jwt}`,'Content-Type':'application/json'},body:'{}'});assert.equal(response.status,403)
 } finally {must(await privileged.auth.admin.updateUserById(u.adminD.id,{app_metadata:current.app_metadata}),'restore synthetic role')}
 const missingEmail=`unverified-${Date.now()}@retrace.example.invalid`;const password=u.studentA.password
 const unverified=must(await privileged.auth.admin.createUser({email:missingEmail,password,email_confirm:true,user_metadata:{student_id:'UNTRUSTED-METADATA-ONLY'}}),'unverified synthetic claimant').user
 const noIdentity=client(rt.ANON_KEY);must(await noIdentity.auth.signInWithPassword({email:missingEmail,password}),'unverified login')
 const id=`${tag}-unverified`;await report(d,id,u.adminD.id);let claimRow=must(await claim(noIdentity,id),'unverified claim');assert.ok((await noIdentity.rpc('admin_get_items')).error);assert.ok((await c.rpc('admin_review_claim',{p_claim_id:claimRow.id,p_decision:'rejected',p_review_note:null,p_collection_point:null})).error);must(await c.rpc('admin_review_claim',{p_claim_id:claimRow.id,p_decision:'rejected',p_review_note:'Pre-turnover rejection test',p_collection_point:null}),'pre-turnover rejection');claimRow=must(await claim(noIdentity,id),'pre-turnover resubmission')
 must(await c.rpc('admin_confirm_turnover',{p_item_id:id}),'unverified turnover');must(await c.rpc('admin_review_claim',{p_claim_id:claimRow.id,p_decision:'approved',p_review_note:null,p_collection_point:'Library office'}),'unverified approval')
 assert.ok((await c.rpc('admin_release_claim',{p_claim_id:claimRow.id,p_verified_student_id:'UNTRUSTED-METADATA-ONLY'})).error)
 assert.equal(must(await noIdentity.from('claims').select('released_at').eq('id',claimRow.id).single(),'unverified remains unreleased').released_at,null)
})

test('local delete-user is deletion-only and enforces actual current authorization',async()=>{
 const admin=client(rt.SERVICE_ROLE_KEY),{c:c}=await signed('adminC'),{c:b}=await signed('studentB')
 for(const body of [{email:'obsolete-create@retrace.example.invalid',temporaryPassword:'unused'},{userId:'invalid'},{userId:u.adminC.id}])assert.ok((await c.functions.invoke('delete-user',{body})).error)
 assert.ok((await b.functions.invoke('delete-user',{body:{userId:u.adminD.id}})).error)
 const created=must(await admin.auth.admin.createUser({email:`delete-probe-${Date.now()}@retrace.example.invalid`,password:u.studentA.password,email_confirm:true}),'disposable deletion probe').user
 must(await c.functions.invoke('delete-user',{body:{userId:created.id}}),'actual local deletion')
 assert.ok((await admin.auth.admin.getUserById(created.id)).error)
})

test('validly signed expired JWTs are rejected by both the gateway and PostgREST',async()=>{
 const localStatus=JSON.parse(fs.readFileSync('.integration/checkpoint6/status-private.json','utf8'))
 const header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')
 const payload=Buffer.from(JSON.stringify({aud:'authenticated',sub:u.adminC.id,role:'authenticated',app_metadata:{role:'admin'},iat:Math.floor(Date.now()/1000)-7200,exp:Math.floor(Date.now()/1000)-3600})).toString('base64url')
 const signature=createHmac('sha256',localStatus.JWT_SECRET).update(`${header}.${payload}`).digest('base64url')
 const expired=`${header}.${payload}.${signature}`
 for(const [path,body] of [['/functions/v1/list-admin-data',{}],['/rest/v1/rpc/admin_get_items',{}]]){
  const r=await fetch(API+path,{method:'POST',headers:{apikey:rt.ANON_KEY,Authorization:`Bearer ${expired}`,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal(r.status,401)
 }
})

test('all four locally served Edge Functions enforce JWT and current-role checks',async()=>{
 const {c:c}=await signed('adminC'),{c:b}=await signed('studentB')
 const directory=must(await c.functions.invoke('list-users',{body:{}}),'actual local list-users')
 assert.ok(directory.users.some(person=>person.id===u.studentB.id));assert.ok((await b.functions.invoke('list-users',{body:{}})).error)
 for(const name of ['list-users','list-admin-data','delete-user','get-claim-evidence'])for(const authorization of [null,'Bearer invalid.signature.token']){
  const r=await fetch(`${API}/functions/v1/${name}`,{method:'POST',headers:{apikey:rt.ANON_KEY,'Content-Type':'application/json',...(authorization?{Authorization:authorization}:{})},body:'{}'})
  assert.equal(r.status,401)
 }
})
