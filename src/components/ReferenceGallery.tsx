import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Maximize2,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageFile, generateSafeId, sanitizeText } from '../lib/studioUtils';
import {
  FIELD_LIMITS,
  REFERENCE_CATEGORIES,
  type Member,
  type ModelReference,
  type ModelTask,
  type ReferenceCategory,
  WORKSPACE_ID,
} from '../types/models';
import { SafeImage } from './SafeImage';

interface ReferenceGalleryProps {
  model: ModelTask;
  references: ModelReference[];
  currentMember: Member;
  canManage: boolean;
}

export function ReferenceGallery({
  model,
  references,
  currentMember,
  canManage,
}: ReferenceGalleryProps) {
  const [activeCategory, setActiveCategory] = useState<ReferenceCategory | 'All'>('All');
  const [uploadCategory, setUploadCategory] = useState<ReferenceCategory>('Front');
  const [uploading, setUploading] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [editingCaptionId, setEditingCaptionId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);

  const sortedRefs = useMemo(() => {
    return [...references].sort((a, b) => a.order - b.order);
  }, [references]);

  const filteredRefs = useMemo(() => {
    if (activeCategory === 'All') return sortedRefs;
    return sortedRefs.filter((r) => r.category === activeCategory);
  }, [sortedRefs, activeCategory]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
        setZoomLevel(1);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % filteredRefs.length
        );
        setZoomLevel(1);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + filteredRefs.length) % filteredRefs.length
        );
        setZoomLevel(1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, filteredRefs.length]);

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setGalleryError(null);
    setUploading(true);

    try {
      const remainingSlots = Math.max(0, FIELD_LIMITS.maxReferences - sortedRefs.length);
      const count = Math.min(files.length, remainingSlots, 12);
      if (count === 0) {
        setGalleryError('Maximum of 100 references reached for this model.');
        return;
      }

      const maxOrder = sortedRefs.reduce((acc, r) => Math.max(acc, r.order), -1);
      const batch = writeBatch(db);
      const now = serverTimestamp();
      let firstImageUrl = '';

      for (let i = 0; i < count; i += 1) {
        const file = files[i];
        const dataUrl = await compressImageFile(file);
        if (!firstImageUrl) firstImageUrl = dataUrl;
        const refId = generateSafeId(`ref${i}`);
        batch.set(doc(db, 'models', model.id, 'references', refId), {
          workspaceId: WORKSPACE_ID,
          modelId: model.id,
          category: uploadCategory,
          imageUrl: dataUrl,
          caption: sanitizeText(file.name.replace(/\.[^/.]+$/, ''), FIELD_LIMITS.captionMax),
          order: maxOrder + 1 + i,
          uploadedBy: currentMember.uid,
          uploadedByName: currentMember.displayName,
          createdAt: now,
          updatedAt: now,
        });
      }

      const modelUpdates: Record<string, unknown> = {
        referenceCount: Math.min(FIELD_LIMITS.maxReferences, sortedRefs.length + count),
        updatedAt: now,
      };
      if (!model.thumbnailUrl && firstImageUrl) {
        modelUpdates.thumbnailUrl = firstImageUrl;
      }
      batch.update(doc(db, 'models', model.id), modelUpdates);

      const actId = generateSafeId('act');
      batch.set(doc(db, 'models', model.id, 'activity', actId), {
        workspaceId: WORKSPACE_ID,
        modelId: model.id,
        kind: 'system',
        message: `Uploaded ${count} new ${uploadCategory} reference ${count === 1 ? 'image' : 'images'}.`,
        authorId: currentMember.uid,
        authorName: currentMember.displayName,
        authorRole: currentMember.role,
        createdAt: now,
      });

      await batch.commit();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
        setGalleryError(err.message);
      } else {
        handleFirestoreError(err, OperationType.WRITE, `models/${model.id}/references`);
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveCaption = async (refItem: ModelReference) => {
    const clean = sanitizeText(captionDraft, FIELD_LIMITS.captionMax);
    setEditingCaptionId(null);
    if (clean === refItem.caption) return;
    try {
      await updateDoc(doc(db, 'models', model.id, 'references', refItem.id), {
        caption: clean,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `models/${model.id}/references/${refItem.id}`);
    }
  };

  const handleChangeCategory = async (refItem: ModelReference, nextCategory: ReferenceCategory) => {
    if (nextCategory === refItem.category) return;
    try {
      await updateDoc(doc(db, 'models', model.id, 'references', refItem.id), {
        category: nextCategory,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `models/${model.id}/references/${refItem.id}`);
    }
  };

  const handleReorder = async (refItem: ModelReference, direction: -1 | 1) => {
    const idx = sortedRefs.findIndex((r) => r.id === refItem.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sortedRefs.length) return;

    const neighbor = sortedRefs[targetIdx];
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.update(doc(db, 'models', model.id, 'references', refItem.id), {
      order: neighbor.order === refItem.order ? targetIdx : neighbor.order,
      updatedAt: now,
    });
    batch.update(doc(db, 'models', model.id, 'references', neighbor.id), {
      order: neighbor.order === refItem.order ? idx : refItem.order,
      updatedAt: now,
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `models/${model.id}/references`);
    }
  };

  const handleSetCover = async (refItem: ModelReference) => {
    try {
      await updateDoc(doc(db, 'models', model.id), {
        thumbnailUrl: refItem.imageUrl,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `models/${model.id}`);
    }
  };

  const handleDeleteRef = async (refItem: ModelReference) => {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.delete(doc(db, 'models', model.id, 'references', refItem.id));

    const remaining = sortedRefs.filter((r) => r.id !== refItem.id);
    const updates: Record<string, unknown> = {
      referenceCount: remaining.length,
      updatedAt: now,
    };
    if (model.thumbnailUrl === refItem.imageUrl) {
      updates.thumbnailUrl = remaining[0]?.imageUrl || '';
    }
    batch.update(doc(db, 'models', model.id), updates);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `models/${model.id}/references/${refItem.id}`);
    }
  };

  const activeLightboxItem =
    lightboxIndex !== null && filteredRefs[lightboxIndex] ? filteredRefs[lightboxIndex] : null;

  return (
    <section
      aria-label="Reference Gallery"
      className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div>
          <h2 className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] leading-none">
            Reference Gallery
          </h2>
          <p className="mt-1 font-ui text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            {sortedRefs.length} visual {sortedRefs.length === 1 ? 'reference' : 'references'} ·
            Click any frame to inspect fullscreen
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as ReferenceCategory)}
              aria-label="Category for uploaded references"
              className="px-2.5 py-2 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-[#171717] dark:text-[#F5F5F0]"
            >
              {REFERENCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] transition-colors whitespace-nowrap cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
              {uploading ? 'Uploading...' : 'Add References'}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading}
                onChange={handleUploadFiles}
                className="sr-only"
              />
            </label>
          </div>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto py-4">
        {(['All', ...REFERENCE_CATEGORIES] as const).map((cat) => {
          const count =
            cat === 'All'
              ? sortedRefs.length
              : sortedRefs.filter((r) => r.category === cat).length;
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1.5 text-xs font-ui whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#171717] text-white border-[#171717] dark:bg-[#F5F5F0] dark:text-[#171717] dark:border-[#F5F5F0] font-medium'
                  : 'bg-[#F5F5F0] dark:bg-[#141412] text-neutral-600 dark:text-neutral-300 border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542]'
              }`}
            >
              {cat}{' '}
              <span
                className={`tabular-nums ml-1 ${
                  active
                    ? 'text-[#F5C542] dark:text-neutral-600'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {galleryError && (
        <div className="mb-4 px-3.5 py-2.5 border border-[#171717] dark:border-[#F5C542] bg-[#F5C542]/20 text-xs font-ui text-[#171717] dark:text-[#F5F5F0]">
          {galleryError}
        </div>
      )}

      {filteredRefs.length === 0 ? (
        <div className="border border-dashed border-[#D6D6CE] dark:border-[#3A3A35] bg-[#F5F5F0] dark:bg-[#141412] py-12 px-6 text-center">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {sortedRefs.length === 0
              ? 'No reference sheets uploaded yet.'
              : `No ${activeCategory} references uploaded yet.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRefs.map((refItem, idx) => {
            const globalIndex = sortedRefs.findIndex((r) => r.id === refItem.id);
            const isCover = model.thumbnailUrl === refItem.imageUrl;
            const isEditing = editingCaptionId === refItem.id;

            return (
              <div
                key={refItem.id}
                className="border border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-[#EBEBE4] dark:bg-[#222220] overflow-hidden border-b border-[#E5E5E5] dark:border-[#2D2D2A] group">
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxIndex(idx);
                      setZoomLevel(1);
                    }}
                    className="w-full h-full block cursor-zoom-in"
                    aria-label={`Inspect ${refItem.category} reference fullscreen`}
                  >
                    <SafeImage
                      src={refItem.imageUrl}
                      alt={refItem.caption || `${refItem.category} reference`}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      fallbackLabel={refItem.category}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxIndex(idx);
                      setZoomLevel(1);
                    }}
                    aria-label="Fullscreen zoom"
                    className="absolute top-2.5 right-2.5 p-1.5 bg-[#171717]/80 text-white opacity-90 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-2.5 left-2.5 bg-[#171717]/85 text-white px-2 py-0.5 font-ui text-[11px]">
                    {refItem.category}
                    {isCover ? ' · Cover' : ''}
                  </div>
                </div>

                {/* Caption & Controls */}
                <div className="p-3 flex-1 flex flex-col justify-between gap-2.5 bg-white dark:bg-[#1A1A18]">
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        maxLength={FIELD_LIMITS.captionMax}
                        value={captionDraft}
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveCaption(refItem);
                          if (e.key === 'Escape') setEditingCaptionId(null);
                        }}
                        className="flex-1 px-2 py-1 bg-[#F5F5F0] dark:bg-[#141412] border border-[#171717] dark:border-[#F5C542] text-xs text-[#171717] dark:text-[#F5F5F0]"
                        placeholder="Add reference caption..."
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCaption(refItem)}
                        aria-label="Save caption"
                        className="p-1.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed min-h-[18px]">
                        {refItem.caption || (
                          <span className="text-neutral-400 dark:text-neutral-500 italic">
                            No caption
                          </span>
                        )}
                      </p>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCaptionId(refItem.id);
                            setCaptionDraft(refItem.caption);
                          }}
                          className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] underline shrink-0 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  )}

                  {canManage && (
                    <div className="pt-2 border-t border-[#F0F0EA] dark:border-[#252522] flex items-center justify-between gap-2">
                      <select
                        value={refItem.category}
                        onChange={(e) =>
                          void handleChangeCategory(refItem, e.target.value as ReferenceCategory)
                        }
                        aria-label="Change reference angle category"
                        className="px-1.5 py-1 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] font-ui text-[11px] text-neutral-700 dark:text-neutral-300 cursor-pointer"
                      >
                        {REFERENCE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={globalIndex <= 0}
                          onClick={() => void handleReorder(refItem, -1)}
                          title="Move earlier"
                          aria-label="Move reference earlier"
                          className="p-1 text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={globalIndex >= sortedRefs.length - 1}
                          onClick={() => void handleReorder(refItem, 1)}
                          title="Move later"
                          aria-label="Move reference later"
                          className="p-1 text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        {!isCover && (
                          <button
                            type="button"
                            onClick={() => void handleSetCover(refItem)}
                            title="Set as board thumbnail"
                            aria-label="Set as cover thumbnail"
                            className="p-1 text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5C542] cursor-pointer"
                          >
                            <Star className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteRef(refItem)}
                          title="Remove reference"
                          aria-label="Remove reference"
                          className="p-1 text-neutral-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fullscreen Zoom Lightbox */}
      {activeLightboxItem && lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-[#111110]/95 text-white flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen reference viewer"
        >
          <div className="px-6 py-4 flex items-center justify-between border-b border-white/15">
            <div className="font-ui text-xs flex items-center gap-3">
              <span className="text-[#F5C542] font-semibold">
                {activeLightboxItem.category}
              </span>
              <span className="text-neutral-400 tabular-nums">
                {lightboxIndex + 1} / {filteredRefs.length}
              </span>
              {activeLightboxItem.caption && (
                <span className="text-neutral-200 hidden sm:inline truncate max-w-md">
                  · {activeLightboxItem.caption}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                aria-label="Zoom out"
                className="p-2 border border-white/20 hover:border-white transition-colors cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-ui text-xs tabular-nums w-12 text-center">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
                aria-label="Zoom in"
                className="p-2 border border-white/20 hover:border-white transition-colors cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(null);
                  setZoomLevel(1);
                }}
                aria-label="Close fullscreen viewer"
                className="p-2 ml-2 border border-white/20 hover:border-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-auto flex items-center justify-center p-6">
            {filteredRefs.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(
                    (lightboxIndex - 1 + filteredRefs.length) % filteredRefs.length
                  );
                  setZoomLevel(1);
                }}
                aria-label="Previous reference"
                className="fixed left-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-[#171717]/80 border border-white/25 hover:border-white cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={activeLightboxItem.imageUrl}
              alt={activeLightboxItem.caption || activeLightboxItem.category}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'center center' }}
              className="max-h-[78vh] max-w-[88vw] object-contain transition-transform duration-150"
            />

            {filteredRefs.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex((lightboxIndex + 1) % filteredRefs.length);
                  setZoomLevel(1);
                }}
                aria-label="Next reference"
                className="fixed right-4 top-1/2 -translate-y-1/2 z-10 p-3 bg-[#171717]/80 border border-white/25 hover:border-white cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {activeLightboxItem.caption && (
            <div className="px-6 py-3 border-t border-white/15 text-center text-xs text-neutral-300">
              {activeLightboxItem.caption}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
