-- ==============================================================================
-- Adhyayan NGO — Supabase PostgreSQL Database Schema & Storage Configuration
-- ==============================================================================

-- 1. Enable UUID Extension
create extension if not exists "uuid-ossp";

-- 2. User Profiles Table
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text not null,
  email text not null,
  whatsapp text,
  role text default 'teacher' check (role in ('teacher', 'admin')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3. Presentation Requests Table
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

-- 4. Contact Inquiries Table
create table if not exists public.contact_inquiries (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  created_at timestamptz default now()
);

-- ==============================================================================
-- 5. Helper Functions & Security Checks
-- ==============================================================================

-- Function to check if the current authenticated user has an 'admin' role
create or replace function public.is_admin()
returns boolean as $$
declare
  user_role text;
begin
  select role into user_role from public.profiles where id = auth.uid();
  return user_role = 'admin';
end;
$$ language plpgsql security definer;

-- ==============================================================================
-- 6. Row Level Security (RLS) Policies
-- ==============================================================================

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.requests enable row level security;
alter table public.contact_inquiries enable row level security;

-- PROFILES POLICIES
create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin());

create policy "Profiles insert policy"
  on public.profiles for insert
  with check (auth.uid() = id or public.is_admin());

-- REQUESTS POLICIES
create policy "Teachers can view their own requests"
  on public.requests for select
  using (auth.uid() = user_id or public.is_admin());

create policy "Teachers can insert their own requests"
  on public.requests for insert
  with check (auth.uid() = user_id);

create policy "Teachers and Admins can update requests"
  on public.requests for update
  using (auth.uid() = user_id or public.is_admin());

create policy "Admins can delete requests"
  on public.requests for delete
  using (public.is_admin());

-- CONTACT INQUIRIES POLICIES
create policy "Anyone can insert contact inquiries"
  on public.contact_inquiries for insert
  with check (true);

create policy "Only admins can view contact inquiries"
  on public.contact_inquiries for select
  using (public.is_admin());

-- ==============================================================================
-- 7. Automatic Profile Creation on User Sign Up (Trigger)
-- ==============================================================================

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, email, whatsapp, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'Educator'),
    new.email,
    new.raw_user_meta_data->>'whatsapp',
    coalesce(new.raw_user_meta_data->>'role', 'teacher')
  )
  on conflict (id) do update set
    name = excluded.name,
    whatsapp = excluded.whatsapp,
    role = excluded.role;
  return new;
end;
$$ language plpgsql security definer;

-- Drop trigger if exists and recreate
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ==============================================================================
-- 8. Supabase Storage Bucket for Presentations (.pptx, .ppt, .pdf, .zip)
-- ==============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'presentations',
  'presentations',
  true,
  52428800, -- 50MB limit
  array[
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', -- .pptx
    'application/vnd.ms-powerpoint', -- .ppt
    'application/pdf', -- .pdf
    'application/zip', -- .zip
    'application/x-zip-compressed'
  ]
)
on conflict (id) do update set
  public = true,
  file_size_limit = 52428800;

-- Storage RLS Policies
create policy "Public can view presentation deliverables"
  on storage.objects for select
  using (bucket_id = 'presentations');

create policy "Admins and Backend can upload presentations"
  on storage.objects for insert
  with check (bucket_id = 'presentations');

create policy "Admins can update and delete presentations"
  on storage.objects for update
  using (bucket_id = 'presentations');

create policy "Admins can delete presentations"
  on storage.objects for delete
  using (bucket_id = 'presentations');
