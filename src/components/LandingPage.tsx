import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  MapPin,
  Menu,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  UserCheck,
  X,
} from 'lucide-react';
import { LoyaltyCardScene } from './three/LoyaltyCardScene';
import { DigitalLoyaltyCard } from './DigitalLoyaltyCard';
import { AnimatedBackdrop } from './ui/AnimatedBackdrop';
import { QrCodeDisplay } from './QrCodeDisplay';
import { QrCameraScanner } from './QrCameraScanner';
import { apiRequest } from '../lib/api';
import { haptics } from '../lib/haptics';
import { buildJoinWalletUrl } from '../lib/walletUrl';
import { FieldError, ScrollReveal, SpringSheet } from './ui/MotionPrimitives';
import { ErrorBoundary } from './ui/ErrorBoundary';
import type {
  PlatformConfig,
  PortalView,
  PromoOffer,
  PublicSearchBusiness,
  SubscriptionPlan,
} from '../types';

interface LandingPageProps {
  config: PlatformConfig | null;
  plans: SubscriptionPlan[];
  offers: PromoOffer[];
  seoHomeAlt?: string;
  initialPlanInterest?: string;
  scrollTarget?: string | null;
  onScrollTargetHandled?: () => void;
  onNavigate: (view: PortalView, opts?: { plan?: string; section?: string }) => void;
}

const CARD_FINISHES = [
  {
    id: 'emerald',
    label: 'Emerald Gold',
    business: 'Roast & Grain Café',
    category: 'Specialty Café',
    program: 'Artisan Coffee Club',
    reward: 'Free Signature Latte',
    stamps: 7,
    required: 9,
    icon: 'coffee',
    swatch: 'from-emerald-500 to-amber-300',
  },
  {
    id: 'sapphire',
    label: 'Sapphire Cyan',
    business: 'Aura Hair Studio',
    category: 'Salon & Grooming',
    program: 'Studio Member Pass',
    reward: 'Free Express Styling',
    stamps: 5,
    required: 8,
    icon: 'scissors',
    swatch: 'from-blue-500 to-cyan-300',
  },
  {
    id: 'rosegold',
    label: 'Rose Gold',
    business: 'Velvet Crumb Bakery',
    category: 'Artisan Bakery',
    program: 'Pastry Rewards',
    reward: 'Complimentary Box of 4',
    stamps: 6,
    required: 6,
    icon: 'crown',
    swatch: 'from-rose-400 to-amber-200',
  },
  {
    id: 'amber',
    label: 'Amber Reserve',
    business: 'Spice Loom Bistro',
    category: 'Fine Casual Dining',
    program: 'Chef Table Stamps',
    reward: '₹500 Dining Credit',
    stamps: 4,
    required: 8,
    icon: 'gem',
    swatch: 'from-amber-500 to-yellow-200',
  },
  {
    id: 'obsidian',
    label: 'Midnight Slate',
    business: 'Metro Fresh Mart',
    category: 'Supermarket',
    program: 'Fresh Basket Pass',
    reward: '₹250 Off Next Bill',
    stamps: 8,
    required: 10,
    icon: 'bag',
    swatch: 'from-slate-600 to-sky-400',
  },
  {
    id: 'silver',
    label: 'Brushed Silver',
    business: 'Atelier Nine Boutique',
    category: 'Retail Apparel',
    program: 'Privilege Member',
    reward: '15% Off New Drop',
    stamps: 3,
    required: 6,
    icon: 'star',
    swatch: 'from-slate-200 to-slate-400',
  },
];

const SOLUTIONS = [
  {
    title: 'Cafés, Restaurants & Bakeries',
    subtitle: 'Replace paper punch cards with instant counter QR scans',
    outcome:
      'Buy 9 coffees, get the 10th free. Track repeat visit frequency and peak hours without slowing checkout.',
    image: '/src/assets/images/solution_cafe_color_1798006384632.jpg',
    categories: 'Specialty Cafés · Bakeries · QSR',
    accent: 'text-emerald-300',
  },
  {
    title: 'Salons & Grooming Studios',
    subtitle: 'Turn first-time bookings into scheduled monthly regulars',
    outcome:
      'Issue visit stamps after each haircut, facial, or spa session and unlock complimentary add-on services.',
    image: '/src/assets/images/solution_salon_color_1798006385129.jpg',
    categories: 'Hair Salons · Spas · Clinics',
    accent: 'text-sky-300',
  },
  {
    title: 'Supermarkets & Retail Boutiques',
    subtitle: 'Give every local store a digital membership pass',
    outcome:
      'Customers carry your card inside their mobile browser with zero app downloads or lost plastic cards.',
    image: '/src/assets/images/solution_retail_color_1798006386415.jpg',
    categories: 'Supermarkets · Apparel · Pharmacies',
    accent: 'text-amber-300',
  },
];

const DETAILED_STEPS = [
  {
    number: '01',
    title: 'Submit an Enquiry — Admin Registers Your Store',
    summary:
      'There is no noisy self-registration clutter. Send your business details through our enquiry form, and the MNPROJECTS Admin registers your store inside our platform.',
    detail:
      'Our team configures your unique Business ID, assigns your owner login, selects your card finish, sets stamp rules, and activates your subscription plan.',
    image: null as string | null,
    icon: UserCheck,
    accent: 'emerald',
  },
  {
    number: '02',
    title: 'Place Your Branded QR Standee at Checkout',
    summary:
      'Once registered, download your ready-to-print store QR code straight from the Business Owner dashboard and place it on counters, menus, or billing desks.',
    detail:
      'Every store gets a tamper-resistant cryptographic enrollment QR linked exclusively to your loyalty program and branches.',
    image: '/src/assets/images/step_counter_qr_standee_1798005425788.jpg',
    icon: QrCode,
    accent: 'sky',
  },
  {
    number: '03',
    title: 'Customers Scan With Any Phone Camera',
    summary:
      'No app store downloads, no heavy forms, and no email address needed. Shoppers simply point their camera at your counter QR standee.',
    detail:
      'First-time visitors enter just their name and Indian mobile number once; returning shoppers reopen their exact stamp card instantly.',
    image: '/src/assets/images/step_phone_wallet_scan_1798005427036.jpg',
    icon: Smartphone,
    accent: 'amber',
  },
  {
    number: '04',
    title: 'Separate Customer Wallet Opens Directly via QR',
    summary:
      'Scanning the generated QR launches a dedicated, standalone mobile wallet website outside this main platform — focused purely on the customer’s loyalty card.',
    detail:
      'Every customer receives a unique personal wallet QR and URL so scanning it again opens their exact card, live stamps, and history immediately.',
    image: '/src/assets/images/step_mobile_card_stamps_1798005427223.jpg',
    icon: ExternalLink,
    accent: 'emerald',
  },
  {
    number: '05',
    title: 'Staff Scan & Verify With PIN-Gated Control',
    summary:
      'During checkout, customers flip their card to show the live QR token. Staff scan it from their PIN-protected scanner portal to issue stamps in one second.',
    detail:
      'Idempotency checks block accidental double-stamping, and every single action is recorded in PostgreSQL audit logs under the staff member’s ID.',
    image: null as string | null,
    icon: ShieldCheck,
    accent: 'sky',
  },
  {
    number: '06',
    title: 'Rewards Unlock & Redeem Automatically',
    summary:
      'As stamps fill up, the card triggers smooth progress animations and a metallic reward-ready shimmer when unlocked.',
    detail:
      'Staff redeem the complimentary item or discount with a single scan — automatically incrementing redeemed totals in your analytics dashboard.',
    image: '/src/assets/images/step_reward_unlock_cafe_1798005430213.jpg',
    icon: Gift,
    accent: 'amber',
  },
];

export function LandingPage({
  config,
  plans,
  offers,
  seoHomeAlt,
  initialPlanInterest = 'starter',
  scrollTarget,
  onScrollTargetHandled,
  onNavigate,
}: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedFinishId, setSelectedFinishId] = useState<string>('emerald');
  const [showcaseImgFailed, setShowcaseImgFailed] = useState(false);
  const [adminPhotoFailed, setAdminPhotoFailed] = useState(false);

  // Customer store search (3+ chars live search)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicSearchBusiness[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [selectedStore, setSelectedStore] = useState<PublicSearchBusiness | null>(null);
  const [storeModalTab, setStoreModalTab] = useState<'qr' | 'scan'>('qr');
  const [copiedStoreLink, setCopiedStoreLink] = useState(false);
  const [scannedWalletUrl, setScannedWalletUrl] = useState<string | null>(null);
  const [quickScanOpen, setQuickScanOpen] = useState(false);
  const [quickScanUrl, setQuickScanUrl] = useState<string | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactBiz, setContactBiz] = useState('');
  const [contactCategory, setContactCategory] = useState('Cafe');
  const [contactPlan, setContactPlan] = useState(initialPlanInterest || 'growth');
  const [contactMessage, setContactMessage] = useState('');
  const [contactState, setContactState] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [contactError, setContactError] = useState('');
  const [contactFieldErrors, setContactFieldErrors] = useState<{
    name?: string;
    phone?: string;
    message?: string;
  }>({});

  useEffect(() => {
    setAdminPhotoFailed(false);
  }, [config?.adminPhotoUrl]);

  useEffect(() => {
    if (scrollTarget) {
      const id = window.setTimeout(() => {
        document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth' });
        onScrollTargetHandled?.();
      }, 60);
      return () => clearTimeout(id);
    }
  }, [scrollTarget, onScrollTargetHandled]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError('');
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setSearchError('');
    const timer = window.setTimeout(() => {
      apiRequest<{ businesses: PublicSearchBusiness[] }>(
        `/api/public/search?q=${encodeURIComponent(trimmed)}`,
      )
        .then((res) => {
          if (!cancelled) {
            setSearchResults(res.businesses || []);
            setSearchDropdownOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchError('Could not load stores right now.');
            setSearchResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const openStoreModal = (store: PublicSearchBusiness) => {
    haptics.tap();
    setSelectedStore(store);
    setStoreModalTab('qr');
    setScannedWalletUrl(null);
    setCopiedStoreLink(false);
    setSearchDropdownOpen(false);
  };

  const handleCopyStoreLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      haptics.success();
      setCopiedStoreLink(true);
      window.setTimeout(() => setCopiedStoreLink(false), 2000);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  const handleCustomerQrScanned = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    haptics.success();
    // Accept full http(s) URL to our wallet/join routes or bare opaque token
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.pathname.includes('/join/') || parsed.pathname.includes('/wallet/')) {
          setScannedWalletUrl(trimmed);
          return;
        }
      } catch {
        // fall through
      }
    }
    if (selectedStore) {
      setScannedWalletUrl(buildJoinWalletUrl(trimmed, config?.walletBaseUrl));
    }
  };

  const handleQuickCustomerScan = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    haptics.success();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.pathname.includes('/join/') || parsed.pathname.includes('/wallet/')) {
          setQuickScanUrl(trimmed);
          return;
        }
      } catch {
        // fall through
      }
    }
    setQuickScanUrl(buildJoinWalletUrl(trimmed, config?.walletBaseUrl));
  };

  const adminName = config?.adminDisplayName?.trim() || 'KOMAL MN';
  const adminTitle = config?.adminTitle?.trim() || 'Founder & Super Admin';
  const adminInitials = adminName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'KM';

  const brandName = config?.brandName || 'MNPROJECTS';
  const headline = config?.heroHeadline || 'Turn every customer into a loyal customer.';
  const subtitle =
    config?.heroSubtitle ||
    'Smart digital loyalty cards, QR-launched customer wallets, and admin-managed onboarding. Everything your business needs in one vibrant platform.';

  const activeFinish =
    CARD_FINISHES.find((f) => f.id === selectedFinishId) ?? CARD_FINISHES[0];

  const scrollTo = (id: string) => {
    haptics.tap();
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const enquireForPlan = (planCode: string) => {
    haptics.tap();
    setContactPlan(planCode);
    setContactState('idle');
    scrollTo('enquiry');
  };

  const validateContact = () => {
    const errs: { name?: string; phone?: string; message?: string } = {};
    if (contactName.trim().length < 2) {
      errs.name = 'Please enter your full name (at least 2 characters).';
    }
    const digits = contactPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      errs.phone = 'Enter a valid 10-digit Indian mobile number so our admin team can reach you.';
    }
    if (contactMessage.trim().length < 10) {
      errs.message = 'Share a brief note (at least 10 characters) about your store, city, or outlets.';
    }
    setContactFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    if (!validateContact()) {
      haptics.warning();
      return;
    }
    setContactState('submitting');
    try {
      const planLabel =
        plans.find((p) => p.code === contactPlan)?.name || contactPlan.toUpperCase();
      const enrichedMessage = `[Plan Interest: ${planLabel}] ${contactMessage.trim()}`;

      await apiRequest('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          phone: contactPhone.trim(),
          businessName: contactBiz.trim(),
          category: contactCategory,
          message: enrichedMessage,
        }),
      });
      haptics.success();
      setContactState('sent');
      setContactName('');
      setContactPhone('');
      setContactBiz('');
      setContactMessage('');
      setContactFieldErrors({});
    } catch (err) {
      haptics.error();
      setContactState('error');
      setContactError(
        err instanceof Error ? err.message : 'Unable to send enquiry. Please try again.',
      );
    }
  };

  return (
    <div className="relative min-h-screen text-slate-50">
      <AnimatedBackdrop variant="default" />

      {/* Optional admin-managed promo banner */}
      {config?.promoBannerText && (
        <div className="border-b border-emerald-400/20 bg-gradient-to-r from-emerald-950/70 via-[#0C1322]/90 to-sky-950/70 px-4 py-2 text-center text-xs text-emerald-100 backdrop-blur-md">
          {config.promoBannerText}
        </div>
      )}

      {/* Top Bar Contract: [Brand wordmark] — [nav links] — [1 primary CTA] */}
      <header className="sticky top-0 z-40 border-b border-slate-300/12 bg-[#070B14]/82 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-5 py-4 lg:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-[0.04em] text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/assets/aistudio/logo_mn_0dae1ba5.jpeg"
              alt={`${brandName} logo`}
              className="h-9 w-9 rounded-lg border border-sky-400/30 bg-black object-contain p-0.5 shadow-[0_0_16px_rgba(56,189,248,0.28)]"
            />
            {brandName}
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => scrollTo('features')}
              className="transition-colors hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollTo('how-it-works')}
              className="transition-colors hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollTo('solutions')}
              className="transition-colors hover:text-emerald-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Solutions
            </button>
            <button
              type="button"
              onClick={() => scrollTo('enquiry')}
              className="transition-colors hover:text-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Enquiry
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => scrollTo('enquiry')}
              className="animated-cta btn-press hidden sm:inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Send Enquiry
            </button>
            <button
              type="button"
              aria-label="Toggle menu"
              onClick={() => {
                haptics.tap();
                setMobileMenuOpen((o) => !o);
              }}
              className="btn-press inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 md:hidden cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <Menu className="h-5 w-5" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        {/* Mobile menu drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/10 bg-[#0A101E]/95 px-5 py-5 backdrop-blur-xl md:hidden animate-fade-up">
            <div className="flex flex-col gap-3 text-sm text-slate-200">
              <button type="button" onClick={() => scrollTo('features')} className="py-1.5 text-left">
                Features
              </button>
              <button type="button" onClick={() => scrollTo('how-it-works')} className="py-1.5 text-left">
                How It Works
              </button>
              <button type="button" onClick={() => scrollTo('solutions')} className="py-1.5 text-left">
                Solutions
              </button>
              <button type="button" onClick={() => scrollTo('enquiry')} className="py-1.5 text-left">
                Enquiry
              </button>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => scrollTo('enquiry')}
                  className="animated-cta col-span-2 rounded-lg px-3 py-2.5 text-xs font-bold text-slate-950"
                >
                  Send Business Enquiry
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('business')}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-medium text-white"
                >
                  Business Login
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('staff')}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-medium text-white"
                >
                  Staff Scanner
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="col-span-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-200"
                >
                  Super Admin
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Top Customer Store Search Bar — type 3+ letters to find cafés, restaurants, salons & stores */}
      <div className="relative z-30 border-b border-slate-300/12 bg-[#070B14]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-col items-stretch justify-center gap-2 px-5 py-3 sm:flex-row sm:items-center sm:gap-3 lg:px-8">
          <div className="flex w-full items-center gap-2.5">
            <div ref={searchContainerRef} className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                strokeWidth={1.75}
              />
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                value={searchQuery}
                onFocus={() => {
                  if (searchQuery.trim().length >= 3) setSearchDropdownOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchDropdownOpen(true);
                }}
                placeholder="Search café, restaurant, salon (3+ letters)..."
                aria-label="Search registered stores"
                className="w-full rounded-xl border border-slate-300/18 bg-[#0C1322]/90 py-2.5 pl-10 pr-9 text-xs text-white placeholder:text-slate-400 transition-colors focus:border-emerald-400/70 focus:outline-none sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchDropdownOpen(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {searchDropdownOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-slate-300/20 bg-[#0B1220]/98 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] backdrop-blur-md animate-spring-pop">
                {searchQuery.trim().length < 3 ? (
                  <p className="px-4 py-3.5 text-xs text-slate-400">
                    Type at least <strong className="text-emerald-300">3 letters</strong> of the café, restaurant, or shop name to search.
                  </p>
                ) : searchLoading ? (
                  <div className="space-y-2 p-4">
                    <div className="skeleton-shimmer h-10 rounded-lg" />
                    <div className="skeleton-shimmer h-10 rounded-lg" />
                  </div>
                ) : searchError ? (
                  <p className="px-4 py-3.5 text-xs text-rose-300">{searchError}</p>
                ) : searchResults.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-slate-400">
                    No active stores matched &ldquo;{searchQuery.trim()}&rdquo;. Ask the store if they are on {brandName}.
                  </p>
                ) : (
                  <ul className="divide-y divide-white/8 max-h-80 overflow-y-auto">
                    {searchResults.map((store) => (
                      <li key={store.id}>
                        <button
                          type="button"
                          onClick={() => openStoreModal(store)}
                          className="flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-emerald-500/10 cursor-pointer"
                        >
                          {store.logoUrl ? (
                            <img
                              src={store.logoUrl}
                              alt={store.name}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 rounded-xl border border-white/15 object-cover shrink-0 bg-slate-900"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/20 to-sky-500/20 font-display text-sm font-bold text-emerald-200 shrink-0">
                              {store.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-display text-sm font-semibold text-white">
                              {store.name}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-400">
                              <span>{store.category}</span>
                              {store.city && (
                                <>
                                  <span>·</span>
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{store.city}</span>
                                </>
                              )}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-[11px] font-medium text-emerald-300">
                              {store.stampsRequired} stamps
                            </p>
                            <p className="text-[10px] text-slate-400">Open QR →</p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            </div>

            <button
              type="button"
              onClick={() => {
                haptics.tap();
                setQuickScanUrl(null);
                setQuickScanOpen(true);
              }}
              className="animated-cta btn-press inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <Camera className="h-4 w-4" strokeWidth={2} />
              <span>Scan QR</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hero Section with Atmospheric 3D Photo Layer & Interactive 3D Metallic Card */}
      <section className="relative overflow-hidden border-b border-slate-300/12">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <img
            src="/src/assets/images/bg_3d_glass_waves_1798006043135.jpg"
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-[0.38]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/70 via-[#070B14]/62 to-[#070B14]/94" />
          <div className="animate-float-3d absolute right-[4%] top-[14%] hidden h-40 w-40 rounded-3xl border border-emerald-300/20 bg-gradient-to-br from-emerald-400/12 via-sky-400/6 to-transparent backdrop-blur-md lg:block" />
          <div
            className="animate-float-3d absolute bottom-[12%] left-[4%] hidden h-28 w-28 rounded-2xl border border-amber-300/18 bg-gradient-to-br from-amber-300/12 via-transparent to-sky-400/8 backdrop-blur-md lg:block"
            style={{ animationDelay: '-4s' }}
          />
        </div>

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-5 py-14 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-20">
          <div className="lg:col-span-6 animate-fade-up">
            <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.06em] text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
              MNPROJECTS LOYALTY · Built for Indian businesses
            </p>
            <h1
              className="mt-5 font-display font-bold tracking-[-0.03em] text-white"
              style={{
                fontSize: 'clamp(2.35rem, 4.3vw, 3.9rem)',
                lineHeight: 1.07,
                textWrap: 'balance',
              }}
            >
              {headline.includes('loyal customer') ? (
                <>
                  {headline.split('loyal customer')[0]}
                  <span className="animated-accent-text">loyal customer</span>
                  {headline.split('loyal customer')[1]}
                </>
              ) : (
                headline
              )}
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              {subtitle}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollTo('enquiry')}
                className="animated-cta btn-press inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-bold text-slate-950 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Send Enquiry
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => scrollTo('how-it-works')}
                className="btn-press rounded-lg border border-sky-300/30 bg-sky-500/10 px-5 py-3 text-sm font-medium text-sky-100 backdrop-blur-md transition-colors hover:bg-sky-500/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                How It Works
              </button>
            </div>

            {/* Direct team portal links */}
            <div className="mt-10 border-t border-slate-300/12 pt-6 text-xs">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-slate-400">
                <span>Team Portals:</span>
                <button
                  type="button"
                  onClick={() => onNavigate('business')}
                  className="font-medium text-emerald-200 transition-colors hover:text-white cursor-pointer"
                >
                  Business Login
                </button>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('staff')}
                  className="font-medium text-sky-200 transition-colors hover:text-white cursor-pointer"
                >
                  Staff QR Scanner
                </button>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="font-medium text-amber-200 transition-colors hover:text-white cursor-pointer"
                >
                  Super Admin
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <ErrorBoundary
              fallback={
                <div className="mx-auto max-w-md py-6">
                  <DigitalLoyaltyCard
                    businessName={brandName}
                    customerName="Member Preview"
                    programName="Signature Loyalty Pass"
                    currentStamps={8}
                    stampsRequired={9}
                    rewardTitle="Buy 9, get the 10th free"
                    customerCode="CST-849201"
                    cardTheme="emerald"
                  />
                </div>
              }
            >
              <LoyaltyCardScene />
            </ErrorBoundary>
          </div>
        </div>
      </section>

      {/* Detailed How It Works + Card Showcase & Interactive Finish Gallery */}
      <section id="how-it-works" className="relative overflow-hidden border-b border-slate-300/12 py-20 lg:py-28">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <img
            src="/src/assets/images/bg_ambient_cafe_1798006041767.jpg"
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-[0.20]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/92 via-[#070B14]/84 to-[#070B14]/95" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 lg:px-8">
          <ScrollReveal>
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-[0.06em] text-sky-300">
                How It Works &amp; Card Gallery
              </p>
              <h2
                className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                From admin-managed setup to a standalone QR customer wallet in six clear steps
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                Every business is personally onboarded by MNPROJECTS Admin so your branding, stamp
                rules, staff permissions, and counter QR codes launch cleanly from day one.
              </p>
            </div>
          </ScrollReveal>

          {/* How It Works Visual Poster */}
          <ScrollReveal delayMs={40}>
            <div className="mt-12 overflow-hidden rounded-3xl border border-slate-300/18 bg-[#070B14] shadow-[0_36px_100px_-32px_rgba(56,189,248,0.28)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-emerald-950/50 via-[#0B1221] to-amber-950/40 px-6 py-4 sm:px-8">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                    MNPROJECTS Loyalty · Quick Poster
                  </p>
                  <h3 className="mt-0.5 font-display text-lg font-bold text-white sm:text-xl">
                    How It Works — 4 Simple Steps
                  </h3>
                </div>
                <span className="text-xs font-medium text-slate-300">
                  PIN-Protected Private QR Wallet
                </span>
              </div>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#070B14]">
                <img
                  src="/src/assets/images/how_it_works_visual_1798008046128.jpg"
                  alt={seoHomeAlt || 'Four-step visual poster showing issuing a PIN-protected loyalty card, opening a private QR wallet, scanning stamps at the counter, and unlocking rewards'}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 border-t border-white/10 bg-[#0A101E]/95 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/8 p-4">
                  <p className="font-mono text-xs font-bold text-emerald-300">01 · ISSUE</p>
                  <p className="mt-1 font-display text-sm font-bold text-white">Issue Card &amp; 6-Digit PIN</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Owner or staff creates the customer’s digital stamp card and sets a private 6-digit PIN.
                  </p>
                </div>
                <div className="rounded-xl border border-sky-400/20 bg-sky-500/8 p-4">
                  <p className="font-mono text-xs font-bold text-sky-300">02 · UNLOCK</p>
                  <p className="mt-1 font-display text-sm font-bold text-white">Open Private QR Wallet</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Customer scans the QR and enters their PIN so only they can view their own stamps.
                  </p>
                </div>
                <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/8 p-4">
                  <p className="font-mono text-xs font-bold text-cyan-300">03 · SCAN</p>
                  <p className="mt-1 font-display text-sm font-bold text-white">Scan &amp; Collect Stamps</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Staff scans the customer’s pass at checkout to add, edit, or manage stamps instantly.
                  </p>
                </div>
                <div className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-4">
                  <p className="font-mono text-xs font-bold text-amber-300">04 · REWARD</p>
                  <p className="mt-1 font-display text-sm font-bold text-white">Unlock &amp; Redeem Rewards</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Once the card is full, customers unlock their reward and redeem it right at the counter.
                  </p>
                </div>
              </div>
            </div>
          </ScrollReveal>

          {/* Full-width Metallic Card Collection Showcase Photo */}
          <ScrollReveal delayMs={60}>
            <div className="mt-12 overflow-hidden rounded-3xl border border-slate-300/15 bg-[#0C1322]/75 shadow-[0_32px_90px_-30px_rgba(16,185,129,0.22)] backdrop-blur-xl">
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-900 to-blue-950">
                {!showcaseImgFailed ? (
                  <img
                    src="/src/assets/images/card_showcase_collection_1798005426154.jpg"
                    alt="Collection of metallic emerald, sapphire, and rose-gold digital loyalty cards with embedded QR plates"
                    loading="lazy"
                    decoding="async"
                    onError={() => setShowcaseImgFailed(true)}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-10 text-center">
                    <CreditCard className="h-14 w-14 text-emerald-300/60" strokeWidth={1.5} />
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/88 via-[#070B14]/15 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                  <p className="font-display text-lg font-bold text-white sm:text-2xl">
                    Designer metallic loyalty cards — zero plastic waste
                  </p>
                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-200 sm:text-sm">
                    Pick from Emerald Gold, Sapphire Cyan, Rose Gold, Amber Reserve, Midnight
                    Slate, or Brushed Silver finishes. Every card flips to a revocable live QR pass.
                  </p>
                </div>
              </div>
            </div>
          </ScrollReveal>

          {/* Interactive Live Card Finish Preview */}
          <ScrollReveal delayMs={100}>
            <div className="mt-10 grid grid-cols-1 items-center gap-8 rounded-3xl border border-slate-300/15 bg-[#0C1322]/75 p-6 backdrop-blur-xl sm:p-8 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-5">
                <div>
                  <p className="text-xs font-semibold text-amber-300">Interactive Preview</p>
                  <h3 className="mt-2 font-display text-2xl font-bold text-white">
                    Try the exact digital card your customers carry
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    Hover to inspect the metallic reflection glare, flip the card to test the live
                    QR pass, and click any finish below to see how your store’s brand looks in a
                    customer’s mobile browser.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {CARD_FINISHES.map((finish) => {
                    const active = finish.id === activeFinish.id;
                    return (
                      <button
                        key={finish.id}
                        type="button"
                        onClick={() => {
                          haptics.tap();
                          setSelectedFinishId(finish.id);
                        }}
                        className={`btn-press flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'border-emerald-300/70 bg-emerald-500/15 text-white shadow-[0_0_24px_-8px_rgba(16,185,129,0.7)]'
                            : 'border-white/10 bg-[#080F1D]/70 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className={`h-4 w-4 rounded-full bg-gradient-to-br ${finish.swatch} shrink-0 border border-white/40`}
                        />
                        <span className="truncate">{finish.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mx-auto w-full max-w-md lg:col-span-6">
                <DigitalLoyaltyCard
                  businessName={activeFinish.business}
                  businessCategory={activeFinish.category}
                  customerName="Ananya Verma"
                  customerCode="MNP-4821"
                  programName={activeFinish.program}
                  rewardTitle={activeFinish.reward}
                  currentStamps={activeFinish.stamps}
                  stampsRequired={activeFinish.required}
                  rewardsAvailable={activeFinish.stamps >= activeFinish.required ? 1 : 0}
                  stampIcon={activeFinish.icon}
                  cardTheme={activeFinish.id}
                  qrToken={`DEMO-PASS-${activeFinish.id.toUpperCase()}-MNPROJECTS`}
                  allowFlip
                />
              </div>
            </div>
          </ScrollReveal>

          {/* Detailed 6-Step Illustrated Walkthrough */}
          <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {DETAILED_STEPS.map((step, idx) => {
              const Icon = step.icon;
              const accentText =
                step.accent === 'emerald'
                  ? 'text-emerald-300'
                  : step.accent === 'sky'
                    ? 'text-sky-300'
                    : 'text-amber-300';
              const accentBorder =
                step.accent === 'emerald'
                  ? 'border-emerald-400/30 bg-emerald-500/12'
                  : step.accent === 'sky'
                    ? 'border-sky-400/30 bg-sky-500/12'
                    : 'border-amber-400/30 bg-amber-500/12';

              return (
                <ScrollReveal key={step.number} delayMs={idx * 55}>
                  <article className="card-lift flex h-full flex-col overflow-hidden rounded-2xl border border-slate-300/15 bg-[#0C1322]/78 backdrop-blur-xl">
                    {step.image ? (
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-slate-900 to-[#070B14]">
                        <img
                          src={step.image}
                          alt={step.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                          referrerPolicy="no-referrer"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C1322] via-transparent to-transparent"
                        />
                      </div>
                    ) : (
                      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-gradient-to-br from-[#0E192D] via-[#0B1524] to-[#09121F] p-6 text-center">
                        <div
                          className={`flex h-16 w-16 items-center justify-center rounded-2xl border ${accentBorder} ${accentText} shadow-lg`}
                        >
                          <Icon className="h-8 w-8" strokeWidth={1.6} />
                        </div>
                        <p className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-slate-400">
                          Step {step.number} · {step.number === '01' ? 'Admin Control' : 'Counter Security'}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-center justify-between">
                        <span className={`font-mono text-xs font-bold ${accentText}`}>
                          STEP {step.number}
                        </span>
                        <Icon className={`h-4 w-4 ${accentText}`} strokeWidth={1.75} />
                      </div>
                      <h3 className="mt-3 font-display text-lg font-bold text-white">
                        {step.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
                        {step.summary}
                      </p>
                      <p className="mt-3 border-t border-white/8 pt-3 text-xs leading-relaxed text-slate-400">
                        {step.detail}
                      </p>
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Core Capabilities — Colorful Luminous Bento */}
      <section id="features" className="border-b border-slate-300/12 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-5 lg:px-8">
          <ScrollReveal>
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.06em] text-emerald-300">
                Platform Architecture
              </p>
              <h2
                className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                Everything required to run digital loyalty across counters and branches
              </h2>
            </div>
          </ScrollReveal>

          <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-3">
            <ScrollReveal className="md:col-span-2" delayMs={40}>
              <div className="card-lift h-full rounded-2xl border border-emerald-400/20 bg-[#0C1322]/78 p-7 backdrop-blur-xl">
                <p className="font-mono text-xs font-semibold text-emerald-300">
                  01. Admin-Managed Multi-Tenant SaaS
                </p>
                <h3 className="mt-3 font-display text-xl font-bold text-white">
                  Dedicated onboarding with isolated business portals
                </h3>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
                  MNPROJECTS Admin registers every approved business, ensuring clean multi-tenant
                  isolation in PostgreSQL. Owners get a dedicated dashboard for cards, staff PINs,
                  customer analytics, and CSV reports.
                </p>
                <div className="mt-6 grid grid-cols-1 gap-4 border-t border-white/10 pt-5 sm:grid-cols-3 text-xs">
                  <div>
                    <p className="font-semibold text-emerald-200">Super Admin Control</p>
                    <p className="mt-1 text-slate-400">
                      6-digit PIN security, business registration &amp; live revenue analytics.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-sky-200">Business Dashboard</p>
                    <p className="mt-1 text-slate-400">
                      Custom card finishes, staff PIN control, customer QR links &amp; exports.
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-amber-200">Separate Customer Site</p>
                    <p className="mt-1 text-slate-400">
                      Opens instantly from a QR scan on its own clean mobile wallet interface.
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={100}>
              <div className="card-lift h-full rounded-2xl border border-sky-400/20 bg-[#0C1322]/78 p-7 backdrop-blur-xl">
                <p className="font-mono text-xs font-semibold text-sky-300">
                  02. Direct QR Wallet Links
                </p>
                <h3 className="mt-3 font-display text-xl font-bold text-white">
                  Tamper-resistant opaque tokens
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Every QR encodes a high-entropy revocable token — never personal phone numbers.
                  Scanning opens the exact wallet directly with instant server validation.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal delayMs={140}>
              <div className="card-lift h-full rounded-2xl border border-amber-400/20 bg-[#0C1322]/78 p-7 backdrop-blur-xl">
                <p className="font-mono text-xs font-semibold text-amber-300">
                  03. Staff Permissions
                </p>
                <h3 className="mt-3 font-display text-xl font-bold text-white">
                  PIN-gated counter control
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Assign individual staff IDs and PINs, toggle stamp issuance or reward redemption
                  rights, disable accounts instantly, and audit every transaction by employee.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal className="md:col-span-2" delayMs={180}>
              <div className="card-lift h-full rounded-2xl border border-slate-300/18 bg-[#0C1322]/78 p-7 backdrop-blur-xl">
                <p className="font-mono text-xs font-semibold text-cyan-300">
                  04. PIN-Protected Customer Privacy
                </p>
                <h3 className="mt-3 font-display text-xl font-bold text-white">
                  Staff-issued stamp cards with personal 6-digit security PINs
                </h3>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
                  Every customer card is issued directly by your staff or owner with a private
                  6-digit PIN so customers only ever view their own stamps, rewards, and visit
                  history.
                </p>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Business Solutions Showcase */}
      <section id="solutions" className="relative overflow-hidden border-b border-slate-300/12 py-20 lg:py-28">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <img
            src="/src/assets/images/bg_ambient_boutique_1798006045309.jpg"
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-[0.18]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/94 via-[#070B14]/86 to-[#070B14]/95" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 lg:px-8">
          <ScrollReveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-[0.06em] text-amber-300">
                  Business Solutions
                </p>
                <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Designed for high-frequency retail counters across India
                </h2>
              </div>
              <button
                type="button"
                onClick={() => scrollTo('enquiry')}
                className="btn-press inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300 underline-offset-4 transition-colors hover:text-emerald-200 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enquire for your category
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </ScrollReveal>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {SOLUTIONS.map((sol, idx) => (
              <ScrollReveal key={sol.title} delayMs={idx * 75}>
                <article className="card-lift group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-300/15 bg-[#0C1322]/78 backdrop-blur-xl">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                    <img
                      src={sol.image}
                      alt={sol.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      referrerPolicy="no-referrer"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0C1322]/85 via-transparent to-transparent"
                    />
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <p className={`text-xs font-medium ${sol.accent}`}>{sol.categories}</p>
                    <h3 className="mt-2 font-display text-lg font-bold text-white">{sol.title}</h3>
                    <p className="mt-1.5 text-sm font-medium text-slate-200">{sol.subtitle}</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-400">{sol.outcome}</p>
                  </div>
                </article>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Dedicated Business Enquiry Section (Admin-Managed Registration) */}
      <section id="enquiry" className="border-b border-slate-300/12 py-20 lg:py-28">
        <ScrollReveal>
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-5 lg:grid-cols-12 lg:px-8">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold tracking-[0.06em] text-amber-300">
                Business Onboarding Enquiry
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Every business is registered directly by our admin team
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Share your store details below. Our MNPROJECTS Admin team reviews your enquiry,
                creates your isolated business account, configures your branded digital card and
                QR standee, and sends you your login credentials.
              </p>

              <ul className="mt-7 space-y-3 text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" strokeWidth={1.75} />
                  <span>Full multi-tenant store setup with custom card theme &amp; reward rules</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" strokeWidth={1.75} />
                  <span>Print-ready counter QR code opening your external Customer Wallet site</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" strokeWidth={1.75} />
                  <span>Owner dashboard access plus PIN-protected staff scanner onboarding</span>
                </li>
              </ul>

              <div className="mt-8 space-y-4 border-t border-white/10 pt-6 text-sm">
                <div>
                  <p className="text-xs text-slate-400">Phone</p>
                  <p className="mt-0.5 font-mono text-white">
                    {config?.contactPhone || '+91 90000 00000'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Office</p>
                  <p className="mt-0.5 text-slate-200">
                    {config?.contactAddress || 'Bengaluru, Karnataka, India'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Hours</p>
                  <p className="mt-0.5 text-slate-200">
                    {config?.supportHours || 'Mon–Sat, 9:00 AM – 7:00 PM IST'}
                  </p>
                </div>
              </div>
            </div>

            <form
              noValidate
              onSubmit={handleContactSubmit}
              className="rounded-3xl border border-slate-300/18 bg-[#0C1322]/85 p-7 shadow-2xl backdrop-blur-xl sm:p-8 lg:col-span-7"
            >
              <div className="mb-6 border-b border-white/10 pb-4">
                <h3 className="font-display text-lg font-bold text-white">
                  Request Business Activation
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  We respond quickly on your mobile number to activate your MNPROJECTS LOYALTY
                  account.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Owner / Contact Name
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => {
                      setContactName(e.target.value);
                      if (contactFieldErrors.name) {
                        setContactFieldErrors((f) => ({ ...f, name: undefined }));
                      }
                    }}
                    placeholder="Rohan Mehta"
                    className={`w-full rounded-xl border bg-[#080F1D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition-colors focus:outline-none ${
                      contactFieldErrors.name
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/15 focus:border-emerald-400'
                    }`}
                  />
                  <FieldError message={contactFieldErrors.name} />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={contactPhone}
                    onChange={(e) => {
                      setContactPhone(e.target.value);
                      if (contactFieldErrors.phone) {
                        setContactFieldErrors((f) => ({ ...f, phone: undefined }));
                      }
                    }}
                    placeholder="98765 43210"
                    className={`w-full rounded-xl border bg-[#080F1D] px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-slate-500 transition-colors focus:outline-none ${
                      contactFieldErrors.phone
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/15 focus:border-emerald-400'
                    }`}
                  />
                  <FieldError message={contactFieldErrors.phone} />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Business Name
                  </label>
                  <input
                    type="text"
                    value={contactBiz}
                    onChange={(e) => setContactBiz(e.target.value)}
                    placeholder="Roast & Grain Café"
                    className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition-colors focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Business Category
                  </label>
                  <select
                    value={contactCategory}
                    onChange={(e) => setContactCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-sm text-white transition-colors focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="Cafe">Café</option>
                    <option value="Restaurant">Restaurant</option>
                    <option value="Bakery">Bakery</option>
                    <option value="Salon">Salon &amp; Spa</option>
                    <option value="Supermarket">Supermarket</option>
                    <option value="Retail">Retail Shop</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Preferred Plan
                  </label>
                  <select
                    value={contactPlan}
                    onChange={(e) => setContactPlan(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-sm text-white transition-colors focus:border-emerald-400 focus:outline-none"
                  >
                    {plans.length > 0 ? (
                      plans.map((p) => (
                        <option key={p.id} value={p.code}>
                          {p.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="starter">Starter</option>
                        <option value="growth">Growth</option>
                        <option value="pro">Pro</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  City, Outlets &amp; Requirements
                </label>
                <textarea
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => {
                    setContactMessage(e.target.value);
                    if (contactFieldErrors.message) {
                      setContactFieldErrors((f) => ({ ...f, message: undefined }));
                    }
                  }}
                  placeholder="Tell us your city, number of outlets/counters, and the reward offer you want to launch..."
                  className={`w-full rounded-xl border bg-[#080F1D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition-colors focus:outline-none ${
                    contactFieldErrors.message
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-white/15 focus:border-emerald-400'
                  }`}
                />
                <FieldError message={contactFieldErrors.message} />
              </div>

              {contactState === 'error' && <FieldError message={contactError} />}
              {contactState === 'sent' && (
                <p className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-xs font-medium text-emerald-100 animate-fade-up">
                  <Check className="h-4 w-4 shrink-0 text-emerald-300" strokeWidth={2} />
                  Enquiry received! Our MNPROJECTS Admin team will review and contact you shortly to
                  register your business.
                </p>
              )}

              <button
                type="submit"
                disabled={contactState === 'submitting'}
                className="animated-cta btn-press mt-6 inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-slate-950 disabled:opacity-50 cursor-pointer"
              >
                {contactState === 'submitting' ? 'Submitting Enquiry...' : 'Submit Business Enquiry'}
                <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </button>
            </form>
          </div>
        </ScrollReveal>
      </section>

      {/* Footer with compact Super Admin profile card */}
      <footer className="bg-[#060911]/92 py-12 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl space-y-8 px-5 lg:px-8">
          {/* Compact Super Admin Card */}
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-300/14 bg-[#0C1322]/78 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-center gap-3.5 min-w-0">
              {config?.adminPhotoUrl && !adminPhotoFailed ? (
                <img
                  src={config.adminPhotoUrl}
                  alt={adminName}
                  onError={() => setAdminPhotoFailed(true)}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-full border border-emerald-300/40 object-cover shrink-0 bg-slate-900"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-300/35 bg-gradient-to-br from-emerald-500/25 via-sky-500/20 to-amber-400/20 font-display text-sm font-bold text-white shrink-0">
                  {adminInitials}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-display text-sm font-bold tracking-wide text-white">
                  {adminName}
                </p>
                <p className="text-[11px] font-medium text-emerald-300">{adminTitle}</p>
                {config?.adminBio && (
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-300">
                    {config.adminBio}
                  </p>
                )}
              </div>
            </div>
            {config?.adminContactNote && (
              <p className="text-xs text-slate-400 sm:text-right shrink-0">
                {config.adminContactNote}
              </p>
            )}
          </div>

          <div className="flex flex-col justify-between gap-6 border-t border-white/8 pt-7 sm:flex-row sm:items-end">
            <div>
              <p className="flex items-center gap-2.5 font-display text-lg font-bold tracking-[0.04em] text-white">
                <img
                  src="/assets/aistudio/logo_mn_0dae1ba5.jpeg"
                  alt={`${brandName} logo`}
                  className="h-10 w-10 rounded-lg border border-sky-400/30 bg-black object-contain p-0.5 shadow-[0_0_16px_rgba(56,189,248,0.24)]"
                />
                {brandName}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Smart Loyalty. Smarter Business. · © {new Date().getFullYear()} {brandName}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300">
              <button
                type="button"
                onClick={() => scrollTo('enquiry')}
                className="hover:text-emerald-300 cursor-pointer"
              >
                Send Enquiry
              </button>
              <button
                type="button"
                onClick={() => onNavigate('business')}
                className="hover:text-emerald-300 cursor-pointer"
              >
                Business Login
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="hover:text-sky-300 cursor-pointer"
              >
                Staff Scanner
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="hover:text-amber-300 cursor-pointer"
              >
                Super Admin
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Customer Search Result Modal — QR Code + Camera Scanner + Clear Steps */}
      <SpringSheet
        open={Boolean(selectedStore)}
        onClose={() => setSelectedStore(null)}
        variant="modal"
        maxWidth="max-w-lg"
        title={selectedStore?.name}
        subtitle={
          selectedStore
            ? `${selectedStore.category}${selectedStore.city ? ` · ${selectedStore.city}` : ''} · ${selectedStore.rewardTitle} (${selectedStore.stampsRequired} stamps)`
            : undefined
        }
      >
        {selectedStore && (() => {
          const joinUrl = buildJoinWalletUrl(selectedStore.businessQrToken, config?.walletBaseUrl);
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#080F1D] p-1">
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    setStoreModalTab('qr');
                  }}
                  className={`btn-press flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    storeModalTab === 'qr'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Store QR &amp; Wallet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    setStoreModalTab('scan');
                    setScannedWalletUrl(null);
                  }}
                  className={`btn-press flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    storeModalTab === 'scan'
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Scan QR with Camera
                </button>
              </div>

              {storeModalTab === 'qr' ? (
                <div className="space-y-5">
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-400/20 bg-[#080F1D]/85 p-5">
                    <QrCodeDisplay
                      value={joinUrl}
                      size={180}
                      downloadName={`${selectedStore.businessCode.toLowerCase()}-wallet-qr.png`}
                      lightSurface
                    />
                    <p className="text-center text-xs text-slate-300">
                      Scan this QR with your phone camera or tap below to launch your standalone digital loyalty wallet.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2.5">
                      <a
                        href={joinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="animated-cta btn-press inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-slate-950"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Digital Wallet
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyStoreLink(joinUrl)}
                        className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-white/15 cursor-pointer"
                      >
                        {copiedStoreLink ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedStoreLink ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0C1322]/70 p-4 text-xs text-slate-300">
                    <p className="font-semibold text-white">Next steps after opening</p>
                    <p>
                      <span className="font-mono font-bold text-emerald-300">1.</span> Enter your name &amp; mobile number once to create your card (returning users reopen existing stamps immediately).
                    </p>
                    <p>
                      <span className="font-mono font-bold text-sky-300">2.</span> Flip your digital loyalty card at {selectedStore.name}&apos;s checkout counter to reveal your personal QR pass.
                    </p>
                    <p>
                      <span className="font-mono font-bold text-amber-300">3.</span> Staff scan your QR to add stamps up to the store limit and unlock {selectedStore.rewardTitle}.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-slate-300">
                    Point your camera at {selectedStore.name}&apos;s counter QR standee or your personal wallet QR code.
                  </p>
                  <QrCameraScanner onScan={handleCustomerQrScanned} />
                  {scannedWalletUrl && (
                    <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-4 text-center space-y-3 animate-fade-up">
                      <p className="text-xs font-semibold text-emerald-200">
                        QR recognized! Ready to open your standalone loyalty wallet.
                      </p>
                      <a
                        href={scannedWalletUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="animated-cta btn-press inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold text-slate-950"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Launch My Digital Wallet
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </SpringSheet>

      {/* Upper-bar Quick Customer QR Scanner Modal */}
      <SpringSheet
        open={quickScanOpen}
        onClose={() => {
          setQuickScanOpen(false);
          setQuickScanUrl(null);
        }}
        variant="modal"
        maxWidth="max-w-md"
        title="Scan Store or Wallet QR"
        subtitle="Point your camera at any MNPROJECTS counter standee or personal loyalty card QR."
      >
        <div className="space-y-4">
          <QrCameraScanner onScan={handleQuickCustomerScan} />
          {quickScanUrl && (
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-4 text-center space-y-3 animate-fade-up">
              <p className="text-xs font-semibold text-emerald-200">
                QR recognized! Tap below to open your standalone loyalty wallet.
              </p>
              <a
                href={quickScanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="animated-cta btn-press inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold text-slate-950"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Launch My Digital Wallet
              </a>
            </div>
          )}
        </div>
      </SpringSheet>
    </div>
  );
}
