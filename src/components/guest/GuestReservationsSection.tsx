import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  Heart,
  Pencil,
  X,
  XCircle,
} from 'lucide-react';
import {
  cancelGuestReservation,
  cancelGuestSuggestion,
  updateGuestSuggestion,
} from '../../lib/api';
import {
  GIFT_CATEGORIES,
  formatInrPrice,
  formatIsoDateTime,
  isSafeHttpUrl,
  type GiftCategory,
  type GiftSuggestion,
  type GuestReservationView,
  type ReservationStatus,
} from '../../types/wedwish';

interface GuestReservationsSectionProps {
  weddingId: string;
  reservations: GuestReservationView[];
  suggestions: GiftSuggestion[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onBrowseWishlist: () => void;
}

const STATUS_BADGES: Record<ReservationStatus, { label: string; className: string }> = {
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

export function GuestReservationsSection({
  weddingId,
  reservations,
  suggestions,
  loading,
  onRefresh,
  onBrowseWishlist,
}: GuestReservationsSectionProps) {
  const [confirmCancelRes, setConfirmCancelRes] = useState<GuestReservationView | null>(null);
  const [confirmCancelSug, setConfirmCancelSug] = useState<GiftSuggestion | null>(null);

  const [editingSug, setEditingSug] = useState<GiftSuggestion | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<GiftCategory>('Home & Kitchen');
  const [editPrice, setEditPrice] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openEditSuggestion = (sug: GiftSuggestion) => {
    setEditingSug(sug);
    setEditName(sug.giftName);
    setEditCategory(sug.category);
    setEditPrice(sug.estimatedPrice !== null ? String(sug.estimatedPrice) : '');
    setEditDescription(sug.description || '');
    setEditUrl(sug.productUrl || '');
    setError(null);
  };

  const handleSaveSuggestionEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingSug || savingEdit) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setError('Please enter a gift name.');
      return;
    }

    let parsedPrice: number | null = null;
    if (editPrice.trim() !== '') {
      const numeric = Number(editPrice);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setError('Estimated budget must be a valid non-negative number.');
        return;
      }
      parsedPrice = Math.round(numeric);
    }

    if (editUrl.trim() && !isSafeHttpUrl(editUrl)) {
      setError('Product link must start with https:// or http://.');
      return;
    }

    setSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      await updateGuestSuggestion(weddingId, editingSug.suggestionId, {
        giftName: trimmedName,
        category: editCategory,
        estimatedPrice: parsedPrice,
        description: editDescription.trim(),
        productUrl: editUrl.trim(),
      });
      setNotice(`Updated your gift plan "${trimmedName}".`);
      setEditingSug(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update gift plan.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmCancelRes = async (redirectToWishlist: boolean) => {
    if (!confirmCancelRes || busyId) return;
    setBusyId(confirmCancelRes.reservationId);
    setError(null);
    setNotice(null);

    try {
      await cancelGuestReservation(weddingId, confirmCancelRes.reservationId);
      setNotice(
        `Your reservation for "${confirmCancelRes.giftTitle}" has been cancelled. The gift is available on the wishlist again.`,
      );
      setConfirmCancelRes(null);
      await onRefresh();
      if (redirectToWishlist) {
        onBrowseWishlist();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel gift plan.');
      setConfirmCancelRes(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCancelSug = async () => {
    if (!confirmCancelSug || busyId) return;
    setBusyId(confirmCancelSug.suggestionId);
    setError(null);
    setNotice(null);

    try {
      await cancelGuestSuggestion(weddingId, confirmCancelSug.suggestionId);
      setNotice(`Cancelled your gift plan "${confirmCancelSug.giftName}".`);
      setConfirmCancelSug(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel gift plan.');
      setConfirmCancelSug(null);
    } finally {
      setBusyId(null);
    }
  };

  const hasAny = reservations.length > 0 || suggestions.length > 0;

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="pb-6 border-b border-[#ECE3D8]">
        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
          My Gift Plans
        </h2>
        <p className="mt-1 text-sm text-[#5E544E]">
          View your reserved wishlist gifts and custom gift plans. You can edit or cancel any gift
          plan while its status is &ldquo;Planned with love&rdquo;.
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

      {loading && !hasAny ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading your gift plans…</p>
        </div>
      ) : !hasAny ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <BookmarkCheck className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">No gift plans yet</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            Explore the couple&apos;s wishlist to reserve a gift, or plan a thoughtful custom gift
            of your own.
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
        <div className="mt-6 space-y-6">
          {/* Wishlist Gift Reservations */}
          {reservations.length > 0 && (
            <div className="space-y-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#9A784C]">
                Wishlist Reservations ({reservations.length})
              </h3>
              {reservations.map((item) => {
                const statusMeta = STATUS_BADGES[item.status] || STATUS_BADGES.PLANNED_WITH_LOVE;
                const safeProductUrl =
                  item.giftProductUrl && isSafeHttpUrl(item.giftProductUrl)
                    ? item.giftProductUrl
                    : '';
                const canModify =
                  item.status === 'PLANNED_WITH_LOVE' && item.giftStatus !== 'COMPLETED';

                return (
                  <article
                    key={item.reservationId}
                    className="border border-[#E6DDD3] rounded-2xl bg-[#FAF7F2]/60 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="text-xs text-[#7A6E66]">
                          Planned {formatIsoDateTime(item.reservedAt)}
                        </span>
                        {item.status === 'RECEIVED' && item.receivedAt && (
                          <span className="text-xs text-[#2F6B48]">
                            · Received {formatIsoDateTime(item.receivedAt)}
                          </span>
                        )}
                        {item.status === 'CANCELLED' && item.cancelledAt && (
                          <span className="text-xs text-[#8C7E75]">
                            · Cancelled {formatIsoDateTime(item.cancelledAt)}
                          </span>
                        )}
                      </div>

                      <h4 className="font-display text-2xl font-semibold text-[#221E1C]">
                        {item.giftTitle}
                      </h4>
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

                      {item.thankYouMessage && (
                        <div className="mt-2 p-3 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3] text-xs text-[#5E544E] flex items-start gap-2">
                          <Heart className="w-3.5 h-3.5 text-[#B08389] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-medium text-[#221E1C]">Message from the couple</p>
                            <p className="mt-0.5">&ldquo;{item.thankYouMessage}&rdquo;</p>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      {canModify ? (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelRes(item)}
                          disabled={Boolean(busyId)}
                          className="min-h-[40px] px-4 rounded-xl border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F8E3E3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Change / Cancel Plan</span>
                        </button>
                      ) : item.status === 'RECEIVED' ? (
                        <p className="text-xs font-medium text-[#2F6B48]">Received by the couple</p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Custom Gift Plans (Suggestions) */}
          {suggestions.length > 0 && (
            <div className="space-y-3.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#9A784C]">
                My Custom Gift Plans ({suggestions.length})
              </h3>
              {suggestions.map((sug) => {
                const statusMeta = STATUS_BADGES[sug.status] || STATUS_BADGES.PLANNED_WITH_LOVE;
                const safeUrl =
                  sug.productUrl && isSafeHttpUrl(sug.productUrl) ? sug.productUrl : '';
                const canModify = sug.status === 'PLANNED_WITH_LOVE';

                return (
                  <article
                    key={sug.suggestionId}
                    className="border border-[#E6DDD3] rounded-2xl bg-[#FAF7F2]/60 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="text-xs text-[#7A6E66]">
                          Planned {formatIsoDateTime(sug.createdAt)}
                        </span>
                        {sug.status === 'RECEIVED' && sug.receivedAt && (
                          <span className="text-xs text-[#2F6B48]">
                            · Received {formatIsoDateTime(sug.receivedAt)}
                          </span>
                        )}
                      </div>

                      <h4 className="font-display text-2xl font-semibold text-[#221E1C]">
                        {sug.giftName}
                      </h4>
                      <p className="text-xs text-[#6E635C]">
                        {sug.category}
                        {sug.estimatedPrice !== null && (
                          <>
                            {' · '}
                            <span className="font-medium text-[#221E1C]">
                              {formatInrPrice(sug.estimatedPrice)}
                            </span>
                          </>
                        )}
                      </p>

                      {sug.description && (
                        <p className="text-sm text-[#5E544E] leading-relaxed">{sug.description}</p>
                      )}

                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 pt-1 text-xs font-medium text-[#9A784C] hover:text-[#221E1C]"
                        >
                          <span>View Product Link</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {sug.thankYouMessage && (
                        <div className="mt-2 p-3 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3] text-xs text-[#5E544E] flex items-start gap-2">
                          <Heart className="w-3.5 h-3.5 text-[#B08389] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-medium text-[#221E1C]">Message from the couple</p>
                            <p className="mt-0.5">&ldquo;{sug.thankYouMessage}&rdquo;</p>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      {canModify ? (
                        <div className="flex flex-wrap sm:flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => openEditSuggestion(sug)}
                            disabled={Boolean(busyId)}
                            className="min-h-[38px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit Plan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelSug(sug)}
                            disabled={Boolean(busyId)}
                            className="min-h-[38px] px-3.5 rounded-xl border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F8E3E3] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel Plan</span>
                          </button>
                        </div>
                      ) : sug.status === 'RECEIVED' ? (
                        <p className="text-xs font-medium text-[#2F6B48]">Received by the couple</p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Cancel / Change Wishlist Reservation Dialog */}
      {confirmCancelRes && (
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
              Change or cancel gift plan?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              Your plan for <strong>&ldquo;{confirmCancelRes.giftTitle}&rdquo;</strong> will be
              cancelled and the gift will become available for other guests on the wishlist.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCancelRes(null)}
                disabled={Boolean(busyId)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                Keep Plan
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancelRes(true)}
                disabled={Boolean(busyId)}
                className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-60"
              >
                Cancel &amp; Pick Another
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancelRes(false)}
                disabled={Boolean(busyId)}
                className="min-h-[42px] px-4 rounded-xl bg-[#8F2D2D] text-[#FAF7F2] text-sm font-medium hover:bg-[#762424] cursor-pointer disabled:opacity-60"
              >
                {busyId ? 'Cancelling…' : 'Cancel Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Custom Gift Plan Dialog */}
      {confirmCancelSug && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Cancel custom gift plan?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              Your planned gift <strong>&ldquo;{confirmCancelSug.giftName}&rdquo;</strong> will be
              marked as cancelled.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCancelSug(null)}
                disabled={Boolean(busyId)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] cursor-pointer"
              >
                Keep Plan
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancelSug()}
                disabled={Boolean(busyId)}
                className="min-h-[42px] px-4 rounded-xl bg-[#8F2D2D] text-[#FAF7F2] text-sm font-medium hover:bg-[#762424] cursor-pointer disabled:opacity-60"
              >
                {busyId ? 'Cancelling…' : 'Yes, Cancel Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Custom Gift Plan Modal */}
      {editingSug && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE3D8]">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Edit Your Gift Plan
                </h3>
                <p className="mt-0.5 text-xs text-[#6E635C]">
                  You can update details anytime before the couple marks it received.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSug(null)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[#6E635C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSuggestionEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2F2926] mb-1">
                  Gift Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2F2926] mb-1">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as GiftCategory)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  >
                    {GIFT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2F2926] mb-1">
                    Estimated Budget (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2F2926] mb-1">
                  Note / Description
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2F2926] mb-1">
                  Product Link (optional)
                </label>
                <input
                  type="url"
                  maxLength={1000}
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div className="pt-3 border-t border-[#ECE3D8] flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingSug(null)}
                  disabled={savingEdit}
                  className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[42px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
