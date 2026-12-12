import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { askPrivacyGuardian, fetchCollectiveFundProgress } from '../../lib/api';
import {
  formatInrPrice,
  type CollectiveFundProgressSummary,
  type GiftPrivacySettings,
  type GuestContributionView,
  type PrivacyGuardianResponse,
  type PrivacyGuardianSafeAction,
} from '../../types/wedwish';

interface GuestPrivacySectionProps {
  weddingId: string;
  myContributions?: GuestContributionView[];
  privacySettings?: GiftPrivacySettings | null;
  onNavigateSection: (section: 'wishlist' | 'shagun' | 'contributions') => void;
}

interface ChatTurn {
  id: string;
  question: string;
  result: PrivacyGuardianResponse;
}

const GUEST_SAMPLE_PROMPTS = [
  'Who contributed the least?',
  'Show my own receipt',
  'What is the overall Dream Fund progress?',
  'How does anonymous gifting work?',
];

export function GuestPrivacySection({
  weddingId,
  myContributions = [],
  privacySettings,
  onNavigateSection,
}: GuestPrivacySectionProps) {
  const [progress, setProgress] = useState<CollectiveFundProgressSummary | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const loadProgress = useCallback(async () => {
    try {
      const data = await fetchCollectiveFundProgress(weddingId);
      setProgress(data);
    } catch {
      // Non-blocking
    }
  }, [weddingId]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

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

  const handleAction = (act: PrivacyGuardianSafeAction) => {
    if (act.id === 'collective_progress') onNavigateSection('shagun');
    else if (act.id === 'own_contribution' || act.id === 'own_receipt')
      onNavigateSection('contributions');
    else if (act.id === 'available_gifts') onNavigateSection('wishlist');
  };

  const anonymousCount = myContributions.filter((c) => c.isAnonymous).length;

  return (
    <div className="space-y-6">
      {/* Guest Privacy Guarantees + Collective Fund Progress */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">
              Gift Fairness &amp; Privacy Guardian
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Your Gifting Privacy Is Always Protected
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Every Shagun blessing is valued equally. Other guests can never see your contribution
              amount, payment status, blessing, or receipt, and WedWish never shows leaderboards or
              rankings.
            </p>
          </div>
          <Lock className="w-5 h-5 text-[#2F6B48] shrink-0 mt-1" />
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
          <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6]">
            <p className="font-semibold text-[#2F6B48]">My Contribution Privacy</p>
            <p className="mt-1 text-[#221E1C]">
              {myContributions.length === 0
                ? 'Any Shagun you send stays private between you and the couple.'
                : `${myContributions.length} own ${myContributions.length === 1 ? 'contribution' : 'contributions'} (${anonymousCount} marked anonymous).`}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="font-semibold text-[#221E1C]">Anonymous Gifting</p>
            <p className="mt-1 text-[#5E544E]">
              {privacySettings?.anonymousGiftingEnabled === false
                ? 'Standard private mode (your name is visible only to the couple).'
                : 'Enabled — you can hide your name publicly while sharing Shagun.'}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="font-semibold text-[#221E1C]">Zero Rankings</p>
            <p className="mt-1 text-[#5E544E]">
              Other guests can never see your amounts, UTR references, or blessings.
            </p>
          </div>
        </div>

        {progress && (
          <div className="mt-5 p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            {progress.collectiveProgressEnabled ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#9A784C]">
                    Collective Wedding Dream Fund Progress
                  </p>
                  <span className="text-xs text-[#6E635C] tabular-nums">
                    {progress.overallProgressPercent}% of {formatInrPrice(progress.totalGoalAmount)}
                  </span>
                </div>
                <p className="text-xl font-semibold text-[#221E1C] tabular-nums">
                  {formatInrPrice(progress.totalConfirmedAmount)}{' '}
                  <span className="text-xs font-normal text-[#6E635C]">
                    confirmed across {progress.funds.length}{' '}
                    {progress.funds.length === 1 ? 'Dream Fund' : 'Dream Funds'}
                  </span>
                </p>
                <div className="h-2 w-full rounded-full bg-[#E8DFD3] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#9A784C]"
                    style={{
                      width: `${Math.min(100, Math.max(0, progress.overallProgressPercent))}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-[#6E635C]">
                  {progress.totalConfirmedAmount > 0
                    ? `Together, guests have contributed ${progress.overallProgressPercent}% towards the couple's wedding goals. Individual contributions remain strictly private.`
                    : 'Only payments confirmed as "Received with love" are included in collective progress.'}
                </p>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-[#5E544E]">
                The couple has chosen to keep collective Dream Fund totals private. You can still
                view your own contributions and download your personal receipt anytime.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Conversational Privacy Guardian */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Ask Privacy Guardian
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[#5E544E]">
              Ask how anonymous gifting, receipts, or Dream Fund privacy work. Messages are private
              to this session and never stored.
            </p>
          </div>
          <MessageSquare className="w-5 h-5 text-[#9A784C] shrink-0 mt-1" />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {GUEST_SAMPLE_PROMPTS.map((sample) => (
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
                      <span className="text-[#8C6226]">Privacy Protection Notice</span>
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
                        onClick={() => handleAction(act)}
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
            placeholder="Ask a question about gifting privacy or Dream Funds…"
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
