-- Local only. Run after 124-sandbox-base and SQL124 v1.
begin;
insert into public.athlete_profiles values
 ('00000000-0000-0000-0000-000000000001', current_date - interval '20 years'),
 ('00000000-0000-0000-0000-000000000002', current_date - interval '25 years');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into public.measurement_access values(auth.uid());
  raise exception 'Self admission allowed';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
  raise exception 'Admission bypassed';
exception when insufficient_privilege then null; end $$;
reset role;
insert into public.measurement_access select user_id from public.athlete_profiles;
set local role authenticated;
do $$ begin
  insert into public.measurement_consent(version, adult_confirmed) values('v1',false);
  raise exception 'Missing age declaration accepted';
exception when check_violation then null; end $$;
do $$ begin
  insert into public.measurement_consent(user_id,version,adult_confirmed) values('00000000-0000-0000-0000-000000000002','v1',true);
  raise exception 'Consent recorded for another account';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date,70,80);
  raise exception 'Missing consent accepted';
exception when foreign_key_violation then null; end $$;
insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date-60,70,80);
update public.training_measurements set waist_cm = 81 where user_id = auth.uid();
do $$ begin
  if not exists(select from public.training_measurements where waist_cm=81) then raise exception 'Owner edit failed'; end if;
  insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date+2,70,80);
  raise exception 'Future record accepted';
exception when insufficient_privilege then null; end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$ begin
  if exists(select from public.training_measurements) or exists(select from public.measurement_consent) then raise exception 'Other account read'; end if;
  insert into public.training_measurements values('00000000-0000-0000-0000-000000000001',current_date,70,80);
  raise exception 'Other account write';
exception when insufficient_privilege then null; end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
reset role;
delete from public.measurement_access where user_id=auth.uid();
set local role authenticated;
do $$ begin
  insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date,70,80);
  raise exception 'Write after suspension';
exception when insufficient_privilege then null; end $$;
delete from public.measurement_consent where user_id=auth.uid();
do $$ begin if exists(select from public.training_measurements) then raise exception 'Withdrawal incomplete'; end if; end $$;
reset role;
insert into public.measurement_access values(auth.uid());
set local role authenticated;
insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date,70,80);
reset role;
update public.athlete_profiles set birth_date=current_date-interval '14 years' where user_id=auth.uid();
do $$ begin if exists(select from public.training_measurements) or exists(select from public.measurement_consent) then raise exception 'Minor retains data'; end if; end $$;
do $$ begin if exists(select from public.measurement_access where user_id=auth.uid()) then raise exception 'Minor retains admission'; end if; end $$;
insert into public.measurement_access values(auth.uid());
set local role authenticated;
do $$ begin
  insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
  raise exception 'Minor accepted';
exception when insufficient_privilege then null; end $$;
reset role;
update public.athlete_profiles set birth_date=null where user_id=auth.uid();
set local role authenticated;
do $$ begin
  insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
  raise exception 'Unknown age accepted';
exception when insufficient_privilege then null; end $$;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
insert into public.measurement_consent(version, adult_confirmed) values('v1',true);
insert into public.training_measurements(measured_on,weight_kg,waist_cm) values(current_date,70,80);
select public.delete_my_athlete_data();
reset role;
do $$ begin
  if exists(select from public.training_measurements) or exists(select from public.measurement_consent) then raise exception 'PDPA cascade failed'; end if;
  if has_table_privilege('anon','public.training_measurements','select') then raise exception 'Anonymous read'; end if;
end $$;
rollback;
