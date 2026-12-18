-- Admin allowlist: only listed accounts can use the admin area or write data.
--
-- Before this migration every write policy was `TO authenticated USING (true)`,
-- so ANY signed-in Supabase account could edit packages, hotels, site content
-- and the media bucket straight through the public API with the publishable
-- key, whatever the app checked. Combined with the app treating every
-- signed-in user as an admin, one extra account meant full admin access.
-- (An env-var allowlist was added on 2026-05-21 in 4a85a88 and reverted
-- eleven minutes later in 4224e72 together with the Google sign-in it came with.)
--
-- After this migration:
--   * public.admin_users holds the admin emails (one place, used by the app AND by RLS)
--   * public.is_admin() says whether the current session is one of them
--   * every write policy for the `authenticated` role in `public` and on
--     storage.objects also requires public.is_admin()
--
-- The app's admin Server Actions use the service-role key, which bypasses RLS,
-- so they keep working; the app itself now checks is_admin() before every action.
--
-- ORDER MATTERS. In the same SQL editor session:
--   1. run this file
--   2. add the real admins, for example:
--        insert into public.admin_users (email) values ('owner@example.com');
--      (see who has an account first:
--        select email, created_at, last_sign_in_at from auth.users order by created_at;)
--   3. only then deploy the app code that calls is_admin(); until an admin row
--      exists, nobody can sign in to /admin.
--
-- Safe to run more than once.

-- -------------------------------------------------------------
-- 1. Allowlist table (not readable through the API)
-- -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  email      text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email <> ''),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: only the service role and SQL editor can read or change it.
REVOKE ALL ON public.admin_users FROM anon, authenticated;

-- -------------------------------------------------------------
-- 2. is_admin(): true only for a signed-in user whose email is listed
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.admin_users a ON a.email = lower(btrim(u.email))
    WHERE u.id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- -------------------------------------------------------------
-- 3. Require is_admin() on every write policy for `authenticated`
-- -------------------------------------------------------------
-- Done by looking the policies up rather than naming them, so tables that
-- exist live but are not declared in this repo (for example ui_translations)
-- are covered too. Existing conditions (such as bucket_id = 'media') are kept
-- and combined with is_admin(). Read-only (SELECT) policies are not touched.
DO $$
DECLARE
  p       record;
  v_sql   text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, cmd, qual, with_check
    FROM pg_policies
    WHERE 'authenticated' = ANY (roles)
      AND cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
      AND (schemaname = 'public' OR (schemaname = 'storage' AND tablename = 'objects'))
      AND tablename <> 'admin_users'
      AND coalesce(qual, '') NOT LIKE '%is_admin()%'
      AND coalesce(with_check, '') NOT LIKE '%is_admin()%'
  LOOP
    v_sql := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);

    IF p.cmd IN ('ALL', 'UPDATE', 'DELETE') THEN
      v_sql := v_sql || format(' USING (%s)',
        CASE WHEN p.qual IS NULL OR btrim(p.qual) = 'true'
             THEN 'public.is_admin()'
             ELSE '(' || p.qual || ') AND public.is_admin()' END);
    END IF;

    -- With no WITH CHECK of its own, an ALL/UPDATE policy reuses USING, which
    -- now includes is_admin(). INSERT only has WITH CHECK.
    IF p.cmd = 'INSERT' OR p.with_check IS NOT NULL THEN
      v_sql := v_sql || format(' WITH CHECK (%s)',
        CASE WHEN p.with_check IS NULL OR btrim(p.with_check) = 'true'
             THEN 'public.is_admin()'
             ELSE '(' || p.with_check || ') AND public.is_admin()' END);
    END IF;

    RAISE NOTICE 'admin_allowlist: %', v_sql;
    EXECUTE v_sql;
  END LOOP;
END
$$;

-- -------------------------------------------------------------
-- 4. Report anything this migration could not fix by itself
-- -------------------------------------------------------------
-- These are warnings to read in the SQL editor output, not errors.
DO $$
DECLARE
  r record;
BEGIN
  -- Write policies open to every role (PUBLIC): left alone because the public
  -- site might rely on them, but they let any signed-in account write too.
  FOR r IN
    SELECT schemaname, tablename, policyname, cmd
    FROM pg_policies
    WHERE 'public' = ANY (roles)
      AND cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
      AND (schemaname = 'public' OR (schemaname = 'storage' AND tablename = 'objects'))
      AND coalesce(qual, '') NOT LIKE '%is_admin()%'
      AND coalesce(with_check, '') NOT LIKE '%is_admin()%'
  LOOP
    RAISE WARNING 'admin_allowlist: policy % on %.% (%) is open to every role; review it',
      r.policyname, r.schemaname, r.tablename, r.cmd;
  END LOOP;

  -- Tables in public with RLS switched off are writable by anyone with the key.
  FOR r IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
  LOOP
    RAISE WARNING 'admin_allowlist: table public.% has row level security OFF', r.relname;
  END LOOP;

  -- SECURITY DEFINER functions skip RLS; check none of them writes data for
  -- non-admins.
  FOR r IN
    SELECT p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.proname <> 'is_admin'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  LOOP
    RAISE WARNING 'admin_allowlist: SECURITY DEFINER function public.%() is callable by authenticated; review it',
      r.proname;
  END LOOP;
END
$$;
