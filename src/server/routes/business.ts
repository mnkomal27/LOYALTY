import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  businesses,
  businessMembers,
  customers,
  loyaltyCards,
  loyaltyPrograms,
  notifications,
  paymentTransactions,
  qrTokens,
  rewardRedemptions,
  stampTransactions,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema.ts';
import { hashSecret, hashToken, requireRole, type AuthedRequest } from '../../middleware/auth.ts';
import {
  generateCode,
  generateOpaqueToken,
  getClientIp,
  normalizeIndianPhone,
  sanitizeImageUrl,
  toCsv,
  writeAuditLog,
} from '../utils.ts';

export const businessRouter = Router();

// All routes require business_owner (or staff only where explicitly allowed)
businessRouter.use('/business', requireRole('business_owner'));

// GET /api/business/dashboard
businessRouter.get('/business/dashboard', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, bizId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [custStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        new30d: sql<number>`count(*) filter (where ${customers.createdAt} >= ${thirtyDaysAgo})::int`,
      })
      .from(customers)
      .where(eq(customers.businessId, bizId));

    const [cardStats] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.businessId, bizId), eq(loyaltyCards.status, 'active')));

    const [stampStats] = await db
      .select({
        total: sql<number>`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
        revenueInr: sql<number>`coalesce(sum(${stampTransactions.purchaseAmountInr}), 0)::int`,
      })
      .from(stampTransactions)
      .where(eq(stampTransactions.businessId, bizId));

    const [redemptionStats] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(rewardRedemptions)
      .where(eq(rewardRedemptions.businessId, bizId));

    const recentStamps = await db
      .select({
        id: stampTransactions.id,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        issuedByName: stampTransactions.issuedByName,
        customerId: stampTransactions.customerId,
        createdAt: stampTransactions.createdAt,
        customerName: customers.fullName,
      })
      .from(stampTransactions)
      .innerJoin(customers, eq(stampTransactions.customerId, customers.id))
      .where(eq(stampTransactions.businessId, bizId))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(10);

    const monthlySeries = await db.execute(sql`
      SELECT
        to_char(date_trunc('month', m.month_start), 'Mon') AS label,
        (SELECT coalesce(sum(st.stamps_delta), 0)::int FROM stamp_transactions st
          WHERE st.business_id = ${bizId} AND date_trunc('month', st.created_at) = m.month_start) AS stamps,
        (SELECT count(*)::int FROM reward_redemptions rr
          WHERE rr.business_id = ${bizId} AND date_trunc('month', rr.created_at) = m.month_start) AS redemptions
      FROM generate_series(
        date_trunc('month', now()) - interval '5 months',
        date_trunc('month', now()),
        interval '1 month'
      ) AS m(month_start)
      ORDER BY m.month_start ASC
    `);

    const programs = await db
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.businessId, bizId))
      .orderBy(desc(loyaltyPrograms.isDefault));

    const { loginPasswordHash: _pw, ...safeBiz } = biz;
    res.json({
      business: { ...safeBiz, hasLoginPassword: Boolean(_pw) },
      stats: {
        totalCustomers: custStats?.total ?? 0,
        newCustomers30d: custStats?.new30d ?? 0,
        activeCards: cardStats?.total ?? 0,
        totalStamps: stampStats?.total ?? 0,
        rewardsRedeemed: redemptionStats?.total ?? 0,
        trackedSalesInr: stampStats?.revenueInr ?? 0,
      },
      monthlySeries: monthlySeries.rows,
      recentStamps,
      programs,
    });
  } catch (err) {
    console.error('Business dashboard error:', err);
    res.status(500).json({ error: 'Failed to load business dashboard.' });
  }
});

// Profile
businessRouter.get('/business/profile', async (req: AuthedRequest, res) => {
  try {
    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.id, req.session!.businessId!))
      .limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }
    const { loginPasswordHash: _pw, ...safeBiz } = biz;
    res.json({ business: { ...safeBiz, hasLoginPassword: Boolean(_pw) } });
  } catch (err) {
    console.error('Business profile fetch error:', err);
    res.status(500).json({ error: 'Failed to load business profile.' });
  }
});

const profilePatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  category: z.enum(['Cafe', 'Restaurant', 'Bakery', 'Salon', 'Supermarket', 'Retail', 'Other']).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  city: z.string().trim().max(80).optional(),
  logoUrl: z.string().max(750_000).optional().nullable(),
  cardTheme: z
    .enum(['emerald', 'sapphire', 'rosegold', 'amber', 'obsidian', 'graphite', 'silver', 'charcoal', 'slate'])
    .optional(),
});

businessRouter.patch('/business/profile', async (req: AuthedRequest, res) => {
  try {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid business profile details.' });
      return;
    }

    const update: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if ('logoUrl' in parsed.data) {
      update.logoUrl = sanitizeImageUrl(parsed.data.logoUrl);
    }

    const [updated] = await db
      .update(businesses)
      .set(update)
      .where(eq(businesses.id, req.session!.businessId!))
      .returning();

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: req.session!.profileId ?? 'owner',
      actorName: req.session!.displayName,
      businessId: req.session!.businessId!,
      action: 'BUSINESS_PROFILE_UPDATED',
      entityType: 'business',
      entityId: req.session!.businessId!,
      ipAddress: getClientIp(req),
    });

    const { loginPasswordHash: _pw, ...safeUpdated } = updated;
    res.json({ business: { ...safeUpdated, hasLoginPassword: Boolean(_pw) } });
  } catch (err) {
    console.error('Business profile update error:', err);
    res.status(500).json({ error: 'Failed to update business profile.' });
  }
});

// Rotate business enrollment QR token
businessRouter.post('/business/qr/rotate', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const newToken = generateOpaqueToken(24);

    await db.transaction(async (tx) => {
      await tx
        .update(qrTokens)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(
          and(
            eq(qrTokens.businessId, bizId),
            eq(qrTokens.tokenType, 'business_enroll'),
            eq(qrTokens.isRevoked, false),
          ),
        );

      await tx.insert(qrTokens).values({
        businessId: bizId,
        tokenType: 'business_enroll',
        tokenValue: newToken,
        tokenHash: hashToken(newToken),
      });

      await tx
        .update(businesses)
        .set({ businessQrToken: newToken, updatedAt: new Date() })
        .where(eq(businesses.id, bizId));
    });

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: req.session!.profileId ?? 'owner',
      actorName: req.session!.displayName,
      businessId: bizId,
      action: 'BUSINESS_QR_ROTATED',
      entityType: 'qr_token',
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, businessQrToken: newToken });
  } catch (err) {
    console.error('Rotate business QR error:', err);
    res.status(500).json({ error: 'Failed to regenerate QR code.' });
  }
});

// Customers
businessRouter.get('/business/customers', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const rows = await db
      .select()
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
      .orderBy(desc(customers.createdAt));

    const cards = await db
      .select()
      .from(loyaltyCards)
      .where(eq(loyaltyCards.businessId, bizId));

    const cardsByCust = new Map<string, typeof cards>();
    for (const c of cards) {
      const list = cardsByCust.get(c.customerId) ?? [];
      list.push(c);
      cardsByCust.set(c.customerId, list);
    }

    res.json({
      customers: rows.map(({ walletPinHash, ...cust }) => ({
        ...cust,
        hasWalletPin: Boolean(walletPinHash),
        cards: cardsByCust.get(cust.id) ?? [],
      })),
    });
  } catch (err) {
    console.error('Business customers error:', err);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

businessRouter.get('/business/customers/:id', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [cust] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, req.params.id), eq(customers.businessId, bizId)))
      .limit(1);

    if (!cust) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const cards = await db
      .select()
      .from(loyaltyCards)
      .where(and(eq(loyaltyCards.customerId, cust.id), eq(loyaltyCards.businessId, bizId)));

    const stamps = await db
      .select()
      .from(stampTransactions)
      .where(and(eq(stampTransactions.customerId, cust.id), eq(stampTransactions.businessId, bizId)))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(50);

    const redemptions = await db
      .select()
      .from(rewardRedemptions)
      .where(and(eq(rewardRedemptions.customerId, cust.id), eq(rewardRedemptions.businessId, bizId)))
      .orderBy(desc(rewardRedemptions.createdAt))
      .limit(50);

    const cardTokens = cards.length
      ? await db
          .select({ cardId: qrTokens.cardId, tokenValue: qrTokens.tokenValue })
          .from(qrTokens)
          .where(
            and(
              eq(qrTokens.businessId, bizId),
              eq(qrTokens.tokenType, 'customer_card'),
              eq(qrTokens.isRevoked, false),
            ),
          )
          .orderBy(desc(qrTokens.createdAt))
      : [];

    const tokMap = new Map<string, string>();
    for (const t of cardTokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }

    const { walletPinHash: _pin, ...safeCust } = cust;
    res.json({
      customer: { ...safeCust, hasWalletPin: Boolean(_pin) },
      cards: cards.map((c) => ({ ...c, qrToken: tokMap.get(c.id) ?? '' })),
      stamps,
      redemptions,
    });
  } catch (err) {
    console.error('Business customer detail error:', err);
    res.status(500).json({ error: 'Failed to load customer history.' });
  }
});

// Add customer manually from counter (with required 6-digit security PIN)
const addCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  programId: z.string().uuid().optional(),
  securityPin: z.string().trim().regex(/^\d{6}$/, 'Security PIN must be exactly 6 digits.'),
});

businessRouter.post('/business/customers', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const parsed = addCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter customer name, valid mobile number, and 6-digit security PIN.',
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid mobile number.' });
      return;
    }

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
      res.status(400).json({ error: 'Create an active loyalty program first.' });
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
          .set({ fullName: parsed.data.fullName, walletPinHash: pinHash, updatedAt: new Date() })
          .where(eq(customers.id, cust.id))
          .returning();
      }

      let [card] = await tx
        .select()
        .from(loyaltyCards)
        .where(and(eq(loyaltyCards.customerId, cust.id), eq(loyaltyCards.programId, program.id)))
        .limit(1);

      let qrTokenVal = '';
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

        qrTokenVal = generateOpaqueToken(24);
        await tx.insert(qrTokens).values({
          businessId: bizId,
          cardId: card.id,
          tokenType: 'customer_card',
          tokenValue: qrTokenVal,
          tokenHash: hashToken(qrTokenVal),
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
        qrTokenVal = activeTok?.tokenValue ?? '';
        if (!qrTokenVal) {
          qrTokenVal = generateOpaqueToken(24);
          await tx.insert(qrTokens).values({
            businessId: bizId,
            cardId: card.id,
            tokenType: 'customer_card',
            tokenValue: qrTokenVal,
            tokenHash: hashToken(qrTokenVal),
            expiresAt: card.expiresAt,
          });
        }
      }

      const { walletPinHash: _pin, ...safeCust } = cust;
      return { cust: { ...safeCust, hasWalletPin: Boolean(_pin) }, card, qrToken: qrTokenVal };
    });

    res.status(201).json(created);
  } catch (err) {
    console.error('Add customer error:', err);
    res.status(500).json({ error: 'Failed to add customer.' });
  }
});

// Loyalty programs
businessRouter.get('/business/programs', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(loyaltyPrograms)
      .where(eq(loyaltyPrograms.businessId, req.session!.businessId!))
      .orderBy(desc(loyaltyPrograms.isDefault), desc(loyaltyPrograms.createdAt));
    res.json({ programs: rows });
  } catch (err) {
    console.error('Business programs fetch error:', err);
    res.status(500).json({ error: 'Failed to load loyalty programs.' });
  }
});

const programSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().default(''),
  stampsRequired: z.number().int().min(1).max(50),
  rewardTitle: z.string().trim().min(2).max(120),
  rewardDescription: z.string().trim().max(300).optional().default(''),
  stampIcon: z.enum(['star', 'coffee', 'crown', 'check', 'scissors', 'bag', 'gem']).default('star'),
  cardBackground: z
    .enum(['emerald', 'sapphire', 'rosegold', 'amber', 'obsidian', 'graphite', 'silver', 'charcoal', 'slate'])
    .default('emerald'),
  expiryDays: z.number().int().min(7).max(730).default(180),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

businessRouter.post('/business/programs', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const parsed = programSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all loyalty program fields accurately.' });
      return;
    }

    if (parsed.data.isDefault) {
      await db
        .update(loyaltyPrograms)
        .set({ isDefault: false })
        .where(eq(loyaltyPrograms.businessId, bizId));
    }

    const [program] = await db
      .insert(loyaltyPrograms)
      .values({ ...parsed.data, businessId: bizId })
      .returning();

    res.status(201).json({ program });
  } catch (err) {
    console.error('Create program error:', err);
    res.status(500).json({ error: 'Failed to create loyalty program.' });
  }
});

businessRouter.patch('/business/programs/:id', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const parsed = programSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid loyalty program update values.' });
      return;
    }

    if (parsed.data.isDefault) {
      await db
        .update(loyaltyPrograms)
        .set({ isDefault: false })
        .where(eq(loyaltyPrograms.businessId, bizId));
    }

    const [updated] = await db
      .update(loyaltyPrograms)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(loyaltyPrograms.id, req.params.id), eq(loyaltyPrograms.businessId, bizId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Loyalty program not found.' });
      return;
    }

    res.json({ program: updated });
  } catch (err) {
    console.error('Update program error:', err);
    res.status(500).json({ error: 'Failed to update loyalty program.' });
  }
});

// Delete a loyalty card program (tenant-scoped)
businessRouter.delete('/business/programs/:id', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [deleted] = await db
      .delete(loyaltyPrograms)
      .where(and(eq(loyaltyPrograms.id, req.params.id), eq(loyaltyPrograms.businessId, bizId)))
      .returning({ id: loyaltyPrograms.id, name: loyaltyPrograms.name });

    if (!deleted) {
      res.status(404).json({ error: 'Loyalty program not found.' });
      return;
    }

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: req.session!.profileId ?? 'owner',
      actorName: req.session!.displayName,
      businessId: bizId,
      action: 'PROGRAM_DELETED',
      entityType: 'loyalty_program',
      entityId: deleted.id,
      metadata: { name: deleted.name },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, deletedId: deleted.id });
  } catch (err) {
    console.error('Delete program error:', err);
    res.status(500).json({ error: 'Failed to delete loyalty program.' });
  }
});

// Staff management
businessRouter.get('/business/staff', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select({
        id: businessMembers.id,
        staffName: businessMembers.staffName,
        staffCode: businessMembers.staffCode,
        phone: businessMembers.phone,
        role: businessMembers.role,
        permissions: businessMembers.permissions,
        isActive: businessMembers.isActive,
        lastActiveAt: businessMembers.lastActiveAt,
        createdAt: businessMembers.createdAt,
      })
      .from(businessMembers)
      .where(eq(businessMembers.businessId, req.session!.businessId!))
      .orderBy(asc(businessMembers.createdAt));

    res.json({ staff: rows });
  } catch (err) {
    console.error('Business staff fetch error:', err);
    res.status(500).json({ error: 'Failed to load staff members.' });
  }
});

const createStaffSchema = z.object({
  staffName: z.string().trim().min(2).max(80),
  staffCode: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || /^[A-Z0-9-]{3,20}$/.test(v), {
      message: 'Staff ID must be 3–20 letters, numbers, or dashes.',
    })
    .optional()
    .default(''),
  phone: z.string().trim().max(20).optional().default(''),
  role: z.enum(['manager', 'staff']).default('staff'),
  password: z.string().min(4, 'Staff password must be at least 4 characters.').max(64).optional(),
  pin: z.string().min(4).max(64).optional(),
  permissions: z
    .object({
      canIssueStamps: z.boolean(),
      canRedeemRewards: z.boolean(),
      canViewCustomers: z.boolean(),
      canManagePrograms: z.boolean(),
    })
    .optional(),
});

businessRouter.post('/business/staff', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const parsed = createStaffSchema.safeParse(req.body);
    const secret = (parsed.success ? (parsed.data.password ?? parsed.data.pin ?? '') : '').trim();
    if (!parsed.success || secret.length < 4) {
      res.status(400).json({
        error:
          parsed.success
            ? 'Provide a staff password of at least 4 characters.'
            : parsed.error.issues[0]?.message || 'Provide staff name and password (min 4 characters).',
      });
      return;
    }

    const staffCode = parsed.data.staffCode || generateCode('STF', 4);
    const [member] = await db
      .insert(businessMembers)
      .values({
        businessId: bizId,
        staffName: parsed.data.staffName,
        staffCode,
        phone: parsed.data.phone,
        role: parsed.data.role,
        pinHash: hashSecret(secret),
        permissions: parsed.data.permissions ?? {
          canIssueStamps: true,
          canRedeemRewards: true,
          canViewCustomers: true,
          canManagePrograms: false,
        },
      })
      .returning({
        id: businessMembers.id,
        staffName: businessMembers.staffName,
        staffCode: businessMembers.staffCode,
        phone: businessMembers.phone,
        role: businessMembers.role,
        permissions: businessMembers.permissions,
        isActive: businessMembers.isActive,
      });

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: req.session!.profileId ?? 'owner',
      actorName: req.session!.displayName,
      businessId: bizId,
      action: 'STAFF_CREATED',
      entityType: 'business_member',
      entityId: member.id,
      metadata: { staffCode: member.staffCode, role: member.role },
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ staff: member });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'That Staff ID already exists in your business. Choose another ID.' });
      return;
    }
    console.error('Create staff error:', err);
    res.status(500).json({ error: 'Failed to create staff member.' });
  }
});

const patchStaffSchema = z.object({
  isActive: z.boolean().optional(),
  password: z.string().min(4, 'Staff password must be at least 4 characters.').max(64).optional(),
  pin: z.string().min(4).max(64).optional(),
  permissions: z
    .object({
      canIssueStamps: z.boolean(),
      canRedeemRewards: z.boolean(),
      canViewCustomers: z.boolean(),
      canManagePrograms: z.boolean(),
    })
    .optional(),
});

businessRouter.patch('/business/staff/:id', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const parsed = patchStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff update payload.' });
      return;
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof parsed.data.isActive === 'boolean') update.isActive = parsed.data.isActive;
    if (parsed.data.permissions) update.permissions = parsed.data.permissions;
    const nextSecret = (parsed.data.password ?? parsed.data.pin ?? '').trim();
    if (nextSecret) update.pinHash = hashSecret(nextSecret);

    const [updated] = await db
      .update(businessMembers)
      .set(update)
      .where(and(eq(businessMembers.id, req.params.id), eq(businessMembers.businessId, bizId)))
      .returning({
        id: businessMembers.id,
        staffName: businessMembers.staffName,
        staffCode: businessMembers.staffCode,
        isActive: businessMembers.isActive,
        permissions: businessMembers.permissions,
      });

    if (!updated) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }

    res.json({ staff: updated });
  } catch (err) {
    console.error('Update staff error:', err);
    res.status(500).json({ error: 'Failed to update staff account.' });
  }
});

// Transactions
businessRouter.get('/business/transactions', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [stamps, redemptions] = await Promise.all([
      db
        .select({
          id: stampTransactions.id,
          referenceCode: stampTransactions.referenceCode,
          stampsDelta: stampTransactions.stampsDelta,
          purchaseAmountInr: stampTransactions.purchaseAmountInr,
          billReference: stampTransactions.billReference,
          issuedByName: stampTransactions.issuedByName,
          suspiciousFlag: stampTransactions.suspiciousFlag,
          createdAt: stampTransactions.createdAt,
          customerName: customers.fullName,
        })
        .from(stampTransactions)
        .innerJoin(customers, eq(stampTransactions.customerId, customers.id))
        .where(eq(stampTransactions.businessId, bizId))
        .orderBy(desc(stampTransactions.createdAt))
        .limit(100),
      db
        .select({
          id: rewardRedemptions.id,
          referenceCode: rewardRedemptions.referenceCode,
          rewardTitle: rewardRedemptions.rewardTitle,
          redeemedByName: rewardRedemptions.redeemedByName,
          createdAt: rewardRedemptions.createdAt,
          customerName: customers.fullName,
        })
        .from(rewardRedemptions)
        .innerJoin(customers, eq(rewardRedemptions.customerId, customers.id))
        .where(eq(rewardRedemptions.businessId, bizId))
        .orderBy(desc(rewardRedemptions.createdAt))
        .limit(100),
    ]);

    res.json({ stamps, redemptions });
  } catch (err) {
    console.error('Business transactions fetch error:', err);
    res.status(500).json({ error: 'Failed to load transactions.' });
  }
});

// Notifications
businessRouter.get('/business/notifications', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.businessId, req.session!.businessId!),
          eq(notifications.recipientRole, 'business_owner'),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('Business notifications fetch error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

businessRouter.post('/business/notifications/read', async (req: AuthedRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.businessId, req.session!.businessId!),
          eq(notifications.recipientRole, 'business_owner'),
        ),
      );
    res.json({ success: true });
  } catch (err) {
    console.error('Business notifications read error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

// CSV Exports
businessRouter.get('/business/export/:type', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const type = req.params.type;
    let csv = '';

    if (type === 'customers') {
      const rows = await db
        .select()
        .from(customers)
        .where(eq(customers.businessId, bizId))
        .orderBy(desc(customers.createdAt));
      csv = toCsv(
        ['Customer Code', 'Full Name', 'Mobile', 'Total Visits', 'Joined At'],
        rows.map((r) => [r.customerCode, r.fullName, r.phone, r.totalVisits, r.createdAt.toISOString()]),
      );
    } else if (type === 'stamps') {
      const rows = await db
        .select({
          referenceCode: stampTransactions.referenceCode,
          customerName: customers.fullName,
          stampsDelta: stampTransactions.stampsDelta,
          purchaseAmountInr: stampTransactions.purchaseAmountInr,
          billReference: stampTransactions.billReference,
          issuedByName: stampTransactions.issuedByName,
          createdAt: stampTransactions.createdAt,
        })
        .from(stampTransactions)
        .innerJoin(customers, eq(stampTransactions.customerId, customers.id))
        .where(eq(stampTransactions.businessId, bizId))
        .orderBy(desc(stampTransactions.createdAt));
      csv = toCsv(
        ['Reference', 'Customer', 'Stamps', 'Purchase INR', 'Bill Ref', 'Staff', 'Date'],
        rows.map((r) => [
          r.referenceCode,
          r.customerName,
          r.stampsDelta,
          r.purchaseAmountInr,
          r.billReference,
          r.issuedByName,
          r.createdAt.toISOString(),
        ]),
      );
    } else if (type === 'redemptions') {
      const rows = await db
        .select({
          referenceCode: rewardRedemptions.referenceCode,
          customerName: customers.fullName,
          rewardTitle: rewardRedemptions.rewardTitle,
          redeemedByName: rewardRedemptions.redeemedByName,
          createdAt: rewardRedemptions.createdAt,
        })
        .from(rewardRedemptions)
        .innerJoin(customers, eq(rewardRedemptions.customerId, customers.id))
        .where(eq(rewardRedemptions.businessId, bizId))
        .orderBy(desc(rewardRedemptions.createdAt));
      csv = toCsv(
        ['Reference', 'Customer', 'Reward', 'Redeemed By', 'Date'],
        rows.map((r) => [
          r.referenceCode,
          r.customerName,
          r.rewardTitle,
          r.redeemedByName,
          r.createdAt.toISOString(),
        ]),
      );
    } else {
      res.status(400).json({ error: 'Invalid export type.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mnprojects-${type}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('Business CSV export error:', err);
    res.status(500).json({ error: 'Failed to export CSV.' });
  }
});

// Subscriptions & real Razorpay integration
businessRouter.get('/business/subscription', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(asc(subscriptionPlans.sortOrder));

    const currentSubs = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.businessId, bizId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    const payments = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.businessId, bizId))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(50);

    const razorpayConfigured = Boolean(
      process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET'],
    );

    res.json({
      plans,
      subscription: currentSubs[0] ?? null,
      payments,
      razorpayConfigured,
      razorpayKeyId: razorpayConfigured ? process.env['RAZORPAY_KEY_ID'] : null,
    });
  } catch (err) {
    console.error('Business subscription fetch error:', err);
    res.status(500).json({ error: 'Failed to load subscription details.' });
  }
});

const orderSchema = z.object({
  planCode: z.enum(['starter', 'growth', 'pro']),
  billingCycle: z.enum(['monthly', 'yearly']),
});

businessRouter.post('/business/subscription/create-order', async (req: AuthedRequest, res) => {
  try {
    const keyId = process.env['RAZORPAY_KEY_ID'];
    const keySecret = process.env['RAZORPAY_KEY_SECRET'];
    if (!keyId || !keySecret) {
      res.status(503).json({
        error:
          'Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server yet. Add them in your environment secrets to process live or test payments.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan or billing cycle.' });
      return;
    }

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, parsed.data.planCode))
      .limit(1);

    if (!plan || !plan.isActive) {
      res.status(404).json({ error: 'Selected plan is unavailable.' });
      return;
    }

    const amountInr =
      parsed.data.billingCycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr;
    const amountPaise = amountInr * 100;

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: `mnp_${Date.now()}`,
        notes: {
          businessId: req.session!.businessId!,
          planCode: plan.code,
          billingCycle: parsed.data.billingCycle,
        },
      }),
    });

    if (!rzpResp.ok) {
      const errBody = await rzpResp.text();
      console.error('Razorpay order error:', errBody);
      res.status(502).json({ error: 'Unable to create Razorpay order. Verify Razorpay API keys.' });
      return;
    }

    const orderData = (await rzpResp.json()) as { id: string; amount: number; currency: string };

    await db.insert(paymentTransactions).values({
      businessId: req.session!.businessId!,
      planCode: plan.code,
      billingCycle: parsed.data.billingCycle,
      amountInr,
      currency: orderData.currency || 'INR',
      razorpayOrderId: orderData.id,
      status: 'created',
    });

    res.json({
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency,
      keyId,
      planName: plan.name,
    });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to initiate payment order.' });
  }
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().min(5),
  razorpayPaymentId: z.string().min(5),
  razorpaySignature: z.string().min(10),
});

businessRouter.post('/business/subscription/verify-payment', async (req: AuthedRequest, res) => {
  try {
    const keySecret = process.env['RAZORPAY_KEY_SECRET'];
    if (!keySecret) {
      res.status(503).json({ error: 'Razorpay secret not configured on server.' });
      return;
    }

    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing payment verification parameters.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', keySecret)
      .update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSig, 'hex');
    const providedBuf = Buffer.from(parsed.data.razorpaySignature, 'hex');
    const sigValid =
      /^[0-9a-f]+$/i.test(parsed.data.razorpaySignature) &&
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!sigValid) {
      await db
        .update(paymentTransactions)
        .set({ status: 'failed', failureReason: 'Invalid payment signature', updatedAt: new Date() })
        .where(eq(paymentTransactions.razorpayOrderId, parsed.data.razorpayOrderId));

      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    const bizId = req.session!.businessId!;
    const result = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.razorpayOrderId, parsed.data.razorpayOrderId),
            eq(paymentTransactions.businessId, bizId),
          ),
        )
        .limit(1);

      if (!payment) {
        return null;
      }
      if (payment.status === 'paid') {
        return payment;
      }

      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.code, payment.planCode))
        .limit(1);

      const days = payment.billingCycle === 'yearly' ? 365 : 30;
      const periodEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

      const [sub] = await tx
        .insert(subscriptions)
        .values({
          businessId: bizId,
          planId: plan!.id,
          billingCycle: payment.billingCycle,
          status: 'active',
          amountInr: payment.amountInr,
          currentPeriodEnd: periodEnd,
        })
        .returning();

      const [updatedPayment] = await tx
        .update(paymentTransactions)
        .set({
          subscriptionId: sub.id,
          razorpayPaymentId: parsed.data.razorpayPaymentId,
          razorpaySignature: parsed.data.razorpaySignature,
          status: 'paid',
          updatedAt: new Date(),
        })
        .where(eq(paymentTransactions.id, payment.id))
        .returning();

      await tx
        .update(businesses)
        .set({ planCode: payment.planCode, updatedAt: new Date() })
        .where(eq(businesses.id, bizId));

      return updatedPayment;
    });

    if (!result) {
      res.status(404).json({ error: 'Payment order not found for this business.' });
      return;
    }

    await writeAuditLog({
      actorType: 'business_owner',
      actorId: req.session!.profileId ?? 'owner',
      actorName: req.session!.displayName,
      businessId: bizId,
      action: 'SUBSCRIPTION_PAYMENT_VERIFIED',
      entityType: 'payment_transaction',
      entityId: result.id,
      metadata: { planCode: result.planCode, amountInr: result.amountInr },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, payment: result });
  } catch (err) {
    console.error('Verify payment error:', err);
    res.status(500).json({ error: 'Failed to verify payment signature.' });
  }
});

businessRouter.post('/business/subscription/cancel', async (req: AuthedRequest, res) => {
  try {
    const bizId = req.session!.businessId!;
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.businessId, bizId))
      .orderBy(desc(subscriptions.createdAt))
      .limit(1);

    if (!sub) {
      res.status(404).json({ error: 'No active subscription found.' });
      return;
    }

    const [updated] = await db
      .update(subscriptions)
      .set({ status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id))
      .returning();

    res.json({ success: true, subscription: updated });
  } catch (err) {
    console.error('Cancel subscription error:', err);
    res.status(500).json({ error: 'Failed to cancel subscription.' });
  }
});
