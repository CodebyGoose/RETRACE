// Docker Desktop may ignore bridge defaults for explicitly published CLI ports.
// Preserve stopped originals and all volumes; change only this disposable project's bindings.
import fs from 'node:fs'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { DIR, assertIsolated } from './runtime.mjs'
assertIsolated()
function docker(args) { const r=spawnSync('docker',args,{encoding:'utf8',windowsHide:true,maxBuffer:10*1024*1024});if(r.status!==0)throw new Error('Local Docker operation failed');return r.stdout.trim() }
const endpoint=JSON.parse(docker(['context','inspect']))[0].Endpoints.docker.Host
if(!endpoint.startsWith('npipe:'))throw new Error('Expected local Docker Desktop named pipe')
const socketPath=endpoint.slice('npipe://'.length).replaceAll('/','\\')
function api(method,url,body) { return new Promise((resolve,reject)=>{
 const payload=body?JSON.stringify(body):undefined
 const req=http.request({socketPath,path:url,method,headers:payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{}},res=>{let text='';res.on('data',x=>text+=x);res.on('end',()=>{if(res.statusCode>=400){fs.writeFileSync(`${DIR}/docker-api-error-private.log`,text);reject(new Error(`Docker API ${res.statusCode} ${method} ${url}`))}else resolve(text?JSON.parse(text):{})})})
 req.on('error',reject);if(payload)req.write(payload);req.end()
}) }
await api('GET','/version')
for(const service of ['db','kong','inbucket','studio']) {
 const name=`supabase_${service}_retrace-checkpoint6-local`
 const old=JSON.parse(docker(['inspect',name]))[0]
 const bindings=old.HostConfig.PortBindings
 if(Object.values(bindings??{}).flat().every(x=>x.HostIp==='127.0.0.1')) {console.log(`${service}: already loopback`);continue}
 if(!old.NetworkSettings.Networks['retrace-checkpoint6-loopback'])throw new Error('Unexpected container network')
 fs.writeFileSync(`${DIR}/${service}-before-loopback-${Date.now()}-private.json`,JSON.stringify(old))
 const saved=`${name}-before-loopback-${Date.now()}`
 docker(['stop','--time','15',name]);docker(['rename',name,saved]);docker(['network','disconnect','retrace-checkpoint6-loopback',saved])
 for(const group of Object.values(bindings))for(const binding of group)binding.HostIp='127.0.0.1'
 const endpoints=Object.fromEntries(Object.entries(old.NetworkSettings.Networks).map(([network,value])=>[network,{Aliases:value.Aliases}]))
 const spec={...old.Config,HostConfig:old.HostConfig,NetworkingConfig:{EndpointsConfig:endpoints}}
 const created=await api('POST',`/containers/create?name=${encodeURIComponent(name)}`,spec)
 if(service==='kong') {
   const a=spawn('docker',['cp',`${saved}:/home/kong`,'-'],{windowsHide:true,stdio:['ignore','pipe','pipe']})
   const b=spawn('docker',['cp','-a','-',`${name}:/home`],{windowsHide:true,stdio:['pipe','ignore','pipe']})
   a.stdout.pipe(b.stdin)
   await Promise.all([a,b].map(child=>new Promise((resolve,reject)=>child.on('exit',code=>code===0?resolve():reject(new Error('Local gateway configuration archive copy failed'))))))
 }
 for(let attempt=0;attempt<4;attempt++) {
   try { docker(['start',name]); break }
   catch(error) {if(attempt===3)throw error;await new Promise(resolve=>setTimeout(resolve,1500))}
 }
 console.log(`${service}: loopback binding applied; original stopped container and volumes retained`)
}
