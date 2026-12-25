import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Printer,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import type {
  Activity,
  Company,
  Contact,
  Opportunity,
  ProductLine,
  Stage,
  User,
} from '../../services/db';
import {
  computeCompanyOppStats,
  downloadTripBriefingHtml,
  printTripBriefingPdf,
  type TripBriefingData,
} from './briefingGenerator';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  summarizeTripBriefingWithGemini,
} from './geminiService';
import { resolveTravelLocationLabel, type TravelOptionItem, type TravelRequest } from './types';

interface TravelBriefingModalProps {
  open: boolean;
  onClose: () => void;
  trip: TravelRequest | null;
  users: User[];
  companies: Company[];
  contacts: Contact[];
  opportunities: Opportunity[];
  stages: Stage[];
  productLines: ProductLine[];
  activities: Activity[];
  options: TravelOptionItem[];
}

export const TravelBriefingModal: React.FC<TravelBriefingModalProps> = ({
  open,
  onClose,
  trip,
  users,
  companies,
  contacts,
  opportunities,
  stages,
  productLines,
  activities,
  options,
}) => {
  const { theme } = useLayout();
  const { notify } = useFeedback();
  const titleId = useId();

  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);

  useEffect(() => {
    if (!open) return;
    setApiKey(getStoredGeminiApiKey());
    setAiSummary('');
  }, [open, trip?.id]);

  const briefingData = useMemo<TripBriefingData | null>(() => {
    if (!trip) return null;
    const optionMap = new Map(options.map(o => [o.id, o]));
    const applicant = users.find(u => u.id === trip.userId);
    const company = companies.find(c => c.id === trip.companyId);
    const companyContacts = contacts.filter(c => c.companyId === trip.companyId);
    const companyOpps = opportunities.filter(o => o.companyId === trip.companyId);
    const companyOppStats = computeCompanyOppStats(companyOpps, stages);
    const targetOpp = opportunities.find(o => o.id === trip.opportunityId);
    const targetStage = stages.find(s => s.id === targetOpp?.stageId);
    const targetProductLine = productLines.find(p => p.id === targetOpp?.productLineId);
    const currentActivity = trip.activityId
      ? activities.find(a => a.id === trip.activityId)
      : undefined;
    const historicalActivities = activities
      .filter(a => a.opportunityId === trip.opportunityId && a.id !== trip.activityId)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

    return {
      trip,
      applicant,
      company,
      contacts: companyContacts,
      companyOppStats,
      targetOpp,
      targetStage,
      targetProductLine,
      currentActivity,
      historicalActivities,
      resolvedLabels: {
        tripCategory: optionMap.get(trip.tripCategoryId)?.label || '未設定',
        advanceCurrency:
          optionMap.get(trip.advanceCurrencyId)?.code ||
          optionMap.get(trip.advanceCurrencyId)?.label ||
          '',
        departure:
          resolveTravelLocationLabel(
            trip.departureLocationId,
            trip.departureLocationCustom,
            optionMap
          ) || '未設定',
        destination:
          resolveTravelLocationLabel(
            trip.destinationLocationId,
            trip.destinationLocationCustom,
            optionMap
          ) || '未設定',
      },
      aiSummary: aiSummary.trim() || undefined,
    };
  }, [
    trip,
    options,
    users,
    companies,
    contacts,
    opportunities,
    stages,
    productLines,
    activities,
    aiSummary,
  ]);

  const handleSaveKey = () => {
    setStoredGeminiApiKey(apiKey);
    notify(apiKey.trim() ? '已將 API Key 安全儲存於本機瀏覽器' : '已清除本機 API Key', 'success');
  };

  const handleClearKey = () => {
    clearStoredGeminiApiKey();
    setApiKey('');
    notify('已移除本機儲存的 API Key', 'info');
  };

  const handleGenerateAiSummary = async () => {
    if (!briefingData) return;
    if (!apiKey.trim()) {
      setShowGuide(true);
      notify('請先輸入 Google AI Studio API Key（可展開下方申請說明）', 'warning');
      return;
    }
    setStoredGeminiApiKey(apiKey);
    setGeneratingAi(true);
    try {
      const result = await summarizeTripBriefingWithGemini(apiKey, briefingData);
      setAiSummary(result);
      notify('已由 Gemini 4 Hydrogen 完成出差摘要總結', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '生成 AI 摘要失敗', 'error');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!briefingData) return;
    downloadTripBriefingHtml(briefingData);
    notify('已下載 HTML 出差簡報附件，可直接附於公司出差系統', 'success');
  };

  const handlePrintPdf = () => {
    if (!briefingData) return;
    const ok = printTripBriefingPdf(briefingData);
    if (!ok) {
      notify('瀏覽器封鎖了列印彈出視窗，請允許彈出視窗或改用下載 HTML 後列印', 'warning');
    }
  };

  return (
    <ModalDialog
      open={open && Boolean(briefingData)}
      onClose={onClose}
      ariaLabelledBy={titleId}
      lightDismiss
      className="max-w-4xl"
    >
      {briefingData && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-800 dark:text-slate-100">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h1 id={titleId} className="text-base font-extrabold text-slate-800 dark:text-white">
                  出差簡報附件產生器（暫行方案）· {briefingData.trip.tripNo}
                </h1>
                <p className="text-[11px] text-slate-400">
                  自動彙整客戶、總商機數、目的商機階段、目前與歷史活動，可匯出 HTML 或列印另存 PDF
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉出差簡報視窗"
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
            {/* Gemini 4 Hydrogen AI Panel */}
            <div className="p-4 rounded-2xl border border-violet-200 dark:border-violet-800/60 bg-violet-50/60 dark:bg-violet-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-violet-800 dark:text-violet-300">
                  <Sparkles className="w-4 h-4" />
                  <span>選配 AI 總結：Gemini 4 Hydrogen (gemini-4-hydrogen · Free Tier 可用)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(!showGuide)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>如何在 Google AI Studio 免費申請 API Key？</span>
                  {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {showGuide && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-violet-200/80 dark:border-violet-800/50 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <p className="font-extrabold text-slate-800 dark:text-white">
                    Google AI Studio API Key 申請步驟（Free Tier Demo 用）：
                  </p>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>
                      開啟 Google AI Studio 金鑰管理頁面：{' '}
                      <a
                        href="https://aistudio.google.com/api-keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-600 dark:text-sky-400 font-bold underline"
                      >
                        https://aistudio.google.com/api-keys
                      </a>{' '}
                      並以您的 Google 帳號登入。
                    </li>
                    <li>
                      系統會自動為新帳號建立一個免費專案（Free Tier），點擊右上角{' '}
                      <strong>「Create API key」</strong> 即可立即取得一組授權金鑰（Auth Key）。
                    </li>
                    <li>
                      複製該組金鑰貼回下方欄位，點 <strong>「✨ 產生 AI 主管摘要」</strong> 即可使用{' '}
                      <code>gemini-4-hydrogen</code>（支援免費方案與 1M context）。
                    </li>
                  </ol>
                  <p className="text-amber-700 dark:text-amber-400 font-semibold pt-1">
                    安全與隱私提醒：API Key 僅存於您個人瀏覽器本機（LocalStorage），不會上傳至 CRM 資料庫；另依 Google AI Studio Free Tier 條款，免費額度請求內容可能被用於模型產品改善，請避免貼入未脫敏之機密定價或密碼。
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[240px]">
                  <KeyRound className="w-3.5 h-3.5 text-violet-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showKey ? 'text' : 'password'}
                    placeholder="貼上您的 Google AI Studio API Key（選填，僅存本機）"
                    value={apiKey}
                    onChange={e => setApiKey(e.target.value)}
                    autoComplete="off"
                    className="w-full pl-8 pr-9 py-2 rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    aria-label={showKey ? '隱藏 API Key' : '顯示 API Key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="px-3 py-2 rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-200 hover:bg-violet-50"
                >
                  記住於本機
                </button>
                {apiKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    title="清除本機儲存的 API Key"
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 bg-white dark:bg-slate-900"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={handleGenerateAiSummary}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{generatingAi ? 'Gemini 4 Hydrogen 生成中...' : '產生 AI 主管摘要'}</span>
                </button>
              </div>

              {aiSummary && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                      AI 總結預覽（將嵌入簡報最上方，可微調文字）：
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiSummary('')}
                      className="text-[11px] text-slate-400 hover:text-rose-500"
                    >
                      清空 AI 摘要
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={aiSummary}
                    onChange={e => setAiSummary(e.target.value)}
                    className="w-full p-3 rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 leading-relaxed"
                  />
                </div>
              )}
            </div>

            {/* Programmatic Briefing Content Preview */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">客戶公司</div>
                <div className="font-extrabold text-sm mt-0.5 truncate">
                  {briefingData.company?.name || '未知'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">該客戶總商機數</div>
                <div className="font-extrabold text-sm mt-0.5 text-sky-600 dark:text-sky-400">
                  {briefingData.companyOppStats.totalCount} 件
                  <span className="text-[10px] text-slate-400 font-semibold ml-1">
                    (進行中 {briefingData.companyOppStats.openCount})
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">目的商機目前階段</div>
                <div className="font-extrabold text-sm mt-0.5">
                  {briefingData.targetStage?.name || '未知'}（{briefingData.targetOpp?.winProbability ?? 0}%）
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold text-slate-400 uppercase">商機歷史活動數</div>
                <div className="font-extrabold text-sm mt-0.5">
                  {briefingData.historicalActivities.length} 筆
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase">目的商機與出差目標</div>
                <p className="font-extrabold text-sm mt-0.5">
                  {briefingData.targetOpp?.title || briefingData.trip.opportunityTitle || '未關聯商機'}
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-1">
                  出差原因：{briefingData.trip.reason}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-1">本次關聯活動</div>
                {briefingData.currentActivity ? (
                  <p className="font-semibold text-sky-700 dark:text-sky-300">
                    [{briefingData.currentActivity.type}] {briefingData.currentActivity.dueDate} —{' '}
                    {briefingData.currentActivity.description}
                  </p>
                ) : (
                  <p className="text-slate-400 italic">未單獨指定特定活動（以商機整體活動歷程為主）</p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">
                  已進行與歷史活動紀錄（最新 5 筆預覽）
                </div>
                {briefingData.historicalActivities.length > 0 ? (
                  <ul className="space-y-1.5">
                    {briefingData.historicalActivities.slice(0, 5).map(a => (
                      <li
                        key={a.id}
                        className="flex items-start justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800"
                      >
                        <div>
                          <span className="font-bold mr-1.5">[{a.type}]</span>
                          <span>{a.description}</span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 flex-shrink-0">
                          {a.dueDate} · {a.isCompleted ? '已完成' : '待執行'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-400 italic">此商機尚無其他歷史活動紀錄</p>
                )}
              </div>
            </div>
          </div>

          {/* Footer Export Buttons */}
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-950/40">
            <span className="text-[11px] text-slate-400">
              免 API Key 即可直接匯出完整程式化簡報；若有填 Key 可一併納入 AI 主管摘要。
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold text-xs"
              >
                <Download className="w-3.5 h-3.5" /> 下載獨立 HTML 附件
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl font-bold text-xs ${theme.primaryBtn}`}
              >
                <Printer className="w-3.5 h-3.5" /> 列印 / 另存 PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalDialog>
  );
};
