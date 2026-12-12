/**
 * WedWish — Firestore Security Rules Verification Test Suite
 *
 * Verifies all adversarial payloads defined in security_spec.md
 * return PERMISSION_DENIED against firestore.rules.
 *
 * Run against a local Firebase Emulator with:
 *   firebase emulators:exec "npx tsx firestore.rules.test.ts"
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: 'unauthenticated' | 'anonymous_guest' | 'anonymous_guest_2' | 'verified_user_a' | 'verified_user_b' | 'verified_user_c';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on users/{uid} create',
    actor: 'verified_user_a',
    operation: 'create',
    path: 'users/uid-b',
    payload: {
      uid: 'uid-b',
      displayName: 'Spoofed User',
      email: 'b@example.com',
      photoURL: '',
      weddingIds: [],
      role: 'couple',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection (isAdmin: true) on users/{uid}',
    actor: 'verified_user_a',
    operation: 'create',
    path: 'users/uid-a',
    payload: {
      uid: 'uid-a',
      displayName: 'User A',
      email: 'a@example.com',
      photoURL: '',
      weddingIds: [],
      role: 'couple',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII Blanket Read on another user profile',
    actor: 'verified_user_b',
    operation: 'get',
    path: 'users/uid-a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Anonymous Guest attempting to create a wedding',
    actor: 'anonymous_guest',
    operation: 'create',
    path: 'weddings/WW-FAKE11',
    payload: {
      weddingId: 'WW-FAKE11',
      partner1Name: 'Anon',
      partner2Name: 'Guest',
      weddingDate: '2026-12-20',
      invitationCode: 'ANON-GUEST-1234',
      upiId: '',
      createdBy: 'anon-1',
      memberIds: ['anon-1'],
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing createdBy on wedding create',
    actor: 'verified_user_a',
    operation: 'create',
    path: 'weddings/WW-SPOOF1',
    payload: {
      weddingId: 'WW-SPOOF1',
      partner1Name: 'Aarav',
      partner2Name: 'Meera',
      weddingDate: '2026-12-20',
      invitationCode: 'AARAV-MEERA-9999',
      upiId: '',
      createdBy: 'uid-victim',
      memberIds: ['uid-victim'],
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Guest tampering with wedding details or UPI ID',
    actor: 'anonymous_guest',
    operation: 'update',
    path: 'weddings/WW-VALID1',
    payload: {
      partner1Name: 'Tampered',
      upiId: 'attacker@okaxis',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Tokenless Partner Join bypassing atomic invitation check',
    actor: 'verified_user_c',
    operation: 'update',
    path: 'weddings/WW-VALID1',
    payload: {
      memberIds: ['uid-a', 'uid-c'],
      acceptedInvitationToken: 'forged-token-1234567890',
      partner2DisplayName: 'Intruder',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Invitation Replay Attack on already accepted partner invitation',
    actor: 'verified_user_c',
    operation: 'update',
    path: 'partnerInvitations/accepted-token-1234567890',
    payload: {
      status: 'accepted',
      acceptedBy: 'uid-c',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Creator attempting to self-accept own partner invitation',
    actor: 'verified_user_a',
    operation: 'update',
    path: 'partnerInvitations/pending-token-1234567890',
    payload: {
      status: 'accepted',
      acceptedBy: 'uid-a',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Guest spoofing another guest anonymousUid',
    actor: 'anonymous_guest',
    operation: 'create',
    path: 'weddings/WW-VALID1/guests/anon-2',
    payload: {
      guestId: 'anon-2',
      weddingId: 'WW-VALID1',
      guestName: 'Imposter Guest',
      anonymousUid: 'anon-2',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned guest registration for non-existent wedding',
    actor: 'anonymous_guest',
    operation: 'create',
    path: 'weddings/WW-DOESNOTEXIST/guests/anon-1',
    payload: {
      guestId: 'anon-1',
      weddingId: 'WW-DOESNOTEXIST',
      guestName: 'Ghost Guest',
      anonymousUid: 'anon-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized resource poisoning payload on guestName (>80 chars)',
    actor: 'anonymous_guest',
    operation: 'create',
    path: 'weddings/WW-VALID1/guests/anon-1',
    payload: {
      guestId: 'anon-1',
      weddingId: 'WW-VALID1',
      guestName: 'A'.repeat(2048),
      anonymousUid: 'anon-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Guest attempting to self-confirm own money contribution',
    actor: 'anonymous_guest',
    operation: 'update',
    path: 'weddings/WW-VALID1/contributions/contrib-1',
    payload: {
      status: 'RECEIVED_WITH_LOVE',
      confirmedBy: 'anon-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Guest attempting to modify contribution amount during recheck',
    actor: 'anonymous_guest',
    operation: 'update',
    path: 'weddings/WW-VALID1/contributions/contrib-recheck-1',
    payload: {
      amount: 50001,
      transactionReference: 'UTR9988776655',
      status: 'AWAITING_PAYMENT_CHECK',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Guest attempting to read another guest money contribution',
    actor: 'anonymous_guest_2',
    operation: 'get',
    path: 'weddings/WW-VALID1/contributions/contrib-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Couple attempting to delete a reserved wishlist gift',
    actor: 'verified_user_a',
    operation: 'delete',
    path: 'weddings/WW-VALID1/gifts/gift-reserved-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 17,
    name: 'Couple attempting to inject obsolete gift approval status/fields on suggestion',
    actor: 'verified_user_a',
    operation: 'update',
    path: 'weddings/WW-VALID1/suggestions/sug-1',
    payload: {
      status: 'APPROVED',
      reviewedBy: 'uid-a',
      convertedGiftId: 'gift-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 18,
    name: 'User attempting to write to removed legacy chandloBooks collection',
    actor: 'verified_user_a',
    operation: 'create',
    path: 'chandloBooks/book-1',
    payload: {
      bookId: 'book-1',
      ownerUid: 'uid-a',
      title: 'Legacy Book',
      totalEntries: 0,
      totalAmount: 0,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 19,
    name: 'Guest attempting to read couple-only familyInsights or familyRelationships',
    actor: 'anonymous_guest',
    operation: 'get',
    path: 'weddings/WW-VALID1/familyInsights/fam-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 20,
    name: 'Couple attempting to disable non-overridable privacy invariants (disableRankings=false)',
    actor: 'verified_user_a',
    operation: 'update',
    path: 'weddings/WW-VALID1',
    payload: {
      privacySettings: {
        hideIndividualAmounts: false,
        hideContributorIdentities: false,
        disableRankings: false,
        anonymousGiftingEnabled: true,
        collectiveProgressEnabled: true,
        guestsViewOwnOnly: false,
      },
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 21,
    name: 'Guest attempting direct Firestore read of private groupGift proposal',
    actor: 'anonymous_guest',
    operation: 'get',
    path: 'weddings/WW-VALID1/groupGifts/gg-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 22,
    name: 'Participant attempting direct Firestore read of another participant contribution record',
    actor: 'anonymous_guest_2',
    operation: 'get',
    path: 'weddings/WW-VALID1/groupGifts/gg-1/participants/anon-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 23,
    name: 'Participant attempting direct Firestore write to forge groupGift purchaseAuthorized',
    actor: 'anonymous_guest',
    operation: 'update',
    path: 'weddings/WW-VALID1/groupGifts/gg-1',
    payload: {
      purchaseAuthorized: true,
      status: 'PURCHASE_AUTHORIZED',
    },
    expected: 'PERMISSION_DENIED',
  },
];

