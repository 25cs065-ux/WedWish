import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  HeartHandshake,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  createGuestContribution,
  downloadGuestContributionReceiptPdf,
  downloadGuestSafeSummaryPdf,
  submitGuestTransactionReference,
} from '../../lib/api';
import {
  CHANDLO_COMMON_OCCASIONS,
  CONTRIBUTION_STATUS_LABELS,
  SUGGESTED_SHAGUN_AMOUNTS,
  VALIDATION_RULES,
  formatInrPrice,
  type CreatedContributionResponse,
  type DreamFund,
  type GiftPrivacySettings,
  type WeddingUpiPublicInfo,
} from '../../types/wedwish';

interface GuestShagunSectionProps {
  weddingId: string;
  guestName: string;
  funds: DreamFund[];
  upi: WeddingUpiPublicInfo | null;
  privacySettings?: GiftPrivacySettings | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onGoToContributions: () => void;
}

type ModalStep = 'details' | 'pay' | 'submitted';

export function GuestShagunSection({
  weddingId,
  guestName,
  funds,
  upi,
  privacySettings,
  loading,
  onRefresh,
  onGoToContributions,
}: GuestShagunSectionProps) {
  const [selectedFund, setSelectedFund] = useState<DreamFund | null>(null);
  const [step, setStep] = useState<ModalStep>('details');

  // Step 1 form state
  const [amountInput, setAmountInput] = useState<string>('501');
  const [isCustomAmount, setIsCustomAmount] = useState(false);
  const [occasion, setOccasion] = useState<string>('Wedding');
  const [village, setVillage] = useState('');
  const [blessing, setBlessing] = useState('');
  const [inlineUtr, setInlineUtr] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [creating, setCreating] = useState(false);

  // Step 2 payment & UTR state
  const [createdSession, setCreatedSession] = useState<CreatedContributionResponse | null>(null);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string>('');
  const [utrInput, setUtrInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [submissionMessage, setSubmissionMessage] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);

  const [modalError, setModalError] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const maxAmount = upi?.maxContributionAmount || VALIDATION_RULES.CONTRIBUTION_DEFAULT_MAX_INR;
  const upiReady = Boolean(upi?.upiConfigured && upi?.upiId);

  // Render scannable UPI QR code whenever a payment session is active.
  useEffect(() => {
    const uri = createdSession?.payment.upiUri;
    if (!uri) {
      setUpiQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(uri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#221E1C',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [createdSession?.payment.upiUri]);

  const openContributeModal = (fund: DreamFund) => {
    setSelectedFund(fund);
    setStep('details');
    setAmountInput('501');
    setIsCustomAmount(false);
    setOccasion('Wedding');
    setVillage('');
    setBlessing('');
    setInlineUtr('');
    setIsAnonymous(false);
    setCreatedSession(null);
    setUtrInput('');
    setSubmissionMessage('');
    setModalError(null);
  };

  const closeModal = () => {
    setSelectedFund(null);
    setCreatedSession(null);
    setModalError(null);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2200);
    } catch {
      setModalError('Unable to copy automatically. Please copy the value manually.');
    }
  };

  const handleStartContribution = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedFund || creating) return;
    setModalError(null);

    const parsed = Number(amountInput);
    if (!Number.isFinite(parsed) || parsed < VALIDATION_RULES.CONTRIBUTION_MIN_INR) {
      setModalError(
        `Please enter a valid Shagun amount of at least ₹${VALIDATION_RULES.CONTRIBUTION_MIN_INR}.`,
      );
      return;
    }
    if (parsed > maxAmount) {
      setModalError(`Contribution amount cannot exceed ${formatInrPrice(maxAmount)}.`);
      return;
    }
    if (Math.abs(parsed * 100 - Math.round(parsed * 100)) > 1e-6) {
      setModalError('Please enter an amount with at most 2 decimal places.');
      return;
    }

    const cleanInlineUtr = inlineUtr.trim();
    if (
      cleanInlineUtr &&
      (cleanInlineUtr.length < VALIDATION_RULES.UTR_MIN ||
        cleanInlineUtr.length > VALIDATION_RULES.UTR_MAX ||
        !VALIDATION_RULES.UTR_PATTERN.test(cleanInlineUtr))
    ) {
      setModalError(
        `UPI Transaction Reference / UTR must be ${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} alphanumeric characters (no spaces).`,
      );
      return;
    }

    setCreating(true);
    try {
      const response = await createGuestContribution(weddingId, selectedFund.fundId, {
        amount: Math.round(parsed * 100) / 100,
        blessing: blessing.trim(),
        village: village.trim(),
        occasion: occasion.trim() || 'Wedding',
        transactionReference: cleanInlineUtr || undefined,
        isAnonymous: privacySettings?.anonymousGiftingEnabled === false ? false : isAnonymous,
      });
      setCreatedSession(response);
      if (cleanInlineUtr) {
        setSubmissionMessage(
          'Your Shagun details have been shared and are awaiting a quick payment check by the couple.',
        );
        setStep('submitted');
      } else {
        setStep('pay');
      }
      await onRefresh();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Unable to initiate Shagun contribution.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitUtr = async (event: FormEvent) => {
    event.preventDefault();
    if (!createdSession || submittingUtr) return;
    setModalError(null);

    const cleanUtr = utrInput.trim();
    if (
      cleanUtr.length < VALIDATION_RULES.UTR_MIN ||
      cleanUtr.length > VALIDATION_RULES.UTR_MAX ||
      !VALIDATION_RULES.UTR_PATTERN.test(cleanUtr)
    ) {
      setModalError(
        `Please enter a valid UPI Transaction Reference / UTR (${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} letters/digits, no spaces).`,
      );
      return;
    }

    setSubmittingUtr(true);
    try {
      const res = await submitGuestTransactionReference(
        weddingId,
        createdSession.contribution.contributionId,
        cleanUtr,
      );
      setSubmissionMessage(
        res.message ||
          'Your Shagun details have been shared and are awaiting a quick payment check by the couple.',
      );
      setStep('submitted');
      await onRefresh();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : 'Unable to submit transaction reference.',
      );
    } finally {
      setSubmittingUtr(false);
    }
  };

  const handleDownloadReceipt = async () => {
    if (!createdSession || downloadingReceipt) return;
    setDownloadingReceipt(true);
    setModalError(null);
    try {
      await downloadGuestContributionReceiptPdf(
        weddingId,
        createdSession.contribution.contributionId,
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to download receipt PDF.');
    } finally {
      setDownloadingReceipt(false);
    }
  };

  const handleDownloadGuestPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadGuestSafeSummaryPdf(weddingId);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to download Guest-Safe Summary.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">Dream Funds &amp; Blessings</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Send Shagun
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Contribute towards a Dream Fund chosen by the couple via any UPI app. Progress bars
              reflect payments confirmed as &ldquo;Received with love&rdquo; by the couple.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadGuestPdf()}
              disabled={downloadingPdf}
              className="min-h-[42px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'Preparing…' : 'Guest Summary PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              aria-label="Refresh Dream Funds"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {pdfError && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{pdfError}</span>
          </div>
        )}

        {upi && !upiReady && funds.length > 0 && (
          <div className="mt-5 p-4 rounded-xl bg-[#FBF4E7] border border-[#E6D4B5] text-sm text-[#6F4E1E]">
            The couple hasn&apos;t added their receiving UPI ID yet. You can browse their Dream
            Funds now and check back shortly to send Shagun.
          </div>
        )}

        {funds.length === 0 ? (
          <div className="mt-8 py-12 text-center px-4">
            <Coins className="w-8 h-8 text-[#B69B74] mx-auto mb-3" />
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              No Dream Funds open yet
            </h3>
            <p className="mt-2 text-sm text-[#6E635C] max-w-md mx-auto">
              The couple hasn&apos;t published any Shagun Dream Funds yet. You can still browse
              their gift wishlist or plan a custom gift.
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            {funds.map((fund) => {
              const visualPercent = Math.min(100, Math.max(0, fund.progressPercent));
              const isClosed = fund.status === 'CLOSED';
              const exceededGoal = fund.confirmedTotal > fund.goalAmount;
              const showCover = Boolean(fund.coverImageUrl) && !brokenImages[fund.fundId];

              return (
                <article
                  key={fund.fundId}
                  className="bg-[#FAF7F2] border border-[#E6DDD3] rounded-2xl overflow-hidden flex flex-col"
                >
                  {showCover ? (
                    <div className="h-40 w-full bg-[#EFE7DD] overflow-hidden">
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
                      {isClosed && (
                        <span className="text-xs font-medium text-[#6E635C] shrink-0">Closed</span>
                      )}
                    </div>

                    {fund.description && (
                      <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
                        {fund.description}
                      </p>
                    )}

                    {/* Confirmed Progress */}
                    <div className="mt-auto pt-5">
                      <div className="pt-4 border-t border-[#E6DDD3]">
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
                          <span>{visualPercent}% funded</span>
                          <span>
                            {exceededGoal
                              ? 'Goal surpassed!'
                              : fund.remainingAmount === 0
                                ? 'Goal reached'
                                : `${formatInrPrice(fund.remainingAmount)} remaining`}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isClosed || !upiReady}
                        onClick={() => openContributeModal(fund)}
                        className="mt-5 w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <HeartHandshake className="w-4 h-4" />
                        <span>
                          {isClosed
                            ? 'Goal Completed (Closed)'
                            : !upiReady
                              ? 'UPI Not Configured Yet'
                              : 'Contribute Shagun'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Contribution & UPI Payment Modal */}
      {selectedFund && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shagun-modal-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE3D8]">
              <div>
                <p className="text-xs font-medium text-[#9A784C]">
                  {step === 'details'
                    ? 'Step 1 of 2 · Blessing Details'
                    : step === 'pay'
                      ? 'Step 2 of 2 · Complete UPI & Enter UTR'
                      : 'Shagun Shared'}
                </p>
                <h3
                  id="shagun-modal-title"
                  className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]"
                >
                  {selectedFund.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close Shagun dialog"
                className="min-h-[36px] min-w-[36px] rounded-lg border border-[#E6DDD3] flex items-center justify-center text-[#5E544E] hover:bg-[#FAF7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            {/* STEP 1: Amount, Occasion, Village, Blessing & Optional Direct UTR */}
            {step === 'details' && (
              <form onSubmit={handleStartContribution} className="mt-5 space-y-4">
                <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8] flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-[#6E635C]">Contributing as</span>
                  <span className="font-semibold text-[#221E1C]">{guestName}</span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-2">
                    Select Shagun Amount (INR)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {SUGGESTED_SHAGUN_AMOUNTS.map((preset) => {
                      const active = !isCustomAmount && amountInput === String(preset);
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setIsCustomAmount(false);
                            setAmountInput(String(preset));
                          }}
                          className={`min-h-[44px] px-2 rounded-xl text-sm font-medium tabular-nums transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#221E1C] text-[#FAF7F2]'
                              : 'bg-[#FAF7F2] border border-[#DDD1C4] text-[#221E1C] hover:bg-[#F2EAE0]'
                          }`}
                        >
                          ₹{preset.toLocaleString('en-IN')}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomAmount(true);
                        if (SUGGESTED_SHAGUN_AMOUNTS.includes(Number(amountInput) as 101)) {
                          setAmountInput('');
                        }
                      }}
                      className={`min-h-[44px] px-2 rounded-xl text-sm font-medium transition-colors cursor-pointer col-span-2 sm:col-span-1 ${
                        isCustomAmount
                          ? 'bg-[#221E1C] text-[#FAF7F2]'
                          : 'bg-[#FAF7F2] border border-[#DDD1C4] text-[#221E1C] hover:bg-[#F2EAE0]'
                      }`}
                    >
                      Custom
                    </button>
                  </div>

                  <div className="mt-3">
                    <label
                      htmlFor="shagun-amount-input"
                      className="block text-xs text-[#7A6E66] mb-1"
                    >
                      Amount in INR (up to {formatInrPrice(maxAmount)})
                    </label>
                    <input
                      id="shagun-amount-input"
                      type="number"
                      required
                      min={VALIDATION_RULES.CONTRIBUTION_MIN_INR}
                      max={maxAmount}
                      step="0.01"
                      value={amountInput}
                      onChange={(e) => {
                        setIsCustomAmount(true);
                        setAmountInput(e.target.value);
                      }}
                      placeholder="Enter amount (e.g., 1100)"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-base font-medium text-[#221E1C] tabular-nums focus:outline-none focus:border-[#9A784C]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="shagun-occasion-input"
                      className="block text-xs font-medium text-[#5E544E] mb-1"
                    >
                      Occasion
                    </label>
                    <select
                      id="shagun-occasion-input"
                      value={occasion}
                      onChange={(e) => setOccasion(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                    >
                      {CHANDLO_COMMON_OCCASIONS.map((occ) => (
                        <option key={occ} value={occ}>
                          {occ}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="shagun-village-input"
                      className="block text-xs font-medium text-[#5E544E] mb-1"
                    >
                      Village / City (Optional)
                    </label>
                    <input
                      id="shagun-village-input"
                      type="text"
                      maxLength={VALIDATION_RULES.CHANDLO_VILLAGE_MAX}
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      placeholder="e.g., Ahmedabad, Jaipur"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="shagun-blessing-input"
                    className="block text-xs font-medium text-[#5E544E] mb-1"
                  >
                    Blessing / Message (Optional)
                  </label>
                  <textarea
                    id="shagun-blessing-input"
                    rows={2}
                    maxLength={VALIDATION_RULES.BLESSING_MAX}
                    value={blessing}
                    onChange={(e) => setBlessing(e.target.value)}
                    placeholder="Wishing you a lifetime of love, laughter, and joy together!"
                    className="w-full p-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shagun-inline-utr"
                    className="block text-xs font-medium text-[#5E544E] mb-1"
                  >
                    Already paid via UPI? Enter UTR Reference (Optional)
                  </label>
                  <input
                    id="shagun-inline-utr"
                    type="text"
                    maxLength={VALIDATION_RULES.UTR_MAX}
                    value={inlineUtr}
                    onChange={(e) => setInlineUtr(e.target.value)}
                    placeholder="Leave blank to open UPI QR / app in next step"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                  />
                </div>

                {privacySettings?.anonymousGiftingEnabled !== false && (
                  <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="mt-0.5 rounded border-[#D8CBBF]"
                    />
                    <span className="text-xs text-[#5E544E] leading-relaxed">
                      <strong className="text-[#221E1C]">Send anonymously</strong> — hide my name
                      publicly while keeping private UPI verification details visible only to the
                      couple.
                    </span>
                  </label>
                )}

                <div className="p-3.5 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-xs text-[#5E544E] leading-relaxed">
                  Your contribution starts as{' '}
                  <strong>{CONTRIBUTION_STATUS_LABELS.AWAITING_PAYMENT_CHECK}</strong> and is added
                  to the Dream Fund once the couple confirms receipt.
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="min-h-[44px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
                  >
                    {creating
                      ? 'Saving…'
                      : inlineUtr.trim()
                        ? 'Submit Shagun'
                        : 'Continue to UPI Payment'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 2: UPI Payment Intent, QR Code, Manual Fallback & UTR Submission */}
            {step === 'pay' && createdSession && (
              <div className="mt-5 space-y-5">
                <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#7A6E66]">
                      Payable to {createdSession.payment.receivingName}
                    </p>
                    <p className="text-2xl font-semibold text-[#221E1C] tabular-nums">
                      {formatInrPrice(createdSession.payment.amount)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#7A6E66]">Reference</p>
                    <p className="text-xs font-mono-code text-[#221E1C]">
                      {createdSession.payment.paymentReference}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <a
                    href={createdSession.payment.upiUri}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Pay {formatInrPrice(createdSession.payment.amount)} with UPI App</span>
                  </a>
                  <p className="text-[11px] text-[#7A6E66] leading-relaxed">
                    Opens installed UPI apps (GPay, PhonePe, Paytm, BHIM) on supported mobile
                    devices. Opening a UPI app does not automatically confirm payment.
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] text-center">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E544E] mb-3">
                    <QrCode className="w-4 h-4 text-[#9A784C]" />
                    <span>Scan UPI QR Code (Mobile or Desktop)</span>
                  </div>
                  {upiQrDataUrl ? (
                    <div className="flex flex-col items-center">
                      <img
                        src={upiQrDataUrl}
                        alt={`UPI QR code for ${createdSession.payment.receivingName}`}
                        className="w-48 h-48 rounded-xl border border-[#E6DDD3] bg-white p-2"
                      />
                      <a
                        href={upiQrDataUrl}
                        download={`WedWish-UPI-${createdSession.payment.paymentReference}.png`}
                        className="mt-3 text-xs font-medium text-[#9A784C] hover:text-[#221E1C] inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save QR Image</span>
                      </a>
                    </div>
                  ) : (
                    <p className="text-xs text-[#7A6E66] py-6">Generating UPI QR code…</p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-2.5 text-xs">
                  <p className="font-semibold text-[#221E1C]">Manual UPI Transfer Fallback</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A6E66]">UPI ID</span>
                    <div className="inline-flex items-center gap-2 min-w-0">
                      <span className="font-mono-code text-[#221E1C] truncate">
                        {createdSession.payment.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('upi-id', createdSession.payment.upiId)}
                        className="px-2 py-1 rounded-md border border-[#D8CBBF] bg-[#FFFDFA] text-[#221E1C] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedKey === 'upi-id' ? (
                          <>
                            <Check className="w-3 h-3 text-[#2F6B48]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A6E66]">Payee Name</span>
                    <span className="text-[#221E1C] font-medium">
                      {createdSession.payment.receivingName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#7A6E66]">Exact Amount</span>
                    <span className="text-[#221E1C] font-semibold tabular-nums">
                      {formatInrPrice(createdSession.payment.amount)}
                    </span>
                  </div>
                </div>

                <form
                  onSubmit={handleSubmitUtr}
                  className="pt-4 border-t border-[#ECE3D8] space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#9A784C]" />
                    <h4 className="text-sm font-semibold text-[#221E1C]">
                      Completed your payment?
                    </h4>
                  </div>
                  <p className="text-xs text-[#5E544E] leading-relaxed">
                    Enter your UPI Transaction Reference / UTR number from your payment app so the
                    couple can match your Shagun.
                  </p>
                  <div>
                    <label
                      htmlFor="shagun-utr-input"
                      className="block text-xs font-medium text-[#5E544E] mb-1.5"
                    >
                      UPI Transaction Reference / UTR *
                    </label>
                    <input
                      id="shagun-utr-input"
                      type="text"
                      required
                      minLength={VALIDATION_RULES.UTR_MIN}
                      maxLength={VALIDATION_RULES.UTR_MAX}
                      value={utrInput}
                      onChange={(e) => setUtrInput(e.target.value)}
                      placeholder="e.g., 432198765432"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingUtr}
                    className="w-full min-h-[46px] px-5 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-sm font-medium hover:bg-[#245639] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {submittingUtr ? 'Submitting Reference…' : 'Submit Reference for Payment Check'}
                  </button>
                </form>
              </div>
            )}

            {/* STEP 3: Submission Confirmation + Guest Receipt Download */}
            {step === 'submitted' && createdSession && (
              <div className="mt-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF6F0] text-[#2F6B48] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="font-display text-2xl font-semibold text-[#221E1C]">
                  Shagun Details Shared
                </h4>
                <p className="text-sm text-[#5E544E] leading-relaxed">
                  {submissionMessage ||
                    'Your Shagun details have been shared and are awaiting a quick payment check by the couple.'}
                </p>
                <p className="text-xs text-[#7A6E66]">
                  Current Status:{' '}
                  <strong className="text-[#8C6226]">
                    {CONTRIBUTION_STATUS_LABELS.AWAITING_PAYMENT_CHECK}
                  </strong>
                </p>

                <div className="pt-2 flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingReceipt}
                    onClick={() => void handleDownloadReceipt()}
                    className="min-h-[44px] px-5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 text-[#9A784C]" />
                    <span>
                      {downloadingReceipt ? 'Preparing Receipt…' : 'Download Receipt (PDF)'}
                    </span>
                  </button>

                  <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        closeModal();
                        onGoToContributions();
                      }}
                      className="flex-1 min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium cursor-pointer"
                    >
                      View My Contributions
                    </button>
                    <button
                      type="button"
                      onClick={closeModal}
                      className="min-h-[44px] px-5 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
