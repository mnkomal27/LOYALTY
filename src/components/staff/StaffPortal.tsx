import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  CreditCard,
  LogOut,
  Pencil,
  Plus,
  ScanLine,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  apiRequest,
  createIdempotencyKey,
  formatDateTime,
  formatInr,
  getAuthToken,
  setAuthToken,
} from '../../lib/api';
import { DigitalLoyaltyCard } from '../DigitalLoyaltyCard';
import { QrCameraScanner } from '../QrCameraScanner';
import { QrCodeDisplay } from '../QrCodeDisplay';
import { buildDirectCardWalletUrl } from '../../lib/walletUrl';
import { haptics } from '../../lib/haptics';
import { AnimatedBackdrop } from '../ui/AnimatedBackdrop';
import {
  ConfirmDeleteModal,
  EmptyState,
  FieldError,
  SpringSheet,
  SuccessCelebration,
  ToastHost,
  type ToastNotice,
} from '../ui/MotionPrimitives';
import type { LoyaltyProgram, PortalView, StampTxItem } from '../../types';

interface StaffPortalProps {
  onNavigate: (view: PortalView) => void;
}

type StaffTab = 'scanner' | 'issue' | 'customers';

function generateSixDigitPin(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export function StaffPortal({ onNavigate }: StaffPortalProps) {
  const [authed, setAuthed] = useState(Boolean(getAuthToken('staff')));
  const [businessCode, setBusinessCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [pin, setPin] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  const [staffInfo, setStaffInfo] = useState<{
    staffName: string;
    staffCode: string;
    businessName: string;
    permissions: { canIssueStamps: boolean; canRedeemRewards: boolean };
  } | null>(null);

  const [tab, setTab] = useState<StaffTab>('scanner');
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);
  const [maxStampsPerScan, setMaxStampsPerScan] = useState(5);

  // Scanner tab state
  const [qrToken, setQrToken] = useState('');
  const [resolved, setResolved] = useState<Record<string, unknown> | null>(null);
  const [stampsCount, setStampsCount] = useState(1);
  const [billAmount, setBillAmount] = useState('');
  const [billRef, setBillRef] = useState('');
  const [recent, setRecent] = useState<Array<Record<string, unknown>>>([]);

  // Issue card state
  const [issueForm, setIssueForm] = useState({
    fullName: '',
    phone: '',
    programId: '',
    securityPin: '',
  });
  const [issuedResult, setIssuedResult] = useState<{
    customer: { fullName: string; phone: string; customerCode: string };
    card: { cardNumber: string };
    qrToken: string;
    securityPin: string;
  } | null>(null);

  // Customers tab state
  const [custQuery, setCustQuery] = useState('');
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [activeCustomer, setActiveCustomer] = useState<Record<string, unknown> | null>(null);
  const [activeCardStamps, setActiveCardStamps] = useState<StampTxItem[]>([]);
  const [activeCardInfo, setActiveCardInfo] = useState<Record<string, unknown> | null>(null);
  const [resetPinVal, setResetPinVal] = useState('');
  const [addStampForm, setAddStampForm] = useState({ stamps: 1, billAmount: '', billRef: '' });

  // Inline edit stamp state (shared between scanner/recent/drawer)
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editTxForm, setEditTxForm] = useState({ stampsDelta: 1, purchaseAmountInr: '', billReference: '' });
  const [pendingDeleteStamp, setPendingDeleteStamp] = useState<{
    txId: string;
    cardIdToReload?: string;
    label: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const [celebration, setCelebration] = useState<{ title: string; subtitle?: string } | null>(null);
  const [stampFlash, setStampFlash] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ businessCode?: string; staffCode?: string; pin?: string }>({});

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ id: Date.now(), type, text });
  }, []);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      haptics.tap();
      notify('ok', `${label} copied.`);
    } catch {
      notify('err', 'Unable to copy to clipboard.');
    }
  };

  const loadRecent = useCallback(async () => {
    try {
      const res = await apiRequest<{ recent: Array<Record<string, unknown>> }>('/api/scanner/recent', {}, 'staff');
      setRecent(res.recent);
    } catch {
      // ignore
    }
  }, []);

  const loadPrograms = useCallback(async () => {
    try {
      const res = await apiRequest<{ programs: LoyaltyProgram[]; maxStampsPerScan: number }>(
        '/api/scanner/programs',
        {},
        'staff',
      );
      setPrograms(res.programs);
      setMaxStampsPerScan(res.maxStampsPerScan ?? 5);
    } catch {
      // ignore
    }
  }, []);

  const loadCustomers = useCallback(async (q = '') => {
    try {
      const res = await apiRequest<{ customers: Array<Record<string, unknown>> }>(
        `/api/scanner/customers?q=${encodeURIComponent(q)}`,
        {},
        'staff',
      );
      setCustomers(res.customers);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to load customers.');
    }
  }, [notify]);

  const loadCardStamps = useCallback(async (cardId: string) => {
    try {
      const res = await apiRequest<{
        card: Record<string, unknown>;
        stamps: StampTxItem[];
        maxStampsPerScan: number;
      }>(`/api/scanner/cards/${cardId}/stamps`, {}, 'staff');
      setActiveCardInfo(res.card);
      setActiveCardStamps(res.stamps);
      setMaxStampsPerScan(res.maxStampsPerScan ?? 5);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to load stamp history.');
    }
  }, [notify]);

  useEffect(() => {
    if (authed) {
      void loadRecent();
      void loadPrograms();
    }
  }, [authed, loadRecent, loadPrograms]);

  useEffect(() => {
    if (authed && tab === 'customers') {
      void loadCustomers(custQuery);
    }
  }, [authed, tab, custQuery, loadCustomers]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { businessCode?: string; staffCode?: string; pin?: string } = {};
    if (businessCode.trim().length < 3) {
      errs.businessCode = 'Enter the Business ID shown in your owner dashboard (e.g. MNP-XXXXXX).';
    }
    if (staffCode.trim().length < 2) {
      errs.staffCode = 'Enter your assigned Staff ID (e.g. OWN-01 or STF-XXXX).';
    }
    if (pin.trim().length < 4) {
      errs.pin = 'Enter your staff password (at least 4 characters).';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.warning();
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{
        token: string;
        staff: {
          staffName: string;
          staffCode: string;
          businessName: string;
          permissions: { canIssueStamps: boolean; canRedeemRewards: boolean };
        };
      }>('/api/auth/staff/login', {
        method: 'POST',
        body: JSON.stringify({
          businessCode: businessCode.trim(),
          staffCode: staffCode.trim(),
          password: pin.trim(),
        }),
      });
      haptics.success();
      setAuthToken('staff', res.token);
      setStaffInfo(res.staff);
      setPin('');
      setFieldErrors({});
      setAuthed(true);
    } catch (err) {
      haptics.error();
      setAuthError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  const resolveScan = async (raw: string) => {
    try {
      setQrToken(raw);
      const res = await apiRequest<Record<string, unknown>>(
        '/api/scanner/resolve',
        { method: 'POST', body: JSON.stringify({ qrToken: raw }) },
        'staff',
      );
      const maxAllowed = Number(res.maxStampsPerScan ?? maxStampsPerScan);
      setMaxStampsPerScan(maxAllowed);
      setStampsCount((c) => Math.max(1, Math.min(maxAllowed, c)));
      haptics.success();
      setResolved(res);
    } catch (err) {
      haptics.error();
      setResolved(null);
      notify('err', err instanceof Error ? err.message : 'Invalid QR code.');
    }
  };

  const awardStamp = async () => {
    if (!qrToken) return;
    try {
      const res = await apiRequest<{ newlyUnlocked: number; rewardTitle: string }>(
        '/api/scanner/stamp',
        {
          method: 'POST',
          body: JSON.stringify({
            qrToken,
            stamps: stampsCount,
            purchaseAmountInr: Number(billAmount) || 0,
            billReference: billRef,
            idempotencyKey: createIdempotencyKey(),
          }),
        },
        'staff',
      );
      haptics.success();
      setStampFlash(true);
      window.setTimeout(() => setStampFlash(false), 1100);
      if (res.newlyUnlocked > 0) {
        setCelebration({
          title: 'Reward Unlocked',
          subtitle: `${res.rewardTitle} is now ready for redemption.`,
        });
        notify('ok', `Reward unlocked: ${res.rewardTitle}!`);
      } else {
        setCelebration({
          title: `${stampsCount} Stamp${stampsCount > 1 ? 's' : ''} Added`,
          subtitle: 'Customer loyalty card updated successfully.',
        });
        notify('ok', `Issued ${stampsCount} stamp(s).`);
      }
      setBillAmount('');
      setBillRef('');
      await resolveScan(qrToken);
      await loadRecent();
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Could not issue stamp.');
    }
  };

  const redeemReward = async () => {
    if (!qrToken) return;
    try {
      await apiRequest(
        '/api/scanner/redeem',
        {
          method: 'POST',
          body: JSON.stringify({ qrToken, idempotencyKey: createIdempotencyKey() }),
        },
        'staff',
      );
      haptics.success();
      setCelebration({
        title: 'Reward Redeemed',
        subtitle: 'Logged and deducted from the customer card.',
      });
      notify('ok', 'Reward redeemed and logged.');
      await resolveScan(qrToken);
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Redemption failed.');
    }
  };

  const saveStampEdit = async (txId: string, cardIdToReload?: string) => {
    try {
      const capped = Math.max(1, Math.min(maxStampsPerScan, Number(editTxForm.stampsDelta) || 1));
      await apiRequest(
        `/api/scanner/stamps/${txId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            stampsDelta: capped,
            purchaseAmountInr: Number(editTxForm.purchaseAmountInr) || 0,
            billReference: editTxForm.billReference,
          }),
        },
        'staff',
      );
      haptics.success();
      setEditingTxId(null);
      notify('ok', 'Stamp entry updated & totals recalculated.');
      await loadRecent();
      if (qrToken) await resolveScan(qrToken);
      if (cardIdToReload) await loadCardStamps(cardIdToReload);
      if (tab === 'customers') await loadCustomers(custQuery);
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Unable to update stamp.');
    }
  };

  const deleteStampTx = async (txId: string, cardIdToReload?: string) => {
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/scanner/stamps/${txId}`, { method: 'DELETE' }, 'staff');
      haptics.success();
      setPendingDeleteStamp(null);
      notify('ok', 'Stamp entry deleted & totals recalculated.');
      await loadRecent();
      if (qrToken) await resolveScan(qrToken);
      if (cardIdToReload) await loadCardStamps(cardIdToReload);
      if (tab === 'customers') await loadCustomers(custQuery);
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Unable to delete stamp.');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (!authed) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center px-5 py-12 text-white">
        <AnimatedBackdrop variant="portal" />
        <button
          type="button"
          onClick={() => {
            haptics.tap();
            onNavigate('landing');
          }}
          className="mb-8 inline-flex items-center gap-2 text-xs text-slate-300 transition-colors hover:text-emerald-300 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Back to MNPROJECTS LOYALTY
        </button>

        <div className="w-full max-w-md rounded-2xl border border-slate-300/18 bg-[#0C1322]/85 p-8 shadow-2xl backdrop-blur-xl animate-fade-up">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5">
              <ScanLine className="h-5 w-5 text-zinc-200" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">Staff QR Scanner</h1>
              <p className="text-xs text-zinc-400">Authorized counter access via ID &amp; password</p>
            </div>
          </div>

          <form noValidate onSubmit={handleLogin} className="mt-7 space-y-4">
            <label className="block text-xs">
              <span className="text-zinc-400">Business ID</span>
              <input
                value={businessCode}
                onChange={(e) => {
                  setBusinessCode(e.target.value.toUpperCase());
                  if (fieldErrors.businessCode) setFieldErrors((f) => ({ ...f, businessCode: undefined }));
                }}
                placeholder="MNP-XXXXXX"
                className={`mt-1.5 w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 font-mono text-sm text-white transition-colors focus:outline-none ${
                  fieldErrors.businessCode ? 'border-red-500/70' : 'border-white/12 focus:border-white/40'
                }`}
              />
              <FieldError message={fieldErrors.businessCode} />
            </label>
            <label className="block text-xs">
              <span className="text-zinc-400">Staff ID</span>
              <input
                value={staffCode}
                onChange={(e) => {
                  setStaffCode(e.target.value.toUpperCase());
                  if (fieldErrors.staffCode) setFieldErrors((f) => ({ ...f, staffCode: undefined }));
                }}
                placeholder="OWN-01 or STF-XXXX"
                className={`mt-1.5 w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 font-mono text-sm text-white transition-colors focus:outline-none ${
                  fieldErrors.staffCode ? 'border-red-500/70' : 'border-white/12 focus:border-white/40'
                }`}
              />
              <FieldError message={fieldErrors.staffCode} />
            </label>
            <label className="block text-xs">
              <span className="text-zinc-400">Staff Password</span>
              <input
                type="password"
                autoComplete="current-password"
                maxLength={64}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (fieldErrors.pin) setFieldErrors((f) => ({ ...f, pin: undefined }));
                }}
                placeholder="Enter your staff password"
                className={`mt-1.5 w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 text-sm text-white transition-colors focus:outline-none ${
                  fieldErrors.pin ? 'border-red-500/70' : 'border-white/12 focus:border-white/40'
                }`}
              />
              <FieldError message={fieldErrors.pin} />
            </label>
            <FieldError message={authError} />
            <button
              type="submit"
              disabled={busy}
              className="btn-press w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
            >
              {busy ? 'Signing in...' : 'Open Scanner'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen text-white">
      <AnimatedBackdrop variant="portal" />
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-300/12 bg-[#070B14]/82 px-5 py-3.5 backdrop-blur-xl">
        <div>
          <p className="font-display text-sm font-bold text-white">{staffInfo?.businessName || 'Staff Scanner'}</p>
          <p className="text-[11px] text-zinc-400">
            {staffInfo?.staffName} · {staffInfo?.staffCode}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await apiRequest('/api/auth/logout', { method: 'POST' }, 'staff').catch(() => {});
            setAuthToken('staff', null);
            setAuthed(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-5 py-6 animate-fade-up">
        {/* Tabs */}
        <div className="flex gap-2 border-b border-white/10 pb-3">
          {([
            { id: 'scanner', label: 'Scanner', icon: ScanLine },
            { id: 'issue', label: 'Issue Card', icon: CreditCard },
            { id: 'customers', label: 'Customers', icon: Users },
          ] as const).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  haptics.tap();
                  setTab(item.id);
                }}
                className={`btn-press inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-emerald-400 text-slate-950'
                    : 'border border-white/12 bg-[#0C1322]/75 text-slate-200 hover:bg-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* SCANNER TAB */}
        {tab === 'scanner' && (
          <>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                <h2 className="mb-4 font-display text-base font-semibold text-white">Scan Customer Card</h2>
                <QrCameraScanner onScan={(txt) => void resolveScan(txt)} />
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                <h2 className="font-display text-base font-semibold text-white">Purchase Verification</h2>
                {!resolved ? (
                  <div className="mt-4">
                    <EmptyState
                      illustration="cards"
                      title="Waiting for customer scan"
                      description="Point the camera at a customer’s digital loyalty QR code or enter their token to verify."
                    />
                  </div>
                ) : (
                  (() => {
                    const card = resolved.card as Record<string, unknown>;
                    const cust = resolved.customer as Record<string, unknown>;
                    const prog = resolved.program as Record<string, unknown>;
                    const scannedStamps = (resolved.stamps as StampTxItem[]) ?? [];
                    const perms = resolved.staffPermissions as { canIssueStamps: boolean; canRedeemRewards: boolean };
                    const maxStampsAllowed = Math.max(1, Math.min(25, Number(resolved.maxStampsPerScan ?? maxStampsPerScan)));
                    const quickCounts = Array.from({ length: Math.min(maxStampsAllowed, 10) }, (_, i) => i + 1);
                    return (
                      <div className="mt-4 space-y-4 animate-fade-up">
                        <DigitalLoyaltyCard
                          businessName={staffInfo?.businessName || 'Store'}
                          customerName={String(cust.fullName)}
                          customerCode={String(cust.customerCode)}
                          programName={String(prog.name)}
                          rewardTitle={String(prog.rewardTitle)}
                          currentStamps={Number(card.currentStamps)}
                          stampsRequired={Number(prog.stampsRequired)}
                          rewardsAvailable={Number(card.rewardsAvailable)}
                          stampIcon={String(prog.stampIcon)}
                          cardTheme={String(prog.cardBackground)}
                          allowFlip={false}
                          highlightLastStamp={stampFlash}
                          compact
                        />
                        <div className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3 space-y-2">
                          <p className="text-[11px] font-medium text-amber-200">
                            Max allowed per scan: <span className="font-mono font-bold text-white">{maxStampsAllowed}</span> (set by Super Admin)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {quickCounts.map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => {
                                  haptics.tap();
                                  setStampsCount(n);
                                }}
                                className={`btn-press h-8 w-8 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                                  stampsCount === n
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'border border-white/15 bg-[#0C1322] text-slate-200 hover:bg-white/10'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <input
                            type="number"
                            min={1}
                            max={maxStampsAllowed}
                            value={stampsCount}
                            onChange={(e) =>
                              setStampsCount(Math.max(1, Math.min(maxStampsAllowed, Number(e.target.value) || 1)))
                            }
                            aria-label={`Stamps (max ${maxStampsAllowed})`}
                            className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white"
                          />
                          <input
                            type="number"
                            value={billAmount}
                            onChange={(e) => setBillAmount(e.target.value)}
                            placeholder="Bill ₹"
                            className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white"
                          />
                          <input
                            type="text"
                            value={billRef}
                            onChange={(e) => setBillRef(e.target.value)}
                            placeholder="Receipt"
                            className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          {perms.canIssueStamps && (
                            <button
                              type="button"
                              onClick={() => void awardStamp()}
                              className="btn-press w-full rounded-lg bg-white py-3 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                            >
                              Confirm Purchase &amp; Award {stampsCount} Stamp{stampsCount > 1 ? 's' : ''}
                            </button>
                          )}
                          {perms.canRedeemRewards && Number(card.rewardsAvailable) > 0 && (
                            <button
                              type="button"
                              onClick={() => void redeemReward()}
                              className="btn-press w-full rounded-lg border border-white/25 bg-white/10 py-3 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                            >
                              Redeem Reward ({String(card.rewardsAvailable)} available)
                            </button>
                          )}
                        </div>

                        {scannedStamps.length > 0 && (
                          <div className="border-t border-white/10 pt-3 space-y-2 text-xs">
                            <p className="font-medium text-slate-300">Stamp History (Edit / Delete)</p>
                            {scannedStamps.slice(0, 6).map((s) => (
                              <div key={s.id} className="rounded-lg border border-white/8 bg-[#080F1D]/60 p-2.5">
                                {editingTxId === s.id ? (
                                  <div className="space-y-2">
                                    <div className="grid grid-cols-3 gap-1.5">
                                      <input
                                        type="number"
                                        min={1}
                                        max={maxStampsAllowed}
                                        value={editTxForm.stampsDelta}
                                        onChange={(e) => setEditTxForm({ ...editTxForm, stampsDelta: Number(e.target.value) || 1 })}
                                        className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                                      />
                                      <input
                                        type="number"
                                        value={editTxForm.purchaseAmountInr}
                                        onChange={(e) => setEditTxForm({ ...editTxForm, purchaseAmountInr: e.target.value })}
                                        placeholder="Bill ₹"
                                        className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                                      />
                                      <input
                                        type="text"
                                        value={editTxForm.billReference}
                                        onChange={(e) => setEditTxForm({ ...editTxForm, billReference: e.target.value })}
                                        placeholder="Ref"
                                        className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                                      />
                                    </div>
                                    <div className="flex gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => void saveStampEdit(s.id)}
                                        className="rounded bg-emerald-400 px-2.5 py-1 text-[10px] font-bold text-slate-950 cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingTxId(null)}
                                        className="rounded border border-white/15 px-2.5 py-1 text-[10px] text-slate-300 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <span className="font-mono text-emerald-300">+{s.stampsDelta}</span>
                                      <span className="ml-2 font-mono text-[10px] text-slate-400">
                                        {s.referenceCode} · {formatInr(s.purchaseAmountInr)}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        aria-label="Edit stamp"
                                        onClick={() => {
                                          setEditingTxId(s.id);
                                          setEditTxForm({
                                            stampsDelta: s.stampsDelta,
                                            purchaseAmountInr: String(s.purchaseAmountInr ?? 0),
                                            billReference: s.billReference || '',
                                          });
                                        }}
                                        className="rounded border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Delete stamp"
                                        onClick={() => {
                                          haptics.warning();
                                          setPendingDeleteStamp({
                                            txId: s.id,
                                            label: `+${s.stampsDelta} stamp${s.stampsDelta > 1 ? 's' : ''} (${s.referenceCode})`,
                                          });
                                        }}
                                        className="rounded border border-red-400/25 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20 cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
              <h3 className="font-display text-sm font-semibold text-white">Recent Shift Scans</h3>
              <div className="mt-3 divide-y divide-white/6 text-xs">
                {recent.length === 0 ? (
                  <div className="pt-2">
                    <EmptyState
                      illustration="table"
                      title="No scans recorded yet"
                      description="Completed stamp awards and redemptions from your shift will appear here."
                    />
                  </div>
                ) : (
                  recent.map((r) => {
                    const txId = String(r.id);
                    return (
                      <div key={txId} className="py-2.5">
                        {editingTxId === txId ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-white">{String(r.customerName)}</span>
                            <input
                              type="number"
                              min={1}
                              max={maxStampsPerScan}
                              value={editTxForm.stampsDelta}
                              onChange={(e) => setEditTxForm({ ...editTxForm, stampsDelta: Number(e.target.value) || 1 })}
                              className="w-16 rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                            />
                            <input
                              type="number"
                              value={editTxForm.purchaseAmountInr}
                              onChange={(e) => setEditTxForm({ ...editTxForm, purchaseAmountInr: e.target.value })}
                              placeholder="Bill ₹"
                              className="w-24 rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                            />
                            <button
                              type="button"
                              onClick={() => void saveStampEdit(txId)}
                              className="rounded bg-emerald-400 px-2.5 py-1 text-[10px] font-bold text-slate-950 cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTxId(null)}
                              className="rounded border border-white/15 px-2.5 py-1 text-[10px] text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="font-medium text-white">{String(r.customerName)}</p>
                              <p className="font-mono text-[11px] text-zinc-500">
                                {String(r.referenceCode)} · {formatInr(Number(r.purchaseAmountInr ?? 0))}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <p className="font-mono text-emerald-300">+{String(r.stampsDelta)}</p>
                                <p className="text-[11px] text-zinc-500">{formatDateTime(String(r.createdAt))}</p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label="Edit scan"
                                  onClick={() => {
                                    setEditingTxId(txId);
                                    setEditTxForm({
                                      stampsDelta: Number(r.stampsDelta ?? 1),
                                      purchaseAmountInr: String(r.purchaseAmountInr ?? 0),
                                      billReference: String(r.billReference ?? ''),
                                    });
                                  }}
                                  className="rounded border border-white/15 p-1.5 text-slate-300 hover:bg-white/10 cursor-pointer"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Delete scan"
                                  onClick={() => {
                                    haptics.warning();
                                    setPendingDeleteStamp({
                                      txId,
                                      label: `${String(r.customerName)} · +${String(r.stampsDelta)} stamp (${String(r.referenceCode)})`,
                                    });
                                  }}
                                  className="rounded border border-red-400/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        )}

        {/* ISSUE CARD TAB */}
        {tab === 'issue' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!/^\d{6}$/.test(issueForm.securityPin.trim())) {
                  notify('err', 'Enter a 6-digit security PIN (or tap Auto).');
                  return;
                }
                try {
                  const res = await apiRequest<{
                    customer: { fullName: string; phone: string; customerCode: string };
                    card: { cardNumber: string };
                    qrToken: string;
                  }>(
                    '/api/scanner/customers',
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        fullName: issueForm.fullName,
                        phone: issueForm.phone,
                        securityPin: issueForm.securityPin.trim(),
                        ...(issueForm.programId ? { programId: issueForm.programId } : {}),
                      }),
                    },
                    'staff',
                  );
                  haptics.success();
                  setIssuedResult({ ...res, securityPin: issueForm.securityPin.trim() });
                  setIssueForm({ fullName: '', phone: '', programId: issueForm.programId, securityPin: '' });
                  notify('ok', 'Customer stamp card issued with 6-digit PIN.');
                } catch (err) {
                  haptics.error();
                  notify('err', err instanceof Error ? err.message : 'Unable to issue stamp card.');
                }
              }}
              className="rounded-2xl border border-white/10 bg-[#0C1322]/78 p-6 backdrop-blur-xl space-y-4"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-white">Issue Customer Stamp Card</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Assign a personal 6-digit security PIN so only this customer can unlock and view their own stamps.
                </p>
              </div>
              <label className="block text-xs text-slate-300">
                Customer Full Name
                <input
                  required
                  value={issueForm.fullName}
                  onChange={(e) => setIssueForm({ ...issueForm, fullName: e.target.value })}
                  placeholder="Enter customer name"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3.5 py-2.5 text-sm text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Mobile Number
                <input
                  required
                  value={issueForm.phone}
                  onChange={(e) => setIssueForm({ ...issueForm, phone: e.target.value })}
                  placeholder="10-digit mobile number"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3.5 py-2.5 font-mono text-sm text-white"
                />
              </label>
              {programs.length > 0 && (
                <label className="block text-xs text-slate-300">
                  Loyalty Card Program
                  <select
                    value={issueForm.programId}
                    onChange={(e) => setIssueForm({ ...issueForm, programId: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="">Default Card</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.stampsRequired} stamps → {p.rewardTitle})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs text-slate-300">
                6-Digit Security PIN
                <div className="mt-1.5 flex gap-2">
                  <input
                    required
                    maxLength={6}
                    inputMode="numeric"
                    value={issueForm.securityPin}
                    onChange={(e) =>
                      setIssueForm({ ...issueForm, securityPin: e.target.value.replace(/\D/g, '').slice(0, 6) })
                    }
                    placeholder="000000"
                    className="flex-1 rounded-lg border border-white/12 bg-[#16171B] px-3.5 py-2.5 font-mono text-sm tracking-widest text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      setIssueForm({ ...issueForm, securityPin: generateSixDigitPin() });
                    }}
                    className="rounded-lg border border-amber-400/35 bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-200 cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
              </label>
              <button
                type="submit"
                className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-300 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Create &amp; Issue Stamp Card
              </button>
            </form>

            <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 p-6 backdrop-blur-xl">
              {!issuedResult ? (
                <EmptyState
                  illustration="cards"
                  title="Issued card QR appears here"
                  description="Once you issue a card, hand the customer their personal QR code and 6-digit security PIN."
                />
              ) : (
                <div className="space-y-4 text-center">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    Card Ready — Share With Customer Once
                  </p>
                  <p className="font-display text-lg font-bold text-white">{issuedResult.customer.fullName}</p>
                  <p className="font-mono text-xs text-slate-400">{issuedResult.customer.phone} · {issuedResult.card.cardNumber}</p>
                  <div className="inline-block rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2">
                    <p className="text-[10px] uppercase tracking-wider text-amber-200">6-Digit Security PIN</p>
                    <p className="font-mono text-2xl font-bold tracking-[0.3em] text-white">{issuedResult.securityPin}</p>
                  </div>
                  <div className="flex justify-center">
                    <QrCodeDisplay
                      value={buildDirectCardWalletUrl(issuedResult.qrToken)}
                      size={170}
                      downloadName={`${issuedResult.card.cardNumber}-wallet-qr.png`}
                      lightSurface
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(buildDirectCardWalletUrl(issuedResult.qrToken), 'Wallet link')}
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-4 py-2 text-xs text-white cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Customer Wallet Link
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* CUSTOMERS TAB */}
        {tab === 'customers' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-white">Store Customers</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={custQuery}
                  onChange={(e) => setCustQuery(e.target.value)}
                  placeholder="Search name, mobile, ID..."
                  className="w-64 rounded-lg border border-white/12 bg-[#0C1322] pl-8 pr-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {customers.length === 0 ? (
              <EmptyState
                illustration="cards"
                title="No matching customers"
                description="Issue a new customer stamp card from the Issue Card tab."
                actionLabel="Issue Card"
                onAction={() => setTab('issue')}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-zinc-500">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Mobile</th>
                      <th className="px-4 py-3">Security PIN</th>
                      <th className="px-4 py-3">Card Progress</th>
                      <th className="px-4 py-3 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {customers.map((c) => {
                      const cards = (c.cards as Array<Record<string, unknown>>) ?? [];
                      const firstCard = cards[0];
                      return (
                        <tr key={String(c.id)} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-3">
                            <p className="font-medium text-white">{String(c.fullName)}</p>
                            <p className="font-mono text-[10px] text-slate-500">{String(c.customerCode)}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">{String(c.phone)}</td>
                          <td className="px-4 py-3">
                            {c.hasWalletPin ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                                <ShieldCheck className="h-3 w-3" />
                                Set
                              </span>
                            ) : (
                              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">Not Set</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-200">
                            {firstCard
                              ? `${String(firstCard.currentStamps)}/${String(firstCard.stampsRequired)}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                haptics.tap();
                                setActiveCustomer(c);
                                setResetPinVal('');
                                setEditingTxId(null);
                                if (firstCard) void loadCardStamps(String(firstCard.id));
                                else {
                                  setActiveCardInfo(null);
                                  setActiveCardStamps([]);
                                }
                              }}
                              className="btn-press rounded border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Customer Manage SpringSheet */}
      <SpringSheet
        open={Boolean(activeCustomer)}
        onClose={() => setActiveCustomer(null)}
        variant="side"
        maxWidth="max-w-md"
        title={activeCustomer ? String(activeCustomer.fullName) : undefined}
        subtitle={
          activeCustomer
            ? `${String(activeCustomer.customerCode)} · ${String(activeCustomer.phone)}`
            : undefined
        }
      >
        {activeCustomer && (() => {
          const custId = String(activeCustomer.id);
          const cards = (activeCustomer.cards as Array<Record<string, unknown>>) ?? [];
          const firstCard = cards[0];
          const cardId = activeCardInfo ? String(activeCardInfo.id) : firstCard ? String(firstCard.id) : '';
          const cardQrToken = firstCard ? String(firstCard.qrToken ?? '') : '';
          return (
            <div className="space-y-4 border-t border-white/10 pt-4 text-xs">
              {cardQrToken && (
                <div className="rounded-xl border border-emerald-400/25 bg-[#080F1D]/85 p-3.5 text-center space-y-2.5">
                  <div className="flex justify-center">
                    <QrCodeDisplay
                      value={buildDirectCardWalletUrl(cardQrToken)}
                      size={130}
                      downloadName={`${String(firstCard?.cardNumber ?? 'card')}-wallet-qr.png`}
                      lightSurface
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(buildDirectCardWalletUrl(cardQrToken), 'Wallet link')}
                    className="btn-press inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-white cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    Copy Wallet Link
                  </button>
                </div>
              )}

              {/* Reset 6-digit PIN */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!/^\d{6}$/.test(resetPinVal.trim())) {
                    notify('err', 'PIN must be exactly 6 digits.');
                    return;
                  }
                  try {
                    await apiRequest(`/api/scanner/customers/${custId}/pin`, {
                      method: 'PATCH',
                      body: JSON.stringify({ securityPin: resetPinVal.trim() }),
                    }, 'staff');
                    haptics.success();
                    notify('ok', 'Customer 6-digit security PIN updated.');
                    setResetPinVal('');
                    void loadCustomers(custQuery);
                  } catch (err) {
                    haptics.error();
                    notify('err', err instanceof Error ? err.message : 'Unable to update PIN.');
                  }
                }}
                className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3 space-y-2"
              >
                <p className="font-semibold text-amber-200">Reset 6-Digit Security PIN</p>
                <div className="flex gap-1.5">
                  <input
                    maxLength={6}
                    inputMode="numeric"
                    value={resetPinVal}
                    onChange={(e) => setResetPinVal(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="New 6-digit PIN"
                    className="flex-1 rounded border border-white/15 bg-[#080F1D] px-2.5 py-1.5 font-mono text-white tracking-widest"
                  />
                  <button
                    type="button"
                    onClick={() => setResetPinVal(generateSixDigitPin())}
                    className="rounded border border-amber-400/35 px-2 py-1.5 text-[10px] text-amber-200 cursor-pointer"
                  >
                    Auto
                  </button>
                  <button type="submit" className="rounded bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 cursor-pointer">
                    Set
                  </button>
                </div>
              </form>

              {/* Add Stamp */}
              {cardId && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiRequest(`/api/scanner/customers/${custId}/stamps`, {
                        method: 'POST',
                        body: JSON.stringify({
                          cardId,
                          stamps: Math.max(1, Math.min(maxStampsPerScan, Number(addStampForm.stamps) || 1)),
                          purchaseAmountInr: Number(addStampForm.billAmount) || 0,
                          billReference: addStampForm.billRef,
                        }),
                      }, 'staff');
                      haptics.success();
                      notify('ok', 'Stamp added & card updated.');
                      setAddStampForm({ stamps: 1, billAmount: '', billRef: '' });
                      await loadCardStamps(cardId);
                      await loadRecent();
                      void loadCustomers(custQuery);
                    } catch (err) {
                      haptics.error();
                      notify('err', err instanceof Error ? err.message : 'Unable to add stamp.');
                    }
                  }}
                  className="rounded-xl border border-white/10 bg-[#080F1D]/80 p-3 space-y-2"
                >
                  <p className="font-semibold text-white">Add Stamps (max {maxStampsPerScan})</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={maxStampsPerScan}
                      value={addStampForm.stamps}
                      onChange={(e) => setAddStampForm({ ...addStampForm, stamps: Number(e.target.value) || 1 })}
                      className="rounded border border-white/15 bg-[#16171B] px-2 py-1.5 font-mono text-white"
                    />
                    <input
                      type="number"
                      value={addStampForm.billAmount}
                      onChange={(e) => setAddStampForm({ ...addStampForm, billAmount: e.target.value })}
                      placeholder="Bill ₹"
                      className="rounded border border-white/15 bg-[#16171B] px-2 py-1.5 font-mono text-white"
                    />
                    <input
                      type="text"
                      value={addStampForm.billRef}
                      onChange={(e) => setAddStampForm({ ...addStampForm, billRef: e.target.value })}
                      placeholder="Receipt"
                      className="rounded border border-white/15 bg-[#16171B] px-2 py-1.5 font-mono text-white"
                    />
                  </div>
                  <button type="submit" className="w-full rounded bg-white py-2 text-[11px] font-semibold text-slate-950 cursor-pointer">
                    + Add {addStampForm.stamps} Stamp{addStampForm.stamps > 1 ? 's' : ''}
                  </button>
                </form>
              )}

              {/* Stamp history with edit / delete */}
              <div className="space-y-2">
                <p className="font-semibold text-slate-300">Stamp History (Edit / Delete)</p>
                {activeCardStamps.length === 0 ? (
                  <p className="text-[11px] text-slate-500">No stamps recorded on this card yet.</p>
                ) : (
                  activeCardStamps.map((s) => (
                    <div key={s.id} className="rounded-lg border border-white/8 bg-[#080F1D]/60 p-2.5">
                      {editingTxId === s.id ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={maxStampsPerScan}
                              value={editTxForm.stampsDelta}
                              onChange={(e) => setEditTxForm({ ...editTxForm, stampsDelta: Number(e.target.value) || 1 })}
                              className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                            />
                            <input
                              type="number"
                              value={editTxForm.purchaseAmountInr}
                              onChange={(e) => setEditTxForm({ ...editTxForm, purchaseAmountInr: e.target.value })}
                              placeholder="Bill ₹"
                              className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                            />
                            <input
                              type="text"
                              value={editTxForm.billReference}
                              onChange={(e) => setEditTxForm({ ...editTxForm, billReference: e.target.value })}
                              placeholder="Ref"
                              className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void saveStampEdit(s.id, cardId)}
                              className="rounded bg-emerald-400 px-2.5 py-1 text-[10px] font-bold text-slate-950 cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTxId(null)}
                              className="rounded border border-white/15 px-2.5 py-1 text-[10px] text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-mono text-emerald-300">+{s.stampsDelta} stamp{s.stampsDelta > 1 ? 's' : ''}</p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {s.referenceCode} · {formatInr(s.purchaseAmountInr)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Edit stamp"
                              onClick={() => {
                                setEditingTxId(s.id);
                                setEditTxForm({
                                  stampsDelta: s.stampsDelta,
                                  purchaseAmountInr: String(s.purchaseAmountInr ?? 0),
                                  billReference: s.billReference || '',
                                });
                              }}
                              className="rounded border border-white/15 p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete stamp"
                              onClick={() => {
                                haptics.warning();
                                setPendingDeleteStamp({
                                  txId: s.id,
                                  cardIdToReload: cardId,
                                  label: `+${s.stampsDelta} stamp${s.stampsDelta > 1 ? 's' : ''} (${s.referenceCode})`,
                                });
                              }}
                              className="rounded border border-red-400/25 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </SpringSheet>

      {celebration && (
        <SuccessCelebration
          title={celebration.title}
          subtitle={celebration.subtitle}
          onDone={() => setCelebration(null)}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteStamp)}
        title="Delete this stamp entry?"
        description={
          pendingDeleteStamp
            ? `Are you sure you want to permanently delete ${pendingDeleteStamp.label}? The customer's stamp balance will be recalculated automatically.`
            : ''
        }
        confirmLabel="Confirm Delete"
        busy={deleteBusy}
        onCancel={() => setPendingDeleteStamp(null)}
        onConfirm={() => {
          if (pendingDeleteStamp) {
            void deleteStampTx(pendingDeleteStamp.txId, pendingDeleteStamp.cardIdToReload);
          }
        }}
      />

      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
