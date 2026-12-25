// ARM Multi-Domain Configuration (BD / PRODUCT / OPS)

export type ArmDomain = 'BD' | 'PRODUCT' | 'OPS';

export type PipelineDefaultView = 'pipeline' | 'table' | 'schedule';

export interface DomainMeta {
  id: ArmDomain;
  name: string;
  enName: string;
  shortName: string;
  description: string;
  entityLabel: string;
  pipelineTitle: string;
  ownerLabel: string;
  allowedTabs: string[];
  defaultTab: string;
  defaultPipelineView: PipelineDefaultView;
  enableKanban: boolean;
  enableGantt: boolean;
  requireCompany: boolean;
  showCommercialFields: boolean;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  badgeClass: string;
  gradientClass: string;
  features: string[];
}

export const DOMAIN_META: Record<ArmDomain, DomainMeta> = {
  BD: {
    id: 'BD',
    name: '商機開發',
    enName: 'Business Development',
    shortName: '商機開發',
    description: '完整 B2B 商機漏斗管理、銷售管線推進、客戶 360° 關係維繫、週月報簡報與出差報銷整合。',
    entityLabel: '商機',
    pipelineTitle: 'Pipeline',
    ownerLabel: '負責業務 (AM)',
    allowedTabs: [
      'dashboard',
      'pipeline',
      'accounts',
      'metrics',
      'activities',
      'travel',
      'feedback',
      'salesSettings',
      'systemSettings',
    ],
    defaultTab: 'dashboard',
    defaultPipelineView: 'pipeline',
    enableKanban: true,
    enableGantt: true,
    requireCompany: true,
    showCommercialFields: true,
    accentBg: 'bg-blue-50 dark:bg-blue-950/35',
    accentText: 'text-blue-600 dark:text-blue-400',
    accentBorder: 'border-blue-200 dark:border-blue-800/60',
    badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20',
    gradientClass: 'from-blue-600 to-indigo-600',
    features: ['分析儀表板', 'Pipeline (看板/表格/甘特)', '客戶總覽 360°', '週月報與活動歷程', '出差與簽核'],
  },
  PRODUCT: {
    id: 'PRODUCT',
    name: '產品專案',
    enName: 'Product Projects',
    shortName: '產品專案',
    description: '追蹤產品從 Planning、Design、EVT、PVT、NPI 至 MP/Sustain 的研發與量產里程碑及出差支援。',
    entityLabel: '專案',
    pipelineTitle: 'Pipeline',
    ownerLabel: '專案負責人',
    allowedTabs: ['pipeline', 'travel', 'feedback', 'systemSettings'],
    defaultTab: 'pipeline',
    defaultPipelineView: 'table',
    enableKanban: true,
    enableGantt: true,
    requireCompany: false,
    showCommercialFields: false,
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/35',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    accentBorder: 'border-emerald-200 dark:border-emerald-800/60',
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20',
    gradientClass: 'from-emerald-600 to-teal-600',
    features: ['Pipeline (表格/看板/甘特)', '公司與聯絡人選填', '出差申請與簽核', '費用報銷'],
  },
  OPS: {
    id: 'OPS',
    name: '營運支援',
    enName: 'Operations Support',
    shortName: '營運支援',
    description: '管理法務、證照、財會稽核、人資招募、跨廠支援與培訓等營運事件及對應出差簽核流程。',
    entityLabel: '支援事件',
    pipelineTitle: 'Pipeline',
    ownerLabel: '承辦負責人',
    allowedTabs: ['pipeline', 'travel', 'feedback', 'systemSettings'],
    defaultTab: 'pipeline',
    defaultPipelineView: 'table',
    enableKanban: false,
    enableGantt: false,
    requireCompany: false,
    showCommercialFields: false,
    accentBg: 'bg-amber-50 dark:bg-amber-950/35',
    accentText: 'text-amber-600 dark:text-amber-400',
    accentBorder: 'border-amber-200 dark:border-amber-800/60',
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20',
    gradientClass: 'from-amber-500 to-orange-600',
    features: ['Pipeline (表格清單＋階段快選)', '公司與聯絡人選填', '出差申請與簽核', '費用報銷'],
  },
};

export const DOMAIN_LIST: DomainMeta[] = [
  DOMAIN_META.BD,
  DOMAIN_META.PRODUCT,
  DOMAIN_META.OPS,
];

export const isArmDomain = (val: unknown): val is ArmDomain =>
  val === 'BD' || val === 'PRODUCT' || val === 'OPS';
