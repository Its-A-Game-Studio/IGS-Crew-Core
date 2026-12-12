import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  FIELD_LIMITS,
  type Member,
  type ModelCategory,
  type ModelPriority,
  type ModelStatus,
  type ReferenceCategory,
  WORKSPACE_ID,
} from '../types/models';

/**
 * Deterministic, rules-safe ID derived from a normalized email address.
 * Produces strictly lowercase hex ([0-9a-f]+), matching ^[a-zA-Z0-9_\-]+$ and <= 128 chars.
 */
export function emailToInviteId(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  const encoder = new TextEncoder();
  const bytes = encoder.encode(normalized);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  if (hex.length <= 120) {
    return `inv_${hex}`;
  }
  // Fallback deterministic FNV-1a 64-bit style digest if email exceeds 60 bytes
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `inv_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

/**
 * Compresses an uploaded image file client-side via Canvas into a compact JPEG data URL
 * guaranteed to fit cleanly within Firestore document & security rule bounds (<= 350,000 chars).
 */
export function compressImageFile(
  file: File,
  maxDimension = 960,
  initialQuality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#F5F5F0';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = initialQuality;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > FIELD_LIMITS.imageUrlMax && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length > FIELD_LIMITS.imageUrlMax) {
          // Downscale further if still large
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.round(width * 0.65);
          smallCanvas.height = Math.round(height * 0.65);
          const sCtx = smallCanvas.getContext('2d');
          if (sCtx) {
            sCtx.fillStyle = '#F5F5F0';
            sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
            sCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
            dataUrl = smallCanvas.toDataURL('image/jpeg', 0.65);
          }
        }

        if (dataUrl.length > FIELD_LIMITS.imageUrlMax) {
          reject(new Error('Image is too large even after compression. Please choose a smaller image.'));
          return;
        }

        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function formatShortDate(dateString: string): string {
  if (!dateString) return 'No deadline';
  const parsed = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateString;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTimestamp(ts: { toDate?: () => Date } | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  const d = ts.toDate();
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface StarterModelSpec {
  id: string;
  name: string;
  description: string;
  category: ModelCategory;
  priority: ModelPriority;
  status: ModelStatus;
  thumbnailUrl: string;
  deadline: string;
  progress: number;
  modelingRequirements: string;
  polycount: string;
  textureRequirements: string;
  scaleAndNotes: string;
  references: {
    category: ReferenceCategory;
    imageUrl: string;
    caption: string;
  }[];
}

export const LEGACY_NON_INDIAN_MODEL_IDS = [
  'model_kr6_robot_arm',
  'model_m2_rangefinder',
  'model_cantilever_chair',
  'model_survey_rover',
  'model_axial_turbine',
] as const;

/**
 * Deletes any previously seeded non-Indian starter models from Firestore in a single batch.
 */
export async function removeLegacyNonIndianModels(existingModelIds: Set<string>): Promise<number> {
  const toDelete = LEGACY_NON_INDIAN_MODEL_IDS.filter((id) => existingModelIds.has(id));
  if (toDelete.length === 0) return 0;

  const batch = writeBatch(db);
  for (const id of toDelete) {
    batch.delete(doc(db, 'models', id));
  }
  try {
    await batch.commit();
    return toDelete.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'models');
  }
}

/**
 * One-time explicit Owner action to populate the studio board with the 5 Indian 3D models.
 */
export async function seedStarterStudioModels(owner: Member): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const spec of INDIAN_STARTER_MODELS) {
    const modelRef = doc(db, 'models', spec.id);
    batch.set(modelRef, {
      workspaceId: WORKSPACE_ID,
      name: spec.name,
      description: spec.description,
      category: spec.category,
      priority: spec.priority,
      status: spec.status,
      thumbnailUrl: spec.thumbnailUrl,
      referenceCount: spec.references.length,
      assignedTo: '',
      assignedToName: '',
      deadline: spec.deadline,
      progress: spec.progress,
      modelingRequirements: spec.modelingRequirements,
      polycount: spec.polycount,
      textureRequirements: spec.textureRequirements,
      scaleAndNotes: spec.scaleAndNotes,
      createdBy: owner.uid,
      createdByName: owner.displayName,
      createdAt: now,
      updatedAt: now,
    });

    spec.references.forEach((refItem, idx) => {
      const refDoc = doc(collection(db, 'models', spec.id, 'references'), `ref_${idx + 1}`);
      batch.set(refDoc, {
        workspaceId: WORKSPACE_ID,
        modelId: spec.id,
        category: refItem.category,
        imageUrl: refItem.imageUrl,
        caption: refItem.caption,
        order: idx,
        uploadedBy: owner.uid,
        uploadedByName: owner.displayName,
        createdAt: now,
        updatedAt: now,
      });
    });

    const actDoc = doc(collection(db, 'models', spec.id, 'activity'), 'act_created');
    batch.set(actDoc, {
      workspaceId: WORKSPACE_ID,
      modelId: spec.id,
      kind: 'system',
      message: `Created Indian 3D brief "${spec.name}" with ${spec.references.length} studio reference.`,
      authorId: owner.uid,
      authorName: owner.displayName,
      authorRole: owner.role,
      createdAt: now,
    });
  }

  batch.set(doc(db, 'workspace', WORKSPACE_ID), {
    workspaceId: WORKSPACE_ID,
    seeded: true,
    updatedBy: owner.uid,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'models');
  }
}

export const INDIAN_STARTER_MODELS: StarterModelSpec[] = [
  {
    id: 'model_indian_autorickshaw',
    name: 'Mumbai Metro Auto Rickshaw (RE-3W)',
    description:
      'Iconic Indian three-wheeled urban commuter auto rickshaw with charcoal pressed-steel lower chassis, industrial yellow canvas canopy, tubular frame rails, and exposed front fork suspension.',
    category: 'Vehicle',
    priority: 'High',
    status: 'Available',
    thumbnailUrl: '/src/assets/images/model_indian_autorickshaw_1797010335910.jpg',
    deadline: '2026-12-26',
    progress: 0,
    modelingRequirements:
      'Clean game-ready hard-surface vehicle mesh with separate steerable front fork, rotating wheels, canvas roof ribs, and full passenger cabin interior.',
    polycount: '78,000 tris max (LOD0) / 22,000 tris (LOD1)',
    textureRequirements:
      '2x 4K PBR Metallic-Roughness sets: matte charcoal chassis with subtle edge wear, weathered yellow vinyl canopy with stitched folds, ribbed tire rubber, and chrome headlamp reflector.',
    scaleAndNotes:
      'Real-world metric (cm). Length 263cm, width 130cm, height 171cm. Forward axis +Z, all three tires seated cleanly on ground plane.',
    references: [
      {
        category: 'Front',
        imageUrl: '/src/assets/images/model_indian_autorickshaw_1797010335910.jpg',
        caption: 'Three-quarter studio view showing yellow canopy curvature, front wheel suspension, and cabin seats.',
      },
    ],
  },
  {
    id: 'model_indian_cruiser_moto',
    name: 'Classic 350 Single-Cylinder Cruiser',
    description:
      'Heritage Indian roadster motorcycle featuring a matte graphite teardrop fuel tank with hand-painted gold pinstripes, finned air-cooled engine block, chrome peashooter exhaust, and sprung leather saddle.',
    category: 'Vehicle',
    priority: 'High',
    status: 'Available',
    thumbnailUrl: '/src/assets/images/model_indian_motorcycle_1797010335897.jpg',
    deadline: '2026-12-30',
    progress: 0,
    modelingRequirements:
      'Hero-grade mechanical topology. Model true cylinder cooling fins, individual laced wire wheel spokes, dual rear shock springs, and separated handlebar controls for animation.',
    polycount: '95,000 tris max (hero showcase)',
    textureRequirements:
      '2x 4K UDIM PBR maps. Satin graphite enamel with metallic gold pin-striping, brushed cast-aluminum crankcase, chrome exhaust with subtle heat tint, and stitched tan saddle leather.',
    scaleAndNotes:
      'Length 214cm, wheelbase 139cm, seat height 80cm. Pivot at center ground contact beneath frame cradle, side-stand rigged separately.',
    references: [
      {
        category: 'Side',
        imageUrl: '/src/assets/images/model_indian_motorcycle_1797010335897.jpg',
        caption: 'Three-quarter profile showcasing engine fin spacing, spoked wheels, and sprung saddle geometry.',
      },
    ],
  },
  {
    id: 'model_indian_jharokha_arch',
    name: 'Jaipur Sandstone Jharokha Balcony',
    description:
      'Ornate Rajasthani projecting palace balcony module featuring scalloped cusped arches, carved sandstone jali lattice screens, sculpted elephant & lotus corbel brackets, and a fluted chhatri dome.',
    category: 'Architecture',
    priority: 'Medium',
    status: 'Available',
    thumbnailUrl: '/src/assets/images/model_indian_jharokha_1797010335885.jpg',
    deadline: '2027-01-05',
    progress: 0,
    modelingRequirements:
      'Modular architectural asset built on a 25cm wall grid snap. Keep major arch moldings and dome ribs as real geometry; bake intricate jali relief and carved elephant brackets from a high-poly sculpt.',
    polycount: '55,000 tris max (modular hero facade)',
    textureRequirements:
      '2x 4K PBR maps (BaseColor, Roughness, Normal, AO, Opacity mask for jali lattice cutouts). Warm Dholpur / Jaisalmer sandstone with crevice dust and subtle weathering.',
    scaleAndNotes:
      'Width 320cm, height 360cm, projection depth 95cm. Back wall mounting face strictly aligned to local Y=0 plane for clean facade placement.',
    references: [
      {
        category: 'Front',
        imageUrl: '/src/assets/images/model_indian_jharokha_1797010335885.jpg',
        caption: 'Three-quarter elevation showing cusped arches, jali screen pattern, and lotus-elephant brackets.',
      },
    ],
  },
  {
    id: 'model_indian_kuthuvilakku',
    name: 'Thanjavur Brass Kuthuvilakku Temple Lamp',
    description:
      'Traditional South Indian standing brass oil lamp with five-wick scalloped thagali bowl, turned tiered pedestal column, engraved base ring, and sculpted Annapakshi peacock finial.',
    category: 'Prop',
    priority: 'Medium',
    status: 'Available',
    thumbnailUrl: '/src/assets/images/model_indian_diya_1797010336803.jpg',
    deadline: '2026-12-29',
    progress: 0,
    modelingRequirements:
      'Symmetrical lathe-turned pedestal with clean radial quad loops; sculpt organic peacock feather engravings and petal border reliefs in high-poly and bake clean tangent-space normals.',
    polycount: '28,000 tris max',
    textureRequirements:
      '1x 4K PBR Metallic-Roughness set. Hand-cast aged brass (metalness 0.92, varied roughness 0.24–0.52) with darkened patina in recessed floral carvings and soot-charred wick spouts.',
    scaleAndNotes:
      'Height 62cm, base diameter 21cm. Include 5 clean empty socket locators at each oil spout tip for flame VFX attachment.',
    references: [
      {
        category: 'Front',
        imageUrl: '/src/assets/images/model_indian_diya_1797010336803.jpg',
        caption: 'Front elevation highlighting turned brass proportions, five wick spouts, and peacock crest.',
      },
    ],
  },
  {
    id: 'model_indian_classical_sitar',
    name: 'Varanasi Concert Classical Sitar',
    description:
      'Handcrafted North Indian concert Sitar with seasoned tumba gourd resonator, carved dark teakwood dandi neck, ivory-tone floral celluloid inlays, curved brass pardas (frets), and turned khunti tuning pegs.',
    category: 'Prop',
    priority: 'Low',
    status: 'Available',
    thumbnailUrl: '/src/assets/images/model_indian_sitar_1797010336897.jpg',
    deadline: '2027-01-10',
    progress: 0,
    modelingRequirements:
      'Hero close-up prop with optional wooden display stand as a separate sub-mesh. Model curved brass frets, jawari bone bridge, and sympathetic string pegs cleanly.',
    polycount: '36,000 tris max (including stand)',
    textureRequirements:
      '1x 4K PBR set. Gloss-varnished seasoned gourd, deep carved teakwood grain, matte bone inlays, and satin brushed brass frets.',
    scaleAndNotes:
      'Overall instrument length 124cm, main gourd diameter 35cm. Provide pivot both at instrument base and stand floor contact.',
    references: [
      {
        category: 'Front',
        imageUrl: '/src/assets/images/model_indian_sitar_1797010336897.jpg',
        caption: 'Three-quarter studio view displaying tumba resonator floral inlays, brass frets, and teak stand.',
      },
    ],
  },
];

export const INDIAN_MODEL_IDS = INDIAN_STARTER_MODELS.map((m) => m.id);

/**
 * Adds any missing Indian 3D production models to the live board in a single atomic batch.
 * Safe for Owner and Managers to invoke once without creating duplicates.
 */
export async function addIndianModelsPack(
  member: Member,
  existingModelIds: Set<string>
): Promise<number> {
  const toCreate = INDIAN_STARTER_MODELS.filter((spec) => !existingModelIds.has(spec.id));
  if (toCreate.length === 0) return 0;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const spec of toCreate) {
    const modelRef = doc(db, 'models', spec.id);
    batch.set(modelRef, {
      workspaceId: WORKSPACE_ID,
      name: spec.name,
      description: spec.description,
      category: spec.category,
      priority: spec.priority,
      status: spec.status,
      thumbnailUrl: spec.thumbnailUrl,
      referenceCount: spec.references.length,
      assignedTo: '',
      assignedToName: '',
      deadline: spec.deadline,
      progress: spec.progress,
      modelingRequirements: spec.modelingRequirements,
      polycount: spec.polycount,
      textureRequirements: spec.textureRequirements,
      scaleAndNotes: spec.scaleAndNotes,
      createdBy: member.uid,
      createdByName: member.displayName,
      createdAt: now,
      updatedAt: now,
    });

    spec.references.forEach((refItem, idx) => {
      const refDoc = doc(collection(db, 'models', spec.id, 'references'), `ref_${idx + 1}`);
      batch.set(refDoc, {
        workspaceId: WORKSPACE_ID,
        modelId: spec.id,
        category: refItem.category,
        imageUrl: refItem.imageUrl,
        caption: refItem.caption,
        order: idx,
        uploadedBy: member.uid,
        uploadedByName: member.displayName,
        createdAt: now,
        updatedAt: now,
      });
    });

    const actDoc = doc(collection(db, 'models', spec.id, 'activity'), 'act_created');
    batch.set(actDoc, {
      workspaceId: WORKSPACE_ID,
      modelId: spec.id,
      kind: 'system',
      message: `Added Indian 3D brief "${spec.name}" with ${spec.references.length} studio reference.`,
      authorId: member.uid,
      authorName: member.displayName,
      authorRole: member.role,
      createdAt: now,
    });
  }

  try {
    await batch.commit();
    return toCreate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'models');
  }
}
