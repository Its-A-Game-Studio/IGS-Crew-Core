import { useMemo, useState } from 'react';
import { Columns3, LayoutGrid, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  MODEL_CATEGORIES,
  MODEL_STATUSES,
  type ModelCategory,
  type ModelPriority,
  type ModelStatus,
  type ModelTask,
} from '../types/models';
import { SafeImage } from './SafeImage';
import { formatShortDate } from '../lib/studioUtils';

interface ProductionBoardProps {
  mode: 'all' | 'my-tasks';
  onSelectModel: (modelId: string) => void;
  onOpenNewModel: () => void;
}

const STATUS_STYLE: Record<ModelStatus, { label: string; textClass: string; markerClass: string }> = {
  Available: {
    label: 'Available',
    textClass: 'text-[#171717] dark:text-[#F5C542] font-semibold',
    markerClass: 'bg-[#F5C542]',
  },
  'In Progress': {
    label: 'In Progress',
    textClass: 'text-[#171717] dark:text-[#F5F5F0]',
    markerClass: 'bg-[#171717] dark:bg-[#F5F5F0]',
  },
  'Under Review': {
    label: 'Under Review',
    textClass: 'text-amber-800 dark:text-amber-400',
    markerClass: 'bg-amber-600 dark:bg-amber-400',
  },
  'Revision Requested': {
    label: 'Revision Requested',
    textClass: 'text-red-700 dark:text-red-400',
    markerClass: 'bg-red-600 dark:bg-red-400',
  },
  Completed: {
    label: 'Completed',
    textClass: 'text-emerald-800 dark:text-emerald-400',
    markerClass: 'bg-emerald-700 dark:bg-emerald-400',
  },
};

const PRIORITY_TEXT: Record<ModelPriority, string> = {
  Low: 'text-neutral-500 dark:text-neutral-400',
  Medium: 'text-neutral-700 dark:text-neutral-300',
  High: 'text-[#171717] dark:text-[#F5F5F0] font-semibold',
  Urgent: 'text-red-700 dark:text-red-400 font-semibold',
};

export function ProductionBoard({
  mode,
  onSelectModel,
  onOpenNewModel,
}: ProductionBoardProps) {
  const {
    currentMember,
    models,
    missingIndianCount,
    addIndianPack,
    legacyNonIndianCount,
    clearLegacyNonIndianModels,
  } = useWorkspace();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ModelCategory | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<ModelStatus | 'All'>('All');
  const [viewMode, setViewMode] = useState<'grid' | 'kanban'>('grid');
  const [addingIndian, setAddingIndian] = useState(false);
  const [removingLegacy, setRemovingLegacy] = useState(false);

  const isManagerOrOwner =
    currentMember?.role === 'owner' || currentMember?.role === 'manager';

  const baseModels = useMemo(() => {
    if (mode === 'my-tasks' && currentMember) {
      return models.filter((m) => m.assignedTo === currentMember.uid);
    }
    return models;
  }, [models, mode, currentMember]);

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseModels.filter((m) => {
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.assignedToName.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [baseModels, categoryFilter, statusFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: baseModels.length };
    for (const s of MODEL_STATUSES) counts[s] = 0;
    for (const m of baseModels) {
      counts[m.status] = (counts[m.status] || 0) + 1;
    }
    return counts;
  }, [baseModels]);

  const handleAddIndianPack = async () => {
    setAddingIndian(true);
    try {
      await addIndianPack();
    } finally {
      setAddingIndian(false);
    }
  };

  const handleRemoveLegacy = async () => {
    setRemovingLegacy(true);
    try {
      await clearLegacyNonIndianModels();
    } finally {
      setRemovingLegacy(false);
    }
  };

  return (
    <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 md:py-10">
      {/* Page Heading Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div>
          <h1 className="font-hand text-4xl sm:text-[42px] leading-none font-semibold text-[#171717] dark:text-[#F5F5F0]">
            {mode === 'my-tasks' ? 'My Tasks' : 'Production Board'}
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            {mode === 'my-tasks'
              ? 'Models currently assigned to you for active modeling, revisions, or review.'
              : 'Shared 3D asset queue. Open any card to inspect reference sheets, instructions, and live WIP updates.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-ui text-xs text-neutral-600 dark:text-neutral-400 shrink-0">
          {isManagerOrOwner && legacyNonIndianCount > 0 && mode === 'all' && (
            <button
              type="button"
              disabled={removingLegacy}
              onClick={() => void handleRemoveLegacy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#1A1A18] border border-red-700 dark:border-red-400 text-red-700 dark:text-red-400 text-xs font-ui font-medium hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {removingLegacy
                ? 'Removing...'
                : `Remove Non-Indian Models (${legacyNonIndianCount})`}
            </button>
          )}
          {isManagerOrOwner && missingIndianCount > 0 && mode === 'all' && baseModels.length > 0 && (
            <button
              type="button"
              disabled={addingIndian}
              onClick={() => void handleAddIndianPack()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F5C542] text-[#171717] text-xs font-ui font-semibold hover:bg-[#eab82f] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {addingIndian
                ? 'Adding Indian 3D Models...'
                : `Add Indian 3D Models (${missingIndianCount})`}
            </button>
          )}
          <span className="tabular-nums">
            <strong className="text-[#171717] dark:text-[#F5F5F0] font-semibold">
              {filteredModels.length}
            </strong>{' '}
            {filteredModels.length === 1 ? 'model' : 'models'}
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            /
          </span>
          <span className="tabular-nums">
            <strong className="text-[#171717] dark:text-[#F5F5F0] font-semibold">
              {statusCounts['Available'] || 0}
            </strong>{' '}
            available
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            /
          </span>
          <span className="tabular-nums">
            <strong className="text-[#171717] dark:text-[#F5F5F0] font-semibold">
              {statusCounts['Under Review'] || 0}
            </strong>{' '}
            in review
          </span>
        </div>
      </div>

      {/* Filter & View Controls Toolbar */}
      <div className="py-5 flex flex-col gap-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search + Category */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 max-w-2xl">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search model, category, or artist..."
                aria-label="Search models"
                className="w-full pl-10 pr-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0] placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ModelCategory | 'All')}
              aria-label="Filter by category"
              className="px-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-xs font-ui text-[#171717] dark:text-[#F5F5F0] min-w-[165px] cursor-pointer"
            >
              <option value="All">All Categories</option>
              {MODEL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Grid / Kanban View Toggle */}
          <div
            role="group"
            aria-label="Board view layout"
            className="inline-flex items-center border border-[#E5E5E5] dark:border-[#2D2D2A] bg-white dark:bg-[#1A1A18] self-start lg:self-auto shrink-0"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-ui whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#171717] text-white dark:bg-[#F5F5F0] dark:text-[#171717] font-medium'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-ui whitespace-nowrap shrink-0 transition-colors border-l border-[#E5E5E5] dark:border-[#2D2D2A] cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-[#171717] text-white dark:bg-[#F5F5F0] dark:text-[#171717] font-medium'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Kanban View
            </button>
          </div>
        </div>

        {/* Status Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(['All', ...MODEL_STATUSES] as const).map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-ui whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#171717] text-white border-[#171717] dark:bg-[#F5F5F0] dark:text-[#171717] dark:border-[#F5F5F0] font-medium'
                    : 'bg-white dark:bg-[#1A1A18] text-neutral-600 dark:text-neutral-300 border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542] hover:text-[#171717] dark:hover:text-[#F5F5F0]'
                }`}
              >
                {status}{' '}
                <span
                  className={`tabular-nums ml-1 ${
                    active
                      ? 'text-[#F5C542] dark:text-neutral-600'
                      : 'text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  {statusCounts[status] || 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredModels.length === 0 ? (
        <div className="mt-10 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-10 md:p-14 text-center max-w-2xl mx-auto">
          <h2 className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-2">
            {baseModels.length === 0
              ? mode === 'my-tasks'
                ? 'No models assigned yet'
                : 'Your production board is clear'
              : 'No models match these filters'}
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-7 max-w-md mx-auto">
            {baseModels.length === 0
              ? mode === 'my-tasks'
                ? 'Switch to Production Board and claim an Available model brief to start working.'
                : isManagerOrOwner
                  ? 'Add your first 3D modeling brief with visual reference sheets, or load the studio starter pack to explore the workflow.'
                  : 'No modeling briefs have been published yet. New tasks added by Managers will appear here instantly.'
              : 'Try clearing your search term or switching category and status filters.'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {baseModels.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('All');
                  setStatusFilter('All');
                }}
                className="px-4 py-2.5 bg-[#171717] dark:bg-[#F5F5F0] text-white dark:text-[#171717] text-xs font-ui font-medium hover:bg-neutral-800 dark:hover:bg-white transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <>
                {isManagerOrOwner && mode === 'all' && (
                  <button
                    type="button"
                    onClick={onOpenNewModel}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#171717] dark:bg-[#F5F5F0] text-white dark:text-[#171717] text-xs font-ui font-medium hover:bg-neutral-800 dark:hover:bg-white transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
                    Add New Model
                  </button>
                )}
                {isManagerOrOwner && missingIndianCount > 0 && mode === 'all' && (
                  <button
                    type="button"
                    disabled={addingIndian}
                    onClick={() => void handleAddIndianPack()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F5C542] text-[#171717] text-xs font-ui font-semibold hover:bg-[#eab82f] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {addingIndian
                      ? 'Adding Indian 3D Models...'
                      : `Add Indian 3D Models (${missingIndianCount})`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <section
          aria-label="Modeling tasks grid"
          className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
        >
          {filteredModels.map((model) => (
            <ModelGridCard
              key={model.id}
              model={model}
              onClick={() => onSelectModel(model.id)}
            />
          ))}
        </section>
      ) : (
        /* KANBAN VIEW */
        <section
          aria-label="Modeling tasks kanban"
          className="mt-7 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start"
        >
          {MODEL_STATUSES.map((colStatus) => {
            const colItems = filteredModels.filter((m) => m.status === colStatus);
            const meta = STATUS_STYLE[colStatus];
            return (
              <div
                key={colStatus}
                className="bg-[#EFEFE9] dark:bg-[#161614] border border-[#E5E5E5] dark:border-[#2D2D2A] p-3 flex flex-col gap-3 min-h-[260px]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#DCDCD4] dark:border-[#2D2D2A]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 shrink-0 ${meta.markerClass}`}
                    />
                    <h2 className="font-ui text-xs font-semibold text-[#171717] dark:text-[#F5F5F0] truncate">
                      {meta.label}
                    </h2>
                  </div>
                  <span className="font-ui text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {colItems.length}
                  </span>
                </div>

                {colItems.length === 0 ? (
                  <div className="py-8 text-center font-ui text-[11px] text-neutral-400 dark:text-neutral-500">
                    No tasks
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {colItems.map((model) => (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => onSelectModel(model.id)}
                        className="text-left bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542] transition-colors cursor-pointer group"
                      >
                        <div className="aspect-[16/10] w-full overflow-hidden bg-[#EBEBE4] dark:bg-[#222220] border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
                          <SafeImage
                            src={model.thumbnailUrl}
                            alt={model.name}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                            fallbackLabel={model.name}
                          />
                        </div>
                        <div className="p-3">
                          <div className="flex items-center gap-1.5 font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1 truncate">
                            <span>{model.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className={PRIORITY_TEXT[model.priority]}>
                              {model.priority}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{model.referenceCount} refs</span>
                          </div>
                          <div className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F0] leading-snug line-clamp-2 mb-2.5">
                            {model.name}
                          </div>
                          <div className="flex items-center justify-between font-ui text-[11px] text-neutral-500 dark:text-neutral-400 pt-2 border-t border-[#F0F0EA] dark:border-[#252522]">
                            <span className="truncate">
                              {model.assignedToName || 'Unassigned'}
                            </span>
                            <span className="tabular-nums shrink-0">{model.progress}%</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}

function ModelGridCard({
  model,
  onClick,
}: {
  model: ModelTask;
  onClick: () => void;
}) {
  const statusMeta = STATUS_STYLE[model.status];

  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542] transition-colors flex flex-col cursor-pointer"
    >
      {/* Visual Thumbnail */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EBEBE4] dark:bg-[#222220] border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <SafeImage
          src={model.thumbnailUrl}
          alt={model.name}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          fallbackLabel={model.name}
        />
        {model.status === 'Available' && (
          <div className="absolute top-3 left-3 bg-[#F5C542] text-[#171717] px-2.5 py-1 font-ui text-[11px] font-semibold tracking-wide">
            Available to Claim
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div>
          {/* Unboxed clean metadata kicker (Zero-Pill) */}
          <div className="flex items-center flex-wrap gap-1.5 font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1.5">
            <span>{model.category}</span>
            <span aria-hidden="true">·</span>
            <span className={PRIORITY_TEXT[model.priority]}>{model.priority}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {model.referenceCount} {model.referenceCount === 1 ? 'ref' : 'refs'}
            </span>
          </div>

          <h2 className="text-[15px] font-semibold text-[#171717] dark:text-[#F5F5F0] leading-snug line-clamp-2">
            {model.name}
          </h2>

          {model.deadline && (
            <div className="mt-1.5 font-ui text-[11px] text-neutral-500 dark:text-neutral-400">
              Due {formatShortDate(model.deadline)}
            </div>
          )}
        </div>

        {/* Footer Metadata Row */}
        <div className="pt-3 border-t border-[#E5E5E5] dark:border-[#2D2D2A] flex items-center justify-between gap-2 font-ui text-xs">
          <span className="text-neutral-600 dark:text-neutral-400 truncate">
            {model.assignedToName ? model.assignedToName : 'Unassigned'}
          </span>
          <span className={`inline-flex items-center gap-1.5 shrink-0 ${statusMeta.textClass}`}>
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 ${statusMeta.markerClass}`}
            />
            {statusMeta.label}
          </span>
        </div>
      </div>

      {/* Minimal hairline progress strip */}
      <div className="h-[3px] w-full bg-[#EFEFE9] dark:bg-[#252522]">
        <div
          className={`h-full transition-all duration-200 ${
            model.status === 'Completed'
              ? 'bg-emerald-700 dark:bg-emerald-400'
              : 'bg-[#171717] dark:bg-[#F5C542]'
          }`}
          style={{ width: `${model.progress}%` }}
        />
      </div>
    </button>
  );
}
