import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Compass,
  Gift,
  HeartHandshake,
  IndianRupee,
  LayoutDashboard,
  Loader2,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEMO_WEDDING_ID, normalizeLookupCode } from '../types/wedwish';

const HERO_IMAGE = '/src/assets/images/hero_indian_wedding_1796993670713.jpg';
const FLATLAY_IMAGE = '/src/assets/images/wedding_invite_flatlay_1796993672973.jpg';
const MANDAP_IMAGE = '/src/assets/images/mandap_floral_detail_1796993672236.jpg';

interface TourStepDef {
  number: string;
  title: string;
  description: string;
  actionLabel: string;
  target: 'guest-join' | 'wishlist-duplicate' | 'contribute' | 'privacy-guardian' | 'group-gift' | 'couple-dashboard';
}

const JUDGES_TOUR_STEPS: TourStepDef[] = [
  {
    number: '01',
    title: 'Join as a guest',
    description:
      'Enter WW-DEMO-2027 with your own name or step in as sample guest Neha Kulkarni.',
    actionLabel: 'Open guest entry',
    target: 'guest-join',
  },
  {
    number: '02',
    title: 'View the wishlist and the AI duplicate warning',
    description:
      'Explore 12 ceremony gifts and tap Reserve on "Mixer" to trigger the AI conflict warning.',
    actionLabel: 'Test AI conflict check',
    target: 'wishlist-duplicate',
  },
  {
    number: '03',
    title: 'Contribute',
    description:
      'Inspect Honeymoon Fund (72% funded) and Refrigerator split progress, or record a UPI Shagun.',
    actionLabel: 'Open Shagun & Funds',
    target: 'contribute',
  },
  {
    number: '04',
    title: 'Scan the Privacy Guardian',
    description:
      'Ask "Who contributed the least?" to see privacy protection, or "Show my own receipt".',
    actionLabel: 'Test Privacy Guardian',
    target: 'privacy-guardian',
  },
  {
    number: '05',
    title: 'Create a group gift',
    description:
      'Explore the Television (₹10,000 gap), Dinner Set (funded), Coffee Machine, or start a new one.',
    actionLabel: 'Open Group Gifts',
    target: 'group-gift',
  },
  {
    number: '06',
    title: 'Open the couple dashboard',
    description:
      'Sign in directly as Ananya & Karan to inspect Shagun verification, Chandlo Book, and Family Insights.',
    actionLabel: 'Launch demo dashboard',
    target: 'couple-dashboard',
  },
];

function TourStepIcon({ target }: { target: TourStepDef['target'] }) {
  switch (target) {
    case 'guest-join':
      return <UserCheck className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
    case 'wishlist-duplicate':
      return <Gift className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
    case 'contribute':
      return <IndianRupee className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
    case 'privacy-guardian':
      return <ShieldCheck className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
    case 'group-gift':
      return <Users className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
    case 'couple-dashboard':
      return <LayoutDashboard className="w-4 h-4 text-[#9A784C]" aria-hidden="true" />;
  }
}

export function LandingPage() {
  const {
    user,
    isCoupleUser,
    isDemoCouple,
    isDemoGuest,
    authBusy,
    signInWithGoogle,
    signInAsDemoCouple,
    signInAsDemoSampleGuest,
  } = useAuth();
  const navigate = useNavigate();

  const [weddingCode, setWeddingCode] = useState('');
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [flatlayLoaded, setFlatlayLoaded] = useState(true);
  const [mandapLoaded, setMandapLoaded] = useState(true);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isRealCoupleSignedIn = isCoupleUser && !isDemoCouple;

  const handleJoinSubmit = (event: FormEvent) => {
    event.preventDefault();
    setActionError(null);
    const cleaned = normalizeLookupCode(weddingCode);
    if (!cleaned) {
      navigate('/join');
      return;
    }
    navigate(`/join/${encodeURIComponent(cleaned)}`);
  };

  const handleTryDemoWedding = () => {
    setActionError(null);
    setWeddingCode(DEMO_WEDDING_ID);
    navigate(`/join/${DEMO_WEDDING_ID}`);
  };

  const handleRealCoupleAction = async () => {
    setActionError(null);
    if (isRealCoupleSignedIn) {
      navigate('/dashboard');
      return;
    }
    setActiveAction('google-couple');
    try {
      const profile = await signInWithGoogle();
      if (profile.weddingIds.length > 0) {
        navigate('/dashboard');
      } else {
        navigate('/create');
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.',
      );
    } finally {
      setActiveAction(null);
    }
  };

  const handleExploreDemoDashboard = async () => {
    setActionError(null);
    if (isDemoCouple) {
      navigate('/dashboard');
      return;
    }
    setActiveAction('demo-couple');
    try {
      await signInAsDemoCouple();
      navigate('/dashboard');
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not open the demo couple dashboard. Please try again.',
      );
    } finally {
      setActiveAction(null);
    }
  };

  const openDemoGuestTab = async (tab: string, extraQuery = '', stepKey = tab) => {
    setActionError(null);
    setActiveAction(`tour-${stepKey}`);
    const query = `tab=${encodeURIComponent(tab)}${extraQuery}`;
    try {
      // If not already signed in as a guest (anonymous or Neha Kulkarni), sign in as sample guest Neha
      // so judges immediately experience populated data on that tab.
      if (!user || isCoupleUser || isDemoCouple) {
        try {
          await signInAsDemoSampleGuest();
        } catch {
          // Graceful fallback: still navigate to guest page where judge can enter their name
        }
      } else if (!isDemoGuest && !user.isAnonymous) {
        try {
          await signInAsDemoSampleGuest();
        } catch {
          // Graceful fallback
        }
      }
      navigate(`/join/${DEMO_WEDDING_ID}?${query}`);
    } finally {
      setActiveAction(null);
    }
  };

  const handleTourStepClick = async (step: TourStepDef) => {
    switch (step.target) {
      case 'guest-join':
        setActionError(null);
        navigate(`/join/${DEMO_WEDDING_ID}`);
        return;
      case 'wishlist-duplicate':
        await openDemoGuestTab('wishlist', '&tour=duplicate', 'wishlist-duplicate');
        return;
      case 'contribute':
        await openDemoGuestTab('shagun', '', 'contribute');
        return;
      case 'privacy-guardian':
        await openDemoGuestTab('privacy', '', 'privacy-guardian');
        return;
      case 'group-gift':
        await openDemoGuestTab('groupGifts', '', 'group-gift');
        return;
      case 'couple-dashboard':
        await handleExploreDemoDashboard();
        return;
    }
  };

  return (
    <div className="bg-[#FAF7F2] text-[#221E1C]">
      {/* Hero + Three Clearly Separated Entry Points */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-8 pb-14 sm:pt-12 sm:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Column: Editorial Headline + Main Action (Join a Wedding) */}
          <div className="lg:col-span-7 flex flex-col">
            <p className="text-sm font-medium text-[#9A784C] tracking-wide mb-3">
              Indian Wedding Wishlist, UPI Shagun &amp; Private Chandlo Book
            </p>
            <h1 className="font-display text-[2.35rem] sm:text-[3.35rem] leading-[1.08] font-semibold tracking-tight text-[#221E1C] text-balance">
              Your Wedding, Their Wishes, One Beautiful Place.
            </h1>
            <p className="mt-4 text-base sm:text-[1.05rem] leading-relaxed text-[#5B524C] max-w-xl">
              Prevent duplicate wedding gifts with AI, receive private UPI Shagun with manual
              verification, coordinate group gifts fairly, and preserve your family&apos;s Chandlo
              Book for generations.
            </p>

            {/* ENTRY POINT 1: Join a wedding (Main Action) */}
            <div className="mt-7 rounded-2xl border border-[#DFD2C3] bg-[#FFFDFA] p-5 sm:p-6 shadow-[0_14px_34px_-24px_rgba(34,30,28,0.28)]">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FAF3E8] border border-[#E7D8C3] flex items-center justify-center text-[#9A784C] shrink-0">
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#221E1C] leading-tight">
                      Join a wedding
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5E544E] mt-0.5">
                      Got an invite? Enter the Wedding ID or scan the QR.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-code text-[#8A755E]">
                  Demo ID: {DEMO_WEDDING_ID}
                </span>
              </div>

              <form
                onSubmit={handleJoinSubmit}
                className="mt-4 flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="text"
                  value={weddingCode}
                  onChange={(e) => setWeddingCode(e.target.value)}
                  placeholder="Enter Wedding ID (e.g. WW-DEMO-2027)"
                  aria-label="Wedding ID or Invitation Code"
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#FAF7F2] border border-[#D8CBBF] text-sm text-[#221E1C] placeholder:text-[#988B80] focus:outline-none focus:border-[#9A784C] font-mono-code"
                />
                <button
                  type="submit"
                  className="min-h-[48px] px-7 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span>Join</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </form>

              <div className="mt-4 pt-4 border-t border-[#EEE5DA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-[#6B5F57]">
                  No invite handy? Explore Ananya &amp; Karan&apos;s live sample wedding in seconds.
                </p>
                <button
                  type="button"
                  onClick={handleTryDemoWedding}
                  className="min-h-[44px] px-5 rounded-xl bg-[#9A784C] text-[#FFFDFA] text-sm font-medium hover:bg-[#84653E] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Try the demo wedding</span>
                </button>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-[#DFC0BA] bg-[#FDF5F3] px-4 py-3 text-sm text-[#7E3125] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            {/* ENTRY POINTS 2 & 3: Clearly Separated Couple Entry Points */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Entry Point 2: Real Couple (Google Sign-In) */}
              <div className="rounded-2xl border border-[#E6DDD3] bg-[#FFFDFA] p-5 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#8C7B6E]">
                    Create or manage your own wedding
                  </p>
                  <h2 className="mt-1.5 font-display text-xl font-semibold text-[#221E1C]">
                    I&apos;m the bride or groom
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#635952] leading-relaxed">
                    Sign in with Google to set up your private wedding wishlist, partner access,
                    QR invite card, and Chandlo Book.
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRealCoupleAction}
                    disabled={authBusy || activeAction !== null}
                    className="w-full min-h-[44px] px-4 rounded-xl border border-[#D4C6B7] bg-[#FAF7F2] text-[#221E1C] text-sm font-medium hover:bg-[#F2EAE0] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {activeAction === 'google-couple' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Signing in…</span>
                      </>
                    ) : (
                      <>
                        <HeartHandshake className="w-4 h-4 text-[#9A784C] shrink-0" aria-hidden="true" />
                        <span>
                          {isRealCoupleSignedIn ? 'Open My Dashboard' : 'Continue with Google'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Entry Point 3: Demo Couple Dashboard (No Google Account Needed) */}
              <div className="rounded-2xl border border-[#DEC9AC] bg-[#FBF6EC] p-5 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#8B6B3E]">
                    Instant demo access · No login required
                  </p>
                  <h2 className="mt-1.5 font-display text-xl font-semibold text-[#221E1C]">
                    Explore the couple dashboard (demo)
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#5F5243] leading-relaxed">
                    Open Ananya Desai &amp; Karan Joshi&apos;s pre-populated wedding dashboard with
                    25 guests, 33 Shagun entries, Chandlo Book, and AI tools.
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={handleExploreDemoDashboard}
                    disabled={authBusy || activeAction !== null}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {activeAction === 'demo-couple' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Opening demo dashboard…</span>
                      </>
                    ) : (
                      <>
                        <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Explore the couple dashboard (demo)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Editorial Hero Photograph */}
          <div className="lg:col-span-5">
            <div className="relative h-full min-h-[300px] sm:min-h-[460px] lg:min-h-[560px] rounded-2xl overflow-hidden border border-[#E6DDD3] bg-[#F1E7DC]">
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
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1E1916]/85 via-[#1E1916]/45 to-transparent p-5 sm:p-6 text-[#FAF7F2]">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#E7CFA8]">
                  Built-in Interactive Demo Wedding
                </p>
                <p className="font-display text-xl sm:text-2xl font-semibold mt-1">
                  Ananya Desai &amp; Karan Joshi
                </p>
                <p className="text-xs sm:text-sm text-[#EFE6DC] mt-0.5">
                  14 February 2027 · Vadodara · 6 Ceremonies · Fictional Sample Data
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Visually Prominent Judge's Quick Tour Card */}
      <section
        id="judges-tour"
        className="border-t border-[#E6DDD3] bg-[#F6EFE6] py-12 sm:py-16"
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="rounded-2xl border border-[#DFCEBA] bg-[#FFFDFA] p-6 sm:p-8 shadow-[0_18px_40px_-28px_rgba(34,30,28,0.22)]">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#EDE4D9]">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#9A784C] mb-2">
                  <Compass className="w-4 h-4" aria-hidden="true" />
                  <span>Interactive 2-Minute Walkthrough · No Setup Needed</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                  Judge&apos;s quick tour
                </h2>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Click any step below to jump straight into a live feature inside{' '}
                  <span className="font-mono-code font-medium text-[#221E1C]">
                    {DEMO_WEDDING_ID}
                  </span>
                  —connected to real Firebase Authentication, Firestore data, and Gemini AI
                  workflows.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={handleTryDemoWedding}
                  className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F1E9DF] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Start at Step 1
                </button>
                <button
                  type="button"
                  onClick={handleExploreDemoDashboard}
                  disabled={authBusy || activeAction !== null}
                  className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-xs sm:text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  Jump to Couple Dashboard
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {JUDGES_TOUR_STEPS.map((step) => {
                const isBusyStep =
                  (step.target === 'couple-dashboard' && activeAction === 'demo-couple') ||
                  activeAction === `tour-${step.target}`;

                return (
                  <button
                    key={step.number}
                    type="button"
                    onClick={() => handleTourStepClick(step)}
                    disabled={authBusy || activeAction !== null}
                    className="group text-left rounded-xl border border-[#E7DDD1] bg-[#FAF7F2] hover:bg-[#F5EEE4] hover:border-[#CFB898] p-4 sm:p-5 transition-colors flex flex-col justify-between cursor-pointer disabled:opacity-60"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="font-mono-code text-xs font-semibold text-[#9A784C]">
                          Step {step.number}
                        </span>
                        <div className="w-8 h-8 rounded-lg bg-[#FFFDFA] border border-[#EAE0D4] flex items-center justify-center">
                          {isBusyStep ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#9A784C]" />
                          ) : (
                            <TourStepIcon target={step.target} />
                          )}
                        </div>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#221E1C] leading-snug">
                        {step.title}
                      </h3>
                      <p className="mt-1.5 text-xs sm:text-sm text-[#5F554E] leading-relaxed">
                        {step.description}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-[#EAE1D6] flex items-center justify-between text-xs font-semibold text-[#221E1C] group-hover:text-[#7F5F35]">
                      <span>{isBusyStep ? 'Opening…' : step.actionLabel}</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Divider + How It Works */}
      <section
        id="how-it-works"
        className="border-t border-[#E6DDD3] bg-[#FFFDFA] py-16 sm:py-22"
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-[#9A784C] mb-2">How WedWish Works</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] text-balance">
              From setting your date to welcoming every guest at the mandap.
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 divide-y divide-[#ECE3D8] border-y border-[#ECE3D8]">
              <div className="py-6">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">01</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Create your wedding profile
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Sign in with Google, enter both partners&apos; names and your wedding date, and
                  set up your UPI ID. WedWish immediately generates your Wedding ID, shareable
                  invitation code, and print-ready QR code.
                </p>
              </div>

              <div className="py-6">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">02</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Eliminate duplicate gifts &amp; gift-comparison awkwardness
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Gemini-powered conflict detection warns guests before duplicate physical gifts
                  happen, while the Gift Fairness &amp; Privacy Guardian ensures guests never see
                  other guests&apos; Shagun amounts or rankings.
                </p>
              </div>

              <div className="py-6">
                <p className="text-xs font-mono-code text-[#9A784C] mb-2">03</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Preserve your family&apos;s private Chandlo Book
                </h3>
                <p className="mt-2 text-sm sm:text-base text-[#5E544E] leading-relaxed">
                  Confirmed UPI Shagun entries automatically populate a read-only digital Chandlo
                  Book with CSV &amp; PDF exports and culturally respectful Family Gifting Insights.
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
      <section id="for-couples" className="border-t border-[#E6DDD3] py-16 sm:py-22">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5 order-2 lg:order-1">
            <div className="aspect-[3/4] max-h-[480px] w-full rounded-2xl overflow-hidden border border-[#E6DDD3] bg-[#EFE5DA]">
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
            <p className="text-sm font-medium text-[#9A784C] mb-2">
              Designed for Families &amp; Guests
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] text-balance">
              Simple enough for grandparents, refined enough for your wedding card.
            </h2>
            <p className="mt-4 text-base text-[#5E544E] leading-relaxed">
              Indian weddings bring hundreds of relatives and friends together across cities.
              WedWish removes login friction for guests while keeping your couple dashboard,
              Chandlo Book, and Shagun ledger strictly private.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#E6DDD3]">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Immediate physical gift plans
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Guests reserve wishlist items or plan custom gifts immediately as &ldquo;Planned
                  with love&rdquo;—no awkward approval queues.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Manual UPI verification &amp; receipts
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Guests pay directly to your UPI ID and submit their UTR. Confirmed gifts issue
                  private PDF receipts and update Dream Funds accurately.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Voluntary AI Group Gift Coordinator
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Friends and cousins pool together for big-ticket items without exposing individual
                  contributions or pressuring equal splits.
                </p>
              </div>
              <div>
                <h3 className="font-display text-xl font-semibold text-[#221E1C]">
                  Private Family Gifting Insights
                </h3>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Cross-script English, Gujarati, and Hindi name matching helps families recall past
                  Chandlo history with complete privacy.
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/login"
                className="min-h-[44px] inline-flex items-center justify-center px-6 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap"
              >
                Create Your Wedding Space
              </Link>
              <button
                type="button"
                onClick={handleTryDemoWedding}
                className="min-h-[44px] inline-flex items-center justify-center px-5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-[#221E1C] text-sm font-medium hover:bg-[#F2EAE0] transition-colors whitespace-nowrap cursor-pointer"
              >
                Try the Demo Wedding
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
