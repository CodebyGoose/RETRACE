-- ISOLATED TEST CLUSTER ONLY. Synthetic Supabase roles and API schema stubs.
-- Run bootstrap as retrace_test_admin, then run the app migration as postgres:
-- a NON-superuser with BYPASSRLS, database ownership, and Storage-owner membership.
create role postgres login createdb createrole bypassrls;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin;
create role supabase_storage_admin nologin;
grant supabase_storage_admin to postgres;
-- Test driver may SET these roles without inheriting their policies/privileges.
grant anon to postgres with inherit false;
grant authenticated to postgres with inherit false;
alter database postgres owner to postgres;
grant usage,create on schema public to postgres;
create schema auth authorization supabase_auth_admin;
create table auth.users (
  id uuid primary key, email text, raw_app_meta_data jsonb default '{}',
  raw_user_meta_data jsonb not null default '{}'
);
alter table auth.users owner to supabase_auth_admin;
grant select,insert,update,delete on auth.users to postgres;
grant references(id) on auth.users to postgres;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt()->>'sub', '')::uuid;
$$;
grant usage on schema auth to postgres,anon,authenticated,service_role;
grant execute on all functions in schema auth to postgres,anon,authenticated,service_role;
create schema storage authorization supabase_storage_admin;
create table storage.buckets(id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id), name text, metadata jsonb,
  unique(bucket_id,name));
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;
create function storage.foldername(text) returns text[] language sql immutable as $$
  select (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'), 1)-1];
$$;
alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;
grant usage on schema storage to postgres,anon,authenticated,service_role;
grant all on storage.objects,storage.buckets to postgres,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;
grant execute on function storage.foldername(text) to postgres,anon,authenticated;
-- Match the exported postgres/public table defaults, rather than assuming
-- Supabase grants CRUD to every role. Add adversarial column grants in the runner.
alter default privileges for role postgres in schema public grant truncate,references,trigger,maintain on tables to anon,authenticated,service_role;
create schema test authorization postgres;
grant usage on schema test to anon,authenticated;
create function test.assert(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %', message; end if; end;
$$;
create function test.fails(command text, expected text) returns void language plpgsql as $$
declare caught boolean := false;
begin
  begin execute command;
  exception when others then
    caught := true;
    if position(lower(expected) in lower(sqlerrm)) = 0 then raise exception 'Wrong failure: % (expected %)', sqlerrm, expected; end if;
  end;
  if not caught then raise exception 'Expected failure: %', command; end if;
end;
$$;
grant execute on all functions in schema test to postgres,anon,authenticated;
-- Exercise the production-exported auto-RLS function with an active attachment.
-- Its real production attachment is still a supplemental-inspection question.
create function public.rls_auto_enable() returns event_trigger language plpgsql
security definer set search_path = pg_catalog as $$
declare cmd record;
begin
  for cmd in select * from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
      and object_type in ('table','partitioned table')
  loop
    if cmd.schema_name='public' then
      execute format('alter table %s enable row level security',cmd.objid::regclass);
    end if;
  end loop;
end;
$$;
alter function public.rls_auto_enable() owner to postgres;
create event trigger retrace_test_auto_rls on ddl_command_end
when tag in ('CREATE TABLE','CREATE TABLE AS','SELECT INTO')
execute function public.rls_auto_enable();
