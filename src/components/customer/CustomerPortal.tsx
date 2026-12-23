import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bell, CreditCard, History, LogOut, Store } from 'lucide-react';
import { apiRequest, formatDateTime, getAuthToken, setAuthToken } from '../../lib/api';
import { haptics } from '../../lib/haptics';
import { DigitalLoyaltyCard } from '../DigitalLoyaltyCard';
import {
  CardSkeleton,
  EmptyState,
  FieldError,
  TableSkeleton,
  ToastHost,
  type ToastNotice,
} from '../ui/MotionPrimitives';
import type { LoyaltyCardView, NotificationItem, PortalView } from '../../types';

interface CustomerPortalProps {
  enrollToken?: string | null;
  onNavigate: (view: PortalView) => void;
}

export function CustomerPortal({ enrollToken, onNavigate }: CustomerPortalProps) {
  const [authed, setAuthed] = useState(Boolean(getAuthToken('customer')));
  const [tab, setTab] = useState<'cards' | 'history' | 'stores' | 'notifications'>('cards');

  // Direct business QR enrollment mode
  const [enrollBiz, setEnrollBiz] = useState<Record<string, unknown> | null>(null);
  const [enrollPrograms, setEnrollPrograms] = useState<Array<Record<string, unknown>>>([]);
  const [enrollError, setEnrollError] = useState('');
  const [enrollForm, setEnrollForm] = useState({ fullName: '', phone: '' });
  const [enrolledCard, setEnrolledCard] = useState<Record<string, unknown> | null>(null);

  // PIN Login state
  const [phone, setPhone] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  // Wallet data
  const [profile, setProfile] = useState<{ fullName: string; phone: string } | null>(null);
  const [cards, setCards] = useState<LoyaltyCardView[]>([]);
  const [stamps, setStamps] = useState<Array<Record<string, unknown>>>([]);
  const [redemptions, setRedemptions] = useState<Array<Record<string, unknown>>>([]);
  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [directory, setDirectory] = useState<Array<Record<string, unknown>>>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [enrollNameError, setEnrollNameError] = useState('');
  const [enrollPhoneError, setEnrollPhoneError] = useState('');
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!enrollToken) return;
    apiRequest<{ business: Record<string, unknown>; programs: Array<Record<string, unknown>> }>(
      `/api/public/business/${encodeURIComponent(enrollToken)}`,
    )
      .then((res) => {
        setEnrollBiz(res.business);
        setEnrollPrograms(res.programs);
      })
      .catch((err) => {
        setEnrollError(err instanceof Error ? err.message : 'Invalid business QR code.');
      });
  }, [enrollToken]);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      const res = await apiRequest<{ businesses: Array<Record<string, unknown>> }>('/api/customer/businesses');
      setDirectory(res.businesses);
    } catch {
      // ignore
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await apiRequest<{
        profile: { fullName: string; phone: string };
        cards: LoyaltyCardView[];
        stamps: Array<Record<string, unknown>>;
        redemptions: Array<Record<string, unknown>>;
        notifications: NotificationItem[];
      }>('/api/customer/overview', {}, 'customer');
      setProfile(res.profile);
      setCards(res.cards);
      setStamps(res.stamps);
      setRedemptions(res.redemptions);
      setNotifs(res.notifications);
    } catch {
      // ignore
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
    if (authed) void loadOverview();
  }, [authed, loadDirectory, loadOverview]);

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollToken) return;
    let invalid = false;
    if (enrollForm.fullName.trim().length < 2) {
      setEnrollNameError('Enter your name (at least 2 characters) so it appears on your card.');
      invalid = true;
    } else {
      setEnrollNameError('');
    }
    if (enrollForm.phone.replace(/\D/g, '').length < 10) {
      setEnrollPhoneError('Enter a valid 10-digit Indian mobile number.');
      invalid = true;
    } else {
      setEnrollPhoneError('');
    }
    if (invalid) {
      haptics.warning();
      return;
    }
    setBusy(true);
    setEnrollError('');
    try {
      const res = await apiRequest<Record<string, unknown>>(
        `/api/public/enroll/${encodeURIComponent(enrollToken)}`,
        { method: 'POST', body: JSON.stringify(enrollForm) },
      );
      haptics.success();
      setEnrolledCard(res);
    } catch (err) {
      haptics.error();
      setEnrollError(err instanceof Error ? err.message : 'Unable to create loyalty card.');
    } finally {
      setBusy(false);
    }
  };

  const handlePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.replace(/\D/g, '').length < 10) {
      haptics.warning();
      setPhoneError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setPhoneError('');
    if (!/^\d{6}$/.test(securityPin.trim())) {
      haptics.warning();
      setAuthError('Enter your personal 6-digit security PIN given by store staff or the business owner.');
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/customer/pin-login', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), pin: securityPin.trim() }),
      });
      haptics.success();
      setAuthToken('customer', res.token);
      setSecurityPin('');
      setAuthed(true);
    } catch (err) {
      haptics.error();
      setAuthError(err instanceof Error ? err.message : 'Invalid mobile number or 6-digit security PIN.');
    } finally {
      setBusy(false);
    }
  };

  // Business QR Scan Enrollment View
  if (enrollToken) {
    if (enrolledCard) {
      const b = enrolledCard.business as Record<string, unknown>;
      const c = enrolledCard.customer as Record<string, unknown>;
      const p = enrolledCard.program as Record<string, unknown>;
      const card = enrolledCard.card as Record<string, unknown>;
      const qr = String(enrolledCard.qrToken);

      return (
        <div className="min-h-screen bg-[#080809] px-5 py-10 text-white">
          <div className="mx-auto max-w-md space-y-6">
            <div className="text-center">
              <p className="text-xs text-zinc-400">Your digital loyalty card is ready</p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white">{String(b.name)}</h1>
            </div>

            <DigitalLoyaltyCard
              businessName={String(b.name)}
              businessCategory={String(b.category)}
              businessLogo={b.logoUrl ? String(b.logoUrl) : null}
              customerName={String(c.fullName)}
              customerCode={String(c.customerCode)}
              programName={String(p.name)}
              rewardTitle={String(p.rewardTitle)}
              currentStamps={Number(card.currentStamps)}
              stampsRequired={Number(p.stampsRequired)}
              rewardsAvailable={Number(card.rewardsAvailable)}
              stampIcon={String(p.stampIcon)}
              cardTheme={String(p.cardBackground)}
              qrToken={qr}
            />

            <p className="text-center text-xs text-zinc-400">
              Tap &ldquo;Show QR&rdquo; on your card at checkout so staff can award your stamp.
            </p>
            <button
              type="button"
              onClick={() => {
                setPhone(String(c.phone));
                onNavigate('customer');
              }}
              className="w-full rounded-lg bg-white py-3 text-xs font-semibold text-zinc-950 cursor-pointer"
            >
              Open Full Loyalty Wallet
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#080809] px-5 py-12 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#0F1012] p-7">
          {enrollError && !enrollBiz ? (
            <div className="text-center">
              <p className="text-sm text-red-300">{enrollError}</p>
              <button
                type="button"
                onClick={() => onNavigate('landing')}
                className="mt-5 rounded-lg border border-white/15 px-4 py-2 text-xs text-white cursor-pointer"
              >
                Return Home
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs text-zinc-400">Join Loyalty Program</p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white">
                {String(enrollBiz?.name ?? 'Loading...')}
              </h1>
              {enrollPrograms[0] && (
                <p className="mt-2 text-sm text-zinc-300">
                  Collect {String(enrollPrograms[0].stampsRequired)} stamps to earn{' '}
                  <strong>{String(enrollPrograms[0].rewardTitle)}</strong>.
                </p>
              )}

              <p className="mt-4 rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
                Digital stamp cards are issued directly by store staff or the business owner
                together with your personal 6-digit security PIN. Ask the store counter to create
                your card, then sign in with your mobile number and 6-digit PIN.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('landing')}
                className="btn-press mt-5 w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 cursor-pointer"
              >
                Return Home
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Customer 6-digit Security PIN Sign-in screen
  if (!authed) {
    return (
      <div className="min-h-screen bg-[#080809] px-5 py-10 text-white">
        <div className="mx-auto max-w-md space-y-6">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to MNPROJECTS LOYALTY
          </button>

          <div className="rounded-2xl border border-white/12 bg-[#0F1012] p-7">
            <h1 className="font-display text-xl font-bold text-white">Customer Loyalty Wallet</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Sign in with your mobile number and the personal 6-digit security PIN given by store
              staff or the business owner. You will only see your own stamps.
            </p>

            <form noValidate onSubmit={handlePinLogin} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Mobile Number</label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (phoneError) setPhoneError('');
                  }}
                  placeholder="10-digit mobile number"
                  className={`w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 font-mono text-sm text-white transition-colors focus:outline-none ${
                    phoneError ? 'border-red-500/70' : 'border-white/12 focus:border-white/40'
                  }`}
                />
                <FieldError message={phoneError} />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">6-Digit Security PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={securityPin}
                  onChange={(e) => {
                    setSecurityPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (authError) setAuthError('');
                  }}
                  placeholder="••••••"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-4 py-3 text-center font-mono text-lg tracking-[0.4em] text-white transition-colors focus:border-white/40 focus:outline-none"
                />
              </div>

              <FieldError message={authError} />

              <button
                type="submit"
                disabled={busy}
                className="btn-press w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                {busy ? 'Unlocking wallet...' : 'Unlock My Cards'}
              </button>
            </form>
          </div>

          {directory.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-[#0F1012] p-6">
              <p className="text-xs font-medium text-zinc-400">Participating Businesses</p>
              <div className="mt-3 space-y-3">
                {directory.slice(0, 6).map((b) => (
                  <div key={String(b.id)} className="flex items-center justify-between border-b border-white/6 pb-2.5 text-xs">
                    <div>
                      <p className="font-medium text-white">{String(b.name)}</p>
                      <p className="text-zinc-500">{String(b.category)} · {String(b.city || 'India')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        window.location.href = `/?enroll=${encodeURIComponent(String(b.businessQrToken))}`;
                      }}
                      className="rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const unread = notifs.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-[#080809] pb-24 text-white">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/8 bg-[#080809]/95 px-5 py-3.5">
        <div>
          <p className="font-display text-sm font-bold text-white">{profile?.fullName || 'My Wallet'}</p>
          <p className="font-mono text-[11px] text-zinc-500">{profile?.phone}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await apiRequest('/api/auth/logout', { method: 'POST' }, 'customer').catch(() => {});
            setAuthToken('customer', null);
            setAuthed(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Exit
        </button>
      </header>

      <main className="mx-auto max-w-lg px-5 py-6">
        {tab === 'cards' && (
          <div key="cards" className="space-y-6 animate-fade-up">
            {loadingOverview && cards.length === 0 ? (
              <>
                <CardSkeleton />
                <CardSkeleton />
              </>
            ) : cards.length === 0 ? (
              <EmptyState
                illustration="cards"
                title="No loyalty cards yet"
                description="Scan a participating store’s counter QR code or browse stores below to start collecting stamps."
                actionLabel="Explore Stores"
                onAction={() => setTab('stores')}
              />
            ) : (
              cards.map((card) => (
                <DigitalLoyaltyCard
                  key={card.id}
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
                  cardTheme={card.cardBackground}
                  qrToken={card.qrToken}
                  onRotateQr={async () => {
                    try {
                      const res = await apiRequest<{ qrToken: string }>(
                        `/api/customer/cards/${card.id}/rotate-qr`,
                        { method: 'POST' },
                        'customer',
                      );
                      haptics.success();
                      setCards((prev) =>
                        prev.map((c) => (c.id === card.id ? { ...c, qrToken: res.qrToken } : c)),
                      );
                      notify('ok', 'Your QR pass has been refreshed securely.');
                    } catch (err) {
                      haptics.error();
                      notify('err', err instanceof Error ? err.message : 'Unable to refresh QR code.');
                    }
                  }}
                />
              ))
            )}
          </div>
        )}

        {tab === 'history' && (
          <div key="history" className="space-y-6 animate-fade-up">
            {loadingOverview && stamps.length === 0 && redemptions.length === 0 ? (
              <TableSkeleton rows={5} columns={3} />
            ) : (
              <>
                <section className="rounded-2xl border border-white/10 bg-[#0F1012] p-5">
                  <h2 className="font-display text-sm font-semibold text-white">Stamp History</h2>
                  <div className="mt-3 divide-y divide-white/6 text-xs">
                    {stamps.length === 0 ? (
                      <div className="pt-2">
                        <EmptyState
                          illustration="table"
                          title="No stamps collected yet"
                          description="Show your QR pass at checkout to earn stamps."
                        />
                      </div>
                    ) : (
                      stamps.map((s) => (
                        <div key={String(s.id)} className="flex justify-between py-2.5 transition-colors hover:bg-white/[0.02]">
                          <div>
                            <p className="text-white">{String(s.businessName)}</p>
                            <p className="font-mono text-[11px] text-zinc-500">{String(s.referenceCode)}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-white">+{String(s.stampsDelta)}</p>
                            <p className="text-[11px] text-zinc-500">{formatDateTime(String(s.createdAt))}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-[#0F1012] p-5">
                  <h2 className="font-display text-sm font-semibold text-white">Redeemed Rewards</h2>
                  <div className="mt-3 divide-y divide-white/6 text-xs">
                    {redemptions.length === 0 ? (
                      <div className="pt-2">
                        <EmptyState
                          illustration="cards"
                          title="No rewards redeemed yet"
                          description="Unlocked rewards you redeem in-store will be tracked here."
                        />
                      </div>
                    ) : (
                      redemptions.map((r) => (
                        <div key={String(r.id)} className="flex justify-between py-2.5 transition-colors hover:bg-white/[0.02]">
                          <div>
                            <p className="text-white">{String(r.rewardTitle)}</p>
                            <p className="text-[11px] text-zinc-500">{String(r.businessName)}</p>
                          </div>
                          <span className="text-[11px] text-zinc-500">{formatDateTime(String(r.createdAt))}</span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {tab === 'stores' && (
          <div key="stores" className="space-y-3 animate-fade-up">
            {loadingDirectory && directory.length === 0 ? (
              <TableSkeleton rows={4} columns={3} />
            ) : directory.length === 0 ? (
              <EmptyState
                illustration="inbox"
                title="No participating stores yet"
                description="Businesses that enable digital loyalty cards will appear in this directory."
              />
            ) : (
              directory.map((b) => {
                const feat = b.featuredProgram as Record<string, unknown> | null;
                return (
                  <div key={String(b.id)} className="card-lift flex items-center justify-between rounded-xl border border-white/10 bg-[#0F1012] p-4">
                    <div>
                      <p className="font-display text-sm font-semibold text-white">{String(b.name)}</p>
                      <p className="text-xs text-zinc-400">
                        {String(b.category)} · {String(b.city || 'India')}
                      </p>
                      {feat && (
                        <p className="mt-1 text-[11px] text-zinc-300">
                          {String(feat.stampsRequired)} stamps → {String(feat.rewardTitle)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        window.location.href = `/?enroll=${encodeURIComponent(String(b.businessQrToken))}`;
                      }}
                      className="btn-press rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'notifications' && (
          <div key="notifications" className="space-y-3 animate-fade-up">
            {notifs.length === 0 ? (
              <EmptyState
                illustration="inbox"
                title="All caught up"
                description="Updates about earned stamps, unlocked rewards, and store announcements appear here."
              />
            ) : (
              notifs.map((n) => (
                <div key={n.id} className="card-lift rounded-xl border border-white/10 bg-[#0F1012] p-4">
                  <p className="text-sm font-semibold text-white">{n.title}</p>
                  <p className="mt-1 text-xs text-zinc-400">{n.message}</p>
                  <p className="mt-2 font-mono text-[11px] text-zinc-600">{formatDateTime(n.createdAt)}</p>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Bottom mobile navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0B0C0E]/95">
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {[
            { id: 'cards' as const, label: 'Cards', icon: CreditCard },
            { id: 'history' as const, label: 'History', icon: History },
            { id: 'stores' as const, label: 'Stores', icon: Store },
            { id: 'notifications' as const, label: unread > 0 ? `Alerts (${unread})` : 'Alerts', icon: Bell },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={async () => {
                haptics.tap();
                setTab(id);
                if (id === 'notifications' && unread > 0) {
                  await apiRequest('/api/customer/notifications/read', { method: 'POST' }, 'customer');
                  setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
                }
              }}
              className={`btn-press flex flex-col items-center gap-1 py-3 text-[11px] font-medium transition-colors cursor-pointer ${
                tab === id ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
