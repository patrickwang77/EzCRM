// M1: 出差申請與費用報銷資料模型與系統設定常數
import type { ArmDomain } from '../../config/domains';
import type { RoleConfig, User } from '../../services/db';

export type TravelOptionGroup =
  | 'tripCategory'
  | 'advanceCurrency'
  | 'location'
  | 'expenseCategory';

export interface TravelOptionItem {
  id: string;
  group: TravelOptionGroup;
  code: string; // 對接公司系統代碼（預留欄位，可先留空）
  label: string;
  sortOrder: number;
  isActive: boolean;
}

export const TRAVEL_OPTION_GROUP_META: Record<
  TravelOptionGroup,
  { title: string; subtitle: string; codePlaceholder: string; labelPlaceholder: string }
> = {
  tripCategory: {
    title: '1. 出差類別選單',
    subtitle: '區分國內或國外出差性質，將作為出差申請必選欄位與導出內容。',
    codePlaceholder: '公司系統代碼 (選填，如 DOM)',
    labelPlaceholder: '例如：國內(Domestic)',
  },
  advanceCurrency: {
    title: '2. 預支 / 報銷幣別選單',
    subtitle: '供出差申請「預支幣別」與費用報銷子表「幣別」共用之幣別清單。',
    codePlaceholder: '系統代碼 (如 TWD / USD)',
    labelPlaceholder: '例如：USD',
  },
  location: {
    title: '3. 出發地及停留地選單',
    subtitle: '出發地與停留地共用同一份地點主檔，支援據點/廠區與國家。',
    codePlaceholder: '廠區/地點代碼 (選填)',
    labelPlaceholder: '例如：上海據點 / 新竹',
  },
  expenseCategory: {
    title: '4. 費用報銷項目選單',
    subtitle: '供費用報銷明細子資料表選取報帳科目使用。',
    codePlaceholder: '會計科目代碼 (選填)',
    labelPlaceholder: '例如：車資 / 膳雜費',
  },
};

export const DEFAULT_TRAVEL_OPTIONS: TravelOptionItem[] = [
  // 1. 出差類別
  { id: 'topt-cat-dom', group: 'tripCategory', code: '', label: '國內(Domestic)', sortOrder: 1, isActive: true },
  { id: 'topt-cat-ovs', group: 'tripCategory', code: '', label: '國外(Overseas)', sortOrder: 2, isActive: true },

  // 2. 預支幣別
  { id: 'topt-cur-usd', group: 'advanceCurrency', code: 'USD', label: 'USD', sortOrder: 1, isActive: true },
  { id: 'topt-cur-jpy', group: 'advanceCurrency', code: 'JPY', label: 'JPY', sortOrder: 2, isActive: true },
  { id: 'topt-cur-twd', group: 'advanceCurrency', code: 'TWD', label: 'TWD', sortOrder: 3, isActive: true },
  { id: 'topt-cur-eur', group: 'advanceCurrency', code: 'EUR', label: 'EUR', sortOrder: 4, isActive: true },
  { id: 'topt-cur-cny', group: 'advanceCurrency', code: 'CNY', label: 'CNY', sortOrder: 5, isActive: true },

  // 3. 出發地及停留地（已去除重複之「台中」）
  { id: 'topt-loc-cn', group: 'location', code: '', label: '大陸', sortOrder: 1, isActive: true },
  { id: 'topt-loc-us', group: 'location', code: '', label: '美國', sortOrder: 2, isActive: true },
  { id: 'topt-loc-jp', group: 'location', code: '', label: '日本', sortOrder: 3, isActive: true },
  { id: 'topt-loc-sh', group: 'location', code: 'SH', label: '上海據點', sortOrder: 4, isActive: true },
  { id: 'topt-loc-th', group: 'location', code: 'TH', label: '泰國據點', sortOrder: 5, isActive: true },
  { id: 'topt-loc-my', group: 'location', code: 'MY', label: '馬來西亞據點', sortOrder: 6, isActive: true },
  { id: 'topt-loc-tpe', group: 'location', code: '', label: '台北', sortOrder: 7, isActive: true },
  { id: 'topt-loc-tyn', group: 'location', code: '', label: '桃園', sortOrder: 8, isActive: true },
  { id: 'topt-loc-hsz', group: 'location', code: '', label: '新竹', sortOrder: 9, isActive: true },
  { id: 'topt-loc-txg', group: 'location', code: '', label: '台中', sortOrder: 10, isActive: true },
  { id: 'topt-loc-khh', group: 'location', code: '', label: '高雄', sortOrder: 11, isActive: true },

  // 4. 費用項目
  { id: 'topt-exp-fare', group: 'expenseCategory', code: '', label: '車資', sortOrder: 1, isActive: true },
  { id: 'topt-exp-post', group: 'expenseCategory', code: '', label: '郵電費', sortOrder: 2, isActive: true },
  { id: 'topt-exp-fuel', group: 'expenseCategory', code: '', label: '油資', sortOrder: 3, isActive: true },
  { id: 'topt-exp-ent', group: 'expenseCategory', code: '', label: '交際費', sortOrder: 4, isActive: true },
  { id: 'topt-exp-misc', group: 'expenseCategory', code: '', label: '膳雜費', sortOrder: 5, isActive: true },
];

export type TravelTargetType = 'CASE' | 'PROJECT';
export type TravelStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVE'
  | 'REVISED'
  | 'VOIDED';
export type ExpenseClaimStatus = 'DRAFT' | 'SUBMITTED' | 'REIMBURSED';

export const TRAVEL_STATUS_META: Record<
  TravelStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: {
    label: '草稿',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  },
  PENDING_APPROVAL: {
    label: '待主管簽核',
    badgeClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/30',
  },
  APPROVED: {
    label: '已核准',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  },
  REJECTED: {
    label: '退回修改',
    badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30',
  },
  ACTIVE: {
    label: '已立單',
    badgeClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20',
  },
  REVISED: {
    label: '已異動',
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
  },
  VOIDED: {
    label: '已作廢',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 line-through',
  },
};

export interface TravelApprovalEntry {
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'RESUBMIT';
  actorUserId: string;
  actorName: string;
  comment: string;
  actedAt: string;
}

export const EXPENSE_STATUS_META: Record<
  ExpenseClaimStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: {
    label: '草稿',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  },
  SUBMITTED: {
    label: '已送公司系統',
    badgeClass: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20',
  },
  REIMBURSED: {
    label: '已核銷',
    badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
  },
};

export interface TravelAttachmentLink {
  id: string;
  name: string;
  url: string;
  createdAt: string;
  storagePath?: string; // Firebase Storage 路徑（供刪除時同步清理雲端檔案）
  contentType?: string; // MIME 類型
  sizeBytes?: number; // 檔案大小 (bytes)
  sourceType?: 'UPLOAD' | 'LINK'; // 'UPLOAD' 檔案上傳 / 'LINK' 外部連結
}

export const formatFileSize = (bytes?: number): string => {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export interface TravelRevisionEntry {
  version: number;
  action: 'REVISE' | 'VOID';
  reason: string;
  changedAt: string;
  changedByUserId: string;
  changedByName: string;
  snapshotSummary: string;
}

export const CUSTOM_LOCATION_ID = '__CUSTOM__';

export interface TravelRequest {
  id: string;
  tripNo: string; // ARM 出差單號，暫定 TR-YYYYMM-0001
  domain?: ArmDomain; // 所屬領域：'BD' | 'PRODUCT' | 'OPS'（未指定預設 'BD'）
  targetType: TravelTargetType; // 'CASE' | 'PROJECT'
  opportunityId: string; // 關聯商機 / 專案 / 事件 ID
  opportunityTitle?: string; // 關聯商機 / 專案名稱快照（跨部支援時供清單與核准顯示）
  isCrossOrgSupport?: boolean; // 是否為透過完整案名串接之跨部臨時支援出差
  activityId?: string; // 關聯活動 ID（選填）
  companyId: string; // 關聯客戶公司 ID（非 BD 允許空字串）
  userId: string; // 申請人 CRM user.id
  orgId: string | null; // 申請人部門 ID

  // 簽核欄位（免郵件，系統內主管單人／多人平行確認）
  approverUserId?: string; // 主／第一位簽核主管 user.id（相容舊資料與單人查詢）
  approverUserIds?: string[]; // 所有指定簽核主管 user.id 清單（平行確認，全部確認後轉 APPROVED）
  approvedByUserIds?: string[]; // 已按下核准的主管 user.id 清單
  approvalComment?: string; // 最新簽核意見或退回原因
  approvedAt?: string; // 簽核完成時間
  approvalHistory?: TravelApprovalEntry[]; // 完整送審/核准/退回歷程

  // 出差申請核心欄位（對齊公司系統匯出規格）
  employeeId: string; // 員工編號 ID
  deputyEmployeeId: string; // 職務代理人（自行輸入 ID / 工號）
  tripCategoryId: string; // 出差類別 ID
  reason: string; // 出差原因
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:mm
  advanceCurrencyId: string; // 預支幣別 ID（空字串表示不預支）
  advanceAmount?: number; // 預支金額（選填）
  budgetSerialNo: string; // 預算流水碼
  itinerary: string; // 出差行程資訊
  departureLocationId: string; // 出發地 ID（或 CUSTOM_LOCATION_ID）
  departureLocationCustom?: string; // 自訂出發地名稱
  destinationLocationId: string; // 停留地 ID（單選，或 CUSTOM_LOCATION_ID）
  destinationLocationCustom?: string; // 自訂停留地名稱
  attachments: TravelAttachmentLink[]; // SharePoint 等雲端附件連結清單
  remark: string; // 備註

  // 狀態與異動 / 作廢歷程
  status: TravelStatus;
  revisionNo: number;
  revisions: TravelRevisionEntry[];
  voidReason?: string;
  createdAt: string; // YYYY-MM-DD
  updatedAt: string; // ISO datetime or YYYY-MM-DD HH:mm
}

export type ExchangeRateSource = 'BOT_SPOT_SELL' | 'EXCHANGE_SLIP' | 'MANUAL';

export const EXCHANGE_RATE_SOURCE_META: Record<
  ExchangeRateSource,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  BOT_SPOT_SELL: {
    label: '台銀即期賣出',
    shortLabel: '台銀即期',
    badgeClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20',
  },
  EXCHANGE_SLIP: {
    label: '換匯水單（需檢附水單）',
    shortLabel: '換匯水單',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20',
  },
  MANUAL: {
    label: '自訂匯率',
    shortLabel: '自訂',
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20',
  },
};

export interface ExpenseExchangeRate {
  id: string;
  currency: string;
  rateToTwd: number;
  source: ExchangeRateSource;
  rateDate: string; // YYYY-MM-DD（台銀實際牌告日或換匯日）
  note: string;
}

export interface ExpenseLineItem {
  id: string;
  categoryId: string;
  categoryLabel: string;
  amount: number;
  currency: string;
  description: string;
  exchangeRate?: number;
  twdAmount?: number;
}

export interface ExpenseClaim {
  id: string;
  travelRequestId: string; // 關聯個人出差申請單 ID
  tripNo: string; // 關聯出差單號
  opportunityId: string;
  activityId?: string;
  companyId: string;
  userId: string;
  orgId: string | null;
  employeeId: string;

  // 選擇單號後自動帶入之出差快照
  tripStartDateTime: string;
  tripEndDateTime: string;
  tripReason: string;
  budgetSerialNo: string;

  // 匯率換算子資料表（幣別 → 本地貨幣，預設 TWD）
  baseCurrency?: string;
  exchangeRates?: ExpenseExchangeRate[];

  // 費用子資料表
  items: ExpenseLineItem[];
  totalsByCurrency: Record<string, number>;
  totalTwdAmount?: number;
  status: ExpenseClaimStatus;
  remark: string;
  createdAt: string;
  updatedAt: string;
}

export interface TravelQueryFilters {
  domain?: ArmDomain | 'ALL';
  orgId?: string;
  userId?: string;
  companyId?: string;
  status?: TravelStatus | 'ALL';
  startDate?: string;
  endDate?: string;
}

export const isTravelClaimableStatus = (status: TravelStatus): boolean =>
  status === 'APPROVED' || status === 'ACTIVE' || status === 'REVISED';

export const getTripApproverIds = (
  trip: Pick<TravelRequest, 'approverUserId' | 'approverUserIds'>
): string[] => {
  const ids: string[] = [];
  const seen = new Set<string>();
  if (trip.approverUserIds && trip.approverUserIds.length > 0) {
    for (const id of trip.approverUserIds) {
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  if (trip.approverUserId && !seen.has(trip.approverUserId)) {
    ids.unshift(trip.approverUserId);
  }
  return ids;
};

export const isUserDesignatedApprover = (
  trip: Pick<TravelRequest, 'approverUserId' | 'approverUserIds'>,
  userId: string
): boolean => {
  if (!userId) return false;
  return getTripApproverIds(trip).includes(userId);
};

export const hasUserApprovedTrip = (
  trip: Pick<TravelRequest, 'approvedByUserIds'>,
  userId: string
): boolean => {
  if (!userId || !trip.approvedByUserIds) return false;
  return trip.approvedByUserIds.includes(userId);
};

export const needsUserApprovalOnTrip = (
  trip: TravelRequest,
  user: User | null | undefined,
  roleConfigs: RoleConfig[]
): boolean => {
  if (!user || trip.status !== 'PENDING_APPROVAL') return false;
  if (trip.userId === user.id) return false;
  if (hasUserApprovedTrip(trip, user.id)) return false;

  const designated = getTripApproverIds(trip);
  if (designated.includes(user.id)) return true;
  if (user.role === 'ADMIN') return true;
  if (designated.length === 0) {
    const rc = roleConfigs.find(r => r.id === user.customRoleId) || roleConfigs.find(r => r.code === user.role);
    return rc ? Boolean(rc.canApproveTravel) : user.role === 'BU_HEAD';
  }
  return false;
};

// 附件「其他」欄固定文字說明（僅供表單閱讀參考，預設不導出）
export const TRAVEL_POLICY_NOTES: readonly string[] = [
  '1. 申請國外出差住宿費倘若超過標準上限金額，請自行說明原因，並請主管務必表示同意與否之意見，否則將以退件處理。',
  '2. 依出差外派管理辦法規定，同仁應於出差返回原單位報到兩週內，辦理出差報銷手續及上傳出差報告表；除搭乘大眾運輸交通工具無法取得原始憑證外，一律不得使用「無單據支出證明單」申請相關費用。',
  '3. 交際費報銷：依公司財務請款報銷流程申請。',
  '4. 出差報銷單簽核完成後，請自行印出及檢附登機證與相關費用單據並工整浮貼於 A4 紙張上，再送交財務部審核。財務部門審核標準：A. 是否屬公司之費用。B. 是否取得合法憑證。C. 是否依公司核決權限簽准。未依規定處理將直接退件。',
  '5. 外幣金額換算台幣方式：依換匯水單匯率計算並檢附水單，或至台灣銀行網站之歷史匯率查詢出差出發日之「即期賣出匯率」。',
];

export const computeExpenseTotalsByCurrency = (
  items: ExpenseLineItem[]
): Record<string, number> => {
  const totals: Record<string, number> = {};
  for (const item of items) {
    const cur = (item.currency || 'TWD').trim().toUpperCase();
    const amt = Number(item.amount) || 0;
    totals[cur] = (totals[cur] || 0) + amt;
  }
  return totals;
};

export const resolveTravelLocationLabel = (
  locationId: string,
  customLabel: string | undefined,
  optionById: Map<string, TravelOptionItem>
): string => {
  if (locationId === CUSTOM_LOCATION_ID) {
    return (customLabel || '').trim();
  }
  return optionById.get(locationId)?.label || (customLabel || '').trim();
};

export const resolveTravelLocationExport = (
  locationId: string,
  customLabel: string | undefined,
  optionById: Map<string, TravelOptionItem>
): string => {
  if (locationId === CUSTOM_LOCATION_ID) {
    return (customLabel || '').trim();
  }
  const opt = optionById.get(locationId);
  if (!opt) return (customLabel || '').trim();
  return opt.code ? `${opt.code} (${opt.label})` : opt.label;
};

export const formatLocalCurrencyAmount = (
  amount: number,
  baseCurrency = 'TWD'
): string => {
  const cur = (baseCurrency || 'TWD').trim().toUpperCase();
  const formatted = amount.toLocaleString();
  return cur === 'TWD' ? `NT$ ${formatted}` : `${cur} ${formatted}`;
};

export const resolveExchangeRateForCurrency = (
  currency: string,
  exchangeRates: ExpenseExchangeRate[] = [],
  baseCurrency = 'TWD'
): number | null => {
  const base = (baseCurrency || 'TWD').trim().toUpperCase();
  const cur = (currency || base).trim().toUpperCase();
  if (cur === base) return 1;
  const matched = exchangeRates.find(r => r.currency.trim().toUpperCase() === cur);
  return matched && matched.rateToTwd > 0 ? matched.rateToTwd : null;
};

export const applyExchangeRatesToItems = (
  items: ExpenseLineItem[],
  exchangeRates: ExpenseExchangeRate[] = [],
  baseCurrency = 'TWD'
): ExpenseLineItem[] => {
  return items.map(item => {
    const rate = resolveExchangeRateForCurrency(item.currency, exchangeRates, baseCurrency);
    if (rate === null) {
      const next: ExpenseLineItem = { ...item };
      delete next.exchangeRate;
      delete next.twdAmount;
      return next;
    }
    return {
      ...item,
      exchangeRate: rate,
      twdAmount: Math.round((Number(item.amount) || 0) * rate),
    };
  });
};

export const computeTotalTwdAmount = (
  items: ExpenseLineItem[],
  exchangeRates: ExpenseExchangeRate[] = [],
  baseCurrency = 'TWD'
): number => {
  let sum = 0;
  for (const item of items) {
    const rate = resolveExchangeRateForCurrency(item.currency, exchangeRates, baseCurrency);
    if (rate !== null) {
      sum += Math.round((Number(item.amount) || 0) * rate);
    } else if (typeof item.twdAmount === 'number' && !Number.isNaN(item.twdAmount)) {
      sum += item.twdAmount;
    }
  }
  return sum;
};

export const formatTotalsByCurrency = (totals: Record<string, number>): string => {
  const entries = Object.entries(totals).filter(([, val]) => val > 0);
  if (entries.length === 0) return '0';
  return entries.map(([cur, val]) => `${cur} ${val.toLocaleString()}`).join(' + ');
};
