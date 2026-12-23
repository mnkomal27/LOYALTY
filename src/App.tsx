import { useCallback, useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { AdminPortal } from './components/admin/AdminPortal';
import { BusinessPortal } from './components/business/BusinessPortal';
import { StaffPortal } from './components/staff/StaffPortal';
import { StandaloneWalletSite } from './components/wallet/StandaloneWalletSite';
import { apiRequest } from './lib/api';
import { parseStandaloneWalletRoute } from './lib/walletUrl';
import type { PlatformConfig, PortalView, PromoOffer, SubscriptionPlan } from './types';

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

  const loadPublic = useCallback(async () => {
    try {
      const [cfgRes, planRes] = await Promise.all([
        apiRequest<{ config: PlatformConfig | null }>('/api/public/config'),
        apiRequest<{ plans: SubscriptionPlan[]; offers: PromoOffer[] }>('/api/public/plans'),
      ]);
      if (cfgRes.config) setConfig(cfgRes.config);
      setPlans(planRes.plans);
      setOffers(planRes.offers);
    } catch {
      // keep clean empty state if server is warming up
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

  // Standalone external Customer Wallet site (opened by scanning generated QR codes)
  if (route.view === 'wallet' && route.walletMode && route.walletToken) {
    return (
      <StandaloneWalletSite
        mode={route.walletMode}
        token={route.walletToken}
        walletBaseUrl={config?.walletBaseUrl}
      />
    );
  }

  if (route.view === 'admin') {
    return (
      <AdminPortal
        walletBaseUrl={config?.walletBaseUrl}
        onNavigate={navigate}
        onConfigUpdated={() => void loadPublic()}
      />
    );
  }

  if (route.view === 'business') {
    return (
      <BusinessPortal
        walletBaseUrl={config?.walletBaseUrl}
        contactPhone={config?.contactPhone}
        plans={plans}
        onNavigate={navigate}
      />
    );
  }

  if (route.view === 'staff') {
    return <StaffPortal onNavigate={navigate} />;
  }

  return (
    <LandingPage
      config={config}
      plans={plans}
      offers={offers}
      initialPlanInterest={selectedPlan}
      scrollTarget={scrollTarget}
      onScrollTargetHandled={() => setScrollTarget(null)}
      onNavigate={navigate}
    />
  );
}
