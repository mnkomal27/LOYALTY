import type { Request } from 'express';
import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { adminSettings, seoPages, seoSettings } from '../../db/schema.ts';
import { requireRole, type AuthedRequest } from '../../middleware/auth.ts';
import { ensurePlatformSeeded } from '../seed.ts';
import { getClientIp, writeAuditLog } from '../utils.ts';

export const seoRouter = Router();
export const seoRootRouter = Router();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeSafeUrl(raw: string | null | undefined, allowRelative = false): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    // Disallow control characters or quotes
    if (/[\u0000-\u001F\u007F"'<>]/.test(trimmed)) return '';
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString().replace(/\/+$/, parsed.pathname === '/' ? '' : '');
  } catch {
    return '';
  }
}

function resolveBaseUrl(req: Request, configuredSiteUrl?: string | null): string {
  const fromDb = sanitizeSafeUrl(configuredSiteUrl, false);
  if (fromDb) return fromDb.replace(/\/+$/, '');

  const fromEnv = sanitizeSafeUrl(process.env['APP_URL'], false);
  if (fromEnv) return fromEnv.replace(/\/+$/, '');

  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol || 'https';
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || '';
  const safeHost = /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(hostHeader) ? hostHeader : '';
  if (!safeHost) return 'https://loyalty.mnprojects.in';
  return `${proto}://${safeHost}`;
}

function toAbsoluteUrl(baseUrl: string, maybeRelative: string | null | undefined): string {
  const cleaned = sanitizeSafeUrl(maybeRelative, true);
  if (!cleaned) return '';
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) return cleaned;
  return `${baseUrl}${cleaned}`;
}

type SeoBundle = {
  settings: {
    id: string;
    siteUrl: string;
    organizationName: string;
    defaultOgImage: string | null;
    googleSiteVerification: string;
    ga4MeasurementId: string;
    requireCookieConsent: boolean;
    updatedAt: Date;
  };
  pages: Array<typeof seoPages.$inferSelect>;
  siteInfo: {
    platformName: string;
    brandName: string;
    heroSubtitle: string;
    contactPhone: string;
    contactAddress: string;
  } | null;
};

const SEO_CACHE_TTL_MS = 60_000;
let seoCache: { data: SeoBundle; expiresAt: number } | null = null;
let seoInflight: Promise<SeoBundle> | null = null;

export function invalidateSeoCache(): void {
  seoCache = null;
}

export async function loadSeoBundle(): Promise<SeoBundle> {
  const now = Date.now();
  if (seoCache && seoCache.expiresAt > now) {
    return seoCache.data;
  }
  if (!seoInflight) {
    seoInflight = (async () => {
      await ensurePlatformSeeded();
      const [settingsRows, pageRows, bizCfgRows] = await Promise.all([
        db.select().from(seoSettings).where(eq(seoSettings.id, 'global')).limit(1),
        db.select().from(seoPages).orderBy(asc(seoPages.isSystemPrivate), asc(seoPages.label)),
        db
          .select({
            platformName: adminSettings.platformName,
            brandName: adminSettings.brandName,
            heroSubtitle: adminSettings.heroSubtitle,
            contactPhone: adminSettings.contactPhone,
            contactAddress: adminSettings.contactAddress,
          })
          .from(adminSettings)
          .where(eq(adminSettings.id, 'global'))
          .limit(1),
      ]);

      const data: SeoBundle = {
        settings: settingsRows[0] ?? {
          id: 'global',
          siteUrl: '',
          organizationName: 'MNPROJECTS',
          defaultOgImage: '/assets/aistudio/logo_mn_0dae1ba5.jpeg',
          googleSiteVerification: '',
          ga4MeasurementId: '',
          requireCookieConsent: true,
          updatedAt: new Date(),
        },
        pages: pageRows,
        siteInfo: bizCfgRows[0] ?? null,
      };
      seoCache = { data, expiresAt: Date.now() + SEO_CACHE_TTL_MS };
      return data;
    })().finally(() => {
      seoInflight = null;
    });
  }
  return seoInflight;
}

// ---------------------------------------------------------------------------
// Public SEO endpoints: /api/public/seo, /robots.txt, /sitemap.xml
// ---------------------------------------------------------------------------

seoRouter.get('/public/seo', async (_req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({ settings, pages });
  } catch (err) {
    console.error('Public SEO fetch error:', err);
    res.status(500).json({ error: 'Failed to load SEO configuration.' });
  }
});

seoRootRouter.get('/robots.txt', async (req, res) => {
  try {
    const { settings } = await loadSeoBundle();
    const baseUrl = resolveBaseUrl(req, settings.siteUrl);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /business',
      'Disallow: /staff',
      'Disallow: /wallet/',
      'Disallow: /join/',
      'Disallow: /w/',
      `Sitemap: ${baseUrl}/sitemap.xml`,
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(body);
  } catch (err) {
    console.error('robots.txt error:', err);
    res.status(500).type('text/plain').send('User-agent: *\nDisallow: /api/\n');
  }
});

seoRootRouter.get('/sitemap.xml', async (req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    const baseUrl = resolveBaseUrl(req, settings.siteUrl);
    const indexablePublic = pages.filter((p) => p.isIndexable && !p.isSystemPrivate);

    const urlsXml = indexablePublic
      .map((p) => {
        const loc = sanitizeSafeUrl(p.canonicalUrl, false) || `${baseUrl}${p.path.startsWith('/') ? p.path : `/${p.path}`}`;
        const lastmod = (p.updatedAt ? new Date(p.updatedAt) : new Date()).toISOString().split('T')[0];
        return [
          '  <url>',
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
          '    <changefreq>weekly</changefreq>',
          `    <priority>${p.pageKey === 'home' ? '1.0' : '0.8'}</priority>`,
          '  </url>',
        ].join('\n');
      })
      .join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urlsXml,
      '</urlset>',
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  } catch (err) {
    console.error('sitemap.xml error:', err);
    res.status(500).type('text/plain').send('Unable to generate sitemap.');
  }
});

// ---------------------------------------------------------------------------
// Protected Super Admin SEO endpoints
// ---------------------------------------------------------------------------

function extractGoogleVerificationToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('<') && /google-site-verification/i.test(trimmed)) {
    const contentMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
    if (contentMatch?.[1]) return contentMatch[1].trim();
  }
  return trimmed;
}

const seoSettingsSchema = z.object({
  siteUrl: z.string().trim().max(255).optional().default(''),
  organizationName: z.string().trim().min(2).max(120).optional().default('MNPROJECTS'),
  defaultOgImage: z.string().trim().max(500).nullable().optional(),
  googleSiteVerification: z
    .string()
    .transform((v) => extractGoogleVerificationToken(v))
    .pipe(
      z
        .string()
        .max(128)
        .regex(
          /^$|^[A-Za-z0-9_-]{8,128}$/,
          'Paste a valid Google Search Console <meta name="google-site-verification" content="..."> tag or token.',
        ),
    )
    .optional()
    .default(''),
  ga4MeasurementId: z
    .string()
    .trim()
    .toUpperCase()
    .max(24)
    .regex(/^$|^G-[A-Z0-9]{4,16}$/, 'GA4 Measurement ID must look like G-XXXXXXXXXX.')
    .optional()
    .default(''),
  requireCookieConsent: z.boolean().optional().default(true),
});

const seoPageUpdateSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(120, 'Keep SEO title under 120 characters.'),
  metaDescription: z
    .string()
    .trim()
    .min(10, 'Meta description must be at least 10 characters.')
    .max(300, 'Keep meta description under 300 characters.'),
  keywords: z.string().trim().max(500).optional().default(''),
  canonicalUrl: z.string().trim().max(500).optional().default(''),
  ogImage: z.string().trim().max(500).nullable().optional(),
  defaultImageAlt: z.string().trim().max(250).optional().default(''),
  isIndexable: z.boolean(),
});

seoRouter.get('/admin/seo', requireRole('super_admin'), async (_req, res) => {
  try {
    const { settings, pages } = await loadSeoBundle();
    res.json({ settings, pages });
  } catch (err) {
    console.error('Admin SEO load error:', err);
    res.status(500).json({ error: 'Failed to load SEO settings.' });
  }
});

seoRouter.put('/admin/seo/settings', requireRole('super_admin'), async (req: AuthedRequest, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = seoSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid SEO settings.',
      });
      return;
    }

    const cleanSiteUrl = parsed.data.siteUrl ? sanitizeSafeUrl(parsed.data.siteUrl, false) : '';
    if (parsed.data.siteUrl && !cleanSiteUrl) {
      res.status(400).json({ error: 'Site URL must be a valid http:// or https:// URL.' });
      return;
    }

    const rawOg = parsed.data.defaultOgImage ?? null;
    const cleanOg = rawOg ? sanitizeSafeUrl(rawOg, true) : null;
    if (rawOg && !cleanOg) {
      res.status(400).json({ error: 'Default social image must be an https:// URL or relative /assets/ path.' });
      return;
    }

    const [updated] = await db
      .insert(seoSettings)
      .values({
        id: 'global',
        siteUrl: cleanSiteUrl,
        organizationName: parsed.data.organizationName,
        defaultOgImage: cleanOg,
        googleSiteVerification: parsed.data.googleSiteVerification,
        ga4MeasurementId: parsed.data.ga4MeasurementId,
        requireCookieConsent: parsed.data.requireCookieConsent,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: seoSettings.id,
        set: {
          siteUrl: cleanSiteUrl,
          organizationName: parsed.data.organizationName,
          defaultOgImage: cleanOg,
          googleSiteVerification: parsed.data.googleSiteVerification,
          ga4MeasurementId: parsed.data.ga4MeasurementId,
          requireCookieConsent: parsed.data.requireCookieConsent,
          updatedAt: new Date(),
        },
      })
      .returning();

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'SEO_SETTINGS_UPDATED',
      entityType: 'seo_settings',
      entityId: 'global',
      metadata: {
        hasGa4: Boolean(updated.ga4MeasurementId),
        hasVerification: Boolean(updated.googleSiteVerification),
        requireCookieConsent: updated.requireCookieConsent,
      },
      ipAddress: getClientIp(req),
    });

    invalidateSeoCache();
    res.json({ settings: updated });
  } catch (err) {
    console.error('Admin SEO settings update error:', err);
    res.status(500).json({ error: 'Failed to save SEO settings.' });
  }
});

seoRouter.patch('/admin/seo/pages/:pageKey', requireRole('super_admin'), async (req: AuthedRequest, res) => {
  try {
    await ensurePlatformSeeded();
    const pageKey = req.params.pageKey.trim();
    const parsed = seoPageUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid page SEO details.',
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(seoPages)
      .where(eq(seoPages.pageKey, pageKey))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'SEO page configuration not found.' });
      return;
    }

    const cleanCanonical = parsed.data.canonicalUrl ? sanitizeSafeUrl(parsed.data.canonicalUrl, false) : '';
    if (parsed.data.canonicalUrl && !cleanCanonical) {
      res.status(400).json({ error: 'Canonical URL must be a valid http:// or https:// URL.' });
      return;
    }

    const rawOg = parsed.data.ogImage ?? null;
    const cleanOg = rawOg ? sanitizeSafeUrl(rawOg, true) : null;
    if (rawOg && !cleanOg) {
      res.status(400).json({ error: 'Social sharing image must be an https:// URL or relative /assets/ path.' });
      return;
    }

    const [updated] = await db
      .update(seoPages)
      .set({
        title: parsed.data.title,
        metaDescription: parsed.data.metaDescription,
        keywords: parsed.data.keywords,
        canonicalUrl: cleanCanonical,
        ogImage: cleanOg,
        defaultImageAlt: parsed.data.defaultImageAlt,
        isIndexable: parsed.data.isIndexable,
        updatedAt: new Date(),
      })
      .where(eq(seoPages.pageKey, pageKey))
      .returning();

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'SEO_PAGE_UPDATED',
      entityType: 'seo_page',
      entityId: pageKey,
      metadata: { isIndexable: updated.isIndexable },
      ipAddress: getClientIp(req),
    });

    invalidateSeoCache();
    res.json({ page: updated });
  } catch (err) {
    console.error('Admin SEO page update error:', err);
    res.status(500).json({ error: 'Failed to save page SEO settings.' });
  }
});

// ---------------------------------------------------------------------------
// Initial HTML Server-Side Metadata Injection (SSR Head Tags + JSON-LD)
// ---------------------------------------------------------------------------

export function isPrivateWalletPath(pathname: string): boolean {
  const clean = pathname.toLowerCase();
  return clean.startsWith('/wallet/') || clean.startsWith('/join/') || clean.startsWith('/w/') || clean === '/wallet';
}

export async function injectSeoIntoHtml(req: Request, templateHtml: string): Promise<string> {
  try {
    const { settings, pages, siteInfo } = await loadSeoBundle();
    const baseUrl = resolveBaseUrl(req, settings.siteUrl);
    const fullPath = (req.originalUrl || req.path || '/').split('?')[0];
    const privatePath = isPrivateWalletPath(fullPath);
    const pageKey = privatePath ? 'wallet' : 'home';
    const page = pages.find((p) => p.pageKey === pageKey);

    const title = page?.title || 'MNPROJECTS LOYALTY — Digital Loyalty Cards & QR Rewards';
    const description =
      page?.metaDescription ||
      siteInfo?.heroSubtitle ||
      'Smart digital loyalty cards, QR rewards, staff scanner, and customer management platform built for businesses across India.';
    const keywords = page?.keywords || '';
    const canonical = privatePath
      ? ''
      : sanitizeSafeUrl(page?.canonicalUrl, false) || `${baseUrl}/`;
    const robots = privatePath || !page?.isIndexable ? 'noindex, nofollow' : 'index, follow';
    const ogImageAbs = toAbsoluteUrl(baseUrl, page?.ogImage || settings.defaultOgImage);
    const orgName = settings.organizationName || siteInfo?.brandName || 'MNPROJECTS';

    const structuredData = privatePath
      ? null
      : {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization',
              name: orgName,
              url: baseUrl,
              logo: ogImageAbs || undefined,
              contactPoint: siteInfo?.contactPhone
                ? {
                    '@type': 'ContactPoint',
                    telephone: siteInfo.contactPhone,
                    contactType: 'customer support',
                    areaServed: 'IN',
                  }
                : undefined,
            },
            {
              '@type': 'LocalBusiness',
              name: siteInfo?.platformName || 'MNPROJECTS LOYALTY',
              url: baseUrl,
              image: ogImageAbs || undefined,
              telephone: siteInfo?.contactPhone || undefined,
              address: siteInfo?.contactAddress
                ? {
                    '@type': 'PostalAddress',
                    streetAddress: siteInfo.contactAddress,
                    addressCountry: 'IN',
                  }
                : undefined,
            },
            {
              '@type': 'Service',
              serviceType: 'Digital Loyalty Cards, QR Rewards & Customer Retention SaaS',
              provider: { '@type': 'Organization', name: orgName },
              areaServed: 'IN',
              description,
            },
            {
              '@type': 'WebApplication',
              name: siteInfo?.platformName || 'MNPROJECTS LOYALTY',
              url: baseUrl,
              applicationCategory: 'BusinessApplication',
              operatingSystem: 'All',
              description,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'Home',
                  item: `${baseUrl}/`,
                },
              ],
            },
          ],
        };

    const headTags: string[] = [
      `<title>${escapeHtml(title)}</title>`,
      `<meta name="description" content="${escapeHtml(description)}" />`,
      `<meta name="robots" content="${escapeHtml(robots)}" />`,
    ];

    if (keywords) {
      headTags.push(`<meta name="keywords" content="${escapeHtml(keywords)}" />`);
    }
    if (canonical) {
      headTags.push(`<link rel="canonical" href="${escapeHtml(canonical)}" />`);
    }
    if (settings.googleSiteVerification) {
      headTags.push(
        `<meta name="google-site-verification" content="${escapeHtml(settings.googleSiteVerification)}" />`,
      );
    }

    headTags.push(
      `<meta property="og:site_name" content="${escapeHtml(orgName)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:title" content="${escapeHtml(title)}" />`,
      `<meta property="og:description" content="${escapeHtml(description)}" />`,
      ...(canonical ? [`<meta property="og:url" content="${escapeHtml(canonical)}" />`] : []),
      ...(ogImageAbs ? [`<meta property="og:image" content="${escapeHtml(ogImageAbs)}" />`] : []),
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
      ...(ogImageAbs ? [`<meta name="twitter:image" content="${escapeHtml(ogImageAbs)}" />`] : []),
    );

    if (structuredData) {
      headTags.push(`<script type="application/ld+json">${safeJsonLd(structuredData)}</script>`);
    }

    const injectedBlock = `<!-- SEO:START -->\n    ${headTags.join('\n    ')}\n    <!-- SEO:END -->`;
    if (templateHtml.includes('<!-- SEO:START -->') && templateHtml.includes('<!-- SEO:END -->')) {
      return templateHtml.replace(/<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/, injectedBlock);
    }
    return templateHtml.replace('</head>', `    ${injectedBlock}\n  </head>`);
  } catch (err) {
    console.error('SSR SEO injection error:', err);
    return templateHtml;
  }
}
