/**
 * Backend PPDB: Google Apps Script yang terikat ke Google Sheets.
 * Data pendaftaran disimpan cepat ke Sheets; berkas diunggah menyusul ke Google Drive.
 * Cara pasang ada di README.md.
 */
const SHEET_ID = "1vfKvba-6XGfBKoRIdrIOvNj-z4QNhUmkr-zshMBWgnI";
const DRIVE_FOLDER_ID = "1q65mc2Pnm4C2VDL3YSVe4MuA81ehWtpN";
const DRIVE_FOLDER_NAME = "Berkas PPDB Sukamakmur 2027-2028";
const DEBUG = false;
const SHEET = "Pendaftar_2027";
const PREFIX = "PSB-2027-";
const PENGHASILAN = ["Kurang dari Rp1.000.000", "Rp1.000.000 - Rp2.000.000", "Rp2.000.000 - Rp5.000.000", "Rp5.000.000 - Rp10.000.000", "Lebih dari Rp10.000.000"];

// Nama kolom berkas per field formulir
const FIELDS = {
  file_ktp: "KTP Ortu",
  file_sekolah: "Sekolah/SKL",
  file_sktm: "SKTM",
  foto_depan: "Rumah Depan",
  foto_tengah: "Rumah Tengah",
  foto_dapur: "Rumah Dapur",
  file_video: "Video Bacaan"
};

const HEAD = ["No Pendaftaran", "Waktu", "Nama", "NIK", "Jenis Kelamin", "Jenjang", "Tempat Lahir", "Tanggal Lahir",
  "Alamat", "Ayah", "Ibu", "Pekerjaan Ortu", "Penghasilan Ortu", "WhatsApp", "Email", "Sekolah Asal", "Tahun Lulus", "Hafalan (Juz)", "Catatan",
  "Folder Berkas", ...Object.keys(FIELDS).map(k => FIELDS[k]), "Status"];

function sheet_() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Script belum terhubung ke Google Sheets. Isi SHEET_ID atau buat script dari menu Ekstensi > Apps Script di dalam Sheets.");
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight("bold").setBackground("#0e5a68").setFontColor("#fff");
    sh.getRange("D:D").setNumberFormat("@");   // NIK sebagai teks
    sh.getRange("N:N").setNumberFormat("@");   // WA sebagai teks
  }
  return sh;
}

// Pastikan sheet lama (tanpa kolom berkas) ikut mendapat header baru di ujungnya
function ensureHeaders_(sh) {
  const lastCol = Math.max(sh.getLastColumn(), 1);
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const missing = HEAD.filter(h => headers.indexOf(h) < 0);
  if (missing.length) {
    sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    sh.getRange(1, 1, 1, headers.length + missing.length).setFontWeight("bold").setBackground("#0e5a68").setFontColor("#fff");
  }
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}

function getRootFolder_() {
  if (DRIVE_FOLDER_ID) return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const clean_ = (v, n) => {
  let s = String(v == null ? "" : v).trim().slice(0, n || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;  // cegah formula injection
};

/**
 * Unggah satu berkas milik pendaftar ke Drive, lalu tulis link-nya di baris sheet.
 * Payload: { action:"upload", no, field, name, type, data (base64) }
 */
function upload_(d) {
  const no = String(d.no || "").trim().toUpperCase();
  const label = FIELDS[d.field];
  if (!no || no.indexOf(PREFIX) !== 0) return json_({ ok: false, error: "Nomor pendaftaran tidak valid." });
  if (!label) return json_({ ok: false, error: "Jenis berkas tidak dikenal." });
  const data = String(d.data || "");
  if (!data) return json_({ ok: false, error: "Berkas kosong." });
  if (data.length > 35 * 1024 * 1024) return json_({ ok: false, error: "Berkas terlalu besar (maksimal ±25 MB)." });

  const sh = sheet_();
  const headers = ensureHeaders_(sh);
  const rows = sh.getDataRange().getValues();
  const cNo = headers.indexOf("No Pendaftaran"), cNama = headers.indexOf("Nama"), cFolder = headers.indexOf("Folder Berkas"), cTarget = headers.indexOf(label);
  if (cTarget < 0) return json_({ ok: false, error: "Kolom berkas belum siap di sheet." });

  let row = -1, nama = "";
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][cNo]).toUpperCase() === no) { row = i + 1; nama = String(rows[i][cNama] || ""); break; }
  }
  if (row < 0) return json_({ ok: false, error: "Nomor pendaftaran tidak ditemukan." });
  if (rows[row - 1][cTarget]) return json_({ ok: true, url: rows[row - 1][cTarget] }); // sudah pernah terunggah

  // Folder khusus per pendaftar
  const root = getRootFolder_();
  const safeNama = nama.replace(/[^a-zA-Z0-9\s]/g, "").trim().slice(0, 40);
  const folderName = no + (safeNama ? " - " + safeNama : "");
  const it = root.getFoldersByName(folderName);
  const folder = it.hasNext() ? it.next() : root.createFolder(folderName);

  // Nama berkas deterministik agar percobaan ulang tidak menggandakan file
  const extMatch = String(d.name || "").match(/\.([a-zA-Z0-9]+)$/);
  const fileName = no + "_" + label.replace(/[^a-zA-Z0-9]+/g, "_") + (extMatch ? "." + extMatch[1].toLowerCase() : "");
  const existing = folder.getFilesByName(fileName);
  let file;
  if (existing.hasNext()) {
    file = existing.next();
  } else {
    const blob = Utilities.newBlob(Utilities.base64Decode(data), String(d.type || "application/octet-stream"), fileName);
    file = folder.createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
  }

  // Kunci singkat hanya saat menulis ke sheet
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (cFolder >= 0 && !sh.getRange(row, cFolder + 1).getValue()) sh.getRange(row, cFolder + 1).setValue(folder.getUrl());
    sh.getRange(row, cTarget + 1).setValue(file.getUrl());
  } finally {
    lock.releaseLock();
  }
  return json_({ ok: true, url: file.getUrl() });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); }
  catch (err) { return json_({ ok: false, error: "Format data tidak valid." }); }

  // Jalur cepat: data pendaftaran dulu; berkas menyusul lewat aksi upload
  if (d.action === "upload") {
    try { return upload_(d); }
    catch (err) { return json_({ ok: false, error: "Gagal mengunggah berkas." + (DEBUG ? " [" + err.message + "]" : "") }); }
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (d.website) return json_({ ok: true, no: "-" });                  // honeypot anti-bot
    if (!/^\d{16}$/.test(d.nik || "")) return json_({ ok: false, error: "NIK tidak valid." });
    if (!d.nama || !d.wa) return json_({ ok: false, error: "Data wajib belum lengkap." });
    if (d.jk !== "Laki-laki") return json_({ ok: false, error: "Pendaftaran hanya untuk santri laki-laki." });
    if (d.jenjang !== "MA") return json_({ ok: false, error: "Jenjang yang dibuka hanya MA." });
    if (PENGHASILAN.indexOf(d.penghasilan) < 0) return json_({ ok: false, error: "Pilih penghasilan orang tua." });

    const sh = sheet_();
    const last = sh.getLastRow();
    if (last > 1) {
      const niks = sh.getRange(2, 4, last - 1, 1).getValues().flat().map(String);
      if (niks.includes(d.nik)) return json_({ ok: false, error: "NIK ini sudah terdaftar. Gunakan menu Cek status." });
    }
    const no = PREFIX + String(last).padStart(4, "0");   // baris 2 -> 0001
    const headers = ensureHeaders_(sh);
    const values = {
      "No Pendaftaran": no, "Waktu": new Date(), "Nama": clean_(d.nama, 80), "NIK": String(d.nik),
      "Jenis Kelamin": clean_(d.jk, 12), "Jenjang": clean_(d.jenjang, 5), "Tempat Lahir": clean_(d.tempat_lahir, 40),
      "Tanggal Lahir": clean_(d.tgl_lahir, 10), "Alamat": clean_(d.alamat, 250), "Ayah": clean_(d.ayah, 80),
      "Ibu": clean_(d.ibu, 80), "Pekerjaan Ortu": clean_(d.pekerjaan, 60), "Penghasilan Ortu": d.penghasilan,
      "WhatsApp": String(d.wa).replace(/\D/g, "").slice(0, 16), "Email": clean_(d.email, 80),
      "Sekolah Asal": clean_(d.sekolah, 80), "Tahun Lulus": clean_(d.lulus, 4), "Hafalan (Juz)": clean_(d.juz, 2),
      "Catatan": clean_(d.catatan, 300),
      // Video via link langsung disimpan sekarang; via upload diisi menyusul oleh upload_()
      "Video Bacaan": d.metode_video === "link" ? clean_(d.video_link, 300) : "",
      "Status": "Menunggu Persetujuan (Terima kasih telah melakukan pendaftaran. Saat ini data dan berkas pendaftaran Anda sedang dalam proses pemeriksaan oleh panitia. Silakan menunggu informasi hasil seleksi selanjutnya.)"
    };
    sh.appendRow(headers.map(h => (values[h] !== undefined ? values[h] : "")));
    return json_({ ok: true, no: no });
  } catch (err) {
    return json_({ ok: false, error: "Server sibuk, coba lagi." + (DEBUG ? " [" + err.message + "]" : "") });
  } finally {
    lock.releaseLock();
  }
}

// Cek status: hanya mengembalikan nama, jenjang, dan status (bukan data sensitif)
function lookup_(e) {
  // Diagnostik: buka URL/exec?cek=1 untuk memastikan versi aktif dan koneksi ke Sheets
  if (e.parameter && e.parameter.cek) {
    try {
      const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
      return json_({ versi: "v5-drive", sheets_terhubung: !!ss, nama_sheets: ss ? ss.getName() : null });
    } catch (err) { return json_({ versi: "v5-drive", sheets_terhubung: false, error: String(err.message) }); }
  }
  const no = String((e.parameter && e.parameter.no) || "").trim().toUpperCase();
  if (!no) return json_({ ok: false, error: "Nomor kosong." });
  const sh = sheet_();
  const rows = sh.getDataRange().getValues();
  const headers = rows[0].map(String);
  const cNo = headers.indexOf("No Pendaftaran"), cNama = headers.indexOf("Nama"),
    cJenjang = headers.indexOf("Jenjang"), cStatus = headers.indexOf("Status");
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][cNo]).toUpperCase() === no)
      return json_({ ok: true, nama: rows[i][cNama], jenjang: rows[i][cJenjang], status: rows[i][cStatus] });
  }
  return json_({ ok: false, error: "Nomor pendaftaran tidak ditemukan." });
}

// Pembungkus: error di dalam skrip dikembalikan sebagai JSON (bukan halaman error HTML tanpa CORS)
function doGet(e) {
  try { return lookup_(e); }
  catch (err) { return json_({ ok: false, error: "Gagal membaca data." + (DEBUG ? " [" + err.message + "]" : "") }); }
}
