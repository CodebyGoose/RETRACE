Checkpoint 3 backend candidate — NOT applied or deployed
======================================================

For the current final verification procedure and PostgreSQL 17.11 results, see
`CLAIM-WORKFLOW-CHECKPOINT-4C.md`. The inspection limitations below describe the
original Checkpoint 3 session.

The connected project's catalogs and deployed Edge Function sources were not
available to this session. Only local project-link metadata was present; no
Supabase connector, configured database connection, or local frontend environment
was available. No credentials were requested or read. This is a **provisional
repository implementation**, not approval to run a production migration.

Files and contracts
-------------------

- `inspection/claim-workflow-baseline.sql`: read-only pre-migration catalogs,
  grants, policies, storage settings, function definitions, and trigger inventory.
- `migrations/202611300001_secure_claim_workflow.sql`: incremental transaction for
  an existing database matching the audited schema. Does not reset tables, delete
  rows, copy mutable IDs, or alter Auth accounts.
- `items.sql`: fresh tables plus an exact copy of that migration. It is for a NEW
  database only. Do not rerun it as an upgrade. The automated test checks parity.
- `inspection/claim-workflow-readiness.sql`: read-only post-migration diagnostics.
- `student-profiles.sql`: trusted SQL-operator roster provisioning, not automatic
  migration from user metadata. Existing personal metadata is preserved.
- `functions/list-admin-data`: claims are read with the caller JWT and RLS, not
  service role. Directory IDs come from trusted identities. No signed URLs.
- `functions/get-claim-evidence`: authenticated POST `{ "claimId": "UUID" }`
  returning image bytes, `no-store`, or a generic authorization failure. A service
  role downloads only after a caller-scoped authorization RPC, which is checked
  again before response. Browser admins cannot read/sign other users' evidence
  directly through Storage. Claimants can still read their own uploaded evidence.

`submit_claim(p_item_id text, p_lost_place text, p_lost_date date, p_lost_time text,
p_identifying_details text, p_evidence_path text default null)` returns a claim.
It derives claimant/status/audit fields on the server. It permits claims during
pending turnover or custody, including competing pending claims after an approval
until physical release. One active claim per claimant/item remains enforced.

Existing turnover/review/release RPC signatures are unchanged. Review requires a
rejection reason (1–2000 trimmed characters) or collection instructions (3–500
trimmed characters). Instructions are free text for office, hours, and collection
requirements; the database does not certify that a named office physically exists.

No `src/` files are changed in this checkpoint. Existing claim INSERT calls must
be switched to `submit_claim` in the frontend checkpoint. The existing evidence
link must become an authenticated fetch/blob preview. Admin handler scope errors,
early-claim UI gating, and collection-input mapping remain pending. Thus the old
frontend is deliberately not deployment-compatible with this backend yet.

Authorization, conflicts, and locks
-----------------------------------

Admin authorization requires a non-null authenticated UID, an admin JWT role, AND
the current Auth user's administrator-managed app role. An old admin JWT cannot
override a demoted live account. Functions use an empty search path, qualified
tables, explicit revocation of PUBLIC/anonymous execution, and explicit grants.
The shared `authenticated` PostgreSQL role still needs EXECUTE; the function body
distinguishes administrator accounts. The migration owner must be trusted and able
to read Auth and bypass table RLS, as normal Supabase `postgres` does.

Browser clients have no direct claim INSERT/UPDATE/DELETE, identity writes, or
event writes. Historical column grants are revoked too. Item INSERT is limited to
report fields and validates the initial custody state and reporter for both roles.
Existing application RLS policies on the four affected public tables are replaced;
review any unknown custom policy before applying. Restrictive evidence policies
constrain remaining permissive storage policies without removing unrelated buckets.

Submission, turnover, review, and release take the item row lock first. Review and
release then lock the claim. Release holds a shared identity-row lock while checking
the entered ID. The item lock serializes competing approvals, new claims, release,
and automatic competitor rejection. Existing unique indexes remain a second
backstop. Deferred constraint triggers verify final cross-table custody/release
consistency at transaction end. RPC failures roll back events and state together.

Any claim HISTORY for an item keeps an administrator conflicted for that item,
including a rejected claim. This deliberately prevents reject/access-competing-
evidence/resubmit cycles. They retain ordinary personal claim access, but cannot
review, reject, release, or obtain competing evidence for that item. Confirming
physical receipt of their own report remains allowed.

Trusted identity provisioning
-----------------------------

`university_identities` starts empty. Existing `raw_user_meta_data.student_id` values
are NOT verified, imported, deleted, or used for release. Release is blocked until
the claimant has an independently verified record. IDs are trimmed and uppercased,
limited to 64 non-control characters, and globally unique after normalization.
Confirm that case-insensitive IDs match the university's actual format.

For interactive administrator provisioning, call
`admin_set_university_identity(p_user_id uuid, p_student_id text,
p_verification_reference text)` after checking the official university record.
Administrators cannot verify their own identity; another administrator must do so.
For initial provisioning, a trusted SQL operator can edit and run the separate
`student-profiles.sql` batch using an authoritative roster. The placeholder is
intentionally invalid and must be replaced. Its verification reference should be
a roster/check reference, not an ID scan, password, or full ID embedded in notes.
The batch updates ordinary name/department/password-change metadata as before;
release authority comes exclusively from the new table.

Each identity write produces a new opaque audit version with verifier, time, and
source reference. SQL-operator batches use a null verifier to distinguish them from
an authenticated administrator. The audit keeps no old/plaintext ID snapshots.
Release stores the version and `university_id_in_person`, plus releasing actor and
time; no raw ID is written to events, notifications, or error messages. Existing
unreleased approved claims require provisioning too. Administrators who claim need
their own institution-issued identity verified by another administrator/operator.

Legacy preservation and prerequisites
------------------------------------

New row CHECK constraints are `NOT VALID`: PostgreSQL enforces them for new writes
and updates without rejecting or rewriting older records during upgrade. Existing
FKs/indexes remain; private identity records are new. Legacy rejected claims with
missing reasons, forged metadata, self-reported claims, missing evidence, or old
releases without verification versions must be assessed explicitly. Do not invent
historical ID verification, delete records, or silently normalize conflicting data.
The readiness script emits read-only counts/queries for this assessment. After a
reviewed remediation/backfill plan, constraint validation is a SEPARATE future
operation, not performed by this checkpoint. Old rows with no verifiable history
may require an explicit grandfathering decision before validation is appropriate.

Confirm deployed columns and function signatures match the baseline. In particular:
`storage.buckets.file_size_limit/allowed_mime_types`, `storage.objects.name/bucket_id`,
`auth.users.raw_app_meta_data`, security-invoker views, expected Auth roles, and
transactional PostgREST RPC behavior. Inspect existing overloads, extension-owned
objects, function owners/default grants, custom triggers, API-exposed schemas, and
unknown policies before deciding the candidate is deployable. The new private
schema must not be added to PostgREST's exposed schemas. No global default grants
are changed for unrelated application functions.

Existing evidence objects are retained; future evidence and item-photo uploads
are restricted to JPG/PNG with a 5 MiB bucket limit. MIME acceptance is not malware
scanning. Legacy invalid evidence is withheld by the proxy, not rewritten/deleted.
Browser evidence deletion/update is blocked to preserve submitted evidence and
avoid cleanup/submission races. Failed uploads may leave orphans; any future
cleanup must be a separately reviewed, reference-aware privileged operation.

Previously issued signed URLs cannot be revoked by changing RLS. After the future
Edge deployment, wait out ALL outstanding URL TTLs (old source minted 600-second
links, but deployed source must be checked), or use a separately approved Storage
revocation strategy. Never claim immediate revocation of already downloaded images.

Notifications remain a bounded current-state feed, now including release and
personal administrator updates with conflicted operational claims filtered out.
This does not implement email delivery or persistent read receipts.

Manual verification before proceeding
-------------------------------------

Executed local validation (2026-11-30): `node scripts/test-claim-backend.mjs`
passed **23 test groups** using PostgreSQL 18.6 in a new loopback-only cluster.
Both fresh install and incremental upgrade ran; legacy records were retained;
authorization/RLS, identity provisioning, metadata tampering, evidence conflicts,
whitespace validation, competing approvals, submission/release races, duplicate
requests, and forced release rollback were exercised. All Edge TypeScript was
transformed in memory; the evidence helper was tested with mocked Storage/RPC
clients. `git diff --check` passed. These results do not claim hosted Supabase,
PostgREST, real Storage, Deno runtime, or browser end-to-end verification.

1. Run `inspection/claim-workflow-baseline.sql` in the intended project's SQL Editor.
   Retain results privately. Review definitions for accidentally hardcoded secrets
   before sharing excerpts; do not share credentials or full student records.
2. In Dashboard, inspect deployed Edge Function source/version/JWT configuration
   for list-admin-data, list-users, delete-user, and any legacy create-student.
   SQL cannot establish deployed Edge source. Confirm API exposed schemas and
   Auth role/account-provisioning settings without exporting credentials.
3. Reconcile every schema/policy/function/overload difference. Review replacement
   policies and legacy states. Take the normal approved backup before ANY future
   shared-database migration. No shared migration is authorized by this document.
4. Run `node scripts/test-claim-backend.mjs` locally with PostgreSQL tools on PATH.
   It creates a unique temporary loopback-only cluster and retains its log/data;
   it never reads database connection environment variables or uses shared data.
5. In an approved isolated/staging Supabase copy, apply the incremental migration
   ONCE, run readiness queries, and separately test actual Storage MIME/size rules,
   direct signed-URL denial, Auth metadata edits, and PostgREST error/transaction
   behavior. The local PostgreSQL stubs cannot prove these hosted integrations.
6. Provision representative identities from a verified test roster; test duplicate
   IDs, blank/null/wrong IDs, missing identity, own-identity provisioning denial,
   and metadata tampering. Verify no full ID leaks in logs/events/notifications.
7. Test two independent admin sessions approving concurrently, concurrent
   submission/release, repeated release, rollback on a forced event failure,
   own claims, competing claims, resubmission after rejection, self-report denial,
   and administrator turnover of their own report. Check final rows AND events.
8. Test get-claim-evidence with ordinary, missing/expired, conflicted, demoted, and
   authorized administrator sessions; inspect no-store headers and absence of
   signed URLs. Confirm old signed-link expiry/revocation plan before rollout.
9. Review backend results. Only after that review should frontend integration and
   its separate rollout/deployment sequence be prepared. Do not deploy this
   backend underneath the unchanged frontend.
