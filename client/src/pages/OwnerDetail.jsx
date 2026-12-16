import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { fmtArea, fmtDate } from '../components.jsx';
import { OwnerForm } from './Owners.jsx';

export default function OwnerDetail({ id, isAdmin, staff }) {
  const [owner, setOwner] = useState(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [holdings, setHoldings] = useState([]);

  async function load() {
    const { data: o, error } = await supabase.from('owners').select(staff ? '*' : 'id, full_name').eq('id', id).maybeSingle();
    if (error || !o) { setError(error ? errMsg(error) : 'المالك غير موجود'); return; }
    setOwner(o);
    const { data } = await supabase.from('transaction_parties')
      .select('id, role, area_feddan, transactions(id, type, transaction_date, parcel_id, parcels(id, parcel_number, status, branches(name)))')
      .eq('owner_id', id);
    const { data: h } = await supabase.from('current_holdings').select('*').eq('owner_id', id).eq('status', 'active').order('parcel_number');
    setHoldings(h || []);
    setRows((data || []).sort((a, b) => (b.transactions?.transaction_date || '').localeCompare(a.transactions?.transaction_date || '')));
  }
  useEffect(() => { load(); }, [id]);

  if (error) return <div className="error">{error}</div>;
  if (!owner) return <p className="muted">جارِ التحميل…</p>;

  return (
    <section>
      <a href="#/owners" className="back">→ كل الملاك</a>
      <div className="page-head">
        <h2>{owner.full_name}</h2>
        {isAdmin && <button className="ghost" onClick={() => setEditing(true)}>تعديل البيانات</button>}
      </div>
      {staff && <div className="cards">
        <div className="card"><div className="label">الرقم القومي</div><div className="value">{owner.national_id}</div></div>
        <div className="card"><div className="label">الهاتف</div><div className="value" dir="ltr">{owner.phone || '—'}</div></div>
        <div className="card"><div className="label">العنوان</div><div className="value">{owner.address || '—'}</div></div>
      </div>}
      <h3>الحيازات الحالية <span className="muted small">({holdings.length} قطعة — {fmtArea(holdings.reduce((s, h) => s + Number(h.share_feddan || 0), 0))})</span></h3>
      {holdings.length === 0 ? <p className="muted">لا يحوز حالياً أي قطعة سارية.</p> : (
        <table>
          <thead><tr><th>الفرع</th><th>رقم القطعة</th><th>مساحة القطعة</th><th>الصفة</th><th>الحصة</th><th>منذ</th></tr></thead>
          <tbody>{holdings.map(h => (
            <tr key={h.parcel_id + h.role} className="clickable" onClick={() => (window.location.hash = '/parcels/' + h.parcel_id)}>
              <td>{h.branch_name}</td><td>{h.parcel_number}</td><td>{fmtArea(h.parcel_area)}</td><td>{h.role}</td><td>{fmtArea(h.share_feddan)}</td><td>{fmtDate(h.last_tx_date)}</td>
            </tr>))}
          </tbody>
        </table>
      )}

      <h3>التصرفات التي كان طرفاً فيها</h3>
      {rows.length === 0 ? <p className="muted">لا توجد تصرفات مسجّلة.</p> : (
        <table>
          <thead><tr><th>التاريخ</th><th>القطعة</th><th>الفرع</th><th>نوع التصرف</th><th>الصفة</th><th>المساحة</th></tr></thead>
          <tbody>{rows.map(r => {
            const t = r.transactions, p = t?.parcels;
            return (
              <tr key={r.id} className="clickable" onClick={() => p && (window.location.hash = '/parcels/' + p.id)}>
                <td>{fmtDate(t?.transaction_date)}</td><td>{p?.parcel_number}</td><td>{p?.branches?.name}</td>
                <td>{t?.type}</td><td>{r.role}</td><td>{fmtArea(r.area_feddan)}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {editing && <OwnerForm owner={owner} onClose={() => setEditing(false)} onDone={() => { setEditing(false); load(); }} />}
    </section>
  );
}
