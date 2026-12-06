// Repository-controlled Git deployments. No network, credentials or database calls.
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
export function buildDecision(environment, status) {
  const ref=environment.VERCEL_GIT_COMMIT_REF ?? ''
  if(ref.toLowerCase()==='development')return {skip:true,reason:'Development is collaboration-only; automatic frontend deployment is disabled.'}
  if(status.backendReady!==true && environment.VERCEL_ENV!=='preview')return {skip:true,reason:'Production frontend is held until the backend rollout is verified.'}
  if(status.backendReady!==true && !ref)return {skip:true,reason:'A preview needs an identified Git branch while the backend rollout is pending.'}
  return {skip:false,reason:'Frontend build permitted.'}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const decision=buildDecision(process.env,JSON.parse(fs.readFileSync('release-status.json','utf8')))
  console.log(decision.reason)
  // Vercel ignoreCommand uses 0 to cancel and 1 to continue a build.
  process.exitCode=decision.skip?0:1
}
