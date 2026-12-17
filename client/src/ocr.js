/*
 * Document helpers that run in the browser:
 *  - compressImage: shrink phone photos / scans before upload (≈ 3 MB → ≈ 300 KB, still readable)
 *  - ocrImage: read the Arabic text of a scanned contract (Tesseract), so contracts can be searched by name
 */

const MAX_SIDE = 2000;      // px — long edge after resizing; enough to read a contract and to zoom in
const JPEG_QUALITY = 0.8;

/** Returns a smaller JPEG File, or the original file when it is not an image, cannot be decoded, or would not get smaller. */
export async function compressImage(file) {
  if (!file?.type?.startsWith('image/') || file.type === 'image/gif') return file;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { return file; } // e.g. HEIC on browsers that cannot decode it: upload as is
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);          // transparent PNG → white, not black
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', JPEG_QUALITY));
  if (!blob || blob.size >= file.size) return file;
  const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified });
}

/* ---- OCR ---- */

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
let loading = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TESSERACT_URL; s.async = true;
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Tesseract did not load')));
    s.onerror = () => { loading = null; reject(new Error('تعذّر تحميل أداة قراءة النص (تحقق من الاتصال بالإنترنت).')); };
    document.head.appendChild(s);
  });
  return loading;
}

let workerP = null;
async function getWorker() {
  workerP ||= loadTesseract().then(T => T.createWorker('ara')).catch(e => { workerP = null; throw e; });
  return workerP;
}

/** Tidy OCR output for storage and search: drop direction marks and empty lines, collapse spaces. */
export function cleanOcrText(t) {
  return String(t || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** Read the Arabic text of an image (File, Blob or URL). Resolves to '' when nothing readable was found. */
export async function ocrImage(image) {
  const worker = await getWorker();
  const { data } = await worker.recognize(image);
  return cleanOcrText(data?.text);
}

export const canOcr = (mime) => /^image\/(jpeg|png|webp|bmp)$/.test(mime || '');
