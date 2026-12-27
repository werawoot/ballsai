-- Sandbox only for SQL129; see 129-sandbox-base.sql. Rolls back. Every row true.
\set ON_ERROR_STOP 1
do $$ begin if current_database() not like 'd1%' then raise exception 'sandbox only: run in a throwaway local database'; end if; end $$;
begin;
create temp table result (check_name text, ok boolean);
grant all on result to anon, authenticated;

-- A clock the test can move: the functions as applied, with now() read from it.
create function public.clock() returns timestamptz language sql stable as $$ select current_setting('test.now')::timestamptz $$;
do $$ declare f regprocedure; begin
  foreach f in array array['public.training_today()', 'public.save_training_reminder(uuid,time,text)', 'public.send_training_reminders()', 'public.collect_push_answers()']::regprocedure[] loop
    execute replace(replace(pg_get_functiondef(f), 'now()', 'public.clock()'), 'public.public.', 'public.');
  end loop;
end $$;
alter table public.push_requests alter column created_at set default public.clock();
alter table public.push_devices alter column created_at set default public.clock();
create function public.at(p text) returns void language sql as $$ select set_config('test.now', p || '+07', true) $$;
create function public.be(n integer) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when n is null then '' else '00000000-0000-4000-8000-00000012900' || n end, true) $$;
create function public.u(n integer) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000012900' || n)::uuid $$;
-- The site's answer to everything still waiting.
create function public.answer(p_gone jsonb default '[]', p_failed jsonb default '[]') returns void language sql as $$
  insert into net._http_response select q.request_id, 200, case when cardinality(q.endpoints) = 0
    then '{"publicKey":"PUB","passes":{"https://fcm.googleapis.com":"t"},"sent":0,"gone":[],"failed":[]}'
    else jsonb_build_object('publicKey', 'PUB', 'gone', p_gone, 'failed', p_failed)::text end
  from public.push_requests q where not exists (select 1 from net._http_response a where a.id = q.request_id) $$;
-- Some minutes of a day: a run asks for new passes when they are old, the site answers, the next run sends.
create function public.minutes() returns integer language plpgsql as $$ declare n integer; begin
  n := public.send_training_reminders(); perform public.answer(); n := n + public.send_training_reminders(); perform public.answer(); return n; end $$;
create function public.batches() returns bigint language sql as $$ select count(*) from net.sent where jsonb_array_length(body -> 'endpoints') > 0 $$;

-- 1 an athlete of 14; 2 a child of 9 with guardian 3; 4 a child of 9 alone; 5 an athlete without a birth date; 6 a stranger.
select public.at('2027-01-04 12:00');  -- a Monday
insert into auth.users (id) select public.u(n) from generate_series(1, 6) n;
insert into public.profiles (id) select public.u(n) from generate_series(1, 6) n;
insert into public.athlete_profiles values (public.u(1), '2012-06-01'), (public.u(2), '2017-06-01'), (public.u(4), '2017-06-01'), (public.u(5), null);
insert into public.guardian_links (guardian_id, athlete_id, status, consent_at) values (public.u(3), public.u(2), 'accepted', now()), (public.u(3), public.u(1), 'accepted', now()), (public.u(3), public.u(4), 'pending', now());
insert into public.training_enrollments (athlete_id, program_id, weekdays, start_date) values
  (public.u(1), 'u10-foundation-01', array[0, 2]::smallint[], '2027-01-04'), (public.u(2), 'u10-foundation-01', array[0, 2]::smallint[], '2027-01-04');

-- Who may turn it on.
set local role authenticated;
select public.be(1);
insert into result select 'not_offered_before_the_sender_is_ready', public.my_training_reminder(public.u(1)) = '{"role":"self","key":null,"at":null,"guarded":false,"since":null,"paused":false}';
select public.be(2);
insert into result select 'under_11_waits_for_a_guardian', public.my_training_reminder(public.u(2)) ->> 'role' = 'guardian_first';
select public.be(3);
insert into result select 'guardian_of_a_child_only', public.my_training_reminder(public.u(2)) ->> 'role' = 'guardian' and public.my_training_reminder(public.u(1)) ->> 'role' = 'none' and public.my_training_reminder(public.u(4)) ->> 'role' = 'none';
create function pg_temp.refused(p_me integer, p_for integer, p_at time, p_endpoint text) returns boolean language plpgsql as $$ begin
  perform public.be(p_me); perform public.save_training_reminder(public.u(p_for), p_at, p_endpoint); return false;
exception when insufficient_privilege or check_violation then return true; end $$;
insert into result select 'refused_' || label, pg_temp.refused(me, whose, at_, ends) from (values
  ('the_child_itself', 2, 2, '17:00'::time, 'https://fcm.googleapis.com/fcm/send/x'), ('a_stranger', 6, 1, '17:00', 'https://fcm.googleapis.com/fcm/send/x'),
  ('no_birth_date', 5, 5, '17:00', 'https://fcm.googleapis.com/fcm/send/x'), ('signed_out', null, 1, '17:00', 'https://fcm.googleapis.com/fcm/send/x'),
  ('at_night', 1, 1, '20:00', null), ('before_seven', 1, 1, '06:30', null), ('odd_minute', 1, 1, '17:05', null),
  ('our_own_server', 1, 1, '17:00', 'https://localhost/x'), ('a_look_alike', 1, 1, '17:00', 'https://evil.com/fcm.googleapis.com/x'),
  ('another_ending', 1, 1, '17:00', 'https://push.apple.com.evil.com/x'), ('plain_http', 1, 1, '17:00', 'http://fcm.googleapis.com/x')) v(label, me, whose, at_, ends);
do $$ begin perform 1 from public.push_devices; insert into result values ('no_table_can_be_read', false);
exception when insufficient_privilege then insert into result values ('no_table_can_be_read', true); end $$;
do $$ begin perform public.send_training_reminders(); insert into result values ('nobody_can_start_a_round', false);
exception when insufficient_privilege then insert into result values ('nobody_can_start_a_round', true); end $$;

select public.be(1); select public.save_training_reminder(public.u(1), '17:00', 'https://fcm.googleapis.com/fcm/send/one');
select public.be(1); select public.save_training_reminder(public.u(1), '17:00', 'https://fcm.googleapis.com/fcm/send/one');
select public.be(3); select public.save_training_reminder(public.u(2), '17:00', 'https://web.push.apple.com/three');
insert into result select 'apple_mozilla_windows_accepted', public.save_training_reminder(public.u(2), '17:00', e) is not null from unnest(array['https://updates.push.services.mozilla.com/wpush/v2/m', 'https://sg2p.notify.windows.com/w/?token=a%2f']) e;
reset role;
insert into result select 'one_row_and_device_after_two_taps', (select count(*) from public.training_reminders where user_id = public.u(1)) = 1 and (select count(*) from public.push_devices where user_id = public.u(1)) = 1;
delete from public.push_devices where endpoint ~ 'mozilla|windows';

-- The sender: silent without a site, then asks once for its key and passes.
insert into result select 'silent_without_a_site', public.send_training_reminders() = 0 and (select count(*) from net.sent) = 0;
insert into public.push_sender (site_url) values ('https://example.test');
select public.send_training_reminders(); select public.send_training_reminders();
insert into result select 'asks_once_for_the_key', count(*) = 1 and bool_and(url = 'https://example.test/api/push' and body ->> 'key' = repeat('ab', 32)) from net.sent;
select public.answer(); select public.send_training_reminders();
insert into result select 'key_ready', public.push_public_key() = 'PUB' and public.batches() = 0;

-- Monday: at five, once, both people in one batch, and nothing before.
select public.at('2027-01-04 16:59');
insert into result select 'not_before_the_time', public.send_training_reminders() = 0;
select public.at('2027-01-04 17:00');
insert into result select 'both_at_five', public.send_training_reminders() = 2 and public.batches() = 1;
insert into result select 'never_twice_a_day', public.send_training_reminders() = 0 and public.batches() = 1;
insert into result select 'nothing_about_anyone_is_sent', (select body - 'key' - 'passes' from net.sent order by id desc limit 1) = '{"endpoints":["https://fcm.googleapis.com/fcm/send/one","https://web.push.apple.com/three"]}';
select public.answer();
select public.be(1); select public.save_training_reminder(public.u(1), '18:00');
select public.at('2027-01-04 18:00');
insert into result select 'a_later_time_the_same_day_is_not_a_second_reminder', public.send_training_reminders() = 0;
select public.save_training_reminder(public.u(1), '17:00');
-- Tuesday is a rest day. On Wednesday the child has trained; the athlete has not.
select public.at('2027-01-05 17:00');
insert into result select 'quiet_on_a_rest_day', public.minutes() = 0;
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) select id, athlete_id, '2027-01-06', 7 from public.training_enrollments where athlete_id = public.u(2);
select public.at('2027-01-06 17:00');
insert into result select 'only_one_still_to_train', public.minutes() = 1;
insert into result select 'quiet_after_training', (select body -> 'endpoints' from net.sent order by id desc limit 1) = '["https://fcm.googleapis.com/fcm/send/one"]';
insert into result select 'a_miss_is_counted', (select unanswered from public.training_reminders where user_id = public.u(1)) = 1 and (select unanswered from public.training_reminders where user_id = public.u(3)) = 0;
-- The third goes out on Monday; the fourth does not: paused.
select public.at('2027-01-11 17:00');
insert into result select 'third_reminder', public.minutes() = 2;
select public.at('2027-01-13 17:00');
insert into result select 'a_fourth_is_not_sent', public.minutes() = 1;
insert into result select 'pauses_after_three', (select paused_at is not null from public.training_reminders where user_id = public.u(1));
insert into result select 'the_app_can_ask', public.my_training_reminder(public.u(1)) ->> 'paused' = 'true';
select public.save_training_reminder(public.u(1), '17:00');
insert into result select 'goes_on_when_asked', (select paused_at is null and unanswered = 0 and looked_on = '2027-01-13' from public.training_reminders where user_id = public.u(1));
-- Training puts the count back to nothing.
select public.at('2027-01-18 17:00'); select public.minutes();
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) select id, athlete_id, '2027-01-19', 7 from public.training_enrollments where athlete_id = public.u(1);
select public.at('2027-01-20 17:00'); select public.minutes();
insert into result select 'training_starts_the_count_again', (select unanswered = 0 and last_sent_on = '2027-01-20' from public.training_reminders where user_id = public.u(1));

-- Late, and at night.
select public.at('2027-01-25 19:01');
insert into result select 'two_hours_late_is_not_sent', public.minutes() = 0;
update public.training_reminders set send_at = '19:30' where user_id = public.u(1);
select public.at('2027-01-25 20:00');
insert into result select 'never_at_night', public.minutes() = 0;
update public.training_reminders set send_at = '17:00';

-- A suspended account, and a guardian whose link ended: the reminder and the phone go with it.
update auth.users set banned_until = '2999-12-31' where id = public.u(1);
update public.training_reminders set unanswered = 0, last_sent_on = null;
select public.at('2027-01-26 12:00');
update public.guardian_links set status = 'revoked' where athlete_id = public.u(2);
insert into result select 'a_link_that_ends_leaves_nothing', not exists (select 1 from public.training_reminders where user_id = public.u(3)) and not exists (select 1 from public.push_devices where user_id = public.u(3));
select public.at('2027-01-27 17:00');
insert into result select 'nothing_to_a_suspended_account', public.minutes() = 0;
update public.guardian_links set status = 'accepted' where athlete_id = public.u(2);
select public.be(3); select public.save_training_reminder(public.u(2), '17:00', 'https://web.push.apple.com/three'); select public.be(1);
update auth.users set banned_until = null;

-- The last session of the plan is the sixteenth: Wednesday 24 February. Nothing the Monday after.
update public.training_reminders set last_sent_on = null, unanswered = 0, paused_at = null;
select public.at('2027-02-24 17:00');
insert into result select 'last_planned_day', public.minutes() = 2;
update public.training_reminders set last_sent_on = null;
select public.at('2027-03-01 17:00');
insert into result select 'quiet_after_the_programme', public.minutes() = 0;
update public.training_enrollments set status = 'stopped' where athlete_id = public.u(1);

-- Every week kept, the last one by Tuesday: over, though Wednesday was planned (lib/training/schedule.ts agrees).
update public.training_enrollments set status = 'active' where athlete_id = public.u(1);
delete from public.training_checkins;
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done)
  select id, athlete_id, date '2027-01-04' + 7 * w + d, 7 from public.training_enrollments, generate_series(0, 7) w, generate_series(0, 1) d where athlete_id = public.u(1);
select public.at('2027-02-24 12:00');
insert into result select 'over_when_every_week_is_kept', not public.training_due_today(public.u(1));
delete from public.training_checkins where session_date = '2027-01-05';
insert into result select 'not_over_with_a_week_missed', public.training_due_today(public.u(1));
delete from public.training_checkins;

-- Where a tap leads: what is still to do, one's own first.
select public.at('2027-01-11 12:00');
insert into public.training_reminders (user_id, athlete_id) values (public.u(1), public.u(2));
insert into result select 'a_tap_opens_ones_own_first', public.my_reminded_athlete() = public.u(1);
insert into public.training_checkins (enrollment_id, athlete_id, session_date, drills_done) select id, athlete_id, '2027-01-11', 7 from public.training_enrollments where athlete_id = public.u(1);
insert into result select 'then_the_child_still_to_train', public.my_reminded_athlete() = public.u(2);
delete from public.training_reminders where user_id = public.u(1) and athlete_id = public.u(2); delete from public.training_checkins;
select public.at('2027-03-01 17:00');

-- Not reached is not a reminder: it does not count towards the pause.
update public.training_reminders set last_sent_on = '2027-03-01', unanswered = 2;
delete from public.push_requests;
insert into public.push_requests (request_id, endpoints, created_at) values (8001, array['https://fcm.googleapis.com/fcm/send/one'], public.clock()), (8002, array['https://web.push.apple.com/three'], public.clock());
insert into net._http_response values (8001, 502, 'x'), (8002, 200, '{"publicKey":"PUB","sent":1,"gone":[],"failed":[]}');
select public.collect_push_answers();
insert into result select 'not_reached_does_not_count', (select last_sent_on is null from public.training_reminders where user_id = public.u(1)) and (select last_sent_on = '2027-03-01' from public.training_reminders where user_id = public.u(3));

-- Dead devices, an answer that is not one, and none at all.
delete from public.push_requests; delete from public.push_days;
insert into public.push_requests (request_id, endpoints, created_at) values (9001, array['https://web.push.apple.com/three', 'https://fcm.googleapis.com/fcm/send/one', 'https://fcm.googleapis.com/fcm/send/two'], public.clock()),
  (9002, array['https://fcm.googleapis.com/fcm/send/one'], public.clock()), (9003, array['https://fcm.googleapis.com/fcm/send/one'], public.clock() - interval '11 minutes'), (9004, array['https://fcm.googleapis.com/fcm/send/one'], public.clock());
insert into net._http_response values (9001, 200, '{"publicKey":"PUB","sent":1,"gone":[0,7],"failed":[2]}'), (9002, 200, '<html>');
select public.collect_push_answers();
insert into result select 'gone_device_removed', not exists (select 1 from public.push_devices where endpoint like '%apple%') and exists (select 1 from public.push_devices where endpoint like '%/one');
insert into result select 'the_day_adds_up', (select sent = 1 and gone = 1 and failed = 3 from public.push_days);
insert into result select 'waits_ten_minutes', (select array_agg(request_id) from public.push_requests) = array[9004::bigint];

-- The phone passes to another person; ten devices at most; off means nothing is left.
update public.training_enrollments set status = 'active';
select public.be(3); select public.save_training_reminder(public.u(2), '17:00', 'https://fcm.googleapis.com/fcm/send/one');
insert into result select 'a_shared_phone_has_one_owner', (select user_id from public.push_devices where endpoint like '%/one') = public.u(3);
select public.at('2027-03-02 10:00'); select public.save_training_reminder(public.u(2), '17:00', 'https://fcm.googleapis.com/fcm/send/n' || n) from generate_series(1, 12) n;
insert into result select 'ten_devices_at_most', (select count(*) from public.push_devices where user_id = public.u(3)) = 10;
select public.be(2);
insert into result select 'the_child_is_not_told_to_ask_again', public.my_training_reminder(public.u(2)) ->> 'guarded' = 'true';
select public.be(3); select public.stop_training_reminder(public.u(2));
insert into result select 'off_leaves_nothing', not exists (select 1 from public.training_reminders where user_id = public.u(3)) and not exists (select 1 from public.push_devices where user_id = public.u(3));
select public.save_training_reminder(public.u(2), '17:00', 'https://fcm.googleapis.com/fcm/send/g');
insert into public.account_deletion_requests (user_id) values (public.u(3));
insert into result select 'a_deletion_request_leaves_nothing', not exists (select 1 from public.push_devices where user_id = public.u(3));
select public.be(1); select public.save_training_reminder(public.u(1), '17:00', 'https://fcm.googleapis.com/fcm/send/a');
update public.athlete_profiles set birth_date = '2018-01-01' where user_id = public.u(1);
insert into result select 'put_right_to_under_11_ends_it', not exists (select 1 from public.push_devices where user_id = public.u(1));
update public.athlete_profiles set birth_date = '2012-06-01' where user_id = public.u(1);
select public.save_training_reminder(public.u(1), '17:00', 'https://fcm.googleapis.com/fcm/send/a');
delete from public.athlete_profiles where user_id = public.u(1);
insert into result select 'an_erased_profile_leaves_nothing', not exists (select 1 from public.push_devices where user_id = public.u(1));

select check_name, ok from result order by ok, check_name;
rollback;
