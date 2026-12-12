import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CoupleReportPayload, GuestSafeSummaryPayload } from './phase4Service.ts';

// Warm WedWish editorial RGB palette
const COLORS = {
  charcoal: [34, 30, 28] as [number, number, number],
  gold: [154, 120, 76] as [number, number, number],
  blush: [176, 131, 137] as [number, number, number],
  muted: [94, 84, 78] as [number, number, number],
  ivory: [250, 247, 242] as [number, number, number],
  border: [230, 221, 211] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

/**
 * Formats INR cleanly using ASCII "INR" prefix + Indian digit grouping so built-in
 * Helvetica PDF fonts render cleanly across all viewers without missing ₹ glyphs.
 */
export function formatPdfInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.round(safe * 100) % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
  return `INR ${formatted}`;
}

function formatPdfDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatPdfDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function sanitizePdfText(value: string | null | undefined, maxLen = 140): string {
  const clean = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '—';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

function drawPageHeader(
  doc: jsPDF,
  sectionTitle: string,
  subtitle: string,
  coupleLabel: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top warm ivory header band
  doc.setFillColor(...COLORS.ivory);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.4);
  doc.line(0, 34, pageWidth, 34);

  // WedWish Brand Mark
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.gold);
  doc.text('WEDWISH', 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);
  doc.text(coupleLabel, pageWidth - 14, 12, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.charcoal);
  doc.text(sectionTitle, 14, 23);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.muted);
  doc.text(subtitle, 14, 29.5);

  return 44;
}

function applyPageFooters(doc: jsPDF, generatedAt: string, reportLabel: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedLabel = `Generated ${formatPdfDateTime(generatedAt)}`;

  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 15, pageWidth - 14, pageHeight - 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(`WedWish · ${reportLabel}`, 14, pageHeight - 9);
    doc.text(generatedLabel, pageWidth / 2, pageHeight - 9, { align: 'center' });
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - 14, pageHeight - 9, { align: 'right' });
  }
}

/**
 * Generates the authorized Couple Wedding Report PDF (5 dedicated sections across pages):
 * Page 1: Wedding Summary
 * Page 2: Guest Summary
 * Page 3: Wishlist Summary
 * Page 4: Shagun Summary
 * Page 5+: Private Contribution Details
 */
export function generateCoupleWeddingReportPdf(payload: CoupleReportPayload): Buffer {
  const { dashboard, contributions } = payload;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const coupleLabel = `${sanitizePdfText(dashboard.wedding.partner1Name, 40)} & ${sanitizePdfText(dashboard.wedding.partner2Name, 40)}`;

  // --------------------------------------------------------------------------
  // PAGE 1: WEDDING SUMMARY
  // --------------------------------------------------------------------------
  let y = drawPageHeader(
    doc,
    'Wedding Summary Report',
    'Confidential Couple Report · Official WedWish Record',
    coupleLabel,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.charcoal);
  doc.text(coupleLabel, 14, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `Wedding Date: ${formatPdfDate(dashboard.wedding.weddingDate)}   |   Wedding ID: ${dashboard.wedding.weddingId}`,
    14,
    y + 14,
  );

  autoTable(doc, {
    startY: y + 22,
    theme: 'grid',
    head: [['Wedding Profile Detail', 'Value']],
    body: [
      ['Couple Names', coupleLabel],
      ['Wedding Date', formatPdfDate(dashboard.wedding.weddingDate)],
      ['Wedding ID', dashboard.wedding.weddingId],
      ['Invitation Code', dashboard.wedding.invitationCode],
      [
        'Partner Connection',
        dashboard.wedding.partnerConnected
          ? `Connected (${dashboard.wedding.memberCount} members)`
          : 'Single partner connected',
      ],
      ['Receiving UPI ID', dashboard.wedding.upiId || 'Not configured'],
      ['Receiving Payee Name', dashboard.wedding.receivingName || coupleLabel],
      ['Report Generated On', formatPdfDateTime(dashboard.generatedAt)],
    ],
    headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal, overflow: 'linebreak' },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  const afterProfileY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('At-a-Glance Celebration Snapshot', 14, afterProfileY + 12);

  autoTable(doc, {
    startY: afterProfileY + 16,
    theme: 'grid',
    head: [['Category', 'Key Metrics']],
    body: [
      [
        'Guests',
        `${dashboard.guests.totalRegistered} registered guests (${dashboard.guests.joinedLast7Days} joined in the last 7 days)`,
      ],
      [
        'Wishlist',
        `${dashboard.wishlist.totalGifts} total gifts · ${dashboard.wishlist.availableGifts} available · ${dashboard.wishlist.reservedGifts} reserved · ${dashboard.wishlist.completedGifts} completed`,
      ],
      [
        'Dream Funds',
        `${dashboard.shagun.dreamFundCount} funds · Goal ${formatPdfInr(dashboard.shagun.totalGoalAmount)} · Overall progress ${Math.min(100, dashboard.shagun.overallProgressPercent)}%`,
      ],
      [
        'Confirmed Shagun',
        `${formatPdfInr(dashboard.shagun.totalConfirmedAmount)} across ${dashboard.shagun.confirmedTransactionCount} confirmed transaction(s)`,
      ],
      [
        'Pending Verification',
        `${formatPdfInr(dashboard.shagun.totalPendingAmount)} (${dashboard.shagun.pendingTransactionCount} pending)`,
      ],
    ],
    headStyles: { fillColor: COLORS.gold, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal, overflow: 'linebreak' },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  // --------------------------------------------------------------------------
  // PAGE 2: GUEST SUMMARY
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawPageHeader(
    doc,
    'Guest Summary',
    'Registered wedding guests and recent check-in activity',
    coupleLabel,
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Guest Statistic', 'Count']],
    body: [
      ['Total Registered Guests', String(dashboard.guests.totalRegistered)],
      ['Guests Joined in Last 7 Days', String(dashboard.guests.joinedLast7Days)],
    ],
    headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  const afterGuestStatsY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 80;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Recent Guest Registrations', 14, afterGuestStatsY + 12);

  if (dashboard.guests.recent.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No guests have registered for this wedding yet.', 14, afterGuestStatsY + 20);
  } else {
    autoTable(doc, {
      startY: afterGuestStatsY + 16,
      theme: 'striped',
      head: [['#', 'Guest Name', 'Joined On']],
      body: dashboard.guests.recent.map((g, idx) => [
        String(idx + 1),
        sanitizePdfText(g.guestName, 80),
        formatPdfDateTime(g.joinedAt),
      ]),
      headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 3, textColor: COLORS.charcoal, overflow: 'linebreak' },
      columnStyles: {
        0: { cellWidth: 14 },
        2: { cellWidth: 48 },
      },
      margin: { left: 14, right: 14, bottom: 22 },
    });
  }

  // --------------------------------------------------------------------------
  // PAGE 3: WISHLIST SUMMARY
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawPageHeader(
    doc,
    'Wishlist Summary',
    'Overview of couple wishlist gifts and guest gift suggestions',
    coupleLabel,
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Wishlist Metric', 'Count']],
    body: [
      ['Total Wishlist Gifts', String(dashboard.wishlist.totalGifts)],
      ['Available Gifts', String(dashboard.wishlist.availableGifts)],
      ['Reserved Gifts', String(dashboard.wishlist.reservedGifts)],
      ['Completed / Received Gifts', String(dashboard.wishlist.completedGifts)],
      ['Unavailable Gifts', String(dashboard.wishlist.unavailableGifts)],
      [
        'Surprise Mode (Hide Reserved Gifts)',
        dashboard.wedding.hideReservedGifts ? 'Enabled (ON)' : 'Disabled (OFF)',
      ],
    ],
    headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  const afterWishlistY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Guest Gift Suggestions Summary', 14, afterWishlistY + 12);

  autoTable(doc, {
    startY: afterWishlistY + 16,
    theme: 'grid',
    head: [['Suggestion Status', 'Count']],
    body: [
      ['Pending Couple Review', String(dashboard.wishlist.pendingSuggestions)],
      ['Approved & Added to Wishlist', String(dashboard.wishlist.approvedSuggestions)],
      ['Rejected', String(dashboard.wishlist.rejectedSuggestions)],
    ],
    headStyles: { fillColor: COLORS.gold, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 22 },
  });

  // --------------------------------------------------------------------------
  // PAGE 4: SHAGUN SUMMARY
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawPageHeader(
    doc,
    'Shagun & Dream Funds Summary',
    'Authoritative confirmed totals and verification pipeline (couple-only)',
    coupleLabel,
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Shagun Metric', 'Amount / Value']],
    body: [
      ['Total Confirmed Shagun', formatPdfInr(dashboard.shagun.totalConfirmedAmount)],
      ['Confirmed Transactions', String(dashboard.shagun.confirmedTransactionCount)],
      [
        'Pending Verification (Excluded from Public Totals)',
        `${formatPdfInr(dashboard.shagun.totalPendingAmount)} (${dashboard.shagun.pendingTransactionCount} pending)`,
      ],
      [
        'Rejected Contributions (Excluded from Totals)',
        `${formatPdfInr(dashboard.shagun.totalRejectedAmount)} (${dashboard.shagun.rejectedTransactionCount} rejected)`,
      ],
      ['Combined Dream Fund Goals', formatPdfInr(dashboard.shagun.totalGoalAmount)],
      [
        'Overall Goal Progress',
        `${Math.min(100, dashboard.shagun.overallProgressPercent)}%`,
      ],
    ],
    headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  const afterShagunTotalsY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Dream Funds Breakdown', 14, afterShagunTotalsY + 12);

  if (dashboard.shagun.funds.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No Dream Funds have been created for this wedding yet.', 14, afterShagunTotalsY + 20);
  } else {
    autoTable(doc, {
      startY: afterShagunTotalsY + 16,
      theme: 'striped',
      head: [['Dream Fund', 'Goal', 'Confirmed', 'Progress', 'Count', 'Status']],
      body: dashboard.shagun.funds.map((fund) => [
        sanitizePdfText(fund.title, 60),
        formatPdfInr(fund.goalAmount),
        formatPdfInr(fund.confirmedTotal),
        `${Math.min(100, fund.progressPercent)}%`,
        String(fund.confirmedCount),
        fund.status,
      ]),
      headStyles: { fillColor: COLORS.gold, textColor: COLORS.white, fontStyle: 'bold' },
      styles: { fontSize: 8.8, cellPadding: 3, textColor: COLORS.charcoal, overflow: 'linebreak' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
      margin: { left: 14, right: 14, bottom: 22 },
    });
  }

  // --------------------------------------------------------------------------
  // PAGE 5+: CONTRIBUTION DETAILS (PRIVATE COUPLE LEDGER)
  // --------------------------------------------------------------------------
  doc.addPage();
  y = drawPageHeader(
    doc,
    'Contribution Details',
    'Private couple ledger of all Shagun submissions and UPI transaction references',
    coupleLabel,
  );

  if (contributions.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No Shagun contributions have been submitted yet.', 14, y + 6);
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      head: [['Guest Name', 'Dream Fund', 'Amount', 'Transaction Ref (UTR)', 'Submitted', 'Status']],
      body: contributions.map((c) => [
        sanitizePdfText(c.guestName, 45),
        sanitizePdfText(c.fundTitle, 40),
        formatPdfInr(c.amount),
        sanitizePdfText(c.transactionReference || 'Awaiting UTR', 35),
        formatPdfDate(c.submittedAt),
        c.status,
      ]),
      headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
      styles: {
        fontSize: 8.2,
        cellPadding: 2.8,
        textColor: COLORS.charcoal,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 32 },
        1: { cellWidth: 32 },
        2: { cellWidth: 25, halign: 'right' },
        3: { cellWidth: 36 },
        4: { cellWidth: 24 },
        5: { cellWidth: 21 },
      },
      margin: { left: 14, right: 14, bottom: 22 },
    });
  }

  applyPageFooters(doc, dashboard.generatedAt, 'Couple Wedding Report');
  return Buffer.from(doc.output('arraybuffer'));
}

/**
 * Generates the privacy-safe Guest Summary PDF.
 * Strictly excludes guest names, transaction references, individual contributions,
 * private blessings, pending amounts, and rejected details.
 */
export function generateGuestSafeReportPdf(payload: GuestSafeSummaryPayload): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const coupleLabel = `${sanitizePdfText(payload.wedding.partner1Name, 40)} & ${sanitizePdfText(payload.wedding.partner2Name, 40)}`;

  let y = drawPageHeader(
    doc,
    'Wedding Celebration Summary',
    'Guest-Safe Public Summary · Confirmed Totals Only',
    coupleLabel,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...COLORS.charcoal);
  doc.text(coupleLabel, 14, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `Wedding Date: ${formatPdfDate(payload.wedding.weddingDate)}   |   Wedding ID: ${payload.wedding.weddingId}`,
    14,
    y + 12,
  );

  autoTable(doc, {
    startY: y + 19,
    theme: 'grid',
    head: [['Celebration Highlights', 'Confirmed Public Summary']],
    body: [
      ['Public Wishlist Items Available', String(payload.wishlistSummary.availableGifts)],
      ['Active / Completed Dream Funds', String(payload.shagunSummary.dreamFundCount)],
      ['Combined Dream Fund Goals', formatPdfInr(payload.shagunSummary.totalGoalAmount)],
      ['Total Confirmed Shagun Collected', formatPdfInr(payload.shagunSummary.totalConfirmedAmount)],
      [
        'Confirmed Shagun Contributions',
        String(payload.shagunSummary.confirmedContributionCount),
      ],
      [
        'Overall Goal Progress',
        `${Math.min(100, payload.shagunSummary.overallProgressPercent)}%`,
      ],
    ],
    headStyles: { fillColor: COLORS.charcoal, textColor: COLORS.white, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 3.5, textColor: COLORS.charcoal },
    alternateRowStyles: { fillColor: COLORS.ivory },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.charcoal);
  doc.text('Dream Funds Confirmed Progress', 14, afterSummaryY + 12);

  if (payload.shagunSummary.funds.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No Dream Funds are published yet for this wedding.', 14, afterSummaryY + 20);
  } else {
    autoTable(doc, {
      startY: afterSummaryY + 16,
      theme: 'striped',
      head: [['Dream Fund', 'Category', 'Goal', 'Confirmed Collected', 'Progress', 'Contributions']],
      body: payload.shagunSummary.funds.map((fund) => [
        sanitizePdfText(fund.title, 48),
        sanitizePdfText(fund.category, 30),
        formatPdfInr(fund.goalAmount),
        formatPdfInr(fund.confirmedTotal),
        `${Math.min(100, fund.progressPercent)}%`,
        String(fund.confirmedCount),
      ]),
      headStyles: { fillColor: COLORS.gold, textColor: COLORS.white, fontStyle: 'bold' },
      styles: { fontSize: 8.8, cellPadding: 3, textColor: COLORS.charcoal, overflow: 'linebreak' },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
      },
      margin: { left: 14, right: 14, bottom: 22 },
    });
  }

  applyPageFooters(doc, payload.generatedAt, 'Guest-Safe Wedding Summary');
  return Buffer.from(doc.output('arraybuffer'));
}
