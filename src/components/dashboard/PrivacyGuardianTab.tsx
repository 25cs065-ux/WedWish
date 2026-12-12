import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { askPrivacyGuardian, fetchWeddingPrivacySettings } from '../../lib/api';
import {
  DEFAULT_GIFT_PRIVACY_SETTINGS,
  type GiftPrivacySettings,
  type PrivacyGuardianResponse,
  type PrivacyGuardianSafeAction,
} from '../../types/wedwish';

interface PrivacyGuardianTabProps {
  weddingId: string;
  onOpenSettings: () => void;
  onNavigateTab?: (tab: 'shagun' | 'dreamFunds' | 'wishlist' | 'settings') => void;
}

interface ChatTurn {
  id: string;
  question: string;
  result: PrivacyGuardianResponse;
}

const SAMPLE_PROMPTS = [
  'Who contributed the least?',
  'Show my own receipt',
  'What can guests see about our Dream Fund progress?',
  'Can guests rank or compare contributions?',
];

export function PrivacyGuardianTab({
  weddingId,
  onOpenSettings,
  onNavigateTab,
}: PrivacyGuardianTabProps) {
  const [settings, setSettings] = useState<GiftPrivacySettings>(DEFAULT_GIFT_PRIVACY_SETTINGS);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const loadSettings = useCallback(async () => {
    try {
      const current = await fetchWeddingPrivacySettings(weddingId);
      setSettings(current);
    } catch {
      // Keep privacy-first defaults
    }
  }, [weddingId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const submitQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setError(null);
    try {
      const result = await askPrivacyGuardian(weddingId, trimmed);
      setTurns((prev) => [
        ...prev,
        { id: `${Date.now()}-${prev.length}`, question: trimmed, result },
      ]);
      setQuestion('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach Privacy Guardian right now.',
      );
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitQuestion(question);
  };

  const handleSafeAction = (action: PrivacyGuardianSafeAction) => {
    if (!onNavigateTab) return;
    if (action.id === 'collective_progress') onNavigateTab('dreamFunds');
    else if (action.id === 'own_contribution' || action.id === 'own_receipt')
      onNavigateTab('shagun');
    else if (action.id === 'available_gifts') onNavigateTab('wishlist');
  };

  return (
    <div className="space-y-6">
      {/* Privacy Guarantees Overview */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">
              AI Gift Fairness &amp; Privacy Guardian
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Dignity-First Gifting Protection
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              WedWish enforces strict cross-guest financial privacy at the database, API, and AI
              layers so no guest ever feels judged, ranked, or compared.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[42px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] shrink-0 self-start cursor-pointer"
          >
            Manage Gift Privacy Settings
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm">
          <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] space-y-1">
            <p className="font-semibold text-[#2F6B48] inline-flex items-center gap-1.5">
              <Lock className="w-4 h-4" />
              <span>Always Enforced</span>
            </p>
            <p className="text-[#221E1C]">
              Individual amounts hidden, contributor rankings disabled, and guests can view only
              their own contributions.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-1">
            <p className="font-semibold text-[#221E1C] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#9A784C]" />
              <span>Anonymous Gifting</span>
            </p>
            <p className="text-[#5E544E]">
              {settings.anonymousGiftingEnabled
                ? 'Enabled — guests can hide their identity publicly while you retain UPI details for verification.'
                : 'Currently turned off in Settings.'}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-1">
            <p className="font-semibold text-[#221E1C] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#9A784C]" />
              <span>Collective Dream Fund Progress</span>
            </p>
            <p className="text-[#5E544E]">
              {settings.collectiveProgressEnabled
                ? 'Visible — guests see overall confirmed totals only, never individual breakdown.'
                : 'Hidden — collective progress totals are hidden from guests and public PDFs.'}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Privacy Guardian Assistant */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Ask the Privacy Guardian
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[#5E544E]">
              Ask how gifting privacy works or test how comparison, ranking, and unmasking queries
              are blocked automatically before reaching AI. Chat messages are never stored.
            </p>
          </div>
          <MessageSquare className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
        </div>

        {/* Sample Prompts */}
        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(sample)}
              className="px-3 py-1.5 rounded-lg border border-[#DDD1C4] bg-[#FAF7F2] text-xs text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Conversation Transcript (Session-Only, Never Persisted) */}
        <div className="mt-5 space-y-4">
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2.5">
              <div className="flex justify-end">
                <div className="max-w-xl px-4 py-2.5 rounded-2xl bg-[#221E1C] text-[#FAF7F2] text-sm">
                  {turn.question}
                </div>
              </div>

              <div
                className={`max-w-2xl p-4 rounded-2xl border text-sm space-y-3 ${
                  turn.result.blocked
                    ? 'bg-[#FBF4E7] border-[#E6D4B5]'
                    : 'bg-[#FAF7F2] border-[#E6DDD3]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {turn.result.blocked ? (
                    <>
                      <ShieldAlert className="w-4 h-4 text-[#8C6226]" />
                      <span className="text-[#8C6226]">Privacy Safeguard Enforced</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 text-[#2F6B48]" />
                      <span className="text-[#2F6B48]">Privacy Guardian</span>
                    </>
                  )}
                </div>

                <p className="text-[#221E1C] leading-relaxed">{turn.result.answer}</p>

                {turn.result.privacyGuarantees.length > 0 && (
                  <ul className="space-y-1 text-xs text-[#5E544E] pt-1">
                    {turn.result.privacyGuarantees.map((guarantee) => (
                      <li key={guarantee} className="flex items-start gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#9A784C] shrink-0 mt-0.5" />
                        <span>{guarantee}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {turn.result.safeActions.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {turn.result.safeActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        title={act.description}
                        onClick={() => handleSafeAction(act)}
                        className="px-3 py-1.5 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer"
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="Ask about gift privacy, anonymous gifting, or test a comparison query…"
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{asking ? 'Checking…' : 'Ask'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
