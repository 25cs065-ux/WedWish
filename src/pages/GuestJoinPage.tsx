import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  LayoutDashboard,
  Lightbulb,
  Loader2,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UsersRound,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DemoDataBanner } from '../components/DemoDataBanner';
import { GuestContributionsSection } from '../components/guest/GuestContributionsSection';
import { GuestFamilyInsightsSection } from '../components/guest/GuestFamilyInsightsSection';
import { GuestPrivacySection } from '../components/guest/GuestPrivacySection';
import { GuestReservationsSection } from '../components/guest/GuestReservationsSection';
import { GuestShagunSection } from '../components/guest/GuestShagunSection';
import { GuestSuggestSection } from '../components/guest/GuestSuggestSection';
import { GuestWishlistSection } from '../components/guest/GuestWishlistSection';
import { GroupGiftCoordinatorPanel } from '../components/groupGifts/GroupGiftCoordinatorPanel';
import {
  downloadGuestSafeSummaryPdf,
  fetchDreamFunds,
  fetchGuestContributions,
  fetchGuestReservations,
  fetchGuestSuggestions,
  fetchPublicWeddingGifts,
  fetchWeddingPrivacySettings,
} from '../lib/api';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { getInitialBaseUrl, resolvePublicBaseUrl } from '../lib/url';
import {
  getExistingGuestRegistration,
  joinWeddingAsGuest,
  lookupWeddingForGuest,
} from '../services/guestService';
import {
  DEMO_SAMPLE_GUEST_NAME,
  DEMO_SAMPLE_GUEST_UID,
  DEMO_WEDDING_ID,
  formatWeddingDate,
  isDemoWeddingId,
  normalizeLookupCode,
  type DreamFund,
  type GiftPrivacySettings,
  type GiftSuggestion,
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
  | 'contributions'
  | 'groupGifts'
  | 'familyInsights'
  | 'privacy';

const VALID_GUEST_SECTIONS: GuestSection[] = [
  'home',
  'wishlist',
  'reservations',
  'suggest',
  'shagun',
  'contributions',
  'groupGifts',
  'familyInsights',
  'privacy',
];

function parseGuestTabParam(raw: string | null): GuestSection | null {
  if (!raw) return null;
  return VALID_GUEST_SECTIONS.includes(raw as GuestSection) ? (raw as GuestSection) : null;
}

export function GuestJoinPage() {
  const { code } = useParams<{ code?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    user,
    authReady,
    isCoupleUser,
    isDemoCouple,
    isDemoGuest,
    signInAsDemoSampleGuest,
    signInAsDemoCouple,
    signOut,
  } = useAuth();

  const requestedTab = parseGuestTabParam(searchParams.get('tab'));
  const tourParam = searchParams.get('tour');

  const [codeInput, setCodeInput] = useState(code || '');
  const [loadingWedding, setLoadingWedding] = useState(Boolean(code));
  const [weddingSummary, setWeddingSummary] = useState<WeddingDirectoryEntry | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joiningSampleGuest, setJoiningSampleGuest] = useState(false);
  const [switchingToCouple, setSwitchingToCouple] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinedGuest, setJoinedGuest] = useState<GuestRecord | null>(null);
  const [alreadyJoined, setAlreadyJoined] = useState(false);
  const [showDuplicateTip, setShowDuplicateTip] = useState(tourParam === 'duplicate');

  // Guest Navigation & Phase 2/4 State
  const [activeSection, setActiveSection] = useState<GuestSection>(requestedTab || 'wishlist');
  const [publicGifts, setPublicGifts] = useState<PublicGift[]>([]);
  const [hideReservedGifts, setHideReservedGifts] = useState<boolean>(true);
  const [myReservations, setMyReservations] = useState<GuestReservationView[]>([]);
  const [mySuggestions, setMySuggestions] = useState<GiftSuggestion[]>([]);
  const [dreamFunds, setDreamFunds] = useState<DreamFund[]>([]);
  const [upiInfo, setUpiInfo] = useState<WeddingUpiPublicInfo | null>(null);
  const [privacySettings, setPrivacySettings] = useState<GiftPrivacySettings | null>(null);
  const [myContributions, setMyContributions] = useState<GuestContributionView[]>([]);
  const [guestDataLoading, setGuestDataLoading] = useState(false);
  const [guestDataError, setGuestDataError] = useState<string | null>(null);
  const [prefilledSuggestionName, setPrefilledSuggestionName] = useState<string>('');
  const [downloadingSummary, setDownloadingSummary] = useState(false);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(getInitialBaseUrl());

  useEffect(() => {
    if (requestedTab) {
      setActiveSection(requestedTab);
    }
    if (tourParam === 'duplicate') {
      setShowDuplicateTip(true);
    }
  }, [requestedTab, tourParam]);

  useEffect(() => {
    void resolvePublicBaseUrl().then((resolved) => {
      if (resolved) setPublicBaseUrl(resolved);
    });
  }, []);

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
    if (isDemoCouple) return;

    const lookupUid =
      isDemoGuest && isDemoWeddingId(weddingSummary.weddingId)
        ? DEMO_SAMPLE_GUEST_UID
        : user.uid;

    let active = true;
    getExistingGuestRegistration(weddingSummary.weddingId, lookupUid)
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
  }, [authReady, user, weddingSummary, isDemoCouple, isDemoGuest]);

  const activeWeddingId = weddingSummary?.weddingId;

  const refreshGuestHubData = useCallback(async () => {
    if (!activeWeddingId || !joinedGuest) return;
    setGuestDataLoading(true);
    setGuestDataError(null);
    try {
      const [
        wishlistResult,
        reservationList,
        suggestionList,
        fundsResult,
        contributionList,
        nextPrivacy,
      ] = await Promise.all([
        fetchPublicWeddingGifts(activeWeddingId),
        fetchGuestReservations(activeWeddingId),
        fetchGuestSuggestions(activeWeddingId),
        fetchDreamFunds(activeWeddingId),
        fetchGuestContributions(activeWeddingId),
        fetchWeddingPrivacySettings(activeWeddingId).catch(() => null),
      ]);
      setPublicGifts(Array.isArray(wishlistResult.gifts) ? wishlistResult.gifts : []);
      setHideReservedGifts(
        typeof wishlistResult.hideReservedGifts === 'boolean'
          ? wishlistResult.hideReservedGifts
          : true,
      );
      setMyReservations(Array.isArray(reservationList) ? reservationList : []);
      setMySuggestions(Array.isArray(suggestionList) ? suggestionList : []);
      setDreamFunds(Array.isArray(fundsResult.funds) ? fundsResult.funds : []);
      setUpiInfo(fundsResult.upi || null);
      setMyContributions(Array.isArray(contributionList) ? contributionList : []);
      setPrivacySettings(nextPrivacy);
    } catch (err) {
      setGuestDataError(
        err instanceof Error ? err.message : 'Unable to load wedding data right now.',
      );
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
    if (!weddingSummary || joining || joiningSampleGuest) return;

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
      setActiveSection(requestedTab || 'home');
    } catch (err) {
      setJoinError(getFriendlyErrorMessage(err, 'Could not complete your wedding check-in.'));
    } finally {
      setJoining(false);
    }
  };

  const handleContinueAsSampleGuest = async () => {
    if (!weddingSummary || !isDemoWeddingId(weddingSummary.weddingId) || joining || joiningSampleGuest) {
      return;
    }
    setJoiningSampleGuest(true);
    setJoinError(null);
    try {
      await signInAsDemoSampleGuest();
      const existing = await getExistingGuestRegistration(
        weddingSummary.weddingId,
        DEMO_SAMPLE_GUEST_UID,
      ).catch(() => null);
      setJoinedGuest(
        existing || {
          guestId: DEMO_SAMPLE_GUEST_UID,
          weddingId: DEMO_WEDDING_ID,
          guestName: DEMO_SAMPLE_GUEST_NAME,
          anonymousUid: DEMO_SAMPLE_GUEST_UID,
          relationshipLabel: 'College friend',
          village: 'Pune',
          isDemo: true,
        },
      );
      setAlreadyJoined(true);
      setActiveSection(requestedTab || 'wishlist');
    } catch (err) {
      setJoinError(
        getFriendlyErrorMessage(
          err,
          'Could not sign in as Neha Kulkarni right now. You can still continue with your own name.',
        ),
      );
    } finally {
      setJoiningSampleGuest(false);
    }
  };

  const handleSwitchDemoPersona = async () => {
    setJoinError(null);
    setJoinedGuest(null);
    setAlreadyJoined(false);
    try {
      await signOut();
    } catch {
      // Non-fatal
    }
  };

  const handleOpenDemoCoupleDashboard = async () => {
    if (switchingToCouple) return;
    setSwitchingToCouple(true);
    setGuestDataError(null);
    try {
      await signInAsDemoCouple();
      navigate('/dashboard');
    } catch (err) {
      setGuestDataError(
        err instanceof Error ? err.message : 'Could not open the demo couple dashboard.',
      );
    } finally {
      setSwitchingToCouple(false);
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

          <div className="mt-6 pt-5 border-t border-[#ECE3D8] text-center">
            <p className="text-xs text-[#6E635C] mb-2.5">
              Exploring WedWish? Try the built-in sample wedding right away.
            </p>
            <button
              type="button"
              onClick={() => navigate(`/join/${DEMO_WEDDING_ID}`)}
              className="w-full min-h-[44px] px-4 rounded-xl border border-[#DFC7A2] bg-[#FBF4E7] text-sm font-medium text-[#221E1C] hover:bg-[#F5E9D3] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#9A784C]" />
              <span>Try the demo wedding ({DEMO_WEDDING_ID})</span>
            </button>
          </div>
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
  const isDemoWedding = isDemoWeddingId(weddingSummary!.weddingId);

  // Mode 2: Joined Guest Wedding Hub
  if (joinedGuest) {
    const safePublicGifts = Array.isArray(publicGifts) ? publicGifts : [];
    const safeReservations = Array.isArray(myReservations) ? myReservations : [];
    const safeSuggestions = Array.isArray(mySuggestions) ? mySuggestions : [];
    const safeFunds = Array.isArray(dreamFunds) ? dreamFunds : [];
    const safeContributions = Array.isArray(myContributions) ? myContributions : [];

    const activePlannedCount =
      safeReservations.filter((r) => r.status === 'PLANNED_WITH_LOVE').length +
      safeSuggestions.filter((s) => s.status === 'PLANNED_WITH_LOVE').length;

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
        label: 'My Gift Plans',
        icon: BookmarkCheck,
        count: activePlannedCount,
      },
      { id: 'suggest', label: 'Suggest a Gift', icon: Lightbulb },
      { id: 'shagun', label: 'Send Shagun', icon: Coins, count: safeFunds.length },
      {
        id: 'contributions',
        label: 'My Contributions',
        icon: HeartHandshake,
        count: safeContributions.length,
      },
      { id: 'groupGifts', label: 'Group Gifts', icon: UsersRound },
      { id: 'familyInsights', label: 'Family Insights', icon: Sparkles },
      { id: 'privacy', label: 'My Privacy', icon: ShieldCheck },
    ];

    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-8 sm:py-12 px-5 sm:px-8">
        <div className="max-w-5xl mx-auto">
          {isDemoWedding && (
            <div className="mb-5">
              <DemoDataBanner
                roleLabel={
                  isDemoGuest
                    ? `Sample Guest Persona (${DEMO_SAMPLE_GUEST_NAME})`
                    : `Demo Guest (${joinedGuest.guestName})`
                }
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSwitchDemoPersona()}
                      className="min-h-[36px] px-3 rounded-lg border border-[#D4BC96] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F5ECE0] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Switch Persona
                    </button>
                    <button
                      type="button"
                      disabled={switchingToCouple}
                      onClick={() => void handleOpenDemoCoupleDashboard()}
                      className="min-h-[36px] px-3 rounded-lg bg-[#221E1C] text-[#FAF7F2] text-xs font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {switchingToCouple ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LayoutDashboard className="w-3.5 h-3.5" />
                      )}
                      <span>Couple Dashboard (Demo)</span>
                    </button>
                  </>
                }
              />
            </div>
          )}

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
              {weddingSummary!.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#9A784C]" />
                    {weddingSummary!.location}
                  </span>
                </>
              )}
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

          {isDemoWedding && activeSection === 'wishlist' && showDuplicateTip && (
            <div className="mt-5 rounded-xl border border-[#DFC7A2] bg-[#FBF6EC] px-4 py-3 text-xs sm:text-sm text-[#3B2E1E] flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#9A784C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#221E1C]">
                    Judge&apos;s Tour Tip: Test the AI Duplicate Gift Warning
                  </p>
                  <p className="mt-0.5 text-[#5F5243] leading-relaxed">
                    Notice that <span className="font-medium">&ldquo;Mixer Grinder (750W 3-Jar)&rdquo;</span>{' '}
                    is already reserved. Click{' '}
                    <span className="font-medium">Reserve This Gift</span> on{' '}
                    <span className="font-medium">&ldquo;Mixer&rdquo;</span> below to see Gemini
                    flag the near-duplicate conflict before confirming.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss tip"
                onClick={() => {
                  setShowDuplicateTip(false);
                  const next = new URLSearchParams(searchParams);
                  next.delete('tour');
                  setSearchParams(next, { replace: true });
                }}
                className="text-[#7B6B5A] hover:text-[#221E1C] p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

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
                      Reserve an available gift immediately as &ldquo;Planned with love&rdquo;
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
                      Bless the couple&apos;s Dream Funds via UPI and download your receipt
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('reservations')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <BookmarkCheck className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">My Gift Plans</p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      {activePlannedCount === 0
                        ? 'View, edit, or cancel gifts you plan'
                        : `${activePlannedCount} gift plan${activePlannedCount === 1 ? '' : 's'} planned with love`}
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
                        ? 'Track payment status and download receipts'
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
                      Plan a thoughtful custom gift outside the wishlist
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('groupGifts')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <UsersRound className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">
                      Group Gifts &amp; Invitations
                    </p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Join invites, manage your private commitments, and track approvals
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('familyInsights')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">
                      My Family Gifting Insights
                    </p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Review your own blessings and Shagun etiquette guidance privately
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('privacy')}
                    className="p-5 rounded-2xl border border-[#E6DDD3] bg-[#FAF7F2]/70 hover:bg-[#F5EFE7] transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-5 h-5 text-[#9A784C] mb-3" />
                    <p className="text-sm font-semibold text-[#221E1C]">
                      My Contribution Privacy
                    </p>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      Check collective progress and ask the Privacy Guardian anytime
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
                reservations={safeReservations}
                suggestions={safeSuggestions}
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
                onCreated={refreshGuestHubData}
                onGoToPlans={() => setActiveSection('reservations')}
              />
            )}

            {activeSection === 'shagun' && (
              <GuestShagunSection
                weddingId={weddingSummary!.weddingId}
                guestName={joinedGuest.guestName}
                funds={safeFunds}
                upi={upiInfo}
                privacySettings={privacySettings}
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

            {activeSection === 'groupGifts' && (
              <GroupGiftCoordinatorPanel
                weddingId={weddingSummary!.weddingId}
                mode="guest"
                publicBaseUrl={publicBaseUrl}
                funds={safeFunds}
                upi={upiInfo}
                guestDisplayName={joinedGuest.guestName}
                onRefreshParent={refreshGuestHubData}
              />
            )}

            {activeSection === 'familyInsights' && (
              <GuestFamilyInsightsSection
                weddingId={weddingSummary!.weddingId}
                onGoToShagun={() => setActiveSection('shagun')}
                onGoToGroupGifts={() => setActiveSection('groupGifts')}
              />
            )}

            {activeSection === 'privacy' && (
              <GuestPrivacySection
                weddingId={weddingSummary!.weddingId}
                myContributions={safeContributions}
                privacySettings={privacySettings}
                onNavigateSection={(sec) => setActiveSection(sec)}
              />
            )}
          </div>
        </div>
      </div>
    );
  }

  // Mode 3: Couple Welcome Card + Guest Check-In (with Demo Persona Options for WW-DEMO-2027)
  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-10 sm:py-16">
      <div className="max-w-lg w-full space-y-4">
        {isDemoWedding && <DemoDataBanner compact roleLabel="Guest Entry" />}

        <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-9">
          {/* Wedding Invitation Header */}
          <div className="text-center pb-6 border-b border-[#ECE3D8]">
            <p className="text-xs tracking-[0.18em] text-[#9A784C] uppercase mb-2.5">
              You&apos;re Invited to Celebrate
            </p>
            <h1 className="font-display text-4xl sm:text-[2.65rem] font-semibold text-[#221E1C] leading-[1.1] text-balance">
              {weddingSummary!.partner1Name}
              <span className="mx-2 italic font-normal text-[#B08389]">&amp;</span>
              {weddingSummary!.partner2Name}
            </h1>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-[#5E544E]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#9A784C]" />
                <span>{formatWeddingDate(weddingSummary!.weddingDate)}</span>
              </span>
              {weddingSummary!.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#9A784C]" />
                    <span>{weddingSummary!.location}</span>
                  </span>
                </>
              )}
            </div>
            <p className="mt-2 text-xs font-mono-code text-[#8C7E75]">
              Wedding ID: {weddingSummary!.weddingId}
            </p>
          </div>

          {joinError && (
            <div
              role="alert"
              className="mt-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{joinError}</span>
            </div>
          )}

          {/* Option 1: Continue with my name (Anonymous Auth) */}
          <form onSubmit={handleGuestJoinSubmit} className="pt-6 space-y-4">
            {isCoupleUser && !isDemoCouple && (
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

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="guestNameInput"
                  className="block text-sm font-medium text-[#2F2926]"
                >
                  {isDemoWedding ? 'Option 1: Continue with my name' : 'Your Name'}
                </label>
                {isDemoWedding && (
                  <span className="text-[11px] text-[#8C7E75]">Fresh anonymous guest</span>
                )}
              </div>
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
                {isDemoWedding
                  ? 'Creates your own separate guest session in WW-DEMO-2027—no email or login required.'
                  : 'No email, password, or Google login needed.'}
              </p>
            </div>

            <button
              type="submit"
              disabled={joining || joiningSampleGuest}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {joining ? (
                <>
                  <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                  <span>Joining celebration…</span>
                </>
              ) : (
                <span>{isDemoWedding ? 'Continue with my name' : 'Join Wedding Celebration'}</span>
              )}
            </button>
          </form>

          {/* Option 2: Pre-Populated Sample Guest Persona (WW-DEMO-2027 Only) */}
          {isDemoWedding && (
            <div className="mt-6 pt-6 border-t border-[#ECE3D8]">
              <div className="rounded-xl border border-[#DFC7A2] bg-[#FBF6EC] p-4 sm:p-5">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="w-5 h-5 text-[#9A784C] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#221E1C]">
                      Option 2: Continue as a sample guest ({DEMO_SAMPLE_GUEST_NAME})
                    </p>
                    <p className="mt-1 text-xs text-[#5F5243] leading-relaxed">
                      Step straight into an existing guest view with pre-populated{' '}
                      <span className="font-medium">My Contributions</span> (including downloadable
                      PDF receipt), <span className="font-medium">My Gift Plans</span>,{' '}
                      <span className="font-medium">My Group Gifts</span>,{' '}
                      <span className="font-medium">My Commitments</span>, and{' '}
                      <span className="font-medium">My Approval Status</span>—strictly isolated
                      from other guests&apos; private records.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={joining || joiningSampleGuest}
                  onClick={() => void handleContinueAsSampleGuest()}
                  className="mt-4 w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#9A784C] text-[#FFFDFA] text-sm font-medium hover:bg-[#84653E] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {joiningSampleGuest ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing in as {DEMO_SAMPLE_GUEST_NAME}…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Continue as a sample guest ({DEMO_SAMPLE_GUEST_NAME})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
