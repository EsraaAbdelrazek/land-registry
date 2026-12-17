import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

test.describe('Parcel boundaries (حدود القطعة)', () => {
  test('shown on the parcel page and in the printed statement', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels/p900');
    const t = page.locator('table.bounds');
    await expect(t.locator('tr').filter({ hasText: 'بحري' })).toContainText('طريق عام');
    await expect(t.locator('tr').filter({ hasText: 'بحري' })).toContainText('١٢٠ م');
    await expect(t.locator('tr').filter({ hasText: 'غربي' })).toContainText('—');
    await page.goto('/#/print/p900');
    await expect(page.locator('table.kv')).toContainText('الحد الشرقي');
    await expect(page.locator('table.kv')).toContainText('ملك كريم فؤاد — بطول ٢٠١٫٦ م');
  });

  test('guests cannot edit boundaries', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels/p900');
    await expect(page.getByRole('button', { name: /الحدود/ })).toHaveCount(0);
  });

  test('admin adds boundaries to an existing parcel', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels/p11');
    await expect(page.getByText('لم تُسجَّل حدود هذه القطعة بعد.')).toBeVisible();
    await page.getByRole('button', { name: '+ إضافة الحدود' }).click();
    const m = page.locator('.modal');
    await m.getByLabel('طول الحد البحري').fill('100');
    await m.getByLabel('طول الحد القبلي').fill('100');
    await m.getByLabel('طول الحد الشرقي').fill('252');
    await m.getByLabel('طول الحد الغربي').fill('252');
    await m.getByLabel('الحد البحري', { exact: true }).fill('ترعة المنصورية');
    await expect(m).toContainText('المساحة التقريبية من الأبعاد: ٥ فدان ٢٣ قيراط ٢٣ سهم');
    await m.getByRole('button', { name: 'حفظ الحدود' }).click();
    await expect.poll(() => sent.inserts.length).toBe(1);
    expect(sent.inserts[0]).toMatchObject({ table: 'parcels', method: 'PATCH', query: '?id=eq.p11' });
    expect(sent.inserts[0].body.boundaries).toEqual({
      north: { length: 100, border: 'ترعة المنصورية' }, south: { length: 100, border: null },
      east: { length: 252, border: null }, west: { length: 252, border: null },
    });
  });

  test('a large mismatch with the registered area is flagged, an invalid length blocks saving', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels/p900');
    await page.getByRole('button', { name: 'تعديل الحدود' }).click();
    const m = page.locator('.modal');
    await m.getByLabel('طول الحد الشرقي').fill('20');
    await m.getByLabel('طول الحد الغربي').fill('20');
    await expect(m.locator('.error-text')).toContainText('تختلف أكثر من ١٠٪');
    await m.getByLabel('طول الحد الغربي').fill('-3');
    await m.getByRole('button', { name: 'حفظ الحدود' }).click();
    await expect(m.locator('.error')).toContainText('طول الحد الغربي غير صحيح');
    expect(sent.inserts).toHaveLength(0);
  });

  test('new parcel saves its boundaries', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels');
    await page.getByRole('button', { name: '+ تسجيل قطعة جديدة' }).click();
    const m = page.locator('.modal');
    await m.getByLabel('رقم القطعة').fill('777');
    await m.locator('.areainput').first().getByLabel('فدان').fill('2');
    await m.getByLabel('الحد القبلي', { exact: true }).fill('طريق زراعي');
    await m.getByLabel('طول الحد القبلي').fill('85.5');
    const ownerRow = m.locator('.party-row').first();
    await ownerRow.locator('.picker input').fill('حسن');
    await ownerRow.locator('.dropdown li').first().dispatchEvent('mousedown');
    await ownerRow.getByLabel('فدان').fill('2');
    await m.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(() => sent.inserts.length).toBeGreaterThanOrEqual(1);
    expect(sent.inserts.find(i => i.table === 'parcels').body.boundaries).toEqual({ south: { length: 85.5, border: 'طريق زراعي' } });
  });
});
