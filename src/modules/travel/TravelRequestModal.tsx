import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Paperclip,
  Plane,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { ApproverPicker } from '../../components/ApproverPicker';
import { CompanyCombobox } from '../../components/CompanyCombobox';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import {
  canUserApproveTravel,
  db,
  generateId,
  normalizeOpportunityTitle,
  resolveDefaultApprovers,
  type Company,
  type Opportunity,
  type OpportunityTitleIndexEntry,
  type Organization,
  type RoleConfig,
  type User,
} from '../../services/db';
import { DOMAIN_META, type ArmDomain } from '../../config/domains';
import { getLocalDateOffsetIso, getLocalTodayIso } from '../../utils/dateUtils';
import { travelDb } from './travelDb';
import {
  CUSTOM_LOCATION_ID,
  TRAVEL_POLICY_NOTES,
  formatFileSize,
  getTripApproverIds,
  type TravelAttachmentLink,
  type TravelOptionItem,
  type TravelRequest,
} from './types';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  deleteTravelAttachment,
  uploadTravelAttachment,
} from './travelAttachmentService';

export interface TravelRequestModalPrefill {
  domain?: ArmDomain;
  companyId?: string;
  opportunityId?: string;
  activityId?: string;
  reason?: string;
  startDate?: string;
  startTime?: string;
}

interface TravelRequestModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit' | 'revise';
  domain?: ArmDomain;
  existingTrip?: TravelRequest | null;
  prefill?: TravelRequestModalPrefill;
  companies: Company[];
  opportunities: Opportunity[];
  users: User[];
  options: TravelOptionItem[];
  onSaved: (saved: TravelRequest) => void | Promise<void>;
}

const isValidHttpUrl = (val: string): boolean => {
  try {
    const u = new URL(val.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

export const TravelRequestModal: React.FC<TravelRequestModalProps> = ({
  open,
  onClose,
  mode,
  domain: propDomain,
  existingTrip,
  prefill,
  companies,
  opportunities,
  users,
  options,
  onSaved,
}) => {
  const { currentUser } = useAuth();
  const { theme, activeDomain } = useLayout();
  const { notify } = useFeedback();
  const titleId = useId();

  const effectiveDomain: ArmDomain =
    existingTrip?.domain || prefill?.domain || propDomain || activeDomain || 'BD';
  const domainMeta = DOMAIN_META[effectiveDomain];
  const isBD = effectiveDomain === 'BD';

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [approverUserIds, setApproverUserIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    Promise.all([db.getOrganizations(), db.getRoleConfigs()]).then(([o, r]) => {
      setOrgs(o);
      setRoleConfigs(r);
    });
  }, [open]);

  const eligibleApprovers = useMemo(() => {
    return users.filter(
      u => u.id !== (existingTrip?.userId || currentUser?.id) && canUserApproveTravel(u, roleConfigs)
    );
  }, [users, roleConfigs, existingTrip, currentUser]);

  const defaultApproverIdsForApplicant = useMemo(() => {
    const baseApplicant = existingTrip
      ? users.find(u => u.id === existingTrip.userId) || currentUser
      : currentUser;
    if (!baseApplicant) return [];
    return resolveDefaultApprovers(baseApplicant, users, orgs, roleConfigs).map(u => u.id);
  }, [existingTrip, users, currentUser, orgs, roleConfigs]);

  const tripCategories = useMemo(
    () => options.filter(o => o.group === 'tripCategory' && o.isActive),
    [options]
  );
  const currencies = useMemo(
    () => options.filter(o => o.group === 'advanceCurrency' && o.isActive),
    [options]
  );
  const locations = useMemo(
    () => options.filter(o => o.group === 'location' && o.isActive),
    [options]
  );

  // Form states
  const [tripNo, setTripNo] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [opportunityId, setOpportunityId] = useState('');
  const [activityId, setActivityId] = useState('');
  const [isCrossOrgSupport, setIsCrossOrgSupport] = useState(false);
  const [crossOrgTitleInput, setCrossOrgTitleInput] = useState('');
  const [verifyingCrossOrg, setVerifyingCrossOrg] = useState(false);
  const [verifiedCrossOrgOpp, setVerifiedCrossOrgOpp] =
    useState<OpportunityTitleIndexEntry | null>(null);
  const [crossOrgLookupError, setCrossOrgLookupError] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [deputyEmployeeId, setDeputyEmployeeId] = useState('');
  const [tripCategoryId, setTripCategoryId] = useState('');
  const [reason, setReason] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('18:00');
  const [advanceCurrencyId, setAdvanceCurrencyId] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [budgetSerialNo, setBudgetSerialNo] = useState('');
  const [itinerary, setItinerary] = useState('');
  const [departureLocationId, setDepartureLocationId] = useState('');
  const [departureLocationCustom, setDepartureLocationCustom] = useState('');
  const [destinationLocationId, setDestinationLocationId] = useState('');
  const [destinationLocationCustom, setDestinationLocationCustom] = useState('');
  const [attachments, setAttachments] = useState<TravelAttachmentLink[]>([]);
  const [newAttName, setNewAttName] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [remark, setRemark] = useState('');
  const [revisionReason, setRevisionReason] = useState('');
  const [showPolicyNotes, setShowPolicyNotes] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const applicant = useMemo(() => {
    if (existingTrip) {
      return users.find(u => u.id === existingTrip.userId) || currentUser;
    }
    return currentUser;
  }, [existingTrip, users, currentUser]);

  const domainOpps = useMemo(() => {
    return opportunities.filter(o => (o.domain || 'BD') === effectiveDomain);
  }, [opportunities, effectiveDomain]);

  const filteredOppsForCompany = useMemo(() => {
    if (!isBD) return domainOpps;
    if (!companyId) return domainOpps;
    return domainOpps.filter(o => o.companyId === companyId);
  }, [domainOpps, companyId, isBD]);

  useEffect(() => {
    if (!open) return;

    const init = async () => {
      const [latestOrgs, latestRoles] = await Promise.all([
        db.getOrganizations(),
        db.getRoleConfigs(),
      ]);
      const baseApplicant =
        existingTrip ? users.find(u => u.id === existingTrip.userId) || currentUser : currentUser;
      const defaultApprovers = baseApplicant
        ? resolveDefaultApprovers(baseApplicant, users, latestOrgs, latestRoles)
        : [];
      const defaultApproverIds = defaultApprovers.map(u => u.id);

      if (existingTrip && (mode === 'edit' || mode === 'revise')) {
        const existingApproverIds = getTripApproverIds(existingTrip);
        setTripNo(existingTrip.tripNo);
        setCompanyId(existingTrip.companyId || '');
        setOpportunityId(existingTrip.opportunityId);
        setActivityId(existingTrip.activityId || '');
        if (existingTrip.isCrossOrgSupport) {
          setIsCrossOrgSupport(true);
          setCrossOrgTitleInput(existingTrip.opportunityTitle || '');
          setVerifiedCrossOrgOpp(
            existingTrip.opportunityId
              ? {
                  titleHash: '',
                  opportunityId: existingTrip.opportunityId,
                  title: existingTrip.opportunityTitle || '',
                  domain: existingTrip.domain || effectiveDomain,
                  companyId: existingTrip.companyId || '',
                  ownerUserId: existingTrip.userId,
                }
              : null
          );
          setCrossOrgLookupError(null);
        } else {
          setIsCrossOrgSupport(false);
          setCrossOrgTitleInput('');
          setVerifiedCrossOrgOpp(null);
          setCrossOrgLookupError(null);
        }
        setApproverUserIds(existingApproverIds.length > 0 ? existingApproverIds : defaultApproverIds);
        setEmployeeId(existingTrip.employeeId || applicant?.employeeId || '');
        setDeputyEmployeeId(existingTrip.deputyEmployeeId || '');
        setTripCategoryId(existingTrip.tripCategoryId || tripCategories[0]?.id || '');
        setReason(existingTrip.reason || '');
        setStartDate(existingTrip.startDate || getLocalTodayIso());
        setStartTime(existingTrip.startTime || '09:00');
        setEndDate(existingTrip.endDate || getLocalTodayIso());
        setEndTime(existingTrip.endTime || '18:00');
        setAdvanceCurrencyId(existingTrip.advanceCurrencyId || '');
        setAdvanceAmount(
          existingTrip.advanceAmount !== undefined ? String(existingTrip.advanceAmount) : ''
        );
        setBudgetSerialNo(existingTrip.budgetSerialNo || '');
        setItinerary(existingTrip.itinerary || '');
        setDepartureLocationId(existingTrip.departureLocationId || locations[0]?.id || '');
        setDepartureLocationCustom(existingTrip.departureLocationCustom || '');
        setDestinationLocationId(existingTrip.destinationLocationId || locations[0]?.id || '');
        setDestinationLocationCustom(existingTrip.destinationLocationCustom || '');
        setAttachments(existingTrip.attachments || []);
        setRemark(existingTrip.remark || '');
        setRevisionReason('');
      } else {
        const scopedOpps = opportunities.filter(o => (o.domain || 'BD') === effectiveDomain);
        const initOpp =
          scopedOpps.find(o => o.id === prefill?.opportunityId) ||
          opportunities.find(o => o.id === prefill?.opportunityId) ||
          scopedOpps[0];
        const initCompId =
          prefill?.companyId !== undefined
            ? prefill.companyId
            : initOpp?.companyId || (isBD ? companies[0]?.id || '' : '');
        const initStart = prefill?.startDate || getLocalDateOffsetIso(1);
        const previewNo = await travelDb.previewNextTripNo(initStart);

        setTripNo(previewNo);
        setCompanyId(initCompId);
        setOpportunityId(prefill?.opportunityId || initOpp?.id || '');
        setActivityId(prefill?.activityId || '');
        setIsCrossOrgSupport(false);
        setCrossOrgTitleInput('');
        setVerifiedCrossOrgOpp(null);
        setCrossOrgLookupError(null);
        setApproverUserIds(defaultApproverIds);
        setEmployeeId(currentUser?.employeeId || '');
        setDeputyEmployeeId('');
        setTripCategoryId(tripCategories[0]?.id || '');
        setReason(prefill?.reason || '');
        setStartDate(initStart);
        setStartTime(prefill?.startTime || '09:00');
        setEndDate(initStart);
        setEndTime('18:00');
        setAdvanceCurrencyId('');
        setAdvanceAmount('');
        setBudgetSerialNo('');
        setItinerary('');
        setDepartureLocationId(locations.find(l => l.label === '台北')?.id || locations[0]?.id || '');
        setDepartureLocationCustom('');
        setDestinationLocationId(
          locations.find(l => l.label === '新竹')?.id || locations[1]?.id || locations[0]?.id || ''
        );
        setDestinationLocationCustom('');
        setAttachments([]);
        setRemark('');
        setRevisionReason('');
      }
      setNewAttName('');
      setNewAttUrl('');
      setShowLinkInput(false);
      setIsDraggingFile(false);
      setUploadingFileName(null);
      setUploadProgress(0);
    };

    init();
  }, [
    open,
    mode,
    existingTrip,
    prefill,
    currentUser,
    applicant,
    companies,
    opportunities,
    users,
    effectiveDomain,
    isBD,
    tripCategories,
    locations,
  ]);

  const handleCompanyChange = (nextCompId: string) => {
    setCompanyId(nextCompId);
    if (!isBD) return;
    const matching = domainOpps.filter(o => o.companyId === nextCompId);
    if (!matching.some(o => o.id === opportunityId)) {
      setOpportunityId(matching[0]?.id || '');
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const tripKey = existingTrip?.tripNo || tripNo || 'draft';

    for (const file of files) {
      setUploadingFileName(file.name);
      setUploadProgress(0);
      try {
        const { attachment, mode: uploadMode } = await uploadTravelAttachment(
          file,
          tripKey,
          pct => setUploadProgress(pct)
        );
        setAttachments(prev => [...prev, attachment]);
        notify(
          uploadMode === 'cloud'
            ? `已上傳附件「${file.name}」至雲端`
            : `已加入本機預覽附件「${file.name}」（試用暫存）`,
          'success'
        );
      } catch (err: unknown) {
        notify(err instanceof Error ? err.message : `上傳「${file.name}」失敗`, 'error');
      }
    }
    setUploadingFileName(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = async (att: TravelAttachmentLink) => {
    setAttachments(prev => prev.filter(a => a.id !== att.id));
    if (att.storagePath) {
      await deleteTravelAttachment(att);
    }
  };

  const handleAddAttachment = () => {
    const name = newAttName.trim();
    const url = newAttUrl.trim();
    if (!name || !url) {
      notify('請輸入附件顯示名稱與雲端連結網址', 'warning');
      return;
    }
    if (!isValidHttpUrl(url)) {
      notify('請輸入有效的 http:// 或 https:// 連結網址', 'warning');
      return;
    }
    setAttachments(prev => [
      ...prev,
      {
        id: generateId('att'),
        name,
        url,
        createdAt: getLocalTodayIso(),
        sourceType: 'LINK',
      },
    ]);
    setNewAttName('');
    setNewAttUrl('');
  };

  const handleVerifyCrossOrgTitle = async () => {
    const normalized = normalizeOpportunityTitle(crossOrgTitleInput);
    if (!normalized) {
      setVerifiedCrossOrgOpp(null);
      setCrossOrgLookupError('請先輸入主責人提供的完整商機／專案名稱');
      return;
    }
    setVerifyingCrossOrg(true);
    setCrossOrgLookupError(null);
    try {
      const matched = await db.lookupOpportunityByExactTitle(crossOrgTitleInput);
      if (matched) {
        setVerifiedCrossOrgOpp(matched);
        setCrossOrgLookupError(null);
        notify(`已成功串接「${matched.title}」`, 'success');
      } else {
        setVerifiedCrossOrgOpp(null);
        setCrossOrgLookupError(
          '查無此商機／專案名稱。請請主責人於管線卡片點擊「複製案名」後提供完整名稱（已容許大小寫、空白、全半形與破折號差異，不開放模糊搜尋以防掛錯案件）。'
        );
      }
    } catch (err: unknown) {
      setVerifiedCrossOrgOpp(null);
      setCrossOrgLookupError(err instanceof Error ? err.message : '驗證失敗，請稍後再試');
    } finally {
      setVerifyingCrossOrg(false);
    }
  };

  const handleSubmit = async (targetStatus: 'DRAFT' | 'PENDING_APPROVAL') => {
    if (!currentUser) return;

    // 強制防呆：勾選跨部臨時支援時，不論暫存草稿或送出簽核皆必須驗證成功
    if (isCrossOrgSupport) {
      if (!verifiedCrossOrgOpp) {
        notify(
          '跨部臨時支援必須先輸入完整商機／專案名稱並點擊「驗證並串接」確認成功後，才能暫存或送出簽核',
          'error'
        );
        return;
      }
    } else {
      if (isBD && !companyId) {
        notify('請選擇關聯客戶公司', 'warning');
        return;
      }
      if (!opportunityId) {
        notify(`請選擇關聯${domainMeta.entityLabel}`, 'warning');
        return;
      }
    }
    if (!employeeId.trim()) {
      notify('請填寫申請人員工編號 ID', 'warning');
      return;
    }
    if (!reason.trim()) {
      notify('請填寫出差原因', 'warning');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      notify('請確認出差開始與結束日期正確', 'warning');
      return;
    }
    if (targetStatus === 'PENDING_APPROVAL' && approverUserIds.length === 0 && eligibleApprovers.length > 0) {
      notify('請至少選擇一位簽核主管', 'warning');
      return;
    }
    if (departureLocationId === CUSTOM_LOCATION_ID && !departureLocationCustom.trim()) {
      notify('請輸入自訂出發地名稱', 'warning');
      return;
    }
    if (destinationLocationId === CUSTOM_LOCATION_ID && !destinationLocationCustom.trim()) {
      notify('請輸入自訂停留地名稱', 'warning');
      return;
    }
    if (mode === 'revise' && !revisionReason.trim()) {
      notify('出差異動必須填寫異動原因', 'warning');
      return;
    }

    const parsedAdvAmt = advanceAmount.trim() ? Number(advanceAmount) : undefined;
    if (parsedAdvAmt !== undefined && (Number.isNaN(parsedAdvAmt) || parsedAdvAmt < 0)) {
      notify('預支金額必須為大於或等於 0 的數字', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const resolvedOppId =
        isCrossOrgSupport && verifiedCrossOrgOpp ? verifiedCrossOrgOpp.opportunityId : opportunityId;
      const opp = opportunities.find(o => o.id === resolvedOppId);
      const resolvedDomain: ArmDomain =
        isCrossOrgSupport && verifiedCrossOrgOpp ? verifiedCrossOrgOpp.domain : effectiveDomain;
      const resolvedOppTitle =
        isCrossOrgSupport && verifiedCrossOrgOpp
          ? verifiedCrossOrgOpp.title
          : opp?.title || existingTrip?.opportunityTitle || undefined;
      const resolvedCompanyId =
        isCrossOrgSupport && verifiedCrossOrgOpp
          ? verifiedCrossOrgOpp.companyId || ''
          : companyId || '';
      const nowTs = `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`;
      const fallbackApproverIds =
        applicant ? resolveDefaultApprovers(applicant, users, orgs, roleConfigs).map(u => u.id) : [];
      const finalApproverIds =
        approverUserIds.length > 0 ? approverUserIds : fallbackApproverIds;
      const baseFields = {
        domain: resolvedDomain,
        targetType: (resolvedDomain === 'BD' ? 'CASE' : 'PROJECT') as 'CASE' | 'PROJECT',
        opportunityId: resolvedOppId,
        opportunityTitle: resolvedOppTitle,
        isCrossOrgSupport,
        activityId: activityId || undefined,
        companyId: resolvedCompanyId,
        userId: existingTrip?.userId || currentUser.id,
        orgId: isCrossOrgSupport ? (applicant?.orgId ?? null) : (opp?.orgId ?? applicant?.orgId ?? null),
        approverUserId: finalApproverIds[0] || undefined,
        approverUserIds: finalApproverIds.length > 0 ? finalApproverIds : undefined,
        approvedByUserIds: targetStatus === 'PENDING_APPROVAL' ? [] : existingTrip?.approvedByUserIds,
        employeeId: employeeId.trim(),
        deputyEmployeeId: deputyEmployeeId.trim(),
        tripCategoryId,
        reason: reason.trim(),
        startDate,
        startTime,
        endDate,
        endTime,
        advanceCurrencyId,
        advanceAmount: advanceCurrencyId ? parsedAdvAmt : undefined,
        budgetSerialNo: budgetSerialNo.trim(),
        itinerary: itinerary.trim(),
        departureLocationId,
        departureLocationCustom:
          departureLocationId === CUSTOM_LOCATION_ID
            ? departureLocationCustom.trim()
            : undefined,
        destinationLocationId,
        destinationLocationCustom:
          destinationLocationId === CUSTOM_LOCATION_ID
            ? destinationLocationCustom.trim()
            : undefined,
        attachments,
        remark: remark.trim(),
      };

      let saved: TravelRequest;
      if (mode === 'revise' && existingTrip) {
        saved = await travelDb.reviseTravelRequest(
          existingTrip,
          baseFields,
          revisionReason,
          currentUser
        );
      } else {
        const isResubmit = existingTrip?.status === 'REJECTED' && targetStatus === 'PENDING_APPROVAL';
        const nextHistory = [...(existingTrip?.approvalHistory || [])];
        if (targetStatus === 'PENDING_APPROVAL') {
          nextHistory.push({
            action: isResubmit ? 'RESUBMIT' : 'SUBMIT',
            actorUserId: currentUser.id,
            actorName: currentUser.name,
            comment: isResubmit ? '修正後重新送出主管簽核' : '送出出差申請，等待主管簽核',
            actedAt: nowTs,
          });
        }
        const record: TravelRequest = {
          id: existingTrip?.id || generateId('trip'),
          tripNo: existingTrip?.tripNo || tripNo,
          ...baseFields,
          approvalComment: targetStatus === 'PENDING_APPROVAL' ? undefined : existingTrip?.approvalComment,
          approvedAt: targetStatus === 'PENDING_APPROVAL' ? undefined : existingTrip?.approvedAt,
          approvalHistory: nextHistory,
          status: targetStatus,
          revisionNo: existingTrip?.revisionNo || 1,
          revisions: existingTrip?.revisions || [],
          createdAt: existingTrip?.createdAt || getLocalTodayIso(),
          updatedAt: nowTs,
        };
        saved = await travelDb.saveTravelRequest(record);
      }

      await onSaved(saved);
      onClose();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '儲存出差申請失敗', 'error');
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
      className="max-w-3xl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-800 dark:text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${theme.accentSoftBg} ${theme.accentText}`}>
              <Plane className="w-5 h-5" />
            </div>
            <div>
              <h1 id={titleId} className="text-base font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
                <span>
                  {mode === 'revise'
                    ? `出差申請異動 (${tripNo})`
                    : mode === 'edit'
                    ? `編輯出差申請 (${tripNo})`
                    : '新增出差申請單'}
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300">
                  {tripNo || '自動編號'}
                </span>
              </h1>
              <p className="text-[11px] text-slate-400">
                申請人：{applicant?.name || ''} · 填寫完畢可匯出 CSV/JSON 或產出 HTML/PDF 出差簡報附件
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="關閉出差申請視窗"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Rejected Banner */}
          {existingTrip?.status === 'REJECTED' && existingTrip.approvalComment && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 space-y-1">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold">
                <AlertTriangle className="w-4 h-4" />
                <span>主管已退回此申請單，請依意見修改後重新送簽</span>
              </div>
              <p className="text-rose-600 dark:text-rose-300 pl-6">{existingTrip.approvalComment}</p>
            </div>
          )}

          {/* Revision Banner */}
          {mode === 'revise' && existingTrip && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-extrabold">
                <AlertTriangle className="w-4 h-4" />
                <span>
                  正在異動單號 {existingTrip.tripNo}（版本將由 v{existingTrip.revisionNo || 1} 升版為 v
                  {(existingTrip.revisionNo || 1) + 1}）
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-300 mb-1">
                  異動原因說明 *
                </label>
                <input
                  type="text"
                  required
                  placeholder="例如：客戶延後會議日期、改乘高鐵或行程調整..."
                  value={revisionReason}
                  onChange={e => setRevisionReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Missing Employee ID Warning */}
          {!employeeId.trim() && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>
                您的 CRM 帳號尚未設定預設「員工編號 ID」，請先於下方輸入，或請管理員至系統設定補齊主檔。
              </span>
            </div>
          )}

          {/* ARM Context Linkage & Approver */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800">
            {!(prefill?.opportunityId && mode === 'create') && (
              <div className="sm:col-span-3 pb-2 border-b border-slate-200/70 dark:border-slate-800/80">
                <label className="inline-flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isCrossOrgSupport}
                    onChange={e => {
                      const next = e.target.checked;
                      setIsCrossOrgSupport(next);
                      setVerifiedCrossOrgOpp(null);
                      setCrossOrgLookupError(null);
                    }}
                    className="mt-0.5 rounded text-sky-600"
                  />
                  <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                    跨部臨時支援（輸入主責人提供之完整商機／專案名稱）
                    <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                      勾選後可透過完整名稱串接其他部門案件（驗證成功前將禁止暫存或送簽；系統不回傳金額、單價或聯絡人等機密細節）。
                    </span>
                  </span>
                </label>
              </div>
            )}

            {isCrossOrgSupport ? (
              <div className="sm:col-span-3 space-y-2">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  完整商機／專案名稱 *
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="請貼上主責人透過「複製案名」提供的完整名稱..."
                    value={crossOrgTitleInput}
                    onChange={e => {
                      setCrossOrgTitleInput(e.target.value);
                      if (verifiedCrossOrgOpp) setVerifiedCrossOrgOpp(null);
                      if (crossOrgLookupError) setCrossOrgLookupError(null);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        handleVerifyCrossOrgTitle();
                      }
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                  <button
                    type="button"
                    disabled={verifyingCrossOrg}
                    onClick={handleVerifyCrossOrgTitle}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold disabled:opacity-60 transition-colors flex-shrink-0"
                  >
                    {verifyingCrossOrg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>驗證並串接</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-400">
                  提示：自動忽略空白、大小寫、全半形與破折號（- / – / —）差異；請勿自行縮寫案名。
                </p>

                {verifiedCrossOrgOpp && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2 text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                    <div className="text-[11px] leading-relaxed">
                      <p className="font-extrabold">
                        已成功串接：「{verifiedCrossOrgOpp.title}」
                      </p>
                      <p className="text-[10px] opacity-80">
                        所屬領域：{DOMAIN_META[verifiedCrossOrgOpp.domain].name} · 已鎖定跨部支援關聯，可安心填寫並送簽
                      </p>
                    </div>
                  </div>
                )}

                {crossOrgLookupError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2 text-rose-700 dark:text-rose-300">
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                    <p className="text-[11px] leading-relaxed font-semibold">{crossOrgLookupError}</p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    {isBD ? '關聯客戶公司 *' : '關聯客戶 / 對象 (選填)'}
                  </label>
                  <CompanyCombobox
                    companies={companies}
                    value={companyId}
                    onChange={handleCompanyChange}
                    allowEmpty={!isBD}
                    emptyLabel="無（內部專案／事件）"
                    disabled={Boolean(prefill?.opportunityId && mode === 'create')}
                    ariaLabel="關聯客戶公司"
                    size="md"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    出差目的{domainMeta.entityLabel} * <span className="text-[10px] opacity-70">({domainMeta.name})</span>
                  </label>
                  <select
                    value={opportunityId}
                    onChange={e => setOpportunityId(e.target.value)}
                    disabled={Boolean(prefill?.opportunityId && mode === 'create')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-65"
                  >
                    {filteredOppsForCompany.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.title}
                      </option>
                    ))}
                    {filteredOppsForCompany.length === 0 && (
                      <option value="">(尚無{domainMeta.entityLabel}，請先至 Pipeline 建立)</option>
                    )}
                  </select>
                </div>
              </>
            )}

            <div className="sm:col-span-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-[11px] font-bold text-violet-600 dark:text-violet-400">
                  簽核主管 * <span className="text-[10px] opacity-75">(可複選，平行確認、全體確認完成即核准)</span>
                </label>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300">
                  已選 {approverUserIds.length} 位
                </span>
              </div>
              <ApproverPicker
                eligibleApprovers={eligibleApprovers}
                selectedIds={approverUserIds}
                onChange={setApproverUserIds}
                orgs={orgs}
                defaultIds={defaultApproverIdsForApplicant}
                placeholder="輸入主管姓名或工號搜尋加入..."
                emptyPoolText="尚未選擇簽核主管，請從上方搜尋加入"
              />
            </div>
          </div>

          {/* Core Export Fields Row 1 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                員工編號 ID * <span className="text-[10px] text-sky-500">(Master Data / 導出)</span>
              </label>
              <input
                type="text"
                required
                placeholder="例如：E00103"
                value={employeeId}
                onChange={e => setEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                職務代理人 (輸入 ID) <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="text"
                placeholder="請輸入代理人工號/ID"
                value={deputyEmployeeId}
                onChange={e => setDeputyEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                出差類別 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <select
                value={tripCategoryId}
                onChange={e => setTripCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {tripCategories.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dates & Times */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                開始日期 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={e => {
                  setStartDate(e.target.value);
                  if (endDate && e.target.value > endDate) setEndDate(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                開始時間 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                結束日期 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                結束時間 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          {/* Locations & Advance & Budget */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                出發地 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <select
                value={departureLocationId}
                onChange={e => setDepartureLocationId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {locations.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
                <option value={CUSTOM_LOCATION_ID}>＋ 其他（自行輸入）</option>
              </select>
              {departureLocationId === CUSTOM_LOCATION_ID && (
                <input
                  type="text"
                  required
                  value={departureLocationCustom}
                  onChange={e => setDepartureLocationCustom(e.target.value)}
                  placeholder="請輸入出發地（例：胡志明市 / 蘇州廠）"
                  className="mt-1.5 w-full px-3 py-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-xs"
                />
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                停留地 (單選) * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <select
                value={destinationLocationId}
                onChange={e => setDestinationLocationId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {locations.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
                <option value={CUSTOM_LOCATION_ID}>＋ 其他（自行輸入）</option>
              </select>
              {destinationLocationId === CUSTOM_LOCATION_ID && (
                <input
                  type="text"
                  required
                  value={destinationLocationCustom}
                  onChange={e => setDestinationLocationCustom(e.target.value)}
                  placeholder="請輸入停留地（例：德國慕尼黑 / 河內）"
                  className="mt-1.5 w-full px-3 py-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-xs"
                />
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                預支幣別 <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <select
                value={advanceCurrencyId}
                onChange={e => setAdvanceCurrencyId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="">不預支</option>
                {currencies.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                預支金額 <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                disabled={!advanceCurrencyId}
                placeholder={advanceCurrencyId ? '輸入金額' : '請先選預支幣別'}
                value={advanceAmount}
                onChange={e => setAdvanceAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                預算流水碼 <span className="text-[10px] text-slate-400">(ERP 選填・導出)</span>
              </label>
              <input
                type="text"
                placeholder="例如：BG-2026-0012"
                value={budgetSerialNo}
                onChange={e => setBudgetSerialNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                出差原因 * <span className="text-[10px] text-sky-500">(導出)</span>
              </label>
              <input
                type="text"
                required
                placeholder="例如：與客戶技術與採購團隊確認規格與報價時程"
                value={reason}
                onChange={e => setReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              出差行程資訊 <span className="text-[10px] text-sky-500">(導出)</span>
            </label>
            <textarea
              rows={2}
              placeholder="填寫每日/多點拜訪行程規劃（若有多個停留據點請詳述於此）..."
              value={itinerary}
              onChange={e => setItinerary(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>

          {/* File Attachments Upload (Firebase Storage + Optional External Link) */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-extrabold text-slate-700 dark:text-slate-200">
                <Paperclip className="w-4 h-4 text-indigo-500" />
                <span>附件檔案上傳（支援拖曳或選取多個檔案，單檔上限 10 MB）</span>
              </div>
              <span className="text-[10px] text-slate-400">{attachments.length} 筆附件</span>
            </div>

            <div
              onDragOver={e => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDraggingFile(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              className={`rounded-2xl border-2 border-dashed p-4 text-center transition ${
                isDraggingFile
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ALLOWED_ATTACHMENT_ACCEPT}
                aria-label="上傳出差附件檔案"
                onChange={e => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              {uploadingFileName ? (
                <div className="flex flex-col items-center gap-2 py-1 text-indigo-600 dark:text-indigo-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <p className="text-xs font-bold">
                    正在上傳「{uploadingFileName}」... {uploadProgress}%
                  </p>
                  <div className="w-48 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <Upload className="w-4 h-4 text-indigo-500" />
                    <span className="text-xs">
                      將 PDF / Office / 圖片拖曳至此，或點擊選擇檔案
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" /> 選擇檔案上傳
                  </button>
                </div>
              )}
            </div>

            {attachments.length > 0 && (
              <ul className="space-y-1.5">
                {attachments.map(att => {
                  const isDataUrl = att.url.startsWith('data:');
                  const sizeText = formatFileSize(att.sizeBytes);
                  const badgeText =
                    att.sourceType === 'LINK'
                      ? '外部連結'
                      : att.storagePath
                      ? '雲端檔案'
                      : '本機預覽';
                  const badgeClass =
                    att.sourceType === 'LINK'
                      ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                      : att.storagePath
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300';
                  return (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
                    >
                      <a
                        href={att.url}
                        target={isDataUrl ? undefined : '_blank'}
                        rel={isDataUrl ? undefined : 'noopener noreferrer'}
                        download={isDataUrl ? att.name : undefined}
                        className="flex items-center gap-2 text-sky-600 dark:text-sky-400 hover:underline min-w-0 font-semibold"
                      >
                        {att.sourceType === 'LINK' ? (
                          <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 flex-shrink-0 text-indigo-500" />
                        )}
                        <span className="truncate">{att.name}</span>
                        {sizeText && (
                          <span className="text-[10px] font-mono text-slate-400 flex-shrink-0">
                            ({sizeText})
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold flex-shrink-0 ${badgeClass}`}>
                          {badgeText}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att)}
                        aria-label={`移除附件 ${att.name}`}
                        className="p-1 text-slate-400 hover:text-rose-500 flex-shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Optional external link fallback */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowLinkInput(prev => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
              >
                <Link2 className="w-3.5 h-3.5" />
                {showLinkInput ? '收合外部連結輸入' : '＋ 改貼外部連結 (SharePoint / 雲端網址)'}
              </button>
              {showLinkInput && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mt-2">
                  <input
                    type="text"
                    placeholder="連結名稱 (如：客戶議程.pptx)"
                    value={newAttName}
                    onChange={e => setNewAttName(e.target.value)}
                    className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="url"
                    placeholder="https://...sharepoint.com/..."
                    value={newAttUrl}
                    onChange={e => setNewAttUrl(e.target.value)}
                    className="sm:col-span-6 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddAttachment}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" /> 加入
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Remark */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              備註 <span className="text-[10px] text-sky-500">(導出)</span>
            </label>
            <input
              type="text"
              placeholder="其他需補充說明事項..."
              value={remark}
              onChange={e => setRemark(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>

          {/* Fixed Policy Notes (Not Exported) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPolicyNotes(!showPolicyNotes)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-left font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/40"
            >
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-500" />
                出差外派管理辦法與財務審核須知（固定文字說明・不會導出）
              </span>
              {showPolicyNotes ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showPolicyNotes && (
              <div className="px-4 pb-3 pt-1 space-y-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800">
                {TRAVEL_POLICY_NOTES.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5 bg-slate-50/60 dark:bg-slate-950/40">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            取消
          </button>

          {mode !== 'revise' && (!existingTrip || existingTrip.status === 'DRAFT' || existingTrip.status === 'REJECTED') && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit('DRAFT')}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              暫存草稿
            </button>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit('PENDING_APPROVAL')}
            className={`px-5 py-2 rounded-xl text-xs font-bold disabled:opacity-50 ${theme.primaryBtn}`}
          >
            {submitting
              ? '送出中...'
              : mode === 'revise'
              ? '確認異動並重新送簽'
              : existingTrip?.status === 'REJECTED'
              ? '修改後重新送簽'
              : '送出簽核申請'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
