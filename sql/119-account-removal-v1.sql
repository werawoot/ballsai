-- 119-account-removal-v1.sql
-- Staging (vorpnkedpscsqhnrssrl) first, Production (hivedzrwrrcnjrlirhtv) only with separate
-- owner approval. Read the Project ID in Settings > General before each run. Run as postgres.
-- Needs SQL111 and SQL112 (complete_account_deletion_request). Rollback: sql/119-account-removal-down.sql
-- (back to SQL112's function). Precheck/postcheck: sql/119-account-removal-precheck.sql, -postcheck.sql.
--
-- Why (T68; owner, 3 Dec 2026: "แอดมินปิดคำขอ = ลบทันที" and "ปิดการเข้าระบบ + ลบชื่อ/อีเมล"): after an
-- athlete erases their data, the admin closed the request and then had to delete the sign-in account
-- by hand in Supabase, one by one, which does not scale; and an account that other people's records
-- point to (a tournament it ran, a team it made, a slip it paid, a member it invited, an attestation
-- it wrote) could not be deleted at all, not even by hand: those references stop a delete.
-- What: complete_account_deletion_request(id) as SQL112 (admin only, row lock, refuses one already
-- closed, refuses while the athlete data or files remain), then, in the same transaction:
--   * deletes the sign-in account (auth.users). Its own rows go with it (profiles, the request row and
--     the rest that cascade); the audit entry is the record (Supabase: "You may delete users
--     directly", supabase.com/docs/guides/auth/managing-user-data). Outcome 'deleted'.
--   * an account whose records others rely on and a delete would cascade away (a venue, a sponsor
--     profile, skill assessments it gave, match results it submitted, a guardian's consent links) is
--     not deleted; nor one the delete fails for (a reference with restrict or no action; an append-only
--     log that refuses the cascade's set null), undone by a savepoint. Such an account is locked
--     instead: auth.users loses email, phone, password, metadata and every pending token and is banned
--     until 2999-12-31; its identities, sessions, refresh tokens, MFA factors and one-time tokens go;
--     the profile loses name, email, phone, province, team, position, birth year and onboarding
--     answers and its role becomes 'user'; the person's own rows go (notifications, staff places,
--     memberships, notes, shortlists, organizer requests); guardian links stay as consent records.
--     Outcome 'locked', with what stopped the delete.
--   * indexes on the references that stop a delete and on the lookups above.
-- Not covered: auth.audit_log_entries (Supabase's own sign-in log, no reference to the user) keeps
-- its entries; a deleted request answers REQUEST_NOT_FOUND to a retry (its row went with the account).
--   * one audit entry 'account_deletion.completed' with the outcome; never the email.
-- A token already issued stays valid until it expires (Supabase: deleting a user does not sign them
-- out); nothing of the person remains for it to reach.

begin;

do $$
begin
  if to_regprocedure('public.complete_account_deletion_request(bigint)') is null then raise exception 'SQL119 needs SQL111 and SQL112'; end if;
  if to_regclass('auth.identities') is null or to_regclass('auth.sessions') is null or to_regclass('auth.refresh_tokens') is null then raise exception 'SQL119 needs the Supabase auth tables'; end if;
end;
$$;

-- The references that stop a delete and the lookups above, indexed, so a delete does not scan these
-- tables whole (nationwide question 1). Read unindexed on Production, 3 Dec 2026.
create index if not exists payments_user_id_idx on public.payments (user_id);
create index if not exists team_members_invited_by_idx on public.team_members (invited_by);
create index if not exists coach_attestations_coach_id_idx on public.coach_attestations (coach_id);
create index if not exists coach_verified_fields_coach_id_idx on public.coach_verified_fields (coach_id);
create index if not exists match_plans_created_by_idx on public.match_plans (created_by);
create index if not exists organization_members_invited_by_idx on public.organization_members (invited_by);
create index if not exists venue_photos_uploaded_by_idx on public.venue_photos (uploaded_by);
create index if not exists verification_evidence_submitted_by_idx on public.verification_evidence (submitted_by);
create index if not exists venue_booking_coordination_actor_id_idx on public.venue_booking_coordination (actor_id);
create index if not exists venue_booking_coordination_resolved_by_idx on public.venue_booking_coordination (resolved_by);
create index if not exists coach_skill_assessments_coach_id_idx on public.coach_skill_assessments (coach_id);
create index if not exists match_result_submissions_requested_by_idx on public.match_result_submissions (requested_by);

create or replace function public.complete_account_deletion_request(p_request_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.account_deletion_requests%rowtype;
  v_now timestamptz := now();
  v_outcome text;
  v_blocked_by text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  select * into v_request from public.account_deletion_requests where id = p_request_id for update;
  if not found then
    raise exception 'REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_request.completed_at is not null then
    raise exception 'ALREADY_COMPLETED' using errcode = '55000';
  end if;
  if v_request.user_id = auth.uid() then
    raise exception 'OWN_ACCOUNT' using errcode = '42501';
  end if;
  if exists (select 1 from public.athlete_profiles ap where ap.user_id = v_request.user_id)
    or exists (select 1 from public.run_logs r where r.user_id = v_request.user_id)
    or exists (select 1 from public.run_goals g where g.user_id = v_request.user_id)
    or exists (select 1 from public.profiles p where p.id = v_request.user_id and (coalesce(p.full_name, '') <> '' or p.phone is not null)) then
    raise exception 'DATA_NOT_ERASED' using errcode = '55000';
  end if;
  if exists (
    select 1 from storage.objects o
    where o.bucket_id in ('athlete-highlights', 'athlete-avatars')
      and o.name like v_request.user_id::text || '/%'
  ) then
    raise exception 'FILES_NOT_ERASED' using errcode = '55000';
  end if;

  update public.account_deletion_requests
  set completed_at = v_now, completed_by = auth.uid(), email = null
  where id = p_request_id;

  -- What others rely on and a delete would take with it through a cascade: a venue (and its bookings),
  -- a sponsor profile, the skill assessments a coach gave athletes, match results it submitted, and a
  -- guardian's links (the record of a minor's consent). Such an account is locked, never deleted.
  v_blocked_by := case
    when exists (select 1 from public.venue_profiles x where x.owner_id = v_request.user_id) then 'venue_profiles'
    when exists (select 1 from public.sponsor_profiles x where x.owner_id = v_request.user_id) then 'sponsor_profiles'
    when exists (select 1 from public.coach_skill_assessments x where x.coach_id = v_request.user_id) then 'coach_skill_assessments'
    when exists (select 1 from public.match_result_submissions x where x.requested_by = v_request.user_id) then 'match_result_submissions'
    when exists (select 1 from public.guardian_links x where x.guardian_id = v_request.user_id) then 'guardian_links'
  end;

  if v_blocked_by is null then
    begin
      delete from auth.users where id = v_request.user_id;
      v_outcome := 'deleted';
    exception when others then
      -- A reference that stops the delete (restrict, no action), or a table that refuses the cascade
      -- (an append-only log refuses the set null): undo the delete and lock instead. A conflict with
      -- another transaction is not a reason to lock; it fails as it is.
      if sqlstate in ('40001', '40P01', '55P03', '57014') then
        raise;
      end if;
      get stacked diagnostics v_blocked_by = constraint_name;
      v_blocked_by := coalesce(nullif(v_blocked_by, ''), 'sqlstate ' || sqlstate);
    end;
  end if;

  if v_outcome is null then
    v_outcome := 'locked';
    update auth.users
    set email = null, phone = null, encrypted_password = null,
        raw_user_meta_data = '{}'::jsonb, raw_app_meta_data = '{}'::jsonb,
        email_change = '', phone_change = '', confirmation_token = '', recovery_token = '',
        email_change_token_new = '', email_change_token_current = '', phone_change_token = '',
        reauthentication_token = '',
        banned_until = '2999-12-31 00:00:00+00'
    where id = v_request.user_id;
    delete from auth.refresh_tokens where user_id = v_request.user_id::text;
    delete from auth.sessions where user_id = v_request.user_id;
    delete from auth.mfa_factors where user_id = v_request.user_id;
    delete from auth.one_time_tokens where user_id = v_request.user_id;
    delete from auth.identities where user_id = v_request.user_id;
    update public.profiles
    set email = null, full_name = null, phone = null, province = null, team = null, position = null,
        birth_year = null, onboarding_persona = null, onboarding_sport = null, onboarding_goal = null,
        role = 'user'
    where id = v_request.user_id;
    -- The person's own rows that a delete would have cascaded away. Guardian links stay: they are the
    -- record of a minor's consent.
    delete from public.notifications where user_id = v_request.user_id;
    delete from public.team_announcement_recipients where user_id = v_request.user_id;
    delete from public.scout_shortlists where scout_id = v_request.user_id;
    delete from public.organization_members where user_id = v_request.user_id;
    delete from public.team_staff where user_id = v_request.user_id;
    delete from public.coach_athlete_notes where coach_id = v_request.user_id;
    delete from public.organizer_requests where user_id = v_request.user_id;
  end if;

  perform audit.write_admin_event(
    'account_deletion.completed',
    'account_deletion_request',
    p_request_id::text,
    case when v_outcome = 'deleted' then 'Deletion request closed; the sign-in account was deleted'
         else 'Deletion request closed; the account was locked and its name, email and sign-in removed (others rely on its records)' end,
    jsonb_build_object('user_id', v_request.user_id, 'requested_at', v_request.requested_at),
    jsonb_build_object('user_id', v_request.user_id, 'completed_at', v_now, 'outcome', v_outcome, 'blocked_by', v_blocked_by)
  );

  return jsonb_build_object('userId', v_request.user_id, 'completedAt', v_now, 'outcome', v_outcome);
end;
$$;

revoke all on function public.complete_account_deletion_request(bigint) from public, anon, service_role;
grant execute on function public.complete_account_deletion_request(bigint) to authenticated;

commit;
