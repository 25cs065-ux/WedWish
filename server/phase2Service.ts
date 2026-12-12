import crypto from 'node:crypto';
import { Timestamp, type Firestore, type Query } from 'firebase-admin/firestore';
import {
  GIFT_CATEGORIES,
  GIFT_PRIORITIES,
  PRESET_THANK_YOU_MESSAGES,
  VALIDATION_RULES,
  isSafeHttpUrl,
  normalizeGiftPlanStatus,
  type AiConflictDecisionInput,
  type ConflictLevel,
  type CoupleReservationView,
  type CoupleSuggestionView,
  type CreateGiftInput,
  type CreateSuggestionInput,
  type GiftCategory,
  type GiftPriority,
  type GiftStatus,
  type GiftSuggestion,
  type GiftVisibility,
  type GuestReservationView,
  type PublicGift,
  type ReservationRecord,
  type ReservationStatus,
  type SuggestionStatus,
  type UpdateGiftInput,
  type UpdateSuggestionInput,
  type WishlistGift,
} from '../src/types/wedwish.ts';

export const CONFLICT_RESERVATION_MESSAGE =
  'This gift has just been reserved by another guest. Please choose another gift.';

export class Phase2Error extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'Phase2Error';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface QueryFilter {
  field: string;
  op: '==' | 'in';
  value: unknown;
}

export interface StoreDocument {
  id: string;
  data: Record<string, unknown>;
}

export interface Phase2Transaction {
  getDoc(path: string): Promise<Record<string, unknown> | null>;
  queryCollection(collectionPath: string, filters?: QueryFilter[]): Promise<StoreDocument[]>;
  setDoc(path: string, data: Record<string, unknown>): void;
  updateDoc(path: string, data: Record<string, unknown>): void;
  deleteDoc(path: string): void;
}

export interface Phase2Store {
  now(): unknown;
  getDoc(path: string): Promise<Record<string, unknown> | null>;
  queryCollection(collectionPath: string, filters?: QueryFilter[]): Promise<StoreDocument[]>;
  setDoc(path: string, data: Record<string, unknown>): Promise<void>;
  updateDoc(path: string, data: Record<string, unknown>): Promise<void>;
  deleteDoc(path: string): Promise<void>;
  runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T>;
}

function buildAdminQuery(db: Firestore, collectionPath: string, filters?: QueryFilter[]): Query {
  let query: Query = db.collection(collectionPath);
  if (filters) {
    for (const f of filters) {
      query = query.where(f.field, f.op, f.value);
    }
  }
  return query;
}

function isPermissionDeniedError(err: unknown): boolean {
  const grpcErr = err as { code?: number | string; message?: string } | null;
  const msg = grpcErr?.message || (err instanceof Error ? err.message : '');
  return (
    grpcErr?.code === 7 ||
    grpcErr?.code === 'permission-denied' ||
    msg.includes('PERMISSION_DENIED')
  );
}

async function withTransientIamRetry<T>(op: () => Promise<T>): Promise<T> {
  const maxAttempts = 3;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await op();
    } catch (err) {
      lastError = err;
      if (!isPermissionDeniedError(err) || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 250));
    }
  }
  throw lastError;
}

export function createAdminFirestoreStore(db: Firestore): Phase2Store {
  return {
    now: () => Timestamp.now(),
    async getDoc(docPath: string) {
      return withTransientIamRetry(async () => {
        const snap = await db.doc(docPath).get();
        return snap.exists ? ((snap.data() as Record<string, unknown>) ?? null) : null;
      });
    },
    async queryCollection(collectionPath: string, filters?: QueryFilter[]) {
      return withTransientIamRetry(async () => {
        const snap = await buildAdminQuery(db, collectionPath, filters).get();
        return snap.docs.map((d) => ({
          id: d.id,
          data: d.data() as Record<string, unknown>,
        }));
      });
    },
    async setDoc(docPath: string, data: Record<string, unknown>) {
      await withTransientIamRetry(() => db.doc(docPath).set(data));
    },
    async updateDoc(docPath: string, data: Record<string, unknown>) {
      await withTransientIamRetry(() => db.doc(docPath).update(data));
    },
    async deleteDoc(docPath: string) {
      await withTransientIamRetry(() => db.doc(docPath).delete());
    },
    async runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T> {
      return withTransientIamRetry(() =>
        db.runTransaction(async (adminTx) => {
          const txAdapter: Phase2Transaction = {
            async getDoc(docPath: string) {
              const snap = await adminTx.get(db.doc(docPath));
              return snap.exists ? ((snap.data() as Record<string, unknown>) ?? null) : null;
            },
            async queryCollection(collectionPath: string, filters?: QueryFilter[]) {
              const snap = await adminTx.get(buildAdminQuery(db, collectionPath, filters));
              return snap.docs.map((d) => ({
                id: d.id,
                data: d.data() as Record<string, unknown>,
              }));
            },
            setDoc(docPath: string, data: Record<string, unknown>) {
              adminTx.set(db.doc(docPath), data);
            },
            updateDoc(docPath: string, data: Record<string, unknown>) {
              adminTx.update(db.doc(docPath), data);
            },
            deleteDoc(docPath: string) {
              adminTx.delete(db.doc(docPath));
            },
          };
          return fn(txAdapter);
        }),
      );
    },
  };
}

function toIsoString(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

function compareIsoDesc(a: string | null | undefined, b: string | null | undefined): number {
  const ta = a ? Date.parse(a) : 0;
  const tb = b ? Date.parse(b) : 0;
  return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
}

function generateEntityId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}

function assertValidId(value: string, label: string): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned || cleaned.length > 128 || !VALIDATION_RULES.ID_PATTERN.test(cleaned)) {
    throw new Phase2Error(400, 'INVALID_ID', `Invalid ${label}.`);
  }
  return cleaned;
}

function validateCategory(raw: unknown): GiftCategory {
  if (typeof raw !== 'string' || !(GIFT_CATEGORIES as readonly string[]).includes(raw)) {
    throw new Phase2Error(400, 'INVALID_CATEGORY', 'Please select a valid gift category.');
  }
  return raw as GiftCategory;
}

function validatePriority(raw: unknown): GiftPriority {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string' || !(GIFT_PRIORITIES as readonly string[]).includes(raw)) {
    throw new Phase2Error(400, 'INVALID_PRIORITY', 'Priority must be High, Medium, Low, or empty.');
  }
  return raw as GiftPriority;
}

function validateVisibility(raw: unknown): GiftVisibility {
  if (raw === undefined || raw === null || raw === '') return 'PUBLIC';
  if (raw !== 'PUBLIC' && raw !== 'HIDDEN') {
    throw new Phase2Error(400, 'INVALID_VISIBILITY', 'Visibility must be PUBLIC or HIDDEN.');
  }
  return raw;
}

function validateEstimatedPrice(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > VALIDATION_RULES.GIFT_PRICE_MAX) {
    throw new Phase2Error(
      400,
      'INVALID_PRICE',
      'Estimated price must be a valid non-negative number.',
    );
  }
  return Math.round(num);
}

function validateOptionalUrl(raw: unknown, label: string): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new Phase2Error(400, 'INVALID_URL', `${label} must be a valid http or https URL.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!isSafeHttpUrl(trimmed)) {
    throw new Phase2Error(400, 'INVALID_URL', `${label} must be a valid http or https URL.`);
  }
  return trimmed;
}

function validateText(
  raw: unknown,
  label: string,
  minLen: number,
  maxLen: number,
): string {
  if (raw === undefined || raw === null) {
    if (minLen > 0) {
      throw new Phase2Error(400, 'INVALID_INPUT', `${label} is required.`);
    }
    return '';
  }
  if (typeof raw !== 'string') {
    throw new Phase2Error(400, 'INVALID_INPUT', `${label} must be text.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new Phase2Error(
      400,
      'INVALID_INPUT',
      `${label} must be between ${minLen} and ${maxLen} characters.`,
    );
  }
  return trimmed;
}

function isCoupleMemberDoc(wedding: Record<string, unknown>, uid: string): boolean {
  if (wedding.createdBy === uid) return true;
  if (wedding.partnerUid === uid && uid.length > 0) return true;
  if (Array.isArray(wedding.memberIds) && wedding.memberIds.includes(uid)) return true;
  return false;
}

function getHideReservedGiftsSetting(wedding: Record<string, unknown>): boolean {
  const settings = wedding.settings;
  if (
    settings &&
    typeof settings === 'object' &&
    'hideReservedGifts' in settings &&
    typeof (settings as { hideReservedGifts?: unknown }).hideReservedGifts === 'boolean'
  ) {
    return (settings as { hideReservedGifts: boolean }).hideReservedGifts;
  }
  // Surprise Mode defaults to ON (true) for all weddings.
  return true;
}

function serializeWishlistGift(id: string, data: Record<string, unknown>): WishlistGift {
  return {
    giftId: typeof data.giftId === 'string' ? data.giftId : id,
    weddingId: String(data.weddingId || ''),
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: (data.category as GiftCategory) || 'Other',
    estimatedPrice: typeof data.estimatedPrice === 'number' ? data.estimatedPrice : null,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    productUrl: typeof data.productUrl === 'string' ? data.productUrl : '',
    priority: (data.priority as GiftPriority) || '',
    visibility: (data.visibility as GiftVisibility) || 'PUBLIC',
    status: (data.status as GiftStatus) || 'AVAILABLE',
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function serializePublicGift(id: string, data: Record<string, unknown>): PublicGift {
  // Explicitly whitelist ONLY safe public fields — never include guest or reservation data.
  return {
    giftId: typeof data.giftId === 'string' ? data.giftId : id,
    weddingId: String(data.weddingId || ''),
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: (data.category as GiftCategory) || 'Other',
    estimatedPrice: typeof data.estimatedPrice === 'number' ? data.estimatedPrice : null,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    productUrl: typeof data.productUrl === 'string' ? data.productUrl : '',
    priority: (data.priority as GiftPriority) || '',
    status: (data.status as GiftStatus) || 'AVAILABLE',
  };
}

function sanitizeOptionalAiMetadata(
  input: AiConflictDecisionInput | undefined,
  now: unknown,
): Record<string, unknown> {
  if (!input) return {};
  const meta: Record<string, unknown> = {};
  if (
    input.aiConflictLevel === 'duplicate' ||
    input.aiConflictLevel === 'similar' ||
    input.aiConflictLevel === 'none'
  ) {
    meta.aiConflictLevel = input.aiConflictLevel;
    meta.aiCheckedAt = now;
  }
  if (typeof input.aiMatchingGift === 'string') {
    const trimmed = input.aiMatchingGift.trim().slice(0, VALIDATION_RULES.GIFT_TITLE_MAX);
    meta.aiMatchingGift = trimmed || null;
  } else if (input.aiMatchingGift === null && 'aiConflictLevel' in meta) {
    meta.aiMatchingGift = null;
  }
  if (typeof input.aiWarningAccepted === 'boolean') {
    meta.aiWarningAccepted = input.aiWarningAccepted;
  }
  return meta;
}

function validatePresetThankYou(value: unknown): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!(PRESET_THANK_YOU_MESSAGES as readonly string[]).includes(clean)) {
    throw new Phase2Error(
      400,
      'INVALID_THANK_YOU_PRESET',
      'Please choose one of the preset thank-you messages.',
    );
  }
  return clean;
}

function serializeSuggestion(id: string, data: Record<string, unknown>): GiftSuggestion {
  const aiLevel =
    data.aiConflictLevel === 'duplicate' ||
    data.aiConflictLevel === 'similar' ||
    data.aiConflictLevel === 'none'
      ? (data.aiConflictLevel as ConflictLevel)
      : null;

  return {
    suggestionId: typeof data.suggestionId === 'string' ? data.suggestionId : id,
    weddingId: String(data.weddingId || ''),
    giftName: String(data.giftName || ''),
    category: (data.category as GiftCategory) || 'Other',
    estimatedPrice: typeof data.estimatedPrice === 'number' ? data.estimatedPrice : null,
    description: String(data.description || ''),
    productUrl: typeof data.productUrl === 'string' ? data.productUrl : '',
    suggestedBy: String(data.suggestedBy || ''),
    status: normalizeGiftPlanStatus(data.status) satisfies SuggestionStatus,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    receivedAt: toIsoString(data.receivedAt),
    cancelledAt: toIsoString(data.cancelledAt),
    thankYouMessage: typeof data.thankYouMessage === 'string' ? data.thankYouMessage : null,
    thankYouSentAt: toIsoString(data.thankYouSentAt),
    aiConflictLevel: aiLevel,
    aiMatchingGift: typeof data.aiMatchingGift === 'string' ? data.aiMatchingGift : null,
    aiWarningAccepted:
      typeof data.aiWarningAccepted === 'boolean' ? data.aiWarningAccepted : undefined,
    aiCheckedAt: toIsoString(data.aiCheckedAt),
  };
}

function serializeReservation(id: string, data: Record<string, unknown>): ReservationRecord {
  const aiLevel =
    data.aiConflictLevel === 'duplicate' ||
    data.aiConflictLevel === 'similar' ||
    data.aiConflictLevel === 'none'
      ? (data.aiConflictLevel as ConflictLevel)
      : null;

  return {
    reservationId: typeof data.reservationId === 'string' ? data.reservationId : id,
    weddingId: String(data.weddingId || ''),
    giftId: String(data.giftId || ''),
    guestId: String(data.guestId || ''),
    status: normalizeGiftPlanStatus(data.status) satisfies ReservationStatus,
    reservedAt: toIsoString(data.reservedAt),
    receivedAt: toIsoString(data.receivedAt),
    cancelledAt: toIsoString(data.cancelledAt),
    thankYouMessage: typeof data.thankYouMessage === 'string' ? data.thankYouMessage : null,
    thankYouSentAt: toIsoString(data.thankYouSentAt),
    aiConflictLevel: aiLevel,
    aiMatchingGift: typeof data.aiMatchingGift === 'string' ? data.aiMatchingGift : null,
    aiWarningAccepted:
      typeof data.aiWarningAccepted === 'boolean' ? data.aiWarningAccepted : undefined,
    aiCheckedAt: toIsoString(data.aiCheckedAt),
  };
}

export class Phase2Service {
  private readonly store: Phase2Store;

  constructor(store: Phase2Store) {
    this.store = store;
  }

  private async assertCoupleMember(
    weddingId: string,
    uid: string,
  ): Promise<Record<string, unknown>> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const wedding = await this.store.getDoc(`weddings/${cleanWeddingId}`);
    if (!wedding) {
      throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
    }
    if (!isCoupleMemberDoc(wedding, uid)) {
      throw new Phase2Error(
        403,
        'COUPLE_ACCESS_REQUIRED',
        'Only members of this wedding couple can perform this action.',
      );
    }
    return wedding;
  }

  private async assertJoinedGuest(
    weddingId: string,
    uid: string,
  ): Promise<{ wedding: Record<string, unknown>; guest: Record<string, unknown> }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const wedding = await this.store.getDoc(`weddings/${cleanWeddingId}`);
    if (!wedding) {
      throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
    }
    const guest = await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${uid}`);
    if (!guest) {
      throw new Phase2Error(
        403,
        'GUEST_MEMBERSHIP_REQUIRED',
        'Please join this wedding celebration first to continue.',
      );
    }
    return { wedding, guest };
  }

  // ============================================================================
  // Couple Operations
  // ============================================================================

  async createGift(
    weddingId: string,
    uid: string,
    input: CreateGiftInput,
  ): Promise<WishlistGift> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const title = validateText(
      input.title,
      'Gift title',
      VALIDATION_RULES.GIFT_TITLE_MIN,
      VALIDATION_RULES.GIFT_TITLE_MAX,
    );
    const description = validateText(
      input.description ?? '',
      'Description',
      0,
      VALIDATION_RULES.GIFT_DESCRIPTION_MAX,
    );
    const category = validateCategory(input.category);
    const estimatedPrice = validateEstimatedPrice(input.estimatedPrice);
    const imageUrl = validateOptionalUrl(input.imageUrl, 'Image URL');
    const productUrl = validateOptionalUrl(input.productUrl, 'Product URL');
    const priority = validatePriority(input.priority);
    const visibility = validateVisibility(input.visibility);

    const giftId = generateEntityId('GFT');
    const now = this.store.now();

    const record: Record<string, unknown> = {
      giftId,
      weddingId: cleanWeddingId,
      title,
      description,
      category,
      estimatedPrice,
      imageUrl,
      productUrl,
      priority,
      visibility,
      status: 'AVAILABLE' satisfies GiftStatus,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.setDoc(`weddings/${cleanWeddingId}/gifts/${giftId}`, record);
    return serializeWishlistGift(giftId, record);
  }

  async getCoupleGifts(weddingId: string, uid: string): Promise<WishlistGift[]> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const docs = await this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`);
    return docs
      .map((d) => serializeWishlistGift(d.id, d.data))
      .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt));
  }

  async updateGift(
    weddingId: string,
    giftId: string,
    uid: string,
    input: UpdateGiftInput,
  ): Promise<WishlistGift> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanGiftId = assertValidId(giftId, 'Gift ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const giftPath = `weddings/${cleanWeddingId}/gifts/${cleanGiftId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(giftPath);
      if (!existing) {
        throw new Phase2Error(404, 'GIFT_NOT_FOUND', 'Wishlist gift not found.');
      }

      const currentStatus = String(existing.status || 'AVAILABLE') as GiftStatus;
      const patch: Record<string, unknown> = {};
      const hasDetailEdit =
        input.title !== undefined ||
        input.description !== undefined ||
        input.category !== undefined ||
        input.estimatedPrice !== undefined ||
        input.imageUrl !== undefined ||
        input.productUrl !== undefined ||
        input.priority !== undefined;

      if ((currentStatus === 'RESERVED' || currentStatus === 'COMPLETED') && hasDetailEdit) {
        throw new Phase2Error(
          409,
          'GIFT_IS_RESERVED',
          'A gift planned or received from a guest cannot be edited.',
        );
      }

      if (input.title !== undefined) {
        patch.title = validateText(
          input.title,
          'Gift title',
          VALIDATION_RULES.GIFT_TITLE_MIN,
          VALIDATION_RULES.GIFT_TITLE_MAX,
        );
      }
      if (input.description !== undefined) {
        patch.description = validateText(
          input.description,
          'Description',
          0,
          VALIDATION_RULES.GIFT_DESCRIPTION_MAX,
        );
      }
      if (input.category !== undefined) {
        patch.category = validateCategory(input.category);
      }
      if (input.estimatedPrice !== undefined) {
        patch.estimatedPrice = validateEstimatedPrice(input.estimatedPrice);
      }
      if (input.imageUrl !== undefined) {
        patch.imageUrl = validateOptionalUrl(input.imageUrl, 'Image URL');
      }
      if (input.productUrl !== undefined) {
        patch.productUrl = validateOptionalUrl(input.productUrl, 'Product URL');
      }
      if (input.priority !== undefined) {
        patch.priority = validatePriority(input.priority);
      }
      if (input.visibility !== undefined) {
        patch.visibility = validateVisibility(input.visibility);
      }

      const now = this.store.now();

      if (input.status !== undefined && input.status !== currentStatus) {
        const nextStatus = input.status;
        if (!['AVAILABLE', 'RESERVED', 'COMPLETED', 'UNAVAILABLE'].includes(nextStatus)) {
          throw new Phase2Error(400, 'INVALID_STATUS', 'Invalid gift status.');
        }
        if (nextStatus === 'RESERVED') {
          throw new Phase2Error(
            400,
            'INVALID_STATUS_TRANSITION',
            'Gifts can only become RESERVED when planned by a guest.',
          );
        }
        if (currentStatus === 'RESERVED' && nextStatus !== 'COMPLETED') {
          throw new Phase2Error(
            409,
            'GIFT_IS_RESERVED',
            'This gift is planned by a guest. Tick Received once it arrives, or wait for the guest to change their plan.',
          );
        }

        // When marking a gift COMPLETED (Received), also mark any planned reservation as RECEIVED.
        if (nextStatus === 'COMPLETED') {
          const giftReservations = await tx.queryCollection('reservations', [
            { field: 'weddingId', op: '==', value: cleanWeddingId },
            { field: 'giftId', op: '==', value: cleanGiftId },
          ]);
          for (const resDoc of giftReservations) {
            if (normalizeGiftPlanStatus(resDoc.data.status) === 'PLANNED_WITH_LOVE') {
              tx.updateDoc(`reservations/${resDoc.id}`, {
                status: 'RECEIVED' satisfies ReservationStatus,
                receivedAt: now,
              });
            }
          }
        }

        patch.status = nextStatus;
      }

      patch.updatedAt = now;
      tx.updateDoc(giftPath, patch);

      return serializeWishlistGift(cleanGiftId, { ...existing, ...patch });
    });
  }

  async deleteGift(
    weddingId: string,
    giftId: string,
    uid: string,
  ): Promise<{ deleted: true; giftId: string }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanGiftId = assertValidId(giftId, 'Gift ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const giftPath = `weddings/${cleanWeddingId}/gifts/${cleanGiftId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(giftPath);
      if (!existing) {
        throw new Phase2Error(404, 'GIFT_NOT_FOUND', 'Wishlist gift not found.');
      }

      if (existing.status === 'RESERVED' || existing.status === 'COMPLETED') {
        throw new Phase2Error(
          409,
          'CANNOT_DELETE_RESERVED_GIFT',
          'Gifts planned or received from a guest cannot be deleted.',
        );
      }

      const giftReservations = await tx.queryCollection('reservations', [
        { field: 'weddingId', op: '==', value: cleanWeddingId },
        { field: 'giftId', op: '==', value: cleanGiftId },
      ]);
      const hasActiveOrReceived = giftReservations.some((r) => {
        const st = normalizeGiftPlanStatus(r.data.status);
        return st === 'PLANNED_WITH_LOVE' || st === 'RECEIVED';
      });
      if (hasActiveOrReceived) {
        throw new Phase2Error(
          409,
          'CANNOT_DELETE_RESERVED_GIFT',
          'Gifts planned or received from a guest cannot be deleted.',
        );
      }

      tx.deleteDoc(giftPath);
      return { deleted: true, giftId: cleanGiftId };
    });
  }

  async getCoupleReservations(
    weddingId: string,
    uid: string,
  ): Promise<CoupleReservationView[]> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const [reservationDocs, giftDocs, guestDocs] = await Promise.all([
      this.store.queryCollection('reservations', [
        { field: 'weddingId', op: '==', value: cleanWeddingId },
      ]),
      this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`),
      this.store.queryCollection(`weddings/${cleanWeddingId}/guests`),
    ]);

    const giftsById = new Map(giftDocs.map((d) => [d.id, d.data]));
    const guestsById = new Map(guestDocs.map((d) => [d.id, d.data]));

    return reservationDocs
      .map((doc) => {
        const base = serializeReservation(doc.id, doc.data);
        const gift = giftsById.get(base.giftId);
        const guest = guestsById.get(base.guestId);
        return {
          ...base,
          guestName: typeof guest?.guestName === 'string' ? guest.guestName : 'Wedding Guest',
          giftTitle: typeof gift?.title === 'string' ? gift.title : 'Removed Gift',
          giftCategory: typeof gift?.category === 'string' ? gift.category : 'Other',
          giftEstimatedPrice:
            typeof gift?.estimatedPrice === 'number' ? gift.estimatedPrice : null,
          giftStatus: typeof gift?.status === 'string' ? gift.status : 'UNAVAILABLE',
        };
      })
      .sort((a, b) => compareIsoDesc(a.reservedAt, b.reservedAt));
  }

  async getCoupleSuggestions(
    weddingId: string,
    uid: string,
  ): Promise<CoupleSuggestionView[]> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const [suggestionDocs, guestDocs] = await Promise.all([
      this.store.queryCollection(`weddings/${cleanWeddingId}/suggestions`),
      this.store.queryCollection(`weddings/${cleanWeddingId}/guests`),
    ]);

    const guestsById = new Map(guestDocs.map((d) => [d.id, d.data]));

    return suggestionDocs
      .map((doc) => {
        const base = serializeSuggestion(doc.id, doc.data);
        const guest = guestsById.get(base.suggestedBy);
        return {
          ...base,
          suggestedByName:
            typeof guest?.guestName === 'string' ? guest.guestName : 'Wedding Guest',
        };
      })
      .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt));
  }

  async markReservationReceived(
    weddingId: string,
    reservationId: string,
    uid: string,
  ): Promise<ReservationRecord> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanReservationId = assertValidId(reservationId, 'Reservation ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const reservationPath = `reservations/${cleanReservationId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(reservationPath);
      if (!existing || existing.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'RESERVATION_NOT_FOUND', 'Gift reservation not found.');
      }

      const currentStatus = normalizeGiftPlanStatus(existing.status);
      if (currentStatus === 'CANCELLED') {
        throw new Phase2Error(
          409,
          'RESERVATION_CANCELLED',
          'This gift plan was cancelled by the guest.',
        );
      }

      if (currentStatus === 'RECEIVED') {
        return serializeReservation(cleanReservationId, existing);
      }

      const now = this.store.now();
      const patch: Record<string, unknown> = {
        status: 'RECEIVED' satisfies ReservationStatus,
        receivedAt: now,
      };
      tx.updateDoc(reservationPath, patch);

      const giftId = String(existing.giftId || '');
      if (giftId) {
        const giftPath = `weddings/${cleanWeddingId}/gifts/${giftId}`;
        const gift = await tx.getDoc(giftPath);
        if (gift && gift.status !== 'COMPLETED') {
          tx.updateDoc(giftPath, {
            status: 'COMPLETED' satisfies GiftStatus,
            updatedAt: now,
          });
        }
      }

      return serializeReservation(cleanReservationId, { ...existing, ...patch });
    });
  }

  async sendReservationThankYou(
    weddingId: string,
    reservationId: string,
    uid: string,
    message: string,
  ): Promise<ReservationRecord> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanReservationId = assertValidId(reservationId, 'Reservation ID');
    await this.assertCoupleMember(cleanWeddingId, uid);
    const validMessage = validatePresetThankYou(message);

    const reservationPath = `reservations/${cleanReservationId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(reservationPath);
      if (!existing || existing.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'RESERVATION_NOT_FOUND', 'Gift reservation not found.');
      }

      if (normalizeGiftPlanStatus(existing.status) === 'CANCELLED') {
        throw new Phase2Error(
          409,
          'RESERVATION_CANCELLED',
          'Cannot send a thank-you for a cancelled gift plan.',
        );
      }

      const now = this.store.now();
      const patch: Record<string, unknown> = {
        thankYouMessage: validMessage,
        thankYouSentAt: now,
      };
      tx.updateDoc(reservationPath, patch);

      return serializeReservation(cleanReservationId, { ...existing, ...patch });
    });
  }

  async markSuggestionReceived(
    weddingId: string,
    suggestionId: string,
    uid: string,
  ): Promise<GiftSuggestion> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanSuggestionId = assertValidId(suggestionId, 'Suggestion ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    const suggestionPath = `weddings/${cleanWeddingId}/suggestions/${cleanSuggestionId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(suggestionPath);
      if (!existing) {
        throw new Phase2Error(404, 'SUGGESTION_NOT_FOUND', 'Guest gift plan not found.');
      }

      const currentStatus = normalizeGiftPlanStatus(existing.status);
      if (currentStatus === 'CANCELLED') {
        throw new Phase2Error(
          409,
          'SUGGESTION_CANCELLED',
          'This gift plan was cancelled by the guest.',
        );
      }

      if (currentStatus === 'RECEIVED') {
        return serializeSuggestion(cleanSuggestionId, existing);
      }

      const now = this.store.now();
      const patch: Record<string, unknown> = {
        status: 'RECEIVED' satisfies SuggestionStatus,
        receivedAt: now,
        updatedAt: now,
      };
      tx.updateDoc(suggestionPath, patch);

      return serializeSuggestion(cleanSuggestionId, { ...existing, ...patch });
    });
  }

  async sendSuggestionThankYou(
    weddingId: string,
    suggestionId: string,
    uid: string,
    message: string,
  ): Promise<GiftSuggestion> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanSuggestionId = assertValidId(suggestionId, 'Suggestion ID');
    await this.assertCoupleMember(cleanWeddingId, uid);
    const validMessage = validatePresetThankYou(message);

    const suggestionPath = `weddings/${cleanWeddingId}/suggestions/${cleanSuggestionId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(suggestionPath);
      if (!existing) {
        throw new Phase2Error(404, 'SUGGESTION_NOT_FOUND', 'Guest gift plan not found.');
      }

      if (normalizeGiftPlanStatus(existing.status) === 'CANCELLED') {
        throw new Phase2Error(
          409,
          'SUGGESTION_CANCELLED',
          'Cannot send a thank-you for a cancelled gift plan.',
        );
      }

      const now = this.store.now();
      const patch: Record<string, unknown> = {
        thankYouMessage: validMessage,
        thankYouSentAt: now,
        updatedAt: now,
      };
      tx.updateDoc(suggestionPath, patch);

      return serializeSuggestion(cleanSuggestionId, { ...existing, ...patch });
    });
  }

  async updateWeddingSettings(
    weddingId: string,
    uid: string,
    input: { hideReservedGifts: boolean },
  ): Promise<{ hideReservedGifts: boolean }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertCoupleMember(cleanWeddingId, uid);

    if (typeof input.hideReservedGifts !== 'boolean') {
      throw new Phase2Error(
        400,
        'INVALID_SETTING',
        'hideReservedGifts must be a boolean value.',
      );
    }

    await this.store.updateDoc(`weddings/${cleanWeddingId}`, {
      settings: {
        hideReservedGifts: input.hideReservedGifts,
      },
      updatedAt: this.store.now(),
    });

    return { hideReservedGifts: input.hideReservedGifts };
  }

  // ============================================================================
  // Guest Operations
  // ============================================================================

  async getPublicGifts(
    weddingId: string,
    uid: string,
  ): Promise<{ hideReservedGifts: boolean; gifts: PublicGift[] }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const wedding = await this.store.getDoc(`weddings/${cleanWeddingId}`);
    if (!wedding) {
      throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
    }

    const isCouple = isCoupleMemberDoc(wedding, uid);
    if (!isCouple) {
      const guest = await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${uid}`);
      if (!guest) {
        throw new Phase2Error(
          403,
          'GUEST_MEMBERSHIP_REQUIRED',
          'Please join this wedding celebration to view the wishlist.',
        );
      }
    }

    const hideReservedGifts = getHideReservedGiftsSetting(wedding);
    const docs = await this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`, [
      { field: 'visibility', op: '==', value: 'PUBLIC' },
    ]);

    const filtered = docs
      .filter((doc) => {
        const status = String(doc.data.status || '');
        if (status === 'AVAILABLE') return true;
        if (status === 'RESERVED' && !hideReservedGifts) return true;
        return false;
      })
      .map((doc) => ({
        publicGift: serializePublicGift(doc.id, doc.data),
        createdAt: toIsoString(doc.data.createdAt),
      }))
      .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt))
      .map((entry) => entry.publicGift);

    return {
      hideReservedGifts,
      gifts: filtered,
    };
  }

  async reserveGift(
    weddingId: string,
    giftId: string,
    uid: string,
    aiDecision?: AiConflictDecisionInput,
  ): Promise<{ reservation: ReservationRecord; giftTitle: string }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanGiftId = assertValidId(giftId, 'Gift ID');

    const weddingPath = `weddings/${cleanWeddingId}`;
    const guestPath = `weddings/${cleanWeddingId}/guests/${uid}`;
    const giftPath = `weddings/${cleanWeddingId}/gifts/${cleanGiftId}`;

    return this.store.runTransaction(async (tx) => {
      const wedding = await tx.getDoc(weddingPath);
      if (!wedding) {
        throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
      }

      const guest = await tx.getDoc(guestPath);
      if (!guest) {
        throw new Phase2Error(
          403,
          'GUEST_MEMBERSHIP_REQUIRED',
          'Please join this wedding celebration before reserving a gift.',
        );
      }

      const gift = await tx.getDoc(giftPath);
      if (!gift) {
        throw new Phase2Error(404, 'GIFT_NOT_FOUND', 'Gift not found in this wedding wishlist.');
      }

      if (gift.visibility !== 'PUBLIC') {
        throw new Phase2Error(404, 'GIFT_NOT_AVAILABLE', 'This gift is not publicly available.');
      }

      if (gift.status === 'RESERVED') {
        throw new Phase2Error(409, 'GIFT_ALREADY_RESERVED', CONFLICT_RESERVATION_MESSAGE);
      }

      if (gift.status !== 'AVAILABLE') {
        throw new Phase2Error(
          409,
          'GIFT_NOT_AVAILABLE',
          'This gift is no longer available for reservation.',
        );
      }

      const giftReservations = await tx.queryCollection('reservations', [
        { field: 'weddingId', op: '==', value: cleanWeddingId },
        { field: 'giftId', op: '==', value: cleanGiftId },
      ]);

      const hasActivePlan = giftReservations.some(
        (r) => normalizeGiftPlanStatus(r.data.status) === 'PLANNED_WITH_LOVE',
      );
      if (hasActivePlan) {
        throw new Phase2Error(409, 'GIFT_ALREADY_RESERVED', CONFLICT_RESERVATION_MESSAGE);
      }

      const reservationId = generateEntityId('RES');
      const now = this.store.now();

      const reservationData: Record<string, unknown> = {
        reservationId,
        weddingId: cleanWeddingId,
        giftId: cleanGiftId,
        guestId: uid,
        status: 'PLANNED_WITH_LOVE' satisfies ReservationStatus,
        reservedAt: now,
        receivedAt: null,
        cancelledAt: null,
        thankYouMessage: null,
        thankYouSentAt: null,
        ...sanitizeOptionalAiMetadata(aiDecision, now),
      };

      tx.setDoc(`reservations/${reservationId}`, reservationData);
      tx.updateDoc(giftPath, {
        status: 'RESERVED' satisfies GiftStatus,
        updatedAt: now,
      });

      return {
        reservation: serializeReservation(reservationId, reservationData),
        giftTitle: String(gift.title || 'Gift'),
      };
    });
  }

  async cancelReservation(
    weddingId: string,
    reservationId: string,
    uid: string,
  ): Promise<{ cancelled: true; reservationId: string; giftId: string }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanReservationId = assertValidId(reservationId, 'Reservation ID');

    const reservationPath = `reservations/${cleanReservationId}`;

    return this.store.runTransaction(async (tx) => {
      const reservation = await tx.getDoc(reservationPath);
      if (!reservation || reservation.weddingId !== cleanWeddingId) {
        throw new Phase2Error(404, 'RESERVATION_NOT_FOUND', 'Reservation not found.');
      }

      if (reservation.guestId !== uid) {
        throw new Phase2Error(
          403,
          'FORBIDDEN_CANCELLATION',
          'You can only cancel your own gift plans.',
        );
      }

      const currentStatus = normalizeGiftPlanStatus(reservation.status);
      if (currentStatus === 'RECEIVED') {
        throw new Phase2Error(
          409,
          'RESERVATION_COMPLETED',
          'This gift has already been marked as received and cannot be cancelled.',
        );
      }

      if (currentStatus !== 'PLANNED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'RESERVATION_ALREADY_CANCELLED',
          'This gift plan has already been cancelled.',
        );
      }

      const giftId = String(reservation.giftId || '');
      const giftPath = `weddings/${cleanWeddingId}/gifts/${giftId}`;
      const gift = giftId ? await tx.getDoc(giftPath) : null;

      if (gift && gift.status === 'COMPLETED') {
        throw new Phase2Error(
          409,
          'RESERVATION_COMPLETED',
          'This gift has already been marked as received and cannot be cancelled.',
        );
      }

      const now = this.store.now();

      // Preserve cancelled reservation document for audit history.
      tx.updateDoc(reservationPath, {
        status: 'CANCELLED' satisfies ReservationStatus,
        cancelledAt: now,
      });

      if (gift && gift.status === 'RESERVED') {
        tx.updateDoc(giftPath, {
          status: 'AVAILABLE' satisfies GiftStatus,
          updatedAt: now,
        });
      }

      return {
        cancelled: true,
        reservationId: cleanReservationId,
        giftId,
      };
    });
  }

  async getGuestReservations(
    weddingId: string,
    uid: string,
  ): Promise<GuestReservationView[]> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertJoinedGuest(cleanWeddingId, uid);

    const reservationDocs = await this.store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: cleanWeddingId },
      { field: 'guestId', op: '==', value: uid },
    ]);

    const enriched = await Promise.all(
      reservationDocs.map(async (doc) => {
        const base = serializeReservation(doc.id, doc.data);
        const gift = await this.store.getDoc(`weddings/${cleanWeddingId}/gifts/${base.giftId}`);
        return {
          reservationId: base.reservationId,
          weddingId: base.weddingId,
          giftId: base.giftId,
          status: base.status,
          reservedAt: base.reservedAt ?? null,
          receivedAt: base.receivedAt ?? null,
          cancelledAt: base.cancelledAt ?? null,
          thankYouMessage: base.thankYouMessage ?? null,
          thankYouSentAt: base.thankYouSentAt ?? null,
          giftTitle: typeof gift?.title === 'string' ? gift.title : 'Wishlist Gift',
          giftCategory: typeof gift?.category === 'string' ? gift.category : 'Other',
          giftEstimatedPrice:
            typeof gift?.estimatedPrice === 'number' ? gift.estimatedPrice : null,
          giftImageUrl: typeof gift?.imageUrl === 'string' ? gift.imageUrl : '',
          giftProductUrl: typeof gift?.productUrl === 'string' ? gift.productUrl : '',
          giftStatus: typeof gift?.status === 'string' ? gift.status : 'UNAVAILABLE',
        } satisfies GuestReservationView;
      }),
    );

    return enriched.sort((a, b) => compareIsoDesc(a.reservedAt, b.reservedAt));
  }

  async createSuggestion(
    weddingId: string,
    uid: string,
    input: CreateSuggestionInput,
  ): Promise<GiftSuggestion> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertJoinedGuest(cleanWeddingId, uid);

    const giftName = validateText(
      input.giftName,
      'Gift name',
      VALIDATION_RULES.GIFT_TITLE_MIN,
      VALIDATION_RULES.GIFT_TITLE_MAX,
    );
    const category = validateCategory(input.category);
    const estimatedPrice = validateEstimatedPrice(input.estimatedPrice);
    const description = validateText(
      input.description ?? '',
      'Description',
      0,
      VALIDATION_RULES.GIFT_DESCRIPTION_MAX,
    );
    const productUrl = validateOptionalUrl(input.productUrl, 'Product URL');

    const suggestionId = generateEntityId('SUG');
    const now = this.store.now();

    const record: Record<string, unknown> = {
      suggestionId,
      weddingId: cleanWeddingId,
      giftName,
      category,
      estimatedPrice,
      description,
      productUrl,
      suggestedBy: uid,
      status: 'PLANNED_WITH_LOVE' satisfies SuggestionStatus,
      createdAt: now,
      updatedAt: now,
      receivedAt: null,
      cancelledAt: null,
      thankYouMessage: null,
      thankYouSentAt: null,
      ...sanitizeOptionalAiMetadata(input, now),
    };

    await this.store.setDoc(`weddings/${cleanWeddingId}/suggestions/${suggestionId}`, record);
    return serializeSuggestion(suggestionId, record);
  }

  async getGuestSuggestions(weddingId: string, uid: string): Promise<GiftSuggestion[]> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    await this.assertJoinedGuest(cleanWeddingId, uid);

    const docs = await this.store.queryCollection(`weddings/${cleanWeddingId}/suggestions`, [
      { field: 'suggestedBy', op: '==', value: uid },
    ]);

    return docs
      .map((doc) => serializeSuggestion(doc.id, doc.data))
      .sort((a, b) => compareIsoDesc(a.createdAt, b.createdAt));
  }

  async updateGuestSuggestion(
    weddingId: string,
    suggestionId: string,
    uid: string,
    input: UpdateSuggestionInput,
  ): Promise<GiftSuggestion> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanSuggestionId = assertValidId(suggestionId, 'Suggestion ID');
    await this.assertJoinedGuest(cleanWeddingId, uid);

    const suggestionPath = `weddings/${cleanWeddingId}/suggestions/${cleanSuggestionId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(suggestionPath);
      if (!existing) {
        throw new Phase2Error(404, 'SUGGESTION_NOT_FOUND', 'Gift plan not found.');
      }

      if (existing.suggestedBy !== uid) {
        throw new Phase2Error(
          403,
          'FORBIDDEN_EDIT',
          'You can only edit your own gift plans.',
        );
      }

      const currentStatus = normalizeGiftPlanStatus(existing.status);
      if (currentStatus === 'RECEIVED') {
        throw new Phase2Error(
          409,
          'GIFT_ALREADY_RECEIVED',
          'This gift has already been marked as received and can no longer be changed.',
        );
      }
      if (currentStatus !== 'PLANNED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'SUGGESTION_CANCELLED',
          'Cancelled gift plans cannot be edited.',
        );
      }

      const patch: Record<string, unknown> = {};
      if (input.giftName !== undefined) {
        patch.giftName = validateText(
          input.giftName,
          'Gift name',
          VALIDATION_RULES.GIFT_TITLE_MIN,
          VALIDATION_RULES.GIFT_TITLE_MAX,
        );
      }
      if (input.category !== undefined) {
        patch.category = validateCategory(input.category);
      }
      if (input.estimatedPrice !== undefined) {
        patch.estimatedPrice = validateEstimatedPrice(input.estimatedPrice);
      }
      if (input.description !== undefined) {
        patch.description = validateText(
          input.description,
          'Description',
          0,
          VALIDATION_RULES.GIFT_DESCRIPTION_MAX,
        );
      }
      if (input.productUrl !== undefined) {
        patch.productUrl = validateOptionalUrl(input.productUrl, 'Product URL');
      }

      patch.updatedAt = this.store.now();
      tx.updateDoc(suggestionPath, patch);

      return serializeSuggestion(cleanSuggestionId, { ...existing, ...patch });
    });
  }

  async cancelGuestSuggestion(
    weddingId: string,
    suggestionId: string,
    uid: string,
  ): Promise<{ cancelled: true; suggestionId: string }> {
    const cleanWeddingId = assertValidId(weddingId, 'Wedding ID');
    const cleanSuggestionId = assertValidId(suggestionId, 'Suggestion ID');
    await this.assertJoinedGuest(cleanWeddingId, uid);

    const suggestionPath = `weddings/${cleanWeddingId}/suggestions/${cleanSuggestionId}`;

    return this.store.runTransaction(async (tx) => {
      const existing = await tx.getDoc(suggestionPath);
      if (!existing) {
        throw new Phase2Error(404, 'SUGGESTION_NOT_FOUND', 'Gift plan not found.');
      }

      if (existing.suggestedBy !== uid) {
        throw new Phase2Error(
          403,
          'FORBIDDEN_CANCELLATION',
          'You can only cancel your own gift plans.',
        );
      }

      const currentStatus = normalizeGiftPlanStatus(existing.status);
      if (currentStatus === 'RECEIVED') {
        throw new Phase2Error(
          409,
          'GIFT_ALREADY_RECEIVED',
          'This gift has already been marked as received and cannot be cancelled.',
        );
      }
      if (currentStatus !== 'PLANNED_WITH_LOVE') {
        throw new Phase2Error(
          409,
          'SUGGESTION_ALREADY_CANCELLED',
          'This gift plan has already been cancelled.',
        );
      }

      const now = this.store.now();
      tx.updateDoc(suggestionPath, {
        status: 'CANCELLED' satisfies SuggestionStatus,
        cancelledAt: now,
        updatedAt: now,
      });

      return { cancelled: true, suggestionId: cleanSuggestionId };
    });
  }
}
