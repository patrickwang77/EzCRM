// Historical Bank of Taiwan Spot Selling Rate lookup via FinMind TaiwanExchangeRate API
// (CORS-enabled mirror of BOT historical exchange rate table)

export const BOT_HISTORY_URL = 'https://rate.bot.com.tw/xrt/history?lang=zh-TW';

export interface FinMindExchangeRateRow {
  date: string;
  currency: string;
  cash_buy: number;
  cash_sell: number;
  spot_buy: number;
  spot_sell: number;
}

export type BotRateLookupResult =
  | {
      ok: true;
      currency: string;
      rate: number;
      actualDate: string;
      isExactDate: boolean;
      rateType: 'SPOT_SELL' | 'CASH_SELL';
      note: string;
      botUrl: string;
    }
  | {
      ok: false;
      currency: string;
      error: string;
      botUrl: string;
    };

const lookupCache = new Map<string, Extract<BotRateLookupResult, { ok: true }>>();

export const buildBotHistoryUrl = (currency?: string, dateIso?: string): string => {
  const cur = (currency || '').trim().toUpperCase();
  const date = (dateIso || '').trim();
  if (cur && cur !== 'TWD' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return `https://rate.bot.com.tw/xrt/quote/${date.slice(0, 7)}/${cur}`;
  }
  return BOT_HISTORY_URL;
};

const minusCalendarDays = (dateIso: string, days: number): string => {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

export const fetchBotHistoricalSpotSellRate = async (
  currency: string,
  targetDateIso: string
): Promise<BotRateLookupResult> => {
  const cur = (currency || '').trim().toUpperCase();
  const date = (targetDateIso || '').trim();
  const botUrl = buildBotHistoryUrl(cur, date);

  if (!cur) {
    return { ok: false, currency: cur, error: '請先選擇幣別。', botUrl };
  }

  if (cur === 'TWD') {
    return {
      ok: true,
      currency: 'TWD',
      rate: 1,
      actualDate: date,
      isExactDate: true,
      rateType: 'SPOT_SELL',
      note: '本國幣別 (1:1)',
      botUrl: BOT_HISTORY_URL,
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, currency: cur, error: '請先設定有效的匯率基準日（YYYY-MM-DD）。', botUrl };
  }

  const cacheKey = `${cur}_${date}`;
  const cached = lookupCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const startDate = minusCalendarDays(date, 10);
  const url = new URL('https://api.finmindtrade.com/api/v4/data');
  url.searchParams.set('dataset', 'TaiwanExchangeRate');
  url.searchParams.set('data_id', cur);
  url.searchParams.set('start_date', startDate);
  url.searchParams.set('end_date', date);

  const token = import.meta.env.VITE_FINMIND_TOKEN as string | undefined;
  if (token) {
    url.searchParams.set('token', token);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      return {
        ok: false,
        currency: cur,
        error: `匯率查詢服務暫時回應異常 (HTTP ${res.status})，請點右側連結查台銀官網或手動輸入。`,
        botUrl,
      };
    }

    const payload = (await res.json()) as {
      status?: number;
      msg?: string;
      data?: FinMindExchangeRateRow[];
    };

    if (payload.status !== 200 || !Array.isArray(payload.data)) {
      return {
        ok: false,
        currency: cur,
        error: `匯率資料解析失敗（${payload.msg || '無回傳資料'}），請點右側連結查台銀官網或手動輸入。`,
        botUrl,
      };
    }

    const candidates = payload.data
      .filter(row => row.date && row.date <= date)
      .sort((a, b) => b.date.localeCompare(a.date));

    const spotRow = candidates.find(row => Number(row.spot_sell) > 0);
    if (spotRow) {
      const actualDate = spotRow.date;
      const isExactDate = actualDate === date;
      const note = isExactDate
        ? `台銀 ${actualDate} 即期賣出`
        : `出發日 ${date} 非營業日，取最近營業日 ${actualDate} 台銀即期賣出`;
      const result: Extract<BotRateLookupResult, { ok: true }> = {
        ok: true,
        currency: cur,
        rate: Number(spotRow.spot_sell),
        actualDate,
        isExactDate,
        rateType: 'SPOT_SELL',
        note,
        botUrl,
      };
      lookupCache.set(cacheKey, result);
      return result;
    }

    const cashRow = candidates.find(row => Number(row.cash_sell) > 0);
    if (cashRow) {
      const actualDate = cashRow.date;
      const isExactDate = actualDate === date;
      const result: Extract<BotRateLookupResult, { ok: true }> = {
        ok: true,
        currency: cur,
        rate: Number(cashRow.cash_sell),
        actualDate,
        isExactDate,
        rateType: 'CASH_SELL',
        note: `台銀 ${actualDate} 無即期牌告，改參考現金賣出`,
        botUrl,
      };
      lookupCache.set(cacheKey, result);
      return result;
    }

    return {
      ok: false,
      currency: cur,
      error: `查無 ${date} 以前 10 日內之台銀歷史匯率（可能為未來日期或該幣別無牌告），請點右側連結查台銀官網或手動輸入水單匯率。`,
      botUrl,
    };
  } catch (err: unknown) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      currency: cur,
      error: isAbort
        ? '查詢逾時（超過 10 秒），請點右側連結查台銀官網或手動輸入匯率。'
        : '無法連線至匯率查詢服務，請檢查網路或改點右側連結查台銀官網。',
      botUrl,
    };
  } finally {
    window.clearTimeout(timer);
  }
};
