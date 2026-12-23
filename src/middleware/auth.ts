import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { authSessions } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export type SessionRole = 'super_admin' | 'business_owner' | 'staff' | 'customer';

export interface ActiveSession {
  id: string;
  role: SessionRole;
  profileId: string | null;
  businessId: string | null;
  staffMemberId: string | null;
  displayName: string;
}

export interface AuthedRequest extends Request {
  session?: ActiveSession;
  firebaseUid?: string;
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export async function createSession(params: {
  role: SessionRole;
  profileId?: string | null;
  businessId?: string | null;
  staffMemberId?: string | null;
  displayName: string;
  ttlHours?: number;
}): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + (params.ttlHours ?? 24) * 60 * 60 * 1000);

  await db.insert(authSessions).values({
    tokenHash,
    role: params.role,
    profileId: params.profileId ?? null,
    businessId: params.businessId ?? null,
    staffMemberId: params.staffMemberId ?? null,
    displayName: params.displayName,
    expiresAt,
  });

  return { token, expiresAt };
}

export async function revokeSessionByToken(token: string): Promise<void> {
  const tokenHash = hashToken(token);
  await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(eq(authSessions.tokenHash, tokenHash));
}

export function requireRole(...allowedRoles: SessionRole[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication token is empty.' });
      return;
    }

    try {
      const tokenHash = hashToken(token);
      const querySession = () =>
        db
          .select()
          .from(authSessions)
          .where(
            and(
              eq(authSessions.tokenHash, tokenHash),
              isNull(authSessions.revokedAt),
              gt(authSessions.expiresAt, sql`now()`),
            ),
          )
          .limit(1);

      let rows;
      try {
        rows = await querySession();
      } catch (firstErr) {
        const msg = `${(firstErr as { message?: string })?.message ?? ''} ${(firstErr as { cause?: { message?: string; code?: string } })?.cause?.message ?? ''} ${(firstErr as { cause?: { code?: string } })?.cause?.code ?? ''}`;
        if (/ECONNRESET|ECONNREFUSED|ETIMEDOUT|57P01|08006|08003|Connection terminated|socket hang up/i.test(msg)) {
          rows = await querySession();
        } else {
          throw firstErr;
        }
      }

      const session = rows[0];
      if (!session) {
        // Attempt Firebase ID token verification only if the token looks like a JWT
        if (token.split('.').length === 3) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            req.firebaseUid = decoded.uid;
            res.status(403).json({ error: 'Portal session required for this action.' });
            return;
          } catch {
            // Fall through to 401
          }
        }
        res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
        return;
      }

      const role = session.role as SessionRole;
      if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
        res.status(403).json({ error: 'You do not have permission to perform this action.' });
        return;
      }

      req.session = {
        id: session.id,
        role,
        profileId: session.profileId,
        businessId: session.businessId,
        staffMemberId: session.staffMemberId,
        displayName: session.displayName,
      };
      next();
    } catch (error) {
      const cause = (error as { cause?: { code?: string; message?: string } })?.cause;
      console.error('Session verification error:', {
        code: cause?.code,
        message: cause?.message ?? (error instanceof Error ? error.message : String(error)),
      });
      res.status(503).json({ error: 'Temporary database issue verifying session. Please retry.' });
    }
  };
}
