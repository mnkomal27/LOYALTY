import { Router } from 'express';
import { and, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  businesses,
  businessMembers,
  customers,
  loyaltyCards,
  loyaltyPrograms,
  qrTokens,
  rewardRedemptions,
  stampTransactions,
} from '../../db/schema.ts';
import { hashSecret, hashToken, requireRole, type AuthedRequest } from '../../middleware/auth.ts';
import {
  createNotification,
  generateCode,
  generateOpaqueToken,
  getClientIp,
  normalizeIndianPhone,
  writeAuditLog,
} from '../utils.ts';

export const scannerRouter = Router();

// Only authenticated business owners and authorized staff can scan & issue stamps
scannerRouter.use('/scanner', requireRole('business_owner', 'staff'));

async function getCallerPermissions(req: AuthedRequest) {
  if (req.session!.role === 'business_owner') {
    return {
      staffMemberId: null,
      canIssueStamps: true,
      canRedeemRewards: true,
      displayName: req.session!.displayName,
    };
  }
  const [member] = await db
    .select()
    .from(businessMembers)
    .where(
      and(
        eq(businessMembers.id, req.session!.staffMemberId!),
        eq(businessMembers.businessId, req.session!.businessId!),
        eq(businessMembers.isActive, true),
      ),
    )
    .limit(1);

  if (!member) return null;
  return {
    staffMemberId: member.id,
    canIssueStamps: Boolean(member.permissions?.canIssueStamps),
    canRedeemRewards: Boolean(member.permissions?.canRedeemRewards),
    displayName: member.staffName,
  };
}

// Recompute card stamp totals atomically from stamp_transactions ledger
async function recalculateCardStamps(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  cardId: string,
) {
  const [card] = await tx
    .select()
    .from(loyaltyCards)
    .where(eq(loyaltyCards.id, cardId))
    .limit(1);

  if (!card) return null;

  const [program] = await tx
    .select({ stampsRequired: loyaltyPrograms.stampsRequired })
    .from(loyaltyPrograms)
    .where(eq(loyaltyPrograms.id, card.programId))
    .limit(1);

  const stampsRequired = Math.max(1, program?.stampsRequired ?? 9);

  const [agg] = await tx
    .select({
      total: sql<number>`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
    })
    .from(stampTransactions)
    .where(eq(stampTransactions.cardId, cardId));

  const totalEarned = Math.max(0, agg?.total ?? 0);
  const totalRewardsEarned = Math.floor(totalEarned / stampsRequired);
  const rewardsAvailable = Math.max(0, totalRewardsEarned - card.rewardsRedeemed);
  const currentStamps = totalEarned % stampsRequired;

  const [updated] = await tx
    .update(loyaltyCards)
    .set({
      currentStamps,
      lifetimeStamps: totalEarned,
      rewardsAvailable,
      updatedAt: new Date(),
    })
    .where(eq(loyaltyCards.id, cardId))
    .returning();

  return updated;
}

// POST /api/scanner/resolve — validates opaque customer QR token server-side
const resolveSchema = z.object({
  qrToken: z.string().trim().min(10).max(256),
});

scannerRouter.post('/scanner/resolve', async (req: AuthedRequest, res) => {
  try {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid QR code payload.' });
      return;
    }

    const perms = await getCallerPermissions(req);
    if (!perms) {
      res.status(403).json({ error: 'Staff account is inactive or unauthorized.' });
      return;
    }

    const tokenHash = hashToken(parsed.data.qrToken);
    const bizId = req.session!.businessId!;

    const [tokenRow] = await db
      .select()
      .from(qrTokens)
      .where(
        and(eq(qrTokens.tokenHash, tokenHash), eq(qrTokens.tokenType, 'customer_card')),
      )
      .limit(1);

    if (!tokenRow) {
      res.status(404).json({ error: 'Customer QR code not recognized.' });
      return;
    }
    if (tokenRow.businessId !== bizId) {
      res.status(403).json({ error: 'This loyalty card belongs to a different business.' });
      return;
    }
    if (tokenRow.isRevoked) {
      res.status(403).json({ error: 'This QR token has been revoked. Ask the customer to refresh their card.' });
      return;
    }
    if (tokenRow.expiresAt && tokenRow.expiresAt.getTime() < Date.now()) {
      res.status(403).json({ error: 'This loyalty card has expired.' });
      return;
    }

    await db
      .update(qrTokens)
      .set({ lastScannedAt: new Date() })
      .where(eq(qrTokens.id, tokenRow.id));

    const [card] = await db
      .select()
      .from(loyaltyCards)
      .where(eq(loyaltyCards.id, tokenRow.cardId!))
      .limit(1);

    if (!card) {
      res.status(404).json({ error: 'Loyalty card record not found.' });
      return;
    }

    const [customer] = await db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        fullName: customers.fullName,
        phone: customers.phone,
        totalVisits: customers.totalVisits,
        walletPinHash: customers.walletPinHash,
      })
      .from(customers)
      .where(eq(customers.id, card.customerId))
      .limit(1);

    const [program] = await db
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.id, card.programId))
      .limit(1);

    const [bizRow] = await db
      .select({ maxStampsPerScan: businesses.maxStampsPerScan })
      .from(businesses)
      .where(eq(businesses.id, bizId))
      .limit(1);

    const recentStamps = await db
      .select({
        id: stampTransactions.id,
        cardId: stampTransactions.cardId,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        billReference: stampTransactions.billReference,
        note: stampTransactions.note,
        issuedByName: stampTransactions.issuedByName,
        createdAt: stampTransactions.createdAt,
      })
      .from(stampTransactions)
      .where(and(eq(stampTransactions.cardId, card.id), eq(stampTransactions.businessId, bizId)))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(30);

    const safeCustomer = customer
      ? {
          id: customer.id,
          customerCode: customer.customerCode,
          fullName: customer.fullName,
          phone: customer.phone,
          totalVisits: customer.totalVisits,
          hasWalletPin: Boolean(customer.walletPinHash),
        }
      : null;

    res.json({
      tokenId: tokenRow.id,
      card,
      customer: safeCustomer,
      program,
      stamps: recentStamps,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      staffPermissions: {
        canIssueStamps: perms.canIssueStamps,
        canRedeemRewards: perms.canRedeemRewards,
      },
    });
  } catch (err) {
    console.error('QR resolve error:', err);
    res.status(500).json({ error: 'Failed to validate QR code.' });
  }
});

// POST /api/scanner/stamp — atomic PostgreSQL transaction with idempotency protection
const stampSchema = z.object({
  qrToken: z.string().trim().min(10).max(256),
  stamps: z.number().int().min(1).max(25).default(1),
  purchaseAmountInr: z.number().int().min(0).max(10_000_000).default(0),
  billReference: z.string().trim().max(80).optional().default(''),
  note: z.string().trim().max(240).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(128),
});

scannerRouter.post('/scanner/stamp', async (req: AuthedRequest, res) => {
  try {
    const parsed = stampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stamp request parameters.' });
      return;
    }

    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to issue stamps.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const tokenHash = hashToken(parsed.data.qrToken);

    // Duplicate transaction guard
    const existingTx = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.idempotencyKey, parsed.data.idempotencyKey))
      .limit(1);

    if (existingTx[0]) {
      res.status(409).json({
        error: 'Duplicate transaction prevented. This stamp request was already processed.',
        referenceCode: existingTx[0].referenceCode,
      });
      return;
    }

    const outcome = await db.transaction(async (tx) => {
      const [tokenRow] = await tx
        .select()
        .from(qrTokens)
        .where(
          and(
            eq(qrTokens.tokenHash, tokenHash),
            eq(qrTokens.businessId, bizId),
            eq(qrTokens.tokenType, 'customer_card'),
            eq(qrTokens.isRevoked, false),
          ),
        )
        .limit(1);

      if (!tokenRow || !tokenRow.cardId) {
        return { error: 'Invalid or revoked QR token.', status: 403 as const };
      }

      // Lock card row via update/select inside transaction
      const [card] = await tx
        .select()
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.id, tokenRow.cardId), eq(loyaltyCards.businessId, bizId)))
        .limit(1);

      if (!card || card.status !== 'active') {
        return { error: 'Loyalty card is inactive or frozen.', status: 403 as const };
      }

      const [program] = await tx
        .select()
        .from(loyaltyPrograms)
        .where(eq(loyaltyPrograms.id, card.programId))
        .limit(1);

      if (!program) {
        return { error: 'Loyalty program not found.', status: 404 as const };
      }

      const [bizRow] = await tx
        .select({ maxStampsPerScan: businesses.maxStampsPerScan })
        .from(businesses)
        .where(eq(businesses.id, bizId))
        .limit(1);

      const maxStampsAllowed = bizRow?.maxStampsPerScan ?? 5;
      if (req.session!.role === 'staff' && parsed.data.stamps > maxStampsAllowed) {
        return {
          error: `Maximum ${maxStampsAllowed} stamp(s) allowed per scan (configured by Super Admin).`,
          status: 400 as const,
        };
      }

      // Detect suspicious burst (> max(5, maxStampsAllowed) stamps in 10 minutes on the same card)
      const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1000);
      const [recentBurst] = await tx
        .select({ total: sql<number>`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int` })
        .from(stampTransactions)
        .where(
          and(
            eq(stampTransactions.cardId, card.id),
            gte(stampTransactions.createdAt, tenMinsAgo),
          ),
        );
      const suspiciousFlag =
        (recentBurst?.total ?? 0) + parsed.data.stamps > Math.max(5, maxStampsAllowed);

      const totalAfter = card.currentStamps + parsed.data.stamps;
      const newlyUnlocked = Math.floor(totalAfter / program.stampsRequired);
      const remainderStamps = totalAfter % program.stampsRequired;

      const [updatedCard] = await tx
        .update(loyaltyCards)
        .set({
          currentStamps: remainderStamps,
          lifetimeStamps: card.lifetimeStamps + parsed.data.stamps,
          rewardsAvailable: card.rewardsAvailable + newlyUnlocked,
          updatedAt: new Date(),
        })
        .where(eq(loyaltyCards.id, card.id))
        .returning();

      await tx
        .update(customers)
        .set({
          totalVisits: sql`${customers.totalVisits} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, card.customerId));

      const [txRow] = await tx
        .insert(stampTransactions)
        .values({
          referenceCode: generateCode('TXN', 8),
          idempotencyKey: parsed.data.idempotencyKey,
          businessId: bizId,
          cardId: card.id,
          customerId: card.customerId,
          programId: program.id,
          staffMemberId: perms.staffMemberId,
          issuedByName: perms.displayName,
          stampsDelta: parsed.data.stamps,
          purchaseAmountInr: parsed.data.purchaseAmountInr,
          billReference: parsed.data.billReference,
          note: parsed.data.note,
          qrTokenId: tokenRow.id,
          suspiciousFlag,
        })
        .returning();

      return {
        status: 200 as const,
        updatedCard,
        transaction: txRow,
        newlyUnlocked,
        rewardTitle: program.rewardTitle,
        stampsRequired: program.stampsRequired,
        suspiciousFlag,
      };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    await createNotification({
      businessId: bizId,
      customerId: outcome.updatedCard.customerId,
      recipientRole: 'customer',
      title: outcome.newlyUnlocked > 0 ? 'Reward Unlocked' : 'New Stamp Earned',
      message:
        outcome.newlyUnlocked > 0
          ? `Congratulations! You unlocked ${outcome.rewardTitle}. Show your card to redeem.`
          : `You earned ${parsed.data.stamps} stamp(s). Progress: ${outcome.updatedCard.currentStamps}/${outcome.stampsRequired}.`,
      type: outcome.newlyUnlocked > 0 ? 'reward_unlocked' : 'stamp',
    });

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: outcome.suspiciousFlag ? 'STAMP_ISSUED_FLAGGED' : 'STAMP_ISSUED',
      entityType: 'stamp_transaction',
      entityId: outcome.transaction.id,
      metadata: {
        stamps: parsed.data.stamps,
        newlyUnlocked: outcome.newlyUnlocked,
        referenceCode: outcome.transaction.referenceCode,
      },
      ipAddress: getClientIp(req),
    });

    res.json({
      success: true,
      card: outcome.updatedCard,
      transaction: outcome.transaction,
      newlyUnlocked: outcome.newlyUnlocked,
      rewardTitle: outcome.rewardTitle,
    });
  } catch (err) {
    console.error('Stamp transaction error:', err);
    res.status(500).json({ error: 'Unable to record stamp transaction.' });
  }
});

// POST /api/scanner/redeem — atomic reward redemption
const redeemSchema = z.object({
  qrToken: z.string().trim().min(10).max(256),
  note: z.string().trim().max(240).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(128),
});

scannerRouter.post('/scanner/redeem', async (req: AuthedRequest, res) => {
  try {
    const parsed = redeemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid redemption request.' });
      return;
    }

    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canRedeemRewards) {
      res.status(403).json({ error: 'You do not have permission to redeem rewards.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const tokenHash = hashToken(parsed.data.qrToken);

    const existing = await db
      .select()
      .from(rewardRedemptions)
      .where(eq(rewardRedemptions.idempotencyKey, parsed.data.idempotencyKey))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({
        error: 'Duplicate redemption prevented. This reward was already processed.',
      });
      return;
    }

    const outcome = await db.transaction(async (tx) => {
      const [tokenRow] = await tx
        .select()
        .from(qrTokens)
        .where(
          and(
            eq(qrTokens.tokenHash, tokenHash),
            eq(qrTokens.businessId, bizId),
            eq(qrTokens.isRevoked, false),
          ),
        )
        .limit(1);

      if (!tokenRow || !tokenRow.cardId) {
        return { error: 'Invalid or revoked QR token.', status: 403 as const };
      }

      const [card] = await tx
        .select()
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.id, tokenRow.cardId), eq(loyaltyCards.businessId, bizId)))
        .limit(1);

      if (!card || card.rewardsAvailable < 1) {
        return { error: 'No available rewards to redeem on this card.', status: 400 as const };
      }

      const [program] = await tx
        .select()
        .from(loyaltyPrograms)
        .where(eq(loyaltyPrograms.id, card.programId))
        .limit(1);

      const [updatedCard] = await tx
        .update(loyaltyCards)
        .set({
          rewardsAvailable: sql`${loyaltyCards.rewardsAvailable} - 1`,
          rewardsRedeemed: sql`${loyaltyCards.rewardsRedeemed} + 1`,
          updatedAt: new Date(),
        })
        .where(and(eq(loyaltyCards.id, card.id), sql`${loyaltyCards.rewardsAvailable} >= 1`))
        .returning();

      if (!updatedCard) {
        return { error: 'Reward balance changed. Please re-scan the card.', status: 409 as const };
      }

      const [redemption] = await tx
        .insert(rewardRedemptions)
        .values({
          referenceCode: generateCode('RWD', 8),
          idempotencyKey: parsed.data.idempotencyKey,
          businessId: bizId,
          cardId: card.id,
          customerId: card.customerId,
          programId: card.programId,
          staffMemberId: perms.staffMemberId,
          redeemedByName: perms.displayName,
          rewardTitle: program?.rewardTitle ?? 'Loyalty Reward',
          note: parsed.data.note,
        })
        .returning();

      return { status: 200 as const, updatedCard, redemption };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    await createNotification({
      businessId: bizId,
      customerId: outcome.updatedCard.customerId,
      recipientRole: 'customer',
      title: 'Reward Redeemed',
      message: `Redeemed ${outcome.redemption.rewardTitle} (Ref: ${outcome.redemption.referenceCode}).`,
      type: 'reward_redeemed',
    });

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'REWARD_REDEEMED',
      entityType: 'reward_redemption',
      entityId: outcome.redemption.id,
      metadata: { referenceCode: outcome.redemption.referenceCode },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, card: outcome.updatedCard, redemption: outcome.redemption });
  } catch (err) {
    console.error('Reward redeem error:', err);
    res.status(500).json({ error: 'Unable to redeem reward.' });
  }
});

// POST /api/scanner/revoke-token — revoke & reissue a customer's QR token
scannerRouter.post('/scanner/revoke-token', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const cardId = typeof req.body?.cardId === 'string' ? req.body.cardId : '';
    if (!cardId) {
      res.status(400).json({ error: 'cardId is required.' });
      return;
    }

    const newToken = generateOpaqueToken(24);
    await db.transaction(async (tx) => {
      await tx
        .update(qrTokens)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(
          and(
            eq(qrTokens.cardId, cardId),
            eq(qrTokens.businessId, bizId),
            eq(qrTokens.isRevoked, false),
          ),
        );

      await tx.insert(qrTokens).values({
        businessId: bizId,
        cardId,
        tokenType: 'customer_card',
        tokenValue: newToken,
        tokenHash: hashToken(newToken),
      });
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Revoke token error:', err);
    res.status(500).json({ error: 'Failed to revoke QR token.' });
  }
});

// GET /api/scanner/programs — active programs + stamp cap for staff & owner
scannerRouter.get('/scanner/programs', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [bizRow] = await db
      .select({ maxStampsPerScan: businesses.maxStampsPerScan, name: businesses.name })
      .from(businesses)
      .where(eq(businesses.id, bizId))
      .limit(1);

    const programs = await db
      .select()
      .from(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.businessId, bizId), eq(loyaltyPrograms.isActive, true)))
      .orderBy(desc(loyaltyPrograms.isDefault), desc(loyaltyPrograms.createdAt));

    res.json({
      programs,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      businessName: bizRow?.name ?? '',
    });
  } catch (err) {
    console.error('Scanner programs error:', err);
    res.status(500).json({ error: 'Failed to load loyalty programs.' });
  }
});

// GET /api/scanner/customers?q=... — list customers + cards (zero PIN hashes leaked)
scannerRouter.get('/scanner/customers', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const rows = await db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        fullName: customers.fullName,
        phone: customers.phone,
        totalVisits: customers.totalVisits,
        createdAt: customers.createdAt,
        walletPinHash: customers.walletPinHash,
      })
      .from(customers)
      .where(
        q
          ? and(
              eq(customers.businessId, bizId),
              or(
                ilike(customers.fullName, `%${q}%`),
                ilike(customers.phone, `%${q}%`),
                ilike(customers.customerCode, `%${q}%`),
              ),
            )
          : eq(customers.businessId, bizId),
      )
      .orderBy(desc(customers.updatedAt))
      .limit(60);

    const custIds = rows.map((r) => r.id);
    const cards = custIds.length
      ? await db
          .select({
            id: loyaltyCards.id,
            cardNumber: loyaltyCards.cardNumber,
            customerId: loyaltyCards.customerId,
            programId: loyaltyCards.programId,
            currentStamps: loyaltyCards.currentStamps,
            lifetimeStamps: loyaltyCards.lifetimeStamps,
            rewardsAvailable: loyaltyCards.rewardsAvailable,
            rewardsRedeemed: loyaltyCards.rewardsRedeemed,
            status: loyaltyCards.status,
            programName: loyaltyPrograms.name,
            stampsRequired: loyaltyPrograms.stampsRequired,
            rewardTitle: loyaltyPrograms.rewardTitle,
            cardBackground: loyaltyPrograms.cardBackground,
          })
          .from(loyaltyCards)
          .innerJoin(loyaltyPrograms, eq(loyaltyCards.programId, loyaltyPrograms.id))
          .where(and(eq(loyaltyCards.businessId, bizId), inArray(loyaltyCards.customerId, custIds)))
      : [];

    const cardIds = cards.map((c) => c.id);
    const tokens = cardIds.length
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
    for (const t of tokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }

    const cardsByCust = new Map<string, Array<(typeof cards)[number] & { qrToken: string }>>();
    for (const c of cards) {
      const list = cardsByCust.get(c.customerId) ?? [];
      list.push({ ...c, qrToken: tokMap.get(c.id) ?? '' });
      cardsByCust.set(c.customerId, list);
    }

    res.json({
      customers: rows.map(({ walletPinHash, ...safe }) => ({
        ...safe,
        hasWalletPin: Boolean(walletPinHash),
        cards: cardsByCust.get(safe.id) ?? [],
      })),
    });
  } catch (err) {
    console.error('Scanner customers error:', err);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

// POST /api/scanner/customers — staff or owner issues a personal stamp card with a 6-digit security PIN
const issueCardSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter customer full name.').max(100),
  phone: z.string().trim().min(8, 'Enter valid mobile number.').max(20),
  programId: z.string().uuid().optional(),
  securityPin: z.string().trim().regex(/^\d{6}$/, 'Security PIN must be exactly 6 digits.'),
});

scannerRouter.post('/scanner/customers', async (req: AuthedRequest, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to issue customer stamp cards.' });
      return;
    }

    const parsed = issueCardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Provide customer name, valid phone, and 6-digit security PIN.',
      });
      return;
    }

    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const [program] = await db
      .select()
      .from(loyaltyPrograms)
      .where(
        parsed.data.programId
          ? and(eq(loyaltyPrograms.id, parsed.data.programId), eq(loyaltyPrograms.businessId, bizId))
          : and(eq(loyaltyPrograms.businessId, bizId), eq(loyaltyPrograms.isActive, true)),
      )
      .orderBy(desc(loyaltyPrograms.isDefault))
      .limit(1);

    if (!program) {
      res.status(400).json({ error: 'No active loyalty card program found for this business.' });
      return;
    }

    const pinHash = hashSecret(parsed.data.securityPin);

    const created = await db.transaction(async (tx) => {
      let [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.businessId, bizId), eq(customers.phone, phone)))
        .limit(1);

      if (!cust) {
        [cust] = await tx
          .insert(customers)
          .values({
            customerCode: generateCode('CST', 6),
            businessId: bizId,
            fullName: parsed.data.fullName,
            phone,
            walletPinHash: pinHash,
          })
          .returning();
      } else {
        [cust] = await tx
          .update(customers)
          .set({
            fullName: parsed.data.fullName,
            walletPinHash: pinHash,
            updatedAt: new Date(),
          })
          .where(eq(customers.id, cust.id))
          .returning();
      }

      let [card] = await tx
        .select()
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.customerId, cust.id), eq(loyaltyCards.programId, program.id)))
        .limit(1);

      let cardQrToken = '';
      if (!card) {
        const expiresAt = new Date(Date.now() + program.expiryDays * 24 * 60 * 60 * 1000);
        [card] = await tx
          .insert(loyaltyCards)
          .values({
            cardNumber: generateCode('CRD', 8),
            businessId: bizId,
            customerId: cust.id,
            programId: program.id,
            expiresAt,
          })
          .returning();

        cardQrToken = generateOpaqueToken(24);
        await tx.insert(qrTokens).values({
          businessId: bizId,
          cardId: card.id,
          tokenType: 'customer_card',
          tokenValue: cardQrToken,
          tokenHash: hashToken(cardQrToken),
          expiresAt,
        });
      } else {
        const [activeTok] = await tx
          .select({ tokenValue: qrTokens.tokenValue })
          .from(qrTokens)
          .where(
            and(
              eq(qrTokens.cardId, card.id),
              eq(qrTokens.tokenType, 'customer_card'),
              eq(qrTokens.isRevoked, false),
            ),
          )
          .orderBy(desc(qrTokens.createdAt))
          .limit(1);

        if (activeTok) {
          cardQrToken = activeTok.tokenValue;
        } else {
          cardQrToken = generateOpaqueToken(24);
          await tx.insert(qrTokens).values({
            businessId: bizId,
            cardId: card.id,
            tokenType: 'customer_card',
            tokenValue: cardQrToken,
            tokenHash: hashToken(cardQrToken),
            expiresAt: card.expiresAt,
          });
        }
      }

      return { cust, card, qrToken: cardQrToken };
    });

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'CUSTOMER_CARD_ISSUED',
      entityType: 'loyalty_card',
      entityId: created.card.id,
      metadata: { programId: program.id, customerCode: created.cust.customerCode },
      ipAddress: getClientIp(req),
    });

    const { walletPinHash: _pin, ...safeCust } = created.cust;
    res.status(201).json({
      customer: { ...safeCust, hasWalletPin: Boolean(_pin) },
      card: created.card,
      program,
      qrToken: created.qrToken,
    });
  } catch (err) {
    console.error('Issue customer card error:', err);
    res.status(500).json({ error: 'Unable to issue stamp card right now.' });
  }
});

// PATCH /api/scanner/customers/:id/pin — set/reset customer's 6-digit security PIN
const updateCustomerPinSchema = z.object({
  securityPin: z.string().trim().regex(/^\d{6}$/, 'Security PIN must be exactly 6 digits.'),
});

scannerRouter.patch('/scanner/customers/:id/pin', async (req: AuthedRequest, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to update customer security PINs.' });
      return;
    }

    const parsed = updateCustomerPinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Security PIN must be exactly 6 digits.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const [updated] = await db
      .update(customers)
      .set({ walletPinHash: hashSecret(parsed.data.securityPin), updatedAt: new Date() })
      .where(and(eq(customers.id, req.params.id), eq(customers.businessId, bizId)))
      .returning({
        id: customers.id,
        fullName: customers.fullName,
        customerCode: customers.customerCode,
      });

    if (!updated) {
      res.status(404).json({ error: 'Customer not found in this business.' });
      return;
    }

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'CUSTOMER_PIN_UPDATED',
      entityType: 'customer',
      entityId: updated.id,
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, customer: { ...updated, hasWalletPin: true } });
  } catch (err) {
    console.error('Update customer PIN error:', err);
    res.status(500).json({ error: 'Unable to update customer security PIN.' });
  }
});

// GET /api/scanner/cards/:cardId/stamps — stamp transaction ledger for a card
scannerRouter.get('/scanner/cards/:cardId/stamps', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [card] = await db
      .select()
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.id, req.params.cardId), eq(loyaltyCards.businessId, bizId)))
      .limit(1);

    if (!card) {
      res.status(404).json({ error: 'Loyalty card not found.' });
      return;
    }

    const [program] = await db
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.id, card.programId))
      .limit(1);

    const [bizRow] = await db
      .select({ maxStampsPerScan: businesses.maxStampsPerScan })
      .from(businesses)
      .where(eq(businesses.id, bizId))
      .limit(1);

    const stamps = await db
      .select({
        id: stampTransactions.id,
        cardId: stampTransactions.cardId,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        billReference: stampTransactions.billReference,
        note: stampTransactions.note,
        issuedByName: stampTransactions.issuedByName,
        createdAt: stampTransactions.createdAt,
      })
      .from(stampTransactions)
      .where(and(eq(stampTransactions.cardId, card.id), eq(stampTransactions.businessId, bizId)))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(50);

    const redemptions = await db
      .select({
        id: rewardRedemptions.id,
        referenceCode: rewardRedemptions.referenceCode,
        rewardTitle: rewardRedemptions.rewardTitle,
        redeemedByName: rewardRedemptions.redeemedByName,
        createdAt: rewardRedemptions.createdAt,
      })
      .from(rewardRedemptions)
      .where(and(eq(rewardRedemptions.cardId, card.id), eq(rewardRedemptions.businessId, bizId)))
      .orderBy(desc(rewardRedemptions.createdAt))
      .limit(30);

    res.json({
      card,
      program,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      stamps,
      redemptions,
    });
  } catch (err) {
    console.error('Card stamps fetch error:', err);
    res.status(500).json({ error: 'Unable to load stamp history.' });
  }
});

// POST /api/scanner/customers/:id/stamps — manually add stamps for a customer
const addCustomerStampSchema = z.object({
  cardId: z.string().uuid().optional(),
  stamps: z.number().int().min(1).max(25).default(1),
  purchaseAmountInr: z.number().int().min(0).max(10_000_000).default(0),
  billReference: z.string().trim().max(80).optional().default(''),
  note: z.string().trim().max(240).optional().default(''),
});

scannerRouter.post('/scanner/customers/:id/stamps', async (req: AuthedRequest, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to add stamps.' });
      return;
    }

    const parsed = addCustomerStampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stamp details.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const outcome = await db.transaction(async (tx) => {
      const [bizRow] = await tx
        .select({ maxStampsPerScan: businesses.maxStampsPerScan })
        .from(businesses)
        .where(eq(businesses.id, bizId))
        .limit(1);

      const maxAllowed = bizRow?.maxStampsPerScan ?? 5;
      if (req.session!.role === 'staff' && parsed.data.stamps > maxAllowed) {
        return {
          error: `Maximum ${maxAllowed} stamp(s) allowed per entry (configured by Super Admin).`,
          status: 400 as const,
        };
      }

      const [card] = await tx
        .select()
        .from(loyaltyCards)
        .where(
          parsed.data.cardId
            ? and(
                eq(loyaltyCards.id, parsed.data.cardId),
                eq(loyaltyCards.customerId, req.params.id),
                eq(loyaltyCards.businessId, bizId),
              )
            : and(eq(loyaltyCards.customerId, req.params.id), eq(loyaltyCards.businessId, bizId)),
        )
        .limit(1);

      if (!card) {
        return { error: 'Loyalty card not found for this customer.', status: 404 as const };
      }

      const [txRow] = await tx
        .insert(stampTransactions)
        .values({
          referenceCode: generateCode('TXN', 8),
          idempotencyKey: `man_${generateOpaqueToken(12)}`,
          businessId: bizId,
          cardId: card.id,
          customerId: card.customerId,
          programId: card.programId,
          staffMemberId: perms.staffMemberId,
          issuedByName: perms.displayName,
          stampsDelta: parsed.data.stamps,
          purchaseAmountInr: parsed.data.purchaseAmountInr,
          billReference: parsed.data.billReference,
          note: parsed.data.note,
        })
        .returning();

      await tx
        .update(customers)
        .set({
          totalVisits: sql`${customers.totalVisits} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, card.customerId));

      const updatedCard = await recalculateCardStamps(tx, card.id);
      return { status: 201 as const, card: updatedCard, transaction: txRow };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'STAMP_ISSUED',
      entityType: 'stamp_transaction',
      entityId: outcome.transaction.id,
      metadata: { stamps: parsed.data.stamps, referenceCode: outcome.transaction.referenceCode },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ success: true, card: outcome.card, transaction: outcome.transaction });
  } catch (err) {
    console.error('Add customer stamp error:', err);
    res.status(500).json({ error: 'Unable to add stamp transaction.' });
  }
});

// PATCH /api/scanner/stamps/:txId — edit an existing stamp transaction & recalculate card
const editStampSchema = z.object({
  stampsDelta: z.number().int().min(1).max(25).optional(),
  purchaseAmountInr: z.number().int().min(0).max(10_000_000).optional(),
  billReference: z.string().trim().max(80).optional(),
  note: z.string().trim().max(240).optional(),
});

scannerRouter.patch('/scanner/stamps/:txId', async (req: AuthedRequest, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to edit stamp details.' });
      return;
    }

    const parsed = editStampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stamp edit values.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(stampTransactions)
        .where(and(eq(stampTransactions.id, req.params.txId), eq(stampTransactions.businessId, bizId)))
        .limit(1);

      if (!existing) {
        return { error: 'Stamp transaction not found.', status: 404 as const };
      }

      if (typeof parsed.data.stampsDelta === 'number' && req.session!.role === 'staff') {
        const [bizRow] = await tx
          .select({ maxStampsPerScan: businesses.maxStampsPerScan })
          .from(businesses)
          .where(eq(businesses.id, bizId))
          .limit(1);
        const maxAllowed = bizRow?.maxStampsPerScan ?? 5;
        if (parsed.data.stampsDelta > maxAllowed) {
          return {
            error: `Staff can set up to ${maxAllowed} stamp(s) per transaction (configured by Super Admin).`,
            status: 400 as const,
          };
        }
      }

      const [updatedTx] = await tx
        .update(stampTransactions)
        .set({
          ...(typeof parsed.data.stampsDelta === 'number' ? { stampsDelta: parsed.data.stampsDelta } : {}),
          ...(typeof parsed.data.purchaseAmountInr === 'number'
            ? { purchaseAmountInr: parsed.data.purchaseAmountInr }
            : {}),
          ...(typeof parsed.data.billReference === 'string'
            ? { billReference: parsed.data.billReference }
            : {}),
          ...(typeof parsed.data.note === 'string' ? { note: parsed.data.note } : {}),
        })
        .where(eq(stampTransactions.id, existing.id))
        .returning();

      const updatedCard = await recalculateCardStamps(tx, existing.cardId);
      return { status: 200 as const, transaction: updatedTx, card: updatedCard };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'STAMP_UPDATED',
      entityType: 'stamp_transaction',
      entityId: outcome.transaction.id,
      metadata: {
        stampsDelta: outcome.transaction.stampsDelta,
        referenceCode: outcome.transaction.referenceCode,
      },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, transaction: outcome.transaction, card: outcome.card });
  } catch (err) {
    console.error('Edit stamp error:', err);
    res.status(500).json({ error: 'Unable to update stamp entry.' });
  }
});

// DELETE /api/scanner/stamps/:txId — delete a stamp transaction & recalculate card
scannerRouter.delete('/scanner/stamps/:txId', async (req: AuthedRequest, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: 'You do not have permission to delete stamp details.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const outcome = await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(stampTransactions)
        .where(and(eq(stampTransactions.id, req.params.txId), eq(stampTransactions.businessId, bizId)))
        .returning();

      if (!deleted) {
        return { error: 'Stamp transaction not found.', status: 404 as const };
      }

      await tx
        .update(customers)
        .set({
          totalVisits: sql`GREATEST(${customers.totalVisits} - 1, 0)`,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, deleted.customerId));

      const updatedCard = await recalculateCardStamps(tx, deleted.cardId);
      return { status: 200 as const, deleted, card: updatedCard };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    await writeAuditLog({
      actorType: req.session!.role === 'staff' ? 'staff' : 'business_owner',
      actorId: perms.staffMemberId ?? req.session!.profileId ?? 'owner',
      actorName: perms.displayName,
      businessId: bizId,
      action: 'STAMP_DELETED',
      entityType: 'stamp_transaction',
      entityId: outcome.deleted.id,
      metadata: {
        referenceCode: outcome.deleted.referenceCode,
        stampsDelta: outcome.deleted.stampsDelta,
      },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, card: outcome.card });
  } catch (err) {
    console.error('Delete stamp error:', err);
    res.status(500).json({ error: 'Unable to delete stamp entry.' });
  }
});

// GET /api/scanner/recent — staff's recent actions
scannerRouter.get('/scanner/recent', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const rows = await db
      .select({
        id: stampTransactions.id,
        cardId: stampTransactions.cardId,
        customerId: stampTransactions.customerId,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        billReference: stampTransactions.billReference,
        note: stampTransactions.note,
        issuedByName: stampTransactions.issuedByName,
        createdAt: stampTransactions.createdAt,
        customerName: customers.fullName,
      })
      .from(stampTransactions)
      .innerJoin(customers, eq(stampTransactions.customerId, customers.id))
      .where(eq(stampTransactions.businessId, bizId))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(20);

    res.json({ recent: rows });
  } catch (err) {
    console.error('Scanner recent fetch error:', err);
    res.status(500).json({ error: 'Failed to load recent scanner activity.' });
  }
});
