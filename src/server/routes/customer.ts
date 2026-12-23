import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  businesses,
  customers,
  loyaltyCards,
  loyaltyPrograms,
  notifications,
  profiles,
  qrTokens,
  rewardRedemptions,
  stampTransactions,
} from '../../db/schema.ts';
import { hashToken, requireRole, type AuthedRequest } from '../../middleware/auth.ts';
import { generateOpaqueToken } from '../utils.ts';

export const customerRouter = Router();

// Public directory of active participating businesses
customerRouter.get('/customer/businesses', async (_req, res) => {
  try {
    const bizRows = await db
      .select({
        id: businesses.id,
        businessCode: businesses.businessCode,
        name: businesses.name,
        category: businesses.category,
        city: businesses.city,
        address: businesses.address,
        logoUrl: businesses.logoUrl,
        businessQrToken: businesses.businessQrToken,
      })
      .from(businesses)
      .where(eq(businesses.status, 'active'))
      .orderBy(desc(businesses.createdAt))
      .limit(50);

    const programs = bizRows.length
      ? await db
          .select({
            id: loyaltyPrograms.id,
            businessId: loyaltyPrograms.businessId,
            name: loyaltyPrograms.name,
            stampsRequired: loyaltyPrograms.stampsRequired,
            rewardTitle: loyaltyPrograms.rewardTitle,
          })
          .from(loyaltyPrograms)
          .where(
            and(
              inArray(
                loyaltyPrograms.businessId,
                bizRows.map((b) => b.id),
              ),
              eq(loyaltyPrograms.isActive, true),
            ),
          )
      : [];

    const progMap = new Map<string, (typeof programs)[number]>();
    for (const p of programs) {
      if (!progMap.has(p.businessId)) progMap.set(p.businessId, p);
    }

    res.json({
      businesses: bizRows.map((b) => ({
        ...b,
        featuredProgram: progMap.get(b.id) ?? null,
      })),
    });
  } catch (err) {
    console.error('Directory fetch error:', err);
    res.status(500).json({ error: 'Failed to load participating businesses.' });
  }
});

// Protected customer routes
customerRouter.use('/customer', requireRole('customer'));

customerRouter.get('/customer/overview', async (req: AuthedRequest, res) => {
  try {
    const profileId = req.session!.profileId!;
    const [profile] = await db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        phone: profiles.phone,
      })
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .limit(1);

    if (!profile || !profile.phone) {
      res.status(404).json({ error: 'Customer profile not found.' });
      return;
    }

    // Match customer records by profileId OR normalized mobile number (for QR-first signups)
    const customerRows = await db
      .select()
      .from(customers)
      .where(eq(customers.phone, profile.phone));

    const customerIds = customerRows.map((c) => c.id);
    if (customerIds.length === 0) {
      res.json({
        profile,
        cards: [],
        stamps: [],
        redemptions: [],
        notifications: [],
      });
      return;
    }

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
      .where(inArray(loyaltyCards.customerId, customerIds))
      .orderBy(desc(loyaltyCards.updatedAt));

    const cardIds = cardRows.map((c) => c.id);
    const activeTokens = cardIds.length
      ? await db
          .select({
            cardId: qrTokens.cardId,
            tokenValue: qrTokens.tokenValue,
          })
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

    const tokenByCard = new Map<string, string>();
    for (const t of activeTokens) {
      if (t.cardId && !tokenByCard.has(t.cardId)) tokenByCard.set(t.cardId, t.tokenValue);
    }

    const stamps = await db
      .select({
        id: stampTransactions.id,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        createdAt: stampTransactions.createdAt,
        businessName: businesses.name,
      })
      .from(stampTransactions)
      .innerJoin(businesses, eq(stampTransactions.businessId, businesses.id))
      .where(inArray(stampTransactions.customerId, customerIds))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(40);

    const redemptions = await db
      .select({
        id: rewardRedemptions.id,
        referenceCode: rewardRedemptions.referenceCode,
        rewardTitle: rewardRedemptions.rewardTitle,
        createdAt: rewardRedemptions.createdAt,
        businessName: businesses.name,
      })
      .from(rewardRedemptions)
      .innerJoin(businesses, eq(rewardRedemptions.businessId, businesses.id))
      .where(inArray(rewardRedemptions.customerId, customerIds))
      .orderBy(desc(rewardRedemptions.createdAt))
      .limit(40);

    const notifs = await db
      .select()
      .from(notifications)
      .where(inArray(notifications.customerId, customerIds))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    res.json({
      profile,
      cards: cardRows.map((c) => ({
        ...c,
        qrToken: tokenByCard.get(c.id) ?? '',
      })),
      stamps,
      redemptions,
      notifications: notifs,
    });
  } catch (err) {
    console.error('Customer overview error:', err);
    res.status(500).json({ error: 'Failed to load your loyalty cards.' });
  }
});

// Rotate customer's own QR token
customerRouter.post('/customer/cards/:cardId/rotate-qr', async (req: AuthedRequest, res) => {
  try {
    const profileId = req.session!.profileId!;
    const [profile] = await db
      .select({ phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .limit(1);

    if (!profile?.phone) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    const custRows = await db
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.phone, profile.phone));
    const custIds = new Set(custRows.map((c) => c.id));

    const [card] = await db
      .select()
      .from(loyaltyCards)
      .where(eq(loyaltyCards.id, req.params.cardId))
      .limit(1);

    if (!card || !custIds.has(card.customerId)) {
      res.status(403).json({ error: 'You do not have access to this loyalty card.' });
      return;
    }

    const newToken = generateOpaqueToken(24);
    await db.transaction(async (tx) => {
      await tx
        .update(qrTokens)
        .set({ isRevoked: true, revokedAt: new Date() })
        .where(
          and(
            eq(qrTokens.cardId, card.id),
            eq(qrTokens.tokenType, 'customer_card'),
            eq(qrTokens.isRevoked, false),
          ),
        );

      await tx.insert(qrTokens).values({
        businessId: card.businessId,
        cardId: card.id,
        tokenType: 'customer_card',
        tokenValue: newToken,
        tokenHash: hashToken(newToken),
        expiresAt: card.expiresAt,
      });
    });

    res.json({ success: true, qrToken: newToken });
  } catch (err) {
    console.error('Customer rotate QR error:', err);
    res.status(500).json({ error: 'Unable to refresh QR code.' });
  }
});

customerRouter.post('/customer/notifications/read', async (req: AuthedRequest, res) => {
  try {
    const [profile] = await db
      .select({ phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, req.session!.profileId!))
      .limit(1);

    if (profile?.phone) {
      const custRows = await db
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.phone, profile.phone));
      if (custRows.length) {
        await db
          .update(notifications)
          .set({ isRead: true })
          .where(
            inArray(
              notifications.customerId,
              custRows.map((c) => c.id),
            ),
          );
      }
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Customer notifications read error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});
