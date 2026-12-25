// Unified USD Currency Formatting Utilities for ARM

export const formatUsd = (value: number): string => {
  const num = Number.isFinite(value) ? Math.round(value) : 0;
  return `US$${num.toLocaleString('en-US')}`;
};

export const formatCompactUsd = (value: number): string => {
  const num = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}US$${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}US$${k >= 100 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '')}K`;
  }
  return `${sign}US$${Math.round(abs).toLocaleString('en-US')}`;
};
