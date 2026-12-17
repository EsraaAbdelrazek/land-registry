import { describe, it, expect } from 'vitest';
import { toSahm, splitSahm, fmtSahm, fmtArea, xlsArea, rowSahm, SAHM_PER_FEDDAN } from '../../src/components.jsx';
import { F } from './fixtures.js';

describe('فدان / قيراط / سهم conversion', () => {
  it('1 فدان = 24 قيراط = 576 سهم', () => {
    expect(SAHM_PER_FEDDAN).toBe(576);
    expect(F(1)).toBe(576);
    expect(F(0, 1)).toBe(24);
  });

  it.each([
    [0, { f: 0, q: 0, s: 0 }],
    [1, { f: 0, q: 0, s: 1 }],
    [23, { f: 0, q: 0, s: 23 }],
    [24, { f: 0, q: 1, s: 0 }],
    [575, { f: 0, q: 23, s: 23 }],
    [576, { f: 1, q: 0, s: 0 }],
    [F(10, 5, 3), { f: 10, q: 5, s: 3 }],
  ])('splitSahm(%i)', (s, parts) => expect(splitSahm(s)).toEqual(parts));

  it('formats with latin digits for Excel and hides zero parts', () => {
    expect(fmtSahm(F(2, 5, 12), true)).toBe('2 فدان 5 قيراط 12 سهم');
    expect(fmtSahm(F(6), true)).toBe('6 فدان');
    expect(fmtSahm(F(0, 5, 3), true)).toBe('5 قيراط 3 سهم');
    expect(fmtSahm(7, true)).toBe('7 سهم');
    expect(fmtSahm(0, true)).toBe('0');
  });

  it('formats with arabic digits for the screen', () => {
    expect(fmtSahm(F(1, 12))).toBe('١ فدان ١٢ قيراط');
  });

  it('handles empty values', () => {
    expect(fmtSahm(null)).toBe('—');
    expect(fmtArea(null)).toBe('—');
    expect(xlsArea(null)).toBe('');
  });

  it('feddan decimals from the database round to the exact سهم', () => {
    expect(toSahm(1.5)).toBe(864);
    expect(toSahm(0.21354166666666666667)).toBe(123);   // 5 قيراط 3 سهم as stored by Postgres
    expect(toSahm('2.2135416666666667')).toBe(1275);   // numeric comes back as a string
    expect(xlsArea(1.2864583333333333)).toBe('1 فدان 6 قيراط 21 سهم');
  });

  it('every سهم value survives a round trip through feddan', () => {
    for (let s = 0; s <= F(30); s += 7) expect(toSahm(s / 576)).toBe(s);
  });

  it('rowSahm prefers area_sahm and falls back to area_feddan', () => {
    expect(rowSahm({ area_sahm: 10, area_feddan: 99 })).toBe(10);
    expect(rowSahm({ area_feddan: 1 })).toBe(576);
    expect(rowSahm({ share_feddan: 0.5 }, 'share')).toBe(288);
  });
});
