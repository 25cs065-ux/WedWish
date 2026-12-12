import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, IndianRupee, Lock, ShieldCheck } from 'lucide-react';
import {
  fetchWeddingPrivacySettings,
  updateWeddingPrivacySettings,
  updateWeddingSettingsOnServer,
  updateWeddingUpiOnServer,
} from '../../lib/api';
import {
  DEFAULT_GIFT_PRIVACY_SETTINGS,
  VALIDATION_RULES,
  type GiftPrivacySettings,
  type Wedding,
  type WeddingUpiPublicInfo,
} from '../../types/wedwish';

interface SettingsTabProps {
  wedding: Wedding;
  onSettingsUpdated: (hideReservedGifts: boolean) => void;
  onUpiUpdated?: (upi: WeddingUpiPublicInfo) => void;
}

export function SettingsTab({
  wedding,
  onSettingsUpdated,
  onUpiUpdated,
}: SettingsTabProps) {
  const hideReservedGifts = wedding.settings?.hideReservedGifts ?? true;

  const [toggling, setToggling] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const [upiDraft, setUpiDraft] = useState(wedding.upiId || '');
  const [receivingNameDraft, setReceivingNameDraft] = useState(
    wedding.receivingName || `${wedding.partner1Name} & ${wedding.partner2Name}`,
  );
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiNotice, setUpiNotice] = useState<string | null>(null);
  const [upiError, setUpiError] = useState<string | null>(null);

  // Feature 2: Gift Privacy Settings
  const [privacySettings, setPrivacySettings] = useState<GiftPrivacySettings>(
    wedding.privacySettings || DEFAULT_GIFT_PRIVACY_SETTINGS,
  );
  const [privacySavingKey, setPrivacySavingKey] = useState<string | null>(null);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  useEffect(() => {
    setUpiDraft(wedding.upiId || '');
    setReceivingNameDraft(
      wedding.receivingName || `${wedding.partner1Name} & ${wedding.partner2Name}`,
    );
  }, [wedding.upiId, wedding.receivingName, wedding.partner1Name, wedding.partner2Name]);

  useEffect(() => {
    let active = true;
    fetchWeddingPrivacySettings(wedding.weddingId)
      .then((loaded) => {
        if (active) setPrivacySettings(loaded);
      })
      .catch(() => {
        // Retain current or default privacy-first settings
      });
    return () => {
      active = false;
    };
  }, [wedding.weddingId]);

  const handleTogglePrivacyPreference = async (
    key: 'hideContributorIdentities' | 'anonymousGiftingEnabled' | 'collectiveProgressEnabled',
  ) => {
    if (privacySavingKey) return;
    const nextValue = !privacySettings[key];
    setPrivacySavingKey(key);
    setPrivacyError(null);
    setPrivacyNotice(null);
    try {
      const updated = await updateWeddingPrivacySettings(wedding.weddingId, {
        [key]: nextValue,
      });
      setPrivacySettings(updated);
      setPrivacyNotice('Gift Privacy Settings updated and enforced immediately on the server.');
    } catch (err) {
      setPrivacyError(
        err instanceof Error ? err.message : 'Unable to update Gift Privacy Settings.',
      );
    } finally {
      setPrivacySavingKey(null);
    }
  };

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
      const updated = await updateWeddingUpiOnServer(wedding.weddingId, {
        upiId: upiDraft.trim(),
        receivingName: receivingNameDraft.trim(),
      });
      onUpiUpdated?.(updated);
      setUpiNotice(
        updated.upiConfigured
          ? `Shagun UPI settings saved (${updated.upiId} · ${updated.receivingName}).`
          : 'UPI ID cleared. Guests will see that UPI Shagun is not yet configured.',
      );
    } catch (err) {
      setUpiError(err instanceof Error ? err.message : 'Unable to update UPI settings.');
    } finally {
      setUpiSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Shagun UPI Settings */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Shagun Receiving UPI Details
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Configure the UPI ID and payee name displayed when guests contribute Shagun to your
              Dream Funds. Payments go directly from guests&apos; UPI apps to your bank account, and
              you verify each transaction manually in Shagun Management.
            </p>
          </div>
          <IndianRupee className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
        </div>

        {upiNotice && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{upiNotice}</span>
          </div>
        )}
        {upiError && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{upiError}</span>
          </div>
        )}

        <form onSubmit={handleSaveUpi} className="mt-6 space-y-4 max-w-xl">
          <div>
            <label
              htmlFor="settings-upi-id"
              className="block text-xs font-medium text-[#5E544E] mb-1.5"
            >
              Receiving UPI ID
            </label>
            <input
              id="settings-upi-id"
              type="text"
              value={upiDraft}
              onChange={(e) => setUpiDraft(e.target.value)}
              placeholder="e.g., couple@okhdfcbank or 9876543210@ybl"
              maxLength={VALIDATION_RULES.UPI_MAX}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            />
            <p className="mt-1.5 text-xs text-[#7A6E66]">
              Used to build NPCI UPI intent links and scannable QR codes for your Dream Funds.
            </p>
          </div>

          <div>
            <label
              htmlFor="settings-receiving-name"
              className="block text-xs font-medium text-[#5E544E] mb-1.5"
            >
              Receiving Payee Name
            </label>
            <input
              id="settings-receiving-name"
              type="text"
              value={receivingNameDraft}
              onChange={(e) => setReceivingNameDraft(e.target.value)}
              placeholder={`${wedding.partner1Name} & ${wedding.partner2Name}`}
              maxLength={VALIDATION_RULES.RECEIVING_NAME_MAX}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            />
            <p className="mt-1.5 text-xs text-[#7A6E66]">
              Shown to guests in their UPI app and QR payment instructions.
            </p>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={upiSaving}
              className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
            >
              {upiSaving ? 'Saving…' : 'Save UPI Settings'}
            </button>
          </div>
        </form>
      </section>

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
                className={`text-xs font-semibold ${
                  hideReservedGifts ? 'text-[#2F6B48]' : 'text-[#6E635C]'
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

      {/* Feature 2: Gift Privacy Settings */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Gift Privacy Settings
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Protect guest dignity and control how anonymous gifting and collective Dream Fund
              progress appear to guests. Core cross-guest isolation guarantees cannot be weakened.
            </p>
          </div>
          <Lock className="w-5 h-5 text-[#2F6B48] shrink-0 mt-1" />
        </div>

        {privacyNotice && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{privacyNotice}</span>
          </div>
        )}

        {privacyError && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{privacyError}</span>
          </div>
        )}

        {/* Non-overridable privacy invariants */}
        <div className="mt-6 p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] space-y-2 text-xs sm:text-sm">
          <p className="font-semibold text-[#2F6B48] inline-flex items-center gap-1.5">
            <Lock className="w-4 h-4" />
            <span>Always Enforced (Non-Overridable Safeguards)</span>
          </p>
          <ul className="space-y-1 text-[#221E1C] list-disc pl-5">
            <li>Hide individual contribution amounts from other guests (Always ON)</li>
            <li>Disable contributor rankings, leaderboards, and comparisons (Always ON)</li>
            <li>Guests can view only their own contributions &amp; receipts (Always ON)</li>
          </ul>
        </div>

        {/* Toggleable couple preferences */}
        <div className="mt-6 divide-y divide-[#ECE3D8]">
          {[
            {
              key: 'anonymousGiftingEnabled' as const,
              title: 'Allow anonymous gifting',
              description:
                'Let guests hide their name publicly and from other guests while retaining UPI details for your manual payment verification.',
              checked: privacySettings.anonymousGiftingEnabled,
            },
            {
              key: 'collectiveProgressEnabled' as const,
              title: 'Show collective Dream Fund progress to guests',
              description:
                'Display overall confirmed Dream Fund totals and percentage bars to guests (individual contributions are never shown). Turn off to hide collective totals too.',
              checked: privacySettings.collectiveProgressEnabled,
            },
            {
              key: 'hideContributorIdentities' as const,
              title: 'Hide contributor identities in public summaries',
              description:
                'Ensure guest names never appear on public wedding views or guest-safe summary downloads.',
              checked: privacySettings.hideContributorIdentities,
            },
          ].map((item) => (
            <div
              key={item.key}
              className="py-5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 max-w-2xl">
                <p className="text-sm sm:text-base font-semibold text-[#221E1C]">{item.title}</p>
                <p className="text-xs sm:text-sm text-[#5E544E] leading-relaxed">
                  {item.description}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.checked}
                aria-label={item.title}
                disabled={privacySavingKey !== null}
                onClick={() => void handleTogglePrivacyPreference(item.key)}
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  item.checked ? 'bg-[#221E1C]' : 'bg-[#D8CBBF]'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-[#FFFDFA] transition-transform ${
                    item.checked ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

