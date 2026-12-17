import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

test.describe('Guest (no login)', () => {
  test('parcel page shows the ownership chart and hides personal data', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'guest' });
    await page.goto('/#/parcels/p900');
    await expect(page.getByRole('heading', { name: 'قطعة رقم 900 — فرع 3' })).toBeVisible();

    const chart = page.locator('.ochart');
    await expect(chart).toBeVisible();
    await expect(chart.locator('.onode')).toHaveCount(9);        // 1 + 1 + 3 + 4 boxes
    await expect(chart.locator('.onode.cur')).toHaveCount(6);    // 4 current + 2 unchanged older boxes
    await expect(chart).toContainText('١ فدان — المتبقي');        // Ali kept 1 feddan after the partial sale

    await expect(page.getByRole('columnheader', { name: 'الرقم القومي' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /نقل ملكية/ })).toHaveCount(0);
    expect(sent.requests.filter(r => r.includes('/documents') || r.includes('/storage/'))).toEqual([]);
  });

  test('ownership chain table: former and current owners with dates', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels/p900');
    const rows = page.locator('table:below(:text("تسلسل الملكية — كل الملاك")) tbody tr').filter({ hasText: 'مالك' });
    await expect(page.locator('tr.current-row')).toHaveCount(4);
    await expect(page.locator('tr.old-row').filter({ hasText: 'أحمد عبد الرحمن' })).toContainText('٦ فدان');
    await expect(page.locator('tr.current-row').filter({ hasText: 'سارة محمود سالم' })).toContainText('١ فدان ١٢ قيراط');
    expect(await rows.count()).toBeGreaterThan(0);
  });

  test('a split parcel shows its parent history', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels/p11');
    await expect(page.getByText('يشمل تاريخ القطعة الأم قبل التقسيم.')).toBeVisible();
    await expect(page.locator('.ochart')).toContainText('قطعة 10');
    await expect(page.locator('tr.current-row')).toContainText('٦ فدان');
  });

  test('operations page: counts by type and filtering', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/operations');
    await expect(page.locator('.typechip.on')).toContainText('الكل');
    await expect(page.locator('.typechip.sale span')).toHaveText('2');
    await expect(page.locator('.typechip.inherit span')).toHaveText('1');
    await expect(page.locator('.typechip.split span')).toHaveText('1');   // the split appears once, not per child parcel
    await page.locator('.typechip.inherit').click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('محمود سالم');
    await expect(page.locator('tbody tr')).toContainText('٦ فدان');
  });

  test('parcel history view finds the family of a parcel number', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels');
    await page.getByRole('button', { name: /تاريخ القطعة/ }).click();
    await page.getByPlaceholder('رقم القطعة').fill('12');
    const fam = page.locator('.family');
    await expect(fam).toHaveCount(1);
    await expect(fam).toContainText('تاريخ القطعة 10');
    await expect(fam.locator('.tree-current')).toHaveText('قطعة 12');
  });

  test('owners list counts one parcel once even with two roles on it', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/owners');
    const fatma = page.locator('tbody tr').filter({ hasText: 'فاطمة حسن' });
    await expect(fatma.locator('.chip')).toHaveCount(1);
    await expect(fatma).toContainText('(1 قطعة)');
    await expect(fatma).toContainText('١ فدان ١٢ قيراط');
  });
});
