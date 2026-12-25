import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Edit3, GripVertical, Plus, Trash2, X } from 'lucide-react';
import { useFeedback } from '../../context/FeedbackContext';
import { useLayout } from '../../context/LayoutContext';
import { generateId } from '../../services/db';
import { travelDb } from './travelDb';
import {
  TRAVEL_OPTION_GROUP_META,
  type TravelOptionGroup,
  type TravelOptionItem,
} from './types';

const GROUP_ORDER: TravelOptionGroup[] = [
  'tripCategory',
  'advanceCurrency',
  'location',
  'expenseCategory',
];

export interface TravelOptionsSettingsPanelProps {
  activeGroup?: TravelOptionGroup;
  onActiveGroupChange?: (group: TravelOptionGroup) => void;
}

export const TravelOptionsSettingsPanel: React.FC<TravelOptionsSettingsPanelProps> = ({
  activeGroup: controlledGroup,
  onActiveGroupChange,
}) => {
  const { bumpDataVersion, theme } = useLayout();
  const { notify, confirm } = useFeedback();

  const [options, setOptions] = useState<TravelOptionItem[]>([]);
  const [internalGroup, setInternalGroup] = useState<TravelOptionGroup>('tripCategory');
  const activeGroup = controlledGroup ?? internalGroup;
  const setActiveGroup = (next: TravelOptionGroup) => {
    if (onActiveGroupChange) onActiveGroupChange(next);
    else setInternalGroup(next);
  };

  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editLabel, setEditLabel] = useState('');

  // Drag & drop reorder states
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const loadOptions = async () => {
    const res = await travelDb.getTravelOptions();
    setOptions(res);
  };

  useEffect(() => {
    loadOptions();
  }, []);

  const groupItems = options
    .filter(o => o.group === activeGroup)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const meta = TRAVEL_OPTION_GROUP_META[activeGroup];

  const applyGroupReorder = async (nextGroupOrder: TravelOptionItem[]) => {
    const prevOptions = options;
    const reindexed = nextGroupOrder.map((item, idx) => ({
      ...item,
      sortOrder: idx + 1,
    }));
    const reindexedById = new Map(reindexed.map(item => [item.id, item]));
    const optimisticAll = options
      .map(o => reindexedById.get(o.id) || o)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    setOptions(optimisticAll);
    setSavingOrder(true);
    try {
      await travelDb.saveTravelOptionsOrder(reindexed);
      bumpDataVersion();
      notify('已更新顯示順序', 'success');
    } catch (err: unknown) {
      setOptions(prevOptions);
      notify(err instanceof Error ? err.message : '更新順序失敗，已還原', 'error');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleMoveByOffset = async (index: number, delta: -1 | 1) => {
    if (savingOrder || editingId) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= groupItems.length) return;
    const nextOrder = [...groupItems];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);
    await applyGroupReorder(nextOrder);
  };

  const handleRowDragStart = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
    if (editingId || savingOrder) {
      e.preventDefault();
      return;
    }
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleRowDragOver = (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverId !== targetId) {
      setDragOverId(targetId);
    }
  };

  const handleRowDrop = async (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('text/plain') || draggedId;
    setDraggedId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId || editingId || savingOrder) return;

    const fromIndex = groupItems.findIndex(item => item.id === sourceId);
    const toIndex = groupItems.findIndex(item => item.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;

    const nextOrder = [...groupItems];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    await applyGroupReorder(nextOrder);
  };

  const handleRowDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) {
      notify('請輸入選項顯示內容', 'warning');
      return;
    }
    const maxSort = groupItems.reduce((m, it) => Math.max(m, it.sortOrder || 0), 0);
    const item: TravelOptionItem = {
      id: generateId('topt'),
      group: activeGroup,
      code: newCode.trim(),
      label: newLabel.trim(),
      sortOrder: maxSort + 1,
      isActive: true,
    };
    await travelDb.saveTravelOption(item);
    setNewCode('');
    setNewLabel('');
    await loadOptions();
    bumpDataVersion();
    notify('已新增選單項目', 'success');
  };

  const handleSaveEdit = async (item: TravelOptionItem) => {
    if (!editLabel.trim()) {
      notify('內容名稱不可為空', 'warning');
      return;
    }
    await travelDb.saveTravelOption({
      ...item,
      code: editCode.trim(),
      label: editLabel.trim(),
    });
    setEditingId(null);
    await loadOptions();
    bumpDataVersion();
    notify('已更新選單項目', 'success');
  };

  const handleToggleActive = async (item: TravelOptionItem) => {
    await travelDb.saveTravelOption({
      ...item,
      isActive: !item.isActive,
    });
    await loadOptions();
    bumpDataVersion();
  };

  const handleDelete = async (item: TravelOptionItem) => {
    const ok = await confirm({
      title: `確定刪除選單項目「${item.label}」？`,
      message: '刪除後舊出差單仍可保留資料，但下拉選單將不再提供此選項（建議可先停用即可）。',
      confirmLabel: '確認刪除',
      tone: 'danger',
    });
    if (!ok) return;
    await travelDb.deleteTravelOption(item.id);
    await loadOptions();
    bumpDataVersion();
    notify('已刪除選單項目', 'success');
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-slate-400">
          維護出差與報銷模組共用之 4 組欄位選單；各項目皆預留「系統代碼 (ID)」，方便未來對接公司內部系統。
        </p>
      </div>

      {/* Group Selector Pills */}
      <div className="flex flex-wrap gap-2">
        {GROUP_ORDER.map(g => {
          const count = options.filter(o => o.group === g && o.isActive).length;
          const selected = activeGroup === g;
          return (
            <button
              key={g}
              type="button"
              onClick={() => {
                setActiveGroup(g);
                setEditingId(null);
                setDraggedId(null);
                setDragOverId(null);
              }}
              className={`px-3.5 py-2 rounded-xl border font-bold transition ${
                selected
                  ? `${theme.activeNav}`
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              {TRAVEL_OPTION_GROUP_META[g].title} ({count})
            </button>
          );
        })}
      </div>

      {/* Active Group Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">{meta.title}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">{meta.subtitle}</p>
          </div>
          <span className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold">
            {savingOrder ? '儲存順序中...' : '可拖曳左側把手或點擊上下箭頭自訂下拉選單顯示順序'}
          </span>
        </div>

        {/* Add Form */}
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            placeholder={meta.codePlaceholder}
            value={newCode}
            onChange={e => setNewCode(e.target.value)}
            className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
          />
          <input
            type="text"
            required
            placeholder={meta.labelPlaceholder}
            value={newLabel}
            onChange={e => setNewLabel(e.target.value)}
            className="sm:col-span-6 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <button
            type="submit"
            className={`sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl font-bold ${theme.primaryBtn}`}
          >
            <Plus className="w-3.5 h-3.5" /> 新增
          </button>
        </form>

        {/* Options Table */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-400 uppercase">
                <th className="px-3 py-2.5 w-28">順序</th>
                <th className="px-4 py-2.5">對接 ID / 系統代碼</th>
                <th className="px-4 py-2.5">顯示內容</th>
                <th className="px-4 py-2.5">狀態</th>
                <th className="px-4 py-2.5 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {groupItems.map((item, idx) => {
                const isEditing = editingId === item.id;
                const isDragged = draggedId === item.id;
                const isDragOver = dragOverId === item.id && draggedId !== item.id;
                const canReorder = !editingId && !savingOrder;

                return (
                  <tr
                    key={item.id}
                    draggable={canReorder}
                    onDragStart={e => handleRowDragStart(e, item.id)}
                    onDragOver={e => handleRowDragOver(e, item.id)}
                    onDragLeave={() => {
                      if (dragOverId === item.id) setDragOverId(null);
                    }}
                    onDrop={e => handleRowDrop(e, item.id)}
                    onDragEnd={handleRowDragEnd}
                    className={`transition-colors ${
                      isDragOver
                        ? 'bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-inset ring-sky-400'
                        : isDragged
                        ? 'opacity-50 bg-slate-100 dark:bg-slate-800/60'
                        : 'hover:bg-slate-50/40 dark:hover:bg-slate-800/20'
                    }`}
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center text-slate-400 ${
                            canReorder ? 'cursor-grab active:cursor-grabbing hover:text-slate-600 dark:hover:text-slate-200' : 'opacity-40 cursor-not-allowed'
                          }`}
                          title={canReorder ? '拖曳調整順序' : undefined}
                        >
                          <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-500 w-5 text-center">
                          {idx + 1}
                        </span>
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={!canReorder || idx === 0}
                            onClick={() => handleMoveByOffset(idx, -1)}
                            aria-label={`上移 ${item.label}`}
                            title="上移"
                            className="p-0.5 rounded text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                          >
                            <ArrowUp className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={!canReorder || idx === groupItems.length - 1}
                            onClick={() => handleMoveByOffset(idx, 1)}
                            aria-label={`下移 ${item.label}`}
                            title="下移"
                            className="p-0.5 rounded text-slate-400 hover:text-sky-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:pointer-events-none"
                          >
                            <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editCode}
                          onChange={e => setEditCode(e.target.value)}
                          placeholder="系統代碼 (選填)"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      ) : (
                        item.code || '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-800 dark:text-slate-100">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editLabel}
                          onChange={e => setEditLabel(e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      ) : (
                        item.label
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.isActive
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {item.isActive ? '啟用中' : '已停用'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(item)}
                              aria-label="確認儲存"
                              className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="取消編輯"
                              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditCode(item.code || '');
                                setEditLabel(item.label);
                              }}
                              aria-label={`編輯 ${item.label}`}
                              className="p-1 rounded-lg text-slate-400 hover:text-sky-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              aria-label={`刪除 ${item.label}`}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
