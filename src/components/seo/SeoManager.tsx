import { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import type { PortalView, PublicSeoPayload } from '../../types';

interface SeoManagerProps {
  view: PortalView;
  seo: PublicSeoPayload | null;
}

const CONSENT_KEY = 'mnp_analytics_consent'; // 'granted' | 'denied'
const GA_ID_RE = /^G-[A-Z0-9]{4,16}$/;
const VERIFY_RE = /^[A-Za-z0-9_-]{8,128}$/;

function setMetaTag(attr: 'name' | 'property', key: string, content: string | null) {
  const selector = `meta[${attr}="${key}"]`;
  const existing = document.head.querySelector(selector);
  if (!content) {
    if (existing) existing.remove();
    return;
  }
  if (existing) {
    existing.setAttribute('content', content);
    return;
  }
  const el = document.createElement('meta');
  el.setAttribute(attr, key);
  el.setAttribute('content', content);
  document.head.appendChild(el);
}

function setCanonical(href: string | null) {
  const existing = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    if (existing) existing.remove();
    return;
  }
  if (existing) {
    existing.setAttribute('href', href);
    return;
  }
  const link = document.createElement('link');
  link.setAttribute('rel', 'canonical');
  link.setAttribute('href', href);
  document.head.appendChild(link);
}

function safeAbsoluteUrl(maybeRelative: string | null | undefined, baseOrigin: string): string | null {
  if (!maybeRelative) return null;
  const trimmed = maybeRelative.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${baseOrigin}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function injectGa4(measurementId: string) {
  if (!GA_ID_RE.test(measurementId)) return;
  if (document.getElementById('mnp-ga4-script')) return;

  const w = window as unknown as {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  };
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag(...args: unknown[]) {
    w.dataLayer!.push(args);
  };
  w.gtag('js', new Date());
  w.gtag('config', measurementId, {
    anonymize_ip: true,
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.id = 'mnp-ga4-script';
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export function SeoManager({ view, seo }: SeoManagerProps) {
  const [consent, setConsent] = useState<'granted' | 'denied' | null>(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_KEY);
      return saved === 'granted' || saved === 'denied' ? saved : null;
    } catch {
      return null;
    }
  });

  const pageKey =
    view === 'business' || view === 'business-register'
      ? 'business'
      : view === 'staff'
        ? 'staff'
        : view === 'admin'
          ? 'admin'
          : view === 'wallet' || view === 'enroll' || view === 'customer'
            ? 'wallet'
            : 'home';

  useEffect(() => {
    const settings = seo?.settings;
    const page = seo?.pages?.find((p) => p.pageKey === pageKey);
    const origin =
      (settings?.siteUrl && safeAbsoluteUrl(settings.siteUrl, window.location.origin)?.replace(/\/+$/, '')) ||
      window.location.origin;

    const isPrivate = pageKey !== 'home';
    const title =
      page?.title ||
      (isPrivate
        ? `${pageKey.toUpperCase()} — MNPROJECTS LOYALTY`
        : 'MNPROJECTS LOYALTY — Digital Loyalty Cards & QR Rewards');
    const description =
      page?.metaDescription ||
      'Smart digital loyalty cards, QR stamp rewards, staff scanner, and customer management built for cafés, restaurants, salons, and retail stores in India.';
    const robots = isPrivate || page?.isIndexable === false ? 'noindex, nofollow' : 'index, follow';
    const canonical = isPrivate
      ? null
      : safeAbsoluteUrl(page?.canonicalUrl, origin) || `${origin}/`;
    const ogImg = safeAbsoluteUrl(page?.ogImage || settings?.defaultOgImage, origin);
    const orgName = settings?.organizationName || 'MNPROJECTS';

    document.title = title;
    setMetaTag('name', 'description', description);
    setMetaTag('name', 'keywords', page?.keywords || null);
    setMetaTag('name', 'robots', robots);
    setCanonical(canonical);

    const token = settings?.googleSiteVerification?.trim() || '';
    setMetaTag('name', 'google-site-verification', VERIFY_RE.test(token) ? token : null);

    setMetaTag('property', 'og:site_name', orgName);
    setMetaTag('property', 'og:type', 'website');
    setMetaTag('property', 'og:title', title);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:url', canonical);
    setMetaTag('property', 'og:image', ogImg);

    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:title', title);
    setMetaTag('name', 'twitter:description', description);
    setMetaTag('name', 'twitter:image', ogImg);

    // Send GA4 page_view on SPA view transitions once active
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    const gaId = settings?.ga4MeasurementId?.trim().toUpperCase() || '';
    if (GA_ID_RE.test(gaId) && typeof w.gtag === 'function') {
      w.gtag('event', 'page_view', {
        page_title: title,
        page_location: window.location.href,
        page_path: isPrivate ? `/${pageKey}` : window.location.pathname,
      });
    }
  }, [pageKey, seo]);

  const gaId = seo?.settings?.ga4MeasurementId?.trim().toUpperCase() || '';
  const hasValidGa = GA_ID_RE.test(gaId);
  const needsConsent = seo?.settings?.requireCookieConsent !== false;
  const canLoadGa = hasValidGa && (!needsConsent || consent === 'granted');

  useEffect(() => {
    if (canLoadGa) {
      injectGa4(gaId);
    }
  }, [canLoadGa, gaId]);

  const saveConsent = (value: 'granted' | 'denied') => {
    setConsent(value);
    try {
      window.localStorage.setItem(CONSENT_KEY, value);
    } catch {
      // ignore storage errors
    }
  };

  if (!hasValidGa || !needsConsent || consent !== null) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-label="Cookie and analytics privacy notice"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl rounded-2xl border border-slate-300/20 bg-[#0C1322]/95 p-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/12 text-emerald-300">
          <ShieldCheck className="h-4.5 w-4.5" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="font-display text-sm font-bold text-white">Analytics Privacy Preference</p>
            <button
              type="button"
              aria-label="Decline analytics cookies"
              onClick={() => saveConsent('denied')}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            We use optional analytics cookies only with your permission to understand overall site traffic. Essential login and loyalty card functions work either way.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveConsent('granted')}
              className="animated-cta btn-press rounded-lg px-4 py-1.5 text-xs font-bold text-slate-950 cursor-pointer"
            >
              Accept Analytics
            </button>
            <button
              type="button"
              onClick={() => saveConsent('denied')}
              className="btn-press rounded-lg border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
