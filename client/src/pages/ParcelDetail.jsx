import React, { useEffect, useState } from 'react';
import { supabase, errMsg, HOLDER_ROLES, PARCEL_STATUS } from '../supabase.js';
import {
  Modal, OwnerPicker, fmtArea, fmtDate, go, holdersAt, exportExcel, ExportButton,
  DocPicker, DocumentsPanel, uploadDocuments, FamilyTree, ownershipPeriods,
  AreaInput, fmtSahm, xlsArea, rowSahm, OwnershipChart, buildTransferParties,
  BoundariesInput, BoundariesView, cleanBoundaries, boundaryErrors,
} from '../components.jsx';

// How each kind of transfer labels the giving and receiving sides, and its usual document
const TRANSFER_TYPES = {
  'بيع':   { from: 'بائع',   to: 'مشتري',    doc: 'عقد بيع',     verb: 'باع' },
  'ميراث': { from: 'مورّث',  to: 'وارث',     doc: 'إعلام وراثة', verb: 'ورّث' },
  'هبة':   { from: 'واهب',   to: 'موهوب له', doc: 'عقد هبة',     verb: 'وهب' },
  'أخرى':  { from: 'متنازل', to: 'مالك',     doc: 'أخرى',        verb: 'نقل' },
};

export default function ParcelDetail({ id, isAdmin, staff }) {
  const [parcel, setParcel] = useState(null);
  const [txs, setTxs] = useState([]);
  const [ancestorTxs, setAncestorTxs] = useState([]);
  const [children, setChildren] = useState([]);
  const [parent, setParent] = useState(null);
  const [lineage, setLineage] = useState([]);
  const [familyHolders, setFamilyHolders] = useState({});
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [asOf, setAsOf] = useState('');
  const [reload, setReload] = useState(0);

  const ownerCols = staff ? 'id, full_name, national_id' : 'id, full_name';
  const txSelect = `*, transaction_parties(*, owners(${ownerCols})), contracts(*)`;

  async function load() {
    const { data: p, error } = await supabase.from('parcels').select('*, branches(name)').eq('id', id).maybeSingle();
    if (error || !p) { setError(error ? errMsg(error) : 'القطعة غير موجودة'); return; }
    setParcel(p);
    const rootId = p.root_id || p.id;
    const [{ data: t }, { data: c }, { data: fam }] = await Promise.all([
      supabase.from('transactions').select(txSelect)
        .eq('parcel_id', id).order('transaction_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('parcels').select('*').eq('parent_id', id).order('parcel_number'),
      supabase.from('parcels').select('id, parcel_number, parent_id, area_feddan, status').or(`root_id.eq.${rootId},id.eq.${rootId}`),
    ]);
    const family = fam || [];
    setTxs(t || []); setChildren(c || []); setLineage(family);
    setParent(p.parent_id ? family.find(f => f.id === p.parent_id) || null : null);

    // Ancestors (parent, grandparent, ...) for the full history before this parcel was split off
    const byId = Object.fromEntries(family.map(f => [f.id, f]));
    const anc = [];
    for (let cur = byId[p.parent_id]; cur; cur = byId[cur.parent_id]) anc.push(cur);
    if (anc.length) {
      const { data: at } = await supabase.from('transactions').select(txSelect)
        .in('parcel_id', anc.map(a => a.id)).order('transaction_date').order('created_at');
      setAncestorTxs((at || []).map(x => ({ ...x, _parcel: byId[x.parcel_id]?.parcel_number })));
    } else setAncestorTxs([]);

    if (family.length > 1) {
      const { data: h } = await supabase.from('current_holdings').select('parcel_id, full_name, owner_id')
        .in('parcel_id', family.map(f => f.id)).not('owner_id', 'is', null);
      const m = {}; (h || []).forEach(x => { (m[x.parcel_id] ||= []).push(x); });
      setFamilyHolders(m);
    }
  }
  useEffect(() => { load(); }, [id, reload]);

  if (error) return <div className="error">{error}</div>;
  if (!parcel) return <p className="muted">جارِ التحميل…</p>;

  const { holders } = holdersAt(txs, null, HOLDER_ROLES);
  const past = asOf ? holdersAt(txs, asOf, HOLDER_ROLES) : null;
  const ownChain = [...txs].reverse().map(t => ({ ...t, _parcel: parcel.parcel_number }));
  const fullChain = [...ancestorTxs, ...ownChain];
  const periods = ownershipPeriods(fullChain, HOLDER_ROLES);
  const hasAncestors = ancestorTxs.length > 0;

  async function exportHistory() {
    await exportExcel(`تسلسل-ملكية-قطعة-${parcel.parcel_number}.xlsx`, 'تسلسل الملكية', periods, [
      ...(hasAncestors ? [{ header: 'القطعة', value: p => p.parcel, width: 10 }] : []),
      { header: 'المالك', value: p => p.owner?.full_name || '', width: 28 },
      ...(staff ? [{ header: 'الرقم القومي', value: p => p.owner?.national_id || '', width: 18 }] : []),
      { header: 'المساحة', value: p => xlsArea(p.share), width: 22 },
      { header: 'من تاريخ', value: p => p.from, width: 12 },
      { header: 'سبب التملك', value: p => p.via, width: 20 },
      { header: 'إلى تاريخ', value: p => p.to || 'حتى الآن', width: 12 },
      { header: 'سبب الانتهاء', value: p => p.end || '', width: 20 },
      { header: 'الحالة', value: p => p.current ? 'مالك حالي' : 'مالك سابق', width: 12 },
    ]);
  }

  async function setStatus(status) {
    const { error } = await supabase.from('parcels').update({ status }).eq('id', id);
    if (error) alert(errMsg(error)); else setReload(r => r + 1);
  }

  const done = () => { setModal(null); setReload(r => r + 1); };

  return (
    <section>
      <a href="#/parcels" className="back">→ كل القطع</a>
      <div className="page-head">
        <h2>قطعة رقم {parcel.parcel_number} — {parcel.branches?.name}</h2>
        <div className="row">
          <a className="btn ghost" href={'#/print/' + parcel.id} target="_blank" rel="noopener">🖨 بيان ملكية</a>
          {isAdmin && parcel.status === 'active' && <>
            <button onClick={() => setModal('transfer')}>⇄ نقل ملكية</button>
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

      <div className="page-head section-head">
        <h3>حدود القطعة</h3>
        {isAdmin && <button className="ghost small" onClick={() => setModal('bounds')}>{parcel.boundaries ? 'تعديل الحدود' : '+ إضافة الحدود'}</button>}
      </div>
      <BoundariesView value={parcel.boundaries} />

      <h3>الملاك الحاليون</h3>
      {holders.length === 0 ? <p className="muted">لا يوجد ملاك مسجّلون حالياً.</p> : (
        <table>
          <thead><tr><th>الاسم</th>{staff && <th>الرقم القومي</th>}<th>الصفة</th><th>الحصة</th></tr></thead>
          <tbody>{holders.map(h => (
            <tr key={h.id} className="clickable" onClick={() => go('owners/' + h.owner_id)}>
              <td>{h.owners?.full_name}</td>{staff && <td>{h.owners?.national_id}</td>}<td>{h.role}</td><td>{fmtArea(h.area_feddan)}</td>
            </tr>))}
          </tbody>
        </table>
      )}

      {periods.length > 0 && <>
        <h3>رسم تسلسل الملكية</h3>
        <OwnershipChart txs={hasAncestors ? fullChain : fullChain.map(t => ({ ...t, _parcel: null }))} holderRoles={HOLDER_ROLES} />
        <div className="page-head section-head">
          <h3>تسلسل الملكية — كل الملاك من أول تسجيل حتى الآن</h3>
          <ExportButton onExport={exportHistory} />
        </div>
        {hasAncestors && <p className="muted small">يشمل تاريخ القطعة الأم قبل التقسيم.</p>}
        <table>
          <thead><tr>
            {hasAncestors && <th>القطعة</th>}
            <th>المالك</th><th>المساحة</th><th>من</th><th>سبب التملك</th><th>إلى</th><th>سبب الانتهاء</th><th>الحالة</th>
          </tr></thead>
          <tbody>{periods.map((p, i) => (
            <tr key={i} className={p.current ? 'current-row' : 'old-row'}>
              {hasAncestors && <td>{p.parcel}</td>}
              <td><a href={'#/owners/' + p.owner_id}>{p.owner?.full_name}</a></td>
              <td>{fmtArea(p.share)}</td>
              <td>{fmtDate(p.from)}</td>
              <td>{p.via}</td>
              <td>{p.to ? fmtDate(p.to) : <b>حتى الآن</b>}</td>
              <td>{p.end || '—'}</td>
              <td><span className={'badge-st ' + (p.current ? 'cur' : 'old')}>{p.current ? 'مالك حالي' : 'مالك سابق'}</span></td>
            </tr>))}
          </tbody>
        </table>
      </>}

      <h3>الملاك في تاريخ معيّن</h3>
      <div className="card">
        <div className="row">
          <label className="inline">اختر التاريخ
            <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} />
          </label>
          {asOf && <button className="ghost small" onClick={() => setAsOf('')}>مسح</button>}
        </div>
        {past && (past.tx ? <>
          <p className="muted small">بحسب آخر تصرف حتى هذا التاريخ: <b>{past.tx.type}</b> بتاريخ {fmtDate(past.tx.transaction_date)}</p>
          {past.holders.length === 0 ? <p className="muted">لا يوجد ملاك مسجّلون في هذا التاريخ.</p> : (
            <ul className="parties">{past.holders.map(h => (
              <li key={h.id}><span className="tag">{h.role}</span> <a href={'#/owners/' + h.owner_id}>{h.owners?.full_name}</a> — {fmtArea(h.area_feddan)}</li>
            ))}</ul>
          )}
        </> : <p className="muted">لا توجد تصرفات مسجّلة على القطعة قبل هذا التاريخ.</p>)}
      </div>

      {lineage.length > 1 && <>
        <h3>تاريخ القطعة — التقسيمات</h3>
        <div className="card">
          <FamilyTree nodes={lineage} highlight={new Set([parcel.id])} holders={familyHolders} statusLabels={PARCEL_STATUS} />
        </div>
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

      <h3>سجل التصرفات والمستندات</h3>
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
          {staff && <DocumentsPanel where={{ transaction_id: t.id }} link={{ transaction_id: t.id, parcel_id: parcel.id }}
            isAdmin={isAdmin} defaultType={TRANSFER_TYPES[t.type]?.doc || 'أخرى'} compact />}
        </div>
      ))}

      {modal === 'transfer' && <TransferForm parcel={parcel} holders={holders} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'split' && <SplitParcel parcel={parcel} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'bounds' && <EditBoundaries parcel={parcel} onClose={() => setModal(null)} onDone={done} />}
    </section>
  );
}

/** Transfer ownership (sale, inheritance, gift...): current owners give all or part of their share to new owners. */
function TransferForm({ parcel, holders, onClose, onDone }) {
  // merge rows of the same owner (e.g. "مالك" + "وارث") into one share
  const merged = Object.values(holders.reduce((m, h) => {
    const k = h.owner_id;
    m[k] = m[k] ? { ...m[k], share: m[k].share + rowSahm(h) } : { owner: h.owners, owner_id: k, share: rowSahm(h) }; // share in سهم
    return m;
  }, {}));

  const [type, setType] = useState('بيع');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [givers, setGivers] = useState(merged.map(g => ({ ...g, out: merged.length === 1 ? g.share : null })));
  const [receivers, setReceivers] = useState([{ owner: null, area: null }]);
  const [docs, setDocs] = useState([]);
  const [withContract, setWithContract] = useState(false);
  const [contract, setContract] = useState({ contract_number: '', contract_date: '', notary_office: '', price: '', content: '' });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const tt = TRANSFER_TYPES[type];
  // all amounts below are whole سهم
  const parcelSahm = rowSahm(parcel);
  const totalOut = givers.reduce((s, g) => s + (g.out || 0), 0);
  const totalIn = receivers.reduce((s, r) => s + (r.area || 0), 0);
  const noHolders = givers.length === 0;
  const balanced = noHolders ? totalIn > 0 && totalIn <= parcelSahm : totalOut > 0 && totalIn === totalOut;

  const updG = (i, v) => setGivers(givers.map((g, j) => j === i ? { ...g, out: v } : g));
  const updR = (i, k, v) => setReceivers(receivers.map((r, j) => j === i ? { ...r, [k]: v } : r));

  function changeType(t) {
    setType(t);
    setDocs(docs.map(d => ({ ...d, doc_type: TRANSFER_TYPES[t].doc })));
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    if (givers.some(g => (g.out || 0) > g.share)) return setError('لا يمكن نقل مساحة أكبر من حصة المالك.');
    if (receivers.some(r => !r.owner)) return setError('اختر المالك الجديد في كل سطر (أضفه أولاً من صفحة الملاك إن لم يكن موجوداً).');
    if (!balanced) return setError(noHolders
      ? 'أدخل مساحة المالك الجديد (لا تزيد عن مساحة القطعة).'
      : `المساحة المنقولة (${fmtSahm(totalOut)}) يجب أن تساوي مجموع مساحات الملاك الجدد (${fmtSahm(totalIn)}).`);

    const parties = buildTransferParties(givers, receivers.map(r => ({ owner_id: r.owner.id, area: r.area })), tt);

    setBusy(true);
    const { data: txId, error: rpcErr } = await supabase.rpc('record_transfer', {
      p_parcel_id: parcel.id, p_type: type, p_date: date, p_notes: notes,
      p_parties: parties, p_contract: withContract ? contract : null,
    });
    if (rpcErr) {
      setBusy(false);
      const m = rpcErr.message || '';
      return setError(/exceeds parcel area/.test(m) ? 'مجموع مساحات الملاك بعد النقل أكبر من مساحة القطعة.'
        : /not active/.test(m) ? 'القطعة ليست سارية (مقسّمة أو مؤرشفة) ولا يمكن نقل ملكيتها.'
        : /only admins/.test(m) ? 'هذا الإجراء للمسؤولين فقط.' : errMsg(rpcErr));
    }
    const failed = docs.length ? await uploadDocuments(docs, { transaction_id: txId, parcel_id: parcel.id }, setProgress) : [];
    setBusy(false);
    if (failed.length) {
      alert('تم حفظ نقل الملكية، لكن تعذّر رفع بعض المستندات:\n' + failed.join('\n') + '\nيمكنك إرفاقها لاحقاً من سجل التصرفات.');
    }
    onDone();
  }

  return (
    <Modal title={`نقل ملكية — القطعة ${parcel.parcel_number} (${fmtSahm(parcelSahm)})`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="grid2">
          <label>نوع النقل
            <select value={type} onChange={e => changeType(e.target.value)}>
              {Object.keys(TRANSFER_TYPES).map(t => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>التاريخ<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        </div>

        <h4>١. من الملاك الحاليين ({tt.from})</h4>
        {noHolders ? <p className="muted small">لا يوجد ملاك حاليون مسجّلون لهذه القطعة؛ سيُسجّل المالك الجديد مباشرة.</p> : <>
          <p className="muted small">اكتب المساحة التي تنتقل من كل مالك. من ينقل حصته كلها يصبح «مالكاً سابقاً»، ومن ينقل جزءاً يبقى مالكاً للباقي.</p>
          {givers.map((g, i) => (
            <div className="giver-row" key={g.owner_id}>
              <div><b>{g.owner?.full_name}</b> <span className="muted small">— حصته {fmtSahm(g.share)}</span></div>
              <AreaInput value={g.out} compact max={g.share} onChange={v => updG(i, v)} />
              <span className={'small ' + ((g.out || 0) > g.share ? 'error-text' : 'muted')}>
                {(g.out || 0) > g.share ? 'أكبر من حصته!'
                  : (g.out || 0) > 0
                    ? (g.share - g.out > 0 ? `يبقى له ${fmtSahm(g.share - g.out)}` : 'يصبح مالكاً سابقاً')
                    : 'لا يتغيّر'}
              </span>
              <button type="button" className="ghost small" onClick={() => updG(i, g.share)}>الحصة كلها</button>
            </div>
          ))}
        </>}

        <h4>٢. إلى الملاك الجدد ({tt.to})</h4>
        {receivers.map((r, i) => (
          <div className="party-row" key={i}>
            <OwnerPicker value={r.owner} onChange={v => updR(i, 'owner', v)} />
            <AreaInput value={r.area} compact onChange={v => updR(i, 'area', v)} />
            <span />
            {receivers.length > 1 && <button type="button" className="ghost small" onClick={() => setReceivers(receivers.filter((_, j) => j !== i))}>حذف</button>}
          </div>
        ))}
        <button type="button" className="ghost small" onClick={() => setReceivers([...receivers, { owner: null, area: null }])}>+ مالك جديد آخر</button>
        <div className="sum-line">
          {!noHolders && <span>المنقول: {fmtSahm(totalOut)}</span>}
          <span>للملاك الجدد: {fmtSahm(totalIn)}</span>
          {(totalOut > 0 || totalIn > 0) && <span className={balanced ? 'ok' : 'bad'}>{balanced ? '✓ متوازن' : '✗ غير متوازن'}</span>}
        </div>

        <h4>٣. المستندات ({tt.doc} وغيره)</h4>
        <DocPicker items={docs} onChange={setDocs} defaultType={tt.doc} />

        <label className="check"><input type="checkbox" checked={withContract} onChange={e => setWithContract(e.target.checked)} /> إضافة بيانات العقد (رقم، مكتب الشهر العقاري، الثمن)</label>
        {withContract && (
          <div className="grid2">
            <label>رقم العقد<input value={contract.contract_number} onChange={e => setContract({ ...contract, contract_number: e.target.value })} /></label>
            <label>تاريخ العقد<input type="date" value={contract.contract_date} onChange={e => setContract({ ...contract, contract_date: e.target.value })} /></label>
            <label>مكتب الشهر العقاري<input value={contract.notary_office} onChange={e => setContract({ ...contract, notary_office: e.target.value })} /></label>
            <label>الثمن (ج.م)<input type="number" step="any" min="0" value={contract.price} onChange={e => setContract({ ...contract, price: e.target.value })} /></label>
            <label className="span2">نص العقد / ملخصه<textarea rows={3} value={contract.content} onChange={e => setContract({ ...contract, content: e.target.value })} /></label>
          </div>
        )}
        <label>ملاحظات<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} /></label>

        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? (progress || 'جارِ الحفظ…') : 'حفظ نقل الملكية'}</button></div>
      </form>
    </Modal>
  );
}

function SplitParcel({ parcel, onClose, onDone }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [parts, setParts] = useState([{ number: '', area: null, owner: null }, { number: '', area: null, owner: null }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const parcelSahm = rowSahm(parcel);
  const total = parts.reduce((s, p) => s + (p.area || 0), 0); // whole سهم
  const upd = (i, k, v) => setParts(parts.map((x, j) => j === i ? { ...x, [k]: v } : x));

  async function save(e) {
    e.preventDefault();
    setError('');
    if (parts.some(p => !p.area)) return setError('أدخل مساحة كل قطعة جديدة');
    if (total !== parcelSahm) return setError(`مجموع مساحات القطع الجديدة (${fmtSahm(total)}) يجب أن يساوي مساحة القطعة الأصلية (${fmtSahm(parcelSahm)})`);
    const nums = parts.map(p => Number(p.number));
    if (new Set(nums).size !== nums.length) return setError('أرقام القطع الجديدة مكررة');
    setBusy(true);
    const { data: clash } = await supabase.from('parcels').select('parcel_number').eq('branch_id', parcel.branch_id).in('parcel_number', nums);
    if (clash?.length) { setBusy(false); return setError(`الرقم ${clash[0].parcel_number} مستخدم بالفعل في هذا الفرع`); }

    const rootId = parcel.root_id || parcel.id;
    const children = parts.map(p => ({ id: crypto.randomUUID(), branch_id: parcel.branch_id, parcel_number: Number(p.number), area_sahm: p.area, parent_id: parcel.id, root_id: rootId, status: 'active' }));
    let r = await supabase.from('parcels').insert(children);
    if (!r.error) r = await supabase.from('transactions').insert({
      parcel_id: parcel.id, type: 'تقسيم', transaction_date: date,
      notes: 'قُسّمت إلى القطع: ' + children.map(c => `${c.parcel_number} (${fmtSahm(c.area_sahm)})`).join('، '),
    });
    for (let i = 0; !r.error && i < parts.length; i++) {
      if (!parts[i].owner) continue;
      const txId = crypto.randomUUID();
      r = await supabase.from('transactions').insert({ id: txId, parcel_id: children[i].id, type: 'تقسيم', transaction_date: date, notes: `ناتجة عن تقسيم القطعة ${parcel.parcel_number}` });
      if (!r.error) r = await supabase.from('transaction_parties').insert({ transaction_id: txId, owner_id: parts[i].owner.id, role: 'مالك', area_sahm: children[i].area_sahm });
    }
    if (!r.error) r = await supabase.from('parcels').update({ status: 'split' }).eq('id', parcel.id);
    setBusy(false);
    if (r.error) return setError(errMsg(r.error));
    onDone();
  }

  return (
    <Modal title={`تقسيم القطعة ${parcel.parcel_number} (${fmtSahm(parcelSahm)})`} onClose={onClose}>
      <form onSubmit={save}>
        <label>تاريخ التقسيم<input type="date" value={date} onChange={e => setDate(e.target.value)} required /></label>
        <h4>القطع الجديدة</h4>
        {parts.map((p, i) => (
          <div className="party-row" key={i}>
            <input type="number" placeholder="رقم القطعة" value={p.number} onChange={e => upd(i, 'number', e.target.value)} required />
            <AreaInput value={p.area} compact onChange={v => upd(i, 'area', v)} />
            <OwnerPicker value={p.owner} onChange={v => upd(i, 'owner', v)} />
            {parts.length > 2 && <button type="button" className="ghost small" onClick={() => setParts(parts.filter((_, j) => j !== i))}>حذف</button>}
          </div>
        ))}
        <button type="button" className="ghost small" onClick={() => setParts([...parts, { number: '', area: null, owner: null }])}>+ قطعة أخرى</button>
        <p className={'small ' + (total === parcelSahm ? 'ok-text' : 'muted')}>المجموع: {fmtSahm(total)} من {fmtSahm(parcelSahm)}. المالك لكل قطعة اختياري.</p>
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'تنفيذ التقسيم'}</button></div>
      </form>
    </Modal>
  );
}

function EditBoundaries({ parcel, onClose, onDone }) {
  const [bounds, setBounds] = useState(parcel.boundaries || {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    const bErr = boundaryErrors(bounds);
    if (bErr.length) return setError(bErr.join('، '));
    setBusy(true);
    const { error } = await supabase.from('parcels').update({ boundaries: cleanBoundaries(bounds) }).eq('id', parcel.id);
    setBusy(false);
    if (error) return setError(errMsg(error));
    onDone();
  }
  return (
    <Modal title={`حدود القطعة ${parcel.parcel_number}`} onClose={onClose}>
      <form onSubmit={save}>
        <BoundariesInput value={bounds} onChange={setBounds} areaSahm={rowSahm(parcel)} />
        {error && <div className="error">{error}</div>}
        <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ الحدود'}</button></div>
      </form>
    </Modal>
  );
}
