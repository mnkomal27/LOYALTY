import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminSettings, seoPages, seoSettings, subscriptionPlans } from '../db/schema.ts';
import { hashSecret } from '../middleware/auth.ts';

let seededOnce = false;
let seedPromise: Promise<void> | null = null;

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
  if (!seedPromise) {
    seedPromise = runPlatformSeed()
      .then(() => {
        seededOnce = true;
      })
      .catch((err) => {
        seedPromise = null;
        throw err;
      });
  }
  return seedPromise;
}

async function runPlatformSeed(): Promise<void> {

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

  await db
    .insert(seoSettings)
    .values({
      id: 'global',
      organizationName: 'MNPROJECTS',
      defaultOgImage: '/assets/aistudio/logo_mn_0dae1ba5.jpeg',
      requireCookieConsent: true,
    })
    .onConflictDoNothing({ target: seoSettings.id });

  const DEFAULT_SEO_PAGES = [
    {
      pageKey: 'home',
      path: '/',
      label: 'Home Page (Public)',
      title: 'MNPROJECTS LOYALTY — Digital Loyalty Cards & QR Rewards',
      metaDescription:
        'Smart digital loyalty cards, QR stamp rewards, staff scanner, and customer management built for cafés, restaurants, salons, and retail stores in India.',
      keywords:
        'digital loyalty cards, QR rewards India, stamp card app, cafe loyalty program, customer retention SaaS, MNPROJECTS LOYALTY',
      canonicalUrl: '',
      ogImage: '/assets/aistudio/logo_mn_0dae1ba5.jpeg',
      defaultImageAlt:
        'MNPROJECTS LOYALTY metallic digital stamp cards, QR rewards workflow, and customer wallet',
      isIndexable: true,
      isSystemPrivate: false,
    },
    {
      pageKey: 'business',
      path: '/#/business',
      label: 'Business Owner Portal (Private)',
      title: 'Business Portal — MNPROJECTS LOYALTY',
      metaDescription:
        'Private business owner dashboard for managing loyalty programs, customers, staff access, QR codes, and reports.',
      keywords: '',
      canonicalUrl: '',
      ogImage: null,
      defaultImageAlt: 'Business Owner Dashboard',
      isIndexable: false,
      isSystemPrivate: true,
    },
    {
      pageKey: 'staff',
      path: '/#/staff',
      label: 'Staff QR Scanner (Private)',
      title: 'Staff QR Scanner — MNPROJECTS LOYALTY',
      metaDescription:
        'Private counter scanner for issuing digital loyalty cards, awarding stamps, and redeeming customer rewards.',
      keywords: '',
      canonicalUrl: '',
      ogImage: null,
      defaultImageAlt: 'Staff QR Scanner',
      isIndexable: false,
      isSystemPrivate: true,
    },
    {
      pageKey: 'admin',
      path: '/#/admin',
      label: 'Super Admin Control Panel (Private)',
      title: 'Super Admin — MNPROJECTS LOYALTY',
      metaDescription: 'Private platform administration portal for MNPROJECTS LOYALTY.',
      keywords: '',
      canonicalUrl: '',
      ogImage: null,
      defaultImageAlt: 'Super Admin Portal',
      isIndexable: false,
      isSystemPrivate: true,
    },
    {
      pageKey: 'wallet',
      path: '/wallet',
      label: 'Customer QR Wallet (Private)',
      title: 'My Loyalty Wallet — MNPROJECTS LOYALTY',
      metaDescription:
        'PIN-protected personal digital loyalty wallet showing only your stamps and unlocked rewards.',
      keywords: '',
      canonicalUrl: '',
      ogImage: null,
      defaultImageAlt: 'Personal Digital Loyalty Wallet',
      isIndexable: false,
      isSystemPrivate: true,
    },
  ];

  for (const page of DEFAULT_SEO_PAGES) {
    await db
      .insert(seoPages)
      .values(page)
      .onConflictDoNothing({ target: seoPages.pageKey });
  }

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
}
