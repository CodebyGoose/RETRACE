-- CHECKPOINT 4C: run this ENTIRE single SELECT once in Dashboard SQL Editor.
-- One result row contains labelled JSON sections, full grant arrays, byte length,
-- and MD5 for export-integrity checking. Dashboard's 100-ROW cap cannot split it.
-- Export the result as CSV; do not copy a visually shortened cell preview.
-- READ ONLY: built-in catalog reads and aggregate counts only. No application
-- functions are invoked; no temporary objects, settings, or records are written.
-- Assumes the verified pre-migration items/claims/item_events/admins tables.
-- Never returns function bodies, defaults, policy expressions, trigger arguments,
-- individual user identifiers, emails, raw IDs, evidence paths, tokens, or secrets.
with
q9 as materialized (
  select grantor,grantee,table_schema,table_name,privilege_type,is_grantable,with_hierarchy
  from information_schema.table_privileges
  where table_schema in ('public','retrace_private','storage')
),
q10 as materialized (
  select grantor,grantee,table_schema,table_name,column_name,privilege_type,is_grantable
  from information_schema.column_privileges
  where table_schema in ('public','retrace_private','storage')
),
storage_columns as (
  select table_schema,table_name,column_name,data_type,udt_schema,udt_name,
    is_nullable,is_identity,identity_generation,is_generated,
    (column_default is not null) as has_default
  from information_schema.columns
  where table_schema='storage' and table_name in ('buckets','objects')
),
relevant_constraints as (
  select n.nspname as schema_name,c.relname as table_name,con.conname as constraint_name,
    con.contype as constraint_type,con.convalidated as validated,
    con.condeferrable as deferrable,con.condeferred as initially_deferred,
    (select jsonb_agg(a.attname order by k.position)
     from unnest(con.conkey) with ordinality k(attnum,position)
     join pg_attribute a on a.attrelid=con.conrelid and a.attnum=k.attnum) as columns,
    rn.nspname as referenced_schema,rc.relname as referenced_table,
    con.confdeltype as delete_action_code,con.confupdtype as update_action_code
  from pg_constraint con join pg_class c on c.oid=con.conrelid
  join pg_namespace n on n.oid=c.relnamespace
  left join pg_class rc on rc.oid=con.confrelid
  left join pg_namespace rn on rn.oid=rc.relnamespace
  where (n.nspname='storage' and c.relname in ('buckets','objects'))
     or (n.nspname='public' and c.relname in ('items','claims','item_events','admins'))
),
storage_indexes as (
  select n.nspname as schema_name,c.relname as table_name,ic.relname as index_name,
    x.indisunique as unique_index,x.indisprimary as primary_index,
    x.indisvalid as valid,x.indisready as ready,(x.indpred is not null) as has_predicate,
    (x.indexprs is not null) as has_expression
  from pg_index x join pg_class c on c.oid=x.indrelid
  join pg_namespace n on n.oid=c.relnamespace join pg_class ic on ic.oid=x.indexrelid
  where n.nspname='storage' and c.relname in ('buckets','objects')
),
storage_triggers as (
  select n.nspname as schema_name,c.relname as table_name,t.tgname as trigger_name,
    t.tgenabled as enabled,t.tgisinternal as internal,t.tgdeferrable as deferrable,
    fn.nspname as function_schema,p.proname as function_name
  from pg_trigger t join pg_class c on c.oid=t.tgrelid
  join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid
  join pg_namespace fn on fn.oid=p.pronamespace
  where n.nspname='storage' and c.relname in ('buckets','objects')
),
schema_acl as (
  select n.nspname as schema_name,pg_get_userbyid(n.nspowner) as owner,
    case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
    pg_get_userbyid(a.grantor) as grantor,a.privilege_type,a.is_grantable
  from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
  where n.nspname in ('public','retrace_private','storage','auth')
),
schema_effective as (
  select r.rolname as role_name,n.nspname as schema_name,
    has_schema_privilege(r.oid,n.oid,'USAGE') as can_use,
    has_schema_privilege(r.oid,n.oid,'CREATE') as can_create
  from pg_roles r cross join pg_namespace n
  where r.rolname in ('anon','authenticated','service_role','postgres')
    and n.nspname in ('public','retrace_private','storage','auth')
),
role_membership as (
  select parent.rolname as granted_role,member.rolname as member,
    grantor.rolname as grantor,m.admin_option,m.inherit_option,m.set_option
  from pg_auth_members m join pg_roles parent on parent.oid=m.roleid
  join pg_roles member on member.oid=m.member
  join pg_roles grantor on grantor.oid=m.grantor
),
event_attachments as (
  select e.evtname as event_trigger,e.evtevent as event,e.evtenabled as enabled,
    e.evttags as command_tags,pg_get_userbyid(e.evtowner) as owner,
    n.nspname as function_schema,p.proname as function_name,p.prosecdef as security_definer
  from pg_event_trigger e join pg_proc p on p.oid=e.evtfoid
  join pg_namespace n on n.oid=p.pronamespace
),
legacy_dependencies as (
  -- Metadata identities only; do not emit arbitrary function source or literals.
  select d.deptype as dependency_type,dep.type as dependent_type,
    dep.schema as dependent_schema,dep.name as dependent_name,
    ref.type as referenced_type,ref.schema as referenced_schema,ref.name as referenced_name
  from pg_depend d
  cross join lateral pg_identify_object(d.classid,d.objid,d.objsubid) dep
  cross join lateral pg_identify_object(d.refclassid,d.refobjid,d.refobjsubid) ref
  where (d.refclassid='pg_class'::regclass and d.refobjid='public.admins'::regclass)
     or (d.refclassid='pg_proc'::regclass and d.refobjid=to_regprocedure('public.is_admin()'))
),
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
status_counts as (
  select 'items_by_type' as category,status as status,count(*) as row_count from public.items group by status
  union all select 'found_items_by_custody',coalesce(custody_status,'<NULL>'),count(*) from public.items where status='found' group by custody_status
  union all select 'claims_by_status',status,count(*) from public.claims group by status
),
report as (
 select jsonb_build_object(
  'inspection_version','checkpoint-4c-v1',
  'captured_at_utc',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'postgres_version',current_setting('server_version'),
  'inspection_role',current_user,
  'Q9_table_privileges',jsonb_build_object('row_count',(select count(*) from q9),'rows',coalesce((select jsonb_agg(to_jsonb(x) order by table_schema,table_name,grantee,privilege_type) from q9 x),'[]'::jsonb)),
  'Q10_column_privileges',jsonb_build_object('row_count',(select count(*) from q10),'rows',coalesce((select jsonb_agg(to_jsonb(x) order by table_schema,table_name,column_name,grantee,privilege_type) from q10 x),'[]'::jsonb)),
  'storage_columns',coalesce((select jsonb_agg(to_jsonb(x) order by table_name,column_name) from storage_columns x),'[]'::jsonb),
  'constraints_metadata',coalesce((select jsonb_agg(to_jsonb(x) order by schema_name,table_name,constraint_name) from relevant_constraints x),'[]'::jsonb),
  'storage_indexes',coalesce((select jsonb_agg(to_jsonb(x) order by table_name,index_name) from storage_indexes x),'[]'::jsonb),
  'storage_triggers',coalesce((select jsonb_agg(to_jsonb(x) order by table_name,trigger_name) from storage_triggers x),'[]'::jsonb),
  'schema_privileges',coalesce((select jsonb_agg(to_jsonb(x) order by schema_name,grantee,privilege_type) from schema_acl x),'[]'::jsonb),
  'schema_effective_privileges',coalesce((select jsonb_agg(to_jsonb(x) order by schema_name,role_name) from schema_effective x),'[]'::jsonb),
  'role_memberships',coalesce((select jsonb_agg(to_jsonb(x) order by granted_role,member) from role_membership x),'[]'::jsonb),
  'storage_policy_owner_access',(select jsonb_build_object('owner',pg_get_userbyid(c.relowner),'inspection_role_inherits_owner',pg_has_role(current_user,c.relowner,'USAGE')) from pg_class c where c.oid='storage.objects'::regclass),
  'migration_effective_access',jsonb_build_object(
    'auth_user_foreign_key',has_column_privilege(current_user,'auth.users','id','REFERENCES'),
    'current_role_read',has_column_privilege(current_user,'auth.users','raw_app_meta_data','SELECT'),
    'storage_object_read',has_table_privilege(current_user,'storage.objects','SELECT'),
    'storage_object_lock',has_table_privilege(current_user,'storage.objects','UPDATE'),
    'auth_uid_execute',has_function_privilege(current_user,'auth.uid()','EXECUTE'),
    'auth_jwt_execute',has_function_privilege(current_user,'auth.jwt()','EXECUTE')),
  'event_trigger_attachments',coalesce((select jsonb_agg(to_jsonb(x) order by event_trigger) from event_attachments x),'[]'::jsonb),
  'legacy_admin_dependencies',coalesce((select jsonb_agg(to_jsonb(x) order by dependent_type,dependent_schema,dependent_name) from legacy_dependencies x),'[]'::jsonb),
  'legacy_dependency_limit','Catalog dependencies cannot discover dynamic SQL, string-body function references, or external callers.',
  'administrator_reconciliation',(select to_jsonb(x) from admin_counts x),
  'consistency_counts',coalesce((select jsonb_object_agg(check_name,affected_count order by check_name) from checks),'{}'::jsonb),
  'aggregate_counts',jsonb_build_object('items',(select count(*) from public.items),'claims',(select count(*) from public.claims),
    'item_events',(select count(*) from public.item_events),'legacy_admin_members',(select count(*) from public.admins),
    'released_claims',(select count(*) from public.claims where released_at is not null),
    'approved_unreleased_claimants_requiring_provisioning_review',(select count(distinct claimant_id) from public.claims where status='approved' and released_at is null),
    'claim_evidence_objects',(select count(*) from storage.objects where bucket_id='claim-evidence')),
  'status_counts',coalesce((select jsonb_agg(to_jsonb(x) order by category,status) from status_counts x),'[]'::jsonb),
  'trusted_identity_table_present',to_regclass('public.university_identities') is not null,
  'private_schema_present',to_regnamespace('retrace_private') is not null,
  'notes','Counts describe stored rows, not verified real-world ownership or identity. Legacy release receipts must never be fabricated.'
 ) as payload
)
select payload::text as inspection_json,
  octet_length(convert_to(payload::text,'UTF8')) as json_utf8_bytes,
  md5(payload::text) as json_md5
from report;
