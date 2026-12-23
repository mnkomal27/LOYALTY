export type PortalView =
  | 'landing'
  | 'admin'
  | 'business'
  | 'business-register'
  | 'staff'
  | 'customer'
  | 'enroll'
  | 'wallet';

export interface PlatformConfig {
  platformName: string;
  brandName: string;
  heroHeadline: string;
  heroSubtitle: string;
  promoBannerText: string;
  logoUrl: string | null;
  contactPhone: string;
  contactAddress: string;
  supportHours: string;
  walletBaseUrl?: string;
  defaultMaxStampsPerScan?: number;
  adminDisplayName?: string;
  adminTitle?: string;
  adminBio?: string;
  adminPhotoUrl?: string | null;
  adminContactNote?: string;
}

export interface SubscriptionPlan {
  id: string;
  code: 'starter' | 'growth' | 'pro' | string;
  name: string;
  description: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  maxCustomers: number;
  maxPrograms: number;
  maxStaff: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface PromoOffer {
  id: string;
  code: string;
  title: string;
  discountPercent: number;
  appliesToPlan: string;
  validUntil: string | null;
  isActive?: boolean;
}

export interface BusinessRecord {
  id: string;
  businessCode: string;
  slug: string;
  name: string;
  ownerName: string;
  phone: string;
  category: string;
  address: string;
  city: string;
  logoUrl: string | null;
  cardTheme: string;
  status: string;
  planCode: string;
  maxStampsPerScan?: number;
  hasLoginPassword?: boolean;
  businessQrToken: string;
  customerCount?: number;
  stampCount?: number;
  createdAt: string;
}

export interface PublicSearchBusiness {
  id: string;
  businessCode: string;
  name: string;
  category: string;
  city: string;
  address: string;
  logoUrl: string | null;
  cardTheme: string;
  businessQrToken: string;
  rewardTitle: string;
  stampsRequired: number;
}

export interface LoyaltyProgram {
  id: string;
  businessId: string;
  name: string;
  description: string;
  stampsRequired: number;
  rewardTitle: string;
  rewardDescription: string;
  stampIcon: string;
  cardBackground: string;
  expiryDays: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface LoyaltyCardView {
  id: string;
  cardNumber: string;
  businessId: string;
  customerId: string;
  programId: string;
  currentStamps: number;
  lifetimeStamps: number;
  rewardsAvailable: number;
  rewardsRedeemed: number;
  expiresAt: string | null;
  status: string;
  businessName: string;
  businessCategory: string;
  businessLogo: string | null;
  businessCity: string;
  programName: string;
  stampsRequired: number;
  rewardTitle: string;
  rewardDescription: string;
  stampIcon: string;
  cardBackground: string;
  customerCode: string;
  customerName: string;
  qrToken: string;
}

export interface StampTxItem {
  id: string;
  cardId: string;
  referenceCode: string;
  stampsDelta: number;
  purchaseAmountInr: number;
  billReference: string;
  note: string;
  issuedByName: string;
  createdAt: string;
  customerName?: string;
}

export interface StaffMember {
  id: string;
  staffName: string;
  staffCode: string;
  phone: string;
  role: string;
  permissions: {
    canIssueStamps: boolean;
    canRedeemRewards: boolean;
    canViewCustomers: boolean;
    canManagePrograms: boolean;
  };
  isActive: boolean;
  lastActiveAt: string | null;
}

export interface AuditLogItem {
  id: string;
  actorType: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface SeoSettings {
  id?: string;
  siteUrl: string;
  organizationName: string;
  defaultOgImage: string | null;
  googleSiteVerification: string;
  ga4MeasurementId: string;
  requireCookieConsent: boolean;
  updatedAt?: string;
}

export interface SeoPageConfig {
  id?: string;
  pageKey: string;
  path: string;
  label: string;
  title: string;
  metaDescription: string;
  keywords: string;
  canonicalUrl: string;
  ogImage: string | null;
  defaultImageAlt: string;
  isIndexable: boolean;
  isSystemPrivate: boolean;
  updatedAt?: string;
}

export interface PublicSeoPayload {
  settings: SeoSettings;
  pages: SeoPageConfig[];
}

