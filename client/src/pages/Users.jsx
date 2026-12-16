import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { fmtDate } from '../components.jsx';

const ROLE_LABEL = { admin: 'مسؤول', retriever: 'مستعلم (اطلاع كامل بدون تعديل)', '': 'بدون صلاحية' };

const INVITE_ERRORS = {
  already_registered: 'هذا البريد لديه حساب بالفعل. غيّر صلاحيته من الجدول بالأسفل.',
  rate_limited: 'تم الوصول للحد الأقصى لرسائل البريد هذه الساعة. حاول مرة أخرى بعد قليل.',
  invalid_email: 'البريد الإلكتروني غير صحيح.',
  forbidden: 'هذا الإجراء للمسؤولين فقط.',
  unauthorized: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
};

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

  return (
    <section>
      <div className="page-head"><h2>المسؤولون</h2></div>
      <p className="muted">
        الزوار يتصفحون السجل بدون حساب ولا يرون الرقم القومي أو الهاتف أو العنوان.
        «المسؤول» يضيف ويعدّل كل البيانات ويدعو مسؤولين جدد.
      </p>

      <InviteForm onDone={load} />

      {error && <div className="error">{error}</div>}
      <h3>الحسابات</h3>
      {rows === null ? <p className="muted">جارِ التحميل…</p> : (
        <table>
          <thead><tr><th>الاسم</th><th>البريد</th><th>تاريخ الإنشاء</th><th>الصلاحية</th></tr></thead>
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

function InviteForm({ onDone }) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('admin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    const { data, error } = await supabase.functions.invoke('invite-user', {
      body: { email: email.trim(), full_name: fullName.trim(), role, redirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) {
      let code = '';
      try { code = (await error.context.json()).error; } catch { /* network error */ }
      return setError(INVITE_ERRORS[code] || ('تعذّر إرسال الدعوة: ' + (code || error.message)));
    }
    setInfo(`تم إرسال دعوة إلى ${data.email}. سيصله بريد فيه رابط لتعيين كلمة المرور، ثم يدخل مباشرة كـ${role === 'admin' ? 'مسؤول' : 'مستعلم'}.`);
    setEmail(''); setFullName('');
    onDone();
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>إضافة مسؤول جديد</h3>
      <div className="grid2">
        <label>الاسم بالكامل<input value={fullName} onChange={e => setFullName(e.target.value)} required /></label>
        <label>البريد الإلكتروني<input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>الصلاحية
          <select value={role} onChange={e => setRole(e.target.value)}>
            <option value="admin">مسؤول</option>
            <option value="retriever">مستعلم (اطلاع كامل بدون تعديل)</option>
          </select>
        </label>
      </div>
      {error && <div className="error">{error}</div>}
      {info && <div className="info">{info}</div>}
      <div className="row end"><button disabled={busy}>{busy ? 'جارِ الإرسال…' : 'إرسال الدعوة'}</button></div>
    </form>
  );
}
