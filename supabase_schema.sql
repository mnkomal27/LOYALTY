-- ============================================================================
-- MNPROJECTS LOYALTY — Complete Supabase (PostgreSQL) Schema
-- Paste this entire script into Supabase -> SQL Editor -> New Query -> Run.
-- Matches /src/db/schema.ts 1:1 (20 tables, indexes, constraints, RLS, seed).
-- Safe to re-run (uses IF NOT EXISTS and ON CONFLICT DO NOTHING).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. profiles — core identity without requiring email addresses
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid text UNIQUE,
  phone text UNIQUE,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'customer', -- 'super_admin' | 'business_owner' | 'staff' | 'customer'
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles (phone);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);

-- 2. subscription_plans
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE, -- 'starter' | 'growth' | 'pro'
  name text NOT NULL,
  description text NOT NULL,
  monthly_price_inr integer NOT NULL,
  yearly_price_inr integer NOT NULL,
  max_customers integer NOT NULL DEFAULT 500,
  max_programs integer NOT NULL DEFAULT 1,
  max_staff integer NOT NULL DEFAULT 1,
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. businesses
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_code text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  owner_profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  name text NOT NULL,
  owner_name text NOT NULL,
  phone text NOT NULL,
  category text NOT NULL,
  address text NOT NULL,
  city text NOT NULL DEFAULT '',
  logo_url text,
  brand_color text NOT NULL DEFAULT '#141417',
  card_theme text NOT NULL DEFAULT 'obsidian',
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'active' | 'suspended' | 'rejected'
  plan_code text NOT NULL DEFAULT 'starter',
  max_stamps_per_scan integer NOT NULL DEFAULT 5,
  login_password_hash text,
  business_qr_token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_businesses_status ON public.businesses (status);
CREATE INDEX IF NOT EXISTS idx_businesses_owner ON public.businesses (owner_profile_id);
CREATE INDEX IF NOT EXISTS idx_businesses_code ON public.businesses (business_code);

-- 4. business_members (owners & staff with individual hashed passwords/PINs)
CREATE TABLE IF NOT EXISTS public.business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  staff_name text NOT NULL,
  staff_code text NOT NULL,
  phone text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'staff', -- 'owner' | 'manager' | 'staff'
  pin_hash text NOT NULL,
  permissions jsonb NOT NULL DEFAULT '{"canIssueStamps":true,"canRedeemRewards":true,"canViewCustomers":true,"canManagePrograms":false}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_business_staff_code ON public.business_members (business_id, staff_code);
CREATE INDEX IF NOT EXISTS idx_business_members_business ON public.business_members (business_id);

-- 5. customers
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code text NOT NULL UNIQUE,
  profile_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text NOT NULL,
  wallet_pin_hash text,
  notes text NOT NULL DEFAULT '',
  total_visits integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_business_customer_phone ON public.customers (business_id, phone);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);
CREATE INDEX IF NOT EXISTS idx_customers_business ON public.customers (business_id);

-- 6. loyalty_programs
CREATE TABLE IF NOT EXISTS public.loyalty_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  stamps_required integer NOT NULL DEFAULT 9,
  reward_title text NOT NULL,
  reward_description text NOT NULL DEFAULT '',
  stamp_icon text NOT NULL DEFAULT 'star',
  card_background text NOT NULL DEFAULT 'obsidian',
  expiry_days integer NOT NULL DEFAULT 180,
  is_default boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loyalty_programs_business ON public.loyalty_programs (business_id);

-- 7. loyalty_cards
CREATE TABLE IF NOT EXISTS public.loyalty_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_number text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers (id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs (id) ON DELETE CASCADE,
  current_stamps integer NOT NULL DEFAULT 0,
  lifetime_stamps integer NOT NULL DEFAULT 0,
  rewards_available integer NOT NULL DEFAULT 0,
  rewards_redeemed integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active', -- 'active' | 'frozen' | 'expired'
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_program_card ON public.loyalty_cards (customer_id, program_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_cards_business ON public.loyalty_cards (business_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_cards_customer ON public.loyalty_cards (customer_id);

-- 8. qr_tokens
CREATE TABLE IF NOT EXISTS public.qr_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  card_id uuid REFERENCES public.loyalty_cards (id) ON DELETE CASCADE,
  token_type text NOT NULL, -- 'business_enroll' | 'customer_card'
  token_value text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  is_revoked boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  expires_at timestamptz,
  last_scanned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_qr_tokens_card ON public.qr_tokens (card_id);
CREATE INDEX IF NOT EXISTS idx_qr_tokens_business ON public.qr_tokens (business_id);

-- 9. stamp_transactions
CREATE TABLE IF NOT EXISTS public.stamp_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES public.loyalty_cards (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers (id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs (id) ON DELETE CASCADE,
  staff_member_id uuid REFERENCES public.business_members (id) ON DELETE SET NULL,
  issued_by_name text NOT NULL,
  stamps_delta integer NOT NULL DEFAULT 1,
  purchase_amount_inr integer NOT NULL DEFAULT 0,
  bill_reference text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  qr_token_id uuid REFERENCES public.qr_tokens (id) ON DELETE SET NULL,
  suspicious_flag boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stamp_tx_business_created ON public.stamp_transactions (business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stamp_tx_card ON public.stamp_transactions (card_id);
CREATE INDEX IF NOT EXISTS idx_stamp_tx_customer ON public.stamp_transactions (customer_id);

-- 10. reward_redemptions
CREATE TABLE IF NOT EXISTS public.reward_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES public.loyalty_cards (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers (id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs (id) ON DELETE CASCADE,
  staff_member_id uuid REFERENCES public.business_members (id) ON DELETE SET NULL,
  redeemed_by_name text NOT NULL,
  reward_title text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_redemptions_business_created ON public.reward_redemptions (business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_redemptions_customer ON public.reward_redemptions (customer_id);

-- 11. subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.subscription_plans (id) ON DELETE RESTRICT,
  billing_cycle text NOT NULL DEFAULT 'monthly', -- 'monthly' | 'yearly'
  status text NOT NULL DEFAULT 'trial', -- 'trial' | 'active' | 'past_due' | 'cancelled'
  amount_inr integer NOT NULL,
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL,
  cancelled_at timestamptz,
  razorpay_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_business ON public.subscriptions (business_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions (status);

-- 12. payment_transactions
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.subscriptions (id) ON DELETE SET NULL,
  plan_code text NOT NULL,
  billing_cycle text NOT NULL DEFAULT 'monthly',
  amount_inr integer NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  provider text NOT NULL DEFAULT 'razorpay',
  razorpay_order_id text UNIQUE,
  razorpay_payment_id text UNIQUE,
  razorpay_signature text,
  webhook_event_id text UNIQUE,
  status text NOT NULL DEFAULT 'created', -- 'created' | 'paid' | 'failed' | 'refunded'
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_business ON public.payment_transactions (business_id);

-- 13. admin_settings (single-row global config + salted Super Admin PIN hash)
CREATE TABLE IF NOT EXISTS public.admin_settings (
  id text PRIMARY KEY DEFAULT 'global',
  platform_name text NOT NULL DEFAULT 'MNPROJECTS LOYALTY',
  brand_name text NOT NULL DEFAULT 'MNPROJECTS',
  hero_headline text NOT NULL DEFAULT 'Turn every customer into a loyal customer.',
  hero_subtitle text NOT NULL DEFAULT 'Smart digital loyalty cards, QR rewards and customer management. Everything your business needs in one platform.',
  promo_banner_text text NOT NULL DEFAULT '',
  logo_url text,
  contact_phone text NOT NULL DEFAULT '+91 90000 00000',
  contact_address text NOT NULL DEFAULT 'Bengaluru, Karnataka, India',
  support_hours text NOT NULL DEFAULT 'Mon–Sat, 9:00 AM – 7:00 PM IST',
  default_max_stamps_per_scan integer NOT NULL DEFAULT 5,
  admin_display_name text NOT NULL DEFAULT 'KOMAL MN',
  admin_title text NOT NULL DEFAULT 'Founder & Super Admin',
  admin_bio text NOT NULL DEFAULT '',
  admin_photo_url text,
  admin_contact_note text NOT NULL DEFAULT '',
  admin_pin_hash text,
  admin_email text,
  admin_password_hash text,
  admin_recovery_hash text,
  pin_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.admin_settings ADD COLUMN IF NOT EXISTS admin_email text;
ALTER TABLE public.admin_settings ADD COLUMN IF NOT EXISTS admin_password_hash text;

-- 14. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_type text NOT NULL, -- 'super_admin' | 'business_owner' | 'staff' | 'customer' | 'system'
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  business_id uuid REFERENCES public.businesses (id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON public.audit_logs (business_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs (action);

-- 15. auth_sessions
CREATE TABLE IF NOT EXISTS public.auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  role text NOT NULL, -- 'super_admin' | 'business_owner' | 'staff' | 'customer'
  profile_id uuid REFERENCES public.profiles (id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.businesses (id) ON DELETE CASCADE,
  staff_member_id uuid REFERENCES public.business_members (id) ON DELETE CASCADE,
  display_name text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON public.auth_sessions (token_hash);

-- 16. otp_challenges
CREATE TABLE IF NOT EXISTS public.otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  purpose text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_otp_phone_purpose ON public.otp_challenges (phone, purpose);

-- 17. login_rate_limits
CREATE TABLE IF NOT EXISTS public.login_rate_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);

-- 18. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses (id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers (id) ON DELETE CASCADE,
  recipient_role text NOT NULL, -- 'customer' | 'business_owner' | 'super_admin'
  title text NOT NULL,
  message text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_customer ON public.notifications (customer_id);
CREATE INDEX IF NOT EXISTS idx_notifications_business ON public.notifications (business_id);

-- 19. promotional_offers
CREATE TABLE IF NOT EXISTS public.promotional_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  discount_percent integer NOT NULL,
  applies_to_plan text NOT NULL DEFAULT 'all',
  valid_until timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 20. contact_inquiries
CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text NOT NULL,
  business_name text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Cafe',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new', -- 'new' | 'reviewed'
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Security: Enable Row Level Security (RLS) on every table.
-- Public/publishable keys cannot directly read or modify app tables.
-- Your Express/Drizzle server connection (postgres role) retains full access.
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stamp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotional_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Default Seed Data (idempotent)
-- ============================================================================
INSERT INTO public.subscription_plans (
  code, name, description, monthly_price_inr, yearly_price_inr,
  max_customers, max_programs, max_staff, features, sort_order
)
VALUES
  (
    'starter',
    'Starter',
    'For independent cafés, bakeries, and local shops launching digital loyalty.',
    499,
    4990,
    500,
    1,
    2,
    '["Digital loyalty cards","Business & customer QR generation","Stamp collection & verification","Basic rewards & expiry dates","Customer management directory"]'::jsonb,
    1
  ),
  (
    'growth',
    'Growth',
    'For growing restaurants, salons, and multi-counter retail stores.',
    999,
    9990,
    2500,
    5,
    8,
    '["Everything in Starter","Individual staff accounts & PINs","Multiple loyalty programs","Full transaction & redemption history","Customer analytics & CSV exports"]'::jsonb,
    2
  ),
  (
    'pro',
    'Pro',
    'For high-volume brands and multi-branch businesses across India.',
    1999,
    19990,
    25000,
    25,
    50,
    '["Everything in Growth","Granular staff role permissions","Custom metallic loyalty card design","Advanced business & cohort reports","Priority onboarding support"]'::jsonb,
    3
  )
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.admin_settings (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

-- 21. seo_settings (global technical SEO & GA4 config)
CREATE TABLE IF NOT EXISTS public.seo_settings (
  id text PRIMARY KEY DEFAULT 'global',
  site_url text NOT NULL DEFAULT '',
  organization_name text NOT NULL DEFAULT 'MNPROJECTS',
  default_og_image text,
  google_site_verification text NOT NULL DEFAULT '',
  ga4_measurement_id text NOT NULL DEFAULT '',
  require_cookie_consent boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 22. seo_pages (per-page SEO metadata and indexing rules)
CREATE TABLE IF NOT EXISTS public.seo_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_key text NOT NULL UNIQUE,
  path text NOT NULL,
  label text NOT NULL,
  title text NOT NULL,
  meta_description text NOT NULL,
  keywords text NOT NULL DEFAULT '',
  canonical_url text NOT NULL DEFAULT '',
  og_image text,
  default_image_alt text NOT NULL DEFAULT '',
  is_indexable boolean NOT NULL DEFAULT false,
  is_system_private boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.seo_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seo_pages ENABLE ROW LEVEL SECURITY;

INSERT INTO public.seo_settings (id, organization_name, default_og_image, require_cookie_consent)
VALUES ('global', 'MNPROJECTS', '/assets/aistudio/logo_mn_0dae1ba5.jpeg', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.seo_pages (page_key, path, label, title, meta_description, keywords, canonical_url, og_image, default_image_alt, is_indexable, is_system_private)
VALUES
  ('home', '/', 'Home Page (Public)', 'MNPROJECTS LOYALTY — Digital Loyalty Cards & QR Rewards', 'Smart digital loyalty cards, QR stamp rewards, staff scanner, and customer management built for cafés, restaurants, salons, and retail stores in India.', 'digital loyalty cards, QR rewards India, stamp card app, cafe loyalty program, customer retention SaaS, MNPROJECTS LOYALTY', '', '/assets/aistudio/logo_mn_0dae1ba5.jpeg', 'MNPROJECTS LOYALTY metallic digital stamp cards, QR rewards workflow, and customer wallet', true, false),
  ('business', '/#/business', 'Business Owner Portal (Private)', 'Business Portal — MNPROJECTS LOYALTY', 'Private business owner dashboard for managing loyalty programs, customers, staff access, QR codes, and reports.', '', '', NULL, 'Business Owner Dashboard', false, true),
  ('staff', '/#/staff', 'Staff QR Scanner (Private)', 'Staff QR Scanner — MNPROJECTS LOYALTY', 'Private counter scanner for issuing digital loyalty cards, awarding stamps, and redeeming customer rewards.', '', '', NULL, 'Staff QR Scanner', false, true),
  ('admin', '/#/admin', 'Super Admin Control Panel (Private)', 'Super Admin — MNPROJECTS LOYALTY', 'Private platform administration portal for MNPROJECTS LOYALTY.', '', '', NULL, 'Super Admin Portal', false, true),
  ('wallet', '/wallet', 'Customer QR Wallet (Private)', 'My Loyalty Wallet — MNPROJECTS LOYALTY', 'PIN-protected personal digital loyalty wallet showing only your stamps and unlocked rewards.', '', '', NULL, 'Personal Digital Loyalty Wallet', false, true)
ON CONFLICT (page_key) DO NOTHING;

