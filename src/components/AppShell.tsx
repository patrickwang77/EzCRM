import React, { useState, useEffect, useCallback, useId } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLayout, VARIANT_THEMES } from '../context/LayoutContext';
import type { LayoutVariant } from '../context/LayoutContext';
import { useFeedback } from '../context/FeedbackContext';
import { CopilotPanel } from './CopilotPanel';
import { ModalDialog } from './ModalDialog';
import { MODULES } from '../config/modules';
import { DOMAIN_META, type ArmDomain } from '../config/domains';
import {
  canUserAccessDomain,
  db,
  getUserAllowedDomains,
  getUserRoleConfig,
  type RoleConfig,
} from '../services/db';
import { travelDb } from '../modules/travel/travelDb';
import { FeedbackSubmitModal } from '../modules/feedback/FeedbackSubmitModal';
import { resetLocalSandboxData } from '../modules/feedback/feedbackDb';
import {
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  Settings,
  Shield,
  ChevronDown,
  Building2,
  Lock,
  Menu,
  X,
  Sun,
  Moon,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  PanelRightClose,
  BriefcaseBusiness,
  Sliders,
  Sparkles,
  BarChart3,
  LogOut,
  KeyRound,
  Plane,
  MessageSquarePlus,
  RotateCcw,
  Home,
} from 'lucide-react';

interface AppShellProps {
  children: React.ReactNode;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  allowedDomains?: ArmDomain[];
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  activeTab,
  setActiveTab,
  allowedDomains,
}) => {
  const {
    currentUser,
    availableUsers,
    switchUser,
    authMode,
    canChangePassword,
    changePassword,
    signOutUser,
  } = useAuth();
  const { notify, confirm } = useFeedback();
  const pwdModalTitleId = useId();
  const {
    variant,
    setVariant,
    showVariantSwitcher,
    theme,
    activeDomain,
    setActiveDomain,
    dataVersion,
    openQuickCreate,
    isCopilotOpen,
    setIsCopilotOpen,
  } = useLayout();

  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState(0);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const loadMeta = async () => {
      try {
        const roles = await db.getRoleConfigs();
        const count = MODULES.travel
          ? await travelDb.getPendingApprovalsCount(currentUser, roles)
          : 0;
        if (!cancelled) {
          setRoleConfigs(roles);
          setPendingApprovals(count);
        }
      } catch {
        // non-blocking metadata load
      }
    };
    loadMeta();
    return () => {
      cancelled = true;
    };
  }, [currentUser, dataVersion]);

  const activeUserRoleCfg = getUserRoleConfig(currentUser, roleConfigs);
  const currentDomainMeta = DOMAIN_META[activeDomain];
  const effectiveAllowedDomains = allowedDomains ?? getUserAllowedDomains(currentUser, roleConfigs);
  const hasMultiDomain = effectiveAllowedDomains.length > 1;

  const handleBrandHomeClick = () => {
    if (hasMultiDomain) {
      setActiveTab('portal');
    } else {
      const onlyDomain = effectiveAllowedDomains[0] || activeDomain;
      setActiveDomain(onlyDomain);
      setActiveTab(DOMAIN_META[onlyDomain].defaultTab);
    }
    setIsMobileMenuOpen(false);
  };

  const handleDomainSwitch = (nextDomain: ArmDomain) => {
    if (!canUserAccessDomain(currentUser, nextDomain, roleConfigs)) {
      notify(`目前角色無權限進入「${DOMAIN_META[nextDomain].name}」領域`, 'warning');
      return;
    }
    setActiveDomain(nextDomain);
    const nextMeta = DOMAIN_META[nextDomain];
    if (activeTab === 'portal' || !nextMeta.allowedTabs.includes(activeTab)) {
      setActiveTab(nextMeta.defaultTab);
    }
    setIsMobileMenuOpen(false);
  };

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPwdModalOpen, setIsPwdModalOpen] = useState(false);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('crm_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Two-state color-scheme override synced with <meta name="color-scheme"> (dark-mode-toggle guide)
  const readStoredScheme = (): 'light' | 'dark' | null => {
    try {
      const saved = localStorage.getItem('color-scheme') || localStorage.getItem('theme');
      return saved === 'dark' || saved === 'light' ? saved : null;
    } catch {
      return null;
    }
  };

  const [storedScheme, setStoredScheme] = useState<'light' | 'dark' | null>(readStoredScheme);
  const [osPrefersDark, setOsPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const isDark = storedScheme ? storedScheme === 'dark' : osPrefersDark;

  // Listen for OS color-scheme changes without erasing explicit user overrides
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setOsPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Cross-tab color-scheme sync via storage event
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme' || e.key === 'theme') {
        setStoredScheme(readStoredScheme());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Synchronize <meta name="color-scheme"> and root .dark class
  useEffect(() => {
    const metaContent = storedScheme ?? 'light dark';
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', metaContent);
    }
    document.documentElement.classList.toggle('dark', isDark);
  }, [storedScheme, isDark]);

  // Toggle toward opposite of rendered scheme; clear stored override if matching OS default
  const handleToggleColorScheme = useCallback(() => {
    const target: 'light' | 'dark' = isDark ? 'light' : 'dark';
    const osScheme: 'light' | 'dark' = osPrefersDark ? 'dark' : 'light';
    const nextStored = target === osScheme ? null : target;
    setStoredScheme(nextStored);
    try {
      if (nextStored === null) {
        localStorage.removeItem('color-scheme');
        localStorage.removeItem('theme');
      } else {
        localStorage.setItem('color-scheme', nextStored);
        localStorage.setItem('theme', nextStored);
      }
    } catch {
      // Theme still applies in memory even if storage is blocked
    }
  }, [isDark, osPrefersDark]);

  // Close Role Switcher dropdown on Escape key
  useEffect(() => {
    if (!isDropdownOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDropdownOpen]);

  const toggleSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    localStorage.setItem('crm_sidebar_collapsed', String(next));
  };

  const menuItems = [
    { id: 'dashboard', name: '分析儀表板', icon: LayoutDashboard, requiresAdmin: false, badge: 0 },
    {
      id: 'pipeline',
      name: currentDomainMeta.pipelineTitle,
      icon: KanbanSquare,
      requiresAdmin: false,
      badge: 0,
    },
    { id: 'accounts', name: '客戶總覽 360°', icon: BriefcaseBusiness, requiresAdmin: false, badge: 0 },
    { id: 'metrics', name: '管理指標檢核', icon: BarChart3, requiresAdmin: false, badge: 0 },
    { id: 'activities', name: '週月報與活動', icon: CheckSquare, requiresAdmin: false, badge: 0 },
    ...(MODULES.travel
      ? [
          {
            id: 'travel',
            name: '出差與報銷',
            icon: Plane,
            requiresAdmin: false,
            badge: pendingApprovals,
          },
        ]
      : []),
    ...(MODULES.feedbackHub
      ? [{ id: 'feedback', name: '測試回饋區', icon: MessageSquarePlus, requiresAdmin: false, badge: 0 }]
      : []),
    { id: 'salesSettings', name: '銷售設定', icon: Sliders, requiresAdmin: false, badge: 0 },
    { id: 'systemSettings', name: '系統設定', icon: Settings, requiresAdmin: true, badge: 0 },
  ];

  // 依目前領域過濾選單；非 ADMIN 隱藏系統設定；入口首頁僅保留首頁入口切換
  const visibleMenuItems =
    activeTab === 'portal'
      ? menuItems.filter(item => item.id === 'systemSettings' && currentUser?.role === 'ADMIN')
      : menuItems.filter(
          item =>
            currentDomainMeta.allowedTabs.includes(item.id) &&
            (!item.requiresAdmin || currentUser?.role === 'ADMIN')
        );

  const getRoleBadgeColor = (role?: string) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20';
      case 'BU_HEAD':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20';
      case 'AM':
      default:
        return 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20';
    }
  };

  const handleTabClick = (tabId: string, requiresAdmin: boolean) => {
    if (requiresAdmin && currentUser?.role !== 'ADMIN') {
      const adminNames = availableUsers.filter(u => u.role === 'ADMIN').map(u => u.name).join('、') || '系統管理員';
      notify(`權限不足：只有系統管理員（${adminNames}）能夠進入系統設定！`, 'warning');
      return;
    }
    setActiveTab(tabId);
    setIsMobileMenuOpen(false);
  };

  const handleCopilotGoToPipeline = (companyId: string) => {
    sessionStorage.setItem('autofocus_company_id', companyId);
    setActiveTab('pipeline');
  };

  // Shared Variant Switcher Control (A / B / C live switcher!)
  const renderVariantSwitcher = () => (
    <div
      className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
      title="即時切換 A / B / C 三種佈局分支進行比對（共用相同 LocalStorage 資料）"
    >
      {(['A', 'B', 'C'] as LayoutVariant[]).map(v => {
        const active = variant === v;
        return (
          <button
            key={v}
            onClick={() => setVariant(v)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all whitespace-nowrap ${
              active
                ? `${VARIANT_THEMES[v].badgeBg} shadow-sm`
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {VARIANT_THEMES[v].shortName}
          </button>
        );
      })}
    </div>
  );

  // Shared Role Switcher + Theme + Quick Create controls
  const renderRightUtilities = () => (
    <div className="flex items-center gap-2 flex-shrink-0">
      {showVariantSwitcher && renderVariantSwitcher()}

      {/* Global Quick Create */}
      <button
        onClick={() => openQuickCreate('opp')}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex-shrink-0 ${theme.primaryBtn}`}
        title="快速建立商機、活動或客戶 (Ctrl/⌘+K)"
      >
        <Plus className="w-4 h-4 flex-shrink-0" />
        <span className="hidden sm:inline">快速建立</span>
      </button>

      {/* Variant C Copilot Toggle */}
      {variant === 'C' && (
        <button
          onClick={() => setIsCopilotOpen(!isCopilotOpen)}
          className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all ${
            isCopilotOpen
              ? `${theme.accentSoftBg} ${theme.accentText} ${theme.accentBorder}`
              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
          title={isCopilotOpen ? '收合右側 AI 副駕面板' : '展開右側 AI 副駕面板'}
        >
          {isCopilotOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          <span className="hidden 2xl:inline">AI 副駕</span>
        </button>
      )}

      {/* Dark/Light Mode */}
      <button
        type="button"
        onClick={handleToggleColorScheme}
        className="p-2 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-all text-slate-600 dark:text-slate-300"
        title={isDark ? '切換至淺色模式' : '切換至深色模式'}
        aria-label={isDark ? '切換至淺色模式' : '切換至深色模式'}
        aria-pressed={isDark}
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-500" aria-hidden="true" /> : <Moon className="w-4 h-4 text-indigo-500" aria-hidden="true" />}
      </button>

      {/* User Menu / Role Switcher */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          aria-expanded={isDropdownOpen}
          aria-haspopup="menu"
          aria-label={
            authMode === 'firebase'
              ? `開啟帳號選單，目前為 ${currentUser?.name || '使用者'}`
              : `切換登入身分，目前為 ${currentUser?.name || '使用者'}`
          }
          className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-all text-xs font-semibold whitespace-nowrap flex-shrink-0"
        >
          {authMode === 'firebase' && currentUser?.photoURL ? (
            <img
              src={currentUser.photoURL}
              alt=""
              className="w-4 h-4 rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <Shield className={`w-3.5 h-3.5 ${theme.accentText}`} />
          )}
          <span className="hidden lg:inline text-slate-600 dark:text-slate-300">
            {currentUser?.name}
          </span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${getRoleBadgeColor(currentUser?.role)}`}>
            {activeUserRoleCfg?.code || currentUser?.role}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </button>

        {isDropdownOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setIsDropdownOpen(false)} />
            <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl py-2 z-40">
              {authMode === 'firebase' ? (
                <>
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 space-y-0.5">
                    <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">
                      {currentUser?.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {currentUser?.email}
                    </p>
                  </div>
                  <div className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 leading-normal border-b border-slate-100 dark:border-slate-800">
                    <strong>權限說明：</strong><br />
                    - <strong>ADMIN</strong>：全公司視角 + 系統/銷售設定。<br />
                    - <strong>BU_HEAD</strong>：所屬組織與子部門視角 + 銷售設定。<br />
                    - <strong>AM</strong>：僅個人負責商機與活動 + 客戶維護。
                  </div>
                  <div className="px-2 pt-2 space-y-1">
                    {canChangePassword && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsDropdownOpen(false);
                          setCurrentPwd('');
                          setNewPwd('');
                          setConfirmPwd('');
                          setPwdError(null);
                          setIsPwdModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span>變更密碼</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsDropdownOpen(false);
                        signOutUser();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>登出系統</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">切換登入身分 (測試 RBAC)</p>
                  </div>
                  {availableUsers.map(user => (
                    <button
                      key={user.id}
                      onClick={() => {
                        switchUser(user.id);
                        setIsDropdownOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-all ${
                        currentUser?.id === user.id ? theme.accentSoftBg : ''
                      }`}
                    >
                      <div>
                        <p className={`text-xs font-semibold ${currentUser?.id === user.id ? theme.accentText : 'text-slate-700 dark:text-slate-300'}`}>
                          {user.name}
                        </p>
                        <p className="text-[11px] text-slate-400">{user.email}</p>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${getRoleBadgeColor(user.role)}`}>
                        {getUserRoleConfig(user, roleConfigs)?.code || user.role}
                      </span>
                    </button>
                  ))}
                  <div className="px-4 py-2 mt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 leading-normal">
                    💡 <strong>權限說明：</strong><br />
                    - <strong>ADMIN</strong>：全公司視角 + 系統/銷售設定。<br />
                    - <strong>BU_HEAD</strong>：所屬組織與子部門視角 + 銷售設定。<br />
                    - <strong>AM</strong>：僅個人負責商機與活動 + 客戶維護。
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (newPwd.length < 6) {
      setPwdError('新密碼長度至少需 6 個字元。');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('兩次輸入的新密碼不一致，請重新確認。');
      return;
    }
    if (newPwd === currentPwd) {
      setPwdError('新密碼不可與目前密碼相同。');
      return;
    }
    setPwdSubmitting(true);
    try {
      await changePassword(currentPwd, newPwd);
      setIsPwdModalOpen(false);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      notify('密碼已更新完成', 'success');
    } catch (err: unknown) {
      setPwdError(err instanceof Error ? err.message : '變更密碼失敗，請稍後再試。');
    } finally {
      setPwdSubmitting(false);
    }
  };

  const renderChangePasswordModal = () => (
    <ModalDialog
      open={isPwdModalOpen}
      onClose={() => !pwdSubmitting && setIsPwdModalOpen(false)}
      ariaLabelledBy={pwdModalTitleId}
      lightDismiss
      className="max-w-sm"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl p-6 relative text-slate-800 dark:text-slate-100">
        <button
          type="button"
          onClick={() => !pwdSubmitting && setIsPwdModalOpen(false)}
          aria-label="關閉變更密碼視窗"
          className="absolute right-5 top-5 p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 mb-5">
          <div className={`p-2 rounded-xl ${theme.accentSoftBg} ${theme.accentText}`}>
            <KeyRound className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id={pwdModalTitleId} className="text-base font-extrabold text-slate-800 dark:text-white">
              變更登入密碼
            </h2>
            <p className="text-[11px] text-slate-400">{currentUser?.email}</p>
          </div>
        </div>

        {pwdError && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
          >
            {pwdError}
          </div>
        )}

        <form onSubmit={handleChangePasswordSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="chg-current-pwd" className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              目前密碼（或初始密碼）
            </label>
            <input
              id="chg-current-pwd"
              type="password"
              autoComplete="current-password"
              required
              value={currentPwd}
              onChange={e => setCurrentPwd(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="chg-new-pwd" className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              新密碼（至少 6 個字元）
            </label>
            <input
              id="chg-new-pwd"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={newPwd}
              onChange={e => setNewPwd(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="chg-confirm-pwd" className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              確認新密碼
            </label>
            <input
              id="chg-confirm-pwd"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={confirmPwd}
              onChange={e => setConfirmPwd(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={pwdSubmitting}
              onClick={() => setIsPwdModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={pwdSubmitting}
              className={`px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-60 transition ${theme.primaryBtn}`}
            >
              {pwdSubmitting ? '更新中...' : '確認變更'}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );

  const handleResetSandbox = async () => {
    const ok = await confirm({
      title: '重置個人測試區範例資料？',
      message: '將還原為初始範例客戶、商機與出差假資料，不會影響已送出的雲端意見回饋。',
      confirmLabel: '確認重置',
      tone: 'danger',
    });
    if (!ok) return;
    resetLocalSandboxData();
    window.location.reload();
  };

  const renderSandboxBanner = () => {
    if (!MODULES.sandboxMode && !MODULES.feedbackHub) return null;
    return (
      <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs flex-shrink-0">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
          <span className="px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-800/70 text-[10px] font-extrabold uppercase tracking-wider">
            Sandbox 測試區
          </span>
          <span>
            CRM 與出差資料獨立存於您個人瀏覽器（右上角可自由切換 <code>ADMIN / BU_HEAD / AM</code> 角色）
            {MODULES.feedbackHub ? '，意見回饋將集中彙整至雲端。' : '。'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {MODULES.feedbackHub && (
            <button
              type="button"
              onClick={() => setIsFeedbackModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>我要回饋</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleResetSandbox}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white/80 dark:bg-slate-900 text-amber-800 dark:text-amber-300 font-bold hover:bg-amber-100/70 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置範例資料</span>
          </button>
        </div>
      </div>
    );
  };

  const renderSandboxFeedbackOverlay = () => {
    if (!MODULES.feedbackHub) return null;
    return (
      <>
        {activeTab !== 'feedback' && (
          <button
            type="button"
            onClick={() => setIsFeedbackModalOpen(true)}
            className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-lg shadow-amber-500/30 transition-all"
            title="針對目前頁面提交 Bug、功能改善或新功能建議"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>意見回饋</span>
          </button>
        )}
        <FeedbackSubmitModal
          open={isFeedbackModalOpen}
          onClose={() => setIsFeedbackModalOpen(false)}
          activeTab={activeTab}
        />
      </>
    );
  };

  // =========================================================================
  // VARIANT B: Executive Flow (Zero Sidebar, Dual-Layer Full-Width Top Nav)
  // =========================================================================
  if (variant === 'B') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col font-outfit">
        <a
          href="#main-content"
          className="visually-hidden fixed top-2 left-2 z-50 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold shadow-lg"
        >
          跳至主要內容
        </a>
        <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="px-4 lg:px-6 h-14 flex items-center justify-between gap-3">
            {/* Brand + Horizontal Nav */}
            <div className="flex items-center gap-4 min-w-0">
              <button
                type="button"
                onClick={handleBrandHomeClick}
                className="flex items-center gap-2 flex-shrink-0 hover:opacity-85 transition"
                title={hasMultiDomain ? '返回 ARM 總覽首頁' : `返回 ${currentDomainMeta.name}`}
              >
                <div className={`p-1.5 rounded-lg ${theme.badgeBg}`}>
                  <Building2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <span className="font-extrabold text-sm tracking-tight text-slate-800 dark:text-white hidden sm:inline">
                  ARM
                </span>
              </button>

              {activeTab !== 'portal' &&
                (hasMultiDomain ? (
                  <select
                    aria-label="切換工作領域"
                    value={activeDomain}
                    onChange={e => handleDomainSwitch(e.target.value as ArmDomain)}
                    className="hidden sm:block px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-200"
                  >
                    {effectiveAllowedDomains.map(domainId => (
                      <option key={domainId} value={domainId}>
                        {DOMAIN_META[domainId].name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span
                    className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold ${currentDomainMeta.badgeClass}`}
                  >
                    {currentDomainMeta.name}
                  </span>
                ))}

              <nav aria-label="主導覽" className="hidden md:flex items-center gap-0.5 overflow-x-auto no-scrollbar">
                {visibleMenuItems.map(item => {
                  const Icon = item.icon;
                  const isLocked = item.requiresAdmin && currentUser?.role !== 'ADMIN';
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => handleTabClick(item.id, item.requiresAdmin)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex-shrink-0 ${
                        isActive
                          ? theme.activeNav
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                      } ${isLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${isActive ? theme.activeNavIcon : ''}`} />
                      <span>{item.name}</span>
                      {isLocked && <Lock className="w-3 h-3 text-slate-400" />}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2">
              {renderRightUtilities()}
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                aria-label={isMobileMenuOpen ? '關閉導覽選單' : '開啟導覽選單'}
                aria-expanded={isMobileMenuOpen}
                className="md:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isMobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* Mobile dropdown nav for Variant B */}
          {isMobileMenuOpen && (
            <nav aria-label="行動導覽" className="md:hidden px-4 pb-3 pt-1 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
              {visibleMenuItems.map(item => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => handleTabClick(item.id, item.requiresAdmin)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold ${
                      isActive ? theme.activeNav : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{item.name}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        {renderSandboxBanner()}

        {/* Full-bleed viewport width main content */}
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-4 lg:p-6 outline-none">
          <div className="w-full space-y-5">{children}</div>
        </main>
        {renderChangePasswordModal()}
        {renderSandboxFeedbackOverlay()}
      </div>
    );
  }

  // =========================================================================
  // VARIANT A (Collapsible Sidebar) & VARIANT C (Slim Icon Rail + Right Copilot)
  // =========================================================================
  const effectiveCollapsed = variant === 'C' ? true : isSidebarCollapsed;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col md:flex-row font-outfit">
      <a
        href="#main-content"
        className="visually-hidden fixed top-2 left-2 z-50 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold shadow-lg"
      >
        跳至主要內容
      </a>
      {/* Mobile Header */}
      <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={handleBrandHomeClick}
          className="flex items-center gap-2"
          title={hasMultiDomain ? '返回 ARM 總覽首頁' : `返回 ${currentDomainMeta.name}`}
        >
          <div className={`p-1.5 rounded-lg ${theme.badgeBg}`}>
            <Building2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-extrabold text-sm text-slate-800 dark:text-white">ARM</span>
        </button>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          aria-label={isMobileMenuOpen ? '關閉側邊選單' : '開啟側邊選單'}
          aria-expanded={isMobileMenuOpen}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
        </button>
      </div>

      {/* Left Sidebar (Unified Light/Dark Theme!) */}
      <aside
        className={`
          ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
          md:translate-x-0 fixed md:sticky top-0 inset-y-0 left-0 z-40 h-screen
          ${effectiveCollapsed ? 'w-16' : 'w-56'}
          bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800
          flex flex-col justify-between transition-all duration-200 flex-shrink-0 shadow-xl md:shadow-none
        `}
      >
        <div>
          {/* Brand + Collapse Toggle */}
          <div className={`h-14 px-3 border-b border-slate-200 dark:border-slate-800 flex items-center ${effectiveCollapsed ? 'justify-center' : 'justify-between'}`}>
            {!effectiveCollapsed ? (
              <button
                type="button"
                onClick={handleBrandHomeClick}
                className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition"
                title={hasMultiDomain ? '返回 ARM 總覽首頁' : `返回 ${currentDomainMeta.name}`}
              >
                <div className={`p-1.5 rounded-lg flex-shrink-0 ${theme.badgeBg}`}>
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-extrabold text-sm tracking-tight text-slate-800 dark:text-white truncate">ARM</h1>
                  <p className="text-[9px] text-slate-400 font-semibold leading-tight truncate">Account Relationship Mgmt</p>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleBrandHomeClick}
                className={`p-1.5 rounded-lg ${theme.badgeBg}`}
                title={hasMultiDomain ? 'ARM - 返回總覽首頁' : `ARM - 返回 ${currentDomainMeta.name}`}
              >
                {variant === 'C' ? <Sparkles className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
              </button>
            )}

            {variant === 'A' && !effectiveCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                title="折疊側邊功能表"
                aria-label="折疊側邊功能表"
              >
                <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Expand button when collapsed in Variant A */}
          {variant === 'A' && effectiveCollapsed && (
            <div className="hidden md:flex justify-center pt-2">
              <button
                type="button"
                onClick={toggleSidebar}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                title="展開側邊功能表"
                aria-label="展開側邊功能表"
              >
                <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Portal Home & Domain Switcher */}
          {(hasMultiDomain || (!effectiveCollapsed && activeTab !== 'portal')) && (
            <div className="px-2.5 pt-2.5 space-y-1.5">
              {hasMultiDomain && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('portal');
                    setIsMobileMenuOpen(false);
                  }}
                  title="總覽首頁"
                  className={`w-full flex items-center ${effectiveCollapsed ? 'justify-center px-0' : 'gap-2 px-3'} py-2 rounded-xl text-xs font-bold transition-all ${
                    activeTab === 'portal'
                      ? theme.activeNav
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Home className="w-4 h-4 flex-shrink-0" />
                  {!effectiveCollapsed && <span>總覽首頁</span>}
                </button>
              )}

              {!effectiveCollapsed && activeTab !== 'portal' && (
                hasMultiDomain ? (
                  <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
                    {effectiveAllowedDomains.map(domainId => {
                      const d = DOMAIN_META[domainId];
                      const isCur = activeDomain === domainId;
                      return (
                        <button
                          type="button"
                          key={domainId}
                          onClick={() => handleDomainSwitch(domainId)}
                          title={d.name}
                          className={`flex-1 py-1 rounded-lg text-[10px] font-extrabold transition-all truncate ${
                            isCur
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {domainId === 'BD' ? '商機' : domainId === 'PRODUCT' ? '產品' : '營運'}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className={`w-full px-3 py-1.5 rounded-xl text-[11px] font-extrabold text-center ${currentDomainMeta.badgeClass}`}
                  >
                    {currentDomainMeta.name}
                  </div>
                )
              )}
            </div>
          )}

          {/* Navigation Items */}
          <nav aria-label="主導覽" className="p-2.5 space-y-1">
            {visibleMenuItems.map(item => {
              const Icon = item.icon;
              const isLocked = item.requiresAdmin && currentUser?.role !== 'ADMIN';
              const isActive = activeTab === item.id;

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => handleTabClick(item.id, item.requiresAdmin)}
                  title={item.name}
                  aria-label={effectiveCollapsed ? item.name : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`
                    w-full flex items-center ${effectiveCollapsed ? 'justify-center px-0' : 'justify-between px-3'} py-2.5 rounded-xl text-xs font-bold transition-all relative
                    ${isActive
                      ? theme.activeNav
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'}
                    ${isLocked ? 'cursor-not-allowed opacity-55' : ''}
                  `}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? theme.activeNavIcon : ''}`} />
                    {!effectiveCollapsed && <span className="truncate">{item.name}</span>}
                  </div>
                  {!effectiveCollapsed && item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                      {item.badge}
                    </span>
                  )}
                  {effectiveCollapsed && item.badge > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                  )}
                  {!effectiveCollapsed && isLocked && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Chip */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          {effectiveCollapsed ? (
            <div
              className={`w-9 h-9 mx-auto rounded-xl flex items-center justify-center font-extrabold text-xs ${theme.badgeBg}`}
              title={`${currentUser?.name} (${currentUser?.role})`}
            >
              {currentUser?.name?.[0] || 'U'}
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-xs flex-shrink-0 ${theme.badgeBg}`}>
                {currentUser?.name?.[0] || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{currentUser?.name}</p>
                <p className="text-[10px] text-slate-400 truncate">{activeUserRoleCfg?.code || currentUser?.role}</p>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Center + Optional Right Copilot Pane */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        {/* Compact Global Utility Header */}
        <header className="h-14 flex-shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-base font-extrabold text-slate-800 dark:text-white truncate">
              {activeTab === 'portal'
                ? 'ARM · Account Relationship Management'
                : menuItems.find(i => i.id === activeTab)?.name || 'ARM'}
            </h2>
            {activeTab !== 'portal' && (
              <span className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold ${currentDomainMeta.badgeClass}`}>
                {currentDomainMeta.name}
              </span>
            )}
            {showVariantSwitcher && (
              <span className="hidden xl:inline-block text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                {theme.subtitle}
              </span>
            )}
          </div>

          {renderRightUtilities()}
        </header>

        {renderSandboxBanner()}

        {/* Workspace Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-4 lg:p-6 bg-slate-50 dark:bg-slate-950 outline-none">
            <div className="w-full space-y-5">{children}</div>
          </main>

          {/* Variant C Docked Right Copilot Panel */}
          {variant === 'C' && isCopilotOpen && (
            <CopilotPanel onGoToPipeline={handleCopilotGoToPipeline} />
          )}
        </div>
      </div>
      {renderChangePasswordModal()}
      {renderSandboxFeedbackOverlay()}
    </div>
  );
};
