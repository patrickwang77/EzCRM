// ARM Dual-Mode Database Engine (Firebase Cloud Firestore or LocalStorage Fallback)
import {
  formatLocalDate,
  getLocalDateOffsetIso,
  getLocalDateTimeOffset,
  getLocalTodayIso,
  parseLocalCalendarDate,
} from '../utils/dateUtils';
import type { ArmDomain } from '../config/domains';
import { USE_FIREBASE_CRM_DB } from './firebase';
import { firestoreAdapter, setFirestoreSessionUser } from './firestoreAdapter';

export type { ArmDomain };

export const STORAGE_MODE: 'firebase' | 'local' = USE_FIREBASE_CRM_DB ? 'firebase' : 'local';

export type UserRole = 'ADMIN' | 'BU_HEAD' | 'AM';

export type RoleBadgeColor = 'rose' | 'amber' | 'sky' | 'emerald' | 'purple' | 'slate';

export interface RoleConfig {
  id: string;
  name: string; // 例如：'產品專案經理'
  code: string; // 例如：'PM'
  permissionLevel: UserRole; // 對應底層 RBAC 層級（相容 Firestore 規則）
  allowedDomains: ArmDomain[]; // 允許進入的領域入口
  canApproveTravel: boolean; // 是否具備出差簽核權
  color: RoleBadgeColor;
  description?: string;
  isSystem?: boolean; // 系統內建核心角色（不可刪除）
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole; // 底層權限層級 (ADMIN / BU_HEAD / AM)
  customRoleId?: string; // 對應自訂職能角色 RoleConfig.id
  jobTitle?: string; // 職稱（選填）
  orgId: string | null; // 主要歸屬組織 ID（唯一，避免人員與統計重複計算）
  secondaryOrgIds?: string[]; // 兼管／跨部可見部門 ID（BU_HEAD 跨管多部門用）
  defaultApproverIds?: string[]; // 預設出差簽核主管 user.id 清單（支援多人平行確認）
  employeeId?: string; // 員工編號 ID（對接出差/報銷與公司系統）
  authUid?: string;
  photoURL?: string | null;
  lastLoginAt?: string;
}

export interface Organization {
  id: string;
  name: string;
  parentId: string | null; // 父組織 ID，支援多層級
}

export interface Company {
  id: string;
  name: string;
  industry: string;
  createdAt: string;
}

export interface Contact {
  id: string;
  companyId: string;
  name: string;
  email: string;
  phone: string;
}

export type StageOutcome = 'OPEN' | 'WON' | 'LOST';

export interface Stage {
  id: string;
  name: string;
  domain?: ArmDomain; // 所屬領域，未指定預設 'BD'
  displayOrder: number;
  isActive: boolean;
  defaultWinProbability: number; // 預設贏率 0-100（非 BD 固定 0）
  outcome: StageOutcome; // 明確區分進行中 / 成交 / 流失
}

export interface ActivityTypeConfig {
  id: string;
  name: string;      // 例如: 'On-site Meeting', 'Customer Meeting'
  domain?: ArmDomain; // 所屬領域，未指定預設 'BD'
  icon: string;      // 'CheckSquare' | 'Video' | 'FileText' | 'Calendar' | 'Coffee' | 'MessageSquare' | 'Coins' | 'Gift'
  color: string;     // 'amber' | 'blue' | 'emerald' | 'purple' | 'rose'
  unitCost?: number; // 選填：單次活動量化單價 (USD)
  supportsTravel?: boolean; // 是否允許發起/掛載出差申請
  sortOrder?: number; // 自訂顯示順序（小到大）
}

export const sortActivityTypes = (list: ActivityTypeConfig[]): ActivityTypeConfig[] =>
  [...list].sort((a, b) => {
    const oa = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
    const ob = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, 'zh-Hant');
  });

export interface ProductLine {
  id: string;
  name: string;
  description: string;
}

export interface BudgetItemConfig {
  id: string;
  name: string;
}

export interface SalesTarget {
  month: string; // YYYY-MM
  targetAmount: number;
}

export interface EntityTag {
  label: string;
  source: 'manual' | 'ai';
  tone?: 'good' | 'warn' | 'risk' | 'info' | 'neutral';
}

export interface Opportunity {
  id: string;
  domain?: ArmDomain; // 所屬領域：'BD' | 'PRODUCT' | 'OPS'（未指定預設 'BD'）
  companyId: string; // 非 BD 領域允許空字串（內部專案 / 事件）
  contactId?: string; // 選填：綁定之聯絡人 ID
  contactName?: string; // 選填：自由輸入對口姓名（內部或外部窗口）
  description?: string; // 選填：專案 / 事件摘要說明
  userId: string; // 負責業務 / 專案負責人 / 承辦負責人
  stageId: string; // 目前所處階段
  title: string;
  amount: number; // Monthly Deal Revenue in USD (每月數量 * 單價；非 BD 固定 0)
  winProbability: number; // 贏率 0-100（非 BD 固定 0）
  expectedCloseDate: string;
  createdAt?: string; // YYYY-MM-DD
  closedAt?: string;  // YYYY-MM-DD (進入 WON / LOST 時寫入)
  
  productLineId: string;
  monthlyQuantity: number;
  unitPrice: number; // USD
  orgId: string | null;
  schedules: { [stageId: string]: string };
  budgets: { budgetItemId: string; amount: number }[];
  tags?: EntityTag[]; // 預留給手動 / LLM 自動標籤
  collaboratorUserIds?: string[]; // 選填：受邀協作／支援成員 user.id 清單
  collaboratorShowCommercial?: boolean; // 選填：是否允許協作支援成員檢視商業細節（預設 false）
}

export interface OpportunityTitleIndexEntry {
  titleHash: string;
  opportunityId: string;
  title: string;
  domain: ArmDomain;
  companyId: string;
  ownerUserId: string;
}

export const normalizeOpportunityTitle = (raw: string): string =>
  (raw || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[–—－﹣]/g, '-')
    .replace(/\s+/g, '')
    .toLowerCase();

export const hashOpportunityTitle = async (raw: string): Promise<string> => {
  const normalized = normalizeOpportunityTitle(raw);
  if (!normalized) return '';
  const bytes = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
};

export const sanitizeCollaboratorUserIds = (
  ids: string[] | undefined,
  ownerUserId: string
): string[] => {
  if (!ids || ids.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (id && id !== ownerUserId && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
};

export interface PeriodicReport {
  id: string;
  userId: string;
  periodType: 'week' | 'month' | 'custom';
  periodLabel: string; // 例如：'2026-W51' 或 '2026-12' 或自訂區間文字
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  title: string;
  highlights: string; // 本期重點成果
  keyDealsAndRisks: string; // 關鍵商機推進與風險
  nextSteps: string; // 下期計畫與需協助事項
  createdAt: string;
  updatedAt: string;
}

export interface QueryFilters {
  domain?: ArmDomain; // 若指定則只篩選該領域（舊資料無 domain 視為 'BD'）
  orgId?: string;
  companyId?: string;
  userId?: string;
  startMonth?: string; // YYYY-MM
  endMonth?: string;   // YYYY-MM
  includeCollaborations?: boolean; // 是否包含「協作支援」案件（統計與業績報表預設 false）
}

export interface Activity {
  id: string;
  opportunityId: string;
  userId: string;
  type: string; // 動態類型：對應 ActivityTypeConfig 的 name/id 或是原始類型
  description: string;
  dueDate: string; // 到期時間
  isCompleted: boolean;
  tags?: EntityTag[]; // 預留給手動 / LLM 自動標籤
}

// 預設 Mock 數據
const DEFAULT_ROLE_CONFIGS: RoleConfig[] = [
  {
    id: 'role-admin',
    name: '系統管理員',
    code: 'ADMIN',
    permissionLevel: 'ADMIN',
    allowedDomains: ['BD', 'PRODUCT', 'OPS'],
    canApproveTravel: true,
    color: 'rose',
    description: '全公司視角、所有領域與系統後台設定權限',
    isSystem: true,
  },
  {
    id: 'role-bu-head',
    name: '部門主管',
    code: 'BU_HEAD',
    permissionLevel: 'BU_HEAD',
    allowedDomains: ['BD', 'PRODUCT', 'OPS'],
    canApproveTravel: true,
    color: 'amber',
    description: '所屬部門與子部門視角、出差簽核與報表檢視權限',
    isSystem: true,
  },
  {
    id: 'role-am',
    name: '業務代表',
    code: 'AM',
    permissionLevel: 'AM',
    allowedDomains: ['BD'],
    canApproveTravel: false,
    color: 'sky',
    description: '商機開發個人管線、客戶維繫、週月報與出差申請',
    isSystem: true,
  },
  {
    id: 'role-pm',
    name: '產品專案經理',
    code: 'PM',
    permissionLevel: 'AM',
    allowedDomains: ['PRODUCT', 'BD'],
    canApproveTravel: false,
    color: 'emerald',
    description: '產品專案里程碑追蹤 (Planning ~ MP/Sustain) 與出差申請',
  },
  {
    id: 'role-rd',
    name: '研發 / 工程師',
    code: 'RD/PE',
    permissionLevel: 'AM',
    allowedDomains: ['PRODUCT'],
    canApproveTravel: false,
    color: 'purple',
    description: '產品專案 EVT/PVT/NPI 技術支援、量測與現場出差',
  },
  {
    id: 'role-ops',
    name: '營運支援專員',
    code: 'OPS',
    permissionLevel: 'AM',
    allowedDomains: ['OPS'],
    canApproveTravel: false,
    color: 'slate',
    description: '法務、證照、財會稽核、人資招募與跨廠支援事件管理',
  },
];

const DEFAULT_ORGANIZATIONS: Organization[] = [
  { id: 'org-1', name: '總公司', parentId: null },
  { id: 'org-2', name: '銷售一部', parentId: 'org-1' },
  { id: 'org-3', name: '銷售二部', parentId: 'org-1' },
  { id: 'org-4', name: '銷售一組', parentId: 'org-2' },
  { id: 'org-5', name: '產品研發部', parentId: 'org-1' },
  { id: 'org-6', name: '營運支援部', parentId: 'org-1' },
];

const DEFAULT_USERS: User[] = [
  { id: 'user-1', name: '林經理 (Admin)', email: 'alice.lin@crm.com', role: 'ADMIN', customRoleId: 'role-admin', orgId: 'org-1', employeeId: 'E00101' },
  { id: 'user-2', name: '王協理 (BU head)', email: 'bob.wang@crm.com', role: 'BU_HEAD', customRoleId: 'role-bu-head', orgId: 'org-2', employeeId: 'E00102' },
  { id: 'user-3', name: '陳 AM (AM A)', email: 'charlie.chen@crm.com', role: 'AM', customRoleId: 'role-am', orgId: 'org-4', employeeId: 'E00103' },
  { id: 'user-4', name: '張 AM (AM B)', email: 'david.chang@crm.com', role: 'AM', customRoleId: 'role-am', orgId: 'org-3', employeeId: 'E00104' },
  { id: 'user-5', name: '陳 PM (產品專案)', email: 'emily.chen@crm.com', role: 'AM', customRoleId: 'role-pm', orgId: 'org-5', employeeId: 'E00105' },
  { id: 'user-6', name: '劉專員 (營運支援)', email: 'frank.liu@crm.com', role: 'AM', customRoleId: 'role-ops', orgId: 'org-6', employeeId: 'E00106' },
];

const DEFAULT_COMPANIES: Company[] = [
  { id: 'comp-1', name: '台灣積體電路製造 (TSMC)', industry: '半導體', createdAt: '2026-01-10' },
  { id: 'comp-2', name: '聯發科技 (MediaTek)', industry: 'IC 設計', createdAt: '2026-02-15' },
  { id: 'comp-3', name: '鴻海精密工業 (Foxconn)', industry: '電子代工', createdAt: '2026-03-01' },
  { id: 'comp-4', name: '大立光電 (Largan)', industry: '光學鏡頭', createdAt: '2026-04-20' },
];

const DEFAULT_CONTACTS: Contact[] = [
  { id: 'cont-1', companyId: 'comp-1', name: '張小明', email: 'xm.zhang@tsmc.com', phone: '0912-345-678' },
  { id: 'cont-2', companyId: 'comp-1', name: '李華', email: 'hua.li@tsmc.com', phone: '0922-111-222' },
  { id: 'cont-3', companyId: 'comp-2', name: '王大同', email: 'dt.wang@mediatek.com', phone: '0933-444-555' },
  { id: 'cont-4', companyId: 'comp-3', name: '趙四', email: 'si.zhao@foxconn.com', phone: '0988-777-666' },
];

const DEFAULT_STAGES: Stage[] = [
  // 商機開發 (BD)
  { id: 'stage-1', domain: 'BD', name: 'Leads/Opportunities', displayOrder: 1, isActive: true, defaultWinProbability: 10, outcome: 'OPEN' },
  { id: 'stage-2', domain: 'BD', name: 'Sales Kit/PoC', displayOrder: 2, isActive: true, defaultWinProbability: 30, outcome: 'OPEN' },
  { id: 'stage-3', domain: 'BD', name: 'PRD', displayOrder: 3, isActive: true, defaultWinProbability: 50, outcome: 'OPEN' },
  { id: 'stage-4', domain: 'BD', name: 'SOW/Quotation', displayOrder: 4, isActive: true, defaultWinProbability: 80, outcome: 'OPEN' },
  { id: 'stage-5', domain: 'BD', name: 'Case Awarded', displayOrder: 5, isActive: true, defaultWinProbability: 100, outcome: 'WON' },
  { id: 'stage-6', domain: 'BD', name: 'Case Lost', displayOrder: 6, isActive: true, defaultWinProbability: 100, outcome: 'LOST' },
  // 產品專案 (PRODUCT)
  { id: 'prod-stage-1', domain: 'PRODUCT', name: 'Planning', displayOrder: 1, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'prod-stage-2', domain: 'PRODUCT', name: 'Design', displayOrder: 2, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'prod-stage-3', domain: 'PRODUCT', name: 'EVT', displayOrder: 3, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'prod-stage-4', domain: 'PRODUCT', name: 'PVT', displayOrder: 4, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'prod-stage-5', domain: 'PRODUCT', name: 'NPI', displayOrder: 5, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'prod-stage-6', domain: 'PRODUCT', name: 'MP/Sustain', displayOrder: 6, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  // 營運支援 (OPS)
  { id: 'ops-stage-1', domain: 'OPS', name: '規劃／評估', displayOrder: 1, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'ops-stage-2', domain: 'OPS', name: '執行／建置', displayOrder: 2, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'ops-stage-3', domain: 'OPS', name: '驗證／審查', displayOrder: 3, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'ops-stage-4', domain: 'OPS', name: '結案／導入', displayOrder: 4, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
  { id: 'ops-stage-5', domain: 'OPS', name: '維運／例行', displayOrder: 5, isActive: true, defaultWinProbability: 0, outcome: 'OPEN' },
];

const DEFAULT_ACTIVITY_TYPES: ActivityTypeConfig[] = [
  // 商機開發 (BD)
  { id: 'acttype-bd-1', domain: 'BD', name: 'Annual Event(CES/Computex)', icon: 'Gift', color: 'purple', supportsTravel: true, sortOrder: 1 },
  { id: 'acttype-bd-2', domain: 'BD', name: 'Exhibition', icon: 'Calendar', color: 'blue', supportsTravel: true, sortOrder: 2 },
  { id: 'acttype-bd-3', domain: 'BD', name: 'On-site Meeting', icon: 'Coffee', color: 'emerald', supportsTravel: true, sortOrder: 3 },
  { id: 'acttype-bd-4', domain: 'BD', name: 'On-line Meeting', icon: 'Video', color: 'amber', supportsTravel: false, sortOrder: 4 },
  { id: 'acttype-bd-5', domain: 'BD', name: 'Daily Contact', icon: 'MessageSquare', color: 'blue', supportsTravel: false, sortOrder: 5 },
  // 產品專案 (PRODUCT)
  { id: 'acttype-prod-1', domain: 'PRODUCT', name: 'Customer Meeting', icon: 'Calendar', color: 'blue', supportsTravel: true, sortOrder: 1 },
  { id: 'acttype-prod-2', domain: 'PRODUCT', name: 'Supplier Meeting', icon: 'Coffee', color: 'emerald', supportsTravel: true, sortOrder: 2 },
  { id: 'acttype-prod-3', domain: 'PRODUCT', name: 'On-site support', icon: 'CheckSquare', color: 'amber', supportsTravel: true, sortOrder: 3 },
  { id: 'acttype-prod-4', domain: 'PRODUCT', name: 'Audit', icon: 'FileText', color: 'purple', supportsTravel: true, sortOrder: 4 },
  { id: 'acttype-prod-5', domain: 'PRODUCT', name: 'Regulatory Compliance', icon: 'FileText', color: 'rose', supportsTravel: true, sortOrder: 5 },
  { id: 'acttype-prod-6', domain: 'PRODUCT', name: 'Troubleshooting/Sustaining', icon: 'CheckSquare', color: 'rose', supportsTravel: true, sortOrder: 6 },
  // 營運支援 (OPS)
  { id: 'acttype-ops-1', domain: 'OPS', name: '法務協商／爭議／開庭', icon: 'FileText', color: 'rose', supportsTravel: true, sortOrder: 1 },
  { id: 'acttype-ops-2', domain: 'OPS', name: '政府審查／證照申請', icon: 'FileText', color: 'amber', supportsTravel: true, sortOrder: 2 },
  { id: 'acttype-ops-3', domain: 'OPS', name: '財會稽核／實體盤點', icon: 'Coins', color: 'purple', supportsTravel: true, sortOrder: 3 },
  { id: 'acttype-ops-4', domain: 'OPS', name: '招募徵才／勞資協商', icon: 'MessageSquare', color: 'blue', supportsTravel: true, sortOrder: 4 },
  { id: 'acttype-ops-5', domain: 'OPS', name: '實體培訓／工作坊', icon: 'Calendar', color: 'emerald', supportsTravel: true, sortOrder: 5 },
  { id: 'acttype-ops-6', domain: 'OPS', name: '跨廠區支援／駐點交接', icon: 'Coffee', color: 'amber', supportsTravel: true, sortOrder: 6 },
  { id: 'acttype-ops-7', domain: 'OPS', name: '例行行政／內部審核', icon: 'CheckSquare', color: 'blue', supportsTravel: false, sortOrder: 7 },
];

const DEFAULT_PRODUCT_LINES: ProductLine[] = [
  { id: 'prod-1', name: '製造執行系統 (MES)', description: '智慧工廠核心生產管制系統' },
  { id: 'prod-2', name: '研發人力管理系統', description: '高科技研發資源分配與時數申報' },
  { id: 'prod-3', name: '供應鏈協同平台', description: '跨國供應商採購與交期跟蹤' },
  { id: 'prod-4', name: 'AI 瑕疵檢測演算法', description: '基於深度學習的晶圓外觀缺陷分類' },
];

const DEFAULT_BUDGET_ITEMS: BudgetItemConfig[] = [
  { id: 'budget-1', name: '差旅交通費' },
  { id: 'budget-2', name: '樣品測試費' },
  { id: 'budget-3', name: '顧問授權費' },
  { id: 'budget-4', name: '行銷推廣費' },
];

const buildDefaultOpportunities = (): Opportunity[] => [
  // BD 商機開發（金額單位 USD）
  {
    id: 'opp-1',
    domain: 'BD',
    companyId: 'comp-1',
    userId: 'user-3',
    stageId: 'stage-3',
    title: 'TSMC 製造執行系統 (MES) 升級專案',
    amount: 150000,
    winProbability: 50,
    expectedCloseDate: getLocalDateOffsetIso(45),
    createdAt: getLocalDateOffsetIso(-35),
    productLineId: 'prod-1',
    monthlyQuantity: 10,
    unitPrice: 15000,
    orgId: 'org-4',
    schedules: {
      'stage-1': getLocalDateOffsetIso(-35),
      'stage-2': getLocalDateOffsetIso(-18),
      'stage-3': getLocalDateOffsetIso(5),
      'stage-4': getLocalDateOffsetIso(25),
      'stage-5': getLocalDateOffsetIso(45),
      'stage-6': getLocalDateOffsetIso(60),
    },
    budgets: [],
  },
  {
    id: 'opp-2',
    domain: 'BD',
    companyId: 'comp-2',
    userId: 'user-3',
    stageId: 'stage-1',
    title: '聯發科研發人力管理系統導入',
    amount: 42000,
    winProbability: 10,
    expectedCloseDate: getLocalDateOffsetIso(90),
    createdAt: getLocalDateOffsetIso(-10),
    productLineId: 'prod-2',
    monthlyQuantity: 6,
    unitPrice: 7000,
    orgId: 'org-4',
    schedules: {
      'stage-1': getLocalDateOffsetIso(-10),
      'stage-2': getLocalDateOffsetIso(12),
      'stage-3': getLocalDateOffsetIso(35),
      'stage-4': getLocalDateOffsetIso(60),
      'stage-5': getLocalDateOffsetIso(90),
    },
    budgets: [],
  },
  {
    id: 'opp-3',
    domain: 'BD',
    companyId: 'comp-3',
    userId: 'user-4',
    stageId: 'stage-4',
    title: '鴻海全球供應鏈管理平台合約',
    amount: 255000,
    winProbability: 80,
    expectedCloseDate: getLocalDateOffsetIso(20),
    createdAt: getLocalDateOffsetIso(-50),
    productLineId: 'prod-3',
    monthlyQuantity: 17,
    unitPrice: 15000,
    orgId: 'org-3',
    schedules: {
      'stage-1': getLocalDateOffsetIso(-50),
      'stage-2': getLocalDateOffsetIso(-32),
      'stage-3': getLocalDateOffsetIso(-12),
      'stage-4': getLocalDateOffsetIso(2),
      'stage-5': getLocalDateOffsetIso(20),
    },
    budgets: [],
  },
  {
    id: 'opp-4',
    domain: 'BD',
    companyId: 'comp-4',
    userId: 'user-4',
    stageId: 'stage-5',
    title: '大立光高解析度檢測軟體授權',
    amount: 96000,
    winProbability: 100,
    expectedCloseDate: getLocalDateOffsetIso(-5),
    createdAt: getLocalDateOffsetIso(-70),
    closedAt: getLocalDateOffsetIso(-5),
    productLineId: 'prod-4',
    monthlyQuantity: 3,
    unitPrice: 32000,
    orgId: 'org-3',
    schedules: {
      'stage-1': getLocalDateOffsetIso(-70),
      'stage-2': getLocalDateOffsetIso(-52),
      'stage-3': getLocalDateOffsetIso(-34),
      'stage-4': getLocalDateOffsetIso(-18),
      'stage-5': getLocalDateOffsetIso(-5),
    },
    budgets: [],
  },
  {
    id: 'opp-5',
    domain: 'BD',
    companyId: 'comp-1',
    userId: 'user-4',
    stageId: 'stage-2',
    title: 'TSMC AI 瑕疵檢測演算法 PoC',
    amount: 28000,
    winProbability: 30,
    expectedCloseDate: getLocalDateOffsetIso(60),
    createdAt: getLocalDateOffsetIso(-20),
    productLineId: 'prod-4',
    monthlyQuantity: 4,
    unitPrice: 7000,
    orgId: 'org-3',
    schedules: {
      'stage-1': getLocalDateOffsetIso(-20),
      'stage-2': getLocalDateOffsetIso(-2),
      'stage-3': getLocalDateOffsetIso(20),
      'stage-4': getLocalDateOffsetIso(42),
      'stage-5': getLocalDateOffsetIso(60),
    },
    budgets: [],
  },
  // 產品專案 (PRODUCT)
  {
    id: 'proj-1',
    domain: 'PRODUCT',
    companyId: 'comp-1',
    contactName: '張小明 (技術窗口)',
    description: '邊緣運算 AI 模組硬體驗證與 EVT 樣機測試專案',
    userId: 'user-5',
    stageId: 'prod-stage-3',
    title: 'NextGen AI Edge Module (EVT)',
    amount: 0,
    winProbability: 0,
    expectedCloseDate: getLocalDateOffsetIso(75),
    createdAt: getLocalDateOffsetIso(-40),
    productLineId: '',
    monthlyQuantity: 0,
    unitPrice: 0,
    orgId: 'org-5',
    schedules: {
      'prod-stage-1': getLocalDateOffsetIso(-40),
      'prod-stage-2': getLocalDateOffsetIso(-20),
      'prod-stage-3': getLocalDateOffsetIso(5),
      'prod-stage-4': getLocalDateOffsetIso(30),
      'prod-stage-5': getLocalDateOffsetIso(55),
      'prod-stage-6': getLocalDateOffsetIso(75),
    },
    budgets: [],
  },
  {
    id: 'proj-2',
    domain: 'PRODUCT',
    companyId: '',
    contactName: '內部 NPI 跨部門團隊',
    description: '新一代車載光學模組試產導入與可靠度法規驗證',
    userId: 'user-5',
    stageId: 'prod-stage-5',
    title: '車載光學模組 NPI 試產',
    amount: 0,
    winProbability: 0,
    expectedCloseDate: getLocalDateOffsetIso(40),
    createdAt: getLocalDateOffsetIso(-90),
    productLineId: '',
    monthlyQuantity: 0,
    unitPrice: 0,
    orgId: 'org-5',
    schedules: {
      'prod-stage-1': getLocalDateOffsetIso(-90),
      'prod-stage-2': getLocalDateOffsetIso(-65),
      'prod-stage-3': getLocalDateOffsetIso(-40),
      'prod-stage-4': getLocalDateOffsetIso(-15),
      'prod-stage-5': getLocalDateOffsetIso(10),
      'prod-stage-6': getLocalDateOffsetIso(40),
    },
    budgets: [],
  },
  // 營運支援 (OPS)
  {
    id: 'ops-1',
    domain: 'OPS',
    companyId: '',
    contactName: '法務長 / 泰國廠廠長',
    description: '泰國據點擴建環評、消防與工廠登記證照審查追蹤',
    userId: 'user-6',
    stageId: 'ops-stage-3',
    title: '泰國據點擴建合規與證照審查',
    amount: 0,
    winProbability: 0,
    expectedCloseDate: getLocalDateOffsetIso(30),
    createdAt: getLocalDateOffsetIso(-25),
    productLineId: '',
    monthlyQuantity: 0,
    unitPrice: 0,
    orgId: 'org-6',
    schedules: {
      'ops-stage-1': getLocalDateOffsetIso(-25),
      'ops-stage-2': getLocalDateOffsetIso(-10),
      'ops-stage-3': getLocalDateOffsetIso(8),
      'ops-stage-4': getLocalDateOffsetIso(30),
    },
    budgets: [],
  },
  {
    id: 'ops-2',
    domain: 'OPS',
    companyId: '',
    contactName: '財務部稽核組',
    description: '年度跨廠區固定資產與存貨實體盤點支援與異常核對',
    userId: 'user-6',
    stageId: 'ops-stage-2',
    title: '年度財會實體盤點與稽核支援',
    amount: 0,
    winProbability: 0,
    expectedCloseDate: getLocalDateOffsetIso(14),
    createdAt: getLocalDateOffsetIso(-12),
    productLineId: '',
    monthlyQuantity: 0,
    unitPrice: 0,
    orgId: 'org-6',
    schedules: {
      'ops-stage-1': getLocalDateOffsetIso(-12),
      'ops-stage-2': getLocalDateOffsetIso(2),
      'ops-stage-3': getLocalDateOffsetIso(10),
      'ops-stage-4': getLocalDateOffsetIso(14),
    },
    budgets: [],
  },
];

const DEFAULT_OPPORTUNITIES: Opportunity[] = buildDefaultOpportunities();

const buildDefaultActivities = (): Activity[] => [
  {
    id: 'act-1',
    opportunityId: 'opp-1',
    userId: 'user-3',
    type: 'On-site Meeting',
    description: '與台積電資訊部門主管進行現場會議，確認 MES 升級雲端與地端的 PRD 架構方案。',
    dueDate: getLocalDateTimeOffset(-3, 14, 0),
    isCompleted: true,
  },
  {
    id: 'act-2',
    opportunityId: 'opp-1',
    userId: 'user-3',
    type: 'Daily Contact',
    description: '提交 MES 升級 PRD 規格書與初步 USD 報價單給李華小姐，並追蹤審查時程。',
    dueDate: getLocalDateTimeOffset(1, 18, 0),
    isCompleted: false,
  },
  {
    id: 'act-3',
    opportunityId: 'opp-2',
    userId: 'user-3',
    type: 'On-line Meeting',
    description: '與聯發科王大同經理線上對齊需求範圍與 Sales Kit/PoC 展示時程。',
    dueDate: getLocalDateTimeOffset(-1, 10, 30),
    isCompleted: true,
  },
  {
    id: 'act-4',
    opportunityId: 'opp-3',
    userId: 'user-4',
    type: 'On-site Meeting',
    description: '與鴻海法務與採購部門核對 SOW/Quotation 合約細節與 SLA 條款。',
    dueDate: getLocalDateTimeOffset(-4, 15, 0),
    isCompleted: true,
  },
  {
    id: 'act-5',
    opportunityId: 'opp-3',
    userId: 'user-4',
    type: 'Daily Contact',
    description: '依據法務意見修正合約第三條付款條件，並重新寄送最終報價版本。',
    dueDate: getLocalDateTimeOffset(0, 16, 0),
    isCompleted: false,
  },
  {
    id: 'act-6',
    opportunityId: 'opp-5',
    userId: 'user-4',
    type: 'On-line Meeting',
    description: '確認 AI 瑕疵檢測 PoC 環境所需的測試資料與授權 Key，對齊驗收標準。',
    dueDate: getLocalDateTimeOffset(-14, 9, 0),
    isCompleted: true,
  },
  {
    id: 'act-7',
    opportunityId: 'opp-1',
    userId: 'user-1',
    type: 'Exhibition',
    description: '於產業展會向客戶高層展示新版智慧工廠分析模組，蒐集二期需求意向。',
    dueDate: getLocalDateTimeOffset(-2, 11, 0),
    isCompleted: true,
  },
  {
    id: 'act-8',
    opportunityId: 'proj-1',
    userId: 'user-5',
    type: 'Customer Meeting',
    description: '與客戶工程窗口確認 EVT 樣機散熱測試數據與下一階段 PVT 準備事項。',
    dueDate: getLocalDateTimeOffset(-2, 14, 0),
    isCompleted: true,
  },
  {
    id: 'act-9',
    opportunityId: 'ops-1',
    userId: 'user-6',
    type: '政府審查／證照申請',
    description: '彙整泰國據點擴建消防與環評補件文件，準備赴現場提交主管機關審查。',
    dueDate: getLocalDateTimeOffset(-1, 16, 0),
    isCompleted: false,
  },
];

const DEFAULT_ACTIVITIES: Activity[] = buildDefaultActivities();

// LocalStorage Keys
const STORAGE_KEYS = {
  ORGANIZATIONS: 'crm_orgs',
  ROLE_CONFIGS: 'crm_role_configs',
  USERS: 'crm_users',
  COMPANIES: 'crm_companies',
  CONTACTS: 'crm_contacts',
  STAGES: 'crm_stages',
  ACTIVITY_TYPES: 'crm_act_types',
  OPPORTUNITIES: 'crm_opportunities',
  ACTIVITIES: 'crm_activities',
  PRODUCT_LINES: 'crm_product_lines',
  BUDGET_ITEMS: 'crm_budget_items',
  SALES_TARGETS: 'crm_sales_targets',
  PERIODIC_REPORTS: 'crm_periodic_reports',
  SCHEMA_VERSION: 'arm_schema_version',
};

const CURRENT_SCHEMA_VERSION = '3';

const IS_CLEAN_START = import.meta.env.VITE_CLEAN_START === 'true';

const CLEAN_START_ADMIN: User[] = [
  { id: 'admin-init', name: '系統管理員 (Admin)', email: 'admin@crm.local', role: 'ADMIN', customRoleId: 'role-admin', orgId: null },
];

const getCleanFallback = <T>(key: string, defaultValue: T): T => {
  if (!IS_CLEAN_START) return defaultValue;
  switch (key) {
    case STORAGE_KEYS.USERS:
      return CLEAN_START_ADMIN as unknown as T;
    case STORAGE_KEYS.ORGANIZATIONS:
    case STORAGE_KEYS.COMPANIES:
    case STORAGE_KEYS.CONTACTS:
    case STORAGE_KEYS.OPPORTUNITIES:
    case STORAGE_KEYS.ACTIVITIES:
    case STORAGE_KEYS.PRODUCT_LINES:
    case STORAGE_KEYS.BUDGET_ITEMS:
    case STORAGE_KEYS.SALES_TARGETS:
    case STORAGE_KEYS.PERIODIC_REPORTS:
      return [] as unknown as T;
    default:
      return defaultValue;
  }
};

const getFromStorage = <T>(key: string, defaultValue: T): T => {
  const data = localStorage.getItem(key);
  if (!data) {
    const seed = getCleanFallback(key, defaultValue);
    localStorage.setItem(key, JSON.stringify(seed));
    return seed;
  }
  return JSON.parse(data);
};

const saveToStorage = <T>(key: string, data: T): void => {
  localStorage.setItem(key, JSON.stringify(data));
};

const notifyUsersChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('crm:users-changed'));
  }
};

export const generateId = (prefix: string): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now()}-${rand}`;
};

// 自動補齊舊版 stages 缺失的 domain / outcome 欄位；僅對 BD 階段鎖定 WON=100% / LOST=100%
const normalizeStages = (stages: Stage[]): { stages: Stage[]; changed: boolean } => {
  let changed = false;
  const bdOnly = stages.filter(s => (s.domain || 'BD') === 'BD').toSorted((a, b) => a.displayOrder - b.displayOrder);
  const bdActive = bdOnly.filter(s => s.isActive);
  const inferredLostId = bdActive[bdActive.length - 1]?.id;
  const inferredWonId = bdActive.length >= 2 ? bdActive[bdActive.length - 2]?.id : undefined;

  const normalized = stages.map(s => {
    const domain: ArmDomain = s.domain || 'BD';
    let outcome = s.outcome;
    if (!outcome) {
      if (domain === 'BD') {
        if (s.id === inferredLostId || s.defaultWinProbability === 0 || /lost|loss|流失/i.test(s.name)) outcome = 'LOST';
        else if (s.id === inferredWonId || s.defaultWinProbability === 100 || /won|awarded|成交/i.test(s.name)) outcome = 'WON';
        else outcome = 'OPEN';
      } else {
        outcome = 'OPEN';
      }
      changed = true;
    }
    let prob = s.defaultWinProbability;
    let isActive = s.isActive;
    if (domain === 'BD' && (outcome === 'WON' || outcome === 'LOST') && (prob !== 100 || !isActive)) {
      prob = 100;
      isActive = true;
      changed = true;
    }
    if (!s.domain) changed = true;
    return { ...s, domain, outcome, defaultWinProbability: prob, isActive };
  });

  return { stages: normalized, changed };
};

const LEGACY_NUMBERED_STAGE_NAMES: Record<string, string> = {
  '1. Leads/Opportunities': 'Leads/Opportunities',
  '2. Sales Kit/PoC': 'Sales Kit/PoC',
  '3. PRD': 'PRD',
  '4. SOW/Quotation': 'SOW/Quotation',
  '5. Case Awarded': 'Case Awarded',
  '6. Case Lost': 'Case Lost',
  '1. 規劃／評估': '規劃／評估',
  '2. 執行／建置': '執行／建置',
  '3. 驗證／審查': '驗證／審查',
  '4. 結案／導入': '結案／導入',
  '5. 維運／例行': '維運／例行',
};

const LEGACY_ACTIVITY_TYPE_MAP: Record<string, string> = {
  '待辦任務': 'Daily Contact',
  '電話聯繫': 'Daily Contact',
  '客戶聯繫': 'Daily Contact',
  '會議/拜訪': 'On-site Meeting',
  '商務會議': 'On-site Meeting',
  '餐敘交流': 'On-site Meeting',
};

const migrateToArmV2 = (): void => {
  const version = localStorage.getItem(STORAGE_KEYS.SCHEMA_VERSION);
  if (version === CURRENT_SCHEMA_VERSION) return;

  // 1. Role configs
  if (!localStorage.getItem(STORAGE_KEYS.ROLE_CONFIGS)) {
    saveToStorage(STORAGE_KEYS.ROLE_CONFIGS, DEFAULT_ROLE_CONFIGS);
  }

  // 2. Organizations: ensure PRODUCT & OPS departments in demo mode
  const rawOrgs = localStorage.getItem(STORAGE_KEYS.ORGANIZATIONS);
  if (rawOrgs && !IS_CLEAN_START) {
    try {
      const orgs: Organization[] = JSON.parse(rawOrgs);
      let orgsChanged = false;
      for (const defOrg of DEFAULT_ORGANIZATIONS) {
        if (!orgs.some(o => o.id === defOrg.id)) {
          orgs.push(defOrg);
          orgsChanged = true;
        }
      }
      if (orgsChanged) saveToStorage(STORAGE_KEYS.ORGANIZATIONS, orgs);
    } catch (e) {
      console.warn('ARM v2 org migration skipped', e);
    }
  }

  // 3. Users: backfill customRoleId and add demo PM/OPS users in non-clean mode
  const rawUsers = localStorage.getItem(STORAGE_KEYS.USERS);
  if (rawUsers) {
    try {
      const users: User[] = JSON.parse(rawUsers);
      let usersChanged = false;
      const mapped = users.map(u => {
        if (!u.customRoleId) {
          const fallbackRole =
            u.role === 'ADMIN' ? 'role-admin' : u.role === 'BU_HEAD' ? 'role-bu-head' : 'role-am';
          usersChanged = true;
          return { ...u, customRoleId: fallbackRole };
        }
        return u;
      });
      if (!IS_CLEAN_START) {
        for (const defUser of DEFAULT_USERS) {
          if (!mapped.some(u => u.id === defUser.id)) {
            mapped.push(defUser);
            usersChanged = true;
          }
        }
      }
      if (usersChanged) saveToStorage(STORAGE_KEYS.USERS, mapped);
    } catch (e) {
      console.warn('ARM v2 user migration skipped', e);
    }
  }

  // 4. Stages: update BD stage-1..stage-6 names and add PRODUCT & OPS stages
  const rawStages = localStorage.getItem(STORAGE_KEYS.STAGES);
  if (rawStages) {
    try {
      const stages: Stage[] = JSON.parse(rawStages);
      const defMap = new Map(DEFAULT_STAGES.map(s => [s.id, s]));
      const updated = stages.map(s => {
        const def = defMap.get(s.id);
        if (def && (s.id.startsWith('stage-') && !s.domain)) {
          return { ...def };
        }
        const unnumberedName = LEGACY_NUMBERED_STAGE_NAMES[s.name];
        return {
          ...s,
          domain: s.domain || 'BD' as ArmDomain,
          name: unnumberedName || s.name,
        };
      });
      for (const defStage of DEFAULT_STAGES) {
        if (defStage.domain !== 'BD' && !updated.some(s => s.id === defStage.id)) {
          updated.push(defStage);
        }
      }
      saveToStorage(STORAGE_KEYS.STAGES, updated);
    } catch (e) {
      console.warn('ARM v2 stage migration skipped', e);
    }
  }

  // 5. Activity Types: seed ARM 18 types across BD / PRODUCT / OPS
  const rawActTypes = localStorage.getItem(STORAGE_KEYS.ACTIVITY_TYPES);
  if (rawActTypes) {
    try {
      const current: ActivityTypeConfig[] = JSON.parse(rawActTypes);
      const hasArmTypes = current.some(t => Boolean(t.domain));
      if (!hasArmTypes) {
        saveToStorage(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
      } else {
        const merged = [...current];
        for (const defT of DEFAULT_ACTIVITY_TYPES) {
          if (!merged.some(t => t.id === defT.id)) {
            merged.push(defT);
          }
        }
        saveToStorage(STORAGE_KEYS.ACTIVITY_TYPES, merged);
      }
    } catch (e) {
      console.warn('ARM v2 activity type migration skipped', e);
    }
  }

  // 6. Opportunities: backfill domain='BD', scale legacy TWD demo amounts to USD if huge, add PRODUCT/OPS seeds
  const rawOpps = localStorage.getItem(STORAGE_KEYS.OPPORTUNITIES);
  if (rawOpps) {
    try {
      const opps: Opportunity[] = JSON.parse(rawOpps);
      const defOppMap = new Map(DEFAULT_OPPORTUNITIES.map(o => [o.id, o]));
      const updated = opps.map(o => {
        const next: Opportunity = { ...o, domain: o.domain || 'BD' };
        // Only rescale untouched seed opps if amount is clearly legacy TWD (>= 800,000)
        if (!IS_CLEAN_START && defOppMap.has(o.id) && o.amount >= 800000 && !o.domain) {
          const def = defOppMap.get(o.id)!;
          return { ...def };
        }
        return next;
      });
      if (!IS_CLEAN_START) {
        for (const defOpp of DEFAULT_OPPORTUNITIES) {
          if (defOpp.domain !== 'BD' && !updated.some(o => o.id === defOpp.id)) {
            updated.push(defOpp);
          }
        }
      }
      saveToStorage(STORAGE_KEYS.OPPORTUNITIES, updated);
    } catch (e) {
      console.warn('ARM v2 opportunity migration skipped', e);
    }
  }

  // 7. Activities: remap legacy type names to new ARM names
  const rawActs = localStorage.getItem(STORAGE_KEYS.ACTIVITIES);
  if (rawActs) {
    try {
      const acts: Activity[] = JSON.parse(rawActs);
      let changed = false;
      const mapped = acts.map(a => {
        const replacement = LEGACY_ACTIVITY_TYPE_MAP[a.type];
        if (replacement) {
          changed = true;
          return { ...a, type: replacement };
        }
        return a;
      });
      if (changed) saveToStorage(STORAGE_KEYS.ACTIVITIES, mapped);
    } catch (e) {
      console.warn('ARM v2 activity migration skipped', e);
    }
  }

  localStorage.setItem(STORAGE_KEYS.SCHEMA_VERSION, CURRENT_SCHEMA_VERSION);
};

export const initDB = (): void => {
  migrateToArmV2();
  getFromStorage(STORAGE_KEYS.ORGANIZATIONS, DEFAULT_ORGANIZATIONS);
  getFromStorage(STORAGE_KEYS.ROLE_CONFIGS, DEFAULT_ROLE_CONFIGS);
  
  // 檢測並自動升級緩存在 LocalStorage 中的舊角色數據 (SALES -> AM, MANAGER -> BU_HEAD)
  const rawUsers = localStorage.getItem(STORAGE_KEYS.USERS);
  if (rawUsers) {
    try {
      const parsed: any[] = JSON.parse(rawUsers);
      let changed = false;
      const migrated = parsed.map(u => {
        if (u.role === 'SALES') {
          u.role = 'AM';
          changed = true;
        }
        if (u.role === 'MANAGER') {
          u.role = 'BU_HEAD';
          changed = true;
        }
        if (u.name && u.name.includes('Sales')) {
          u.name = u.name.replace('Sales', 'AM');
          changed = true;
        }
        if (u.name && u.name.includes('Manager')) {
          u.name = u.name.replace('Manager', 'BU head');
          changed = true;
        }
        return u;
      });
      if (changed) {
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(migrated));
      }
    } catch (e) {
      console.warn('Failed to parse or migrate local storage users', e);
    }
  }

  // 自動遷移舊版 stages 加上 domain/outcome 欄位
  const rawStages = localStorage.getItem(STORAGE_KEYS.STAGES);
  let activeStagesForMigration: Stage[] = DEFAULT_STAGES;
  if (rawStages) {
    try {
      const parsed: Stage[] = JSON.parse(rawStages);
      const { stages: migrated, changed } = normalizeStages(parsed);
      activeStagesForMigration = migrated;
      if (changed) {
        localStorage.setItem(STORAGE_KEYS.STAGES, JSON.stringify(migrated));
      }
    } catch (e) {
      console.warn('Failed to migrate stages', e);
    }
  }

  const rawOpps = localStorage.getItem(STORAGE_KEYS.OPPORTUNITIES);
  if (rawOpps) {
    try {
      const parsedOpps: Opportunity[] = JSON.parse(rawOpps);
      const terminalStageIds = new Set(
        activeStagesForMigration
          .filter(s => (s.domain || 'BD') === 'BD' && (s.outcome === 'WON' || s.outcome === 'LOST'))
          .map(s => s.id)
      );
      let oppsChanged = false;
      const migratedOpps = parsedOpps.map(o => {
        if ((o.domain || 'BD') === 'BD' && terminalStageIds.has(o.stageId) && o.winProbability !== 100) {
          oppsChanged = true;
          return { ...o, winProbability: 100 };
        }
        return o;
      });
      if (oppsChanged) {
        localStorage.setItem(STORAGE_KEYS.OPPORTUNITIES, JSON.stringify(migratedOpps));
      }
    } catch (e) {
      console.warn('Failed to migrate terminal opportunities winProbability', e);
    }
  }

  getFromStorage(STORAGE_KEYS.USERS, DEFAULT_USERS);
  const storedUsersRaw = localStorage.getItem(STORAGE_KEYS.USERS);
  if (storedUsersRaw) {
    try {
      const parsedUsers: User[] = JSON.parse(storedUsersRaw);
      const defaultEmpMap = new Map(DEFAULT_USERS.map(u => [u.id, u.employeeId]));
      let usersChanged = false;
      const patchedUsers = parsedUsers.map(u => {
        const defEmp = defaultEmpMap.get(u.id);
        if (defEmp && u.employeeId === undefined) {
          usersChanged = true;
          return { ...u, employeeId: defEmp };
        }
        return u;
      });
      if (usersChanged) {
        localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(patchedUsers));
      }
    } catch (e) {
      console.warn('Failed to backfill user employeeId', e);
    }
  }

  getFromStorage(STORAGE_KEYS.COMPANIES, DEFAULT_COMPANIES);
  getFromStorage(STORAGE_KEYS.CONTACTS, DEFAULT_CONTACTS);
  getFromStorage(STORAGE_KEYS.STAGES, DEFAULT_STAGES);
  getFromStorage(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
  getFromStorage(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
  getFromStorage(STORAGE_KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
  getFromStorage(STORAGE_KEYS.PRODUCT_LINES, DEFAULT_PRODUCT_LINES);
  getFromStorage(STORAGE_KEYS.BUDGET_ITEMS, DEFAULT_BUDGET_ITEMS);
  getFromStorage(STORAGE_KEYS.SALES_TARGETS, []);
  getFromStorage(STORAGE_KEYS.PERIODIC_REPORTS, []);
};

// 取得使用者的自訂角色設定
export const getUserRoleConfig = (
  user: User | null | undefined,
  roleConfigs: RoleConfig[]
): RoleConfig | undefined => {
  if (!user) return undefined;
  if (user.customRoleId) {
    const found = roleConfigs.find(r => r.id === user.customRoleId);
    if (found) return found;
  }
  return (
    roleConfigs.find(r => r.code === user.role) ||
    roleConfigs.find(r => r.permissionLevel === user.role && r.isSystem)
  );
};

// 判斷使用者是否可進入指定領域 (ADMIN 永遠允許全部)
export const canUserAccessDomain = (
  user: User | null | undefined,
  domain: ArmDomain,
  roleConfigs: RoleConfig[]
): boolean => {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const rc = getUserRoleConfig(user, roleConfigs);
  if (!rc) return true;
  return rc.allowedDomains.includes(domain);
};

// 取得使用者允許進入的領域清單（依固定順序 BD / PRODUCT / OPS）
export const getUserAllowedDomains = (
  user: User | null | undefined,
  roleConfigs: RoleConfig[]
): ArmDomain[] => {
  if (!user) return [];
  const allDomains: ArmDomain[] = ['BD', 'PRODUCT', 'OPS'];
  if (user.role === 'ADMIN') return allDomains;
  const rc = getUserRoleConfig(user, roleConfigs);
  if (!rc) return allDomains;
  const allowed = allDomains.filter(d => rc.allowedDomains.includes(d));
  return allowed.length > 0 ? allowed : ['BD'];
};

// 正規化員工編號 ID（去空白、轉大寫）
export const normalizeEmployeeId = (raw?: string | null): string =>
  (raw || '').replace(/\s+/g, '').toUpperCase();

// 判斷使用者是否具備出差簽核權
export const canUserApproveTravel = (
  user: User | null | undefined,
  roleConfigs: RoleConfig[]
): boolean => {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const rc = getUserRoleConfig(user, roleConfigs);
  if (rc) return Boolean(rc.canApproveTravel);
  return user.role === 'BU_HEAD';
};

// 取得申請人之預設簽核主管清單（優先使用個人指定之 defaultApproverIds，未設定則依組織樹向上尋找單一主管）
export const resolveDefaultApprovers = (
  applicant: User,
  users: User[],
  orgs: Organization[],
  roleConfigs: RoleConfig[]
): User[] => {
  const approvers = users.filter(
    u => u.id !== applicant.id && canUserApproveTravel(u, roleConfigs)
  );
  if (approvers.length === 0) return [];

  if (applicant.defaultApproverIds && applicant.defaultApproverIds.length > 0) {
    const picked: User[] = [];
    const seen = new Set<string>();
    for (const id of applicant.defaultApproverIds) {
      if (seen.has(id)) continue;
      const found = approvers.find(u => u.id === id);
      if (found) {
        seen.add(id);
        picked.push(found);
      }
    }
    if (picked.length > 0) return picked;
  }

  const orgMap = new Map(orgs.map(o => [o.id, o]));
  let cursorOrgId = applicant.orgId;
  const visited = new Set<string>();
  while (cursorOrgId && !visited.has(cursorOrgId)) {
    visited.add(cursorOrgId);
    const buHeadInOrg = approvers.find(u => u.orgId === cursorOrgId && u.role === 'BU_HEAD');
    if (buHeadInOrg) return [buHeadInOrg];
    const anyApproverInOrg = approvers.find(u => u.orgId === cursorOrgId);
    if (anyApproverInOrg) return [anyApproverInOrg];
    cursorOrgId = orgMap.get(cursorOrgId)?.parentId ?? null;
  }

  const fallback =
    approvers.find(u => u.role === 'BU_HEAD') ||
    approvers.find(u => u.role === 'ADMIN') ||
    approvers[0] ||
    null;
  return fallback ? [fallback] : [];
};

// 取得申請人之單一預設簽核主管（相容舊呼叫端）
export const resolveDefaultApprover = (
  applicant: User,
  users: User[],
  orgs: Organization[],
  roleConfigs: RoleConfig[]
): User | null => {
  return resolveDefaultApprovers(applicant, users, orgs, roleConfigs)[0] || null;
};

// Slicer Filter 輔助函數：取得某組織自身及所有子組織 ID 列表（內建防循環 visited guard — B-3）
export const getSubOrgIds = (
  orgId: string,
  orgs: Organization[],
  visited: Set<string> = new Set()
): string[] => {
  if (visited.has(orgId)) return [];
  visited.add(orgId);
  let subIds = [orgId];
  const directChildren = orgs.filter(o => o.parentId === orgId).map(o => o.id);
  for (const childId of directChildren) {
    subIds = [...subIds, ...getSubOrgIds(childId, orgs, visited)];
  }
  return subIds;
};

// 取得某組織的所有後代 ID（不含自己），供設定頁防止循環父子指派 (B-3)
export const getDescendantOrgIds = (orgId: string, orgs: Organization[]): string[] => {
  return getSubOrgIds(orgId, orgs).filter(id => id !== orgId);
};

// 取得使用者所屬與兼管組織及其所有子組織 ID（去重）
export const getUserManagedOrgIds = (
  user: User | undefined,
  orgs: Organization[]
): string[] => {
  if (!user) return [];
  const roots: string[] = [];
  if (user.orgId) roots.push(user.orgId);
  if (user.secondaryOrgIds && user.secondaryOrgIds.length > 0) {
    roots.push(...user.secondaryOrgIds.filter(Boolean));
  }
  const allowed = new Set<string>();
  for (const rootId of roots) {
    for (const id of getSubOrgIds(rootId, orgs)) {
      allowed.add(id);
    }
  }
  return Array.from(allowed);
};

export const canUserEditOpportunity = (
  opp: Opportunity,
  user: User | null | undefined,
  orgs: Organization[],
  users?: User[]
): boolean => {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (opp.userId === user.id) return true;
  if (user.role === 'BU_HEAD') {
    const managed = getUserManagedOrgIds(user, orgs);
    if (managed.length === 0) return true;
    const ownerOrgId = users?.find(u => u.id === opp.userId)?.orgId ?? opp.orgId;
    return Boolean(ownerOrgId && managed.includes(ownerOrgId));
  }
  return false;
};

export const isUserCollaboratorOnly = (
  opp: Opportunity,
  user: User | null | undefined,
  orgs: Organization[],
  users?: User[]
): boolean => {
  if (!user) return false;
  if (canUserEditOpportunity(opp, user, orgs, users)) return false;
  return Boolean(opp.collaboratorUserIds?.includes(user.id));
};

export const canUserViewCommercialDetails = (
  opp: Opportunity,
  user: User | null | undefined,
  orgs: Organization[],
  users?: User[]
): boolean => {
  if (!user) return false;
  if (canUserEditOpportunity(opp, user, orgs, users)) return true;
  if (opp.collaboratorUserIds?.includes(user.id)) {
    return Boolean(opp.collaboratorShowCommercial);
  }
  return false;
};

// 取得目前使用者依 RBAC 權限可見的組織清單 (BU_HEAD 支援主部門 + 兼管部門樹)
export const getVisibleOrgsForUser = (
  orgs: Organization[],
  users: User[],
  role: UserRole,
  currentUserId: string
): Organization[] => {
  if (role === 'ADMIN') return orgs;
  if (role === 'BU_HEAD') {
    const me = users.find(u => u.id === currentUserId);
    const managed = getUserManagedOrgIds(me, orgs);
    if (managed.length > 0) {
      const allowed = new Set(managed);
      return orgs.filter(o => allowed.has(o.id));
    }
    return orgs;
  }
  return [];
};

// 取得特定組織下階所有人員（作為條件式 Sales Rep Slicer；無人則回傳空陣列）
export const getEligibleSalesReps = (
  orgs: Organization[],
  users: User[],
  role: UserRole,
  currentUserId: string,
  selectedOrgId?: string
): User[] => {
  if (role === 'AM') return [];
  let targetOrgIds: string[] = [];

  if (selectedOrgId) {
    targetOrgIds = getSubOrgIds(selectedOrgId, orgs);
  } else if (role === 'BU_HEAD') {
    const me = users.find(u => u.id === currentUserId);
    const managed = getUserManagedOrgIds(me, orgs);
    if (managed.length > 0) {
      targetOrgIds = managed;
    } else {
      targetOrgIds = orgs.map(o => o.id);
    }
  } else {
    // ADMIN 未選特定部門時，僅涵蓋已歸屬任一組織的人員
    targetOrgIds = orgs.map(o => o.id);
  }

  if (targetOrgIds.length === 0) return [];
  const orgSet = new Set(targetOrgIds);
  return users.filter(u => u.orgId !== null && orgSet.has(u.orgId));
};

// 取得商機建立日期（相容舊資料 fallback）
export const getOppCreatedDate = (opp: Opportunity): string => {
  if (opp.createdAt) return opp.createdAt;
  const schedDates = Object.values(opp.schedules || {}).filter(Boolean).sort();
  if (schedDates.length > 0) return schedDates[0];
  if (opp.expectedCloseDate) {
    const d = parseLocalCalendarDate(opp.expectedCloseDate);
    if (!Number.isNaN(d.getTime())) {
      d.setDate(d.getDate() - 30);
      return formatLocalDate(d);
    }
  }
  return getLocalTodayIso();
};

// 取得商機結案日期（若目前在 WON/LOST 階段）
export const getOppClosedDate = (opp: Opportunity, stages: Stage[]): string | null => {
  const st = stages.find(s => s.id === opp.stageId);
  if (!st || st.outcome === 'OPEN') return null;
  if (opp.closedAt) return opp.closedAt;
  if (opp.schedules?.[st.id]) return opp.schedules[st.id];
  if (opp.expectedCloseDate) return opp.expectedCloseDate;
  return getLocalTodayIso();
};

// 判斷商機是否落於月區間 [startMonth, endMonth]：
// 1. 該區間建立的 BD
// 2. 該區間內結案 (WON/LOST) 的 case
// 3. 該時間點結束時尚未進入 WON/LOST 的舊案
export const isOppInMonthRange = (
  opp: Opportunity,
  stages: Stage[],
  startMonth?: string,
  endMonth?: string
): boolean => {
  if (!startMonth && !endMonth) return true;
  const effStart = startMonth || '1970-01';
  const effEnd = endMonth || '2999-12';
  const rangeStart = `${effStart}-01`;
  // Compute last day of effEnd month
  const [ey, em] = effEnd.split('-').map(Number);
  const lastDay = new Date(ey, em, 0).getDate();
  const rangeEnd = `${effEnd}-${String(lastDay).padStart(2, '0')}`;

  const created = getOppCreatedDate(opp);
  const closed = getOppClosedDate(opp, stages);
  const st = stages.find(s => s.id === opp.stageId);
  const isOpen = !st || st.outcome === 'OPEN';

  // (1) Created within [rangeStart, rangeEnd]
  if (created >= rangeStart && created <= rangeEnd) return true;
  // (2) Closed within [rangeStart, rangeEnd]
  if (closed && closed >= rangeStart && closed <= rangeEnd) return true;
  // (3) Created on/before rangeEnd and still OPEN at rangeEnd (either still OPEN now or closed AFTER rangeEnd)
  if (created <= rangeEnd && (isOpen || (closed !== null && closed > rangeEnd))) return true;

  return false;
};

// 判斷活動是否落於月區間 [startMonth, endMonth]
export const isActivityInMonthRange = (
  act: Activity,
  startMonth?: string,
  endMonth?: string
): boolean => {
  if (!startMonth && !endMonth) return true;
  const ym = (act.dueDate || '').slice(0, 7);
  if (!ym) return true;
  if (startMonth && ym < startMonth) return false;
  if (endMonth && ym > endMonth) return false;
  return true;
};

// 篩選商機的核心純函數 (支援 AM/BU_HEAD RBAC、組織樹、Sales Rep、客戶、月區間)
const applyOppFilters = (
  opps: Opportunity[],
  orgs: Organization[],
  users: User[],
  stages: Stage[],
  role: UserRole,
  userId: string,
  filters?: QueryFilters
): Opportunity[] => {
  let result = [...opps];
  const includeCollabs = Boolean(filters?.includeCollaborations);

  // RBAC 預過濾：
  // 1) AM 只能看自己負責的商機（開啟 includeCollaborations 時另含協作支援案件）
  if (role === 'AM') {
    result = result.filter(
      o =>
        o.userId === userId ||
        (includeCollabs && Boolean(o.collaboratorUserIds?.includes(userId)))
    );
  } else if (role === 'BU_HEAD') {
    // 2) BU_HEAD 僅能看主部門 + 兼管部門與其子組織的人員商機（開啟 includeCollaborations 時另含協作支援案件）
    const me = users.find(u => u.id === userId);
    const managed = getUserManagedOrgIds(me, orgs);
    if (managed.length > 0) {
      const allowedOrgs = new Set(managed);
      const allowedUserIds = new Set(
        users.filter(u => u.orgId && allowedOrgs.has(u.orgId)).map(u => u.id)
      );
      allowedUserIds.add(userId);
      result = result.filter(
        o =>
          allowedUserIds.has(o.userId) ||
          (includeCollabs && Boolean(o.collaboratorUserIds?.includes(userId)))
      );
    }
  }

  if (!filters) return result;

  // 領域過濾（未指定 domain 欄位之舊資料預設為 'BD'）
  if (filters.domain) {
    result = result.filter(o => (o.domain || 'BD') === filters.domain);
  }

  // 客戶 Slicer 過濾
  if (filters.companyId) {
    result = result.filter(o => o.companyId === filters.companyId);
  }

  // 組織 Slicer 過濾
  if (filters.orgId && role !== 'AM') {
    const targetOrgIds = getSubOrgIds(filters.orgId, orgs);
    const userIdsInOrgs = users
      .filter(u => u.orgId && targetOrgIds.includes(u.orgId))
      .map(u => u.id);
    result = result.filter(o => userIdsInOrgs.includes(o.userId));
  }

  // Sales Rep Slicer 過濾
  if (filters.userId && role !== 'AM') {
    result = result.filter(o => o.userId === filters.userId);
  }

  // 月區間 Slicer 過濾
  if (filters.startMonth || filters.endMonth) {
    result = result.filter(o =>
      isOppInMonthRange(o, stages, filters.startMonth, filters.endMonth)
    );
  }

  return result;
};

const filterLocalOpps = (
  opps: Opportunity[],
  role: UserRole,
  userId: string,
  filters?: QueryFilters
): Opportunity[] => {
  const orgs = getFromStorage<Organization[]>(STORAGE_KEYS.ORGANIZATIONS, DEFAULT_ORGANIZATIONS);
  const users = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
  const stages = getFromStorage<Stage[]>(STORAGE_KEYS.STAGES, DEFAULT_STAGES);
  return applyOppFilters(opps, orgs, users, stages, role, userId, filters);
};

// DB API 實作
export const db = {
  setSessionUser: (user: User | null): void => {
    setFirestoreSessionUser(user);
  },

  resolveAuthorizedUser: async (
    email: string,
    authUid: string,
    photoURL?: string | null
  ): Promise<User | null> => {
    if (USE_FIREBASE_CRM_DB) {
      return firestoreAdapter.resolveAuthorizedUser(email, authUid, photoURL);
    }
    initDB();
    const users = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const normalized = email.trim().toLowerCase();
    return users.find(u => u.email.trim().toLowerCase() === normalized) || null;
  },

  bootstrapCleanStartIfEmpty: async (): Promise<void> => {
    if (USE_FIREBASE_CRM_DB) {
      await firestoreAdapter.bootstrapCleanStartIfEmpty(DEFAULT_STAGES, DEFAULT_ACTIVITY_TYPES);
      return;
    }
    initDB();
  },

  // Organizations (樹狀結構 CRUD)
  getOrganizations: async (): Promise<Organization[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getOrganizations();
    initDB();
    return getFromStorage<Organization[]>(STORAGE_KEYS.ORGANIZATIONS, DEFAULT_ORGANIZATIONS);
  },
  saveOrganization: async (org: Organization): Promise<Organization> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveOrganization(org);
    const list = getFromStorage<Organization[]>(STORAGE_KEYS.ORGANIZATIONS, DEFAULT_ORGANIZATIONS);
    // 防循環父子保護 (修復 B-3)
    if (org.parentId) {
      if (org.parentId === org.id) {
        throw new Error('不可將組織的父部門設為自己');
      }
      const descendants = getDescendantOrgIds(org.id, list);
      if (descendants.includes(org.parentId)) {
        throw new Error('不可將組織的父部門設為其下層子部門（會造成循環架構）');
      }
    }
    const idx = list.findIndex(o => o.id === org.id);
    if (idx >= 0) {
      list[idx] = org;
    } else {
      list.push(org);
    }
    saveToStorage(STORAGE_KEYS.ORGANIZATIONS, list);
    return org;
  },
  deleteOrganization: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteOrganization(id);
    const list = getFromStorage<Organization[]>(STORAGE_KEYS.ORGANIZATIONS, DEFAULT_ORGANIZATIONS);
    const updated = list
      .map(o => (o.parentId === id ? { ...o, parentId: null } : o))
      .filter(o => o.id !== id);
    saveToStorage(STORAGE_KEYS.ORGANIZATIONS, updated);

    // 把屬於該組織的使用者的 orgId 清空，並從 secondaryOrgIds 移除，同步其名下商機 orgId (修復 B-5)
    const users = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const affectedUserIds = new Set(users.filter(u => u.orgId === id).map(u => u.id));
    const updatedUsers = users.map(u => {
      const nextSecondary = u.secondaryOrgIds?.filter(sid => sid !== id);
      return {
        ...u,
        orgId: u.orgId === id ? null : u.orgId,
        secondaryOrgIds:
          u.secondaryOrgIds !== undefined
            ? nextSecondary && nextSecondary.length > 0
              ? nextSecondary
              : undefined
            : undefined,
      };
    });
    saveToStorage(STORAGE_KEYS.USERS, updatedUsers);

    if (affectedUserIds.size > 0) {
      const opps = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
      const syncedOpps = opps.map(o =>
        affectedUserIds.has(o.userId) ? { ...o, orgId: null } : o
      );
      saveToStorage(STORAGE_KEYS.OPPORTUNITIES, syncedOpps);
      notifyUsersChanged();
    }

    return true;
  },

  // Users (CRUD)
  getUsers: async (): Promise<User[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getUsers();
    initDB();
    return getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
  },
  saveUser: async (user: User): Promise<User> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveUser(user);
    const list = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const normalizedEmpId = normalizeEmployeeId(user.employeeId);
    if (normalizedEmpId) {
      const dupEmp = list.find(
        u => u.id !== user.id && normalizeEmployeeId(u.employeeId) === normalizedEmpId
      );
      if (dupEmp) {
        throw new Error(`員工編號「${normalizedEmpId}」已指派給其他人員（${dupEmp.name}），不可重複`);
      }
    }
    const normalizedUser: User = {
      ...user,
      employeeId: normalizedEmpId || undefined,
    };
    const idx = list.findIndex(u => u.id === normalizedUser.id);
    if (idx >= 0) {
      list[idx] = normalizedUser;
    } else {
      list.push(normalizedUser);
    }
    saveToStorage(STORAGE_KEYS.USERS, list);

    // 同步該人員所有名下商機的 orgId，避免人員調動部門後殘留過期組織 (修復 B-5)
    const opps = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    let oppsChanged = false;
    const syncedOpps = opps.map(o => {
      if (o.userId === normalizedUser.id && o.orgId !== normalizedUser.orgId) {
        oppsChanged = true;
        return { ...o, orgId: normalizedUser.orgId };
      }
      return o;
    });
    if (oppsChanged) {
      saveToStorage(STORAGE_KEYS.OPPORTUNITIES, syncedOpps);
    }

    // 即時通知 AuthContext 刷新角色切換器 (修復 B-1)
    notifyUsersChanged();
    return normalizedUser;
  },
  deleteUser: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteUser(id);
    const list = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const target = list.find(u => u.id === id);
    if (!target) return false;

    // 防止刪除最後一位系統管理員
    if (target.role === 'ADMIN' && list.filter(u => u.role === 'ADMIN').length <= 1) {
      throw new Error('系統至少必須保留一位 ADMIN 管理員帳號');
    }

    // 防止刪除仍有負責商機的人員（避免孤兒商機 — 修復 B-5）
    const opps = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    const ownedCount = opps.filter(o => o.userId === id).length;
    if (ownedCount > 0) {
      throw new Error(`此人員目前仍負責 ${ownedCount} 筆商機，請先將商機轉交其他業務後再刪除`);
    }

    const filtered = list.filter(u => u.id !== id);
    saveToStorage(STORAGE_KEYS.USERS, filtered);
    notifyUsersChanged();
    return true;
  },

  // Companies (CRUD)
  getCompanies: async (): Promise<Company[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getCompanies();
    initDB();
    return getFromStorage<Company[]>(STORAGE_KEYS.COMPANIES, DEFAULT_COMPANIES);
  },
  saveCompany: async (comp: Company): Promise<Company> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveCompany(comp);
    const list = getFromStorage<Company[]>(STORAGE_KEYS.COMPANIES, DEFAULT_COMPANIES);
    const idx = list.findIndex(c => c.id === comp.id);
    if (idx >= 0) {
      list[idx] = comp;
    } else {
      list.push(comp);
    }
    saveToStorage(STORAGE_KEYS.COMPANIES, list);
    return comp;
  },
  deleteCompany: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteCompany(id);
    const list = getFromStorage<Company[]>(STORAGE_KEYS.COMPANIES, DEFAULT_COMPANIES);
    const filtered = list.filter(c => c.id !== id);
    saveToStorage(STORAGE_KEYS.COMPANIES, filtered);

    const contacts = getFromStorage<Contact[]>(STORAGE_KEYS.CONTACTS, DEFAULT_CONTACTS);
    saveToStorage(STORAGE_KEYS.CONTACTS, contacts.filter(c => c.companyId !== id));

    const opps = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    saveToStorage(STORAGE_KEYS.OPPORTUNITIES, opps.filter(o => o.companyId !== id));

    return true;
  },

  // Contacts (CRUD)
  getContacts: async (companyId?: string): Promise<Contact[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getContacts(companyId);
    initDB();
    const list = getFromStorage<Contact[]>(STORAGE_KEYS.CONTACTS, DEFAULT_CONTACTS);
    if (companyId) {
      return list.filter(c => c.companyId === companyId);
    }
    return list;
  },
  saveContact: async (contact: Contact): Promise<Contact> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveContact(contact);
    const list = getFromStorage<Contact[]>(STORAGE_KEYS.CONTACTS, DEFAULT_CONTACTS);
    const idx = list.findIndex(c => c.id === contact.id);
    if (idx >= 0) {
      list[idx] = contact;
    } else {
      list.push(contact);
    }
    saveToStorage(STORAGE_KEYS.CONTACTS, list);
    return contact;
  },
  deleteContact: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteContact(id);
    const list = getFromStorage<Contact[]>(STORAGE_KEYS.CONTACTS, DEFAULT_CONTACTS);
    const filtered = list.filter(c => c.id !== id);
    saveToStorage(STORAGE_KEYS.CONTACTS, filtered);
    return true;
  },

  // Role Configs (Custom Job Roles & Domain Access CRUD)
  getRoleConfigs: async (): Promise<RoleConfig[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getRoleConfigs(DEFAULT_ROLE_CONFIGS);
    initDB();
    return getFromStorage<RoleConfig[]>(STORAGE_KEYS.ROLE_CONFIGS, DEFAULT_ROLE_CONFIGS);
  },
  saveRoleConfig: async (roleCfg: RoleConfig): Promise<RoleConfig> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveRoleConfig(roleCfg);
    const list = getFromStorage<RoleConfig[]>(STORAGE_KEYS.ROLE_CONFIGS, DEFAULT_ROLE_CONFIGS);
    const idx = list.findIndex(r => r.id === roleCfg.id);
    if (idx >= 0) list[idx] = roleCfg;
    else list.push(roleCfg);
    saveToStorage(STORAGE_KEYS.ROLE_CONFIGS, list);
    notifyUsersChanged();
    return roleCfg;
  },
  deleteRoleConfig: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteRoleConfig(id);
    const list = getFromStorage<RoleConfig[]>(STORAGE_KEYS.ROLE_CONFIGS, DEFAULT_ROLE_CONFIGS);
    const target = list.find(r => r.id === id);
    if (!target) return false;
    if (target.isSystem) {
      throw new Error('系統內建核心角色不可刪除');
    }
    const users = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const inUse = users.filter(u => u.customRoleId === id).length;
    if (inUse > 0) {
      throw new Error(`此角色目前仍有 ${inUse} 位人員使用中，請先調整人員角色後再刪除`);
    }
    saveToStorage(STORAGE_KEYS.ROLE_CONFIGS, list.filter(r => r.id !== id));
    notifyUsersChanged();
    return true;
  },

  // Periodic Weekly / Monthly Reports (BD Personal Reports)
  getPeriodicReports: async (userId?: string): Promise<PeriodicReport[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getPeriodicReports(userId);
    initDB();
    const list = getFromStorage<PeriodicReport[]>(STORAGE_KEYS.PERIODIC_REPORTS, []);
    const filtered = userId ? list.filter(r => r.userId === userId) : list;
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  savePeriodicReport: async (report: PeriodicReport): Promise<PeriodicReport> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.savePeriodicReport(report);
    const list = getFromStorage<PeriodicReport[]>(STORAGE_KEYS.PERIODIC_REPORTS, []);
    const idx = list.findIndex(r => r.id === report.id);
    if (idx >= 0) list[idx] = report;
    else list.push(report);
    saveToStorage(STORAGE_KEYS.PERIODIC_REPORTS, list);
    return report;
  },
  deletePeriodicReport: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deletePeriodicReport(id);
    const list = getFromStorage<PeriodicReport[]>(STORAGE_KEYS.PERIODIC_REPORTS, []);
    saveToStorage(STORAGE_KEYS.PERIODIC_REPORTS, list.filter(r => r.id !== id));
    return true;
  },

  // Stages (Multi-domain CRUD; BD enforces WON/LOST lock & 1-99% probability)
  getStages: async (onlyActive = false, domain?: ArmDomain): Promise<Stage[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getStages(onlyActive, domain);
    initDB();
    let list = getFromStorage<Stage[]>(STORAGE_KEYS.STAGES, DEFAULT_STAGES);
    if (domain) {
      list = list.filter(s => (s.domain || 'BD') === domain);
    }
    if (onlyActive) {
      list = list.filter(s => s.isActive);
    }
    return list.sort((a, b) => a.displayOrder - b.displayOrder);
  },
  saveStage: async (stage: Stage): Promise<Stage> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveStage(stage);
    const list = getFromStorage<Stage[]>(STORAGE_KEYS.STAGES, DEFAULT_STAGES);
    const existing = list.find(s => s.id === stage.id);
    const domain: ArmDomain = existing?.domain || stage.domain || 'BD';
    const isBD = domain === 'BD';
    const outcome: StageOutcome = isBD ? (existing?.outcome || stage.outcome || 'OPEN') : 'OPEN';

    // 僅 BD 領域強制鎖定 WON / LOST 的贏率 (100%) 與啟用狀態
    const enforced: Stage = {
      ...stage,
      domain,
      outcome,
      defaultWinProbability: isBD
        ? outcome === 'WON' || outcome === 'LOST'
          ? 100
          : Math.max(1, Math.min(99, stage.defaultWinProbability))
        : 0,
      isActive: isBD && (outcome === 'WON' || outcome === 'LOST') ? true : stage.isActive,
    };

    const sameDomain = list.filter(s => (s.domain || 'BD') === domain);
    if (!enforced.isActive) {
      const otherActive = sameDomain.filter(
        s => s.id !== enforced.id && s.isActive && (!isBD || s.outcome === 'OPEN')
      );
      if (otherActive.length === 0) {
        throw new Error(
          isBD
            ? '商機開發管線至少必須保留 1 個啟用的進行中階段'
            : '此領域至少必須保留 1 個啟用的階段'
        );
      }
    }

    const idx = list.findIndex(s => s.id === enforced.id);
    if (idx >= 0) {
      list[idx] = enforced;
    } else {
      list.push(enforced);
    }
    saveToStorage(STORAGE_KEYS.STAGES, list);
    return enforced;
  },
  saveStages: async (stages: Stage[]): Promise<Stage[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveStages(stages);
    saveToStorage(STORAGE_KEYS.STAGES, stages);
    return stages;
  },
  deleteStage: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteStage(id);
    const list = getFromStorage<Stage[]>(STORAGE_KEYS.STAGES, DEFAULT_STAGES);
    const target = list.find(s => s.id === id);
    if (!target) return false;

    const domain: ArmDomain = target.domain || 'BD';
    const isBD = domain === 'BD';

    if (isBD && (target.outcome === 'WON' || target.outcome === 'LOST')) {
      throw new Error('Case Awarded 與 Case Lost 為商機開發必要結案階段，不可刪除');
    }

    const sameDomain = list.filter(s => (s.domain || 'BD') === domain);
    const remainingActive = sameDomain.filter(
      s => s.id !== id && s.isActive && (!isBD || s.outcome === 'OPEN')
    );
    if (remainingActive.length === 0) {
      throw new Error(
        isBD
          ? '商機開發管線至少必須保留 1 個進行中階段'
          : '此領域至少必須保留 1 個啟用的階段'
      );
    }

    const opps = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    const inUse = opps.filter(o => o.stageId === id).length;
    if (inUse > 0) {
      throw new Error(`此階段目前仍有 ${inUse} 筆案件，請先移動後再刪除`);
    }

    const filtered = list.filter(s => s.id !== id);
    saveToStorage(STORAGE_KEYS.STAGES, filtered);
    return true;
  },

  // Activity Types (Multi-domain CRUD)
  getActivityTypes: async (domain?: ArmDomain): Promise<ActivityTypeConfig[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getActivityTypes(domain);
    initDB();
    const list = getFromStorage<ActivityTypeConfig[]>(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
    const filtered = domain ? list.filter(t => (t.domain || 'BD') === domain) : list;
    return sortActivityTypes(filtered);
  },
  saveActivityType: async (type: ActivityTypeConfig): Promise<ActivityTypeConfig> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveActivityType(type);
    const list = getFromStorage<ActivityTypeConfig[]>(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
    const idx = list.findIndex(t => t.id === type.id);
    if (idx >= 0) {
      list[idx] = type;
    } else {
      list.push(type);
    }
    saveToStorage(STORAGE_KEYS.ACTIVITY_TYPES, list);
    return type;
  },
  saveActivityTypesOrder: async (items: ActivityTypeConfig[]): Promise<ActivityTypeConfig[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveActivityTypesOrder(items);
    if (items.length === 0) return [];
    const list = getFromStorage<ActivityTypeConfig[]>(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
    const updatedById = new Map(items.map(t => [t.id, t]));
    const nextList = list.map(t => updatedById.get(t.id) || t);
    for (const item of items) {
      if (!nextList.some(t => t.id === item.id)) {
        nextList.push(item);
      }
    }
    saveToStorage(STORAGE_KEYS.ACTIVITY_TYPES, nextList);
    return items;
  },
  deleteActivityType: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteActivityType(id);
    const list = getFromStorage<ActivityTypeConfig[]>(STORAGE_KEYS.ACTIVITY_TYPES, DEFAULT_ACTIVITY_TYPES);
    const filtered = list.filter(t => t.id !== id);
    saveToStorage(STORAGE_KEYS.ACTIVITY_TYPES, filtered);
    return true;
  },

  // Opportunities (CRUD with RBAC & Slicers)
  getOpportunities: async (
    role: UserRole,
    userId: string,
    filters?: QueryFilters
  ): Promise<Opportunity[]> => {
    if (USE_FIREBASE_CRM_DB) {
      const [opps, orgs, users, stages] = await Promise.all([
        firestoreAdapter.getRawOpportunities(Boolean(filters?.includeCollaborations)),
        firestoreAdapter.getOrganizations(),
        firestoreAdapter.getUsers(),
        firestoreAdapter.getStages(false, filters?.domain),
      ]);
      return applyOppFilters(opps, orgs, users, stages, role, userId, filters);
    }
    initDB();
    const list = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    return filterLocalOpps(list, role, userId, filters);
  },
  getOpportunityById: async (id: string): Promise<Opportunity | undefined> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getOpportunityById(id);
    initDB();
    const list = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    return list.find(o => o.id === id);
  },
  lookupOpportunityByExactTitle: async (
    rawTitle: string
  ): Promise<OpportunityTitleIndexEntry | null> => {
    if (USE_FIREBASE_CRM_DB) {
      return firestoreAdapter.lookupOpportunityByExactTitle(rawTitle);
    }
    initDB();
    const normalized = normalizeOpportunityTitle(rawTitle);
    if (!normalized) return null;
    const list = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    const match = list.find(o => normalizeOpportunityTitle(o.title) === normalized);
    if (!match) return null;
    const titleHash = await hashOpportunityTitle(rawTitle);
    return {
      titleHash,
      opportunityId: match.id,
      title: match.title,
      domain: match.domain || 'BD',
      companyId: match.companyId || '',
      ownerUserId: match.userId,
    };
  },
  saveOpportunity: async (opp: Opportunity): Promise<Opportunity> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveOpportunity(opp);
    const list = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    const users = getFromStorage<User[]>(STORAGE_KEYS.USERS, DEFAULT_USERS);
    const domain: ArmDomain = opp.domain || 'BD';
    const isBD = domain === 'BD';
    const stages = getFromStorage<Stage[]>(STORAGE_KEYS.STAGES, DEFAULT_STAGES)
      .filter(s => s.isActive && (s.domain || 'BD') === domain)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    const existing = list.find(o => o.id === opp.id);
    opp.domain = domain;
    opp.title = (opp.title || '').trim();

    const normalizedTitle = normalizeOpportunityTitle(opp.title);
    if (!normalizedTitle) {
      throw new Error('請輸入有效的商機／專案名稱');
    }
    const duplicate = list.find(
      o => o.id !== opp.id && normalizeOpportunityTitle(o.title) === normalizedTitle
    );
    if (duplicate) {
      throw new Error(
        `已有重複或高度相似的商機／專案名稱：「${duplicate.title}」，請加上區隔字樣（例如客戶名、數量或期別）`
      );
    }

    opp.collaboratorUserIds = sanitizeCollaboratorUserIds(opp.collaboratorUserIds, opp.userId);
    opp.collaboratorShowCommercial = Boolean(opp.collaboratorShowCommercial);

    // 1. 僅 BD 自動計算 Monthly Deal Revenue (USD)；非 BD 歸零
    if (isBD) {
      opp.amount = (opp.monthlyQuantity || 0) * (opp.unitPrice || 0);
    } else {
      opp.amount = 0;
      opp.monthlyQuantity = 0;
      opp.unitPrice = 0;
      opp.winProbability = 0;
    }

    // 2. 自動關聯負責人的 orgId
    const amUser = users.find(u => u.id === opp.userId);
    opp.orgId = amUser ? amUser.orgId : null;

    // 3. 新增時，若未指定階段，預設設為該領域第一個階段
    if (!opp.stageId && stages.length > 0) {
      const firstStage = isBD ? stages.find(s => s.outcome === 'OPEN') || stages[0] : stages[0];
      opp.stageId = firstStage.id;
      opp.winProbability = isBD ? firstStage.defaultWinProbability : 0;
    }

    // 4. 自動記錄 createdAt / closedAt
    const todayStr = getLocalTodayIso();
    if (!opp.createdAt) {
      opp.createdAt = existing?.createdAt || todayStr;
    }
    const targetStage = stages.find(s => s.id === opp.stageId);
    if (isBD && (targetStage?.outcome === 'WON' || targetStage?.outcome === 'LOST')) {
      opp.winProbability = 100;
      if (!opp.closedAt || (existing && existing.stageId !== opp.stageId)) {
        opp.closedAt = existing?.stageId === opp.stageId && existing.closedAt ? existing.closedAt : todayStr;
      }
    } else {
      opp.closedAt = undefined;
    }

    const idx = list.findIndex(o => o.id === opp.id);
    if (idx >= 0) {
      list[idx] = opp;
    } else {
      list.push(opp);
    }
    saveToStorage(STORAGE_KEYS.OPPORTUNITIES, list);
    return opp;
  },
  deleteOpportunity: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteOpportunity(id);
    const list = getFromStorage<Opportunity[]>(STORAGE_KEYS.OPPORTUNITIES, DEFAULT_OPPORTUNITIES);
    const filtered = list.filter(o => o.id !== id);
    saveToStorage(STORAGE_KEYS.OPPORTUNITIES, filtered);

    const acts = getFromStorage<Activity[]>(STORAGE_KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
    saveToStorage(STORAGE_KEYS.ACTIVITIES, acts.filter(a => a.opportunityId !== id));
    return true;
  },

  // Activities & Tasks (With Slicers)
  getActivities: async (opportunityId?: string): Promise<Activity[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getActivities(opportunityId);
    initDB();
    const list = getFromStorage<Activity[]>(STORAGE_KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
    if (opportunityId) {
      return list.filter(a => a.opportunityId === opportunityId);
    }
    return list;
  },
  getPendingTasks: async (
    userId: string,
    role: UserRole,
    filters?: QueryFilters
  ): Promise<Activity[]> => {
    const [opps, list] = await Promise.all([
      db.getOpportunities(role, userId, filters),
      db.getActivities(),
    ]);
    const filteredOppIds = new Set(opps.map(o => o.id));
    const tasks = list.filter(
      a =>
        a.isCompleted === false &&
        filteredOppIds.has(a.opportunityId) &&
        isActivityInMonthRange(a, filters?.startMonth, filters?.endMonth)
    );
    return tasks.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  },
  saveActivity: async (act: Activity): Promise<Activity> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveActivity(act);
    const list = getFromStorage<Activity[]>(STORAGE_KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
    const idx = list.findIndex(a => a.id === act.id);
    if (idx >= 0) {
      list[idx] = act;
    } else {
      list.push(act);
    }
    saveToStorage(STORAGE_KEYS.ACTIVITIES, list);
    return act;
  },
  deleteActivity: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteActivity(id);
    const list = getFromStorage<Activity[]>(STORAGE_KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
    const filtered = list.filter(a => a.id !== id);
    saveToStorage(STORAGE_KEYS.ACTIVITIES, filtered);
    return true;
  },

  // Analytics Funnel Data (Locked strictly to BD domain)
  getAnalyticsFunnel: async (
    role: UserRole,
    userId: string,
    filters?: QueryFilters
  ): Promise<{ stageName: string; amount: number; count: number }[]> => {
    const [opps, stages] = await Promise.all([
      db.getOpportunities(role, userId, { ...filters, domain: 'BD' }),
      db.getStages(true, 'BD'),
    ]);

    return stages.map(stage => {
      const stageOpps = opps.filter(o => o.stageId === stage.id);
      const totalAmount = stageOpps.reduce((sum, o) => sum + Number(o.amount), 0);
      return {
        stageName: stage.name,
        amount: totalAmount,
        count: stageOpps.length,
      };
    });
  },

  // Analytics KPI (Redesigned KPI Suite using explicit Stage.outcome + month range!)
  getAnalyticsKPI: async (
    role: UserRole,
    userId: string,
    filters?: QueryFilters
  ): Promise<{
    totalPotentialAmount: number;
    expectedRevenue: number;
    bdProgressRate: number;
    openCount: number;
    wonCount: number;
    lostCount: number;
    totalOpportunitiesCount: number;
    wonAmount: number;
    lostAmount: number;
    wonRate: number;
    lostRate: number;
    closedWinRate: number;
    activityCompletionRate: number;
    completedActivitiesCount: number;
    totalActivitiesCount: number;
    taskCompletionRate: number;
    funnelConversion: number;
  }> => {
    const [opps, allActivities, stages] = await Promise.all([
      db.getOpportunities(role, userId, { ...filters, domain: 'BD' }),
      db.getActivities(),
      db.getStages(false, 'BD'),
    ]);
    const oppIds = new Set(opps.map(o => o.id));

    const stageMap = new Map(stages.map(s => [s.id, s]));
    const getOutcome = (stageId: string): StageOutcome => stageMap.get(stageId)?.outcome || 'OPEN';

    // 區間內的關聯活動
    const filteredActivities = allActivities.filter(
      a =>
        oppIds.has(a.opportunityId) &&
        isActivityInMonthRange(a, filters?.startMonth, filters?.endMonth)
    );

    const openOpps = opps.filter(o => getOutcome(o.stageId) === 'OPEN');
    const wonOpps = opps.filter(o => getOutcome(o.stageId) === 'WON');
    const lostOpps = opps.filter(o => getOutcome(o.stageId) === 'LOST');

    // 全部潛在商機金額（不含 BD Lost）
    const nonLostOpps = opps.filter(o => getOutcome(o.stageId) !== 'LOST');
    const totalPotentialAmount = nonLostOpps.reduce((sum, o) => sum + o.amount, 0);

    // 加權金額（不含 BD Lost）
    const expectedRevenue = nonLostOpps.reduce(
      (sum, o) => sum + o.amount * (o.winProbability / 100),
      0
    );

    // BD Progress % = 加權金額 / 全部潛在商機金額 (不含 BD Lost)
    const bdProgressRate =
      totalPotentialAmount > 0 ? (expectedRevenue / totalPotentialAmount) * 100 : 0;

    const wonAmount = wonOpps.reduce((sum, o) => sum + o.amount, 0);
    const lostAmount = lostOpps.reduce((sum, o) => sum + o.amount, 0);

    // BD Won % = BD Won count / total BD count; BD Lost % = BD Lost count / total BD count
    const wonRate = opps.length > 0 ? (wonOpps.length / opps.length) * 100 : 0;
    const lostRate = opps.length > 0 ? (lostOpps.length / opps.length) * 100 : 0;
    const closedTotal = wonOpps.length + lostOpps.length;
    const closedWinRate = closedTotal > 0 ? (wonOpps.length / closedTotal) * 100 : 0;

    // 活動完成率
    const completedActs = filteredActivities.filter(a => a.isCompleted);
    const activityCompletionRate =
      filteredActivities.length > 0 ? (completedActs.length / filteredActivities.length) * 100 : 0;

    return {
      totalPotentialAmount,
      expectedRevenue,
      bdProgressRate,
      openCount: openOpps.length,
      wonCount: wonOpps.length,
      lostCount: lostOpps.length,
      totalOpportunitiesCount: opps.length,
      wonAmount,
      lostAmount,
      wonRate,
      lostRate,
      closedWinRate,
      activityCompletionRate,
      completedActivitiesCount: completedActs.length,
      totalActivitiesCount: filteredActivities.length,
      taskCompletionRate: activityCompletionRate,
      funnelConversion: wonRate,
    };
  },

  // Sales Targets (Monthly Goals for Management Metrics)
  getSalesTargets: async (): Promise<SalesTarget[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getSalesTargets();
    initDB();
    return getFromStorage<SalesTarget[]>(STORAGE_KEYS.SALES_TARGETS, []);
  },
  saveSalesTarget: async (target: SalesTarget): Promise<SalesTarget> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveSalesTarget(target);
    const list = getFromStorage<SalesTarget[]>(STORAGE_KEYS.SALES_TARGETS, []);
    const idx = list.findIndex(t => t.month === target.month);
    if (idx >= 0) {
      list[idx] = target;
    } else {
      list.push(target);
    }
    saveToStorage(STORAGE_KEYS.SALES_TARGETS, list);
    return target;
  },

  // Product Lines APIs
  getProductLines: async (): Promise<ProductLine[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getProductLines();
    initDB();
    return getFromStorage<ProductLine[]>(STORAGE_KEYS.PRODUCT_LINES, DEFAULT_PRODUCT_LINES);
  },
  saveProductLine: async (item: ProductLine): Promise<ProductLine> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveProductLine(item);
    const list = getFromStorage<ProductLine[]>(STORAGE_KEYS.PRODUCT_LINES, DEFAULT_PRODUCT_LINES);
    const idx = list.findIndex(p => p.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    saveToStorage(STORAGE_KEYS.PRODUCT_LINES, list);
    return item;
  },
  deleteProductLine: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteProductLine(id);
    const list = getFromStorage<ProductLine[]>(STORAGE_KEYS.PRODUCT_LINES, DEFAULT_PRODUCT_LINES);
    const filtered = list.filter(p => p.id !== id);
    saveToStorage(STORAGE_KEYS.PRODUCT_LINES, filtered);
    return true;
  },

  // Budget Items Config APIs
  getBudgetItems: async (): Promise<BudgetItemConfig[]> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.getBudgetItems();
    initDB();
    return getFromStorage<BudgetItemConfig[]>(STORAGE_KEYS.BUDGET_ITEMS, DEFAULT_BUDGET_ITEMS);
  },
  saveBudgetItem: async (item: BudgetItemConfig): Promise<BudgetItemConfig> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.saveBudgetItem(item);
    const list = getFromStorage<BudgetItemConfig[]>(STORAGE_KEYS.BUDGET_ITEMS, DEFAULT_BUDGET_ITEMS);
    const idx = list.findIndex(b => b.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    saveToStorage(STORAGE_KEYS.BUDGET_ITEMS, list);
    return item;
  },
  deleteBudgetItem: async (id: string): Promise<boolean> => {
    if (USE_FIREBASE_CRM_DB) return firestoreAdapter.deleteBudgetItem(id);
    const list = getFromStorage<BudgetItemConfig[]>(STORAGE_KEYS.BUDGET_ITEMS, DEFAULT_BUDGET_ITEMS);
    const filtered = list.filter(b => b.id !== id);
    saveToStorage(STORAGE_KEYS.BUDGET_ITEMS, filtered);
    return true;
  },
};
