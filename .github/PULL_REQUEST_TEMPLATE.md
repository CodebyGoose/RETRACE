## Change and validation

Describe the behavior and executed checks. Link the relevant GitHub source/report.

## Before merging workflow changes into main

- [ ] Team reviewer approves the changes and coordinated no-writes release window.
- [ ] Team explicitly accepts proceeding WITHOUT a verified production backup or
      fresh-target recovery, including the data-loss/recovery limitation.
- [ ] Main/Supabase integration is the sole executor; deployment capability/logs are reviewed.
- [ ] The old live frontend workflow hold is agreed; Vercel target is checked before its later release.
- [ ] One migration executor is selected; no manual/automatic duplicate application.
- [ ] First backend merge keeps release-status.json backendReady=false.
- [ ] Corrected functions, JWT/privacy and participant identity provisioning are reviewed.
- [ ] A later frontend-release PR sets backendReady=true only after backend verification.

Release procedure: [Backend-first release](../supabase/BACKEND-RELEASE.md).
Development commits do not require production credentials or a backup rehearsal.
