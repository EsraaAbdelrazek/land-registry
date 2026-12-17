-- Areas in Egyptian land units: 1 فدان = 24 قيراط, 1 قيراط = 24 سهم (1 فدان = 576 سهم).
-- The whole number of سهم (area_sahm) is the exact source of truth; area_feddan is kept
-- (derived from it by a trigger) so existing views, reports and queries keep working.

alter table public.parcels             add column if not exists area_sahm integer;
alter table public.transaction_parties add column if not exists area_sahm integer;

update public.parcels             set area_sahm = round(area_feddan * 576) where area_sahm is null;
update public.transaction_parties set area_sahm = round(area_feddan * 576) where area_sahm is null;

-- Keep area_sahm and area_feddan in step. Writers may send either one:
-- area_sahm wins when given (or changed); otherwise area_feddan is rounded to the nearest سهم.
create or replace function public.sync_area_sahm() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.area_sahm is null then new.area_sahm := round(new.area_feddan * 576); end if;
  elsif new.area_sahm is not distinct from old.area_sahm and new.area_feddan is distinct from old.area_feddan then
    new.area_sahm := round(new.area_feddan * 576);
  end if;
  new.area_feddan := new.area_sahm::numeric / 576;
  return new;
end $$;

drop trigger if exists parcels_area_sahm on public.parcels;
create trigger parcels_area_sahm before insert or update of area_feddan, area_sahm on public.parcels
  for each row execute function public.sync_area_sahm();
drop trigger if exists parties_area_sahm on public.transaction_parties;
create trigger parties_area_sahm before insert or update of area_feddan, area_sahm on public.transaction_parties
  for each row execute function public.sync_area_sahm();

alter table public.parcels             alter column area_sahm set not null;
alter table public.transaction_parties alter column area_sahm set not null;
alter table public.parcels             add constraint parcels_area_sahm_positive check (area_sahm > 0);
alter table public.transaction_parties add constraint parties_area_sahm_nonneg check (area_sahm >= 0);

-- "2 فدان 5 قيراط 12 سهم"
create or replace function public.fks_text(s integer) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(s, 0) = 0 then '0' else
    concat_ws(' ',
      case when s / 576 > 0 then (s / 576) || ' فدان' end,
      case when (s % 576) / 24 > 0 then ((s % 576) / 24) || ' قيراط' end,
      case when s % 24 > 0 then (s % 24) || ' سهم' end)
  end
$$;
grant execute on function public.fks_text(integer) to anon, authenticated;

-- Transfers: parties may give their area as whole سهم ("sahm") or as feddan ("area");
-- the area check is done in whole سهم so there is no rounding error.
create or replace function public.record_transfer(p_parcel_id uuid, p_type text, p_date date, p_notes text, p_parties jsonb, p_contract jsonb default null)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_parcel public.parcels;
  v_tx uuid := gen_random_uuid();
  v_held bigint;
begin
  if not public.is_admin() then
    raise exception 'only admins can record transactions';
  end if;

  select * into v_parcel from public.parcels where id = p_parcel_id;
  if not found then raise exception 'parcel not found'; end if;
  if v_parcel.status <> 'active' then raise exception 'parcel is not active'; end if;
  if jsonb_array_length(coalesce(p_parties, '[]'::jsonb)) = 0 then raise exception 'no parties'; end if;

  select coalesce(sum(coalesce((x->>'sahm')::integer, round((x->>'area')::numeric * 576)::integer)), 0) into v_held
  from jsonb_array_elements(p_parties) x
  where x->>'role' in ('مالك', 'مشتري', 'وارث', 'موهوب له');
  if v_held > v_parcel.area_sahm then
    raise exception 'holders total (%) exceeds parcel area (%)', public.fks_text(v_held::integer), public.fks_text(v_parcel.area_sahm);
  end if;

  insert into public.transactions (id, parcel_id, type, transaction_date, notes)
  values (v_tx, p_parcel_id, p_type, p_date, nullif(p_notes, ''));

  insert into public.transaction_parties (transaction_id, owner_id, role, area_sahm)
  select v_tx, (x->>'owner_id')::uuid, x->>'role',
         coalesce((x->>'sahm')::integer, round((x->>'area')::numeric * 576)::integer)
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
revoke execute on function public.record_transfer(uuid, text, date, text, jsonb, jsonb) from public, anon;
grant execute on function public.record_transfer(uuid, text, date, text, jsonb, jsonb) to authenticated;

-- Search results show parcel areas in فدان/قيراط/سهم
create or replace function public.search_all(q text, max_results integer default 40)
returns table(kind text, id uuid, title text, subtitle text, parcel_id uuid)
language sql stable security definer set search_path = '' as $$
  with d as (
    select nq,
           case when nq ~ '^\d+$' then nq::bigint end as num,
           public.can_read() as staff
    from (select replace(replace(public.ar_norm(q), '%', ''), '_', '') as nq) n
  )
  select * from (
    select 'owner'::text, o.id, o.full_name,
           case when d.staff then o.national_id else '' end, null::uuid
    from public.owners o, d
    where length(d.nq) >= 2
      and (public.ar_norm(o.full_name) like '%' || d.nq || '%'
           or (d.staff and (public.ar_norm(o.national_id) like '%' || d.nq || '%'
                            or public.ar_norm(coalesce(o.phone, '')) like '%' || d.nq || '%')))

    union all
    select 'parcel', p.id, 'قطعة رقم ' || p.parcel_number,
           coalesce(b.name, '') || ' — ' || public.fks_text(p.area_sahm), p.id
    from public.parcels p
    left join public.branches b on b.id = p.branch_id, d
    where (d.num is not null and p.parcel_number = d.num)
       or (d.nq ~ '\d' and public.ar_norm(coalesce(b.name, '') || ' ' || p.parcel_number) like '%' || d.nq || '%')

    union all
    select 'contract', c.id,
           'عقد ' || coalesce(c.contract_number, 'بدون رقم'),
           coalesce(c.notary_office, '') || ' — قطعة ' || p.parcel_number, p.id
    from public.contracts c
    join public.transactions t on t.id = c.transaction_id
    join public.parcels p on p.id = t.parcel_id, d
    where length(d.nq) >= 2
      and (public.ar_norm(coalesce(c.contract_number, '')) like '%' || d.nq || '%'
           or public.ar_norm(coalesce(c.notary_office, '')) like '%' || d.nq || '%')

    union all
    select 'branch', null::uuid, b.name, coalesce(b.description, ''), null::uuid
    from public.branches b, d
    where length(d.nq) >= 2 and public.ar_norm(b.name) like '%' || d.nq || '%'
  ) r
  limit greatest(1, least(max_results, 200));
$$;
grant execute on function public.search_all(text, integer) to anon, authenticated;
