import { useCallback, useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Gift,
  HeartHandshake,
  Link2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  addGroupGiftInvitees,
  askGroupGiftAssistant,
  authorizeGroupGiftPurchase,
  createGroupGiftProposal,
  createGuestContribution,
  fetchGroupGiftInvitePreview,
  fetchGroupGifts,
  respondToGroupGiftInvite,
  submitGroupGiftApproval,
  submitGuestTransactionReference,
  updateGroupGiftParticipation,
} from '../../lib/api';
import { buildGroupGiftInviteUrl } from '../../lib/url';
import {
  CHANDLO_COMMON_OCCASIONS,
  CONTRIBUTION_STATUS_LABELS,
  GROUP_GIFT_APPROVAL_POLICY_LABELS,
  GROUP_GIFT_STATUS_LABELS,
  VALIDATION_RULES,
  formatInrPrice,
  formatIsoDateTime,
  type CreatedContributionResponse,
  type DreamFund,
  type GroupGiftApprovalPolicy,
  type GroupGiftAssistantResponse,
  type GroupGiftDetailView,
  type GroupGiftInvitePreview,
  type WeddingUpiPublicInfo,
} from '../../types/wedwish';

interface GroupGiftCoordinatorPanelProps {
  weddingId: string;
  mode: 'couple' | 'guest';
  publicBaseUrl: string;
  funds: DreamFund[];
  upi: WeddingUpiPublicInfo | null;
  guestDisplayName?: string;
  initialGroupGiftId?: string;
  onRefreshParent?: () => Promise<void>;
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: 'Not Paid Yet',
  AWAITING_PAYMENT_CHECK: CONTRIBUTION_STATUS_LABELS.AWAITING_PAYMENT_CHECK,
  PLEASE_RECHECK: CONTRIBUTION_STATUS_LABELS.PLEASE_RECHECK,
  RECEIVED_WITH_LOVE: CONTRIBUTION_STATUS_LABELS.RECEIVED_WITH_LOVE,
};

function extractInviteToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/group-gift\/([A-Za-z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export function GroupGiftCoordinatorPanel({
  weddingId,
  mode,
  publicBaseUrl,
  funds,
  upi,
  guestDisplayName,
  initialGroupGiftId,
  onRefreshParent,
}: GroupGiftCoordinatorPanelProps) {
  const [groupGifts, setGroupGifts] = useState<GroupGiftDetailView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialGroupGiftId ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create Group Gift Modal
  const [showCreate, setShowCreate] = useState(false);
  const [giftName, setGiftName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [occasion, setOccasion] = useState<string>('Wedding');
  const [description, setDescription] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [proposalMessage, setProposalMessage] = useState('');
  const [deadline, setDeadline] = useState('');
  const [approvalPolicy, setApprovalPolicy] = useState<GroupGiftApprovalPolicy>('ALL_COMMITTED');
  const [linkedFundId, setLinkedFundId] = useState<string>('');
  const [inviteesInput, setInviteesInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Guest Invite Link / Token Responder
  const [inviteInput, setInviteInput] = useState('');
  const [invitePreview, setInvitePreview] = useState<GroupGiftInvitePreview | null>(null);
  const [invitePreviewLoading, setInvitePreviewLoading] = useState(false);
  const [inviteResponding, setInviteResponding] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Add Invitees (Organizer / Couple)
  const [newInviteesInput, setNewInviteesInput] = useState('');
  const [addingInvitees, setAddingInvitees] = useState(false);

  // Participation & Commitments
  const [proposedInput, setProposedInput] = useState('');
  const [committedInput, setCommittedInput] = useState('');
  const [savingParticipation, setSavingParticipation] = useState(false);

  // Approval & Purchase Authorization
  const [submittingApproval, setSubmittingApproval] = useState(false);
  const [purchaseNote, setPurchaseNote] = useState('');
  const [authorizingPurchase, setAuthorizingPurchase] = useState(false);

  // AI Negotiation Assistant
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponses, setAiResponses] = useState<Record<string, GroupGiftAssistantResponse>>({});

  // UPI Payment Linking Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payFundId, setPayFundId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payBlessing, setPayBlessing] = useState('');
  const [paySession, setPaySession] = useState<CreatedContributionResponse | null>(null);
  const [payQrUrl, setPayQrUrl] = useState('');
  const [payUtr, setPayUtr] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const loadGroupGifts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchGroupGifts(weddingId);
      setGroupGifts(list);
      setSelectedId((prev) => {
        if (prev && list.some((g) => g.proposal.groupGiftId === prev)) return prev;
        return list[0]?.proposal.groupGiftId ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load group gifts.');
    } finally {
      setLoading(false);
    }
  }, [weddingId]);

  useEffect(() => {
    void loadGroupGifts();
  }, [loadGroupGifts]);

  const selected =
    groupGifts.find((g) => g.proposal.groupGiftId === selectedId) ?? groupGifts[0] ?? null;

  useEffect(() => {
    if (!selected?.myParticipant) {
      setProposedInput('');
      setCommittedInput('');
      return;
    }
    setProposedInput(
      selected.myParticipant.proposedContribution != null
        ? String(selected.myParticipant.proposedContribution)
        : '',
    );
    setCommittedInput(
      selected.myParticipant.committedContribution != null
        ? String(selected.myParticipant.committedContribution)
        : '',
    );
  }, [
    selected?.proposal.groupGiftId,
    selected?.myParticipant?.proposedContribution,
    selected?.myParticipant?.committedContribution,
  ]);

  useEffect(() => {
    const uri = paySession?.payment.upiUri;
    if (!uri) {
      setPayQrUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(uri, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#221E1C', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setPayQrUrl(url);
      })
      .catch(() => {
        if (active) setPayQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [paySession?.payment.upiUri]);

  const replaceDetailInList = (updated: GroupGiftDetailView) => {
    setGroupGifts((prev) => {
      const exists = prev.some((g) => g.proposal.groupGiftId === updated.proposal.groupGiftId);
      if (exists) {
        return prev.map((g) =>
          g.proposal.groupGiftId === updated.proposal.groupGiftId ? updated : g,
        );
      }
      return [updated, ...prev];
    });
    setSelectedId(updated.proposal.groupGiftId);
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2200);
    } catch {
      setError('Unable to copy automatically. Please copy the invite link manually.');
    }
  };

  const handleCreateProposal = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    setCreateError(null);

    const parsedTarget = Number(targetAmount);
    if (
      !Number.isFinite(parsedTarget) ||
      parsedTarget < VALIDATION_RULES.GROUP_GIFT_TARGET_MIN_INR ||
      parsedTarget > VALIDATION_RULES.GROUP_GIFT_TARGET_MAX_INR
    ) {
      setCreateError(
        `Target amount must be between ₹${VALIDATION_RULES.GROUP_GIFT_TARGET_MIN_INR} and ${formatInrPrice(VALIDATION_RULES.GROUP_GIFT_TARGET_MAX_INR)}.`,
      );
      return;
    }

    const cleanGroupName = groupName.trim();
    if (cleanGroupName.length < 2) {
      setCreateError('Please enter a group name (e.g., College Friends or Cousins Group).');
      return;
    }

    const invitees = inviteesInput
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setCreating(true);
    try {
      const created = await createGroupGiftProposal(weddingId, {
        giftName: giftName.trim(),
        groupName: cleanGroupName,
        targetAmount: Math.round(parsedTarget * 100) / 100,
        occasion,
        description: description.trim(),
        productUrl: productUrl.trim(),
        proposalMessage: proposalMessage.trim(),
        deadline: deadline.trim() || null,
        approvalPolicy,
        linkedFundId: linkedFundId || null,
        invitedEmailsOrNames: invitees,
      });
      replaceDetailInList(created);
      setShowCreate(false);
      setGiftName('');
      setGroupName('');
      setTargetAmount('');
      setDescription('');
      setProductUrl('');
      setProposalMessage('');
      setDeadline('');
      setInviteesInput('');
      setActionBanner('Group gift proposal created! Share the private link with invited participants.');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create group gift proposal.');
    } finally {
      setCreating(false);
    }
  };

  const handleLookupInvite = async (event: FormEvent) => {
    event.preventDefault();
    const token = extractInviteToken(inviteInput);
    if (!token) {
      setInviteError('Paste a group gift invitation link or code first.');
      return;
    }
    setInvitePreviewLoading(true);
    setInviteError(null);
    setInvitePreview(null);
    try {
      const preview = await fetchGroupGiftInvitePreview(token);
      setInvitePreview(preview);
    } catch (err) {
      setInviteError(
        err instanceof Error ? err.message : 'Group gift invitation not found or invalid.',
      );
    } finally {
      setInvitePreviewLoading(false);
    }
  };

  const handleRespondToPreview = async (decision: 'ACCEPTED' | 'DECLINED') => {
    if (!invitePreview || inviteResponding) return;
    setInviteResponding(true);
    setInviteError(null);
    try {
      const res = await respondToGroupGiftInvite(invitePreview.inviteToken, {
        decision,
        displayName: guestDisplayName,
      });
      setInvitePreview(null);
      setInviteInput('');
      if (decision === 'ACCEPTED' && res.groupGift) {
        replaceDetailInList(res.groupGift);
        setActionBanner(
          `You joined "${res.groupGift.proposal.giftName}". Participation is completely voluntary.`,
        );
      } else {
        setActionBanner('You declined the group gift invitation. No commitment was made.');
        await loadGroupGifts();
      }
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to respond to invitation.');
    } finally {
      setInviteResponding(false);
    }
  };

  const handleAddInvitees = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || addingInvitees) return;
    const names = newInviteesInput
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;

    setAddingInvitees(true);
    setError(null);
    try {
      const updated = await addGroupGiftInvitees(weddingId, selected.proposal.groupGiftId, names);
      replaceDetailInList(updated);
      setNewInviteesInput('');
      setActionBanner('Invitees added! Share the private invitation link with them.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add invitees.');
    } finally {
      setAddingInvitees(false);
    }
  };

  const handleExpressInterest = async (status: 'INTERESTED' | 'NOT_INTERESTED') => {
    if (!selected || savingParticipation) return;
    setSavingParticipation(true);
    setError(null);
    try {
      const updated = await updateGroupGiftParticipation(weddingId, selected.proposal.groupGiftId, {
        interestStatus: status,
      });
      replaceDetailInList(updated);
      setActionBanner(
        status === 'INTERESTED'
          ? 'Interest recorded with zero financial obligation.'
          : 'Marked as not interested.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update interest status.');
    } finally {
      setSavingParticipation(false);
    }
  };

  const handleSaveContributionPrefs = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || savingParticipation) return;
    setError(null);

    const parsedProposed = proposedInput.trim() ? Number(proposedInput) : null;
    const parsedCommitted = committedInput.trim() ? Number(committedInput) : null;

    if (parsedProposed !== null && (!Number.isFinite(parsedProposed) || parsedProposed < 0)) {
      setError('Please enter a valid non-negative voluntary preference amount.');
      return;
    }
    if (parsedCommitted !== null && (!Number.isFinite(parsedCommitted) || parsedCommitted < 0)) {
      setError('Please enter a valid non-negative committed contribution amount.');
      return;
    }

    setSavingParticipation(true);
    try {
      const updated = await updateGroupGiftParticipation(weddingId, selected.proposal.groupGiftId, {
        interestStatus: 'INTERESTED',
        proposedContribution: parsedProposed,
        committedContribution: parsedCommitted,
      });
      replaceDetailInList(updated);
      setActionBanner(
        'Your private contribution preference and commitment were updated. Other participants only see group totals.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save commitment.');
    } finally {
      setSavingParticipation(false);
    }
  };

  const handleWithdrawCommitment = async () => {
    if (!selected || savingParticipation) return;
    setSavingParticipation(true);
    setError(null);
    try {
      const updated = await updateGroupGiftParticipation(weddingId, selected.proposal.groupGiftId, {
        withdraw: true,
      });
      replaceDetailInList(updated);
      setActionBanner('Your commitment was withdrawn cleanly and the funding gap was recalculated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw commitment.');
    } finally {
      setSavingParticipation(false);
    }
  };

  const handleApproval = async (approved: boolean) => {
    if (!selected || submittingApproval) return;
    setSubmittingApproval(true);
    setError(null);
    try {
      const updated = await submitGroupGiftApproval(
        weddingId,
        selected.proposal.groupGiftId,
        approved,
      );
      replaceDetailInList(updated);
      setActionBanner(
        approved
          ? 'Your approval for this group gift has been recorded.'
          : 'You declined approval for the current plan.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit approval.');
    } finally {
      setSubmittingApproval(false);
    }
  };

  const handleAuthorizePurchase = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || authorizingPurchase) return;
    setAuthorizingPurchase(true);
    setError(null);
    try {
      const updated = await authorizeGroupGiftPurchase(
        weddingId,
        selected.proposal.groupGiftId,
        purchaseNote.trim(),
      );
      replaceDetailInList(updated);
      setPurchaseNote('');
      setActionBanner(
        'Manual purchase authorized! You can now purchase the gift directly from the retailer.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authorize purchase.');
    } finally {
      setAuthorizingPurchase(false);
    }
  };

  const handleAskAssistant = async (promptText?: string) => {
    if (!selected || aiLoading) return;
    const query = (promptText ?? aiQuestion).trim();
    if (!query) return;
    setAiLoading(true);
    setError(null);
    try {
      const res = await askGroupGiftAssistant(weddingId, selected.proposal.groupGiftId, query);
      setAiResponses((prev) => ({ ...prev, [selected.proposal.groupGiftId]: res }));
      if (!promptText) setAiQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Group Gift Coordinator.');
    } finally {
      setAiLoading(false);
    }
  };

  const openPayModal = () => {
    if (!selected) return;
    const defaultFundId =
      selected.proposal.linkedFundId ||
      funds.find((f) => f.status === 'ACTIVE')?.fundId ||
      funds[0]?.fundId ||
      '';
    const defaultAmt =
      selected.myParticipant?.committedContribution ??
      selected.myParticipant?.proposedContribution ??
      '';
    setPayFundId(defaultFundId);
    setPayAmount(defaultAmt ? String(defaultAmt) : '');
    setPayBlessing(`Group gift contribution for ${selected.proposal.giftName}`);
    setPaySession(null);
    setPayUtr('');
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleInitiateGroupUpi = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || payBusy) return;
    setPayError(null);

    const parsed = Number(payAmount);
    if (!payFundId) {
      setPayError('Please select a Dream Fund for this group gift UPI payment.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed < VALIDATION_RULES.CONTRIBUTION_MIN_INR) {
      setPayError('Please enter a valid UPI contribution amount.');
      return;
    }

    setPayBusy(true);
    try {
      const session = await createGuestContribution(weddingId, payFundId, {
        amount: Math.round(parsed * 100) / 100,
        blessing: payBlessing.trim(),
        occasion: selected.proposal.occasion || 'Wedding',
        groupGiftId: selected.proposal.groupGiftId,
      });
      setPaySession(session);
      await loadGroupGifts();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to initiate UPI contribution.');
    } finally {
      setPayBusy(false);
    }
  };

  const handleSubmitGroupUtr = async (event: FormEvent) => {
    event.preventDefault();
    if (!paySession || payBusy) return;
    setPayError(null);

    const cleanUtr = payUtr.trim();
    if (
      cleanUtr.length < VALIDATION_RULES.UTR_MIN ||
      cleanUtr.length > VALIDATION_RULES.UTR_MAX ||
      !VALIDATION_RULES.UTR_PATTERN.test(cleanUtr)
    ) {
      setPayError(
        `Please enter a valid UPI UTR reference (${VALIDATION_RULES.UTR_MIN}–${VALIDATION_RULES.UTR_MAX} alphanumeric characters).`,
      );
      return;
    }

    setPayBusy(true);
    try {
      await submitGuestTransactionReference(
        weddingId,
        paySession.contribution.contributionId,
        cleanUtr,
      );
      setPayModalOpen(false);
      setPaySession(null);
      setActionBanner(
        'UTR reference submitted! Once the couple confirms receipt, your group gift payment will show as "Received with love".',
      );
      await loadGroupGifts();
      if (onRefreshParent) await onRefreshParent();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to submit UTR reference.');
    } finally {
      setPayBusy(false);
    }
  };

  // Personal summaries for "My Commitments" and "My Approval Status"
  const myCommittedGroups = groupGifts.filter(
    (g) => (g.myParticipant?.committedContribution ?? 0) > 0,
  );
  const myTotalCommitted = myCommittedGroups.reduce(
    (sum, g) => sum + (g.myParticipant?.committedContribution ?? 0),
    0,
  );
  const myPendingApprovals = groupGifts.filter(
    (g) =>
      (g.myParticipant?.committedContribution ?? 0) > 0 &&
      g.myParticipant?.approvalStatus === 'PENDING',
  );
  const myApprovedCount = groupGifts.filter(
    (g) => g.myParticipant?.approvalStatus === 'APPROVED',
  ).length;

  const upiReady = Boolean(upi?.upiConfigured && upi?.upiId);
  const activeFunds = funds.filter((f) => f.status === 'ACTIVE');
  const selectedInviteUrl = selected
    ? buildGroupGiftInviteUrl(publicBaseUrl, selected.proposal.inviteToken)
    : '';
  const selectedAi = selected ? aiResponses[selected.proposal.groupGiftId] : undefined;
  const canAuthorizeSelected = Boolean(selected && (selected.isOrganizer || selected.isCoupleMember));
  const verifiedPaidCount = selected
    ? selected.participants.filter((p) => p.paymentStatus === 'RECEIVED_WITH_LOVE').length
    : 0;
  const isProposalLocked =
    selected?.proposal.status === 'PURCHASE_AUTHORIZED' ||
    selected?.proposal.status === 'CANCELLED';

  return (
    <div className="space-y-6">
      {/* Header & Personal Overview */}
      <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
          <div>
            <p className="text-xs font-medium text-[#9A784C] mb-1">
              AI Group Gift Coordinator · Voluntary &amp; Private
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
              {mode === 'couple' ? 'Group Gift Coordination' : 'My Group Gifts & Invitations'}
            </h2>
            <p className="mt-1 text-sm text-[#5E544E] max-w-2xl">
              Organize shared wedding gifts with zero social pressure. Individual proposed or
              committed amounts are strictly private to each participant; payments are always
              voluntary via UPI and purchases are never automatic.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadGroupGifts()}
              disabled={loading}
              aria-label="Refresh group gifts"
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowCreate((v) => !v);
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Propose Group Gift</span>
            </button>
          </div>
        </div>

        {/* My Commitments & Approval Status Summary Strip */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="text-xs text-[#7A6E66]">My Group Gifts</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {groupGifts.length}
            </p>
            <p className="mt-0.5 text-xs text-[#6E635C]">
              {mode === 'couple' ? 'Visible to couple' : 'Invited & active groups'}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="text-xs text-[#7A6E66]">My Commitments</p>
            <p className="mt-1 text-2xl font-semibold text-[#2F6B48] tabular-nums">
              {formatInrPrice(myTotalCommitted)}
            </p>
            <p className="mt-0.5 text-xs text-[#6E635C]">
              Across {myCommittedGroups.length}{' '}
              {myCommittedGroups.length === 1 ? 'group gift' : 'group gifts'} (private to you)
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3]">
            <p className="text-xs text-[#7A6E66]">My Group Gift Approval Status</p>
            <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
              {myApprovedCount} approved
            </p>
            <p className="mt-0.5 text-xs text-[#6E635C]">
              {myPendingApprovals.length > 0
                ? `${myPendingApprovals.length} awaiting your approval`
                : 'All approvals up to date'}
            </p>
          </div>
        </div>

        {/* Guest "Join via Group Gift Invitation Link / Code" */}
        {mode === 'guest' && (
          <div className="mt-5 p-4 sm:p-5 rounded-2xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#9A784C]" />
              <h3 className="text-sm font-semibold text-[#221E1C]">Group Gift Invitations</h3>
            </div>
            <p className="text-xs text-[#5E544E]">
              Received a private group gift link or invite code from friends or family? Paste it
              below to preview the proposal and accept or decline with zero pressure.
            </p>
            <form onSubmit={handleLookupInvite} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="Paste invite link (/group-gift/...) or token"
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
              />
              <button
                type="submit"
                disabled={invitePreviewLoading}
                className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
              >
                {invitePreviewLoading ? 'Checking…' : 'Preview Invitation'}
              </button>
            </form>

            {inviteError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-xs text-[#8F2D2D]">
                {inviteError}
              </div>
            )}

            {invitePreview && (
              <div className="p-4 rounded-xl bg-[#FFFDFA] border border-[#D8CBBF] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-[#9A784C]">{invitePreview.groupName}</p>
                    <h4 className="text-base font-semibold text-[#221E1C]">
                      {invitePreview.giftName}
                    </h4>
                    <p className="text-xs text-[#6E635C]">
                      Organized by {invitePreview.organizerName} · Target{' '}
                      <strong className="text-[#221E1C]">
                        {formatInrPrice(invitePreview.targetAmount)}
                      </strong>
                    </p>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-[#EFE7DD] text-[#5E544E]">
                    {GROUP_GIFT_STATUS_LABELS[invitePreview.status]}
                  </span>
                </div>
                {invitePreview.proposalMessage && (
                  <p className="text-xs text-[#5E544E] italic">
                    &ldquo;{invitePreview.proposalMessage}&rdquo;
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={inviteResponding}
                    onClick={() => void handleRespondToPreview('ACCEPTED')}
                    className="min-h-[40px] px-4 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium hover:bg-[#245639] cursor-pointer disabled:opacity-50"
                  >
                    Accept Invitation (No Financial Obligation)
                  </button>
                  <button
                    type="button"
                    disabled={inviteResponding}
                    onClick={() => void handleRespondToPreview('DECLINED')}
                    className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
                  >
                    Decline Politely
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {actionBanner && (
          <div className="mt-4 p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] flex items-start justify-between gap-2">
            <span className="inline-flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{actionBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-xs font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Create Group Gift Proposal Form */}
        {showCreate && (
          <form
            onSubmit={handleCreateProposal}
            className="mt-5 p-5 rounded-2xl bg-[#FAF7F2] border border-[#DDD1C4] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#221E1C]">
                  Propose a New Group Gift
                </h3>
                <p className="text-xs text-[#6E635C]">
                  Generate a private invite link so friends or relatives can coordinate voluntarily.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close proposal form"
                className="p-1.5 rounded-lg text-[#6E635C] hover:bg-[#EFE7DD] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-xs text-[#8F2D2D]">
                {createError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Gift Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={VALIDATION_RULES.GROUP_GIFT_NAME_MIN}
                  maxLength={VALIDATION_RULES.GROUP_GIFT_NAME_MAX}
                  value={giftName}
                  onChange={(e) => setGiftName(e.target.value)}
                  placeholder="e.g., Espresso Machine & Grinder Set"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Group Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={VALIDATION_RULES.GROUP_GIFT_GROUP_NAME_MAX}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g., College Friends Squad"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Target Amount (INR) *
                </label>
                <input
                  type="number"
                  required
                  min={VALIDATION_RULES.GROUP_GIFT_TARGET_MIN_INR}
                  max={VALIDATION_RULES.GROUP_GIFT_TARGET_MAX_INR}
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  placeholder="e.g., 25000"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm tabular-nums text-[#221E1C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Approval Policy
                </label>
                <select
                  value={approvalPolicy}
                  onChange={(e) => setApprovalPolicy(e.target.value as GroupGiftApprovalPolicy)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                >
                  <option value="ALL_COMMITTED">
                    {GROUP_GIFT_APPROVAL_POLICY_LABELS.ALL_COMMITTED}
                  </option>
                  <option value="MAJORITY_COMMITTED">
                    {GROUP_GIFT_APPROVAL_POLICY_LABELS.MAJORITY_COMMITTED}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">Occasion</label>
                <select
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                >
                  {CHANDLO_COMMON_OCCASIONS.map((occ) => (
                    <option key={occ} value={occ}>
                      {occ}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Target Date (Optional)
                </label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              {activeFunds.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1">
                    Linked Dream Fund for UPI Shagun
                  </label>
                  <select
                    value={linkedFundId}
                    onChange={(e) => setLinkedFundId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  >
                    <option value="">Auto-select active Dream Fund</option>
                    {activeFunds.map((f) => (
                      <option key={f.fundId} value={f.fundId}>
                        {f.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Product Link (Optional)
                </label>
                <input
                  type="url"
                  value={productUrl}
                  onChange={(e) => setProductUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Invitees (comma-separated names or emails, optional)
                </label>
                <input
                  type="text"
                  value={inviteesInput}
                  onChange={(e) => setInviteesInput(e.target.value)}
                  placeholder="e.g., Priya, Rohan, ananya@example.com"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#5E544E] mb-1">
                  Gift Description / Note to Group (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={VALIDATION_RULES.GROUP_GIFT_MESSAGE_MAX}
                  value={proposalMessage}
                  onChange={(e) => {
                    setProposalMessage(e.target.value);
                    setDescription(e.target.value);
                  }}
                  placeholder="Let's pool together if anyone is interested — completely optional and any amount helps!"
                  className="w-full p-3 rounded-xl bg-[#FFFDFA] border border-[#DDD1C4] text-sm text-[#221E1C]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-[40px] px-4 rounded-xl border border-[#D8CBBF] text-sm font-medium text-[#5E544E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[40px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
              >
                {creating ? 'Creating…' : 'Create Group Gift'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Group Gifts List & Active Detail Workspace */}
      {loading ? (
        <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-10 text-center text-sm text-[#7A6E66]">
          Loading group gifts…
        </div>
      ) : groupGifts.length === 0 ? (
        <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-10 text-center">
          <Gift className="w-8 h-8 text-[#B69B74] mx-auto mb-3" />
          <h3 className="font-display text-2xl font-semibold text-[#221E1C]">
            No group gifts yet
          </h3>
          <p className="mt-2 text-sm text-[#6E635C] max-w-md mx-auto">
            {mode === 'guest'
              ? 'Propose a shared wedding gift above or paste a private group gift invitation link to join friends and relatives.'
              : 'Group gift proposals organized by you or your guests will appear here for coordination and purchase authorization.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Selector List */}
          <div className="lg:col-span-4 space-y-3">
            {groupGifts.map((item) => {
              const active = item.proposal.groupGiftId === selected?.proposal.groupGiftId;
              return (
                <button
                  key={item.proposal.groupGiftId}
                  type="button"
                  onClick={() => setSelectedId(item.proposal.groupGiftId)}
                  className={`w-full text-left p-4 rounded-2xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FFFDFA] border-[#221E1C] shadow-xs'
                      : 'bg-[#FFFDFA] border-[#E6DDD3] hover:border-[#C7A97B]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#9A784C] truncate">
                        {item.proposal.groupName}
                      </p>
                      <h3 className="text-base font-semibold text-[#221E1C] truncate">
                        {item.proposal.giftName}
                      </h3>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#EFE7DD] text-[#5E544E] shrink-0">
                      {GROUP_GIFT_STATUS_LABELS[item.proposal.status]}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between text-xs tabular-nums">
                    <span className="font-semibold text-[#221E1C]">
                      {formatInrPrice(item.summary.totalCommitted)} committed
                    </span>
                    <span className="text-[#7A6E66]">
                      Goal {formatInrPrice(item.summary.targetAmount)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#EAE1D5] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#9A784C]"
                      style={{
                        width: `${Math.min(100, Math.max(0, item.summary.committedProgressPercent))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#7A6E66]">
                    <span>
                      {item.summary.acceptedParticipantCount} joined ·{' '}
                      {item.summary.committedParticipantCount} committed
                    </span>
                    {item.myParticipant && (
                      <span className="font-medium text-[#2F6B48]">
                        Approval: {item.myParticipant.approvalStatus}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Detail Workspace */}
          {selected && (
            <div className="lg:col-span-8 space-y-5">
              {/* Proposal Overview & Progress */}
              <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#ECE3D8]">
                  <div>
                    <p className="text-xs font-medium text-[#9A784C]">
                      {selected.proposal.groupName} · Organized by {selected.proposal.organizerName}
                    </p>
                    <h3 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
                      {selected.proposal.giftName}
                    </h3>
                    <p className="mt-1 text-xs text-[#6E635C]">
                      {GROUP_GIFT_APPROVAL_POLICY_LABELS[selected.proposal.approvalPolicy]}
                      {selected.proposal.deadline ? ` · Target date ${selected.proposal.deadline}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-medium px-3 py-1 rounded-lg bg-[#F5EFE7] border border-[#E6DDD3] text-[#221E1C] self-start">
                    {GROUP_GIFT_STATUS_LABELS[selected.proposal.status]}
                  </span>
                </div>

                {selected.proposal.proposalMessage && (
                  <p className="text-sm text-[#5E544E]">{selected.proposal.proposalMessage}</p>
                )}

                {selected.proposal.productUrl && (
                  <a
                    href={selected.proposal.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A784C] hover:text-[#221E1C]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View Gift Product Link</span>
                  </a>
                )}

                {selected.proposal.lastWithdrawalAlert && (
                  <div className="p-3.5 rounded-xl bg-[#FBF4E7] border border-[#E6D4B5] text-xs text-[#6F4E1E]">
                    <strong>Update:</strong> {selected.proposal.lastWithdrawalAlert}
                  </div>
                )}

                {selected.readyMessage && (
                  <div className="p-3.5 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm font-medium text-[#2F6B48] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{selected.readyMessage}</span>
                  </div>
                )}

                {/* Deterministic Financial Aggregates (Zero Individual Leak) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                    <p className="text-[11px] text-[#7A6E66]">Target Price</p>
                    <p className="mt-1 text-lg font-semibold text-[#221E1C] tabular-nums">
                      {formatInrPrice(selected.summary.targetAmount)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                    <p className="text-[11px] text-[#7A6E66]">Total Committed</p>
                    <p className="mt-1 text-lg font-semibold text-[#221E1C] tabular-nums">
                      {formatInrPrice(selected.summary.totalCommitted)}
                    </p>
                    <p className="text-[11px] text-[#7A6E66] tabular-nums">
                      Gap: {formatInrPrice(selected.summary.remainingCommittedGap)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                    <p className="text-[11px] text-[#7A6E66]">Verified UPI Received</p>
                    <p className="mt-1 text-lg font-semibold text-[#2F6B48] tabular-nums">
                      {formatInrPrice(selected.summary.totalVerifiedReceived)}
                    </p>
                    <p className="text-[11px] text-[#7A6E66] tabular-nums">
                      {verifiedPaidCount} paid · Gap:{' '}
                      {formatInrPrice(selected.summary.remainingVerifiedGap)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#ECE3D8]">
                    <p className="text-[11px] text-[#7A6E66]">Approvals</p>
                    <p className="mt-1 text-lg font-semibold text-[#221E1C] tabular-nums">
                      {selected.summary.approvedCount} / {selected.summary.requiredApprovalsCount}
                    </p>
                    <p className="text-[11px] text-[#7A6E66]">
                      {selected.summary.approvalPolicyMet ? 'Policy met' : 'In progress'}
                    </p>
                  </div>
                </div>

                {/* Shareable Private Invite Link + Add Invitees */}
                <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#221E1C] inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#9A784C]" />
                      <span>Private Group Gift Invite Link</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`invite-${selected.proposal.groupGiftId}`, selectedInviteUrl)}
                      className="px-3 py-1.5 rounded-lg border border-[#D8CBBF] bg-[#FFFDFA] text-xs font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 self-start cursor-pointer"
                    >
                      {copiedKey === `invite-${selected.proposal.groupGiftId}` ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#2F6B48]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Invite Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    type="text"
                    readOnly
                    value={selectedInviteUrl}
                    aria-label="Private group gift invitation URL"
                    className="w-full min-h-[38px] px-3 rounded-lg bg-[#FFFDFA] border border-[#E2D7CA] text-xs font-mono-code text-[#3E3733]"
                  />

                  {selected.proposal.invitedEmailsOrNames.length > 0 && (
                    <p className="text-xs text-[#6E635C]">
                      Invited list: {selected.proposal.invitedEmailsOrNames.join(', ')}
                    </p>
                  )}

                  {canAuthorizeSelected && !isProposalLocked && (
                    <form onSubmit={handleAddInvitees} className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={newInviteesInput}
                        onChange={(e) => setNewInviteesInput(e.target.value)}
                        placeholder="Add more invitee names or emails (comma-separated)"
                        className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#FFFDFA] border border-[#DDD1C4] text-xs text-[#221E1C]"
                      />
                      <button
                        type="submit"
                        disabled={addingInvitees || !newInviteesInput.trim()}
                        className="min-h-[38px] px-3.5 rounded-lg bg-[#221E1C] text-[#FAF7F2] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{addingInvitees ? 'Adding…' : 'Add Invitees'}</span>
                      </button>
                    </form>
                  )}
                </div>
              </section>

              {/* My Voluntary Participation, Commitment & Approval Controls */}
              {selected.myParticipant && (
                <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#ECE3D8]">
                    <div>
                      <h4 className="font-display text-xl font-semibold text-[#221E1C]">
                        My Participation, Commitment &amp; Approval
                      </h4>
                      <p className="text-xs text-[#6E635C]">
                        Your amounts are strictly private to you — no other participant can view or
                        edit your commitment.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#2F6B48]">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Private Row</span>
                    </span>
                  </div>

                  {/* Step 1: Express Interest (Zero Obligation) */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#5E544E]">
                      Interest Status:{' '}
                      <strong className="text-[#221E1C]">
                        {selected.myParticipant.interestStatus}
                      </strong>
                    </div>
                    {!isProposalLocked && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={savingParticipation}
                          onClick={() => void handleExpressInterest('INTERESTED')}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium cursor-pointer ${
                            selected.myParticipant.interestStatus === 'INTERESTED'
                              ? 'bg-[#221E1C] text-[#FAF7F2]'
                              : 'border border-[#D8CBBF] bg-[#FAF7F2] text-[#221E1C]'
                          }`}
                        >
                          Express Interest (No Obligation)
                        </button>
                        <button
                          type="button"
                          disabled={savingParticipation}
                          onClick={() => void handleExpressInterest('NOT_INTERESTED')}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium cursor-pointer ${
                            selected.myParticipant.interestStatus === 'NOT_INTERESTED'
                              ? 'bg-[#8F2D2D] text-[#FFFDFA]'
                              : 'border border-[#D8CBBF] bg-[#FAF7F2] text-[#5E544E]'
                          }`}
                        >
                          Not Interested
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Step 2: Voluntary Preference & Commitment */}
                  {!isProposalLocked && (
                    <form
                      onSubmit={handleSaveContributionPrefs}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2"
                    >
                      <div>
                        <label className="block text-xs font-medium text-[#5E544E] mb-1">
                          Voluntary Preferred Amount (INR, optional)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={VALIDATION_RULES.GROUP_GIFT_TARGET_MAX_INR}
                          value={proposedInput}
                          onChange={(e) => setProposedInput(e.target.value)}
                          placeholder="e.g., 3000"
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm tabular-nums text-[#221E1C]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#5E544E] mb-1">
                          Committed Contribution (INR, voluntary)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={VALIDATION_RULES.GROUP_GIFT_TARGET_MAX_INR}
                          value={committedInput}
                          onChange={(e) => setCommittedInput(e.target.value)}
                          placeholder="e.g., 5000"
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm tabular-nums text-[#221E1C]"
                        />
                      </div>
                      <div className="sm:col-span-2 flex flex-wrap items-center gap-2.5">
                        <button
                          type="submit"
                          disabled={savingParticipation}
                          className="min-h-[42px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-50"
                        >
                          {savingParticipation ? 'Saving…' : 'Save My Preference & Commitment'}
                        </button>
                        {(selected.myParticipant.committedContribution ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={savingParticipation}
                            onClick={() => void handleWithdrawCommitment()}
                            className="min-h-[42px] px-4 rounded-xl border border-[#EBCACA] bg-[#FDF2F2] text-sm font-medium text-[#8F2D2D] hover:bg-[#F9E3E3] cursor-pointer disabled:opacity-50"
                          >
                            Withdraw Commitment
                          </button>
                        )}
                      </div>
                    </form>
                  )}

                  {/* Step 3: Participant Approval & UPI Payment Link */}
                  <div className="pt-4 border-t border-[#ECE3D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 text-xs">
                      <p className="text-[#5E544E]">
                        My Approval Status:{' '}
                        <strong className="text-[#221E1C]">
                          {selected.myParticipant.approvalStatus}
                        </strong>
                      </p>
                      <p className="text-[#5E544E]">
                        My UPI Payment Status:{' '}
                        <strong className="text-[#2F6B48]">
                          {PAYMENT_STATUS_LABELS[selected.myParticipant.paymentStatus] ||
                            selected.myParticipant.paymentStatus}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isProposalLocked &&
                        (selected.myParticipant.committedContribution ?? 0) > 0 && (
                          <>
                            <button
                              type="button"
                              disabled={submittingApproval}
                              onClick={() => void handleApproval(true)}
                              className="min-h-[40px] px-3.5 rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-xs font-medium hover:bg-[#245639] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                              <span>Approve Final Plan</span>
                            </button>
                            <button
                              type="button"
                              disabled={submittingApproval}
                              onClick={() => void handleApproval(false)}
                              className="min-h-[40px] px-3.5 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-xs font-medium text-[#5E544E] hover:bg-[#F2EAE0] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                              <span>Decline Plan</span>
                            </button>
                          </>
                        )}

                      {!isProposalLocked &&
                        selected.myParticipant.paymentStatus !== 'RECEIVED_WITH_LOVE' &&
                        selected.myParticipant.paymentStatus !== 'AWAITING_PAYMENT_CHECK' && (
                          <button
                            type="button"
                            disabled={!upiReady || activeFunds.length === 0}
                            onClick={openPayModal}
                            className="min-h-[40px] px-4 rounded-xl bg-[#9A784C] text-[#FFFDFA] text-xs font-medium hover:bg-[#84653E] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                          >
                            <HeartHandshake className="w-3.5 h-3.5" />
                            <span>
                              {upiReady ? 'Contribute Share via UPI' : 'UPI Not Configured'}
                            </span>
                          </button>
                        )}
                    </div>
                  </div>
                </section>
              )}

              {/* Participants Table (Privacy-Redacted for Other Participants) */}
              <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-xl font-semibold text-[#221E1C] inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#9A784C]" />
                    <span>Group Participants ({selected.participants.length})</span>
                  </h4>
                  <span className="text-xs text-[#7A6E66]">
                    Individual amounts hidden from other members
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E6DDD3]">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#F5EFE7] text-[#5E544E]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Participant</th>
                        <th className="px-3.5 py-2.5 font-medium">Interest</th>
                        <th className="px-3.5 py-2.5 font-medium">Commitment</th>
                        <th className="px-3.5 py-2.5 font-medium">Approval</th>
                        <th className="px-3.5 py-2.5 font-medium">UPI Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE7DD]">
                      {selected.participants.map((p) => (
                        <tr key={p.userId}>
                          <td className="px-3.5 py-2.5 font-medium text-[#221E1C]">
                            {p.displayName}
                            {p.isCurrentUser && (
                              <span className="ml-1.5 text-[11px] text-[#9A784C]">(You)</span>
                            )}
                            {p.role === 'organizer' && (
                              <span className="ml-1.5 text-[11px] text-[#6E635C]">· Organizer</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">{p.interestStatus}</td>
                          <td className="px-3.5 py-2.5 text-[#5E544E] tabular-nums">
                            {p.isCurrentUser
                              ? p.committedContribution != null
                                ? formatInrPrice(p.committedContribution)
                                : 'Not committed'
                              : p.hasCommitted
                                ? 'Committed (Private)'
                                : p.hasProposed
                                  ? 'Preference shared (Private)'
                                  : 'Undecided'}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">{p.approvalStatus}</td>
                          <td className="px-3.5 py-2.5 text-[#5E544E]">
                            {PAYMENT_STATUS_LABELS[p.paymentStatus] || p.paymentStatus}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* AI Negotiation Assistant */}
              <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-display text-xl font-semibold text-[#221E1C] inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#9A784C]" />
                      <span>AI Group Gift Coordinator</span>
                    </h4>
                    <p className="mt-0.5 text-xs text-[#6E635C]">
                      Get polite funding-gap suggestions and 3 budget-aligned gift alternatives
                      based solely on aggregate totals (never individual amounts).
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    'How can we gently close the remaining funding gap?',
                    'Suggest 3 budget-aligned gift alternatives for our current total',
                    'Summarize our group readiness without pressuring anyone',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleAskAssistant(sample)}
                      className="px-3 py-1.5 rounded-lg border border-[#DDD1C4] bg-[#FAF7F2] text-xs text-[#221E1C] hover:bg-[#F2EAE0] cursor-pointer disabled:opacity-50"
                    >
                      {sample}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAskAssistant();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    maxLength={500}
                    placeholder="Ask for funding options or gift alternatives…"
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading || !aiQuestion.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{aiLoading ? 'Thinking…' : 'Ask AI'}</span>
                  </button>
                </form>

                {selectedAi && (
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] space-y-3 text-sm">
                    <p className="text-xs font-semibold text-[#9A784C]">
                      {selectedAi.fundingStatusSummary}
                    </p>
                    <p className="text-[#221E1C] leading-relaxed">{selectedAi.answer}</p>

                    {selectedAi.voluntaryOptions.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-[#5E544E] mb-1">
                          Voluntary Options
                        </p>
                        <ul className="space-y-1 text-xs text-[#5E544E]">
                          {selectedAi.voluntaryOptions.map((opt) => (
                            <li key={opt}>• {opt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedAi.alternativeGifts.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-[#5E544E] mb-2">
                          Budget-Aligned Gift Alternatives
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {selectedAi.alternativeGifts.map((alt) => (
                            <div
                              key={alt.title}
                              className="p-3 rounded-xl bg-[#FFFDFA] border border-[#E6DDD3]"
                            >
                              <p className="text-xs font-semibold text-[#221E1C]">{alt.title}</p>
                              <p className="text-xs font-semibold text-[#2F6B48] tabular-nums mt-0.5">
                                ~{formatInrPrice(alt.estimatedInr)}
                              </p>
                              <p className="text-[11px] text-[#6E635C] mt-1">{alt.reason}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-[#7A6E66] pt-2 border-t border-[#ECE3D8]">
                      {selectedAi.nonBindingNotice}
                    </p>
                  </div>
                )}
              </section>

              {/* Organizer / Couple Manual Purchase Authorization */}
              {canAuthorizeSelected && (
                <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-[#9A784C] shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-display text-xl font-semibold text-[#221E1C]">
                        Manual Purchase Authorization
                      </h4>
                      <p className="text-xs text-[#5E544E] mt-0.5">
                        WedWish never initiates automatic payments or purchases. Once verified UPI
                        contributions reach the target amount and required participant approvals
                        are complete, only the organizer or couple can authorize purchase.
                      </p>
                    </div>
                  </div>

                  {selected.summary.purchaseAuthorized ? (
                    <div className="p-4 rounded-xl bg-[#EEF6F0] border border-[#CFE5D6] text-sm text-[#2F6B48] space-y-1">
                      <p className="font-semibold">Purchase Authorized</p>
                      {selected.proposal.purchaseAuthorizedAt && (
                        <p className="text-xs">
                          Authorized on {formatIsoDateTime(selected.proposal.purchaseAuthorizedAt)}
                        </p>
                      )}
                      {selected.proposal.purchaseAuthorizationNote && (
                        <p className="text-xs">
                          Note: {selected.proposal.purchaseAuthorizationNote}
                        </p>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleAuthorizePurchase} className="space-y-3">
                      <input
                        type="text"
                        value={purchaseNote}
                        onChange={(e) => setPurchaseNote(e.target.value)}
                        maxLength={300}
                        placeholder="Optional note (e.g., Ordering from retailer for wedding reception delivery)"
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                      />
                      <button
                        type="submit"
                        disabled={
                          authorizingPurchase || !selected.summary.readyForPurchaseAuthorization
                        }
                        className="min-h-[44px] px-5 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] cursor-pointer disabled:opacity-45"
                      >
                        {authorizingPurchase
                          ? 'Authorizing…'
                          : selected.summary.readyForPurchaseAuthorization
                            ? 'Authorize Manual Purchase'
                            : 'Requires Full Verified UPI & Participant Approvals'}
                      </button>
                    </form>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Link Group Gift UPI Contribution Modal */}
      {payModalOpen && selected && (
        <div
          className="fixed inset-0 z-50 bg-[#221E1C]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="group-upi-modal-title"
        >
          <div className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE3D8]">
              <div>
                <p className="text-xs font-medium text-[#9A784C]">Group Gift UPI Shagun</p>
                <h3
                  id="group-upi-modal-title"
                  className="font-display text-2xl font-semibold text-[#221E1C]"
                >
                  {selected.proposal.giftName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                aria-label="Close UPI modal"
                className="p-1.5 rounded-lg border border-[#E6DDD3] text-[#5E544E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {payError && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-xs text-[#8F2D2D]">
                {payError}
              </div>
            )}

            {!paySession ? (
              <form onSubmit={handleInitiateGroupUpi} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1">
                    Dream Fund *
                  </label>
                  <select
                    required
                    value={payFundId}
                    onChange={(e) => setPayFundId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  >
                    {activeFunds.map((f) => (
                      <option key={f.fundId} value={f.fundId}>
                        {f.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1">
                    Your UPI Share (INR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={VALIDATION_RULES.CONTRIBUTION_MIN_INR}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm tabular-nums text-[#221E1C]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5E544E] mb-1">
                    Blessing Note
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_RULES.BLESSING_MAX}
                    value={payBlessing}
                    onChange={(e) => setPayBlessing(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C]"
                  />
                </div>

                <p className="text-xs text-[#6E635C]">
                  Each participant can link one active UPI contribution per group gift to prevent
                  duplicate payments.
                </p>

                <button
                  type="submit"
                  disabled={payBusy}
                  className="w-full min-h-[44px] rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Coins className="w-4 h-4" />
                  <span>{payBusy ? 'Preparing UPI…' : 'Generate UPI QR & Link'}</span>
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <a
                  href={paySession.payment.upiUri}
                  className="w-full min-h-[46px] rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Pay {formatInrPrice(paySession.payment.amount)} via UPI App</span>
                </a>

                {payQrUrl && (
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD3] text-center">
                    <p className="text-xs font-medium text-[#5E544E] inline-flex items-center gap-1 mb-2">
                      <QrCode className="w-3.5 h-3.5 text-[#9A784C]" />
                      <span>Scan UPI QR</span>
                    </p>
                    <img
                      src={payQrUrl}
                      alt="Group gift UPI QR code"
                      className="w-44 h-44 mx-auto rounded-lg border border-[#E6DDD3] bg-white p-1.5"
                    />
                    <p className="mt-2 text-xs font-mono-code text-[#221E1C]">
                      {paySession.payment.upiId}
                    </p>
                  </div>
                )}

                <form onSubmit={handleSubmitGroupUtr} className="space-y-3 pt-2 border-t border-[#ECE3D8]">
                  <label className="block text-xs font-medium text-[#5E544E]">
                    Enter UPI Transaction Reference / UTR *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={VALIDATION_RULES.UTR_MIN}
                    maxLength={VALIDATION_RULES.UTR_MAX}
                    value={payUtr}
                    onChange={(e) => setPayUtr(e.target.value)}
                    placeholder="e.g., 432198765432"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm font-mono-code text-[#221E1C]"
                  />
                  <button
                    type="submit"
                    disabled={payBusy}
                    className="w-full min-h-[44px] rounded-xl bg-[#2F6B48] text-[#FFFDFA] text-sm font-medium cursor-pointer disabled:opacity-50"
                  >
                    {payBusy ? 'Submitting UTR…' : 'Submit UTR Reference'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
