import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import Login from './pages/Login.jsx';
import Parcels from './pages/Parcels.jsx';
import ParcelDetail from './pages/ParcelDetail.jsx';
import Owners from './pages/Owners.jsx';
import OwnerDetail from './pages/OwnerDetail.jsx';
import Branches from './pages/Branches.jsx';
import Users from './pages/Users.jsx';

function useHashRoute() {
  const read = () => (window.location.hash.replace(/^#\/?/, '') || 'parcels').split('/');
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const route = useHashRoute();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setProfile(null); return; }
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => setProfile(data || { role: null, email: session.user.email }));
  }, [session]);

  if (session === undefined) return <div className="center muted">جارِ التحميل…</div>;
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
  const tabs = [
    ['parcels', 'القطع'],
    ['owners', 'الملاك'],
    ['branches', 'الفروع'],
    ...(isAdmin ? [['users', 'المستخدمون']] : []),
  ];

  let view;
  if (page === 'parcels' && id) view = <ParcelDetail id={id} isAdmin={isAdmin} />;
  else if (page === 'owners' && id) view = <OwnerDetail id={id} isAdmin={isAdmin} />;
  else if (page === 'owners') view = <Owners isAdmin={isAdmin} />;
  else if (page === 'branches') view = <Branches isAdmin={isAdmin} />;
  else if (page === 'users' && isAdmin) view = <Users me={profile} />;
  else view = <Parcels isAdmin={isAdmin} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">سجل الأراضي الزراعية</div>
        <nav>
          {tabs.map(([k, label]) => (
            <a key={k} href={'#/' + k} className={page === k || (!tabs.some(t => t[0] === page) && k === 'parcels') ? 'active' : ''}>{label}</a>
          ))}
        </nav>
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
