import React, { useEffect, useState } from 'react';
import { supabase, errMsg } from '../supabase.js';
import { Modal } from '../components.jsx';

export default function Branches({ isAdmin }) {
  const [rows, setRows] = useState(null);
  const [counts, setCounts] = useState({});
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    const [{ data, error }, { data: parcels }] = await Promise.all([
      supabase.from('branches').select('*').order('id'),
      supabase.from('parcels').select('branch_id').eq('status', 'active'),
    ]);
    setError(errMsg(error)); setRows(data || []);
    const c = {}; (parcels || []).forEach(p => { c[p.branch_id] = (c[p.branch_id] || 0) + 1; }); setCounts(c);
  }
  useEffect(() => { load(); }, []);

  return (
    <section>
      <div className="page-head">
        <h2>الفروع</h2>
        {isAdmin && <button onClick={() => setEditing({})}>+ إضافة فرع</button>}
      </div>
      {error && <div className="error">{error}</div>}
      {rows === null ? <p className="muted">جارِ التحميل…</p> : (
        <table>
          <thead><tr><th>الفرع</th><th>الوصف</th><th>القطع السارية</th>{isAdmin && <th></th>}</tr></thead>
          <tbody>{rows.map(b => (
            <tr key={b.id}>
              <td>{b.name}</td><td>{b.description || '—'}</td><td>{counts[b.id] || 0}</td>
              {isAdmin && <td><button className="ghost small" onClick={() => setEditing(b)}>تعديل</button></td>}
            </tr>))}
          </tbody>
        </table>
      )}
      {editing && <BranchForm branch={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
    </section>
  );
}

function BranchForm({ branch, onClose, onDone }) {
  const [name, setName] = useState(branch.name || '');
  const [description, setDescription] = useState(branch.description || '');
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    const payload = { name: name.trim(), description: description.trim() || null };
    const { error } = branch.id
      ? await supabase.from('branches').update(payload).eq('id', branch.id)
      : await supabase.from('branches').insert(payload);
    if (error) setError(errMsg(error)); else onDone();
  }
  return (
    <Modal title={branch.id ? 'تعديل الفرع' : 'إضافة فرع'} onClose={onClose}>
      <form onSubmit={save}>
        <label>اسم الفرع<input value={name} onChange={e => setName(e.target.value)} required /></label>
        <label>الوصف<input value={description} onChange={e => setDescription(e.target.value)} /></label>
        {error && <div className="error">{error}</div>}
        <div className="row end"><button>حفظ</button></div>
      </form>
    </Modal>
  );
}
