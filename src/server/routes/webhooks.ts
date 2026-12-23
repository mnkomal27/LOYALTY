import crypto from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  businesses,
  paymentTransactions,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema.ts';
import { writeAuditLog } from '../utils.ts';

export const webhooksRouter = Router();

// Razorpay webhook endpoint with HMAC-SHA256 verification and duplicate event protection
webhooksRouter.post('/webhooks/razorpay', async (req, res) => {
  try {
    const webhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    if (!webhookSecret) {
      res.status(503).json({ error: 'Razorpay webhook secret not configured.' });
      return;
    }

    const signature = req.headers['x-razorpay-signature'];
    const eventId = req.headers['x-razorpay-event-id'];
    if (typeof signature !== 'string') {
      res.status(400).json({ error: 'Missing webhook signature header.' });
      return;
    }

    const rawBodyValue = (req as unknown as { rawBody?: string }).rawBody;
    const rawBody =
      typeof rawBodyValue === 'string'
        ? rawBodyValue
        : JSON.stringify(req.body);

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const providedBuf = Buffer.from(signature, 'hex');
    const valid =
      /^[0-9a-f]+$/i.test(signature) &&
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!valid) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const evtIdStr = typeof eventId === 'string' ? eventId : '';
    if (evtIdStr) {
      const dup = await db
        .select({ id: paymentTransactions.id })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.webhookEventId, evtIdStr))
        .limit(1);
      if (dup[0]) {
        res.json({ received: true, duplicate: true });
        return;
      }
    }

    const eventType = req.body?.event as string | undefined;
    const entity = req.body?.payload?.payment?.entity;

    if (eventType === 'payment.captured' && entity?.order_id) {
      await db.transaction(async (tx) => {
        const [payment] = await tx
          .select()
          .from(paymentTransactions)
          .where(eq(paymentTransactions.razorpayOrderId, String(entity.order_id)))
          .limit(1);

        if (!payment || payment.status === 'paid') return;

        const [plan] = await tx
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.code, payment.planCode))
          .limit(1);

        const days = payment.billingCycle === 'yearly' ? 365 : 30;
        const [sub] = await tx
          .insert(subscriptions)
          .values({
            businessId: payment.businessId,
            planId: plan!.id,
            billingCycle: payment.billingCycle,
            status: 'active',
            amountInr: payment.amountInr,
            currentPeriodEnd: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
          })
          .returning();

        await tx
          .update(paymentTransactions)
          .set({
            status: 'paid',
            subscriptionId: sub.id,
            razorpayPaymentId: String(entity.id ?? ''),
            webhookEventId: evtIdStr || null,
            updatedAt: new Date(),
          })
          .where(eq(paymentTransactions.id, payment.id));

        await tx
          .update(businesses)
          .set({ planCode: payment.planCode, updatedAt: new Date() })
          .where(eq(businesses.id, payment.businessId));
      });

      await writeAuditLog({
        actorType: 'system',
        actorId: 'razorpay-webhook',
        actorName: 'Razorpay Webhook',
        action: 'WEBHOOK_PAYMENT_CAPTURED',
        entityType: 'payment_transaction',
        entityId: String(entity.order_id),
      });
    } else if (eventType === 'payment.failed' && entity?.order_id) {
      await db
        .update(paymentTransactions)
        .set({
          status: 'failed',
          failureReason: String(entity.error_description ?? 'Payment failed'),
          webhookEventId: evtIdStr || null,
          updatedAt: new Date(),
        })
        .where(eq(paymentTransactions.razorpayOrderId, String(entity.order_id)));
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Razorpay webhook error:', err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
});
