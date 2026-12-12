import { useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Coins,
  Copy,
  Download,
  Gift,
  HeartHandshake,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  UsersRound,
} from 'lucide-react';
import { WeddingQRCode } from '../WeddingQRCode';
import { downloadCoupleWeddingReportPdf } from '../../lib/api';
import {
  formatInrPrice,
  formatIsoDateTime,
  type DreamFund,
  type GuestRecord,
  type PartnerInvitation,
  type UnifiedDashboardData,
  type Wedding,
} from '../../types/wedwish';

interface UnifiedOverviewTabProps {
  wedding: Wedding;
  dashboard: UnifiedDashboardData | null;
  guests: GuestRecord[];
  funds: DreamFund[];
  guestJoinUrl: string;
  partnerInviteUrl: string;
  activePendingInvite: PartnerInvitation | null;
  isCreator: boolean;
  partnerConnected: boolean;
  inviteBusy: boolean;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
  onGeneratePartnerInvite: () => void;
  onNavigateTab: (
    tab:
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
      | 'settings',
  ) => void;
}

export function UnifiedOverviewTab({
  wedding,
  dashboard,
  guests,
  funds,
  guestJoinUrl,
  partnerInviteUrl,
  activePendingInvite,
  isCreator,
  partnerConnected,
  inviteBusy,
  copiedKey,
  onCopy,
  onGeneratePartnerInvite,
  onNavigateTab,
}: UnifiedOverviewTabProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleQuickDownloadReport = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadCoupleWeddingReportPdf(wedding.weddingId);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to generate wedding report.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const shagun = dashboard?.shagun;
  const wishlist = dashboard?.wishlist;
  const recentActivity = dashboard?.recentActivity || [];
  const overallProgress = Math.min(100, Math.max(0, shagun?.overallProgressPercent ?? 0));
  const totalConfirmed =
    shagun?.totalConfirmedAmount ?? funds.reduce((s, f) => s + f.confirmedTotal, 0);
  const totalAwaitingCheck = shagun?.totalAwaitingCheckAmount ?? 0;
  const awaitingCheckCount = shagun?.awaitingCheckCount ?? 0;
  const pleaseRecheckCount = shagun?.pleaseRecheckCount ?? 0;
  const totalGoal = shagun?.totalGoalAmount ?? funds.reduce((s, f) => s + f.goalAmount, 0);

  return (
    <div className="space-y-8">
      {/* Quick Actions Strip */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#221E1C]">Quick Actions</h2>
            <p className="text-xs sm:text-sm text-[#6E635C]">
              Manage your wishlist, Dream Funds, Shagun payment checks, Chandlo Book, and PDF
              reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('wishlist')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Gift className="w-4 h-4 text-[#9A784C]" />
              <span>Add Gift</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('dreamFunds')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#9A784C]" />
              <span>Create Dream Fund</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('shagun')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <HeartHandshake className="w-4 h-4 text-[#9A784C]" />
              <span>View Shagun</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('chandlo')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-[#9A784C]" />
              <span>Chandlo Book</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('familyInsights')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#9A784C]" />
              <span>Family Insights</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('groupGifts')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UsersRound className="w-4 h-4 text-[#9A784C]" />
              <span>Group Gifts</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('privacyGuardian')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#9A784C]" />
              <span>Privacy Guardian</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('guests')}
              className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#9A784C]" />
              <span>View Guests</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleQuickDownloadReport()}
              className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-xs sm:text-sm font-medium hover:bg-[#3A3330] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'Preparing PDF…' : 'Download Wedding Report'}</span>
            </button>
          </div>
        </div>
        {pdfError && (
          <p role="alert" className="mt-3 text-xs text-[#8F2D2D]">
            {pdfError}
          </p>
        )}
      </section>

      {/* Shagun, Wishlist & Guest Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Shagun Overview */}
        <section className="lg:col-span-7 bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[#9A784C]">Shagun Overview</p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                Dream Funds &amp; Blessings
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('shagun')}
              className="text-xs font-medium text-[#9A784C] hover:text-[#221E1C] whitespace-nowrap cursor-pointer"
            >
              Check Payments →
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-[#7A6E66]">Confirmed</p>
              <p className="mt-1 text-xl font-semibold text-[#2F6B48] tabular-nums">
                {formatInrPrice(totalConfirmed)}
              </p>
              <p className="text-xs text-[#7A6E66] tabular-nums">
                {shagun?.confirmedTransactionCount ?? 0} received with love
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7A6E66]">Awaiting check</p>
              <p className="mt-1 text-xl font-semibold text-[#8C6226] tabular-nums">
                {formatInrPrice(totalAwaitingCheck)}
              </p>
              <p className="text-xs text-[#7A6E66] tabular-nums">
                {awaitingCheckCount} to verify
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7A6E66]">Please recheck</p>
              <p className="mt-1 text-xl font-semibold text-[#6E635C] tabular-nums">
                {pleaseRecheckCount}
              </p>
              <p className="text-xs text-[#7A6E66]">Awaiting updated ref</p>
            </div>
            <div>
              <p className="text-xs text-[#7A6E66]">Dream Funds</p>
              <p className="mt-1 text-xl font-semibold text-[#221E1C] tabular-nums">
                {funds.length}
              </p>
              <p className="text-xs text-[#7A6E66] tabular-nums">
                {shagun?.activeFundCount ?? funds.filter((f) => f.status === 'ACTIVE').length} active
              </p>
            </div>
          </div>

          {/* Overall Progress Bar */}
          <div className="mt-6 pt-5 border-t border-[#ECE3D8]">
            <div className="flex items-center justify-between text-xs text-[#5E544E] tabular-nums">
              <span>Overall Goal Progress (Confirmed Only)</span>
              <span className="font-semibold text-[#221E1C]">
                {overallProgress}% of {formatInrPrice(totalGoal)}
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full rounded-full bg-[#EAE1D5] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#9A784C] transition-all duration-300"
                style={{ width: `${overallProgress}%` }}
              />
            </div>
          </div>
        </section>

        {/* Wishlist & Guest Statistics */}
        <section className="lg:col-span-5 bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#9A784C]">Celebration Snapshot</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Guests &amp; Physical Gifts
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                <p className="text-xs text-[#7A6E66]">Guests Joined</p>
                <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                  {dashboard?.guests.totalRegistered ?? guests.length}
                </p>
                <p className="text-xs text-[#7A6E66] tabular-nums">
                  +{dashboard?.guests.joinedLast7Days ?? 0} in last 7 days
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                <p className="text-xs text-[#7A6E66]">Wishlist Gifts</p>
                <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                  {wishlist?.totalGifts ?? 0}
                </p>
                <p className="text-xs text-[#7A6E66] tabular-nums">
                  {wishlist?.availableGifts ?? 0} available · {wishlist?.reservedGifts ?? 0} planned
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                <p className="text-xs text-[#7A6E66]">Guest-Planned Gifts</p>
                <p className="mt-1 text-xl font-semibold text-[#221E1C] tabular-nums">
                  {wishlist?.plannedSuggestions ?? 0}
                </p>
                <p className="text-xs text-[#7A6E66] tabular-nums">
                  {wishlist?.receivedSuggestions ?? 0} received
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                <p className="text-xs text-[#7A6E66]">Surprise Mode</p>
                <p className="mt-1 text-base font-semibold text-[#221E1C]">
                  {wedding.settings?.hideReservedGifts ?? true ? 'Active' : 'Off'}
                </p>
                <p className="text-xs text-[#7A6E66]">
                  {wedding.settings?.hideReservedGifts ?? true
                    ? 'Reserved hidden'
                    : 'Shown as reserved'}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Dream Fund Summary Cards */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Dream Fund Summary
            </h2>
            <p className="mt-1 text-sm text-[#5E544E]">
              Live confirmed progress across each Shagun goal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('dreamFunds')}
            className="text-xs sm:text-sm font-medium text-[#9A784C] hover:text-[#221E1C] whitespace-nowrap cursor-pointer"
          >
            Manage Funds →
          </button>
        </div>

        {funds.length === 0 ? (
          <div className="py-10 text-center">
            <Coins className="w-7 h-7 text-[#B69B74] mx-auto mb-2.5" />
            <p className="text-sm font-medium text-[#221E1C]">No Dream Funds yet</p>
            <p className="mt-1 text-xs sm:text-sm text-[#6E635C]">
              Create a Dream Fund so guests can contribute Shagun towards your shared milestones.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {funds.map((fund) => {
              const visualPercent = Math.min(100, Math.max(0, fund.progressPercent));
              return (
                <div
                  key={fund.fundId}
                  className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[#9A784C]">{fund.category}</p>
                      <h3 className="text-base font-semibold text-[#221E1C] truncate">
                        {fund.title}
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-[#6E635C] shrink-0">
                      {fund.status === 'ACTIVE'
                        ? 'Active'
                        : fund.status === 'PAUSED'
                          ? 'Paused'
                          : 'Closed'}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between text-xs tabular-nums">
                    <span className="font-semibold text-[#221E1C]">
                      {formatInrPrice(fund.confirmedTotal)}
                    </span>
                    <span className="text-[#7A6E66]">of {formatInrPrice(fund.goalAmount)}</span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-full bg-[#E8DFD3] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#9A784C]"
                      style={{ width: `${visualPercent}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-[#7A6E66] tabular-nums">
                    {visualPercent}% · {fund.confirmedCount} confirmed
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* QR Code + Partner Onboarding + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Wedding QR Code */}
        <section className="lg:col-span-5 bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Wedding QR Code
          </h2>
          <p className="mt-1.5 text-sm text-[#5E544E] leading-relaxed">
            Place this QR code on printed wedding cards, WhatsApp invitations, or venue welcome
            boards so guests can join instantly.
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
                onClick={() => onCopy('guest-link', guestJoinUrl)}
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

        {/* Right Column: Partner Onboarding & Real Recent Activity */}
        <div className="lg:col-span-7 space-y-8">
          {/* Partner Onboarding */}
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
              <div className="mt-6 pt-5 border-t border-[#ECE3D8]">
                <p className="text-sm font-medium text-[#2F6B48]">
                  Partner Connected · 2 of 2 Members Active
                </p>
                <p className="mt-1 text-xs text-[#6E635C]">
                  Co-hosts: {wedding.partner1DisplayName || wedding.partner1Name} and{' '}
                  {wedding.partner2DisplayName || wedding.partner2Name}
                </p>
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
                          onClick={() => onCopy('partner-invite', partnerInviteUrl)}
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
                        onClick={onGeneratePartnerInvite}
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
                        Generate a unique invitation URL and share it with your partner over
                        WhatsApp.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onGeneratePartnerInvite}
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

          {/* Real Recent Activity Feed */}
          <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                  Recent Activity
                </h2>
                <p className="mt-1 text-sm text-[#5E544E]">
                  Chronological timeline from your live Firestore wedding records.
                </p>
              </div>
              <Activity className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
            </div>

            {recentActivity.length === 0 ? (
              <div className="mt-6 pt-6 border-t border-[#ECE3D8] text-center py-8 px-4">
                <p className="text-sm font-medium text-[#221E1C]">No recent wedding activity yet</p>
                <p className="mt-1 text-xs sm:text-sm text-[#6E635C] max-w-md mx-auto">
                  Guest arrivals, planned gifts, and Shagun contributions will appear here
                  automatically as they happen.
                </p>
              </div>
            ) : (
              <ul className="mt-5 divide-y divide-[#EFE7DD] border-t border-[#ECE3D8]">
                {recentActivity.slice(0, 12).map((item) => (
                  <li
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#221E1C]">{item.title}</p>
                      <p className="text-xs text-[#6E635C] truncate">{item.detail}</p>
                    </div>
                    <span className="text-xs text-[#7A6E66] whitespace-nowrap shrink-0 tabular-nums">
                      {formatIsoDateTime(item.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
