import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSettings, subscriptionPlans } from '../db/schema.ts';
import { hashSecret } from '../middleware/auth.ts';

let seededOnce = false;

const DEFAULT_PLANS = [
  {
    code: 'starter',
    name: 'Starter',
    description: 'For independent cafés, bakeries, and local shops launching digital loyalty.',
    monthlyPriceInr: 499,
    yearlyPriceInr: 4990,
    maxCustomers: 500,
    maxPrograms: 1,
    maxStaff: 2,
    features: [
      'Digital loyalty cards',
      'Business & customer QR generation',
      'Stamp collection & verification',
      'Basic rewards & expiry dates',
      'Customer management directory',
    ],
    sortOrder: 1,
  },
  {
    code: 'growth',
    name: 'Growth',
    description: 'For growing restaurants, salons, and multi-counter retail stores.',
    monthlyPriceInr: 999,
    yearlyPriceInr: 9990,
    maxCustomers: 2500,
    maxPrograms: 5,
    maxStaff: 8,
    features: [
      'Everything in Starter',
      'Individual staff accounts & PINs',
      'Multiple loyalty programs',
      'Full transaction & redemption history',
      'Customer analytics & CSV exports',
    ],
    sortOrder: 2,
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'For high-volume brands and multi-branch businesses across India.',
    monthlyPriceInr: 1999,
    yearlyPriceInr: 19990,
    maxCustomers: 25000,
    maxPrograms: 25,
    maxStaff: 50,
    features: [
      'Everything in Growth',
      'Granular staff role permissions',
      'Custom metallic loyalty card design',
      'Advanced business & cohort reports',
      'Priority onboarding support',
    ],
    sortOrder: 3,
  },
];

export async function ensurePlatformSeeded(): Promise<void> {
  if (seededOnce) return;

  for (const plan of DEFAULT_PLANS) {
    await db
      .insert(subscriptionPlans)
      .values(plan)
      .onConflictDoNothing({ target: subscriptionPlans.code });
  }

  await db
    .insert(adminSettings)
    .values({ id: 'global' })
    .onConflictDoNothing({ target: adminSettings.id });

  // One-time secure server-side provisioning if SUPER_ADMIN_INITIAL_PIN is set in env
  const envPin = (process.env['SUPER_ADMIN_INITIAL_PIN'] ?? '').trim();
  const envRecovery = (process.env['ADMIN_RECOVERY_KEY'] ?? '').trim();

  if (/^\d{6}$/.test(envPin)) {
    const existing = await db
      .select({ adminPinHash: adminSettings.adminPinHash })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    if (!existing[0]?.adminPinHash) {
      await db
        .update(adminSettings)
        .set({
          adminPinHash: hashSecret(envPin),
          adminRecoveryHash: envRecovery ? hashSecret(envRecovery) : null,
          pinUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(adminSettings.id, 'global'));
    }
  }

  seededOnce = true;
}
