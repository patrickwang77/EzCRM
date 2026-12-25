// Reserved Activity Tag Taxonomy for future LLM auto-classification (not yet rendered in UI)

export interface ArmActivityTagDef {
  id: string;
  dimension: 'domain' | 'action';
  label: string;
}

export const DOMAIN_ACTIVITY_TAGS: readonly ArmActivityTagDef[] = [
  { id: 'tag-dom-facility', dimension: 'domain', label: '#建廠廠務' },
  { id: 'tag-dom-rd', dimension: 'domain', label: '#產品研發' },
  { id: 'tag-dom-qsc', dimension: 'domain', label: '#品質供應鏈' },
  { id: 'tag-dom-legal', dimension: 'domain', label: '#法務合規' },
  { id: 'tag-dom-finance', dimension: 'domain', label: '#財會稅務' },
  { id: 'tag-dom-capex', dimension: 'domain', label: '#資本投資' },
  { id: 'tag-dom-hr', dimension: 'domain', label: '#人資招募' },
  { id: 'tag-dom-gov', dimension: 'domain', label: '#公關政府' },
  { id: 'tag-dom-support', dimension: 'domain', label: '#客戶售後' },
  { id: 'tag-dom-admin', dimension: 'domain', label: '#行政總務' },
] as const;

export const ACTION_ACTIVITY_TAGS: readonly ArmActivityTagDef[] = [
  { id: 'tag-act-survey', dimension: 'action', label: '#勘查評估' },
  { id: 'tag-act-pitch', dimension: 'action', label: '#拜訪提案' },
  { id: 'tag-act-spec', dimension: 'action', label: '#規格對齊' },
  { id: 'tag-act-negotiate', dimension: 'action', label: '#談判簽約' },
  { id: 'tag-act-install', dimension: 'action', label: '#施工裝機' },
  { id: 'tag-act-verify', dimension: 'action', label: '#測試驗證' },
  { id: 'tag-act-audit', dimension: 'action', label: '#稽核盤點' },
  { id: 'tag-act-review', dimension: 'action', label: '#行政審查' },
  { id: 'tag-act-handover', dimension: 'action', label: '#驗收點交' },
  { id: 'tag-act-troubleshoot', dimension: 'action', label: '#異常排除' },
  { id: 'tag-act-training', dimension: 'action', label: '#培訓交接' },
  { id: 'tag-act-exhibition', dimension: 'action', label: '#展會交流' },
] as const;

export const ALL_ARM_ACTIVITY_TAGS: readonly ArmActivityTagDef[] = [
  ...DOMAIN_ACTIVITY_TAGS,
  ...ACTION_ACTIVITY_TAGS,
] as const;
