import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { ModalDialog } from '../../components/ModalDialog';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import {
  generateId,
  type Company,
  type Opportunity,
  type Organization,
  type User,
} from '../../services/db';
import { getLocalTodayIso } from '../../utils/dateUtils';
import { buildBotHistoryUrl, fetchBotHistoricalSpotSellRate } from './exchangeRateService';
import {
  downloadExpenseClaimHtml,
  printExpenseClaimPdf,
  type ExpenseReportData,
} from './expenseExportGenerator';
import { travelDb } from './travelDb';
import {
  EXCHANGE_RATE_SOURCE_META,
  applyExchangeRatesToItems,
  computeExpenseTotalsByCurrency,
  computeTotalTwdAmount,
  formatLocalCurrencyAmount,
  formatTotalsByCurrency,
  isTravelClaimableStatus,
  resolveExchangeRateForCurrency,
  resolveTravelLocationLabel,
  type ExchangeRateSource,
  type ExpenseClaim,
  type ExpenseClaimStatus,
  type ExpenseExchangeRate,
  type ExpenseLineItem,
  type TravelOptionItem,
  type TravelRequest,
} from './types';

interface ExpenseClaimModalProps {
  open: boolean;
  onClose: () => void;
  initialTrip?: TravelRequest | null;
  existingClaim?: ExpenseClaim | null;
  availableTrips: TravelRequest[];
  companies: Company[];
  opportunities: Opportunity[];
  options: TravelOptionItem[];
  users?: User[];
  orgs?: Organization[];
  onSaved: (saved: ExpenseClaim) => void | Promise<void>;
}

const LOCAL_CURRENCY_SUGGESTIONS = ['CNY', 'THB', 'MYR', 'USD', 'JPY', 'EUR', 'VND', 'SGD', 'KRW'];
const BUILTIN_COMMON_CURRENCIES = [
  'USD',
  'JPY',
  'EUR',
  'CNY',
  'THB',
  'MYR',
  'VND',
  'SGD',
  'KRW',
  'HKD',
  'GBP',
  'AUD',
];
const CUSTOM_CURRENCY_ID = '__CUSTOM__';

const normalizeCurrencyCode = (raw: string): string =>
  raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);

const getCurrencyCode = (item: TravelOptionItem): string =>
  (item.code || item.label || '').trim().toUpperCase();

export const ExpenseClaimModal: React.FC<ExpenseClaimModalProps> = ({
  open,
  onClose,
  initialTrip,
  existingClaim,
  availableTrips,
  companies,
  opportunities,
  options,
  users = [],
  orgs = [],
  onSaved,
}) => {
  const { currentUser } = useAuth();
  const { theme } = useLayout();
  const { notify } = useFeedback();
  const titleId = useId();

  const expenseCategories = useMemo(
    () => options.filter(o => o.group === 'expenseCategory' && o.isActive),
    [options]
  );
  const currencies = useMemo(
    () => options.filter(o => o.group === 'advanceCurrency' && o.isActive),
    [options]
  );
  const foreignCurrencies = useMemo(
    () => currencies.filter(c => getCurrencyCode(c) !== 'TWD'),
    [currencies]
  );

  // Eligible approved/active/revised trips
  const eligibleTrips = useMemo(() => {
    return availableTrips.filter(t => isTravelClaimableStatus(t.status));
  }, [availableTrips]);

  const otherBaseInputRef = useRef<HTMLInputElement>(null);

  const [selectedTripId, setSelectedTripId] = useState('');
  const [baseCurrencyMode, setBaseCurrencyMode] = useState<'TWD' | 'OTHER'>('TWD');
  const [otherBaseCurrency, setOtherBaseCurrency] = useState('');
  const [exchangeRates, setExchangeRates] = useState<ExpenseExchangeRate[]>([]);
  const [items, setItems] = useState<ExpenseLineItem[]>([]);
  const [status, setStatus] = useState<ExpenseClaimStatus>('DRAFT');
  const [remark, setRemark] = useState('');

  const isTwdBase = baseCurrencyMode === 'TWD';
  const effectiveBaseCurrency = isTwdBase ? 'TWD' : otherBaseCurrency.trim().toUpperCase();
  const baseCurrencyLabel = effectiveBaseCurrency || '本地貨幣';

  // Merge active system options + built-in common currencies + any custom codes already in use
  const allAvailableCurrencies = useMemo(() => {
    const seen = new Set<string>();
    const merged: { id: string; code: string; label: string }[] = [];
    const push = (id: string, code: string, label?: string) => {
      const normalized = code.trim().toUpperCase();
      if (!normalized || seen.has(normalized)) return;
      seen.add(normalized);
      merged.push({ id, code: normalized, label: label?.trim() || normalized });
    };
    for (const c of currencies) {
      push(c.id, getCurrencyCode(c), c.label);
    }
    for (const code of BUILTIN_COMMON_CURRENCIES) {
      push(`builtin-${code}`, code, code);
    }
    for (const row of exchangeRates) {
      push(`fx-${row.currency}`, row.currency, row.currency);
    }
    if (effectiveBaseCurrency) {
      push(`base-${effectiveBaseCurrency}`, effectiveBaseCurrency, effectiveBaseCurrency);
    }
    return merged;
  }, [currencies, exchangeRates, effectiveBaseCurrency]);

  const rateCandidateCurrencies = useMemo(() => {
    const list = allAvailableCurrencies.filter(c => {
      if (effectiveBaseCurrency && c.code === effectiveBaseCurrency) return false;
      if (isTwdBase && c.code === 'TWD') return false;
      return true;
    });
    if (!isTwdBase && !list.some(c => c.code === 'TWD')) {
      list.push({ id: 'cur-twd-builtin', code: 'TWD', label: 'TWD' });
    }
    return list;
  }, [allAvailableCurrencies, effectiveBaseCurrency, isTwdBase]);

  const lineCurrencyOptions = useMemo(() => {
    const baseFirst: { id: string; code: string; label: string }[] = [];
    if (effectiveBaseCurrency) {
      const found = allAvailableCurrencies.find(c => c.code === effectiveBaseCurrency);
      baseFirst.push(
        found || {
          id: 'cur-base-custom',
          code: effectiveBaseCurrency,
          label: effectiveBaseCurrency,
        }
      );
    }
    for (const c of allAvailableCurrencies) {
      if (c.code !== effectiveBaseCurrency) {
        baseFirst.push(c);
      }
    }
    return baseFirst;
  }, [allAvailableCurrencies, effectiveBaseCurrency]);

  // Exchange rate sub-table inputs
  const [newRateCurrency, setNewRateCurrency] = useState('USD');
  const [newRateCurrencyCustom, setNewRateCurrencyCustom] = useState('');
  const [newRateSource, setNewRateSource] = useState<ExchangeRateSource>('BOT_SPOT_SELL');
  const [newRateDate, setNewRateDate] = useState(getLocalTodayIso());
  const [newRateValue, setNewRateValue] = useState('');
  const [newRateNote, setNewRateNote] = useState('');
  const [fetchingRate, setFetchingRate] = useState(false);
  const [requeryingId, setRequeryingId] = useState<string | null>(null);
  const [rateFetchStatus, setRateFetchStatus] = useState<{
    tone: 'info' | 'success' | 'warning';
    text: string;
  } | null>(null);

  // Expense line item sub-table inputs
  const [newCatId, setNewCatId] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newCurrency, setNewCurrency] = useState('TWD');
  const [newCurrencyCustom, setNewCurrencyCustom] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [quickFetchingLineRate, setQuickFetchingLineRate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const resolvedNewRateCurrency =
    newRateCurrency === CUSTOM_CURRENCY_ID
      ? newRateCurrencyCustom.trim().toUpperCase()
      : newRateCurrency.trim().toUpperCase();
  const resolvedNewLineCurrency =
    newCurrency === CUSTOM_CURRENCY_ID
      ? newCurrencyCustom.trim().toUpperCase()
      : newCurrency.trim().toUpperCase();

  const selectedTrip = useMemo(
    () =>
      availableTrips.find(t => t.id === selectedTripId) ||
      (initialTrip && initialTrip.id === selectedTripId ? initialTrip : undefined),
    [availableTrips, initialTrip, selectedTripId]
  );

  useEffect(() => {
    if (!open) return;
    const defTrip = existingClaim
      ? availableTrips.find(t => t.id === existingClaim.travelRequestId) || initialTrip
      : initialTrip || eligibleTrips[0];

    if (existingClaim) {
      const existingRates = existingClaim.exchangeRates || [];
      const savedBase = (existingClaim.baseCurrency || 'TWD').trim().toUpperCase();
      setBaseCurrencyMode(savedBase === 'TWD' ? 'TWD' : 'OTHER');
      setOtherBaseCurrency(savedBase === 'TWD' ? '' : savedBase);
      setSelectedTripId(existingClaim.travelRequestId);
      setExchangeRates(existingRates);
      setItems(applyExchangeRatesToItems(existingClaim.items || [], existingRates, savedBase));
      setStatus(existingClaim.status || 'DRAFT');
      setRemark(existingClaim.remark || '');
      setNewRateSource(savedBase === 'TWD' ? 'BOT_SPOT_SELL' : 'EXCHANGE_SLIP');
      setNewCurrency(savedBase);
    } else {
      setBaseCurrencyMode('TWD');
      setOtherBaseCurrency('');
      setSelectedTripId(defTrip?.id || '');
      setExchangeRates([]);
      setItems([]);
      setStatus('DRAFT');
      setRemark('');
      setNewRateSource('BOT_SPOT_SELL');
      setNewCurrency('TWD');
    }

    const advCurOpt = defTrip?.advanceCurrencyId
      ? currencies.find(c => c.id === defTrip.advanceCurrencyId)
      : undefined;
    const advCurCode = advCurOpt ? getCurrencyCode(advCurOpt) : '';
    const defaultForeign =
      (advCurCode && advCurCode !== 'TWD' ? advCurCode : '') ||
      (foreignCurrencies[0] ? getCurrencyCode(foreignCurrencies[0]) : 'USD');

    setNewRateCurrency(defaultForeign);
    setNewRateCurrencyCustom('');
    setNewRateDate(defTrip?.startDate || getLocalTodayIso());
    setNewRateValue('');
    setNewRateNote('');
    setRateFetchStatus(null);
    setFetchingRate(false);
    setRequeryingId(null);

    setNewCatId(expenseCategories[0]?.id || '');
    setNewAmount('');
    setNewCurrencyCustom('');
    setNewDesc('');
    setQuickFetchingLineRate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existingClaim, initialTrip]);

  const linkedCompany = useMemo(
    () => companies.find(c => c.id === selectedTrip?.companyId),
    [companies, selectedTrip]
  );
  const linkedOpp = useMemo(
    () => opportunities.find(o => o.id === selectedTrip?.opportunityId),
    [opportunities, selectedTrip]
  );

  const syncedItems = useMemo(
    () => applyExchangeRatesToItems(items, exchangeRates, effectiveBaseCurrency),
    [items, exchangeRates, effectiveBaseCurrency]
  );
  const totals = useMemo(() => computeExpenseTotalsByCurrency(syncedItems), [syncedItems]);
  const totalTwdAmount = useMemo(
    () => computeTotalTwdAmount(syncedItems, exchangeRates, effectiveBaseCurrency),
    [syncedItems, exchangeRates, effectiveBaseCurrency]
  );
  const missingRateCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const item of syncedItems) {
      const cur = (item.currency || effectiveBaseCurrency).trim().toUpperCase();
      if (cur !== effectiveBaseCurrency && typeof item.exchangeRate !== 'number') {
        set.add(cur);
      }
    }
    return Array.from(set);
  }, [syncedItems, effectiveBaseCurrency]);

  const hasForeignCurrency = useMemo(
    () =>
      syncedItems.some(
        it => (it.currency || effectiveBaseCurrency).trim().toUpperCase() !== effectiveBaseCurrency
      ),
    [syncedItems, effectiveBaseCurrency]
  );

  const activeNewLineRate = resolvedNewLineCurrency
    ? resolveExchangeRateForCurrency(
        resolvedNewLineCurrency,
        exchangeRates,
        effectiveBaseCurrency || 'TWD'
      )
    : null;
  const newLinePreviewTwd = useMemo(() => {
    const amt = Number(newAmount);
    if (!amt || amt <= 0 || activeNewLineRate === null) return null;
    return Math.round(amt * activeNewLineRate);
  }, [newAmount, activeNewLineRate]);

  const existingRateForFormCurrency = useMemo(
    () =>
      resolvedNewRateCurrency
        ? exchangeRates.find(
            r => r.currency.trim().toUpperCase() === resolvedNewRateCurrency
          )
        : undefined,
    [exchangeRates, resolvedNewRateCurrency]
  );

  const applyRateTableChange = (nextRates: ExpenseExchangeRate[], nextBase = effectiveBaseCurrency) => {
    setExchangeRates(nextRates);
    setItems(prev => applyExchangeRatesToItems(prev, nextRates, nextBase));
  };

  const handleBaseCurrencyModeChange = (nextMode: 'TWD' | 'OTHER') => {
    setBaseCurrencyMode(nextMode);
    setRateFetchStatus(null);
    const nextBase = nextMode === 'TWD' ? 'TWD' : otherBaseCurrency.trim().toUpperCase();
    if (nextMode === 'OTHER') {
      if (newRateSource === 'BOT_SPOT_SELL') {
        setNewRateSource('EXCHANGE_SLIP');
      }
      if (!otherBaseCurrency.trim()) {
        window.requestAnimationFrame(() => otherBaseInputRef.current?.focus());
      }
    } else if (nextMode === 'TWD' && newRateSource !== 'BOT_SPOT_SELL') {
      setNewRateSource('BOT_SPOT_SELL');
    }
    if (nextBase && resolvedNewRateCurrency === nextBase) {
      const fallback = nextBase === 'USD' ? 'TWD' : 'USD';
      setNewRateCurrency(fallback);
      setNewRateCurrencyCustom('');
    }
    applyRateTableChange(exchangeRates, nextBase || 'TWD');
  };

  const handleOtherBaseCurrencyChange = (raw: string) => {
    const cleaned = normalizeCurrencyCode(raw);
    setOtherBaseCurrency(cleaned);
    if (cleaned && resolvedNewRateCurrency === cleaned) {
      setNewRateCurrency(cleaned === 'USD' ? 'TWD' : 'USD');
      setNewRateCurrencyCustom('');
    }
    applyRateTableChange(exchangeRates, cleaned || 'TWD');
  };

  const upsertRateEntry = (entry: Omit<ExpenseExchangeRate, 'id'>) => {
    const cur = entry.currency.trim().toUpperCase();
    const existing = exchangeRates.find(r => r.currency.trim().toUpperCase() === cur);
    const nextRates = existing
      ? exchangeRates.map(r => (r.id === existing.id ? { ...r, ...entry, currency: cur } : r))
      : [...exchangeRates, { ...entry, id: generateId('fx'), currency: cur }];
    applyRateTableChange(nextRates);
  };

  const handleTripChange = (tripId: string) => {
    setSelectedTripId(tripId);
    const trip = availableTrips.find(t => t.id === tripId);
    if (trip?.startDate && !existingClaim) {
      setNewRateDate(trip.startDate);
      setRateFetchStatus(null);
    }
  };

  const handleLookupBotRate = async () => {
    const cur = resolvedNewRateCurrency;
    const targetDate = (newRateDate || selectedTrip?.startDate || getLocalTodayIso()).trim();
    if (!cur) {
      notify('請輸入外幣代碼（例如 USD / JPY / CHF）', 'warning');
      return;
    }
    if (cur === 'TWD') {
      notify('請選擇要查詢的外幣幣別', 'warning');
      return;
    }

    setFetchingRate(true);
    setRateFetchStatus({
      tone: 'info',
      text: `正在查詢台銀 ${targetDate} ${cur} 歷史即期賣出匯率...`,
    });
    try {
      const res = await fetchBotHistoricalSpotSellRate(cur, targetDate);
      if (res.ok) {
        setNewRateValue(String(res.rate));
        setNewRateDate(res.actualDate);
        setNewRateSource('BOT_SPOT_SELL');
        setNewRateNote(res.note);
        setRateFetchStatus({
          tone: 'success',
          text: `已查得 ${cur} = ${res.rate} TWD（${res.note}）`,
        });
      } else {
        setRateFetchStatus({
          tone: 'warning',
          text: res.error,
        });
      }
    } finally {
      setFetchingRate(false);
    }
  };

  const handleAddOrUpdateRate = () => {
    if (!isTwdBase && !effectiveBaseCurrency) {
      notify('請先輸入本地貨幣代碼（例如 CNY / THB / MYR）', 'warning');
      otherBaseInputRef.current?.focus();
      return;
    }
    const cur = resolvedNewRateCurrency;
    const rate = Number(newRateValue);
    if (!cur) {
      notify('請輸入外幣代碼（例如 USD / JPY / CHF）', 'warning');
      return;
    }
    if (cur === effectiveBaseCurrency) {
      notify(`請選擇外幣幣別（${effectiveBaseCurrency} 為本地基準幣，固定為 1）`, 'warning');
      return;
    }
    if (Number.isNaN(rate) || rate <= 0) {
      notify(`請輸入大於 0 的對 ${effectiveBaseCurrency} 匯率比值`, 'warning');
      return;
    }

    upsertRateEntry({
      currency: cur,
      rateToTwd: rate,
      source: isTwdBase ? newRateSource : newRateSource === 'BOT_SPOT_SELL' ? 'EXCHANGE_SLIP' : newRateSource,
      rateDate: newRateDate || selectedTrip?.startDate || getLocalTodayIso(),
      note: newRateNote.trim(),
    });

    notify(
      existingRateForFormCurrency
        ? `已更新 ${cur} 匯率為 ${rate}，並同步重算下方明細`
        : `已新增 ${cur} 匯率 ${rate} 至匯率子資料表`,
      'success'
    );
    setNewRateValue('');
    setNewRateNote('');
    setNewRateCurrencyCustom('');
    setRateFetchStatus(null);
  };

  const handleInlineRateEdit = (id: string, rawVal: string) => {
    const parsed = Number(rawVal);
    if (Number.isNaN(parsed) || parsed <= 0) return;
    const nextRates = exchangeRates.map(r => (r.id === id ? { ...r, rateToTwd: parsed } : r));
    applyRateTableChange(nextRates);
  };

  const handleRequeryRow = async (row: ExpenseExchangeRate) => {
    const targetDate = selectedTrip?.startDate || row.rateDate || getLocalTodayIso();
    setRequeryingId(row.id);
    try {
      const res = await fetchBotHistoricalSpotSellRate(row.currency, targetDate);
      if (res.ok) {
        const nextRates = exchangeRates.map(r =>
          r.id === row.id
            ? {
                ...r,
                rateToTwd: res.rate,
                source: 'BOT_SPOT_SELL' as ExchangeRateSource,
                rateDate: res.actualDate,
                note: res.note,
              }
            : r
        );
        applyRateTableChange(nextRates);
        notify(`已更新 ${row.currency} 為 ${res.rate}（${res.note}）`, 'success');
      } else {
        notify(res.error, 'warning');
      }
    } finally {
      setRequeryingId(null);
    }
  };

  const handleQuickFetchAndAddForLineCurrency = async () => {
    const cur = resolvedNewLineCurrency;
    const targetDate = selectedTrip?.startDate || newRateDate || getLocalTodayIso();
    if (!cur) {
      notify('請輸入外幣代碼（例如 USD / JPY / CHF）', 'warning');
      return;
    }
    if (cur === 'TWD') return;

    setQuickFetchingLineRate(true);
    try {
      const res = await fetchBotHistoricalSpotSellRate(cur, targetDate);
      if (res.ok) {
        upsertRateEntry({
          currency: cur,
          rateToTwd: res.rate,
          source: 'BOT_SPOT_SELL',
          rateDate: res.actualDate,
          note: res.note,
        });
        notify(`已自動帶入 ${cur} = ${res.rate} TWD（${res.note}）`, 'success');
      } else {
        const hasOption = rateCandidateCurrencies.some(c => c.code === cur);
        setNewRateCurrency(hasOption ? cur : CUSTOM_CURRENCY_ID);
        setNewRateCurrencyCustom(hasOption ? '' : cur);
        setNewRateDate(targetDate);
        setRateFetchStatus({ tone: 'warning', text: res.error });
        notify(res.error, 'warning');
      }
    } finally {
      setQuickFetchingLineRate(false);
    }
  };

  const handleAddLineItem = () => {
    const cat = expenseCategories.find(c => c.id === newCatId);
    const amt = Number(newAmount);
    if (!cat) {
      notify('請選擇費用項目', 'warning');
      return;
    }
    if (Number.isNaN(amt) || amt <= 0) {
      notify('請輸入大於 0 的報銷金額', 'warning');
      return;
    }
    if (newCurrency === CUSTOM_CURRENCY_ID && !newCurrencyCustom.trim()) {
      notify('請輸入外幣代碼（例如 CHF / PHP）', 'warning');
      return;
    }
    const cur = resolvedNewLineCurrency || effectiveBaseCurrency || 'TWD';
    const rate = resolveExchangeRateForCurrency(
      cur,
      exchangeRates,
      effectiveBaseCurrency || 'TWD'
    );
    const line: ExpenseLineItem = {
      id: generateId('expitem'),
      categoryId: cat.id,
      categoryLabel: cat.label,
      amount: amt,
      currency: cur,
      description: newDesc.trim(),
      ...(rate !== null ? { exchangeRate: rate, twdAmount: Math.round(amt * rate) } : {}),
    };
    setItems(prev => [...prev, line]);
    setNewAmount('');
    setNewDesc('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!selectedTrip) {
      notify('請先選擇要報銷的出差申請單號', 'warning');
      return;
    }
    if (!isTwdBase && !effectiveBaseCurrency) {
      notify('請先輸入本地貨幣代碼（例如 CNY / THB / MYR）', 'warning');
      otherBaseInputRef.current?.focus();
      return;
    }
    if (items.length === 0) {
      notify('請至少新增一筆費用明細項目至子資料表', 'warning');
      return;
    }

    const finalItems = applyExchangeRatesToItems(items, exchangeRates, effectiveBaseCurrency);
    const finalTotals = computeExpenseTotalsByCurrency(finalItems);
    const finalTwdTotal = computeTotalTwdAmount(finalItems, exchangeRates, effectiveBaseCurrency);

    setSubmitting(true);
    try {
      const claim: ExpenseClaim = {
        id: existingClaim?.id || generateId('claim'),
        travelRequestId: selectedTrip.id,
        tripNo: selectedTrip.tripNo,
        opportunityId: selectedTrip.opportunityId,
        activityId: selectedTrip.activityId,
        companyId: selectedTrip.companyId,
        userId: selectedTrip.userId,
        orgId: selectedTrip.orgId,
        employeeId: selectedTrip.employeeId,
        tripStartDateTime: `${selectedTrip.startDate} ${selectedTrip.startTime}`,
        tripEndDateTime: `${selectedTrip.endDate} ${selectedTrip.endTime}`,
        tripReason: selectedTrip.reason,
        budgetSerialNo: selectedTrip.budgetSerialNo,
        baseCurrency: effectiveBaseCurrency,
        exchangeRates,
        items: finalItems,
        totalsByCurrency: finalTotals,
        totalTwdAmount: finalTwdTotal,
        status,
        remark: remark.trim(),
        createdAt: existingClaim?.createdAt || getLocalTodayIso(),
        updatedAt: `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`,
      };
      const saved = await travelDb.saveExpenseClaim(claim);
      await onSaved(saved);
      onClose();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : '儲存費用報銷單失敗', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const botRefUrl = buildBotHistoryUrl(
    resolvedNewRateCurrency,
    newRateDate || selectedTrip?.startDate || getLocalTodayIso()
  );

  const buildCurrentReportData = (): ExpenseReportData | null => {
    if (!selectedTrip) return null;
    const baseCur = effectiveBaseCurrency || 'TWD';
    const finalItems = applyExchangeRatesToItems(items, exchangeRates, baseCur);
    const snapshotClaim: ExpenseClaim = {
      id: existingClaim?.id || 'draft-preview',
      travelRequestId: selectedTrip.id,
      tripNo: selectedTrip.tripNo,
      opportunityId: selectedTrip.opportunityId,
      activityId: selectedTrip.activityId,
      companyId: selectedTrip.companyId,
      userId: selectedTrip.userId,
      orgId: selectedTrip.orgId,
      employeeId: selectedTrip.employeeId,
      tripStartDateTime: `${selectedTrip.startDate} ${selectedTrip.startTime}`,
      tripEndDateTime: `${selectedTrip.endDate} ${selectedTrip.endTime}`,
      tripReason: selectedTrip.reason,
      budgetSerialNo: selectedTrip.budgetSerialNo,
      baseCurrency: baseCur,
      exchangeRates,
      items: finalItems,
      totalsByCurrency: computeExpenseTotalsByCurrency(finalItems),
      totalTwdAmount: computeTotalTwdAmount(finalItems, exchangeRates, baseCur),
      status,
      remark: remark.trim(),
      createdAt: existingClaim?.createdAt || getLocalTodayIso(),
      updatedAt: `${getLocalTodayIso()} ${new Date().toTimeString().slice(0, 5)}`,
    };
    const optionMap = new Map(options.map(o => [o.id, o]));
    const applicant =
      users.find(u => u.id === selectedTrip.userId) ||
      (currentUser?.id === selectedTrip.userId ? currentUser : undefined);
    const orgName = orgs.find(o => o.id === selectedTrip.orgId)?.name;
    return {
      claim: snapshotClaim,
      trip: selectedTrip,
      applicant,
      company: linkedCompany,
      opportunity: linkedOpp,
      orgName,
      resolvedLabels: {
        tripCategory: optionMap.get(selectedTrip.tripCategoryId)?.label,
        departure: resolveTravelLocationLabel(
          selectedTrip.departureLocationId,
          selectedTrip.departureLocationCustom,
          optionMap
        ),
        destination: resolveTravelLocationLabel(
          selectedTrip.destinationLocationId,
          selectedTrip.destinationLocationCustom,
          optionMap
        ),
      },
    };
  };

  const handleDownloadHtml = () => {
    const data = buildCurrentReportData();
    if (!data) return;
    downloadExpenseClaimHtml(data);
    notify('已下載費用報銷單 HTML 附件', 'success');
  };

  const handlePrintPdf = () => {
    const data = buildCurrentReportData();
    if (!data) return;
    const ok = printExpenseClaimPdf(data);
    if (!ok) {
      notify('瀏覽器封鎖了列印彈出視窗，請允許彈出視窗或改用下載 HTML 後列印', 'warning');
    }
  };

  const canExportReport = Boolean(selectedTrip && syncedItems.length > 0);

  return (
    <ModalDialog
      open={open}
      onClose={() => !submitting && onClose()}
      ariaLabelledBy={titleId}
      lightDismiss
      className="max-w-4xl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-800 dark:text-slate-100">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-xl ${theme.accentSoftBg} ${theme.accentText}`}>
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h1 id={titleId} className="text-base font-extrabold text-slate-800 dark:text-white">
                {existingClaim ? `編輯出差費用申請 (${existingClaim.tripNo})` : '新增出差費用報銷單'}
              </h1>
              <p className="text-[11px] text-slate-400">
                先建立幣別與本地貨幣匯率子資料表，系統將自動帶入下方費用報銷明細換算參考金額
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="關閉費用申請視窗"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Trip Selector */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
              選擇出差申請單號 *
            </label>
            <select
              value={selectedTripId}
              disabled={Boolean(initialTrip || existingClaim)}
              onChange={e => handleTripChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-semibold disabled:opacity-70"
            >
              {!selectedTrip && <option value="">請選擇已立單之出差單號...</option>}
              {(initialTrip && !eligibleTrips.some(t => t.id === initialTrip.id)
                ? [initialTrip, ...eligibleTrips]
                : eligibleTrips
              ).map(t => {
                const comp = companies.find(c => c.id === t.companyId);
                return (
                  <option key={t.id} value={t.id}>
                    {t.tripNo} ｜ {t.startDate} ~ {t.endDate} ｜ {comp?.name || ''} ｜ {t.reason}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Auto-populated Trip Context Strip */}
          {selectedTrip && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">出差起訖時間</span>
                <p className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-500" />
                  {selectedTrip.startDate} {selectedTrip.startTime} ~ {selectedTrip.endDate}{' '}
                  {selectedTrip.endTime}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">預算流水碼 / 工號</span>
                <p className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {selectedTrip.budgetSerialNo || '無'} ｜ 工號：{selectedTrip.employeeId}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase">出差原因與關聯商機</span>
                <p className="font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                  {selectedTrip.reason}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  客戶：{linkedCompany?.name || '內部／未指定'} ｜ 關聯案件：{linkedOpp?.title || selectedTrip?.opportunityTitle || '未知'}
                </p>
              </div>
            </div>
          )}

          {/* Exchange Rate Sub-table */}
          <div className="p-4 rounded-2xl border border-sky-200/80 dark:border-sky-900/60 bg-sky-50/40 dark:bg-sky-950/20 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-slate-800 dark:text-slate-100">
                  匯率換算子資料表（外幣 → 本地貨幣 {baseCurrencyLabel}）
                </h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {isTwdBase
                    ? '台灣廠區：依換匯水單計算並檢附水單，或自動查詢出差出發日台銀「即期賣出匯率」（遇假日取前一營業日）'
                    : '其它廠區本地貨幣：請依當地換匯水單或自訂匯率填寫與本地貨幣之比值'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => handleBaseCurrencyModeChange('TWD')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition ${
                      baseCurrencyMode === 'TWD'
                        ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    台灣廠區 (TWD)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaseCurrencyModeChange('OTHER')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition ${
                      baseCurrencyMode === 'OTHER'
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    其它本地貨幣
                  </button>
                </div>

                {baseCurrencyMode === 'OTHER' && (
                  <div className="flex items-center gap-1">
                    <input
                      ref={otherBaseInputRef}
                      type="text"
                      list="arm-local-currency-list"
                      value={otherBaseCurrency}
                      onChange={e => handleOtherBaseCurrencyChange(e.target.value)}
                      placeholder="例: CNY"
                      aria-label="本地貨幣代碼"
                      className="w-24 px-2 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 font-mono text-[11px] font-extrabold uppercase text-center placeholder:font-medium placeholder:text-slate-400"
                    />
                    <datalist id="arm-local-currency-list">
                      {LOCAL_CURRENCY_SUGGESTIONS.map(code => (
                        <option key={code} value={code} />
                      ))}
                    </datalist>
                  </div>
                )}

                {isTwdBase && (
                  <a
                    href={botRefUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 text-[11px] font-bold hover:bg-sky-50 dark:hover:bg-sky-950/60"
                  >
                    <ExternalLink className="w-3 h-3" />
                    台銀歷史匯率官網
                  </a>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  外幣幣別
                </label>
                <select
                  value={newRateCurrency}
                  onChange={e => {
                    setNewRateCurrency(e.target.value);
                    setRateFetchStatus(null);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                >
                  {rateCandidateCurrencies.map(cur => (
                    <option key={cur.id} value={cur.code}>
                      {cur.label}
                    </option>
                  ))}
                  <option value={CUSTOM_CURRENCY_ID}>＋ 其他（自行輸入）</option>
                </select>
                {newRateCurrency === CUSTOM_CURRENCY_ID && (
                  <input
                    type="text"
                    value={newRateCurrencyCustom}
                    onChange={e => {
                      setNewRateCurrencyCustom(normalizeCurrencyCode(e.target.value));
                      setRateFetchStatus(null);
                    }}
                    placeholder="例: CHF / PHP"
                    aria-label="自訂外幣代碼"
                    className="mt-1.5 w-full px-2.5 py-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 font-mono text-[11px] font-bold uppercase placeholder:font-normal placeholder:text-slate-400"
                  />
                )}
              </div>

              <div className={isTwdBase ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  匯率來源
                </label>
                <select
                  value={
                    isTwdBase
                      ? newRateSource
                      : newRateSource === 'BOT_SPOT_SELL'
                      ? 'EXCHANGE_SLIP'
                      : newRateSource
                  }
                  onChange={e => setNewRateSource(e.target.value as ExchangeRateSource)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {isTwdBase && <option value="BOT_SPOT_SELL">台銀即期賣出</option>}
                  <option value="EXCHANGE_SLIP">換匯水單</option>
                  <option value="MANUAL">自訂匯率</option>
                </select>
              </div>

              <div className={isTwdBase ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  {isTwdBase ? '基準日 (出發日)' : '換匯 / 基準日'}
                </label>
                <input
                  type="date"
                  value={newRateDate}
                  onChange={e => {
                    setNewRateDate(e.target.value);
                    setRateFetchStatus(null);
                  }}
                  className="w-full px-2 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                />
              </div>

              {isTwdBase && (
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    disabled={fetchingRate}
                    onClick={handleLookupBotRate}
                    className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold whitespace-nowrap"
                  >
                    {fetchingRate ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    查詢台銀
                  </button>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  對 {baseCurrencyLabel} 匯率
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.0001"
                  placeholder={isTwdBase ? '例：31.48' : '例：7.20'}
                  value={newRateValue}
                  onChange={e => setNewRateValue(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddOrUpdateRate}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white font-bold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {existingRateForFormCurrency ? '更新匯率' : '加入匯率'}
                </button>
              </div>

              <div className="sm:col-span-12">
                <input
                  type="text"
                  placeholder={
                    newRateSource === 'EXCHANGE_SLIP'
                      ? '水單備註（例：水單編號 / 換匯日期，提醒報銷時檢附水單）'
                      : '備註（例：匯率來源或人工覆核說明，選填）'
                  }
                  value={newRateNote}
                  onChange={e => setNewRateNote(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                />
              </div>
            </div>

            {rateFetchStatus && (
              <div
                className={`px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 ${
                  rateFetchStatus.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : rateFetchStatus.tone === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>{rateFetchStatus.text}</span>
              </div>
            )}

            {/* Exchange Rate Sub-table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase">
                    <th className="px-3 py-2">幣別</th>
                    <th className="px-3 py-2">對 {baseCurrencyLabel} 匯率 (1 外幣 = ? {baseCurrencyLabel})</th>
                    <th className="px-3 py-2">來源</th>
                    <th className="px-3 py-2">牌告 / 換匯日</th>
                    <th className="px-3 py-2">水單 / 備註</th>
                    <th className="px-3 py-2 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                  <tr className="bg-slate-50/40 dark:bg-slate-900/60 text-slate-500">
                    <td className="px-3 py-2 font-mono font-bold">{baseCurrencyLabel}</td>
                    <td className="px-3 py-2 font-mono">1.0000</td>
                    <td className="px-3 py-2">本地基準幣（固定）</td>
                    <td className="px-3 py-2 font-mono">—</td>
                    <td className="px-3 py-2">基準幣別</td>
                    <td className="px-3 py-2 text-right">—</td>
                  </tr>
                  {exchangeRates.map(row => {
                    const srcMeta = EXCHANGE_RATE_SOURCE_META[row.source] || EXCHANGE_RATE_SOURCE_META.MANUAL;
                    const rowBotUrl = buildBotHistoryUrl(row.currency, row.rateDate || selectedTrip?.startDate);
                    return (
                      <tr key={row.id}>
                        <td className="px-3 py-2 font-mono font-extrabold text-slate-800 dark:text-slate-100">
                          {row.currency}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            aria-label={`${row.currency} 對 ${effectiveBaseCurrency} 匯率`}
                            value={row.rateToTwd}
                            onChange={e => handleInlineRateEdit(row.id, e.target.value)}
                            className="w-28 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono font-bold"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${srcMeta.badgeClass}`}>
                            {srcMeta.shortLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">{row.rateDate || '—'}</td>
                        <td className="px-3 py-2 text-slate-500 max-w-[200px] truncate" title={row.note}>
                          {row.note || '—'}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {isTwdBase && (
                            <>
                              <button
                                type="button"
                                disabled={requeryingId === row.id}
                                onClick={() => handleRequeryRow(row)}
                                title="依出發日重查台銀即期賣出匯率"
                                className="p-1 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded-lg mr-1 disabled:opacity-50"
                              >
                                {requeryingId === row.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <a
                                href={rowBotUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="開啟台銀官網核對"
                                className="inline-flex p-1 text-slate-400 hover:text-sky-600 rounded-lg mr-1"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              applyRateTableChange(exchangeRates.filter(r => r.id !== row.id))
                            }
                            aria-label={`刪除 ${row.currency} 匯率`}
                            className="p-1 text-slate-400 hover:text-rose-500 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expense Sub-table Add Bar */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-extrabold text-slate-700 dark:text-slate-200">
                費用報銷明細子資料表（自動帶入上方匯率換算 {baseCurrencyLabel}）
              </h3>
              <div className="text-right">
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 block">
                  原幣合計：{formatTotalsByCurrency(totals)}
                </span>
                {(hasForeignCurrency || totalTwdAmount > 0) && (
                  <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                    折合 {baseCurrencyLabel} 預估：{formatLocalCurrencyAmount(totalTwdAmount, effectiveBaseCurrency || 'TWD')}
                    <span className="text-[10px] font-normal text-slate-400 ml-1">
                      （以財務最終核算為準）
                    </span>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">費用項目 *</label>
                <select
                  value={newCatId}
                  onChange={e => setNewCatId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {expenseCategories.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">幣別 *</label>
                <select
                  value={newCurrency}
                  onChange={e => setNewCurrency(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                >
                  {lineCurrencyOptions.map(cur => (
                    <option key={cur.id} value={cur.code}>
                      {cur.label}
                    </option>
                  ))}
                  <option value={CUSTOM_CURRENCY_ID}>＋ 其他（自行輸入）</option>
                </select>
                {newCurrency === CUSTOM_CURRENCY_ID && (
                  <input
                    type="text"
                    value={newCurrencyCustom}
                    onChange={e => setNewCurrencyCustom(normalizeCurrencyCode(e.target.value))}
                    placeholder="例: CHF / PHP"
                    aria-label="自訂報銷幣別代碼"
                    className="mt-1.5 w-full px-2.5 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 font-mono text-[11px] font-bold uppercase placeholder:font-normal placeholder:text-slate-400"
                  />
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">金額 *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={newAmount}
                  onChange={e => setNewAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold text-slate-400 mb-1">說明 / 憑證備註</label>
                <input
                  type="text"
                  placeholder="例如：高鐵來回車票"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> 新增明細
                </button>
              </div>
            </div>

            {resolvedNewLineCurrency && resolvedNewLineCurrency !== effectiveBaseCurrency && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 text-[11px]">
                {activeNewLineRate !== null ? (
                  <span className="text-slate-600 dark:text-slate-300">
                    套用匯率：<span className="font-mono font-bold">{activeNewLineRate}</span>
                    {newLinePreviewTwd !== null && (
                      <span className="ml-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        → 預估 {formatLocalCurrencyAmount(newLinePreviewTwd, effectiveBaseCurrency || 'TWD')}
                      </span>
                    )}
                  </span>
                ) : (
                  <>
                    <span className="text-amber-700 dark:text-amber-300 font-semibold">
                      {isTwdBase
                        ? `上方匯率子表尚未設定 ${resolvedNewLineCurrency}，新增後將先標記「待補匯率」`
                        : `請先於上方匯率子表新增 ${resolvedNewLineCurrency} 對 ${baseCurrencyLabel} 之水單／自訂匯率`}
                    </span>
                    {isTwdBase && (
                      <button
                        type="button"
                        disabled={quickFetchingLineRate}
                        onClick={handleQuickFetchAndAddForLineCurrency}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold disabled:opacity-60"
                      >
                        {quickFetchingLineRate ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        查台銀並加入 {resolvedNewLineCurrency}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {missingRateCurrencies.length > 0 && (
              <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>
                  尚有幣別未設定對 {baseCurrencyLabel} 匯率：{missingRateCurrencies.join('、')}，補上匯率後下方折合金額將自動重算。
                </span>
              </div>
            )}

            {/* Sub-table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase">
                    <th className="px-3 py-2">費用項目</th>
                    <th className="px-3 py-2">幣別</th>
                    <th className="px-3 py-2 text-right">原幣金額</th>
                    <th className="px-3 py-2 text-right">適用匯率</th>
                    <th className="px-3 py-2 text-right">折合 {baseCurrencyLabel}</th>
                    <th className="px-3 py-2">說明</th>
                    <th className="px-3 py-2 text-right">刪除</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {syncedItems.length > 0 ? (
                    syncedItems.map(it => {
                      const hasRate = typeof it.exchangeRate === 'number';
                      return (
                        <tr key={it.id}>
                          <td className="px-3 py-2.5 font-bold">{it.categoryLabel}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-500">{it.currency}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-extrabold">
                            {it.amount.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-500">
                            {hasRate ? (
                              it.exchangeRate
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                待補匯率
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                            {typeof it.twdAmount === 'number'
                              ? formatLocalCurrencyAmount(it.twdAmount, effectiveBaseCurrency)
                              : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-500">{it.description || '—'}</td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setItems(prev => prev.filter(p => p.id !== it.id))}
                              aria-label={`刪除費用明細 ${it.categoryLabel}`}
                              className="p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-slate-400 italic">
                        尚未新增明細，請於上方選擇費用項目並輸入金額後點擊「新增明細」。
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Claim Status & Remark */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                報銷作業狀態
              </label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as ExpenseClaimStatus)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="DRAFT">草稿 (填寫中)</option>
                <option value="SUBMITTED">已送公司報銷系統</option>
                <option value="REIMBURSED">已完成核銷</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                報銷備註 / 單據貼附註記
              </label>
              <input
                type="text"
                placeholder="例如：ERP／財務報銷單號、換匯水單或 A4 單據送交日期"
                value={remark}
                onChange={e => setRemark(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canExportReport}
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> 下載 HTML
              </button>
              <button
                type="button"
                disabled={!canExportReport}
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-950/60 font-bold text-teal-700 dark:text-teal-300 disabled:opacity-40"
              >
                <Printer className="w-3.5 h-3.5" /> 列印 / 另存 PDF
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold text-slate-600 dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedTrip}
                className={`px-5 py-2 rounded-xl font-bold disabled:opacity-50 ${theme.primaryBtn}`}
              >
                {submitting ? '儲存中...' : '儲存報銷單'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
};
