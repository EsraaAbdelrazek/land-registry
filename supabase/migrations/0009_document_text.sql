-- Text read from scanned documents (OCR), so contracts can be found by the names written in them.
alter table public.documents add column if not exists ocr_text text;

-- Admins may correct the text (no other column is meant to change after upload).
drop policy if exists "documents: admin update" on public.documents;
create policy "documents: admin update" on public.documents for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
revoke update on public.documents from authenticated;
grant update (ocr_text) on public.documents to authenticated;

-- Search: add documents (staff only — guests never see documents).
-- For a document linked only to an owner, id = owner id and parcel_id is null.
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
    select 'document',
           case when coalesce(doc.parcel_id, t.parcel_id) is null then doc.owner_id else doc.id end,
           doc.doc_type || coalesce(' — قطعة ' || p.parcel_number, ''),
           -- a short piece of the text around the match
           regexp_replace(substr(doc.ocr_text,
                  greatest(1, strpos(public.ar_norm(doc.ocr_text), d.nq) - 40), 120), '\s+', ' ', 'g'),
           coalesce(doc.parcel_id, t.parcel_id)
    from public.documents doc
    left join public.transactions t on t.id = doc.transaction_id
    left join public.parcels p on p.id = coalesce(doc.parcel_id, t.parcel_id), d
    where d.staff and length(d.nq) >= 3 and doc.ocr_text is not null
      and public.ar_norm(doc.ocr_text) like '%' || d.nq || '%'

    union all
    select 'branch', null::uuid, b.name, coalesce(b.description, ''), null::uuid
    from public.branches b, d
    where length(d.nq) >= 2 and public.ar_norm(b.name) like '%' || d.nq || '%'
  ) r
  limit greatest(1, least(max_results, 200));
$$;
grant execute on function public.search_all(text, integer) to anon, authenticated;
