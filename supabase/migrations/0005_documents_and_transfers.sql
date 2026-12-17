-- 1. Documents (scanned contracts, inheritance deeds, ID copies...).
--    Staff (admin/retriever) can view; only admins upload or delete; guests never see them.
create table public.documents (
  id             uuid primary key default gen_random_uuid(),
  parcel_id      uuid references public.parcels(id) on delete cascade,
  transaction_id uuid references public.transactions(id) on delete cascade,
  owner_id       uuid references public.owners(id) on delete cascade,
  doc_type       text not null default 'أخرى',
  file_path      text not null unique,
  file_name      text not null,
  mime_type      text,
  size_bytes     bigint,
  uploaded_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint documents_target check (parcel_id is not null or owner_id is not null)
);
create index documents_parcel_idx on public.documents (parcel_id);
create index documents_tx_idx on public.documents (transaction_id);
create index documents_owner_idx on public.documents (owner_id);

alter table public.documents enable row level security;
revoke all on public.documents from anon;
create policy "documents: staff read"   on public.documents for select to authenticated using ((select public.can_read()));
create policy "documents: admin insert" on public.documents for insert to authenticated with check ((select public.is_admin()));
create policy "documents: admin delete" on public.documents for delete to authenticated using ((select public.is_admin()));

-- 2. File storage: the existing "contracts" bucket was public and empty -> make it private.
update storage.buckets
   set public = false,
       file_size_limit = 10485760,  -- 10 MB per file
       allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','application/pdf']
 where id = 'contracts';

create policy "contracts files: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'contracts' and (select public.can_read()));
create policy "contracts files: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'contracts' and (select public.is_admin()));
create policy "contracts files: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'contracts' and (select public.is_admin()));

-- 3. Record a transaction with its parties and contract in ONE database transaction,
--    so a dropped connection can never leave half-saved records.
--    Runs with the caller's permissions: only admins pass the table policies.
create or replace function public.record_transfer(
  p_parcel_id uuid,
  p_type      text,
  p_date      date,
  p_notes     text,
  p_parties   jsonb,          -- [{ "owner_id": uuid, "role": text, "area": number }, ...]
  p_contract  jsonb default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parcel public.parcels;
  v_tx uuid := gen_random_uuid();
  v_held numeric;
begin
  if not public.is_admin() then
    raise exception 'only admins can record transactions';
  end if;

  select * into v_parcel from public.parcels where id = p_parcel_id;
  if not found then raise exception 'parcel not found'; end if;
  if v_parcel.status <> 'active' then raise exception 'parcel is not active'; end if;
  if jsonb_array_length(coalesce(p_parties, '[]'::jsonb)) = 0 then raise exception 'no parties'; end if;

  select coalesce(sum((x->>'area')::numeric), 0) into v_held
  from jsonb_array_elements(p_parties) x
  where x->>'role' in ('مالك', 'مشتري', 'وارث', 'موهوب له');
  if v_held > v_parcel.area_feddan + 0.000001 then
    raise exception 'holders total (%) exceeds parcel area (%)', v_held, v_parcel.area_feddan;
  end if;

  insert into public.transactions (id, parcel_id, type, transaction_date, notes)
  values (v_tx, p_parcel_id, p_type, p_date, nullif(p_notes, ''));

  insert into public.transaction_parties (transaction_id, owner_id, role, area_feddan)
  select v_tx, (x->>'owner_id')::uuid, x->>'role', (x->>'area')::numeric
  from jsonb_array_elements(p_parties) x;

  if p_contract is not null and p_contract <> '{}'::jsonb then
    insert into public.contracts (transaction_id, contract_number, contract_date, notary_office, price, content)
    values (v_tx,
            nullif(p_contract->>'contract_number', ''),
            nullif(p_contract->>'contract_date', '')::date,
            nullif(p_contract->>'notary_office', ''),
            nullif(p_contract->>'price', '')::numeric,
            nullif(p_contract->>'content', ''));
  end if;

  return v_tx;
end;
$$;

revoke execute on function public.record_transfer(uuid, text, date, text, jsonb, jsonb) from anon, public;
grant execute on function public.record_transfer(uuid, text, date, text, jsonb, jsonb) to authenticated;
