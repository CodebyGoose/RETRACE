# Backend-first release to the existing Supabase project

Backend release procedure prepared 2026-12-06 (Asia/Manila), retained below as
execution history. Backend PR #5 is now merged into main (`3115d3f`). The project
developer reports successful shared Supabase deployment, regular account claim
submission and 7/7 administrator acceptance tests. Production university ID
verification and physical release testing are SKIPPED by team decision, not passed.
No test identities or real item releases are requested. For current readiness and
the final frontend deployment, use [Final frontend release](FRONTEND-RELEASE.md).
Do not rerun the historical pre-merge queries, provisioning or physical release
smoke procedure below merely to finish the frontend release.

## Original backend merge procedure (completed; reference only)

1. In GitHub, open **CodebyGoose/RETRACE > Pull requests > New pull request**.
   Select **base: main**, **compare: Development**. Use the latest reviewed
   Development commit, including the transaction-packaging correction below.
   Title: `Release secure claiming backend; hold hosted frontend`.
   Keep `release-status.json` at `backendReady: false`. Do not enable auto-merge.
2. In the PR, obtain a teammate's explicit acceptance, for example:
   > We accept this academic-project release without a verified production backup
   > or tested production restore. We understand recovery/data-loss limitations,
   > approve the reviewed changes, and will pause shared claim/report/review/release
   > and account-management writes during deployment and verification. The old live
   > site's claim operations remain paused until its frontend is updated.
   This is a production release gate, not a development/credential gate.
3. Use the existing Supabase **Project Settings > Integrations > GitHub** mapping:
   repository `CodebyGoose/RETRACE`, working directory `.`, production branch
   `main`, **Deploy to production ON**. No new Action, password or manual deploy is
   needed. Do not change this mapping to Development. Pause competing deployments.
4. Immediately before the approved merge, in the production project's **SQL Editor
   > New query**, run `supabase/release/check-migration-history.sql` as `postgres`.
   It is one read-only JSON result, without user records. Expected from the saved
   baseline: `versions: []`, all three `candidate_*` flags false; the history table
   may be absent or present/empty. This small ledger check is not the old Q1-Q18 audit.
   If version `202611300001` is already recorded, do not apply it again: verify its
   actual deployment first. If there are other versions, or candidate objects without
   matching history, STOP and reconcile those specific differences in Git. Do not
   repair history blindly, rename the migration, reset, or create a baseline over
   existing data. Save this non-personal result with the release review.

A new empty preview database lacks this project's legacy baseline. A preview
failure for that reason is not evidence of a production-schema failure. If a
required PR check blocks merging, have the team resolve the preview configuration
or baseline through a reviewed change; do not reset production or silently bypass it.

## Compatibility and the short maintenance window

The old `main` frontend directly inserts claims; the migration revokes that path.
Its evidence retrieval, claim field mapping and ID-release flow also predate the
new contract. It is NOT fully compatible after migration. Public browsing, search,
item detail reads and saved-item reads are expected to remain compatible; ordinary
report payloads remain supported. Existing records are retained.

Agree a 15-30 minute deployment/local-smoke window with the small project team.
Pause shared writes, including old local clients and jobs. This is an operational
agreement, not an implemented maintenance page. Leave the live frontend served
for browsing; do not use its claim/review/release or account-management actions.
If the live site must offer uninterrupted claiming, arrange the later frontend
release with its owner before starting this window.

Backend verification can end the deployment window for developers using the NEW
local frontend. The OLD live frontend's workflow hold continues until the separate
frontend release; it must not be described as restored just because SQL succeeded.

## Approved merge and automatic backend deployment (future operator steps)

1. After the above acceptance and explicit merge approval, merge the reviewed PR
   into `main` using GitHub's normal merge (no force-push). Do not run SQL migration
   fragments, `db push`, `items.sql`, migration repair or a second deployment job.
2. Follow the Supabase deployment status linked from the GitHub check. In Supabase,
   select the production branch in the branch selector and open **Deployments**;
   open the deployment for this merge and inspect its individual step logs. If this
   UI entry differs, use the check's deployment link instead. Wait for migration
   and function-deploy success, not just a green Git merge.
3. The sole migration is `202611300001_secure_claim_workflow.sql`. The runner owns
   its transaction and history insert together. It records the version once and
   skips recorded versions on later pushes. An unexpected replay fails safely;
   do not rely on rerunning this migration as an idempotent upgrade.
   The file's former top-level BEGIN/COMMIT were removed to preserve runner atomicity.
4. `supabase/config.toml` declares exactly these JWT-protected functions:
   `list-admin-data`, `list-users`, `delete-user`, `get-claim-evidence`. Default
   `index.ts` entry points and the shared evidence module are committed. No custom
   secrets are required beyond Supabase's built-ins. Seed execution is disabled;
   no Auth/API/remotes overrides or private-schema exposure are configured.
5. The first migration operation tests actual Storage-policy capability inside its
   transaction. A configured Supautils grant alone is not proof. If it fails, STOP,
   retain the frontend hold, and use the deployment log with a project-authorized
   operator/Supabase support to obtain supported policy management. Do not change
   managed table ownership, bypass restrictions or weaken policies. No application
   migration changes should have committed on such failure.

If the migration commits but a function deployment fails, keep operations paused
and retry the failed supported deployment after correcting its cause; migration
history must cause the already-applied file to be skipped. Check each function's
source/version rather than assuming all steps committed together. Never erase
claim/audit data or restore insecure policies as a rollback. Prefer a reviewed
forward-fix migration for changes after a committed deployment.

## Trusted identity and account endpoint reconciliation

After migration, use **Authentication > Users** for account provisioning. Existing
students need no account recreation. For a school project, independently check
only collection participants against a campus ID or an instructor-approved roster,
map each to its existing Auth user UUID, and record a short verification reference.
A different administrator verifies an administrator who is also a claimant.

Make a PRIVATE copy of `supabase/release/provision-existing-identities.sql` under
`.release-private/`; fill its temporary `verified_roster` with only those approved
mappings and run that whole private copy in **SQL Editor** as `postgres`. This is
a later, explicitly approved identity write, not a pre-merge inspection. The
empty committed template deliberately refuses to run. Dashboard users enter rows
in the private SQL copy; the optional `\copy` instruction is only for psql.
An authenticated, non-conflicted administrator may instead use the existing
`admin_set_university_identity` RPC. Never trust editable user metadata or put
real IDs/roster rows in Git, PRs or chat. No automatic admin promotion/demotion,
legacy `public.admins` cleanup or campus-wide import is part of this release.

In **Edge Functions**, inspect each deployed function's Code/version and Details:
- Keep legacy JWT verification ON for all four configured functions.
- Confirm `delete-user` calls `auth.admin.deleteUser()` and has no account-creation
  path. Do not test it by deleting an existing production account.
- Confirm `get-claim-evidence` is present and uses authenticated conflict checks.
- Keep obsolete `create-student` unused during deployment. It is NOT deleted by
  omission from Git/config. After confirming Dashboard account provisioning and
  no remaining callers, obtain approval and use **Edge Functions > create-student
  > Details > Delete function** (or that function's action menu). Retire only this
  endpoint, never its existing users. No external callers are known; reconfirm
  with the team. Its downloaded source stays in private evidence, not deployment.

## Minimum post-deployment verification

Run `supabase/release/verify-backend-release.sql` once in **SQL Editor**, as
`postgres`, only AFTER the deployment. One read-only aggregate JSON row:
- All boolean flags must be true, including version recorded once and RPC grants.
- `pending_claims_on_released_items` must be zero.
- `approved_claimants_missing_identity` is informational; provision those people
  before physical release. There is no metadata-to-identity backfill.
An error/missing object or false flag means hold operations and inspect the logs.
In Dashboard **Project Settings > Data API** (API settings in older layouts), keep
exposed schemas `public, graphql_public`; `retrace_private` must stay unexposed.
Confirm the function JWT flags above. No old inspection batches are necessary.

From the official repository, preserve `.env.local` and its existing shared-project
URL/public browser key. Never add a service-role key. Run:

```powershell
npm run dev
```

Open the localhost URL Vite prints (normally `http://localhost:5173`; a busy port
can change it). Use existing approved project accounts and a clearly labelled,
team-approved demo item, not someone else's real claim. This creates shared data
and must happen only after the team's scoped smoke-test approval.

1. Student A reports the item; confirm Browse and admin turnover queue.
2. Student B claims before turnover with image evidence. Administrator D also
   claims as a normal user; D must not see competing evidence/review actions.
3. Non-conflicted administrator C cannot approve before custody, confirms physical
   receipt, rejects B with a reason; B can resubmit.
4. C approves B with collection instructions; B sees My Claims and notification.
5. C's blank/wrong ID is rejected. Correct independently provisioned ID permits
   release after an actual controlled handover. Pending competing claims resolve;
   no further claim is accepted. Confirm signed-out protected actions are rejected.

Email/password sign-in and this claiming flow do not require changing the current
Auth Site URL or redirect allowlist. Password-reset/invite redirects and SMTP are
separate, still-unverified settings; correct/verify them with an authorized operator
when testing those features. Vercel owner access is needed only for the later live
frontend release, not to test the updated backend from localhost.

## Current hosted frontend release

The developer's shared-backend acceptance now supports `backendReady: true` in a
separate frontend-release candidate. Development deployment remains blocked; main
is not merged or deployed by this preparation. Follow [FRONTEND-RELEASE.md](FRONTEND-RELEASE.md)
for the minimal owner deployment/site check. The production ID/release scenarios
are explicitly SKIPPED; the earlier item 5 smoke test is not a remaining gate.

## Validation and sources

Executed locally on 2026-12-06:

| Check | Result |
| --- | --- |
| PostgreSQL 17.11 backend/transaction/history/query groups | 34/34 PASS |
| Deployment policy tests, including actual hosted-build hold | 6/6 PASS |
| Migration executable SQL vs 56a3cbd | Only outer BEGIN/COMMIT removed |
| Fresh-install migration suffix parity | PASS |
| Four config-declared JWT entry points, no seeds/remote overrides | PASS |

Workflow logic is unchanged by this release preparation. Transaction/history
rollback, replay protection, both compact SQL queries and fresh/incremental parity
are checked in isolated PostgreSQL 17.11; see the Development release validation
record. Previously accepted isolated integration/manual results are retained, not
relabelled as shared-project tests. Shared deployment/claim/admin acceptance now
has separate developer-reported evidence in FRONTEND-RELEASE.md; production
identity/physical release remain SKIPPED, not passed.

- [Supabase GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration)
- [Supabase embedded transaction warning](https://supabase.com/kb/troubleshooting/partial-migrations-and-schema-inconsistencies-from-embedded-transactions-13ae82)
