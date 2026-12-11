# WedWish — Phase 1 (Foundation)

**Your Wedding, Their Wishes, One Beautiful Place.**

WedWish is a mobile-first Indian wedding gifting platform. Phase 1 establishes the core foundation: couple onboarding with Google Sign-In, wedding space creation, single-use partner invitations, scannable print-ready QR codes, and frictionless anonymous guest check-in backed by Firebase Authentication, Cloud Firestore, and an Express Node.js API.

---

## Phase 1 Capabilities

- **Couple Authentication**: Google Sign-In via Firebase Authentication with persistent user profiles in Firestore (`users/{uid}`).
- **Wedding Creation**: Validates couple details on the Node.js backend, prevents accidental duplicate weddings per account, and generates a unique `weddingId` (e.g. `WW-8K4M2P`) and shareable `invitationCode` (e.g. `AARAV-MEERA-4829`).
- **Single-Use Partner Onboarding**: Server-generated 192-bit cryptographic invitation tokens (`/invite/:token`), single-use enforcement via atomic Firestore batch writes and terminal-state security rules, and shared dashboard access for both partners.
- **Wedding QR Code & Invitation Card**: Generates high-error-correction QR codes pointing to the public production URL and exports a print-ready ivory-and-gold PNG wedding card.
- **Anonymous Guest Joining**: Guests scan the QR code or enter a Wedding ID / invitation code at `/join/:code`, type only their name, authenticate seamlessly via Firebase Anonymous Authentication, and appear live on the couple's dashboard.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, React Router v7, `qrcode`
- **Backend**: Node.js + Express (`server.ts`) with `firebase-admin/auth` ID token verification
- **Database & Auth**: Firebase Firestore & Firebase Authentication (Google + Anonymous)

---

## Project Architecture

```text
├── server.ts                       # Express server, API validation, CSPRNG token minting & Vite/static serving
├── firebase-blueprint.json         # Firestore entity schemas & collection path definitions
├── firestore.rules                 # Zero-trust Firestore Security Rules
├── security_spec.md                # Security invariants & Dirty Dozen adversarial test payloads
├── firestore.rules.test.ts         # Security rule verification test suite
├── .env.example                    # Environment variable template
└── src/
    ├── lib/
    │   ├── firebase.ts             # Firebase SDK init, connection test, structured error handling
    │   ├── api.ts                  # Authenticated client wrapper for Node.js backend routes
    │   └── url.ts                  # Production-safe public URL resolver for QR codes & share links
    ├── types/wedwish.ts            # TypeScript interfaces & blueprint-synced validation constants
    ├── services/
    │   ├── authService.ts          # Google Sign-In, Anonymous Auth, and user profile sync
    │   ├── weddingService.ts       # Atomic wedding creation, live subscriptions, UPI updates
    │   ├── invitationService.ts    # Partner invitation creation, revocation, atomic acceptance
    │   └── guestService.ts         # Public wedding directory lookup & duplicate-safe guest joining
    ├── context/AuthContext.tsx     # Auth readiness gate & React context
    ├── components/                 # Navbar, Footer, WeddingQRCode, ProtectedCoupleRoute, ErrorBoundary
    └── pages/                      # LandingPage, LoginPage, CreateWeddingPage, DashboardPage, PartnerInvitePage, GuestJoinPage
```

---

## Local Installation & Running

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Set `APP_URL` to your deployed production domain (so QR codes never encode `localhost` in production). For local/self-hosted Firebase projects outside AI Studio, also fill in the `VITE_FIREBASE_*` variables.

3. **Start the development server**
   ```bash
   npm run dev
   ```
   The Express server + Vite frontend run together on `http://localhost:3000`.

4. **Production build**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## Firebase Console Setup Requirements

1. **Google Sign-In**: Enabled automatically when provisioned in AI Studio. If self-hosting, enable **Authentication → Sign-in method → Google** and add your production domain to **Authorized domains**.
2. **Anonymous Authentication (Required for Guest Joining)**:
   - Open your Firebase Console → **Authentication** → **Sign-in method**
   - Click **Add new provider** → **Anonymous**
   - Toggle **Enable** and click **Save**
3. **Firestore Security Rules**:
   - Deploy `firestore.rules` to your Firestore database.
   - Review `firestore.rules` and `security_spec.md` carefully before launching publicly.

---

## Firestore Data Model

- `users/{uid}` — Private couple account profiles (owner-only read/write; PII isolated).
- `weddings/{weddingId}` — Master wedding space restricted to `memberIds` (max 2 partners).
- `weddings/{weddingId}/guests/{anonymousUid}` — Guest registrations keyed by `anonymousUid` to prevent duplicate entries per guest.
- `weddingDirectory/{lookupKey}` — Non-sensitive public lookup entries keyed by `weddingId` and `invitationCode` so guests can see couple names and wedding date before joining (zero PII exposed).
- `partnerInvitations/{token}` — Single-use, 7-day expiring partner invitations keyed by an unguessable 192-bit server-generated token.
