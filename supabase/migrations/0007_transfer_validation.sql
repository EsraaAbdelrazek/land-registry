-- Server-side integrity rules for ownership transfers (found by the test suite, see supabase/tests).
-- Before: the database only checked that the owners' total did not exceed the parcel area.
-- Now record_transfer also refuses:
--   * an operation dated before the parcel's last operation (it would never become "current")
--   * a "giver" (بائع/مورّث/واهب/متنازل) who is not a current owner of the parcel
--   * a giver giving more than they own
--   * a current owner losing land without giving it (e.g. left out of the record)
--   * a change in the parcel's total held area (land appearing or vanishing)
--   * an operation that transfers nothing
-- and it stamps created_at with clock_timestamp() so same-day operations keep their order.
-- Error messages are in Arabic so the screen can show them as they are.

create or replace function public.record_transfer(p_parcel_id uuid, p_type text, p_date date, p_notes text, p_parties jsonb, p_contract jsonb default null)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_parcel public.parcels;
  v_tx uuid := gen_random_uuid();
  v_last_tx uuid;
  v_last_date date;
  v_before bigint := 0;
  v_after bigint;
  v_given bigint;
  r record;
begin
  if not public.is_admin() then
    raise exception 'only admins can record transactions';
  end if;

  select * into v_parcel from public.parcels where id = p_parcel_id for update;
  if not found then raise exception 'parcel not found'; end if;
  if v_parcel.status <> 'active' then raise exception 'parcel is not active'; end if;
  if jsonb_array_length(coalesce(p_parties, '[]'::jsonb)) = 0 then raise exception 'no parties'; end if;
  if p_date is null then raise exception 'تاريخ العملية مطلوب'; end if;

  -- the parties, one row each, amounts in whole سهم
  create temp table if not exists _rt_parties (owner_id uuid, role text, sahm bigint) on commit drop;
  truncate _rt_parties;
  insert into _rt_parties
  select (x->>'owner_id')::uuid, x->>'role',
         coalesce((x->>'sahm')::bigint, round((x->>'area')::numeric * 576)::bigint)
  from jsonb_array_elements(p_parties) x;

  if exists (select 1 from _rt_parties where owner_id is null or sahm is null or sahm < 0) then
    raise exception 'بيانات أطراف العملية غير مكتملة';
  end if;

  -- current owners = holders of the parcel's latest operation
  select t.id, t.transaction_date into v_last_tx, v_last_date
  from public.transactions t where t.parcel_id = p_parcel_id
  order by t.transaction_date desc, t.created_at desc limit 1;

  if v_last_date is not null and p_date < v_last_date then
    raise exception 'تاريخ العملية (%) قبل آخر عملية مسجّلة على القطعة (%). سجّل العمليات بترتيبها الزمني.', p_date, v_last_date;
  end if;

  create temp table if not exists _rt_before (owner_id uuid primary key, sahm bigint) on commit drop;
  truncate _rt_before;
  if v_last_tx is not null then
    insert into _rt_before
    select tp.owner_id, sum(tp.area_sahm) from public.transaction_parties tp
    where tp.transaction_id = v_last_tx and tp.role in ('مالك', 'مشتري', 'وارث', 'موهوب له')
    group by tp.owner_id;
  end if;
  select coalesce(sum(sahm), 0) into v_before from _rt_before;

  select coalesce(sum(sahm), 0) into v_given from _rt_parties where role in ('بائع', 'مورّث', 'واهب', 'متنازل');
  select coalesce(sum(sahm), 0) into v_after from _rt_parties where role in ('مالك', 'مشتري', 'وارث', 'موهوب له');

  if v_after > v_parcel.area_sahm then
    raise exception 'holders total (%) exceeds parcel area (%)', public.fks_text(v_after::integer), public.fks_text(v_parcel.area_sahm);
  end if;

  if v_before > 0 then
    if v_given = 0 then
      raise exception 'لا توجد مساحة منقولة في هذه العملية';
    end if;
    -- givers must be current owners and cannot give more than they own;
    -- current owners cannot lose land they did not give
    for r in
      select coalesce(b.owner_id, g.owner_id) as owner_id, coalesce(b.sahm, 0) as before_sahm,
             coalesce(g.given, 0) as given, coalesce(g.kept, 0) as after_sahm
      from _rt_before b
      full join (select owner_id,
                        sum(sahm) filter (where role in ('بائع', 'مورّث', 'واهب', 'متنازل')) as given,
                        sum(sahm) filter (where role in ('مالك', 'مشتري', 'وارث', 'موهوب له')) as kept
                 from _rt_parties group by owner_id) g on g.owner_id = b.owner_id
    loop
      if r.given > 0 and r.before_sahm = 0 then
        raise exception 'الطرف المتنازل (%) ليس من الملاك الحاليين للقطعة',
          (select full_name from public.owners where id = r.owner_id);
      end if;
      if r.given > r.before_sahm then
        raise exception '% يتنازل عن % وحصته % فقط',
          (select full_name from public.owners where id = r.owner_id), public.fks_text(r.given::integer), public.fks_text(r.before_sahm::integer);
      end if;
      if r.after_sahm + r.given < r.before_sahm then
        raise exception 'حصة % ستنقص بمقدار % دون أن يكون طرفاً متنازلاً في العملية',
          (select full_name from public.owners where id = r.owner_id), public.fks_text((r.before_sahm - r.after_sahm - r.given)::integer);
      end if;
    end loop;
    if v_after <> v_before then
      raise exception 'مجموع حصص الملاك بعد العملية (%) لا يساوي مجموعها قبلها (%)',
        public.fks_text(v_after::integer), public.fks_text(v_before::integer);
    end if;
  end if;

  -- clock_timestamp(), not now(): two operations on the same date inside one database
  -- transaction would otherwise get the same created_at and their order would be undefined
  insert into public.transactions (id, parcel_id, type, transaction_date, notes, created_at)
  values (v_tx, p_parcel_id, p_type, p_date, nullif(p_notes, ''), clock_timestamp());

  insert into public.transaction_parties (transaction_id, owner_id, role, area_sahm)
  select v_tx, owner_id, role, sahm from _rt_parties;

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
