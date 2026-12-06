-- TRUSTED OPERATOR TEMPLATE, AFTER approved migration. Existing accounts only.
-- Make a PRIVATE copy under .release-private before adding independently verified
-- roster rows. This template deliberately fails with its empty roster. Never use
-- editable user_metadata IDs, update Auth roles, or return personal row contents.
begin;
create temporary table verified_roster (
 user_id uuid primary key,
 student_id text not null check(length(btrim(student_id)) between 1 and 64 and student_id !~ '[[:cntrl:]]'),
 verification_reference text not null check(length(btrim(verification_reference)) between 1 and 200 and verification_reference ~ '[^[:space:]]')
) on commit drop;
-- PRIVATE COPY ONLY: insert approved registrar-verified rows here, or load the
-- private CSV with psql's \copy verified_roster from '<private-path>' csv header.
-- CSV header: user_id,student_id,verification_reference. No actual rows in Git.
do $$ begin
 if not exists(select 1 from verified_roster) then raise exception 'Verified roster is empty; no identity records changed'; end if;
 if exists(select upper(btrim(student_id)) from verified_roster group by upper(btrim(student_id)) having count(*)>1) then raise exception 'Roster contains duplicate normalized identities'; end if;
 if exists(select 1 from verified_roster r left join auth.users u on u.id=r.user_id where u.id is null) then raise exception 'Roster references an unavailable Auth account'; end if;
 if exists(select 1 from verified_roster r join public.university_identities i on i.student_id=upper(btrim(r.student_id)) and i.user_id<>r.user_id) then raise exception 'A verified identity is already assigned to another account'; end if;
 if exists(select 1 from verified_roster r join public.university_identities i on i.user_id=r.user_id where i.student_id<>upper(btrim(r.student_id))) then raise exception 'Existing identity differs; use individually reviewed correction, not batch overwrite'; end if;
end $$;
-- Re-running an identical mapping preserves the verification version/audit record.
-- A null verifier identifies trusted SQL-operator provisioning; the audit trigger
-- supplies the real timestamp/version. A different administrator may instead use
-- admin_set_university_identity through an authenticated operator client.
insert into public.university_identities(user_id,student_id,verified_by,verification_reference)
select user_id,upper(btrim(student_id)),null,btrim(verification_reference) from verified_roster
on conflict(user_id) do nothing;
select count(*) as verified_roster_rows from verified_roster;
commit;
