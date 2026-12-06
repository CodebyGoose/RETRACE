// Second guard for Git/deploy-hook builds that reach the hosted build command.
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {buildDecision} from './vercel-build-policy.mjs'
const decision=buildDecision(process.env,JSON.parse(fs.readFileSync('release-status.json','utf8')))
if(decision.skip){console.error(decision.reason);process.exitCode=1}
else {
  const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build'],{stdio:'inherit',windowsHide:true})
  process.exitCode=result.status??1
}
