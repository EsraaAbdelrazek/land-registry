-- Land registry schema (as it exists in the Supabase project "land-registry")

create table public.branches (
  id serial primary key,
  name text not null,
  description text
);

create table public.owners (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  national_id text not null unique,
  phone text,
  address text,
  created_at timestamp default now()
);

create table public.parcels (
  id uuid primary key default gen_random_uuid(),
  branch_id integer references public.branches(id),
  parcel_number integer not null,
  parent_id uuid references public.parcels(id),
  root_id uuid references public.parcels(id),
  area_feddan numeric not null,
  status text default 'active',
  created_at timestamp default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  parcel_id uuid references public.parcels(id),
  type text not null,
  transaction_date date not null,
  notes text,
  created_at timestamp default now()
);

create table public.transaction_parties (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references public.transactions(id),
  owner_id uuid references public.owners(id),
  role text not null,
  area_feddan numeric not null
);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid unique references public.transactions(id),
  contract_number text,
  price numeric,
  notary_office text,
  contract_date date,
  content text
);
