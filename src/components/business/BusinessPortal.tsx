import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Building2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  UserCog,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  apiRequest,
  createIdempotencyKey,
  downloadAuthenticatedCsv,
  formatDate,
  formatDateTime,
  formatInr,
  getAuthToken,
  setAuthToken,
} from '../../lib/api';
import { DigitalLoyaltyCard } from '../DigitalLoyaltyCard';
import { QrCodeDisplay } from '../QrCodeDisplay';
import { QrCameraScanner } from '../QrCameraScanner';
import { haptics } from '../../lib/haptics';
import { buildDirectCardWalletUrl, buildJoinWalletUrl } from '../../lib/walletUrl';
import { AnimatedBackdrop } from '../ui/AnimatedBackdrop';
import {
  AnimatedNumber,
  ConfirmDeleteModal,
  EmptyState,
  FieldError,
  KpiSkeletonGrid,
  SpringSheet,
  SuccessCelebration,
  TableSkeleton,
  ToastHost,
  type ToastNotice,
} from '../ui/MotionPrimitives';
import type {
  BusinessRecord,
  LoyaltyProgram,
  NotificationItem,
  PortalView,
  StaffMember,
  SubscriptionPlan,
} from '../../types';

interface BusinessPortalProps {
  walletBaseUrl?: string;
  contactPhone?: string;
  plans: SubscriptionPlan[];
  onNavigate: (view: PortalView, opts?: { section?: string }) => void;
}

type BizTab =
  | 'overview'
  | 'scanner'
  | 'qr'
  | 'customers'
  | 'programs'
  | 'staff'
  | 'reports'
  | 'profile';

function generateSixDigitPin(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export function BusinessPortal({
  walletBaseUrl,
  contactPhone,
  onNavigate,
}: BusinessPortalProps) {
  const [authed, setAuthed] = useState(Boolean(getAuthToken('business')));
  // Business ID + Password Login state (issued by Super Admin, no OTP)
  const [loginBusinessCode, setLoginBusinessCode] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [bizCodeError, setBizCodeError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Dashboard state
  const [tab, setTab] = useState<BizTab>('overview');
  const [biz, setBiz] = useState<BusinessRecord | null>(null);
  const [stats, setStats] = useState({
    totalCustomers: 0,
    newCustomers30d: 0,
    activeCards: 0,
    totalStamps: 0,
    rewardsRedeemed: 0,
    trackedSalesInr: 0,
  });
  const [monthlySeries, setMonthlySeries] = useState<
    Array<{ label: string; stamps: number; redemptions: number }>
  >([]);
  const [recentStamps, setRecentStamps] = useState<Array<Record<string, unknown>>>([]);
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [custSearch, setCustSearch] = useState('');
  const [selectedCustDetail, setSelectedCustDetail] = useState<Record<string, unknown> | null>(null);
  const [newCustForm, setNewCustForm] = useState({ fullName: '', phone: '', securityPin: '', programId: '' });
  const [issuedCardPreview, setIssuedCardPreview] = useState<{
    fullName: string;
    phone: string;
    securityPin: string;
    qrToken: string;
    cardNumber: string;
  } | null>(null);
  const [resetCustPin, setResetCustPin] = useState('');
  const [addStampForm, setAddStampForm] = useState({
    cardId: '',
    stamps: 1,
    purchaseAmountInr: '',
    billReference: '',
    note: '',
  });
  const [editingStampId, setEditingStampId] = useState<string | null>(null);
  const [editStampForm, setEditStampForm] = useState({
    stampsDelta: 1,
    purchaseAmountInr: '',
    billReference: '',
    note: '',
  });
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [editProgramForm, setEditProgramForm] = useState({
    name: '',
    rewardTitle: '',
    stampsRequired: 9,
    stampIcon: 'coffee',
    cardBackground: 'obsidian',
    expiryDays: 180,
  });

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [resetStaffId, setResetStaffId] = useState<string | null>(null);
  const [resetStaffPw, setResetStaffPw] = useState('');
  const [newStaff, setNewStaff] = useState({
    staffName: '',
    staffCode: '',
    phone: '',
    role: 'staff' as 'manager' | 'staff',
    pin: '',
    canIssueStamps: true,
    canRedeemRewards: true,
    canViewCustomers: true,
    canManagePrograms: false,
  });

  const [programForm, setProgramForm] = useState({
    name: '',
    stampsRequired: 9,
    rewardTitle: '',
    rewardDescription: '',
    stampIcon: 'coffee',
    cardBackground: 'obsidian',
    expiryDays: 180,
    isDefault: true,
  });

  const [txData, setTxData] = useState<{
    stamps: Array<Record<string, unknown>>;
    redemptions: Array<Record<string, unknown>>;
  }>({ stamps: [], redemptions: [] });

  const [notifs, setNotifs] = useState<NotificationItem[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);

  // Scanner state inside business portal
  const [scanToken, setScanToken] = useState('');
  const [scanned, setScanned] = useState<Record<string, unknown> | null>(null);
  const [scanAmount, setScanAmount] = useState('');
  const [scanBill, setScanBill] = useState('');
  const [scanCount, setScanCount] = useState(1);
  const [stampFlash, setStampFlash] = useState(false);
  const [celebration, setCelebration] = useState<{ title: string; subtitle?: string } | null>(null);
  const [loadingTab, setLoadingTab] = useState(false);
  const [staffPinError, setStaffPinError] = useState('');

  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const notify = useCallback(
    (type: 'ok' | 'err', text: string, opts?: { undoLabel?: string; onUndo?: () => void }) => {
      setNotice({ id: Date.now(), type, text, undoLabel: opts?.undoLabel, onUndo: opts?.onUndo });
    },
    [],
  );

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'program' | 'stamp';
    id: string;
    title: string;
    description: string;
    custId?: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Public self-registration is managed by Super Admin

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest<{
        business: BusinessRecord;
        stats: typeof stats;
        monthlySeries: typeof monthlySeries;
        recentStamps: Array<Record<string, unknown>>;
        programs: LoyaltyProgram[];
      }>('/api/business/dashboard', {}, 'business');
      setBiz(res.business);
      setStats(res.stats);
      setMonthlySeries(res.monthlySeries);
      setRecentStamps(res.recentStamps);
      setPrograms(res.programs);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Unable to load dashboard.');
    }
  }, []);

  const loadTab = useCallback(async (t: BizTab) => {
    setLoadingTab(true);
    try {
      if (t === 'overview' || t === 'qr' || t === 'profile') {
        await loadDashboard();
      }
      if (t === 'customers') {
        const [custRes, progRes] = await Promise.all([
          apiRequest<{ customers: Array<Record<string, unknown>> }>(
            `/api/business/customers?q=${encodeURIComponent(custSearch)}`,
            {},
            'business',
          ),
          apiRequest<{ programs: LoyaltyProgram[] }>('/api/business/programs', {}, 'business'),
        ]);
        setCustomers(custRes.customers);
        setPrograms(progRes.programs);
      }
      if (t === 'programs') {
        const res = await apiRequest<{ programs: LoyaltyProgram[] }>('/api/business/programs', {}, 'business');
        setPrograms(res.programs);
      }
      if (t === 'staff') {
        const res = await apiRequest<{ staff: StaffMember[] }>('/api/business/staff', {}, 'business');
        setStaffList(res.staff);
      }
      if (t === 'reports') {
        const res = await apiRequest<{
          stamps: Array<Record<string, unknown>>;
          redemptions: Array<Record<string, unknown>>;
        }>('/api/business/transactions', {}, 'business');
        setTxData(res);
      }
      const nRes = await apiRequest<{ notifications: NotificationItem[] }>(
        '/api/business/notifications',
        {},
        'business',
      );
      setNotifs(nRes.notifications);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to load data.');
    } finally {
      setLoadingTab(false);
    }
  }, [custSearch, loadDashboard, notify]);

  useEffect(() => {
    if (authed) void loadTab(tab);
  }, [authed, tab, loadTab]);

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 400_000) {
      notify('err', 'Please choose an image smaller than 400 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && authed && biz) {
        setBiz({ ...biz, logoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBusinessLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = loginBusinessCode.trim().toUpperCase();
    let invalid = false;
    if (code.length < 3) {
      setBizCodeError('Enter your Business ID assigned by Super Admin (e.g. MNP-XXXXXX).');
      invalid = true;
    } else {
      setBizCodeError('');
    }
    if (loginPassword.length < 4) {
      setPasswordError('Enter your business login password.');
      invalid = true;
    } else {
      setPasswordError('');
    }
    if (invalid) {
      haptics.warning();
      return;
    }

    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/business/login', {
        method: 'POST',
        body: JSON.stringify({ businessCode: code, password: loginPassword }),
      });
      haptics.success();
      setAuthToken('business', res.token);
      setLoginPassword('');
      setAuthed(true);
    } catch (err) {
      haptics.error();
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed. Check your Business ID and password.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Account registration is performed by MNPROJECTS Super Admin

  const handleResolveQr = async (raw: string) => {
    try {
      setScanToken(raw);
      const res = await apiRequest<Record<string, unknown>>(
        '/api/scanner/resolve',
        { method: 'POST', body: JSON.stringify({ qrToken: raw }) },
        'business',
      );
      const maxAllowed = Number(res.maxStampsPerScan ?? biz?.maxStampsPerScan ?? 5);
      setScanCount((c) => Math.max(1, Math.min(maxAllowed, c)));
      haptics.success();
      setScanned(res);
    } catch (err) {
      haptics.error();
      setScanned(null);
      notify('err', err instanceof Error ? err.message : 'Invalid QR code.');
    }
  };

  const handleAwardStamp = async () => {
    if (!scanToken) return;
    try {
      const res = await apiRequest<{ newlyUnlocked: number; rewardTitle: string }>(
        '/api/scanner/stamp',
        {
          method: 'POST',
          body: JSON.stringify({
            qrToken: scanToken,
            stamps: scanCount,
            purchaseAmountInr: Number(scanAmount) || 0,
            billReference: scanBill,
            idempotencyKey: createIdempotencyKey(),
          }),
        },
        'business',
      );
      haptics.success();
      setStampFlash(true);
      window.setTimeout(() => setStampFlash(false), 1100);
      if (res.newlyUnlocked > 0) {
        setCelebration({
          title: 'Reward Unlocked',
          subtitle: `${res.rewardTitle} is now ready to redeem.`,
        });
        notify('ok', `Stamp issued & reward unlocked (${res.rewardTitle})!`);
      } else {
        setCelebration({
          title: `${scanCount} Stamp${scanCount > 1 ? 's' : ''} Awarded`,
          subtitle: 'Customer loyalty card updated instantly.',
        });
        notify('ok', `${scanCount} stamp(s) awarded successfully.`);
      }
      setScanAmount('');
      setScanBill('');
      await handleResolveQr(scanToken);
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Failed to issue stamp.');
    }
  };

  const handleRedeem = async () => {
    if (!scanToken) return;
    try {
      await apiRequest(
        '/api/scanner/redeem',
        {
          method: 'POST',
          body: JSON.stringify({
            qrToken: scanToken,
            idempotencyKey: createIdempotencyKey(),
          }),
        },
        'business',
      );
      haptics.success();
      setCelebration({
        title: 'Reward Redeemed',
        subtitle: 'Logged and deducted from the customer card.',
      });
      notify('ok', 'Reward redeemed successfully.');
      await handleResolveQr(scanToken);
    } catch (err) {
      haptics.error();
      notify('err', err instanceof Error ? err.message : 'Failed to redeem reward.');
    }
  };

  const reloadCustomerDetail = async (custId: string) => {
    const res = await apiRequest<Record<string, unknown>>(
      `/api/business/customers/${custId}`,
      {},
      'business',
    );
    setSelectedCustDetail(res);
  };

  const enrollUrl = biz
    ? buildJoinWalletUrl(biz.businessQrToken, walletBaseUrl)
    : '';

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      haptics.success();
      notify('ok', `${label} copied to clipboard.`);
    } catch {
      notify('err', 'Could not copy automatically. Select and copy the link manually.');
    }
  };

  if (!authed) {
    return (
      <div className="relative min-h-screen px-5 py-10 text-white">
        <AnimatedBackdrop variant="portal" />
        <div className="mx-auto max-w-md pt-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="mb-8 inline-flex items-center gap-2 text-xs text-slate-300 hover:text-emerald-300 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to MNPROJECTS LOYALTY
          </button>

          <div className="rounded-2xl border border-slate-300/18 bg-[#0C1322]/85 p-7 shadow-2xl backdrop-blur-xl sm:p-8 animate-fade-up">
            <div className="border-b border-white/10 pb-5">
              <h1 className="font-display text-xl font-bold text-white">Business Owner Login</h1>
              <p className="mt-1 text-xs text-slate-300">
                Sign in with the Business ID and password issued by MNPROJECTS Super Admin.
              </p>
            </div>

            <form noValidate onSubmit={handleBusinessLogin} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Business ID</label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  value={loginBusinessCode}
                  onChange={(e) => {
                    setLoginBusinessCode(e.target.value.toUpperCase());
                    if (bizCodeError) setBizCodeError('');
                  }}
                  placeholder="MNP-XXXXXX"
                  className={`w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 font-mono text-sm text-white transition-colors focus:outline-none ${
                    bizCodeError ? 'border-red-500/70' : 'border-white/12 focus:border-emerald-400'
                  }`}
                />
                <FieldError message={bizCodeError} />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Password</label>
                <div className="relative">
                  <input
                    required
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                    placeholder="Enter your password"
                    className={`w-full rounded-lg border bg-[#16171B] px-3.5 py-2.5 pr-10 text-sm text-white transition-colors focus:outline-none ${
                      passwordError ? 'border-red-500/70' : 'border-white/12 focus:border-emerald-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <FieldError message={passwordError} />
              </div>

              {authError && <p className="text-xs text-red-400">{authError}</p>}

              <button
                type="submit"
                disabled={authBusy}
                className="animated-cta btn-press w-full rounded-lg py-3 text-sm font-bold text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                {authBusy ? 'Signing in...' : 'Sign In to Dashboard'}
              </button>

              <div className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-500/8 p-3.5 text-center text-xs text-slate-300">
                Need your Business ID &amp; password?{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('landing', { section: 'enquiry' })}
                  className="font-semibold text-emerald-300 underline-offset-4 hover:underline cursor-pointer"
                >
                  Submit an enquiry
                </button>{' '}
                and our Super Admin will register your store and share your login credentials.
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const NAV: Array<{ id: BizTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'scanner', label: 'QR Scanner', icon: ScanLine },
    { id: 'qr', label: 'Store QR Code', icon: QrCode },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'programs', label: 'Loyalty Cards', icon: CreditCard },
    { id: 'staff', label: 'Staff Access', icon: UserCog },
    { id: 'reports', label: 'Reports & CSV', icon: Download },
    { id: 'profile', label: 'Profile', icon: Building2 },
  ];

  const unreadCount = notifs.filter((n) => !n.isRead).length;

  return (
    <div className="relative flex min-h-screen text-slate-100">
      <AnimatedBackdrop variant="portal" />
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-300/12 bg-[#080E1B]/85 p-5 backdrop-blur-xl lg:flex">
        <p className="truncate font-display text-base font-bold text-white">{biz?.name || 'Business'}</p>
        <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{biz?.businessCode}</p>
        <nav className="mt-7 flex-1 space-y-1">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                haptics.tap();
                setTab(id);
              }}
              className={`btn-press flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-200 cursor-pointer ${
                tab === id ? 'bg-white text-zinc-950' : 'text-zinc-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={async () => {
            await apiRequest('/api/auth/logout', { method: 'POST' }, 'business').catch(() => {});
            setAuthToken('business', null);
            setAuthed(false);
          }}
          className="mt-5 flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 hover:text-white cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-300/12 bg-[#070B14]/82 px-5 py-3.5 backdrop-blur-xl lg:px-8">
          <div className="text-xs text-zinc-400 truncate">
            {biz?.name} / {NAV.find((n) => n.id === tab)?.label}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setShowNotifs((v) => !v);
                if (unreadCount > 0) {
                  await apiRequest('/api/business/notifications/read', { method: 'POST' }, 'business');
                  setNotifs((prev) => prev.map((n) => ({ ...n, isRead: true })));
                }
              }}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              {unreadCount > 0 && <span className="font-mono text-[11px]">{unreadCount}</span>}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-zinc-300 hover:text-white cursor-pointer"
            >
              Site
            </button>
          </div>
        </header>

        {/* Mobile nav */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/8 px-4 py-2.5 lg:hidden">
          {NAV.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs whitespace-nowrap shrink-0 ${
                tab === id ? 'bg-white text-zinc-950 font-semibold' : 'bg-white/5 text-zinc-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {showNotifs && (
          <div className="mx-5 mt-4 rounded-xl border border-white/15 bg-[#121316] p-4 shadow-2xl lg:mx-8 animate-spring-pop">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-white">Notifications</p>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setShowNotifs(false);
                }}
                className="text-zinc-500 transition-colors hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {notifs.length === 0 ? (
                <p className="text-zinc-500">No notifications yet.</p>
              ) : (
                notifs.slice(0, 6).map((n) => (
                  <div key={n.id} className="border-t border-white/8 pt-2">
                    <p className="font-medium text-zinc-200">{n.title}</p>
                    <p className="text-zinc-400">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        <main className="mx-auto max-w-6xl px-5 py-7 lg:px-8">
          {tab === 'overview' && (
            <div key="overview" className="space-y-7 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">{biz?.name}</h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    ID {biz?.businessCode} · {biz?.category} · Plan: <span className="capitalize">{biz?.planCode}</span>
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      setTab('scanner');
                    }}
                    className="btn-press inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                  >
                    <ScanLine className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Scan Customer QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      setTab('qr');
                    }}
                    className="btn-press rounded-lg border border-white/15 px-4 py-2 text-xs text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    Store QR
                  </button>
                </div>
              </div>

              {loadingTab && !biz ? (
                <>
                  <KpiSkeletonGrid count={6} cols="md:grid-cols-3 lg:grid-cols-6" />
                  <TableSkeleton rows={5} columns={4} />
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
                    {[
                      { label: 'Total Customers', value: stats.totalCustomers },
                      { label: 'New (30d)', value: stats.newCustomers30d },
                      { label: 'Active Cards', value: stats.activeCards },
                      { label: 'Stamps Issued', value: stats.totalStamps },
                      { label: 'Rewards Redeemed', value: stats.rewardsRedeemed },
                      { label: 'Tracked Sales', value: stats.trackedSalesInr, isCurrency: true },
                    ].map((k) => (
                      <div key={k.label} className="card-lift rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-4">
                        <p className="text-[11px] text-zinc-400">{k.label}</p>
                        <p className="mt-1.5 font-display text-xl font-bold text-white tabular-nums">
                          <AnimatedNumber
                            value={k.value}
                            format={k.isCurrency ? formatInr : undefined}
                          />
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* My Business Details summary card with immediate Edit access */}
                  {biz && (
                    <div className="rounded-2xl border border-emerald-400/20 bg-[#0C1322]/82 p-5 backdrop-blur-xl">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {biz.logoUrl ? (
                            <img
                              src={biz.logoUrl}
                              alt={biz.name}
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 rounded-xl border border-white/15 object-cover bg-slate-900 shrink-0"
                            />
                          ) : (
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/25 bg-gradient-to-br from-emerald-500/20 to-sky-500/20 font-display text-sm font-bold text-emerald-200 shrink-0">
                              {biz.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                              My Business Details
                            </p>
                            <h3 className="truncate font-display text-lg font-bold text-white">
                              {biz.name}
                            </h3>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            haptics.tap();
                            setTab('profile');
                          }}
                          className="btn-press rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          Edit Details
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-white/8 pt-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
                        <div>
                          <p className="text-slate-400">Owner</p>
                          <p className="mt-0.5 truncate font-medium text-white">{biz.ownerName}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Mobile</p>
                          <p className="mt-0.5 font-mono text-white">{biz.phone}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Category</p>
                          <p className="mt-0.5 font-medium text-white">{biz.category}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">City</p>
                          <p className="mt-0.5 truncate text-slate-200">{biz.city || 'Not set'}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Card Finish</p>
                          <p className="mt-0.5 capitalize text-sky-200">{biz.cardTheme}</p>
                        </div>
                        <div>
                          <p className="text-slate-400">Max Stamps / Scan</p>
                          <p className="mt-0.5 font-mono font-semibold text-amber-300">
                            {biz.maxStampsPerScan ?? 5} (Admin set)
                          </p>
                        </div>
                      </div>
                      <p className="mt-3 text-xs text-slate-400">
                        Address: <span className="text-slate-200">{biz.address}</span>
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6 lg:col-span-2">
                      <h3 className="font-display text-sm font-semibold text-white">Monthly Activity</h3>
                      <div className="mt-4 h-60 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={monthlySeries}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis dataKey="label" stroke="#71717A" fontSize={11} />
                            <YAxis stroke="#71717A" fontSize={11} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#121316',
                                border: '1px solid rgba(255,255,255,0.12)',
                                borderRadius: '8px',
                                fontSize: '12px',
                              }}
                            />
                            <Bar dataKey="stamps" fill="#10B981" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="redemptions" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                      <h3 className="font-display text-sm font-semibold text-white">Recent Stamps</h3>
                      <div className="mt-4 space-y-3 text-xs">
                        {recentStamps.length === 0 ? (
                          <EmptyState
                            illustration="cards"
                            title="No stamps yet"
                            description="Scan a customer QR pass to issue your first stamp."
                          />
                        ) : (
                          recentStamps.slice(0, 6).map((s) => (
                            <div key={String(s.id)} className="flex justify-between border-b border-white/6 pb-2 transition-colors hover:bg-white/[0.02]">
                              <div>
                                <p className="font-medium text-zinc-200">{String(s.customerName)}</p>
                                <p className="text-[11px] text-zinc-500">{String(s.issuedByName)}</p>
                              </div>
                              <span className="font-mono text-white tabular-nums">+{String(s.stampsDelta)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'scanner' && (
            <div key="scanner" className="grid grid-cols-1 gap-6 lg:grid-cols-2 animate-fade-up">
              <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                <h2 className="font-display text-lg font-bold text-white">Scan Customer QR Pass</h2>
                <p className="mt-1 mb-5 text-xs text-zinc-400">
                  Verifies opaque tokens securely on the server and prevents duplicate stamps.
                </p>
                <QrCameraScanner onScan={(txt) => void handleResolveQr(txt)} />
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                <h3 className="font-display text-lg font-bold text-white">Customer Verification</h3>
                {!scanned ? (
                  <div className="mt-5">
                    <EmptyState
                      illustration="cards"
                      title="Ready to scan"
                      description="Scan a customer’s personal QR code to inspect their loyalty card and award stamps."
                    />
                  </div>
                ) : (
                  (() => {
                    const card = scanned.card as Record<string, unknown>;
                    const cust = scanned.customer as Record<string, unknown>;
                    const prog = scanned.program as Record<string, unknown>;
                    const maxStampsAllowed = Math.max(
                      1,
                      Math.min(25, Number(scanned.maxStampsPerScan ?? biz?.maxStampsPerScan ?? 5)),
                    );
                    const quickCounts = Array.from(
                      { length: Math.min(maxStampsAllowed, 10) },
                      (_, i) => i + 1,
                    );
                    return (
                      <div className="mt-5 space-y-5 animate-fade-up">
                        <DigitalLoyaltyCard
                          businessName={biz?.name || ''}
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
                            Max allowed per scan: <span className="font-mono font-bold text-white">{maxStampsAllowed}</span> (set by Super Admin — choose 1 to {maxStampsAllowed})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {quickCounts.map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => {
                                  haptics.tap();
                                  setScanCount(n);
                                }}
                                className={`btn-press h-8 w-8 rounded-lg font-mono text-xs font-bold cursor-pointer ${
                                  scanCount === n
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'border border-white/15 bg-[#0C1322] text-slate-200 hover:bg-white/10'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3 text-xs">
                          <label>
                            <span className="text-zinc-400">Stamps (max {maxStampsAllowed})</span>
                            <input
                              type="number"
                              min={1}
                              max={maxStampsAllowed}
                              value={scanCount}
                              onChange={(e) =>
                                setScanCount(Math.max(1, Math.min(maxStampsAllowed, Number(e.target.value) || 1)))
                              }
                              className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white transition-colors focus:border-white/40 focus:outline-none"
                            />
                          </label>
                          <label>
                            <span className="text-zinc-400">Bill (₹)</span>
                            <input
                              type="number"
                              value={scanAmount}
                              onChange={(e) => setScanAmount(e.target.value)}
                              placeholder="350"
                              className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white transition-colors focus:border-white/40 focus:outline-none"
                            />
                          </label>
                          <label>
                            <span className="text-zinc-400">Bill Ref</span>
                            <input
                              type="text"
                              value={scanBill}
                              onChange={(e) => setScanBill(e.target.value)}
                              placeholder="INV-42"
                              className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-white transition-colors focus:border-white/40 focus:outline-none"
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleAwardStamp()}
                            className="btn-press flex-1 rounded-lg bg-white py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                          >
                            Award {scanCount} Stamp{scanCount > 1 ? 's' : ''}
                          </button>
                          {Number(card.rewardsAvailable) > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleRedeem()}
                              className="btn-press flex-1 rounded-lg border border-white/30 bg-white/10 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
                            >
                              Redeem Reward ({String(card.rewardsAvailable)})
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {tab === 'qr' && biz && (
            <div className="mx-auto max-w-2xl rounded-2xl border border-slate-300/15 bg-[#0C1322]/82 p-8 text-center backdrop-blur-xl">
              <h2 className="font-display text-2xl font-bold text-white">
                Store Counter QR Code
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                Scanning this QR opens the separate, standalone Customer Wallet website directly —
                customers enroll once and carry {biz.name}&apos;s pass in their mobile browser.
              </p>
              <div className="mt-8 flex justify-center">
                <QrCodeDisplay
                  value={enrollUrl}
                  size={240}
                  downloadName={`${biz.slug}-loyalty-qr.png`}
                  label={`Business Code: ${biz.businessCode}`}
                />
              </div>
              <div className="mt-6 rounded-xl border border-white/10 bg-[#080F1D] px-4 py-3 font-mono text-xs text-sky-200 break-all">
                {enrollUrl}
              </div>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void copyToClipboard(enrollUrl, 'External wallet QR link')}
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-4 py-2 text-xs font-medium text-white hover:bg-white/15 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Wallet Link
                </button>
                <a
                  href={enrollUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Preview External Wallet
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiRequest<{ businessQrToken: string }>(
                      '/api/business/qr/rotate',
                      { method: 'POST' },
                      'business',
                    );
                    setBiz({ ...biz, businessQrToken: res.businessQrToken });
                    notify('ok', 'Old QR revoked and new store QR issued.');
                  }}
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-4 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate QR Token
                </button>
              </div>
            </div>
          )}

          {tab === 'customers' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-white">Customers</h2>
                <div className="flex gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      value={custSearch}
                      onChange={(e) => setCustSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void loadTab('customers')}
                      placeholder="Search name or mobile..."
                      className="rounded-lg border border-white/12 bg-[#121316] pl-8 pr-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void downloadAuthenticatedCsv('/api/business/export/customers', 'customers.csv', 'business')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs text-white hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!/^\d{6}$/.test(newCustForm.securityPin.trim())) {
                    notify('err', 'Enter a 6-digit security PIN (or tap Auto) for the customer.');
                    return;
                  }
                  try {
                    const res = await apiRequest<{
                      cust: { fullName: string; phone: string };
                      card: { cardNumber: string };
                      qrToken: string;
                    }>('/api/business/customers', {
                      method: 'POST',
                      body: JSON.stringify({
                        fullName: newCustForm.fullName,
                        phone: newCustForm.phone,
                        securityPin: newCustForm.securityPin.trim(),
                        ...(newCustForm.programId ? { programId: newCustForm.programId } : {}),
                      }),
                    }, 'business');
                    haptics.success();
                    setIssuedCardPreview({
                      fullName: res.cust.fullName,
                      phone: res.cust.phone,
                      securityPin: newCustForm.securityPin.trim(),
                      qrToken: res.qrToken,
                      cardNumber: res.card.cardNumber,
                    });
                    setNewCustForm({ fullName: '', phone: '', securityPin: '', programId: newCustForm.programId });
                    notify('ok', 'Stamp card issued with 6-digit security PIN.');
                    void loadTab('customers');
                  } catch (err) {
                    haptics.error();
                    notify('err', err instanceof Error ? err.message : 'Unable to issue card.');
                  }
                }}
                className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-4"
              >
                <label className="flex-1 min-w-[160px] text-[11px] text-zinc-400">
                  Customer Name
                  <input
                    required
                    value={newCustForm.fullName}
                    onChange={(e) => setNewCustForm({ ...newCustForm, fullName: e.target.value })}
                    placeholder="Full name"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white"
                  />
                </label>
                <label className="w-40 text-[11px] text-zinc-400">
                  Mobile Number
                  <input
                    required
                    value={newCustForm.phone}
                    onChange={(e) => setNewCustForm({ ...newCustForm, phone: e.target.value })}
                    placeholder="10-digit mobile"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white"
                  />
                </label>
                {programs.length > 0 && (
                  <label className="w-44 text-[11px] text-zinc-400">
                    Card Program
                    <select
                      value={newCustForm.programId}
                      onChange={(e) => setNewCustForm({ ...newCustForm, programId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-white/12 bg-[#16171B] px-2.5 py-2 text-xs text-white"
                    >
                      <option value="">Default Card</option>
                      {programs.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="w-44 text-[11px] text-zinc-400">
                  6-Digit Security PIN
                  <div className="mt-1 flex gap-1.5">
                    <input
                      required
                      maxLength={6}
                      inputMode="numeric"
                      value={newCustForm.securityPin}
                      onChange={(e) =>
                        setNewCustForm({ ...newCustForm, securityPin: e.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      placeholder="6 digits"
                      className="w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white tracking-widest"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        setNewCustForm({ ...newCustForm, securityPin: generateSixDigitPin() });
                      }}
                      className="rounded-lg border border-amber-400/35 bg-amber-500/12 px-2.5 py-2 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                    >
                      Auto
                    </button>
                  </div>
                </label>
                <button
                  type="submit"
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Issue Card
                </button>
              </form>

              {issuedCardPreview && (
                <div className="flex flex-col gap-4 rounded-xl border border-emerald-400/35 bg-emerald-500/8 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                      <ShieldCheck className="h-4 w-4" />
                      Card Issued — Share With Customer Once
                    </p>
                    <p className="text-sm font-semibold text-white">
                      {issuedCardPreview.fullName} <span className="font-mono text-xs text-slate-400">({issuedCardPreview.phone})</span>
                    </p>
                    <p className="text-xs text-slate-300">
                      Personal 6-Digit Security PIN:{' '}
                      <span className="rounded bg-[#080F1D] px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-amber-300">
                        {issuedCardPreview.securityPin}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard(
                            buildDirectCardWalletUrl(issuedCardPreview.qrToken, walletBaseUrl),
                            'Customer wallet link',
                          )
                        }
                        className="btn-press inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] text-white cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        Copy Wallet Link
                      </button>
                      <button
                        type="button"
                        onClick={() => setIssuedCardPreview(null)}
                        className="rounded-lg px-3 py-1.5 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                  {issuedCardPreview.qrToken && (
                    <QrCodeDisplay
                      value={buildDirectCardWalletUrl(issuedCardPreview.qrToken, walletBaseUrl)}
                      size={128}
                      downloadName={`${issuedCardPreview.cardNumber}-wallet-qr.png`}
                      lightSurface
                    />
                  )}
                </div>
              )}

              {loadingTab && customers.length === 0 ? (
                <TableSkeleton rows={5} columns={6} />
              ) : customers.length === 0 ? (
                <EmptyState
                  illustration="cards"
                  title="No customers yet"
                  description="Issue a personal stamp card above with the customer’s 6-digit security PIN."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-zinc-500">
                      <tr>
                        <th className="px-5 py-3">Name</th>
                        <th className="px-5 py-3">ID</th>
                        <th className="px-5 py-3">Mobile</th>
                        <th className="px-5 py-3">Security PIN</th>
                        <th className="px-5 py-3 text-right">Visits</th>
                        <th className="px-5 py-3 text-right">Manage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {customers.map((c) => (
                        <tr key={String(c.id)} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-5 py-3 font-medium text-white">{String(c.fullName)}</td>
                          <td className="px-5 py-3 font-mono text-zinc-400">{String(c.customerCode)}</td>
                          <td className="px-5 py-3 font-mono text-zinc-300">{String(c.phone)}</td>
                          <td className="px-5 py-3">
                            {c.hasWalletPin ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                <ShieldCheck className="h-3 w-3" />
                                PIN Set
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                                No PIN
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums text-white">{String(c.totalVisits)}</td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                haptics.tap();
                                await reloadCustomerDetail(String(c.id));
                                setResetCustPin('');
                                setEditingStampId(null);
                              }}
                              className="btn-press rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                            >
                              Manage Card
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'programs' && (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">Loyalty Programs</h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Create, edit, or delete unlimited loyalty cards and change card stamp counts directly — no Super Admin approval needed.
                  </p>
                </div>
                {programs.map((p) => {
                  const isEditing = editingProgramId === p.id;
                  return (
                    <div key={p.id} className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5 space-y-3">
                      {!isEditing ? (
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-display text-base font-semibold text-white">{p.name}</p>
                            <p className="mt-1 text-xs text-zinc-400">
                              {p.stampsRequired} stamps → {p.rewardTitle} · Expires in {p.expiryDays} days
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="mr-1 text-[11px] text-zinc-500">{p.isDefault ? 'Default' : 'Active'}</span>
                            <button
                              type="button"
                              aria-label={`Edit ${p.name}`}
                              onClick={() => {
                                setEditingProgramId(p.id);
                                setEditProgramForm({
                                  name: p.name,
                                  rewardTitle: p.rewardTitle,
                                  stampsRequired: p.stampsRequired,
                                  stampIcon: p.stampIcon,
                                  cardBackground: p.cardBackground,
                                  expiryDays: p.expiryDays,
                                });
                              }}
                              className="btn-press rounded-lg border border-white/15 p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${p.name}`}
                              onClick={() => {
                                haptics.warning();
                                setPendingDelete({
                                  kind: 'program',
                                  id: p.id,
                                  title: `Delete "${p.name}"?`,
                                  description:
                                    'Are you sure you want to permanently delete this loyalty card program? This action cannot be undone.',
                                });
                              }}
                              className="btn-press rounded-lg border border-red-400/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            try {
                              await apiRequest(`/api/business/programs/${p.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify(editProgramForm),
                              }, 'business');
                              haptics.success();
                              setEditingProgramId(null);
                              notify('ok', 'Stamp card program updated.');
                              void loadTab('programs');
                            } catch (err) {
                              haptics.error();
                              notify('err', err instanceof Error ? err.message : 'Unable to update program.');
                            }
                          }}
                          className="space-y-3"
                        >
                          <input
                            required
                            value={editProgramForm.name}
                            onChange={(e) => setEditProgramForm({ ...editProgramForm, name: e.target.value })}
                            placeholder="Program name"
                            className="w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white"
                          />
                          <input
                            required
                            value={editProgramForm.rewardTitle}
                            onChange={(e) => setEditProgramForm({ ...editProgramForm, rewardTitle: e.target.value })}
                            placeholder="Reward title"
                            className="w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white"
                          />
                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={editProgramForm.stampsRequired}
                              onChange={(e) =>
                                setEditProgramForm({ ...editProgramForm, stampsRequired: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })
                              }
                              aria-label="Stamps required"
                              className="rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                            />
                            <select
                              value={editProgramForm.stampIcon}
                              onChange={(e) => setEditProgramForm({ ...editProgramForm, stampIcon: e.target.value })}
                              className="rounded border border-white/12 bg-[#16171B] px-2 py-1.5 text-white"
                            >
                              <option value="coffee">Coffee</option>
                              <option value="star">Star</option>
                              <option value="crown">Crown</option>
                              <option value="scissors">Scissors</option>
                              <option value="bag">Bag</option>
                              <option value="gem">Gem</option>
                              <option value="check">Check</option>
                            </select>
                            <select
                              value={editProgramForm.cardBackground}
                              onChange={(e) => setEditProgramForm({ ...editProgramForm, cardBackground: e.target.value })}
                              className="rounded border border-white/12 bg-[#16171B] px-2 py-1.5 text-white"
                            >
                              <option value="emerald">Emerald Gold</option>
                              <option value="sapphire">Sapphire Cyan</option>
                              <option value="rosegold">Rose Gold</option>
                              <option value="amber">Amber Reserve</option>
                              <option value="obsidian">Midnight Slate</option>
                              <option value="graphite">Graphite</option>
                              <option value="silver">Brushed Silver</option>
                              <option value="charcoal">Charcoal</option>
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <button type="submit" className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 cursor-pointer">
                              Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProgramId(null)}
                              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiRequest('/api/business/programs', {
                        method: 'POST',
                        body: JSON.stringify(programForm),
                      }, 'business');
                      setProgramForm({ ...programForm, name: '', rewardTitle: '' });
                      notify('ok', 'New loyalty program created.');
                      void loadTab('programs');
                    } catch (err) {
                      notify('err', err instanceof Error ? err.message : 'Unable to create program.');
                    }
                  }}
                  className="space-y-3 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5"
                >
                  <h3 className="font-display text-sm font-semibold text-white">Create New Program</h3>
                  <input
                    required
                    value={programForm.name}
                    onChange={(e) => setProgramForm({ ...programForm, name: e.target.value })}
                    placeholder="e.g., Weekend Coffee Club"
                    className="w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white"
                  />
                  <input
                    required
                    value={programForm.rewardTitle}
                    onChange={(e) => setProgramForm({ ...programForm, rewardTitle: e.target.value })}
                    placeholder="e.g., Free 10th Cappuccino"
                    className="w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <label>
                      <span className="text-zinc-400">Stamps</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={programForm.stampsRequired}
                        onChange={(e) => setProgramForm({ ...programForm, stampsRequired: Number(e.target.value) })}
                        className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                      />
                    </label>
                    <label>
                      <span className="text-zinc-400">Icon</span>
                      <select
                        value={programForm.stampIcon}
                        onChange={(e) => setProgramForm({ ...programForm, stampIcon: e.target.value })}
                        className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2 py-1.5 text-white"
                      >
                        <option value="coffee">Coffee</option>
                        <option value="star">Star</option>
                        <option value="crown">Crown</option>
                        <option value="scissors">Scissors</option>
                        <option value="bag">Bag</option>
                        <option value="gem">Gem</option>
                        <option value="check">Check</option>
                      </select>
                    </label>
                    <label>
                      <span className="text-zinc-400">Finish</span>
                      <select
                        value={programForm.cardBackground}
                        onChange={(e) => setProgramForm({ ...programForm, cardBackground: e.target.value })}
                        className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2 py-1.5 text-white"
                      >
                        <option value="emerald">Emerald Gold</option>
                        <option value="sapphire">Sapphire Cyan</option>
                        <option value="rosegold">Rose Gold</option>
                        <option value="amber">Amber Reserve</option>
                        <option value="obsidian">Midnight Slate</option>
                        <option value="graphite">Graphite</option>
                        <option value="silver">Brushed Silver</option>
                        <option value="charcoal">Charcoal</option>
                      </select>
                    </label>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-zinc-950 cursor-pointer"
                  >
                    Create Program
                  </button>
                </form>
              </div>

              <div>
                <p className="mb-3 text-xs font-medium text-zinc-400">Live Digital Card Preview</p>
                <DigitalLoyaltyCard
                  businessName={biz?.name || 'Your Business'}
                  businessCategory={biz?.category}
                  businessLogo={biz?.logoUrl}
                  customerName="Sample Member"
                  customerCode="CST-000001"
                  programName={programForm.name || programs[0]?.name || 'Loyalty Card'}
                  rewardTitle={programForm.rewardTitle || programs[0]?.rewardTitle || 'Free Reward'}
                  currentStamps={Math.min(5, programForm.stampsRequired - 1)}
                  stampsRequired={programForm.stampsRequired}
                  stampIcon={programForm.stampIcon}
                  cardTheme={programForm.cardBackground}
                  allowFlip={false}
                />
              </div>
            </div>
          )}

          {tab === 'staff' && (
            <div key="staff" className="space-y-6 animate-fade-up">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Staff Accounts &amp; Passwords</h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Give staff your Business ID <span className="font-mono text-white">{biz?.businessCode}</span>, their Staff ID, and password to sign in to the Staff QR Scanner.
                </p>
              </div>

              <form
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newStaff.staffName.trim()) {
                    haptics.warning();
                    notify('err', 'Please enter the staff member’s full name.');
                    return;
                  }
                  if (newStaff.pin.trim().length < 4) {
                    haptics.warning();
                    setStaffPinError('Choose a password of at least 4 characters.');
                    return;
                  }
                  setStaffPinError('');
                  try {
                    const res = await apiRequest<{ staff: StaffMember }>('/api/business/staff', {
                      method: 'POST',
                      body: JSON.stringify({
                        staffName: newStaff.staffName,
                        staffCode: newStaff.staffCode.trim() || undefined,
                        phone: newStaff.phone,
                        role: newStaff.role,
                        password: newStaff.pin.trim(),
                        permissions: {
                          canIssueStamps: newStaff.canIssueStamps,
                          canRedeemRewards: newStaff.canRedeemRewards,
                          canViewCustomers: newStaff.canViewCustomers,
                          canManagePrograms: newStaff.canManagePrograms,
                        },
                      }),
                    }, 'business');
                    haptics.success();
                    setNewStaff({ ...newStaff, staffName: '', staffCode: '', phone: '', pin: '' });
                    notify('ok', `Created staff ${res.staff.staffName} with ID ${res.staff.staffCode}`);
                    void loadTab('staff');
                  } catch (err) {
                    haptics.error();
                    notify('err', err instanceof Error ? err.message : 'Unable to add staff.');
                  }
                }}
                className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5 space-y-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <input
                    value={newStaff.staffName}
                    onChange={(e) => setNewStaff({ ...newStaff, staffName: e.target.value })}
                    placeholder="Staff full name"
                    className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white transition-colors focus:border-white/40 focus:outline-none"
                  />
                  <input
                    value={newStaff.staffCode}
                    onChange={(e) => setNewStaff({ ...newStaff, staffCode: e.target.value.toUpperCase() })}
                    placeholder="Staff ID (auto if blank)"
                    className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white transition-colors focus:border-white/40 focus:outline-none"
                  />
                  <input
                    value={newStaff.phone}
                    onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                    placeholder="Mobile (optional)"
                    className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white transition-colors focus:border-white/40 focus:outline-none"
                  />
                  <div>
                    <input
                      type="text"
                      maxLength={64}
                      value={newStaff.pin}
                      onChange={(e) => {
                        setNewStaff({ ...newStaff, pin: e.target.value });
                        if (staffPinError) setStaffPinError('');
                      }}
                      placeholder="Password (4+ chars)"
                      className={`w-full rounded-lg border bg-[#16171B] px-3 py-2 font-mono text-xs text-white transition-colors focus:outline-none ${
                        staffPinError ? 'border-red-500/70' : 'border-white/12 focus:border-white/40'
                      }`}
                    />
                    <FieldError message={staffPinError} />
                  </div>
                  <button
                    type="submit"
                    className="btn-press rounded-lg bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer self-start"
                  >
                    Add Staff Member
                  </button>
                </div>
                <div className="flex flex-wrap gap-5 text-xs text-zinc-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={newStaff.canIssueStamps} onChange={(e) => setNewStaff({ ...newStaff, canIssueStamps: e.target.checked })} />
                    Issue stamps
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={newStaff.canRedeemRewards} onChange={(e) => setNewStaff({ ...newStaff, canRedeemRewards: e.target.checked })} />
                    Redeem rewards
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={newStaff.canViewCustomers} onChange={(e) => setNewStaff({ ...newStaff, canViewCustomers: e.target.checked })} />
                    View customers
                  </label>
                </div>
              </form>

              {loadingTab && staffList.length === 0 ? (
                <TableSkeleton rows={4} columns={5} />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-zinc-500">
                      <tr>
                        <th className="px-5 py-3">Name</th>
                        <th className="px-5 py-3">Staff ID</th>
                        <th className="px-5 py-3">Role</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {staffList.map((m) => (
                        <tr key={m.id} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-5 py-3 font-medium text-white">{m.staffName}</td>
                          <td className="px-5 py-3 font-mono text-zinc-300">{m.staffCode}</td>
                          <td className="px-5 py-3 capitalize text-zinc-400">{m.role}</td>
                          <td className="px-5 py-3 text-zinc-300">{m.isActive ? 'Active' : 'Disabled'}</td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              {resetStaffId === m.id ? (
                                <>
                                  <input
                                    type="text"
                                    value={resetStaffPw}
                                    onChange={(e) => setResetStaffPw(e.target.value)}
                                    placeholder="New password"
                                    className="w-28 rounded border border-sky-400/40 bg-[#16171B] px-2 py-1 font-mono text-[11px] text-white focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (resetStaffPw.trim().length < 4) {
                                        notify('err', 'Password must be at least 4 characters.');
                                        return;
                                      }
                                      try {
                                        await apiRequest(`/api/business/staff/${m.id}`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ password: resetStaffPw.trim() }),
                                        }, 'business');
                                        haptics.success();
                                        notify('ok', `Password updated for ${m.staffCode}.`);
                                        setResetStaffId(null);
                                        setResetStaffPw('');
                                      } catch (err) {
                                        haptics.error();
                                        notify('err', err instanceof Error ? err.message : 'Could not update password.');
                                      }
                                    }}
                                    className="btn-press rounded bg-sky-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-300 cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetStaffId(null);
                                      setResetStaffPw('');
                                    }}
                                    className="rounded border border-white/15 px-2 py-1 text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetStaffId(m.id);
                                    setResetStaffPw('');
                                  }}
                                  className="btn-press inline-flex items-center gap-1 rounded border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-200 transition-colors hover:bg-sky-500/20 cursor-pointer"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  Password
                                </button>
                              )}
                              {m.role !== 'owner' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const prevActive = m.isActive;
                                    const nextActive = !m.isActive;
                                    setStaffList((prev) =>
                                      prev.map((item) => (item.id === m.id ? { ...item, isActive: nextActive } : item)),
                                    );
                                    try {
                                      await apiRequest(`/api/business/staff/${m.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ isActive: nextActive }),
                                      }, 'business');
                                      haptics.tap();
                                      notify(
                                        'ok',
                                        `${m.staffName} ${nextActive ? 'enabled' : 'disabled'}.`,
                                        {
                                          undoLabel: 'Undo',
                                          onUndo: () => {
                                            setStaffList((prev) =>
                                              prev.map((item) => (item.id === m.id ? { ...item, isActive: prevActive } : item)),
                                            );
                                            void apiRequest(`/api/business/staff/${m.id}`, {
                                              method: 'PATCH',
                                              body: JSON.stringify({ isActive: prevActive }),
                                            }, 'business').then(() => {
                                              notify('ok', `Restored ${m.staffName} to ${prevActive ? 'active' : 'disabled'}.`);
                                            });
                                          },
                                        },
                                      );
                                    } catch (err) {
                                      haptics.error();
                                      setStaffList((prev) =>
                                        prev.map((item) => (item.id === m.id ? { ...item, isActive: prevActive } : item)),
                                      );
                                      notify('err', err instanceof Error ? err.message : 'Unable to update staff.');
                                    }
                                  }}
                                  className="btn-press rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                                >
                                  {m.isActive ? 'Disable' : 'Enable'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div key="reports" className="space-y-6 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-white">Reports &amp; CSV Exports</h2>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      void downloadAuthenticatedCsv('/api/business/export/customers', 'customers.csv', 'business');
                    }}
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} /> Customers CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      void downloadAuthenticatedCsv('/api/business/export/stamps', 'stamps.csv', 'business');
                    }}
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} /> Stamps CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      void downloadAuthenticatedCsv('/api/business/export/redemptions', 'redemptions.csv', 'business');
                    }}
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} /> Redemptions CSV
                  </button>
                </div>
              </div>

              {loadingTab && txData.stamps.length === 0 ? (
                <TableSkeleton rows={5} columns={6} />
              ) : txData.stamps.length === 0 ? (
                <EmptyState
                  illustration="table"
                  title="No stamp transactions yet"
                  description="Every stamp issued at the counter will be logged here and available for CSV export."
                />
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">Stamp Transaction Ledger</h3>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-zinc-500">
                        <tr>
                          <th className="pb-2">Ref</th>
                          <th className="pb-2">Customer</th>
                          <th className="pb-2 text-right">Stamps</th>
                          <th className="pb-2 text-right">Bill</th>
                          <th className="pb-2">Staff</th>
                          <th className="pb-2 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {txData.stamps.map((s) => (
                          <tr key={String(s.id)} className="transition-colors hover:bg-white/[0.03]">
                            <td className="py-2.5 font-mono text-zinc-300">{String(s.referenceCode)}</td>
                            <td className="py-2.5 text-white">{String(s.customerName)}</td>
                            <td className="py-2.5 text-right font-mono text-white">+{String(s.stampsDelta)}</td>
                            <td className="py-2.5 text-right font-mono text-zinc-300">{formatInr(Number(s.purchaseAmountInr ?? 0))}</td>
                            <td className="py-2.5 text-zinc-400">{String(s.issuedByName)}</td>
                            <td className="py-2.5 text-right font-mono text-zinc-500">{formatDateTime(String(s.createdAt))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'profile' && biz && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await apiRequest<{ business: BusinessRecord }>('/api/business/profile', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      name: biz.name,
                      ownerName: biz.ownerName,
                      category: biz.category,
                      address: biz.address,
                      city: biz.city,
                      cardTheme: biz.cardTheme,
                      logoUrl: biz.logoUrl,
                    }),
                  }, 'business');
                  setBiz(res.business);
                  notify('ok', 'Business profile updated.');
                } catch (err) {
                  notify('err', err instanceof Error ? err.message : 'Update failed.');
                }
              }}
              className="max-w-2xl space-y-4 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6"
            >
              <h2 className="font-display text-xl font-bold text-white">Business Profile &amp; Branding</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <label>
                  <span className="text-zinc-400">Business Name</span>
                  <input value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white" />
                </label>
                <label>
                  <span className="text-zinc-400">Owner Name</span>
                  <input value={biz.ownerName} onChange={(e) => setBiz({ ...biz, ownerName: e.target.value })} className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white" />
                </label>
                <label>
                  <span className="text-zinc-400">Category</span>
                  <select value={biz.category} onChange={(e) => setBiz({ ...biz, category: e.target.value })} className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white">
                    <option value="Cafe">Café</option>
                    <option value="Restaurant">Restaurant</option>
                    <option value="Bakery">Bakery</option>
                    <option value="Salon">Salon &amp; Spa</option>
                    <option value="Supermarket">Supermarket</option>
                    <option value="Retail">Retail Shop</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label>
                  <span className="text-zinc-400">Default Card Theme</span>
                  <select value={biz.cardTheme} onChange={(e) => setBiz({ ...biz, cardTheme: e.target.value })} className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white">
                    <option value="emerald">Emerald Gold</option>
                    <option value="sapphire">Sapphire Cyan</option>
                    <option value="rosegold">Rose Gold</option>
                    <option value="amber">Amber Reserve</option>
                    <option value="obsidian">Midnight Slate</option>
                    <option value="graphite">Graphite</option>
                    <option value="silver">Brushed Silver</option>
                    <option value="slate">Slate</option>
                  </select>
                </label>
                <label>
                  <span className="text-zinc-400">City</span>
                  <input value={biz.city || ''} onChange={(e) => setBiz({ ...biz, city: e.target.value })} placeholder="e.g. Bengaluru" className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white" />
                </label>
                <div className="rounded-lg border border-amber-400/20 bg-amber-500/8 px-3 py-2">
                  <p className="text-[11px] text-amber-200">Max Stamps Per Scan</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-white">
                    {biz.maxStampsPerScan ?? 5} <span className="font-sans text-[11px] font-normal text-slate-400">(set by Super Admin)</span>
                  </p>
                </div>
                <label className="sm:col-span-2">
                  <span className="text-zinc-400">Address</span>
                  <input value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white" />
                </label>
                <label className="sm:col-span-2">
                  <span className="text-zinc-400">Update Logo (PNG/JPG, max 400 KB)</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => handleLogoFile(e.target.files?.[0])} className="mt-1.5 block w-full text-xs text-zinc-400 file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white" />
                </label>
              </div>
              <button type="submit" className="animated-cta btn-press rounded-lg px-5 py-2.5 text-xs font-bold text-slate-950 cursor-pointer">
                Save Profile
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Customer History Spring Drawer */}
      <SpringSheet
        open={Boolean(selectedCustDetail)}
        onClose={() => setSelectedCustDetail(null)}
        variant="side"
        maxWidth="max-w-md"
        title={
          selectedCustDetail
            ? String((selectedCustDetail.customer as Record<string, unknown>).fullName)
            : undefined
        }
        subtitle={
          selectedCustDetail
            ? `${String((selectedCustDetail.customer as Record<string, unknown>).customerCode)} · ${String((selectedCustDetail.customer as Record<string, unknown>).phone)}`
            : undefined
        }
      >
        {selectedCustDetail && (() => {
          const custObj = selectedCustDetail.customer as Record<string, unknown>;
          const custId = String(custObj.id);
          const cardsList = (selectedCustDetail.cards as Array<Record<string, unknown>>) ?? [];
          const stampsList = (selectedCustDetail.stamps as Array<Record<string, unknown>>) ?? [];
          const defaultCardId = addStampForm.cardId || String(cardsList[0]?.id ?? '');
          return (
            <div className="space-y-5 border-t border-white/10 pt-4 text-xs">
              {/* Personal Direct Wallet QR for this customer */}
              {cardsList
                .filter((c) => Boolean(c.qrToken))
                .map((card) => {
                  const personalUrl = buildDirectCardWalletUrl(String(card.qrToken), walletBaseUrl);
                  return (
                    <div
                      key={String(card.id)}
                      className="rounded-xl border border-emerald-400/25 bg-[#080F1D]/85 p-4 text-center space-y-3"
                    >
                      <p className="text-xs font-semibold text-emerald-200">
                        Customer Direct Wallet QR
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Protected by this customer&apos;s personal 6-digit security PIN.
                      </p>
                      <div className="flex justify-center">
                        <QrCodeDisplay
                          value={personalUrl}
                          size={140}
                          downloadName={`${String(card.cardNumber || 'customer')}-wallet-qr.png`}
                          lightSurface
                        />
                      </div>
                      <p className="text-[11px] font-mono text-amber-200">
                        Stamps: {String(card.currentStamps)} · Rewards Ready: {String(card.rewardsAvailable)}
                      </p>
                      <div className="flex justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => void copyToClipboard(personalUrl, 'Customer wallet link')}
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/15 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          Copy Link
                        </button>
                        <a
                          href={personalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-press inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-300"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Open Wallet
                        </a>
                      </div>
                    </div>
                  );
                })}

              {/* Set / Reset 6-digit Security PIN */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!/^\d{6}$/.test(resetCustPin.trim())) {
                    notify('err', 'Security PIN must be exactly 6 digits.');
                    return;
                  }
                  try {
                    await apiRequest(`/api/scanner/customers/${custId}/pin`, {
                      method: 'PATCH',
                      body: JSON.stringify({ securityPin: resetCustPin.trim() }),
                    }, 'business');
                    haptics.success();
                    notify('ok', 'Customer 6-digit security PIN updated.');
                    setResetCustPin('');
                    await reloadCustomerDetail(custId);
                    void loadTab('customers');
                  } catch (err) {
                    haptics.error();
                    notify('err', err instanceof Error ? err.message : 'Unable to update PIN.');
                  }
                }}
                className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-amber-200">6-Digit Security PIN</p>
                  <span className="text-[10px] text-slate-300">
                    {custObj.hasWalletPin ? 'Currently Set' : 'Not Set'}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    maxLength={6}
                    inputMode="numeric"
                    value={resetCustPin}
                    onChange={(e) => setResetCustPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="New 6-digit PIN"
                    className="flex-1 rounded-lg border border-white/15 bg-[#080F1D] px-3 py-1.5 font-mono text-xs text-white tracking-widest"
                  />
                  <button
                    type="button"
                    onClick={() => setResetCustPin(generateSixDigitPin())}
                    className="rounded-lg border border-amber-400/35 px-2.5 py-1.5 text-[10px] font-semibold text-amber-200 cursor-pointer"
                  >
                    Auto
                  </button>
                  <button
                    type="submit"
                    className="btn-press rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 cursor-pointer"
                  >
                    Set PIN
                  </button>
                </div>
              </form>

              {/* Quick Add Stamp Entry */}
              {cardsList.length > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiRequest(`/api/scanner/customers/${custId}/stamps`, {
                        method: 'POST',
                        body: JSON.stringify({
                          cardId: defaultCardId || undefined,
                          stamps: Math.max(1, Math.min(25, Number(addStampForm.stamps) || 1)),
                          purchaseAmountInr: Number(addStampForm.purchaseAmountInr) || 0,
                          billReference: addStampForm.billReference,
                          note: addStampForm.note,
                        }),
                      }, 'business');
                      haptics.success();
                      notify('ok', 'Stamp entry added & card updated.');
                      setAddStampForm({ cardId: defaultCardId, stamps: 1, purchaseAmountInr: '', billReference: '', note: '' });
                      await reloadCustomerDetail(custId);
                      void loadTab('customers');
                    } catch (err) {
                      haptics.error();
                      notify('err', err instanceof Error ? err.message : 'Unable to add stamp.');
                    }
                  }}
                  className="rounded-xl border border-white/10 bg-[#080F1D]/80 p-3.5 space-y-2.5"
                >
                  <p className="font-semibold text-white">Add Stamp Entry</p>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={addStampForm.stamps}
                      onChange={(e) => setAddStampForm({ ...addStampForm, stamps: Number(e.target.value) || 1 })}
                      aria-label="Stamps"
                      placeholder="Stamps"
                      className="rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                    />
                    <input
                      type="number"
                      value={addStampForm.purchaseAmountInr}
                      onChange={(e) => setAddStampForm({ ...addStampForm, purchaseAmountInr: e.target.value })}
                      placeholder="Bill ₹"
                      className="rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                    />
                    <input
                      type="text"
                      value={addStampForm.billReference}
                      onChange={(e) => setAddStampForm({ ...addStampForm, billReference: e.target.value })}
                      placeholder="Receipt"
                      className="rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn-press w-full rounded-lg bg-white py-2 text-[11px] font-semibold text-slate-950 cursor-pointer"
                  >
                    + Add {addStampForm.stamps} Stamp{addStampForm.stamps > 1 ? 's' : ''}
                  </button>
                </form>
              )}

              {/* Stamp History with Edit / Delete */}
              <div className="space-y-3">
                <p className="font-medium text-slate-300">Stamp History (Edit / Delete)</p>
                {stampsList.length === 0 ? (
                  <EmptyState
                    illustration="cards"
                    title="No stamps yet"
                    description="Add a stamp entry above or scan this customer’s card."
                  />
                ) : (
                  stampsList.map((s) => {
                    const txId = String(s.id);
                    const isEditing = editingStampId === txId;
                    return (
                      <div key={txId} className="rounded-lg border border-white/8 bg-[#080F1D]/60 p-3 space-y-2">
                        {!isEditing ? (
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-mono text-emerald-300">+{String(s.stampsDelta)} stamp{Number(s.stampsDelta) > 1 ? 's' : ''}</p>
                              <p className="font-mono text-[10px] text-slate-400">
                                {String(s.referenceCode)} · {formatInr(Number(s.purchaseAmountInr ?? 0))}
                              </p>
                              <p className="text-[10px] text-slate-500">{formatDateTime(String(s.createdAt))}</p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Edit stamp entry"
                                onClick={() => {
                                  setEditingStampId(txId);
                                  setEditStampForm({
                                    stampsDelta: Number(s.stampsDelta ?? 1),
                                    purchaseAmountInr: String(s.purchaseAmountInr ?? 0),
                                    billReference: String(s.billReference ?? ''),
                                    note: String(s.note ?? ''),
                                  });
                                }}
                                className="rounded border border-white/15 p-1.5 text-slate-300 hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label="Delete stamp entry"
                                onClick={() => {
                                  haptics.warning();
                                  setPendingDelete({
                                    kind: 'stamp',
                                    id: txId,
                                    custId,
                                    title: `Delete +${String(s.stampsDelta)} stamp entry?`,
                                    description: `Are you sure you want to permanently delete stamp entry ${String(s.referenceCode)}? The customer's stamp balance will be recalculated.`,
                                  });
                                }}
                                className="rounded border border-red-400/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              try {
                                await apiRequest(`/api/scanner/stamps/${txId}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    stampsDelta: Math.max(1, Math.min(25, Number(editStampForm.stampsDelta) || 1)),
                                    purchaseAmountInr: Number(editStampForm.purchaseAmountInr) || 0,
                                    billReference: editStampForm.billReference,
                                    note: editStampForm.note,
                                  }),
                                }, 'business');
                                haptics.success();
                                setEditingStampId(null);
                                notify('ok', 'Stamp entry updated.');
                                await reloadCustomerDetail(custId);
                                void loadTab('customers');
                              } catch (err) {
                                haptics.error();
                                notify('err', err instanceof Error ? err.message : 'Unable to update stamp.');
                              }
                            }}
                            className="space-y-2"
                          >
                            <div className="grid grid-cols-3 gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={25}
                                value={editStampForm.stampsDelta}
                                onChange={(e) => setEditStampForm({ ...editStampForm, stampsDelta: Number(e.target.value) || 1 })}
                                className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                              />
                              <input
                                type="number"
                                value={editStampForm.purchaseAmountInr}
                                onChange={(e) => setEditStampForm({ ...editStampForm, purchaseAmountInr: e.target.value })}
                                placeholder="Bill ₹"
                                className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                              />
                              <input
                                type="text"
                                value={editStampForm.billReference}
                                onChange={(e) => setEditStampForm({ ...editStampForm, billReference: e.target.value })}
                                placeholder="Ref"
                                className="rounded border border-white/15 bg-[#16171B] px-2 py-1 font-mono text-white"
                              />
                            </div>
                            <div className="flex gap-1.5">
                              <button type="submit" className="rounded bg-emerald-400 px-2.5 py-1 text-[10px] font-bold text-slate-950 cursor-pointer">
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStampId(null)}
                                className="rounded border border-white/15 px-2.5 py-1 text-[10px] text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })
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
        open={Boolean(pendingDelete)}
        title={pendingDelete?.title || 'Delete item?'}
        description={pendingDelete?.description || 'Are you sure you want to permanently delete this record?'}
        confirmLabel="Confirm Delete"
        busy={deleteBusy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const target = pendingDelete;
          setDeleteBusy(true);
          try {
            if (target.kind === 'program') {
              await apiRequest(`/api/business/programs/${target.id}`, { method: 'DELETE' }, 'business');
              haptics.success();
              notify('ok', 'Loyalty card program deleted.');
              setPendingDelete(null);
              void loadTab('programs');
            } else {
              await apiRequest(`/api/scanner/stamps/${target.id}`, { method: 'DELETE' }, 'business');
              haptics.success();
              notify('ok', 'Stamp entry deleted & totals updated.');
              setPendingDelete(null);
              if (target.custId) await reloadCustomerDetail(target.custId);
              void loadTab('customers');
            }
          } catch (err) {
            haptics.error();
            notify('err', err instanceof Error ? err.message : 'Unable to delete item.');
          } finally {
            setDeleteBusy(false);
          }
        }}
      />

      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
