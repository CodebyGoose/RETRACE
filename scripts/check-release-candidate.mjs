// Audits the explicit future commit set. NEVER stages, commits, pushes or reads a hosted service.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
const git=args=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim()
const list=text=>text?text.split(/\r?\n/).filter(Boolean):[]
const manifest=JSON.parse(fs.readFileSync('release-files.json','utf8')),files=manifest.files
if(manifest.original_review_base!=='a5eeb26c21a5fe1e669506f5a8e36b56000ef956'||!/^([0-9a-f]{40})$/.test(manifest.base)||git(['branch','--show-current'])!=='Development')throw new Error('Release base/branch mismatch')
git(['merge-base','--is-ancestor',manifest.original_review_base,manifest.base])
git(['merge-base','--is-ancestor',manifest.base,'HEAD'])
if(files.length!==new Set(files).size)throw new Error('Duplicate allowlist path')
const allowed=new Set(files),staged=list(git(['diff','--cached','--name-only']))
const actual=[...new Set([...list(git(['diff','--name-only',manifest.base])),...list(git(['ls-files','--others','--exclude-standard']))])]
for(const name of [...actual,...staged])if(!allowed.has(name))throw new Error('Unexpected candidate/staged file outside reviewed allowlist: '+name)
if(process.argv.includes('--staged')){
 if(staged.length!==files.length || files.some(name=>!staged.includes(name)))throw new Error('Staged set does not exactly match reviewed allowlist')
}else if(staged.length)throw new Error('Index is not empty; inspect separately before preparing a release')
const forbidden=/(^|\/)(\.integration|\.release-private|node_modules|dist|\.vercel|\.temp|backups)(\/|$)|(^|\/)\.env|\.(dump|backup|tar|zip|pem|key|pfx|pgpass)$/i
const secrets=new Set()
if(fs.existsSync('.env.local'))for(const line of fs.readFileSync('.env.local','utf8').split(/\r?\n/)){const match=line.match(/^\s*[A-Z0-9_]+\s*=\s*(.*?)\s*$/i);if(match){const value=match[1].replace(/^['"]|['"]$/g,'');if(value.length>=16)secrets.add(value)}}
const privateDir='.integration/checkpoint6'
for(const name of ['runtime-private.json','status-private.json','accounts-private.json']){
 const location=path.join(privateDir,name);if(!fs.existsSync(location))continue
 const walk=(value,key='')=>{if(value&&typeof value==='object')for(const[k,v]of Object.entries(value))walk(v,k);else if(typeof value==='string'&&value.length>=8&&/key|secret|password|^email$|^id$|studentId/i.test(key))secrets.add(value)}
 walk(JSON.parse(fs.readFileSync(location,'utf8')))
}
const patterns=[/sb_secret_[A-Za-z0-9_-]{20,}/,/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}/,/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,/\$2[aby]\$[0-9]{2}\$[.\/A-Za-z0-9]{53}/]
const fingerprints={}
for(const name of files){
 if(forbidden.test(name)||path.isAbsolute(name)||name.split('/').includes('..'))throw new Error('Forbidden release path')
 const buf=fs.readFileSync(name),text=buf.toString('utf8');if(buf.includes(0))throw new Error('Unexpected binary release file')
 if(patterns.some(pattern=>pattern.test(text))||[...secrets].some(secret=>text.includes(secret)))throw new Error('Possible credential or generated account data in candidate: '+name)
 if(process.argv.includes('--staged')&&git(['show',':'+name]).replace(/\r\n/g,'\n')!==text.replace(/\r\n/g,'\n').trimEnd())throw new Error('Index differs from reviewed working file: '+name)
 fingerprints[name]=createHash('sha256').update(buf).digest('hex')
}
const migration=fs.readFileSync('supabase/migrations/202611300001_secure_claim_workflow.sql')
if(!fs.readFileSync('supabase/items.sql').subarray(-migration.length).equals(migration))throw new Error('SQL parity mismatch')
const raw=git(['config','--get','remote.origin.url']);const remote=new URL(raw)
if(remote.hostname!=='github.com'||remote.pathname!=='/CodebyGoose/RETRACE.git'||remote.username||remote.password)throw new Error('Unexpected origin identity; inspect privately')
fs.mkdirSync('.release-private',{recursive:true});fs.writeFileSync('.release-private/candidate-fingerprints.json',JSON.stringify(fingerprints,null,2))
console.log(`Release candidate PASS: ${files.length} explicitly allowed text files, no detected live keys/generated account data, SQL parity verified, ${staged.length} files staged. No Git mutations performed.`)
