// Standalone HTML / Print-to-PDF Weekly & Monthly Report Generator for BD
import type {
  Activity,
  Company,
  Opportunity,
  PeriodicReport,
  ProductLine,
  Stage,
  User,
} from '../services/db';
import { formatUsd } from './currency';

export interface WeeklyMonthlyReportOptions {
  report: PeriodicReport;
  owner?: User;
  stages: Stage[];
  opportunities: Opportunity[];
  activities: Activity[];
  companies: Company[];
  productLines: ProductLine[];
  includeSummary: boolean;
  includeFunnel: boolean;
  includePipelineTable: boolean;
  includeActivities: boolean;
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

const STAGE_GRADIENTS: [string, string][] = [
  ['#64748b', '#475569'],
  ['#0ea5e9', '#0284c7'],
  ['#4f46e5', '#4338ca'],
  ['#f59e0b', '#d97706'],
  ['#10b981', '#059669'],
  ['#f43f5e', '#e11d48'],
];

const renderFunnelSection = (stages: Stage[], opportunities: Opportunity[]): string => {
  const sorted = stages.toSorted((a, b) => a.displayOrder - b.displayOrder);
  const rows = sorted.map((st, idx) => {
    const stOpps = opportunities.filter(o => o.stageId === st.id);
    const originalAmt = stOpps.reduce((s, o) => s + (o.amount || 0), 0);
    const weightedAmt = stOpps.reduce(
      (s, o) => s + (o.amount || 0) * ((o.winProbability || 0) / 100),
      0
    );
    const colors: [string, string] =
      st.outcome === 'WON'
        ? ['#10b981', '#059669']
        : st.outcome === 'LOST'
        ? ['#f43f5e', '#e11d48']
        : STAGE_GRADIENTS[idx % 4];
    return { st, count: stOpps.length, originalAmt, weightedAmt, colors };
  });

  const maxAmt = Math.max(...rows.map(r => r.originalAmt), 1);
  const svgWidth = 460;
  const svgHeight = Math.max(200, rows.length * 46);
  const rowH = svgHeight / Math.max(rows.length, 1);
  const barH = Math.min(34, rowH - 10);
  const cx = svgWidth / 2;

  const svgBars = rows
    .map((r, i) => {
      const y = i * rowH + (rowH - barH) / 2;
      const origW = (r.originalAmt / maxAmt) * (svgWidth * 0.88);
      const wW = (r.weightedAmt / maxAmt) * (svgWidth * 0.88);
      return `
        <g>
          ${origW > 0 ? `<rect x="${(cx - origW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${origW.toFixed(1)}" height="${barH}" fill="none" stroke="${r.colors[0]}" stroke-width="1.5" stroke-dasharray="4,3" rx="6" />` : ''}
          ${wW > 0 ? `<rect x="${(cx - wW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${wW.toFixed(1)}" height="${barH}" fill="url(#fg-${i})" rx="6" />` : ''}
        </g>
      `;
    })
    .join('');

  const svgDefs = rows
    .map(
      (r, i) => `
      <linearGradient id="fg-${i}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${r.colors[0]}" />
        <stop offset="100%" stop-color="${r.colors[1]}" />
      </linearGradient>`
    )
    .join('');

  const tableRows = rows
    .map(
      r => `
      <tr>
        <td><span class="dot" style="background:${r.colors[0]}"></span>${escapeHtml(r.st.name)}</td>
        <td class="num">${r.count}</td>
        <td class="num mono">${formatUsd(r.originalAmt)}</td>
        <td class="num mono">${formatUsd(r.weightedAmt)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="card">
      <h2>Sales Funnel 漏斗總覽 (USD)</h2>
      <div class="funnel-grid">
        <div class="funnel-svg-wrap">
          <svg viewBox="0 0 ${svgWidth} ${svgHeight}" width="100%" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg">
            <defs>${svgDefs}</defs>
            ${svgBars}
          </svg>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>階段</th>
              <th class="num">案數</th>
              <th class="num">原始額 (USD)</th>
              <th class="num">加權額 (USD)</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </section>`;
};

export const buildWeeklyMonthlyReportHtml = (opts: WeeklyMonthlyReportOptions): string => {
  const {
    report,
    owner,
    stages,
    opportunities,
    activities,
    companies,
    productLines,
    includeSummary,
    includeFunnel,
    includePipelineTable,
    includeActivities,
  } = opts;

  const compMap = new Map(companies.map(c => [c.id, c.name]));
  const stgMap = new Map(stages.map(s => [s.id, s]));
  const plMap = new Map(productLines.map(p => [p.id, p.name]));
  const oppMap = new Map(opportunities.map(o => [o.id, o.title]));

  const nonLost = opportunities.filter(o => stgMap.get(o.stageId)?.outcome !== 'LOST');
  const potentialTotal = nonLost.reduce((s, o) => s + (o.amount || 0), 0);
  const weightedTotal = nonLost.reduce(
    (s, o) => s + (o.amount || 0) * ((o.winProbability || 0) / 100),
    0
  );
  const doneCount = activities.filter(a => a.isCompleted).length;
  const generatedAt = new Date().toLocaleString('zh-TW', { hour12: false });
  const periodTypeLabel =
    report.periodType === 'week' ? '週報' : report.periodType === 'month' ? '月報' : '區間報表';

  const summaryHtml = includeSummary
    ? `
    <section class="card">
      <h2>本期簡報內容</h2>
      <div class="summary-grid">
        <div class="summary-box">
          <div class="label">本期重點成果</div>
          <div class="text">${escapeHtml(report.highlights || '（未填寫）').replace(/\n/g, '<br>')}</div>
        </div>
        <div class="summary-box">
          <div class="label">關鍵商機推進與風險</div>
          <div class="text">${escapeHtml(report.keyDealsAndRisks || '（未填寫）').replace(/\n/g, '<br>')}</div>
        </div>
        <div class="summary-box">
          <div class="label">下期計畫與需協助事項</div>
          <div class="text">${escapeHtml(report.nextSteps || '（未填寫）').replace(/\n/g, '<br>')}</div>
        </div>
      </div>
    </section>`
    : '';

  const funnelHtml = includeFunnel ? renderFunnelSection(stages, opportunities) : '';

  const pipelineHtml = includePipelineTable
    ? `
    <section class="card">
      <h2>Pipeline 商機明細表 (${opportunities.length} 案)</h2>
      ${
        opportunities.length === 0
          ? `<p class="muted">目前無符合條件之商機資料。</p>`
          : `<table class="data-table">
              <thead>
                <tr>
                  <th>商機名稱</th>
                  <th>客戶公司</th>
                  <th>階段</th>
                  <th>產品線</th>
                  <th class="num">月估 (USD)</th>
                  <th class="num">加權 (USD)</th>
                  <th class="num">贏率</th>
                  <th>預計結案</th>
                </tr>
              </thead>
              <tbody>
                ${opportunities
                  .map(o => {
                    const st = stgMap.get(o.stageId);
                    const weighted = Math.round((o.amount || 0) * ((o.winProbability || 0) / 100));
                    return `
                    <tr>
                      <td><strong>${escapeHtml(o.title)}</strong></td>
                      <td>${escapeHtml(compMap.get(o.companyId) || '—')}</td>
                      <td>${escapeHtml(st?.name || '—')}</td>
                      <td>${escapeHtml(plMap.get(o.productLineId) || '—')}</td>
                      <td class="num mono">${formatUsd(o.amount)}</td>
                      <td class="num mono">${formatUsd(weighted)}</td>
                      <td class="num mono">${o.winProbability}%</td>
                      <td class="mono">${escapeHtml(o.expectedCloseDate || '—')}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`
      }
    </section>`
    : '';

  const activitiesHtml = includeActivities
    ? `
    <section class="card">
      <h2>當期活動紀錄 (${activities.length} 筆，已完成 ${doneCount} 筆)</h2>
      ${
        activities.length === 0
          ? `<p class="muted">此期間內尚無登錄活動紀錄。</p>`
          : `<table class="data-table">
              <thead>
                <tr>
                  <th style="width:125px;">日期時間</th>
                  <th style="width:140px;">活動類型</th>
                  <th style="width:70px;">狀態</th>
                  <th style="width:190px;">關聯商機</th>
                  <th>活動內容</th>
                </tr>
              </thead>
              <tbody>
                ${activities
                  .map(
                    a => `
                  <tr>
                    <td class="mono">${escapeHtml(a.dueDate)}</td>
                    <td>${escapeHtml(a.type)}</td>
                    <td><span class="pill ${a.isCompleted ? 'pill-ok' : 'pill-pending'}">${a.isCompleted ? '已完成' : '待處理'}</span></td>
                    <td>${escapeHtml(oppMap.get(a.opportunityId) || '—')}</td>
                    <td>${escapeHtml(a.description)}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>`
      }
    </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(report.title || `${periodTypeLabel} - ${report.periodLabel}`)}</title>
  <style>
    :root {
      --bg: #f4f7fb;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --primary: #1d4ed8;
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
    .page { max-width: 1020px; margin: 0 auto; display: grid; gap: 16px; }
    .hero {
      background: linear-gradient(135deg, #0f172a, #1e3a8a);
      color: #fff;
      border-radius: 18px;
      padding: 24px 28px;
    }
    .eyebrow { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; opacity: .8; }
    h1 { margin: 6px 0 6px; font-size: 22px; }
    h2 { margin: 0 0 12px; font-size: 15px; font-weight: 800; color: #0f172a; border-left: 4px solid var(--primary); padding-left: 10px; }
    .meta { font-size: 12px; opacity: .88; }
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 12px; margin-top: 16px; }
    .kpi { background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.18); border-radius: 12px; padding: 10px 14px; }
    .kpi .k-lbl { font-size: 11px; opacity: .8; }
    .kpi .k-val { font-size: 19px; font-weight: 900; margin-top: 2px; font-family: ui-monospace, Consolas, monospace; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px 22px; page-break-inside: avoid; }
    .summary-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 14px; }
    .summary-box { background: #f8fafc; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
    .summary-box .label { font-size: 11px; font-weight: 800; color: #475569; margin-bottom: 6px; text-transform: uppercase; }
    .summary-box .text { font-size: 12.5px; color: #1e293b; }
    .funnel-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: center; }
    .funnel-svg-wrap { display: flex; justify-content: center; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .data-table th, .data-table td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
    .data-table th { background: #f8fafc; color: var(--muted); font-size: 11px; font-weight: 700; }
    .num { text-align: right !important; white-space: nowrap; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
    .pill-ok { background: #dcfce7; color: #15803d; }
    .pill-pending { background: #fef3c7; color: #b45309; }
    .muted { color: var(--muted); }
    footer { text-align: center; font-size: 11px; color: var(--muted); padding: 4px 0 8px; }
    @media (max-width: 780px) { .kpis, .summary-grid, .funnel-grid { grid-template-columns: 1fr; } }
    @media print {
      @page { size: A4 landscape; margin: 10mm; }
      body { background: #fff; padding: 0; }
      .hero { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="page">
    <header class="hero">
      <div class="eyebrow">ARM · Account Relationship Management · 商機開發${escapeHtml(periodTypeLabel)}</div>
      <h1>${escapeHtml(report.title || `${owner?.name || ''} ${report.periodLabel} ${periodTypeLabel}`)}</h1>
      <div class="meta">
        報告人：<strong>${escapeHtml(owner?.name || '未指定')}</strong> ｜ 統計期間：<strong>${escapeHtml(report.startDate)} ~ ${escapeHtml(report.endDate)}</strong>（${escapeHtml(report.periodLabel)}）
      </div>
      <div class="kpis">
        <div class="kpi"><div class="k-lbl">潛在商機總額 (不含流失)</div><div class="k-val">${formatUsd(potentialTotal)}</div></div>
        <div class="kpi"><div class="k-lbl">加權預估額</div><div class="k-val">${formatUsd(weightedTotal)}</div></div>
        <div class="kpi"><div class="k-lbl">納入商機案數</div><div class="k-val">${opportunities.length} 案</div></div>
        <div class="kpi"><div class="k-lbl">當期活動 (完成/總數)</div><div class="k-val">${doneCount} / ${activities.length}</div></div>
      </div>
    </header>
    ${summaryHtml}
    ${funnelHtml}
    ${pipelineHtml}
    ${activitiesHtml}
    <footer>由 ARM (Account Relationship Management) 自動產出 · 產出時間：${escapeHtml(generatedAt)}</footer>
  </div>
</body>
</html>`;
};

export const downloadWeeklyMonthlyReportHtml = (opts: WeeklyMonthlyReportOptions): void => {
  const html = buildWeeklyMonthlyReportHtml(opts);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = (opts.owner?.name || 'BD').replace(/[\\/:*?"<>|\s]/g, '_');
  const safePeriod = (opts.report.periodLabel || opts.report.startDate).replace(/[\\/:*?"<>|\s]/g, '_');
  link.download = `ARM_BD_${safePeriod}_${safeName}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const printWeeklyMonthlyReportPdf = (opts: WeeklyMonthlyReportOptions): boolean => {
  const html = buildWeeklyMonthlyReportHtml(opts);
  const win = window.open('', '_blank', 'width=1100,height=800');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    try {
      win.print();
    } catch {
      // ignore print cancel
    }
  }, 250);
  return true;
};
