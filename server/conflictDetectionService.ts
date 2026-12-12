import crypto from 'node:crypto';
import { z } from 'zod';
import { VALIDATION_RULES, normalizeGiftPlanStatus } from '../src/types/wedwish.ts';
import type {
  CheckGiftConflictInput,
  CheckGiftConflictResponse,
  ConflictLevel,
  GiftConflictResult,
} from '../src/types/wedwish.ts';
import {
  classifyGeminiError,
  createGeminiConflictProvider,
  type GeminiConflictPromptPayload,
  type GeminiConflictProvider,
  type SanitizedExistingGift,
} from './geminiClient.ts';
import { Phase2Error, type Phase2Store } from './phase2Service.ts';

const MAX_COMPARISON_ITEMS = 60;
const CACHE_TTL_MS = 90_000;
const CACHE_MAX_ENTRIES = 200;

export const AI_FALLBACK_REASON =
  'Gift conflict checking is temporarily unavailable. You can continue.';

const CheckConflictRequestSchema = z.object({
  title: z
    .string()
    .transform((s) => sanitizeUntrustedText(s))
    .pipe(
      z
        .string()
        .min(VALIDATION_RULES.GIFT_TITLE_MIN, 'Gift title is required.')
        .max(
          VALIDATION_RULES.GIFT_TITLE_MAX,
          `Gift title must be at most ${VALIDATION_RULES.GIFT_TITLE_MAX} characters.`,
        ),
    ),
  description: z
    .string()
    .optional()
    .default('')
    .transform((s) => sanitizeUntrustedText(s))
    .pipe(
      z
        .string()
        .max(
          VALIDATION_RULES.GIFT_DESCRIPTION_MAX,
          `Description must be at most ${VALIDATION_RULES.GIFT_DESCRIPTION_MAX} characters.`,
        ),
    ),
  category: z
    .string()
    .optional()
    .default('')
    .transform((s) => sanitizeUntrustedText(s))
    .pipe(z.string().max(60)),
  estimatedPrice: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((val): number | null => {
      if (val === undefined || val === null || val === '') return null;
      const num = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(num) || num < 0 || num > VALIDATION_RULES.GIFT_PRICE_MAX) {
        return Number.NaN;
      }
      return Math.round(num);
    })
    .refine((val) => val === null || Number.isFinite(val), {
      message: 'Estimated price must be a valid non-negative number.',
    }),
  excludeGiftId: z
    .string()
    .optional()
    .transform((s) => (s ? s.trim() : undefined))
    .refine(
      (s) => s === undefined || (s.length <= 128 && VALIDATION_RULES.ID_PATTERN.test(s)),
      { message: 'Invalid excludeGiftId.' },
    ),
});

const GeminiConflictOutputSchema = z.object({
  level: z.enum(['duplicate', 'similar', 'none']),
  matchingGift: z.string().nullable(),
  reason: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1).max(320)),
  alternatives: z.array(
    z
      .string()
      .transform((s) => s.trim())
      .pipe(z.string().min(1).max(100)),
  ),
});

interface BudgetFallbackPool {
  maxInr: number;
  items: string[];
}

const INDIAN_WEDDING_FALLBACK_POOLS: BudgetFallbackPool[] = [
  {
    maxInr: 2000,
    items: [
      'Electric Kettle',
      'Ceramic Serving Bowl Set',
      'Brass Diya & Decor Set',
      'Insulated Flask Gift Set',
      'Cotton Bed Sheet Set',
      'Scented Candle Gift Box',
    ],
  },
  {
    maxInr: 6000,
    items: [
      'Electric Kettle',
      'Pop-Up Toaster',
      'Ceramic Serving Set',
      'Stainless Steel Casserole Set',
      'Handcrafted Brass Lamp',
      'Bedsheet & Cushion Cover Set',
    ],
  },
  {
    maxInr: 18000,
    items: [
      'Air Fryer',
      'OTG Microwave Oven',
      'Premium Comforter & Linen Set',
      'Silver-Plated Dry Fruit Bowl Set',
      'Smart Digital Photo Frame',
      'Hard-Shell Cabin Luggage',
    ],
  },
  {
    maxInr: Number.POSITIVE_INFINITY,
    items: [
      'Robotic Floor Cleaner',
      'Air Purifier',
      'Weekend Resort Experience Voucher',
      'Handwoven Silk Throw & Cushion Set',
      'Premium Espresso & Frother Set',
      'Designer Wall Mirror',
    ],
  },
];

function sanitizeUntrustedText(raw: string): string {
  // Remove ASCII control characters while preserving Unicode scripts (Hindi, Gujarati, etc.)
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForCompare(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function selectFallbackAlternatives(
  estimatedPrice: number | null,
  excludedNormalizedTitles: Set<string>,
  neededCount: number,
): string[] {
  const budget = estimatedPrice ?? 4000;
  const pool =
    INDIAN_WEDDING_FALLBACK_POOLS.find((p) => budget <= p.maxInr) ||
    INDIAN_WEDDING_FALLBACK_POOLS[1];

  const picked: string[] = [];
  const allCandidates = [
    ...pool.items,
    ...INDIAN_WEDDING_FALLBACK_POOLS.flatMap((p) => p.items),
  ];

  for (const candidate of allCandidates) {
    if (picked.length >= neededCount) break;
    const norm = normalizeForCompare(candidate);
    if (!norm || excludedNormalizedTitles.has(norm)) continue;
    excludedNormalizedTitles.add(norm);
    picked.push(candidate);
  }
  return picked;
}

function isCoupleMemberDoc(wedding: Record<string, unknown>, uid: string): boolean {
  if (wedding.createdBy === uid) return true;
  if (wedding.partnerUid === uid && uid.length > 0) return true;
  if (Array.isArray(wedding.memberIds) && wedding.memberIds.includes(uid)) return true;
  return false;
}

function buildFallbackResponse(): CheckGiftConflictResponse {
  return {
    success: true,
    aiAvailable: false,
    conflict: {
      level: 'none',
      matchingGift: null,
      reason: AI_FALLBACK_REASON,
      alternatives: [],
    },
  };
}

interface CacheEntry {
  expiresAt: number;
  response: CheckGiftConflictResponse;
}

export class GiftConflictDetectionService {
  private readonly store: Phase2Store;
  private readonly provider: GeminiConflictProvider;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(store: Phase2Store, provider?: GeminiConflictProvider) {
    this.store = store;
    this.provider = provider ?? createGeminiConflictProvider();
  }

  private getCached(key: string): CheckGiftConflictResponse | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return structuredClone(entry.response);
  }

  private setCached(key: string, response: CheckGiftConflictResponse): void {
    if (this.cache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      response: structuredClone(response),
    });
  }

  private validateAndNormalizeGeminiOutput(
    raw: unknown,
    proposedTitle: string,
    estimatedPrice: number | null,
    existingGifts: SanitizedExistingGift[],
  ): GiftConflictResult {
    const parsed = GeminiConflictOutputSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error('Gemini conflict response failed schema validation.');
    }

    const data = parsed.data;
    const existingTitleByNorm = new Map<string, string>();
    for (const item of existingGifts) {
      existingTitleByNorm.set(normalizeForCompare(item.title), item.title);
    }

    let level: ConflictLevel = data.level;
    let matchingGift: string | null = null;

    if (level !== 'none') {
      const candidateMatch = data.matchingGift?.trim() || '';
      const exactMatch = existingGifts.find((g) => g.title === candidateMatch);
      if (exactMatch) {
        matchingGift = exactMatch.title;
      } else {
        const normalizedMatch = existingTitleByNorm.get(normalizeForCompare(candidateMatch));
        if (normalizedMatch) {
          matchingGift = normalizedMatch;
        } else {
          // Try substring containment against actual existing gifts before rejecting hallucination
          const normCandidate = normalizeForCompare(candidateMatch);
          const fuzzy = normCandidate
            ? existingGifts.find((g) => {
                const normExisting = normalizeForCompare(g.title);
                return (
                  normExisting.includes(normCandidate) || normCandidate.includes(normExisting)
                );
              })
            : undefined;
          if (fuzzy) {
            matchingGift = fuzzy.title;
          } else {
            throw new Error('Gemini returned a matchingGift not present in wedding gifts.');
          }
        }
      }
    }

    // Deduplicate alternatives & exclude existing gifts + proposed gift
    const excludedNorm = new Set<string>(existingTitleByNorm.keys());
    excludedNorm.add(normalizeForCompare(proposedTitle));

    const cleanAlternatives: string[] = [];
    for (const alt of data.alternatives) {
      const sanitized = sanitizeUntrustedText(alt);
      const norm = normalizeForCompare(sanitized);
      if (!sanitized || !norm || excludedNorm.has(norm)) continue;
      excludedNorm.add(norm);
      cleanAlternatives.push(sanitized);
      if (cleanAlternatives.length === 3) break;
    }

    // Always guarantee strictly 3 unique, realistic alternatives when AI succeeded
    if (cleanAlternatives.length < 3) {
      const topUp = selectFallbackAlternatives(
        estimatedPrice,
        excludedNorm,
        3 - cleanAlternatives.length,
      );
      cleanAlternatives.push(...topUp);
    }

    return {
      level,
      matchingGift,
      reason: sanitizeUntrustedText(data.reason).slice(0, 260),
      alternatives: cleanAlternatives.slice(0, 3),
    };
  }

  async checkGiftConflict(
    weddingId: string,
    uid: string,
    rawInput: CheckGiftConflictInput,
  ): Promise<CheckGiftConflictResponse> {
    const cleanWeddingId = typeof weddingId === 'string' ? weddingId.trim() : '';
    if (
      !cleanWeddingId ||
      cleanWeddingId.length < VALIDATION_RULES.WEDDING_ID_MIN ||
      cleanWeddingId.length > VALIDATION_RULES.WEDDING_ID_MAX ||
      !VALIDATION_RULES.ID_PATTERN.test(cleanWeddingId)
    ) {
      throw new Phase2Error(400, 'INVALID_ID', 'Invalid Wedding ID.');
    }

    // 1. Verify wedding exists and caller is a joined guest (or couple member previewing)
    const wedding = await this.store.getDoc(`weddings/${cleanWeddingId}`);
    if (!wedding) {
      throw new Phase2Error(404, 'WEDDING_NOT_FOUND', 'Wedding space not found.');
    }

    const isCouple = isCoupleMemberDoc(wedding, uid);
    if (!isCouple) {
      const guest = await this.store.getDoc(`weddings/${cleanWeddingId}/guests/${uid}`);
      if (!guest) {
        throw new Phase2Error(
          403,
          'GUEST_MEMBERSHIP_REQUIRED',
          'Please join this wedding celebration first to check gift ideas.',
        );
      }
    }

    // 2. Validate gift input with Zod
    const validatedInput = CheckConflictRequestSchema.safeParse(rawInput || {});
    if (!validatedInput.success) {
      const firstIssue = validatedInput.error.issues[0]?.message || 'Invalid gift details.';
      throw new Phase2Error(400, 'INVALID_GIFT_INPUT', firstIssue);
    }

    const proposed = validatedInput.data;

    // 3. Fetch ONLY gifts, planned reservations, and planned guest suggestions for THIS wedding
    const [giftDocs, reservationDocs, suggestionDocs] = await Promise.all([
      this.store.queryCollection(`weddings/${cleanWeddingId}/gifts`),
      this.store.queryCollection('reservations', [
        { field: 'weddingId', op: '==', value: cleanWeddingId },
      ]),
      this.store.queryCollection(`weddings/${cleanWeddingId}/suggestions`),
    ]);

    // Track which giftIds have an active/received plan WITHOUT ever storing guestId or reservationId
    const activelyReservedGiftIds = new Set<string>();
    for (const resDoc of reservationDocs) {
      const st = normalizeGiftPlanStatus(resDoc.data.status);
      if (st !== 'PLANNED_WITH_LOVE' && st !== 'RECEIVED') continue;
      const gid = typeof resDoc.data.giftId === 'string' ? resDoc.data.giftId : '';
      if (gid) activelyReservedGiftIds.add(gid);
    }

    // Build minimal, PII-free comparison list
    const candidates: Array<{ item: SanitizedExistingGift; priorityScore: number }> = [];
    const seenNormalizedTitles = new Set<string>();

    for (const doc of giftDocs) {
      const giftId = typeof doc.data.giftId === 'string' ? doc.data.giftId : doc.id;
      if (proposed.excludeGiftId && giftId === proposed.excludeGiftId) {
        continue; // Never compare an existing wishlist item against itself
      }

      const rawStatus = String(doc.data.status || 'AVAILABLE');
      const rawVisibility = String(doc.data.visibility || 'PUBLIC');
      if (rawStatus === 'UNAVAILABLE') continue;

      const isReserved = rawStatus === 'RESERVED' || activelyReservedGiftIds.has(giftId);
      const isCompleted = rawStatus === 'COMPLETED';

      // Exclude hidden couple-only drafts unless they were actively reserved/completed
      if (rawVisibility === 'HIDDEN' && !isReserved && !isCompleted) continue;

      const title = sanitizeUntrustedText(String(doc.data.title || ''));
      if (!title) continue;

      const status: SanitizedExistingGift['status'] = isReserved
        ? 'RESERVED'
        : isCompleted
          ? 'COMPLETED'
          : 'WISHLIST_AVAILABLE';

      const category = sanitizeUntrustedText(String(doc.data.category || 'Other'));
      const description = sanitizeUntrustedText(String(doc.data.description || '')).slice(0, 180);

      const norm = normalizeForCompare(title);
      seenNormalizedTitles.add(norm);

      let priorityScore = isReserved ? 100 : isCompleted ? 80 : 50;
      if (proposed.category && category.toLowerCase() === proposed.category.toLowerCase()) {
        priorityScore += 20;
      }

      candidates.push({
        item: { title, description, category, status },
        priorityScore,
      });
    }

    // Include planned/received guest suggestions (strictly stripped of suggestedBy / guest info)
    for (const doc of suggestionDocs) {
      const st = normalizeGiftPlanStatus(doc.data.status);
      if (st === 'CANCELLED') continue;
      const title = sanitizeUntrustedText(String(doc.data.giftName || ''));
      if (!title) continue;
      const norm = normalizeForCompare(title);
      if (seenNormalizedTitles.has(norm)) continue;
      seenNormalizedTitles.add(norm);

      const category = sanitizeUntrustedText(String(doc.data.category || 'Other'));
      const description = sanitizeUntrustedText(String(doc.data.description || '')).slice(0, 180);

      let priorityScore = 40;
      if (proposed.category && category.toLowerCase() === proposed.category.toLowerCase()) {
        priorityScore += 15;
      }

      candidates.push({
        item: {
          title,
          description,
          category,
          status: 'GUEST_SUGGESTED',
        },
        priorityScore,
      });
    }

    // Sort by relevance and cap count for cost/latency control
    candidates.sort((a, b) => b.priorityScore - a.priorityScore);
    const existingGifts = candidates.slice(0, MAX_COMPARISON_ITEMS).map((c) => c.item);

    // 4. Short-circuit when no other wedding gifts exist yet
    if (existingGifts.length === 0) {
      const fallbackAlts = selectFallbackAlternatives(
        proposed.estimatedPrice,
        new Set([normalizeForCompare(proposed.title)]),
        3,
      );
      return {
        success: true,
        aiAvailable: true,
        conflict: {
          level: 'none',
          matchingGift: null,
          reason: 'No other gifts have been planned for this wedding yet.',
          alternatives: fallbackAlts,
        },
      };
    }

    // 5. Minimal payload sent to Gemini (ZERO PII: no guest names, emails, UIDs, or reservation IDs)
    const promptPayload: GeminiConflictPromptPayload = {
      proposedGift: {
        title: proposed.title,
        description: proposed.description.slice(0, 260),
        category: proposed.category || 'Unspecified',
        estimatedPriceInr: proposed.estimatedPrice,
      },
      existingGifts,
    };

    // 6. Check short-lived cache to avoid redundant AI calls for unchanged inputs
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${cleanWeddingId}:${JSON.stringify(promptPayload)}`)
      .digest('hex');

    const cached = this.getCached(cacheKey);
    if (cached) {
      return cached;
    }

    // 7. Call Gemini & strictly validate JSON output; gracefully degrade on any AI failure
    try {
      const rawGeminiOutput = await this.provider.analyzeConflict(promptPayload);
      const conflict = this.validateAndNormalizeGeminiOutput(
        rawGeminiOutput,
        proposed.title,
        proposed.estimatedPrice,
        existingGifts,
      );

      const response: CheckGiftConflictResponse = {
        success: true,
        aiAvailable: true,
        conflict,
      };
      this.setCached(cacheKey, response);
      return response;
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.info(
        `[WedWish Phase3] AI conflict check fallback (${classified.reasonCode}) for wedding ${cleanWeddingId}: ${classified.message}`,
      );
      return buildFallbackResponse();
    }
  }
}
