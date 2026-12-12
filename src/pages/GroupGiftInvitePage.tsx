import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Gift,
  Lock,
  Users,
  XCircle,
} from 'lucide-react';
import { signInAnonymously } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { GroupGiftCoordinatorPanel } from '../components/groupGifts/GroupGiftCoordinatorPanel';
import {
  fetchDreamFunds,
  fetchGroupGiftInvitePreview,
  respondToGroupGiftInvite,
} from '../lib/api';
import { auth, getFriendlyErrorMessage } from '../lib/firebase';
import { getInitialBaseUrl, resolvePublicBaseUrl } from '../lib/url';
import {
  GROUP_GIFT_APPROVAL_POLICY_LABELS,
  formatInrPrice,
  type DreamFund,
  type GroupGiftDetailView,
  type GroupGiftInvitePreview,
  type WeddingUpiPublicInfo,
} from '../types/wedwish';

export function GroupGiftInvitePage() {
  const { token } = useParams<{ token: string }>();
  const { user, authReady } = useAuth();

  const [preview, setPreview] = useState<GroupGiftInvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [responding, setResponding] = useState(false);
  const [decision, setDecision] = useState<'ACCEPTED' | 'DECLINED' | null>(null);
  const [acceptedDetail, setAcceptedDetail] = useState<GroupGiftDetailView | null>(null);
  const [funds, setFunds] = useState<DreamFund[]>([]);
  const [upi, setUpi] = useState<WeddingUpiPublicInfo | null>(null);
  const [publicBaseUrl, setPublicBaseUrl] = useState<string>(getInitialBaseUrl());

  useEffect(() => {
    void resolvePublicBaseUrl().then((resolved) => {
      if (resolved) setPublicBaseUrl(resolved);
    });
  }, []);

  useEffect(() => {
    if (!token) {
      setError('Invalid group gift invitation link.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    fetchGroupGiftInvitePreview(token)
      .then((inv) => {
        if (active) setPreview(inv);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load group gift invitation.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (authReady && user?.displayName && !displayName) {
      setDisplayName(user.displayName);
    }
  }, [authReady, user, displayName]);

  const handleRespond = async (choice: 'ACCEPTED' | 'DECLINED', event?: FormEvent) => {
    event?.preventDefault();
    if (!token || responding) return;

    const cleanName = displayName.trim();
    if (choice === 'ACCEPTED' && cleanName.length < 2) {
      setError('Please enter your name (at least 2 characters) to join this group gift.');
      return;
    }

    setResponding(true);
    setError(null);
    try {
      // Ensure caller has a verified Firebase session (anonymous guest auth if not already signed in)
      if (!auth?.currentUser) {
        if (!auth) throw new Error('Firebase authentication is not configured.');
        await signInAnonymously(auth);
      }

      const res = await respondToGroupGiftInvite(token, {
        decision: choice,
        displayName: cleanName || 'Invited Guest',
      });
      setDecision(res.decision);
      if (res.groupGift) {
        setAcceptedDetail(res.groupGift);
        try {
          const fundsRes = await fetchDreamFunds(res.weddingId);
          setFunds(Array.isArray(fundsRes.funds) ? fundsRes.funds : []);
          setUpi(fundsRes.upi || null);
        } catch {
          // Non-blocking
        }
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to record your invitation response.'));
    } finally {
      setResponding(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-[#C7A97B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[#6E635C]">Opening private group gift invitation…</p>
        </div>
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-14">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 text-center">
          <AlertCircle className="w-8 h-8 text-[#8F2D2D] mx-auto mb-3" />
          <h1 className="font-display text-3xl font-semibold text-[#221E1C]">
            Invitation Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#5E544E]">
            {error || 'This private group gift invitation link is invalid or no longer active.'}
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium"
            >
              Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const coupleLabel = `${preview.partner1Name} & ${preview.partner2Name}`;

  if (decision === 'DECLINED') {
    return (
      <div className="min-h-[70vh] bg-[#FAF7F2] flex items-center justify-center px-5 py-14">
        <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-8 text-center space-y-4">
          <XCircle className="w-9 h-9 text-[#8C7E75] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#221E1C]">
            Invitation Declined
          </h1>
          <p className="text-sm text-[#5E544E] leading-relaxed">
            No worries at all — participation in group gifts is completely voluntary. You can still
            celebrate {coupleLabel} directly on their wedding page.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <Link
              to={`/join/${encodeURIComponent(preview.weddingId)}`}
              className="min-h-[44px] inline-flex items-center justify-center px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium"
            >
              Visit Wedding Page
            </Link>
            <Link
              to="/"
              className="min-h-[44px] inline-flex items-center justify-center px-5 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E]"
            >
              Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (decision === 'ACCEPTED' && acceptedDetail) {
    return (
      <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] py-8 sm:py-12 px-5 sm:px-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF6F0] text-[#2F6B48] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-[#2F6B48]">Joined Private Group Gift</p>
                <p className="text-sm font-semibold text-[#221E1C]">
                  {coupleLabel} · {preview.giftName}
                </p>
              </div>
            </div>
            <Link
              to={`/join/${encodeURIComponent(preview.weddingId)}`}
              className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs sm:text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center"
            >
              Open Full Wedding Hub
            </Link>
          </div>

          <GroupGiftCoordinatorPanel
            weddingId={preview.weddingId}
            mode="guest"
            publicBaseUrl={publicBaseUrl}
            funds={funds}
            upi={upi}
            guestDisplayName={displayName.trim() || undefined}
            initialGroupGiftId={acceptedDetail.proposal.groupGiftId}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12">
      <div className="max-w-lg w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-10 space-y-6">
        <div className="text-center pb-6 border-b border-[#ECE3D8]">
          <div className="w-11 h-11 rounded-xl bg-[#F5EFE7] border border-[#E6DDD3] text-[#9A784C] flex items-center justify-center mx-auto mb-4">
            <Gift className="w-5 h-5" />
          </div>
          <p className="text-xs tracking-[0.16em] text-[#9A784C] uppercase mb-2">
            Private Group Gift Invitation
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
            {preview.giftName}
          </h1>
          <p className="mt-2 text-sm text-[#5E544E]">
            For the wedding of <strong>{coupleLabel}</strong>
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#6E635C]">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#9A784C]" />
              {preview.groupName || 'Private Gift Group'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Organized by {preview.organizerName}</span>
            {preview.deadline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#9A784C]" />
                  {preview.deadline}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#7A6E66]">Target Gift Price</span>
            <span className="font-semibold text-[#221E1C] tabular-nums">
              {formatInrPrice(preview.targetAmount)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#7A6E66]">Approval Policy</span>
            <span className="text-xs font-medium text-[#221E1C]">
              {GROUP_GIFT_APPROVAL_POLICY_LABELS[preview.approvalPolicy]}
            </span>
          </div>
          {preview.description && (
            <p className="pt-2 border-t border-[#E6DDD3] text-xs text-[#5E544E] leading-relaxed">
              {preview.description}
            </p>
          )}
          {preview.proposalMessage && (
            <p className="text-xs italic text-[#5E544E]">&ldquo;{preview.proposalMessage}&rdquo;</p>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-xs text-[#2F6B48] flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Accepting this invite lets you view the group plan with zero obligation. Individual
            contribution amounts remain hidden from other participants, and no money is ever
            auto-charged.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleRespond('ACCEPTED', e)} className="space-y-4">
          <div>
            <label
              htmlFor="gg-invite-name"
              className="block text-xs font-medium text-[#5E544E] mb-1.5"
            >
              Your Display Name *
            </label>
            <input
              id="gg-invite-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="submit"
              disabled={responding}
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
            >
              {responding ? 'Joining…' : 'Accept Invitation'}
            </button>
            <button
              type="button"
              disabled={responding}
              onClick={() => void handleRespond('DECLINED')}
              className="min-h-[46px] px-5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#5E544E] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
            >
              Decline
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
