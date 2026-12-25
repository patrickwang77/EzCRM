import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LayoutProvider, useLayout } from './context/LayoutContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { AppShell } from './components/AppShell';
import { GlobalQuickCreateModal } from './components/GlobalQuickCreateModal';
import { LoginScreen } from './components/LoginScreen';
import { MODULES } from './config/modules';
import { DOMAIN_META, type ArmDomain } from './config/domains';
import { db, getUserAllowedDomains, type RoleConfig } from './services/db';

// Dynamic route-level code-splitting to keep initial bundle lean
const PortalHome = lazy(() => import('./pages/PortalHome').then(m => ({ default: m.PortalHome })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Pipeline = lazy(() => import('./pages/Pipeline').then(m => ({ default: m.Pipeline })));
const Accounts = lazy(() => import('./pages/Accounts').then(m => ({ default: m.Accounts })));
const ManagementMetrics = lazy(() =>
  import('./pages/ManagementMetrics').then(m => ({ default: m.ManagementMetrics }))
);
const Activities = lazy(() => import('./pages/Activities').then(m => ({ default: m.Activities })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const TravelExpenseHub = lazy(() =>
  import('./modules/travel/TravelExpenseHub').then(m => ({ default: m.TravelExpenseHub }))
);
const FeedbackHub = lazy(() =>
  import('./modules/feedback/FeedbackHub').then(m => ({ default: m.FeedbackHub }))
);

const TAB_TITLES: Record<string, string> = {
  portal: '總覽首頁',
  dashboard: '分析儀表板',
  pipeline: 'Pipeline',
  accounts: '客戶總覽 360°',
  metrics: '管理指標檢核',
  activities: '週月報與活動',
  travel: '出差與報銷',
  feedback: '測試回饋區',
  salesSettings: '銷售設定',
  systemSettings: '系統設定',
};

const PageLoader = () => (
  <div
    className="flex items-center justify-center h-80"
    role="progressbar"
    aria-label="載入頁面內容中"
  >
    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500" />
  </div>
);

function AppContent() {
  const { authMode, authStatus, loading, currentUser } = useAuth();
  const { activeDomain, setActiveDomain, dataVersion } = useLayout();
  const [activeTab, setActiveTab] = useState('portal');
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [rolesReadyForUserId, setRolesReadyForUserId] = useState<string | null>(null);
  const landedUserIdRef = useRef<string | null>(null);
  const activeDomainRef = useRef<ArmDomain>(activeDomain);
  const activeTabRef = useRef<string>(activeTab);

  useEffect(() => {
    activeDomainRef.current = activeDomain;
  }, [activeDomain]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // 載入角色設定以判斷使用者的可進入領域
  useEffect(() => {
    if (!currentUser) {
      landedUserIdRef.current = null;
      return;
    }
    let cancelled = false;
    const loadRoles = async () => {
      try {
        const roles = await db.getRoleConfigs();
        if (!cancelled) {
          setRoleConfigs(roles);
          setRolesReadyForUserId(currentUser.id);
        }
      } catch {
        if (!cancelled) {
          setRolesReadyForUserId(currentUser.id);
        }
      }
    };
    loadRoles();
    return () => {
      cancelled = true;
    };
  }, [currentUser, dataVersion]);

  const allowedDomains = useMemo(
    () => getUserAllowedDomains(currentUser, roleConfigs),
    [currentUser, roleConfigs]
  );
  const hasMultiDomain = allowedDomains.length > 1;
  const isLandingReady = !currentUser || rolesReadyForUserId === currentUser.id;

  // 單領域直達、多領域進總覽（角色異動時僅修正不合法狀態，不強制跳回首頁）
  useEffect(() => {
    if (!currentUser || rolesReadyForUserId !== currentUser.id) return;

    const currentDomain = activeDomainRef.current;
    const currentTab = activeTabRef.current;

    if (landedUserIdRef.current !== currentUser.id) {
      landedUserIdRef.current = currentUser.id;
      if (allowedDomains.length === 1) {
        const onlyDomain = allowedDomains[0];
        setActiveDomain(onlyDomain);
        setActiveTab(DOMAIN_META[onlyDomain].defaultTab);
      } else {
        setActiveTab('portal');
        if (!allowedDomains.includes(currentDomain)) {
          setActiveDomain(allowedDomains[0]);
        }
      }
      return;
    }

    if (allowedDomains.length === 1) {
      const onlyDomain = allowedDomains[0];
      if (currentDomain !== onlyDomain) {
        setActiveDomain(onlyDomain);
      }
      if (currentTab === 'portal' || !DOMAIN_META[onlyDomain].allowedTabs.includes(currentTab)) {
        setActiveTab(DOMAIN_META[onlyDomain].defaultTab);
      }
    } else if (allowedDomains.length > 1 && !allowedDomains.includes(currentDomain)) {
      setActiveDomain(allowedDomains[0]);
    }
  }, [currentUser, rolesReadyForUserId, allowedDomains, setActiveDomain]);

  const handleEnterDomain = (domain: ArmDomain, targetTab?: string) => {
    setActiveDomain(domain);
    const meta = DOMAIN_META[domain];
    if (targetTab && meta.allowedTabs.includes(targetTab)) {
      setActiveTab(targetTab);
    } else {
      setActiveTab(meta.defaultTab);
    }
  };

  // Update SPA document title on view transitions
  useEffect(() => {
    if (authMode === 'firebase' && authStatus !== 'authenticated') {
      document.title = 'ARM - 登入';
      return;
    }
    const label = TAB_TITLES[activeTab] || 'Account Relationship Management';
    document.title = `ARM - ${label}`;
  }, [activeTab, authMode, authStatus]);

  if (authMode === 'firebase' && (loading || authStatus === 'loading')) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (authMode === 'firebase' && authStatus !== 'authenticated') {
    return <LoginScreen />;
  }

  const renderDefaultLanding = () => {
    if (hasMultiDomain) {
      return <PortalHome onEnterDomain={handleEnterDomain} />;
    }
    const onlyDomain = allowedDomains[0] || activeDomain;
    return onlyDomain === 'BD' ? <Dashboard setActiveTab={setActiveTab} /> : <Pipeline />;
  };

  const renderContent = () => {
    if (!isLandingReady) {
      return <PageLoader />;
    }
    switch (activeTab) {
      case 'portal':
        return renderDefaultLanding();
      case 'dashboard':
        return activeDomain === 'BD' ? <Dashboard setActiveTab={setActiveTab} /> : <Pipeline />;
      case 'pipeline':
        return <Pipeline />;
      case 'accounts':
        return activeDomain === 'BD' ? <Accounts setActiveTab={setActiveTab} /> : <Pipeline />;
      case 'metrics':
        return activeDomain === 'BD' ? <ManagementMetrics /> : <Pipeline />;
      case 'activities':
        return activeDomain === 'BD' ? <Activities setActiveTab={setActiveTab} /> : <Pipeline />;
      case 'travel':
        return MODULES.travel ? <TravelExpenseHub /> : renderDefaultLanding();
      case 'feedback':
        return MODULES.feedbackHub ? <FeedbackHub /> : renderDefaultLanding();
      case 'systemSettings':
        return <Settings key="system" mode="system" />;
      case 'salesSettings':
        return <Settings key="sales" mode="sales" />;
      default:
        return renderDefaultLanding();
    }
  };

  return (
    <AppShell activeTab={activeTab} setActiveTab={setActiveTab} allowedDomains={allowedDomains}>
      <Suspense fallback={<PageLoader />}>{renderContent()}</Suspense>
      <GlobalQuickCreateModal />
    </AppShell>
  );
}

function App() {
  return (
    <AuthProvider>
      <LayoutProvider>
        <FeedbackProvider>
          <AppContent />
        </FeedbackProvider>
      </LayoutProvider>
    </AuthProvider>
  );
}

export default App;
