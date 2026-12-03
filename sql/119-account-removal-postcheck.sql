-- Read-only postcheck for SQL119, the project you are on.
-- Expected on both: close_definer true, close_callable_signed_out false, close_callable_users true,
-- close_fp f5959c7b (the sandbox's), indexes 12.
-- No backslash or asterisk, so it survives copy and paste from chat.

select (select prosecdef from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_definer,
       has_function_privilege('anon', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_signed_out,
       has_function_privilege('authenticated', 'public.complete_account_deletion_request(bigint)', 'EXECUTE') as close_callable_users,
       (select left(md5(prosrc), 8) from pg_proc where oid = to_regprocedure('public.complete_account_deletion_request(bigint)')) as close_fp,
       (select count(1) from pg_indexes where schemaname = 'public' and indexname in ('payments_user_id_idx', 'team_members_invited_by_idx', 'coach_attestations_coach_id_idx', 'coach_verified_fields_coach_id_idx', 'match_plans_created_by_idx', 'organization_members_invited_by_idx', 'venue_photos_uploaded_by_idx', 'verification_evidence_submitted_by_idx', 'venue_booking_coordination_actor_id_idx', 'venue_booking_coordination_resolved_by_idx', 'coach_skill_assessments_coach_id_idx', 'match_result_submissions_requested_by_idx')) as indexes;
