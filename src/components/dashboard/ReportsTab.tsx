import { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileText, Lock, ShieldCheck } from 'lucide-react';
import {
  downloadCoupleWeddingReportPdf,
  downloadGuestSafeSummaryPdf,
} from '../../lib/api';

interface ReportsTabProps {
  weddingId: string;
}

export function ReportsTab({ weddingId }: ReportsTabProps) {
  const [downloadingCouple, setDownloadingCouple] = useState(false);
  const [downloadingGuest, setDownloadingGuest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownloadCoupleReport = async () => {
    if (downloadingCouple) return;
    setDownloadingCouple(true);
    setError(null);
    setNotice(null);
    try {
      await downloadCoupleWeddingReportPdf(weddingId);
      setNotice('Confidential Wedding Report PDF downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate Wedding Report PDF.');
    } finally {
      setDownloadingCouple(false);
    }
  };

  const handleDownloadGuestSummary = async () => {
    if (downloadingGuest) return;
    setDownloadingGuest(true);
    setError(null);
    setNotice(null);
    try {
      await downloadGuestSafeSummaryPdf(weddingId);
      setNotice('Guest-Safe Summary PDF downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate Guest-Safe Summary PDF.');
    } finally {
      setDownloadingGuest(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="pb-6 border-b border-[#ECE3D8]">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Wedding Reports &amp; PDF Exports
          </h2>
          <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
            Generate print-ready A4 PDF reports directly from authoritative Firestore data. Choose
            between your complete couple record and a privacy-safe summary for family sharing.
          </p>
        </div>

        {notice && (
          <div className="mt-5 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Couple Confidential Full Report */}
          <article className="bg-[#FAF7F2] border border-[#E6DDD3] rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A784C]">
                  <Lock className="w-3.5 h-3.5" />
                  Couple-Only Confidential Export
                </span>
                <FileText className="w-5 h-5 text-[#9A784C]" />
              </div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#221E1C]">
                Complete Wedding Report
              </h3>
              <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
                A comprehensive multi-page PDF record for your wedding keepsake and accounting:
              </p>
              <ul className="mt-4 space-y-1.5 text-xs sm:text-sm text-[#5E544E]">
                <li>· Page 1: Wedding profile, date, invitation code &amp; UPI details</li>
                <li>· Page 2: Guest registration totals &amp; recent arrivals</li>
                <li>· Page 3: Wishlist availability, reservations &amp; guest suggestions</li>
                <li>· Page 4: Shagun financial summary &amp; Dream Fund progress table</li>
                <li>· Page 5+: Private contribution ledger with guest names, UTRs &amp; statuses</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadCoupleReport()}
              disabled={downloadingCouple}
              className="mt-6 w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloadingCouple ? 'Generating PDF…' : 'Download Wedding Report'}
              </span>
            </button>
          </article>

          {/* Guest-Safe Summary */}
          <article className="bg-[#FAF7F2] border border-[#E6DDD3] rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F6B48]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Privacy-Protected Summary
                </span>
                <FileText className="w-5 h-5 text-[#2F6B48]" />
              </div>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#221E1C]">
                Guest-Safe Summary
              </h3>
              <p className="mt-2 text-sm text-[#5E544E] leading-relaxed">
                A clean public celebration overview that you or your guests can safely download and
                share:
              </p>
              <ul className="mt-4 space-y-1.5 text-xs sm:text-sm text-[#5E544E]">
                <li>· Couple names, wedding date &amp; public wishlist availability counts</li>
                <li>· Confirmed Dream Fund totals and goal completion percentages</li>
                <li>· Strictly excludes all guest names and individual contribution amounts</li>
                <li>· Strictly excludes UPI UTR references, blessings &amp; pending/rejected records</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadGuestSummary()}
              disabled={downloadingGuest}
              className="mt-6 w-full min-h-[46px] px-5 py-2.5 rounded-xl border border-[#D8CBBF] bg-[#FFFDFA] text-[#221E1C] text-sm font-medium hover:bg-[#F2EAE0] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloadingGuest ? 'Generating PDF…' : 'Download Guest-Safe Summary'}
              </span>
            </button>
          </article>
        </div>
      </section>
    </div>
  );
}
