import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Cpu,
  HeadphonesIcon,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLayout } from '../context/LayoutContext';
import { DOMAIN_LIST, type ArmDomain } from '../config/domains';
import { MODULES } from '../config/modules';
import {
  canUserAccessDomain,
  db,
  getUserRoleConfig,
  type Opportunity,
  type RoleConfig,
  type Stage,
} from '../services/db';
import { travelDb } from '../modules/travel/travelDb';
import { formatCompactUsd } from '../utils/currency';

interface PortalHomeProps {
  onEnterDomain: (domain: ArmDomain, targetTab?: string) => void;
}

const DOMAIN_ICONS: Record<ArmDomain, React.ComponentType<{ className?: string }>> = {
  BD: BriefcaseBusiness,
  PRODUCT: Cpu,
  OPS: HeadphonesIcon,
};

export const PortalHome: React.FC<PortalHomeProps> = ({ onEnterDomain }) => {
  const { currentUser } = useAuth();
  const { dataVersion } = useLayout();

  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfig[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState(0);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const load = async () => {
      const [allOpps, allStages, roles] = await Promise.all([
        db.getOpportunities(currentUser.role, currentUser.id),
        db.getStages(true),
        db.getRoleConfigs(),
      ]);
      const approvalsCount = MODULES.travel
        ? await travelDb.getPendingApprovalsCount(currentUser, roles)
        : 0;
      if (!cancelled) {
        setOpps(allOpps);
        setStages(allStages);
        setRoleConfigs(roles);
        setPendingApprovals(approvalsCount);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser, dataVersion]);

  const userRoleCfg = getUserRoleConfig(currentUser, roleConfigs);

  const getDomainStats = (domain: ArmDomain) => {
    const items = opps.filter(o => (o.domain || 'BD') === domain);
    const domainStages = stages.filter(s => (s.domain || 'BD') === domain);
    if (domain === 'BD') {
      const stageMap = new Map(domainStages.map(s => [s.id, s]));
      const nonLost = items.filter(o => stageMap.get(o.stageId)?.outcome !== 'LOST');
      const open = items.filter(o => (stageMap.get(o.stageId)?.outcome || 'OPEN') === 'OPEN');
      const won = items.filter(o => stageMap.get(o.stageId)?.outcome === 'WON');
      const potentialUsd = nonLost.reduce((s, o) => s + (o.amount || 0), 0);
      return {
        primaryMetric: formatCompactUsd(potentialUsd),
        primaryLabel: '潛在商機總額 (USD)',
        secondaryText: `進行中 ${open.length} 案 · 已成案 ${won.length} 案`,
      };
    }
    return {
      primaryMetric: `${items.length}`,
      primaryLabel: domain === 'PRODUCT' ? '進行中產品專案數' : '追蹤中支援事件數',
      secondaryText: `涵蓋 ${domainStages.length} 個標準階段`,
    };
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 py-2">
      {/* Welcome Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white p-7 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold tracking-wider uppercase">
              <Building2 className="w-3.5 h-3.5 text-sky-300" />
              <span>ARM — Account Relationship Management</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              歡迎回來，{currentUser?.name || '使用者'}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              請選擇今日要進入的工作領域入口。您的目前身分為{' '}
              <strong className="text-white">
                {userRoleCfg ? `${userRoleCfg.name} (${userRoleCfg.code})` : currentUser?.role}
              </strong>
              ，進入工作區後也可隨時於導覽列快速切換領域。
            </p>
          </div>

          {MODULES.travel && pendingApprovals > 0 && (
            <button
              type="button"
              onClick={() => {
                sessionStorage.setItem('travel_initial_subview', 'approvals');
                onEnterDomain(
                  canUserAccessDomain(currentUser, 'BD', roleConfigs)
                    ? 'BD'
                    : canUserAccessDomain(currentUser, 'PRODUCT', roleConfigs)
                    ? 'PRODUCT'
                    : 'OPS',
                  'travel'
                );
              }}
              className="flex-shrink-0 inline-flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-violet-500/25 hover:bg-violet-500/35 border border-violet-300/40 backdrop-blur-sm transition text-left"
            >
              <div className="p-2 rounded-xl bg-rose-500 text-white font-black text-sm leading-none min-w-[32px] text-center">
                {pendingApprovals}
              </div>
              <div>
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-violet-200" />
                  <span>筆出差申請待您簽核</span>
                </div>
                <div className="text-[11px] text-violet-200">立即前往出差簽核區 →</div>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* 3 Domain Entry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {DOMAIN_LIST.map(domain => {
          const Icon = DOMAIN_ICONS[domain.id];
          const allowed = canUserAccessDomain(currentUser, domain.id, roleConfigs);
          const stats = getDomainStats(domain.id);

          return (
            <div
              key={domain.id}
              className={`bg-white dark:bg-slate-900 border rounded-3xl p-6 shadow-xs flex flex-col justify-between transition-all ${
                allowed
                  ? `${domain.accentBorder} hover:shadow-lg hover:-translate-y-0.5`
                  : 'border-slate-200 dark:border-slate-800 opacity-65'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className={`p-3 rounded-2xl bg-gradient-to-br ${domain.gradientClass} text-white shadow-sm`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${domain.badgeClass}`}>
                    {domain.id}
                  </span>
                </div>

                <div>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{domain.name}</span>
                    {!allowed && <Lock className="w-4 h-4 text-slate-400" />}
                  </h2>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    {domain.enName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    {domain.description}
                  </p>
                </div>

                {/* Live Domain Stat Box */}
                <div className={`p-3.5 rounded-2xl border ${domain.accentBg} ${domain.accentBorder}`}>
                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {stats.primaryLabel}
                  </div>
                  <div className={`text-2xl font-black font-mono mt-0.5 ${domain.accentText}`}>
                    {stats.primaryMetric}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 font-semibold">
                    {stats.secondaryText}
                  </div>
                </div>

                {/* Included Modules */}
                <div className="flex flex-wrap gap-1.5">
                  {domain.features.map(feat => (
                    <span
                      key={feat}
                      className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                    >
                      {feat}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-5 mt-5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!allowed}
                  onClick={() => onEnterDomain(domain.id)}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-extrabold transition-all ${
                    allowed
                      ? `bg-gradient-to-r ${domain.gradientClass} text-white shadow-sm hover:opacity-95`
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {allowed ? (
                    <>
                      <span>進入{domain.name}工作區</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>目前角色無權限進入</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Admin & Travel Shortcut Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span>
          💡 提示：系統已將商機開發金額全面切換為 <strong className="text-slate-700 dark:text-slate-200">USD</strong>，並隱藏預算計算項目；非商機開發領域（產品專案／營運支援）之客戶公司與聯絡人為選填。
        </span>
        {currentUser?.role === 'ADMIN' && (
          <button
            type="button"
            onClick={() => onEnterDomain('BD', 'systemSettings')}
            className="font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            前往系統設定 (角色／階段／人員) →
          </button>
        )}
      </div>
    </div>
  );
};
