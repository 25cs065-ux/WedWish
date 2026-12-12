import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Clock,
  HeartHandshake,
  HelpCircle,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  bulkConfirmCoupleContributions,
  confirmCoupleContribution,
  markContributionRecheck,
} from '../../lib/api';
import {
  CONTRIBUTION_STATUS_LABELS,
  formatInrPrice,
  formatIsoDateTime,
  type CoupleContributionView,
} from '../../types/wedwish';

type SortOption = 'newest' | 'oldest' | 'highest' | 'lowest';

interface ShagunManagementTabProps {
  weddingId: string;
  contributions: CoupleContributionView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

function sortContributions(
  list: CoupleContributionView[],
  sortBy: SortOption,
): CoupleContributionView[] {
  const copy = [...list];
  copy.sort((a, b) => {
    const timeA = a.submittedAt ? Date.parse(a.submittedAt) : 0;
    const timeB = b.submittedAt ? Date.parse(b.submittedAt) : 0;
    if (sortBy === 'oldest') return timeA - timeB;
    if (sortBy === 'highest') return b.amount - a.amount;
    if (sortBy === 'lowest') return a.amount - b.amount;
    return timeB - timeA;
  });
  return copy;
}

export function ShagunManagementTab({
  weddingId,
  contributions,
  loading,
  onRefresh,
}: ShagunManagementTabProps) {
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const awaitingList = useMemo(
    () =>
      sortContributions(
        contributions.filter((c) => c.status === 'AWAITING_PAYMENT_CHECK'),
        sortBy,
      ),
    [contributions, sortBy],
  );

  const recheckList = useMemo(
    () =>
      sortContributions(
        contributions.filter((c) => c.status === 'PLEASE_RECHECK'),
        sortBy,
      ),
    [contributions, sortBy],
  );

  const confirmedList = useMemo(
    () =>
      sortContributions(
        contributions.filter((c) => c.status === 'RECEIVED_WITH_LOVE'),
        sortBy,
      ),
    [contributions, sortBy],
  );

  // Keep selectedIds synced with currently awaiting contributions
  useEffect(() => {
    const validSet = new Set(awaitingList.map((c) => c.contributionId));
    setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [awaitingList]);

  const summary = useMemo(() => {
    const confirmedAmount = confirmedList.reduce((sum, c) => sum + c.amount, 0);
    const awaitingAmount = awaitingList.reduce((sum, c) => sum + c.amount, 0);
    return {
      confirmedAmount: Math.round(confirmedAmount * 100) / 100,
      confirmedCount: confirmedList.length,
      awaitingAmount: Math.round(awaitingAmount * 100) / 100,
      awaitingCount: awaitingList.length,
      recheckCount: recheckList.length,
    };
  }, [confirmedList, awaitingList, recheckList]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allAwaitingSelected =
    awaitingList.length > 0 && selectedIds.length === awaitingList.length;

  const selectedTotalAmount = useMemo(
    () =>
      Math.round(
        awaitingList
          .filter((c) => selectedSet.has(c.contributionId))
          .reduce((sum, c) => sum + c.amount, 0) * 100,
      ) / 100,
    [awaitingList, selectedSet],
  );

  const toggleSelection = (contributionId: string) => {
    setSelectedIds((prev) =>
      prev.includes(contributionId)
        ? prev.filter((id) => id !== contributionId)
        : [...prev, contributionId],
    );
  };

  const toggleSelectAllAwaiting = () => {
    if (allAwaitingSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(awaitingList.map((c) => c.contributionId));
    }
  };

  const handlePaymentReceived = async (item: CoupleContributionView) => {
    if (busyId || bulkBusy) return;
    setBusyId(item.contributionId);
    setError(null);
    setNotice(null);
    try {
      const res = await confirmCoupleContribution(weddingId, item.contributionId);
      setNotice(
        `Confirmed ${formatInrPrice(res.contribution.amount)} from ${res.contribution.guestName} towards ${res.fund.title} as "${CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE}".`,
      );
      setSelectedIds((prev) => prev.filter((id) => id !== item.contributionId));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCantFindPayment = async (item: CoupleContributionView) => {
    if (busyId || bulkBusy) return;
    setBusyId(item.contributionId);
    setError(null);
    setNotice(null);
    try {
      const updated = await markContributionRecheck(weddingId, item.contributionId);
      setNotice(
        `Marked ${formatInrPrice(updated.amount)} from ${updated.guestName} as "${CONTRIBUTION_STATUS_LABELS.PLEASE_RECHECK}". The guest can now check and resend their transaction reference.`,
      );
      setSelectedIds((prev) => prev.filter((id) => id !== item.contributionId));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update contribution status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSelectedBulk = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await bulkConfirmCoupleContributions(weddingId, selectedIds);
      const parts: string[] = [];
      if (result.confirmedCount > 0) {
        parts.push(
          `Confirmed ${result.confirmedCount} ${result.confirmedCount === 1 ? 'payment' : 'payments'} as "${CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE}".`,
        );
      }
      if (result.skippedIds.length > 0) {
        parts.push(`${result.skippedIds.length} already updated or skipped.`);
      }
      if (result.failedIds.length > 0) {
        setError(
          `${result.failedIds.length} ${result.failedIds.length === 1 ? 'payment' : 'payments'} could not be confirmed: ${result.errors.map((e) => e.message).join('; ')}`,
        );
      }
      if (parts.length > 0) {
        setNotice(parts.join(' '));
      }
      setBulkModalOpen(false);
      setSelectedIds([]);
      await onRefresh();
    } catch (err) {
      setBulkModalOpen(false);
      setError(err instanceof Error ? err.message : 'Unable to complete bulk confirmation.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Fund Summary */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Shagun Management
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Verify UPI payments in your bank or UPI app before confirming. Only confirmed payments
              (&ldquo;Received with love&rdquo;) are added to your Dream Fund totals and Chandlo
              Book.
            </p>
          </div>
          <div className="flex items-center gap-2.5 self-start shrink-0">
            <label htmlFor="shagun-sort" className="text-xs text-[#7A6E66] whitespace-nowrap">
              Sort by
            </label>
            <select
              id="shagun-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-xs sm:text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="highest">Highest amount</option>
              <option value="lowest">Lowest amount</option>
            </select>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              aria-label="Refresh Shagun contributions"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Fund Summary */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6]">
            <p className="text-xs font-medium text-[#2F6B48]">Confirmed (Received with love)</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {formatInrPrice(summary.confirmedAmount)}
            </p>
            <p className="mt-0.5 text-xs text-[#2F6B48] tabular-nums">
              {summary.confirmedCount}{' '}
              {summary.confirmedCount === 1 ? 'contribution' : 'contributions'} counted in funds
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FBF4E7] border border-[#E6D4B5]">
            <p className="text-xs font-medium text-[#8C6226]">Awaiting check</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {formatInrPrice(summary.awaitingAmount)}
            </p>
            <p className="mt-0.5 text-xs text-[#8C6226] tabular-nums">
              {summary.awaitingCount} ready for your review
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="text-xs font-medium text-[#6E635C]">Please recheck</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {summary.recheckCount}
            </p>
            <p className="mt-0.5 text-xs text-[#6E635C]">
              Waiting for guest to verify &amp; resend UTR
            </p>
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
      </section>

      {/* SECTION 1: Awaiting check */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-[#8C6226]" />
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                Awaiting check ({awaitingList.length})
              </h3>
              <p className="text-xs text-[#6E635C]">
                Select multiple payments to confirm together, or verify each contribution below.
              </p>
            </div>
          </div>

          {awaitingList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleSelectAllAwaiting}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {allAwaitingSelected ? (
                  <CheckSquare className="w-4 h-4 text-[#2F6B48]" />
                ) : (
                  <Square className="w-4 h-4 text-[#7A6E66]" />
                )}
                <span>{allAwaitingSelected ? 'Clear selection' : 'Select all awaiting'}</span>
              </button>

              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(true)}
                  disabled={bulkBusy}
                  className="min-h-[40px] px-4 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-xs sm:text-sm font-medium hover:bg-[#245639] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Confirm selected payments ({selectedIds.length})</span>
                </button>
              )}
            </div>
          )}
        </div>

        {awaitingList.length === 0 ? (
          <div className="py-10 text-center px-4">
            <HeartHandshake className="w-7 h-7 text-[#B69B74] mx-auto mb-2.5" />
            <p className="text-sm font-medium text-[#221E1C]">All caught up!</p>
            <p className="mt-1 text-xs text-[#6E635C]">
              There are no Shagun contributions currently awaiting payment check.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {awaitingList.map((c) => {
              const isSelected = selectedSet.has(c.contributionId);
              const isBusy = busyId === c.contributionId;
              return (
                <article
                  key={c.contributionId}
                  className={`p-4 sm:p-5 rounded-2xl border transition-colors ${
                    isSelected
                      ? 'bg-[#F4FAF6] border-[#A7D3B6]'
                      : 'bg-[#FAF7F2] border-[#E6DDD3]'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelection(c.contributionId)}
                        aria-label={`Select payment from ${c.guestName}`}
                        aria-pressed={isSelected}
                        className="mt-0.5 p-1 rounded text-[#221E1C] hover:bg-[#EFE7DD] cursor-pointer shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5 text-[#2F6B48]" />
                        ) : (
                          <Square className="w-5 h-5 text-[#8C7E75]" />
                        )}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <p className="text-base font-semibold text-[#221E1C]">{c.guestName}</p>
                          <span className="text-base font-semibold text-[#221E1C] tabular-nums">
                            {formatInrPrice(c.amount)}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-[#FBF4E7] text-[#8C6226] border-[#E6D4B5] text-xs font-medium">
                            {CONTRIBUTION_STATUS_LABELS.AWAITING_PAYMENT_CHECK}
                          </span>
                        </div>

                        <p className="text-xs text-[#5E544E]">
                          {c.fundTitle}
                          {c.occasion ? ` · ${c.occasion}` : ''}
                          {c.village ? ` · ${c.village}` : ''}
                          {' · '}
                          <span className="tabular-nums">{formatIsoDateTime(c.submittedAt)}</span>
                        </p>

                        <p className="text-xs text-[#5E544E]">
                          UPI Transaction Ref:{' '}
                          {c.transactionReference ? (
                            <span className="font-mono-code font-medium text-[#221E1C]">
                              {c.transactionReference}
                            </span>
                          ) : (
                            <span className="text-[#8C6226]">Not entered yet</span>
                          )}
                        </p>

                        {c.blessing && (
                          <p className="text-xs text-[#5E544E] italic">&ldquo;{c.blessing}&rdquo;</p>
                        )}
                      </div>
                    </div>

                    {/* Strictly TWO actions for each awaiting contribution */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 lg:pl-0">
                      <button
                        type="button"
                        disabled={isBusy || bulkBusy}
                        onClick={() => void handlePaymentReceived(c)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium hover:bg-[#245639] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Updating…' : 'Payment received'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || bulkBusy}
                        onClick={() => void handleCantFindPayment(c)}
                        className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-[#8C6226]" />
                        <span>Can&apos;t find this payment</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Sub-list for Please recheck items */}
        {recheckList.length > 0 && (
          <div className="mt-7 pt-6 border-t border-[#ECE3D8]">
            <h4 className="text-sm font-semibold text-[#5E544E]">
              Please recheck ({recheckList.length})
            </h4>
            <p className="mt-0.5 text-xs text-[#7A6E66]">
              These guests were notified to double-check their UPI transaction reference. Once they
              resend it, the payment returns automatically to Awaiting check.
            </p>

            <div className="mt-3 space-y-2.5">
              {recheckList.map((c) => (
                <div
                  key={c.contributionId}
                  className="p-3.5 rounded-xl bg-[#FAF7F2]/70 border border-[#E6DDD3] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#221E1C]">
                      {c.guestName} · {formatInrPrice(c.amount)} · {c.fundTitle}
                    </p>
                    <p className="text-[#6E635C]">
                      Last UTR:{' '}
                      <span className="font-mono-code text-[#221E1C]">
                        {c.transactionReference || 'Not provided'}
                      </span>
                      {c.recheckRequestedAt && (
                        <> · Requested {formatIsoDateTime(c.recheckRequestedAt)}</>
                      )}
                    </p>
                  </div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md border bg-[#F5EFE7] text-[#7A5E35] border-[#DFCDB5] font-medium self-start sm:self-auto">
                    {CONTRIBUTION_STATUS_LABELS.PLEASE_RECHECK}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: Confirmed */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-2.5 pb-5 border-b border-[#ECE3D8]">
          <CheckCircle2 className="w-5 h-5 text-[#2F6B48]" />
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Confirmed ({confirmedList.length})
            </h3>
            <p className="text-xs text-[#6E635C]">
              Verified Shagun contributions counted towards Dream Funds and your read-only Chandlo
              Book.
            </p>
          </div>
        </div>

        {confirmedList.length === 0 ? (
          <div className="py-10 text-center px-4">
            <p className="text-sm font-medium text-[#221E1C]">No confirmed payments yet</p>
            <p className="mt-1 text-xs text-[#6E635C]">
              Confirmed payments will appear here once you click &ldquo;Payment received&rdquo;.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-5 hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECE3D8] text-xs font-medium text-[#7A6E66]">
                    <th className="py-3 pr-4">Guest &amp; Blessing</th>
                    <th className="py-3 px-4">Dream Fund &amp; Occasion</th>
                    <th className="py-3 px-4">Village / City</th>
                    <th className="py-3 px-4">UPI Reference</th>
                    <th className="py-3 px-4">Confirmed</th>
                    <th className="py-3 pl-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DD] text-sm">
                  {confirmedList.map((c) => (
                    <tr key={c.contributionId} className="align-top">
                      <td className="py-3.5 pr-4 max-w-[240px]">
                        <p className="font-medium text-[#221E1C]">{c.guestName}</p>
                        {c.blessing && (
                          <p className="mt-0.5 text-xs text-[#6E635C] italic line-clamp-2">
                            &ldquo;{c.blessing}&rdquo;
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-[#221E1C] font-medium">{c.fundTitle}</p>
                        <p className="text-xs text-[#7A6E66]">{c.occasion || 'Wedding'}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5E544E]">{c.village || '—'}</td>
                      <td className="py-3.5 px-4 font-mono-code text-xs text-[#221E1C]">
                        {c.transactionReference || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#2F6B48] whitespace-nowrap tabular-nums">
                        {formatIsoDateTime(c.confirmedAt || c.submittedAt)}
                      </td>
                      <td className="py-3.5 pl-4 text-right font-semibold text-[#2F6B48] tabular-nums whitespace-nowrap">
                        {formatInrPrice(c.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mt-5 space-y-3 lg:hidden">
              {confirmedList.map((c) => (
                <article
                  key={c.contributionId}
                  className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#221E1C]">{c.guestName}</p>
                      <p className="text-xs text-[#6E635C]">
                        {c.fundTitle} · {c.occasion || 'Wedding'}
                        {c.village ? ` · ${c.village}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold text-[#2F6B48] tabular-nums">
                        {formatInrPrice(c.amount)}
                      </p>
                      <p className="text-[11px] font-medium text-[#2F6B48]">
                        {CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-[#5E544E]">
                    UTR:{' '}
                    <span className="font-mono-code text-[#221E1C]">
                      {c.transactionReference || '—'}
                    </span>
                  </p>
                  {c.blessing && (
                    <p className="text-xs italic text-[#5E544E]">&ldquo;{c.blessing}&rdquo;</p>
                  )}
                  <p className="text-[11px] text-[#7A6E66] tabular-nums">
                    Confirmed {formatIsoDateTime(c.confirmedAt || c.submittedAt)}
                  </p>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Bulk Confirmation Modal */}
      {bulkModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-confirm-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-2 text-[#2F6B48]">
              <ShieldCheck className="w-5 h-5" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                Bulk Payment Confirmation
              </span>
            </div>
            <h3
              id="bulk-confirm-title"
              className="mt-2 font-display text-2xl font-semibold text-[#221E1C]"
            >
              Confirm {selectedIds.length}{' '}
              {selectedIds.length === 1 ? 'payment' : 'payments'}?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              You are about to mark <strong>{selectedIds.length}</strong> selected{' '}
              {selectedIds.length === 1 ? 'contribution' : 'contributions'} totalling{' '}
              <strong className="tabular-nums">{formatInrPrice(selectedTotalAmount)}</strong> as{' '}
              <strong>&ldquo;{CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE}&rdquo;</strong>. Please
              make sure you have verified these payments in your bank or UPI statement.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setBulkModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleConfirmSelectedBulk()}
                className="min-h-[42px] px-5 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-sm font-medium hover:bg-[#245639] cursor-pointer disabled:opacity-50"
              >
                {bulkBusy
                  ? 'Confirming…'
                  : `Confirm ${selectedIds.length} ${selectedIds.length === 1 ? 'Payment' : 'Payments'}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
