import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { haptics } from '../../lib/haptics';
import { FieldError, TableSkeleton } from '../ui/MotionPrimitives';
import type { SeoPageConfig, SeoSettings } from '../../types';

interface SeoAdminPanelProps {
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onSeoUpdated: () => void;
}

export function SeoAdminPanel({ onNotify, onSeoUpdated }: SeoAdminPanelProps) {
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingPage, setSavingPage] = useState(false);

  const [settings, setSettings] = useState<SeoSettings>({
    siteUrl: '',
    organizationName: 'MNPROJECTS',
    defaultOgImage: '/assets/aistudio/logo_mn_0dae1ba5.jpeg',
    googleSiteVerification: '',
    ga4MeasurementId: '',
    requireCookieConsent: true,
  });
  const [pages, setPages] = useState<SeoPageConfig[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('home');
  const [pageForm, setPageForm] = useState<SeoPageConfig | null>(null);
  const [settingsErrors, setSettingsErrors] = useState<{ ga?: string; verify?: string; siteUrl?: string }>({});
  const [pageErrors, setPageErrors] = useState<{ title?: string; description?: string; canonical?: string }>({});

  const loadSeo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ settings: SeoSettings; pages: SeoPageConfig[] }>(
        '/api/admin/seo',
        {},
        'admin',
      );
      setSettings(res.settings);
      setPages(res.pages);
      const active =
        res.pages.find((p) => p.pageKey === selectedKey) ||
        res.pages[0] ||
        null;
      if (active) {
        setSelectedKey(active.pageKey);
        setPageForm({ ...active });
      }
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Unable to load SEO settings.');
    } finally {
      setLoading(false);
    }
  }, [onNotify, selectedKey]);

  useEffect(() => {
    void loadSeo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPage = (key: string) => {
    setSelectedKey(key);
    setPageErrors({});
    const found = pages.find((p) => p.pageKey === key);
    if (found) setPageForm({ ...found });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof settingsErrors = {};
    const gaClean = settings.ga4MeasurementId.trim().toUpperCase();
    if (gaClean && !/^G-[A-Z0-9]{4,16}$/.test(gaClean)) {
      errs.ga = 'Must match GA4 format, e.g. G-AB12CD34EF.';
    }
    const rawVerify = settings.googleSiteVerification.trim();
    const extractedMatch =
      rawVerify.includes('<') && /google-site-verification/i.test(rawVerify)
        ? rawVerify.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ?? ''
        : rawVerify;
    const verifyClean = extractedMatch;
    if (verifyClean && !/^[A-Za-z0-9_-]{8,128}$/.test(verifyClean)) {
      errs.verify = 'Paste the full <meta name="google-site-verification" content="..."> HTML tag or just the token.';
    }
    if (settings.siteUrl.trim() && !/^https?:\/\//i.test(settings.siteUrl.trim())) {
      errs.siteUrl = 'Include https:// (e.g. https://loyalty.mnprojects.in).';
    }
    setSettingsErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.error();
      return;
    }

    setSavingSettings(true);
    try {
      const res = await apiRequest<{ settings: SeoSettings }>(
        '/api/admin/seo/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            ...settings,
            ga4MeasurementId: gaClean,
            googleSiteVerification: verifyClean,
          }),
        },
        'admin',
      );
      setSettings(res.settings);
      haptics.success();
      onNotify('ok', 'Global SEO & analytics settings saved.');
      onSeoUpdated();
    } catch (err) {
      haptics.error();
      onNotify('err', err instanceof Error ? err.message : 'Failed to save SEO settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pageForm) return;
    const errs: typeof pageErrors = {};
    if (pageForm.title.trim().length < 3) errs.title = 'Enter at least 3 characters for SEO title.';
    if (pageForm.metaDescription.trim().length < 10)
      errs.description = 'Enter at least 10 characters for meta description.';
    if (pageForm.canonicalUrl.trim() && !/^https?:\/\//i.test(pageForm.canonicalUrl.trim()))
      errs.canonical = 'Canonical URL must start with https:// or http://.';
    setPageErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.error();
      return;
    }

    setSavingPage(true);
    try {
      const res = await apiRequest<{ page: SeoPageConfig }>(
        `/api/admin/seo/pages/${encodeURIComponent(pageForm.pageKey)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: pageForm.title,
            metaDescription: pageForm.metaDescription,
            keywords: pageForm.keywords,
            canonicalUrl: pageForm.canonicalUrl,
            ogImage: pageForm.ogImage,
            defaultImageAlt: pageForm.defaultImageAlt,
            isIndexable: pageForm.isIndexable,
          }),
        },
        'admin',
      );
      setPages((prev) => prev.map((p) => (p.pageKey === res.page.pageKey ? res.page : p)));
      setPageForm(res.page);
      haptics.success();
      onNotify('ok', `SEO saved for "${res.page.label}". Sitemap updated automatically.`);
      onSeoUpdated();
    } catch (err) {
      haptics.error();
      onNotify('err', err instanceof Error ? err.message : 'Failed to save page SEO.');
    } finally {
      setSavingPage(false);
    }
  };

  if (loading && pages.length === 0) {
    return (
      <div className="space-y-4">
        <TableSkeleton rows={4} columns={3} />
      </div>
    );
  }

  const originPreview =
    settings.siteUrl.trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://loyalty.mnprojects.in');
  const titleLen = pageForm?.title.trim().length ?? 0;
  const descLen = pageForm?.metaDescription.trim().length ?? 0;
  const indexableCount = pages.filter((p) => p.isIndexable && !p.isSystemPrivate).length;

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Header & Live Technical Files */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">SEO &amp; Google Analytics</h2>
          <p className="mt-1 text-xs text-slate-400">
            Manage per-page metadata, search indexing, Search Console verification, structured data, sitemap, and GA4 with cookie consent.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 font-medium text-emerald-200 hover:bg-emerald-500/20"
          >
            <Globe className="h-3.5 w-3.5" />
            sitemap.xml ({indexableCount})
            <ExternalLink className="h-3 w-3 opacity-75" />
          </a>
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 font-medium text-sky-200 hover:bg-sky-500/20"
          >
            robots.txt
            <ExternalLink className="h-3 w-3 opacity-75" />
          </a>
          <button
            type="button"
            onClick={() => void loadSeo()}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Global Settings: Domain, Verification, Default OG, GA4 */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-5 rounded-2xl border border-white/10 bg-[#0C1322]/78 p-5 sm:p-6 backdrop-blur-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-white">
            Global Domain, Search Console &amp; GA4
          </h3>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Validated &amp; Escaped Output
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-xs">
            <span className="text-slate-300">Production Site URL (Canonical Base)</span>
            <input
              value={settings.siteUrl}
              onChange={(e) => {
                setSettings({ ...settings, siteUrl: e.target.value });
                if (settingsErrors.siteUrl) setSettingsErrors({ ...settingsErrors, siteUrl: undefined });
              }}
              placeholder="https://loyalty.mnprojects.in"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
            <FieldError message={settingsErrors.siteUrl} />
          </label>
          <label className="block text-xs">
            <span className="text-slate-300">Organization Name (JSON-LD &amp; OpenGraph)</span>
            <input
              value={settings.organizationName}
              onChange={(e) => setSettings({ ...settings, organizationName: e.target.value })}
              placeholder="MNPROJECTS"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
            />
          </label>
          <label className="block text-xs sm:col-span-2">
            <span className="text-slate-300">Default Social Sharing Image (https:// or /assets/ path)</span>
            <input
              value={settings.defaultOgImage ?? ''}
              onChange={(e) => setSettings({ ...settings, defaultOgImage: e.target.value || null })}
              placeholder="/assets/aistudio/logo_mn_0dae1ba5.jpeg"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
          </label>
          <label className="block text-xs sm:col-span-2">
            <span className="text-slate-300">
              Google Search Console HTML Tag or Token
            </span>
            <input
              value={settings.googleSiteVerification}
              onChange={(e) => {
                const raw = e.target.value;
                const match =
                  raw.includes('<') && /google-site-verification/i.test(raw)
                    ? raw.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]?.trim()
                    : null;
                setSettings({ ...settings, googleSiteVerification: match ?? raw });
                if (settingsErrors.verify) setSettingsErrors({ ...settingsErrors, verify: undefined });
              }}
              placeholder='<meta name="google-site-verification" content="your-token" />'
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500"
            />
            {settings.googleSiteVerification.trim() && /^[A-Za-z0-9_-]{8,128}$/.test(settings.googleSiteVerification.trim()) && (
              <p className="mt-1.5 truncate font-mono text-[10px] text-emerald-300/85">
                Active tag: &lt;meta name=&quot;google-site-verification&quot; content=&quot;{settings.googleSiteVerification.trim()}&quot; /&gt;
              </p>
            )}
            <FieldError message={settingsErrors.verify} />
          </label>
          <label className="block text-xs">
            <span className="text-slate-300">Google Analytics 4 Measurement ID</span>
            <input
              value={settings.ga4MeasurementId}
              onChange={(e) => {
                setSettings({ ...settings, ga4MeasurementId: e.target.value.toUpperCase() });
                if (settingsErrors.ga) setSettingsErrors({ ...settingsErrors, ga: undefined });
              }}
              placeholder="G-XXXXXXXXXX"
              className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-500"
            />
            <FieldError message={settingsErrors.ga} />
          </label>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.requireCookieConsent}
            onChange={(e) => setSettings({ ...settings, requireCookieConsent: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            Require visitor cookie consent before loading Google Analytics (recommended for privacy compliance).
          </span>
        </label>

        <button
          type="submit"
          disabled={savingSettings}
          className="animated-cta btn-press inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          {savingSettings ? 'Saving...' : 'Save Global SEO & GA4'}
        </button>
      </form>

      {/* Per-Page SEO Editor + Live Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-4">
          <p className="text-xs font-semibold text-slate-300">All Pages &amp; Indexing Status</p>
          {pages.map((p) => {
            const active = p.pageKey === selectedKey;
            return (
              <button
                key={p.pageKey}
                type="button"
                onClick={() => {
                  haptics.tap();
                  selectPage(p.pageKey);
                }}
                className={`btn-press w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-sky-400/55 bg-sky-500/12 text-white'
                    : 'border-white/10 bg-[#0C1322]/75 text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-xs font-bold text-white">{p.label}</span>
                  {p.isIndexable && !p.isSystemPrivate ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-300">
                      <Eye className="h-3 w-3" /> Index
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <EyeOff className="h-3 w-3" /> NoIndex
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate font-mono text-[11px] text-slate-400">{p.path}</p>
              </button>
            );
          })}
        </div>

        {pageForm && (
          <form
            onSubmit={handleSavePage}
            className="space-y-4 rounded-2xl border border-white/10 bg-[#0C1322]/78 p-5 sm:p-6 backdrop-blur-xl lg:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">{pageForm.label}</h3>
                <p className="font-mono text-[11px] text-slate-400">{pageForm.path}</p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#080F1D] px-3 py-1.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pageForm.isIndexable}
                  disabled={pageForm.isSystemPrivate}
                  onChange={(e) => setPageForm({ ...pageForm, isIndexable: e.target.checked })}
                />
                <span>Allow Google Indexing</span>
              </label>
            </div>

            {pageForm.isSystemPrivate && (
              <p className="rounded-lg border border-amber-400/25 bg-amber-500/8 px-3 py-2 text-[11px] text-amber-200">
                This is a private portal or login page, so it is locked to <strong>noindex, nofollow</strong> and excluded from <code>sitemap.xml</code> for security.
              </p>
            )}

            <label className="block text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">SEO Title</span>
                <span className={`font-mono text-[10px] ${titleLen >= 30 && titleLen <= 60 ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {titleLen} / 60 chars
                </span>
              </div>
              <input
                value={pageForm.title}
                onChange={(e) => {
                  setPageForm({ ...pageForm, title: e.target.value });
                  if (pageErrors.title) setPageErrors({ ...pageErrors, title: undefined });
                }}
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
              />
              <FieldError message={pageErrors.title} />
            </label>

            <label className="block text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Meta Description</span>
                <span className={`font-mono text-[10px] ${descLen >= 120 && descLen <= 160 ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {descLen} / 160 chars
                </span>
              </div>
              <textarea
                rows={3}
                value={pageForm.metaDescription}
                onChange={(e) => {
                  setPageForm({ ...pageForm, metaDescription: e.target.value });
                  if (pageErrors.description) setPageErrors({ ...pageErrors, description: undefined });
                }}
                className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-sm text-white"
              />
              <FieldError message={pageErrors.description} />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="text-slate-300">Target Keywords (comma-separated)</span>
                <input
                  value={pageForm.keywords}
                  onChange={(e) => setPageForm({ ...pageForm, keywords: e.target.value })}
                  placeholder="digital loyalty cards, QR rewards India"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
              </label>
              <label className="block text-xs">
                <span className="text-slate-300">Canonical URL (optional override)</span>
                <input
                  value={pageForm.canonicalUrl}
                  onChange={(e) => {
                    setPageForm({ ...pageForm, canonicalUrl: e.target.value });
                    if (pageErrors.canonical) setPageErrors({ ...pageErrors, canonical: undefined });
                  }}
                  placeholder={`${originPreview}${pageForm.path === '/' ? '/' : ''}`}
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <FieldError message={pageErrors.canonical} />
              </label>
              <label className="block text-xs">
                <span className="text-slate-300">Social Sharing Image (OG Image)</span>
                <input
                  value={pageForm.ogImage ?? ''}
                  onChange={(e) => setPageForm({ ...pageForm, ogImage: e.target.value || null })}
                  placeholder="/assets/aistudio/logo_mn_0dae1ba5.jpeg"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
              </label>
              <label className="block text-xs">
                <span className="text-slate-300">Primary Image ALT Text</span>
                <input
                  value={pageForm.defaultImageAlt}
                  onChange={(e) => setPageForm({ ...pageForm, defaultImageAlt: e.target.value })}
                  placeholder="Describe the page's main image for accessibility & SEO"
                  className="mt-1.5 w-full rounded-lg border border-white/12 bg-[#16171B] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
              </label>
            </div>

            {/* Live Search Result Snippet Preview */}
            <div className="rounded-xl border border-white/10 bg-[#080F1D]/80 p-4 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                Search Snippet Preview
              </p>
              <p className="truncate text-[11px] text-emerald-300/80">
                {pageForm.canonicalUrl || `${originPreview}${pageForm.path}`}
              </p>
              <p className="truncate text-sm font-semibold text-sky-300">
                {pageForm.title || 'Page Title'}
              </p>
              <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                {pageForm.metaDescription || 'Page meta description appears here.'}
              </p>
            </div>

            <button
              type="submit"
              disabled={savingPage}
              className="btn-press inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {savingPage ? 'Saving Page...' : 'Save Page SEO'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
