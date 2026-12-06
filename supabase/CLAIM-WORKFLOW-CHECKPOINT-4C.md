Checkpoint 4C ? targeted backend corrections and final inspection
================================================================

Status: LOCAL CANDIDATE VERIFIED ON POSTGRESQL 17.11; production rollout pending.
No hosted functions, production records/settings, or administrator roles were
changed. No frontend files were edited. The incremental migration has never been
applied to production. This document supersedes the old multi-query manual
procedure for the remaining Checkpoint 4B verification gaps.

Implemented changes
-------------------

- Anonymous Storage guards deny claim-evidence access inline, with no references
  to private helpers. Authenticated guards retain ownership checks. Anonymous
  photo listing works; anonymous private evidence remains inaccessible.
- Administrator-managed Auth app_metadata is authoritative. SQL checks a non-null
  UID, the session's admin role, AND the current Auth record's admin role. Edge
  handlers verify the user through Auth before using administrator privileges.
- Legacy public.admins rows and public.is_admin() are preserved. They are not
  synchronized into Auth roles and no one is promoted or demoted. Membership-only
  users must be reviewed before rollout; proposed workflow authorization changes
  are not permission to silently change existing accounts.
- Fresh items now includes the nullable contact_name legacy column and the
  reported_by foreign key uses ON DELETE SET NULL, matching the exported production
  FK. Incremental installation retains that existing FK and adds contact_name only
  if missing. Contact information stays outside public listings and browser report
  write grants. Existing legacy admins/helper exist only in upgrades, deliberately:
  fresh installations use Auth roles and do not need a second authority table.
- Browser table/column grants are limited to application needs. Service-role
  workflow grants no longer include TRUNCATE/REFERENCES/TRIGGER/MAINTAIN; trusted
  identity writes remain behind the provisioning RPC/operator path. The legacy
  admins table loses only those unnecessary non-CRUD grants, retaining its rows,
  helper and existing CRUD access. No global grant defaults for unrelated apps
  were changed.
- delete-user is a strict UUID-targeted deletion handler, verifies current Auth
  administrator metadata, rejects creation payloads, and disables client-side
  session persistence in the Edge runtime. It does not contain createUser().

Downloaded delete-user evidence
------------------------------

The provided delete-user ZIP contains source/index.ts with student creation and
password-email code, not the local deletion handler. ZIP and extracted source
match byte-for-byte. The confirmed mismatch is between the downloaded artifact
and the expected endpoint contract; active Dashboard deployment slug/version and
entrypoint mapping are not included in these downloads and remain to be recorded.
Do not assume a filename proves which version is currently active.

Archive SHA-256: c3ef53572b72b5fceef50d49317b7106dd9375fa078be9d9b1ea5f3c843cb98e
Source SHA-256: 6183b8579d46d94793b3ae70b987f0e822e20144e3dbb1bc9534c0b5266a514c

The corrected local handler was exercised with mocked Auth clients: creation
payload, invalid UUID, own-account deletion, missing authorization, missing role,
and non-admin role all fail without a delete call; an explicitly identified target
from an eligible administrator reaches only deleteUser(). No hosted call occurred.
The existing hard-delete contract and database FK retention restrictions are not
being redesigned here. Do not bypass FK failures or add cleanup that deletes claim
history. Confirm retention behavior in isolated integration testing before a future
account-function rollout.

ONE remaining SQL export
------------------------

1. Open the intended Production project > SQL Editor > New query.
2. Paste the ENTIRE contents of inspection/claim-workflow-supplemental.sql and Run.
   It is one read-only SELECT, with no BEGIN/COMMIT split, DDL, temporary tables,
   settings changes, or application-function calls.
3. Export its ONE result row as CSV and return that file. Do not copy a visually
   shortened JSON preview. The columns are inspection_json, json_utf8_bytes and
   json_md5. They allow the received JSON's UTF-8 length/hash to be checked. MD5 is
   an export-completeness check, not a security signature.

The result contains labelled full Q9/Q10 arrays and row counts, relevant Storage
columns/constraint/index/trigger metadata, schema grants/effective access, role
memberships, migration privilege prerequisites, event-trigger attachments, legacy
helper dependencies, administrator reconciliation COUNTS, additional consistency
COUNTS, and aggregate/status COUNTS. No personal rows, user UUIDs, raw student IDs,
email addresses, evidence paths, secrets, function bodies, default literals, policy
expressions or trigger arguments are returned. Database role and object names are
structural metadata; do not post the export publicly.

Run it with the normal trusted SQL Editor role used for the original baseline.
It expects the verified pre-migration public.items/claims/item_events/admins tables.
A permission error should be reported, not repaired with broad grants. Counts of
legacy releases without trusted receipts describe missing historical evidence;
never fabricate verification timestamps or import user-editable IDs as verified.
The trusted identity table is optional: the report checks existence and counts
claimants needing provisioning review without querying a missing table.

Only these Dashboard-only details remain
---------------------------------------

Return a short table for create-student, delete-user, list-admin-data, list-users:
function slug, active deployment/version or timestamp, entrypoint/source mapping,
and gateway legacy JWT verification ON/OFF. list-admin-data ON was previously
confirmed; only confirm its current version rather than repeating its inspection.
For delete-user, confirm the active source agrees with the supplied archive.
Record API-exposed schema names (retrace_private must stay unexposed), whether any
external caller still uses student-creation endpoints, and presence (not values)
of the built-in environment variable names used by the functions if uncertain.
SQL cannot retrieve these gateway settings or establish external usage. Do not
invoke functions, change toggles, reveal keys, or export raw request logs.

Read-only final review gates
---------------------------

- Complete Q9/Q10 arrays must agree with their embedded row counts; transport
  length and MD5 must match after CSV decoding. No 100-row truncation is possible
  in the outer query because it has exactly one row.
- Check current role's Auth SELECT/REFERENCES privileges and Storage owner access;
  BYPASSRLS alone does not imply table privileges or policy ownership.
- Reconcile membership-only vs Auth-only administrators. Keep the legacy helper
  until catalog dependencies AND dynamic/external references have been reviewed.
  Catalog dependencies cannot discover every string-body or dynamic SQL caller.
- Review any failed consistency count, including custody/review actors and times,
  ownership text/time format, evidence ownership/existence/MIME/size, and legacy
  release receipts. Do not delete or silently backfill existing data. New CHECKs
  remain NOT VALID for old rows while enforcing new writes; validation of history
  is a separate reviewed decision.

create-student retirement plan (future approval required)
--------------------------------------------------------

Repository runtime caller search found no create-student invocation. Remaining
mentions are documentation/inspection notes. Replacement provisioning is Auth
Dashboard account creation plus the independently verified roster script, with
trusted university identities provisioned after the migration. Administrators'
roles remain a separate, trusted app-metadata assignment process.

1. Confirm external callers/recent usage through the project owner; report only
   used/not-used and aggregate usage, not request bodies, tokens or student data.
2. Retain existing source/configuration backups and record active versions for
   both creation-code endpoints (including the misnamed delete-user download).
3. Confirm the replacement account/identity procedure and administrative access.
4. After separate rollout approval, correct the mapped delete-user endpoint and
   retire create-student in coordination with any remaining callers. Removing only
   create-student would leave the duplicated creation code if delete-user is not
   corrected too. No retirement/deployment commands were executed this checkpoint.
5. Check the retired contract and corrected deletion contract in the approved
   integration environment, then through the separately approved rollout process.

Evidence and identity residual risks
------------------------------------

- The authenticated evidence proxy authorizes before and after download, returns
  no-store/nosniff image bytes and does not issue signed URLs. This cannot revoke
  old links or images already downloaded. Replace the old link-issuing function
  during coordinated rollout, then wait its last 600-second link TTL (or any other
  verified outstanding TTL) before claiming conflict enforcement is complete.
- MIME limits are not content/malware scanning. The proxy rejects unsupported or
  oversized legacy blobs after download; inspect aggregate legacy size/MIME counts.
  Do not expose/delete those evidence objects during this review. Browser cleanup
  remains disabled to prevent deletion/submission races; orphan cleanup is a
  separately reviewed maintenance concern.
- Existing editable student_id metadata is never promoted. Release remains blocked
  without an independently provisioned trusted identity. Entering an ID records
  the administrator's in-person verification attestation, not automated physical
  document authentication. No full ID is stored in release-event metadata.
- The identity normalization assumption remains trimmed, uppercase, unique IDs;
  confirm the university uses case-insensitive IDs before roster provisioning.
- The unchanged frontend still needs submit_claim integration and authenticated
  evidence previews. Do not deploy this backend beneath it or start UI work before
  the backend review is accepted.

Executed validation, 2026-12-01
------------------------------

28 groups passed on PostgreSQL 17.11: the original 23 groups plus five targeted
regression groups. Both fresh and incremental definitions were exercised with a
non-superuser postgres migration role, realistic Auth/Storage ownership and grants,
legacy admins/helper/policies/RPCs, the deployed FK behavior, and an active synthetic
RLS event-trigger attachment. All fixtures are synthetic; no production data was
loaded. Supplemental SQL ran in actual READ ONLY transactions before and after the
isolated migration, returned complete >100-row grant arrays, matched its length and
MD5, detected a deliberately inconsistent legacy claim, and exposed no synthetic
user IDs, emails, university IDs, identifying details or evidence filenames.

Test command used:
node scripts/test-claim-backend.mjs --pg-bin=C:\Users\Coco\AppData\Local\Temp\retrace-pg17-8p9si5ux\pgsql\bin --expected-major=17

The portable EDB 17.11-5 archive was downloaded over HTTPS and verified against
vendor-published SHA-256 80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f
before execution. No installer, Windows service, PATH, or existing PostgreSQL 18
installation was changed. Each test starts a unique temporary loopback-only
cluster and shuts it down; artifacts are retained for diagnosis.
Vendor provenance: https://github.com/EnterpriseDB/edb-installers/issues/731

These tests do not establish hosted Storage/PostgREST/Deno behavior, external caller
usage, active deployment mapping or production role memberships. Those remain
explicit rollout gates; no production test or mutation was performed.
