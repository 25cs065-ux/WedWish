import { AlertTriangle, CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import type { CheckGiftConflictResponse } from '../../types/wedwish';

interface GiftConflictModalProps {
  open: boolean;
  proposedTitle: string;
  analysis: CheckGiftConflictResponse | null;
  confirming: boolean;
  confirmLabel?: string;
  onProceed: () => void;
  onPickAnother: () => void;
  onSelectAlternative?: (alternativeTitle: string) => void;
}

export function GiftConflictModal({
  open,
  proposedTitle,
  analysis,
  confirming,
  confirmLabel = 'Continue',
  onProceed,
  onPickAnother,
  onSelectAlternative,
}: GiftConflictModalProps) {
  if (!open || !analysis) return null;

  const { aiAvailable, conflict } = analysis;
  const isDuplicate = aiAvailable && conflict.level === 'duplicate';
  const isSimilar = aiAvailable && conflict.level === 'similar';
  const isWarning = isDuplicate || isSimilar;

  const heading = !aiAvailable
    ? 'AI gift checking is temporarily unavailable. You can still continue with your gift.'
    : isDuplicate
      ? 'This gift appears to have already been planned!'
      : isSimilar
        ? 'Someone may already be planning a similar gift.'
        : "Great choice! We couldn't find any similar gifts.";

  return (
    <div
      className="fixed inset-0 z-50 bg-[#221E1C]/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-heading"
    >
      <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg p-6 sm:p-8 my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                !aiAvailable
                  ? 'bg-[#F5EFE7] text-[#9A784C] border-[#E6DDD3]'
                  : isDuplicate
                    ? 'bg-[#FDF2F2] text-[#8F2D2D] border-[#EBCACA]'
                    : isSimilar
                      ? 'bg-[#F8EFE2] text-[#8A6332] border-[#E8D5B7]'
                      : 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]'
              }`}
            >
              {!aiAvailable ? (
                <Info className="w-5 h-5" />
              ) : isWarning ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-[#9A784C] mb-1">
                {!aiAvailable
                  ? 'Gift Check Notice'
                  : isDuplicate
                    ? 'Duplicate Gift Alert'
                    : isSimilar
                      ? 'Similar Gift Alert'
                      : 'Gift Check Complete'}
              </p>
              <h3
                id="conflict-modal-heading"
                className="font-display text-2xl sm:text-[1.65rem] font-semibold text-[#221E1C] leading-snug"
              >
                {heading}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onPickAnother}
            disabled={confirming}
            aria-label="Close dialog"
            className="p-2 rounded-lg text-[#6E635C] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Proposed vs Matching Gift Summary */}
        <div className="mt-5 p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs text-[#7A6E66]">Your Gift</span>
            <span className="font-semibold text-[#221E1C] text-right">{proposedTitle}</span>
          </div>

          {isWarning && conflict.matchingGift && (
            <div className="flex items-baseline justify-between gap-3 pt-2 border-t border-[#ECE3D8]">
              <span className="text-xs text-[#7A6E66]">Matching Wedding Gift</span>
              <span
                className={`font-semibold text-right ${
                  isDuplicate ? 'text-[#8F2D2D]' : 'text-[#8A6332]'
                }`}
              >
                {conflict.matchingGift}
              </span>
            </div>
          )}

          {conflict.reason && (
            <p className="pt-2 border-t border-[#ECE3D8] text-xs sm:text-sm text-[#5E544E] leading-relaxed">
              {conflict.reason}
            </p>
          )}
        </div>

        {/* Alternative Gift Suggestions (shown for Duplicate & Similar conflicts) */}
        {isWarning && conflict.alternatives.length > 0 && (
          <div className="mt-5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#7A6E66] mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-[#9A784C]" />
              <span>Thoughtful Alternatives Instead</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {conflict.alternatives.slice(0, 3).map((alt) => (
                <button
                  key={alt}
                  type="button"
                  disabled={confirming || !onSelectAlternative}
                  onClick={() => onSelectAlternative?.(alt)}
                  className={`p-3.5 rounded-xl border border-[#E6DDD3] bg-[#FAF7F2]/80 text-left transition-colors ${
                    onSelectAlternative
                      ? 'hover:border-[#9A784C] hover:bg-[#F5EFE7] cursor-pointer'
                      : 'cursor-default'
                  }`}
                >
                  <p className="text-sm font-medium text-[#221E1C] leading-snug">{alt}</p>
                  {onSelectAlternative && (
                    <p className="mt-1 text-[11px] text-[#9A784C] font-medium">Use this idea</p>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-6 pt-5 border-t border-[#ECE3D8] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          {isWarning ? (
            <>
              <button
                type="button"
                onClick={onPickAnother}
                disabled={confirming}
                className="min-h-[44px] px-5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer disabled:opacity-50"
              >
                Pick Another
              </button>
              <button
                type="button"
                onClick={onProceed}
                disabled={confirming}
                className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer disabled:opacity-60"
              >
                {confirming ? 'Saving…' : 'Add Anyway'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onPickAnother}
                disabled={confirming}
                className="min-h-[44px] px-5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer disabled:opacity-50"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={onProceed}
                disabled={confirming}
                className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer disabled:opacity-60"
              >
                {confirming ? 'Continuing…' : confirmLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
