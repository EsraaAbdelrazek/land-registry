import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

const EMAIL = 'esraaabdelrazek12@gmail.com';

test.describe('Contact page (تواصل معنا)', () => {
  test('any visitor reaches it from the footer and sees the email', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels');
    await page.locator('.site-foot').getByRole('link', { name: 'تواصل معنا' }).click();
    await expect(page).toHaveURL(/#\/contact$/);
    await expect(page.locator('a.mail')).toHaveAttribute('href', `mailto:${EMAIL}`);
    await expect(page.locator('a.mail')).toHaveText(EMAIL);
  });

  test('the form opens the email app with subject and body filled in', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/contact');
    await page.evaluate(() => { window.__opened = null; window.addEventListener('beforeunload', () => {}); });
    await page.getByLabel('الاسم').fill('محمد علي');
    await page.getByLabel('الموضوع').selectOption('تصحيح بيانات');
    await page.getByLabel('رقم القطعة (اختياري)').fill('45');
    await page.getByLabel('الرسالة').fill('الاسم مكتوب خطأ');
    const [req] = await Promise.all([
      page.waitForEvent('request', r => r.url().startsWith('mailto:')).catch(() => null),
      page.getByRole('button', { name: 'فتح الرسالة في البريد' }).click(),
    ]);
    const url = req ? req.url() : await page.evaluate(() => window.location.href);
    const href = decodeURIComponent(url);
    expect(href).toContain(`mailto:${EMAIL}`);
    expect(href).toContain('تصحيح بيانات (قطعة 45)');
    expect(href).toContain('الاسم مكتوب خطأ');
    expect(href).toContain('الاسم: محمد علي');
  });

  test('the header carries the survey-map drawing and the logo', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels');
    await expect(page.locator('.topbar .fieldlines path')).not.toHaveCount(0);
    await expect(page.locator('.brand')).toContainText('سجل الأراضي الزراعية');
  });
});
