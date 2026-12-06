// Starts a NEW loopback-only PostgreSQL cluster in a unique temp directory.
// Never reads environment connection strings or connects to a shared database.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { transform } from 'esbuild'
import vm from 'node:vm'
import { createHash } from 'node:crypto'

const migrationPath = 'supabase/migrations/202611300001_secure_claim_workflow.sql'
const migration = fs.readFileSync(migrationPath, 'utf8')
const fresh = fs.readFileSync('supabase/items.sql', 'utf8')
assert.ok(fresh.endsWith(migration), 'fresh install must contain the exact migration')
assert.doesNotMatch(migration,/^\s*(?:begin|commit|rollback|start transaction)\s*;/gmi,'migration runner must own transaction control')
const schemaBase = fresh.slice(0, fresh.length - migration.length)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrace-claims-'))
const dataDir = path.join(dir, 'data')
const log = path.join(dir, 'postgres.log')
const server = net.createServer()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
await new Promise((resolve) => server.close(resolve))
const binaryDirectory = process.argv.find(a => a.startsWith('--pg-bin='))?.slice('--pg-bin='.length)
const expectedMajor = Number(process.argv.find(a => a.startsWith('--expected-major='))?.split('=')[1] || 17)
const bin = (name) => {
  const executable = process.platform === 'win32' ? `${name}.exe` : name
  return binaryDirectory ? path.join(binaryDirectory, executable) : executable
}
const env = { ...process.env }
for (const key of Object.keys(env)) if (key.startsWith('PG')) delete env[key]
const command = (name, args, input) => {
  // Windows postgres inherits pg_ctl's pipe handles after daemonizing; pg_ctl
  // must use ignored stdio so spawnSync does not wait for the server's lifetime.
  const result = spawnSync(bin(name), args, { input, encoding: 'utf8', env, windowsHide: true,
    ...(name === 'pg_ctl' ? { stdio: 'ignore' } : {}), maxBuffer: 10 * 1024 * 1024 })
  if (result.error || result.status !== 0) throw new Error(`${name}: ${result.error?.message || result.stderr || result.stdout}`)
  return (result.stdout || '').trim()
}
const psqlArgs = ['-X', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt']
const sql = (text) => command('psql', [...psqlArgs, '-f', '-'], text)
const bootstrapSql = (text, database = 'postgres') => command('psql',
  [...psqlArgs.map((v,i,a) => a[i-1] === '-U' ? 'retrace_test_admin' : a[i-1] === '-d' ? database : v), '-f', '-'], text)
const asyncSql = (text) => new Promise((resolve, reject) => {
  const child = spawn(bin('psql'), [...psqlArgs, '-f', '-'], { env, windowsHide: true })
  let out = '', err = ''
  child.stdout.on('data', d => { out += d }); child.stderr.on('data', d => { err += d })
  child.on('error', reject); child.on('close', code => code === 0 ? resolve(out.trim()) : reject(new Error(err)))
  child.stdin.end(text)
})
const supplementalSource = fs.readFileSync('supabase/inspection/claim-workflow-supplemental.sql', 'utf8')
const inspectSupplement = () => {
  const output = command('psql', [...psqlArgs, '-F', '\t', '-f', '-'], `begin transaction read only;\n${supplementalSource}\ncommit;`)
  const [json, bytes, digest] = output.split('\t')
  assert.equal(Buffer.byteLength(json, 'utf8'), Number(bytes), 'inspection JSON byte count')
  assert.equal(createHash('md5').update(json).digest('hex'), digest, 'inspection JSON digest')
  return { report: JSON.parse(json), json }
}
const ids = {
  finder: '00000000-0000-0000-0000-000000000001', student: '00000000-0000-0000-0000-000000000002',
  rival: '00000000-0000-0000-0000-000000000003', admin: '00000000-0000-0000-0000-000000000004',
  admin2: '00000000-0000-0000-0000-000000000005', missing: '00000000-0000-0000-0000-000000000006',
}
const session = (who, role = who.startsWith('admin') ? 'admin' : 'user') => `set local role authenticated;
select set_config('request.jwt.claims', '${JSON.stringify({ sub: ids[who], app_metadata: role === undefined ? {} : { role } })}', true);`
const as = (who, text, role) => sql(`begin; ${session(who, role)} ${text} commit;`)
const claim = (item, evidence = 'null') => `public.submit_claim('${item}', 'Library', current_date, '10:30', 'Private owner mark', ${evidence})`
const fail = (q, message) => `select test.fails($q$${q}$q$, '${message}');`
let passed = 0, started = false
const test = async (name, fn) => { await fn(); passed++; console.log(`PASS ${name}`) }
try {
  const toolVersion = command('postgres', ['--version'])
  assert.match(toolVersion, new RegExp(`PostgreSQL\\) ${expectedMajor}\\.`), 'wrong PostgreSQL major version')
  console.log(`Using ${toolVersion}; migration role is non-superuser postgres.`)
  command('initdb', ['-D', dataDir, '-U', 'retrace_test_admin', '--auth=trust', '--no-locale', '-E', 'UTF8'])
  command('pg_ctl', ['-D', dataDir, '-l', log, '-o', `-h 127.0.0.1 -p ${port} -F`, '-w', 'start'])
  started = true
  bootstrapSql(fs.readFileSync('supabase/tests/bootstrap.sql', 'utf8'))
  // Simulated existing database: retained legacy records and a column-level grant.
  sql(schemaBase)
  sql(fs.readFileSync('supabase/tests/production-baseline.sql', 'utf8'))
  sql(`insert into auth.users(id, email, raw_app_meta_data, raw_user_meta_data) values
    ${Object.entries(ids).map(([name, id]) => `('${id}', '${name}@ua.edu.ph', '${name.startsWith('admin') ? '{"role":"admin"}' : '{}'}', '{"student_id":"UNTRUSTED"}')`).join(',')};
    insert into public.items(id,name,status,category,place,reported_by,custody_status)
      values ('legacy','Legacy report','found','Other','Campus','${ids.finder}','pending_turnover');
    insert into public.claims(id,item_id,claimant_id,lost_place,lost_date,lost_time,identifying_details,status,review_note)
      values ('10000000-0000-0000-0000-000000000001','legacy','${ids.student}','X',current_date,'10:00','X','rejected',null);
    insert into public.admins(user_id) values ('${ids.admin}'),('${ids.missing}');
    grant insert(released_at) on public.claims to authenticated;`)
  const legacyAdminDefinition = sql(`select pg_get_functiondef('public.is_admin()'::regprocedure);`)
  bootstrapSql('revoke supabase_storage_admin from postgres;')
  const beforeInspection = inspectSupplement()
  await test('actual Storage policy capability is required before application migration writes', () => {
    const policiesBefore = sql(`select count(*) from pg_policy where polrelid='storage.objects'::regclass;`)
    assert.throws(() => sql(`begin; ${migration} commit;`), /Storage policy management is unavailable/)
    // A configuration string is not proof that the platform hook is loaded.
    assert.throws(() => sql(`begin; set local supautils.policy_grants = '{"postgres":["storage.objects"]}';\n${migration} commit;`), /Storage policy management is unavailable/)
    assert.equal(sql(`select count(*) from pg_policy where polrelid='storage.objects'::regclass;`), policiesBefore)
    sql(`select test.assert(to_regnamespace('retrace_private') is null,'preflight did not create schema');
      select test.assert((select count(*)=1 from public.claims),'legacy rows preserved');`)
  })
  const inspectHistory=()=>JSON.parse(sql(`begin transaction read only; ${fs.readFileSync('supabase/release/check-migration-history.sql','utf8')} commit;`))
  await test('small pre-merge history query works before a history table exists',()=>{
    assert.deepEqual(inspectHistory(),{history_table_exists:false,versions:[],candidate_private_schema_exists:false,candidate_identity_table_exists:false,candidate_submit_claim_exists:false})
  })
  bootstrapSql('grant supabase_storage_admin to postgres;')
  // Runner-shaped transaction: schema changes and the version insert commit together.
  sql(`create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key
      check(version='202611300001'),name text,statements text[]);`)
  const applyWithHistory=(version='202611300001')=>sql(`begin;
    ${migration}
    insert into supabase_migrations.schema_migrations(version,name) values ('${version}','secure_claim_workflow');
    commit;`)
  await test('runner history-insert failure rolls back every migration change',()=>{
    const policies=sql(`select md5(string_agg(policyname||coalesce(qual,'')||coalesce(with_check,''),'' order by policyname)) from pg_policies where schemaname='storage';`)
    assert.throws(()=>applyWithHistory('forced-history-failure'),/check constraint/)
    assert.equal(sql(`select to_regnamespace('retrace_private') is null and to_regclass('public.university_identities') is null;`),'t')
    assert.equal(sql(`select count(*) from supabase_migrations.schema_migrations;`),'0')
    assert.deepEqual(inspectHistory().versions,[])
    assert.equal(sql(`select count(*) from public.items;`),'1')
    assert.equal(sql(`select count(*) from public.claims;`),'1')
    assert.equal(sql(`select md5(string_agg(policyname||coalesce(qual,'')||coalesce(with_check,''),'' order by policyname)) from pg_policies where schemaname='storage';`),policies)
  })
  applyWithHistory()
  await test('an unexpected replay cannot duplicate history or partially rewrite schema',()=>{
    assert.deepEqual(inspectHistory(),{history_table_exists:true,versions:['202611300001'],candidate_private_schema_exists:true,candidate_identity_table_exists:true,candidate_submit_claim_exists:true})
    const definition=sql(`select pg_get_functiondef('public.submit_claim(text,text,date,text,text,text)'::regprocedure);`)
    assert.throws(()=>applyWithHistory(),/already exists/)
    assert.equal(sql(`select count(*) from supabase_migrations.schema_migrations where version='202611300001';`),'1')
    assert.equal(sql(`select pg_get_functiondef('public.submit_claim(text,text,date,text,text,text)'::regprocedure);`),definition)
    assert.equal(sql(`select count(*) from public.items;`),'1')
  })
  await test('compact release verification runs read-only and reports the deployed contract',()=>{
    const result=JSON.parse(sql(`begin transaction read only; ${fs.readFileSync('supabase/release/verify-backend-release.sql','utf8')} commit;`))
    for(const [key,value] of Object.entries(result))if(key!=='notes'&&!key.endsWith('_items')&&!key.endsWith('_identity'))assert.equal(value,true,key)
    assert.equal(result.pending_claims_on_released_items,0)
    assert.equal(result.approved_claimants_missing_identity,0)
  })
  assert.equal(sql(`select count(*) from pg_policy where polname like 'retrace_policy_probe_%';`), '0', 'no probe remains')
  await test('incremental migration preserves legacy data and does not trust metadata', () => {
    sql(`select test.assert((select count(*)=1 from public.items where id='legacy'),'legacy item retained');
      select test.assert((select count(*)=1 from public.claims where item_id='legacy'),'legacy claim retained');
      select test.assert((select count(*)=0 from public.university_identities),'no metadata promotion');`)
  })
  await test('fresh schema parses and stays identical to incremental definitions', () => {
    command('createdb', ['-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', 'fresh'])
    const freshSql = (text) => command('psql', [...psqlArgs.map((v, i, a) => a[i-1] === '-d' ? 'fresh' : v), '-f', '-'], text)
    // Cluster roles already exist; bootstrap only the per-database schemas.
    bootstrapSql(fs.readFileSync('supabase/tests/bootstrap.sql', 'utf8').replace(/^create role .*;\r?\n/gm, ''), 'fresh')
    freshSql(`begin; ${fresh} commit;`)
    const catalog = `select n.nspname || '.' || p.proname || ':' || pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','retrace_private') and not (n.nspname='public' and p.proname='is_admin') order by 1;`
    assert.equal(freshSql(catalog), sql(catalog))
    const itemShape = `select column_name,data_type,is_nullable from information_schema.columns where table_schema='public' and table_name='items' order by column_name;`
    const reporterFk = `select confdeltype from pg_constraint where conrelid='public.items'::regclass and conname='items_reported_by_fkey';`
    assert.equal(freshSql(itemShape),sql(itemShape)); assert.equal(sql(reporterFk),'n'); assert.equal(freshSql(reporterFk),'n')
  })
  // Baseline query itself is executed read-only against the isolated database.
  await test('manual baseline SQL executes read-only', () => sql(fs.readFileSync('supabase/inspection/claim-workflow-baseline.sql', 'utf8')))
  await test('Storage capability inspection executes read-only without trusting ownership alone', () => {
    const source = fs.readFileSync('supabase/inspection/storage-policy-capability.sql', 'utf8')
    const report = JSON.parse(sql(`begin transaction read only; ${source} commit;`))
    assert.equal(report.execution_role, 'postgres')
    assert.equal(report.owner_privileges_inherited, true)
    assert.equal(report.supautils_policy_setting_registered, false)
    assert.equal(report.policy_grant_lists_storage_objects, false)
    assert.ok(!JSON.stringify(report).includes('@'))
  })
  const report = (id, who='finder') => as(who, `insert into public.items(id,name,status,category,place,reported_by,custody_status)
    values ('${id}','Test ${id}','found','Other','Campus','${ids[who]}','pending_turnover');`)
  await test('ordinary and admin reports remain supported; forged custody and actors fail', () => {
    report('main'); report('admin-report', 'admin')
    as('student', fail(`insert into public.items(id,name,status,category,place,reported_by,custody_status) values ('forged','X','found','X','X','${ids.student}','in_custody')`, 'Reports must start'))
    as('admin', fail(`insert into public.items(id,name,status,category,place,reported_by,custody_status) values ('forged','X','found','X','X','${ids.student}','pending_turnover')`, 'Reports must start'))
    as('student', fail(`insert into public.items(id,name,status,category,place,reported_by,custody_status,turnover_confirmed_at) values ('forged','X','found','X','X','${ids.student}','pending_turnover',now())`, 'permission denied'))
  })
  let studentClaim, rivalClaim
  await test('claims before custody succeed; self reports and active duplicates fail', () => {
    studentClaim = as('student', `select (${claim('main')}).id;`).split('\n').at(-1)
    rivalClaim = as('rival', `select (${claim('main')}).id;`).split('\n').at(-1)
    as('finder', fail(`select ${claim('main')}`, 'own found report'))
    as('student', fail(`select ${claim('main')}`, 'active claim'))
  })
  await test('direct claim writes and audit writes are denied, including historical column grants', () => {
    as('student', fail(`insert into public.claims(item_id,claimant_id,lost_place,lost_date,lost_time,identifying_details,released_at) values ('main','${ids.student}','X',current_date,'10:00','X',now())`, 'permission denied'))
    as('student', fail(`update public.claims set status='approved' where id='${studentClaim}'`, 'permission denied'))
    as('admin', fail(`insert into public.item_events(item_id,action,actor_id) values ('main','item_released','${ids.admin}')`, 'permission denied'))
  })
  await test('missing/null/wrong roles and stale admin roles fail closed; anon cannot execute', () => {
    as('missing', fail(`select public.admin_confirm_turnover('main')`, 'Admin access required'), null)
    as('student', fail(`select public.admin_confirm_turnover('main')`, 'Admin access required'))
    sql(`begin; set local role authenticated; select set_config('request.jwt.claims','${JSON.stringify({sub:ids.missing,app_metadata:{}})}',true);
      ${fail(`select public.admin_confirm_turnover('main')`, 'Admin access required')} commit;`)
    as('student', fail(`select public.admin_confirm_turnover('main')`, 'Admin access required'), 'admin')
    sql(`begin; set local role anon; ${fail(`select public.admin_confirm_turnover('main')`, 'permission denied')} commit;`)
    as('student', fail(`select public.admin_release_claim('${studentClaim}',null)`, 'Admin access required'))
  })
  await test('approval requires custody and instructions; rejection needs reason and permits resubmission', () => {
    as('admin', fail(`select public.admin_review_claim('${studentClaim}','approved',null,'Campus office')`, 'custody'))
    as('admin', fail(`select public.admin_review_claim('${rivalClaim}','rejected','  ',null)`, 'reason'))
    as('admin', fail(`select public.admin_review_claim('${rivalClaim}','rejected',E'\\t\\n',null)`, 'reason'))
    as('admin', `select public.admin_review_claim('${rivalClaim}','rejected','Evidence does not match',null);`)
    rivalClaim = as('rival', `select (${claim('main')}).id;`).split('\n').at(-1)
    as('admin', `select public.admin_confirm_turnover('main'); select public.admin_confirm_turnover('admin-report');`)
    as('admin', fail(`select public.admin_review_claim('${studentClaim}','approved',null,'  ')`, 'collection'))
    as('admin', fail(`select public.admin_review_claim('${studentClaim}','approved',null,E'\\t\\n\\t')`, 'collection'))
    as('admin', `select public.admin_review_claim('${studentClaim}','approved',null,'Campus Safety, weekdays 9-5; bring university ID');`)
    as('admin2', fail(`select public.admin_review_claim('${rivalClaim}','approved',null,'Campus office')`, 'already approved'))
  })
  await test('trusted identity can only be independently provisioned; metadata is irrelevant', () => {
    as('student', fail(`insert into public.university_identities(user_id,student_id,verification_reference) values ('${ids.student}','X','roster')`, 'permission denied'))
    as('student', fail(`select public.admin_set_university_identity('${ids.student}','X','roster')`, 'Admin access required'))
    as('admin', fail(`select public.admin_set_university_identity('${ids.admin}','X','roster')`, 'different administrator'))
    as('admin', `select public.admin_set_university_identity('${ids.student}','UA-002','Registrar roster test');`)
    as('admin', fail(`select public.admin_set_university_identity('${ids.rival}','UA-002','roster')`, 'unique'))
    sql(`update auth.users set raw_user_meta_data='{"student_id":"FORGED"}' where id='${ids.student}';`)
    as('admin', fail(`select public.admin_release_claim('${studentClaim}','FORGED')`, 'trusted record'))
    as('admin', fail(`select public.admin_release_claim('${studentClaim}',null)`, 'verification is required'))
    as('admin', fail(`select public.admin_release_claim('${studentClaim}','  ')`, 'verification is required'))
    as('student', fail(`update public.university_identities set student_id='FORGED' where user_id='${ids.student}'`, 'permission denied'))
    as('admin', `select public.admin_set_university_identity('${ids.student}','UA-002','Registrar recheck');`)
    sql(`select test.assert((select count(*)=2 from retrace_private.identity_audit where user_id='${ids.student}'),'one audit version per provisioning');`)
  })
  await test('release resolves competitors atomically and records no raw ID in events', () => {
    as('admin', `select public.admin_release_claim('${studentClaim}',' ua-002 ');`)
    sql(`select test.assert((select custody_status='claimed' from public.items where id='main'),'released item');
      select test.assert(not exists(select 1 from public.claims where item_id='main' and status='pending_review'),'competitors resolved');
      select test.assert((select count(*)=1 from public.item_events where item_id='main' and action='item_released'),'one event');
      select test.assert(not exists(select 1 from public.item_events where metadata::text like '%UA-002%'),'no raw ID');`)
    as('admin', fail(`select public.admin_release_claim('${studentClaim}','UA-002')`, 'not available for release'))
    as('rival', fail(`select ${claim('main')}`, 'not available for claims'))
  })
  await test('personal administrator claims hide all competitors and block review, rejection and release', () => {
    report('conflict')
    const own = as('admin', `select (${claim('conflict')}).id;`).split('\n').at(-1)
    const other = as('student', `select (${claim('conflict')}).id;`).split('\n').at(-1)
    as('admin', `select test.assert((select count(*)=1 from public.claims where item_id='conflict'),'competitor hidden');
      ${fail(`select public.admin_review_claim('${own}','rejected','No',null)`, 'cannot review')}
      ${fail(`select public.admin_review_claim('${other}','rejected','No',null)`, 'cannot review')}
      ${fail(`select public.admin_get_claim_evidence_path('${other}')`, 'unavailable')}`)
    as('admin2', `select public.admin_confirm_turnover('conflict'); select public.admin_review_claim('${own}','approved',null,'Campus office');
      select public.admin_set_university_identity('${ids.admin}','UA-ADMIN','Registrar roster');`)
    as('admin', fail(`select public.admin_release_claim('${own}','UA-ADMIN')`, 'cannot release'))
    as('admin2', `select public.admin_release_claim('${own}','UA-ADMIN');`)
  })
  await test('evidence paths, privacy, immutable storage, and conflict checks are enforced', () => {
    report('evidence')
    const image = `${ids.student}/test-image.png`
    as('student', `insert into storage.objects(bucket_id,name) values ('claim-evidence','${image}');`)
    const evidenceClaim = as('student', `select (${claim('evidence', `'${image}'`)}).id;`).split('\n').at(-1)
    as('rival', fail(`select ${claim('evidence', `'${image}'`)}`, 'own upload folder'))
    as('rival', fail(`select ${claim('evidence', `'${ids.rival}/missing.png'`)}`, 'existing image'))
    as('student', fail(`select ${claim('admin-report', `'${ids.student}/../x.png'`)}`, 'own upload folder'))
    as('admin', `select test.assert(public.admin_get_claim_evidence_path('${evidenceClaim}')='${image}','authorized proxy access');
      select test.assert((select count(*)=0 from storage.objects where name='${image}'),'no admin direct signing access');`)
    as('student', `delete from storage.objects where name='${image}'; update storage.objects set name='changed.png' where name='${image}';
      select test.assert((select count(*)=1 from storage.objects where name='${image}'),'evidence retained');`)
    as('admin', `select ${claim('evidence')}; ${fail(`select public.admin_get_claim_evidence_path('${evidenceClaim}')`, 'unavailable')}
      select test.assert((select count(*)=1 from public.claims where item_id='evidence'),'competing details hidden');`)
  })
  await test('rejection history cannot be used to bypass the administrator evidence conflict', () => {
    report('history-conflict')
    const own=as('admin',`select (${claim('history-conflict')}).id;`).split('\n').at(-1)
    const other=as('student',`select (${claim('history-conflict')}).id;`).split('\n').at(-1)
    as('admin2',`select public.admin_review_claim('${own}','rejected','Different identifying details',null);`)
    as('admin', `select test.assert((select count(*)=1 from public.claims where item_id='history-conflict'),'history remains conflicted');
      ${fail(`select public.admin_review_claim('${other}','rejected','No',null)`, 'cannot review')}
      select ${claim('history-conflict')};`)
  })
  await test('state constraints reject null custody and inconsistent cross-table release', () => {
    sql(fail(`insert into public.items(id,name,status,category,place,custody_status) values ('null-custody','X','found','X','X',null)`, 'check constraint'))
    // Force deferred constraints inside the exception subtransaction.
    sql(fail(`do $b$ begin update public.items set custody_status='claimed',claimed_at=now(),claimed_by='${ids.student}' where id='admin-report'; set constraints all immediate; end $b$`, 'inconsistent'))
  })
  await test('missing trusted identity blocks release and legacy self-report claims cannot be approved', () => {
    report('missing-identity')
    const c = as('rival', `select (${claim('missing-identity')}).id;`).split('\n').at(-1)
    as('admin', `select public.admin_confirm_turnover('missing-identity'); select public.admin_review_claim('${c}','approved',null,'Campus office');
      ${fail(`select public.admin_release_claim('${c}','UNTRUSTED')`, 'trusted record')}`)
    const legacyOwn='10000000-0000-0000-0000-000000000002'
    sql(`insert into public.claims(id,item_id,claimant_id,lost_place,lost_date,lost_time,identifying_details)
      values ('${legacyOwn}','admin-report','${ids.admin}','X',current_date,'10:00','X');`)
    as('admin2', fail(`select public.admin_review_claim('${legacyOwn}','approved',null,'Campus office')`, 'self-reported'))
  })
  await test('failure during release rolls back item, winner, competitors and all release events', () => {
    report('rollback')
    const c = as('student', `select (${claim('rollback')}).id;`).split('\n').at(-1)
    as('rival', `select ${claim('rollback')};`)
    as('admin', `select public.admin_confirm_turnover('rollback'); select public.admin_review_claim('${c}','approved',null,'Campus office');`)
    sql(`create function test.fail_release() returns trigger language plpgsql as $b$ begin
      if new.item_id='rollback' and new.action='item_released' then raise exception 'Forced audit failure'; end if;
      return new; end $b$;
      create trigger forced_failure before insert on public.item_events for each row execute function test.fail_release();`)
    as('admin', fail(`select public.admin_release_claim('${c}','UA-002')`, 'Forced audit failure'))
    sql(`select test.assert((select custody_status='in_custody' from public.items where id='rollback'),'item rollback');
      select test.assert((select released_at is null from public.claims where id='${c}'),'winner rollback');
      select test.assert((select count(*)=1 from public.claims where item_id='rollback' and status='pending_review'),'competitor rollback');
      select test.assert(not exists(select 1 from public.item_events where item_id='rollback' and action in ('item_released','claim_rejected')),'event rollback');
      drop trigger forced_failure on public.item_events;`)
  })
  await test('claimant and administrator personal notifications include release outcomes', () => {
    as('student', `select test.assert(exists(select 1 from public.get_notifications() where title='Item released'),'student release message');`)
    as('admin', `select test.assert(exists(select 1 from public.get_notifications() where title='Item released'),'admin personal release message');`)
    as('rival', `select test.assert(exists(select 1 from public.get_notifications() where body='Item released to another verified claimant.'),'competitor reason');`)
  })
  await test('concurrent approvals serialize: one approved claim and one approval event', async () => {
    report('race-approve')
    const a = as('student', `select (${claim('race-approve')}).id;`).split('\n').at(-1)
    const b = as('rival', `select (${claim('race-approve')}).id;`).split('\n').at(-1)
    as('admin', `select public.admin_confirm_turnover('race-approve');`)
    const outcomes = await Promise.allSettled([
      asyncSql(`begin; ${session('admin')} select public.admin_review_claim('${a}','approved',null,'Campus office'); select pg_sleep(0.3); commit;`),
      asyncSql(`begin; ${session('admin2')} select public.admin_review_claim('${b}','approved',null,'Campus office'); commit;`),
    ])
    assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1)
    assert.match(outcomes.find(x=>x.status==='rejected').reason.message,/already approved/)
    sql(`select test.assert((select count(*)=1 from public.claims where item_id='race-approve' and status='approved'),'unique approval');
      select test.assert((select count(*)=1 from public.item_events where item_id='race-approve' and action='claim_approved'),'unique approval event');`)
  })
  await test('submission racing release either closes atomically or fails after item lock', async () => {
    report('race-release')
    const c = as('student', `select (${claim('race-release')}).id;`).split('\n').at(-1)
    as('admin', `select public.admin_confirm_turnover('race-release'); select public.admin_review_claim('${c}','approved',null,'Campus office');`)
    const outcomes = await Promise.allSettled([
      asyncSql(`begin; ${session('admin')} select public.admin_release_claim('${c}','UA-002'); select pg_sleep(0.3); commit;`),
      asyncSql(`begin; ${session('rival')} select ${claim('race-release')}; commit;`),
    ])
    assert.equal(outcomes[0].status,'fulfilled')
    if(outcomes[1].status==='rejected') assert.match(outcomes[1].reason.message,/not available for claims/)
    sql(`select test.assert(not exists(select 1 from public.claims where item_id='race-release' and status='pending_review'),'no stranded claims');`)
  })
  await test('concurrent duplicate submissions and releases produce one transition each', async () => {
    report('race-duplicate')
    const submissions = await Promise.allSettled([
      asyncSql(`begin; ${session('student')} select ${claim('race-duplicate')}; select pg_sleep(0.3); commit;`),
      asyncSql(`begin; ${session('student')} select ${claim('race-duplicate')}; commit;`),
    ])
    assert.equal(submissions.filter(x=>x.status==='fulfilled').length,1)
    const c=sql(`select id from public.claims where item_id='race-duplicate';`)
    as('admin', `select public.admin_confirm_turnover('race-duplicate'); select public.admin_review_claim('${c}','approved',null,'Campus office');`)
    const releases = await Promise.allSettled([
      asyncSql(`begin; ${session('admin')} select public.admin_release_claim('${c}','UA-002'); select pg_sleep(0.3); commit;`),
      asyncSql(`begin; ${session('admin2')} select public.admin_release_claim('${c}','UA-002'); commit;`),
    ])
    assert.equal(releases.filter(x=>x.status==='fulfilled').length,1)
    sql(`select test.assert((select count(*)=1 from public.item_events where item_id='race-duplicate' and action='claim_submitted'),'one submission');
      select test.assert((select count(*)=1 from public.item_events where item_id='race-duplicate' and action='item_released'),'one release');`)
  })
  await test('authenticated evidence proxy fails before download and rechecks after download', async () => {
    const source = fs.readFileSync('supabase/functions/_shared/claim-evidence.ts','utf8')
    const { code } = await transform(source,{loader:'ts',format:'esm'})
    const { downloadClaimEvidence } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
    let downloads=0, calls=0
    const store={storage:{from:()=>({download:async()=>{downloads++;return {data:new Blob(['image'],{type:'image/png'})}}})}}
    const denied={rpc:async()=>({error:new Error('denied')})}
    assert.equal((await downloadClaimEvidence(denied,store,'id')).status,403); assert.equal(downloads,0)
    const conflicted={rpc:async()=>++calls===1?{data:'owner/image.png'}:{error:new Error('now conflicted')}}
    assert.equal((await downloadClaimEvidence(conflicted,store,'id')).status,403)
    assert.equal((await downloadClaimEvidence({rpc:async()=>({data:'owner/image.png'})},store,'id')).status,200)
    assert.equal(downloads,2)
    const badStore={storage:{from:()=>({download:async()=>({data:new Blob(['html'],{type:'text/html'})})})}}
    assert.equal((await downloadClaimEvidence({rpc:async()=>({data:'owner/image.png'})},badStore,'id')).status,415)
  })
  await test('trusted roster provisioning and post-migration readiness SQL execute', () => {
    const batch=fs.readFileSync('supabase/student-profiles.sql','utf8')
      .replace('replace-me@example.invalid','finder@ua.edu.ph').replace('REPLACE-STUDENT-ID','UA-FINDER')
      .replace('REPLACE-VERIFIED-ROSTER-REFERENCE','Test authoritative roster')
    sql(batch)
    sql(`select test.assert((select student_id='UA-FINDER' from public.university_identities where user_id='${ids.finder}'),'trusted roster provisioned');
      select test.assert((select raw_user_meta_data->>'student_id'='UNTRUSTED' from auth.users where id='${ids.finder}'),'old metadata preserved, not trusted');`)
    sql(fs.readFileSync('supabase/inspection/claim-workflow-readiness.sql','utf8'))
  })
  await test('all Edge Function TypeScript transforms in memory without a deployment', async () => {
    const walk = (dir) => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)])
    for(const file of walk('supabase/functions').filter(p=>p.endsWith('.ts'))) await transform(fs.readFileSync(file,'utf8'),{loader:'ts'})
  })
  await test('anonymous photo reads work without helper grants while evidence stays private', () => {
    const photo = `${ids.finder}/public-photo.jpg`
    as('finder', `insert into storage.objects(bucket_id,name) values ('item-photos','${photo}');`)
    sql(`begin; set local role anon;
      select test.assert((select count(*)=1 from storage.objects where bucket_id='item-photos'),'anonymous photos readable');
      select test.assert((select count(*)=0 from storage.objects where bucket_id='claim-evidence'),'anonymous evidence hidden');
      ${fail(`select retrace_private.can_read_evidence('anything')`, 'permission denied')}
      ${fail(`insert into storage.objects(bucket_id,name) values ('claim-evidence','anything')`, 'row-level security')}
      commit;`)
  })
  await test('Auth app metadata is authoritative without changing legacy memberships or helper', () => {
    assert.equal(sql(`select pg_get_functiondef('public.is_admin()'::regprocedure);`),legacyAdminDefinition)
    as('missing',`select test.assert(public.is_admin(),'legacy membership retained');
      select test.assert(not retrace_private.is_admin(),'membership does not promote Auth role');
      ${fail(`select public.admin_confirm_turnover('legacy')`, 'Admin access required')}`,null)
    as('admin2',`select test.assert(not public.is_admin(),'not a legacy member');
      select test.assert(retrace_private.is_admin(),'Auth admin remains authorized');`)
    sql(`select test.assert((select count(*)=2 from public.admins),'members unchanged');
      select test.assert((select coalesce(raw_app_meta_data->>'role','')<>'admin' from auth.users where id='${ids.missing}'),'no promotion');`)
  })
  await test('non-superuser migration succeeds and unneeded DDL grants are removed', () => {
    sql(`select test.assert((select not rolsuper and rolbypassrls from pg_roles where rolname=current_user),'non-superuser migration owner');
      select test.assert(not has_table_privilege('anon','public.admins','TRUNCATE'),'legacy admin truncate denied');
      select test.assert(not has_table_privilege('authenticated','public.admins','REFERENCES'),'legacy admin references denied');
      select test.assert(not has_table_privilege('service_role','public.claims','TRUNCATE'),'service truncate denied');
      select test.assert(has_table_privilege('service_role','public.claims','SELECT'),'service data access retained');
      select test.assert(not has_column_privilege('authenticated','public.items','contact_name','SELECT'),'legacy contact remains private');`)
  })
  await test('single-row supplemental inspection exports complete grants and no personal records', () => {
    const afterInspection=inspectSupplement()
    for(const {report,json} of [beforeInspection,afterInspection]){
      assert.equal(report.inspection_version,'checkpoint-4c-v1')
      for(const key of ['Q9_table_privileges','Q10_column_privileges']) assert.equal(report[key].row_count,report[key].rows.length)
      assert.ok(report.Q10_column_privileges.row_count>100,'all column grants bypass the outer 100-row cap')
      for(const id of Object.values(ids)) assert.ok(!json.includes(id),'no individual user IDs')
      for(const text of ['@ua.edu.ph','UNTRUSTED','UA-002','Private owner mark','test-image.png']) assert.ok(!json.includes(text),'no personal values')
      assert.ok(report.event_trigger_attachments.some(x=>x.event_trigger==='retrace_test_auto_rls'))
    }
    assert.equal(beforeInspection.report.storage_policy_owner_access.inspection_role_inherits_owner,false)
    assert.equal(afterInspection.report.storage_policy_owner_access.inspection_role_inherits_owner,true)
    assert.deepEqual(beforeInspection.report.administrator_reconciliation,{both_sources:1,membership_only:1,auth_metadata_only:1,orphan_memberships:0})
    assert.equal(beforeInspection.report.consistency_counts.review_metadata_inconsistent,1,'known dirty legacy row detected')
  })
  await test('corrected delete-user handler cannot act as an account-creation endpoint', async () => {
    const source=fs.readFileSync('supabase/functions/delete-user/index.ts','utf8')
    const {code}=await transform(source,{loader:'ts',format:'cjs'})
    let handler,role='admin',deleted=[]
    const createClient=()=>({auth:{getUser:async()=>({data:{user:{id:ids.admin,app_metadata:role===null?{}:{role}}},error:null}),
      admin:{deleteUser:async id=>{deleted.push(id);return {error:null}}}}})
    vm.runInNewContext(code,{require:()=>({createClient}),exports:{},module:{exports:{}},
      Deno:{serve:fn=>{handler=fn},env:{get:name=>'synthetic-'+name}},Response,Request,console})
    const invoke=(body,authorization='Bearer synthetic-test-session')=>handler(new Request('http://isolated.test/delete-user',{
      method:'POST',headers:{'Content-Type':'application/json',...(authorization?{Authorization:authorization}:{})},body:JSON.stringify(body)}))
    assert.equal((await invoke({email:'synthetic-student@example.invalid',temporaryPassword:'synthetic-only'})).status,400)
    assert.equal((await invoke({userId:'invalid'})).status,400)
    assert.equal((await invoke({userId:ids.admin})).status,400)
    assert.equal((await invoke({userId:ids.student},'')).status,401)
    role=null;assert.equal((await invoke({userId:ids.student})).status,403)
    role='user';assert.equal((await invoke({userId:ids.student})).status,403)
    assert.equal(deleted.length,0)
    role='admin';assert.equal((await invoke({userId:ids.student})).status,200)
    assert.deepEqual(deleted,[ids.student])
  })
  fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify({passed,postgres:toolVersion,isolated:true,sharedDatabaseContacted:false},null,2))
  console.log(`\n${passed} backend tests passed on ${toolVersion}. Isolated PostgreSQL port ${port}; no shared database contacted.`)
} finally {
  if(started) command('pg_ctl',['-D',dataDir,'-m','fast','-w','stop'])
  // Retain the unique test cluster/log for diagnosis; never delete pre-existing data.
  console.log(`Isolated test artifacts: ${dir}`)
}
