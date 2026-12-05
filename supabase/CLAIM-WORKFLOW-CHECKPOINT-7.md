# Checkpoint 7 - final deployment readiness

2026-12-02, Asia/Manila. Official repository only:
`C:/Users/Coco/Documents/SOFTDEV_PROJ/RETRACE`.

**GO for code review. NO-GO for production execution until the gates below pass and
explicit deployment/Git approval is given.** No production reads or changes were
performed in this checkpoint. Nothing was staged, committed or pushed. This runbook
supersedes earlier checkpoint deployment instructions, including PITR suggestions
and old CLI flag examples. Instructions below are prepared commands, not executed
production operations.

## Evidence and review

- The project developer reports manual acceptance **25/25, zero failures**:
  student claiming 4, competing claims 2, review 3, resubmission 2, approval 1,
  verification 3, release 5, regression 5. Recorded in Checkpoint 6; these are
  developer-executed results, not agent-observed production tests.
- Patched react-router-dom/react-router 7.18.4 to **7.18.5** without a major upgrade.
  GHSA-2rq8-3rm6-2w8f affects Framework SSR lazy route discovery/unstable RSC;
  GHSA-qhgm-jj2j-75wj affects Framework data deserialization. Repository review
  shows Vite static output with declarative BrowserRouter/createRoot, no Framework
  SSR/RSC entry. Their vulnerable server paths are therefore not present in this
  configuration (an applicability inference). The minimal compatible patch removes
  both advisories anyway. `npm audit` now reports **zero vulnerabilities**.
- Affected checks actually rerun after the patch: frontend **47/47** and real local
  Supabase/Chrome integration **9/9 groups**, including all 18 workflow scenarios.
  Existing PostgreSQL 17.11 backend **30/30 groups** remain the accepted Checkpoint 6
  result; unchanged migration/RPC code did not warrant rerunning them here.
- Final production build PASS; reference check parsed 25 frontend files with no
  unresolved references; isolation guards 5/5 PASS; git diff --check PASS.
- Release SQL templates were exercised on the isolated restored PG17 database:
  both consolidated queries and policy export work in READ ONLY transactions;
  empty roster fails, identical mapping preserves its audit version, conflicting
  identity fails without audit changes. Exported policy DDL recreated successfully
  inside a rolled-back recovery transaction. They have not run against production.
- Read-only Storage backup helper copied and hash-verified **2 buckets/60 local
  files**. Recovery was rerun after preserving database ownership (`postgres`):
  separate DB and separate Storage volume match rows, policy/function/ACL hashes,
  student RLS and every file hash. This is same-cluster recovery, not a fresh hosted
  project/Auth login restoration or hosted PITR verification.
- Accumulated changes reviewed against Development
  `a5eeb26c21a5fe1e669506f5a8e36b56000ef956`; remote Development also matched this
  commit during preparation. Frontend changes are confined to claiming, staff
  actions, session protection, identity display and existing handler/route defects.
  Home/Browse, shared visual components/styles, main entry, Vite and Vercel config
  retain Development versions. Backend changes cover RPC/RLS/Storage, private
  evidence proxy, admin data and corrected deletion; existing event logging and
  unique indexes remain. No unrelated redesign was added.
- `release-files.json` is the explicit complete future commit allowlist, including
  reproducible tests and templates. `npm run check:release` requires an empty index,
  checks all accumulated paths, scans for current environment/runtime credentials
  and generated account identifiers, verifies SQL parity, and writes private file
  SHA-256 fingerprints. `--staged` checks the exact index after later approval.
  This targeted scan is not a guarantee against every possible secret format;
  review the actual staged diff before committing.
- Runtime accounts, passwords, generated rows/inspection exports, logs, local
  environments, screenshots, dumps and Storage archives stay ignored under
  `.integration/`, `.release-private/` or existing ignored paths. No production
  `.env.local` changes. Historical reports remain, but generated account addresses,
  IDs and item links were removed from the candidate report. Synthetic fixture
  definitions/test code are intentionally included; generated account data is not.

## Migration and permissions

Production must receive **only**
`supabase/migrations/202611300001_secure_claim_workflow.sql` for this upgrade.
Never run fresh-install `items.sql`, integration baseline/fixtures, `db reset`, or
an unreviewed blanket `db push` on production. Fresh-install SQL ends with the same
canonical migration bytes. SHA-256 of the canonical migration at this review:

`e0435f98bcb0f598312445c14df38c465492a456833854e87367b71af1be95a6`

The migration starts BEGIN and ends COMMIT. Its first operation probes real
Storage policy capability by creating/dropping a false restrictive policy inside
that transaction. A failure rolls back; do not rerun fragments or continue after
an error. Several CREATE operations deliberately make blind reruns unsafe.
It retains records, legacy `public.admins`/helper, unique indexes and event logging;
adds trusted identity/audit storage; replaces relevant permissions/RPCs/policies;
keeps historical CHECKs NOT VALID while enforcing them on new writes. No automatic
administrator promotions/demotions or unverified identity backfill occur.

Run as the trusted SQL Editor migration role (normally postgres). It needs app
schema/table DDL, Auth role reads and FK references, Storage reads/row locks/bucket
writes, and supported policy-management capability on `storage.objects`.
Ownership inheritance is not the only supported path: Supabase's scoped
`supautils.policy_grants` can authorize policies. This was verified locally under
non-superuser postgres without managed-owner inheritance. Production capability
still needs the one preflight below. If unavailable, stop and use Dashboard's
supported policy-management path or Supabase Support. Never SET ROLE to a managed
owner, grant managed roles, change ownership or weaken RLS to bypass the blocker.

`retrace_private` remains outside API exposure. Authenticated schema USAGE for RLS
helpers is intentional; it does not authorize private tables or expose the schema.
Dashboard's table/function selection display is not an ACL audit: effective grants,
RLS and actual API behavior determine access. Keep public/graphql_public exposed,
automatic table exposure OFF, private schema unexposed; don't mass-grant objects to
make the earlier "0 of 5/0 of 8" display change.

## Execution order after explicit approval

### 1. One operator session: settle the gates

Use the official repository and the installed locked CLI (`npx.cmd --no-install
supabase`, version 3.1.0); no linking of this repository to production is required.

In one Dashboard pass, privately record project reference/environment, Free plan,
current API exposed schemas/automatic exposure, existing four functions' JWT ON,
Auth URL/redirect/SMTP settings, extension/encryption/MFA recovery requirements,
and Vercel production branch/automatic deployment plus any Git-triggered database
migration automation. Do not copy keys, user rows or passwords into a report.
The two metadata administrators remain authoritative; legacy admins stays intact.
Confirm ID normalization (trim/uppercase) and the registrar/staff roster owner.

Run **all of `supabase/inspection/deployment-preflight.sql` once** in SQL Editor
as the intended migration role. Export its one JSON cell privately. Require all
19 consistency counts zero; expected prior reconciliation is metadata-only 2,
legacy-only 0, both 0, orphan 0. Investigate drift instead of changing membership.
Require relevant privileges true and either supported scoped Storage policy grant,
ownership or genuine superuser capability. Candidate objects already present must
be false; otherwise stop and reconcile prior application/migration history.
The migration's real transactional probe remains the final permission check.

Also confirm an approved operations window and recovery destination. A maintenance
page alone cannot stop direct API writers; arrange actual quiescence of staff,
clients/jobs and any API consumers for the backup-to-cutover interval. No database
maintenance lock/flag was added. If writes cannot be quiesced, stop and agree a
consistent-snapshot/delta strategy before taking separate DB and Storage exports.
Free plan does not guarantee a spare recovery project: confirm an available slot
or an explicitly approved alternative. Do not delete production to free a slot.

### 2. Take and verify a real Free-plan backup before migration

Free plan has **no automatic daily backup and no PITR**. Do not assume a Dashboard
Restore button or a provider snapshot exists. Operator exports and an independently
verified recovery path are mandatory. Keep the source project unchanged.

Use Dashboard Connect's direct URL if IPv6 works, otherwise **session pooler port
5432**, not transaction pooler 6543. Use the existing authorized DB credential;
do not reset it solely for this procedure. Configure `sslmode=require` (prefer
verify-full with the official CA when available). Store operator configuration in
an access-restricted, ignored `.release-private/operator.json`, populated locally:
fields `projectRef`, `databaseUrl`, `url`, `serviceRoleKey`. No real values in source,
chat, command history or screenshots. Prefer a private password manager for durable
storage; the file and dumps require restricted Windows ACLs and encrypted storage.
CLI subprocess arguments can be visible locally; use a trusted operator workstation.
Do not use --debug/transcripts or publish backup logs.

PowerShell, **only after backup approval**, one command per line; stop on every
nonzero native exit code (`if ($LASTEXITCODE -ne 0) { throw 'Backup failed' }`):

```powershell
$releaseOperator = Get-Content -Raw .release-private/operator.json | ConvertFrom-Json
$releaseBackup = Join-Path (Resolve-Path .release-private) ('backups/db-' + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $releaseBackup | Out-Null
npx.cmd --no-install supabase db dump "--remote=$($releaseOperator.databaseUrl)" --role-only -f "$releaseBackup/roles.sql"
npx.cmd --no-install supabase db dump "--remote=$($releaseOperator.databaseUrl)" -f "$releaseBackup/schema.sql"
npx.cmd --no-install supabase db dump "--remote=$($releaseOperator.databaseUrl)" --data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes -f "$releaseBackup/data.sql"
psql.exe --dbname "$($releaseOperator.databaseUrl)" -X -At -v ON_ERROR_STOP=1 -f supabase/release/export-managed-customizations.sql -o "$releaseBackup/managed-customizations.sql"
pg_dump.exe --dbname "$($releaseOperator.databaseUrl)" --schema-only --schema=auth --schema=storage --file="$releaseBackup/managed-schema-review.sql"
node scripts/release/backup-storage-readonly.mjs .release-private/operator.json --approved-production-read
```

Use PostgreSQL 17 client executables (the prepared PG17 bin directory can be placed
on this shell's PATH). The managed-schema file is a review/reference copy, not a
script to recreate Supabase-managed services. The custom export preserves policies
and application triggers on managed tables separately from normal CLI schema dumps.
Review the reference copy for any custom managed-schema function/index not covered
by that export; none may be silently lost. If migration history exists, additionally
export its schema/data with `db dump --schema supabase_migrations` (schema) and
`--schema supabase_migrations --data-only --use-copy` (data) into the same directory.

Archive deployed source/settings separately (downloads do not invoke functions):

```powershell
New-Item -ItemType Directory -Path .release-private/hosted-before -Force | Out-Null
foreach ($releaseFunction in @('create-student','delete-user','list-admin-data','list-users')) {
  npx.cmd --no-install supabase functions download $releaseFunction "--remote=$($releaseOperator.projectRef)" --workdir .release-private/hosted-before
  if ($LASTEXITCODE -ne 0) { throw 'Function archive failed' }
}
Get-ChildItem -LiteralPath .release-private/backups -Recurse -File | Get-FileHash -Algorithm SHA256 | Export-Csv .release-private/backup-SHA256.csv -NoTypeInformation
```

Keep function secrets/settings, Auth/email/redirect configuration, API/Realtime
settings and frontend artifact/environment references in the private recovery ledger;
DB dumps do not capture these. Do not expose their values. Retain a second encrypted
off-device copy of DB files, Storage directory plus manifest/checksums and function
archive. Files contain passwords/hashes, real records and evidence; never Git.

Before proceeding, verify the data dump includes Auth users and relevant Auth tables,
public items/claims/events/admins and Storage metadata; after migration include
university_identities and retrace_private.identity_audit too. Check sizes/checksums
and compare source aggregate counts against a restoration into a NEW isolated
Supabase-compatible target. Restore managed customizations there and verify RLS,
Auth and evidence bytes, not only a successful SQL exit. Record duration and counts.
The prior synthetic same-cluster rehearsal does not establish portability of the
new production export, encrypted Auth/MFA/Vault content or a fresh hosted recovery.
Resolve encryption keys/service configuration privately with supported Supabase
procedures if used; a Vault schema existing alone does not establish actual usage.
No verified real backup/restore receipt exists yet: this remains a deployment gate.

### 3. Freeze the reviewed Git candidate, but delay the push

Only after explicit staging/commit approval, use the exact allowlist below. The
private staging list is UTF-8, one allowlisted path per line; it contains no glob.
First `git ls-remote origin refs/heads/Development` must still match a5eeb26; if it
changed, stop and review/reconcile, never force-push or reset completed work.

```powershell
npm.cmd run check:release
node -e "const f=require('./release-files.json').files;require('fs').writeFileSync('.release-private/staging-paths.txt',f.join('\n')+'\n')"
git diff a5eeb26 --stat
git add --pathspec-from-file=.release-private/staging-paths.txt
node scripts/check-release-candidate.mjs --staged
git diff --cached --check
git diff --cached
# Review every staged path/content; index must match release-files.json exactly.
git commit -F .release-private/commit-message.txt
git status --short
```

A suggested commit message is prepared privately. These commands have NOT run.
Never `git add .`, add ignored files with -f, or include runtime exports. Delay
Development push if it triggers frontend rollout; backend must be ready first.
If Git automation would also reapply the migration, stop and coordinate history /
automation before any push. Manual SQL Editor execution needs an operator ledger
and deliberate reconciliation with any future CLI migration-history workflow;
do not mark it applied before successful COMMIT or let automation apply it twice.

### 4. Apply the database migration, then trusted identities

During the approved quiet window, after the verified backup, paste the **entire
canonical incremental migration** into SQL Editor using the role checked above,
execute once, and save its success/commit timestamp and file SHA in the private
ledger. On any error stop, verify rollback/transaction state, and investigate;
never continue with individual statements. There is no destructive down migration.

For existing users, privately map Auth UUIDs to an **independent registrar roster
or in-person authorized verification**. Never backfill from editable user_metadata.
Copy `supabase/release/provision-existing-identities.sql` into `.release-private/`;
add reviewed rows or load the private CSV (user_id,student_id,verification_reference)
at its indicated point with psql's \copy. Run the complete private transaction as
the trusted operator. It fails empty, rejects unknown accounts/duplicate IDs/
conflicts, and preserves identical mappings. It does not change passwords, profile
fields, administrator roles or reset flags. Corrections need separate individual
review. The trigger records an opaque version and timestamp; SQL provisioning has
verified_by NULL, meaning operator provisioning, with private roster/audit reference.
An authenticated *different* administrator may instead call
admin_set_university_identity; ordinary users cannot write the trusted table.

Provision approved unreleased claimants before enabling release; unverified users
may still browse/report/claim but cannot complete physical release. Staff must
actually compare the presented university ID: typing the ID is an attestation,
not automatic document authentication. Keep full IDs and scans out of logs/events.

Replacement new-account provisioning: Authentication > Users > Add user/invite via
the trusted Dashboard operator, then verified roster provisioning. No shared/default
password; deliver invitations/temporary credentials privately. Existing
`student-profiles.sql` is only for deliberately reviewed NEW-account setup (it sets
must_change_password/profile fields); do not run it over all existing accounts.
Normal student/admin claiming roles stay unchanged; no legacy admin-table cleanup.

### 5. Update the three required Edge Functions; retire the obsolete function

```powershell
npx.cmd --no-install supabase functions deploy list-admin-data delete-user get-claim-evidence "--remote=$($releaseOperator.projectRef)" --workdir .
```

Stop on error. CLI3 flag is **--remote**, not legacy --project-ref. Never
--no-verify-jwt or --prune. Keep JWT verification ON for all functions, including
unchanged list-users; confirm after deployment in the same Dashboard session.
Platform-supplied Supabase secrets stay server-side; no frontend service-role key.
Download the newly active delete-user source privately and verify its active code
calls deleteUser for explicit UUID deletion and contains **no createUser**. It
rejects self-deletion/invalid payloads. Correcting the confirmed misdeployment is
mandatory; do not execute a destructive user deletion merely as a smoke test.

Confirm the Dashboard provisioning replacement works for authorized staff and no
remaining callers exist (repository search found none; owner knows no external
callers). Then, only with explicit retirement approval and archived old code:

```powershell
npx.cmd --no-install supabase functions delete create-student "--remote=$($releaseOperator.projectRef)" --workdir .
```

Do not redeploy the legacy create-student implementation as a fallback. Keep normal
account management via supported Dashboard/server operators. Deletion of users
with retained claims/audit/evidence may legitimately fail FK/Storage protections;
retain records and investigate instead of cascading histories away.
Stop all old signed-evidence-link issuers; account for their longest outstanding
TTL (previously 600 seconds; verify actual maximum) before declaring conflict
privacy effective. Existing downloaded files cannot be revoked.

### 6. One postflight, then coordinated frontend push/release

Run **all of `supabase/inspection/deployment-postflight.sql` once** in SQL Editor.
Require all 19 consistency counts zero, required_constraint_count 5,
required_rpc_count 10, forbidden_browser_grants false, correct
RPC grants (anon false; authenticated true except record_claim_submission false),
claim-evidence private/item-photos public, identity audit count coherent and no
approved unreleased claimant missing trusted identity. NOT VALID CHECKs are expected;
validating old rows is a separately approved step. Preserve the legacy admin counts.
In Dashboard confirm retrace_private is still unexposed, exposure settings unchanged,
and deployed JWT ON. Refresh admin sign-in so current Auth metadata and token agree.

Only after backend/postflight approval, push the already reviewed commit:

```powershell
git ls-remote origin refs/heads/Development
# STOP if remote moved since the reviewed base. No force push.
git push origin Development
```

Use the project's existing Vercel workflow. If Development is not the production
branch, review its preview and explicitly promote the same validated artifact;
do not guess the production branch. Ensure frontend environment targets the intended
project with ONLY public URL/publishable key. No integration mode, local key, dump,
private schema or service credential in the artifact. Backend changes and frontend
must release within the coordinated window; old frontend writes may fail safely.

Before reopening: anonymous browse/photos/search/details; authenticated personal
routes/notifications; real staff queues/evidence; denied unauthenticated/private
schema/conflicted access; CORS/JWT and expired-session behavior. Use existing
authorized data read-only by default. Any production write smoke test (reports,
claims, approvals, releases, account deletion) requires specific approved accounts
and scope; do not run isolated fixture/provision/demo/test scripts on production.
Monitor sanitized errors/aggregate status counts. Record the deployed commit,
migration SHA/time, Edge versions, acceptance and recovery receipt privately.

## Recovery if a gate fails

Before migration COMMIT: stop; its transaction rollback preserves the prior state.
After COMMIT: keep operations paused, preserve all new claims/releases/identity
audits/evidence and prefer a reviewed forward fix. A frontend-only revert can be
incompatible; show maintenance until a compatible artifact exists. Never restore
the known-bad account-creation delete-user code or insecure evidence issuer/RLS.

If full recovery is necessary, use a **NEW** Supabase-compatible recovery target
with reviewed role/schema compatibility, extensions and equivalent supported
Storage policy capability. Keep the original project intact. The official logical
restore order (after reviewing reserved-role conflicts) is:

```powershell
# $releaseRecovery.databaseUrl is from a separate PRIVATE recovery configuration.
# Assert its project identity differs from production before any restore command.
psql.exe --dbname "$($releaseRecovery.databaseUrl)" -X --single-transaction -v ON_ERROR_STOP=1 -f "$releaseBackup/roles.sql" -f "$releaseBackup/schema.sql" -c "SET session_replication_role = replica" -f "$releaseBackup/data.sql"
psql.exe --dbname "$($releaseRecovery.databaseUrl)" -X --single-transaction -v ON_ERROR_STOP=1 -f "$releaseBackup/managed-customizations.sql"
```

This applies to a prepared empty recovery target, not an existing production DB.
Review already-existing platform roles/owners and target managed-schema versions
before restore; if a grant/replication-role setting is unsupported, stop and follow
Supabase's documented recovery path, never grant yourself managed ownership.
Restore migration history separately if exported. If the backup predates this
migration, apply the reviewed forward hardening migration and independently verified
roster to the isolated restored target before exposing it. If it already contains
the migration, verify its state instead of blindly reapplying it. Restoring a
baseline privately is not permission to reopen insecure legacy policies.
Recreate platform settings and server secrets privately. Auth encrypted factors/Vault contents need verified
key/config portability; unsupported restoration is a blocker, not a skipped error.

DB restoration gives Storage **metadata only**. For every private manifest entry,
verify the backup file SHA-256, restore/create its original bucket with the same
privacy/MIME/size settings, then upload bytes through the recovery project's Storage
API to that exact bucket/key with recorded contentType (upsert only to the approved
restored target). Verify all downloaded restored hashes/counts and authorization.
Do not replay SQL metadata alone and assume objects exist. The helper provides the
manifest/bytes; it deliberately has no production upload/restore mode. Use a
reviewed target-only upload script/tool and rehearse it before approving recovery.
The local volume restore is not a hosted Storage API restore rehearsal.

A new hosted project has new URL/keys: preserve Auth/item/claim UUIDs; adjust ONLY
old-project item photo/hero URL prefixes in restored rows to the new Storage base
(evidence paths are relative), update frontend URL/public key and Auth redirects,
restore approved Edge code, require fresh sign-in, then verify Auth/RLS/Storage and
workflow before redirecting traffic. Do not modify original records for this test.
Reconcile every write/file since the backup cut-off before reopening; do not lose
physical-release history. Free recovery is operator-managed, not an instant PITR.

## Remaining release gates

1. Explicit approval for production execution and the separately identified Git
   staging/commit/push/function-retirement actions.
2. One fresh preflight JSON plus one Dashboard worksheet confirming capability,
   exposure/JWT/automation and approved quiet window; no stale baseline rerun.
3. Actual private production DB + Storage + settings/source backup and independently
   verified restore receipt/recovery capacity. Free-plan recovery assumptions,
   custom managed objects and encrypted Auth/Vault portability must be resolved.
4. Independently verified identity roster/provisioning and operator ownership.

No application-code blocker was found in the accepted workflow or patched Router
validation. Hosted migration/functions/Storage and live rollout remain unverified
until those gates pass. Nothing in this report authorizes a production mutation.

## Files changed in Checkpoint 7

Modified: `.gitignore`, `README.md`, `package.json`, `package-lock.json`,
`scripts/local-integration/recovery.mjs`, `supabase/CLAIM-WORKFLOW-CHECKPOINT-6.md`.

Added: `release-files.json`, `scripts/check-release-candidate.mjs`,
`scripts/release/backup-storage-readonly.mjs`,
`scripts/local-integration/test-release-templates.mjs`,
`supabase/inspection/deployment-preflight.sql`,
`supabase/inspection/deployment-postflight.sql`,
`supabase/release/export-managed-customizations.sql`,
`supabase/release/provision-existing-identities.sql`, and this report.

The complete accumulated 71-file candidate is listed in `release-files.json`.
No staging happened. Private future staging/message files and test/backup results
were generated only in ignored directories and are not candidate files.

## Source references checked 2026-12-02

- [Router route-discovery advisory](https://github.com/remix-run/react-router/security/advisories/GHSA-2rq8-3rm6-2w8f)
- [Router deserialization advisory](https://github.com/remix-run/react-router/security/advisories/GHSA-qhgm-jj2j-75wj)
- [Free-plan backup availability](https://supabase.com/kb/faqs/platform/free-plan-backups)
- [Database backups and Storage limitation](https://supabase.com/docs/guides/platform/backups)
- [Supported logical backup/restore and managed-schema customizations](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supported scoped Storage policy grants](https://github.com/supabase/supautils#manage-policies)
