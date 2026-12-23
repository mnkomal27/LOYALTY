import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. profiles — core identity without requiring email addresses
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    phone: text('phone').unique(),
    fullName: text('full_name').notNull(),
    role: text('role').notNull().default('customer'), // 'super_admin' | 'business_owner' | 'staff' | 'customer'
    avatarUrl: text('avatar_url'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_profiles_phone').on(table.phone),
    index('idx_profiles_role').on(table.role),
  ],
);

// 2. subscription_plans
export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(), // 'starter' | 'growth' | 'pro'
  name: text('name').notNull(),
  description: text('description').notNull(),
  monthlyPriceInr: integer('monthly_price_inr').notNull(), // in INR rupees
  yearlyPriceInr: integer('yearly_price_inr').notNull(),
  maxCustomers: integer('max_customers').notNull().default(500),
  maxPrograms: integer('max_programs').notNull().default(1),
  maxStaff: integer('max_staff').notNull().default(1),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. businesses
export const businesses = pgTable(
  'businesses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessCode: text('business_code').notNull().unique(), // e.g., MNP-849201
    slug: text('slug').notNull().unique(),
    ownerProfileId: uuid('owner_profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    ownerName: text('owner_name').notNull(),
    phone: text('phone').notNull(),
    category: text('category').notNull(), // 'Cafe' | 'Restaurant' | 'Bakery' | 'Salon' | 'Supermarket' | 'Retail' | 'Other'
    address: text('address').notNull(),
    city: text('city').notNull().default(''),
    logoUrl: text('logo_url'),
    brandColor: text('brand_color').notNull().default('#141417'),
    cardTheme: text('card_theme').notNull().default('obsidian'), // 'obsidian' | 'graphite' | 'silver' | 'slate'
    status: text('status').notNull().default('pending'), // 'pending' | 'active' | 'suspended' | 'rejected'
    planCode: text('plan_code').notNull().default('starter'),
    maxStampsPerScan: integer('max_stamps_per_scan').notNull().default(5),
    loginPasswordHash: text('login_password_hash'), // scrypt salt:hash set by Super Admin (never exposed)
    businessQrToken: text('business_qr_token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_businesses_status').on(table.status),
    index('idx_businesses_owner').on(table.ownerProfileId),
    index('idx_businesses_code').on(table.businessCode),
  ],
);

// 4. business_members (owners & staff with individual hashed PINs and permissions)
export const businessMembers = pgTable(
  'business_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    staffName: text('staff_name').notNull(),
    staffCode: text('staff_code').notNull(), // unique within business, e.g., STF-102
    phone: text('phone').notNull().default(''),
    role: text('role').notNull().default('staff'), // 'owner' | 'manager' | 'staff'
    pinHash: text('pin_hash').notNull(), // scrypt salt:hash
    permissions: jsonb('permissions')
      .$type<{
        canIssueStamps: boolean;
        canRedeemRewards: boolean;
        canViewCustomers: boolean;
        canManagePrograms: boolean;
      }>()
      .notNull()
      .default({
        canIssueStamps: true,
        canRedeemRewards: true,
        canViewCustomers: true,
        canManagePrograms: false,
      }),
    isActive: boolean('is_active').notNull().default(true),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_business_staff_code').on(table.businessId, table.staffCode),
    index('idx_business_members_business').on(table.businessId),
  ],
);

// 5. customers
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerCode: text('customer_code').notNull().unique(), // e.g., CST-392041
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    walletPinHash: text('wallet_pin_hash'), // scrypt salt:hash of 6-digit security PIN given by staff/owner (never exposed)
    notes: text('notes').notNull().default(''),
    totalVisits: integer('total_visits').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_business_customer_phone').on(table.businessId, table.phone),
    index('idx_customers_phone').on(table.phone),
    index('idx_customers_business').on(table.businessId),
  ],
);

// 6. loyalty_programs
export const loyaltyPrograms = pgTable(
  'loyalty_programs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    stampsRequired: integer('stamps_required').notNull().default(9),
    rewardTitle: text('reward_title').notNull(),
    rewardDescription: text('reward_description').notNull().default(''),
    stampIcon: text('stamp_icon').notNull().default('star'), // 'star' | 'coffee' | 'crown' | 'check' | 'scissors' | 'bag' | 'gem'
    cardBackground: text('card_background').notNull().default('obsidian'), // 'obsidian' | 'graphite' | 'silver' | 'charcoal'
    expiryDays: integer('expiry_days').notNull().default(180),
    isDefault: boolean('is_default').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_loyalty_programs_business').on(table.businessId)],
);

// 7. loyalty_cards
export const loyaltyCards = pgTable(
  'loyalty_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    cardNumber: text('card_number').notNull().unique(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => loyaltyPrograms.id, { onDelete: 'cascade' }),
    currentStamps: integer('current_stamps').notNull().default(0),
    lifetimeStamps: integer('lifetime_stamps').notNull().default(0),
    rewardsAvailable: integer('rewards_available').notNull().default(0),
    rewardsRedeemed: integer('rewards_redeemed').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    status: text('status').notNull().default('active'), // 'active' | 'frozen' | 'expired'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_customer_program_card').on(table.customerId, table.programId),
    index('idx_loyalty_cards_business').on(table.businessId),
    index('idx_loyalty_cards_customer').on(table.customerId),
  ],
);

// 8. qr_tokens (secure unpredictable hashed tokens with revocation)
export const qrTokens = pgTable(
  'qr_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id').references(() => loyaltyCards.id, { onDelete: 'cascade' }),
    tokenType: text('token_type').notNull(), // 'business_enroll' | 'customer_card'
    tokenValue: text('token_value').notNull().unique(), // high-entropy random opaque string (never contains PII)
    tokenHash: text('token_hash').notNull().unique(), // sha256 for fast constant-time lookup
    isRevoked: boolean('is_revoked').notNull().default(false),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastScannedAt: timestamp('last_scanned_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_qr_tokens_card').on(table.cardId),
    index('idx_qr_tokens_business').on(table.businessId),
  ],
);

// 9. stamp_transactions
export const stampTransactions = pgTable(
  'stamp_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id')
      .notNull()
      .references(() => loyaltyCards.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => loyaltyPrograms.id, { onDelete: 'cascade' }),
    staffMemberId: uuid('staff_member_id').references(() => businessMembers.id, {
      onDelete: 'set null',
    }),
    issuedByName: text('issued_by_name').notNull(),
    stampsDelta: integer('stamps_delta').notNull().default(1),
    purchaseAmountInr: integer('purchase_amount_inr').notNull().default(0),
    billReference: text('bill_reference').notNull().default(''),
    note: text('note').notNull().default(''),
    qrTokenId: uuid('qr_token_id').references(() => qrTokens.id, { onDelete: 'set null' }),
    suspiciousFlag: boolean('suspicious_flag').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stamp_tx_business_created').on(table.businessId, table.createdAt),
    index('idx_stamp_tx_card').on(table.cardId),
    index('idx_stamp_tx_customer').on(table.customerId),
  ],
);

// 10. reward_redemptions
export const rewardRedemptions = pgTable(
  'reward_redemptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referenceCode: text('reference_code').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id')
      .notNull()
      .references(() => loyaltyCards.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => loyaltyPrograms.id, { onDelete: 'cascade' }),
    staffMemberId: uuid('staff_member_id').references(() => businessMembers.id, {
      onDelete: 'set null',
    }),
    redeemedByName: text('redeemed_by_name').notNull(),
    rewardTitle: text('reward_title').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_redemptions_business_created').on(table.businessId, table.createdAt),
    index('idx_redemptions_customer').on(table.customerId),
  ],
);

// 11. subscriptions
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    billingCycle: text('billing_cycle').notNull().default('monthly'), // 'monthly' | 'yearly'
    status: text('status').notNull().default('trial'), // 'trial' | 'active' | 'past_due' | 'cancelled'
    amountInr: integer('amount_inr').notNull(),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true })
      .defaultNow()
      .notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    razorpaySubscriptionId: text('razorpay_subscription_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_subscriptions_business').on(table.businessId),
    index('idx_subscriptions_status').on(table.status),
  ],
);

// 12. payment_transactions
export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    planCode: text('plan_code').notNull(),
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    amountInr: integer('amount_inr').notNull(),
    currency: text('currency').notNull().default('INR'),
    provider: text('provider').notNull().default('razorpay'),
    razorpayOrderId: text('razorpay_order_id').unique(),
    razorpayPaymentId: text('razorpay_payment_id').unique(),
    razorpaySignature: text('razorpay_signature'),
    webhookEventId: text('webhook_event_id').unique(),
    status: text('status').notNull().default('created'), // 'created' | 'paid' | 'failed' | 'refunded'
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_payments_business').on(table.businessId)],
);

// 13. admin_settings (single-row global configuration + salted Super Admin PIN hash)
export const adminSettings = pgTable('admin_settings', {
  id: text('id').primaryKey().default('global'),
  platformName: text('platform_name').notNull().default('MNPROJECTS LOYALTY'),
  brandName: text('brand_name').notNull().default('MNPROJECTS'),
  heroHeadline: text('hero_headline')
    .notNull()
    .default('Turn every customer into a loyal customer.'),
  heroSubtitle: text('hero_subtitle')
    .notNull()
    .default(
      'Smart digital loyalty cards, QR rewards and customer management. Everything your business needs in one platform.',
    ),
  promoBannerText: text('promo_banner_text').notNull().default(''),
  logoUrl: text('logo_url'),
  contactPhone: text('contact_phone').notNull().default('+91 90000 00000'),
  contactAddress: text('contact_address').notNull().default('Bengaluru, Karnataka, India'),
  supportHours: text('support_hours').notNull().default('Mon–Sat, 9:00 AM – 7:00 PM IST'),
  defaultMaxStampsPerScan: integer('default_max_stamps_per_scan').notNull().default(5),
  adminDisplayName: text('admin_display_name').notNull().default('KOMAL MN'),
  adminTitle: text('admin_title').notNull().default('Founder & Super Admin'),
  adminBio: text('admin_bio').notNull().default(''),
  adminPhotoUrl: text('admin_photo_url'),
  adminContactNote: text('admin_contact_note').notNull().default(''),
  adminPinHash: text('admin_pin_hash'), // legacy scrypt salt:hash (never exposed to frontend)
  adminEmail: text('admin_email'), // normalized lowercase admin email (used for email/password login)
  adminPasswordHash: text('admin_password_hash'), // scrypt salt:hash (never exposed to frontend)
  adminRecoveryHash: text('admin_recovery_hash'), // scrypt salt:hash for owner recovery
  pinUpdatedAt: timestamp('pin_updated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 14. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorType: text('actor_type').notNull(), // 'super_admin' | 'business_owner' | 'staff' | 'customer' | 'system'
    actorId: text('actor_id').notNull(),
    actorName: text('actor_name').notNull(),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text('ip_address').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_created').on(table.createdAt),
    index('idx_audit_logs_business').on(table.businessId),
    index('idx_audit_logs_action').on(table.action),
  ],
);

// Supporting security & workflow tables

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    role: text('role').notNull(), // 'super_admin' | 'business_owner' | 'staff' | 'customer'
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
    staffMemberId: uuid('staff_member_id').references(() => businessMembers.id, {
      onDelete: 'cascade',
    }),
    displayName: text('display_name').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_auth_sessions_token').on(table.tokenHash)],
);

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    phone: text('phone').notNull(),
    purpose: text('purpose').notNull(), // 'business_register' | 'business_login' | 'customer_login'
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_otp_phone_purpose').on(table.phone, table.purpose)],
);

export const loginRateLimits = pgTable('login_rate_limits', {
  key: text('key').primaryKey(),
  attempts: integer('attempts').notNull().default(0),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }).defaultNow().notNull(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
});

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
    recipientRole: text('recipient_role').notNull(), // 'customer' | 'business_owner' | 'super_admin'
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('info'), // 'stamp' | 'reward_unlocked' | 'reward_redeemed' | 'offer' | 'system'
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_customer').on(table.customerId),
    index('idx_notifications_business').on(table.businessId),
  ],
);

export const promotionalOffers = pgTable('promotional_offers', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  discountPercent: integer('discount_percent').notNull(),
  appliesToPlan: text('applies_to_plan').notNull().default('all'),
  validUntil: timestamp('valid_until', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  businessName: text('business_name').notNull().default(''),
  category: text('category').notNull().default('Cafe'),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // 'new' | 'reviewed'
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 21. seo_settings (global technical SEO & analytics config)
export const seoSettings = pgTable('seo_settings', {
  id: text('id').primaryKey().default('global'),
  siteUrl: text('site_url').notNull().default(''),
  organizationName: text('organization_name').notNull().default('MNPROJECTS'),
  defaultOgImage: text('default_og_image'),
  googleSiteVerification: text('google_site_verification').notNull().default(''),
  ga4MeasurementId: text('ga4_measurement_id').notNull().default(''),
  requireCookieConsent: boolean('require_cookie_consent').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 22. seo_pages (per-page SEO metadata and indexing rules)
export const seoPages = pgTable('seo_pages', {
  id: uuid('id').defaultRandom().primaryKey(),
  pageKey: text('page_key').notNull().unique(),
  path: text('path').notNull(),
  label: text('label').notNull(),
  title: text('title').notNull(),
  metaDescription: text('meta_description').notNull(),
  keywords: text('keywords').notNull().default(''),
  canonicalUrl: text('canonical_url').notNull().default(''),
  ogImage: text('og_image'),
  defaultImageAlt: text('default_image_alt').notNull().default(''),
  isIndexable: boolean('is_indexable').notNull().default(false),
  isSystemPrivate: boolean('is_system_private').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

