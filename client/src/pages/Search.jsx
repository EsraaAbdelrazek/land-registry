import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { go } from '../components.jsx';

const GROUPS = [
  ['owner', 'الملاك'],
  ['parcel', 'القطع'],
  ['contract', 'العقود'],
  ['document', 'نص المستندات'],
  ['branch', 'الفروع'],
];

export default function Search({ q }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!q) { setRows([]); return; }
    setRows(null);
    supabase.rpc('search_all', { q, max_results: 100 }).then(({ data, error }) => {
      setError(errMsg(error)); setRows(data || []);
    });
  }, [q]);

  function open(r) {
    if (r.kind === 'owner') go('owners/' + r.id);
    else if (r.kind === 'branch') go('branches');
    else if (r.kind === 'document' && !r.parcel_id) go('owners/' + r.id);
    else go('parcels/' + r.parcel_id);
  }

  return (
    <section>
      <div className="page-head"><h2>نتائج البحث عن «{q}»</h2></div>
      <p className="muted small">البحث يتجاهل الفروق بين أ/إ/ا و ة/ه و ى/ي والتشكيل، ويقبل الأرقام العربية والإنجليزية.</p>
      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ البحث…</p> : rows.length === 0 ? (
        <div className="card">
          <p>لا توجد نتائج.</p>
          <p className="muted small">جرّب جزءاً من الاسم، أو رقم القطعة فقط، أو اسم الفرع مع رقم القطعة (مثل «فرع 2 45»).</p>
        </div>
      ) : GROUPS.map(([kind, label]) => {
        const g = rows.filter(r => r.kind === kind);
        if (!g.length) return null;
        return (
          <div key={kind}>
            <h3>{label} <span className="muted small">({g.length})</span></h3>
            <table>
              <tbody>{g.map((r, i) => (
                <tr key={kind + (r.id || i)} className="clickable" onClick={() => open(r)}>
                  <td><b>{r.title}</b></td><td className="muted">{r.kind === 'document' ? <span className="snippet">…<Mark text={r.subtitle} q={q} />…</span> : r.subtitle}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}

/** Highlight the searched words inside a snippet of document text. */
function Mark({ text, q }) {
  const norm = (c) => c.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  const t = String(text || ''), nq = norm(String(q || '').trim());
  const i = nq.length >= 3 ? norm(t).indexOf(nq) : -1;
  if (i < 0) return t;
  return <>{t.slice(0, i)}<mark>{t.slice(i, i + nq.length)}</mark>{t.slice(i + nq.length)}</>;
}
