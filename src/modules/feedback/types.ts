// Sandbox-only User Feedback Types & Metadata
import type { UserRole } from '../../services/db';

export type FeedbackCategory = 'bug' | 'improvement' | 'feature' | 'ux' | 'other';

export type FeedbackModuleId =
  | 'travel'
  | 'travelBriefing'
  | 'pipeline'
  | 'accounts'
  | 'activities'
  | 'dashboard'
  | 'metrics'
  | 'settings'
  | 'general';

export type FeedbackPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type FeedbackStatus = 'OPEN' | 'REVIEWING' | 'RESOLVED';

export interface UserFeedbackItem {
  id: string;
  category: FeedbackCategory;
  module: FeedbackModuleId;
  priority: FeedbackPriority;
  description: string;
  reporterName: string; // 選填，未填寫則為空字串
  reporterUnit: string; // 選填，未填寫則為空字串
  pageTab: string;
  activeRole: UserRole;
  status: FeedbackStatus;
  authorUid: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export const FEEDBACK_CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; badgeClass: string; desc: string }
> = {
  bug: {
    label: 'Bug 反應',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
    desc: '畫面錯誤、計算不符、按鈕無反應或資料異常',
  },
  improvement: {
    label: '功能改善',
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    desc: '現有欄位調整、流程簡化、預設值或格式優化',
  },
  feature: {
    label: '增加功能',
    badgeClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20',
    desc: '希望新增的欄位、報表、按鈕或系統整合需求',
  },
  ux: {
    label: '操作體驗 / UI',
    badgeClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20',
    desc: '文字說明清晰度、排版順手度、手機/螢幕適配',
  },
  other: {
    label: '其他建議',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    desc: '政策規範、權限問題或其他一般想法',
  },
};

export const FEEDBACK_MODULE_META: Record<FeedbackModuleId, { label: string }> = {
  travel: { label: '出差申請與費用報銷 (M1)' },
  travelBriefing: { label: '出差簡報與 AI 摘要 (Gemini 4 Hydrogen)' },
  pipeline: { label: 'BD Pipeline 商機看板' },
  accounts: { label: '客戶總覽 360°' },
  activities: { label: '任務活動歷程' },
  dashboard: { label: '分析儀表板' },
  metrics: { label: '管理指標檢核' },
  settings: { label: '系統設定與銷售設定' },
  general: { label: '整體架構 / 跨模組共用' },
};

export const FEEDBACK_PRIORITY_META: Record<
  FeedbackPriority,
  { label: string; badgeClass: string }
> = {
  HIGH: {
    label: '高 (阻礙/急需)',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
  },
  MEDIUM: {
    label: '中 (建議調整)',
    badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
  },
  LOW: {
    label: '低 (許願池)',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
  },
};

export const FEEDBACK_STATUS_META: Record<
  FeedbackStatus,
  { label: string; badgeClass: string }
> = {
  OPEN: {
    label: '待處理',
    badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20',
  },
  REVIEWING: {
    label: '評估開發中',
    badgeClass: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20',
  },
  RESOLVED: {
    label: '已處理完成',
    badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
  },
};

export const mapActiveTabToFeedbackModule = (activeTab: string): FeedbackModuleId => {
  switch (activeTab) {
    case 'travel':
      return 'travel';
    case 'pipeline':
      return 'pipeline';
    case 'accounts':
      return 'accounts';
    case 'activities':
      return 'activities';
    case 'dashboard':
      return 'dashboard';
    case 'metrics':
      return 'metrics';
    case 'salesSettings':
    case 'systemSettings':
      return 'settings';
    default:
      return 'general';
  }
};
