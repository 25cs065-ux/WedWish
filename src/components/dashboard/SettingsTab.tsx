import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { updateWeddingSettingsOnServer } from '../../lib/api';
import { updateWeddingUpiId } from '../../services/weddingService';
import type { Wedding } from '../../types/wedwish';

interface SettingsTabProps {
  wedding: Wedding;
  onSettingsUpdated: (hideReservedGifts: boolean) => void;
}

export function SettingsTab({ wedding, onSettingsUpdated }: SettingsTabProps) {
  const hideReservedGifts = wedding.settings?.hideReservedGifts ?? true;

  const [toggling, setToggling] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const [upiDraft, setUpiDraft] = useState(wedding.upiId || '');
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiNotice, setUpiNotice] = useState<string | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);

  const handleToggleSurpriseMode = async () => {
    if (toggling) return;
    const nextValue = !hideReservedGifts;
    setToggling(true);
    setSettingsError(null);
    setSettingsNotice(null);
    try {
      const updated = await updateWeddingSettingsOnServer(wedding.weddingId, nextValue);
      onSettingsUpdated(updated.hideReservedGifts);
      setSettingsNotice(
        updated.hideReservedGifts
          ? 'Surprise Mode enabled — reserved gifts are now hidden from the guest wishlist.'
          : 'Surprise Mode disabled — guests will now see reserved gifts labeled "Already Reserved".',
      );
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Unable to update wishlist privacy setting.',
      );
    } finally {
      setToggling(false);
    }
  };

  const handleSaveUpi = async (event: FormEvent) => {
    event.preventDefault();
    if (upiSaving) return;
    setUpiSaving(true);
    setUpiError(null);
    setUpiNotice(null);
    try {
      await updateWeddingUpiId(wedding.weddingId, upiDraft);
      setUpiNotice('Wedding UPI ID saved.');
    } catch (err) {
      setUpiError(err instanceof Error ? err.message : 'Unable to update UPI ID.');
    } finally {
      setUpiSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Surprise Mode / Hide Reserved Gifts */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Wishlist Privacy &amp; Surprise Mode
            </h2>
            <p className="mt-1 text-sm text-[#5E544E]">
              Control how reserved gifts appear on your public guest wishlist. Enforced directly on
              the server.
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
        </div>

        {settingsNotice && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{settingsNotice}</span>
          </div>
        )}

        {settingsError && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{settingsError}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2.5">
              <p className="text-base font-semibold text-[#221E1C]">
                Hide reserved gifts from guests
              </p>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded-md border ${
                  hideReservedGifts
                    ? 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]'
                    : 'bg-[#F2F0EE] text-[#5E544E] border-[#DDD6CF]'
                }`}
              >
                {hideReservedGifts ? 'ON · Surprise Mode' : 'OFF'}
              </span>
            </div>
            <p className="text-sm text-[#5E544E] leading-relaxed">
              <strong>When ON (Default):</strong> Reserved gifts are excluded from the guest
              wishlist so guests only see gifts still available to reserve.
            </p>
            <p className="text-sm text-[#5E544E] leading-relaxed">
              <strong>When OFF:</strong> Reserved gifts remain visible to guests with an{' '}
              <em>&ldquo;Already Reserved&rdquo;</em> label. Guest names and reservation details
              always remain strictly private.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={hideReservedGifts}
            aria-label="Hide reserved gifts from guests"
            disabled={toggling}
            onClick={() => void handleToggleSurpriseMode()}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
              hideReservedGifts ? 'bg-[#221E1C]' : 'bg-[#D8CBBF]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-[#FFFDFA] transition-transform ${
                hideReservedGifts ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* UPI Settings */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
          Wedding UPI ID (Optional)
        </h3>
        <p className="mt-1 text-sm text-[#5E544E]">
          Saved on your wedding profile for future cash-blessing features.
        </p>

        {upiNotice && (
          <div className="mt-4 p-3 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-xs text-[#2F6B48]">
            {upiNotice}
          </div>
        )}
        {upiError && (
          <div className="mt-4 p-3 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-xs text-[#8F2D2D]">
            {upiError}
          </div>
        )}

        <form onSubmit={handleSaveUpi} className="mt-4 flex flex-col sm:flex-row gap-3 max-w-lg">
          <input
            type="text"
            value={upiDraft}
            onChange={(e) => setUpiDraft(e.target.value)}
            placeholder="name@okhdfcbank"
            maxLength={100}
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
          <button
            type="submit"
            disabled={upiSaving}
            className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
          >
            {upiSaving ? 'Saving…' : 'Save UPI ID'}
          </button>
        </form>
      </section>
    </div>
  );
}
