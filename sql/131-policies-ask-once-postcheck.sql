-- Read-only postcheck for SQL131, the project you are on: the precheck's question again.
-- After: asks_per_row 0, names empty, and policies and meaning as the precheck gave them on this project.
-- After the rollback: exact as the precheck gave it too.
-- No asterisk, so it survives copy and paste from chat.

with p as (
  select c.relname || ' / ' || p.polname as name, p.polcmd::text || p.polpermissive::text
      || coalesce((select string_agg(coalesce(r.rolname, 'public'), ',' order by r.rolname) from unnest(p.polroles) o left join pg_roles r on r.oid = o), '') as whom,
    concat(pg_get_expr(p.polqual, p.polrelid), ' ~ ', pg_get_expr(p.polwithcheck, p.polrelid)) as says
  from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'public'::regnamespace
)
select count(1) as policies,
       count(1) filter (where says ~ '(?<!SELECT )(?<!SELECT public\.)(auth\.uid|is_admin|is_organizer)\(\)') as asks_per_row,
       left(md5(string_agg(name || whom || regexp_replace(says, '\( SELECT (auth\.uid|(public\.)?is_admin|(public\.)?is_organizer)\(\) AS [a-z_]+\)', '\1()', 'g'), '/' order by name)), 8) as meaning,
       left(md5(string_agg(name || whom || says, '/' order by name)), 8) as exact,
       string_agg(name, ', ' order by name) filter (where says ~ '(?<!SELECT )(?<!SELECT public\.)(auth\.uid|is_admin|is_organizer)\(\)') as names
from p;
