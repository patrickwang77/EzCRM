// CSV (UTF-8 BOM) & Structured JSON Export for Travel Requests
import { exportToCsv } from '../../utils/exportCsv';
import { getLocalTodayIso } from '../../utils/dateUtils';
import {
  TRAVEL_STATUS_META,
  resolveTravelLocationExport,
  type TravelOptionItem,
  type TravelRequest,
} from './types';

export interface ExportContextMap {
  companyNames: Map<string, string>;
  oppTitles: Map<string, string>;
  userNames: Map<string, string>;
  optionById: Map<string, TravelOptionItem>;
}

const formatOptionDisplay = (option?: TravelOptionItem): string => {
  if (!option) return '';
  return option.code ? `${option.code} (${option.label})` : option.label;
};

const formatOptionCodeOrLabel = (option?: TravelOptionItem): string => {
  if (!option) return '';
  return option.code || option.label;
};

export const exportTravelRequestsToCsv = (
  requests: TravelRequest[],
  ctx: ExportContextMap,
  includeCrmMeta: boolean
): void => {
  // 嚴格對應規格「是否導出 = Y」欄位（不含「其他」固定說明文字）
  const baseHeaders = [
    'CRM出差單號',
    '員工編號ID',
    '職務代理人',
    '出差類別',
    '出差原因',
    '出差開始日期',
    '出差開始時間',
    '出差結束日期',
    '出差結束時間',
    '預支幣別',
    '預支金額',
    '預算流水碼',
    '出差行程資訊',
    '出發地',
    '停留地',
    '附件連結',
    '備註',
  ];

  const crmHeaders = includeCrmMeta
    ? ['領域', '單據狀態', '版本', '申請人姓名', '關聯客戶', '關聯商機/專案/事件']
    : [];

  const headers = [...baseHeaders, ...crmHeaders];

  const rows = requests.map(r => {
    const tripCategory = ctx.optionById.get(r.tripCategoryId);
    const advanceCurrency = ctx.optionById.get(r.advanceCurrencyId);
    const departureStr = resolveTravelLocationExport(
      r.departureLocationId,
      r.departureLocationCustom,
      ctx.optionById
    );
    const destinationStr = resolveTravelLocationExport(
      r.destinationLocationId,
      r.destinationLocationCustom,
      ctx.optionById
    );
    const attachmentSummary = (r.attachments || [])
      .map(a => `${a.name}: ${a.url}`)
      .join(' | ');

    const baseRow: (string | number | boolean | null | undefined)[] = [
      r.tripNo,
      r.employeeId,
      r.deputyEmployeeId,
      formatOptionDisplay(tripCategory),
      r.reason,
      r.startDate,
      r.startTime,
      r.endDate,
      r.endTime,
      formatOptionCodeOrLabel(advanceCurrency),
      r.advanceAmount ?? '',
      r.budgetSerialNo,
      r.itinerary,
      departureStr,
      destinationStr,
      attachmentSummary,
      r.remark,
    ];

    if (!includeCrmMeta) return baseRow;

    const statusLabel = TRAVEL_STATUS_META[r.status]?.label || r.status;
    return [
      ...baseRow,
      r.domain || 'BD',
      statusLabel,
      `v${r.revisionNo || 1}`,
      ctx.userNames.get(r.userId) || '',
      ctx.companyNames.get(r.companyId) || '',
      ctx.oppTitles.get(r.opportunityId) || '',
    ];
  });

  exportToCsv(`ARM_出差申請匯出_${getLocalTodayIso()}.csv`, headers, rows);
};

export const exportTravelRequestsToJson = (
  requests: TravelRequest[],
  ctx: ExportContextMap,
  includeCrmMeta: boolean
): void => {
  const payload = {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    count: requests.length,
    records: requests.map(r => {
      const tripCategory = ctx.optionById.get(r.tripCategoryId);
      const advanceCurrency = ctx.optionById.get(r.advanceCurrencyId);
      const departure = ctx.optionById.get(r.departureLocationId);
      const destination = ctx.optionById.get(r.destinationLocationId);
      const depCustom = (r.departureLocationCustom || '').trim();
      const dstCustom = (r.destinationLocationCustom || '').trim();

      const core = {
        tripNo: r.tripNo,
        employeeId: r.employeeId,
        deputyEmployeeId: r.deputyEmployeeId,
        tripCategory: tripCategory
          ? { code: tripCategory.code, label: tripCategory.label }
          : null,
        reason: r.reason,
        startDate: r.startDate,
        startTime: r.startTime,
        endDate: r.endDate,
        endTime: r.endTime,
        advanceCurrency: advanceCurrency
          ? { code: advanceCurrency.code, label: advanceCurrency.label }
          : null,
        advanceAmount: r.advanceAmount ?? null,
        budgetSerialNo: r.budgetSerialNo,
        itinerary: r.itinerary,
        departureLocation: depCustom
          ? { code: '', label: depCustom }
          : departure
          ? { code: departure.code, label: departure.label }
          : null,
        destinationLocation: dstCustom
          ? { code: '', label: dstCustom }
          : destination
          ? { code: destination.code, label: destination.label }
          : null,
        attachments: (r.attachments || []).map(a => ({ name: a.name, url: a.url })),
        remark: r.remark,
      };

      if (!includeCrmMeta) return core;

      return {
        ...core,
        status: r.status,
        revisionNo: r.revisionNo || 1,
        voidReason: r.voidReason || null,
        applicantName: ctx.userNames.get(r.userId) || null,
        companyName: ctx.companyNames.get(r.companyId) || null,
        opportunityTitle: ctx.oppTitles.get(r.opportunityId) || null,
      };
    }),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ARM_出差申請匯出_${getLocalTodayIso()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
