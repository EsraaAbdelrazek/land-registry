import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

const S = (f, q = 0, s = 0) => f * 576 + q * 24 + s;

async function openTransfer(page) {
  await page.goto('/#/parcels/p900');
  await page.getByRole('button', { name: /نقل ملكية/ }).click();
  await expect(page.locator('.modal')).toBeVisible();
}
const giver = (page, name) => page.locator('.giver-row').filter({ hasText: name });
const setArea = async (box, f, q, s) => {
  await box.getByLabel('فدان').fill(String(f));
  await box.getByLabel('قيراط').fill(String(q));
  await box.getByLabel('سهم').fill(String(s));
};
async function pickReceiver(page, name) {
  const row = page.locator('.modal .party-row').last();
  await row.locator('.picker input').fill(name);
  await row.locator('.dropdown li', { hasText: name }).first().dispatchEvent('mousedown');
  return row;
}

test.describe('Admin: ownership transfer', () => {
  test('partial sale in قيراط and سهم sends exact parties', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await openTransfer(page);
    await setArea(giver(page, 'سارة'), 0, 5, 3);
    await expect(giver(page, 'سارة')).toContainText('يبقى له ١ فدان ٦ قيراط ٢١ سهم');
    const row = await pickReceiver(page, 'أحمد');
    await setArea(row, 0, 5, 3);
    await expect(page.locator('.sum-line')).toContainText('✓ متوازن');
    await page.getByRole('button', { name: 'حفظ نقل الملكية' }).click();
    await expect.poll(() => sent.rpc.length).toBe(1);

    const body = sent.rpc[0];
    expect(body.p_type).toBe('بيع');
    expect(body.p_parties).toEqual(expect.arrayContaining([
      { owner_id: 'sara', role: 'بائع', sahm: 123 },
      { owner_id: 'sara', role: 'مالك', sahm: S(1, 12) - 123 },
      { owner_id: 'ahmed', role: 'مشتري', sahm: 123 },
      { owner_id: 'ali', role: 'مالك', sahm: S(1) },
      { owner_id: 'mona', role: 'مالك', sahm: S(1, 12) },
      { owner_id: 'karim', role: 'مالك', sahm: S(2) },
    ]));
    const held = body.p_parties.filter(p => p.role !== 'بائع').reduce((s, p) => s + p.sahm, 0);
    expect(held).toBe(S(6));                    // land conserved
  });

  test('inheritance: the deceased gives everything to several heirs', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await openTransfer(page);
    await page.locator('.modal select').first().selectOption('ميراث');
    await giver(page, 'كريم').getByRole('button', { name: 'الحصة كلها' }).click();
    await expect(giver(page, 'كريم')).toContainText('يصبح مالكاً سابقاً');
    let row = await pickReceiver(page, 'حسن');
    await setArea(row, 1, 8, 0);
    await page.getByRole('button', { name: '+ مالك جديد آخر' }).click();
    row = await pickReceiver(page, 'فاطمة');
    await setArea(row, 0, 16, 0);
    await page.getByRole('button', { name: 'حفظ نقل الملكية' }).click();
    await expect.poll(() => sent.rpc.length).toBe(1);
    const parties = sent.rpc[0].p_parties;
    expect(parties.filter(p => p.owner_id === 'karim')).toEqual([{ owner_id: 'karim', role: 'مورّث', sahm: S(2) }]);
    expect(parties.filter(p => p.role === 'وارث').map(p => p.sahm)).toEqual([S(1, 8), S(0, 16)]);
  });

  test('cannot give more than the owner holds', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await openTransfer(page);
    await setArea(giver(page, 'علي'), 1, 0, 1);              // Ali holds exactly 1 feddan
    await expect(giver(page, 'علي')).toContainText('أكبر من حصته!');
    const row = await pickReceiver(page, 'أحمد');
    await setArea(row, 1, 0, 1);
    await page.getByRole('button', { name: 'حفظ نقل الملكية' }).click();
    await expect(page.locator('.modal .error')).toContainText('لا يمكن نقل مساحة أكبر من حصة المالك');
    expect(sent.rpc).toHaveLength(0);
  });

  test('unbalanced transfer is blocked before saving', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await openTransfer(page);
    await setArea(giver(page, 'منى'), 0, 6, 0);
    const row = await pickReceiver(page, 'أحمد');
    await setArea(row, 0, 5, 23);
    await expect(page.locator('.sum-line')).toContainText('✗ غير متوازن');
    await page.getByRole('button', { name: 'حفظ نقل الملكية' }).click();
    await expect(page.locator('.modal .error')).toContainText('يجب أن تساوي');
    expect(sent.rpc).toHaveLength(0);
  });

  test('qirat/sahm boxes flag values above 23', async ({ page }) => {
    await useFakeBackend(page, { role: 'admin' });
    await openTransfer(page);
    const box = giver(page, 'سارة');
    await box.getByLabel('قيراط').fill('24');
    await expect(box.locator('label.bad')).toHaveCount(1);
  });

  test('a rejection from the database is shown to the user in Arabic', async ({ page }) => {
    const msg = 'تاريخ العملية (2001-01-01) قبل آخر عملية مسجّلة على القطعة (2023-02-12). سجّل العمليات بترتيبها الزمني.';
    await useFakeBackend(page, { role: 'admin', rpcError: msg });
    await openTransfer(page);
    await setArea(giver(page, 'سارة'), 0, 1, 0);
    const row = await pickReceiver(page, 'أحمد');
    await setArea(row, 0, 1, 0);
    await page.getByRole('button', { name: 'حفظ نقل الملكية' }).click();
    await expect(page.locator('.modal .error')).toHaveText(msg);
    await expect(page.locator('.modal')).toBeVisible();      // form stays open so the user can fix it
  });
});

test.describe('Admin: new parcel', () => {
  test('owners shares must add up to the parcel area, saved in سهم', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/parcels');
    await page.getByRole('button', { name: '+ تسجيل قطعة جديدة' }).click();
    const modal = page.locator('.modal');
    await modal.getByLabel('رقم القطعة').fill('501');
    await setArea(modal.locator('.areainput').first(), 3, 4, 5);
    const ownerRow = modal.locator('.party-row').first();
    await ownerRow.locator('.picker input').fill('حسن');
    await ownerRow.locator('.dropdown li').first().dispatchEvent('mousedown');
    await setArea(ownerRow, 3, 4, 4);
    await modal.getByRole('button', { name: 'حفظ' }).click();
    await expect(modal.locator('.error')).toContainText('لا يساوي مساحة القطعة');
    expect(sent.inserts).toHaveLength(0);

    await ownerRow.getByLabel('سهم').fill('5');
    await expect(modal.locator('.ok-text')).toContainText('مجموع الحصص');
    await modal.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(() => sent.inserts.length).toBeGreaterThanOrEqual(3);
    const parcel = sent.inserts.find(i => i.table === 'parcels').body;
    expect(parcel).toMatchObject({ parcel_number: 501, area_sahm: S(3, 4, 5), status: 'active' });
    const parties = sent.inserts.find(i => i.table === 'transaction_parties').body;
    expect(parties).toEqual([expect.objectContaining({ owner_id: 'hasan', role: 'مالك', area_sahm: S(3, 4, 5) })]);
  });
});
