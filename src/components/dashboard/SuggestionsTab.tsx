import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  X,
} from 'lucide-react';
import { reviewCoupleSuggestion } from '../../lib/api';
import {
  formatInrPrice,
  formatIsoDateTime,
  isSafeHttpUrl,
  type CoupleSuggestionView,
  type SuggestionStatus,
} from '../../types/wedwish';

interface SuggestionsTabProps {
  weddingId: string;
  suggestions: CoupleSuggestionView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const SUGGESTION_STATUS_STYLES: Record<SuggestionStatus, { label: string; className: string }> = {
  PENDING: {
    label: 'Pending Review',
    className: 'bg-[#F8EFE2] text-[#8A6332] border-[#E8D5B7]',
  },
  APPROVED: {
    label: 'Approved · Added to Wishlist',
    className: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  },
  REJECTED: {
    label: 'Rejected',
    className: 'bg-[#F2F0EE] text-[#6E635C] border-[#DDD6CF]',
  },
};

export function SuggestionsTab({
  weddingId,
  suggestions,
  loading,
  onRefresh,
}: SuggestionsTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDecision = async (
    suggestion: CoupleSuggestionView,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    if (busyId) return;
    setBusyId(suggestion.suggestionId);
    setError(null);
    setNotice(null);

    try {
      await reviewCoupleSuggestion(weddingId, suggestion.suggestionId, decision);
      setNotice(
        decision === 'APPROVED'
          ? `Approved "${suggestion.giftName}" and added it to your wishlist.`
          : `Declined suggestion "${suggestion.giftName}".`,
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review suggestion.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="pb-6 border-b border-[#ECE3D8]">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
          Guest Suggestions
        </h2>
        <p className="mt-1 text-sm text-[#5E544E]">
          Review gift ideas suggested by your wedding guests. Approving a suggestion automatically
          adds it to your wishlist as an available gift.
        </p>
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

      {loading ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading guest suggestions…</p>
        </div>
      ) : suggestions.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <Lightbulb className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">No guest suggestions yet</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            When guests submit thoughtful gift ideas through your wedding invitation page, they will
            appear here for your review.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {suggestions.map((item) => {
            const statusStyle =
              SUGGESTION_STATUS_STYLES[item.status] || SUGGESTION_STATUS_STYLES.PENDING;
            const safeUrl =
              item.productUrl && isSafeHttpUrl(item.productUrl) ? item.productUrl : '';
            const isBusy = busyId === item.suggestionId;

            return (
              <article
                key={item.suggestionId}
                className="border border-[#E6DDD3] rounded-2xl bg-[#FAF7F2]/55 p-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusStyle.className}`}
                      >
                        {statusStyle.label}
                      </span>
                      <span className="text-xs text-[#7A6E66]">
                        Suggested by{' '}
                        <span className="font-medium text-[#221E1C]">{item.suggestedByName}</span>
                      </span>
                      <span className="text-xs text-[#8C7E75]">
                        · {formatIsoDateTime(item.createdAt)}
                      </span>
                    </div>

                    <h3 className="text-lg font-semibold text-[#221E1C]">{item.giftName}</h3>
                    <p className="text-xs text-[#6E635C]">
                      {item.category}
                      {item.estimatedPrice !== null && (
                        <>
                          {' · '}
                          <span className="font-medium text-[#221E1C]">
                            {formatInrPrice(item.estimatedPrice)}
                          </span>
                        </>
                      )}
                    </p>

                    {item.description && (
                      <p className="pt-1 text-sm text-[#5E544E] leading-relaxed">
                        {item.description}
                      </p>
                    )}

                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-[#9A784C] hover:text-[#221E1C]"
                      >
                        <span>View Suggested Product Link</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {item.status === 'PENDING' && (
                    <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDecision(item, 'APPROVED')}
                        disabled={isBusy}
                        className="min-h-[40px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-xs font-medium hover:bg-[#3A3330] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'Processing…' : 'Approve & Add to Wishlist'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecision(item, 'REJECTED')}
                        disabled={isBusy}
                        className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#6E635C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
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
