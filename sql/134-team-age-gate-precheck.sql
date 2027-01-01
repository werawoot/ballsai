-- Read-only precheck for SQL134, the project you are on.
-- Before: needs_ok true, member_index true, links_index true, gate_ready false. The last three counts are for information: members who stay
-- members without being asked, and open requests a coach cannot accept until the athlete has what is missing.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (to_regclass('public.team_members') is not null and to_regclass('public.guardian_links') is not null
        and to_regclass('public.team_join_requests') is not null and to_regprocedure('public.training_today()') is not null
        and exists (select 1 from pg_attribute where attrelid = 'public.teams'::regclass and attname = 'source_team_id' and not attisdropped)) as needs_ok,
       exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
               where i.indrelid = 'public.team_members'::regclass and a.attname in ('team_id', 'athlete_id')) as member_index,
       exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
               where i.indrelid = 'public.guardian_links'::regclass and a.attname = 'athlete_id') as links_index,
       (to_regprocedure('public.team_age_gate()') is not null) as gate_ready,
       (select count(1) from public.team_members m join public.athlete_profiles p on p.user_id = m.athlete_id
        where m.status = 'accepted' and p.birth_date is null) as members_without_birth_date,
       (select count(1) from public.team_members m join public.athlete_profiles p on p.user_id = m.athlete_id
        where m.status = 'accepted' and p.birth_date > (current_date - interval '11 years')::date) as members_under_11,
       (select count(1) from public.team_join_requests r join public.athlete_profiles p on p.user_id = r.athlete_id
        where r.status = 'pending' and p.birth_date is null) as requests_without_birth_date;
