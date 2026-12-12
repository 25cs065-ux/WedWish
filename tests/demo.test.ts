import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  DEMO_COUPLE_CLAIM_KEY,
  DEMO_COUPLE_UID,
  DEMO_INVITATION_CODE,
  DEMO_ROLE_CLAIM_KEY,
  DEMO_SAMPLE_GUEST_NAME,
  DEMO_SAMPLE_GUEST_UID,
  DEMO_WEDDING_ID,
  PRIVACY_GUARDIAN_BLOCKED_RESPONSE,
  RECIPROCITY_DISCLAIMER,
  RECIPROCITY_INSUFFICIENT_MESSAGE,
} from '../src/types/wedwish.ts';
import type { AuthenticatedRequest } from '../server/phase2Routes.ts';
import {
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';
import { Phase4Service } from '../server/phase4Service.ts';
import { FamilyReciprocityService } from '../server/familyReciprocityService.ts';
import { PrivacyGuardianService } from '../server/privacyGuardianService.ts';
import { GroupGiftService } from '../server/groupGiftService.ts';
import {
  DEMO_SEED_VERSION,
  ensureDemoWeddingSeeded,
  seedDemoWedding,
} from '../server/demoSeedService.ts';
import {
  InMemoryRateLimiter,
  createDemoRouter,
  isValidDemoCoupleClaims,
  isValidDemoGuestClaims,
} from '../server/demoRoutes.ts';

class InMemoryDemoStore implements Phase2Store {
  readonly docs = new Map<string, Record<string, unknown>>();
  private tick = 0;

  now(): Date {
    this.tick += 1000;
    return new Date(Date.now() + this.tick);
  }

  seed(docPath: string, data: Record<string, unknown>): void {
    this.docs.set(docPath, structuredClone(data));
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

  async queryCollection(
    collectionPath: string,
    filters?: QueryFilter[],
  ): Promise<StoreDocument[]> {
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
  }

  async updateDoc(docPath: string, data: Record<string, unknown>): Promise<void> {
    const existing = this.docs.get(docPath);
    if (!existing) throw new Error(`Document not found: ${docPath}`);
    this.docs.set(docPath, { ...existing, ...structuredClone(data) });
  }

  async deleteDoc(docPath: string): Promise<void> {
    this.docs.delete(docPath);
  }

  async runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T> {
    const snapshot = new Map<string, Record<string, unknown>>();
    for (const [k, v] of this.docs.entries()) {
      snapshot.set(k, structuredClone(v));
    }
    const tx: Phase2Transaction = {
      getDoc: async (p: string) => {
        const v = snapshot.get(p);
        return v ? structuredClone(v) : null;
      },
      queryCollection: async (collectionPath: string, filters: QueryFilter[] = []) => {
        const prefix = collectionPath.endsWith('/') ? collectionPath : `${collectionPath}/`;
        const results: StoreDocument[] = [];
        for (const [docPath, data] of snapshot.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const rest = docPath.slice(prefix.length);
          if (!rest || rest.includes('/')) continue;
          let matches = true;
          for (const f of filters) {
            const val = data[f.field];
            if (f.op === '==' && val !== f.value) {
              matches = false;
              break;
            }
            if (f.op === 'in' && (!Array.isArray(f.value) || !f.value.includes(val))) {
              matches = false;
              break;
            }
          }
          if (matches) {
            results.push({ id: rest, data: structuredClone(data) });
          }
        }
        return results;
      },
      setDoc: (p: string, data: Record<string, unknown>) => {
        snapshot.set(p, structuredClone(data));
      },
      updateDoc: (p: string, data: Record<string, unknown>) => {
        const existing = snapshot.get(p);
        if (!existing) throw new Error(`Document not found in tx: ${p}`);
        snapshot.set(p, { ...existing, ...structuredClone(data) });
      },
      deleteDoc: (p: string) => {
        snapshot.delete(p);
      },
    };
    const res = await fn(tx);
    this.docs.clear();
    for (const [k, v] of snapshot.entries()) {
      this.docs.set(k, v);
    }
    return res;
  }
}

describe('Built-in Demo Wedding (WW-DEMO-2027) Seeding, Isolation & AI Workflows', () => {
  it('seeds WW-DEMO-2027 idempotently with isDemo=true on every document and accurate computed totals', async () => {
    const store = new InMemoryDemoStore();

    const first = await seedDemoWedding(store, { forceReset: false });
    assert.equal(first.weddingId, DEMO_WEDDING_ID);
    assert.equal(first.seeded, true);
    assert.equal(first.alreadySeeded, false);
    assert.equal(first.seedVersion, DEMO_SEED_VERSION);

    // Exact sample dataset metrics (v2)
    assert.equal(first.counts.guests, 25);
    assert.equal(first.counts.gifts, 12);
    assert.equal(first.counts.reservations, 6);
    assert.equal(first.counts.suggestions, 2);
    assert.equal(first.counts.dreamFunds, 3);
    assert.equal(first.counts.historicalRecords, 39);
    assert.equal(first.counts.contributions, 67);
    assert.equal(first.counts.honeymoonConfirmedInr, 72000);
    assert.equal(first.counts.honeymoonProgressPercent, 72);
    assert.equal(first.counts.refrigeratorConfirmedInr, 24000);
    assert.ok(first.counts.historicalArchiveConfirmedInr > 0);
    assert.equal(first.counts.familyRelationships, 13);
    assert.equal(first.counts.groupGifts, 3);

    // Every single seeded document MUST carry isDemo: true
    assert.ok(store.docs.size > 140);
    for (const [docPath, data] of store.docs.entries()) {
      assert.equal(data.isDemo, true, `Expected isDemo=true on ${docPath}`);
    }

    // Zero pre-baked fake AI insight documents are stored — insights must be generated dynamically
    const prebakedInsights = await store.queryCollection(`weddings/${DEMO_WEDDING_ID}/familyInsights`);
    assert.equal(prebakedInsights.length, 0);

    // Verify intentional near-duplicate pair exists (Mixer Grinder RESERVED + Mixer AVAILABLE)
    const gifts = await store.queryCollection(`weddings/${DEMO_WEDDING_ID}/gifts`);
    const mixerGrinder = gifts.find((g) => g.data.title === 'Mixer Grinder (750W 3-Jar)');
    const plainMixer = gifts.find((g) => g.data.title === 'Mixer');
    assert.ok(mixerGrinder, 'Mixer Grinder (750W 3-Jar) should exist');
    assert.ok(plainMixer, 'Mixer should exist');
    assert.equal(mixerGrinder.data.status, 'RESERVED');
    assert.equal(plainMixer.data.status, 'AVAILABLE');

    // Verify zero obsolete approval fields on reservations & suggestions
    const reservations = await store.queryCollection('reservations', [
      { field: 'weddingId', op: '==', value: DEMO_WEDDING_ID },
    ]);
    assert.equal(reservations.length, 6);
    for (const r of reservations) {
      assert.ok(r.data.status === 'PLANNED_WITH_LOVE' || r.data.status === 'RECEIVED');
      assert.equal(r.data.approved, undefined);
      assert.equal(r.data.rejected, undefined);
    }

    // Verify awaiting & recheck contributions are excluded from confirmed fund totals
    const phase4 = new Phase4Service(store);
    const dashboard = await phase4.getUnifiedDashboard(DEMO_WEDDING_ID, DEMO_COUPLE_UID);
    assert.equal(
      dashboard.shagun.totalConfirmedAmount,
      first.counts.honeymoonConfirmedInr +
        first.counts.refrigeratorConfirmedInr +
        first.counts.historicalArchiveConfirmedInr,
    );
    assert.equal(dashboard.shagun.awaitingCheckCount, first.counts.awaitingContributions);
    assert.equal(dashboard.shagun.pleaseRecheckCount, first.counts.recheckContributions);
    assert.ok(dashboard.shagun.awaitingCheckCount > 0);
    assert.ok(dashboard.shagun.pleaseRecheckCount > 0);

    // Guests only see the 2 active wedding funds (Historical Archive is PAUSED / couple-only)
    const guestFundsResp = await phase4.getDreamFunds(DEMO_WEDDING_ID, DEMO_SAMPLE_GUEST_UID);
    assert.equal(guestFundsResp.funds.length, 2);

    // Second call without forceReset MUST be idempotent (no-op)
    const second = await seedDemoWedding(store, { forceReset: false });
    assert.equal(second.seeded, false);
    assert.equal(second.alreadySeeded, true);

    // Startup auto-seed hook is also idempotent
    const auto = await ensureDemoWeddingSeeded(store);
    assert.ok(auto);
    assert.equal(auto.alreadySeeded, true);
  });

  it('never modifies or deletes any non-demo wedding data during seeding or forceReset', async () => {
    const store = new InMemoryDemoStore();

    // Seed an unrelated real wedding WW-REAL-001
    store.seed('weddings/WW-REAL-001', {
      weddingId: 'WW-REAL-001',
      partner1Name: 'Aarav',
      partner2Name: 'Meera',
      weddingDate: '2027-05-20',
      invitationCode: 'AARAV-MEERA-2027',
      upiId: 'aarav.meera@upi',
      createdBy: 'real-couple-uid',
      partnerUid: '',
      memberIds: ['real-couple-uid'],
      status: 'active',
    });
    store.seed('weddings/WW-REAL-001/guests/real-guest-1', {
      guestId: 'real-guest-1',
      weddingId: 'WW-REAL-001',
      guestName: 'Real Guest',
      anonymousUid: 'real-guest-1',
    });
    store.seed('reservations/real-res-1', {
      reservationId: 'real-res-1',
      weddingId: 'WW-REAL-001',
      giftId: 'real-gift-1',
      guestId: 'real-guest-1',
      status: 'PLANNED_WITH_LOVE',
    });
    store.seed('groupGiftInvites/real-invite-token-123456', {
      token: 'real-invite-token-123456',
      weddingId: 'WW-REAL-001',
      groupGiftId: 'real-gg-1',
    });

    await seedDemoWedding(store, { forceReset: false });
    // Add an extra temporary doc inside WW-DEMO-2027 to ensure reset cleans it
    store.seed(`weddings/${DEMO_WEDDING_ID}/guests/temp-judge-guest`, {
      guestId: 'temp-judge-guest',
      weddingId: DEMO_WEDDING_ID,
      guestName: 'Temporary Judge',
      anonymousUid: 'temp-judge-guest',
    });

    await seedDemoWedding(store, { forceReset: true });

    // Temporary demo doc is cleaned up
    assert.equal(
      await store.getDoc(`weddings/${DEMO_WEDDING_ID}/guests/temp-judge-guest`),
      null,
    );

    // Every non-demo document is 100% intact
    const realWedding = await store.getDoc('weddings/WW-REAL-001');
    assert.ok(realWedding);
    assert.equal(realWedding.partner1Name, 'Aarav');
    assert.ok(await store.getDoc('weddings/WW-REAL-001/guests/real-guest-1'));
    assert.ok(await store.getDoc('reservations/real-res-1'));
    assert.ok(await store.getDoc('groupGiftInvites/real-invite-token-123456'));
  });

  it('powers all 6 Family Gifting Insights matching scenarios dynamically on WW-DEMO-2027', async () => {
    const store = new InMemoryDemoStore();
    await seedDemoWedding(store, { forceReset: false });

    const reciprocity = new FamilyReciprocityService(store);

    // Scenario 1: High confidence match (Rameshbhai Patel, Anand -> 4 records, ₹1,100–₹2,100)
    const highMatch = await reciprocity.getFamilyGiftingInsight(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
      { searchName: 'Rameshbhai Patel', village: 'Anand', occasion: 'Wedding' },
    );
    assert.equal(highMatch.needsDisambiguation, false);
    assert.equal(highMatch.matchingConfidence, 'High');
    assert.equal(highMatch.insufficientData, false);
    assert.equal(highMatch.disclaimer, RECIPROCITY_DISCLAIMER);
    assert.equal(highMatch.historicalRecords.length, 4);
    assert.deepEqual(highMatch.suggestedRange, { minInr: 1100, maxInr: 2100, currency: 'INR' });
    const sisterWedding = highMatch.historicalRecords.find(
      (h) => h.occasion === "Sister's wedding" && h.amount === 1100,
    );
    assert.ok(sisterWedding, '2022 Sister\'s wedding ₹1,100 record must appear in timeline');

    // Scenario 2: Name & language variations (English spacing, Gujarati, Hindi) resolve to same family
    for (const variant of ['Ramesh Bhai Patel', 'રમેશભાઈ પટેલ', 'रमेशभाई पटेल']) {
      const variantMatch = await reciprocity.getFamilyGiftingInsight(
        DEMO_WEDDING_ID,
        DEMO_COUPLE_UID,
        { searchName: variant, village: 'Anand', occasion: 'Wedding' },
      );
      assert.equal(variantMatch.needsDisambiguation, false, `Failed for ${variant}`);
      assert.equal(variantMatch.matchingConfidence, 'High', `Expected High confidence for ${variant}`);
      assert.equal(variantMatch.matchedFamily?.familyId, 'demo-fam-rameshbhai-anand');
      assert.equal(variantMatch.historicalRecords.length, 4);
    }

    // Scenario 3: Duplicate family names ("Ramesh Patel" without city) trigger disambiguation (Anand vs Surat)
    const disambig = await reciprocity.getFamilyGiftingInsight(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
      { searchName: 'Ramesh Patel', occasion: 'Wedding' },
    );
    assert.equal(disambig.needsDisambiguation, true);
    assert.ok(disambig.candidates.length >= 2);
    const villages = disambig.candidates.map((c) => c.village);
    assert.ok(villages.includes('Anand'));
    assert.ok(villages.includes('Surat'));

    // Scenario 4: Medium-confidence fuzzy spelling match ("Suresh Sheh" without city)
    const mediumMatch = await reciprocity.getFamilyGiftingInsight(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
      { searchName: 'Suresh Sheh', occasion: 'Wedding' },
    );
    assert.equal(mediumMatch.insufficientData, false);
    assert.equal(mediumMatch.matchingConfidence, 'Medium');
    assert.equal(mediumMatch.matchedFamily?.familyId, 'demo-fam-sureshbhai-shah');
    assert.ok(
      mediumMatch.dataLimitations.some((d) => d.toLowerCase().includes('medium confidence')),
      'Medium confidence response must explain matching uncertainty',
    );

    // Scenario 5: Low-confidence similar name + different city blocks unsupported recommendations
    const lowMatch = await reciprocity.getFamilyGiftingInsight(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
      { searchName: 'Mukul Trivedi', village: 'Jaipur', occasion: 'Wedding' },
    );
    assert.equal(lowMatch.matchingConfidence, 'Low');
    assert.equal(lowMatch.insufficientData, true);
    assert.equal(lowMatch.suggestedRange, null);

    // Scenario 6: Insufficient historical data (Kiran Patel with only 1 incomplete historical record)
    const sparse = await reciprocity.getFamilyGiftingInsight(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
      { searchName: 'Kiran Patel', occasion: 'Wedding' },
    );
    assert.equal(sparse.insufficientData, true);
    assert.equal(sparse.suggestedRange, null);
    assert.equal(sparse.historicalRecords.length, 1);
    assert.equal(sparse.explanation, RECIPROCITY_INSUFFICIENT_MESSAGE);
    assert.equal(
      sparse.explanation,
      'Not enough historical information to generate a reliable suggestion.',
    );
  });

  it('powers all 3 Group Gift Coordinator scenarios, AI coordination, Privacy Guardian, and Neha Kulkarni isolation on WW-DEMO-2027', async () => {
    const store = new InMemoryDemoStore();
    await seedDemoWedding(store, { forceReset: false });

    const guardian = new PrivacyGuardianService(store);
    const phase4 = new Phase4Service(store);
    const groupGifts = new GroupGiftService(store);

    // Blocked comparison query
    const blocked = await guardian.askPrivacyGuardian(
      DEMO_WEDDING_ID,
      DEMO_SAMPLE_GUEST_UID,
      'Who contributed the least?',
    );
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.answer, PRIVACY_GUARDIAN_BLOCKED_RESPONSE);

    // Safe self-receipt query for Neha Kulkarni
    const ownReceipt = await guardian.askPrivacyGuardian(
      DEMO_WEDDING_ID,
      DEMO_SAMPLE_GUEST_UID,
      'Show my own receipt',
    );
    assert.equal(ownReceipt.blocked, false);
    assert.ok(ownReceipt.safeActions.some((a) => a.id === 'own_receipt' || a.id === 'own_contribution'));

    // Neha sees ONLY her own contributions (never Rahul Verma's or Kavita Sharma's)
    const nehaContribs = await phase4.getGuestContributions(
      DEMO_WEDDING_ID,
      DEMO_SAMPLE_GUEST_UID,
    );
    assert.equal(nehaContribs.length, 3);
    for (const view of nehaContribs) {
      const raw = await store.getDoc(`weddings/${DEMO_WEDDING_ID}/contributions/${view.contributionId}`);
      assert.equal(raw?.guestId, DEMO_SAMPLE_GUEST_UID);
    }

    // Couple sees ALL 3 interconnected Group Gift scenarios with exact computed figures & privacy
    const coupleGroups = await groupGifts.listGroupGiftsForUser(
      DEMO_WEDDING_ID,
      DEMO_COUPLE_UID,
    );
    assert.equal(coupleGroups.length, 3);

    // Scenario 1: Smart Television (₹40,000, College Friends, Organizer Rahul Verma)
    // Proposed ₹30,000, Remaining gap ₹10,000, Verified payments ₹0 (proposed ≠ verified!)
    const tvGift = coupleGroups.find((g) => g.proposal.groupGiftId === 'demo-gg-television');
    assert.ok(tvGift);
    assert.equal(tvGift.proposal.giftName, 'Smart Television');
    assert.equal(tvGift.proposal.groupName, 'College Friends');
    assert.equal(tvGift.proposal.organizerName, 'Rahul Verma');
    assert.equal(tvGift.proposal.targetAmount, 40000);
    assert.equal(tvGift.summary.acceptedParticipantCount, 5);
    assert.equal(tvGift.summary.totalProposed, 30000);
    assert.equal(tvGift.summary.remainingProposedGap, 10000);
    assert.equal(tvGift.summary.totalVerifiedReceived, 0);
    assert.equal(tvGift.summary.readyForPurchaseAuthorization, false);
    // Strict privacy: participants safe list must NEVER leak other users' contribution numbers
    for (const p of tvGift.participants) {
      if (!p.isCurrentUser) {
        assert.equal(p.proposedContribution, null);
        assert.equal(p.committedContribution, null);
      }
    }

    // AI Group Gift Coordinator responds with non-binding suggestions & alternatives for Smart Television
    const tvAdvice = await groupGifts.askNegotiationAssistant(
      DEMO_WEDDING_ID,
      'demo-gg-television',
      DEMO_COUPLE_UID,
      'How can we handle the remaining ₹10,000 gap without pressuring anyone?',
    );
    assert.ok(tvAdvice.answer.length > 0);
    assert.ok(tvAdvice.voluntaryOptions.length >= 1);
    assert.ok(tvAdvice.alternativeGifts.length >= 1);
    assert.ok(tvAdvice.nonBindingNotice.toLowerCase().includes('non-binding'));

    // Scenario 2: Premium Dinner Set (₹12,000, Family Members, Organizer Kavita Sharma)
    // All 5 family members approved + all 5 UPI payments verified RECEIVED_WITH_LOVE -> Ready to purchase!
    const dinnerSet = coupleGroups.find((g) => g.proposal.groupGiftId === 'demo-gg-dinner-set');
    assert.ok(dinnerSet);
    assert.equal(dinnerSet.proposal.giftName, 'Premium Dinner Set');
    assert.equal(dinnerSet.proposal.groupName, 'Family Members');
    assert.equal(dinnerSet.proposal.organizerName, 'Kavita Sharma');
    assert.equal(dinnerSet.proposal.targetAmount, 12000);
    assert.equal(dinnerSet.summary.acceptedParticipantCount, 5);
    assert.equal(dinnerSet.summary.totalCommitted, 12000);
    assert.equal(dinnerSet.summary.totalVerifiedReceived, 12000);
    assert.equal(dinnerSet.summary.remainingVerifiedGap, 0);
    assert.equal(dinnerSet.summary.approvalPolicyMet, true);
    assert.equal(dinnerSet.summary.readyForPurchaseAuthorization, true);
    assert.equal(dinnerSet.readyMessage, 'Your group gift is ready!');

    // Scenario 3: Digital Camera (₹25,000, Cousins Group, Organizer Jignesh Parmar)
    // Rahul Verma (₹4,000) DECLINED -> strictly excluded from totals & never redistributed!
    const cameraGift = coupleGroups.find((g) => g.proposal.groupGiftId === 'demo-gg-camera');
    assert.ok(cameraGift);
    assert.equal(cameraGift.proposal.giftName, 'Digital Camera');
    assert.equal(cameraGift.proposal.groupName, 'Cousins Group');
    assert.equal(cameraGift.proposal.organizerName, 'Jignesh Parmar');
    assert.equal(cameraGift.proposal.targetAmount, 25000);
    const declinedRahul = cameraGift.participants.find(
      (p) => p.displayName === 'Rahul Verma' && p.invitationStatus === 'DECLINED',
    );
    assert.ok(declinedRahul, 'Rahul Verma must appear as DECLINED');
    const invitedDhruv = cameraGift.participants.find(
      (p) => p.displayName === 'Dhruv Mistry' && p.invitationStatus === 'INVITED',
    );
    assert.ok(invitedDhruv, 'Dhruv Mistry must appear as INVITED (awaiting response)');
    assert.equal(cameraGift.summary.acceptedParticipantCount, 3);
    assert.equal(cameraGift.summary.totalProposed, 16000); // Jignesh 8k + Mehul 5k + Pooja 3k (Rahul 4k & Dhruv 5k excluded)
    assert.equal(cameraGift.summary.totalCommitted, 13000); // Jignesh 8k + Mehul 5k
    assert.equal(cameraGift.summary.remainingProposedGap, 9000);
    assert.equal(cameraGift.summary.remainingCommittedGap, 12000);
    assert.equal(cameraGift.summary.totalVerifiedReceived, 0);

    // Sample guest Neha Kulkarni sees her College Friends invitation cleanly with zero leak of others' amounts
    const nehaGroups = await groupGifts.listGroupGiftsForUser(
      DEMO_WEDDING_ID,
      DEMO_SAMPLE_GUEST_UID,
    );
    assert.equal(nehaGroups.length, 1);
    assert.equal(nehaGroups[0].proposal.groupGiftId, 'demo-gg-television');
    assert.equal(nehaGroups[0].myParticipant?.invitationStatus, 'INVITED');
    for (const p of nehaGroups[0].participants) {
      if (!p.isCurrentUser) {
        assert.equal(p.proposedContribution, null);
        assert.equal(p.committedContribution, null);
      }
    }
  });

  it('protects demo token & reset routes against arbitrary wedding IDs, unauthorized callers, and rapid resets', async () => {
    const store = new InMemoryDemoStore();
    await seedDemoWedding(store, { forceReset: false });

    const mintedCalls: Array<{ uid: string; claims: Record<string, unknown> }> = [];
    const mockTokenIssuer = {
      async createCustomToken(uid: string, claims: Record<string, unknown>): Promise<string> {
        mintedCalls.push({ uid, claims });
        return `mock-custom-token-${uid}`;
      },
    };

    const app = express();
    app.use(express.json());
    const mockAuthMiddleware = async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction,
    ) => {
      const authHeader = req.headers.authorization || '';
      if (authHeader === 'Bearer demo-couple') {
        req.decodedToken = {
          uid: DEMO_COUPLE_UID,
          [DEMO_COUPLE_CLAIM_KEY]: DEMO_WEDDING_ID,
          [DEMO_ROLE_CLAIM_KEY]: 'couple',
        } as unknown as AuthenticatedRequest['decodedToken'];
        next();
        return;
      }
      if (authHeader === 'Bearer demo-guest') {
        req.decodedToken = {
          uid: DEMO_SAMPLE_GUEST_UID,
          [DEMO_COUPLE_CLAIM_KEY]: DEMO_WEDDING_ID,
          [DEMO_ROLE_CLAIM_KEY]: 'guest',
        } as unknown as AuthenticatedRequest['decodedToken'];
        next();
        return;
      }
      if (authHeader === 'Bearer real-couple') {
        req.decodedToken = {
          uid: 'real-couple-uid',
          email_verified: true,
        } as unknown as AuthenticatedRequest['decodedToken'];
        next();
        return;
      }
      res.status(401).json({ error: 'Unauthenticated', code: 'UNAUTHENTICATED' });
    };

    app.use(
      createDemoRouter({
        adminApp: null,
        tokenIssuer: mockTokenIssuer,
        store,
        firebaseProjectId: 'test-project',
        requireAuthenticatedFirebaseUser: mockAuthMiddleware,
        resetRateLimiter: new InMemoryRateLimiter({
          windowMs: 60_000,
          maxRequests: 5,
          cooldownMs: 30_000,
        }),
      }),
    );

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const baseUrl = `http://127.0.0.1:${address.port}`;

      // 1. Status endpoint
      const statusRes = await fetch(`${baseUrl}/api/demo/status`);
      assert.equal(statusRes.status, 200);
      const statusJson = (await statusRes.json()) as Record<string, unknown>;
      assert.equal(statusJson.weddingId, DEMO_WEDDING_ID);
      assert.equal(statusJson.invitationCode, DEMO_INVITATION_CODE);
      assert.equal(statusJson.sampleGuestName, DEMO_SAMPLE_GUEST_NAME);
      assert.equal(statusJson.seeded, true);

      // 2. Reject arbitrary weddingId on couple token
      const badCoupleToken = await fetch(`${baseUrl}/api/demo/token/couple`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: 'WW-REAL-001' }),
      });
      assert.equal(badCoupleToken.status, 400);

      // 3. Valid couple token minting
      const okCoupleToken = await fetch(`${baseUrl}/api/demo/token/couple`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(okCoupleToken.status, 200);
      const coupleTokenJson = (await okCoupleToken.json()) as Record<string, unknown>;
      assert.equal(coupleTokenJson.uid, DEMO_COUPLE_UID);
      assert.equal(isValidDemoCoupleClaims({ uid: DEMO_COUPLE_UID, ...mintedCalls[0].claims }), true);

      // 4. Reject arbitrary guestId on guest token
      const badGuestToken = await fetch(`${baseUrl}/api/demo/token/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID, guestId: 'demo-guest-rahul-verma' }),
      });
      assert.equal(badGuestToken.status, 400);

      // 5. Valid sample guest token minting (Neha Kulkarni)
      const okGuestToken = await fetch(`${baseUrl}/api/demo/token/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(okGuestToken.status, 200);
      assert.equal(
        isValidDemoGuestClaims({ uid: DEMO_SAMPLE_GUEST_UID, ...mintedCalls[1].claims }),
        true,
      );

      // 6. Reset rejects unauthenticated, real couple, demo guest, and non-demo weddingId
      const unauthReset = await fetch(`${baseUrl}/api/demo/reset`, { method: 'POST' });
      assert.equal(unauthReset.status, 401);

      const guestReset = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-guest', 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(guestReset.status, 403);

      const realCoupleReset = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: { Authorization: 'Bearer real-couple', 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(realCoupleReset.status, 403);

      const wrongWeddingReset = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-couple', 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: 'WW-REAL-001' }),
      });
      assert.equal(wrongWeddingReset.status, 400);

      // 7. Authorized demo couple reset succeeds
      const okReset = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-couple', 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(okReset.status, 200);
      const resetJson = (await okReset.json()) as { success: boolean };
      assert.equal(resetJson.success, true);

      // 8. Immediate second reset is rate-limited (429)
      const rateLimited = await fetch(`${baseUrl}/api/demo/reset`, {
        method: 'POST',
        headers: { Authorization: 'Bearer demo-couple', 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(rateLimited.status, 429);
      assert.ok(rateLimited.headers.get('retry-after'));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('falls back cleanly to verified anonymous demo sessions when custom token signing throws Error while parsing response data', async () => {
    const store = new InMemoryDemoStore();
    await seedDemoWedding(store, { forceReset: false });

    const failingTokenIssuer = {
      async createCustomToken(): Promise<string> {
        const err = new Error('Error while parsing response data') as Error & { code?: string };
        err.code = 'app/unable-to-parse-response';
        throw err;
      },
    };

    const verifyRawIdToken = async (idToken: string) => {
      if (idToken === 'anon-token-1') {
        return {
          uid: 'anon-uid-demo-1',
          firebase: { sign_in_provider: 'anonymous' },
        } as unknown as NonNullable<AuthenticatedRequest['decodedToken']>;
      }
      if (idToken === 'google-token-real') {
        return {
          uid: 'real-google-user-99',
          email: 'real@example.com',
          email_verified: true,
          firebase: { sign_in_provider: 'google.com' },
        } as unknown as NonNullable<AuthenticatedRequest['decodedToken']>;
      }
      throw new Error('Invalid token');
    };

    const app = express();
    app.use(express.json());
    app.use(
      createDemoRouter({
        adminApp: null,
        tokenIssuer: failingTokenIssuer,
        verifyRawIdToken,
        store,
        firebaseProjectId: 'test-project',
        requireAuthenticatedFirebaseUser: (_req, res) => {
          res.status(401).json({ error: 'Unauthenticated' });
        },
        resetRateLimiter: new InMemoryRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
        tokenRateLimiter: new InMemoryRateLimiter({ windowMs: 60_000, maxRequests: 50 }),
      }),
    );

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      // 1. Token route degrades smoothly to anonymous_session (200 OK, never 500)
      const coupleTokenRes = await fetch(`${baseUrl}/api/demo/token/couple`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(coupleTokenRes.status, 200);
      const coupleTokenJson = (await coupleTokenRes.json()) as {
        mode: string;
        customToken: string | null;
      };
      assert.equal(coupleTokenJson.mode, 'anonymous_session');
      assert.equal(coupleTokenJson.customToken, null);

      const guestTokenRes = await fetch(`${baseUrl}/api/demo/token/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(guestTokenRes.status, 200);
      const guestTokenJson = (await guestTokenRes.json()) as { mode: string };
      assert.equal(guestTokenJson.mode, 'anonymous_session');

      // 2. Real Google accounts are NEVER allowed to bind a demo fallback session
      const googleDenied = await fetch(`${baseUrl}/api/demo/session/couple`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer google-token-real',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(googleDenied.status, 403);

      // 3. Verified anonymous user activates isolated WW-DEMO-2027 couple session
      const activated = await fetch(`${baseUrl}/api/demo/session/couple`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer anon-token-1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ weddingId: DEMO_WEDDING_ID }),
      });
      assert.equal(activated.status, 200);
      const activatedJson = (await activated.json()) as {
        active: boolean;
        role: string;
        effectiveUid: string;
      };
      assert.equal(activatedJson.active, true);
      assert.equal(activatedJson.role, 'couple');
      assert.equal(activatedJson.effectiveUid, DEMO_COUPLE_UID);

      // 4. GET /api/demo/session/me restores active demo session
      const meRes = await fetch(`${baseUrl}/api/demo/session/me`, {
        headers: { Authorization: 'Bearer anon-token-1' },
      });
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as { active: boolean; role: string };
      assert.equal(meJson.active, true);
      assert.equal(meJson.role, 'couple');

      // 5. POST /api/demo/session/logout revokes session cleanly
      const logoutRes = await fetch(`${baseUrl}/api/demo/session/logout`, {
        method: 'POST',
        headers: { Authorization: 'Bearer anon-token-1' },
      });
      assert.equal(logoutRes.status, 200);

      const meAfter = await fetch(`${baseUrl}/api/demo/session/me`, {
        headers: { Authorization: 'Bearer anon-token-1' },
      });
      const meAfterJson = (await meAfter.json()) as { active: boolean };
      assert.equal(meAfterJson.active, false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
