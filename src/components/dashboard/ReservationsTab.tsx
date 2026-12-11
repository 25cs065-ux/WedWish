import { useState } from 'react';
import { AlertCircle, BookmarkCheck, CheckCircle2, Lock } from 'lucide-react';
import { updateCoupleGift } from '../../lib/api';
import {
  formatInrPrice,
  formatIsoDateTime,
  type CoupleReservationView,
  type ReservationStatus,
} from '../../types/wedwish';

interface ReservationsTabProps {
  weddingId: string;
  reservations: CoupleReservationView[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const RESERVATION_STATUS_META: Record<ReservationStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: 'Active Reservation',
    className: 'bg-[#F8EFE2] text-[#8A6332] border-[#E8D5B7]',
  },
  COMPLETED: {
    label: 'Gift Received',
    className: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-[#F2F0EE] text-[#6E635C] border-[#DDD6CF]',
  },
};

export function ReservationsTab({
  weddingId,
  reservations,
  loading,
  onRefresh,
}: ReservationsTabProps) {
  const [busyGiftId, setBusyGiftId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleMarkReceived = async (item: CoupleReservationView) => {
    if (busyGiftId) return;
    setBusyGiftId(item.giftId);
    setError(null);
    setNotice(null);
    try {
      await updateCoupleGift(weddingId, item.giftId, { status: 'COMPLETED' });
      setNotice(`Marked "${item.giftTitle}" as received from ${item.guestName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark gift as received.');
    } finally {
      setBusyGiftId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Gift Reservations
          </h2>
          <p className="mt-1 text-sm text-[#5E544E]">
            Track which gifts your guests have reserved and mark them completed once received.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-[#7A6E66] bg-[#FAF7F2] border border-[#E6DDD3] px-3 py-2 rounded-xl shrink-0">
          <Lock className="w-3.5 h-3.5 text-[#9A784C]" />
          <span>Private to couple only</span>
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

      {loading ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading reservations…</p>
        </div>
      ) : reservations.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <BookmarkCheck className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">No gift reservations yet</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            Once guests start reserving items from your wishlist, their reservation history will
            appear here privately for you and your partner.
          </p>
        </div>
      ) : (
        <div className="mt-6 divide-y divide-[#EFE7DD] border-t border-[#ECE3D8]">
          {reservations.map((res) => {
            const statusMeta = RESERVATION_STATUS_META[res.status] || RESERVATION_STATUS_META.ACTIVE;
            const isBusy = busyGiftId === res.giftId;

            return (
              <div
                key={res.reservationId}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    <span className="text-xs text-[#7A6E66]">
                      Reserved {formatIsoDateTime(res.reservedAt)}
                    </span>
                    {res.status === 'CANCELLED' && res.cancelledAt && (
                      <span className="text-xs text-[#8C7E75]">
                        · Cancelled {formatIsoDateTime(res.cancelledAt)}
                      </span>
                    )}
                  </div>

                  <p className="text-base font-semibold text-[#221E1C]">{res.giftTitle}</p>
                  <p className="text-xs text-[#5E544E]">
                    Reserved by <span className="font-medium text-[#221E1C]">{res.guestName}</span>
                    {' · '}
                    {res.giftCategory}
                    {res.giftEstimatedPrice !== null && (
                      <> · {formatInrPrice(res.giftEstimatedPrice)}</>
                    )}
                  </p>
                </div>

                {res.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => void handleMarkReceived(res)}
                    disabled={isBusy}
                    className="min-h-[40px] px-4 rounded-xl border border-[#CFE5D6] bg-[#EEF6F0] text-xs font-medium text-[#2F6B48] hover:bg-[#E1F0E5] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Updating…' : 'Mark Gift Received'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
