import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
  CheckSquare,
  ArrowRight,
} from 'lucide-react';
import {
  createDreamFund,
  deleteDreamFund,
  pauseDreamFund,
  resumeDreamFund,
  updateDreamFund,
} from '../../lib/api';
import {
  DREAM_FUND_CATEGORIES,
  VALIDATION_RULES,
  formatInrPrice,
  type DreamFund,
  type DreamFundCategory,
  type WeddingUpiPublicInfo,
} from '../../types/wedwish';

interface DreamFundsTabProps {
  weddingId: string;
  funds: DreamFund[];
  upi: WeddingUpiPublicInfo | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigateToSettings: () => void;
}

interface FundFormState {
  title: string;
  description: string;
  category: DreamFundCategory;
  goalAmount: string;
  coverImageUrl: string;
}

const EMPTY_FORM: FundFormState = {
  title: '',
  description: '',
  category: 'Dream Honeymoon',
  goalAmount: '',
  coverImageUrl: '',
};

export function DreamFundsTab({
  weddingId,
  funds,
  upi,
  loading,
  onRefresh,
  onNavigateToSettings,
}: DreamFundsTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFund, setEditingFund] = useState<DreamFund | null>(null);
  const [form, setForm] = useState<FundFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [busyFundId, setBusyFundId] = useState<string | null>(null);
  const [confirmDeleteFund, setConfirmDeleteFund] = useState<DreamFund | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const openCreateModal = () => {
    setEditingFund(null);
    setForm(EMPTY_FORM);
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (fund: DreamFund) => {
    setEditingFund(fund);
    setForm({
      title: fund.title,
      description: fund.description || '',
      category: fund.category,
      goalAmount: String(fund.goalAmount),
      coverImageUrl: fund.coverImageUrl || '',
    });
    setError(null);
    setModalOpen(true);
  };

  const handleSaveFund = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);

    const parsedGoal = Number(form.goalAmount);
    if (!Number.isFinite(parsedGoal) || parsedGoal < VALIDATION_RULES.FUND_GOAL_MIN) {
      setError(`Goal amount must be at least ₹${VALIDATION_RULES.FUND_GOAL_MIN}.`);
      return;
    }

    setSubmitting(true);
    try {
      if (editingFund) {
        await updateDreamFund(weddingId, editingFund.fundId, {
          title: form.title.trim(),
          description: form.description.trim(),
          category: form.category,
          goalAmount: parsedGoal,
          coverImageUrl: form.coverImageUrl.trim(),
        });
        setNotice(`Updated "${form.title.trim()}".`);
      } else {
        await createDreamFund(weddingId, {
          title: form.title.trim(),
          description: form.description.trim(),
          category: form.category,
          goalAmount: parsedGoal,
          coverImageUrl: form.coverImageUrl.trim(),
        });
        setNotice(`Created Dream Fund "${form.title.trim()}".`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Dream Fund.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePauseToggle = async (fund: DreamFund) => {
    if (busyFundId) return;
    setBusyFundId(fund.fundId);
    setError(null);
    setNotice(null);
    try {
      if (fund.status === 'PAUSED') {
        await resumeDreamFund(weddingId, fund.fundId);
        setNotice(`Resumed "${fund.title}". Guests can now contribute again.`);
      } else {
        await pauseDreamFund(weddingId, fund.fundId);
        setNotice(`Paused "${fund.title}". New guest contributions are temporarily disabled.`);
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Dream Fund status.');
    } finally {
      setBusyFundId(null);
    }
  };

  const handleCloseFund = async (fund: DreamFund) => {
    if (busyFundId) return;
    setBusyFundId(fund.fundId);
    setError(null);
    setNotice(null);
    try {
      await updateDreamFund(weddingId, fund.fundId, { status: 'CLOSED' });
      setNotice(`Marked "${fund.title}" as Closed. Existing records are preserved.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to close Dream Fund.');
    } finally {
      setBusyFundId(null);
    }
  };

  const handleDeleteFund = async () => {
    if (!confirmDeleteFund || busyFundId) return;
    setBusyFundId(confirmDeleteFund.fundId);
    setError(null);
    setNotice(null);
    try {
      await deleteDreamFund(weddingId, confirmDeleteFund.fundId);
      setNotice(`Deleted "${confirmDeleteFund.title}".`);
      setConfirmDeleteFund(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete Dream Fund.');
      setConfirmDeleteFund(null);
    } finally {
      setBusyFundId(null);
    }
  };

  const totalGoal = funds.reduce((sum, f) => sum + f.goalAmount, 0);
  const totalConfirmed = funds.reduce((sum, f) => sum + f.confirmedTotal, 0);

  return (
    <div className="space-y-6">
      {/* UPI readiness reminder */}
      {upi && !upi.upiConfigured && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FBF4E7] border border-[#E6D4B5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#6F4E1E]">
              Add your receiving UPI ID to accept Shagun contributions
            </p>
            <p className="mt-1 text-xs sm:text-sm text-[#7A5E35]">
              Guests can view your Dream Funds right away, and they can initiate UPI payments as
              soon as you configure your UPI ID and payee name in Settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToSettings}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Configure UPI</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Summary */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Dream Funds
            </h2>
            <p className="mt-1 text-sm text-[#5E544E]">
              Create meaningful Shagun goals for your honeymoon, home, or future milestones. Only
              couple-confirmed payments count towards progress.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              aria-label="Refresh Dream Funds"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Dream Fund</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs text-[#7A6E66]">Total Dream Funds</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">{funds.length}</p>
          </div>
          <div>
            <p className="text-xs text-[#7A6E66]">Confirmed Shagun Collected</p>
            <p className="mt-1 text-2xl font-semibold text-[#2F6B48] tabular-nums">
              {formatInrPrice(totalConfirmed)}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="text-xs text-[#7A6E66]">Combined Goal Target</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {formatInrPrice(totalGoal)}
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

        {/* Fund Grid */}
        {funds.length === 0 ? (
          <div className="mt-8 py-12 text-center px-4">
            <Coins className="w-8 h-8 text-[#B69B74] mx-auto mb-3" />
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              No Dream Funds created yet
            </h3>
            <p className="mt-2 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
              Invite family and friends to bless your next chapter—such as a Dream Honeymoon, First
              Home Fund, or Future Savings.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Your First Dream Fund</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            {funds.map((fund) => {
              const isBusy = busyFundId === fund.fundId;
              const visualPercent = Math.min(100, Math.max(0, fund.progressPercent));
              const exceededGoal = fund.confirmedTotal > fund.goalAmount;
              const showCover = Boolean(fund.coverImageUrl) && !brokenImages[fund.fundId];

              return (
                <article
                  key={fund.fundId}
                  className="bg-[#FAF7F2] border border-[#E6DDD3] rounded-2xl overflow-hidden flex flex-col"
                >
                  {showCover ? (
                    <div className="h-36 w-full bg-[#EFE7DD] overflow-hidden">
                      <img
                        src={fund.coverImageUrl}
                        alt={fund.title}
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [fund.fundId]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="h-24 w-full bg-[#F3ECE2] border-b border-[#E6DDD3] px-5 flex items-end justify-between pb-3">
                      <span className="text-xs font-medium tracking-wide text-[#8C6D46] uppercase">
                        {fund.category}
                      </span>
                      <span className="font-display text-2xl font-semibold text-[#C7A97B]">
                        Shagun
                      </span>
                    </div>
                  )}

                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {showCover && (
                          <p className="text-xs font-medium text-[#9A784C]">{fund.category}</p>
                        )}
                        <h3 className="font-display text-2xl font-semibold text-[#221E1C] leading-snug">
                          {fund.title}
                        </h3>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          fund.status === 'ACTIVE'
                            ? 'text-[#2F6B48]'
                            : fund.status === 'PAUSED'
                              ? 'text-[#8C6226]'
                              : 'text-[#6E635C]'
                        }`}
                      >
                        {fund.status === 'ACTIVE'
                          ? 'Active'
                          : fund.status === 'PAUSED'
                            ? 'Paused'
                            : 'Closed'}
                      </span>
                    </div>

                    {fund.description && (
                      <p className="mt-2 text-sm text-[#5E544E] leading-relaxed line-clamp-2">
                        {fund.description}
                      </p>
                    )}

                    {/* Progress Section */}
                    <div className="mt-5 pt-4 border-t border-[#E6DDD3]">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-semibold text-[#221E1C] tabular-nums">
                          {formatInrPrice(fund.confirmedTotal)}{' '}
                          <span className="text-xs font-normal text-[#6E635C]">confirmed</span>
                        </span>
                        <span className="text-xs text-[#6E635C] tabular-nums">
                          Goal: {formatInrPrice(fund.goalAmount)}
                        </span>
                      </div>

                      <div
                        className="mt-2.5 h-2 w-full rounded-full bg-[#E8DFD3] overflow-hidden"
                        role="progressbar"
                        aria-valuenow={visualPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${fund.title} progress`}
                      >
                        <div
                          className="h-full rounded-full bg-[#9A784C] transition-all duration-300"
                          style={{ width: `${visualPercent}%` }}
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between text-xs text-[#6E635C] tabular-nums">
                        <span>
                          {visualPercent}% funded · {fund.confirmedCount}{' '}
                          {fund.confirmedCount === 1 ? 'contribution' : 'contributions'}
                        </span>
                        <span>
                          {exceededGoal
                            ? 'Goal surpassed!'
                            : fund.remainingAmount === 0
                              ? 'Goal reached'
                              : `${formatInrPrice(fund.remainingAmount)} remaining`}
                        </span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="mt-5 pt-4 border-t border-[#E6DDD3] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(fund)}
                        disabled={isBusy}
                        className="min-h-[38px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {fund.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => void handlePauseToggle(fund)}
                          disabled={isBusy}
                          className="min-h-[38px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {fund.status === 'PAUSED' ? (
                            <>
                              <PlayCircle className="w-3.5 h-3.5 text-[#2F6B48]" />
                              <span>Resume</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-3.5 h-3.5 text-[#8C6226]" />
                              <span>Pause</span>
                            </>
                          )}
                        </button>
                      )}

                      {fund.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => void handleCloseFund(fund)}
                          disabled={isBusy}
                          className="min-h-[38px] px-3 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>Close Goal</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFund(fund)}
                        disabled={isBusy}
                        className="min-h-[38px] px-3 rounded-lg border border-[#EBCACA] bg-[#FDF2F2] text-xs font-medium text-[#8F2D2D] hover:bg-[#F9E5E5] inline-flex items-center gap-1.5 ml-auto cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dream-fund-modal-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="dream-fund-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]"
                >
                  {editingFund ? 'Edit Dream Fund' : 'Create Dream Fund'}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-[#6E635C]">
                  Share a goal that guests can bless with a Shagun contribution.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#E6DDD3] flex items-center justify-center text-[#5E544E] hover:bg-[#FAF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFund} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                  Dream Fund Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={VALIDATION_RULES.FUND_TITLE_MIN}
                  maxLength={VALIDATION_RULES.FUND_TITLE_MAX}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g., Dream Honeymoon in Kerala"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as DreamFundCategory }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  >
                    {DREAM_FUND_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                    Goal Amount (INR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={VALIDATION_RULES.FUND_GOAL_MIN}
                    max={VALIDATION_RULES.FUND_GOAL_MAX}
                    step="1"
                    value={form.goalAmount}
                    onChange={(e) => setForm((f) => ({ ...f, goalAmount: e.target.value }))}
                    placeholder="100000"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] tabular-nums focus:outline-none focus:border-[#9A784C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={VALIDATION_RULES.FUND_DESCRIPTION_MAX}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Tell your guests what this milestone means to both of you."
                  className="w-full p-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1.5">
                  Cover Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={form.coverImageUrl}
                  onChange={(e) => setForm((f) => ({ ...f, coverImageUrl: e.target.value }))}
                  placeholder="https://example.com/honeymoon.jpg"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] hover:bg-[#FAF7F2] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving…'
                    : editingFund
                      ? 'Save Changes'
                      : 'Create Dream Fund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteFund && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-md p-6">
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Delete Dream Fund?
            </h3>
            <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
              Are you sure you want to delete <strong>{confirmDeleteFund.title}</strong>? Funds with
              existing contributions cannot be deleted and should be paused or closed instead.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteFund(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] hover:bg-[#FAF7F2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteFund()}
                disabled={busyFundId === confirmDeleteFund.fundId}
                className="min-h-[42px] px-5 rounded-xl bg-[#8F2D2D] text-[#FFFDFA] text-sm font-medium hover:bg-[#732323] cursor-pointer disabled:opacity-50"
              >
                {busyFundId === confirmDeleteFund.fundId ? 'Deleting…' : 'Delete Fund'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
