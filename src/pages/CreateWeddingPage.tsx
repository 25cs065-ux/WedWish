import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Calendar } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  createWeddingSpace,
  getUserWeddings,
  validateWeddingFormInput,
} from '../services/weddingService';
import { formatWeddingDate, type Wedding } from '../types/wedwish';

export function CreateWeddingPage() {
  const { user, userProfile, isDemoCouple, refreshProfile } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isDemoCouple) {
      navigate('/dashboard', { replace: true });
    }
  }, [isDemoCouple, navigate]);

  const [partner1Name, setPartner1Name] = useState('');
  const [partner2Name, setPartner2Name] = useState('');
  const [weddingDate, setWeddingDate] = useState('');
  const [upiId, setUpiId] = useState('');

  const [checkingExisting, setCheckingExisting] = useState(true);
  const [existingWedding, setExistingWedding] = useState<Wedding | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (user?.displayName && !partner1Name) {
      const firstName = user.displayName.split(/\s+/)[0];
      if (firstName) {
        setPartner1Name(firstName);
      }
    }
  }, [user?.displayName, partner1Name]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setCheckingExisting(true);

    getUserWeddings(user.uid)
      .then((weddings) => {
        if (!active) return;
        const found = weddings.find((w) => w.status === 'active') || null;
        setExistingWedding(found);
      })
      .catch((err) => {
        if (!active) return;
        setError(getFriendlyErrorMessage(err));
      })
      .finally(() => {
        if (active) setCheckingExisting(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || submitLockRef.current || submitting) return;

    const validationError = validateWeddingFormInput({
      partner1Name,
      partner2Name,
      weddingDate,
      upiId,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      await createWeddingSpace(user, userProfile, {
        partner1Name,
        partner2Name,
        weddingDate,
        upiId,
      });
      await refreshProfile();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not create your wedding space.'));
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (checkingExisting) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Checking your wedding profile…</p>
        </div>
      </div>
    );
  }

  if (existingWedding) {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-14">
        <div className="max-w-lg w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 sm:p-10 text-center">
          <p className="text-xs font-medium text-[#9A784C] mb-2">Wedding Space Already Active</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C]">
            {existingWedding.partner1Name} &amp; {existingWedding.partner2Name}
          </h1>
          <p className="mt-2 text-sm text-[#5E544E]">
            {formatWeddingDate(existingWedding.weddingDate)} · Wedding ID{' '}
            <span className="font-mono-code text-[#221E1C]">{existingWedding.weddingId}</span>
          </p>
          <p className="mt-4 text-sm text-[#6E635C] leading-relaxed">
            To prevent duplicate wedding profiles, each couple account manages one active wedding
            space at a time.
          </p>
          <Link
            to="/dashboard"
            className="mt-7 w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors"
          >
            <span>Go to Wedding Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  const previewP1 = partner1Name.trim() || 'Partner 1';
  const previewP2 = partner2Name.trim() || 'Partner 2';

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-10 sm:py-16 px-5 sm:px-8">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Form Column */}
        <div className="lg:col-span-7 bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-9">
          <p className="text-xs font-medium text-[#9A784C] mb-2">Step 1 of 1 · Create Your Space</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
            Set up your digital wedding space
          </h1>
          <p className="mt-2.5 text-sm text-[#5E544E] leading-relaxed">
            Enter your wedding details below. We&apos;ll generate a unique Wedding ID, shareable
            link, and downloadable QR code immediately.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="partner1Name"
                  className="block text-sm font-medium text-[#2F2926] mb-1.5"
                >
                  Partner 1 Name
                </label>
                <input
                  id="partner1Name"
                  type="text"
                  required
                  maxLength={80}
                  value={partner1Name}
                  onChange={(e) => setPartner1Name(e.target.value)}
                  placeholder="e.g. Aarav"
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C]"
                />
              </div>

              <div>
                <label
                  htmlFor="partner2Name"
                  className="block text-sm font-medium text-[#2F2926] mb-1.5"
                >
                  Partner 2 Name
                </label>
                <input
                  id="partner2Name"
                  type="text"
                  required
                  maxLength={80}
                  value={partner2Name}
                  onChange={(e) => setPartner2Name(e.target.value)}
                  placeholder="e.g. Meera"
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="weddingDate"
                className="block text-sm font-medium text-[#2F2926] mb-1.5"
              >
                Wedding Date
              </label>
              <input
                id="weddingDate"
                type="date"
                required
                value={weddingDate}
                onChange={(e) => setWeddingDate(e.target.value)}
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
              />
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label htmlFor="upiId" className="text-sm font-medium text-[#2F2926]">
                  Wedding UPI ID
                </label>
                <span className="text-xs text-[#8C7E75]">Optional for now</span>
              </div>
              <input
                id="upiId"
                type="text"
                maxLength={100}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. aaravmeera@okhdfcbank"
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C] font-mono-code"
              />
              <p className="mt-1.5 text-xs text-[#7A6E66]">
                Saved privately for future gifting phases—never shown publicly on guest lookup.
              </p>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                    <span>Creating your wedding space…</span>
                  </>
                ) : (
                  <>
                    <span>Create Wedding Space</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Live Stationery Preview Column */}
        <div className="lg:col-span-5">
          <div className="bg-[#FFFDFA] border border-[#DFD2C3] rounded-2xl p-7 sm:p-8 text-center">
            <div className="border border-[#E9DFD3] rounded-xl px-6 py-9 bg-[#FAF7F2]">
              <p className="text-xs tracking-[0.18em] text-[#9A784C] uppercase mb-5">
                Wedding Invitation Preview
              </p>
              <p className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-snug break-words">
                {previewP1}
                <span className="block text-xl italic font-normal text-[#B08389] my-1">&amp;</span>
                {previewP2}
              </p>

              <div className="mt-6 pt-5 border-t border-[#E6DDD3] flex items-center justify-center gap-2 text-sm text-[#5E544E]">
                <Calendar className="w-4 h-4 text-[#9A784C] shrink-0" />
                <span>{weddingDate ? formatWeddingDate(weddingDate) : 'Select your wedding date'}</span>
              </div>

              <p className="mt-6 text-xs text-[#8C7E75]">
                Your unique Wedding ID and scannable QR card will be ready on the next screen.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
