import React, { useEffect, useState } from 'react';
import { supabase, errMsg, TX_TYPES, HOLDER_ROLES } from '../supabase.js';
import { useBranches, fmtArea, xlsArea, fmtDate, go, exportExcel, ExportButton, todayStamp } from '../components.jsx';

// Roles of the side that gives up land, for every kind of operation
const GIVER_ROLES = ['بائع', 'مورّث', 'واهب', 'متنازل'];
const TYPE_CLASS = { 'بيع': 'sale', 'ميراث': 'inherit', 'هبة': 'gift', 'تقسيم': 'split', 'تسجيل أولي': 'reg', 'أخرى': 'other' };

/** The child-side record a split writes on each new parcel; the parent's record already describes the split. */
const isSplitChildRecord = (t) => t.type === 'تقسيم' && (t.notes || '').startsWith('ناتجة عن تقسيم');

function describe(t) {
  const parties = t.transaction_parties || [];
  const givers = parties.filter(x => GIVER_ROLES.includes(x.role));
  // receivers: the new owners (not someone keeping the rest of their own share)
  const giverIds = new Set(givers.map(g => g.owner_id));
  const receivers = parties.filter(x => HOLDER_ROLES.includes(x.role) && !(x.role === 'مالك' && giverIds.has(x.owner_id)));
  const area = givers.length ? givers.reduce((s, g) => s + Number(g.area_feddan), 0)
    : receivers.reduce((s, r) => s + Number(r.area_feddan), 0);
  return { givers, receivers, area };
}

const names = (list) => [...new Set(list.map(x => x.owners?.full_name).filter(Boolean))].join('، ');

export default function Operations() {
  const branches = useBranches();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [type, setType] = useState('');
  const [branchId, setBranchId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  async function load() {
    setRows(null);
    let q = supabase.from('transactions')
      .select('id, type, transaction_date, notes, parcel_id, parcels!inner(id, parcel_number, branch_id, branches(name)), transaction_parties(owner_id, role, area_feddan, owners(full_name))')
      .order('transaction_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000);
    if (branchId) q = q.eq('parcels.branch_id', Number(branchId));
    if (from) q = q.gte('transaction_date', from);
    if (to) q = q.lte('transaction_date', to);
    const { data, error } = await q;
    setError(errMsg(error));
    setRows((data || []).filter(t => !isSplitChildRecord(t)).map(t => ({ ...t, ...describe(t) })));
  }
  useEffect(() => { load(); }, [branchId, from, to]);

  const counts = {};
  (rows || []).forEach(r => { counts[r.type] = (counts[r.type] || 0) + 1; });
  const shown = (rows || []).filter(r => !type || r.type === type);
  const typeList = [...TX_TYPES, ...Object.keys(counts).filter(k => !TX_TYPES.includes(k))];

  function exportOps() {
    const branchName = branches.find(b => String(b.id) === branchId)?.name;
    const name = ['العمليات', type, branchName, todayStamp()].filter(Boolean).join('-');
    return exportExcel(`${name}.xlsx`, 'العمليات', shown, [
      { header: 'التاريخ', value: r => r.transaction_date, width: 12 },
      { header: 'نوع العملية', value: r => r.type, width: 12 },
      { header: 'الفرع', value: r => r.parcels?.branches?.name, width: 12 },
      { header: 'رقم القطعة', value: r => r.parcels?.parcel_number, type: Number, width: 11 },
      { header: 'من (المتنازل)', value: r => names(r.givers), width: 30 },
      { header: 'إلى (المالك الجديد)', value: r => names(r.receivers), width: 34 },
      { header: 'المساحة', value: r => (r.area ? xlsArea(r.area) : ''), width: 22 },
      { header: 'ملاحظات', value: r => r.notes || '', width: 36 },
    ]);
  }

  return (
    <section>
      <div className="page-head">
        <h2>العمليات</h2>
        <ExportButton onExport={exportOps} />
      </div>
      <p className="muted small">كل عمليات البيع والتوريث والهبة والتقسيم المسجّلة على القطع، من الأحدث للأقدم.</p>

      <div className="filters">
        <select value={branchId} onChange={e => setBranchId(e.target.value)}>
          <option value="">كل الفروع</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <label className="inline">من <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="inline">إلى <input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        {(from || to) && <button type="button" className="ghost small" onClick={() => { setFrom(''); setTo(''); }}>مسح التاريخ</button>}
      </div>

      <div className="typechips">
        <button type="button" className={'typechip' + (type === '' ? ' on' : '')} onClick={() => setType('')}>
          الكل <span>{(rows || []).length}</span>
        </button>
        {typeList.map(t => (
          <button key={t} type="button" className={`typechip ${TYPE_CLASS[t] || 'other'}` + (type === t ? ' on' : '')}
            disabled={!counts[t]} onClick={() => setType(type === t ? '' : t)}>
            {t} <span>{counts[t] || 0}</span>
          </button>
        ))}
      </div>

      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ التحميل…</p> : shown.length === 0 ? <p className="muted">لا توجد عمليات مطابقة.</p> : (
        <table>
          <thead><tr><th>التاريخ</th><th>نوع العملية</th><th>الفرع</th><th>القطعة</th><th>من</th><th>إلى</th><th>المساحة</th></tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.id} className="clickable" onClick={() => go('parcels/' + r.parcel_id)}>
              <td>{fmtDate(r.transaction_date)}</td>
              <td><span className={`typebadge ${TYPE_CLASS[r.type] || 'other'}`}>{r.type}</span></td>
              <td>{r.parcels?.branches?.name}</td>
              <td>{r.parcels?.parcel_number}</td>
              <td>{names(r.givers) || <span className="muted">—</span>}</td>
              <td>{r.type === 'تقسيم' ? <span className="muted small">{r.notes}</span> : (names(r.receivers) || <span className="muted">—</span>)}</td>
              <td>{r.area ? fmtArea(r.area) : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}
