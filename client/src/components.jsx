import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="ghost small" type="button" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function useBranches() {
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    supabase.from('branches').select('*').order('id').then(({ data }) => setBranches(data || []));
  }, []);
  return branches;
}

/** Search owners by name or national ID and pick one. */
export function OwnerPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  useEffect(() => {
    if (value || q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      const s = q.trim().replace(/[%,()]/g, '');
      const { data } = await supabase.from('owners').select('id, full_name, national_id')
        .or(`full_name.ilike.%${s}%,national_id.ilike.%${s}%`).limit(8);
      setResults(data || []);
    }, 250);
    return () => clearTimeout(t);
  }, [q, value]);

  if (value) {
    return (
      <div className="picked">
        <span>{value.full_name} <span className="muted small">({value.national_id})</span></span>
        <button type="button" className="ghost small" onClick={() => { onChange(null); setQ(''); }}>تغيير</button>
      </div>
    );
  }
  return (
    <div className="picker">
      <input placeholder="ابحث بالاسم أو الرقم القومي" value={q} onChange={e => setQ(e.target.value)} />
      {results.length > 0 && (
        <ul className="dropdown">
          {results.map(o => (
            <li key={o.id} onMouseDown={() => onChange(o)}>{o.full_name} <span className="muted small">{o.national_id}</span></li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && results.length === 0 && <div className="muted small">لا يوجد مالك بهذا الاسم — أضفه أولاً من صفحة الملاك.</div>}
    </div>
  );
}

export const go = (path) => { window.location.hash = '/' + path; };

export const fmtArea = (n) => (n == null ? '—' : `${Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 4 })} فدان`);
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('ar-EG') : '—');

/** Turn objects + column specs into a sheet for write-excel-file (header row + data rows). */
export function toSheet(rows, columns, sheet) {
  const header = columns.map(c => ({ value: c.header, fontWeight: 'bold' }));
  const body = rows.map((r, i) => columns.map(c => {
    const v = c.value(r, i);
    if (v === null || v === undefined || v === '') return null;
    return c.type === Number ? { value: Number(v), type: Number } : { value: String(v), type: String };
  }));
  return { sheet, data: [header, ...body], columns: columns.map(c => ({ width: c.width || 18 })), rightToLeft: true, stickyRowsCount: 1 };
}

/** Download one or more sheets as a real .xlsx file. sheets = [toSheet(...), ...] */
export async function exportSheets(fileName, sheets) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(sheets).toFile(fileName);
}

/** Download rows as a single-sheet .xlsx file (right-to-left). */
export async function exportExcel(fileName, sheet, rows, columns) {
  await exportSheets(fileName, [toSheet(rows, columns, sheet)]);
}

export function ExportButton({ onExport, label = 'تصدير Excel' }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className="ghost" disabled={busy}
      onClick={async () => { setBusy(true); try { await onExport(); } catch (e) { alert('تعذّر التصدير: ' + (e.message || e)); } setBusy(false); }}>
      {busy ? '…' : '⬇ ' + label}
    </button>
  );
}

export const todayStamp = () => new Date().toISOString().slice(0, 10);

/** Holder-type parties of the latest transaction on or before `date` (txs sorted newest first). */
export function holdersAt(txs, date, holderRoles) {
  const tx = txs.find(t => !date || t.transaction_date <= date);
  return { tx, holders: tx ? tx.transaction_parties.filter(x => holderRoles.includes(x.role)) : [] };
}

/** owner_id -> national_id, for logged-in staff only (guests cannot read that column). */
export async function nationalIdMap(ownerIds) {
  const ids = [...new Set(ownerIds.filter(Boolean))];
  const map = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from('owners').select('id, national_id').in('id', ids.slice(i, i + 200));
    if (error) throw error;
    (data || []).forEach(o => { map[o.id] = o.national_id; });
  }
  return map;
}

/* ---------------- Documents (scanned contracts, deeds, IDs) ---------------- */

export const DOC_TYPES = ['عقد بيع', 'إعلام وراثة', 'عقد هبة', 'صورة بطاقة', 'توكيل', 'حكم محكمة', 'كشف مساحة', 'أخرى'];
const BUCKET = 'contracts';
const MAX_BYTES = 10 * 1024 * 1024;

/** Upload files and link them to a transaction / owner / parcel. Returns a list of failure messages. */
export async function uploadDocuments(items, link) {
  const failed = [];
  for (const it of items) {
    const ext = ((it.file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'bin';
    const folder = link.transaction_id ? `transactions/${link.transaction_id}`
      : link.owner_id ? `owners/${link.owner_id}` : `parcels/${link.parcel_id}`;
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from(BUCKET).upload(path, it.file, { contentType: it.file.type || undefined });
    if (up.error) { failed.push(`${it.file.name}: ${up.error.message}`); continue; }
    const ins = await supabase.from('documents').insert({
      ...link, doc_type: it.doc_type, file_path: path, file_name: it.file.name,
      mime_type: it.file.type || null, size_bytes: it.file.size,
    });
    if (ins.error) { failed.push(`${it.file.name}: ${ins.error.message}`); await supabase.storage.from(BUCKET).remove([path]); }
  }
  return failed;
}

const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Choose files (images / PDF) and a document type for each. */
export function DocPicker({ items, onChange, defaultType = 'أخرى' }) {
  const [warn, setWarn] = useState('');
  function add(e) {
    const files = [...e.target.files];
    e.target.value = '';
    const ok = files.filter(f => f.size <= MAX_BYTES);
    setWarn(ok.length < files.length ? 'بعض الملفات أكبر من 10 ميجابايت ولم تُضف.' : '');
    onChange([...items, ...ok.map(file => ({ file, doc_type: defaultType }))]);
  }
  return (
    <div className="docpicker">
      <label className="btn ghost small filebtn">📎 إرفاق صور أو ملفات PDF
        <input type="file" multiple accept="image/*,application/pdf" onChange={add} />
      </label>
      {warn && <div className="error small">{warn}</div>}
      {items.length > 0 && (
        <ul className="doclist-pick">
          {items.map((it, i) => (
            <li key={i}>
              <span className="fname">{it.file.name} <span className="muted small">({fmtSize(it.file.size)})</span></span>
              <select value={it.doc_type} onChange={e => onChange(items.map((x, j) => j === i ? { ...x, doc_type: e.target.value } : x))}>
                {DOC_TYPES.map(t => <option key={t}>{t}</option>)}
              </select>
              <button type="button" className="ghost small" onClick={() => onChange(items.filter((_, j) => j !== i))}>حذف</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Show the documents linked to a transaction / owner / parcel; admins can attach and delete. */
export function DocumentsPanel({ where, link, isAdmin, defaultType, emptyText = 'لا توجد مستندات مرفقة.', compact = false }) {
  const [docs, setDocs] = useState(null);
  const [urls, setUrls] = useState({});
  const [adding, setAdding] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = JSON.stringify(where);

  async function load() {
    let q = supabase.from('documents').select('*').order('created_at');
    for (const [k, v] of Object.entries(where)) q = q.eq(k, v);
    const { data, error } = await q;
    if (error) { setError(error.message); setDocs([]); return; }
    setDocs(data || []);
    if (data?.length) {
      const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(data.map(d => d.file_path), 3600);
      const m = {}; (signed || []).forEach(s => { if (s.signedUrl) m[s.path] = s.signedUrl; });
      setUrls(m);
    }
  }
  useEffect(() => { load(); }, [key]);

  async function upload() {
    setBusy(true); setError('');
    const failed = await uploadDocuments(adding, link || where);
    setBusy(false);
    if (failed.length) setError('تعذّر رفع: ' + failed.join('، '));
    setAdding([]);
    load();
  }
  async function remove(d) {
    if (!confirm(`حذف المستند «${d.file_name}» نهائياً؟`)) return;
    await supabase.storage.from(BUCKET).remove([d.file_path]);
    const { error } = await supabase.from('documents').delete().eq('id', d.id);
    if (error) setError(error.message); else load();
  }

  if (docs === null) return null;
  return (
    <div className={'docs' + (compact ? ' compact' : '')}>
      {docs.length === 0 ? (!compact && <p className="muted small">{emptyText}</p>) : (
        <div className="docgrid">
          {docs.map(d => {
            const url = urls[d.file_path];
            const isImg = (d.mime_type || '').startsWith('image/');
            return (
              <div className="doc" key={d.id}>
                <a href={url} target="_blank" rel="noopener" title={d.file_name}>
                  {isImg && url ? <img src={url} alt={d.file_name} loading="lazy" /> : <div className="docicon">{(d.mime_type || '').includes('pdf') ? 'PDF' : '📄'}</div>}
                </a>
                <div className="doccap"><b>{d.doc_type}</b><span className="muted">{d.file_name}</span></div>
                {isAdmin && <button type="button" className="ghost small" onClick={() => remove(d)}>حذف</button>}
              </div>
            );
          })}
        </div>
      )}
      {isAdmin && <>
        <DocPicker items={adding} onChange={setAdding} defaultType={defaultType} />
        {adding.length > 0 && <button type="button" className="small" disabled={busy} onClick={upload}>{busy ? 'جارِ الرفع…' : `رفع ${adding.length} ملف`}</button>}
      </>}
      {error && <div className="error small">{error}</div>}
    </div>
  );
}

/* ---------------- Parcel family tree ---------------- */

/** Nested tree of a parcel family. nodes: [{id, parcel_number, parent_id, area_feddan, status}] */
export function FamilyTree({ nodes, highlight = new Set(), holders = {}, statusLabels = {} }) {
  const ids = new Set(nodes.map(n => n.id));
  const roots = nodes.filter(n => !n.parent_id || !ids.has(n.parent_id));
  const Level = ({ list }) => (
    <ul>
      {list.sort((a, b) => a.parcel_number - b.parcel_number).map(n => {
        const kids = nodes.filter(c => c.parent_id === n.id);
        const hs = holders[n.id] || [];
        return (
          <li key={n.id}>
            <a href={'#/parcels/' + n.id} className={highlight.has(n.id) ? 'tree-current' : ''}>قطعة {n.parcel_number}</a>
            <span className="muted small"> — {fmtArea(n.area_feddan)} — {statusLabels[n.status] || n.status}</span>
            {hs.length > 0 && <span className="tree-holders"> — {hs.map(h => h.full_name).join('، ')}</span>}
            {kids.length > 0 && <Level list={kids} />}
          </li>
        );
      })}
    </ul>
  );
  return <div className="tree"><Level list={roots} /></div>;
}

/* ---------------- Ownership periods ---------------- */

/**
 * Turn a parcel's transactions (oldest first) into ownership periods:
 * who held how much, from when, how they got it, until when and why it ended.
 */
export function ownershipPeriods(txs, holderRoles) {
  const open = new Map();
  const out = [];
  for (const t of txs) {
    const now = new Map();
    for (const x of t.transaction_parties || []) {
      if (!holderRoles.includes(x.role)) continue;
      const cur = now.get(x.owner_id);
      now.set(x.owner_id, { owner: x.owners, share: (cur ? cur.share : 0) + Number(x.area_feddan) });
    }
    const changed = new Set();
    for (const [id, p] of open) {
      const n = now.get(id);
      if (!n || Math.abs(n.share - p.share) > 1e-9) {
        out.push({ ...p, to: t.transaction_date, end: n ? `${t.type} (تغيّرت الحصة)` : t.type });
        open.delete(id);
        if (n) changed.add(id);
      }
    }
    for (const [id, n] of now) {
      if (!open.has(id)) {
        open.set(id, {
          owner_id: id, owner: n.owner, share: n.share, from: t.transaction_date,
          via: changed.has(id) ? `${t.type} (الحصة المتبقية)` : t.type, parcel: t._parcel, txId: t.id,
        });
      }
    }
  }
  for (const p of open.values()) out.push({ ...p, to: null, end: null, current: true });
  return out.sort((a, b) => (a.from || '').localeCompare(b.from || '') || (a.current ? 1 : 0) - (b.current ? 1 : 0));
}
