import { spawn } from 'node:child_process'
import { runtime, API } from './runtime.mjs'
const settings=runtime()
const response=await fetch(`${API}/auth/v1/health`,{headers:{apikey:settings.ANON_KEY}})
if(!response.ok)throw new Error('Local Auth is not ready')
const child=spawn(process.execPath,['scripts/dev-integration.mjs'],{stdio:'inherit',windowsHide:true,env:{...process.env,RETRACE_LOCAL_SUPABASE_PUBLIC_KEY:settings.ANON_KEY}})
child.on('exit',code=>{process.exitCode=code??1})
