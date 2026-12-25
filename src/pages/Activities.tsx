import React, { useEffect, useId, useMemo, useState } from 'react';
import { CompanyCombobox } from '../components/CompanyCombobox';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Coins,
  Download,
  Edit3,
  FileCode2,
  FileText,
  Gift,
  History,
  MessageSquare,
  Plane,
  Plus,
  Printer,
  Receipt,
  Save,
  Square,
  Trash2,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLayout } from '../context/LayoutContext';
import { useFeedback } from '../context/FeedbackContext';
import { ModalDialog } from '../components/ModalDialog';
import { MODULES } from '../config/modules';
import { ExpenseClaimModal } from '../modules/travel/ExpenseClaimModal';
import { TravelBriefingModal } from '../modules/travel/TravelBriefingModal';
import { TravelRequestModal, type TravelRequestModalPrefill } from '../modules/travel/TravelRequestModal';
import { travelDb } from '../modules/travel/travelDb';
import {
  TRAVEL_STATUS_META,
  isTravelClaimableStatus,
  type ExpenseClaim,
  type TravelOptionItem,
  type TravelRequest,
} from '../modules/travel/types';
import { db, generateId } from '../services/db';
import type {
  Activity,
  ActivityTypeConfig,
  Company,
  Contact,
  Opportunity,
  PeriodicReport,
  ProductLine,
  Stage,
  User,
} from '../services/db';
import { exportToCsv } from '../utils/exportCsv';
import { formatLocalDate, getLocalDateOffsetIso, getLocalDateTimeOffset, getLocalTodayIso } from '../utils/dateUtils';
import { formatCompactUsd, formatUsd } from '../utils/currency';
import {
  downloadWeeklyMonthlyReportHtml,
  printWeeklyMonthlyReportPdf,
} from '../utils/weeklyReportExport';

type PageTab = 'report' | 'logs';
type PeriodPreset = 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom';
type LogRangePreset = '7d' | '30d' | 'all' | 'custom';

const getWeekRange = (offsetWeeks = 0): { start: string; end: string; label: string } => {
  const now = new Date();
  const day = now.getDay() || 7; // Mon=1 .. Sun=7
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + 1 + offsetWeeks * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const oneJan = new Date(monday.getFullYear(), 0, 1);
  const weekNum = Math.ceil(((monday.getTime() - oneJan.getTime()) / 86400000 + oneJan.getDay() + 1) / 7);
  return {
    start: formatLocalDate(monday),
    end: formatLocalDate(sunday),
    label: `${monday.getFullYear()}-W${String(weekNum).padStart(2, '0')}`,
  };
};

const getMonthRange = (offsetMonths = 0): { start: string; end: string; label: string } => {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  return {
    start: formatLocalDate(start),
    end: formatLocalDate(end),
    label: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
  };
};

export const Activities: React.FC<{ setActiveTab?: (tab: string) => void }> = ({ setActiveTab }) => {
  const { currentUser } = useAuth();
  const { theme, dataVersion, bumpDataVersion } = useLayout();
  const { notify, confirm } = useFeedback();
  const modalTitleId = useId();
  const historyModalTitleId = useId();

  // Top Dual Tab (default: 週月報記錄)
  const [pageTab, setPageTab] = useState<PageTab>('report');

  // Shared Data (BD domain only)
  const [companies, setCompanies] = useState<Company[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [activityTypes, setActivityTypes] = useState<ActivityTypeConfig[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [allActivities, setAllActivities] = useState<Activity[]>([]);
  const [savedReports, setSavedReports] = useState<PeriodicReport[]>([]);

  // M1 Travel states
  const [travelRequests, setTravelRequests] = useState<TravelRequest[]>([]);
  const [expenseClaims, setExpenseClaims] = useState<ExpenseClaim[]>([]);
  const [travelOptions, setTravelOptions] = useState<TravelOptionItem[]>([]);
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripPrefill, setTripPrefill] = useState<TravelRequestModalPrefill | undefined>(undefined);
  const [briefingTrip, setBriefingTrip] = useState<TravelRequest | null>(null);
  const [claimTrip, setClaimTrip] = useState<TravelRequest | null>(null);

  // Tab 1: Personal Weekly / Monthly Report states
  const initWeek = useMemo(() => getWeekRange(0), []);
  const [reportUserId, setReportUserId] = useState<string>(currentUser?.id || '');
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('thisWeek');
  const [reportStart, setReportStart] = useState<string>(initWeek.start);
  const [reportEnd, setReportEnd] = useState<string>(initWeek.end);
  const [reportPeriodLabel, setReportPeriodLabel] = useState<string>(initWeek.label);

  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [reportTitle, setReportTitle] = useState('');
  const [highlights, setHighlights] = useState('');
  const [keyDealsAndRisks, setKeyDealsAndRisks] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // HTML Export Checkbox Options
  const [expSummary, setExpSummary] = useState(true);
  const [expFunnel, setExpFunnel] = useState(true);
  const [expPipeline, setExpPipeline] = useState(true);
  const [expActivities, setExpActivities] = useState(true);

  // Tab 2: Activity Logs states (Default: 最近 7 天)
  const [logRangePreset, setLogRangePreset] = useState<LogRangePreset>('7d');
  const [logStart, setLogStart] = useState<string>(() => getLocalDateOffsetIso(-6));
  const [logEnd, setLogEnd] = useState<string>(() => getLocalTodayIso());
  const [logUserFilter, setLogUserFilter] = useState<string>('');
  const [logCompanyFilter, setLogCompanyFilter] = useState<string>('');
  const [showPendingExpanded, setShowPendingExpanded] = useState(false);

  // Unified Activity Detail / Create / Edit Modal
  const [isActModalOpen, setIsActModalOpen] = useState(false);
  const [actModalMode, setActModalMode] = useState<'view' | 'edit' | 'create'>('view');
  const [selectedAct, setSelectedAct] = useState<Activity | null>(null);
  const [formOppId, setFormOppId] = useState('');
  const [formType, setFormType] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formUserId, setFormUserId] = useState('');
  const [formCompleted, setFormCompleted] = useState(false);

  useEffect(() => {
    if (currentUser && !reportUserId) {
      setReportUserId(currentUser.id);
    }
  }, [currentUser, reportUserId]);

  const loadData = async () => {
    if (!currentUser) return;
    try {
      const [
        bdOpps,
        usrs,
        comps,
        stgs,
        pls,
        conts,
        actTypes,
        acts,
        reports,
        trReqs,
        expClaims,
        trOpts,
      ] = await Promise.all([
        db.getOpportunities(currentUser.role, currentUser.id, {
          domain: 'BD',
          includeCollaborations: true,
        }),
        db.getUsers(),
        db.getCompanies(),
        db.getStages(true, 'BD'),
        db.getProductLines(),
        db.getContacts(),
        db.getActivityTypes('BD'),
        db.getActivities(),
        db.getPeriodicReports(currentUser.role === 'AM' ? currentUser.id : undefined),
        MODULES.travel
          ? travelDb.getTravelRequests(currentUser.role, currentUser.id, { domain: 'BD' })
          : Promise.resolve([]),
        MODULES.travel
          ? travelDb.getExpenseClaims(currentUser.role, currentUser.id, { domain: 'BD' })
          : Promise.resolve([]),
        MODULES.travel ? travelDb.getTravelOptions() : Promise.resolve([]),
      ]);

      setOpportunities(bdOpps);
      setUsers(usrs);
      setCompanies(comps);
      setStages(stgs);
      setProductLines(pls);
      setAllContacts(conts);
      setActivityTypes(actTypes);
      setAllActivities(acts);
      setSavedReports(reports);
      setTravelRequests(trReqs);
      setExpenseClaims(expClaims);
      setTravelOptions(trOpts);
    } catch (err) {
      console.error('Failed to load BD reports & activities', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser, dataVersion]);

  const bdOppIdSet = useMemo(() => new Set(opportunities.map(o => o.id)), [opportunities]);
  const oppMap = useMemo(() => new Map(opportunities.map(o => [o.id, o])), [opportunities]);
  const userMap = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);
  const compMap = useMemo(() => new Map(companies.map(c => [c.id, c])), [companies]);
  const stageMap = useMemo(() => new Map(stages.map(s => [s.id, s])), [stages]);

  // BD-only activities
  const bdActivities = useMemo(() => {
    return allActivities
      .filter(a => bdOppIdSet.has(a.opportunityId))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  }, [allActivities, bdOppIdSet]);

  // Apply period preset on Report tab
  const applyPeriodPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'thisWeek') {
      const r = getWeekRange(0);
      setReportStart(r.start);
      setReportEnd(r.end);
      setReportPeriodLabel(r.label);
    } else if (preset === 'lastWeek') {
      const r = getWeekRange(-1);
      setReportStart(r.start);
      setReportEnd(r.end);
      setReportPeriodLabel(r.label);
    } else if (preset === 'thisMonth') {
      const r = getMonthRange(0);
      setReportStart(r.start);
      setReportEnd(r.end);
      setReportPeriodLabel(r.label);
    } else if (preset === 'lastMonth') {
      const r = getMonthRange(-1);
      setReportStart(r.start);
      setReportEnd(r.end);
      setReportPeriodLabel(r.label);
    }
  };

  // Auto-load existing saved report for (reportUserId, reportStart, reportEnd)
  useEffect(() => {
    const uid = reportUserId || currentUser?.id;
    if (!uid) return;
    const match = savedReports.find(
      r => r.userId === uid && r.startDate === reportStart && r.endDate === reportEnd
    );
    const ownerName = users.find(u => u.id === uid)?.name?.split(' ')[0] || '';
    const pName =
      periodPreset === 'thisWeek' || periodPreset === 'lastWeek'
        ? '週報'
        : periodPreset === 'thisMonth' || periodPreset === 'lastMonth'
        ? '月報'
        : '區間報表';
    if (match) {
      setEditingReportId(match.id);
      setReportTitle(match.title);
      setHighlights(match.highlights);
      setKeyDealsAndRisks(match.keyDealsAndRisks);
      setNextSteps(match.nextSteps);
    } else {
      setEditingReportId(null);
      setReportTitle(`${ownerName} ${reportPeriodLabel} ${pName}`.trim());
      setHighlights('');
      setKeyDealsAndRisks('');
      setNextSteps('');
    }
  }, [reportUserId, reportStart, reportEnd, reportPeriodLabel, savedReports, users, currentUser, periodPreset]);

  // Scoped personal data for Report tab
  const effectiveReportUserId = reportUserId || currentUser?.id || '';
  const reportOpps = useMemo(
    () => opportunities.filter(o => o.userId === effectiveReportUserId),
    [opportunities, effectiveReportUserId]
  );
  const reportActivities = useMemo(() => {
    return bdActivities.filter(a => {
      const d = (a.dueDate || '').slice(0, 10);
      if (a.userId !== effectiveReportUserId && oppMap.get(a.opportunityId)?.userId !== effectiveReportUserId) {
        return false;
      }
      if (reportStart && d < reportStart) return false;
      if (reportEnd && d > reportEnd) return false;
      return true;
    });
  }, [bdActivities, effectiveReportUserId, reportStart, reportEnd, oppMap]);

  const reportStats = useMemo(() => {
    const nonLost = reportOpps.filter(o => stageMap.get(o.stageId)?.outcome !== 'LOST');
    const potential = nonLost.reduce((s, o) => s + (o.amount || 0), 0);
    const weighted = nonLost.reduce((s, o) => s + (o.amount || 0) * ((o.winProbability || 0) / 100), 0);
    const done = reportActivities.filter(a => a.isCompleted).length;
    return {
      totalActs: reportActivities.length,
      doneActs: done,
      completionPct: reportActivities.length > 0 ? Math.round((done / reportActivities.length) * 100) : 0,
      openOppsCount: reportOpps.filter(o => (stageMap.get(o.stageId)?.outcome || 'OPEN') === 'OPEN').length,
      potential,
      weighted,
    };
  }, [reportOpps, reportActivities, stageMap]);

  const currentReportHistory = useMemo(
    () => savedReports.filter(r => r.userId === effectiveReportUserId),
    [savedReports, effectiveReportUserId]
  );

  const buildCurrentReportPayload = (): PeriodicReport => {
    const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
    const periodType: PeriodicReport['periodType'] =
      periodPreset === 'thisWeek' || periodPreset === 'lastWeek'
        ? 'week'
        : periodPreset === 'thisMonth' || periodPreset === 'lastMonth'
        ? 'month'
        : 'custom';
    return {
      id: editingReportId || generateId('rep'),
      userId: effectiveReportUserId,
      periodType,
      periodLabel: reportPeriodLabel || `${reportStart}~${reportEnd}`,
      startDate: reportStart,
      endDate: reportEnd,
      title: reportTitle.trim() || `${reportPeriodLabel} 簡報`,
      highlights,
      keyDealsAndRisks,
      nextSteps,
      createdAt: savedReports.find(r => r.id === editingReportId)?.createdAt || nowTs,
      updatedAt: nowTs,
    };
  };

  const handleSaveReport = async () => {
    if (!effectiveReportUserId) return;
    try {
      const payload = buildCurrentReportPayload();
      await db.savePeriodicReport(payload);
      setEditingReportId(payload.id);
      await loadData();
      notify('週月報簡報內容已儲存', 'success');
    } catch (err) {
      notify('儲存週月報失敗', 'error');
      console.error(err);
    }
  };

  const handleExportHtml = (asPdf: boolean) => {
    if (!expSummary && !expFunnel && !expPipeline && !expActivities) {
      notify('請至少勾選一項要代入報表的區塊', 'warning');
      return;
    }
    const opts = {
      report: buildCurrentReportPayload(),
      owner: userMap.get(effectiveReportUserId),
      stages,
      opportunities: reportOpps,
      activities: reportActivities,
      companies,
      productLines,
      includeSummary: expSummary,
      includeFunnel: expFunnel,
      includePipelineTable: expPipeline,
      includeActivities: expActivities,
    };
    if (asPdf) {
      const ok = printWeeklyMonthlyReportPdf(opts);
      if (!ok) notify('瀏覽器阻擋彈出視窗，請允許彈窗或改用下載 HTML', 'warning');
    } else {
      downloadWeeklyMonthlyReportHtml(opts);
      notify('已下載獨立 HTML 報表', 'success');
    }
  };

  // Tab 2: Activity Logs filtering (Default: last 7 days)
  const applyLogRangePreset = (preset: LogRangePreset) => {
    setLogRangePreset(preset);
    if (preset === '7d') {
      setLogStart(getLocalDateOffsetIso(-6));
      setLogEnd(getLocalTodayIso());
    } else if (preset === '30d') {
      setLogStart(getLocalDateOffsetIso(-29));
      setLogEnd(getLocalTodayIso());
    } else if (preset === 'all') {
      setLogStart('');
      setLogEnd('');
    }
  };

  const logActivities = useMemo(() => {
    return bdActivities.filter(a => {
      const d = (a.dueDate || '').slice(0, 10);
      if (logUserFilter && a.userId !== logUserFilter) return false;
      if (logCompanyFilter && oppMap.get(a.opportunityId)?.companyId !== logCompanyFilter) return false;
      if (logRangePreset !== 'all') {
        if (logStart && d < logStart) return false;
        if (logEnd && d > logEnd) return false;
      }
      return true;
    });
  }, [bdActivities, logUserFilter, logCompanyFilter, logRangePreset, logStart, logEnd, oppMap]);

  const pendingTasks = useMemo(
    () => bdActivities.filter(a => !a.isCompleted).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [bdActivities]
  );

  // Unified Activity Modal helpers
  const openViewActivity = (act: Activity) => {
    setSelectedAct(act);
    setActModalMode('view');
    setIsActModalOpen(true);
  };

  const openCreateActivity = () => {
    setSelectedAct(null);
    setFormOppId(reportOpps[0]?.id || opportunities[0]?.id || '');
    setFormType(activityTypes[0]?.name || 'Daily Contact');
    setFormDesc('');
    setFormDueDate(getLocalDateTimeOffset(0, 10, 0).replace(' ', 'T'));
    setFormUserId(effectiveReportUserId || currentUser?.id || '');
    setFormCompleted(false);
    setActModalMode('create');
    setIsActModalOpen(true);
  };

  const switchToEditMode = (act: Activity) => {
    setFormOppId(act.opportunityId);
    setFormType(act.type);
    setFormDesc(act.description);
    setFormDueDate(act.dueDate.replace(' ', 'T'));
    setFormUserId(act.userId);
    setFormCompleted(act.isCompleted);
    setActModalMode('edit');
  };

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !formOppId || !formDesc.trim() || !formDueDate) {
      notify('請填寫所有必要欄位', 'warning');
      return;
    }
    const actData: Activity = {
      id: actModalMode === 'edit' && selectedAct ? selectedAct.id : generateId('act'),
      opportunityId: formOppId,
      userId: formUserId || currentUser.id,
      type: formType || 'Daily Contact',
      description: formDesc.trim(),
      dueDate: formDueDate.replace('T', ' '),
      isCompleted: formCompleted,
    };
    try {
      await db.saveActivity(actData);
      setSelectedAct(actData);
      await loadData();
      bumpDataVersion();
      if (actModalMode === 'edit') {
        setActModalMode('view');
        notify('活動紀錄已更新', 'success');
      } else {
        setIsActModalOpen(false);
        notify('已新增活動紀錄', 'success');
      }
    } catch (err) {
      notify('儲存活動紀錄失敗', 'error');
      console.error(err);
    }
  };

  const handleToggleComplete = async (act: Activity) => {
    const updated = { ...act, isCompleted: !act.isCompleted };
    await db.saveActivity(updated);
    if (selectedAct?.id === act.id) setSelectedAct(updated);
    await loadData();
    bumpDataVersion();
  };

  const handleDeleteActivity = async (id: string) => {
    const ok = await confirm({
      title: '確認刪除此筆活動紀錄？',
      message: '刪除後無法復原。',
      confirmLabel: '確認刪除',
      tone: 'danger',
    });
    if (!ok) return;
    await db.deleteActivity(id);
    setIsActModalOpen(false);
    setSelectedAct(null);
    await loadData();
    bumpDataVersion();
    notify('已刪除活動紀錄', 'success');
  };

  const getActivityStyle = (actType: string) => {
    const cfg = activityTypes.find(t => t.name === actType);
    let Icon = FileText;
    switch (cfg?.icon) {
      case 'CheckSquare': Icon = CheckCircle2; break;
      case 'Video': Icon = Video; break;
      case 'Calendar': Icon = Calendar; break;
      case 'Coffee': Icon = Coffee; break;
      case 'MessageSquare': Icon = MessageSquare; break;
      case 'Coins': Icon = Coins; break;
      case 'Gift': Icon = Gift; break;
      default: Icon = FileText;
    }
    const colorMap: Record<string, string> = {
      blue: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-900/50',
      purple: 'text-purple-600 bg-purple-50 dark:bg-purple-950/30 border-purple-200/70 dark:border-purple-900/50',
      emerald: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50',
      amber: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/50',
      rose: 'text-rose-600 bg-rose-50 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-900/50',
    };
    return {
      icon: Icon,
      color: colorMap[cfg?.color || ''] || 'text-slate-500 bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    };
  };

  const renderCompactActivityCard = (act: Activity) => {
    const opp = oppMap.get(act.opportunityId);
    const owner = userMap.get(act.userId);
    const { icon: Icon, color } = getActivityStyle(act.type);
    const linkedTrip = MODULES.travel
      ? travelRequests.find(t => t.activityId === act.id && t.status !== 'VOIDED')
      : undefined;

    return (
      <div
        key={act.id}
        onClick={() => openViewActivity(act)}
        className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200/70 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-white dark:hover:bg-slate-800/70 cursor-pointer transition-all"
      >
        <div className={`w-7 h-7 rounded-lg border flex items-center justify-center flex-shrink-0 ${color}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {act.type}
            </span>
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                act.isCompleted
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }`}
            >
              {act.isCompleted ? '已完成' : '待處理'}
            </span>
            {linkedTrip && (
              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${TRAVEL_STATUS_META[linkedTrip.status].badgeClass}`}>
                出差 {linkedTrip.tripNo}
              </span>
            )}
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {act.description}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[10px] text-slate-400">
            <span className="truncate max-w-[180px]">{opp?.title || '未知商機'}</span>
            <span>·</span>
            <span className="font-mono">{act.dueDate}</span>
            <span>·</span>
            <span>{owner?.name?.split(' ')[0] || '未指派'}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Dual Tab Switcher + Quick Create Button */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setPageTab('report')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              pageTab === 'report'
                ? `bg-white dark:bg-slate-900 ${theme.accentText} shadow-xs`
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>週月報記錄</span>
          </button>
          <button
            type="button"
            onClick={() => setPageTab('logs')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              pageTab === 'logs'
                ? `bg-white dark:bg-slate-900 ${theme.accentText} shadow-xs`
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>活動歷程</span>
            <span className="px-1.5 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-[10px] font-bold">
              {logActivities.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={openCreateActivity}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold ${theme.primaryBtn}`}
        >
          <Plus className="w-4 h-4" />
          <span>新增活動</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: 週月報記錄 (Personal Weekly/Monthly Report + HTML Export)   */}
      {/* ================================================================= */}
      {pageTab === 'report' && (
        <div className="space-y-5">
          {/* Controls Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {currentUser?.role !== 'AM' && (
                <div className="flex items-center gap-1.5">
                  <UserIcon className={`w-4 h-4 ${theme.accentText}`} />
                  <select
                    value={effectiveReportUserId}
                    onChange={e => setReportUserId(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: 'thisWeek', label: '當週' },
                    { id: 'lastWeek', label: '上週' },
                    { id: 'thisMonth', label: '當月' },
                    { id: 'lastMonth', label: '上月' },
                    { id: 'custom', label: '自訂' },
                  ] as const
                ).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPeriodPreset(p.id)}
                    className={`px-3 py-1 rounded-lg font-bold transition ${
                      periodPreset === p.id
                        ? `bg-white dark:bg-slate-950 ${theme.accentText} shadow-xs`
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1">
                <CalendarRange className={`w-3.5 h-3.5 ${theme.accentText}`} />
                <input
                  type="date"
                  value={reportStart}
                  onChange={e => {
                    setPeriodPreset('custom');
                    setReportStart(e.target.value);
                    setReportPeriodLabel(`${e.target.value}~${reportEnd}`);
                  }}
                  className="bg-transparent font-semibold outline-none"
                />
                <span className="text-slate-400">~</span>
                <input
                  type="date"
                  value={reportEnd}
                  onChange={e => {
                    setPeriodPreset('custom');
                    setReportEnd(e.target.value);
                    setReportPeriodLabel(`${reportStart}~${e.target.value}`);
                  }}
                  className="bg-transparent font-semibold outline-none"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold"
            >
              <History className="w-3.5 h-3.5" />
              <span>歷史週月報 ({currentReportHistory.length})</span>
            </button>
          </div>

          {/* 4 Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase">當期活動 / 完成率</span>
              <p className="text-xl font-black font-mono mt-1">
                {reportStats.doneActs} / {reportStats.totalActs}
                <span className={`ml-2 text-xs font-bold ${theme.accentText}`}>({reportStats.completionPct}%)</span>
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase">進行中商機</span>
              <p className="text-xl font-black font-mono mt-1">{reportStats.openOppsCount} 案</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase">潛在總額 (USD)</span>
              <p className="text-xl font-black font-mono mt-1">{formatCompactUsd(reportStats.potential)}</p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase">加權預估額 (USD)</span>
              <p className={`text-xl font-black font-mono mt-1 ${theme.accentText}`}>{formatCompactUsd(reportStats.weighted)}</p>
            </div>
          </div>

          {/* Composer Card + HTML Export Panel */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                  本期週／月報簡報內容
                </h3>
                <button
                  type="button"
                  onClick={handleSaveReport}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold ${theme.primaryBtn}`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{editingReportId ? '更新週月報紀錄' : '儲存週月報紀錄'}</span>
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">報表標題</label>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={e => setReportTitle(e.target.value)}
                  placeholder="例如：陳 AM 2026-W51 商機開發週報"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">本期重點成果</label>
                  <textarea
                    rows={5}
                    value={highlights}
                    onChange={e => setHighlights(e.target.value)}
                    placeholder="記錄本週/本月重要客戶進展、PoC 驗證結果..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">關鍵商機推進與風險</label>
                  <textarea
                    rows={5}
                    value={keyDealsAndRisks}
                    onChange={e => setKeyDealsAndRisks(e.target.value)}
                    placeholder="列出重點個案階段變化、價格競爭或時程風險..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">下期計畫與需協助事項</label>
                  <textarea
                    rows={5}
                    value={nextSteps}
                    onChange={e => setNextSteps(e.target.value)}
                    placeholder="規劃下週/下月重點拜訪、跨部門支援需求..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            {/* HTML Export Card */}
            <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                  <FileCode2 className={`w-4 h-4 ${theme.accentText}`} />
                  <span>導出 HTML 報表</span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  勾選要一併代入的區塊，將產出可離線開啟或列印成 PDF 的獨立 HTML 簡報檔。
                </p>

                <div className="space-y-2.5 text-xs">
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
                    <input type="checkbox" checked={expSummary} onChange={e => setExpSummary(e.target.checked)} className="rounded text-blue-600" />
                    <span className="font-bold">當週／當月簡報內容卡片</span>
                  </label>
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
                    <input type="checkbox" checked={expFunnel} onChange={e => setExpFunnel(e.target.checked)} className="rounded text-blue-600" />
                    <span className="font-bold">當下 Sales Funnel (SVG 圖表)</span>
                  </label>
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
                    <input type="checkbox" checked={expPipeline} onChange={e => setExpPipeline(e.target.checked)} className="rounded text-blue-600" />
                    <span className="font-bold">Pipeline 表格清單 ({reportOpps.length} 案)</span>
                  </label>
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
                    <input type="checkbox" checked={expActivities} onChange={e => setExpActivities(e.target.checked)} className="rounded text-blue-600" />
                    <span className="font-bold">當期活動記錄 ({reportActivities.length} 筆)</span>
                  </label>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleExportHtml(false)}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold ${theme.primaryBtn}`}
                >
                  <FileCode2 className="w-4 h-4" />
                  <span>下載 HTML 報表</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportHtml(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold"
                >
                  <Printer className="w-4 h-4" />
                  <span>列印 / 另存 PDF</span>
                </button>
              </div>
            </div>
          </div>

          {/* Period Activities List (Compact) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                當期活動記錄（{reportStart} ~ {reportEnd} · 共 {reportActivities.length} 筆）
              </h3>
              <span className="text-[11px] text-slate-400">點擊活動可檢視詳情、編輯或刪除</span>
            </div>
            {reportActivities.length > 0 ? (
              <div className="space-y-2">
                {reportActivities.map(renderCompactActivityCard)}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">此期間尚無活動紀錄，可點擊右上角「新增活動」。</p>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: 活動歷程 (Default last 7 days, compact clickable cards)     */}
      {/* ================================================================= */}
      {pageTab === 'logs' && (
        <div className="space-y-4">
          {/* Collapsible Pending Tasks Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setShowPendingExpanded(prev => !prev)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
            >
              <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-white">
                <AlertCircle className="w-4 h-4 text-amber-500" />
                <span>待辦任務提醒</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                  {pendingTasks.length} 筆待處理
                </span>
              </div>
              {showPendingExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>
            {showPendingExpanded && (
              <div className="px-5 pb-4 pt-1 space-y-2 border-t border-slate-100 dark:border-slate-800">
                {pendingTasks.length > 0 ? (
                  pendingTasks.slice(0, 8).map(task => renderCompactActivityCard(task))
                ) : (
                  <p className="text-xs text-slate-400 py-3 text-center">目前沒有待處理任務</p>
                )}
              </div>
            )}
          </div>

          {/* Log Filters (Default 7 days) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {(
                  [
                    { id: '7d', label: '最近 7 天' },
                    { id: '30d', label: '最近 30 天' },
                    { id: 'all', label: '全部' },
                    { id: 'custom', label: '自訂' },
                  ] as const
                ).map(r => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => applyLogRangePreset(r.id)}
                    className={`px-3 py-1 rounded-lg font-bold transition ${
                      logRangePreset === r.id
                        ? `bg-white dark:bg-slate-950 ${theme.accentText} shadow-xs`
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              {logRangePreset !== 'all' && (
                <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1">
                  <input
                    type="date"
                    value={logStart}
                    onChange={e => {
                      setLogRangePreset('custom');
                      setLogStart(e.target.value);
                    }}
                    className="bg-transparent font-semibold outline-none"
                  />
                  <span className="text-slate-400">~</span>
                  <input
                    type="date"
                    value={logEnd}
                    onChange={e => {
                      setLogRangePreset('custom');
                      setLogEnd(e.target.value);
                    }}
                    className="bg-transparent font-semibold outline-none"
                  />
                </div>
              )}

              {currentUser?.role !== 'AM' && (
                <select
                  value={logUserFilter}
                  onChange={e => setLogUserFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  <option value="">全部人員</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}

              <CompanyCombobox
                companies={companies}
                value={logCompanyFilter}
                onChange={setLogCompanyFilter}
                allowEmpty
                emptyLabel="所有客戶公司"
                ariaLabel="篩選客戶公司"
                size="sm"
                className="w-44 sm:w-52"
                priorityIds={opportunities.map(o => o.companyId).filter(Boolean)}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const headers = ['活動類型', '狀態', '關聯商機', '負責人', '日期時間', '內容'];
                const rows = logActivities.map(a => [
                  a.type,
                  a.isCompleted ? '已完成' : '待處理',
                  oppMap.get(a.opportunityId)?.title || '',
                  userMap.get(a.userId)?.name || '',
                  a.dueDate,
                  a.description,
                ]);
                exportToCsv(`ARM_活動歷程_${getLocalTodayIso()}.csv`, headers, rows);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>匯出 CSV</span>
            </button>
          </div>

          {/* Compact Activity List (no right-side edit/delete buttons) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                活動紀錄 ({logActivities.length} 筆)
              </h3>
              <span className="text-[11px] text-slate-400">
                點擊任一活動檢視完整內容、聯絡人與編輯／刪除操作
              </span>
            </div>
            {logActivities.length > 0 ? (
              <div className="space-y-2">
                {logActivities.map(renderCompactActivityCard)}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-8">
                此時間範圍內無活動紀錄（可切換為「最近 30 天」或「全部」檢視）。
              </p>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Unified Activity Detail / Edit / Create Modal                      */}
      {/* ================================================================= */}
      <ModalDialog
        open={isActModalOpen}
        onClose={() => setIsActModalOpen(false)}
        ariaLabelledBy={modalTitleId}
        lightDismiss
        className="max-w-lg"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl w-full relative text-slate-800 dark:text-slate-100">
          <button
            type="button"
            onClick={() => setIsActModalOpen(false)}
            aria-label="關閉視窗"
            className="absolute right-5 top-5 p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 rounded-xl"
          >
            <X className="w-4 h-4" />
          </button>

          {actModalMode === 'view' && selectedAct ? (() => {
            const opp = oppMap.get(selectedAct.opportunityId);
            const owner = userMap.get(selectedAct.userId);
            const company = opp ? compMap.get(opp.companyId) : undefined;
            const contacts = company ? allContacts.filter(c => c.companyId === company.id) : [];
            const typeCfg = activityTypes.find(t => t.name === selectedAct.type);
            const linkedTrip = MODULES.travel
              ? travelRequests.find(t => t.activityId === selectedAct.id && t.status !== 'VOIDED')
              : undefined;
            const linkedClaim = linkedTrip
              ? expenseClaims.find(c => c.travelRequestId === linkedTrip.id)
              : undefined;

            return (
              <div className="space-y-4">
                <div className="pr-8">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {selectedAct.type}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        selectedAct.isCompleted
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {selectedAct.isCompleted ? '已完成' : '待處理'}
                    </span>
                  </div>
                  <h1 id={modalTitleId} className="text-base font-extrabold text-slate-900 dark:text-white">
                    活動詳情
                  </h1>
                </div>

                <div className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 text-xs font-semibold leading-relaxed whitespace-pre-wrap">
                  {selectedAct.description}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
                    <span className="text-[10px] font-bold text-slate-400">日期與時間</span>
                    <p className="font-mono font-bold mt-0.5">{selectedAct.dueDate}</p>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
                    <span className="text-[10px] font-bold text-slate-400">負責人</span>
                    <p className="font-bold mt-0.5">{owner?.name || '未指派'}</p>
                  </div>
                </div>

                {opp && (
                  <div className="p-3.5 rounded-2xl bg-indigo-50/40 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-900/50 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-indigo-500" /> 關聯商機
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          sessionStorage.setItem('autofocus_company_id', opp.companyId);
                          setActiveTab?.('pipeline');
                          setIsActModalOpen(false);
                        }}
                        className="text-[10px] font-extrabold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        前往 Pipeline →
                      </button>
                    </div>
                    <p className="font-extrabold">{opp.title}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      預估月營收：{formatUsd(opp.amount)} · 贏率 {opp.winProbability}%
                    </p>
                  </div>
                )}

                {company && (
                  <div className="space-y-1.5 text-xs">
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-sky-500" /> 客戶聯絡窗口 ({company.name})
                    </span>
                    {contacts.length > 0 ? (
                      <div className="space-y-1.5 max-h-28 overflow-y-auto">
                        {contacts.map(c => (
                          <div key={c.id} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div>
                              <p className="font-bold">{c.name}</p>
                              <p className="text-[10px] text-slate-400 font-mono">{c.email}</p>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500">{c.phone}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">無聯絡窗口資料</p>
                    )}
                  </div>
                )}

                {MODULES.travel && (typeCfg?.supportsTravel || linkedTrip) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    {linkedTrip ? (
                      <>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${TRAVEL_STATUS_META[linkedTrip.status].badgeClass}`}>
                          出差單 {linkedTrip.tripNo} · {TRAVEL_STATUS_META[linkedTrip.status].label}
                        </span>
                        {linkedClaim && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/10 text-emerald-600">
                            已建報銷單
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setBriefingTrip(linkedTrip)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-bold"
                        >
                          <FileText className="w-3 h-3" /> 出差簡報
                        </button>
                        {isTravelClaimableStatus(linkedTrip.status) && (
                          <button
                            type="button"
                            onClick={() => setClaimTrip(linkedTrip)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold"
                          >
                            <Receipt className="w-3 h-3" /> 費用報銷
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const parts = (selectedAct.dueDate || '').split(' ');
                          setTripPrefill({
                            domain: 'BD',
                            companyId: opp?.companyId,
                            opportunityId: selectedAct.opportunityId,
                            activityId: selectedAct.id,
                            reason: selectedAct.description,
                            startDate: parts[0] || undefined,
                            startTime: parts[1]?.slice(0, 5) || undefined,
                          });
                          setTripModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold"
                      >
                        <Plane className="w-3.5 h-3.5" /> 發起出差申請
                      </button>
                    )}
                  </div>
                )}

                {/* Integrated Actions Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleDeleteActivity(selectedAct.id)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 text-xs font-bold"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 刪除
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(selectedAct)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {selectedAct.isCompleted ? <Square className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                      <span>{selectedAct.isCompleted ? '改回待處理' : '標記完成'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchToEditMode(selectedAct)}
                      className={`inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-bold ${theme.primaryBtn}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" /> 編輯
                    </button>
                  </div>
                </div>
              </div>
            );
          })() : (
            <form onSubmit={handleSaveActivity} className="space-y-4 text-xs">
              <h1 id={modalTitleId} className="text-base font-extrabold text-slate-900 dark:text-white pr-8">
                {actModalMode === 'edit' ? '編輯活動紀錄' : '新增活動紀錄'}
              </h1>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">關聯商機 *</label>
                <select
                  required
                  value={formOppId}
                  onChange={e => setFormOppId(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                >
                  {opportunities.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">活動類型 *</label>
                  <select
                    value={formType}
                    onChange={e => setFormType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                  >
                    {activityTypes.map(t => (
                      <option key={t.id} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">負責人員 *</label>
                  <select
                    value={formUserId}
                    disabled={currentUser?.role === 'AM'}
                    onChange={e => setFormUserId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                  >
                    {users.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">日期與時間 *</label>
                <input
                  type="datetime-local"
                  required
                  value={formDueDate}
                  onChange={e => setFormDueDate(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">活動內容描述 *</label>
                <textarea
                  required
                  rows={4}
                  value={formDesc}
                  onChange={e => setFormDesc(e.target.value)}
                  placeholder="輸入具體聯繫內容、會議重點或待辦事項..."
                  className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formCompleted}
                  onChange={e => setFormCompleted(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600"
                />
                <span className="font-bold">標記此活動已完成</span>
              </label>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                {actModalMode === 'edit' && selectedAct ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteActivity(selectedAct.id)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-rose-200 text-rose-600 font-bold"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 刪除
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (actModalMode === 'edit' && selectedAct ? setActModalMode('view') : setIsActModalOpen(false))}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold"
                  >
                    {actModalMode === 'edit' ? '返回檢視' : '取消'}
                  </button>
                  <button type="submit" className={`px-5 py-2 rounded-xl font-bold ${theme.primaryBtn}`}>
                    儲存
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </ModalDialog>

      {/* Historical Periodic Reports Modal */}
      <ModalDialog
        open={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        ariaLabelledBy={historyModalTitleId}
        lightDismiss
        className="max-w-lg"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h1 id={historyModalTitleId} className="text-base font-extrabold flex items-center gap-2">
              <History className="w-4 h-4 text-blue-500" />
              <span>歷史週月報紀錄</span>
            </h1>
            <button type="button" onClick={() => setIsHistoryOpen(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
          {currentReportHistory.length === 0 ? (
            <p className="text-slate-400 text-center py-6">尚無已儲存的週月報紀錄。</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {currentReportHistory.map(r => (
                <div
                  key={r.id}
                  onClick={() => {
                    setPeriodPreset('custom');
                    setReportStart(r.startDate);
                    setReportEnd(r.endDate);
                    setReportPeriodLabel(r.periodLabel);
                    setIsHistoryOpen(false);
                  }}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 hover:border-blue-400 cursor-pointer flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-extrabold text-slate-800 dark:text-slate-100">{r.title}</p>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                      {r.startDate} ~ {r.endDate} · 更新 {r.updatedAt}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async e => {
                      e.stopPropagation();
                      await db.deletePeriodicReport(r.id);
                      await loadData();
                      notify('已刪除報表紀錄', 'success');
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-500"
                    title="刪除紀錄"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </ModalDialog>

      {/* M1 Travel Modals */}
      {MODULES.travel && (
        <>
          <TravelRequestModal
            open={tripModalOpen}
            onClose={() => setTripModalOpen(false)}
            mode="create"
            domain="BD"
            prefill={tripPrefill}
            companies={companies}
            opportunities={opportunities}
            users={users}
            options={travelOptions}
            onSaved={savedTrip => {
              bumpDataVersion();
              notify(`已為活動建立出差申請單 ${savedTrip.tripNo}`, 'success');
            }}
          />
          <TravelBriefingModal
            open={Boolean(briefingTrip)}
            onClose={() => setBriefingTrip(null)}
            trip={briefingTrip}
            users={users}
            companies={companies}
            contacts={allContacts}
            opportunities={opportunities}
            stages={stages}
            productLines={productLines}
            activities={allActivities}
            options={travelOptions}
          />
          <ExpenseClaimModal
            open={Boolean(claimTrip)}
            onClose={() => setClaimTrip(null)}
            initialTrip={claimTrip}
            availableTrips={travelRequests}
            companies={companies}
            opportunities={opportunities}
            options={travelOptions}
            users={users}
            onSaved={() => {
              bumpDataVersion();
              notify('出差費用報銷單已儲存', 'success');
            }}
          />
        </>
      )}
    </div>
  );
};
