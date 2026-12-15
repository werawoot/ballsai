-- Run as database owner after SQL125 with Supabase Cron enabled. UTC 17:05 = Bangkok 00:05.
select cron.schedule('journal-expiry-v2', '5 17 * * *', 'select public.purge_expired_measurements()');
