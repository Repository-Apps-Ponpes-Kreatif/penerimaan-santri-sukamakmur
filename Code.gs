/**
 * Backend PPDB: Google Apps Script yang terikat ke Google Sheets.
 * Cara pasang ada di README.md.
 */
const SHEET = "Pendaftar";
const PREFIX = "PSB-2027-";
const HEAD = ["No Pendaftaran", "Waktu", "Nama", "NIK", "Jenis Kelamin", "Jenjang", "Tempat Lahir", "Tanggal Lahir",
  "Alamat", "Ayah", "Ibu", "Pekerjaan Ortu", "WhatsApp", "Email", "Sekolah Asal", "Tahun Lulus", "Hafalan (Juz)", "Catatan", "Status"];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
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

const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const clean_ = (v, n) => {
  let s = String(v == null ? "" : v).trim().slice(0, n || 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;  // cegah formula injection
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const d = JSON.parse(e.postData.contents);
    if (d.website) return json_({ ok: true, no: "-" });                  // honeypot anti-bot
    if (!/^\d{16}$/.test(d.nik || "")) return json_({ ok: false, error: "NIK tidak valid." });
    if (!d.nama || !d.wa || !d.jenjang) return json_({ ok: false, error: "Data wajib belum lengkap." });

    const sh = sheet_();
    const last = sh.getLastRow();
    if (last > 1) {
      const niks = sh.getRange(2, 4, last - 1, 1).getValues().flat().map(String);
      if (niks.includes(d.nik)) return json_({ ok: false, error: "NIK ini sudah terdaftar. Gunakan menu Cek status." });
    }
    const no = PREFIX + String(last).padStart(4, "0");   // baris 2 -> 0001
    sh.appendRow([no, new Date(), clean_(d.nama, 80), "'" + d.nik, clean_(d.jk, 12), clean_(d.jenjang, 5),
      clean_(d.tempat_lahir, 40), clean_(d.tgl_lahir, 10), clean_(d.alamat, 250), clean_(d.ayah, 80), clean_(d.ibu, 80),
      clean_(d.pekerjaan, 60), "'" + clean_(d.wa, 16), clean_(d.email, 80), clean_(d.sekolah, 80), clean_(d.lulus, 4),
      clean_(d.juz, 2), clean_(d.catatan, 300), "Menunggu verifikasi"]);
    return json_({ ok: true, no: no });
  } catch (err) {
    return json_({ ok: false, error: "Server sibuk, coba lagi." });
  } finally {
    lock.releaseLock();
  }
}

// Cek status: hanya mengembalikan nama, jenjang, dan status (bukan data sensitif)
function doGet(e) {
  const no = String((e.parameter && e.parameter.no) || "").trim().toUpperCase();
  if (!no) return json_({ ok: false, error: "Nomor kosong." });
  const rows = sheet_().getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).toUpperCase() === no)
      return json_({ ok: true, nama: rows[i][2], jenjang: rows[i][5], status: rows[i][18] });
  }
  return json_({ ok: false, error: "Nomor pendaftaran tidak ditemukan." });
}
