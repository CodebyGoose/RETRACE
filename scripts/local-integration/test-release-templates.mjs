// Isolated tests for new release SQL templates only. No production access.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {accounts,DIR,sql} from './runtime.mjs'
const recovery=JSON.parse(fs.readFileSync(`${DIR}/recovery-results.json`,'utf8')).database
// The fresh local application omits the preserved legacy admins table. Add its
// empty production shape ONLY in the already separate recovery database.
sql('create table if not exists public.admins(user_id uuid primary key);',recovery)
const source=fs.readFileSync('supabase/inspection/deployment-preflight.sql','utf8')
const result=JSON.parse(sql(`begin transaction read only; ${source} commit;`,recovery))
assert.equal(result.inspection,'checkpoint7-pre-migration')
assert.equal(result.candidate_objects_already_present,true)
assert.equal(Object.keys(result.consistency_counts).length,19)
assert.equal(result.storage_policy_capability.scoped_policy_grant,true)
const template=fs.readFileSync('supabase/release/provision-existing-identities.sql','utf8')
const count=sql('select count(*) from retrace_private.identity_audit;',recovery)
assert.throws(()=>sql(template,recovery),/Isolated SQL failed/)
assert.match(fs.readFileSync(`${DIR}/last-sql-error-private.log`,'utf8'),/Verified roster is empty/)
assert.equal(sql('select count(*) from retrace_private.identity_audit;',recovery),count)
const user=accounts().studentB
const insertion=`insert into verified_roster values ('${user.id}','${user.studentId}','synthetic-release-template-check');`
const populated=template.replace('do $$ begin',()=>insertion+'\ndo $$ begin')
sql(populated,recovery)
assert.equal(sql('select count(*) from retrace_private.identity_audit;',recovery),count,'identical mapping preserves audit version')
assert.throws(()=>sql(populated.replace(user.studentId,'SYNTHETIC-MISMATCH-ID'),recovery),/Isolated SQL failed/)
assert.match(fs.readFileSync(`${DIR}/last-sql-error-private.log`,'utf8'),/Existing identity differs/)
assert.equal(sql('select count(*) from retrace_private.identity_audit;',recovery),count)
console.log('PASS: final preflight executes READ ONLY; empty identity roster fails; same identity is idempotent; conflicting identity fails without audit changes.')

const post=JSON.parse(sql(`begin transaction read only; ${fs.readFileSync('supabase/inspection/deployment-postflight.sql','utf8')} commit;`,recovery))
assert.equal(post.inspection,'checkpoint7-post-migration')
assert.equal(post.required_constraint_count,5)
assert.equal(post.required_rpc_count,10)
assert.equal(Object.keys(post.consistency_counts).length,19)
assert.ok(Object.values(post.forbidden_browser_grants).every(value=>value===false))
assert.ok(post.workflow_rpc_grants.every(row=>!row.anon_execute&&row.authenticated_execute===(row.name!=='record_claim_submission')))
const managed=sql(`begin transaction read only; ${fs.readFileSync('supabase/release/export-managed-customizations.sql','utf8')} commit;`,recovery)
assert.match(managed,/CREATE POLICY/)
assert.match(managed,/Evidence retention guard/)
console.log('PASS: postflight returns expected restricted grants; managed policy/trigger export executes READ ONLY.')

// Parse/recreate the generated managed policies only in the restored DB, then undo.
sql(`begin; do $$ declare r record; begin for r in select * from pg_policies where schemaname in ('auth','storage') loop execute format('drop policy %I on %I.%I',r.policyname,r.schemaname,r.tablename); end loop; end $$; ${managed} rollback;`,recovery)
console.log('PASS: exported managed-policy DDL recreates successfully in a rolled-back isolated transaction.')
