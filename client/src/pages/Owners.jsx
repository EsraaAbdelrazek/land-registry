import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { Modal, go } from '../components.jsx';

export default function Owners({ isAdmin }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  async function load() {
    let query = supabase.from('owners').select('*').order('full_name').limit(200);
    const s = q.trim().replace(/[%,()]/g, '');
    if (s) query = query.or(`full_name.ilike.%${s}%,national_id.ilike.%${s}%,phone.ilike.%${s}%`);
    const { data, error } = await query;
    setError(errMsg(error)); setRows(data || []);
  }
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]);

  return (
    <section>
      <div className="page-head">
        <h2>الملاك</h2>
        {isAdmin && <button onClick={() => setEditing({})}>+ إضافة مالك</button>}
      </div>
      <div className="filters">
        <input className="wide" placeholder="ابحث بالاسم أو الرقم القومي أو الهاتف" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ التحميل…</p> : rows.length === 0 ? <p className="muted">لا توجد نتائج.</p> : (
        <table>
          <thead><tr><th>الاسم</th><th>الرقم القومي</th><th>الهاتف</th><th>العنوان</th></tr></thead>
          <tbody>{rows.map(o => (
            <tr key={o.id} className="clickable" onClick={() => go('owners/' + o.id)}>
              <td>{o.full_name}</td><td>{o.national_id}</td><td dir="ltr" className="right">{o.phone || '—'}</td><td>{o.address || '—'}</td>
            </tr>))}
          </tbody>
        </table>
      )}
      {editing && <OwnerForm owner={editing} onClose={() => setEditing(null)} onDone={(id) => { setEditing(null); go('owners/' + id); }} />}
    </section>
  );
}

export function OwnerForm({ owner, onClose, onDone }) {
  const [f, setF] = useState({ full_name: owner.full_name || '', national_id: owner.national_id || '', phone: owner.phone || '', address: owner.address || '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    if (!/^\d{14}$/.test(f.national_id.trim())) return setError('الرقم القومي يجب أن يكون 14 رقماً');
    setBusy(true);
    const payload = { full_name: f.full_name.trim(), national_id: f.national_id.trim(), phone: f.phone.trim() || null, address: f.address.trim() || null };
    const r = owner.id
      ? await supabase.from('owners').update(payload).eq('id', owner.id).select('id').single()
      : await supabase.from('owners').insert(payload).select('id').single();
    setBusy(false);
    if (r.error) return setError(errMsg(r.error));
    onDone(r.data.id);
  }

  return (
    <Modal title={owner.id ? 'تعديل بيانات المالك' : 'إضافة مالك'} onClose={onClose}>
      <form onSubmit={save}>
        <label>الاسم بالكامل<input value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} required /></label>
        <label>الرقم القومي<input dir="ltr" inputMode="numeric" maxLength={14} value={f.national_id} onChange={e => setF({ ...f, national_id: e.target.value })} required /></label>
        <label>الهاتف<input dir="ltr" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label>العنوان<input value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></label>
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ'}</button></div>
      </form>
    </Modal>
  );
}
