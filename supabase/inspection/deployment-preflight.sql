-- FINAL PRE-MIGRATION CHECK: one strictly read-only SELECT, one JSON result row.
-- Run once in the Production SQL Editor as the INTENDED migration role after approval.
-- Reuses the reviewed 19 consistency checks; no student rows/IDs/credentials or
-- function invocations/DDL/settings/role changes. Existing audited tables required.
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
),
capability as (
 select pg_get_userbyid(c.relowner) as storage_owner,
   pg_has_role(current_user,c.relowner,'USAGE') as owner_inherited,
   (select rolsuper from pg_roles where rolname=current_user) as superuser,
   exists(select 1 from pg_settings where name='supautils.policy_grants') as hook_setting_registered,
   coalesce((coalesce(nullif(current_setting('supautils.policy_grants',true),''),'{}')::jsonb -> current_user) ? 'storage.objects',false) as scoped_policy_grant
 from pg_class c where c.oid='storage.objects'::regclass
)
select jsonb_build_object(
 'inspection','checkpoint7-pre-migration', 'postgres_version',current_setting('server_version'),
 'execution_role',current_user,
 'candidate_objects_already_present',to_regnamespace('retrace_private') is not null or to_regclass('public.university_identities') is not null,
 'migration_history_present',to_regclass('supabase_migrations.schema_migrations') is not null,
 'storage_policy_capability',(select to_jsonb(c) from capability c),
 'migration_privileges',jsonb_build_object(
  'public_create',has_schema_privilege(current_user,'public','CREATE'),
  'application_tables_owned',not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('items','claims','item_events','public_item_details') and not pg_has_role(current_user,c.relowner,'USAGE')),
  'auth_role_read',has_column_privilege(current_user,'auth.users','raw_app_meta_data','SELECT'),
  'auth_user_fk',has_column_privilege(current_user,'auth.users','id','REFERENCES'),
  'storage_read',has_table_privilege(current_user,'storage.objects','SELECT'),
  'storage_row_lock',has_table_privilege(current_user,'storage.objects','UPDATE'),
  'bucket_read',has_table_privilege(current_user,'storage.buckets','SELECT'),
  'bucket_insert',has_table_privilege(current_user,'storage.buckets','INSERT'),
  'bucket_update',has_table_privilege(current_user,'storage.buckets','UPDATE')),
 'administrator_counts',(select to_jsonb(a) from admin_counts a),
 'consistency_counts',(select jsonb_object_agg(check_name,affected_count order by check_name) from checks),
 'counts',jsonb_build_object('items',(select count(*) from public.items),'claims',(select count(*) from public.claims),'events',(select count(*) from public.item_events),'approved_unreleased_claimants_needing_roster_review',(select count(distinct claimant_id) from public.claims where status='approved' and released_at is null),'auth_users',(select count(*) from auth.users)),
 'buckets',coalesce((select jsonb_agg(jsonb_build_object('bucket',b.id,'public',b.public,'objects',(select count(*) from storage.objects o where o.bucket_id=b.id))) from storage.buckets b where id in ('item-photos','claim-evidence')),'[]'::jsonb),
 'auth_mfa_factor_count',(select count(*) from auth.mfa_factors),
 'vault_schema_present',to_regnamespace('vault') is not null,
 'notes','Configuration is not proof of effective DDL. The approved migration probes real policy permission transactionally. Confirm exposed schemas/JWT/automation/backup and encryption requirements in one Dashboard pass.'
) as final_preflight;
