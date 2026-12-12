import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  BookOpen,
  Calendar,
  Check,
  Coins,
  Copy,
  ExternalLink,
  FileText,
  Gift,
  HeartHandshake,
  LayoutGrid,
  Lightbulb,
  Loader2,
  MapPin,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DemoDataBanner } from '../components/DemoDataBanner';
import { ChandloBookTab } from '../components/chandlo/ChandloBookTab';
import { DreamFundsTab } from '../components/dashboard/DreamFundsTab';
import { FamilyInsightsTab } from '../components/dashboard/FamilyInsightsTab';
import { GuestsTab } from '../components/dashboard/GuestsTab';
import { PrivacyGuardianTab } from '../components/dashboard/PrivacyGuardianTab';
import { ReportsTab } from '../components/dashboard/ReportsTab';
import { ReservationsTab } from '../components/dashboard/ReservationsTab';
import { SettingsTab } from '../components/dashboard/SettingsTab';
import { ShagunManagementTab } from '../components/dashboard/ShagunManagementTab';
import { SuggestionsTab } from '../components/dashboard/SuggestionsTab';
import { UnifiedOverviewTab } from '../components/dashboard/UnifiedOverviewTab';
import { WishlistTab } from '../components/dashboard/WishlistTab';
import { GroupGiftCoordinatorPanel } from '../components/groupGifts/GroupGiftCoordinatorPanel';
import {
  fetchCoupleContributions,
  fetchCoupleGifts,
  fetchCoupleReservations,
  fetchCoupleSuggestions,
  fetchDreamFunds,
  fetchUnifiedCoupleDashboard,
  resetDemoWeddingData,
  updateWeddingUpiOnServer,
} from '../lib/api';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  buildGuestJoinUrl,
  buildPartnerInviteUrl,
  getInitialBaseUrl,
  resolvePublicBaseUrl,
} from '../lib/url';
import {
  createPartnerInvitation,
  getWeddingInvitationsForCreator,
  revokePartnerInvitation,
} from '../services/invitationService';
import {
  getUserWeddings,
  getWeddingById,
  subscribeToWedding,
  subscribeToWeddingGuests,
} from '../services/weddingService';
import {
  DEMO_WEDDING_ID,
  formatInrPrice,
  formatWeddingDate,
  isDemoWeddingId,
  type CoupleContributionView,
  type CoupleReservationView,
  type CoupleSuggestionView,
  type DreamFund,
  type GuestRecord,
  type PartnerInvitation,
  type UnifiedDashboardData,
  type Wedding,
  type WeddingUpiPublicInfo,
  type WishlistGift,
} from '../types/wedwish';

type DashboardTab =
  | 'overview'
  | 'guests'
  | 'wishlist'
  | 'reservations'
  | 'suggestions'
  | 'dreamFunds'
  | 'shagun'
  | 'chandlo'
  | 'familyInsights'
  | 'privacyGuardian'
  | 'groupGifts'
  | 'reports'
  | 'settings';

export function DashboardPage() {
  const { user, authReady, isDemoCouple } = useAuth();

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [loading, setLoading] = useState(true);
  const [wedding, setWedding] = useState<Wedding | null>(null);
  const [guests, setGuests] = useState<GuestRecord[]>([]);
  const [invitations, setInvitations] = useState<PartnerInvitation[]>([]);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(getInitialBaseUrl());

  // Phase 2 & 4 state
  const [gifts, setGifts] = useState<WishlistGift[]>([]);
  const [reservations, setReservations] = useState<CoupleReservationView[]>([]);
  const [suggestions, setSuggestions] = useState<CoupleSuggestionView[]>([]);
  const [funds, setFunds] = useState<DreamFund[]>([]);
  const [upiInfo, setUpiInfo] = useState<WeddingUpiPublicInfo | null>(null);
  const [contributions, setContributions] = useState<CoupleContributionView[]>([]);
  const [unifiedDashboard, setUnifiedDashboard] = useState<UnifiedDashboardData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiMessage, setUpiMessage] = useState<string | null>(null);

  // Built-in Demo Wedding Reset state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    void resolvePublicBaseUrl().then((resolved) => {
      if (resolved) setPublicBaseUrl(resolved);
    });
  }, []);

  // Load initial primary wedding for the signed-in couple member (or WW-DEMO-2027 for demo couple).
  useEffect(() => {
    if (!authReady || !user || user.isAnonymous) return;
    let active = true;
    setLoading(true);
    setError(null);

    const loadPrimary = isDemoCouple
      ? getWeddingById(DEMO_WEDDING_ID).then((demoDoc) => (demoDoc ? [demoDoc] : []))
      : getUserWeddings(user.uid);

    loadPrimary
      .then((list) => {
        if (!active) return;
        const primary = list.find((w) => w.status === 'active') || list[0] || null;
        setWedding(primary);
        setUpiDraft(primary?.upiId || '');
      })
      .catch((err) => {
        if (!active) return;
        setError(getFriendlyErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, user, isDemoCouple]);

  // Live subscription to wedding details & guests once weddingId is known.
  const weddingId = wedding?.weddingId;
  const weddingCreatorUid = wedding?.createdBy;
  useEffect(() => {
    if (!authReady || !user || !weddingId) return;

    const unsubWedding = subscribeToWedding(
      weddingId,
      (updated) => {
        if (updated) {
          setWedding(updated);
        }
      },
      (err) => {
        setError(getFriendlyErrorMessage(err));
      },
    );

    const unsubGuests = subscribeToWeddingGuests(
      weddingId,
      (nextGuests) => {
        setGuests(nextGuests);
      },
      (err) => {
        setError(getFriendlyErrorMessage(err));
      },
    );

    return () => {
      unsubWedding();
      unsubGuests();
    };
  }, [authReady, user, weddingId]);

  // Load Phase 2 & Phase 4 data from authoritative server endpoints.
  const refreshAllServerData = useCallback(async () => {
    if (!weddingId || !user || user.isAnonymous) return;
    setDataLoading(true);
    setDataError(null);
    try {
      const [
        nextGifts,
        nextReservations,
        nextSuggestions,
        nextFundsRes,
        nextContributions,
        nextDashboard,
      ] = await Promise.all([
        fetchCoupleGifts(weddingId),
        fetchCoupleReservations(weddingId),
        fetchCoupleSuggestions(weddingId),
        fetchDreamFunds(weddingId),
        fetchCoupleContributions(weddingId, { status: 'ALL', sort: 'newest' }),
        fetchUnifiedCoupleDashboard(weddingId),
      ]);
      setGifts(Array.isArray(nextGifts) ? nextGifts : []);
      setReservations(Array.isArray(nextReservations) ? nextReservations : []);
      setSuggestions(Array.isArray(nextSuggestions) ? nextSuggestions : []);
      setFunds(Array.isArray(nextFundsRes.funds) ? nextFundsRes.funds : []);
      setUpiInfo(nextFundsRes.upi || null);
      setContributions(Array.isArray(nextContributions) ? nextContributions : []);
      setUnifiedDashboard(nextDashboard);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load wedding dashboard data.');
    } finally {
      setDataLoading(false);
    }
  }, [weddingId, user]);

  useEffect(() => {
    if (!authReady || !user || user.isAnonymous || !weddingId) return;
    void refreshAllServerData();
  }, [authReady, user, weddingId, refreshAllServerData]);

  // Load creator's partner invitations (real Google couple accounts only; demo couple is already paired).
  useEffect(() => {
    if (!authReady || !user || !weddingId || weddingCreatorUid !== user.uid || isDemoCouple) {
      setInvitations([]);
      return;
    }

    let active = true;
    getWeddingInvitationsForCreator(weddingId, user.uid)
      .then((items) => {
        if (active) setInvitations(items);
      })
      .catch((err) => {
        if (active) setError(getFriendlyErrorMessage(err));
      });

    return () => {
      active = false;
    };
  }, [authReady, user, weddingId, weddingCreatorUid, isDemoCouple]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2200);
    } catch {
      setError('Unable to copy automatically. Please copy the link manually.');
    }
  };

  const activePendingInvite =
    invitations.find(
      (inv) => inv.status === 'pending' && inv.expiresAt.toMillis() > Date.now(),
    ) || null;

  const handleGeneratePartnerInvite = async () => {
    if (!wedding || !user || inviteBusy) return;
    setInviteBusy(true);
    setError(null);
    try {
      if (activePendingInvite) {
        await revokePartnerInvitation(activePendingInvite.token);
      }
      const created = await createPartnerInvitation(wedding, user);
      setInvitations((prev) => [
        created,
        ...prev.map((inv) =>
          inv.token === activePendingInvite?.token ? { ...inv, status: 'revoked' as const } : inv,
        ),
      ]);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to create partner invitation link.'));
    } finally {
      setInviteBusy(false);
    }
  };

  const handleQuickSaveUpi = async (event: FormEvent) => {
    event.preventDefault();
    if (!wedding || upiSaving) return;
    setUpiSaving(true);
    setUpiMessage(null);
    setError(null);
    try {
      const updated = await updateWeddingUpiOnServer(wedding.weddingId, {
        upiId: upiDraft.trim(),
      });
      setUpiInfo(updated);
      setEditingUpi(false);
      setUpiMessage('UPI ID updated.');
      window.setTimeout(() => setUpiMessage(null), 2600);
      await refreshAllServerData();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setUpiSaving(false);
    }
  };

  const handleConfirmDemoReset = async () => {
    if (!isDemoCouple || !wedding || !isDemoWeddingId(wedding.weddingId) || resetBusy) return;
    setResetBusy(true);
    setError(null);
    setResetNotice(null);
    try {
      const result = await resetDemoWeddingData();
      setShowResetModal(false);
      setResetNotice(
        result.message || 'Demo wedding WW-DEMO-2027 has been restored to its original seeded state.',
      );
      await refreshAllServerData();
      window.setTimeout(() => setResetNotice(null), 6000);
    } catch (err) {
      setShowResetModal(false);
      setError(
        err instanceof Error ? err.message : 'Unable to reset the demo dataset right now.',
      );
    } finally {
      setResetBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Opening your wedding dashboard…</p>
        </div>
      </div>
    );
  }

  if (!wedding) {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-14">
        <div className="max-w-lg w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 sm:p-10 text-center">
          <p className="text-xs font-medium text-[#9A784C] mb-2">Welcome to WedWish</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C]">
            Create your digital wedding space
          </h1>
          <p className="mt-3 text-sm text-[#5E544E] leading-relaxed">
            You haven&apos;t set up a wedding profile yet. Add your names and wedding date to
            generate your shareable QR code, wedding wishlist, Dream Funds, read-only Chandlo Book,
            and partner invitation link.
          </p>
          <div className="mt-7">
            <Link
              to="/create"
              className="w-full min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors"
            >
              Create Wedding Space
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isCreator = user?.uid === wedding.createdBy;
  const partnerConnected = wedding.memberIds.length >= 2;
  const guestJoinUrl = buildGuestJoinUrl(publicBaseUrl, wedding.weddingId);
  const partnerInviteUrl = activePendingInvite
    ? buildPartnerInviteUrl(publicBaseUrl, activePendingInvite.token)
    : '';

  const safeGifts = Array.isArray(gifts) ? gifts : [];
  const safeSuggestions = Array.isArray(suggestions) ? suggestions : [];
  const safeReservations = Array.isArray(reservations) ? reservations : [];
  const safeFunds = Array.isArray(funds) ? funds : [];
  const safeContributions = Array.isArray(contributions) ? contributions : [];

  const plannedSuggestionsCount = safeSuggestions.filter(
    (s) => s.status === 'PLANNED_WITH_LOVE',
  ).length;
  const plannedReservationsCount = safeReservations.filter(
    (r) => r.status === 'PLANNED_WITH_LOVE',
  ).length;
  const awaitingShagunCount = safeContributions.filter(
    (c) => c.status === 'AWAITING_PAYMENT_CHECK',
  ).length;
  const confirmedShagunTotal =
    unifiedDashboard?.shagun.totalConfirmedAmount ??
    safeFunds.reduce((sum, f) => sum + f.confirmedTotal, 0);

  const tabs: Array<{
    id: DashboardTab;
    label: string;
    icon: typeof LayoutGrid;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'guests', label: 'Guests', icon: Users, count: guests.length },
    { id: 'wishlist', label: 'Wishlist', icon: Gift, count: safeGifts.length },
    {
      id: 'reservations',
      label: 'Reservations',
      icon: BookmarkCheck,
      count: plannedReservationsCount,
    },
    {
      id: 'suggestions',
      label: 'Guest Gift Plans',
      icon: Lightbulb,
      count: plannedSuggestionsCount,
    },
    { id: 'dreamFunds', label: 'Dream Funds', icon: Coins, count: safeFunds.length },
    {
      id: 'shagun',
      label: 'Shagun Management',
      icon: HeartHandshake,
      count: awaitingShagunCount,
    },
    { id: 'chandlo', label: 'Chandlo Book', icon: BookOpen },
    { id: 'familyInsights', label: 'Family Insights', icon: Sparkles },
    { id: 'groupGifts', label: 'Group Gifts', icon: UsersRound },
    { id: 'privacyGuardian', label: 'Privacy Guardian', icon: ShieldCheck },
    { id: 'reports', label: 'Reports', icon: FileText },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const isDemoWedding = isDemoWeddingId(wedding.weddingId);

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-8 sm:py-12 px-5 sm:px-8">
      <div className="max-w-6xl mx-auto">
        {isDemoWedding && (
          <div className="mb-5">
            <DemoDataBanner
              roleLabel="Couple Dashboard (Demo)"
              actions={
                isDemoCouple ? (
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setShowResetModal(true)}
                    className="min-h-[36px] px-3.5 rounded-lg border border-[#D4BC96] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F5ECE0] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#9A784C]" />
                    <span>Reset demo data</span>
                  </button>
                ) : undefined
              }
            />
          </div>
        )}

        {resetNotice && (
          <div
            role="status"
            className="mb-5 p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center justify-between gap-3"
          >
            <span>{resetNotice}</span>
            <button
              type="button"
              onClick={() => setResetNotice(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Wedding Hero Header */}
        <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-9">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#9A784C] mb-2">
                {isDemoWedding ? 'Unified Couple Dashboard · Interactive Demo' : 'Unified Couple Dashboard'}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#221E1C] leading-[1.08]">
                {wedding.partner1Name} &amp; {wedding.partner2Name}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#5E544E]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#9A784C]" />
                  {formatWeddingDate(wedding.weddingDate)}
                </span>
                {wedding.location && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#9A784C]" />
                      {wedding.location}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  Wedding ID:{' '}
                  <span className="font-mono-code text-[#221E1C] font-medium">
                    {wedding.weddingId}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Code:{' '}
                  <span className="font-mono-code text-[#221E1C] font-medium">
                    {wedding.invitationCode}
                  </span>
                </span>
              </div>
              {Array.isArray(wedding.ceremonies) && wedding.ceremonies.length > 0 && (
                <p className="mt-2 text-xs text-[#7A6E66]">
                  Ceremonies: {wedding.ceremonies.join(' · ')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleCopy('guest-link-top', guestJoinUrl)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'guest-link-top' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Guest Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Invitation Link</span>
                  </>
                )}
              </button>
              <Link
                to={`/join/${encodeURIComponent(wedding.weddingId)}`}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] text-sm font-medium hover:bg-[#F2EAE0] transition-colors whitespace-nowrap"
              >
                <span>Open Guest View</span>
                <ExternalLink className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Summary Metrics Strip */}
          <div className="mt-7 pt-6 border-t border-[#ECE3D8] grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-[#7A6E66]">Confirmed Shagun</p>
              <p className="mt-1 text-2xl font-semibold text-[#2F6B48] tabular-nums">
                {formatInrPrice(confirmedShagunTotal)}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66] tabular-nums">
                {awaitingShagunCount} awaiting check
              </p>
            </div>

            <div>
              <p className="text-xs text-[#7A6E66]">Guests Joined</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {guests.length}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66]">
                {partnerConnected ? 'Both partners active' : 'Awaiting partner invite'}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#7A6E66]">Wishlist Gifts</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {safeGifts.length}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66] tabular-nums">
                {plannedReservationsCount} planned · {plannedSuggestionsCount} guest-planned
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#7A6E66]">Receiving UPI ID</p>
                {!editingUpi && (
                  <button
                    type="button"
                    onClick={() => {
                      setUpiDraft(wedding.upiId || '');
                      setEditingUpi(true);
                    }}
                    className="text-xs font-medium text-[#9A784C] hover:text-[#221E1C] cursor-pointer"
                  >
                    {wedding.upiId ? 'Edit' : 'Add'}
                  </button>
                )}
              </div>

              {editingUpi ? (
                <form onSubmit={handleQuickSaveUpi} className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    value={upiDraft}
                    onChange={(e) => setUpiDraft(e.target.value)}
                    placeholder="name@okhdfcbank"
                    maxLength={100}
                    className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DDD1C4] text-xs font-mono-code focus:outline-none focus:border-[#9A784C]"
                  />
                  <button
                    type="submit"
                    disabled={upiSaving}
                    className="min-h-[36px] px-3 rounded-lg bg-[#221E1C] text-[#FAF7F2] text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {upiSaving ? '…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUpi(false)}
                    className="min-h-[36px] px-2 text-xs text-[#7A6E66] hover:text-[#221E1C] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <p className="mt-1 text-sm font-mono-code text-[#221E1C] truncate">
                    {wedding.upiId || 'Not configured'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#7A6E66] truncate">
                    {upiMessage ||
                      wedding.receivingName ||
                      (wedding.upiId ? 'Ready for Shagun UPI' : 'Required for Shagun')}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Couple dashboard sections"
          className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#E6DDD3]"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#221E1C] text-[#221E1C] bg-[#FFFDFA]'
                    : 'border-transparent text-[#6E635C] hover:text-[#221E1C] hover:bg-[#FFFDFA]/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-[#EFE7DD] text-[#221E1C] tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {(error || dataError) && (
          <div
            role="alert"
            className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error || dataError}</span>
          </div>
        )}

        {/* Active Tab Content */}
        <div className="mt-7">
          {activeTab === 'overview' && (
            <UnifiedOverviewTab
              wedding={wedding}
              dashboard={unifiedDashboard}
              guests={guests}
              funds={safeFunds}
              guestJoinUrl={guestJoinUrl}
              partnerInviteUrl={partnerInviteUrl}
              activePendingInvite={activePendingInvite}
              isCreator={isCreator}
              partnerConnected={partnerConnected}
              inviteBusy={inviteBusy}
              copiedKey={copiedKey}
              onCopy={(key, val) => void handleCopy(key, val)}
              onGeneratePartnerInvite={() => void handleGeneratePartnerInvite()}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'guests' && (
            <GuestsTab
              guests={guests}
              joinedLast7Days={unifiedDashboard?.guests.joinedLast7Days ?? 0}
              guestJoinUrl={guestJoinUrl}
              onCopyGuestUrl={() => void handleCopy('guest-link-tab', guestJoinUrl)}
              copied={copiedKey === 'guest-link-tab'}
            />
          )}

          {activeTab === 'wishlist' && (
            <WishlistTab
              weddingId={wedding.weddingId}
              gifts={safeGifts}
              loading={dataLoading}
              onRefresh={refreshAllServerData}
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsTab
              weddingId={wedding.weddingId}
              reservations={safeReservations}
              loading={dataLoading}
              onRefresh={refreshAllServerData}
            />
          )}

          {activeTab === 'suggestions' && (
            <SuggestionsTab
              weddingId={wedding.weddingId}
              suggestions={safeSuggestions}
              loading={dataLoading}
              onRefresh={refreshAllServerData}
            />
          )}

          {activeTab === 'dreamFunds' && (
            <DreamFundsTab
              weddingId={wedding.weddingId}
              funds={safeFunds}
              upi={upiInfo}
              loading={dataLoading}
              onRefresh={refreshAllServerData}
              onNavigateToSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'shagun' && (
            <ShagunManagementTab
              weddingId={wedding.weddingId}
              contributions={safeContributions}
              loading={dataLoading}
              onRefresh={refreshAllServerData}
            />
          )}

          {activeTab === 'chandlo' && <ChandloBookTab weddingId={wedding.weddingId} />}

          {activeTab === 'familyInsights' && (
            <FamilyInsightsTab weddingId={wedding.weddingId} />
          )}

          {activeTab === 'groupGifts' && (
            <GroupGiftCoordinatorPanel
              weddingId={wedding.weddingId}
              mode="couple"
              publicBaseUrl={publicBaseUrl}
              funds={safeFunds}
              upi={upiInfo}
              onRefreshParent={refreshAllServerData}
            />
          )}

          {activeTab === 'privacyGuardian' && (
            <PrivacyGuardianTab
              weddingId={wedding.weddingId}
              onOpenSettings={() => setActiveTab('settings')}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'reports' && <ReportsTab weddingId={wedding.weddingId} />}

          {activeTab === 'settings' && (
            <SettingsTab
              wedding={wedding}
              onSettingsUpdated={(hideReservedGifts) => {
                setWedding((prev) =>
                  prev ? { ...prev, settings: { hideReservedGifts } } : prev,
                );
              }}
              onUpiUpdated={(updatedUpi) => {
                setUpiInfo(updatedUpi);
                setWedding((prev) =>
                  prev
                    ? {
                        ...prev,
                        upiId: updatedUpi.upiId,
                        receivingName: updatedUpi.receivingName,
                      }
                    : prev,
                );
                void refreshAllServerData();
              }}
            />
          )}
        </div>
      </div>

      {/* Protected Demo Reset Confirmation Dialog */}
      {showResetModal && isDemoWedding && isDemoCouple && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-reset-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#221E1C]/50 backdrop-blur-xs px-5"
        >
          <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-7 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FBF4E7] border border-[#DFC7A2] flex items-center justify-center text-[#9A784C] shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h2
                  id="demo-reset-modal-title"
                  className="font-display text-xl font-semibold text-[#221E1C]"
                >
                  Reset demo data?
                </h2>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  This restores <span className="font-mono-code font-medium">{DEMO_WEDDING_ID}</span>{' '}
                  (Ananya Desai &amp; Karan Joshi) to its original seeded state: 25 fictional
                  guests, 12 ceremony gifts, 33 Shagun records, 2 Dream Funds, Chandlo history, and
                  3 Group Gifts.
                </p>
                <p className="mt-2 text-xs text-[#7A6E66]">
                  Only demo records tagged for {DEMO_WEDDING_ID} are affected. Non-demo weddings are
                  never modified.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setShowResetModal(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => void handleConfirmDemoReset()}
                className="min-h-[42px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {resetBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Restoring demo…</span>
                  </>
                ) : (
                  <span>Confirm Reset</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
