import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search, UserPlus, X } from 'lucide-react';
import type { Organization, User } from '../services/db';

export interface ApproverPickerProps {
  eligibleApprovers: User[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  orgs?: Organization[];
  defaultIds?: string[];
  placeholder?: string;
  emptyPoolText?: string;
  emptyEligibleText?: string;
  listboxLabel?: string;
  removeLabelPrefix?: string;
  searchNotFoundLabel?: string;
  allSelectedLabel?: string;
}

export const ApproverPicker: React.FC<ApproverPickerProps> = ({
  eligibleApprovers,
  selectedIds,
  onChange,
  orgs = [],
  defaultIds,
  placeholder = '輸入主管姓名或工號搜尋加入...',
  emptyPoolText = '尚未選擇任何主管，請從上方搜尋加入',
  emptyEligibleText = '(系統尚無其他具簽核權之主管帳號)',
  listboxLabel = '可選擇之簽核主管清單',
  removeLabelPrefix = '移除簽核主管',
  searchNotFoundLabel = '找不到符合「{query}」的未加入主管',
  allSelectedLabel = '所有可簽核主管皆已加入',
}) => {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;
  const getOptionId = (index: number) => `${reactId}-opt-${index}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const orgNameMap = useMemo(() => new Map(orgs.map(o => [o.id, o.name])), [orgs]);
  const userById = useMemo(
    () => new Map(eligibleApprovers.map(u => [u.id, u])),
    [eligibleApprovers]
  );

  const selectedUsers = useMemo(
    () =>
      selectedIds
        .map(id => userById.get(id))
        .filter((u): u is User => Boolean(u)),
    [selectedIds, userById]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const availableOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const tokens = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
    const list = eligibleApprovers.filter(u => {
      if (selectedSet.has(u.id)) return false;
      if (tokens.length === 0) return true;
      const orgName = u.orgId ? orgNameMap.get(u.orgId) || '' : '';
      const haystack = `${u.name} ${u.employeeId || ''} ${u.email || ''} ${orgName}`.toLowerCase();
      return tokens.every(tok => haystack.includes(tok));
    });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }, [eligibleApprovers, selectedSet, query, orgNameMap]);

  const differsFromDefault = useMemo(() => {
    if (!defaultIds || defaultIds.length === 0) return false;
    const validDefault = defaultIds.filter(id => userById.has(id));
    if (validDefault.length === 0) return false;
    if (validDefault.length !== selectedIds.length) return true;
    const s = new Set(selectedIds);
    return validDefault.some(id => !s.has(id));
  }, [defaultIds, selectedIds, userById]);

  useEffect(() => {
    if (!isOpen) return;
    if (activeIndex >= availableOptions.length) {
      setActiveIndex(Math.max(0, availableOptions.length - 1));
    }
  }, [isOpen, availableOptions.length, activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const addApprover = (userId: string) => {
    if (selectedSet.has(userId)) return;
    onChange([...selectedIds, userId]);
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const removeApprover = (userId: string) => {
    onChange(selectedIds.filter(id => id !== userId));
  };

  const restoreDefaults = () => {
    if (!defaultIds) return;
    const valid = Array.from(new Set(defaultIds.filter(id => userById.has(id))));
    onChange(valid);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (availableOptions.length === 0) return;
      setActiveIndex(prev => (prev + 1) % availableOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (availableOptions.length === 0) return;
      setActiveIndex(prev => (prev - 1 + availableOptions.length) % availableOptions.length);
    } else if (e.key === 'Enter') {
      if (!isOpen) return;
      e.preventDefault();
      const target = availableOptions[activeIndex];
      if (target) addApprover(target.id);
    } else if (e.key === 'Escape') {
      if (!isOpen) return;
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    }
  };

  if (eligibleApprovers.length === 0) {
    return (
      <span className="text-[11px] text-slate-400 italic">
        {emptyEligibleText}
      </span>
    );
  }

  return (
    <div className="space-y-2">
      {/* Search combobox */}
      <div ref={containerRef} className="relative">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-violet-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-activedescendant={
              isOpen && availableOptions[activeIndex] ? getOptionId(activeIndex) : undefined
            }
            placeholder={placeholder}
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={e => {
              setQuery(e.target.value);
              setActiveIndex(0);
              if (!isOpen) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-violet-200 dark:border-violet-800/70 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />
        </div>

        {isOpen && (
          <div
            id={listboxId}
            role="listbox"
            aria-label={listboxLabel}
            className="absolute z-50 left-0 right-0 mt-1.5 max-h-52 overflow-y-auto rounded-2xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 shadow-xl py-1"
          >
            {availableOptions.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11px] text-slate-400">
                {query.trim()
                  ? searchNotFoundLabel.replace('{query}', query.trim())
                  : allSelectedLabel}
              </div>
            ) : (
              availableOptions.map((u, idx) => {
                const isActive = idx === activeIndex;
                const orgName = u.orgId ? orgNameMap.get(u.orgId) : '';
                return (
                  <button
                    key={u.id}
                    ref={el => {
                      optionRefs.current[idx] = el;
                    }}
                    id={getOptionId(idx)}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => addApprover(u.id)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-800 dark:text-violet-200'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <UserPlus className="w-3.5 h-3.5 text-violet-500 flex-shrink-0" aria-hidden="true" />
                      <span className="font-semibold truncate">{u.name}</span>
                    </span>
                    {orgName && (
                      <span className="text-[10px] text-slate-400 dark:text-slate-500 flex-shrink-0 truncate max-w-[120px]">
                        {orgName}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Selected approvers pool */}
      <div className="p-2.5 rounded-xl border border-dashed border-violet-200/90 dark:border-violet-800/60 bg-violet-50/40 dark:bg-violet-950/20 min-h-[42px]">
        {selectedUsers.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400 italic">{emptyPoolText}</span>
            {differsFromDefault && (
              <button
                type="button"
                onClick={restoreDefaults}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-600 dark:text-violet-400 hover:underline"
              >
                <RotateCcw className="w-3 h-3" /> 還原預設
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedUsers.map(u => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-bold shadow-xs"
              >
                <span>{u.name}</span>
                <button
                  type="button"
                  onClick={() => removeApprover(u.id)}
                  aria-label={`${removeLabelPrefix} ${u.name}`}
                  className="p-0.5 rounded hover:bg-violet-500/80 transition-colors"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            ))}
            {differsFromDefault && (
              <button
                type="button"
                onClick={restoreDefaults}
                className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold text-violet-600 dark:text-violet-400 hover:bg-violet-100/70 dark:hover:bg-violet-900/40"
              >
                <RotateCcw className="w-3 h-3" /> 還原預設
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
