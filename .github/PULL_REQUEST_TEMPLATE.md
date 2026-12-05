## Change and validation

Describe the behavior and executed checks. Link the relevant GitHub source/report.

## Before merging workflow changes into main

- [ ] Team reviewer approves the changes and coordinated no-writes release window.
- [ ] Team explicitly accepts proceeding WITHOUT a verified production backup or
      fresh-target recovery, including the data-loss/recovery limitation.
- [ ] Owner confirms main/Supabase deployment role and Vercel release target.
- [ ] One migration executor is selected; no manual/automatic duplicate application.
- [ ] First backend merge keeps release-status.json backendReady=false.
- [ ] Corrected functions, JWT/privacy and participant identity provisioning are reviewed.
- [ ] A later frontend-release PR sets backendReady=true only after backend verification.

Release procedure: [Development and release](../supabase/DEVELOPMENT-RELEASE.md).
Development commits do not require production credentials or a backup rehearsal.
