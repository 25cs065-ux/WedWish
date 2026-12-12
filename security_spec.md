# WedWish — Security Specification & Threat Model

## 1. Data Invariants

1. **User PII Isolation (`users/{uid}`)**:
   - Every user profile document ID must equal `request.auth.uid` and `data.uid`.
   - Only the authenticated, email-verified owner can read, create, or update their own user profile.
   - Users cannot self-assign privileged roles (only `'couple'` or `'partner'`), cannot list other users, and cannot exceed 10 `weddingIds`.
2. **Wedding Ownership & Membership (`weddings/{weddingId}`)**:
   - Only verified Google users (`email_verified == true`) can create a wedding, and `createdBy` must equal `request.auth.uid`, with `memberIds == [request.auth.uid]`.
   - Only current members (`createdBy == request.auth.uid || partnerUid == request.auth.uid`) can read, list, or update their wedding.
   - `memberIds` is strictly bounded to `[1..2]` partners. A third user can never join an existing wedding.
   - `createdBy`, `weddingId`, `invitationCode`, and `createdAt` are immutable after creation.
   - Archived weddings (`status == 'archived'`) are terminally locked.
3. **Public Wedding Lookup (`weddingDirectory/{lookupKey}`)**:
   - Exposes ONLY non-sensitive welcome metadata (`partner1Name`, `partner2Name`, `weddingDate`, `weddingId`, `invitationCode`, `status`). Zero PII (`email`, `upiId`, `memberIds`) is stored here.
   - `allow list` is unconditionally denied (`false`) so weddings cannot be scraped or enumerated.
   - Creation is atomically tied to `weddings/{weddingId}` via `getAfter(...)`.
4. **Partner Invitations (`partnerInvitations/{token}`)**:
   - Tokens are 192-bit CSPRNG strings minted on the Node.js server; `allow list` is restricted solely to `resource.data.invitedBy == request.auth.uid`.
   - Only verified Google users (never anonymous guests) can accept a pending, unexpired invitation, and the creator cannot accept their own invitation (`invitedBy != request.auth.uid`).
   - Acceptance is atomic (`writeBatch` verified via `getAfter(...)` on both `partnerInvitations/{token}` and `weddings/{weddingId}`).
   - Terminal State Locking: Once `status` becomes `'accepted'` or `'revoked'`, no subsequent update is permitted.
5. **Guest Self-Registration (`weddings/{weddingId}/guests/{guestId}`)**:
   - A guest (including Firebase Anonymous Auth users) may ONLY create a document where `guestId == request.auth.uid`, `anonymousUid == request.auth.uid`, and the parent `weddingDirectory/{weddingId}` exists and is active.
   - Guests cannot modify wedding details, cannot update or delete guest records, and cannot list other guests.
   - Only verified members of the parent wedding (`isWeddingMember(weddingId)`) can list all guests.
6. **Physical Gift Wishlist & Guest Gift Plans (`gifts`, `suggestions`, `reservations`)**:
   - Physical gifts have NO approval stage: every new guest gift plan (`suggestions`) starts immediately as `PLANNED_WITH_LOVE`. Obsolete approval fields (`convertedGiftId`, `reviewedAt`, `reviewedBy`, `approved`, `rejected`) are rejected by schema validation.
   - Guests can read, edit, or cancel ONLY their own unreceived gift plans (`status == 'PLANNED_WITH_LOVE'`). Once `status == 'RECEIVED'`, guests cannot edit or cancel.
   - Couples can ONLY view gift plans, mark `PLANNED_WITH_LOVE -> RECEIVED`, or send a preset `thankYouMessage`. Couples CANNOT approve, reject, edit gift details, or delete guest gift plans or reserved/completed wishlist gifts.
   - `/reservations/{reservationId}` is strictly denied for direct client access (`allow read, write: if false`) so atomic gift-availability locks and guest privacy are enforced exclusively by authenticated server Admin SDK transactions.
7. **Shagun Money Contributions & Dream Funds (`contributions`, `dreamFunds`)**:
   - Dream Fund totals (`confirmedTotal`, `confirmedCount`) are strictly write-locked (`allow write: if false`) so only server-side Admin SDK transactions can update confirmed totals once per confirmed contribution.
   - Contributions use strictly three statuses: `AWAITING_PAYMENT_CHECK`, `PLEASE_RECHECK`, and `RECEIVED_WITH_LOVE`.
   - Guests can read and create ONLY their own contributions (`guestId == request.auth.uid`), starting at `AWAITING_PAYMENT_CHECK` with null verification fields.
   - Contribution `amount`, `fundId`, `weddingId`, `guestId`, and `paymentReference` are strictly immutable after creation.
   - Guests may update ONLY `transactionReference` (and return `PLEASE_RECHECK -> AWAITING_PAYMENT_CHECK`); they cannot change `amount`, mark payments `RECEIVED_WITH_LOVE`, read/download other guests' contributions or receipts, or delete contributions.
   - Couple members can read all wedding contributions and perform ONLY `AWAITING_PAYMENT_CHECK -> RECEIVED_WITH_LOVE` or `AWAITING_PAYMENT_CHECK -> PLEASE_RECHECK`; they cannot delete contributions or edit amounts.
8. **Read-Only Chandlo Book**:
   - Standalone `/chandloBooks` collections have been removed and fall back to the global default-deny rule (`allow read, write: if false`).
   - The Chandlo Book is a read-only couple view derived exclusively from `RECEIVED_WITH_LOVE` wedding money contributions.
9. **AI Shagun Reciprocity Intelligence (`familyRelationships`, `familyInsights`)**:
   - Strictly couple-only (`isWeddingMember(weddingId)` for reads; all writes enforced exclusively via authenticated Firebase Admin SDK routes).
   - Guests can never read family relationship records, reciprocity insights, or another family's gifting history.
   - Relationship curation never mutates original Chandlo Book financial amounts.
10. **Gift Fairness & Privacy Guardian (`weddings.privacySettings`, `contributions.isAnonymous`)**:
    - Non-overridable cross-guest isolation invariants are enforced both on the server and in Firestore rules: `hideIndividualAmounts == true`, `disableRankings == true`, and `guestsViewOwnOnly == true`.
    - `isAnonymous` and `groupGiftId` on a contribution are immutable after creation.
    - Cross-guest comparisons, rankings, thresholds, and contributor unmasking queries are blocked deterministically before Gemini is ever invoked.
11. **AI Group Gift Coordinator (`groupGifts`, `participants`, `approvals`, `groupGiftInvites`)**:
    - Direct client reads and writes to `groupGifts`, `participants`, `approvals`, and `groupGiftInvites` are strictly denied (`allow read, write: if false`).
    - All authorization, per-participant contribution amount isolation (`proposedContribution`/`committedContribution` redacted to `null` for other participants), explicit approval checks, verified-UPI-only balance calculation, and organizer/couple-only Purchase Authorization are enforced exclusively by authenticated server-side Admin SDK routes.

---

## 2. Adversarial Payloads

All payloads below MUST return `PERMISSION_DENIED`:

1. **Identity Spoofing (User Profile)**: User A (`uid-a`) tries to create `/users/uid-b`.
2. **Shadow Field Injection (User Profile)**: User A tries to create `/users/uid-a` with extra field `{ "isAdmin": true }`.
3. **PII Blanket Read (User Profile)**: User B tries to `get` `/users/uid-a`.
4. **Anonymous Couple Creation (Wedding)**: Anonymous guest tries to create `/weddings/WW-FAKE11`.
5. **Identity Spoofing (Wedding Creation)**: Verified User A tries to create `/weddings/WW-SPOOF1` with `"createdBy": "uid-victim"`.
6. **Unauthorized Wedding Modification (Guest Tampering)**: Anonymous guest tries to update `/weddings/WW-VALID1` with attacker UPI ID.
7. **Tokenless Partner Injection (Atomicity Bypass)**: Verified User C tries to append `"uid-c"` into `memberIds` without a valid pending invitation.
8. **Invitation Replay Attack (Terminal State Bypass)**: Verified User C tries to update an already-`accepted` `/partnerInvitations/{token}`.
9. **Self-Acceptance Attack (Partner Invitation)**: Creator (`uid-a`) tries to accept their own `/partnerInvitations/{token}`.
10. **Guest Spoofing Another Guest's ID**: Anonymous guest (`anon-1`) tries to create `/weddings/WW-VALID1/guests/anon-2`.
11. **Orphaned Guest Write (Non-Existent Wedding)**: Anonymous guest tries to register on a non-existent wedding.
12. **Oversized Resource Poisoning**: Guest submits a 2KB `guestName` string.
13. **Guest Self-Confirming Money Contribution**: Guest (`anon-1`) attempts to update their own contribution status to `RECEIVED_WITH_LOVE`.
14. **Guest Tampering with Contribution Amount**: Guest (`anon-1`) attempts to change `amount` during a `PLEASE_RECHECK` UTR resubmission.
15. **Cross-Guest Contribution Read**: Guest (`anon-2`) attempts to read `/weddings/WW-VALID1/contributions/contrib-of-anon-1`.
16. **Couple Deleting or Editing a Reserved Wishlist Gift**: Couple member attempts to delete or edit metadata on a gift with `status: 'RESERVED'`.
17. **Obsolete Gift Approval Field Injection**: Couple member attempts to write `status: 'APPROVED'` or `reviewedBy` onto `/weddings/WW-VALID1/suggestions/{suggestionId}`.
18. **Removed Legacy Chandlo Book Write**: Any user attempts to create or read `/chandloBooks/{bookId}`.
19. **Guest Reading Couple-Only Family Insights**: Anonymous guest attempts to read `/weddings/WW-VALID1/familyInsights/fam-1` or `/weddings/WW-VALID1/familyRelationships/fam-1`.
20. **Disabling Non-Overridable Privacy Invariants**: Couple member attempts to update `/weddings/WW-VALID1` with `privacySettings.disableRankings = false` or `privacySettings.hideIndividualAmounts = false`.
21. **Direct Client Scraping of Group Gift Proposals**: Guest or couple attempts direct Firestore read of `/weddings/WW-VALID1/groupGifts/gg-1` or `/groupGiftInvites/{token}`.
22. **Cross-Participant Contribution Amount Read**: Participant B attempts direct Firestore read of `/weddings/WW-VALID1/groupGifts/gg-1/participants/anon-1`.
23. **Forging Group Gift Purchase Authorization**: Participant attempts direct Firestore update setting `purchaseAuthorized: true` on `/weddings/WW-VALID1/groupGifts/gg-1`.
