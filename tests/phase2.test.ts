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
import { PRESET_THANK_YOU_MESSAGES } from '../src/types/wedwish.ts';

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
      if (remainder.includes('/')) continue;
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

describe('WedWish Physical Gifts — Immediate Acceptance ("Planned with love"), No Approval & Privacy', () => {
  it('1. Couple can create a wishlist gift with defaults and URL validation', async () => {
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

  it('2. Couple partner can edit an unreserved wishlist gift but cannot edit or delete a reserved/received gift', async () => {
    const { service, weddingId, partner1Uid, partner2Uid, guestAUid } = setupWeddingFixture();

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

    // Manual RESERVED is forbidden
    await assert.rejects(
      () => service.updateGift(weddingId, gift.giftId, partner2Uid, { status: 'RESERVED' }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 400,
    );

    // Once reserved by a guest, couple CANNOT edit metadata or delete it
    await service.reserveGift(weddingId, gift.giftId, guestAUid);

    await assert.rejects(
      () => service.updateGift(weddingId, gift.giftId, partner1Uid, { title: 'Tampered Title' }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    await assert.rejects(
      () => service.deleteGift(weddingId, gift.giftId, partner1Uid),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'CANNOT_DELETE_RESERVED_GIFT',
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
    assert.equal((await service.getCoupleGifts(weddingId, partner1Uid)).length, 0);
  });

  it('4. Surprise Mode defaults ON and OFF preserves zero guest identity leakage', async () => {
    const { service, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const availableGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Available Dinnerware Set',
      category: 'Home & Kitchen',
    });
    const reservedGift = await service.createGift(weddingId, partner1Uid, {
      title: 'Reserved Stand Mixer',
      category: 'Home & Kitchen',
    });
    await service.createGift(weddingId, partner1Uid, {
      title: 'Hidden Gift',
      category: 'Other',
      visibility: 'HIDDEN',
    });
    await service.reserveGift(weddingId, reservedGift.giftId, guestAUid);

    // Default Surprise Mode ON hides reserved gift
    const publicOn = await service.getPublicGifts(weddingId, guestBUid);
    assert.equal(publicOn.hideReservedGifts, true);
    assert.equal(publicOn.gifts.length, 1);
    assert.equal(publicOn.gifts[0].giftId, availableGift.giftId);

    // Turn Surprise Mode OFF -> shows reserved gift without guest PII
    await service.updateWeddingSettings(weddingId, partner1Uid, { hideReservedGifts: false });
    const publicOff = await service.getPublicGifts(weddingId, guestBUid);
    assert.equal(publicOff.gifts.length, 2);
    const serialized = JSON.stringify(publicOff.gifts);
    assert.equal(serialized.includes('Rohan'), false);
    assert.equal(serialized.includes(guestAUid), false);
    assert.equal(serialized.includes('reservationId'), false);
  });

  it('5. Guest reserves gift -> immediately accepted as PLANNED_WITH_LOVE (no couple approval)', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Air Purifier',
      category: 'Appliances',
      estimatedPrice: 12999,
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);
    assert.equal(reservation.status, 'PLANNED_WITH_LOVE');
    assert.equal(reservation.guestId, guestAUid);
    assert.equal(reservation.cancelledAt, null);
    assert.equal(reservation.receivedAt, null);

    const coupleReservations = await service.getCoupleReservations(weddingId, partner1Uid);
    assert.equal(coupleReservations.length, 1);
    assert.equal(coupleReservations[0].status, 'PLANNED_WITH_LOVE');
    assert.equal(coupleReservations[0].guestName, 'Rohan Sharma');
  });

  it('6. Second guest attempting to reserve an already planned gift gets exact 409 conflict message', async () => {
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

  it('7. Guest can cancel own unreceived reservation -> preserves CANCELLED record & frees gift for others', async () => {
    const { service, store, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture();

    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Cast Iron Dutch Oven',
      category: 'Home & Kitchen',
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);
    const cancelled = await service.cancelReservation(weddingId, reservation.reservationId, guestAUid);
    assert.equal(cancelled.cancelled, true);

    const storedRes = store.peek(`reservations/${reservation.reservationId}`);
    assert.equal(storedRes?.status, 'CANCELLED');
    assert.ok(storedRes?.cancelledAt);

    const storedGift = store.peek(`weddings/${weddingId}/gifts/${gift.giftId}`);
    assert.equal(storedGift?.status, 'AVAILABLE');

    const secondRes = await service.reserveGift(weddingId, gift.giftId, guestBUid);
    assert.equal(secondRes.reservation.status, 'PLANNED_WITH_LOVE');
  });

  it('8. Guest cannot cancel another guest’s reservation', async () => {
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

    assert.equal(store.peek(`reservations/${reservation.reservationId}`)?.status, 'PLANNED_WITH_LOVE');
  });

  it('9. Couple marks reservation RECEIVED and sends preset thank-you; guest can no longer cancel', async () => {
    const { service, store, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();
    const gift = await service.createGift(weddingId, partner1Uid, {
      title: 'Kashmiri Rug',
      category: 'Decor',
    });

    const { reservation } = await service.reserveGift(weddingId, gift.giftId, guestAUid);

    // Couple marks gift as Received
    const received = await service.markReservationReceived(
      weddingId,
      reservation.reservationId,
      partner1Uid,
    );
    assert.equal(received.status, 'RECEIVED');
    assert.ok(received.receivedAt);
    assert.equal(store.peek(`weddings/${weddingId}/gifts/${gift.giftId}`)?.status, 'COMPLETED');

    // Guest can NO LONGER cancel after couple marked Received
    await assert.rejects(
      () => service.cancelReservation(weddingId, reservation.reservationId, guestAUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    // Couple sends preset thank-you message
    const presetMsg = PRESET_THANK_YOU_MESSAGES[0];
    const thanked = await service.sendReservationThankYou(
      weddingId,
      reservation.reservationId,
      partner1Uid,
      presetMsg,
    );
    assert.equal(thanked.thankYouMessage, presetMsg);
    assert.ok(thanked.thankYouSentAt);

    // Non-preset arbitrary message is rejected
    await assert.rejects(
      () =>
        service.sendReservationThankYou(
          weddingId,
          reservation.reservationId,
          partner1Uid,
          'Custom unapproved message',
        ),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 400,
    );

    // Guest sees thank-you message in My Gift Plans
    const guestList = await service.getGuestReservations(weddingId, guestAUid);
    assert.equal(guestList[0].status, 'RECEIVED');
    assert.equal(guestList[0].thankYouMessage, presetMsg);
  });

  it('10. Guest-planned gift (suggestion) is accepted IMMEDIATELY as PLANNED_WITH_LOVE with zero approval fields', async () => {
    const { service, store, weddingId, guestAUid } = setupWeddingFixture();

    const plan = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Smart Digital Photo Frame',
      category: 'Electronics',
      estimatedPrice: 7500,
      description: 'Great for displaying wedding photos',
      productUrl: 'https://example.com/photo-frame',
    });

    assert.equal(plan.status, 'PLANNED_WITH_LOVE');
    assert.equal(plan.suggestedBy, guestAUid);

    const rawDoc = store.peek(`weddings/${weddingId}/suggestions/${plan.suggestionId}`);
    assert.ok(rawDoc);
    assert.equal('convertedGiftId' in rawDoc, false);
    assert.equal('reviewedAt' in rawDoc, false);
    assert.equal('reviewedBy' in rawDoc, false);
    assert.equal('approved' in rawDoc, false);
    assert.equal('rejected' in rawDoc, false);

    // Invalid URL rejected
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

  it('11. Guest can view, edit, and cancel own PLANNED_WITH_LOVE gift plan, but NOT another guest’s plan', async () => {
    const { service, weddingId, guestAUid, guestBUid } = setupWeddingFixture();

    const plan = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Copper Water Dispenser',
      category: 'Home & Kitchen',
      estimatedPrice: 4800,
    });

    // Guest A edits own plan before receipt
    const edited = await service.updateGuestSuggestion(weddingId, plan.suggestionId, guestAUid, {
      giftName: 'Hand-Hammered Copper Matka Set',
      estimatedPrice: 5200,
    });
    assert.equal(edited.giftName, 'Hand-Hammered Copper Matka Set');
    assert.equal(edited.estimatedPrice, 5200);
    assert.equal(edited.status, 'PLANNED_WITH_LOVE');

    // Guest B cannot edit or cancel Guest A's plan or view it in Guest B's own list
    assert.equal((await service.getGuestSuggestions(weddingId, guestBUid)).length, 0);
    await assert.rejects(
      () =>
        service.updateGuestSuggestion(weddingId, plan.suggestionId, guestBUid, {
          giftName: 'Hijacked',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.cancelGuestSuggestion(weddingId, plan.suggestionId, guestBUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Guest A cancels own unreceived plan
    const cancelled = await service.cancelGuestSuggestion(weddingId, plan.suggestionId, guestAUid);
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.suggestionId, plan.suggestionId);
    const updatedPlans = await service.getGuestSuggestions(weddingId, guestAUid);
    assert.equal(updatedPlans[0].status, 'CANCELLED');
    assert.ok(updatedPlans[0].cancelledAt);
  });

  it('12. Couple can ONLY view, mark RECEIVED, and send preset thank-you on guest gift plans (never edit/approve/reject/delete)', async () => {
    const { service, weddingId, partner1Uid, guestAUid } = setupWeddingFixture();

    // Ensure no approval method exists on Phase2Service
    assert.equal('reviewSuggestion' in service, false);

    const plan = await service.createSuggestion(weddingId, guestAUid, {
      giftName: 'Jaipur Handmade Quilt Set',
      category: 'Decor',
      estimatedPrice: 6500,
    });

    // Couple views guest gift plans
    const coupleView = await service.getCoupleSuggestions(weddingId, partner1Uid);
    assert.equal(coupleView.length, 1);
    assert.equal(coupleView[0].status, 'PLANNED_WITH_LOVE');
    assert.equal(coupleView[0].suggestedByName, 'Rohan Sharma');

    // Couple marks gift plan as Received
    const received = await service.markSuggestionReceived(weddingId, plan.suggestionId, partner1Uid);
    assert.equal(received.status, 'RECEIVED');
    assert.ok(received.receivedAt);

    // Guest CANNOT edit or cancel once marked Received
    await assert.rejects(
      () =>
        service.updateGuestSuggestion(weddingId, plan.suggestionId, guestAUid, {
          giftName: 'Changed Too Late',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );
    await assert.rejects(
      () => service.cancelGuestSuggestion(weddingId, plan.suggestionId, guestAUid),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    // Couple sends preset thank-you message
    const presetMsg = PRESET_THANK_YOU_MESSAGES[1];
    const thanked = await service.sendSuggestionThankYou(
      weddingId,
      plan.suggestionId,
      partner1Uid,
      presetMsg,
    );
    assert.equal(thanked.thankYouMessage, presetMsg);
    assert.ok(thanked.thankYouSentAt);

    // Couple CANNOT edit a guest's gift plan
    await assert.rejects(
      () =>
        service.updateGuestSuggestion(weddingId, plan.suggestionId, partner1Uid, {
          giftName: 'Couple Editing Guest Plan',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('13. Authorization guards block guests/outsiders from couple routes and outsiders from guest routes', async () => {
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
    const { service, store, weddingId, partner1Uid, guestAUid, guestBUid } = setupWeddingFixture({
      simulateConcurrencyDelayMs: 12,
    });

    const giftX = await service.createGift(weddingId, partner1Uid, {
      title: 'Gift X – KitchenAid Stand Mixer',
      category: 'Home & Kitchen',
      estimatedPrice: 38000,
    });

    const [phone1Result, phone2Result] = await Promise.allSettled([
      service.reserveGift(weddingId, giftX.giftId, guestAUid),
      service.reserveGift(weddingId, giftX.giftId, guestBUid),
    ]);

    const outcomes = [phone1Result, phone2Result];
    const successes = outcomes.filter((o) => o.status === 'fulfilled');
    const failures = outcomes.filter((o) => o.status === 'rejected');

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);

    const failureReason = (failures[0] as PromiseRejectedResult).reason;
    assert.ok(failureReason instanceof Phase2Error);
    assert.equal(failureReason.statusCode, 409);
    assert.equal(failureReason.message, CONFLICT_RESERVATION_MESSAGE);

    const finalGift = store.peek(`weddings/${weddingId}/gifts/${giftX.giftId}`);
    assert.equal(finalGift?.status, 'RESERVED');

    const plannedReservations = await store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: weddingId },
      { field: 'giftId', op: '==', value: giftX.giftId },
      { field: 'status', op: '==', value: 'PLANNED_WITH_LOVE' },
    ]);
    assert.equal(plannedReservations.length, 1);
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

    const plannedReservations = await store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: weddingId },
      { field: 'giftId', op: '==', value: gift.giftId },
      { field: 'status', op: '==', value: 'PLANNED_WITH_LOVE' },
    ]);
    assert.equal(plannedReservations.length, 1);
  });
});
