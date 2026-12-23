import crypto from 'node:crypto';
import { Router } from 'express';
import { asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  adminSettings,
  auditLogs,
  businesses,
  businessMembers,
  contactInquiries,
  customers,
  loyaltyCards,
  loyaltyPrograms,
  paymentTransactions,
  profiles,
  promotionalOffers,
  qrTokens,
  rewardRedemptions,
  stampTransactions,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema.ts';
import {
  createSession,
  hashSecret,
  hashToken,
  requireRole,
  verifySecret,
  type AuthedRequest,
} from '../../middleware/auth.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { ensurePlatformSeeded } from '../seed.ts';
import { invalidatePublicConfigCache, invalidatePublicPlansCache } from './public.ts';
import { invalidateSeoCache } from './seo.ts';
import {
  checkRateLimit,
  clearRateLimit,
  generateCode,
  generateOpaqueToken,
  getClientIp,
  normalizeIndianPhone,
  recordFailedAttempt,
  sanitizeImageUrl,
  slugify,
  toCsv,
  writeAuditLog,
} from '../utils.ts';

export const adminRouter = Router();

function sha256Equal(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getEnvAdminCredentials(): { email: string; password: string } | null {
  const email = (process.env['SUPER_ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  const password = process.env['SUPER_ADMIN_PASSWORD'] ?? '';
  if (email && password.length >= 6) {
    return { email, password };
  }
  return null;
}

function getSupabaseAuthConfig(): { url: string; apiKey: string } | null {
  const rawUrl = (process.env['SUPABASE_URL'] ?? '').trim().replace(/\/+$/, '');
  const apiKey = (
    process.env['SUPABASE_PUBLISHABLE_KEY'] ??
    process.env['SUPABASE_ANON_KEY'] ??
    ''
  ).trim();
  if (!rawUrl || !apiKey) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return null;
    if (!host.endsWith('.supabase.co') && !host.endsWith('.supabase.in')) return null;
    return { url: `${parsed.protocol}//${parsed.host}`, apiKey };
  } catch {
    return null;
  }
}

async function verifyViaSupabaseAuth(
  email: string,
  password: string,
  allowedEmail: string | null,
): Promise<{ ok: boolean; reason?: string; displayName?: string }> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) return { ok: false };

  try {
    const resp = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.apiKey,
      },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      return { ok: false };
    }

    const data = (await resp.json()) as {
      user?: {
        email?: string;
        app_metadata?: { role?: string };
        user_metadata?: { full_name?: string; name?: string };
      };
    };

    const userEmail = (data.user?.email ?? '').trim().toLowerCase();
    if (!userEmail) return { ok: false };

    const isRoleSuperAdmin = data.user?.app_metadata?.role === 'super_admin';
    const matchesAllowedEmail = Boolean(allowedEmail && sha256Equal(userEmail, allowedEmail));

    if (!isRoleSuperAdmin && !matchesAllowedEmail) {
      return {
        ok: false,
        reason: allowedEmail
          ? 'This account is not authorized as Super Admin.'
          : 'No Super Admin email is configured yet. Set SUPER_ADMIN_EMAIL in your server environment or admin_email in admin_settings.',
      };
    }

    const displayName =
      data.user?.user_metadata?.full_name ||
      data.user?.user_metadata?.name ||
      'MNPROJECTS Super Admin';
    return { ok: true, displayName };
  } catch (err) {
    console.error('Supabase Auth verification error:', err);
    return { ok: false };
  }
}

// GET /api/admin/status — check whether email/password credentials are configured & lockout status
adminRouter.get('/admin/status', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const [settings] = await db
      .select({
        adminEmail: adminSettings.adminEmail,
        adminPasswordHash: adminSettings.adminPasswordHash,
        pinUpdatedAt: adminSettings.pinUpdatedAt,
      })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    const envCreds = getEnvAdminCredentials();
    const supabaseCfg = getSupabaseAuthConfig();
    const hasDbCreds = Boolean(settings?.adminEmail && settings?.adminPasswordHash);
    const initialized = Boolean(envCreds || hasDbCreds || supabaseCfg);

    const rateKey = `admin_login:${getClientIp(req)}`;
    const limit = await checkRateLimit(rateKey);

    res.json({
      initialized,
      envManaged: Boolean(envCreds),
      supabaseEnabled: Boolean(supabaseCfg),
      lockedUntil: limit.lockedUntil ? limit.lockedUntil.toISOString() : null,
      updatedAt: settings?.pinUpdatedAt ?? null,
    });
  } catch (err) {
    console.error('Admin status error:', err);
    res.status(500).json({ error: 'Unable to check Super Admin status.' });
  }
});

// POST /api/admin/setup — one-time atomic first-run Email & Password setup (locks permanently once claimed)
const setupSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  confirmPassword: z.string().min(8, 'Confirm your password.').max(128),
});

adminRouter.post('/admin/setup', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    if (getEnvAdminCredentials()) {
      res.status(409).json({
        error: 'Super Admin credentials are managed via server environment variables.',
      });
      return;
    }

    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Enter a valid email and password (minimum 8 characters).',
      });
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Password confirmation does not match.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const recoveryKey = `MNP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;

    const claimed = await db.transaction(async (tx) => {
      const rows = await tx
        .select({ adminPasswordHash: adminSettings.adminPasswordHash })
        .from(adminSettings)
        .where(eq(adminSettings.id, 'global'))
        .limit(1);

      if (rows[0]?.adminPasswordHash) {
        return false;
      }

      await tx
        .update(adminSettings)
        .set({
          adminEmail: normalizedEmail,
          adminPasswordHash: hashSecret(parsed.data.password),
          adminRecoveryHash: hashSecret(recoveryKey),
          pinUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(adminSettings.id, 'global'));

      return true;
    });

    if (!claimed) {
      res.status(409).json({
        error: 'Super Admin credentials are already configured. Please sign in.',
      });
      return;
    }

    await clearRateLimit(`admin_login:${getClientIp(req)}`);

    const session = await createSession({
      role: 'super_admin',
      displayName: normalizedEmail,
      ttlHours: 12,
    });

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'ADMIN_CREDENTIALS_PROVISIONED',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'super_admin',
      recoveryKey, // shown exactly once so owner can store it offline
    });
  } catch (err) {
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'Failed to provision Super Admin credentials.' });
  }
});

// POST /api/admin/login — Email & Password verification (env override, Supabase Auth, or scrypt DB hash)
const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160),
  password: z.string().min(1, 'Enter your password.').max(128),
});

adminRouter.post('/admin/login', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Enter a valid email address and password.',
      });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `admin_login:${ip}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Super Admin login is temporarily locked due to repeated incorrect attempts.',
        lockedUntil: limit.lockedUntil?.toISOString() ?? null,
      });
      return;
    }

    const inputEmail = parsed.data.email.toLowerCase();
    const inputPassword = parsed.data.password;

    const [settings] = await db
      .select({
        adminEmail: adminSettings.adminEmail,
        adminPasswordHash: adminSettings.adminPasswordHash,
      })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    const envCreds = getEnvAdminCredentials();
    const supabaseCfg = getSupabaseAuthConfig();
    const hasDbCreds = Boolean(settings?.adminEmail && settings?.adminPasswordHash);

    if (!envCreds && !hasDbCreds && !supabaseCfg) {
      res.status(409).json({
        error: 'Super Admin credentials have not been set up yet.',
        requiresSetup: true,
      });
      return;
    }

    let authenticated = false;
    let displayName = inputEmail;
    let authDeniedReason: string | undefined;

    // 1. Server environment override (SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD)
    if (envCreds) {
      const emailOk = sha256Equal(inputEmail, envCreds.email);
      const passOk = sha256Equal(inputPassword, envCreds.password);
      if (emailOk && passOk) {
        authenticated = true;
        displayName = envCreds.email;
      }
    }

    // 2. Supabase Auth (if SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY are configured)
    if (!authenticated && supabaseCfg) {
      const allowedEmail = envCreds?.email || settings?.adminEmail?.trim().toLowerCase() || null;
      const sb = await verifyViaSupabaseAuth(inputEmail, inputPassword, allowedEmail);
      if (sb.ok) {
        authenticated = true;
        displayName = sb.displayName || inputEmail;
      } else if (sb.reason) {
        authDeniedReason = sb.reason;
      }
    }

    // 3. Database-stored scrypt credentials (admin_settings) — only if env override is not active
    if (!authenticated && !envCreds && hasDbCreds && settings?.adminEmail && settings?.adminPasswordHash) {
      const emailOk = sha256Equal(inputEmail, settings.adminEmail.trim().toLowerCase());
      const passOk = verifySecret(inputPassword, settings.adminPasswordHash);
      if (emailOk && passOk) {
        authenticated = true;
        displayName = settings.adminEmail.trim().toLowerCase();
      }
    }

    if (!authenticated) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      await writeAuditLog({
        actorType: 'system',
        actorId: 'unknown',
        actorName: 'Unauthenticated Client',
        action: 'ADMIN_LOGIN_FAILED',
        entityType: 'admin_settings',
        entityId: 'global',
        metadata: { remainingAttempts: fail.remaining, locked: Boolean(fail.lockedUntil) },
        ipAddress: ip,
      });
      res.status(401).json({
        error:
          authDeniedReason ??
          (fail.lockedUntil
            ? 'Too many incorrect attempts. Login locked for 15 minutes.'
            : `Incorrect email or password. ${fail.remaining} attempts remaining.`),
        lockedUntil: fail.lockedUntil?.toISOString() ?? null,
      });
      return;
    }

    await clearRateLimit(rateKey);
    const session = await createSession({
      role: 'super_admin',
      displayName,
      ttlHours: 12,
    });

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'ADMIN_LOGIN_SUCCESS',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: ip,
    });

    res.json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'super_admin',
      email: inputEmail,
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please retry.' });
  }
});

// POST /api/admin/google-login — Google Sign-In verified via Firebase Admin SDK
const googleLoginSchema = z.object({
  idToken: z.string().min(20, 'Missing Google sign-in token.').max(4096),
});

adminRouter.post('/admin/google-login', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = googleLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing or invalid Google sign-in token.' });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `admin_login:${ip}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Super Admin login is temporarily locked due to repeated failed attempts.',
        lockedUntil: limit.lockedUntil?.toISOString() ?? null,
      });
      return;
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
    } catch (verifyErr) {
      console.error('Google ID token verify failed:', verifyErr instanceof Error ? verifyErr.message : verifyErr);
      await recordFailedAttempt(rateKey, 5, 15);
      await writeAuditLog({
        actorType: 'system',
        actorId: 'unknown',
        actorName: 'Unauthenticated Client',
        action: 'ADMIN_GOOGLE_LOGIN_FAILED',
        entityType: 'admin_settings',
        entityId: 'global',
        ipAddress: ip,
      });
      res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
      return;
    }

    const googleEmail = (decoded.email ?? '').trim().toLowerCase();
    if (!googleEmail || decoded.email_verified !== true) {
      res.status(403).json({ error: 'A verified Google email address is required for Super Admin access.' });
      return;
    }

    const [settings] = await db
      .select({ adminEmail: adminSettings.adminEmail })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    const envEmail = (process.env['SUPER_ADMIN_EMAIL'] ?? '').trim().toLowerCase();
    const dbEmail = (settings?.adminEmail ?? '').trim().toLowerCase();
    const hasCustomClaim = decoded['role'] === 'super_admin';

    const emailAllowed =
      hasCustomClaim ||
      Boolean(envEmail && sha256Equal(googleEmail, envEmail)) ||
      Boolean(dbEmail && sha256Equal(googleEmail, dbEmail));

    if (!emailAllowed) {
      const fail = await recordFailedAttempt(rateKey, 5, 15);
      await writeAuditLog({
        actorType: 'system',
        actorId: decoded.uid,
        actorName: googleEmail,
        action: 'ADMIN_GOOGLE_LOGIN_DENIED',
        entityType: 'admin_settings',
        entityId: 'global',
        metadata: { remainingAttempts: fail.remaining },
        ipAddress: ip,
      });
      res.status(403).json({
        error:
          envEmail || dbEmail
            ? `This Google account (${googleEmail}) is not authorized for Super Admin access.`
            : 'No Super Admin email is configured yet. Set SUPER_ADMIN_EMAIL in your server environment or admin_email in admin_settings.',
      });
      return;
    }

    await clearRateLimit(rateKey);
    const session = await createSession({
      role: 'super_admin',
      displayName: googleEmail,
      ttlHours: 12,
    });

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: decoded.uid,
      actorName: googleEmail,
      action: 'ADMIN_GOOGLE_LOGIN_SUCCESS',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: ip,
    });

    res.json({
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      role: 'super_admin',
      email: googleEmail,
    });
  } catch (err) {
    console.error('Admin Google login error:', err);
    res.status(500).json({ error: 'Unable to complete Google sign-in right now. Please retry.' });
  }
});

// POST /api/admin/recover — owner-controlled recovery key reset for email & password
const recoverSchema = z.object({
  recoveryKey: z.string().trim().min(8).max(128),
  newEmail: z.string().trim().email('Enter a valid email address.').max(160),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

adminRouter.post('/admin/recover', async (req, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = recoverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Provide a valid recovery key, email, and password.',
      });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `admin_recover:${ip}`;
    const limit = await checkRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: 'Recovery temporarily locked. Please wait before trying again.',
        lockedUntil: limit.lockedUntil?.toISOString() ?? null,
      });
      return;
    }

    const [settings] = await db
      .select({ adminRecoveryHash: adminSettings.adminRecoveryHash })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    const envRecovery = (process.env['ADMIN_RECOVERY_KEY'] ?? '').trim();
    const envMatches =
      envRecovery.length >= 8 && sha256Equal(envRecovery, parsed.data.recoveryKey);

    const hashMatches = settings?.adminRecoveryHash
      ? verifySecret(parsed.data.recoveryKey, settings.adminRecoveryHash)
      : false;

    if (!envMatches && !hashMatches) {
      await recordFailedAttempt(rateKey, 5, 30);
      await writeAuditLog({
        actorType: 'system',
        actorId: 'unknown',
        actorName: 'Unauthenticated Client',
        action: 'ADMIN_RECOVERY_FAILED',
        entityType: 'admin_settings',
        entityId: 'global',
        ipAddress: ip,
      });
      res.status(401).json({ error: 'Invalid owner recovery key.' });
      return;
    }

    await clearRateLimit(rateKey);
    await clearRateLimit(`admin_login:${ip}`);

    const nextRecoveryKey = `MNP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    await db
      .update(adminSettings)
      .set({
        adminEmail: parsed.data.newEmail.toLowerCase(),
        adminPasswordHash: hashSecret(parsed.data.newPassword),
        adminRecoveryHash: hashSecret(nextRecoveryKey),
        pinUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminSettings.id, 'global'));

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'ADMIN_CREDENTIALS_RECOVERED',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: ip,
    });

    res.json({
      success: true,
      nextRecoveryKey,
      message: 'Super Admin credentials updated. Store the new recovery key offline.',
    });
  } catch (err) {
    console.error('Admin recovery error:', err);
    res.status(500).json({ error: 'Recovery process failed.' });
  }
});

// All routes below require authenticated super_admin session
adminRouter.use('/admin', requireRole('super_admin'));

// POST /api/admin/change-credentials — update stored Super Admin email & password
const changeCredsSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128).optional(),
  newEmail: z.string().trim().email('Enter a valid email address.').max(160),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

adminRouter.post('/admin/change-credentials', async (req: AuthedRequest, res) => {
  try {
    if (getEnvAdminCredentials()) {
      res.status(409).json({
        error: 'Credentials are currently managed via SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD environment variables.',
      });
      return;
    }

    const parsed = changeCredsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Provide a valid email and new password (min 8 characters).',
      });
      return;
    }

    const [settings] = await db
      .select({ adminPasswordHash: adminSettings.adminPasswordHash })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);

    // Require current password verification when a DB password hash already exists
    if (settings?.adminPasswordHash) {
      if (!parsed.data.currentPassword || !verifySecret(parsed.data.currentPassword, settings.adminPasswordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const nextRecoveryKey = `MNP-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    await db
      .update(adminSettings)
      .set({
        adminEmail: parsed.data.newEmail.toLowerCase(),
        adminPasswordHash: hashSecret(parsed.data.newPassword),
        adminRecoveryHash: hashSecret(nextRecoveryKey),
        pinUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminSettings.id, 'global'));

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'ADMIN_CREDENTIALS_CHANGED',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, recoveryKey: nextRecoveryKey });
  } catch (err) {
    console.error('Change admin credentials error:', err);
    res.status(500).json({ error: 'Failed to update admin credentials.' });
  }
});

// GET /api/admin/dashboard — 100% real aggregated database metrics
adminRouter.get('/admin/dashboard', async (_req, res) => {
  try {
    const [bizCounts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${businesses.status} = 'active')::int`,
        pending: sql<number>`count(*) filter (where ${businesses.status} = 'pending')::int`,
        suspended: sql<number>`count(*) filter (where ${businesses.status} = 'suspended')::int`,
      })
      .from(businesses);

    const [custCount] = await db.select({ total: sql<number>`count(*)::int` }).from(customers);
    const [cardCount] = await db.select({ total: sql<number>`count(*)::int` }).from(loyaltyCards);
    const [stampCount] = await db
      .select({
        total: sql<number>`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
        suspicious: sql<number>`count(*) filter (where ${stampTransactions.suspiciousFlag} = true)::int`,
      })
      .from(stampTransactions);

    const [redemptionCount] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(rewardRedemptions);

    // Real MRR calculated strictly from active paid subscriptions
    const activeSubs = await db
      .select({
        amountInr: subscriptions.amountInr,
        billingCycle: subscriptions.billingCycle,
        status: subscriptions.status,
        planId: subscriptions.planId,
      })
      .from(subscriptions)
      .where(eq(subscriptions.status, 'active'));

    const mrrInr = activeSubs.reduce((acc, s) => {
      return acc + (s.billingCycle === 'yearly' ? Math.round(s.amountInr / 12) : s.amountInr);
    }, 0);

    const trialSubsCount = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(subscriptions)
      .where(eq(subscriptions.status, 'trial'));

    const recentLogs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(12);

    const [inquiryStats] = await db
      .select({
        openCount: sql<number>`count(*) filter (where ${contactInquiries.status} = 'new')::int`,
      })
      .from(contactInquiries);

    // Monthly growth buckets for the last 6 months (real rows grouped by month)
    const growthRows = await db.execute(sql`
      SELECT
        to_char(date_trunc('month', m.month_start), 'Mon YY') AS label,
        (SELECT count(*)::int FROM businesses b WHERE b.created_at < m.month_start + interval '1 month') AS businesses,
        (SELECT count(*)::int FROM customers c WHERE c.created_at < m.month_start + interval '1 month') AS customers,
        (SELECT coalesce(sum(st.stamps_delta), 0)::int FROM stamp_transactions st
          WHERE date_trunc('month', st.created_at) = m.month_start) AS stamps
      FROM generate_series(
        date_trunc('month', now()) - interval '5 months',
        date_trunc('month', now()),
        interval '1 month'
      ) AS m(month_start)
      ORDER BY m.month_start ASC
    `);

    const planDistribution = await db
      .select({
        planCode: businesses.planCode,
        count: sql<number>`count(*)::int`,
      })
      .from(businesses)
      .groupBy(businesses.planCode);

    res.json({
      stats: {
        totalBusinesses: bizCounts?.total ?? 0,
        activeBusinesses: bizCounts?.active ?? 0,
        pendingBusinesses: bizCounts?.pending ?? 0,
        suspendedBusinesses: bizCounts?.suspended ?? 0,
        totalCustomers: custCount?.total ?? 0,
        totalCards: cardCount?.total ?? 0,
        totalStamps: stampCount?.total ?? 0,
        suspiciousTransactions: stampCount?.suspicious ?? 0,
        totalRedemptions: redemptionCount?.total ?? 0,
        mrrInr,
        activePaidSubscriptions: activeSubs.length,
        trialSubscriptions: trialSubsCount[0]?.total ?? 0,
        openInquiries: inquiryStats?.openCount ?? 0,
      },
      growthChart: growthRows.rows,
      planDistribution,
      recentLogs,
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// GET /api/admin/businesses
adminRouter.get('/admin/businesses', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    let query = db.select().from(businesses);
    const rows = q
      ? await query
          .where(
            or(
              ilike(businesses.name, `%${q}%`),
              ilike(businesses.businessCode, `%${q}%`),
              ilike(businesses.ownerName, `%${q}%`),
              ilike(businesses.phone, `%${q}%`),
            ),
          )
          .orderBy(desc(businesses.createdAt))
      : await query.orderBy(desc(businesses.createdAt));

    const filtered = statusFilter && statusFilter !== 'all'
      ? rows.filter((r) => r.status === statusFilter)
      : rows;

    const custCounts = await db
      .select({
        businessId: customers.businessId,
        count: sql<number>`count(*)::int`,
      })
      .from(customers)
      .groupBy(customers.businessId);

    const stampCounts = await db
      .select({
        businessId: stampTransactions.businessId,
        count: sql<number>`coalesce(sum(${stampTransactions.stampsDelta}), 0)::int`,
      })
      .from(stampTransactions)
      .groupBy(stampTransactions.businessId);

    const custMap = new Map(custCounts.map((c) => [c.businessId, c.count]));
    const stampMap = new Map(stampCounts.map((s) => [s.businessId, s.count]));

    res.json({
      businesses: filtered.map(({ loginPasswordHash, ...safeBiz }) => ({
        ...safeBiz,
        hasLoginPassword: Boolean(loginPasswordHash),
        customerCount: custMap.get(safeBiz.id) ?? 0,
        stampCount: stampMap.get(safeBiz.id) ?? 0,
      })),
    });
  } catch (err) {
    console.error('Admin list businesses error:', err);
    res.status(500).json({ error: 'Failed to load businesses.' });
  }
});

// GET /api/admin/businesses/:id
adminRouter.get('/admin/businesses/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, id)).limit(1);
    if (!biz) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    const bizCustomers = await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, id))
      .orderBy(desc(customers.createdAt))
      .limit(50);

    const bizStamps = await db
      .select()
      .from(stampTransactions)
      .where(eq(stampTransactions.businessId, id))
      .orderBy(desc(stampTransactions.createdAt))
      .limit(50);

    const bizSubs = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.businessId, id))
      .orderBy(desc(subscriptions.createdAt));

    const staff = await db
      .select({
        id: businessMembers.id,
        staffName: businessMembers.staffName,
        staffCode: businessMembers.staffCode,
        role: businessMembers.role,
        isActive: businessMembers.isActive,
        lastActiveAt: businessMembers.lastActiveAt,
      })
      .from(businessMembers)
      .where(eq(businessMembers.businessId, id));

    const { loginPasswordHash, ...safeBiz } = biz;
    res.json({
      business: { ...safeBiz, hasLoginPassword: Boolean(loginPasswordHash) },
      customers: bizCustomers,
      stampTransactions: bizStamps,
      subscriptions: bizSubs,
      staff,
    });
  } catch (err) {
    console.error('Admin business detail error:', err);
    res.status(500).json({ error: 'Failed to load business details.' });
  }
});

// PATCH /api/admin/businesses/:id
const updateBizSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  ownerName: z.string().trim().min(2).max(100).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().min(3).max(300).optional(),
  status: z.enum(['pending', 'active', 'suspended', 'rejected']).optional(),
  planCode: z.enum(['starter', 'growth', 'pro']).optional(),
  maxStampsPerScan: z.number().int().min(1).max(25).optional(),
  loginPassword: z.string().min(6, 'Business login password must be at least 6 characters.').max(64).optional(),
});

adminRouter.patch('/admin/businesses/:id', async (req: AuthedRequest, res) => {
  try {
    const parsed = updateBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business update fields.' });
      return;
    }

    const { loginPassword, ...safeFields } = parsed.data;
    const updatePayload: Record<string, unknown> = { ...safeFields, updatedAt: new Date() };
    if (loginPassword) {
      updatePayload.loginPasswordHash = hashSecret(loginPassword);
    }

    const [updated] = await db
      .update(businesses)
      .set(updatePayload)
      .where(eq(businesses.id, req.params.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      businessId: updated.id,
      action: loginPassword
        ? 'BUSINESS_PASSWORD_RESET'
        : safeFields.status
          ? `BUSINESS_STATUS_${safeFields.status.toUpperCase()}`
          : 'BUSINESS_UPDATED',
      entityType: 'business',
      entityId: updated.id,
      metadata: { ...safeFields, ...(loginPassword ? { passwordUpdated: true } : {}) },
      ipAddress: getClientIp(req),
    });

    const { loginPasswordHash, ...safeUpdated } = updated;
    res.json({ business: { ...safeUpdated, hasLoginPassword: Boolean(loginPasswordHash) } });
  } catch (err) {
    console.error('Admin update business error:', err);
    res.status(500).json({ error: 'Failed to update business.' });
  }
});

// POST /api/admin/businesses — Super Admin registers & provisions a business directly
const adminCreateBizSchema = z.object({
  name: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  category: z.enum(['Cafe', 'Restaurant', 'Bakery', 'Salon', 'Supermarket', 'Retail', 'Other']),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().max(80).optional().default(''),
  planCode: z.enum(['starter', 'growth', 'pro']).optional().default('starter'),
  billingCycle: z.enum(['monthly', 'yearly']).optional().default('monthly'),
  status: z.enum(['active', 'pending']).optional().default('active'),
  loginPassword: z.string().min(6, 'Business login password must be at least 6 characters.').max(64),
  ownerStaffPin: z.string().trim().min(4, 'Owner counter password must be at least 4 characters.').max(64).optional().default('1234'),
  stampsRequired: z.number().int().min(2).max(20).optional().default(9),
  maxStampsPerScan: z.number().int().min(1).max(25).optional(),
  rewardTitle: z.string().trim().min(2).max(120).optional().default('Complimentary Reward Voucher'),
  cardTheme: z
    .enum(['emerald', 'sapphire', 'rosegold', 'amber', 'obsidian', 'graphite', 'silver', 'charcoal', 'slate'])
    .optional()
    .default('emerald'),
  stampIcon: z.enum(['star', 'coffee', 'crown', 'check', 'scissors', 'bag', 'gem']).optional().default('star'),
});

adminRouter.post('/admin/businesses', async (req: AuthedRequest, res) => {
  try {
    await ensurePlatformSeeded();
    const parsed = adminCreateBizSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please complete all required business fields.',
      });
      return;
    }

    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const existing = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.phone, phone))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({
        error: 'A business is already registered with this mobile number.',
      });
      return;
    }

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, parsed.data.planCode))
      .limit(1);

    if (!plan) {
      res.status(400).json({ error: 'Selected subscription plan is unavailable.' });
      return;
    }

    const bizCode = generateCode('MNP', 6);
    const slug = `${slugify(parsed.data.name)}-${bizCode.slice(-4).toLowerCase()}`;
    const qrTokenValue = generateOpaqueToken(24);

    const created = await db.transaction(async (tx) => {
      let [ownerProfile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.phone, phone))
        .limit(1);

      if (!ownerProfile) {
        [ownerProfile] = await tx
          .insert(profiles)
          .values({
            phone,
            fullName: parsed.data.ownerName,
            role: 'business_owner',
          })
          .returning();
      } else if (ownerProfile.role === 'customer') {
        [ownerProfile] = await tx
          .update(profiles)
          .set({ role: 'business_owner', fullName: parsed.data.ownerName, updatedAt: new Date() })
          .where(eq(profiles.id, ownerProfile.id))
          .returning();
      }

      const [globalSetting] = await tx
        .select({ defaultMaxStampsPerScan: adminSettings.defaultMaxStampsPerScan })
        .from(adminSettings)
        .where(eq(adminSettings.id, 'global'))
        .limit(1);

      const resolvedMaxStamps =
        parsed.data.maxStampsPerScan ?? globalSetting?.defaultMaxStampsPerScan ?? 5;

      const [biz] = await tx
        .insert(businesses)
        .values({
          businessCode: bizCode,
          slug,
          ownerProfileId: ownerProfile.id,
          name: parsed.data.name,
          ownerName: parsed.data.ownerName,
          phone,
          category: parsed.data.category,
          address: parsed.data.address,
          city: parsed.data.city,
          cardTheme: parsed.data.cardTheme,
          status: parsed.data.status,
          planCode: plan.code,
          maxStampsPerScan: resolvedMaxStamps,
          loginPasswordHash: hashSecret(parsed.data.loginPassword),
          businessQrToken: qrTokenValue,
        })
        .returning();

      await tx.insert(businessMembers).values({
        businessId: biz.id,
        profileId: ownerProfile.id,
        staffName: parsed.data.ownerName,
        staffCode: 'OWN-01',
        phone,
        role: 'owner',
        pinHash: hashSecret(parsed.data.ownerStaffPin),
        permissions: {
          canIssueStamps: true,
          canRedeemRewards: true,
          canViewCustomers: true,
          canManagePrograms: true,
        },
      });

      await tx.insert(loyaltyPrograms).values({
        businessId: biz.id,
        name: `${biz.name} Loyalty Card`,
        description: 'Collect stamps on every qualifying visit to unlock your reward.',
        stampsRequired: parsed.data.stampsRequired,
        rewardTitle: parsed.data.rewardTitle,
        rewardDescription: 'Show your digital wallet QR pass at checkout to redeem.',
        stampIcon: parsed.data.stampIcon,
        cardBackground: parsed.data.cardTheme,
        expiryDays: 180,
        isDefault: true,
        isActive: true,
      });

      await tx.insert(qrTokens).values({
        businessId: biz.id,
        tokenType: 'business_enroll',
        tokenValue: qrTokenValue,
        tokenHash: hashToken(qrTokenValue),
      });

      const periodDays = parsed.data.billingCycle === 'yearly' ? 365 : 30;
      await tx.insert(subscriptions).values({
        businessId: biz.id,
        planId: plan.id,
        billingCycle: parsed.data.billingCycle,
        status: 'active',
        amountInr: parsed.data.billingCycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr,
        currentPeriodEnd: new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000),
      });

      return biz;
    });

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      businessId: created.id,
      action: 'BUSINESS_ADMIN_REGISTERED',
      entityType: 'business',
      entityId: created.id,
      metadata: { category: created.category, planCode: plan.code, status: created.status },
      ipAddress: getClientIp(req),
    });

    const { loginPasswordHash, ...safeCreated } = created;
    res.status(201).json({
      success: true,
      business: {
        ...safeCreated,
        hasLoginPassword: Boolean(loginPasswordHash),
        customerCount: 0,
        stampCount: 0,
      },
      credentials: {
        businessCode: created.businessCode,
        ownerStaffCode: 'OWN-01',
        ownerPhone: created.phone,
        loginPasswordConfigured: true,
      },
    });
  } catch (err) {
    console.error('Admin register business error:', err);
    res.status(500).json({ error: 'Unable to register business. Please try again.' });
  }
});

// DELETE /api/admin/businesses/:id
adminRouter.delete('/admin/businesses/:id', async (req: AuthedRequest, res) => {
  try {
    const [deleted] = await db
      .delete(businesses)
      .where(eq(businesses.id, req.params.id))
      .returning({ id: businesses.id, name: businesses.name });

    if (!deleted) {
      res.status(404).json({ error: 'Business not found.' });
      return;
    }

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'BUSINESS_DELETED',
      entityType: 'business',
      entityId: deleted.id,
      metadata: { name: deleted.name },
      ipAddress: getClientIp(req),
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Admin delete business error:', err);
    res.status(500).json({ error: 'Failed to delete business.' });
  }
});

// Plans CRUD
adminRouter.get('/admin/plans', async (_req, res) => {
  try {
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .orderBy(asc(subscriptionPlans.sortOrder));
    res.json({ plans });
  } catch (err) {
    console.error('Admin list plans error:', err);
    res.status(500).json({ error: 'Failed to load plans.' });
  }
});

const planPatchSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().min(5).max(300).optional(),
  monthlyPriceInr: z.number().int().min(0).max(500000).optional(),
  yearlyPriceInr: z.number().int().min(0).max(5000000).optional(),
  maxCustomers: z.number().int().min(10).max(1000000).optional(),
  maxPrograms: z.number().int().min(1).max(1000).optional(),
  maxStaff: z.number().int().min(1).max(1000).optional(),
  features: z.array(z.string().trim().min(1).max(120)).optional(),
  isActive: z.boolean().optional(),
});

adminRouter.patch('/admin/plans/:id', async (req: AuthedRequest, res) => {
  try {
    const parsed = planPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subscription plan parameters.' });
      return;
    }

    const [updated] = await db
      .update(subscriptionPlans)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(subscriptionPlans.id, req.params.id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'PLAN_UPDATED',
      entityType: 'subscription_plan',
      entityId: updated.id,
      metadata: { code: updated.code, monthly: updated.monthlyPriceInr, yearly: updated.yearlyPriceInr },
      ipAddress: getClientIp(req),
    });

    invalidatePublicPlansCache();
    res.json({ plan: updated });
  } catch (err) {
    console.error('Plan update error:', err);
    res.status(500).json({ error: 'Failed to update plan.' });
  }
});

// Promotional offers
adminRouter.get('/admin/offers', async (_req, res) => {
  try {
    const offers = await db
      .select()
      .from(promotionalOffers)
      .orderBy(desc(promotionalOffers.createdAt));
    res.json({ offers });
  } catch (err) {
    console.error('Admin list offers error:', err);
    res.status(500).json({ error: 'Failed to load promotional offers.' });
  }
});

const offerSchema = z.object({
  code: z.string().trim().min(3).max(32).transform((v) => v.toUpperCase()),
  title: z.string().trim().min(3).max(120),
  discountPercent: z.number().int().min(1).max(90),
  appliesToPlan: z.string().trim().default('all'),
});

adminRouter.post('/admin/offers', async (req: AuthedRequest, res) => {
  try {
    const parsed = offerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid offer code, title, and discount percentage.' });
      return;
    }

    const [offer] = await db.insert(promotionalOffers).values(parsed.data).returning();
    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'OFFER_CREATED',
      entityType: 'promotional_offer',
      entityId: offer.id,
      metadata: { code: offer.code, discountPercent: offer.discountPercent },
      ipAddress: getClientIp(req),
    });
    invalidatePublicPlansCache();
    res.status(201).json({ offer });
  } catch (err) {
    console.error('Offer create error:', err);
    res.status(500).json({ error: 'Failed to create promotional offer (code may already exist).' });
  }
});

adminRouter.delete('/admin/offers/:id', async (req: AuthedRequest, res) => {
  try {
    await db.delete(promotionalOffers).where(eq(promotionalOffers.id, req.params.id));
    invalidatePublicPlansCache();
    res.json({ success: true });
  } catch (err) {
    console.error('Offer delete error:', err);
    res.status(500).json({ error: 'Failed to delete promotional offer.' });
  }
});

// Platform settings
adminRouter.get('/admin/settings', async (_req, res) => {
  try {
    const [settings] = await db
      .select({
        platformName: adminSettings.platformName,
        brandName: adminSettings.brandName,
        heroHeadline: adminSettings.heroHeadline,
        heroSubtitle: adminSettings.heroSubtitle,
        promoBannerText: adminSettings.promoBannerText,
        logoUrl: adminSettings.logoUrl,
        contactPhone: adminSettings.contactPhone,
        contactAddress: adminSettings.contactAddress,
        supportHours: adminSettings.supportHours,
        defaultMaxStampsPerScan: adminSettings.defaultMaxStampsPerScan,
        adminDisplayName: adminSettings.adminDisplayName,
        adminTitle: adminSettings.adminTitle,
        adminBio: adminSettings.adminBio,
        adminPhotoUrl: adminSettings.adminPhotoUrl,
        adminContactNote: adminSettings.adminContactNote,
        pinUpdatedAt: adminSettings.pinUpdatedAt,
      })
      .from(adminSettings)
      .where(eq(adminSettings.id, 'global'))
      .limit(1);
    res.json({ settings });
  } catch (err) {
    console.error('Admin settings load error:', err);
    res.status(500).json({ error: 'Failed to load platform settings.' });
  }
});

const settingsSchema = z.object({
  platformName: z.string().trim().min(2).max(80).optional(),
  brandName: z.string().trim().min(2).max(60).optional(),
  heroHeadline: z.string().trim().min(5).max(160).optional(),
  heroSubtitle: z.string().trim().min(5).max(320).optional(),
  promoBannerText: z.string().trim().max(200).optional(),
  logoUrl: z.string().max(750_000).optional().nullable(),
  contactPhone: z.string().trim().min(5).max(40).optional(),
  contactAddress: z.string().trim().min(5).max(200).optional(),
  supportHours: z.string().trim().min(3).max(100).optional(),
  defaultMaxStampsPerScan: z.number().int().min(1).max(25).optional(),
  adminDisplayName: z.string().trim().min(2).max(80).optional(),
  adminTitle: z.string().trim().max(100).optional(),
  adminBio: z.string().trim().max(400).optional(),
  adminPhotoUrl: z.string().max(750_000).optional().nullable(),
  adminContactNote: z.string().trim().max(200).optional(),
});

adminRouter.patch('/admin/settings', async (req: AuthedRequest, res) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid platform settings values.' });
      return;
    }

    const updatePayload: Record<string, unknown> = {
      ...parsed.data,
      updatedAt: new Date(),
    };
    if ('logoUrl' in parsed.data) {
      updatePayload.logoUrl = sanitizeImageUrl(parsed.data.logoUrl);
    }
    if ('adminPhotoUrl' in parsed.data) {
      updatePayload.adminPhotoUrl = sanitizeImageUrl(parsed.data.adminPhotoUrl);
    }

    const [updated] = await db
      .update(adminSettings)
      .set(updatePayload)
      .where(eq(adminSettings.id, 'global'))
      .returning({
        platformName: adminSettings.platformName,
        brandName: adminSettings.brandName,
        heroHeadline: adminSettings.heroHeadline,
        heroSubtitle: adminSettings.heroSubtitle,
        promoBannerText: adminSettings.promoBannerText,
        logoUrl: adminSettings.logoUrl,
        contactPhone: adminSettings.contactPhone,
        contactAddress: adminSettings.contactAddress,
        supportHours: adminSettings.supportHours,
        defaultMaxStampsPerScan: adminSettings.defaultMaxStampsPerScan,
        adminDisplayName: adminSettings.adminDisplayName,
        adminTitle: adminSettings.adminTitle,
        adminBio: adminSettings.adminBio,
        adminPhotoUrl: adminSettings.adminPhotoUrl,
        adminContactNote: adminSettings.adminContactNote,
      });

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'admin_settings',
      entityId: 'global',
      ipAddress: getClientIp(req),
    });

    invalidatePublicConfigCache();
    invalidateSeoCache();
    res.json({ settings: updated });
  } catch (err) {
    console.error('Admin settings update error:', err);
    res.status(500).json({ error: 'Failed to update platform settings.' });
  }
});

// Transactions overview
adminRouter.get('/admin/transactions', async (_req, res) => {
  try {
    const stamps = await db
      .select()
      .from(stampTransactions)
      .orderBy(desc(stampTransactions.createdAt))
      .limit(100);

    const redemptions = await db
      .select()
      .from(rewardRedemptions)
      .orderBy(desc(rewardRedemptions.createdAt))
      .limit(100);

    const payments = await db
      .select()
      .from(paymentTransactions)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(100);

    res.json({ stamps, redemptions, payments });
  } catch (err) {
    console.error('Admin transactions error:', err);
    res.status(500).json({ error: 'Failed to load transactions.' });
  }
});

// Audit logs
adminRouter.get('/admin/audit-logs', async (_req, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(150);
    res.json({ logs });
  } catch (err) {
    console.error('Admin audit logs error:', err);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

// Inquiries
adminRouter.get('/admin/inquiries', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(contactInquiries)
      .orderBy(desc(contactInquiries.createdAt))
      .limit(100);
    res.json({ inquiries: rows });
  } catch (err) {
    console.error('Admin inquiries error:', err);
    res.status(500).json({ error: 'Failed to load inquiries.' });
  }
});

adminRouter.patch('/admin/inquiries/:id', async (req, res) => {
  try {
    await db
      .update(contactInquiries)
      .set({ status: 'reviewed' })
      .where(eq(contactInquiries.id, req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error('Admin inquiry update error:', err);
    res.status(500).json({ error: 'Failed to update inquiry.' });
  }
});

// CSV Exports
adminRouter.get('/admin/export/:type', async (req: AuthedRequest, res) => {
  try {
    const type = req.params.type;
    let csv = '';
    let filename = `mnprojects-${type}.csv`;

    if (type === 'businesses') {
      const rows = await db.select().from(businesses).orderBy(desc(businesses.createdAt));
      csv = toCsv(
        ['Business Code', 'Name', 'Owner', 'Phone', 'Category', 'City', 'Plan', 'Status', 'Created At'],
        rows.map((r) => [
          r.businessCode,
          r.name,
          r.ownerName,
          r.phone,
          r.category,
          r.city,
          r.planCode,
          r.status,
          r.createdAt.toISOString(),
        ]),
      );
    } else if (type === 'transactions') {
      const rows = await db
        .select()
        .from(stampTransactions)
        .orderBy(desc(stampTransactions.createdAt))
        .limit(1000);
      csv = toCsv(
        ['Reference', 'Business ID', 'Stamps', 'Amount INR', 'Bill Ref', 'Staff', 'Suspicious', 'Date'],
        rows.map((r) => [
          r.referenceCode,
          r.businessId,
          r.stampsDelta,
          r.purchaseAmountInr,
          r.billReference,
          r.issuedByName,
          r.suspiciousFlag ? 'YES' : 'NO',
          r.createdAt.toISOString(),
        ]),
      );
    } else if (type === 'payments') {
      const rows = await db
        .select()
        .from(paymentTransactions)
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(1000);
      csv = toCsv(
        ['Order ID', 'Payment ID', 'Plan', 'Cycle', 'Amount INR', 'Status', 'Created At'],
        rows.map((r) => [
          r.razorpayOrderId ?? '',
          r.razorpayPaymentId ?? '',
          r.planCode,
          r.billingCycle,
          r.amountInr,
          r.status,
          r.createdAt.toISOString(),
        ]),
      );
    } else if (type === 'audit-logs') {
      const rows = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(1000);
      csv = toCsv(
        ['Timestamp', 'Actor Type', 'Actor', 'Action', 'Entity', 'IP Address'],
        rows.map((r) => [
          r.createdAt.toISOString(),
          r.actorType,
          r.actorName,
          r.action,
          r.entityType,
          r.ipAddress,
        ]),
      );
    } else {
      res.status(400).json({ error: 'Unsupported export type.' });
      return;
    }

    await writeAuditLog({
      actorType: 'super_admin',
      actorId: 'global-admin',
      actorName: 'Super Admin',
      action: 'CSV_EXPORTED',
      entityType: type,
      ipAddress: getClientIp(req),
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error('Admin export error:', err);
    res.status(500).json({ error: 'Failed to export CSV.' });
  }
});
