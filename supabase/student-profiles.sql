begin;

create temporary table student_profiles (
  email text not null check (lower(trim(email)) like '%@ua.edu.ph'),
  student_id text not null unique check (length(trim(student_id)) > 0),
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  department text not null check (department in (
    'BS Computer Engineering',
    'BS Information Technology',
    'BS Nursing',
    'BS Accountancy',
    'AB Communication',
    'BS Education'
  ))
) on commit drop;

create unique index student_profiles_email_idx
on student_profiles (lower(trim(email)));

-- Replace this row with each student's details. Create their Auth user and temporary
-- password under Authentication > Users before running this script.
insert into student_profiles (email, student_id, first_name, last_name, department)
values ('replace-me@example.invalid', 'REPLACE-STUDENT-ID', 'First', 'Last', 'BS Computer Engineering');

do $$
declare
  unmatched_emails text;
begin
  select string_agg(profile.email, ', ')
  into unmatched_emails
  from student_profiles profile
  left join auth.users auth_user on lower(auth_user.email) = lower(trim(profile.email))
  where auth_user.id is null;

  if unmatched_emails is not null then
    raise exception 'Create these users under Authentication > Users first: %', unmatched_emails;
  end if;
end
$$;

update auth.users auth_user
set raw_user_meta_data = coalesce(auth_user.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
  'student_id', trim(profile.student_id),
  'first_name', trim(profile.first_name),
  'last_name', trim(profile.last_name),
  'department', profile.department,
  'must_change_password', true
)
from student_profiles profile
where lower(auth_user.email) = lower(trim(profile.email))
returning auth_user.id, auth_user.email;

commit;
