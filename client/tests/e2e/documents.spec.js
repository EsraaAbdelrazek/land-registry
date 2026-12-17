import { test, expect } from '@playwright/test';
import { useFakeBackend } from './fake-backend.js';

// A large "phone photo" (3000×2000 noisy PNG, several MB), drawn in the browser so no big file lives in the repo
async function bigPhoto(page) {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(3000, 2000);
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255; }
    ctx.putImageData(img, 0, 0); return c.toDataURL('image/png');
  });
  const buffer = Buffer.from(dataUrl.split(',')[1], 'base64');
  return { name: 'big-photo.png', mimeType: 'image/png', buffer };
}

// Stand-in for Tesseract (the real one is loaded from a CDN and takes seconds)
const stubOcr = (page, text) => page.addInitScript((t) => {
  window.__ocrCalls = 0;
  window.Tesseract = { createWorker: async () => ({ recognize: async () => { window.__ocrCalls += 1; return { data: { text: t } }; } }) };
}, text);

test.describe('Documents: compression and text reading', () => {
  test('a large photo is shrunk, uploaded, and its text saved with it', async ({ page }) => {
    await stubOcr(page, '\u200fعقد   بيع بين زكريا\n\nوأحمد\u200e');
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/owners/ahmed');
    const photo = await bigPhoto(page);
    await page.locator('input[type=file]').setInputFiles(photo);
    await expect(page.locator('.doclist-pick')).toContainText('big-photo.png');
    await page.getByRole('button', { name: /رفع 1 ملف/ }).click();
    await expect.poll(() => sent.inserts.filter(x => x.table === 'documents').length).toBe(1);

    const doc = sent.inserts.find(x => x.table === 'documents').body;
    expect(doc.mime_type).toBe('image/jpeg');
    expect(doc.file_name).toBe('big-photo.jpg');
    expect(doc.size_bytes).toBeLessThan(photo.buffer.length / 3); // compressed well below the original
    expect(doc.ocr_text).toBe('عقد بيع بين زكريا\nوأحمد');      // cleaned OCR text
    expect(doc.owner_id).toBe('ahmed');
    expect(sent.requests.some(r => /^POST \/storage\/v1\/object\/contracts\/owners\/ahmed\/.+\.jpg$/.test(r))).toBe(true);
  });

  test('a PDF is uploaded unchanged and is not sent to text reading', async ({ page }) => {
    await stubOcr(page, 'x');
    const sent = await useFakeBackend(page, { role: 'admin' });
    await page.goto('/#/owners/ahmed');
    await page.locator('input[type=file]').setInputFiles({ name: 'deed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
    await page.getByRole('button', { name: /رفع 1 ملف/ }).click();
    await expect.poll(() => sent.inserts.filter(x => x.table === 'documents').length).toBe(1);
    const doc = sent.inserts.find(x => x.table === 'documents').body;
    expect(doc.file_name).toBe('deed.pdf');
    expect(doc.ocr_text).toBeNull();
    expect(await page.evaluate(() => window.__ocrCalls)).toBe(0);
  });

  test('admin can correct the text of a document', async ({ page }) => {
    const sent = await useFakeBackend(page, { role: 'admin', documents: [
      { id: 'd1', owner_id: 'ahmed', doc_type: 'صورة بطاقة', file_path: 'owners/ahmed/d1.jpg', file_name: 'id.jpg', mime_type: 'image/jpeg', ocr_text: 'احمد عبد الرحمان' },
    ] });
    await page.goto('/#/owners/ahmed');
    await page.getByRole('button', { name: '📝 النص' }).click();
    const box = page.locator('textarea.ocr-text');
    await expect(box).toHaveValue('احمد عبد الرحمان');
    await box.fill('أحمد عبد الرحمن');
    await page.getByRole('button', { name: 'حفظ النص' }).click();
    await expect.poll(() => sent.inserts.find(x => x.table === 'documents' && x.method === 'PATCH')?.body).toEqual({ ocr_text: 'أحمد عبد الرحمن' });
  });

  test('retriever sees the text but cannot edit it', async ({ page }) => {
    await useFakeBackend(page, { role: 'retriever', documents: [
      { id: 'd1', owner_id: 'ahmed', doc_type: 'صورة بطاقة', file_path: 'owners/ahmed/d1.jpg', file_name: 'id.jpg', mime_type: 'image/jpeg', ocr_text: 'نص مقروء' },
    ] });
    await page.goto('/#/owners/ahmed');
    await page.getByRole('button', { name: '📝 النص' }).click();
    await expect(page.locator('pre.ocr-text')).toHaveText('نص مقروء');
    await expect(page.locator('textarea.ocr-text')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'حفظ النص' })).toHaveCount(0);
  });

  test('search lists contracts found by their text, with the match highlighted', async ({ page }) => {
    await useFakeBackend(page, { role: 'admin', searchRows: [
      { kind: 'document', id: 'd1', title: 'عقد بيع — قطعة 900', subtitle: 'تم الاتفاق بين السيد زكريا عبد الرءوف والسيد', parcel_id: 'p900' },
      { kind: 'document', id: 'ahmed', title: 'صورة بطاقة', subtitle: 'زكريا', parcel_id: null },
    ] });
    await page.goto('/#/search/' + encodeURIComponent('زكريا'));
    await expect(page.getByRole('heading', { name: /نص المستندات/ })).toBeVisible();
    await expect(page.locator('mark').first()).toHaveText('زكريا');
    await page.getByText('عقد بيع — قطعة 900').click();
    await expect(page).toHaveURL(/#\/parcels\/p900$/);
    await page.goBack();
    await page.getByText('صورة بطاقة').click();
    await expect(page).toHaveURL(/#\/owners\/ahmed$/);
  });

  test('copyright line is shown on every page', async ({ page }) => {
    await useFakeBackend(page);
    await page.goto('/#/parcels');
    await expect(page.locator('.site-foot')).toContainText('إسراء عبدالرازق');
  });
});
