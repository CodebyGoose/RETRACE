import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { API, DIR, cli, runtime, client, sql, must } from './runtime.mjs'
const output=JSON.parse(cli(['status','-o','json']))
fs.writeFileSync(path.join(DIR,'status-shape.json'),JSON.stringify(Object.keys(output)))
const data=output.data??output
const values=data.variables??data
if(values.API_URL!==API) throw new Error('Local status API address mismatch')
fs.writeFileSync(path.join(DIR,'runtime-private.json'),JSON.stringify({API_URL:values.API_URL,ANON_KEY:values.ANON_KEY,SERVICE_ROLE_KEY:values.SERVICE_ROLE_KEY}))
const admin=client(runtime().SERVICE_ROLE_KEY)
const existing=must(await admin.auth.admin.listUsers({page:1,perPage:1000}),'directory').users
const file=path.join(DIR,'accounts-private.json')
const records=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{}
const password=Object.values(records)[0]?.password??`Retrace6!${randomBytes(6).toString('hex')}`
for (const [name,role] of [['studentA','user'],['studentB','user'],['adminC','admin'],['adminD','admin']]) {
 const email=`${name.toLowerCase()}@retrace.example.invalid`
 let user=existing.find(u=>u.email===email)
 if(!user) user=must(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{role},user_metadata:{first_name:name,last_name:'Synthetic',department:'BS Information Technology'}}),'create synthetic account').user
 if(user.app_metadata.role!==role) throw new Error('Existing synthetic account role mismatch; manual review required')
 records[name]={id:user.id,email,password,studentId:`TEST-${name.toUpperCase()}`}
}
fs.writeFileSync(file,JSON.stringify(records,null,2))
for(const a of Object.values(records)){
 sql(`insert into public.university_identities(user_id,student_id,verification_reference) values ('${a.id}','${a.studentId}','synthetic-local-roster-checkpoint6') on conflict(user_id) do nothing;`)
}
console.log('Provisioned/verified two synthetic students and two metadata administrators with trusted local roster identities. Credentials are in the ignored local account file.')
