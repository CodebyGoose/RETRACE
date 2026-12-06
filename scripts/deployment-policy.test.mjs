import assert from 'node:assert/strict'
import {test} from 'node:test'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {buildDecision} from './vercel-build-policy.mjs'
const held={backendReady:false}
test('Development is blocked even if a hosting project calls it production or preview',()=>{
 for(const env of ['production','preview','development'])for(const ready of [true,false])assert.equal(buildDecision({VERCEL_GIT_COMMIT_REF:'Development',VERCEL_ENV:env},{backendReady:ready}).skip,true)
 const config=JSON.parse(fs.readFileSync('vercel.json','utf8'))
 assert.deepEqual(config.git.deploymentEnabled,{Development:false})
})
test('production and unclassified builds stay held until backend readiness is recorded',()=>{
 for(const env of ['production','development',undefined])assert.equal(buildDecision({VERCEL_GIT_COMMIT_REF:'main',VERCEL_ENV:env},held).skip,true)
 assert.equal(buildDecision({VERCEL_ENV:'preview'},held).skip,true)
})
test('existing named PR preview behavior remains available',()=>{
 assert.equal(buildDecision({VERCEL_GIT_COMMIT_REF:'feature/review',VERCEL_ENV:'preview'},held).skip,false)
})
test('a production frontend can build after the separately approved backend rollout',()=>{
 assert.equal(buildDecision({VERCEL_GIT_COMMIT_REF:'main',VERCEL_ENV:'production'},{backendReady:true}).skip,false)
})
test('actual ignore command cancels Development and the hosted build refuses it',()=>{
 const env={...process.env,VERCEL:'1',VERCEL_GIT_COMMIT_REF:'Development',VERCEL_ENV:'production'}
 assert.equal(spawnSync(process.execPath,['scripts/vercel-build-policy.mjs','--ignore'],{env,stdio:'ignore',windowsHide:true}).status,0)
 assert.equal(spawnSync(process.execPath,['scripts/build-vercel.mjs'],{env,stdio:'ignore',windowsHide:true}).status,1)
 assert.equal(typeof JSON.parse(fs.readFileSync('release-status.json','utf8')).backendReady,'boolean')
})

test('the checked-in readiness flag controls the production build decision',()=>{
 const state=JSON.parse(fs.readFileSync('release-status.json','utf8'))
 const env={...process.env,VERCEL:'1',VERCEL_GIT_COMMIT_REF:'main',VERCEL_ENV:'production'}
 assert.equal(spawnSync(process.execPath,['scripts/vercel-build-policy.mjs','--ignore'],{env,stdio:'ignore',windowsHide:true}).status,state.backendReady?1:0)
 if(!state.backendReady)assert.equal(spawnSync(process.execPath,['scripts/build-vercel.mjs'],{env,stdio:'ignore',windowsHide:true}).status,1)
})
