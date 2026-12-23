import crypto from 'node:crypto';
import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, loginRateLimits, notifications } from '../db/schema.ts';

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateCode(prefix: string, length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[buf[i] % chars.length];
  }
  return `${prefix}-${out}`;
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'business'
  );
}

export function sanitizeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length > 750_000) return null;
    return trimmed;
  }
  return null;
}

export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `${headerLine}\r\n${body}`;
}

export async function checkRateLimit(key: string): Promise<{ allowed: boolean; lockedUntil: Date | null }> {
  const rows = await db
    .select()
    .from(loginRateLimits)
    .where(eq(loginRateLimits.key, key))
    .limit(1);

  const row = rows[0];
  if (!row) return { allowed: true, lockedUntil: null };
  if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
    return { allowed: false, lockedUntil: row.lockedUntil };
  }
  return { allowed: true, lockedUntil: null };
}

export async function recordFailedAttempt(
  key: string,
  maxAttempts = 5,
  lockMinutes = 15,
): Promise<{ lockedUntil: Date | null; remaining: number }> {
  const rows = await db
    .select()
    .from(loginRateLimits)
    .where(eq(loginRateLimits.key, key))
    .limit(1);

  const now = new Date();
  const row = rows[0];
  const wasExpiredLock = row?.lockedUntil && row.lockedUntil.getTime() <= now.getTime();
  const nextAttempts = wasExpiredLock ? 1 : (row?.attempts ?? 0) + 1;
  const shouldLock = nextAttempts >= maxAttempts;
  const lockedUntil = shouldLock ? new Date(now.getTime() + lockMinutes * 60 * 1000) : null;

  await db
    .insert(loginRateLimits)
    .values({
      key,
      attempts: nextAttempts,
      lastAttemptAt: now,
      lockedUntil,
    })
    .onConflictDoUpdate({
      target: loginRateLimits.key,
      set: {
        attempts: nextAttempts,
        lastAttemptAt: now,
        lockedUntil,
      },
    });

  return {
    lockedUntil,
    remaining: Math.max(0, maxAttempts - nextAttempts),
  };
}

export async function clearRateLimit(key: string): Promise<void> {
  await db.delete(loginRateLimits).where(eq(loginRateLimits.key, key));
}

export async function writeAuditLog(params: {
  actorType: 'super_admin' | 'business_owner' | 'staff' | 'customer' | 'system';
  actorId: string;
  actorName: string;
  businessId?: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorType: params.actorType,
      actorId: params.actorId,
      actorName: params.actorName,
      businessId: params.businessId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? '',
      metadata: params.metadata ?? {},
      ipAddress: params.ipAddress ?? '',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function createNotification(params: {
  businessId?: string | null;
  customerId?: string | null;
  recipientRole: 'customer' | 'business_owner' | 'super_admin';
  title: string;
  message: string;
  type: 'stamp' | 'reward_unlocked' | 'reward_redeemed' | 'offer' | 'system';
}): Promise<void> {
  try {
    await db.insert(notifications).values({
      businessId: params.businessId ?? null,
      customerId: params.customerId ?? null,
      recipientRole: params.recipientRole,
      title: params.title,
      message: params.message,
      type: params.type,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

export async function dispatchSmsOtp(
  phone: string,
  code: string,
): Promise<{ delivered: boolean; provider: string; error?: string }> {
  const provider = (process.env['SMS_PROVIDER'] ?? '').toLowerCase().trim();

  if (provider === 'twilio') {
    const sid = process.env['TWILIO_ACCOUNT_SID'];
    const token = process.env['TWILIO_AUTH_TOKEN'];
    const from = process.env['TWILIO_FROM_NUMBER'];
    if (!sid || !token || !from) {
      return { delivered: false, provider: 'twilio', error: 'Twilio credentials not configured.' };
    }
    try {
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const body = new URLSearchParams({
        To: phone,
        From: from,
        Body: `Your MNPROJECTS LOYALTY verification code is ${code}. It expires in 10 minutes.`,
      });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        return { delivered: false, provider: 'twilio', error: `Twilio returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: 'twilio' };
    } catch (err) {
      console.error('Twilio SMS error:', err);
      return { delivered: false, provider: 'twilio', error: 'Unable to reach Twilio SMS gateway.' };
    }
  }

  if (provider === 'fast2sms') {
    const apiKey = process.env['SMS_API_KEY'];
    if (!apiKey) {
      return { delivered: false, provider: 'fast2sms', error: 'SMS_API_KEY not configured.' };
    }
    try {
      const tenDigits = phone.replace(/^\+91/, '');
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: code,
          numbers: tenDigits,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        return { delivered: false, provider: 'fast2sms', error: `Fast2SMS returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: 'fast2sms' };
    } catch (err) {
      console.error('Fast2SMS error:', err);
      return { delivered: false, provider: 'fast2sms', error: 'Unable to reach Fast2SMS gateway.' };
    }
  }

  if (provider === 'msg91') {
    const apiKey = process.env['SMS_API_KEY'];
    if (!apiKey) {
      return { delivered: false, provider: 'msg91', error: 'MSG91 SMS_API_KEY not configured.' };
    }
    try {
      const resp = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: {
          authkey: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mobile: phone.replace(/^\+/, ''),
          otp: code,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        return { delivered: false, provider: 'msg91', error: `MSG91 returned HTTP ${resp.status}.` };
      }
      return { delivered: true, provider: 'msg91' };
    } catch (err) {
      console.error('MSG91 error:', err);
      return { delivered: false, provider: 'msg91', error: 'Unable to reach MSG91 gateway.' };
    }
  }

  return { delivered: false, provider: 'unconfigured' };
}
