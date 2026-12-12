import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isCoupleUser, isDemoCouple, signOut, authBusy } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isHome = location.pathname === '/';

  const handleSignOut = async () => {
    setMobileOpen(false);
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF7F2]/92 backdrop-blur-md border-b border-[#E8DFD5]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="font-display text-2xl sm:text-[1.65rem] font-semibold tracking-tight text-[#221E1C] whitespace-nowrap shrink-0"
        >
          WedWish
        </Link>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5B524C]">
          {isHome ? (
            <>
              <a
                href="#how-it-works"
                className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </a>
              <a
                href="#for-couples"
                className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
              >
                For Couples
              </a>
            </>
          ) : (
            <Link
              to="/"
              className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </Link>
          )}
          <Link
            to="/join"
            className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
          >
            Join a Wedding
          </Link>
          {isCoupleUser ? (
            <Link
              to="/dashboard"
              className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
            >
              Dashboard
            </Link>
          ) : (
            <Link
              to="/login"
              className="hover:text-[#221E1C] transition-colors whitespace-nowrap shrink-0"
            >
              Couple Login
            </Link>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center shrink-0">
          {isCoupleUser ? (
            <button
              type="button"
              onClick={handleSignOut}
              disabled={authBusy}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isDemoCouple ? 'Exit Demo' : 'Sign Out'}
            </button>
          ) : (
            <Link
              to="/login"
              className="min-h-[40px] inline-flex items-center justify-center px-5 py-2 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </Link>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E8DFD5] bg-[#FAF7F2] px-5 py-4 space-y-2">
          {isHome ? (
            <>
              <a
                href="#how-it-works"
                onClick={() => setMobileOpen(false)}
                className="block min-h-[44px] leading-[44px] text-sm font-medium text-[#3E3733]"
              >
                How It Works
              </a>
              <a
                href="#for-couples"
                onClick={() => setMobileOpen(false)}
                className="block min-h-[44px] leading-[44px] text-sm font-medium text-[#3E3733]"
              >
                For Couples
              </a>
            </>
          ) : (
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="block min-h-[44px] leading-[44px] text-sm font-medium text-[#3E3733]"
            >
              Home
            </Link>
          )}
          <Link
            to="/join"
            onClick={() => setMobileOpen(false)}
            className="block min-h-[44px] leading-[44px] text-sm font-medium text-[#3E3733]"
          >
            Join a Wedding
          </Link>
          {isCoupleUser ? (
            <>
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="block min-h-[44px] leading-[44px] text-sm font-medium text-[#3E3733]"
              >
                Dashboard
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={authBusy}
                className="w-full min-h-[44px] mt-2 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer"
              >
                {isDemoCouple ? 'Exit Demo' : 'Sign Out'}
              </button>
            </>
          ) : (
            <div className="pt-2 space-y-2">
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="w-full min-h-[44px] flex items-center justify-center rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C]"
              >
                Couple Login
              </Link>
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="w-full min-h-[44px] flex items-center justify-center rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
