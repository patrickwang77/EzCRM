// Travel attachment upload & cleanup via Firebase Cloud Storage (with Sandbox local fallback)
import { signInAnonymously } from 'firebase/auth';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import { generateId } from '../../services/db';
import {
  IS_SANDBOX_MODE,
  USE_FIREBASE_CRM_DB,
  firebaseAuth,
  firebaseStorage,
} from '../../services/firebase';
import { getLocalTodayIso } from '../../utils/dateUtils';
import type { TravelAttachmentLink } from './types';

export const MAX_CLOUD_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_LOCAL_FALLBACK_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_ATTACHMENT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip';

const sanitizeSegment = (raw: string, fallback: string): string => {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^\w.\-\u4e00-\u9fff()[\] ]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .slice(0, 80);
  return cleaned || fallback;
};

let pendingAnonPromise: Promise<string> | null = null;

const ensureStorageAuthUid = async (): Promise<string> => {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth 尚未初始化');
  }
  if (firebaseAuth.currentUser?.uid) {
    return firebaseAuth.currentUser.uid;
  }
  if (IS_SANDBOX_MODE) {
    if (!pendingAnonPromise) {
      pendingAnonPromise = signInAnonymously(firebaseAuth)
        .then(cred => cred.user.uid)
        .finally(() => {
          pendingAnonPromise = null;
        });
    }
    return pendingAnonPromise;
  }
  throw new Error('請先登入系統後再上傳附件檔案');
};

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('讀取本機檔案失敗'));
      }
    };
    reader.onerror = () => reject(new Error('讀取本機檔案失敗'));
    reader.readAsDataURL(file);
  });

export const uploadTravelAttachment = async (
  file: File,
  tripKey: string,
  onProgress?: (pct: number) => void
): Promise<{ attachment: TravelAttachmentLink; mode: 'cloud' | 'local' }> => {
  if (file.size <= 0) {
    throw new Error(`檔案「${file.name}」為空檔案，無法上傳`);
  }
  if (file.size > MAX_CLOUD_UPLOAD_BYTES) {
    throw new Error(`檔案「${file.name}」超過 10 MB 上限，請壓縮後再上傳`);
  }

  const attId = generateId('att');
  const createdAt = getLocalTodayIso();
  const safeTripKey = sanitizeSegment(tripKey, 'draft');
  const safeName = sanitizeSegment(file.name, 'attachment');
  const contentType = file.type || 'application/octet-stream';

  if (firebaseStorage && firebaseAuth) {
    try {
      const uid = await ensureStorageAuthUid();
      const rootFolder = IS_SANDBOX_MODE
        ? 'sandboxTravelAttachments'
        : 'travelAttachments';
      const storagePath = `${rootFolder}/${uid}/${safeTripKey}/${attId}_${safeName}`;
      const storageRef = ref(firebaseStorage, storagePath);

      const url = await new Promise<string>((resolve, reject) => {
        const task = uploadBytesResumable(storageRef, file, { contentType });
        task.on(
          'state_changed',
          snapshot => {
            if (snapshot.totalBytes > 0 && onProgress) {
              onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
            }
          },
          error => reject(error),
          async () => {
            try {
              const downloadUrl = await getDownloadURL(task.snapshot.ref);
              resolve(downloadUrl);
            } catch (err) {
              reject(err);
            }
          }
        );
      });

      onProgress?.(100);
      return {
        attachment: {
          id: attId,
          name: file.name,
          url,
          createdAt,
          storagePath,
          contentType,
          sizeBytes: file.size,
          sourceType: 'UPLOAD',
        },
        mode: 'cloud',
      };
    } catch (cloudErr: unknown) {
      if (USE_FIREBASE_CRM_DB) {
        const msg =
          cloudErr instanceof Error ? cloudErr.message : 'Firebase Storage 上傳失敗';
        throw new Error(`雲端上傳失敗：${msg}。請確認 Firebase Console 已啟用 Storage 並部署 storage.rules。`);
      }
      // In Sandbox / local test mode, fall back cleanly to local DataURL preview if bucket/auth is unavailable
      console.warn('Cloud Storage upload failed in sandbox/local mode, using local fallback:', cloudErr);
    }
  } else if (USE_FIREBASE_CRM_DB) {
    throw new Error('尚未設定 Firebase Storage Bucket，無法上傳雲端附件');
  }

  if (file.size > MAX_LOCAL_FALLBACK_BYTES) {
    throw new Error(
      `目前雲端 Storage 尚未就緒，本機暫存預覽僅支援 2 MB 以內檔案（${file.name} 超過限制）`
    );
  }
  const dataUrl = await readFileAsDataUrl(file);
  onProgress?.(100);
  return {
    attachment: {
      id: attId,
      name: file.name,
      url: dataUrl,
      createdAt,
      contentType,
      sizeBytes: file.size,
      sourceType: 'UPLOAD',
    },
    mode: 'local',
  };
};

export const deleteTravelAttachment = async (
  att: TravelAttachmentLink
): Promise<void> => {
  if (!att.storagePath || !firebaseStorage) return;
  try {
    await deleteObject(ref(firebaseStorage, att.storagePath));
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== 'storage/object-not-found') {
      console.warn('Failed to delete cloud attachment:', err);
    }
  }
};
