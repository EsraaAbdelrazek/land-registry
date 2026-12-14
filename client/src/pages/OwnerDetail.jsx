import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { fmtArea, fmtDate } from '../components.jsx';
import { OwnerForm } from './Owners.jsx';

export default function OwnerDetail({ id, isAdmin }) {
  const [owner, setOwner] = useState(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  async function load() {
    const { data: o, error } = await supabase.from('owners').select('*').eq('id', id).maybeSingle();
    if (error || !o) { setError(error ? errMsg(error) : 'المالك غير موجود'); return; }
    setOwner(o);
    const { data } = await supabase.from('transaction_parties')
      .select('id, role, area_feddan, transactions(id, type, transaction_date, parcel_id, parcels(id, parcel_number, status, branches(name)))')
      .eq('owner_id', id);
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
      <div className="cards">
        <div className="card"><div className="label">الرقم القومي</div><div className="value">{owner.national_id}</div></div>
        <div className="card"><div className="label">الهاتف</div><div className="value" dir="ltr">{owner.phone || '—'}</div></div>
        <div className="card"><div className="label">العنوان</div><div className="value">{owner.address || '—'}</div></div>
      </div>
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
