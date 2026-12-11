import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Calendar, CheckCircle2, HeartHandshake } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import {
  acceptPartnerInvitation,
  getPartnerInvitationByToken,
} from '../services/invitationService';
import { formatWeddingDate, type PartnerInvitation } from '../types/wedwish';

export function PartnerInvitePage() {
  const { token = '' } = useParams<{ token: string }>();
  const { user, userProfile, authReady, authBusy, isCoupleUser, signInWithGoogle, refreshProfile } =
    useAuth();
  const navigate = useNavigate();

  const [loadingInvite, setLoadingInvite] = useState(false);
  const [invitation, setInvitation] = useState<PartnerInvitation | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !isCoupleUser || !token) return;

    let active = true;
    setLoadingInvite(true);
    setError(null);
    setNotFound(false);

    getPartnerInvitationByToken(token)
      .then((found) => {
        if (!active) return;
        if (!found) {
          setNotFound(true);
          setInvitation(null);
        } else {
          setInvitation(found);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(getFriendlyErrorMessage(err, 'Unable to verify this partner invitation.'));
      })
      .finally(() => {
        if (active) setLoadingInvite(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, isCoupleUser, token]);

  const handleSignIn = async () => {
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  const handleAccept = async () => {
    if (!invitation || !user || accepting) return;
    setAccepting(true);
    setError(null);
    try {
      await acceptPartnerInvitation(invitation, user, userProfile);
      await refreshProfile();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not accept this partner invitation.'));
      setAccepting(false);
    }
  };

  if (!authReady || loadingInvite) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Verifying partner invitation…</p>
        </div>
      </div>
    );
  }

  // Step 1: Partner must sign in with Google first to inspect & accept the protected token.
  if (!isCoupleUser) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-7 sm:p-10 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F6ECEE] text-[#9E5E67] flex items-center justify-center mx-auto mb-5">
            <HeartHandshake className="w-6 h-6" />
          </div>
          <p className="text-xs font-medium text-[#9A784C] mb-2">Partner Invitation</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
            You&apos;ve been invited to co-host a wedding
          </h1>
          <p className="mt-3 text-sm text-[#5E544E] leading-relaxed">
            Sign in with your Google account to verify this private invitation and join your
            partner&apos;s WedWish dashboard.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] text-left flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={authBusy}
            className="mt-7 w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
          >
            {authBusy ? (
              <>
                <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                <span>Signing in…</span>
              </>
            ) : (
              <span>Continue with Google to Verify</span>
            )}
          </button>
        </div>
      </div>
    );
  }

  if (notFound || !invitation) {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-14">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 text-center">
          <p className="text-xs font-medium text-[#9A784C] mb-2">Invalid Invitation</p>
          <h1 className="font-display text-3xl font-semibold text-[#221E1C]">
            Invitation link not found
          </h1>
          <p className="mt-3 text-sm text-[#5E544E] leading-relaxed">
            {error ||
              'This partner invitation link is invalid or incomplete. Ask your partner to copy the full link from their WedWish dashboard.'}
          </p>
          <Link
            to="/"
            className="mt-6 w-full min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] transition-colors"
          >
            Return to WedWish
          </Link>
        </div>
      </div>
    );
  }

  const isExpired = invitation.expiresAt.toMillis() <= Date.now();
  const isCreatorOpeningOwnLink = user?.uid === invitation.invitedBy;
  const isAlreadyAcceptedByMe =
    invitation.status === 'accepted' && invitation.acceptedBy === user?.uid;

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12">
      <div className="max-w-lg w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-7 sm:p-10">
        <div className="text-center">
          <p className="text-xs font-medium text-[#9A784C] mb-2">Partner Co-Host Invitation</p>
          <h1 className="font-display text-4xl font-semibold text-[#221E1C] leading-tight">
            {invitation.partner1Name} &amp; {invitation.partner2Name}
          </h1>
          <div className="mt-3 inline-flex items-center gap-1.5 text-sm text-[#5E544E]">
            <Calendar className="w-4 h-4 text-[#9A784C]" />
            <span>{formatWeddingDate(invitation.weddingDate)}</span>
          </div>
          <p className="mt-3 text-sm text-[#6E635C]">
            Invited by <span className="font-medium text-[#221E1C]">{invitation.invitedByName}</span>
          </p>
        </div>

        <div className="mt-7 pt-6 border-t border-[#ECE3D8]">
          {error && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isAlreadyAcceptedByMe ? (
            <div className="text-center">
              <CheckCircle2 className="w-8 h-8 text-[#2F6B48] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#221E1C]">
                You&apos;ve already joined this wedding space.
              </p>
              <Link
                to="/dashboard"
                className="mt-5 w-full min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors"
              >
                Open Couple Dashboard
              </Link>
            </div>
          ) : invitation.status === 'accepted' ? (
            <div className="text-center">
              <p className="text-sm font-medium text-[#8F2D2D]">
                This invitation has already been accepted
              </p>
              <p className="mt-2 text-xs sm:text-sm text-[#6E635C]">
                For security, partner invitations are single-use and cannot be reused once accepted.
              </p>
              <Link
                to="/"
                className="mt-5 w-full min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#221E1C]"
              >
                Return Home
              </Link>
            </div>
          ) : invitation.status === 'revoked' ? (
            <div className="text-center">
              <p className="text-sm font-medium text-[#8F2D2D]">
                This invitation link was revoked
              </p>
              <p className="mt-2 text-xs sm:text-sm text-[#6E635C]">
                Ask your partner to generate a fresh invitation link from their dashboard.
              </p>
            </div>
          ) : isExpired ? (
            <div className="text-center">
              <p className="text-sm font-medium text-[#8F2D2D]">This invitation has expired</p>
              <p className="mt-2 text-xs sm:text-sm text-[#6E635C]">
                Ask your partner to generate a new invitation link from their WedWish dashboard.
              </p>
            </div>
          ) : isCreatorOpeningOwnLink ? (
            <div className="text-center">
              <p className="text-sm font-medium text-[#221E1C]">
                You&apos;re signed in as the wedding creator
              </p>
              <p className="mt-2 text-xs sm:text-sm text-[#6E635C] leading-relaxed">
                Share this URL with your partner so they can sign in with their own Google account
                and connect to your shared wedding dashboard.
              </p>
              <Link
                to="/dashboard"
                className="mt-5 w-full min-h-[48px] inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors"
              >
                Back to Dashboard
              </Link>
            </div>
          ) : (
            <div>
              <p className="text-xs text-[#7A6E66] text-center mb-4">
                Signed in as <span className="font-medium text-[#221E1C]">{user?.email}</span>
              </p>
              <button
                type="button"
                onClick={handleAccept}
                disabled={accepting}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {accepting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                    <span>Connecting you to the wedding…</span>
                  </>
                ) : (
                  <span>Accept Invitation &amp; Join Wedding</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
