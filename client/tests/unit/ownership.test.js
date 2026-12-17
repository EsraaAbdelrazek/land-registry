import { describe, it, expect } from 'vitest';
import { ownershipPeriods, buildOwnershipChart, buildTransferParties, byParcel } from '../../src/components.jsx';
import { F, tx, HOLDER_ROLES } from './fixtures.js';

// Parcel 900 test story: register → full sale → inheritance → partial sale
const story = () => [
  tx('تسجيل أولي', '2010-03-15', [['ahmed', 'مالك', F(6)]]),
  tx('بيع', '2014-06-20', [['ahmed', 'بائع', F(6)], ['mahmoud', 'مشتري', F(6)]]),
  tx('ميراث', '2019-09-05', [['mahmoud', 'مورّث', F(6)], ['ali', 'وارث', F(3)], ['sara', 'وارث', F(1, 12)], ['mona', 'وارث', F(1, 12)]]),
  tx('بيع', '2023-02-12', [['ali', 'بائع', F(2)], ['ali', 'مالك', F(1)], ['sara', 'مالك', F(1, 12)], ['mona', 'مالك', F(1, 12)], ['karim', 'مشتري', F(2)]]),
];

describe('ownershipPeriods (تسلسل الملكية)', () => {
  it('builds one period per owner holding, oldest first', () => {
    const p = ownershipPeriods(story(), HOLDER_ROLES);
    const view = p.map(x => [x.owner_id, Math.round(x.share * 576), x.from, x.to, x.current ? 'current' : 'former']);
    expect(view).toEqual([
      ['ahmed', F(6), '2010-03-15', '2014-06-20', 'former'],
      ['mahmoud', F(6), '2014-06-20', '2019-09-05', 'former'],
      ['ali', F(3), '2019-09-05', '2023-02-12', 'former'],
      ['sara', F(1, 12), '2019-09-05', null, 'current'],
      ['mona', F(1, 12), '2019-09-05', null, 'current'],
      ['ali', F(1), '2023-02-12', null, 'current'],
      ['karim', F(2), '2023-02-12', null, 'current'],
    ]);
  });

  it('a partial seller stays a current owner with the remainder', () => {
    const p = ownershipPeriods(story(), HOLDER_ROLES).filter(x => x.owner_id === 'ali');
    expect(p[0].end).toBe('بيع (تغيّرت الحصة)');
    expect(p[1].via).toBe('بيع (الحصة المتبقية)');
    expect(p[1].current).toBe(true);
  });

  it('an owner who gives everything becomes a former owner', () => {
    const p = ownershipPeriods(story(), HOLDER_ROLES);
    expect(p.find(x => x.owner_id === 'mahmoud').current).toBeUndefined();
    expect(p.filter(x => x.current).map(x => x.owner_id).sort()).toEqual(['ali', 'karim', 'mona', 'sara']);
  });

  it('current shares always add up to the parcel area', () => {
    const total = ownershipPeriods(story(), HOLDER_ROLES).filter(x => x.current).reduce((s, x) => s + Math.round(x.share * 576), 0);
    expect(total).toBe(F(6));
  });

  it('does not end a holding when only sub-sahm rounding differs', () => {
    const txs = [
      tx('تسجيل أولي', '2020-01-01', [['a', 'مالك', 123]]),
      { ...tx('بيع', '2021-01-01', [['a', 'مالك', 123], ['b', 'مشتري', 0]]) },
    ];
    txs[1].transaction_parties[0].area_sahm = undefined;
    txs[1].transaction_parties[0].area_feddan = 0.21354166666666666667; // same 123 sahm via feddan
    expect(ownershipPeriods(txs, HOLDER_ROLES).filter(x => x.owner_id === 'a')).toHaveLength(1);
  });

  it('merges two roles of the same owner in one operation', () => {
    const txs = [
      tx('تسجيل أولي', '2020-01-01', [['f', 'مالك', 100], ['d', 'مالك', 48]]),
      tx('هبة', '2021-01-01', [['d', 'واهب', 48], ['f', 'مالك', 100], ['f', 'موهوب له', 48]]),
    ];
    const f = ownershipPeriods(txs, HOLDER_ROLES).filter(x => x.owner_id === 'f');
    expect(f.map(x => Math.round(x.share * 576))).toEqual([100, 148]);
  });

  it('follows a parcel through a split (parent history first)', () => {
    const txs = [
      tx('تسجيل أولي', '2015-03-01', [['hasan', 'مالك', F(10)]], { _parcel: 10 }),
      tx('تقسيم', '2018-05-10', [], { _parcel: 10 }),
      tx('تقسيم', '2018-05-10', [['hasan', 'مالك', F(6)]], { _parcel: 11 }),
    ];
    const p = ownershipPeriods(txs, HOLDER_ROLES);
    expect(p.map(x => [x.parcel, Math.round(x.share * 576), x.current || false])).toEqual([[10, F(10), false], [11, F(6), true]]);
  });
});

describe('buildOwnershipChart (رسم تسلسل الملكية)', () => {
  it('one row per operation, one box per owner', () => {
    const { rows } = buildOwnershipChart(story(), HOLDER_ROLES);
    expect(rows.map(r => r.nodes.map(n => n.owner_id))).toEqual([
      ['ahmed'], ['mahmoud'], ['ali', 'sara', 'mona'], ['ali', 'karim', 'sara', 'mona'],
    ]);
  });

  it('arrows come from the givers and from the owner own previous box', () => {
    const { rows } = buildOwnershipChart(story(), HOLDER_ROLES);
    const key = (ri, id) => rows[ri].nodes.find(n => n.owner_id === id).key;
    expect(rows[1].nodes[0].from).toEqual([key(0, 'ahmed')]);
    for (const heir of ['ali', 'sara', 'mona']) expect(rows[2].nodes.find(n => n.owner_id === heir).from).toEqual([key(1, 'mahmoud')]);
    expect(rows[3].nodes.find(n => n.owner_id === 'karim').from).toEqual([key(2, 'ali')]);
    expect(rows[3].nodes.find(n => n.owner_id === 'ali').kept).toBe(true);
    expect(rows[3].nodes.find(n => n.owner_id === 'sara').unchanged).toBe(true);
  });

  it('marks current holdings, including older boxes of an unchanged holding', () => {
    const { rows, current } = buildOwnershipChart(story(), HOLDER_ROLES);
    const cur = (ri, id) => current.has(rows[ri].nodes.find(n => n.owner_id === id).key);
    expect(cur(3, 'karim')).toBe(true);
    expect(cur(2, 'sara')).toBe(true);
    expect(cur(2, 'ali')).toBe(false);
    expect(cur(1, 'mahmoud')).toBe(false);
  });

  it('skips the parent split record that has no owners', () => {
    const txs = [tx('تسجيل أولي', '2015-01-01', [['h', 'مالك', F(10)]]), tx('تقسيم', '2018-01-01', []), tx('تقسيم', '2018-01-01', [['h', 'مالك', F(6)]])];
    expect(buildOwnershipChart(txs, HOLDER_ROLES).rows).toHaveLength(2);
  });

  it('returns no rows for a parcel without operations', () => {
    expect(buildOwnershipChart([], HOLDER_ROLES).rows).toEqual([]);
  });
});

describe('buildTransferParties (نقل ملكية)', () => {
  const roles = { from: 'بائع', to: 'مشتري' };

  it('partial sale: seller keeps the rest, other owners are listed unchanged', () => {
    const parties = buildTransferParties(
      [{ owner_id: 'sara', share: F(1, 12), out: F(0, 5, 3) }, { owner_id: 'mona', share: F(1, 12), out: null }],
      [{ owner_id: 'karim', area: F(0, 5, 3) }], roles);
    expect(parties).toEqual([
      { owner_id: 'sara', role: 'بائع', sahm: 123 },
      { owner_id: 'sara', role: 'مالك', sahm: 741 },
      { owner_id: 'mona', role: 'مالك', sahm: 864 },
      { owner_id: 'karim', role: 'مشتري', sahm: 123 },
    ]);
  });

  it('full sale: the seller has no مالك row (becomes a former owner)', () => {
    const parties = buildTransferParties([{ owner_id: 'a', share: F(6), out: F(6) }], [{ owner_id: 'b', area: F(6) }], roles);
    expect(parties.filter(p => p.owner_id === 'a').map(p => p.role)).toEqual(['بائع']);
  });

  it('property: for random holdings and transfers, land is conserved and nobody loses land they did not give', () => {
    let seed = 42;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let run = 0; run < 500; run++) {
      const owners = Array.from({ length: 1 + rnd(5) }, (_, i) => ({ owner_id: `o${i}`, share: 1 + rnd(F(10)) }));
      const givers = owners.map(o => ({ ...o, out: rnd(3) === 0 ? 0 : rnd(o.share + 1) }));
      const given = givers.reduce((s, g) => s + g.out, 0);
      // split what was given among 1-3 receivers
      const n = 1 + rnd(3); const receivers = [];
      let left = given;
      for (let i = 0; i < n; i++) { const a = i === n - 1 ? left : rnd(left + 1); receivers.push({ owner_id: `r${i}`, area: a }); left -= a; }
      const parties = buildTransferParties(givers, receivers, roles);
      const held = parties.filter(p => HOLDER_ROLES.includes(p.role)).reduce((s, p) => s + p.sahm, 0);
      expect(held).toBe(owners.reduce((s, o) => s + o.share, 0));
      for (const o of givers) {
        const kept = parties.filter(p => p.owner_id === o.owner_id && p.role === 'مالك').reduce((s, p) => s + p.sahm, 0);
        const out = parties.filter(p => p.owner_id === o.owner_id && p.role === 'بائع').reduce((s, p) => s + p.sahm, 0);
        expect(kept + out).toBe(o.share);
      }
      expect(parties.every(p => Number.isInteger(p.sahm) && p.sahm >= 0)).toBe(true);
    }
  });
});

describe('byParcel', () => {
  it('counts an owner with two roles on one parcel as one parcel', () => {
    const merged = byParcel([
      { parcel_id: 'p1', role: 'مالك', share_feddan: 1.5 },
      { parcel_id: 'p1', role: 'موهوب له', share_feddan: 0.25 },
      { parcel_id: 'p2', role: 'مشتري', share_feddan: 2 },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ parcel_id: 'p1', share_feddan: 1.75, role: 'مالك، موهوب له' });
  });
});
