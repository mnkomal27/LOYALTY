import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Gift,
  History,
  Layers,
  Lock,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Store,
  Unlock,
} from 'lucide-react';
import { AnimatedBackdrop } from '../ui/AnimatedBackdrop';
import { DigitalLoyaltyCard } from '../DigitalLoyaltyCard';
import { QrCodeDisplay } from '../QrCodeDisplay';
import {
  AnimatedNumber,
  CardSkeleton,
  EmptyState,
  FieldError,
  Skeleton,
  SpringSheet,
  ToastHost,
  type ToastNotice,
} from '../ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { haptics } from '../../lib/haptics';
import { buildDirectCardWalletUrl } from '../../lib/walletUrl';
import type { LoyaltyCardView } from '../../types';

interface StandaloneWalletSiteProps {
  mode: 'join' | 'wallet';
  token: string;
  walletBaseUrl?: string;
}

interface PublicBusinessInfo {
  id: string;
  businessCode: string;
  name: string;
  category: string;
  address: string;
  city: string;
  logoUrl: string | null;
  cardTheme: string;
  status: string;
}

interface PublicProgram {
  id: string;
  name: string;
  description: string;
  stampsRequired: number;
  rewardTitle: string;
  rewardDescription: string;
  stampIcon: string;
  cardBackground: string;
  expiryDays: number;
}

interface LockedCardMeta {
  cardNumber: string;
  businessName: string;
  businessCategory: string;
  businessLogo: string | null;
  businessCity: string;
  businessAddress: string;
  programName: string;
  cardBackground: string;
  qrToken: string;
}

interface DirectWalletCard extends LoyaltyCardView {
  businessAddress?: string;
  businessStatus?: string;
  businessQrToken?: string;
}

interface StampRow {
  id: string;
  referenceCode: string;
  stampsDelta: number;
  purchaseAmountInr: number;
  createdAt: string;
}

interface RedemptionRow {
  id: string;
  referenceCode: string;
  rewardTitle: string;
  createdAt: string;
}

export function StandaloneWalletSite({
  mode: initialMode,
  token: initialToken,
  walletBaseUrl,
}: StandaloneWalletSiteProps) {
  const [mode, setMode] = useState<'join' | 'wallet'>(initialMode);
  const [activeToken, setActiveToken] = useState(initialToken);

  useEffect(() => {
    setMode(initialMode);
    setActiveToken(initialToken);
  }, [initialMode, initialToken]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ id: Date.now() + Math.random(), type, text });
  }, []);

  // Join mode state (staff-issued card notice + existing card PIN unlock)
  const [joinBusiness, setJoinBusiness] = useState<PublicBusinessInfo | null>(null);
  const [joinPrograms, setJoinPrograms] = useState<PublicProgram[]>([]);

  // Direct wallet mode state (locked behind 6-digit security PIN)
  const [cardMeta, setCardMeta] = useState<LockedCardMeta | null>(null);
  const [pinConfigured, setPinConfigured] = useState(true);
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockedPinInMem, setUnlockedPinInMem] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [card, setCard] = useState<DirectWalletCard | null>(null);
  const [stamps, setStamps] = useState<StampRow[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRow[]>([]);
  const [activityTab, setActivityTab] = useState<'stamps' | 'rewards'>('stamps');
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  // My Passes drawer & existing card unlock (Mobile + 6-digit Security PIN)
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [passPhone, setPassPhone] = useState('');
  const [passPin, setPassPin] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [passError, setPassError] = useState('');
  const [myPassesUnlocked, setMyPassesUnlocked] = useState(false);
  const [myCards, setMyCards] = useState<LoyaltyCardView[]>([]);

  const loadJoin = useCallback(async (bizToken: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<{ business: PublicBusinessInfo; programs: PublicProgram[] }>(
        `/api/public/business/${encodeURIComponent(bizToken)}`,
      );
      setJoinBusiness(res.business);
      setJoinPrograms(res.programs);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to find this store loyalty program.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWalletMeta = useCallback(async (cardToken: string) => {
    setLoading(true);
    setErrorMsg('');
    setCard(null);
    setStamps([]);
    setRedemptions([]);
    setUnlockedPinInMem('');
    setUnlockPin('');
    setUnlockError('');
    try {
      const res = await apiRequest<{
        locked: boolean;
        requiresPin: boolean;
        pinConfigured: boolean;
        cardMeta: LockedCardMeta;
      }>(`/api/public/wallet/card/${encodeURIComponent(cardToken)}`);
      setCardMeta(res.cardMeta);
      setPinConfigured(res.pinConfigured);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'This loyalty pass link is invalid or has been replaced.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeToken) {
      setErrorMsg('No loyalty pass token was found in this link.');
      setLoading(false);
      return;
    }
    if (mode === 'join') {
      void loadJoin(activeToken);
    } else {
      void loadWalletMeta(activeToken);
    }
  }, [mode, activeToken, loadJoin, loadWalletMeta]);

  const unlockCardWithPin = async (cardToken: string, pinValue: string, silent = false) => {
    if (!/^\d{6}$/.test(pinValue.trim())) {
      setUnlockError('Enter your 6-digit security PIN given by store staff or the business owner.');
      haptics.warning();
      return;
    }
    if (!silent) setUnlockBusy(true);
    setUnlockError('');
    try {
      const res = await apiRequest<{
        card: DirectWalletCard;
        stamps: StampRow[];
        redemptions: RedemptionRow[];
      }>(`/api/public/wallet/card/${encodeURIComponent(cardToken)}/unlock`, {
        method: 'POST',
        body: JSON.stringify({ pin: pinValue.trim() }),
      });
      haptics.success();
      setCard(res.card);
      setStamps(res.stamps);
      setRedemptions(res.redemptions);
      setUnlockedPinInMem(pinValue.trim());
      setUnlockPin('');
      if (silent) showToast('ok', 'Pass balance refreshed.');
    } catch (err) {
      haptics.error();
      setUnlockError(err instanceof Error ? err.message : 'Incorrect 6-digit security PIN.');
    } finally {
      if (!silent) setUnlockBusy(false);
    }
  };

  const handleUnlockForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await unlockCardWithPin(activeToken, unlockPin);
  };

  const lockCardAgain = () => {
    haptics.tap();
    setCard(null);
    setStamps([]);
    setRedemptions([]);
    setUnlockedPinInMem('');
    setUnlockPin('');
    setUnlockError('');
  };

  const handleMyPassesUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = passPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setPassError('Enter a valid 10-digit Indian mobile number.');
      haptics.warning();
      return;
    }
    if (!/^\d{6}$/.test(passPin.trim())) {
      setPassError('Enter your 6-digit security PIN given by store staff or the owner.');
      haptics.warning();
      return;
    }
    setPassError('');
    setPassBusy(true);
    try {
      const res = await apiRequest<{
        customerName: string;
        cards: LoyaltyCardView[];
      }>('/api/public/wallet/my-passes', {
        method: 'POST',
        body: JSON.stringify({ phone: passPhone.trim(), pin: passPin.trim() }),
      });
      haptics.success();
      setMyCards(res.cards);
      setMyPassesUnlocked(true);
      setPassPin('');
    } catch (err) {
      haptics.error();
      setPassError(err instanceof Error ? err.message : 'Invalid mobile number or 6-digit security PIN.');
    } finally {
      setPassBusy(false);
    }
  };

  const personalWalletUrl = card?.qrToken
    ? buildDirectCardWalletUrl(card.qrToken, walletBaseUrl)
    : '';

  const copyWalletUrl = async () => {
    if (!personalWalletUrl) return;
    try {
      await navigator.clipboard.writeText(personalWalletUrl);
      setCopiedLink(true);
      haptics.success();
      showToast('ok', 'Personal wallet link copied to clipboard.');
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      showToast('err', 'Could not copy automatically. Long-press the link to copy.');
    }
  };

  const openCardFromList = (selected: LoyaltyCardView) => {
    haptics.tap();
    setWalletDrawerOpen(false);
    const nextUrl = `/wallet/${encodeURIComponent(selected.qrToken)}`;
    window.history.replaceState(null, '', nextUrl);
    setActiveToken(selected.qrToken);
    setMode('wallet');
  };

  const firstJoinProgram = joinPrograms[0] ?? null;

  return (
    <div className="relative min-h-screen text-slate-50 antialiased">
      <AnimatedBackdrop variant="wallet" />
      <ToastHost notice={toast} onDismiss={() => setToast(null)} />

      {/* Minimal standalone mobile wallet top bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060B13]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-300/30 bg-gradient-to-br from-emerald-500/25 to-sky-500/25 text-emerald-200 shrink-0">
              <Store className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-white">
                {mode === 'join'
                  ? joinBusiness?.name || 'Digital Loyalty Pass'
                  : card?.businessName || cardMeta?.businessName || 'My Loyalty Wallet'}
              </p>
              <p className="truncate text-[11px] text-emerald-300/80">
                {card ? 'Unlocked Personal Pass' : 'PIN-Protected Loyalty Pass'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              haptics.tap();
              setWalletDrawerOpen(true);
            }}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5 text-sky-300" strokeWidth={1.75} />
            My Passes
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-md px-4 pb-16 pt-6">
        {loading ? (
          <div className="space-y-5">
            <CardSkeleton />
            <div className="rounded-2xl border border-white/10 bg-[#0C1322]/75 p-5 space-y-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-rose-400/25 bg-[#0C1322]/85 p-7 text-center shadow-2xl backdrop-blur-xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-300">
              <QrCode className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <h1 className="font-display text-lg font-bold text-white">Pass Unavailable</h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{errorMsg}</p>
            <p className="mt-4 text-[11px] text-slate-400">
              Ask the store counter for your personal card QR code and 6-digit security PIN.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setWalletDrawerOpen(true);
                }}
                className="animated-cta btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-950 cursor-pointer"
              >
                <Smartphone className="h-4 w-4" strokeWidth={1.75} />
                Unlock My Passes with PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  if (mode === 'join') void loadJoin(activeToken);
                  else void loadWalletMeta(activeToken);
                }}
                className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Try Again
              </button>
            </div>
          </div>
        ) : mode === 'join' && joinBusiness ? (
          <div className="space-y-6 animate-fade-up">
            {/* Store welcome hero */}
            <div className="rounded-2xl border border-white/15 bg-[#0C1322]/78 p-5 backdrop-blur-xl shadow-2xl">
              <div className="flex items-start gap-3.5">
                {joinBusiness.logoUrl ? (
                  <img
                    src={joinBusiness.logoUrl}
                    alt={joinBusiness.name}
                    className="h-14 w-14 rounded-xl border border-white/15 object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-emerald-300/35 bg-gradient-to-br from-emerald-500/25 to-sky-500/25 font-display text-lg font-bold text-white shrink-0">
                    {joinBusiness.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="font-display text-xl font-bold text-white">
                    {joinBusiness.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-emerald-300">{joinBusiness.category}</p>
                  {(joinBusiness.city || joinBusiness.address) && (
                    <p className="mt-1.5 flex items-start gap-1 text-[11px] text-slate-400">
                      <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" strokeWidth={1.75} />
                      <span>
                        {joinBusiness.address}
                        {joinBusiness.city ? `, ${joinBusiness.city}` : ''}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {firstJoinProgram && (
              <div className="rounded-2xl border border-white/10 bg-[#0C1322]/72 p-4 text-xs text-slate-300">
                <p className="font-semibold text-white">{firstJoinProgram.name}</p>
                <p className="mt-1 text-slate-400">
                  Collect {firstJoinProgram.stampsRequired} stamps to unlock{' '}
                  <span className="text-emerald-300">{firstJoinProgram.rewardTitle}</span>.
                </p>
              </div>
            )}

            {/* Notice: stamp cards are issued directly by staff or business owner */}
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-5 space-y-2.5">
              <p className="inline-flex items-center gap-2 text-xs font-bold text-amber-200">
                <Lock className="h-4 w-4" strokeWidth={1.75} />
                Cards Are Issued By Store Staff
              </p>
              <p className="text-xs leading-relaxed text-slate-200">
                For your privacy, digital stamp cards are created directly by store staff or the
                business owner together with your personal <strong>6-digit security PIN</strong>.
              </p>
              <p className="text-[11px] text-amber-100/80">
                Ask the counter team for your card QR code and 6-digit PIN. Already have one? Unlock
                your own card below.
              </p>
            </div>

            {/* Unlock existing card with Mobile + 6-digit Security PIN */}
            <form
              onSubmit={handleMyPassesUnlock}
              noValidate
              className="rounded-2xl border border-white/15 bg-[#0C1322]/85 p-5 shadow-2xl backdrop-blur-xl space-y-4"
            >
              <h2 className="font-display text-base font-bold text-white">
                Unlock My Existing Card
              </h2>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={passPhone}
                  onChange={(e) => {
                    setPassPhone(e.target.value);
                    if (passError) setPassError('');
                  }}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  6-Digit Security PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={passPin}
                  onChange={(e) => {
                    setPassPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (passError) setPassError('');
                  }}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.45em] text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <FieldError message={passError} />
              <button
                type="submit"
                disabled={passBusy}
                className="animated-cta btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-60 cursor-pointer"
              >
                <Unlock className="h-4 w-4" strokeWidth={2} />
                {passBusy ? 'Checking PIN...' : 'Unlock My Stamp Card'}
              </button>

              {myPassesUnlocked && myCards.length > 0 && (
                <div className="space-y-2 border-t border-white/10 pt-3">
                  {myCards.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openCardFromList(item)}
                      className="btn-press flex w-full items-center justify-between gap-3 rounded-xl border border-emerald-400/25 bg-[#080F1D] p-3 text-left hover:border-emerald-400/60 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-white">
                          {item.businessName}
                        </p>
                        <p className="truncate text-xs text-slate-400">{item.programName}</p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-emerald-300 shrink-0">
                        {item.currentStamps}/{item.stampsRequired}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>
          </div>
        ) : !card && cardMeta ? (
          /* LOCKED WALLET CARD VIEW — zero PII or stamp balance shown until 6-digit PIN is verified */
          <div className="space-y-5 animate-fade-up">
            <div className="rounded-2xl border border-white/15 bg-[#0C1322]/82 p-6 text-center shadow-2xl backdrop-blur-xl">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/12 text-amber-300">
                <Lock className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300">
                {cardMeta.businessCategory}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white">
                {cardMeta.businessName}
              </h1>
              <p className="mt-1 text-xs text-slate-300">{cardMeta.programName}</p>
              <p className="mt-2 font-mono text-[11px] text-slate-500">
                Card #{cardMeta.cardNumber}
              </p>

              <form onSubmit={handleUnlockForm} className="mt-6 space-y-4 text-left">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Enter Your 6-Digit Security PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    disabled={!pinConfigured}
                    value={unlockPin}
                    onChange={(e) => {
                      setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (unlockError) setUnlockError('');
                    }}
                    placeholder="••••••"
                    className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none disabled:opacity-50"
                  />
                </div>

                {!pinConfigured && (
                  <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                    No security PIN has been assigned to this card yet. Please ask store staff or
                    the business owner to set your 6-digit PIN.
                  </p>
                )}

                <FieldError message={unlockError} />

                <button
                  type="submit"
                  disabled={unlockBusy || !pinConfigured}
                  className="animated-cta btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50 cursor-pointer"
                >
                  <Unlock className="h-4 w-4" strokeWidth={2} />
                  {unlockBusy ? 'Verifying PIN...' : 'Unlock My Stamps'}
                </button>
              </form>

              <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.75} />
                Only your personal stamps are visible after PIN verification.
              </p>
            </div>
          </div>
        ) : card ? (
          <div className="space-y-5 animate-fade-up">
            {/* Reward Unlocked Spotlight */}
            {card.rewardsAvailable > 0 && (
              <div className="relative overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-sky-500/20 p-4 backdrop-blur-xl">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-300 text-slate-950 shrink-0 shadow-lg">
                    <Gift className="h-5 w-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-amber-100">
                      {card.rewardsAvailable} Reward{card.rewardsAvailable > 1 ? 's' : ''} Unlocked!
                    </p>
                    <p className="truncate text-xs text-amber-100/80">
                      Tap &ldquo;Show QR&rdquo; on your card to redeem {card.rewardTitle}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Main Interactive Loyalty Card */}
            <DigitalLoyaltyCard
              businessName={card.businessName}
              businessCategory={card.businessCategory}
              businessLogo={card.businessLogo}
              customerName={card.customerName}
              customerCode={card.customerCode}
              programName={card.programName}
              rewardTitle={card.rewardTitle}
              currentStamps={card.currentStamps}
              stampsRequired={card.stampsRequired}
              rewardsAvailable={card.rewardsAvailable}
              stampIcon={card.stampIcon}
              cardTheme={card.cardBackground || 'emerald'}
              qrToken={card.qrToken}
              allowFlip
            />

            {/* Quick Stats Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-white/12 bg-[#0C1322]/75 p-3.5 text-center backdrop-blur-xl">
                <p className="font-mono text-lg font-bold text-white">
                  <AnimatedNumber value={card.currentStamps} />
                  <span className="text-xs font-normal text-slate-400">
                    /{card.stampsRequired}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Current Stamps</p>
              </div>
              <div className="rounded-xl border border-white/12 bg-[#0C1322]/75 p-3.5 text-center backdrop-blur-xl">
                <p className="font-mono text-lg font-bold text-emerald-300">
                  <AnimatedNumber value={card.lifetimeStamps} />
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Total Collected</p>
              </div>
              <div className="rounded-xl border border-white/12 bg-[#0C1322]/75 p-3.5 text-center backdrop-blur-xl">
                <p className="font-mono text-lg font-bold text-amber-300">
                  <AnimatedNumber value={card.rewardsRedeemed} />
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">Redeemed</p>
              </div>
            </div>

            {/* Save & Direct Link Actions */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={copyWalletUrl}
                className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300/30 bg-emerald-500/12 px-2.5 py-2.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/20 cursor-pointer"
              >
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                ) : (
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setShareSheetOpen(true);
                }}
                className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300/30 bg-sky-500/12 px-2.5 py-2.5 text-[11px] font-semibold text-sky-100 hover:bg-sky-500/20 cursor-pointer"
              >
                <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} />
                Save QR
              </button>
              <button
                type="button"
                onClick={lockCardAgain}
                className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-500/10 px-2.5 py-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                Lock Card
              </button>
            </div>

            {/* Refresh & Store Address */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0C1322]/65 px-4 py-3 text-xs text-slate-300 backdrop-blur-xl">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="h-3.5 w-3.5 text-sky-300 shrink-0" strokeWidth={1.75} />
                <span className="truncate">
                  {card.businessAddress
                    ? `${card.businessAddress}${card.businessCity ? `, ${card.businessCity}` : ''}`
                    : card.businessCity || card.businessName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  if (unlockedPinInMem) {
                    void unlockCardWithPin(activeToken, unlockedPinInMem, true);
                  } else {
                    lockCardAgain();
                  }
                }}
                className="btn-press inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                Refresh
              </button>
            </div>

            {/* Activity History */}
            <div className="rounded-2xl border border-white/12 bg-[#0C1322]/78 p-4 backdrop-blur-xl">
              <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    setActivityTab('stamps');
                  }}
                  className={`btn-press inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    activityTab === 'stamps'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-slate-300 hover:bg-white/8'
                  }`}
                >
                  <History className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Stamp History
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    setActivityTab('rewards');
                  }}
                  className={`btn-press inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    activityTab === 'rewards'
                      ? 'bg-amber-300 text-slate-950'
                      : 'text-slate-300 hover:bg-white/8'
                  }`}
                >
                  <Gift className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Rewards
                </button>
              </div>

              <div className="mt-4">
                {activityTab === 'stamps' ? (
                  stamps.length === 0 ? (
                    <EmptyState
                      title="No stamps yet"
                      description="Flip your card to Show QR at checkout to earn your very first stamp."
                      illustration="cards"
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {stamps.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#080F1D]/70 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">
                              +{st.stampsDelta} Stamp{st.stampsDelta > 1 ? 's' : ''}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {new Date(st.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}{' '}
                              · <span className="font-mono">{st.referenceCode}</span>
                            </p>
                          </div>
                          {st.purchaseAmountInr > 0 && (
                            <span className="font-mono text-xs font-medium text-emerald-300 shrink-0">
                              ₹{st.purchaseAmountInr.toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                ) : redemptions.length === 0 ? (
                  <EmptyState
                    title="No redeemed rewards yet"
                    description={`Collect ${card.stampsRequired} stamps to unlock ${card.rewardTitle}.`}
                    illustration="inbox"
                  />
                ) : (
                  <div className="space-y-2.5">
                    {redemptions.map((rd) => (
                      <div
                        key={rd.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/15 bg-[#080F1D]/70 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-amber-100">
                            {rd.rewardTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {new Date(rd.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}{' '}
                            · <span className="font-mono">{rd.referenceCode}</span>
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-300 shrink-0">
                          Redeemed
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <p className="pt-2 text-center text-[11px] text-slate-500">
              Your card is protected by your personal 6-digit security PIN.
            </p>
          </div>
        ) : null}
      </main>

      {/* Personal Bookmark QR Sheet */}
      <SpringSheet
        open={shareSheetOpen}
        onClose={() => setShareSheetOpen(false)}
        title="Personal Wallet QR"
        subtitle="Scanning this QR opens your locked card — enter your 6-digit PIN to view stamps."
        variant="bottom"
        maxWidth="max-w-sm"
      >
        {personalWalletUrl && (
          <div className="flex flex-col items-center gap-4">
            <QrCodeDisplay
              value={personalWalletUrl}
              size={200}
              downloadName={`${(card?.businessName || 'wallet').toLowerCase().replace(/\s+/g, '-')}-pass.png`}
              label="Scan to open this exact wallet"
              lightSurface
            />
            <div className="w-full rounded-xl border border-white/10 bg-[#080F1D] p-3">
              <p className="text-[11px] text-slate-400 mb-1">Direct Wallet Address</p>
              <p className="break-all font-mono text-[11px] text-sky-200">{personalWalletUrl}</p>
            </div>
            <div className="flex w-full gap-2.5">
              <button
                type="button"
                onClick={copyWalletUrl}
                className="btn-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-300 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                Copy Link
              </button>
              <a
                href={personalWalletUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-xs font-medium text-white hover:bg-white/15"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                Open
              </a>
            </div>
          </div>
        )}
      </SpringSheet>

      {/* Secondary Multi-Store Passes Drawer (Mobile + 6-digit Security PIN) */}
      <SpringSheet
        open={walletDrawerOpen}
        onClose={() => setWalletDrawerOpen(false)}
        title="My Passes Across Stores"
        subtitle="Enter your mobile number and personal 6-digit security PIN to view only your cards."
        variant="bottom"
        maxWidth="max-w-md"
      >
        {!myPassesUnlocked ? (
          <form onSubmit={handleMyPassesUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Mobile Number
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={passPhone}
                onChange={(e) => {
                  setPassPhone(e.target.value);
                  if (passError) setPassError('');
                }}
                placeholder="10-digit Indian mobile number"
                className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                6-Digit Security PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={passPin}
                onChange={(e) => {
                  setPassPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (passError) setPassError('');
                }}
                placeholder="••••••"
                className="w-full rounded-xl border border-white/15 bg-[#080F1D] px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.45em] text-white placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <FieldError message={passError} />

            <button
              type="submit"
              disabled={passBusy}
              className="animated-cta btn-press w-full rounded-xl px-4 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-60 cursor-pointer"
            >
              {passBusy ? 'Verifying PIN...' : 'Unlock My Passes'}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            {myCards.length === 0 ? (
              <EmptyState
                title="No loyalty passes found"
                description="Ask store staff or the business owner to issue your personal stamp card."
                illustration="cards"
              />
            ) : (
              myCards.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openCardFromList(item)}
                  className="btn-press flex w-full items-center justify-between gap-3 rounded-xl border border-white/12 bg-[#080F1D]/85 p-3.5 text-left hover:border-emerald-400/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-semibold text-white">
                      {item.businessName}
                    </p>
                    <p className="truncate text-xs text-slate-400">{item.programName}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-emerald-300">
                      {item.currentStamps}/{item.stampsRequired}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {item.rewardsAvailable > 0 ? `${item.rewardsAvailable} ready` : 'Open pass'}
                    </p>
                  </div>
                </button>
              ))
            )}
            <button
              type="button"
              onClick={() => {
                setMyPassesUnlocked(false);
                setMyCards([]);
                setPassPin('');
              }}
              className="btn-press w-full rounded-xl border border-white/12 bg-white/5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              Lock &amp; Sign out from this phone
            </button>
          </div>
        )}
      </SpringSheet>
    </div>
  );
}
