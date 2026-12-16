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
import PrintParcel from './pages/PrintParcel.jsx';

// Read at page load, before Supabase consumes the tokens in the reset-password link
const OPENED_FROM_RESET_LINK = /(^|[#&])type=recovery(&|$)/.test(window.location.hash);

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
    <form className="topsearch" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go('search/' + encodeURIComponent(q.trim())); }}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث: اسم، رقم قومي، رقم قطعة، رقم عقد…" aria-label="بحث" />
    </form>
  );
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [recovery, setRecovery] = useState(OPENED_FROM_RESET_LINK);
  const route = useHashRoute();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data || { role: null, email: session.user.email }));
  }, [session]);

  if (session === undefined) return <div className="center muted">جارِ التحميل…</div>;
  if (recovery && session) return <ResetPassword onDone={() => { setRecovery(false); window.location.hash = '/parcels'; }} />;
  if (!session) return <Login />;
  if (!profile) return <div className="center muted">جارِ التحميل…</div>;

  const signOut = () => supabase.auth.signOut();

  if (!profile.role) {
    return (
      <div className="center">
        <div className="card narrow">
          <h2>في انتظار الموافقة</h2>
          <p>تم إنشاء حسابك (<b>{profile.email}</b>) بنجاح، لكن لم يتم منحك صلاحية بعد.</p>
          <p className="muted">اطلب من مسؤول النظام تفعيل حسابك، ثم أعد تحميل الصفحة.</p>
          <div className="row">
            <button onClick={() => window.location.reload()}>إعادة التحميل</button>
            <button className="ghost" onClick={signOut}>تسجيل الخروج</button>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = profile.role === 'admin';
  const [page, id] = route;

  // Printable statement has no app chrome
  if (page === 'print' && id) return <PrintParcel id={id} profile={profile} />;

  const tabs = [
    ['parcels', 'القطع'],
    ['owners', 'الملاك'],
    ['branches', 'الفروع'],
    ['reports', 'التقارير'],
    ...(isAdmin ? [['users', 'المستخدمون']] : []),
  ];

  let view;
  if (page === 'parcels' && id) view = <ParcelDetail id={id} isAdmin={isAdmin} />;
  else if (page === 'owners' && id) view = <OwnerDetail id={id} isAdmin={isAdmin} />;
  else if (page === 'owners') view = <Owners isAdmin={isAdmin} />;
  else if (page === 'branches') view = <Branches isAdmin={isAdmin} />;
  else if (page === 'reports') view = <Reports />;
  else if (page === 'search') view = <Search q={id || ''} />;
  else if (page === 'users' && isAdmin) view = <Users me={profile} />;
  else view = <Parcels isAdmin={isAdmin} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">سجل الأراضي الزراعية</div>
        <nav>
          {tabs.map(([k, label]) => (
            <a key={k} href={'#/' + k} className={page === k || (!tabs.some(t => t[0] === page) && page !== 'search' && k === 'parcels') ? 'active' : ''}>{label}</a>
          ))}
        </nav>
        <SearchBox initial={page === 'search' ? id : ''} />
        <div className="who">
          <span className={'badge ' + profile.role}>{isAdmin ? 'مسؤول' : 'مستعلم'}</span>
          <span className="muted small">{profile.email}</span>
          <button className="ghost small" onClick={signOut}>خروج</button>
        </div>
      </header>
      <main>{view}</main>
    </div>
  );
}
