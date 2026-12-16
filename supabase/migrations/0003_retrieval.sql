-- Retrieval features: Arabic-aware search, current holdings, reports.
-- Everything runs with the caller's permissions (security invoker), so the
-- admin/retriever rules from 0002 still decide who can see what.

-- 1. Arabic normalisation: drop diacritics and tatweel, unify alef/yaa/taa
--    marbuta forms, convert Arabic-Indic digits, collapse spaces, lower-case.
create or replace function public.ar_norm(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(
    translate(
      regexp_replace(coalesce(t, ''), '[ً-ْٰـ]', '', 'g'),
      'أإآٱىةؤئ٠١٢٣٤٥٦٧٨٩',
      'اااايهوي0123456789'
    ),
    '\s+', ' ', 'g'
  )));
$$;

create index if not exists owners_full_name_norm_idx on public.owners (public.ar_norm(full_name));
create index if not exists parcels_branch_number_idx on public.parcels (branch_id, parcel_number);
create index if not exists transactions_parcel_date_idx on public.transactions (parcel_id, transaction_date desc, created_at desc);
create index if not exists parties_owner_idx on public.transaction_parties (owner_id);
create index if not exists parties_tx_idx on public.transaction_parties (transaction_id);
create index if not exists parcels_root_idx on public.parcels (root_id);

-- 2. Current holders of every parcel = holder-type parties of its latest transaction
create or replace view public.current_holdings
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
       o.national_id,
       tp.role,
       tp.area_feddan  as share_feddan
from public.parcels p
left join public.branches b on b.id = p.branch_id
left join latest l on l.parcel_id = p.id
left join public.transaction_parties tp
       on tp.transaction_id = l.transaction_id
      and tp.role in ('مالك', 'مشتري', 'وارث', 'موهوب له')
left join public.owners o on o.id = tp.owner_id;

grant select on public.current_holdings to authenticated;
revoke all on public.current_holdings from anon;

-- 3. One search box across owners, parcels, contracts and branches
create or replace function public.search_all(q text, max_results int default 40)
returns table (kind text, id uuid, title text, subtitle text, parcel_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  with n as (
    select replace(replace(public.ar_norm(q), '%', ''), '_', '') as nq
  ),
  d as (
    select nq, case when nq ~ '^\d+$' then nq::bigint end as num from n
  )
  select * from (
    -- owners: by name (normalised), national ID or phone
    select 'owner'::text, o.id, o.full_name, o.national_id, null::uuid
    from public.owners o, d
    where length(d.nq) >= 2
      and (public.ar_norm(o.full_name) like '%' || d.nq || '%'
           or o.national_id like '%' || d.nq || '%'
           or coalesce(o.phone, '') like '%' || d.nq || '%')

    union all
    -- parcels: by exact parcel number, or "branch name + number"
    select 'parcel', p.id, 'قطعة رقم ' || p.parcel_number,
           coalesce(b.name, '') || ' — ' || p.area_feddan || ' فدان', p.id
    from public.parcels p
    left join public.branches b on b.id = p.branch_id, d
    where (d.num is not null and p.parcel_number = d.num)
       or (d.nq ~ '\d' and public.ar_norm(coalesce(b.name, '') || ' ' || p.parcel_number) like '%' || d.nq || '%')

    union all
    -- contracts: by contract number or notary office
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
    -- branches
    select 'branch', null::uuid, b.name, coalesce(b.description, ''), null::uuid
    from public.branches b, d
    where length(d.nq) >= 2 and public.ar_norm(b.name) like '%' || d.nq || '%'
  ) r
  limit greatest(1, least(max_results, 200));
$$;

-- 4. Report numbers in one call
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
        select h.owner_id, h.full_name, h.national_id,
               count(distinct h.parcel_id) as parcels, sum(h.share_feddan) as area
        from public.current_holdings h
        where h.status = 'active' and h.owner_id is not null
        group by h.owner_id, h.full_name, h.national_id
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

revoke execute on function public.search_all(text, int), public.report_summary() from anon, public;
grant execute on function public.search_all(text, int), public.report_summary() to authenticated;
grant execute on function public.ar_norm(text) to authenticated;
