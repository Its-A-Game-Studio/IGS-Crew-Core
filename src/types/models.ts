import type { Timestamp } from 'firebase/firestore';

export const WORKSPACE_ID = 'studio-main';
export const BOOTSTRAPPED_OWNER_EMAIL = 'ashutoshsinghsuper1234@gmail.com';

export type UserRole = 'owner' | 'manager' | 'modeler';

export type ModelCategory =
  | 'Hard Surface'
  | 'Vehicle'
  | 'Furniture'
  | 'Prop'
  | 'Architecture'
  | 'Character'
  | 'Industrial';

export type ModelPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ModelStatus =
  | 'Available'
  | 'In Progress'
  | 'Under Review'
  | 'Revision Requested'
  | 'Completed';

export type ReferenceCategory = 'Front' | 'Side' | 'Rear' | 'Top' | 'Detail';

export type ProgressUpdateType =
  | 'WIP Update'
  | 'WIP Screenshot'
  | 'Preview Render'
  | 'Final Submission';

export type ActivityKind = 'comment' | 'feedback' | 'revision' | 'approval' | 'system';

export const MODEL_CATEGORIES: ModelCategory[] = [
  'Hard Surface',
  'Vehicle',
  'Furniture',
  'Prop',
  'Architecture',
  'Character',
  'Industrial',
];

export const MODEL_PRIORITIES: ModelPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export const MODEL_STATUSES: ModelStatus[] = [
  'Available',
  'In Progress',
  'Under Review',
  'Revision Requested',
  'Completed',
];

export const REFERENCE_CATEGORIES: ReferenceCategory[] = [
  'Front',
  'Side',
  'Rear',
  'Top',
  'Detail',
];

export const PROGRESS_UPDATE_TYPES: ProgressUpdateType[] = [
  'WIP Update',
  'WIP Screenshot',
  'Preview Render',
  'Final Submission',
];

/**
 * Validation limits mirrored verbatim from firebase-blueprint.json & firestore.rules
 */
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMax: 80,
  specialtyMax: 80,
  emailMax: 254,
  modelNameMax: 120,
  descriptionMax: 2000,
  modelingRequirementsMax: 1500,
  polycountMax: 200,
  textureRequirementsMax: 1000,
  scaleAndNotesMax: 1000,
  captionMax: 240,
  noteMax: 1500,
  messageMax: 1500,
  imageUrlMax: 350000,
  maxReferences: 100,
} as const;

export interface Member {
  id: string;
  workspaceId: string;
  uid: string;
  displayName: string;
  photoUrl: string;
  role: UserRole;
  specialty: string;
  active: boolean;
  inviteId: string;
  joinedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface MemberPrivate {
  id: string;
  workspaceId: string;
  uid: string;
  email: string;
  updatedAt: Timestamp | null;
}

export interface Invite {
  id: string;
  workspaceId: string;
  email: string;
  role: 'manager' | 'modeler';
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  invitedByName: string;
  acceptedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ModelTask {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  category: ModelCategory;
  priority: ModelPriority;
  status: ModelStatus;
  thumbnailUrl: string;
  referenceCount: number;
  assignedTo: string;
  assignedToName: string;
  deadline: string;
  progress: number;
  modelingRequirements: string;
  polycount: string;
  textureRequirements: string;
  scaleAndNotes: string;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ModelReference {
  id: string;
  workspaceId: string;
  modelId: string;
  category: ReferenceCategory;
  imageUrl: string;
  caption: string;
  order: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProgressUpdate {
  attachment?: {
    fileName: string;
    size: number;
    triangles: number;
    materials: number;
    detected: string[];
    textures: string[];
  };
  id: string;
  workspaceId: string;
  modelId: string;
  type: ProgressUpdateType;
  note: string;
  progress: number;
  imageUrl: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  createdAt: Timestamp | null;
}

export interface ActivityItem {
  id: string;
  workspaceId: string;
  modelId: string;
  kind: ActivityKind;
  message: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  createdAt: Timestamp | null;
}
