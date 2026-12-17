-- =====================================================================================
-- Database scenario tests — سجل الأراضي الزراعية
-- Run the whole file in the Supabase SQL editor (or via psql / the Supabase MCP).
-- Everything runs inside one block that ALWAYS ends with an error, so every change is
-- rolled back: it is safe to run against the real database.
-- Read the result in the error message: one line per check, PASS or FAIL, and a summary.
-- Needs: at least one user with role 'admin' in public.profiles.
-- =====================================================================================
do $$
declare
  adm uuid; p uuid := gen_random_uuid(); t0 uuid := gen_random_uuid();
  A uuid := gen_random_uuid(); B uuid := gen_random_uuid(); C uuid := gen_random_uuid(); D uuid := gen_random_uuid();
  E uuid := gen_random_uuid(); F uuid := gen_random_uuid(); G uuid := gen_random_uuid(); X uuid := gen_random_uuid(); Y uuid := gen_random_uuid();
  rep text := ''; passed int := 0; failed int := 0; n bigint;
begin
  select id into adm from public.profiles where role = 'admin' limit 1;
  if adm is null then raise exception 'TEST SETUP: no admin user in public.profiles'; end if;

  -- act as the admin, through the same permission checks the app uses
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- ---------- fixture: a 24-feddan parcel with three owners (shares in فدان/قيراط/سهم) ----------
  insert into public.owners(id, full_name, national_id) values
    (A,'TEST-A','19900000000001'),(B,'TEST-B','19900000000002'),(C,'TEST-C','19900000000003'),(D,'TEST-D','19900000000004'),
    (E,'TEST-E','19900000000005'),(F,'TEST-F','19900000000006'),(G,'TEST-G','19900000000007'),(X,'TEST-X','19900000000008'),(Y,'TEST-Y','19900000000009');
  insert into public.parcels(id, branch_id, parcel_number, root_id, area_sahm, status) values (p, 4, 99001, p, 13824, 'active');
  insert into public.transactions(id, parcel_id, type, transaction_date, created_at) values (t0, p, 'تسجيل أولي', '2015-01-01', '2015-01-01');
  insert into public.transaction_parties(transaction_id, owner_id, role, area_sahm) values (t0, A, 'مالك', 5883), (t0, B, 'مالك', 4032), (t0, C, 'مالك', 3909);

  -- ---------- 1. units ----------
  select area_feddan * 576 into n from public.parcels where id = p;
  if n = 13824 then passed := passed + 1; rep := rep || E'PASS U1 area_feddan derived from area_sahm (24 فدان)\n';
  else failed := failed + 1; rep := rep || E'FAIL U1 area_feddan derived from area_sahm\n'; end if;
  if public.fks_text(5883) = '10 فدان 5 قيراط 3 سهم' then passed := passed + 1; rep := rep || E'PASS U2 fks_text formats فدان/قيراط/سهم\n';
  else failed := failed + 1; rep := rep || 'FAIL U2 fks_text: ' || public.fks_text(5883) || E'\n'; end if;

  -- ---------- 2. valid operations must succeed ----------
  begin
    perform public.record_transfer(p, 'بيع', '2016-01-01', '', jsonb_build_array(
      jsonb_build_object('owner_id',A,'role','بائع','sahm',48), jsonb_build_object('owner_id',A,'role','مالك','sahm',5835),
      jsonb_build_object('owner_id',B,'role','مالك','sahm',4032), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',D,'role','مشتري','sahm',48)));
    passed := passed + 1; rep := rep || E'PASS V1 partial sale of 2 قيراط\n';
  exception when others then failed := failed + 1; rep := rep || 'FAIL V1 partial sale: ' || sqlerrm || E'\n'; end;

  begin
    perform public.record_transfer(p, 'ميراث', '2018-05-05', '', jsonb_build_array(
      jsonb_build_object('owner_id',B,'role','مورّث','sahm',4032),
      jsonb_build_object('owner_id',A,'role','مالك','sahm',5835), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',D,'role','مالك','sahm',48),
      jsonb_build_object('owner_id',E,'role','وارث','sahm',1613), jsonb_build_object('owner_id',G,'role','وارث','sahm',1613),
      jsonb_build_object('owner_id',F,'role','وارث','sahm',806)));
    passed := passed + 1; rep := rep || E'PASS V2 uneven inheritance 2:2:1 with rounding\n';
  exception when others then failed := failed + 1; rep := rep || 'FAIL V2 inheritance: ' || sqlerrm || E'\n'; end;

  begin
    perform public.record_transfer(p, 'هبة', '2020-02-02', '', jsonb_build_array(
      jsonb_build_object('owner_id',D,'role','واهب','sahm',48),
      jsonb_build_object('owner_id',A,'role','مالك','sahm',5835), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',806), jsonb_build_object('owner_id',F,'role','موهوب له','sahm',48)));
    passed := passed + 1; rep := rep || E'PASS V3 gift to an existing owner\n';
  exception when others then failed := failed + 1; rep := rep || 'FAIL V3 gift: ' || sqlerrm || E'\n'; end;

  begin
    perform public.record_transfer(p, 'بيع', '2020-02-02', '', jsonb_build_array(
      jsonb_build_object('owner_id',A,'role','بائع','sahm',5835),
      jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',854), jsonb_build_object('owner_id',Y,'role','مشتري','sahm',5835)));
    passed := passed + 1; rep := rep || E'PASS V4 full sale on the same date as the previous operation\n';
  exception when others then failed := failed + 1; rep := rep || 'FAIL V4 same-day sale: ' || sqlerrm || E'\n'; end;

  select sum(round(share_feddan * 576)) into n from public.current_holdings where parcel_id = p;
  if n = 13824 then passed := passed + 1; rep := rep || E'PASS C1 land conserved: current shares = 24 فدان\n';
  else failed := failed + 1; rep := rep || 'FAIL C1 current shares total ' || n || E' sahm\n'; end if;
  select count(*) into n from public.current_holdings where parcel_id = p and owner_id = A;
  if n = 0 then passed := passed + 1; rep := rep || E'PASS C2 owner who sold everything is no longer current\n';
  else failed := failed + 1; rep := rep || E'FAIL C2 seller still listed as current\n'; end if;

  -- ---------- 3. invalid operations must be rejected ----------
  -- each attempt runs in its own sub-block; if it is accepted we roll it back ourselves
  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',X,'role','بائع','sahm',576),
      jsonb_build_object('owner_id',Y,'role','مالك','sahm',5835-576), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',854), jsonb_build_object('owner_id',D,'role','مشتري','sahm',576)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R1 a non-owner "sells" and a real owner silently loses land — accepted\n';
    else passed := passed + 1; rep := rep || 'PASS R1 non-owner seller rejected: ' || sqlerrm || E'\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',Y,'role','بائع','sahm',24), jsonb_build_object('owner_id',Y,'role','مالك','sahm',5811),
      jsonb_build_object('owner_id',X,'role','مشتري','sahm',24)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R2 a sale that leaves co-owners out — accepted\n';
    else passed := passed + 1; rep := rep || 'PASS R2 co-owners left out rejected: ' || sqlerrm || E'\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2000-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',Y,'role','بائع','sahm',24), jsonb_build_object('owner_id',Y,'role','مالك','sahm',5811),
      jsonb_build_object('owner_id',C,'role','مالك','sahm',3909), jsonb_build_object('owner_id',E,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',G,'role','مالك','sahm',1613), jsonb_build_object('owner_id',F,'role','مالك','sahm',854),
      jsonb_build_object('owner_id',X,'role','مشتري','sahm',24)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R3 back-dated operation — accepted (it would never show as current)\n';
    else passed := passed + 1; rep := rep || 'PASS R3 back-dated operation rejected: ' || sqlerrm || E'\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',Y,'role','بائع','sahm',6000), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',854-165), jsonb_build_object('owner_id',X,'role','مشتري','sahm',6000)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R4 owner sells more than his share — accepted\n';
    else passed := passed + 1; rep := rep || 'PASS R4 selling more than the share rejected: ' || sqlerrm || E'\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',Y,'role','مالك','sahm',5835), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',854), jsonb_build_object('owner_id',X,'role','مشتري','sahm',1)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R5 owners total 1 سهم over the parcel area — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS R5 1 سهم over the parcel area rejected\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(
      jsonb_build_object('owner_id',Y,'role','مالك','sahm',5835), jsonb_build_object('owner_id',C,'role','مالك','sahm',3909),
      jsonb_build_object('owner_id',E,'role','مالك','sahm',1613), jsonb_build_object('owner_id',G,'role','مالك','sahm',1613),
      jsonb_build_object('owner_id',F,'role','مالك','sahm',854)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R6 an operation that transfers nothing — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS R6 empty operation rejected\n'; end if; end;

  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(jsonb_build_object('owner_id',X,'role','مشتري','sahm',-5)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R7 negative area — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS R7 negative area rejected\n'; end if; end;

  update public.parcels set status = 'split' where id = p;
  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(jsonb_build_object('owner_id',X,'role','مشتري','sahm',1)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL R8 transfer on a split parcel — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS R8 transfer on a split parcel rejected\n'; end if; end;
  update public.parcels set status = 'active' where id = p;

  -- ---------- 4. boundaries ----------
  begin
    update public.parcels set boundaries = '{"north":{"length":120,"border":"طريق"},"west":{"length":80,"border":null}}' where id = p;
    passed := passed + 1; rep := rep || E'PASS B1 boundaries saved\n';
  exception when others then failed := failed + 1; rep := rep || 'FAIL B1 boundaries: ' || sqlerrm || E'\n'; end;
  begin
    update public.parcels set boundaries = '{"up":{"length":1}}' where id = p;
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL B2 unknown side name — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS B2 unknown side name rejected\n'; end if; end;

  -- ---------- 5. document text (OCR) search ----------
  insert into public.documents(parcel_id, doc_type, file_path, file_name, ocr_text)
    values (p, 'عقد بيع', 'test/' || p || '.jpg', 'x.jpg', 'تم الاتفاق بين السيد زكريا أحمد إبراهيم والسيد TEST-B على بيع');
  select count(*) into n from public.search_all('احمد ابراهيم', 50) where kind = 'document' and parcel_id = p;
  if n = 1 then passed := passed + 1; rep := rep || E'PASS O1 staff find a contract by a name written in it (أ/إ/ا treated alike)\n';
  else failed := failed + 1; rep := rep || E'FAIL O1 document text search found ' || n || E'\n'; end if;
  update public.documents set ocr_text = 'نص مصحح' where parcel_id = p;
  select count(*) into n from public.documents where parcel_id = p and ocr_text = 'نص مصحح';
  if n = 1 then passed := passed + 1; rep := rep || E'PASS O2 admin can correct the document text\n';
  else failed := failed + 1; rep := rep || E'FAIL O2 admin could not correct the text\n'; end if;
  begin
    update public.documents set file_path = 'elsewhere.jpg' where parcel_id = p;
    failed := failed + 1; rep := rep || E'FAIL O3 admin can change a document''s file path\n';
  exception when insufficient_privilege then passed := passed + 1; rep := rep || E'PASS O3 only the text of a document can be changed after upload\n'; end;
  update public.documents set ocr_text = 'زكريا أحمد إبراهيم' where parcel_id = p;

  -- ---------- 6. permissions ----------
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin perform public.record_transfer(p,'بيع','2021-01-01','',jsonb_build_array(jsonb_build_object('owner_id',X,'role','مشتري','sahm',1)));
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL P1 guest records a transfer — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS P1 guest cannot record transfers\n'; end if; end;
  begin insert into public.transaction_parties(transaction_id, owner_id, role, area_sahm) values (t0, X, 'مالك', 1);
    raise exception 'ACCEPTED';
  exception when others then
    if sqlerrm = 'ACCEPTED' then failed := failed + 1; rep := rep || E'FAIL P2 guest writes to tables — accepted\n';
    else passed := passed + 1; rep := rep || E'PASS P2 guest cannot write to tables\n'; end if; end;
  begin
    select count(*) into n from public.owners where national_id is not null;
    failed := failed + 1; rep := rep || E'FAIL P3 guest can read national IDs\n';
  exception when others then passed := passed + 1; rep := rep || E'PASS P3 guest cannot read national IDs\n'; end;
  begin
    select count(*) into n from public.documents;
    if n = 0 then passed := passed + 1; rep := rep || E'PASS P4 guest sees no scanned documents\n';
    else failed := failed + 1; rep := rep || E'FAIL P4 guest can see documents\n'; end if;
  exception when insufficient_privilege then passed := passed + 1; rep := rep || E'PASS P4 guest has no access to scanned documents\n'; end;

  select count(*) into n from public.search_all('زكريا احمد', 50) where kind = 'document';
  if n = 0 then passed := passed + 1; rep := rep || E'PASS P5 guest search never shows document text\n';
  else failed := failed + 1; rep := rep || E'FAIL P5 guest search shows document text\n'; end if;

  raise exception E'TEST REPORT — % passed, % failed (all changes rolled back)\n%', passed, failed, rep;
end $$;
