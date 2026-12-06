-- READ ONLY, AFTER applying the candidate migration in an isolated/staging copy.
-- Results contain counts and identifiers for operator review, never full IDs.
begin transaction read only;
select conrelid::regclass as table_name, conname, convalidated
from pg_constraint where connamespace = 'public'::regnamespace
  and conname in ('items_custody_status_check', 'items_custody_metadata_check',
    'claims_review_metadata_check', 'claims_release_metadata_check', 'claims_ownership_details_check');

-- Evaluate each installed CHECK against existing rows, without writing anything.
-- The operator can run each returned SELECT separately.
select format('select %L as constraint_name, count(*) as invalid_rows from %s where (%s) is false;',
  conname, conrelid::regclass, pg_get_expr(conbin, conrelid)) as read_only_check
from pg_constraint where contype = 'c' and not convalidated
  and conrelid in ('public.items'::regclass, 'public.claims'::regclass);

select count(*) as released_items_without_matching_claim
from public.items i where i.custody_status = 'claimed' and not exists (
  select 1 from public.claims c where c.item_id=i.id and c.status='approved'
    and c.released_at=i.claimed_at and c.claimant_id=i.claimed_by
);
select count(*) as claims_with_invalid_custody from public.claims c join public.items i on i.id=c.item_id
where (c.status='approved' and (i.status<>'found' or i.custody_status is null or i.custody_status not in ('in_custody','claimed')))
   or (c.released_at is not null and (i.custody_status is distinct from 'claimed' or i.claimed_by is distinct from c.claimant_id))
   or (c.status='pending_review' and i.custody_status='claimed');
select count(*) as self_reported_claims from public.claims c join public.items i on i.id=c.item_id
where c.claimant_id=i.reported_by;
select count(*) as invalid_or_missing_evidence from public.claims c
where c.evidence_path is not null and (
  not retrace_private.valid_evidence_path(c.evidence_path,c.claimant_id)
  or not exists(select 1 from storage.objects o where o.bucket_id='claim-evidence' and o.name=c.evidence_path)
);
select count(*) as approved_unreleased_claimants_without_trusted_identity
from public.claims c left join public.university_identities u on u.user_id=c.claimant_id
where c.status='approved' and c.released_at is null and u.user_id is null;

select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
  has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
  has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
  p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and (p.proname like 'admin_%' or p.proname in ('submit_claim','get_my_items','get_notifications','record_claim_submission'))
order by 1,2;
select grantee, table_name, privilege_type from information_schema.table_privileges
where table_schema='public' and table_name in ('items','claims','item_events','university_identities')
  and grantee in ('PUBLIC','anon','authenticated') order by 2,1,3;
select grantee,table_name,column_name,privilege_type from information_schema.column_privileges
where table_schema='public' and table_name in ('items','claims','item_events','university_identities')
  and grantee in ('PUBLIC','anon','authenticated') order by 2,1,3,4;
commit;
