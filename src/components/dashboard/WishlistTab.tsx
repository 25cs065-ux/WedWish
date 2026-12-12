import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { createCoupleGift, deleteCoupleGift, updateCoupleGift } from '../../lib/api';
import {
  GIFT_CATEGORIES,
  GIFT_PRIORITIES,
  formatInrPrice,
  isSafeHttpUrl,
  type CreateGiftInput,
  type GiftCategory,
  type GiftPriority,
  type GiftStatus,
  type GiftVisibility,
  type WishlistGift,
} from '../../types/wedwish';

interface WishlistTabProps {
  weddingId: string;
  gifts: WishlistGift[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

interface GiftFormState {
  title: string;
  description: string;
  category: GiftCategory;
  estimatedPrice: string;
  imageUrl: string;
  productUrl: string;
  priority: GiftPriority;
  visibility: GiftVisibility;
}

const EMPTY_FORM: GiftFormState = {
  title: '',
  description: '',
  category: 'Home & Kitchen',
  estimatedPrice: '',
  imageUrl: '',
  productUrl: '',
  priority: 'Medium',
  visibility: 'PUBLIC',
};

const STATUS_LABELS: Record<GiftStatus, { label: string; className: string }> = {
  AVAILABLE: {
    label: 'Available',
    className: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  },
  RESERVED: {
    label: 'Planned with love',
    className: 'bg-[#F8EFE2] text-[#8A6332] border-[#E8D5B7]',
  },
  COMPLETED: {
    label: 'Received',
    className: 'bg-[#F2F0EE] text-[#4E4641] border-[#DDD6CF]',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    className: 'bg-[#FDF2F2] text-[#8F2D2D] border-[#EBCACA]',
  },
};

export function WishlistTab({ weddingId, gifts, loading, onRefresh }: WishlistTabProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGift, setEditingGift] = useState<WishlistGift | null>(null);
  const [form, setForm] = useState<GiftFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [busyGiftId, setBusyGiftId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<WishlistGift | null>(null);

  const filteredGifts = useMemo(() => {
    return gifts.filter((gift) => {
      if (categoryFilter !== 'ALL' && gift.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && gift.status !== statusFilter) return false;
      return true;
    });
  }, [gifts, categoryFilter, statusFilter]);

  const showNotice = (message: string) => {
    setActionNotice(message);
    window.setTimeout(() => {
      setActionNotice((curr) => (curr === message ? null : curr));
    }, 3500);
  };

  const openAddModal = () => {
    setEditingGift(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (gift: WishlistGift) => {
    if (gift.status === 'RESERVED' || gift.status === 'COMPLETED') {
      return;
    }
    setEditingGift(gift);
    setForm({
      title: gift.title,
      description: gift.description || '',
      category: gift.category,
      estimatedPrice: gift.estimatedPrice !== null ? String(gift.estimatedPrice) : '',
      imageUrl: gift.imageUrl || '',
      productUrl: gift.productUrl || '',
      priority: gift.priority || '',
      visibility: gift.visibility || 'PUBLIC',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleFormSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a gift title.');
      return;
    }

    let parsedPrice: number | null = null;
    if (form.estimatedPrice.trim() !== '') {
      const numeric = Number(form.estimatedPrice);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setFormError('Estimated price must be a valid non-negative number.');
        return;
      }
      parsedPrice = Math.round(numeric);
    }

    if (form.imageUrl.trim() && !isSafeHttpUrl(form.imageUrl)) {
      setFormError('Image URL must start with https:// or http://.');
      return;
    }
    if (form.productUrl.trim() && !isSafeHttpUrl(form.productUrl)) {
      setFormError('Product URL must start with https:// or http://.');
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      const payload: CreateGiftInput = {
        title: trimmedTitle,
        description: form.description.trim(),
        category: form.category,
        estimatedPrice: parsedPrice,
        imageUrl: form.imageUrl.trim(),
        productUrl: form.productUrl.trim(),
        priority: form.priority,
        visibility: form.visibility,
      };

      if (editingGift) {
        await updateCoupleGift(weddingId, editingGift.giftId, payload);
        showNotice(`Updated "${trimmedTitle}".`);
      } else {
        await createCoupleGift(weddingId, payload);
        showNotice(`Added "${trimmedTitle}" to your wedding wishlist.`);
      }

      setModalOpen(false);
      setEditingGift(null);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save gift.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (gift: WishlistGift, nextStatus: GiftStatus) => {
    if (busyGiftId) return;
    setBusyGiftId(gift.giftId);
    setActionError(null);
    try {
      await updateCoupleGift(weddingId, gift.giftId, { status: nextStatus });
      showNotice(
        nextStatus === 'COMPLETED'
          ? `Marked "${gift.title}" as Received.`
          : `Updated "${gift.title}" status to ${STATUS_LABELS[nextStatus].label}.`,
      );
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update gift status.');
    } finally {
      setBusyGiftId(null);
    }
  };

  const handleVisibilityToggle = async (gift: WishlistGift) => {
    if (busyGiftId || gift.status === 'RESERVED' || gift.status === 'COMPLETED') return;
    setBusyGiftId(gift.giftId);
    setActionError(null);
    const nextVisibility: GiftVisibility = gift.visibility === 'PUBLIC' ? 'HIDDEN' : 'PUBLIC';
    try {
      await updateCoupleGift(weddingId, gift.giftId, { visibility: nextVisibility });
      showNotice(
        nextVisibility === 'HIDDEN'
          ? `"${gift.title}" is now hidden from guests.`
          : `"${gift.title}" is now visible to guests.`,
      );
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setBusyGiftId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate || busyGiftId) return;
    setBusyGiftId(deleteCandidate.giftId);
    setActionError(null);
    try {
      await deleteCoupleGift(weddingId, deleteCandidate.giftId);
      showNotice(`Deleted "${deleteCandidate.title}" from your wishlist.`);
      setDeleteCandidate(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete gift.');
      setDeleteCandidate(null);
    } finally {
      setBusyGiftId(null);
    }
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            My Wedding Wishlist
          </h2>
          <p className="mt-1 text-sm text-[#5E544E]">
            Curate gifts for your new home. Guests reserve available gifts immediately as
            &ldquo;Planned with love&rdquo;—no approval needed.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>+ Add Gift</span>
        </button>
      </div>

      {actionNotice && (
        <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filters */}
      {gifts.length > 0 && (
        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <select
            aria-label="Filter by category"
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

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="RESERVED">Planned with love</option>
            <option value="COMPLETED">Received</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center">
          <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Loading your wishlist…</p>
        </div>
      ) : gifts.length === 0 ? (
        <div className="py-12 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <Gift className="w-5 h-5" />
          </div>
          <p className="text-base font-medium text-[#221E1C]">Your wishlist is empty</p>
          <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
            Add your first wedding gift with a category and optional price or store link so guests
            know what you&apos;d love to receive.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-6 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Your First Gift</span>
          </button>
        </div>
      ) : filteredGifts.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#6E635C]">
          No gifts match the selected filters.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredGifts.map((gift) => {
            const statusMeta = STATUS_LABELS[gift.status] || STATUS_LABELS.AVAILABLE;
            const isReserved = gift.status === 'RESERVED';
            const isCompleted = gift.status === 'COMPLETED';
            const isLocked = isReserved || isCompleted;
            const isBusy = busyGiftId === gift.giftId;
            const safeImage = gift.imageUrl && isSafeHttpUrl(gift.imageUrl) ? gift.imageUrl : '';
            const safeProductUrl =
              gift.productUrl && isSafeHttpUrl(gift.productUrl) ? gift.productUrl : '';

            return (
              <article
                key={gift.giftId}
                className="border border-[#E6DDD3] rounded-2xl bg-[#FAF7F2]/55 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-4">
                    {safeImage ? (
                      <img
                        src={safeImage}
                        alt={gift.title}
                        loading="lazy"
                        className="w-20 h-20 rounded-xl object-cover border border-[#E6DDD3] shrink-0 bg-[#F5EFE7]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center shrink-0">
                        <Gift className="w-5 h-5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-medium ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        {gift.visibility === 'HIDDEN' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EFE7DD] text-[#6E635C] text-xs">
                            <EyeOff className="w-3 h-3" />
                            Hidden
                          </span>
                        )}
                        {gift.priority && (
                          <span className="text-xs text-[#9A784C] font-medium">
                            {gift.priority} Priority
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-semibold text-[#221E1C] leading-snug">
                        {gift.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E635C]">
                        {gift.category}
                        {gift.estimatedPrice !== null && (
                          <>
                            {' · '}
                            <span className="font-medium text-[#221E1C]">
                              {formatInrPrice(gift.estimatedPrice)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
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

                {/* Action Row */}
                <div className="pt-3.5 border-t border-[#E8DFD4] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(gift)}
                    disabled={isBusy || isLocked}
                    title={
                      isLocked
                        ? 'Gifts planned or received by a guest cannot be edited'
                        : 'Edit wishlist gift'
                    }
                    className="min-h-[36px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {isReserved && (
                    <button
                      type="button"
                      onClick={() => void handleStatusUpdate(gift, 'COMPLETED')}
                      disabled={isBusy}
                      className="min-h-[36px] px-3 rounded-lg border border-[#CFE5D6] bg-[#EEF6F0] text-xs font-medium text-[#2F6B48] hover:bg-[#E1F0E5] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Received</span>
                    </button>
                  )}

                  {!isLocked && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void handleStatusUpdate(
                            gift,
                            gift.status === 'UNAVAILABLE' ? 'AVAILABLE' : 'UNAVAILABLE',
                          )
                        }
                        disabled={isBusy}
                        className="min-h-[36px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
                      >
                        {gift.status === 'UNAVAILABLE' ? 'Mark Available' : 'Mark Unavailable'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleVisibilityToggle(gift)}
                        disabled={isBusy}
                        title={
                          gift.visibility === 'PUBLIC'
                            ? 'Hide this gift from guests'
                            : 'Make this gift visible to guests'
                        }
                        className="min-h-[36px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {gift.visibility === 'PUBLIC' ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Show</span>
                          </>
                        )}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setDeleteCandidate(gift)}
                    disabled={isBusy || isLocked}
                    title={
                      isLocked
                        ? 'Gifts planned or received by a guest cannot be deleted'
                        : 'Delete gift'
                    }
                    className="min-h-[36px] px-3 rounded-lg border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F8E3E3] inline-flex items-center gap-1.5 ml-auto cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Gift Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gift-modal-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-xl p-6 sm:p-8 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE3D8]">
              <div>
                <h3
                  id="gift-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]"
                >
                  {editingGift ? 'Edit Wishlist Gift' : 'Add Gift to Wishlist'}
                </h3>
                <p className="mt-1 text-xs text-[#6E635C]">
                  Share clear details so friends and family can reserve with confidence.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[#6E635C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="giftTitle" className="block text-sm font-medium text-[#2F2926] mb-1">
                  Gift Title <span className="text-[#8F2D2D]">*</span>
                </label>
                <input
                  id="giftTitle"
                  type="text"
                  required
                  maxLength={120}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Philips Air Fryer or Brass Diya Set"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="giftCategory"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Category <span className="text-[#8F2D2D]">*</span>
                  </label>
                  <select
                    id="giftCategory"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as GiftCategory }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  >
                    {GIFT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="giftPrice"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Estimated Price (INR, optional)
                  </label>
                  <input
                    id="giftPrice"
                    type="number"
                    min={0}
                    step={1}
                    value={form.estimatedPrice}
                    onChange={(e) => setForm((f) => ({ ...f, estimatedPrice: e.target.value }))}
                    placeholder="e.g. 8500"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="giftPriority"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Priority (optional)
                  </label>
                  <select
                    id="giftPriority"
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, priority: e.target.value as GiftPriority }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  >
                    <option value="">No priority</option>
                    {GIFT_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="giftVisibility"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Guest Visibility
                  </label>
                  <select
                    id="giftVisibility"
                    value={form.visibility}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, visibility: e.target.value as GiftVisibility }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  >
                    <option value="PUBLIC">Public (Visible to Guests)</option>
                    <option value="HIDDEN">Hidden (Couple Only)</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="giftDescription"
                  className="block text-sm font-medium text-[#2F2926] mb-1"
                >
                  Description (optional)
                </label>
                <textarea
                  id="giftDescription"
                  rows={3}
                  maxLength={600}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Preferred color, brand, size, or a short note for guests"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="giftImageUrl"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Image URL (optional)
                  </label>
                  <input
                    id="giftImageUrl"
                    type="url"
                    maxLength={1000}
                    value={form.imageUrl}
                    onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
                    placeholder="https://example.com/photo.jpg"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="giftProductUrl"
                    className="block text-sm font-medium text-[#2F2926] mb-1"
                  >
                    Product Link (optional)
                  </label>
                  <input
                    id="giftProductUrl"
                    type="url"
                    maxLength={1000}
                    value={form.productUrl}
                    onChange={(e) => setForm((f) => ({ ...f, productUrl: e.target.value }))}
                    placeholder="https://store.example.com/item"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#ECE3D8] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-6 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving…' : editingGift ? 'Save Changes' : 'Add Gift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Remove gift from wishlist?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              &ldquo;{deleteCandidate.title}&rdquo; will be permanently deleted from your wedding
              wishlist.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer"
              >
                Keep Gift
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={busyGiftId === deleteCandidate.giftId}
                className="min-h-[42px] px-4 rounded-xl bg-[#8F2D2D] text-[#FAF7F2] text-sm font-medium hover:bg-[#762424] cursor-pointer disabled:opacity-60"
              >
                {busyGiftId === deleteCandidate.giftId ? 'Deleting…' : 'Delete Gift'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
