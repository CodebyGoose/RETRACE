-- PRE-MERGE CHECK ONLY. One read-only SELECT and one JSON row; no records or secrets.
-- Run as the Dashboard SQL Editor postgres role. Handles an absent history table.
with state as (
 select to_regclass('supabase_migrations.schema_migrations') is not null as history_exists
)
select jsonb_build_object(
 'history_table_exists',history_exists,
 'versions',case when history_exists then
   ((xpath('/table/row/versions/text()',query_to_xml(
     $query$select coalesce(jsonb_agg(version order by version),'[]'::jsonb)::text as versions
       from supabase_migrations.schema_migrations$query$,false,false,'')))[1]::text)::jsonb
   else '[]'::jsonb end,
 'candidate_private_schema_exists',to_regnamespace('retrace_private') is not null,
 'candidate_identity_table_exists',to_regclass('public.university_identities') is not null,
 'candidate_submit_claim_exists',to_regprocedure('public.submit_claim(text,text,date,text,text,text)') is not null
) as migration_history from state;
