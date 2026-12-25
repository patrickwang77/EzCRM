// Dual-mode storage engine for M1 Travel Requests, Expense Claims, and Travel Dropdown Options
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { USE_FIREBASE_CRM_DB, firestoreDb } from '../../services/firebase';
import {
  db,
  getSubOrgIds,
  getUserManagedOrgIds,
  initDB,
  type Organization,
  type RoleConfig,
} from '../../services/db';
import type { User, UserRole } from '../../services/db';
import type { ArmDomain } from '../../config/domains';
import { getLocalDateOffsetIso, getLocalTodayIso } from '../../utils/dateUtils';
import {
  DEFAULT_TRAVEL_OPTIONS,
  computeExpenseTotalsByCurrency,
  getTripApproverIds,
  isUserDesignatedApprover,
  needsUserApprovalOnTrip,
  type ExpenseClaim,
  type TravelApprovalEntry,
  type TravelOptionGroup,
  type TravelOptionItem,
  type TravelQueryFilters,
  type TravelRequest,
  type TravelRevisionEntry,
} from './types';

const TRAVEL_STORAGE_KEYS = {
  OPTIONS: 'crm_travel_options',
  REQUESTS: 'crm_travel_requests',
  CLAIMS: 'crm_expense_claims',
} as const;

const TRAVEL_COLLECTIONS = {
  OPTIONS: 'travelOptions',
  REQUESTS: 'travelRequests',
  CLAIMS: 'expenseClaims',
} as const;

const IS_CLEAN_START = import.meta.env.VITE_CLEAN_START === 'true';

/**
 * Isolated CRM Trip Number formatter (temporary convention: TR-YYYYMM-0001).
 * Easy to swap when the external ERP numbering format is finalized.
 */
export const formatTripNo = (yearMonth: string, seq: number): string =>
  `TR-${yearMonth}-${String(seq).padStart(4, '0')}`;

export const generateNextTripNo = (
  existing: TravelRequest[],
  referenceDateIso: string = getLocalTodayIso()
): string => {
  const ym = (referenceDateIso || getLocalTodayIso()).slice(0, 7).replace('-', '');
  const prefix = `TR-${ym}-`;
  let maxSeq = 0;
  for (const r of existing) {
    if (r.tripNo && r.tripNo.startsWith(prefix)) {
      const tail = Number.parseInt(r.tripNo.slice(prefix.length), 10);
      if (!Number.isNaN(tail) && tail > maxSeq) {
        maxSeq = tail;
      }
    }
  }
  return formatTripNo(ym, maxSeq + 1);
};

const stripUndefined = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(item => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        result[k] = stripUndefined(v);
      }
    }
    return result as T;
  }
  return value;
};

const buildSeedTravelRequests = (): TravelRequest[] => {
  if (IS_CLEAN_START) return [];
  const today = getLocalTodayIso();
  const ym = today.slice(0, 7).replace('-', '');
  const dStart1 = getLocalDateOffsetIso(2);
  const dEnd1 = getLocalDateOffsetIso(3);
  const dStart2 = getLocalDateOffsetIso(-5);
  const dEnd2 = getLocalDateOffsetIso(-4);

  return [
    {
      id: 'trip-seed-1',
      tripNo: formatTripNo(ym, 1),
      domain: 'BD',
      targetType: 'CASE',
      opportunityId: 'opp-1',
      activityId: 'act-1',
      companyId: 'comp-1',
      userId: 'user-3',
      orgId: 'org-4',
      approverUserId: 'user-2',
      approvalComment: '同意出差，請於返程後兩週內完成報銷與會議紀錄彙整。',
      approvedAt: `${today} 08:45`,
      approvalHistory: [
        {
          action: 'SUBMIT',
          actorUserId: 'user-3',
          actorName: '陳 AM (AM A)',
          comment: '提出台積電 MES 現場需求訪談出差申請',
          actedAt: `${today} 08:10`,
        },
        {
          action: 'APPROVE',
          actorUserId: 'user-2',
          actorName: '王協理 (BU head)',
          comment: '同意出差，請於返程後兩週內完成報銷與會議紀錄彙整。',
          actedAt: `${today} 08:45`,
        },
      ],
      employeeId: 'E00103',
      deputyEmployeeId: 'E00104',
      tripCategoryId: 'topt-cat-dom',
      reason: '與台積電資訊及製造系統團隊進行 MES 升級現場需求訪談與系統架構對焦',
      startDate: dStart1,
      startTime: '08:30',
      endDate: dEnd1,
      endTime: '18:00',
      advanceCurrencyId: 'topt-cur-twd',
      advanceAmount: 5000,
      budgetSerialNo: '',
      itinerary: 'Day1 上午高鐵南下新竹竹科 F12 簡報需求；下午技術介面確認；Day2 與採購及 PM 核對報價時程後返北',
      departureLocationId: 'topt-loc-tpe',
      destinationLocationId: 'topt-loc-hsz',
      attachments: [
        {
          id: 'att-seed-1',
          name: 'TSMC_MES_需求規格書與議程.pptx (SharePoint)',
          url: 'https://contoso.sharepoint.com/sites/Sales/Shared%20Documents/TSMC_MES_Agenda.pptx',
          createdAt: today,
        },
      ],
      remark: '已預約竹科客戶訪客證，攜帶 demo 筆記型電腦。',
      status: 'APPROVED',
      revisionNo: 1,
      revisions: [],
      createdAt: today,
      updatedAt: `${today} 09:00`,
    },
    {
      id: 'trip-seed-2',
      tripNo: formatTripNo(ym, 2),
      domain: 'BD',
      targetType: 'CASE',
      opportunityId: 'opp-3',
      activityId: 'act-4',
      companyId: 'comp-3',
      userId: 'user-4',
      orgId: 'org-3',
      approverUserId: 'user-2',
      approvalComment: '核准赴鴻海土城審查 SLA。',
      approvedAt: `${dStart2} 08:30`,
      approvalHistory: [
        {
          action: 'SUBMIT',
          actorUserId: 'user-4',
          actorName: '張 AM (AM B)',
          comment: '送出鴻海法務 SLA 合約審查出差單',
          actedAt: `${dStart2} 08:00`,
        },
        {
          action: 'APPROVE',
          actorUserId: 'user-2',
          actorName: '王協理 (BU head)',
          comment: '核准赴鴻海土城審查 SLA。',
          actedAt: `${dStart2} 08:30`,
        },
      ],
      employeeId: 'E00104',
      deputyEmployeeId: 'E00103',
      tripCategoryId: 'topt-cat-dom',
      reason: '赴鴻海土城總部與法務及供應鏈部門審查全球供應鏈平台合約 SLA',
      startDate: dStart2,
      startTime: '09:30',
      endDate: dEnd2,
      endTime: '17:30',
      advanceCurrencyId: '',
      budgetSerialNo: '',
      itinerary: '桃園出發至土城頂埔園區進行兩日合約細節逐條審查與商業條款定稿',
      departureLocationId: 'topt-loc-tyn',
      destinationLocationId: 'topt-loc-tpe',
      attachments: [],
      remark: '無預支費用，返程後實報實銷。',
      status: 'APPROVED',
      revisionNo: 1,
      revisions: [],
      createdAt: dStart2,
      updatedAt: `${dEnd2} 18:10`,
    },
    {
      id: 'trip-seed-3',
      tripNo: formatTripNo(ym, 3),
      domain: 'BD',
      targetType: 'CASE',
      opportunityId: 'opp-2',
      companyId: 'comp-2',
      userId: 'user-3',
      orgId: 'org-4',
      approverUserId: 'user-2',
      approvalHistory: [
        {
          action: 'SUBMIT',
          actorUserId: 'user-3',
          actorName: '陳 AM (AM A)',
          comment: '聯發科 Sales Kit/PoC 展示需求，敬請主管簽核。',
          actedAt: `${today} 10:15`,
        },
      ],
      employeeId: 'E00103',
      deputyEmployeeId: 'E00104',
      tripCategoryId: 'topt-cat-dom',
      reason: '赴聯發科新竹總部進行 Sales Kit/PoC 實機展示與研發部門對焦',
      startDate: getLocalDateOffsetIso(4),
      startTime: '09:00',
      endDate: getLocalDateOffsetIso(4),
      endTime: '17:30',
      advanceCurrencyId: 'topt-cur-twd',
      advanceAmount: 2500,
      budgetSerialNo: '',
      itinerary: '台北搭乘高鐵往返新竹竹科總部，當日來回完成 PoC 簡報。',
      departureLocationId: 'topt-loc-tpe',
      destinationLocationId: 'topt-loc-hsz',
      attachments: [],
      remark: '待主管於系統出差簽核區核准。',
      status: 'PENDING_APPROVAL',
      revisionNo: 1,
      revisions: [],
      createdAt: today,
      updatedAt: `${today} 10:15`,
    },
    {
      id: 'trip-seed-4',
      tripNo: formatTripNo(ym, 4),
      domain: 'PRODUCT',
      targetType: 'PROJECT',
      opportunityId: 'proj-1',
      activityId: 'act-8',
      companyId: 'comp-1',
      userId: 'user-5',
      orgId: 'org-5',
      approverUserId: 'user-1',
      approvalHistory: [
        {
          action: 'SUBMIT',
          actorUserId: 'user-5',
          actorName: '陳 PM (產品專案)',
          comment: 'EVT 樣機現場散熱驗證支援',
          actedAt: `${today} 11:00`,
        },
      ],
      employeeId: 'E00105',
      deputyEmployeeId: 'E00106',
      tripCategoryId: 'topt-cat-ovs',
      reason: '赴上海據點執行 NextGen AI Edge Module EVT 樣機組裝與散熱驗證支援',
      startDate: getLocalDateOffsetIso(6),
      startTime: '08:00',
      endDate: getLocalDateOffsetIso(9),
      endTime: '19:00',
      advanceCurrencyId: 'topt-cur-cny',
      advanceAmount: 3000,
      budgetSerialNo: '',
      itinerary: 'Day1 搭機前往上海廠；Day2-3 產線 EVT 驗證與異常排除；Day4 返台。',
      departureLocationId: 'topt-loc-tpe',
      destinationLocationId: 'topt-loc-sh',
      attachments: [],
      remark: '需攜帶 EVT 測試治具。',
      status: 'PENDING_APPROVAL',
      revisionNo: 1,
      revisions: [],
      createdAt: today,
      updatedAt: `${today} 11:00`,
    },
  ];
};

const buildSeedExpenseClaims = (seedTrips: TravelRequest[]): ExpenseClaim[] => {
  if (IS_CLEAN_START || seedTrips.length < 2) return [];
  const t2 = seedTrips[1];
  const items = [
    {
      id: 'exp-item-1',
      categoryId: 'topt-exp-fuel',
      categoryLabel: '油資',
      amount: 680,
      currency: 'TWD',
      description: '桃園往返土城兩日油資與國道過路費',
    },
    {
      id: 'exp-item-2',
      categoryId: 'topt-exp-misc',
      categoryLabel: '膳雜費',
      amount: 1200,
      currency: 'TWD',
      description: '兩日外出差旅膳雜費',
    },
  ];
  return [
    {
      id: 'claim-seed-1',
      travelRequestId: t2.id,
      tripNo: t2.tripNo,
      opportunityId: t2.opportunityId,
      activityId: t2.activityId,
      companyId: t2.companyId,
      userId: t2.userId,
      orgId: t2.orgId,
      employeeId: t2.employeeId,
      tripStartDateTime: `${t2.startDate} ${t2.startTime}`,
      tripEndDateTime: `${t2.endDate} ${t2.endTime}`,
      tripReason: t2.reason,
      budgetSerialNo: t2.budgetSerialNo,
      items,
      totalsByCurrency: computeExpenseTotalsByCurrency(items),
      status: 'SUBMITTED',
      remark: '已同步提交紙本憑證至財務對帳',
      createdAt: t2.endDate,
      updatedAt: t2.updatedAt,
    },
  ];
};

const getLocalStorageOrSeed = <T>(key: string, seedFactory: () => T): T => {
  const raw = localStorage.getItem(key);
  if (!raw) {
    const seed = seedFactory();
    localStorage.setItem(key, JSON.stringify(seed));
    return seed;
  }
  return JSON.parse(raw) as T;
};

const saveLocalStorage = <T>(key: string, value: T): void => {
  localStorage.setItem(key, JSON.stringify(value));
};

const initTravelLocalStorage = (): void => {
  initDB();
  getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.OPTIONS, () => DEFAULT_TRAVEL_OPTIONS);
  const trips = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
  getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.CLAIMS, () => buildSeedExpenseClaims(trips));
};

const getFirestore = () => {
  if (!firestoreDb) throw new Error('Firebase Firestore 尚未初始化');
  return firestoreDb;
};

const applyTravelRbacAndFilters = <
  T extends {
    userId: string;
    orgId: string | null;
    companyId: string;
    status: string;
    domain?: ArmDomain;
    approverUserId?: string;
  }
>(
  items: T[],
  users: User[],
  orgs: { id: string; parentId: string | null }[],
  role: UserRole,
  currentUserId: string,
  filters?: TravelQueryFilters,
  getItemDate?: (item: T) => string
): T[] => {
  let result = [...items];

  if (role === 'AM') {
    result = result.filter(
      r => r.userId === currentUserId || isUserDesignatedApprover(r, currentUserId)
    );
  } else if (role === 'BU_HEAD') {
    const me = users.find(u => u.id === currentUserId);
    const managed = getUserManagedOrgIds(me, orgs as Organization[]);
    if (managed.length > 0) {
      const allowedOrgs = new Set(managed);
      const allowedUserIds = new Set(
        users.filter(u => u.orgId && allowedOrgs.has(u.orgId)).map(u => u.id)
      );
      allowedUserIds.add(currentUserId);
      result = result.filter(
        r => allowedUserIds.has(r.userId) || isUserDesignatedApprover(r, currentUserId)
      );
    }
  }

  if (!filters) return result;

  if (filters.domain && filters.domain !== 'ALL') {
    result = result.filter(r => (r.domain || 'BD') === filters.domain);
  }
  if (filters.companyId) {
    result = result.filter(r => r.companyId === filters.companyId);
  }
  if (filters.orgId && role !== 'AM') {
    const targetOrgIds = new Set(getSubOrgIds(filters.orgId, orgs as never[]));
    const allowedUsers = new Set(
      users.filter(u => u.orgId && targetOrgIds.has(u.orgId)).map(u => u.id)
    );
    result = result.filter(r => allowedUsers.has(r.userId));
  }
  if (filters.userId && role !== 'AM') {
    result = result.filter(r => r.userId === filters.userId);
  }
  if (filters.status && filters.status !== 'ALL') {
    result = result.filter(r => r.status === filters.status);
  }
  if ((filters.startDate || filters.endDate) && getItemDate) {
    result = result.filter(r => {
      const d = getItemDate(r).slice(0, 10);
      if (filters.startDate && d < filters.startDate) return false;
      if (filters.endDate && d > filters.endDate) return false;
      return true;
    });
  }

  return result;
};

export const travelDb = {
  // --- Dropdown Options (4 groups) ---
  getTravelOptions: async (group?: TravelOptionGroup): Promise<TravelOptionItem[]> => {
    let all: TravelOptionItem[] = [];
    if (USE_FIREBASE_CRM_DB) {
      const snap = await getDocs(collection(getFirestore(), TRAVEL_COLLECTIONS.OPTIONS));
      all = snap.empty
        ? DEFAULT_TRAVEL_OPTIONS
        : snap.docs.map(d => d.data() as TravelOptionItem);
    } else {
      initTravelLocalStorage();
      all = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.OPTIONS, () => DEFAULT_TRAVEL_OPTIONS);
    }
    const sorted = [...all].sort((a, b) => a.sortOrder - b.sortOrder);
    return group ? sorted.filter(o => o.group === group) : sorted;
  },

  saveTravelOption: async (item: TravelOptionItem): Promise<TravelOptionItem> => {
    const clean = stripUndefined(item);
    if (USE_FIREBASE_CRM_DB) {
      await setDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.OPTIONS, clean.id), clean);
      return clean;
    }
    initTravelLocalStorage();
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.OPTIONS, () => DEFAULT_TRAVEL_OPTIONS);
    const idx = list.findIndex(o => o.id === clean.id);
    if (idx >= 0) list[idx] = clean;
    else list.push(clean);
    saveLocalStorage(TRAVEL_STORAGE_KEYS.OPTIONS, list);
    return clean;
  },

  saveTravelOptionsOrder: async (items: TravelOptionItem[]): Promise<TravelOptionItem[]> => {
    const cleaned = items.map(item => stripUndefined(item));
    if (cleaned.length === 0) return [];
    if (USE_FIREBASE_CRM_DB) {
      const firestore = getFirestore();
      const batch = writeBatch(firestore);
      for (const item of cleaned) {
        batch.set(doc(firestore, TRAVEL_COLLECTIONS.OPTIONS, item.id), item);
      }
      await batch.commit();
      return cleaned;
    }
    initTravelLocalStorage();
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.OPTIONS, () => DEFAULT_TRAVEL_OPTIONS);
    const updatedById = new Map(cleaned.map(item => [item.id, item]));
    const nextList = list.map(o => updatedById.get(o.id) || o);
    for (const item of cleaned) {
      if (!nextList.some(o => o.id === item.id)) {
        nextList.push(item);
      }
    }
    saveLocalStorage(TRAVEL_STORAGE_KEYS.OPTIONS, nextList);
    return cleaned;
  },

  deleteTravelOption: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) {
      await deleteDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.OPTIONS, id));
      return true;
    }
    initTravelLocalStorage();
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.OPTIONS, () => DEFAULT_TRAVEL_OPTIONS);
    saveLocalStorage(
      TRAVEL_STORAGE_KEYS.OPTIONS,
      list.filter(o => o.id !== id)
    );
    return true;
  },

  // --- Travel Requests ---
  getRawTravelRequests: async (role: UserRole, currentUserId: string): Promise<TravelRequest[]> => {
    if (USE_FIREBASE_CRM_DB) {
      const colRef = collection(getFirestore(), TRAVEL_COLLECTIONS.REQUESTS);
      if (role === 'AM') {
        const [ownedSnap, primaryApproverSnap, multiApproverSnap] = await Promise.all([
          getDocs(query(colRef, where('userId', '==', currentUserId))),
          getDocs(query(colRef, where('approverUserId', '==', currentUserId))),
          getDocs(query(colRef, where('approverUserIds', 'array-contains', currentUserId))),
        ]);
        const merged = new Map<string, TravelRequest>();
        for (const d of ownedSnap.docs) merged.set(d.id, d.data() as TravelRequest);
        for (const d of primaryApproverSnap.docs) merged.set(d.id, d.data() as TravelRequest);
        for (const d of multiApproverSnap.docs) merged.set(d.id, d.data() as TravelRequest);
        return Array.from(merged.values());
      }
      const snap = await getDocs(colRef);
      return snap.docs.map(d => d.data() as TravelRequest);
    }
    initTravelLocalStorage();
    return getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
  },

  getTravelRequests: async (
    role: UserRole,
    currentUserId: string,
    filters?: TravelQueryFilters
  ): Promise<TravelRequest[]> => {
    const [raw, users, orgs] = await Promise.all([
      travelDb.getRawTravelRequests(role, currentUserId),
      db.getUsers(),
      db.getOrganizations(),
    ]);
    const filtered = applyTravelRbacAndFilters(
      raw,
      users,
      orgs,
      role,
      currentUserId,
      filters,
      r => r.startDate
    );
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  previewNextTripNo: async (referenceDateIso?: string): Promise<string> => {
    let all: TravelRequest[] = [];
    if (USE_FIREBASE_CRM_DB) {
      const snap = await getDocs(collection(getFirestore(), TRAVEL_COLLECTIONS.REQUESTS));
      all = snap.docs.map(d => d.data() as TravelRequest);
    } else {
      initTravelLocalStorage();
      all = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
    }
    return generateNextTripNo(all, referenceDateIso);
  },

  saveTravelRequest: async (request: TravelRequest): Promise<TravelRequest> => {
    const nowIso = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const next: TravelRequest = stripUndefined({
      ...request,
      createdAt: request.createdAt || getLocalTodayIso(),
      updatedAt: nowIso,
    });

    if (!next.tripNo) {
      next.tripNo = await travelDb.previewNextTripNo(next.startDate || getLocalTodayIso());
    }

    if (USE_FIREBASE_CRM_DB) {
      await setDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.REQUESTS, next.id), next);
      return next;
    }

    initTravelLocalStorage();
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
    const idx = list.findIndex(r => r.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.push(next);
    saveLocalStorage(TRAVEL_STORAGE_KEYS.REQUESTS, list);
    return next;
  },

  reviseTravelRequest: async (
    existing: TravelRequest,
    updates: Partial<TravelRequest>,
    reason: string,
    actor: User
  ): Promise<TravelRequest> => {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new Error('執行出差申請異動時必須填寫異動原因');
    }
    if (existing.status === 'VOIDED') {
      throw new Error('已作廢之出差申請單不可再進行異動');
    }

    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const nextVersion = (existing.revisionNo || 1) + 1;
    const revEntry: TravelRevisionEntry = {
      version: nextVersion,
      action: 'REVISE',
      reason: trimmedReason,
      changedAt: nowTs,
      changedByUserId: actor.id,
      changedByName: actor.name,
      snapshotSummary: `原日期 ${existing.startDate}~${existing.endDate}｜原事由：${existing.reason.slice(0, 60)}`,
    };

    const revised: TravelRequest = {
      ...existing,
      ...updates,
      id: existing.id,
      tripNo: existing.tripNo,
      status: 'PENDING_APPROVAL',
      approvedByUserIds: [],
      revisionNo: nextVersion,
      revisions: [...(existing.revisions || []), revEntry],
      approvalHistory: [
        ...(existing.approvalHistory || []),
        {
          action: 'RESUBMIT',
          actorUserId: actor.id,
          actorName: actor.name,
          comment: `異動 v${nextVersion} 重新送簽：${trimmedReason}`,
          actedAt: nowTs,
        },
      ],
      updatedAt: nowTs,
    };

    return travelDb.saveTravelRequest(revised);
  },

  approveTravelRequest: async (
    existing: TravelRequest,
    actor: User,
    comment: string
  ): Promise<TravelRequest> => {
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new Error('僅「待主管簽核」狀態之單據可執行核准');
    }
    if (existing.userId === actor.id) {
      throw new Error('申請人不可自我核准自己的出差申請');
    }
    const designated = getTripApproverIds(existing);
    const prevApproved = existing.approvedByUserIds || [];
    if (designated.includes(actor.id) && prevApproved.includes(actor.id)) {
      throw new Error('您已完成確認，正等待其餘簽核主管確認');
    }

    const nextApproved = prevApproved.includes(actor.id)
      ? prevApproved
      : [...prevApproved, actor.id];
    const isAdminOverride = actor.role === 'ADMIN' && !designated.includes(actor.id);
    const fullyApproved =
      designated.length === 0 ||
      isAdminOverride ||
      designated.every(id => nextApproved.includes(id));

    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const trimmed = comment.trim() || (fullyApproved ? '核准' : '同意確認');
    const entry: TravelApprovalEntry = {
      action: 'APPROVE',
      actorUserId: actor.id,
      actorName: actor.name,
      comment: trimmed,
      actedAt: nowTs,
    };
    const updated: TravelRequest = {
      ...existing,
      status: fullyApproved ? 'APPROVED' : 'PENDING_APPROVAL',
      approverUserId: existing.approverUserId,
      approverUserIds: existing.approverUserIds,
      approvedByUserIds: nextApproved,
      approvalComment: trimmed,
      ...(fullyApproved ? { approvedAt: nowTs } : {}),
      approvalHistory: [...(existing.approvalHistory || []), entry],
      updatedAt: nowTs,
    };
    return travelDb.saveTravelRequest(updated);
  },

  rejectTravelRequest: async (
    existing: TravelRequest,
    actor: User,
    reason: string
  ): Promise<TravelRequest> => {
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new Error('僅「待主管簽核」狀態之單據可執行退回');
    }
    if (existing.userId === actor.id) {
      throw new Error('申請人不可自我退回自己的出差申請');
    }
    const trimmed = reason.trim();
    if (!trimmed) {
      throw new Error('退回出差申請時必須填寫退回原因');
    }
    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const entry: TravelApprovalEntry = {
      action: 'REJECT',
      actorUserId: actor.id,
      actorName: actor.name,
      comment: trimmed,
      actedAt: nowTs,
    };
    const updated: TravelRequest = {
      ...existing,
      status: 'REJECTED',
      approverUserId: existing.approverUserId,
      approverUserIds: existing.approverUserIds,
      approvedByUserIds: [],
      approvalComment: trimmed,
      approvedAt: nowTs,
      approvalHistory: [...(existing.approvalHistory || []), entry],
      updatedAt: nowTs,
    };
    return travelDb.saveTravelRequest(updated);
  },

  getPendingApprovalsCount: async (
    user: User | null,
    roleConfigs: RoleConfig[]
  ): Promise<number> => {
    if (!user) return 0;
    const all = await travelDb.getTravelRequests(user.role, user.id, { status: 'PENDING_APPROVAL' });
    return all.filter(t => needsUserApprovalOnTrip(t, user, roleConfigs)).length;
  },

  voidTravelRequest: async (
    existing: TravelRequest,
    reason: string,
    actor: User
  ): Promise<TravelRequest> => {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new Error('執行出差申請作廢時必須填寫作廢/取消原因');
    }
    if (existing.status === 'VOIDED') {
      return existing;
    }

    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const nextVersion = (existing.revisionNo || 1) + 1;
    const voidEntry: TravelRevisionEntry = {
      version: nextVersion,
      action: 'VOID',
      reason: trimmedReason,
      changedAt: nowTs,
      changedByUserId: actor.id,
      changedByName: actor.name,
      snapshotSummary: `單號 ${existing.tripNo} 已於 ${nowTs} 作廢取消`,
    };

    const voided: TravelRequest = {
      ...existing,
      status: 'VOIDED',
      voidReason: trimmedReason,
      revisionNo: nextVersion,
      revisions: [...(existing.revisions || []), voidEntry],
      updatedAt: nowTs,
    };

    return travelDb.saveTravelRequest(voided);
  },

  deleteDraftTravelRequest: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) {
      await deleteDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.REQUESTS, id));
      return true;
    }
    initTravelLocalStorage();
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
    const target = list.find(r => r.id === id);
    if (target && target.status !== 'DRAFT') {
      throw new Error('僅草稿狀態可直接刪除；已立單請使用「作廢」保留單號紀錄');
    }
    saveLocalStorage(
      TRAVEL_STORAGE_KEYS.REQUESTS,
      list.filter(r => r.id !== id)
    );
    return true;
  },

  // --- Expense Claims ---
  getExpenseClaims: async (
    role: UserRole,
    currentUserId: string,
    filters?: Omit<TravelQueryFilters, 'status'> & { status?: string }
  ): Promise<ExpenseClaim[]> => {
    let raw: ExpenseClaim[] = [];
    if (USE_FIREBASE_CRM_DB) {
      const colRef = collection(getFirestore(), TRAVEL_COLLECTIONS.CLAIMS);
      const q =
        role === 'AM' ? query(colRef, where('userId', '==', currentUserId)) : colRef;
      const snap = await getDocs(q);
      raw = snap.docs.map(d => d.data() as ExpenseClaim);
    } else {
      initTravelLocalStorage();
      const trips = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
      raw = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.CLAIMS, () => buildSeedExpenseClaims(trips));
    }

    const [users, orgs] = await Promise.all([db.getUsers(), db.getOrganizations()]);
    const filtered = applyTravelRbacAndFilters(
      raw,
      users,
      orgs,
      role,
      currentUserId,
      filters as TravelQueryFilters | undefined,
      c => c.createdAt
    );
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  saveExpenseClaim: async (claim: ExpenseClaim): Promise<ExpenseClaim> => {
    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const next: ExpenseClaim = stripUndefined({
      ...claim,
      totalsByCurrency: computeExpenseTotalsByCurrency(claim.items),
      createdAt: claim.createdAt || getLocalTodayIso(),
      updatedAt: nowTs,
    });

    if (USE_FIREBASE_CRM_DB) {
      await setDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.CLAIMS, next.id), next);
      return next;
    }

    initTravelLocalStorage();
    const trips = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.CLAIMS, () =>
      buildSeedExpenseClaims(trips)
    );
    const idx = list.findIndex(c => c.id === next.id);
    if (idx >= 0) list[idx] = next;
    else list.push(next);
    saveLocalStorage(TRAVEL_STORAGE_KEYS.CLAIMS, list);
    return next;
  },

  deleteExpenseClaim: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) {
      await deleteDoc(doc(getFirestore(), TRAVEL_COLLECTIONS.CLAIMS, id));
      return true;
    }
    initTravelLocalStorage();
    const trips = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.REQUESTS, buildSeedTravelRequests);
    const list = getLocalStorageOrSeed(TRAVEL_STORAGE_KEYS.CLAIMS, () =>
      buildSeedExpenseClaims(trips)
    );
    saveLocalStorage(
      TRAVEL_STORAGE_KEYS.CLAIMS,
      list.filter(c => c.id !== id)
    );
    return true;
  },
};
