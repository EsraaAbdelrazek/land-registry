import React, { useEffect, useLayoutEffect, useState } from 'react';

/*
 * First-time guide (دليل الاستخدام): highlights one part of the screen at a time,
 * with an arrow and an Arabic explanation. Shown once per role on first visit,
 * and again whenever the user presses «؟ دليل الاستخدام».
 *
 * A step: { target: '[data-tour="..."]' (optional — no target = centred card), route: 'parcels' (optional),
 *           title, text }
 */

const TOUR_VERSION = 1;
export const tourKey = (role) => `agrland-tour-${role}-v${TOUR_VERSION}`;

export function tourSeen(role) {
  try { return localStorage.getItem(tourKey(role)) === 'done'; } catch { return true; }
}
function markSeen(role) {
  try { localStorage.setItem(tourKey(role), 'done'); } catch { /* private mode: show again next time */ }
}

const common = {
  welcome: (who) => ({
    title: 'أهلاً بك في سجل الأراضي الزراعية',
    text: `${who} هذا الدليل القصير يعرّفك بأجزاء البرنامج في أقل من دقيقة. يمكنك إعادته في أي وقت من زر «؟ دليل الاستخدام» أعلى الصفحة.`,
  }),
  parcels: { target: '[data-tour="nav-parcels"]', title: 'القطع', text: 'قائمة كل القطع في الفروع الأربعة. اضغط على أي قطعة لترى ملاكها الحاليين، ورسم تسلسل الملكية، وحدودها، وكل العمليات التي تمت عليها.' },
  history: { target: '[data-tour="history-toggle"]', route: 'parcels', title: 'تاريخ القطعة', text: 'اكتب رقم قطعة ثم اضغط هنا لترى القطعة الأصلية وكل القطع التي تفرّعت منها بالتقسيم، ومالك كل منها الآن.' },
  owners: { target: '[data-tour="nav-owners"]', title: 'الملاك', text: 'كل الملاك مع القطع التي يملكونها حالياً. يمكنك عرض الملاك الحاليين أو السابقين فقط.' },
  operations: { target: '[data-tour="nav-operations"]', title: 'العمليات', text: 'كل عمليات البيع والميراث والهبة والتقسيم، مع البحث بالنوع والفرع والتاريخ، والتصدير إلى Excel.' },
  reports: { target: '[data-tour="nav-reports"]', title: 'التقارير', text: 'ملخص لكل فرع: عدد القطع والمساحات، وأكبر الحائزين، والقطع التي ليس لها مالك مسجّل.' },
  search: { target: '[data-tour="search"]', title: 'البحث السريع', text: 'ابحث من أي صفحة باسم المالك أو رقم القطعة أو رقم العقد. البحث يتجاهل الفروق مثل أ/ا و ة/ه.' },
  units: { title: 'المساحات: فدان / قيراط / سهم', text: 'كل المساحات تُكتب وتُعرض بالفدان والقيراط والسهم: الفدان = ٢٤ قيراط، والقيراط = ٢٤ سهم.' },
  help: { target: '[data-tour="help"]', title: 'هذا الدليل', text: 'اضغط هنا في أي وقت لإعادة الشرح.' },
};

export const TOURS = {
  guest: [
    { ...common.welcome('أنت تتصفح كزائر: يمكنك البحث والاطلاع على القطع والملاك والعمليات، دون الأرقام القومية أو صور المستندات.') },
    common.parcels, common.history, common.owners, common.operations, common.search, common.units,
    { target: '[data-tour="login"]', title: 'دخول المسؤولين', text: 'هذا الزر لموظفي الجمعية فقط. حسابات المسؤولين يُنشئها مدير النظام من داخل البرنامج.' },
    common.help,
  ],
  retriever: [
    { ...common.welcome('حسابك «مستعلم»: ترى كل البيانات بما فيها الأرقام القومية وصور المستندات، دون تعديل.') },
    common.parcels, common.history, common.owners, common.operations, common.reports, common.search, common.units,
    { target: '[data-tour="account"]', title: 'حسابي', text: 'من هنا تغيّر كلمة المرور وتسجّل الخروج.' },
    common.help,
  ],
  admin: [
    { ...common.welcome('حسابك «مسؤول»: يمكنك تسجيل القطع والملاك وتسجيل كل العمليات ورفع المستندات.') },
    { target: '[data-tour="add-parcel"]', route: 'parcels', title: '١. تسجيل قطعة جديدة', text: 'ابدأ من هنا: اختر الفرع ورقم القطعة ومساحتها (فدان/قيراط/سهم) وحدودها الأربعة (بحري، قبلي، شرقي، غربي) والملاك وحصصهم. يجب أن يساوي مجموع الحصص مساحة القطعة.' },
    { target: '[data-tour="nav-owners"]', title: '٢. إضافة الملاك', text: 'قبل تسجيل قطعة أو بيع لمالك جديد، أضفه أولاً من صفحة الملاك (الاسم والرقم القومي). ومن صفحة كل مالك ترفع صورة بطاقته.' },
    { title: '٣. صفحة القطعة', text: 'داخل كل قطعة ستجد: زر «⇄ نقل ملكية» لتسجيل بيع أو ميراث أو هبة (كاملة أو جزء من الحصة) مع رفع العقد، وزر «تقسيم القطعة»، وزر «تعديل الحدود»، و«بيان ملكية» للطباعة. البرنامج يرفض أي عملية تُنقص حصة مالك دون أن يكون طرفاً فيها، أو بتاريخ أقدم من آخر عملية.' },
    common.history,
    { ...common.operations, title: '٤. العمليات' },
    { ...common.reports, title: '٥. التقارير' },
    { target: '[data-tour="nav-users"]', title: '٦. المسؤولون', text: 'من هنا تضيف موظفين: «مسؤول» يسجّل ويعدّل، أو «مستعلم» يطّلع فقط. تصلهم دعوة على بريدهم الإلكتروني لاختيار كلمة المرور.' },
    common.search, common.units,
    { target: '[data-tour="account"]', title: 'حسابي', text: 'من هنا تغيّر كلمة المرور وتسجّل الخروج. ولا تشارك حساب المسؤول مع أحد؛ أضف لكل موظف حسابه.' },
    common.help,
  ],
};

/** The guide itself. steps: one of TOURS; onClose(done) is called when finished or skipped. */
export function Tour({ steps, onClose, navigate }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const step = steps[i];

  // go to the step's page if needed, then find its target
  useEffect(() => { if (step.route && navigate) navigate(step.route); }, [i]);
  useLayoutEffect(() => {
    let tries = 0, timer;
    const find = () => {
      const el = step.target ? document.querySelector(step.target) : null;
      if (el) {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        const r = el.getBoundingClientRect();
        setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      } else if (step.target && tries++ < 20) {
        timer = setTimeout(find, 100);                       // page still loading
      } else {
        setRect(null);                                       // no target: centred card
      }
    };
    find();
    const onResize = () => { tries = 0; find(); };
    window.addEventListener('resize', onResize);
    return () => { clearTimeout(timer); window.removeEventListener('resize', onResize); };
  }, [i]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose(false);
      if (e.key === 'ArrowLeft') next();
      if (e.key === 'ArrowRight' && i > 0) setI(i - 1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const last = i === steps.length - 1;
  const next = () => (last ? onClose(true) : setI(i + 1));

  // place the card below the target if there is room, otherwise above; arrow points at the target centre
  const W = Math.min(360, window.innerWidth - 24);
  let card = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }, arrow = null;
  if (rect) {
    const pad = 6, gap = 14;
    const below = rect.top + rect.height + gap + 190 < window.innerHeight;
    const cx = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(window.innerWidth - W - 12, cx - W / 2));
    card = below ? { top: rect.top + rect.height + pad + gap, left } : { bottom: window.innerHeight - rect.top + pad + gap, left };
    arrow = { side: below ? 'up' : 'down', x: Math.max(18, Math.min(W - 18, cx - left)) };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="دليل الاستخدام">
      {rect
        ? <div className="tour-spot" style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }} />
        : <div className="tour-dim" />}
      <div className={'tour-card' + (arrow ? ' arrow-' + arrow.side : '')} style={{ ...card, width: W }}>
        {arrow && <span className="tour-arrow" style={{ left: arrow.x }} />}
        <div className="tour-step">{(i + 1).toLocaleString('ar-EG')} من {steps.length.toLocaleString('ar-EG')}</div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-dots">{steps.map((_, j) => <span key={j} className={j === i ? 'on' : ''} />)}</div>
        <div className="row spread">
          <button type="button" className="ghost small" onClick={() => onClose(false)}>تخطّي الدليل</button>
          <div className="row">
            {i > 0 && <button type="button" className="ghost small" onClick={() => setI(i - 1)}>السابق</button>}
            <button type="button" className="small" onClick={next} autoFocus>{last ? 'إنهاء' : 'التالي ←'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Hook used by App: shows the tour on first visit for this role; returns [show, open]. */
export function useTour(role, ready) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (ready && role && !tourSeen(role)) setOpen(true); }, [role, ready]);
  const close = () => { markSeen(role); setOpen(false); };
  return { open, start: () => setOpen(true), close };
}
