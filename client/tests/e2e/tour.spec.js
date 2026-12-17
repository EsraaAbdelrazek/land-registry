import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

const card = (page) => page.locator('.tour-card');

test.describe('First-time guide (دليل الاستخدام)', () => {
  test('a guest sees the guide on the first visit, step by step with an arrow on each part', async ({ page }) => {
    await useFakeBackend(page, { role: 'guest', tour: true });
    await page.goto('/#/parcels');
    await expect(card(page)).toContainText('أهلاً بك في سجل الأراضي الزراعية');
    await expect(card(page)).toContainText('١ من ٩');
    await expect(page.locator('.tour-dim')).toBeVisible();             // first card: centred, no target

    await page.getByRole('button', { name: 'التالي ←' }).click();
    await expect(card(page).locator('h3')).toHaveText('القطع');
    await expect(page.locator('.tour-spot')).toBeVisible();            // the nav link is highlighted
    await expect(card(page).locator('.tour-arrow')).toBeVisible();     // and an arrow points at it

    const link = await page.locator('[data-tour="nav-parcels"]').boundingBox();
    // the spotlight slides into place, then surrounds the link
    await expect.poll(async () => {
      const spot = await page.locator('.tour-spot').boundingBox();
      return spot.x <= link.x && spot.x + spot.width >= link.x + link.width && spot.y <= link.y;
    }).toBe(true);

    await page.getByRole('button', { name: 'السابق' }).click();
    await expect(card(page).locator('h3')).toHaveText('أهلاً بك في سجل الأراضي الزراعية');
  });

  test('finishing the guide remembers it; the help button shows it again', async ({ page }) => {
    await useFakeBackend(page, { role: 'guest', tour: true });
    await page.goto('/#/parcels');
    for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'التالي ←' }).click();
    await expect(card(page).locator('h3')).toHaveText('هذا الدليل');
    await page.getByRole('button', { name: 'إنهاء' }).click();
    await expect(page.locator('.tour')).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'القطع' })).toBeVisible();
    await expect(page.locator('.tour')).toHaveCount(0);                 // not shown again

    await page.getByRole('button', { name: '؟ دليل الاستخدام' }).click();
    await expect(card(page)).toContainText('أهلاً بك');
  });

  test('skip and Escape close the guide', async ({ page }) => {
    await useFakeBackend(page, { role: 'guest', tour: true });
    await page.goto('/#/owners');
    await page.getByRole('button', { name: 'تخطّي الدليل' }).click();
    await expect(page.locator('.tour')).toHaveCount(0);
    await page.getByRole('button', { name: '؟ دليل الاستخدام' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tour')).toHaveCount(0);
  });

  test('the admin guide explains admin work and goes to the right page', async ({ page }) => {
    await useFakeBackend(page, { role: 'admin', tour: true });
    await page.goto('/#/operations');
    await expect(card(page)).toContainText('حسابك «مسؤول»');
    await page.getByRole('button', { name: 'التالي ←' }).click();
    await expect(card(page).locator('h3')).toHaveText('١. تسجيل قطعة جديدة');
    await expect(page).toHaveURL(/#\/parcels$/);                        // moved to the parcels page
    await expect(page.locator('.tour-spot')).toBeVisible();
    await expect(card(page)).toContainText('بحري، قبلي، شرقي، غربي');
    const titles = [];
    for (let i = 0; i < 12; i++) {
      titles.push(await card(page).locator('h3').textContent());
      const last = await page.getByRole('button', { name: 'إنهاء' }).count();
      if (last) break;
      await page.getByRole('button', { name: 'التالي ←' }).click();
    }
    expect(titles).toEqual(expect.arrayContaining(['٦. المسؤولون', 'كلمة المرور', 'المساحات: فدان / قيراط / سهم']));
  });

  test('the guest guide does not mention admin-only screens', async ({ page }) => {
    await useFakeBackend(page, { role: 'guest', tour: true });
    await page.goto('/#/parcels');
    const titles = [];
    for (let i = 0; i < 12; i++) {
      titles.push(await card(page).locator('h3').textContent());
      if (await page.getByRole('button', { name: 'إنهاء' }).count()) break;
      await page.getByRole('button', { name: 'التالي ←' }).click();
    }
    expect(titles.join(' ')).not.toContain('المسؤولون');
    expect(titles.join(' ')).not.toContain('تسجيل قطعة جديدة');
  });

  test('the guide works on a phone-size screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await useFakeBackend(page, { role: 'guest', tour: true });
    await page.goto('/#/parcels');
    await page.getByRole('button', { name: 'التالي ←' }).click();
    const box = await card(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});
