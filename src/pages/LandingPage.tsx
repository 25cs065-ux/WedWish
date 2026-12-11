import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, QrCode } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { normalizeLookupCode } from '../types/wedwish';

const HERO_IMAGE = '/src/assets/images/hero_indian_wedding_1796993670713.jpg';
const FLATLAY_IMAGE = '/src/assets/images/wedding_invite_flatlay_1796993672973.jpg';
const MANDAP_IMAGE = '/src/assets/images/mandap_floral_detail_1796993672236.jpg';

export function LandingPage() {
  const { isCoupleUser } = useAuth();
  const navigate = useNavigate();
  const [quickCode, setQuickCode] = useState('');
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [flatlayLoaded, setFlatlayLoaded] = useState(true);
  const [mandapLoaded, setMandapLoaded] = useState(true);

  const handleQuickJoin = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = normalizeLookupCode(quickCode);
    if (!cleaned) {
      navigate('/join');
      return;
    }
    navigate(`/join/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="bg-[#FAF7F2] text-[#221E1C]">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-8 pb-16 sm:pt-14 sm:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#9A784C] tracking-wide mb-4">
              Modern Indian Wedding Gifting Platform
            </p>
            <h1 className="font-display text-[2.5rem] sm:text-[3.5rem] leading-[1.08] font-semibold tracking-tight text-[#221E1C] text-balance">
              Your Wedding, Their Wishes, One Beautiful Place.
            </h1>
            <p className="mt-6 text-base sm:text-[1.0625rem] leading-relaxed text-[#5B524C] max-w-xl">
              Create a private digital space for your wedding in under a minute, invite your
              partner to co-host together, and welcome guests with a single scannable QR code—no
              app downloads or guest passwords required.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <Link
                to={isCoupleUser ? '/dashboard' : '/login'}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap"
              >
                <span>{isCoupleUser ? 'Open Your Dashboard' : 'Get Started'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
              <Link
                to={isCoupleUser ? '/create' : '/login'}
                className="min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-[#221E1C] text-sm font-medium hover:bg-[#F4EEE6] transition-colors whitespace-nowrap"
              >
                {isCoupleUser ? 'Wedding Setup' : 'Couple Login'}
              </Link>
            </div>

            <div className="mt-8 pt-6 border-t border-[#E6DDD3] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[#7A6E66]">
              <span>Google Sign-In for couples</span>
              <span aria-hidden="true">·</span>
              <span>Downloadable wedding QR card</span>
              <span aria-hidden="true">·</span>
              <span>One-tap guest check-in</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[290px] sm:min-h-[420px] rounded-2xl overflow-hidden border border-[#E6DDD3] bg-[#F1E7DC]">
              {heroLoaded ? (
                <img
                  src={HERO_IMAGE}
                  alt="Indian wedding couple framed under floral jasmine and blush rose courtyard arches"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroLoaded(false)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#F4EAE0] to-[#EBD8D6]">
                  <p className="font-display text-3xl text-[#221E1C]">WedWish</p>
                  <p className="mt-2 text-sm text-[#6E635C]">
                    Crafted for modern Indian celebrations
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Divider + How It Works */}
      <section
        id="how-it-works"
        className="border-t border-[#E6DDD3] bg-[#FFFDFA] py-16 sm:py-24"
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#9A784C] mb-2">How WedWish Works</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] text-balance">
              From setting your date to welcoming every guest at the mandap.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 divide-y divide-[#ECE3D8] border-y border-[#ECE3D8]">
              <div className="py-6 sm:py-7">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">01</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Create your wedding profile
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Sign in with Google, enter both partners&apos; names and your wedding date, and
                  optionally reserve your UPI ID. WedWish immediately generates your unique Wedding
                  ID, shareable invitation code, and print-ready QR code.
                </p>
              </div>

              <div className="py-6 sm:py-7">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">02</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Invite your partner securely
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Share a private, single-use invitation link with your partner. Once they sign in
                  with Google, both of you manage the exact same wedding dashboard with live guest
                  updates.
                </p>
              </div>

              <div className="py-6 sm:py-7">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">03</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Guests scan, type their name, and join
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Add your downloaded QR code to WhatsApp invites, printed wedding cards, or welcome
                  easels. Guests scan with their phone camera, enter their name, and join
                  effortlessly—zero sign-up walls.
                </p>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-[#E6DDD3] bg-[#F4ECE3]">
                {flatlayLoaded ? (
                  <img
                    src={FLATLAY_IMAGE}
                    alt="Handmade ivory wedding stationery with delicate gold botanical embossing and mogra blossoms"
                    referrerPolicy="no-referrer"
                    onError={() => setFlatlayLoaded(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-8 text-center">
                    <span className="font-display text-2xl text-[#6E635C]">
                      Printed &amp; Digital Invitations
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* For Couples Showcase */}
      <section id="for-couples" className="border-t border-[#E6DDD3] py-16 sm:py-24">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5 order-2 lg:order-1">
            <div className="aspect-[3/4] max-h-[500px] w-full rounded-2xl overflow-hidden border border-[#E6DDD3] bg-[#EFE5DA]">
              {mandapLoaded ? (
                <img
                  src={MANDAP_IMAGE}
                  alt="Contemporary Indian wedding mandap with mogra jasmine garlands, blush roses, and antique brass bells"
                  referrerPolicy="no-referrer"
                  onError={() => setMandapLoaded(false)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-center">
                  <span className="font-display text-2xl text-[#6E635C]">
                    Thoughtfully Designed for Indian Celebrations
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 order-1 lg:order-2">
            <p className="text-sm font-medium text-[#9A784C] mb-2">Designed for Families &amp; Guests</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] text-balance">
              Simple enough for grandparents, refined enough for your wedding card.
            </h2>
            <p className="mt-4 text-base text-[#5E544E] leading-relaxed">
              Indian weddings bring hundreds of relatives and friends together across cities. WedWish
              removes login friction for guests while keeping your couple dashboard strictly private
              to the two of you.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#E6DDD3]">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Print-ready QR invitation card
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Download a high-resolution ivory-and-gold PNG card with your names, wedding date,
                  and scannable QR code ready for WhatsApp or print.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Private couple access
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Protected with Firebase Authentication and strict Firestore security rules so only
                  you and your invited partner can view your dashboard.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Single-use partner onboarding
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Every partner link carries a server-generated cryptographic token that locks
                  permanently the moment your partner connects.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Real-time guest arrivals
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Watch your guest count update live on your dashboard as friends and family scan
                  your QR code and join your celebration.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Guest Quick-Join Band */}
      <section className="border-t border-[#E6DDD3] bg-[#F5EFE7] py-14 sm:py-20">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 text-center">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#FFFDFA] border border-[#E5DACB] text-[#9A784C] mb-4">
            <QrCode className="w-5 h-5" />
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C]">
            Invited to a wedding?
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[#5E544E] max-w-lg mx-auto">
            Enter the Wedding ID or invitation code from your card to open the couple&apos;s
            celebration page right away.
          </p>

          <form
            onSubmit={handleQuickJoin}
            className="mt-7 max-w-lg mx-auto flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value)}
              placeholder="e.g. WW-8K4M2P or AARAV-MEERA-4829"
              aria-label="Wedding ID or Invitation Code"
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C] font-mono-code"
            />
            <button
              type="submit"
              className="min-h-[48px] px-6 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap cursor-pointer"
            >
              Find Wedding
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
