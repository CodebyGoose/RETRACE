-- ISOLATED TEST DATABASE ONLY. Production-shaped pre-migration schema.
-- Function/policy definitions come from reviewed Q7/Q8 exports; no user rows,
-- credentials, evidence contents, or real university IDs are included.
alter table public.items add constraint items_custody_status_check check ((status='found' and custody_status in ('pending_turnover','in_custody','claimed')) or (status='lost' and custody_status is null));
create table public.admins(user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now());
alter table public.admins enable row level security;
create or replace view public.public_item_details with (security_invoker=true) as
select id,name,status,category,place,detail_place,date,time,image,hero_image,
  description,collection_point,hours,created_at,custody_status,turnover_confirmed_at,claimed_at
from public.items where status='lost' or custody_status in ('pending_turnover','in_custody','claimed');
CREATE OR REPLACE FUNCTION public.admin_confirm_turnover(p_item_id text)
 RETURNS items
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  updated_item public.items;
begin
  if (auth.jwt() -> 'app_metadata' ->> 'role') <> 'admin' then
    raise exception 'Admin access required';
  end if;

  update public.items
  set custody_status = 'in_custody',
      turnover_confirmed_at = now(),
      turnover_confirmed_by = auth.uid()
  where id = p_item_id
    and status = 'found'
    and custody_status = 'pending_turnover'
  returning * into updated_item;

  if updated_item.id is null then
    raise exception 'This found item is not awaiting turnover';
  end if;

  insert into public.item_events (item_id, action, actor_id)
  values (p_item_id, 'turnover_confirmed', auth.uid());
  return updated_item;
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_release_claim(p_claim_id uuid, p_verified_student_id text)
 RETURNS claims
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  current_claim public.claims;
  current_item public.items;
  claimant_student_id text;
  updated_claim public.claims;
begin
  if (auth.jwt() -> 'app_metadata' ->> 'role') <> 'admin' then
    raise exception 'Admin access required';
  end if;

  select * into current_claim from public.claims where id = p_claim_id for update;
  if current_claim.id is null or current_claim.status <> 'approved' or current_claim.released_at is not null then
    raise exception 'This claim is not available for release';
  end if;

  select * into current_item from public.items where id = current_claim.item_id for update;
  if current_item.custody_status <> 'in_custody' or current_item.claimed_at is not null then
    raise exception 'This item has already been released or is not in custody';
  end if;

  select raw_user_meta_data ->> 'student_id' into claimant_student_id
  from auth.users
  where id = current_claim.claimant_id;
  if claimant_student_id is null or claimant_student_id <> trim(p_verified_student_id) then
    raise exception 'The school ID does not match the claimant';
  end if;

  update public.claims
  set released_at = now(), released_by = auth.uid()
  where id = p_claim_id
  returning * into updated_claim;

  update public.items
  set custody_status = 'claimed',
      claimed_at = now(),
      claimed_by = current_claim.claimant_id
  where id = current_claim.item_id;

  insert into public.item_events (item_id, claim_id, action, actor_id)
  values (current_claim.item_id, p_claim_id, 'item_released', auth.uid());
  return updated_claim;
end;
$function$;
CREATE OR REPLACE FUNCTION public.admin_review_claim(p_claim_id uuid, p_decision text, p_review_note text DEFAULT NULL::text, p_collection_point text DEFAULT NULL::text)
 RETURNS claims
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  current_claim public.claims;
  updated_claim public.claims;
begin
  if (auth.jwt() -> 'app_metadata' ->> 'role') <> 'admin' then
    raise exception 'Admin access required';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid claim decision';
  end if;

  select * into current_claim
  from public.claims
  where id = p_claim_id
  for update;

  if current_claim.id is null or current_claim.status <> 'pending_review' then
    raise exception 'This claim is no longer pending review';
  end if;
  if current_claim.claimant_id = auth.uid() then
    raise exception 'An admin cannot approve their own claim';
  end if;
  if p_decision = 'approved' and not exists (
    select 1 from public.items
    where id = current_claim.item_id and custody_status = 'in_custody'
  ) then
    raise exception 'This item is no longer available for approval';
  end if;
  if p_decision = 'approved' and exists (
    select 1 from public.claims
    where item_id = current_claim.item_id and status = 'approved' and id <> p_claim_id
  ) then
    raise exception 'Another claim is already approved for this item';
  end if;

  update public.claims
  set status = p_decision,
      review_note = nullif(trim(p_review_note), ''),
      collection_point = case when p_decision = 'approved' then nullif(trim(p_collection_point), '') else null end,
      reviewed_at = now(),
      reviewed_by = auth.uid()
  where id = p_claim_id
  returning * into updated_claim;

  insert into public.item_events (item_id, claim_id, action, actor_id, metadata)
  values (
    current_claim.item_id,
    p_claim_id,
    case when p_decision = 'approved' then 'claim_approved' else 'claim_rejected' end,
    auth.uid(),
    jsonb_build_object('review_note', updated_claim.review_note)
  );
  return updated_claim;
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_my_items()
 RETURNS SETOF items
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select * from public.items where reported_by = auth.uid() order by date desc, created_at desc;
$function$;
CREATE OR REPLACE FUNCTION public.get_notifications()
 RETURNS TABLE(id text, title text, body text, href text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' then
    return query
      select
        'turnover-' || i.id,
        'Found item awaiting turnover',
        i.name || ' is waiting for office receipt confirmation.',
        '/admin',
        i.created_at
      from public.items i
      where i.status = 'found' and i.custody_status = 'pending_turnover'
      union all
      select
        'claim-review-' || c.id::text,
        'Ownership claim needs review',
        'A student submitted a claim for ' || i.name || '.',
        '/admin',
        c.created_at
      from public.claims c
      join public.items i on i.id = c.item_id
      where c.status = 'pending_review'
      union all
      select
        'claim-release-' || c.id::text,
        'Approved item awaiting release',
        i.name || ' is approved and waiting for collection.',
        '/admin',
        c.reviewed_at
      from public.claims c
      join public.items i on i.id = c.item_id
      where c.status = 'approved' and c.released_at is null
      order by 5 desc
      limit 25;
  else
    return query
      select
        'claim-' || c.id::text,
        case c.status
          when 'approved' then 'Claim approved'
          when 'rejected' then 'Claim not approved'
          else 'Claim is under review'
        end,
        case c.status
          when 'approved' then 'Your claim for ' || i.name || ' was approved.'
          when 'rejected' then 'Your claim for ' || i.name || ' was not approved.'
          else 'Your claim for ' || i.name || ' is being reviewed.'
        end,
        '/claims',
        coalesce(c.reviewed_at, c.created_at)
      from public.claims c
      join public.items i on i.id = c.item_id
      where c.claimant_id = auth.uid()
      union all
      select
        'report-' || i.id,
        'Report updated',
        case i.custody_status
          when 'in_custody' then i.name || ' is now in office custody.'
          when 'claimed' then i.name || ' has been recorded as claimed.'
          else i.name || ' is waiting for office turnover.'
        end,
        '/items/' || i.id,
        coalesce(i.turnover_confirmed_at, i.claimed_at, i.created_at)
      from public.items i
      where i.reported_by = auth.uid()
        and i.status = 'found'
      order by 5 desc
      limit 25;
  end if;
end;
$function$;
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.admins where user_id = auth.uid()
  );
$function$;
CREATE OR REPLACE FUNCTION public.record_claim_submission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.item_events (item_id, claim_id, action, actor_id)
  values (new.item_id, new.id, 'claim_submitted', new.claimant_id);
  return new;
end;
$function$;
create trigger claims_submission_event after insert on public.claims
for each row execute function public.record_claim_submission();
create policy "Admins can view admins" on public.admins as PERMISSIVE for SELECT to authenticated using ((user_id = auth.uid()));
create policy "Students can submit claims" on public.claims as PERMISSIVE for INSERT to authenticated with check (((claimant_id = auth.uid()) AND (status = 'pending_review'::text) AND (EXISTS ( SELECT 1
   FROM public_item_details
  WHERE ((public_item_details.id = claims.item_id) AND (public_item_details.status = 'found'::text) AND (public_item_details.custody_status = 'in_custody'::text))))));
create policy "Students can view their own claims" on public.claims as PERMISSIVE for SELECT to authenticated using ((claimant_id = auth.uid()));
create policy "Students can view their own events" on public.item_events as PERMISSIVE for SELECT to authenticated using (((actor_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM claims
  WHERE ((claims.id = item_events.claim_id) AND (claims.claimant_id = auth.uid()))))));
create policy "Admins can delete items" on public.items as PERMISSIVE for DELETE to authenticated using (is_admin());
create policy "Admins can manage items" on public.items as PERMISSIVE for ALL to authenticated using ((((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text)) with check ((((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text));
create policy "Anyone can view public item details" on public.items as PERMISSIVE for SELECT to anon, authenticated using (((status = 'lost'::text) OR (custody_status = ANY (ARRAY['pending_turnover'::text, 'in_custody'::text, 'claimed'::text]))));
create policy "Authenticated users can create items" on public.items as PERMISSIVE for INSERT to authenticated with check ((reported_by = auth.uid()));
create policy "Anyone can view item photos" on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'item-photos'::text));
create policy "Students can upload claim evidence" on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'claim-evidence'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Students can view their own claim evidence" on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'claim-evidence'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Users can upload item photos" on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'item-photos'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
grant select(id,name,status,category,place,detail_place,date,time,image,hero_image,description,
  collection_point,hours,created_at,custody_status,turnover_confirmed_at,claimed_at) on public.items to anon,authenticated;
grant select on public.public_item_details to anon,authenticated;
grant insert,delete on public.items to authenticated;
grant select,insert on public.claims to authenticated;
grant select on public.item_events to authenticated;
grant select,insert,update,delete on public.items,public.claims to service_role;
grant select on public.item_events to service_role;
grant execute on function public.admin_confirm_turnover(text),public.admin_review_claim(uuid,text,text,text),
  public.admin_release_claim(uuid,text),public.get_my_items(),public.get_notifications() to public,authenticated;
grant execute on function public.is_admin() to anon,authenticated;
