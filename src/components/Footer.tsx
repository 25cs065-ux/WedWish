import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="border-t border-[#E6DDD3] bg-[#FAF7F2]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 sm:py-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <Link to="/" className="font-display text-2xl font-semibold text-[#221E1C]">
            WedWish
          </Link>
          <p className="mt-1.5 text-sm text-[#6E635C]">
            Your Wedding, Their Wishes, One Beautiful Place.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-sm text-[#5E544E]">
          <Link to="/login" className="hover:text-[#221E1C] transition-colors whitespace-nowrap">
            Couple Login
          </Link>
          <Link to="/join" className="hover:text-[#221E1C] transition-colors whitespace-nowrap">
            Join a Wedding
          </Link>
          <Link to="/dashboard" className="hover:text-[#221E1C] transition-colors whitespace-nowrap">
            Dashboard
          </Link>
        </nav>
      </div>
      <div className="border-t border-[#ECE4DA]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#8C7E75]">
          <span>© {new Date().getFullYear()} WedWish. Crafted for modern Indian weddings.</span>
          <span>Digital wedding spaces · Partner onboarding · QR guest invitations</span>
        </div>
      </div>
    </footer>
  );
}
