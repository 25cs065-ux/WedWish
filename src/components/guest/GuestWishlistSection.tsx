import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  Gift,
  RefreshCw,
} from 'lucide-react';
import { checkWeddingGiftConflict, reserveWeddingGift } from '../../lib/api';
import {
  GIFT_CATEGORIES,
  formatInrPrice,
  isSafeHttpUrl,
  type CheckGiftConflictResponse,
  type PublicGift,
} from '../../types/wedwish';
import { GiftConflictModal } from './GiftConflictModal';

interface GuestWishlistSectionProps {
  weddingId: string;
  gifts: PublicGift[];
  hideReservedGifts: boolean;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onGoToReservations: () => void;
  onSuggestAlternative?: (alternativeTitle: string) => void;
}

const CLIENT_FALLBACK_CONFLICT: CheckGiftConflictResponse = {
  success: true,
  aiAvailable: false,
  conflict: {
    level: 'none',
    matchingGift: null,
    reason: 'Gift conflict checking is temporarily unavailable. You can continue.',
    alternatives: [],
  },
};

export function GuestWishlistSection({
  weddingId,
  gifts,
  hideReservedGifts,
  loading,
  onRefresh,
  onGoToReservations,
  onSuggestAlternative,
}: GuestWishlistSectionProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [checkingGiftId, setCheckingGiftId] = useState<string | null>(null);
  const [reservingGiftId, setReservingGiftId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmedGiftTitle, setConfirmedGiftTitle] = useState<string | null>(null);

  // Phase 3 conflict preview modal state prior to atomic reservation
  const [pendingGift, setPendingGift] = useState<PublicGift | null>(null);
  const [conflictAnalysis, setConflictAnalysis] = useState<CheckGiftConflictResponse | null>(null);

  const filteredGifts = useMemo(() => {
    if (categoryFilter === 'ALL') return gifts;
    return gifts.filter((gift) => gift.category === categoryFilter);
  }, [gifts, categoryFilter]);

  const handleStartReserveFlow = async (gift: PublicGift) => {
    if (checkingGiftId || reservingGiftId || gift.status !== 'AVAILABLE') return;
    setCheckingGiftId(gift.giftId);
    setError(null);
    setConfirmedGiftTitle(null);

    try {
      // Compare this wishlist gift against OTHER gifts/reservations in this wedding (excluding itself).
      const analysis = await checkWeddingGiftConflict(weddingId, {
        title: gift.title,
        description: gift.description,
        category: gift.category,
        estimatedPrice: gift.estimatedPrice,
        excludeGiftId: gift.giftId,
      });
      setPendingGift(gift);
      setConflictAnalysis(analysis);
    } catch {
      // AI failure never blocks reservation — show fallback notice and allow guest to continue.
      setPendingGift(gift);
      setConflictAnalysis(CLIENT_FALLBACK_CONFLICT);
    } finally {
      setCheckingGiftId(null);
    }
  };

  const handleConfirmReservation = async () => {
    if (!pendingGift || reservingGiftId) return;
    const targetGift = pendingGift;
    const analysis = conflictAnalysis;
    const hadWarning =
      Boolean(analysis?.aiAvailable) &&
      (analysis?.conflict.level === 'duplicate' || analysis?.conflict.level === 'similar');

    setReservingGiftId(targetGift.giftId);
    setError(null);

    try {
      // Always execute the exact Phase 2 atomic server-side reservation transaction.
      const result = await reserveWeddingGift(weddingId, targetGift.giftId, {
        aiConflictLevel: analysis?.aiAvailable ? analysis.conflict.level : undefined,
        aiMatchingGift: analysis?.aiAvailable ? analysis.conflict.matchingGift : undefined,
        aiWarningAccepted: hadWarning ? true : undefined,
      });
      setPendingGift(null);
      setConflictAnalysis(null);
      setConfirmedGiftTitle(result.giftTitle || targetGift.title);
      await onRefresh();
    } catch (err) {
      setPendingGift(null);
      setConflictAnalysis(null);
      setError(
        err instanceof Error
          ? err.message
          : 'This gift could not be reserved right now. Please try again.',
      );
      // Always refresh wishlist after a conflict so stale availability clears immediately.
      await onRefresh();
    } finally {
      setReservingGiftId(null);
    }
  };

  const handlePickAnother = () => {
    if (reservingGiftId) return;
    setPendingGift(null);
    setConflictAnalysis(null);
  };

  const handleSelectAlternative = (alternativeTitle: string) => {
    setPendingGift(null);
    setConflictAnalysis(null);
    onSuggestAlternative?.(alternativeTitle);
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Wedding Wishlist
          </h2>
          <p className="mt-1 text-sm text-[#5E544E]">
            Reserve a gift you&apos;d like to bring or send so no two guests choose the same item.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      {confirmedGiftTitle && (
        <div className="mt-5 p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              You&apos;ve reserved <strong>{confirmedGiftTitle}</strong>! You can review or cancel
              it anytime under My Reservations.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToReservations}
            className="text-xs font-semibold underline underline-offset-2 text-[#2F6B48] whitespace-nowrap cursor-pointer"
          >
            View My Reservations
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {gifts.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <select
            aria-label="Filter gifts by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          >
            <option value="ALL">All Categories ({gifts.length})</option>
            {GIFT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {hideReservedGifts && (
            <p className="text-xs text-[#7A6E66]">Showing available gifts only</p>
          )}
        </div>
      )}

      {loading && gifts.length === 0 ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading wedding wishlist…</p>
        </div>
      ) : gifts.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <Gift className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">No gifts available right now</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            The couple may still be adding wishes or all current items have already been reserved.
            You can also suggest a thoughtful gift idea!
          </p>
        </div>
      ) : filteredGifts.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#6E635C]">
          No gifts found in this category.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredGifts.map((gift) => {
            const isAvailable = gift.status === 'AVAILABLE';
            const isReserved = gift.status === 'RESERVED';
            const isChecking = checkingGiftId === gift.giftId;
            const isReserving = reservingGiftId === gift.giftId;
            const safeImage = gift.imageUrl && isSafeHttpUrl(gift.imageUrl) ? gift.imageUrl : '';
            const safeProductUrl =
              gift.productUrl && isSafeHttpUrl(gift.productUrl) ? gift.productUrl : '';

            return (
              <article
                key={gift.giftId}
                className={`border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isReserved
                    ? 'border-[#E8E2DA] bg-[#FAF7F2]/40 opacity-85'
                    : 'border-[#E6DDD3] bg-[#FAF7F2]/70'
                }`}
              >
                <div className="space-y-3">
                  {safeImage && (
                    <div className="aspect-[16/10] w-full rounded-xl overflow-hidden border border-[#E6DDD3] bg-[#F5EFE7]">
                      <img
                        src={safeImage}
                        alt={gift.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#7A6E66]">{gift.category}</span>
                    <div className="flex items-center gap-2">
                      {gift.priority && (
                        <span className="text-xs font-medium text-[#9A784C]">
                          {gift.priority} Priority
                        </span>
                      )}
                      {isAvailable ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md border bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6] text-xs font-medium">
                          Available
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md border bg-[#F2F0EE] text-[#5E544E] border-[#DDD6CF] text-xs font-medium">
                          Already Reserved
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#221E1C] leading-snug">
                      {gift.title}
                    </h3>
                    {gift.estimatedPrice !== null && (
                      <p className="mt-1 text-sm font-semibold text-[#221E1C]">
                        Estimated {formatInrPrice(gift.estimatedPrice)}
                      </p>
                    )}
                  </div>

                  {gift.description && (
                    <p className="text-sm text-[#5E544E] leading-relaxed">{gift.description}</p>
                  )}

                  {safeProductUrl && (
                    <a
                      href={safeProductUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A784C] hover:text-[#221E1C] transition-colors"
                    >
                      <span>View Reference Product</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E8DFD4]">
                  {isAvailable ? (
                    <button
                      type="button"
                      onClick={() => void handleStartReserveFlow(gift)}
                      disabled={Boolean(checkingGiftId || reservingGiftId)}
                      className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {isChecking ? (
                        <>
                          <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                          <span>Checking for similar gifts…</span>
                        </>
                      ) : isReserving ? (
                        <>
                          <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                          <span>Reserving gift…</span>
                        </>
                      ) : (
                        <>
                          <BookmarkCheck className="w-4 h-4" />
                          <span>Reserve This Gift</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#EFE7DD] text-[#6E635C] text-sm font-medium flex items-center justify-center">
                      Already Reserved
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <GiftConflictModal
        open={Boolean(pendingGift && conflictAnalysis)}
        proposedTitle={pendingGift?.title || ''}
        analysis={conflictAnalysis}
        confirming={Boolean(reservingGiftId)}
        confirmLabel="Confirm Reservation"
        onProceed={() => void handleConfirmReservation()}
        onPickAnother={handlePickAnother}
        onSelectAlternative={onSuggestAlternative ? handleSelectAlternative : undefined}
      />
    </section>
  );
}
