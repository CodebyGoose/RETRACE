// Prepares or verifies ONLY the fixed, unlinked disposable project under .integration.
// Never starts services, applies SQL, reads .env.local, links, resets, or deploys.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const target = path.join(root, '.integration', 'checkpoint6', 'supabase')
if (process.argv.length > 2) throw new Error('This preparation script does not accept path or target overrides.')
// Reject junctions/symlinks before any directory/file write.
for (const part of ['.integration', '.integration/checkpoint6', '.integration/checkpoint6/supabase']) {
  const location = path.join(root, part)
  if (fs.existsSync(location) && fs.lstatSync(location).isSymbolicLink()) throw new Error('Disposable project path must not be a symlink or junction.')
}
for (const link of ['.temp/linked-project.json', '.temp/project-ref']) {
  if (fs.existsSync(path.join(target, link))) throw new Error('Disposable project must not be linked to a hosted project.')
}
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/202611300001_secure_claim_workflow.sql'))
const fresh = fs.readFileSync(path.join(root, 'supabase/items.sql'))
if (!fresh.subarray(fresh.length - migration.length).equals(migration)) throw new Error('Fresh/incremental SQL parity failed.')
const files = new Map([
  ['config.toml', fs.readFileSync(path.join(root, 'supabase/integration/config.toml'))],
  ['migrations/202611290000_local_baseline.sql', fresh.subarray(0, fresh.length - migration.length)],
  ['migrations/202611300001_secure_claim_workflow.sql', migration],
])
function collect(dir, relative) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.isSymbolicLink()) throw new Error('Function source must not contain symlinks.')
    if (item.isDirectory()) collect(path.join(dir, item.name), `${relative}/${item.name}`)
    else files.set(`${relative}/${item.name}`, fs.readFileSync(path.join(dir, item.name)))
  }
}
collect(path.join(root, 'supabase/functions'), 'functions')
// Verify all existing paths before writing anything; never overwrite a local edit.
for (const [name, content] of files) {
  const location = path.join(target, name)
  let ancestor = location
  while (ancestor !== target) {
    if (fs.existsSync(ancestor) && fs.lstatSync(ancestor).isSymbolicLink()) throw new Error('Generated paths must not be symlinks or junctions.')
    ancestor = path.dirname(ancestor)
  }
  if (fs.existsSync(location) && !fs.readFileSync(location).equals(content)) throw new Error(`Local artifact differs: ${name}; preserve/review it before preparing a new disposable project.`)
}
const manifest = {}
for (const [name, content] of files) {
  const location = path.join(target, name)
  fs.mkdirSync(path.dirname(location), { recursive: true })
  if (!fs.existsSync(location)) fs.writeFileSync(location, content, { flag: 'wx' })
  manifest[name] = createHash('sha256').update(content).digest('hex')
}
fs.writeFileSync(path.join(target, '../artifact-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('Verified disposable project artifacts and SHA-256 manifest. No services started; no hosted link or credentials copied.')
