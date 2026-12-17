// A tiny in-memory stand-in for the Supabase REST API, enough for the screens under test.
// Every request the app makes to *.supabase.co is answered here; nothing leaves the test.

const S = (f, q = 0, s = 0) => f * 576 + q * 24 + s; // area in سهم
const BR = { 1: 'فرع 1', 2: 'فرع 2', 3: 'فرع 3', 4: 'فرع 4' };

export function makeData() {
  const owners = Object.fromEntries([
    ['ahmed', 'أحمد عبد الرحمن', '27001010000901'], ['mahmoud', 'محمود سالم', '27502020000902'],
    ['ali', 'علي محمود سالم', '29003030000903'], ['sara', 'سارة محمود سالم', '29504040000904'],
    ['mona', 'منى محمود سالم', '29805050000905'], ['karim', 'كريم فؤاد', '28806060000906'],
    ['hasan', 'حسن علي عبد الله', '26001010000007'], ['fatma', 'فاطمة حسن', '29001010000008'],
  ].map(([id, full_name, national_id]) => [id, { id, full_name, national_id, phone: null, address: null }]));
  const P = (id, b, n, parent, root, sahm, status) => ({
    id, branch_id: b, parcel_number: n, parent_id: parent, root_id: root, area_sahm: sahm, area_feddan: sahm / 576,
    status, created_at: '2010-01-01', branches: { name: BR[b] },
  });
  const parcels = [
    { ...P('p900', 3, 900, null, 'p900', S(6), 'active'), boundaries: { north: { length: 120, border: 'طريق عام' }, south: { length: 120, border: 'مصرف' }, east: { length: 201.6, border: 'ملك كريم فؤاد' }, west: { length: 201.6, border: null } } },
    P('p10', 1, 10, null, 'p10', S(10), 'split'), P('p11', 1, 11, 'p10', 'p10', S(6), 'active'), P('p12', 1, 12, 'p10', 'p10', S(4), 'active'),
    P('p99', 2, 99, null, 'p99', S(2), 'active'),
  ];
  let n = 0;
  const T = (parcel_id, type, date, parties, notes = null) => {
    n += 1;
    return {
      id: `t${n}`, parcel_id, type, transaction_date: date, notes, created_at: `${date}T00:00:0${n % 10}`, contracts: null,
      transaction_parties: parties.map(([o, role, sahm], i) => ({
        id: `t${n}-${i}`, transaction_id: `t${n}`, owner_id: o, role, area_sahm: sahm, area_feddan: sahm / 576, owners: owners[o],
      })),
    };
  };
  const transactions = [
    T('p900', 'تسجيل أولي', '2010-03-15', [['ahmed', 'مالك', S(6)]]),
    T('p900', 'بيع', '2014-06-20', [['ahmed', 'بائع', S(6)], ['mahmoud', 'مشتري', S(6)]]),
    T('p900', 'ميراث', '2019-09-05', [['mahmoud', 'مورّث', S(6)], ['ali', 'وارث', S(3)], ['sara', 'وارث', S(1, 12)], ['mona', 'وارث', S(1, 12)]]),
    T('p900', 'بيع', '2023-02-12', [['ali', 'بائع', S(2)], ['ali', 'مالك', S(1)], ['sara', 'مالك', S(1, 12)], ['mona', 'مالك', S(1, 12)], ['karim', 'مشتري', S(2)]]),
    T('p10', 'تسجيل أولي', '2015-03-01', [['hasan', 'مالك', S(10)]]),
    T('p10', 'تقسيم', '2018-05-10', [], 'قُسّمت إلى القطع: 11 (6 فدان)، 12 (4 فدان)'),
    T('p11', 'تقسيم', '2018-05-10', [['hasan', 'مالك', S(6)]], 'ناتجة عن تقسيم القطعة 10'),
    T('p12', 'تقسيم', '2018-05-10', [['hasan', 'مالك', S(4)]], 'ناتجة عن تقسيم القطعة 10'),
    // fatma holds parcel 99 under two roles (مالك + موهوب له)
    T('p99', 'تسجيل أولي', '2020-01-01', [['fatma', 'مالك', S(1)], ['hasan', 'مالك', S(1)]]),
    T('p99', 'هبة', '2021-01-01', [['hasan', 'واهب', S(0, 12)], ['hasan', 'مالك', S(0, 12)], ['fatma', 'مالك', S(1)], ['fatma', 'موهوب له', S(0, 12)]]),
  ];
  return { owners, parcels, transactions };
}

const HOLDER = ['مالك', 'مشتري', 'وارث', 'موهوب له'];

function holdings(db) {
  const out = [];
  for (const p of db.parcels) {
    const txs = db.transactions.filter(t => t.parcel_id === p.id)
      .sort((a, b) => (a.transaction_date + a.created_at).localeCompare(b.transaction_date + b.created_at));
    const last = txs.at(-1);
    const base = { parcel_id: p.id, parcel_number: p.parcel_number, branch_id: p.branch_id, branch_name: BR[p.branch_id], parcel_area: p.area_feddan, status: p.status };
    const hs = (last?.transaction_parties || []).filter(x => HOLDER.includes(x.role));
    if (!hs.length) out.push({ ...base, owner_id: null, full_name: null, role: null, share_feddan: null });
    for (const x of hs) out.push({ ...base, owner_id: x.owner_id, full_name: db.owners[x.owner_id].full_name, role: x.role, share_feddan: x.area_feddan, last_tx_type: last.type, last_tx_date: last.transaction_date });
  }
  return out;
}

/** Apply PostgREST-style filters from the query string (eq, in, gte, lte, ilike in or=, not.is.null). */
function filter(rows, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    if (k === 'or') {
      const ids = [...v.matchAll(/(?:root_id|id)\.eq\.([^,)]+)/g)].map(m => m[1]);
      const like = v.match(/full_name\.ilike\.%([^%,]+)%/);
      if (ids.length) rows = rows.filter(r => ids.includes(r.root_id) || ids.includes(r.id));
      else if (like) rows = rows.filter(r => r.full_name.includes(like[1]));
      continue;
    }
    if (k === 'parcels.branch_id') { rows = rows.filter(r => String(r.parcels?.branch_id) === v.replace('eq.', '')); continue; }
    if (v.startsWith('eq.')) rows = rows.filter(r => String(r[k]) === v.slice(3));
    else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(','); rows = rows.filter(r => set.includes(String(r[k]))); }
    else if (v.startsWith('gte.')) rows = rows.filter(r => r[k] >= v.slice(4));
    else if (v.startsWith('lte.')) rows = rows.filter(r => r[k] <= v.slice(4));
    else if (v === 'is.null') rows = rows.filter(r => r[k] == null);
    else if (k === 'not' || v === 'not.is.null') rows = rows.filter(r => r.owner_id != null);
  }
  return rows;
}

/**
 * Route all Supabase traffic of `page` to the fake backend.
 * role: 'guest' | 'admin' | 'retriever'. Returns a recorder of what the app sent.
 * opts.rpcError: make record_transfer fail with this message (to test error display).
 * opts.searchRows: rows the search RPC returns; opts.documents: rows of the documents table.
 * opts.tour: true to let the first-time guide appear (it is marked as seen otherwise).
 */
export async function useFakeBackend(page, { role = 'guest', rpcError = null, tour = false, searchRows = [], documents = [] } = {}) {
  const db = makeData();
  const sent = { rpc: [], inserts: [], requests: [] };
  // the first-time guide covers the screen; most tests mark it as already seen
  if (!tour) await page.addInitScript(r => localStorage.setItem(`agrland-tour-${r}-v1`, 'done'), role);
  if (role !== 'guest') {
    const session = { access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
      user: { id: 'u1', email: 'test@example.com', aud: 'authenticated', role: 'authenticated' } };
    await page.addInitScript(s => localStorage.setItem('sb-iwjgdnrelqsisqknzcvi-auth-token', s), JSON.stringify(session));
  }
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.route(/\.supabase\.co\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    sent.requests.push(`${req.method()} ${url.pathname}`);
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'content-range': '0-99/*' } });
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname.startsWith('/storage/v1/')) return json(200, []);
    const path = url.pathname.replace('/rest/v1/', '');
    if (path === 'rpc/record_transfer') {
      sent.rpc.push(req.postDataJSON());
      return rpcError ? json(400, { code: 'P0001', message: rpcError }) : json(200, 'tx-new');
    }
    if (path === 'rpc/search_all') return json(200, searchRows);
    if (path === 'rpc/report_summary') return json(200, { by_branch: [], tx_by_month: [], tx_by_type: [], without_holders: [], top_holders: [], totals: {} });
    if (req.method() !== 'GET') { sent.inserts.push({ table: path, method: req.method(), query: url.search, body: req.postDataJSON() }); return json(req.method() === 'PATCH' ? 204 : 201, null); }
    const params = [...url.searchParams.entries()];
    let rows = [];
    if (path === 'profiles') rows = [{ id: 'u1', email: 'test@example.com', full_name: 'مختبر', role }];
    else if (path === 'branches') rows = Object.entries(BR).map(([id, name]) => ({ id: Number(id), name }));
    else if (path === 'parcels') rows = filter(db.parcels, params);
    else if (path === 'owners') rows = filter(Object.values(db.owners), params).slice(0, 50);
    else if (path === 'current_holdings') rows = filter(holdings(db), params);
    else if (path === 'documents') rows = filter(documents, params);
    else if (path === 'transactions') {
      const withParcel = db.transactions.map(t => ({ ...t, parcels: db.parcels.find(p => p.id === t.parcel_id) }));
      rows = filter(withParcel, params);
      const desc = (url.searchParams.get('order') || '').includes('desc');
      rows.sort((a, b) => (a.transaction_date + a.created_at).localeCompare(b.transaction_date + b.created_at) * (desc ? -1 : 1));
    } else if (path === 'transaction_parties') {
      rows = db.transactions.flatMap(t => t.transaction_parties.map(x => ({ ...x, transactions: { id: t.id, type: t.type, transaction_date: t.transaction_date, parcel_id: t.parcel_id, parcels: db.parcels.find(p => p.id === t.parcel_id) } })));
      rows = filter(rows, params);
    }
    if ((req.headers().accept || '').includes('vnd.pgrst.object')) return rows.length ? json(200, rows[0]) : json(406, { message: 'not found' });
    return json(200, rows);
  });
  return sent;
}
