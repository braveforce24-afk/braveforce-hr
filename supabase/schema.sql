-- BRAVEFORCE starter schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.sites (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 address text,
 active boolean not null default true,
 created_at timestamptz not null default now()
);

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 employee_code text unique not null,
 full_name text not null,
 phone text unique,
 role text not null check (role in ('admin','hr','supervisor','employee')),
 site_id uuid references public.sites(id),
 active boolean not null default true,
 created_at timestamptz not null default now()
);

create table if not exists public.attendance (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.profiles(id),
 site_id uuid not null references public.sites(id),
 check_in timestamptz not null default now(),
 check_out timestamptz,
 check_in_lat double precision,
 check_in_lng double precision,
 check_out_lat double precision,
 check_out_lng double precision,
 gps_accuracy double precision,
 check_in_selfie text,
 check_out_selfie text,
 status text not null default 'present' check (status in ('present','late','half_day','absent','pending','approved','rejected')),
 created_at timestamptz not null default now()
);
create index if not exists attendance_employee_checkin_idx on public.attendance(employee_id,check_in desc);

alter table public.profiles enable row level security;
alter table public.sites enable row level security;
alter table public.attendance enable row level security;

create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$
 select role from public.profiles where id=auth.uid() and active=true limit 1
$$;
create or replace function public.resolve_login_email(login_identifier text) returns text
language sql security definer set search_path=public,auth as $$
 select u.email
 from public.profiles p join auth.users u on u.id=p.id
 where p.active=true and (lower(p.employee_code)=lower(trim(login_identifier)) or p.phone=trim(login_identifier))
 limit 1
$$;
revoke all on function public.resolve_login_email(text) from public;
grant execute on function public.resolve_login_email(text) to anon, authenticated;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

drop policy if exists "profile self or managers read" on public.profiles;
create policy "profile self or managers read" on public.profiles for select to authenticated
using (id=auth.uid() or public.my_role() in ('admin','hr') or (public.my_role()='supervisor' and site_id in (select site_id from public.profiles where id=auth.uid())));
drop policy if exists "sites authenticated read" on public.sites;
create policy "sites authenticated read" on public.sites for select to authenticated using (active=true);
drop policy if exists "site managers insert" on public.sites;
create policy "site managers insert" on public.sites for insert to authenticated with check (public.my_role() in ('admin','hr'));

drop policy if exists "attendance scoped read" on public.attendance;
create policy "attendance scoped read" on public.attendance for select to authenticated
using (employee_id=auth.uid() or public.my_role() in ('admin','hr') or (public.my_role()='supervisor' and site_id in (select site_id from public.profiles where id=auth.uid())));
drop policy if exists "employee own attendance insert" on public.attendance;
create policy "employee own attendance insert" on public.attendance for insert to authenticated
with check (employee_id=auth.uid() and public.my_role()='employee');
drop policy if exists "employee own checkout update" on public.attendance;
create policy "employee own checkout update" on public.attendance for update to authenticated
using (employee_id=auth.uid() and public.my_role()='employee' and check_out is null)
with check (employee_id=auth.uid() and public.my_role()='employee');

-- Private bucket. Storage object path must begin with the employee's auth UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('attendance-selfies','attendance-selfies',false,8388608,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists "employee upload own selfie" on storage.objects;
create policy "employee upload own selfie" on storage.objects for insert to authenticated
with check (bucket_id='attendance-selfies' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "employee read own selfie" on storage.objects;
create policy "employee read own selfie" on storage.objects for select to authenticated
using (bucket_id='attendance-selfies' and ((storage.foldername(name))[1]=auth.uid()::text or public.my_role() in ('admin','hr','supervisor')));

-- IMPORTANT: Create Auth users in Supabase first, then insert matching profiles rows.
-- Do not allow public sign-up. Create staff accounts from Supabase Dashboard or a secure admin process.
-- This starter schema intentionally does not expose profile/site/attendance write access to the browser for managers.
