import React, { useState } from 'react';
import { CONTACT_EMAIL } from '../site.js';

/** «تواصل معنا»: the contact email, and a short form that opens the visitor's email app with the message ready. */
export default function Contact() {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('استفسار عن قطعة');
  const [parcel, setParcel] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  async function copy() {
    try { await navigator.clipboard.writeText(CONTACT_EMAIL); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { window.prompt('انسخ البريد الإلكتروني:', CONTACT_EMAIL); }
  }

  const subject = `سجل الأراضي الزراعية: ${topic}${parcel ? ` (قطعة ${parcel})` : ''}`;
  const body = `${message}\n\n${name ? `الاسم: ${name}\n` : ''}${parcel ? `رقم القطعة: ${parcel}\n` : ''}`;
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <section className="contact">
      <div className="page-head"><h2>تواصل معنا</h2></div>
      <div className="contact-grid">
        <div className="card contact-mail">
          <p>لطلب حساب لموظف في الجمعية، أو تصحيح بيانات قطعة أو مالك، أو أي استفسار عن البرنامج، راسلنا على:</p>
          <a className="mail" href={`mailto:${CONTACT_EMAIL}`} dir="ltr">{CONTACT_EMAIL}</a>
          <div className="row">
            <button type="button" className="ghost small" onClick={copy}>{copied ? '✓ تم النسخ' : 'نسخ البريد'}</button>
          </div>
          <p className="muted small">نرد عادةً خلال يومي عمل.</p>
        </div>

        <form className="card" onSubmit={(e) => { e.preventDefault(); window.location.href = href; }}>
          <h3 className="flush">اكتب رسالتك</h3>
          <div className="grid2">
            <label>الاسم<input value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>
            <label>الموضوع
              <select value={topic} onChange={e => setTopic(e.target.value)}>
                <option>استفسار عن قطعة</option>
                <option>تصحيح بيانات</option>
                <option>طلب حساب موظف</option>
                <option>مشكلة في البرنامج</option>
                <option>أخرى</option>
              </select>
            </label>
            <label>رقم القطعة (اختياري)<input inputMode="numeric" value={parcel} onChange={e => setParcel(e.target.value)} /></label>
          </div>
          <label>الرسالة<textarea rows={5} value={message} onChange={e => setMessage(e.target.value)} required /></label>
          <p className="muted small">سيُفتح برنامج البريد على جهازك والرسالة جاهزة؛ اضغط «إرسال» هناك.</p>
          <div className="row end"><button>فتح الرسالة في البريد</button></div>
        </form>
      </div>
    </section>
  );
}
