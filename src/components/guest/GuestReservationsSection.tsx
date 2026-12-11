import { useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import { cancelGuestReservation } from '../../lib/api';
import {
  formatInrPrice,
  formatIsoDateTime,
  isSafeHttpUrl,
  type GuestReservationView,
  type ReservationStatus,
} from '../../types/wedwish';

interface GuestReservationsSectionProps {
  weddingId: string;
  reservations: GuestReservationView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onBrowseWishlist: () => void;
}

const STATUS_BADGES: Record<ReservationStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: 'Reserved by You',
    className: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  },
  COMPLETED: {
    label: 'Received by Couple',
    className: 'bg-[#F2F0EE] text-[#4E4641] border-[#DDD6CF]',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-[#FDF2F2] text-[#8F2D2D] border-[#EBCACA]',
  },
};

export function GuestReservationsSection({
  weddingId,
  reservations,
  loading,
  onRefresh,
  onBrowseWishlist,
}: GuestReservationsSectionProps) {
  const [confirmTarget, setConfirmTarget] = useState<GuestReservationView | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleConfirmCancel = async () => {
    if (!confirmTarget || cancellingId) return;
    setCancellingId(confirmTarget.reservationId);
    setError(null);
    setNotice(null);

    try {
      await cancelGuestReservation(weddingId, confirmTarget.reservationId);
      setNotice(
        `Your reservation for "${confirmTarget.giftTitle}" has been cancelled. The gift is available on the wishlist again.`,
      );
      setConfirmTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel reservation.');
      setConfirmTarget(null);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="pb-6 border-b border-[#ECE3D8]">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
          My Reservations
        </h2>
        <p className="mt-1 text-sm text-[#5E544E]">
          Only you and the couple can see your reserved gifts. If your plans change, you can
          release a gift back to the wishlist here.
        </p>
      </div>

      {notice && (
        <div className="mt-5 p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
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

      {loading && reservations.length === 0 ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading your reservations…</p>
        </div>
      ) : reservations.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <BookmarkCheck className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">You haven&apos;t reserved a gift yet</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            Explore the couple&apos;s wishlist to reserve a gift you&apos;d like to celebrate them
            with.
          </p>
          <button
            type="button"
            onClick={onBrowseWishlist}
            className="mt-6 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer"
          >
            Browse Gift Wishlist
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {reservations.map((item) => {
            const statusMeta = STATUS_BADGES[item.status] || STATUS_BADGES.ACTIVE;
            const safeProductUrl =
              item.giftProductUrl && isSafeHttpUrl(item.giftProductUrl) ? item.giftProductUrl : '';
            const canCancel = item.status === 'ACTIVE' && item.giftStatus !== 'COMPLETED';

            return (
              <article
                key={item.reservationId}
                className="border border-[#E6DDD3] rounded-2xl bg-[#FAF7F2]/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    <span className="text-xs text-[#7A6E66]">
                      Reserved {formatIsoDateTime(item.reservedAt)}
                    </span>
                    {item.status === 'CANCELLED' && item.cancelledAt && (
                      <span className="text-xs text-[#8C7E75]">
                        · Cancelled {formatIsoDateTime(item.cancelledAt)}
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                    {item.giftTitle}
                  </h3>
                  <p className="text-xs text-[#6E635C]">
                    {item.giftCategory}
                    {item.giftEstimatedPrice !== null && (
                      <>
                        {' · '}
                        <span className="font-medium text-[#221E1C]">
                          {formatInrPrice(item.giftEstimatedPrice)}
                        </span>
                      </>
                    )}
                  </p>

                  {safeProductUrl && (
                    <a
                      href={safeProductUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-[#9A784C] hover:text-[#221E1C]"
                    >
                      <span>View Reference Product</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="shrink-0">
                  {canCancel ? (
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(item)}
                      disabled={Boolean(cancellingId)}
                      className="min-h-[42px] px-4 rounded-xl border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F8E3E3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel Reservation</span>
                    </button>
                  ) : item.status === 'COMPLETED' ? (
                    <p className="text-xs text-[#6E635C]">Marked received by the couple</p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Cancellation Confirmation Dialog */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-res-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <h3
              id="cancel-res-title"
              className="font-display text-2xl font-semibold text-[#221E1C]"
            >
              Cancel this gift reservation?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              Your reservation for <strong>&ldquo;{confirmTarget.giftTitle}&rdquo;</strong> will be
              cancelled and the gift will become available for other wedding guests to reserve.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                disabled={Boolean(cancellingId)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                Keep Reservation
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel()}
                disabled={Boolean(cancellingId)}
                className="min-h-[42px] px-4 rounded-xl bg-[#8F2D2D] text-[#FAF7F2] text-sm font-medium hover:bg-[#762424] cursor-pointer disabled:opacity-60"
              >
                {cancellingId ? 'Cancelling…' : 'Yes, Cancel Reservation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
