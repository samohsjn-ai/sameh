import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const CHUNK_SIZE = 550000; // safe margin under Firestore 1MB doc limit
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB max per file

export interface UploadedFileResult {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

function makeId(prefix = 'file') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Compresses large raster images on Canvas so floor plans stay crisp while reducing chunk count */
async function compressImageToDataUrl(file: File, maxDim = 1600, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('فشل قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('تعذر تحميل الصورة للمعالجة'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('فشل قراءة الملف المرفوع'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

const dataUrlCache = new Map<string, string>();

export async function fileToDataUrl(file: File, maxImageDim = 1600): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`حجم الملف يتجاوز الحد المسموح (${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} ميجابايت).`);
  }
  const isImage = file.type.startsWith('image/') && !file.type.includes('svg');
  if (isImage) {
    const dataUrl = await compressImageToDataUrl(file, maxImageDim, 0.8);
    return { dataUrl, mimeType: 'image/jpeg' };
  }
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const rawUrl = await readFileAsDataUrl(file);
  if (isPdf && !rawUrl.startsWith('data:application/pdf')) {
    const commaIdx = rawUrl.indexOf(',');
    const payload = commaIdx !== -1 ? rawUrl.slice(commaIdx + 1) : rawUrl;
    return { dataUrl: `data:application/pdf;base64,${payload}`, mimeType: 'application/pdf' };
  }
  return { dataUrl: rawUrl, mimeType: isPdf ? 'application/pdf' : (file.type || 'application/octet-stream') };
}

export function dataUrlToBlobUrl(dataUrl: string, fallbackMime = 'application/pdf'): string | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);/);
    const mime = mimeMatch?.[1] || fallbackMime;
    const binary = atob(parts[1]);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function uploadFilePersistent(
  file: File,
  category: string,
  maxImageDim = 1600,
  onProgress?: (pct: number) => void
): Promise<UploadedFileResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('يجب تسجيل الدخول قبل رفع الملفات.');

  onProgress?.(5);
  const { dataUrl, mimeType } = await fileToDataUrl(file, maxImageDim);
  const fileId = makeId('f');
  const chunks: string[] = [];
  for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
    chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
  }
  if (chunks.length > 24) {
    throw new Error('الملف بعد التحويل كبير جداً للتخزين السحابي المباشر (الحد الأقصى ~8 ميجابايت). يرجى ضغط ملف PDF أولاً.');
  }

  try {
    await setDoc(doc(db, 'files', fileId), {
      name: file.name.slice(0, 240),
      mimeType: mimeType.slice(0, 110),
      sizeBytes: file.size,
      chunkCount: chunks.length,
      category: category.slice(0, 50),
      uploadedByUid: uid,
      createdAt: serverTimestamp(),
    });
    onProgress?.(15);

    // Write in safe batches of 4 chunks (~2.2MB per commit) to stay well under Firestore's 10MB batch limit
    const BATCH_LIMIT = 4;
    for (let start = 0; start < chunks.length; start += BATCH_LIMIT) {
      const batch = writeBatch(db);
      const end = Math.min(start + BATCH_LIMIT, chunks.length);
      for (let index = start; index < end; index += 1) {
        batch.set(doc(db, 'files', fileId, 'chunks', `c-${index}`), {
          index,
          data: chunks[index],
        });
      }
      await batch.commit();
      onProgress?.(15 + Math.round((end / chunks.length) * 80));
    }

    dataUrlCache.set(fileId, dataUrl);
    onProgress?.(100);
    return {
      fileId,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      dataUrl,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `files/${fileId}`);
  }
}

export async function fetchStoredFileDataUrl(fileId?: string): Promise<{ dataUrl: string; mimeType: string; name: string } | null> {
  if (!fileId) return null;
  try {
    const metaSnap = await getDoc(doc(db, 'files', fileId));
    if (!metaSnap.exists()) return null;
    const meta = metaSnap.data() as { mimeType: string; name: string };
    const cached = dataUrlCache.get(fileId);
    if (cached) return { dataUrl: cached, mimeType: meta.mimeType, name: meta.name };

    const chunksSnap = await getDocs(
      query(collection(db, 'files', fileId, 'chunks'), orderBy('index', 'asc'))
    );
    const dataUrl = chunksSnap.docs.map((d) => (d.data().data as string) || '').join('');
    if (dataUrl) dataUrlCache.set(fileId, dataUrl);
    return { dataUrl, mimeType: meta.mimeType, name: meta.name };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `files/${fileId}`);
  }
}

export async function deleteStoredFile(fileId?: string): Promise<void> {
  if (!fileId) return;
  try {
    const chunksSnap = await getDocs(collection(db, 'files', fileId, 'chunks'));
    const batch = writeBatch(db);
    chunksSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'files', fileId));
    await batch.commit();
    dataUrlCache.delete(fileId);
  } catch {
    // fallback non-fatal
    try {
      await deleteDoc(doc(db, 'files', fileId));
    } catch {
      // ignore
    }
  }
}
