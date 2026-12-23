export type UserRole = 'pimpinan' | 'admin' | 'wali' | 'santri';

export type PermitStatus =
  | 'MENUNGGU_PERSETUJUAN'
  | 'DITOLAK'
  | 'SIAP_DIVERIFIKASI'
  | 'TERVERIFIKASI'
  | 'SUDAH_KELUAR'
  | 'SUDAH_KEMBALI'
  | 'SELESAI';

export type CalendarStatus =
  | 'DIRENCANAKAN'
  | 'DITETAPKAN'
  | 'MENGALAMI_PERUBAHAN';

export type CalendarType =
  | 'Libur Semester'
  | 'Libur Tahunan'
  | 'Libur Hari Raya';

export const REASON_CATEGORIES = [
  'Sakit/kesehatan',
  'Acara keluarga',
  'Keperluan keluarga mendesak',
  'Kepentingan pendidikan',
  'Keperluan pribadi',
  'Lainnya',
] as const;

export type ReasonCategory = (typeof REASON_CATEGORIES)[number];

export const APPROVED_PERMIT_STATUSES: PermitStatus[] = [
  'SIAP_DIVERIFIKASI',
  'TERVERIFIKASI',
  'SUDAH_KELUAR',
  'SUDAH_KEMBALI',
  'SELESAI',
];

export const ACTIVE_PERMIT_STATUSES: PermitStatus[] = [
  'MENUNGGU_PERSETUJUAN',
  'SIAP_DIVERIFIKASI',
  'TERVERIFIKASI',
  'SUDAH_KELUAR',
  'SUDAH_KEMBALI',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  pimpinan: 'Pimpinan Pondok',
  admin: 'Admin / Ustadzah Pengasuh',
  wali: 'Wali Santri',
  santri: 'Santri',
};

export interface AuthUser {
  id: number;
  username: string;
  nama: string;
  role: UserRole;
  jabatan: string | null;
  no_hp: string | null;
  email: string | null;
  alamat: string | null;
  aktif: boolean;
  is_demo: boolean;
  has_password: boolean;
  created_at: string;
}

export interface DemoAccountInfo {
  username: string;
  nama: string;
  role: UserRole;
  role_label: string;
  keterangan: string;
}

export interface StudentRecord {
  id: number;
  nis: string;
  nama: string;
  kamar: string;
  asrama: string;
  kota_asal: string | null;
  tanggal_lahir: string | null;
  wali_id: number | null;
  user_id: number | null;
  hubungan_wali: string;
  aktif: boolean;
  created_at: string;
  wali_nama?: string | null;
  wali_hp?: string | null;
  wali_alamat?: string | null;
  santri_username?: string | null;
  active_permit_status?: PermitStatus | null;
  active_permit_id?: number | null;
}

export interface PermitRecord {
  id: number;
  student_id: number;
  wali_id: number;
  kategori_alasan: ReasonCategory;
  alasan_lainnya: string | null;
  tanggal_pulang: string;
  tanggal_rencana_kembali: string;
  batas_jam_kembali: string;
  keterangan: string | null;
  lampiran_nama: string | null;
  lampiran_file: string | null;
  lampiran_mime: string | null;
  status: PermitStatus;
  keputusan: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  alasan_penolakan: string | null;
  disetujui_oleh: number | null;
  disetujui_pada: string | null;
  nomor_surat: string | null;
  kode_verifikasi: string | null;
  kode_expired_at: string | null;
  kode_terpakai: boolean;
  verifikasi_oleh: number | null;
  verifikasi_pada: string | null;
  dicetak_oleh: number | null;
  dicetak_pada: string | null;
  waktu_keluar: string | null;
  penjemput: string | null;
  catatan_keluar: string | null;
  dicatat_keluar_oleh: number | null;
  waktu_kembali: string | null;
  surat_diperiksa: boolean;
  catatan_kembali: string | null;
  dicatat_kembali_oleh: number | null;
  selesai_pada: string | null;
  terlambat: boolean;
  created_at: string;
  updated_at: string;
  // Joined fields
  student_nis: string;
  student_nama: string;
  student_kamar: string;
  student_asrama: string;
  student_kota_asal?: string | null;
  hubungan_wali?: string | null;
  wali_nama: string;
  wali_hp: string | null;
  wali_alamat?: string | null;
  pimpinan_nama?: string | null;
  verifikator_nama?: string | null;
  pencatat_keluar_nama?: string | null;
  pencatat_kembali_nama?: string | null;
  kode_kedaluwarsa?: boolean;
  qr_data_url?: string | null;
}

export interface PermitSummaryStats {
  total: number;
  menunggu: number;
  disetujui: number;
  ditolak: number;
  siap_diverifikasi: number;
  terverifikasi: number;
  sudah_keluar: number;
  sudah_kembali: number;
  terlaksana: number;
  belum_selesai: number;
  terlambat: number;
}

export interface CalendarChangeRecord {
  id: number;
  calendar_id: number;
  mulai_lama: string;
  batas_lama: string;
  kembali_lama: string;
  mulai_baru: string;
  batas_baru: string;
  kembali_baru: string;
  alasan: string;
  diubah_oleh: number;
  diubah_oleh_nama: string;
  waktu_perubahan: string;
  pengesah_id: number | null;
  pengesah_nama: string | null;
  disahkan_pada: string | null;
  status_pengesahan: 'MENUNGGU' | 'DISAHKAN';
}

export interface CalendarRecord {
  id: number;
  judul: string;
  jenis: CalendarType;
  tanggal_mulai_pulang: string;
  tanggal_batas_pulang: string;
  tanggal_wajib_kembali: string;
  keterangan: string | null;
  nomor_rapat: string | null;
  status: CalendarStatus;
  perlu_pengesahan: boolean;
  dibuat_oleh: number;
  dibuat_oleh_nama?: string | null;
  disahkan_oleh: number | null;
  disahkan_oleh_nama?: string | null;
  disahkan_pada: string | null;
  created_at: string;
  updated_at: string;
  changes?: CalendarChangeRecord[];
}

export interface NotificationRecord {
  id: number;
  user_id: number;
  judul: string;
  pesan: string;
  tipe: string;
  target_type: 'permit' | 'calendar' | null;
  target_id: number | null;
  dibaca: boolean;
  created_at: string;
}

export interface ActivityLogRecord {
  id: number;
  user_id: number | null;
  user_nama: string;
  user_role: string;
  aksi: string;
  target_type: string | null;
  target_id: number | null;
  ringkasan: string;
  created_at: string;
}

export interface ReportData {
  summary: PermitSummaryStats;
  by_reason: { kategori: string; jumlah: number }[];
  by_asrama: { asrama: string; jumlah: number; selesai: number; ditolak: number }[];
  by_month: { bulan: string; label: string; total: number; disetujui: number; ditolak: number }[];
  rows: PermitRecord[];
}

export const PESANTREN_INFO = {
  yayasan: 'YAYASAN PENDIDIKAN ISLAM AL-MUNAWWARAH',
  nama: 'PONDOK PESANTREN AL-MUNAWWARAH',
  alamat: "Jl. KH. Hasyim Asy'ari No. 48, Diwek, Jombang, Jawa Timur 61471",
  kontak: 'Telp. (0321) 864-219  ·  Email: tatausaha@almunawwarah.ponpes.id',
  kota: 'Jombang',
};

export const KETENTUAN_KEPULANGAN = [
  'Santri hanya diperkenankan meninggalkan lingkungan pondok setelah izin disetujui Pimpinan Pondok, kode verifikasi divalidasi oleh Ustadzah Pengasuh, dan surat izin resmi dicetak serta ditandatangani.',
  'Penjemputan santri wajib dilakukan oleh wali santri atau mahram yang telah terkonfirmasi dan tercatat pada buku keluar-masuk pengasuhan.',
  'Selama berada di luar pondok, santri wajib menjaga adab Islami, akhlakul karimah, shalat berjamaah, serta nama baik Pondok Pesantren Al-Munawwarah.',
  'Surat izin kepulangan wajib dibawa kembali dan diserahkan kepada Ustadzah Pengasuh saat santri tiba di pondok untuk pencatatan kepulangan.',
  'Batas waktu wajib kembali adalah pukul 17.00 WIB pada tanggal yang tertera di surat izin. Apabila terdapat halangan darurat, wali wajib menghubungi pengasuhan sebelum batas waktu berakhir.',
  'Libur resmi semester, hari raya, dan akhir tahun yang tercantum pada Kalender Kepulangan tidak perlu diajukan sebagai izin kepulangan perorangan.',
];
