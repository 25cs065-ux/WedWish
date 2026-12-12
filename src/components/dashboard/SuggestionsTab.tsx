import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Heart,
  Lightbulb,
  MessageSquareHeart,
  X,
} from 'lucide-react';
import { markSuggestionReceived, sendSuggestionThankYou } from '../../lib/api';
import {
  PRESET_THANK_YOU_MESSAGES,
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
  PLANNED_WITH_LOVE: {
    label: 'Planned with love',
    className: 'bg-[#F8EFE2] text-[#8A6332] border-[#E8D5B7]',
  },
  RECEIVED: {
    label: 'Received',
    className: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  },
  CANCELLED: {
    label: 'Cancelled',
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
  const [thankYouTarget, setThankYouTarget] = useState<CoupleSuggestionView | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>(PRESET_THANK_YOU_MESSAGES[0]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleMarkReceived = async (suggestion: CoupleSuggestionView) => {
    if (busyId) return;
    setBusyId(suggestion.suggestionId);
    setError(null);
    setNotice(null);

    try {
      await markSuggestionReceived(weddingId, suggestion.suggestionId);
      setNotice(`Marked "${suggestion.giftName}" as Received from ${suggestion.suggestedByName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark gift as received.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendThankYou = async () => {
    if (!thankYouTarget || busyId) return;
    setBusyId(thankYouTarget.suggestionId);
    setError(null);
    setNotice(null);

    try {
      await sendSuggestionThankYou(weddingId, thankYouTarget.suggestionId, selectedPreset);
      setNotice(
        `Sent thank-you note to ${thankYouTarget.suggestedByName} for "${thankYouTarget.giftName}".`,
      );
      setThankYouTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send thank-you message.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="pb-6 border-b border-[#ECE3D8]">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
          Guest-Planned Gifts
        </h2>
        <p className="mt-1 text-sm text-[#5E544E]">
          Thoughtful gifts guests chose outside your wishlist are accepted automatically as
          &ldquo;Planned with love&rdquo;. Mark them Received when they arrive or send a preset
          thank-you note.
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
          <p className="text-sm text-[#6E635C]">Loading guest-planned gifts…</p>
        </div>
      ) : suggestions.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <Lightbulb className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">No guest-planned gifts yet</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            When guests plan a gift of their own choice through your invitation page, it will appear
            here automatically.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {suggestions.map((item) => {
            const statusStyle =
              SUGGESTION_STATUS_STYLES[item.status] || SUGGESTION_STATUS_STYLES.PLANNED_WITH_LOVE;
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
                        Planned by{' '}
                        <span className="font-medium text-[#221E1C]">{item.suggestedByName}</span>
                      </span>
                      <span className="text-xs text-[#8C7E75]">
                        · {formatIsoDateTime(item.createdAt)}
                      </span>
                      {item.status === 'RECEIVED' && item.receivedAt && (
                        <span className="text-xs text-[#2F6B48]">
                          · Received {formatIsoDateTime(item.receivedAt)}
                        </span>
                      )}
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
                        <span>View Reference Product Link</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    {item.thankYouMessage && (
                      <div className="mt-2 p-3 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3] text-xs text-[#5E544E] flex items-start gap-2">
                        <Heart className="w-3.5 h-3.5 text-[#B08389] shrink-0 mt-0.5" />
                        <div>
                          <span className="font-medium text-[#221E1C]">Thank-you sent: </span>
                          <span>&ldquo;{item.thankYouMessage}&rdquo;</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {item.status !== 'CANCELLED' && (
                    <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
                      {item.status === 'PLANNED_WITH_LOVE' && (
                        <button
                          type="button"
                          onClick={() => void handleMarkReceived(item)}
                          disabled={isBusy}
                          className="min-h-[40px] px-4 rounded-xl border border-[#CFE5D6] bg-[#EEF6F0] text-xs font-medium text-[#2F6B48] hover:bg-[#E1F0E5] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Updating…' : 'Mark Received'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPreset(item.thankYouMessage || PRESET_THANK_YOU_MESSAGES[0]);
                          setThankYouTarget(item);
                        }}
                        disabled={isBusy}
                        className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <MessageSquareHeart className="w-3.5 h-3.5 text-[#9A784C]" />
                        <span>{item.thankYouMessage ? 'Update Thank-You' : 'Send Thank-You'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Preset Thank-You Modal */}
      {thankYouTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sug-thankyou-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE3D8]">
              <div>
                <p className="text-xs font-medium text-[#9A784C]">Preset Thank-You Note</p>
                <h3
                  id="sug-thankyou-title"
                  className="font-display text-2xl font-semibold text-[#221E1C]"
                >
                  Thank {thankYouTarget.suggestedByName}
                </h3>
                <p className="mt-0.5 text-xs text-[#6E635C]">
                  For &ldquo;{thankYouTarget.giftName}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setThankYouTarget(null)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[#6E635C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {PRESET_THANK_YOU_MESSAGES.map((preset) => {
                const active = selectedPreset === preset;
                return (
                  <label
                    key={preset}
                    className={`block p-3.5 rounded-xl border text-sm leading-relaxed cursor-pointer transition-colors ${
                      active
                        ? 'border-[#221E1C] bg-[#FAF7F2] text-[#221E1C]'
                        : 'border-[#E6DDD3] bg-[#FFFDFA] text-[#5E544E] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="preset-thank-you-sug"
                      value={preset}
                      checked={active}
                      onChange={() => setSelectedPreset(preset)}
                      className="sr-only"
                    />
                    <span>&ldquo;{preset}&rdquo;</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setThankYouTarget(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === thankYouTarget.suggestionId}
                onClick={() => void handleSendThankYou()}
                className="min-h-[42px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
              >
                {busyId === thankYouTarget.suggestionId ? 'Sending…' : 'Send Thank-You'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
