import React, { useEffect, useId, useState } from 'react';
import { MessageSquarePlus, Send, X } from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import {
  feedbackDb,
  getSavedReporterMeta,
  isCloudFeedbackEnabled,
} from './feedbackDb';
import {
  FEEDBACK_CATEGORY_META,
  FEEDBACK_MODULE_META,
  FEEDBACK_PRIORITY_META,
  mapActiveTabToFeedbackModule,
  type FeedbackCategory,
  type FeedbackModuleId,
  type FeedbackPriority,
  type UserFeedbackItem,
} from './types';

interface FeedbackSubmitModalProps {
  open: boolean;
  onClose: () => void;
  activeTab: string;
  onSubmitted?: (item: UserFeedbackItem) => void;
}

const CATEGORIES: FeedbackCategory[] = ['bug', 'improvement', 'feature', 'ux', 'other'];
const MODULE_IDS: FeedbackModuleId[] = [
  'travel',
  'travelBriefing',
  'pipeline',
  'accounts',
  'activities',
  'dashboard',
  'metrics',
  'settings',
  'general',
];

export const FeedbackSubmitModal: React.FC<FeedbackSubmitModalProps> = ({
  open,
  onClose,
  activeTab,
  onSubmitted,
}) => {
  const { currentUser } = useAuth();
  const { theme } = useLayout();
  const { notify } = useFeedback();
  const titleId = useId();

  const [category, setCategory] = useState<FeedbackCategory>('improvement');
  const [moduleId, setModuleId] = useState<FeedbackModuleId>('general');
  const [priority, setPriority] = useState<FeedbackPriority>('MEDIUM');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterUnit, setReporterUnit] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setModuleId(mapActiveTabToFeedbackModule(activeTab));
    setCategory('improvement');
    setPriority('MEDIUM');
    setDescription('');
    const saved = getSavedReporterMeta();
    setReporterName(saved.name);
    setReporterUnit(saved.unit);
  }, [open, activeTab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      notify('請填寫您的問題描述或功能建議', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const created = await feedbackDb.createFeedback({
        category,
        module: moduleId,
        priority,
        description,
        reporterName,
        reporterUnit,
        pageTab: activeTab,
        activeRole: currentUser?.role || 'ADMIN',
      });
      onSubmitted?.(created);
      onClose();
      notify(
        isCloudFeedbackEnabled()
          ? '感謝您的寶貴意見！已同步送達測試區雲端回饋總表。'
          : '感謝您的回饋！已儲存至本機測試回饋紀錄。',
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '送出回饋失敗，請稍後再試';
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => !submitting && onClose()}
      ariaLabelledBy={titleId}
      lightDismiss
      className="max-w-xl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-800 dark:text-slate-100">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h1 id={titleId} className="text-base font-extrabold text-slate-800 dark:text-white">
                測試區意見回饋（功能建議 / Bug 回報）
              </h1>
              <p className="text-[11px] text-slate-400">
                {isCloudFeedbackEnabled()
                  ? '提交後將集中傳送至測試區雲端彙整，協助我們優化後正式上線'
                  : '本機測試模式：回饋將暫存於本地'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="關閉意見回饋視窗"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {/* Category Chips */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-2">
              回饋分類 *
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(cat => {
                const selected = category === cat;
                const meta = FEEDBACK_CATEGORY_META[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl border font-bold transition ${
                      selected
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              {FEEDBACK_CATEGORY_META[category].desc}
            </p>
          </div>

          {/* Module & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                對應模組 *
              </label>
              <select
                value={moduleId}
                onChange={e => setModuleId(e.target.value as FeedbackModuleId)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-semibold"
              >
                {MODULE_IDS.map(m => (
                  <option key={m} value={m}>
                    {FEEDBACK_MODULE_META[m].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                重要 / 急迫程度
              </label>
              <select
                value={priority}
                onChange={e => setPriority(e.target.value as FeedbackPriority)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-semibold"
              >
                <option value="HIGH">{FEEDBACK_PRIORITY_META.HIGH.label}</option>
                <option value="MEDIUM">{FEEDBACK_PRIORITY_META.MEDIUM.label}</option>
                <option value="LOW">{FEEDBACK_PRIORITY_META.LOW.label}</option>
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              回饋內容描述 *
            </label>
            <textarea
              required
              rows={4}
              maxLength={2000}
              placeholder="請說明希望增加的欄位、操作順暢度改善建議，或遇到的錯誤操作步驟..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 leading-relaxed"
            />
          </div>

          {/* Optional Reporter Name & Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                回饋人姓名 <span className="text-[10px] text-slate-400">(選填，留白即匿名)</span>
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder="例如：Joe / 王小明"
                value={reporterName}
                onChange={e => setReporterName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                所屬單位 / 部門 <span className="text-[10px] text-slate-400">(選填)</span>
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder="例如：SBL2 / 銷售一部"
                value={reporterUnit}
                onChange={e => setReporterUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-400">
              自動附帶：目前角色 <code>{currentUser?.role || 'ADMIN'}</code> · 頁面 <code>{activeTab}</code>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl font-bold disabled:opacity-50 ${theme.primaryBtn}`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? '傳送中...' : '送出回饋'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
};
