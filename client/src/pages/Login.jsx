import React, { useState } from 'react';
import { supabase, errMsg } from '../supabase.js';

export default function Login() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(errMsg(error));
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: fullName }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(errMsg(error));
      else if (!data.session) setInfo('تم إنشاء الحساب. افتح رسالة التأكيد في بريدك الإلكتروني، ثم سجّل الدخول.');
    }
    setBusy(false);
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1 className="title">سجل الأراضي الزراعية</h1>
        <h2>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</h2>
        {mode === 'signup' && (
          <label>الاسم بالكامل
            <input value={fullName} onChange={e => setFullName(e.target.value)} required />
          </label>
        )}
        <label>البريد الإلكتروني
          <input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>كلمة المرور
          <input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} required minLength={6}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {error && <div className="error">{error}</div>}
        {info && <div className="info">{info}</div>}
        <button disabled={busy}>{busy ? '…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
        <p className="muted small">
          {mode === 'login' ? 'ليس لديك حساب؟ ' : 'لديك حساب بالفعل؟ '}
          <a href="#" onClick={e => { e.preventDefault(); setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setInfo(''); }}>
            {mode === 'login' ? 'إنشاء حساب' : 'تسجيل الدخول'}
          </a>
        </p>
        {mode === 'signup' && <p className="muted small">الحسابات الجديدة تحتاج موافقة المسؤول قبل الاطلاع على البيانات.</p>}
      </form>
    </div>
  );
}
