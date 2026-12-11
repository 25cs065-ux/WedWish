import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Calendar, CheckCircle2, QrCode } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  getExistingGuestRegistration,
  joinWeddingAsGuest,
  lookupWeddingForGuest,
} from '../services/guestService';
import {
  formatWeddingDate,
  normalizeLookupCode,
  type GuestRecord,
  type WeddingDirectoryEntry,
} from '../types/wedwish';

export function GuestJoinPage() {
  const { code } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { user, authReady, isCoupleUser, signOut } = useAuth();

  const [codeInput, setCodeInput] = useState(code || '');
  const [loadingWedding, setLoadingWedding] = useState(Boolean(code));
  const [weddingSummary, setWeddingSummary] = useState<WeddingDirectoryEntry | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinedGuest, setJoinedGuest] = useState<GuestRecord | null>(null);
  const [alreadyJoined, setAlreadyJoined] = useState(false);

  // Fetch public wedding summary when a Wedding ID or invitation code is present in URL.
  useEffect(() => {
    if (!code) {
      setWeddingSummary(null);
      setLookupError(null);
      setLoadingWedding(false);
      return;
    }

    let active = true;
    setLoadingWedding(true);
    setLookupError(null);
    setJoinedGuest(null);
    setAlreadyJoined(false);
    setCodeInput(code);

    lookupWeddingForGuest(code)
      .then((found) => {
        if (!active) return;
        if (!found) {
          setWeddingSummary(null);
          setLookupError(
            `We couldn't find an active wedding matching "${normalizeLookupCode(code)}". Please check the code on your invitation card.`,
          );
        } else {
          setWeddingSummary(found);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLookupError(getFriendlyErrorMessage(err, 'Unable to load wedding details right now.'));
      })
      .finally(() => {
        if (active) setLoadingWedding(false);
      });

    return () => {
      active = false;
    };
  }, [code]);

  // If this device already has an active Firebase session, check if they already joined this wedding.
  useEffect(() => {
    if (!authReady || !user || !weddingSummary) return;

    let active = true;
    getExistingGuestRegistration(weddingSummary.weddingId, user.uid)
      .then((existing) => {
        if (!active) return;
        if (existing) {
          setJoinedGuest(existing);
          setAlreadyJoined(true);
        }
      })
      .catch(() => {
        // Non-blocking check; guest can still proceed to submit.
      });

    return () => {
      active = false;
    };
  }, [authReady, user, weddingSummary]);

  const handleCodeLookupSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = normalizeLookupCode(codeInput);
    if (!cleaned) {
      setLookupError('Please enter a Wedding ID or invitation code.');
      return;
    }
    navigate(`/join/${encodeURIComponent(cleaned)}`);
  };

  const handleGuestJoinSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!weddingSummary || joining) return;

    const trimmedName = guestName.trim();
    if (trimmedName.length < 2) {
      setJoinError('Please enter your name (at least 2 characters).');
      return;
    }

    setJoining(true);
    setJoinError(null);

    try {
      const result = await joinWeddingAsGuest(weddingSummary.weddingId, trimmedName);
      setJoinedGuest(result.guest);
      setAlreadyJoined(result.alreadyJoined);
    } catch (err) {
      setJoinError(getFriendlyErrorMessage(err, 'Could not complete your wedding check-in.'));
    } finally {
      setJoining(false);
    }
  };

  // Mode 1: Manual Wedding ID / Invitation Code entry
  if (!code || (!loadingWedding && !weddingSummary)) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-7 sm:p-10">
          <div className="w-11 h-11 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mb-5">
            <QrCode className="w-5 h-5" />
          </div>
          <p className="text-xs font-medium text-[#9A784C] mb-1.5">Guest Invitation</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
            Join a Wedding Celebration
          </h1>
          <p className="mt-2.5 text-sm text-[#5E544E] leading-relaxed">
            Enter the Wedding ID or invitation code shared by the couple. No login or account
            required.
          </p>

          {lookupError && (
            <div
              role="alert"
              className="mt-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lookupError}</span>
            </div>
          )}

          <form onSubmit={handleCodeLookupSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="weddingCodeInput"
                className="block text-sm font-medium text-[#2F2926] mb-1.5"
              >
                Wedding ID or Invitation Code
              </label>
              <input
                id="weddingCodeInput"
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="e.g. WW-8K4M2P or AARAV-MEERA-4829"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C] font-mono-code"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors cursor-pointer"
            >
              Continue to Wedding
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loadingWedding) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Opening wedding invitation…</p>
        </div>
      </div>
    );
  }

  // Mode 2: Couple Welcome Card + Simple Guest Name Entry / Confirmation
  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-10 sm:py-16">
      <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-10">
        {/* Wedding Invitation Header */}
        <div className="text-center pb-7 border-b border-[#ECE3D8]">
          <p className="text-xs tracking-[0.18em] text-[#9A784C] uppercase mb-3">
            You&apos;re Invited to Celebrate
          </p>
          <h1 className="font-display text-4xl sm:text-[2.75rem] font-semibold text-[#221E1C] leading-[1.1] text-balance">
            {weddingSummary!.partner1Name}
            <span className="mx-2 italic font-normal text-[#B08389]">&amp;</span>
            {weddingSummary!.partner2Name}
          </h1>
          <div className="mt-4 inline-flex items-center justify-center gap-2 text-sm text-[#5E544E]">
            <Calendar className="w-4 h-4 text-[#9A784C]" />
            <span>{formatWeddingDate(weddingSummary!.weddingDate)}</span>
          </div>
          <p className="mt-2 text-xs font-mono-code text-[#8C7E75]">
            Wedding ID: {weddingSummary!.weddingId}
          </p>
        </div>

        {/* Joined Confirmation State */}
        {joinedGuest ? (
          <div className="pt-7 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#EEF6F0] text-[#2F6B48] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="font-display text-3xl font-semibold text-[#221E1C]">
              {alreadyJoined ? `Welcome back, ${joinedGuest.guestName}` : `Welcome, ${joinedGuest.guestName}`}
            </h2>
            <p className="mt-2.5 text-sm text-[#5E544E] leading-relaxed">
              {alreadyJoined
                ? `You're already checked in to ${weddingSummary!.partner1Name} & ${weddingSummary!.partner2Name}'s wedding space on WedWish.`
                : `You've officially joined ${weddingSummary!.partner1Name} & ${weddingSummary!.partner2Name}'s wedding celebration on WedWish.`}
            </p>
            <p className="mt-4 text-xs text-[#8C7E75] leading-relaxed">
              Your name has been added to the couple&apos;s guest list. Keep this page bookmarked
              for wedding updates and upcoming gifting wishes.
            </p>

            <div className="mt-7 pt-5 border-t border-[#ECE3D8]">
              <Link
                to="/"
                className="text-sm font-medium text-[#9A784C] hover:text-[#221E1C] transition-colors"
              >
                Learn more about WedWish
              </Link>
            </div>
          </div>
        ) : (
          /* Simple 1-Field Guest Form */
          <form onSubmit={handleGuestJoinSubmit} className="pt-7 space-y-5">
            {isCoupleUser && (
              <div className="p-3.5 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-xs text-[#5E544E] leading-relaxed">
                You&apos;re currently signed in with a couple Google account. To test joining as a
                fresh anonymous guest on this device,{' '}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="font-medium text-[#221E1C] underline cursor-pointer"
                >
                  sign out first
                </button>
                .
              </div>
            )}

            {joinError && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{joinError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="guestNameInput"
                className="block text-sm font-medium text-[#2F2926] mb-1.5"
              >
                Your Name
              </label>
              <input
                id="guestNameInput"
                type="text"
                required
                autoComplete="name"
                minLength={2}
                maxLength={80}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-base text-[#221E1C] placeholder:text-[#9C8E83] focus:outline-none focus:border-[#9A784C]"
              />
              <p className="mt-1.5 text-xs text-[#7A6E66]">
                No email, password, or Google login needed.
              </p>
            </div>

            <button
              type="submit"
              disabled={joining}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {joining ? (
                <>
                  <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                  <span>Joining celebration…</span>
                </>
              ) : (
                <span>Join Wedding Celebration</span>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
