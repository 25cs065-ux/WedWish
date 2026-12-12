import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  downloadChandloBookCsv,
  downloadChandloBookPdf,
  fetchWeddingChandloBook,
} from '../../lib/api';
import {
  formatInrPrice,
  formatIsoDateTime,
  type ChandloBookResponse,
} from '../../types/wedwish';

interface ChandloBookTabProps {
  weddingId: string;
}

export function ChandloBookTab({ weddingId }: ChandloBookTabProps) {
  const [data, setData] = useState<ChandloBookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [occasionFilter, setOccasionFilter] = useState('ALL');
  const [fundFilter, setFundFilter] = useState('ALL');

  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadChandloBook = useCallback(
    async (params?: { q?: string; occasion?: string; fund?: string }) => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchWeddingChandloBook(weddingId, {
          q: params?.q ?? searchInput,
          occasion: params?.occasion ?? occasionFilter,
          fund: params?.fund ?? fundFilter,
        });
        setData(response);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load confirmed Chandlo Book ledger.',
        );
      } finally {
        setLoading(false);
      }
    },
    [weddingId, searchInput, occasionFilter, fundFilter],
  );

  // Debounced fetch when search/filter changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadChandloBook({
        q: searchInput,
        occasion: occasionFilter,
        fund: fundFilter,
      });
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loadChandloBook, searchInput, occasionFilter, fundFilter]);

  const handleDownloadCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    setError(null);
    setNotice(null);
    try {
      await downloadChandloBookCsv(weddingId, {
        q: searchInput,
        occasion: occasionFilter,
        fund: fundFilter,
      });
      setNotice('Chandlo Book CSV downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download Chandlo Book CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setError(null);
    setNotice(null);
    try {
      await downloadChandloBookPdf(weddingId, {
        q: searchInput,
        occasion: occasionFilter,
        fund: fundFilter,
      });
      setNotice('Chandlo Book PDF report downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download Chandlo Book PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const hasActiveFilters =
    Boolean(searchInput.trim()) || occasionFilter !== 'ALL' || fundFilter !== 'ALL';

  const entries = data?.entries ?? [];
  const summary = data?.summary;
  const distinctOccasions = summary?.distinctOccasions ?? [];
  const distinctFunds = summary?.distinctFunds ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Financial Summary */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[#C7A97B] via-[#DFC498] to-[#B08389]" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#9A784C]">
                <BookOpen className="w-4 h-4" />
                <span>Read-Only Financial Ledger</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#6E635C]">
                  <Lock className="w-3 h-3" />
                  <span>Confirmed Shagun Only</span>
                </span>
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] mt-1.5">
                Chandlo Book
              </h2>
              <p className="text-sm text-[#5E544E] mt-1 max-w-2xl">
                Automatically compiled from wedding money contributions confirmed as
                &ldquo;Received with love&rdquo;. Physical gifts, awaiting payments, and recheck
                items are excluded.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadCsv()}
                disabled={exportingCsv || loading}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] text-sm font-medium inline-flex items-center gap-2 hover:bg-[#F2EAE0] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#9A784C]" />
                <span>{exportingCsv ? 'Preparing CSV…' : 'Download CSV'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={exportingPdf || loading}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium inline-flex items-center gap-2 hover:bg-[#3A3330] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4 text-[#DFC498]" />
                <span>{exportingPdf ? 'Preparing PDF…' : 'Download PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => void loadChandloBook()}
                disabled={loading}
                aria-label="Refresh Chandlo Book"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Financial Summary Cards (matching Couple Dashboard) */}
          <div className="mt-6 pt-6 border-t border-[#ECE3D8] grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6]">
              <p className="text-xs font-medium text-[#2F6B48]">Total Confirmed Shagun</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {formatInrPrice(summary?.totalConfirmedAmount ?? 0)}
              </p>
              <p className="mt-0.5 text-xs text-[#2F6B48]">Matches your dashboard confirmed total</p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
              <p className="text-xs font-medium text-[#7A6E66]">Confirmed Entries</p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {summary?.totalConfirmedCount ?? 0}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66]">Verified &ldquo;Received with love&rdquo;</p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
              <p className="text-xs font-medium text-[#7A6E66]">
                {hasActiveFilters ? 'Filtered View Total' : 'Active Ledger View'}
              </p>
              <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
                {formatInrPrice(summary?.filteredAmount ?? 0)}
              </p>
              <p className="mt-0.5 text-xs text-[#7A6E66] tabular-nums">
                Showing {summary?.filteredCount ?? 0} of {summary?.totalConfirmedCount ?? 0} records
              </p>
            </div>
          </div>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filters + Read-Only Ledger Table */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pb-6 border-b border-[#ECE3D8]">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#8C7E75] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search confirmed Chandlo Book entries"
              placeholder="Search guest name, village/city, UTR, or blessing…"
              className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by occasion"
              value={occasionFilter}
              onChange={(e) => setOccasionFilter(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            >
              <option value="ALL">All Occasions</option>
              {distinctOccasions.map((occ) => (
                <option key={occ} value={occ}>
                  {occ}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by Dream Fund"
              value={fundFilter}
              onChange={(e) => setFundFilter(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            >
              <option value="ALL">All Dream Funds</option>
              {distinctFunds.map((fund) => (
                <option key={fund} value={fund}>
                  {fund}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1 flex items-center">
            <button
              type="button"
              disabled={!hasActiveFilters}
              onClick={() => {
                setSearchInput('');
                setOccasionFilter('ALL');
                setFundFilter('ALL');
              }}
              title="Reset search and filters"
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="md:hidden">Reset</span>
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="py-12 text-center">
            <div className="w-7 h-7 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-[#6E635C]">Loading confirmed Chandlo Book…</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF3E6] border border-[#E6D4B8] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
              <BookOpen className="w-5 h-5" />
            </div>
            <p className="text-base font-medium text-[#221E1C]">
              {hasActiveFilters
                ? 'No confirmed Shagun records match your filters'
                : 'No confirmed Shagun entries yet'}
            </p>
            <p className="mt-1.5 text-sm text-[#6E635C] max-w-md mx-auto leading-relaxed">
              {hasActiveFilters
                ? 'Try clearing your search query or selecting a different occasion or fund.'
                : 'Once you confirm guest Shagun payments as "Received with love" in Shagun Management, they will appear automatically in this read-only Chandlo Book.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Read-Only Table */}
            <div className="mt-5 hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECE3D8] text-xs font-medium text-[#7A6E66]">
                    <th className="py-3 pr-4">Guest &amp; Blessing</th>
                    <th className="py-3 px-4">Village / City</th>
                    <th className="py-3 px-4">Occasion</th>
                    <th className="py-3 px-4">Dream Fund</th>
                    <th className="py-3 px-4">Transaction Ref</th>
                    <th className="py-3 px-4">Confirmed Date</th>
                    <th className="py-3 pl-4 text-right">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DD] text-sm">
                  {entries.map((entry) => (
                    <tr key={entry.contributionId} className="align-top hover:bg-[#FAF7F2]/60">
                      <td className="py-3.5 pr-4 max-w-[240px]">
                        <p className="font-medium text-[#221E1C]">{entry.guestName}</p>
                        {entry.blessing && (
                          <p className="mt-0.5 text-xs text-[#6E635C] italic line-clamp-2">
                            &ldquo;{entry.blessing}&rdquo;
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5E544E]">
                        {entry.village || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5E544E]">
                        {entry.occasion || 'Wedding'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#221E1C] font-medium">
                        {entry.fundTitle}
                      </td>
                      <td className="py-3.5 px-4 font-mono-code text-xs text-[#221E1C]">
                        {entry.transactionReference || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5E544E] whitespace-nowrap tabular-nums">
                        {formatIsoDateTime(entry.confirmedAt || entry.submittedAt)}
                      </td>
                      <td className="py-3.5 pl-4 text-right font-semibold text-[#2F6B48] tabular-nums whitespace-nowrap">
                        {formatInrPrice(entry.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#D8CBBF] bg-[#FAF7F2]">
                    <td colSpan={6} className="py-3.5 px-4 text-sm font-semibold text-[#221E1C]">
                      TOTAL ({entries.length}{' '}
                      {entries.length === 1 ? 'confirmed entry' : 'confirmed entries'})
                    </td>
                    <td className="py-3.5 pl-4 text-right text-base font-semibold text-[#2F6B48] tabular-nums whitespace-nowrap">
                      {formatInrPrice(summary?.filteredAmount ?? 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Read-Only Cards */}
            <div className="mt-5 space-y-3 lg:hidden">
              {entries.map((entry) => (
                <article
                  key={entry.contributionId}
                  className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#221E1C]">{entry.guestName}</p>
                      <p className="text-xs text-[#6E635C]">
                        {entry.occasion || 'Wedding'} · {entry.fundTitle}
                        {entry.village ? ` · ${entry.village}` : ''}
                      </p>
                    </div>
                    <p className="text-base font-semibold text-[#2F6B48] tabular-nums">
                      {formatInrPrice(entry.amount)}
                    </p>
                  </div>
                  <p className="text-xs text-[#5E544E]">
                    UTR:{' '}
                    <span className="font-mono-code text-[#221E1C]">
                      {entry.transactionReference || '—'}
                    </span>
                  </p>
                  {entry.blessing && (
                    <p className="text-xs italic text-[#5E544E]">&ldquo;{entry.blessing}&rdquo;</p>
                  )}
                  <p className="text-[11px] text-[#7A6E66] tabular-nums">
                    Confirmed {formatIsoDateTime(entry.confirmedAt || entry.submittedAt)}
                  </p>
                </article>
              ))}

              <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#221E1C]">
                  TOTAL ({entries.length} {entries.length === 1 ? 'entry' : 'entries'})
                </span>
                <span className="text-base font-semibold text-[#2F6B48] tabular-nums">
                  {formatInrPrice(summary?.filteredAmount ?? 0)}
                </span>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
