var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/server/vercel-entry.ts
import "dotenv/config";

// src/server/app.ts
import express from "express";

// src/server/routes/public.ts
import { Router as Router2 } from "express";
import { and as and2, desc, eq as eq5, gt as gt2, ilike, inArray, isNull as isNull2, asc as asc2, or, sql as sql2 } from "drizzle-orm";
import { z as z2 } from "zod";

// src/db/index.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  adminSettings: () => adminSettings,
  auditLogs: () => auditLogs,
  authSessions: () => authSessions,
  businessMembers: () => businessMembers,
  businesses: () => businesses,
  contactInquiries: () => contactInquiries,
  customers: () => customers,
  loginRateLimits: () => loginRateLimits,
  loyaltyCards: () => loyaltyCards,
  loyaltyPrograms: () => loyaltyPrograms,
  notifications: () => notifications,
  otpChallenges: () => otpChallenges,
  paymentTransactions: () => paymentTransactions,
  profiles: () => profiles,
  promotionalOffers: () => promotionalOffers,
  qrTokens: () => qrTokens,
  rewardRedemptions: () => rewardRedemptions,
  seoPages: () => seoPages,
  seoSettings: () => seoSettings,
  stampTransactions: () => stampTransactions,
  subscriptionPlans: () => subscriptionPlans,
  subscriptions: () => subscriptions
});
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex
} from "drizzle-orm/pg-core";
var profiles = pgTable(
  "profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    firebaseUid: text("firebase_uid").unique(),
    phone: text("phone").unique(),
    fullName: text("full_name").notNull(),
    role: text("role").notNull().default("customer"),
    // 'super_admin' | 'business_owner' | 'staff' | 'customer'
    avatarUrl: text("avatar_url"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_profiles_phone").on(table.phone),
    index("idx_profiles_role").on(table.role)
  ]
);
var subscriptionPlans = pgTable("subscription_plans", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  // 'starter' | 'growth' | 'pro'
  name: text("name").notNull(),
  description: text("description").notNull(),
  monthlyPriceInr: integer("monthly_price_inr").notNull(),
  // in INR rupees
  yearlyPriceInr: integer("yearly_price_inr").notNull(),
  maxCustomers: integer("max_customers").notNull().default(500),
  maxPrograms: integer("max_programs").notNull().default(1),
  maxStaff: integer("max_staff").notNull().default(1),
  features: jsonb("features").$type().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var businesses = pgTable(
  "businesses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessCode: text("business_code").notNull().unique(),
    // e.g., MNP-849201
    slug: text("slug").notNull().unique(),
    ownerProfileId: uuid("owner_profile_id").notNull().references(() => profiles.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    ownerName: text("owner_name").notNull(),
    phone: text("phone").notNull(),
    category: text("category").notNull(),
    // 'Cafe' | 'Restaurant' | 'Bakery' | 'Salon' | 'Supermarket' | 'Retail' | 'Other'
    address: text("address").notNull(),
    city: text("city").notNull().default(""),
    logoUrl: text("logo_url"),
    brandColor: text("brand_color").notNull().default("#141417"),
    cardTheme: text("card_theme").notNull().default("obsidian"),
    // 'obsidian' | 'graphite' | 'silver' | 'slate'
    status: text("status").notNull().default("pending"),
    // 'pending' | 'active' | 'suspended' | 'rejected'
    planCode: text("plan_code").notNull().default("starter"),
    maxStampsPerScan: integer("max_stamps_per_scan").notNull().default(5),
    loginPasswordHash: text("login_password_hash"),
    // scrypt salt:hash set by Super Admin (never exposed)
    businessQrToken: text("business_qr_token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_businesses_status").on(table.status),
    index("idx_businesses_owner").on(table.ownerProfileId),
    index("idx_businesses_code").on(table.businessCode)
  ]
);
var businessMembers = pgTable(
  "business_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    staffName: text("staff_name").notNull(),
    staffCode: text("staff_code").notNull(),
    // unique within business, e.g., STF-102
    phone: text("phone").notNull().default(""),
    role: text("role").notNull().default("staff"),
    // 'owner' | 'manager' | 'staff'
    pinHash: text("pin_hash").notNull(),
    // scrypt salt:hash
    permissions: jsonb("permissions").$type().notNull().default({
      canIssueStamps: true,
      canRedeemRewards: true,
      canViewCustomers: true,
      canManagePrograms: false
    }),
    isActive: boolean("is_active").notNull().default(true),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("uq_business_staff_code").on(table.businessId, table.staffCode),
    index("idx_business_members_business").on(table.businessId)
  ]
);
var customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerCode: text("customer_code").notNull().unique(),
    // e.g., CST-392041
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    walletPinHash: text("wallet_pin_hash"),
    // scrypt salt:hash of 6-digit security PIN given by staff/owner (never exposed)
    notes: text("notes").notNull().default(""),
    totalVisits: integer("total_visits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("uq_business_customer_phone").on(table.businessId, table.phone),
    index("idx_customers_phone").on(table.phone),
    index("idx_customers_business").on(table.businessId)
  ]
);
var loyaltyPrograms = pgTable(
  "loyalty_programs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    stampsRequired: integer("stamps_required").notNull().default(9),
    rewardTitle: text("reward_title").notNull(),
    rewardDescription: text("reward_description").notNull().default(""),
    stampIcon: text("stamp_icon").notNull().default("star"),
    // 'star' | 'coffee' | 'crown' | 'check' | 'scissors' | 'bag' | 'gem'
    cardBackground: text("card_background").notNull().default("obsidian"),
    // 'obsidian' | 'graphite' | 'silver' | 'charcoal'
    expiryDays: integer("expiry_days").notNull().default(180),
    isDefault: boolean("is_default").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("idx_loyalty_programs_business").on(table.businessId)]
);
var loyaltyCards = pgTable(
  "loyalty_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cardNumber: text("card_number").notNull().unique(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "cascade" }),
    currentStamps: integer("current_stamps").notNull().default(0),
    lifetimeStamps: integer("lifetime_stamps").notNull().default(0),
    rewardsAvailable: integer("rewards_available").notNull().default(0),
    rewardsRedeemed: integer("rewards_redeemed").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: text("status").notNull().default("active"),
    // 'active' | 'frozen' | 'expired'
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("uq_customer_program_card").on(table.customerId, table.programId),
    index("idx_loyalty_cards_business").on(table.businessId),
    index("idx_loyalty_cards_customer").on(table.customerId)
  ]
);
var qrTokens = pgTable(
  "qr_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").references(() => loyaltyCards.id, { onDelete: "cascade" }),
    tokenType: text("token_type").notNull(),
    // 'business_enroll' | 'customer_card'
    tokenValue: text("token_value").notNull().unique(),
    // high-entropy random opaque string (never contains PII)
    tokenHash: text("token_hash").notNull().unique(),
    // sha256 for fast constant-time lookup
    isRevoked: boolean("is_revoked").notNull().default(false),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    lastScannedAt: timestamp("last_scanned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_qr_tokens_card").on(table.cardId),
    index("idx_qr_tokens_business").on(table.businessId)
  ]
);
var stampTransactions = pgTable(
  "stamp_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").notNull().references(() => loyaltyCards.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "cascade" }),
    staffMemberId: uuid("staff_member_id").references(() => businessMembers.id, {
      onDelete: "set null"
    }),
    issuedByName: text("issued_by_name").notNull(),
    stampsDelta: integer("stamps_delta").notNull().default(1),
    purchaseAmountInr: integer("purchase_amount_inr").notNull().default(0),
    billReference: text("bill_reference").notNull().default(""),
    note: text("note").notNull().default(""),
    qrTokenId: uuid("qr_token_id").references(() => qrTokens.id, { onDelete: "set null" }),
    suspiciousFlag: boolean("suspicious_flag").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_stamp_tx_business_created").on(table.businessId, table.createdAt),
    index("idx_stamp_tx_card").on(table.cardId),
    index("idx_stamp_tx_customer").on(table.customerId)
  ]
);
var rewardRedemptions = pgTable(
  "reward_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceCode: text("reference_code").notNull().unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    cardId: uuid("card_id").notNull().references(() => loyaltyCards.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "cascade" }),
    staffMemberId: uuid("staff_member_id").references(() => businessMembers.id, {
      onDelete: "set null"
    }),
    redeemedByName: text("redeemed_by_name").notNull(),
    rewardTitle: text("reward_title").notNull(),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_redemptions_business_created").on(table.businessId, table.createdAt),
    index("idx_redemptions_customer").on(table.customerId)
  ]
);
var subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    planId: uuid("plan_id").notNull().references(() => subscriptionPlans.id, { onDelete: "restrict" }),
    billingCycle: text("billing_cycle").notNull().default("monthly"),
    // 'monthly' | 'yearly'
    status: text("status").notNull().default("trial"),
    // 'trial' | 'active' | 'past_due' | 'cancelled'
    amountInr: integer("amount_inr").notNull(),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }).defaultNow().notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    razorpaySubscriptionId: text("razorpay_subscription_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_subscriptions_business").on(table.businessId),
    index("idx_subscriptions_status").on(table.status)
  ]
);
var paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null"
    }),
    planCode: text("plan_code").notNull(),
    billingCycle: text("billing_cycle").notNull().default("monthly"),
    amountInr: integer("amount_inr").notNull(),
    currency: text("currency").notNull().default("INR"),
    provider: text("provider").notNull().default("razorpay"),
    razorpayOrderId: text("razorpay_order_id").unique(),
    razorpayPaymentId: text("razorpay_payment_id").unique(),
    razorpaySignature: text("razorpay_signature"),
    webhookEventId: text("webhook_event_id").unique(),
    status: text("status").notNull().default("created"),
    // 'created' | 'paid' | 'failed' | 'refunded'
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("idx_payments_business").on(table.businessId)]
);
var adminSettings = pgTable("admin_settings", {
  id: text("id").primaryKey().default("global"),
  platformName: text("platform_name").notNull().default("MNPROJECTS LOYALTY"),
  brandName: text("brand_name").notNull().default("MNPROJECTS"),
  heroHeadline: text("hero_headline").notNull().default("Turn every customer into a loyal customer."),
  heroSubtitle: text("hero_subtitle").notNull().default(
    "Smart digital loyalty cards, QR rewards and customer management. Everything your business needs in one platform."
  ),
  promoBannerText: text("promo_banner_text").notNull().default(""),
  logoUrl: text("logo_url"),
  contactPhone: text("contact_phone").notNull().default("+91 90000 00000"),
  contactAddress: text("contact_address").notNull().default("Bengaluru, Karnataka, India"),
  supportHours: text("support_hours").notNull().default("Mon\u2013Sat, 9:00 AM \u2013 7:00 PM IST"),
  defaultMaxStampsPerScan: integer("default_max_stamps_per_scan").notNull().default(5),
  adminDisplayName: text("admin_display_name").notNull().default("KOMAL MN"),
  adminTitle: text("admin_title").notNull().default("Founder & Super Admin"),
  adminBio: text("admin_bio").notNull().default(""),
  adminPhotoUrl: text("admin_photo_url"),
  adminContactNote: text("admin_contact_note").notNull().default(""),
  adminPinHash: text("admin_pin_hash"),
  // scrypt salt:hash (never exposed to frontend)
  adminRecoveryHash: text("admin_recovery_hash"),
  // scrypt salt:hash for owner recovery
  pinUpdatedAt: timestamp("pin_updated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorType: text("actor_type").notNull(),
    // 'super_admin' | 'business_owner' | 'staff' | 'customer' | 'system'
    actorId: text("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull().default(""),
    metadata: jsonb("metadata").$type().notNull().default({}),
    ipAddress: text("ip_address").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_audit_logs_created").on(table.createdAt),
    index("idx_audit_logs_business").on(table.businessId),
    index("idx_audit_logs_action").on(table.action)
  ]
);
var authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    role: text("role").notNull(),
    // 'super_admin' | 'business_owner' | 'staff' | 'customer'
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    staffMemberId: uuid("staff_member_id").references(() => businessMembers.id, {
      onDelete: "cascade"
    }),
    displayName: text("display_name").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("idx_auth_sessions_token").on(table.tokenHash)]
);
var otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    phone: text("phone").notNull(),
    purpose: text("purpose").notNull(),
    // 'business_register' | 'business_login' | 'customer_login'
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [index("idx_otp_phone_purpose").on(table.phone, table.purpose)]
);
var loginRateLimits = pgTable("login_rate_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull().default(0),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }).defaultNow().notNull(),
  lockedUntil: timestamp("locked_until", { withTimezone: true })
});
var notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    recipientRole: text("recipient_role").notNull(),
    // 'customer' | 'business_owner' | 'super_admin'
    title: text("title").notNull(),
    message: text("message").notNull(),
    type: text("type").notNull().default("info"),
    // 'stamp' | 'reward_unlocked' | 'reward_redeemed' | 'offer' | 'system'
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => [
    index("idx_notifications_customer").on(table.customerId),
    index("idx_notifications_business").on(table.businessId)
  ]
);
var promotionalOffers = pgTable("promotional_offers", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  discountPercent: integer("discount_percent").notNull(),
  appliesToPlan: text("applies_to_plan").notNull().default("all"),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
var contactInquiries = pgTable("contact_inquiries", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  businessName: text("business_name").notNull().default(""),
  category: text("category").notNull().default("Cafe"),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"),
  // 'new' | 'reviewed'
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
var seoSettings = pgTable("seo_settings", {
  id: text("id").primaryKey().default("global"),
  siteUrl: text("site_url").notNull().default(""),
  organizationName: text("organization_name").notNull().default("MNPROJECTS"),
  defaultOgImage: text("default_og_image"),
  googleSiteVerification: text("google_site_verification").notNull().default(""),
  ga4MeasurementId: text("ga4_measurement_id").notNull().default(""),
  requireCookieConsent: boolean("require_cookie_consent").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});
var seoPages = pgTable("seo_pages", {
  id: uuid("id").defaultRandom().primaryKey(),
  pageKey: text("page_key").notNull().unique(),
  path: text("path").notNull(),
  label: text("label").notNull(),
  title: text("title").notNull(),
  metaDescription: text("meta_description").notNull(),
  keywords: text("keywords").notNull().default(""),
  canonicalUrl: text("canonical_url").notNull().default(""),
  ogImage: text("og_image"),
  defaultImageAlt: text("default_image_alt").notNull().default(""),
  isIndexable: boolean("is_indexable").notNull().default(false),
  isSystemPrivate: boolean("is_system_private").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
});

// src/db/index.ts
var createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env["DATABASE_URL"]?.trim();
    const maxClients = process.env["VERCEL"] ? 3 : 10;
    const rejectUnauthorized = process.env["PG_SSL_REJECT_UNAUTHORIZED"] !== "false";
    if (databaseUrl) {
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized },
        max: maxClients,
        idleTimeoutMillis: 15e3,
        connectionTimeoutMillis: 15e3,
        keepAlive: true,
        statement_timeout: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env["SQL_HOST"],
        user: process.env["SQL_USER"],
        password: process.env["SQL_PASSWORD"],
        database: process.env["SQL_DB_NAME"],
        max: maxClients,
        idleTimeoutMillis: 15e3,
        connectionTimeoutMillis: 15e3,
        keepAlive: true,
        statement_timeout: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/middleware/auth.ts
import crypto from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";

// src/lib/firebase-admin.ts
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "subtle-informatics-0k4jk",
  appId: "1:756010183390:web:2018cbe7c21dcf0987f04f",
  apiKey: "AIzaSyABUXREdF3boVPn6nHPJdhtIv7_IWpW3nY",
  authDomain: "subtle-informatics-0k4jk.firebaseapp.com",
  storageBucket: "subtle-informatics-0k4jk.firebasestorage.app",
  messagingSenderId: "756010183390",
  measurementId: "",
  oAuthClientId: "756010183390-oau3bq5updvv770ogfkkjlf9apkom16u.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var projectId = process.env["FIREBASE_PROJECT_ID"]?.trim() || firebase_applet_config_default.projectId;
var adminApp = getApps().length ? getApp() : initializeApp({
  projectId
});
var adminAuth = getAuth(adminApp);

// src/middleware/auth.ts
function hashToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}
function hashSecret(secret) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(secret, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifySecret(secret, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}
async function createSession(params) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + (params.ttlHours ?? 24) * 60 * 60 * 1e3);
  await db.insert(authSessions).values({
    tokenHash,
    role: params.role,
    profileId: params.profileId ?? null,
    businessId: params.businessId ?? null,
    staffMemberId: params.staffMemberId ?? null,
    displayName: params.displayName,
    expiresAt
  });
  return { token, expiresAt };
}
async function revokeSessionByToken(token) {
  const tokenHash = hashToken(token);
  await db.update(authSessions).set({ revokedAt: /* @__PURE__ */ new Date() }).where(eq(authSessions.tokenHash, tokenHash));
}
function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication required. Please sign in." });
      return;
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: "Authentication token is empty." });
      return;
    }
    try {
      const tokenHash = hashToken(token);
      const querySession = () => db.select().from(authSessions).where(
        and(
          eq(authSessions.tokenHash, tokenHash),
          isNull(authSessions.revokedAt),
          gt(authSessions.expiresAt, sql`now()`)
        )
      ).limit(1);
      let rows;
      try {
        rows = await querySession();
      } catch (firstErr) {
        const msg = `${firstErr?.message ?? ""} ${firstErr?.cause?.message ?? ""} ${firstErr?.cause?.code ?? ""}`;
        if (/ECONNRESET|ECONNREFUSED|ETIMEDOUT|57P01|08006|08003|Connection terminated|socket hang up/i.test(msg)) {
          rows = await querySession();
        } else {
          throw firstErr;
        }
      }
      const session = rows[0];
      if (!session) {
        if (token.split(".").length === 3) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            req.firebaseUid = decoded.uid;
            res.status(403).json({ error: "Portal session required for this action." });
            return;
          } catch {
          }
        }
        res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
        return;
      }
      const role = session.role;
      if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
        res.status(403).json({ error: "You do not have permission to perform this action." });
        return;
      }
      req.session = {
        id: session.id,
        role,
        profileId: session.profileId,
        businessId: session.businessId,
        staffMemberId: session.staffMemberId,
        displayName: session.displayName
      };
      next();
    } catch (error) {
      const cause = error?.cause;
      console.error("Session verification error:", {
        code: cause?.code,
        message: cause?.message ?? (error instanceof Error ? error.message : String(error))
      });
      res.status(503).json({ error: "Temporary database issue verifying session. Please retry." });
    }
  };
}

// src/server/seed.ts
import { eq as eq2 } from "drizzle-orm";
var seededOnce = false;
var seedPromise = null;
var DEFAULT_PLANS = [
  {
    code: "starter",
    name: "Starter",
    description: "For independent caf\xE9s, bakeries, and local shops launching digital loyalty.",
    monthlyPriceInr: 499,
    yearlyPriceInr: 4990,
    maxCustomers: 500,
    maxPrograms: 1,
    maxStaff: 2,
    features: [
      "Digital loyalty cards",
      "Business & customer QR generation",
      "Stamp collection & verification",
      "Basic rewards & expiry dates",
      "Customer management directory"
    ],
    sortOrder: 1
  },
  {
    code: "growth",
    name: "Growth",
    description: "For growing restaurants, salons, and multi-counter retail stores.",
    monthlyPriceInr: 999,
    yearlyPriceInr: 9990,
    maxCustomers: 2500,
    maxPrograms: 5,
    maxStaff: 8,
    features: [
      "Everything in Starter",
      "Individual staff accounts & PINs",
      "Multiple loyalty programs",
      "Full transaction & redemption history",
      "Customer analytics & CSV exports"
    ],
    sortOrder: 2
  },
  {
    code: "pro",
    name: "Pro",
    description: "For high-volume brands and multi-branch businesses across India.",
    monthlyPriceInr: 1999,
    yearlyPriceInr: 19990,
    maxCustomers: 25e3,
    maxPrograms: 25,
    maxStaff: 50,
    features: [
      "Everything in Growth",
      "Granular staff role permissions",
      "Custom metallic loyalty card design",
      "Advanced business & cohort reports",
      "Priority onboarding support"
    ],
    sortOrder: 3
  }
];
async function ensurePlatformSeeded() {
  if (seededOnce) return;
  if (!seedPromise) {
    seedPromise = runPlatformSeed().then(() => {
      seededOnce = true;
    }).catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}
async function runPlatformSeed() {
  for (const plan of DEFAULT_PLANS) {
    await db.insert(subscriptionPlans).values(plan).onConflictDoNothing({ target: subscriptionPlans.code });
  }
  await db.insert(adminSettings).values({ id: "global" }).onConflictDoNothing({ target: adminSettings.id });
  await db.insert(seoSettings).values({
    id: "global",
    organizationName: "MNPROJECTS",
    defaultOgImage: "/assets/aistudio/logo_mn_0dae1ba5.jpeg",
    requireCookieConsent: true
  }).onConflictDoNothing({ target: seoSettings.id });
  const DEFAULT_SEO_PAGES = [
    {
      pageKey: "home",
      path: "/",
      label: "Home Page (Public)",
      title: "MNPROJECTS LOYALTY \u2014 Digital Loyalty Cards & QR Rewards",
      metaDescription: "Smart digital loyalty cards, QR stamp rewards, staff scanner, and customer management built for caf\xE9s, restaurants, salons, and retail stores in India.",
      keywords: "digital loyalty cards, QR rewards India, stamp card app, cafe loyalty program, customer retention SaaS, MNPROJECTS LOYALTY",
      canonicalUrl: "",
      ogImage: "/assets/aistudio/logo_mn_0dae1ba5.jpeg",
      defaultImageAlt: "MNPROJECTS LOYALTY metallic digital stamp cards, QR rewards workflow, and customer wallet",
      isIndexable: true,
      isSystemPrivate: false
    },
    {
      pageKey: "business",
      path: "/#/business",
      label: "Business Owner Portal (Private)",
      title: "Business Portal \u2014 MNPROJECTS LOYALTY",
      metaDescription: "Private business owner dashboard for managing loyalty programs, customers, staff access, QR codes, and reports.",
      keywords: "",
      canonicalUrl: "",
      ogImage: null,
      defaultImageAlt: "Business Owner Dashboard",
      isIndexable: false,
      isSystemPrivate: true
    },
    {
      pageKey: "staff",
      path: "/#/staff",
      label: "Staff QR Scanner (Private)",
      title: "Staff QR Scanner \u2014 MNPROJECTS LOYALTY",
      metaDescription: "Private counter scanner for issuing digital loyalty cards, awarding stamps, and redeeming customer rewards.",
      keywords: "",
      canonicalUrl: "",
      ogImage: null,
      defaultImageAlt: "Staff QR Scanner",
      isIndexable: false,
      isSystemPrivate: true
    },
    {
      pageKey: "admin",
      path: "/#/admin",
      label: "Super Admin Control Panel (Private)",
      title: "Super Admin \u2014 MNPROJECTS LOYALTY",
      metaDescription: "Private platform administration portal for MNPROJECTS LOYALTY.",
      keywords: "",
      canonicalUrl: "",
      ogImage: null,
      defaultImageAlt: "Super Admin Portal",
      isIndexable: false,
      isSystemPrivate: true
    },
    {
      pageKey: "wallet",
      path: "/wallet",
      label: "Customer QR Wallet (Private)",
      title: "My Loyalty Wallet \u2014 MNPROJECTS LOYALTY",
      metaDescription: "PIN-protected personal digital loyalty wallet showing only your stamps and unlocked rewards.",
      keywords: "",
      canonicalUrl: "",
      ogImage: null,
      defaultImageAlt: "Personal Digital Loyalty Wallet",
      isIndexable: false,
      isSystemPrivate: true
    }
  ];
  for (const page of DEFAULT_SEO_PAGES) {
    await db.insert(seoPages).values(page).onConflictDoNothing({ target: seoPages.pageKey });
  }
  const envPin = (process.env["SUPER_ADMIN_INITIAL_PIN"] ?? "").trim();
  const envRecovery = (process.env["ADMIN_RECOVERY_KEY"] ?? "").trim();
  if (/^\d{6}$/.test(envPin)) {
    const existing = await db.select({ adminPinHash: adminSettings.adminPinHash }).from(adminSettings).where(eq2(adminSettings.id, "global")).limit(1);
    if (!existing[0]?.adminPinHash) {
      await db.update(adminSettings).set({
        adminPinHash: hashSecret(envPin),
        adminRecoveryHash: envRecovery ? hashSecret(envRecovery) : null,
        pinUpdatedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(adminSettings.id, "global"));
    }
  }
}

// src/server/routes/seo.ts
import { Router } from "express";
import { asc, eq as eq4 } from "drizzle-orm";
import { z } from "zod";

// src/server/utils.ts
import crypto2 from "node:crypto";
import { eq as eq3 } from "drizzle-orm";
function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress ?? "unknown";
}
function normalizeIndianPhone(input) {
  const digits = input.replace(/[^\d]/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}
function generateOpaqueToken(bytes = 24) {
  return crypto2.randomBytes(bytes).toString("base64url");
}
function generateCode(prefix, length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto2.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[buf[i] % chars.length];
  }
  return `${prefix}-${out}`;
}
function generateNumericOtp(digits = 6) {
  const max = 10 ** digits;
  const num = crypto2.randomInt(0, max);
  return String(num).padStart(digits, "0");
}
function slugify(text2) {
  return text2.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "business";
}
function sanitizeImageUrl(url) {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 75e4) return null;
    return trimmed;
  }
  return null;
}
function escapeCsvCell(value) {
  let str = value === null || value === void 0 ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
function toCsv(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const body = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
  return `${headerLine}\r
${body}`;
}
async function checkRateLimit(key) {
  const rows = await db.select().from(loginRateLimits).where(eq3(loginRateLimits.key, key)).limit(1);
  const row = rows[0];
  if (!row) return { allowed: true, lockedUntil: null };
  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    return { allowed: false, lockedUntil: row.lockedUntil };
  }
  return { allowed: true, lockedUntil: null };
}
async function recordFailedAttempt(key, maxAttempts = 5, lockMinutes = 15) {
  const rows = await db.select().from(loginRateLimits).where(eq3(loginRateLimits.key, key)).limit(1);
  const now = /* @__PURE__ */ new Date();
  const row = rows[0];
  const wasExpiredLock = row?.lockedUntil && row.lockedUntil.getTime() <= now.getTime();
  const nextAttempts = wasExpiredLock ? 1 : (row?.attempts ?? 0) + 1;
  const shouldLock = nextAttempts >= maxAttempts;
  const lockedUntil = shouldLock ? new Date(now.getTime() + lockMinutes * 60 * 1e3) : null;
  await db.insert(loginRateLimits).values({
    key,
    attempts: nextAttempts,
    lastAttemptAt: now,
    lockedUntil
  }).onConflictDoUpdate({
    target: loginRateLimits.key,
    set: {
      attempts: nextAttempts,
      lastAttemptAt: now,
      lockedUntil
    }
  });
  return {
    lockedUntil,
    remaining: Math.max(0, maxAttempts - nextAttempts)
  };
}
async function clearRateLimit(key) {
  await db.delete(loginRateLimits).where(eq3(loginRateLimits.key, key));
}
async function writeAuditLog(params) {
  try {
    await db.insert(auditLogs).values({
      actorType: params.actorType,
      actorId: params.actorId,
      actorName: params.actorName,
      businessId: params.businessId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? "",
      metadata: params.metadata ?? {},
      ipAddress: params.ipAddress ?? ""
    });
  } catch (err) {
    console.error("Audit log insert failed:", err);
  }
}
async function createNotification(params) {
  try {
    await db.insert(notifications).values({
      businessId: params.businessId ?? null,
      customerId: params.customerId ?? null,
      recipientRole: params.recipientRole,
      title: params.title,
      message: params.message,
      type: params.type
    });
  } catch (err) {
    console.error("Notification insert failed:", err);
  }
}
async function dispatchSmsOtp(phone, code) {
  const provider = (process.env["SMS_PROVIDER"] ?? "").toLowerCase().trim();
  if (provider === "twilio") {
    const sid = process.env["TWILIO_ACCOUNT_SID"];
    const token = process.env["TWILIO_AUTH_TOKEN"];
    const from = process.env["TWILIO_FROM_NUMBER"];
    if (!sid || !token || !from) {
      return { delivered: false, provider: "twilio", error: "Twilio credentials not configured." };
    }
    try {
      const auth = Buffer.from(`${sid}:${token}`).toString("base64");
      const body = new URLSearchParams({
        To: phone,
        From: from,
        Body: `Your MNPROJECTS LOYALTY verification code is ${code}. It expires in 10 minutes.`
      });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: body.toString(),
        signal: AbortSignal.timeout(8e3)
      });
      if (!resp.ok) {
        return { delivered: false, provider: "twilio", error: `Twilio returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: "twilio" };
    } catch (err) {
      console.error("Twilio SMS error:", err);
      return { delivered: false, provider: "twilio", error: "Unable to reach Twilio SMS gateway." };
    }
  }
  if (provider === "fast2sms") {
    const apiKey = process.env["SMS_API_KEY"];
    if (!apiKey) {
      return { delivered: false, provider: "fast2sms", error: "SMS_API_KEY not configured." };
    }
    try {
      const tenDigits = phone.replace(/^\+91/, "");
      const resp = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: {
          authorization: apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          route: "otp",
          variables_values: code,
          numbers: tenDigits
        }),
        signal: AbortSignal.timeout(8e3)
      });
      if (!resp.ok) {
        return { delivered: false, provider: "fast2sms", error: `Fast2SMS returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: "fast2sms" };
    } catch (err) {
      console.error("Fast2SMS error:", err);
      return { delivered: false, provider: "fast2sms", error: "Unable to reach Fast2SMS gateway." };
    }
  }
  if (provider === "msg91") {
    const apiKey = process.env["SMS_API_KEY"];
    if (!apiKey) {
      return { delivered: false, provider: "msg91", error: "MSG91 SMS_API_KEY not configured." };
    }
    try {
      const resp = await fetch("https://control.msg91.com/api/v5/otp", {
        method: "POST",
        headers: {
          authkey: apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          mobile: phone.replace(/^\+/, ""),
          otp: code
        }),
        signal: AbortSignal.timeout(8e3)
      });
      if (!resp.ok) {
        return { delivered: false, provider: "msg91", error: `MSG91 returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: "msg91" };
    } catch (err) {
      console.error("MSG91 error:", err);
      return { delivered: false, provider: "msg91", error: "Unable to reach MSG91 gateway." };
    }
  }
  return { delivered: false, provider: "unconfigured" };
}

// src/server/routes/seo.ts
var seoRouter = Router();
var seoRootRouter = Router();
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function sanitizeSafeUrl(raw, allowRelative = false) {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (allowRelative && trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    if (/[\u0000-\u001F\u007F"'<>]/.test(trimmed)) return "";
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.toString().replace(/\/+$/, parsed.pathname === "/" ? "" : "");
  } catch {
    return "";
  }
}
function resolveBaseUrl(req, configuredSiteUrl) {
  const fromDb = sanitizeSafeUrl(configuredSiteUrl, false);
  if (fromDb) return fromDb.replace(/\/+$/, "");
  const fromEnv = sanitizeSafeUrl(process.env["APP_URL"], false);
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  const protoHeader = req.headers["x-forwarded-proto"]?.split(",")[0]?.trim();
  const proto = protoHeader === "https" || protoHeader === "http" ? protoHeader : req.protocol || "https";
  const hostHeader = req.headers["x-forwarded-host"]?.split(",")[0]?.trim() || req.get("host") || "";
  const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(hostHeader) ? hostHeader : "";
  if (!safeHost) return "https://loyalty.mnprojects.in";
  return `${proto}://${safeHost}`;
}
var SEO_CACHE_TTL_MS = 6e4;
var seoCache = null;
var seoInflight = null;
function invalidateSeoCache() {
  seoCache = null;
}
async function loadSeoBundle() {
  const now = Date.now();
  if (seoCache && seoCache.expiresAt > now) {
    return seoCache.data;
  }
  if (!seoInflight) {
    seoInflight = (async () => {
      await ensurePlatformSeeded();
      const [settingsRows, pageRows, bizCfgRows] = await Promise.all([
        db.select().from(seoSettings).where(eq4(seoSettings.id, "global")).limit(1),
        db.select().from(seoPages).orderBy(asc(seoPages.isSystemPrivate), asc(seoPages.label)),
        db.select({
          platformName: adminSettings.platformName,
          brandName: adminSettings.brandName,
          heroSubtitle: adminSettings.heroSubtitle,
          contactPhone: adminSettings.contactPhone,
          contactAddress: adminSettings.contactAddress
        }).from(adminSettings).where(eq4(adminSettings.id, "global")).limit(1)
      ]);
      const data = {
        settings: settingsRows[0] ?? {
          id: "global",
          siteUrl: "",
          organizationName: "MNPROJECTS",
          defaultOgImage: "/assets/aistudio/logo_mn_0dae1ba5.jpeg",
          googleSiteVerification: "",
          ga4MeasurementId: "",
          requireCookieConsent: true,
          updatedAt: /* @__PURE__ */ new Date()
        },
        pages: pageRows,
        siteInfo: bizCfgRows[0] ?? null
      };
      seoCache = { data, expiresAt: Date.now() + SEO_CACHE_TTL_MS };
      return data;
    })().finally(() => {
      seoInflight = null;
    });
  }
  return seoInflight;
}
seoRouter.get("/public/seo", async (_req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({ settings, pages });
  } catch (err) {
    console.error("Public SEO fetch error:", err);
    res.status(500).json({ error: "Failed to load SEO configuration." });
  }
});
seoRootRouter.get("/robots.txt", async (req, res) => {
  try {
    const { settings } = await loadSeoBundle();
    const baseUrl = resolveBaseUrl(req, settings.siteUrl);
    const body = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      "Disallow: /admin",
      "Disallow: /business",
      "Disallow: /staff",
      "Disallow: /wallet/",
      "Disallow: /join/",
      "Disallow: /w/",
      `Sitemap: ${baseUrl}/sitemap.xml`,
      ""
    ].join("\n");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.send(body);
  } catch (err) {
    console.error("robots.txt error:", err);
    res.status(500).type("text/plain").send("User-agent: *\nDisallow: /api/\n");
  }
});
seoRootRouter.get("/sitemap.xml", async (req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    const baseUrl = resolveBaseUrl(req, settings.siteUrl);
    const indexablePublic = pages.filter((p) => p.isIndexable && !p.isSystemPrivate);
    const urlsXml = indexablePublic.map((p) => {
      const loc = sanitizeSafeUrl(p.canonicalUrl, false) || `${baseUrl}${p.path.startsWith("/") ? p.path : `/${p.path}`}`;
      const lastmod = (p.updatedAt ? new Date(p.updatedAt) : /* @__PURE__ */ new Date()).toISOString().split("T")[0];
      return [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
        "    <changefreq>weekly</changefreq>",
        `    <priority>${p.pageKey === "home" ? "1.0" : "0.8"}</priority>`,
        "  </url>"
      ].join("\n");
    }).join("\n");
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urlsXml,
      "</urlset>",
      ""
    ].join("\n");
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.send(xml);
  } catch (err) {
    console.error("sitemap.xml error:", err);
    res.status(500).type("text/plain").send("Unable to generate sitemap.");
  }
});
function extractGoogleVerificationToken(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.includes("<") && /google-site-verification/i.test(trimmed)) {
    const contentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
    if (contentMatch?.[1]) return contentMatch[1].trim();
  }
  return trimmed;
}
var seoSettingsSchema = z.object({
  siteUrl: z.string().trim().max(255).optional().default(""),
  organizationName: z.string().trim().min(2).max(120).optional().default("MNPROJECTS"),
  defaultOgImage: z.string().trim().max(500).nullable().optional(),
  googleSiteVerification: z.string().transform((v) => extractGoogleVerificationToken(v)).pipe(
    z.string().max(128).regex(
      /^$|^[A-Za-z0-9_-]{8,128}$/,
      'Paste a valid Google Search Console <meta name="google-site-verification" content="..."> tag or token.'
    )
  ).optional().default(""),
  ga4MeasurementId: z.string().trim().toUpperCase().max(24).regex(/^$|^G-[A-Z0-9]{4,16}$/, "GA4 Measurement ID must look like G-XXXXXXXXXX.").optional().default(""),
  requireCookieConsent: z.boolean().optional().default(true)
});
var seoPageUpdateSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(120, "Keep SEO title under 120 characters."),
  metaDescription: z.string().trim().min(10, "Meta description must be at least 10 characters.").max(300, "Keep meta description under 300 characters."),
  keywords: z.string().trim().max(500).optional().default(""),
  canonicalUrl: z.string().trim().max(500).optional().default(""),
  ogImage: z.string().trim().max(500).nullable().optional(),
  defaultImageAlt: z.string().trim().max(250).optional().default(""),
  isIndexable: z.boolean()
});
seoRouter.get("/admin/seo", requireRole("super_admin"), async (_req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    res.json({ settings, pages });
  } catch (err) {
    console.error("Admin SEO load error:", err);
    res.status(500).json({ error: "Failed to load SEO settings." });
  }
});
seoRouter.put("/admin/seo/settings", requireRole("super_admin"), async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = seoSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid SEO settings."
      });
      return;
    }
    const cleanSiteUrl = parsed.data.siteUrl ? sanitizeSafeUrl(parsed.data.siteUrl, false) : "";
    if (parsed.data.siteUrl && !cleanSiteUrl) {
      res.status(400).json({ error: "Site URL must be a valid http:// or https:// URL." });
      return;
    }
    const rawOg = parsed.data.defaultOgImage ?? null;
    const cleanOg = rawOg ? sanitizeSafeUrl(rawOg, true) : null;
    if (rawOg && !cleanOg) {
      res.status(400).json({ error: "Default social image must be an https:// URL or relative /assets/ path." });
      return;
    }
    const [updated] = await db.insert(seoSettings).values({
      id: "global",
      siteUrl: cleanSiteUrl,
      organizationName: parsed.data.organizationName,
      defaultOgImage: cleanOg,
      googleSiteVerification: parsed.data.googleSiteVerification,
      ga4MeasurementId: parsed.data.ga4MeasurementId,
      requireCookieConsent: parsed.data.requireCookieConsent,
      updatedAt: /* @__PURE__ */ new Date()
    }).onConflictDoUpdate({
      target: seoSettings.id,
      set: {
        siteUrl: cleanSiteUrl,
        organizationName: parsed.data.organizationName,
        defaultOgImage: cleanOg,
        googleSiteVerification: parsed.data.googleSiteVerification,
        ga4MeasurementId: parsed.data.ga4MeasurementId,
        requireCookieConsent: parsed.data.requireCookieConsent,
        updatedAt: /* @__PURE__ */ new Date()
      }
    }).returning();
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "SEO_SETTINGS_UPDATED",
      entityType: "seo_settings",
      entityId: "global",
      metadata: {
        hasGa4: Boolean(updated.ga4MeasurementId),
        hasVerification: Boolean(updated.googleSiteVerification),
        requireCookieConsent: updated.requireCookieConsent
      },
      ipAddress: getClientIp(req)
    });
    invalidateSeoCache();
    res.json({ settings: updated });
  } catch (err) {
    console.error("Admin SEO settings update error:", err);
    res.status(500).json({ error: "Failed to save SEO settings." });
  }
});
seoRouter.patch("/admin/seo/pages/:pageKey", requireRole("super_admin"), async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const pageKey = req.params.pageKey.trim();
    const parsed = seoPageUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid page SEO details."
      });
      return;
    }
    const [existing] = await db.select().from(seoPages).where(eq4(seoPages.pageKey, pageKey)).limit(1);
    if (!existing) {
      res.status(404).json({ error: "SEO page configuration not found." });
      return;
    }
    const cleanCanonical = parsed.data.canonicalUrl ? sanitizeSafeUrl(parsed.data.canonicalUrl, false) : "";
    if (parsed.data.canonicalUrl && !cleanCanonical) {
      res.status(400).json({ error: "Canonical URL must be a valid http:// or https:// URL." });
      return;
    }
    const rawOg = parsed.data.ogImage ?? null;
    const cleanOg = rawOg ? sanitizeSafeUrl(rawOg, true) : null;
    if (rawOg && !cleanOg) {
      res.status(400).json({ error: "Social sharing image must be an https:// URL or relative /assets/ path." });
      return;
    }
    const [updated] = await db.update(seoPages).set({
      title: parsed.data.title,
      metaDescription: parsed.data.metaDescription,
      keywords: parsed.data.keywords,
      canonicalUrl: cleanCanonical,
      ogImage: cleanOg,
      defaultImageAlt: parsed.data.defaultImageAlt,
      isIndexable: parsed.data.isIndexable,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq4(seoPages.pageKey, pageKey)).returning();
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "SEO_PAGE_UPDATED",
      entityType: "seo_page",
      entityId: pageKey,
      metadata: { isIndexable: updated.isIndexable },
      ipAddress: getClientIp(req)
    });
    invalidateSeoCache();
    res.json({ page: updated });
  } catch (err) {
    console.error("Admin SEO page update error:", err);
    res.status(500).json({ error: "Failed to save page SEO settings." });
  }
});
function isPrivateWalletPath(pathname) {
  const clean = pathname.toLowerCase();
  return clean.startsWith("/wallet/") || clean.startsWith("/join/") || clean.startsWith("/w/") || clean === "/wallet";
}

// src/server/routes/public.ts
var publicRouter = Router2();
var PUBLIC_CACHE_TTL_MS = 3e4;
var configCache = null;
var plansCache = null;
function invalidatePublicConfigCache() {
  configCache = null;
}
function invalidatePublicPlansCache() {
  plansCache = null;
}
async function getCachedConfig() {
  const now = Date.now();
  if (configCache && configCache.expiresAt > now) {
    return configCache.data;
  }
  await ensurePlatformSeeded();
  const rows = await db.select({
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
    adminContactNote: adminSettings.adminContactNote
  }).from(adminSettings).where(eq5(adminSettings.id, "global")).limit(1);
  const configuredWalletUrl = (process.env["CUSTOMER_WALLET_URL"] ?? "").trim().replace(/\/+$/, "");
  const payload = {
    config: rows[0] ? {
      ...rows[0],
      walletBaseUrl: configuredWalletUrl || ""
    } : null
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
    db.select().from(subscriptionPlans).where(eq5(subscriptionPlans.isActive, true)).orderBy(asc2(subscriptionPlans.sortOrder)),
    db.select({
      id: promotionalOffers.id,
      code: promotionalOffers.code,
      title: promotionalOffers.title,
      discountPercent: promotionalOffers.discountPercent,
      appliesToPlan: promotionalOffers.appliesToPlan,
      validUntil: promotionalOffers.validUntil
    }).from(promotionalOffers).where(eq5(promotionalOffers.isActive, true))
  ]);
  const payload = { plans, offers };
  plansCache = { data: payload, expiresAt: now + PUBLIC_CACHE_TTL_MS };
  return payload;
}
publicRouter.get("/public/bootstrap", async (_req, res) => {
  try {
    const [cfgPayload, plansPayload, seoBundle] = await Promise.all([
      getCachedConfig(),
      getCachedPlans(),
      loadSeoBundle().catch(() => null)
    ]);
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json({
      config: cfgPayload.config ?? null,
      plans: plansPayload.plans,
      offers: plansPayload.offers,
      seo: seoBundle ? { settings: seoBundle.settings, pages: seoBundle.pages } : null
    });
  } catch (err) {
    console.error("Public bootstrap error:", err);
    res.status(500).json({ error: "Failed to load site data." });
  }
});
publicRouter.get("/health", async (_req, res) => {
  try {
    await db.execute(sql2`SELECT 1`);
    res.json({ ok: true, database: "connected" });
  } catch (err) {
    console.error("Health check DB error:", err);
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});
publicRouter.get("/public/config", async (_req, res) => {
  try {
    const payload = await getCachedConfig();
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json(payload);
  } catch (err) {
    console.error("Public config error:", err);
    res.status(500).json({ error: "Failed to load platform configuration." });
  }
});
publicRouter.get("/public/search", async (req, res) => {
  try {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (rawQ.length < 3) {
      res.json({ businesses: [] });
      return;
    }
    const pattern = `%${rawQ.slice(0, 80)}%`;
    const rows = await db.select({
      id: businesses.id,
      businessCode: businesses.businessCode,
      name: businesses.name,
      category: businesses.category,
      city: businesses.city,
      address: businesses.address,
      logoUrl: businesses.logoUrl,
      cardTheme: businesses.cardTheme,
      businessQrToken: businesses.businessQrToken
    }).from(businesses).where(
      and2(
        eq5(businesses.status, "active"),
        or(
          ilike(businesses.name, pattern),
          ilike(businesses.category, pattern),
          ilike(businesses.city, pattern)
        )
      )
    ).orderBy(asc2(businesses.name)).limit(10);
    const bizIds = rows.map((r) => r.id);
    const progMap = /* @__PURE__ */ new Map();
    if (bizIds.length > 0) {
      const progs = await db.select({
        businessId: loyaltyPrograms.businessId,
        rewardTitle: loyaltyPrograms.rewardTitle,
        stampsRequired: loyaltyPrograms.stampsRequired,
        isDefault: loyaltyPrograms.isDefault,
        createdAt: loyaltyPrograms.createdAt
      }).from(loyaltyPrograms).where(and2(inArray(loyaltyPrograms.businessId, bizIds), eq5(loyaltyPrograms.isActive, true))).orderBy(desc(loyaltyPrograms.isDefault), asc2(loyaltyPrograms.createdAt));
      for (const p of progs) {
        if (!progMap.has(p.businessId)) {
          progMap.set(p.businessId, {
            rewardTitle: p.rewardTitle,
            stampsRequired: p.stampsRequired
          });
        }
      }
    }
    const results = rows.map((biz) => {
      const prog = progMap.get(biz.id);
      return {
        ...biz,
        rewardTitle: prog?.rewardTitle ?? "Loyalty Reward",
        stampsRequired: prog?.stampsRequired ?? 9
      };
    });
    res.json({ businesses: results });
  } catch (err) {
    console.error("Public search error:", err);
    res.status(500).json({ error: "Unable to search businesses right now." });
  }
});
publicRouter.get("/public/plans", async (_req, res) => {
  try {
    const payload = await getCachedPlans();
    res.setHeader("Cache-Control", "public, max-age=30");
    res.json(payload);
  } catch (err) {
    console.error("Public plans error:", err);
    res.status(500).json({ error: "Failed to load subscription plans." });
  }
});
var contactSchema = z2.object({
  name: z2.string().trim().min(2).max(120),
  phone: z2.string().trim().min(8).max(20),
  businessName: z2.string().trim().max(150).optional().default(""),
  category: z2.string().trim().max(60).optional().default("Cafe"),
  message: z2.string().trim().min(5).max(1500)
});
publicRouter.post("/public/contact", async (req, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please complete all required fields accurately." });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please enter a valid mobile number." });
      return;
    }
    const [inserted] = await db.insert(contactInquiries).values({
      name: parsed.data.name,
      phone,
      businessName: parsed.data.businessName,
      category: parsed.data.category,
      message: parsed.data.message
    }).returning({ id: contactInquiries.id });
    res.status(201).json({ success: true, inquiryId: inserted.id });
  } catch (err) {
    console.error("Contact inquiry error:", err);
    res.status(500).json({ error: "Could not submit your inquiry. Please try again." });
  }
});
publicRouter.get("/public/business/:qrToken", async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 8) {
      res.status(400).json({ error: "Invalid business QR code." });
      return;
    }
    const tokenHash = hashToken(rawToken);
    const tokenRow = await db.select().from(qrTokens).where(
      and2(
        eq5(qrTokens.tokenHash, tokenHash),
        eq5(qrTokens.tokenType, "business_enroll"),
        eq5(qrTokens.isRevoked, false)
      )
    ).limit(1);
    let businessRow = null;
    if (tokenRow[0]) {
      const biz = await db.select({
        id: businesses.id,
        businessCode: businesses.businessCode,
        name: businesses.name,
        category: businesses.category,
        address: businesses.address,
        city: businesses.city,
        logoUrl: businesses.logoUrl,
        cardTheme: businesses.cardTheme,
        status: businesses.status
      }).from(businesses).where(eq5(businesses.id, tokenRow[0].businessId)).limit(1);
      businessRow = biz[0] ?? null;
    } else {
      const biz = await db.select({
        id: businesses.id,
        businessCode: businesses.businessCode,
        name: businesses.name,
        category: businesses.category,
        address: businesses.address,
        city: businesses.city,
        logoUrl: businesses.logoUrl,
        cardTheme: businesses.cardTheme,
        status: businesses.status
      }).from(businesses).where(eq5(businesses.businessCode, rawToken.toUpperCase())).limit(1);
      businessRow = biz[0] ?? null;
    }
    if (!businessRow) {
      res.status(404).json({ error: "Business QR code not found or has been revoked." });
      return;
    }
    if (businessRow.status !== "active") {
      res.status(403).json({ error: "This business loyalty program is currently paused." });
      return;
    }
    const programs = await db.select({
      id: loyaltyPrograms.id,
      name: loyaltyPrograms.name,
      description: loyaltyPrograms.description,
      stampsRequired: loyaltyPrograms.stampsRequired,
      rewardTitle: loyaltyPrograms.rewardTitle,
      rewardDescription: loyaltyPrograms.rewardDescription,
      stampIcon: loyaltyPrograms.stampIcon,
      cardBackground: loyaltyPrograms.cardBackground,
      expiryDays: loyaltyPrograms.expiryDays
    }).from(loyaltyPrograms).where(and2(eq5(loyaltyPrograms.businessId, businessRow.id), eq5(loyaltyPrograms.isActive, true))).orderBy(desc(loyaltyPrograms.isDefault), asc2(loyaltyPrograms.createdAt));
    res.json({ business: businessRow, programs });
  } catch (err) {
    console.error("Business QR lookup error:", err);
    res.status(500).json({ error: "Failed to load business loyalty page." });
  }
});
publicRouter.post("/public/enroll/:qrToken", async (_req, res) => {
  res.status(403).json({
    error: "Stamp cards are issued directly by store staff or the business owner with your personal 6-digit security PIN."
  });
});
publicRouter.get("/public/wallet/card/:qrToken", async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 10) {
      res.status(400).json({ error: "Invalid wallet QR link." });
      return;
    }
    const tokenHash = hashToken(rawToken);
    const [tokenRow] = await db.select().from(qrTokens).where(
      and2(
        eq5(qrTokens.tokenHash, tokenHash),
        eq5(qrTokens.tokenType, "customer_card"),
        eq5(qrTokens.isRevoked, false)
      )
    ).limit(1);
    if (!tokenRow || !tokenRow.cardId) {
      res.status(404).json({ error: "This loyalty card link is invalid or has been replaced." });
      return;
    }
    const [metaRow] = await db.select({
      cardNumber: loyaltyCards.cardNumber,
      businessName: businesses.name,
      businessCategory: businesses.category,
      businessLogo: businesses.logoUrl,
      businessCity: businesses.city,
      businessAddress: businesses.address,
      programName: loyaltyPrograms.name,
      cardBackground: loyaltyPrograms.cardBackground,
      walletPinHash: customers.walletPinHash
    }).from(loyaltyCards).innerJoin(businesses, eq5(loyaltyCards.businessId, businesses.id)).innerJoin(loyaltyPrograms, eq5(loyaltyCards.programId, loyaltyPrograms.id)).innerJoin(customers, eq5(loyaltyCards.customerId, customers.id)).where(eq5(loyaltyCards.id, tokenRow.cardId)).limit(1);
    if (!metaRow) {
      res.status(404).json({ error: "Loyalty card not found." });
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
        qrToken: tokenRow.tokenValue
      }
    });
  } catch (err) {
    console.error("Direct wallet lock lookup error:", err);
    res.status(500).json({ error: "Unable to load your loyalty wallet." });
  }
});
var walletUnlockSchema = z2.object({
  pin: z2.string().trim().regex(/^\d{6}$/, "Enter your 6-digit security PIN.")
});
publicRouter.post("/public/wallet/card/:qrToken/unlock", async (req, res) => {
  try {
    const rawToken = req.params.qrToken.trim();
    if (!rawToken || rawToken.length < 10) {
      res.status(400).json({ error: "Invalid wallet QR link." });
      return;
    }
    const parsed = walletUnlockSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter your 6-digit security PIN." });
      return;
    }
    const tokenHash = hashToken(rawToken);
    const rateKey = `wallet_pin:${tokenHash.slice(0, 24)}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Too many incorrect PIN attempts. Please wait 15 minutes or ask store staff to reset your PIN.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    const [tokenRow] = await db.select().from(qrTokens).where(
      and2(
        eq5(qrTokens.tokenHash, tokenHash),
        eq5(qrTokens.tokenType, "customer_card"),
        eq5(qrTokens.isRevoked, false)
      )
    ).limit(1);
    if (!tokenRow || !tokenRow.cardId) {
      res.status(404).json({ error: "This loyalty card link is invalid or has been replaced." });
      return;
    }
    const [cardRow] = await db.select({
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
      walletPinHash: customers.walletPinHash
    }).from(loyaltyCards).innerJoin(businesses, eq5(loyaltyCards.businessId, businesses.id)).innerJoin(loyaltyPrograms, eq5(loyaltyCards.programId, loyaltyPrograms.id)).innerJoin(customers, eq5(loyaltyCards.customerId, customers.id)).where(eq5(loyaltyCards.id, tokenRow.cardId)).limit(1);
    if (!cardRow) {
      res.status(404).json({ error: "Loyalty card not found." });
      return;
    }
    if (!cardRow.walletPinHash) {
      res.status(403).json({
        error: "A 6-digit security PIN has not been set for this card yet. Please ask store staff or the business owner."
      });
      return;
    }
    if (!verifySecret(parsed.data.pin, cardRow.walletPinHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect PIN attempts. Card locked for 15 minutes." : `Incorrect 6-digit security PIN. ${fail.remaining} attempts remaining.`
      });
      return;
    }
    await clearRateLimit(rateKey);
    const stamps = await db.select({
      id: stampTransactions.id,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      createdAt: stampTransactions.createdAt
    }).from(stampTransactions).where(eq5(stampTransactions.cardId, cardRow.id)).orderBy(desc(stampTransactions.createdAt)).limit(30);
    const redemptions = await db.select({
      id: rewardRedemptions.id,
      referenceCode: rewardRedemptions.referenceCode,
      rewardTitle: rewardRedemptions.rewardTitle,
      createdAt: rewardRedemptions.createdAt
    }).from(rewardRedemptions).where(eq5(rewardRedemptions.cardId, cardRow.id)).orderBy(desc(rewardRedemptions.createdAt)).limit(30);
    const { walletPinHash: _pin, ...safeCard } = cardRow;
    res.json({
      card: {
        ...safeCard,
        qrToken: tokenRow.tokenValue
      },
      stamps,
      redemptions
    });
  } catch (err) {
    console.error("Direct wallet unlock error:", err);
    res.status(500).json({ error: "Unable to unlock your loyalty card." });
  }
});
var myPassesSchema = z2.object({
  phone: z2.string().trim().min(8).max(20),
  pin: z2.string().trim().regex(/^\d{6}$/, "Enter your 6-digit security PIN.")
});
publicRouter.post("/public/wallet/my-passes", async (req, res) => {
  try {
    const parsed = myPassesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid mobile number and 6-digit security PIN." });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    const rateKey = `cust_pin:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Too many incorrect attempts. Please wait 15 minutes before trying again.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    const custRows = await db.select({
      id: customers.id,
      fullName: customers.fullName,
      walletPinHash: customers.walletPinHash
    }).from(customers).where(eq5(customers.phone, phone));
    const matchedCustomers = custRows.filter(
      (c) => Boolean(c.walletPinHash) && verifySecret(parsed.data.pin, c.walletPinHash)
    );
    if (matchedCustomers.length === 0) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect attempts. Locked for 15 minutes." : `Invalid mobile number or 6-digit security PIN. ${fail.remaining} attempts remaining.`
      });
      return;
    }
    await clearRateLimit(rateKey);
    const matchedIds = matchedCustomers.map((c) => c.id);
    const cardRows = await db.select({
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
      customerName: customers.fullName
    }).from(loyaltyCards).innerJoin(businesses, eq5(loyaltyCards.businessId, businesses.id)).innerJoin(loyaltyPrograms, eq5(loyaltyCards.programId, loyaltyPrograms.id)).innerJoin(customers, eq5(loyaltyCards.customerId, customers.id)).where(inArray(loyaltyCards.customerId, matchedIds)).orderBy(desc(loyaltyCards.updatedAt));
    const cardIds = cardRows.map((c) => c.id);
    const activeTokens = cardIds.length ? await db.select({ cardId: qrTokens.cardId, tokenValue: qrTokens.tokenValue }).from(qrTokens).where(
      and2(
        inArray(qrTokens.cardId, cardIds),
        eq5(qrTokens.tokenType, "customer_card"),
        eq5(qrTokens.isRevoked, false)
      )
    ).orderBy(desc(qrTokens.createdAt)) : [];
    const tokMap = /* @__PURE__ */ new Map();
    for (const t of activeTokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }
    const stamps = cardIds.length ? await db.select({
      id: stampTransactions.id,
      cardId: stampTransactions.cardId,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      createdAt: stampTransactions.createdAt,
      businessName: businesses.name
    }).from(stampTransactions).innerJoin(businesses, eq5(stampTransactions.businessId, businesses.id)).where(inArray(stampTransactions.customerId, matchedIds)).orderBy(desc(stampTransactions.createdAt)).limit(30) : [];
    const redemptions = cardIds.length ? await db.select({
      id: rewardRedemptions.id,
      cardId: rewardRedemptions.cardId,
      referenceCode: rewardRedemptions.referenceCode,
      rewardTitle: rewardRedemptions.rewardTitle,
      createdAt: rewardRedemptions.createdAt,
      businessName: businesses.name
    }).from(rewardRedemptions).innerJoin(businesses, eq5(rewardRedemptions.businessId, businesses.id)).where(inArray(rewardRedemptions.customerId, matchedIds)).orderBy(desc(rewardRedemptions.createdAt)).limit(30) : [];
    res.json({
      customerName: matchedCustomers[0].fullName,
      cards: cardRows.map((c) => ({ ...c, qrToken: tokMap.get(c.id) ?? "" })),
      stamps,
      redemptions
    });
  } catch (err) {
    console.error("My passes PIN lookup error:", err);
    res.status(500).json({ error: "Unable to unlock your loyalty cards right now." });
  }
});
publicRouter.post("/auth/customer/pin-login", async (req, res) => {
  try {
    const parsed = myPassesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid mobile number and 6-digit security PIN." });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    const rateKey = `cust_pin_login:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Too many incorrect attempts. Login locked for 15 minutes.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    const custRows = await db.select({
      id: customers.id,
      profileId: customers.profileId,
      fullName: customers.fullName,
      walletPinHash: customers.walletPinHash
    }).from(customers).where(eq5(customers.phone, phone));
    const matched = custRows.filter(
      (c) => Boolean(c.walletPinHash) && verifySecret(parsed.data.pin, c.walletPinHash)
    );
    if (matched.length === 0) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect attempts. Login locked for 15 minutes." : `Invalid mobile number or 6-digit security PIN. ${fail.remaining} attempts remaining.`
      });
      return;
    }
    await clearRateLimit(rateKey);
    let profileId = matched.find((c) => c.profileId)?.profileId ?? null;
    let displayName = matched[0].fullName;
    if (!profileId) {
      const [existingProfile] = await db.select().from(profiles).where(eq5(profiles.phone, phone)).limit(1);
      if (existingProfile) {
        profileId = existingProfile.id;
        displayName = existingProfile.fullName || displayName;
      } else {
        const [newProfile] = await db.insert(profiles).values({ phone, fullName: displayName, role: "customer" }).returning();
        profileId = newProfile.id;
      }
      await db.update(customers).set({ profileId, updatedAt: /* @__PURE__ */ new Date() }).where(inArray(customers.id, matched.map((c) => c.id)));
    }
    const session = await createSession({
      role: "customer",
      profileId,
      displayName,
      ttlHours: 72
    });
    await writeAuditLog({
      actorType: "customer",
      actorId: profileId,
      actorName: displayName,
      action: "CUSTOMER_PIN_LOGIN",
      entityType: "profile",
      entityId: profileId,
      ipAddress: getClientIp(req)
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: "customer",
      user: {
        id: profileId,
        displayName,
        phone
      }
    });
  } catch (err) {
    console.error("Customer PIN login error:", err);
    res.status(500).json({ error: "Unable to sign in right now. Please try again." });
  }
});
var otpRequestSchema = z2.object({
  phone: z2.string().trim().min(8).max(20),
  purpose: z2.enum(["business_register", "business_login", "customer_login"])
});
publicRouter.post("/auth/otp/request", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please enter a valid mobile number." });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    const rateKey = `otp_req:${phone}:${getClientIp(req)}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Too many OTP requests. Please wait before trying again.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    if (parsed.data.purpose === "customer_login") {
      res.status(403).json({
        error: "Customer login requires your personal 6-digit security PIN given by store staff or the business owner."
      });
      return;
    }
    if (parsed.data.purpose === "business_login") {
      res.status(403).json({
        error: "Business login uses your Business ID and password issued by Super Admin."
      });
      return;
    }
    const code = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1e3);
    await db.insert(otpChallenges).values({
      phone,
      purpose: parsed.data.purpose,
      codeHash: hashSecret(code),
      expiresAt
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
      ...!smsResult.delivered && smsResult.provider === "unconfigured" ? {
        verificationHint: code,
        notice: "SMS gateway not configured in environment. Use the verification code shown below to complete authentication."
      } : {},
      ...smsResult.error ? { notice: smsResult.error } : {}
    });
  } catch (err) {
    console.error("OTP request error:", err);
    res.status(500).json({ error: "Failed to generate OTP. Please try again." });
  }
});
async function consumeValidOtp(phone, purpose, code) {
  const rows = await db.select().from(otpChallenges).where(
    and2(
      eq5(otpChallenges.phone, phone),
      eq5(otpChallenges.purpose, purpose),
      isNull2(otpChallenges.consumedAt),
      gt2(otpChallenges.expiresAt, /* @__PURE__ */ new Date())
    )
  ).orderBy(desc(otpChallenges.createdAt)).limit(1);
  const challenge = rows[0];
  if (!challenge) {
    return { ok: false, error: "OTP expired or not found. Please request a new OTP." };
  }
  if (challenge.attempts >= 5) {
    return { ok: false, error: "Too many invalid attempts. Please request a new OTP." };
  }
  const valid = verifySecret(code, challenge.codeHash);
  if (!valid) {
    await db.update(otpChallenges).set({ attempts: challenge.attempts + 1 }).where(eq5(otpChallenges.id, challenge.id));
    return { ok: false, error: "Invalid OTP code. Please check and try again." };
  }
  await db.update(otpChallenges).set({ consumedAt: /* @__PURE__ */ new Date() }).where(eq5(otpChallenges.id, challenge.id));
  return { ok: true };
}
var otpVerifySchema = z2.object({
  phone: z2.string().trim().min(8).max(20),
  code: z2.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits."),
  purpose: z2.enum(["business_login", "customer_login"]),
  fullName: z2.string().trim().max(100).optional()
});
publicRouter.post("/auth/otp/verify", async (req, res) => {
  try {
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid mobile number and 6-digit OTP." });
      return;
    }
    if (parsed.data.purpose === "customer_login") {
      res.status(403).json({
        error: "Customer login requires your personal 6-digit security PIN given by store staff or the business owner."
      });
      return;
    }
    if (parsed.data.purpose === "business_login") {
      res.status(403).json({
        error: "Business login uses your Business ID and password issued by Super Admin."
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Invalid mobile number format." });
      return;
    }
    const rateKey = `otp_verify:${phone}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Login temporarily locked due to repeated invalid OTPs.",
        lockedUntil: limit.lockedUntil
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
    if (parsed.data.purpose === "business_login") {
      const bizRows = await db.select().from(businesses).where(eq5(businesses.phone, phone)).limit(1);
      const biz = bizRows[0];
      if (!biz) {
        res.status(404).json({ error: "Business account not found." });
        return;
      }
      if (biz.status === "suspended" || biz.status === "rejected") {
        res.status(403).json({
          error: `Your business account is currently ${biz.status}. Contact MNPROJECTS support.`
        });
        return;
      }
      const session2 = await createSession({
        role: "business_owner",
        profileId: biz.ownerProfileId,
        businessId: biz.id,
        displayName: biz.ownerName,
        ttlHours: 24
      });
      await writeAuditLog({
        actorType: "business_owner",
        actorId: biz.ownerProfileId,
        actorName: biz.ownerName,
        businessId: biz.id,
        action: "BUSINESS_LOGIN",
        entityType: "business",
        entityId: biz.id,
        ipAddress: getClientIp(req)
      });
      res.json({
        token: session2.token,
        expiresAt: session2.expiresAt,
        role: "business_owner",
        user: {
          displayName: biz.ownerName,
          phone: biz.phone,
          businessId: biz.id,
          businessCode: biz.businessCode,
          businessName: biz.name,
          status: biz.status
        }
      });
      return;
    }
    let [profile] = await db.select().from(profiles).where(eq5(profiles.phone, phone)).limit(1);
    if (!profile) {
      [profile] = await db.insert(profiles).values({
        phone,
        fullName: parsed.data.fullName?.trim() || "Customer",
        role: "customer"
      }).returning();
    } else if (parsed.data.fullName?.trim() && profile.fullName === "Customer") {
      [profile] = await db.update(profiles).set({ fullName: parsed.data.fullName.trim(), updatedAt: /* @__PURE__ */ new Date() }).where(eq5(profiles.id, profile.id)).returning();
    }
    const session = await createSession({
      role: "customer",
      profileId: profile.id,
      displayName: profile.fullName,
      ttlHours: 72
    });
    await writeAuditLog({
      actorType: "customer",
      actorId: profile.id,
      actorName: profile.fullName,
      action: "CUSTOMER_LOGIN",
      entityType: "profile",
      entityId: profile.id,
      ipAddress: getClientIp(req)
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: "customer",
      user: {
        id: profile.id,
        displayName: profile.fullName,
        phone: profile.phone
      }
    });
  } catch (err) {
    console.error("OTP verify error:", err);
    res.status(500).json({ error: "Authentication failed. Please try again." });
  }
});
var registerBizSchema = z2.object({
  businessName: z2.string().trim().min(2).max(120),
  ownerName: z2.string().trim().min(2).max(100),
  phone: z2.string().trim().min(8).max(20),
  otpCode: z2.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits."),
  category: z2.enum(["Cafe", "Restaurant", "Bakery", "Salon", "Supermarket", "Retail", "Other"]),
  address: z2.string().trim().min(5).max(300),
  city: z2.string().trim().max(80).optional().default(""),
  logoUrl: z2.string().max(75e4).optional().nullable(),
  planCode: z2.enum(["starter", "growth", "pro"]).optional().default("starter"),
  ownerStaffPin: z2.string().trim().regex(/^\d{4,6}$/).optional().default("1234")
});
publicRouter.post("/auth/business/register", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = registerBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please complete all required registration fields." });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please provide a valid mobile number." });
      return;
    }
    const otpCheck = await consumeValidOtp(phone, "business_register", parsed.data.otpCode);
    if (!otpCheck.ok) {
      res.status(401).json({ error: otpCheck.error });
      return;
    }
    const existingBiz = await db.select({ id: businesses.id }).from(businesses).where(eq5(businesses.phone, phone)).limit(1);
    if (existingBiz[0]) {
      res.status(409).json({
        error: "A business is already registered with this mobile number. Please sign in."
      });
      return;
    }
    const [plan] = await db.select().from(subscriptionPlans).where(eq5(subscriptionPlans.code, parsed.data.planCode)).limit(1);
    if (!plan) {
      res.status(400).json({ error: "Selected subscription plan is unavailable." });
      return;
    }
    const safeLogo = sanitizeImageUrl(parsed.data.logoUrl);
    const bizCode = generateCode("MNP", 6);
    const slug = `${slugify(parsed.data.businessName)}-${bizCode.slice(-4).toLowerCase()}`;
    const qrTokenValue = generateOpaqueToken(24);
    const created = await db.transaction(async (tx) => {
      let [ownerProfile] = await tx.select().from(profiles).where(eq5(profiles.phone, phone)).limit(1);
      if (!ownerProfile) {
        [ownerProfile] = await tx.insert(profiles).values({
          phone,
          fullName: parsed.data.ownerName,
          role: "business_owner"
        }).returning();
      } else if (ownerProfile.role === "customer") {
        [ownerProfile] = await tx.update(profiles).set({ role: "business_owner", fullName: parsed.data.ownerName, updatedAt: /* @__PURE__ */ new Date() }).where(eq5(profiles.id, ownerProfile.id)).returning();
      }
      const [biz] = await tx.insert(businesses).values({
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
        status: "active",
        planCode: plan.code,
        businessQrToken: qrTokenValue
      }).returning();
      await tx.insert(businessMembers).values({
        businessId: biz.id,
        profileId: ownerProfile.id,
        staffName: parsed.data.ownerName,
        staffCode: "OWN-01",
        phone,
        role: "owner",
        pinHash: hashSecret(parsed.data.ownerStaffPin),
        permissions: {
          canIssueStamps: true,
          canRedeemRewards: true,
          canViewCustomers: true,
          canManagePrograms: true
        }
      });
      await tx.insert(loyaltyPrograms).values({
        businessId: biz.id,
        name: `${biz.name} Loyalty Card`,
        description: "Collect stamps on every qualifying visit to unlock your reward.",
        stampsRequired: 9,
        rewardTitle: parsed.data.category === "Cafe" ? "Free Signature Beverage" : parsed.data.category === "Bakery" ? "Complimentary Artisan Treat" : parsed.data.category === "Salon" ? "Free Express Styling" : "Complimentary Reward Voucher",
        rewardDescription: "Show your unlocked card to staff during checkout to redeem.",
        stampIcon: parsed.data.category === "Cafe" ? "coffee" : parsed.data.category === "Salon" ? "scissors" : "star",
        cardBackground: "obsidian",
        expiryDays: 180,
        isDefault: true,
        isActive: true
      });
      await tx.insert(qrTokens).values({
        businessId: biz.id,
        tokenType: "business_enroll",
        tokenValue: qrTokenValue,
        tokenHash: hashToken(qrTokenValue)
      });
      const periodEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1e3);
      await tx.insert(subscriptions).values({
        businessId: biz.id,
        planId: plan.id,
        billingCycle: "monthly",
        status: "trial",
        amountInr: plan.monthlyPriceInr,
        currentPeriodEnd: periodEnd
      });
      return { biz, ownerProfile };
    });
    const session = await createSession({
      role: "business_owner",
      profileId: created.ownerProfile.id,
      businessId: created.biz.id,
      displayName: created.biz.ownerName,
      ttlHours: 24
    });
    await writeAuditLog({
      actorType: "business_owner",
      actorId: created.ownerProfile.id,
      actorName: created.biz.ownerName,
      businessId: created.biz.id,
      action: "BUSINESS_REGISTERED",
      entityType: "business",
      entityId: created.biz.id,
      metadata: { category: created.biz.category, planCode: plan.code },
      ipAddress: getClientIp(req)
    });
    await createNotification({
      recipientRole: "super_admin",
      businessId: created.biz.id,
      title: "New Business Registered",
      message: `${created.biz.name} (${created.biz.category}) joined on the ${plan.name} plan.`,
      type: "system"
    });
    res.status(201).json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: "business_owner",
      business: {
        id: created.biz.id,
        businessCode: created.biz.businessCode,
        name: created.biz.name,
        ownerName: created.biz.ownerName,
        phone: created.biz.phone,
        category: created.biz.category,
        planCode: created.biz.planCode,
        status: created.biz.status,
        businessQrToken: created.biz.businessQrToken
      }
    });
  } catch (err) {
    console.error("Business registration error:", err);
    res.status(500).json({ error: "Unable to complete registration. Please try again." });
  }
});
var businessLoginSchema = z2.object({
  businessCode: z2.string().trim().min(3, "Enter your Business ID.").max(24),
  password: z2.string().min(4, "Enter your password.").max(64)
});
publicRouter.post("/auth/business/login", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = businessLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Enter your Business ID and password." });
      return;
    }
    const bizCode = parsed.data.businessCode.toUpperCase();
    const rateKey = `biz_login:${bizCode}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Business login temporarily locked due to repeated incorrect passwords.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    const [biz] = await db.select().from(businesses).where(eq5(businesses.businessCode, bizCode)).limit(1);
    if (!biz) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect attempts. Login locked for 15 minutes." : "Invalid Business ID or password."
      });
      return;
    }
    if (!biz.loginPasswordHash) {
      res.status(401).json({
        error: "Login password not set yet. Ask Super Admin to assign your Business ID password."
      });
      return;
    }
    if (!verifySecret(parsed.data.password, biz.loginPasswordHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect attempts. Login locked for 15 minutes." : `Invalid Business ID or password. ${fail.remaining} attempts remaining.`
      });
      return;
    }
    if (biz.status === "suspended" || biz.status === "rejected") {
      res.status(403).json({
        error: `Your business account is currently ${biz.status}. Contact MNPROJECTS support.`
      });
      return;
    }
    await clearRateLimit(rateKey);
    const session = await createSession({
      role: "business_owner",
      profileId: biz.ownerProfileId,
      businessId: biz.id,
      displayName: biz.ownerName,
      ttlHours: 24
    });
    await writeAuditLog({
      actorType: "business_owner",
      actorId: biz.ownerProfileId,
      actorName: biz.ownerName,
      businessId: biz.id,
      action: "BUSINESS_LOGIN",
      entityType: "business",
      entityId: biz.id,
      ipAddress: getClientIp(req)
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: "business_owner",
      user: {
        displayName: biz.ownerName,
        phone: biz.phone,
        businessId: biz.id,
        businessCode: biz.businessCode,
        businessName: biz.name,
        status: biz.status
      }
    });
  } catch (err) {
    console.error("Business login error:", err);
    res.status(500).json({ error: "Business sign-in failed. Please try again." });
  }
});
var staffLoginSchema = z2.object({
  businessCode: z2.string().trim().min(3).max(24),
  staffCode: z2.string().trim().min(2).max(24),
  password: z2.string().min(4).max(64).optional(),
  pin: z2.string().min(4).max(64).optional()
});
publicRouter.post("/auth/staff/login", async (req, res) => {
  try {
    const parsed = staffLoginSchema.safeParse(req.body);
    const secret = (parsed.success ? parsed.data.password ?? parsed.data.pin ?? "" : "").trim();
    if (!parsed.success || secret.length < 4) {
      res.status(400).json({ error: "Enter Business ID, Staff ID, and password (min 4 characters)." });
      return;
    }
    const bizCode = parsed.data.businessCode.toUpperCase();
    const staffCode = parsed.data.staffCode.toUpperCase();
    const rateKey = `staff:${bizCode}:${staffCode}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Staff login temporarily locked due to repeated incorrect passwords.",
        lockedUntil: limit.lockedUntil
      });
      return;
    }
    const [biz] = await db.select().from(businesses).where(eq5(businesses.businessCode, bizCode)).limit(1);
    if (!biz || biz.status !== "active") {
      await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({ error: "Invalid credentials or business account inactive." });
      return;
    }
    const [member] = await db.select().from(businessMembers).where(
      and2(eq5(businessMembers.businessId, biz.id), eq5(businessMembers.staffCode, staffCode))
    ).limit(1);
    if (!member || !member.isActive || !verifySecret(secret, member.pinHash)) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect attempts. Account locked for 15 minutes." : `Invalid Staff ID or password. ${fail.remaining} attempts remaining.`
      });
      return;
    }
    await clearRateLimit(rateKey);
    await db.update(businessMembers).set({ lastActiveAt: /* @__PURE__ */ new Date() }).where(eq5(businessMembers.id, member.id));
    const session = await createSession({
      role: "staff",
      profileId: member.profileId,
      businessId: biz.id,
      staffMemberId: member.id,
      displayName: member.staffName,
      ttlHours: 16
    });
    await writeAuditLog({
      actorType: "staff",
      actorId: member.id,
      actorName: member.staffName,
      businessId: biz.id,
      action: "STAFF_LOGIN",
      entityType: "business_member",
      entityId: member.id,
      ipAddress: getClientIp(req)
    });
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      role: "staff",
      staff: {
        id: member.id,
        staffName: member.staffName,
        staffCode: member.staffCode,
        role: member.role,
        permissions: member.permissions,
        businessId: biz.id,
        businessCode: biz.businessCode,
        businessName: biz.name
      }
    });
  } catch (err) {
    console.error("Staff login error:", err);
    res.status(500).json({ error: "Staff sign-in failed." });
  }
});
publicRouter.post("/auth/logout", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      if (token) await revokeSessionByToken(token);
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ error: "Logout failed." });
  }
});
publicRouter.get(
  "/auth/me",
  requireRole("super_admin", "business_owner", "staff", "customer"),
  async (req, res) => {
    res.json({ session: req.session });
  }
);

// src/server/routes/admin.ts
import crypto3 from "node:crypto";
import { Router as Router3 } from "express";
import { asc as asc3, desc as desc2, eq as eq6, ilike as ilike2, or as or2, sql as sql3 } from "drizzle-orm";
import { z as z3 } from "zod";
var adminRouter = Router3();
adminRouter.get("/admin/status", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const [settings] = await db.select({
      adminPinHash: adminSettings.adminPinHash,
      pinUpdatedAt: adminSettings.pinUpdatedAt
    }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
    const rateKey = `admin_pin:${getClientIp(req)}`;
    const limit = await checkRateLimit(rateKey);
    res.json({
      initialized: Boolean(settings?.adminPinHash),
      lockedUntil: limit.lockedUntil ? limit.lockedUntil.toISOString() : null,
      pinUpdatedAt: settings?.pinUpdatedAt ?? null
    });
  } catch (err) {
    console.error("Admin status error:", err);
    res.status(500).json({ error: "Unable to check Super Admin status." });
  }
});
var setupSchema = z3.object({
  pin: z3.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits."),
  confirmPin: z3.string().regex(/^\d{6}$/, "Confirm PIN must be exactly 6 digits.")
});
adminRouter.post("/admin/setup", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid 6-digit numeric PIN." });
      return;
    }
    if (parsed.data.pin !== parsed.data.confirmPin) {
      res.status(400).json({ error: "PIN confirmation does not match." });
      return;
    }
    const recoveryKey = `MNP-${crypto3.randomBytes(8).toString("hex").toUpperCase()}`;
    const claimed = await db.transaction(async (tx) => {
      const rows = await tx.select({ adminPinHash: adminSettings.adminPinHash }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
      if (rows[0]?.adminPinHash) {
        return false;
      }
      await tx.update(adminSettings).set({
        adminPinHash: hashSecret(parsed.data.pin),
        adminRecoveryHash: hashSecret(recoveryKey),
        pinUpdatedAt: /* @__PURE__ */ new Date(),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq6(adminSettings.id, "global"));
      return true;
    });
    if (!claimed) {
      res.status(409).json({
        error: "Super Admin PIN is already configured. Please use the PIN login screen."
      });
      return;
    }
    const session = await createSession({
      role: "super_admin",
      displayName: "MNPROJECTS Super Admin",
      ttlHours: 12
    });
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "ADMIN_PIN_PROVISIONED",
      entityType: "admin_settings",
      entityId: "global",
      ipAddress: getClientIp(req)
    });
    res.status(201).json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: "super_admin",
      recoveryKey
      // shown exactly once so owner can store it offline
    });
  } catch (err) {
    console.error("Admin setup error:", err);
    res.status(500).json({ error: "Failed to provision Super Admin PIN." });
  }
});
var loginSchema = z3.object({
  pin: z3.string().regex(/^\d{6}$/, "Enter your 6-digit security PIN.")
});
adminRouter.post("/admin/login", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid 6-digit security PIN." });
      return;
    }
    const ip = getClientIp(req);
    const rateKey = `admin_pin:${ip}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Super Admin login is temporarily locked due to repeated incorrect attempts.",
        lockedUntil: limit.lockedUntil?.toISOString() ?? null
      });
      return;
    }
    const [settings] = await db.select({ adminPinHash: adminSettings.adminPinHash }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
    if (!settings?.adminPinHash) {
      res.status(409).json({
        error: "Super Admin PIN has not been initialized yet.",
        requiresSetup: true
      });
      return;
    }
    const ok = verifySecret(parsed.data.pin, settings.adminPinHash);
    if (!ok) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      await writeAuditLog({
        actorType: "system",
        actorId: "unknown",
        actorName: "Unauthenticated Client",
        action: "ADMIN_LOGIN_FAILED",
        entityType: "admin_settings",
        entityId: "global",
        metadata: { remainingAttempts: fail.remaining, locked: Boolean(fail.lockedUntil) },
        ipAddress: ip
      });
      res.status(401).json({
        error: fail.lockedUntil ? "Too many incorrect PIN attempts. Login locked for 15 minutes." : `Incorrect security PIN. ${fail.remaining} attempts remaining.`,
        lockedUntil: fail.lockedUntil?.toISOString() ?? null
      });
      return;
    }
    await clearRateLimit(rateKey);
    const session = await createSession({
      role: "super_admin",
      displayName: "MNPROJECTS Super Admin",
      ttlHours: 12
    });
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "ADMIN_LOGIN_SUCCESS",
      entityType: "admin_settings",
      entityId: "global",
      ipAddress: ip
    });
    res.json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: "super_admin"
    });
  } catch (err) {
    console.error("Admin login error:", err);
    res.status(500).json({ error: "Unable to verify security PIN." });
  }
});
var recoverSchema = z3.object({
  recoveryKey: z3.string().trim().min(8).max(128),
  newPin: z3.string().regex(/^\d{6}$/, "New PIN must be 6 digits.")
});
adminRouter.post("/admin/recover", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = recoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid recovery key and new 6-digit PIN." });
      return;
    }
    const ip = getClientIp(req);
    const rateKey = `admin_recover:${ip}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: "Recovery temporarily locked. Please wait before trying again.",
        lockedUntil: limit.lockedUntil?.toISOString() ?? null
      });
      return;
    }
    const [settings] = await db.select({ adminRecoveryHash: adminSettings.adminRecoveryHash }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
    const envRecovery = (process.env["ADMIN_RECOVERY_KEY"] ?? "").trim();
    const envMatches = envRecovery.length >= 8 && envRecovery.length === parsed.data.recoveryKey.length && crypto3.timingSafeEqual(Buffer.from(envRecovery), Buffer.from(parsed.data.recoveryKey));
    const hashMatches = settings?.adminRecoveryHash ? verifySecret(parsed.data.recoveryKey, settings.adminRecoveryHash) : false;
    if (!envMatches && !hashMatches) {
      await recordFailedAttempt(rateKey, 5, 30);
      await writeAuditLog({
        actorType: "system",
        actorId: "unknown",
        actorName: "Unauthenticated Client",
        action: "ADMIN_RECOVERY_FAILED",
        entityType: "admin_settings",
        entityId: "global",
        ipAddress: ip
      });
      res.status(401).json({ error: "Invalid owner recovery key." });
      return;
    }
    await clearRateLimit(rateKey);
    await clearRateLimit(`admin_pin:${ip}`);
    const nextRecoveryKey = `MNP-${crypto3.randomBytes(8).toString("hex").toUpperCase()}`;
    await db.update(adminSettings).set({
      adminPinHash: hashSecret(parsed.data.newPin),
      adminRecoveryHash: hashSecret(nextRecoveryKey),
      pinUpdatedAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq6(adminSettings.id, "global"));
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "ADMIN_PIN_RECOVERED",
      entityType: "admin_settings",
      entityId: "global",
      ipAddress: ip
    });
    res.json({
      success: true,
      nextRecoveryKey,
      message: "Super Admin PIN updated. Store the new recovery key offline."
    });
  } catch (err) {
    console.error("Admin recovery error:", err);
    res.status(500).json({ error: "Recovery process failed." });
  }
});
adminRouter.use("/admin", requireRole("super_admin"));
var changePinSchema = z3.object({
  currentPin: z3.string().regex(/^\d{6}$/),
  newPin: z3.string().regex(/^\d{6}$/)
});
adminRouter.post("/admin/change-pin", async (req, res) => {
  try {
    const parsed = changePinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Both current and new PINs must be 6 digits." });
      return;
    }
    const [settings] = await db.select({ adminPinHash: adminSettings.adminPinHash }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
    if (!settings?.adminPinHash || !verifySecret(parsed.data.currentPin, settings.adminPinHash)) {
      res.status(401).json({ error: "Current security PIN is incorrect." });
      return;
    }
    const nextRecoveryKey = `MNP-${crypto3.randomBytes(8).toString("hex").toUpperCase()}`;
    await db.update(adminSettings).set({
      adminPinHash: hashSecret(parsed.data.newPin),
      adminRecoveryHash: hashSecret(nextRecoveryKey),
      pinUpdatedAt: /* @__PURE__ */ new Date(),
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq6(adminSettings.id, "global"));
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "ADMIN_PIN_CHANGED",
      entityType: "admin_settings",
      entityId: "global",
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, recoveryKey: nextRecoveryKey });
  } catch (err) {
    console.error("Change PIN error:", err);
    res.status(500).json({ error: "Failed to update security PIN." });
  }
});
adminRouter.get("/admin/dashboard", async (_req, res) => {
  try {
    const [bizCounts] = await db.select({
      total: sql3`count(*)::int`,
      active: sql3`count(*) filter (where ${businesses.status} = 'active')::int`,
      pending: sql3`count(*) filter (where ${businesses.status} = 'pending')::int`,
      suspended: sql3`count(*) filter (where ${businesses.status} = 'suspended')::int`
    }).from(businesses);
    const [custCount] = await db.select({ total: sql3`count(*)::int` }).from(customers);
    const [cardCount] = await db.select({ total: sql3`count(*)::int` }).from(loyaltyCards);
    const [stampCount] = await db.select({
      total: sql3`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
      suspicious: sql3`count(*) filter (where ${stampTransactions.suspiciousFlag} = true)::int`
    }).from(stampTransactions);
    const [redemptionCount] = await db.select({ total: sql3`count(*)::int` }).from(rewardRedemptions);
    const activeSubs = await db.select({
      amountInr: subscriptions.amountInr,
      billingCycle: subscriptions.billingCycle,
      status: subscriptions.status,
      planId: subscriptions.planId
    }).from(subscriptions).where(eq6(subscriptions.status, "active"));
    const mrrInr = activeSubs.reduce((acc, s) => {
      return acc + (s.billingCycle === "yearly" ? Math.round(s.amountInr / 12) : s.amountInr);
    }, 0);
    const trialSubsCount = await db.select({ total: sql3`count(*)::int` }).from(subscriptions).where(eq6(subscriptions.status, "trial"));
    const recentLogs = await db.select().from(auditLogs).orderBy(desc2(auditLogs.createdAt)).limit(12);
    const [inquiryStats] = await db.select({
      openCount: sql3`count(*) filter (where ${contactInquiries.status} = 'new')::int`
    }).from(contactInquiries);
    const growthRows = await db.execute(sql3`
      SELECT
        to_char(date_trunc('month', m.month_start), 'Mon YY') AS label,
        (SELECT count(*)::int FROM businesses b WHERE b.created_at < m.month_start + interval '1 month') AS businesses,
        (SELECT count(*)::int FROM customers c WHERE c.created_at < m.month_start + interval '1 month') AS customers,
        (SELECT coalesce(sum(st.stamps_delta), 0)::int FROM stamp_transactions st
          WHERE date_trunc('month', st.created_at) = m.month_start) AS stamps
      FROM generate_series(
        date_trunc('month', now()) - interval '5 months',
        date_trunc('month', now()),
        interval '1 month'
      ) AS m(month_start)
      ORDER BY m.month_start ASC
    `);
    const planDistribution = await db.select({
      planCode: businesses.planCode,
      count: sql3`count(*)::int`
    }).from(businesses).groupBy(businesses.planCode);
    res.json({
      stats: {
        totalBusinesses: bizCounts?.total ?? 0,
        activeBusinesses: bizCounts?.active ?? 0,
        pendingBusinesses: bizCounts?.pending ?? 0,
        suspendedBusinesses: bizCounts?.suspended ?? 0,
        totalCustomers: custCount?.total ?? 0,
        totalCards: cardCount?.total ?? 0,
        totalStamps: stampCount?.total ?? 0,
        suspiciousTransactions: stampCount?.suspicious ?? 0,
        totalRedemptions: redemptionCount?.total ?? 0,
        mrrInr,
        activePaidSubscriptions: activeSubs.length,
        trialSubscriptions: trialSubsCount[0]?.total ?? 0,
        openInquiries: inquiryStats?.openCount ?? 0
      },
      growthChart: growthRows.rows,
      planDistribution,
      recentLogs
    });
  } catch (err) {
    console.error("Admin dashboard error:", err);
    res.status(500).json({ error: "Failed to load dashboard metrics." });
  }
});
adminRouter.get("/admin/businesses", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";
    let query = db.select().from(businesses);
    const rows = q ? await query.where(
      or2(
        ilike2(businesses.name, `%${q}%`),
        ilike2(businesses.businessCode, `%${q}%`),
        ilike2(businesses.ownerName, `%${q}%`),
        ilike2(businesses.phone, `%${q}%`)
      )
    ).orderBy(desc2(businesses.createdAt)) : await query.orderBy(desc2(businesses.createdAt));
    const filtered = statusFilter && statusFilter !== "all" ? rows.filter((r) => r.status === statusFilter) : rows;
    const custCounts = await db.select({
      businessId: customers.businessId,
      count: sql3`count(*)::int`
    }).from(customers).groupBy(customers.businessId);
    const stampCounts = await db.select({
      businessId: stampTransactions.businessId,
      count: sql3`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`
    }).from(stampTransactions).groupBy(stampTransactions.businessId);
    const custMap = new Map(custCounts.map((c) => [c.businessId, c.count]));
    const stampMap = new Map(stampCounts.map((s) => [s.businessId, s.count]));
    res.json({
      businesses: filtered.map(({ loginPasswordHash, ...safeBiz }) => ({
        ...safeBiz,
        hasLoginPassword: Boolean(loginPasswordHash),
        customerCount: custMap.get(safeBiz.id) ?? 0,
        stampCount: stampMap.get(safeBiz.id) ?? 0
      }))
    });
  } catch (err) {
    console.error("Admin list businesses error:", err);
    res.status(500).json({ error: "Failed to load businesses." });
  }
});
adminRouter.get("/admin/businesses/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const [biz] = await db.select().from(businesses).where(eq6(businesses.id, id)).limit(1);
    if (!biz) {
      res.status(404).json({ error: "Business not found." });
      return;
    }
    const bizCustomers = await db.select().from(customers).where(eq6(customers.businessId, id)).orderBy(desc2(customers.createdAt)).limit(50);
    const bizStamps = await db.select().from(stampTransactions).where(eq6(stampTransactions.businessId, id)).orderBy(desc2(stampTransactions.createdAt)).limit(50);
    const bizSubs = await db.select().from(subscriptions).where(eq6(subscriptions.businessId, id)).orderBy(desc2(subscriptions.createdAt));
    const staff = await db.select({
      id: businessMembers.id,
      staffName: businessMembers.staffName,
      staffCode: businessMembers.staffCode,
      role: businessMembers.role,
      isActive: businessMembers.isActive,
      lastActiveAt: businessMembers.lastActiveAt
    }).from(businessMembers).where(eq6(businessMembers.businessId, id));
    const { loginPasswordHash, ...safeBiz } = biz;
    res.json({
      business: { ...safeBiz, hasLoginPassword: Boolean(loginPasswordHash) },
      customers: bizCustomers,
      stampTransactions: bizStamps,
      subscriptions: bizSubs,
      staff
    });
  } catch (err) {
    console.error("Admin business detail error:", err);
    res.status(500).json({ error: "Failed to load business details." });
  }
});
var updateBizSchema = z3.object({
  name: z3.string().trim().min(2).max(120).optional(),
  ownerName: z3.string().trim().min(2).max(100).optional(),
  category: z3.string().trim().min(2).max(60).optional(),
  address: z3.string().trim().min(3).max(300).optional(),
  status: z3.enum(["pending", "active", "suspended", "rejected"]).optional(),
  planCode: z3.enum(["starter", "growth", "pro"]).optional(),
  maxStampsPerScan: z3.number().int().min(1).max(25).optional(),
  loginPassword: z3.string().min(6, "Business login password must be at least 6 characters.").max(64).optional()
});
adminRouter.patch("/admin/businesses/:id", async (req, res) => {
  try {
    const parsed = updateBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid business update fields." });
      return;
    }
    const { loginPassword, ...safeFields } = parsed.data;
    const updatePayload = { ...safeFields, updatedAt: /* @__PURE__ */ new Date() };
    if (loginPassword) {
      updatePayload.loginPasswordHash = hashSecret(loginPassword);
    }
    const [updated] = await db.update(businesses).set(updatePayload).where(eq6(businesses.id, req.params.id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Business not found." });
      return;
    }
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      businessId: updated.id,
      action: loginPassword ? "BUSINESS_PASSWORD_RESET" : safeFields.status ? `BUSINESS_STATUS_${safeFields.status.toUpperCase()}` : "BUSINESS_UPDATED",
      entityType: "business",
      entityId: updated.id,
      metadata: { ...safeFields, ...loginPassword ? { passwordUpdated: true } : {} },
      ipAddress: getClientIp(req)
    });
    const { loginPasswordHash, ...safeUpdated } = updated;
    res.json({ business: { ...safeUpdated, hasLoginPassword: Boolean(loginPasswordHash) } });
  } catch (err) {
    console.error("Admin update business error:", err);
    res.status(500).json({ error: "Failed to update business." });
  }
});
var adminCreateBizSchema = z3.object({
  name: z3.string().trim().min(2).max(120),
  ownerName: z3.string().trim().min(2).max(100),
  phone: z3.string().trim().min(8).max(20),
  category: z3.enum(["Cafe", "Restaurant", "Bakery", "Salon", "Supermarket", "Retail", "Other"]),
  address: z3.string().trim().min(5).max(300),
  city: z3.string().trim().max(80).optional().default(""),
  planCode: z3.enum(["starter", "growth", "pro"]).optional().default("starter"),
  billingCycle: z3.enum(["monthly", "yearly"]).optional().default("monthly"),
  status: z3.enum(["active", "pending"]).optional().default("active"),
  loginPassword: z3.string().min(6, "Business login password must be at least 6 characters.").max(64),
  ownerStaffPin: z3.string().trim().min(4, "Owner counter password must be at least 4 characters.").max(64).optional().default("1234"),
  stampsRequired: z3.number().int().min(2).max(20).optional().default(9),
  maxStampsPerScan: z3.number().int().min(1).max(25).optional(),
  rewardTitle: z3.string().trim().min(2).max(120).optional().default("Complimentary Reward Voucher"),
  cardTheme: z3.enum(["emerald", "sapphire", "rosegold", "amber", "obsidian", "graphite", "silver", "charcoal", "slate"]).optional().default("emerald"),
  stampIcon: z3.enum(["star", "coffee", "crown", "check", "scissors", "bag", "gem"]).optional().default("star")
});
adminRouter.post("/admin/businesses", async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = adminCreateBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Please complete all required business fields."
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number." });
      return;
    }
    const existing = await db.select({ id: businesses.id }).from(businesses).where(eq6(businesses.phone, phone)).limit(1);
    if (existing[0]) {
      res.status(409).json({
        error: "A business is already registered with this mobile number."
      });
      return;
    }
    const [plan] = await db.select().from(subscriptionPlans).where(eq6(subscriptionPlans.code, parsed.data.planCode)).limit(1);
    if (!plan) {
      res.status(400).json({ error: "Selected subscription plan is unavailable." });
      return;
    }
    const bizCode = generateCode("MNP", 6);
    const slug = `${slugify(parsed.data.name)}-${bizCode.slice(-4).toLowerCase()}`;
    const qrTokenValue = generateOpaqueToken(24);
    const created = await db.transaction(async (tx) => {
      let [ownerProfile] = await tx.select().from(profiles).where(eq6(profiles.phone, phone)).limit(1);
      if (!ownerProfile) {
        [ownerProfile] = await tx.insert(profiles).values({
          phone,
          fullName: parsed.data.ownerName,
          role: "business_owner"
        }).returning();
      } else if (ownerProfile.role === "customer") {
        [ownerProfile] = await tx.update(profiles).set({ role: "business_owner", fullName: parsed.data.ownerName, updatedAt: /* @__PURE__ */ new Date() }).where(eq6(profiles.id, ownerProfile.id)).returning();
      }
      const [globalSetting] = await tx.select({ defaultMaxStampsPerScan: adminSettings.defaultMaxStampsPerScan }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
      const resolvedMaxStamps = parsed.data.maxStampsPerScan ?? globalSetting?.defaultMaxStampsPerScan ?? 5;
      const [biz] = await tx.insert(businesses).values({
        businessCode: bizCode,
        slug,
        ownerProfileId: ownerProfile.id,
        name: parsed.data.name,
        ownerName: parsed.data.ownerName,
        phone,
        category: parsed.data.category,
        address: parsed.data.address,
        city: parsed.data.city,
        cardTheme: parsed.data.cardTheme,
        status: parsed.data.status,
        planCode: plan.code,
        maxStampsPerScan: resolvedMaxStamps,
        loginPasswordHash: hashSecret(parsed.data.loginPassword),
        businessQrToken: qrTokenValue
      }).returning();
      await tx.insert(businessMembers).values({
        businessId: biz.id,
        profileId: ownerProfile.id,
        staffName: parsed.data.ownerName,
        staffCode: "OWN-01",
        phone,
        role: "owner",
        pinHash: hashSecret(parsed.data.ownerStaffPin),
        permissions: {
          canIssueStamps: true,
          canRedeemRewards: true,
          canViewCustomers: true,
          canManagePrograms: true
        }
      });
      await tx.insert(loyaltyPrograms).values({
        businessId: biz.id,
        name: `${biz.name} Loyalty Card`,
        description: "Collect stamps on every qualifying visit to unlock your reward.",
        stampsRequired: parsed.data.stampsRequired,
        rewardTitle: parsed.data.rewardTitle,
        rewardDescription: "Show your digital wallet QR pass at checkout to redeem.",
        stampIcon: parsed.data.stampIcon,
        cardBackground: parsed.data.cardTheme,
        expiryDays: 180,
        isDefault: true,
        isActive: true
      });
      await tx.insert(qrTokens).values({
        businessId: biz.id,
        tokenType: "business_enroll",
        tokenValue: qrTokenValue,
        tokenHash: hashToken(qrTokenValue)
      });
      const periodDays = parsed.data.billingCycle === "yearly" ? 365 : 30;
      await tx.insert(subscriptions).values({
        businessId: biz.id,
        planId: plan.id,
        billingCycle: parsed.data.billingCycle,
        status: "active",
        amountInr: parsed.data.billingCycle === "yearly" ? plan.yearlyPriceInr : plan.monthlyPriceInr,
        currentPeriodEnd: new Date(Date.now() + periodDays * 24 * 60 * 60 * 1e3)
      });
      return biz;
    });
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      businessId: created.id,
      action: "BUSINESS_ADMIN_REGISTERED",
      entityType: "business",
      entityId: created.id,
      metadata: { category: created.category, planCode: plan.code, status: created.status },
      ipAddress: getClientIp(req)
    });
    const { loginPasswordHash, ...safeCreated } = created;
    res.status(201).json({
      success: true,
      business: {
        ...safeCreated,
        hasLoginPassword: Boolean(loginPasswordHash),
        customerCount: 0,
        stampCount: 0
      },
      credentials: {
        businessCode: created.businessCode,
        ownerStaffCode: "OWN-01",
        ownerPhone: created.phone,
        loginPasswordConfigured: true
      }
    });
  } catch (err) {
    console.error("Admin register business error:", err);
    res.status(500).json({ error: "Unable to register business. Please try again." });
  }
});
adminRouter.delete("/admin/businesses/:id", async (req, res) => {
  try {
    const [deleted] = await db.delete(businesses).where(eq6(businesses.id, req.params.id)).returning({ id: businesses.id, name: businesses.name });
    if (!deleted) {
      res.status(404).json({ error: "Business not found." });
      return;
    }
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "BUSINESS_DELETED",
      entityType: "business",
      entityId: deleted.id,
      metadata: { name: deleted.name },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true });
  } catch (err) {
    console.error("Admin delete business error:", err);
    res.status(500).json({ error: "Failed to delete business." });
  }
});
adminRouter.get("/admin/plans", async (_req, res) => {
  try {
    const plans = await db.select().from(subscriptionPlans).orderBy(asc3(subscriptionPlans.sortOrder));
    res.json({ plans });
  } catch (err) {
    console.error("Admin list plans error:", err);
    res.status(500).json({ error: "Failed to load plans." });
  }
});
var planPatchSchema = z3.object({
  name: z3.string().trim().min(2).max(60).optional(),
  description: z3.string().trim().min(5).max(300).optional(),
  monthlyPriceInr: z3.number().int().min(0).max(5e5).optional(),
  yearlyPriceInr: z3.number().int().min(0).max(5e6).optional(),
  maxCustomers: z3.number().int().min(10).max(1e6).optional(),
  maxPrograms: z3.number().int().min(1).max(1e3).optional(),
  maxStaff: z3.number().int().min(1).max(1e3).optional(),
  features: z3.array(z3.string().trim().min(1).max(120)).optional(),
  isActive: z3.boolean().optional()
});
adminRouter.patch("/admin/plans/:id", async (req, res) => {
  try {
    const parsed = planPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid subscription plan parameters." });
      return;
    }
    const [updated] = await db.update(subscriptionPlans).set({ ...parsed.data, updatedAt: /* @__PURE__ */ new Date() }).where(eq6(subscriptionPlans.id, req.params.id)).returning();
    if (!updated) {
      res.status(404).json({ error: "Plan not found." });
      return;
    }
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "PLAN_UPDATED",
      entityType: "subscription_plan",
      entityId: updated.id,
      metadata: { code: updated.code, monthly: updated.monthlyPriceInr, yearly: updated.yearlyPriceInr },
      ipAddress: getClientIp(req)
    });
    invalidatePublicPlansCache();
    res.json({ plan: updated });
  } catch (err) {
    console.error("Plan update error:", err);
    res.status(500).json({ error: "Failed to update plan." });
  }
});
adminRouter.get("/admin/offers", async (_req, res) => {
  try {
    const offers = await db.select().from(promotionalOffers).orderBy(desc2(promotionalOffers.createdAt));
    res.json({ offers });
  } catch (err) {
    console.error("Admin list offers error:", err);
    res.status(500).json({ error: "Failed to load promotional offers." });
  }
});
var offerSchema = z3.object({
  code: z3.string().trim().min(3).max(32).transform((v) => v.toUpperCase()),
  title: z3.string().trim().min(3).max(120),
  discountPercent: z3.number().int().min(1).max(90),
  appliesToPlan: z3.string().trim().default("all")
});
adminRouter.post("/admin/offers", async (req, res) => {
  try {
    const parsed = offerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid offer code, title, and discount percentage." });
      return;
    }
    const [offer] = await db.insert(promotionalOffers).values(parsed.data).returning();
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "OFFER_CREATED",
      entityType: "promotional_offer",
      entityId: offer.id,
      metadata: { code: offer.code, discountPercent: offer.discountPercent },
      ipAddress: getClientIp(req)
    });
    invalidatePublicPlansCache();
    res.status(201).json({ offer });
  } catch (err) {
    console.error("Offer create error:", err);
    res.status(500).json({ error: "Failed to create promotional offer (code may already exist)." });
  }
});
adminRouter.delete("/admin/offers/:id", async (req, res) => {
  try {
    await db.delete(promotionalOffers).where(eq6(promotionalOffers.id, req.params.id));
    invalidatePublicPlansCache();
    res.json({ success: true });
  } catch (err) {
    console.error("Offer delete error:", err);
    res.status(500).json({ error: "Failed to delete promotional offer." });
  }
});
adminRouter.get("/admin/settings", async (_req, res) => {
  try {
    const [settings] = await db.select({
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
      pinUpdatedAt: adminSettings.pinUpdatedAt
    }).from(adminSettings).where(eq6(adminSettings.id, "global")).limit(1);
    res.json({ settings });
  } catch (err) {
    console.error("Admin settings load error:", err);
    res.status(500).json({ error: "Failed to load platform settings." });
  }
});
var settingsSchema = z3.object({
  platformName: z3.string().trim().min(2).max(80).optional(),
  brandName: z3.string().trim().min(2).max(60).optional(),
  heroHeadline: z3.string().trim().min(5).max(160).optional(),
  heroSubtitle: z3.string().trim().min(5).max(320).optional(),
  promoBannerText: z3.string().trim().max(200).optional(),
  logoUrl: z3.string().max(75e4).optional().nullable(),
  contactPhone: z3.string().trim().min(5).max(40).optional(),
  contactAddress: z3.string().trim().min(5).max(200).optional(),
  supportHours: z3.string().trim().min(3).max(100).optional(),
  defaultMaxStampsPerScan: z3.number().int().min(1).max(25).optional(),
  adminDisplayName: z3.string().trim().min(2).max(80).optional(),
  adminTitle: z3.string().trim().max(100).optional(),
  adminBio: z3.string().trim().max(400).optional(),
  adminPhotoUrl: z3.string().max(75e4).optional().nullable(),
  adminContactNote: z3.string().trim().max(200).optional()
});
adminRouter.patch("/admin/settings", async (req, res) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid platform settings values." });
      return;
    }
    const updatePayload = {
      ...parsed.data,
      updatedAt: /* @__PURE__ */ new Date()
    };
    if ("logoUrl" in parsed.data) {
      updatePayload.logoUrl = sanitizeImageUrl(parsed.data.logoUrl);
    }
    if ("adminPhotoUrl" in parsed.data) {
      updatePayload.adminPhotoUrl = sanitizeImageUrl(parsed.data.adminPhotoUrl);
    }
    const [updated] = await db.update(adminSettings).set(updatePayload).where(eq6(adminSettings.id, "global")).returning({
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
      adminContactNote: adminSettings.adminContactNote
    });
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "PLATFORM_SETTINGS_UPDATED",
      entityType: "admin_settings",
      entityId: "global",
      ipAddress: getClientIp(req)
    });
    invalidatePublicConfigCache();
    invalidateSeoCache();
    res.json({ settings: updated });
  } catch (err) {
    console.error("Admin settings update error:", err);
    res.status(500).json({ error: "Failed to update platform settings." });
  }
});
adminRouter.get("/admin/transactions", async (_req, res) => {
  try {
    const stamps = await db.select().from(stampTransactions).orderBy(desc2(stampTransactions.createdAt)).limit(100);
    const redemptions = await db.select().from(rewardRedemptions).orderBy(desc2(rewardRedemptions.createdAt)).limit(100);
    const payments = await db.select().from(paymentTransactions).orderBy(desc2(paymentTransactions.createdAt)).limit(100);
    res.json({ stamps, redemptions, payments });
  } catch (err) {
    console.error("Admin transactions error:", err);
    res.status(500).json({ error: "Failed to load transactions." });
  }
});
adminRouter.get("/admin/audit-logs", async (_req, res) => {
  try {
    const logs = await db.select().from(auditLogs).orderBy(desc2(auditLogs.createdAt)).limit(150);
    res.json({ logs });
  } catch (err) {
    console.error("Admin audit logs error:", err);
    res.status(500).json({ error: "Failed to load audit logs." });
  }
});
adminRouter.get("/admin/inquiries", async (_req, res) => {
  try {
    const rows = await db.select().from(contactInquiries).orderBy(desc2(contactInquiries.createdAt)).limit(100);
    res.json({ inquiries: rows });
  } catch (err) {
    console.error("Admin inquiries error:", err);
    res.status(500).json({ error: "Failed to load inquiries." });
  }
});
adminRouter.patch("/admin/inquiries/:id", async (req, res) => {
  try {
    await db.update(contactInquiries).set({ status: "reviewed" }).where(eq6(contactInquiries.id, req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error("Admin inquiry update error:", err);
    res.status(500).json({ error: "Failed to update inquiry." });
  }
});
adminRouter.get("/admin/export/:type", async (req, res) => {
  try {
    const type = req.params.type;
    let csv = "";
    let filename = `mnprojects-${type}.csv`;
    if (type === "businesses") {
      const rows = await db.select().from(businesses).orderBy(desc2(businesses.createdAt));
      csv = toCsv(
        ["Business Code", "Name", "Owner", "Phone", "Category", "City", "Plan", "Status", "Created At"],
        rows.map((r) => [
          r.businessCode,
          r.name,
          r.ownerName,
          r.phone,
          r.category,
          r.city,
          r.planCode,
          r.status,
          r.createdAt.toISOString()
        ])
      );
    } else if (type === "transactions") {
      const rows = await db.select().from(stampTransactions).orderBy(desc2(stampTransactions.createdAt)).limit(1e3);
      csv = toCsv(
        ["Reference", "Business ID", "Stamps", "Amount INR", "Bill Ref", "Staff", "Suspicious", "Date"],
        rows.map((r) => [
          r.referenceCode,
          r.businessId,
          r.stampsDelta,
          r.purchaseAmountInr,
          r.billReference,
          r.issuedByName,
          r.suspiciousFlag ? "YES" : "NO",
          r.createdAt.toISOString()
        ])
      );
    } else if (type === "payments") {
      const rows = await db.select().from(paymentTransactions).orderBy(desc2(paymentTransactions.createdAt)).limit(1e3);
      csv = toCsv(
        ["Order ID", "Payment ID", "Plan", "Cycle", "Amount INR", "Status", "Created At"],
        rows.map((r) => [
          r.razorpayOrderId ?? "",
          r.razorpayPaymentId ?? "",
          r.planCode,
          r.billingCycle,
          r.amountInr,
          r.status,
          r.createdAt.toISOString()
        ])
      );
    } else if (type === "audit-logs") {
      const rows = await db.select().from(auditLogs).orderBy(desc2(auditLogs.createdAt)).limit(1e3);
      csv = toCsv(
        ["Timestamp", "Actor Type", "Actor", "Action", "Entity", "IP Address"],
        rows.map((r) => [
          r.createdAt.toISOString(),
          r.actorType,
          r.actorName,
          r.action,
          r.entityType,
          r.ipAddress
        ])
      );
    } else {
      res.status(400).json({ error: "Unsupported export type." });
      return;
    }
    await writeAuditLog({
      actorType: "super_admin",
      actorId: "global-admin",
      actorName: "Super Admin",
      action: "CSV_EXPORTED",
      entityType: type,
      ipAddress: getClientIp(req)
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error("Admin export error:", err);
    res.status(500).json({ error: "Failed to export CSV." });
  }
});

// src/server/routes/business.ts
import crypto4 from "node:crypto";
import { Router as Router4 } from "express";
import { and as and3, asc as asc4, desc as desc3, eq as eq7, ilike as ilike3, or as or3, sql as sql4 } from "drizzle-orm";
import { z as z4 } from "zod";
var businessRouter = Router4();
businessRouter.use("/business", requireRole("business_owner"));
businessRouter.get("/business/dashboard", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [biz] = await db.select().from(businesses).where(eq7(businesses.id, bizId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: "Business not found." });
      return;
    }
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1e3);
    const [custStats] = await db.select({
      total: sql4`count(*)::int`,
      new30d: sql4`count(*) filter (where ${customers.createdAt} >= ${thirtyDaysAgo})::int`
    }).from(customers).where(eq7(customers.businessId, bizId));
    const [cardStats] = await db.select({ total: sql4`count(*)::int` }).from(loyaltyCards).where(and3(eq7(loyaltyCards.businessId, bizId), eq7(loyaltyCards.status, "active")));
    const [stampStats] = await db.select({
      total: sql4`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
      revenueInr: sql4`coalesce(sum(${stampTransactions.purchaseAmountInr}), 0)::int`
    }).from(stampTransactions).where(eq7(stampTransactions.businessId, bizId));
    const [redemptionStats] = await db.select({ total: sql4`count(*)::int` }).from(rewardRedemptions).where(eq7(rewardRedemptions.businessId, bizId));
    const recentStamps = await db.select({
      id: stampTransactions.id,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      issuedByName: stampTransactions.issuedByName,
      customerId: stampTransactions.customerId,
      createdAt: stampTransactions.createdAt,
      customerName: customers.fullName
    }).from(stampTransactions).innerJoin(customers, eq7(stampTransactions.customerId, customers.id)).where(eq7(stampTransactions.businessId, bizId)).orderBy(desc3(stampTransactions.createdAt)).limit(10);
    const monthlySeries = await db.execute(sql4`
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
    const programs = await db.select().from(loyaltyPrograms).where(eq7(loyaltyPrograms.businessId, bizId)).orderBy(desc3(loyaltyPrograms.isDefault));
    const { loginPasswordHash: _pw, ...safeBiz } = biz;
    res.json({
      business: { ...safeBiz, hasLoginPassword: Boolean(_pw) },
      stats: {
        totalCustomers: custStats?.total ?? 0,
        newCustomers30d: custStats?.new30d ?? 0,
        activeCards: cardStats?.total ?? 0,
        totalStamps: stampStats?.total ?? 0,
        rewardsRedeemed: redemptionStats?.total ?? 0,
        trackedSalesInr: stampStats?.revenueInr ?? 0
      },
      monthlySeries: monthlySeries.rows,
      recentStamps,
      programs
    });
  } catch (err) {
    console.error("Business dashboard error:", err);
    res.status(500).json({ error: "Failed to load business dashboard." });
  }
});
businessRouter.get("/business/profile", async (req, res) => {
  try {
    const [biz] = await db.select().from(businesses).where(eq7(businesses.id, req.session.businessId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: "Business not found." });
      return;
    }
    const { loginPasswordHash: _pw, ...safeBiz } = biz;
    res.json({ business: { ...safeBiz, hasLoginPassword: Boolean(_pw) } });
  } catch (err) {
    console.error("Business profile fetch error:", err);
    res.status(500).json({ error: "Failed to load business profile." });
  }
});
var profilePatchSchema = z4.object({
  name: z4.string().trim().min(2).max(120).optional(),
  ownerName: z4.string().trim().min(2).max(100).optional(),
  category: z4.enum(["Cafe", "Restaurant", "Bakery", "Salon", "Supermarket", "Retail", "Other"]).optional(),
  address: z4.string().trim().min(5).max(300).optional(),
  city: z4.string().trim().max(80).optional(),
  logoUrl: z4.string().max(75e4).optional().nullable(),
  cardTheme: z4.enum(["emerald", "sapphire", "rosegold", "amber", "obsidian", "graphite", "silver", "charcoal", "slate"]).optional()
});
businessRouter.patch("/business/profile", async (req, res) => {
  try {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid business profile details." });
      return;
    }
    const update = { ...parsed.data, updatedAt: /* @__PURE__ */ new Date() };
    if ("logoUrl" in parsed.data) {
      update.logoUrl = sanitizeImageUrl(parsed.data.logoUrl);
    }
    const [updated] = await db.update(businesses).set(update).where(eq7(businesses.id, req.session.businessId)).returning();
    await writeAuditLog({
      actorType: "business_owner",
      actorId: req.session.profileId ?? "owner",
      actorName: req.session.displayName,
      businessId: req.session.businessId,
      action: "BUSINESS_PROFILE_UPDATED",
      entityType: "business",
      entityId: req.session.businessId,
      ipAddress: getClientIp(req)
    });
    const { loginPasswordHash: _pw, ...safeUpdated } = updated;
    res.json({ business: { ...safeUpdated, hasLoginPassword: Boolean(_pw) } });
  } catch (err) {
    console.error("Business profile update error:", err);
    res.status(500).json({ error: "Failed to update business profile." });
  }
});
businessRouter.post("/business/qr/rotate", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const newToken = generateOpaqueToken(24);
    await db.transaction(async (tx) => {
      await tx.update(qrTokens).set({ isRevoked: true, revokedAt: /* @__PURE__ */ new Date() }).where(
        and3(
          eq7(qrTokens.businessId, bizId),
          eq7(qrTokens.tokenType, "business_enroll"),
          eq7(qrTokens.isRevoked, false)
        )
      );
      await tx.insert(qrTokens).values({
        businessId: bizId,
        tokenType: "business_enroll",
        tokenValue: newToken,
        tokenHash: hashToken(newToken)
      });
      await tx.update(businesses).set({ businessQrToken: newToken, updatedAt: /* @__PURE__ */ new Date() }).where(eq7(businesses.id, bizId));
    });
    await writeAuditLog({
      actorType: "business_owner",
      actorId: req.session.profileId ?? "owner",
      actorName: req.session.displayName,
      businessId: bizId,
      action: "BUSINESS_QR_ROTATED",
      entityType: "qr_token",
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, businessQrToken: newToken });
  } catch (err) {
    console.error("Rotate business QR error:", err);
    res.status(500).json({ error: "Failed to regenerate QR code." });
  }
});
businessRouter.get("/business/customers", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const rows = await db.select().from(customers).where(
      q ? and3(
        eq7(customers.businessId, bizId),
        or3(
          ilike3(customers.fullName, `%${q}%`),
          ilike3(customers.phone, `%${q}%`),
          ilike3(customers.customerCode, `%${q}%`)
        )
      ) : eq7(customers.businessId, bizId)
    ).orderBy(desc3(customers.createdAt));
    const cards = await db.select().from(loyaltyCards).where(eq7(loyaltyCards.businessId, bizId));
    const cardsByCust = /* @__PURE__ */ new Map();
    for (const c of cards) {
      const list = cardsByCust.get(c.customerId) ?? [];
      list.push(c);
      cardsByCust.set(c.customerId, list);
    }
    res.json({
      customers: rows.map(({ walletPinHash, ...cust }) => ({
        ...cust,
        hasWalletPin: Boolean(walletPinHash),
        cards: cardsByCust.get(cust.id) ?? []
      }))
    });
  } catch (err) {
    console.error("Business customers error:", err);
    res.status(500).json({ error: "Failed to load customers." });
  }
});
businessRouter.get("/business/customers/:id", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [cust] = await db.select().from(customers).where(and3(eq7(customers.id, req.params.id), eq7(customers.businessId, bizId))).limit(1);
    if (!cust) {
      res.status(404).json({ error: "Customer not found." });
      return;
    }
    const cards = await db.select().from(loyaltyCards).where(and3(eq7(loyaltyCards.customerId, cust.id), eq7(loyaltyCards.businessId, bizId)));
    const stamps = await db.select().from(stampTransactions).where(and3(eq7(stampTransactions.customerId, cust.id), eq7(stampTransactions.businessId, bizId))).orderBy(desc3(stampTransactions.createdAt)).limit(50);
    const redemptions = await db.select().from(rewardRedemptions).where(and3(eq7(rewardRedemptions.customerId, cust.id), eq7(rewardRedemptions.businessId, bizId))).orderBy(desc3(rewardRedemptions.createdAt)).limit(50);
    const cardTokens = cards.length ? await db.select({ cardId: qrTokens.cardId, tokenValue: qrTokens.tokenValue }).from(qrTokens).where(
      and3(
        eq7(qrTokens.businessId, bizId),
        eq7(qrTokens.tokenType, "customer_card"),
        eq7(qrTokens.isRevoked, false)
      )
    ).orderBy(desc3(qrTokens.createdAt)) : [];
    const tokMap = /* @__PURE__ */ new Map();
    for (const t of cardTokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }
    const { walletPinHash: _pin, ...safeCust } = cust;
    res.json({
      customer: { ...safeCust, hasWalletPin: Boolean(_pin) },
      cards: cards.map((c) => ({ ...c, qrToken: tokMap.get(c.id) ?? "" })),
      stamps,
      redemptions
    });
  } catch (err) {
    console.error("Business customer detail error:", err);
    res.status(500).json({ error: "Failed to load customer history." });
  }
});
var addCustomerSchema = z4.object({
  fullName: z4.string().trim().min(2).max(100),
  phone: z4.string().trim().min(8).max(20),
  programId: z4.string().uuid().optional(),
  securityPin: z4.string().trim().regex(/^\d{6}$/, "Security PIN must be exactly 6 digits.")
});
businessRouter.post("/business/customers", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const parsed = addCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Enter customer name, valid mobile number, and 6-digit security PIN."
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Enter a valid mobile number." });
      return;
    }
    const [program] = await db.select().from(loyaltyPrograms).where(
      parsed.data.programId ? and3(eq7(loyaltyPrograms.id, parsed.data.programId), eq7(loyaltyPrograms.businessId, bizId)) : and3(eq7(loyaltyPrograms.businessId, bizId), eq7(loyaltyPrograms.isActive, true))
    ).orderBy(desc3(loyaltyPrograms.isDefault)).limit(1);
    if (!program) {
      res.status(400).json({ error: "Create an active loyalty program first." });
      return;
    }
    const pinHash = hashSecret(parsed.data.securityPin);
    const created = await db.transaction(async (tx) => {
      let [cust] = await tx.select().from(customers).where(and3(eq7(customers.businessId, bizId), eq7(customers.phone, phone))).limit(1);
      if (!cust) {
        [cust] = await tx.insert(customers).values({
          customerCode: generateCode("CST", 6),
          businessId: bizId,
          fullName: parsed.data.fullName,
          phone,
          walletPinHash: pinHash
        }).returning();
      } else {
        [cust] = await tx.update(customers).set({ fullName: parsed.data.fullName, walletPinHash: pinHash, updatedAt: /* @__PURE__ */ new Date() }).where(eq7(customers.id, cust.id)).returning();
      }
      let [card] = await tx.select().from(loyaltyCards).where(and3(eq7(loyaltyCards.customerId, cust.id), eq7(loyaltyCards.programId, program.id))).limit(1);
      let qrTokenVal = "";
      if (!card) {
        const expiresAt = new Date(Date.now() + program.expiryDays * 24 * 60 * 60 * 1e3);
        [card] = await tx.insert(loyaltyCards).values({
          cardNumber: generateCode("CRD", 8),
          businessId: bizId,
          customerId: cust.id,
          programId: program.id,
          expiresAt
        }).returning();
        qrTokenVal = generateOpaqueToken(24);
        await tx.insert(qrTokens).values({
          businessId: bizId,
          cardId: card.id,
          tokenType: "customer_card",
          tokenValue: qrTokenVal,
          tokenHash: hashToken(qrTokenVal),
          expiresAt
        });
      } else {
        const [activeTok] = await tx.select({ tokenValue: qrTokens.tokenValue }).from(qrTokens).where(
          and3(
            eq7(qrTokens.cardId, card.id),
            eq7(qrTokens.tokenType, "customer_card"),
            eq7(qrTokens.isRevoked, false)
          )
        ).orderBy(desc3(qrTokens.createdAt)).limit(1);
        qrTokenVal = activeTok?.tokenValue ?? "";
        if (!qrTokenVal) {
          qrTokenVal = generateOpaqueToken(24);
          await tx.insert(qrTokens).values({
            businessId: bizId,
            cardId: card.id,
            tokenType: "customer_card",
            tokenValue: qrTokenVal,
            tokenHash: hashToken(qrTokenVal),
            expiresAt: card.expiresAt
          });
        }
      }
      const { walletPinHash: _pin, ...safeCust } = cust;
      return { cust: { ...safeCust, hasWalletPin: Boolean(_pin) }, card, qrToken: qrTokenVal };
    });
    res.status(201).json(created);
  } catch (err) {
    console.error("Add customer error:", err);
    res.status(500).json({ error: "Failed to add customer." });
  }
});
businessRouter.get("/business/programs", async (req, res) => {
  try {
    const rows = await db.select().from(loyaltyPrograms).where(eq7(loyaltyPrograms.businessId, req.session.businessId)).orderBy(desc3(loyaltyPrograms.isDefault), desc3(loyaltyPrograms.createdAt));
    res.json({ programs: rows });
  } catch (err) {
    console.error("Business programs fetch error:", err);
    res.status(500).json({ error: "Failed to load loyalty programs." });
  }
});
var programSchema = z4.object({
  name: z4.string().trim().min(2).max(100),
  description: z4.string().trim().max(300).optional().default(""),
  stampsRequired: z4.number().int().min(1).max(50),
  rewardTitle: z4.string().trim().min(2).max(120),
  rewardDescription: z4.string().trim().max(300).optional().default(""),
  stampIcon: z4.enum(["star", "coffee", "crown", "check", "scissors", "bag", "gem"]).default("star"),
  cardBackground: z4.enum(["emerald", "sapphire", "rosegold", "amber", "obsidian", "graphite", "silver", "charcoal", "slate"]).default("emerald"),
  expiryDays: z4.number().int().min(7).max(730).default(180),
  isDefault: z4.boolean().optional().default(false),
  isActive: z4.boolean().optional().default(true)
});
businessRouter.post("/business/programs", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const parsed = programSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Please complete all loyalty program fields accurately." });
      return;
    }
    if (parsed.data.isDefault) {
      await db.update(loyaltyPrograms).set({ isDefault: false }).where(eq7(loyaltyPrograms.businessId, bizId));
    }
    const [program] = await db.insert(loyaltyPrograms).values({ ...parsed.data, businessId: bizId }).returning();
    res.status(201).json({ program });
  } catch (err) {
    console.error("Create program error:", err);
    res.status(500).json({ error: "Failed to create loyalty program." });
  }
});
businessRouter.patch("/business/programs/:id", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const parsed = programSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid loyalty program update values." });
      return;
    }
    if (parsed.data.isDefault) {
      await db.update(loyaltyPrograms).set({ isDefault: false }).where(eq7(loyaltyPrograms.businessId, bizId));
    }
    const [updated] = await db.update(loyaltyPrograms).set({ ...parsed.data, updatedAt: /* @__PURE__ */ new Date() }).where(and3(eq7(loyaltyPrograms.id, req.params.id), eq7(loyaltyPrograms.businessId, bizId))).returning();
    if (!updated) {
      res.status(404).json({ error: "Loyalty program not found." });
      return;
    }
    res.json({ program: updated });
  } catch (err) {
    console.error("Update program error:", err);
    res.status(500).json({ error: "Failed to update loyalty program." });
  }
});
businessRouter.delete("/business/programs/:id", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [deleted] = await db.delete(loyaltyPrograms).where(and3(eq7(loyaltyPrograms.id, req.params.id), eq7(loyaltyPrograms.businessId, bizId))).returning({ id: loyaltyPrograms.id, name: loyaltyPrograms.name });
    if (!deleted) {
      res.status(404).json({ error: "Loyalty program not found." });
      return;
    }
    await writeAuditLog({
      actorType: "business_owner",
      actorId: req.session.profileId ?? "owner",
      actorName: req.session.displayName,
      businessId: bizId,
      action: "PROGRAM_DELETED",
      entityType: "loyalty_program",
      entityId: deleted.id,
      metadata: { name: deleted.name },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, deletedId: deleted.id });
  } catch (err) {
    console.error("Delete program error:", err);
    res.status(500).json({ error: "Failed to delete loyalty program." });
  }
});
businessRouter.get("/business/staff", async (req, res) => {
  try {
    const rows = await db.select({
      id: businessMembers.id,
      staffName: businessMembers.staffName,
      staffCode: businessMembers.staffCode,
      phone: businessMembers.phone,
      role: businessMembers.role,
      permissions: businessMembers.permissions,
      isActive: businessMembers.isActive,
      lastActiveAt: businessMembers.lastActiveAt,
      createdAt: businessMembers.createdAt
    }).from(businessMembers).where(eq7(businessMembers.businessId, req.session.businessId)).orderBy(asc4(businessMembers.createdAt));
    res.json({ staff: rows });
  } catch (err) {
    console.error("Business staff fetch error:", err);
    res.status(500).json({ error: "Failed to load staff members." });
  }
});
var createStaffSchema = z4.object({
  staffName: z4.string().trim().min(2).max(80),
  staffCode: z4.string().trim().transform((v) => v.toUpperCase()).refine((v) => v === "" || /^[A-Z0-9-]{3,20}$/.test(v), {
    message: "Staff ID must be 3\u201320 letters, numbers, or dashes."
  }).optional().default(""),
  phone: z4.string().trim().max(20).optional().default(""),
  role: z4.enum(["manager", "staff"]).default("staff"),
  password: z4.string().min(4, "Staff password must be at least 4 characters.").max(64).optional(),
  pin: z4.string().min(4).max(64).optional(),
  permissions: z4.object({
    canIssueStamps: z4.boolean(),
    canRedeemRewards: z4.boolean(),
    canViewCustomers: z4.boolean(),
    canManagePrograms: z4.boolean()
  }).optional()
});
businessRouter.post("/business/staff", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const parsed = createStaffSchema.safeParse(req.body);
    const secret = (parsed.success ? parsed.data.password ?? parsed.data.pin ?? "" : "").trim();
    if (!parsed.success || secret.length < 4) {
      res.status(400).json({
        error: parsed.success ? "Provide a staff password of at least 4 characters." : parsed.error.issues[0]?.message || "Provide staff name and password (min 4 characters)."
      });
      return;
    }
    const staffCode = parsed.data.staffCode || generateCode("STF", 4);
    const [member] = await db.insert(businessMembers).values({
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
        canManagePrograms: false
      }
    }).returning({
      id: businessMembers.id,
      staffName: businessMembers.staffName,
      staffCode: businessMembers.staffCode,
      phone: businessMembers.phone,
      role: businessMembers.role,
      permissions: businessMembers.permissions,
      isActive: businessMembers.isActive
    });
    await writeAuditLog({
      actorType: "business_owner",
      actorId: req.session.profileId ?? "owner",
      actorName: req.session.displayName,
      businessId: bizId,
      action: "STAFF_CREATED",
      entityType: "business_member",
      entityId: member.id,
      metadata: { staffCode: member.staffCode, role: member.role },
      ipAddress: getClientIp(req)
    });
    res.status(201).json({ staff: member });
  } catch (err) {
    const pgErr = err;
    if (pgErr?.code === "23505") {
      res.status(409).json({ error: "That Staff ID already exists in your business. Choose another ID." });
      return;
    }
    console.error("Create staff error:", err);
    res.status(500).json({ error: "Failed to create staff member." });
  }
});
var patchStaffSchema = z4.object({
  isActive: z4.boolean().optional(),
  password: z4.string().min(4, "Staff password must be at least 4 characters.").max(64).optional(),
  pin: z4.string().min(4).max(64).optional(),
  permissions: z4.object({
    canIssueStamps: z4.boolean(),
    canRedeemRewards: z4.boolean(),
    canViewCustomers: z4.boolean(),
    canManagePrograms: z4.boolean()
  }).optional()
});
businessRouter.patch("/business/staff/:id", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const parsed = patchStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid staff update payload." });
      return;
    }
    const update = { updatedAt: /* @__PURE__ */ new Date() };
    if (typeof parsed.data.isActive === "boolean") update.isActive = parsed.data.isActive;
    if (parsed.data.permissions) update.permissions = parsed.data.permissions;
    const nextSecret = (parsed.data.password ?? parsed.data.pin ?? "").trim();
    if (nextSecret) update.pinHash = hashSecret(nextSecret);
    const [updated] = await db.update(businessMembers).set(update).where(and3(eq7(businessMembers.id, req.params.id), eq7(businessMembers.businessId, bizId))).returning({
      id: businessMembers.id,
      staffName: businessMembers.staffName,
      staffCode: businessMembers.staffCode,
      isActive: businessMembers.isActive,
      permissions: businessMembers.permissions
    });
    if (!updated) {
      res.status(404).json({ error: "Staff member not found." });
      return;
    }
    res.json({ staff: updated });
  } catch (err) {
    console.error("Update staff error:", err);
    res.status(500).json({ error: "Failed to update staff account." });
  }
});
businessRouter.get("/business/transactions", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [stamps, redemptions] = await Promise.all([
      db.select({
        id: stampTransactions.id,
        referenceCode: stampTransactions.referenceCode,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        billReference: stampTransactions.billReference,
        issuedByName: stampTransactions.issuedByName,
        suspiciousFlag: stampTransactions.suspiciousFlag,
        createdAt: stampTransactions.createdAt,
        customerName: customers.fullName
      }).from(stampTransactions).innerJoin(customers, eq7(stampTransactions.customerId, customers.id)).where(eq7(stampTransactions.businessId, bizId)).orderBy(desc3(stampTransactions.createdAt)).limit(100),
      db.select({
        id: rewardRedemptions.id,
        referenceCode: rewardRedemptions.referenceCode,
        rewardTitle: rewardRedemptions.rewardTitle,
        redeemedByName: rewardRedemptions.redeemedByName,
        createdAt: rewardRedemptions.createdAt,
        customerName: customers.fullName
      }).from(rewardRedemptions).innerJoin(customers, eq7(rewardRedemptions.customerId, customers.id)).where(eq7(rewardRedemptions.businessId, bizId)).orderBy(desc3(rewardRedemptions.createdAt)).limit(100)
    ]);
    res.json({ stamps, redemptions });
  } catch (err) {
    console.error("Business transactions fetch error:", err);
    res.status(500).json({ error: "Failed to load transactions." });
  }
});
businessRouter.get("/business/notifications", async (req, res) => {
  try {
    const rows = await db.select().from(notifications).where(
      and3(
        eq7(notifications.businessId, req.session.businessId),
        eq7(notifications.recipientRole, "business_owner")
      )
    ).orderBy(desc3(notifications.createdAt)).limit(30);
    res.json({ notifications: rows });
  } catch (err) {
    console.error("Business notifications fetch error:", err);
    res.status(500).json({ error: "Failed to load notifications." });
  }
});
businessRouter.post("/business/notifications/read", async (req, res) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(
      and3(
        eq7(notifications.businessId, req.session.businessId),
        eq7(notifications.recipientRole, "business_owner")
      )
    );
    res.json({ success: true });
  } catch (err) {
    console.error("Business notifications read error:", err);
    res.status(500).json({ error: "Failed to mark notifications as read." });
  }
});
businessRouter.get("/business/export/:type", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const type = req.params.type;
    let csv = "";
    if (type === "customers") {
      const rows = await db.select().from(customers).where(eq7(customers.businessId, bizId)).orderBy(desc3(customers.createdAt));
      csv = toCsv(
        ["Customer Code", "Full Name", "Mobile", "Total Visits", "Joined At"],
        rows.map((r) => [r.customerCode, r.fullName, r.phone, r.totalVisits, r.createdAt.toISOString()])
      );
    } else if (type === "stamps") {
      const rows = await db.select({
        referenceCode: stampTransactions.referenceCode,
        customerName: customers.fullName,
        stampsDelta: stampTransactions.stampsDelta,
        purchaseAmountInr: stampTransactions.purchaseAmountInr,
        billReference: stampTransactions.billReference,
        issuedByName: stampTransactions.issuedByName,
        createdAt: stampTransactions.createdAt
      }).from(stampTransactions).innerJoin(customers, eq7(stampTransactions.customerId, customers.id)).where(eq7(stampTransactions.businessId, bizId)).orderBy(desc3(stampTransactions.createdAt));
      csv = toCsv(
        ["Reference", "Customer", "Stamps", "Purchase INR", "Bill Ref", "Staff", "Date"],
        rows.map((r) => [
          r.referenceCode,
          r.customerName,
          r.stampsDelta,
          r.purchaseAmountInr,
          r.billReference,
          r.issuedByName,
          r.createdAt.toISOString()
        ])
      );
    } else if (type === "redemptions") {
      const rows = await db.select({
        referenceCode: rewardRedemptions.referenceCode,
        customerName: customers.fullName,
        rewardTitle: rewardRedemptions.rewardTitle,
        redeemedByName: rewardRedemptions.redeemedByName,
        createdAt: rewardRedemptions.createdAt
      }).from(rewardRedemptions).innerJoin(customers, eq7(rewardRedemptions.customerId, customers.id)).where(eq7(rewardRedemptions.businessId, bizId)).orderBy(desc3(rewardRedemptions.createdAt));
      csv = toCsv(
        ["Reference", "Customer", "Reward", "Redeemed By", "Date"],
        rows.map((r) => [
          r.referenceCode,
          r.customerName,
          r.rewardTitle,
          r.redeemedByName,
          r.createdAt.toISOString()
        ])
      );
    } else {
      res.status(400).json({ error: "Invalid export type." });
      return;
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="mnprojects-${type}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error("Business CSV export error:", err);
    res.status(500).json({ error: "Failed to export CSV." });
  }
});
businessRouter.get("/business/subscription", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const plans = await db.select().from(subscriptionPlans).where(eq7(subscriptionPlans.isActive, true)).orderBy(asc4(subscriptionPlans.sortOrder));
    const currentSubs = await db.select().from(subscriptions).where(eq7(subscriptions.businessId, bizId)).orderBy(desc3(subscriptions.createdAt)).limit(1);
    const payments = await db.select().from(paymentTransactions).where(eq7(paymentTransactions.businessId, bizId)).orderBy(desc3(paymentTransactions.createdAt)).limit(50);
    const razorpayConfigured = Boolean(
      process.env["RAZORPAY_KEY_ID"] && process.env["RAZORPAY_KEY_SECRET"]
    );
    res.json({
      plans,
      subscription: currentSubs[0] ?? null,
      payments,
      razorpayConfigured,
      razorpayKeyId: razorpayConfigured ? process.env["RAZORPAY_KEY_ID"] : null
    });
  } catch (err) {
    console.error("Business subscription fetch error:", err);
    res.status(500).json({ error: "Failed to load subscription details." });
  }
});
var orderSchema = z4.object({
  planCode: z4.enum(["starter", "growth", "pro"]),
  billingCycle: z4.enum(["monthly", "yearly"])
});
businessRouter.post("/business/subscription/create-order", async (req, res) => {
  try {
    const keyId = process.env["RAZORPAY_KEY_ID"];
    const keySecret = process.env["RAZORPAY_KEY_SECRET"];
    if (!keyId || !keySecret) {
      res.status(503).json({
        error: "Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server yet. Add them in your environment secrets to process live or test payments.",
        code: "RAZORPAY_NOT_CONFIGURED"
      });
      return;
    }
    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid plan or billing cycle." });
      return;
    }
    const [plan] = await db.select().from(subscriptionPlans).where(eq7(subscriptionPlans.code, parsed.data.planCode)).limit(1);
    if (!plan || !plan.isActive) {
      res.status(404).json({ error: "Selected plan is unavailable." });
      return;
    }
    const amountInr = parsed.data.billingCycle === "yearly" ? plan.yearlyPriceInr : plan.monthlyPriceInr;
    const amountPaise = amountInr * 100;
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const rzpResp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: `mnp_${Date.now()}`,
        notes: {
          businessId: req.session.businessId,
          planCode: plan.code,
          billingCycle: parsed.data.billingCycle
        }
      })
    });
    if (!rzpResp.ok) {
      const errBody = await rzpResp.text();
      console.error("Razorpay order error:", errBody);
      res.status(502).json({ error: "Unable to create Razorpay order. Verify Razorpay API keys." });
      return;
    }
    const orderData = await rzpResp.json();
    await db.insert(paymentTransactions).values({
      businessId: req.session.businessId,
      planCode: plan.code,
      billingCycle: parsed.data.billingCycle,
      amountInr,
      currency: orderData.currency || "INR",
      razorpayOrderId: orderData.id,
      status: "created"
    });
    res.json({
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency,
      keyId,
      planName: plan.name
    });
  } catch (err) {
    console.error("Create order error:", err);
    res.status(500).json({ error: "Failed to initiate payment order." });
  }
});
var verifyPaymentSchema = z4.object({
  razorpayOrderId: z4.string().min(5),
  razorpayPaymentId: z4.string().min(5),
  razorpaySignature: z4.string().min(10)
});
businessRouter.post("/business/subscription/verify-payment", async (req, res) => {
  try {
    const keySecret = process.env["RAZORPAY_KEY_SECRET"];
    if (!keySecret) {
      res.status(503).json({ error: "Razorpay secret not configured on server." });
      return;
    }
    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Missing payment verification parameters." });
      return;
    }
    const expectedSig = crypto4.createHmac("sha256", keySecret).update(`${parsed.data.razorpayOrderId}|${parsed.data.razorpayPaymentId}`).digest("hex");
    const expectedBuf = Buffer.from(expectedSig, "hex");
    const providedBuf = Buffer.from(parsed.data.razorpaySignature, "hex");
    const sigValid = /^[0-9a-f]+$/i.test(parsed.data.razorpaySignature) && expectedBuf.length === providedBuf.length && crypto4.timingSafeEqual(expectedBuf, providedBuf);
    if (!sigValid) {
      await db.update(paymentTransactions).set({ status: "failed", failureReason: "Invalid payment signature", updatedAt: /* @__PURE__ */ new Date() }).where(eq7(paymentTransactions.razorpayOrderId, parsed.data.razorpayOrderId));
      res.status(400).json({ error: "Payment signature verification failed." });
      return;
    }
    const bizId = req.session.businessId;
    const result = await db.transaction(async (tx) => {
      const [payment] = await tx.select().from(paymentTransactions).where(
        and3(
          eq7(paymentTransactions.razorpayOrderId, parsed.data.razorpayOrderId),
          eq7(paymentTransactions.businessId, bizId)
        )
      ).limit(1);
      if (!payment) {
        return null;
      }
      if (payment.status === "paid") {
        return payment;
      }
      const [plan] = await tx.select().from(subscriptionPlans).where(eq7(subscriptionPlans.code, payment.planCode)).limit(1);
      const days = payment.billingCycle === "yearly" ? 365 : 30;
      const periodEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1e3);
      const [sub] = await tx.insert(subscriptions).values({
        businessId: bizId,
        planId: plan.id,
        billingCycle: payment.billingCycle,
        status: "active",
        amountInr: payment.amountInr,
        currentPeriodEnd: periodEnd
      }).returning();
      const [updatedPayment] = await tx.update(paymentTransactions).set({
        subscriptionId: sub.id,
        razorpayPaymentId: parsed.data.razorpayPaymentId,
        razorpaySignature: parsed.data.razorpaySignature,
        status: "paid",
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq7(paymentTransactions.id, payment.id)).returning();
      await tx.update(businesses).set({ planCode: payment.planCode, updatedAt: /* @__PURE__ */ new Date() }).where(eq7(businesses.id, bizId));
      return updatedPayment;
    });
    if (!result) {
      res.status(404).json({ error: "Payment order not found for this business." });
      return;
    }
    await writeAuditLog({
      actorType: "business_owner",
      actorId: req.session.profileId ?? "owner",
      actorName: req.session.displayName,
      businessId: bizId,
      action: "SUBSCRIPTION_PAYMENT_VERIFIED",
      entityType: "payment_transaction",
      entityId: result.id,
      metadata: { planCode: result.planCode, amountInr: result.amountInr },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, payment: result });
  } catch (err) {
    console.error("Verify payment error:", err);
    res.status(500).json({ error: "Failed to verify payment signature." });
  }
});
businessRouter.post("/business/subscription/cancel", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [sub] = await db.select().from(subscriptions).where(eq7(subscriptions.businessId, bizId)).orderBy(desc3(subscriptions.createdAt)).limit(1);
    if (!sub) {
      res.status(404).json({ error: "No active subscription found." });
      return;
    }
    const [updated] = await db.update(subscriptions).set({ status: "cancelled", cancelledAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(eq7(subscriptions.id, sub.id)).returning();
    res.json({ success: true, subscription: updated });
  } catch (err) {
    console.error("Cancel subscription error:", err);
    res.status(500).json({ error: "Failed to cancel subscription." });
  }
});

// src/server/routes/scanner.ts
import { Router as Router5 } from "express";
import { and as and4, desc as desc4, eq as eq8, gte, ilike as ilike4, inArray as inArray2, or as or4, sql as sql5 } from "drizzle-orm";
import { z as z5 } from "zod";
var scannerRouter = Router5();
scannerRouter.use("/scanner", requireRole("business_owner", "staff"));
async function getCallerPermissions(req) {
  if (req.session.role === "business_owner") {
    return {
      staffMemberId: null,
      canIssueStamps: true,
      canRedeemRewards: true,
      displayName: req.session.displayName
    };
  }
  const [member] = await db.select().from(businessMembers).where(
    and4(
      eq8(businessMembers.id, req.session.staffMemberId),
      eq8(businessMembers.businessId, req.session.businessId),
      eq8(businessMembers.isActive, true)
    )
  ).limit(1);
  if (!member) return null;
  return {
    staffMemberId: member.id,
    canIssueStamps: Boolean(member.permissions?.canIssueStamps),
    canRedeemRewards: Boolean(member.permissions?.canRedeemRewards),
    displayName: member.staffName
  };
}
async function recalculateCardStamps(tx, cardId) {
  const [card] = await tx.select().from(loyaltyCards).where(eq8(loyaltyCards.id, cardId)).limit(1);
  if (!card) return null;
  const [program] = await tx.select({ stampsRequired: loyaltyPrograms.stampsRequired }).from(loyaltyPrograms).where(eq8(loyaltyPrograms.id, card.programId)).limit(1);
  const stampsRequired = Math.max(1, program?.stampsRequired ?? 9);
  const [agg] = await tx.select({
    total: sql5`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`
  }).from(stampTransactions).where(eq8(stampTransactions.cardId, cardId));
  const totalEarned = Math.max(0, agg?.total ?? 0);
  const totalRewardsEarned = Math.floor(totalEarned / stampsRequired);
  const rewardsAvailable = Math.max(0, totalRewardsEarned - card.rewardsRedeemed);
  const currentStamps = totalEarned % stampsRequired;
  const [updated] = await tx.update(loyaltyCards).set({
    currentStamps,
    lifetimeStamps: totalEarned,
    rewardsAvailable,
    updatedAt: /* @__PURE__ */ new Date()
  }).where(eq8(loyaltyCards.id, cardId)).returning();
  return updated;
}
var resolveSchema = z5.object({
  qrToken: z5.string().trim().min(10).max(256)
});
scannerRouter.post("/scanner/resolve", async (req, res) => {
  try {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid QR code payload." });
      return;
    }
    const perms = await getCallerPermissions(req);
    if (!perms) {
      res.status(403).json({ error: "Staff account is inactive or unauthorized." });
      return;
    }
    const tokenHash = hashToken(parsed.data.qrToken);
    const bizId = req.session.businessId;
    const [tokenRow] = await db.select().from(qrTokens).where(
      and4(eq8(qrTokens.tokenHash, tokenHash), eq8(qrTokens.tokenType, "customer_card"))
    ).limit(1);
    if (!tokenRow) {
      res.status(404).json({ error: "Customer QR code not recognized." });
      return;
    }
    if (tokenRow.businessId !== bizId) {
      res.status(403).json({ error: "This loyalty card belongs to a different business." });
      return;
    }
    if (tokenRow.isRevoked) {
      res.status(403).json({ error: "This QR token has been revoked. Ask the customer to refresh their card." });
      return;
    }
    if (tokenRow.expiresAt && tokenRow.expiresAt.getTime() < Date.now()) {
      res.status(403).json({ error: "This loyalty card has expired." });
      return;
    }
    await db.update(qrTokens).set({ lastScannedAt: /* @__PURE__ */ new Date() }).where(eq8(qrTokens.id, tokenRow.id));
    const [card] = await db.select().from(loyaltyCards).where(eq8(loyaltyCards.id, tokenRow.cardId)).limit(1);
    if (!card) {
      res.status(404).json({ error: "Loyalty card record not found." });
      return;
    }
    const [customer] = await db.select({
      id: customers.id,
      customerCode: customers.customerCode,
      fullName: customers.fullName,
      phone: customers.phone,
      totalVisits: customers.totalVisits,
      walletPinHash: customers.walletPinHash
    }).from(customers).where(eq8(customers.id, card.customerId)).limit(1);
    const [program] = await db.select().from(loyaltyPrograms).where(eq8(loyaltyPrograms.id, card.programId)).limit(1);
    const [bizRow] = await db.select({ maxStampsPerScan: businesses.maxStampsPerScan }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
    const recentStamps = await db.select({
      id: stampTransactions.id,
      cardId: stampTransactions.cardId,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      billReference: stampTransactions.billReference,
      note: stampTransactions.note,
      issuedByName: stampTransactions.issuedByName,
      createdAt: stampTransactions.createdAt
    }).from(stampTransactions).where(and4(eq8(stampTransactions.cardId, card.id), eq8(stampTransactions.businessId, bizId))).orderBy(desc4(stampTransactions.createdAt)).limit(30);
    const safeCustomer = customer ? {
      id: customer.id,
      customerCode: customer.customerCode,
      fullName: customer.fullName,
      phone: customer.phone,
      totalVisits: customer.totalVisits,
      hasWalletPin: Boolean(customer.walletPinHash)
    } : null;
    res.json({
      tokenId: tokenRow.id,
      card,
      customer: safeCustomer,
      program,
      stamps: recentStamps,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      staffPermissions: {
        canIssueStamps: perms.canIssueStamps,
        canRedeemRewards: perms.canRedeemRewards
      }
    });
  } catch (err) {
    console.error("QR resolve error:", err);
    res.status(500).json({ error: "Failed to validate QR code." });
  }
});
var stampSchema = z5.object({
  qrToken: z5.string().trim().min(10).max(256),
  stamps: z5.number().int().min(1).max(25).default(1),
  purchaseAmountInr: z5.number().int().min(0).max(1e7).default(0),
  billReference: z5.string().trim().max(80).optional().default(""),
  note: z5.string().trim().max(240).optional().default(""),
  idempotencyKey: z5.string().trim().min(8).max(128)
});
scannerRouter.post("/scanner/stamp", async (req, res) => {
  try {
    const parsed = stampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid stamp request parameters." });
      return;
    }
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to issue stamps." });
      return;
    }
    const bizId = req.session.businessId;
    const tokenHash = hashToken(parsed.data.qrToken);
    const existingTx = await db.select().from(stampTransactions).where(eq8(stampTransactions.idempotencyKey, parsed.data.idempotencyKey)).limit(1);
    if (existingTx[0]) {
      res.status(409).json({
        error: "Duplicate transaction prevented. This stamp request was already processed.",
        referenceCode: existingTx[0].referenceCode
      });
      return;
    }
    const outcome = await db.transaction(async (tx) => {
      const [tokenRow] = await tx.select().from(qrTokens).where(
        and4(
          eq8(qrTokens.tokenHash, tokenHash),
          eq8(qrTokens.businessId, bizId),
          eq8(qrTokens.tokenType, "customer_card"),
          eq8(qrTokens.isRevoked, false)
        )
      ).limit(1);
      if (!tokenRow || !tokenRow.cardId) {
        return { error: "Invalid or revoked QR token.", status: 403 };
      }
      const [card] = await tx.select().from(loyaltyCards).where(and4(eq8(loyaltyCards.id, tokenRow.cardId), eq8(loyaltyCards.businessId, bizId))).limit(1);
      if (!card || card.status !== "active") {
        return { error: "Loyalty card is inactive or frozen.", status: 403 };
      }
      const [program] = await tx.select().from(loyaltyPrograms).where(eq8(loyaltyPrograms.id, card.programId)).limit(1);
      if (!program) {
        return { error: "Loyalty program not found.", status: 404 };
      }
      const [bizRow] = await tx.select({ maxStampsPerScan: businesses.maxStampsPerScan }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
      const maxStampsAllowed = bizRow?.maxStampsPerScan ?? 5;
      if (req.session.role === "staff" && parsed.data.stamps > maxStampsAllowed) {
        return {
          error: `Maximum ${maxStampsAllowed} stamp(s) allowed per scan (configured by Super Admin).`,
          status: 400
        };
      }
      const tenMinsAgo = new Date(Date.now() - 10 * 60 * 1e3);
      const [recentBurst] = await tx.select({ total: sql5`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int` }).from(stampTransactions).where(
        and4(
          eq8(stampTransactions.cardId, card.id),
          gte(stampTransactions.createdAt, tenMinsAgo)
        )
      );
      const suspiciousFlag = (recentBurst?.total ?? 0) + parsed.data.stamps > Math.max(5, maxStampsAllowed);
      const totalAfter = card.currentStamps + parsed.data.stamps;
      const newlyUnlocked = Math.floor(totalAfter / program.stampsRequired);
      const remainderStamps = totalAfter % program.stampsRequired;
      const [updatedCard] = await tx.update(loyaltyCards).set({
        currentStamps: remainderStamps,
        lifetimeStamps: card.lifetimeStamps + parsed.data.stamps,
        rewardsAvailable: card.rewardsAvailable + newlyUnlocked,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq8(loyaltyCards.id, card.id)).returning();
      await tx.update(customers).set({
        totalVisits: sql5`${customers.totalVisits} + 1`,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq8(customers.id, card.customerId));
      const [txRow] = await tx.insert(stampTransactions).values({
        referenceCode: generateCode("TXN", 8),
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
        suspiciousFlag
      }).returning();
      return {
        status: 200,
        updatedCard,
        transaction: txRow,
        newlyUnlocked,
        rewardTitle: program.rewardTitle,
        stampsRequired: program.stampsRequired,
        suspiciousFlag
      };
    });
    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    await createNotification({
      businessId: bizId,
      customerId: outcome.updatedCard.customerId,
      recipientRole: "customer",
      title: outcome.newlyUnlocked > 0 ? "Reward Unlocked" : "New Stamp Earned",
      message: outcome.newlyUnlocked > 0 ? `Congratulations! You unlocked ${outcome.rewardTitle}. Show your card to redeem.` : `You earned ${parsed.data.stamps} stamp(s). Progress: ${outcome.updatedCard.currentStamps}/${outcome.stampsRequired}.`,
      type: outcome.newlyUnlocked > 0 ? "reward_unlocked" : "stamp"
    });
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: outcome.suspiciousFlag ? "STAMP_ISSUED_FLAGGED" : "STAMP_ISSUED",
      entityType: "stamp_transaction",
      entityId: outcome.transaction.id,
      metadata: {
        stamps: parsed.data.stamps,
        newlyUnlocked: outcome.newlyUnlocked,
        referenceCode: outcome.transaction.referenceCode
      },
      ipAddress: getClientIp(req)
    });
    res.json({
      success: true,
      card: outcome.updatedCard,
      transaction: outcome.transaction,
      newlyUnlocked: outcome.newlyUnlocked,
      rewardTitle: outcome.rewardTitle
    });
  } catch (err) {
    console.error("Stamp transaction error:", err);
    res.status(500).json({ error: "Unable to record stamp transaction." });
  }
});
var redeemSchema = z5.object({
  qrToken: z5.string().trim().min(10).max(256),
  note: z5.string().trim().max(240).optional().default(""),
  idempotencyKey: z5.string().trim().min(8).max(128)
});
scannerRouter.post("/scanner/redeem", async (req, res) => {
  try {
    const parsed = redeemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid redemption request." });
      return;
    }
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canRedeemRewards) {
      res.status(403).json({ error: "You do not have permission to redeem rewards." });
      return;
    }
    const bizId = req.session.businessId;
    const tokenHash = hashToken(parsed.data.qrToken);
    const existing = await db.select().from(rewardRedemptions).where(eq8(rewardRedemptions.idempotencyKey, parsed.data.idempotencyKey)).limit(1);
    if (existing[0]) {
      res.status(409).json({
        error: "Duplicate redemption prevented. This reward was already processed."
      });
      return;
    }
    const outcome = await db.transaction(async (tx) => {
      const [tokenRow] = await tx.select().from(qrTokens).where(
        and4(
          eq8(qrTokens.tokenHash, tokenHash),
          eq8(qrTokens.businessId, bizId),
          eq8(qrTokens.isRevoked, false)
        )
      ).limit(1);
      if (!tokenRow || !tokenRow.cardId) {
        return { error: "Invalid or revoked QR token.", status: 403 };
      }
      const [card] = await tx.select().from(loyaltyCards).where(and4(eq8(loyaltyCards.id, tokenRow.cardId), eq8(loyaltyCards.businessId, bizId))).limit(1);
      if (!card || card.rewardsAvailable < 1) {
        return { error: "No available rewards to redeem on this card.", status: 400 };
      }
      const [program] = await tx.select().from(loyaltyPrograms).where(eq8(loyaltyPrograms.id, card.programId)).limit(1);
      const [updatedCard] = await tx.update(loyaltyCards).set({
        rewardsAvailable: sql5`${loyaltyCards.rewardsAvailable} - 1`,
        rewardsRedeemed: sql5`${loyaltyCards.rewardsRedeemed} + 1`,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(and4(eq8(loyaltyCards.id, card.id), sql5`${loyaltyCards.rewardsAvailable} >= 1`)).returning();
      if (!updatedCard) {
        return { error: "Reward balance changed. Please re-scan the card.", status: 409 };
      }
      const [redemption] = await tx.insert(rewardRedemptions).values({
        referenceCode: generateCode("RWD", 8),
        idempotencyKey: parsed.data.idempotencyKey,
        businessId: bizId,
        cardId: card.id,
        customerId: card.customerId,
        programId: card.programId,
        staffMemberId: perms.staffMemberId,
        redeemedByName: perms.displayName,
        rewardTitle: program?.rewardTitle ?? "Loyalty Reward",
        note: parsed.data.note
      }).returning();
      return { status: 200, updatedCard, redemption };
    });
    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    await createNotification({
      businessId: bizId,
      customerId: outcome.updatedCard.customerId,
      recipientRole: "customer",
      title: "Reward Redeemed",
      message: `Redeemed ${outcome.redemption.rewardTitle} (Ref: ${outcome.redemption.referenceCode}).`,
      type: "reward_redeemed"
    });
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "REWARD_REDEEMED",
      entityType: "reward_redemption",
      entityId: outcome.redemption.id,
      metadata: { referenceCode: outcome.redemption.referenceCode },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, card: outcome.updatedCard, redemption: outcome.redemption });
  } catch (err) {
    console.error("Reward redeem error:", err);
    res.status(500).json({ error: "Unable to redeem reward." });
  }
});
scannerRouter.post("/scanner/revoke-token", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const cardId = typeof req.body?.cardId === "string" ? req.body.cardId : "";
    if (!cardId) {
      res.status(400).json({ error: "cardId is required." });
      return;
    }
    const newToken = generateOpaqueToken(24);
    await db.transaction(async (tx) => {
      await tx.update(qrTokens).set({ isRevoked: true, revokedAt: /* @__PURE__ */ new Date() }).where(
        and4(
          eq8(qrTokens.cardId, cardId),
          eq8(qrTokens.businessId, bizId),
          eq8(qrTokens.isRevoked, false)
        )
      );
      await tx.insert(qrTokens).values({
        businessId: bizId,
        cardId,
        tokenType: "customer_card",
        tokenValue: newToken,
        tokenHash: hashToken(newToken)
      });
    });
    res.json({ success: true });
  } catch (err) {
    console.error("Revoke token error:", err);
    res.status(500).json({ error: "Failed to revoke QR token." });
  }
});
scannerRouter.get("/scanner/programs", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [bizRow] = await db.select({ maxStampsPerScan: businesses.maxStampsPerScan, name: businesses.name }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
    const programs = await db.select().from(loyaltyPrograms).where(and4(eq8(loyaltyPrograms.businessId, bizId), eq8(loyaltyPrograms.isActive, true))).orderBy(desc4(loyaltyPrograms.isDefault), desc4(loyaltyPrograms.createdAt));
    res.json({
      programs,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      businessName: bizRow?.name ?? ""
    });
  } catch (err) {
    console.error("Scanner programs error:", err);
    res.status(500).json({ error: "Failed to load loyalty programs." });
  }
});
scannerRouter.get("/scanner/customers", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const rows = await db.select({
      id: customers.id,
      customerCode: customers.customerCode,
      fullName: customers.fullName,
      phone: customers.phone,
      totalVisits: customers.totalVisits,
      createdAt: customers.createdAt,
      walletPinHash: customers.walletPinHash
    }).from(customers).where(
      q ? and4(
        eq8(customers.businessId, bizId),
        or4(
          ilike4(customers.fullName, `%${q}%`),
          ilike4(customers.phone, `%${q}%`),
          ilike4(customers.customerCode, `%${q}%`)
        )
      ) : eq8(customers.businessId, bizId)
    ).orderBy(desc4(customers.updatedAt)).limit(60);
    const custIds = rows.map((r) => r.id);
    const cards = custIds.length ? await db.select({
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
      cardBackground: loyaltyPrograms.cardBackground
    }).from(loyaltyCards).innerJoin(loyaltyPrograms, eq8(loyaltyCards.programId, loyaltyPrograms.id)).where(and4(eq8(loyaltyCards.businessId, bizId), inArray2(loyaltyCards.customerId, custIds))) : [];
    const cardIds = cards.map((c) => c.id);
    const tokens = cardIds.length ? await db.select({ cardId: qrTokens.cardId, tokenValue: qrTokens.tokenValue }).from(qrTokens).where(
      and4(
        inArray2(qrTokens.cardId, cardIds),
        eq8(qrTokens.tokenType, "customer_card"),
        eq8(qrTokens.isRevoked, false)
      )
    ).orderBy(desc4(qrTokens.createdAt)) : [];
    const tokMap = /* @__PURE__ */ new Map();
    for (const t of tokens) {
      if (t.cardId && !tokMap.has(t.cardId)) tokMap.set(t.cardId, t.tokenValue);
    }
    const cardsByCust = /* @__PURE__ */ new Map();
    for (const c of cards) {
      const list = cardsByCust.get(c.customerId) ?? [];
      list.push({ ...c, qrToken: tokMap.get(c.id) ?? "" });
      cardsByCust.set(c.customerId, list);
    }
    res.json({
      customers: rows.map(({ walletPinHash, ...safe }) => ({
        ...safe,
        hasWalletPin: Boolean(walletPinHash),
        cards: cardsByCust.get(safe.id) ?? []
      }))
    });
  } catch (err) {
    console.error("Scanner customers error:", err);
    res.status(500).json({ error: "Failed to load customers." });
  }
});
var issueCardSchema = z5.object({
  fullName: z5.string().trim().min(2, "Enter customer full name.").max(100),
  phone: z5.string().trim().min(8, "Enter valid mobile number.").max(20),
  programId: z5.string().uuid().optional(),
  securityPin: z5.string().trim().regex(/^\d{6}$/, "Security PIN must be exactly 6 digits.")
});
scannerRouter.post("/scanner/customers", async (req, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to issue customer stamp cards." });
      return;
    }
    const parsed = issueCardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Provide customer name, valid phone, and 6-digit security PIN."
      });
      return;
    }
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    const bizId = req.session.businessId;
    const [program] = await db.select().from(loyaltyPrograms).where(
      parsed.data.programId ? and4(eq8(loyaltyPrograms.id, parsed.data.programId), eq8(loyaltyPrograms.businessId, bizId)) : and4(eq8(loyaltyPrograms.businessId, bizId), eq8(loyaltyPrograms.isActive, true))
    ).orderBy(desc4(loyaltyPrograms.isDefault)).limit(1);
    if (!program) {
      res.status(400).json({ error: "No active loyalty card program found for this business." });
      return;
    }
    const pinHash = hashSecret(parsed.data.securityPin);
    const created = await db.transaction(async (tx) => {
      let [cust] = await tx.select().from(customers).where(and4(eq8(customers.businessId, bizId), eq8(customers.phone, phone))).limit(1);
      if (!cust) {
        [cust] = await tx.insert(customers).values({
          customerCode: generateCode("CST", 6),
          businessId: bizId,
          fullName: parsed.data.fullName,
          phone,
          walletPinHash: pinHash
        }).returning();
      } else {
        [cust] = await tx.update(customers).set({
          fullName: parsed.data.fullName,
          walletPinHash: pinHash,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq8(customers.id, cust.id)).returning();
      }
      let [card] = await tx.select().from(loyaltyCards).where(and4(eq8(loyaltyCards.customerId, cust.id), eq8(loyaltyCards.programId, program.id))).limit(1);
      let cardQrToken = "";
      if (!card) {
        const expiresAt = new Date(Date.now() + program.expiryDays * 24 * 60 * 60 * 1e3);
        [card] = await tx.insert(loyaltyCards).values({
          cardNumber: generateCode("CRD", 8),
          businessId: bizId,
          customerId: cust.id,
          programId: program.id,
          expiresAt
        }).returning();
        cardQrToken = generateOpaqueToken(24);
        await tx.insert(qrTokens).values({
          businessId: bizId,
          cardId: card.id,
          tokenType: "customer_card",
          tokenValue: cardQrToken,
          tokenHash: hashToken(cardQrToken),
          expiresAt
        });
      } else {
        const [activeTok] = await tx.select({ tokenValue: qrTokens.tokenValue }).from(qrTokens).where(
          and4(
            eq8(qrTokens.cardId, card.id),
            eq8(qrTokens.tokenType, "customer_card"),
            eq8(qrTokens.isRevoked, false)
          )
        ).orderBy(desc4(qrTokens.createdAt)).limit(1);
        if (activeTok) {
          cardQrToken = activeTok.tokenValue;
        } else {
          cardQrToken = generateOpaqueToken(24);
          await tx.insert(qrTokens).values({
            businessId: bizId,
            cardId: card.id,
            tokenType: "customer_card",
            tokenValue: cardQrToken,
            tokenHash: hashToken(cardQrToken),
            expiresAt: card.expiresAt
          });
        }
      }
      return { cust, card, qrToken: cardQrToken };
    });
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "CUSTOMER_CARD_ISSUED",
      entityType: "loyalty_card",
      entityId: created.card.id,
      metadata: { programId: program.id, customerCode: created.cust.customerCode },
      ipAddress: getClientIp(req)
    });
    const { walletPinHash: _pin, ...safeCust } = created.cust;
    res.status(201).json({
      customer: { ...safeCust, hasWalletPin: Boolean(_pin) },
      card: created.card,
      program,
      qrToken: created.qrToken
    });
  } catch (err) {
    console.error("Issue customer card error:", err);
    res.status(500).json({ error: "Unable to issue stamp card right now." });
  }
});
var updateCustomerPinSchema = z5.object({
  securityPin: z5.string().trim().regex(/^\d{6}$/, "Security PIN must be exactly 6 digits.")
});
scannerRouter.patch("/scanner/customers/:id/pin", async (req, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to update customer security PINs." });
      return;
    }
    const parsed = updateCustomerPinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Security PIN must be exactly 6 digits." });
      return;
    }
    const bizId = req.session.businessId;
    const [updated] = await db.update(customers).set({ walletPinHash: hashSecret(parsed.data.securityPin), updatedAt: /* @__PURE__ */ new Date() }).where(and4(eq8(customers.id, req.params.id), eq8(customers.businessId, bizId))).returning({
      id: customers.id,
      fullName: customers.fullName,
      customerCode: customers.customerCode
    });
    if (!updated) {
      res.status(404).json({ error: "Customer not found in this business." });
      return;
    }
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "CUSTOMER_PIN_UPDATED",
      entityType: "customer",
      entityId: updated.id,
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, customer: { ...updated, hasWalletPin: true } });
  } catch (err) {
    console.error("Update customer PIN error:", err);
    res.status(500).json({ error: "Unable to update customer security PIN." });
  }
});
scannerRouter.get("/scanner/cards/:cardId/stamps", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const [card] = await db.select().from(loyaltyCards).where(and4(eq8(loyaltyCards.id, req.params.cardId), eq8(loyaltyCards.businessId, bizId))).limit(1);
    if (!card) {
      res.status(404).json({ error: "Loyalty card not found." });
      return;
    }
    const [program] = await db.select().from(loyaltyPrograms).where(eq8(loyaltyPrograms.id, card.programId)).limit(1);
    const [bizRow] = await db.select({ maxStampsPerScan: businesses.maxStampsPerScan }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
    const stamps = await db.select({
      id: stampTransactions.id,
      cardId: stampTransactions.cardId,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      billReference: stampTransactions.billReference,
      note: stampTransactions.note,
      issuedByName: stampTransactions.issuedByName,
      createdAt: stampTransactions.createdAt
    }).from(stampTransactions).where(and4(eq8(stampTransactions.cardId, card.id), eq8(stampTransactions.businessId, bizId))).orderBy(desc4(stampTransactions.createdAt)).limit(50);
    const redemptions = await db.select({
      id: rewardRedemptions.id,
      referenceCode: rewardRedemptions.referenceCode,
      rewardTitle: rewardRedemptions.rewardTitle,
      redeemedByName: rewardRedemptions.redeemedByName,
      createdAt: rewardRedemptions.createdAt
    }).from(rewardRedemptions).where(and4(eq8(rewardRedemptions.cardId, card.id), eq8(rewardRedemptions.businessId, bizId))).orderBy(desc4(rewardRedemptions.createdAt)).limit(30);
    res.json({
      card,
      program,
      maxStampsPerScan: bizRow?.maxStampsPerScan ?? 5,
      stamps,
      redemptions
    });
  } catch (err) {
    console.error("Card stamps fetch error:", err);
    res.status(500).json({ error: "Unable to load stamp history." });
  }
});
var addCustomerStampSchema = z5.object({
  cardId: z5.string().uuid().optional(),
  stamps: z5.number().int().min(1).max(25).default(1),
  purchaseAmountInr: z5.number().int().min(0).max(1e7).default(0),
  billReference: z5.string().trim().max(80).optional().default(""),
  note: z5.string().trim().max(240).optional().default("")
});
scannerRouter.post("/scanner/customers/:id/stamps", async (req, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to add stamps." });
      return;
    }
    const parsed = addCustomerStampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid stamp details." });
      return;
    }
    const bizId = req.session.businessId;
    const outcome = await db.transaction(async (tx) => {
      const [bizRow] = await tx.select({ maxStampsPerScan: businesses.maxStampsPerScan }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
      const maxAllowed = bizRow?.maxStampsPerScan ?? 5;
      if (req.session.role === "staff" && parsed.data.stamps > maxAllowed) {
        return {
          error: `Maximum ${maxAllowed} stamp(s) allowed per entry (configured by Super Admin).`,
          status: 400
        };
      }
      const [card] = await tx.select().from(loyaltyCards).where(
        parsed.data.cardId ? and4(
          eq8(loyaltyCards.id, parsed.data.cardId),
          eq8(loyaltyCards.customerId, req.params.id),
          eq8(loyaltyCards.businessId, bizId)
        ) : and4(eq8(loyaltyCards.customerId, req.params.id), eq8(loyaltyCards.businessId, bizId))
      ).limit(1);
      if (!card) {
        return { error: "Loyalty card not found for this customer.", status: 404 };
      }
      const [txRow] = await tx.insert(stampTransactions).values({
        referenceCode: generateCode("TXN", 8),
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
        note: parsed.data.note
      }).returning();
      await tx.update(customers).set({
        totalVisits: sql5`${customers.totalVisits} + 1`,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq8(customers.id, card.customerId));
      const updatedCard = await recalculateCardStamps(tx, card.id);
      return { status: 201, card: updatedCard, transaction: txRow };
    });
    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "STAMP_ISSUED",
      entityType: "stamp_transaction",
      entityId: outcome.transaction.id,
      metadata: { stamps: parsed.data.stamps, referenceCode: outcome.transaction.referenceCode },
      ipAddress: getClientIp(req)
    });
    res.status(201).json({ success: true, card: outcome.card, transaction: outcome.transaction });
  } catch (err) {
    console.error("Add customer stamp error:", err);
    res.status(500).json({ error: "Unable to add stamp transaction." });
  }
});
var editStampSchema = z5.object({
  stampsDelta: z5.number().int().min(1).max(25).optional(),
  purchaseAmountInr: z5.number().int().min(0).max(1e7).optional(),
  billReference: z5.string().trim().max(80).optional(),
  note: z5.string().trim().max(240).optional()
});
scannerRouter.patch("/scanner/stamps/:txId", async (req, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to edit stamp details." });
      return;
    }
    const parsed = editStampSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid stamp edit values." });
      return;
    }
    const bizId = req.session.businessId;
    const outcome = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(stampTransactions).where(and4(eq8(stampTransactions.id, req.params.txId), eq8(stampTransactions.businessId, bizId))).limit(1);
      if (!existing) {
        return { error: "Stamp transaction not found.", status: 404 };
      }
      if (typeof parsed.data.stampsDelta === "number" && req.session.role === "staff") {
        const [bizRow] = await tx.select({ maxStampsPerScan: businesses.maxStampsPerScan }).from(businesses).where(eq8(businesses.id, bizId)).limit(1);
        const maxAllowed = bizRow?.maxStampsPerScan ?? 5;
        if (parsed.data.stampsDelta > maxAllowed) {
          return {
            error: `Staff can set up to ${maxAllowed} stamp(s) per transaction (configured by Super Admin).`,
            status: 400
          };
        }
      }
      const [updatedTx] = await tx.update(stampTransactions).set({
        ...typeof parsed.data.stampsDelta === "number" ? { stampsDelta: parsed.data.stampsDelta } : {},
        ...typeof parsed.data.purchaseAmountInr === "number" ? { purchaseAmountInr: parsed.data.purchaseAmountInr } : {},
        ...typeof parsed.data.billReference === "string" ? { billReference: parsed.data.billReference } : {},
        ...typeof parsed.data.note === "string" ? { note: parsed.data.note } : {}
      }).where(eq8(stampTransactions.id, existing.id)).returning();
      const updatedCard = await recalculateCardStamps(tx, existing.cardId);
      return { status: 200, transaction: updatedTx, card: updatedCard };
    });
    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "STAMP_UPDATED",
      entityType: "stamp_transaction",
      entityId: outcome.transaction.id,
      metadata: {
        stampsDelta: outcome.transaction.stampsDelta,
        referenceCode: outcome.transaction.referenceCode
      },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, transaction: outcome.transaction, card: outcome.card });
  } catch (err) {
    console.error("Edit stamp error:", err);
    res.status(500).json({ error: "Unable to update stamp entry." });
  }
});
scannerRouter.delete("/scanner/stamps/:txId", async (req, res) => {
  try {
    const perms = await getCallerPermissions(req);
    if (!perms || !perms.canIssueStamps) {
      res.status(403).json({ error: "You do not have permission to delete stamp details." });
      return;
    }
    const bizId = req.session.businessId;
    const outcome = await db.transaction(async (tx) => {
      const [deleted] = await tx.delete(stampTransactions).where(and4(eq8(stampTransactions.id, req.params.txId), eq8(stampTransactions.businessId, bizId))).returning();
      if (!deleted) {
        return { error: "Stamp transaction not found.", status: 404 };
      }
      await tx.update(customers).set({
        totalVisits: sql5`GREATEST(${customers.totalVisits} - 1, 0)`,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq8(customers.id, deleted.customerId));
      const updatedCard = await recalculateCardStamps(tx, deleted.cardId);
      return { status: 200, deleted, card: updatedCard };
    });
    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    await writeAuditLog({
      actorType: req.session.role === "staff" ? "staff" : "business_owner",
      actorId: perms.staffMemberId ?? req.session.profileId ?? "owner",
      actorName: perms.displayName,
      businessId: bizId,
      action: "STAMP_DELETED",
      entityType: "stamp_transaction",
      entityId: outcome.deleted.id,
      metadata: {
        referenceCode: outcome.deleted.referenceCode,
        stampsDelta: outcome.deleted.stampsDelta
      },
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, card: outcome.card });
  } catch (err) {
    console.error("Delete stamp error:", err);
    res.status(500).json({ error: "Unable to delete stamp entry." });
  }
});
scannerRouter.get("/scanner/recent", async (req, res) => {
  try {
    const bizId = req.session.businessId;
    const rows = await db.select({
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
      customerName: customers.fullName
    }).from(stampTransactions).innerJoin(customers, eq8(stampTransactions.customerId, customers.id)).where(eq8(stampTransactions.businessId, bizId)).orderBy(desc4(stampTransactions.createdAt)).limit(20);
    res.json({ recent: rows });
  } catch (err) {
    console.error("Scanner recent fetch error:", err);
    res.status(500).json({ error: "Failed to load recent scanner activity." });
  }
});

// src/server/routes/customer.ts
import { Router as Router6 } from "express";
import { and as and5, desc as desc5, eq as eq9, inArray as inArray3 } from "drizzle-orm";
var customerRouter = Router6();
customerRouter.get("/customer/businesses", async (_req, res) => {
  try {
    const bizRows = await db.select({
      id: businesses.id,
      businessCode: businesses.businessCode,
      name: businesses.name,
      category: businesses.category,
      city: businesses.city,
      address: businesses.address,
      logoUrl: businesses.logoUrl,
      businessQrToken: businesses.businessQrToken
    }).from(businesses).where(eq9(businesses.status, "active")).orderBy(desc5(businesses.createdAt)).limit(50);
    const programs = bizRows.length ? await db.select({
      id: loyaltyPrograms.id,
      businessId: loyaltyPrograms.businessId,
      name: loyaltyPrograms.name,
      stampsRequired: loyaltyPrograms.stampsRequired,
      rewardTitle: loyaltyPrograms.rewardTitle
    }).from(loyaltyPrograms).where(
      and5(
        inArray3(
          loyaltyPrograms.businessId,
          bizRows.map((b) => b.id)
        ),
        eq9(loyaltyPrograms.isActive, true)
      )
    ) : [];
    const progMap = /* @__PURE__ */ new Map();
    for (const p of programs) {
      if (!progMap.has(p.businessId)) progMap.set(p.businessId, p);
    }
    res.json({
      businesses: bizRows.map((b) => ({
        ...b,
        featuredProgram: progMap.get(b.id) ?? null
      }))
    });
  } catch (err) {
    console.error("Directory fetch error:", err);
    res.status(500).json({ error: "Failed to load participating businesses." });
  }
});
customerRouter.use("/customer", requireRole("customer"));
customerRouter.get("/customer/overview", async (req, res) => {
  try {
    const profileId = req.session.profileId;
    const [profile] = await db.select({
      id: profiles.id,
      fullName: profiles.fullName,
      phone: profiles.phone
    }).from(profiles).where(eq9(profiles.id, profileId)).limit(1);
    if (!profile || !profile.phone) {
      res.status(404).json({ error: "Customer profile not found." });
      return;
    }
    const customerRows = await db.select().from(customers).where(eq9(customers.phone, profile.phone));
    const customerIds = customerRows.map((c) => c.id);
    if (customerIds.length === 0) {
      res.json({
        profile,
        cards: [],
        stamps: [],
        redemptions: [],
        notifications: []
      });
      return;
    }
    const cardRows = await db.select({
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
      customerName: customers.fullName
    }).from(loyaltyCards).innerJoin(businesses, eq9(loyaltyCards.businessId, businesses.id)).innerJoin(loyaltyPrograms, eq9(loyaltyCards.programId, loyaltyPrograms.id)).innerJoin(customers, eq9(loyaltyCards.customerId, customers.id)).where(inArray3(loyaltyCards.customerId, customerIds)).orderBy(desc5(loyaltyCards.updatedAt));
    const cardIds = cardRows.map((c) => c.id);
    const activeTokens = cardIds.length ? await db.select({
      cardId: qrTokens.cardId,
      tokenValue: qrTokens.tokenValue
    }).from(qrTokens).where(
      and5(
        inArray3(qrTokens.cardId, cardIds),
        eq9(qrTokens.tokenType, "customer_card"),
        eq9(qrTokens.isRevoked, false)
      )
    ).orderBy(desc5(qrTokens.createdAt)) : [];
    const tokenByCard = /* @__PURE__ */ new Map();
    for (const t of activeTokens) {
      if (t.cardId && !tokenByCard.has(t.cardId)) tokenByCard.set(t.cardId, t.tokenValue);
    }
    const stamps = await db.select({
      id: stampTransactions.id,
      referenceCode: stampTransactions.referenceCode,
      stampsDelta: stampTransactions.stampsDelta,
      purchaseAmountInr: stampTransactions.purchaseAmountInr,
      createdAt: stampTransactions.createdAt,
      businessName: businesses.name
    }).from(stampTransactions).innerJoin(businesses, eq9(stampTransactions.businessId, businesses.id)).where(inArray3(stampTransactions.customerId, customerIds)).orderBy(desc5(stampTransactions.createdAt)).limit(40);
    const redemptions = await db.select({
      id: rewardRedemptions.id,
      referenceCode: rewardRedemptions.referenceCode,
      rewardTitle: rewardRedemptions.rewardTitle,
      createdAt: rewardRedemptions.createdAt,
      businessName: businesses.name
    }).from(rewardRedemptions).innerJoin(businesses, eq9(rewardRedemptions.businessId, businesses.id)).where(inArray3(rewardRedemptions.customerId, customerIds)).orderBy(desc5(rewardRedemptions.createdAt)).limit(40);
    const notifs = await db.select().from(notifications).where(inArray3(notifications.customerId, customerIds)).orderBy(desc5(notifications.createdAt)).limit(30);
    res.json({
      profile,
      cards: cardRows.map((c) => ({
        ...c,
        qrToken: tokenByCard.get(c.id) ?? ""
      })),
      stamps,
      redemptions,
      notifications: notifs
    });
  } catch (err) {
    console.error("Customer overview error:", err);
    res.status(500).json({ error: "Failed to load your loyalty cards." });
  }
});
customerRouter.post("/customer/cards/:cardId/rotate-qr", async (req, res) => {
  try {
    const profileId = req.session.profileId;
    const [profile] = await db.select({ phone: profiles.phone }).from(profiles).where(eq9(profiles.id, profileId)).limit(1);
    if (!profile?.phone) {
      res.status(401).json({ error: "Unauthorized." });
      return;
    }
    const custRows = await db.select({ id: customers.id }).from(customers).where(eq9(customers.phone, profile.phone));
    const custIds = new Set(custRows.map((c) => c.id));
    const [card] = await db.select().from(loyaltyCards).where(eq9(loyaltyCards.id, req.params.cardId)).limit(1);
    if (!card || !custIds.has(card.customerId)) {
      res.status(403).json({ error: "You do not have access to this loyalty card." });
      return;
    }
    const newToken = generateOpaqueToken(24);
    await db.transaction(async (tx) => {
      await tx.update(qrTokens).set({ isRevoked: true, revokedAt: /* @__PURE__ */ new Date() }).where(
        and5(
          eq9(qrTokens.cardId, card.id),
          eq9(qrTokens.tokenType, "customer_card"),
          eq9(qrTokens.isRevoked, false)
        )
      );
      await tx.insert(qrTokens).values({
        businessId: card.businessId,
        cardId: card.id,
        tokenType: "customer_card",
        tokenValue: newToken,
        tokenHash: hashToken(newToken),
        expiresAt: card.expiresAt
      });
    });
    res.json({ success: true, qrToken: newToken });
  } catch (err) {
    console.error("Customer rotate QR error:", err);
    res.status(500).json({ error: "Unable to refresh QR code." });
  }
});
customerRouter.post("/customer/notifications/read", async (req, res) => {
  try {
    const [profile] = await db.select({ phone: profiles.phone }).from(profiles).where(eq9(profiles.id, req.session.profileId)).limit(1);
    if (profile?.phone) {
      const custRows = await db.select({ id: customers.id }).from(customers).where(eq9(customers.phone, profile.phone));
      if (custRows.length) {
        await db.update(notifications).set({ isRead: true }).where(
          inArray3(
            notifications.customerId,
            custRows.map((c) => c.id)
          )
        );
      }
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Customer notifications read error:", err);
    res.status(500).json({ error: "Failed to mark notifications as read." });
  }
});

// src/server/routes/webhooks.ts
import crypto5 from "node:crypto";
import { Router as Router7 } from "express";
import { eq as eq10 } from "drizzle-orm";
var webhooksRouter = Router7();
webhooksRouter.post("/webhooks/razorpay", async (req, res) => {
  try {
    const webhookSecret = process.env["RAZORPAY_WEBHOOK_SECRET"];
    if (!webhookSecret) {
      res.status(503).json({ error: "Razorpay webhook secret not configured." });
      return;
    }
    const signature = req.headers["x-razorpay-signature"];
    const eventId = req.headers["x-razorpay-event-id"];
    if (typeof signature !== "string") {
      res.status(400).json({ error: "Missing webhook signature header." });
      return;
    }
    const rawBodyValue = req.rawBody;
    const rawBody = typeof rawBodyValue === "string" ? rawBodyValue : JSON.stringify(req.body);
    const expected = crypto5.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    const expectedBuf = Buffer.from(expected, "hex");
    const providedBuf = Buffer.from(signature, "hex");
    const valid = /^[0-9a-f]+$/i.test(signature) && expectedBuf.length === providedBuf.length && crypto5.timingSafeEqual(expectedBuf, providedBuf);
    if (!valid) {
      res.status(400).json({ error: "Invalid webhook signature." });
      return;
    }
    const evtIdStr = typeof eventId === "string" ? eventId : "";
    if (evtIdStr) {
      const dup = await db.select({ id: paymentTransactions.id }).from(paymentTransactions).where(eq10(paymentTransactions.webhookEventId, evtIdStr)).limit(1);
      if (dup[0]) {
        res.json({ received: true, duplicate: true });
        return;
      }
    }
    const eventType = req.body?.event;
    const entity = req.body?.payload?.payment?.entity;
    if (eventType === "payment.captured" && entity?.order_id) {
      await db.transaction(async (tx) => {
        const [payment] = await tx.select().from(paymentTransactions).where(eq10(paymentTransactions.razorpayOrderId, String(entity.order_id))).limit(1);
        if (!payment || payment.status === "paid") return;
        const [plan] = await tx.select().from(subscriptionPlans).where(eq10(subscriptionPlans.code, payment.planCode)).limit(1);
        const days = payment.billingCycle === "yearly" ? 365 : 30;
        const [sub] = await tx.insert(subscriptions).values({
          businessId: payment.businessId,
          planId: plan.id,
          billingCycle: payment.billingCycle,
          status: "active",
          amountInr: payment.amountInr,
          currentPeriodEnd: new Date(Date.now() + days * 24 * 60 * 60 * 1e3)
        }).returning();
        await tx.update(paymentTransactions).set({
          status: "paid",
          subscriptionId: sub.id,
          razorpayPaymentId: String(entity.id ?? ""),
          webhookEventId: evtIdStr || null,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq10(paymentTransactions.id, payment.id));
        await tx.update(businesses).set({ planCode: payment.planCode, updatedAt: /* @__PURE__ */ new Date() }).where(eq10(businesses.id, payment.businessId));
      });
      await writeAuditLog({
        actorType: "system",
        actorId: "razorpay-webhook",
        actorName: "Razorpay Webhook",
        action: "WEBHOOK_PAYMENT_CAPTURED",
        entityType: "payment_transaction",
        entityId: String(entity.order_id)
      });
    } else if (eventType === "payment.failed" && entity?.order_id) {
      await db.update(paymentTransactions).set({
        status: "failed",
        failureReason: String(entity.error_description ?? "Payment failed"),
        webhookEventId: evtIdStr || null,
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq10(paymentTransactions.razorpayOrderId, String(entity.order_id)));
    }
    res.json({ received: true });
  } catch (err) {
    console.error("Razorpay webhook error:", err);
    res.status(500).json({ error: "Webhook processing failed." });
  }
});

// src/server/app.ts
function createApiApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      }
    })
  );
  app2.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (isPrivateWalletPath(req.path)) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    next();
  });
  app2.use(seoRootRouter);
  app2.use("/api", publicRouter);
  app2.use("/api", seoRouter);
  app2.use("/api", adminRouter);
  app2.use("/api", businessRouter);
  app2.use("/api", scannerRouter);
  app2.use("/api", customerRouter);
  app2.use("/api", webhooksRouter);
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app2.use((err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const syntaxErr = err;
    if (syntaxErr?.type === "entity.parse.failed" || syntaxErr?.status === 400) {
      res.status(400).json({ error: "Invalid JSON request body." });
      return;
    }
    console.error(`Unhandled server error on ${req.method} ${req.originalUrl}:`, err);
    if (req.originalUrl.startsWith("/api")) {
      res.status(500).json({ error: "An unexpected server error occurred. Please try again." });
      return;
    }
    res.status(500).type("text/plain").send("Internal Server Error");
  });
  return app2;
}

// src/server/vercel-entry.ts
var app = createApiApp();
var vercel_entry_default = app;
export {
  vercel_entry_default as default
};
