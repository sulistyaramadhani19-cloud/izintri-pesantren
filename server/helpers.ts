import crypto from 'node:crypto';
import type {
  AuthUser,
  CalendarChangeRecord,
  CalendarRecord,
  PermitRecord,
  PermitStatus,
  PermitSummaryStats,
  StudentRecord,
} from '../shared/types.ts';
import { db, toPlain, toPlainList } from './db.ts';

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatDateId(dateStr: string | null | undefined, short = false): string {
  if (!dateStr) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    return `${day} ${(short ? MONTHS_SHORT_ID : MONTHS_ID)[month] ?? ''} ${year}`;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${d.getDate()} ${(short ? MONTHS_SHORT_ID : MONTHS_ID)[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeWib(isoStr: string | null | undefined): string {
  if (!isoStr) return '-';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const day = wib.getUTCDate();
  const month = MONTHS_SHORT_ID[wib.getUTCMonth()];
  const year = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hh}:${mm} WIB`;
}

export function monthLabelId(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${MONTHS_SHORT_ID[idx] ?? m} ${y}`;
}

export function generateNomorSurat(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const roman = ROMAN_MONTHS[month];
  const row = toPlain<{ cnt: number }>(
    db.prepare(`SELECT COUNT(*) AS cnt FROM permissions WHERE nomor_surat IS NOT NULL AND substr(disetujui_pada, 1, 4) = ?`).get(String(year)),
  );
  let seq = Number(row?.cnt ?? 0) + 1;
  while (true) {
    const candidate = `${String(seq).padStart(3, '0')}/IZN/PP-AM/${roman}/${year}`;
    const exists = db.prepare('SELECT id FROM permissions WHERE nomor_surat = ?').get(candidate);
    if (!exists) return candidate;
    seq += 1;
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateVerificationCode(date = new Date()): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  while (true) {
    const bytes = crypto.randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i += 1) {
      suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    const candidate = `IZN-${yy}${mm}-${suffix}`;
    const exists = db.prepare('SELECT id FROM permissions WHERE kode_verifikasi = ?').get(candidate);
    if (!exists) return candidate;
  }
}

export function computeCodeExpiry(tanggalPulang: string): string {
  // Valid until end of 2 days after planned departure date (23:59 WIB) or at least 72 hours from now
  const minExpiry = Date.now() + 72 * 60 * 60 * 1000;
  const parsed = new Date(`${tanggalPulang}T16:59:00.000Z`); // 23:59 WIB
  const departPlus2 = Number.isNaN(parsed.getTime()) ? minExpiry : parsed.getTime() + 48 * 60 * 60 * 1000;
  return new Date(Math.max(minExpiry, departPlus2)).toISOString();
}

export function isOverdueReturn(tanggalKembali: string, batasJam = '17:00', reference = new Date()): boolean {
  const [hh, mm] = batasJam.split(':').map((n) => Number(n));
  const [y, m, d] = tanggalKembali.split('-').map((n) => Number(n));
  if (!y || !m || !d) return false;
  // Convert WIB to UTC (-7h)
  const deadlineUtc = Date.UTC(y, m - 1, d, (hh || 17) - 7, mm || 0, 0);
  return reference.getTime() > deadlineUtc;
}

export function logActivity(
  actor: Pick<AuthUser, 'id' | 'nama' | 'role'> | null,
  aksi: string,
  ringkasan: string,
  targetType?: string | null,
  targetId?: number | null,
): void {
  db.prepare(
    `INSERT INTO activity_logs (user_id, user_nama, user_role, aksi, target_type, target_id, ringkasan, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    actor?.id ?? null,
    actor?.nama ?? 'Sistem',
    actor?.role ?? 'sistem',
    aksi,
    targetType ?? null,
    targetId ?? null,
    ringkasan,
    new Date().toISOString(),
  );
}

export function createNotification(input: {
  userId: number;
  judul: string;
  pesan: string;
  tipe: string;
  targetType?: 'permit' | 'calendar' | null;
  targetId?: number | null;
  refKey?: string | null;
}): void {
  if (input.refKey) {
    const exists = db.prepare('SELECT id FROM notifications WHERE ref_key = ?').get(input.refKey);
    if (exists) return;
  }
  db.prepare(
    `INSERT INTO notifications (user_id, judul, pesan, tipe, target_type, target_id, ref_key, dibaca, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    input.userId,
    input.judul,
    input.pesan,
    input.tipe,
    input.targetType ?? null,
    input.targetId ?? null,
    input.refKey ?? null,
    new Date().toISOString(),
  );
}

export function notifyRole(
  role: string,
  judul: string,
  pesan: string,
  tipe: string,
  targetType?: 'permit' | 'calendar' | null,
  targetId?: number | null,
  refPrefix?: string | null,
): void {
  const users = toPlainList<{ id: number }>(
    db.prepare('SELECT id FROM users WHERE role = ? AND aktif = 1').all(role),
  );
  for (const u of users) {
    createNotification({
      userId: Number(u.id),
      judul,
      pesan,
      tipe,
      targetType,
      targetId,
      refKey: refPrefix ? `${refPrefix}-u${u.id}` : null,
    });
  }
}

export function refreshReturnReminders(): void {
  const activeOut = toPlainList<{
    id: number;
    student_id: number;
    wali_id: number;
    tanggal_rencana_kembali: string;
    batas_jam_kembali: string;
    student_nama: string;
    santri_user_id: number | null;
    terlambat: number;
  }>(
    db
      .prepare(
        `SELECT p.id, p.student_id, p.wali_id, p.tanggal_rencana_kembali, p.batas_jam_kembali, p.terlambat,
                s.nama AS student_nama, s.user_id AS santri_user_id
         FROM permissions p
         JOIN students s ON s.id = p.student_id
         WHERE p.status = 'SUDAH_KELUAR'`,
      )
      .all(),
  );

  const now = new Date();
  const todayWib = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

  for (const item of activeOut) {
    const overdue = isOverdueReturn(item.tanggal_rencana_kembali, item.batas_jam_kembali, now);
    if (overdue && Number(item.terlambat) === 0) {
      db.prepare('UPDATE permissions SET terlambat = 1 WHERE id = ?').run(item.id);
    }
    const isDueToday = item.tanggal_rencana_kembali === todayWib;
    if (overdue) {
      const ref = `rem-overdue-${item.id}-${todayWib}`;
      const msg = `${item.student_nama} telah melewati batas wajib kembali (${formatDateId(item.tanggal_rencana_kembali, true)} pukul ${item.batas_jam_kembali} WIB). Mohon segera konfirmasi ke pengasuhan.`;
      createNotification({
        userId: Number(item.wali_id),
        judul: 'Pengingat: batas wajib kembali terlewati',
        pesan: msg,
        tipe: 'PENGINGAT_KEMBALI',
        targetType: 'permit',
        targetId: Number(item.id),
        refKey: `${ref}-w`,
      });
      if (item.santri_user_id) {
        createNotification({
          userId: Number(item.santri_user_id),
          judul: 'Batas wajib kembali terlewati',
          pesan: msg,
          tipe: 'PENGINGAT_KEMBALI',
          targetType: 'permit',
          targetId: Number(item.id),
          refKey: `${ref}-s`,
        });
      }
      notifyRole('admin', 'Santri melewati batas kembali', msg, 'PENGINGAT_KEMBALI', 'permit', Number(item.id), `${ref}-a`);
    } else if (isDueToday) {
      const ref = `rem-today-${item.id}-${todayWib}`;
      const msg = `Batas wajib kembali ${item.student_nama} adalah hari ini, ${formatDateId(item.tanggal_rencana_kembali, true)} pukul ${item.batas_jam_kembali} WIB.`;
      createNotification({
        userId: Number(item.wali_id),
        judul: 'Pengingat wajib kembali hari ini',
        pesan: msg,
        tipe: 'PENGINGAT_KEMBALI',
        targetType: 'permit',
        targetId: Number(item.id),
        refKey: `${ref}-w`,
      });
      if (item.santri_user_id) {
        createNotification({
          userId: Number(item.santri_user_id),
          judul: 'Pengingat wajib kembali hari ini',
          pesan: msg,
          tipe: 'PENGINGAT_KEMBALI',
          targetType: 'permit',
          targetId: Number(item.id),
          refKey: `${ref}-s`,
        });
      }
    }
  }
}

export const PERMIT_SELECT_SQL = `
  SELECT p.*,
         s.nis AS student_nis,
         s.nama AS student_nama,
         s.kamar AS student_kamar,
         s.asrama AS student_asrama,
         s.kota_asal AS student_kota_asal,
         s.hubungan_wali AS hubungan_wali,
         w.nama AS wali_nama,
         w.no_hp AS wali_hp,
         w.alamat AS wali_alamat,
         up.nama AS pimpinan_nama,
         uv.nama AS verifikator_nama,
         uko.nama AS pencatat_keluar_nama,
         uki.nama AS pencatat_kembali_nama
  FROM permissions p
  JOIN students s ON s.id = p.student_id
  JOIN users w ON w.id = p.wali_id
  LEFT JOIN users up ON up.id = p.disetujui_oleh
  LEFT JOIN users uv ON uv.id = p.verifikasi_oleh
  LEFT JOIN users uko ON uko.id = p.dicatat_keluar_oleh
  LEFT JOIN users uki ON uki.id = p.dicatat_kembali_oleh
`;

export function mapPermitRow(row: Record<string, unknown> | null): PermitRecord | null {
  if (!row) return null;
  const expiredAt = row.kode_expired_at ? String(row.kode_expired_at) : null;
  const isExpired = expiredAt ? new Date(expiredAt).getTime() < Date.now() : false;
  return {
    id: Number(row.id),
    student_id: Number(row.student_id),
    wali_id: Number(row.wali_id),
    kategori_alasan: String(row.kategori_alasan) as PermitRecord['kategori_alasan'],
    alasan_lainnya: row.alasan_lainnya ? String(row.alasan_lainnya) : null,
    tanggal_pulang: String(row.tanggal_pulang),
    tanggal_rencana_kembali: String(row.tanggal_rencana_kembali),
    batas_jam_kembali: String(row.batas_jam_kembali || '17:00'),
    keterangan: row.keterangan ? String(row.keterangan) : null,
    lampiran_nama: row.lampiran_nama ? String(row.lampiran_nama) : null,
    lampiran_file: row.lampiran_file ? String(row.lampiran_file) : null,
    lampiran_mime: row.lampiran_mime ? String(row.lampiran_mime) : null,
    status: String(row.status) as PermitStatus,
    keputusan: String(row.keputusan) as PermitRecord['keputusan'],
    alasan_penolakan: row.alasan_penolakan ? String(row.alasan_penolakan) : null,
    disetujui_oleh: row.disetujui_oleh ? Number(row.disetujui_oleh) : null,
    disetujui_pada: row.disetujui_pada ? String(row.disetujui_pada) : null,
    nomor_surat: row.nomor_surat ? String(row.nomor_surat) : null,
    kode_verifikasi: row.kode_verifikasi ? String(row.kode_verifikasi) : null,
    kode_expired_at: expiredAt,
    kode_terpakai: Number(row.kode_terpakai) === 1,
    verifikasi_oleh: row.verifikasi_oleh ? Number(row.verifikasi_oleh) : null,
    verifikasi_pada: row.verifikasi_pada ? String(row.verifikasi_pada) : null,
    dicetak_oleh: row.dicetak_oleh ? Number(row.dicetak_oleh) : null,
    dicetak_pada: row.dicetak_pada ? String(row.dicetak_pada) : null,
    waktu_keluar: row.waktu_keluar ? String(row.waktu_keluar) : null,
    penjemput: row.penjemput ? String(row.penjemput) : null,
    catatan_keluar: row.catatan_keluar ? String(row.catatan_keluar) : null,
    dicatat_keluar_oleh: row.dicatat_keluar_oleh ? Number(row.dicatat_keluar_oleh) : null,
    waktu_kembali: row.waktu_kembali ? String(row.waktu_kembali) : null,
    surat_diperiksa: Number(row.surat_diperiksa) === 1,
    catatan_kembali: row.catatan_kembali ? String(row.catatan_kembali) : null,
    dicatat_kembali_oleh: row.dicatat_kembali_oleh ? Number(row.dicatat_kembali_oleh) : null,
    selesai_pada: row.selesai_pada ? String(row.selesai_pada) : null,
    terlambat:
      Number(row.terlambat) === 1 ||
      (String(row.status) === 'SUDAH_KELUAR' &&
        isOverdueReturn(String(row.tanggal_rencana_kembali), String(row.batas_jam_kembali || '17:00'))),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    student_nis: String(row.student_nis),
    student_nama: String(row.student_nama),
    student_kamar: String(row.student_kamar),
    student_asrama: String(row.student_asrama),
    student_kota_asal: row.student_kota_asal ? String(row.student_kota_asal) : null,
    hubungan_wali: row.hubungan_wali ? String(row.hubungan_wali) : null,
    wali_nama: String(row.wali_nama),
    wali_hp: row.wali_hp ? String(row.wali_hp) : null,
    wali_alamat: row.wali_alamat ? String(row.wali_alamat) : null,
    pimpinan_nama: row.pimpinan_nama ? String(row.pimpinan_nama) : null,
    verifikator_nama: row.verifikator_nama ? String(row.verifikator_nama) : null,
    pencatat_keluar_nama: row.pencatat_keluar_nama ? String(row.pencatat_keluar_nama) : null,
    pencatat_kembali_nama: row.pencatat_kembali_nama ? String(row.pencatat_kembali_nama) : null,
    kode_kedaluwarsa: isExpired,
  };
}

export function getPermitById(id: number): PermitRecord | null {
  const row = toPlain(db.prepare(`${PERMIT_SELECT_SQL} WHERE p.id = ?`).get(id));
  return mapPermitRow(row);
}

export function canUserAccessPermit(user: AuthUser, permit: PermitRecord): boolean {
  if (user.role === 'pimpinan' || user.role === 'admin') return true;
  if (user.role === 'wali') return permit.wali_id === user.id;
  if (user.role === 'santri') {
    const st = toPlain<{ id: number }>(
      db.prepare('SELECT id FROM students WHERE user_id = ?').get(user.id),
    );
    return Boolean(st && Number(st.id) === permit.student_id);
  }
  return false;
}

export function computeSummary(permits: PermitRecord[]): PermitSummaryStats {
  const s: PermitSummaryStats = {
    total: permits.length,
    menunggu: 0,
    disetujui: 0,
    ditolak: 0,
    siap_diverifikasi: 0,
    terverifikasi: 0,
    sudah_keluar: 0,
    sudah_kembali: 0,
    terlaksana: 0,
    belum_selesai: 0,
    terlambat: 0,
  };
  for (const p of permits) {
    if (p.keputusan === 'DISETUJUI') s.disetujui += 1;
    if (p.keputusan === 'DITOLAK') s.ditolak += 1;
    if (p.terlambat) s.terlambat += 1;
    switch (p.status) {
      case 'MENUNGGU_PERSETUJUAN':
        s.menunggu += 1;
        s.belum_selesai += 1;
        break;
      case 'SIAP_DIVERIFIKASI':
        s.siap_diverifikasi += 1;
        s.belum_selesai += 1;
        break;
      case 'TERVERIFIKASI':
        s.terverifikasi += 1;
        s.belum_selesai += 1;
        break;
      case 'SUDAH_KELUAR':
        s.sudah_keluar += 1;
        s.belum_selesai += 1;
        break;
      case 'SUDAH_KEMBALI':
        s.sudah_kembali += 1;
        s.belum_selesai += 1;
        break;
      case 'SELESAI':
        s.terlaksana += 1;
        break;
      case 'DITOLAK':
        break;
    }
  }
  return s;
}

export function mapStudentRow(row: Record<string, unknown>): StudentRecord {
  return {
    id: Number(row.id),
    nis: String(row.nis),
    nama: String(row.nama),
    kamar: String(row.kamar),
    asrama: String(row.asrama),
    kota_asal: row.kota_asal ? String(row.kota_asal) : null,
    tanggal_lahir: row.tanggal_lahir ? String(row.tanggal_lahir) : null,
    wali_id: row.wali_id ? Number(row.wali_id) : null,
    user_id: row.user_id ? Number(row.user_id) : null,
    hubungan_wali: String(row.hubungan_wali || 'Orang Tua'),
    aktif: Number(row.aktif) === 1,
    created_at: String(row.created_at),
    wali_nama: row.wali_nama ? String(row.wali_nama) : null,
    wali_hp: row.wali_hp ? String(row.wali_hp) : null,
    wali_alamat: row.wali_alamat ? String(row.wali_alamat) : null,
    santri_username: row.santri_username ? String(row.santri_username) : null,
    active_permit_status: row.active_permit_status ? (String(row.active_permit_status) as PermitStatus) : null,
    active_permit_id: row.active_permit_id ? Number(row.active_permit_id) : null,
  };
}

export function listCalendars(includeDrafts: boolean): CalendarRecord[] {
  const where = includeDrafts ? '' : `WHERE c.status IN ('DITETAPKAN', 'MENGALAMI_PERUBAHAN')`;
  const rows = toPlainList(
    db
      .prepare(
        `SELECT c.*, uc.nama AS dibuat_oleh_nama, us.nama AS disahkan_oleh_nama
         FROM calendars c
         LEFT JOIN users uc ON uc.id = c.dibuat_oleh
         LEFT JOIN users us ON us.id = c.disahkan_oleh
         ${where}
         ORDER BY c.tanggal_mulai_pulang ASC`,
      )
      .all(),
  );

  const changeStmt = db.prepare(
    `SELECT cc.*, ue.nama AS diubah_oleh_nama, up.nama AS pengesah_nama
     FROM calendar_changes cc
     JOIN users ue ON ue.id = cc.diubah_oleh
     LEFT JOIN users up ON up.id = cc.pengesah_id
     WHERE cc.calendar_id = ?
     ORDER BY cc.waktu_perubahan DESC`,
  );

  return rows.map((r) => {
    const id = Number(r.id);
    const changes = toPlainList(changeStmt.all(id)).map((ch): CalendarChangeRecord => ({
      id: Number(ch.id),
      calendar_id: Number(ch.calendar_id),
      mulai_lama: String(ch.mulai_lama),
      batas_lama: String(ch.batas_lama),
      kembali_lama: String(ch.kembali_lama),
      mulai_baru: String(ch.mulai_baru),
      batas_baru: String(ch.batas_baru),
      kembali_baru: String(ch.kembali_baru),
      alasan: String(ch.alasan),
      diubah_oleh: Number(ch.diubah_oleh),
      diubah_oleh_nama: String(ch.diubah_oleh_nama),
      waktu_perubahan: String(ch.waktu_perubahan),
      pengesah_id: ch.pengesah_id ? Number(ch.pengesah_id) : null,
      pengesah_nama: ch.pengesah_nama ? String(ch.pengesah_nama) : null,
      disahkan_pada: ch.disahkan_pada ? String(ch.disahkan_pada) : null,
      status_pengesahan: String(ch.status_pengesahan) as 'MENUNGGU' | 'DISAHKAN',
    }));

    return {
      id,
      judul: String(r.judul),
      jenis: String(r.jenis) as CalendarRecord['jenis'],
      tanggal_mulai_pulang: String(r.tanggal_mulai_pulang),
      tanggal_batas_pulang: String(r.tanggal_batas_pulang),
      tanggal_wajib_kembali: String(r.tanggal_wajib_kembali),
      keterangan: r.keterangan ? String(r.keterangan) : null,
      nomor_rapat: r.nomor_rapat ? String(r.nomor_rapat) : null,
      status: String(r.status) as CalendarRecord['status'],
      perlu_pengesahan: Number(r.perlu_pengesahan) === 1,
      dibuat_oleh: Number(r.dibuat_oleh),
      dibuat_oleh_nama: r.dibuat_oleh_nama ? String(r.dibuat_oleh_nama) : null,
      disahkan_oleh: r.disahkan_oleh ? Number(r.disahkan_oleh) : null,
      disahkan_oleh_nama: r.disahkan_oleh_nama ? String(r.disahkan_oleh_nama) : null,
      disahkan_pada: r.disahkan_pada ? String(r.disahkan_pada) : null,
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
      changes,
    };
  });
}

export function csvCell(value: unknown): string {
  let str = value == null ? '' : String(value);
  // Mitigate spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
