import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {DIR,accounts,signed,must,png} from './runtime.mjs'
const u=accounts(),{c:a}=await signed('studentA'),{c:b}=await signed('studentB'),{c:c}=await signed('adminC')
const existing=must(await a.rpc('get_my_items'),'manual reports')
const demos=[]
for(const [index,name] of ['[MANUAL] Pending turnover backpack','[MANUAL] Approved collection notebook'].entries()) {
 let item=existing.find(row=>row.name===name)
 if(!item){
  const photo=`${u.studentA.id}/${randomUUID()}.png`;must(await a.storage.from('item-photos').upload(photo,png,{contentType:'image/png'}),'manual synthetic photo')
  const image=a.storage.from('item-photos').getPublicUrl(photo).data.publicUrl
  const id=`MANUAL6-${Date.now()}-${index}`
  must(await a.from('items').insert({id,name,status:'found',custody_status:'pending_turnover',category:index?'Books & stationery':'Bags & accessories',place:'Main Library',date:new Date().toISOString().slice(0,10),time:'10:30',image,hero_image:image,description:'Synthetic local demo only. Image is a tiny generated test pixel, not a real item photograph.',collection_point:'Main Library help desk',reported_by:u.studentA.id}),'manual report')
  item={id,name}
  if(index===1){
   const evidence=`${u.studentB.id}/${randomUUID()}.png`;must(await b.storage.from('claim-evidence').upload(evidence,png,{contentType:'image/png'}),'manual evidence')
   const claim=must(await b.rpc('submit_claim',{p_item_id:id,p_lost_place:'Main Library',p_lost_date:new Date(Date.now()-86400000).toISOString().slice(0,10),p_lost_time:'10:00',p_identifying_details:'Synthetic blue mark inside the cover.',p_evidence_path:evidence}),'manual claim')
   must(await c.rpc('admin_confirm_turnover',{p_item_id:id}),'manual custody');must(await c.rpc('admin_review_claim',{p_claim_id:claim.id,p_decision:'approved',p_review_note:'Synthetic manual verification example.',p_collection_point:'Main Library help desk, weekdays 09:00-16:00. Bring your university ID.'}),'manual approval')
  }
 }
 demos.push({name,url:`http://127.0.0.1:5179/items/${item.id}`})
}
fs.writeFileSync(`${DIR}/manual-demo.json`,JSON.stringify(demos,null,2));fs.writeFileSync(`${DIR}/manual-evidence.png`,png)
console.log('Prepared two clearly named local manual demo items without changing existing records.')
