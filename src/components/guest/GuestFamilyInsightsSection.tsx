import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  HeartHandshake,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { fetchGuestOwnFamilyInsights } from '../../lib/api';
import {
  CONTRIBUTION_STATUS_LABELS,
  formatInrPrice,
  formatIsoDateTime,
  type GuestFamilyInsightsSummary,
} from '../../types/wedwish';

interface GuestFamilyInsightsSectionProps {
  weddingId: string;
  onGoToShagun: () => void;
  onGoToGroupGifts: () => void;
}

export function GuestFamilyInsightsSection({
  weddingId,
  onGoToShagun,
  onGoToGroupGifts,
}: GuestFamilyInsightsSectionProps) {
  const [data, setData] = useState<GuestFamilyInsightsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGuestOwnFamilyInsights(weddingId);
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load your personal gifting insights.',
      );
    } finally {
      setLoading(false);
    }
  }, [weddingId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">
              Personal Gifting Summary · Private to You
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              My Family Gifting Insights
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Review your own blessings for this wedding alongside respectful Indian Shagun
              etiquette guidance. No other guest&apos;s gifts or the couple&apos;s private family
              Chandlo Book are ever shown here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh my family gifting insights"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center shrink-0 self-start cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <p className="mt-6 text-sm text-[#7A6E66]">Loading your private gifting summary…</p>
        ) : data ? (
          <div className="mt-6 space-y-6">
            {/* Personal Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
                <p className="text-xs text-[#7A6E66]">My Confirmed Shagun</p>
                <p className="mt-1 text-xl font-semibold text-[#2F6B48] tabular-nums">
                  {formatInrPrice(data.ownSummary.totalConfirmedAmount)}
                </p>
                <p className="text-xs text-[#7A6E66] tabular-nums">
                  {data.ownSummary.confirmedCount} received with love
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
                <p className="text-xs text-[#7A6E66]">Total Submissions</p>
                <p className="mt-1 text-xl font-semibold text-[#221E1C] tabular-nums">
                  {data.ownSummary.totalContributionsCount}
                </p>
                <p className="text-xs text-[#7A6E66] tabular-nums">
                  {data.ownSummary.awaitingCheckCount} awaiting check
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
                <p className="text-xs text-[#7A6E66]">Anonymous Blessings</p>
                <p className="mt-1 text-xl font-semibold text-[#221E1C] tabular-nums">
                  {data.ownSummary.anonymousCount}
                </p>
                <p className="text-xs text-[#7A6E66]">Identity hidden publicly</p>
              </div>
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
                <p className="text-xs text-[#7A6E66]">Occasions Blessed</p>
                <p className="mt-1 text-sm font-semibold text-[#221E1C] truncate">
                  {data.ownSummary.occasionsBlessed.join(', ') || 'None yet'}
                </p>
                <p className="text-xs text-[#7A6E66]">
                  {data.ownSummary.mostRecentContributionDate
                    ? formatIsoDateTime(data.ownSummary.mostRecentContributionDate)
                    : 'No blessings yet'}
                </p>
              </div>
            </div>

            {/* Own Contribution History */}
            {data.ownEntries.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#9A784C]">
                  Your Personal Record for {data.weddingLabel}
                </h3>
                <div className="overflow-x-auto rounded-xl border border-[#E6DDD3]">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#F5EFE7] text-[#5E544E]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Dream Fund</th>
                        <th className="px-3.5 py-2.5 font-medium">Occasion</th>
                        <th className="px-3.5 py-2.5 font-medium">Amount</th>
                        <th className="px-3.5 py-2.5 font-medium">Privacy</th>
                        <th className="px-3.5 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE7DD]">
                      {data.ownEntries.map((entry) => (
                        <tr key={entry.contributionId}>
                          <td className="px-3.5 py-2.5 font-medium text-[#221E1C]">
                            {entry.fundTitle}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">{entry.occasion}</td>
                          <td className="px-3.5 py-2.5 font-semibold text-[#2F6B48] tabular-nums">
                            {formatInrPrice(entry.amount)}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">
                            {entry.isAnonymous ? 'Anonymous' : 'Private to couple'}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">
                            {CONTRIBUTION_STATUS_LABELS[entry.status]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#221E1C]">
                    No Shagun recorded under your guest session yet
                  </p>
                  <p className="mt-1 text-xs text-[#6E635C]">
                    Send a personal Shagun blessing or collaborate voluntarily on a Group Gift.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onGoToShagun}
                    className="min-h-[40px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <HeartHandshake className="w-3.5 h-3.5" />
                    <span>Send Shagun</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToGroupGifts}
                    className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] cursor-pointer"
                  >
                    Explore Group Gifts
                  </button>
                </div>
              </div>
            )}

            {/* Cultural Shagun Guidance */}
            <div className="p-5 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3">
              <p className="text-xs font-semibold text-[#9A784C] inline-flex items-center gap-1.5 uppercase tracking-wide">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Warm Shagun Etiquette &amp; Cultural Notes</span>
              </p>
              <ul className="space-y-2 text-xs sm:text-sm text-[#5E544E]">
                {data.culturalGuidance.map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#2F6B48] shrink-0 mt-0.5" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Strict Privacy Boundary Notice */}
            <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-xs text-[#2F6B48] space-y-1">
              <p className="font-semibold inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Strict Guest Privacy Boundary</span>
              </p>
              <p>{data.privacyNotice}</p>
              <p className="text-[#5E544E] pt-1">{data.disclaimer}</p>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
