import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { APPROVED_PERMIT_STATUSES, PESANTREN_INFO } from '../shared/types.ts';
import type { PermitRecord, ReportData } from '../shared/types.ts';
import { formatDateId, formatDateTimeWib } from './helpers.ts';

const CREST_CANDIDATES = [
  path.resolve(process.cwd(), 'src/assets/images/pesantren_crest_emblem_1797438161370.jpg'),
  path.resolve(process.cwd(), 'dist/src/assets/images/pesantren_crest_emblem_1797438161370.jpg'),
];

function sanitizePdfText(input: string): string {
  // pdf-lib StandardFonts use WinAnsi encoding; replace unsupported characters safely
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizePdfText(text).replace(/\s+/g, ' ').trim();
  if (!clean) return ['-'];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function drawCrest(pdfDoc: PDFDocument, page: PDFPage, x: number, y: number, size: number): Promise<void> {
  const found = CREST_CANDIDATES.find((p) => fs.existsSync(p));
  if (!found) {
    page.drawCircle({ x: x + size / 2, y: y + size / 2, size: size / 2, borderColor: rgb(0.05, 0.32, 0.22), borderWidth: 1.5 });
    return;
  }
  const bytes = fs.readFileSync(found);
  const img = await pdfDoc.embedJpg(bytes);
  page.drawImage(img, { x, y, width: size, height: size });
}

export async function buildPermitPdf(permit: PermitRecord): Promise<Uint8Array> {
  const isApproved = APPROVED_PERMIT_STATUSES.includes(permit.status) && permit.keputusan === 'DISETUJUI';
  if (!isApproved) {
    throw new Error('Surat izin hanya dapat diterbitkan setelah disetujui Pimpinan Pondok.');
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(`Surat Izin - ${permit.student_nama}`));
  pdfDoc.setSubject(sanitizePdfText(`Nomor ${permit.nomor_surat ?? '-'}`));
  pdfDoc.setCreator('IZINTRI');

  // A4: 595.28 x 841.89
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const marginX = 54;
  const contentWidth = width - marginX * 2;

  const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const monoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const emerald = rgb(0.043, 0.231, 0.169);
  const gold = rgb(0.651, 0.486, 0.18);
  const ink = rgb(0.11, 0.13, 0.12);
  const muted = rgb(0.36, 0.39, 0.37);
  const hairline = rgb(0.82, 0.84, 0.81);
  const cream = rgb(0.98, 0.973, 0.945);

  // Subtle outer institutional frame
  page.drawRectangle({
    x: 28,
    y: 28,
    width: width - 56,
    height: height - 56,
    borderColor: rgb(0.87, 0.88, 0.85),
    borderWidth: 0.75,
  });

  // Kop Pondok
  const headerTop = height - 56;
  await drawCrest(pdfDoc, page, marginX, headerTop - 60, 62);

  const textCenterX = width / 2 + 24;
  const drawCentered = (txt: string, y: number, font: PDFFont, size: number, color = ink) => {
    const safe = sanitizePdfText(txt);
    const w = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: textCenterX - w / 2, y, font, size, color });
  };

  drawCentered(PESANTREN_INFO.yayasan, headerTop - 12, serifBold, 10, gold);
  drawCentered(PESANTREN_INFO.nama, headerTop - 28, serifBold, 14.5, emerald);
  drawCentered(PESANTREN_INFO.alamat, headerTop - 43, serif, 9.5, ink);
  drawCentered(PESANTREN_INFO.kontak, headerTop - 55, serif, 8.8, muted);

  // Double horizontal rule
  const ruleY = headerTop - 70;
  page.drawLine({ start: { x: marginX, y: ruleY }, end: { x: width - marginX, y: ruleY }, thickness: 2, color: emerald });
  page.drawLine({ start: { x: marginX, y: ruleY - 3.5 }, end: { x: width - marginX, y: ruleY - 3.5 }, thickness: 0.7, color: gold });

  // Title
  let cursorY = ruleY - 30;
  const titleText = 'SURAT IZIN KEPULANGAN SANTRI';
  const titleW = serifBold.widthOfTextAtSize(titleText, 13.5);
  page.drawText(titleText, { x: (width - titleW) / 2, y: cursorY, font: serifBold, size: 13.5, color: ink });
  page.drawLine({
    start: { x: (width - titleW) / 2, y: cursorY - 2.5 },
    end: { x: (width + titleW) / 2, y: cursorY - 2.5 },
    thickness: 0.9,
    color: ink,
  });

  cursorY -= 17;
  const nomorText = sanitizePdfText(`Nomor: ${permit.nomor_surat ?? '-'}`);
  const nomorW = serif.widthOfTextAtSize(nomorText, 10.5);
  page.drawText(nomorText, { x: (width - nomorW) / 2, y: cursorY, font: serif, size: 10.5, color: muted });

  // Intro
  cursorY -= 28;
  page.drawText('Assalamu\'alaikum warahmatullahi wabarakatuh,', { x: marginX, y: cursorY, font: serifItalic, size: 10.5, color: ink });
  cursorY -= 18;
  const introLines = wrapText(
    'Yang bertanda tangan di bawah ini, Pimpinan Pondok Pesantren Al-Munawwarah Jombang, berdasarkan permohonan resmi dari wali santri yang telah diperiksa dan disetujui melalui sistem administrasi IZINTRI, dengan ini memberikan izin kepulangan kepada santri berikut:',
    serif,
    10.5,
    contentWidth,
  );
  for (const line of introLines) {
    page.drawText(line, { x: marginX, y: cursorY, font: serif, size: 10.5, color: ink });
    cursorY -= 15;
  }

  // Helper to draw key-value table rows
  const drawField = (label: string, value: string, boldValue = false, isMono = false) => {
    const labelX = marginX + 12;
    const colonX = marginX + 158;
    const valX = marginX + 170;
    const valWidth = contentWidth - 182;
    const valFont = isMono ? monoBold : boldValue ? serifBold : serif;
    const valSize = isMono ? 10 : 10.5;
    const lines = wrapText(value, valFont, valSize, valWidth);
    page.drawText(sanitizePdfText(label), { x: labelX, y: cursorY, font: serif, size: 10.2, color: muted });
    page.drawText(':', { x: colonX, y: cursorY, font: serif, size: 10.2, color: muted });
    for (let i = 0; i < lines.length; i += 1) {
      page.drawText(lines[i], { x: valX, y: cursorY - i * 14, font: valFont, size: valSize, color: ink });
    }
    cursorY -= Math.max(18, lines.length * 14 + 4);
  };

  cursorY -= 8;
  page.drawText('A. Identitas Santri & Wali', { x: marginX, y: cursorY, font: serifBold, size: 10.8, color: emerald });
  cursorY -= 16;
  drawField('Nama Lengkap Santri', permit.student_nama, true);
  drawField('Nomor Induk Santri (NIS)', permit.student_nis, false, true);
  drawField('Asrama / Kamar', `${permit.student_asrama} - Kamar ${permit.student_kamar}`);
  drawField('Nama Wali Santri', `${permit.wali_nama}${permit.hubungan_wali ? ` (${permit.hubungan_wali})` : ''}`);
  drawField('Nomor Telepon Wali', permit.wali_hp ?? '-');
  if (permit.wali_alamat) {
    drawField('Alamat Wali', permit.wali_alamat);
  }

  cursorY -= 8;
  page.drawText('B. Rincian Izin Kepulangan', { x: marginX, y: cursorY, font: serifBold, size: 10.8, color: emerald });
  cursorY -= 16;
  const fullReason =
    permit.kategori_alasan === 'Lainnya' && permit.alasan_lainnya
      ? `Lainnya - ${permit.alasan_lainnya}`
      : permit.kategori_alasan;
  drawField('Keperluan / Alasan', fullReason, true);
  if (permit.keterangan) {
    drawField('Keterangan Tambahan', permit.keterangan);
  }
  drawField('Tanggal Pulang', formatDateId(permit.tanggal_pulang));
  drawField('Batas Wajib Kembali', `${formatDateId(permit.tanggal_rencana_kembali)}, pukul ${permit.batas_jam_kembali} WIB`, true);
  drawField('Kode Verifikasi', permit.kode_verifikasi ?? '-', false, true);
  drawField('Berlaku Hingga', formatDateTimeWib(permit.kode_expired_at));

  // Verification code & QR strip
  cursorY -= 10;
  const boxHeight = 68;
  page.drawRectangle({
    x: marginX,
    y: cursorY - boxHeight,
    width: contentWidth,
    height: boxHeight,
    color: cream,
    borderColor: hairline,
    borderWidth: 0.8,
  });

  if (permit.kode_verifikasi) {
    const qrPayload = `IZINTRI|${permit.kode_verifikasi}|${permit.nomor_surat ?? ''}|${permit.student_nis}`;
    const qrBuffer = await QRCode.toBuffer(qrPayload, { width: 120, margin: 1, color: { dark: '#0B3B2B', light: '#FAF8F1' } });
    const qrImg = await pdfDoc.embedPng(qrBuffer);
    page.drawImage(qrImg, { x: marginX + 10, y: cursorY - boxHeight + 7, width: 54, height: 54 });
  }

  page.drawText('KODE VERIFIKASI KEABSAHAN', { x: marginX + 76, y: cursorY - 19, font: serifBold, size: 8.2, color: gold });
  page.drawText(sanitizePdfText(permit.kode_verifikasi ?? '-'), { x: marginX + 76, y: cursorY - 36, font: monoBold, size: 15, color: emerald });
  const statusVerif = permit.kode_terpakai
    ? `Telah diverifikasi oleh ${permit.verifikator_nama ?? 'Ustadzah Pengasuh'} (${formatDateTimeWib(permit.verifikasi_pada)})`
    : 'Status: Aktif (satu kali pakai saat penjemputan di kantor pengasuhan)';
  page.drawText(sanitizePdfText(statusVerif), { x: marginX + 76, y: cursorY - 52, font: serif, size: 8.6, color: muted });

  cursorY -= boxHeight + 18;

  // Brief obligations
  page.drawText('C. Ketentuan Selama Masa Izin', { x: marginX, y: cursorY, font: serifBold, size: 10.2, color: emerald });
  cursorY -= 14;
  const rules = [
    '1. Menjaga adab Islami, ibadah, serta nama baik Pondok Pesantren Al-Munawwarah selama di luar pondok.',
    '2. Surat izin ini wajib dibawa kembali dan diserahkan kepada Ustadzah Pengasuh saat tiba di pondok.',
    '3. Kembali tepat waktu sebelum batas pukul 17.00 WIB pada tanggal yang telah ditetapkan.',
  ];
  for (const r of rules) {
    page.drawText(sanitizePdfText(r), { x: marginX + 8, y: cursorY, font: serif, size: 9.2, color: ink });
    cursorY -= 13;
  }

  cursorY -= 8;
  const closingLines = wrapText(
    'Demikian surat izin kepulangan ini dibuat untuk dipergunakan sebagaimana mestinya. Wassalamu\'alaikum warahmatullahi wabarakatuh.',
    serifItalic,
    9.8,
    contentWidth,
  );
  for (const line of closingLines) {
    page.drawText(line, { x: marginX, y: cursorY, font: serifItalic, size: 9.8, color: ink });
    cursorY -= 14;
  }

  // Signature block (2 columns: Left Ustadzah manual, Right Pimpinan electronic internal)
  const sigTop = Math.min(cursorY - 14, 215);
  const leftColX = marginX + 10;
  const rightColX = width - marginX - 205;

  // Left: Ustadzah Pengasuh (manual signature)
  page.drawText('Telah diverifikasi oleh,', { x: leftColX, y: sigTop, font: serif, size: 9.8, color: ink });
  page.drawText('Ustadzah Pengasuh / Verifikator', { x: leftColX, y: sigTop - 13, font: serifBold, size: 9.8, color: ink });
  page.drawRectangle({
    x: leftColX,
    y: sigTop - 76,
    width: 175,
    height: 52,
    borderColor: rgb(0.84, 0.85, 0.83),
    borderWidth: 0.6,
  });
  page.drawText('(Tanda tangan basah & stempel)', { x: leftColX + 26, y: sigTop - 53, font: serifItalic, size: 7.8, color: rgb(0.58, 0.6, 0.58) });
  page.drawLine({ start: { x: leftColX, y: sigTop - 90 }, end: { x: leftColX + 175, y: sigTop - 90 }, thickness: 0.7, color: ink });
  page.drawText(
    sanitizePdfText(permit.verifikator_nama ?? '..................................................'),
    { x: leftColX, y: sigTop - 103, font: serifBold, size: 9.2, color: ink },
  );
  page.drawText(
    sanitizePdfText(permit.verifikasi_pada ? `Tanggal: ${formatDateId(permit.verifikasi_pada, true)}` : 'Tanggal: ................................'),
    { x: leftColX, y: sigTop - 115, font: serif, size: 8.2, color: muted },
  );

  // Right: Pimpinan Pondok (electronic internal signature — rendered ONLY because isApproved === true)
  const approvalDateText = `${PESANTREN_INFO.kota}, ${formatDateId(permit.disetujui_pada ?? permit.updated_at)}`;
  page.drawText(sanitizePdfText(approvalDateText), { x: rightColX, y: sigTop, font: serif, size: 9.8, color: ink });
  page.drawText('Pimpinan Pondok Pesantren', { x: rightColX, y: sigTop - 13, font: serifBold, size: 9.8, color: ink });

  // Electronic internal signature calligraphy stroke (SVG path)
  const sigY = sigTop - 22;
  page.drawSvgPath(
    'M 4 38 C 12 10, 26 4, 34 22 C 40 36, 30 46, 22 42 C 16 39, 28 24, 46 24 C 58 24, 54 40, 66 36 C 78 32, 84 14, 92 14 C 98 14, 90 42, 102 38 C 114 34, 122 22, 134 26 C 142 29, 140 38, 154 34',
    {
      x: rightColX + 8,
      y: sigY,
      scale: 0.95,
      borderColor: emerald,
      borderWidth: 1.9,
    },
  );
  page.drawSvgPath('M 10 47 C 48 42, 102 41, 148 45', {
    x: rightColX + 8,
    y: sigY,
    scale: 0.95,
    borderColor: gold,
    borderWidth: 1.1,
  });

  page.drawText('Tanda tangan elektronik internal', { x: rightColX, y: sigTop - 75, font: serifItalic, size: 7.4, color: emerald });
  page.drawText(sanitizePdfText(`Disetujui: ${formatDateTimeWib(permit.disetujui_pada)}`), { x: rightColX, y: sigTop - 84, font: serif, size: 7.4, color: muted });
  page.drawLine({ start: { x: rightColX, y: sigTop - 90 }, end: { x: rightColX + 195, y: sigTop - 90 }, thickness: 0.7, color: ink });
  page.drawText(
    sanitizePdfText(permit.pimpinan_nama ?? 'Hj. Dr. Sulistya, M.Pd'),
    { x: rightColX, y: sigTop - 103, font: serifBold, size: 9.5, color: ink },
  );
  page.drawText('Digunakan atas persetujuan sistem IZINTRI', { x: rightColX, y: sigTop - 115, font: serif, size: 7.6, color: muted });

  // Gate tracking footer strip
  const gateY = 58;
  page.drawLine({ start: { x: marginX, y: gateY + 12 }, end: { x: width - marginX, y: gateY + 12 }, thickness: 0.5, color: hairline });
  const outInfo = permit.waktu_keluar ? formatDateTimeWib(permit.waktu_keluar) : '....................';
  const inInfo = permit.waktu_kembali ? formatDateTimeWib(permit.waktu_kembali) : '....................';
  page.drawText(sanitizePdfText(`Catatan Keluar: ${outInfo}    |    Catatan Kembali: ${inInfo}`), {
    x: marginX,
    y: gateY - 2,
    font: serif,
    size: 8.2,
    color: muted,
  });
  page.drawText('Dokumen resmi IZINTRI', {
    x: width - marginX - 92,
    y: gateY - 2,
    font: serifItalic,
    size: 8,
    color: muted,
  });

  return pdfDoc.save();
}

export async function buildReportPdf(report: ReportData, filterLabel: string, actorName: string): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Laporan Perizinan Santri - IZINTRI');
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const emerald = rgb(0.043, 0.231, 0.169);
  const ink = rgb(0.11, 0.13, 0.12);
  const muted = rgb(0.38, 0.4, 0.39);
  const lineColor = rgb(0.84, 0.86, 0.83);

  // Landscape A4
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const margin = 40;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 44;

  page.drawText(PESANTREN_INFO.nama, { x: margin, y, font: fontBold, size: 12, color: emerald });
  y -= 16;
  page.drawText('LAPORAN REKAPITULASI PERIZINAN & KEPULANGAN SANTRI', { x: margin, y, font: fontBold, size: 10.5, color: ink });
  y -= 14;
  page.drawText(
    sanitizePdfText(`Periode/Filter: ${filterLabel}  |  Dicetak oleh: ${actorName}  |  ${formatDateTimeWib(new Date().toISOString())}`),
    { x: margin, y, font, size: 8.5, color: muted },
  );
  y -= 10;
  page.drawLine({ start: { x: margin, y }, end: { x: pageWidth - margin, y }, thickness: 1.5, color: emerald });

  // Summary strip
  y -= 24;
  const stats = [
    ['Total Pengajuan', String(report.summary.total)],
    ['Disetujui', String(report.summary.disetujui)],
    ['Ditolak', String(report.summary.ditolak)],
    ['Terlaksana (Selesai)', String(report.summary.terlaksana)],
    ['Belum Selesai', String(report.summary.belum_selesai)],
    ['Terlambat', String(report.summary.terlambat)],
  ];
  const colW = (pageWidth - margin * 2) / stats.length;
  stats.forEach(([label, val], idx) => {
    const x = margin + idx * colW;
    page.drawText(label, { x, y, font, size: 8, color: muted });
    page.drawText(val, { x, y: y - 16, font: fontBold, size: 16, color: emerald });
  });

  y -= 34;
  const cols = [
    { label: 'No', x: margin, w: 24 },
    { label: 'No. Surat', x: margin + 26, w: 112 },
    { label: 'Nama Santri', x: margin + 142, w: 125 },
    { label: 'Asrama / Kamar', x: margin + 270, w: 96 },
    { label: 'Alasan', x: margin + 370, w: 115 },
    { label: 'Pulang - Kembali', x: margin + 490, w: 115 },
    { label: 'Keputusan', x: margin + 610, w: 68 },
    { label: 'Status Akhir', x: margin + 682, w: 80 },
  ];

  const drawTableHeader = () => {
    page.drawRectangle({ x: margin, y: y - 16, width: pageWidth - margin * 2, height: 18, color: rgb(0.94, 0.96, 0.94) });
    for (const c of cols) {
      page.drawText(c.label, { x: c.x + 2, y: y - 11, font: fontBold, size: 8, color: emerald });
    }
    y -= 22;
  };

  drawTableHeader();

  const trunc = (s: string, maxChars: number) => {
    const safe = sanitizePdfText(s);
    return safe.length > maxChars ? `${safe.slice(0, maxChars - 1)}.` : safe;
  };

  report.rows.forEach((r, idx) => {
    if (y < 48) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 40;
      drawTableHeader();
    }
    const vals = [
      String(idx + 1),
      r.nomor_surat ?? '-',
      trunc(r.student_nama, 24),
      trunc(`${r.student_asrama.replace('Asrama ', '')} / ${r.student_kamar}`, 18),
      trunc(r.kategori_alasan, 22),
      `${formatDateId(r.tanggal_pulang, true)} - ${formatDateId(r.tanggal_rencana_kembali, true)}`,
      r.keputusan,
      r.status.replace(/_/g, ' '),
    ];
    cols.forEach((c, ci) => {
      page.drawText(sanitizePdfText(vals[ci]), { x: c.x + 2, y: y - 8, font, size: 7.4, color: ink });
    });
    page.drawLine({ start: { x: margin, y: y - 13 }, end: { x: pageWidth - margin, y: y - 13 }, thickness: 0.4, color: lineColor });
    y -= 16;
  });

  return pdfDoc.save();
}
