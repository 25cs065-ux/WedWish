# WedWish — Indian Wedding Gifting, Shagun & Chandlo Book Platform

**Your Wedding, Their Wishes, One Beautiful Place.**

WedWish is a mobile-first Indian wedding gifting and Shagun platform built with React, TypeScript, Tailwind CSS, Node.js (Express), Firebase Authentication (Google + Anonymous + isolated demo custom tokens), Cloud Firestore, server-side Google Gemini AI (`@google/genai`), NPCI UPI intent/QR payments, and server-side CSV & PDF exports (`jsPDF` + `jspdf-autotable`).

---

## How Judges Can Explore WedWish

WedWish ships with a fully interactive, built-in demo wedding (**Ananya Desai & Karan Joshi**, 14 February 2027, Vadodara) pre-populated with realistic, 100% fictional Indian wedding data — no manual setup or personal Google account required.

- **Demo Wedding ID**: `WW-DEMO-2027` (Invitation Code: `ANANYA-KARAN-2027`)
- **Demo Notice**: Every demo page displays a clear **Demo data** banner confirming that all people, wedding details, Chandlo records, group gifts, and UPI transactions are fictional.

### 1. Three Entry Points on the Front Page
1. **Join a wedding (Main Action)**: Enter any Wedding ID or click **Try the demo wedding** to open `WW-DEMO-2027`.
2. **I'm the bride or groom**: Standard Google Sign-In for creating and co-hosting a real private wedding space.
3. **Explore the couple dashboard (demo)**: One-click access to Ananya & Karan's couple dashboard using a server-issued Firebase custom token strictly isolated to `WW-DEMO-2027`.

### 2. Guest Exploration (`WW-DEMO-2027`)
When entering `/join/WW-DEMO-2027`, choose between two isolated guest personas:
- **Continue with my name** (Firebase Anonymous Auth): Creates your own separate guest record in `WW-DEMO-2027` with just your name.
- **Continue as a sample guest (Neha Kulkarni)**: Uses an isolated demo guest token to show pre-populated **My Contributions** (with downloadable PDF receipt), **My Gift Plans**, **My Group Gifts**, **My Commitments**, and **My Approval Status**, strictly isolated from other guests' private data.

### 3. Judge's Quick Tour — Features to Try
1. **AI Duplicate Gift Warning** (*Gift Wishlist*): Notice `Mixer Grinder (750W 3-Jar)` is already reserved. Tap **Reserve This Gift** on `Mixer` (Available) to trigger the Gemini conflict warning.
2. **Dream Funds & UPI Shagun** (*Send Shagun*): View **Honeymoon Fund** (`₹72,000` confirmed of `₹1,00,000` = `72%`, computed strictly from confirmed records) and **Dream Purchase: Refrigerator** (`₹30,100` confirmed of `₹38,000`), or record a sample Shagun contribution.
3. **Gift Fairness & Privacy Guardian** (*My Privacy* / *Privacy Guardian*): Click **`Who contributed the least?`** to verify deterministic privacy blocking before AI, then click **`Show my own receipt`** to view personal status safely.
4. **AI Group Gift Coordinator** (*Group Gifts*): Inspect three live scenarios:
   - **Television (`₹40,000`)** — *College Friends* (`₹30,000` proposed, `₹10,000` gap, Neha's own `₹8,000` private).
   - **Dinner Set (`₹12,000`)** — Fully funded & verified via UPI, ready for manual purchase authorization.
   - **Coffee Machine (`₹18,000`)** — Meera Nair declined; 3 active participants (`₹15,000` committed, `₹3,000` gap).
5. **Couple Dashboard & Family Gifting Insights** (*Explore the couple dashboard (demo)*):
   - Verify pending Shagun entries in **Shagun Management**, browse the read-only **Chandlo Book** (with CSV/PDF exports), and test **Family Insights**:
     - Gujarati cross-script high-confidence match: `રમેશભાઈ પટેલ` + `Anand` (3 records including 2022 Sister's wedding `₹1,100`).
     - Duplicate disambiguation: `Ramesh Patel` (Anand vs Surat).
     - Medium confidence: `Suresh Shaha`.
     - Insufficient history: `Kiran Patel` (`Vadodara`).
6. **Reset Demo Data**: Inside the demo couple dashboard banner, click **Reset demo data** and confirm in the dialog to restore `WW-DEMO-2027` to its original seeded state (`POST /api/demo/reset`, protected by demo couple claims and rate-limited, never touching non-demo weddings).

---

## Core Workflows

### 1. Wedding Setup, Co-Host Invitations & Guest Check-In
- **Couple Authentication**: Google Sign-In via Firebase Authentication with persistent user profiles (`users/{uid}`).
- **Wedding Creation**: Server-validated wedding setup with unique `weddingId` (`WW-XXXXXX`) and `invitationCode`.
- **Single-Use Partner Onboarding**: Server-minted 192-bit cryptographic invitation tokens (`/invite/:token`) for shared co-host dashboard access.
- **Wedding QR Code & Anonymous Guest Joining**: Printable QR cards linking to `/join/:code` where guests enter their name, authenticate seamlessly via Firebase Anonymous Auth, and access the wedding hub.

### 2. Physical Gift Reservations & Guest-Planned Gifts (Immediate Acceptance — No Approval)
Physical gifts and money contributions follow completely separate workflows. Physical gifts **never** require couple approval:
- **Guest Experience**:
  - Reserving a wishlist gift or planning a custom physical gift is **accepted immediately** with status **`Planned with love`** (`PLANNED_WITH_LOVE`).
  - Guests view all of their wishlist reservations and custom gift plans under **My Gift Plans**.
  - Guests can **edit or cancel** their own unreceived gift plans at any time before the couple marks them **`Received`** (`RECEIVED`). Once marked **`Received`**, editing and cancellation are locked.
  - **Surprise Mode** (`settings.hideReservedGifts`, defaults ON) hides reserved wishlist items from other guests and never exposes guest identities or reservation IDs.
- **Couple Experience**:
  - Couples can ONLY:
    1. View gift reservations and guest-planned gifts.
    2. Mark a gift as **`Received`** (`RECEIVED`) when it arrives.
    3. Send a **preset thank-you message** (`PRESET_THANK_YOU_MESSAGES`).
  - Couples cannot approve, reject, edit, or delete guest gift reservations/plans or reserved/received wishlist gifts.
- **AI-Powered Gift Conflict Detection**:
  - Server-side Gemini analysis (`@google/genai`) checks proposed gifts against active wedding gifts, reservations, and guest gift plans in English, Hindi, Gujarati, and Hinglish to gently warn about `duplicate` or `similar` gifts and suggest budget-aligned alternatives.
  - Strictly privacy-safe (zero guest names, UIDs, or UPI details sent to Gemini) with graceful fallback so guests are never blocked.

### 3. Money Contributions (Shagun) — Manual 3-State Verification & Bulk Confirmation
Money contributions use strictly three respectful statuses (never `"Rejected"`):
- **`Awaiting payment check`** (`AWAITING_PAYMENT_CHECK`): Initial status after guest submission; excluded from confirmed Dream Fund totals.
- **`Please recheck`** (`PLEASE_RECHECK`): Set when the couple taps **`Can't find this payment`**; excluded from confirmed totals and never deleted.
- **`Received with love`** (`RECEIVED_WITH_LOVE`): Set when the couple verifies receipt and taps **`Payment received`** (individually or in bulk); adds the amount to the Dream Fund's confirmed total exactly once.

#### Guest Shagun Flow
1. Guest selects an active Dream Fund, enters amount in INR, occasion, optional village/city, optional blessing, and pays via NPCI UPI intent link or scannable UPI QR code.
2. Guest submits their UPI transaction reference (UTR) — status starts as **`Awaiting payment check`** and a live **PDF Receipt** is immediately downloadable.
3. If the couple clicks **`Can't find this payment`**, the guest sees:
   > *"The couple couldn't match this payment yet. Please check the transaction reference and send it again."*
   The guest can edit **only the UPI transaction reference** (amount is immutable) and resend; the same document returns to **`Awaiting payment check`** with an updated submission timestamp.
4. Once confirmed by the couple, the guest sees:
   > *"Your blessing has reached the couple. Thank you."*
   The guest's downloadable PDF receipt updates automatically to reflect **`Received with love`**.

#### Couple Shagun Management & Bulk Confirmation
- Displays Fund Summary (**Confirmed total**, **Awaiting check total**, **Please recheck count**) and **two separate sections**: **Awaiting check** and **Confirmed**.
- Each awaiting contribution has strictly two actions: **`Payment received`** and **`Can't find this payment`**.
- **Bulk Payment Confirmation**: Couples can select multiple awaiting contributions (or **Select all awaiting**), click **`Confirm selected payments (N)`**, confirm in a modal, and atomically update all selected contributions to **`Received with love`**. Safely handles 100+ guests, prevents double-counting on duplicate IDs or retries, and reports any skipped/failed items clearly.

### 4. Chandlo Book — Read-Only Financial Ledger
- **Single Source of Truth**: Read-only wedding ledger derived **exclusively** from wedding money contributions with status **`Received with love`** (`RECEIVED_WITH_LOVE`). Excludes awaiting payments, recheck items, and physical gifts.
- **No Camera, Photo Upload, OCR, or Manual Editing**: All image scanning, handwriting extraction, and manual ledger editing/deletion have been removed so Chandlo Book totals always match the couple's confirmed dashboard totals 100%.
- **Features**:
  - Instant search across guest name, village/city, UPI transaction reference, and blessing.
  - Filters by **Occasion** and **Dream Fund**.
  - Financial summary strip matching dashboard totals + total received footer row.
  - **Download CSV** (RFC-4180 UTF-8 with formula-injection protection) and **Download PDF** (formatted Chandlo Book ledger report).
  - **Guest Receipts**: Each guest can download a PDF receipt for their own contribution only, reflecting its live verification status.

### 5. AI Shagun Reciprocity Intelligence ("Family Gifting Insights")
- **Couple-Only Historical Intelligence**: Searches confirmed Chandlo Book contributions across English, Hindi (Devanagari), and Gujarati spellings with deterministic transliteration and disambiguation (never auto-merges ambiguous families).
- **Optional Reference Ranges**: Grounded strictly in confirmed historical records with a mandatory non-pressure cultural disclaimer; returns an honest insufficient-data notice rather than fabricating suggestions when history is sparse.
- **Private Family Relationship Registry**: Couples can organize family aliases, villages, and relationships without ever modifying confirmed Chandlo Book amounts.
- **Guest-Scoped Personal Summary**: Guests have a separate **My Family Gifting Insights** tab showing **only their own contributions** for the wedding plus warm Shagun etiquette guidance — never accessing the couple's Chandlo Book or other families' data.

### 6. AI Gift Fairness & Privacy Guardian + Gift Privacy Settings
- **Non-Overridable Privacy Invariants**: `hideIndividualAmounts`, `disableRankings`, and `guestsViewOwnOnly` are always enforced at the Firestore rules, backend API, and AI layers so guests are never ranked, compared, or embarrassed.
- **Couple Privacy Controls** (Settings -> Gift Privacy Settings): Toggle optional **Anonymous Gifting** (`anonymousGiftingEnabled`) and **Collective Dream Fund Progress** (`collectiveProgressEnabled`).
- **Deterministic Privacy Gate**: Comparison, leaderboard, ranking, and identity-unmasking questions are intercepted and blocked deterministically before ever reaching Gemini.

### 7. AI Group Gift Coordinator (Voluntary Group Gifting — No Auto-Payments)
- **Complete Voluntary Workflow**: Propose a group gift, share private invite links (`/group-gift/:token`) or invite participants, accept or decline invitations, express interest with zero financial obligation, share private voluntary preferences/commitments, withdraw commitments cleanly (recalculating funding gaps), review deterministic funding progress, and submit participant approvals.
- **Aggregate-Only AI Assistant**: Suggests gentle funding-gap options and 3 budget-aligned gift alternatives using only aggregate totals — individual participant amounts are never exposed to other participants or Gemini.
- **Manual UPI & Explicit Purchase Authorization**: Participants link voluntary UPI Shagun contributions (with duplicate-payment prevention) verified by the couple; once verified UPI reaches the target and participant approvals meet the policy, only the organizer or couple can explicitly authorize manual purchase. WedWish never initiates automatic charges or purchases.

---

## Roles & Permissions Matrix

| Role | Physical Gifts | Money Contributions (Shagun) | Chandlo Book & Reports |
| --- | --- | --- | --- |
| **Couple Member** (Verified Google Auth + `memberIds`) | Create/edit/delete **unreserved** wishlist gifts; view reservations & guest gift plans; mark **`Received`**; send **preset thank-you** only | Create/manage Dream Funds; view wedding contributions; **`Payment received`** (single or bulk); **`Can't find this payment`**; cannot delete contributions | Read-only Chandlo Book (`RECEIVED_WITH_LOVE` only); CSV & PDF exports; Confidential Wedding Report PDF |
| **Joined Guest** (Firebase Anonymous or Signed-In Auth) | Reserve wishlist gifts & plan custom gifts immediately (**`Planned with love`**); view/edit/cancel **own** unreceived plans only | Create **own** contributions (**`Awaiting payment check`**); edit **only UTR** when **`Please recheck`** (amount immutable); download **own** live PDF receipt only | No Chandlo Book access; can download Guest-Safe Summary PDF (public totals only, zero PII) |

---

## Backend API Endpoints

### Couple Endpoints (Verified Google ID Token + Wedding Member Check)
- `POST /api/weddings/:weddingId/gifts` — Create wishlist gift
- `GET /api/weddings/:weddingId/gifts` — List all couple wishlist gifts
- `PATCH /api/weddings/:weddingId/gifts/:giftId` — Edit unreserved gift or mark reserved gift `COMPLETED`
- `DELETE /api/weddings/:weddingId/gifts/:giftId` — Delete unreserved gift (blocked if `RESERVED` or `COMPLETED`)
- `GET /api/weddings/:weddingId/reservations` — View all physical gift reservations
- `POST /api/weddings/:weddingId/reservations/:reservationId/received` — Mark reservation **`Received`**
- `POST /api/weddings/:weddingId/reservations/:reservationId/thank-you` — Send preset thank-you message
- `GET /api/weddings/:weddingId/suggestions` — View all guest-planned gifts
- `POST /api/weddings/:weddingId/suggestions/:suggestionId/received` — Mark guest-planned gift **`Received`**
- `POST /api/weddings/:weddingId/suggestions/:suggestionId/thank-you` — Send preset thank-you message
- `PATCH /api/weddings/:weddingId/settings` — Toggle Surprise Mode (`hideReservedGifts`)
- `PATCH /api/weddings/:weddingId/upi` — Configure receiving UPI ID and Payee Name
- `POST /api/weddings/:weddingId/funds` / `PATCH` / `DELETE` / `pause` / `resume` — Manage Dream Funds
- `GET /api/weddings/:weddingId/contributions` — View wedding Shagun contributions
- `POST /api/weddings/:weddingId/contributions/:contributionId/confirm` — **`Payment received`** (`RECEIVED_WITH_LOVE`)
- `POST /api/weddings/:weddingId/contributions/:contributionId/recheck` — **`Can't find this payment`** (`PLEASE_RECHECK`)
- `POST /api/weddings/:weddingId/contributions/bulk-confirm` — Bulk confirm selected awaiting payments (up to 500 per request)
- `GET /api/weddings/:weddingId/chandlo-book?q=&fund=&occasion=` — Read-only confirmed Shagun Chandlo Book
- `GET /api/weddings/:weddingId/chandlo-book/export.csv` — Download Chandlo Book CSV
- `GET /api/weddings/:weddingId/chandlo-book/export.pdf` — Download Chandlo Book PDF
- `GET /api/weddings/:weddingId/dashboard` — Unified analytics & recent activity
- `GET /api/weddings/:weddingId/reports/wedding-summary` — Confidential Wedding Report PDF
- `GET / POST / PATCH / DELETE /api/weddings/:weddingId/family-relationships` — Private couple family relationship registry
- `POST /api/weddings/:weddingId/family-insights/query` — Couple-only AI Shagun Reciprocity Intelligence lookup
- `PATCH /api/weddings/:weddingId/privacy-settings` — Update couple Gift Privacy Settings (enforcing non-overridable invariants)

### Guest & Shared Endpoints (Authenticated Firebase ID Token + Membership Check)
- `GET /api/weddings/:weddingId/public-gifts` — Safe guest wishlist (zero guest/reservation PII)
- `POST /api/weddings/:weddingId/gifts/check-conflict` — Gemini AI gift conflict check
- `POST /api/weddings/:weddingId/gifts/:giftId/reserve` — Immediate transactional reservation (`PLANNED_WITH_LOVE`)
- `GET /api/weddings/:weddingId/my-reservations` — Own wishlist reservations
- `POST /api/weddings/:weddingId/reservations/:reservationId/cancel` — Cancel own unreceived reservation
- `POST /api/weddings/:weddingId/suggestions` — Create immediate custom gift plan (`PLANNED_WITH_LOVE`)
- `GET /api/weddings/:weddingId/my-suggestions` — Own custom gift plans
- `PATCH /api/weddings/:weddingId/suggestions/:suggestionId` — Edit own unreceived custom gift plan
- `POST /api/weddings/:weddingId/suggestions/:suggestionId/cancel` — Cancel own unreceived custom gift plan
- `GET /api/weddings/:weddingId/funds` — Active Dream Funds with confirmed totals only
- `POST /api/weddings/:weddingId/funds/:fundId/contributions` — Create Shagun contribution (`AWAITING_PAYMENT_CHECK`, optional `isAnonymous`, optional `groupGiftId`) + UPI link
- `POST /api/weddings/:weddingId/contributions/:contributionId/submit-reference` — Submit initial UTR or resubmit corrected UTR when `PLEASE_RECHECK`
- `GET /api/weddings/:weddingId/my-contributions` — Own Shagun contributions
- `GET /api/weddings/:weddingId/contributions/:contributionId/receipt` — Download own live PDF receipt
- `GET /api/weddings/:weddingId/reports/guest-summary` — Guest-safe summary PDF
- `GET /api/weddings/:weddingId/my-family-insights` — Strictly guest-scoped personal gifting insights (caller's own contributions only)
- `GET /api/weddings/:weddingId/privacy-settings` & `GET /collective-progress` & `POST /privacy-guardian/ask` — Privacy settings, collective totals, and Privacy Guardian assistant
- `GET /api/group-gift-invites/:token` & `POST /api/group-gift-invites/:token/respond` — Private group gift invitation preview and accept/decline
- `GET / POST /api/weddings/:weddingId/group-gifts`, `GET /:groupGiftId`, `POST /:groupGiftId/invitees`, `PATCH /:groupGiftId/participation`, `POST /:groupGiftId/approve`, `POST /:groupGiftId/authorize-purchase`, `POST /:groupGiftId/assistant` — AI Group Gift Coordinator workflow

### Built-in Demo Wedding Endpoints (`WW-DEMO-2027` Only)
- `GET /api/demo/status` — Public read-only status metadata for `WW-DEMO-2027`
- `POST /api/demo/token/couple` — Server-issued Firebase custom token with claims `{ demoWedding: "WW-DEMO-2027", demoRole: "couple" }` (strictly isolated to `WW-DEMO-2027`, never allowed to create or access real weddings)
- `POST /api/demo/token/guest` — Server-issued Firebase custom token for sample guest Neha Kulkarni with claims `{ demoWedding: "WW-DEMO-2027", demoRole: "guest" }`
- `POST /api/demo/reset` — Protected, rate-limited reset endpoint requiring the authenticated demo couple token; restores `WW-DEMO-2027` idempotently without modifying any non-demo wedding records

---

## Firestore Data Model & Security Rules

- `users/{uid}` — Private couple profiles (owner-only).
- `weddings/{weddingId}` — Master wedding space (`memberIds`, `upiId`, `settings.hideReservedGifts`, `privacySettings`).
- `weddings/{weddingId}/guests/{anonymousUid}` — Guest registrations keyed by `anonymousUid`.
- `weddings/{weddingId}/gifts/{giftId}` — Couple wishlist items (cannot be edited/deleted once `RESERVED` or `COMPLETED`).
- `weddings/{weddingId}/suggestions/{suggestionId}` — Guest-planned gifts (`PLANNED_WITH_LOVE | RECEIVED | CANCELLED`, `thankYouMessage`, zero approval fields).
- `weddings/{weddingId}/dreamFunds/{fundId}` — Dream Funds with server-maintained `confirmedTotal`/`confirmedCount` (`allow write: if false`).
- `weddings/{weddingId}/contributions/{contributionId}` — Shagun contributions (`AWAITING_PAYMENT_CHECK | PLEASE_RECHECK | RECEIVED_WITH_LOVE`, immutable `amount`, guest owner isolation, no deletes). Confirmed rows power the read-only Chandlo Book.
- `weddings/{weddingId}/familyRelationships/{familyId}` & `familyInsights/{familyId}` — Strictly couple-only read; server Admin SDK writes only.
- `weddings/{weddingId}/groupGifts/{groupGiftId}` (with `participants` and `approvals`) & `groupGiftInvites/{token}` — Strictly server Admin SDK only (`allow read, write: if false`) so individual commitments and invite tokens are never exposed to unauthorized clients.
- `reservations/{reservationId}` — Server-only physical gift reservations (`allow read, write: if false` for clients).
- `weddingDirectory/{lookupKey}` & `partnerInvitations/{token}` — Non-PII guest lookup and single-use partner invites.
- Legacy standalone `/chandloBooks` collections have been removed and fall back to Firestore's global default-deny rule.

---

## Legacy Data Migration (`server/migrationHelper.ts`)

If upgrading an existing WedWish Firestore database from earlier phases, run the idempotent helper `migrateWeddingLegacyRecords(db, weddingId)` exported from `server/migrationHelper.ts`:
- Maps legacy statuses safely (`ACTIVE -> PLANNED_WITH_LOVE`, `COMPLETED -> RECEIVED`, legacy suggestion `PENDING/APPROVED/REJECTED -> PLANNED_WITH_LOVE`, legacy contribution `PENDING -> AWAITING_PAYMENT_CHECK`, `CONFIRMED -> RECEIVED_WITH_LOVE`, `REJECTED -> PLEASE_RECHECK`).
- Strips obsolete approval/rejection fields (`approved`, `rejected`, `reviewedAt`, `reviewedBy`, `convertedGiftId`, `rejectedAt`, `rejectedBy`, `rejectionReason`).
- Recalculates each Dream Fund's `confirmedTotal` and `confirmedCount` accurately from `RECEIVED_WITH_LOVE` contributions.
- **Never deletes** any existing users, weddings, gift plans, or contributions.

---

## Local Setup, Testing & Render Deployment

> **Note (Render Free Tier):** First load may take up to a minute if the free web service has spun down after 15 minutes of inactivity.
> **Demo Wedding ID:** `WW-DEMO-2027`

### Local Development
1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Environment variables**: Copy `.env.example` to `.env` and configure `APP_URL`, `VITE_FIREBASE_*`, `FIREBASE_SERVICE_ACCOUNT` (single-line JSON string from Firebase Console → Project settings → Service accounts), server-only `GEMINI_API_KEY`, and optional `SHAGUN_MAX_AMOUNT_INR`.
3. **Deploy Firestore Security Rules**:
   ```bash
   firebase deploy --only firestore:rules
   ```
4. **Run automated test suites** (Phases 2–6 + Demo Wedding):
   ```bash
   npm test
   ```
5. **Lint TypeScript & Firestore Security Rules**:
   ```bash
   npm run lint
   npm run lint:rules
   ```
6. **Build & Run locally**:
   ```bash
   npm run dev
   npm run build && NODE_ENV=production npm start
   ```

### Deploying to Render (Free Web Service)
1. Push your repository to GitHub (confirm the repo is public and contains no `.env` or service account keys).
2. In Render, click **New → Web Service** and connect the `WedWish` GitHub repository.
3. Configure the service:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
4. Add environment variables in Render's **Environment** tab:
   - `NODE_ENV=production`
   - `GEMINI_API_KEY`
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_FIRESTORE_DATABASE_ID` (use `(default)` or your Firestore database ID)
   - `FIREBASE_SERVICE_ACCOUNT` (paste the full service account JSON key from Firebase Console → Project settings → Service accounts)
   - Optionally `APP_URL` / `VITE_PUBLIC_APP_URL` set to your `https://<your-service>.onrender.com` URL once created.
5. Deploy and wait for the build to finish.
6. In **Firebase Console → Authentication → Settings → Authorized domains**, add your `<your-service>.onrender.com` domain so Google Sign-In works.
7. Test on a phone in a private tab using Wedding ID `WW-DEMO-2027` (guest actions and couple demo).
