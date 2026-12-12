import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AI_FALLBACK_REASON,
  GiftConflictDetectionService,
} from '../server/conflictDetectionService.ts';
import {
  classifyGeminiError,
  createGeminiConflictProvider,
  type GeminiConflictPromptPayload,
  type GeminiConflictProvider,
} from '../server/geminiClient.ts';
import {
  CONFLICT_RESERVATION_MESSAGE,
  Phase2Error,
  Phase2Service,
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';

class Phase3MemoryStore implements Phase2Store {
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

function createRateLimitAwareLiveProvider(): GeminiConflictProvider {
  const base = createGeminiConflictProvider({ timeoutMs: 15_000, maxRetries: 1 });
  return {
    async analyzeConflict(payload: GeminiConflictPromptPayload): Promise<unknown> {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          return await base.analyzeConflict(payload);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient =
            msg.includes('429') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('503') ||
            msg.includes('UNAVAILABLE');
          if (!isTransient || attempt === 3) {
            throw err;
          }
          const retryMatch = msg.match(/retry in (\d+(?:\.\d+)?)s/i);
          const delaySec = retryMatch
            ? Math.min(Math.ceil(Number(retryMatch[1])) + 1, 30)
            : 2 * (attempt + 1);
          await new Promise((resolve) => setTimeout(resolve, delaySec * 1000));
        }
      }
      throw new Error('Exhausted live Gemini retries');
    },
  };
}

function createWeddingFixture(options?: {
  weddingId?: string;
  provider?: GeminiConflictProvider;
  simulateConcurrencyDelayMs?: number;
}) {
  const store = new Phase3MemoryStore({
    simulateConcurrencyDelayMs: options?.simulateConcurrencyDelayMs ?? 0,
  });
  const phase2 = new Phase2Service(store);
  const conflictService = new GiftConflictDetectionService(
    store,
    options?.provider ?? createRateLimitAwareLiveProvider(),
  );

  const weddingId = options?.weddingId ?? 'WW-AI001';
  const partner1Uid = 'couple-partner-1';
  const guestAUid = 'guest-anon-a';
  const guestBUid = 'guest-anon-b';

  store.seed(`weddings/${weddingId}`, {
    weddingId,
    partner1Name: 'Aarav',
    partner2Name: 'Meera',
    weddingDate: '2026-12-18',
    invitationCode: 'AARAV-MEERA-2026',
    upiId: 'couple-private-upi@okhdfcbank',
    createdBy: partner1Uid,
    partnerUid: '',
    memberIds: [partner1Uid],
    settings: { hideReservedGifts: true },
    status: 'active',
  });

  store.seed(`weddings/${weddingId}/guests/${guestAUid}`, {
    guestId: guestAUid,
    weddingId,
    guestName: 'Rohan Sharma',
    guestEmail: 'rohan.sharma.private@example.com',
    anonymousUid: guestAUid,
  });

  store.seed(`weddings/${weddingId}/guests/${guestBUid}`, {
    guestId: guestBUid,
    weddingId,
    guestName: 'Priya Nair',
    guestEmail: 'priya.nair.private@example.com',
    anonymousUid: guestBUid,
  });

  return { store, phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid };
}

function normalizeTitle(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HAS_LIVE_GEMINI_KEY =
  process.env.RUN_LIVE_GEMINI_TESTS === '1' &&
  Boolean(process.env.GEMINI_API_KEY) &&
  process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY';

describe('WedWish Phase 3 – AI-Powered Gift Conflict Detection (12 Acceptance Scenarios)', () => {
  it(
    'TEST 1 – Exact duplicate: Mixer Grinder vs Mixer Grinder -> duplicate',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
        estimatedPrice: 3500,
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
        estimatedPrice: 3500,
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.equal(res.conflict.level, 'duplicate');
      assert.equal(res.conflict.matchingGift, 'Mixer Grinder');
      assert.equal(res.conflict.alternatives.length, 3);
      assert.ok(res.conflict.reason.length > 0);
    },
  );

  it(
    'TEST 2 – Similar gift: Mixer Grinder vs Kitchen Mixer -> similar',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
        estimatedPrice: 3500,
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Kitchen Mixer',
        category: 'Home & Kitchen',
        estimatedPrice: 3200,
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.equal(res.conflict.level, 'similar');
      assert.equal(res.conflict.matchingGift, 'Mixer Grinder');
      assert.equal(res.conflict.alternatives.length, 3);
    },
  );

  it(
    'TEST 3 – Different gifts: Gold Chain vs Gold Earrings -> none',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Gold Chain',
        category: 'Other',
        estimatedPrice: 45000,
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Gold Earrings',
        category: 'Other',
        estimatedPrice: 25000,
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.equal(res.conflict.level, 'none');
      assert.equal(res.conflict.matchingGift, null);
      assert.equal(res.conflict.alternatives.length, 3);
    },
  );

  it(
    'TEST 4 – Different categories: Dinner Set vs Laptop -> none',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Dinner Set',
        category: 'Home & Kitchen',
        estimatedPrice: 4500,
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Laptop',
        category: 'Electronics',
        estimatedPrice: 65000,
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.equal(res.conflict.level, 'none');
      assert.equal(res.conflict.matchingGift, null);
    },
  );

  it(
    'TEST 5 – Hindi input: Mixer Grinder vs मिक्सर ग्राइंडर -> duplicate or similar, preserving original script',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const hindiTitle = 'मिक्सर ग्राइंडर';
      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: hindiTitle,
        category: 'Home & Kitchen',
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.ok(
        res.conflict.level === 'duplicate' || res.conflict.level === 'similar',
        `Expected duplicate or similar for Hindi input, got ${res.conflict.level}`,
      );
      assert.equal(res.conflict.matchingGift, 'Mixer Grinder');

      // Ensure original Hindi script is stored untouched when guest proceeds
      const saved = await phase2.createSuggestion(weddingId, guestBUid, {
        giftName: hindiTitle,
        category: 'Home & Kitchen',
        aiConflictLevel: res.conflict.level,
        aiMatchingGift: res.conflict.matchingGift,
        aiWarningAccepted: true,
      });
      assert.equal(saved.giftName, hindiTitle);
      assert.equal(saved.aiConflictLevel, res.conflict.level);
      assert.equal(saved.aiWarningAccepted, true);
    },
  );

  it(
    'TEST 6 – Gujarati input: Mixer Grinder vs મિક્સર ગ્રાઇન્ડર -> duplicate or similar, preserving original script',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const gujaratiTitle = 'મિક્સર ગ્રાઇન્ડર';
      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: gujaratiTitle,
        category: 'Home & Kitchen',
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.ok(
        res.conflict.level === 'duplicate' || res.conflict.level === 'similar',
        `Expected duplicate or similar for Gujarati input, got ${res.conflict.level}`,
      );
      assert.equal(res.conflict.matchingGift, 'Mixer Grinder');

      const saved = await phase2.createSuggestion(weddingId, guestBUid, {
        giftName: gujaratiTitle,
        category: 'Home & Kitchen',
        aiConflictLevel: res.conflict.level,
        aiMatchingGift: res.conflict.matchingGift,
        aiWarningAccepted: true,
      });
      assert.equal(saved.giftName, gujaratiTitle);
    },
  );

  it(
    'TEST 7 – Hinglish input: Gold Chain vs Sone ki chain -> duplicate or similar',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const gift = await phase2.createGift(weddingId, partner1Uid, {
        title: 'Gold Chain',
        category: 'Other',
      });
      await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Sone ki chain',
        category: 'Other',
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.ok(
        res.conflict.level === 'duplicate' || res.conflict.level === 'similar',
        `Expected duplicate or similar for Hinglish input, got ${res.conflict.level}`,
      );
      assert.equal(res.conflict.matchingGift, 'Gold Chain');
    },
  );

  it(
    'TEST 8 – Budget alternatives: ₹3,000 duplicate returns 3 unique realistic alternatives not on wishlist',
    { skip: !HAS_LIVE_GEMINI_KEY },
    async () => {
      const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
        createWeddingFixture();

      const existingTitles = ['Mixer Grinder', 'Dinner Set', 'Gold Earrings', 'Coffee Machine'];
      for (const title of existingTitles) {
        const g = await phase2.createGift(weddingId, partner1Uid, {
          title,
          category: 'Home & Kitchen',
          estimatedPrice: 3000,
        });
        if (title === 'Mixer Grinder') {
          await phase2.reserveGift(weddingId, g.giftId, guestAUid);
        }
      }

      const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
        title: 'Mixer Grinder',
        category: 'Home & Kitchen',
        estimatedPrice: 3000,
      });

      assert.equal(res.success, true);
      assert.equal(res.aiAvailable, true);
      assert.equal(res.conflict.level, 'duplicate');
      assert.equal(res.conflict.alternatives.length, 3);

      const existingNormalized = new Set(existingTitles.map(normalizeTitle));
      const uniqueAlts = new Set(res.conflict.alternatives.map(normalizeTitle));
      assert.equal(uniqueAlts.size, 3, 'All 3 alternatives must be distinct');
      for (const alt of res.conflict.alternatives) {
        assert.equal(
          existingNormalized.has(normalizeTitle(alt)),
          false,
          `Alternative "${alt}" must not repeat an existing wishlist gift`,
        );
      }
    },
  );

  it('TEST 9 – Gemini failure fallback: invalid API key or provider outage degrades gracefully and never blocks guest actions', async () => {
    const failingProvider: GeminiConflictProvider = {
      async analyzeConflict() {
        throw new Error('Simulated 503 Gemini service outage');
      },
    };

    const { phase2, conflictService, weddingId, partner1Uid, guestBUid } = createWeddingFixture({
      provider: failingProvider,
    });

    const existing = await phase2.createGift(weddingId, partner1Uid, {
      title: 'Mixer Grinder',
      category: 'Home & Kitchen',
      estimatedPrice: 3500,
    });

    const fallbackRes = await conflictService.checkGiftConflict(weddingId, guestBUid, {
      title: 'Mixer Grinder',
      category: 'Home & Kitchen',
      estimatedPrice: 3500,
    });

    assert.deepEqual(fallbackRes, {
      success: true,
      aiAvailable: false,
      conflict: {
        level: 'none',
        matchingGift: null,
        reason: AI_FALLBACK_REASON,
        alternatives: [],
      },
    });

    // Also test missing/placeholder API key in real provider
    const unconfiguredProvider = createGeminiConflictProvider({
      apiKey: 'MY_GEMINI_API_KEY',
      maxRetries: 0,
    });
    const unconfiguredFixture = createWeddingFixture({ provider: unconfiguredProvider });
    await unconfiguredFixture.phase2.createGift(
      unconfiguredFixture.weddingId,
      unconfiguredFixture.partner1Uid,
      { title: 'Dinner Set', category: 'Home & Kitchen' },
    );
    const unconfiguredRes = await unconfiguredFixture.conflictService.checkGiftConflict(
      unconfiguredFixture.weddingId,
      unconfiguredFixture.guestBUid,
      { title: 'Dinner Set', category: 'Home & Kitchen' },
    );
    assert.equal(unconfiguredRes.success, true);
    assert.equal(unconfiguredRes.aiAvailable, false);
    assert.equal(unconfiguredRes.conflict.level, 'none');

    // Also test 429 Free Tier daily quota exhaustion handling (no crash, instant graceful fallback)
    const rawDailyQuotaError = new Error(
      '{"error":{"code":429,"message":"You exceeded your current quota... GenerateRequestsPerDayPerProjectPerModel-FreeTier ... Please retry in 15h14m9s.","status":"RESOURCE_EXHAUSTED"}}',
    );
    const classifiedQuota = classifyGeminiError(rawDailyQuotaError, 'gemini-4-hydrogen');
    assert.equal(classifiedQuota.reasonCode, 'QUOTA_EXHAUSTED');

    const quotaExhaustedFixture = createWeddingFixture({
      provider: {
        async analyzeConflict() {
          throw rawDailyQuotaError;
        },
      },
    });
    await quotaExhaustedFixture.phase2.createGift(
      quotaExhaustedFixture.weddingId,
      quotaExhaustedFixture.partner1Uid,
      { title: 'Mixer Grinder', category: 'Home & Kitchen' },
    );
    const quotaFallbackRes = await quotaExhaustedFixture.conflictService.checkGiftConflict(
      quotaExhaustedFixture.weddingId,
      quotaExhaustedFixture.guestBUid,
      { title: 'Mixer Grinder', category: 'Home & Kitchen' },
    );
    assert.deepEqual(quotaFallbackRes, {
      success: true,
      aiAvailable: false,
      conflict: {
        level: 'none',
        matchingGift: null,
        reason: AI_FALLBACK_REASON,
        alternatives: [],
      },
    });

    // Guest can still proceed to plan a gift and reserve without being blocked by AI failure
    const suggestion = await phase2.createSuggestion(weddingId, guestBUid, {
      giftName: 'Electric Kettle',
      category: 'Home & Kitchen',
      estimatedPrice: 2200,
    });
    assert.equal(suggestion.status, 'PLANNED_WITH_LOVE');

    const reserved = await phase2.reserveGift(weddingId, existing.giftId, guestBUid);
    assert.equal(reserved.reservation.status, 'PLANNED_WITH_LOVE');
  });

  it('TEST 10 – Privacy audit: Gemini payload NEVER contains guest names, emails, UIDs, reservation IDs, or couple UPI', async () => {
    const capturedPayloads: GeminiConflictPromptPayload[] = [];
    const spyProvider: GeminiConflictProvider = {
      async analyzeConflict(payload) {
        capturedPayloads.push(structuredClone(payload));
        return {
          level: 'similar',
          matchingGift: 'Mixer Grinder',
          reason: 'A mixer grinder is already planned for this wedding.',
          alternatives: ['Electric Kettle', 'Pop-Up Toaster', 'Ceramic Serving Set'],
        };
      },
    };

    const { phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
      createWeddingFixture({ provider: spyProvider });

    const gift = await phase2.createGift(weddingId, partner1Uid, {
      title: 'Mixer Grinder',
      description: '750W stainless steel jars',
      category: 'Home & Kitchen',
      estimatedPrice: 3500,
    });
    const { reservation } = await phase2.reserveGift(weddingId, gift.giftId, guestAUid);

    await phase2.createSuggestion(weddingId, guestAUid, {
      giftName: 'Copper Water Dispenser',
      category: 'Home & Kitchen',
      description: 'Traditional copper vessel',
    });

    const res = await conflictService.checkGiftConflict(weddingId, guestBUid, {
      title: 'Kitchen Mixer',
      category: 'Home & Kitchen',
      estimatedPrice: 3200,
    });

    assert.equal(res.aiAvailable, true);
    assert.equal(capturedPayloads.length, 1, 'Spy provider must have received a payload');
    const capturedPayload = capturedPayloads[0];

    const serialized = JSON.stringify(capturedPayload);
    const forbiddenStrings = [
      'Rohan Sharma',
      'Priya Nair',
      'rohan.sharma.private@example.com',
      'priya.nair.private@example.com',
      guestAUid,
      guestBUid,
      partner1Uid,
      reservation.reservationId,
      'couple-private-upi@okhdfcbank',
      'AARAV-MEERA-2026',
    ];

    for (const secret of forbiddenStrings) {
      assert.equal(
        serialized.includes(secret),
        false,
        `Privacy violation: Gemini payload must NEVER contain "${secret}"`,
      );
    }

    // Ensure only safe gift fields are sent
    for (const item of capturedPayload.existingGifts) {
      assert.deepEqual(
        Object.keys(item).sort(),
        ['category', 'description', 'status', 'title'],
      );
    }
  });

  it('TEST 11 – Cross-wedding isolation: Wedding A never sees gifts or reservations from Wedding B', async () => {
    const capturedPayloads: GeminiConflictPromptPayload[] = [];
    const spyProvider: GeminiConflictProvider = {
      async analyzeConflict(payload) {
        capturedPayloads.push(structuredClone(payload));
        return {
          level: 'none',
          matchingGift: null,
          reason: 'No matching gift exists in this wedding.',
          alternatives: ['Electric Kettle', 'Pop-Up Toaster', 'Brass Lamp'],
        };
      },
    };

    const { store, phase2, conflictService, weddingId: weddingA, partner1Uid, guestBUid: guestA } =
      createWeddingFixture({ weddingId: 'WW-ISO01', provider: spyProvider });

    // Seed Wedding B inside the exact same Firestore store
    const weddingB = 'WW-ISO02';
    const coupleBUid = 'couple-b-uid';
    const guestBUid = 'guest-b-uid';
    store.seed(`weddings/${weddingB}`, {
      weddingId: weddingB,
      partner1Name: 'Vikram',
      partner2Name: 'Ananya',
      weddingDate: '2027-01-20',
      invitationCode: 'VIKRAM-ANANYA-2027',
      upiId: '',
      createdBy: coupleBUid,
      partnerUid: '',
      memberIds: [coupleBUid],
      settings: { hideReservedGifts: true },
      status: 'active',
    });
    store.seed(`weddings/${weddingB}/guests/${guestBUid}`, {
      guestId: guestBUid,
      weddingId: weddingB,
      guestName: 'Kabir',
      anonymousUid: guestBUid,
    });

    await phase2.createGift(weddingA, partner1Uid, {
      title: 'Mixer Grinder',
      category: 'Home & Kitchen',
    });
    const weddingBGift = await phase2.createGift(weddingB, coupleBUid, {
      title: 'Secret Espresso Machine Only In Wedding B',
      category: 'Home & Kitchen',
    });
    await phase2.reserveGift(weddingB, weddingBGift.giftId, guestBUid);
    await phase2.createSuggestion(weddingB, guestBUid, {
      giftName: 'Wedding B Private Suggestion',
      category: 'Decor',
    });

    // Guest of Wedding A checks for "Secret Espresso Machine Only In Wedding B"
    await conflictService.checkGiftConflict(weddingA, guestA, {
      title: 'Secret Espresso Machine Only In Wedding B',
      category: 'Home & Kitchen',
    });

    assert.equal(capturedPayloads.length, 1);
    const existingTitlesSent = capturedPayloads[0].existingGifts.map((g) => g.title);
    assert.deepEqual(existingTitlesSent, ['Mixer Grinder']);

    // Guest of Wedding A cannot call conflict-check against Wedding B (403)
    await assert.rejects(
      () =>
        conflictService.checkGiftConflict(weddingB, guestA, {
          title: 'Mixer Grinder',
          category: 'Home & Kitchen',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });

  it('TEST 12 – Reservation safety: proceeding after AI conflict warning still enforces Phase 2 atomic transaction and prevents double-booking', async () => {
    const spyProvider: GeminiConflictProvider = {
      async analyzeConflict(payload) {
        // Verify excludeGiftId prevents a gift from colliding with itself
        const selfTitles = payload.existingGifts.map((g) => g.title);
        return {
          level: selfTitles.includes('Mixer Grinder') ? 'similar' : 'none',
          matchingGift: selfTitles.includes('Mixer Grinder') ? 'Mixer Grinder' : null,
          reason: 'A similar mixer appliance is already on the wedding list.',
          alternatives: ['Electric Kettle', 'Pop-Up Toaster', 'Ceramic Serving Set'],
        };
      },
    };

    const { store, phase2, conflictService, weddingId, partner1Uid, guestAUid, guestBUid } =
      createWeddingFixture({
        provider: spyProvider,
        simulateConcurrencyDelayMs: 10,
      });

    const existingMixer = await phase2.createGift(weddingId, partner1Uid, {
      title: 'Mixer Grinder',
      category: 'Home & Kitchen',
      estimatedPrice: 3500,
    });
    const kitchenBlender = await phase2.createGift(weddingId, partner1Uid, {
      title: 'Kitchen Blender',
      category: 'Home & Kitchen',
      estimatedPrice: 3200,
    });

    // Guest checks Kitchen Blender with excludeGiftId so it compares against Mixer Grinder, not itself
    const checkRes = await conflictService.checkGiftConflict(weddingId, guestAUid, {
      title: kitchenBlender.title,
      category: kitchenBlender.category,
      estimatedPrice: kitchenBlender.estimatedPrice,
      excludeGiftId: kitchenBlender.giftId,
    });
    assert.equal(checkRes.conflict.level, 'similar');
    assert.equal(checkRes.conflict.matchingGift, existingMixer.title);

    // Both Guest A and Guest B click "Add Anyway" simultaneously after seeing the AI warning
    const aiDecision = {
      aiConflictLevel: checkRes.conflict.level,
      aiMatchingGift: checkRes.conflict.matchingGift,
      aiWarningAccepted: true,
    };

    const [resA, resB] = await Promise.allSettled([
      phase2.reserveGift(weddingId, kitchenBlender.giftId, guestAUid, aiDecision),
      phase2.reserveGift(weddingId, kitchenBlender.giftId, guestBUid, aiDecision),
    ]);

    const outcomes = [resA, resB];
    const successes = outcomes.filter((o) => o.status === 'fulfilled');
    const failures = outcomes.filter((o) => o.status === 'rejected');

    assert.equal(successes.length, 1, 'Strictly one concurrent guest can win the reservation');
    assert.equal(failures.length, 1, 'Second concurrent guest must be rejected with 409');

    const err = (failures[0] as PromiseRejectedResult).reason;
    assert.ok(err instanceof Phase2Error);
    assert.equal(err.statusCode, 409);
    assert.equal(err.message, CONFLICT_RESERVATION_MESSAGE);

    // Winning private reservation stores optional AI metadata; public gift document stays PII-free
    const winningReservation = (
      successes[0] as PromiseFulfilledResult<Awaited<ReturnType<Phase2Service['reserveGift']>>>
    ).value.reservation;
    assert.equal(winningReservation.aiConflictLevel, 'similar');
    assert.equal(winningReservation.aiMatchingGift, 'Mixer Grinder');
    assert.equal(winningReservation.aiWarningAccepted, true);
    assert.ok(winningReservation.aiCheckedAt);

    const storedGift = store.peek(`weddings/${weddingId}/gifts/${kitchenBlender.giftId}`);
    assert.equal(storedGift?.status, 'RESERVED');
    assert.equal('guestId' in (storedGift ?? {}), false);
    assert.equal('reservationId' in (storedGift ?? {}), false);
  });
});
