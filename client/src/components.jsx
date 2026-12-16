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
