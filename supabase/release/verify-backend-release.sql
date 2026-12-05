-- POST-DEPLOYMENT ONLY. One read-only SELECT; one aggregate JSON row.
-- Run after the GitHub main deployment has completed, not before. No personal rows,
-- student IDs, evidence paths, tokens, function bodies or mutations are returned.
-- Missing relations/history or a false flag means STOP and inspect deployment logs.
with rpc(signature,authenticated_allowed) as (values
 ('public.submit_claim(text,text,date,text,text,text)',true),
 ('public.admin_confirm_turnover(text)',true),
 ('public.admin_review_claim(uuid,text,text,text)',true),
 ('public.admin_release_claim(uuid,text)',true),
 ('public.admin_set_university_identity(uuid,text,text)',true),
 ('public.admin_get_items()',true),
 ('public.admin_get_claim_evidence_path(uuid)',true),
 ('public.get_my_items()',true),
 ('public.get_notifications()',true),
 ('public.record_claim_submission()',false)
), resolved as (
 select signature,authenticated_allowed,to_regprocedure(signature)::oid as oid from rpc
)
select jsonb_build_object(
 'workflow_version_recorded_once',(select count(*)=1 from supabase_migrations.schema_migrations where version='202611300001'),
 'postgres_17',current_setting('server_version_num')::int between 170000 and 179999,
 'rpc_contract_ok',(select bool_and(oid is not null
   and not has_function_privilege('anon',oid,'EXECUTE')
   and has_function_privilege('authenticated',oid,'EXECUTE')=authenticated_allowed) from resolved),
 'required_checks_present',(select count(*)=5 from pg_constraint where connamespace='public'::regnamespace
   and conname in ('items_custody_status_check','items_custody_metadata_check','claims_review_metadata_check','claims_release_metadata_check','claims_ownership_details_check')),
 'direct_claim_writes_denied',not has_any_column_privilege('authenticated','public.claims','INSERT')
   and not has_any_column_privilege('authenticated','public.claims','UPDATE')
   and not has_table_privilege('authenticated','public.claims','DELETE'),
 'identity_browser_writes_denied',not has_any_column_privilege('authenticated','public.university_identities','INSERT')
   and not has_any_column_privilege('authenticated','public.university_identities','UPDATE')
   and not has_table_privilege('authenticated','public.university_identities','DELETE'),
 'identity_rls_enabled',(select relrowsecurity from pg_class where oid='public.university_identities'::regclass),
 'public_browse_granted',has_table_privilege('anon','public.public_item_details','SELECT')
   and has_table_privilege('authenticated','public.public_item_details','SELECT'),
 'evidence_bucket_private',coalesce((select not public from storage.buckets where id='claim-evidence'),false),
 'photos_bucket_public',coalesce((select public from storage.buckets where id='item-photos'),false),
 'pending_claims_on_released_items',(select count(*) from public.claims c join public.items i on i.id=c.item_id where c.status='pending_review' and i.custody_status='claimed'),
 'approved_claimants_missing_identity',(select count(distinct c.claimant_id) from public.claims c left join public.university_identities u on u.user_id=c.claimant_id where c.status='approved' and c.released_at is null and u.user_id is null),
 'notes','All boolean flags must be true. Pending-on-released must be zero. Missing identities must be provisioned before physical release; approval itself does not require an identity record. Check deployment logs and Dashboard JWT/schema exposure separately.'
) as backend_release;
