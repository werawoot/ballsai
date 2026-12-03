-- Rollback of SQL118, either project, as postgres. Removes admin_review_payment; nothing else.
-- Decisions already made stay as they are, and their audit entries stay.

begin;

drop function if exists public.admin_review_payment(uuid, text, text);

commit;
