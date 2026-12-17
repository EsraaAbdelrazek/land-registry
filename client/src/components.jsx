import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { compressImage, ocrImage, canOcr } from './ocr.js';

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

/* ---------------- Areas: فدان / قيراط / سهم ----------------
 * 1 فدان = 24 قيراط, 1 قيراط = 24 سهم  =>  1 فدان = 576 سهم.
 * The database stores whole سهم (area_sahm); area_feddan is derived from it. */
export const SAHM_PER_FEDDAN = 576;
export const toSahm = (feddan) => Math.round(Number(feddan || 0) * SAHM_PER_FEDDAN);
/** sahm of a row that has area_sahm (new) or only area_feddan (older views). */
export const rowSahm = (x, key = 'area') => (x?.[key + '_sahm'] != null ? Number(x[key + '_sahm']) : toSahm(x?.[key + '_feddan']));
export const splitSahm = (s) => {
  const n = Math.max(0, Math.round(Number(s) || 0));
  return { f: Math.floor(n / 576), q: Math.floor((n % 576) / 24), s: n % 24 };
};
/** "٢ فدان ٥ قيراط ١٢ سهم" (arabic digits) or with latin digits for Excel. */
export function fmtSahm(sahm, latin = false) {
  if (sahm == null || Number.isNaN(Number(sahm))) return '—';
  const { f, q, s } = splitSahm(sahm);
  const d = (n) => (latin ? String(n) : n.toLocaleString('ar-EG'));
  const parts = [];
  if (f) parts.push(`${d(f)} فدان`);
  if (q) parts.push(`${d(q)} قيراط`);
  if (s) parts.push(`${d(s)} سهم`);
  return parts.length ? parts.join(' ') : d(0);
}
/** Format an area given in feddan (as most queries return it). */
export const fmtArea = (n) => (n == null ? '—' : fmtSahm(toSahm(n)));
/** Same, with latin digits — for Excel cells. */
export const xlsArea = (n) => (n == null || n === '' ? '' : fmtSahm(toSahm(n), true));

/** Three boxes: فدان / قيراط / سهم. value and onChange are in whole سهم (null = empty). */
export function AreaInput({ value, onChange, max, required = false, compact = false }) {
  const toParts = (v) => (v == null ? { f: '', q: '', s: '' } : (({ f, q, s }) => ({ f: String(f), q: String(q), s: String(s) }))(splitSahm(v)));
  const [p, setP] = useState(toParts(value));
  const total = (x) => (x.f === '' && x.q === '' && x.s === '') ? null
    : (Number(x.f) || 0) * 576 + (Number(x.q) || 0) * 24 + (Number(x.s) || 0);
  useEffect(() => { if (total(p) !== (value ?? null)) setP(toParts(value)); }, [value]);
  function set(k, v) {
    const clean = v.replace(/[^\d٠-٩]/g, '').replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
    const next = { ...p, [k]: clean };
    setP(next);
    onChange(total(next));
  }
  const over = max != null && (total(p) || 0) > max;
  const bad = (k) => k !== 'f' && Number(p[k]) > 23;
  return (
    <div className={'areainput' + (compact ? ' compact' : '') + (over ? ' over' : '')}>
      {[['f', 'فدان'], ['q', 'قيراط'], ['s', 'سهم']].map(([k, label]) => (
        <label key={k} className={bad(k) ? 'bad' : ''}>
          <input inputMode="numeric" value={p[k]} placeholder="0" onChange={e => set(k, e.target.value)}
            required={required && k === 'f' && p.q === '' && p.s === ''} aria-label={label} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}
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

/**
 * Upload files and link them to a transaction / owner / parcel. Returns a list of failure messages.
 * Photos are compressed first, and the Arabic text of each image is read (OCR) so it can be searched.
 * onProgress(message) reports what is happening, for long uploads.
 */
export async function uploadDocuments(items, link, onProgress = () => {}) {
  const failed = [];
  const n = items.length;
  const of = (i) => (n > 1 ? ` (${(i + 1).toLocaleString('ar-EG')} من ${n.toLocaleString('ar-EG')})` : '');
  for (const [i, it] of items.entries()) {
    onProgress('جارِ تجهيز الملف' + of(i) + '…');
    const file = await compressImage(it.file);
    const ext = ((file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')) || 'bin';
    const folder = link.transaction_id ? `transactions/${link.transaction_id}`
      : link.owner_id ? `owners/${link.owner_id}` : `parcels/${link.parcel_id}`;
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    onProgress('جارِ الرفع' + of(i) + '…');
    const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined });
    if (up.error) { failed.push(`${it.file.name}: ${up.error.message}`); continue; }
    let ocr_text = null;
    if (canOcr(file.type)) {
      onProgress('جارِ قراءة نص المستند' + of(i) + '… (أول مرة قد تستغرق دقيقة)');
      // read the original, sharper image when the browser can; the smaller copy is what gets stored
      const src = canOcr(it.file.type) ? it.file : file;
      try { ocr_text = (await ocrImage(src)) || null; } catch { /* text can be read later from the document card */ }
    }
    const ins = await supabase.from('documents').insert({
      ...link, doc_type: it.doc_type, file_path: path, file_name: file.name,
      mime_type: file.type || null, size_bytes: file.size, ocr_text,
    });
    if (ins.error) { failed.push(`${it.file.name}: ${ins.error.message}`); await supabase.storage.from(BUCKET).remove([path]); }
  }
  onProgress('');
  return failed;
}

const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Choose files (images / PDF) and a document type for each. */
export function DocPicker({ items, onChange, defaultType = 'أخرى' }) {
  const [warn, setWarn] = useState('');
  function add(e) {
    const files = [...e.target.files];
    e.target.value = '';
    // photos are compressed before upload, so a large phone photo is fine; PDFs are uploaded as they are
    const ok = files.filter(f => f.size <= (f.type.startsWith('image/') ? 4 * MAX_BYTES : MAX_BYTES));
    setWarn(ok.length < files.length ? 'بعض الملفات كبيرة جداً ولم تُضف (الحد: 10 ميجابايت لملف PDF، و40 للصورة).' : '');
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
  const [progress, setProgress] = useState('');
  const [textOf, setTextOf] = useState(null);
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
    const failed = await uploadDocuments(adding, link || where, setProgress);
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
                <div className="row">
                  {(d.ocr_text || (isAdmin && canOcr(d.mime_type))) && <button type="button" className="ghost small" onClick={() => setTextOf(d)}>📝 النص</button>}
                  {isAdmin && <button type="button" className="ghost small" onClick={() => remove(d)}>حذف</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {isAdmin && <>
        <DocPicker items={adding} onChange={setAdding} defaultType={defaultType} />
        {adding.length > 0 && <button type="button" className="small" disabled={busy} onClick={upload}>{busy ? (progress || 'جارِ الرفع…') : `رفع ${adding.length} ملف`}</button>}
      </>}
      {error && <div className="error small">{error}</div>}
      {textOf && <DocText doc={textOf} url={urls[textOf.file_path]} isAdmin={isAdmin} onClose={() => setTextOf(null)} onSaved={() => { setTextOf(null); load(); }} />}
    </div>
  );
}

/** The text read from a scanned document: shown to staff, read again or corrected by admins. */
function DocText({ doc, url, isAdmin, onClose, onSaved }) {
  const [text, setText] = useState(doc.ocr_text || '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function readAgain() {
    setError(''); setBusy('جارِ قراءة النص… (أول مرة قد تستغرق دقيقة)');
    try {
      const t = await ocrImage(url);
      setText(t);
      if (!t) setError('لم يُعثر على نص مقروء في الصورة.');
    } catch (e) { setError(e.message || 'تعذّرت قراءة النص.'); }
    setBusy('');
  }
  async function save() {
    setBusy('جارِ الحفظ…'); setError('');
    const { error } = await supabase.from('documents').update({ ocr_text: text.trim() || null }).eq('id', doc.id);
    setBusy('');
    if (error) setError(error.message); else onSaved();
  }

  return (
    <Modal title={`نص المستند — ${doc.doc_type}`} onClose={onClose}>
      <p className="muted small">النص مقروء آلياً من صورة المستند ويُستخدم في البحث. القراءة جيدة للكتابة المطبوعة، وأضعف للخط اليدوي والأرقام، فراجِع الأسماء والأرقام المهمة{isAdmin ? ' وصحّحها هنا' : ''}.</p>
      {isAdmin ? (
        <textarea className="ocr-text" dir="rtl" rows={12} value={text} onChange={e => setText(e.target.value)} placeholder="لا يوجد نص بعد. اضغط «قراءة النص من الصورة»." />
      ) : (
        <pre className="ocr-text">{text}</pre>
      )}
      {error && <div className="error small">{error}</div>}
      {isAdmin && (
        <div className="row spread">
          {canOcr(doc.mime_type) && url ? <button type="button" className="ghost small" disabled={!!busy} onClick={readAgain}>🔍 قراءة النص من الصورة</button> : <span />}
          <button type="button" disabled={!!busy} onClick={save}>{busy || 'حفظ النص'}</button>
        </div>
      )}
    </Modal>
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
      now.set(x.owner_id, { owner: x.owners, share: (cur ? cur.share : 0) + rowSahm(x) / SAHM_PER_FEDDAN });
    }
    const changed = new Set();
    for (const [id, p] of open) {
      const n = now.get(id);
      if (!n || toSahm(n.share) !== toSahm(p.share)) {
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

/* ---------------- Ownership chart ---------------- */

const GIVING_ROLES = ['بائع', 'مورّث', 'واهب', 'متنازل'];
const RECEIVING_ROLES = ['مشتري', 'وارث', 'موهوب له'];

/**
 * Turn a parcel's transactions (oldest first) into chart rows: one row per transaction
 * that leaves owners behind, one box per owner with their share, and arrows from where
 * each share came from.
 */
export function buildOwnershipChart(txs, holderRoles) {
  const rows = [];
  let prev = null; // { byOwner: Map(owner_id -> node) }
  for (const t of txs) {
    const parties = t.transaction_parties || [];
    const held = new Map();
    for (const x of parties) {
      if (!holderRoles.includes(x.role)) continue;
      const cur = held.get(x.owner_id);
      held.set(x.owner_id, {
        owner_id: x.owner_id, name: x.owners?.full_name || '', sahm: (cur?.sahm || 0) + rowSahm(x),
        received: (cur?.received) || RECEIVING_ROLES.includes(x.role),
      });
    }
    if (!held.size) continue; // e.g. the parent's own "تقسيم" record: no owners stay on it
    const givers = [...new Set(parties.filter(x => GIVING_ROLES.includes(x.role)).map(x => x.owner_id))];
    const nodes = [];
    for (const h of held.values()) {
      const before = prev?.byOwner.get(h.owner_id);
      const from = [];
      if (before) from.push(before.key);
      if (h.received) givers.forEach(g => { const gn = prev?.byOwner.get(g); if (gn && !from.includes(gn.key)) from.push(gn.key); });
      const unchanged = !!before && before.sahm === h.sahm && !h.received;
      nodes.push({ ...h, key: `${t.id}:${h.owner_id}`, from, unchanged, kept: !!before && !unchanged && !h.received && t.type !== 'تقسيم' });
    }
    // keep owners in the same left-right order as the row above, newcomers after their givers
    const order = new Map((prev?.nodes || []).map((n, i) => [n.key, i]));
    const pos = (n) => Math.min(...n.from.map(k => order.get(k) ?? 99), 99) + (n.received ? 0.5 : 0);
    nodes.sort((a, b) => pos(a) - pos(b));
    const row = { tx: t, nodes, byOwner: new Map(nodes.map(n => [n.owner_id, n])) };
    rows.push(row);
    prev = row;
  }
  // current = in the last row; walk back along unchanged links so older boxes of the same holding stay "current" too
  const current = new Set((rows.at(-1)?.nodes || []).map(n => n.key));
  for (let i = rows.length - 1; i > 0; i--) {
    for (const n of rows[i].nodes) {
      if (current.has(n.key) && n.unchanged) current.add(n.from[0]);
    }
  }
  return { rows, current };
}

/** Drawing of who owned what after every operation (newest at the bottom). */
export function OwnershipChart({ txs, holderRoles }) {
  const { rows, current } = buildOwnershipChart(txs, holderRoles);
  if (!rows.length) return null;
  const W = 150, H = 54, GAP = 18, ROWGAP = 46, LABEL = 130, TOP = 10;
  const maxN = Math.max(...rows.map(r => r.nodes.length));
  const width = LABEL + maxN * W + (maxN - 1) * GAP + 20;
  const height = TOP + rows.length * H + (rows.length - 1) * ROWGAP + 10;
  const place = new Map();
  rows.forEach((r, ri) => {
    const rowW = r.nodes.length * W + (r.nodes.length - 1) * GAP;
    const start = (width - LABEL - rowW) / 2 + rowW; // right edge of the first box (right-to-left)
    r.nodes.forEach((n, ni) => place.set(n.key, { x: start - ni * (W + GAP) - W, y: TOP + ri * (H + ROWGAP) }));
  });
  const short = (s) => (s.length > 20 ? s.slice(0, 19) + '…' : s);
  return (
    <div className="ochart">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="رسم تسلسل الملكية">
        {rows.map(r => r.nodes.map(n => n.from.map(k => {
          const a = place.get(k), b = place.get(n.key);
          if (!a || !b) return null;
          const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y - 4, my = (y1 + y2) / 2;
          return <path key={k + n.key} d={`M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`}
            className={'olink' + (n.unchanged ? ' same' : '')} markerEnd="url(#oarrow)" />;
        })))}
        <defs>
          <marker id="oarrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M2 1L8 5L2 9" fill="none" stroke="context-stroke" strokeWidth="1.5" />
          </marker>
        </defs>
        {rows.map((r, ri) => {
          const y = TOP + ri * (H + ROWGAP);
          return (
            <g key={r.tx.id}>
              <text className="orow-date" x={width - 4} y={y + 20} textAnchor="end">{fmtDate(r.tx.transaction_date)}</text>
              <text className="orow-type" x={width - 4} y={y + 40} textAnchor="end">{r.tx.type}{r.tx._parcel != null ? ` — قطعة ${r.tx._parcel}` : ''}</text>
              {r.nodes.map(n => {
                const p = place.get(n.key);
                const cur = current.has(n.key);
                return (
                  <a key={n.key} href={'#/owners/' + n.owner_id}>
                    <title>{`${n.name} — ${fmtSahm(n.sahm)}`}</title>
                    <rect className={'onode' + (cur ? ' cur' : '')} x={p.x} y={p.y} width={W} height={H} rx="8" />
                    <text className="oname" x={p.x + W / 2} y={p.y + 22} textAnchor="middle">{short(n.name)}</text>
                    <text className="oarea" x={p.x + W / 2} y={p.y + 41} textAnchor="middle">
                      {fmtSahm(n.sahm)}{n.unchanged ? ' — كما هي' : n.kept ? ' — المتبقي' : ''}
                    </text>
                  </a>
                );
              })}
            </g>
          );
        })}
      </svg>
      <div className="olegend"><span className="sw cur" /> مالك حالي <span className="sw" /> مالك سابق
        <span className="muted"> — اضغط على أي اسم لفتح صفحة المالك</span></div>
    </div>
  );
}

/* ---------------- Pure helpers (unit-tested in tests/unit) ---------------- */

/**
 * Build the parties of a transfer, all amounts in whole سهم.
 * givers:    [{ owner_id, share, out }]  — every current owner, with how much they give (out, may be 0/null)
 * receivers: [{ owner_id, area }]        — the new owners and how much each receives
 * roles:     { from, to }                — e.g. بائع / مشتري
 * Every current owner appears: what they give (role `from`) and what they keep (role مالك),
 * so the record always lists the full set of owners after the operation.
 */
export function buildTransferParties(givers, receivers, roles) {
  const parties = [];
  for (const g of givers) {
    const out = g.out || 0;
    const keep = g.share - out;
    if (out > 0) parties.push({ owner_id: g.owner_id, role: roles.from, sahm: out });
    if (keep > 0) parties.push({ owner_id: g.owner_id, role: 'مالك', sahm: keep });
  }
  for (const r of receivers) parties.push({ owner_id: r.owner_id, role: roles.to, sahm: r.area });
  return parties;
}

/** Merge holding rows of the same parcel (an owner can hold e.g. مالك + موهوب له on one parcel). */
export function byParcel(holdings) {
  const m = new Map();
  for (const h of holdings) {
    const cur = m.get(h.parcel_id);
    if (cur) m.set(h.parcel_id, { ...cur, share_feddan: Number(cur.share_feddan || 0) + Number(h.share_feddan || 0), role: cur.role === h.role ? cur.role : `${cur.role}، ${h.role}` });
    else m.set(h.parcel_id, { ...h });
  }
  return [...m.values()];
}

/* ---------------- Parcel boundaries: بحري / قبلي / شرقي / غربي ---------------- */

export const SIDES = [['north', 'بحري'], ['south', 'قبلي'], ['east', 'شرقي'], ['west', 'غربي']];
export const M2_PER_FEDDAN = 4200.83;

/** Clean the form value for saving: numbers for lengths, trimmed text, empty sides dropped; null if nothing. */
export function cleanBoundaries(b) {
  const out = {};
  for (const [k] of SIDES) {
    const side = b?.[k] || {};
    const length = side.length === '' || side.length == null ? null : Number(String(side.length).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace('٫', '.'));
    const border = (side.border || '').trim();
    if ((length != null && !Number.isNaN(length)) || border) out[k] = { length: Number.isNaN(length) ? null : length, border: border || null };
  }
  return Object.keys(out).length ? out : null;
}

/** Problems a user should fix before saving (negative/invalid lengths). */
export function boundaryErrors(b) {
  const errs = [];
  for (const [k, label] of SIDES) {
    const v = b?.[k]?.length;
    if (v === '' || v == null) continue;
    const n = Number(String(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace('٫', '.'));
    if (Number.isNaN(n) || n <= 0) errs.push(`طول الحد ال${label} غير صحيح`);
  }
  return errs;
}

/**
 * Rough area in سهم from the four side lengths, assuming a near-rectangle
 * (average of بحري/قبلي × average of شرقي/غربي). Null when a length is missing.
 */
export function approxAreaSahm(b) {
  const L = (k) => Number(b?.[k]?.length);
  const [n, s, e, w] = ['north', 'south', 'east', 'west'].map(L);
  if (![n, s, e, w].every(x => x > 0)) return null;
  const m2 = ((n + s) / 2) * ((e + w) / 2);
  return Math.round((m2 / M2_PER_FEDDAN) * SAHM_PER_FEDDAN);
}

/** Entry form for the four sides. value: {north: {length, border}, ...} */
export function BoundariesInput({ value, onChange, areaSahm }) {
  const v = value || {};
  const set = (k, field, x) => onChange({ ...v, [k]: { ...(v[k] || {}), [field]: x } });
  const approx = approxAreaSahm(cleanBoundaries(v));
  const diff = approx != null && areaSahm ? Math.abs(approx - areaSahm) / areaSahm : null;
  return (
    <div className="bounds-in">
      {SIDES.map(([k, label]) => (
        <div className="bound-row" key={k}>
          <b>{label}</b>
          <label className="inline">الطول
            <input inputMode="decimal" placeholder="متر" value={v[k]?.length ?? ''} onChange={e => set(k, 'length', e.target.value)} aria-label={`طول الحد ال${label}`} />
            <span className="muted small">م</span>
          </label>
          <input className="grow" placeholder="يحدّه (طريق، مصرف، ملك فلان…)" value={v[k]?.border ?? ''} onChange={e => set(k, 'border', e.target.value)} aria-label={`الحد ال${label}`} />
        </div>
      ))}
      {approx != null && (
        <p className={'small ' + (diff != null && diff > 0.1 ? 'error-text' : 'muted')}>
          المساحة التقريبية من الأبعاد: {fmtSahm(approx)}
          {diff != null && diff > 0.1 && ' — تختلف أكثر من ١٠٪ عن المساحة المسجّلة، راجع الأبعاد'}
        </p>
      )}
    </div>
  );
}

/** Read-only table of the four sides. */
export function BoundariesView({ value }) {
  if (!value || !SIDES.some(([k]) => value[k])) return <p className="muted small">لم تُسجَّل حدود هذه القطعة بعد.</p>;
  const num = (n) => (n == null ? '—' : `${Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} م`);
  return (
    <table className="bounds">
      <thead><tr><th>الجهة</th><th>الطول</th><th>يحدّها</th></tr></thead>
      <tbody>{SIDES.map(([k, label]) => (
        <tr key={k}><th>{label}</th><td>{num(value[k]?.length)}</td><td>{value[k]?.border || '—'}</td></tr>
      ))}</tbody>
    </table>
  );
}
