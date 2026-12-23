import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Plus,
  Search,
  Settings,
  Shield,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  ApiError,
  apiRequest,
  downloadAuthenticatedCsv,
  formatDate,
  formatDateTime,
  formatInr,
  getAuthToken,
  setAuthToken,
} from '../../lib/api';
import { auth } from '../../lib/firebase';
import { haptics } from '../../lib/haptics';
import { buildJoinWalletUrl } from '../../lib/walletUrl';
import { AnimatedBackdrop } from '../ui/AnimatedBackdrop';
import { QrCodeDisplay } from '../QrCodeDisplay';
import { SeoAdminPanel } from './SeoAdminPanel';
import {
  AnimatedNumber,
  ConfirmDeleteModal,
  EmptyState,
  FieldError,
  KpiSkeletonGrid,
  Skeleton,
  SpringSheet,
  TableSkeleton,
  ToastHost,
  type ToastNotice,
} from '../ui/MotionPrimitives';
import type {
  AuditLogItem,
  BusinessRecord,
  PlatformConfig,
  PortalView,
  PromoOffer,
  SubscriptionPlan,
} from '../../types';

interface AdminPortalProps {
  walletBaseUrl?: string;
  onNavigate: (view: PortalView) => void;
  onConfigUpdated: () => void;
}

type AdminTab =
  | 'overview'
  | 'businesses'
  | 'pricing'
  | 'platform'
  | 'seo'
  | 'transactions'
  | 'audit'
  | 'inquiries'
  | 'security';

interface DashboardData {
  stats: {
    totalBusinesses: number;
    activeBusinesses: number;
    pendingBusinesses: number;
    suspendedBusinesses: number;
    totalCustomers: number;
    totalCards: number;
    totalStamps: number;
    suspiciousTransactions: number;
    totalRedemptions: number;
    mrrInr: number;
    activePaidSubscriptions: number;
    trialSubscriptions: number;
    openInquiries: number;
  };
  growthChart: Array<{ label: string; businesses: number; customers: number; stamps: number }>;
  planDistribution: Array<{ planCode: string; count: number }>;
  recentLogs: AuditLogItem[];
}

export function AdminPortal({ walletBaseUrl, onNavigate, onConfigUpdated }: AdminPortalProps) {
  const [authed, setAuthed] = useState(Boolean(getAuthToken('admin')));
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);

  // Auth forms (Email & Password)
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showRecover, setShowRecover] = useState(false);
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newRecoveryEmail, setNewRecoveryEmail] = useState('');
  const [newRecoveryPassword, setNewRecoveryPassword] = useState('');
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);

  // Dashboard state
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [bizSearch, setBizSearch] = useState('');
  const [bizFilter, setBizFilter] = useState('all');
  const [selectedBiz, setSelectedBiz] = useState<BusinessRecord | null>(null);
  const [bizMaxStampsDraft, setBizMaxStampsDraft] = useState(5);
  const [savingBizLimit, setSavingBizLimit] = useState(false);
  const [bizPasswordDraft, setBizPasswordDraft] = useState('');
  const [savingBizPassword, setSavingBizPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BusinessRecord | null>(null);
  const [deleteOfferTarget, setDeleteOfferTarget] = useState<PromoOffer | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [registerForm, setRegisterForm] = useState({
    name: '',
    ownerName: '',
    phone: '',
    category: 'Cafe',
    address: '',
    city: '',
    planCode: 'starter',
    billingCycle: 'monthly' as 'monthly' | 'yearly',
    status: 'active' as 'active' | 'pending',
    loginPassword: '',
    ownerStaffPin: '1234',
    stampsRequired: 9,
    maxStampsPerScan: 5,
    rewardTitle: 'Complimentary Reward',
    cardTheme: 'emerald',
    stampIcon: 'coffee',
  });
  const [createdBizResult, setCreatedBizResult] = useState<{
    business: BusinessRecord;
    credentials: {
      businessCode: string;
      ownerStaffCode: string;
      ownerPhone: string;
      loginPasswordConfigured?: boolean;
      assignedPassword?: string;
    };
  } | null>(null);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [offers, setOffers] = useState<PromoOffer[]>([]);
  const [newOffer, setNewOffer] = useState({ code: '', title: '', discountPercent: 15 });

  const [settingsForm, setSettingsForm] = useState<PlatformConfig>({
    platformName: 'MNPROJECTS LOYALTY',
    brandName: 'MNPROJECTS',
    heroHeadline: '',
    heroSubtitle: '',
    promoBannerText: '',
    logoUrl: null,
    contactPhone: '',
    contactAddress: '',
    supportHours: '',
    defaultMaxStampsPerScan: 5,
    adminDisplayName: 'KOMAL MN',
    adminTitle: 'Founder & Super Admin',
    adminBio: '',
    adminPhotoUrl: null,
    adminContactNote: '',
  });

  const [txData, setTxData] = useState<{
    stamps: Array<Record<string, unknown>>;
    redemptions: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
  }>({ stamps: [], redemptions: [], payments: [] });
  const [onlySuspicious, setOnlySuspicious] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [inquiries, setInquiries] = useState<Array<Record<string, unknown>>>([]);

  const [changeCredsForm, setChangeCredsForm] = useState({
    currentPassword: '',
    newEmail: '',
    newPassword: '',
    confirm: '',
  });
  const [changeCredsErrors, setChangeCredsErrors] = useState<{
    currentPassword?: string;
    newEmail?: string;
    newPassword?: string;
    confirm?: string;
  }>({});
  const [loadingTab, setLoadingTab] = useState(false);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const showNotice = useCallback(
    (type: 'ok' | 'err', text: string, opts?: { undoLabel?: string; onUndo?: () => void }) => {
      setNotice({ id: Date.now(), type, text, undoLabel: opts?.undoLabel, onUndo: opts?.onUndo });
    },
    [],
  );

  useEffect(() => {
    let active = true;
    apiRequest<{ initialized: boolean; lockedUntil: string | null }>('/api/admin/status')
      .then((res) => {
        if (!active) return;
        setInitialized(res.initialized);
        setLockedUntil(res.lockedUntil);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setAuthError(err.message);
        }
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadTabData = useCallback(async (targetTab: AdminTab) => {
    setLoadingTab(true);
    try {
      if (targetTab === 'overview') {
        const res = await apiRequest<DashboardData>('/api/admin/dashboard', {}, 'admin');
        setDashboard(res);
      } else if (targetTab === 'businesses') {
        const qs = new URLSearchParams();
        if (bizSearch.trim()) qs.set('q', bizSearch.trim());
        if (bizFilter !== 'all') qs.set('status', bizFilter);
        const res = await apiRequest<{ businesses: BusinessRecord[] }>(
          `/api/admin/businesses?${qs.toString()}`,
          {},
          'admin',
        );
        setBusinesses(res.businesses);
      } else if (targetTab === 'pricing') {
        const [pRes, oRes] = await Promise.all([
          apiRequest<{ plans: SubscriptionPlan[] }>('/api/admin/plans', {}, 'admin'),
          apiRequest<{ offers: PromoOffer[] }>('/api/admin/offers', {}, 'admin'),
        ]);
        setPlans(pRes.plans);
        setOffers(oRes.offers);
      } else if (targetTab === 'platform') {
        const res = await apiRequest<{ settings: PlatformConfig }>('/api/admin/settings', {}, 'admin');
        if (res.settings) setSettingsForm(res.settings);
      } else if (targetTab === 'transactions') {
        const res = await apiRequest<{
          stamps: Array<Record<string, unknown>>;
          redemptions: Array<Record<string, unknown>>;
          payments: Array<Record<string, unknown>>;
        }>('/api/admin/transactions', {}, 'admin');
        setTxData(res);
      } else if (targetTab === 'audit') {
        const res = await apiRequest<{ logs: AuditLogItem[] }>('/api/admin/audit-logs', {}, 'admin');
        setAuditLogs(res.logs);
      } else if (targetTab === 'inquiries') {
        const res = await apiRequest<{ inquiries: Array<Record<string, unknown>> }>(
          '/api/admin/inquiries',
          {},
          'admin',
        );
        setInquiries(res.inquiries);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load admin data.';
      showNotice('err', msg);
    } finally {
      setLoadingTab(false);
    }
  }, [bizSearch, bizFilter, showNotice]);

  useEffect(() => {
    if (authed) {
      void loadTabData(tab);
    }
  }, [authed, tab, loadTabData]);

  useEffect(() => {
    if (selectedBiz) {
      setBizMaxStampsDraft(selectedBiz.maxStampsPerScan ?? 5);
      setBizPasswordDraft('');
    }
  }, [selectedBiz]);

  const handleAdminPhotoFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 400_000) {
      showNotice('err', 'Please choose a photo smaller than 400 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSettingsForm((prev) => ({ ...prev, adminPhotoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const saveBizMaxStamps = async () => {
    if (!selectedBiz) return;
    const clamped = Math.max(1, Math.min(25, Number(bizMaxStampsDraft) || 5));
    setSavingBizLimit(true);
    try {
      const res = await apiRequest<{ business: BusinessRecord }>(
        `/api/admin/businesses/${selectedBiz.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ maxStampsPerScan: clamped }),
        },
        'admin',
      );
      haptics.success();
      setSelectedBiz({ ...selectedBiz, maxStampsPerScan: res.business.maxStampsPerScan });
      setBusinesses((prev) =>
        prev.map((item) =>
          item.id === selectedBiz.id
            ? { ...item, maxStampsPerScan: res.business.maxStampsPerScan }
            : item,
        ),
      );
      showNotice('ok', `Max stamps per scan set to ${clamped} for ${selectedBiz.name}.`);
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Failed to update stamp limit.');
    } finally {
      setSavingBizLimit(false);
    }
  };

  const saveBizLoginPassword = async () => {
    if (!selectedBiz) return;
    if (bizPasswordDraft.trim().length < 6) {
      haptics.warning();
      showNotice('err', 'Business login password must be at least 6 characters.');
      return;
    }
    setSavingBizPassword(true);
    try {
      await apiRequest<{ business: BusinessRecord }>(
        `/api/admin/businesses/${selectedBiz.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ loginPassword: bizPasswordDraft.trim() }),
        },
        'admin',
      );
      haptics.success();
      setSelectedBiz({ ...selectedBiz, hasLoginPassword: true });
      setBusinesses((prev) =>
        prev.map((item) =>
          item.id === selectedBiz.id ? { ...item, hasLoginPassword: true } : item,
        ),
      );
      setBizPasswordDraft('');
      showNotice('ok', `Login password updated for ${selectedBiz.businessCode}.`);
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Failed to update login password.');
    } finally {
      setSavingBizPassword(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailTrim = adminEmail.trim().toLowerCase();
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      haptics.warning();
      setAuthError('Enter a valid email address for the Super Admin account.');
      return;
    }
    if (adminPassword.length < 8) {
      haptics.warning();
      setAuthError('Choose a password with at least 8 characters.');
      return;
    }
    if (adminPassword !== confirmPassword) {
      haptics.warning();
      setAuthError('Password confirmation does not match.');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{ token: string; recoveryKey: string }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({
          email: emailTrim,
          password: adminPassword,
          confirmPassword,
        }),
      });
      haptics.success();
      setAuthToken('admin', res.token);
      setIssuedRecoveryKey(res.recoveryKey);
      setInitialized(true);
      setAdminPassword('');
      setConfirmPassword('');
      setAuthed(true);
    } catch (err) {
      haptics.error();
      setAuthError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailTrim = adminEmail.trim().toLowerCase();
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      haptics.warning();
      setAuthError('Enter a valid email address.');
      return;
    }
    if (!adminPassword) {
      haptics.warning();
      setAuthError('Enter your password.');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: emailTrim, password: adminPassword }),
      });
      haptics.success();
      setAuthToken('admin', res.token);
      setAdminPassword('');
      setAuthed(true);
    } catch (err) {
      haptics.error();
      if (err instanceof ApiError && err.status === 409 && err.data?.requiresSetup === true) {
        setInitialized(false);
        setAuthError('Please create your Super Admin email and password first, or sign in with Google.');
      } else {
        const message = err instanceof Error ? err.message : 'Incorrect email or password.';
        setAuthError(message);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setGoogleBusy(true);
    setAuthError('');
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; email?: string }>('/api/admin/google-login', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      haptics.success();
      setAuthToken('admin', res.token);
      setAdminPassword('');
      setAuthed(true);
    } catch (err) {
      await signOut(auth).catch(() => {});
      haptics.error();
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in was cancelled.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Allow popups for this site and try again.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet authorized for Google sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains, or sign in with email and password.',
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Google sign-in is not enabled yet in Firebase Authentication. Enable the Google provider or sign in with email and password.',
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailTrim = newRecoveryEmail.trim().toLowerCase();
    if (!recoveryKeyInput.trim()) {
      haptics.warning();
      setAuthError('Enter your owner recovery key.');
      return;
    }
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      haptics.warning();
      setAuthError('Enter a valid new email address.');
      return;
    }
    if (newRecoveryPassword.length < 8) {
      haptics.warning();
      setAuthError('New password must be at least 8 characters.');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await apiRequest<{ nextRecoveryKey: string }>('/api/admin/recover', {
        method: 'POST',
        body: JSON.stringify({
          recoveryKey: recoveryKeyInput.trim(),
          newEmail: emailTrim,
          newPassword: newRecoveryPassword,
        }),
      });
      setIssuedRecoveryKey(res.nextRecoveryKey);
      setShowRecover(false);
      setAdminEmail(emailTrim);
      setRecoveryKeyInput('');
      setNewRecoveryEmail('');
      setNewRecoveryPassword('');
      setLockedUntil(null);
      showNotice('ok', 'Admin credentials reset. Store your new recovery key safely and sign in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' }, 'admin');
    } catch {
      // ignore
    }
    await signOut(auth).catch(() => {});
    setAuthToken('admin', null);
    setAuthed(false);
  };

  const updateBizStatus = async (biz: BusinessRecord, status: string) => {
    const previousStatus = biz.status;
    try {
      await apiRequest(`/api/admin/businesses/${biz.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, 'admin');
      haptics.success();
      setBusinesses((prev) => prev.map((item) => (item.id === biz.id ? { ...item, status: status as BusinessRecord['status'] } : item)));
      setSelectedBiz(null);
      showNotice('ok', `${biz.name} marked as ${status}.`, {
        undoLabel: 'Undo',
        onUndo: () => {
          void apiRequest(`/api/admin/businesses/${biz.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: previousStatus }),
          }, 'admin')
            .then(() => {
              haptics.tap();
              showNotice('ok', `Reverted ${biz.name} back to ${previousStatus}.`);
              void loadTabData('businesses');
            })
            .catch((err) => {
              haptics.error();
              showNotice('err', err instanceof Error ? err.message : 'Could not undo status change.');
            });
        },
      });
      void loadTabData('businesses');
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const confirmDeleteBiz = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/admin/businesses/${deleteTarget.id}`, { method: 'DELETE' }, 'admin');
      haptics.warning();
      showNotice('ok', `Deleted ${deleteTarget.name}.`);
      setDeleteTarget(null);
      setSelectedBiz(null);
      void loadTabData('businesses');
      void loadTabData('overview');
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const confirmDeleteOffer = async () => {
    if (!deleteOfferTarget) return;
    setDeleteBusy(true);
    try {
      await apiRequest(`/api/admin/offers/${deleteOfferTarget.id}`, { method: 'DELETE' }, 'admin');
      haptics.warning();
      showNotice('ok', `Offer ${deleteOfferTarget.code} removed.`);
      setDeleteOfferTarget(null);
      void loadTabData('pricing');
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Unable to delete offer.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError('');
    if (registerForm.name.trim().length < 2) {
      setRegisterError('Enter the business name (at least 2 characters).');
      haptics.warning();
      return;
    }
    if (registerForm.ownerName.trim().length < 2) {
      setRegisterError('Enter the owner name.');
      haptics.warning();
      return;
    }
    if (registerForm.phone.replace(/\D/g, '').length < 10) {
      setRegisterError('Enter a valid 10-digit Indian mobile number.');
      haptics.warning();
      return;
    }
    if (registerForm.address.trim().length < 5) {
      setRegisterError('Enter the store address.');
      haptics.warning();
      return;
    }
    if (registerForm.loginPassword.trim().length < 6) {
      setRegisterError('Set a Business Login Password of at least 6 characters.');
      haptics.warning();
      return;
    }
    if (registerForm.ownerStaffPin.trim().length < 4) {
      setRegisterError('Owner counter password must be at least 4 characters.');
      haptics.warning();
      return;
    }

    setRegisterBusy(true);
    try {
      const assignedPassword = registerForm.loginPassword.trim();
      const res = await apiRequest<{
        success: boolean;
        business: BusinessRecord;
        credentials: {
          businessCode: string;
          ownerStaffCode: string;
          ownerPhone: string;
          loginPasswordConfigured?: boolean;
        };
      }>(
        '/api/admin/businesses',
        {
          method: 'POST',
          body: JSON.stringify({
            ...registerForm,
            loginPassword: assignedPassword,
            ownerStaffPin: registerForm.ownerStaffPin.trim(),
            stampsRequired: Number(registerForm.stampsRequired) || 9,
            maxStampsPerScan: Math.max(1, Math.min(25, Number(registerForm.maxStampsPerScan) || 5)),
          }),
        },
        'admin',
      );
      haptics.success();
      setCreatedBizResult({
        business: res.business,
        credentials: { ...res.credentials, assignedPassword },
      });
      showNotice('ok', `${res.business.name} registered with ID ${res.credentials.businessCode}.`);
      void loadTabData('businesses');
      void loadTabData('overview');
    } catch (err) {
      haptics.error();
      setRegisterError(err instanceof Error ? err.message : 'Unable to register business.');
    } finally {
      setRegisterBusy(false);
    }
  };

  const generateStrongPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  };

  const openRegisterModal = () => {
    haptics.tap();
    setRegisterError('');
    setCreatedBizResult(null);
    setShowRegPassword(true);
    setRegisterForm((prev) => ({
      ...prev,
      loginPassword: generateStrongPassword(),
      maxStampsPerScan: settingsForm.defaultMaxStampsPerScan ?? 5,
    }));
    setRegisterOpen(true);
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      haptics.success();
      showNotice('ok', `${label} copied to clipboard.`);
    } catch {
      showNotice('err', 'Could not copy automatically. Select and copy the link manually.');
    }
  };

  const savePlan = async (plan: SubscriptionPlan, undoPrevious?: SubscriptionPlan) => {
    try {
      await apiRequest(`/api/admin/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: plan.name,
          monthlyPriceInr: Number(plan.monthlyPriceInr),
          yearlyPriceInr: Number(plan.yearlyPriceInr),
          maxCustomers: Number(plan.maxCustomers),
          maxPrograms: Number(plan.maxPrograms),
          maxStaff: Number(plan.maxStaff),
          isActive: plan.isActive,
        }),
      }, 'admin');
      haptics.success();
      showNotice(
        'ok',
        `${plan.name} plan saved.`,
        undoPrevious
          ? {
              undoLabel: 'Undo',
              onUndo: () => {
                setPlans((prev) => prev.map((item) => (item.id === undoPrevious.id ? undoPrevious : item)));
                void savePlan(undoPrevious);
              },
            }
          : undefined,
      );
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Failed to save plan.');
    }
  };

  const togglePlanActive = async (plan: SubscriptionPlan, nextActive: boolean) => {
    const previous = { ...plan };
    const updated = { ...plan, isActive: nextActive };
    setPlans((prev) => prev.map((item) => (item.id === plan.id ? updated : item)));
    try {
      await apiRequest(`/api/admin/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: updated.name,
          monthlyPriceInr: Number(updated.monthlyPriceInr),
          yearlyPriceInr: Number(updated.yearlyPriceInr),
          maxCustomers: Number(updated.maxCustomers),
          maxPrograms: Number(updated.maxPrograms),
          maxStaff: Number(updated.maxStaff),
          isActive: nextActive,
        }),
      }, 'admin');
      haptics.tap();
      showNotice('ok', `${plan.name} plan ${nextActive ? 'enabled' : 'hidden'}.`, {
        undoLabel: 'Undo',
        onUndo: () => {
          setPlans((prev) => prev.map((item) => (item.id === plan.id ? previous : item)));
          void savePlan(previous);
        },
      });
    } catch (err) {
      haptics.error();
      setPlans((prev) => prev.map((item) => (item.id === plan.id ? previous : item)));
      showNotice('err', err instanceof Error ? err.message : 'Failed to update plan status.');
    }
  };

  const createOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/offers', {
        method: 'POST',
        body: JSON.stringify(newOffer),
      }, 'admin');
      haptics.success();
      setNewOffer({ code: '', title: '', discountPercent: 15 });
      showNotice('ok', 'Promotional offer created.');
      void loadTabData('pricing');
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Failed to create offer.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settingsForm),
      }, 'admin');
      haptics.success();
      showNotice('ok', 'Platform settings updated.');
      onConfigUpdated();
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { currentPassword?: string; newEmail?: string; newPassword?: string; confirm?: string } = {};
    const emailTrim = changeCredsForm.newEmail.trim().toLowerCase();
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      errs.newEmail = 'Enter a valid email address.';
    }
    if (changeCredsForm.newPassword.length < 8) {
      errs.newPassword = 'New password must be at least 8 characters.';
    }
    if (changeCredsForm.newPassword !== changeCredsForm.confirm) {
      errs.confirm = 'Confirmation does not match the new password above.';
    }
    setChangeCredsErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.warning();
      return;
    }
    try {
      const res = await apiRequest<{ recoveryKey: string }>(
        '/api/admin/change-credentials',
        {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: changeCredsForm.currentPassword || undefined,
            newEmail: emailTrim,
            newPassword: changeCredsForm.newPassword,
          }),
        },
        'admin',
      );
      haptics.success();
      setIssuedRecoveryKey(res.recoveryKey);
      setChangeCredsForm({ currentPassword: '', newEmail: '', newPassword: '', confirm: '' });
      setChangeCredsErrors({});
      showNotice('ok', 'Super Admin email & password updated.');
    } catch (err) {
      haptics.error();
      showNotice('err', err instanceof Error ? err.message : 'Unable to update credentials.');
    }
  };

  // Unauthenticated Email & Password gate
  if (!authed) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center px-5 py-12 text-white">
        <AnimatedBackdrop variant="portal" />
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="mb-8 inline-flex items-center gap-2 text-xs text-slate-300 hover:text-emerald-300 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to MNPROJECTS LOYALTY
        </button>

        <div className="w-full max-w-md rounded-2xl border border-slate-300/18 bg-[#0C1322]/85 p-8 shadow-2xl backdrop-blur-xl animate-fade-up">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5">
              <Shield className="h-5 w-5 text-zinc-200" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">Super Admin</h1>
              <p className="text-xs text-zinc-400">Sign in with Google or email &amp; password</p>
            </div>
          </div>

          {checkingStatus ? (
            <div className="mt-7 space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !initialized ? (
            <div className="mt-7 space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleBusy || authBusy}
                className="btn-press flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-[#16171B] py-3 text-sm font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#1E2027] disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M2.2 12c0 1.6.4 3.1 1.1 4.4l3.3-2.6c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8L3.3 7.6C2.6 8.9 2.2 10.4 2.2 12z"
                  />
                  <path
                    fill="#4A90E2"
                    d="M12 21.8c2.6 0 4.8-.9 6.4-2.4l-3.1-2.4c-.9.6-2 1-3.3 1-2.5 0-4.7-1.7-5.5-4l-3.3 2.6c1.6 3.1 4.8 5.2 8.8 5.2z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 6.2c1.4 0 2.7.5 3.6 1.4l2.7-2.7C16.8 3.1 14.6 2.2 12 2.2c-4 0-7.2 2.1-8.8 5.2l3.3 2.6c.8-2.3 3-3.8 5.5-3.8z"
                  />
                </svg>
                {googleBusy ? 'Connecting Google...' : 'Continue with Google'}
              </button>

              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-zinc-500">
                <span className="h-px flex-1 bg-white/10" />
                <span>or set up email &amp; password</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <form noValidate onSubmit={handleSetup} className="space-y-4">
                <div className="rounded-lg border border-white/10 bg-[#15161A] p-3.5 text-xs text-zinc-300">
                  First-time setup: Create your Super Admin email and password. This setup locks permanently once saved.
                </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Admin Email</label>
                <input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={adminEmail}
                  onChange={(e) => {
                    setAdminEmail(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="admin@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-3 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Password</label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (authError) setAuthError('');
                    }}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-3 pr-10 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Confirm Password</label>
                <input
                  type={showAdminPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-3 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <FieldError message={authError} />
              <button
                type="submit"
                disabled={authBusy || googleBusy}
                className="btn-press w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                {authBusy ? 'Creating Account...' : 'Set Up Super Admin Account'}
              </button>
              </form>
            </div>
          ) : showRecover ? (
            <form noValidate onSubmit={handleRecover} className="mt-7 space-y-4">
              <p className="text-xs text-zinc-400">
                Enter your owner recovery key to set a new Super Admin email and password.
              </p>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Owner Recovery Key</label>
                <input
                  type="text"
                  value={recoveryKeyInput}
                  onChange={(e) => {
                    setRecoveryKeyInput(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="MNP-XXXXXXXXXXXXXXXX"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-2.5 font-mono text-xs text-white transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">New Admin Email</label>
                <input
                  type="email"
                  autoComplete="email"
                  value={newRecoveryEmail}
                  onChange={(e) => {
                    setNewRecoveryEmail(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="admin@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">New Password</label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newRecoveryPassword}
                  onChange={(e) => {
                    setNewRecoveryPassword(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <FieldError message={authError} />
              <button
                type="submit"
                disabled={authBusy}
                className="btn-press w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                {authBusy ? 'Verifying...' : 'Reset Credentials'}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setShowRecover(false);
                  setAuthError('');
                }}
                className="w-full py-2 text-xs text-zinc-400 transition-colors hover:text-white cursor-pointer"
              >
                Cancel recovery
              </button>
            </form>
          ) : (
            <div className="mt-7 space-y-4">
              {lockedUntil && (
                <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-200">
                  Login temporarily locked until {formatDateTime(lockedUntil)}.
                </div>
              )}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={googleBusy || authBusy}
                className="btn-press flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-[#16171B] py-3 text-sm font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#1E2027] disabled:opacity-50 cursor-pointer"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M2.2 12c0 1.6.4 3.1 1.1 4.4l3.3-2.6c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8L3.3 7.6C2.6 8.9 2.2 10.4 2.2 12z"
                  />
                  <path
                    fill="#4A90E2"
                    d="M12 21.8c2.6 0 4.8-.9 6.4-2.4l-3.1-2.4c-.9.6-2 1-3.3 1-2.5 0-4.7-1.7-5.5-4l-3.3 2.6c1.6 3.1 4.8 5.2 8.8 5.2z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 6.2c1.4 0 2.7.5 3.6 1.4l2.7-2.7C16.8 3.1 14.6 2.2 12 2.2c-4 0-7.2 2.1-8.8 5.2l3.3 2.6c.8-2.3 3-3.8 5.5-3.8z"
                  />
                </svg>
                {googleBusy ? 'Connecting Google...' : 'Continue with Google'}
              </button>

              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-zinc-500">
                <span className="h-px flex-1 bg-white/10" />
                <span>or sign in with email</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <form noValidate onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Email Address</label>
                <input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={adminEmail}
                  onChange={(e) => {
                    setAdminEmail(e.target.value);
                    if (authError) setAuthError('');
                  }}
                  placeholder="admin@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-3 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs text-zinc-400">Password</label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      if (authError) setAuthError('');
                    }}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-white/15 bg-[#16171B] px-3.5 py-3 pr-10 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <FieldError message={authError} />
              <button
                type="submit"
                disabled={authBusy || googleBusy}
                className="btn-press w-full rounded-lg bg-white py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                {authBusy ? 'Signing In...' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  haptics.tap();
                  setShowRecover(true);
                  setAuthError('');
                }}
                className="w-full py-1.5 text-xs text-zinc-500 transition-colors hover:text-zinc-300 cursor-pointer"
              >
                Reset with owner recovery key
              </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'businesses', label: 'Businesses', icon: Building2 },
    { id: 'pricing', label: 'Pricing & Offers', icon: Tag },
    { id: 'transactions', label: 'Transactions', icon: CreditCard },
    { id: 'platform', label: 'Platform Content', icon: Settings },
    { id: 'seo', label: 'SEO & Analytics', icon: Globe },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
    { id: 'inquiries', label: 'Inquiries', icon: Mail },
    { id: 'security', label: 'Security', icon: KeyRound },
  ];

  return (
    <div className="relative flex min-h-screen text-slate-100">
      <AnimatedBackdrop variant="portal" />
      {/* Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-300/12 bg-[#080E1B]/85 p-5 backdrop-blur-xl lg:flex">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2 text-left font-display text-base font-bold tracking-[0.04em] text-white cursor-pointer"
        >
          <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-br from-emerald-400 via-sky-400 to-amber-300" />
          MNPROJECTS
        </button>
        <p className="mt-0.5 text-[11px] text-zinc-500">Super Admin Console</p>

        <nav className="mt-8 flex-1 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                haptics.tap();
                setTab(id);
              }}
              className={`btn-press flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors duration-200 cursor-pointer ${
                tab === id
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => {
            haptics.tap();
            void handleLogout();
          }}
          className="btn-press mt-6 flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400 transition-colors hover:text-white cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
          Sign out
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-300/12 bg-[#070B14]/82 px-5 py-3.5 backdrop-blur-xl lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-sm font-semibold text-white lg:hidden">
              Admin
            </span>
            <span className="hidden text-xs text-zinc-400 sm:inline">
              Super Admin / {NAV_ITEMS.find((n) => n.id === tab)?.label}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
            >
              View Site
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-zinc-300 hover:text-white lg:hidden whitespace-nowrap cursor-pointer"
            >
              Exit
            </button>
          </div>
        </header>

        {/* Mobile Tab Scroller */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/8 px-4 py-2.5 lg:hidden">
          {NAV_ITEMS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === id ? 'bg-white text-zinc-950' : 'bg-white/5 text-zinc-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <main className="mx-auto max-w-6xl px-5 py-7 lg:px-8">
          {issuedRecoveryKey && (
            <div className="mb-6 flex flex-col justify-between gap-3 rounded-xl border border-white/25 bg-[#16171B] p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold text-white">Save your owner recovery key offline</p>
                <p className="mt-1 font-mono text-sm tracking-wider text-zinc-200">{issuedRecoveryKey}</p>
                <p className="mt-1 text-[11px] text-zinc-400">Shown once. Required if you ever need to reset your Super Admin PIN.</p>
              </div>
              <button
                type="button"
                onClick={() => setIssuedRecoveryKey(null)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 self-start sm:self-center cursor-pointer"
              >
                I saved it
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div key="overview" className="space-y-8 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">Platform Overview</h2>
                  <p className="mt-1 text-xs text-zinc-400">Live records aggregated directly from PostgreSQL.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={openRegisterModal}
                    className="animated-cta btn-press inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    Register Business
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      void downloadAuthenticatedCsv('/api/admin/export/businesses', 'mnprojects-businesses.csv', 'admin');
                    }}
                    className="btn-press inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Export CSV
                  </button>
                </div>
              </div>

              {loadingTab && !dashboard ? (
                <>
                  <KpiSkeletonGrid count={8} cols="md:grid-cols-4" />
                  <TableSkeleton rows={5} columns={4} />
                </>
              ) : dashboard ? (
                <>
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    {[
                      { label: 'Registered Businesses', value: dashboard.stats.totalBusinesses },
                      { label: 'Active Businesses', value: dashboard.stats.activeBusinesses },
                      { label: 'Suspended', value: dashboard.stats.suspendedBusinesses },
                      { label: 'Monthly Recurring Rev.', value: dashboard.stats.mrrInr, isCurrency: true },
                      { label: 'Total Customers', value: dashboard.stats.totalCustomers },
                      { label: 'Loyalty Cards', value: dashboard.stats.totalCards },
                      { label: 'Stamps Issued', value: dashboard.stats.totalStamps },
                      { label: 'Rewards Redeemed', value: dashboard.stats.totalRedemptions },
                    ].map((item) => (
                      <div key={item.label} className="card-lift rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                        <p className="text-xs text-zinc-400">{item.label}</p>
                        <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                          <AnimatedNumber
                            value={item.value}
                            format={item.isCurrency ? formatInr : undefined}
                          />
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                    <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6 lg:col-span-2">
                      <h3 className="font-display text-sm font-semibold text-white">6-Month Growth &amp; Stamps</h3>
                      <div className="mt-5 h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={dashboard.growthChart}>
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
                            <Area type="monotone" dataKey="customers" stroke="#10B981" fill="rgba(16,185,129,0.2)" strokeWidth={2.2} />
                            <Area type="monotone" dataKey="stamps" stroke="#38BDF8" fill="rgba(56,189,248,0.14)" strokeWidth={2} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                      <h3 className="font-display text-sm font-semibold text-white">Subscription Mix</h3>
                      <div className="mt-5 space-y-4">
                        <div className="flex justify-between text-xs border-b border-white/8 pb-3">
                          <span className="text-zinc-400">Active paid subscriptions</span>
                          <span className="font-mono text-white tabular-nums"><AnimatedNumber value={dashboard.stats.activePaidSubscriptions} /></span>
                        </div>
                        <div className="flex justify-between text-xs border-b border-white/8 pb-3">
                          <span className="text-zinc-400">Trial subscriptions</span>
                          <span className="font-mono text-white tabular-nums"><AnimatedNumber value={dashboard.stats.trialSubscriptions} /></span>
                        </div>
                        <div className="flex justify-between text-xs border-b border-white/8 pb-3">
                          <span className="text-zinc-400">Suspicious stamp flags</span>
                          <span className="font-mono text-white tabular-nums"><AnimatedNumber value={dashboard.stats.suspiciousTransactions} /></span>
                        </div>
                        <div className="flex justify-between text-xs border-b border-white/8 pb-3">
                          <span className="text-zinc-400">Open inquiries</span>
                          <span className="font-mono text-white tabular-nums"><AnimatedNumber value={dashboard.stats.openInquiries} /></span>
                        </div>
                        {dashboard.planDistribution.map((pd) => (
                          <div key={pd.planCode} className="flex justify-between text-xs">
                            <span className="capitalize text-zinc-400">{pd.planCode} plan</span>
                            <span className="font-mono text-zinc-200 tabular-nums">{pd.count} businesses</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                    <h3 className="font-display text-sm font-semibold text-white">Recent Activity</h3>
                    {dashboard.recentLogs.length === 0 ? (
                      <div className="mt-4">
                        <EmptyState
                          illustration="table"
                          title="No activity recorded yet"
                          description="Security events, business approvals, and plan updates will appear here automatically."
                        />
                      </div>
                    ) : (
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-zinc-500">
                            <tr>
                              <th className="pb-2.5 font-medium">Action</th>
                              <th className="pb-2.5 font-medium">Actor</th>
                              <th className="pb-2.5 font-medium">Entity</th>
                              <th className="pb-2.5 text-right font-medium">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/6">
                            {dashboard.recentLogs.map((log) => (
                              <tr key={log.id} className="transition-colors hover:bg-white/[0.03]">
                                <td className="py-2.5 font-mono text-zinc-200">{log.action}</td>
                                <td className="py-2.5 text-zinc-400">{log.actorName}</td>
                                <td className="py-2.5 text-zinc-400">{log.entityType}</td>
                                <td className="py-2.5 text-right font-mono text-zinc-500 tabular-nums">
                                  {formatDateTime(log.createdAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

          {/* BUSINESSES */}
          {tab === 'businesses' && (
            <div key="businesses" className="space-y-6 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-white">Business Management</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                    <input
                      type="text"
                      value={bizSearch}
                      onChange={(e) => setBizSearch(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void loadTabData('businesses')}
                      placeholder="Search name, code, phone..."
                      className="rounded-lg border border-white/12 bg-[#121316] pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white/40 focus:outline-none"
                    />
                  </div>
                  <select
                    value={bizFilter}
                    onChange={(e) => setBizFilter(e.target.value)}
                    className="rounded-lg border border-white/12 bg-[#121316] px-3 py-2 text-xs text-white focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="pending">Pending</option>
                    <option value="suspended">Suspended</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadTabData('businesses')}
                    className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 cursor-pointer"
                  >
                    Filter
                  </button>
                  <button
                    type="button"
                    onClick={openRegisterModal}
                    className="animated-cta btn-press inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                    Register Business
                  </button>
                </div>
              </div>

              {loadingTab && businesses.length === 0 ? (
                <TableSkeleton rows={5} columns={7} />
              ) : businesses.length === 0 ? (
                <EmptyState
                  illustration="cards"
                  title="No businesses match this filter"
                  description="Registered stores appear here once owners sign up. Try clearing your search filter."
                  actionLabel={bizSearch || bizFilter !== 'all' ? 'Reset filters' : undefined}
                  onAction={() => {
                    setBizSearch('');
                    setBizFilter('all');
                  }}
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-zinc-500">
                      <tr>
                        <th className="px-5 py-3 font-medium">Business</th>
                        <th className="px-5 py-3 font-medium">Code</th>
                        <th className="px-5 py-3 font-medium">Owner · Phone</th>
                        <th className="px-5 py-3 font-medium">Plan</th>
                        <th className="px-5 py-3 text-right font-medium">Customers</th>
                        <th className="px-5 py-3 font-medium">Status</th>
                        <th className="px-5 py-3 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {businesses.map((b) => (
                        <tr key={b.id} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-5 py-3 font-medium text-white">
                            {b.name}
                            <div className="text-[11px] font-normal text-zinc-500">{b.category} · {b.city || 'India'}</div>
                          </td>
                          <td className="px-5 py-3 font-mono text-zinc-300">{b.businessCode}</td>
                          <td className="px-5 py-3 text-zinc-300">
                            {b.ownerName}
                            <div className="font-mono text-[11px] text-zinc-500">{b.phone}</div>
                          </td>
                          <td className="px-5 py-3 capitalize text-zinc-300">{b.planCode}</td>
                          <td className="px-5 py-3 text-right font-mono tabular-nums text-zinc-200">
                            {b.customerCount ?? 0}
                          </td>
                          <td className="px-5 py-3 capitalize text-zinc-300 transition-colors">{b.status}</td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                haptics.tap();
                                setSelectedBiz(b);
                              }}
                              className="btn-press rounded border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                            >
                              Manage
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

          {/* PRICING & OFFERS */}
          {tab === 'pricing' && (
            <div key="pricing" className="space-y-8 animate-fade-up">
              <h2 className="font-display text-2xl font-bold text-white">Subscription Plans &amp; Offers</h2>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {plans.map((p, idx) => (
                  <div key={p.id} className="card-lift space-y-3 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                    <div className="flex items-center justify-between">
                      <input
                        value={p.name}
                        onChange={(e) => {
                          const next = [...plans];
                          next[idx] = { ...p, name: e.target.value };
                          setPlans(next);
                        }}
                        className="bg-transparent font-display text-lg font-semibold text-white focus:outline-none"
                      />
                      <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.isActive}
                          onChange={(e) => {
                            void togglePlanActive(p, e.target.checked);
                          }}
                        />
                        Active
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <label>
                        <span className="text-zinc-500">Monthly (₹)</span>
                        <input
                          type="number"
                          value={p.monthlyPriceInr}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, monthlyPriceInr: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                        />
                      </label>
                      <label>
                        <span className="text-zinc-500">Yearly (₹)</span>
                        <input
                          type="number"
                          value={p.yearlyPriceInr}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, yearlyPriceInr: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                        />
                      </label>
                      <label>
                        <span className="text-zinc-500">Max Customers</span>
                        <input
                          type="number"
                          value={p.maxCustomers}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, maxCustomers: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                        />
                      </label>
                      <label>
                        <span className="text-zinc-500">Max Staff</span>
                        <input
                          type="number"
                          value={p.maxStaff}
                          onChange={(e) => {
                            const next = [...plans];
                            next[idx] = { ...p, maxStaff: Number(e.target.value) };
                            setPlans(next);
                          }}
                          className="mt-1 w-full rounded border border-white/12 bg-[#16171B] px-2.5 py-1.5 font-mono text-white"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => void savePlan(p)}
                      className="w-full rounded-lg bg-white py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                    >
                      Save {p.name}
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6">
                <h3 className="font-display text-sm font-semibold text-white">Promotional Offers</h3>
                <form onSubmit={createOffer} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    required
                    value={newOffer.code}
                    onChange={(e) => setNewOffer({ ...newOffer, code: e.target.value.toUpperCase() })}
                    placeholder="LAUNCH20"
                    className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    required
                    value={newOffer.title}
                    onChange={(e) => setNewOffer({ ...newOffer, title: e.target.value })}
                    placeholder="Festive launch discount"
                    className="rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white sm:col-span-2"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={newOffer.discountPercent}
                      onChange={(e) => setNewOffer({ ...newOffer, discountPercent: Number(e.target.value) })}
                      className="w-20 rounded-lg border border-white/12 bg-[#16171B] px-2.5 py-2 font-mono text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="flex-1 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>

                <div className="mt-5 divide-y divide-white/8 text-xs">
                  {offers.length === 0 ? (
                    <div className="pt-2">
                      <EmptyState
                        illustration="table"
                        title="No promotional offers active"
                        description="Create a discount code above to share launch or seasonal offers on the pricing section."
                      />
                    </div>
                  ) : (
                    offers.map((o) => (
                      <div key={o.id} className="flex items-center justify-between py-3 transition-colors hover:bg-white/[0.02]">
                        <div>
                          <span className="font-mono font-semibold text-white">{o.code}</span>
                          <span className="mx-2 text-zinc-600">·</span>
                          <span className="text-zinc-300">{o.discountPercent}% off</span>
                          <span className="mx-2 text-zinc-600">·</span>
                          <span className="text-zinc-400">{o.title}</span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete offer ${o.code}`}
                          onClick={() => {
                            haptics.warning();
                            setDeleteOfferTarget(o);
                          }}
                          className="btn-press text-zinc-500 transition-colors hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PLATFORM CONTENT */}
          {tab === 'platform' && (
            <form key="platform" onSubmit={saveSettings} className="max-w-2xl space-y-5 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6 animate-fade-up">
              <h2 className="font-display text-xl font-bold text-white">Platform Branding &amp; Content</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="text-zinc-400">Brand Name</span>
                  <input
                    value={settingsForm.brandName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, brandName: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs">
                  <span className="text-zinc-400">Platform Name</span>
                  <input
                    value={settingsForm.platformName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, platformName: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>
              <label className="block text-xs">
                <span className="text-zinc-400">Hero Headline</span>
                <input
                  value={settingsForm.heroHeadline}
                  onChange={(e) => setSettingsForm({ ...settingsForm, heroHeadline: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="block text-xs">
                <span className="text-zinc-400">Hero Subtitle</span>
                <textarea
                  rows={3}
                  value={settingsForm.heroSubtitle}
                  onChange={(e) => setSettingsForm({ ...settingsForm, heroSubtitle: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="block text-xs">
                <span className="text-zinc-400">Promotional Top Banner (leave blank to hide)</span>
                <input
                  value={settingsForm.promoBannerText}
                  onChange={(e) => setSettingsForm({ ...settingsForm, promoBannerText: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                />
              </label>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="text-zinc-400">Contact Phone</span>
                  <input
                    value={settingsForm.contactPhone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, contactPhone: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-sm text-white"
                  />
                </label>
                <label className="text-xs">
                  <span className="text-zinc-400">Support Hours</span>
                  <input
                    value={settingsForm.supportHours}
                    onChange={(e) => setSettingsForm({ ...settingsForm, supportHours: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>
              <label className="block text-xs">
                <span className="text-zinc-400">Contact Address</span>
                <input
                  value={settingsForm.contactAddress}
                  onChange={(e) => setSettingsForm({ ...settingsForm, contactAddress: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
                />
              </label>

              <div className="rounded-xl border border-emerald-400/20 bg-[#080F1D]/70 p-4 space-y-3">
                <p className="text-xs font-semibold text-emerald-200">
                  Global Stamp Limit Rule
                </p>
                <label className="block text-xs max-w-xs">
                  <span className="text-slate-300">Default Max Stamps Per Scan (1–25)</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={settingsForm.defaultMaxStampsPerScan ?? 5}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        defaultMaxStampsPerScan: Math.max(1, Math.min(25, Number(e.target.value) || 5)),
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 font-mono text-sm text-white"
                  />
                  <span className="mt-1 block text-[11px] text-slate-400">
                    Used when registering new businesses. Staff can pick any number up to this maximum, never higher.
                  </span>
                </label>
              </div>

              <div className="rounded-xl border border-sky-400/20 bg-[#080F1D]/70 p-4 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-sky-200">
                    Super Admin Public Details (shown at bottom of website)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Displays a small portrait and your details inside the footer card.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  {settingsForm.adminPhotoUrl ? (
                    <img
                      src={settingsForm.adminPhotoUrl}
                      alt={settingsForm.adminDisplayName || 'KOMAL MN'}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full border border-emerald-300/40 object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-300/35 bg-gradient-to-br from-emerald-500/25 to-sky-500/20 font-display text-sm font-bold text-white">
                      {(settingsForm.adminDisplayName || 'KOMAL MN')
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || '')
                        .join('') || 'KM'}
                    </div>
                  )}
                  <div className="space-y-1.5 text-xs">
                    <label className="inline-block cursor-pointer rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 font-medium text-white hover:bg-white/15">
                      Upload Small Photo (max 400 KB)
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleAdminPhotoFile(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                    {settingsForm.adminPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setSettingsForm({ ...settingsForm, adminPhotoUrl: null })}
                        className="ml-2 text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        Remove photo
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 text-xs">
                  <label>
                    <span className="text-slate-300">Super Admin Name</span>
                    <input
                      value={settingsForm.adminDisplayName ?? 'KOMAL MN'}
                      onChange={(e) => setSettingsForm({ ...settingsForm, adminDisplayName: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label>
                    <span className="text-slate-300">Role / Title</span>
                    <input
                      value={settingsForm.adminTitle ?? 'Founder & Super Admin'}
                      onChange={(e) => setSettingsForm({ ...settingsForm, adminTitle: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="text-slate-300">Short Bio / Details (optional)</span>
                    <textarea
                      rows={2}
                      value={settingsForm.adminBio ?? ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, adminBio: e.target.value })}
                      placeholder="Add any bio or company background you want visitors to see..."
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 text-sm text-white placeholder:text-slate-500"
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="text-slate-300">Location / Contact Note (optional)</span>
                    <input
                      value={settingsForm.adminContactNote ?? ''}
                      onChange={(e) => setSettingsForm({ ...settingsForm, adminContactNote: e.target.value })}
                      placeholder="e.g. Bengaluru · Direct onboarding support"
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 text-sm text-white placeholder:text-slate-500"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-sky-400/20 bg-[#080F1D]/70 p-4 space-y-2.5">
                <p className="text-xs font-semibold text-sky-300">
                  SEO &amp; Search Preview
                </p>
                <p className="text-[11px] text-slate-400">
                  Search engines read your base tags from <span className="font-mono text-slate-300">index.html</span> (title, meta description, OpenGraph, Twitter Card &amp; Schema.org JSON-LD), and the live browser tab updates automatically from your Platform Name and Hero Subtitle above.
                </p>
                <div className="rounded-lg border border-white/10 bg-[#0C1322] p-3.5 space-y-1">
                  <p className="truncate text-[11px] text-emerald-300/80">
                    {typeof window !== 'undefined' ? window.location.origin : 'https://loyalty.mnprojects.in'}
                  </p>
                  <p className="truncate text-sm font-semibold text-sky-300">
                    {settingsForm.platformName || 'MNPROJECTS LOYALTY'} — Smart Digital Loyalty, QR &amp; Customer Management
                  </p>
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                    {settingsForm.heroSubtitle ||
                      'Smart digital loyalty cards, QR rewards, staff scanner, and multi-tenant customer management platform built for businesses across India.'}
                  </p>
                </div>
              </div>

              <button
                type="submit"
                className="animated-cta btn-press rounded-lg px-5 py-2.5 text-xs font-bold text-slate-950 cursor-pointer"
              >
                Save Platform Settings
              </button>
            </form>
          )}

          {/* SEO & ANALYTICS */}
          {tab === 'seo' && (
            <SeoAdminPanel
              key="seo"
              onNotify={showNotice}
              onSeoUpdated={onConfigUpdated}
            />
          )}

          {/* TRANSACTIONS */}
          {tab === 'transactions' && (
            <div key="transactions" className="space-y-6 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-white">Transactions &amp; Payments</h2>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlySuspicious}
                      onChange={(e) => {
                        haptics.tap();
                        setOnlySuspicious(e.target.checked);
                      }}
                    />
                    Suspicious flags only
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.tap();
                      void downloadAuthenticatedCsv('/api/admin/export/transactions', 'mnprojects-transactions.csv', 'admin');
                    }}
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    CSV
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                <h3 className="font-display text-sm font-semibold text-white">Stamp Transactions</h3>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-zinc-500">
                      <tr>
                        <th className="pb-2">Ref</th>
                        <th className="pb-2">Issued By</th>
                        <th className="pb-2 text-right">Stamps</th>
                        <th className="pb-2 text-right">Amount</th>
                        <th className="pb-2">Flag</th>
                        <th className="pb-2 text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {txData.stamps
                        .filter((s) => (!onlySuspicious ? true : Boolean(s.suspiciousFlag)))
                        .map((s) => (
                          <tr key={String(s.id)}>
                            <td className="py-2.5 font-mono text-zinc-200">{String(s.referenceCode)}</td>
                            <td className="py-2.5 text-zinc-400">{String(s.issuedByName)}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-white">{String(s.stampsDelta)}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-zinc-300">
                              {formatInr(Number(s.purchaseAmountInr ?? 0))}
                            </td>
                            <td className="py-2.5 text-xs">{s.suspiciousFlag ? 'Flagged' : 'Normal'}</td>
                            <td className="py-2.5 text-right font-mono text-zinc-500">{formatDateTime(String(s.createdAt))}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {loadingTab && txData.payments.length === 0 && txData.stamps.length === 0 ? (
                <TableSkeleton rows={5} columns={5} />
              ) : (
                <div className="rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5">
                  <h3 className="font-display text-sm font-semibold text-white">Subscription Payment History</h3>
                  {txData.payments.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState
                        illustration="table"
                        title="No subscription payments yet"
                        description="Verified Razorpay orders and renewals will appear in this ledger once businesses complete checkout."
                      />
                    </div>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-zinc-500">
                          <tr>
                            <th className="pb-2">Order ID</th>
                            <th className="pb-2">Plan</th>
                            <th className="pb-2 text-right">Amount</th>
                            <th className="pb-2">Status</th>
                            <th className="pb-2 text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6">
                          {txData.payments.map((p) => (
                            <tr key={String(p.id)} className="transition-colors hover:bg-white/[0.03]">
                              <td className="py-2.5 font-mono text-zinc-300">{String(p.razorpayOrderId ?? '—')}</td>
                              <td className="py-2.5 capitalize text-zinc-300">{String(p.planCode)} · {String(p.billingCycle)}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums text-white">{formatInr(Number(p.amountInr ?? 0))}</td>
                              <td className="py-2.5 capitalize text-zinc-300">{String(p.status)}</td>
                              <td className="py-2.5 text-right font-mono text-zinc-500">{formatDate(String(p.createdAt))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* AUDIT LOGS */}
          {tab === 'audit' && (
            <div key="audit" className="space-y-5 animate-fade-up">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-white">Security Audit Logs</h2>
                <button
                  type="button"
                  onClick={() => {
                    haptics.tap();
                    void downloadAuthenticatedCsv('/api/admin/export/audit-logs', 'mnprojects-audit-logs.csv', 'admin');
                  }}
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white transition-colors hover:bg-white/10 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Export CSV
                </button>
              </div>
              {loadingTab && auditLogs.length === 0 ? (
                <TableSkeleton rows={6} columns={4} />
              ) : auditLogs.length === 0 ? (
                <EmptyState
                  illustration="table"
                  title="No audit events yet"
                  description="Admin sign-ins, business status updates, and security changes are recorded here."
                />
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-zinc-500">
                      <tr>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Actor</th>
                        <th className="px-4 py-3">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {auditLogs.map((l) => (
                        <tr key={l.id} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5 font-mono text-zinc-500">{formatDateTime(l.createdAt)}</td>
                          <td className="px-4 py-2.5 font-mono text-zinc-200">{l.action}</td>
                          <td className="px-4 py-2.5 text-zinc-400">{l.actorName} · {l.actorType}</td>
                          <td className="px-4 py-2.5 font-mono text-zinc-500">{l.ipAddress || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* INQUIRIES */}
          {tab === 'inquiries' && (
            <div key="inquiries" className="space-y-5 animate-fade-up">
              <h2 className="font-display text-2xl font-bold text-white">Onboarding Inquiries</h2>
              <div className="space-y-3">
                {loadingTab && inquiries.length === 0 ? (
                  <TableSkeleton rows={4} columns={3} />
                ) : inquiries.length === 0 ? (
                  <EmptyState
                    illustration="inbox"
                    title="No onboarding inquiries yet"
                    description="Callback requests submitted through the landing page contact form will show up here."
                  />
                ) : (
                  inquiries.map((inq) => (
                    <div key={String(inq.id)} className="card-lift flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-5 sm:flex-row sm:items-start">
                      <div>
                        <p className="font-display text-sm font-semibold text-white">
                          {String(inq.name)} {inq.businessName ? `· ${String(inq.businessName)}` : ''}
                        </p>
                        <p className="mt-1 font-mono text-xs text-zinc-400">
                          {String(inq.phone)} · {String(inq.category)} · {formatDateTime(String(inq.createdAt))}
                        </p>
                        <p className="mt-2.5 text-sm text-zinc-300">{String(inq.message)}</p>
                      </div>
                      {inq.status === 'new' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            haptics.success();
                            await apiRequest(`/api/admin/inquiries/${String(inq.id)}`, { method: 'PATCH' }, 'admin');
                            showNotice('ok', 'Inquiry marked as reviewed.');
                            void loadTabData('inquiries');
                          }}
                          className="btn-press rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-200 transition-colors hover:bg-white/10 whitespace-nowrap cursor-pointer"
                        >
                          Mark reviewed
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-500">Reviewed</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SECURITY / UPDATE EMAIL & PASSWORD */}
          {tab === 'security' && (
            <form
              key="security"
              noValidate
              onSubmit={handleChangeCredentials}
              className="max-w-md space-y-4 rounded-xl border border-white/10 bg-[#0C1322]/78 backdrop-blur-xl p-6 animate-fade-up"
            >
              <h2 className="font-display text-xl font-bold text-white">Admin Email &amp; Password</h2>
              <p className="text-xs text-zinc-400">
                Update your Super Admin login credentials stored in the database. If you sign in via Supabase Auth or environment variables, update them there instead.
              </p>
              <label className="block text-xs">
                <span className="text-zinc-400">Current Password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={changeCredsForm.currentPassword}
                  onChange={(e) => {
                    setChangeCredsForm({ ...changeCredsForm, currentPassword: e.target.value });
                    if (changeCredsErrors.currentPassword) setChangeCredsErrors((c) => ({ ...c, currentPassword: undefined }));
                  }}
                  placeholder="Required if already set in database"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/40 focus:outline-none"
                />
                <FieldError message={changeCredsErrors.currentPassword} />
              </label>
              <label className="block text-xs">
                <span className="text-zinc-400">New Admin Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={changeCredsForm.newEmail}
                  onChange={(e) => {
                    setChangeCredsForm({ ...changeCredsForm, newEmail: e.target.value });
                    if (changeCredsErrors.newEmail) setChangeCredsErrors((c) => ({ ...c, newEmail: undefined }));
                  }}
                  placeholder="admin@example.com"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/40 focus:outline-none"
                />
                <FieldError message={changeCredsErrors.newEmail} />
              </label>
              <label className="block text-xs">
                <span className="text-zinc-400">New Password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={changeCredsForm.newPassword}
                  onChange={(e) => {
                    setChangeCredsForm({ ...changeCredsForm, newPassword: e.target.value });
                    if (changeCredsErrors.newPassword) setChangeCredsErrors((c) => ({ ...c, newPassword: undefined }));
                  }}
                  placeholder="Minimum 8 characters"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/40 focus:outline-none"
                />
                <FieldError message={changeCredsErrors.newPassword} />
              </label>
              <label className="block text-xs">
                <span className="text-zinc-400">Confirm New Password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={changeCredsForm.confirm}
                  onChange={(e) => {
                    setChangeCredsForm({ ...changeCredsForm, confirm: e.target.value });
                    if (changeCredsErrors.confirm) setChangeCredsErrors((c) => ({ ...c, confirm: undefined }));
                  }}
                  placeholder="Re-enter new password"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 transition-colors focus:border-white/40 focus:outline-none"
                />
                <FieldError message={changeCredsErrors.confirm} />
              </label>
              <button
                type="submit"
                className="btn-press w-full rounded-lg bg-white py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
              >
                Update Email &amp; Password
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Business detail spring drawer */}
      <SpringSheet
        open={Boolean(selectedBiz)}
        onClose={() => setSelectedBiz(null)}
        variant="side"
        maxWidth="max-w-md"
        title={selectedBiz?.name}
        subtitle={
          selectedBiz ? `${selectedBiz.businessCode} · ${selectedBiz.category} · ${selectedBiz.status}` : undefined
        }
      >
        {selectedBiz && (
          <div className="space-y-6">
            <div className="space-y-3 border-y border-white/10 py-5 text-xs text-zinc-300">
              <div className="flex justify-between gap-4">
                <span className="text-zinc-500">Owner</span>
                <span className="text-right text-white">{selectedBiz.ownerName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-zinc-500">Mobile</span>
                <span className="font-mono text-right text-white">{selectedBiz.phone}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-zinc-500">Address</span>
                <span className="text-right text-zinc-200">{selectedBiz.address}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-zinc-500">Plan</span>
                <span className="capitalize text-right text-white">{selectedBiz.planCode}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-zinc-500">Registered</span>
                <span className="font-mono text-right text-zinc-300">{formatDateTime(selectedBiz.createdAt)}</span>
              </div>
            </div>

            <div className="rounded-xl border border-amber-400/25 bg-[#080F1D]/85 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-amber-200">
                Max Stamps Per Scan (Super Admin Limit)
              </p>
              <p className="text-[11px] text-slate-400">
                Staff at {selectedBiz.name} can only award up to this number per scan (1–25).
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={bizMaxStampsDraft}
                  onChange={(e) => setBizMaxStampsDraft(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                  className="w-24 rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 font-mono text-sm text-white focus:border-amber-300 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingBizLimit}
                  onClick={() => void saveBizMaxStamps()}
                  className="btn-press rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  {savingBizLimit ? 'Saving...' : 'Save Limit'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-sky-400/25 bg-[#080F1D]/85 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200">
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Business Login Credentials
                </p>
                <span className={`text-[11px] font-medium ${selectedBiz.hasLoginPassword ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {selectedBiz.hasLoginPassword ? 'Password Set' : 'Not Set'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Owner signs in with Business ID <span className="font-mono text-white">{selectedBiz.businessCode}</span> and this password (no OTP required).
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={bizPasswordDraft}
                  onChange={(e) => setBizPasswordDraft(e.target.value)}
                  placeholder="Enter new password (6+ chars)"
                  className="flex-1 rounded-lg border border-white/15 bg-[#0C1322] px-3 py-2 font-mono text-xs text-white focus:border-sky-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBizPasswordDraft(generateStrongPassword())}
                  className="btn-press rounded-lg border border-white/15 px-2.5 py-2 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  Auto
                </button>
                <button
                  type="button"
                  disabled={savingBizPassword || bizPasswordDraft.trim().length < 6}
                  onClick={() => void saveBizLoginPassword()}
                  className="btn-press rounded-lg bg-sky-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300 disabled:opacity-50 cursor-pointer"
                >
                  {savingBizPassword ? 'Saving...' : 'Set'}
                </button>
              </div>
            </div>

            {selectedBiz.businessQrToken && (
              <div className="rounded-xl border border-emerald-400/25 bg-[#080F1D]/85 p-4 text-center space-y-3">
                <p className="text-xs font-semibold text-emerald-200">
                  Counter Store QR (External Wallet Site)
                </p>
                <div className="flex justify-center">
                  <QrCodeDisplay
                    value={buildJoinWalletUrl(selectedBiz.businessQrToken, walletBaseUrl)}
                    size={148}
                    downloadName={`${selectedBiz.slug}-store-qr.png`}
                    lightSurface
                  />
                </div>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        buildJoinWalletUrl(selectedBiz.businessQrToken, walletBaseUrl),
                        'Store wallet link',
                      )
                    }
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-white/15 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    Copy Link
                  </button>
                  <a
                    href={buildJoinWalletUrl(selectedBiz.businessQrToken, walletBaseUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-[11px] font-medium text-sky-100 hover:bg-sky-500/25"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open Wallet
                  </a>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {selectedBiz.status !== 'active' && (
                <button
                  type="button"
                  onClick={() => void updateBizStatus(selectedBiz, 'active')}
                  className="btn-press w-full rounded-lg bg-white px-3.5 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 cursor-pointer"
                >
                  Approve / Activate Business
                </button>
              )}
              {selectedBiz.status !== 'suspended' && (
                <button
                  type="button"
                  onClick={() => void updateBizStatus(selectedBiz, 'suspended')}
                  className="btn-press w-full rounded-lg border border-white/20 px-3.5 py-2.5 text-xs text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                >
                  Suspend Business
                </button>
              )}
              {selectedBiz.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => void updateBizStatus(selectedBiz, 'rejected')}
                  className="btn-press w-full rounded-lg border border-white/20 px-3.5 py-2.5 text-xs text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                >
                  Reject Application
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  haptics.warning();
                  setDeleteTarget(selectedBiz);
                }}
                className="btn-press mt-4 w-full rounded-lg border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300 transition-colors hover:bg-red-950/60 cursor-pointer"
              >
                Delete Business Permanently
              </button>
            </div>
          </div>
        )}
      </SpringSheet>

      {/* Delete confirmation spring modals */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : ''}
        description="Are you sure? This permanently removes the business, its loyalty programs, customer cards, and transaction records. This action cannot be undone."
        confirmLabel="Confirm Delete"
        busy={deleteBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteBiz()}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteOfferTarget)}
        title={deleteOfferTarget ? `Delete offer ${deleteOfferTarget.code}?` : ''}
        description="Are you sure you want to permanently remove this promotional offer? This action cannot be undone."
        confirmLabel="Confirm Delete"
        busy={deleteBusy}
        onCancel={() => setDeleteOfferTarget(null)}
        onConfirm={() => void confirmDeleteOffer()}
      />

      {/* Admin Register Business Modal */}
      <SpringSheet
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        variant="modal"
        maxWidth="max-w-2xl"
        title={createdBizResult ? 'Business Registered Successfully' : 'Register New Business'}
        subtitle={
          createdBizResult
            ? 'Share the credentials and counter QR standee with the business owner.'
            : 'Creates an isolated tenant, owner staff PIN, default loyalty card, and external wallet QR link.'
        }
      >
        {createdBizResult ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-400 text-slate-950 shrink-0">
                <Check className="h-5 w-5" strokeWidth={2.2} />
              </div>
              <div className="text-xs space-y-1">
                <p className="font-semibold text-white">{createdBizResult.business.name}</p>
                <p className="text-emerald-200">
                  Business ID: <span className="font-mono font-bold text-white">{createdBizResult.credentials.businessCode}</span>
                  {createdBizResult.credentials.assignedPassword && (
                    <>
                      {' '}· Login Password:{' '}
                      <span className="font-mono font-bold text-white">{createdBizResult.credentials.assignedPassword}</span>
                    </>
                  )}
                </p>
                <p className="text-[11px] text-emerald-100/80">
                  Owner Staff ID: <span className="font-mono">{createdBizResult.credentials.ownerStaffCode}</span> ·
                  Phone: <span className="font-mono">{createdBizResult.credentials.ownerPhone}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3 rounded-xl border border-white/12 bg-[#080F1D]/85 p-5">
              <p className="text-xs font-semibold text-sky-200">
                Generated Store QR Code (opens standalone Customer Wallet)
              </p>
              <QrCodeDisplay
                value={buildJoinWalletUrl(createdBizResult.business.businessQrToken, walletBaseUrl)}
                size={190}
                downloadName={`${createdBizResult.business.slug}-wallet-qr.png`}
                lightSurface
              />
              <p className="w-full break-all rounded-lg border border-white/10 bg-[#0C1322] px-3 py-2 text-center font-mono text-[11px] text-sky-200">
                {buildJoinWalletUrl(createdBizResult.business.businessQrToken, walletBaseUrl)}
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      buildJoinWalletUrl(createdBizResult.business.businessQrToken, walletBaseUrl),
                      'External wallet QR link',
                    )
                  }
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/15 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Wallet Link
                </button>
                <a
                  href={buildJoinWalletUrl(createdBizResult.business.businessQrToken, walletBaseUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open External Wallet
                </a>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setRegisterOpen(false);
                  setCreatedBizResult(null);
                }}
                className="btn-press rounded-lg border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleRegisterBusiness} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 text-xs">
              <label>
                <span className="text-slate-300">Business Name *</span>
                <input
                  value={registerForm.name}
                  onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                  placeholder="Roast & Grain Café"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Owner Full Name *</span>
                <input
                  value={registerForm.ownerName}
                  onChange={(e) => setRegisterForm({ ...registerForm, ownerName: e.target.value })}
                  placeholder="Karan Nair"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Owner Mobile Number *</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={registerForm.phone}
                  onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                  placeholder="9876543210"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Category</span>
                <select
                  value={registerForm.category}
                  onChange={(e) => setRegisterForm({ ...registerForm, category: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="Cafe">Café</option>
                  <option value="Restaurant">Restaurant</option>
                  <option value="Bakery">Bakery</option>
                  <option value="Salon">Salon &amp; Spa</option>
                  <option value="Supermarket">Supermarket</option>
                  <option value="Retail">Retail Shop</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className="text-slate-300">Business Address *</span>
                <input
                  value={registerForm.address}
                  onChange={(e) => setRegisterForm({ ...registerForm, address: e.target.value })}
                  placeholder="12th Main Road, Indiranagar"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">City</span>
                <input
                  value={registerForm.city}
                  onChange={(e) => setRegisterForm({ ...registerForm, city: e.target.value })}
                  placeholder="Bengaluru"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Business Login Password (6+ chars) *</span>
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      value={registerForm.loginPassword}
                      onChange={(e) => setRegisterForm({ ...registerForm, loginPassword: e.target.value })}
                      placeholder="Set owner dashboard password"
                      className="w-full rounded-lg border border-sky-400/35 bg-[#080F1D] px-3 py-2 pr-9 font-mono text-sm text-white focus:border-sky-300 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showRegPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRegisterForm({ ...registerForm, loginPassword: generateStrongPassword() })}
                    className="btn-press rounded-lg border border-white/15 px-2.5 py-2 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
              </label>
              <label>
                <span className="text-slate-300">Owner Counter Password (4+ chars)</span>
                <input
                  type="text"
                  maxLength={64}
                  value={registerForm.ownerStaffPin}
                  onChange={(e) =>
                    setRegisterForm({
                      ...registerForm,
                      ownerStaffPin: e.target.value,
                    })
                  }
                  placeholder="Default: 1234"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Plan</span>
                <select
                  value={registerForm.planCode}
                  onChange={(e) => setRegisterForm({ ...registerForm, planCode: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="starter">Starter</option>
                  <option value="growth">Growth</option>
                  <option value="pro">Pro</option>
                </select>
              </label>
              <label>
                <span className="text-slate-300">Billing Cycle</span>
                <select
                  value={registerForm.billingCycle}
                  onChange={(e) =>
                    setRegisterForm({
                      ...registerForm,
                      billingCycle: e.target.value as 'monthly' | 'yearly',
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </label>
              <label>
                <span className="text-slate-300">Card Finish Theme</span>
                <select
                  value={registerForm.cardTheme}
                  onChange={(e) => setRegisterForm({ ...registerForm, cardTheme: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="emerald">Emerald Gold</option>
                  <option value="sapphire">Sapphire Cyan</option>
                  <option value="rosegold">Rose Gold</option>
                  <option value="amber">Amber Reserve</option>
                  <option value="obsidian">Midnight Slate</option>
                  <option value="graphite">Graphite</option>
                  <option value="silver">Brushed Silver</option>
                </select>
              </label>
              <label>
                <span className="text-slate-300">Stamp Target (2–20)</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={registerForm.stampsRequired}
                  onChange={(e) =>
                    setRegisterForm({
                      ...registerForm,
                      stampsRequired: Math.max(2, Math.min(20, Number(e.target.value) || 9)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Max Stamps Per Scan (1–25)</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={registerForm.maxStampsPerScan}
                  onChange={(e) =>
                    setRegisterForm({
                      ...registerForm,
                      maxStampsPerScan: Math.max(1, Math.min(25, Number(e.target.value) || 5)),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 font-mono text-sm text-white focus:border-amber-300 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Reward Title</span>
                <input
                  value={registerForm.rewardTitle}
                  onChange={(e) => setRegisterForm({ ...registerForm, rewardTitle: e.target.value })}
                  placeholder="Free Signature Coffee"
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label>
                <span className="text-slate-300">Stamp Icon</span>
                <select
                  value={registerForm.stampIcon}
                  onChange={(e) => setRegisterForm({ ...registerForm, stampIcon: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#080F1D] px-3 py-2 text-sm text-white focus:border-emerald-400 focus:outline-none"
                >
                  <option value="coffee">Coffee</option>
                  <option value="star">Star</option>
                  <option value="crown">Crown</option>
                  <option value="scissors">Scissors</option>
                  <option value="bag">Shopping Bag</option>
                  <option value="gem">Gem</option>
                  <option value="check">Check</option>
                </select>
              </label>
            </div>

            <FieldError message={registerError} />

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                className="btn-press rounded-lg border border-white/15 px-4 py-2 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={registerBusy}
                className="animated-cta btn-press rounded-lg px-5 py-2 text-xs font-bold text-slate-950 disabled:opacity-50 cursor-pointer"
              >
                {registerBusy ? 'Registering...' : 'Register & Generate QR'}
              </button>
            </div>
          </form>
        )}
      </SpringSheet>

      <ToastHost notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
