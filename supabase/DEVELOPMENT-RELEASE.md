# Development and release

Updated 2026-12-06 (Asia/Manila). This is the current academic-project workflow.
It supersedes older checkpoint instructions that made production password access,
a full backup rehearsal or an empty Git index prerequisites for all development.
Historical reports remain evidence; their old approval gates are not Git policy.

For the immediate shared-backend release and local `npm run dev` smoke test, use
[Backend-first release](BACKEND-RELEASE.md). It contains the exact PR/Dashboard
steps; no database password or Vercel access is required for that first release.

## Development collaboration

GitHub is the source of truth for frontend, migrations, Edge Functions, deployment
policy and tests. Work on Development; review through PRs before main. Production
passwords and Vercel owner access are not needed to build, test, commit or push.
Use the existing isolated test setup for backend/browser work; keep its runtime
accounts, keys, generated rows, backups and environment files outside Git.

On 2026-12-06 the 71 reviewed files matched preserved checksums. Remote main had
advanced to 458add2 (the earlier Development merge plus a contributors update).
Development was fast-forwarded to it and the reviewed work restored without a
conflict. The contributor entry is retained. Original implementation semantics,
canonical workflow logic and accepted results are preserved. The later backend
release preparation corrects only transaction packaging, as documented below.

## Why a Development push is safe

- The last operator-confirmed Supabase GitHub configuration deploys production only
  from main. This change does not push or merge main, execute SQL, invoke/deploy
  hosted functions, or change hosted settings. No repository Actions deploy job is
  added. Supabase may create a separate preview branch if its automatic branching
  feature is enabled; that is distinct from production and is not required here.
- vercel.json sets git.deploymentEnabled.Development=false. This blocks ordinary
  automatic Git deployments for that exact branch, even when Vercel owner settings
  cannot be inspected. Other named PR previews keep their existing behavior.
- The ignore command and hosted build command independently reject Development.
  They also hold production/unclassified builds while release-status.json has
  backendReady=false. Therefore the first future main merge can deploy backend
  code without publishing the incompatible new frontend at the same time. The
  last successful frontend remains served. Local npm run build is unaffected.
- Unknown/manual external deployment hooks or manual preview promotion remain an
  owner responsibility. Do not promote the new frontend until the backend is ready.
  No statement here claims owner-only Vercel settings were verified.

## Backend source and migration compatibility

The canonical upgrade is
supabase/migrations/202611300001_secure_claim_workflow.sql.
Fresh-install items.sql ends with the same exact migration. Do not rename the
version to bypass history. The runner now owns transaction control: top-level
BEGIN/COMMIT have been removed so schema changes and version recording remain
atomic. Standalone fresh-install/test callers supply an outer transaction.
The custody/claim SQL logic is unchanged.

Saved production evidence from Checkpoint 8A: PostgreSQL 17.11, required legacy
application schema present, no candidate identity/private objects and no migration
history table. All 19 recorded consistency checks were zero. This is previously
verified evidence, not a new live database inspection. No Q1-Q18 queries are run
or reposted as part of this workflow.

The migration is incremental and assumes that existing schema. The main commits
fetched for this integration contain no migration files, so the repository has no
competing version. The main GitHub integration should apply the pending version
once and record it in its managed history. Do not apply it manually first, mark it
applied before execution or let two executors run it. If the owner reports drift,
reconcile it before merging main instead of resetting/rebuilding production.
Use only the new small read-only release/check-migration-history.sql immediately
before the approved merge; do not repeat the old inspection batches.

Root supabase/config.toml declares all four required function entry points with
JWT verification ON: list-admin-data, list-users, delete-user, get-claim-evidence.
It disables seed execution, targets PostgreSQL 17, includes no remotes, credentials,
Auth URLs or API schema overrides, and leaves retrace_private unexposed. The
integration's execution-role Storage policy capability still needs owner/log
confirmation before main; SQL Editor's postgres evidence does not prove a different
runner's privileges. The migration tests actual supported capability transactionally.

A brand-new Supabase preview DB cannot run this incremental file without the legacy
baseline. Fresh local projects use the existing prepared isolated baseline/fresh-
install path. Do not introduce a production reset/baseline migration just to make
an empty preview pass. Backend deployment preview availability is not a condition
of this Development commit; accepted isolated tests supply the current evidence.

## Practical production sequence: two reviewed main merges

Before the FIRST main merge, record team acceptance in the PR:
- Confirm the existing main/Supabase GitHub automation. Vercel target confirmation
  is required before the later LIVE FRONTEND release, not this backend merge.
- Team explicitly acknowledges that a production backup and fresh-target recovery
  have NOT been verified, understands the risk, and accepts proceeding with the
  limited academic deployment. No checkbox is pre-approved by this commit.
- Agree a short backend deployment/local-smoke no-writes window. The old live
  frontend is incompatible with the new claim/evidence/release contract. Keep its
  workflow operations paused until the separate frontend release; browsing may
  continue. Developers can resume writes using the new local frontend after the
  backend passes smoke tests. See BACKEND-RELEASE.md for the practical sequence.

FIRST merge: keep release-status.json backendReady=false.
1. Supabase's main integration is the sole migration executor. Confirm successful
   application/history of version 202611300001 from deployment logs/status. On an
   error, stop; its transaction must not be bypassed with partial SQL fragments.
2. Confirm the Git-declared functions deploy successfully, especially the corrected
   deletion-only delete-user, the conflict-safe list-admin-data and authenticated
   get-claim-evidence. JWT verification stays ON. Absence of create-student in Git
   does not delete the legacy hosted function: an authorized operator retires it
   once Dashboard account provisioning is available and callers are accounted for.
3. A trusted operator can provision only actual collection participants from an
   independently verified ID/list using the committed identity template/RPC. No
   campus-wide import, editable-metadata backfill or credential sharing is needed.
4. Email/password sign-in and localhost claiming do not require an Auth URL
   change. Password-reset/invite URLs and SMTP remain separate operator checks
   when testing those features; do not treat unavailable Vercel access as a
   backend/local-development blocker.
5. Verify backend status, privacy/authorization and required collection operations
   using approved accounts and an explicitly scoped demo item. Run only the new
   release/verify-backend-release.sql plus Dashboard JWT/schema checks. Retain
   retrace_private outside exposed schemas. Do not run old inspection batches or
   act on someone else's real claim.

SECOND merge: only after backend verification/team review, change
release-status.json backendReady to true in a small PR. The hosted frontend build
is then eligible. Owner confirms main is the intended Vercel production branch or
releases the same reviewed commit explicitly. Check public Browse, sign-in,
notifications, staff queues and authorized workflow behavior before ending the
window. Production write smoke tests require their own approved accounts/scope.

If backend deployment fails before commit, preserve the old state and fix the
cause. If it has committed, hold frontend/operations and prefer a forward fix;
never restore insecure claim/evidence rules or delete claim/audit histories. A
verified production restore is unavailable, so the team must understand this
limitation before the first merge. This risk acceptance is a production gate,
not a reason to withhold development code from GitHub.

## Source and privacy checks

release-files.json explicitly lists the current reviewed commit set. The original
79-file implementation allowlist remains in commit 56a3cbd; follow-up preparation
uses that commit as its base rather than restaging the implementation. Its current
files are release documentation, SQL packaging/verification and affected tests.
npm run check:release checks branch/base ancestry, actual candidate paths,
current known environment/runtime secrets and generated account values, and SQL
parity. The --staged mode checks exactly what will enter the commit. Local file
fingerprints and all operator artifacts remain under ignored .release-private.

Reproducible synthetic fixture definitions are test code. Actual generated users,
records, passwords, database files, logs/inspection result exports and local test
configuration with keys are not commit content. No production password or token
is needed by these checks or the source build. This targeted scan complements
review; it does not certify every possible secret format.

## Validation retained and refreshed

Accepted historical evidence: backend PostgreSQL 17.11 30/30 groups; real isolated
integration 9/9 groups covering 18 scenarios; developer manual acceptance 25/25.
Development integration results below were executed before commit 56a3cbd.
The subsequent backend-release preparation changes transaction packaging, compact
verification SQL, affected tests and release instructions; no claim/RLS/UI business
logic changes. Run the affected PostgreSQL tests and deployment-hold checks.
A repeat of all browser scenarios or production backup rehearsal is not required.
Accepted Development integration validation on 2026-12-06:

| Check | Result |
| --- | --- |
| npm run test:frontend | 47/47 PASS |
| npm run test:integration-guard | 5/5 PASS |
| npm run test:deployment | 6/6 PASS |
| npm run check:references | 25 files parsed, no unresolved references |
| npm run build | PASS |
| Canonical migration SHA-256 / fresh SQL parity at 56a3cbd | unchanged then / PASS |
| Root Supabase config / source entry points | four JWT-protected functions, PG17, seeds off |
| Candidate path/credential scan and git diff --check | PASS |

Backend-release preparation: 34/34 PostgreSQL 17.11 groups and 6/6 deployment
policy tests PASS; exact executable migration logic unchanged except its two
outer transaction statements. Both small read-only SQL queries and fresh SQL
parity PASS. See BACKEND-RELEASE.md for the executed checks.
Historical BEGIN/COMMIT instructions are superseded
by runner-owned atomicity. Preserve previous reports without claiming that hosted
behavior has now been verified.

References:
- https://vercel.com/docs/project-configuration/git-configuration
- https://vercel.com/docs/project-configuration/vercel-json#ignorecommand
- https://supabase.com/docs/guides/deployment/branching/github-integration
