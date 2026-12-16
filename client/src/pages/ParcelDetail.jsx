import React, { useEffect, useState } from 'react';
import { supabase, errMsg, TX_TYPES, PARTY_ROLES, HOLDER_ROLES, PARCEL_STATUS } from '../supabase.js';
import { Modal, OwnerPicker, fmtArea, fmtDate, go, holdersAt, exportExcel, ExportButton } from '../components.jsx';

export default function ParcelDetail({ id, isAdmin, staff }) {
  const [parcel, setParcel] = useState(null);
  const [txs, setTxs] = useState([]);
  const [children, setChildren] = useState([]);
  const [parent, setParent] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [lineage, setLineage] = useState([]);
  const [asOf, setAsOf] = useState('');

  async function load() {
    const { data: p, error } = await supabase.from('parcels').select('*, branches(name)').eq('id', id).maybeSingle();
    if (error || !p) { setError(error ? errMsg(error) : 'القطعة غير موجودة'); return; }
    setParcel(p);
    const rootId = p.root_id || p.id;
    const [{ data: t }, { data: c }, par, { data: fam }] = await Promise.all([
      supabase.from('transactions')
        .select(`*, transaction_parties(*, owners(${staff ? 'id, full_name, national_id' : 'id, full_name'})), contracts(*)`)
        .eq('parcel_id', id).order('transaction_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('parcels').select('*').eq('parent_id', id).order('parcel_number'),
      p.parent_id ? supabase.from('parcels').select('id, parcel_number').eq('id', p.parent_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('parcels').select('id, parcel_number, parent_id, area_feddan, status').or(`root_id.eq.${rootId},id.eq.${rootId}`),
    ]);
    setTxs(t || []); setChildren(c || []); setParent(par.data); setLineage(fam || []);
  }
  useEffect(() => { load(); }, [id]);

  if (error) return <div className="error">{error}</div>;
  if (!parcel) return <p className="muted">جارِ التحميل…</p>;

  const { holders } = holdersAt(txs, null, HOLDER_ROLES);
  const past = asOf ? holdersAt(txs, asOf, HOLDER_ROLES) : null;
  const chain = [...txs].reverse(); // oldest first

  async function exportHistory() {
    const rows = chain.flatMap(t => t.transaction_parties.length ? t.transaction_parties.map(x => ({ t, x })) : [{ t, x: null }]);
    await exportExcel(`قطعة-${parcel.parcel_number}-${parcel.branches?.name || ''}.xlsx`, 'سجل التصرفات', rows, [
      { header: 'التاريخ', value: r => r.t.transaction_date, width: 12 },
      { header: 'نوع التصرف', value: r => r.t.type, width: 14 },
      { header: 'الاسم', value: r => r.x?.owners?.full_name || '', width: 28 },
      ...(staff ? [{ header: 'الرقم القومي', value: r => r.x?.owners?.national_id || '', width: 18 }] : []),
      { header: 'الصفة', value: r => r.x?.role || '', width: 12 },
      { header: 'المساحة (فدان)', value: r => r.x ? Number(r.x.area_feddan) : null, type: Number, width: 14 },
      { header: 'ملاحظات', value: r => r.t.notes || '', width: 40 },
    ]);
  }

  async function setStatus(status) {
    const { error } = await supabase.from('parcels').update({ status }).eq('id', id);
    if (error) alert(errMsg(error)); else load();
  }

  return (
    <section>
      <a href="#/parcels" className="back">→ كل القطع</a>
      <div className="page-head">
        <h2>قطعة رقم {parcel.parcel_number} — {parcel.branches?.name}</h2>
        <div className="row">
          <a className="btn ghost" href={'#/print/' + parcel.id} target="_blank" rel="noopener">🖨 بيان ملكية</a>
          {isAdmin && parcel.status === 'active' && <>
            <button onClick={() => setModal('tx')}>+ تسجيل تصرف</button>
            <button className="ghost" onClick={() => setModal('split')}>تقسيم القطعة</button>
          </>}
        </div>
      </div>

      <div className="cards">
        <div className="card"><div className="label">المساحة</div><div className="value">{fmtArea(parcel.area_feddan)}</div></div>
        <div className="card"><div className="label">الحالة</div>
          <div className="value"><span className={'status ' + parcel.status}>{PARCEL_STATUS[parcel.status] || parcel.status}</span></div>
          {isAdmin && parcel.status !== 'split' && (
            <button className="ghost small" onClick={() => setStatus(parcel.status === 'active' ? 'archived' : 'active')}>
              {parcel.status === 'active' ? 'أرشفة' : 'إعادة تفعيل'}
            </button>
          )}
        </div>
        <div className="card"><div className="label">الأصل</div>
          <div className="value">{parent ? <a href={'#/parcels/' + parent.id}>ناتجة عن قطعة {parent.parcel_number}</a> : 'قطعة أصلية'}</div>
        </div>
      </div>

      <h3>الحائزون الحاليون</h3>
      {holders.length === 0 ? <p className="muted">لا يوجد حائزون مسجّلون.</p> : (
        <table>
          <thead><tr><th>الاسم</th>{staff && <th>الرقم القومي</th>}<th>الصفة</th><th>الحصة</th></tr></thead>
          <tbody>{holders.map(h => (
            <tr key={h.id} className="clickable" onClick={() => go('owners/' + h.owner_id)}>
              <td>{h.owners?.full_name}</td>{staff && <td>{h.owners?.national_id}</td>}<td>{h.role}</td><td>{fmtArea(h.area_feddan)}</td>
            </tr>))}
          </tbody>
        </table>
      )}

      <h3>الحائزون في تاريخ معيّن</h3>
      <div className="card">
        <div className="row">
          <label className="inline">اختر التاريخ
            <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} />
          </label>
          {asOf && <button className="ghost small" onClick={() => setAsOf('')}>مسح</button>}
        </div>
        {past && (past.tx ? <>
          <p className="muted small">بحسب آخر تصرف حتى هذا التاريخ: <b>{past.tx.type}</b> بتاريخ {fmtDate(past.tx.transaction_date)}</p>
          {past.holders.length === 0 ? <p className="muted">لا يوجد حائزون مسجّلون في هذا التاريخ.</p> : (
            <ul className="parties">{past.holders.map(h => (
              <li key={h.id}><span className="tag">{h.role}</span> <a href={'#/owners/' + h.owner_id}>{h.owners?.full_name}</a> — {fmtArea(h.area_feddan)}</li>
            ))}</ul>
          )}
        </> : <p className="muted">لا توجد تصرفات مسجّلة على القطعة قبل هذا التاريخ.</p>)}
      </div>

      {chain.length > 0 && <>
        <div className="page-head section-head">
          <h3>سلسلة الملكية</h3>
          <ExportButton onExport={exportHistory} />
        </div>
        <table>
          <thead><tr><th>من</th><th>إلى</th><th>السبب</th><th>الحائزون خلال الفترة</th></tr></thead>
          <tbody>{chain.map((t, i) => {
            const next = chain[i + 1];
            const hs = t.transaction_parties.filter(x => HOLDER_ROLES.includes(x.role));
            return (
              <tr key={t.id} className={!next ? 'current-row' : ''}>
                <td>{fmtDate(t.transaction_date)}</td>
                <td>{next ? fmtDate(next.transaction_date) : <b>حتى الآن</b>}</td>
                <td>{t.type}</td>
                <td>{hs.length ? hs.map(h => (
                  <div key={h.id}><a href={'#/owners/' + h.owner_id}>{h.owners?.full_name}</a> <span className="muted small">({fmtArea(h.area_feddan)})</span></div>
                )) : <span className="muted">—</span>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </>}

      {lineage.length > 1 && <>
        <h3>شجرة التقسيم</h3>
        <div className="card tree"><Tree nodes={lineage} parentId={null} currentId={parcel.id} /></div>
      </>}

      {children.length > 0 && <>
        <h3>القطع الناتجة عن التقسيم</h3>
        <table>
          <thead><tr><th>رقم القطعة</th><th>المساحة</th><th>الحالة</th></tr></thead>
          <tbody>{children.map(c => (
            <tr key={c.id} className="clickable" onClick={() => go('parcels/' + c.id)}>
              <td>{c.parcel_number}</td><td>{fmtArea(c.area_feddan)}</td><td>{PARCEL_STATUS[c.status] || c.status}</td>
            </tr>))}
          </tbody>
        </table>
      </>}

      <h3>سجل التصرفات</h3>
      {txs.length === 0 ? <p className="muted">لا توجد تصرفات.</p> : txs.map(t => (
        <div className="card tx" key={t.id}>
          <div className="tx-head"><b>{t.type}</b><span className="muted">{fmtDate(t.transaction_date)}</span></div>
          {t.notes && <p className="muted">{t.notes}</p>}
          <ul className="parties">
            {t.transaction_parties.map(x => (
              <li key={x.id}><span className="tag">{x.role}</span> <a href={'#/owners/' + x.owner_id}>{x.owners?.full_name}</a> — {fmtArea(x.area_feddan)}</li>
            ))}
          </ul>
          {t.contracts && (Array.isArray(t.contracts) ? t.contracts : [t.contracts]).filter(Boolean).map(c => (
            <div className="contract" key={c.id}>
              <b>العقد</b>{c.contract_number && <> رقم {c.contract_number}</>}
              {c.contract_date && <> — بتاريخ {fmtDate(c.contract_date)}</>}
              {c.notary_office && <> — {c.notary_office}</>}
              {c.price != null && <> — الثمن {Number(c.price).toLocaleString('ar-EG')} ج.م</>}
              {c.content && <p className="small">{c.content}</p>}
            </div>
          ))}
        </div>
      ))}

      {modal === 'tx' && <NewTransaction parcel={parcel} holders={holders} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }} />}
      {modal === 'split' && <SplitParcel parcel={parcel} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }} />}
    </section>
  );
}

function NewTransaction({ parcel, holders, onClose, onDone }) {
  const [type, setType] = useState('بيع');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [parties, setParties] = useState(() => [
    ...holders.map(h => ({ owner: h.owners, role: 'بائع', area: String(h.area_feddan) })),
    { owner: null, role: 'مشتري', area: '' },
  ]);
  const [withContract, setWithContract] = useState(false);
  const [contract, setContract] = useState({ contract_number: '', contract_date: '', notary_office: '', price: '', content: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upd = (i, k, v) => setParties(parties.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const heldAfter = parties.filter(p => HOLDER_ROLES.includes(p.role)).reduce((s, p) => s + (Number(p.area) || 0), 0);

  async function save(e) {
    e.preventDefault();
    setError('');
    if (parties.some(p => !p.owner)) return setError('اختر الشخص لكل سطر');
    if (heldAfter - Number(parcel.area_feddan) > 1e-6) return setError(`مجموع حصص الحائزين بعد التصرف (${heldAfter}) أكبر من مساحة القطعة`);
    setBusy(true);
    const txId = crypto.randomUUID();
    let r = await supabase.from('transactions').insert({ id: txId, parcel_id: parcel.id, type, transaction_date: date, notes: notes || null });
    if (!r.error) r = await supabase.from('transaction_parties').insert(parties.map(p => ({ transaction_id: txId, owner_id: p.owner.id, role: p.role, area_feddan: Number(p.area) })));
    if (!r.error && withContract) r = await supabase.from('contracts').insert({
      transaction_id: txId,
      contract_number: contract.contract_number || null,
      contract_date: contract.contract_date || null,
      notary_office: contract.notary_office || null,
      price: contract.price ? Number(contract.price) : null,
      content: contract.content || null,
    });
    setBusy(false);
    if (r.error) return setError(errMsg(r.error));
    onDone();
  }

  return (
    <Modal title={`تسجيل تصرف على القطعة ${parcel.parcel_number}`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid2">
          <label>نوع التصرف
            <select value={type} onChange={e => setType(e.target.value)}>{TX_TYPES.filter(t => t !== 'تقسيم').map(t => <option key={t}>{t}</option>)}</select>
          </label>
          <label>التاريخ<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        </div>
        <label>ملاحظات<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} /></label>
        <h4>الأطراف</h4>
        <p className="muted small">سجّل كل من يحوز الأرض بعد التصرف بصفة «مالك» أو «مشتري» أو «وارث» أو «موهوب له» — هؤلاء يظهرون كحائزين حاليين.</p>
        {parties.map((p, i) => (
          <div className="party-row" key={i}>
            <OwnerPicker value={p.owner} onChange={v => upd(i, 'owner', v)} />
            <select value={p.role} onChange={e => upd(i, 'role', e.target.value)}>{PARTY_ROLES.map(r => <option key={r}>{r}</option>)}</select>
            <input type="number" step="any" min="0" placeholder="المساحة (فدان)" value={p.area} onChange={e => upd(i, 'area', e.target.value)} required />
            <button type="button" className="ghost small" onClick={() => setParties(parties.filter((_, j) => j !== i))}>حذف</button>
          </div>
        ))}
        <button type="button" className="ghost small" onClick={() => setParties([...parties, { owner: null, role: 'مشتري', area: '' }])}>+ طرف آخر</button>
        <p className="muted small">مجموع حصص الحائزين بعد التصرف: {heldAfter} من {parcel.area_feddan} فدان</p>

        <label className="check"><input type="checkbox" checked={withContract} onChange={e => setWithContract(e.target.checked)} /> إضافة بيانات العقد</label>
        {withContract && (
          <div className="grid2">
            <label>رقم العقد<input value={contract.contract_number} onChange={e => setContract({ ...contract, contract_number: e.target.value })} /></label>
            <label>تاريخ العقد<input type="date" value={contract.contract_date} onChange={e => setContract({ ...contract, contract_date: e.target.value })} /></label>
            <label>مكتب الشهر العقاري<input value={contract.notary_office} onChange={e => setContract({ ...contract, notary_office: e.target.value })} /></label>
            <label>الثمن (ج.م)<input type="number" step="any" min="0" value={contract.price} onChange={e => setContract({ ...contract, price: e.target.value })} /></label>
            <label className="span2">نص العقد / ملخصه<textarea rows={3} value={contract.content} onChange={e => setContract({ ...contract, content: e.target.value })} /></label>
          </div>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ التصرف'}</button></div>
      </form>
    </Modal>
  );
}

function SplitParcel({ parcel, onClose, onDone }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [parts, setParts] = useState([{ number: '', area: '', owner: null }, { number: '', area: '', owner: null }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = parts.reduce((s, p) => s + (Number(p.area) || 0), 0);
  const upd = (i, k, v) => setParts(parts.map((x, j) => j === i ? { ...x, [k]: v } : x));

  async function save(e) {
    e.preventDefault();
    setError('');
    if (Math.abs(total - Number(parcel.area_feddan)) > 1e-6) return setError(`مجموع مساحات القطع الجديدة (${total}) يجب أن يساوي مساحة القطعة الأصلية (${parcel.area_feddan})`);
    const nums = parts.map(p => Number(p.number));
    if (new Set(nums).size !== nums.length) return setError('أرقام القطع الجديدة مكررة');
    setBusy(true);
    const { data: clash } = await supabase.from('parcels').select('parcel_number').eq('branch_id', parcel.branch_id).in('parcel_number', nums);
    if (clash?.length) { setBusy(false); return setError(`الرقم ${clash[0].parcel_number} مستخدم بالفعل في هذا الفرع`); }

    const rootId = parcel.root_id || parcel.id;
    const children = parts.map(p => ({ id: crypto.randomUUID(), branch_id: parcel.branch_id, parcel_number: Number(p.number), area_feddan: Number(p.area), parent_id: parcel.id, root_id: rootId, status: 'active' }));
    let r = await supabase.from('parcels').insert(children);
    if (!r.error) r = await supabase.from('transactions').insert({
      parcel_id: parcel.id, type: 'تقسيم', transaction_date: date,
      notes: 'قُسّمت إلى القطع: ' + children.map(c => `${c.parcel_number} (${c.area_feddan} فدان)`).join('، '),
    });
    for (let i = 0; !r.error && i < parts.length; i++) {
      if (!parts[i].owner) continue;
      const txId = crypto.randomUUID();
      r = await supabase.from('transactions').insert({ id: txId, parcel_id: children[i].id, type: 'تقسيم', transaction_date: date, notes: `ناتجة عن تقسيم القطعة ${parcel.parcel_number}` });
      if (!r.error) r = await supabase.from('transaction_parties').insert({ transaction_id: txId, owner_id: parts[i].owner.id, role: 'مالك', area_feddan: children[i].area_feddan });
    }
    if (!r.error) r = await supabase.from('parcels').update({ status: 'split' }).eq('id', parcel.id);
    setBusy(false);
    if (r.error) return setError(errMsg(r.error));
    onDone();
  }

  return (
    <Modal title={`تقسيم القطعة ${parcel.parcel_number} (${parcel.area_feddan} فدان)`} onClose={onClose}>
      <form onSubmit={save}>
        <label>تاريخ التقسيم<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        <h4>القطع الجديدة</h4>
        {parts.map((p, i) => (
          <div className="party-row" key={i}>
            <input type="number" placeholder="رقم القطعة" value={p.number} onChange={e => upd(i, 'number', e.target.value)} required />
            <input type="number" step="any" min="0" placeholder="المساحة (فدان)" value={p.area} onChange={e => upd(i, 'area', e.target.value)} required />
            <OwnerPicker value={p.owner} onChange={v => upd(i, 'owner', v)} />
            {parts.length > 2 && <button type="button" className="ghost small" onClick={() => setParts(parts.filter((_, j) => j !== i))}>حذف</button>}
          </div>
        ))}
        <button type="button" className="ghost small" onClick={() => setParts([...parts, { number: '', area: '', owner: null }])}>+ قطعة أخرى</button>
        <p className="muted small">المجموع: {total} من {parcel.area_feddan} فدان. المالك لكل قطعة اختياري.</p>
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'تنفيذ التقسيم'}</button></div>
      </form>
    </Modal>
  );
}

function Tree({ nodes, parentId, currentId }) {
  const level = nodes.filter(n => (n.parent_id || null) === parentId).sort((a, b) => a.parcel_number - b.parcel_number);
  if (!level.length) return null;
  return (
    <ul>
      {level.map(n => (
        <li key={n.id}>
          <a href={'#/parcels/' + n.id} className={n.id === currentId ? 'tree-current' : ''}>
            قطعة {n.parcel_number}
          </a>
          <span className="muted small"> — {fmtArea(n.area_feddan)} — {PARCEL_STATUS[n.status] || n.status}</span>
          <Tree nodes={nodes} parentId={n.id} currentId={currentId} />
        </li>
      ))}
    </ul>
  );
}
