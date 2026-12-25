import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderTree,
  History,
  Paperclip,
  Plane,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { CompanyCombobox } from '../../components/CompanyCombobox';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import { DOMAIN_LIST, DOMAIN_META, type ArmDomain } from '../../config/domains';
import {
  canUserApproveTravel,
  db,
  getEligibleSalesReps,
  getVisibleOrgsForUser,
  type Activity,
  type Company,
  type Contact,
  type Opportunity,
  type Organization,
  type ProductLine,
  type RoleConfig,
  type Stage,
  type User,
} from '../../services/db';
import { ExpenseClaimModal } from './ExpenseClaimModal';
import {
  downloadExpenseClaimHtml,
  printExpenseClaimPdf,
  type ExpenseReportData,
} from './expenseExportGenerator';
import { TravelBriefingModal } from './TravelBriefingModal';
import { TravelRequestModal } from './TravelRequestModal';
import { travelDb } from './travelDb';
import { exportTravelRequestsToCsv, exportTravelRequestsToJson } from './travelExport';
import {
  EXPENSE_STATUS_META,
  TRAVEL_STATUS_META,
  computeTotalTwdAmount,
  formatLocalCurrencyAmount,
  formatTotalsByCurrency,
  getTripApproverIds,
  hasUserApprovedTrip,
  isTravelClaimableStatus,
  needsUserApprovalOnTrip,
  resolveTravelLocationLabel,
  type ExpenseClaim,
  type TravelOptionItem,
  type TravelRequest,
  type TravelStatus,
} from './types';

export const TravelExpenseHub: React.FC = () => {
  const { currentUser } = useAuth();
  const { theme, dataVersion, bumpDataVersion, activeDomain } = useLayout();
  const { notify, confirm } = useFeedback();
  const voidModalTitleId = useId();
  const revModalTitleId = useId();

  // Slicers
  const [domainFilter, setDomainFilter] = useState<ArmDomain | 'ALL'>(() => activeDomain || 'ALL');
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [statusFilter, setStatusFilter] = useState<TravelStatus | 'ALL'>('ALL');
  const [subView, setSubView] = useState<'trips' | 'approvals' | 'claims'>(() => {
    try {
      const requested = sessionStorage.getItem('travel_initial_subview');
      if (requested === 'approvals' || requested === 'trips' || requested === 'claims') {
        sessionStorage.removeItem('travel_initial_subview');
        return requested;
      }
    } catch {
      // ignore storage errors
    }
    return 'trips';
  });
  const [includeCrmExportCols, setIncludeCrmExportCols] = useState(true);
  const [approvalComments, setApprovalComments] = useState<Record<string, string>>({});

  // Master & Module Data
  const [trips, setTrips] = useState<TravelRequest[]>([]);
  const [allPendingTrips, setAllPendingTrips] = useState<TravelRequest[]>([]);
  const [allApprovalHistoryTrips, setAllApprovalHistoryTrips] = useState<TravelRequest[]>([]);
  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [options, setOptions] = useState<TravelOptionItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);

  // Modals State
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripModalMode, setTripModalMode] = useState<'create' | 'edit' | 'revise'>('create');
  const [activeTrip, setActiveTrip] = useState<TravelRequest | null>(null);

  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [activeTripForClaim, setActiveTripForClaim] = useState<TravelRequest | null>(null);
  const [activeClaim, setActiveClaim] = useState<ExpenseClaim | null>(null);

  const [briefingModalOpen, setBriefingModalOpen] = useState(false);
  const [activeTripForBriefing, setActiveTripForBriefing] = useState<TravelRequest | null>(null);

  const [voidTargetTrip, setVoidTargetTrip] = useState<TravelRequest | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [revHistoryTrip, setRevHistoryTrip] = useState<TravelRequest | null>(null);

  const loadData = async () => {
    if (!currentUser) return;
    try {
      const filters = {
        domain: subView === 'approvals' ? 'ALL' as const : domainFilter,
        orgId: selectedOrgId || undefined,
        userId: selectedUserId || undefined,
        companyId: selectedCompanyId || undefined,
        status: statusFilter,
      };
      const [
        tripRes,
        allTripsRes,
        claimRes,
        optRes,
        usrRes,
        orgRes,
        roleRes,
        compRes,
        contRes,
        oppRes,
        stgRes,
        plRes,
        actRes,
      ] = await Promise.all([
        travelDb.getTravelRequests(currentUser.role, currentUser.id, filters),
        travelDb.getTravelRequests(currentUser.role, currentUser.id),
        travelDb.getExpenseClaims(currentUser.role, currentUser.id, {
          domain: subView === 'approvals' ? 'ALL' : domainFilter,
          orgId: filters.orgId,
          userId: filters.userId,
          companyId: filters.companyId,
        }),
        travelDb.getTravelOptions(),
        db.getUsers(),
        db.getOrganizations(),
        db.getRoleConfigs(),
        db.getCompanies(),
        db.getContacts(),
        db.getOpportunities(currentUser.role, currentUser.id, { includeCollaborations: true }),
        db.getStages(false),
        db.getProductLines(),
        db.getActivities(),
      ]);

      setTrips(tripRes);
      setAllPendingTrips(allTripsRes.filter(t => t.status === 'PENDING_APPROVAL'));
      setAllApprovalHistoryTrips(
        allTripsRes
          .filter(t => t.status === 'APPROVED' || t.status === 'REJECTED')
          .slice(0, 20)
      );
      setClaims(claimRes);
      setOptions(optRes);
      setUsers(usrRes);
      setOrgs(orgRes);
      setRoleConfigs(roleRes);
      setCompanies(compRes);
      setContacts(contRes);
      setOpportunities(oppRes);
      setStages(stgRes);
      setProductLines(plRes);
      setActivities(actRes);
    } catch (err) {
      console.error('Failed to load travel hub data', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser, domainFilter, subView, selectedOrgId, selectedUserId, selectedCompanyId, statusFilter, dataVersion]);

  const isApprover = useMemo(
    () => canUserApproveTravel(currentUser, roleConfigs),
    [currentUser, roleConfigs]
  );

  const myPendingApprovals = useMemo(() => {
    if (!currentUser) return [];
    return allPendingTrips.filter(t => needsUserApprovalOnTrip(t, currentUser, roleConfigs));
  }, [allPendingTrips, currentUser, roleConfigs]);

  const showApprovalsTab = isApprover || myPendingApprovals.length > 0;

  const visibleOrgs = useMemo(() => {
    if (!currentUser) return [];
    return getVisibleOrgsForUser(orgs, users, currentUser.role, currentUser.id);
  }, [orgs, users, currentUser]);

  const eligibleReps = useMemo(() => {
    if (!currentUser) return [];
    return getEligibleSalesReps(
      orgs,
      users,
      currentUser.role,
      currentUser.id,
      selectedOrgId || undefined
    );
  }, [orgs, users, currentUser, selectedOrgId]);

  const optionById = useMemo(() => new Map(options.map(o => [o.id, o])), [options]);
  const companyMap = useMemo(() => new Map(companies.map(c => [c.id, c])), [companies]);
  const oppMap = useMemo(() => new Map(opportunities.map(o => [o.id, o])), [opportunities]);
  const userMap = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);

  const exportContext = useMemo(() => {
    const oppTitles = new Map(opportunities.map(o => [o.id, o.title]));
    for (const t of trips) {
      if (t.opportunityId && t.opportunityTitle && !oppTitles.has(t.opportunityId)) {
        oppTitles.set(t.opportunityId, t.opportunityTitle);
      }
    }
    return {
      companyNames: new Map(companies.map(c => [c.id, c.name])),
      oppTitles,
      userNames: new Map(users.map(u => [u.id, u.name])),
      optionById,
    };
  }, [companies, opportunities, trips, users, optionById]);

  // KPI metrics
  const kpi = useMemo(() => {
    const activeTrips = trips.filter(t => isTravelClaimableStatus(t.status));
    const pendingCount = trips.filter(t => t.status === 'PENDING_APPROVAL').length;
    const claimedTripIds = new Set(claims.map(c => c.travelRequestId));
    const pendingClaimTrips = activeTrips.filter(t => !claimedTripIds.has(t.id));

    const combinedTotals: Record<string, number> = {};
    for (const claim of claims) {
      for (const [cur, amt] of Object.entries(claim.totalsByCurrency || {})) {
        combinedTotals[cur] = (combinedTotals[cur] || 0) + amt;
      }
    }

    return {
      totalTrips: trips.length,
      pendingApprovalCount: pendingCount,
      pendingClaimCount: pendingClaimTrips.length,
      claimsCount: claims.length,
      totalExpenseText: formatTotalsByCurrency(combinedTotals),
    };
  }, [trips, claims]);

  const handleApproveTrip = async (trip: TravelRequest) => {
    if (!currentUser) return;
    try {
      const comment = approvalComments[trip.id] || '';
      const updated = await travelDb.approveTravelRequest(trip, currentUser, comment);
      setApprovalComments(prev => {
        const next = { ...prev };
        delete next[trip.id];
        return next;
      });
      bumpDataVersion();
      if (updated.status === 'APPROVED') {
        const count = getTripApproverIds(updated).length;
        notify(
          count > 1
            ? `已核准出差單 ${trip.tripNo}（全體主管確認完成）`
            : `已核准出差單 ${trip.tripNo}`,
          'success'
        );
      } else {
        const total = getTripApproverIds(updated).length;
        const done = (updated.approvedByUserIds || []).length;
        notify(`您已完成確認 ${trip.tripNo}（${done}/${total}），等待其餘主管確認`, 'success');
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '核准失敗', 'error');
    }
  };

  const handleRejectTrip = async (trip: TravelRequest) => {
    if (!currentUser) return;
    const reason = (approvalComments[trip.id] || '').trim();
    if (!reason) {
      notify('退回出差申請時，請先於意見欄填寫退回原因', 'warning');
      return;
    }
    try {
      await travelDb.rejectTravelRequest(trip, currentUser, reason);
      setApprovalComments(prev => {
        const next = { ...prev };
        delete next[trip.id];
        return next;
      });
      bumpDataVersion();
      notify(`已退回出差單 ${trip.tripNo}`, 'warning');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '退回失敗', 'error');
    }
  };

  const handleCopyApprovalNotice = async (trip: TravelRequest) => {
    const applicant = userMap.get(trip.userId);
    const pendingApproverNames = getTripApproverIds(trip)
      .filter(id => !hasUserApprovedTrip(trip, id))
      .map(id => userMap.get(id)?.name)
      .filter(Boolean)
      .join('、');
    const dep = resolveTravelLocationLabel(
      trip.departureLocationId,
      trip.departureLocationCustom,
      optionById
    );
    const dst = resolveTravelLocationLabel(
      trip.destinationLocationId,
      trip.destinationLocationCustom,
      optionById
    );
    const opp = oppMap.get(trip.opportunityId);
    const domMeta = DOMAIN_META[trip.domain || 'BD'];
    const msg = [
      `【ARM 出差簽核通知】`,
      `${pendingApproverNames ? `${pendingApproverNames} 您好，` : ''}請協助進入 ARM 系統「出差與報銷 → 出差簽核區」審核以下申請：`,
      `• 單號：${trip.tripNo} (${domMeta.name})`,
      `• 申請人：${applicant?.name || ''} (${trip.employeeId})`,
      `• 期間：${trip.startDate} ${trip.startTime} ~ ${trip.endDate} ${trip.endTime}`,
      `• 路線：${dep} → ${dst}`,
      `• 關聯${domMeta.entityLabel}：${opp?.title || trip.opportunityTitle || '—'}`,
      `• 事由：${trip.reason}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      notify('已複製簽核通知訊息，可直接貼至 Teams / Line 通知主管', 'success');
    } catch {
      notify('複製失敗，請手動複製單號通知主管', 'error');
    }
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !voidTargetTrip) return;
    if (!voidReason.trim()) {
      notify('請輸入作廢原因', 'warning');
      return;
    }
    try {
      await travelDb.voidTravelRequest(voidTargetTrip, voidReason, currentUser);
      setVoidTargetTrip(null);
      setVoidReason('');
      bumpDataVersion();
      notify(`出差單 ${voidTargetTrip.tripNo} 已作廢並保留紀錄`, 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '作廢失敗', 'error');
    }
  };

  const handleDeleteDraft = async (trip: TravelRequest) => {
    const ok = await confirm({
      title: `確認刪除草稿 ${trip.tripNo}？`,
      message: '僅草稿狀態可直接刪除；已立單請改用「作廢」。',
      confirmLabel: '刪除草稿',
      tone: 'danger',
    });
    if (!ok) return;
    await travelDb.deleteDraftTravelRequest(trip.id);
    bumpDataVersion();
    notify('已刪除出差草稿', 'success');
  };

  const handleDeleteClaim = async (claim: ExpenseClaim) => {
    const ok = await confirm({
      title: `確認刪除報銷單 (${claim.tripNo})？`,
      message: '刪除後無法還原該筆費用報銷明細。',
      confirmLabel: '確認刪除',
      tone: 'danger',
    });
    if (!ok) return;
    await travelDb.deleteExpenseClaim(claim.id);
    bumpDataVersion();
    notify('已刪除費用報銷單', 'success');
  };

  const buildExpenseReportData = (claim: ExpenseClaim): ExpenseReportData => {
    const trip = trips.find(t => t.id === claim.travelRequestId);
    const applicant = userMap.get(claim.userId);
    const orgName = orgs.find(o => o.id === claim.orgId)?.name;
    return {
      claim,
      trip,
      applicant,
      company: companyMap.get(claim.companyId),
      opportunity: oppMap.get(claim.opportunityId),
      orgName,
      resolvedLabels: trip
        ? {
            tripCategory: optionById.get(trip.tripCategoryId)?.label,
            departure: resolveTravelLocationLabel(
              trip.departureLocationId,
              trip.departureLocationCustom,
              optionById
            ),
            destination: resolveTravelLocationLabel(
              trip.destinationLocationId,
              trip.destinationLocationCustom,
              optionById
            ),
          }
        : undefined,
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Slicers */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
              <Plane className={`w-4 h-4 ${theme.accentText}`} />
              <span>出差申請與費用報銷管理 (Trip Request & Expense)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              管理出差申請單、異動與作廢紀錄、個人出差報銷子表、HTML/PDF 出差簡報附件與 CSV/JSON 系統導出。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCrmExportCols}
                onChange={e => setIncludeCrmExportCols(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>匯出附帶 CRM 客戶/商機與狀態欄</span>
            </label>

            <button
              type="button"
              onClick={() => {
                exportTravelRequestsToCsv(trips, exportContext, includeCrmExportCols);
                notify(`已匯出 ${trips.length} 筆出差單 CSV`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-bold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> 匯出 CSV
            </button>

            <button
              type="button"
              onClick={() => {
                exportTravelRequestsToJson(trips, exportContext, includeCrmExportCols);
                notify(`已匯出 ${trips.length} 筆出差單 JSON`, 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-bold"
            >
              <FileJson className="w-3.5 h-3.5 text-amber-600" /> 匯出 JSON
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTrip(null);
                setTripModalMode('create');
                setTripModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold ${theme.primaryBtn}`}
            >
              <Plus className="w-4 h-4" /> 新增出差申請
            </button>
          </div>
        </div>

        {/* Filter Slicers */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          {subView !== 'approvals' && (
            <select
              value={domainFilter}
              onChange={e => setDomainFilter(e.target.value as ArmDomain | 'ALL')}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
            >
              <option value="ALL">全部領域 (BD/產品/營運)</option>
              {DOMAIN_LIST.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.id})
                </option>
              ))}
            </select>
          )}

          {currentUser?.role !== 'AM' && (
            <div className="flex items-center gap-1.5">
              <FolderTree className={`w-4 h-4 ${theme.accentText}`} />
              <select
                value={selectedOrgId}
                onChange={e => setSelectedOrgId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
              >
                <option value="">(所有部門)</option>
                {visibleOrgs.map(o => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {currentUser?.role !== 'AM' && eligibleReps.length > 0 && (
            <div className="flex items-center gap-1.5">
              <UserIcon className={`w-4 h-4 ${theme.accentText}`} />
              <select
                value={selectedUserId}
                onChange={e => setSelectedUserId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
              >
                <option value="">全部申請人 ({eligibleReps.length})</option>
                {eligibleReps.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name} {u.employeeId ? `(${u.employeeId})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <Building2 className={`w-4 h-4 ${theme.accentText} flex-shrink-0`} aria-hidden="true" />
            <CompanyCombobox
              companies={companies}
              value={selectedCompanyId}
              onChange={setSelectedCompanyId}
              allowEmpty
              emptyLabel="(所有客戶公司)"
              ariaLabel="篩選客戶公司"
              size="sm"
              className="w-44 sm:w-52"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as TravelStatus | 'ALL')}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
          >
            <option value="ALL">全部單據狀態</option>
            <option value="PENDING_APPROVAL">待主管簽核</option>
            <option value="APPROVED">已核准</option>
            <option value="REJECTED">退回修改</option>
            <option value="DRAFT">草稿</option>
            <option value="ACTIVE">已立單 (舊)</option>
            <option value="REVISED">已異動</option>
            <option value="VOIDED">已作廢</option>
          </select>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">出差申請單總數</span>
          <p className="text-xl font-black mt-1">{kpi.totalTrips} 筆</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">待主管簽核</span>
          <p className="text-xl font-black mt-1 text-violet-600 dark:text-violet-400">
            {kpi.pendingApprovalCount} 筆
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">待申請費用報銷</span>
          <p className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
            {kpi.pendingClaimCount} 筆
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <span className="text-[10px] font-bold text-slate-400 uppercase">已登錄報銷彙總 ({kpi.claimsCount} 單)</span>
          <p className="text-base font-black mt-1.5 text-emerald-600 dark:text-emerald-400 truncate">
            {kpi.totalExpenseText}
          </p>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setSubView('trips')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              subView === 'trips'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            出差申請單 ({trips.length})
          </button>
          {showApprovalsTab && (
            <button
              type="button"
              onClick={() => setSubView('approvals')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                subView === 'approvals'
                  ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>出差簽核區</span>
              {myPendingApprovals.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                  {myPendingApprovals.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubView('claims')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              subView === 'claims'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            費用報銷單 ({claims.length})
          </button>
        </div>

        {subView === 'claims' && (
          <button
            type="button"
            onClick={() => {
              setActiveTripForClaim(null);
              setActiveClaim(null);
              setClaimModalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold ${theme.primaryBtn}`}
          >
            <Receipt className="w-3.5 h-3.5" /> 選擇出差單新增報銷
          </button>
        )}
      </div>

      {/* View 1: Travel Requests List */}
      {subView === 'trips' && (
        <div className="space-y-3">
          {trips.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-400">
              目前篩選條件下尚無出差申請單，請點擊右上角「新增出差申請」或從 Pipeline / Activities 發起。
            </div>
          ) : (
            trips.map(trip => {
              const comp = companyMap.get(trip.companyId);
              const opp = oppMap.get(trip.opportunityId);
              const applicant = userMap.get(trip.userId);
              const domMeta = DOMAIN_META[trip.domain || 'BD'];
              const catLabel = optionById.get(trip.tripCategoryId)?.label || '未設定';
              const depLabel =
                resolveTravelLocationLabel(
                  trip.departureLocationId,
                  trip.departureLocationCustom,
                  optionById
                ) || '—';
              const dstLabel =
                resolveTravelLocationLabel(
                  trip.destinationLocationId,
                  trip.destinationLocationCustom,
                  optionById
                ) || '—';
              const advLabel =
                optionById.get(trip.advanceCurrencyId)?.code ||
                optionById.get(trip.advanceCurrencyId)?.label ||
                '';
              const statusMeta = TRAVEL_STATUS_META[trip.status];
              const tripClaims = claims.filter(c => c.travelRequestId === trip.id);
              const isVoided = trip.status === 'VOIDED';
              const isClaimable = isTravelClaimableStatus(trip.status);

              return (
                <div
                  key={trip.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs space-y-3 ${
                    isVoided
                      ? 'border-rose-200/80 dark:border-rose-900/50 opacity-75'
                      : trip.status === 'PENDING_APPROVAL'
                      ? 'border-violet-200 dark:border-violet-800/60'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
                          {trip.tripNo}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${domMeta.badgeClass}`}>
                          {domMeta.name}
                        </span>
                        {trip.isCrossOrgSupport && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                            跨部支援
                          </span>
                        )}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                          v{trip.revisionNo || 1}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          {catLabel} · {depLabel} → {dstLabel}
                        </span>
                        {tripClaims.length > 0 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            已報銷 {tripClaims.length} 筆
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                        {comp?.name || '內部專案／未指定'} — {opp?.title || trip.opportunityTitle || `未知${domMeta.entityLabel}`}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{trip.reason}</p>
                      {trip.approvalComment && trip.status !== 'PENDING_APPROVAL' && (
                        <p className={`text-xs font-semibold ${trip.status === 'REJECTED' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          主管簽核意見：{trip.approvalComment}
                        </p>
                      )}
                      {isVoided && trip.voidReason && (
                        <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                          作廢原因：{trip.voidReason}
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTripForBriefing(trip);
                          setBriefingModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-bold hover:bg-violet-100"
                      >
                        <FileText className="w-3.5 h-3.5" /> 出差簡報
                      </button>

                      {trip.status === 'PENDING_APPROVAL' && (
                        <button
                          type="button"
                          onClick={() => handleCopyApprovalNotice(trip)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold hover:bg-sky-100"
                          title="公司郵件擋信時，可複製此訊息貼至 Teams/Line 通知主管進系統簽核"
                        >
                          <Copy className="w-3.5 h-3.5" /> 複製通知給主管
                        </button>
                      )}

                      {isClaimable && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTripForClaim(trip);
                            setActiveClaim(null);
                            setClaimModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold hover:bg-emerald-100"
                        >
                          <Receipt className="w-3.5 h-3.5" /> 費用申請
                        </button>
                      )}

                      {(trip.status === 'DRAFT' || trip.status === 'REJECTED') && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTrip(trip);
                            setTripModalMode('edit');
                            setTripModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> {trip.status === 'REJECTED' ? '修改重送' : '編輯草稿'}
                        </button>
                      )}

                      {!isVoided && trip.status !== 'DRAFT' && trip.status !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTrip(trip);
                            setTripModalMode('revise');
                            setTripModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> 異動
                        </button>
                      )}

                      {(trip.revisions || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setRevHistoryTrip(trip)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold hover:bg-slate-50"
                        >
                          <History className="w-3.5 h-3.5" /> 紀錄 ({trip.revisions.length})
                        </button>
                      )}

                      {trip.status === 'DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(trip)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 font-bold hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 刪除
                        </button>
                      ) : !isVoided ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTargetTrip(trip);
                            setVoidReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 font-bold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Ban className="w-3.5 h-3.5" /> 作廢
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Metadata Bottom Line */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1 font-mono">
                      <Calendar className="w-3.5 h-3.5 text-sky-500" />
                      {trip.startDate} {trip.startTime} ~ {trip.endDate} {trip.endTime}
                    </span>
                    <span>
                      申請人：{applicant?.name || ''} (工號 {trip.employeeId})
                    </span>
                    {(() => {
                      const approverIds = getTripApproverIds(trip);
                      if (approverIds.length === 0) return null;
                      const doneCount = approverIds.filter(id => hasUserApprovedTrip(trip, id)).length;
                      return (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <span className="text-violet-600 dark:text-violet-400 font-semibold">
                            簽核主管{approverIds.length > 1 ? ` (${doneCount}/${approverIds.length})` : ''}：
                          </span>
                          {approverIds.map(aid => {
                            const u = userMap.get(aid);
                            const approved =
                              trip.status === 'APPROVED' || hasUserApprovedTrip(trip, aid);
                            return (
                              <span
                                key={aid}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  approved
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
                                }`}
                              >
                                {approved ? '✓ ' : '⏳ '}
                                {u?.name || aid}
                              </span>
                            );
                          })}
                        </span>
                      );
                    })()}
                    {trip.deputyEmployeeId && <span>代理人：{trip.deputyEmployeeId}</span>}
                    {trip.budgetSerialNo && <span className="font-mono">預算碼：{trip.budgetSerialNo}</span>}
                    {advLabel && (
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        預支：{advLabel} {(trip.advanceAmount ?? 0).toLocaleString()}
                      </span>
                    )}
                    {(trip.attachments || []).length > 0 && (
                      <span className="inline-flex flex-wrap items-center gap-1">
                        <Paperclip className="w-3 h-3 text-indigo-500" />
                        {(trip.attachments || []).map(att => {
                          const isDataUrl = att.url.startsWith('data:');
                          return (
                            <a
                              key={att.id}
                              href={att.url}
                              target={isDataUrl ? undefined : '_blank'}
                              rel={isDataUrl ? undefined : 'noopener noreferrer'}
                              download={isDataUrl ? att.name : undefined}
                              className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:underline text-[10px] font-bold truncate max-w-[160px]"
                              title={att.name}
                            >
                              {att.name}
                            </a>
                          );
                        })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* View 2: Approvals Hub (Cross-domain Supervisor Approval Center) */}
      {subView === 'approvals' && (
        <div className="space-y-6">
          <div className="bg-violet-50/70 dark:bg-violet-950/25 border border-violet-200 dark:border-violet-800/60 rounded-2xl p-4 text-xs text-violet-900 dark:text-violet-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 flex-shrink-0" />
              <span>
                <strong>跨領域出差簽核區：</strong>為解決公司郵件系統擋信問題，本區自動彙整「商機開發／產品專案／營運支援」所有待簽核單據，主管可直接於系統內核准或退回。
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-violet-600 text-white font-black text-[11px]">
              待簽核 {myPendingApprovals.length} 筆
            </span>
          </div>

          {myPendingApprovals.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-extrabold text-slate-800 dark:text-white">目前沒有待簽核的出差申請</p>
              <p className="text-xs text-slate-400">所有送審單據皆已完成簽核。</p>
            </div>
          ) : (
            <div className="space-y-4">
              {myPendingApprovals.map(trip => {
                const applicant = userMap.get(trip.userId);
                const comp = companyMap.get(trip.companyId);
                const opp = oppMap.get(trip.opportunityId);
                const domMeta = DOMAIN_META[trip.domain || 'BD'];
                const dep =
                  resolveTravelLocationLabel(
                    trip.departureLocationId,
                    trip.departureLocationCustom,
                    optionById
                  ) || '—';
                const dst =
                  resolveTravelLocationLabel(
                    trip.destinationLocationId,
                    trip.destinationLocationCustom,
                    optionById
                  ) || '—';
                const advCur = optionById.get(trip.advanceCurrencyId)?.label || '';
                const applicantOrg = orgs.find(o => o.id === trip.orgId)?.name || '未分配部門';

                return (
                  <div
                    key={trip.id}
                    className="bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-800/60 rounded-2xl p-5 shadow-xs space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-xs px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                            {trip.tripNo}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${domMeta.badgeClass}`}>
                            {domMeta.name}
                          </span>
                          {trip.isCrossOrgSupport && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                              跨部支援
                            </span>
                          )}
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                            待主管簽核 · v{trip.revisionNo || 1}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            申請人：<strong className="text-slate-800 dark:text-slate-100">{applicant?.name || ''}</strong>（{applicantOrg} · 工號 {trip.employeeId}）
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {comp?.name || '內部專案／事件'} — {opp?.title || trip.opportunityTitle || `未知${domMeta.entityLabel}`}
                        </h3>
                        <p className="text-xs text-slate-700 dark:text-slate-200">
                          <strong>出差事由：</strong>{trip.reason}
                        </p>
                        {trip.itinerary && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <strong>行程規劃：</strong>{trip.itinerary}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                          <span className="font-mono">📅 {trip.startDate} {trip.startTime} ~ {trip.endDate} {trip.endTime}</span>
                          <span>📍 {dep} → {dst}</span>
                          {advCur && (
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                              預支：{advCur} {(trip.advanceAmount ?? 0).toLocaleString()}
                            </span>
                          )}
                        </div>
                        {(trip.attachments || []).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                            <Paperclip className="w-3.5 h-3.5 text-indigo-500" />
                            <span className="font-bold text-slate-500 dark:text-slate-400">附件：</span>
                            {(trip.attachments || []).map(att => {
                              const isDataUrl = att.url.startsWith('data:');
                              return (
                                <a
                                  key={att.id}
                                  href={att.url}
                                  target={isDataUrl ? undefined : '_blank'}
                                  rel={isDataUrl ? undefined : 'noopener noreferrer'}
                                  download={isDataUrl ? att.name : undefined}
                                  className="px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 hover:underline text-[10px] font-bold"
                                >
                                  {att.name}
                                </a>
                              );
                            })}
                          </div>
                        )}
                        {(() => {
                          const approverIds = getTripApproverIds(trip);
                          if (approverIds.length <= 1) return null;
                          const doneCount = approverIds.filter(id => hasUserApprovedTrip(trip, id)).length;
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                              <span className="font-bold text-violet-600 dark:text-violet-400">
                                平行簽核進度 ({doneCount}/{approverIds.length})：
                              </span>
                              {approverIds.map(aid => {
                                const u = userMap.get(aid);
                                const done = hasUserApprovedTrip(trip, aid);
                                return (
                                  <span
                                    key={aid}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      done
                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                                        : 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border border-violet-500/20'
                                    }`}
                                  >
                                    {done ? '✓ ' : '⏳ '}
                                    {u?.name || aid}
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTripForBriefing(trip);
                          setBriefingModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 text-xs font-bold hover:bg-violet-100"
                      >
                        <FileText className="w-3.5 h-3.5" /> 檢視出差簡報
                      </button>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        placeholder="輸入簽核意見（退回時必填原因）..."
                        value={approvalComments[trip.id] || ''}
                        onChange={e =>
                          setApprovalComments(prev => ({ ...prev, [trip.id]: e.target.value }))
                        }
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRejectTrip(trip)}
                          className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30 hover:bg-rose-100 text-xs font-bold"
                        >
                          <XCircle className="w-4 h-4" /> 退回
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApproveTrip(trip)}
                          className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
                        >
                          <CheckCircle2 className="w-4 h-4" /> 核准
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Recent approval history */}
          {allApprovalHistoryTrips.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-extrabold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                近期已簽核紀錄 ({allApprovalHistoryTrips.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {allApprovalHistoryTrips.map(t => {
                  const applicant = userMap.get(t.userId);
                  const approver = t.approverUserId ? userMap.get(t.approverUserId) : undefined;
                  const meta = TRAVEL_STATUS_META[t.status];
                  return (
                    <div key={t.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold">{t.tripNo}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        <span className="text-slate-700 dark:text-slate-200 font-semibold">{applicant?.name}</span>
                        <span className="text-slate-400 truncate max-w-[260px]">{t.reason}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {approver ? `${approver.name} · ` : ''}{t.approvedAt || t.updatedAt}
                        {t.approvalComment ? `｜「${t.approvalComment}」` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* View 3: Expense Claims List */}
      {subView === 'claims' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase">
                <th className="px-4 py-3">出差單號 / 日期</th>
                <th className="px-4 py-3">申請人 / 客戶與商機</th>
                <th className="px-4 py-3">費用明細項目</th>
                <th className="px-4 py-3">金額彙總</th>
                <th className="px-4 py-3">狀態</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {claims.length > 0 ? (
                claims.map(claim => {
                  const comp = companyMap.get(claim.companyId);
                  const opp = oppMap.get(claim.opportunityId);
                  const linkedTrip = trips.find(t => t.id === claim.travelRequestId);
                  const usr = userMap.get(claim.userId);
                  const meta = EXPENSE_STATUS_META[claim.status];
                  const baseCur = (claim.baseCurrency || 'TWD').trim().toUpperCase();
                  const hasForeign = claim.items.some(
                    it => (it.currency || baseCur).trim().toUpperCase() !== baseCur
                  );
                  const localTotal =
                    typeof claim.totalTwdAmount === 'number'
                      ? claim.totalTwdAmount
                      : computeTotalTwdAmount(claim.items, claim.exchangeRates, baseCur);
                  return (
                    <tr key={claim.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                      <td className="px-4 py-3.5">
                        <p className="font-mono font-extrabold">{claim.tripNo}</p>
                        <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {claim.tripStartDateTime} ~ {claim.tripEndDateTime}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold">{comp?.name || '未知客戶'}</p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
                          {opp?.title || linkedTrip?.opportunityTitle || ''}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {usr?.name} ({claim.employeeId})
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <ul className="space-y-0.5">
                          {claim.items.map(it => (
                            <li key={it.id} className="text-[11px]">
                              <span className="font-bold">{it.categoryLabel}</span>:{' '}
                              <span className="font-mono">
                                {it.currency} {it.amount.toLocaleString()}
                              </span>
                              {(it.currency || baseCur).trim().toUpperCase() !== baseCur &&
                                typeof it.twdAmount === 'number' && (
                                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                                    {' '}
                                    (≈ {formatLocalCurrencyAmount(it.twdAmount, baseCur)})
                                  </span>
                                )}
                              {it.description && (
                                <span className="text-slate-400"> ({it.description})</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3.5 font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                        <div>{formatTotalsByCurrency(claim.totalsByCurrency)}</div>
                        {(hasForeign || typeof claim.totalTwdAmount === 'number') && localTotal > 0 && (
                          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                            ≈ {formatLocalCurrencyAmount(localTotal, baseCur)} (參考)
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              downloadExpenseClaimHtml(buildExpenseReportData(claim));
                              notify(`已下載 ${claim.tripNo} 費用報銷單 HTML`, 'success');
                            }}
                            title="下載 HTML"
                            aria-label="下載 HTML"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const ok = printExpenseClaimPdf(buildExpenseReportData(claim));
                              if (!ok) {
                                notify('瀏覽器封鎖了列印彈出視窗，請允許彈出視窗或改用下載 HTML 後列印', 'warning');
                              }
                            }}
                            title="列印 / 另存 PDF"
                            aria-label="列印 / 另存 PDF"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTripForClaim(null);
                              setActiveClaim(claim);
                              setClaimModalOpen(true);
                            }}
                            aria-label="編輯報銷單"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-sky-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteClaim(claim)}
                            aria-label="刪除報銷單"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400 italic">
                    尚未登錄任何費用報銷單，請從出差單點擊「費用申請」或點上方「選擇出差單新增報銷」。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <TravelRequestModal
        open={tripModalOpen}
        onClose={() => setTripModalOpen(false)}
        mode={tripModalMode}
        existingTrip={activeTrip}
        companies={companies}
        opportunities={opportunities}
        users={users}
        options={options}
        onSaved={() => {
          bumpDataVersion();
          notify('出差申請已儲存', 'success');
        }}
      />

      <ExpenseClaimModal
        open={claimModalOpen}
        onClose={() => setClaimModalOpen(false)}
        initialTrip={activeTripForClaim}
        existingClaim={activeClaim}
        availableTrips={trips}
        companies={companies}
        opportunities={opportunities}
        options={options}
        users={users}
        orgs={orgs}
        onSaved={() => {
          bumpDataVersion();
          notify('費用報銷單已儲存', 'success');
        }}
      />

      <TravelBriefingModal
        open={briefingModalOpen}
        onClose={() => setBriefingModalOpen(false)}
        trip={activeTripForBriefing}
        users={users}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        stages={stages}
        productLines={productLines}
        activities={activities}
        options={options}
      />

      {/* Void Confirmation Modal */}
      <ModalDialog
        open={Boolean(voidTargetTrip)}
        onClose={() => setVoidTargetTrip(null)}
        ariaLabelledBy={voidModalTitleId}
        lightDismiss
        className="max-w-md"
      >
        {voidTargetTrip && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 text-xs text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between">
              <h1 id={voidModalTitleId} className="text-base font-extrabold text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <Ban className="w-4 h-4" /> 作廢出差單 {voidTargetTrip.tripNo}
              </h1>
              <button
                type="button"
                onClick={() => setVoidTargetTrip(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              作廢後將保留原單號與歷史紀錄以供稽核追溯，但不可再進行異動或新增費用報銷。
            </p>
            <form onSubmit={handleConfirmVoid} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  作廢 / 取消原因 *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="例如：客戶改為線上視訊會議、取消差旅..."
                  value={voidReason}
                  onChange={e => setVoidReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVoidTargetTrip(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  確認作廢
                </button>
              </div>
            </form>
          </div>
        )}
      </ModalDialog>

      {/* Revision History Modal */}
      <ModalDialog
        open={Boolean(revHistoryTrip)}
        onClose={() => setRevHistoryTrip(null)}
        ariaLabelledBy={revModalTitleId}
        lightDismiss
        className="max-w-lg"
      >
        {revHistoryTrip && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4 text-xs text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between">
              <h1 id={revModalTitleId} className="text-base font-extrabold flex items-center gap-2">
                <History className="w-4 h-4 text-amber-500" />
                <span>異動與作廢歷程 · {revHistoryTrip.tripNo}</span>
              </h1>
              <button
                type="button"
                onClick={() => setRevHistoryTrip(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {(revHistoryTrip.revisions || []).map((rev, i) => (
                <div
                  key={i}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className={rev.action === 'VOID' ? 'text-rose-600' : 'text-amber-600'}>
                      v{rev.version} · {rev.action === 'VOID' ? '作廢取消' : '出差異動'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {rev.changedAt} · {rev.changedByName}
                    </span>
                  </div>
                  <p className="font-semibold">原因：{rev.reason}</p>
                  <p className="text-[11px] text-slate-400">{rev.snapshotSummary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
