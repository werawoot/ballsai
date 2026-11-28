-- Rollback of SQL110, either project, as postgres: no notice when a slip is rejected (as SQL105 left
-- it). Notices already sent stay.
begin;
drop trigger if exists payment_rejected_notify on public.payments;
drop function if exists public.notify_payment_rejected();
commit;
