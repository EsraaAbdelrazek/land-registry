import { describe, it, expect } from 'vitest';
import { cleanBoundaries, boundaryErrors, approxAreaSahm, SIDES } from '../../src/components.jsx';

describe('parcel boundaries (بحري / قبلي / شرقي / غربي)', () => {
  it('has the four sides in the usual order', () => {
    expect(SIDES.map(s => s[1])).toEqual(['بحري', 'قبلي', 'شرقي', 'غربي']);
  });

  it('cleans form input: numbers, trimmed text, empty sides dropped', () => {
    expect(cleanBoundaries({
      north: { length: '120.5', border: '  طريق عام ' },
      south: { length: '', border: '' },
      east: { length: '٨٠', border: 'مصرف' },          // arabic digits
      west: { border: 'ملك محمود سالم' },
    })).toEqual({
      north: { length: 120.5, border: 'طريق عام' },
      east: { length: 80, border: 'مصرف' },
      west: { length: null, border: 'ملك محمود سالم' },
    });
  });

  it('returns null when nothing was entered (so the column stays empty)', () => {
    expect(cleanBoundaries({})).toBeNull();
    expect(cleanBoundaries(null)).toBeNull();
    expect(cleanBoundaries({ north: { length: '', border: '   ' } })).toBeNull();
  });

  it('rejects zero, negative and non-numeric lengths, accepts empty ones', () => {
    expect(boundaryErrors({ north: { length: '0' } })).toEqual(['طول الحد البحري غير صحيح']);
    expect(boundaryErrors({ east: { length: '-5' }, west: { length: 'abc' } })).toHaveLength(2);
    expect(boundaryErrors({ north: { length: '' }, south: { border: 'طريق' } })).toEqual([]);
    expect(boundaryErrors({ north: { length: '12٫5' } })).toEqual([]);   // arabic decimal separator
  });

  it('estimates the area from the four lengths (near-rectangle)', () => {
    // 100 m × 42.0083 m ≈ 1 feddan = 576 سهم
    expect(approxAreaSahm({ north: { length: 100 }, south: { length: 100 }, east: { length: 42.0083 }, west: { length: 42.0083 } })).toBe(576);
    // trapezoid-ish: averages of opposite sides
    expect(approxAreaSahm({ north: { length: 90 }, south: { length: 110 }, east: { length: 40 }, west: { length: 44.0166 } })).toBe(576);
  });

  it('gives no estimate when a length is missing', () => {
    expect(approxAreaSahm({ north: { length: 100 }, south: { length: 100 }, east: { length: 40 } })).toBeNull();
    expect(approxAreaSahm(null)).toBeNull();
  });
});

import { cleanOcrText, canOcr } from '../../src/ocr.js';

describe('OCR text cleaning', () => {
  it('drops direction marks, empty lines and repeated spaces', () => {
    expect(cleanOcrText('\u200fعقد   بيع\u200e\n\n  الطرف الأول  \n')).toBe('عقد بيع\nالطرف الأول');
  });
  it('handles empty input', () => {
    expect(cleanOcrText(null)).toBe('');
  });
  it('reads photos only, not PDFs or HEIC', () => {
    expect(canOcr('image/jpeg')).toBe(true);
    expect(canOcr('image/png')).toBe(true);
    expect(canOcr('application/pdf')).toBe(false);
    expect(canOcr('image/heic')).toBe(false);
  });
});
