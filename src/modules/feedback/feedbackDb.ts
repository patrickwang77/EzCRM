// Cloud-backed Feedback Store (uses Firebase Anonymous Auth + sandboxFeedbacks collection on crm-sandbox-11443)
import { signInAnonymously } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { generateId, type UserRole } from '../../services/db';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from '../../services/firebase';
import { getLocalTodayIso } from '../../utils/dateUtils';
import { exportToCsv } from '../../utils/exportCsv';
import {
  FEEDBACK_CATEGORY_META,
  FEEDBACK_MODULE_META,
  FEEDBACK_PRIORITY_META,
  FEEDBACK_STATUS_META,
  type FeedbackCategory,
  type FeedbackModuleId,
  type FeedbackPriority,
  type FeedbackStatus,
  type UserFeedbackItem,
} from './types';

const FEEDBACK_COLLECTION = 'sandboxFeedbacks';
const LOCAL_FEEDBACK_KEY = 'crm_sandbox_feedbacks';
const LOCAL_REPORTER_META_KEY = 'crm_feedback_reporter_meta';

export const isCloudFeedbackEnabled = (): boolean =>
  Boolean(isFirebaseConfigured && firebaseAuth && firestoreDb);

let pendingAnonPromise: Promise<string> | null = null;

const ensureAnonymousUid = async (): Promise<string> => {
  if (!firebaseAuth) {
    throw new Error('Firebase Auth 尚未初始化');
  }
  if (firebaseAuth.currentUser?.uid) {
    return firebaseAuth.currentUser.uid;
  }
  if (!pendingAnonPromise) {
    pendingAnonPromise = signInAnonymously(firebaseAuth)
      .then(cred => cred.user.uid)
      .finally(() => {
        pendingAnonPromise = null;
      });
  }
  return pendingAnonPromise;
};

export interface CreateFeedbackInput {
  category: FeedbackCategory;
  module: FeedbackModuleId;
  priority: FeedbackPriority;
  description: string;
  reporterName?: string;
  reporterUnit?: string;
  pageTab: string;
  activeRole: UserRole;
}

export const getSavedReporterMeta = (): { name: string; unit: string } => {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTER_META_KEY);
    if (!raw) return { name: '', unit: '' };
    const parsed = JSON.parse(raw) as { name?: string; unit?: string };
    return { name: parsed.name || '', unit: parsed.unit || '' };
  } catch {
    return { name: '', unit: '' };
  }
};

export const saveReporterMeta = (name: string, unit: string): void => {
  try {
    localStorage.setItem(
      LOCAL_REPORTER_META_KEY,
      JSON.stringify({ name: name.trim(), unit: unit.trim() })
    );
  } catch {
    // ignore storage errors
  }
};

export const resetLocalSandboxData = (): void => {
  const keysToClear = [
    'crm_orgs',
    'crm_role_configs',
    'crm_users',
    'crm_companies',
    'crm_contacts',
    'crm_stages',
    'crm_act_types',
    'crm_opportunities',
    'crm_activities',
    'crm_product_lines',
    'crm_budget_items',
    'crm_sales_targets',
    'crm_periodic_reports',
    'crm_travel_options',
    'crm_travel_requests',
    'crm_expense_claims',
    'arm_schema_version',
    'arm_active_domain',
  ];
  for (const k of keysToClear) {
    localStorage.removeItem(k);
  }
};

export const feedbackDb = {
  listFeedbacks: async (): Promise<UserFeedbackItem[]> => {
    if (isCloudFeedbackEnabled() && firestoreDb) {
      await ensureAnonymousUid();
      const q = query(
        collection(firestoreDb, FEEDBACK_COLLECTION),
        orderBy('createdAt', 'desc')
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as UserFeedbackItem);
    }

    const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as UserFeedbackItem[];
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  createFeedback: async (input: CreateFeedbackInput): Promise<UserFeedbackItem> => {
    const nowIso = new Date().toISOString();
    const id = generateId('fb');
    const cleanName = (input.reporterName || '').trim().slice(0, 80);
    const cleanUnit = (input.reporterUnit || '').trim().slice(0, 80);
    const cleanDesc = input.description.trim().slice(0, 2000);

    if (!cleanDesc) {
      throw new Error('請填寫意見回饋描述');
    }

    saveReporterMeta(cleanName, cleanUnit);

    if (isCloudFeedbackEnabled() && firestoreDb) {
      const uid = await ensureAnonymousUid();
      const record: UserFeedbackItem = {
        id,
        category: input.category,
        module: input.module,
        priority: input.priority,
        description: cleanDesc,
        reporterName: cleanName,
        reporterUnit: cleanUnit,
        pageTab: input.pageTab,
        activeRole: input.activeRole,
        status: 'OPEN',
        authorUid: uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(firestoreDb, FEEDBACK_COLLECTION, id), record);
      return record;
    }

    const localRecord: UserFeedbackItem = {
      id,
      category: input.category,
      module: input.module,
      priority: input.priority,
      description: cleanDesc,
      reporterName: cleanName,
      reporterUnit: cleanUnit,
      pageTab: input.pageTab,
      activeRole: input.activeRole,
      status: 'OPEN',
      authorUid: 'local-sandbox-user',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
    const list: UserFeedbackItem[] = raw ? (JSON.parse(raw) as UserFeedbackItem[]) : [];
    list.unshift(localRecord);
    localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(list));
    return localRecord;
  },

  updateFeedbackStatus: async (id: string, status: FeedbackStatus): Promise<void> => {
    const updatedAt = new Date().toISOString();
    if (isCloudFeedbackEnabled() && firestoreDb) {
      await ensureAnonymousUid();
      await updateDoc(doc(firestoreDb, FEEDBACK_COLLECTION, id), {
        status,
        updatedAt,
      });
      return;
    }

    const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as UserFeedbackItem[];
    const next = list.map(item =>
      item.id === id ? { ...item, status, updatedAt } : item
    );
    localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(next));
  },
};

export const exportFeedbacksToCsv = (items: UserFeedbackItem[]): void => {
  const headers = [
    '回饋ID',
    '分類',
    '對應模組',
    '優先度',
    '處理狀態',
    '回饋描述',
    '回饋人(選填)',
    '所屬單位(選填)',
    '當下模擬角色',
    '來源頁面',
    '提交時間',
  ];

  const rows = items.map(it => [
    it.id,
    FEEDBACK_CATEGORY_META[it.category]?.label || it.category,
    FEEDBACK_MODULE_META[it.module]?.label || it.module,
    FEEDBACK_PRIORITY_META[it.priority]?.label || it.priority,
    FEEDBACK_STATUS_META[it.status]?.label || it.status,
    it.description,
    it.reporterName || '匿名',
    it.reporterUnit || '',
    it.activeRole,
    it.pageTab,
    new Date(it.createdAt).toLocaleString('zh-TW', { hour12: false }),
  ]);

  exportToCsv(`ARM_測試回饋彙整_${getLocalTodayIso()}.csv`, headers, rows);
};

export const exportFeedbacksToJson = (items: UserFeedbackItem[]): void => {
  const payload = {
    exportedAt: new Date().toISOString(),
    count: items.length,
    feedbacks: items,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ARM_測試回饋彙整_${getLocalTodayIso()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
