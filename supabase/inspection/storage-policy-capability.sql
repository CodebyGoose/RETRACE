-- READ ONLY: structural capability evidence only. No student rows, credentials,
-- raw settings, policy mutations, or role changes. Run as the intended migration
-- role in Dashboard SQL Editor; return this single result row. A configured grant
-- is evidence, not a guarantee: the transactional migration probe tests actual DDL.
with storage_owner as (
  select relowner from pg_class where oid = 'storage.objects'::regclass
), platform as (
  select coalesce(nullif(current_setting('supautils.policy_grants', true), ''), '{}')::jsonb as grants
)
select jsonb_build_object(
  'execution_role', current_user,
  'storage_objects_owner', pg_get_userbyid(o.relowner),
  'superuser', (select rolsuper from pg_roles where rolname = current_user),
  'owner_privileges_inherited', pg_has_role(current_user, o.relowner, 'USAGE'),
  'existing_role_can_be_assumed', pg_has_role(current_user, o.relowner, 'SET'),
  'supautils_policy_setting_registered', exists(select 1 from pg_settings where name = 'supautils.policy_grants'),
  'policy_grant_lists_storage_objects', coalesce((p.grants -> current_user) ? 'storage.objects', false),
  'private_schema_exists', to_regnamespace('retrace_private') is not null
) as storage_policy_capability
from storage_owner o cross join platform p;
