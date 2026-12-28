-- Read-only postcheck for SQL131, the project you are on: the precheck's question again.
-- After: asks_per_row 0, names empty, and policies and meaning as the precheck gave them on this project.
-- After the rollback: exact as the precheck gave it too.
-- No backslash or asterisk, so it survives copy and paste from chat.

with written as (
  select c.relname || ' / ' || p.polname as name, p.polcmd::text || p.polpermissive::text
      || coalesce((select string_agg(coalesce(r.rolname, 'public'), ',' order by r.rolname) from unnest(p.polroles) o left join pg_roles r on r.oid = o), '') as whom,
    replace(concat(pg_get_expr(p.polqual, p.polrelid), ' ~ ', pg_get_expr(p.polwithcheck, p.polrelid)), 'public.', '') as says
  from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
), p as (
  select name, whom, says, replace(replace(replace(says, '( SELECT auth.uid() AS uid)', 'auth.uid()'), '( SELECT is_admin() AS is_admin)', 'is_admin()'), '( SELECT is_organizer() AS is_organizer)', 'is_organizer()') as means,
    -- (select f(auth.uid())) asks once as well.
    regexp_replace(says, 'SELECT [a-z_.]+[(](auth[.]uid[(][)])?', '', 'g') ~ '(^|[^a-z_.])(auth[.]uid|is_admin|is_organizer)[(][)]' as per_row
  from written
)
select count(1) as policies, count(1) filter (where per_row) as asks_per_row,
       left(md5(string_agg(name || whom || means, '/' order by name)), 8) as meaning,
       left(md5(string_agg(name || whom || says, '/' order by name)), 8) as exact,
       string_agg(name, ', ' order by name) filter (where per_row) as names
from p;
