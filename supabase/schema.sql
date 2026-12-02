-- ==============================================================================
-- Adhyayan — Supabase schema, Row Level Security, Storage policies
--
-- SAFE TO RE-RUN. This file is idempotent and written as a migration for an
-- EXISTING project:
--   * tables are created only if missing (no DROP TABLE, no data is deleted)
--   * policies are dropped and re-created by name (policies hold no data)
--   * existing rows and Storage objects are never modified or removed
--
-- Run it in: Supabase Dashboard > SQL Editor > New query > paste > Run.
-- Afterwards run supabase/make-first-admin.sql once to create the first admin.
-- ==============================================================================

create extension if not exists "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. Tables (unchanged structure; created only when missing)
-- ------------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text not null,
  email text not null,
  whatsapp text,
  role text default 'teacher' check (role in ('teacher', 'admin')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.requests (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references auth.users on delete cascade not null,
  teacher_name text not null,
  teacher_email text not null,
  class_name text not null,
  board text not null,
  subject text not null,
  topic text not null,
  language text default 'English',
  needed_by date not null,
  preferred_time text,
  duration text default '20–30 minutes',
  delivery text default 'Email',
  notes text,
  status text default 'open' check (status in ('open', 'in-progress', 'ready', 'completed')),
  deliverable_url text,
  admin_notes text,
  assigned_to text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.contact_inquiries (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  created_at timestamptz default now()
);

-- Size limits (NOT VALID = enforced for new/updated rows, existing rows untouched)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'requests_text_lengths') then
    alter table public.requests add constraint requests_text_lengths check (
      char_length(topic) <= 200 and char_length(subject) <= 100
      and char_length(coalesce(notes, '')) <= 2000
      and char_length(coalesce(admin_notes, '')) <= 2000
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contact_inquiries_text_lengths') then
    alter table public.contact_inquiries add constraint contact_inquiries_text_lengths check (
      char_length(name) <= 120 and char_length(email) <= 254
      and char_length(subject) <= 150 and char_length(message) between 1 and 5000
    ) not valid;
  end if;
end $$;

create index if not exists requests_user_id_idx on public.requests (user_id);
create index if not exists requests_status_idx on public.requests (status);
create index if not exists requests_created_at_idx on public.requests (created_at desc);

-- ------------------------------------------------------------------------------
-- 2. Helper functions
-- ------------------------------------------------------------------------------

-- Is the current authenticated user an admin? (SECURITY DEFINER so it can read profiles
-- without recursing into the profiles RLS policy; search_path is pinned.)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Users may change ONLY name/whatsapp. Role, e-mail and id can be changed only by
-- trusted database roles (SQL editor / service role), never through the public API.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and coalesce(auth.role(), '') <> 'service_role' then
    if new.role is distinct from old.role
       or new.email is distinct from old.email
       or new.id is distinct from old.id then
      raise exception 'You are not allowed to change this profile field.' using errcode = '42501';
    end if;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

drop trigger if exists requests_set_updated_at on public.requests;
create trigger requests_set_updated_at
  before update on public.requests
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. New-user trigger: ALWAYS creates a 'teacher'. Metadata can never set the role.
--    (The previous version trusted raw_user_meta_data->>'role' = privilege escalation.)
-- ------------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email, whatsapp, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Educator'), 120),
    coalesce(new.email, ''),
    nullif(left(trim(coalesce(new.raw_user_meta_data->>'whatsapp', '')), 30), ''),
    'teacher'
  )
  on conflict (id) do nothing;          -- never overwrite an existing role
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Repair path for accounts created before the trigger existed. A user can only
-- ever create THEIR OWN profile, and always as 'teacher'.
create or replace function public.ensure_my_profile()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  u auth.users;
  p public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into p from public.profiles where id = auth.uid();
  if found then
    return p;
  end if;

  select * into u from auth.users where id = auth.uid();
  insert into public.profiles (id, name, email, whatsapp, role)
  values (
    u.id,
    left(coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), 'Educator'), 120),
    coalesce(u.email, ''),
    nullif(left(trim(coalesce(u.raw_user_meta_data->>'whatsapp', '')), 30), ''),
    'teacher'
  )
  on conflict (id) do nothing;

  select * into p from public.profiles where id = auth.uid();
  return p;
end;
$$;

revoke all on function public.ensure_my_profile() from public, anon;
grant execute on function public.ensure_my_profile() to authenticated;

-- Back-fill profiles for any existing auth users that have none (always 'teacher').
insert into public.profiles (id, name, email, role)
select u.id,
       left(coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), 'Educator'), 120),
       coalesce(u.email, ''),
       'teacher'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- 4. Table privileges (least privilege; RLS below does the row-level filtering)
-- ------------------------------------------------------------------------------

revoke all on public.profiles from anon, authenticated;
revoke all on public.requests from anon, authenticated;
revoke all on public.contact_inquiries from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (name, whatsapp) on public.profiles to authenticated;   -- NOT role / email / id

grant select, insert, update, delete on public.requests to authenticated;

grant insert on public.contact_inquiries to anon, authenticated;
grant select, delete on public.contact_inquiries to authenticated;

-- ------------------------------------------------------------------------------
-- 5. Row Level Security
-- ------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.requests enable row level security;
alter table public.contact_inquiries enable row level security;

-- Remove every previous policy on these tables (re-created below).
do $$
declare pol record;
begin
  for pol in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('profiles', 'requests', 'contact_inquiries')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- PROFILES -------------------------------------------------------------------
-- Own profile, or any profile for admins. Inserts happen only via the trigger /
-- ensure_my_profile(); there is deliberately NO insert or delete policy.
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- REQUESTS -------------------------------------------------------------------
create policy "requests_select_own_or_admin" on public.requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Teachers may create requests only for themselves, in the initial state, with the
-- administrative fields empty and their own verified e-mail address.
create policy "requests_insert_own" on public.requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and deliverable_url is null
    and admin_notes is null
    and assigned_to is null
    and lower(teacher_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- Only admins change status, assignment, notes and deliverables.
create policy "requests_update_admin" on public.requests
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "requests_delete_admin" on public.requests
  for delete to authenticated
  using (public.is_admin());

-- CONTACT INQUIRIES -----------------------------------------------------------
create policy "contact_insert_public" on public.contact_inquiries
  for insert to anon, authenticated
  with check (true);

create policy "contact_select_admin" on public.contact_inquiries
  for select to authenticated
  using (public.is_admin());

create policy "contact_delete_admin" on public.contact_inquiries
  for delete to authenticated
  using (public.is_admin());

-- ------------------------------------------------------------------------------
-- 6. Realtime (dashboards refresh live). Respects the RLS policies above.
-- ------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'requests'
     ) then
    alter publication supabase_realtime add table public.requests;
  end if;
end $$;

-- ------------------------------------------------------------------------------
-- 7. Storage: PRIVATE 'presentations' bucket
--    * the bucket is switched to private; existing files are NOT touched
--    * teachers can read only files in a folder named after one of THEIR requests
--      (objects are stored as  <request-id>/<timestamp>_<file>)
--    * only admins can upload / replace / delete (the backend uses the service role)
--    * the app turns stored paths (and old public URLs) into short-lived signed links
-- ------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'presentations',
  'presentations',
  false,
  52428800, -- 50 MB
  array[
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', -- .pptx
    'application/vnd.ms-powerpoint',                                             -- .ppt
    'application/pdf'                                                            -- .pdf
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view presentation deliverables" on storage.objects;
drop policy if exists "Admins and Backend can upload presentations" on storage.objects;
drop policy if exists "Admins can update and delete presentations" on storage.objects;
drop policy if exists "Admins can delete presentations" on storage.objects;
drop policy if exists "presentations_select_owner_or_admin" on storage.objects;
drop policy if exists "presentations_insert_admin" on storage.objects;
drop policy if exists "presentations_update_admin" on storage.objects;
drop policy if exists "presentations_delete_admin" on storage.objects;

create policy "presentations_select_owner_or_admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'presentations'
    and (
      public.is_admin()
      or exists (
        select 1 from public.requests r
        where r.user_id = auth.uid()
          and r.id::text = (storage.foldername(name))[1]
      )
    )
  );

create policy "presentations_insert_admin" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'presentations' and public.is_admin());

create policy "presentations_update_admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'presentations' and public.is_admin())
  with check (bucket_id = 'presentations' and public.is_admin());

create policy "presentations_delete_admin" on storage.objects
  for delete to authenticated
  using (bucket_id = 'presentations' and public.is_admin());
