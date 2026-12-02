-- ==============================================================================
-- Create (or add) an Adhyayan admin / volunteer — run MANUALLY, one person at a time.
--
-- 1. The person registers normally at register.html (everyone starts as 'teacher').
-- 2. Open Supabase Dashboard > SQL Editor, replace the e-mail below and Run.
--
-- This works only from the SQL editor / service role. The website itself cannot
-- change anybody's role (database trigger + column privileges block it).
-- ==============================================================================

update public.profiles
set role = 'admin'
where lower(email) = lower('REPLACE-WITH-ADMIN-EMAIL@example.com');

-- Verify (should list the admin you just added):
select id, name, email, role from public.profiles where role = 'admin';

-- To remove admin rights again:
-- update public.profiles set role = 'teacher' where lower(email) = lower('someone@example.com');
