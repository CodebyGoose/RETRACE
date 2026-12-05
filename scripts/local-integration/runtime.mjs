import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
export const API = 'http://127.0.0.1:64321'
export const FRONTEND = 'http://127.0.0.1:5179'
export const DIR = path.resolve('.integration/checkpoint6')
export const DB = 'supabase_db_retrace-checkpoint6-local'
export function assertIsolated() {
  const config = fs.readFileSync(path.join(DIR,'supabase/config.toml'),'utf8')
  if (!config.includes('project_id = "retrace-checkpoint6-local"') || !config.includes('port = 64321')) throw new Error('Disposable project identity mismatch')
  for (const name of ['linked-project.json','project-ref']) if(fs.existsSync(path.join(DIR,'supabase/.temp',name))) throw new Error('Refusing a hosted-linked project')
}
export function cli(args) {
  assertIsolated()
  const r=spawnSync(process.execPath,['node_modules/supabase/dist/supabase.js',...args,'--workdir','.integration/checkpoint6'],{encoding:'utf8',windowsHide:true,maxBuffer:20*1024*1024})
  if(r.status!==0) throw new Error('Local Supabase CLI failed; inspect private local log')
  return r.stdout
}
export function runtime() {
  assertIsolated()
  const raw=JSON.parse(fs.readFileSync(path.join(DIR,'runtime-private.json'),'utf8'))
  if(raw.API_URL!==API || !raw.ANON_KEY || !raw.SERVICE_ROLE_KEY) throw new Error('Invalid local runtime settings')
  return raw
}
export function client(key, jwt) {
  const safeFetch=(input,init)=>{
    const url=typeof input==='string'?input:input.url??input.toString()
    if(new URL(url).origin!==API) throw new Error('Integration request refused: non-local target')
    return fetch(input,init)
  }
  return createClient(API,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:safeFetch,...(jwt?{headers:{Authorization:`Bearer ${jwt}`}}:{})}})
}
export function accounts() { return JSON.parse(fs.readFileSync(path.join(DIR,'accounts-private.json'),'utf8')) }
export async function signed(name) {
  const a=accounts()[name], c=client(runtime().ANON_KEY)
  const {data,error}=await c.auth.signInWithPassword({email:a.email,password:a.password})
  if(error) throw new Error(`Local ${name} login failed: ${error.message}`)
  return {c,user:data.user,jwt:data.session.access_token}
}
export function sql(text,database='postgres') {
  assertIsolated()
  if(!['postgres','retrace_checkpoint6_recovery'].includes(database) && !/^retrace_checkpoint6_recovery_[0-9]+$/.test(database)) throw new Error('Unapproved database')
  const r=spawnSync('docker',['exec','-i',DB,'psql','-U','postgres','-d',database,'-X','-qAt','-v','ON_ERROR_STOP=1'],{input:text,encoding:'utf8',windowsHide:true,maxBuffer:20*1024*1024})
  if(r.status!==0) {fs.writeFileSync(path.join(DIR,'last-sql-error-private.log'),r.stderr??'');throw new Error('Isolated SQL failed; inspect private SQL log')}
  return r.stdout.trim()
}
export const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7XcAAAAASUVORK5CYII=','base64')
export function must(result,label) {if(result.error) throw new Error(`${label}: ${result.error.message}`);return result.data}
