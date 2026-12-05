// READ ONLY Storage source operations; writes opaque backup files locally only.
// Production reads need explicit approval and the flag below. Never accepts a URL/key on argv.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
const root=path.resolve('.release-private')
const configPath=path.resolve(process.argv[2]??'')
if(!configPath.startsWith(root+path.sep))throw new Error('Use a private operator config under .release-private')
const cfg=JSON.parse(fs.readFileSync(configPath,'utf8'))
const url=new URL(cfg.url),local=cfg.url==='http://127.0.0.1:64321'
if(!local && (url.protocol!=='https:' || !/^[a-z0-9]{20}$/.test(cfg.projectRef??'') || url.hostname!==`${cfg.projectRef}.supabase.co` || url.port || url.username || url.password || url.pathname!=='/'))throw new Error('Source project identity mismatch')
if(!local && !process.argv.includes('--approved-production-read'))throw new Error('Production backup reads require separate approval and --approved-production-read')
if(!cfg.serviceRoleKey)throw new Error('Operator read credential is missing; never send it in chat or source')
const dir=path.join(root,'backups',`storage-${Date.now()}`);fs.mkdirSync(path.join(dir,'objects'),{recursive:true})
const client=createClient(cfg.url,cfg.serviceRoleKey,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const target=typeof input==='string'?input:input.url??input.toString();if(new URL(target).origin!==url.origin)throw new Error('Unexpected backup target');return fetch(input,init)}}})
function must(result){if(result.error){fs.writeFileSync(path.join(dir,'error-private.json'),JSON.stringify({message:result.error.message}));throw new Error('Storage backup read failed; inspect private backup log')}return result.data}
const buckets=must(await client.storage.listBuckets()),objects=[]
for(const bucket of buckets){
 const folders=['']
 while(folders.length){
  const prefix=folders.shift()
  for(let offset=0;;offset+=100){
   const rows=must(await client.storage.from(bucket.id).list(prefix,{limit:100,offset,sortBy:{column:'name',order:'asc'}}))
   for(const row of rows){
    const key=prefix?`${prefix}/${row.name}`:row.name
    if(row.id===null){folders.push(key);continue}
    const blob=must(await client.storage.from(bucket.id).download(key)),bytes=Buffer.from(await blob.arrayBuffer())
    const file=createHash('sha256').update(bucket.id+'\0'+key).digest('hex')+'.bin'
    fs.writeFileSync(path.join(dir,'objects',file),bytes,{flag:'wx'})
    objects.push({bucket:bucket.id,key,file,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),contentType:blob.type,metadata:row.metadata})
   }
   if(rows.length<100)break
  }
 }
}
const manifest={projectRef:cfg.projectRef??'disposable-local',capturedAt:new Date().toISOString(),buckets,objects}
fs.writeFileSync(path.join(dir,'manifest-private.json'),JSON.stringify(manifest,null,2))
// Verify written bytes, not just source downloads; do not display paths or object names.
for(const object of objects)if(createHash('sha256').update(fs.readFileSync(path.join(dir,'objects',object.file))).digest('hex')!==object.sha256)throw new Error('Backup checksum mismatch')
console.log(`Read-only Storage backup verified: ${buckets.length} buckets, ${objects.length} files. Private output: ${path.relative(process.cwd(),dir)}`)
