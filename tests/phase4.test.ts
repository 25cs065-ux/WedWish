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

describe('WedWish Phase 4 — Shagun, Dream Funds, Unified Dashboard & PDF Reports', () => {
  it('1. Couple can create a Dream Fund', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon in Kerala',
      description: 'Backwaters and Munnar hills getaway',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    assert.equal(fund.title, 'Dream Honeymoon in Kerala');
    assert.equal(fund.category, 'Dream Honeymoon');
    assert.equal(fund.goalAmount, 100000);
    assert.equal(fund.status, 'ACTIVE');
    assert.equal(fund.confirmedTotal, 0);
    assert.equal(fund.confirmedCount, 0);
    assert.equal(fund.progressPercent, 0);
    assert.equal(fund.remainingAmount, 100000);
  });

  it('2. Couple can edit a Dream Fund', async () => {
    const { service, weddingA } = seedFixture();
    const created = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'First Home',
      category: 'First Home Fund',
      goalAmount: 200000,
    });

    const updated = await service.updateDreamFund(weddingA, created.fundId, 'couple-uid-2', {
      title: 'First Home Down Payment',
      description: 'Helping us build our cozy home',
      goalAmount: 250000,
    });

    assert.equal(updated.title, 'First Home Down Payment');
    assert.equal(updated.goalAmount, 250000);
    assert.equal(updated.remainingAmount, 250000);
  });

  it('3. Couple can pause and resume a Dream Fund', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Kitchen Appliances',
      category: 'Home Appliances',
      goalAmount: 50000,
    });

    const paused = await service.pauseDreamFund(weddingA, fund.fundId, 'couple-uid-1');
    assert.equal(paused.status, 'PAUSED');

    const resumed = await service.resumeDreamFund(weddingA, fund.fundId, 'couple-uid-1');
    assert.equal(resumed.status, 'ACTIVE');
  });

  it('4. Couple can delete an empty Dream Fund', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Temporary Goal',
      category: 'Custom Goal',
      goalAmount: 10000,
    });

    const res = await service.deleteDreamFund(weddingA, fund.fundId, 'couple-uid-1');
    assert.equal(res.deleted, true);

    const list = await service.getDreamFunds(weddingA, 'couple-uid-1');
    assert.equal(list.funds.length, 0);
  });

  it('5. Couple cannot delete a Dream Fund with existing contributions', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 1001,
      blessing: 'Best wishes!',
    });

    await assert.rejects(
      () => service.deleteDreamFund(weddingA, fund.fundId, 'couple-uid-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409 && err.code === 'FUND_HAS_CONTRIBUTIONS',
    );
  });

  it('6. Guest can view active Dream Funds (and paused funds are hidden from guests)', async () => {
    const { service, weddingA } = seedFixture();
    const activeFund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const pausedFund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Paused Fund',
      category: 'Future Savings',
      goalAmount: 50000,
    });
    await service.pauseDreamFund(weddingA, pausedFund.fundId, 'couple-uid-1');

    const guestView = await service.getDreamFunds(weddingA, 'guest-uid-1');
    assert.equal(guestView.role, 'guest');
    assert.equal(guestView.funds.length, 1);
    assert.equal(guestView.funds[0].fundId, activeFund.fundId);
    assert.equal(guestView.upi.upiId, 'aaravmeera@okhdfcbank');
  });

  it('7. Guest can create a contribution record with initial status PENDING', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const created = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 2001,
      blessing: 'Wishing you endless happiness!',
    });

    assert.equal(created.contribution.status, 'PENDING');
    assert.equal(created.contribution.amount, 2001);
    assert.equal(created.contribution.hasTransactionReference, false);
    assert.equal(created.payment.currency, 'INR');
  });

  it('8 & 9. UPI payment URI is properly URL-encoded and generates a valid scannable QR code', async () => {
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
    assert.equal(query.get('pn'), 'Aarav & Meera Wedding');
    assert.equal(query.get('am'), '1001.50');
    assert.equal(query.get('cu'), 'INR');
    assert.equal(query.get('tn'), 'Shagun - Dream Honeymoon');
    assert.equal(query.get('tr'), 'WWSHG123456');

    const qrDataUrl = await QRCode.toDataURL(uri);
    assert.ok(qrDataUrl.startsWith('data:image/png;base64,'));
    assert.ok(qrDataUrl.length > 200);
  });

  it('10. Guest can submit a UPI transaction reference (UTR) and status remains PENDING', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const created = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 501,
    });

    const updated = await service.submitTransactionReference(
      weddingA,
      created.contribution.contributionId,
      'guest-uid-1',
      'UTR432198765432',
    );

    assert.equal(updated.status, 'PENDING');
    assert.equal(updated.hasTransactionReference, true);
    assert.ok(updated.transactionReferenceMasked?.endsWith('5432'));

    // Re-submission is rejected to prevent editing UTR after submission
    await assert.rejects(
      () =>
        service.submitTransactionReference(
          weddingA,
          created.contribution.contributionId,
          'guest-uid-1',
          'UTR999999999999',
        ),
      (err: unknown) =>
        err instanceof Phase2Error && err.statusCode === 409 && err.code === 'REFERENCE_ALREADY_SUBMITTED',
    );
  });

  it('11. Duplicate UPI transaction reference within the same wedding is rejected', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 501,
    });
    const c2 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', {
      amount: 1001,
    });

    await service.submitTransactionReference(
      weddingA,
      c1.contribution.contributionId,
      'guest-uid-1',
      '432188887777',
    );

    await assert.rejects(
      () =>
        service.submitTransactionReference(
          weddingA,
          c2.contribution.contributionId,
          'guest-uid-2',
          '432188887777',
        ),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'DUPLICATE_TRANSACTION_REFERENCE',
    );
  });

  it('12. Guest cannot confirm their own contribution', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const c = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 1001,
    });

    await assert.rejects(
      () => service.confirmContribution(weddingA, c.contribution.contributionId, 'guest-uid-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('13. Guest cannot access another guest’s contribution records or submit UTR for them', async () => {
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

    // Guest 2's list does NOT contain Guest 1's contribution
    const guest2List = await service.getGuestContributions(weddingA, 'guest-uid-2');
    assert.equal(guest2List.length, 0);

    // Guest 2 cannot call couple-only list
    await assert.rejects(
      () => service.getCoupleContributions(weddingA, 'guest-uid-2'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Guest 2 cannot submit UTR on Guest 1's contribution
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

  it('14 & 15. Couple confirmation updates Dream Fund progress atomically once and blocks double-confirmation', async () => {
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

    // Concurrent confirmation attempts by both partners — strictly one succeeds!
    const [r1, r2] = await Promise.allSettled([
      service.confirmContribution(weddingA, c.contribution.contributionId, 'couple-uid-1'),
      service.confirmContribution(weddingA, c.contribution.contributionId, 'couple-uid-2'),
    ]);

    const succeeded = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(succeeded.length, 1);
    assert.equal(rejected.length, 1);

    const fundsRes = await service.getDreamFunds(weddingA, 'couple-uid-1');
    assert.equal(fundsRes.funds[0].confirmedTotal, 2500);
    assert.equal(fundsRes.funds[0].confirmedCount, 1);
    assert.equal(fundsRes.funds[0].progressPercent, 25);
    assert.equal(fundsRes.funds[0].remainingAmount, 7500);

    // Subsequent confirm attempt is also blocked with 409
    await assert.rejects(
      () => service.confirmContribution(weddingA, c.contribution.contributionId, 'couple-uid-1'),
      (err: unknown) =>
        err instanceof Phase2Error &&
        err.statusCode === 409 &&
        err.code === 'CONTRIBUTION_ALREADY_CONFIRMED',
    );
  });

  it('16 & 17. Rejecting a contribution does not increment totals and pending contributions do not count towards progress', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'First Home Fund',
      category: 'First Home Fund',
      goalAmount: 50000,
    });

    const pendingC = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 5000,
    });
    const rejectedC = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', {
      amount: 7000,
    });

    await service.rejectContribution(
      weddingA,
      rejectedC.contribution.contributionId,
      'couple-uid-1',
      'Payment not found in bank statement',
    );

    // Cannot confirm a rejected contribution
    await assert.rejects(
      () =>
        service.confirmContribution(
          weddingA,
          rejectedC.contribution.contributionId,
          'couple-uid-1',
        ),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    // Pending contribution still exists, rejected contribution excluded -> confirmedTotal MUST be 0
    assert.equal(pendingC.contribution.status, 'PENDING');
    const fundsRes = await service.getDreamFunds(weddingA, 'couple-uid-1');
    assert.equal(fundsRes.funds[0].confirmedTotal, 0);
    assert.equal(fundsRes.funds[0].confirmedCount, 0);
    assert.equal(fundsRes.funds[0].progressPercent, 0);
  });

  it('18. Paused and closed Dream Funds reject new contributions', async () => {
    const { service, weddingA } = seedFixture();
    const pausedFund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Paused Trip',
      category: 'Dream Vacation',
      goalAmount: 40000,
    });
    await service.pauseDreamFund(weddingA, pausedFund.fundId, 'couple-uid-1');

    const closedFund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Completed Appliances',
      category: 'Home Appliances',
      goalAmount: 30000,
    });
    await service.updateDreamFund(weddingA, closedFund.fundId, 'couple-uid-1', {
      status: 'CLOSED',
    });

    await assert.rejects(
      () => service.createContribution(weddingA, pausedFund.fundId, 'guest-uid-1', { amount: 501 }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409 && err.code === 'FUND_PAUSED',
    );

    await assert.rejects(
      () => service.createContribution(weddingA, closedFund.fundId, 'guest-uid-1', { amount: 501 }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409 && err.code === 'FUND_CLOSED',
    );
  });

  it('19. Unified Couple Dashboard displays accurate Firestore statistics and real activity feed', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 10000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 6000,
      blessing: 'Have a great trip!',
    });
    await service.submitTransactionReference(
      weddingA,
      c1.contribution.contributionId,
      'guest-uid-1',
      'UTR111222333444',
    );
    await service.confirmContribution(weddingA, c1.contribution.contributionId, 'couple-uid-1');

    const c2 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', {
      amount: 2000,
    });
    await service.submitTransactionReference(
      weddingA,
      c2.contribution.contributionId,
      'guest-uid-2',
      'UTR999888777666',
    );

    const dashboard = await service.getUnifiedDashboard(weddingA, 'couple-uid-1');
    assert.equal(dashboard.guests.totalRegistered, 2);
    assert.equal(dashboard.wishlist.totalGifts, 2);
    assert.equal(dashboard.wishlist.availableGifts, 1);
    assert.equal(dashboard.wishlist.reservedGifts, 1);
    assert.equal(dashboard.shagun.totalConfirmedAmount, 6000);
    assert.equal(dashboard.shagun.totalPendingAmount, 2000);
    assert.equal(dashboard.shagun.confirmedTransactionCount, 1);
    assert.equal(dashboard.shagun.pendingTransactionCount, 1);
    assert.equal(dashboard.shagun.overallProgressPercent, 60);
    assert.ok(dashboard.recentActivity.length >= 4);
    assert.ok(dashboard.recentActivity.some((a) => a.type === 'SHAGUN_CONFIRMED'));
  });

  it('20. Couple Wedding Report PDF generates cleanly with 5+ pages and includes contribution ledger', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 5100,
      blessing: 'Warmest blessings!',
    });
    await service.submitTransactionReference(
      weddingA,
      c1.contribution.contributionId,
      'guest-uid-1',
      'UTRCONFIRMED1234',
    );
    await service.confirmContribution(weddingA, c1.contribution.contributionId, 'couple-uid-1');

    const payload = await service.buildCoupleReportPayload(weddingA, 'couple-uid-1');
    const pdfBuffer = generateCoupleWeddingReportPdf(payload);

    assert.ok(Buffer.isBuffer(pdfBuffer));
    assert.ok(pdfBuffer.length > 3000);
    assert.equal(pdfBuffer.subarray(0, 5).toString('latin1'), '%PDF-');

    const rawText = pdfBuffer.toString('latin1');
    assert.ok(rawText.includes('Rohan Kapoor'), 'Couple report should include guest name');
    assert.ok(rawText.includes('UTRCONFIRMED1234'), 'Couple report should include UTR reference');
    assert.ok(rawText.includes('Page 5 of 5'), 'Couple report should have 5 sections/pages');
  });

  it('21. Guest-Safe Summary PDF strictly excludes guest names, UTRs, blessings, and pending/rejected records', async () => {
    const { service, weddingA } = seedFixture();
    const fund = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c1 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-1', {
      amount: 5100,
      blessing: 'SUPER_SECRET_BLESSING_XYZ',
    });
    await service.submitTransactionReference(
      weddingA,
      c1.contribution.contributionId,
      'guest-uid-1',
      'SECRETUTR99887766',
    );
    await service.confirmContribution(weddingA, c1.contribution.contributionId, 'couple-uid-1');

    const c2 = await service.createContribution(weddingA, fund.fundId, 'guest-uid-2', {
      amount: 9999,
      blessing: 'PENDING_SECRET_NOTE',
    });
    await service.submitTransactionReference(
      weddingA,
      c2.contribution.contributionId,
      'guest-uid-2',
      'PENDINGUTR55443322',
    );

    const safePayload = await service.buildGuestSafeSummaryPayload(weddingA, 'guest-uid-1');
    const pdfBuffer = generateGuestSafeReportPdf(safePayload);

    assert.ok(Buffer.isBuffer(pdfBuffer));
    assert.equal(pdfBuffer.subarray(0, 5).toString('latin1'), '%PDF-');

    const rawText = pdfBuffer.toString('latin1');
    // Public safe content IS included
    assert.ok(rawText.includes('Dream Honeymoon'));
    assert.ok(rawText.includes('INR 5,100'));

    // Private sensitive content is STRICTLY excluded
    assert.equal(rawText.includes('Rohan Kapoor'), false, 'Guest name leaked in guest PDF');
    assert.equal(rawText.includes('Ananya Verma'), false, 'Guest name leaked in guest PDF');
    assert.equal(rawText.includes('SECRETUTR99887766'), false, 'Confirmed UTR leaked in guest PDF');
    assert.equal(rawText.includes('PENDINGUTR55443322'), false, 'Pending UTR leaked in guest PDF');
    assert.equal(rawText.includes('SUPER_SECRET_BLESSING_XYZ'), false, 'Blessing leaked in guest PDF');
    assert.equal(rawText.includes('PENDING_SECRET_NOTE'), false, 'Pending note leaked in guest PDF');
    assert.equal(rawText.includes('9,999'), false, 'Pending amount leaked in guest PDF');
  });

  it('22. Cross-wedding access is strictly blocked for Dream Funds, Contributions, Dashboard & PDF reports', async () => {
    const { service, weddingA, weddingB } = seedFixture();
    const fundA = await service.createDreamFund(weddingA, 'couple-uid-1', {
      title: 'Wedding A Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const contribA = await service.createContribution(weddingA, fundA.fundId, 'guest-uid-1', {
      amount: 1001,
    });

    // Couple B cannot view/modify Wedding A funds, contributions, dashboard, or report
    await assert.rejects(
      () => service.getDreamFunds(weddingA, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.updateDreamFund(weddingA, fundA.fundId, 'couple-b-1', { title: 'Hijack' }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.confirmContribution(weddingA, contribA.contribution.contributionId, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.getUnifiedDashboard(weddingA, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.buildCoupleReportPayload(weddingA, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Guest from Wedding B cannot access Wedding A funds, contribute, or download guest summary
    await assert.rejects(
      () => service.getDreamFunds(weddingA, 'guest-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.createContribution(weddingA, fundA.fundId, 'guest-b-1', { amount: 501 }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () => service.buildGuestSafeSummaryPayload(weddingA, 'guest-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Wedding B couple also cannot pass Wedding A contribution ID under Wedding B path
    await assert.rejects(
      () => service.confirmContribution(weddingB, contribA.contribution.contributionId, 'couple-b-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 404,
    );
  });
});
