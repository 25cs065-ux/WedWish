# WedWish — Phases 1, 2, 3 & 4 (Foundation, Wishlist, AI Conflict Detection, Shagun, Dream Funds & PDF Reports)

**Your Wedding, Their Wishes, One Beautiful Place.**

WedWish is a mobile-first Indian wedding gifting and Shagun platform built with React, TypeScript, Tailwind CSS, Node.js (Express), Firebase Authentication (Google + Anonymous), Cloud Firestore, server-side Google Gemini AI (`@google/genai`), NPCI UPI QR/intent payments, and server-side PDF report generation (`jsPDF` + `jspdf-autotable`).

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

### Phase 4 (Shagun Contributions, Dream Funds, Unified Couple Dashboard & PDF Export)
- **Couple Dream Funds**: Create, edit, pause, resume, close, and safely delete empty Dream Funds (funds with any contributions cannot be deleted and return HTTP 409). Categories include `Dream Honeymoon`, `First Home Fund`, `Home Appliances`, `Dream Vacation`, `Future Savings`, `Wedding Celebration`, and `Custom Goal`.
- **Zero-Trust Manual UPI Shagun Flow**:
  - Couples configure their receiving **UPI ID** and **Payee Name** in Settings (`PATCH /api/weddings/:weddingId/upi`).
  - Guests select an active Dream Fund, choose a suggested INR preset (`₹101`, `₹501`, `₹1,001`, `₹2,001`) or custom amount (up to 2 decimal places, capped by `SHAGUN_MAX_AMOUNT_INR`), add an optional blessing, and receive an NPCI UPI payment intent link (`upi://pay?...`), a scannable UPI QR code, and copyable manual UPI details.
  - Contributions always start as `PENDING`. Guests return and submit their UPI Transaction Reference / UTR (`6–35` alphanumeric characters, duplicate-checked across the wedding, single-submission locked). **UPI links/QRs and UTR submissions never auto-confirm payments.**
- **Couple Shagun Verification**: Under **Shagun Management**, couples filter (`All`, `Pending`, `Confirmed`, `Rejected`), sort (`Newest`, `Oldest`, `Highest`, `Lowest`), inspect full details, and manually **Confirm Payment** (atomic Firestore transaction updating `status -> CONFIRMED`, `confirmedBy`, `confirmedAt`, and incrementing `dreamFund.confirmedTotal` & `confirmedCount` exactly once) or **Reject Payment** (with optional rejection reason, excluded from totals).
- **Unified Couple Dashboard**: 9 cohesive tabs (`Overview`, `Guests`, `Wishlist`, `Reservations`, `Guest Suggestions`, `Dream Funds`, `Shagun Management`, `Reports`, `Settings`) powered by live Firestore listeners and `GET /api/weddings/:weddingId/dashboard`, including real timestamped Recent Activity and Quick Actions.
- **Server-Side PDF Reports**:
  - **Confidential Wedding Report** (`GET /api/weddings/:weddingId/reports/wedding-summary`, couple-only): 5-section A4 PDF covering Wedding Summary, Guest Summary, Wishlist Summary, Shagun Summary, and Private Contribution Ledger (guest names, Dream Funds, amounts, UTRs, dates, statuses).
  - **Guest-Safe Summary** (`GET /api/weddings/:weddingId/reports/guest-summary`, joined guest or couple): Privacy-protected A4 PDF containing only public wedding details, wishlist availability counts, and confirmed Dream Fund totals — strictly zero guest names, UTRs, blessings, or pending/rejected records.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, React Router v7, `qrcode`
- **Backend**: Node.js + Express (`server.ts`, `server/phase2Routes.ts`, `server/phase2Service.ts`, `server/conflictDetectionService.ts`, `server/geminiClient.ts`, `server/phase4Routes.ts`, `server/phase4Service.ts`, `server/pdfReportService.ts`) with `firebase-admin/auth`, `firebase-admin/firestore`, `@google/genai`, `zod`, `jspdf`, and `jspdf-autotable`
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

### Phase 4 Endpoints (Dream Funds, Shagun, Unified Dashboard & PDF Reports)
- `PATCH /api/weddings/:weddingId/upi` — Couple: update receiving `upiId` and `receivingName`
- `POST /api/weddings/:weddingId/funds` — Couple: create Dream Fund
- `GET /api/weddings/:weddingId/funds` — Couple (all funds) or Guest (active & read-only closed funds with safe confirmed totals)
- `PATCH /api/weddings/:weddingId/funds/:fundId` — Couple: update Dream Fund details or mark `CLOSED`
- `DELETE /api/weddings/:weddingId/funds/:fundId` — Couple: delete empty Dream Fund (returns 409 if any contributions exist)
- `POST /api/weddings/:weddingId/funds/:fundId/pause` — Couple: pause Dream Fund
- `POST /api/weddings/:weddingId/funds/:fundId/resume` — Couple: resume paused Dream Fund
- `POST /api/weddings/:weddingId/funds/:fundId/contributions` — Guest: create `PENDING` contribution & receive NPCI UPI URI
- `POST /api/weddings/:weddingId/contributions/:contributionId/submit-reference` — Guest: submit unique UTR (remains `PENDING`)
- `GET /api/weddings/:weddingId/my-contributions` — Guest: view strictly own contributions with masked UTRs
- `GET /api/weddings/:weddingId/contributions?status=&sort=` — Couple: filterable/sortable private contribution ledger
- `POST /api/weddings/:weddingId/contributions/:contributionId/confirm` — Couple: atomic transactional confirmation updating Dream Fund totals once
- `POST /api/weddings/:weddingId/contributions/:contributionId/reject` — Couple: reject contribution with optional reason
- `GET /api/weddings/:weddingId/dashboard` — Couple: unified analytics and real timestamped activity feed
- `GET /api/weddings/:weddingId/reports/wedding-summary` — Couple-only confidential 5-section PDF report
- `GET /api/weddings/:weddingId/reports/guest-summary` — Privacy-safe PDF summary for joined guests & couple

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
- `weddings/{weddingId}/suggestions/{suggestionId}` — Guest-submitted gift suggestions (`PENDING` / `APPROVED` / `REJECTED`, `convertedGiftId`, plus optional AI metadata).
- `weddings/{weddingId}/dreamFunds/{fundId}` — Couple Dream Funds (`title`, `category`, `goalAmount`, `status`, authoritative `confirmedTotal`, `confirmedCount`; client write strictly denied in `firestore.rules`).
- `weddings/{weddingId}/contributions/{contributionId}` — Private Shagun contribution records (`amount`, `blessing`, `paymentReference`, `transactionReference`, `transactionReferenceNormalized`, `status`, confirmation/rejection audit fields; all direct client read/write strictly denied in `firestore.rules`).
- `reservations/{reservationId}` — Private top-level collection (client read/write denied in `firestore.rules`; managed exclusively via transactional Admin SDK endpoints).
- `weddingDirectory/{lookupKey}` — Non-sensitive public lookup entries for wedding code/ID search.
- `partnerInvitations/{token}` — Single-use, 7-day expiring partner invitations.

---

## Real-Device UPI Testing Checklist

1. Configure your real receiving **UPI ID** (e.g., `yourname@okhdfcbank`) and **Payee Name** in **Dashboard → Settings**.
2. Create an active Dream Fund in **Dashboard → Dream Funds**.
3. Open the Guest Join URL on a mobile phone, enter a guest name, open **Send Shagun**, select the fund, and choose ₹1 (or ₹101) to test.
4. Test both **Pay with UPI App** (`upi://pay?...`) and **Scan UPI QR Code** (some UPI apps restrict intent links for personal non-merchant UPI IDs; scanning the QR code or copying the UPI ID works across all apps).
5. After paying in your UPI app, copy the 12-digit UTR / UPI Transaction Reference from the receipt and submit it in WedWish — verify status stays **Pending Verification**.
6. In **Dashboard → Shagun Management**, confirm receipt in your bank/UPI app and click **Confirm Payment** — verify Dream Fund progress updates immediately.

---

## Local Setup, Firebase Deployment & Testing

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and populate `APP_URL`, `VITE_FIREBASE_*`, server-only `GEMINI_API_KEY`, and optional `SHAGUN_MAX_AMOUNT_INR` (default `500000`).

3. **Firebase Console & IAM Setup**
   - Enable **Google** and **Anonymous** providers under **Authentication → Sign-in method**.
   - Deploy updated Firestore Security Rules (`firestore.rules`) and composite indexes (`firestore.indexes.json`) to your Firebase project:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes
     ```
   - Grant **Cloud Datastore User (`roles/datastore.user`)** in GCP IAM on your Firebase project to the server runtime service account so the Firebase Admin SDK can execute transactional reservation and Shagun confirmation writes using Application Default Credentials.

4. **Run all automated Phase 2, Phase 3 & Phase 4 tests**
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

