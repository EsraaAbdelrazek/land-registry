import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

test.describe('Account page (حسابي)', () => {
  test('the top bar shows only «حسابي», not the email, password or sign-out buttons', async ({ page }) => {
    await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels');
    const bar = page.locator('.topbar .who');
    await expect(bar.getByRole('link', { name: /حسابي/ })).toBeVisible();
    await expect(bar).not.toContainText('test@example.com');
    await expect(bar.getByRole('button', { name: /كلمة المرور|خروج/ })).toHaveCount(0);
  });

  test('account page shows the account and changes the password', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels');
    await page.getByRole('link', { name: /حسابي/ }).click();
    await expect(page).toHaveURL(/#\/account$/);
    await expect(page.getByRole('heading', { name: 'حسابي' })).toBeVisible();
    await expect(page.locator('.account')).toContainText('test@example.com');
    await expect(page.locator('.account')).toContainText('مسؤول');

    await page.getByLabel('كلمة المرور الجديدة').fill('secret12');
    await page.getByLabel('تأكيد كلمة المرور').fill('secret13');
    await page.getByRole('button', { name: 'حفظ كلمة المرور' }).click();
    await expect(page.locator('.account .error')).toContainText('غير متطابقتين');

    await page.getByLabel('تأكيد كلمة المرور').fill('secret12');
    await page.getByRole('button', { name: 'حفظ كلمة المرور' }).click();
    await expect(page.locator('.account .info')).toContainText('تم تغيير كلمة المرور');
    expect(sent.requests).toContain('PUT /auth/v1/user');
  });

  test('sign out from the account page returns to guest view', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'retriever' });
    await page.goto('/#/account');
    await expect(page.locator('.account')).toContainText('مستعلم');
    await page.getByRole('button', { name: 'تسجيل الخروج' }).click();
    await expect(page.locator('.topbar')).toContainText('زائر');
    expect(sent.requests.some(r => r.startsWith('POST /auth/v1/logout'))).toBe(true);
  });

  test('guests have no account page', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/account');
    await expect(page.getByRole('heading', { name: 'القطع' })).toBeVisible();
    await expect(page.getByRole('link', { name: /حسابي/ })).toHaveCount(0);
  });
});
