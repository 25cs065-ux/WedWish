# WedWish — Phase 1, Phase 2 & Phase 3 (Foundation, Wishlist, Reservations & AI Gift Conflict Detection)

**Your Wedding, Their Wishes, One Beautiful Place.**

WedWish is a mobile-first Indian wedding gifting platform built with React, TypeScript, Tailwind CSS, Node.js (Express), Firebase Authentication (Google + Anonymous), Cloud Firestore, and server-side Google Gemini AI (`@google/genai`).

---

## Capabilities

### Phase 1 (Foundation)
- **Couple Authentication**: Google Sign-In via Firebase Authentication with persistent user profiles (`users/{uid}`).
- **Wedding Creation**: Server-validated wedding setup with unique `weddingId` (`WW-XXXXXX`) and `invitationCode`.
- **Single-Use Partner Onboarding**: Server-minted 192-bit cryptographic invitation tokens (`/invite/:token`), single-use acceptance, and shared co-host dashboard access.
- **Wedding QR Code & Printable Card**: High-error-correction QR codes pointing to the public app URL with one-click print-ready PNG download.
- **Anonymous Guest Joining**: Guests scan the QR code or enter a Wedding ID / invitation code at `/join/:code`, enter only their name, authenticate seamlessly via Firebase Anonymous Auth, and check in immediately.

### Phase 2 (Wishlist, Reservations, Guest Suggestions & Surprise Mode)
- **Couple Wishlist Management**: Add, edit, filter, hide/show, mark received (`COMPLETED`), mark unavailable, and safely delete unreserved gifts (reserved gifts cannot be deleted while active reservations exist).
- **Atomic Server-Side Gift Reservations**: Guests reserve available gifts through transactional Firebase Admin SDK Firestore operations (`reservations/{reservationId}`), guaranteeing that simultaneous requests never double-reserve a gift.
- **Guest Privacy Protection**: Public wishlist API responses strictly return safe gift fields only — guest names, UIDs, contact details, and reservation document IDs are never exposed to other guests.
- **Reservation Cancellation**: Guests can cancel their own `ACTIVE` reservations from **My Reservations** with confirmation; cancellation atomically restores the gift to `AVAILABLE` while preserving the `CANCELLED` reservation record (`cancelledAt`) for audit history.
- **Guest Gift Suggestions**: Guests can suggest new gift ideas (`PENDING`); couples review suggestions under **Guest Suggestions** to atomically approve and convert into an `AVAILABLE` wishlist gift (preventing duplicate conversion) or reject.
- **Surprise Mode (`Hide Reserved Gifts`)**: Defaults to **ON** (`settings.hideReservedGifts: true`). Enforced both by backend API queries and Firestore security rules.

### Phase 3 (AI-Powered Gift Conflict Detection)
- **Server-Side Gemini Semantic Analysis**: Before a guest submits a gift suggestion or reserves a wishlist item, the backend analyzes the proposed gift against active gifts, reservations, and pending suggestions strictly within the same wedding using `@google/genai` (`gemini-3.5-flash-lite` primary with transient fallback to `gemini-4-hydrogen`).
- **3-Level Conflict Classification**:
  - `duplicate`: Same product (including direct translations/transliterations) — warns `"This gift appears to have already been planned!"`.
  - `similar`: Overlapping core function/purpose (e.g., *Kitchen Mixer* vs *Mixer Grinder*) — warns `"Someone may already be planning a similar gift."`.
  - `none`: Distinct gift (e.g., *Gold Chain* vs *Gold Earrings*, or *Dinner Set* vs *Laptop*) — confirms `"Great choice! We couldn't find any similar gifts."`.
- **Multilingual Indian Wedding Understanding**: Understands English, Hindi (Devanagari), Gujarati (Gujarati script), Hinglish, and Gujarati in Roman script while preserving the guest's exact original gift title untouched in Firestore.
- **Budget-Aware Alternative Suggestions**: Returns 3 unique, realistic Indian wedding gift alternatives aligned with the guest's `estimatedPrice` (INR) and guaranteed not to repeat existing wishlist items.
- **Strict Privacy & Prompt-Injection Protection**: Guest names, emails, anonymous UIDs, reservation IDs, and couple UPI details are NEVER sent to Gemini. User-supplied gift text is sanitized and wrapped as untrusted data, and Gemini JSON output is strictly validated with Zod.
- **Graceful AI Failure Fallback**: If Gemini is unconfigured, timed out, rate-limited, or returns invalid output, the endpoint responds cleanly with `{ success: true, aiAvailable: false, conflict: { level: 'none', matchingGift: null, reason: 'Gift conflict checking is temporarily unavailable. You can continue.', alternatives: [] } }` so guests are never blocked.
- **Optional AI Decision Metadata**: When a guest proceeds via **Add Anyway**, Phase 2's normal atomic reservation transaction or suggestion creation runs unchanged and optionally records `aiConflictLevel`, `aiMatchingGift`, `aiWarningAccepted`, and `aiCheckedAt`.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, React Router v7, `qrcode`
- **Backend**: Node.js + Express (`server.ts`, `server/phase2Routes.ts`, `server/phase2Service.ts`, `server/conflictDetectionService.ts`, `server/geminiClient.ts`) with `firebase-admin/auth`, `firebase-admin/firestore`, `@google/genai`, and `zod`
- **Database & Auth**: Firebase Firestore & Firebase Authentication (Google + Anonymous)

---

## Project Architecture

```text
├── server.ts                         # Express entry point, Firebase Admin init, Phase 1 + Phase 2 + Phase 3 routes
├── server/
│   ├── geminiClient.ts               # Server-only @google/genai client, prompt-injection hardening & JSON schema
│   ├── conflictDetectionService.ts   # Wedding-scoped PII-free conflict checker, Zod validation, cache & fallback
│   ├── phase2Service.ts              # Transactional wishlist, reservation, cancellation, suggestion & settings logic
│   └── phase2Routes.ts               # Authenticated Express API endpoints for couples and guests
├── firebase-blueprint.json           # Firestore entity schemas & collection path definitions
├── firestore.rules                   # Zero-trust Phase 1 + Phase 2 + Phase 3 Firestore Security Rules
├── firestore.indexes.json            # Composite Firestore indexes for reservations, gifts & suggestions
├── tests/
│   ├── phase2.test.ts                # 18 automated Phase 2 tests including Two-Phone Concurrent Reservation Race Test
│   └── phase3.test.ts                # 12 automated Phase 3 acceptance tests (live Gemini, multilingual, privacy, fallback, safety)
├── .env.example                      # Environment variable template
└── src/
    ├── lib/
    │   ├── firebase.ts               # Firebase Web SDK singleton init & error mapping
    │   ├── api.ts                    # Authenticated fetch clients for Phase 1, Phase 2 & Phase 3 endpoints
    │   └── url.ts                    # Production-safe public URL resolver for QR codes & share links
    ├── types/wedwish.ts              # Shared Phase 1, Phase 2 & Phase 3 TypeScript types & validators
    ├── services/                     # Phase 1 Auth, Wedding, Invitation & Guest services
    ├── components/
    │   ├── dashboard/                # WishlistTab, SuggestionsTab, ReservationsTab, SettingsTab
    │   └── guest/                    # GiftConflictModal, GuestWishlistSection, GuestReservationsSection, GuestSuggestSection
    └── pages/                        # LandingPage, LoginPage, CreateWeddingPage, DashboardPage, PartnerInvitePage, GuestJoinPage
```

---

## Backend API Endpoints

### Couple Endpoints (Verified Google ID Token + Couple Ownership Check)
- `POST /api/weddings/:weddingId/gifts` — Create a wishlist gift
- `GET /api/weddings/:weddingId/gifts` — List all couple wishlist gifts
- `PATCH /api/weddings/:weddingId/gifts/:giftId` — Update gift details, visibility, or status (marking `COMPLETED` also completes any active reservation)
- `DELETE /api/weddings/:weddingId/gifts/:giftId` — Delete an unreserved gift (blocks deleting `RESERVED` gifts)
- `GET /api/weddings/:weddingId/reservations` — Private couple-only list of all reservations with guest names
- `GET /api/weddings/:weddingId/suggestions` — List all guest gift suggestions
- `POST /api/weddings/:weddingId/suggestions/:suggestionId/review` — Atomically `APPROVED` (creates wishlist gift) or `REJECTED`
- `PATCH /api/weddings/:weddingId/settings` — Toggle `hideReservedGifts` (Surprise Mode)

### Guest Endpoints (Authenticated Anonymous or Signed-In Firebase ID Token + Joined Guest Check)
- `GET /api/weddings/:weddingId/public-gifts` — Safe guest wishlist enforcing `hideReservedGifts` and stripping all guest/reservation PII
- `POST /api/weddings/:weddingId/gifts/check-conflict` — **Phase 3 AI gift conflict check** (wedding-scoped, PII-free, structured JSON)
- `POST /api/weddings/:weddingId/gifts/:giftId/reserve` — Atomic transactional reservation (returns HTTP 409 on conflict; accepts optional AI decision metadata)
- `POST /api/weddings/:weddingId/reservations/:reservationId/cancel` — Atomic cancellation for guest's own `ACTIVE` reservation
- `GET /api/weddings/:weddingId/my-reservations` — Returns only the authenticated guest's own reservations
- `POST /api/weddings/:weddingId/suggestions` — Submit a new `PENDING` gift suggestion (preserves original multilingual input and accepts optional AI decision metadata)

### Phase 3 Conflict Check Endpoint Details

**Endpoint**: `POST /api/weddings/:weddingId/gifts/check-conflict`  
**Auth**: `Authorization: Bearer <Firebase ID Token>` (joined guest or couple member of `:weddingId`)

**Request Body**:
```json
{
  "title": "Kitchen Mixer",
  "description": "Multi-jar mixer grinder for kitchen use",
  "category": "Home & Kitchen",
  "estimatedPrice": 3000,
  "excludeGiftId": "optional-gift-id-when-checking-an-existing-wishlist-item"
}
```

**Success Response (`200 OK`)**:
```json
{
  "success": true,
  "aiAvailable": true,
  "conflict": {
    "level": "similar",
    "matchingGift": "Mixer Grinder",
    "reason": "A mixer grinder is already planned and serves the same core kitchen function.",
    "alternatives": [
      "Electric Kettle",
      "Pop-Up Toaster",
      "Ceramic Serving Set"
    ]
  }
}
```

**Graceful Fallback Response (`200 OK` when Gemini is unavailable)**:
```json
{
  "success": true,
  "aiAvailable": false,
  "conflict": {
    "level": "none",
    "matchingGift": null,
    "reason": "Gift conflict checking is temporarily unavailable. You can continue.",
    "alternatives": []
  }
}
```

---

## Gemini API Setup (Server-Only)

1. Obtain a Gemini API key from Google AI Studio.
2. Store it securely as a **server-side** environment variable named `GEMINI_API_KEY` (in AI Studio, add it under **Settings → Secrets**; in local dev, place it in `.env`).
3. **Never** prefix the key with `VITE_`, embed it in frontend files, or commit `.env` to version control.
4. Optional: set `GEMINI_MODEL` if you wish to override the default low-latency `gemini-3.5-flash-lite` model.

---

## Firestore Data Model

- `users/{uid}` — Private couple profiles (owner-only).
- `weddings/{weddingId}` — Master wedding space (`memberIds`, `settings.hideReservedGifts`).
- `weddings/{weddingId}/guests/{anonymousUid}` — Guest registrations keyed by `anonymousUid`.
- `weddings/{weddingId}/gifts/{giftId}` — Couple wishlist gifts (`status`, `visibility`, `category`, `estimatedPrice`, etc.).
- `weddings/{weddingId}/suggestions/{suggestionId}` — Guest-submitted gift suggestions (`PENDING` / `APPROVED` / `REJECTED`, `convertedGiftId`, plus optional `aiConflictLevel`, `aiMatchingGift`, `aiWarningAccepted`, `aiCheckedAt`).
- `reservations/{reservationId}` — Private top-level collection (client read/write denied in `firestore.rules`; managed exclusively via transactional Admin SDK endpoints; supports optional AI metadata fields).
- `weddingDirectory/{lookupKey}` — Non-sensitive public lookup entries for wedding code/ID search.
- `partnerInvitations/{token}` — Single-use, 7-day expiring partner invitations.

---

## Local Setup, Firebase Deployment & Testing

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and populate `APP_URL`, `VITE_FIREBASE_*`, and server-only `GEMINI_API_KEY`.

3. **Firebase Console & IAM Setup**
   - Enable **Google** and **Anonymous** providers under **Authentication → Sign-in method**.
   - Deploy Firestore Security Rules (`firestore.rules`) and composite indexes (`firestore.indexes.json`) to your Firebase project:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes
     ```
   - Grant **Cloud Datastore User (`roles/datastore.user`)** in GCP IAM on your Firebase project to the server runtime service account so the Firebase Admin SDK can execute transactional reservation writes using Application Default Credentials.

4. **Run all automated Phase 2 & Phase 3 tests (30 tests total)**
   ```bash
   npm test
   ```

5. **Lint TypeScript and Firestore Security Rules**
   ```bash
   npm run lint
   npm run lint:rules
   ```

6. **Run development server / production build**
   ```bash
   npm run dev
   npm run build && NODE_ENV=production npm start
   ```
