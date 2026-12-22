-- Require app_metadata.role = 'admin' for every write that any signed-in user could do.
--
-- BEFORE running: give your admin account(s) the role, or you lock yourself out:
--   update auth.users
--   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
--   where email = 'YOUR_ADMIN_EMAIL';
-- AFTER running: sign out of the admin panel and back in, so your token carries the role.
--
-- Safe to re-run. Re-run it after re-running schema.sql or an older migration,
-- which recreate the open policies.

create or replace function public.is_admin() returns boolean
language sql stable
as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' = 'admin', false) $$;

do $$
declare
  p record;
  clause text;
begin
  if not exists (select 1 from auth.users where raw_app_meta_data ->> 'role' = 'admin') then
    raise exception 'No user has the admin role yet. Grant it first (see the top of this file).';
  end if;

  -- Narrows every policy granted to signed-in users, keeping its own condition.
  for p in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname in ('public', 'storage')
      and 'authenticated' = any (roles)
      and coalesce(qual, '') || coalesce(with_check, '') not like '%is_admin()%'
  loop
    clause := '';
    if p.cmd <> 'INSERT' then
      clause := clause || format(' using ((%s) and public.is_admin())', coalesce(p.qual, 'true'));
    end if;
    if p.cmd not in ('SELECT', 'DELETE') then
      clause := clause || format(' with check ((%s) and public.is_admin())', coalesce(p.with_check, p.qual, 'true'));
    end if;
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename) || clause;
  end loop;
end $$;

-- save_package runs with its owner's rights and skips RLS; it was removed in
-- 20260911_drop_legacy_packages.sql. This covers a database where that never ran.
drop function if exists public.save_package(jsonb);

-- Review: anything listed here can still write without the admin role.
select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname in ('public', 'storage') and cmd <> 'SELECT' and 'public' = any (roles);
