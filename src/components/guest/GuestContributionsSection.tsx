import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  HeartHandshake,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import {
  downloadGuestContributionReceiptPdf,
  submitGuestTransactionReference,
} from '../../lib/api';
import {
  CONTRIBUTION_GUEST_MESSAGES,
  CONTRIBUTION_STATUS_LABELS,
  VALIDATION_RULES,
  formatInrPrice,
  formatIsoDateTime,
  type GuestContributionView,
} from '../../types/wedwish';

interface GuestContributionsSectionProps {
  weddingId: string;
  contributions: GuestContributionView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onBrowseFunds: () => void;
}

export function GuestContributionsSection({
  weddingId,
  contributions,
  loading,
  onRefresh,
  onBrowseFunds,
}: GuestContributionsSectionProps) {
  const [activeUtrId, setActiveUtrId] = useState<string | null>(null);
  const [utrDraft, setUtrDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleFinishUtr = async (event: FormEvent, contributionId: string) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);

    const clean = utrDraft.trim();
    if (
      clean.length < VALIDATION_RULES.UTR_MIN ||
      clean.length > VALIDATION_RULES.UTR_MAX ||
      !VALIDATION_RULES.UTR_PATTERN.test(clean)
    ) {
      setError(
        `Please enter a valid UPI Transaction Reference / UTR (${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} alphanumeric characters).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitGuestTransactionReference(weddingId, contributionId, clean);
      setNotice(
        res.message ||
          'Your transaction reference has been updated and is awaiting a payment check by the couple.',
      );
      setActiveUtrId(null);
      setUtrDraft('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit UTR reference.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadReceipt = async (contributionId: string) => {
    if (downloadingId) return;
    setDownloadingId(contributionId);
    setError(null);
    try {
      await downloadGuestContributionReceiptPdf(weddingId, contributionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <p className="text-xs font-medium text-[#9A784C] mb-1">Private Guest History</p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            My Shagun Contributions
          </h2>
          <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
            Track the live payment status of your Shagun blessings and download your personal
            receipt anytime. Only you and the couple can view your records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-2 self-start cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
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

      {contributions.length === 0 ? (
        <div className="mt-8 py-12 text-center px-4">
          <HeartHandshake className="w-8 h-8 text-[#B69B74] mx-auto mb-3" />
          <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
            No Shagun contributions yet
          </h3>
          <p className="mt-2 text-sm text-[#6E635C] max-w-md mx-auto">
            When you contribute towards one of the couple&apos;s Dream Funds, your submission,
            live status, and downloadable receipt will appear here.
          </p>
          <button
            type="button"
            onClick={onBrowseFunds}
            className="mt-6 min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer"
          >
            Browse Dream Funds
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {contributions.map((item) => {
            const isReceived = item.status === 'RECEIVED_WITH_LOVE';
            const isRecheck = item.status === 'PLEASE_RECHECK';
            const isAwaiting = item.status === 'AWAITING_PAYMENT_CHECK';
            const canSubmitOrUpdateUtr =
              isRecheck || (isAwaiting && !item.hasTransactionReference);
            const isEditingUtr = activeUtrId === item.contributionId;
            const isDownloading = downloadingId === item.contributionId;

            return (
              <article
                key={item.contributionId}
                className="p-5 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                      {item.fundTitle}
                    </h3>
                    <p className="text-xs text-[#7A6E66] tabular-nums">
                      {item.occasion || 'Wedding'}
                      {item.village ? ` · ${item.village}` : ''}
                      {' · Submitted '}
                      {formatIsoDateTime(item.submittedAt)}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xl font-semibold text-[#221E1C] tabular-nums">
                      {formatInrPrice(item.amount)}
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-semibold inline-flex items-center gap-1 ${
                        isReceived
                          ? 'text-[#2F6B48]'
                          : isRecheck
                            ? 'text-[#8C6226]'
                            : 'text-[#7A5E35]'
                      }`}
                    >
                      {isReceived ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE}</span>
                        </>
                      ) : isRecheck ? (
                        <>
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>{CONTRIBUTION_STATUS_LABELS.PLEASE_RECHECK}</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          <span>{CONTRIBUTION_STATUS_LABELS.AWAITING_PAYMENT_CHECK}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Live Guest Status Message */}
                <div
                  className={`p-3.5 rounded-xl border text-xs sm:text-sm leading-relaxed ${
                    isReceived
                      ? 'bg-[#EEF6F0] border-[#CFE5D6] text-[#2F6B48]'
                      : isRecheck
                        ? 'bg-[#FBF4E7] border-[#E6D4B5] text-[#6F4E1E]'
                        : 'bg-[#FFFDFA] border-[#E6DDD3] text-[#5E544E]'
                  }`}
                >
                  {isReceived
                    ? CONTRIBUTION_GUEST_MESSAGES.RECEIVED_WITH_LOVE
                    : isRecheck
                      ? CONTRIBUTION_GUEST_MESSAGES.PLEASE_RECHECK
                      : CONTRIBUTION_GUEST_MESSAGES.AWAITING_PAYMENT_CHECK}
                </div>

                <div className="pt-2 border-t border-[#E6DDD3] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#5E544E]">
                  <p>
                    UPI Reference / UTR:{' '}
                    <span className="font-mono-code text-[#221E1C]">
                      {item.transactionReference || item.transactionReferenceMasked || 'Not submitted yet'}
                    </span>
                  </p>
                  <p>
                    WedWish Ref:{' '}
                    <span className="font-mono-code text-[#5E544E]">{item.paymentReference}</span>
                  </p>
                </div>

                {item.blessing && (
                  <p className="text-sm text-[#5E544E] italic">&ldquo;{item.blessing}&rdquo;</p>
                )}

                {/* Resubmit UTR Form (Only when Please recheck or initial UTR not yet provided; Amount immutable) */}
                {canSubmitOrUpdateUtr && isEditingUtr && (
                  <form
                    onSubmit={(e) => void handleFinishUtr(e, item.contributionId)}
                    className="p-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] space-y-2.5"
                  >
                    <p className="text-xs text-[#5E544E]">
                      {isRecheck
                        ? `Update only the UPI Transaction Reference for your ${formatInrPrice(item.amount)} contribution (amount cannot be changed):`
                        : `Enter the UPI Transaction Reference for your ${formatInrPrice(item.amount)} contribution:`}
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        minLength={VALIDATION_RULES.UTR_MIN}
                        maxLength={VALIDATION_RULES.UTR_MAX}
                        value={utrDraft}
                        onChange={(e) => setUtrDraft(e.target.value)}
                        placeholder="Enter UPI UTR (e.g., 432198765432)"
                        className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="min-h-[42px] px-4 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? 'Sending…' : isRecheck ? 'Resend Reference' : 'Submit UTR'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveUtrId(null)}
                        className="min-h-[42px] px-3 rounded-xl border border-[#D8CBBF] text-xs text-[#5E544E] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Action Footer: Receipt Download + Edit UTR (when allowed) */}
                <div className="pt-2 border-t border-[#E6DDD3] flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadReceipt(item.contributionId)}
                    disabled={isDownloading}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-[#9A784C]" />
                    <span>{isDownloading ? 'Preparing Receipt…' : 'Download Receipt (PDF)'}</span>
                  </button>

                  {canSubmitOrUpdateUtr && !isEditingUtr && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveUtrId(item.contributionId);
                        setUtrDraft(item.transactionReference || '');
                        setError(null);
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-xs font-medium hover:bg-[#3A3330] cursor-pointer"
                    >
                      {isRecheck ? 'Update Transaction Reference' : 'Enter UPI Reference / UTR'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
