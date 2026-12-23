import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const configuredPath = process.env.DB_PATH?.trim();
export const DB_FILE_PATH = configuredPath
  ? path.resolve(configuredPath)
  : path.join(DEFAULT_DATA_DIR, 'izintri.sqlite');
export const UPLOADS_DIR = path.join(DEFAULT_DATA_DIR, 'uploads');

fs.mkdirSync(path.dirname(DB_FILE_PATH), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_FILE_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function toPlain<T = Record<string, unknown>>(row: Record<string, unknown> | undefined): T | null {
  if (!row) return null;
  return { ...row } as T;
}

export function toPlainList<T = Record<string, unknown>>(rows: Record<string, unknown>[]): T[] {
  return rows.map((row) => ({ ...row }) as T);
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string | null, expectedHash: string | null): boolean {
  if (!salt || !expectedHash || !password) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function createSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT,
      password_salt TEXT,
      nama TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('pimpinan', 'admin', 'wali', 'santri')),
      jabatan TEXT,
      no_hp TEXT,
      email TEXT,
      alamat TEXT,
      aktif INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nis TEXT NOT NULL UNIQUE,
      nama TEXT NOT NULL,
      kamar TEXT NOT NULL,
      asrama TEXT NOT NULL,
      kota_asal TEXT,
      tanggal_lahir TEXT,
      wali_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
      hubungan_wali TEXT NOT NULL DEFAULT 'Orang Tua',
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id),
      wali_id INTEGER NOT NULL REFERENCES users(id),
      kategori_alasan TEXT NOT NULL,
      alasan_lainnya TEXT,
      tanggal_pulang TEXT NOT NULL,
      tanggal_rencana_kembali TEXT NOT NULL,
      batas_jam_kembali TEXT NOT NULL DEFAULT '17:00',
      keterangan TEXT,
      lampiran_nama TEXT,
      lampiran_file TEXT,
      lampiran_mime TEXT,
      status TEXT NOT NULL CHECK (status IN (
        'MENUNGGU_PERSETUJUAN',
        'DITOLAK',
        'SIAP_DIVERIFIKASI',
        'TERVERIFIKASI',
        'SUDAH_KELUAR',
        'SUDAH_KEMBALI',
        'SELESAI'
      )),
      keputusan TEXT NOT NULL DEFAULT 'MENUNGGU' CHECK (keputusan IN ('MENUNGGU', 'DISETUJUI', 'DITOLAK')),
      alasan_penolakan TEXT,
      disetujui_oleh INTEGER REFERENCES users(id),
      disetujui_pada TEXT,
      nomor_surat TEXT UNIQUE,
      kode_verifikasi TEXT UNIQUE,
      kode_expired_at TEXT,
      kode_terpakai INTEGER NOT NULL DEFAULT 0,
      verifikasi_oleh INTEGER REFERENCES users(id),
      verifikasi_pada TEXT,
      dicetak_oleh INTEGER REFERENCES users(id),
      dicetak_pada TEXT,
      waktu_keluar TEXT,
      penjemput TEXT,
      catatan_keluar TEXT,
      dicatat_keluar_oleh INTEGER REFERENCES users(id),
      waktu_kembali TEXT,
      surat_diperiksa INTEGER NOT NULL DEFAULT 0,
      catatan_kembali TEXT,
      dicatat_kembali_oleh INTEGER REFERENCES users(id),
      selesai_pada TEXT,
      terlambat INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      judul TEXT NOT NULL,
      jenis TEXT NOT NULL CHECK (jenis IN ('Libur Semester', 'Libur Tahunan', 'Libur Hari Raya')),
      tanggal_mulai_pulang TEXT NOT NULL,
      tanggal_batas_pulang TEXT NOT NULL,
      tanggal_wajib_kembali TEXT NOT NULL,
      keterangan TEXT,
      nomor_rapat TEXT,
      status TEXT NOT NULL CHECK (status IN ('DIRENCANAKAN', 'DITETAPKAN', 'MENGALAMI_PERUBAHAN')),
      perlu_pengesahan INTEGER NOT NULL DEFAULT 0,
      dibuat_oleh INTEGER NOT NULL REFERENCES users(id),
      disahkan_oleh INTEGER REFERENCES users(id),
      disahkan_pada TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendar_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      calendar_id INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      mulai_lama TEXT NOT NULL,
      batas_lama TEXT NOT NULL,
      kembali_lama TEXT NOT NULL,
      mulai_baru TEXT NOT NULL,
      batas_baru TEXT NOT NULL,
      kembali_baru TEXT NOT NULL,
      alasan TEXT NOT NULL,
      diubah_oleh INTEGER NOT NULL REFERENCES users(id),
      waktu_perubahan TEXT NOT NULL,
      pengesah_id INTEGER REFERENCES users(id),
      disahkan_pada TEXT,
      status_pengesahan TEXT NOT NULL DEFAULT 'MENUNGGU' CHECK (status_pengesahan IN ('MENUNGGU', 'DISAHKAN'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      judul TEXT NOT NULL,
      pesan TEXT NOT NULL,
      tipe TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      ref_key TEXT UNIQUE,
      dibaca INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_nama TEXT NOT NULL,
      user_role TEXT NOT NULL,
      aksi TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      ringkasan TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_students_wali ON students(wali_id);
    CREATE INDEX IF NOT EXISTS idx_permissions_student ON permissions(student_id);
    CREATE INDEX IF NOT EXISTS idx_permissions_wali ON permissions(wali_id);
    CREATE INDEX IF NOT EXISTS idx_permissions_status ON permissions(status);
    CREATE INDEX IF NOT EXISTS idx_permissions_code ON permissions(kode_verifikasi);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, dibaca);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
  `);
}

function seedDatabase(): void {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (existing && Number(existing.cnt) > 0) return;

  const initialEnvPassword = process.env.IZINTRI_INITIAL_PASSWORD?.trim() || '';

  const insertUser = db.prepare(`
    INSERT INTO users (username, password_hash, password_salt, nama, role, jabatan, no_hp, email, alamat, aktif, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  const createUser = (u: {
    username: string;
    nama: string;
    role: string;
    jabatan?: string | null;
    no_hp?: string | null;
    email?: string | null;
    alamat?: string | null;
    is_demo?: boolean;
    created_at?: string;
  }): number => {
    const creds = initialEnvPassword ? hashPassword(initialEnvPassword) : { hash: null, salt: null };
    const res = insertUser.run(
      u.username,
      creds.hash,
      creds.salt,
      u.nama,
      u.role,
      u.jabatan ?? null,
      u.no_hp ?? null,
      u.email ?? null,
      u.alamat ?? null,
      u.is_demo ? 1 : 0,
      u.created_at ?? '2026-07-10T08:00:00.000Z',
    );
    return Number(res.lastInsertRowid);
  };

  // Staff
  const pimpinanId = createUser({
    username: 'pimpinan',
    nama: 'Hj. Dr. Sulistya, M.Pd',
    role: 'pimpinan',
    jabatan: 'Pengasuh & Pimpinan Pondok',
    no_hp: '0812-3400-1101',
    email: 'pimpinan@almunawwarah.ponpes.id',
    alamat: 'Ndalem Timur, Pondok Pesantren Al-Munawwarah, Jombang',
    is_demo: true,
  });

  const adminId = createUser({
    username: 'ustadzah',
    nama: 'Ustadzah Siti Aminah, S.Pd.I.',
    role: 'admin',
    jabatan: 'Kepala Bagian Pengasuhan & Perizinan',
    no_hp: '0813-5520-2201',
    email: 'pengasuhan@almunawwarah.ponpes.id',
    alamat: 'Kantor Pengasuhan Putri, Jombang',
    is_demo: true,
  });

  const admin2Id = createUser({
    username: 'ustadzah.rahma',
    nama: 'Ustadzah Rahmawati, S.Ag.',
    role: 'admin',
    jabatan: 'Staf Pengasuhan Asrama',
    no_hp: '0813-5520-2208',
    email: 'rahmawati@almunawwarah.ponpes.id',
    alamat: 'Kompleks Pengasuhan Putri, Jombang',
  });

  // Wali Santri
  const waliBudi = createUser({
    username: 'wali.aisyah',
    nama: 'H. Budi Santoso',
    role: 'wali',
    no_hp: '0812-3109-4412',
    email: 'budi.santoso@contohmail.id',
    alamat: 'Jl. Dharmawangsa Dalam No. 17, Gubeng, Surabaya',
    is_demo: true,
  });

  const waliNur = createUser({
    username: 'wali.fatimah',
    nama: 'Hj. Nur Hidayah',
    role: 'wali',
    no_hp: '0856-4812-7730',
    email: 'nur.hidayah@contohmail.id',
    alamat: 'Jl. Ijen Nirwana Blok C-12, Klojen, Malang',
    is_demo: true,
  });

  const waliHendra = createUser({
    username: 'wali.khadijah',
    nama: 'Hendra Wijaya',
    role: 'wali',
    no_hp: '0811-3290-6511',
    alamat: 'Perum Pondok Mutiara Blok K-4, Sidoarjo',
  });

  const waliSri = createUser({
    username: 'wali.zahra',
    nama: 'Sri Wahyuni',
    role: 'wali',
    no_hp: '0821-4099-1823',
    alamat: 'Jl. Ahmad Yani No. 89, Kota Kediri',
  });

  const waliRidwan = createUser({
    username: 'wali.nisa',
    nama: 'M. Ridwan',
    role: 'wali',
    no_hp: '0815-5304-9120',
    alamat: 'Jl. Veteran No. 63, Kebomas, Gresik',
  });

  const waliDewi = createUser({
    username: 'wali.maryam',
    nama: 'Dewi Lestari',
    role: 'wali',
    no_hp: '0812-2845-3309',
    alamat: 'Jl. Pandanaran II No. 21, Semarang',
  });

  const waliAgus = createUser({
    username: 'wali.salma',
    nama: 'Agus Salim',
    role: 'wali',
    no_hp: '0852-3577-6194',
    alamat: 'Jl. Pahlawan No. 34, Kartoharjo, Madiun',
  });

  // Santri accounts
  const uAisyah = createUser({ username: 'santri.aisyah', nama: 'Aisyah Rahmawati', role: 'santri', is_demo: true });
  const uHana = createUser({ username: 'santri.hana', nama: 'Hana Kartika', role: 'santri' });
  const uFatimah = createUser({ username: 'santri.fatimah', nama: 'Fatimah Azzahra', role: 'santri' });
  const uKhadijah = createUser({ username: 'santri.khadijah', nama: 'Khadijah Nurul Huda', role: 'santri' });
  const uZahra = createUser({ username: 'santri.zahra', nama: 'Zahra Nabila', role: 'santri' });
  const uNisa = createUser({ username: 'santri.nisa', nama: 'Nisa Maulida', role: 'santri' });
  const uMaryam = createUser({ username: 'santri.maryam', nama: 'Maryam Salsabila', role: 'santri' });
  const uSalma = createUser({ username: 'santri.salma', nama: 'Salma Putri', role: 'santri' });

  const insertStudent = db.prepare(`
    INSERT INTO students (nis, nama, kamar, asrama, kota_asal, tanggal_lahir, wali_id, user_id, hubungan_wali, aktif, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '2026-07-12T08:00:00.000Z')
  `);

  const addStudent = (
    nis: string,
    nama: string,
    kamar: string,
    asrama: string,
    kota: string,
    tgl: string,
    waliId: number,
    userId: number,
    hubungan: string,
  ): number => Number(insertStudent.run(nis, nama, kamar, asrama, kota, tgl, waliId, userId, hubungan).lastInsertRowid);

  const sAisyah = addStudent('20240101', 'Aisyah Rahmawati', 'K.102', 'Asrama Khadijah', 'Surabaya', '2009-04-14', waliBudi, uAisyah, 'Ayah Kandung');
  const sHana = addStudent('20250214', 'Hana Kartika', 'H.204', 'Asrama Hafshah', 'Surabaya', '2011-08-22', waliBudi, uHana, 'Ayah Kandung');
  const sFatimah = addStudent('20240108', 'Fatimah Azzahra', 'A.105', 'Asrama Aisyah', 'Malang', '2009-11-03', waliNur, uFatimah, 'Ibu Kandung');
  const sKhadijah = addStudent('20230042', 'Khadijah Nurul Huda', 'K.108', 'Asrama Khadijah', 'Sidoarjo', '2008-06-19', waliHendra, uKhadijah, 'Ayah Kandung');
  const sZahra = addStudent('20250219', 'Zahra Nabila', 'F.101', 'Asrama Fatimah', 'Kediri', '2010-09-27', waliSri, uZahra, 'Ibu Kandung');
  const sNisa = addStudent('20240115', 'Nisa Maulida', 'A.203', 'Asrama Aisyah', 'Gresik', '2009-02-11', waliRidwan, uNisa, 'Ayah Kandung');
  const sMaryam = addStudent('20230057', 'Maryam Salsabila', 'F.206', 'Asrama Fatimah', 'Semarang', '2008-12-05', waliDewi, uMaryam, 'Ibu Kandung');
  const sSalma = addStudent('20250228', 'Salma Putri', 'H.103', 'Asrama Hafshah', 'Madiun', '2011-01-30', waliAgus, uSalma, 'Ayah Kandung');

  // Permissions
  const insertPermit = db.prepare(`
    INSERT INTO permissions (
      student_id, wali_id, kategori_alasan, alasan_lainnya, tanggal_pulang, tanggal_rencana_kembali,
      batas_jam_kembali, keterangan, status, keputusan, alasan_penolakan,
      disetujui_oleh, disetujui_pada, nomor_surat, kode_verifikasi, kode_expired_at, kode_terpakai,
      verifikasi_oleh, verifikasi_pada, dicetak_oleh, dicetak_pada,
      waktu_keluar, penjemput, catatan_keluar, dicatat_keluar_oleh,
      waktu_kembali, surat_diperiksa, catatan_kembali, dicatat_kembali_oleh,
      selesai_pada, terlambat, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      '17:00', ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?
    )
  `);

  const addPermit = (p: Partial<{
    student_id: number;
    wali_id: number;
    kategori_alasan: string;
    alasan_lainnya: string | null;
    tanggal_pulang: string;
    tanggal_rencana_kembali: string;
    keterangan: string | null;
    status: string;
    keputusan: string;
    alasan_penolakan: string | null;
    disetujui_oleh: number | null;
    disetujui_pada: string | null;
    nomor_surat: string | null;
    kode_verifikasi: string | null;
    kode_expired_at: string | null;
    kode_terpakai: number;
    verifikasi_oleh: number | null;
    verifikasi_pada: string | null;
    dicetak_oleh: number | null;
    dicetak_pada: string | null;
    waktu_keluar: string | null;
    penjemput: string | null;
    catatan_keluar: string | null;
    dicatat_keluar_oleh: number | null;
    waktu_kembali: string | null;
    surat_diperiksa: number;
    catatan_kembali: string | null;
    dicatat_kembali_oleh: number | null;
    selesai_pada: string | null;
    terlambat: number;
    created_at: string;
    updated_at: string;
  }>): number => {
    const res = insertPermit.run(
      p.student_id,
      p.wali_id,
      p.kategori_alasan,
      p.alasan_lainnya ?? null,
      p.tanggal_pulang,
      p.tanggal_rencana_kembali,
      p.keterangan ?? null,
      p.status,
      p.keputusan ?? 'MENUNGGU',
      p.alasan_penolakan ?? null,
      p.disetujui_oleh ?? null,
      p.disetujui_pada ?? null,
      p.nomor_surat ?? null,
      p.kode_verifikasi ?? null,
      p.kode_expired_at ?? null,
      p.kode_terpakai ?? 0,
      p.verifikasi_oleh ?? null,
      p.verifikasi_pada ?? null,
      p.dicetak_oleh ?? null,
      p.dicetak_pada ?? null,
      p.waktu_keluar ?? null,
      p.penjemput ?? null,
      p.catatan_keluar ?? null,
      p.dicatat_keluar_oleh ?? null,
      p.waktu_kembali ?? null,
      p.surat_diperiksa ?? 0,
      p.catatan_kembali ?? null,
      p.dicatat_kembali_oleh ?? null,
      p.selesai_pada ?? null,
      p.terlambat ?? 0,
      p.created_at,
      p.updated_at ?? p.created_at,
    );
    return Number(res.lastInsertRowid);
  };

  // Historical completed permits (Oct - Nov 2026)
  addPermit({
    student_id: sKhadijah,
    wali_id: waliHendra,
    kategori_alasan: 'Sakit/kesehatan',
    tanggal_pulang: '2026-10-12',
    tanggal_rencana_kembali: '2026-10-13',
    keterangan: 'Kontrol perawatan gigi rutin di RS Mitra Keluarga Sidoarjo.',
    status: 'SELESAI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-10-10T09:15:00.000Z',
    nomor_surat: '007/IZN/PP-AM/X/2026',
    kode_verifikasi: 'IZN-2610-4D2N',
    kode_expired_at: '2026-10-12T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-10-12T07:50:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-10-12T07:55:00.000Z',
    waktu_keluar: '2026-10-12T08:10:00.000Z',
    penjemput: 'Hendra Wijaya (Ayah Kandung)',
    dicatat_keluar_oleh: adminId,
    waktu_kembali: '2026-10-13T15:30:00.000Z',
    surat_diperiksa: 1,
    catatan_kembali: 'Kembali tepat waktu, surat izin utuh dan lengkap.',
    dicatat_kembali_oleh: adminId,
    selesai_pada: '2026-10-13T15:35:00.000Z',
    created_at: '2026-10-09T11:20:00.000Z',
    updated_at: '2026-10-13T15:35:00.000Z',
  });

  addPermit({
    student_id: sMaryam,
    wali_id: waliDewi,
    kategori_alasan: 'Acara keluarga',
    tanggal_pulang: '2026-10-21',
    tanggal_rencana_kembali: '2026-10-23',
    keterangan: 'Walimatussafar dan mengantar keberangkatan umrah orang tua.',
    status: 'SELESAI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-10-19T13:10:00.000Z',
    nomor_surat: '008/IZN/PP-AM/X/2026',
    kode_verifikasi: 'IZN-2610-9Q6L',
    kode_expired_at: '2026-10-21T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: admin2Id,
    verifikasi_pada: '2026-10-21T08:25:00.000Z',
    dicetak_oleh: admin2Id,
    dicetak_pada: '2026-10-21T08:30:00.000Z',
    waktu_keluar: '2026-10-21T08:45:00.000Z',
    penjemput: 'Dewi Lestari (Ibu Kandung)',
    dicatat_keluar_oleh: admin2Id,
    waktu_kembali: '2026-10-23T16:15:00.000Z',
    surat_diperiksa: 1,
    dicatat_kembali_oleh: adminId,
    selesai_pada: '2026-10-23T16:20:00.000Z',
    created_at: '2026-10-18T14:40:00.000Z',
    updated_at: '2026-10-23T16:20:00.000Z',
  });

  addPermit({
    student_id: sAisyah,
    wali_id: waliBudi,
    kategori_alasan: 'Kepentingan pendidikan',
    tanggal_pulang: '2026-11-18',
    tanggal_rencana_kembali: '2026-11-20',
    keterangan: 'Mengikuti ujian sertifikasi tahfidz tingkat wilayah di Surabaya.',
    status: 'SELESAI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-11-15T10:05:00.000Z',
    nomor_surat: '011/IZN/PP-AM/XI/2026',
    kode_verifikasi: 'IZN-2611-2H8V',
    kode_expired_at: '2026-11-18T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-11-18T06:40:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-11-18T06:45:00.000Z',
    waktu_keluar: '2026-11-18T07:00:00.000Z',
    penjemput: 'H. Budi Santoso (Ayah Kandung)',
    dicatat_keluar_oleh: adminId,
    waktu_kembali: '2026-11-20T15:10:00.000Z',
    surat_diperiksa: 1,
    catatan_kembali: 'Tepat waktu, surat diserahkan kembali.',
    dicatat_kembali_oleh: adminId,
    selesai_pada: '2026-11-20T15:15:00.000Z',
    created_at: '2026-11-14T08:50:00.000Z',
    updated_at: '2026-11-20T15:15:00.000Z',
  });

  addPermit({
    student_id: sSalma,
    wali_id: waliAgus,
    kategori_alasan: 'Acara keluarga',
    tanggal_pulang: '2026-11-24',
    tanggal_rencana_kembali: '2026-11-26',
    keterangan: 'Menghadiri doa bersama 40 hari wafatnya kakek di Madiun.',
    status: 'SELESAI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-11-22T15:20:00.000Z',
    nomor_surat: '012/IZN/PP-AM/XI/2026',
    kode_verifikasi: 'IZN-2611-6T5C',
    kode_expired_at: '2026-11-24T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-11-24T09:10:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-11-24T09:15:00.000Z',
    waktu_keluar: '2026-11-24T09:30:00.000Z',
    penjemput: 'Agus Salim (Ayah Kandung)',
    dicatat_keluar_oleh: adminId,
    waktu_kembali: '2026-11-26T16:40:00.000Z',
    surat_diperiksa: 1,
    dicatat_kembali_oleh: admin2Id,
    selesai_pada: '2026-11-26T16:45:00.000Z',
    created_at: '2026-11-21T16:05:00.000Z',
    updated_at: '2026-11-26T16:45:00.000Z',
  });

  // Rejected permit (early Dec 2026)
  const pFatimahRejected = addPermit({
    student_id: sFatimah,
    wali_id: waliNur,
    kategori_alasan: 'Lainnya',
    alasan_lainnya: 'Mengikuti agenda perjalanan wisata keluarga besar ke luar pulau.',
    tanggal_pulang: '2026-12-03',
    tanggal_rencana_kembali: '2026-12-06',
    keterangan: 'Tiket keluarga sudah direncanakan sejak bulan lalu.',
    status: 'DITOLAK',
    keputusan: 'DITOLAK',
    alasan_penolakan: 'Jadwal bertepatan dengan pekan persiapan evaluasi akhir semester ganjil. Mohon menyesuaikan agenda wisata dengan libur resmi semester pada akhir Desember 2026.',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-01T11:30:00.000Z',
    created_at: '2026-11-30T09:45:00.000Z',
    updated_at: '2026-12-01T11:30:00.000Z',
  });

  // Active workflow permits (mid Dec 2026)
  const pMaryamReturned = addPermit({
    student_id: sMaryam,
    wali_id: waliDewi,
    kategori_alasan: 'Sakit/kesehatan',
    tanggal_pulang: '2026-12-11',
    tanggal_rencana_kembali: '2026-12-16',
    keterangan: 'Pemulihan pasca demam ringan di rumah sesuai anjuran klinik pondok.',
    status: 'SUDAH_KEMBALI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-11T08:10:00.000Z',
    nomor_surat: '014/IZN/PP-AM/XII/2026',
    kode_verifikasi: 'IZN-2612-1M7B',
    kode_expired_at: '2026-12-12T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-12-11T10:15:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-12-11T10:20:00.000Z',
    waktu_keluar: '2026-12-11T10:35:00.000Z',
    penjemput: 'Dewi Lestari (Ibu Kandung)',
    dicatat_keluar_oleh: adminId,
    waktu_kembali: '2026-12-16T06:40:00.000Z',
    surat_diperiksa: 0,
    catatan_kembali: 'Kondisi sudah sehat, menunggu pemeriksaan akhir surat izin fisik.',
    dicatat_kembali_oleh: admin2Id,
    created_at: '2026-12-10T18:20:00.000Z',
    updated_at: '2026-12-16T06:40:00.000Z',
  });

  const pNisaOutLate = addPermit({
    student_id: sNisa,
    wali_id: waliRidwan,
    kategori_alasan: 'Keperluan pribadi',
    tanggal_pulang: '2026-12-13',
    tanggal_rencana_kembali: '2026-12-15',
    keterangan: 'Pengurusan perekaman KTP elektronik dan dokumen kependudukan di Disdukcapil Gresik.',
    status: 'SUDAH_KELUAR',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-12T10:00:00.000Z',
    nomor_surat: '015/IZN/PP-AM/XII/2026',
    kode_verifikasi: 'IZN-2612-8P2W',
    kode_expired_at: '2026-12-14T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-12-13T08:05:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-12-13T08:10:00.000Z',
    waktu_keluar: '2026-12-13T08:30:00.000Z',
    penjemput: 'M. Ridwan (Ayah Kandung)',
    dicatat_keluar_oleh: adminId,
    terlambat: 1,
    created_at: '2026-12-11T14:15:00.000Z',
    updated_at: '2026-12-13T08:30:00.000Z',
  });

  const pZahraOutToday = addPermit({
    student_id: sZahra,
    wali_id: waliSri,
    kategori_alasan: 'Kepentingan pendidikan',
    tanggal_pulang: '2026-12-14',
    tanggal_rencana_kembali: '2026-12-16',
    keterangan: 'Mewakili kecamatan pada Musabaqah Tilawatil Quran tingkat Kabupaten Kediri.',
    status: 'SUDAH_KELUAR',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-13T11:45:00.000Z',
    nomor_surat: '016/IZN/PP-AM/XII/2026',
    kode_verifikasi: 'IZN-2612-5X9J',
    kode_expired_at: '2026-12-15T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-12-14T07:30:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-12-14T07:35:00.000Z',
    waktu_keluar: '2026-12-14T07:50:00.000Z',
    penjemput: 'Sri Wahyuni (Ibu Kandung)',
    dicatat_keluar_oleh: adminId,
    created_at: '2026-12-12T16:10:00.000Z',
    updated_at: '2026-12-14T07:50:00.000Z',
  });

  const pKhadijahVerified = addPermit({
    student_id: sKhadijah,
    wali_id: waliHendra,
    kategori_alasan: 'Keperluan keluarga mendesak',
    tanggal_pulang: '2026-12-16',
    tanggal_rencana_kembali: '2026-12-18',
    keterangan: 'Menjenguk nenek yang sedang dirawat inap di RSUD Sidoarjo.',
    status: 'TERVERIFIKASI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-15T16:20:00.000Z',
    nomor_surat: '017/IZN/PP-AM/XII/2026',
    kode_verifikasi: 'IZN-2612-3R9P',
    kode_expired_at: '2026-12-18T23:59:00.000Z',
    kode_terpakai: 1,
    verifikasi_oleh: adminId,
    verifikasi_pada: '2026-12-16T05:15:00.000Z',
    dicetak_oleh: adminId,
    dicetak_pada: '2026-12-16T05:18:00.000Z',
    created_at: '2026-12-15T14:00:00.000Z',
    updated_at: '2026-12-16T05:18:00.000Z',
  });

  const pAisyahReady = addPermit({
    student_id: sAisyah,
    wali_id: waliBudi,
    kategori_alasan: 'Acara keluarga',
    tanggal_pulang: '2026-12-17',
    tanggal_rencana_kembali: '2026-12-19',
    keterangan: 'Menghadiri akad nikah dan walimatul ursy kakak kandung di Surabaya.',
    status: 'SIAP_DIVERIFIKASI',
    keputusan: 'DISETUJUI',
    disetujui_oleh: pimpinanId,
    disetujui_pada: '2026-12-15T13:45:00.000Z',
    nomor_surat: '018/IZN/PP-AM/XII/2026',
    kode_verifikasi: 'IZN-2612-7K4M',
    kode_expired_at: '2026-12-20T16:59:00.000Z',
    kode_terpakai: 0,
    created_at: '2026-12-14T19:30:00.000Z',
    updated_at: '2026-12-15T13:45:00.000Z',
  });

  const pHanaPending = addPermit({
    student_id: sHana,
    wali_id: waliBudi,
    kategori_alasan: 'Acara keluarga',
    tanggal_pulang: '2026-12-17',
    tanggal_rencana_kembali: '2026-12-19',
    keterangan: 'Mendampingi keluarga pada akad nikah kakak kandung bersama Aisyah Rahmawati.',
    status: 'MENUNGGU_PERSETUJUAN',
    keputusan: 'MENUNGGU',
    created_at: '2026-12-15T20:10:00.000Z',
  });

  const pFatimahPending = addPermit({
    student_id: sFatimah,
    wali_id: waliNur,
    kategori_alasan: 'Sakit/kesehatan',
    tanggal_pulang: '2026-12-17',
    tanggal_rencana_kembali: '2026-12-18',
    keterangan: 'Kontrol lanjutan dokter spesialis THT di RSSA Malang sesuai rujukan.',
    status: 'MENUNGGU_PERSETUJUAN',
    keputusan: 'MENUNGGU',
    created_at: '2026-12-16T03:25:00.000Z',
  });

  // Calendars
  const insertCal = db.prepare(`
    INSERT INTO calendars (
      judul, jenis, tanggal_mulai_pulang, tanggal_batas_pulang, tanggal_wajib_kembali,
      keterangan, nomor_rapat, status, perlu_pengesahan, dibuat_oleh, disahkan_oleh, disahkan_pada,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cal1 = Number(
    insertCal.run(
      'Libur Semester Ganjil 2026/2027',
      'Libur Semester',
      '2026-12-23',
      '2026-12-24',
      '2027-01-05',
      'Kepulangan bertahap mulai pukul 07.30 WIB per asrama. Santri wajib melapor kepada wali kamar sebelum berangkat.',
      'RPT-04/PP-AM/XI/2026',
      'MENGALAMI_PERUBAHAN',
      0,
      adminId,
      pimpinanId,
      '2026-12-08T10:15:00.000Z',
      '2026-11-10T09:00:00.000Z',
      '2026-12-08T10:15:00.000Z',
    ).lastInsertRowid,
  );

  db.prepare(`
    INSERT INTO calendar_changes (
      calendar_id, mulai_lama, batas_lama, kembali_lama,
      mulai_baru, batas_baru, kembali_baru, alasan,
      diubah_oleh, waktu_perubahan, pengesah_id, disahkan_pada, status_pengesahan
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DISAHKAN')
  `).run(
    cal1,
    '2026-12-23',
    '2026-12-24',
    '2027-01-03',
    '2026-12-23',
    '2026-12-24',
    '2027-01-05',
    'Penyesuaian hasil rapat dewan pengasuh agar wali dari luar provinsi memiliki waktu perjalanan balik yang lebih aman setelah akhir pekan.',
    adminId,
    '2026-12-08T08:40:00.000Z',
    pimpinanId,
    '2026-12-08T10:15:00.000Z',
  );

  insertCal.run(
    'Libur Hari Raya Idul Fitri 1448 H',
    'Libur Hari Raya',
    '2027-03-04',
    '2027-03-05',
    '2027-03-21',
    'Penjemputan dilakukan di halaman utama pondok dengan menunjukkan kartu identitas wali.',
    'RPT-04/PP-AM/XI/2026',
    'DITETAPKAN',
    0,
    adminId,
    pimpinanId,
    '2026-11-18T11:00:00.000Z',
    '2026-11-15T10:00:00.000Z',
    '2026-11-18T11:00:00.000Z',
  );

  const cal3 = Number(
    insertCal.run(
      'Libur Akhir Tahun Ajaran 2026/2027',
      'Libur Tahunan',
      '2027-06-19',
      '2027-06-20',
      '2027-07-08',
      'Rancangan jadwal hasil koordinasi bagian pengasuhan, menunggu pengesahan Pimpinan Pondok.',
      'RPT-05/PP-AM/XII/2026',
      'DIRENCANAKAN',
      1,
      adminId,
      null,
      null,
      '2026-12-14T09:30:00.000Z',
      '2026-12-14T09:30:00.000Z',
    ).lastInsertRowid,
  );

  // Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, judul, pesan, tipe, target_type, target_id, ref_key, dibaca, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertNotif.run(
    pimpinanId,
    'Pengajuan izin baru diterima',
    'Hj. Nur Hidayah mengajukan izin kepulangan untuk Fatimah Azzahra (Sakit/kesehatan) pada 17–18 Des 2026.',
    'PENGAJUAN_BARU',
    'permit',
    pFatimahPending,
    `seed-pimp-${pFatimahPending}`,
    0,
    '2026-12-16T03:25:00.000Z',
  );
  insertNotif.run(
    pimpinanId,
    'Pengajuan izin baru diterima',
    'H. Budi Santoso mengajukan izin kepulangan untuk Hana Kartika (Acara keluarga) pada 17–19 Des 2026.',
    'PENGAJUAN_BARU',
    'permit',
    pHanaPending,
    `seed-pimp-${pHanaPending}`,
    0,
    '2026-12-15T20:10:00.000Z',
  );
  insertNotif.run(
    pimpinanId,
    'Kalender menunggu pengesahan',
    'Ustadzah Siti Aminah mengajukan rancangan Libur Akhir Tahun Ajaran 2026/2027 untuk disahkan.',
    'KALENDER',
    'calendar',
    cal3,
    `seed-pimp-cal-${cal3}`,
    0,
    '2026-12-14T09:30:00.000Z',
  );

  insertNotif.run(
    waliBudi,
    'Izin disetujui & kode verifikasi terbit',
    'Izin kepulangan Aisyah Rahmawati telah disetujui Pimpinan. Nomor surat 018/IZN/PP-AM/XII/2026 dengan kode IZN-2612-7K4M.',
    'DISETUJUI',
    'permit',
    pAisyahReady,
    `seed-wali-${pAisyahReady}`,
    0,
    '2026-12-15T13:45:00.000Z',
  );
  insertNotif.run(
    waliBudi,
    'Pengajuan izin terkirim',
    'Pengajuan izin kepulangan untuk Hana Kartika telah terkirim dan menunggu persetujuan Pimpinan Pondok.',
    'PENGAJUAN_TERKIRIM',
    'permit',
    pHanaPending,
    `seed-wali-${pHanaPending}`,
    1,
    '2026-12-15T20:10:00.000Z',
  );
  insertNotif.run(
    waliBudi,
    'Perubahan kalender kepulangan',
    'Libur Semester Ganjil 2026/2027 mengalami penyesuaian batas wajib kembali dari 3 Jan 2027 menjadi 5 Jan 2027.',
    'PERUBAHAN_KALENDER',
    'calendar',
    cal1,
    `seed-wali-cal-${cal1}-budi`,
    1,
    '2026-12-08T10:15:00.000Z',
  );

  insertNotif.run(
    uAisyah,
    'Izin kepulangan disetujui',
    'Permohonan izin Anda pada 17–19 Des 2026 telah disetujui Pimpinan. Harap menunggu wali melakukan verifikasi kode di kantor pengasuhan.',
    'DISETUJUI',
    'permit',
    pAisyahReady,
    `seed-santri-${pAisyahReady}`,
    0,
    '2026-12-15T13:45:00.000Z',
  );
  insertNotif.run(
    uAisyah,
    'Perubahan kalender kepulangan',
    'Batas wajib kembali Libur Semester Ganjil 2026/2027 disesuaikan menjadi 5 Jan 2027.',
    'PERUBAHAN_KALENDER',
    'calendar',
    cal1,
    `seed-santri-cal-${cal1}-aisyah`,
    0,
    '2026-12-08T10:15:00.000Z',
  );

  insertNotif.run(
    waliNur,
    'Pengajuan izin terkirim',
    'Pengajuan izin untuk Fatimah Azzahra telah terkirim dan menunggu persetujuan Pimpinan Pondok.',
    'PENGAJUAN_TERKIRIM',
    'permit',
    pFatimahPending,
    `seed-wali-${pFatimahPending}`,
    0,
    '2026-12-16T03:25:00.000Z',
  );
  insertNotif.run(
    waliNur,
    'Pengajuan izin ditolak',
    'Pengajuan izin Fatimah Azzahra untuk 3–6 Des 2026 tidak dapat disetujui. Silakan periksa alasan pada detail perizinan.',
    'DITOLAK',
    'permit',
    pFatimahRejected,
    `seed-wali-${pFatimahRejected}`,
    1,
    '2026-12-01T11:30:00.000Z',
  );

  insertNotif.run(
    adminId,
    'Santri siap dicatat keluar',
    'Kode IZN-2612-3R9P atas nama Khadijah Nurul Huda telah diverifikasi. Silakan catat waktu keluar saat penjemputan.',
    'VERIFIKASI',
    'permit',
    pKhadijahVerified,
    `seed-admin-${pKhadijahVerified}`,
    0,
    '2026-12-16T05:18:00.000Z',
  );
  insertNotif.run(
    adminId,
    'Santri kembali menunggu penyelesaian',
    'Maryam Salsabila telah tercatat kembali ke pondok. Periksa surat izin fisik dan selesaikan status perizinan.',
    'KEMBALI',
    'permit',
    pMaryamReturned,
    `seed-admin-${pMaryamReturned}`,
    0,
    '2026-12-16T06:40:00.000Z',
  );
  insertNotif.run(
    adminId,
    'Batas wajib kembali terlewati',
    'Nisa Maulida melewati batas wajib kembali (15 Des 2026). Mohon hubungi wali santri untuk konfirmasi.',
    'PENGINGAT_KEMBALI',
    'permit',
    pNisaOutLate,
    `seed-admin-late-${pNisaOutLate}`,
    0,
    '2026-12-16T01:00:00.000Z',
  );
  insertNotif.run(
    adminId,
    'Pengingat wajib kembali hari ini',
    'Zahra Nabila dijadwalkan wajib kembali hari ini, 16 Des 2026 pukul 17.00 WIB.',
    'PENGINGAT_KEMBALI',
    'permit',
    pZahraOutToday,
    `seed-admin-due-${pZahraOutToday}`,
    0,
    '2026-12-16T01:05:00.000Z',
  );

  // Activity logs
  const insertLog = db.prepare(`
    INSERT INTO activity_logs (user_id, user_nama, user_role, aksi, target_type, target_id, ringkasan, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLog.run(adminId, 'Ustadzah Siti Aminah, S.Pd.I.', 'admin', 'UBAH_KALENDER', 'calendar', cal1, 'Mengubah batas wajib kembali Libur Semester Ganjil 2026/2027 dari 2027-01-03 menjadi 2027-01-05.', '2026-12-08T08:40:00.000Z');
  insertLog.run(pimpinanId, 'Hj. Dr. Sulistya, M.Pd', 'pimpinan', 'SAHKAN_KALENDER', 'calendar', cal1, 'Mengesahkan perubahan Libur Semester Ganjil 2026/2027 dan mengirim pemberitahuan ke seluruh wali dan santri.', '2026-12-08T10:15:00.000Z');
  insertLog.run(waliBudi, 'H. Budi Santoso', 'wali', 'AJUKAN_IZIN', 'permit', pAisyahReady, 'Mengajukan izin kepulangan untuk Aisyah Rahmawati (17–19 Des 2026).', '2026-12-14T19:30:00.000Z');
  insertLog.run(pimpinanId, 'Hj. Dr. Sulistya, M.Pd', 'pimpinan', 'SETUJUI_IZIN', 'permit', pAisyahReady, 'Menyetujui izin Aisyah Rahmawati. Nomor surat 018/IZN/PP-AM/XII/2026 terbit.', '2026-12-15T13:45:00.000Z');
  insertLog.run(pimpinanId, 'Hj. Dr. Sulistya, M.Pd', 'pimpinan', 'SETUJUI_IZIN', 'permit', pKhadijahVerified, 'Menyetujui izin Khadijah Nurul Huda. Nomor surat 017/IZN/PP-AM/XII/2026 terbit.', '2026-12-15T16:20:00.000Z');
  insertLog.run(waliBudi, 'H. Budi Santoso', 'wali', 'AJUKAN_IZIN', 'permit', pHanaPending, 'Mengajukan izin kepulangan untuk Hana Kartika (17–19 Des 2026).', '2026-12-15T20:10:00.000Z');
  insertLog.run(waliNur, 'Hj. Nur Hidayah', 'wali', 'AJUKAN_IZIN', 'permit', pFatimahPending, 'Mengajukan izin kepulangan untuk Fatimah Azzahra (17–18 Des 2026).', '2026-12-16T03:25:00.000Z');
  insertLog.run(adminId, 'Ustadzah Siti Aminah, S.Pd.I.', 'admin', 'VERIFIKASI_KODE', 'permit', pKhadijahVerified, 'Memverifikasi kode IZN-2612-3R9P dan mencetak surat izin Khadijah Nurul Huda.', '2026-12-16T05:18:00.000Z');
  insertLog.run(admin2Id, 'Ustadzah Rahmawati, S.Ag.', 'admin', 'CATAT_KEMBALI', 'permit', pMaryamReturned, 'Mencatat kepulangan Maryam Salsabila ke pondok (menunggu pemeriksaan surat akhir).', '2026-12-16T06:40:00.000Z');
}

function migratePimpinanName(): void {
  const oldName = 'KH. Ahmad Fauzi, Lc., M.A.';
  const newName = 'Hj. Dr. Sulistya, M.Pd';
  db.prepare(`UPDATE users SET nama = ? WHERE role = 'pimpinan' AND nama = ?`).run(newName, oldName);
  db.prepare(`UPDATE activity_logs SET user_nama = ? WHERE user_role = 'pimpinan' AND user_nama = ?`).run(newName, oldName);
}

export function initDatabase(): void {
  createSchema();
  seedDatabase();
  migratePimpinanName();
}
