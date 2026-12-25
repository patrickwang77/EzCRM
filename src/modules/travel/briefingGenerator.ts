// Programmatic Trip Briefing Generator (HTML Download & Print-to-PDF)
import type {
  Activity,
  Company,
  Contact,
  Opportunity,
  ProductLine,
  Stage,
  User,
} from '../../services/db';
import { TRAVEL_STATUS_META, type TravelRequest } from './types';
import { formatUsd } from '../../utils/currency';
import { DOMAIN_META } from '../../config/domains';

export interface CompanyOppStats {
  totalCount: number;
  openCount: number;
  wonCount: number;
  lostCount: number;
  totalActiveMonthlyAmount: number;
}

export interface TripBriefingData {
  trip: TravelRequest;
  applicant?: User;
  company?: Company;
  contacts: Contact[];
  companyOppStats: CompanyOppStats;
  targetOpp?: Opportunity;
  targetStage?: Stage;
  targetProductLine?: ProductLine;
  currentActivity?: Activity;
  historicalActivities: Activity[];
  resolvedLabels: {
    tripCategory: string;
    advanceCurrency: string;
    departure: string;
    destination: string;
  };
  aiSummary?: string;
}

const escapeHtml = (input: string | number | null | undefined): string => {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const isSafeHttpUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const computeCompanyOppStats = (
  companyOpps: Opportunity[],
  stages: Stage[]
): CompanyOppStats => {
  const stageOutcomeMap = new Map(stages.map(s => [s.id, s.outcome]));
  let openCount = 0;
  let wonCount = 0;
  let lostCount = 0;
  let totalActiveMonthlyAmount = 0;

  for (const opp of companyOpps) {
    const outcome = stageOutcomeMap.get(opp.stageId) || 'OPEN';
    if (outcome === 'WON') {
      wonCount += 1;
      totalActiveMonthlyAmount += opp.amount || 0;
    } else if (outcome === 'LOST') {
      lostCount += 1;
    } else {
      openCount += 1;
      totalActiveMonthlyAmount += opp.amount || 0;
    }
  }

  return {
    totalCount: companyOpps.length,
    openCount,
    wonCount,
    lostCount,
    totalActiveMonthlyAmount,
  };
};

export const buildTripBriefingHtml = (data: TripBriefingData): string => {
  const {
    trip,
    applicant,
    company,
    contacts,
    companyOppStats,
    targetOpp,
    targetStage,
    targetProductLine,
    currentActivity,
    historicalActivities,
    resolvedLabels,
    aiSummary,
  } = data;

  const statusText = TRAVEL_STATUS_META[trip.status]?.label || trip.status;
  const generatedAt = new Date().toLocaleString('zh-TW', { hour12: false });
  const tripDomain = trip.domain || 'BD';
  const isBD = tripDomain === 'BD';
  const domainMeta = DOMAIN_META[tripDomain];

  const allAttachments = trip.attachments || [];
  const safeHttpAttachments = allAttachments.filter(a => isSafeHttpUrl(a.url));
  const localUploadedAttachments = allAttachments.filter(
    a => !isSafeHttpUrl(a.url) && a.sourceType === 'UPLOAD'
  );
  const displayAttachments = [...safeHttpAttachments, ...localUploadedAttachments];
  const pastDoneActs = historicalActivities.filter(a => a.isCompleted);
  const openUpcomingActs = historicalActivities.filter(a => !a.isCompleted);

  const aiBlock = aiSummary?.trim()
    ? `
      <section class="card ai-card">
        <div class="section-title">
          <span class="badge badge-ai">✨ Gemini 4 Hydrogen 主管摘要總結</span>
        </div>
        <div class="ai-content">${escapeHtml(aiSummary.trim()).replace(/\n/g, '<br>')}</div>
      </section>
    `
    : '';

  const currentActivityHtml = currentActivity
    ? `
      <div class="highlight-box">
        <div class="meta-row">
          <span class="badge badge-blue">${escapeHtml(currentActivity.type)}</span>
          <span class="badge ${currentActivity.isCompleted ? 'badge-green' : 'badge-amber'}">
            ${currentActivity.isCompleted ? '已完成' : '待執行 / 進行中'}
          </span>
          <span class="mono">時間：${escapeHtml(currentActivity.dueDate)}</span>
        </div>
        <p class="desc-text">${escapeHtml(currentActivity.description)}</p>
      </div>
    `
    : `<p class="muted">本次出差單未綁定單一指定活動，請見下方商機整體出差目的與活動歷程。</p>`;

  const activityRows = (list: Activity[], emptyMsg: string) => {
    if (list.length === 0) return `<p class="muted">${escapeHtml(emptyMsg)}</p>`;
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:120px;">日期時間</th>
            <th style="width:110px;">活動類型</th>
            <th style="width:84px;">狀態</th>
            <th>內容摘要</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              a => `
            <tr>
              <td class="mono">${escapeHtml(a.dueDate)}</td>
              <td>${escapeHtml(a.type)}</td>
              <td>${a.isCompleted ? '已完成' : '待執行'}</td>
              <td>${escapeHtml(a.description)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;
  };

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>出差申請簡報附件 - ${escapeHtml(trip.tripNo)} - ${escapeHtml(company?.name || '')}</title>
  <style>
    :root {
      --bg: #f4f7fb;
      --surface: #ffffff;
      --border: #dce4f0;
      --text: #0f172a;
      --muted: #475569;
      --blue: #1d4ed8;
      --blue-soft: #eff6ff;
      --teal: #0f766e;
      --teal-soft: #f0fdfa;
      --amber: #b45309;
      --amber-soft: #fffbeb;
      --green: #15803d;
      --green-soft: #f0fdf4;
      --purple: #6d28d9;
      --purple-soft: #f5f3ff;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      line-height: 1.6;
      font-size: 13.5px;
    }
    .page {
      max-width: 960px;
      margin: 0 auto;
      display: grid;
      gap: 16px;
    }
    .header-card {
      background: linear-gradient(135deg, #0f172a, #1e3a8a);
      color: #fff;
      border-radius: 16px;
      padding: 22px 26px;
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }
    .eyebrow {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      opacity: 0.8;
    }
    h1 {
      margin: 4px 0 6px;
      font-size: 22px;
      line-height: 1.25;
    }
    .header-sub {
      font-size: 12.5px;
      opacity: 0.9;
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .kpi {
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 10px;
      padding: 10px 12px;
    }
    .kpi-label { font-size: 11px; opacity: 0.8; }
    .kpi-val { font-size: 17px; font-weight: 800; margin-top: 2px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      page-break-inside: avoid;
    }
    .ai-card {
      border-left: 5px solid var(--purple);
      background: linear-gradient(to right, var(--purple-soft), #ffffff 35%);
    }
    .ai-content {
      margin-top: 8px;
      color: #1e1b4b;
      font-size: 13.5px;
    }
    .section-title {
      font-size: 14px;
      font-weight: 800;
      color: var(--text);
      margin-bottom: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 130px 1fr;
      gap: 6px 12px;
      font-size: 13px;
    }
    .info-label { color: var(--muted); font-weight: 700; }
    .badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .badge-blue { background: var(--blue-soft); color: var(--blue); }
    .badge-teal { background: var(--teal-soft); color: var(--teal); }
    .badge-amber { background: var(--amber-soft); color: var(--amber); }
    .badge-green { background: var(--green-soft); color: var(--green); }
    .badge-ai { background: var(--purple); color: #fff; }
    .highlight-box {
      background: var(--blue-soft);
      border: 1px solid #bfdbfe;
      border-radius: 10px;
      padding: 12px 14px;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
    }
    .desc-text { margin: 0; font-weight: 600; }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    .data-table th, .data-table td {
      text-align: left;
      padding: 7px 9px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    .data-table th {
      color: var(--muted);
      font-size: 11.5px;
      background: #f8fafc;
    }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
    .muted { color: var(--muted); margin: 4px 0; }
    .footer-note {
      text-align: center;
      font-size: 11px;
      color: var(--muted);
      margin-top: 4px;
    }
    @media (max-width: 720px) {
      .kpi-strip, .grid-2 { grid-template-columns: 1fr; }
    }
    @media print {
      @page { size: A4; margin: 12mm; }
      body { background: #fff; padding: 0; }
      .header-card { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .card { box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="page">
    <header class="header-card">
      <div class="header-top">
        <div>
          <div class="eyebrow">ARM 出差申請輔助簡報附件（${escapeHtml(domainMeta.name)}・供系統內簽核查閱）</div>
          <h1>${escapeHtml(company?.name || domainMeta.name)} — ${escapeHtml(targetOpp?.title || trip.reason)}</h1>
          <div class="header-sub">
            單號：<strong>${escapeHtml(trip.tripNo)}</strong> (v${trip.revisionNo || 1} · ${escapeHtml(statusText)}) ｜ 申請人：<strong>${escapeHtml(applicant?.name || '')}</strong>（工號：${escapeHtml(trip.employeeId || '未填')}）｜ 職務代理人：${escapeHtml(trip.deputyEmployeeId || '未填')}
          </div>
        </div>
      </div>

      <div class="kpi-strip">
        <div class="kpi">
          <div class="kpi-label">出差類別與區間</div>
          <div class="kpi-val">${escapeHtml(resolvedLabels.tripCategory || '未設定')}</div>
          <div class="header-sub">${escapeHtml(trip.startDate)} ~ ${escapeHtml(trip.endDate)}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">客戶總商機數</div>
          <div class="kpi-val">${companyOppStats.totalCount} 件</div>
          <div class="header-sub">進行中 ${companyOppStats.openCount} · 贏單 ${companyOppStats.wonCount} · 流失 ${companyOppStats.lostCount}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">目的${escapeHtml(domainMeta.entityLabel)}階段${isBD ? ' / 贏率' : ''}</div>
          <div class="kpi-val">${escapeHtml(targetStage?.name || '未指定')}</div>
          <div class="header-sub">${isBD ? `贏率 ${targetOpp?.winProbability ?? 0}% · 月營收 ${formatUsd(targetOpp?.amount || 0)}` : `領域：${escapeHtml(domainMeta.name)}`}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">預支與預算碼</div>
          <div class="kpi-val">${resolvedLabels.advanceCurrency ? `${escapeHtml(resolvedLabels.advanceCurrency)} ${(trip.advanceAmount ?? 0).toLocaleString()}` : '無預支'}</div>
          <div class="header-sub">預算碼：${escapeHtml(trip.budgetSerialNo || '無')}</div>
        </div>
      </div>
    </header>

    ${aiBlock}

    <div class="grid-2">
      <section class="card">
        <div class="section-title">
          <span>一、出差申請與行程明細</span>
          <span class="badge badge-teal">${escapeHtml(resolvedLabels.departure)} → ${escapeHtml(resolvedLabels.destination)}</span>
        </div>
        <div class="info-grid">
          <div class="info-label">開始時間</div><div class="mono">${escapeHtml(trip.startDate)} ${escapeHtml(trip.startTime)}</div>
          <div class="info-label">結束時間</div><div class="mono">${escapeHtml(trip.endDate)} ${escapeHtml(trip.endTime)}</div>
          <div class="info-label">出發 → 停留地</div><div>${escapeHtml(resolvedLabels.departure)} → ${escapeHtml(resolvedLabels.destination)}</div>
          <div class="info-label">出差原因</div><div>${escapeHtml(trip.reason)}</div>
          <div class="info-label">行程規劃</div><div>${escapeHtml(trip.itinerary || '無')}</div>
          <div class="info-label">備註說明</div><div>${escapeHtml(trip.remark || '無')}</div>
        </div>
        ${
          displayAttachments.length > 0
            ? `<div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border);">
                 <strong style="font-size:12px;">出差附件與參考檔案：</strong>
                 <ul style="margin:4px 0 0; padding-left:18px;">
                   ${displayAttachments
                     .map(a =>
                       isSafeHttpUrl(a.url)
                         ? `<li><a href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.name)}</a></li>`
                         : `<li>${escapeHtml(a.name)} <span style="color:var(--muted); font-size:11px;">(已附本機檔案)</span></li>`
                     )
                     .join('')}
                 </ul>
               </div>`
            : ''
        }
      </section>

      <section class="card">
        <div class="section-title">
          <span>二、客戶概況與目的商機 (Case)</span>
          <span class="badge badge-blue">${escapeHtml(targetProductLine?.name || '未指定產品線')}</span>
        </div>
        <div class="info-grid">
          <div class="info-label">客戶 / 對象</div><div><strong>${escapeHtml(company?.name || '內部專案／未綁定')}</strong>${company?.industry ? `（${escapeHtml(company.industry)}）` : ''}</div>
          ${isBD ? `<div class="info-label">客戶活躍月營收</div><div class="mono">${formatUsd(companyOppStats.totalActiveMonthlyAmount)}</div>` : ''}
          <div class="info-label">目的${escapeHtml(domainMeta.entityLabel)}</div><div><strong>${escapeHtml(targetOpp?.title || '未關聯')}</strong></div>
          <div class="info-label">目前階段 / 預計結案</div><div>${escapeHtml(targetStage?.name || '未知')} ｜ 預計 ${escapeHtml(targetOpp?.expectedCloseDate || '未定')}</div>
          ${isBD ? `<div class="info-label">預估月數量 × 單價</div><div class="mono">${(targetOpp?.monthlyQuantity || 0).toLocaleString()} × ${formatUsd(targetOpp?.unitPrice || 0)}</div>` : ''}
          <div class="info-label">主要窗口聯絡人</div><div>${
            contacts.length > 0
              ? contacts
                  .slice(0, 4)
                  .map(c => `${escapeHtml(c.name)} (${escapeHtml(c.phone || c.email || '無聯絡方式')})`)
                  .join('；')
              : '尚無聯絡人資料'
          }</div>
        </div>
      </section>
    </div>

    <section class="card">
      <div class="section-title"><span>三、本次出差對應之目前活動</span></div>
      ${currentActivityHtml}
    </section>

    <section class="card">
      <div class="section-title">
        <span>四、該商機已完成之歷史活動 (${pastDoneActs.length} 筆)</span>
      </div>
      ${activityRows(pastDoneActs, '目前尚無已完成之歷史活動紀錄。')}
      ${
        openUpcomingActs.length > 0
          ? `<div style="margin-top:14px;">
               <div class="section-title" style="font-size:13px;"><span>其他進行中 / 待執行活動 (${openUpcomingActs.length} 筆)</span></div>
               ${activityRows(openUpcomingActs, '')}
             </div>`
          : ''
      }
    </section>

    <footer class="footer-note">
      由 ARM (Account Relationship Management) 自動彙整產生 · 產出時間：${escapeHtml(generatedAt)}
    </footer>
  </div>
</body>
</html>`;
};

export const downloadTripBriefingHtml = (data: TripBriefingData): void => {
  const html = buildTripBriefingHtml(data);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeComp = (data.company?.name || 'Customer').replace(/[\\/:*?"<>|]/g, '_');
  link.download = `${data.trip.tripNo}_${safeComp}_出差簡報.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const printTripBriefingPdf = (data: TripBriefingData): boolean => {
  const html = buildTripBriefingHtml(data);
  const win = window.open('', '_blank', 'width=1024,height=780');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // ignore print cancel errors
    }
  }, 250);
  return true;
};
