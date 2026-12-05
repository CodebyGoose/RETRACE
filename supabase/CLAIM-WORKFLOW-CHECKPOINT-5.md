Checkpoint 5 - backend reconciliation and frontend integration
=============================================================

LOCAL REVIEW CANDIDATE, 2026-12-01. Work performed exclusively in
C:/Users/Coco/Documents/SOFTDEV_PROJ/RETRACE, Development, starting at
 a5eeb26c21a5fe1e669506f5a8e36b56000ef956. Existing unstaged backend work was
preserved. No production connection, migration, function invocation/deployment,
account/record/settings change, staging, commit, or push was performed.

This document supersedes the pending Q18, deployment-code identification, and
frontend-integration notes in Checkpoints 3/4C. Those reports remain historical.

Production baseline reconciliation
----------------------------------

PASS: Independently read C:/Users/Coco/Documents/RETRACE_BASELINE/SQL_RESULTS/
Supabase Snippet Q18.csv with a large CSV field limit. Exactly one complete JSON
row: 335699 UTF-8 bytes, MD5 d8f7fd3a53d6f7abc2e9a5991b8aa25c. The decoded bytes
and hash match the export's companion columns; Q9 has 183 rows, Q10 has 1356 rows,
and both arrays match their embedded counts. CSV SHA-256:
a0aaaabc547901c037a6cf977d88e6db3685ce000de5eabf26807831321a8fd5.
This verifies transport completeness, not independent authentication of the export.
A sanitized count/structural summary is inspection/claim-workflow-q18-summary.json.

PASS: PostgreSQL 17.11; 19/19 consistency counts are zero. The baseline contains
one item, zero claims, zero releases, zero events and zero claim evidence objects.
The zero checks establish compatibility of existing records, not operation of an
already-populated claim workflow. Administrator reconciliation: metadata-only 2,
legacy-only 0, both 0, orphan 0. Auth app metadata remains authoritative; preserve
public.admins and public.is_admin(), with no role promotion/demotion or membership
synchronization. Existing legacy helper dependency limitations still apply.

PASS/PENDING: Q18 confirms public schema USAGE and actual table/column grants.
There are 25 table grant rows and 198 column grant rows to browser roles on public
objects. Earlier Q8 exports also include routine execution grants. The Dashboard
"0 of 5 tables / 0 of 8 functions" counter is therefore not proof of no Data API
access: effective object/column/PUBLIC execution privileges, schema exposure and
RLS govern access. Its exact display calculation cannot be inferred from this
export. No fresh hosted API probe was performed, so working API behavior is not
newly certified. Keep automatic exposure OFF; retain explicit minimum grants.
Do not change the exposed-schema list (public, graphql_public) or expose
retrace_private. SQL USAGE/EXECUTE on private policy helpers does not expose that
schema through PostgREST. Extra search path remains public, extensions.
See Supabase's securing-your-api and automatic-table-exposure documentation.

BLOCKER: Q18 reports inspection_role_inherits_owner=false for storage.objects,
owned by supabase_storage_admin. CRUD/BYPASSRLS/object-lock privileges do not
permit changing its policies. Added an early transactional preflight that fails
before DDL without owner-capable privileges. Use only an approved Supabase-supported
owner-capable migration execution procedure; do not grant browser roles ownership,
change managed ownership, or self-grant privileged membership to bypass this gate.
The execution context remains to be established before rollout.

Dashboard confirmations supplied by the owner: all four deployed legacy JWT
gateway checks ON; private schema unexposed; active delete-user really executes
account-creation code. The source mismatch is now confirmed, not just an archive
naming suspicion. These are supplied confirmations, not settings read via SQL.

Implemented workflow
--------------------

- Item Details accepts pre/post-turnover claims through submit_claim. Own reports,
  active duplicates and released items are blocked in the UI and by SQL. Eligible
  rejected claimants can resubmit. Failed eligibility reads fail closed with retry.
  Existing photo/date fallbacks, sharing cleanup and saved items were retained.
- My Claims uses mapped item fields and shows separate custody/claim state, reasons,
  collection instructions and physical-release outcomes. Reads are user-scoped,
  paginated for claims and limited to referenced item IDs for item details.
- Admin handlers are in component scope. Turnover, rejection, approval and release
  use existing validated RPCs. Required reasons, custody and collection information
  are checked; the displayed collection fallback is what gets submitted. A single
  in-flight action guard prevents accidental repeated mutations. Success/failure
  refreshes queues/statistics without representing a failed refresh as a failed
  mutation. Own and competing claims/evidence are excluded; SQL remains authoritative.
- Release requires a trusted identity, typed ID, and explicit in-person ID check.
  Wrong/missing/unprovisioned IDs are rejected by SQL. Input is cleared on success.
  The server resolves pending competitors in the same locked release transaction.
- Evidence uses authenticated binary POST retrieval, no signed links, and revocable
  local Blob previews. The installed Functions SDK treats image/* as text, so the
  browser uses fetch with the session JWT/public project key and no-store instead.
  No token is logged or saved by this code. Browser evidence cleanup remains disabled
  to preserve potentially attached evidence after uncertain submission outcomes.
- SessionProvider validates users, protects personal/admin routes, keeps public
  browsing, handles Auth changes/expiry and suppresses stale async responses.
  Admin accounts keep personal browsing/reporting/saving/claiming routes. Account
  actions recheck current administrator access. Login preserves the intended return
  route and fixes the previously nested, undefined password-reset handler.
- The bell consumes the combined personal and operational notification contract.
  Resource refreshes coalesce focus/visibility events, poll only visible tabs and
  invalidate after mutations; late private responses are discarded after invalidation.
- Student IDs are read only from trusted university_identities, never editable
  user metadata. Account save payloads contain no student_id. Reporting remains
  available when identity provisioning is pending. Directory join-date mapping is
  retained. No CSS, layout navigation, unrelated pages, or Vite production config
  was redesigned.

Files changed in Checkpoint 5
----------------------------

Modified:
- package.json; package-lock.json
- src/App.jsx; src/components/Layout.jsx
- src/data/adminApi.js; src/data/claimsApi.js; src/data/itemsApi.js;
  src/data/notificationsApi.js; src/lib/supabase.js
- src/pages/Account.jsx; src/pages/Admin.jsx; src/pages/ItemDetails.jsx;
  src/pages/Login.jsx; src/pages/MyClaims.jsx; src/pages/ReportItem.jsx
- supabase/functions/list-admin-data/index.ts
- supabase/migrations/202611300001_secure_claim_workflow.sql; supabase/items.sql
- scripts/test-claim-backend.mjs (isolated owner-preflight regression)

New:
- src/components/ClaimEvidence.jsx
- src/lib/Session.jsx; src/lib/sessionApi.js; src/lib/useRefreshable.js;
  src/lib/workflow.js
- tests/setup.js; tests/workflow-pages.test.jsx; tests/claims-api.test.js;
  tests/session-and-refresh.test.jsx; tests/account.test.jsx; tests/admin-api.test.js
- vitest.config.js; scripts/check-frontend-references.cjs
- supabase/inspection/claim-workflow-q18-summary.json
- supabase/CLAIM-WORKFLOW-CHECKPOINT-5.md

Other unstaged checkpoint files present before this work (including README,
student-profiles.sql, delete-user, private evidence helpers and prior inspection/
test documentation) remain preserved; their existing implementation was not reset.
The pre-edit source/checksum backup remains in the local temporary directory
retrace-checkpoint5-before-bx8o_6qy.

Executed validation
-------------------

- All 29 backend groups PASS on isolated PostgreSQL 17.11: the original 28 plus
  Storage-owner preflight atomic-abort coverage. Includes fresh/upgrade SQL parity,
  RLS/ACLs, current-role checks, item locks, competing approvals/submission/release,
  identity, conflict/evidence rules, retention and mocked Edge handler tests.
  Synthetic production-shaped fixtures only; no production rows imported.
  Final cluster artifacts: %TEMP%/retrace-claims-6GqrfU. Cluster shut down.
- Frontend: 47 tests in 5 files, using mocked services and synthetic identities.
  Coverage includes early claims, duplicates/self/released restrictions, resubmission,
  eligibility/read errors, status/reason/instruction mapping, action handlers,
  custody gating, competing approval error, repeated submissions, trusted release,
  wrong-ID error/retry, evidence denial/Blob cleanup, notifications, expiry/races,
  public access and noneditable identity metadata. Live fetch defaults to rejection.
- npm run check:references: 25 frontend files parsed; no unresolved lexical names.
- npm run build: PASS (Vite production build).
- git diff --check: PASS. npm audit: zero reported vulnerabilities after selecting
  patched Vitest 4.1.12. Existing production Vite version was not upgraded.
- SQL parity is also byte-for-byte checked by the backend runner. Final manual
  parity/whitespace/build checks are repeated after source changes.

Commands to repeat (from official repository):
  npm run test:frontend
  npm run check:references
  node scripts/test-claim-backend.mjs --pg-bin=<PG17-bin-directory> --expected-major=17
  npm run build
  git diff --check

Tests use local Node 24.18.0. Vitest 4 requires supported Node 20/22/24+, as specified
by the dependency's engine range. Tests are jsdom/component/API tests, not a real
browser-to-hosted-Supabase integration run. Hosted PostgREST, Storage HTTP/CORS,
JWT gateway/Deno runtime, account provisioning and identity operations are unverified
by this checkpoint. The real list-admin-data handler has not been invoked.

Retirement/replacement and remaining rollout gates
--------------------------------------------------

1. Storage ownership execution blocker above must be resolved through the approved
   platform procedure. Rehearse migration in isolated staging with matching grants,
   RLS event trigger and ownership first. Upgrade with the incremental migration;
   never rerun fresh items.sql on the existing database.
2. Replacement provisioning is Auth Dashboard user creation plus student-profiles.sql
   filled from an independently checked university roster after migration. Confirm
   uppercase/case-insensitive unique ID format with the university. Existing editable
   metadata is never promoted. No trusted records currently exist; release remains
   blocked until provisioning. Preserve audit/history; never fabricate legacy checks.
3. No runtime create-student caller exists in this repository, and the owner knows
   of no external callers. At a separately approved rollout, archive versions/settings,
   deploy the corrected deletion-only delete-user handler, and retire create-student
   together. Replacement account provisioning must be demonstrated first. Do not
   remove only create-student while misnamed delete-user still creates accounts.
   Keep JWT verification ON and internal current-user checks. FK restrictions must
   preserve claim/audit history; do not delete it to make account deletion succeed.
4. Coordinate migration + list-admin-data/get-claim-evidence + frontend releases.
   The candidate UI depends on the new contracts and must not be published against
   the current production backend. Retire old signed-link issuance and account for
   outstanding link TTL (previously 600 seconds; verify actual maximum). Images
   already downloaded cannot be revoked. Blob disposal is not DRM or remote erasure.
5. No malware/content scanner was added; MIME/size checks do not validate image
   authenticity. Retained orphan evidence cleanup needs separate reviewed maintenance.
   No email delivery or persistent read/unread notification system was added.
6. Keep retrace_private unexposed. Before any approved production rollout, verify
   effective anon/authenticated API privileges and CORS/JWT behavior in isolated
   staging, then perform only separately approved production smoke checks.

Practical end-to-end verification (isolated staging only)
--------------------------------------------------------

Use a separate Supabase project/local stack and synthetic data. Configure the local
Vite environment to that isolated service; double-check its project identity before
any action. Provision finder F, claimants A/B, two staff users C/D, and trusted roster
identities. Apply/deploy candidate artifacts only to the approved isolated environment.
Do not paste any production service key into browser configuration.

1. Public visitor browses an item. Claim/report/account/staff actions require sign-in.
   Verify return-to-item after login, image fallback, sharing and saving still work.
2. F reports a found item; it is pending_turnover. F cannot claim it. A and B submit
   claims (one with an image). Double-click/repeat submission cannot add an active
   duplicate. My Claims explains awaiting turnover, and bell updates appear.
3. C sees both claims/evidence. Approval is blocked before receipt. Blank rejection
   fails; reject A with a reason. A sees it and resubmits while eligible. C confirms
   actual receipt once; custody/status/queues/notifications update.
4. C approves A with valid collection instructions. Blank instructions fail. A sees
   instructions; only one approved claim is possible, including simultaneous decisions
   in two staff sessions. B remains pending until release or explicit rejection.
5. D personally claims another item; D can still use normal personal functions and
   confirm receipt of D's report. D cannot see competing evidence/details or review/
   release own/competing claims, even using direct API/RPC requests. Check current-role
   revocation and metadata role forgery in isolated accounts as well.
6. Release without trusted identity, without ID, with a wrong ID, or without the
   in-person check must fail. With the correct roster ID, C checks the physical ID
   and records release once. Audit contains actor/time/verification receipt without
   raw ID event metadata. All pending competitors resolve atomically. A sees Released,
   B sees the resolution, the reporter is notified, and new claims are rejected.
7. Profile cannot edit university ID and ordinary metadata changes do not affect
   trusted release checks. An administrator sees both personal and staff notifications.
   Expire/sign out a session during requests: private data clears, actions fail,
   public browsing remains available, and old responses do not restore private data.
8. Exercise network/RPC/evidence denial and retry paths. Queues refresh after action
   success/errors without duplicate mutations; no legacy signed evidence URL appears.
   Check desktop/mobile layout and confirm unrelated Development improvements remain.

Stop after local review. None of the isolated staging or hosted steps above were
executed against Supabase during this checkpoint.
