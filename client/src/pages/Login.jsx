import React, { useState } from 'react';
import { supabase, errMsg } from '../supabase.js';

const resetMsg = (error) => {
  const m = error?.message || '';
  if (/rate limit|too many|security purposes/i.test(m)) return 'تم إرسال طلبات كثيرة. انتظر قليلاً (حتى ساعة) ثم حاول مرة أخرى.';
  return errMsg(error);
};

export default function Login() {
  const [mode, setMode] = useState('login'); // login | signup | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const switchTo = (m) => { setMode(m); setError(''); setInfo(''); };

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(errMsg(error));
    } else if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: fullName }, emailRedirectTo: window.location.origin },
      });
      if (error) setError(errMsg(error));
      else if (!data.session) setInfo('تم إنشاء الحساب. افتح رسالة التأكيد في بريدك الإلكتروني، ثم سجّل الدخول.');
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
      if (error) setError(resetMsg(error));
      else setInfo('إذا كان هذا البريد مسجّلاً، فستصلك رسالة خلال دقائق فيها رابط لتعيين كلمة مرور جديدة. افحص أيضاً مجلد الرسائل غير المرغوب فيها (Spam).');
    }
    setBusy(false);
  }

  const titles = { login: 'تسجيل الدخول', signup: 'إنشاء حساب جديد', forgot: 'استعادة كلمة المرور' };
  const buttons = { login: 'دخول', signup: 'إنشاء الحساب', forgot: 'إرسال رابط إعادة التعيين' };

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1 className="title">سجل الأراضي الزراعية</h1>
        <h2>{titles[mode]}</h2>
        {mode === 'forgot' && <p className="muted small">اكتب بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة.</p>}
        {mode === 'signup' && (
          <label>الاسم بالكامل
            <input value={fullName} onChange={e => setFullName(e.target.value)} required />
          </label>
        )}
        <label>البريد الإلكتروني
          <input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        {mode !== 'forgot' && (
          <label>كلمة المرور
            <input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} required minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
        )}
        {mode === 'login' && (
          <a href="#" className="small" onClick={e => { e.preventDefault(); switchTo('forgot'); }}>نسيت كلمة المرور؟</a>
        )}
        {error && <div className="error">{error}</div>}
        {info && <div className="info">{info}</div>}
        <button disabled={busy}>{busy ? '…' : buttons[mode]}</button>
        <p className="muted small">
          {mode === 'login' ? <>ليس لديك حساب؟ <a href="#" onClick={e => { e.preventDefault(); switchTo('signup'); }}>إنشاء حساب</a></>
            : <a href="#" onClick={e => { e.preventDefault(); switchTo('login'); }}>العودة إلى تسجيل الدخول</a>}
        </p>
        {mode === 'login' && <p className="muted small">إذا ظهرت رسالة أن كلمة المرور غير صحيحة، تأكد أن لوحة المفاتيح على اللغة الإنجليزية.</p>}
        {mode === 'signup' && <p className="muted small">الحسابات الجديدة تحتاج موافقة المسؤول قبل الاطلاع على البيانات.</p>}
      </form>
    </div>
  );
}

/** Shown after the user opens the password-reset link from their email. */
export function ResetPassword({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 6) return setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
    if (password !== confirm) return setError('كلمتا المرور غير متطابقتين');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(errMsg(error));
    setDone(true);
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1 className="title">سجل الأراضي الزراعية</h1>
        <h2>تعيين كلمة مرور جديدة</h2>
        {done ? <>
          <div className="info">تم تغيير كلمة المرور بنجاح.</div>
          <button type="button" onClick={onDone}>متابعة إلى السجل</button>
        </> : <>
          <label>كلمة المرور الجديدة
            <input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" />
          </label>
          <label>تأكيد كلمة المرور
            <input type="password" dir="ltr" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={6} autoComplete="new-password" />
          </label>
          <p className="muted small">تأكد أن لوحة المفاتيح على اللغة الإنجليزية، واحفظ كلمة المرور في مكان آمن.</p>
          {error && <div className="error">{error}</div>}
          <button disabled={busy}>{busy ? '…' : 'حفظ كلمة المرور'}</button>
        </>}
      </form>
    </div>
  );
}
