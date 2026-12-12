import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  HeartHandshake,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { confirmCoupleContribution, rejectCoupleContribution } from '../../lib/api';
import {
  VALIDATION_RULES,
  formatInrPrice,
  formatIsoDateTime,
  type ContributionStatus,
  type CoupleContributionView,
} from '../../types/wedwish';

type StatusFilter = 'ALL' | ContributionStatus;
type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest';

interface ShagunManagementTabProps {
  weddingId: string;
  contributions: CoupleContributionView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function ShagunManagementTab({
  weddingId,
  contributions,
  loading,
  onRefresh,
}: ShagunManagementTabProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [detailTarget, setDetailTarget] = useState<CoupleContributionView | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<CoupleContributionView | null>(null);
  const [rejectTarget, setRejectTarget] = useState<CoupleContributionView | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let rejected = 0;
    for (const c of contributions) {
      if (c.status === 'PENDING') pending += 1;
      else if (c.status === 'CONFIRMED') confirmed += 1;
      else if (c.status === 'REJECTED') rejected += 1;
    }
    return { all: contributions.length, pending, confirmed, rejected };
  }, [contributions]);

  const filteredAndSorted = useMemo(() => {
    const list =
      statusFilter === 'ALL'
        ? [...contributions]
        : contributions.filter((c) => c.status === statusFilter);

    list.sort((a, b) => {
      const timeA = a.submittedAt ? Date.parse(a.submittedAt) : 0;
      const timeB = b.submittedAt ? Date.parse(b.submittedAt) : 0;
      if (sortBy === 'oldest') return timeA - timeB;
      if (sortBy === 'highest') return b.amount - a.amount;
      if (sortBy === 'lowest') return a.amount - b.amount;
      return timeB - timeA;
    });
    return list;
  }, [contributions, statusFilter, sortBy]);

  const handleConfirmPayment = async () => {
    if (!confirmTarget || busyId) return;
    setBusyId(confirmTarget.contributionId);
    setError(null);
    setNotice(null);
    try {
      const res = await confirmCoupleContribution(weddingId, confirmTarget.contributionId);
      setNotice(
        `Confirmed ${formatInrPrice(res.contribution.amount)} from ${res.contribution.guestName} towards ${res.fund.title}.`,
      );
      setConfirmTarget(null);
      setDetailTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm contribution.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectPayment = async () => {
    if (!rejectTarget || busyId) return;
    setBusyId(rejectTarget.contributionId);
    setError(null);
    setNotice(null);
    try {
      const rejected = await rejectCoupleContribution(
        weddingId,
        rejectTarget.contributionId,
        rejectionReason.trim(),
      );
      setNotice(
        `Marked contribution from ${rejected.guestName} (${formatInrPrice(rejected.amount)}) as Rejected.`,
      );
      setRejectTarget(null);
      setDetailTarget(null);
      setRejectionReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject contribution.');
    } finally {
      setBusyId(null);
    }
  };

  const statusMeta = (status: ContributionStatus) => {
    if (status === 'CONFIRMED') {
      return { label: 'Confirmed', className: 'text-[#2F6B48]' };
    }
    if (status === 'REJECTED') {
      return { label: 'Rejected', className: 'text-[#8F2D2D]' };
    }
    return { label: 'Pending Verification', className: 'text-[#8C6226]' };
  };

  const filterButtons: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'ALL', label: 'All', count: counts.all },
    { id: 'PENDING', label: 'Pending', count: counts.pending },
    { id: 'CONFIRMED', label: 'Confirmed', count: counts.confirmed },
    { id: 'REJECTED', label: 'Rejected', count: counts.rejected },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Shagun Management
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Verify each guest&apos;s UPI payment in your bank or UPI app before confirming. Only
              confirmed contributions are added to your Dream Fund progress.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="min-h-[44px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-2 whitespace-nowrap self-start cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Filters & Sorting */}
        <div className="mt-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter Shagun contributions">
            {filterButtons.map((btn) => {
              const active = statusFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(btn.id)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-[#221E1C] text-[#FAF7F2]'
                      : 'bg-[#FAF7F2] border border-[#E2D7CA] text-[#5E544E] hover:text-[#221E1C]'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      active ? 'text-[#D9C7B0]' : 'text-[#8C7E75]'
                    }`}
                  >
                    ({btn.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            <label htmlFor="shagun-sort" className="text-xs text-[#7A6E66] whitespace-nowrap">
              Sort by
            </label>
            <select
              id="shagun-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-xs sm:text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="highest">Highest amount</option>
              <option value="lowest">Lowest amount</option>
            </select>
          </div>
        </div>

        {notice && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Empty State */}
        {filteredAndSorted.length === 0 ? (
          <div className="mt-8 py-12 text-center px-4 border-t border-[#ECE3D8]">
            <HeartHandshake className="w-8 h-8 text-[#B69B74] mx-auto mb-3" />
            <p className="text-base font-medium text-[#221E1C]">
              {contributions.length === 0
                ? 'No Shagun contributions recorded yet'
                : 'No contributions match this filter'}
            </p>
            <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto">
              When guests send Shagun via UPI and submit their transaction reference (UTR), each
              record will appear here for your verification.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-6 hidden lg:block overflow-x-auto border-t border-[#ECE3D8]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECE3D8] text-xs font-medium text-[#7A6E66]">
                    <th className="py-3.5 pr-4">Guest &amp; Blessing</th>
                    <th className="py-3.5 px-4">Dream Fund</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4">UPI Reference / UTR</th>
                    <th className="py-3.5 px-4">Submitted</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DD] text-sm">
                  {filteredAndSorted.map((c) => {
                    const meta = statusMeta(c.status);
                    const isBusy = busyId === c.contributionId;
                    return (
                      <tr key={c.contributionId} className="hover:bg-[#FAF7F2]/70 align-top">
                        <td className="py-4 pr-4 max-w-[230px]">
                          <p className="font-medium text-[#221E1C]">{c.guestName}</p>
                          {c.blessing ? (
                            <p className="mt-0.5 text-xs text-[#6E635C] line-clamp-2">
                              &ldquo;{c.blessing}&rdquo;
                            </p>
                          ) : (
                            <p className="mt-0.5 text-xs text-[#9C8F86]">No blessing note</p>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <p className="text-[#221E1C] font-medium">{c.fundTitle}</p>
                          <p className="text-xs text-[#7A6E66]">{c.fundCategory}</p>
                        </td>
                        <td className="py-4 px-4 text-right font-semibold text-[#221E1C] tabular-nums whitespace-nowrap">
                          {formatInrPrice(c.amount)}
                        </td>
                        <td className="py-4 px-4">
                          {c.transactionReference ? (
                            <span className="font-mono-code text-xs text-[#221E1C]">
                              {c.transactionReference}
                            </span>
                          ) : (
                            <span className="text-xs text-[#8C6226]">Awaiting UTR</span>
                          )}
                        </td>
                        <td className="py-4 px-4 text-xs text-[#6E635C] whitespace-nowrap tabular-nums">
                          {formatIsoDateTime(c.submittedAt)}
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className={`text-xs font-semibold ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-4 pl-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailTarget(c)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Details</span>
                            </button>
                            {c.status === 'PENDING' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmTarget(c)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium hover:bg-[#245639] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Confirm</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRejectionReason('');
                                    setRejectTarget(c);
                                  }}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F9E5E5] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="mt-6 space-y-3 lg:hidden">
              {filteredAndSorted.map((c) => {
                const meta = statusMeta(c.status);
                const isBusy = busyId === c.contributionId;
                return (
                  <article
                    key={c.contributionId}
                    className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#221E1C]">{c.guestName}</p>
                        <p className="text-xs text-[#6E635C]">{c.fundTitle}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold text-[#221E1C] tabular-nums">
                          {formatInrPrice(c.amount)}
                        </p>
                        <p className={`text-xs font-semibold ${meta.className}`}>{meta.label}</p>
                      </div>
                    </div>

                    <div className="text-xs text-[#5E544E] space-y-1">
                      <p>
                        UTR:{' '}
                        <span className="font-mono-code text-[#221E1C]">
                          {c.transactionReference || 'Awaiting guest UTR submission'}
                        </span>
                      </p>
                      <p className="text-[#7A6E66]">{formatIsoDateTime(c.submittedAt)}</p>
                      {c.blessing && <p className="italic text-[#5E544E]">&ldquo;{c.blessing}&rdquo;</p>}
                    </div>

                    <div className="pt-2 border-t border-[#E6DDD3] flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(c)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] cursor-pointer"
                      >
                        View Details
                      </button>
                      {c.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmTarget(c)}
                            className="min-h-[38px] px-3 rounded-lg bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            Confirm Payment
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectionReason('');
                              setRejectTarget(c);
                            }}
                            className="min-h-[38px] px-3 rounded-lg border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] cursor-pointer disabled:opacity-50"
                          >
                            Reject Payment
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* View Details Modal */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#9A784C]">Contribution Record</p>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  {formatInrPrice(detailTarget.amount)} from {detailTarget.guestName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Close details"
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#E6DDD3] flex items-center justify-center text-[#5E544E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="mt-5 space-y-3 text-sm border-t border-[#ECE3D8] pt-4">
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A6E66]">Dream Fund</dt>
                <dd className="font-medium text-[#221E1C] text-right">{detailTarget.fundTitle}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A6E66]">Status</dt>
                <dd className={`font-semibold ${statusMeta(detailTarget.status).className}`}>
                  {statusMeta(detailTarget.status).label}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A6E66]">UPI UTR / Transaction Ref</dt>
                <dd className="font-mono-code text-xs text-[#221E1C] text-right">
                  {detailTarget.transactionReference || 'Not submitted yet'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A6E66]">WedWish Payment Ref</dt>
                <dd className="font-mono-code text-xs text-[#5E544E] text-right">
                  {detailTarget.paymentReference}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#7A6E66]">Submitted At</dt>
                <dd className="text-[#221E1C] text-right tabular-nums">
                  {formatIsoDateTime(detailTarget.submittedAt)}
                </dd>
              </div>
              {detailTarget.confirmedAt && (
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A6E66]">Confirmed At</dt>
                  <dd className="text-[#2F6B48] text-right tabular-nums">
                    {formatIsoDateTime(detailTarget.confirmedAt)}
                  </dd>
                </div>
              )}
              {detailTarget.rejectedAt && (
                <div className="flex justify-between gap-4">
                  <dt className="text-[#7A6E66]">Rejected At</dt>
                  <dd className="text-[#8F2D2D] text-right tabular-nums">
                    {formatIsoDateTime(detailTarget.rejectedAt)}
                  </dd>
                </div>
              )}
              {detailTarget.rejectionReason && (
                <div className="pt-2 border-t border-[#EFE7DD]">
                  <dt className="text-xs text-[#7A6E66] mb-1">Rejection Reason</dt>
                  <dd className="text-sm text-[#8F2D2D]">{detailTarget.rejectionReason}</dd>
                </div>
              )}
              {detailTarget.blessing && (
                <div className="pt-2 border-t border-[#EFE7DD]">
                  <dt className="text-xs text-[#7A6E66] mb-1">Guest Blessing</dt>
                  <dd className="text-sm text-[#221E1C] leading-relaxed">
                    &ldquo;{detailTarget.blessing}&rdquo;
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              {detailTarget.status === 'PENDING' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRejectionReason('');
                      setRejectTarget(detailTarget);
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-[#EBCACA] bg-[#FDF2F2] text-sm font-medium text-[#8F2D2D] cursor-pointer"
                  >
                    Reject Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmTarget(detailTarget)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-sm font-medium cursor-pointer"
                  >
                    Confirm Payment
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Payment Dialog */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-2 text-[#2F6B48]">
              <ShieldCheck className="w-5 h-5" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                Manual Payment Verification
              </span>
            </div>
            <h3 className="mt-2 font-display text-2xl font-semibold text-[#221E1C]">
              Confirm {formatInrPrice(confirmTarget.amount)}?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              Please verify in your bank or UPI app that you have received{' '}
              <strong>{formatInrPrice(confirmTarget.amount)}</strong> from{' '}
              <strong>{confirmTarget.guestName}</strong>
              {confirmTarget.transactionReference ? (
                <>
                  {' '}
                  with UTR{' '}
                  <span className="font-mono-code text-[#221E1C]">
                    {confirmTarget.transactionReference}
                  </span>
                </>
              ) : (
                ' (note: guest has not entered a UTR reference yet)'
              )}
              . Once confirmed, this amount will be added to <strong>{confirmTarget.fundTitle}</strong>.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmTarget.contributionId}
                onClick={() => void handleConfirmPayment()}
                className="min-h-[42px] px-5 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-sm font-medium hover:bg-[#245639] cursor-pointer disabled:opacity-50"
              >
                {busyId === confirmTarget.contributionId ? 'Confirming…' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Payment Dialog */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Reject Contribution?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              This marks {formatInrPrice(rejectTarget.amount)} from{' '}
              <strong>{rejectTarget.guestName}</strong> as Rejected and excludes it from your Dream
              Fund totals.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                Rejection Reason (Optional)
              </label>
              <textarea
                rows={3}
                maxLength={VALIDATION_RULES.REJECTION_REASON_MAX}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g., Payment not received in bank statement or incorrect UTR"
                className="w-full p-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.contributionId}
                onClick={() => void handleRejectPayment()}
                className="min-h-[42px] px-5 rounded-xl bg-[#8F2D2D] text-[#FFFDFA] text-sm font-medium hover:bg-[#732323] cursor-pointer disabled:opacity-50"
              >
                {busyId === rejectTarget.contributionId ? 'Rejecting…' : 'Reject Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
