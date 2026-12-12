/**
 * MODELBOARD Firestore Security Rules Verification Suite (Phase 0 TDD)
 * Documents and verifies all "Dirty Dozen" adversarial payloads against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: {
    uid: string;
    email: string;
    email_verified: boolean;
    role: 'uninvited' | 'modeler' | 'manager' | 'owner';
  };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Uninvited Member Self-Registration',
    actor: { uid: 'attacker_1', email: 'stranger@evil.com', email_verified: true, role: 'uninvited' },
    operation: 'create',
    path: '/members/attacker_1',
    payload: {
      workspaceId: 'studio-main',
      uid: 'attacker_1',
      displayName: 'Attacker',
      photoUrl: '',
      role: 'owner',
      specialty: '',
      active: true,
      inviteId: 'fake_invite',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'members.create requires bootstrapped owner email OR matching pending invite with getAfter accepted',
  },
  {
    id: 2,
    name: 'Role Privilege Escalation via Invite Tampering',
    actor: { uid: 'modeler_1', email: 'artist@studio.com', email_verified: true, role: 'modeler' },
    operation: 'create',
    path: '/members/modeler_1',
    payload: {
      workspaceId: 'studio-main',
      uid: 'modeler_1',
      displayName: 'Artist',
      photoUrl: '',
      role: 'manager',
      specialty: 'Hard Surface',
      active: true,
      inviteId: 'valid_modeler_invite',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'members.create enforces get(invite).data.role == incoming().role',
  },
  {
    id: 3,
    name: 'Spoofed Email Unverified Bootstrap',
    actor: { uid: 'spoof_1', email: 'ashutoshsinghsuper1234@gmail.com', email_verified: false, role: 'uninvited' },
    operation: 'create',
    path: '/members/spoof_1',
    payload: {
      workspaceId: 'studio-main',
      uid: 'spoof_1',
      displayName: 'Spoof',
      photoUrl: '',
      role: 'owner',
      specialty: '',
      active: true,
      inviteId: 'bootstrap',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isVerified() mandates request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Double-Claim Task Hijack',
    actor: { uid: 'modeler_b', email: 'b@studio.com', email_verified: true, role: 'modeler' },
    operation: 'update',
    path: '/models/model_01',
    payload: {
      status: 'In Progress',
      assignedTo: 'modeler_b',
      assignedToName: 'Modeler B',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'models.update Action 2 requires existing().status == "Available" && existing().assignedTo == ""',
  },
  {
    id: 5,
    name: 'Modeler Self-Approval to Completed',
    actor: { uid: 'modeler_a', email: 'a@studio.com', email_verified: true, role: 'modeler' },
    operation: 'update',
    path: '/models/model_01',
    payload: {
      status: 'Completed',
      progress: 100,
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'models.update Action 3 restricts incoming().status to ["In Progress", "Revision Requested", "Under Review"]',
  },
  {
    id: 6,
    name: 'Terminal State Tampering after Completion',
    actor: { uid: 'modeler_a', email: 'a@studio.com', email_verified: true, role: 'modeler' },
    operation: 'update',
    path: '/models/completed_model',
    payload: {
      progress: 50,
      status: 'In Progress',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'models.update Action 3 requires existing().status in ["In Progress", "Revision Requested"]',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Model Update',
    actor: { uid: 'manager_1', email: 'mgr@studio.com', email_verified: true, role: 'manager' },
    operation: 'update',
    path: '/models/model_01',
    payload: {
      name: 'Legit Edit',
      isVerifiedAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidModelTask() enforces data.keys().hasOnly(...) and Action 1 enforces affectedKeys().hasOnly(...)',
  },
  {
    id: 8,
    name: 'Path Variable ID Poisoning',
    actor: { uid: 'manager_1', email: 'mgr@studio.com', email_verified: true, role: 'manager' },
    operation: 'create',
    path: '/models/bad$id..with..spaces',
    payload: { name: 'Poisoned' },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'isValidId(modelId) requires ^[a-zA-Z0-9_\\-]+$ and size <= 128',
  },
  {
    id: 9,
    name: 'PII Cross-Read on memberPrivate',
    actor: { uid: 'modeler_a', email: 'a@studio.com', email_verified: true, role: 'modeler' },
    operation: 'get',
    path: '/memberPrivate/modeler_b',
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'memberPrivate.get restricts read to request.auth.uid == userId || isManagerOrOwner()',
  },
  {
    id: 10,
    name: 'Orphaned Subcollection Reference Write',
    actor: { uid: 'manager_1', email: 'mgr@studio.com', email_verified: true, role: 'manager' },
    operation: 'create',
    path: '/models/nonexistent_model/references/ref_01',
    payload: {
      workspaceId: 'studio-main',
      modelId: 'nonexistent_model',
      category: 'Front',
      imageUrl: '/src/assets/images/test.jpg',
      caption: 'Orphan',
      order: 0,
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'references.create verifies existsAfter(/databases/$(database)/documents/models/$(modelId))',
  },
  {
    id: 11,
    name: 'Identity Spoofing & Approval Forgery on Activity',
    actor: { uid: 'modeler_a', email: 'a@studio.com', email_verified: true, role: 'modeler' },
    operation: 'create',
    path: '/models/model_01/activity/act_01',
    payload: {
      workspaceId: 'studio-main',
      modelId: 'model_01',
      kind: 'approval',
      message: 'Approved myself',
      authorId: 'manager_1',
      authorName: 'Manager',
      authorRole: 'manager',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'activity.create enforces incoming().authorId == request.auth.uid and restricts kind "approval" to isManagerOrOwner()',
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery on Model Create',
    actor: { uid: 'manager_1', email: 'mgr@studio.com', email_verified: true, role: 'manager' },
    operation: 'create',
    path: '/models/model_forged',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcingGate: 'models.create mandates incoming().createdAt == request.time && incoming().updatedAt == request.time',
  },
];
