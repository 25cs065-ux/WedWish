import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CONFLICT_RESERVATION_MESSAGE,
  Phase2Error,
  Phase2Service,
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';

/**
 * ACID optimistic-concurrency in-memory Firestore store mirroring Firebase Admin
 * Firestore's serializable transaction semantics (read-version tracking + retry on conflict).
 */
class TransactionalMemoryStore implements Phase2Store {
  private readonly docs = new Map<string, Record<string, unknown>>();
  private readonly docVersions = new Map<string, number>();
  private readonly collectionVersions = new Map<string, number>();
  private readonly simulateConcurrencyDelayMs: number;

  constructor(options?: { simulateConcurrencyDelayMs?: number }) {
    this.simulateConcurrencyDelayMs = options?.simulateConcurrencyDelayMs ?? 0;
  }

  now(): Date {
    return new Date();
  }

  seed(docPath: string, data: Record<string, unknown>): void {
    this.docs.set(docPath, structuredClone(data));
    this.bumpVersion(docPath);
  }

  peek(docPath: string): Record<string, unknown> | null {
    const val = this.docs.get(docPath);
    return val ? structuredClone(val) : null;
  }

  private getCollectionPath(docPath: string): string {
    const idx = docPath.lastIndexOf('/');
    return idx === -1 ? '' : docPath.slice(0, idx);
  }

  private getDocId(docPath: string): string {
    const idx = docPath.lastIndexOf('/');
    return idx === -1 ? docPath : docPath.slice(idx + 1);
  }

  private bumpVersion(docPath: string): void {
    this.docVersions.set(docPath, (this.docVersions.get(docPath) ?? 0) + 1);
    const col = this.getCollectionPath(docPath);
    this.collectionVersions.set(col, (this.collectionVersions.get(col) ?? 0) + 1);
  }

  private matchesFilters(data: Record<string, unknown>, filters?: QueryFilter[]): boolean {
    if (!filters || filters.length === 0) return true;
    return filters.every((f) => {
      const value = data[f.field];
      if (f.op === '==') return value === f.value;
      if (f.op === 'in' && Array.isArray(f.value)) return f.value.includes(value);
      return false;
    });
  }

  private async maybeDelay(): Promise<void> {
    if (this.simulateConcurrencyDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.simulateConcurrencyDelayMs));
    }
  }

  async getDoc(docPath: string): Promise<Record<string, unknown> | null> {
    await this.maybeDelay();
    const val = this.docs.get(docPath);
    return val ? structuredClone(val) : null;
  }

  async queryCollection(
    collectionPath: string,
    filters?: QueryFilter[],
  ): Promise<StoreDocument[]> {
    await this.maybeDelay();
    const prefix = `${collectionPath}/`;
    const results: StoreDocument[] = [];
    for (const [docPath, data] of this.docs.entries()) {
      if (!docPath.startsWith(prefix)) continue;
      const remainder = docPath.slice(prefix.length);
      if (remainder.includes('/')) continue; // direct children only
      if (this.matchesFilters(data, filters)) {
        results.push({ id: this.getDocId(docPath), data: structuredClone(data) });
      }
    }
    return results;
  }

  async setDoc(docPath: string, data: Record<string, unknown>): Promise<void> {
    this.docs.set(docPath, structuredClone(data));
    this.bumpVersion(docPath);
  }

  async updateDoc(docPath: string, data: Record<string, unknown>): Promise<void> {
    const existing = this.docs.get(docPath);
    if (!existing) throw new Error(`Document not found for update: ${docPath}`);
    this.docs.set(docPath, { ...structuredClone(existing), ...structuredClone(data) });
    this.bumpVersion(docPath);
  }

  async deleteDoc(docPath: string): Promise<void> {
    this.docs.delete(docPath);
    this.bumpVersion(docPath);
  }

  async runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T> {
    const maxAttempts = 5;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const readDocVersions = new Map<string, number>();
      const readCollectionVersions = new Map<string, number>();
      const pendingOps: Array<
        | { type: 'set'; path: string; data: Record<string, unknown> }
        | { type: 'update'; path: string; data: Record<string, unknown> }
        | { type: 'delete'; path: string }
      > = [];

      const tx: Phase2Transaction = {
        getDoc: async (docPath: string) => {
          await this.maybeDelay();
          if (!readDocVersions.has(docPath)) {
            readDocVersions.set(docPath, this.docVersions.get(docPath) ?? 0);
          }
          const val = this.docs.get(docPath);
          return val ? structuredClone(val) : null;
        },
        queryCollection: async (collectionPath: string, filters?: QueryFilter[]) => {
          await this.maybeDelay();
          if (!readCollectionVersions.has(collectionPath)) {
            readCollectionVersions.set(
              collectionPath,
              this.collectionVersions.get(collectionPath) ?? 0,
            );
          }
          return this.queryCollection(collectionPath, filters);
        },
        setDoc: (docPath: string, data: Record<string, unknown>) => {
          pendingOps.push({ type: 'set', path: docPath, data: structuredClone(data) });
        },
        updateDoc: (docPath: string, data: Record<string, unknown>) => {
          pendingOps.push({ type: 'update', path: docPath, data: structuredClone(data) });
        },
        deleteDoc: (docPath: string) => {
          pendingOps.push({ type: 'delete', path: docPath });
        },
      };

      const result = await fn(tx);

      // Atomic commit validation (synchronous in JS single-threaded event loop)
      let conflicted = false;
      for (const [docPath, expectedVersion] of readDocVersions.entries()) {
        if ((this.docVersions.get(docPath) ?? 0) !== expectedVersion) {
          conflicted = true;
          break;
        }
      }
      if (!conflicted) {
        for (const [colPath, expectedVersion] of readCollectionVersions.entries()) {
          if ((this.collectionVersions.get(colPath) ?? 0) !== expectedVersion) {
            conflicted = true;
            break;
          }
        }
      }

      if (conflicted) {
        if (attempt === maxAttempts) {
          throw new Error('Transaction aborted due to repeated contention');
        }
        continue;
      }

      // Apply all buffered writes atomically
      for (const op of pendingOps) {
        if (op.type === 'set') {
          this.docs.set(op.path, op.data);
          this.bumpVersion(op.path);
        } else if (op.type === 'update') {
          const existing = this.docs.get(op.path);
          if (!existing) throw new Error(`Missing doc in transaction update: ${op.path}`);
          this.docs.set(op.path, { ...existing, ...op.data });
          this.bumpVersion(op.path);
        } else if (op.type === 'delete') {
          this.docs.delete(op.path);
          this.bumpVersion(op.path);
        }
      }

      return result;
    }

    throw new Error('Transaction failed');
  }
}

function setupWeddingFixture(options?: {
  hideReservedGifts?: boolean;
  simulateConcurrencyDelayMs?: number;
}) {
  const store = new TransactionalMemoryStore({
    simulateConcurrencyDelayMs: options?.simulateConcurrencyDelayMs ?? 0,
  });
  const service = new Phase2Service(store);

  const weddingId = 'WW-TEST01';
  const partner1Uid = 'couple-partner-1';
  const partner2Uid = 'couple-partner-2';
  const guestAUid = 'guest-anon-a';
  const guestBUid = 'guest-anon-b';
  const outsiderUid = 'outsider-uid';

  store.seed(`weddings/${weddingId}`, {
    weddingId,
    partner1Name: 'Aarav',
    partner2Name: 'Meera',
    weddingDate: '2026-12-18',
    invitationCode: 'AARAV-MEERA-2026',
    upiId: '',
    createdBy: partner1Uid,
    partnerUid: partner2Uid,
    memberIds: [partner1Uid, partner2Uid],
    settings:
      options?.hideReservedGifts === undefined
        ? undefined
        : { hideReservedGifts: options.hideReservedGifts },
    status: 'active',
  });

  store.seed(`weddings/${weddingId}/guests/${guestAUid}`, {
    guestId: guestAUid,
    weddingId,
    guestName: 'Rohan Sharma',
    anonymousUid: guestAUid,
  });

  store.seed(`weddings/${weddingId}/guests/${guestBUid}`, {
    guestId: guestBUid,
    weddingId,
    guestName: 'Priya Nair',
    anonymousUid: guestBUid,
  });

  return {
    store,
    service,
    weddingId,
    partner1Uid,
    partner2Uid,
    guestAUid,
    guestBUid,
    outsiderUid,
  };
}

describe('WedWish Phase 2 – Wishlist, Reservations, Suggestions & Privacy', () => {
  it('1. Couple can create a wishlist gift with defaults and validation', async () => {
    const { service, weddingId, partner1Uid } = setupWeddingFixture();

    const created = await service.createGift(weddingId, partner1Uid, {
      title: 'Dyson V12 Cordless Vacuum',
      description: 'Gold/Nickel edition for our new apartment',
      category: 'Appliances',
      estimatedPrice: 54900,
      productUrl: 'https://example.com/dyson-v12',
      priority: 'High',
      visibility: 'PUBLIC',
    });

    assert.equal(created.status, 'AVAILABLE');
    assert.equal(created.visibility, 'PUBLIC');
    assert.equal(created.estimatedPrice, 54900);
    assert.equal(created.category, 'Appliances');

    await assert.rejects(
      () =>
        service.createGift(weddingId, partner1Uid, {
          title: 'Malicious Link Gift',
          category: 'Other',
          productUrl: 'javascript:alert(1)',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 400,
    );
  });

  it('2. Couple partner can edit wishlist gift details and cannot manually set RESERVED', async () => {
    const { service, weddingId, partner1Uid, partner2Uid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Brass Pooja Thali',
      category: 'Decor',
      estimatedPrice: 3500,
    });

    const updated = await service.updateGift(weddingId, gift.giftId, partner2Uid, {
      title: 'Handcrafted Brass Pooja Thali Set',
      estimatedPrice: 4200,
      priority: 'High',
    });

    assert.equal(updated.title, 'Handcrafted Brass Pooja Thali Set');
    assert.equal(updated.estimatedPrice, 4200);
    assert.equal(updated.priority, 'High');

    await assert.rejects(
      () => service.updateGift(weddingId, gift.giftId, partner2Uid, { status: 'RESERVED' }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 400,
    );
  });

  it('3. Couple can delete an unreserved wishlist gift', async () => {
    const { service, weddingId, partner1Uid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Table Lamp',
      category: 'Decor',
    });

    const res = await service.deleteGift(weddingId, gift.giftId, partner1Uid);
    assert.equal(res.deleted, true);

    const remaining = await service.getCoupleGifts(weddingId, partner1Uid);
    assert.equal(remaining.length, 0);
  });

  it('4. Couple cannot delete a reserved wishlist gift', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Espresso Machine',
      category: 'Home & Kitchen',
      estimatedPrice: 18500,
    });

    await service.reserveGift(weddingId, gift.giftId, guestAUid);

    await assert.rejects(
      () => service.deleteGift(weddingId, gift.giftId, partner1Uid),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'CANNOT_DELETE_RESERVED_GIFT',
    );
  });

  it('5. Surprise Mode defaults to ON and hides RESERVED, HIDDEN, UNAVAILABLE, COMPLETED gifts', async () => {
    const { service, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const availableGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Available Dinnerware Set',
      category: 'Home & Kitchen',
    });
    const reservedGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Reserved Stand Mixer',
      category: 'Home & Kitchen',
    });
    const hiddenGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Hidden Gift',
      category: 'Other',
      visibility: 'HIDDEN',
    });
    const unavailableGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Unavailable Gift',
      category: 'Decor',
    });
    await service.updateGift(weddingId, unavailableGift.giftId, partner1Uid, {
      status: 'UNAVAILABLE',
    });
    const completedGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Completed Gift',
      category: 'Electronics',
    });
    await service.updateGift(weddingId, completedGift.giftId, partner1Uid, {
      status: 'COMPLETED',
    });

    await service.reserveGift(weddingId, reservedGift.giftId, guestAUid);

    const publicView = await service.getPublicGifts(weddingId, guestBUid);
    assert.equal(publicView.hideReservedGifts, true);
    assert.equal(publicView.gifts.length, 1);
    assert.equal(publicView.gifts[0].giftId, availableGift.giftId);
    assert.equal(hiddenGift.visibility, 'HIDDEN');
  });

  it('6. Surprise Mode OFF shows RESERVED gifts as safe PublicGift with zero guest identity leakage', async () => {
    const { service, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture({
      hideReservedGifts: true,
    });

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Silk Cushion Covers',
      category: 'Decor',
      estimatedPrice: 4500,
    });
    await service.reserveGift(weddingId, gift.giftId, guestAUid);

    // Couple turns Surprise Mode OFF
    const updatedSettings = await service.updateWeddingSettings(weddingId, partner1Uid, {
      hideReservedGifts: false,
    });
    assert.equal(updatedSettings.hideReservedGifts, false);

    const publicView = await service.getPublicGifts(weddingId, guestBUid);
    assert.equal(publicView.hideReservedGifts, false);
    assert.equal(publicView.gifts.length, 1);
    assert.equal(publicView.gifts[0].status, 'RESERVED');

    // Privacy guarantee: no guest identity, UID, or reservation ID anywhere in serialized payload
    const serialized = JSON.stringify(publicView.gifts[0]);
    assert.equal(serialized.includes('Rohan'), false);
    assert.equal(serialized.includes(guestAUid), false);
    assert.equal(serialized.includes('reservationId'), false);
    assert.equal(serialized.includes('guestId'), false);
  });

  it('7. Guest reserves an available gift atomically and couple sees private reservation details', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Air Purifier',
      category: 'Appliances',
      estimatedPrice: 12999,
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);
    assert.equal(reservation.status, 'ACTIVE');
    assert.equal(reservation.guestId, guestAUid);
    assert.equal(reservation.cancelledAt, null);

    const coupleReservations = await service.getCoupleReservations(weddingId, partner1Uid);
    assert.equal(coupleReservations.length, 1);
    assert.equal(coupleReservations[0].guestName, 'Rohan Sharma');
    assert.equal(coupleReservations[0].giftTitle, 'Air Purifier');
  });

  it('8. Second guest attempting to reserve an already reserved gift gets exact 409 message', async () => {
    const { service, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Robot Vacuum',
      category: 'Appliances',
    });

    await service.reserveGift(weddingId, gift.giftId, guestAUid);

    await assert.rejects(
      () => service.reserveGift(weddingId, gift.giftId, guestBUid),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.message === CONFLICT_RESERVATION_MESSAGE,
    );
  });

  it('9. Guest cancels own reservation -> preserves audit record & restores gift to AVAILABLE', async () => {
    const { service, store, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Cast Iron Dutch Oven',
      category: 'Home & Kitchen',
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);
    const cancelled = await service.cancelReservation(
      weddingId,
      reservation.reservationId,
      guestAUid,
    );
    assert.equal(cancelled.cancelled, true);

    // Reservation record is preserved with CANCELLED status & cancelledAt timestamp
    const storedRes = store.peek(`reservations/${reservation.reservationId}`);
    assert.ok(storedRes);
    assert.equal(storedRes.status, 'CANCELLED');
    assert.ok(storedRes.cancelledAt);

    // Gift is back to AVAILABLE and Guest B can now reserve it
    const storedGift = store.peek(`weddings/${weddingId}/gifts/${gift.giftId}`);
    assert.equal(storedGift?.status, 'AVAILABLE');

    const secondRes = await service.reserveGift(weddingId, gift.giftId, guestBUid);
    assert.equal(secondRes.reservation.status, 'ACTIVE');
  });

  it('10. Guest cannot cancel another guest’s reservation', async () => {
    const { service, store, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Crystal Wine Glasses',
      category: 'Home & Kitchen',
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);

    await assert.rejects(
      () => service.cancelReservation(weddingId, reservation.reservationId, guestBUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    const storedRes = store.peek(`reservations/${reservation.reservationId}`);
    assert.equal(storedRes?.status, 'ACTIVE');
  });

  it('11. Guest cannot cancel a COMPLETED reservation once couple marks gift received', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Kashmiri Rug',
      category: 'Decor',
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);
    await service.updateGift(weddingId, gift.giftId, partner1Uid, { status: 'COMPLETED' });

    await assert.rejects(
      () => service.cancelReservation(weddingId, reservation.reservationId, guestAUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );
  });

  it('12. Guest My Reservations returns strictly that guest’s own reservations', async () => {
    const { service, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const gift1 = await service.createGift(weddingId, partner1Uid, {
      title: 'Gift One',
      category: 'Decor',
    });
    const gift2 = await service.createGift(weddingId, partner1Uid, {
      title: 'Gift Two',
      category: 'Electronics',
    });

    await service.reserveGift(weddingId, gift1.giftId, guestAUid);
    await service.reserveGift(weddingId, gift2.giftId, guestBUid);

    const guestAList = await service.getGuestReservations(weddingId, guestAUid);
    assert.equal(guestAList.length, 1);
    assert.equal(guestAList[0].giftTitle, 'Gift One');

    const guestBList = await service.getGuestReservations(weddingId, guestBUid);
    assert.equal(guestBList.length, 1);
    assert.equal(guestBList[0].giftTitle, 'Gift Two');
  });

  it('13. Guest submits a gift suggestion stored as PENDING and validates unsafe URLs', async () => {
    const { service, weddingId, guestAUid } = setupWeddingFixture();

    const suggestion = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Smart Digital Photo Frame',
      category: 'Electronics',
      estimatedPrice: 7500,
      description: 'Great for displaying wedding photos',
      productUrl: 'https://example.com/photo-frame',
    });

    assert.equal(suggestion.status, 'PENDING');
    assert.equal(suggestion.suggestedBy, guestAUid);
    assert.equal(suggestion.convertedGiftId, null);

    await assert.rejects(
      () =>
        service.createSuggestion(weddingId, guestAUid, {
          giftName: 'Bad Link',
          category: 'Other',
          productUrl: 'data:text/html,<script>alert(1)</script>',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 400,
    );
  });

  it('14. Couple approves suggestion -> atomically creates AVAILABLE gift and prevents duplicate conversion', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const suggestion = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Copper Water Dispenser',
      category: 'Home & Kitchen',
      estimatedPrice: 4800,
      description: 'Traditional hand-hammered copper matka',
    });

    const approved = await service.reviewSuggestion(
      weddingId,
      suggestion.suggestionId,
      partner1Uid,
      'APPROVED',
    );

    assert.equal(approved.suggestion.status, 'APPROVED');
    assert.ok(approved.createdGift);
    assert.equal(approved.createdGift.title, 'Copper Water Dispenser');
    assert.equal(approved.createdGift.status, 'AVAILABLE');
    assert.equal(approved.suggestion.convertedGiftId, approved.createdGift.giftId);

    // Second approval attempt MUST fail (no duplicate conversion)
    await assert.rejects(
      () =>
        service.reviewSuggestion(weddingId, suggestion.suggestionId, partner1Uid, 'APPROVED'),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'SUGGESTION_ALREADY_REVIEWED',
    );

    const gifts = await service.getCoupleGifts(weddingId, partner1Uid);
    assert.equal(gifts.length, 1);
  });

  it('15. Couple rejects suggestion without creating a wishlist gift', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const suggestion = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Novelty Mug',
      category: 'Other',
    });

    const rejected = await service.reviewSuggestion(
      weddingId,
      suggestion.suggestionId,
      partner1Uid,
      'REJECTED',
    );

    assert.equal(rejected.suggestion.status, 'REJECTED');
    assert.equal(rejected.createdGift, null);

    const gifts = await service.getCoupleGifts(weddingId, partner1Uid);
    assert.equal(gifts.length, 0);
  });

  it('16. Authorization guards block guests/outsiders from couple routes and outsiders from guest routes', async () => {
    const { service, weddingId, partner1Uid, guestAUid, outsiderUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Protected Gift',
      category: 'Other',
    });

    await assert.rejects(
      () => service.getCoupleReservations(weddingId, guestAUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.updateWeddingSettings(weddingId, guestAUid, { hideReservedGifts: false }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.reserveGift(weddingId, gift.giftId, outsiderUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.getPublicGifts(weddingId, outsiderUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('CRITICAL ACCEPTANCE TEST – Two-Phone Concurrent Reservation Race Test (Phone 1 vs Phone 2)', async () => {
    // Use real async delay inside transaction reads so both phones read AVAILABLE simultaneously.
    const { service, store, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture({
      simulateConcurrencyDelayMs: 12,
    });

    const giftX = await service.createGift(weddingId, partner1Uid, {
      title: 'Gift X – KitchenAid Stand Mixer',
      category: 'Home & Kitchen',
      estimatedPrice: 38000,
    });

    // Phone 1 (Guest A) and Phone 2 (Guest B) tap "Reserve This Gift" at the exact same millisecond.
    const [phone1Result, phone2Result] = await Promise.allSettled([
      service.reserveGift(weddingId, giftX.giftId, guestAUid),
      service.reserveGift(weddingId, giftX.giftId, guestBUid),
    ]);

    const outcomes = [phone1Result, phone2Result];
    const successes = outcomes.filter((o) => o.status === 'fulfilled');
    const failures = outcomes.filter((o) => o.status === 'rejected');

    // Strictly ONE guest succeeds and strictly ONE guest receives the conflict error.
    assert.equal(successes.length, 1, 'Expected exactly 1 concurrent reservation to succeed');
    assert.equal(failures.length, 1, 'Expected exactly 1 concurrent reservation to fail');

    const failureReason = (failures[0] as PromiseRejectedResult).reason;
    assert.ok(failureReason instanceof Phase2Error);
    assert.equal(failureReason.statusCode, 409);
    assert.equal(failureReason.message, CONFLICT_RESERVATION_MESSAGE);

    // Gift X remains RESERVED and strictly ONE ACTIVE reservation exists in Firestore.
    const finalGift = store.peek(`weddings/${weddingId}/gifts/${giftX.giftId}`);
    assert.equal(finalGift?.status, 'RESERVED');

    const activeReservations = await store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: weddingId },
      { field: 'giftId', op: '==', value: giftX.giftId },
      { field: 'status', op: '==', value: 'ACTIVE' },
    ]);
    assert.equal(activeReservations.length, 1, 'Must never create duplicate active reservations');
  });

  it('Stress Race Test – 8 concurrent phones racing on the same gift produce strictly 1 winner', async () => {
    const { service, store, weddingId, partner1Uid } = setupWeddingFixture({
      simulateConcurrencyDelayMs: 6,
    });

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Limited Edition Brass Urli',
      category: 'Decor',
    });

    const guestIds = Array.from({ length: 8 }, (_, idx) => `guest-race-${idx + 1}`);
    for (const gid of guestIds) {
      store.seed(`weddings/${weddingId}/guests/${gid}`, {
        guestId: gid,
        weddingId,
        guestName: `Guest ${gid}`,
        anonymousUid: gid,
      });
    }

    const results = await Promise.allSettled(
      guestIds.map((gid) => service.reserveGift(weddingId, gift.giftId, gid)),
    );

    const successes = results.filter((r) => r.status === 'fulfilled');
    const failures = results.filter((r) => r.status === 'rejected');

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 7);
    for (const f of failures) {
      const reason = (f as PromiseRejectedResult).reason;
      assert.ok(reason instanceof Phase2Error);
      assert.equal(reason.statusCode, 409);
      assert.equal(reason.message, CONFLICT_RESERVATION_MESSAGE);
    }

    const activeReservations = await store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: weddingId },
      { field: 'giftId', op: '==', value: gift.giftId },
      { field: 'status', op: '==', value: 'ACTIVE' },
    ]);
    assert.equal(activeReservations.length, 1);
  });
});
