# Final production frontend release

Updated 2026-12-06 (Asia/Manila). This is the current release status and the minimum
remaining procedure. It supersedes the earlier backend-pending instructions.

## Acceptance record

The project developer reports these results against the shared Supabase project;
they were not independently re-executed by the agent during this preparation.

| Scope | Status / evidence |
| --- | --- |
| Shared Supabase deployment | PASS, developer reported |
| Regular account ownership claim submission | PASS, developer reported |
| Administrator acceptance tests | 7/7 PASS, developer reported; individual case details were not supplied |
| Production trusted university ID verification | SKIPPED by explicit team decision; not passed |
| Production physical item release | SKIPPED by explicit team decision; not passed |
| Isolated physical release / identity security scenarios | Previously accepted integration and manual acceptance PASS; retained, not rerun |
| Hosted frontend deployment and final site smoke check | PENDING owner deployment |

No production test identities were provisioned or items released by the agent.
The complete release RPC, trusted-identity checks, conflict restrictions, audit
logging and atomic competing-claim resolution remain unchanged. Skipping hosted
repetition does not waive these controls. Actual future collections still require
independently verified identities and physical ID inspection; no metadata backfill,
blank-ID bypass or artificial release is permitted. Hosted physical release remains
an explicitly accepted verification gap. No additional production ID/release test
or test-identity provisioning is required to publish this frontend.

## Prepared changes and branch state

- Backend PR #5 merged into main at `3115d3f`; its tree matched Development.
- Development and local main were fast-forwarded to that existing merge before
  preparing this follow-up. No teammate code was overwritten or main pushed.
- `release-status.json` now has `backendReady: true` in the frontend-release
  candidate. Main retains its existing hold until the reviewed PR is merged.
- `vercel.json` and both build guards continue to block Development deployments.
  The reviewed main build becomes eligible; this is not proof of a hosted deployment.
- This release adds no migration, changes no SQL/RPC/Edge Function implementation,
  and requires no repeated database migration or old inspection queries.
- The existing production backup/restore limitation remains documented; no new
  backup/password gate is introduced for this frontend-only release.

## Minimum remaining steps

1. **Owner confirms the Vercel target.** In the RETRACE Vercel project, open
   **Settings > Environments > Production > Branch Tracking** and confirm `main`
   (older layouts: Git > Production Branch). Keep its existing production Supabase
   URL/public browser key, root directory and repository build configuration. No
   secrets need to be shared. Only investigate environment configuration if the
   production build/site reports a specific problem; do not repeat the old audit.
2. **Review and merge the frontend-only PR.** GitHub repository
   `CodebyGoose/RETRACE` > Pull requests > New pull request, base `main`, compare
   `Development`. Title: `Release verified claiming frontend`. Confirm that the
   diff contains only release state/docs/test naming/allowlist and no migrations,
   function changes or personal data. Retain the explicit production ID/release
   SKIPPED decision in the PR. Merge only after the owner's target confirmation
   and normal team review. This preparation does not merge or deploy production.
3. **Owner checks Vercel deployment.** On Deployments, find the resulting main
   merge commit, wait for Production / Ready and confirm the live domain uses that
   commit. If Git integration does not start a build, the owner deploys that same
   reviewed main commit with Production settings. Do not promote a Development
   artifact or an old preview with different Supabase environment variables.
   Supabase's main job may run again and should skip the already recorded migration;
   do not run SQL manually or manufacture a second migration version.
4. **Brief live-site check, no new records.** Hard refresh
   `https://retrace-nine.vercel.app/`, then check public Browse/search/item details,
   sign in with an existing account, open its existing claim status/notifications,
   and open the already-tested administrator queues/evidence with an authorized
   account. Confirm navigation and no failed API calls. Do not repeat claim
   submissions, create identities or release items. End the old-frontend workflow
   hold once the correct frontend is live and this check passes.
5. **Synchronize Development after the PR merge.** From a clean official checkout:

   ```powershell
   git fetch origin main Development
   git switch main
   git merge --ff-only origin/main
   git switch Development
   git merge --ff-only origin/main
   git push origin Development
   ```

   If either fast-forward fails because of new teammate work, stop and integrate
   that work normally; never reset or force-push. Development deployment stays
   disabled, so this synchronization must not publish a frontend.

## Remaining legacy endpoint retirement

`create-student` is absent from the configured deployment set and has no caller
in current frontend/scripts. No external callers are known to the project owner.
Omission does not delete its existing hosted deployment; retirement is NOT yet
recorded as complete. Dashboard **Authentication > Users > Add user** replaces
account creation; existing accounts must not be recreated. Trusted collection
identity provisioning remains separate and is unnecessary for this release test.

An operator with permission should retire only the obsolete `create-student`
function after confirming that replacement provisioning is available. Use
**Edge Functions > create-student > Details > Delete function**, or its action
menu. Keep the corrected `delete-user` function; it is not a provisioning endpoint.
This is endpoint retirement, not deletion of existing users, reports or evidence.
The agent has not invoked or removed hosted functions. Retirement remains required
release cleanup; do not mark it completed simply because the frontend is deployed.
It is not a build dependency and does not require retesting physical release or
changing the frontend. Record completion with the deployed function name, without keys
or personal information. If permission is unavailable, hand just this action to
the owner and keep the obsolete endpoint unused pending removal.

## Validation for this preparation

Only the affected deployment gate and production build are rerun; previous backend,
frontend workflow, isolated browser and manual acceptance results are retained.
Executed locally on 2026-12-06:

| Check | Result |
| --- | --- |
| Deployment policy tests | 6/6 PASS, including blocked Development and eligible main |
| Actual production build wrapper with simulated Vercel main/production settings | PASS, exit 0; local build only |
| Explicit release allowlist/known credential scan and SQL parity | PASS |
| git diff --check | PASS |

No shared database or hosted function was contacted by these local checks.
Workflow/backend/browser suites were not unnecessarily repeated.

Reference: [Vercel Git deployment and branch tracking](https://vercel.com/docs/git).
