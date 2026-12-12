import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Coins,
  Download,
  Gift,
  HeartHandshake,
  Home,
  Lightbulb,
  QrCode,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GuestContributionsSection } from '../components/guest/GuestContributionsSection';
import { GuestReservationsSection } from '../components/guest/GuestReservationsSection';
import { GuestShagunSection } from '../components/guest/GuestShagunSection';
import { GuestSuggestSection } from '../components/guest/GuestSuggestSection';
import { GuestWishlistSection } from '../components/guest/GuestWishlistSection';
import {
  downloadGuestSafeSummaryPdf,
  fetchDreamFunds,
  fetchGuestContributions,
  fetchGuestReservations,
  fetchPublicWeddingGifts,
} from '../lib/api';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  getExistingGuestRegistration,
  joinWeddingAsGuest,
  lookupWeddingForGuest,
} from '../services/guestService';
import {
  formatWeddingDate,
  normalizeLookupCode,
  type DreamFund,
  type GuestContributionView,
  type GuestRecord,
  type GuestReservationView,
  type PublicGift,
  type WeddingDirectoryEntry,
  type WeddingUpiPublicInfo,
} from '../types/wedwish';

type GuestSection =
  | 'home'
  | 'wishlist'
  | 'reservations'
  | 'suggest'
  | 'shagun'
  | 'contributions';

export function GuestJoinPage() {
  const { code } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { user, authReady, isCoupleUser, signOut } = useAuth();

  const [codeInput, setCodeInput] = useState(code || '');
  const [loadingWedding, setLoadingWedding] = useState(Boolean(code));
  const [weddingSummary, setWeddingSummary] = useState<WeddingDirectoryEntry | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinedGuest, setJoinedGuest] = useState<GuestRecord | null>(null);
  const [alreadyJoined, setAlreadyJoined] = useState(false);

  // Guest Navigation & Phase 2/4 State
  const [activeSection, setActiveSection] = useState<GuestSection>('wishlist');
  const [publicGifts, setPublicGifts] = useState<PublicGift[]>([]);
  const [hideReservedGifts, setHideReservedGifts] = useState<boolean>(true);
  const [myReservations, setMyReservations] = useState<GuestReservationView[]>([]);
  const [dreamFunds, setDreamFunds] = useState<DreamFund[]>([]);
  const [upiInfo, setUpiInfo] = useState<WeddingUpiPublicInfo | null>(null);
  const [myContributions, setMyContributions] = useState<GuestContributionView[]>([]);
  const [guestDataLoading, setGuestDataLoading] = useState(false);
  const [guestDataError, setGuestDataError] = useState<string | null>(null);
  const [prefilledSuggestionName, setPrefilledSuggestionName] = useState<string>('');
  const [downloadingSummary, setDownloadingSummary] = useState(false);

  // Fetch public wedding summary when a Wedding ID or invitation code is present in URL.
  useEffect(() => {
    if (!code) {
      setWeddingSummary(null);
      setLookupError(null);
      setLoadingWedding(false);
      return;
    }

    let active = true;
    setLoadingWedding(true);
    setLookupError(null);
    setJoinedGuest(null);
    setAlreadyJoined(false);
    setCodeInput(code);

    lookupWeddingForGuest(code)
      .then((found) => {
        if (!active) return;
        if (!found) {
          setWeddingSummary(null);
          setLookupError(
            `We couldn't find an active wedding matching "${normalizeLookupCode(code)}". Please check the code on your invitation card.`,
          );
        } else {
          setWeddingSummary(found);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLookupError(getFriendlyErrorMessage(err, 'Unable to load wedding details right now.'));
      })
      .finally(() => {
        if (active) setLoadingWedding(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  // If this device already has an active Firebase session, check if they already joined this wedding.
  useEffect(() => {
    if (!authReady || !user || !weddingSummary) return;

    let active = true;
    getExistingGuestRegistration(weddingSummary.weddingId, user.uid)
      .then((existing) => {
        if (!active) return;
        if (existing) {
          setJoinedGuest(existing);
          setAlreadyJoined(true);
        }
      })
      .catch(() => {
        // Non-blocking check; guest can still proceed to submit.
      });

    return () => {
      active = false;
    };
  }, [authReady, user, weddingSummary]);

  const activeWeddingId = weddingSummary?.weddingId;

  const refreshGuestHubData = useCallback(async () => {
    if (!activeWeddingId || !joinedGuest) return;
    setGuestDataLoading(true);
    setGuestDataError(null);
    try {
      const [wishlistResult, reservationList, fundsResult, contributionList] = await Promise.all([
        fetchPublicWeddingGifts(activeWeddingId),
        fetchGuestReservations(activeWeddingId),
        fetchDreamFunds(activeWeddingId),
        fetchGuestContributions(activeWeddingId),
      ]);
      setPublicGifts(Array.isArray(wishlistResult.gifts) ? wishlistResult.gifts : []);
      setHideReservedGifts(
        typeof wishlistResult.hideReservedGifts === 'boolean'
          ? wishlistResult.hideReservedGifts
          : true,
      );
      setMyReservations(Array.isArray(reservationList) ? reservationList : []);
      setDreamFunds(Array.isArray(fundsResult.funds) ? fundsResult.funds : []);
      setUpiInfo(fundsResult.upi || null);
      setMyContributions(Array.isArray(contributionList) ? contributionList : []);
    } catch (err) {
      setGuestDataError(err instanceof Error ? err.message : 'Unable to load wedding data right now.');
    } finally {
      setGuestDataLoading(false);
    }
  }, [activeWeddingId, joinedGuest]);

  useEffect(() => {
    if (!joinedGuest || !activeWeddingId) return;
    void refreshGuestHubData();
  }, [joinedGuest, activeWeddingId, refreshGuestHubData]);

  const handleCodeLookupSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = normalizeLookupCode(codeInput);
    if (!cleaned) {
      setLookupError('Please enter a Wedding ID or invitation code.');
      return;
    }
    navigate(`/join/${encodeURIComponent(cleaned)}`);
  };

  const handleGuestJoinSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!weddingSummary || joining) return;

    const trimmedName = guestName.trim();
    if (trimmedName.length < 2) {
      setJoinError('Please enter your name (at least 2 characters).');
      return;
    }

    setJoining(true);
    setJoinError(null);

    try {
      const result = await joinWeddingAsGuest(weddingSummary.weddingId, trimmedName);
      setJoinedGuest(result.guest);
      setAlreadyJoined(result.alreadyJoined);
      setActiveSection('home');
    } catch (err) {
      setJoinError(getFriendlyErrorMessage(err, 'Could not complete your wedding check-in.'));
    } finally {
      setJoining(false);
    }
  };

  const handleDownloadGuestSummary = async () => {
    if (!activeWeddingId || downloadingSummary) return;
    setDownloadingSummary(true);
    setGuestDataError(null);
    try {
      await downloadGuestSafeSummaryPdf(activeWeddingId);
    } catch (err) {
      setGuestDataError(
        err instanceof Error ? err.message : 'Unable to download Guest-Safe Summary PDF.',
      );
    } finally {
      setDownloadingSummary(false);
    }
  };

  // Mode 1: Manual Wedding ID / Invitation Code entry
  if (!code || (!loadingWedding && !weddingSummary)) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-7 sm:p-10">
          <div className="w-11 h-11 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mb-5">
            <QrCode className="w-5 h-5" />
          </div>
          <p className="text-xs font-medium text-[#9A784C] mb-1.5">Guest Invitation</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
            Join a Wedding Celebration
          </h1>
          <p className="mt-2.5 text-sm text-[#5E544E] leading-relaxed">
            Enter the Wedding ID or invitation code shared by the couple. No login or account
            required.
          </p>

          {lookupError && (
            <div
              role="alert"
              className="mt-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          <form onSubmit={handleCodeLookupSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="weddingCodeInput"
                className="block text-sm font-medium text-[#2F2926] mb-1.5"
              >
                Wedding ID or Invitation Code
              </label>
              <input
                id="weddingCodeInput"
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="e.g. WW-8K4M2P or AARAV-MEERA-4829"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C] font-mono-code"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer"
            >
              Continue to Wedding
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loadingWedding) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Opening wedding invitation…</p>
        </div>
      </div>
    );
  }

  const coupleLabel = `${weddingSummary!.partner1Name} & ${weddingSummary!.partner2Name}`;

  // Mode 2: Joined Guest Wedding Hub
  if (joinedGuest) {
    const safePublicGifts = Array.isArray(publicGifts) ? publicGifts : [];
    const safeReservations = Array.isArray(myReservations) ? myReservations : [];
    const safeFunds = Array.isArray(dreamFunds) ? dreamFunds : [];
    const safeContributions = Array.isArray(myContributions) ? myContributions : [];
    const activeReservationCount = safeReservations.filter((r) => r.status === 'ACTIVE').length;

    const navItems: Array<{
      id: GuestSection;
      label: string;
      icon: typeof Home;
      count?: number;
    }> = [
      { id: 'home', label: 'Wedding Home', icon: Home },
      { id: 'wishlist', label: 'Gift Wishlist', icon: Gift, count: safePublicGifts.length },
      {
        id: 'reservations',
        label: 'My Reservations',
        icon: BookmarkCheck,
        count: activeReservationCount,
      },
      { id: 'suggest', label: 'Suggest a Gift', icon: Lightbulb },
      { id: 'shagun', label: 'Send Shagun', icon: Coins, count: safeFunds.length },
      {
        id: 'contributions',
        label: 'My Contributions',
        icon: HeartHandshake,
        count: safeContributions.length,
      },
    ];

    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-8 sm:py-12 px-5 sm:px-8">
        <div className="max-w-5xl mx-auto">
          {/* Couple Header Banner */}
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-9 text-center">
            <p className="text-xs tracking-[0.18em] text-[#9A784C] uppercase mb-2.5">
              Celebrating the Wedding of
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#221E1C] leading-[1.08] text-balance">
              {weddingSummary!.partner1Name}
              <span className="mx-2 italic font-normal text-[#B08389]">&amp;</span>
              {weddingSummary!.partner2Name}
            </h1>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-sm text-[#5E544E]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#9A784C]" />
                {formatWeddingDate(weddingSummary!.weddingDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Guest:{' '}
                <span className="font-medium text-[#221E1C]">{joinedGuest.guestName}</span>
              </span>
            </div>
          </div>

          {/* Guest Navigation Tabs */}
          <nav
            aria-label="Wedding guest navigation"
            className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#E6DDD3]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`min-h-[44px] px-3.5 py-2.5 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#221E1C] text-[#221E1C] bg-[#FFFDFA]'
                      : 'border-transparent text-[#6E635C] hover:text-[#221E1C] hover:bg-[#FFFDFA]/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-[#EFE7DD] text-[#221E1C] tabular-nums">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {guestDataError && (
            <div
              role="alert"
              className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{guestDataError}</span>
            </div>
          )}

          {/* Active Guest Section */}
          <div className="mt-7">
            {activeSection === 'home' && (
              <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF6F0] text-[#2F6B48] flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C]">
                  {alreadyJoined
                    ? `Welcome back, ${joinedGuest.guestName}`
                    : `Welcome, ${joinedGuest.guestName}`}
                </h2>
                <p className="mt-3 text-sm sm:text-base text-[#5E544E] max-w-xl mx-auto leading-relaxed">
                  {alreadyJoined
                    ? `You're checked in to ${coupleLabel}'s wedding celebration on WedWish.`
                    : `You've officially joined ${coupleLabel}'s wedding celebration on WedWish.`}
                </p>

                <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-3xl mx-auto text-left">
                  <button
                    type="button"
                    onClick={() => setActiveSection('wishlist')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <Gift className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">Browse Gift Wishlist</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Reserve an available gift for the couple
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('shagun')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <Coins className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">Send Shagun</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Bless the couple&apos;s Dream Funds via UPI
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('reservations')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <BookmarkCheck className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">My Reservations</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      {activeReservationCount === 0
                        ? 'View or manage gifts you reserve'
                        : `${activeReservationCount} active gift reservation${activeReservationCount === 1 ? '' : 's'}`}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('contributions')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <HeartHandshake className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">My Contributions</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      {safeContributions.length === 0
                        ? 'Track your Shagun verification status'
                        : `${safeContributions.length} Shagun submission${safeContributions.length === 1 ? '' : 's'}`}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('suggest')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <Lightbulb className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">Suggest a Gift</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Share a new gift idea with the couple
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingSummary}
                    onClick={() => void handleDownloadGuestSummary()}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">
                      {downloadingSummary ? 'Preparing PDF…' : 'Guest-Safe Summary'}
                    </p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Download public wedding &amp; Dream Fund PDF
                    </p>
                  </button>
                </div>

                <div className="mt-8 pt-6 border-t border-[#ECE3D8]">
                  <Link
                    to="/"
                    className="text-xs font-medium text-[#9A784C] hover:text-[#221E1C] transition-colors"
                  >
                    Learn more about WedWish
                  </Link>
                </div>
              </section>
            )}

            {activeSection === 'wishlist' && (
              <GuestWishlistSection
                weddingId={weddingSummary!.weddingId}
                gifts={publicGifts}
                hideReservedGifts={hideReservedGifts}
                loading={guestDataLoading}
                onRefresh={refreshGuestHubData}
                onGoToReservations={() => setActiveSection('reservations')}
                onSuggestAlternative={(alternativeTitle) => {
                  setPrefilledSuggestionName(alternativeTitle);
                  setActiveSection('suggest');
                }}
              />
            )}

            {activeSection === 'reservations' && (
              <GuestReservationsSection
                weddingId={weddingSummary!.weddingId}
                reservations={myReservations}
                loading={guestDataLoading}
                onRefresh={refreshGuestHubData}
                onBrowseWishlist={() => setActiveSection('wishlist')}
              />
            )}

            {activeSection === 'suggest' && (
              <GuestSuggestSection
                weddingId={weddingSummary!.weddingId}
                coupleLabel={coupleLabel}
                prefilledGiftName={prefilledSuggestionName}
                onPrefillConsumed={() => setPrefilledSuggestionName('')}
              />
            )}

            {activeSection === 'shagun' && (
              <GuestShagunSection
                weddingId={weddingSummary!.weddingId}
                guestName={joinedGuest.guestName}
                funds={safeFunds}
                upi={upiInfo}
                loading={guestDataLoading}
                onRefresh={refreshGuestHubData}
                onGoToContributions={() => setActiveSection('contributions')}
              />
            )}

            {activeSection === 'contributions' && (
              <GuestContributionsSection
                weddingId={weddingSummary!.weddingId}
                contributions={safeContributions}
                loading={guestDataLoading}
                onRefresh={refreshGuestHubData}
                onBrowseFunds={() => setActiveSection('shagun')}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // Mode 3: Couple Welcome Card + Simple 1-Field Guest Name Check-In Form
  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-10 sm:py-16">
      <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-10">
        {/* Wedding Invitation Header */}
        <div className="text-center pb-7 border-b border-[#ECE3D8]">
          <p className="text-xs tracking-[0.18em] text-[#9A784C] uppercase mb-3">
            You&apos;re Invited to Celebrate
          </p>
          <h1 className="font-display text-4xl sm:text-[2.75rem] font-semibold text-[#221E1C] leading-[1.1] text-balance">
            {weddingSummary!.partner1Name}
            <span className="mx-2 italic font-normal text-[#B08389]">&amp;</span>
            {weddingSummary!.partner2Name}
          </h1>
          <div className="mt-4 inline-flex items-center justify-center gap-2 text-sm text-[#5E544E]">
            <Calendar className="w-4 h-4 text-[#9A784C]" />
            <span>{formatWeddingDate(weddingSummary!.weddingDate)}</span>
          </div>
          <p className="mt-2 text-xs font-mono-code text-[#8C7E75]">
            Wedding ID: {weddingSummary!.weddingId}
          </p>
        </div>

        {/* Simple 1-Field Guest Form */}
        <form onSubmit={handleGuestJoinSubmit} className="pt-7 space-y-5">
          {isCoupleUser && (
            <div className="p-3.5 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-xs text-[#5E544E] leading-relaxed">
              You&apos;re currently signed in with a couple Google account. To test joining as a
              fresh anonymous guest on this device,{' '}
              <button
                type="button"
                onClick={() => void signOut()}
                className="font-medium text-[#221E1C] underline cursor-pointer"
              >
                sign out first
              </button>
              .
            </div>
          )}

          {joinError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{joinError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="guestNameInput"
              className="block text-sm font-medium text-[#2F2926] mb-1.5"
            >
              Your Name
            </label>
            <input
              id="guestNameInput"
              type="text"
              required
              autoComplete="name"
              minLength={2}
              maxLength={80}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-base text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C]"
            />
            <p className="mt-1.5 text-xs text-[#7A6E66]">
              No email, password, or Google login needed.
            </p>
          </div>

          <button
            type="submit"
            disabled={joining}
            className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {joining ? (
              <>
                <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                <span>Joining celebration…</span>
              </>
            ) : (
              <span>Join Wedding Celebration</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
