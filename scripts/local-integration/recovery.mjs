// Recovery rehearsal ONLY: new database + new Storage volume, never the active test DB.
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {DIR,DB,sql,accounts,assertIsolated} from './runtime.mjs'
assertIsolated()
const stamp=Date.now(),database=`retrace_checkpoint6_recovery_${stamp}`,volume=`retrace_checkpoint6_recovery_files_${stamp}`
const dir=path.join(DIR,`recovery-${stamp}`);fs.mkdirSync(dir)
function docker(args){const r=spawnSync('docker',args,{encoding:'utf8',windowsHide:true,maxBuffer:20*1024*1024});if(r.status!==0){fs.writeFileSync(path.join(dir,'error-private.log'),r.stderr??'');throw new Error('Isolated recovery operation failed; inspect private recovery log')}return r.stdout.trim()}
const state=`select jsonb_build_object('items',(select count(*) from public.items),'claims',(select count(*) from public.claims),'events',(select count(*) from public.item_events),'identities',(select count(*) from public.university_identities),'users',(select count(*) from auth.users),'storage_objects',(select count(*) from storage.objects),'policies_md5',(select md5(string_agg(schemaname||tablename||policyname||coalesce(qual,'')||coalesce(with_check,''),'' order by schemaname,tablename,policyname)) from pg_policies where schemaname in ('public','retrace_private','storage')),'functions_md5',(select md5(string_agg(pg_get_functiondef(p.oid),'' order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','retrace_private') and p.prokind='f'),'acl_md5',(select md5(string_agg(n.nspname||c.relname||coalesce(c.relacl,acldefault(case when c.relkind='S' then 's'::\"char\" else 'r'::\"char\" end,c.relowner))::text,'' order by n.nspname,c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','retrace_private','storage')));`
const before=JSON.parse(sql(state))
docker(['exec',DB,'pg_dump','-U','supabase_admin','-d','postgres','--format=custom','--file=/tmp/retrace_checkpoint6.dump'])
docker(['cp',`${DB}:/tmp/retrace_checkpoint6.dump`,path.join(dir,'database.dump')])
docker(['exec',DB,'createdb','-U','supabase_admin','--owner=postgres','--template=template0',database])
docker(['exec',DB,'pg_restore','-U','supabase_admin','--exit-on-error','-d',database,'/tmp/retrace_checkpoint6.dump'])
const restored=JSON.parse(sql(state,database));assert.deepEqual(restored,before)
const user=accounts().studentB
const ownBefore=sql(`select count(*) from public.claims where claimant_id='${user.id}';`)
const ownRestored=sql(`begin;set local role authenticated;select set_config('request.jwt.claims','${JSON.stringify({sub:user.id,role:'authenticated',app_metadata:{role:'user'}})}',true);select count(*) from public.claims;do $$ begin perform public.admin_get_items();raise exception 'Restored staff authorization unexpectedly succeeded';exception when insufficient_privilege then null;end $$;rollback;`,database).split('\n').at(-1)
assert.equal(ownRestored,ownBefore)
const storage='supabase_storage_retrace-checkpoint6-local'
const hashes="cd /mnt && find . -type f -exec sha256sum {} + | sort"
const originals=docker(['exec',storage,'sh','-c',hashes]);assert.ok(originals.split('\n').length>=before.storage_objects && before.storage_objects>0,'Storage backup must include the actual uploaded files')
docker(['exec',storage,'tar','-cf','/tmp/retrace_checkpoint6_storage.tar','-C','/mnt','.'])
docker(['cp',`${storage}:/tmp/retrace_checkpoint6_storage.tar`,path.join(dir,'storage.tar')])
docker(['volume','create',volume])
const image=docker(['inspect',storage,'--format','{{.Config.Image}}'])
const restoredHashes=docker(['run','--rm','--network','none','--entrypoint','sh','--mount',`type=volume,source=${volume},target=/restore`,'--mount',`type=bind,source=${dir},target=/backup,readonly`,image,'-c',"tar -xf /backup/storage.tar -C /restore && cd /restore && find . -type f -exec sha256sum {} + | sort"])
assert.equal(restoredHashes,originals)
assert.deepEqual(JSON.parse(sql(state)),before,'active test database unchanged by restore')
const summary={database,volume,source_counts_and_hashes:before,restored_counts_and_hashes:restored,restored_student_RLS_count:Number(ownRestored),restored_unauthorized_admin_denied:true,storage_files_verified:originals?originals.split('\n').length:0,database_dump_sha256:createHash('sha256').update(fs.readFileSync(path.join(dir,'database.dump'))).digest('hex'),storage_archive_sha256:createHash('sha256').update(fs.readFileSync(path.join(dir,'storage.tar'))).digest('hex'),scope:'separate database in same disposable cluster plus separate Storage volume; not hosted PITR or full fresh-project restore'}
fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(summary,null,2));fs.writeFileSync(path.join(DIR,'recovery-results.json'),JSON.stringify(summary,null,2))
console.log('Recovery PASS: Auth/app rows, policies, functions, ACLs and student RLS restored into a separate DB; every Storage file hash matches in a separate volume. Active test database unchanged.')
console.log('Retained isolated recovery database:',database,'Storage files verified:',summary.storage_files_verified)
