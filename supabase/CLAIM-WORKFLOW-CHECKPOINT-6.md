Final release status (2026-12-07): frontend PR #6 is merged at 0985915.
Developer-reported acceptance: shared Supabase deployment/regular claim submission
PASS, shared administrator tests 7/7 PASS, live website tests 6/6 PASS. Production
trusted-ID and physical release testing are INTENTIONALLY SKIPPED, not passed.
No verified production backup/restore exists. See FRONTEND-RELEASE.md for all six
live cases and pending create-student retirement. Historical isolated evidence
below is retained and no tests are repeated during final cleanup.

Checkpoint 6 - real isolated integration PASS; production rollout pending review
===============================================================================

Updated 2026-12-01 (Asia/Manila). Resumed the prepared project after the owner
installed WSL 2 / Docker Desktop. This report supersedes the earlier blocked
Checkpoint 6 status; the earlier report is preserved under ignored local artifacts.

Official repository only: C:/Users/Coco/Documents/SOFTDEV_PROJ/RETRACE.
Development HEAD remains a5eeb26c21a5fe1e669506f5a8e36b56000ef956. All work remains
unstaged. No production database/function/account/settings changes, hosted function
invocations, commits or pushes occurred. Production .env.local remains byte-identical.

Developer manual acceptance - completed 2026-12-02
--------------------------------------------------

Project developer reports 25/25 PASS, zero failures. This is developer-executed
acceptance, separate from agent-executed automated checks. Checkpoint 6 is accepted
as complete for the isolated environment.

| Area | Passed / total |
| --- | --- |
| Student claiming | 4 / 4 |
| Competing claim | 2 / 2 |
| Administrator review | 3 / 3 |
| Resubmission | 2 / 2 |
| Approval | 1 / 1 |
| Claimant verification | 3 / 3 |
| Physical release | 5 / 5 |
| Final regression | 5 / 5 |
| Total | 25 / 25 |

Checkpoint 7 patches React Router to 7.18.5 and supersedes the prior dependency
advisory note below. See CLAIM-WORKFLOW-CHECKPOINT-7.md for final readiness,
Free-plan backup/recovery, deployment gates and the approval-only Git procedure.

Actual environment and isolation
--------------------------------

Docker Engine 29.9.3 is healthy. Supabase CLI 3.1.0 started the existing, unlinked
.integration/checkpoint6 project on the real Supabase PostgreSQL 17.11.0.018 image
(server 17.11). Both local baseline and canonical incremental migrations applied.
The local Edge Runtime v1.78.1 serves all four copied candidate functions:
list-admin-data, list-users, corrected delete-user and get-claim-evidence. No hosted
function deployment was performed. The local runtime mounted the prepared function
source during startup, so a remote deploy or additional serve process was unnecessary.
Storage API v1.90.1 and PostgREST/Auth/Kong/Realtime/Studio are running and healthy.

All published ports were VERIFIED as 127.0.0.1 only: API 64321, DB 64322, Studio
64323, local mail UI 64324. The frontend listens only on 127.0.0.1:5179. Only
public/graphql_public are API-exposed; automatic exposure is OFF; retrace_private
is not exposed. Function JWT verification is ON. All SDK/test targets are fixed to
this local project. The integration frontend disables dotenv/VITE_* environment
loading and uses fixed local definitions and CSP; browser automation blocks every
non-local network request and uses fresh, isolated Chrome profiles. Real network
responses are used throughout; there are no mocked service routes in these tests.

Provisioned four confirmed primary synthetic accounts through real local Auth:
studentA, studentB, adminC and adminD, all at retrace.example.invalid. C/D have
administrator-managed app_metadata roles. All four have separately provisioned
trusted university_identities. Extra unverified/deletion-probe accounts exercise
negative paths; the deletion probe removes only its newly created, empty account.
Existing reports/claims/evidence and old test records were retained between runs.
No real student information, university credentials or production data was used.

Executed test results
---------------------

| Validation | Actual result |
| --- | --- |
| Required workflow scenarios | 18/18 PASS |
| Real-service/Chrome integration groups | 9/9 PASS; zero retries/flaky results |
| Isolated PostgreSQL 17.11 backend groups | 30/30 PASS |
| Mocked frontend component/API tests | 47/47 PASS (separate from real integration) |
| Local isolation guard tests, including actual Vite HTTP | 5/5 PASS |
| Production build / reference check / SQL parity / git diff --check | PASS |
| Separate database and Storage-volume recovery rehearsal | PASS |

The nine integration groups cover six real HTTP/security groups and three real
Chrome groups: the complete workflow, desktop/mobile regressions and session expiry.
Playwright 1.65.1 drives the installed Chrome browser; no existing user browser
profile is accessed. Machine-readable, credential-free aggregate evidence is in
inspection/checkpoint6-local-results.json. Private screenshots/logs/backups remain
under .integration/checkpoint6 and are ignored by Git.

| Required scenario | Executed result |
| --- | --- |
| 1 Student reports a found item using the UI | PASS |
| 2 Real Browse and turnover queue show the report | PASS |
| 3 Student claims before turnover with actual image upload | PASS |
| 4 Another eligible user submits a competing claim | PASS - administrator as normal claimant |
| 5 Approval before custody denied | PASS - disabled UI and direct RPC denial |
| 6 Administrator confirms office receipt | PASS |
| 7 Rejection requires and records a reason | PASS |
| 8 Rejected claimant resubmits | PASS - also verified before turnover via RPC |
| 9 One claim approved with collection instructions | PASS - blank UI instructions rejected; competing approval denied |
| 10 Claimant sees correct status/instructions/notifications | PASS |
| 11 Missing/null/blank/incorrect IDs rejected | PASS - API and wrong-ID UI error; no release occurred |
| 12 Correct trusted ID permits physical release | PASS - UI plus in-person attestation checkbox |
| 13 Pending competitors resolved atomically | PASS - shared transition timestamp and one release event |
| 14 Released item rejects additional claims | PASS - UI and direct RPC |
| 15 Administrators retain personal reporting/saving/claiming | PASS - including own-report turnover and mixed alerts |
| 16 Own/competing claim review/release/private evidence denied | PASS - direct RPC, RLS, proxy and staff UI |
| 17 Anonymous/unauthorized operations rejected | PASS |
| 18 JWT/CORS/Storage/PostgREST/Edge/evidence integration | PASS - actual HTTP and browser requests |

Additional security/concurrency execution
-----------------------------------------

- Concurrent duplicate submissions yield one active claim. Two eligible staff
  approvals yield one winner. Two releases yield one physical transition, one event,
  and no remaining pending competitor. These use real HTTP requests and DB locks.
- All four local Edge Functions reject missing/malformed JWTs. Validly signed but
  expired local JWTs receive 401 from both the Edge gateway and PostgREST. A normal
  student cannot use staff functions; a metadata-only student role/ID forgery has
  no effect. A stale administrator JWT loses staff access after trusted role removal;
  the synthetic role is restored in a finally block. Production roles were untouched.
- Real browser expiry plus invalid refresh clears protected My Claims, redirects to
  login, and still permits public Browse. Sign-out and return navigation also work.
- Public photo access works; private evidence remains non-public. Wrong-user paths,
  foreign evidence references, unsupported MIME, oversize content, browser mutation/
  deletion and staff signed-link minting fail or leave the protected object unchanged.
- Authorized evidence retrieval returns the exact uploaded PNG bytes, image/png,
  no-store and nosniff. Chrome actually decodes the image. Competing administrators
  receive 403; own Storage access remains available to the evidence owner. Actual
  browser CORS preflight and authenticated function requests succeed with JWT ON.
- An approved claimant with only editable ID metadata and no trusted identity remains
  unreleasable. Release audit/events contain a verification receipt, not the raw ID.
- Private-schema API calls fail. Ordinary direct claim/custody/identity writes fail.
- The real corrected delete-user rejects creation payloads, bad targets, students and
  self-deletion, and deletes only an expressly selected empty synthetic probe account.

Browser regressions and discovered corrections
-----------------------------------------------

PASS: search/query URLs, category/location/date filters and reset, sorting,
12-item pagination/previous/next, details and missing-image fallback, report photo
upload/draft persistence/future-date HTML validation, saved items, account/profile
save, read-only trusted ID, notification preferences, My Reports navigation,
sign-out, public routes and desktop/mobile layout. Screenshots at 1440px and 390px
were inspected; mobile horizontal-overflow check passes. Native OS sharing dialogs
and non-Chrome browsers were not exercised; existing sharing/fallback unit coverage
is retained. No visual redesign or unrelated source change was made.

Corrections made during this resumed checkpoint:
1. Account route synchronization: switching from Account/Saved to /account/reports
   previously changed the URL while keeping the old section. A pathname-dependent
   effect now selects the correct section. The actual browser regression passes.
2. CLI config compatibility: [mailpit] was ignored by CLI v3, using reserved Windows
   port 54324; [inbucket] is rejected. The template and disposable config now use
   supported [local_smtp] on 64324. No Windows exclusions/firewall settings changed.
3. Docker Desktop explicitly published on all interfaces despite the loopback bridge
   default. The local binding helper recreates ONLY this project's published service
   containers with 127.0.0.1 bindings, retaining their stopped originals and all
   volumes. Kong's CLI-generated certificates/config are copied as an archive with
   Linux UID/modes preserved. All final bindings/health are verified. No DB privilege
   or managed ownership changes are used to achieve this.
4. Test infrastructure uses run-scoped assertions so retained historical/manual
   records do not cause ambiguous selectors. The isolation smoke test uses an
   ephemeral frontend port so it does not stop the manual server on 5179.

Storage policy capability: supported path verified locally
-----------------------------------------------------------

The actual local postgres role is NOT superuser, does NOT inherit or have SET
access to supabase_storage_admin, and storage.objects retains that managed owner.
Nevertheless, supautils.policy_grants is registered and includes storage.objects
for postgres. The candidate migration's real transactional policy probe and all
Storage policy changes succeeded through that supported platform mechanism.
No managed-role membership/ownership grants or security weakening were performed.

This demonstrates why Q18's owner-inheritance=false was insufficient to prove a
blocker. It does not certify the production project's loaded Supautils settings.
Before approved production rollout, run ONLY inspection/storage-policy-capability.sql
as the intended SQL Editor migration role and return its single structural JSON row.
If actual approved staging/production policy DDL fails, escalate to Supabase Support;
do not self-grant managed roles, change ownership, or skip the restrictive policies.
No new production inspection was performed in this resumed checkpoint.

Actual isolated recovery rehearsal and limits
----------------------------------------------

A real custom-format pg_dump was restored with pg_restore --exit-on-error into a
NEW database in the same disposable cluster. Auth/app counts, policy/function
fingerprints, equivalent effective owner/table ACLs and restored student RLS/staff
denial checks match. Explicit owner-only ACLs and NULL/default owner ACLs normalize
to equivalent privileges; a raw text difference is not treated as lost authorization.
Storage /mnt was archived separately and restored to a NEW Docker volume with no
network access. Every file SHA-256 matches. The active test DB state is unchanged.
No existing DB/volume/history was dropped or overwritten; artifacts are retained.

Restored snapshot: 131 items, 57 claims, 141 events, 11 synthetic Auth users, 4 trusted identities, 53 Storage objects. Verified 53 restored file hashes.

Backups and their SHA-256 checksums are retained privately. This is a same-cluster
separate-database plus separate-volume rehearsal, not fresh-cluster role recreation,
full restored-stack browser testing, hosted PITR, or a production backup restore.
Those production-specific recovery choices still require review and rehearsal.

Manual environment ready
--------------------------

Frontend: http://127.0.0.1:5179/
Local Studio: http://127.0.0.1:64323/

Use separate normal/private browser sessions for the four synthetic accounts:
- student A (local address in ignored account file) - finder/reporter
- student B (local address in ignored account file) - claimant
- administrator C (local address in ignored account file) - independent reviewer/release administrator
- administrator D (local address in ignored account file) - administrator participating as a claimant

The owner-requested local-only password is supplied in the chat handoff. It is not
embedded in tracked source/report; it is retained in the ignored accounts-private.json.
For release tests, student B's SYNTHETIC trusted ID is the claimant's local test ID from the ignored account file. Do not use a
real student's ID, credentials or evidence. A valid tiny synthetic image is available
at .integration/checkpoint6/manual-evidence.png; fixture images are deliberately
small test pixels, not realistic item photos.

- [MANUAL] Pending turnover backpack: [open the matching MANUAL item in local Browse; current URL is in ignored manual-demo.json]
- [MANUAL] Approved collection notebook: [open the matching MANUAL item in local Browse; current URL is in ignored manual-demo.json]

Straightforward manual checklist:
1. Sign in as B and claim the Pending turnover backpack. A must be unable to claim
   that own report. Confirm B's Awaiting turnover status. D may submit a competitor.
2. Sign in separately as C. Verify approval is disabled before receipt. Confirm
   receipt; reject D with a reason and let D resubmit. Confirm D cannot see/review
   competing private details in staff queues even though D can use personal pages.
3. C approves B with collection instructions. B checks My Claims and the bell.
4. C attempts blank/wrong ID (denied), checks the ID-in-person box, and enters
   the claimant's local test ID from the ignored account file to release. B becomes Released; pending D resolves; new claims fail.
5. The Approved collection notebook provides a quick release-only example for B/C.
6. Exercise search/filters/pagination, save/unsave, profile/notification settings,
   My Reports, report drafts and mobile layout. Sign out: protected routes require
   login while Browse stays public. Use synthetic data only.

The API/frontend/services are LEFT RUNNING for this manual check. If the frontend
terminal is closed, npm run integration:serve restarts it using the saved local key
without reading production .env.local. Do NOT use normal npm run dev for isolated
checks, because normal development intentionally still has the production env file.

Repeatable commands (official repository)
------------------------------------------

npm run prepare:integration                 # verifies copied artifacts; no overwrite
node node_modules/supabase/dist/supabase.js start --workdir .integration/checkpoint6 --network-id retrace-checkpoint6-loopback
node scripts/local-integration/bind-loopback.mjs  # if CLI recreated all-interface ports
npm run integration:provision               # verifies/creates only primary synthetic users
npm run integration:serve                   # isolated frontend; leave running
npm run test:integration                    # real Chrome + HTTP services, no mocks
npm run integration:recovery                # new recovery DB/volume each run
npm run test:frontend
npm run test:integration-guard
npm run check:references
node scripts/test-claim-backend.mjs --pg-bin=<PG17-bin-directory> --expected-major=17
npm run build
git diff --check

Never link this workdir, use a remote db URL, reset --linked, disable JWT checks,
or use production secrets. Stop only the dedicated workdir when finished, retaining
volumes/backups; do not use --all or --no-backup. The initial stopped container
backups are intentional; they are not production containers or active services.

Remaining deployment gates and unverified behavior
---------------------------------------------------

- No remaining failed local workflow test. Production rollout is not authorized.
- Production Supautils capability, backup/PITR availability, restore plan, trusted
  roster provisioning, actual function versions and coordinated rollout still need
  the approved production procedure below. No real metadata IDs are auto-promoted.
- The production misdeployed delete-user and obsolete create-student remain unchanged.
  Correct/retire them only in an approved coordinated rollout. Local delete-user's
  contract is now exercised through the actual Edge Runtime.
- Hosted topology/runtime may differ from local images; local success does not certify
  hosted gateway/CORS or pending/outstanding signed-link TTL. Old downloaded images
  cannot be revoked. No malware scanning, email delivery or notification read-state
  persistence was added.
- Historical Checkpoint 6 npm audit reported two high Router advisories. Checkpoint 7
  applies compatible 7.18.5 and revalidates affected routes; the current audit is clean.
  The tests establish exercised behavior, not absence of every possible vulnerability.

Production deployment checklist - PREPARATION ONLY
---------------------------------------------------

Local real-stack integration and the isolated recovery rehearsal now PASS. Production
rollout still requires separate approval, production policy-capability verification,
and an approved production backup/recovery plan. The same-cluster recovery test below
is not a hosted PITR/fresh-project restore. Verify project identity for every later step.

1. Backup/recovery: verify the project's actual plan/backups/PITR availability and
   latest successful recovery point. Take an approved current database backup that
   covers data, Auth, schema, constraints, functions, ACL/RLS, events and audit history;
   record checksums/time and rehearse restore to a separate project. Back up Storage
   FILE BYTES separately: Supabase database backups contain their metadata, not the
   objects. Preserve private ACLs/manifests without publishing evidence paths. Archive
   active Edge source/version/JWT configuration and the current frontend artifact;
   preserve secrets only through the approved secret-management process, never chat.
   Decide recovery owner, acceptable downtime/data loss, and recovery procedure.
2. Privileges/baseline: run only the read-only capability query above in the intended
   execution context; reconcile data/schema drift since Q18 and any changed policies.
   Verify public table ownership, Auth SELECT/REFERENCES, Storage metadata read/lock/
   bucket-write grants, and the actual supported policy-management path in staging.
   No automatic role changes. Preserve public.admins/helper. Keep retrace_private
   unexposed, automatic exposure OFF and explicit least-privilege grants.
3. Coordinated service window: prevent users/staff from submitting operations during
   the transition using the approved deployment/maintenance procedure. A maintenance
   page alone does not freeze direct API traffic; no maintenance switch/API freeze was
   implemented here. Check for in-flight operations and archive baseline counts.
4. Incremental migration: use only migrations/202611300001_secure_claim_workflow.sql
   against the verified existing database, under its BEGIN/COMMIT. Never run items.sql
   or the local baseline migration on production. If any statement fails, abort/
   rollback and diagnose; do not skip guards or run the remainder piecemeal. Store
   the reviewed script checksum and execution result privately. If using CLI migration
   history, reconcile pre-existing history through the approved procedure rather than
   blindly db push or repair. No production command was run in this checkpoint.
5. Trusted identity: use the verified university roster/operator procedure after the
   migration; never import editable user metadata as verified IDs. Confirm ID case/
   normalization/uniqueness policy and provisioning access. Preserve verification
   receipts/audit. Missing trusted identities must keep release blocked. Recheck
   provisioning idempotency and do not alter administrator memberships implicitly.
6. Functions: update list-admin-data and deploy get-claim-evidence with shared helper
   source. Replace the misdeployed delete-user with its deletion-only local handler;
   verify its slug/entrypoint/version, no createUser call, strict target validation,
   self-delete denial and FK retention behavior in isolation first. Retain JWT checks
   ON and internal current-user/role checks; keep service credentials server-side.
   No need to redeploy unchanged list-users unless its tested contract requires it.
7. Retire create-student after archiving it, confirming no callers/aggregate usage,
   and demonstrating Auth Dashboard + verified roster replacement provisioning. The
   owner reports no external callers. Correct delete-user in the same service window
   so the duplicate creation implementation does not remain. Do not restore that
   incorrect implementation during rollback. All function actions need separate
   production approval and were not performed here.
8. Frontend: publish the tested candidate only after matching DB/functions/identity
   contracts are ready. Verify the production project and only public frontend key;
   never ship integration config/keys or service-role credentials. Keep existing UI.
   Stop old signed-link issuance and account for outstanding link TTL (previously
   600 seconds; verify actual maximum); downloaded evidence cannot be revoked.
9. Smoke: before reopening operations, verify anonymous Browse/photo behavior,
   authenticated personal routes, real staff queue/evidence, denied forbidden RPCs,
   private schema nonexposure and gateway/CORS behavior. Use separately approved,
   clearly identified test accounts/records for any production write smoke test;
   synthetic staging success does not authorize production writes. Run read-only
   readiness checks and all returned count-only CHECK queries. Existing NOT VALID
   constraints remain unvalidated until a separate approved validation decision.
   Monitor errors/status counts privately without logging student IDs or tokens.
10. Recovery: before commit, PostgreSQL transaction rollback preserves the pre-change
    state. After commit, prefer a reviewed forward fix with operations paused. Do
    not drop trusted identity/audit records, undo RLS hardening, or restore insecure
    Edge versions to get an older UI working. A frontend-only rollback can be
    incompatible with the new backend; use a maintenance/read-only page until a
    compatible artifact is available. If recovery requires a full database restore,
    use the rehearsed backup/PITR procedure and reconcile all writes since its
    recovery point plus independently stored evidence files. Never delete histories
    or fabricate release verification. No destructive down migration was prepared.


Files modified/added during this resume
---------------------------------------

Modified: package.json; package-lock.json; src/pages/Account.jsx;
scripts/integration-config.test.mjs; supabase/integration/config.toml;
supabase/CLAIM-WORKFLOW-CHECKPOINT-6.md.

Added: playwright.integration.config.mjs;
scripts/local-integration/runtime.mjs; provision.mjs; bind-loopback.mjs;
serve.mjs; recovery.mjs; manual-demo.mjs (all in scripts/local-integration/);
tests/integration/workflow.e2e.spec.mjs; tests/integration/security.e2e.spec.mjs;
supabase/inspection/checkpoint6-local-results.json.

Prior checkpoint implementation remains unstaged and preserved. The candidate
migration/functions were exercised without production deployment. The only resumed
application UI source change is Account route-state synchronization. Logs, credentials,
local runtime settings/certificates, archives, snapshots and screenshots remain under
ignored .integration/checkpoint6. The production .env.local was never modified.

References
------------
https://supabase.com/docs/guides/local-development
https://supabase.com/docs/guides/local-development/cli/config
https://github.com/supabase/supautils#manage-policies
https://supabase.com/docs/guides/platform/backups
https://supabase.com/docs/guides/functions/auth
https://playwright.dev/docs/intro
