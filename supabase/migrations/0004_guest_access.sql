-- Guest access: anyone (not logged in = "anon" role) can read the registry,
-- but owners' personal data (national ID, phone, address) stays hidden.
-- Admins / retrievers (logged in, with a role) still see everything.

-- 1. Guests may read the registry tables
do $$
declare t text;
begin
  foreach t in array array['branches','parcels','transactions','transaction_parties','contracts','owners'] loop
    execute format('create policy "%1$s: guest read" on public.%1$I for select to anon using (true)', t);
  end loop;
end $$;

-- 2. ...but on owners only the name columns. Column privileges are enforced by
--    Postgres itself, so national_id / phone / address cannot be read as a guest.
revoke select on public.owners from anon;
grant select (id, full_name, created_at) on public.owners to anon;

-- 3. Current holdings view no longer carries national_id (guests use it too)
drop view if exists public.current_holdings;
create view public.current_holdings
with (security_invoker = true)
as
with latest as (
  select distinct on (t.parcel_id)
         t.parcel_id, t.id as transaction_id, t.type, t.transaction_date
  from public.transactions t
  order by t.parcel_id, t.transaction_date desc, t.created_at desc
)
select p.id            as parcel_id,
       p.parcel_number,
       p.branch_id,
       b.name          as branch_name,
       p.area_feddan   as parcel_area,
       p.status,
       l.transaction_id,
       l.type          as last_tx_type,
       l.transaction_date as last_tx_date,
       tp.owner_id,
       o.full_name,
       tp.role,
       tp.area_feddan  as share_feddan
from public.parcels p
left join public.branches b on b.id = p.branch_id
left join latest l on l.parcel_id = p.id
left join public.transaction_parties tp
       on tp.transaction_id = l.transaction_id
      and tp.role in ('مالك', 'مشتري', 'وارث', 'موهوب له')
left join public.owners o on o.id = tp.owner_id;

grant select on public.current_holdings to anon, authenticated;

-- 4. Search: guests search names, parcels, contracts, branches;
--    staff (admin/retriever) can also search by national ID / phone and see the ID.
--    Security definer so the national-ID check can run for staff only;
--    the function itself decides what each caller may see.
create or replace function public.search_all(q text, max_results int default 40)
returns table (kind text, id uuid, title text, subtitle text, parcel_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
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
           coalesce(b.name, '') || ' — ' || p.area_feddan || ' فدان', p.id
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

-- 5. Reports: same numbers, top holders without national ID
create or replace function public.report_summary()
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select json_build_object(
    'by_branch', (
      select coalesce(json_agg(x order by x.branch_id), '[]'::json) from (
        select b.id as branch_id, b.name,
               count(p.id) filter (where p.status = 'active')   as active_count,
               coalesce(sum(p.area_feddan) filter (where p.status = 'active'), 0) as active_area,
               count(p.id) filter (where p.status = 'split')    as split_count,
               count(p.id) filter (where p.status = 'archived') as archived_count
        from public.branches b
        left join public.parcels p on p.branch_id = b.id
        group by b.id, b.name
      ) x),
    'tx_by_month', (
      select coalesce(json_agg(x order by x.month), '[]'::json) from (
        select to_char(date_trunc('month', t.transaction_date), 'YYYY-MM') as month,
               t.type, count(*) as n
        from public.transactions t
        where t.transaction_date >= (date_trunc('month', current_date) - interval '11 months')
        group by 1, 2
      ) x),
    'tx_by_type', (
      select coalesce(json_agg(x order by x.n desc), '[]'::json) from (
        select t.type, count(*) as n from public.transactions t group by t.type
      ) x),
    'without_holders', (
      select coalesce(json_agg(x order by x.branch_name, x.parcel_number), '[]'::json) from (
        select distinct h.parcel_id, h.parcel_number, h.branch_name, h.parcel_area
        from public.current_holdings h
        where h.status = 'active'
          and not exists (select 1 from public.current_holdings h2
                          where h2.parcel_id = h.parcel_id and h2.owner_id is not null)
      ) x),
    'top_holders', (
      select coalesce(json_agg(x), '[]'::json) from (
        select h.owner_id, h.full_name,
               count(distinct h.parcel_id) as parcels, sum(h.share_feddan) as area
        from public.current_holdings h
        where h.status = 'active' and h.owner_id is not null
        group by h.owner_id, h.full_name
        order by sum(h.share_feddan) desc
        limit 10
      ) x),
    'totals', json_build_object(
      'parcels_active', (select count(*) from public.parcels where status = 'active'),
      'area_active', (select coalesce(sum(area_feddan), 0) from public.parcels where status = 'active'),
      'owners', (select count(*) from public.owners),
      'transactions', (select count(*) from public.transactions)
    )
  );
$$;

grant execute on function public.search_all(text, int), public.report_summary(), public.ar_norm(text) to anon, authenticated;
