## Change and validation

Describe the behavior and executed checks. Link the relevant release report.

## Frontend-only release

- [ ] Shared backend acceptance and any explicitly skipped production tests are linked.
- [ ] backendReady=true follows reviewed shared-backend acceptance; Development stays blocked.
- [ ] No new migrations, function changes, secrets or personal data are included.
- [ ] Owner confirms Vercel's main production target before merge/deployment.
- [ ] Brief hosted Browse/sign-in/existing claims/admin queue checks are assigned.
- [ ] Production identity/release test omissions do not waive runtime security controls.
- [ ] Remaining create-student retirement is assigned; existing accounts/data are preserved.

Current frontend procedure: [Final frontend release](../supabase/FRONTEND-RELEASE.md).

## When changing/deploying the backend

- [ ] Team reviews deployment scope, write window and backup/recovery limitations.
- [ ] Supabase main integration is the sole executor; no duplicate manual migration.
- [ ] Backend-first changes hold the hosted frontend until backend acceptance.
- [ ] JWT/privacy, trusted identity and conflict restrictions remain enforced.

Backend procedure: [Backend-first release](../supabase/BACKEND-RELEASE.md).
Development commits do not require production credentials or a backup rehearsal.
