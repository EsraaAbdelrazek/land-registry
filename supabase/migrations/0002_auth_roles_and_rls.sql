-- Roles: admin (full access) and retriever (read-only).
-- New sign-ups get NO role (no access) until an admin assigns one.

-- 1. Profiles: one row per login, holding the user's role
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text check (role in ('admin', 'retriever')),  -- null = no access yet
  created_at timestamptz default now()
);

-- 2. Every new sign-up gets a profile with no role
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Role helpers (security definer so policies don't recurse on profiles)
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid(); $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false); $$;

create or replace function public.can_read()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role in ('admin', 'retriever') from public.profiles where id = auth.uid()), false); $$;

revoke execute on function public.current_role_name(), public.is_admin(), public.can_read() from anon, public;
grant execute on function public.current_role_name(), public.is_admin(), public.can_read() to authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- 4. Row Level Security everywhere
alter table public.profiles            enable row level security;
alter table public.branches            enable row level security;
alter table public.owners              enable row level security;
alter table public.parcels             enable row level security;
alter table public.transactions        enable row level security;
alter table public.transaction_parties enable row level security;
alter table public.contracts           enable row level security;

-- 5. Profiles: see your own; admins see and edit everyone's
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: admin read all" on public.profiles
  for select to authenticated using ((select public.is_admin()));
create policy "profiles: admin update" on public.profiles
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "profiles: admin delete" on public.profiles
  for delete to authenticated using ((select public.is_admin()));

-- 6. Registry tables: admin + retriever can read; only admin can write
do $$
declare t text;
begin
  foreach t in array array['branches','owners','parcels','transactions','transaction_parties','contracts'] loop
    execute format('create policy "%1$s: read (admin, retriever)" on public.%1$I for select to authenticated using ((select public.can_read()))', t);
    execute format('create policy "%1$s: admin insert" on public.%1$I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy "%1$s: admin update" on public.%1$I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy "%1$s: admin delete" on public.%1$I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;

-- 7. The project's existing rls_auto_enable() event trigger should not be callable over the API
revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
