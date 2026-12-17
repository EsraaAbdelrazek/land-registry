import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { Modal, go, exportExcel, ExportButton, todayStamp, fmtArea, xlsArea, byParcel } from '../components.jsx';

const sum = (arr) => arr.reduce((s, h) => s + Number(h.share_feddan || 0), 0);

export default function Owners({ isAdmin, staff }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [holdings, setHoldings] = useState({}); // owner_id -> current holdings
  const [statusFilter, setStatusFilter] = useState('all'); // all | current | former
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  async function load() {
    const s = q.trim();
    let owners;
    if (s) {
      // Arabic-aware search (أ/ا، ة/ه، ى/ي…) via the database search function
      const { data, error } = await supabase.rpc('search_all', { q: s, max_results: 200 });
      if (error) { setError(errMsg(error)); setRows([]); return; }
      const ids = (data || []).filter(r => r.kind === 'owner').map(r => r.id);
      if (!ids.length) { setError(''); setRows([]); setHoldings({}); return; }
      const r = await supabase.from('owners').select(staff ? '*' : 'id, full_name').in('id', ids).order('full_name');
      setError(errMsg(r.error)); owners = r.data || [];
    } else {
      const r = await supabase.from('owners').select(staff ? '*' : 'id, full_name').order('full_name').limit(500);
      setError(errMsg(r.error)); owners = r.data || [];
    }
    setRows(owners);
    if (!owners.length) { setHoldings({}); return; }
    const { data: h } = await supabase.from('current_holdings')
      .select('owner_id, parcel_id, parcel_number, branch_name, share_feddan, role')
      .eq('status', 'active').in('owner_id', owners.map(o => o.id))
      .order('branch_id').order('parcel_number');
    const map = {};
    (h || []).forEach(x => { (map[x.owner_id] ||= []).push(x); });
    for (const k of Object.keys(map)) map[k] = byParcel(map[k]); // one entry per parcel
    setHoldings(map);
  }
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [q]);

  const isCurrent = (o) => (holdings[o.id] || []).length > 0;
  const shown = (rows || []).filter(o => statusFilter === 'all' || (statusFilter === 'current') === isCurrent(o));
  const counts = { current: (rows || []).filter(isCurrent).length, former: (rows || []).filter(o => !isCurrent(o)).length };

  function exportOwners() {
    return exportExcel(`الملاك-${todayStamp()}.xlsx`, 'الملاك', shown, [
      { header: 'الاسم', value: o => o.full_name, width: 30 },
      ...(staff ? [
        { header: 'الرقم القومي', value: o => o.national_id, width: 18 },
        { header: 'الهاتف', value: o => o.phone || '', width: 16 },
        { header: 'العنوان', value: o => o.address || '', width: 26 },
      ] : []),
      { header: 'الحالة', value: o => isCurrent(o) ? 'مالك حالي' : 'مالك سابق', width: 12 },
      { header: 'عدد القطع', value: o => (holdings[o.id] || []).length, type: Number, width: 11 },
      { header: 'إجمالي الحيازة', value: o => xlsArea(sum(holdings[o.id] || [])), width: 22 },
      { header: 'القطع (الفرع - رقم القطعة: الحصة)', width: 50,
        value: o => (holdings[o.id] || []).map(h => `${h.branch_name} - ${h.parcel_number}: ${xlsArea(h.share_feddan)}`).join('، ') },
    ]);
  }

  return (
    <section>
      <div className="page-head">
        <h2>الملاك</h2>
        <div className="row">
          <ExportButton onExport={exportOwners} />
          {isAdmin && <button onClick={() => setEditing({})}>+ إضافة مالك</button>}
        </div>
      </div>
      <div className="filters">
        <input className="wide" placeholder={staff ? 'ابحث بالاسم أو الرقم القومي أو الهاتف' : 'ابحث بالاسم'} value={q} onChange={e => setQ(e.target.value)} />
        <div className="seg">
          <button type="button" className={statusFilter === 'all' ? 'on' : ''} onClick={() => setStatusFilter('all')}>الكل</button>
          <button type="button" className={statusFilter === 'current' ? 'on' : ''} onClick={() => setStatusFilter('current')}>الملاك الحاليون ({counts.current})</button>
          <button type="button" className={statusFilter === 'former' ? 'on' : ''} onClick={() => setStatusFilter('former')}>الملاك السابقون ({counts.former})</button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ التحميل…</p> : shown.length === 0 ? <p className="muted">لا توجد نتائج.</p> : (
        <table>
          <thead><tr><th>الاسم</th>{staff && <><th>الرقم القومي</th><th>الهاتف</th></>}<th>الحالة</th><th>القطع التي يملكها حالياً</th><th>إجمالي الملكية</th></tr></thead>
          <tbody>{shown.map(o => {
            const hs = holdings[o.id] || [];
            return (
              <tr key={o.id} className={'clickable' + (hs.length ? '' : ' old-row')} onClick={() => go('owners/' + o.id)}>
                <td>{o.full_name}</td>
                {staff && <><td>{o.national_id}</td><td dir="ltr" className="right">{o.phone || '—'}</td></>}
                <td><span className={'badge-st ' + (hs.length ? 'cur' : 'old')}>{hs.length ? 'مالك حالي' : 'مالك سابق'}</span></td>
                <td>{hs.length === 0 ? <span className="muted">—</span> : (
                  <div className="chips">{hs.map(h => (
                    <a key={h.parcel_id + h.role} className="chip" href={'#/parcels/' + h.parcel_id}
                      onClick={e => e.stopPropagation()} title={`${h.role} — ${fmtArea(h.share_feddan)}`}>
                      {h.branch_name} / {h.parcel_number}
                    </a>
                  ))}</div>
                )}</td>
                <td>{hs.length ? <>{fmtArea(sum(hs))} <span className="muted small">({hs.length} قطعة)</span></> : '—'}</td>
              </tr>
            );
          })}</tbody>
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
