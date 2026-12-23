import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserRole } from '../shared/types.ts';
import { db, toPlain } from './db.ts';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function isDemoModeEnabled(): boolean {
  return process.env.DISABLE_DEMO_MODE?.toLowerCase() !== 'true';
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toAuthUser(row: Record<string, unknown> | null): AuthUser | null {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: String(row.username),
    nama: String(row.nama),
    role: row.role as UserRole,
    jabatan: row.jabatan ? String(row.jabatan) : null,
    no_hp: row.no_hp ? String(row.no_hp) : null,
    email: row.email ? String(row.email) : null,
    alamat: row.alamat ? String(row.alamat) : null,
    aktif: Number(row.aktif) === 1,
    is_demo: Number(row.is_demo) === 1,
    has_password: Boolean(row.password_hash),
    created_at: String(row.created_at),
  };
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
  db.prepare(
    'INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)',
  ).run(userId, tokenHash, expiresAt, now.toISOString());
  return { token, expiresAt };
}

export function revokeSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeAllUserSessions(userId: number, exceptTokenHash?: string): void {
  if (exceptTokenHash) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, exceptTokenHash);
  } else {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
}

export function getUserById(id: number): AuthUser | null {
  const row = toPlain(
    db.prepare('SELECT id, username, nama, role, jabatan, no_hp, email, alamat, aktif, is_demo, password_hash, created_at FROM users WHERE id = ?').get(id),
  );
  return toAuthUser(row);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (token.length < 16) {
    res.status(401).json({ error: 'Token sesi tidak valid.' });
    return;
  }
  const tokenHash = hashToken(token);
  const nowIso = new Date().toISOString();
  const row = toPlain(
    db
      .prepare(
        `SELECT u.id, u.username, u.nama, u.role, u.jabatan, u.no_hp, u.email, u.alamat, u.aktif, u.is_demo, u.password_hash, u.created_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(tokenHash, nowIso),
  );
  const user = toAuthUser(row);
  if (!user) {
    res.status(401).json({ error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' });
    return;
  }
  if (!user.aktif) {
    revokeSession(tokenHash);
    res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh pengasuhan.' });
    return;
  }
  req.user = user;
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireRole(allowed: UserRole[], customMessage?: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: customMessage ?? 'Anda tidak memiliki hak akses untuk melakukan tindakan ini.',
      });
      return;
    }
    next();
  };
}

// In-memory sliding window rate limiter for login attempts
const loginAttempts = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 25;

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const existing = (loginAttempts.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (existing.length >= RATE_MAX_ATTEMPTS) {
    loginAttempts.set(key, existing);
    return false;
  }
  existing.push(now);
  loginAttempts.set(key, existing);
  return true;
}

export function clearLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}
