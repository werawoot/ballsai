-- Rollback for SQL131: the calls it wrapped go back to being asked for every row. Run as postgres, on the project where
-- the main file ran. The postcheck's exact is then again what the precheck gave before the main file.
-- A policy that is not on this project is passed over. It knows the 24 of 28 Dec 2026: one added later and wrapped by the
-- main file stays wrapped, which harms nothing.

begin;
set local lock_timeout = '1s';
set local search_path = '';

do $$
declare
  v record;
  v_wrapped text;
begin
  for v in
    select p.polname, c.relname, l.calls, pg_get_expr(p.polqual, p.polrelid) as uses, pg_get_expr(p.polwithcheck, p.polrelid) as checks
    from (values
      -- What each policy asked per row: some had auth.uid() wrapped already, and that stays.
      ('bds_transactions', 'bds_transaction_owner_or_admin', 'public\.is_admin'),
      ('bds_wallets', 'bds_wallet_owner_or_admin', 'public\.is_admin'),
      ('data_anomaly_flags', 'data_anomaly_admin_only', 'public\.is_admin'),
      ('data_disputes', 'data_disputes_owner_or_admin', 'public\.is_admin'),
      ('match_player_performances', 'match_player_performances_organizer_write', 'auth\.uid|public\.is_admin'),
      ('match_results', 'match_results_organizer_write', 'auth\.uid|public\.is_admin'),
      ('organization_members', 'organization_members_participants_select', 'auth\.uid|public\.is_admin'),
      ('organization_teams', 'organization_teams_members_select', 'public\.is_admin'),
      ('organizations', 'organizations_members_select', 'public\.is_admin'),
      ('payments', 'payments_insert_owner_for_own_team', 'auth\.uid'),
      ('payments', 'payments_select_owner_organizer_admin', 'auth\.uid|public\.is_admin'),
      ('payments', 'payments_update_organizer', 'auth\.uid'),
      ('player_ranks', 'Admin can manage ranks', 'auth\.uid'),
      ('player_ratings', 'player_ratings_admin_write', 'public\.is_organizer'),
      ('profiles', 'Users can view own profile', 'auth\.uid'),
      ('rating_events', 'rating_events_admin_write', 'public\.is_organizer'),
      ('team_members', 'team_members_select_owner_or_member', 'public\.is_admin'),
      ('team_members', 'team_members_update_member_or_owner', 'public\.is_admin'),
      ('teams', 'teams_insert_creator_for_open_tournament', 'auth\.uid'),
      ('teams', 'teams_select_owner_organizer_admin', 'auth\.uid|public\.is_admin'),
      ('teams', 'teams_update_organizer_admin', 'auth\.uid|public\.is_admin'),
      ('tournaments', 'tournaments_update_owner_or_admin', 'auth\.uid|public\.is_admin'),
      ('venue_photos', 'venue_photos_select_visible_or_owner_or_admin', 'public\.is_admin'),
      ('verification_evidence', 'verification_evidence_owner_or_admin', 'public\.is_admin')
    ) l(relname, polname, calls)
    join pg_class c on c.relname = l.relname and c.relnamespace = 'public'::regnamespace
    join pg_policy p on p.polrelid = c.oid and p.polname = l.polname
  loop
    v_wrapped := '\( SELECT (' || v.calls || ')\(\) AS [a-z_]+\)';
    execute format('alter policy %I on public.%I', v.polname, v.relname)
      || coalesce(' using (' || regexp_replace(v.uses, v_wrapped, '\1()', 'g') || ')', '')
      || coalesce(' with check (' || regexp_replace(v.checks, v_wrapped, '\1()', 'g') || ')', '');
  end loop;
end;
$$;

commit;
