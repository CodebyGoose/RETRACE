-- READ ONLY. Run in the connected project's SQL Editor and retain the results
-- privately for review. This never reads Auth credentials, tokens, or raw IDs.
begin transaction read only;
select version(), current_database(), current_user;

select n.nspname as schema_name, c.relname, c.relkind,
       c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) as owner,
       c.relacl, c.reloptions
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'retrace_private', 'storage')
  and (n.nspname <> 'storage' or c.relname in ('buckets', 'objects'))
order by 1, 2;

select table_schema, table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema in ('public', 'retrace_private')
   or (table_schema = 'storage' and table_name in ('buckets', 'objects'))
order by table_schema, table_name, ordinal_position;

select n.nspname, c.relname, con.conname, con.contype, con.convalidated,
       pg_get_constraintdef(con.oid, true) as definition
from pg_constraint con join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'retrace_private', 'storage') order by 1, 2, 3;

select schemaname, tablename, indexname, indexdef from pg_indexes
where schemaname in ('public', 'retrace_private', 'storage') order by 1, 2, 3;

select n.nspname, c.relname, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid, true) as definition
from pg_trigger t join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal and n.nspname in ('public', 'retrace_private', 'storage')
order by 1, 2, 3;

select * from pg_policies
where schemaname in ('public', 'retrace_private', 'storage')
order by schemaname, tablename, policyname;

select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'retrace_private') and p.prokind = 'f'
order by 1, 2, 3;

select * from information_schema.table_privileges
where table_schema in ('public', 'retrace_private', 'storage')
order by table_schema, table_name, grantee, privilege_type;
select * from information_schema.column_privileges
where table_schema in ('public', 'retrace_private', 'storage')
order by table_schema, table_name, column_name, grantee;
select pg_get_userbyid(defaclrole) as owner, defaclnamespace::regnamespace as schema_name,
       defaclobjtype, defaclacl from pg_default_acl;
select rolname, rolsuper, rolbypassrls, rolinherit from pg_roles
where rolname in ('anon', 'authenticated', 'service_role', 'authenticator', 'postgres');
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('item-photos', 'claim-evidence');
-- Catalog definitions only; no evidence contents or filenames.
select schemaname, viewname, definition from pg_views where schemaname = 'public';
commit;

-- Edge Function source/version/configuration is NOT in these SQL catalogs.
-- In Supabase Dashboard > Edge Functions, inspect list-admin-data, list-users,
-- delete-user, any legacy create-student, and (after a future deployment)
-- get-claim-evidence. Check deployed source and JWT verification configuration.
