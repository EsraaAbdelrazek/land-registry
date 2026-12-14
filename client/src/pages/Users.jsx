import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { fmtDate } from '../components.jsx';

const ROLE_LABEL = { admin: 'مسؤول', retriever: 'مستعلم', '': 'بدون صلاحية' };

export default function Users({ me }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
    setError(errMsg(error)); setRows(data || []);
  }
  useEffect(() => { load(); }, []);

  async function setRole(u, role) {
    if (u.id === me.id && role !== 'admin' && !confirm('ستفقد صلاحية المسؤول على حسابك. هل أنت متأكد؟')) return;
    const { error } = await supabase.from('profiles').update({ role: role || null }).eq('id', u.id);
    if (error) setError(errMsg(error)); else load();
  }

  const pending = (rows || []).filter(u => !u.role).length;

  return (
    <section>
      <div className="page-head"><h2>المستخدمون</h2></div>
      <p className="muted">
        «المسؤول» يضيف ويعدّل كل البيانات ويدير المستخدمين. «المستعلم» يطّلع ويبحث فقط.
        {pending > 0 && <> يوجد <b>{pending}</b> حساب في انتظار الموافقة.</>}
      </p>
      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ التحميل…</p> : (
        <table>
          <thead><tr><th>الاسم</th><th>البريد</th><th>تاريخ التسجيل</th><th>الصلاحية</th></tr></thead>
          <tbody>{rows.map(u => (
            <tr key={u.id} className={!u.role ? 'pending' : ''}>
              <td>{u.full_name || '—'}</td>
              <td dir="ltr" className="right">{u.email}</td>
              <td>{fmtDate(u.created_at)}</td>
              <td>
                <select value={u.role || ''} onChange={e => setRole(u, e.target.value)}>
                  {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </td>
            </tr>))}
          </tbody>
        </table>
      )}
    </section>
  );
}
