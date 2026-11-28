-- Sandbox only for SQL110. Never run on Staging or Production. In an empty local Postgres 16 or 17
-- database, run the SQL105 chain (sql/checks/105-sandbox-base.sql lists it, then
-- sql/105-payment-reject-resend-v1.sql), then:
--   psql -d <db> -f sql/checks/110-sandbox-base.sql
--   psql -d <db> -f sql/checks/110-sandbox-test.sql      (before SQL110: 2 of 4 not true)
--   psql -d <db> -f sql/110-payment-rejected-notification-v1.sql
--   psql -d <db> -f sql/checks/110-sandbox-test.sql      (after: 4 of 4 true)
-- The notifications table and create_notification as both projects have them (sql/17, sql/42,
-- sql/89's type list).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  notification_type text not null check (notification_type in (
    'match_result', 'badge_earned', 'team_status', 'team_invite', 'guardian_link', 'venue_booking',
    'team_announcement', 'team_event_reminder', 'team_training_plan', 'hall_of_fame',
    'organizer_request', 'organizer_decision', 'tournament_closed')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 500),
  href text,
  source_key text not null unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create function public.create_notification(p_user_id uuid, p_type text, p_title text, p_body text, p_href text, p_source_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then return; end if;
  insert into public.notifications (user_id, notification_type, title, body, href, source_key)
  values (p_user_id, p_type, p_title, coalesce(p_body, ''), p_href, p_source_key)
  on conflict (source_key) do nothing;
end;
$$;
revoke all on function public.create_notification(uuid, text, text, text, text, text) from public, anon, authenticated;
