// Small helpers to build transactions the way the database returns them.
let seq = 0;
export const F = (feddan, qirat = 0, sahm = 0) => feddan * 576 + qirat * 24 + sahm; // area in سهم

/** tx('بيع', '2020-01-01', [['ali','بائع',F(1)], ['mona','مشتري',F(1)]]) */
export function tx(type, date, parties, extra = {}) {
  seq += 1;
  return {
    id: `t${seq}`, type, transaction_date: date, ...extra,
    transaction_parties: parties.map(([owner_id, role, sahm], i) => ({
      id: `t${seq}-${i}`, owner_id, role, area_sahm: sahm, area_feddan: sahm / 576, owners: { full_name: owner_id },
    })),
  };
}

export const HOLDER_ROLES = ['مالك', 'مشتري', 'وارث', 'موهوب له'];
