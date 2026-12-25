// Gemini 4 Hydrogen (gemini-4-hydrogen) client-side summarization via @google/genai Interactions API
import type { TripBriefingData } from './briefingGenerator';

const LOCAL_KEY_STORAGE = 'ezcrm_gemini_api_key_local';

export const getStoredGeminiApiKey = (): string => {
  try {
    return localStorage.getItem(LOCAL_KEY_STORAGE) || '';
  } catch {
    return '';
  }
};

export const setStoredGeminiApiKey = (key: string): void => {
  try {
    const trimmed = key.trim();
    if (!trimmed) {
      localStorage.removeItem(LOCAL_KEY_STORAGE);
    } else {
      localStorage.setItem(LOCAL_KEY_STORAGE, trimmed);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
};

export const clearStoredGeminiApiKey = (): void => {
  try {
    localStorage.removeItem(LOCAL_KEY_STORAGE);
  } catch {
    // Ignore
  }
};

const buildPromptPayload = (data: TripBriefingData): string => {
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
  } = data;

  const historyLines = historicalActivities
    .slice(0, 12)
    .map(
      a =>
        `- [${a.isCompleted ? '已完成' : '待執行'}] ${a.dueDate} (${a.type}): ${a.description}`
    )
    .join('\n');

  return [
    '你是一位資深 B2B 業務主管助理，請根據以下 CRM 彙整的事實資料，為這趟客戶出差撰寫一份精簡、專業、可直接給審核主管與高階幹部閱讀的「出差目的與商機簡報摘要」。',
    '嚴格規則：只使用下方提供的真實資料，不可自行臆測或捏造未提供的金額、人名或日期；使用繁體中文，語氣精練條列，總字數控制在 350 字以內。',
    '',
    '請固定依以下 3 個小標題輸出：',
    '1. 【出差背景與商機價值】',
    '2. 【本次拜訪目標與推進重點】',
    '3. 【目前進展與建議事項】',
    '',
    '=== 出差申請資訊 ===',
    `單號：${trip.tripNo} (v${trip.revisionNo || 1})`,
    `申請人：${applicant?.name || ''} (工號：${trip.employeeId || '未填'})`,
    `出差類別：${resolvedLabels.tripCategory}`,
    `出差期間：${trip.startDate} ${trip.startTime} ~ ${trip.endDate} ${trip.endTime}`,
    `路線：${resolvedLabels.departure} → ${resolvedLabels.destination}`,
    `出差原因：${trip.reason}`,
    `行程規劃：${trip.itinerary || '無'}`,
    '',
    '=== 客戶與總商機概況 ===',
    `客戶：${company?.name || '未知'}（產業：${company?.industry || '未填'}）`,
    `該客戶總商機數：${companyOppStats.totalCount} 件（進行中 ${companyOppStats.openCount} / 贏單 ${companyOppStats.wonCount} / 流失 ${companyOppStats.lostCount}），活躍月營收合計 US$${Math.round(companyOppStats.totalActiveMonthlyAmount).toLocaleString('en-US')}`,
    `聯絡窗口：${contacts.slice(0, 4).map(c => c.name).join('、') || '無'}`,
    '',
    '=== 本次出差目的商機 (Case) ===',
    `商機名稱：${targetOpp?.title || '未關聯'}`,
    `目前階段：${targetStage?.name || '未知'}（贏率 ${targetOpp?.winProbability ?? 0}%）`,
    `產品線：${targetProductLine?.name || '未指定'}`,
    `預估月營收：US$${Math.round(targetOpp?.amount || 0).toLocaleString('en-US')}｜預計結案日：${targetOpp?.expectedCloseDate || '未定'}`,
    '',
    '=== 本次關聯活動 ===',
    currentActivity
      ? `${currentActivity.dueDate} (${currentActivity.type}) [${currentActivity.isCompleted ? '已完成' : '待執行'}]: ${currentActivity.description}`
      : '未綁定單一指定活動',
    '',
    '=== 該商機歷史與待辦活動紀錄 ===',
    historyLines || '尚無活動紀錄',
  ].join('\n');
};

export const summarizeTripBriefingWithGemini = async (
  apiKey: string,
  data: TripBriefingData
): Promise<string> => {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('請先輸入您的 Google AI Studio API Key');
  }

  try {
    // Dynamic import so @google/genai is split into an on-demand lazy chunk
    const { GoogleGenAI } = await import('@google/genai');
    const client = new GoogleGenAI({ apiKey: cleanKey });

    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: buildPromptPayload(data),
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Gemini 4 Hydrogen 未回傳文字內容，請稍後再試。');
    }
    return text;
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (/401|403|API_KEY_INVALID|permission/i.test(rawMsg)) {
      throw new Error('API Key 無效或權限不足，請確認已於 Google AI Studio 正確啟用金鑰。');
    }
    if (/429|quota|rate/i.test(rawMsg)) {
      throw new Error('已達到 Free Tier 請求速率上限，請稍候片刻再重試。');
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error(`呼叫 Gemini 4 Hydrogen 失敗：${rawMsg}`);
  }
};
