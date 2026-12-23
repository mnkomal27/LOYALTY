import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { SeoManager } from './components/seo/SeoManager';
import { apiRequest } from './lib/api';
import { parseStandaloneWalletRoute } from './lib/walletUrl';
import type { PlatformConfig, PortalView, PromoOffer, PublicSeoPayload, SubscriptionPlan } from './types';

const AdminPortal = lazy(() =>
  import('./components/admin/AdminPortal').then((m) => ({ default: m.AdminPortal })),
);
const BusinessPortal = lazy(() =>
  import('./components/business/BusinessPortal').then((m) => ({ default: m.BusinessPortal })),
);
const StaffPortal = lazy(() =>
  import('./components/staff/StaffPortal').then((m) => ({ default: m.StaffPortal })),
);
const StandaloneWalletSite = lazy(() =>
  import('./components/wallet/StandaloneWalletSite').then((m) => ({ default: m.StandaloneWalletSite })),
);

function PortalLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-slate-300">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
        <p className="text-xs font-medium tracking-wide text-slate-400">Loading portal…</p>
      </div>
    </div>
  );
}

interface RouteState {
  view: PortalView;
  walletMode: 'join' | 'wallet' | null;
  walletToken: string | null;
}

function readInitialRoute(): RouteState {
  const walletRoute = parseStandaloneWalletRoute(window.location.pathname, window.location.search);
  if (walletRoute) {
    return {
      view: 'wallet',
      walletMode: walletRoute.mode,
      walletToken: walletRoute.token,
    };
  }
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  if (hash === 'admin' || hash === 'business' || hash === 'staff') {
    return { view: hash, walletMode: null, walletToken: null };
  }
  return { view: 'landing', walletMode: null, walletToken: null };
}

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => readInitialRoute());
  const [selectedPlan, setSelectedPlan] = useState<string>('starter');
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);

  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [offers, setOffers] = useState<PromoOffer[]>([]);
  const [seo, setSeo] = useState<PublicSeoPayload | null>(null);

  const loadPublic = useCallback(async () => {
    try {
      const data = await apiRequest<{
        config: PlatformConfig | null;
        plans: SubscriptionPlan[];
        offers: PromoOffer[];
        seo: PublicSeoPayload | null;
      }>('/api/public/bootstrap');
      if (data.config) setConfig(data.config);
      if (Array.isArray(data.plans)) setPlans(data.plans);
      if (Array.isArray(data.offers)) setOffers(data.offers);
      if (data.seo) setSeo(data.seo);
    } catch {
      // keep clean empty state if server is warming up or rate limited
    }
  }, []);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    const syncRoute = () => setRoute(readInitialRoute());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const navigate = (nextView: PortalView, opts?: { plan?: string; section?: string }) => {
    if (opts?.plan) setSelectedPlan(opts.plan);

    // Public self-registration is disabled; route to the Enquiry section on Home
    if (nextView === 'business-register') {
      window.history.pushState(null, '', '/');
      setRoute({ view: 'landing', walletMode: null, walletToken: null });
      setScrollTarget('enquiry');
      return;
    }

    if (nextView === 'landing') {
      window.history.pushState(null, '', '/');
      setRoute({ view: 'landing', walletMode: null, walletToken: null });
      if (opts?.section) {
        setScrollTarget(opts.section);
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      return;
    }

    window.history.pushState(null, '', `/#/${nextView}`);
    setRoute({ view: nextView, walletMode: null, walletToken: null });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const homeSeoAlt = seo?.pages?.find((p) => p.pageKey === 'home')?.defaultImageAlt;

  let activeScreen = (
    <LandingPage
      config={config}
      plans={plans}
      offers={offers}
      seoHomeAlt={homeSeoAlt}
      initialPlanInterest={selectedPlan}
      scrollTarget={scrollTarget}
      onScrollTargetHandled={() => setScrollTarget(null)}
      onNavigate={navigate}
    />
  );

  // Standalone external Customer Wallet site (opened by scanning generated QR codes)
  if (route.view === 'wallet' && route.walletMode && route.walletToken) {
    activeScreen = (
      <StandaloneWalletSite
        mode={route.walletMode}
        token={route.walletToken}
        walletBaseUrl={config?.walletBaseUrl}
      />
    );
  } else if (route.view === 'admin') {
    activeScreen = (
      <AdminPortal
        walletBaseUrl={config?.walletBaseUrl}
        onNavigate={navigate}
        onConfigUpdated={() => void loadPublic()}
      />
    );
  } else if (route.view === 'business') {
    activeScreen = (
      <BusinessPortal
        walletBaseUrl={config?.walletBaseUrl}
        contactPhone={config?.contactPhone}
        plans={plans}
        onNavigate={navigate}
      />
    );
  } else if (route.view === 'staff') {
    activeScreen = <StaffPortal onNavigate={navigate} />;
  }

  return (
    <>
      <SeoManager view={route.view} seo={seo} />
      <Suspense fallback={<PortalLoadingFallback />}>{activeScreen}</Suspense>
    </>
  );
}
