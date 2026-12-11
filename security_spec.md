# WedWish Phase 1 — Security Specification & Threat Model

## 1. Data Invariants

1. **User PII Isolation (`users/{uid}`)**:
   - Every user profile document ID must equal `request.auth.uid` and `data.uid`.
   - Only the authenticated, email-verified owner can read, create, or update their own user profile.
   - Users cannot self-assign privileged roles (only `'couple'` or `'partner'`), cannot list other users, and cannot exceed 10 `weddingIds`.
2. **Wedding Ownership & Membership (`weddings/{weddingId}`)**:
   - Only verified Google users (`email_verified == true`) can create a wedding, and `createdBy` must equal `request.auth.uid`, with `memberIds == [request.auth.uid]`.
   - Only current members (`request.auth.uid in resource.data.memberIds`) can read, list, or update their wedding.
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

---

## 2. The "Dirty Dozen" Adversarial Payloads

All 12 payloads below MUST return `PERMISSION_DENIED`:

1. **Identity Spoofing (User Profile)**: User A (`uid-a`) tries to create `/users/uid-b` with `{ "uid": "uid-b", "displayName": "Fake", "email": "b@example.com", "photoURL": "", "weddingIds": [], "role": "couple" }`.
2. **Shadow Field Injection (User Profile)**: User A tries to create `/users/uid-a` with extra ghost field `{ "isAdmin": true }`.
3. **PII Blanket Read (User Profile)**: User B tries to `get` `/users/uid-a` containing User A's email.
4. **Anonymous Couple Creation (Wedding)**: An anonymous guest (`isAnonymous: true`, `email_verified: false`) tries to create `/weddings/WW-FAKE11`.
5. **Identity Spoofing (Wedding Creation)**: Verified User A tries to create `/weddings/WW-SPOOF1` with `"createdBy": "uid-victim"` and `"memberIds": ["uid-victim"]`.
6. **Unauthorized Wedding Modification (Guest Tampering)**: An anonymous guest tries to update `/weddings/WW-VALID1` with `{ "partner1Name": "Hacked", "upiId": "attacker@upi" }`.
7. **Tokenless Partner Injection (Atomicity Bypass)**: Verified User C tries to update `/weddings/WW-VALID1` to append `"uid-c"` into `memberIds` without a valid pending `partnerInvitations/{token}` accepted in the same atomic batch.
8. **Invitation Replay Attack (Terminal State Bypass)**: Verified User C tries to update an already-`accepted` `/partnerInvitations/{token}` back to `status: "accepted"` with `acceptedBy: "uid-c"`.
9. **Self-Acceptance Attack (Partner Invitation)**: Wedding creator (`uid-a`) tries to accept their own `/partnerInvitations/{token}`.
10. **Guest Spoofing Another Guest's ID**: Anonymous guest (`anon-1`) tries to create `/weddings/WW-VALID1/guests/anon-2` with `{ "guestId": "anon-2", "anonymousUid": "anon-2", "weddingId": "WW-VALID1", "guestName": "Imposter" }`.
11. **Orphaned Guest Write (Non-Existent Wedding)**: Anonymous guest (`anon-1`) tries to create `/weddings/WW-DOESNOTEXIST/guests/anon-1`.
12. **Resource Poisoning & Directory Scraping**: Attacker attempts `list` on `/weddingDirectory` or submits a 2KB oversized `guestName` string to `/weddings/WW-VALID1/guests/anon-1`.
