import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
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
      const rows = await db
        .select()
        .from(authSessions)
        .where(
          and(
            eq(authSessions.tokenHash, tokenHash),
            isNull(authSessions.revokedAt),
            gt(authSessions.expiresAt, new Date()),
          ),
        )
        .limit(1);

      const session = rows[0];
      if (!session) {
        // Attempt Firebase ID token verification for compatibility if provided
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          req.firebaseUid = decoded.uid;
        } catch {
          res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
          return;
        }
        res.status(403).json({ error: 'Portal session required for this action.' });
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
      console.error('Session verification error:', error);
      res.status(500).json({ error: 'Authentication verification failed.' });
    }
  };
}
