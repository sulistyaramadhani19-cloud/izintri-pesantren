import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { z } from 'zod';
import {
  APPROVED_PERMIT_STATUSES,
  REASON_CATEGORIES,
  ROLE_LABELS,
} from '../shared/types.ts';
import type { DemoAccountInfo, PermitRecord, PermitStatus, ReportData } from '../shared/types.ts';
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSession,
  getUserById,
  isDemoModeEnabled,
  requireAuth,
  requireRole,
  revokeAllUserSessions,
  revokeSession,
  toAuthUser,
} from './auth.ts';
import type { AuthenticatedRequest } from './auth.ts';
import { UPLOADS_DIR, db, hashPassword, toPlain, toPlainList, verifyPassword } from './db.ts';
import {
  PERMIT_SELECT_SQL,
  canUserAccessPermit,
  computeCodeExpiry,
  computeSummary,
  createNotification,
  csvCell,
  formatDateId,
  generateNomorSurat,
  generateVerificationCode,
  getPermitById,
  isOverdueReturn,
  listCalendars,
  logActivity,
  mapPermitRow,
  mapStudentRow,
  monthLabelId,
  notifyRole,
  refreshReturnReminders,
} from './helpers.ts';
import { buildPermitPdf, buildReportPdf } from './pdf.ts';

const ALLOWED_MIME_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIME_EXT[file.mimetype];
      if (!ext) {
        cb(new Error('Format lampiran harus PDF, JPG, PNG, atau WEBP.'), '');
        return;
      }
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_EXT[file.mimetype]) {
      cb(new Error('Format lampiran tidak didukung. Gunakan PDF, JPG, PNG, atau WEBP.'));
      return;
    }
    cb(null, true);
  },
});

function removeUploadedFile(file?: Express.Multer.File): void {
  if (!file?.filename) return;
  const resolved = path.resolve(UPLOADS_DIR, file.filename);
  if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

function parseIntId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const DEMO_DESCRIPTIONS: Record<string, string> = {
  pimpinan: 'Setujui atau tolak izin, sahkan kalender, lihat laporan',
  ustadzah: 'Kelola santri & akun, verifikasi kode, cetak surat, catat keluar-masuk',
  'wali.aisyah': 'Wali dari Aisyah Rahmawati & Hana Kartika (Surabaya)',
  'wali.fatimah': 'Wali dari Fatimah Azzahra (uji isolasi data anak)',
  'santri.aisyah': 'Lihat status izin, jadwal kepulangan, ketentuan, dan riwayat',
};

function allTargetAccountsHavePassword(): boolean {
  const row = toPlain<{ total: number; missing: number }>(
    db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN password_hash IS NULL OR TRIM(password_hash) = '' THEN 1 ELSE 0 END) AS missing
         FROM users
         WHERE aktif = 1 AND role IN ('admin', 'pimpinan', 'wali')`,
      )
      .get(),
  );
  const total = Number(row?.total ?? 0);
  const missing = Number(row?.missing ?? 0);
  return total > 0 && missing === 0;
}

function isQuickDemoActive(): boolean {
  return isDemoModeEnabled() && !allTargetAccountsHavePassword();
}

function getDemoAccounts(): DemoAccountInfo[] {
  if (!isQuickDemoActive()) return [];
  const rows = toPlainList(
    db
      .prepare(
        `SELECT username, nama, role FROM users
         WHERE is_demo = 1 AND aktif = 1
         ORDER BY CASE username
           WHEN 'pimpinan' THEN 1
           WHEN 'ustadzah' THEN 2
           WHEN 'wali.aisyah' THEN 3
           WHEN 'santri.aisyah' THEN 4
           WHEN 'wali.fatimah' THEN 5
           ELSE 9
         END`,
      )
      .all(),
  );
  return rows.map((r) => {
    const username = String(r.username);
    const role = String(r.role) as DemoAccountInfo['role'];
    return {
      username,
      nama: String(r.nama),
      role,
      role_label: ROLE_LABELS[role],
      keterangan: DEMO_DESCRIPTIONS[username] ?? ROLE_LABELS[role],
    };
  });
}

function needsInitialAdminClaim(): boolean {
  if (isDemoModeEnabled()) return false;
  const row = toPlain<{ cnt: number }>(
    db.prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role IN ('pimpinan', 'admin') AND password_hash IS NOT NULL`).get(),
  );
  return Number(row?.cnt ?? 0) === 0;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---- AUTH ----
  router.get('/auth/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const allHavePassword = allTargetAccountsHavePassword();
    const demoActive = isDemoModeEnabled() && !allHavePassword;
    res.json({
      demo_mode: demoActive,
      all_accounts_have_password: allHavePassword,
      demo_accounts: demoActive ? getDemoAccounts() : [],
      needs_initial_setup: needsInitialAdminClaim(),
    });
  });

  router.post('/auth/claim-initial', (req, res) => {
    if (!needsInitialAdminClaim()) {
      res.status(403).json({ error: 'Pengaturan kata sandi awal sudah selesai atau tidak aktif.' });
      return;
    }
    const schema = z.object({
      username: z.enum(['pimpinan', 'ustadzah']),
      password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' });
      return;
    }
    const { hash, salt } = hashPassword(parsed.data.password);
    const updated = db
      .prepare(`UPDATE users SET password_hash = ?, password_salt = ? WHERE username = ? AND password_hash IS NULL`)
      .run(hash, salt, parsed.data.username);
    if (Number(updated.changes) === 0) {
      res.status(409).json({ error: 'Akun sudah memiliki kata sandi.' });
      return;
    }
    const userRow = toPlain(
      db.prepare('SELECT * FROM users WHERE username = ?').get(parsed.data.username),
    );
    const user = toAuthUser(userRow);
    if (!user) {
      res.status(500).json({ error: 'Gagal memuat akun.' });
      return;
    }
    const session = createSession(user.id);
    logActivity(user, 'KLAIM_SANDI_AWAL', `Mengatur kata sandi awal untuk akun ${user.username}.`, 'user', user.id);
    res.json({ token: session.token, expires_at: session.expiresAt, user });
  });

  router.post('/auth/login', (req, res) => {
    const schema = z.object({
      username: z.string().trim().min(1, 'Nama pengguna wajib diisi.').max(64),
      password: z.string().min(1, 'Kata sandi wajib diisi.').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' });
      return;
    }
    const username = parsed.data.username.toLowerCase();
    const rateKey = `${req.ip ?? 'local'}:${username}`;
    if (!checkLoginRateLimit(rateKey)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.' });
      return;
    }

    const row = toPlain(db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username));
    if (!row) {
      res.status(401).json({ error: 'Nama pengguna atau kata sandi tidak sesuai.' });
      return;
    }
    if (Number(row.aktif) !== 1) {
      res.status(403).json({ error: 'Akun Anda dinonaktifkan. Hubungi Ustadzah Pengasuh.' });
      return;
    }
    if (!row.password_hash) {
      res.status(401).json({
        error: isQuickDemoActive() && Number(row.is_demo) === 1
          ? 'Akun demo belum memiliki kata sandi khusus. Gunakan tombol Akses Demo Cepat di bawah atau atur kata sandi di Pengaturan Akun.'
          : 'Akun ini belum memiliki kata sandi. Hubungi Ustadzah Pengasuh untuk pengaturan kata sandi.',
      });
      return;
    }
    const ok = verifyPassword(parsed.data.password, String(row.password_salt), String(row.password_hash));
    if (!ok) {
      res.status(401).json({ error: 'Nama pengguna atau kata sandi tidak sesuai.' });
      return;
    }

    clearLoginRateLimit(rateKey);
    const user = toAuthUser(row)!;
    const session = createSession(user.id);
    logActivity(user, 'LOGIN', `${user.nama} masuk ke sistem.`, 'user', user.id);
    res.json({ token: session.token, expires_at: session.expiresAt, user });
  });

  router.post('/auth/demo-login', (req, res) => {
    if (!isDemoModeEnabled()) {
      res.status(403).json({ error: 'Mode demo dinonaktifkan pada server ini.' });
      return;
    }
    if (allTargetAccountsHavePassword()) {
      res.status(403).json({
        error: 'Akses Demo Cepat telah ditutup karena seluruh akun admin, pimpinan, dan wali santri sudah memiliki kata sandi.',
      });
      return;
    }
    const schema = z.object({
      username: z.string().trim().min(1).max(64),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Akun demo tidak valid.' });
      return;
    }
    const row = toPlain(
      db.prepare('SELECT * FROM users WHERE lower(username) = ? AND is_demo = 1 AND aktif = 1').get(parsed.data.username.toLowerCase()),
    );
    const user = toAuthUser(row);
    if (!user) {
      res.status(404).json({ error: 'Akun demo tidak ditemukan.' });
      return;
    }
    const session = createSession(user.id);
    logActivity(user, 'LOGIN_DEMO', `${user.nama} masuk melalui akses demo.`, 'user', user.id);
    res.json({ token: session.token, expires_at: session.expiresAt, user });
  });

  router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.sessionTokenHash) {
      revokeSession(req.sessionTokenHash);
    }
    if (req.user) {
      logActivity(req.user, 'LOGOUT', `${req.user.nama} keluar dari sistem.`, 'user', req.user.id);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---- PROFILE ----
  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      nama: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120),
      no_hp: z.string().trim().max(30).optional().nullable(),
      email: z.string().trim().email('Format email tidak valid.').max(120).optional().or(z.literal('')).nullable(),
      alamat: z.string().trim().max(300).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data profil tidak valid.' });
      return;
    }
    const user = req.user!;
    db.prepare('UPDATE users SET nama = ?, no_hp = ?, email = ?, alamat = ? WHERE id = ?').run(
      parsed.data.nama,
      parsed.data.no_hp?.trim() || null,
      parsed.data.email?.trim() || null,
      parsed.data.alamat?.trim() || null,
      user.id,
    );
    const updated = getUserById(user.id);
    logActivity(user, 'UBAH_PROFIL', `${user.nama} memperbarui informasi profil akun.`, 'user', user.id);
    res.json({ user: updated });
  });

  router.post('/profile/password', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      current_password: z.string().max(128).optional().default(''),
      new_password: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input tidak valid.' });
      return;
    }
    const user = req.user!;
    const raw = toPlain(db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get(user.id));
    if (raw?.password_hash) {
      if (!parsed.data.current_password) {
        res.status(400).json({ error: 'Kata sandi saat ini wajib diisi.' });
        return;
      }
      const ok = verifyPassword(
        parsed.data.current_password,
        String(raw.password_salt),
        String(raw.password_hash),
      );
      if (!ok) {
        res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
        return;
      }
    }
    const { hash, salt } = hashPassword(parsed.data.new_password);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, user.id);
    revokeAllUserSessions(user.id, req.sessionTokenHash);
    logActivity(user, 'UBAH_SANDI', `${user.nama} memperbarui kata sandi akun.`, 'user', user.id);
    res.json({ user: getUserById(user.id), message: 'Kata sandi berhasil diperbarui.' });
  });

  // ---- DASHBOARD ----
  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    refreshReturnReminders();
    const user = req.user!;
    let where = '1=1';
    const params: unknown[] = [];
    if (user.role === 'wali') {
      where = 'p.wali_id = ?';
      params.push(user.id);
    } else if (user.role === 'santri') {
      where = 's.user_id = ?';
      params.push(user.id);
    }
    const permits = toPlainList(
      db.prepare(`${PERMIT_SELECT_SQL} WHERE ${where} ORDER BY p.updated_at DESC`).all(...params),
    )
      .map(mapPermitRow)
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const visiblePermits =
      user.role === 'admin'
        ? permits.map((p): PermitRecord => (p.status === 'SIAP_DIVERIFIKASI' && !p.kode_terpakai ? { ...p, kode_verifikasi: null } : p))
        : permits;

    const summary = computeSummary(permits);
    const calendars = listCalendars(user.role === 'pimpinan' || user.role === 'admin');
    const unreadRow = toPlain<{ cnt: number }>(
      db.prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND dibaca = 0').get(user.id),
    );
    const totalStudentsRow =
      user.role === 'pimpinan' || user.role === 'admin'
        ? toPlain<{ cnt: number }>(db.prepare('SELECT COUNT(*) AS cnt FROM students WHERE aktif = 1').get())
        : null;

    let studentProfile = null;
    if (user.role === 'santri') {
      const sRow = toPlain(
        db
          .prepare(
            `SELECT s.*, w.nama AS wali_nama, w.no_hp AS wali_hp, w.alamat AS wali_alamat
             FROM students s LEFT JOIN users w ON w.id = s.wali_id
             WHERE s.user_id = ?`,
          )
          .get(user.id),
      );
      if (sRow) studentProfile = mapStudentRow(sRow);
    }

    res.json({
      summary,
      permits: visiblePermits.slice(0, 12),
      calendars,
      unread_notifications: Number(unreadRow?.cnt ?? 0),
      total_students: totalStudentsRow ? Number(totalStudentsRow.cnt) : null,
      student_profile: studentProfile,
    });
  });

  // ---- STUDENTS ----
  router.get('/students', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    let where = '1=1';
    const params: unknown[] = [];
    if (user.role === 'wali') {
      where = 's.wali_id = ?';
      params.push(user.id);
    } else if (user.role === 'santri') {
      where = 's.user_id = ?';
      params.push(user.id);
    }
    const rows = toPlainList(
      db
        .prepare(
          `SELECT s.*,
                  w.nama AS wali_nama, w.no_hp AS wali_hp, w.alamat AS wali_alamat,
                  u.username AS santri_username,
                  (SELECT p.status FROM permissions p WHERE p.student_id = s.id AND p.status IN ('MENUNGGU_PERSETUJUAN','SIAP_DIVERIFIKASI','TERVERIFIKASI','SUDAH_KELUAR','SUDAH_KEMBALI') ORDER BY p.created_at DESC LIMIT 1) AS active_permit_status,
                  (SELECT p.id FROM permissions p WHERE p.student_id = s.id AND p.status IN ('MENUNGGU_PERSETUJUAN','SIAP_DIVERIFIKASI','TERVERIFIKASI','SUDAH_KELUAR','SUDAH_KEMBALI') ORDER BY p.created_at DESC LIMIT 1) AS active_permit_id
           FROM students s
           LEFT JOIN users w ON w.id = s.wali_id
           LEFT JOIN users u ON u.id = s.user_id
           WHERE ${where}
           ORDER BY s.aktif DESC, s.nama ASC`,
        )
        .all(...params),
    );
    res.json({ students: rows.map(mapStudentRow) });
  });

  router.post('/students', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      nis: z.string().trim().min(4, 'Nomor induk minimal 4 karakter.').max(30),
      nama: z.string().trim().min(2, 'Nama santri wajib diisi.').max(120),
      kamar: z.string().trim().min(1, 'Kamar wajib diisi.').max(30),
      asrama: z.string().trim().min(2, 'Asrama wajib diisi.').max(60),
      kota_asal: z.string().trim().max(80).optional().nullable(),
      tanggal_lahir: z.string().trim().regex(DATE_REGEX).optional().or(z.literal('')).nullable(),
      wali_id: z.number().int().positive().optional().nullable(),
      user_id: z.number().int().positive().optional().nullable(),
      hubungan_wali: z.string().trim().min(2).max(50).optional().default('Orang Tua'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data santri tidak valid.' });
      return;
    }
    const d = parsed.data;
    const dup = db.prepare('SELECT id FROM students WHERE nis = ?').get(d.nis);
    if (dup) {
      res.status(409).json({ error: `Nomor induk ${d.nis} sudah terdaftar.` });
      return;
    }
    if (d.wali_id) {
      const w = toPlain<{ role: string }>(db.prepare('SELECT role FROM users WHERE id = ?').get(d.wali_id));
      if (!w || w.role !== 'wali') {
        res.status(400).json({ error: 'Akun wali yang dipilih tidak valid.' });
        return;
      }
    }
    if (d.user_id) {
      const su = toPlain<{ role: string }>(db.prepare('SELECT role FROM users WHERE id = ?').get(d.user_id));
      if (!su || su.role !== 'santri') {
        res.status(400).json({ error: 'Akun santri yang dipilih tidak valid.' });
        return;
      }
      const linked = db.prepare('SELECT id FROM students WHERE user_id = ?').get(d.user_id);
      if (linked) {
        res.status(409).json({ error: 'Akun santri tersebut sudah terhubung ke data santri lain.' });
        return;
      }
    }
    const info = db
      .prepare(
        `INSERT INTO students (nis, nama, kamar, asrama, kota_asal, tanggal_lahir, wali_id, user_id, hubungan_wali, aktif, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(
        d.nis,
        d.nama,
        d.kamar,
        d.asrama,
        d.kota_asal || null,
        d.tanggal_lahir || null,
        d.wali_id ?? null,
        d.user_id ?? null,
        d.hubungan_wali,
        new Date().toISOString(),
      );
    const id = Number(info.lastInsertRowid);
    logActivity(req.user!, 'TAMBAH_SANTRI', `Menambahkan data santri ${d.nama} (NIS ${d.nis}).`, 'student', id);
    res.status(201).json({ id, message: 'Data santri berhasil ditambahkan.' });
  });

  router.put('/students/:id', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID santri tidak valid.' });
      return;
    }
    const existing = toPlain(db.prepare('SELECT * FROM students WHERE id = ?').get(id));
    if (!existing) {
      res.status(404).json({ error: 'Data santri tidak ditemukan.' });
      return;
    }
    const schema = z.object({
      nis: z.string().trim().min(4).max(30),
      nama: z.string().trim().min(2).max(120),
      kamar: z.string().trim().min(1).max(30),
      asrama: z.string().trim().min(2).max(60),
      kota_asal: z.string().trim().max(80).optional().nullable(),
      tanggal_lahir: z.string().trim().regex(DATE_REGEX).optional().or(z.literal('')).nullable(),
      wali_id: z.number().int().positive().optional().nullable(),
      user_id: z.number().int().positive().optional().nullable(),
      hubungan_wali: z.string().trim().min(2).max(50).optional().default('Orang Tua'),
      aktif: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data santri tidak valid.' });
      return;
    }
    const d = parsed.data;
    const dup = db.prepare('SELECT id FROM students WHERE nis = ? AND id != ?').get(d.nis, id);
    if (dup) {
      res.status(409).json({ error: `Nomor induk ${d.nis} sudah digunakan santri lain.` });
      return;
    }
    if (d.wali_id) {
      const w = toPlain<{ role: string }>(db.prepare('SELECT role FROM users WHERE id = ?').get(d.wali_id));
      if (!w || w.role !== 'wali') {
        res.status(400).json({ error: 'Akun wali tidak valid.' });
        return;
      }
    }
    if (d.user_id) {
      const su = toPlain<{ role: string }>(db.prepare('SELECT role FROM users WHERE id = ?').get(d.user_id));
      if (!su || su.role !== 'santri') {
        res.status(400).json({ error: 'Akun santri tidak valid.' });
        return;
      }
      const linked = db.prepare('SELECT id FROM students WHERE user_id = ? AND id != ?').get(d.user_id, id);
      if (linked) {
        res.status(409).json({ error: 'Akun santri sudah terhubung ke data santri lain.' });
        return;
      }
    }
    db.prepare(
      `UPDATE students SET nis = ?, nama = ?, kamar = ?, asrama = ?, kota_asal = ?, tanggal_lahir = ?, wali_id = ?, user_id = ?, hubungan_wali = ?, aktif = ? WHERE id = ?`,
    ).run(
      d.nis,
      d.nama,
      d.kamar,
      d.asrama,
      d.kota_asal || null,
      d.tanggal_lahir || null,
      d.wali_id ?? null,
      d.user_id ?? null,
      d.hubungan_wali,
      d.aktif ? 1 : 0,
      id,
    );
    logActivity(req.user!, 'UBAH_SANTRI', `Memperbarui data santri ${d.nama} (NIS ${d.nis}).`, 'student', id);
    res.json({ ok: true, message: 'Data santri berhasil diperbarui.' });
  });

  // ---- USERS (Admin & Pimpinan management) ----
  router.get('/users', requireAuth, requireRole(['admin', 'pimpinan']), (_req, res) => {
    const rows = toPlainList(
      db
        .prepare(
          `SELECT id, username, nama, role, jabatan, no_hp, email, alamat, aktif, is_demo, password_hash, created_at
           FROM users
           ORDER BY CASE role WHEN 'pimpinan' THEN 1 WHEN 'admin' THEN 2 WHEN 'wali' THEN 3 WHEN 'santri' THEN 4 END, nama ASC`,
        )
        .all(),
    );
    res.json({ users: rows.map((r) => toAuthUser(r)).filter(Boolean) });
  });

  router.post('/users', requireAuth, requireRole(['admin', 'pimpinan']), (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      username: z
        .string()
        .trim()
        .min(3, 'Username minimal 3 karakter.')
        .max(48)
        .regex(/^[a-zA-Z0-9._-]+$/, 'Username hanya boleh huruf, angka, titik, garis bawah, atau strip.'),
      password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128),
      nama: z.string().trim().min(2, 'Nama lengkap wajib diisi.').max(120),
      role: z.enum(['pimpinan', 'admin', 'wali', 'santri']),
      jabatan: z.string().trim().max(120).optional().nullable(),
      no_hp: z.string().trim().max(30).optional().nullable(),
      email: z.string().trim().email('Format email tidak valid.').max(120).optional().or(z.literal('')).nullable(),
      alamat: z.string().trim().max(300).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data akun tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (d.role === 'pimpinan' && req.user!.role !== 'pimpinan') {
      res.status(403).json({ error: 'Hanya Pimpinan Pondok yang dapat membuat akun Pimpinan.' });
      return;
    }
    const dup = db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(d.username.toLowerCase());
    if (dup) {
      res.status(409).json({ error: `Username "${d.username}" sudah digunakan.` });
      return;
    }
    const { hash, salt } = hashPassword(d.password);
    const info = db
      .prepare(
        `INSERT INTO users (username, password_hash, password_salt, nama, role, jabatan, no_hp, email, alamat, aktif, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`,
      )
      .run(
        d.username.toLowerCase(),
        hash,
        salt,
        d.nama,
        d.role,
        d.jabatan || null,
        d.no_hp || null,
        d.email || null,
        d.alamat || null,
        new Date().toISOString(),
      );
    const id = Number(info.lastInsertRowid);
    logActivity(req.user!, 'TAMBAH_AKUN', `Membuat akun baru ${d.username} (${ROLE_LABELS[d.role]}).`, 'user', id);
    res.status(201).json({ id, user: getUserById(id), message: 'Akun berhasil dibuat.' });
  });

  router.put('/users/:id', requireAuth, requireRole(['admin', 'pimpinan']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const target = getUserById(id);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.role === 'pimpinan' && req.user!.role !== 'pimpinan') {
      res.status(403).json({ error: 'Akun Pimpinan Pondok hanya dapat diubah oleh Pimpinan Pondok.' });
      return;
    }
    const schema = z.object({
      nama: z.string().trim().min(2, 'Nama lengkap minimal 2 karakter.').max(120),
      jabatan: z.string().trim().max(120).optional().nullable(),
      no_hp: z.string().trim().max(30).optional().nullable(),
      email: z.string().trim().email('Format email tidak valid.').max(120).optional().or(z.literal('')).nullable(),
      alamat: z.string().trim().max(300).optional().nullable(),
      aktif: z.boolean(),
      new_password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(128).optional().or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (id === req.user!.id && !d.aktif) {
      res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }
    db.prepare('UPDATE users SET nama = ?, jabatan = ?, no_hp = ?, email = ?, alamat = ?, aktif = ? WHERE id = ?').run(
      d.nama,
      d.jabatan || null,
      d.no_hp || null,
      d.email || null,
      d.alamat || null,
      d.aktif ? 1 : 0,
      id,
    );
    if (d.new_password) {
      const { hash, salt } = hashPassword(d.new_password);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, id);
      revokeAllUserSessions(id, id === req.user!.id ? req.sessionTokenHash : undefined);
    }
    if (!d.aktif) {
      revokeAllUserSessions(id);
    }
    logActivity(req.user!, 'UBAH_AKUN', `Memperbarui akun ${target.username}${d.new_password ? ' (termasuk atur ulang sandi)' : ''}.`, 'user', id);
    res.json({ user: getUserById(id), message: 'Akun berhasil diperbarui.' });
  });

  router.post('/users/:id/password', requireAuth, requireRole(['admin', 'pimpinan']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const target = getUserById(id);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.role === 'pimpinan' && req.user!.role !== 'pimpinan') {
      res.status(403).json({ error: 'Kata sandi Pimpinan Pondok hanya dapat diubah oleh Pimpinan Pondok.' });
      return;
    }
    const schema = z.object({
      new_password: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Kata sandi tidak valid.' });
      return;
    }
    const { hash, salt } = hashPassword(parsed.data.new_password);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, id);
    revokeAllUserSessions(id, id === req.user!.id ? req.sessionTokenHash : undefined);
    logActivity(
      req.user!,
      'RESET_SANDI_AKUN',
      `Mengatur ulang kata sandi akun ${target.username} (${ROLE_LABELS[target.role]}).`,
      'user',
      id,
    );
    res.json({
      user: getUserById(id),
      message: `Kata sandi untuk ${target.nama} (${target.username}) berhasil diperbarui.`,
    });
  });

  // ---- PERMISSIONS ----
  router.get('/permissions', requireAuth, (req: AuthenticatedRequest, res) => {
    refreshReturnReminders();
    const user = req.user!;
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (user.role === 'wali') {
      clauses.push('p.wali_id = ?');
      params.push(user.id);
    } else if (user.role === 'santri') {
      clauses.push('s.user_id = ?');
      params.push(user.id);
    }

    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (statusParam && statusParam !== 'ALL') {
      clauses.push('p.status = ?');
      params.push(statusParam);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = toPlainList(
      db.prepare(`${PERMIT_SELECT_SQL} ${where} ORDER BY p.created_at DESC`).all(...params),
    );
    const permits = rows.map(mapPermitRow).filter((p): p is NonNullable<typeof p> => p !== null);

    // Summary over the full role-scoped set (ignoring narrow status filter)
    const scopeWhere = user.role === 'wali' ? 'WHERE p.wali_id = ?' : user.role === 'santri' ? 'WHERE s.user_id = ?' : '';
    const scopeParams = user.role === 'wali' || user.role === 'santri' ? [user.id] : [];
    const allScoped = toPlainList(
      db.prepare(`${PERMIT_SELECT_SQL} ${scopeWhere}`).all(...scopeParams),
    )
      .map(mapPermitRow)
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const visiblePermits =
      user.role === 'admin'
        ? permits.map((p): PermitRecord => (p.status === 'SIAP_DIVERIFIKASI' && !p.kode_terpakai ? { ...p, kode_verifikasi: null } : p))
        : permits;

    res.json({ permits: visiblePermits, summary: computeSummary(allScoped) });
  });

  // Lookup/inspect verification code (Admin only)
  router.post('/permissions/verify-code', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      kode: z.string().trim().min(4, 'Masukkan kode verifikasi.').max(32),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Kode tidak valid.' });
      return;
    }
    const normalized = parsed.data.kode.toUpperCase().replace(/\s+/g, '');
    const row = toPlain(
      db.prepare(`${PERMIT_SELECT_SQL} WHERE upper(p.kode_verifikasi) = ?`).get(normalized),
    );
    const permit = mapPermitRow(row);
    if (!permit) {
      res.json({
        state: 'NOT_FOUND',
        valid: false,
        message: `Kode "${normalized}" tidak ditemukan dalam sistem.`,
        permit: null,
      });
      return;
    }
    if (permit.kode_terpakai) {
      res.json({
        state: 'ALREADY_USED',
        valid: false,
        message: 'Kode verifikasi ini sudah pernah digunakan dan tidak dapat dipakai ulang.',
        permit,
      });
      return;
    }
    if (permit.kode_kedaluwarsa) {
      res.json({
        state: 'EXPIRED',
        valid: false,
        message: 'Masa berlaku kode verifikasi ini telah berakhir.',
        permit,
      });
      return;
    }
    if (permit.status !== 'SIAP_DIVERIFIKASI' || permit.keputusan !== 'DISETUJUI') {
      res.json({
        state: 'WRONG_STATUS',
        valid: false,
        message: 'Status pengajuan izin ini tidak dalam kondisi siap diverifikasi.',
        permit,
      });
      return;
    }
    res.json({
      state: 'VALID',
      valid: true,
      message: 'Kode valid dan aktif. Cocokkan identitas santri dan wali sebelum mengonfirmasi verifikasi.',
      permit,
    });
  });

  router.get('/permissions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (!canUserAccessPermit(req.user!, permit)) {
      res.status(403).json({ error: 'Anda tidak berhak melihat data perizinan santri lain.' });
      return;
    }
    const visible =
      req.user!.role === 'admin' && permit.status === 'SIAP_DIVERIFIKASI' && !permit.kode_terpakai
        ? { ...permit, kode_verifikasi: null }
        : permit;
    res.json({ permit: visible });
  });

  router.get('/permissions/:id/qr', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit || !canUserAccessPermit(req.user!, permit)) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (!permit.kode_verifikasi || permit.keputusan !== 'DISETUJUI') {
      res.status(400).json({ error: 'Kode verifikasi belum diterbitkan.' });
      return;
    }
    if (req.user!.role === 'admin' && !permit.kode_terpakai) {
      res.status(403).json({ error: 'Verifikasi kode terlebih dahulu sebelum mengakses QR surat.' });
      return;
    }
    const payload = `IZINTRI|${permit.kode_verifikasi}|${permit.nomor_surat ?? ''}|${permit.student_nis}`;
    const qrDataUrl = await QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      color: { dark: '#0B3B2B', light: '#FFFFFF' },
    });
    res.json({ qr_data_url: qrDataUrl });
  });

  router.get('/permissions/:id/pdf', requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (!canUserAccessPermit(req.user!, permit)) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke surat izin ini.' });
      return;
    }
    if (!APPROVED_PERMIT_STATUSES.includes(permit.status) || permit.keputusan !== 'DISETUJUI') {
      res.status(403).json({ error: 'Surat izin resmi hanya tersedia setelah disetujui Pimpinan Pondok.' });
      return;
    }
    if (req.user!.role === 'admin' && !permit.kode_terpakai) {
      res.status(403).json({ error: 'Masukkan dan verifikasi kode dari wali terlebih dahulu sebelum mencetak surat izin.' });
      return;
    }
    try {
      const pdfBytes = await buildPermitPdf(permit);
      if (req.user!.role === 'admin' && req.query.print === '1') {
        db.prepare('UPDATE permissions SET dicetak_oleh = COALESCE(dicetak_oleh, ?), dicetak_pada = COALESCE(dicetak_pada, ?), updated_at = ? WHERE id = ?').run(
          req.user!.id,
          new Date().toISOString(),
          new Date().toISOString(),
          id,
        );
        logActivity(req.user!, 'CETAK_SURAT', `Mencetak/mengunduh surat izin ${permit.nomor_surat} (${permit.student_nama}).`, 'permit', id);
      }
      const safeName = `Surat_Izin_${permit.student_nis}_${permit.id}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat dokumen PDF.' });
    }
  });

  // Submit new permit (Wali only)
  router.post(
    '/permissions',
    requireAuth,
    requireRole(['wali'], 'Hanya wali santri yang dapat mengajukan permohonan izin.'),
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('lampiran')(req, res, (err: unknown) => {
        if (err) {
          const msg = err instanceof Error ? err.message : 'Gagal mengunggah lampiran.';
          res.status(400).json({ error: msg });
          return;
        }
        next();
      });
    },
    (req: AuthenticatedRequest, res) => {
      const schema = z.object({
        student_id: z.coerce.number().int().positive('Pilih santri terlebih dahulu.'),
        telepon_wali: z.string().trim().min(8, 'Nomor telepon wali minimal 8 digit.').max(30).optional(),
        kategori_alasan: z.enum(REASON_CATEGORIES),
        alasan_lainnya: z.string().trim().max(250).optional().nullable(),
        tanggal_pulang: z.string().regex(DATE_REGEX, 'Tanggal pulang wajib diisi (YYYY-MM-DD).'),
        tanggal_rencana_kembali: z.string().regex(DATE_REGEX, 'Tanggal rencana kembali wajib diisi.'),
        keterangan: z.string().trim().max(1000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        removeUploadedFile(req.file);
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Formulir izin tidak valid.' });
        return;
      }
      const d = parsed.data;
      if (d.kategori_alasan === 'Lainnya' && (!d.alasan_lainnya || d.alasan_lainnya.trim().length < 5)) {
        removeUploadedFile(req.file);
        res.status(400).json({ error: 'Kolom penjelasan alasan wajib diisi minimal 5 karakter untuk kategori Lainnya.' });
        return;
      }
      if (d.tanggal_rencana_kembali < d.tanggal_pulang) {
        removeUploadedFile(req.file);
        res.status(400).json({ error: 'Tanggal rencana kembali tidak boleh lebih awal dari tanggal pulang.' });
        return;
      }
      const user = req.user!;
      const student = toPlain(
        db.prepare('SELECT * FROM students WHERE id = ? AND wali_id = ? AND aktif = 1').get(d.student_id, user.id),
      );
      if (!student) {
        removeUploadedFile(req.file);
        res.status(403).json({ error: 'Anda hanya dapat mengajukan izin untuk anak Anda sendiri yang berstatus aktif.' });
        return;
      }
      const existingActive = toPlain<{ id: number; status: string }>(
        db
          .prepare(
            `SELECT id, status FROM permissions
             WHERE student_id = ? AND status IN ('MENUNGGU_PERSETUJUAN','SIAP_DIVERIFIKASI','TERVERIFIKASI','SUDAH_KELUAR','SUDAH_KEMBALI')
             LIMIT 1`,
          )
          .get(d.student_id),
      );
      if (existingActive) {
        removeUploadedFile(req.file);
        res.status(409).json({
          error: `${String(student.nama)} masih memiliki pengajuan izin yang sedang berjalan. Selesaikan atau tunggu keputusan izin tersebut terlebih dahulu.`,
        });
        return;
      }

      if (d.telepon_wali && d.telepon_wali !== user.no_hp) {
        db.prepare('UPDATE users SET no_hp = ? WHERE id = ?').run(d.telepon_wali, user.id);
      }

      const now = new Date().toISOString();
      const origName = req.file?.originalname ? path.basename(req.file.originalname).slice(0, 140) : null;
      const info = db
        .prepare(
          `INSERT INTO permissions (
            student_id, wali_id, kategori_alasan, alasan_lainnya,
            tanggal_pulang, tanggal_rencana_kembali, batas_jam_kembali,
            keterangan, lampiran_nama, lampiran_file, lampiran_mime,
            status, keputusan, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '17:00', ?, ?, ?, ?, 'MENUNGGU_PERSETUJUAN', 'MENUNGGU', ?, ?)`,
        )
        .run(
          d.student_id,
          user.id,
          d.kategori_alasan,
          d.kategori_alasan === 'Lainnya' ? d.alasan_lainnya?.trim() ?? null : null,
          d.tanggal_pulang,
          d.tanggal_rencana_kembali,
          d.keterangan?.trim() || null,
          origName,
          req.file?.filename ?? null,
          req.file?.mimetype ?? null,
          now,
          now,
        );
      const permitId = Number(info.lastInsertRowid);
      const studentName = String(student.nama);
      const range = `${formatDateId(d.tanggal_pulang, true)} – ${formatDateId(d.tanggal_rencana_kembali, true)}`;

      createNotification({
        userId: user.id,
        judul: 'Pengajuan izin terkirim',
        pesan: `Pengajuan izin untuk ${studentName} (${range}) telah terkirim dan menunggu persetujuan Pimpinan Pondok.`,
        tipe: 'PENGAJUAN_TERKIRIM',
        targetType: 'permit',
        targetId: permitId,
      });
      notifyRole(
        'pimpinan',
        'Pengajuan izin baru diterima',
        `${user.nama} mengajukan izin kepulangan untuk ${studentName} (${d.kategori_alasan}) pada ${range}.`,
        'PENGAJUAN_BARU',
        'permit',
        permitId,
      );
      if (student.user_id) {
        createNotification({
          userId: Number(student.user_id),
          judul: 'Pengajuan izin diajukan wali',
          pesan: `Wali Anda (${user.nama}) mengajukan izin kepulangan untuk ${range}. Menunggu keputusan Pimpinan Pondok.`,
          tipe: 'PENGAJUAN_TERKIRIM',
          targetType: 'permit',
          targetId: permitId,
        });
      }

      logActivity(user, 'AJUKAN_IZIN', `Mengajukan izin kepulangan untuk ${studentName} (${range}).`, 'permit', permitId);
      res.status(201).json({ permit: getPermitById(permitId), message: 'Pengajuan izin berhasil dikirim.' });
    },
  );

  // Pimpinan approve/reject (STRICTLY pimpinan only!)
  router.post(
    '/permissions/:id/decision',
    requireAuth,
    requireRole(
      ['pimpinan'],
      'Admin/Ustadzah tidak memiliki wewenang menyetujui atau menolak izin. Keputusan hanya dapat dilakukan oleh Pimpinan Pondok.',
    ),
    (req: AuthenticatedRequest, res) => {
      const id = parseIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'ID perizinan tidak valid.' });
        return;
      }
      const schema = z.object({
        keputusan: z.enum(['DISETUJUI', 'DITOLAK']),
        alasan_penolakan: z.string().trim().max(1000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Keputusan tidak valid.' });
        return;
      }
      const { keputusan, alasan_penolakan } = parsed.data;
      if (keputusan === 'DITOLAK' && (!alasan_penolakan || alasan_penolakan.trim().length < 10)) {
        res.status(400).json({ error: 'Penolakan izin wajib disertai alasan yang jelas (minimal 10 karakter).' });
        return;
      }
      const permit = getPermitById(id);
      if (!permit) {
        res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
        return;
      }
      if (permit.status !== 'MENUNGGU_PERSETUJUAN') {
        res.status(409).json({ error: 'Pengajuan izin ini sudah diputuskan sebelumnya.' });
        return;
      }
      const now = new Date();
      const nowIso = now.toISOString();
      const actor = req.user!;
      const studentRow = toPlain<{ user_id: number | null }>(
        db.prepare('SELECT user_id FROM students WHERE id = ?').get(permit.student_id),
      );

      if (keputusan === 'DISETUJUI') {
        const nomorSurat = generateNomorSurat(now);
        const kode = generateVerificationCode(now);
        const expiredAt = computeCodeExpiry(permit.tanggal_pulang);
        const upd = db
          .prepare(
            `UPDATE permissions
             SET status = 'SIAP_DIVERIFIKASI', keputusan = 'DISETUJUI',
                 disetujui_oleh = ?, disetujui_pada = ?,
                 nomor_surat = ?, kode_verifikasi = ?, kode_expired_at = ?, kode_terpakai = 0,
                 updated_at = ?
             WHERE id = ? AND status = 'MENUNGGU_PERSETUJUAN'`,
          )
          .run(actor.id, nowIso, nomorSurat, kode, expiredAt, nowIso, id);
        if (Number(upd.changes) === 0) {
          res.status(409).json({ error: 'Pengajuan izin sudah diproses.' });
          return;
        }
        createNotification({
          userId: permit.wali_id,
          judul: 'Izin disetujui & kode verifikasi terbit',
          pesan: `Izin ${permit.student_nama} telah disetujui Pimpinan. Nomor surat ${nomorSurat}. Tunjukkan kode ${kode} kepada Ustadzah Pengasuh saat penjemputan.`,
          tipe: 'DISETUJUI',
          targetType: 'permit',
          targetId: id,
        });
        if (studentRow?.user_id) {
          createNotification({
            userId: Number(studentRow.user_id),
            judul: 'Izin kepulangan disetujui',
            pesan: `Permohonan izin Anda (${formatDateId(permit.tanggal_pulang, true)} – ${formatDateId(permit.tanggal_rencana_kembali, true)}) telah disetujui Pimpinan Pondok.`,
            tipe: 'DISETUJUI',
            targetType: 'permit',
            targetId: id,
          });
        }
        notifyRole(
          'admin',
          'Izin baru siap diverifikasi',
          `Pimpinan menyetujui izin ${permit.student_nama} (${nomorSurat}). Menunggu kedatangan wali untuk verifikasi kode.`,
          'DISETUJUI',
          'permit',
          id,
        );
        logActivity(actor, 'SETUJUI_IZIN', `Menyetujui izin ${permit.student_nama}. Nomor surat ${nomorSurat} dan kode verifikasi terbit.`, 'permit', id);
      } else {
        const reason = alasan_penolakan!.trim();
        const upd = db
          .prepare(
            `UPDATE permissions
             SET status = 'DITOLAK', keputusan = 'DITOLAK',
                 alasan_penolakan = ?, disetujui_oleh = ?, disetujui_pada = ?, updated_at = ?
             WHERE id = ? AND status = 'MENUNGGU_PERSETUJUAN'`,
          )
          .run(reason, actor.id, nowIso, nowIso, id);
        if (Number(upd.changes) === 0) {
          res.status(409).json({ error: 'Pengajuan izin sudah diproses.' });
          return;
        }
        createNotification({
          userId: permit.wali_id,
          judul: 'Pengajuan izin ditolak',
          pesan: `Permohonan izin ${permit.student_nama} tidak disetujui. Alasan: ${reason}`,
          tipe: 'DITOLAK',
          targetType: 'permit',
          targetId: id,
        });
        if (studentRow?.user_id) {
          createNotification({
            userId: Number(studentRow.user_id),
            judul: 'Pengajuan izin ditolak',
            pesan: `Permohonan izin Anda pada ${formatDateId(permit.tanggal_pulang, true)} tidak dapat disetujui. Alasan: ${reason}`,
            tipe: 'DITOLAK',
            targetType: 'permit',
            targetId: id,
          });
        }
        logActivity(actor, 'TOLAK_IZIN', `Menolak izin ${permit.student_nama}. Alasan: ${reason}`, 'permit', id);
      }

      res.json({
        permit: getPermitById(id),
        message: keputusan === 'DISETUJUI' ? 'Izin disetujui. Nomor surat dan kode verifikasi berhasil diterbitkan.' : 'Pengajuan izin ditolak dan alasan telah dikirim ke wali.',
      });
    },
  );

  // Confirm single-use code verification (Admin only)
  router.post('/permissions/:id/confirm-verify', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const schema = z.object({
      kode: z.string().trim().min(4).max(32),
      identitas_cocok: z.literal(true, { message: 'Centang konfirmasi kecocokan identitas santri dan wali.' }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Konfirmasi verifikasi tidak lengkap.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    const normalized = parsed.data.kode.toUpperCase().replace(/\s+/g, '');
    if (!permit.kode_verifikasi || permit.kode_verifikasi.toUpperCase() !== normalized) {
      res.status(400).json({ error: 'Kode verifikasi tidak cocok dengan data izin ini.' });
      return;
    }
    if (permit.kode_terpakai) {
      res.status(409).json({ error: 'Kode verifikasi ini sudah digunakan sebelumnya.' });
      return;
    }
    if (permit.kode_kedaluwarsa) {
      res.status(400).json({ error: 'Masa berlaku kode verifikasi telah habis.' });
      return;
    }
    if (permit.status !== 'SIAP_DIVERIFIKASI') {
      res.status(409).json({ error: 'Status izin tidak dalam tahap siap diverifikasi.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const upd = db
      .prepare(
        `UPDATE permissions
         SET status = 'TERVERIFIKASI', kode_terpakai = 1, verifikasi_oleh = ?, verifikasi_pada = ?, updated_at = ?
         WHERE id = ? AND status = 'SIAP_DIVERIFIKASI' AND kode_terpakai = 0`,
      )
      .run(req.user!.id, nowIso, nowIso, id);
    if (Number(upd.changes) === 0) {
      res.status(409).json({ error: 'Kode sudah diverifikasi oleh petugas lain.' });
      return;
    }
    createNotification({
      userId: permit.wali_id,
      judul: 'Kode verifikasi berhasil divalidasi',
      pesan: `Kode ${permit.kode_verifikasi} untuk ${permit.student_nama} telah diverifikasi oleh ${req.user!.nama}. Surat izin siap dicetak dan ditandatangani.`,
      tipe: 'VERIFIKASI',
      targetType: 'permit',
      targetId: id,
    });
    logActivity(req.user!, 'VERIFIKASI_KODE', `Memverifikasi kode ${permit.kode_verifikasi} atas nama ${permit.student_nama} (kode ditandai terpakai).`, 'permit', id);
    res.json({ permit: getPermitById(id), message: 'Kode berhasil diverifikasi. Silakan cetak dan tandatangani surat izin.' });
  });

  // Record check-out (Admin only)
  router.post('/permissions/:id/checkout', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const schema = z.object({
      penjemput: z.string().trim().min(2, 'Nama penjemput wajib diisi.').max(120),
      catatan_keluar: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Input pencatatan keluar tidak valid.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (permit.status !== 'TERVERIFIKASI') {
      res.status(409).json({ error: 'Santri hanya dapat dicatat keluar setelah kode verifikasi divalidasi.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const upd = db
      .prepare(
        `UPDATE permissions
         SET status = 'SUDAH_KELUAR', waktu_keluar = ?, penjemput = ?, catatan_keluar = ?, dicatat_keluar_oleh = ?, updated_at = ?
         WHERE id = ? AND status = 'TERVERIFIKASI'`,
      )
      .run(nowIso, parsed.data.penjemput, parsed.data.catatan_keluar?.trim() || null, req.user!.id, nowIso, id);
    if (Number(upd.changes) === 0) {
      res.status(409).json({ error: 'Status keluar sudah tercatat.' });
      return;
    }
    createNotification({
      userId: permit.wali_id,
      judul: 'Santri tercatat keluar pondok',
      pesan: `${permit.student_nama} telah tercatat keluar bersama ${parsed.data.penjemput}. Batas wajib kembali: ${formatDateId(permit.tanggal_rencana_kembali, true)} pukul ${permit.batas_jam_kembali} WIB.`,
      tipe: 'KELUAR',
      targetType: 'permit',
      targetId: id,
    });
    logActivity(req.user!, 'CATAT_KELUAR', `Mencatat ${permit.student_nama} keluar pondok (penjemput: ${parsed.data.penjemput}).`, 'permit', id);
    res.json({ permit: getPermitById(id), message: 'Waktu keluar santri berhasil dicatat.' });
  });

  // Record check-in (Admin only)
  router.post('/permissions/:id/checkin', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const schema = z.object({
      surat_diperiksa: z.boolean().default(false),
      selesaikan_langsung: z.boolean().default(false),
      catatan_kembali: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input pencatatan kembali tidak valid.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (permit.status !== 'SUDAH_KELUAR') {
      res.status(409).json({ error: 'Pencatatan kembali hanya berlaku untuk santri yang sedang berstatus SUDAH KELUAR.' });
      return;
    }
    if (parsed.data.selesaikan_langsung && !parsed.data.surat_diperiksa) {
      res.status(400).json({ error: 'Periksa surat izin fisik terlebih dahulu sebelum menyelesaikan perizinan.' });
      return;
    }
    const now = new Date();
    const nowIso = now.toISOString();
    const late = isOverdueReturn(permit.tanggal_rencana_kembali, permit.batas_jam_kembali, now) ? 1 : 0;
    const nextStatus: PermitStatus = parsed.data.selesaikan_langsung ? 'SELESAI' : 'SUDAH_KEMBALI';

    const upd = db
      .prepare(
        `UPDATE permissions
         SET status = ?, waktu_kembali = ?, surat_diperiksa = ?, catatan_kembali = ?,
             dicatat_kembali_oleh = ?, terlambat = ?, selesai_pada = ?, updated_at = ?
         WHERE id = ? AND status = 'SUDAH_KELUAR'`,
      )
      .run(
        nextStatus,
        nowIso,
        parsed.data.surat_diperiksa ? 1 : 0,
        parsed.data.catatan_kembali?.trim() || null,
        req.user!.id,
        late,
        parsed.data.selesaikan_langsung ? nowIso : null,
        nowIso,
        id,
      );
    if (Number(upd.changes) === 0) {
      res.status(409).json({ error: 'Kepulangan santri sudah tercatat.' });
      return;
    }
    createNotification({
      userId: permit.wali_id,
      judul: nextStatus === 'SELESAI' ? 'Santri kembali & izin selesai' : 'Santri tercatat kembali ke pondok',
      pesan:
        nextStatus === 'SELESAI'
          ? `${permit.student_nama} telah kembali ke pondok, surat izin telah diperiksa, dan proses perizinan dinyatakan selesai.`
          : `${permit.student_nama} telah tercatat kembali ke pondok dan menunggu penyelesaian pemeriksaan surat izin.`,
      tipe: 'KEMBALI',
      targetType: 'permit',
      targetId: id,
    });
    logActivity(
      req.user!,
      nextStatus === 'SELESAI' ? 'CATAT_KEMBALI_SELESAI' : 'CATAT_KEMBALI',
      `Mencatat kepulangan ${permit.student_nama}${late ? ' (terlambat)' : ''}${nextStatus === 'SELESAI' ? ' dan menyelesaikan izin' : ''}.`,
      'permit',
      id,
    );
    res.json({
      permit: getPermitById(id),
      message: nextStatus === 'SELESAI' ? 'Kepulangan dicatat dan perizinan diselesaikan.' : 'Kepulangan santri berhasil dicatat.',
    });
  });

  // Finalize SUDAH_KEMBALI -> SELESAI (Admin only)
  router.post('/permissions/:id/complete', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID perizinan tidak valid.' });
      return;
    }
    const schema = z.object({
      surat_diperiksa: z.literal(true, { message: 'Konfirmasi bahwa surat izin telah diperiksa.' }),
      catatan_kembali: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Konfirmasi tidak lengkap.' });
      return;
    }
    const permit = getPermitById(id);
    if (!permit) {
      res.status(404).json({ error: 'Data perizinan tidak ditemukan.' });
      return;
    }
    if (permit.status !== 'SUDAH_KEMBALI') {
      res.status(409).json({ error: 'Hanya izin berstatus SUDAH KEMBALI yang dapat diselesaikan.' });
      return;
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE permissions SET status = 'SELESAI', surat_diperiksa = 1, catatan_kembali = COALESCE(?, catatan_kembali), selesai_pada = ?, updated_at = ?
       WHERE id = ? AND status = 'SUDAH_KEMBALI'`,
    ).run(parsed.data.catatan_kembali?.trim() || null, nowIso, nowIso, id);
    createNotification({
      userId: permit.wali_id,
      judul: 'Perizinan selesai',
      pesan: `Pemeriksaan surat izin ${permit.student_nama} telah tuntas. Status perizinan kini SELESAI.`,
      tipe: 'SELESAI',
      targetType: 'permit',
      targetId: id,
    });
    logActivity(req.user!, 'SELESAI_IZIN', `Menyelesaikan perizinan ${permit.student_nama} setelah memeriksa surat izin.`, 'permit', id);
    res.json({ permit: getPermitById(id), message: 'Perizinan berhasil dinyatakan selesai.' });
  });

  // Explicitly protect history from deletion
  router.delete('/permissions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    logActivity(req.user!, 'UPAYA_HAPUS_RIWAYAT', `Upaya penghapusan riwayat izin #${req.params.id} ditolak oleh sistem.`, 'permit', parseIntId(req.params.id));
    res.status(403).json({ error: 'Riwayat perizinan bersifat permanen dan tidak boleh dihapus demi akuntabilitas administrasi pondok.' });
  });

  // ---- ATTACHMENTS (Authenticated + RBAC + Path Confinement) ----
  router.get('/attachments/:filename', requireAuth, (req: AuthenticatedRequest, res) => {
    const filename = req.params.filename;
    if (!filename || !/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(filename)) {
      res.status(400).json({ error: 'Nama berkas tidak valid.' });
      return;
    }
    const permitRow = toPlain(db.prepare(`${PERMIT_SELECT_SQL} WHERE p.lampiran_file = ?`).get(filename));
    const permit = mapPermitRow(permitRow);
    if (!permit) {
      res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
      return;
    }
    if (!canUserAccessPermit(req.user!, permit)) {
      res.status(403).json({ error: 'Anda tidak berhak mengakses lampiran ini.' });
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Berkas lampiran tidak ditemukan di server.' });
      return;
    }
    const safeDownloadName = (permit.lampiran_nama ?? filename).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', permit.lampiran_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // ---- CALENDARS ----
  router.get('/calendars', requireAuth, (req: AuthenticatedRequest, res) => {
    const includeDrafts = req.user!.role === 'pimpinan' || req.user!.role === 'admin';
    res.json({ calendars: listCalendars(includeDrafts) });
  });

  router.post('/calendars', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      judul: z.string().trim().min(4, 'Judul jadwal minimal 4 karakter.').max(140),
      jenis: z.enum(['Libur Semester', 'Libur Tahunan', 'Libur Hari Raya']),
      tanggal_mulai_pulang: z.string().regex(DATE_REGEX),
      tanggal_batas_pulang: z.string().regex(DATE_REGEX),
      tanggal_wajib_kembali: z.string().regex(DATE_REGEX),
      keterangan: z.string().trim().max(1000).optional().nullable(),
      nomor_rapat: z.string().trim().max(80).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data kalender tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (d.tanggal_batas_pulang < d.tanggal_mulai_pulang) {
      res.status(400).json({ error: 'Batas pulang tidak boleh lebih awal dari tanggal mulai pulang.' });
      return;
    }
    if (d.tanggal_wajib_kembali <= d.tanggal_mulai_pulang) {
      res.status(400).json({ error: 'Tanggal wajib kembali harus setelah tanggal mulai pulang.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO calendars (
          judul, jenis, tanggal_mulai_pulang, tanggal_batas_pulang, tanggal_wajib_kembali,
          keterangan, nomor_rapat, status, perlu_pengesahan, dibuat_oleh, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DIRENCANAKAN', 1, ?, ?, ?)`,
      )
      .run(
        d.judul,
        d.jenis,
        d.tanggal_mulai_pulang,
        d.tanggal_batas_pulang,
        d.tanggal_wajib_kembali,
        d.keterangan?.trim() || null,
        d.nomor_rapat?.trim() || null,
        req.user!.id,
        nowIso,
        nowIso,
      );
    const id = Number(info.lastInsertRowid);
    notifyRole(
      'pimpinan',
      'Kalender kepulangan menunggu pengesahan',
      `${req.user!.nama} menambahkan rancangan "${d.judul}" (${formatDateId(d.tanggal_mulai_pulang, true)} – ${formatDateId(d.tanggal_wajib_kembali, true)}).`,
      'KALENDER',
      'calendar',
      id,
    );
    logActivity(req.user!, 'TAMBAH_KALENDER', `Menambahkan rancangan kalender "${d.judul}".`, 'calendar', id);
    res.status(201).json({ id, calendars: listCalendars(true), message: 'Rancangan kalender berhasil disimpan dan diajukan ke Pimpinan.' });
  });

  router.put('/calendars/:id', requireAuth, requireRole(['admin', 'pimpinan']), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID kalender tidak valid.' });
      return;
    }
    const existing = toPlain(db.prepare('SELECT * FROM calendars WHERE id = ?').get(id));
    if (!existing) {
      res.status(404).json({ error: 'Jadwal kalender tidak ditemukan.' });
      return;
    }
    const schema = z.object({
      judul: z.string().trim().min(4).max(140),
      jenis: z.enum(['Libur Semester', 'Libur Tahunan', 'Libur Hari Raya']),
      tanggal_mulai_pulang: z.string().regex(DATE_REGEX),
      tanggal_batas_pulang: z.string().regex(DATE_REGEX),
      tanggal_wajib_kembali: z.string().regex(DATE_REGEX),
      keterangan: z.string().trim().max(1000).optional().nullable(),
      nomor_rapat: z.string().trim().max(80).optional().nullable(),
      alasan_perubahan: z.string().trim().max(600).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Data kalender tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (d.tanggal_batas_pulang < d.tanggal_mulai_pulang || d.tanggal_wajib_kembali <= d.tanggal_mulai_pulang) {
      res.status(400).json({ error: 'Urutan tanggal mulai, batas pulang, dan wajib kembali tidak valid.' });
      return;
    }

    const oldStatus = String(existing.status);
    const datesChanged =
      String(existing.tanggal_mulai_pulang) !== d.tanggal_mulai_pulang ||
      String(existing.tanggal_batas_pulang) !== d.tanggal_batas_pulang ||
      String(existing.tanggal_wajib_kembali) !== d.tanggal_wajib_kembali;

    const nowIso = new Date().toISOString();
    const actor = req.user!;

    if (oldStatus !== 'DIRENCANAKAN' && datesChanged) {
      if (!d.alasan_perubahan || d.alasan_perubahan.trim().length < 8) {
        res.status(400).json({ error: 'Perubahan tanggal pada kalender yang sudah ditetapkan wajib disertai alasan (minimal 8 karakter).' });
        return;
      }
      const isPimpinan = actor.role === 'pimpinan';
      db.prepare(
        `INSERT INTO calendar_changes (
          calendar_id, mulai_lama, batas_lama, kembali_lama,
          mulai_baru, batas_baru, kembali_baru, alasan,
          diubah_oleh, waktu_perubahan, pengesah_id, disahkan_pada, status_pengesahan
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        String(existing.tanggal_mulai_pulang),
        String(existing.tanggal_batas_pulang),
        String(existing.tanggal_wajib_kembali),
        d.tanggal_mulai_pulang,
        d.tanggal_batas_pulang,
        d.tanggal_wajib_kembali,
        d.alasan_perubahan.trim(),
        actor.id,
        nowIso,
        isPimpinan ? actor.id : null,
        isPimpinan ? nowIso : null,
        isPimpinan ? 'DISAHKAN' : 'MENUNGGU',
      );

      db.prepare(
        `UPDATE calendars
         SET judul = ?, jenis = ?, tanggal_mulai_pulang = ?, tanggal_batas_pulang = ?, tanggal_wajib_kembali = ?,
             keterangan = ?, nomor_rapat = ?, status = 'MENGALAMI_PERUBAHAN', perlu_pengesahan = ?,
             disahkan_oleh = CASE WHEN ? = 1 THEN ? ELSE disahkan_oleh END,
             disahkan_pada = CASE WHEN ? = 1 THEN ? ELSE disahkan_pada END,
             updated_at = ?
         WHERE id = ?`,
      ).run(
        d.judul,
        d.jenis,
        d.tanggal_mulai_pulang,
        d.tanggal_batas_pulang,
        d.tanggal_wajib_kembali,
        d.keterangan?.trim() || null,
        d.nomor_rapat?.trim() || null,
        isPimpinan ? 0 : 1,
        isPimpinan ? 1 : 0,
        actor.id,
        isPimpinan ? 1 : 0,
        nowIso,
        nowIso,
        id,
      );

      const summaryMsg = `"${d.judul}" diubah: pulang ${formatDateId(d.tanggal_mulai_pulang, true)}, wajib kembali ${formatDateId(d.tanggal_wajib_kembali, true)}. Alasan: ${d.alasan_perubahan.trim()}`;
      if (isPimpinan) {
        notifyRole('wali', 'Perubahan kalender kepulangan', summaryMsg, 'PERUBAHAN_KALENDER', 'calendar', id);
        notifyRole('santri', 'Perubahan kalender kepulangan', summaryMsg, 'PERUBAHAN_KALENDER', 'calendar', id);
        logActivity(actor, 'UBAH_SAHKAN_KALENDER', `Mengubah & mengesahkan ${summaryMsg}`, 'calendar', id);
        res.json({ calendars: listCalendars(true), message: 'Perubahan kalender disahkan dan notifikasi dikirim ke seluruh wali dan santri.' });
      } else {
        notifyRole('pimpinan', 'Perubahan kalender menunggu pengesahan', `${actor.nama} mengajukan perubahan pada ${summaryMsg}`, 'PERUBAHAN_KALENDER', 'calendar', id);
        // Also keep wali/santri notified of the ratified change once Pimpinan confirms
        logActivity(actor, 'UBAH_KALENDER', `Mengajukan perubahan ${summaryMsg}`, 'calendar', id);
        res.json({ calendars: listCalendars(true), message: 'Perubahan kalender dicatat dan menunggu pengesahan Pimpinan Pondok.' });
      }
      return;
    }

    db.prepare(
      `UPDATE calendars
       SET judul = ?, jenis = ?, tanggal_mulai_pulang = ?, tanggal_batas_pulang = ?, tanggal_wajib_kembali = ?,
           keterangan = ?, nomor_rapat = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      d.judul,
      d.jenis,
      d.tanggal_mulai_pulang,
      d.tanggal_batas_pulang,
      d.tanggal_wajib_kembali,
      d.keterangan?.trim() || null,
      d.nomor_rapat?.trim() || null,
      nowIso,
      id,
    );
    logActivity(actor, 'UBAH_KALENDER', `Memperbarui detail kalender "${d.judul}".`, 'calendar', id);
    res.json({ calendars: listCalendars(true), message: 'Jadwal kalender berhasil diperbarui.' });
  });

  router.post('/calendars/:id/ratify', requireAuth, requireRole(['pimpinan'], 'Hanya Pimpinan Pondok yang dapat mengesahkan kalender kepulangan.'), (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID kalender tidak valid.' });
      return;
    }
    const existing = toPlain(db.prepare('SELECT * FROM calendars WHERE id = ?').get(id));
    if (!existing) {
      res.status(404).json({ error: 'Jadwal kalender tidak ditemukan.' });
      return;
    }
    const oldStatus = String(existing.status);
    const needs = Number(existing.perlu_pengesahan) === 1 || oldStatus === 'DIRENCANAKAN';
    if (!needs) {
      res.status(409).json({ error: 'Jadwal kalender ini sudah disahkan.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const actor = req.user!;
    const newStatus = oldStatus === 'MENGALAMI_PERUBAHAN' ? 'MENGALAMI_PERUBAHAN' : 'DITETAPKAN';

    db.prepare(
      `UPDATE calendars SET status = ?, perlu_pengesahan = 0, disahkan_oleh = ?, disahkan_pada = ?, updated_at = ? WHERE id = ?`,
    ).run(newStatus, actor.id, nowIso, nowIso, id);

    db.prepare(
      `UPDATE calendar_changes SET status_pengesahan = 'DISAHKAN', pengesah_id = ?, disahkan_pada = ? WHERE calendar_id = ? AND status_pengesahan = 'MENUNGGU'`,
    ).run(actor.id, nowIso, id);

    const title = newStatus === 'MENGALAMI_PERUBAHAN' ? 'Perubahan kalender kepulangan disahkan' : 'Kalender kepulangan resmi ditetapkan';
    const msg = `${String(existing.judul)}: mulai pulang ${formatDateId(String(existing.tanggal_mulai_pulang), true)}, batas pulang ${formatDateId(String(existing.tanggal_batas_pulang), true)}, wajib kembali ${formatDateId(String(existing.tanggal_wajib_kembali), true)}. Libur resmi tidak perlu diajukan sebagai izin.`;
    notifyRole('wali', title, msg, newStatus === 'MENGALAMI_PERUBAHAN' ? 'PERUBAHAN_KALENDER' : 'KALENDER', 'calendar', id);
    notifyRole('santri', title, msg, newStatus === 'MENGALAMI_PERUBAHAN' ? 'PERUBAHAN_KALENDER' : 'KALENDER', 'calendar', id);
    notifyRole('admin', title, `${actor.nama} mengesahkan "${String(existing.judul)}".`, 'KALENDER', 'calendar', id);

    logActivity(actor, 'SAHKAN_KALENDER', `Mengesahkan "${String(existing.judul)}" (${newStatus}) dan mengirim notifikasi ke seluruh wali dan santri.`, 'calendar', id);
    res.json({ calendars: listCalendars(true), message: 'Kalender berhasil disahkan dan diumumkan ke seluruh wali serta santri.' });
  });

  // ---- REPORTS & ACTIVITY LOGS (Pimpinan) ----
  function queryReport(query: Request['query']): { data: ReportData; filterLabel: string } {
    const clauses: string[] = [];
    const params: unknown[] = [];
    const labels: string[] = [];

    const from = typeof query.from === 'string' && DATE_REGEX.test(query.from) ? query.from : '';
    const to = typeof query.to === 'string' && DATE_REGEX.test(query.to) ? query.to : '';
    const status = typeof query.status === 'string' ? query.status.trim() : '';
    const kategori = typeof query.kategori === 'string' ? query.kategori.trim() : '';
    const asrama = typeof query.asrama === 'string' ? query.asrama.trim() : '';

    if (from) {
      clauses.push('p.tanggal_pulang >= ?');
      params.push(from);
      labels.push(`Dari ${formatDateId(from, true)}`);
    }
    if (to) {
      clauses.push('p.tanggal_pulang <= ?');
      params.push(to);
      labels.push(`Sampai ${formatDateId(to, true)}`);
    }
    if (status && status !== 'ALL') {
      clauses.push('p.status = ?');
      params.push(status);
      labels.push(`Status ${status.replace(/_/g, ' ')}`);
    }
    if (kategori && kategori !== 'ALL') {
      clauses.push('p.kategori_alasan = ?');
      params.push(kategori);
      labels.push(`Alasan ${kategori}`);
    }
    if (asrama && asrama !== 'ALL') {
      clauses.push('s.asrama = ?');
      params.push(asrama);
      labels.push(asrama);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = toPlainList(
      db.prepare(`${PERMIT_SELECT_SQL} ${where} ORDER BY p.created_at DESC`).all(...params),
    )
      .map(mapPermitRow)
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const summary = computeSummary(rows);

    const reasonMap = new Map<string, number>();
    const asramaMap = new Map<string, { jumlah: number; selesai: number; ditolak: number }>();
    const monthMap = new Map<string, { total: number; disetujui: number; ditolak: number }>();

    for (const r of rows) {
      reasonMap.set(r.kategori_alasan, (reasonMap.get(r.kategori_alasan) ?? 0) + 1);
      const a = asramaMap.get(r.student_asrama) ?? { jumlah: 0, selesai: 0, ditolak: 0 };
      a.jumlah += 1;
      if (r.status === 'SELESAI') a.selesai += 1;
      if (r.keputusan === 'DITOLAK') a.ditolak += 1;
      asramaMap.set(r.student_asrama, a);

      const ym = r.tanggal_pulang.slice(0, 7);
      const m = monthMap.get(ym) ?? { total: 0, disetujui: 0, ditolak: 0 };
      m.total += 1;
      if (r.keputusan === 'DISETUJUI') m.disetujui += 1;
      if (r.keputusan === 'DITOLAK') m.ditolak += 1;
      monthMap.set(ym, m);
    }

    const by_reason = Array.from(reasonMap.entries())
      .map(([k, jumlah]) => ({ kategori: k, jumlah }))
      .sort((a, b) => b.jumlah - a.jumlah);
    const by_asrama = Array.from(asramaMap.entries())
      .map(([a, stats]) => ({ asrama: a, ...stats }))
      .sort((a, b) => b.jumlah - a.jumlah);
    const by_month = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bulan, stats]) => ({ bulan, label: monthLabelId(bulan), ...stats }));

    return {
      data: { summary, by_reason, by_asrama, by_month, rows },
      filterLabel: labels.length > 0 ? labels.join(', ') : 'Semua Periode',
    };
  }

  router.get('/reports', requireAuth, requireRole(['pimpinan']), (req, res) => {
    refreshReturnReminders();
    const { data } = queryReport(req.query);
    res.json(data);
  });

  router.get('/reports/csv', requireAuth, requireRole(['pimpinan']), (req: AuthenticatedRequest, res) => {
    const { data } = queryReport(req.query);
    const headers = [
      'Nomor Surat',
      'Nama Santri',
      'NIS',
      'Asrama',
      'Kamar',
      'Nama Wali',
      'Kategori Alasan',
      'Keterangan',
      'Tanggal Pengajuan',
      'Tanggal Pulang',
      'Wajib Kembali',
      'Keputusan',
      'Alasan Penolakan',
      'Disetujui Oleh',
      'Kode Verifikasi',
      'Status Verifikasi',
      'Waktu Keluar',
      'Waktu Kembali',
      'Terlambat',
      'Status Akhir',
    ];
    const lines = [headers.map(csvCell).join(',')];
    for (const r of data.rows) {
      lines.push(
        [
          r.nomor_surat ?? '-',
          r.student_nama,
          r.student_nis,
          r.student_asrama,
          r.student_kamar,
          r.wali_nama,
          r.kategori_alasan === 'Lainnya' && r.alasan_lainnya ? `Lainnya: ${r.alasan_lainnya}` : r.kategori_alasan,
          r.keterangan ?? '',
          r.created_at,
          r.tanggal_pulang,
          r.tanggal_rencana_kembali,
          r.keputusan,
          r.alasan_penolakan ?? '',
          r.pimpinan_nama ?? '-',
          r.kode_verifikasi ?? '-',
          r.kode_terpakai ? 'Terverifikasi' : r.keputusan === 'DISETUJUI' ? 'Belum Diverifikasi' : '-',
          r.waktu_keluar ?? '-',
          r.waktu_kembali ?? '-',
          r.terlambat ? 'Ya' : 'Tidak',
          r.status,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    logActivity(req.user!, 'UNDUH_LAPORAN_CSV', `Mengunduh laporan CSV (${data.rows.length} baris).`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Laporan_Perizinan_IZINTRI.csv"');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  });

  router.get('/reports/pdf', requireAuth, requireRole(['pimpinan']), async (req: AuthenticatedRequest, res) => {
    const { data, filterLabel } = queryReport(req.query);
    try {
      const pdfBytes = await buildReportPdf(data, filterLabel, req.user!.nama);
      logActivity(req.user!, 'UNDUH_LAPORAN_PDF', `Mengunduh laporan PDF (${data.rows.length} baris).`);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="Laporan_Perizinan_IZINTRI.pdf"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(pdfBytes));
    } catch {
      res.status(500).json({ error: 'Gagal membuat laporan PDF.' });
    }
  });

  router.get('/activity-logs', requireAuth, requireRole(['pimpinan', 'admin']), (req, res) => {
    const limit = Math.min(200, Math.max(20, Number(req.query.limit) || 100));
    const rows = toPlainList(
      db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?').all(limit),
    );
    res.json({ logs: rows });
  });

  // ---- NOTIFICATIONS ----
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    refreshReturnReminders();
    const rows = toPlainList(
      db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80').all(req.user!.id),
    ).map((r) => ({
      id: Number(r.id),
      user_id: Number(r.user_id),
      judul: String(r.judul),
      pesan: String(r.pesan),
      tipe: String(r.tipe),
      target_type: r.target_type ? (String(r.target_type) as 'permit' | 'calendar') : null,
      target_id: r.target_id ? Number(r.target_id) : null,
      dibaca: Number(r.dibaca) === 1,
      created_at: String(r.created_at),
    }));
    res.json({
      notifications: rows,
      unread_count: rows.filter((n) => !n.dibaca).length,
    });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = parseIntId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'ID notifikasi tidak valid.' });
      return;
    }
    db.prepare('UPDATE notifications SET dibaca = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('UPDATE notifications SET dibaca = 1 WHERE user_id = ? AND dibaca = 0').run(req.user!.id);
    res.json({ ok: true });
  });

  return router;
}
