import React, { useState, useEffect, useId } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLayout } from '../context/LayoutContext';
import { useFeedback } from '../context/FeedbackContext';
import { ModalDialog } from '../components/ModalDialog';
import { ApproverPicker } from '../components/ApproverPicker';
import { CompanyCombobox } from '../components/CompanyCombobox';
import { MODULES } from '../config/modules';
import { DOMAIN_LIST, DOMAIN_META, type ArmDomain } from '../config/domains';
import { TravelOptionsSettingsPanel } from '../modules/travel/TravelOptionsSettingsPanel';
import type { TravelOptionGroup } from '../modules/travel/types';
import { getLocalTodayIso } from '../utils/dateUtils';
import { db, getDescendantOrgIds, generateId, canUserApproveTravel, normalizeEmployeeId, sortActivityTypes } from '../services/db';
import type {
  Stage,
  StageOutcome,
  User,
  Organization,
  Company,
  Contact,
  ActivityTypeConfig,
  ProductLine,
  BudgetItemConfig,
  RoleConfig,
  RoleBadgeColor,
} from '../services/db';
import { 
  Plus, 
  Trash2, 
  Edit3, 
  Lock, 
  X,
  ShieldAlert,
  FolderOpen,
  Users,
  Building2,
  ListTodo,
  FolderTree,
  UserCheck,
  Settings2,
  Tag,
  Coins,
  Plane,
  ArrowUp,
  ArrowDown,
  GripVertical
} from 'lucide-react';

export const Settings: React.FC<{ mode?: 'system' | 'sales' }> = ({ mode = 'system' }) => {
  const { currentUser, availableUsers, authMode } = useAuth();
  const { dataVersion, bumpDataVersion, theme } = useLayout();
  const { notify, confirm } = useFeedback();
  const modalTitleId = useId();
  const [activeTab, setActiveTab] = useState<'stages' | 'org' | 'roles' | 'users' | 'clients' | 'actTypes' | 'prodLines' | 'budgetItems' | 'travelOptions'>(
    mode === 'sales' ? 'clients' : 'stages'
  );
  const [stageDomainFilter, setStageDomainFilter] = useState<ArmDomain>('BD');
  const [actTypeDomainFilter, setActTypeDomainFilter] = useState<ArmDomain>('BD');
  const [travelOptionGroup, setTravelOptionGroup] = useState<TravelOptionGroup>('tripCategory');

  // DB States
  const [stages, setStages] = useState<Stage[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activityTypes, setActivityTypes] = useState<ActivityTypeConfig[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [budgetItems, setBudgetItems] = useState<BudgetItemConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  // Drag states (undefined = not hovering any drop zone; null = hovering unassigned pool)
  const [draggedUserId, setDraggedUserId] = useState<string | null>(null);
  const [dragOverOrgId, setDragOverOrgId] = useState<string | null | undefined>(undefined);

  // Activity Type drag & drop reorder states
  const [draggedActTypeId, setDraggedActTypeId] = useState<string | null>(null);
  const [dragOverActTypeId, setDragOverActTypeId] = useState<string | null>(null);
  const [savingActTypeOrder, setSavingActTypeOrder] = useState(false);

  // Common Modals Toggle
  const [modalType, setModalType] = useState<'stage' | 'org' | 'role' | 'user' | 'company' | 'contact' | 'actType' | 'prodLine' | 'budgetItem' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const [stageForm, setStageForm] = useState({ name: '', domain: 'BD' as ArmDomain, displayOrder: '', isActive: true, defaultWinProbability: '50', outcome: 'OPEN' as StageOutcome });
  const [orgForm, setOrgForm] = useState({ name: '', parentId: '' });
  const [roleForm, setRoleForm] = useState({
    name: '',
    code: '',
    permissionLevel: 'AM' as User['role'],
    allowedDomains: ['BD'] as ArmDomain[],
    canApproveTravel: false,
    color: 'sky' as RoleBadgeColor,
    description: '',
  });
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    employeeId: '',
    role: 'AM' as User['role'],
    customRoleId: '',
    orgId: '',
    secondaryOrgIds: [] as string[],
    defaultApproverIds: [] as string[],
  });
  const [companyForm, setCompanyForm] = useState({ name: '', industry: '' });
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', companyId: '' });
  const [actTypeForm, setActTypeForm] = useState({ name: '', domain: 'BD' as ArmDomain, icon: 'CheckSquare', color: 'blue', unitCost: '', supportsTravel: false });
  const [productLineForm, setProductLineForm] = useState({ name: '', description: '' });
  const [budgetItemForm, setBudgetItemForm] = useState({ name: '' });

  const isAdmin = currentUser?.role === 'ADMIN';

  const loadAllData = async () => {
    try {
      if (!hasLoadedOnce) setLoading(true);
      const [s, rc, u, o, comp, cont, a, p, b] = await Promise.all([
        db.getStages(false),
        db.getRoleConfigs(),
        db.getUsers(),
        db.getOrganizations(),
        db.getCompanies(),
        db.getContacts(),
        db.getActivityTypes(),
        db.getProductLines(),
        MODULES.budget ? db.getBudgetItems() : Promise.resolve([]),
      ]);

      setStages(s);
      setRoleConfigs(rc);
      setUsers(u);
      setOrganizations(o);
      setCompanies(comp);
      setContacts(cont);
      setActivityTypes(a);
      setProductLines(p);
      setBudgetItems(b);
      setHasLoadedOnce(true);
    } catch (err) {
      console.error('Settings failed to load data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [dataVersion]);

  useEffect(() => {
    setActiveTab(mode === 'sales' ? 'clients' : 'stages');
  }, [mode]);

  // --- Modal 開啟與欄位填充 ---
  const handleOpenModal = (type: typeof modalType, id: string | null = null) => {
    setModalType(type);
    setEditingId(id);

    if (type === 'stage') {
      if (id) {
        const item = stages.find(s => s.id === id);
        if (item) {
          setStageForm({
            name: item.name,
            domain: item.domain || 'BD',
            displayOrder: item.displayOrder.toString(),
            isActive: item.isActive,
            defaultWinProbability: item.defaultWinProbability.toString(),
            outcome: item.outcome || 'OPEN',
          });
        }
      } else {
        const scoped = stages.filter(s => (s.domain || 'BD') === stageDomainFilter && (stageDomainFilter !== 'BD' || s.outcome === 'OPEN'));
        const nextOrder = scoped.length > 0 ? Math.max(...scoped.map(s => s.displayOrder)) + 1 : 1;
        setStageForm({
          name: '',
          domain: stageDomainFilter,
          displayOrder: nextOrder.toString(),
          isActive: true,
          defaultWinProbability: stageDomainFilter === 'BD' ? '50' : '0',
          outcome: 'OPEN',
        });
      }
    } else if (type === 'role') {
      if (id) {
        const item = roleConfigs.find(r => r.id === id);
        if (item) {
          setRoleForm({
            name: item.name,
            code: item.code,
            permissionLevel: item.permissionLevel,
            allowedDomains: [...item.allowedDomains],
            canApproveTravel: item.canApproveTravel,
            color: item.color,
            description: item.description || '',
          });
        }
      } else {
        setRoleForm({
          name: '',
          code: '',
          permissionLevel: 'AM',
          allowedDomains: ['PRODUCT'],
          canApproveTravel: false,
          color: 'emerald',
          description: '',
        });
      }
    } else if (type === 'org') {
      if (id) {
        const item = organizations.find(o => o.id === id);
        if (item) setOrgForm({ name: item.name, parentId: item.parentId || '' });
      } else {
        setOrgForm({ name: '', parentId: '' });
      }
    } else if (type === 'user') {
      if (id) {
        const item = users.find(u => u.id === id);
        if (item) {
          setUserForm({
            name: item.name,
            email: item.email,
            employeeId: item.employeeId || '',
            role: item.role,
            customRoleId: item.customRoleId || roleConfigs.find(r => r.code === item.role)?.id || '',
            orgId: item.orgId || '',
            secondaryOrgIds: item.secondaryOrgIds || [],
            defaultApproverIds: item.defaultApproverIds || [],
          });
        }
      } else {
        const defaultRole = roleConfigs.find(r => r.code === 'AM') || roleConfigs[0];
        setUserForm({
          name: '',
          email: '',
          employeeId: '',
          role: defaultRole?.permissionLevel || 'AM',
          customRoleId: defaultRole?.id || '',
          orgId: '',
          secondaryOrgIds: [],
          defaultApproverIds: [],
        });
      }
    } else if (type === 'company') {
      if (id) {
        const item = companies.find(c => c.id === id);
        if (item) setCompanyForm({ name: item.name, industry: item.industry });
      } else {
        setCompanyForm({ name: '', industry: '' });
      }
    } else if (type === 'contact') {
      if (id) {
        const item = contacts.find(c => c.id === id);
        if (item) setContactForm({ name: item.name, email: item.email, phone: item.phone, companyId: item.companyId });
      } else {
        setContactForm({ name: '', email: '', phone: '', companyId: companies[0]?.id || '' });
      }
    } else if (type === 'actType') {
      if (id) {
        const item = activityTypes.find(a => a.id === id);
        if (item) {
          setActTypeForm({
            name: item.name,
            domain: item.domain || 'BD',
            icon: item.icon,
            color: item.color,
            unitCost: item.unitCost ? String(item.unitCost) : '',
            supportsTravel: Boolean(item.supportsTravel),
          });
        }
      } else {
        setActTypeForm({
          name: '',
          domain: actTypeDomainFilter,
          icon: 'CheckSquare',
          color: 'blue',
          unitCost: '',
          supportsTravel: false,
        });
      }
    } else if (type === 'prodLine') {
      if (id) {
        const item = productLines.find(p => p.id === id);
        if (item) setProductLineForm({ name: item.name, description: item.description || '' });
      } else {
        setProductLineForm({ name: '', description: '' });
      }
    } else if (type === 'budgetItem') {
      if (id) {
        const item = budgetItems.find(b => b.id === id);
        if (item) setBudgetItemForm({ name: item.name });
      } else {
        setBudgetItemForm({ name: '' });
      }
    }
  };

  // --- CRUD 提交事件 ---
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const systemTypes = ['stage', 'org', 'role', 'user', 'actType', 'budgetItem'];
    if (systemTypes.includes(modalType || '') && !isAdmin) return;

    try {
      if (modalType === 'stage') {
        const item: Stage = {
          id: editingId || generateId('stage'),
          domain: stageForm.domain,
          name: stageForm.name,
          displayOrder: parseInt(stageForm.displayOrder) || 1,
          isActive: stageForm.isActive,
          defaultWinProbability: stageForm.domain === 'BD' ? parseInt(stageForm.defaultWinProbability) || 0 : 0,
          outcome: stageForm.domain === 'BD' ? stageForm.outcome || 'OPEN' : 'OPEN',
        };
        await db.saveStage(item);
      } else if (modalType === 'role') {
        if (roleForm.allowedDomains.length === 0) {
          notify('請至少勾選一個可進入的領域', 'warning');
          return;
        }
        const existingRole = editingId ? roleConfigs.find(r => r.id === editingId) : undefined;
        const item: RoleConfig = {
          id: editingId || generateId('role'),
          name: roleForm.name.trim(),
          code: roleForm.code.trim().toUpperCase(),
          permissionLevel: existingRole?.isSystem ? existingRole.permissionLevel : roleForm.permissionLevel,
          allowedDomains: roleForm.allowedDomains,
          canApproveTravel: roleForm.canApproveTravel,
          color: roleForm.color,
          description: roleForm.description.trim() || undefined,
          isSystem: existingRole?.isSystem,
        };
        await db.saveRoleConfig(item);
      } else if (modalType === 'org') {
        const item: Organization = {
          id: editingId || generateId('org'),
          name: orgForm.name,
          parentId: orgForm.parentId || null
        };
        await db.saveOrganization(item);
      } else if (modalType === 'user') {
        const normalizedEmpId = normalizeEmployeeId(userForm.employeeId);
        if (normalizedEmpId) {
          const dupEmp = users.find(
            u => u.id !== editingId && normalizeEmployeeId(u.employeeId) === normalizedEmpId
          );
          if (dupEmp) {
            notify(`員工編號「${normalizedEmpId}」已指派給其他人員（${dupEmp.name}），不可重複`, 'error');
            return;
          }
        }
        const existingUser = editingId ? users.find(u => u.id === editingId) : undefined;
        const pickedRole = roleConfigs.find(r => r.id === userForm.customRoleId);
        const primaryOrgId = userForm.orgId || null;
        const cleanedSecondary = Array.from(
          new Set((userForm.secondaryOrgIds || []).filter(oid => oid && oid !== primaryOrgId))
        );
        const cleanedApprovers = Array.from(
          new Set((userForm.defaultApproverIds || []).filter(uid => uid && uid !== editingId))
        );
        const item: User = {
          ...(existingUser || {}),
          id: editingId || generateId('user'),
          name: userForm.name,
          email: userForm.email,
          employeeId: normalizedEmpId || undefined,
          role: pickedRole ? pickedRole.permissionLevel : userForm.role,
          customRoleId: userForm.customRoleId || undefined,
          orgId: primaryOrgId,
          secondaryOrgIds: cleanedSecondary.length > 0 ? cleanedSecondary : undefined,
          defaultApproverIds: cleanedApprovers.length > 0 ? cleanedApprovers : undefined,
        };
        await db.saveUser(item);
      } else if (modalType === 'company') {
        const item: Company = {
          id: editingId || generateId('comp'),
          name: companyForm.name,
          industry: companyForm.industry,
          createdAt: editingId ? (companies.find(c => c.id === editingId)?.createdAt || getLocalTodayIso()) : getLocalTodayIso()
        };
        await db.saveCompany(item);
      } else if (modalType === 'contact') {
        const item: Contact = {
          id: editingId || generateId('cont'),
          name: contactForm.name,
          email: contactForm.email,
          phone: contactForm.phone,
          companyId: contactForm.companyId
        };
        await db.saveContact(item);
      } else if (modalType === 'actType') {
        const parsedCost = parseFloat(actTypeForm.unitCost);
        const existingActType = editingId ? activityTypes.find(t => t.id === editingId) : undefined;
        const domainActTypes = activityTypes.filter(t => (t.domain || 'BD') === actTypeForm.domain);
        const maxSort = domainActTypes.reduce(
          (m, t) => Math.max(m, typeof t.sortOrder === 'number' ? t.sortOrder : 0),
          0
        );
        const nextSortOrder =
          existingActType && typeof existingActType.sortOrder === 'number'
            ? existingActType.sortOrder
            : Math.max(maxSort, domainActTypes.length) + 1;
        const item: ActivityTypeConfig = {
          id: editingId || generateId('acttype'),
          domain: actTypeForm.domain,
          name: actTypeForm.name,
          icon: actTypeForm.icon,
          color: actTypeForm.color,
          unitCost: !Number.isNaN(parsedCost) && parsedCost > 0 ? parsedCost : undefined,
          supportsTravel: actTypeForm.supportsTravel,
          sortOrder: nextSortOrder,
        };
        await db.saveActivityType(item);
      } else if (modalType === 'prodLine') {
        const item: ProductLine = {
          id: editingId || generateId('prod'),
          name: productLineForm.name,
          description: productLineForm.description
        };
        await db.saveProductLine(item);
      } else if (modalType === 'budgetItem') {
        const item: BudgetItemConfig = {
          id: editingId || generateId('budget'),
          name: budgetItemForm.name
        };
        await db.saveBudgetItem(item);
      }

      setModalType(null);
      bumpDataVersion();
      loadAllData();
      notify('設定已儲存', 'success');
    } catch (err: any) {
      notify(err?.message || '儲存失敗，請確認欄位資料', 'error');
      console.error('Failed to save settings item', err);
    }
  };

  // --- 刪除事件 ---
  const handleDelete = async (type: typeof modalType, id: string) => {
    const systemTypes = ['stage', 'org', 'role', 'user', 'actType', 'budgetItem'];
    if (systemTypes.includes(type || '') && !isAdmin) return;
    const accepted = await confirm({
      title: '確認刪除此項目？',
      message: '刪除後將無法還原，且可能影響關聯資料。',
      confirmLabel: '確認刪除',
      tone: 'danger',
    });
    if (!accepted) return;

    try {
      if (type === 'stage') await db.deleteStage(id);
      else if (type === 'org') await db.deleteOrganization(id);
      else if (type === 'role') await db.deleteRoleConfig(id);
      else if (type === 'user') await db.deleteUser(id);
      else if (type === 'company') await db.deleteCompany(id);
      else if (type === 'contact') await db.deleteContact(id);
      else if (type === 'actType') await db.deleteActivityType(id);
      else if (type === 'prodLine') await db.deleteProductLine(id);
      else if (type === 'budgetItem') await db.deleteBudgetItem(id);

      bumpDataVersion();
      loadAllData();
      notify('已刪除項目', 'success');
    } catch (err: any) {
      notify(err?.message || '無法刪除此項目', 'error');
      console.error('Failed to delete item', err);
    }
  };

  // --- Drag & Drop 人員所屬組織分配 ---
  const handleUserDragStart = (e: React.DragEvent, userId: string) => {
    setDraggedUserId(userId);
    e.dataTransfer.setData('text/plain', userId);
  };

  const handleOrgDragOver = (e: React.DragEvent, orgId: string | null) => {
    e.preventDefault();
    setDragOverOrgId(orgId);
  };

  const handleOrgDrop = async (e: React.DragEvent, targetOrgId: string | null) => {
    e.preventDefault();
    setDragOverOrgId(undefined);
    const userId = e.dataTransfer.getData('text/plain') || draggedUserId;
    if (!userId) return;

    const user = users.find(u => u.id === userId);
    if (user && user.orgId !== targetOrgId) {
      const updated: User = { ...user, orgId: targetOrgId };
      await db.saveUser(updated);
      bumpDataVersion();
      loadAllData();
    }
    setDraggedUserId(null);
  };

  // --- 遞迴渲染組織樹與該層級的使用者 (含防循環 visited guard) ---
  const renderOrgTree = (parentId: string | null, depth = 0, visited: Set<string> = new Set()) => {
    const currentOrgs = organizations.filter(o => o.parentId === parentId && !visited.has(o.id));
    if (currentOrgs.length === 0) return null;

    return (
      <div className="space-y-3 pl-4 border-l border-slate-200 dark:border-slate-800 ml-2">
        {currentOrgs.map((org) => {
          const nextVisited = new Set(visited);
          nextVisited.add(org.id);
          const orgUsers = users.filter(u => u.orgId === org.id);
          const isOver = dragOverOrgId === org.id;

          return (
            <div key={org.id} className="space-y-2">
              
              {/* 組織節點橫條 (可 Drop 容器) */}
              <div 
                onDragOver={(e) => handleOrgDragOver(e, org.id)}
                onDragLeave={() => setDragOverOrgId(undefined)}
                onDrop={(e) => handleOrgDrop(e, org.id)}
                className={`
                  p-3 rounded-xl border flex items-center justify-between transition-all
                  ${isOver 
                    ? 'bg-sky-500/10 border-sky-500 border-dashed dark:bg-sky-950/20' 
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800'}
                `}
              >
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-sky-500" />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{org.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                    {orgUsers.length} 人
                  </span>
                </div>
                
                <div className="flex items-center gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => handleOpenModal('org', org.id)}
                    className="p-1 hover:bg-slate-250 dark:hover:bg-slate-800 rounded text-slate-500 hover:text-sky-500"
                    title="編輯組織名稱"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button 
                    onClick={() => handleDelete('org', org.id)}
                    className="p-1 hover:bg-slate-250 dark:hover:bg-slate-800 rounded text-slate-500 hover:text-rose-500"
                    title="刪除此組織"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 組織底下的人員列表 (可 Drag 卡片) */}
              <div className="flex flex-wrap gap-2 pl-4 py-1">
                {orgUsers.map((user) => (
                  <div
                    key={user.id}
                    draggable="true"
                    onDragStart={(e) => handleUserDragStart(e, user.id)}
                    className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-xl shadow-sm text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-grab active:cursor-grabbing hover:border-sky-500/50 dark:hover:border-sky-500/50 flex items-center gap-1.5"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                    <span>{user.name}</span>
                    <span className="text-[9px] text-slate-400 uppercase">({user.role})</span>
                  </div>
                ))}
                {orgUsers.length === 0 && (
                  <p className="text-[11px] text-slate-400 italic pl-1 py-1">可拖曳人員卡片至此組織</p>
                )}
              </div>

              {/* 遞迴子組織 */}
              {renderOrgTree(org.id, depth + 1, nextVisited)}
            </div>
          );
        })}
      </div>
    );
  };

  // 權限不足提示
  const isAllowed = mode === 'system' ? isAdmin : true;
  if (!isAllowed) {
    const adminNames = availableUsers.filter(u => u.role === 'ADMIN').map(u => u.name).join('、') || '系統管理員';
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center shadow-sm max-w-xl mx-auto space-y-6">
        <div className="w-16 h-16 bg-rose-50 dark:bg-rose-950/30 text-rose-500 rounded-full flex items-center justify-center mx-auto border border-rose-100 dark:border-rose-900/50">
          <Lock className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h3 className="text-xl font-extrabold text-slate-800 dark:text-white">權限不足</h3>
          <p className="text-sm text-slate-400 leading-relaxed">
            系統偵測到您目前以 <strong>{currentUser?.name} ({currentUser?.role})</strong> 身份存取此頁面。
            依據 RBAC 安全規範，<strong>只有系統管理員（{adminNames}）能夠進入系統設定調整銷售階段與人員配置</strong>。
          </p>
        </div>
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className={`flex items-center gap-2 justify-center text-xs font-semibold px-4 py-2.5 rounded-2xl border ${theme.accentSoftBg} ${theme.accentText} ${theme.accentBorder}`}>
            <ShieldAlert className="w-4 h-4" />
            <span>
              {authMode === 'firebase'
                ? `如需調整權限，請聯繫系統管理員（${adminNames}）。`
                : `提示：請使用右上角的角色選單切換為 ADMIN 管理員（${adminNames}）即可操作。`}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-sky-500"></div>
      </div>
    );
  }

  const allTabs = [
    { id: 'stages', name: '領域階段設定', icon: Settings2, show: mode === 'system' },
    { id: 'roles', name: '角色權限設定', icon: ShieldAlert, show: mode === 'system' },
    { id: 'org', name: '組織與人員分配', icon: FolderTree, show: mode === 'system' },
    { id: 'users', name: '人員帳號管理', icon: Users, show: mode === 'system' },
    { id: 'clients', name: '客戶與聯絡人', icon: Building2, show: mode === 'sales' },
    { id: 'prodLines', name: 'Product Line 設定', icon: Tag, show: mode === 'sales' },
    { id: 'actTypes', name: '活動任務類型', icon: ListTodo, show: mode === 'system' },
    { id: 'budgetItems', name: '預算項目設定', icon: Coins, show: mode === 'system' && MODULES.budget },
    { id: 'travelOptions', name: '出差選單設定', icon: Plane, show: mode === 'system' && MODULES.travel },
  ];
  const visibleTabs = allTabs.filter(t => t.show);

  return (
    <div className="space-y-6">
      
      {/* 標題 */}
      <div>
        <h2 className="text-xl font-extrabold text-slate-800 dark:text-white">
          {mode === 'system' ? '系統後台設定' : '銷售管理設定'}
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          {mode === 'system' 
            ? '管理三大領域（商機開發／產品專案／營運支援）階段、角色權限、多層組織、人員帳號與活動類型。' 
            : '管理客戶公司、窗口聯絡人與產品線 (Product Line)。'}
        </p>
      </div>

      {/* 導覽頁籤 Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto pb-px">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`
                flex items-center gap-2 px-5 py-3 border-b-2 font-bold text-xs uppercase tracking-wider transition-all whitespace-nowrap
                ${isActive 
                  ? `border-current ${theme.accentText} ${theme.accentSoftBg}` 
                  : 'border-transparent text-slate-400 hover:text-slate-600 hover:border-slate-300 dark:hover:text-slate-200'}
              `}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.name}</span>
            </button>
          );
        })}
      </div>

      {/* --- Tab 1: 領域階段設定 --- */}
      {activeTab === 'stages' && (() => {
        const isBdStages = stageDomainFilter === 'BD';
        const filteredStages = stages
          .filter(s => (s.domain || 'BD') === stageDomainFilter)
          .toSorted((a, b) => a.displayOrder - b.displayOrder);
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {DOMAIN_LIST.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setStageDomainFilter(d.id)}
                    className={`px-4 py-1.5 rounded-xl text-xs font-extrabold transition ${
                      stageDomainFilter === d.id
                        ? `bg-white dark:bg-slate-900 ${theme.accentText} shadow-xs`
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {d.name} ({stages.filter(s => (s.domain || 'BD') === d.id).length})
                  </button>
                ))}
              </div>
              <button
                onClick={() => handleOpenModal('stage')}
                className={`flex items-center gap-1.5 px-4 py-2 font-bold text-xs rounded-xl transition ${theme.primaryBtn}`}
              >
                <Plus className="w-4 h-4" />
                <span>新增「{DOMAIN_META[stageDomainFilter].name}」階段</span>
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isBdStages
                ? '商機開發管線：Case Awarded (WON) 與 Case Lost (LOST) 為必要結案階段（可改名、權重鎖定 100%、不可刪除）。'
                : `${DOMAIN_META[stageDomainFilter].name}階段：不計算贏率與商機金額，僅供專案／事件狀態追蹤與甘特／表格顯示。`}
            </p>
            
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <caption className="visually-hidden">領域階段設定表</caption>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th scope="col" className="px-6 py-3">順序</th>
                    <th scope="col" className="px-6 py-3">階段名稱</th>
                    {isBdStages && <th scope="col" className="px-6 py-3">階段類型 (Outcome)</th>}
                    {isBdStages && <th scope="col" className="px-6 py-3">預設贏率</th>}
                    <th scope="col" className="px-6 py-3">啟用狀態</th>
                    <th scope="col" className="px-6 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                  {filteredStages.map((stage) => {
                    const isTerminal = isBdStages && (stage.outcome === 'WON' || stage.outcome === 'LOST');
                    return (
                      <tr key={stage.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/20">
                        <td className="px-6 py-4 text-slate-500 font-bold">{stage.displayOrder}</td>
                        <td className="px-6 py-4 text-slate-800 dark:text-slate-200 font-extrabold">{stage.name}</td>
                        {isBdStages && (
                          <td className="px-6 py-4">
                            {stage.outcome === 'WON' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                WON · 成交鎖定
                              </span>
                            ) : stage.outcome === 'LOST' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                LOST · 流失鎖定
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                OPEN · 自訂進行中
                              </span>
                            )}
                          </td>
                        )}
                        {isBdStages && <td className={`px-6 py-4 font-bold ${theme.accentText}`}>{stage.defaultWinProbability}%</td>}
                        <td className="px-6 py-4">
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${stage.isActive ? 'bg-emerald-500/10 text-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'}`}>
                            {stage.isActive ? '已啟用' : '已停用'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" onClick={() => handleOpenModal('stage', stage.id)} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500" title="編輯階段" aria-label={`編輯階段 ${stage.name}`}><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                            {isTerminal ? (
                              <span className="p-1 text-slate-300 dark:text-slate-600 cursor-not-allowed" title="必要結案階段不可刪除">
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              </span>
                            ) : (
                              <button type="button" onClick={() => handleDelete('stage', stage.id)} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500" title="刪除階段" aria-label={`刪除階段 ${stage.name}`}><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* --- Tab 1.5: 角色權限設定 (Custom Job Roles CRUD) --- */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <p className="text-xs text-slate-400">
              採「底層權限層級 (ADMIN/BU_HEAD/AM) ＋ 自訂職能角色」分離架構：可自由新增如 PM、RD/PE、OPS、法務等角色並配置可進入領域與出差簽核權。
            </p>
            <button
              onClick={() => handleOpenModal('role')}
              className={`flex items-center gap-1.5 px-4 py-2 font-bold text-xs rounded-xl transition ${theme.primaryBtn}`}
            >
              <Plus className="w-4 h-4" />
              <span>新增職能角色</span>
            </button>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse">
              <caption className="visually-hidden">角色權限設定表</caption>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th scope="col" className="px-6 py-3">角色名稱 / 代碼</th>
                  <th scope="col" className="px-6 py-3">底層權限層級</th>
                  <th scope="col" className="px-6 py-3">可進入領域</th>
                  <th scope="col" className="px-6 py-3">出差簽核權</th>
                  <th scope="col" className="px-6 py-3">說明</th>
                  <th scope="col" className="px-6 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                {roleConfigs.map(rc => {
                  const colorCls: Record<RoleBadgeColor, string> = {
                    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
                    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
                    sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
                    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
                    purple: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
                    slate: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
                  };
                  return (
                    <tr key={rc.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/20">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${colorCls[rc.color]}`}>
                            {rc.code}
                          </span>
                          <span className="font-extrabold text-slate-800 dark:text-slate-100">{rc.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-mono text-slate-500">{rc.permissionLevel}</td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1">
                          {rc.allowedDomains.map(d => (
                            <span key={d} className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${DOMAIN_META[d].badgeClass}`}>
                              {DOMAIN_META[d].name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        {rc.canApproveTravel ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
                            可簽核
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-slate-500 text-[11px] max-w-[220px] truncate">{rc.description || '—'}</td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('role', rc.id)} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500" title="編輯角色"><Edit3 className="w-3.5 h-3.5" /></button>
                          {rc.isSystem ? (
                            <span className="p-1 text-slate-300 dark:text-slate-600" title="系統內建核心角色不可刪除"><Lock className="w-3.5 h-3.5" /></span>
                          ) : (
                            <button type="button" onClick={() => handleDelete('role', rc.id)} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500" title="刪除角色"><Trash2 className="w-3.5 h-3.5" /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- Tab 2: 組織與人員分配 (Drag & Drop Assigner) --- */}
      {activeTab === 'org' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-400">建立多層組織部門。拖曳下方「未指派/人員卡片」丟入特定組織以快速指派組織。</p>
            <button
              onClick={() => handleOpenModal('org')}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow hover:bg-indigo-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span>新增組織節點</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* 左側與中間：組織架構樹 (佔 2/3) */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm lg:col-span-2 space-y-4">
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <FolderTree className="w-4 h-4 text-sky-500" />
                <span>多層級部門架構</span>
              </h3>
              
              <div className="space-y-4">
                {/* 頂層 Root 組織 (parentId 是 null 的) */}
                {organizations.filter(o => o.parentId === null).map((rootOrg) => {
                  const orgUsers = users.filter(u => u.orgId === rootOrg.id);
                  const isOver = dragOverOrgId === rootOrg.id;

                  return (
                    <div key={rootOrg.id} className="space-y-2">
                      <div 
                        onDragOver={(e) => handleOrgDragOver(e, rootOrg.id)}
                        onDragLeave={() => setDragOverOrgId(null)}
                        onDrop={(e) => handleOrgDrop(e, rootOrg.id)}
                        className={`
                          p-3 rounded-xl border flex items-center justify-between transition-all
                          ${isOver 
                            ? 'bg-sky-500/10 border-sky-500 border-dashed dark:bg-sky-950/20' 
                            : 'bg-slate-100 dark:bg-slate-850 border-slate-200 dark:border-slate-750'}
                        `}
                      >
                        <div className="flex items-center gap-2">
                          <FolderTree className="w-4 h-4 text-indigo-500" />
                          <span className="text-sm font-extrabold text-slate-850 dark:text-slate-100">{rootOrg.name} (核心)</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-bold">
                            {orgUsers.length} 人
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('org', rootOrg.id)} aria-label={`編輯組織 ${rootOrg.name}`} className="p-1 hover:bg-slate-200 dark:hover:bg-slate-850 rounded text-slate-500 hover:text-sky-500"><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                          <button type="button" onClick={() => handleDelete('org', rootOrg.id)} aria-label={`刪除組織 ${rootOrg.name}`} className="p-1 hover:bg-slate-200 dark:hover:bg-slate-850 rounded text-slate-500 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        </div>
                      </div>

                      {/* 成員列表 */}
                      <div className="flex flex-wrap gap-2 pl-4 py-1">
                        {orgUsers.map((user) => (
                          <div
                            key={user.id}
                            draggable="true"
                            onDragStart={(e) => handleUserDragStart(e, user.id)}
                            className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 rounded-xl shadow-sm text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-grab active:cursor-grabbing flex items-center gap-1.5"
                          >
                            <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                            <span>{user.name}</span>
                            <span className="text-[9px] text-slate-400">({user.role})</span>
                          </div>
                        ))}
                      </div>

                      {/* 遞迴渲染子組織 */}
                      {renderOrgTree(rootOrg.id, 1)}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 右側：所有人員池 - 可以拖曳出來分配 (佔 1/3) */}
            <div 
              onDragOver={(e) => handleOrgDragOver(e, null)}
              onDragLeave={() => setDragOverOrgId(undefined)}
              onDrop={(e) => handleOrgDrop(e, null)}
              className={`
                bg-white dark:bg-slate-900 border rounded-3xl p-5 shadow-sm space-y-4 flex flex-col justify-between min-h-[400px]
                ${dragOverOrgId === null ? 'border-dashed border-sky-500 bg-sky-500/5' : 'border-slate-200 dark:border-slate-800'}
              `}
            >
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-indigo-500" />
                  <span>未指派組織的人員</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-1">您可以隨時把這裡的人員卡片拖曳到左側的組織中，也可以將指派完的人拖曳回此處解除指派。</p>

                <div className="space-y-2 mt-4">
                  {users.filter(u => u.orgId === null).map((user) => (
                    <div
                      key={user.id}
                      draggable="true"
                      onDragStart={(e) => handleUserDragStart(e, user.id)}
                      className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-850 rounded-2xl cursor-grab active:cursor-grabbing hover:shadow-sm hover:border-indigo-500/50 transition-all flex items-center justify-between group"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{user.name}</p>
                        <p className="text-[9px] text-slate-400">{user.email}</p>
                      </div>
                      <span className="text-[9px] px-1.5 py-0.5 font-bold rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 uppercase">
                        {user.role}
                      </span>
                    </div>
                  ))}
                  {users.filter(u => u.orgId === null).length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-8 italic bg-slate-50 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      所有人員皆已成功指派組織
                    </p>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-slate-400 bg-sky-50/50 dark:bg-sky-950/10 border border-sky-100/50 dark:border-sky-900/30 p-3 rounded-2xl leading-normal mt-6">
                💡 <strong>操作秘笈：</strong> 按住卡片拖曳，放到組織灰色方塊中即可完成即時綁定。
              </div>
            </div>

          </div>
        </div>
      )}

      {/* --- Tab 3: 人員帳號管理 (Users CRUD) --- */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div className="space-y-0.5">
              <p className="text-xs text-slate-400">建立與管理系統使用者的帳號權限。</p>
              {authMode === 'firebase' && (
                <p className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                  雲端白名單模式：在此新增人員的 Google 或公司 Email 後，即可登入系統。若公司郵件閘道攔截驗證信，請管理員透過 Firebase Console → Authentication 或 Admin SDK 完成帳號建立與驗證。
                </p>
              )}
            </div>
            <button
              onClick={() => handleOpenModal('user')}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow hover:bg-indigo-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span>新增使用者</span>
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse">
              <caption className="visually-hidden">人員帳號與角色清單</caption>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th scope="col" className="px-6 py-3">姓名</th>
                  <th scope="col" className="px-6 py-3">員工編號 ID</th>
                  <th scope="col" className="px-6 py-3">電子郵件</th>
                  <th scope="col" className="px-6 py-3">系統角色 (RBAC)</th>
                  <th scope="col" className="px-6 py-3">所屬組織</th>
                  <th scope="col" className="px-6 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                {users.map((u) => {
                  const userOrg = organizations.find(o => o.id === u.orgId);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20">
                      <td className="px-6 py-4 text-slate-850 dark:text-slate-100 font-extrabold">{u.name}</td>
                      <td className="px-6 py-4 font-mono text-slate-600 dark:text-slate-300">{u.employeeId || '未設定'}</td>
                      <td className="px-6 py-4 text-slate-500">{u.email}</td>
                      <td className="px-6 py-4">
                        {(() => {
                          const rc = roleConfigs.find(r => r.id === u.customRoleId);
                          return (
                            <div className="flex items-center gap-1.5">
                              <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                u.role === 'ADMIN' ? 'bg-rose-500/10 text-rose-500 border border-rose-500/20' :
                                u.role === 'BU_HEAD' ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' :
                                'bg-sky-500/10 text-sky-500 border border-sky-500/20'
                              }`}>
                                {rc ? rc.code : u.role}
                              </span>
                              {rc && rc.code !== u.role && (
                                <span className="text-[10px] text-slate-400">({u.role})</span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-350">
                        <div className="space-y-1">
                          <div>{userOrg?.name || '無'}</div>
                          {(u.secondaryOrgIds || []).length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {(u.secondaryOrgIds || []).map(sid => {
                                const sOrg = organizations.find(o => o.id === sid);
                                if (!sOrg) return null;
                                return (
                                  <span
                                    key={sid}
                                    className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-[9px] font-bold"
                                  >
                                    兼管：{sOrg.name}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {(u.defaultApproverIds || []).length > 0 && (
                            <div className="text-[10px] text-violet-600 dark:text-violet-400 font-medium">
                              預設簽核：
                              {(u.defaultApproverIds || [])
                                .map(aid => users.find(x => x.id === aid)?.name)
                                .filter(Boolean)
                                .join('、')}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('user', u.id)} aria-label={`編輯人員 ${u.name}`} title="編輯人員" className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                          <button type="button" onClick={() => handleDelete('user', u.id)} aria-label={`刪除人員 ${u.name}`} title="刪除人員" className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- Tab 4: 客戶與聯絡人管理 --- */}
      {activeTab === 'clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* 公司管理 */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-sky-500" />
                  <span>客戶公司清單 (Companies)</span>
                </h3>
              </div>
              <button
                onClick={() => handleOpenModal('company')}
                className="flex items-center gap-1 px-3 py-1.5 bg-sky-600 text-white font-bold text-xs rounded-xl shadow hover:bg-sky-700 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增公司</span>
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <caption className="visually-hidden">客戶公司清單</caption>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <th scope="col" className="px-4 py-3">公司名稱</th>
                    <th scope="col" className="px-4 py-3">所屬產業</th>
                    <th scope="col" className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {companies.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 font-semibold">
                      <td className="px-4 py-3.5 text-slate-800 dark:text-slate-200 font-extrabold">{c.name}</td>
                      <td className="px-4 py-3.5 text-slate-500">{c.industry}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('company', c.id)} aria-label={`編輯公司 ${c.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3 h-3" aria-hidden="true" /></button>
                          <button type="button" onClick={() => handleDelete('company', c.id)} aria-label={`刪除公司 ${c.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3 h-3" aria-hidden="true" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 聯絡人管理 */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-500" />
                  <span>客戶聯絡人 (Contacts)</span>
                </h3>
              </div>
              <button
                onClick={() => handleOpenModal('contact')}
                className="flex items-center gap-1 px-3 py-1.5 bg-sky-600 text-white font-bold text-xs rounded-xl shadow hover:bg-sky-700 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增聯絡人</span>
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <caption className="visually-hidden">客戶聯絡窗口清單</caption>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <th scope="col" className="px-4 py-3">聯絡人</th>
                    <th scope="col" className="px-4 py-3">電話與信箱</th>
                    <th scope="col" className="px-4 py-3">所屬公司</th>
                    <th scope="col" className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {contacts.map((cont) => {
                    const comp = companies.find(c => c.id === cont.companyId);
                    return (
                      <tr key={cont.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 font-semibold">
                        <td className="px-4 py-3.5 text-slate-800 dark:text-slate-200 font-extrabold">{cont.name}</td>
                        <td className="px-4 py-3.5">
                          <p className="text-slate-800 dark:text-slate-350">{cont.phone}</p>
                          <p className="text-[10px] text-slate-400">{cont.email}</p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-500 truncate max-w-[120px]">{comp?.name || '未指派'}</td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" onClick={() => handleOpenModal('contact', cont.id)} aria-label={`編輯聯絡人 ${cont.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3 h-3" aria-hidden="true" /></button>
                            <button type="button" onClick={() => handleDelete('contact', cont.id)} aria-label={`刪除聯絡人 ${cont.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3 h-3" aria-hidden="true" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* --- Tab 5: 活動類型設定 (ActivityType CRUD per Domain) --- */}
      {activeTab === 'actTypes' && (() => {
        const filteredActTypes = sortActivityTypes(
          activityTypes.filter(t => (t.domain || 'BD') === actTypeDomainFilter)
        );

        const applyActTypeReorder = async (nextGroupOrder: ActivityTypeConfig[]) => {
          const prevList = activityTypes;
          const reindexed = nextGroupOrder.map((item, idx) => ({
            ...item,
            sortOrder: idx + 1,
          }));
          const reindexedById = new Map(reindexed.map(item => [item.id, item]));
          const optimisticAll = sortActivityTypes(
            activityTypes.map(t => reindexedById.get(t.id) || t)
          );

          setActivityTypes(optimisticAll);
          setSavingActTypeOrder(true);
          try {
            await db.saveActivityTypesOrder(reindexed);
            bumpDataVersion();
            notify('已更新活動類型顯示順序', 'success');
          } catch (err: unknown) {
            setActivityTypes(prevList);
            notify(err instanceof Error ? err.message : '更新活動類型順序失敗，已還原', 'error');
          } finally {
            setSavingActTypeOrder(false);
          }
        };

        const handleActTypeMove = async (index: number, delta: -1 | 1) => {
          if (savingActTypeOrder) return;
          const targetIndex = index + delta;
          if (targetIndex < 0 || targetIndex >= filteredActTypes.length) return;
          const nextOrder = [...filteredActTypes];
          const [moved] = nextOrder.splice(index, 1);
          nextOrder.splice(targetIndex, 0, moved);
          await applyActTypeReorder(nextOrder);
        };

        const handleActTypeDragStart = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
          if (savingActTypeOrder) {
            e.preventDefault();
            return;
          }
          setDraggedActTypeId(id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', id);
        };

        const handleActTypeDragOver = (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragOverActTypeId !== targetId) {
            setDragOverActTypeId(targetId);
          }
        };

        const handleActTypeDrop = async (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
          e.preventDefault();
          const sourceId = e.dataTransfer.getData('text/plain') || draggedActTypeId;
          setDraggedActTypeId(null);
          setDragOverActTypeId(null);
          if (!sourceId || sourceId === targetId || savingActTypeOrder) return;

          const fromIndex = filteredActTypes.findIndex(item => item.id === sourceId);
          const toIndex = filteredActTypes.findIndex(item => item.id === targetId);
          if (fromIndex < 0 || toIndex < 0) return;

          const nextOrder = [...filteredActTypes];
          const [moved] = nextOrder.splice(fromIndex, 1);
          nextOrder.splice(toIndex, 0, moved);
          await applyActTypeReorder(nextOrder);
        };

        const handleActTypeDragEnd = () => {
          setDraggedActTypeId(null);
          setDragOverActTypeId(null);
        };

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {DOMAIN_LIST.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setActTypeDomainFilter(d.id);
                      setDraggedActTypeId(null);
                      setDragOverActTypeId(null);
                    }}
                    className={`px-4 py-1.5 rounded-xl text-xs font-extrabold transition ${
                      actTypeDomainFilter === d.id
                        ? `bg-white dark:bg-slate-900 ${theme.accentText} shadow-xs`
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {d.name} ({activityTypes.filter(t => (t.domain || 'BD') === d.id).length})
                  </button>
                ))}
              </div>
              <button
                onClick={() => handleOpenModal('actType')}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow hover:bg-indigo-700 transition"
              >
                <Plus className="w-4 h-4" />
                <span>新增「{DOMAIN_META[actTypeDomainFilter].name}」活動類型</span>
              </button>
            </div>
            <p className="text-xs text-sky-600 dark:text-sky-400 font-semibold">
              {savingActTypeOrder
                ? '儲存活動類型順序中...'
                : '可拖曳左側把手或點擊上下箭頭自訂各領域活動類型顯示順序'}
            </p>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <table className="w-full text-left border-collapse">
                <caption className="visually-hidden">活動任務類型設定表</caption>
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th scope="col" className="px-4 py-3 w-28">順序</th>
                    <th scope="col" className="px-6 py-3">類型名稱</th>
                    <th scope="col" className="px-6 py-3">代表圖示</th>
                    <th scope="col" className="px-6 py-3">配色樣式</th>
                    <th scope="col" className="px-6 py-3">量化單價 (USD，選填)</th>
                    <th scope="col" className="px-6 py-3">出差申請</th>
                    <th scope="col" className="px-6 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                  {filteredActTypes.map((type, idx) => {
                    const isDragged = draggedActTypeId === type.id;
                    const isDragOver = dragOverActTypeId === type.id && draggedActTypeId !== type.id;
                    const canReorder = !savingActTypeOrder;
                    return (
                    <tr
                      key={type.id}
                      draggable={canReorder}
                      onDragStart={e => handleActTypeDragStart(e, type.id)}
                      onDragOver={e => handleActTypeDragOver(e, type.id)}
                      onDragLeave={() => {
                        if (dragOverActTypeId === type.id) setDragOverActTypeId(null);
                      }}
                      onDrop={e => handleActTypeDrop(e, type.id)}
                      onDragEnd={handleActTypeDragEnd}
                      className={`transition-colors ${
                        isDragOver
                          ? 'bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-inset ring-sky-400'
                          : isDragged
                          ? 'opacity-50 bg-slate-100 dark:bg-slate-800/60'
                          : 'hover:bg-slate-50/40 dark:hover:bg-slate-800/20'
                      }`}
                    >
                      <td className="px-4 py-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center text-slate-400 ${
                              canReorder
                                ? 'cursor-grab active:cursor-grabbing hover:text-slate-600 dark:hover:text-slate-200'
                                : 'opacity-40 cursor-not-allowed'
                            }`}
                            title={canReorder ? '拖曳調整順序' : undefined}
                          >
                            <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                          <span className="font-mono text-[11px] font-bold text-slate-500 w-5 text-center">
                            {idx + 1}
                          </span>
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={!canReorder || idx === 0}
                              onClick={() => handleActTypeMove(idx, -1)}
                              aria-label={`上移 ${type.name}`}
                              title="上移"
                              className="p-0.5 rounded text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                            >
                              <ArrowUp className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={!canReorder || idx === filteredActTypes.length - 1}
                              onClick={() => handleActTypeMove(idx, 1)}
                              aria-label={`下移 ${type.name}`}
                              title="下移"
                              className="p-0.5 rounded text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                            >
                              <ArrowDown className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-800 dark:text-slate-100 font-extrabold">{type.name}</td>
                      <td className="px-6 py-4">
                        <span className="bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-xl text-slate-600 dark:text-slate-300 text-[11px] font-mono">
                          {type.icon}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {type.color}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-mono text-slate-600 dark:text-slate-300">
                        {type.unitCost ? `US$${type.unitCost.toLocaleString('en-US')}` : '未設定'}
                      </td>
                      <td className="px-6 py-4">
                        {type.supportsTravel ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                            可申請出差
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('actType', type.id)} aria-label={`編輯活動類型 ${type.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                          <button type="button" onClick={() => handleDelete('actType', type.id)} aria-label={`刪除活動類型 ${type.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* --- Tab 6: Product Line 設定 --- */}
      {activeTab === 'prodLines' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-400">設定供銷售商機選取的產品線類別 (Product Line)。</p>
            <button
              onClick={() => handleOpenModal('prodLine')}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow hover:bg-indigo-700 transition"
            >
              <Plus className="w-4 h-4" />
              <span>新增產品線</span>
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse">
              <caption className="visually-hidden">產品線設定表</caption>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th scope="col" className="px-6 py-3">產品線名稱</th>
                  <th scope="col" className="px-6 py-3">敘述說明</th>
                  <th scope="col" className="px-6 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                {productLines.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 font-semibold">
                    <td className="px-6 py-4 text-slate-850 dark:text-slate-100 font-extrabold">{p.name}</td>
                    <td className="px-6 py-4 text-slate-500">{p.description || '無'}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => handleOpenModal('prodLine', p.id)} aria-label={`編輯產品線 ${p.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        <button type="button" onClick={() => handleDelete('prodLine', p.id)} aria-label={`刪除產品線 ${p.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- Tab 7: 預算項目設定 (Feature-flagged by MODULES.budget) --- */}
      {activeTab === 'budgetItems' && MODULES.budget && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs text-slate-400">定義可供商機配置的費用預算類別（限 Admin）。</p>
            {isAdmin && (
              <button
                onClick={() => handleOpenModal('budgetItem')}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold text-xs rounded-xl shadow hover:bg-indigo-700 transition"
              >
                <Plus className="w-4 h-4" />
                <span>新增預算項目</span>
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <table className="w-full text-left border-collapse">
              <caption className="visually-hidden">預算項目設定表</caption>
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <th scope="col" className="px-6 py-3">預算項目名稱</th>
                  <th scope="col" className="px-6 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-semibold">
                {budgetItems.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/40 dark:hover:bg-slate-850/20 font-semibold">
                    <td className="px-6 py-4 text-slate-850 dark:text-slate-100 font-extrabold">{b.name}</td>
                    <td className="px-6 py-4 text-right">
                      {isAdmin && (
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" onClick={() => handleOpenModal('budgetItem', b.id)} aria-label={`編輯預算項目 ${b.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-500"><Edit3 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                          <button type="button" onClick={() => handleDelete('budgetItem', b.id)} aria-label={`刪除預算項目 ${b.name}`} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- Tab 8: 出差選單設定 (M1 Travel Options) --- */}
      {activeTab === 'travelOptions' && MODULES.travel && (
        <TravelOptionsSettingsPanel
          activeGroup={travelOptionGroup}
          onActiveGroupChange={setTravelOptionGroup}
        />
      )}

      {/* --- 全局 CRUD Modal (原生 <dialog>) --- */}
      <ModalDialog
        open={Boolean(modalType)}
        onClose={() => setModalType(null)}
        ariaLabelledBy={modalTitleId}
        lightDismiss
        className="max-w-sm"
      >
        {modalType && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl p-6 relative overflow-hidden text-slate-800 dark:text-slate-100">
            <button
              type="button"
              onClick={() => setModalType(null)}
              aria-label="關閉設定視窗"
              className="absolute right-5 top-5 p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
            >
              <X className="w-4.5 h-4.5" aria-hidden="true" />
            </button>

            <h1 id={modalTitleId} className="text-md font-extrabold text-slate-800 dark:text-white mb-6">
              {editingId ? '修改' : '新增'} {
                modalType === 'stage' ? '領域階段' :
                modalType === 'role' ? '職能角色' :
                modalType === 'org' ? '組織部門' :
                modalType === 'user' ? '人員帳號' :
                modalType === 'company' ? '客戶公司' :
                modalType === 'contact' ? '客戶聯絡人' :
                modalType === 'actType' ? '活動互動類型' :
                modalType === 'prodLine' ? '產品線' :
                '預算項目'
              }
            </h1>

            <form onSubmit={handleSave} className="space-y-4">
              
              {/* Form 1: Stage */}
              {modalType === 'stage' && (() => {
                const isBdStage = stageForm.domain === 'BD';
                const isTerminal = isBdStage && (stageForm.outcome === 'WON' || stageForm.outcome === 'LOST');
                return (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">所屬領域</label>
                      <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-extrabold">
                        {DOMAIN_META[stageForm.domain].name} ({stageForm.domain})
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">階段名稱 *</label>
                      <input
                        type="text" required value={stageForm.name}
                        onChange={(e) => setStageForm({ ...stageForm, name: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                      />
                    </div>
                    <div className={`grid ${isBdStage ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">顯示順序 *</label>
                        <input
                          type="number" required value={stageForm.displayOrder}
                          onChange={(e) => setStageForm({ ...stageForm, displayOrder: e.target.value })}
                          className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                        />
                      </div>
                      {isBdStage && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                            預設贏率 {isTerminal ? '(系統鎖定)' : '(1-99%) *'}
                          </label>
                          <input
                            type="number" required min={isTerminal ? 100 : 1} max={isTerminal ? 100 : 99}
                            disabled={isTerminal}
                            value={stageForm.defaultWinProbability}
                            onChange={(e) => setStageForm({ ...stageForm, defaultWinProbability: e.target.value })}
                            className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm disabled:opacity-60"
                          />
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 pt-2">
                      <input
                        type="checkbox" id="stageIsActive" checked={stageForm.isActive}
                        disabled={isTerminal}
                        onChange={(e) => setStageForm({ ...stageForm, isActive: e.target.checked })}
                        className="w-4 h-4 rounded disabled:opacity-60"
                      />
                      <label htmlFor="stageIsActive" className="text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                        {isTerminal ? '必要結案階段（固定啟用）' : '啟用此階段'}
                      </label>
                    </div>
                  </>
                );
              })()}

              {/* Form 1.5: Custom Role Config */}
              {modalType === 'role' && (() => {
                const existingRole = editingId ? roleConfigs.find(r => r.id === editingId) : undefined;
                return (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">角色名稱 *</label>
                        <input
                          type="text" required placeholder="例如: 產品專案經理"
                          value={roleForm.name}
                          onChange={e => setRoleForm({ ...roleForm, name: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">角色代碼 *</label>
                        <input
                          type="text" required placeholder="如: PM"
                          value={roleForm.code}
                          onChange={e => setRoleForm({ ...roleForm, code: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 font-mono uppercase"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">底層權限層級</label>
                        <select
                          disabled={Boolean(existingRole?.isSystem)}
                          value={roleForm.permissionLevel}
                          onChange={e => setRoleForm({ ...roleForm, permissionLevel: e.target.value as User['role'] })}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 disabled:opacity-60"
                        >
                          <option value="AM">AM (個人範圍)</option>
                          <option value="BU_HEAD">BU_HEAD (部門範圍)</option>
                          <option value="ADMIN">ADMIN (全公司/管理)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">徽章配色</label>
                        <select
                          value={roleForm.color}
                          onChange={e => setRoleForm({ ...roleForm, color: e.target.value as RoleBadgeColor })}
                          className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                        >
                          <option value="sky">Sky</option>
                          <option value="emerald">Emerald</option>
                          <option value="purple">Purple</option>
                          <option value="amber">Amber</option>
                          <option value="rose">Rose</option>
                          <option value="slate">Slate</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1.5">允許進入領域 *</label>
                      <div className="flex flex-wrap gap-2">
                        {DOMAIN_LIST.map(d => {
                          const checked = roleForm.allowedDomains.includes(d.id);
                          return (
                            <label key={d.id} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? roleForm.allowedDomains.filter(x => x !== d.id)
                                    : [...roleForm.allowedDomains, d.id];
                                  setRoleForm({ ...roleForm, allowedDomains: next });
                                }}
                                className="rounded text-blue-600"
                              />
                              <span className="font-bold">{d.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={roleForm.canApproveTravel}
                        onChange={e => setRoleForm({ ...roleForm, canApproveTravel: e.target.checked })}
                        className="rounded text-violet-600"
                      />
                      <span className="font-bold text-slate-700 dark:text-slate-200">具備「出差簽核」主管權限</span>
                    </label>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">說明 (選填)</label>
                      <input
                        type="text"
                        placeholder="職能說明..."
                        value={roleForm.description}
                        onChange={e => setRoleForm({ ...roleForm, description: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Form 2: Org (排除自身與所有後代以防止循環架構 — 修復 B-3) */}
              {modalType === 'org' && (() => {
                const blockedIds = editingId ? new Set([editingId, ...getDescendantOrgIds(editingId, organizations)]) : new Set<string>();
                return (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">組織/部門名稱 *</label>
                      <input
                        type="text" required placeholder="如: 銷售一組" value={orgForm.name}
                        onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">父部門 (複層指派)</label>
                      <select
                        value={orgForm.parentId}
                        onChange={(e) => setOrgForm({ ...orgForm, parentId: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                      >
                        <option value="" className="bg-white dark:bg-slate-950">無 (設定為最上層總公司)</option>
                        {organizations.filter(o => !blockedIds.has(o.id)).map(o => (
                          <option key={o.id} value={o.id} className="bg-white dark:bg-slate-950">{o.name}</option>
                        ))}
                      </select>
                    </div>
                  </>
                );
              })()}

              {/* Form 3: User */}
              {modalType === 'user' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">人員姓名 *</label>
                    <input
                      type="text" required autoComplete="name" placeholder="例如: 謝科長" value={userForm.name}
                      onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-user-empid" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">員工編號 ID（對接出差/報銷）</label>
                    <input
                      id="settings-user-empid"
                      type="text" placeholder="例如: E00103" value={userForm.employeeId}
                      onChange={(e) => setUserForm({ ...userForm, employeeId: normalizeEmployeeId(e.target.value) })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm font-mono uppercase focus:ring-2"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">自動去空白並轉大寫，系統將檢查不可重複</p>
                  </div>
                  <div>
                    <label htmlFor="settings-user-email" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Email *</label>
                    <input
                      id="settings-user-email"
                      type="email" inputMode="email" autoComplete="email" spellCheck={false} autoCapitalize="none" required placeholder="example@crm.com" value={userForm.email}
                      onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">職能角色 *</label>
                      <select
                        value={userForm.customRoleId}
                        onChange={(e) => {
                          const rc = roleConfigs.find(r => r.id === e.target.value);
                          setUserForm({
                            ...userForm,
                            customRoleId: e.target.value,
                            role: rc ? rc.permissionLevel : userForm.role,
                          });
                        }}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      >
                        {roleConfigs.map(rc => (
                          <option key={rc.id} value={rc.id}>
                            {rc.name} ({rc.code} · {rc.permissionLevel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">主要歸屬部門</label>
                      <select
                        value={userForm.orgId}
                        onChange={(e) => {
                          const nextPrimary = e.target.value;
                          setUserForm({
                            ...userForm,
                            orgId: nextPrimary,
                            secondaryOrgIds: userForm.secondaryOrgIds.filter(id => id !== nextPrimary),
                          });
                        }}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      >
                        <option value="">未分配組織</option>
                        {organizations.map(o => (
                          <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* 兼管／跨部可見部門 */}
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                      兼管／跨部可見部門（選填，主管跨管多部門用）
                    </label>
                    <p className="text-[10px] text-slate-400 mb-2">
                      僅供 <code className="font-mono">BU_HEAD</code> 擴大檢視與簽核範圍，不會影響人員主要歸屬與業績重複計算。
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {organizations
                        .filter(o => o.id !== userForm.orgId)
                        .map(o => {
                          const active = userForm.secondaryOrgIds.includes(o.id);
                          return (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() =>
                                setUserForm(prev => ({
                                  ...prev,
                                  secondaryOrgIds: active
                                    ? prev.secondaryOrgIds.filter(id => id !== o.id)
                                    : [...prev.secondaryOrgIds, o.id],
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                active
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                              }`}
                            >
                              {active ? '✓ ' : ''}{o.name}
                            </button>
                          );
                        })}
                      {organizations.filter(o => o.id !== userForm.orgId).length === 0 && (
                        <span className="text-[11px] text-slate-400 italic">尚無其他組織可勾選</span>
                      )}
                    </div>
                  </div>

                  {/* 預設出差簽核主管（多人平行確認） */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="block text-[10px] font-bold text-violet-600 dark:text-violet-400 uppercase tracking-wider">
                        預設出差簽核主管（選填，可多選平行確認）
                      </label>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300">
                        已選 {userForm.defaultApproverIds.length} 位
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mb-2">
                      未指定時自動依主要歸屬部門往上尋找主管；指定多位時，出差送審會同時通知並需全體確認完成。
                    </p>
                    <ApproverPicker
                      eligibleApprovers={users.filter(
                        u => u.id !== editingId && canUserApproveTravel(u, roleConfigs)
                      )}
                      selectedIds={userForm.defaultApproverIds}
                      onChange={nextIds =>
                        setUserForm(prev => ({
                          ...prev,
                          defaultApproverIds: nextIds,
                        }))
                      }
                      orgs={organizations}
                      placeholder="輸入主管姓名或工號搜尋加入..."
                      emptyPoolText="未指定預設簽核主管（送審時自動依部門向上尋找）"
                    />
                  </div>
                </>
              )}

              {/* Form 4: Company */}
              {modalType === 'company' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">客戶公司名稱 *</label>
                    <input
                      type="text" required placeholder="如: 聯發科技" value={companyForm.name}
                      onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">所屬產業</label>
                    <input
                      type="text" placeholder="如: 半導體 / 生技醫療" value={companyForm.industry}
                      onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                </>
              )}

              {/* Form 5: Contact */}
              {modalType === 'contact' && (
                <>
                  <div>
                    <label htmlFor="settings-contact-name" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">聯絡人姓名 *</label>
                    <input
                      id="settings-contact-name"
                      type="text" required autoComplete="name" placeholder="張經理" value={contactForm.name}
                      onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="settings-contact-phone" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">聯絡電話</label>
                      <input
                        id="settings-contact-phone"
                        type="tel" inputMode="tel" autoComplete="tel" placeholder="0911-222-333" value={contactForm.phone}
                        onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      />
                    </div>
                    <div>
                      <label htmlFor="settings-contact-email" className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Email 信箱</label>
                      <input
                        id="settings-contact-email"
                        type="email" inputMode="email" autoComplete="email" spellCheck={false} autoCapitalize="none" placeholder="cont@company.com" value={contactForm.email}
                        onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">所屬公司 *</label>
                    <CompanyCombobox
                      companies={companies}
                      value={contactForm.companyId}
                      onChange={(nextId) => setContactForm({ ...contactForm, companyId: nextId })}
                      allowEmpty={false}
                      ariaLabel="所屬公司"
                      size="md"
                    />
                  </div>
                </>
              )}

              {/* Form 6: Activity Type */}
              {modalType === 'actType' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">活動類型名稱 *</label>
                    <input
                      type="text" required placeholder="例如: 合約審查 / 客戶拜訪" value={actTypeForm.name}
                      onChange={(e) => setActTypeForm({ ...actTypeForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">代表圖示 *</label>
                      <select
                        value={actTypeForm.icon}
                        onChange={(e) => setActTypeForm({ ...actTypeForm, icon: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      >
                        <option value="CheckSquare">CheckSquare (打勾勾)</option>
                        <option value="Video">Video (視訊會議)</option>
                        <option value="FileText">FileText (合約/文件)</option>
                        <option value="Calendar">Calendar (會議/日程)</option>
                        <option value="Coffee">Coffee (拜訪交流/餐敘)</option>
                        <option value="MessageSquare">MessageSquare (通訊軟體/微信聯絡)</option>
                        <option value="Coins">Coins (報價/談判)</option>
                        <option value="Gift">Gift (公關送禮/禮品)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">配色風格 *</label>
                      <select
                        value={actTypeForm.color}
                        onChange={(e) => setActTypeForm({ ...actTypeForm, color: e.target.value })}
                        className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                      >
                        <option value="blue">Blue (天空藍)</option>
                        <option value="purple">Purple (神秘紫)</option>
                        <option value="emerald">Emerald (健康綠)</option>
                        <option value="amber">Amber (琥珀橘)</option>
                        <option value="rose">Rose (玫瑰紅)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">單次量化單價 / 成本 (USD，選填)</label>
                    <input
                      type="number" min="0" placeholder="如: 1500（供管理指標頁乘上活動次數）"
                      value={actTypeForm.unitCost}
                      onChange={(e) => setActTypeForm({ ...actTypeForm, unitCost: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-sm focus:ring-2"
                    />
                  </div>
                  {MODULES.travel && (
                    <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={actTypeForm.supportsTravel}
                        onChange={(e) => setActTypeForm({ ...actTypeForm, supportsTravel: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        允許從此類型活動直接發起 / 掛載「出差申請」
                      </span>
                    </label>
                  )}
                </>
              )}

              {/* Form 7: Product Line */}
              {modalType === 'prodLine' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">產品線名稱 *</label>
                    <input
                      type="text" required placeholder="如: 製造執行系統 (MES)" value={productLineForm.name}
                      onChange={(e) => setProductLineForm({ ...productLineForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">說明敘述</label>
                    <textarea
                      placeholder="請輸入此產品線的簡短業務描述..."
                      value={productLineForm.description}
                      onChange={(e) => setProductLineForm({ ...productLineForm, description: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                      rows={3}
                    />
                  </div>
                </>
              )}

              {/* Form 8: Budget Item */}
              {modalType === 'budgetItem' && (
                <>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">預算項目名稱 *</label>
                    <input
                      type="text" required placeholder="如: 差旅交通費" value={budgetItemForm.name}
                      onChange={(e) => setBudgetItemForm({ ...budgetItemForm, name: e.target.value })}
                      className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 text-sm focus:ring-2"
                    />
                  </div>
                </>
              )}

              {/* 按鈕組 */}
              <div className="flex items-center justify-end gap-3 pt-6 mt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button" onClick={() => setModalType(null)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-350 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-bold transition"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-sky-600 to-indigo-600 text-white font-bold rounded-xl text-xs hover:from-sky-700 hover:to-indigo-700 shadow-md shadow-sky-600/10 transition"
                >
                  儲存
                </button>
              </div>

            </form>
          </div>
        )}
      </ModalDialog>

    </div>
  );
};
