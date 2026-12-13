/**
 * Backend PPDB Pesantren Kreatif Sukamakmur
 * Google Sheets + upload berkas ke Google Drive (video disimpan sebagai Blob)
 * v5
 */
const SHEET_ID = "1vfKvba-6XGfBKoRIdrIOvNj-z4QNhUmkr-zshMBWgnI";
const DRIVE_FOLDER_ID = "1q65mc2Pnm4C2VDL3YSVe4MuA81ehWtpN";
const DRIVE_FOLDER_NAME = "Berkas PPDB Sukamakmur 2027-2028";
const DEBUG = false;
const SHEET = "Pendaftar_2027";
const PREFIX = "PSB-2027-";


// Berkas berisi KTP, SKTM, dan foto rumah: default PRIVAT (hanya akun pemilik/panitia yang dibagikan folder).
// Ubah ke true hanya jika semua panitia perlu membuka tautan tanpa dibagikan akses.
const SHARE_LINK = false;

const MAX_FILE_MB = 5;        // dokumen dan foto
const MAX_VIDEO_MB = 25;      // video (ukuran asli, sebelum base64)
const PENGHASILAN = ["Kurang dari Rp1.000.000", "Rp1.000.000 - Rp2.000.000", "Rp2.000.000 - Rp5.000.000", "Rp5.000.000 - Rp10.000.000", "Lebih dari Rp10.000.000"];

const DOC_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" };
const VIDEO_TYPES = { "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm", "video/3gpp": ".3gp", "video/x-matroska": ".mkv" };

const HEAD = [
  "No Pendaftaran", "Waktu", "Nama", "NIK", "Jenis Kelamin", "Jenjang",
  "Tempat Lahir", "Tanggal Lahir", "Alamat", "Ayah", "Ibu", "Pekerjaan Ortu", "Penghasilan Ortu",
  "WhatsApp", "Email", "Sekolah Asal", "Tahun Lulus", "Hafalan (Juz)", "Catatan",
  "Folder Drive", "Scan KTP Ortu", "Surat Ket. Sekolah/SKL", "SKTM",
  "Foto Rumah (Depan)", "Foto Rumah (Tengah)", "Foto Rumah (Dapur)",
  "Video Bacaan Al-Qur'an", "Status"
];
const COL_FOLDER = HEAD.indexOf("Folder Drive") + 1;   // 8 kolom berkas berurutan sampai Video
const COL_STATUS = HEAD.length;

function sheet_() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Script belum terhubung ke Google Sheets.");
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight("bold").setBackground("#0e5a68").setFontColor("#fff");
    sh.getRange("D:D").setNumberFormat("@");   // NIK sebagai teks
    sh.getRange("N:N").setNumberFormat("@");   // WhatsApp sebagai teks
  }
  return sh;
}

function getRootFolder_() {
  if (DRIVE_FOLDER_ID) return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const it = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function share_(item) {
  if (SHARE_LINK) item.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
}

// Decode base64 -> Blob (aman: whitelist tipe, batas ukuran, awalan data: dibuang)
function toBlob_(f, allowed, maxMb, prefix, label) {
  const raw = String(f.data).replace(/^data:[^;]+;base64,/, "");
  const bytes = Utilities.base64Decode(raw);
  if (bytes.length > maxMb * 1024 * 1024) throw new Error(label + " melebihi " + maxMb + " MB.");
  const mime = String(f.type || "").toLowerCase();
  if (!allowed[mime]) throw new Error("Format " + label + " tidak didukung.");
  return Utilities.newBlob(bytes, mime, prefix + allowed[mime]);
}

function saveFile_(folder, f, prefix, label) {
  if (!f || !f.data) return "";
  const file = folder.createFile(toBlob_(f, DOC_TYPES, MAX_FILE_MB, prefix, label));
  share_(file);
  return file.getUrl();
}

// Video disimpan sebagai Blob bertipe video/* dan ekstensi sesuai MIME
function saveVideoBlob_(folder, f, prefix) {
  if (!f || !f.data) return "";
  const blob = toBlob_(f, VIDEO_TYPES, MAX_VIDEO_MB, prefix, "video");
  const file = folder.createFile(blob);
  share_(file);
  return file.getUrl();
}

const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const clean_ = (v, n) => {
  let s = String(v == null ? "" : v).trim().slice(0, n || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;   // cegah formula injection
};

function doPost(e) {
  let sh, row, no, folder;
  const d = (() => { try { return JSON.parse(e.postData.contents); } catch (x) { return null; } })();
  if (!d) return json_({ ok: false, error: "Data tidak terbaca." });
  if (d.website) return json_({ ok: true, no: "-" });   // honeypot

  if (!/^\d{16}$/.test(d.nik || "")) return json_({ ok: false, error: "NIK tidak valid." });
  if (!d.nama || !d.wa) return json_({ ok: false, error: "Data wajib belum lengkap." });
  if (d.jk !== "Laki-laki") return json_({ ok: false, error: "Pendaftaran hanya untuk santri laki-laki." });
  if (d.jenjang !== "MA") return json_({ ok: false, error: "Jenjang yang dibuka hanya MA." });
  if (PENGHASILAN.indexOf(d.penghasilan) < 0) return json_({ ok: false, error: "Pilih penghasilan orang tua." });

  // TAHAP 1 (dikunci, cepat): cek NIK ganda, buat nomor, simpan data teks, buat folder
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    sh = sheet_();
    const last = sh.getLastRow();
    if (last > 1) {
      const niks = sh.getRange(2, 4, last - 1, 1).getValues().flat().map(String);
      if (niks.includes(d.nik)) return json_({ ok: false, error: "NIK ini sudah terdaftar. Gunakan menu Cek status." });
    }
    no = PREFIX + String(last).padStart(4, "0");
    const safeNama = String(d.nama).replace(/[^a-zA-Z0-9\s]/g, "").trim().slice(0, 40) || "Santri";
    folder = getRootFolder_().createFolder(no + " - " + safeNama);
    share_(folder);

    const link = String(d.video_link || "").trim();
    const videoLink = /^https?:\/\//i.test(link) ? link.slice(0, 300) : "";

    sh.appendRow([
      no, new Date(), clean_(d.nama, 80), String(d.nik), d.jk, d.jenjang,
      clean_(d.tempat_lahir, 40), clean_(d.tgl_lahir, 10), clean_(d.alamat, 250),
      clean_(d.ayah, 80), clean_(d.ibu, 80), clean_(d.pekerjaan, 60), d.penghasilan,
      String(d.wa).replace(/\D/g, "").slice(0, 16), clean_(d.email, 80),
      clean_(d.sekolah, 80), clean_(d.lulus, 4), clean_(d.juz, 2), clean_(d.catatan, 300),
      folder.getUrl(), "", "", "", "", "", "", (d.metode_video === "upload" ? "" : videoLink),
      "Mengunggah berkas"
    ]);
    row = sh.getLastRow();
  } catch (err) {
    return json_({ ok: false, error: "Server sibuk, coba lagi." + (DEBUG ? " [" + err.message + "]" : "") });
  } finally {
    lock.releaseLock();
  }

  // TAHAP 2 (tanpa kunci): unggah berkas yang berat, pendaftar lain tidak tertahan
  try {
    const f = d.files || {};
    const urls = [
      folder.getUrl(),
      saveFile_(folder, f.file_ktp,     no + "_KTP_Ortu",          "scan KTP"),
      saveFile_(folder, f.file_sekolah, no + "_Surat_Sekolah_SKL", "surat sekolah"),
      saveFile_(folder, f.file_sktm,    no + "_SKTM",              "SKTM"),
      saveFile_(folder, f.foto_depan,   no + "_Rumah_Depan",       "foto rumah"),
      saveFile_(folder, f.foto_tengah,  no + "_Rumah_Tengah",      "foto rumah"),
      saveFile_(folder, f.foto_dapur,   no + "_Rumah_Dapur",       "foto rumah"),
      d.metode_video === "upload" ? saveVideoBlob_(folder, f.file_video, no + "_Video_Bacaan")
                                  : sh.getRange(row, COL_STATUS - 1).getValue()
    ];
    sh.getRange(row, COL_FOLDER, 1, urls.length).setValues([urls]);
    sh.getRange(row, COL_STATUS).setValue("Menunggu verifikasi");
    return json_({ ok: true, no: no });
  } catch (err) {
    sh.getRange(row, COL_STATUS).setValue("Berkas gagal diunggah: " + String(err.message).slice(0, 100));
    return json_({ ok: false, error: "Data tersimpan dengan nomor " + no + ", tetapi berkas gagal diunggah. Hubungi panitia." + (DEBUG ? " [" + err.message + "]" : "") });
  }
}

function lookup_(e) {
  if (e.parameter && e.parameter.cek) {
    const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    return json_({ versi: "v5", sheets_terhubung: !!ss, nama_sheets: ss ? ss.getName() : null });
  }
  const no = String((e.parameter && e.parameter.no) || "").trim().toUpperCase();
  if (!no) return json_({ ok: false, error: "Nomor kosong." });
  const rows = sheet_().getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toUpperCase() === no)
      return json_({ ok: true, nama: rows[i][2], jenjang: rows[i][5], status: rows[i][COL_STATUS - 1] });
  }
  return json_({ ok: false, error: "Nomor pendaftaran tidak ditemukan." });
}

// Pembungkus: error di dalam skrip dikembalikan sebagai JSON (bukan halaman error tanpa CORS)
function doGet(e) {
  try { return lookup_(e); }
  catch (err) { return json_({ ok: false, error: "Gagal membaca data." + (DEBUG ? " [" + err.message + "]" : "") }); }
}