import React, { useEffect, useState } from 'react';
import { supabase, errMsg, PARCEL_STATUS } from '../supabase.js';
import { Modal, OwnerPicker, useBranches, fmtArea, fmtSahm, xlsArea, AreaInput, BoundariesInput, cleanBoundaries, boundaryErrors, go, exportExcel, ExportButton, todayStamp, nationalIdMap, FamilyTree } from '../components.jsx';

export default function Parcels({ isAdmin, staff }) {
  const branches = useBranches();
  const [rows, setRows] = useState(null);
  const [branchId, setBranchId] = useState('');
  const [number, setNumber] = useState('');
  const [status, setStatus] = useState('active');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState('list'); // list | tree
  const [families, setFamilies] = useState(null);

  async function load() {
    let q = supabase.from('parcels').select('*, branches(name)').order('branch_id').order('parcel_number').limit(500);
    if (branchId) q = q.eq('branch_id', branchId);
    if (number) q = q.eq('parcel_number', Number(number));
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    setError(errMsg(error));
    setRows(data || []);
  }
  useEffect(() => { if (view === 'list') load(); }, [branchId, number, status, view]);

  // Family-tree view: every parcel family (original parcel + all parcels split from it)
  async function loadFamilies() {
    setFamilies(null);
    let q = supabase.from('parcels').select('id, parcel_number, parent_id, root_id, area_feddan, status, branch_id, branches(name)').limit(5000);
    if (branchId) q = q.eq('branch_id', branchId);
    const { data, error } = await q;
    if (error) { setError(errMsg(error)); setFamilies([]); return; }
    const all = data || [];
    const matches = new Set(all.filter(p => !number || p.parcel_number === Number(number)).map(p => p.id));
    const rootOf = (p) => p.root_id || p.id;
    const wanted = new Set(all.filter(p => matches.has(p.id)).map(rootOf));
    const groups = {};
    all.filter(p => wanted.has(rootOf(p))).forEach(p => { (groups[rootOf(p)] ||= []).push(p); });
    const ids = Object.values(groups).flat().map(p => p.id);
    const holders = {};
    for (let i = 0; i < ids.length; i += 300) {
      const { data: h } = await supabase.from('current_holdings').select('parcel_id, full_name')
        .in('parcel_id', ids.slice(i, i + 300)).not('owner_id', 'is', null);
      (h || []).forEach(x => { (holders[x.parcel_id] ||= []).push(x); });
    }
    const list = Object.entries(groups).map(([root, nodes]) => ({
      root: nodes.find(n => n.id === root) || nodes[0], nodes,
    })).sort((a, b) => (a.root.branch_id - b.root.branch_id) || (a.root.parcel_number - b.root.parcel_number));
    setFamilies({ list, holders, matches: number ? matches : new Set() });
  }
  useEffect(() => { if (view === 'tree') loadFamilies(); }, [branchId, number, view]);

  async function exportList() {
    let q = supabase.from('current_holdings').select('*').order('branch_id').order('parcel_number').limit(10000);
    if (branchId) q = q.eq('branch_id', branchId);
    if (number) q = q.eq('parcel_number', Number(number));
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    const ids = staff ? await nationalIdMap(data.map(x => x.owner_id)) : {};
    await exportExcel(`القطع-${todayStamp()}.xlsx`, 'القطع', data, [
      { header: 'الفرع', value: x => x.branch_name, width: 14 },
      { header: 'رقم القطعة', value: x => Number(x.parcel_number), type: Number, width: 12 },
      { header: 'المساحة', value: x => xlsArea(x.parcel_area), width: 22 },
      { header: 'الحالة', value: x => PARCEL_STATUS[x.status] || x.status, width: 10 },
      { header: 'الحائز', value: x => x.full_name || '', width: 28 },
      ...(staff ? [{ header: 'الرقم القومي', value: x => ids[x.owner_id] || '', width: 18 }] : []),
      { header: 'الصفة', value: x => x.role || '', width: 12 },
      { header: 'الحصة', value: x => xlsArea(x.share_feddan), width: 22 },
      { header: 'آخر تصرف', value: x => x.last_tx_type || '', width: 14 },
      { header: 'تاريخه', value: x => x.last_tx_date || '', width: 12 },
    ]);
  }

  return (
    <section>
      <div className="page-head">
        <h2>القطع</h2>
        <div className="row">
          <ExportButton onExport={exportList} />
          {isAdmin && <button data-tour="add-parcel" onClick={() => setAdding(true)}>+ تسجيل قطعة جديدة</button>}
        </div>
      </div>
      <div className="filters">
        <select value={branchId} onChange={e => setBranchId(e.target.value)}>
          <option value="">كل الفروع</option>
          {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <input type="number" placeholder="رقم القطعة" value={number} onChange={e => setNumber(e.target.value)} />
        {view === 'list' && (
          <select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">كل الحالات</option>
            {Object.entries(PARCEL_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <div className="seg">
          <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>قائمة</button>
          <button type="button" data-tour="history-toggle" className={view === 'tree' ? 'on' : ''} onClick={() => setView('tree')}>🕰 تاريخ القطعة</button>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {view === 'tree' ? <FamilyView families={families} number={number} /> : rows === null ? <p className="muted">جارِ التحميل…</p> : rows.length === 0 ? <p className="muted">لا توجد قطع مطابقة.</p> : (
        <table>
          <thead><tr><th>الفرع</th><th>رقم القطعة</th><th>المساحة</th><th>الحالة</th><th>أصلها</th></tr></thead>
          <tbody>
            {rows.map(p => (
              <tr key={p.id} className="clickable" onClick={() => go('parcels/' + p.id)}>
                <td>{p.branches?.name}</td>
                <td>{p.parcel_number}</td>
                <td>{fmtArea(p.area_feddan)}</td>
                <td><span className={'status ' + p.status}>{PARCEL_STATUS[p.status] || p.status}</span></td>
                <td className="muted small">{p.parent_id ? 'ناتجة عن تقسيم' : 'أصلية'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {adding && <NewParcel branches={branches} onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); go('parcels/' + id); }} />}
    </section>
  );
}

function NewParcel({ branches, onClose, onDone }) {
  const [branchId, setBranchId] = useState(branches[0]?.id || '');
  const [number, setNumber] = useState('');
  const [area, setArea] = useState(null); // whole سهم
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [owners, setOwners] = useState([{ owner: null, area: null }]);
  const [bounds, setBounds] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const total = owners.reduce((s, o) => s + (o.area || 0), 0);

  async function save(e) {
    e.preventDefault();
    setError('');
    if (owners.some(o => !o.owner)) return setError('اختر المالك لكل سطر');
    if (!area) return setError('أدخل مساحة القطعة');
    if (owners.some(o => !o.area)) return setError('أدخل حصة كل مالك');
    const bErr = boundaryErrors(bounds);
    if (bErr.length) return setError(bErr.join('، '));
    if (total !== area) return setError(`مجموع حصص الملاك (${fmtSahm(total)}) لا يساوي مساحة القطعة (${fmtSahm(area)})`);
    setBusy(true);
    const { data: exists } = await supabase.from('parcels').select('id').eq('branch_id', branchId).eq('parcel_number', Number(number)).limit(1);
    if (exists?.length) { setBusy(false); return setError('توجد قطعة بنفس الرقم في هذا الفرع'); }

    const id = crypto.randomUUID();
    const txId = crypto.randomUUID();
    let r = await supabase.from('parcels').insert({ id, root_id: id, branch_id: Number(branchId), parcel_number: Number(number), area_sahm: area, boundaries: cleanBoundaries(bounds), status: 'active' });
    if (!r.error) r = await supabase.from('transactions').insert({ id: txId, parcel_id: id, type: 'تسجيل أولي', transaction_date: date });
    if (!r.error) r = await supabase.from('transaction_parties').insert(owners.map(o => ({ transaction_id: txId, owner_id: o.owner.id, role: 'مالك', area_sahm: o.area })));
    setBusy(false);
    if (r.error) return setError(errMsg(r.error));
    onDone(id);
  }

  return (
    <Modal title="تسجيل قطعة جديدة" onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid2">
          <label>الفرع
            <select value={branchId} onChange={e => setBranchId(e.target.value)} required>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label>رقم القطعة<input type="number" value={number} onChange={e => setNumber(e.target.value)} required /></label>
          <label>المساحة<AreaInput value={area} onChange={setArea} required /></label>
          <label>تاريخ التسجيل<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        </div>
        <h4>حدود القطعة وأبعادها</h4>
        <BoundariesInput value={bounds} onChange={setBounds} areaSahm={area} />
        <h4>الملاك</h4>
        {owners.map((o, i) => (
          <div className="party-row" key={i}>
            <OwnerPicker value={o.owner} onChange={(v) => setOwners(owners.map((x, j) => j === i ? { ...x, owner: v } : x))} />
            <AreaInput value={o.area} compact onChange={v => setOwners(owners.map((x, j) => j === i ? { ...x, area: v } : x))} />
            {owners.length > 1 && <button type="button" className="ghost small" onClick={() => setOwners(owners.filter((_, j) => j !== i))}>حذف</button>}
          </div>
        ))}
        <button type="button" className="ghost small" onClick={() => setOwners([...owners, { owner: null, area: null }])}>+ مالك آخر</button>
        <p className={'small ' + (area && total === area ? 'ok-text' : 'muted')}>مجموع الحصص: {fmtSahm(total)} من {fmtSahm(area || 0)}</p>
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ'}</button></div>
      </form>
    </Modal>
  );
}

function FamilyView({ families, number }) {
  if (!families) return <p className="muted">جارِ تجهيز تاريخ القطع…</p>;
  if (!families.list.length) return <p className="muted">{number ? `لا توجد قطعة برقم ${number}.` : 'لا توجد قطع.'}</p>;
  return <>
    <p className="muted small">
      {number ? `تاريخ القطعة رقم ${number}: القطعة الأصلية وكل ما تفرّع منها بالتقسيم، مع المالك الحالي لكل قطعة.`
        : 'كل قطعة أصلية وما تفرّع منها بالتقسيم، مع المالك الحالي لكل قطعة. اكتب رقم قطعة لعرض تاريخها فقط.'}
    </p>
    {families.list.map(f => (
      <div className="card family" key={f.root.id}>
        <h4>{f.root.branches?.name} — تاريخ القطعة {f.root.parcel_number} <span className="muted small">({f.nodes.length} قطعة)</span></h4>
        <FamilyTree nodes={f.nodes} highlight={families.matches} holders={families.holders} statusLabels={PARCEL_STATUS} />
      </div>
    ))}
  </>;
}
