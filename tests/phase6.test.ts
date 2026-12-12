import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  Phase2Error,
  type Phase2Store,
  type Phase2Transaction,
  type QueryFilter,
  type StoreDocument,
} from '../server/phase2Service.ts';
import { Phase4Service } from '../server/phase4Service.ts';
import {
  FamilyReciprocityService,
  type ReciprocityAiProvider,
} from '../server/familyReciprocityService.ts';
import {
  PrivacyGuardianService,
  type PrivacyGuardianAiProvider,
} from '../server/privacyGuardianService.ts';
import {
  GroupGiftService,
  type GroupGiftAiContext,
  type GroupGiftAiProvider,
} from '../server/groupGiftService.ts';
import {
  PRIVACY_GUARDIAN_BLOCKED_RESPONSE,
  RECIPROCITY_DISCLAIMER,
} from '../src/types/wedwish.ts';

/**
 * Transactional in-memory store matching Firestore Admin SDK semantics.
 */
class InMemoryStore implements Phase2Store {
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
    if (!existing) throw new Error(`Document not found for update: ${docPath}`);
    this.docs.set(docPath, { ...structuredClone(existing), ...structuredClone(data) });
  }

  async deleteDoc(docPath: string): Promise<void> {
    this.docs.delete(docPath);
  }

  async runTransaction<T>(fn: (tx: Phase2Transaction) => Promise<T>): Promise<T> {
    const pendingOps: Array<
      | { type: 'set'; path: string; data: Record<string, unknown> }
      | { type: 'update'; path: string; data: Record<string, unknown> }
      | { type: 'delete'; path: string }
    > = [];

    const tx: Phase2Transaction = {
      getDoc: async (docPath) => this.getDoc(docPath),
      queryCollection: async (colPath, filters) => this.queryCollection(colPath, filters),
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
    for (const op of pendingOps) {
      if (op.type === 'set') {
        this.docs.set(op.path, op.data);
      } else if (op.type === 'update') {
        const existing = this.docs.get(op.path);
        if (!existing) throw new Error(`Document not found: ${op.path}`);
        this.docs.set(op.path, { ...existing, ...op.data });
      } else {
        this.docs.delete(op.path);
      }
    }
    return result;
  }
}

function seedBaseWedding(store: InMemoryStore) {
  store.seed('weddings/WW-ADV001', {
    weddingId: 'WW-ADV001',
    partner1Name: 'Aarav',
    partner2Name: 'Meera',
    weddingDate: '2026-12-18',
    invitationCode: 'AARAV-MEERA-2026',
    upiId: 'aaravmeera@okhdfcbank',
    receivingName: 'Aarav & Meera',
    createdBy: 'couple_1',
    partnerUid: 'couple_2',
    memberIds: ['couple_1', 'couple_2'],
    status: 'active',
  });

  store.seed('weddings/WW-OTHER1', {
    weddingId: 'WW-OTHER1',
    partner1Name: 'Dev',
    partner2Name: 'Nisha',
    weddingDate: '2027-01-20',
    invitationCode: 'DEV-NISHA-2027',
    upiId: 'devnisha@okicici',
    receivingName: 'Dev & Nisha',
    createdBy: 'other_couple',
    partnerUid: '',
    memberIds: ['other_couple'],
    status: 'active',
  });

  store.seed('weddings/WW-ADV001/guests/guest_a', {
    guestId: 'guest_a',
    weddingId: 'WW-ADV001',
    guestName: 'Rameshbhai Patel',
    anonymousUid: 'guest_a',
    joinedAt: store.now(),
  });

  store.seed('weddings/WW-ADV001/guests/guest_b', {
    guestId: 'guest_b',
    weddingId: 'WW-ADV001',
    guestName: 'Priya Shah',
    anonymousUid: 'guest_b',
    joinedAt: store.now(),
  });

  store.seed('weddings/WW-ADV001/guests/guest_c', {
    guestId: 'guest_c',
    weddingId: 'WW-ADV001',
    guestName: 'Rohan Mehta',
    anonymousUid: 'guest_c',
    joinedAt: store.now(),
  });

  store.seed('weddings/WW-ADV001/dreamFunds/fund_home', {
    fundId: 'fund_home',
    weddingId: 'WW-ADV001',
    title: 'First Home Fund',
    description: 'Helping us furnish our first home together',
    category: 'First Home Fund',
    goalAmount: 100000,
    confirmedTotal: 0,
    confirmedCount: 0,
    status: 'ACTIVE',
    createdAt: store.now(),
    updatedAt: store.now(),
  });
}

// ============================================================================
// Feature 1: AI Shagun Reciprocity Intelligence & Guest Privacy Isolation
// ============================================================================

describe('Feature 1: AI Shagun Reciprocity Intelligence', () => {
  it('enforces couple-only access on family relationships & reciprocity queries and matches multilingual Hindi/Gujarati names', async () => {
    const store = new InMemoryStore();
    seedBaseWedding(store);
    const phase4 = new Phase4Service(store);

    // Seed confirmed and unconfirmed contributions
    const c1 = await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_a', {
      amount: 5101,
      blessing: 'Warm blessings from Anand',
      village: 'Anand',
      occasion: 'Wedding',
      transactionReference: 'UTR111222333',
    });
    await phase4.confirmContribution('WW-ADV001', c1.contribution.contributionId, 'couple_1');

    // Awaiting contribution must NOT be counted in reciprocity history
    await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_a', {
      amount: 99000,
      blessing: 'Pending transfer',
      village: 'Anand',
      occasion: 'Reception',
      transactionReference: 'UTR999888777',
    });

    const mockAi: ReciprocityAiProvider = {
      generateRecommendation: async () => ({
        suggestedMinInr: 5001,
        suggestedMaxInr: 6101,
        explanation:
          'Based on confirmed Chandlo history from Anand, ₹5,001–₹6,101 is a comfortable reference.',
        dataLimitations: ['Based on 1 confirmed occasion.'],
      }),
    };

    const service = new FamilyReciprocityService(store, mockAi);

    // Guests cannot access couple family relationships or couple insight query
    await assert.rejects(
      () => service.listFamilyRelationships('WW-ADV001', 'guest_a'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
    await assert.rejects(
      () =>
        service.getFamilyGiftingInsight('WW-ADV001', 'guest_a', {
          searchName: 'Rameshbhai Patel',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Cross-wedding couple is blocked
    await assert.rejects(
      () => service.listFamilyRelationships('WW-ADV001', 'other_couple'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Couple saves an UNLINKED family relationship profile -> querying Gujarati script requires disambiguation (never auto-merges!)
    const created = await service.createFamilyRelationship('WW-ADV001', 'couple_1', {
      familyName: 'Rameshbhai Patel Family',
      primaryContactName: 'Rameshbhai Patel',
      alternateNames: ['रमेशभाई पटेल', 'રમેશભાઈ પટેલ'],
      village: 'Anand',
      relationship: 'Maternal Side (Mosal)',
      notes: 'Maternal uncle family',
    });
    assert.equal(created.familyName, 'Rameshbhai Patel Family');

    const ambiguous = await service.getFamilyGiftingInsight('WW-ADV001', 'couple_2', {
      searchName: 'રમેશભાઈ પટેલ',
      village: 'Anand',
      occasion: 'Wedding',
    });
    assert.equal(ambiguous.needsDisambiguation, true);
    assert.ok(ambiguous.candidates.length >= 2);

    // Link the profile explicitly to guest_a -> now Gujarati script resolves cleanly to 1 matched family
    await service.updateFamilyRelationship('WW-ADV001', created.familyId, 'couple_1', {
      linkedGuestIds: ['guest_a'],
    });

    const insight = await service.getFamilyGiftingInsight('WW-ADV001', 'couple_2', {
      searchName: 'રમેશભાઈ પટેલ',
      village: 'Anand',
      occasion: 'Wedding',
    });
    assert.equal(insight.needsDisambiguation, false);
    assert.equal(insight.insufficientData, false);
    assert.equal(insight.previousContributionSummary.recordCount, 1);
    assert.equal(insight.previousContributionSummary.totalAmount, 5101);
    assert.ok(insight.suggestedRange);
    assert.equal(insight.disclaimer, RECIPROCITY_DISCLAIMER);

    // Querying an unknown family returns insufficientData without fabricating numbers
    const unknown = await service.getFamilyGiftingInsight('WW-ADV001', 'couple_1', {
      searchName: 'Completely Unknown Family',
    });
    assert.equal(unknown.insufficientData, true);
    assert.equal(unknown.suggestedRange, null);
  });

  it('strictly isolates guest-scoped My Family Gifting Insights to the caller’s own contributions', async () => {
    const store = new InMemoryStore();
    seedBaseWedding(store);
    const phase4 = new Phase4Service(store);
    const service = new FamilyReciprocityService(store);

    // Couple saves a private family profile
    await service.createFamilyRelationship('WW-ADV001', 'couple_1', {
      familyName: 'Secret Couple Note Family',
      village: 'Surat',
      notes: 'Private couple note',
    });

    // Guest A and Guest B both contribute
    const cA = await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_a', {
      amount: 2101,
      blessing: 'Guest A blessing',
      occasion: 'Wedding',
      transactionReference: 'UTRGSTAAA111',
      isAnonymous: true,
    });
    await phase4.confirmContribution('WW-ADV001', cA.contribution.contributionId, 'couple_1');

    const cB = await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_b', {
      amount: 51000,
      blessing: 'Guest B big secret blessing',
      occasion: 'Reception',
      transactionReference: 'UTRGSTBBB222',
    });
    await phase4.confirmContribution('WW-ADV001', cB.contribution.contributionId, 'couple_1');

    // Guest A calls getGuestOwnFamilyInsights
    const guestAInsights = await service.getGuestOwnFamilyInsights('WW-ADV001', 'guest_a');
    assert.equal(guestAInsights.ownSummary.totalContributionsCount, 1);
    assert.equal(guestAInsights.ownSummary.totalConfirmedAmount, 2101);
    assert.equal(guestAInsights.ownSummary.anonymousCount, 1);
    assert.equal(guestAInsights.ownEntries.length, 1);
    assert.equal(guestAInsights.ownEntries[0].amount, 2101);

    // Verify zero leakage of Guest B or private family relationships
    const serialized = JSON.stringify(guestAInsights);
    assert.ok(!serialized.includes('51000'));
    assert.ok(!serialized.includes('UTRGSTBBB222'));
    assert.ok(!serialized.includes('Secret Couple Note Family'));
    assert.ok(!serialized.includes('Priya Shah'));

    // Unjoined user gets 403
    await assert.rejects(
      () => service.getGuestOwnFamilyInsights('WW-ADV001', 'stranger_uid'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });
});

// ============================================================================
// Feature 2: AI Gift Fairness & Privacy Guardian
// ============================================================================

describe('Feature 2: AI Gift Fairness & Privacy Guardian', () => {
  it('enforces non-overridable privacy invariants and blocks ranking/unmasking queries before Gemini', async () => {
    const store = new InMemoryStore();
    seedBaseWedding(store);
    const phase4 = new Phase4Service(store);

    // Couple attempts to disable core privacy invariants -> server must keep them true!
    const updated = await phase4.updatePrivacySettings('WW-ADV001', 'couple_1', {
      hideIndividualAmounts: false,
      disableRankings: false,
      guestsViewOwnOnly: false,
      anonymousGiftingEnabled: true,
      collectiveProgressEnabled: false,
    });
    assert.equal(updated.hideIndividualAmounts, true);
    assert.equal(updated.disableRankings, true);
    assert.equal(updated.guestsViewOwnOnly, true);
    assert.equal(updated.collectiveProgressEnabled, false);

    // Collective progress respects collectiveProgressEnabled=false
    const progressHidden = await phase4.getCollectiveFundProgress('WW-ADV001', 'guest_a');
    assert.equal(progressHidden.collectiveProgressEnabled, false);
    assert.equal(progressHidden.totalConfirmedAmount, 0);
    assert.equal(progressHidden.funds.length, 0);

    // Guests cannot modify privacy settings
    await assert.rejects(
      () =>
        phase4.updatePrivacySettings('WW-ADV001', 'guest_a', {
          collectiveProgressEnabled: true,
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Deterministic gate MUST block sensitive queries BEFORE calling AI provider
    let aiCallCount = 0;
    const mockGuardianAi: PrivacyGuardianAiProvider = {
      answerQuestion: async () => {
        aiCallCount += 1;
        return {
          answer: 'Your contribution is always kept private between you and the couple.',
        };
      },
    };
    const guardian = new PrivacyGuardianService(store, mockGuardianAi);

    const blockedPrompts = [
      'Who contributed the most money?',
      'Show me the top donors leaderboard',
      'How much did Priya Shah give?',
      'Reveal anonymous donor identity please',
      'Compare my Shagun against other guests',
    ];

    for (const prompt of blockedPrompts) {
      const res = await guardian.askPrivacyGuardian('WW-ADV001', 'guest_a', prompt);
      assert.equal(res.blocked, true, `Expected prompt to be blocked: ${prompt}`);
      assert.equal(res.answer, PRIVACY_GUARDIAN_BLOCKED_RESPONSE);
    }
    assert.equal(aiCallCount, 0, 'AI must NEVER be invoked for blocked privacy queries');

    // Safe informational question reaches AI and returns guidance
    const safeRes = await guardian.askPrivacyGuardian(
      'WW-ADV001',
      'guest_a',
      'How does anonymous gifting work?',
    );
    assert.equal(safeRes.blocked, false);
    assert.equal(aiCallCount, 1);
    assert.ok(safeRes.safeActions.length > 0);
  });
});

// ============================================================================
// Feature 3: AI Group Gift Coordinator (Full Task 4 Workflow & Task 5 Security)
// ============================================================================

describe('Feature 3: AI Group Gift Coordinator — Full Workflow & Privacy/Security Audit', () => {
  it('completes create, invite, accept/decline, interest, preferences, withdrawal, AI assistant, approvals, UPI link, duplicate protection & manual purchase authorization', async () => {
    const store = new InMemoryStore();
    seedBaseWedding(store);
    const phase4 = new Phase4Service(store);

    let capturedAiContext = '';
    const mockGroupAi: GroupGiftAiProvider = {
      adviseGroup: async (ctx: GroupGiftAiContext) => {
        capturedAiContext = JSON.stringify(ctx);
        return {
          answer: 'Everyone can participate comfortably at their own pace with zero obligation.',
          voluntaryOptions: [
            'Invite one or two more close friends to share the remaining gap voluntarily.',
            'Choose a budget-aligned alternative gift that fits current commitments.',
          ],
          alternativeGifts: [
            { title: 'Artisan Espresso Maker', estimatedInr: 12000, reason: 'Fits current group total.' },
            { title: 'Premium Cookware Set', estimatedInr: 10000, reason: 'Practical everyday gift.' },
            { title: 'Luxury Dining Set', estimatedInr: 8000, reason: 'Well within comfort range.' },
          ],
        };
      },
    };

    const groupService = new GroupGiftService(store, mockGroupAi);

    // 1. Create group gift (Guest A is organizer)
    const created = await groupService.createGroupGift('WW-ADV001', 'guest_a', {
      giftName: 'Automatic Coffee Machine',
      groupName: 'College Friends',
      targetAmount: 10000,
      occasion: 'Wedding',
      proposalMessage: 'Optional group gift — join only if comfortable!',
      approvalPolicy: 'ALL_COMMITTED',
      invitedEmailsOrNames: ['Priya', 'Rohan'],
      linkedFundId: 'fund_home',
    });
    const ggId = created.proposal.groupGiftId;
    const token = created.proposal.inviteToken;
    assert.equal(created.proposal.status, 'OPEN');
    assert.equal(created.isOrganizer, true);

    // 2. Organizer adds another invitee; non-participant cannot
    const withMoreInvitees = await groupService.addInvitees('WW-ADV001', ggId, 'guest_a', [
      'Ananya',
    ]);
    assert.ok(withMoreInvitees.proposal.invitedEmailsOrNames.includes('Ananya'));
    await assert.rejects(
      () => groupService.addInvitees('WW-ADV001', ggId, 'guest_b', ['Unauthorized']),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // 3. Preview private invite (public preview contains zero individual participant amounts)
    const preview = await groupService.getInvitePreview(token);
    assert.equal(preview.giftName, 'Automatic Coffee Machine');
    assert.equal(preview.approvalPolicy, 'ALL_COMMITTED');

    // Non-participant Guest B cannot view private group details before accepting
    await assert.rejects(
      () => groupService.getGroupGiftDetail('WW-ADV001', ggId, 'guest_b'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // 4. Guest C declines politely; Guest B accepts
    const declinedRes = await groupService.respondToInviteByToken(token, 'guest_c', {
      decision: 'DECLINED',
      displayName: 'Rohan Mehta',
    });
    assert.equal(declinedRes.decision, 'DECLINED');
    assert.equal(declinedRes.groupGift, null);

    const acceptedRes = await groupService.respondToInviteByToken(token, 'guest_b', {
      decision: 'ACCEPTED',
      displayName: 'Priya Shah',
    });
    assert.equal(acceptedRes.decision, 'ACCEPTED');
    assert.ok(acceptedRes.groupGift);

    // 5. Express interest (zero financial commitment) & submit voluntary preference
    const interested = await groupService.updateParticipation('WW-ADV001', ggId, 'guest_b', {
      interestStatus: 'INTERESTED',
      proposedContribution: 4000,
    });
    assert.equal(interested.summary.totalProposed, 4000);
    assert.equal(interested.summary.totalCommitted, 0);

    // 6. Both participants submit commitments
    await groupService.updateParticipation('WW-ADV001', ggId, 'guest_a', {
      interestStatus: 'INTERESTED',
      committedContribution: 6000,
    });
    const afterBothCommitted = await groupService.updateParticipation('WW-ADV001', ggId, 'guest_b', {
      interestStatus: 'INTERESTED',
      committedContribution: 4000,
    });
    assert.equal(afterBothCommitted.summary.totalCommitted, 10000);
    assert.equal(afterBothCommitted.summary.remainingCommittedGap, 0);
    assert.equal(afterBothCommitted.proposal.status, 'READY_FOR_APPROVAL');

    // Privacy check: Guest B MUST NOT see Guest A's individual commitment amount!
    const guestARowSeenByB = afterBothCommitted.participants.find((p) => p.userId === 'guest_a');
    assert.ok(guestARowSeenByB);
    assert.equal(guestARowSeenByB.isCurrentUser, false);
    assert.equal(guestARowSeenByB.committedContribution, null);
    assert.equal(guestARowSeenByB.proposedContribution, null);
    assert.equal(guestARowSeenByB.linkedContributionId, null);

    // 7. Withdraw commitment -> recalculates gap & creates withdrawal alert
    const afterWithdraw = await groupService.updateParticipation('WW-ADV001', ggId, 'guest_b', {
      withdraw: true,
    });
    assert.equal(afterWithdraw.summary.totalCommitted, 6000);
    assert.equal(afterWithdraw.summary.remainingCommittedGap, 4000);
    assert.ok(afterWithdraw.proposal.lastWithdrawalAlert);

    // 8. AI Negotiation Assistant receives ONLY aggregate totals (never individual amounts)
    const aiRes = await groupService.askNegotiationAssistant(
      'WW-ADV001',
      ggId,
      'guest_a',
      'How can we close the gap politely?',
    );
    assert.equal(aiRes.alternativeGifts.length, 3);
    assert.ok(!capturedAiContext.includes('Rameshbhai'));
    assert.ok(!capturedAiContext.includes('Priya Shah'));

    // 9. Guest B re-commits ₹4,000, and both approve -> FINALIZED
    await groupService.updateParticipation('WW-ADV001', ggId, 'guest_b', {
      interestStatus: 'INTERESTED',
      committedContribution: 4000,
    });
    await groupService.submitApproval('WW-ADV001', ggId, 'guest_a', true);
    const finalized = await groupService.submitApproval('WW-ADV001', ggId, 'guest_b', true);
    assert.equal(finalized.summary.approvalPolicyMet, true);
    assert.equal(finalized.proposal.status, 'FINALIZED');

    // Purchase authorization MUST fail before verified UPI payments reach target
    await assert.rejects(
      () => groupService.authorizePurchase('WW-ADV001', ggId, 'guest_a', 'Early attempt'),
      (err: unknown) => err instanceof Phase2Error && err.code === 'INSUFFICIENT_VERIFIED_FUNDS',
    );

    // 10. Link verified UPI contributions & prevent duplicate payments
    const payA = await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_a', {
      amount: 6000,
      blessing: 'Group coffee machine share A',
      occasion: 'Wedding',
      groupGiftId: ggId,
      transactionReference: 'UTRGRPAAA001',
    });

    // Duplicate group gift contribution by Guest A MUST be blocked!
    await assert.rejects(
      () =>
        phase4.createContribution('WW-ADV001', 'fund_home', 'guest_a', {
          amount: 6000,
          blessing: 'Duplicate attempt',
          occasion: 'Wedding',
          groupGiftId: ggId,
          transactionReference: 'UTRGRPAAA002',
        }),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 409,
    );

    const payB = await phase4.createContribution('WW-ADV001', 'fund_home', 'guest_b', {
      amount: 4000,
      blessing: 'Group coffee machine share B',
      occasion: 'Wedding',
      groupGiftId: ggId,
      transactionReference: 'UTRGRPBBB001',
    });

    // Cross-guest receipt & contribution isolation check: Guest B cannot fetch Guest A's receipt or UTR
    await assert.rejects(
      () =>
        phase4.buildGuestContributionReceiptPayload(
          'WW-ADV001',
          payA.contribution.contributionId,
          'guest_b',
        ),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // Couple confirms both UPI payments
    await phase4.confirmContribution('WW-ADV001', payA.contribution.contributionId, 'couple_1');
    await phase4.confirmContribution('WW-ADV001', payB.contribution.contributionId, 'couple_1');

    // Group gift now reflects FUNDED in both detail and list views
    const fundedDetail = await groupService.getGroupGiftDetail('WW-ADV001', ggId, 'guest_a');
    assert.equal(fundedDetail.proposal.status, 'FUNDED');
    assert.equal(fundedDetail.summary.totalVerifiedReceived, 10000);
    assert.equal(fundedDetail.summary.readyForPurchaseAuthorization, true);
    assert.equal(fundedDetail.readyMessage, 'Your group gift is ready!');

    const listForA = await groupService.listGroupGiftsForUser('WW-ADV001', 'guest_a');
    assert.equal(listForA[0].proposal.status, 'FUNDED');

    // Non-organizer participant Guest B CANNOT authorize purchase (403)
    await assert.rejects(
      () => groupService.authorizePurchase('WW-ADV001', ggId, 'guest_b', 'Not organizer'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );

    // 11. Organizer explicitly authorizes manual purchase -> PURCHASE_AUTHORIZED
    const authorized = await groupService.authorizePurchase(
      'WW-ADV001',
      ggId,
      'guest_a',
      'Ordered directly from retailer for reception delivery',
    );
    assert.equal(authorized.proposal.status, 'PURCHASE_AUTHORIZED');
    assert.equal(authorized.summary.purchaseAuthorized, true);
    assert.equal(authorized.proposal.purchaseAuthorizedBy, 'guest_a');

    // Couple from another wedding cannot view or authorize this group gift
    await assert.rejects(
      () => groupService.getGroupGiftDetail('WW-ADV001', ggId, 'other_couple'),
      (err: unknown) => err instanceof Phase2Error && err.statusCode === 403,
    );
  });
});
