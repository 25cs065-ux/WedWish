import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Lightbulb, Sparkles } from 'lucide-react';
import { checkWeddingGiftConflict, submitGuestGiftSuggestion } from '../../lib/api';
import {
  GIFT_CATEGORIES,
  isSafeHttpUrl,
  type CheckGiftConflictResponse,
  type GiftCategory,
} from '../../types/wedwish';
import { GiftConflictModal } from './GiftConflictModal';

interface GuestSuggestSectionProps {
  weddingId: string;
  coupleLabel: string;
  prefilledGiftName?: string;
  onPrefillConsumed?: () => void;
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

export function GuestSuggestSection({
  weddingId,
  coupleLabel,
  prefilledGiftName,
  onPrefillConsumed,
}: GuestSuggestSectionProps) {
  const [giftName, setGiftName] = useState('');
  const [category, setCategory] = useState<GiftCategory>('Home & Kitchen');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [description, setDescription] = useState('');
  const [productUrl, setProductUrl] = useState('');

  const [checkingConflict, setCheckingConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedTitle, setSubmittedTitle] = useState<string | null>(null);

  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictAnalysis, setConflictAnalysis] = useState<CheckGiftConflictResponse | null>(null);
  const lastCheckedKeyRef = useRef<string | null>(null);
  const lastCheckedResultRef = useRef<CheckGiftConflictResponse | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (prefilledGiftName) {
      setGiftName(prefilledGiftName);
      setError(null);
      setSubmittedTitle(null);
      onPrefillConsumed?.();
      nameInputRef.current?.focus();
    }
  }, [prefilledGiftName, onPrefillConsumed]);

  const parseFormInputs = () => {
    const trimmedName = giftName.trim();
    if (!trimmedName) {
      setError('Please enter a gift name.');
      return null;
    }

    let parsedPrice: number | null = null;
    if (estimatedPrice.trim() !== '') {
      const numeric = Number(estimatedPrice);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setError('Estimated price must be a valid non-negative number.');
        return null;
      }
      parsedPrice = Math.round(numeric);
    }

    if (productUrl.trim() && !isSafeHttpUrl(productUrl)) {
      setError('Product link must start with https:// or http://.');
      return null;
    }

    return {
      giftName: trimmedName,
      category,
      estimatedPrice: parsedPrice,
      description: description.trim(),
      productUrl: productUrl.trim(),
    };
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (checkingConflict || submitting) return;

    const parsed = parseFormInputs();
    if (!parsed) return;

    setError(null);
    setSubmittedTitle(null);

    const checkKey = JSON.stringify({
      title: parsed.giftName,
      category: parsed.category,
      estimatedPrice: parsed.estimatedPrice,
      description: parsed.description,
    });

    // Avoid redundant Gemini calls if the guest hasn't edited the gift inputs since the last check.
    if (lastCheckedKeyRef.current === checkKey && lastCheckedResultRef.current) {
      setConflictAnalysis(lastCheckedResultRef.current);
      setConflictModalOpen(true);
      return;
    }

    setCheckingConflict(true);
    try {
      const analysis = await checkWeddingGiftConflict(weddingId, {
        title: parsed.giftName,
        description: parsed.description,
        category: parsed.category,
        estimatedPrice: parsed.estimatedPrice,
      });
      if (analysis.aiAvailable) {
        lastCheckedKeyRef.current = checkKey;
        lastCheckedResultRef.current = analysis;
      }
      setConflictAnalysis(analysis);
      setConflictModalOpen(true);
    } catch {
      // Never block suggestion submission if conflict checking fails.
      setConflictAnalysis(CLIENT_FALLBACK_CONFLICT);
      setConflictModalOpen(true);
    } finally {
      setCheckingConflict(false);
    }
  };

  const handleConfirmSaveSuggestion = async () => {
    if (submitting) return;
    const parsed = parseFormInputs();
    if (!parsed) return;

    setSubmitting(true);
    setError(null);

    const analysis = conflictAnalysis;
    const hadWarning =
      Boolean(analysis?.aiAvailable) &&
      (analysis?.conflict.level === 'duplicate' || analysis?.conflict.level === 'similar');

    try {
      // Preserve the guest's original gift title (including Hindi/Gujarati/Hinglish) in Firestore.
      await submitGuestGiftSuggestion(weddingId, {
        ...parsed,
        aiConflictLevel: analysis?.aiAvailable ? analysis.conflict.level : undefined,
        aiMatchingGift: analysis?.aiAvailable ? analysis.conflict.matchingGift : undefined,
        aiWarningAccepted: hadWarning ? true : undefined,
      });
      setSubmittedTitle(parsed.giftName);
      setConflictModalOpen(false);
      setConflictAnalysis(null);
      lastCheckedKeyRef.current = null;
      lastCheckedResultRef.current = null;
      setGiftName('');
      setEstimatedPrice('');
      setDescription('');
      setProductUrl('');
    } catch (err) {
      setConflictModalOpen(false);
      setError(err instanceof Error ? err.message : 'Unable to submit your gift suggestion.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePickAnother = () => {
    setConflictModalOpen(false);
    // Keep description, category, estimated price, and product URL intact so guest can tweak title.
    window.setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 50);
  };

  const handleSelectAlternative = (alternativeTitle: string) => {
    setGiftName(alternativeTitle);
    setConflictModalOpen(false);
    lastCheckedKeyRef.current = null;
    lastCheckedResultRef.current = null;
    window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 50);
  };

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Suggest a Gift
          </h2>
          <p className="mt-1 text-sm text-[#5E544E]">
            Have a thoughtful gift idea not yet on the list? Enter it in English, Hindi, Gujarati,
            or Hinglish — we&apos;ll quietly check for duplicates before sending it to {coupleLabel}
            .
          </p>
        </div>
        <Lightbulb className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
      </div>

      {submittedTitle && (
        <div className="mt-5 p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Suggestion sent to {coupleLabel}!</p>
            <p className="mt-0.5 text-xs">
              &ldquo;{submittedTitle}&rdquo; is now awaiting review by the couple.
            </p>
          </div>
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

      <form onSubmit={handleSubmit} className="mt-6 space-y-4 max-w-2xl">
        <div>
          <label htmlFor="suggestName" className="block text-sm font-medium text-[#2F2926] mb-1.5">
            Gift Name <span className="text-[#8F2D2D]">*</span>
          </label>
          <input
            ref={nameInputRef}
            id="suggestName"
            type="text"
            required
            maxLength={120}
            value={giftName}
            onChange={(e) => setGiftName(e.target.value)}
            placeholder="e.g. Cast Iron Cookware Set, मिक्सर ग्राइंडर, or મિક્સર ગ્રાઇન્ડર"
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="suggestCategory"
              className="block text-sm font-medium text-[#2F2926] mb-1.5"
            >
              Category <span className="text-[#8F2D2D]">*</span>
            </label>
            <select
              id="suggestCategory"
              value={category}
              onChange={(e) => setCategory(e.target.value as GiftCategory)}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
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
              htmlFor="suggestPrice"
              className="block text-sm font-medium text-[#2F2926] mb-1.5"
            >
              Estimated Budget (INR, optional)
            </label>
            <input
              id="suggestPrice"
              type="number"
              min={0}
              step={1}
              value={estimatedPrice}
              onChange={(e) => setEstimatedPrice(e.target.value)}
              placeholder="e.g. 3000"
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="suggestDescription"
            className="block text-sm font-medium text-[#2F2926] mb-1.5"
          >
            Description or Note (optional)
          </label>
          <textarea
            id="suggestDescription"
            rows={3}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Share why you think the couple will love this gift"
            className="w-full px-4 py-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
        </div>

        <div>
          <label htmlFor="suggestUrl" className="block text-sm font-medium text-[#2F2926] mb-1.5">
            Product Link (optional)
          </label>
          <input
            id="suggestUrl"
            type="url"
            maxLength={1000}
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            placeholder="https://store.example.com/item"
            className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
        </div>

        <button
          type="submit"
          disabled={checkingConflict || submitting}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {checkingConflict ? (
            <>
              <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
              <span>Checking for similar gifts…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Check &amp; Submit Gift Suggestion</span>
            </>
          )}
        </button>
      </form>

      <GiftConflictModal
        open={conflictModalOpen}
        proposedTitle={giftName.trim()}
        analysis={conflictAnalysis}
        confirming={submitting}
        confirmLabel="Submit Suggestion"
        onProceed={() => void handleConfirmSaveSuggestion()}
        onPickAnother={handlePickAnother}
        onSelectAlternative={handleSelectAlternative}
      />
    </section>
  );
}
