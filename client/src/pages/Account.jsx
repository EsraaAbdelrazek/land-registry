import React, { useState } from 'react';
import { supabase, errMsg } from '../supabase.js';

const ROLES = {
  admin: ['مسؤول', 'تسجيل القطع والملاك وكل العمليات، ورفع المستندات، وإضافة الموظفين.'],
  retriever: ['مستعلم', 'الاطلاع على كل البيانات والمستندات والأرقام القومية، دون تعديل.'],
};

/** «حسابي»: who is signed in, change password, sign out, replay the guide. */
export default function Account({ profile, onSignOut, onGuide }) {
  const [role, roleText] = ROLES[profile.role] || ['—', ''];
  return (
    <section className="account">
      <div className="page-head"><h2>حسابي</h2></div>

      <div className="card">
        <h3 className="flush">بيانات الحساب</h3>
        <table className="kv">
          <tbody>
            {profile.full_name && <tr><th>الاسم</th><td>{profile.full_name}</td></tr>}
            <tr><th>البريد الإلكتروني</th><td dir="ltr" className="right">{profile.email}</td></tr>
            <tr><th>الصلاحية</th><td><span className="tag">{role}</span> <span className="muted small">{roleText}</span></td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3 className="flush">تغيير كلمة المرور</h3>
        <ChangePassword />
      </div>

      <div className="card">
        <h3 className="flush">أخرى</h3>
        <div className="row">
          <button type="button" className="ghost" onClick={onGuide}>؟ إعادة دليل الاستخدام</button>
          <button type="button" className="danger" onClick={onSignOut}>تسجيل الخروج</button>
        </div>
      </div>
    </section>
  );
}

function ChangePassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setDone(false);
    if (password.length < 6) return setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
    if (password !== confirm) return setError('كلمتا المرور غير متطابقتين');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(errMsg(error));
    setPassword(''); setConfirm(''); setDone(true);
  }

  return (
    <form className="pw-form" onSubmit={submit}>
      <div className="grid2">
        <label>كلمة المرور الجديدة
          <input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" />
        </label>
        <label>تأكيد كلمة المرور
          <input type="password" dir="ltr" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={6} autoComplete="new-password" />
        </label>
      </div>
      <p className="muted small">تأكد أن لوحة المفاتيح على اللغة الإنجليزية، ولا تشارك حسابك مع أحد.</p>
      {error && <div className="error">{error}</div>}
      {done && <div className="info">تم تغيير كلمة المرور بنجاح.</div>}
      <div className="row end"><button disabled={busy}>{busy ? 'جارِ الحفظ…' : 'حفظ كلمة المرور'}</button></div>
    </form>
  );
}
