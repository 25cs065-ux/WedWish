import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import QRCode from 'qrcode';
import {
  Phase2Error,
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';
import {
  Phase4Service,
  buildUpiPaymentUri,
} from '../server/phase4Service.ts';
import {
  generateCoupleWeddingReportPdf,
  generateGuestSafeReportPdf,
} from '../server/pdfReportService.ts';
import {
  CONTRIBUTION_GUEST_MESSAGES,
  CONTRIBUTION_STATUS_LABELS,
} from '../src/types/wedwish.ts';

/**
 * ACID optimistic-concurrency in-memory Firestore store matching Firebase Admin
 * Firestore's serializable transaction semantics.
 */
class TransactionalMemoryStore implements Phase2Store {
  private readonly docs = new Map<string, Record<string, unknown>>();
  private readonly docVersions = new Map<string, number>();
  private readonly collectionVersions = new Map<string, number>();
  private readonly simulateConcurrencyDelayMs: number;
  private tick = 0;

  constructor(options?: { simulateConcurrencyDelayMs?: number }) {
    this.simulateConcurrencyDelayMs = options?.simulateConcurrencyDelayMs ?? 0;
  }

  now(): Date {
    this.tick += 1000;
    return new Date(Date.now() + this.tick);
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
        getDoc: async (docPath) => {
          await this.maybeDelay();
          if (!readDocVersions.has(docPath)) {
            readDocVersions.set(docPath, this.docVersions.get(docPath) ?? 0);
          }
          const val = this.docs.get(docPath);
          return val ? structuredClone(val) : null;
        },
        queryCollection: async (collectionPath, filters) => {
          await this.maybeDelay();
          if (!readCollectionVersions.has(collectionPath)) {
            readCollectionVersions.set(
              collectionPath,
              this.collectionVersions.get(collectionPath) ?? 0,
            );
          }
          return this.queryCollection(collectionPath, filters);
        },
        setDoc: (docPath, data) => {
          pendingOps.push({ type: 'set', path: docPath, data: structuredClone(data) });
        },
        updateDoc: (docPath, data) => {
          pendingOps.push({ type: 'update', path: docPath, data: structuredClone(data) });
        },
        deleteDoc: (docPath) => {
          pendingOps.push({ type: 'delete', path: docPath });
        },
      };

      const result = await fn(tx);

      let conflicted = false;
      for (const [path, version] of readDocVersions.entries()) {
        if ((this.docVersions.get(path) ?? 0) !== version) {
          conflicted = true;
          break;
        }
      }
      if (!conflicted) {
        for (const [col, version] of readCollectionVersions.entries()) {
          if ((this.collectionVersions.get(col) ?? 0) !== version) {
            conflicted = true;
            break;
          }
        }
      }

      if (conflicted) {
        if (attempt === maxAttempts) {
          throw new Error('Transaction aborted due to concurrent modification');
        }
        continue;
      }

      for (const op of pendingOps) {
        if (op.type === 'set') {
          this.docs.set(op.path, op.data);
          this.bumpVersion(op.path);
        } else if (op.type === 'update') {
          const existing = this.docs.get(op.path);
          if (!existing) throw new Error(`Document not found: ${op.path}`);
          this.docs.set(op.path, { ...existing, ...op.data });
          this.bumpVersion(op.path);
        } else {
          this.docs.delete(op.path);
          this.bumpVersion(op.path);
        }
      }
      return result;
    }

    throw new Error('Unreachable transaction loop exit');
  }
}

function seedFixture(options?: { simulateConcurrencyDelayMs?: number }) {
  const store = new TransactionalMemoryStore(options);
  const service = new Phase4Service(store);

  const weddingA = 'WW-SHAGUN1';
  const weddingB = 'WW-OTHER99';

  store.seed(`weddings/${weddingA}`, {
    weddingId: weddingA,
    partner1Name: 'Aarav Sharma',
    partner2Name: 'Meera Patel',
    weddingDate: '2026-12-18',
    invitationCode: 'AARAV-MEERA-2026',
    upiId: 'aaravmeera@okhdfcbank',
    receivingName: 'Aarav & Meera Wedding',
    createdBy: 'couple-uid-1',
    partnerUid: 'couple-uid-2',
    memberIds: ['couple-uid-1', 'couple-uid-2'],
    status: 'active',
    settings: { hideReservedGifts: true },
    createdAt: new Date('2026-06-01T10:00:00.000Z'),
  });

  store.seed(`weddings/${weddingA}/guests/guest-uid-1`, {
    guestId: 'guest-uid-1',
    weddingId: weddingA,
    guestName: 'Rohan Kapoor',
    joinedAt: new Date(),
  });

  store.seed(`weddings/${weddingA}/guests/guest-uid-2`, {
    guestId: 'guest-uid-2',
    weddingId: weddingA,
    guestName: 'Ananya Verma',
    joinedAt: new Date(),
  });

  store.seed(`weddings/${weddingA}/gifts/gift-1`, {
    giftId: 'gift-1',
    weddingId: weddingA,
    title: 'Espresso Coffee Machine',
    category: 'Home & Kitchen',
    status: 'AVAILABLE',
    visibility: 'PUBLIC',
    createdAt: new Date('2026-06-02T10:00:00.000Z'),
  });

  store.seed(`weddings/${weddingA}/gifts/gift-2`, {
    giftId: 'gift-2',
    weddingId: weddingA,
    title: 'Silver Dinner Set',
    category: 'Home & Kitchen',
    status: 'RESERVED',
    visibility: 'PUBLIC',
    createdAt: new Date('2026-06-02T11:00:00.000Z'),
  });

  store.seed(`weddings/${weddingB}`, {
    weddingId: weddingB,
    partner1Name: 'Kabir',
    partner2Name: 'Naina',
    weddingDate: '2026-11-20',
    invitationCode: 'KABIR-NAINA-9999',
    upiId: 'kabirnaina@ybl',
    receivingName: 'Kabir & Naina',
    createdBy: 'couple-b-1',
    memberIds: ['couple-b-1'],
    status: 'active',
    settings: { hideReservedGifts: true },
    createdAt: new Date('2026-06-01T10:00:00.000Z'),
  });

  store.seed(`weddings/${weddingB}/guests/guest-b-1`, {
    guestId: 'guest-b-1',
    weddingId: weddingB,
    guestName: 'Vikram Joshi',
    joinedAt: new Date(),
  });

  return { store, service, weddingA, weddingB };
}

describe('WedWish Money Contributions — Manual 3-State Verification, Recheck, Bulk Confirm & Reports', () => {
  it('1. Dream Fund CRUD lifecycle works and prevents deleting funds with contributions', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon in Kerala',
      description: 'Backwaters and Munnar hills getaway',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    assert.equal(fund.status, 'ACTIVE');
    assert.equal(fund.confirmedTotal, 0);

    const updated = await service.updateDreamFund(weddingA, fund.fundId, 'couple-uid-2', {
      goalAmount: 120000,
    });
    assert.equal(updated.goalAmount, 120000);

    const paused = await service.pauseDreamFund(weddingA, fund.fundId, 'couple-uid-1');
    assert.equal(paused.status, 'PAUSED');
    const resumed = await service.resumeDreamFund(weddingA, fund.fundId, 'couple-uid-1');
    assert.equal(resumed.status, 'ACTIVE');

    // Empty fund can be deleted
    const temp = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Temp',
      category: 'Custom Goal',
      goalAmount: 5000,
    });
    assert.equal((await service.deleteDreamFund(weddingA, temp.fundId, 'couple-uid-1')).deleted, true);

    // Fund with contribution cannot be deleted
    await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 1001,
      blessing: 'Best wishes!',
    });
    await assert.rejects(
      () => service.deleteDreamFund(weddingA, fund.fundId, 'couple-uid-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409 && err.code === 'FUND_HAS_CONTRIBUTIONS',
    );
  });

  it('2. Contribution starts as AWAITING_PAYMENT_CHECK, stores village/occasion, and is excluded from confirmed fund totals', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const created = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 2001,
      blessing: 'Wishing you endless happiness!',
      village: 'Anand',
      occasion: 'Wedding',
    });

    assert.equal(created.contribution.status, 'AWAITING_PAYMENT_CHECK');
    assert.equal(CONTRIBUTION_STATUS_LABELS[created.contribution.status], 'Awaiting payment check');
    assert.equal(created.contribution.village, 'Anand');
    assert.equal(created.contribution.occasion, 'Wedding');

    const fundsRes = await service.getDreamFunds(weddingA, 'guest-uid-1');
    assert.equal(fundsRes.funds[0].confirmedTotal, 0);
    assert.equal(fundsRes.funds[0].confirmedCount, 0);
  });

  it('3. UPI payment URI is properly URL-encoded and generates a valid scannable QR code', async () => {
    const uri = buildUpiPaymentUri({
      upiId: 'aaravmeera@okhdfcbank',
      receivingName: 'Aarav & Meera Wedding',
      amount: 1001.5,
      paymentNote: 'Shagun - Dream Honeymoon',
      paymentReference: 'WWSHG123456',
    });

    assert.ok(uri.startsWith('upi://pay?'));
    const query = new URLSearchParams(uri.slice('upi://pay?'.length));
    assert.equal(query.get('pa'), 'aaravmeera@okhdfcbank');
    assert.equal(query.get('am'), '1001.50');
    assert.equal(query.get('cu'), 'INR');

    const qrDataUrl = await QRCode.toDataURL(uri);
    assert.ok(qrDataUrl.startsWith('data:image/png;base64,'));
  });

  it('4. Guest submits UTR -> stays AWAITING_PAYMENT_CHECK, blocks duplicate UTR and self-confirmation', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', { amount: 501 });
    const c2 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', { amount: 1001 });

    const updated = await service.submitTransactionReference(
      weddingA,
      c1.contribution.contributionId,
      'guest-uid-1',
      'UTR432198765432',
    );
    assert.equal(updated.status, 'AWAITING_PAYMENT_CHECK');
    assert.equal(updated.hasTransactionReference, true);

    // Duplicate UTR rejected across the wedding
    await assert.rejects(
      () =>
        service.submitTransactionReference(
          weddingA,
          c2.contribution.contributionId,
          'guest-uid-2',
          'UTR432198765432',
        ),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'DUPLICATE_TRANSACTION_REFERENCE',
    );

    // Guest cannot confirm own contribution
    await assert.rejects(
      () => service.confirmContribution(weddingA, c1.contribution.contributionId, 'guest-uid-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('5. Couple "Payment received" marks RECEIVED_WITH_LOVE atomically ONCE and blocks double-counting', async () => {
    const { service, weddingA } = seedFixture({ simulateConcurrencyDelayMs: 5 });
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 10000,
    });

    const c = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 2500,
    });
    await service.submitTransactionReference(
      weddingA,
      c.contribution.contributionId,
      'guest-uid-1',
      'UTR555666777888',
    );

    // Concurrent confirmations by both partners -> strictly 1 succeeds
    const [r1, r2] = await Promise.allSettled([
      service.confirmContribution(weddingA, c.contribution.contributionId, 'couple-uid-1'),
      service.confirmContribution(weddingA, c.contribution.contributionId, 'couple-uid-2'),
    ]);

    assert.equal([r1, r2].filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal([r1, r2].filter((r) => r.status === 'rejected').length, 1);

    const fundsRes = await service.getDreamFunds(weddingA, 'couple-uid-1');
    assert.equal(fundsRes.funds[0].confirmedTotal, 2500);
    assert.equal(fundsRes.funds[0].confirmedCount, 1);
    assert.equal(
      CONTRIBUTION_GUEST_MESSAGES.RECEIVED_WITH_LOVE,
      'Your blessing has reached the couple. Thank you.',
    );

    // Confirmed contribution cannot be edited by guest
    await assert.rejects(
      () =>
        service.submitTransactionReference(
          weddingA,
          c.contribution.contributionId,
          'guest-uid-1',
          'UTRNEW999999999',
        ),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );
  });

  it('6. Couple "Can\'t find this payment" marks PLEASE_RECHECK -> guest edits ONLY UTR (same doc, immutable amount) -> returns to AWAITING_PAYMENT_CHECK -> couple confirms', async () => {
    const { service, store, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'First Home Fund',
      category: 'First Home Fund',
      goalAmount: 50000,
    });

    const created = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 5100,
      blessing: 'Happy wedding!',
      village: 'Vadodara',
      occasion: 'Wedding',
      transactionReference: 'TYPOUTR000111',
    });

    // Couple marks "Can't find this payment" (no reason required, never deleted, never "Rejected")
    const recheck = await service.markContributionRecheck(
      weddingA,
      created.contribution.contributionId,
      'couple-uid-1',
    );
    assert.equal(recheck.status, 'PLEASE_RECHECK');
    assert.equal(CONTRIBUTION_STATUS_LABELS[recheck.status], 'Please recheck');
    assert.equal(
      CONTRIBUTION_GUEST_MESSAGES.PLEASE_RECHECK,
      "The couple couldn't match this payment yet. Please check the transaction reference and send it again.",
    );

    // Excluded from confirmed totals while in PLEASE_RECHECK
    assert.equal((await service.getDreamFunds(weddingA, 'couple-uid-1')).funds[0].confirmedTotal, 0);

    // Cannot confirm directly from PLEASE_RECHECK until guest resends reference
    await assert.rejects(
      () => service.confirmContribution(weddingA, created.contribution.contributionId, 'couple-uid-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    const beforeSubmittedAt = created.contribution.submittedAt;

    // Guest corrects ONLY the UPI transaction reference -> returns to AWAITING_PAYMENT_CHECK
    const resubmitted = await service.submitTransactionReference(
      weddingA,
      created.contribution.contributionId,
      'guest-uid-1',
      'CORRECTUTR998877',
    );
    assert.equal(resubmitted.contributionId, created.contribution.contributionId);
    assert.equal(resubmitted.status, 'AWAITING_PAYMENT_CHECK');
    assert.equal(resubmitted.amount, 5100);
    assert.equal(resubmitted.transactionReference, 'CORRECTUTR998877');
    assert.notEqual(resubmitted.submittedAt, beforeSubmittedAt);

    // Verify original record preserved with no duplicate created
    const allContribs = await store.queryCollection(`weddings/${weddingA}/contributions`);
    assert.equal(allContribs.length, 1);

    // Couple now confirms payment -> RECEIVED_WITH_LOVE and total becomes 5100
    const confirmed = await service.confirmContribution(
      weddingA,
      created.contribution.contributionId,
      'couple-uid-1',
    );
    assert.equal(confirmed.contribution.status, 'RECEIVED_WITH_LOVE');
    assert.equal((await service.getDreamFunds(weddingA, 'couple-uid-1')).funds[0].confirmedTotal, 5100);
  });

  it('7. Bulk payment confirmation confirms multiple awaiting payments across funds with zero double-counting and handles partial failures', async () => {
    const { service, weddingA } = seedFixture();
    const fund1 = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const fund2 = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'First Home',
      category: 'First Home Fund',
      goalAmount: 200000,
    });

    const c1 = await service.createContribution(weddingA, fund1.fundId, 'guest-uid-1', {
      amount: 1001,
      transactionReference: 'BULKUTR0001',
    });
    const c2 = await service.createContribution(weddingA, fund1.fundId, 'guest-uid-2', {
      amount: 2001,
      transactionReference: 'BULKUTR0002',
    });
    const c3 = await service.createContribution(weddingA, fund2.fundId, 'guest-uid-1', {
      amount: 5001,
      transactionReference: 'BULKUTR0003',
    });
    const recheckC = await service.createContribution(weddingA, fund2.fundId, 'guest-uid-2', {
      amount: 3001,
      transactionReference: 'BULKUTR0004',
    });
    await service.markContributionRecheck(weddingA, recheckC.contribution.contributionId, 'couple-uid-1');

    // Non-couple cannot bulk confirm
    await assert.rejects(
      () =>
        service.bulkConfirmContributions(weddingA, 'guest-uid-1', [
          c1.contribution.contributionId,
        ]),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Bulk confirm including duplicate ID, PLEASE_RECHECK ID (failed), and non-existent ID (failed)
    const result = await service.bulkConfirmContributions(weddingA, 'couple-uid-1', [
      c1.contribution.contributionId,
      c1.contribution.contributionId, // duplicate should not double-count
      c2.contribution.contributionId,
      c3.contribution.contributionId,
      recheckC.contribution.contributionId,
      'non-existent-contrib-id',
    ]);

    assert.equal(result.confirmedCount, 3);
    assert.equal(result.confirmedIds.length, 3);
    assert.equal(result.skippedIds.length, 2);
    assert.equal(result.failedIds.length, 0);

    const fundsAfter = await service.getDreamFunds(weddingA, 'couple-uid-1');
    const f1 = fundsAfter.funds.find((f) => f.fundId === fund1.fundId)!;
    const f2 = fundsAfter.funds.find((f) => f.fundId === fund2.fundId)!;
    assert.equal(f1.confirmedTotal, 3002);
    assert.equal(f1.confirmedCount, 2);
    assert.equal(f2.confirmedTotal, 5001);
    assert.equal(f2.confirmedCount, 1);

    // Re-running bulk confirm on already-confirmed IDs skips them cleanly with zero double-counting
    const replay = await service.bulkConfirmContributions(weddingA, 'couple-uid-1', [
      c1.contribution.contributionId,
      c2.contribution.contributionId,
    ]);
    assert.equal(replay.confirmedCount, 0);
    assert.equal(replay.skippedIds.length, 2);
    assert.equal(
      (await service.getDreamFunds(weddingA, 'couple-uid-1')).funds.find(
        (f) => f.fundId === fund1.fundId,
      )?.confirmedTotal,
      3002,
    );
  });

  it('8. Bulk payment confirmation safely handles 105+ guest contributions accurately', async () => {
    const { service, store, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Grand Celebration Fund',
      category: 'Wedding Celebration',
      goalAmount: 500000,
    });

    const ids: string[] = [];
    for (let i = 1; i <= 105; i += 1) {
      const gid = `bulk-guest-${i}`;
      store.seed(`weddings/${weddingA}/guests/${gid}`, {
        guestId: gid,
        weddingId: weddingA,
        guestName: `Guest ${i}`,
        joinedAt: new Date(),
      });
      const created = await service.createContribution(weddingA, fund.fundId, gid, {
        amount: 501,
        village: i % 2 === 0 ? 'Ahmedabad' : 'Surat',
        occasion: 'Wedding',
        transactionReference: `UTR105BATCH${String(i).padStart(4, '0')}`,
      });
      ids.push(created.contribution.contributionId);
    }

    const bulkResult = await service.bulkConfirmContributions(weddingA, 'couple-uid-1', ids);
    assert.equal(bulkResult.confirmedCount, 105);
    assert.equal(bulkResult.failedIds.length, 0);

    const fundsRes = await service.getDreamFunds(weddingA, 'couple-uid-1');
    assert.equal(fundsRes.funds[0].confirmedCount, 105);
    assert.equal(fundsRes.funds[0].confirmedTotal, 105 * 501);
  });

  it('9. Guest isolation: guest cannot view other guest contributions or couple endpoints', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 2001,
      blessing: 'Private note from Rohan',
    });

    assert.equal((await service.getGuestContributions(weddingA, 'guest-uid-2')).length, 0);

    await assert.rejects(
      () => service.getCoupleContributions(weddingA, 'guest-uid-2'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () =>
        service.submitTransactionReference(
          weddingA,
          c1.contribution.contributionId,
          'guest-uid-2',
          '998877665544',
        ),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('10. Unified Dashboard, Couple Wedding Report PDF, Guest-Safe PDF & Cross-Wedding Isolation', async () => {
    const { service, weddingA, weddingB } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 10000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 6000,
      blessing: 'SUPER_SECRET_BLESSING_XYZ',
      village: 'Anand',
      occasion: 'Wedding',
      transactionReference: 'SECRETUTR99887766',
    });
    await service.confirmContribution(weddingA, c1.contribution.contributionId, 'couple-uid-1');

    const c2 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', {
      amount: 2000,
      blessing: 'AWAITING_SECRET_NOTE',
      transactionReference: 'AWAITINGUTR554433',
    });

    const dashboard = await service.getUnifiedDashboard(weddingA, 'couple-uid-1');
    assert.equal(dashboard.shagun.totalConfirmedAmount, 6000);
    assert.equal(dashboard.shagun.totalAwaitingCheckAmount, 2000);
    assert.equal(dashboard.shagun.confirmedTransactionCount, 1);
    assert.equal(dashboard.shagun.awaitingCheckCount, 1);
    assert.equal(dashboard.shagun.pleaseRecheckCount, 0);
    assert.equal(dashboard.shagun.overallProgressPercent, 60);

    // Couple PDF report
    const couplePayload = await service.buildCoupleReportPayload(weddingA, 'couple-uid-1');
    const couplePdf = generateCoupleWeddingReportPdf(couplePayload);
    assert.equal(couplePdf.subarray(0, 5).toString('latin1'), '%PDF-');
    const coupleText = couplePdf.toString('latin1');
    assert.ok(coupleText.includes('Rohan Kapoor'));
    assert.ok(coupleText.includes('Received with love'));
    assert.equal(coupleText.includes('Rejected'), false);

    // Guest-safe summary PDF excludes all PII and unconfirmed amounts
    const safePayload = await service.buildGuestSafeSummaryPayload(weddingA, 'guest-uid-1');
    const safePdf = generateGuestSafeReportPdf(safePayload);
    assert.equal(safePdf.subarray(0, 5).toString('latin1'), '%PDF-');
    const safeText = safePdf.toString('latin1');
    assert.ok(safeText.includes('Dream Honeymoon'));
    assert.equal(safeText.includes('Rohan Kapoor'), false);
    assert.equal(safeText.includes('SECRETUTR99887766'), false);
    assert.equal(safeText.includes('SUPER_SECRET_BLESSING_XYZ'), false);
    assert.equal(safeText.includes('AWAITING_SECRET_NOTE'), false);

    // Cross-wedding isolation
    await assert.rejects(
      () => service.confirmContribution(weddingA, c2.contribution.contributionId, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.confirmContribution(weddingB, c2.contribution.contributionId, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 404,
    );
  });
});
