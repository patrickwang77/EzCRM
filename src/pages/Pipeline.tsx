import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLayout } from '../context/LayoutContext';
import { useFeedback } from '../context/FeedbackContext';
import { ModalDialog } from '../components/ModalDialog';
import { ApproverPicker } from '../components/ApproverPicker';
import { CompanyCombobox } from '../components/CompanyCombobox';
import { MODULES } from '../config/modules';
import { DOMAIN_META } from '../config/domains';
import { formatCompactUsd } from '../utils/currency';
import { ExpenseClaimModal } from '../modules/travel/ExpenseClaimModal';
import { TravelBriefingModal } from '../modules/travel/TravelBriefingModal';
import { TravelRequestModal, type TravelRequestModalPrefill } from '../modules/travel/TravelRequestModal';
import { travelDb } from '../modules/travel/travelDb';
import {
  TRAVEL_STATUS_META,
  isTravelClaimableStatus,
  type TravelOptionItem,
  type TravelRequest,
} from '../modules/travel/types';
import {
  db,
  canUserEditOpportunity,
  canUserViewCommercialDetails,
  getEligibleSalesReps,
  getVisibleOrgsForUser,
  generateId,
  isUserCollaboratorOnly,
  sanitizeCollaboratorUserIds,
} from '../services/db';
import type {
  Stage,
  Opportunity,
  User,
  Company,
  Contact,
  Organization,
  ProductLine,
  BudgetItemConfig,
  ActivityTypeConfig,
  Activity,
} from '../services/db';
import { exportToCsv } from '../utils/exportCsv';
import {
  formatLocalDate,
  getLocalTodayIso,
  getLocalDateOffsetIso,
  getLocalDateTimeOffset,
} from '../utils/dateUtils';
import { inferPreviewTags, getTagToneClass } from '../utils/aiTagPreview';
import { getStageColor } from '../utils/stageColors';
import {
  Plus,
  Trash2,
  User as UserIcon,
  Building2,
  X,
  FolderTree,
  Edit3,
  Calendar,
  CalendarRange,
  Coins,
  ChevronLeft,
  ChevronRight,
  Download,
  KanbanSquare,
  Table2,
  GanttChartSquare,
  Sparkles,
  Plane,
  FileText,
  Receipt,
  Copy,
  Users,
  Lock,
} from 'lucide-react';

type PipelineViewMode = 'pipeline' | 'table' | 'schedule';
type GanttZoom = 'week' | 'month' | 'quarter';

export const Pipeline: React.FC = () => {
  const { currentUser } = useAuth();
  const { notify, confirm } = useFeedback();
  const oppModalTitleId = useId();
  const drawerTitleId = useId();
  const perfModalTitleId = useId();
  const {
    variant,
    theme,
    activeDomain,
    dataVersion,
    bumpDataVersion,
    copilotOppId,
    setCopilotOppId,
    setIsCopilotOpen,
  } = useLayout();

  const domainMeta = DOMAIN_META[activeDomain];
  const isBD = activeDomain === 'BD';

  // Slicers State (Org + Conditional Sales Rep + Company + Month Range)
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [startMonth, setStartMonth] = useState<string>('');
  const [endMonth, setEndMonth] = useState<string>('');
  const [aiTagFilter, setAiTagFilter] = useState<string>('');
  const [collabFilter, setCollabFilter] = useState<'ALL' | 'OWNED' | 'COLLAB'>('ALL');

  // Sub-view mode: Kanban / Table / Gantt (auto-aligned to domain)
  const [subTab, setSubTab] = useState<PipelineViewMode>(domainMeta.defaultPipelineView);

  useEffect(() => {
    setSubTab(DOMAIN_META[activeDomain].defaultPipelineView);
    setSelectedOppForDrawer(null);
    setIsDrawerOpen(false);
  }, [activeDomain]);
  const [cardDensity, setCardDensity] = useState<'normal' | 'compact'>('normal');
  const [hideLossStage, setHideLossStage] = useState<boolean>(false);
  const [ganttZoom, setGanttZoom] = useState<GanttZoom>('month');
  const [ganttOffset, setGanttOffset] = useState<number>(0); // 彈性前後平移區間 (0 = 自動對齊)

  // Kanban horizontal scroll ref
  const kanbanScrollRef = useRef<HTMLDivElement | null>(null);

  // DB States
  const [stages, setStages] = useState<Stage[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [allActivities, setAllActivities] = useState<Activity[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [budgetItems, setBudgetItems] = useState<BudgetItemConfig[]>([]);

  // Drag state
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  // Modal states (2-tab Edit / Create Opportunity)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOpp, setEditingOpp] = useState<Opportunity | null>(null);
  const [modalTab, setModalTab] = useState<'info' | 'schedule_budget'>('info');

  // Form fields
  const [title, setTitle] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [inlineNewCompany, setInlineNewCompany] = useState(false);
  const [inlineCompName, setInlineCompName] = useState('');
  const [inlineCompIndustry, setInlineCompIndustry] = useState('');
  const [userId, setUserId] = useState('');
  const [stageId, setStageId] = useState('');
  const [winProbability, setWinProbability] = useState('');
  const [expectedCloseDate, setExpectedCloseDate] = useState('');

  const [productLineId, setProductLineId] = useState('');
  const [monthlyQuantity, setMonthlyQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [contactName, setContactName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [oppSchedules, setOppSchedules] = useState<{ [stageId: string]: string }>({});
  const [oppBudgets, setOppBudgets] = useState<{ budgetItemId: string; amount: number }[]>([]);
  const [collaboratorUserIds, setCollaboratorUserIds] = useState<string[]>([]);
  const [collaboratorShowCommercial, setCollaboratorShowCommercial] = useState<boolean>(false);
  const [showStagesOnGantt, setShowStagesOnGantt] = useState(true);

  // Drawer & AM Mini-Modal states
  const [selectedOppForDrawer, setSelectedOppForDrawer] = useState<Opportunity | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerActivities, setDrawerActivities] = useState<Activity[]>([]);
  const [selectedUserForPerf, setSelectedUserForPerf] = useState<User | null>(null);
  const [isPerfModalOpen, setIsPerfModalOpen] = useState(false);
  const [amOpps, setAmOpps] = useState<Opportunity[]>([]);
  const [activityTypes, setActivityTypes] = useState<ActivityTypeConfig[]>([]);

  // Drawer quick activity form
  const [quickActDesc, setQuickActDesc] = useState('');
  const [quickActType, setQuickActType] = useState('');
  const [quickActDueDate, setQuickActDueDate] = useState('');

  // M1 Travel integration states
  const [travelRequests, setTravelRequests] = useState<TravelRequest[]>([]);
  const [travelOptions, setTravelOptions] = useState<TravelOptionItem[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripPrefill, setTripPrefill] = useState<TravelRequestModalPrefill | undefined>(undefined);
  const [pendingQuickActType, setPendingQuickActType] = useState('');
  const [briefingTrip, setBriefingTrip] = useState<TravelRequest | null>(null);
  const [claimTrip, setClaimTrip] = useState<TravelRequest | null>(null);

  const loadDrawerActivities = async (oppId: string) => {
    try {
      const allActs = await db.getActivities();
      setAllActivities(allActs);
      const filtered = allActs
        .filter(a => a.opportunityId === oppId)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
      setDrawerActivities(filtered);
    } catch (err) {
      console.error('Failed to load drawer activities', err);
    }
  };

  useEffect(() => {
    if (selectedOppForDrawer) {
      loadDrawerActivities(selectedOppForDrawer.id);
    }
  }, [selectedOppForDrawer, dataVersion]);

  const loadAmOpps = async (amId: string) => {
    if (!currentUser) return;
    try {
      const allOpps = await db.getOpportunities(currentUser.role, currentUser.id, {
        domain: activeDomain,
        userId: amId,
      });
      setAmOpps(allOpps.filter(o => o.userId === amId));
    } catch (err) {
      console.error('Failed to load AM opportunities', err);
    }
  };

  useEffect(() => {
    if (selectedUserForPerf) {
      loadAmOpps(selectedUserForPerf.id);
    }
  }, [selectedUserForPerf]);

  const handleSaveQuickActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOppForDrawer || !quickActDesc || !quickActDueDate) {
      notify('請輸入完整描述與到期日', 'warning');
      return;
    }
    const isCollabOnly = isUserCollaboratorOnly(selectedOppForDrawer, currentUser, organizations, users);
    const actData: Activity = {
      id: generateId('act'),
      opportunityId: selectedOppForDrawer.id,
      userId: isCollabOnly ? (currentUser?.id || selectedOppForDrawer.userId) : selectedOppForDrawer.userId,
      type: quickActType || '待辦任務',
      description: quickActDesc,
      dueDate: quickActDueDate.replace('T', ' '),
      isCompleted: false,
    };
    try {
      await db.saveActivity(actData);
      setQuickActDesc('');
      setQuickActDueDate(getLocalDateTimeOffset(1, 10, 0).replace(' ', 'T'));
      loadDrawerActivities(selectedOppForDrawer.id);
      bumpDataVersion();
      notify('已登記跟進活動', 'success');
    } catch (err) {
      notify('登記活動失敗', 'error');
      console.error('Failed to save quick activity', err);
    }
  };

  const visibleOrgs = useMemo(() => {
    if (!currentUser) return [];
    return getVisibleOrgsForUser(organizations, users, currentUser.role, currentUser.id);
  }, [organizations, users, currentUser]);

  const eligibleReps = useMemo(() => {
    if (!currentUser) return [];
    return getEligibleSalesReps(
      organizations,
      users,
      currentUser.role,
      currentUser.id,
      selectedOrgId || undefined
    );
  }, [organizations, users, currentUser, selectedOrgId]);

  useEffect(() => {
    if (selectedUserId && !eligibleReps.some(u => u.id === selectedUserId)) {
      setSelectedUserId('');
    }
  }, [eligibleReps, selectedUserId]);

  const loadData = async () => {
    if (!currentUser) return;
    try {
      const filters = {
        domain: activeDomain,
        orgId: selectedOrgId || undefined,
        userId: selectedUserId || undefined,
        companyId: selectedCompanyId || undefined,
        startMonth: startMonth || undefined,
        endMonth: endMonth || undefined,
        includeCollaborations: true,
      };

      const [activeStages, opps, comps, orgs, usrs, prods, bgItems, actTypes, acts, trReqs, trOpts, conts] =
        await Promise.all([
          db.getStages(true, activeDomain),
          db.getOpportunities(currentUser.role, currentUser.id, filters),
          db.getCompanies(),
          db.getOrganizations(),
          db.getUsers(),
          db.getProductLines(),
          MODULES.budget ? db.getBudgetItems() : Promise.resolve([]),
          db.getActivityTypes(activeDomain),
          db.getActivities(),
          MODULES.travel
            ? travelDb.getTravelRequests(currentUser.role, currentUser.id, { domain: activeDomain })
            : Promise.resolve([]),
          MODULES.travel ? travelDb.getTravelOptions() : Promise.resolve([]),
          db.getContacts(),
        ]);

      setStages(activeStages);
      setOpportunities(opps);
      setCompanies(comps);
      setOrganizations(orgs);
      setUsers(usrs);
      setProductLines(prods);
      setBudgetItems(bgItems);
      setActivityTypes(actTypes);
      setAllActivities(acts);
      setTravelRequests(trReqs);
      setTravelOptions(trOpts);
      setContacts(conts);

      if (actTypes.length > 0 && !actTypes.some(t => t.name === quickActType)) {
        setQuickActType(actTypes[0].name);
      }
      setQuickActDueDate(getLocalDateTimeOffset(1, 10, 0).replace(' ', 'T'));
    } catch (err) {
      console.error('Failed to load pipeline data', err);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser, activeDomain, selectedOrgId, selectedUserId, selectedCompanyId, startMonth, endMonth, dataVersion]);

  useEffect(() => {
    const focusCompId = sessionStorage.getItem('autofocus_company_id');
    if (focusCompId) {
      setSelectedCompanyId(focusCompId);
      sessionStorage.removeItem('autofocus_company_id');
    }
  }, [opportunities]);

  // Compute AI preview tags per opportunity
  const getOppTags = (opp: Opportunity) => {
    const actDescs = allActivities
      .filter(a => a.opportunityId === opp.id)
      .map(a => a.description);
    return inferPreviewTags([opp.title, ...actDescs], opp.tags);
  };

  const checkIsCollabOnly = (opp: Opportunity) =>
    isUserCollaboratorOnly(opp, currentUser, organizations, users);

  const checkCanEdit = (opp: Opportunity) =>
    canUserEditOpportunity(opp, currentUser, organizations, users);

  const checkCanViewCommercial = (opp: Opportunity) =>
    canUserViewCommercialDetails(opp, currentUser, organizations, users);

  const handleCopyOppTitle = async (e: React.MouseEvent, oppTitle: string) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(oppTitle);
      } else {
        const ta = document.createElement('textarea');
        ta.value = oppTitle;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      notify(`已複製完整名稱：「${oppTitle}」`, 'success');
    } catch {
      notify('複製失敗，請手動選取案名複製', 'warning');
    }
  };

  const hasCollabOpps = useMemo(
    () => opportunities.some(o => isUserCollaboratorOnly(o, currentUser, organizations, users)),
    [opportunities, currentUser, organizations, users]
  );

  useEffect(() => {
    if (!hasCollabOpps && collabFilter !== 'ALL') {
      setCollabFilter('ALL');
    }
  }, [hasCollabOpps, collabFilter]);

  const displayedOpportunities = opportunities.filter(o => {
    if (aiTagFilter && !getOppTags(o).some(t => t.label === aiTagFilter)) return false;
    if (collabFilter === 'OWNED' && checkIsCollabOnly(o)) return false;
    if (collabFilter === 'COLLAB' && !checkIsCollabOnly(o)) return false;
    return true;
  });

  const allDetectedTagLabels = Array.from(
    new Set(opportunities.flatMap(o => getOppTags(o).map(t => t.label)))
  );

  // Click card behavior: Variant C docks into CopilotPanel; Variants A/B open Drawer
  const handleSelectCard = (opp: Opportunity) => {
    if (variant === 'C') {
      setCopilotOppId(opp.id);
      setIsCopilotOpen(true);
    } else {
      setSelectedOppForDrawer(opp);
      setIsDrawerOpen(true);
    }
  };

  const openModal = (opp: Opportunity | null = null, defaultStageId?: string) => {
    setModalTab('info');
    setInlineNewCompany(false);
    setInlineCompName('');
    setInlineCompIndustry('');

    if (opp) {
      if (!checkCanEdit(opp)) {
        notify('協作支援案件僅限檢視，無法編輯主檔內容', 'warning');
        return;
      }
      setEditingOpp(opp);
      setTitle(opp.title);
      setCompanyId(opp.companyId || '');
      setUserId(opp.userId);
      setStageId(opp.stageId);
      setWinProbability(opp.winProbability.toString());
      setExpectedCloseDate(opp.expectedCloseDate);
      setProductLineId(opp.productLineId || '');
      setMonthlyQuantity(opp.monthlyQuantity?.toString() || '');
      setUnitPrice(opp.unitPrice?.toString() || '');
      setContactName(opp.contactName || '');
      setItemDescription(opp.description || '');
      setOppSchedules(opp.schedules || {});
      setOppBudgets(opp.budgets || []);
      setCollaboratorUserIds(opp.collaboratorUserIds || []);
      setCollaboratorShowCommercial(Boolean(opp.collaboratorShowCommercial));
    } else {
      setEditingOpp(null);
      setTitle('');
      setCompanyId(isBD ? companies[0]?.id || '' : '');
      setUserId(
        currentUser?.role === 'AM'
          ? currentUser.id
          : users.find(u => u.role === 'AM')?.id || currentUser?.id || ''
      );

      const targetStageId = defaultStageId || stages[0]?.id || '';
      setStageId(targetStageId);
      const stage = stages.find(s => s.id === targetStageId);
      setWinProbability(isBD ? (stage ? stage.defaultWinProbability.toString() : '10') : '0');

      setProductLineId(isBD ? productLines[0]?.id || '' : '');
      setMonthlyQuantity('');
      setUnitPrice('');
      setContactName('');
      setItemDescription('');
      setOppSchedules(targetStageId ? { [targetStageId]: getLocalTodayIso() } : {});
      setOppBudgets([]);
      setCollaboratorUserIds([]);
      setCollaboratorShowCommercial(false);
      setExpectedCloseDate(getLocalDateOffsetIso(30));
    }
    setIsModalOpen(true);
  };

  const handleSaveOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !title || !userId) {
      notify('請填寫所有必要欄位', 'warning');
      return;
    }

    let finalCompanyId = companyId;
    if (inlineNewCompany) {
      if (!inlineCompName.trim()) {
        notify('請輸入新客戶公司名稱', 'warning');
        return;
      }
      const newComp: Company = {
        id: generateId('comp'),
        name: inlineCompName.trim(),
        industry: inlineCompIndustry.trim() || '一般企業',
        createdAt: getLocalTodayIso(),
      };
      await db.saveCompany(newComp);
      finalCompanyId = newComp.id;
    }

    if (isBD && !finalCompanyId) {
      notify('請選擇或建立客戶公司', 'warning');
      return;
    }

    const numericQty = isBD ? parseInt(monthlyQuantity) || 0 : 0;
    const numericPrice = isBD ? parseFloat(unitPrice) || 0 : 0;
    const calculatedAmount = numericQty * numericPrice;

    let latestDate = expectedCloseDate;
    const sortedStagesDesc = stages.toSorted((a, b) => b.displayOrder - a.displayOrder);
    for (const s of sortedStagesDesc) {
      if (oppSchedules[s.id]) {
        latestDate = oppSchedules[s.id];
        break;
      }
    }

    const currentStageId = editingOpp ? editingOpp.stageId : stageId;
    const currentWinProb = isBD
      ? editingOpp
        ? editingOpp.winProbability
        : stages.find(s => s.id === currentStageId)?.defaultWinProbability || 10
      : 0;

    const oppData: Opportunity = {
      id: editingOpp ? editingOpp.id : generateId(isBD ? 'opp' : activeDomain === 'PRODUCT' ? 'proj' : 'ops'),
      domain: activeDomain,
      companyId: finalCompanyId || '',
      contactName: !isBD ? contactName.trim() || undefined : editingOpp?.contactName,
      description: !isBD ? itemDescription.trim() || undefined : editingOpp?.description,
      userId,
      stageId: currentStageId,
      title,
      amount: calculatedAmount,
      winProbability: currentWinProb,
      expectedCloseDate: latestDate,
      productLineId: isBD ? productLineId : '',
      monthlyQuantity: numericQty,
      unitPrice: numericPrice,
      orgId: editingOpp ? editingOpp.orgId : null,
      schedules: oppSchedules,
      budgets: oppBudgets,
      tags: editingOpp?.tags,
      collaboratorUserIds: sanitizeCollaboratorUserIds(collaboratorUserIds, userId),
      collaboratorShowCommercial: isBD ? collaboratorShowCommercial : false,
    };

    try {
      await db.saveOpportunity(oppData);
      if (isBD) {
        const wonStage = stages.find(s => s.outcome === 'WON');
        if (wonStage && currentStageId === wonStage.id && (!editingOpp || editingOpp.stageId !== wonStage.id)) {
          triggerConfetti();
        }
      }
      setIsModalOpen(false);
      bumpDataVersion();
    } catch (err) {
      notify(err instanceof Error ? err.message : `儲存${domainMeta.entityLabel}失敗`, 'error');
      console.error('Failed to save opportunity', err);
    }
  };

  const handleDeleteOpportunity = async (id: string) => {
    const accepted = await confirm({
      title: '確認刪除此商機？',
      message: '這也會一併刪除關聯的所有活動紀錄，且無法復原。',
      confirmLabel: '確認刪除',
      tone: 'danger',
    });
    if (!accepted) return;
    try {
      await db.deleteOpportunity(id);
      setIsModalOpen(false);
      bumpDataVersion();
      notify('已刪除商機', 'success');
    } catch (err) {
      notify('刪除商機失敗', 'error');
      console.error('Failed to delete opportunity', err);
    }
  };

  const triggerConfetti = async () => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    try {
      const { default: confetti } = await import('canvas-confetti');
      confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
    } catch {
      // Non-critical celebratory effect
    }
  };

  const handleDragStart = (e: React.DragEvent, oppId: string) => {
    e.dataTransfer.setData('text/plain', oppId);
  };

  const handleDragOver = (e: React.DragEvent, targetStageId: string) => {
    e.preventDefault();
    setDragOverStageId(targetStageId);
  };

  const handleDragLeave = () => {
    setDragOverStageId(null);
  };

  const handleMoveOpportunityStage = async (oppId: string, targetStageId: string) => {
    try {
      const opp = await db.getOpportunityById(oppId);
      if (opp && !checkCanEdit(opp)) {
        notify('協作支援案件僅限檢視，無法異動階段', 'warning');
        return;
      }
      if (opp && opp.stageId !== targetStageId) {
        const originalStage = stages.find(s => s.id === opp.stageId);
        const targetStage = stages.find(s => s.id === targetStageId);
        opp.stageId = targetStageId;
        if (targetStage) {
          opp.winProbability = isBD ? targetStage.defaultWinProbability : 0;
        }
        await db.saveOpportunity(opp);

        if (isBD && targetStage?.outcome === 'WON' && originalStage?.outcome !== 'WON') {
          triggerConfetti();
        }
        if (selectedOppForDrawer?.id === opp.id) {
          setSelectedOppForDrawer({ ...opp });
        }
        bumpDataVersion();
      }
    } catch (err) {
      console.error('Failed to update stage', err);
    }
  };

  const handleDrop = async (e: React.DragEvent, targetStageId: string) => {
    e.preventDefault();
    setDragOverStageId(null);
    const oppId = e.dataTransfer.getData('text/plain');
    if (!oppId) return;
    await handleMoveOpportunityStage(oppId, targetStageId);
  };

  const formatCompactCurrency = (value: number) => formatCompactUsd(value);

  const renderOrgOptions = (parentId: string | null, depth = 0, visited = new Set<string>()) => {
    const visibleIds = new Set(visibleOrgs.map(o => o.id));
    const list = visibleOrgs.filter(o => {
      if (visited.has(o.id)) return false;
      if (parentId === null) {
        return o.parentId === null || !visibleIds.has(o.parentId);
      }
      return o.parentId === parentId;
    });
    return list.map(org => {
      const nextVisited = new Set(visited);
      nextVisited.add(org.id);
      return (
        <React.Fragment key={org.id}>
          <option value={org.id} className="bg-white dark:bg-slate-950">
            {'\u00A0'.repeat(depth * 3)}
            {org.name}
          </option>
          {renderOrgOptions(org.id, depth + 1, nextVisited)}
        </React.Fragment>
      );
    });
  };

  const handleExportPipeline = () => {
    if (!isBD) {
      const headers = [`${domainMeta.entityLabel}名稱`, '客戶/對象', '聯絡對口', '目前階段', domainMeta.ownerLabel, '預計目標日', '說明備註'];
      const rows = displayedOpportunities.map(o => [
        o.title,
        companies.find(c => c.id === o.companyId)?.name || '內部／未綁定',
        o.contactName || '',
        stages.find(s => s.id === o.stageId)?.name || '',
        users.find(u => u.id === o.userId)?.name || '',
        o.expectedCloseDate,
        o.description || '',
      ]);
      exportToCsv(`ARM_${activeDomain}_Pipeline_${getLocalTodayIso()}.csv`, headers, rows);
      return;
    }
    const headers = [
      '商機名稱',
      '客戶公司',
      '負責業務',
      '銷售階段',
      'Product Line',
      '每月數量',
      '單價(USD)',
      '月估金額(USD)',
      '贏率(%)',
      '加權金額(USD)',
      '預計結案日',
    ];
    const rows = displayedOpportunities.map(o => {
      const comp = companies.find(c => c.id === o.companyId)?.name || '';
      const usr = users.find(u => u.id === o.userId)?.name || '';
      const stg = stages.find(s => s.id === o.stageId)?.name || '';
      const pl = productLines.find(p => p.id === o.productLineId)?.name || '';
      const canViewCommercial = checkCanViewCommercial(o);
      return [
        o.title,
        comp,
        usr,
        stg,
        pl,
        canViewCommercial ? o.monthlyQuantity : '保密',
        canViewCommercial ? o.unitPrice : '保密',
        canViewCommercial ? o.amount : '保密',
        o.winProbability,
        canViewCommercial ? Math.round(o.amount * (o.winProbability / 100)) : '保密',
        o.expectedCloseDate,
      ];
    });
    exportToCsv(`ARM_BD_Pipeline_${getLocalTodayIso()}.csv`, headers, rows);
  };

  const scrollKanban = (delta: number) => {
    kanbanScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const scrollToStageColumn = (targetStageId: string) => {
    const el = document.getElementById(`kanban-col-${targetStageId}`);
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  // Helper: single-source-of-truth stage color synced across Funnel, Kanban, Table & Gantt
  const getStageTokenById = (targetStageId: string) => {
    const idx = stages.findIndex(s => s.id === targetStageId);
    const st = stages[idx];
    return getStageColor(idx, stages.length, variant, st?.outcome);
  };

  // =========================================================================
  // UPGRADED GANTT CHART: Synced to Month Range OR Auto-Fit Panorama + Flexible Pan + W/M/Q Zoom
  // =========================================================================
  const renderGanttChart = () => {
    const today = new Date();

    // 1. 決定時間軸起始點與跨度（與上方月區間同步；未設定時自動掃描商機排程全貌）
    const allSchedTs: number[] = [];
    for (const opp of displayedOpportunities) {
      for (const d of Object.values(opp.schedules || {})) {
        if (!d) continue;
        const ts = new Date(d).getTime();
        if (!Number.isNaN(ts)) allSchedTs.push(ts);
      }
      if (opp.expectedCloseDate) {
        const ts = new Date(opp.expectedCloseDate).getTime();
        if (!Number.isNaN(ts)) allSchedTs.push(ts);
      }
    }

    let anchorStartDate: Date;
    let anchorEndDate: Date;

    if (startMonth || endMonth) {
      const sParts = (startMonth || endMonth).split('-').map(Number);
      const eParts = (endMonth || startMonth).split('-').map(Number);
      anchorStartDate = new Date(sParts[0], sParts[1] - 1, 1);
      anchorEndDate = new Date(eParts[0], eParts[1], 0);
    } else if (allSchedTs.length > 0) {
      const minTs = Math.min(...allSchedTs);
      const maxTs = Math.max(...allSchedTs);
      anchorStartDate = new Date(minTs);
      anchorEndDate = new Date(maxTs);
    } else {
      anchorStartDate = new Date(today.getFullYear(), today.getMonth(), 1);
      anchorEndDate = new Date(today.getFullYear(), today.getMonth() + 4, 0);
    }

    const columns: { label: string; subLabel?: string; start: number; end: number }[] = [];

    if (ganttZoom === 'week') {
      const dayOfWeek = anchorStartDate.getDay() || 7;
      const baseMonday = new Date(
        anchorStartDate.getFullYear(),
        anchorStartDate.getMonth(),
        anchorStartDate.getDate() - dayOfWeek + 1 + ganttOffset * 4 * 7
      );
      const spanWeeks = Math.ceil((anchorEndDate.getTime() - anchorStartDate.getTime()) / (7 * 86400000)) + 2;
      const totalWeeks = Math.min(20, Math.max(8, spanWeeks));
      for (let i = 0; i < totalWeeks; i++) {
        const start = new Date(baseMonday.getTime() + i * 7 * 86400000);
        const end = new Date(start.getTime() + 7 * 86400000);
        const oneJan = new Date(start.getFullYear(), 0, 1);
        const weekNum = Math.ceil(((start.getTime() - oneJan.getTime()) / 86400000 + oneJan.getDay() + 1) / 7);
        columns.push({
          label: `W${weekNum}`,
          subLabel: `${start.getMonth() + 1}/${start.getDate()}`,
          start: start.getTime(),
          end: end.getTime(),
        });
      }
    } else if (ganttZoom === 'month') {
      const startMonthIndex = anchorStartDate.getFullYear() * 12 + anchorStartDate.getMonth() + ganttOffset * 4;
      const endMonthIndex = anchorEndDate.getFullYear() * 12 + anchorEndDate.getMonth();
      const rawSpan = endMonthIndex - (anchorStartDate.getFullYear() * 12 + anchorStartDate.getMonth()) + 1;
      // 至少顯示 6 個月（涵蓋起點往後 4+ 個 interval），最多 15 個月
      const totalMonths = Math.min(15, Math.max(6, rawSpan + 1));
      for (let i = 0; i < totalMonths; i++) {
        const mIdx = startMonthIndex + i;
        const y = Math.floor(mIdx / 12);
        const m = ((mIdx % 12) + 12) % 12;
        const start = new Date(y, m, 1);
        const end = new Date(y, m + 1, 1);
        columns.push({
          label: `${y}/${String(m + 1).padStart(2, '0')}`,
          start: start.getTime(),
          end: end.getTime(),
        });
      }
    } else {
      // Quarter: 至少顯示 4 季（固定往後至少 4 個 interval，並可前後平移）
      const startQIdx = anchorStartDate.getFullYear() * 4 + Math.floor(anchorStartDate.getMonth() / 3) + ganttOffset * 2;
      const endQIdx = anchorEndDate.getFullYear() * 4 + Math.floor(anchorEndDate.getMonth() / 3);
      const rawSpanQ = endQIdx - (anchorStartDate.getFullYear() * 4 + Math.floor(anchorStartDate.getMonth() / 3)) + 1;
      const totalQuarters = Math.min(8, Math.max(4, rawSpanQ + 1));
      for (let i = 0; i < totalQuarters; i++) {
        const qIndex = startQIdx + i;
        const year = Math.floor(qIndex / 4);
        const q = ((qIndex % 4) + 4) % 4;
        const start = new Date(year, q * 3, 1);
        const end = new Date(year, q * 3 + 3, 1);
        columns.push({
          label: `${year} Q${q + 1}`,
          subLabel: `${q * 3 + 1}-${q * 3 + 3}月`,
          start: start.getTime(),
          end: end.getTime(),
        });
      }
    }

    const startTs = columns[0].start;
    const endTs = columns[columns.length - 1].end;
    const totalDuration = Math.max(1, endTs - startTs);
    const todayTs = today.getTime();
    const todayPct = ((todayTs - startTs) / totalDuration) * 100;
    const showTodayLine = todayPct >= 0 && todayPct <= 100;
    const minTableWidth = Math.max(760, 260 + columns.length * (ganttZoom === 'week' ? 88 : 115));

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
              BD Schedule 時間軸甘特圖
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {startMonth || endMonth
                ? `已自動對齊篩選區間 (${startMonth || '起'} ~ ${endMonth || '迄'}) 並涵蓋至少 4 個刻度，亦可手動前後平移`
                : '預設自動掃描所有商機排程全貌，支援週 / 月 / 季切換與前後區間平移'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Flexible Pan Controls */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGanttOffset(o => o - 1)}
                className="px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold"
                title="往前平移區間"
              >
                ◀ 前移
              </button>
              <button
                type="button"
                onClick={() => setGanttOffset(0)}
                className="px-2.5 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold"
                title="重設回自動全貌 / 篩選起點"
              >
                自動全貌
              </button>
              <button
                type="button"
                onClick={() => setGanttOffset(o => o + 1)}
                className="px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold"
                title="往後平移區間"
              >
                後移 ▶
              </button>
            </div>

            {/* Week / Month / Quarter Zoom Switcher */}
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              {(
                [
                  { id: 'week', label: '週 (Week)' },
                  { id: 'month', label: '月 (Month)' },
                  { id: 'quarter', label: '季 (Quarter)' },
                ] as const
              ).map(z => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    setGanttZoom(z.id);
                    setGanttOffset(0);
                  }}
                  className={`px-3 py-1 rounded-lg font-bold transition-all ${
                    ganttZoom === z.id
                      ? theme.badgeBg
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            {/* Stage Dots Toggle */}
            <label className="inline-flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showStagesOnGantt}
                onChange={e => setShowStagesOnGantt(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-600 cursor-pointer"
              />
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">顯示階段圓點</span>
            </label>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <div style={{ minWidth: `${minTableWidth}px` }}>
            {/* Header Row */}
            <div className="flex bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <div className="w-64 flex-shrink-0 px-4 py-3 border-r border-slate-200 dark:border-slate-800 sticky left-0 z-20 bg-slate-50 dark:bg-slate-800">
                {isBD ? '商機與產品線 (點擊看詳情)' : `${domainMeta.entityLabel}與階段 (點擊看詳情)`}
              </div>
              <div
                className="flex-1 grid text-center"
                style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
              >
                {columns.map(col => (
                  <div
                    key={col.start}
                    className="py-2.5 border-r last:border-r-0 border-slate-200/70 dark:border-slate-700/60"
                  >
                    <div>{col.label}</div>
                    {col.subLabel && <div className="text-[10px] font-normal text-slate-400">{col.subLabel}</div>}
                  </div>
                ))}
              </div>
            </div>

            {/* Body Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {displayedOpportunities.map(opp => {
                const pLine = productLines.find(p => p.id === opp.productLineId);
                const currentStage = stages.find(s => s.id === opp.stageId);

                const schedDates = Object.values(opp.schedules || {})
                  .filter(Boolean)
                  .map(d => new Date(d).getTime())
                  .filter(ts => !Number.isNaN(ts));

                const rawStart =
                  schedDates.length > 0
                    ? Math.min(...schedDates)
                    : new Date(opp.expectedCloseDate).getTime() - 45 * 86400000;
                const expCloseTs = opp.expectedCloseDate ? new Date(opp.expectedCloseDate).getTime() : NaN;
                const maxSchedTs = schedDates.length > 0 ? Math.max(...schedDates) : NaN;
                // 修復 Quick-Create 只有單一排程日時甘特條過短的問題：延伸至預計結案日或 +30 天
                let rawEnd = !Number.isNaN(maxSchedTs) ? maxSchedTs : expCloseTs;
                if (Number.isNaN(rawEnd) || rawEnd <= rawStart) {
                  rawEnd = !Number.isNaN(expCloseTs) && expCloseTs > rawStart ? expCloseTs : rawStart + 30 * 86400000;
                }

                const isCompletelyOutside = rawEnd < startTs || rawStart > endTs;
                const oppStart = Math.max(startTs, rawStart);
                const oppEnd = Math.min(endTs, Math.max(rawEnd, rawStart + 7 * 86400000));

                const leftPct = Math.max(0, ((oppStart - startTs) / totalDuration) * 100);
                const widthPct = isCompletelyOutside
                  ? 0
                  : Math.max(4, Math.min(100 - leftPct, ((oppEnd - oppStart) / totalDuration) * 100));

                return (
                  <div
                    key={opp.id}
                    onClick={() => handleSelectCard(opp)}
                    className="flex items-center hover:bg-slate-50/70 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                  >
                    {/* Sticky Left Column */}
                    <div className="w-64 flex-shrink-0 px-4 py-3.5 border-r border-slate-200 dark:border-slate-800 sticky left-0 z-10 bg-white dark:bg-slate-900 space-y-1">
                      <p className="font-extrabold text-slate-800 dark:text-slate-100 truncate">{opp.title}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isBD && (
                          <span className="text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded">
                            {pLine?.name || '未設產品線'}
                          </span>
                        )}
                        {(() => {
                          const stToken = getStageTokenById(opp.stageId);
                          return (
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${stToken.pillClass}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${stToken.barBg}`} />
                              {currentStage?.name || '未知階段'}
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Timeline Cell */}
                    <div className="flex-1 h-16 relative flex items-center">
                      {/* Background Grid */}
                      <div
                        className="absolute inset-0 grid pointer-events-none"
                        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
                      >
                        {columns.map(c => (
                          <div
                            key={c.start}
                            className="border-r last:border-r-0 border-slate-100 dark:border-slate-800/60"
                          />
                        ))}
                      </div>

                      {/* Today Vertical Reference Line */}
                      {showTodayLine && (
                        <div
                          style={{ left: `${todayPct}%` }}
                          className="absolute top-0 bottom-0 w-0.5 bg-rose-500/75 z-10 pointer-events-none"
                          title={`今日：${formatLocalDate(today)}`}
                        />
                      )}

                      {/* Full-Height Progress Bar (User's Preferred Style) */}
                      {widthPct > 0 ? (
                        <div
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className="absolute top-2.5 h-7 rounded-lg border border-slate-300/80 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/70 overflow-hidden flex items-center shadow-xs select-none"
                        >
                          <div
                            style={{ width: `${isBD ? opp.winProbability : 100}%` }}
                            className={`h-full ${theme.progressBar} ${isBD ? 'opacity-85' : 'opacity-45'} transition-all duration-300`}
                          />
                          <span className="absolute inset-x-0 mx-auto text-[10px] font-extrabold text-slate-800 dark:text-white pointer-events-none truncate px-2 text-center drop-shadow-xs">
                            {isBD ? `${opp.winProbability}% | ${currentStage?.name}` : currentStage?.name}
                          </span>
                        </div>
                      ) : (
                        <span className="mx-auto text-[10px] text-slate-400 italic">
                          排程落於目前時間視窗外（可切換「月 / 季」檢視）
                        </span>
                      )}

                      {/* Baseline + Stage Milestone Dots Below Bar */}
                      {showStagesOnGantt && (
                        <div className="absolute top-[49px] left-0 w-full h-[1px] bg-slate-200/80 dark:bg-slate-800 pointer-events-none" />
                      )}

                      {showStagesOnGantt &&
                        stages
                          .filter(st => st.outcome !== 'LOST')
                          .map((st, stIdx) => {
                            const dateStr = opp.schedules?.[st.id];
                            if (!dateStr) return null;
                            const dateTs = new Date(dateStr).getTime();
                            if (dateTs < startTs || dateTs > endTs) return null;
                            const pct = ((dateTs - startTs) / totalDuration) * 100;
                            const dotClass = getStageColor(stIdx, stages.length, variant, st.outcome).dotBg;

                          return (
                            <div
                              key={st.id}
                              style={{ left: `${pct}%` }}
                              className="absolute -translate-x-1/2 top-[49px] -translate-y-1/2 flex flex-col items-center group/dot z-20"
                            >
                              <div
                                className={`w-3.5 h-3.5 rounded-full ${dotClass} border border-white dark:border-slate-900 shadow-xs flex items-center justify-center text-[8px] font-black cursor-help hover:scale-125 transition-transform`}
                              >
                                {st.name[0]}
                              </div>
                              <div className="absolute bottom-full mb-1.5 hidden group-hover/dot:block bg-slate-950 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg z-30 whitespace-nowrap">
                                {st.name}: {dateStr}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                );
              })}

              {displayedOpportunities.length === 0 && (
                <div className="py-12 text-center text-slate-400">目前無符合條件的銷售商機資料</div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // TABLE VIEW (Multi-domain: BD shows USD & Product Line; PRODUCT/OPS shows inline stage dropdown & contact/notes)
  // =========================================================================
  const renderTableView = () => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <caption className="visually-hidden">{domainMeta.name} Pipeline 明細表</caption>
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th scope="col" className="py-3 px-4 font-bold">{domainMeta.entityLabel}名稱</th>
              <th scope="col" className="py-3 px-4 font-bold">{isBD ? '客戶公司' : '客戶/對象 (選填)'}</th>
              <th scope="col" className="py-3 px-4 font-bold">{isBD ? '階段 / 贏率' : '目前階段 (快選)'}</th>
              {isBD ? (
                <>
                  <th scope="col" className="py-3 px-4 font-bold">Product Line</th>
                  <th scope="col" className="py-3 px-4 font-bold">AI 標籤預覽</th>
                  <th scope="col" className="py-3 px-4 font-bold text-right">月估金額 (USD)</th>
                  <th scope="col" className="py-3 px-4 font-bold text-right">加權金額 (USD)</th>
                </>
              ) : (
                <>
                  <th scope="col" className="py-3 px-4 font-bold">聯絡對口</th>
                  <th scope="col" className="py-3 px-4 font-bold">說明備註</th>
                  <th scope="col" className="py-3 px-4 font-bold">預計目標日</th>
                </>
              )}
              <th scope="col" className="py-3 px-4 font-bold">{domainMeta.ownerLabel}</th>
              <th scope="col" className="py-3 px-4 font-bold text-center">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedOpportunities.map(opp => {
              const comp = companies.find(c => c.id === opp.companyId);
              const usr = users.find(u => u.id === opp.userId);
              const stgIdx = stages.findIndex(s => s.id === opp.stageId);
              const stg = stages[stgIdx];
              const pl = productLines.find(p => p.id === opp.productLineId);
              const tags = getOppTags(opp);
              const isCollabOnly = checkIsCollabOnly(opp);
              const canEdit = checkCanEdit(opp);
              const canViewCommercial = checkCanViewCommercial(opp);

              return (
                <tr
                  key={opp.id}
                  onClick={() => handleSelectCard(opp)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 font-extrabold text-slate-800 dark:text-slate-100 max-w-[280px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{opp.title}</span>
                      {isCollabOnly && (
                        <span className="flex-shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                          <Users className="w-2.5 h-2.5" /> 協作支援
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={e => handleCopyOppTitle(e, opp.title)}
                        className="flex-shrink-0 p-1 rounded-md text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
                        title="複製完整商機／專案名稱（供跨部出差串接）"
                        aria-label={`複製案名 ${opp.title}`}
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                  <td
                    onClick={e => {
                      if (!opp.companyId) return;
                      e.stopPropagation();
                      setSelectedCompanyId(opp.companyId);
                    }}
                    className={`py-3 px-4 ${opp.companyId ? 'text-slate-600 dark:text-slate-300 hover:underline' : 'text-slate-400 italic'}`}
                  >
                    {comp?.name || (isBD ? '未知客戶' : '內部／未綁定')}
                  </td>
                  <td className="py-3 px-4" onClick={e => !isBD && e.stopPropagation()}>
                    {isBD ? (
                      (() => {
                        const stToken = getStageColor(stgIdx, stages.length, variant, stg?.outcome);
                        return (
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-bold ${stToken.pillClass}`}>
                            <span className={`w-2 h-2 rounded-full ${stToken.barBg}`} />
                            {stg?.name || '未知'} ({opp.winProbability}%)
                          </span>
                        );
                      })()
                    ) : (
                      <select
                        value={opp.stageId}
                        disabled={!canEdit}
                        onChange={e => handleMoveOpportunityStage(opp.id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {stages.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  {isBD ? (
                    <>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{pl?.name || '-'}</td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {tags.length > 0 ? (
                            tags.map(t => (
                              <span
                                key={t.label}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getTagToneClass(t.tone)}`}
                              >
                                ✦ #{t.label}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-800 dark:text-slate-100">
                        {canViewCommercial ? (
                          formatCompactCurrency(opp.amount)
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-sans font-bold text-slate-400">
                            <Lock className="w-3 h-3" /> 保密
                          </span>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-right font-mono font-bold ${theme.accentText}`}>
                        {canViewCommercial ? (
                          formatCompactCurrency(Math.round(opp.amount * (opp.winProbability / 100)))
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-sans font-bold text-slate-400">
                            <Lock className="w-3 h-3" /> 保密
                          </span>
                        )}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{opp.contactName || '—'}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-[260px] truncate">{opp.description || '—'}</td>
                      <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">{opp.expectedCloseDate || '—'}</td>
                    </>
                  )}
                  <td
                    onClick={e => {
                      if (!isBD) return;
                      e.stopPropagation();
                      if (usr) {
                        setSelectedUserForPerf(usr);
                        setIsPerfModalOpen(true);
                      }
                    }}
                    className={`py-3 px-4 text-slate-600 dark:text-slate-300 ${isBD ? 'hover:underline' : ''}`}
                  >
                    {usr?.name.split(' ')[0] || '未指派'}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={e => handleCopyOppTitle(e, opp.title)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-slate-500 hover:text-sky-600 dark:text-slate-300 dark:hover:text-sky-400"
                        title="複製案名"
                        aria-label={`複製案名 ${opp.title}`}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            openModal(opp);
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300"
                          title={`編輯此${domainMeta.entityLabel}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {displayedOpportunities.length === 0 && (
              <tr>
                <td colSpan={isBD ? 9 : 8} className="py-12 text-center text-slate-400">
                  目前篩選條件下無{domainMeta.entityLabel}資料
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // Stages displayed in Kanban (optionally hide LOST stage via explicit stage.outcome)
  const visibleKanbanStages = hideLossStage
    ? stages.filter(s => s.outcome !== 'LOST')
    : stages;

  // Dynamic column width: Variant B has maximum width so columns can sit compactly side by side!
  const kanbanColumnWidthClass =
    variant === 'B'
      ? cardDensity === 'compact'
        ? 'w-56'
        : 'w-64'
      : cardDensity === 'compact'
        ? 'w-64'
        : 'w-72';

  return (
    <div className="space-y-4">
      {/* Top Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Mode Switcher: controlled by domainMeta */}
          {(domainMeta.enableKanban || domainMeta.enableGantt) ? (
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
              {domainMeta.enableKanban && (
                <button
                  type="button"
                  onClick={() => setSubTab('pipeline')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
                    subTab === 'pipeline'
                      ? `bg-white dark:bg-slate-950 ${theme.accentText} shadow-xs`
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <KanbanSquare className="w-3.5 h-3.5" /> 看板
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubTab('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
                  subTab === 'table'
                    ? `bg-white dark:bg-slate-950 ${theme.accentText} shadow-xs`
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" /> 表格清單
              </button>
              {domainMeta.enableGantt && (
                <button
                  type="button"
                  onClick={() => setSubTab('schedule')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all ${
                    subTab === 'schedule'
                      ? `bg-white dark:bg-slate-950 ${theme.accentText} shadow-xs`
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <GanttChartSquare className="w-3.5 h-3.5" /> {isBD ? 'BD Schedule' : '時程甘特圖'}
                </button>
              )}
            </div>
          ) : (
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${domainMeta.badgeClass}`}>
              <Table2 className="w-3.5 h-3.5" /> {domainMeta.name}清單（表格檢視）
            </span>
          )}

          {/* Kanban-only Density & Hide Loss Controls */}
          {subTab === 'pipeline' && (
            <>
              <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <button
                  type="button"
                  onClick={() => setCardDensity('normal')}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    cardDensity === 'normal'
                      ? 'bg-white dark:bg-slate-950 text-slate-800 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  標準卡片
                </button>
                <button
                  type="button"
                  onClick={() => setCardDensity('compact')}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    cardDensity === 'compact'
                      ? 'bg-white dark:bg-slate-950 text-slate-800 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  精簡高密
                </button>
              </div>

              {isBD && (
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hideLossStage}
                    onChange={e => setHideLossStage(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span>隱藏流失欄</span>
                </label>
              )}
            </>
          )}
        </div>

        {/* Slicers (Month Range + Org + Conditional Sales Rep + Company) + Export + Add Button */}
        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto justify-end">
          {/* Month Range Picker (#2) */}
          <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1 text-xs">
            <CalendarRange className={`w-3.5 h-3.5 flex-shrink-0 ${theme.accentText}`} />
            <input
              type="month"
              value={startMonth}
              onChange={e => {
                setStartMonth(e.target.value);
                setGanttOffset(0);
              }}
              className="bg-transparent text-slate-700 dark:text-slate-200 font-semibold outline-none w-[106px]"
              title="開始月份"
            />
            <span className="text-slate-400">~</span>
            <input
              type="month"
              value={endMonth}
              onChange={e => {
                setEndMonth(e.target.value);
                setGanttOffset(0);
              }}
              className="bg-transparent text-slate-700 dark:text-slate-200 font-semibold outline-none w-[106px]"
              title="結束月份"
            />
            {(startMonth || endMonth) && (
              <button
                type="button"
                onClick={() => {
                  setStartMonth('');
                  setEndMonth('');
                  setGanttOffset(0);
                }}
                className="text-[10px] font-bold text-rose-500 px-1"
                title="清除月份範圍"
              >
                ✕
              </button>
            )}
          </div>

          {currentUser?.role !== 'AM' && (
            <div className="flex items-center gap-1.5">
              <FolderTree className={`w-4 h-4 ${theme.accentText}`} />
              <select
                value={selectedOrgId}
                onChange={e => setSelectedOrgId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="" className="bg-white dark:bg-slate-950">所有部門</option>
                {renderOrgOptions(null)}
              </select>
            </div>
          )}

          {/* Conditional Sales Rep Slicer (#6) */}
          {currentUser?.role !== 'AM' && eligibleReps.length > 0 && (
            <div className="flex items-center gap-1.5">
              <UserIcon className={`w-4 h-4 ${theme.accentText}`} />
              <select
                value={selectedUserId}
                onChange={e => setSelectedUserId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="" className="bg-white dark:bg-slate-950">全部 Sales Rep ({eligibleReps.length})</option>
                {eligibleReps.map(rep => (
                  <option key={rep.id} value={rep.id} className="bg-white dark:bg-slate-950">
                    {rep.name}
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
              emptyLabel="所有客戶公司"
              ariaLabel="篩選客戶公司"
              size="sm"
              className="w-44 sm:w-52"
              priorityIds={opportunities.map(o => o.companyId).filter(Boolean)}
            />
          </div>

          <button
            onClick={handleExportPipeline}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>匯出</span>
          </button>

          <button
            onClick={() => openModal(null)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all ${theme.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            <span>新增{domainMeta.entityLabel}</span>
          </button>
        </div>
      </div>

      {/* Ownership filter bar when collaborator-only opportunities exist */}
      {hasCollabOpps && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          <span className="text-xs font-extrabold inline-flex items-center gap-1 mr-1 text-indigo-600 dark:text-indigo-400">
            <Users className="w-3.5 h-3.5" /> 案件歸屬：
          </span>
          {(
            [
              { id: 'ALL', label: `全部 (${opportunities.length})` },
              {
                id: 'OWNED',
                label: `我負責的 (${opportunities.filter(o => !checkIsCollabOnly(o)).length})`,
              },
              {
                id: 'COLLAB',
                label: `協作支援 (${opportunities.filter(o => checkIsCollabOnly(o)).length})`,
              },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCollabFilter(tab.id)}
              className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                collabFilter === tab.id
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Variant C Optional AI Tag Quick Filter Strip */}
      {variant === 'C' && allDetectedTagLabels.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          <span className={`text-xs font-extrabold inline-flex items-center gap-1 mr-1 ${theme.accentText}`}>
            <Sparkles className="w-3.5 h-3.5" /> AI 標籤快篩：
          </span>
          <button
            onClick={() => setAiTagFilter('')}
            className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
              aiTagFilter === ''
                ? theme.activeNav
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            全部 ({opportunities.length})
          </button>
          {allDetectedTagLabels.map(lbl => (
            <button
              key={lbl}
              onClick={() => setAiTagFilter(aiTagFilter === lbl ? '' : lbl)}
              className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-all ${
                aiTagFilter === lbl
                  ? theme.activeNav
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              ✦ #{lbl}
            </button>
          ))}
        </div>
      )}

      {/* Main View Content */}
      {subTab === 'pipeline' && (
        <div className="space-y-3">
          {/* Stage Minimap Bar + Prominent Left/Right Horizontal Scroll Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              <span className="text-[11px] font-bold text-slate-400 flex-shrink-0 mr-1">
                階段速覽：
              </span>
              {visibleKanbanStages.map(st => {
                const stOpps = displayedOpportunities.filter(o => o.stageId === st.id);
                const stSum = stOpps.reduce(
                  (sum, o) => sum + (checkCanViewCommercial(o) ? o.amount : 0),
                  0
                );
                const stToken = getStageTokenById(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => scrollToStageColumn(st.id)}
                    className={`flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold transition-all hover:opacity-85 ${stToken.pillClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${stToken.barBg}`} />
                    <span>{st.name}</span>
                    <span className="text-[11px] px-1.5 rounded-full bg-white/70 dark:bg-slate-950/50 font-mono">
                      {isBD ? `${stOpps.length} · ${formatCompactUsd(stSum)}` : `${stOpps.length} 件`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => scrollKanban(-320)}
                className="p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs"
                title="向左捲動看板"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollKanban(320)}
                className="p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs"
                title="向右捲動看板"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Kanban Board */}
          <div
            ref={kanbanScrollRef}
            className="flex items-start gap-3.5 overflow-x-auto pb-4 scroll-smooth"
          >
            {visibleKanbanStages.map(stage => {
              const stageOpps = displayedOpportunities.filter(o => o.stageId === stage.id);
              const totalAmount = stageOpps.reduce(
                (sum, o) => sum + (checkCanViewCommercial(o) ? o.amount : 0),
                0
              );
              const isOver = dragOverStageId === stage.id;
              const stageColor = getStageTokenById(stage.id);

              return (
                <div
                  id={`kanban-col-${stage.id}`}
                  key={stage.id}
                  onDragOver={e => handleDragOver(e, stage.id)}
                  onDragLeave={handleDragLeave}
                  onDrop={e => handleDrop(e, stage.id)}
                  className={`flex-shrink-0 ${kanbanColumnWidthClass} bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 flex flex-col kanban-column ${
                    isOver ? 'drag-over' : ''
                  }`}
                >
                  {/* Colored Top Accent Bar */}
                  <div className={`h-1.5 rounded-full mb-2.5 ${stageColor.barBg}`} />

                  {/* Stage Header */}
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-extrabold truncate ${stageColor.pillClass}`}>
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${stageColor.barBg}`} />
                        <span className="truncate">{stage.name}</span>
                      </span>
                      <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        {stageOpps.length}
                      </span>
                    </div>
                    <button
                      onClick={() => openModal(null, stage.id)}
                      className="p-1 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                      title="在此階段新增商機"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-2.5 mb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                    {isBD ? (
                      <>
                        <span>贏率 {stage.defaultWinProbability}%</span>
                        <span className={`font-bold font-mono ${theme.accentText}`}>
                          {formatCompactCurrency(totalAmount)}
                        </span>
                      </>
                    ) : (
                      <span>{stageOpps.length} 件{domainMeta.entityLabel}</span>
                    )}
                  </div>

                  {/* Cards */}
                  <div className="space-y-2.5 min-h-[380px] overflow-y-auto pr-0.5">
                    {stageOpps.map(opp => {
                      const company = companies.find(c => c.id === opp.companyId);
                      const assignedUser = users.find(u => u.id === opp.userId);
                      const oppTags = getOppTags(opp);
                      const isDockedSelected = variant === 'C' && copilotOppId === opp.id;
                      const isCollabOnly = checkIsCollabOnly(opp);
                      const canEdit = checkCanEdit(opp);
                      const canViewCommercial = checkCanViewCommercial(opp);

                      return (
                        <div
                          key={opp.id}
                          draggable={canEdit}
                          onDragStart={e => {
                            if (!canEdit) {
                              e.preventDefault();
                              return;
                            }
                            handleDragStart(e, opp.id);
                          }}
                          onClick={() => handleSelectCard(opp)}
                          className={`bg-white dark:bg-slate-800/90 border rounded-xl shadow-xs hover:shadow-md cursor-pointer transition-all duration-150 group relative ${
                            cardDensity === 'compact' ? 'p-2.5 pr-14' : 'p-3.5 pr-14'
                          } ${
                            isDockedSelected
                              ? `${theme.accentBorder} ring-2 ring-violet-500/30`
                              : isCollabOnly
                              ? 'border-indigo-200 dark:border-indigo-800/80 hover:border-indigo-400 dark:hover:border-indigo-600'
                              : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-500'
                          }`}
                        >
                          <div className="absolute top-2 right-2 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={e => handleCopyOppTitle(e, opp.title)}
                              className="p-1 rounded-lg bg-slate-100 hover:bg-sky-50 dark:bg-slate-700 dark:hover:bg-sky-900/50 text-slate-400 hover:text-sky-600 dark:hover:text-sky-300 transition-all"
                              title="複製完整商機／專案名稱"
                              aria-label={`複製案名 ${opp.title}`}
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  openModal(opp);
                                }}
                                className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-all"
                                title="編輯此商機"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {isCollabOnly && (
                            <div className="mb-1">
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                                <Users className="w-2.5 h-2.5" /> 協作支援
                              </span>
                            </div>
                          )}

                          <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 leading-snug group-hover:underline">
                            {opp.title}
                          </h4>

                          <div
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedCompanyId(opp.companyId);
                            }}
                            className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-500 mt-1.5 cursor-pointer"
                            title="點擊以過濾此客戶商機"
                          >
                            <Building2 className="w-3 h-3 flex-shrink-0" />
                            <span className="truncate hover:underline">{company?.name || '未知客戶'}</span>
                          </div>

                          {/* AI Tag preview chips on Standard Cards */}
                          {cardDensity === 'normal' && oppTags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {oppTags.slice(0, 2).map(t => (
                                <span
                                  key={t.label}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getTagToneClass(t.tone)}`}
                                >
                                  ✦ #{t.label}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/70">
                            <div
                              onClick={e => {
                                e.stopPropagation();
                                if (assignedUser) {
                                  setSelectedUserForPerf(assignedUser);
                                  setIsPerfModalOpen(true);
                                }
                              }}
                              className="flex items-center gap-1 hover:text-blue-500 cursor-pointer"
                              title="點擊查看該業務績效與管線"
                            >
                              <UserIcon className="w-3 h-3 text-slate-400" />
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[75px] hover:underline">
                                {assignedUser?.name.split(' ')[0] || '未指派'}
                              </span>
                            </div>
                            {isBD && (
                              <div className="text-right">
                                {canViewCommercial ? (
                                  <>
                                    <span className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">
                                      {formatCompactCurrency(opp.amount)}
                                    </span>
                                    <span className={`ml-1 text-[10px] font-bold ${theme.accentText}`}>
                                      {opp.winProbability}%
                                    </span>
                                  </>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400">
                                    <Lock className="w-2.5 h-2.5" /> 保密
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {stageOpps.length === 0 && (
                      <div className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl h-20 text-slate-400 text-xs">
                        無商機，可拖曳至此
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'table' && renderTableView()}
      {subTab === 'schedule' && renderGanttChart()}

      {/* 新增/編輯商機 2-Tab Modal (原生 <dialog>) */}
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        ariaLabelledBy={oppModalTitleId}
        lightDismiss
        className="max-w-lg"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full shadow-2xl p-6 relative overflow-hidden text-slate-800 dark:text-slate-100">
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            aria-label="關閉商機編輯視窗"
            className="absolute right-5 top-5 p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <h1 id={oppModalTitleId} className="text-base font-extrabold text-slate-800 dark:text-white mb-5">
            {editingOpp ? `編輯${domainMeta.entityLabel}詳情` : `新增${domainMeta.name}${domainMeta.entityLabel}`}
          </h1>

            <div className="flex border-b border-slate-100 dark:border-slate-800 mb-5 text-center">
              <button
                type="button"
                onClick={() => setModalTab('info')}
                className={`flex-1 pb-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
                  modalTab === 'info'
                    ? `${theme.accentText} border-current`
                    : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                }`}
              >
                {isBD ? 'BD Info (基本資料)' : '基本資料'}
              </button>
              <button
                type="button"
                onClick={() => setModalTab('schedule_budget')}
                className={`flex-1 pb-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
                  modalTab === 'schedule_budget'
                    ? `${theme.accentText} border-current`
                    : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                }`}
              >
                {MODULES.budget ? 'Schedule & Budget (排程預算)' : 'Schedule (目標排程)'}
              </button>
            </div>

            <form onSubmit={handleSaveOpportunity} className="space-y-4">
              {modalTab === 'info' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                      {domainMeta.entityLabel}名稱 *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isBD ? '例如: TSMC MES 升級系統授權' : activeDomain === 'PRODUCT' ? '例如: NextGen Edge AI 模組開發' : '例如: 泰國廠證照審查支援'}
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {isBD ? '客戶公司 *' : `客戶／對象 (選填) 與${domainMeta.ownerLabel}`}
                      </label>
                      {isBD && (
                        <button
                          type="button"
                          onClick={() => setInlineNewCompany(!inlineNewCompany)}
                          className={`text-xs font-bold hover:underline ${theme.accentText}`}
                        >
                          {inlineNewCompany ? '← 選擇現有客戶' : '+ 直接建立新客戶'}
                        </button>
                      )}
                    </div>
                    {inlineNewCompany ? (
                      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                        <input
                          type="text"
                          required
                          placeholder="新客戶公司名稱 *"
                          value={inlineCompName}
                          onChange={e => setInlineCompName(e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          placeholder="產業別"
                          value={inlineCompIndustry}
                          onChange={e => setInlineCompIndustry(e.target.value)}
                          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <CompanyCombobox
                          companies={companies}
                          value={companyId}
                          onChange={setCompanyId}
                          allowEmpty={!isBD}
                          emptyLabel="無（內部專案／事件）"
                          ariaLabel="選擇客戶公司"
                          size="md"
                        />

                        <select
                          value={userId}
                          onChange={e => {
                            const nextOwnerId = e.target.value;
                            setUserId(nextOwnerId);
                            setCollaboratorUserIds(prev => prev.filter(id => id !== nextOwnerId));
                          }}
                          disabled={currentUser?.role === 'AM'}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs disabled:opacity-60"
                        >
                          {users.map(u => (
                            <option key={u.id} value={u.id} className="bg-white dark:bg-slate-950">
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {isBD ? (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                            Product Line *
                          </label>
                          <select
                            value={productLineId}
                            onChange={e => setProductLineId(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                          >
                            {productLines.map(p => (
                              <option key={p.id} value={p.id} className="bg-white dark:bg-slate-950">
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                            每月數量 *
                          </label>
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="如: 10"
                            value={monthlyQuantity}
                            onChange={e => setMonthlyQuantity(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                            預估單價 (USD) *
                          </label>
                          <input
                            type="number"
                            required
                            min="1"
                            placeholder="如: 15000"
                            value={unitPrice}
                            onChange={e => setUnitPrice(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>

                      <div className={`p-3.5 rounded-xl border ${theme.accentSoftBg} ${theme.accentBorder}`}>
                        <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Monthly Deal Revenue (USD)
                        </span>
                        <div className={`text-lg font-black font-mono mt-0.5 ${theme.accentText}`}>
                          US${((parseInt(monthlyQuantity) || 0) * (parseFloat(unitPrice) || 0)).toLocaleString('en-US')}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                            初始 / 目前階段
                          </label>
                          <select
                            value={stageId}
                            disabled={Boolean(editingOpp)}
                            onChange={e => setStageId(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs disabled:opacity-60"
                          >
                            {stages.map(s => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                            聯絡對口 / 窗口 (選填)
                          </label>
                          <input
                            type="text"
                            placeholder="例：廠長、法務窗口或部門對口"
                            value={contactName}
                            onChange={e => setContactName(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                          專案 / 事件說明備註 (選填)
                        </label>
                        <textarea
                          rows={3}
                          placeholder="簡述本項目的範疇、目標或目前進度備忘..."
                          value={itemDescription}
                          onChange={e => setItemDescription(e.target.value)}
                          className="w-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                          預計目標日期
                        </label>
                        <input
                          type="date"
                          value={expectedCloseDate}
                          onChange={e => setExpectedCloseDate(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                        />
                      </div>
                    </>
                  )}

                  {/* Collaborator invitation & commercial-details toggle */}
                  <div className="p-3.5 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                        <Users className="w-3.5 h-3.5" />
                        <span>協作／支援成員（選填）</span>
                      </label>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                        已邀 {collaboratorUserIds.length} 位
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      受邀成員可在管線中檢視本案（唯讀）、登記自己的跟進活動與發起出差申請，且不會重複計入個人或部門業績。
                    </p>
                    <ApproverPicker
                      eligibleApprovers={users.filter(u => u.id !== userId)}
                      selectedIds={collaboratorUserIds}
                      onChange={setCollaboratorUserIds}
                      orgs={organizations}
                      placeholder="輸入同仁姓名、工號或部門搜尋加入..."
                      emptyPoolText="尚未邀請任何協作支援成員"
                      emptyEligibleText="(系統尚無其他可邀請的成員帳號)"
                      listboxLabel="可邀請之協作支援成員清單"
                      removeLabelPrefix="移除協作支援成員"
                      searchNotFoundLabel="找不到符合「{query}」的未加入成員"
                      allSelectedLabel="所有其他成員皆已加入"
                    />
                    {isBD && (
                      <label className="flex items-start gap-2 pt-1.5 border-t border-indigo-200/60 dark:border-indigo-800/50 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={collaboratorShowCommercial}
                          onChange={e => setCollaboratorShowCommercial(e.target.checked)}
                          className="mt-0.5 rounded text-indigo-600"
                        />
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          允許協作支援成員檢視單價、月營收與預算等商業細節
                          <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                            未勾選時，協作支援成員僅能看到案名、客戶、階段、活動與出差資訊（金額將顯示為「保密」）。
                          </span>
                        </span>
                      </label>
                    )}
                  </div>

                  {editingOpp && isBD && (
                    <div className="grid grid-cols-3 gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-center">
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 mb-0.5">銷售階段</span>
                        <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg">
                          {stages.find(s => s.id === stageId)?.name || '未知'}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 mb-0.5">目前贏率</span>
                        <span className="text-[11px] font-extrabold text-amber-500 bg-amber-500/10 px-2.5 py-0.5 rounded-lg">
                          {winProbability}%
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-slate-400 mb-0.5">預估結案日</span>
                        <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg ${theme.accentSoftBg} ${theme.accentText}`}>
                          {expectedCloseDate || '未定'}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <Calendar className={`w-3.5 h-3.5 ${theme.accentText}`} /> 各銷售階段預定時程 (Schedule)
                    </span>
                    <div className="grid grid-cols-2 gap-3 max-h-[160px] overflow-y-auto pr-1 border border-slate-200 dark:border-slate-800 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50">
                      {stages.filter(st => st.outcome !== 'LOST').map(st => (
                        <div key={st.id} className="space-y-1">
                          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate">
                            {st.name}
                          </label>
                          <input
                            type="date"
                            value={oppSchedules[st.id] || ''}
                            onChange={e => setOppSchedules({ ...oppSchedules, [st.id]: e.target.value })}
                            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {MODULES.budget && (
                    <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                      <div className="flex justify-between items-center">
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          <Coins className={`w-3.5 h-3.5 ${theme.accentText}`} /> 預算費用配置 (Budgets)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setOppBudgets([...oppBudgets, { budgetItemId: budgetItems[0]?.id || '', amount: 0 }])
                          }
                          className={`text-xs font-bold flex items-center gap-1 ${theme.accentText}`}
                        >
                          <Plus className="w-3.5 h-3.5" /> 新增預算
                        </button>
                      </div>
                      <div className="max-h-[140px] overflow-y-auto space-y-2 pr-1">
                        {oppBudgets.map((b, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <select
                              value={b.budgetItemId}
                              onChange={e => {
                                const next = [...oppBudgets];
                                next[idx].budgetItemId = e.target.value;
                                setOppBudgets(next);
                              }}
                              className="flex-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                            >
                              {budgetItems.map(item => (
                                <option key={item.id} value={item.id} className="bg-white dark:bg-slate-950">
                                  {item.name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              placeholder="費用 (USD)"
                              value={b.amount || ''}
                              onChange={e => {
                                const next = [...oppBudgets];
                                next[idx].amount = parseInt(e.target.value) || 0;
                                setOppBudgets(next);
                              }}
                              className="w-28 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => setOppBudgets(oppBudgets.filter((_, i) => i !== idx))}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                        {oppBudgets.length === 0 && (
                          <p className="text-[11px] text-slate-400 italic py-1 pl-1">目前無配置預算項目費用</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-100 dark:border-slate-800">
                {editingOpp ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteOpportunity(editingOpp.id)}
                    className="flex items-center gap-1.5 text-xs text-rose-500 hover:text-rose-600 font-bold border border-rose-200 dark:border-rose-900 px-3 py-2 rounded-xl"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>刪除商機</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-semibold"
                  >
                    取消
                  </button>
                  <button type="submit" className={`px-5 py-2 rounded-xl text-xs font-bold ${theme.primaryBtn}`}>
                    儲存
                  </button>
                </div>
              </div>
            </form>
          </div>
      </ModalDialog>

      {/* 商機時程與活動歷程 Drawer (原生 <dialog> placement="right") */}
      <ModalDialog
        open={isDrawerOpen && Boolean(selectedOppForDrawer)}
        onClose={() => setIsDrawerOpen(false)}
        ariaLabelledBy={drawerTitleId}
        placement="right"
        lightDismiss
        className="max-w-[480px]"
      >
        {selectedOppForDrawer && (() => {
          const company = companies.find(c => c.id === selectedOppForDrawer.companyId);
          const assignedUser = users.find(u => u.id === selectedOppForDrawer.userId);
          const tags = getOppTags(selectedOppForDrawer);
          const drawerIsCollabOnly = checkIsCollabOnly(selectedOppForDrawer);
          const drawerCanEdit = checkCanEdit(selectedOppForDrawer);
          return (
            <div className="h-dvh w-full bg-white dark:bg-slate-900 shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100">
              <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {drawerIsCollabOnly && (
                    <span className="mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                      <Users className="w-3 h-3" /> 協作支援（唯讀）
                    </span>
                  )}
                  <div className="flex items-start gap-2">
                    <h1 id={drawerTitleId} className="text-base font-extrabold text-slate-800 dark:text-white leading-snug">
                      {selectedOppForDrawer.title}
                    </h1>
                    <button
                      type="button"
                      onClick={e => handleCopyOppTitle(e, selectedOppForDrawer.title)}
                      className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-[10px] font-bold transition-colors"
                      title="複製完整商機／專案名稱（供跨部支援出差串接）"
                    >
                      <Copy className="w-3 h-3" /> 複製案名
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span className="text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded flex items-center gap-1">
                      <Building2 className="w-3 h-3 text-slate-400" aria-hidden="true" /> {company?.name || '內部專案／未綁定'}
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded flex items-center gap-1 ${theme.accentSoftBg} ${theme.accentText}`}>
                      <UserIcon className="w-3 h-3" aria-hidden="true" /> {domainMeta.ownerLabel}: {assignedUser?.name}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  aria-label="關閉商機詳情抽屜"
                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Quick Stage Switcher (免跨 6 欄拖曳即可快速切換階段！) */}
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {drawerCanEdit ? '快速切換階段' : '目前階段（協作唯讀）'}
                  </span>
                  <select
                    value={selectedOppForDrawer.stageId}
                    disabled={!drawerCanEdit}
                    onChange={e => handleMoveOpportunityStage(selectedOppForDrawer.id, e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {stages.map(st => (
                      <option key={st.id} value={st.id} className="bg-white dark:bg-slate-950">
                        {isBD ? `${st.name} (${st.defaultWinProbability}%)` : st.name}
                      </option>
                    ))}
                  </select>
                </div>
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map(t => (
                      <span
                        key={t.label}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTagToneClass(t.tone)}`}
                      >
                        ✦ #{t.label}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5">
                  <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                    排程里程碑 (Target Schedules)
                  </h4>
                  <div className="border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-950/30 rounded-2xl">
                    <div className="relative pl-6 border-l border-slate-200 dark:border-slate-700 space-y-3.5">
                      {stages.filter(st => st.outcome !== 'LOST').map(st => {
                        const dateStr = selectedOppForDrawer.schedules?.[st.id];
                        const isActive = selectedOppForDrawer.stageId === st.id;
                        return (
                          <div key={st.id} className="relative">
                            <div
                              className={`absolute -left-[29px] top-0.5 w-3.5 h-3.5 rounded-full border-2 ${
                                isActive
                                  ? 'bg-blue-500 border-blue-500'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                              }`}
                            />
                            <div className="flex justify-between items-center text-xs">
                              <span
                                className={`font-bold ${
                                  isActive ? theme.accentText : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {st.name}
                              </span>
                              <span className="text-[11px] text-slate-400 font-mono font-bold">
                                {dateStr || '未定日期'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                    快速登記活動 (Add Activity)
                  </h4>
                  <form
                    onSubmit={handleSaveQuickActivity}
                    className="space-y-3 border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-950/30 rounded-2xl text-xs"
                  >
                    <input
                      type="text"
                      required
                      placeholder="例如: 前往拜訪客戶、確認報價與 POC 時程..."
                      value={quickActDesc}
                      onChange={e => setQuickActDesc(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={quickActType}
                        onChange={e => setQuickActType(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                      >
                        {activityTypes.map(t => (
                          <option key={t.id} value={t.name} className="bg-white dark:bg-slate-950">
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="datetime-local"
                        required
                        value={quickActDueDate}
                        onChange={e => setQuickActDueDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        className={`flex-1 py-2 rounded-xl font-bold flex items-center justify-center gap-1 ${theme.primaryBtn}`}
                      >
                        <Plus className="w-3.5 h-3.5" /> <span>送出登記</span>
                      </button>
                      {MODULES.travel && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedOppForDrawer) return;
                            const newActId = generateId('act');
                            const selectedTypeCfg = activityTypes.find(t => t.name === quickActType);
                            const travelCapableType =
                              selectedTypeCfg?.supportsTravel
                                ? selectedTypeCfg.name
                                : activityTypes.find(t => t.supportsTravel)?.name ||
                                  quickActType ||
                                  '商務會議';
                            setPendingQuickActType(travelCapableType);
                            const dtParts = (quickActDueDate || '').split('T');
                            setTripPrefill({
                              domain: activeDomain,
                              companyId: selectedOppForDrawer.companyId || '',
                              opportunityId: selectedOppForDrawer.id,
                              activityId: newActId,
                              reason: quickActDesc.trim(),
                              startDate: dtParts[0] || undefined,
                              startTime: dtParts[1]?.slice(0, 5) || undefined,
                            });
                            setTripModalOpen(true);
                          }}
                          className="flex-1 py-2 px-3 rounded-xl font-bold flex items-center justify-center gap-1 border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-colors"
                        >
                          <Plane className="w-3.5 h-3.5" /> <span>發出出差申請</span>
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                    歷史活動與任務紀錄 ({drawerActivities.length})
                  </h4>
                  <div className="space-y-2.5">
                    {drawerActivities.length > 0 ? (
                      drawerActivities.map(act => {
                        const toggleComplete = async () => {
                          await db.saveActivity({ ...act, isCompleted: !act.isCompleted });
                          loadDrawerActivities(selectedOppForDrawer.id);
                          bumpDataVersion();
                        };
                        return (
                          <div
                            key={act.id}
                            className="p-3 bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-start gap-2.5 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={act.isCompleted}
                              onChange={toggleComplete}
                              className="mt-0.5 rounded text-blue-600 cursor-pointer w-3.5 h-3.5"
                            />
                            <div className="flex-1 min-w-0">
                              <p
                                className={`font-semibold ${
                                  act.isCompleted
                                    ? 'text-slate-400 line-through'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {act.description}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                <span className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 font-bold rounded">
                                  {act.type}
                                </span>
                                <span className="font-mono font-bold text-rose-500/90">期限: {act.dueDate}</span>
                                {MODULES.travel && (() => {
                                  const linkedTrip = travelRequests.find(
                                    t => t.activityId === act.id && t.status !== 'VOIDED'
                                  );
                                  if (!linkedTrip) return null;
                                  const meta = TRAVEL_STATUS_META[linkedTrip.status];
                                  return (
                                    <div className="w-full flex flex-wrap items-center gap-1.5 mt-1 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                                      <span className={`px-1.5 py-0.5 rounded font-mono font-bold ${meta.badgeClass}`}>
                                        出差 {linkedTrip.tripNo}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setBriefingTrip(linkedTrip)}
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-300 font-bold hover:underline"
                                      >
                                        <FileText className="w-3 h-3" /> 簡報
                                      </button>
                                      {isTravelClaimableStatus(linkedTrip.status) && (
                                        <button
                                          type="button"
                                          onClick={() => setClaimTrip(linkedTrip)}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 font-bold hover:underline"
                                        >
                                          <Receipt className="w-3 h-3" /> 報銷
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-slate-400 italic text-center py-6">目前無任何活動紀錄</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalDialog>

      {/* 業務個人業績與管線 Mini-Modal (原生 <dialog>) */}
      <ModalDialog
        open={isPerfModalOpen && Boolean(selectedUserForPerf)}
        onClose={() => setIsPerfModalOpen(false)}
        ariaLabelledBy={perfModalTitleId}
        lightDismiss
        className="max-w-[520px]"
      >
        {selectedUserForPerf && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl w-full flex flex-col relative text-slate-800 dark:text-slate-100">
            <button
              type="button"
              onClick={() => setIsPerfModalOpen(false)}
              aria-label="關閉業務績效視窗"
              className="absolute top-4 right-4 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-lg ${theme.badgeBg}`}>
                {selectedUserForPerf.name[0]}
              </div>
              <div>
                <h1 id={perfModalTitleId} className="text-base font-extrabold text-slate-800 dark:text-slate-100">
                  {selectedUserForPerf.name}
                </h1>
                <p className="text-xs text-slate-400 font-mono mt-0.5">{selectedUserForPerf.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 my-4">
              <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 rounded-xl text-center">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  負責管線商機
                </span>
                <p className={`text-lg font-black mt-1 ${theme.accentText}`}>{amOpps.length} 個</p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 rounded-xl text-center">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  預估加權業績
                </span>
                <p className="text-lg font-black text-emerald-500 dark:text-emerald-400 mt-1">
                  {formatCompactCurrency(
                    amOpps
                      .filter(o => stages.find(s => s.id === o.stageId)?.outcome !== 'LOST')
                      .reduce((sum, o) => sum + o.amount * (o.winProbability / 100), 0)
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider">
                管線商機列表 (Pipelines)
              </h4>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {amOpps.length > 0 ? (
                  amOpps.map(opp => {
                    const stage = stages.find(s => s.id === opp.stageId);
                    return (
                      <div
                        key={opp.id}
                        className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{opp.title}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">階段: {stage?.name || '未知'}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100">
                            {formatCompactCurrency(opp.amount)}
                          </p>
                          <p className={`text-[10px] font-bold mt-0.5 ${theme.accentText}`}>
                            贏率: {opp.winProbability}%
                          </p>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-slate-400 italic py-6 text-center">
                    該業務目前無負責任何進行中商機
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* M1 Travel Modals from Pipeline Drawer */}
      {MODULES.travel && (
        <>
          <TravelRequestModal
            open={tripModalOpen}
            onClose={() => setTripModalOpen(false)}
            mode="create"
            domain={activeDomain}
            prefill={tripPrefill}
            companies={companies}
            opportunities={opportunities}
            users={users}
            options={travelOptions}
            onSaved={async savedTrip => {
              if (savedTrip.activityId) {
                const newAct: Activity = {
                  id: savedTrip.activityId,
                  opportunityId: savedTrip.opportunityId,
                  userId: savedTrip.userId,
                  type: pendingQuickActType || '商務會議',
                  description: `[${savedTrip.tripNo}] ${savedTrip.reason}`,
                  dueDate: `${savedTrip.startDate} ${savedTrip.startTime}`,
                  isCompleted: false,
                };
                await db.saveActivity(newAct);
              }
              setQuickActDesc('');
              setQuickActDueDate(getLocalDateTimeOffset(1, 10, 0).replace(' ', 'T'));
              if (selectedOppForDrawer) {
                await loadDrawerActivities(selectedOppForDrawer.id);
              }
              bumpDataVersion();
              notify(`已同步建立活動紀錄與出差申請單 ${savedTrip.tripNo}`, 'success');
            }}
          />

          <TravelBriefingModal
            open={Boolean(briefingTrip)}
            onClose={() => setBriefingTrip(null)}
            trip={briefingTrip}
            users={users}
            companies={companies}
            contacts={contacts}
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
            orgs={organizations}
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
