import React, { useEffect, useState } from 'react';
import { supabase, errMsg, HOLDER_ROLES, PARCEL_STATUS } from '../supabase.js';
import { fmtArea, fmtDate, holdersAt, SIDES } from '../components.jsx';

export default function PrintParcel({ id, staff, printedBy }) {
  const [parcel, setParcel] = useState(null);
  const [txs, setTxs] = useState([]);
  const [parent, setParent] = useState(null);
  const [error, setError] = useState('');
  const [printedAt] = useState(() => new Date());

  useEffect(() => {
    (async () => {
      const { data: p, error } = await supabase.from('parcels').select('*, branches(name)').eq('id', id).maybeSingle();
      if (error || !p) { setError(error ? errMsg(error) : 'القطعة غير موجودة'); return; }
      setParcel(p);
      const [{ data: t }, par] = await Promise.all([
        supabase.from('transactions')
          .select(`*, transaction_parties(*, owners(${staff ? 'full_name, national_id' : 'full_name'})), contracts(*)`)
          .eq('parcel_id', id).order('transaction_date', { ascending: false }).order('created_at', { ascending: false }),
        p.parent_id ? supabase.from('parcels').select('parcel_number').eq('id', p.parent_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      setTxs(t || []); setParent(par.data);
    })();
  }, [id]);

  if (error) return <div className="print-page"><div className="error">{error}</div></div>;
  if (!parcel) return <div className="print-page muted">جارِ التحميل…</div>;

  const { holders } = holdersAt(txs, null, HOLDER_ROLES);
  const chain = [...txs].reverse();
  const pad = (n) => String(n).padStart(2, '0');
  const d = printedAt;
  const ref = `LR-${parcel.branch_id}-${parcel.parcel_number}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;

  return (
    <div className="print-page">
      <div className="no-print row print-actions">
        <button onClick={() => window.print()}>🖨 طباعة / حفظ PDF</button>
        <a href={'#/parcels/' + parcel.id}>رجوع إلى القطعة</a>
      </div>

      <header className="print-head">
        <div>
          <h1>بيان ملكية قطعة أرض زراعية</h1>
          <div className="muted">سجل الأراضي الزراعية — {parcel.branches?.name}</div>
        </div>
        <div className="print-ref">
          <div>رقم المرجع: <b dir="ltr">{ref}</b></div>
          <div>تاريخ الاستخراج: {d.toLocaleString('ar-EG')}</div>
        </div>
      </header>

      <h2>أولاً: بيانات القطعة</h2>
      <table className="kv">
        <tbody>
          <tr><th>الفرع</th><td>{parcel.branches?.name}</td><th>رقم القطعة</th><td>{parcel.parcel_number}</td></tr>
          <tr><th>المساحة</th><td>{fmtArea(parcel.area_feddan)}</td><th>الحالة</th><td>{PARCEL_STATUS[parcel.status] || parcel.status}</td></tr>
          <tr><th>الأصل</th><td colSpan={3}>{parent ? `ناتجة عن تقسيم القطعة رقم ${parent.parcel_number}` : 'قطعة أصلية'}</td></tr>
          {parcel.boundaries && SIDES.map(([k, label]) => parcel.boundaries[k] && (
            <tr key={k}><th>الحد ال{label}</th><td colSpan={3}>
              {parcel.boundaries[k].border || '—'}{parcel.boundaries[k].length != null && ` — بطول ${Number(parcel.boundaries[k].length).toLocaleString('ar-EG')} م`}
            </td></tr>
          ))}
        </tbody>
      </table>

      <h2>ثانياً: الحائزون الحاليون</h2>
      {holders.length === 0 ? <p>لا يوجد حائزون مسجّلون.</p> : (
        <table>
          <thead><tr><th>م</th><th>الاسم</th>{staff && <th>الرقم القومي</th>}<th>الصفة</th><th>الحصة</th></tr></thead>
          <tbody>{holders.map((h, i) => (
            <tr key={h.id}><td>{i + 1}</td><td>{h.owners?.full_name}</td>{staff && <td>{h.owners?.national_id}</td>}<td>{h.role}</td><td>{fmtArea(h.area_feddan)}</td></tr>
          ))}</tbody>
        </table>
      )}

      <h2>ثالثاً: تسلسل التصرفات</h2>
      {chain.length === 0 ? <p>لا توجد تصرفات مسجّلة.</p> : (
        <table>
          <thead><tr><th>التاريخ</th><th>التصرف</th><th>الأطراف</th><th>العقد</th></tr></thead>
          <tbody>{chain.map(t => {
            const c = Array.isArray(t.contracts) ? t.contracts[0] : t.contracts;
            return (
              <tr key={t.id}>
                <td>{fmtDate(t.transaction_date)}</td>
                <td>{t.type}{t.notes && <div className="small muted">{t.notes}</div>}</td>
                <td>{t.transaction_parties.map(x => (
                  <div key={x.id}>{x.role}: {x.owners?.full_name} ({fmtArea(x.area_feddan)})</div>
                ))}</td>
                <td>{c ? <>{c.contract_number && `رقم ${c.contract_number}`}{c.notary_office && <div className="small">{c.notary_office}</div>}</> : '—'}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}

      <footer className="print-foot">
        <p><b>تنبيه:</b> هذا البيان مستخرج من سجل داخلي للاستخدام الإداري، وليس مستنداً رسمياً لإثبات الملكية. المرجع في إثبات الملكية هو الشهر العقاري.</p>
        <div className="row spread">
          <span>استخرجه: {printedBy}</span>
          <span>التوقيع: ....................</span>
          <span>الختم</span>
        </div>
      </footer>
    </div>
  );
}
