import { SubmissionForm, SubmissionFile } from './Submission';
import { TaskMarkdown } from './TaskMarkdown';
import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Hand,
  ImagePlus,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  compressImageFile,
  formatShortDate,
  formatTimestamp,
  generateSafeId,
  sanitizeText,
} from '../lib/studioUtils';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  FIELD_LIMITS,
  MODEL_CATEGORIES,
  MODEL_PRIORITIES,
  MODEL_STATUSES,
  PROGRESS_UPDATE_TYPES,
  type ActivityItem,
  type ModelCategory,
  type ModelPriority,
  type ModelReference,
  type ModelStatus,
  type ProgressUpdate,
  type ProgressUpdateType,
  WORKSPACE_ID,
} from '../types/models';
import { ReferenceGallery } from './ReferenceGallery';
import { SafeImage } from './SafeImage';

interface ModelDetailProps {
  modelId: string;
  onBack: () => void;
}

export function ModelDetail({ modelId, onBack }: ModelDetailProps) {
  const {
    models,
    members,
    currentMember,
    claimModel,
    unclaimModel,
    updateModelAsManager,
    deleteModelTask,
  } = useWorkspace();

  const model = models.find((m) => m.id === modelId);

  const [references, setReferences] = useState<ModelReference[]>([]);
  const [updates, setUpdates] = useState<ProgressUpdate[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);

  // Manager edit states
  const [editingBrief, setEditingBrief] = useState(false);
  const [briefName, setBriefName] = useState('');
  const [briefDesc, setBriefDesc] = useState('');
  const [briefModelingReq, setBriefModelingReq] = useState('');
  const [briefPolycount, setBriefPolycount] = useState('');
  const [briefTextureReq, setBriefTextureReq] = useState('');
  const [briefScaleNotes, setBriefScaleNotes] = useState('');

  // Progress update composer
  const [progressDraft, setProgressDraft] = useState(0);
  const [updateType, setUpdateType] = useState<ProgressUpdateType>('WIP Update');
  const [updateNote, setUpdateNote] = useState('');
  const [updateImage, setUpdateImage] = useState('');
  const [postingUpdate, setPostingUpdate] = useState(false);
  const [wipLightboxUrl, setWipLightboxUrl] = useState<string | null>(null);

  // Comment, Revision & Unclaim states
  const [commentText, setCommentText] = useState('');
  const [commentKind, setCommentKind] = useState<'comment' | 'feedback'>('comment');
  const [postingComment, setPostingComment] = useState(false);

  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [revisionNote, setRevisionNote] = useState('');
  const [confirmUnclaim, setConfirmUnclaim] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);

  // Sync subcollections in real time
  useEffect(() => {
    if (!modelId || !currentMember) return;

    const refsQ = query(
      collection(db, 'models', modelId, 'references'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    const unsubRefs = onSnapshot(
      refsQ,
      (snap) => {
        setReferences(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModelReference, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `models/${modelId}/references`)
    );

    const updatesQ = query(
      collection(db, 'models', modelId, 'updates'),
      where('workspaceId', '==', WORKSPACE_ID)
    );
    const unsubUpdates = onSnapshot(
      updatesQ,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProgressUpdate, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setUpdates(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `models/${modelId}/updates`)
    );

    const actQ = query(
      collection(db, 'models', modelId, 'activity'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    const unsubAct = onSnapshot(
      actQ,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ActivityItem, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setActivity(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `models/${modelId}/activity`)
    );

    return () => {
      unsubRefs();
      unsubUpdates();
      unsubAct();
    };
  }, [modelId, currentMember]);

  useEffect(() => {
    if (model) {
      setProgressDraft(model.progress);
    }
  }, [model?.id, model?.progress]);

  if (!model || !currentMember) {
    return (
      <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 font-ui text-xs text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Production Board
        </button>
        <div className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-10 text-center">
          <p className="font-hand text-3xl text-[#171717] dark:text-[#F5F5F0]">
            Model brief not found
          </p>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            This modeling task may have been deleted by a Manager.
          </p>
        </div>
      </main>
    );
  }

  const isManagerOrOwner =
    currentMember.role === 'owner' || currentMember.role === 'manager';
  const revisions = updates.filter(u => u.attachment).reverse();
  const isAssignedToMe = model.assignedTo === currentMember.uid;
  const canUnclaim =
    isAssignedToMe &&
    (model.status === 'In Progress' || model.status === 'Revision Requested');
  const canPostProgress =
    isManagerOrOwner ||
    (isAssignedToMe &&
      (model.status === 'In Progress' ||
        model.status === 'Revision Requested' ||
        model.status === 'Under Review'));
  const activeMembers = members.filter((m) => m.active);

  const startEditBrief = () => {
    setBriefName(model.name);
    setBriefDesc(model.description);
    setBriefModelingReq(model.modelingRequirements);
    setBriefPolycount(model.polycount);
    setBriefTextureReq(model.textureRequirements);
    setBriefScaleNotes(model.scaleAndNotes);
    setEditingBrief(true);
  };

  const saveBriefEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!briefName.trim()) return;
    setBusyAction('save-brief');
    try {
      await updateModelAsManager(model.id, {
        name: briefName,
        description: briefDesc,
        modelingRequirements: briefModelingReq,
        polycount: briefPolycount,
        textureRequirements: briefTextureReq,
        scaleAndNotes: briefScaleNotes,
      });
      setEditingBrief(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleClaim = async () => {
    setInlineNotice(null);
    setBusyAction('claim');
    try {
      await claimModel(model.id);
    } catch (err) {
      setInlineNotice(err instanceof Error ? err.message : 'Unable to claim task.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnclaim = async () => {
    setInlineNotice(null);
    setBusyAction('unclaim');
    try {
      await unclaimModel(model.id);
      setConfirmUnclaim(false);
      setInlineNotice('Claim reverted. This model task is now Available for another modeler.');
    } catch (err) {
      setInlineNotice(err instanceof Error ? err.message : 'Unable to revert claim.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignChange = async (newUid: string) => {
    const target = activeMembers.find((m) => m.uid === newUid);
    const nextStatus: ModelStatus =
      !target
        ? 'Available'
        : model.status === 'Available'
          ? 'In Progress'
          : model.status;

    await updateModelAsManager(
      model.id,
      {
        assignedTo: target ? target.uid : '',
        assignedToName: target ? target.displayName : '',
        status: nextStatus,
        ...(target ? {} : { progress: 0 }),
      },
      {
        kind: 'system',
        message: target
          ? `Assigned task to ${target.displayName}.`
          : 'Unassigned task and returned it to Available queue.',
      }
    );
  };

  const handleUploadWipImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInlineNotice(null);
    try {
      const compressed = await compressImageFile(file);
      setUpdateImage(compressed);
    } catch (err) {
      setInlineNotice(err instanceof Error ? err.message : 'Failed to compress image.');
    } finally {
      e.target.value = '';
    }
  };

  const handlePostProgress = async () => {
    const cleanNote = sanitizeText(
      updateNote,
      FIELD_LIMITS.noteMax
    );
    if (!cleanNote) {
      setInlineNotice('Add a brief progress note before posting.');
      return;
    }

    setInlineNotice(null);
    setPostingUpdate(true);
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const finalProgress = Math.max(0, Math.min(100, progressDraft));
    const finalType: ProgressUpdateType = updateType;

    const updateId = generateSafeId('upd');
    batch.set(doc(db, 'models', model.id, 'updates', updateId), {
      workspaceId: WORKSPACE_ID,
      modelId: model.id,
      type: finalType,
      note: cleanNote,
      progress: finalProgress,
      imageUrl: updateImage.slice(0, FIELD_LIMITS.imageUrlMax),
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorRole: currentMember.role,
      createdAt: now,
    });

    if (model.status !== 'Under Review') {
      const nextStatus: ModelStatus = model.status;
      batch.update(doc(db, 'models', model.id), {
        progress: finalProgress,
        status: nextStatus,
        updatedAt: now,
      });
    }

    const actId = generateSafeId('act');
    batch.set(doc(db, 'models', model.id, 'activity', actId), {
      workspaceId: WORKSPACE_ID,
      modelId: model.id,
      kind: 'system',
      message: `Posted ${finalType} (${finalProgress}%).`,
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorRole: currentMember.role,
      createdAt: now,
    });

    try {
      await batch.commit();
      setUpdateNote('');
      setUpdateImage('');
      setUpdateType('WIP Update');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `models/${model.id}/updates`);
    } finally {
      setPostingUpdate(false);
    }
  };

  const handleApprove = async () => {
    setBusyAction('approve');
    try {
      await updateModelAsManager(
        model.id,
        { status: 'Completed', progress: 100 },
        {
          kind: 'approval',
          message: `Approved submission and marked "${model.name}" as Completed.`,
        }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeText(revisionNote, FIELD_LIMITS.messageMax);
    if (!clean) return;
    setBusyAction('revision');
    try {
      await updateModelAsManager(
        model.id,
        { status: 'Revision Requested' },
        {
          kind: 'revision',
          message: clean,
        }
      );
      setRevisionNote('');
      setShowRevisionForm(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeText(commentText, FIELD_LIMITS.messageMax);
    if (!clean) return;
    setPostingComment(true);
    const actId = generateSafeId('act');
    const batch = writeBatch(db);
    batch.set(doc(db, 'models', model.id, 'activity', actId), {
      workspaceId: WORKSPACE_ID,
      modelId: model.id,
      kind: isManagerOrOwner ? commentKind : 'comment',
      message: clean,
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorRole: currentMember.role,
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      setCommentText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `models/${model.id}/activity/${actId}`);
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteModel = async () => {
    setBusyAction('delete');
    try {
      await deleteModelTask(model.id);
      onBack();
    } finally {
      setBusyAction(null);
    }
  };

  const fieldInputCls =
    'w-full px-3 py-2 bg-[#F5F5F0] dark:bg-[#141412] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-[#171717] dark:text-[#F5F5F0]';

  return (
    <main className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 pb-16">
      {/* Top Breadcrumb & Workflow Actions Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
        <div className="flex items-center gap-3 font-ui text-xs">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Production Board
          </button>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            /
          </span>
          <span className="text-neutral-500 dark:text-neutral-400 truncate">{model.category}</span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            /
          </span>
          <span className="text-[#171717] dark:text-[#F5F5F0] font-medium truncate max-w-[260px] sm:max-w-md">
            {model.name}
          </span>
        </div>

        {/* Context-Sensitive Workflow Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {model.status === 'Available' && model.assignedTo === '' && (
            <button
              type="button"
              disabled={busyAction === 'claim'}
              onClick={() => void handleClaim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F5C542] text-[#171717] text-xs font-ui font-semibold hover:bg-[#eab82f] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Hand className="w-3.5 h-3.5" />
              {busyAction === 'claim' ? 'Claiming...' : 'Claim This Task'}
            </button>
          )}

          {/* Revert Claim / Unclaim Task for the assigned modeler */}
          {canUnclaim &&
            (confirmUnclaim ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#F5C542]">
                <span className="font-ui text-xs text-[#171717] dark:text-[#F5F5F0]">
                  Release back to Available?
                </span>
                <button
                  type="button"
                  disabled={busyAction === 'unclaim'}
                  onClick={() => void handleUnclaim()}
                  className="px-2.5 py-1 bg-red-700 text-white text-xs font-ui font-medium hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'unclaim' ? 'Reverting...' : 'Confirm Unclaim'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmUnclaim(false)}
                  className="px-2 py-1 text-xs font-ui text-neutral-600 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmUnclaim(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] text-neutral-700 dark:text-neutral-300 hover:border-red-700 hover:text-red-700 dark:hover:border-red-400 dark:hover:text-red-400 text-xs font-ui font-medium transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Unclaim Task
              </button>
            ))}

          {isManagerOrOwner && model.status !== 'Completed' && (
            <>
              <button
                type="button"
                onClick={() => setShowRevisionForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] text-[#171717] dark:text-[#F5F5F0] text-xs font-ui font-medium hover:bg-[#F5F5F0] dark:hover:border-[#F5C542] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Request Revision
              </button>
              <button
                type="button"
                disabled={busyAction === 'approve'}
                onClick={() => void handleApprove()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
                {busyAction === 'approve' ? 'Approving...' : 'Approve & Complete'}
              </button>
            </>
          )}

          {isManagerOrOwner && model.status === 'Completed' && (
            <button
              type="button"
              onClick={() =>
                void updateModelAsManager(
                  model.id,
                  { status: 'Revision Requested' },
                  {
                    kind: 'revision',
                    message: 'Reopened completed task for further revisions.',
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] text-[#171717] dark:text-[#F5F5F0] text-xs font-ui font-medium hover:bg-[#F5F5F0] dark:hover:border-[#F5C542] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reopen for Revision
            </button>
          )}
        </div>
      </div>

      {/* Inline Notice / Error */}
      {inlineNotice && (
        <div className="mt-4 px-4 py-3 border border-[#171717] dark:border-[#F5C542] bg-[#F5C542]/20 flex items-center justify-between text-xs font-ui text-[#171717] dark:text-[#F5F5F0]">
          <span>{inlineNotice}</span>
          <button
            type="button"
            onClick={() => setInlineNotice(null)}
            className="p-1 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Manager Revision Request Box */}
      {showRevisionForm && isManagerOrOwner && (
        <form
          onSubmit={handleRequestRevision}
          className="mt-5 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#F5C542] p-5"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
              Revision Feedback
            </h3>
            <button
              type="button"
              onClick={() => setShowRevisionForm(false)}
              className="text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            rows={3}
            required
            maxLength={FIELD_LIMITS.messageMax}
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            placeholder="Describe exact geometry, topology, silhouette, or texture changes needed..."
            className={`${fieldInputCls} text-sm mb-3`}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRevisionForm(false)}
              className="px-3.5 py-2 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction === 'revision'}
              className="px-4 py-2 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] cursor-pointer"
            >
              {busyAction === 'revision' ? 'Sending...' : 'Send Revision Request'}
            </button>
          </div>
        </form>
      )}

      {/* Main Trello-Style 2-Column Layout */}
      <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* LEFT COLUMN (8 cols) */}
        <div className="lg:col-span-8 space-y-7">
          {/* 1. Model Header & Description */}
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6">
            {editingBrief ? (
              <form onSubmit={saveBriefEdits} className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-[#2D2D2A] pb-3">
                  <span className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0]">
                    Edit Model Brief &amp; Specs
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingBrief(false)}
                    className="text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <label className="block">
                  <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                    Model Name
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.modelNameMax}
                    value={briefName}
                    onChange={(e) => setBriefName(e.target.value)}
                    className={`${fieldInputCls} text-sm font-medium`}
                  />
                </label>

                <label className="block">
                  <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                    Description
                  </span>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.descriptionMax}
                    value={briefDesc}
                    onChange={(e) => setBriefDesc(e.target.value)}
                    className={`${fieldInputCls} text-sm`}
                  />
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#E5E5E5] dark:border-[#2D2D2A]">
                  <label className="block md:col-span-2">
                    <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      Modeling Requirements
                    </span>
                    <textarea
                      rows={2}
                      maxLength={FIELD_LIMITS.modelingRequirementsMax}
                      value={briefModelingReq}
                      onChange={(e) => setBriefModelingReq(e.target.value)}
                      className={`${fieldInputCls} text-sm`}
                    />
                  </label>
                  <label className="block">
                    <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      Polycount Expectations
                    </span>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.polycountMax}
                      value={briefPolycount}
                      onChange={(e) => setBriefPolycount(e.target.value)}
                      className={`${fieldInputCls} text-sm font-ui`}
                    />
                  </label>
                  <label className="block">
                    <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      Texture Requirements
                    </span>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.textureRequirementsMax}
                      value={briefTextureReq}
                      onChange={(e) => setBriefTextureReq(e.target.value)}
                      className={`${fieldInputCls} text-sm`}
                    />
                  </label>
                  <label className="block md:col-span-2">
                    <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      Scale &amp; Special Instructions
                    </span>
                    <textarea
                      rows={2}
                      maxLength={FIELD_LIMITS.scaleAndNotesMax}
                      value={briefScaleNotes}
                      onChange={(e) => setBriefScaleNotes(e.target.value)}
                      className={`${fieldInputCls} text-sm`}
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingBrief(false)}
                    className="px-3.5 py-2 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction === 'save-brief'}
                    className="px-4 py-2 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold cursor-pointer"
                  >
                    {busyAction === 'save-brief' ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <div className="font-ui text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                      {model.category} · {model.priority} Priority · Created by{' '}
                      {model.createdByName}
                    </div>
                    <h1 className="font-ui text-2xl sm:text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] tracking-tight">
                      {model.name}
                    </h1>
                  </div>
                  {isManagerOrOwner && (
                    <button
                      type="button"
                      onClick={startEditBrief}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 hover:border-[#171717] dark:hover:border-[#F5C542] hover:text-[#171717] dark:hover:text-[#F5F5F0] shrink-0 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit Brief
                    </button>
                  )}
                </div>

                <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
                  {model.description || 'No description provided.'}
                </p>
              </div>
            )}
          </section>

          {/* 2. Reference Gallery */}
          <ReferenceGallery
            model={model}
            references={references}
            currentMember={currentMember}
            canManage={isManagerOrOwner}
          />

          {/* 3. Task Instructions */}
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A] mb-5">
              <h2 className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] leading-none">
                Task Instructions
              </h2>
              {isManagerOrOwner && !editingBrief && (
                <button
                  type="button"
                  onClick={startEditBrief}
                  className="font-ui text-xs text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-[#F5F5F0] underline cursor-pointer"
                >
                  Edit Specs
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="min-w-0">
                <h3 className="font-ui text-xs font-semibold text-[#171717] dark:text-[#F5F5F0] mb-1.5">
                  01. Modeling Requirements
                </h3>
                <TaskMarkdown source={model.modelingRequirements || 'Standard clean quad topology.'} />
              </div>

              <div className="min-w-0">
                <h3 className="font-ui text-xs font-semibold text-[#171717] dark:text-[#F5F5F0] mb-1.5">
                  02. Polycount Expectations
                </h3>
                <TaskMarkdown source={model.polycount || 'Not specified'} />
              </div>

              <div className="min-w-0">
                <h3 className="font-ui text-xs font-semibold text-[#171717] dark:text-[#F5F5F0] mb-1.5">
                  03. Texture Requirements
                </h3>
                <TaskMarkdown source={model.textureRequirements || 'PBR Metallic-Roughness workflow.'} />
              </div>

              <div className="min-w-0">
                <h3 className="font-ui text-xs font-semibold text-[#171717] dark:text-[#F5F5F0] mb-1.5">
                  04. Scale &amp; Special Instructions
                </h3>
                <TaskMarkdown source={model.scaleAndNotes || 'Real-world metric scale, pivot at base center.'} />
              </div>
            </div>
          </section>

          {/* 4. Progress & Updates */}
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-6">
            <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E5] dark:border-[#2D2D2A] mb-5">
              <div>
                <h2 className="font-hand text-3xl font-semibold text-[#171717] dark:text-[#F5F5F0] leading-none">
                  Progress &amp; Updates
                </h2>
                <p className="mt-1 font-ui text-xs text-neutral-500 dark:text-neutral-400">
                  WIP screenshots, preview renders, and final model submissions
                </p>
              </div>
              <div className="text-right font-ui">
                <div className="text-2xl font-bold tabular-nums text-[#171717] dark:text-[#F5F5F0]">
                  {model.progress}%
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">Completion</div>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="h-2 w-full bg-[#EFEFE9] dark:bg-[#252522] mb-6">
              <div
                className={`h-full transition-all duration-200 ${
                  model.status === 'Completed'
                    ? 'bg-emerald-700 dark:bg-emerald-400'
                    : 'bg-[#171717] dark:bg-[#F5C542]'
                }`}
                style={{ width: `${model.progress}%` }}
              />
            </div>

            {/* Post Progress Composer */}
            {canPostProgress && (
              <div className="border border-[#E5E5E5] dark:border-[#2D2D2A] bg-[#F5F5F0] dark:bg-[#141412] p-4 mb-6 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      Update Type
                    </span>
                    <select
                      value={updateType}
                      onChange={(e) => setUpdateType(e.target.value as ProgressUpdateType)}
                      className="w-full px-3 py-2 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-[#171717] dark:text-[#F5F5F0]"
                    >
                      {PROGRESS_UPDATE_TYPES.filter(t => t !== 'Final Submission').map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <div className="flex items-center justify-between font-ui text-xs text-neutral-600 dark:text-neutral-400 mb-1">
                      <span>Progress Percentage</span>
                      <span className="font-semibold text-[#171717] dark:text-[#F5C542] tabular-nums">
                        {progressDraft}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={progressDraft}
                      onChange={(e) => setProgressDraft(Number(e.target.value))}
                      className="w-full accent-[#171717] dark:accent-[#F5C542] mt-1.5 cursor-pointer"
                    />
                  </label>
                </div>

                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.noteMax}
                  value={updateNote}
                  onChange={(e) => setUpdateNote(e.target.value)}
                  placeholder="Share topology progress, UV layout notes, clay render highlights, or review notes..."
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] focus:border-[#171717] dark:focus:border-[#F5C542] focus:outline-none text-sm text-[#171717] dark:text-[#F5F5F0]"
                />

                {updateImage && (
                  <div className="relative inline-block border border-[#E5E5E5] dark:border-[#2D2D2A] bg-white dark:bg-[#1A1A18] p-1.5">
                    <img
                      src={updateImage}
                      alt="Attached WIP preview"
                      className="h-24 w-auto object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setUpdateImage('')}
                      aria-label="Remove WIP image"
                      className="absolute -top-2 -right-2 p-1 bg-[#171717] text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] hover:border-[#171717] dark:hover:border-[#F5C542] text-xs font-ui text-neutral-700 dark:text-neutral-300 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5" />
                    Attach WIP / Render
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadWipImage}
                      className="sr-only"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={postingUpdate}
                      onClick={() => void handlePostProgress()}
                      className="px-4 py-2 bg-white dark:bg-[#1A1A18] border border-[#171717] dark:border-[#2D2D2A] text-[#171717] dark:text-[#F5F5F0] text-xs font-ui font-medium hover:bg-[#EFEFE9] dark:hover:border-[#F5C542] disabled:opacity-50 cursor-pointer"
                    >
                      {postingUpdate ? 'Saving...' : 'Post Update'}
                    </button>

                  </div>
                </div>
                {(model.status === 'In Progress' ||
                  model.status === 'Revision Requested' ||
                  model.status === 'Under Review') && (
                  <SubmissionForm
                    key={model.id}
                    modelId={model.id}
                    note={updateNote}
                    imageUrl={updateImage}
                    isUpdate={model.status === 'Under Review'}
                    busy={postingUpdate}
                    setBusy={setPostingUpdate}
                    onDone={() => {
                      setUpdateNote('');
                      setUpdateImage('');
                      setUpdateType('WIP Update');
                      setInlineNotice(
                        model.status === 'Under Review'
                          ? 'Updated submission saved to Studio Drive.'
                          : 'File saved to Studio Drive and submitted for review.'
                      );
                    }}
                  />
                )}
              </div>
            )}

            {/* Updates Feed */}
            {updates.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400 py-4">
                No WIP updates posted yet.
              </p>
            ) : (
              <div className="space-y-4">
                {updates.map((upd) => (
                  <article
                    key={upd.id}
                    className="border-t border-[#E5E5E5] dark:border-[#2D2D2A] pt-4 first:border-t-0 first:pt-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-ui text-xs mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#171717] dark:text-[#F5F5F0]">
                          {upd.authorName}
                        </span>
                        <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                          ·
                        </span>
                        <span
                          className={
                            upd.type === 'Final Submission'
                              ? 'bg-[#F5C542] text-[#171717] px-2 py-0.5 font-semibold'
                              : 'text-neutral-600 dark:text-neutral-400'
                          }
                        >
                          {upd.type}
                        </span>
                        <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                          ·
                        </span>
                        <span className="tabular-nums font-medium text-[#171717] dark:text-[#F5F5F0]">
                          {upd.progress}%
                        </span>
                      </div>
                      <span className="text-neutral-400 dark:text-neutral-500">
                        {formatTimestamp(upd.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
                      {upd.note}
                    </p>

                    {upd.attachment && (isManagerOrOwner || upd.authorId === currentMember.uid) && (
                      <SubmissionFile update={upd} version={revisions.indexOf(upd) + 1} />
                    )}
                    {upd.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setWipLightboxUrl(upd.imageUrl)}
                        className="mt-3 block max-w-md border border-[#E5E5E5] dark:border-[#2D2D2A] overflow-hidden cursor-zoom-in"
                      >
                        <SafeImage
                          src={upd.imageUrl}
                          alt={`${upd.type} by ${upd.authorName}`}
                          className="w-full max-h-72 object-cover"
                          fallbackLabel={upd.type}
                        />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (4 cols): Model Metadata Sidebar + Comments & Activity */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Model Information Card */}
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-5 space-y-4">
            <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0] pb-3 border-b border-[#E5E5E5] dark:border-[#2D2D2A]">
              Model Information
            </h2>

            {/* Status */}
            <div>
              <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                Status
              </div>
              {isManagerOrOwner ? (
                <select
                  value={model.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as ModelStatus;
                    void updateModelAsManager(
                      model.id,
                      {
                        status: nextStatus,
                        progress: nextStatus === 'Completed' ? 100 : model.progress,
                      },
                      {
                        kind: nextStatus === 'Completed' ? 'approval' : 'system',
                        message: `Changed status to ${nextStatus}.`,
                      }
                    );
                  }}
                  aria-label="Model status"
                  className={`${fieldInputCls} font-ui text-xs font-medium cursor-pointer`}
                >
                  {MODEL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="font-ui text-sm font-semibold text-[#171717] dark:text-[#F5F5F0]">
                  {model.status}
                </div>
              )}
            </div>

            {/* Assigned Modeler */}
            <div>
              <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                Assigned Modeler
              </div>
              {isManagerOrOwner ? (
                <select
                  value={model.assignedTo}
                  onChange={(e) => void handleAssignChange(e.target.value)}
                  aria-label="Assigned modeler"
                  className={`${fieldInputCls} font-ui text-xs cursor-pointer`}
                >
                  <option value="">Unassigned (Available)</option>
                  {activeMembers.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.role})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-sm text-[#171717] dark:text-[#F5F5F0] font-medium">
                  {model.assignedToName || 'Unassigned'}
                </div>
              )}
            </div>

            {/* Category & Priority */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                  Category
                </div>
                {isManagerOrOwner ? (
                  <select
                    value={model.category}
                    onChange={(e) =>
                      void updateModelAsManager(model.id, {
                        category: e.target.value as ModelCategory,
                      })
                    }
                    aria-label="Model category"
                    className={`${fieldInputCls} px-2.5 font-ui text-xs cursor-pointer`}
                  >
                    {MODEL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="font-ui text-xs font-medium text-[#171717] dark:text-[#F5F5F0]">
                    {model.category}
                  </div>
                )}
              </div>

              <div>
                <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                  Priority
                </div>
                {isManagerOrOwner ? (
                  <select
                    value={model.priority}
                    onChange={(e) =>
                      void updateModelAsManager(model.id, {
                        priority: e.target.value as ModelPriority,
                      })
                    }
                    aria-label="Model priority"
                    className={`${fieldInputCls} px-2.5 font-ui text-xs cursor-pointer`}
                  >
                    {MODEL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="font-ui text-xs font-medium text-[#171717] dark:text-[#F5F5F0]">
                    {model.priority}
                  </div>
                )}
              </div>
            </div>

            {/* Deadline */}
            <div>
              <div className="font-ui text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                Deadline
              </div>
              {isManagerOrOwner ? (
                <input
                  type="date"
                  value={model.deadline}
                  onChange={(e) =>
                    void updateModelAsManager(model.id, { deadline: e.target.value })
                  }
                  aria-label="Model deadline"
                  className={`${fieldInputCls} font-ui text-xs`}
                />
              ) : (
                <div className="font-ui text-xs text-[#171717] dark:text-[#F5F5F0]">
                  {formatShortDate(model.deadline)}
                </div>
              )}
            </div>

            {/* Delete Model (Manager / Owner) */}
            {isManagerOrOwner && (
              <div className="pt-4 border-t border-[#E5E5E5] dark:border-[#2D2D2A]">
                {confirmDelete ? (
                  <div className="space-y-2">
                    <p className="text-xs text-red-700 dark:text-red-400">
                      Permanently delete this model brief?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction === 'delete'}
                        onClick={() => void handleDeleteModel()}
                        className="px-3 py-1.5 bg-red-700 text-white text-xs font-ui cursor-pointer"
                      >
                        {busyAction === 'delete' ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 border border-[#E5E5E5] dark:border-[#2D2D2A] text-xs font-ui text-neutral-700 dark:text-neutral-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 font-ui text-xs text-neutral-500 dark:text-neutral-400 hover:text-red-700 dark:hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Model Task
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Comments & Chronological Activity */}
          <section className="bg-white dark:bg-[#1A1A18] border border-[#E5E5E5] dark:border-[#2D2D2A] p-5">
            <h2 className="font-hand text-2xl font-semibold text-[#171717] dark:text-[#F5F5F0] pb-3 border-b border-[#E5E5E5] dark:border-[#2D2D2A] mb-4">
              Comments &amp; Activity
            </h2>

            <form onSubmit={handlePostComment} className="mb-5 space-y-2.5">
              {isManagerOrOwner && (
                <div className="flex items-center gap-1.5 font-ui text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCommentKind('comment')}
                    className={`px-2.5 py-1 border cursor-pointer ${
                      commentKind === 'comment'
                        ? 'bg-[#171717] text-white border-[#171717] dark:bg-[#F5F5F0] dark:text-[#171717] dark:border-[#F5F5F0]'
                        : 'bg-[#F5F5F0] dark:bg-[#141412] text-neutral-600 dark:text-neutral-400 border-[#E5E5E5] dark:border-[#2D2D2A]'
                    }`}
                  >
                    Comment
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentKind('feedback')}
                    className={`px-2.5 py-1 border cursor-pointer ${
                      commentKind === 'feedback'
                        ? 'bg-[#171717] text-white border-[#171717] dark:bg-[#F5F5F0] dark:text-[#171717] dark:border-[#F5F5F0]'
                        : 'bg-[#F5F5F0] dark:bg-[#141412] text-neutral-600 dark:text-neutral-400 border-[#E5E5E5] dark:border-[#2D2D2A]'
                    }`}
                  >
                    Manager Feedback
                  </button>
                </div>
              )}

              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.messageMax}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={
                  isManagerOrOwner
                    ? 'Leave review notes, reference clarifications, or feedback...'
                    : 'Reply to manager feedback or ask a question...'
                }
                className={`${fieldInputCls} text-xs`}
              />

              <button
                type="submit"
                disabled={postingComment || !commentText.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#171717] dark:bg-[#F5C542] text-white dark:text-[#171717] text-xs font-ui font-semibold hover:bg-neutral-800 dark:hover:bg-[#eab82f] disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#F5C542] dark:text-[#171717]" />
                {postingComment ? 'Posting...' : 'Post Note'}
              </button>
            </form>

            <div className="space-y-3.5 max-h-[540px] overflow-y-auto pr-1">
              {activity.length === 0 ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  No activity recorded yet.
                </p>
              ) : (
                activity.map((item) => (
                  <div
                    key={item.id}
                    className={`pt-3 border-t border-[#EFEFE9] dark:border-[#252522] first:border-t-0 first:pt-0 text-xs ${
                      item.kind === 'revision'
                        ? 'bg-red-50/70 dark:bg-red-950/35 p-3 border border-red-200 dark:border-red-900/60'
                        : item.kind === 'approval'
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/35 p-3 border border-emerald-200 dark:border-emerald-900/60'
                          : item.kind === 'feedback'
                            ? 'bg-[#F5C542]/15 dark:bg-[#F5C542]/10 p-3 border border-[#E5D59B] dark:border-[#F5C542]/35'
                            : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-ui mb-1">
                      <span className="font-semibold text-[#171717] dark:text-[#F5F5F0] truncate">
                        {item.authorName}
                        {item.kind === 'revision' && (
                          <span className="ml-1.5 text-red-700 dark:text-red-400 font-semibold">
                            · Revision Requested
                          </span>
                        )}
                        {item.kind === 'approval' && (
                          <span className="ml-1.5 text-emerald-800 dark:text-emerald-400 font-semibold">
                            · Approved
                          </span>
                        )}
                        {item.kind === 'feedback' && (
                          <span className="ml-1.5 text-neutral-700 dark:text-[#F5C542] font-semibold">
                            · Feedback
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0">
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`leading-relaxed whitespace-pre-wrap ${
                        item.kind === 'system'
                          ? 'text-neutral-500 dark:text-neutral-400'
                          : 'text-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      {item.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* WIP Fullscreen Preview Modal */}
      {wipLightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#111110]/95 flex items-center justify-center p-6"
          onClick={() => setWipLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="WIP render fullscreen preview"
        >
          <button
            type="button"
            onClick={() => setWipLightboxUrl(null)}
            aria-label="Close preview"
            className="fixed top-5 right-5 p-2.5 border border-white/25 text-white hover:border-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={wipLightboxUrl}
            alt="WIP preview render"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[86vh] max-w-[92vw] object-contain"
          />
        </div>
      )}
    </main>
  );
}
