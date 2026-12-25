import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  FileJson,
  FileSpreadsheet,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import {
  exportFeedbacksToCsv,
  exportFeedbacksToJson,
  feedbackDb,
  isCloudFeedbackEnabled,
} from './feedbackDb';
import { FeedbackSubmitModal } from './FeedbackSubmitModal';
import {
  FEEDBACK_CATEGORY_META,
  FEEDBACK_MODULE_META,
  FEEDBACK_PRIORITY_META,
  FEEDBACK_STATUS_META,
  type FeedbackCategory,
  type FeedbackModuleId,
  type FeedbackStatus,
  type UserFeedbackItem,
} from './types';

export const FeedbackHub: React.FC = () => {
  const { theme } = useLayout();
  const { notify } = useFeedback();

  const [items, setItems] = useState<UserFeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<FeedbackCategory | 'ALL'>('ALL');
  const [moduleFilter, setModuleFilter] = useState<FeedbackModuleId | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | 'ALL'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await feedbackDb.listFeedbacks();
      setItems(res);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : '無法讀取雲端回饋清單，請確認網路或稍後重試'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeedbacks();
  }, [loadFeedbacks]);

  const filteredItems = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return items.filter(it => {
      if (categoryFilter !== 'ALL' && it.category !== categoryFilter) return false;
      if (moduleFilter !== 'ALL' && it.module !== moduleFilter) return false;
      if (statusFilter !== 'ALL' && it.status !== statusFilter) return false;
      if (q) {
        const hay = `${it.description} ${it.reporterName} ${it.reporterUnit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryFilter, moduleFilter, statusFilter, keyword]);

  const stats = useMemo(() => {
    return {
      total: items.length,
      bug: items.filter(i => i.category === 'bug').length,
      improvement: items.filter(i => i.category === 'improvement').length,
      feature: items.filter(i => i.category === 'feature').length,
      open: items.filter(i => i.status === 'OPEN').length,
    };
  }, [items]);

  const handleStatusChange = async (item: UserFeedbackItem, nextStatus: FeedbackStatus) => {
    try {
      await feedbackDb.updateFeedbackStatus(item.id, nextStatus);
      setItems(prev =>
        prev.map(it =>
          it.id === item.id
            ? { ...it, status: nextStatus, updatedAt: new Date().toISOString() }
            : it
        )
      );
      notify('已更新回饋處理狀態', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '更新狀態失敗', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
              <MessageSquarePlus className="w-4 h-4 text-amber-500" />
              <span>測試區使用者意見回饋彙整 (UAT Feedback Hub)</span>
              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <Cloud className="w-3 h-3" />
                {isCloudFeedbackEnabled() ? '雲端集中同步' : '本機模式'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              僅於測試沙盒環境啟用；所有試用同仁提交之 Bug 反應、功能改善與新功能建議皆集中呈現於此。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={loadFeedbacks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> 重新整理
            </button>
            <button
              type="button"
              onClick={() => {
                exportFeedbacksToCsv(filteredItems);
                notify(`已匯出 ${filteredItems.length} 筆回饋 CSV`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> 匯出 CSV
            </button>
            <button
              type="button"
              onClick={() => {
                exportFeedbacksToJson(filteredItems);
                notify(`已匯出 ${filteredItems.length} 筆回饋 JSON`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold"
            >
              <FileJson className="w-3.5 h-3.5 text-amber-600" /> 匯出 JSON
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold ${theme.primaryBtn}`}
            >
              <Plus className="w-4 h-4" /> 新增回饋
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <select
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value as FeedbackModuleId | 'ALL')}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">所有模組</option>
            {Object.entries(FEEDBACK_MODULE_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value as FeedbackCategory | 'ALL')}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">所有分類</option>
            {Object.entries(FEEDBACK_CATEGORY_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as FeedbackStatus | 'ALL')}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">所有狀態</option>
            {Object.entries(FEEDBACK_STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="搜尋回饋描述、回饋人或單位..."
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">總回饋數</span>
          <p className="text-xl font-black mt-1">{stats.total} 則</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">Bug 反應</span>
          <p className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">{stats.bug} 則</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">功能改善</span>
          <p className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">{stats.improvement} 則</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">增加功能</span>
          <p className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">{stats.feature} 則</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">待處理</span>
          <p className="text-xl font-black mt-1 text-slate-700 dark:text-slate-200">{stats.open} 則</p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Feedback Cards */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
            載入意見回饋中...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
            目前尚無符合條件的回饋紀錄，歡迎點擊右上方「新增回饋」留下試用建議！
          </div>
        ) : (
          filteredItems.map(item => {
            const catMeta = FEEDBACK_CATEGORY_META[item.category] || FEEDBACK_CATEGORY_META.other;
            const modMeta = FEEDBACK_MODULE_META[item.module] || FEEDBACK_MODULE_META.general;
            const prioMeta = FEEDBACK_PRIORITY_META[item.priority] || FEEDBACK_PRIORITY_META.MEDIUM;
            const statusMeta = FEEDBACK_STATUS_META[item.status] || FEEDBACK_STATUS_META.OPEN;

            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${catMeta.badgeClass}`}>
                      {catMeta.label}
                    </span>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                      {modMeta.label}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${prioMeta.badgeClass}`}>
                      {prioMeta.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusMeta.badgeClass}`}>
                      {statusMeta.label}
                    </span>
                    <select
                      aria-label="切換回饋處理狀態"
                      value={item.status}
                      onChange={e => handleStatusChange(item, e.target.value as FeedbackStatus)}
                      className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold"
                    >
                      <option value="OPEN">標記：待處理</option>
                      <option value="REVIEWING">標記：評估開發中</option>
                      <option value="RESOLVED">標記：已處理完成</option>
                    </select>
                  </div>
                </div>

                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {item.description}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                  <span>
                    回饋人：{item.reporterName || '匿名同仁'}
                    {item.reporterUnit ? ` (${item.reporterUnit})` : ''}
                  </span>
                  <span>當時角色：{item.activeRole}</span>
                  <span>來源頁面：{item.pageTab}</span>
                  <span className="font-mono">
                    時間：{new Date(item.createdAt).toLocaleString('zh-TW', { hour12: false })}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      <FeedbackSubmitModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        activeTab="feedback"
        onSubmitted={() => {
          loadFeedbacks();
        }}
      />
    </div>
  );
};
