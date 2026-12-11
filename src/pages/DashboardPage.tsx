import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkCheck,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Gift,
  LayoutGrid,
  Lightbulb,
  Link2,
  RefreshCw,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { WeddingQRCode } from '../components/WeddingQRCode';
import { ReservationsTab } from '../components/dashboard/ReservationsTab';
import { SettingsTab } from '../components/dashboard/SettingsTab';
import { SuggestionsTab } from '../components/dashboard/SuggestionsTab';
import { WishlistTab } from '../components/dashboard/WishlistTab';
import {
  fetchCoupleGifts,
  fetchCoupleReservations,
  fetchCoupleSuggestions,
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
  subscribeToWedding,
  subscribeToWeddingGuests,
  updateWeddingUpiId,
} from '../services/weddingService';
import {
  formatWeddingDate,
  type CoupleReservationView,
  type CoupleSuggestionView,
  type GuestRecord,
  type PartnerInvitation,
  type Wedding,
  type WishlistGift,
} from '../types/wedwish';

type DashboardTab = 'overview' | 'wishlist' | 'suggestions' | 'reservations' | 'settings';

export function DashboardPage() {
  const { user, authReady } = useAuth();

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [loading, setLoading] = useState(true);
  const [wedding, setWedding] = useState<Wedding | null>(null);
  const [guests, setGuests] = useState<GuestRecord[]>([]);
  const [invitations, setInvitations] = useState<PartnerInvitation[]>([]);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(getInitialBaseUrl());

  // Phase 2 state
  const [gifts, setGifts] = useState<WishlistGift[]>([]);
  const [reservations, setReservations] = useState<CoupleReservationView[]>([]);
  const [suggestions, setSuggestions] = useState<CoupleSuggestionView[]>([]);
  const [phase2Loading, setPhase2Loading] = useState(false);
  const [phase2Error, setPhase2Error] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiMessage, setUpiMessage] = useState<string | null>(null);

  useEffect(() => {
    void resolvePublicBaseUrl().then((resolved) => {
      if (resolved) setPublicBaseUrl(resolved);
    });
  }, []);

  // Load initial primary wedding for the signed-in couple member.
  useEffect(() => {
    if (!authReady || !user || user.isAnonymous) return;
    let active = true;
    setLoading(true);
    setError(null);

    getUserWeddings(user.uid)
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
  }, [authReady, user]);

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

  // Load Phase 2 wishlist, reservations, and guest suggestions from secure server endpoints.
  const refreshPhase2Data = useCallback(async () => {
    if (!weddingId || !user || user.isAnonymous) return;
    setPhase2Loading(true);
    setPhase2Error(null);
    try {
      const [nextGifts, nextReservations, nextSuggestions] = await Promise.all([
        fetchCoupleGifts(weddingId),
        fetchCoupleReservations(weddingId),
        fetchCoupleSuggestions(weddingId),
      ]);
      setGifts(Array.isArray(nextGifts) ? nextGifts : []);
      setReservations(Array.isArray(nextReservations) ? nextReservations : []);
      setSuggestions(Array.isArray(nextSuggestions) ? nextSuggestions : []);
    } catch (err) {
      setPhase2Error(err instanceof Error ? err.message : 'Unable to load wishlist data.');
    } finally {
      setPhase2Loading(false);
    }
  }, [weddingId, user]);

  useEffect(() => {
    if (!authReady || !user || user.isAnonymous || !weddingId) return;
    void refreshPhase2Data();
  }, [authReady, user, weddingId, refreshPhase2Data]);

  // Load creator's partner invitations.
  useEffect(() => {
    if (!authReady || !user || !weddingId || weddingCreatorUid !== user.uid) {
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
  }, [authReady, user, weddingId, weddingCreatorUid]);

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

  const handleSaveUpi = async (event: FormEvent) => {
    event.preventDefault();
    if (!wedding || upiSaving) return;
    setUpiSaving(true);
    setUpiMessage(null);
    setError(null);
    try {
      await updateWeddingUpiId(wedding.weddingId, upiDraft);
      setEditingUpi(false);
      setUpiMessage('UPI ID updated.');
      window.setTimeout(() => setUpiMessage(null), 2600);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setUpiSaving(false);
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
            generate your shareable QR code, wedding wishlist, and partner invitation link.
          </p>
          <Link
            to="/create"
            className="mt-7 w-full min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors"
          >
            Create Wedding Space
          </Link>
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

  const pendingSuggestionsCount = safeSuggestions.filter((s) => s.status === 'PENDING').length;
  const activeReservationsCount = safeReservations.filter((r) => r.status === 'ACTIVE').length;

  const tabs: Array<{
    id: DashboardTab;
    label: string;
    icon: typeof LayoutGrid;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'wishlist', label: 'My Wishlist', icon: Gift, count: safeGifts.length },
    {
      id: 'suggestions',
      label: 'Guest Suggestions',
      icon: Lightbulb,
      count: pendingSuggestionsCount,
    },
    {
      id: 'reservations',
      label: 'Reservations',
      icon: BookmarkCheck,
      count: activeReservationsCount,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-8 sm:py-12 px-5 sm:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Wedding Hero Header */}
        <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-9">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#9A784C] mb-2">Couple Dashboard</p>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#221E1C] leading-[1.08]">
                {wedding.partner1Name} &amp; {wedding.partner2Name}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#5E544E]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#9A784C]" />
                  {formatWeddingDate(wedding.weddingDate)}
                </span>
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
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleCopy('guest-link-top', guestJoinUrl)}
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
              <p className="text-xs text-[#7A6E66]">Partner Connection</p>
              <p className="mt-1 text-base font-semibold text-[#221E1C]">
                {partnerConnected ? 'Both connected' : 'Awaiting partner'}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66] truncate">
                {partnerConnected
                  ? `${wedding.partner1DisplayName || wedding.partner1Name} & ${wedding.partner2DisplayName || wedding.partner2Name}`
                  : 'Generate invite below'}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#7A6E66]">Guests Joined</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {guests.length}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66]">Live via QR &amp; link</p>
            </div>

            <div>
              <p className="text-xs text-[#7A6E66]">Wishlist Gifts</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {gifts.length}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66]">
                {activeReservationsCount} reserved · {pendingSuggestionsCount} suggested
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#7A6E66]">Wedding UPI ID</p>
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
                <form onSubmit={handleSaveUpi} className="mt-1.5 flex items-center gap-2">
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
                    {wedding.upiId || 'Not added yet'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#7A6E66]">
                    {upiMessage || 'Optional profile detail'}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="Couple dashboard sections"
          className="mt-6 flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#E6DDD3]"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[44px] px-4 py-2.5 rounded-t-xl text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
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

        {(error || phase2Error) && (
          <div
            role="alert"
            className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error || phase2Error}</span>
          </div>
        )}

        {/* Active Tab Content */}
        <div className="mt-7">
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Guest QR Code & Invitation Link */}
              <section className="lg:col-span-5 bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                  Wedding QR Code
                </h2>
                <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                  Place this QR code on printed wedding cards, WhatsApp invitations, or venue
                  welcome boards so guests can join with a quick camera scan.
                </p>

                <div className="mt-6">
                  <WeddingQRCode
                    joinUrl={guestJoinUrl}
                    weddingId={wedding.weddingId}
                    partner1Name={wedding.partner1Name}
                    partner2Name={wedding.partner2Name}
                    weddingDate={wedding.weddingDate}
                  />
                </div>

                <div className="mt-6 pt-6 border-t border-[#ECE3D8]">
                  <p className="text-xs font-medium text-[#7A6E66] mb-2">Guest Invitation URL</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={guestJoinUrl}
                      aria-label="Guest invitation URL"
                      className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#E2D7CA] text-xs font-mono-code text-[#3E3733]"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopy('guest-link', guestJoinUrl)}
                      aria-label="Copy guest invitation link"
                      className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-[#221E1C] hover:bg-[#F2EAE0] transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'guest-link' ? (
                        <>
                          <Check className="w-4 h-4 text-[#2F6B48]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </section>

              {/* Right Column: Partner Onboarding & Live Guest List */}
              <div className="lg:col-span-7 space-y-8">
                {/* Partner Onboarding Card */}
                <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                        Partner Onboarding
                      </h2>
                      <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
                        {partnerConnected
                          ? 'Both partners have full access to manage this wedding space together.'
                          : 'Invite your partner with a private single-use link so you both share access to this dashboard.'}
                      </p>
                    </div>
                    <UserPlus className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
                  </div>

                  {partnerConnected ? (
                    <div className="mt-6 pt-5 border-t border-[#ECE3D8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-[#2F6B48]">
                          Partner Connected · 2 of 2 Members Active
                        </p>
                        <p className="mt-1 text-xs text-[#6E635C]">
                          Co-hosts: {wedding.partner1DisplayName || wedding.partner1Name} and{' '}
                          {wedding.partner2DisplayName || wedding.partner2Name}
                        </p>
                      </div>
                    </div>
                  ) : !isCreator ? (
                    <p className="mt-5 text-sm text-[#6E635C]">
                      Only the wedding creator can generate partner invitations.
                    </p>
                  ) : (
                    <div className="mt-6 pt-5 border-t border-[#ECE3D8]">
                      {activePendingInvite ? (
                        <div className="space-y-4">
                          <div>
                            <p className="text-xs font-medium text-[#7A6E66] mb-2">
                              Private Single-Use Partner Link (valid for 7 days)
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <input
                                type="text"
                                readOnly
                                value={partnerInviteUrl}
                                aria-label="Partner invitation link"
                                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#E2D7CA] text-xs font-mono-code text-[#3E3733]"
                              />
                              <button
                                type="button"
                                onClick={() => handleCopy('partner-invite', partnerInviteUrl)}
                                className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                              >
                                {copiedKey === 'partner-invite' ? (
                                  <>
                                    <Check className="w-4 h-4" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-4 h-4" />
                                    <span>Copy Invitation Link</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#7A6E66]">
                            <span>
                              Expires{' '}
                              {new Intl.DateTimeFormat('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              }).format(activePendingInvite.expiresAt.toDate())}{' '}
                              · Automatically locks after acceptance
                            </span>
                            <button
                              type="button"
                              onClick={handleGeneratePartnerInvite}
                              disabled={inviteBusy}
                              className="inline-flex items-center gap-1.5 font-medium text-[#9A784C] hover:text-[#221E1C] cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{inviteBusy ? 'Regenerating…' : 'Generate New Link'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <p className="text-sm font-medium text-[#221E1C]">
                              No partner connected yet
                            </p>
                            <p className="mt-1 text-xs text-[#6E635C]">
                              Generate a unique invitation URL and send it to your partner over
                              WhatsApp.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleGeneratePartnerInvite}
                            disabled={inviteBusy}
                            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                          >
                            <Link2 className="w-4 h-4" />
                            <span>{inviteBusy ? 'Generating…' : 'Generate Partner Link'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Guests List Card */}
                <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                        Guests Joined
                      </h2>
                      <p className="mt-1 text-sm text-[#5E544E]">
                        Live list of family and friends who have joined your celebration space.
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-display text-3xl font-semibold text-[#221E1C] tabular-nums">
                        {guests.length}
                      </span>
                      <p className="text-xs text-[#7A6E66]">Total</p>
                    </div>
                  </div>

                  {guests.length === 0 ? (
                    <div className="mt-6 pt-6 border-t border-[#ECE3D8] text-center py-8 px-4">
                      <Users className="w-6 h-6 text-[#B69B74] mx-auto mb-3" />
                      <p className="text-sm font-medium text-[#221E1C]">No guests have joined yet</p>
                      <p className="mt-1.5 text-xs sm:text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
                        Download your wedding QR code or copy your guest invitation link and share
                        it with friends and family. New arrivals will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <ul className="mt-6 divide-y divide-[#EFE7DD] border-t border-[#ECE3D8]">
                      {guests.map((guest) => {
                        const joinedLabel = guest.joinedAt?.toDate
                          ? new Intl.DateTimeFormat('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: 'numeric',
                              minute: '2-digit',
                            }).format(guest.joinedAt.toDate())
                          : 'Just now';

                        return (
                          <li
                            key={guest.guestId}
                            className="py-3.5 flex items-center justify-between gap-4"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#221E1C] truncate">
                                {guest.guestName}
                              </p>
                              <p className="text-xs text-[#8C7E75]">Joined via wedding link</p>
                            </div>
                            <span className="text-xs text-[#7A6E66] whitespace-nowrap shrink-0 tabular-nums">
                              {joinedLabel}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {activeTab === 'wishlist' && (
            <WishlistTab
              weddingId={wedding.weddingId}
              gifts={gifts}
              loading={phase2Loading}
              onRefresh={refreshPhase2Data}
            />
          )}

          {activeTab === 'suggestions' && (
            <SuggestionsTab
              weddingId={wedding.weddingId}
              suggestions={suggestions}
              loading={phase2Loading}
              onRefresh={refreshPhase2Data}
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsTab
              weddingId={wedding.weddingId}
              reservations={reservations}
              loading={phase2Loading}
              onRefresh={refreshPhase2Data}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              wedding={wedding}
              onSettingsUpdated={(hideReservedGifts) => {
                setWedding((prev) =>
                  prev ? { ...prev, settings: { hideReservedGifts } } : prev,
                );
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
