import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { go } from './components.jsx';
import Login, { ResetPassword } from './pages/Login.jsx';
import Parcels from './pages/Parcels.jsx';
import ParcelDetail from './pages/ParcelDetail.jsx';
import Owners from './pages/Owners.jsx';
import OwnerDetail from './pages/OwnerDetail.jsx';
import Branches from './pages/Branches.jsx';
import Users from './pages/Users.jsx';
import Search from './pages/Search.jsx';
import Reports from './pages/Reports.jsx';
import Operations from './pages/Operations.jsx';
import PrintParcel from './pages/PrintParcel.jsx';
import Account from './pages/Account.jsx';
import Contact from './pages/Contact.jsx';
import { Mark, FieldLines } from './brand.jsx';
import { OWNER_NAME } from './site.js';
import { Tour, TOURS, useTour } from './tour.jsx';

// Read at page load, before Supabase consumes the tokens in an email link
// (password reset or admin invitation)
const EMAIL_LINK = (window.location.hash.match(/(?:^|[#&])type=(recovery|invite)(?:&|$)/) || [])[1] || null;

function useHashRoute() {
  const read = () => (window.location.hash.replace(/^#\/?/, '') || 'parcels').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

function SearchBox({ initial }) {
  const [q, setQ] = useState(initial || '');
  useEffect(() => { setQ(initial || ''); }, [initial]);
  return (
    <form className="topsearch" data-tour="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go('search/' + encodeURIComponent(q.trim())); }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث: اسم، رقم قطعة، رقم عقد…" aria-label="بحث" />
    </form>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [passwordScreen, setPasswordScreen] = useState(EMAIL_LINK); // 'recovery' | 'invite' | 'change' | null
  const [showLogin, setShowLogin] = useState(false);
  const route = useHashRoute();
  const tourRole = session === undefined || (session && !profile) ? null : session ? profile.role : 'guest';
  const tour = useTour(tourRole && TOURS[tourRole] ? tourRole : null, !passwordScreen && !showLogin);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordScreen('recovery');
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    setShowLogin(false);
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data || { role: null, email: session.user.email }));
  }, [session]);

  if (session === undefined) return <div className="center muted">جارِ التحميل…</div>;
  if (passwordScreen && session) {
    return <ResetPassword mode={passwordScreen} onDone={() => { setPasswordScreen(null); window.location.hash = '/parcels'; }} />;
  }
  if (showLogin && !session) return <Login onCancel={() => setShowLogin(false)} />;
  if (session && !profile) return <div className="center muted">جارِ التحميل…</div>;

  const signOut = () => supabase.auth.signOut();
  const role = session ? profile.role : 'guest';

  if (session && !role) {
    return (
      <div className="center">
        <div className="card narrow">
          <h2>الحساب غير مفعّل</h2>
          <p>حسابك (<b>{profile.email}</b>) ليست له صلاحية بعد.</p>
          <p className="muted">اطلب من مسؤول النظام تفعيله، أو تصفّح السجل كزائر.</p>
          <div className="row">
            <button onClick={() => window.location.reload()}>إعادة التحميل</button>
            <button className="ghost" onClick={signOut}>تصفّح كزائر</button>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = role === 'admin';
  const staff = role === 'admin' || role === 'retriever'; // may see national IDs, phones, addresses
  const [page, id] = route;

  // Printable statement has no app chrome
  if (page === 'print' && id) return <PrintParcel id={id} staff={staff} printedBy={session ? (profile.full_name || profile.email) : 'زائر'} />;

  const tabs = [
    ['parcels', 'القطع'],
    ['owners', 'الملاك'],
    ['operations', 'العمليات'],
    ['branches', 'الفروع'],
    ['reports', 'التقارير'],
    ...(isAdmin ? [['users', 'المسؤولون']] : []),
  ];

  let view;
  if (page === 'parcels' && id) view = <ParcelDetail id={id} isAdmin={isAdmin} staff={staff} />;
  else if (page === 'owners' && id) view = <OwnerDetail id={id} isAdmin={isAdmin} staff={staff} />;
  else if (page === 'owners') view = <Owners isAdmin={isAdmin} staff={staff} />;
  else if (page === 'branches') view = <Branches isAdmin={isAdmin} />;
  else if (page === 'operations') view = <Operations />;
  else if (page === 'reports') view = <Reports staff={staff} />;
  else if (page === 'search') view = <Search q={id || ''} />;
  else if (page === 'users' && isAdmin) view = <Users me={profile} />;
  else if (page === 'contact') view = <Contact />;
  else if (page === 'account' && session) view = <Account profile={profile} onSignOut={signOut} onGuide={tour.start} />;
  else view = <Parcels isAdmin={isAdmin} staff={staff} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="band">
          <FieldLines />
          <a className="brand" href="#/parcels">
            <Mark />
            <span><b>سجل الأراضي الزراعية</b><small>أرشيف ملكية أراضي الجمعية في الفروع الأربعة</small></span>
          </a>
          <SearchBox initial={page === 'search' ? id : ''} />
          <div className="who">
            {TOURS[role] && <button className="ghost small" data-tour="help" onClick={tour.start} title="دليل الاستخدام">؟ دليل الاستخدام</button>}
            {session ? (
              <a href="#/account" data-tour="account" className={'acct' + (page === 'account' ? ' active' : '')} title={profile.email}>
                👤 حسابي <span className={'badge ' + role}>{isAdmin ? 'مسؤول' : 'مستعلم'}</span>
              </a>
            ) : <>
              <span className="badge">زائر</span>
              <button className="ghost small" data-tour="login" onClick={() => setShowLogin(true)}>دخول المسؤولين</button>
            </>}
          </div>
        </div>
        <nav className="tabs">
          {tabs.map(([k, label]) => (
            <a key={k} href={'#/' + k} data-tour={'nav-' + k} className={page === k || (!tabs.some(t => t[0] === page) && !['search', 'account', 'contact'].includes(page) && k === 'parcels') ? 'active' : ''}>{label}</a>
          ))}
        </nav>
      </header>
      <main>{view}</main>
      <footer className="site-foot">
        <div className="foot-inner">
          <div className="foot-brand"><Mark size={24} /><span>سجل الأراضي الزراعية</span></div>
          <nav>
            <a href="#/contact">تواصل معنا</a>
            <a href="#/parcels">القطع</a>
            <a href="#/operations">العمليات</a>
          </nav>
          <small>© ٢٠٢٦ {OWNER_NAME} — جميع الحقوق محفوظة</small>
        </div>
      </footer>
      {tour.open && TOURS[role] && <Tour steps={TOURS[role]} onClose={tour.close} navigate={(r) => { if (page !== r) go(r); }} />}
    </div>
  );
}
