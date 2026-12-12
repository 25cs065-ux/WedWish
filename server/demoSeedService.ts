import { Timestamp } from 'firebase-admin/firestore';
import {
  DEMO_CEREMONIES,
  DEMO_COUPLE_UID,
  DEMO_INVITATION_CODE,
  DEMO_PARTNER_UID,
  DEMO_SAMPLE_GUEST_NAME,
  DEMO_SAMPLE_GUEST_UID,
  DEMO_WEDDING_ID,
  PRESET_THANK_YOU_MESSAGES,
  type ContributionStatus,
  type GiftCategory,
  type GiftPriority,
  type GiftStatus,
  type GroupGiftApprovalPolicy,
  type GroupGiftApprovalStatus,
  type GroupGiftInterestStatus,
  type GroupGiftInvitationStatus,
  type GroupGiftPaymentStatus,
  type GroupGiftStatus,
  type ReservationStatus,
} from '../src/types/wedwish.ts';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';
import { roundInr } from './phase4Service.ts';

export const DEMO_SEED_VERSION = 2;

export interface DemoSeedSummary {
  weddingId: typeof DEMO_WEDDING_ID;
  seeded: boolean;
  alreadySeeded: boolean;
  seedVersion: number;
  seededAt: string;
  counts: {
    guests: number;
    gifts: number;
    reservations: number;
    suggestions: number;
    dreamFunds: number;
    contributions: number;
    historicalRecords: number;
    confirmedContributions: number;
    awaitingContributions: number;
    recheckContributions: number;
    familyRelationships: number;
    groupGifts: number;
    groupGiftParticipants: number;
    honeymoonConfirmedInr: number;
    honeymoonProgressPercent: number;
    refrigeratorConfirmedInr: number;
    historicalArchiveConfirmedInr: number;
  };
}

function makeTimestamp(iso: string): Timestamp {
  const parsed = Date.parse(iso);
  return Timestamp.fromMillis(Number.isNaN(parsed) ? Date.now() : parsed);
}

// ============================================================================
// Fictional Indian Wedding Dataset (WW-DEMO-2027)
// All names, villages, UPI IDs, and transaction references are 100% fictional.
// Every single seeded document carries `isDemo: true`.
// ============================================================================

interface SeedGuestDef {
  guestId: string;
  guestName: string;
  village: string;
  relationshipLabel: 'Family friend' | 'Cousin' | 'College friend' | 'Colleague' | 'Neighbour';
  joinedAtIso: string;
}

const DEMO_GUESTS: SeedGuestDef[] = [
  {
    guestId: 'demo-guest-rameshbhai-anand',
    guestName: 'Rameshbhai Patel',
    village: 'Anand',
    relationshipLabel: 'Family friend',
    joinedAtIso: '2026-11-10T09:15:00.000Z',
  },
  {
    guestId: 'demo-guest-ramesh-surat',
    guestName: 'Ramesh Patel',
    village: 'Surat',
    relationshipLabel: 'Family friend',
    joinedAtIso: '2026-11-11T10:30:00.000Z',
  },
  {
    guestId: 'demo-guest-sureshbhai-shah',
    guestName: 'Sureshbhai Shah',
    village: 'Ahmedabad',
    relationshipLabel: 'Family friend',
    joinedAtIso: '2026-11-12T11:20:00.000Z',
  },
  {
    guestId: 'demo-guest-kavita-sharma',
    guestName: 'Kavita Sharma',
    village: 'Vadodara',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-11-13T14:05:00.000Z',
  },
  {
    guestId: 'demo-guest-harpreet-singh',
    guestName: 'Harpreet Singh',
    village: 'Ahmedabad',
    relationshipLabel: 'Colleague',
    joinedAtIso: '2026-11-14T16:40:00.000Z',
  },
  {
    guestId: 'demo-guest-lakshmi-iyer',
    guestName: 'Lakshmi Iyer',
    village: 'Mumbai',
    relationshipLabel: 'Colleague',
    joinedAtIso: '2026-11-15T08:50:00.000Z',
  },
  {
    guestId: 'demo-guest-mehul-trivedi',
    guestName: 'Mehul Trivedi',
    village: 'Anand',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-11-16T12:10:00.000Z',
  },
  {
    guestId: 'demo-guest-jignesh-parmar',
    guestName: 'Jignesh Parmar',
    village: 'Anand',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-11-17T09:45:00.000Z',
  },
  {
    guestId: 'demo-guest-nirmala-reddy',
    guestName: 'Nirmala Reddy',
    village: 'Hyderabad',
    relationshipLabel: 'Family friend',
    joinedAtIso: '2026-11-18T17:25:00.000Z',
  },
  {
    guestId: 'demo-guest-imran-qureshi',
    guestName: 'Imran Qureshi',
    village: 'Mumbai',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-19T13:15:00.000Z',
  },
  {
    guestId: 'demo-guest-meera-nair',
    guestName: 'Meera Nair',
    village: 'Surat',
    relationshipLabel: 'Colleague',
    joinedAtIso: '2026-11-20T15:00:00.000Z',
  },
  {
    guestId: DEMO_SAMPLE_GUEST_UID,
    guestName: DEMO_SAMPLE_GUEST_NAME,
    village: 'Pune',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-21T10:00:00.000Z',
  },
  {
    guestId: 'demo-guest-rahul-verma',
    guestName: 'Rahul Verma',
    village: 'Vadodara',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-22T11:30:00.000Z',
  },
  {
    guestId: 'demo-guest-pooja-bhatt',
    guestName: 'Pooja Bhatt',
    village: 'Ahmedabad',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-23T12:45:00.000Z',
  },
  {
    guestId: 'demo-guest-dhruv-mistry',
    guestName: 'Dhruv Mistry',
    village: 'Navsari',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-24T18:10:00.000Z',
  },
  {
    guestId: 'demo-guest-sneha-choksi',
    guestName: 'Sneha Choksi',
    village: 'Vadodara',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-11-25T09:05:00.000Z',
  },
  {
    guestId: 'demo-guest-prakash-mehta',
    guestName: 'Prakash Mehta',
    village: 'Jamnagar',
    relationshipLabel: 'Neighbour',
    joinedAtIso: '2026-11-26T10:20:00.000Z',
  },
  {
    guestId: 'demo-guest-anjali-deshmukh',
    guestName: 'Anjali Deshmukh',
    village: 'Nagpur',
    relationshipLabel: 'Colleague',
    joinedAtIso: '2026-11-27T14:50:00.000Z',
  },
  {
    guestId: 'demo-guest-vikram-solanki',
    guestName: 'Vikram Solanki',
    village: 'Gandhinagar',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-11-28T16:15:00.000Z',
  },
  {
    guestId: 'demo-guest-bhavna-amin',
    guestName: 'Bhavna Amin',
    village: 'Nadiad',
    relationshipLabel: 'Family friend',
    joinedAtIso: '2026-11-29T08:40:00.000Z',
  },
  {
    guestId: 'demo-guest-rohit-kapoor',
    guestName: 'Rohit Kapoor',
    village: 'Delhi',
    relationshipLabel: 'College friend',
    joinedAtIso: '2026-11-30T11:55:00.000Z',
  },
  {
    guestId: 'demo-guest-sunita-khandelwal',
    guestName: 'Sunita Khandelwal',
    village: 'Udaipur',
    relationshipLabel: 'Neighbour',
    joinedAtIso: '2026-12-01T13:30:00.000Z',
  },
  {
    guestId: 'demo-guest-nikhil-gokhale',
    guestName: 'Nikhil Gokhale',
    village: 'Nashik',
    relationshipLabel: 'Colleague',
    joinedAtIso: '2026-12-02T15:45:00.000Z',
  },
  {
    guestId: 'demo-guest-farida-merchant',
    guestName: 'Farida Merchant',
    village: 'Surat',
    relationshipLabel: 'Neighbour',
    joinedAtIso: '2026-12-03T17:05:00.000Z',
  },
  {
    guestId: 'demo-guest-kiran-patel',
    guestName: 'Kiran Patel',
    village: '',
    relationshipLabel: 'Cousin',
    joinedAtIso: '2026-12-04T09:30:00.000Z',
  },
];

interface SeedGiftDef {
  giftId: string;
  title: string;
  description: string;
  category: GiftCategory;
  estimatedPrice: number;
  priority: GiftPriority;
  status: GiftStatus;
  ceremony: (typeof DEMO_CEREMONIES)[number];
  reservedByGuestId?: string;
  reservationStatus?: ReservationStatus;
  thankYouMessage?: string;
}

// 12 Wishlist items across all 6 ceremonies (Roka, Haldi, Mehendi, Sangeet, Wedding, Reception)
// Includes intentional near-duplicate pair: "Mixer Grinder" (Planned/RESERVED) and "Mixer" (Open/AVAILABLE)
// so clicking Reserve on "Mixer" immediately triggers the AI Gift Conflict Warning.
const DEMO_GIFTS: SeedGiftDef[] = [
  {
    giftId: 'demo-gift-01-refrigerator',
    title: 'Double Door Frost-Free Refrigerator',
    description: 'Wedding ceremony · Energy-efficient 320L convertible frost-free refrigerator for our new Vadodara home.',
    category: 'Appliances',
    estimatedPrice: 38000,
    priority: 'High',
    status: 'AVAILABLE',
    ceremony: 'Wedding',
  },
  {
    giftId: 'demo-gift-02-mixer-grinder',
    title: 'Mixer Grinder (750W 3-Jar)',
    description: 'Roka ceremony · Heavy-duty 750W Indian kitchen mixer grinder with stainless steel spice and chutney jars.',
    category: 'Appliances',
    estimatedPrice: 4800,
    priority: 'High',
    status: 'RESERVED',
    ceremony: 'Roka',
    reservedByGuestId: 'demo-guest-kavita-sharma',
    reservationStatus: 'PLANNED_WITH_LOVE',
  },
  {
    giftId: 'demo-gift-03-mixer',
    title: 'Mixer',
    description: 'Haldi ceremony · Multi-purpose kitchen mixer & wet grinder for chutneys, masala pastes, and smoothies. (Try reserving to preview AI duplicate detection!)',
    category: 'Appliances',
    estimatedPrice: 4500,
    priority: 'Medium',
    status: 'AVAILABLE',
    ceremony: 'Haldi',
  },
  {
    giftId: 'demo-gift-04-gold-earrings',
    title: 'Traditional 22K Gold Jhumka Earrings',
    description: 'Sangeet ceremony · Handcrafted filigree gold jhumka earrings inspired by heritage Gujarati craft.',
    category: 'Personal Care',
    estimatedPrice: 28500,
    priority: 'High',
    status: 'COMPLETED',
    ceremony: 'Sangeet',
    reservedByGuestId: 'demo-guest-sneha-choksi',
    reservationStatus: 'RECEIVED',
    thankYouMessage: PRESET_THANK_YOU_MESSAGES[1],
  },
  {
    giftId: 'demo-gift-05-silk-saree',
    title: 'Handwoven Kanjeevaram Silk Saree',
    description: 'Mehendi ceremony · Deep maroon and antique zari pure mulberry silk saree for festive family gatherings.',
    category: 'Personal Care',
    estimatedPrice: 18000,
    priority: 'High',
    status: 'RESERVED',
    ceremony: 'Mehendi',
    reservedByGuestId: 'demo-guest-lakshmi-iyer',
    reservationStatus: 'PLANNED_WITH_LOVE',
  },
  {
    giftId: 'demo-gift-06-honeymoon-fund',
    title: 'Honeymoon Fund — Kerala Backwaters Stay',
    description: 'Reception ceremony · Contribute toward a relaxing post-wedding houseboat and hill-station getaway.',
    category: 'Travel & Experiences',
    estimatedPrice: 25000,
    priority: 'High',
    status: 'AVAILABLE',
    ceremony: 'Reception',
  },
  {
    giftId: 'demo-gift-07-camera',
    title: 'Mirrorless Travel Camera Kit',
    description: 'Reception ceremony · Compact mirrorless camera with prime lens to capture family milestones and travels.',
    category: 'Electronics',
    estimatedPrice: 52000,
    priority: 'Medium',
    status: 'AVAILABLE',
    ceremony: 'Reception',
  },
  {
    giftId: 'demo-gift-08-brass-puja-set',
    title: 'Heirloom Brass Puja Thali & Diya Set',
    description: 'Haldi ceremony · Traditional handcrafted brass aarti thali, kalash, and paired standing diyas.',
    category: 'Decor',
    estimatedPrice: 3500,
    priority: 'Medium',
    status: 'COMPLETED',
    ceremony: 'Haldi',
    reservedByGuestId: 'demo-guest-sureshbhai-shah',
    reservationStatus: 'RECEIVED',
    thankYouMessage: PRESET_THANK_YOU_MESSAGES[0],
  },
  {
    giftId: 'demo-gift-09-cookware-set',
    title: 'Tri-Ply Stainless Steel Cookware & Induction Set',
    description: 'Roka ceremony · 5-piece induction-friendly kadhai, frypan, and saucepan set for daily Indian cooking.',
    category: 'Home & Kitchen',
    estimatedPrice: 6900,
    priority: 'Medium',
    status: 'AVAILABLE',
    ceremony: 'Roka',
  },
  {
    giftId: 'demo-gift-10-coffee-table',
    title: 'Solid Sheesham Wood Living Room Coffee Table',
    description: 'Sangeet ceremony · Warm honey-finish solid Sheesham coffee table with lower magazine shelf.',
    category: 'Furniture',
    estimatedPrice: 16500,
    priority: 'Low',
    status: 'RESERVED',
    ceremony: 'Sangeet',
    reservedByGuestId: 'demo-guest-mehul-trivedi',
    reservationStatus: 'PLANNED_WITH_LOVE',
  },
  {
    giftId: 'demo-gift-11-air-purifier',
    title: 'HEPA Smart Bedroom Air Purifier',
    description: 'Wedding ceremony · Whisper-quiet True HEPA air purifier for our master bedroom.',
    category: 'Appliances',
    estimatedPrice: 12500,
    priority: 'Medium',
    status: 'AVAILABLE',
    ceremony: 'Wedding',
  },
  {
    giftId: 'demo-gift-12-tea-serving-set',
    title: 'Artisanal Bone-China Tea & Serving Set',
    description: 'Mehendi ceremony · Ivory and gold-rimmed 15-piece chai and snacks serving set for hosting family.',
    category: 'Home & Kitchen',
    estimatedPrice: 4200,
    priority: 'Low',
    status: 'RESERVED',
    ceremony: 'Mehendi',
    reservedByGuestId: DEMO_SAMPLE_GUEST_UID,
    reservationStatus: 'PLANNED_WITH_LOVE',
  },
];

interface SeedContributionDef {
  contributionId: string;
  fundId: 'demo-fund-honeymoon' | 'demo-fund-refrigerator' | 'demo-fund-chandlo-history';
  guestId: string;
  amount: number;
  blessing: string;
  village: string;
  occasion: string;
  isAnonymous: boolean;
  groupGiftId: string | null;
  status: ContributionStatus;
  paymentReference: string;
  transactionReference: string | null;
  submittedAtIso: string;
  confirmedAtIso: string | null;
  recheckRequestedAtIso: string | null;
}

// Comprehensive realistic money contributions spanning ₹501 to ₹11,000:
// - 14 confirmed Honeymoon Fund gifts = ₹72,000 / ₹1,00,000 (72% exact)
// - 8 confirmed Refrigerator & Premium Dinner Set Group Gift payments = ₹24,000 / ₹38,000
// - 39 confirmed historical Chandlo records (2019–2025) across all 12 fictional families + 1 incomplete record
// - 4 Awaiting Payment Check + 2 Please Recheck entries (NEVER counted in confirmed totals)
const DEMO_CONTRIBUTIONS: SeedContributionDef[] = [
  // ---- Honeymoon Fund Confirmed Contributions (14 records = ₹72,000 exact -> 72%) ----
  {
    contributionId: 'demo-contrib-hm-01',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-kavita-sharma',
    amount: 11000,
    blessing: 'Wishing Ananya & Karan endless joy, warmth, and unforgettable memories on your honeymoon!',
    village: 'Vadodara',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM01',
    transactionReference: 'UTRDEMO20270001',
    submittedAtIso: '2026-11-28T09:10:00.000Z',
    confirmedAtIso: '2026-11-28T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-02',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-harpreet-singh',
    amount: 7500,
    blessing: 'May your partnership grow stronger every day. Have a magical post-wedding escape!',
    village: 'Ahmedabad',
    occasion: 'Sangeet',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM02',
    transactionReference: 'UTRDEMO20270002',
    submittedAtIso: '2026-11-29T10:15:00.000Z',
    confirmedAtIso: '2026-11-29T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-03',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-lakshmi-iyer',
    amount: 6100,
    blessing: 'Heartfelt blessings for a luminous new chapter together in Vadodara.',
    village: 'Mumbai',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM03',
    transactionReference: 'UTRDEMO20270003',
    submittedAtIso: '2026-11-30T08:40:00.000Z',
    confirmedAtIso: '2026-11-30T10:20:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-04',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-nirmala-reddy',
    amount: 5100,
    blessing: 'Sending quiet blessings and prayers for health, harmony, and prosperity.',
    village: 'Hyderabad',
    occasion: 'Reception',
    isAnonymous: true,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM04',
    transactionReference: 'UTRDEMO20270004',
    submittedAtIso: '2026-12-01T11:05:00.000Z',
    confirmedAtIso: '2026-12-01T13:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-05',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-imran-qureshi',
    amount: 5100,
    blessing: 'शादी की ढेर सारी मुबारकबाद! अनन्या और करण, आप दोनों हमेशा मुस्कुराते रहें।',
    village: 'Mumbai',
    occasion: 'Sangeet',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM05',
    transactionReference: 'UTRDEMO20270005',
    submittedAtIso: '2026-12-02T14:20:00.000Z',
    confirmedAtIso: '2026-12-02T16:10:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-06',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-meera-nair',
    amount: 5000,
    blessing: 'Welcome to Kerala backwaters! Enjoy every sunset and cup of filter coffee together.',
    village: 'Surat',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM06',
    transactionReference: 'UTRDEMO20270006',
    submittedAtIso: '2026-12-03T09:50:00.000Z',
    confirmedAtIso: '2026-12-03T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-07-neha',
    fundId: 'demo-fund-honeymoon',
    guestId: DEMO_SAMPLE_GUEST_UID,
    amount: 5100,
    blessing: 'So happy for you both, Ananya & Karan! Wishing you a lifetime of laughter and travel.',
    village: 'Pune',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM07',
    transactionReference: 'UTRDEMO20270007',
    submittedAtIso: '2026-12-04T10:30:00.000Z',
    confirmedAtIso: '2026-12-04T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-08',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-prakash-mehta',
    amount: 5100,
    blessing: 'અનન્યા અને કરણને લગ્નની હાર્દિક શુભેચ્છાઓ અને અઢળક આશીર્વાદ.',
    village: 'Jamnagar',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM08',
    transactionReference: 'UTRDEMO20270008',
    submittedAtIso: '2026-12-05T07:45:00.000Z',
    confirmedAtIso: '2026-12-05T09:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-09',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-anjali-deshmukh',
    amount: 4100,
    blessing: 'नई शुरुआत के लिए मंगलमय आशीर्वाद और ढेर सारा स्नेह।',
    village: 'Nagpur',
    occasion: 'Mehendi',
    isAnonymous: true,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM09',
    transactionReference: 'UTRDEMO20270009',
    submittedAtIso: '2026-12-05T15:00:00.000Z',
    confirmedAtIso: '2026-12-05T17:10:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-10',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-vikram-solanki',
    amount: 3100,
    blessing: 'હળદરની રસમ અને સુખી દામ્પત્ય જીવન માટે હૃદયપૂર્વક શુભકામનાઓ!',
    village: 'Gandhinagar',
    occasion: 'Haldi',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM10',
    transactionReference: 'UTRDEMO20270010',
    submittedAtIso: '2026-12-06T09:00:00.000Z',
    confirmedAtIso: '2026-12-06T11:20:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-11',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-bhavna-amin',
    amount: 3100,
    blessing: 'બંને પરિવારને ખૂબ ખૂબ અભિનંદન અને આશીર્વાદ.',
    village: 'Nadiad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM11',
    transactionReference: 'UTRDEMO20270011',
    submittedAtIso: '2026-12-06T13:15:00.000Z',
    confirmedAtIso: '2026-12-06T15:40:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-12',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-rohit-kapoor',
    amount: 5100,
    blessing: 'Cheers to the brightest couple from our college batch! Celebrate big!',
    village: 'Delhi',
    occasion: 'Reception',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM12',
    transactionReference: 'UTRDEMO20270012',
    submittedAtIso: '2026-12-07T11:25:00.000Z',
    confirmedAtIso: '2026-12-07T14:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-13',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-sunita-khandelwal',
    amount: 3500,
    blessing: 'ईश्वर आप दोनों की जोड़ी सदा सलामत रखे और घर खुशियों से भरा रहे।',
    village: 'Udaipur',
    occasion: 'Wedding',
    isAnonymous: true,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM13',
    transactionReference: 'UTRDEMO20270013',
    submittedAtIso: '2026-12-08T08:10:00.000Z',
    confirmedAtIso: '2026-12-08T10:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hm-14',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-farida-merchant',
    amount: 3100,
    blessing: 'Warmest wishes from Surat for a peaceful, joyful home together.',
    village: 'Surat',
    occasion: 'Reception',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027HM14',
    transactionReference: 'UTRDEMO20270014',
    submittedAtIso: '2026-12-09T10:00:00.000Z',
    confirmedAtIso: '2026-12-09T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },

  // ---- Dream Purchase: Refrigerator + Group Gift 2 Verified UPI Payments (8 records = ₹24,000 / ₹38,000) ----
  {
    contributionId: 'demo-contrib-ref-01-neha',
    fundId: 'demo-fund-refrigerator',
    guestId: DEMO_SAMPLE_GUEST_UID,
    amount: 4000,
    blessing: 'Warm wishes for your new kitchen and Vadodara home — with love from Pune!',
    village: 'Pune',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027RF01',
    transactionReference: 'UTRDEMORF00001',
    submittedAtIso: '2026-12-07T10:00:00.000Z',
    confirmedAtIso: '2026-12-07T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-ref-02-sneha',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-sneha-choksi',
    amount: 4000,
    blessing: 'નવા ઘરના શુભારંભ માટે પ્રેમભરી શુભેચ્છાઓ અને આશીર્વાદ!',
    village: 'Vadodara',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027RF02',
    transactionReference: 'UTRDEMORF00002',
    submittedAtIso: '2026-12-07T12:00:00.000Z',
    confirmedAtIso: '2026-12-07T14:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-ref-03-prakash',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-prakash-mehta',
    amount: 4000,
    blessing: 'May your kitchen always be filled with delicious meals and laughter.',
    village: 'Jamnagar',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027RF03',
    transactionReference: 'UTRDEMORF00003',
    submittedAtIso: '2026-12-07T15:30:00.000Z',
    confirmedAtIso: '2026-12-07T17:15:00.000Z',
    recheckRequestedAtIso: null,
  },

  // Group Gift Scenario 2: Premium Dinner Set (₹12,000 Fully Funded & Verified UPI — 5 Family Members)
  {
    contributionId: 'demo-contrib-gg2-suresh',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-sureshbhai-shah',
    amount: 3000,
    blessing: 'Premium Dinner Set family group gift share from Ahmedabad — with warm blessings!',
    village: 'Ahmedabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: 'demo-gg-dinner-set',
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027GG201',
    transactionReference: 'UTRDEMOGG20001',
    submittedAtIso: '2026-12-08T10:00:00.000Z',
    confirmedAtIso: '2026-12-08T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-gg2-nirmala',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-nirmala-reddy',
    amount: 2000,
    blessing: 'Premium Dinner Set family group gift share from Hyderabad — wishing you joy at every meal!',
    village: 'Hyderabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: 'demo-gg-dinner-set',
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027GG202',
    transactionReference: 'UTRDEMOGG20002',
    submittedAtIso: '2026-12-08T10:20:00.000Z',
    confirmedAtIso: '2026-12-08T11:45:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-gg2-lakshmi',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-lakshmi-iyer',
    amount: 2500,
    blessing: 'Premium Dinner Set family group gift share from Mumbai — blessings for your new home!',
    village: 'Mumbai',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: 'demo-gg-dinner-set',
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027GG203',
    transactionReference: 'UTRDEMOGG20003',
    submittedAtIso: '2026-12-08T10:40:00.000Z',
    confirmedAtIso: '2026-12-08T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-gg2-meera',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-meera-nair',
    amount: 2500,
    blessing: 'Premium Dinner Set family group gift share from Surat — happy hosting ahead!',
    village: 'Surat',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: 'demo-gg-dinner-set',
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027GG204',
    transactionReference: 'UTRDEMOGG20004',
    submittedAtIso: '2026-12-08T11:00:00.000Z',
    confirmedAtIso: '2026-12-08T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-gg2-jignesh',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-jignesh-parmar',
    amount: 2000,
    blessing: 'Premium Dinner Set family group gift share from Anand — શુભેચ્છાઓ!',
    village: 'Anand',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: 'demo-gg-dinner-set',
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2027GG205',
    transactionReference: 'UTRDEMOGG20005',
    submittedAtIso: '2026-12-08T11:20:00.000Z',
    confirmedAtIso: '2026-12-08T12:30:00.000Z',
    recheckRequestedAtIso: null,
  },

  // ==========================================================================
  // Historical Family Chandlo Records (2019–2025) — 39 Confirmed Records
  // Stored in the existing contributions collection under demo-fund-chandlo-history
  // Covers all 12 fictional family members + 1 incomplete record (Kiran Patel)
  // ==========================================================================

  // 1. Rameshbhai Patel – Anand (4 records: 2019, 2022, 2023, 2024; ₹1,100–₹2,100)
  // Scenarios 1 & 2: High confidence & English/Gujarati/Hindi variations
  {
    contributionId: 'demo-contrib-hist-ramesh-2019',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rameshbhai-anand',
    amount: 1100,
    blessing: 'Desai Family Housewarming (2019) · નવા ઘર માટે હાર્દિક શુભેચ્છાઓ — રમેશભાઈ પટેલ (આણંદ)',
    village: 'Anand',
    occasion: 'Housewarming',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2019RP01',
    transactionReference: 'UTRDEMO20190101',
    submittedAtIso: '2019-11-18T09:00:00.000Z',
    confirmedAtIso: '2019-11-18T10:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-ramesh-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rameshbhai-anand',
    amount: 1100,
    blessing: "Desai Family Celebration (2022) · Heartfelt blessings for your sister's wedding — Ramesh Bhai Patel, Anand",
    village: 'Anand',
    occasion: "Sister's wedding",
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022RP02',
    transactionReference: 'UTRDEMO20220214',
    submittedAtIso: '2022-02-14T11:30:00.000Z',
    confirmedAtIso: '2022-02-14T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-ramesh-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rameshbhai-anand',
    amount: 1501,
    blessing: 'Desai–Joshi Family Milestone (2023) · સીમંત પ્રસંગે અંતરથી આશીર્વાદ — રમેશભાઈ પટેલ (આણંદ)',
    village: 'Anand',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023RP03',
    transactionReference: 'UTRDEMO20230610',
    submittedAtIso: '2023-06-10T10:00:00.000Z',
    confirmedAtIso: '2023-06-10T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-ramesh-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rameshbhai-anand',
    amount: 2100,
    blessing: 'Desai Family Engagement (2024) · सगाई की ढेर सारी शुभकामनाएँ और आशीर्वाद — रमेशभाई पटेल (आणंद)',
    village: 'Anand',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024RP04',
    transactionReference: 'UTRDEMO20241208',
    submittedAtIso: '2024-12-08T10:15:00.000Z',
    confirmedAtIso: '2024-12-08T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 2. Ramesh Patel – Surat (3 records: 2020, 2022, 2025)
  // Scenario 3: Duplicate family name disambiguation (Anand vs Surat)
  {
    contributionId: 'demo-contrib-hist-ramesh-surat-2020',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-ramesh-surat',
    amount: 2100,
    blessing: 'Joshi Family Wedding (2020) · સુરત પરિવાર તરફથી લગ્નની શુભેચ્છાઓ — રમેશ પટેલ',
    village: 'Surat',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2020RS01',
    transactionReference: 'UTRDEMO20200222',
    submittedAtIso: '2020-02-22T09:30:00.000Z',
    confirmedAtIso: '2020-02-22T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-ramesh-surat-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-ramesh-surat',
    amount: 2500,
    blessing: 'Desai Silver Anniversary (2022) · Warmest blessings from Surat — Ramesh Patel',
    village: 'Surat',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022RS02',
    transactionReference: 'UTRDEMO20220520',
    submittedAtIso: '2022-05-20T09:30:00.000Z',
    confirmedAtIso: '2022-05-20T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-ramesh-surat-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-ramesh-surat',
    amount: 3100,
    blessing: 'Ananya & Karan Roka (2025) · Warmest congratulations from Surat for your family celebration.',
    village: 'Surat',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025RS03',
    transactionReference: 'UTRDEMO20250119',
    submittedAtIso: '2025-01-19T10:45:00.000Z',
    confirmedAtIso: '2025-01-19T12:10:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 3. Sureshbhai Shah – Ahmedabad (3 records: 2019, 2022, 2024)
  // Scenario 4: Medium-confidence fuzzy spelling match ("Suresh Shaha")
  {
    contributionId: 'demo-contrib-hist-suresh-2019',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-sureshbhai-shah',
    amount: 2100,
    blessing: 'Desai Cousin Wedding (2019) · અમદાવાદ પરિવાર તરફથી શુભેચ્છાઓ — સુરેશભાઈ શાહ',
    village: 'Ahmedabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2019SS01',
    transactionReference: 'UTRDEMO20191012',
    submittedAtIso: '2019-10-12T10:00:00.000Z',
    confirmedAtIso: '2019-10-12T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-suresh-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-sureshbhai-shah',
    amount: 1500,
    blessing: 'Desai Family Baby Shower (2022) · Blessings for the little one from Ahmedabad.',
    village: 'Ahmedabad',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022SS02',
    transactionReference: 'UTRDEMO20220818',
    submittedAtIso: '2022-08-18T11:00:00.000Z',
    confirmedAtIso: '2022-08-18T12:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-suresh-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-sureshbhai-shah',
    amount: 2500,
    blessing: 'Desai–Joshi Engagement (2024) · Many blessings to the families on this happy milestone.',
    village: 'Ahmedabad',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024SS03',
    transactionReference: 'UTRDEMO20241105',
    submittedAtIso: '2024-11-05T12:20:00.000Z',
    confirmedAtIso: '2024-11-05T14:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 4. Kavita Sharma – Vadodara (4 records: 2019, 2021, 2023, 2025)
  {
    contributionId: 'demo-contrib-hist-kavita-2019',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-kavita-sharma',
    amount: 5100,
    blessing: 'Desai Family Wedding (2019) · Warm cousin blessings from Vadodara — Kavita Sharma.',
    village: 'Vadodara',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2019KS01',
    transactionReference: 'UTRDEMO20191201',
    submittedAtIso: '2019-12-01T10:00:00.000Z',
    confirmedAtIso: '2019-12-01T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-kavita-2021',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-kavita-sharma',
    amount: 3100,
    blessing: 'Desai Family Baby Shower (2021) · Joyful wishes and blessings for the family.',
    village: 'Vadodara',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2021KS02',
    transactionReference: 'UTRDEMO20210412',
    submittedAtIso: '2021-04-12T10:30:00.000Z',
    confirmedAtIso: '2021-04-12T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-kavita-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-kavita-sharma',
    amount: 5000,
    blessing: 'Desai Parents 25th Anniversary (2023) · Celebrating 25 wonderful years together!',
    village: 'Vadodara',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023KS03',
    transactionReference: 'UTRDEMO20230905',
    submittedAtIso: '2023-09-05T11:00:00.000Z',
    confirmedAtIso: '2023-09-05T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-kavita-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-kavita-sharma',
    amount: 7500,
    blessing: 'Ananya & Karan Roka (2025) · So thrilled to welcome Karan to our Vadodara family!',
    village: 'Vadodara',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025KS04',
    transactionReference: 'UTRDEMO20250210',
    submittedAtIso: '2025-02-10T09:45:00.000Z',
    confirmedAtIso: '2025-02-10T11:15:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 5. Mehul Trivedi – Anand (3 records: 2020, 2022, 2024)
  {
    contributionId: 'demo-contrib-hist-mehul-2020',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-mehul-trivedi',
    amount: 1500,
    blessing: 'Desai Cousin Engagement (2020) · આણંદથી ખૂબ ખૂબ શુભેચ્છાઓ અને સ્નેહ — મેહુલ ત્રિવેદી.',
    village: 'Anand',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2020MT01',
    transactionReference: 'UTRDEMO20200815',
    submittedAtIso: '2020-08-15T09:15:00.000Z',
    confirmedAtIso: '2020-08-15T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-mehul-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-mehul-trivedi',
    amount: 2100,
    blessing: 'Desai Parents Anniversary (2022) · Happy anniversary to uncle and aunty from Anand!',
    village: 'Anand',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022MT02',
    transactionReference: 'UTRDEMO20221011',
    submittedAtIso: '2022-10-11T10:30:00.000Z',
    confirmedAtIso: '2022-10-11T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-mehul-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-mehul-trivedi',
    amount: 2500,
    blessing: 'Ananya & Karan Roka (2024) · Congratulations cousin! Excited for the wedding festivities in Vadodara.',
    village: 'Anand',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024MT03',
    transactionReference: 'UTRDEMO20240922',
    submittedAtIso: '2024-09-22T14:00:00.000Z',
    confirmedAtIso: '2024-09-22T16:15:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 6. Nirmala Reddy – Hyderabad (3 records: 2019, 2022, 2024)
  {
    contributionId: 'demo-contrib-hist-nirmala-2019',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-nirmala-reddy',
    amount: 5100,
    blessing: 'Joshi Family Wedding (2019) · Warm blessings from Hyderabad for a lifetime of harmony.',
    village: 'Hyderabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2019NR01',
    transactionReference: 'UTRDEMO20190714',
    submittedAtIso: '2019-07-14T10:00:00.000Z',
    confirmedAtIso: '2019-07-14T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-nirmala-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-nirmala-reddy',
    amount: 2500,
    blessing: 'Joshi Family Baby Shower (2022) · Abundant love and blessings from Hyderabad.',
    village: 'Hyderabad',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022NR02',
    transactionReference: 'UTRDEMO20220319',
    submittedAtIso: '2022-03-19T11:00:00.000Z',
    confirmedAtIso: '2022-03-19T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-nirmala-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-nirmala-reddy',
    amount: 5100,
    blessing: 'Ananya & Karan Engagement (2024) · Wishing both families joy and togetherness.',
    village: 'Hyderabad',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024NR03',
    transactionReference: 'UTRDEMO20241125',
    submittedAtIso: '2024-11-25T10:20:00.000Z',
    confirmedAtIso: '2024-11-25T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 7. Lakshmi Iyer – Mumbai (3 records: 2020, 2023, 2025)
  {
    contributionId: 'demo-contrib-hist-lakshmi-2020',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-lakshmi-iyer',
    amount: 5000,
    blessing: 'Joshi Family Wedding (2020) · Heartfelt wishes from Mumbai — Lakshmi Iyer.',
    village: 'Mumbai',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2020LI01',
    transactionReference: 'UTRDEMO20201109',
    submittedAtIso: '2020-11-09T09:00:00.000Z',
    confirmedAtIso: '2020-11-09T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-lakshmi-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-lakshmi-iyer',
    amount: 3100,
    blessing: 'Joshi Parents Anniversary (2023) · Warm greetings and continued blessings from Mumbai.',
    village: 'Mumbai',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023LI02',
    transactionReference: 'UTRDEMO20230516',
    submittedAtIso: '2023-05-16T10:40:00.000Z',
    confirmedAtIso: '2023-05-16T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-lakshmi-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-lakshmi-iyer',
    amount: 6100,
    blessing: 'Ananya & Karan Roka (2025) · Delighted to celebrate this auspicious milestone with you!',
    village: 'Mumbai',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025LI03',
    transactionReference: 'UTRDEMO20250304',
    submittedAtIso: '2025-03-04T11:30:00.000Z',
    confirmedAtIso: '2025-03-04T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 8. Harpreet Singh – Ahmedabad (3 records: 2020, 2022, 2024)
  {
    contributionId: 'demo-contrib-hist-harpreet-2020',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-harpreet-singh',
    amount: 5100,
    blessing: 'Joshi Family Wedding (2020) · Hearty congratulations from Ahmedabad — Harpreet Singh.',
    village: 'Ahmedabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2020HS01',
    transactionReference: 'UTRDEMO20201214',
    submittedAtIso: '2020-12-14T09:30:00.000Z',
    confirmedAtIso: '2020-12-14T11:15:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-harpreet-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-harpreet-singh',
    amount: 3500,
    blessing: 'Joshi Brother Engagement (2022) · Best wishes for a joyous journey ahead.',
    village: 'Ahmedabad',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022HS02',
    transactionReference: 'UTRDEMO20220928',
    submittedAtIso: '2022-09-28T12:00:00.000Z',
    confirmedAtIso: '2022-09-28T14:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-harpreet-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-harpreet-singh',
    amount: 7500,
    blessing: 'Desai–Joshi Family Anniversary (2024) · Wishing endless happiness and prosperity.',
    village: 'Ahmedabad',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024HS03',
    transactionReference: 'UTRDEMO20241010',
    submittedAtIso: '2024-10-10T10:15:00.000Z',
    confirmedAtIso: '2024-10-10T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 9. Meera Nair – Surat (3 records: 2021, 2023, 2025)
  {
    contributionId: 'demo-contrib-hist-meera-2021',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-meera-nair',
    amount: 3100,
    blessing: 'Desai Family Wedding (2021) · Warm wishes from Surat — Meera Nair.',
    village: 'Surat',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2021MN01',
    transactionReference: 'UTRDEMO20210220',
    submittedAtIso: '2021-02-20T10:00:00.000Z',
    confirmedAtIso: '2021-02-20T11:45:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-meera-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-meera-nair',
    amount: 2100,
    blessing: 'Desai Family Baby Shower (2023) · Sending blessings and joy from Surat.',
    village: 'Surat',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023MN02',
    transactionReference: 'UTRDEMO20230722',
    submittedAtIso: '2023-07-22T09:30:00.000Z',
    confirmedAtIso: '2023-07-22T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-meera-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-meera-nair',
    amount: 5000,
    blessing: 'Ananya & Karan Engagement (2025) · So happy to celebrate with your family!',
    village: 'Surat',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025MN03',
    transactionReference: 'UTRDEMO20250112',
    submittedAtIso: '2025-01-12T11:15:00.000Z',
    confirmedAtIso: '2025-01-12T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 10. Jignesh Parmar – Anand (3 records: 2019, 2022, 2024)
  {
    contributionId: 'demo-contrib-hist-jignesh-2019',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-jignesh-parmar',
    amount: 501,
    blessing: 'Desai Family Engagement (2019) · આણંદથી પ્રેમભરી શુભેચ્છાઓ — જીગ્નેશ પરમાર.',
    village: 'Anand',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2019JP01',
    transactionReference: 'UTRDEMO20190903',
    submittedAtIso: '2019-09-03T10:00:00.000Z',
    confirmedAtIso: '2019-09-03T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-jignesh-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-jignesh-parmar',
    amount: 1100,
    blessing: 'Desai Cousin Wedding (2022) · Best wishes from Anand — Jignesh Parmar.',
    village: 'Anand',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022JP02',
    transactionReference: 'UTRDEMO20221114',
    submittedAtIso: '2022-11-14T11:00:00.000Z',
    confirmedAtIso: '2022-11-14T12:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-jignesh-2024',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-jignesh-parmar',
    amount: 1500,
    blessing: 'Desai Family Baby Shower (2024) · Blessings and warm wishes from Anand.',
    village: 'Anand',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2024JP03',
    transactionReference: 'UTRDEMO20240519',
    submittedAtIso: '2024-05-19T10:30:00.000Z',
    confirmedAtIso: '2024-05-19T12:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 11. Rahul Verma – Vadodara (3 records: 2021, 2023, 2025)
  {
    contributionId: 'demo-contrib-hist-rahul-2021',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rahul-verma',
    amount: 2100,
    blessing: 'Karan Sister Engagement (2021) · Cheers from Vadodara — Rahul Verma.',
    village: 'Vadodara',
    occasion: 'Engagement',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2021RV01',
    transactionReference: 'UTRDEMO20211005',
    submittedAtIso: '2021-10-05T11:00:00.000Z',
    confirmedAtIso: '2021-10-05T12:30:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-rahul-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rahul-verma',
    amount: 5100,
    blessing: 'Joshi Family Wedding (2023) · Congratulations to the whole family from Vadodara!',
    village: 'Vadodara',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023RV02',
    transactionReference: 'UTRDEMO20230218',
    submittedAtIso: '2023-02-18T12:00:00.000Z',
    confirmedAtIso: '2023-02-18T14:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-rahul-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-rahul-verma',
    amount: 3500,
    blessing: 'Ananya & Karan Roka (2025) · College friends forever — thrilled for your big day!',
    village: 'Vadodara',
    occasion: 'Roka',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025RV03',
    transactionReference: 'UTRDEMO20250411',
    submittedAtIso: '2025-04-11T10:00:00.000Z',
    confirmedAtIso: '2025-04-11T11:30:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 12. Pooja Bhatt – Ahmedabad (3 records: 2020, 2022, 2025)
  {
    contributionId: 'demo-contrib-hist-pooja-2020',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-pooja-bhatt',
    amount: 1100,
    blessing: 'Desai Family Baby Shower (2020) · Warm wishes from Ahmedabad — Pooja Bhatt.',
    village: 'Ahmedabad',
    occasion: 'Baby shower',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2020PB01',
    transactionReference: 'UTRDEMO20200607',
    submittedAtIso: '2020-06-07T09:30:00.000Z',
    confirmedAtIso: '2020-06-07T11:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-pooja-2022',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-pooja-bhatt',
    amount: 2500,
    blessing: 'Desai Family Wedding (2022) · शादी की ढेर सारी शुभकामनाएँ — पूजा भट्ट (अहमदाबाद)',
    village: 'Ahmedabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2022PB02',
    transactionReference: 'UTRDEMO20221203',
    submittedAtIso: '2022-12-03T11:15:00.000Z',
    confirmedAtIso: '2022-12-03T13:00:00.000Z',
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-hist-pooja-2025',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-pooja-bhatt',
    amount: 3100,
    blessing: 'Desai Parents Anniversary (2025) · Heartfelt wishes from Ahmedabad!',
    village: 'Ahmedabad',
    occasion: 'Anniversary',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2025PB03',
    transactionReference: 'UTRDEMO20250508',
    submittedAtIso: '2025-05-08T10:45:00.000Z',
    confirmedAtIso: '2025-05-08T12:15:00.000Z',
    recheckRequestedAtIso: null,
  },

  // 13. Kiran Patel — Scenario 6: Only ONE incomplete historical record (missing city & occasion)
  {
    contributionId: 'demo-contrib-hist-kiran-2023',
    fundId: 'demo-fund-chandlo-history',
    guestId: 'demo-guest-kiran-patel',
    amount: 501,
    blessing: 'Legacy Chandlo notebook entry (2023) — city and occasion details were not recorded.',
    village: '',
    occasion: 'Unspecified',
    isAnonymous: false,
    groupGiftId: null,
    status: 'RECEIVED_WITH_LOVE',
    paymentReference: 'WWDEMO2023KP01',
    transactionReference: 'UTRDEMO20230109',
    submittedAtIso: '2023-01-09T09:00:00.000Z',
    confirmedAtIso: '2023-01-09T10:00:00.000Z',
    recheckRequestedAtIso: null,
  },

  // ---- Awaiting Payment Check Contributions (4 records — NEVER counted in confirmed totals!) ----
  {
    contributionId: 'demo-contrib-await-01',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-jignesh-parmar',
    amount: 501,
    blessing: 'નાની ભેટ, મોટા આશીર્વાદ! શુભ લગ્ન જીવનની શુભેચ્છા.',
    village: 'Anand',
    occasion: 'Haldi',
    isAnonymous: false,
    groupGiftId: null,
    status: 'AWAITING_PAYMENT_CHECK',
    paymentReference: 'WWDEMO2027AW01',
    transactionReference: 'UTRDEMOAW00001',
    submittedAtIso: '2026-12-10T09:10:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-await-02',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-nikhil-gokhale',
    amount: 2100,
    blessing: 'Wishing you a joyful journey together — sent privately with warm regards.',
    village: 'Nashik',
    occasion: 'Sangeet',
    isAnonymous: true,
    groupGiftId: null,
    status: 'AWAITING_PAYMENT_CHECK',
    paymentReference: 'WWDEMO2027AW02',
    transactionReference: 'UTRDEMOAW00002',
    submittedAtIso: '2026-12-10T11:45:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-await-04',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-sneha-choksi',
    amount: 2501,
    blessing: 'નવા ઘર માટે પ્રેમભરી શુભેચ્છાઓ અને આશીર્વાદ!',
    village: 'Vadodara',
    occasion: 'Mehendi',
    isAnonymous: false,
    groupGiftId: null,
    status: 'AWAITING_PAYMENT_CHECK',
    paymentReference: 'WWDEMO2027AW04',
    transactionReference: 'UTRDEMOAW00004',
    submittedAtIso: '2026-12-11T08:30:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: null,
  },
  {
    contributionId: 'demo-contrib-await-05-neha',
    fundId: 'demo-fund-honeymoon',
    guestId: DEMO_SAMPLE_GUEST_UID,
    amount: 1100,
    blessing: 'Sangeet night Shagun blessing — dance your hearts out!',
    village: 'Pune',
    occasion: 'Sangeet',
    isAnonymous: false,
    groupGiftId: null,
    status: 'AWAITING_PAYMENT_CHECK',
    paymentReference: 'WWDEMO2027AW05',
    transactionReference: 'UTRDEMOAW00005',
    submittedAtIso: '2026-12-11T16:15:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: null,
  },

  // ---- Please Recheck Contributions (2 records — NEVER counted in confirmed totals!) ----
  {
    contributionId: 'demo-contrib-recheck-01',
    fundId: 'demo-fund-honeymoon',
    guestId: 'demo-guest-dhruv-mistry',
    amount: 1501,
    blessing: 'Warm wishes for your reception and honeymoon!',
    village: 'Navsari',
    occasion: 'Reception',
    isAnonymous: false,
    groupGiftId: null,
    status: 'PLEASE_RECHECK',
    paymentReference: 'WWDEMO2027RC01',
    transactionReference: 'UTRDEMORC99001',
    submittedAtIso: '2026-12-09T18:00:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: '2026-12-10T09:00:00.000Z',
  },
  {
    contributionId: 'demo-contrib-recheck-02',
    fundId: 'demo-fund-refrigerator',
    guestId: 'demo-guest-pooja-bhatt',
    amount: 2001,
    blessing: 'शादी की हार्दिक शुभकामनाएँ! नया घर खुशियों से रोशन रहे।',
    village: 'Ahmedabad',
    occasion: 'Wedding',
    isAnonymous: false,
    groupGiftId: null,
    status: 'PLEASE_RECHECK',
    paymentReference: 'WWDEMO2027RC02',
    transactionReference: 'UTRDEMORC99002',
    submittedAtIso: '2026-12-09T19:30:00.000Z',
    confirmedAtIso: null,
    recheckRequestedAtIso: '2026-12-10T09:20:00.000Z',
  },
];

// ============================================================================
// Group Gift Seed Definitions (3 Exact Interconnected Scenarios)
// ============================================================================

interface SeedGroupGiftParticipantDef {
  userId: string;
  displayName: string;
  role: 'organizer' | 'participant';
  invitationStatus: GroupGiftInvitationStatus;
  interestStatus: GroupGiftInterestStatus;
  proposedContribution: number | null;
  committedContribution: number | null;
  approvalStatus: GroupGiftApprovalStatus;
  paymentStatus: GroupGiftPaymentStatus;
  linkedContributionId: string | null;
  joinedAtIso: string;
}

interface SeedGroupGiftDef {
  groupGiftId: string;
  giftName: string;
  description: string;
  targetAmount: number;
  productUrl: string;
  occasion: string;
  groupName: string;
  proposalMessage: string;
  deadline: string;
  organizerId: string;
  organizerName: string;
  inviteToken: string;
  linkedFundId: string;
  approvalPolicy: GroupGiftApprovalPolicy;
  status: GroupGiftStatus;
  invitedEmailsOrNames: string[];
  lastWithdrawalAlert: string | null;
  createdAtIso: string;
  participants: SeedGroupGiftParticipantDef[];
}

const DEMO_GROUP_GIFTS: SeedGroupGiftDef[] = [
  // Scenario 1: Active Group Gift with Funding Gap — Smart Television (₹40,000)
  // Electronics · College Friends · Organizer: Rahul Verma
  // 5 active participants: Rahul ₹10,000 Approved, Mehul ₹8,000 Approved,
  // Pooja ₹5,000 Awaiting approval, Dhruv Undecided/Interested, Sneha ₹7,000 Approved
  // -> Total proposed ₹30,000, Remaining gap ₹10,000, Verified payments ₹0.
  // Neha Kulkarni is included with invitationStatus: 'INVITED' (zero impact on active totals)
  // so judges exploring as sample guest Neha can also inspect & respond to a live invitation.
  {
    groupGiftId: 'demo-gg-television',
    giftName: 'Smart Television',
    description: 'Electronics · 55-inch 4K Smart QLED Television pooled voluntarily by the College Friends batch for Ananya & Karan.',
    targetAmount: 40000,
    productUrl: '',
    occasion: 'Wedding',
    groupName: 'College Friends',
    proposalMessage: 'Hey everyone! Let us pool together voluntarily for a Smart Television for Ananya & Karan. Zero pressure on amounts — share whatever feels comfortable.',
    deadline: '2027-02-05',
    organizerId: 'demo-guest-rahul-verma',
    organizerName: 'Rahul Verma',
    inviteToken: 'demo-invite-tv-college-friends-2027',
    linkedFundId: 'demo-fund-refrigerator',
    approvalPolicy: 'ALL_COMMITTED',
    status: 'OPEN',
    invitedEmailsOrNames: ['Mehul Trivedi', 'Pooja Bhatt', 'Dhruv Mistry', 'Sneha Choksi', DEMO_SAMPLE_GUEST_NAME],
    lastWithdrawalAlert: null,
    createdAtIso: '2026-12-01T10:00:00.000Z',
    participants: [
      {
        userId: 'demo-guest-rahul-verma',
        displayName: 'Rahul Verma',
        role: 'organizer',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 10000,
        committedContribution: 10000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-01T10:00:00.000Z',
      },
      {
        userId: 'demo-guest-mehul-trivedi',
        displayName: 'Mehul Trivedi',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 8000,
        committedContribution: 8000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-02T09:15:00.000Z',
      },
      {
        userId: 'demo-guest-pooja-bhatt',
        displayName: 'Pooja Bhatt',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 5000,
        committedContribution: 5000,
        approvalStatus: 'PENDING',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-02T14:20:00.000Z',
      },
      {
        userId: 'demo-guest-dhruv-mistry',
        displayName: 'Dhruv Mistry',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: null,
        committedContribution: null,
        approvalStatus: 'PENDING',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-03T11:40:00.000Z',
      },
      {
        userId: 'demo-guest-sneha-choksi',
        displayName: 'Sneha Choksi',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 7000,
        committedContribution: 7000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-04T16:10:00.000Z',
      },
      {
        userId: DEMO_SAMPLE_GUEST_UID,
        displayName: DEMO_SAMPLE_GUEST_NAME,
        role: 'participant',
        invitationStatus: 'INVITED',
        interestStatus: 'UNDECIDED',
        proposedContribution: null,
        committedContribution: null,
        approvalStatus: 'PENDING',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-05T10:00:00.000Z',
      },
    ],
  },

  // Scenario 2: Fully Funded and Ready Group Gift — Premium Dinner Set (₹12,000)
  // Home & Kitchen · Family Members · Organizer: Kavita Sharma
  // 5 participants totaling ₹12,000 — all approved, all verified RECEIVED_WITH_LOVE -> Ready to purchase!
  {
    groupGiftId: 'demo-gg-dinner-set',
    giftName: 'Premium Dinner Set',
    description: 'Home & Kitchen · 42-Piece Royal Bone China Dinner Set pooled by Family Members for festive hosting.',
    targetAmount: 12000,
    productUrl: '',
    occasion: 'Wedding',
    groupName: 'Family Members',
    proposalMessage: 'A timeless dinner set from the family! Everyone has explicitly approved and verified their manual UPI transfers.',
    deadline: '2027-01-25',
    organizerId: 'demo-guest-kavita-sharma',
    organizerName: 'Kavita Sharma',
    inviteToken: 'demo-invite-dinnerset-family-2027',
    linkedFundId: 'demo-fund-refrigerator',
    approvalPolicy: 'ALL_COMMITTED',
    status: 'FUNDED',
    invitedEmailsOrNames: ['Sureshbhai Shah', 'Nirmala Reddy', 'Lakshmi Iyer', 'Meera Nair', 'Jignesh Parmar'],
    lastWithdrawalAlert: null,
    createdAtIso: '2026-11-26T11:00:00.000Z',
    participants: [
      {
        userId: 'demo-guest-sureshbhai-shah',
        displayName: 'Sureshbhai Shah',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 3000,
        committedContribution: 3000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'RECEIVED_WITH_LOVE',
        linkedContributionId: 'demo-contrib-gg2-suresh',
        joinedAtIso: '2026-11-26T12:00:00.000Z',
      },
      {
        userId: 'demo-guest-nirmala-reddy',
        displayName: 'Nirmala Reddy',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 2000,
        committedContribution: 2000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'RECEIVED_WITH_LOVE',
        linkedContributionId: 'demo-contrib-gg2-nirmala',
        joinedAtIso: '2026-11-26T14:30:00.000Z',
      },
      {
        userId: 'demo-guest-lakshmi-iyer',
        displayName: 'Lakshmi Iyer',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 2500,
        committedContribution: 2500,
        approvalStatus: 'APPROVED',
        paymentStatus: 'RECEIVED_WITH_LOVE',
        linkedContributionId: 'demo-contrib-gg2-lakshmi',
        joinedAtIso: '2026-11-27T09:00:00.000Z',
      },
      {
        userId: 'demo-guest-meera-nair',
        displayName: 'Meera Nair',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 2500,
        committedContribution: 2500,
        approvalStatus: 'APPROVED',
        paymentStatus: 'RECEIVED_WITH_LOVE',
        linkedContributionId: 'demo-contrib-gg2-meera',
        joinedAtIso: '2026-11-27T10:30:00.000Z',
      },
      {
        userId: 'demo-guest-jignesh-parmar',
        displayName: 'Jignesh Parmar',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 2000,
        committedContribution: 2000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'RECEIVED_WITH_LOVE',
        linkedContributionId: 'demo-contrib-gg2-jignesh',
        joinedAtIso: '2026-11-27T11:45:00.000Z',
      },
    ],
  },

  // Scenario 3: Group Gift with Declined Participant — Digital Camera (₹25,000)
  // Electronics · Cousins Group · Organizer: Jignesh Parmar
  // Jignesh ₹8,000 Approved, Mehul ₹5,000 Approved, Rahul ₹4,000 Declined (excluded!),
  // Pooja ₹3,000 Interested, Dhruv ₹5,000 Awaiting response.
  // Active committed = ₹13,000 (gap ₹12,000); Active proposed = ₹16,000 (gap ₹9,000).
  {
    groupGiftId: 'demo-gg-camera',
    giftName: 'Digital Camera',
    description: 'Electronics · Compact Mirrorless Travel Digital Camera pooled by the Cousins Group to capture family memories.',
    targetAmount: 25000,
    productUrl: '',
    occasion: 'Reception',
    groupName: 'Cousins Group',
    proposalMessage: 'Let us surprise Ananya & Karan with a travel Digital Camera for their honeymoon and family milestones!',
    deadline: '2027-02-08',
    organizerId: 'demo-guest-jignesh-parmar',
    organizerName: 'Jignesh Parmar',
    inviteToken: 'demo-invite-camera-cousins-2027',
    linkedFundId: 'demo-fund-refrigerator',
    approvalPolicy: 'ALL_COMMITTED',
    status: 'OPEN',
    invitedEmailsOrNames: ['Mehul Trivedi', 'Rahul Verma', 'Pooja Bhatt', 'Dhruv Mistry'],
    lastWithdrawalAlert:
      'Rahul Verma declined participation (previous ₹4,000 estimate excluded). Remaining funding gap was recalculated automatically without redistributing shares to other participants.',
    createdAtIso: '2026-12-03T09:00:00.000Z',
    participants: [
      {
        userId: 'demo-guest-jignesh-parmar',
        displayName: 'Jignesh Parmar',
        role: 'organizer',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 8000,
        committedContribution: 8000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-03T09:00:00.000Z',
      },
      {
        userId: 'demo-guest-mehul-trivedi',
        displayName: 'Mehul Trivedi',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 5000,
        committedContribution: 5000,
        approvalStatus: 'APPROVED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-04T11:20:00.000Z',
      },
      {
        userId: 'demo-guest-rahul-verma',
        displayName: 'Rahul Verma',
        role: 'participant',
        invitationStatus: 'DECLINED',
        interestStatus: 'NOT_INTERESTED',
        proposedContribution: 4000,
        committedContribution: null,
        approvalStatus: 'DECLINED',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-04T15:00:00.000Z',
      },
      {
        userId: 'demo-guest-pooja-bhatt',
        displayName: 'Pooja Bhatt',
        role: 'participant',
        invitationStatus: 'ACCEPTED',
        interestStatus: 'INTERESTED',
        proposedContribution: 3000,
        committedContribution: null,
        approvalStatus: 'PENDING',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-05T10:15:00.000Z',
      },
      {
        userId: 'demo-guest-dhruv-mistry',
        displayName: 'Dhruv Mistry',
        role: 'participant',
        invitationStatus: 'INVITED',
        interestStatus: 'UNDECIDED',
        proposedContribution: 5000,
        committedContribution: null,
        approvalStatus: 'PENDING',
        paymentStatus: 'NOT_STARTED',
        linkedContributionId: null,
        joinedAtIso: '2026-12-05T15:40:00.000Z',
      },
    ],
  },
];

// ============================================================================
// Safe Demo Cleanup (Strictly Scoped to WW-DEMO-2027)
// ============================================================================

async function clearDemoWeddingSubcollections(store: Phase2Store): Promise<void> {
  // Never operate on any wedding other than DEMO_WEDDING_ID
  const weddingRoot = `weddings/${DEMO_WEDDING_ID}`;

  const subcollections = [
    'guests',
    'gifts',
    'suggestions',
    'dreamFunds',
    'contributions',
    'familyRelationships',
    'familyInsights',
  ];

  for (const sub of subcollections) {
    const docs = await store.queryCollection(`${weddingRoot}/${sub}`);
    for (const d of docs) {
      await store.deleteDoc(`${weddingRoot}/${sub}/${d.id}`);
    }
  }

  // Delete group gifts and their nested participants & approvals subcollections
  const groupGiftDocs = await store.queryCollection(`${weddingRoot}/groupGifts`);
  for (const gg of groupGiftDocs) {
    const [participants, approvals] = await Promise.all([
      store.queryCollection(`${weddingRoot}/groupGifts/${gg.id}/participants`),
      store.queryCollection(`${weddingRoot}/groupGifts/${gg.id}/approvals`),
    ]);
    for (const p of participants) {
      await store.deleteDoc(`${weddingRoot}/groupGifts/${gg.id}/participants/${p.id}`);
    }
    for (const a of approvals) {
      await store.deleteDoc(`${weddingRoot}/groupGifts/${gg.id}/approvals/${a.id}`);
    }
    await store.deleteDoc(`${weddingRoot}/groupGifts/${gg.id}`);
  }

  // Delete top-level reservations belonging strictly to DEMO_WEDDING_ID
  const demoReservations = await store.queryCollection('reservations', [
    { field: 'weddingId', op: '==', value: DEMO_WEDDING_ID },
  ]);
  for (const r of demoReservations) {
    if (r.data.weddingId === DEMO_WEDDING_ID) {
      await store.deleteDoc(`reservations/${r.id}`);
    }
  }

  // Delete top-level groupGiftInvites belonging strictly to DEMO_WEDDING_ID
  const demoInvites = await store.queryCollection('groupGiftInvites', [
    { field: 'weddingId', op: '==', value: DEMO_WEDDING_ID },
  ]);
  for (const inv of demoInvites) {
    if (inv.data.weddingId === DEMO_WEDDING_ID) {
      await store.deleteDoc(`groupGiftInvites/${inv.id}`);
    }
  }
}

// ============================================================================
// Idempotent Demo Wedding Seeder
// ============================================================================

export async function seedDemoWedding(
  store: Phase2Store,
  options?: { forceReset?: boolean },
): Promise<DemoSeedSummary> {
  const existingWedding = await store.getDoc(`weddings/${DEMO_WEDDING_ID}`);

  // Safety guard: if an existing non-demo document somehow exists at this ID, never overwrite it
  if (existingWedding && existingWedding.isDemo !== true && existingWedding.createdBy !== DEMO_COUPLE_UID) {
    throw new Phase2Error(
      409,
      'NON_DEMO_WEDDING_GUARD',
      'Refusing to overwrite a non-demo wedding document.',
    );
  }

  if (
    !options?.forceReset &&
    existingWedding &&
    existingWedding.isDemo === true &&
    existingWedding.demoSeedVersion === DEMO_SEED_VERSION
  ) {
    const honeymoonConfirmed = DEMO_CONTRIBUTIONS.filter(
      (c) => c.fundId === 'demo-fund-honeymoon' && c.status === 'RECEIVED_WITH_LOVE',
    ).reduce((s, c) => s + c.amount, 0);
    const fridgeConfirmed = DEMO_CONTRIBUTIONS.filter(
      (c) => c.fundId === 'demo-fund-refrigerator' && c.status === 'RECEIVED_WITH_LOVE',
    ).reduce((s, c) => s + c.amount, 0);
    const historicalArchiveConfirmed = DEMO_CONTRIBUTIONS.filter(
      (c) => c.fundId === 'demo-fund-chandlo-history' && c.status === 'RECEIVED_WITH_LOVE',
    ).reduce((s, c) => s + c.amount, 0);

    return {
      weddingId: DEMO_WEDDING_ID,
      seeded: false,
      alreadySeeded: true,
      seedVersion: DEMO_SEED_VERSION,
      seededAt: new Date().toISOString(),
      counts: {
        guests: DEMO_GUESTS.length,
        gifts: DEMO_GIFTS.length,
        reservations: DEMO_GIFTS.filter((g) => Boolean(g.reservedByGuestId)).length,
        suggestions: 2,
        dreamFunds: 3,
        contributions: DEMO_CONTRIBUTIONS.length,
        historicalRecords: DEMO_CONTRIBUTIONS.filter((c) => c.fundId === 'demo-fund-chandlo-history').length,
        confirmedContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'RECEIVED_WITH_LOVE').length,
        awaitingContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'AWAITING_PAYMENT_CHECK').length,
        recheckContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'PLEASE_RECHECK').length,
        familyRelationships: 13,
        groupGifts: DEMO_GROUP_GIFTS.length,
        groupGiftParticipants: DEMO_GROUP_GIFTS.reduce((s, g) => s + g.participants.length, 0),
        honeymoonConfirmedInr: roundInr(honeymoonConfirmed),
        honeymoonProgressPercent: Math.round((honeymoonConfirmed / 100000) * 100),
        refrigeratorConfirmedInr: roundInr(fridgeConfirmed),
        historicalArchiveConfirmedInr: roundInr(historicalArchiveConfirmed),
      },
    };
  }

  // Clean existing demo subcollections before deterministic re-seed so reset removes judge test edits too
  if (existingWedding) {
    await clearDemoWeddingSubcollections(store);
  }

  const createdTs = makeTimestamp('2026-11-01T08:00:00.000Z');
  const updatedTs = makeTimestamp('2026-12-11T18:00:00.000Z');

  // 1. Seed Demo Couple User Profile (/users/demo-couple-ww-demo-2027)
  await store.setDoc(`users/${DEMO_COUPLE_UID}`, {
    uid: DEMO_COUPLE_UID,
    displayName: 'Ananya Desai & Karan Joshi',
    email: 'demo.couple@wedwish.demo',
    photoURL: '',
    weddingIds: [DEMO_WEDDING_ID],
    role: 'couple',
    isDemo: true,
    createdAt: createdTs,
    updatedAt: updatedTs,
  });

  // 2. Seed Demo Wedding Document (/weddings/WW-DEMO-2027)
  await store.setDoc(`weddings/${DEMO_WEDDING_ID}`, {
    weddingId: DEMO_WEDDING_ID,
    partner1Name: 'Ananya Desai',
    partner2Name: 'Karan Joshi',
    weddingDate: '2027-02-14',
    location: 'Vadodara',
    ceremonies: [...DEMO_CEREMONIES],
    invitationCode: DEMO_INVITATION_CODE,
    upiId: 'demo.couple@upi',
    receivingName: 'Ananya Desai & Karan Joshi',
    createdBy: DEMO_COUPLE_UID,
    partnerUid: DEMO_PARTNER_UID,
    memberIds: [DEMO_COUPLE_UID, DEMO_PARTNER_UID],
    partner1DisplayName: 'Ananya Desai',
    partner2DisplayName: 'Karan Joshi',
    settings: {
      hideReservedGifts: false,
    },
    privacySettings: {
      hideIndividualAmounts: true,
      hideContributorIdentities: true,
      disableRankings: true,
      anonymousGiftingEnabled: true,
      collectiveProgressEnabled: true,
      guestsViewOwnOnly: true,
      updatedAt: '2026-12-11T18:00:00.000Z',
    },
    presetThankYouMessages: [...PRESET_THANK_YOU_MESSAGES],
    isDemo: true,
    demoSeedVersion: DEMO_SEED_VERSION,
    status: 'active',
    createdAt: createdTs,
    updatedAt: updatedTs,
  });

  // 3. Seed Wedding Directory Lookup Entries (by Wedding ID and by Invitation Code)
  const directoryPayload = {
    weddingId: DEMO_WEDDING_ID,
    invitationCode: DEMO_INVITATION_CODE,
    partner1Name: 'Ananya Desai',
    partner2Name: 'Karan Joshi',
    weddingDate: '2027-02-14',
    location: 'Vadodara',
    createdBy: DEMO_COUPLE_UID,
    isDemo: true,
    status: 'active',
    createdAt: createdTs,
  };
  await Promise.all([
    store.setDoc(`weddingDirectory/${DEMO_WEDDING_ID}`, {
      ...directoryPayload,
      lookupKey: DEMO_WEDDING_ID,
    }),
    store.setDoc(`weddingDirectory/${DEMO_INVITATION_CODE}`, {
      ...directoryPayload,
      lookupKey: DEMO_INVITATION_CODE,
    }),
  ]);

  // 4. Seed 25 Fictional Guests
  await Promise.all(
    DEMO_GUESTS.map((guest) =>
      store.setDoc(`weddings/${DEMO_WEDDING_ID}/guests/${guest.guestId}`, {
        guestId: guest.guestId,
        weddingId: DEMO_WEDDING_ID,
        guestName: guest.guestName,
        anonymousUid: guest.guestId,
        relationshipLabel: guest.relationshipLabel,
        village: guest.village,
        isDemo: true,
        joinedAt: makeTimestamp(guest.joinedAtIso),
      }),
    ),
  );

  // 5. Seed 12 Wishlist Gifts & Physical Gift Reservations (Zero Obsolete Approval Fields)
  let reservationCount = 0;
  for (let idx = 0; idx < DEMO_GIFTS.length; idx += 1) {
    const gift = DEMO_GIFTS[idx];
    const giftCreatedTs = makeTimestamp(`2026-11-${String(2 + idx).padStart(2, '0')}T10:00:00.000Z`);

    await store.setDoc(`weddings/${DEMO_WEDDING_ID}/gifts/${gift.giftId}`, {
      giftId: gift.giftId,
      weddingId: DEMO_WEDDING_ID,
      title: gift.title,
      description: gift.description,
      category: gift.category,
      estimatedPrice: gift.estimatedPrice,
      imageUrl: '',
      productUrl: '',
      priority: gift.priority,
      visibility: 'PUBLIC',
      status: gift.status,
      ceremony: gift.ceremony,
      isDemo: true,
      createdAt: giftCreatedTs,
      updatedAt: updatedTs,
    });

    if (gift.reservedByGuestId && gift.reservationStatus) {
      reservationCount += 1;
      const reservationId = `demo-res-${String(reservationCount).padStart(2, '0')}`;
      const reservedAtTs = makeTimestamp(`2026-11-${String(20 + reservationCount).padStart(2, '0')}T11:30:00.000Z`);
      const receivedAtTs =
        gift.reservationStatus === 'RECEIVED'
          ? makeTimestamp(`2026-12-0${Math.min(9, reservationCount)}T15:00:00.000Z`)
          : null;

      await store.setDoc(`reservations/${reservationId}`, {
        reservationId,
        weddingId: DEMO_WEDDING_ID,
        giftId: gift.giftId,
        guestId: gift.reservedByGuestId,
        status: gift.reservationStatus,
        reservedAt: reservedAtTs,
        receivedAt: receivedAtTs,
        cancelledAt: null,
        thankYouMessage: gift.thankYouMessage ?? null,
        thankYouSentAt: gift.thankYouMessage ? receivedAtTs : null,
        aiConflictLevel: 'none',
        aiMatchingGift: null,
        aiWarningAccepted: false,
        aiCheckedAt: reservedAtTs,
        isDemo: true,
      });
    }
  }

  // 6. Seed 2 Realistic Guest Gift Suggestions (Immediate Acceptance — "Planned with love" & "Received")
  await Promise.all([
    store.setDoc(`weddings/${DEMO_WEDDING_ID}/suggestions/demo-sugg-01`, {
      suggestionId: 'demo-sugg-01',
      weddingId: DEMO_WEDDING_ID,
      giftName: 'Handcrafted Silver Ganesh-Lakshmi Idols',
      category: 'Decor',
      estimatedPrice: 9500,
      description: 'Traditional silver puja idols for your new home temple — planned for the Wedding ceremony.',
      productUrl: '',
      suggestedBy: 'demo-guest-nirmala-reddy',
      status: 'PLANNED_WITH_LOVE',
      createdAt: makeTimestamp('2026-12-02T10:30:00.000Z'),
      updatedAt: makeTimestamp('2026-12-02T10:30:00.000Z'),
      receivedAt: null,
      cancelledAt: null,
      thankYouMessage: null,
      thankYouSentAt: null,
      aiConflictLevel: 'none',
      aiMatchingGift: null,
      aiWarningAccepted: false,
      aiCheckedAt: makeTimestamp('2026-12-02T10:29:00.000Z'),
      isDemo: true,
    }),
    store.setDoc(`weddings/${DEMO_WEDDING_ID}/suggestions/demo-sugg-02`, {
      suggestionId: 'demo-sugg-02',
      weddingId: DEMO_WEDDING_ID,
      giftName: 'Phulkari Embroidered Wedding Shawl Set',
      category: 'Personal Care',
      estimatedPrice: 6200,
      description: 'Handmade Patiala Phulkari stole pair gifted during the Sangeet evening.',
      productUrl: '',
      suggestedBy: 'demo-guest-harpreet-singh',
      status: 'RECEIVED',
      createdAt: makeTimestamp('2026-11-28T16:00:00.000Z'),
      updatedAt: makeTimestamp('2026-12-06T12:00:00.000Z'),
      receivedAt: makeTimestamp('2026-12-06T12:00:00.000Z'),
      cancelledAt: null,
      thankYouMessage: PRESET_THANK_YOU_MESSAGES[2],
      thankYouSentAt: makeTimestamp('2026-12-06T12:30:00.000Z'),
      aiConflictLevel: 'none',
      aiMatchingGift: null,
      aiWarningAccepted: false,
      aiCheckedAt: makeTimestamp('2026-11-28T15:59:00.000Z'),
      isDemo: true,
    }),
  ]);

  // 7. Compute Dream Fund Confirmed Aggregates Strictly from Confirmed ("RECEIVED_WITH_LOVE") Contributions
  const honeymoonConfirmedContribs = DEMO_CONTRIBUTIONS.filter(
    (c) => c.fundId === 'demo-fund-honeymoon' && c.status === 'RECEIVED_WITH_LOVE',
  );
  const honeymoonConfirmedTotal = roundInr(
    honeymoonConfirmedContribs.reduce((sum, c) => sum + c.amount, 0),
  );

  const refrigeratorConfirmedContribs = DEMO_CONTRIBUTIONS.filter(
    (c) => c.fundId === 'demo-fund-refrigerator' && c.status === 'RECEIVED_WITH_LOVE',
  );
  const refrigeratorConfirmedTotal = roundInr(
    refrigeratorConfirmedContribs.reduce((sum, c) => sum + c.amount, 0),
  );

  const historicalArchiveContribs = DEMO_CONTRIBUTIONS.filter(
    (c) => c.fundId === 'demo-fund-chandlo-history' && c.status === 'RECEIVED_WITH_LOVE',
  );
  const historicalArchiveConfirmedTotal = roundInr(
    historicalArchiveContribs.reduce((sum, c) => sum + c.amount, 0),
  );

  await Promise.all([
    store.setDoc(`weddings/${DEMO_WEDDING_ID}/dreamFunds/demo-fund-honeymoon`, {
      fundId: 'demo-fund-honeymoon',
      weddingId: DEMO_WEDDING_ID,
      title: 'Honeymoon Fund',
      description:
        'Help Ananya & Karan celebrate their new beginning with a peaceful Kerala backwaters and Munnar honeymoon.',
      category: 'Dream Honeymoon',
      goalAmount: 100000,
      coverImageUrl: '',
      status: 'ACTIVE',
      confirmedTotal: honeymoonConfirmedTotal,
      confirmedCount: honeymoonConfirmedContribs.length,
      isDemo: true,
      createdAt: createdTs,
      updatedAt: updatedTs,
    }),
    store.setDoc(`weddings/${DEMO_WEDDING_ID}/dreamFunds/demo-fund-refrigerator`, {
      fundId: 'demo-fund-refrigerator',
      weddingId: DEMO_WEDDING_ID,
      title: 'Dream Purchase: Refrigerator',
      description:
        'Shared Shagun & Dream Purchase fund toward a double-door frost-free refrigerator and home essentials.',
      category: 'Home Appliances',
      goalAmount: 38000,
      coverImageUrl: '',
      status: 'ACTIVE',
      confirmedTotal: refrigeratorConfirmedTotal,
      confirmedCount: refrigeratorConfirmedContribs.length,
      isDemo: true,
      createdAt: createdTs,
      updatedAt: updatedTs,
    }),
    store.setDoc(`weddings/${DEMO_WEDDING_ID}/dreamFunds/demo-fund-chandlo-history`, {
      fundId: 'demo-fund-chandlo-history',
      weddingId: DEMO_WEDDING_ID,
      title: 'Historical Family Chandlo Archive (2019–2025)',
      description:
        'Private couple archive of 2019–2025 family Chandlo Book records used by AI Shagun Reciprocity Intelligence. Paused from new guest contributions.',
      category: 'Custom Goal',
      goalAmount: 150000,
      coverImageUrl: '',
      status: 'PAUSED',
      confirmedTotal: historicalArchiveConfirmedTotal,
      confirmedCount: historicalArchiveContribs.length,
      isDemo: true,
      createdAt: createdTs,
      updatedAt: updatedTs,
    }),
  ]);

  // 8. Seed All Money Contributions (2019–2025 Historical Chandlo + Current Wedding Shagun + Verified Group Gift UPI)
  await Promise.all(
    DEMO_CONTRIBUTIONS.map((c) =>
      store.setDoc(`weddings/${DEMO_WEDDING_ID}/contributions/${c.contributionId}`, {
        contributionId: c.contributionId,
        weddingId: DEMO_WEDDING_ID,
        fundId: c.fundId,
        guestId: c.guestId,
        amount: c.amount,
        blessing: c.blessing,
        village: c.village,
        occasion: c.occasion,
        isAnonymous: c.isAnonymous,
        groupGiftId: c.groupGiftId,
        paymentReference: c.paymentReference,
        transactionReference: c.transactionReference,
        transactionReferenceNormalized: c.transactionReference
          ? c.transactionReference.trim().toUpperCase()
          : null,
        status: c.status,
        submittedAt: makeTimestamp(c.submittedAtIso),
        confirmedAt: c.confirmedAtIso ? makeTimestamp(c.confirmedAtIso) : null,
        confirmedBy: c.confirmedAtIso ? DEMO_COUPLE_UID : null,
        recheckRequestedAt: c.recheckRequestedAtIso
          ? makeTimestamp(c.recheckRequestedAtIso)
          : null,
        recheckRequestedBy: c.recheckRequestedAtIso ? DEMO_COUPLE_UID : null,
        isDemo: true,
      }),
    ),
  );

  // 9. Seed 13 Private Family Relationship Profiles for AI Shagun Reciprocity Intelligence
  // Covers all 12 fictional family members + Kiran Patel (Scenario 6: single incomplete historical record).
  // ZERO pre-baked fake AI insights are stored — FamilyReciprocityService generates insights dynamically!
  const familyProfiles = [
    {
      familyId: 'demo-fam-rameshbhai-anand',
      familyName: 'Rameshbhai Patel Family',
      primaryContactName: 'Rameshbhai Patel',
      alternateNames: ['Ramesh Bhai Patel', 'રમેશભાઈ પટેલ', 'रमेशभाई पटेल', 'रमेश पटेल'],
      village: 'Anand',
      relationship: 'Family Friend',
      notes: 'Long-standing family friends from Anand. Historical Chandlo entries: 2019 Housewarming (₹1,100), 2022 Sister’s wedding (₹1,100), 2023 Baby shower (₹1,501), 2024 Engagement (₹2,100).',
      linkedGuestIds: ['demo-guest-rameshbhai-anand'],
      linkedContributionIds: [
        'demo-contrib-hist-ramesh-2019',
        'demo-contrib-hist-ramesh-2022',
        'demo-contrib-hist-ramesh-2023',
        'demo-contrib-hist-ramesh-2024',
      ],
    },
    {
      familyId: 'demo-fam-ramesh-surat',
      familyName: 'Ramesh Patel Family (Surat)',
      primaryContactName: 'Ramesh Patel',
      alternateNames: ['Rameshbhai Surat', 'રમેશ પટેલ'],
      village: 'Surat',
      relationship: 'Family Friend',
      notes: 'Distinct family from Surat with the same name — kept separate so WedWish asks for disambiguation before merging.',
      linkedGuestIds: ['demo-guest-ramesh-surat'],
      linkedContributionIds: [
        'demo-contrib-hist-ramesh-surat-2020',
        'demo-contrib-hist-ramesh-surat-2022',
        'demo-contrib-hist-ramesh-surat-2025',
      ],
    },
    {
      familyId: 'demo-fam-sureshbhai-shah',
      familyName: 'Sureshbhai Shah Family',
      primaryContactName: 'Sureshbhai Shah',
      alternateNames: ['Sureshbhai S.', 'સુરેશભાઈ શાહ'],
      village: 'Ahmedabad',
      relationship: 'Family Friend',
      notes: 'Family friends from Ahmedabad with historical Chandlo records (2019, 2022, 2024). Demonstrates Medium-confidence fuzzy matching for partial spellings like "Suresh Shaha".',
      linkedGuestIds: ['demo-guest-sureshbhai-shah'],
      linkedContributionIds: [
        'demo-contrib-hist-suresh-2019',
        'demo-contrib-hist-suresh-2022',
        'demo-contrib-hist-suresh-2024',
      ],
    },
    {
      familyId: 'demo-fam-kavita-sharma',
      familyName: 'Kavita Sharma Family',
      primaryContactName: 'Kavita Sharma',
      alternateNames: ['Kavitaben Sharma', 'કવિતા શર્મા', 'कविता शर्मा'],
      village: 'Vadodara',
      relationship: 'Close Relative',
      notes: 'Cousin family in Vadodara with consistent family celebrations (2019–2025).',
      linkedGuestIds: ['demo-guest-kavita-sharma'],
      linkedContributionIds: [
        'demo-contrib-hist-kavita-2019',
        'demo-contrib-hist-kavita-2021',
        'demo-contrib-hist-kavita-2023',
        'demo-contrib-hist-kavita-2025',
      ],
    },
    {
      familyId: 'demo-fam-mehul-trivedi',
      familyName: 'Mehul Trivedi Family',
      primaryContactName: 'Mehul Trivedi',
      alternateNames: ['Mehulbhai Trivedi', 'મેહુલ ત્રિવેદી'],
      village: 'Anand',
      relationship: 'Extended Family',
      notes: 'Cousin’s family from Anand (2020, 2022, 2024 historical records).',
      linkedGuestIds: ['demo-guest-mehul-trivedi'],
      linkedContributionIds: [
        'demo-contrib-hist-mehul-2020',
        'demo-contrib-hist-mehul-2022',
        'demo-contrib-hist-mehul-2024',
      ],
    },
    {
      familyId: 'demo-fam-nirmala-reddy',
      familyName: 'Nirmala Reddy Family',
      primaryContactName: 'Nirmala Reddy',
      alternateNames: ['Nirmalaji Reddy', 'निर्मला रेड्डी'],
      village: 'Hyderabad',
      relationship: 'Family Friend',
      notes: 'Close family friends from Hyderabad (2019, 2022, 2024 historical records).',
      linkedGuestIds: ['demo-guest-nirmala-reddy'],
      linkedContributionIds: [
        'demo-contrib-hist-nirmala-2019',
        'demo-contrib-hist-nirmala-2022',
        'demo-contrib-hist-nirmala-2024',
      ],
    },
    {
      familyId: 'demo-fam-lakshmi-iyer',
      familyName: 'Lakshmi Iyer Family',
      primaryContactName: 'Lakshmi Iyer',
      alternateNames: ['Lakshmiji Iyer', 'लक्ष्मी अय्यर'],
      village: 'Mumbai',
      relationship: 'Colleague / Neighbor',
      notes: 'Long-time colleagues and family friends from Mumbai (2020, 2023, 2025).',
      linkedGuestIds: ['demo-guest-lakshmi-iyer'],
      linkedContributionIds: [
        'demo-contrib-hist-lakshmi-2020',
        'demo-contrib-hist-lakshmi-2023',
        'demo-contrib-hist-lakshmi-2025',
      ],
    },
    {
      familyId: 'demo-fam-harpreet-singh',
      familyName: 'Harpreet Singh Family',
      primaryContactName: 'Harpreet Singh',
      alternateNames: ['Harpreetji Singh', 'हरप्रीत सिंह'],
      village: 'Ahmedabad',
      relationship: 'Colleague / Neighbor',
      notes: 'Family friends and colleagues in Ahmedabad (2020, 2022, 2024).',
      linkedGuestIds: ['demo-guest-harpreet-singh'],
      linkedContributionIds: [
        'demo-contrib-hist-harpreet-2020',
        'demo-contrib-hist-harpreet-2022',
        'demo-contrib-hist-harpreet-2024',
      ],
    },
    {
      familyId: 'demo-fam-meera-nair',
      familyName: 'Meera Nair Family',
      primaryContactName: 'Meera Nair',
      alternateNames: ['Meeraben Nair', 'मीरा नायर'],
      village: 'Surat',
      relationship: 'Colleague / Neighbor',
      notes: 'Family colleagues in Surat (2021, 2023, 2025).',
      linkedGuestIds: ['demo-guest-meera-nair'],
      linkedContributionIds: [
        'demo-contrib-hist-meera-2021',
        'demo-contrib-hist-meera-2023',
        'demo-contrib-hist-meera-2025',
      ],
    },
    {
      familyId: 'demo-fam-jignesh-parmar',
      familyName: 'Jignesh Parmar Family',
      primaryContactName: 'Jignesh Parmar',
      alternateNames: ['Jigneshbhai Parmar', 'જીગ્નેશ પરમાર'],
      village: 'Anand',
      relationship: 'Extended Family',
      notes: 'Cousin’s family in Anand (2019, 2022, 2024).',
      linkedGuestIds: ['demo-guest-jignesh-parmar'],
      linkedContributionIds: [
        'demo-contrib-hist-jignesh-2019',
        'demo-contrib-hist-jignesh-2022',
        'demo-contrib-hist-jignesh-2024',
      ],
    },
    {
      familyId: 'demo-fam-rahul-verma',
      familyName: 'Rahul Verma Family',
      primaryContactName: 'Rahul Verma',
      alternateNames: ['Rahulbhai Verma', 'राहुल वर्मा'],
      village: 'Vadodara',
      relationship: 'Close Friend',
      notes: 'Close college friend and family in Vadodara (2021, 2023, 2025).',
      linkedGuestIds: ['demo-guest-rahul-verma'],
      linkedContributionIds: [
        'demo-contrib-hist-rahul-2021',
        'demo-contrib-hist-rahul-2023',
        'demo-contrib-hist-rahul-2025',
      ],
    },
    {
      familyId: 'demo-fam-pooja-bhatt',
      familyName: 'Pooja Bhatt Family',
      primaryContactName: 'Pooja Bhatt',
      alternateNames: ['Poojaben Bhatt', 'પૂજા ભટ્ટ', 'पूजा भट्ट'],
      village: 'Ahmedabad',
      relationship: 'Close Friend',
      notes: 'Close college friend and family in Ahmedabad (2020, 2022, 2025).',
      linkedGuestIds: ['demo-guest-pooja-bhatt'],
      linkedContributionIds: [
        'demo-contrib-hist-pooja-2020',
        'demo-contrib-hist-pooja-2022',
        'demo-contrib-hist-pooja-2025',
      ],
    },
    {
      familyId: 'demo-fam-kiran-patel',
      familyName: 'Kiran Patel Family',
      primaryContactName: 'Kiran Patel',
      alternateNames: ['Kiranbhai Patel'],
      village: '',
      relationship: 'Other',
      notes: 'Contains only one incomplete 2023 historical record (missing city and occasion) — demonstrates the insufficient-history safeguard.',
      linkedGuestIds: ['demo-guest-kiran-patel'],
      linkedContributionIds: ['demo-contrib-hist-kiran-2023'],
    },
  ];

  await Promise.all(
    familyProfiles.map((fam) =>
      store.setDoc(`weddings/${DEMO_WEDDING_ID}/familyRelationships/${fam.familyId}`, {
        familyId: fam.familyId,
        weddingId: DEMO_WEDDING_ID,
        familyName: fam.familyName,
        primaryContactName: fam.primaryContactName,
        alternateNames: fam.alternateNames,
        village: fam.village,
        relationship: fam.relationship,
        notes: fam.notes,
        linkedGuestIds: fam.linkedGuestIds,
        linkedContributionIds: fam.linkedContributionIds,
        createdBy: DEMO_COUPLE_UID,
        isDemo: true,
        createdAt: createdTs,
        updatedAt: updatedTs,
      }),
    ),
  );

  // 10. Seed 3 Group Gift Proposals, Participants, Approvals & Invite Tokens
  let totalGroupParticipants = 0;
  for (const gg of DEMO_GROUP_GIFTS) {
    const ggCreatedTs = makeTimestamp(gg.createdAtIso);

    await store.setDoc(`weddings/${DEMO_WEDDING_ID}/groupGifts/${gg.groupGiftId}`, {
      groupGiftId: gg.groupGiftId,
      weddingId: DEMO_WEDDING_ID,
      giftName: gg.giftName,
      description: gg.description,
      targetAmount: gg.targetAmount,
      productUrl: gg.productUrl,
      occasion: gg.occasion,
      groupName: gg.groupName,
      proposalMessage: gg.proposalMessage,
      deadline: gg.deadline,
      organizerId: gg.organizerId,
      organizerName: gg.organizerName,
      organizerRole: 'guest',
      inviteToken: gg.inviteToken,
      linkedFundId: gg.linkedFundId,
      approvalPolicy: gg.approvalPolicy,
      status: gg.status,
      invitedEmailsOrNames: gg.invitedEmailsOrNames,
      purchaseAuthorizedBy: null,
      purchaseAuthorizedAt: null,
      purchaseAuthorizationNote: null,
      lastWithdrawalAlert: gg.lastWithdrawalAlert,
      isDemo: true,
      createdAt: ggCreatedTs,
      updatedAt: updatedTs,
    });

    await store.setDoc(`groupGiftInvites/${gg.inviteToken}`, {
      inviteToken: gg.inviteToken,
      weddingId: DEMO_WEDDING_ID,
      groupGiftId: gg.groupGiftId,
      groupName: gg.groupName,
      giftName: gg.giftName,
      description: gg.description,
      occasion: gg.occasion,
      targetAmount: gg.targetAmount,
      approvalPolicy: gg.approvalPolicy,
      organizerName: gg.organizerName,
      proposalMessage: gg.proposalMessage,
      deadline: gg.deadline,
      status: gg.status,
      partner1Name: 'Ananya Desai',
      partner2Name: 'Karan Joshi',
      weddingDate: '2027-02-14',
      isDemo: true,
      createdAt: ggCreatedTs,
    });

    for (const p of gg.participants) {
      totalGroupParticipants += 1;
      const joinedTs = makeTimestamp(p.joinedAtIso);

      await store.setDoc(
        `weddings/${DEMO_WEDDING_ID}/groupGifts/${gg.groupGiftId}/participants/${p.userId}`,
        {
          userId: p.userId,
          groupGiftId: gg.groupGiftId,
          weddingId: DEMO_WEDDING_ID,
          displayName: p.displayName,
          role: p.role,
          invitationStatus: p.invitationStatus,
          interestStatus: p.interestStatus,
          proposedContribution: p.proposedContribution,
          committedContribution: p.committedContribution,
          approvalStatus: p.approvalStatus,
          paymentStatus: p.paymentStatus,
          linkedContributionId: p.linkedContributionId,
          isDemo: true,
          joinedAt: joinedTs,
          updatedAt: updatedTs,
        },
      );

      if (p.approvalStatus === 'APPROVED' && p.committedContribution && p.committedContribution > 0) {
        await store.setDoc(
          `weddings/${DEMO_WEDDING_ID}/groupGifts/${gg.groupGiftId}/approvals/${p.userId}`,
          {
            userId: p.userId,
            groupGiftId: gg.groupGiftId,
            weddingId: DEMO_WEDDING_ID,
            approved: true,
            committedAmountSnapshot: p.committedContribution,
            isDemo: true,
            decidedAt: updatedTs,
          },
        );
      }
    }
  }

  return {
    weddingId: DEMO_WEDDING_ID,
    seeded: true,
    alreadySeeded: false,
    seedVersion: DEMO_SEED_VERSION,
    seededAt: new Date().toISOString(),
    counts: {
      guests: DEMO_GUESTS.length,
      gifts: DEMO_GIFTS.length,
      reservations: reservationCount,
      suggestions: 2,
      dreamFunds: 3,
      contributions: DEMO_CONTRIBUTIONS.length,
      historicalRecords: historicalArchiveContribs.length,
      confirmedContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'RECEIVED_WITH_LOVE').length,
      awaitingContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'AWAITING_PAYMENT_CHECK').length,
      recheckContributions: DEMO_CONTRIBUTIONS.filter((c) => c.status === 'PLEASE_RECHECK').length,
      familyRelationships: familyProfiles.length,
      groupGifts: DEMO_GROUP_GIFTS.length,
      groupGiftParticipants: totalGroupParticipants,
      honeymoonConfirmedInr: honeymoonConfirmedTotal,
      honeymoonProgressPercent: Math.round((honeymoonConfirmedTotal / 100000) * 100),
      refrigeratorConfirmedInr: refrigeratorConfirmedTotal,
      historicalArchiveConfirmedInr: historicalArchiveConfirmedTotal,
    },
  };
}

let inFlightAutoSeed: Promise<DemoSeedSummary | null> | null = null;

/**
 * Idempotent startup hook: ensures WW-DEMO-2027 exists without repeating writes
 * when the current seed version is already present. Never crashes startup on transient IAM errors.
 */
export async function ensureDemoWeddingSeeded(
  store: Phase2Store | null,
): Promise<DemoSeedSummary | null> {
  if (!store) return null;
  if (inFlightAutoSeed) return inFlightAutoSeed;

  inFlightAutoSeed = (async () => {
    try {
      const summary = await seedDemoWedding(store, { forceReset: false });
      if (summary.seeded) {
        console.info(
          `[WedWish Demo] Seeded built-in demo wedding ${DEMO_WEDDING_ID} (guests: ${summary.counts.guests}, gifts: ${summary.counts.gifts}, contributions: ${summary.counts.contributions}, groupGifts: ${summary.counts.groupGifts}).`,
        );
      } else {
        console.info(
          `[WedWish Demo] Built-in demo wedding ${DEMO_WEDDING_ID} already seeded (v${summary.seedVersion}).`,
        );
      }
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions')) {
        console.warn(
          `[WedWish Demo] Automatic demo seeding skipped — backend Firestore Admin access is awaiting IAM roles/datastore.user on the Firebase project.`,
        );
      } else {
        console.error('[WedWish Demo] Automatic demo seeding failed:', msg);
      }
      return null;
    } finally {
      inFlightAutoSeed = null;
    }
  })();

  return inFlightAutoSeed;
}
