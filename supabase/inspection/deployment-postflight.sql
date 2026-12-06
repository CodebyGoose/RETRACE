-- AFTER approved migration/provisioning: one strictly read-only JSON row.
-- Never returns student identities, private evidence names or authentication data.
with
admin_counts as (
  select count(*) filter(where a.user_id is not null and coalesce(u.raw_app_meta_data->>'role','')='admin') as both_sources,
    count(*) filter(where a.user_id is not null and coalesce(u.raw_app_meta_data->>'role','')<>'admin') as membership_only,
    count(*) filter(where a.user_id is null and coalesce(u.raw_app_meta_data->>'role','')='admin') as auth_metadata_only,
    count(*) filter(where a.user_id is not null and u.id is null) as orphan_memberships
  from auth.users u full join public.admins a on a.user_id=u.id
),
checks as (
  select 'invalid_found_custody' as check_name,count(*) as affected_count from public.items
  where status='found' and (custody_status is null or custody_status not in ('pending_turnover','in_custody','claimed'))
  union all
  select 'invalid_lost_custody',count(*) from public.items where status='lost' and custody_status is not null
  union all
  select 'custody_metadata_inconsistent',count(*) from public.items where (case custody_status
    when 'pending_turnover' then turnover_confirmed_at is null and turnover_confirmed_by is null and claimed_at is null and claimed_by is null
    when 'in_custody' then turnover_confirmed_at is not null and turnover_confirmed_by is not null and claimed_at is null and claimed_by is null
    when 'claimed' then turnover_confirmed_at is not null and turnover_confirmed_by is not null and claimed_at is not null and claimed_by is not null and claimed_at>=turnover_confirmed_at
    else custody_status is null and turnover_confirmed_at is null and turnover_confirmed_by is null and claimed_at is null and claimed_by is null end) is not true
  union all
  select 'review_metadata_inconsistent',count(*) from public.claims where (
    (status='pending_review' and reviewed_at is null and reviewed_by is null and review_note is null and collection_point is null)
    or (status='approved' and reviewed_at is not null and reviewed_by is not null and reviewed_by<>claimant_id
      and collection_point is not null and length(btrim(collection_point)) between 3 and 500 and collection_point~'[^[:space:]]')
    or (status='rejected' and reviewed_at is not null and reviewed_by is not null and reviewed_by<>claimant_id
      and review_note is not null and length(btrim(review_note)) between 1 and 2000 and review_note~'[^[:space:]]' and collection_point is null)
  ) is not true
  union all
  select 'release_metadata_inconsistent',count(*) from public.claims where
    (released_at is null and released_by is not null)
    or (released_at is not null and (status<>'approved' or released_by is null or released_by=claimant_id
      or reviewed_at is null or released_at<reviewed_at))
  union all
  select 'legacy_releases_without_trusted_verification_receipt',count(*) from public.claims
  where released_at is not null and (nullif(to_jsonb(claims)->>'release_identity_version','') is null
    or (to_jsonb(claims)->>'release_verification_method') is distinct from 'university_id_in_person')
  union all
  select 'invalid_ownership_details',count(*) from public.claims where (
    length(btrim(lost_place)) between 1 and 500 and lost_place~'[^[:space:]]'
    and length(btrim(identifying_details)) between 1 and 5000 and identifying_details~'[^[:space:]]'
    and lost_time~'^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$') is not true
  union all
  select 'future_loss_dates',count(*) from public.claims where lost_date>current_date
  union all
  select 'self_reported_found_claims',count(*) from public.claims c join public.items i on i.id=c.item_id where i.status='found' and c.claimant_id=i.reported_by
  union all
  select 'approved_claims_without_custody',count(*) from public.claims c join public.items i on i.id=c.item_id
  where c.status='approved' and (i.status<>'found' or i.custody_status is null or i.custody_status not in ('in_custody','claimed'))
  union all
  select 'pending_claims_on_released_items',count(*) from public.claims c join public.items i on i.id=c.item_id where c.status='pending_review' and i.custody_status='claimed'
  union all
  select 'released_items_without_matching_claim',count(*) from public.items i where i.custody_status='claimed' and not exists (
    select 1 from public.claims c where c.item_id=i.id and c.status='approved' and c.released_at=i.claimed_at and c.claimant_id=i.claimed_by)
  union all
  select 'released_claims_without_matching_item',count(*) from public.claims c join public.items i on i.id=c.item_id
  where c.released_at is not null and (i.custody_status is distinct from 'claimed' or i.claimed_by is distinct from c.claimant_id or i.claimed_at is distinct from c.released_at)
  union all
  select 'multiple_approved_claim_groups',count(*) from (select item_id from public.claims where status='approved' group by item_id having count(*)>1) d
  union all
  select 'duplicate_active_claim_groups',count(*) from (select item_id,claimant_id from public.claims where status in ('pending_review','approved') group by item_id,claimant_id having count(*)>1) d
  union all
  select 'invalid_evidence_owner_or_filename',count(*) from public.claims c where evidence_path is not null
    and not coalesce(evidence_path~('^'||claimant_id::text||'/[A-Za-z0-9_-]+\.(jpg|jpeg|png)$'),false)
  union all
  select 'missing_referenced_evidence_objects',count(*) from public.claims c where evidence_path is not null
    and not exists(select 1 from storage.objects o where o.bucket_id='claim-evidence' and o.name=c.evidence_path)
  union all
  select 'legacy_evidence_over_5_mib',count(*) from storage.objects o where bucket_id='claim-evidence'
    and case when (to_jsonb(o)->'metadata'->>'size')~'^[0-9]+$' then (to_jsonb(o)->'metadata'->>'size')::numeric>5242880 else false end
  union all
  select 'legacy_evidence_mime_missing_or_unsupported',count(*) from storage.objects o where bucket_id='claim-evidence'
    and coalesce(to_jsonb(o)->'metadata'->>'mimetype','') not in ('image/jpeg','image/png')
)
select jsonb_build_object(
 'inspection','checkpoint7-post-migration',
 'postgres_version',current_setting('server_version'),
 'consistency_counts',(select jsonb_object_agg(check_name,affected_count order by check_name) from checks),
 'administrator_counts',(select to_jsonb(a) from admin_counts a),
 'approved_unreleased_claimants_without_identity',(select count(*) from public.claims c left join public.university_identities u on u.user_id=c.claimant_id where c.status='approved' and c.released_at is null and u.user_id is null),
 'identity_count',(select count(*) from public.university_identities),
 'identity_audit_count',(select count(*) from retrace_private.identity_audit),
 'required_constraint_count',(select count(*) from pg_constraint where connamespace='public'::regnamespace and conname in ('items_custody_status_check','items_custody_metadata_check','claims_review_metadata_check','claims_release_metadata_check','claims_ownership_details_check')),
 'required_rpc_count',(select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('submit_claim','admin_confirm_turnover','admin_review_claim','admin_release_claim','admin_set_university_identity','admin_get_items','admin_get_claim_evidence_path','get_my_items','get_notifications','record_claim_submission')),
 'check_constraints',(select jsonb_agg(jsonb_build_object('table',conrelid::regclass::text,'name',conname,'validated',convalidated) order by conname) from pg_constraint where conrelid in ('public.items'::regclass,'public.claims'::regclass) and contype='c'),
 'workflow_rpc_grants',(select jsonb_agg(jsonb_build_object('name',p.proname,'arguments',pg_get_function_identity_arguments(p.oid),'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),'security_definer',p.prosecdef) order by p.proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('submit_claim','admin_confirm_turnover','admin_review_claim','admin_release_claim','admin_set_university_identity','admin_get_items','admin_get_claim_evidence_path','get_my_items','get_notifications','record_claim_submission')),
 'forbidden_browser_grants',jsonb_build_object(
  'claims_insert',has_table_privilege('authenticated','public.claims','INSERT'),
  'claims_update',has_any_column_privilege('authenticated','public.claims','UPDATE'),
  'events_insert',has_table_privilege('authenticated','public.item_events','INSERT'),
  'identities_update',has_any_column_privilege('authenticated','public.university_identities','UPDATE'),
  'private_anon_usage',has_schema_privilege('anon','retrace_private','USAGE')),
 'buckets',(select jsonb_agg(jsonb_build_object('bucket',id,'public',public)) from storage.buckets where id in ('claim-evidence','item-photos')),
 'notes','All 19 consistency counts and forbidden_browser_grants must be zero/false. Workflow RPCs: anon false, authenticated true, except record_claim_submission is false for both. NOT VALID checks still enforce new writes; historical validation is a separate decision. API schema exposure and function JWT settings require Dashboard confirmation.'
) as final_postflight;
