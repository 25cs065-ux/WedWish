/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { ProtectedCoupleRoute } from './components/ProtectedCoupleRoute';
import { CreateWeddingPage } from './pages/CreateWeddingPage';
import { DashboardPage } from './pages/DashboardPage';
import { GroupGiftInvitePage } from './pages/GroupGiftInvitePage';
import { GuestJoinPage } from './pages/GuestJoinPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { PartnerInvitePage } from './pages/PartnerInvitePage';

function NotFoundPage() {
  return (
    <div className="min-h-[65vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-16">
      <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 text-center">
        <p className="text-xs font-medium text-[#9A784C] mb-2">Page Not Found</p>
        <h1 className="font-display text-3xl font-semibold text-[#221E1C]">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-2.5 text-sm text-[#5E544E]">
          Return to the WedWish homepage or enter a Wedding ID to join a celebration.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            to="/"
            className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium"
          >
            Go Home
          </Link>
          <Link
            to="/join"
            className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C]"
          >
            Join a Wedding
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#221E1C]">
            <Navbar />
            <main className="flex-1">
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route
                  path="/create"
                  element={
                    <ProtectedCoupleRoute>
                      <CreateWeddingPage />
                    </ProtectedCoupleRoute>
                  }
                />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedCoupleRoute>
                      <DashboardPage />
                    </ProtectedCoupleRoute>
                  }
                />
                <Route path="/invite/:token" element={<PartnerInvitePage />} />
                <Route path="/group-gift/:token" element={<GroupGiftInvitePage />} />
                <Route path="/join" element={<GuestJoinPage />} />
                <Route path="/join/:code" element={<GuestJoinPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </main>
            <Footer />
          </div>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
