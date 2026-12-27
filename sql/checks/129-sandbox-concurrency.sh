#!/bin/sh
# Sandbox only for SQL129, as postgres, on the throwaway database of sql/checks/129-sandbox-base.sql (name starts with d1).
# Taps at the same moment and runs at the same moment: one row, one phone, and nobody reminded twice.
#   sh sql/checks/129-sandbox-concurrency.sh d129
set -eu
db=$1; case $db in d1*) ;; *) echo 'sandbox only'; exit 2 ;; esac
q() { psql -qAt -v ON_ERROR_STOP=1 -d "$db" "$@"; }
q <<'SQL'
truncate net.sent, net._http_response, public.push_requests, public.push_sender, public.push_days, auth.users cascade;
-- Any time of day will do: the functions as applied, at five in the afternoon.
do $$ declare f regprocedure; begin
  foreach f in array array['public.training_today()', 'public.save_training_reminder(uuid,time,text)', 'public.send_training_reminders()', 'public.collect_push_answers()']::regprocedure[] loop
    execute replace(pg_get_functiondef(f), 'now()', '''2027-01-04 17:00+07''::timestamptz');
  end loop; end $$;
insert into auth.users (id) select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 5000) n;
insert into public.profiles (id) select id from auth.users;
insert into public.athlete_profiles select id, '2010-01-01' from auth.users;
alter table public.training_enrollments disable trigger training_enrollments_limit;
insert into public.training_enrollments (athlete_id, program_id, weekdays, start_date) select id, 'u10-foundation-01', array[0]::smallint[], '2027-01-04' from auth.users;
alter table public.training_enrollments enable trigger training_enrollments_limit;
insert into public.push_devices select 'https://fcm.googleapis.com/fcm/send/' || id, id from auth.users;
insert into public.training_reminders (user_id, athlete_id) select id, id from auth.users;
insert into public.push_sender (site_url, public_key, passes, passes_at) values ('https://example.test', 'P', '{}', '2027-01-04 16:00+07');
SQL
me=00000000-0000-4000-8000-000000000001
for n in 1 2 3 4 5 6 7 8 9 10; do
  q -c "select set_config('request.jwt.claim.sub', '$me', false); select public.save_training_reminder('$me', '17:30', 'https://fcm.googleapis.com/fcm/send/same')" >/dev/null &
done
for n in 1 2 3 4 5 6 7 8; do q -c 'select public.send_training_reminders()' >/dev/null & done
wait
q -c "select 'one row after ten taps', count(*) = 1 from public.training_reminders where user_id = '$me'"
q -c "select 'one new phone after ten taps', count(*) = 1 from public.push_devices where user_id = '$me' and endpoint like '%/same'"
q -c "select 'eight runs, nobody twice', count(*) = count(distinct e) and count(distinct e) between 4999 and 5001 from net.sent, jsonb_array_elements_text(body -> 'endpoints') e"
