import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  Edit3,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createFamilyRelationship,
  deleteFamilyRelationship,
  fetchFamilyRelationships,
  queryFamilyGiftingInsight,
  updateFamilyRelationship,
} from '../../lib/api';
import {
  CHANDLO_COMMON_OCCASIONS,
  DEMO_WEDDING_ID,
  FAMILY_RELATIONSHIP_CATEGORIES,
  RECIPROCITY_DISCLAIMER,
  RECIPROCITY_PRIVACY_NOTICE,
  VALIDATION_RULES,
  formatInrPrice,
  formatIsoDateTime,
  type FamilyGiftingInsightResult,
  type FamilyMatchCandidate,
  type FamilyRelationshipRecord,
  type MatchingConfidence,
} from '../../types/wedwish';

interface FamilyInsightsTabProps {
  weddingId: string;
}

const CONFIDENCE_STYLES: Record<MatchingConfidence, string> = {
  High: 'bg-[#EEF6F0] text-[#2F6B48] border-[#CFE5D6]',
  Medium: 'bg-[#FBF4E7] text-[#8C6226] border-[#E6D4B5]',
  Low: 'bg-[#FDF2F2] text-[#8F2D2D] border-[#EBCACA]',
};

export function FamilyInsightsTab({ weddingId }: FamilyInsightsTabProps) {
  const [families, setFamilies] = useState<FamilyRelationshipRecord[]>([]);
  const [loadingFamilies, setLoadingFamilies] = useState(true);
  const [familiesError, setFamiliesError] = useState<string | null>(null);

  // Reciprocity lookup state
  const [searchName, setSearchName] = useState('');
  const [searchVillage, setSearchVillage] = useState('');
  const [searchOccasion, setSearchOccasion] = useState<string>('Wedding');
  const [querying, setQuerying] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [insight, setInsight] = useState<FamilyGiftingInsightResult | null>(null);

  // Family Registry CRUD modal/form state
  const [showForm, setShowForm] = useState(false);
  const [editingFamily, setEditingFamily] = useState<FamilyRelationshipRecord | null>(null);
  const [familyName, setFamilyName] = useState('');
  const [primaryContactName, setPrimaryContactName] = useState('');
  const [alternateNamesInput, setAlternateNamesInput] = useState('');
  const [village, setVillage] = useState('');
  const [relationship, setRelationship] = useState<string>(FAMILY_RELATIONSHIP_CATEGORIES[0]);
  const [notes, setNotes] = useState('');
  const [savingFamily, setSavingFamily] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadFamilies = useCallback(async () => {
    setLoadingFamilies(true);
    setFamiliesError(null);
    try {
      const list = await fetchFamilyRelationships(weddingId);
      setFamilies(Array.isArray(list) ? list : []);
    } catch (err) {
      setFamiliesError(
        err instanceof Error ? err.message : 'Unable to load saved family relationships.',
      );
    } finally {
      setLoadingFamilies(false);
    }
  }, [weddingId]);

  useEffect(() => {
    void loadFamilies();
  }, [loadFamilies]);

  const runInsightQuery = async (params: {
    searchName?: string;
    village?: string;
    occasion?: string;
    familyId?: string | null;
    candidateId?: string | null;
  }) => {
    setQuerying(true);
    setQueryError(null);
    try {
      const res = await queryFamilyGiftingInsight(weddingId, params);
      setInsight(res);
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : 'Unable to generate family gifting insight.',
      );
    } finally {
      setQuerying(false);
    }
  };

  const handleLookupSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!searchName.trim() && !searchVillage.trim()) {
      setQueryError('Enter a family/guest name or village to search confirmed Chandlo records.');
      return;
    }
    void runInsightQuery({
      searchName: searchName.trim(),
      village: searchVillage.trim(),
      occasion: searchOccasion,
    });
  };

  const handleSelectCandidate = (candidate: FamilyMatchCandidate) => {
    void runInsightQuery({
      searchName: searchName.trim() || candidate.familyName,
      village: searchVillage.trim() || candidate.village,
      occasion: searchOccasion,
      familyId: candidate.familyId,
      candidateId: candidate.candidateId,
    });
  };

  const handleQuickLookupFamily = (family: FamilyRelationshipRecord) => {
    setSearchName(family.familyName);
    setSearchVillage(family.village || '');
    void runInsightQuery({
      searchName: family.familyName,
      village: family.village || '',
      occasion: searchOccasion,
      familyId: family.familyId,
    });
  };

  const openCreateForm = () => {
    setEditingFamily(null);
    setFamilyName('');
    setPrimaryContactName('');
    setAlternateNamesInput('');
    setVillage('');
    setRelationship(FAMILY_RELATIONSHIP_CATEGORIES[0]);
    setNotes('');
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (family: FamilyRelationshipRecord) => {
    setEditingFamily(family);
    setFamilyName(family.familyName);
    setPrimaryContactName(family.primaryContactName || '');
    setAlternateNamesInput((family.alternateNames || []).join(', '));
    setVillage(family.village || '');
    setRelationship(family.relationship || FAMILY_RELATIONSHIP_CATEGORIES[0]);
    setNotes(family.notes || '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSaveFamily = async (event: FormEvent) => {
    event.preventDefault();
    if (savingFamily) return;
    setFormError(null);

    const cleanName = familyName.trim();
    if (cleanName.length < 2) {
      setFormError('Please enter a family name (at least 2 characters).');
      return;
    }

    const alternateNames = alternateNamesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingFamily(true);
    try {
      if (editingFamily) {
        await updateFamilyRelationship(weddingId, editingFamily.familyId, {
          familyName: cleanName,
          primaryContactName: primaryContactName.trim(),
          alternateNames,
          village: village.trim(),
          relationship,
          notes: notes.trim(),
        });
      } else {
        await createFamilyRelationship(weddingId, {
          familyName: cleanName,
          primaryContactName: primaryContactName.trim(),
          alternateNames,
          village: village.trim(),
          relationship,
          notes: notes.trim(),
        });
      }
      setShowForm(false);
      setEditingFamily(null);
      await loadFamilies();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save family profile.');
    } finally {
      setSavingFamily(false);
    }
  };

  const handleDeleteFamily = async (family: FamilyRelationshipRecord) => {
    if (deletingId) return;
    setDeletingId(family.familyId);
    setFamiliesError(null);
    try {
      await deleteFamilyRelationship(weddingId, family.familyId);
      setFamilies((prev) => prev.filter((f) => f.familyId !== family.familyId));
    } catch (err) {
      setFamiliesError(err instanceof Error ? err.message : 'Unable to delete family profile.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & AI Reciprocity Intelligence Section */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">
              AI Shagun Reciprocity Intelligence · Couple-Only
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              Family Gifting Insights
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Search confirmed Chandlo Book history across English, Hindi, or Gujarati spellings to
              remember past family blessings and view optional, culturally respectful reference
              ranges for upcoming occasions.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-xs font-medium text-[#2F6B48] shrink-0 self-start">
            <Lock className="w-3.5 h-3.5" />
            <span>Private to Couple</span>
          </div>
        </div>

        <form onSubmit={handleLookupSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label
              htmlFor="family-search-name"
              className="block text-xs font-medium text-[#5E544E] mb-1"
            >
              Family or Guest Name (English / हिंदी / ગુજરાતી)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C7E75] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="family-search-name"
                type="text"
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
                maxLength={VALIDATION_RULES.FAMILY_NAME_MAX}
                placeholder="e.g., Rameshbhai Patel, पटेल परिवार, પટેલ"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="family-search-village"
              className="block text-xs font-medium text-[#5E544E] mb-1"
            >
              Village / City (Optional)
            </label>
            <input
              id="family-search-village"
              type="text"
              value={searchVillage}
              onChange={(e) => setSearchVillage(e.target.value)}
              maxLength={VALIDATION_RULES.CHANDLO_VILLAGE_MAX}
              placeholder="e.g., Surat, Anand"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="family-search-occasion"
              className="block text-xs font-medium text-[#5E544E] mb-1"
            >
              Upcoming Occasion
            </label>
            <select
              id="family-search-occasion"
              value={searchOccasion}
              onChange={(e) => setSearchOccasion(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            >
              {CHANDLO_COMMON_OCCASIONS.map((occ) => (
                <option key={occ} value={occ}>
                  {occ}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={querying}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{querying ? 'Analyzing…' : 'Get Insight'}</span>
            </button>
          </div>
        </form>

        {weddingId === DEMO_WEDDING_ID && (
          <div className="mt-4 pt-4 border-t border-[#EFE7DD]">
            <p className="text-xs font-medium text-[#7A6E66] mb-2">
              Quick demo lookups (WW-DEMO-2027):
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: 'High confidence (Gujarati): રમેશભાઈ પટેલ · Anand',
                  name: 'રમેશભાઈ પટેલ',
                  village: 'Anand',
                },
                {
                  label: 'Name variant (Hindi): रमेशभाई पटेल · Anand',
                  name: 'रमेशभाई पटेल',
                  village: 'Anand',
                },
                {
                  label: 'Duplicate disambiguation: Ramesh Patel (Anand vs Surat)',
                  name: 'Ramesh Patel',
                  village: '',
                },
                {
                  label: 'Medium confidence: Suresh Sheh',
                  name: 'Suresh Sheh',
                  village: '',
                },
                {
                  label: 'Low confidence (different city): Mukul Trivedi · Jaipur',
                  name: 'Mukul Trivedi',
                  village: 'Jaipur',
                },
                {
                  label: 'Insufficient history (1 incomplete record): Kiran Patel',
                  name: 'Kiran Patel',
                  village: '',
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={querying}
                  onClick={() => {
                    setSearchName(preset.name);
                    setSearchVillage(preset.village);
                    void runInsightQuery({
                      searchName: preset.name,
                      village: preset.village,
                      occasion: searchOccasion,
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#DDD1C4] bg-[#FAF7F2] text-xs text-[#221E1C] hover:bg-[#F2EAE0] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {queryError && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{queryError}</span>
          </div>
        )}

        {/* Insight Result Card */}
        {insight && (
          <div className="mt-6 space-y-5 pt-6 border-t border-[#ECE3D8]">
            {/* Disambiguation Required */}
            {insight.needsDisambiguation && insight.candidates.length > 0 && (
              <div className="p-5 rounded-2xl bg-[#FBF4E7] border border-[#E6D4B5] space-y-3">
                <div className="flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-[#8C6226] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#221E1C]">
                      Multiple Families Matched — Please Confirm
                    </h3>
                    <p className="text-xs text-[#5E544E] mt-0.5">
                      WedWish never merges families automatically. Choose the exact family below to
                      view their confirmed Chandlo history.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {insight.candidates.map((cand) => (
                    <button
                      key={cand.candidateId}
                      type="button"
                      disabled={querying}
                      onClick={() => handleSelectCandidate(cand)}
                      className="text-left p-4 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3] hover:border-[#9A784C] transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#221E1C]">{cand.familyName}</p>
                          {cand.primaryContactName &&
                            cand.primaryContactName !== cand.familyName && (
                              <p className="text-xs text-[#6E635C]">{cand.primaryContactName}</p>
                            )}
                        </div>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${CONFIDENCE_STYLES[cand.confidence]}`}
                        >
                          {cand.confidence}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#5E544E]">
                        {[cand.village, cand.relationship].filter(Boolean).join(' · ') ||
                          'Confirmed Chandlo match'}
                      </p>
                      <p className="mt-1 text-xs text-[#7A6E66] tabular-nums">
                        {cand.recordCount} confirmed {cand.recordCount === 1 ? 'record' : 'records'}{' '}
                        · Total {formatInrPrice(cand.totalConfirmedAmount)}
                      </p>
                      {cand.matchReasons.length > 0 && (
                        <p className="mt-1 text-[11px] text-[#8C6D46]">
                          {cand.matchReasons.join(' · ')}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Matched or Insufficient Data Result */}
            {!insight.needsDisambiguation && (
              <div className="p-5 sm:p-6 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
                        {insight.matchedFamily?.familyName ||
                          insight.query.searchName ||
                          'Family Insight'}
                      </h3>
                      <span
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-md border ${CONFIDENCE_STYLES[insight.matchingConfidence]}`}
                      >
                        {insight.matchingConfidence} Confidence
                      </span>
                    </div>
                    {insight.matchedFamily && (
                      <p className="mt-1 text-xs sm:text-sm text-[#5E544E]">
                        {[
                          insight.matchedFamily.primaryContactName &&
                          insight.matchedFamily.primaryContactName !==
                            insight.matchedFamily.familyName
                            ? `Primary contact: ${insight.matchedFamily.primaryContactName}`
                            : '',
                          insight.matchedFamily.village,
                          insight.matchedFamily.relationship,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-[#7A6E66]">
                    Occasion: <strong className="text-[#221E1C]">{insight.query.occasion}</strong>
                  </p>
                </div>

                {/* Summary Metrics & Optional Suggested Range */}
                {!insight.insufficientData && insight.suggestedRange ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3]">
                      <p className="text-xs text-[#7A6E66]">Optional Reference Range</p>
                      <p className="mt-1 text-xl font-semibold text-[#2F6B48] tabular-nums">
                        {formatInrPrice(insight.suggestedRange.minInr)} –{' '}
                        {formatInrPrice(insight.suggestedRange.maxInr)}
                      </p>
                      <p className="mt-1 text-[11px] text-[#7A6E66]">
                        Grounded in confirmed history · Non-binding
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3]">
                      <p className="text-xs text-[#7A6E66]">Confirmed History</p>
                      <p className="mt-1 text-xl font-semibold text-[#221E1C] tabular-nums">
                        {insight.previousContributionSummary.recordCount}{' '}
                        {insight.previousContributionSummary.recordCount === 1
                          ? 'blessing'
                          : 'blessings'}
                      </p>
                      <p className="mt-1 text-xs text-[#6E635C] tabular-nums">
                        Total {formatInrPrice(insight.previousContributionSummary.totalAmount)}
                        {insight.previousContributionSummary.averageAmount !== null
                          ? ` · Avg ${formatInrPrice(insight.previousContributionSummary.averageAmount)}`
                          : ''}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3]">
                      <p className="text-xs text-[#7A6E66]">Occasions &amp; Latest</p>
                      <p className="mt-1 text-sm font-medium text-[#221E1C] truncate">
                        {insight.previousContributionSummary.occasions.join(', ') || 'Wedding'}
                      </p>
                      <p className="mt-1 text-xs text-[#6E635C]">
                        Latest:{' '}
                        {insight.previousContributionSummary.mostRecentDate
                          ? formatIsoDateTime(insight.previousContributionSummary.mostRecentDate)
                          : 'Recorded'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#FBF4E7] border border-[#E6D4B5] text-sm text-[#6F4E1E]">
                    {insight.explanation}
                  </div>
                )}

                {!insight.insufficientData && (
                  <div className="p-4 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3] space-y-2">
                    <p className="text-xs font-semibold text-[#9A784C] uppercase tracking-wide">
                      Cultural &amp; Historical Summary
                    </p>
                    <p className="text-sm text-[#221E1C] leading-relaxed">{insight.explanation}</p>
                    {insight.dataLimitations.length > 0 && (
                      <ul className="pt-2 border-t border-[#EFE7DD] space-y-1 text-xs text-[#6E635C]">
                        {insight.dataLimitations.map((lim) => (
                          <li key={lim}>• {lim}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Historical Confirmed Chandlo Records */}
                {insight.historicalRecords.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#5E544E] inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#9A784C]" />
                      <span>Matched Confirmed Chandlo Records</span>
                    </p>
                    <div className="overflow-x-auto rounded-xl border border-[#E6DDD3] bg-[#FFFDFA]">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-[#F5EFE7] text-[#5E544E]">
                          <tr>
                            <th className="px-3.5 py-2.5 font-medium">Name</th>
                            <th className="px-3.5 py-2.5 font-medium">Village</th>
                            <th className="px-3.5 py-2.5 font-medium">Occasion</th>
                            <th className="px-3.5 py-2.5 font-medium">Amount</th>
                            <th className="px-3.5 py-2.5 font-medium">Confirmed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFE7DD]">
                          {insight.historicalRecords.map((rec) => (
                            <tr key={rec.contributionId}>
                              <td className="px-3.5 py-2.5 font-medium text-[#221E1C]">
                                {rec.guestName}
                              </td>
                              <td className="px-3.5 py-2.5 text-[#5E544E]">{rec.village || '—'}</td>
                              <td className="px-3.5 py-2.5 text-[#5E544E]">{rec.occasion}</td>
                              <td className="px-3.5 py-2.5 font-semibold text-[#2F6B48] tabular-nums">
                                {formatInrPrice(rec.amount)}
                              </td>
                              <td className="px-3.5 py-2.5 text-[#7A6E66]">
                                {rec.confirmedAt ? formatIsoDateTime(rec.confirmedAt) : 'Confirmed'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Mandatory Non-Pressure Disclaimer & Privacy Notice */}
                <div className="p-3.5 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-xs text-[#5E544E] space-y-1">
                  <p>{insight.disclaimer || RECIPROCITY_DISCLAIMER}</p>
                  <p className="text-[#7A6E66]">{insight.privacyNotice || RECIPROCITY_PRIVACY_NOTICE}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Private Family Relationship Registry (Couple-Only) */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">Private Couple Registry</p>
            <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
              Saved Family Relationships
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[#5E544E]">
              Organize family aliases (English, Hindi, Gujarati), villages, and relationships to
              improve Chandlo matching without ever modifying confirmed ledger amounts.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadFamilies()}
              disabled={loadingFamilies}
              aria-label="Refresh saved families"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loadingFamilies ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Family</span>
            </button>
          </div>
        </div>

        {familiesError && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{familiesError}</span>
          </div>
        )}

        {/* Inline Create / Edit Family Form */}
        {showForm && (
          <form
            onSubmit={handleSaveFamily}
            className="mt-5 p-5 rounded-2xl bg-[#FAF7F2] border border-[#DDD1C4] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-semibold text-[#221E1C]">
                {editingFamily ? 'Edit Family Profile' : 'Add Family Profile'}
              </h4>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close form"
                className="p-1.5 rounded-lg text-[#6E635C] hover:bg-[#EFE7DD] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-xs text-[#8F2D2D]">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Family Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={VALIDATION_RULES.FAMILY_NAME_MAX}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="e.g., Rameshbhai Patel Family"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Primary Contact Name
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_RULES.FAMILY_NAME_MAX}
                  value={primaryContactName}
                  onChange={(e) => setPrimaryContactName(e.target.value)}
                  placeholder="e.g., Rameshbhai Patel"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Alternate Names / Spellings (comma-separated)
                </label>
                <input
                  type="text"
                  value={alternateNamesInput}
                  onChange={(e) => setAlternateNamesInput(e.target.value)}
                  placeholder="e.g., रमेशभाई पटेल, રમેશભાઈ પટેલ, Ramesh Patel"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Village / City
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_RULES.CHANDLO_VILLAGE_MAX}
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  placeholder="e.g., Anand, Surat"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Relationship Category
                </label>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                >
                  {FAMILY_RELATIONSHIP_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Private Couple Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_RULES.FAMILY_NOTES_MAX}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Maternal uncle's side from Nadiad"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFamily}
                className="min-h-[40px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
              >
                {savingFamily ? 'Saving…' : editingFamily ? 'Update Family' : 'Save Family'}
              </button>
            </div>
          </form>
        )}

        {/* Saved Families List */}
        {loadingFamilies ? (
          <p className="mt-6 text-sm text-[#7A6E66]">Loading saved family relationships…</p>
        ) : families.length === 0 ? (
          <div className="mt-6 py-10 text-center">
            <Users className="w-8 h-8 text-[#B69B74] mx-auto mb-2.5" />
            <p className="text-sm font-medium text-[#221E1C]">No saved family profiles yet</p>
            <p className="mt-1 text-xs sm:text-sm text-[#6E635C] max-w-md mx-auto">
              You can search Chandlo Book records directly above, or save family profiles with
              alternate Hindi/Gujarati spellings for faster future lookups.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            {families.map((fam) => (
              <div
                key={fam.familyId}
                className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-base font-semibold text-[#221E1C]">{fam.familyName}</h4>
                      {fam.primaryContactName && fam.primaryContactName !== fam.familyName && (
                        <p className="text-xs text-[#6E635C]">{fam.primaryContactName}</p>
                      )}
                    </div>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#EFE7DD] text-[#5E544E] shrink-0">
                      {fam.relationship || 'Family'}
                    </span>
                  </div>

                  {fam.village && (
                    <p className="mt-1.5 text-xs text-[#5E544E]">Village / City: {fam.village}</p>
                  )}

                  {fam.alternateNames.length > 0 && (
                    <p className="mt-1 text-xs text-[#7A6E66]">
                      Aliases: {fam.alternateNames.join(', ')}
                    </p>
                  )}

                  {fam.notes && (
                    <p className="mt-1.5 text-xs text-[#5E544E] italic">{fam.notes}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#ECE3D8] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={querying}
                    onClick={() => handleQuickLookupFamily(fam)}
                    className="text-xs font-medium text-[#9A784C] hover:text-[#221E1C] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>View Insights</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(fam)}
                      className="text-xs font-medium text-[#5E544E] hover:text-[#221E1C] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === fam.familyId}
                      onClick={() => void handleDeleteFamily(fam)}
                      className="text-xs font-medium text-[#8F2D2D] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{deletingId === fam.familyId ? 'Deleting…' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
