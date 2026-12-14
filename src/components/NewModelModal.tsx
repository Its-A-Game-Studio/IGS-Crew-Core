import React, { useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { compressImageFile } from '../lib/studioUtils';
import {
  FIELD_LIMITS,
  MODEL_CATEGORIES,
  MODEL_PRIORITIES,
  REFERENCE_CATEGORIES,
  type ModelCategory,
  type ModelPriority,
  type ReferenceCategory,
} from '../types/models';

import { QuickTasks } from './QuickTasks';

interface NewModelModalProps {
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
  onCreated: (modelId: string) => void;
}

interface DraftReference {
  id: string;
  category: ReferenceCategory;
  imageUrl: string;
  caption: string;
}

export function NewModelModal({ open, onClose, onCreated, onPublished }: NewModelModalProps) {
  const [quick, setQuick] = useState(false);
  const { members, createModel, currentMember } = useWorkspace();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ModelCategory>('Hard Surface');
  const [priority, setPriority] = useState<ModelPriority>('Medium');
  const [deadline, setDeadline] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [description, setDescription] = useState('');
  const [modelingRequirements, setModelingRequirements] = useState('');
  const [polycount, setPolycount] = useState('');
  const [textureRequirements, setTextureRequirements] = useState('');
  const [scaleAndNotes, setScaleAndNotes] = useState('');
  const [draftRefs, setDraftRefs] = useState<DraftReference[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !currentMember?.active || !['manager', 'owner'].includes(currentMember.role)) return null;
  if (quick) return <QuickTasks onBack={() => setQuick(false)}
    onClose={() => { setQuick(false); onClose(); }}
    onPublished={() => { setQuick(false); onPublished(); }} />;

  const activeMembers = members.filter((m) => m.active);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const added: DraftReference[] = [];
      for (let i = 0; i < Math.min(files.length, 10); i += 1) {
        const file = files[i];
        const compressed = await compressImageFile(file);
        added.push({
          id: `${Date.now()}_${i}`,
          category:
            REFERENCE_CATEGORIES[
              Math.min(draftRefs.length + i, REFERENCE_CATEGORIES.length - 1)
            ],
          imageUrl: compressed,
          caption: file.name.replace(/\.[^/.]+$/, '').slice(0, FIELD_LIMITS.captionMax),
        });
      }
      setDraftRefs((prev) => [...prev, ...added].slice(0, 12));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Model name is required.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const assignee = activeMembers.find((m) => m.uid === assignedTo);
      const id = await createModel({
        name,
        description,
        category,
        priority,
        deadline,
        assignedTo: assignee ? assignee.uid : '',
        assignedToName: assignee ? assignee.displayName : '',
        modelingRequirements,
        polycount,
        textureRequirements,
        scaleAndNotes,
        thumbnailUrl: draftRefs[0]?.imageUrl || '',
        initialReferences: draftRefs.map((r) => ({
          category: r.category,
          imageUrl: r.imageUrl,
          caption: r.caption,
        })),
      });
      setName('');
      setDescription('');
      setDeadline('');
      setAssignedTo('');
      setModelingRequirements('');
      setPolycount('');
      setTextureRequirements('');
      setScaleAndNotes('');
      setDraftRefs([]);
      onCreated(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create model.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0] placeholder:text-neutral-400 dark:placeholder:text-neutral-500';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#171717]/65 dark:bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-model-title"
    >
      <div className="bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] w-full max-w-3xl max-h-[90vh] flex flex-col my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A] flex items-center justify-between">
          <h2
            id="new-model-title"
            className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] leading-none"
          >
            New 3D Model Brief
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <button type="button" disabled={saving || uploading} onClick={() => setQuick(true)}
          className="mx-6 mt-4 border border-current/25 py-2 text-sm font-semibold cursor-pointer hover:border-accent">
          Quick create · Multiple tasks from image pairs
        </button>
        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="px-4 py-3 border border-[#171717] dark:border-[#F5C542] bg-[#F5C542]/20 text-xs font-ui text-[#171717] dark:text-[#F5F5F0]">
              {error}
            </div>
          )}

          {/* Core Model Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block md:col-span-2">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Model Name *
              </span>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.modelNameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. MK-4 Hydraulic Excavator Bucket"
                className={inputCls}
              />
            </label>

            <label className="block">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Category
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ModelCategory)}
                className={inputCls}
              >
                {MODEL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Priority
              </span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ModelPriority)}
                className={inputCls}
              >
                {MODEL_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Assign Modeler (leave blank for Available queue)
              </span>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className={inputCls}
              >
                <option value="">Unassigned — Available to claim</option>
                {activeMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.role})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Deadline (optional)
              </span>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className={`${inputCls} font-ui`}
              />
            </label>

            <label className="block md:col-span-2">
              <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                Description
              </span>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.descriptionMax}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief overview of the asset, intended camera distance, and key design landmarks..."
                className={inputCls}
              />
            </label>
          </div>

          {/* Task Instructions */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#2D2D2A]">
            <h3 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0] mb-3">
              Task Instructions
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block md:col-span-2">
                <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Modeling Requirements
                </span>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.modelingRequirementsMax}
                  value={modelingRequirements}
                  onChange={(e) => setModelingRequirements(e.target.value)}
                  placeholder="Quad-dominant SubD topology, clean bevels, separated moving parts..."
                  className={inputCls}
                />
              </label>

              <label className="block">
                <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Polycount Expectations
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.polycountMax}
                  value={polycount}
                  onChange={(e) => setPolycount(e.target.value)}
                  placeholder="e.g. 45,000 tris max (LOD0)"
                  className={`${inputCls} font-ui`}
                />
              </label>

              <label className="block">
                <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Texture Requirements
                </span>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.textureRequirementsMax}
                  value={textureRequirements}
                  onChange={(e) => setTextureRequirements(e.target.value)}
                  placeholder="e.g. 2x 4K UDIM PBR Metallic-Roughness"
                  className={inputCls}
                />
              </label>

              <label className="block md:col-span-2">
                <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Scale &amp; Special Instructions
                </span>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.scaleAndNotesMax}
                  value={scaleAndNotes}
                  onChange={(e) => setScaleAndNotes(e.target.value)}
                  placeholder="Real-world metric (cm), Y-up, origin centered at base..."
                  className={inputCls}
                />
              </label>
            </div>
          </div>

          {/* Initial Reference Images */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#2D2D2A]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
                Reference Images
              </h3>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#F5F5F0] dark:bg-[#141412] border border-[#171717] dark:border-[#F5C542] text-xs font-ui font-medium text-[#171717] dark:text-[#F5F5F0] hover:bg-[#F5C542] hover:text-[#171717] transition-colors cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                {uploading ? 'Processing...' : 'Upload Images'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploading}
                  onChange={handleFilesSelected}
                  className="sr-only"
                />
              </label>
            </div>

            {draftRefs.length === 0 ? (
              <div className="border border-dashed border-[#CFCFC7] dark:border-[#3A3A35] bg-[#F5F5F0] dark:bg-[#141412] p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Upload Front, Side, Rear, Top, or Detail images. The first image becomes the board
                thumbnail.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {draftRefs.map((refItem, index) => (
                  <div
                    key={refItem.id}
                    className="border border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] p-2.5 flex gap-3 items-start"
                  >
                    <img
                      src={refItem.imageUrl}
                      alt={refItem.caption || `Reference ${index + 1}`}
                      className="w-20 h-16 object-cover bg-white dark:bg-[#222220] border border-[#E5E5E5] dark:border-[#2D2D2A] shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={refItem.category}
                          onChange={(e) => {
                            const cat = e.target.value as ReferenceCategory;
                            setDraftRefs((prev) =>
                              prev.map((r) => (r.id === refItem.id ? { ...r, category: cat } : r))
                            );
                          }}
                          className="px-2 py-1 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] text-[11px] font-ui text-[#171717] dark:text-[#F5F5F0]"
                        >
                          {REFERENCE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftRefs((prev) => prev.filter((r) => r.id !== refItem.id))
                          }
                          aria-label="Remove reference"
                          className="text-neutral-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.captionMax}
                        value={refItem.caption}
                        onChange={(e) => {
                          const cap = e.target.value;
                          setDraftRefs((prev) =>
                            prev.map((r) => (r.id === refItem.id ? { ...r, caption: cap } : r))
                          );
                        }}
                        placeholder="Caption..."
                        className="w-full px-2 py-1 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs text-[#171717] dark:text-[#F5F5F0]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#2D2D2A] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 hover:border-[#171717] dark:hover:border-[#F5F5F0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-5 py-2.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Creating Model...' : 'Publish Model Brief'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
