import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  Phase2Error,
  Phase2Service,
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';
import {
  Phase4Service,
  generateChandloBookCsv,
} from '../server/phase4Service.ts';
import {
  generateChandloBookReportPdf,
  generateGuestContributionReceiptPdf,
} from '../server/pdfReportService.ts';
import {
  buildContributionMigrationPatch,
  buildReservationMigrationPatch,
  buildSuggestionMigrationPatch,
  migrateWeddingLegacyRecords,
} from '../server/migrationHelper.ts';

class MemoryStore implements Phase2Store {
  private readonly docs = new Map<string, Record<string, unknown>>();
  private tick = 0;

  now(): Date {
    this.tick += 1000;
    return new Date(Date.now() + this.tick);
  }

  seed(docPath: string, data: Record<string, unknown>): void {
    this.docs.set(docPath, structuredClone(data));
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

  private matchesFilters(data: Record<string, unknown>, filters?: QueryFilter[]): boolean {
    if (!filters || filters.length === 0) return true;
    return filters.every((f) => {
      const value = data[f.field];
      if (f.op === '==') return value === f.value;
      if (f.op === 'in' && Array.isArray(f.value)) return f.value.includes(value);
      return false;
    });
  }

  async getDoc(docPath: string): Promise<Record<string, unknown> | null> {
    const val = this.docs.get(docPath);
    return val ? structuredClone(val) : null;
  }

  async queryCollection(collectionPath: string, filters?: QueryFilter[]): Promise<StoreDocument[]> {
    const results: StoreDocument[] = [];
    for (const [docPath, data] of this.docs.entries()) {
      if (this.getCollectionPath(docPath) !== collectionPath) continue;
      if (this.matchesFilters(data, filters)) {
        results.push({ id: this.getDocId(docPath), data: structuredClone(data) });
      }
    }
    return results;
  }

  async setDoc(docPath: string, data: Record<string, unknown>): Promise<void> {
    this.docs.set(docPath, structuredClone(data));
  }

  async updateDoc(docPath: string, data: Record<string, unknown>): Promise<void> {
    const existing = this.docs.get(docPath);
    if (!existing) throw new Error(`Missing doc: ${docPath}`);
    this.docs.set(docPath, { ...structuredClone(existing), ...structuredClone(data) });
  }

  async deleteDoc(docPath: string): Promise<void> {
    this.docs.delete(docPath);
  }

  async runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T> {
    const staged: Array<{ type: 'set' | 'update' | 'delete'; path: string; data?: Record<string, unknown> }> = [];
    const tx: Phase2Transaction = {
      getDoc: (p) => this.getDoc(p),
      queryCollection: (c, f) => this.queryCollection(c, f),
      setDoc: (p, d) => staged.push({ type: 'set', path: p, data: structuredClone(d) }),
      updateDoc: (p, d) => staged.push({ type: 'update', path: p, data: structuredClone(d) }),
      deleteDoc: (p) => staged.push({ type: 'delete', path: p }),
    };
    const result = await fn(tx);
    for (const op of staged) {
      if (op.type === 'set' && op.data) {
        this.docs.set(op.path, op.data);
      } else if (op.type === 'update' && op.data) {
        const cur = this.docs.get(op.path);
        if (!cur) throw new Error(`Missing doc: ${op.path}`);
        this.docs.set(op.path, { ...cur, ...op.data });
      } else if (op.type === 'delete') {
        this.docs.delete(op.path);
      }
    }
    return result;
  }
}

function setupFixture() {
  const store = new MemoryStore();
  const phase2 = new Phase2Service(store);
  const phase4 = new Phase4Service(store);
  const weddingId = 'WW-CHANDLO1';

  store.seed(`weddings/${weddingId}`, {
    weddingId,
    partner1Name: 'Aarav',
    partner2Name: 'Meera',
    weddingDate: '2026-12-18',
    invitationCode: 'AARAV-MEERA-2026',
    upiId: 'aaravmeera@okhdfcbank',
    receivingName: 'Aarav & Meera Wedding',
    createdBy: 'couple-1',
    partnerUid: 'couple-2',
    memberIds: ['couple-1', 'couple-2'],
    status: 'active',
    settings: { hideReservedGifts: true },
  });

  store.seed(`weddings/${weddingId}/guests/guest-1`, {
    guestId: 'guest-1',
    weddingId,
    guestName: 'Rameshbhai Patel',
    anonymousUid: 'guest-1',
  });
  store.seed(`weddings/${weddingId}/guests/guest-2`, {
    guestId: 'guest-2',
    weddingId,
    guestName: 'Kiranben Shah',
    anonymousUid: 'guest-2',
  });
  store.seed(`weddings/${weddingId}/guests/guest-3`, {
    guestId: 'guest-3',
    weddingId,
    guestName: 'Suresh Desai',
    anonymousUid: 'guest-3',
  });

  return { store, phase2, phase4, weddingId };
}

describe('Read-Only Chandlo Book, CSV/PDF Exports, Guest Receipts & Safe Migration', () => {
  it('1. Chandlo Book includes ONLY RECEIVED_WITH_LOVE money contributions and excludes awaiting, recheck, and physical gifts', async () => {
    const { phase2, phase4, weddingId } = setupFixture();

    const fund1 = await phase4.createDreamFund(weddingId, 'couple-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });
    const fund2 = await phase4.createDreamFund(weddingId, 'couple-1', {
      title: 'First Home Fund',
      category: 'First Home Fund',
      goalAmount: 200000,
    });

    // Create physical gifts, reservations & guest gift plans — MUST NEVER appear in Chandlo Book
    const gift = await phase2.createGift(weddingId, 'couple-1', {
      title: 'Brass Lamp',
      category: 'Decor',
      estimatedPrice: 5000,
    });
    await phase2.reserveGift(weddingId, gift.giftId, 'guest-1');
    await phase2.createSuggestion(weddingId, 'guest-2', {
      giftName: 'Silver Thali',
      category: 'Decor',
      estimatedPrice: 12000,
    });

    // Confirmed money contribution #1
    const c1 = await phase4.createContribution(weddingId, fund1.fundId, 'guest-1', {
      amount: 1100,
      village: 'Anand',
      occasion: 'Wedding',
      blessing: 'May your home always be blessed',
      transactionReference: 'UTR1100ANAND',
    });
    await phase4.confirmContribution(weddingId, c1.contribution.contributionId, 'couple-1');

    // Confirmed money contribution #2
    const c2 = await phase4.createContribution(weddingId, fund2.fundId, 'guest-2', {
      amount: 2100,
      village: 'Vadodara',
      occasion: 'Sangeet',
      blessing: 'Wishing joy forever',
      transactionReference: 'UTR2100BARODA',
    });
    await phase4.confirmContribution(weddingId, c2.contribution.contributionId, 'couple-2');

    // Awaiting contribution (MUST be excluded)
    await phase4.createContribution(weddingId, fund1.fundId, 'guest-3', {
      amount: 5001,
      village: 'Surat',
      occasion: 'Wedding',
      transactionReference: 'UTRAWAIT5001',
    });

    // Recheck contribution (MUST be excluded)
    const cRecheck = await phase4.createContribution(weddingId, fund2.fundId, 'guest-3', {
      amount: 9001,
      village: 'Rajkot',
      occasion: 'Reception',
      transactionReference: 'UTRRECHECK9001',
    });
    await phase4.markContributionRecheck(weddingId, cRecheck.contribution.contributionId, 'couple-1');

    // Couple views Chandlo Book
    const book = await phase4.buildChandloBookReportPayload(weddingId, 'couple-1');
    assert.equal(book.entries.length, 2);
    assert.equal(book.summary.totalConfirmedCount, 2);
    assert.equal(book.summary.totalConfirmedAmount, 3200);
    assert.ok(book.entries.every((e) => e.status === 'RECEIVED_WITH_LOVE'));

    // Totals match Unified Couple Dashboard 100%
    const dashboard = await phase4.getUnifiedDashboard(weddingId, 'couple-1');
    assert.equal(book.summary.totalConfirmedAmount, dashboard.shagun.totalConfirmedAmount);
    assert.equal(book.summary.totalConfirmedCount, dashboard.shagun.confirmedTransactionCount);

    // Search & filter by name, village, UTR, occasion, fund
    const byVillage = await phase4.buildChandloBookReportPayload(weddingId, 'couple-1', { q: 'Anand' });
    assert.equal(byVillage.entries.length, 1);
    assert.equal(byVillage.summary.filteredAmount, 1100);
    assert.equal(byVillage.summary.totalConfirmedAmount, 3200);

    const byOccasion = await phase4.buildChandloBookReportPayload(weddingId, 'couple-1', { occasion: 'Sangeet' });
    assert.equal(byOccasion.entries.length, 1);
    assert.equal(byOccasion.entries[0].guestName, 'Kiranben Shah');

    const byFund = await phase4.buildChandloBookReportPayload(weddingId, 'couple-1', { fund: 'First Home Fund' });
    assert.equal(byFund.entries.length, 1);
    assert.equal(byFund.summary.filteredAmount, 2100);

    // Non-couple guests are strictly blocked from Chandlo Book
    await assert.rejects(
      () => phase4.buildChandloBookReportPayload(weddingId, 'guest-1'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('2. Chandlo Book CSV export produces RFC-4180 CSV with formula-injection neutralization and PDF export is valid', async () => {
    const { phase4, weddingId } = setupFixture();
    const fund = await phase4.createDreamFund(weddingId, 'couple-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c1 = await phase4.createContribution(weddingId, fund.fundId, 'guest-1', {
      amount: 1100,
      village: 'Anand',
      occasion: 'Wedding',
      blessing: '=SUM(A1:A2) Warm wishes, "Aarav & Meera"!',
      transactionReference: 'UTR1100CSV',
    });
    await phase4.confirmContribution(weddingId, c1.contribution.contributionId, 'couple-1');

    const book = await phase4.buildChandloBookReportPayload(weddingId, 'couple-1');

    // CSV export
    const csv = generateChandloBookCsv(book);
    assert.ok(
      csv.startsWith(
        '\uFEFFGuest Name,Village / City,Amount (INR),Occasion,Dream Fund,Blessing,Transaction Reference (UTR),Confirmed Date',
      ),
    );
    assert.ok(csv.includes('Rameshbhai Patel'));
    assert.ok(csv.includes('1100'));
    assert.ok(csv.includes("'=SUM(A1:A2)"), 'Spreadsheet formula injection must be neutralized');
    assert.equal(csv.includes('Rejected'), false);

    // PDF export
    const pdfBuffer = generateChandloBookReportPdf(book);
    assert.ok(Buffer.isBuffer(pdfBuffer));
    assert.equal(pdfBuffer.subarray(0, 5).toString('latin1'), '%PDF-');
    const rawPdf = pdfBuffer.toString('latin1');
    assert.ok(rawPdf.includes('Chandlo Book'));
    assert.ok(rawPdf.includes('Rameshbhai Patel'));
    assert.ok(rawPdf.includes('INR 1,100'));
    assert.equal(rawPdf.includes('Rejected'), false);
  });

  it('3. Guest Receipt PDF reflects live status transitions and strictly blocks other guests from viewing/downloading', async () => {
    const { phase4, weddingId } = setupFixture();
    const fund = await phase4.createDreamFund(weddingId, 'couple-1', {
      title: 'Dream Honeymoon',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
    });

    const c = await phase4.createContribution(weddingId, fund.fundId, 'guest-1', {
      amount: 2501,
      village: 'Surat',
      occasion: 'Wedding',
      blessing: 'Best wishes always',
      transactionReference: 'UTRRECEIPT2501',
    });

    // Receipt before confirmation reflects "Awaiting payment check"
    const awaitingPayload = await phase4.buildGuestContributionReceiptPayload(
      weddingId,
      c.contribution.contributionId,
      'guest-1',
    );
    const awaitingPdf = generateGuestContributionReceiptPdf(awaitingPayload).toString('latin1');
    assert.ok(awaitingPdf.startsWith('%PDF-'));
    assert.ok(awaitingPdf.includes('Awaiting payment check'));
    assert.ok(awaitingPdf.includes('Rameshbhai Patel'));

    // Guest 2 CANNOT download Guest 1's receipt
    await assert.rejects(
      () => phase4.buildGuestContributionReceiptPayload(weddingId, c.contribution.contributionId, 'guest-2'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Couple confirms -> Guest 1's receipt updates live to "Received with love" + required thank-you message
    await phase4.confirmContribution(weddingId, c.contribution.contributionId, 'couple-1');
    const confirmedPayload = await phase4.buildGuestContributionReceiptPayload(
      weddingId,
      c.contribution.contributionId,
      'guest-1',
    );
    const confirmedPdf = generateGuestContributionReceiptPdf(confirmedPayload).toString('latin1');
    assert.ok(confirmedPdf.includes('Received with love'));
    assert.ok(confirmedPdf.includes('Your blessing has reached the couple. Thank you.'));
  });

  it('4. Migration helper safely normalizes legacy statuses, removes obsolete approval/rejection fields, and recalculates fund totals without deleting records', async () => {
    // Unit-check pure patch builders
    const resPatch = buildReservationMigrationPatch({
      status: 'ACTIVE',
      approved: true,
      reviewedBy: 'couple-1',
    });
    assert.equal(resPatch?.status, 'PLANNED_WITH_LOVE');
    assert.ok('approved' in (resPatch ?? {}));
    assert.ok('reviewedBy' in (resPatch ?? {}));

    const sugPatch = buildSuggestionMigrationPatch({
      status: 'PENDING',
      convertedGiftId: null,
      reviewedAt: null,
    });
    assert.equal(sugPatch?.status, 'PLANNED_WITH_LOVE');
    assert.ok('convertedGiftId' in (sugPatch ?? {}));

    const contribPatch = buildContributionMigrationPatch({
      status: 'REJECTED',
      rejectedAt: '2026-01-01',
      rejectedBy: 'couple-1',
      rejectionReason: 'Not found',
    });
    assert.equal(contribPatch?.status, 'PLEASE_RECHECK');
    assert.equal(contribPatch?.recheckRequestedBy, 'couple-1');
    assert.ok('rejectedAt' in (contribPatch ?? {}));
    assert.ok('rejectionReason' in (contribPatch ?? {}));

    // Integration test with minimal mock Admin Firestore
    const docs = new Map<string, Record<string, unknown>>([
      [
        'reservations/res-legacy-1',
        { reservationId: 'res-legacy-1', weddingId: 'WW-MIG1', status: 'ACTIVE', approved: true },
      ],
      [
        'weddings/WW-MIG1/suggestions/sug-legacy-1',
        {
          suggestionId: 'sug-legacy-1',
          weddingId: 'WW-MIG1',
          status: 'PENDING',
          convertedGiftId: null,
          reviewedBy: null,
        },
      ],
      [
        'weddings/WW-MIG1/contributions/con-legacy-confirmed',
        {
          contributionId: 'con-legacy-confirmed',
          weddingId: 'WW-MIG1',
          fundId: 'fund-1',
          amount: 1500,
          status: 'CONFIRMED',
        },
      ],
      [
        'weddings/WW-MIG1/contributions/con-legacy-rejected',
        {
          contributionId: 'con-legacy-rejected',
          weddingId: 'WW-MIG1',
          fundId: 'fund-1',
          amount: 500,
          status: 'REJECTED',
          rejectedBy: 'couple-1',
          rejectionReason: 'Old reason',
        },
      ],
      [
        'weddings/WW-MIG1/dreamFunds/fund-1',
        {
          fundId: 'fund-1',
          weddingId: 'WW-MIG1',
          confirmedTotal: 99999,
          confirmedCount: 99,
        },
      ],
    ]);

    const applyUpdate = (path: string, patch: Record<string, unknown>) => {
      const current = { ...(docs.get(path) ?? {}) };
      for (const [k, v] of Object.entries(patch)) {
        if (v && typeof v === 'object' && v.constructor?.name === 'DeleteTransform') {
          delete current[k];
        } else {
          current[k] = v;
        }
      }
      docs.set(path, current);
    };

    const makeCollection = (basePath: string) => ({
      where(field: string, _op: string, value: unknown) {
        return {
          async get() {
            const matched = Array.from(docs.entries())
              .filter(([p, d]) => p.startsWith(`${basePath}/`) && !p.slice(basePath.length + 1).includes('/') && d[field] === value)
              .map(([p, d]) => ({
                id: p.slice(basePath.length + 1),
                data: () => structuredClone(d),
                ref: { update: async (patch: Record<string, unknown>) => applyUpdate(p, patch) },
              }));
            return { docs: matched };
          },
        };
      },
      async get() {
        const matched = Array.from(docs.entries())
          .filter(([p]) => p.startsWith(`${basePath}/`) && !p.slice(basePath.length + 1).includes('/'))
          .map(([p, d]) => ({
            id: p.slice(basePath.length + 1),
            data: () => structuredClone(d),
            ref: { update: async (patch: Record<string, unknown>) => applyUpdate(p, patch) },
          }));
        return { docs: matched };
      },
      doc(id: string) {
        return {
          collection: (sub: string) => makeCollection(`${basePath}/${id}/${sub}`),
        };
      },
    });

    const mockDb = {
      collection: (name: string) => makeCollection(name),
    };

    const report = await migrateWeddingLegacyRecords(mockDb as never, 'WW-MIG1');
    assert.equal(report.reservationsUpdated, 1);
    assert.equal(report.suggestionsUpdated, 1);
    assert.equal(report.contributionsUpdated, 2);
    assert.equal(report.dreamFundsRecalculated, 1);

    // Records preserved & normalized
    assert.equal(docs.get('reservations/res-legacy-1')?.status, 'PLANNED_WITH_LOVE');
    assert.equal('approved' in (docs.get('reservations/res-legacy-1') ?? {}), false);
    assert.equal(docs.get('weddings/WW-MIG1/suggestions/sug-legacy-1')?.status, 'PLANNED_WITH_LOVE');
    assert.equal('convertedGiftId' in (docs.get('weddings/WW-MIG1/suggestions/sug-legacy-1') ?? {}), false);
    assert.equal(docs.get('weddings/WW-MIG1/contributions/con-legacy-confirmed')?.status, 'RECEIVED_WITH_LOVE');
    assert.equal(docs.get('weddings/WW-MIG1/contributions/con-legacy-rejected')?.status, 'PLEASE_RECHECK');
    assert.equal('rejectionReason' in (docs.get('weddings/WW-MIG1/contributions/con-legacy-rejected') ?? {}), false);
    assert.equal(docs.get('weddings/WW-MIG1/dreamFunds/fund-1')?.confirmedTotal, 1500);
    assert.equal(docs.get('weddings/WW-MIG1/dreamFunds/fund-1')?.confirmedCount, 1);

    // Running migration a second time is completely idempotent (0 updates)
    const secondRun = await migrateWeddingLegacyRecords(mockDb as never, 'WW-MIG1');
    assert.equal(secondRun.reservationsUpdated, 0);
    assert.equal(secondRun.suggestionsUpdated, 0);
    assert.equal(secondRun.contributionsUpdated, 0);
    assert.equal(secondRun.dreamFundsRecalculated, 0);
  });
});
