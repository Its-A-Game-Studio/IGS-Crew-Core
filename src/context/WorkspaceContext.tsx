import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import {
  addIndianModelsPack,
  emailToInviteId,
  generateSafeId,
  INDIAN_MODEL_IDS,
  LEGACY_NON_INDIAN_MODEL_IDS,
  removeLegacyNonIndianModels,
  sanitizeText,
  seedStarterStudioModels,
} from '../lib/studioUtils';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  FIELD_LIMITS,
  type Invite,
  type Member,
  type MemberPrivate,
  type ModelCategory,
  type ModelPriority,
  type ModelStatus,
  type ModelTask,
  type ReferenceCategory,
  WORKSPACE_ID,
} from '../types/models';

export type AccessState =
  | 'loading'
  | 'signed_out'
  | 'pending_invite'
  | 'uninvited'
  | 'deactivated'
  | 'ready';

export interface CreateModelInput {
  name: string;
  description: string;
  category: ModelCategory;
  priority: ModelPriority;
  deadline: string;
  assignedTo: string;
  assignedToName: string;
  modelingRequirements: string;
  polycount: string;
  textureRequirements: string;
  scaleAndNotes: string;
  thumbnailUrl: string;
  initialReferences: {
    category: ReferenceCategory;
    imageUrl: string;
    caption: string;
  }[];
}

interface WorkspaceContextValue {
  firebaseUser: User | null;
  accessState: AccessState;
  currentMember: Member | null;
  pendingInvite: Invite | null;
  models: ModelTask[];
  members: Member[];
  memberEmails: Record<string, string>;
  invites: Invite[];
  invitesReady: boolean;
  workspaceSeeded: boolean;
  actionError: string | null;
  clearActionError: () => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  acceptInvitation: (specialty?: string) => Promise<void>;
  createModelBatch: (inputs: CreateModelInput[]) => Promise<string[]>;
  createModel: (input: CreateModelInput) => Promise<string>;
  claimModel: (modelId: string) => Promise<void>;
  unclaimModel: (modelId: string) => Promise<void>;
  updateModelAsManager: (
    modelId: string,
    updates: Partial<
      Pick<
        ModelTask,
        | 'name'
        | 'description'
        | 'category'
        | 'priority'
        | 'status'
        | 'thumbnailUrl'
        | 'assignedTo'
        | 'assignedToName'
        | 'deadline'
        | 'progress'
        | 'modelingRequirements'
        | 'polycount'
        | 'textureRequirements'
        | 'scaleAndNotes'
      >
    >,
    activityLog?: { kind: 'system' | 'feedback' | 'revision' | 'approval'; message: string }
  ) => Promise<void>;
  deleteModelTask: (modelId: string) => Promise<void>;
  seedWorkspace: () => Promise<void>;
  missingIndianCount: number;
  addIndianPack: () => Promise<number>;
  legacyNonIndianCount: number;
  clearLegacyNonIndianModels: () => Promise<number>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessState, setAccessState] = useState<AccessState>('loading');
  const [currentMember, setCurrentMember] = useState<Member | null>(null);
  const [pendingInvite, setPendingInvite] = useState<Invite | null>(null);

  const [models, setModels] = useState<ModelTask[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberEmails, setMemberEmails] = useState<Record<string, string>>({});
  const [invitesReady, setInvitesReady] = useState(false);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [workspaceSeeded, setWorkspaceSeeded] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  // 1. Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCurrentMember(null);
        setPendingInvite(null);
        setModels([]);
        setMembers([]);
        setMemberEmails({});
        setInvites([]);
        setAccessState('signed_out');
      }
    });
    return unsub;
  }, []);

  // 2. Resolve membership or invitation status when signed in
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    let cancelled = false;
    const currentUser = firebaseUser;
    const uid = currentUser.uid;
    const email = (currentUser.email || '').trim().toLowerCase();

    async function resolveAccess() {
      setAccessState('loading');
      const memberRef = doc(db, 'members', uid);
      try {
        const snap = await getDoc(memberRef);
        if (cancelled) return;

        if (snap.exists()) {
          const data = snap.data() as Omit<Member, 'id'>;
          if (data.role !== 'owner') {
            const invitation = await getDoc(doc(db, 'invites', data.inviteId)).catch(error => {
              if (error.code !== 'permission-denied') throw error;
              return null;
            });
            if (cancelled) return;
            const linked = invitation?.data();
            if (linked?.status !== 'accepted' || linked.acceptedBy !== uid) {
              setCurrentMember(null);
              setPendingInvite(null);
              setAccessState('uninvited');
              return;
            }
          }
          if (!data.active) {
            setCurrentMember({ id: snap.id, ...data });
            setAccessState('deactivated');
            return;
          }
          setCurrentMember({ id: snap.id, ...data });
          setPendingInvite(null);
          setAccessState('ready');
          return;
        }

        // Bootstrapped Owner automatic first-time provisioning
        if (email === BOOTSTRAPPED_OWNER_EMAIL && currentUser.emailVerified) {
          const batch = writeBatch(db);
          const now = serverTimestamp();
          const displayName = sanitizeText(
            currentUser.displayName || email.split('@')[0] || 'Studio Owner',
            FIELD_LIMITS.displayNameMax
          );
          const photoUrl = sanitizeText(currentUser.photoURL || '', 500);

          batch.set(memberRef, {
            workspaceId: WORKSPACE_ID,
            uid,
            displayName,
            photoUrl,
            role: 'owner',
            specialty: 'Production Director',
            active: true,
            inviteId: 'bootstrap',
            joinedAt: now,
            updatedAt: now,
          });

          batch.set(doc(db, 'memberPrivate', uid), {
            workspaceId: WORKSPACE_ID,
            uid,
            email,
            updatedAt: now,
          });

          await batch.commit();
          if (cancelled) return;
          const freshSnap = await getDoc(memberRef);
          if (freshSnap.exists()) {
            setCurrentMember({ id: freshSnap.id, ...(freshSnap.data() as Omit<Member, 'id'>) });
            setAccessState('ready');
            return;
          }
        }

        // Check for a matching pending invitation
        if (email) {
          const inviteId = emailToInviteId(email);
          const inviteRef = doc(db, 'invites', inviteId);
          try {
            const inviteSnap = await getDoc(inviteRef);
            if (cancelled) return;
            if (inviteSnap.exists()) {
              const inviteData = inviteSnap.data() as Omit<Invite, 'id'>;
              if (inviteData.status === 'pending') {
                setPendingInvite({ id: inviteSnap.id, ...inviteData });
                setAccessState('pending_invite');
                return;
              }
            }
          } catch {
            // Permission denied when invite doc does not exist or belongs to another email -> treat as uninvited
          }
        }

        setPendingInvite(null);
        setAccessState('uninvited');
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `members/${uid}`);
      }
    }

    void resolveAccess();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser]);

  // 3. Live listener on own member doc so role updates or revocations reflect immediately
  const activeUid = accessState === 'ready' ? firebaseUser?.uid : undefined;
  useEffect(() => {
    if (!activeUid) return;
    const unsub = onSnapshot(
      doc(db, 'members', activeUid),
      (snap) => {
        if (!snap.exists()) {
          setCurrentMember(null);
          setAccessState('uninvited');
          return;
        }
        const data = snap.data() as Omit<Member, 'id'>;
        setCurrentMember({ id: snap.id, ...data });
        if (!data.active) {
          setAccessState('deactivated');
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `members/${activeUid}`);
      }
    );
    return unsub;
  }, [activeUid]);

  // 4. Live listeners for models and team members when ready
  const memberRole = currentMember?.role;
  useEffect(() => {
    if (accessState !== 'ready' || !activeUid) return;

    const modelsQuery = query(
      collection(db, 'models'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    const unsubModels = onSnapshot(
      modelsQuery,
      (snap) => {
        const list: ModelTask[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ModelTask, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.updatedAt?.toMillis?.() ?? 0;
          const tb = b.updatedAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setModels(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'models');
      }
    );

    const membersQuery = query(
      collection(db, 'members'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    const unsubMembers = onSnapshot(
      membersQuery,
      (snap) => {
        const list: Member[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Member, 'id'>),
        }));
        const roleRank: Record<string, number> = { owner: 0, manager: 1, modeler: 2 };
        list.sort((a, b) => {
          if (roleRank[a.role] !== roleRank[b.role]) return roleRank[a.role] - roleRank[b.role];
          return a.displayName.localeCompare(b.displayName);
        });
        setMembers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'members');
      }
    );

    // Own private email
    const unsubOwnEmail = onSnapshot(
      doc(db, 'memberPrivate', activeUid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as MemberPrivate;
          setMemberEmails((prev) => ({ ...prev, [activeUid]: data.email }));
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `memberPrivate/${activeUid}`);
      }
    );

    // Check one-time starter seed sentinel
    void getDoc(doc(db, 'workspace', WORKSPACE_ID))
      .then((snap) => {
        setWorkspaceSeeded(snap.exists() && Boolean(snap.data()?.seeded));
      })
      .catch(() => {
        setWorkspaceSeeded(false);
      });

    return () => {
      unsubModels();
      unsubMembers();
      unsubOwnEmail();
    };
  }, [accessState, activeUid]);

  // 5. Manager & Owner listeners for invites and team private emails
  useEffect(() => {
    if (accessState !== 'ready' || !activeUid) return;
    if (memberRole !== 'owner' && memberRole !== 'manager') {
      setInvites([]);
      return;
    }

    const invitesQuery = query(
      collection(db, 'invites'),
      where('workspaceId', '==', WORKSPACE_ID)
    );
    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        const list: Invite[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Invite, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setInvites(list);
        setInvitesReady(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'invites');
      }
    );

    const privateQuery = query(
      collection(db, 'memberPrivate'),
      where('workspaceId', '==', WORKSPACE_ID),
      limit(100)
    );
    const unsubPrivate = onSnapshot(
      privateQuery,
      (snap) => {
        const map: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as MemberPrivate;
          map[d.id] = data.email;
        });
        setMemberEmails(map);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'memberPrivate');
      }
    );

    return () => {
      setInvitesReady(false);
      unsubInvites();
      unsubPrivate();
    };
  }, [accessState, activeUid, memberRole]);

  const loginWithGoogle = async () => {
    setActionError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setActionError(msg);
      }
    }
  };

  const logout = async () => {
    setActionError(null);
    await signOutUser();
  };

  const acceptInvitation = async (specialty = '') => {
    if (!firebaseUser || !pendingInvite) return;
    setActionError(null);
    const uid = firebaseUser.uid;
    const email = (firebaseUser.email || '').trim().toLowerCase();
    const displayName = sanitizeText(
      firebaseUser.displayName || email.split('@')[0] || 'Team Member',
      FIELD_LIMITS.displayNameMax
    );
    const photoUrl = sanitizeText(firebaseUser.photoURL || '', 500);
    const cleanSpecialty = sanitizeText(
      specialty || (pendingInvite.role === 'manager' ? 'Production Manager' : '3D Artist'),
      FIELD_LIMITS.specialtyMax
    );

    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'members', uid), {
      workspaceId: WORKSPACE_ID,
      uid,
      displayName,
      photoUrl,
      role: pendingInvite.role,
      specialty: cleanSpecialty,
      active: true,
      inviteId: pendingInvite.id,
      joinedAt: now,
      updatedAt: now,
    });

    batch.set(doc(db, 'memberPrivate', uid), {
      workspaceId: WORKSPACE_ID,
      uid,
      email,
      updatedAt: now,
    });

    batch.update(doc(db, 'invites', pendingInvite.id), {
      status: 'accepted',
      acceptedBy: uid,
      updatedAt: now,
    });

    try {
      await batch.commit();
      const memberSnap = await getDoc(doc(db, 'members', uid));
      if (memberSnap.exists()) {
        setCurrentMember({ id: memberSnap.id, ...(memberSnap.data() as Omit<Member, 'id'>) });
        setPendingInvite(null);
        setAccessState('ready');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `members/${uid}`);
    }
  };

  function stageModel(batch: ReturnType<typeof writeBatch>, input: CreateModelInput) {
    if (!currentMember?.active || !['owner', 'manager'].includes(currentMember.role)) {
      throw new Error('Task creation requires management access.');
    }
    const modelId = generateSafeId('model');
    const now = serverTimestamp();
    const cleanAssignedTo = sanitizeText(input.assignedTo, 128);
    const cleanAssignedName = cleanAssignedTo
      ? sanitizeText(input.assignedToName, FIELD_LIMITS.displayNameMax)
      : '';
    const initialStatus: ModelStatus = cleanAssignedTo ? 'In Progress' : 'Available';

    const thumb =
      input.thumbnailUrl ||
      (input.initialReferences.length > 0 ? input.initialReferences[0].imageUrl : '');

    batch.set(doc(db, 'models', modelId), {
      workspaceId: WORKSPACE_ID,
      name: sanitizeText(input.name, FIELD_LIMITS.modelNameMax),
      description: sanitizeText(input.description, FIELD_LIMITS.descriptionMax),
      category: input.category,
      priority: input.priority,
      status: initialStatus,
      thumbnailUrl: thumb.slice(0, FIELD_LIMITS.imageUrlMax),
      referenceCount: Math.min(input.initialReferences.length, FIELD_LIMITS.maxReferences),
      assignedTo: cleanAssignedTo,
      assignedToName: cleanAssignedName,
      deadline: sanitizeText(input.deadline, 32),
      progress: 0,
      modelingRequirements: sanitizeText(
        input.modelingRequirements,
        FIELD_LIMITS.modelingRequirementsMax
      ),
      polycount: sanitizeText(input.polycount, FIELD_LIMITS.polycountMax),
      textureRequirements: sanitizeText(
        input.textureRequirements,
        FIELD_LIMITS.textureRequirementsMax
      ),
      scaleAndNotes: sanitizeText(input.scaleAndNotes, FIELD_LIMITS.scaleAndNotesMax),
      createdBy: currentMember.uid,
      createdByName: currentMember.displayName,
      createdAt: now,
      updatedAt: now,
    });

    input.initialReferences.slice(0, 20).forEach((refItem, idx) => {
      const refId = generateSafeId(`ref${idx}`);
      batch.set(doc(db, 'models', modelId, 'references', refId), {
        workspaceId: WORKSPACE_ID,
        modelId,
        category: refItem.category,
        imageUrl: refItem.imageUrl.slice(0, FIELD_LIMITS.imageUrlMax),
        caption: sanitizeText(refItem.caption, FIELD_LIMITS.captionMax),
        order: idx,
        uploadedBy: currentMember.uid,
        uploadedByName: currentMember.displayName,
        createdAt: now,
        updatedAt: now,
      });
    });

    const actId = generateSafeId('act');
    batch.set(doc(db, 'models', modelId, 'activity', actId), {
      workspaceId: WORKSPACE_ID,
      modelId,
      kind: 'system',
      message: cleanAssignedName
        ? `Created task and assigned directly to ${cleanAssignedName}.`
        : 'Created task and published to the Available queue.',
      authorId: currentMember.uid,
      authorName: currentMember.displayName,
      authorRole: currentMember.role,
      createdAt: now,
    });

    return modelId;
  }

  const createModelBatch = async (inputs: CreateModelInput[]): Promise<string[]> => {
    if (!inputs.length || inputs.length > 8) throw new Error('Choose up to eight tasks per batch.');
    if (inputs.length > 1 && inputs.some(input => input.initialReferences.length !== 2)) {
      throw new Error('Each quick task needs two images.');
    }
    const batch = writeBatch(db);
    const ids = inputs.map(input => stageModel(batch, input));
    try {
      await batch.commit();
      return ids;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'models');
    }
  };

  const createModel = async (input: CreateModelInput) => (await createModelBatch([input]))[0];

  /**
   * Race-free atomic claim transaction preventing multiple modelers from claiming the same task.
   */
  const claimModel = async (modelId: string) => {
    if (!currentMember) throw new Error('Not authenticated');
    const modelRef = doc(db, 'models', modelId);
    const actId = generateSafeId('act');
    const actRef = doc(db, 'models', modelId, 'activity', actId);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(modelRef);
        if (!snap.exists()) {
          throw new Error('This model task no longer exists.');
        }
        const data = snap.data() as ModelTask;
        if (data.status !== 'Available' || data.assignedTo !== '') {
          throw new Error(
            data.assignedToName
              ? `Already claimed by ${data.assignedToName}.`
              : 'This task is no longer available.'
          );
        }

        const now = serverTimestamp();
        tx.update(modelRef, {
          status: 'In Progress',
          assignedTo: currentMember.uid,
          assignedToName: currentMember.displayName,
          updatedAt: now,
        });

        tx.set(actRef, {
          workspaceId: WORKSPACE_ID,
          modelId,
          kind: 'system',
          message: `${currentMember.displayName} claimed this task and moved it to In Progress.`,
          authorId: currentMember.uid,
          authorName: currentMember.displayName,
          authorRole: currentMember.role,
          createdAt: now,
        });
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('Already claimed') ||
          error.message.includes('no longer available') ||
          error.message.includes('no longer exists'))
      ) {
        setActionError(error.message);
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `models/${modelId}`);
    }
  };

  /**
   * Race-free atomic unclaim transaction allowing the assigned modeler to revert their claim
   * and return the task to the Available queue.
   */
  const unclaimModel = async (modelId: string) => {
    if (!currentMember) throw new Error('Not authenticated');
    const modelRef = doc(db, 'models', modelId);
    const actId = generateSafeId('act');
    const actRef = doc(db, 'models', modelId, 'activity', actId);

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(modelRef);
        if (!snap.exists()) {
          throw new Error('This model task no longer exists.');
        }
        const data = snap.data() as ModelTask;
        if (data.assignedTo !== currentMember.uid) {
          throw new Error('Only the assigned modeler can revert this claim.');
        }
        if (data.status !== 'In Progress' && data.status !== 'Revision Requested') {
          throw new Error('Tasks that are Under Review or Completed cannot be unclaimed.');
        }

        const now = serverTimestamp();
        tx.update(modelRef, {
          status: 'Available',
          assignedTo: '',
          assignedToName: '',
          progress: 0,
          updatedAt: now,
        });

        tx.set(actRef, {
          workspaceId: WORKSPACE_ID,
          modelId,
          kind: 'system',
          message: `${currentMember.displayName} reverted their claim and returned this task to Available.`,
          authorId: currentMember.uid,
          authorName: currentMember.displayName,
          authorRole: currentMember.role,
          createdAt: now,
        });
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('Only the assigned') ||
          error.message.includes('cannot be unclaimed') ||
          error.message.includes('no longer exists'))
      ) {
        setActionError(error.message);
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `models/${modelId}`);
    }
  };

  const updateModelAsManager: WorkspaceContextValue['updateModelAsManager'] = async (
    modelId,
    updates,
    activityLog
  ) => {
    if (!currentMember) throw new Error('Not authenticated');
    const modelRef = doc(db, 'models', modelId);
    const now = serverTimestamp();

    const sanitized: Record<string, unknown> = { updatedAt: now };
    if (updates.name !== undefined)
      sanitized.name = sanitizeText(updates.name, FIELD_LIMITS.modelNameMax);
    if (updates.description !== undefined)
      sanitized.description = sanitizeText(updates.description, FIELD_LIMITS.descriptionMax);
    if (updates.category !== undefined) sanitized.category = updates.category;
    if (updates.priority !== undefined) sanitized.priority = updates.priority;
    if (updates.status !== undefined) sanitized.status = updates.status;
    if (updates.thumbnailUrl !== undefined)
      sanitized.thumbnailUrl = updates.thumbnailUrl.slice(0, FIELD_LIMITS.imageUrlMax);
    if (updates.assignedTo !== undefined)
      sanitized.assignedTo = sanitizeText(updates.assignedTo, 128);
    if (updates.assignedToName !== undefined)
      sanitized.assignedToName = sanitizeText(updates.assignedToName, FIELD_LIMITS.displayNameMax);
    if (updates.deadline !== undefined) sanitized.deadline = sanitizeText(updates.deadline, 32);
    if (updates.progress !== undefined)
      sanitized.progress = Math.max(0, Math.min(100, Math.round(updates.progress)));
    if (updates.modelingRequirements !== undefined)
      sanitized.modelingRequirements = sanitizeText(
        updates.modelingRequirements,
        FIELD_LIMITS.modelingRequirementsMax
      );
    if (updates.polycount !== undefined)
      sanitized.polycount = sanitizeText(updates.polycount, FIELD_LIMITS.polycountMax);
    if (updates.textureRequirements !== undefined)
      sanitized.textureRequirements = sanitizeText(
        updates.textureRequirements,
        FIELD_LIMITS.textureRequirementsMax
      );
    if (updates.scaleAndNotes !== undefined)
      sanitized.scaleAndNotes = sanitizeText(updates.scaleAndNotes, FIELD_LIMITS.scaleAndNotesMax);

    try {
      if (activityLog) {
        const batch = writeBatch(db);
        batch.update(modelRef, sanitized);
        const actId = generateSafeId('act');
        batch.set(doc(db, 'models', modelId, 'activity', actId), {
          workspaceId: WORKSPACE_ID,
          modelId,
          kind: activityLog.kind,
          message: sanitizeText(activityLog.message, FIELD_LIMITS.messageMax),
          authorId: currentMember.uid,
          authorName: currentMember.displayName,
          authorRole: currentMember.role,
          createdAt: now,
        });
        await batch.commit();
      } else {
        await updateDoc(modelRef, sanitized);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `models/${modelId}`);
    }
  };

  const deleteModelTask = async (modelId: string) => {
    try {
      await deleteDoc(doc(db, 'models', modelId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `models/${modelId}`);
    }
  };

  const seedWorkspace = async () => {
    if (!currentMember || currentMember.role !== 'owner' || workspaceSeeded) return;
    await seedStarterStudioModels(currentMember);
    setWorkspaceSeeded(true);
  };

  const missingIndianCount = useMemo(() => {
    const existing = new Set(models.map((m) => m.id));
    return INDIAN_MODEL_IDS.filter((id) => !existing.has(id)).length;
  }, [models]);

  const addIndianPack = async (): Promise<number> => {
    if (!currentMember || (currentMember.role !== 'owner' && currentMember.role !== 'manager')) {
      return 0;
    }
    const existing = new Set(models.map((m) => m.id));
    return addIndianModelsPack(currentMember, existing);
  };

  const legacyNonIndianCount = useMemo(() => {
    const existing = new Set(models.map((m) => m.id));
    return LEGACY_NON_INDIAN_MODEL_IDS.filter((id) => existing.has(id)).length;
  }, [models]);

  const clearLegacyNonIndianModels = async (): Promise<number> => {
    if (!currentMember || (currentMember.role !== 'owner' && currentMember.role !== 'manager')) {
      return 0;
    }
    const existing = new Set(models.map((m) => m.id));
    return removeLegacyNonIndianModels(existing);
  };

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      firebaseUser,
      accessState,
      currentMember,
      pendingInvite,
      models,
      members,
      memberEmails,
      invites,
      invitesReady,
      workspaceSeeded,
      actionError,
      clearActionError: () => setActionError(null),
      loginWithGoogle,
      logout,
      acceptInvitation,
      createModel,
      createModelBatch,
      claimModel,
      unclaimModel,
      updateModelAsManager,
      deleteModelTask,
      seedWorkspace,
      missingIndianCount,
      addIndianPack,
      legacyNonIndianCount,
      clearLegacyNonIndianModels,
    }),
    [
      firebaseUser,
      accessState,
      currentMember,
      pendingInvite,
      models,
      members,
      memberEmails,
      invites,
      invitesReady,
      workspaceSeeded,
      actionError,
      missingIndianCount,
      legacyNonIndianCount,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
