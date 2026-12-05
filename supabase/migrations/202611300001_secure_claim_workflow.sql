-- Supabase GitHub/CLI runner owns the transaction, including migration history.
-- Keep top-level BEGIN/COMMIT out of this file. Standalone callers must supply
-- one external transaction. Never manually duplicate the production migration.
-- Candidate reviewed against the saved production snapshot. Use the compact
-- release history check and coordinated approval in BACKEND-RELEASE.md.
-- Run as the trusted migration owner (normally postgres), never as a browser user.
-- No legacy metadata is promoted to verified identity; no records are deleted.

-- Test actual policy-management capability, not just table ownership. Supabase's
-- managed supautils.policy_grants can authorize this DDL without owner inheritance.
-- The false restrictive probe is created/dropped in this transaction, never grants
-- data access, and leaves no policy behind. No managed role or ownership is changed.
do $$ declare probe_name text := format('retrace_policy_probe_%s', pg_backend_pid()); begin
  execute format('create policy %I on storage.objects as restrictive for select to public using (false)', probe_name);
  execute format('drop policy %I on storage.objects', probe_name);
exception when insufficient_privilege then
  raise exception using errcode = '42501',
    message = 'Storage policy management is unavailable in this execution context',
    hint = 'Use the supported Supabase SQL Editor policy-grants path or contact Supabase Support; do not change managed ownership or role grants.';
end $$;

-- Preserve the deployed legacy contact field; it stays outside public listings
-- and browser-writable report fields. Production reported_by already uses
-- ON DELETE SET NULL; fresh-install SQL now matches that verified behavior.
alter table public.items add column if not exists contact_name text;

create schema if not exists retrace_private;
revoke all on schema retrace_private from public, anon, authenticated;
grant usage on schema retrace_private to authenticated;

-- Authoritative role source: administrator-managed Auth app_metadata. Require
-- BOTH the session role and the current Auth record; never promote legacy admins
-- membership or user_metadata. public.admins/public.is_admin are preserved.
create or replace function retrace_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
    and exists (select 1 from auth.users u where u.id = auth.uid()
                and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin');
$$;

-- A claim history keeps the administrator conflicted, including after rejection.
-- This prevents reject/read-competing-evidence/resubmit cycles.
create or replace function retrace_private.claim_conflict(p_item_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.claims c
                 where c.item_id = p_item_id and c.claimant_id = auth.uid());
$$;

create table if not exists retrace_private.identity_audit (
  version uuid primary key,
  user_id uuid not null references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz not null,
  verification_reference text not null check (length(btrim(verification_reference)) between 1 and 200 and verification_reference ~ '[^[:space:]]')
);
create table if not exists public.university_identities (
  user_id uuid primary key references auth.users(id),
  student_id text not null unique check (
    student_id = upper(btrim(student_id)) and length(student_id) between 1 and 64
    and student_id !~ '[[:cntrl:]]'
  ),
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users(id),
  verification_reference text not null check (length(btrim(verification_reference)) between 1 and 200 and verification_reference ~ '[^[:space:]]'),
  version uuid not null unique references retrace_private.identity_audit(version) deferrable initially deferred
);

create or replace function retrace_private.record_identity_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.student_id := upper(btrim(new.student_id));
  new.verification_reference := btrim(new.verification_reference);
  new.version := gen_random_uuid();
  new.verified_at := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists identity_verification_audit on public.university_identities;
create trigger identity_verification_audit before insert or update on public.university_identities
for each row execute function retrace_private.record_identity_verification();

create or replace function retrace_private.audit_identity_verification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into retrace_private.identity_audit(version, user_id, verified_by, verified_at, verification_reference)
  values (new.version, new.user_id, new.verified_by, new.verified_at, new.verification_reference);
  return new;
end;
$$;
create trigger identity_verification_history after insert or update on public.university_identities
for each row execute function retrace_private.audit_identity_verification();

create or replace function public.admin_set_university_identity(
  p_user_id uuid, p_student_id text, p_verification_reference text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'A different administrator must verify your identity' using errcode = '42501';
  end if;
  if nullif(btrim(p_student_id), '') is null or nullif(btrim(p_verification_reference), '') is null then
    raise exception 'Verified university ID and verification reference are required';
  end if;
  insert into public.university_identities(user_id, student_id, verified_by, verification_reference)
  values (p_user_id, p_student_id, auth.uid(), p_verification_reference)
  on conflict (user_id) do update set student_id = excluded.student_id,
    verified_by = excluded.verified_by, verification_reference = excluded.verification_reference;
end;
$$;

alter table public.claims add column if not exists release_identity_version uuid
  references retrace_private.identity_audit(version);
alter table public.claims add column if not exists release_verification_method text;

-- NOT VALID preserves historical records. New/updated rows are checked immediately.
-- Validate only after the read-only readiness checks and reviewed legacy repairs.
alter table public.items drop constraint if exists items_custody_status_check;
alter table public.items add constraint items_custody_status_check check (
  (status = 'found' and custody_status is not null and custody_status in ('pending_turnover', 'in_custody', 'claimed'))
  or (status = 'lost' and custody_status is null)
) not valid;
alter table public.items add constraint items_custody_metadata_check check (
  case custody_status
    when 'pending_turnover' then turnover_confirmed_at is null and turnover_confirmed_by is null and claimed_at is null and claimed_by is null
    when 'in_custody' then turnover_confirmed_at is not null and turnover_confirmed_by is not null and claimed_at is null and claimed_by is null
    when 'claimed' then turnover_confirmed_at is not null and turnover_confirmed_by is not null and claimed_at is not null and claimed_by is not null
      and claimed_at >= turnover_confirmed_at
    else custody_status is null and turnover_confirmed_at is null and turnover_confirmed_by is null and claimed_at is null and claimed_by is null
  end
) not valid;
alter table public.claims add constraint claims_review_metadata_check check (
  (status = 'pending_review' and reviewed_at is null and reviewed_by is null and review_note is null and collection_point is null)
  or (status = 'approved' and reviewed_at is not null and reviewed_by is not null and reviewed_by <> claimant_id
      and collection_point is not null and length(btrim(collection_point)) between 3 and 500
      and collection_point ~ '[^[:space:]]')
  or (status = 'rejected' and reviewed_at is not null and reviewed_by is not null and reviewed_by <> claimant_id
      and review_note is not null and length(btrim(review_note)) between 1 and 2000
      and review_note ~ '[^[:space:]]' and collection_point is null)
) not valid;
alter table public.claims add constraint claims_release_metadata_check check (
  (released_at is null and released_by is null and release_identity_version is null and release_verification_method is null)
  or (status = 'approved' and released_at is not null and released_by is not null and released_by <> claimant_id
      and reviewed_at is not null and released_at >= reviewed_at and release_identity_version is not null
      and release_verification_method is not null and release_verification_method = 'university_id_in_person')
) not valid;
alter table public.claims add constraint claims_ownership_details_check check (
  length(btrim(lost_place)) between 1 and 500
  and length(btrim(identifying_details)) between 1 and 5000
  and lost_place ~ '[^[:space:]]' and identifying_details ~ '[^[:space:]]'
  and lost_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
) not valid;

-- Preserve both existing concurrency backstops.
create unique index if not exists one_active_claim_per_student_item on public.claims(item_id, claimant_id)
where status in ('pending_review', 'approved');
create unique index if not exists one_approved_claim_per_item on public.claims(item_id) where status = 'approved';
create index if not exists claims_item_claimant_lookup on public.claims(item_id, claimant_id);

create or replace function retrace_private.valid_evidence_path(p_path text, p_user_id uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_path ~ ('^' || p_user_id::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png)$'), false);
$$;

create or replace function retrace_private.guard_report_insert()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if auth.uid() is null or new.reported_by is distinct from auth.uid()
       or (new.status = 'found' and new.custody_status is distinct from 'pending_turnover')
       or (new.status = 'lost' and new.custody_status is not null)
       or new.turnover_confirmed_at is not null or new.turnover_confirmed_by is not null
       or new.claimed_at is not null or new.claimed_by is not null then
      raise exception 'Reports must start without custody or release confirmation' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists report_insert_guard on public.items;
create trigger report_insert_guard before insert on public.items
for each row execute function retrace_private.guard_report_insert();

create or replace function public.submit_claim(
  p_item_id text, p_lost_place text, p_lost_date date, p_lost_time text,
  p_identifying_details text, p_evidence_path text default null
)
returns public.claims language plpgsql security definer set search_path = '' as $$
declare
  current_item public.items;
  new_claim public.claims;
begin
  if auth.uid() is null then raise exception 'Sign in to submit a claim' using errcode = '42501'; end if;
  select * into current_item from public.items where id = p_item_id for update;
  if not found or current_item.status <> 'found'
     or current_item.custody_status not in ('pending_turnover', 'in_custody')
     or current_item.custody_status is null or current_item.claimed_at is not null then
    raise exception 'This found item is not available for claims';
  end if;
  if current_item.reported_by = auth.uid() then raise exception 'You cannot claim your own found report' using errcode = '42501'; end if;
  if p_lost_date is null or p_lost_date > current_date
     or nullif(btrim(p_lost_place), '') is null or nullif(btrim(p_lost_time), '') is null
     or nullif(btrim(p_identifying_details), '') is null then
    raise exception 'Valid loss details are required';
  end if;
  if exists (select 1 from public.claims where item_id = p_item_id and claimant_id = auth.uid()
             and status in ('pending_review', 'approved')) then
    raise exception 'You already have an active claim for this item' using errcode = '23505';
  end if;
  if p_evidence_path is not null and (
    not retrace_private.valid_evidence_path(p_evidence_path, auth.uid())
    or not exists (select 1 from storage.objects where bucket_id = 'claim-evidence' and name = p_evidence_path)
  ) then raise exception 'Evidence must be an existing image in your own upload folder' using errcode = '42501'; end if;
  -- Hold the object row as well: cleanup cannot delete evidence during submission.
  if p_evidence_path is not null then
    perform 1 from storage.objects where bucket_id = 'claim-evidence' and name = p_evidence_path for update;
    if not found then raise exception 'Evidence no longer exists'; end if;
  end if;
  insert into public.claims(item_id, claimant_id, lost_place, lost_date, lost_time, identifying_details, evidence_path)
  values (p_item_id, auth.uid(), btrim(p_lost_place), p_lost_date, btrim(p_lost_time), btrim(p_identifying_details), p_evidence_path)
  returning * into new_claim;
  return new_claim;
end;
$$;

create or replace function public.record_claim_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.item_events(item_id, claim_id, action, actor_id)
  values (new.item_id, new.id, 'claim_submitted', new.claimant_id);
  return new;
end;
$$;
drop trigger if exists claims_submission_event on public.claims;
create trigger claims_submission_event after insert on public.claims
for each row execute function public.record_claim_submission();

create or replace function public.admin_confirm_turnover(p_item_id text)
returns public.items language plpgsql security definer set search_path = '' as $$
declare current_item public.items;
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  select * into current_item from public.items where id = p_item_id for update;
  if not found or current_item.status <> 'found' or current_item.custody_status is distinct from 'pending_turnover' then
    raise exception 'This found item is not awaiting turnover';
  end if;
  update public.items set custody_status = 'in_custody', turnover_confirmed_at = clock_timestamp(), turnover_confirmed_by = auth.uid()
  where id = p_item_id returning * into current_item;
  insert into public.item_events(item_id, action, actor_id) values (p_item_id, 'turnover_confirmed', auth.uid());
  return current_item;
end;
$$;

create or replace function public.admin_review_claim(
  p_claim_id uuid, p_decision text, p_review_note text default null, p_collection_point text default null
)
returns public.claims language plpgsql security definer set search_path = '' as $$
declare target_item_id text; current_item public.items; current_claim public.claims;
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  select item_id into target_item_id from public.claims where id = p_claim_id;
  if not found then raise exception 'Claim unavailable'; end if;
  -- Every mutating workflow entry point takes the ITEM lock before any CLAIM lock.
  select * into current_item from public.items where id = target_item_id for update;
  if not found then raise exception 'Item unavailable'; end if;
  if retrace_private.claim_conflict(target_item_id) then
    raise exception 'You cannot review claims for an item you have claimed' using errcode = '42501';
  end if;
  select * into current_claim from public.claims where id = p_claim_id for update;
  if not found or current_claim.status <> 'pending_review' then raise exception 'This claim is no longer pending review'; end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then raise exception 'Invalid claim decision'; end if;
  if p_decision = 'rejected' and (p_review_note is null or p_review_note !~ '[^[:space:]]') then raise exception 'A rejection reason is required'; end if;
  if p_decision = 'approved' then
    if current_item.reported_by = current_claim.claimant_id then
      raise exception 'A self-reported found item claim cannot be approved';
    end if;
    if current_item.status <> 'found' or current_item.custody_status is distinct from 'in_custody' or current_item.claimed_at is not null then
      raise exception 'Confirmed office custody is required for approval';
    end if;
    if p_collection_point is null or p_collection_point !~ '[^[:space:]]' or length(btrim(p_collection_point)) not between 3 and 500 then
      raise exception 'Valid collection instructions are required';
    end if;
    if exists (select 1 from public.claims where item_id = target_item_id and status = 'approved') then
      raise exception 'Another claim is already approved for this item' using errcode = '23505';
    end if;
  end if;
  update public.claims set status = p_decision, review_note = nullif(btrim(p_review_note), ''),
    collection_point = case when p_decision = 'approved' then btrim(p_collection_point) else null end,
    reviewed_at = clock_timestamp(), reviewed_by = auth.uid()
  where id = p_claim_id returning * into current_claim;
  insert into public.item_events(item_id, claim_id, action, actor_id)
  values (target_item_id, p_claim_id, case when p_decision = 'approved' then 'claim_approved' else 'claim_rejected' end, auth.uid());
  return current_claim;
end;
$$;

create or replace function public.admin_release_claim(p_claim_id uuid, p_verified_student_id text)
returns public.claims language plpgsql security definer set search_path = '' as $$
declare
  target_item_id text; current_item public.items; current_claim public.claims;
  identity_row public.university_identities; release_time timestamptz; competitor public.claims;
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if nullif(btrim(p_verified_student_id), '') is null then raise exception 'University ID verification is required'; end if;
  select item_id into target_item_id from public.claims where id = p_claim_id;
  if not found then raise exception 'Claim unavailable'; end if;
  select * into current_item from public.items where id = target_item_id for update;
  if not found then raise exception 'Item unavailable'; end if;
  if retrace_private.claim_conflict(target_item_id) then
    raise exception 'You cannot release an item you have claimed' using errcode = '42501';
  end if;
  select * into current_claim from public.claims where id = p_claim_id for update;
  if not found or current_claim.status <> 'approved' or current_claim.released_at is not null then raise exception 'This claim is not available for release'; end if;
  if current_item.reported_by = current_claim.claimant_id then
    raise exception 'A self-reported found item claim cannot be released';
  end if;
  if current_item.status <> 'found' or current_item.custody_status is distinct from 'in_custody' or current_item.claimed_at is not null then
    raise exception 'This item has already been released or is not in custody';
  end if;
  select * into identity_row from public.university_identities where user_id = current_claim.claimant_id for share;
  if not found or identity_row.student_id is distinct from upper(btrim(p_verified_student_id)) then
    raise exception 'University ID could not be verified against the trusted record';
  end if;
  release_time := clock_timestamp();
  update public.claims set released_at = release_time, released_by = auth.uid(),
    release_identity_version = identity_row.version, release_verification_method = 'university_id_in_person'
  where id = p_claim_id returning * into current_claim;
  for competitor in
    update public.claims set status = 'rejected', review_note = 'Item released to another verified claimant.',
      reviewed_at = release_time, reviewed_by = auth.uid(), collection_point = null
    where item_id = target_item_id and status = 'pending_review'
    returning *
  loop
    insert into public.item_events(item_id, claim_id, action, actor_id, metadata)
    values (target_item_id, competitor.id, 'claim_rejected', auth.uid(), jsonb_build_object('reason', 'released_to_another_claimant'));
  end loop;
  update public.items set custody_status = 'claimed', claimed_at = release_time, claimed_by = current_claim.claimant_id
  where id = target_item_id;
  insert into public.item_events(item_id, claim_id, action, actor_id, metadata)
  values (target_item_id, p_claim_id, 'item_released', auth.uid(),
    jsonb_build_object('verification_method', 'university_id_in_person', 'identity_version', identity_row.version));
  return current_claim;
end;
$$;

create or replace function retrace_private.check_item_claim_consistency()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_item_id text; item_row public.items;
begin
  if tg_table_name = 'items' then
    target_item_id := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    target_item_id := case when tg_op = 'DELETE' then old.item_id else new.item_id end;
    if tg_op = 'UPDATE' and (new.item_id <> old.item_id or new.claimant_id <> old.claimant_id) then
      raise exception 'Claim item and claimant are immutable';
    end if;
  end if;
  select * into item_row from public.items where id = target_item_id;
  if not found then return null; end if;
  if item_row.custody_status = 'claimed' then
    if not exists (select 1 from public.claims c where c.item_id = target_item_id and c.status = 'approved'
        and c.released_at = item_row.claimed_at and c.claimant_id = item_row.claimed_by)
       or exists (select 1 from public.claims c where c.item_id = target_item_id and c.status = 'pending_review') then
      raise exception 'Released item and claims are inconsistent';
    end if;
  elsif exists (select 1 from public.claims c where c.item_id = target_item_id and c.released_at is not null) then
    raise exception 'A released claim requires a released item';
  end if;
  if exists (select 1 from public.claims c where c.item_id = target_item_id and c.status = 'approved')
     and (item_row.status <> 'found' or item_row.custody_status is null or item_row.custody_status not in ('in_custody', 'claimed')) then
    raise exception 'Approved claims require confirmed custody';
  end if;
  return null;
end;
$$;
drop trigger if exists items_claim_consistency on public.items;
create constraint trigger items_claim_consistency after insert or update on public.items
deferrable initially deferred for each row execute function retrace_private.check_item_claim_consistency();
drop trigger if exists claims_item_consistency on public.claims;
create constraint trigger claims_item_consistency after insert or update or delete on public.claims
deferrable initially deferred for each row execute function retrace_private.check_item_claim_consistency();

create or replace view public.public_item_details with (security_invoker = true) as
select id, name, status, category, place, detail_place, date, time, image, hero_image,
  description, collection_point, hours, created_at, custody_status, turnover_confirmed_at, claimed_at
from public.items where status = 'lost' or custody_status in ('pending_turnover', 'in_custody', 'claimed');

create or replace function public.get_my_items()
returns setof public.items language sql stable security definer set search_path = '' as $$
  select * from public.items where auth.uid() is not null and reported_by = auth.uid() order by date desc, created_at desc;
$$;
create or replace function public.admin_get_items()
returns setof public.items language plpgsql stable security definer set search_path = '' as $$
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  return query select * from public.items order by date desc, id;
end;
$$;

create or replace function public.admin_get_claim_evidence_path(p_claim_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare claim_row public.claims;
begin
  if not retrace_private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  select * into claim_row from public.claims where id = p_claim_id;
  if not found or retrace_private.claim_conflict(claim_row.item_id) then
    raise exception 'Claim evidence unavailable' using errcode = '42501';
  end if;
  if not retrace_private.valid_evidence_path(claim_row.evidence_path, claim_row.claimant_id) then
    raise exception 'Claim evidence unavailable' using errcode = '42501';
  end if;
  return claim_row.evidence_path;
end;
$$;

create or replace function retrace_private.can_read_evidence(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  -- Administrators must use the authenticated evidence proxy. Granting Storage
  -- SELECT to admins would also let them mint long-lived signed URLs before
  -- submitting a competing claim, bypassing later conflict checks.
  select auth.uid() is not null and retrace_private.valid_evidence_path(p_path, auth.uid());
$$;
-- Remove legacy application policies (unknown policies must be reviewed first).
do $$ declare policy_row record; begin
  for policy_row in select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('items', 'claims', 'item_events', 'university_identities')
  loop execute format('drop policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename); end loop;
end $$;
alter table public.items enable row level security;
alter table public.claims enable row level security;
alter table public.item_events enable row level security;
alter table public.university_identities enable row level security;
alter table retrace_private.identity_audit enable row level security;

create policy "Public item listings" on public.items for select to anon, authenticated
using (status = 'lost' or custody_status in ('pending_turnover', 'in_custody', 'claimed'));
create policy "Own report insertion" on public.items for insert to authenticated with check (reported_by = auth.uid());
create policy "Admin report deletion" on public.items for delete to authenticated using (retrace_private.is_admin());
create policy "Own and nonconflicted admin claims" on public.claims for select to authenticated using (
  claimant_id = auth.uid() or (retrace_private.is_admin() and not retrace_private.claim_conflict(item_id))
);
create policy "Own and nonconflicted admin events" on public.item_events for select to authenticated using (
  (actor_id = auth.uid() or exists (select 1 from public.claims c where c.id = claim_id and c.claimant_id = auth.uid())
   or retrace_private.is_admin())
  and (not retrace_private.is_admin() or not retrace_private.claim_conflict(item_id)
       or exists (select 1 from public.claims c where c.id = claim_id and c.claimant_id = auth.uid()))
);
create policy "Read trusted identity" on public.university_identities for select to authenticated
using (user_id = auth.uid() or retrace_private.is_admin());

-- Revoke table AND existing column grants, including historical grants.
revoke all on public.items, public.claims, public.item_events, public.university_identities from public, anon, authenticated;
revoke all on public.public_item_details from public, anon, authenticated;
revoke all on retrace_private.identity_audit from public, anon, authenticated, service_role;
-- Service-role application clients need data access, not legacy DDL/maintenance
-- grants. Trusted identity changes stay in the authenticated provisioning RPC.
revoke truncate, references, trigger, maintain on public.items, public.claims,
  public.item_events, public.public_item_details from service_role;
revoke all on public.university_identities from service_role;
-- Preserve legacy membership rows, helper, and CRUD grants. These non-CRUD
-- privileges are not needed by the helper's membership SELECT or application.
do $$ begin
  if to_regclass('public.admins') is not null then
    execute 'revoke truncate, references, trigger, maintain on public.admins from public, anon, authenticated, service_role';
  end if;
end $$;
do $$ declare col record; begin
  for col in select table_name, column_name from information_schema.columns where table_schema = 'public'
    and table_name in ('items', 'claims', 'item_events', 'university_identities', 'public_item_details')
  loop execute format('revoke all (%I) on public.%I from public, anon, authenticated', col.column_name, col.table_name); end loop;
end $$;
grant usage on schema public to anon, authenticated;
grant select (id, name, status, category, place, detail_place, date, time, image, hero_image,
  description, collection_point, hours, created_at, custody_status, turnover_confirmed_at, claimed_at)
on public.items to anon, authenticated;
grant select on public.public_item_details to anon, authenticated;
grant insert (id, name, status, category, place, detail_place, date, time, image, hero_image,
  description, collection_point, hours, reported_by, custody_status) on public.items to authenticated;
grant delete on public.items to authenticated;
grant select on public.claims, public.item_events to authenticated;
grant select(user_id, student_id, verified_at) on public.university_identities to authenticated;
grant select, insert, update, delete on public.items, public.claims to service_role;
grant select on public.item_events to service_role;

-- Existing bucket contents are retained; limits govern future uploads.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', true, 5242880, array['image/jpeg', 'image/png']),
       ('claim-evidence', 'claim-evidence', false, 5242880, array['image/jpeg', 'image/png'])
on conflict(id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Students can upload claim evidence" on storage.objects;
drop policy if exists "Students can view their own claim evidence" on storage.objects;
create policy "Evidence read" on storage.objects for select to authenticated
using (bucket_id = 'claim-evidence' and retrace_private.can_read_evidence(name));
create policy "Evidence upload" on storage.objects for insert to authenticated
with check (bucket_id = 'claim-evidence' and retrace_private.valid_evidence_path(name, auth.uid()));
-- Restrictive guards also constrain any pre-existing permissive storage policies.
create policy "Evidence read guard" on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'claim-evidence' or retrace_private.can_read_evidence(name));
create policy "Evidence upload guard" on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'claim-evidence' or retrace_private.valid_evidence_path(name, auth.uid()));
-- Anonymous policies must not reference helpers they cannot execute. Keep photo
-- access working while denying anonymous evidence reads/uploads inline.
create policy "Anonymous evidence read guard" on storage.objects as restrictive for select to anon
using (bucket_id <> 'claim-evidence');
create policy "Anonymous evidence upload guard" on storage.objects as restrictive for insert to anon
with check (bucket_id <> 'claim-evidence');
create policy "Evidence immutable guard" on storage.objects as restrictive for update to anon, authenticated
using (bucket_id <> 'claim-evidence') with check (bucket_id <> 'claim-evidence');
-- No browser DELETE for evidence: avoiding deletion/submission races is preferable
-- to allowing orphan cleanup to remove a concurrently attached image.
create policy "Evidence retention guard" on storage.objects as restrictive for delete to anon, authenticated
using (bucket_id <> 'claim-evidence');
drop policy if exists "Anyone can view item photos" on storage.objects;
create policy "Anyone can view item photos" on storage.objects for select to anon, authenticated using (bucket_id = 'item-photos');
drop policy if exists "Users can upload item photos" on storage.objects;
create policy "Users can upload item photos" on storage.objects for insert to authenticated
with check (bucket_id = 'item-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.get_notifications()
returns table(id text, title text, body text, href text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.title, n.body, n.href, n.created_at from (
    select 'claim-' || c.id::text as id,
      case when c.released_at is not null then 'Item released' when c.status = 'approved' then 'Claim approved'
           when c.status = 'rejected' then 'Claim not approved' else 'Claim submitted' end as title,
      case when c.released_at is not null then i.name || ' was released to you.'
           when c.status = 'approved' then 'Collect ' || i.name || ' at ' || c.collection_point || '. Bring your university ID.'
           when c.status = 'rejected' then coalesce(c.review_note, 'Your claim was not approved.')
           when i.custody_status = 'pending_turnover' then 'Your claim awaits office turnover before approval.'
           else 'Your ownership claim is awaiting review.' end as body,
      '/claims'::text as href, coalesce(c.released_at, c.reviewed_at, c.created_at) as created_at
    from public.claims c join public.items i on i.id = c.item_id where c.claimant_id = auth.uid()
    union all
    select 'report-' || i.id, 'Report updated',
      case i.custody_status when 'claimed' then i.name || ' has been released.' when 'in_custody' then i.name || ' is now in office custody.'
           else i.name || ' is awaiting office turnover.' end,
      '/items/' || i.id, coalesce(i.claimed_at, i.turnover_confirmed_at, i.created_at)
    from public.items i where i.reported_by = auth.uid() and i.status = 'found'
    union all
    select 'custody-' || c.id::text, 'Office custody confirmed', i.name || ' is now in office custody.', '/claims', i.turnover_confirmed_at
    from public.claims c join public.items i on i.id = c.item_id
    where c.claimant_id = auth.uid() and c.status = 'pending_review' and i.custody_status = 'in_custody'
    union all
    select 'turnover-' || i.id, 'Found item awaiting turnover', i.name || ' awaits office receipt.', '/admin', i.created_at
    from public.items i where retrace_private.is_admin() and i.custody_status = 'pending_turnover'
    union all
    select 'operation-' || c.id::text,
      case when c.status = 'approved' then 'Approved item awaiting release' else 'Ownership claim needs review' end,
      i.name || ' requires staff attention.', '/admin', coalesce(c.reviewed_at, c.created_at)
    from public.claims c join public.items i on i.id = c.item_id where retrace_private.is_admin()
      and not retrace_private.claim_conflict(c.item_id) and c.status in ('pending_review', 'approved') and c.released_at is null
  ) n where auth.uid() is not null order by n.created_at desc, n.id limit 25;
$$;

-- Explicit ACLs: granting authenticated alone does not remove PUBLIC execution.
revoke all on all functions in schema retrace_private from public, anon, authenticated;
grant execute on function retrace_private.is_admin(), retrace_private.claim_conflict(text),
  retrace_private.valid_evidence_path(text, uuid), retrace_private.can_read_evidence(text) to authenticated;
revoke all on function public.submit_claim(text, text, date, text, text, text),
  public.admin_confirm_turnover(text), public.admin_review_claim(uuid, text, text, text),
  public.admin_release_claim(uuid, text), public.admin_set_university_identity(uuid, text, text),
  public.admin_get_items(), public.admin_get_claim_evidence_path(uuid), public.get_my_items(),
  public.get_notifications(), public.record_claim_submission() from public, anon, authenticated;
grant execute on function public.submit_claim(text, text, date, text, text, text),
  public.admin_confirm_turnover(text), public.admin_review_claim(uuid, text, text, text),
  public.admin_release_claim(uuid, text), public.admin_set_university_identity(uuid, text, text),
  public.admin_get_items(), public.admin_get_claim_evidence_path(uuid), public.get_my_items(), public.get_notifications() to authenticated;
