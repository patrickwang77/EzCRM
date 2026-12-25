// Programmatic Expense Claim Export Generator (HTML Download & Print-to-PDF)
import type { Company, Opportunity, User } from '../../services/db';
import {
  EXCHANGE_RATE_SOURCE_META,
  EXPENSE_STATUS_META,
  TRAVEL_POLICY_NOTES,
  computeExpenseTotalsByCurrency,
  computeTotalTwdAmount,
  formatLocalCurrencyAmount,
  formatTotalsByCurrency,
  type ExpenseClaim,
  type TravelRequest,
} from './types';

export interface ExpenseReportData {
  claim: ExpenseClaim;
  trip?: TravelRequest;
  applicant?: User;
  company?: Company;
  opportunity?: Opportunity;
  orgName?: string;
  resolvedLabels?: {
    tripCategory?: string;
    departure?: string;
    destination?: string;
  };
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

export const buildExpenseClaimHtml = (data: ExpenseReportData): string => {
  const { claim, trip, applicant, company, opportunity, orgName, resolvedLabels } = data;
  const baseCurrency = (claim.baseCurrency || 'TWD').trim().toUpperCase();
  const statusLabel = EXPENSE_STATUS_META[claim.status]?.label || claim.status;
  const generatedAt = new Date().toLocaleString('zh-TW', { hour12: false });

  const items = claim.items || [];
  const exchangeRates = claim.exchangeRates || [];
  const totals =
    claim.totalsByCurrency && Object.keys(claim.totalsByCurrency).length > 0
      ? claim.totalsByCurrency
      : computeExpenseTotalsByCurrency(items);
  const localTotal =
    typeof claim.totalTwdAmount === 'number'
      ? claim.totalTwdAmount
      : computeTotalTwdAmount(items, exchangeRates, baseCurrency);

  const applicantName = applicant?.name || '未指定';
  const empId = claim.employeeId || applicant?.employeeId || '未填';
  const routeText =
    resolvedLabels?.departure || resolvedLabels?.destination
      ? `${resolvedLabels?.departure || '—'} → ${resolvedLabels?.destination || '—'}`
      : '—';

  const policyNotes = TRAVEL_POLICY_NOTES.slice(1); // 第 2~5 點

  const rateRowsHtml = exchangeRates
    .map(r => {
      const srcMeta = EXCHANGE_RATE_SOURCE_META[r.source] || EXCHANGE_RATE_SOURCE_META.MANUAL;
      return `
        <tr>
          <td class="mono strong">${escapeHtml(r.currency)}</td>
          <td class="mono right">${Number(r.rateToTwd || 0).toFixed(4)}</td>
          <td><span class="badge badge-blue">${escapeHtml(srcMeta.shortLabel)}</span></td>
          <td class="mono">${escapeHtml(r.rateDate || '—')}</td>
          <td>${escapeHtml(r.note || '—')}</td>
        </tr>
      `;
    })
    .join('');

  const itemRowsHtml =
    items.length > 0
      ? items
          .map((it, idx) => {
            const itemCur = (it.currency || baseCurrency).trim().toUpperCase();
            const hasRate = typeof it.exchangeRate === 'number' && !Number.isNaN(it.exchangeRate);
            const hasLocal = typeof it.twdAmount === 'number' && !Number.isNaN(it.twdAmount);
            return `
              <tr>
                <td class="mono center">${idx + 1}</td>
                <td class="strong">${escapeHtml(it.categoryLabel)}</td>
                <td class="mono center">${escapeHtml(itemCur)}</td>
                <td class="mono right strong">${Number(it.amount || 0).toLocaleString()}</td>
                <td class="mono right">${hasRate ? Number(it.exchangeRate).toFixed(4) : '待補匯率'}</td>
                <td class="mono right strong text-green">${
                  hasLocal ? escapeHtml(formatLocalCurrencyAmount(it.twdAmount!, baseCurrency)) : '—'
                }</td>
                <td>${escapeHtml(it.description || '—')}</td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="7" class="muted center" style="padding:18px;">尚無費用明細項目</td></tr>`;

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>費用報銷單 - ${escapeHtml(claim.tripNo)} - ${escapeHtml(applicantName)}</title>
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
      --green: #15803d;
      --green-soft: #f0fdf4;
      --amber: #b45309;
      --amber-soft: #fffbeb;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, "Microsoft JhengHei", "Noto Sans TC", sans-serif;
      line-height: 1.55;
      font-size: 13px;
    }
    .page {
      max-width: 960px;
      margin: 0 auto;
      display: grid;
      gap: 16px;
    }
    .header-card {
      background: linear-gradient(135deg, #0f172a, #0f766e);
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
      opacity: 0.85;
    }
    h1 {
      margin: 4px 0 6px;
      font-size: 22px;
      line-height: 1.25;
    }
    .header-sub {
      font-size: 12.5px;
      opacity: 0.92;
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .kpi {
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 10px;
      padding: 10px 12px;
    }
    .kpi-label { font-size: 11px; opacity: 0.85; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 2px; word-break: break-word; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px 20px;
      page-break-inside: avoid;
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
    .info-grid {
      display: grid;
      grid-template-columns: 125px 1fr 125px 1fr;
      gap: 7px 14px;
      font-size: 12.5px;
    }
    .info-label { color: var(--muted); font-weight: 700; }
    .span-3 { grid-column: span 3; }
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
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    .data-table th, .data-table td {
      text-align: left;
      padding: 8px 9px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    .data-table th {
      color: var(--muted);
      font-size: 11.5px;
      background: #f8fafc;
      white-space: nowrap;
    }
    .data-table tfoot td {
      background: #f8fafc;
      border-top: 2px solid #cbd5e1;
      border-bottom: none;
      font-weight: 800;
    }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
    .strong { font-weight: 700; }
    .right { text-align: right !important; }
    .center { text-align: center !important; }
    .text-green { color: var(--green); }
    .muted { color: var(--muted); }
    .notes-list {
      margin: 0;
      padding-left: 18px;
      font-size: 11.5px;
      color: var(--muted);
      display: grid;
      gap: 4px;
    }
    .sign-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      margin-top: 14px;
    }
    .sign-box {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 12px;
      min-height: 82px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #fafcff;
    }
    .sign-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--muted);
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 4px;
    }
    .sign-date {
      font-size: 11px;
      color: #64748b;
      text-align: right;
    }
    .footer-note {
      text-align: center;
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    @media (max-width: 720px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .info-grid { grid-template-columns: 110px 1fr; }
      .span-3 { grid-column: span 1; }
      .sign-grid { grid-template-columns: 1fr; }
    }
    @media print {
      @page { size: A4; margin: 12mm; }
      body { background: #fff; padding: 0; }
      .header-card { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .card { box-shadow: none; }
      .data-table th, .data-table tfoot td, .sign-box {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="page">
    <header class="header-card">
      <div class="header-top">
        <div>
          <div class="eyebrow">ARM 出差費用報銷單（供列印浮貼憑證與財務審核）</div>
          <h1>${escapeHtml(claim.tripNo)} — ${escapeHtml(company?.name || opportunity?.title || trip?.opportunityTitle || claim.tripReason || '出差費用報銷')}</h1>
          <div class="header-sub">
            申請人：<strong>${escapeHtml(applicantName)}</strong>（工號：${escapeHtml(empId)}）｜ 部門：${escapeHtml(orgName || '未分配')} ｜ 報銷狀態：<strong>${escapeHtml(statusLabel)}</strong> ｜ 最後更新：${escapeHtml(claim.updatedAt || generatedAt)}
          </div>
        </div>
      </div>

      <div class="kpi-strip">
        <div class="kpi">
          <div class="kpi-label">原幣合計</div>
          <div class="kpi-val">${escapeHtml(formatTotalsByCurrency(totals))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">折合 ${escapeHtml(baseCurrency)} 預估總計</div>
          <div class="kpi-val">${escapeHtml(formatLocalCurrencyAmount(localTotal, baseCurrency))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">費用明細筆數</div>
          <div class="kpi-val">${items.length} 筆</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">報銷作業狀態</div>
          <div class="kpi-val">${escapeHtml(statusLabel)}</div>
        </div>
      </div>
    </header>

    <section class="card">
      <div class="section-title">
        <span>一、出差基本資訊與關聯案件</span>
        <span class="badge badge-teal">${escapeHtml(baseCurrency)} 本地結算</span>
      </div>
      <div class="info-grid">
        <div class="info-label">關聯出差單號</div><div class="mono strong">${escapeHtml(claim.tripNo)}</div>
        <div class="info-label">預算流水碼</div><div class="mono">${escapeHtml(claim.budgetSerialNo || '無')}</div>
        <div class="info-label">出差起訖期間</div><div class="mono span-3">${escapeHtml(claim.tripStartDateTime || '—')} ~ ${escapeHtml(claim.tripEndDateTime || '—')}</div>
        ${
          trip
            ? `<div class="info-label">出差類別</div><div>${escapeHtml(resolvedLabels?.tripCategory || '—')}</div>
               <div class="info-label">出發 → 停留地</div><div>${escapeHtml(routeText)}</div>`
            : ''
        }
        <div class="info-label">客戶 / 單位</div><div><strong>${escapeHtml(company?.name || '內部專案／未指定')}</strong></div>
        <div class="info-label">關聯案件</div><div>${escapeHtml(opportunity?.title || trip?.opportunityTitle || '—')}</div>
        <div class="info-label">出差事由</div><div class="span-3">${escapeHtml(claim.tripReason || '—')}</div>
        <div class="info-label">報銷備註</div><div class="span-3">${escapeHtml(claim.remark || '無')}</div>
      </div>
    </section>

    <section class="card">
      <div class="section-title">
        <span>二、匯率換算明細表（外幣 → 本地貨幣 ${escapeHtml(baseCurrency)}）</span>
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:90px;">幣別</th>
            <th style="width:150px;" class="right">對 ${escapeHtml(baseCurrency)} 匯率</th>
            <th style="width:120px;">匯率來源</th>
            <th style="width:120px;">牌告 / 換匯日</th>
            <th>水單 / 備註</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="mono strong">${escapeHtml(baseCurrency)}</td>
            <td class="mono right">1.0000</td>
            <td><span class="badge badge-green">基準幣</span></td>
            <td class="mono">—</td>
            <td class="muted">本地基準貨幣（固定）</td>
          </tr>
          ${rateRowsHtml}
        </tbody>
      </table>
    </section>

    <section class="card">
      <div class="section-title">
        <span>三、費用報銷明細表</span>
        <span class="badge badge-amber">金額以財務最終核算為準</span>
      </div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:52px;" class="center">項次</th>
            <th style="width:120px;">費用項目</th>
            <th style="width:72px;" class="center">幣別</th>
            <th style="width:110px;" class="right">原幣金額</th>
            <th style="width:96px;" class="right">適用匯率</th>
            <th style="width:130px;" class="right">折合 ${escapeHtml(baseCurrency)}</th>
            <th>說明 / 憑證備註</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3" class="right">合計</td>
            <td class="mono right">${escapeHtml(formatTotalsByCurrency(totals))}</td>
            <td class="right muted">—</td>
            <td class="mono right text-green">${escapeHtml(formatLocalCurrencyAmount(localTotal, baseCurrency))}</td>
            <td class="muted" style="font-weight:500; font-size:11px;">預估折合（以財務最終核算為準）</td>
          </tr>
        </tfoot>
      </table>
    </section>

    <section class="card">
      <div class="section-title"><span>四、報銷作業注意事項與簽核欄</span></div>
      <ul class="notes-list">
        ${policyNotes.map(n => `<li>${escapeHtml(n.replace(/^\d+\.\s*/, ''))}</li>`).join('')}
      </ul>
      <div class="sign-grid">
        <div class="sign-box">
          <div class="sign-title">申請人簽章</div>
          <div class="sign-date">姓名：${escapeHtml(applicantName)}　日期：____ / __ / __</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">部門主管簽核</div>
          <div class="sign-date">日期：____ / __ / __</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">財務審核</div>
          <div class="sign-date">日期：____ / __ / __</div>
        </div>
      </div>
    </section>

    <footer class="footer-note">
      由 ARM (Account Relationship Management) 自動彙整產生 · 產出時間：${escapeHtml(generatedAt)}
    </footer>
  </div>
</body>
</html>`;
};

export const downloadExpenseClaimHtml = (data: ExpenseReportData): void => {
  const html = buildExpenseClaimHtml(data);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeApplicant = (data.applicant?.name || data.claim.employeeId || 'Employee').replace(
    /[\\/:*?"<>|]/g,
    '_'
  );
  link.download = `${data.claim.tripNo}_${safeApplicant}_費用報銷單.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const printExpenseClaimPdf = (data: ExpenseReportData): boolean => {
  const html = buildExpenseClaimHtml(data);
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
