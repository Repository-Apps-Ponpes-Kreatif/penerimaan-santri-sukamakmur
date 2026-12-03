/**
 * Backend PPDB + Auto Upload ke Google Drive (id diambil dari url)
 */

const SHEET_ID = "";   // Isi ID Spreadsheet HANYA jika script dibuat standalone
const DRIVE_FOLDER_ID = ""; // Opsional: Isi ID folder induk di Google Drive (kosongkan agar dibuat otomatis)
const DRIVE_FOLDER_NAME = "Berkas PPDB Sukamakmur 2027-2028";
const DEBUG = true;
const SHEET = "Pendaftar_2027";
const PREFIX = "PSB-2027-";

const HEAD = [
  "No Pendaftaran", "Waktu", "Nama", "NIK", "Jenis Kelamin", "Jenjang",
  "Tempat Lahir", "Tanggal Lahir", "Alamat", "Ayah", "Ibu", "Pekerjaan Ortu",
  "WhatsApp", "Email", "Sekolah Asal", "Tahun Lulus", "Hafalan (Juz)", "Catatan",
  "Folder Drive", "Scan KTP Ortu", "Surat Ket. Sekolah/SKL", "SKTM",
  "Foto Rumah (Depan)", "Foto Rumah (Tengah)", "Foto Rumah (Dapur)",
  "Video Bacaan Al-Qur'an", "Status"
];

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
    sh.getRange("M:M").setNumberFormat("@");   // WA sebagai teks
  }
  return sh;
}

function getRootFolder_() {
  if (DRIVE_FOLDER_ID) return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveBase64File_(folder, fileObj, customPrefix) {
  if (!fileObj || !fileObj.data) return "";
  const bytes = Utilities.base64Decode(fileObj.data);
  const extMatch = String(fileObj.name || "").match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? "." + extMatch[1] : "";
  const fileName = customPrefix + ext;
  const blob = Utilities.newBlob(bytes, fileObj.type || "application/octet-stream", fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const clean_ = (v, n) => {
  let s = String(v == null ? "" : v).trim().slice(0, n || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    const d = JSON.parse(e.postData.contents);
    if (d.website) return json_({ ok: true, no: "-" }); // honeypot
    if (!/^\d{16}$/.test(d.nik || "")) return json_({ ok: false, error: "NIK tidak valid." });
    if (!d.nama || !d.wa || !d.jenjang) return json_({ ok: false, error: "Data wajib belum lengkap." });

    const sh = sheet_();
    const last = sh.getLastRow();
    if (last > 1) {
      const niks = sh.getRange(2, 4, last - 1, 1).getValues().flat().map(String);
      if (niks.includes(d.nik)) return json_({ ok: false, error: "NIK ini sudah terdaftar. Gunakan menu Cek status." });
    }

    const no = PREFIX + String(last).padStart(4, "0");
    const safeNama = String(d.nama).replace(/[^a-zA-Z0-9\s]/g, "").trim().slice(0, 40);

    // Buat sub-folder khusus per pendaftar di Google Drive
    const rootFolder = getRootFolder_();
    const subFolder = rootFolder.createFolder(`${no} - ${safeNama}`);
    subFolder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const files = d.files || {};
    const urlKtp     = saveBase64File_(subFolder, files.file_ktp,     `${no}_KTP_Ortu`);
    const urlSekolah = saveBase64File_(subFolder, files.file_sekolah, `${no}_Surat_Sekolah_SKL`);
    const urlSktm    = saveBase64File_(subFolder, files.file_sktm,    `${no}_SKTM`);
    const urlDepan   = saveBase64File_(subFolder, files.foto_depan,   `${no}_Rumah_Depan`);
    const urlTengah  = saveBase64File_(subFolder, files.foto_tengah,  `${no}_Rumah_Tengah`);
    const urlDapur   = saveBase64File_(subFolder, files.foto_dapur,   `${no}_Rumah_Dapur`);

    // Video: bisa dari upload langsung ke Drive atau link Google Drive yang ditempel user
    let urlVideo = "";
    if (d.metode_video === "upload" && files.file_video) {
      urlVideo = saveBase64File_(subFolder, files.file_video, `${no}_Video_Bacaan`);
    } else {
      urlVideo = clean_(d.video_link, 300);
    }

    sh.appendRow([
      no, new Date(), clean_(d.nama, 80), String(d.nik), clean_(d.jk, 12), clean_(d.jenjang, 5),
      clean_(d.tempat_lahir, 40), clean_(d.tgl_lahir, 10), clean_(d.alamat, 250),
      clean_(d.ayah, 80), clean_(d.ibu, 80), clean_(d.pekerjaan, 60),
      String(d.wa).replace(/\D/g, "").slice(0, 16), clean_(d.email, 80),
      clean_(d.sekolah, 80), clean_(d.lulus, 4), clean_(d.juz, 2), clean_(d.catatan, 300),
      subFolder.getUrl(), urlKtp, urlSekolah, urlSktm, urlDepan, urlTengah, urlDapur, urlVideo,
      "Menunggu verifikasi"
    ]);

    return json_({ ok: true, no: no });
  } catch (err) {
    return json_({ ok: false, error: "Gagal memproses pendaftaran." + (DEBUG ? " [" + err.message + "]" : "") });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  if (e.parameter && e.parameter.cek) {
    try {
      const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
      return json_({ versi: "v4-drive", sheets_terhubung: !!ss, nama_sheets: ss ? ss.getName() : null });
    } catch (err) {
      return json_({ versi: "v4-drive", sheets_terhubung: false, error: String(err.message) });
    }
  }
  const no = String((e.parameter && e.parameter.no) || "").trim().toUpperCase();
  if (!no) return json_({ ok: false, error: "Nomor kosong." });
  const sh = sheet_();
  const rows = sh.getDataRange().getValues();
  const statusColIndex = HEAD.length - 1; // Kolom "Status" paling akhir
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toUpperCase() === no) {
      return json_({ ok: true, nama: rows[i][2], jenjang: rows[i][5], status: rows[i][statusColIndex] });
    }
  }
  return json_({ ok: false, error: "Nomor pendaftaran tidak ditemukan." });
}