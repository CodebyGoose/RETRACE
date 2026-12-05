-- READ ONLY source export. psql -At output is a PRIVATE restore-review SQL file.
-- Contains only policy/trigger definitions, never application rows or credentials.
-- Restore only on an approved NEW recovery target after reviewing managed-schema
-- compatibility. No ownership/grant bypass; duplicate target objects fail closed.
with definitions as (
 select 'policy:'||schemaname||'.'||tablename||':'||policyname as sort_key,
  format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',
   policyname,schemaname,tablename,permissive,cmd,
   (select string_agg(case when r::text='public' then 'PUBLIC' else quote_ident(r::text) end,', ' order by r::text) from unnest(roles) r),
   case when qual is null then '' else ' USING ('||qual||')' end,
   case when with_check is null then '' else ' WITH CHECK ('||with_check||')' end) as ddl
 from pg_policies where schemaname in ('auth','storage')
 union all
 select 'trigger:'||n.nspname||'.'||c.relname||':'||t.tgname, pg_get_triggerdef(t.oid,true)||';'
 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
 join pg_proc p on p.oid=t.tgfoid join pg_namespace f on f.oid=p.pronamespace
 where not t.tgisinternal and n.nspname in ('auth','storage') and f.nspname not in ('auth','storage','pg_catalog')
)
select coalesce(string_agg(ddl,E'\n' order by sort_key),'-- No managed-schema policies/application triggers.') from definitions;
