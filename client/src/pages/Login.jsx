import React, { useState } from 'react';
import { supabase, errMsg } from '../supabase.js';

const resetMsg = (error) => {
  const m = error?.message || '';
  if (/rate limit|too many|security purposes/i.test(m)) return 'تم إرسال طلبات كثيرة. انتظر قليلاً (حتى ساعة) ثم حاول مرة أخرى.';
  return errMsg(error);
};

/** Admin login. Accounts are created by an existing admin (invitation), not by public sign-up. */
export default function Login({ onCancel }) {
  const [mode, setMode] = useState('login'); // login | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
      if (error) setError(resetMsg(error));
      else setInfo('إذا كان هذا البريد مسجّلاً، فستصلك رسالة خلال دقائق فيها رابط لتعيين كلمة مرور جديدة. افحص أيضاً مجلد الرسائل غير المرغوب فيها (Spam).');
    }
    setBusy(false);
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1 className="title">سجل الأراضي الزراعية</h1>
        <h2>{mode === 'login' ? 'دخول المسؤولين' : 'استعادة كلمة المرور'}</h2>
        {mode === 'forgot' && <p className="muted small">اكتب بريدك الإلكتروني وسنرسل لك رابطاً لتعيين كلمة مرور جديدة.</p>}
        <label>البريد الإلكتروني
          <input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        {mode === 'login' && (
          <label>كلمة المرور
            <input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} required minLength={6} autoComplete="current-password" />
          </label>
        )}
        {mode === 'login' && (
          <a href="#" className="small" onClick={e => { e.preventDefault(); switchTo('forgot'); }}>نسيت كلمة المرور؟</a>
        )}
        {error && <div className="error">{error}</div>}
        {info && <div className="info">{info}</div>}
        <button disabled={busy}>{busy ? '…' : mode === 'login' ? 'دخول' : 'إرسال رابط إعادة التعيين'}</button>
        {mode === 'forgot' && <a href="#" className="small" onClick={e => { e.preventDefault(); switchTo('login'); }}>العودة إلى تسجيل الدخول</a>}
        <a href="#" className="small" onClick={e => { e.preventDefault(); onCancel?.(); }}>→ العودة لتصفّح السجل كزائر</a>
        {mode === 'login' && <p className="muted small">حسابات المسؤولين يُنشئها مسؤول حالي من داخل السجل. إذا ظهرت رسالة أن كلمة المرور غير صحيحة، تأكد أن لوحة المفاتيح على اللغة الإنجليزية.</p>}
      </form>
    </div>
  );
}

/** Set a password: after a reset link, an invitation link, or from the "change password" button. */
export function ResetPassword({ mode = 'recovery', onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const title = mode === 'invite' ? 'مرحباً بك — عيّن كلمة المرور لحسابك'
    : mode === 'change' ? 'تغيير كلمة المرور' : 'تعيين كلمة مرور جديدة';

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
        <h2>{title}</h2>
        {done ? <>
          <div className="info">تم حفظ كلمة المرور بنجاح.</div>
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
          {mode === 'change' && <button type="button" className="ghost" onClick={onDone}>إلغاء</button>}
        </>}
      </form>
    </div>
  );
}
