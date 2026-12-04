-- Rollback of SQL122, as postgres, on the project it was applied to. Drops the function and the
-- column; every athlete sees the compete tabs again (the app's behaviour before SQL122, which it
-- falls back to when the column is missing).

begin;
drop function if exists public.set_my_app_mode(text);
alter table public.profiles drop constraint if exists profiles_app_mode_check;
alter table public.profiles drop column if exists app_mode;
commit;
