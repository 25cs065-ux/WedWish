import { useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  Heart,
  Lock,
  MessageSquareHeart,
  X,
} from 'lucide-react';
import { markReservationReceived, sendReservationThankYou } from '../../lib/api';
import {
  PRESET_THANK_YOU_MESSAGES,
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

export function ReservationsTab({
  weddingId,
  reservations,
  loading,
  onRefresh,
}: ReservationsTabProps) {
  const [busyReservationId, setBusyReservationId] = useState<string | null>(null);
  const [thankYouTarget, setThankYouTarget] = useState<CoupleReservationView | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>(PRESET_THANK_YOU_MESSAGES[0]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleMarkReceived = async (item: CoupleReservationView) => {
    if (busyReservationId) return;
    setBusyReservationId(item.reservationId);
    setError(null);
    setNotice(null);
    try {
      await markReservationReceived(weddingId, item.reservationId);
      setNotice(`Marked "${item.giftTitle}" as Received from ${item.guestName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark gift as received.');
    } finally {
      setBusyReservationId(null);
    }
  };

  const handleSendThankYou = async () => {
    if (!thankYouTarget || busyReservationId) return;
    setBusyReservationId(thankYouTarget.reservationId);
    setError(null);
    setNotice(null);
    try {
      await sendReservationThankYou(weddingId, thankYouTarget.reservationId, selectedPreset);
      setNotice(`Sent thank-you note to ${thankYouTarget.guestName} for "${thankYouTarget.giftTitle}".`);
      setThankYouTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send thank-you message.');
    } finally {
      setBusyReservationId(null);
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
            Guest gift reservations are accepted immediately as &ldquo;Planned with love&rdquo;.
            Mark a gift as Received once it arrives, or send a warm thank-you message.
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
            Once guests reserve items from your wishlist, their planned gifts will appear here
            privately for you and your partner.
          </p>
        </div>
      ) : (
        <div className="mt-6 divide-y divide-[#EFE7DD] border-t border-[#ECE3D8]">
          {reservations.map((res) => {
            const statusMeta =
              RESERVATION_STATUS_META[res.status] || RESERVATION_STATUS_META.PLANNED_WITH_LOVE;
            const isBusy = busyReservationId === res.reservationId;

            return (
              <div
                key={res.reservationId}
                className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    <span className="text-xs text-[#7A6E66]">
                      Planned {formatIsoDateTime(res.reservedAt)}
                    </span>
                    {res.status === 'RECEIVED' && res.receivedAt && (
                      <span className="text-xs text-[#2F6B48]">
                        · Received {formatIsoDateTime(res.receivedAt)}
                      </span>
                    )}
                    {res.status === 'CANCELLED' && res.cancelledAt && (
                      <span className="text-xs text-[#8C7E75]">
                        · Cancelled {formatIsoDateTime(res.cancelledAt)}
                      </span>
                    )}
                  </div>

                  <p className="text-base font-semibold text-[#221E1C]">{res.giftTitle}</p>
                  <p className="text-xs text-[#5E544E]">
                    Planned by <span className="font-medium text-[#221E1C]">{res.guestName}</span>
                    {' · '}
                    {res.giftCategory}
                    {res.giftEstimatedPrice !== null && (
                      <> · {formatInrPrice(res.giftEstimatedPrice)}</>
                    )}
                  </p>

                  {res.thankYouMessage && (
                    <div className="mt-2 p-3 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] text-xs text-[#5E544E] flex items-start gap-2">
                      <Heart className="w-3.5 h-3.5 text-[#B08389] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-medium text-[#221E1C]">Thank-you sent: </span>
                        <span>&ldquo;{res.thankYouMessage}&rdquo;</span>
                      </div>
                    </div>
                  )}
                </div>

                {res.status !== 'CANCELLED' && (
                  <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
                    {res.status === 'PLANNED_WITH_LOVE' && (
                      <button
                        type="button"
                        onClick={() => void handleMarkReceived(res)}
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
                        setSelectedPreset(res.thankYouMessage || PRESET_THANK_YOU_MESSAGES[0]);
                        setThankYouTarget(res);
                      }}
                      disabled={isBusy}
                      className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <MessageSquareHeart className="w-3.5 h-3.5 text-[#9A784C]" />
                      <span>{res.thankYouMessage ? 'Update Thank-You' : 'Send Thank-You'}</span>
                    </button>
                  </div>
                )}
              </div>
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
          aria-labelledby="res-thankyou-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE3D8]">
              <div>
                <p className="text-xs font-medium text-[#9A784C]">Preset Thank-You Note</p>
                <h3
                  id="res-thankyou-title"
                  className="font-display text-2xl font-semibold text-[#221E1C]"
                >
                  Thank {thankYouTarget.guestName}
                </h3>
                <p className="mt-0.5 text-xs text-[#6E635C]">
                  For &ldquo;{thankYouTarget.giftTitle}&rdquo;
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
                      name="preset-thank-you-res"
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
                disabled={busyReservationId === thankYouTarget.reservationId}
                onClick={() => void handleSendThankYou()}
                className="min-h-[42px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
              >
                {busyReservationId === thankYouTarget.reservationId
                  ? 'Sending…'
                  : 'Send Thank-You'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
