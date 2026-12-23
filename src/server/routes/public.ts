import { Router } from 'express';
import { and, desc, eq, gt, ilike, inArray, isNull, asc, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminSettings,
  businessMembers,
  businesses,
  contactInquiries,
  customers,
  loyaltyCards,
  loyaltyPrograms,
  otpChallenges,
  profiles,
  promotionalOffers,
  qrTokens,
  rewardRedemptions,
  stampTransactions,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema.ts';
import {
  createSession,
  hashSecret,
  hashToken,
  requireRole,
  revokeSessionByToken,
  verifySecret,
  type AuthedRequest,
} from '../../middleware/auth.ts';
import { ensurePlatformSeeded } from '../seed.ts';
import { loadSeoBundle } from './seo.ts';
import {
  checkRateLimit,
  clearRateLimit,
  createNotification,
  dispatchSmsOtp,
  generateCode,
  generateNumericOtp,
  generateOpaqueToken,
  getClientIp,
  normalizeIndianPhone,
  recordFailedAttempt,
  sanitizeImageUrl,
  slugify,
  writeAuditLog,
} from '../utils.ts';

export const publicRouter = Router();

const PUBLIC_CACHE_TTL_MS = 30_000;
let configCache: { data: Record<string, unknown>; expiresAt: number } | null = null;
let plansCache: { data: { plans: unknown[]; offers: unknown[] }; expiresAt: number } | null = null;

export function invalidatePublicConfigCache(): void {
  configCache = null;
}

export function invalidatePublicPlansCache(): void {
  plansCache = null;
}

async function getCachedConfig() {
  const now = Date.now();
  if (configCache && configCache.expiresAt > now) {
    return configCache.data;
  }
  await ensurePlatformSeeded();
  const rows = await db
    .select({
      platformName: adminSettings.platformName,
      brandName: adminSettings.brandName,
      heroHeadline: adminSettings.heroHeadline,
      heroSubtitle: adminSettings.heroSubtitle,
      promoBannerText: adminSettings.promoBannerText,
      logoUrl: adminSettings.logoUrl,
      contactPhone: adminSettings.contactPhone,
      contactAddress: adminSettings.contactAddress,
      supportHours: adminSettings.supportHours,
      defaultMaxStampsPerScan: adminSettings.defaultMaxStampsPerScan,
      adminDisplayName: adminSettings.adminDisplayName,
      adminTitle: adminSettings.adminTitle,
      adminBio: adminSettings.adminBio,
      adminPhotoUrl: adminSettings.adminPhotoUrl,
      adminContactNote: adminSettings.adminContactNote,
    })
    .from(adminSettings)
    .where(eq(adminSettings.id, 'global'))
    .limit(1);

  const configuredWalletUrl = (process.env['CUSTOMER_WALLET_URL'] ?? '').trim().replace(/\/+$/, '');
  const payload = {
    config: rows[0]
      ? {
          ...rows[0],
          walletBaseUrl: configuredWalletUrl || '',
        }
      : null,
  };
  configCache = { data: payload, expiresAt: now + PUBLIC_CACHE_TTL_MS };
  return payload;
}

async function getCachedPlans() {
  const now = Date.now();
  if (plansCache && plansCache.expiresAt > now) {
    return plansCache.data;
  }
  await ensurePlatformSeeded();
  const [plans, offers] = await Promise.all([
    db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(asc(subscriptionPlans.sortOrder)),
    db
      .select({
        id: promotionalOffers.id,
        code: promotionalOffers.code,
        title: promotionalOffers.title,
        discountPercent: promotionalOffers.discountPercent,
        appliesToPlan: promotionalOffers.appliesToPlan,
        validUntil: promotionalOffers.validUntil,
      })
      .from(promotionalOffers)
      .where(eq(promotionalOffers.isActive, true)),
  ]);

  const payload = { plans, offers };
  plansCache = { data: payload, expiresAt: now + PUBLIC_CACHE_TTL_MS };
  return payload;
}

// GET /api/public/bootstrap — single cached startup call (config + plans + offers + seo)
publicRouter.get('/public/bootstrap', async (_req, res) => {
  try {
    const [cfgPayload, plansPayload, seoBundle] = await Promise.all([
      getCachedConfig(),
      getCachedPlans(),
      loadSeoBundle().catch(() => null),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({
      config: cfgPayload.config ?? null,
      plans: plansPayload.plans,
      offers: plansPayload.offers,
      seo: seoBundle ? { settings: seoBundle.settings, pages: seoBundle.pages } : null,
    });
  } catch (err) {
    console.error('Public bootstrap error:', err);
    res.status(500).json({ error: 'Failed to load site data.' });
  }
});

// GET /api/health — fast server and DB connectivity check
publicRouter.get('/health', async (_req, res) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({ ok: true, database: 'connected' });
  } catch (err) {
    console.error('Health check DB error:', err);
    res.status(503).json({ ok: false, database: 'unavailable' });
  }
});

// GET /api/public/config
publicRouter.get('/public/config', async (_req, res) => {
  try {
    const payload = await getCachedConfig();
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json(payload);
  } catch (err) {
    console.error('Public config error:', err);
    res.status(500).json({ error: 'Failed to load platform configuration.' });
  }
});

// GET /api/public/search?q=... — live customer search for cafés, restaurants, salons, etc. (3+ chars, zero PII)
publicRouter.get('/public/search', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawQ.length < 3) {
      res.json({ businesses: [] });
      return;
    }

    const pattern = `%${rawQ.slice(0, 80)}%`;
    const rows = await db
      .select({
        id: businesses.id,
        businessCode: businesses.businessCode,
        name: businesses.name,
        category: businesses.category,
        city: businesses.city,
        address: businesses.address,
        logoUrl: businesses.logoUrl,
        cardTheme: businesses.cardTheme,
        businessQrToken: businesses.businessQrToken,
      })
      .from(businesses)
      .where(
        and(
          eq(businesses.status, 'active'),
          or(
            ilike(businesses.name, pattern),
            ilike(businesses.category, pattern),
            ilike(businesses.city, pattern),
          ),
        ),
      )
      .orderBy(asc(businesses.name))
      .limit(10);

    const bizIds = rows.map((r) => r.id);
    const progMap = new Map<string, { rewardTitle: string; stampsRequired: number }>();
    if (bizIds.length > 0) {
      const progs = await db
        .select({
          businessId: loyaltyPrograms.businessId,
          rewardTitle: loyaltyPrograms.rewardTitle,
          stampsRequired: loyaltyPrograms.stampsRequired,
          isDefault: loyaltyPrograms.isDefault,
          createdAt: loyaltyPrograms.createdAt,
        })
        .from(loyaltyPrograms)
        .where(and(inArray(loyaltyPrograms.businessId, bizIds), eq(loyaltyPrograms.isActive, true)))
        .orderBy(desc(loyaltyPrograms.isDefault), asc(loyaltyPrograms.createdAt));

      for (const p of progs) {
        if (!progMap.has(p.businessId)) {
          progMap.set(p.businessId, {
            rewardTitle: p.rewardTitle,
            stampsRequired: p.stampsRequired,
          });
        }
      }
    }

    const results = rows.map((biz) => {
      const prog = progMap.get(biz.id);
      return {
        ...biz,
        rewardTitle: prog?.rewardTitle ?? 'Loyalty Reward',
        stampsRequired: prog?.stampsRequired ?? 9,
      };
    });

    res.json({ businesses: results });
  } catch (err) {
    console.error('Public search error:', err);
    res.status(500).json({ error: 'Unable to search businesses right now.' });
  }
});

// GET /api/public/plans
publicRouter.get('/public/plans', async (_req, res) => {
  try {
    const payload = await getCachedPlans();
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json(payload);
  } catch (err) {
    console.error('Public plans error:', err);
    res.status(500).json({ error: 'Failed to load subscription plans.' });
  }
});

// POST /api/public/contact
const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(20),
  businessName: z.string().trim().max(150).optional().default(''),
  category: z.string().trim().max(60).optional().default('Cafe'),
  message: z.string().trim().min(5).max(1500),
});

publicRouter.post('/public/contact', async (req, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields accurately.' });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid mobile number.' });
      return;
    }
    const [inserted] = await db
      .insert(contactInquiries)
      .values({
        name: parsed.data.name,
        phone,
        businessName: parsed.data.businessName,
        category: parsed.data.category,
        message: parsed.data.message,
      })
      .returning({ id: contactInquiries.id });

    res.status(201).json({ success: true, inquiryId: inserted.id });
  } catch (err) {
    console.error('Contact inquiry error:', err);
    res.status(500).json({ error: 'Could not submit your inquiry. Please try again.' });
  }
});

// GET /api/public/business/:qrToken — customer scans business QR code
publicRouter.get('/public/business/:qrToken', async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 8) {
      res.status(400).json({ error: 'Invalid business QR code.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const tokenRow = await db
      .select()
      .from(qrTokens)
      .where(
        and(
          eq(qrTokens.tokenHash, tokenHash),
          eq(qrTokens.tokenType, 'business_enroll'),
          eq(qrTokens.isRevoked, false),
        ),
      )
      .limit(1);

    let businessRow = null;
    if (tokenRow[0]) {
      const biz = await db
        .select({
          id: businesses.id,
          businessCode: businesses.businessCode,
          name: businesses.name,
          category: businesses.category,
          address: businesses.address,
          city: businesses.city,
          logoUrl: businesses.logoUrl,
          cardTheme: businesses.cardTheme,
          status: businesses.status,
        })
        .from(businesses)
        .where(eq(businesses.id, tokenRow[0].businessId))
        .limit(1);
      businessRow = biz[0] ?? null;
    } else {
      // Also support lookup by slug or businessCode for convenience links
      const biz = await db
        .select({
          id: businesses.id,
          businessCode: businesses.businessCode,
          name: businesses.name,
          category: businesses.category,
          address: businesses.address,
          city: businesses.city,
          logoUrl: businesses.logoUrl,
          cardTheme: businesses.cardTheme,
          status: businesses.status,
        })
        .from(businesses)
        .where(eq(businesses.businessCode, rawToken.toUpperCase()))
        .limit(1);
      businessRow = biz[0] ?? null;
    }

    if (!businessRow) {
      res.status(404).json({ error: 'Business QR code not found or has been revoked.' });
      return;
    }
    if (businessRow.status !== 'active') {
      res.status(403).json({ error: 'This business loyalty program is currently paused.' });
      return;
    }

    const programs = await db
      .select({
        id: loyaltyPrograms.id,
        name: loyaltyPrograms.name,
        description: loyaltyPrograms.description,
        stampsRequired: loyaltyPrograms.stampsRequired,
        rewardTitle: loyaltyPrograms.rewardTitle,
        rewardDescription: loyaltyPrograms.rewardDescription,
        stampIcon: loyaltyPrograms.stampIcon,
        cardBackground: loyaltyPrograms.cardBackground,
        expiryDays: loyaltyPrograms.expiryDays,
      })
      .from(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.businessId, businessRow.id), eq(loyaltyPrograms.isActive, true)))
      .orderBy(desc(loyaltyPrograms.isDefault), asc(loyaltyPrograms.createdAt));

    res.json({ business: businessRow, programs });
  } catch (err) {
    console.error('Business QR lookup error:', err);
    res.status(500).json({ error: 'Failed to load business loyalty page.' });
  }
});

// POST /api/public/enroll/:qrToken — disabled: cards are issued directly by staff or business owner with a 6-digit security PIN
publicRouter.post('/public/enroll/:qrToken', async (_req, res) => {
  res.status(403).json({
    error:
      'Stamp cards are issued directly by store staff or the business owner with your personal 6-digit security PIN.',
  });
});

// GET /api/public/wallet/card/:qrToken — returns ONLY non-PII lock metadata until unlocked with 6-digit PIN
publicRouter.get('/public/wallet/card/:qrToken', async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 10) {
      res.status(400).json({ error: 'Invalid wallet QR link.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const [tokenRow] = await db
      .select()
      .from(qrTokens)
      .where(
        and(
          eq(qrTokens.tokenHash, tokenHash),
          eq(qrTokens.tokenType, 'customer_card'),
          eq(qrTokens.isRevoked, false),
        ),
      )
      .limit(1);

    if (!tokenRow || !tokenRow.cardId) {
      res.status(404).json({ error: 'This loyalty card link is invalid or has been replaced.' });
      return;
    }

    const [metaRow] = await db
      .select({
        cardNumber: loyaltyCards.cardNumber,
        businessName: businesses.name,
        businessCategory: businesses.category,
        businessLogo: businesses.logoUrl,
        businessCity: businesses.city,
        businessAddress: businesses.address,
        programName: loyaltyPrograms.name,
        cardBackground: loyaltyPrograms.cardBackground,
        walletPinHash: customers.walletPinHash,
      })
      .from(loyaltyCards)
      .innerJoin(businesses, eq(loyaltyCards.businessId, businesses.id))
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .innerJoin(customers, eq(loyaltyCards.customerId, customers.id))
      .where(eq(loyaltyCards.id, tokenRow.cardId))
      .limit(1);

    if (!metaRow) {
      res.status(404).json({ error: 'Loyalty card not found.' });
      return;
    }

    res.json({
      locked: true,
      requiresPin: true,
      pinConfigured: Boolean(metaRow.walletPinHash),
      cardMeta: {
        cardNumber: metaRow.cardNumber,
        businessName: metaRow.businessName,
        businessCategory: metaRow.businessCategory,
        businessLogo: metaRow.businessLogo,
        businessCity: metaRow.businessCity,
        businessAddress: metaRow.businessAddress,
        programName: metaRow.programName,
        cardBackground: metaRow.cardBackground,
        qrToken: tokenRow.tokenValue,
      },
    });
  } catch (err) {
    console.error('Direct wallet lock lookup error:', err);
    res.status(500).json({ error: 'Unable to load your loyalty wallet.' });
  }
});

// POST /api/public/wallet/card/:qrToken/unlock — verify 6-digit security PIN before revealing stamps/history
const walletUnlockSchema = z.object({
  pin: z.string().trim().regex(/^\d{6}$/, 'Enter your 6-digit security PIN.'),
});

publicRouter.post('/public/wallet/card/:qrToken/unlock', async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 10) {
      res.status(400).json({ error: 'Invalid wallet QR link.' });
      return;
    }
    const parsed = walletUnlockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your 6-digit security PIN.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const rateKey = `wallet_pin:${tokenHash.slice(0, 24)}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Too many incorrect PIN attempts. Please wait 15 minutes or ask store staff to reset your PIN.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const [tokenRow] = await db
      .select()
      .from(qrTokens)
      .where(
        and(
          eq(qrTokens.tokenHash, tokenHash),
          eq(qrTokens.tokenType, 'customer_card'),
          eq(qrTokens.isRevoked, false),
        ),
      )
      .limit(1);

    if (!tokenRow || !tokenRow.cardId) {
      res.status(404).json({ error: 'This loyalty card link is invalid or has been replaced.' });
      return;
    }

    const [cardRow] = await db
      .select({
        id: loyaltyCards.id,
        cardNumber: loyaltyCards.cardNumber,
        businessId: loyaltyCards.businessId,
        customerId: loyaltyCards.customerId,
        programId: loyaltyCards.programId,
        currentStamps: loyaltyCards.currentStamps,
        lifetimeStamps: loyaltyCards.lifetimeStamps,
        rewardsAvailable: loyaltyCards.rewardsAvailable,
        rewardsRedeemed: loyaltyCards.rewardsRedeemed,
        expiresAt: loyaltyCards.expiresAt,
        status: loyaltyCards.status,
        businessName: businesses.name,
        businessCategory: businesses.category,
        businessLogo: businesses.logoUrl,
        businessCity: businesses.city,
        businessAddress: businesses.address,
        businessStatus: businesses.status,
        businessQrToken: businesses.businessQrToken,
        programName: loyaltyPrograms.name,
        stampsRequired: loyaltyPrograms.stampsRequired,
        rewardTitle: loyaltyPrograms.rewardTitle,
        rewardDescription: loyaltyPrograms.rewardDescription,
        stampIcon: loyaltyPrograms.stampIcon,
        cardBackground: loyaltyPrograms.cardBackground,
        customerCode: customers.customerCode,
        customerName: customers.fullName,
        walletPinHash: customers.walletPinHash,
      })
      .from(loyaltyCards)
      .innerJoin(businesses, eq(loyaltyCards.businessId, businesses.id))
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .innerJoin(customers, eq(loyaltyCards.customerId, customers.id))
      .where(eq(loyaltyCards.id, tokenRow.cardId))
      .limit(1);

    if (!cardRow) {
      res.status(404).json({ error: 'Loyalty card not found.' });
      return;
    }

    if (!cardRow.walletPinHash) {
      res.status(403).json({
        error: 'A 6-digit security PIN has not been set for this card yet. Please ask store staff or the business owner.',
      });
      return;
    }

    if (!verifySecret(parsed.data.pin, cardRow.walletPinHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect PIN attempts. Card locked for 15 minutes.'
          : `Incorrect 6-digit security PIN. ${fail.remaining} attempts remaining.`,
      });
      return;
    }

    await clearRateLimit(rateKey);

    const stamps = await db
      .select({
        id: stampTransactions.id,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        createdAt: stampTransactions.createdAt,
      })
      .from(stampTransactions)
      .where(eq(stampTransactions.cardId, cardRow.id))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(30);

    const redemptions = await db
      .select({
        id: rewardRedemptions.id,
        referenceCode: rewardRedemptions.referenceCode,
        rewardTitle: rewardRedemptions.rewardTitle,
        createdAt: rewardRedemptions.createdAt,
      })
      .from(rewardRedemptions)
      .where(eq(rewardRedemptions.cardId, cardRow.id))
      .orderBy(desc(rewardRedemptions.createdAt))
      .limit(30);

    const { walletPinHash: _pin, ...safeCard } = cardRow;
    res.json({
      card: {
        ...safeCard,
        qrToken: tokenRow.tokenValue,
      },
      stamps,
      redemptions,
    });
  } catch (err) {
    console.error('Direct wallet unlock error:', err);
    res.status(500).json({ error: 'Unable to unlock your loyalty card.' });
  }
});

// POST /api/public/wallet/my-passes — verify phone + 6-digit security PIN to return ONLY this customer's cards
const myPassesSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  pin: z.string().trim().regex(/^\d{6}$/, 'Enter your 6-digit security PIN.'),
});

publicRouter.post('/public/wallet/my-passes', async (req, res) => {
  try {
    const parsed = myPassesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid mobile number and 6-digit security PIN.' });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const rateKey = `cust_pin:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Too many incorrect attempts. Please wait 15 minutes before trying again.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const custRows = await db
      .select({
        id: customers.id,
        fullName: customers.fullName,
        walletPinHash: customers.walletPinHash,
      })
      .from(customers)
      .where(eq(customers.phone, phone));

    const matchedCustomers = custRows.filter(
      (c) => Boolean(c.walletPinHash) && verifySecret(parsed.data.pin, c.walletPinHash!),
    );

    if (matchedCustomers.length === 0) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect attempts. Locked for 15 minutes.'
          : `Invalid mobile number or 6-digit security PIN. ${fail.remaining} attempts remaining.`,
      });
      return;
    }

    await clearRateLimit(rateKey);
    const matchedIds = matchedCustomers.map((c) => c.id);

    const cardRows = await db
      .select({
        id: loyaltyCards.id,
        cardNumber: loyaltyCards.cardNumber,
        businessId: loyaltyCards.businessId,
        customerId: loyaltyCards.customerId,
        programId: loyaltyCards.programId,
        currentStamps: loyaltyCards.currentStamps,
        lifetimeStamps: loyaltyCards.lifetimeStamps,
        rewardsAvailable: loyaltyCards.rewardsAvailable,
        rewardsRedeemed: loyaltyCards.rewardsRedeemed,
        expiresAt: loyaltyCards.expiresAt,
        status: loyaltyCards.status,
        businessName: businesses.name,
        businessCategory: businesses.category,
        businessLogo: businesses.logoUrl,
        businessCity: businesses.city,
        businessAddress: businesses.address,
        programName: loyaltyPrograms.name,
        stampsRequired: loyaltyPrograms.stampsRequired,
        rewardTitle: loyaltyPrograms.rewardTitle,
        rewardDescription: loyaltyPrograms.rewardDescription,
        stampIcon: loyaltyPrograms.stampIcon,
        cardBackground: loyaltyPrograms.cardBackground,
        customerCode: customers.customerCode,
        customerName: customers.fullName,
      })
      .from(loyaltyCards)
      .innerJoin(businesses, eq(loyaltyCards.businessId, businesses.id))
      .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
      .innerJoin(customers, eq(loyaltyCards.customerId, customers.id))
      .where(inArray(loyaltyCards.customerId, matchedIds))
      .orderBy(desc(loyaltyCards.updatedAt));

    const cardIds = cardRows.map((c) => c.id);
    const activeTokens = cardIds.length
      ? await db
          .select({ cardId: qrTokens.cardId, tokenValue: qrTokens.tokenValue })
          .from(qrTokens)
          .where(
            and(
              inArray(qrTokens.cardId, cardIds),
              eq(qrTokens.tokenType, 'customer_card'),
              eq(qrTokens.isRevoked, false),
            ),
          )
          .orderBy(desc(qrTokens.createdAt))
      : [];

    const tokMap = new Map<string, string>();
    for (const t of activeTokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }

    const stamps = cardIds.length
      ? await db
          .select({
            id: stampTransactions.id,
            cardId: stampTransactions.cardId,
            referenceCode: stampTransactions.referenceCode,
            stampsDelta: stampTransactions.stampsDelta,
            purchaseAmountInr: stampTransactions.purchaseAmountInr,
            createdAt: stampTransactions.createdAt,
            businessName: businesses.name,
          })
          .from(stampTransactions)
          .innerJoin(businesses, eq(stampTransactions.businessId, businesses.id))
          .where(inArray(stampTransactions.customerId, matchedIds))
          .orderBy(desc(stampTransactions.createdAt))
          .limit(30)
      : [];

    const redemptions = cardIds.length
      ? await db
          .select({
            id: rewardRedemptions.id,
            cardId: rewardRedemptions.cardId,
            referenceCode: rewardRedemptions.referenceCode,
            rewardTitle: rewardRedemptions.rewardTitle,
            createdAt: rewardRedemptions.createdAt,
            businessName: businesses.name,
          })
          .from(rewardRedemptions)
          .innerJoin(businesses, eq(rewardRedemptions.businessId, businesses.id))
          .where(inArray(rewardRedemptions.customerId, matchedIds))
          .orderBy(desc(rewardRedemptions.createdAt))
          .limit(30)
      : [];

    res.json({
      customerName: matchedCustomers[0].fullName,
      cards: cardRows.map((c) => ({ ...c, qrToken: tokMap.get(c.id) ?? '' })),
      stamps,
      redemptions,
    });
  } catch (err) {
    console.error('My passes PIN lookup error:', err);
    res.status(500).json({ error: 'Unable to unlock your loyalty cards right now.' });
  }
});

// POST /api/auth/customer/pin-login — customer portal sign-in using Mobile + 6-digit Security PIN
publicRouter.post('/auth/customer/pin-login', async (req, res) => {
  try {
    const parsed = myPassesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid mobile number and 6-digit security PIN.' });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const rateKey = `cust_pin_login:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Too many incorrect attempts. Login locked for 15 minutes.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const custRows = await db
      .select({
        id: customers.id,
        profileId: customers.profileId,
        fullName: customers.fullName,
        walletPinHash: customers.walletPinHash,
      })
      .from(customers)
      .where(eq(customers.phone, phone));

    const matched = custRows.filter(
      (c) => Boolean(c.walletPinHash) && verifySecret(parsed.data.pin, c.walletPinHash!),
    );

    if (matched.length === 0) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect attempts. Login locked for 15 minutes.'
          : `Invalid mobile number or 6-digit security PIN. ${fail.remaining} attempts remaining.`,
      });
      return;
    }

    await clearRateLimit(rateKey);

    let profileId = matched.find((c) => c.profileId)?.profileId ?? null;
    let displayName = matched[0].fullName;

    if (!profileId) {
      const [existingProfile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.phone, phone))
        .limit(1);

      if (existingProfile) {
        profileId = existingProfile.id;
        displayName = existingProfile.fullName || displayName;
      } else {
        const [newProfile] = await db
          .insert(profiles)
          .values({ phone, fullName: displayName, role: 'customer' })
          .returning();
        profileId = newProfile.id;
      }

      await db
        .update(customers)
        .set({ profileId, updatedAt: new Date() })
        .where(inArray(customers.id, matched.map((c) => c.id)));
    }

    const session = await createSession({
      role: 'customer',
      profileId,
      displayName,
      ttlHours: 72,
    });

    await writeAuditLog({
      actorType: 'customer',
      actorId: profileId,
      actorName: displayName,
      action: 'CUSTOMER_PIN_LOGIN',
      entityType: 'profile',
      entityId: profileId,
      ipAddress: getClientIp(req),
    });

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'customer',
      user: {
        id: profileId,
        displayName,
        phone,
      },
    });
  } catch (err) {
    console.error('Customer PIN login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

// POST /api/auth/otp/request
const otpRequestSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  purpose: z.enum(['business_register', 'business_login', 'customer_login']),
});

publicRouter.post('/auth/otp/request', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid mobile number.' });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const rateKey = `otp_req:${phone}:${getClientIp(req)}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Too many OTP requests. Please wait before trying again.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    // Customer login requires 6-digit security PIN (no OTP bypass)
    if (parsed.data.purpose === 'customer_login') {
      res.status(403).json({
        error: 'Customer login requires your personal 6-digit security PIN given by store staff or the business owner.',
      });
      return;
    }

    // For business login, ensure business exists before issuing OTP
    if (parsed.data.purpose === 'business_login') {
      res.status(403).json({
        error: 'Business login uses your Business ID and password issued by Super Admin.',
      });
      return;
    }

    const code = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.insert(otpChallenges).values({
      phone,
      purpose: parsed.data.purpose,
      codeHash: hashSecret(code),
      expiresAt,
    });

    const smsResult = await dispatchSmsOtp(phone, code);

    res.json({
      success: true,
      phone,
      smsDelivered: smsResult.delivered,
      smsProvider: smsResult.provider,
      expiresAt: expiresAt.toISOString(),
      // Only return preview verification code when external SMS gateway is NOT configured
      // so users can verify end-to-end functionality honestly without fake SMS claims.
      ...(!smsResult.delivered && smsResult.provider === 'unconfigured'
        ? {
            verificationHint: code,
            notice:
              'SMS gateway not configured in environment. Use the verification code shown below to complete authentication.',
          }
        : {}),
      ...(smsResult.error ? { notice: smsResult.error } : {}),
    });
  } catch (err) {
    console.error('OTP request error:', err);
    res.status(500).json({ error: 'Failed to generate OTP. Please try again.' });
  }
});

async function consumeValidOtp(
  phone: string,
  purpose: 'business_register' | 'business_login' | 'customer_login',
  code: string,
): Promise<{ ok: boolean; error?: string }> {
  const rows = await db
    .select()
    .from(otpChallenges)
    .where(
      and(
        eq(otpChallenges.phone, phone),
        eq(otpChallenges.purpose, purpose),
        isNull(otpChallenges.consumedAt),
        gt(otpChallenges.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(otpChallenges.createdAt))
    .limit(1);

  const challenge = rows[0];
  if (!challenge) {
    return { ok: false, error: 'OTP expired or not found. Please request a new OTP.' };
  }
  if (challenge.attempts >= 5) {
    return { ok: false, error: 'Too many invalid attempts. Please request a new OTP.' };
  }

  const valid = verifySecret(code, challenge.codeHash);
  if (!valid) {
    await db
      .update(otpChallenges)
      .set({ attempts: challenge.attempts + 1 })
      .where(eq(otpChallenges.id, challenge.id));
    return { ok: false, error: 'Invalid OTP code. Please check and try again.' };
  }

  await db
    .update(otpChallenges)
    .set({ consumedAt: new Date() })
    .where(eq(otpChallenges.id, challenge.id));

  return { ok: true };
}

// POST /api/auth/otp/verify (for business_login & customer_login)
const otpVerifySchema = z.object({
  phone: z.string().trim().min(8).max(20),
  code: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits.'),
  purpose: z.enum(['business_login', 'customer_login']),
  fullName: z.string().trim().max(100).optional(),
});

publicRouter.post('/auth/otp/verify', async (req, res) => {
  try {
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid mobile number and 6-digit OTP.' });
      return;
    }
    if (parsed.data.purpose === 'customer_login') {
      res.status(403).json({
        error: 'Customer login requires your personal 6-digit security PIN given by store staff or the business owner.',
      });
      return;
    }
    if (parsed.data.purpose === 'business_login') {
      res.status(403).json({
        error: 'Business login uses your Business ID and password issued by Super Admin.',
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Invalid mobile number format.' });
      return;
    }

    const rateKey = `otp_verify:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Login temporarily locked due to repeated invalid OTPs.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const otpCheck = await consumeValidOtp(phone, parsed.data.purpose, parsed.data.code);
    if (!otpCheck.ok) {
      await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({ error: otpCheck.error });
      return;
    }
    await clearRateLimit(rateKey);

    if (parsed.data.purpose === 'business_login') {
      const bizRows = await db
        .select()
        .from(businesses)
        .where(eq(businesses.phone, phone))
        .limit(1);
      const biz = bizRows[0];
      if (!biz) {
        res.status(404).json({ error: 'Business account not found.' });
        return;
      }
      if (biz.status === 'suspended' || biz.status === 'rejected') {
        res.status(403).json({
          error: `Your business account is currently ${biz.status}. Contact MNPROJECTS support.`,
        });
        return;
      }

      const session = await createSession({
        role: 'business_owner',
        profileId: biz.ownerProfileId,
        businessId: biz.id,
        displayName: biz.ownerName,
        ttlHours: 24,
      });

      await writeAuditLog({
        actorType: 'business_owner',
        actorId: biz.ownerProfileId,
        actorName: biz.ownerName,
        businessId: biz.id,
        action: 'BUSINESS_LOGIN',
        entityType: 'business',
        entityId: biz.id,
        ipAddress: getClientIp(req),
      });

      res.json({
        token: session.token,
        expiresAt: session.expiresAt,
        role: 'business_owner',
        user: {
          displayName: biz.ownerName,
          phone: biz.phone,
          businessId: biz.id,
          businessCode: biz.businessCode,
          businessName: biz.name,
          status: biz.status,
        },
      });
      return;
    }

    // customer_login
    let [profile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.phone, phone))
      .limit(1);

    if (!profile) {
      [profile] = await db
        .insert(profiles)
        .values({
          phone,
          fullName: parsed.data.fullName?.trim() || 'Customer',
          role: 'customer',
        })
        .returning();
    } else if (parsed.data.fullName?.trim() && profile.fullName === 'Customer') {
      [profile] = await db
        .update(profiles)
        .set({ fullName: parsed.data.fullName.trim(), updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();
    }

    const session = await createSession({
      role: 'customer',
      profileId: profile.id,
      displayName: profile.fullName,
      ttlHours: 72,
    });

    await writeAuditLog({
      actorType: 'customer',
      actorId: profile.id,
      actorName: profile.fullName,
      action: 'CUSTOMER_LOGIN',
      entityType: 'profile',
      entityId: profile.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'customer',
      user: {
        id: profile.id,
        displayName: profile.fullName,
        phone: profile.phone,
      },
    });
  } catch (err) {
    console.error('OTP verify error:', err);
    res.status(500).json({ error: 'Authentication failed. Please try again.' });
  }
});

// POST /api/auth/business/register
const registerBizSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  otpCode: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits.'),
  category: z.enum(['Cafe', 'Restaurant', 'Bakery', 'Salon', 'Supermarket', 'Retail', 'Other']),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().max(80).optional().default(''),
  logoUrl: z.string().max(750_000).optional().nullable(),
  planCode: z.enum(['starter', 'growth', 'pro']).optional().default('starter'),
  ownerStaffPin: z.string().trim().regex(/^\d{4,6}$/).optional().default('1234'),
});

publicRouter.post('/auth/business/register', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = registerBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required registration fields.' });
      return;
    }

    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please provide a valid mobile number.' });
      return;
    }

    const otpCheck = await consumeValidOtp(phone, 'business_register', parsed.data.otpCode);
    if (!otpCheck.ok) {
      res.status(401).json({ error: otpCheck.error });
      return;
    }

    const existingBiz = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.phone, phone))
      .limit(1);

    if (existingBiz[0]) {
      res.status(409).json({
        error: 'A business is already registered with this mobile number. Please sign in.',
      });
      return;
    }

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, parsed.data.planCode))
      .limit(1);

    if (!plan) {
      res.status(400).json({ error: 'Selected subscription plan is unavailable.' });
      return;
    }

    const safeLogo = sanitizeImageUrl(parsed.data.logoUrl);
    const bizCode = generateCode('MNP', 6);
    const slug = `${slugify(parsed.data.businessName)}-${bizCode.slice(-4).toLowerCase()}`;
    const qrTokenValue = generateOpaqueToken(24);

    const created = await db.transaction(async (tx) => {
      let [ownerProfile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.phone, phone))
        .limit(1);

      if (!ownerProfile) {
        [ownerProfile] = await tx
          .insert(profiles)
          .values({
            phone,
            fullName: parsed.data.ownerName,
            role: 'business_owner',
          })
          .returning();
      } else if (ownerProfile.role === 'customer') {
        [ownerProfile] = await tx
          .update(profiles)
          .set({ role: 'business_owner', fullName: parsed.data.ownerName, updatedAt: new Date() })
          .where(eq(profiles.id, ownerProfile.id))
          .returning();
      }

      const [biz] = await tx
        .insert(businesses)
        .values({
          businessCode: bizCode,
          slug,
          ownerProfileId: ownerProfile.id,
          name: parsed.data.businessName,
          ownerName: parsed.data.ownerName,
          phone,
          category: parsed.data.category,
          address: parsed.data.address,
          city: parsed.data.city,
          logoUrl: safeLogo,
          status: 'active',
          planCode: plan.code,
          businessQrToken: qrTokenValue,
        })
        .returning();

      await tx.insert(businessMembers).values({
        businessId: biz.id,
        profileId: ownerProfile.id,
        staffName: parsed.data.ownerName,
        staffCode: 'OWN-01',
        phone,
        role: 'owner',
        pinHash: hashSecret(parsed.data.ownerStaffPin),
        permissions: {
          canIssueStamps: true,
          canRedeemRewards: true,
          canViewCustomers: true,
          canManagePrograms: true,
        },
      });

      await tx.insert(loyaltyPrograms).values({
        businessId: biz.id,
        name: `${biz.name} Loyalty Card`,
        description: 'Collect stamps on every qualifying visit to unlock your reward.',
        stampsRequired: 9,
        rewardTitle:
          parsed.data.category === 'Cafe'
            ? 'Free Signature Beverage'
            : parsed.data.category === 'Bakery'
              ? 'Complimentary Artisan Treat'
              : parsed.data.category === 'Salon'
                ? 'Free Express Styling'
                : 'Complimentary Reward Voucher',
        rewardDescription: 'Show your unlocked card to staff during checkout to redeem.',
        stampIcon:
          parsed.data.category === 'Cafe'
            ? 'coffee'
            : parsed.data.category === 'Salon'
              ? 'scissors'
              : 'star',
        cardBackground: 'obsidian',
        expiryDays: 180,
        isDefault: true,
        isActive: true,
      });

      await tx.insert(qrTokens).values({
        businessId: biz.id,
        tokenType: 'business_enroll',
        tokenValue: qrTokenValue,
        tokenHash: hashToken(qrTokenValue),
      });

      const periodEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      await tx.insert(subscriptions).values({
        businessId: biz.id,
        planId: plan.id,
        billingCycle: 'monthly',
        status: 'trial',
        amountInr: plan.monthlyPriceInr,
        currentPeriodEnd: periodEnd,
      });

      return { biz, ownerProfile };
    });

    const session = await createSession({
      role: 'business_owner',
      profileId: created.ownerProfile.id,
      businessId: created.biz.id,
      displayName: created.biz.ownerName,
      ttlHours: 24,
    });

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: created.ownerProfile.id,
      actorName: created.biz.ownerName,
      businessId: created.biz.id,
      action: 'BUSINESS_REGISTERED',
      entityType: 'business',
      entityId: created.biz.id,
      metadata: { category: created.biz.category, planCode: plan.code },
      ipAddress: getClientIp(req),
    });

    await createNotification({
      recipientRole: 'super_admin',
      businessId: created.biz.id,
      title: 'New Business Registered',
      message: `${created.biz.name} (${created.biz.category}) joined on the ${plan.name} plan.`,
      type: 'system',
    });

    res.status(201).json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'business_owner',
      business: {
        id: created.biz.id,
        businessCode: created.biz.businessCode,
        name: created.biz.name,
        ownerName: created.biz.ownerName,
        phone: created.biz.phone,
        category: created.biz.category,
        planCode: created.biz.planCode,
        status: created.biz.status,
        businessQrToken: created.biz.businessQrToken,
      },
    });
  } catch (err) {
    console.error('Business registration error:', err);
    res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
  }
});

// POST /api/auth/business/login — ID & Password login (issued by Super Admin, no OTP)
const businessLoginSchema = z.object({
  businessCode: z.string().trim().min(3, 'Enter your Business ID.').max(24),
  password: z.string().min(4, 'Enter your password.').max(64),
});

publicRouter.post('/auth/business/login', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = businessLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter your Business ID and password.' });
      return;
    }

    const bizCode = parsed.data.businessCode.toUpperCase();
    const rateKey = `biz_login:${bizCode}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Business login temporarily locked due to repeated incorrect passwords.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.businessCode, bizCode))
      .limit(1);

    if (!biz) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect attempts. Login locked for 15 minutes.'
          : 'Invalid Business ID or password.',
      });
      return;
    }

    if (!biz.loginPasswordHash) {
      res.status(401).json({
        error: 'Login password not set yet. Ask Super Admin to assign your Business ID password.',
      });
      return;
    }

    if (!verifySecret(parsed.data.password, biz.loginPasswordHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect attempts. Login locked for 15 minutes.'
          : `Invalid Business ID or password. ${fail.remaining} attempts remaining.`,
      });
      return;
    }

    if (biz.status === 'suspended' || biz.status === 'rejected') {
      res.status(403).json({
        error: `Your business account is currently ${biz.status}. Contact MNPROJECTS support.`,
      });
      return;
    }

    await clearRateLimit(rateKey);

    const session = await createSession({
      role: 'business_owner',
      profileId: biz.ownerProfileId,
      businessId: biz.id,
      displayName: biz.ownerName,
      ttlHours: 24,
    });

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: biz.ownerProfileId,
      actorName: biz.ownerName,
      businessId: biz.id,
      action: 'BUSINESS_LOGIN',
      entityType: 'business',
      entityId: biz.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'business_owner',
      user: {
        displayName: biz.ownerName,
        phone: biz.phone,
        businessId: biz.id,
        businessCode: biz.businessCode,
        businessName: biz.name,
        status: biz.status,
      },
    });
  } catch (err) {
    console.error('Business login error:', err);
    res.status(500).json({ error: 'Business sign-in failed. Please try again.' });
  }
});

// POST /api/auth/staff/login — Business ID + Staff ID + Password (also accepts legacy pin field)
const staffLoginSchema = z.object({
  businessCode: z.string().trim().min(3).max(24),
  staffCode: z.string().trim().min(2).max(24),
  password: z.string().min(4).max(64).optional(),
  pin: z.string().min(4).max(64).optional(),
});

publicRouter.post('/auth/staff/login', async (req, res) => {
  try {
    const parsed = staffLoginSchema.safeParse(req.body);
    const secret = (parsed.success ? (parsed.data.password ?? parsed.data.pin ?? '') : '').trim();
    if (!parsed.success || secret.length < 4) {
      res.status(400).json({ error: 'Enter Business ID, Staff ID, and password (min 4 characters).' });
      return;
    }
    const bizCode = parsed.data.businessCode.toUpperCase();
    const staffCode = parsed.data.staffCode.toUpperCase();
    const rateKey = `staff:${bizCode}:${staffCode}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Staff login temporarily locked due to repeated incorrect passwords.',
        lockedUntil: limit.lockedUntil,
      });
      return;
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.businessCode, bizCode))
      .limit(1);

    if (!biz || biz.status !== 'active') {
      await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({ error: 'Invalid credentials or business account inactive.' });
      return;
    }

    const [member] = await db
      .select()
      .from(businessMembers)
      .where(
        and(eq(businessMembers.businessId, biz.id), eq(businessMembers.staffCode, staffCode)),
      )
      .limit(1);

    if (!member || !member.isActive || !verifySecret(secret, member.pinHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil
          ? 'Too many incorrect attempts. Account locked for 15 minutes.'
          : `Invalid Staff ID or password. ${fail.remaining} attempts remaining.`,
      });
      return;
    }

    await clearRateLimit(rateKey);
    await db
      .update(businessMembers)
      .set({ lastActiveAt: new Date() })
      .where(eq(businessMembers.id, member.id));

    const session = await createSession({
      role: 'staff',
      profileId: member.profileId,
      businessId: biz.id,
      staffMemberId: member.id,
      displayName: member.staffName,
      ttlHours: 16,
    });

    await writeAuditLog({
      actorType: 'staff',
      actorId: member.id,
      actorName: member.staffName,
      businessId: biz.id,
      action: 'STAFF_LOGIN',
      entityType: 'business_member',
      entityId: member.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'staff',
      staff: {
        id: member.id,
        staffName: member.staffName,
        staffCode: member.staffCode,
        role: member.role,
        permissions: member.permissions,
        businessId: biz.id,
        businessCode: biz.businessCode,
        businessName: biz.name,
      },
    });
  } catch (err) {
    console.error('Staff login error:', err);
    res.status(500).json({ error: 'Staff sign-in failed.' });
  }
});

// POST /api/auth/logout
publicRouter.post('/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) await revokeSessionByToken(token);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

// GET /api/auth/me
publicRouter.get(
  '/auth/me',
  requireRole('super_admin', 'business_owner', 'staff', 'customer'),
  async (req: AuthedRequest, res) => {
    res.json({ session: req.session });
  },
);
