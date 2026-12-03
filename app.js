/* ===== PENGATURAN: ubah di sini saja ===== */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx-wz1YfEWU2XxMGhETkPktWnZ-W1Op2qe38rM6ezCHQhVk9D59B5twkG5UL8dx7aE/exec",
  TAHUN_AJARAN: "2027/2028",
  WA_PANITIA: "625691228095",
  JADWAL: [
    ["Gelombang 1", "1 Jan – 28 Feb 2027"],
    ["Gelombang 2", "1 Mar – 30 Apr 2027"],
    ["Tes & wawancara", "Mei 2027"],
    ["Pengumuman", "Juni 2027"]
  ]
};
/* ======================================== */

const $ = (s, r = document) => r.querySelector(s);
const form = $("#form"), steps = [...form.querySelectorAll(".step")], bars = [...form.querySelectorAll(".progress li")];
const msg = $("#msg"), prev = $("#prev"), next = $("#next"), kirim = $("#kirim");
let cur = 0, last = null;

$("#tahunAjaran").textContent = "Penerimaan Santri Baru " + CONFIG.TAHUN_AJARAN;
$("#waLink").href = "https://wa.me/" + CONFIG.WA_PANITIA;
$("#jadwal").innerHTML = CONFIG.JADWAL.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("");

function show(i) {
  cur = i;
  steps.forEach((s, n) => s.classList.toggle("on", n === i));
  bars.forEach((b, n) => b.classList.toggle("on", n <= i));
  prev.hidden = i === 0;
  next.hidden = i === steps.length - 1;
  kirim.hidden = i !== steps.length - 1;
  msg.textContent = "";
  form.scrollIntoView({ block: "start" });
}

// Toggle input video (Link Google Drive vs Upload File)
const metodeVideo = $("#metodeVideo");
const boxVideoLink = $("#boxVideoLink"), boxVideoUpload = $("#boxVideoUpload");
const videoLink = $("#videoLink"), fileVideo = $("#fileVideo");

metodeVideo.addEventListener("change", () => {
  const isLink = metodeVideo.value === "link";
  boxVideoLink.hidden = !isLink;
  boxVideoUpload.hidden = isLink;
  videoLink.required = isLink;
  fileVideo.required = !isLink;
  if (isLink) fileVideo.value = "";
  else videoLink.value = "";
});

// Validasi tiap langkah
const rules = {
  nik: v => /^\d{16}$/.test(v) || "NIK harus 16 digit angka.",
  wa: v => /^(0|62|\+62)8\d{7,12}$/.test(v.replace(/[\s-]/g, "")) || "Nomor WhatsApp tidak valid. Contoh: 08123456789.",
  lulus: v => (/^\d{4}$/.test(v) && v >= 2000 && v <= 2100) || "Tahun lulus harus 4 digit.",
  juz: v => v === "" || (/^\d{1,2}$/.test(v) && v <= 30) || "Hafalan juz antara 0 sampai 30.",
  tgl_lahir: v => (v && v < new Date().toISOString().slice(0, 10)) || "Tanggal lahir tidak valid.",
  email: v => v === "" || /^\S+@\S+\.\S+$/.test(v) || "Format email tidak valid.",
  video_link: v => !videoLink.required || /^https?:\/\/(drive|docs)\.google\.com\/.+/.test(v) || "Masukkan tautan Google Drive yang valid (https://drive.google.com/...)."
};

function check(i) {
  for (const el of steps[i].querySelectorAll("input,select,textarea")) {
    el.classList.remove("bad");
    let err = "";

    if (el.type === "file") {
      const f = el.files[0];
      if (el.required && !f) {
        err = "Pilih berkas yang wajib diunggah.";
      } else if (f) {
        const maxMB = el.name === "file_video" ? 25 : 5;
        if (f.size > maxMB * 1024 * 1024) {
          err = `Ukuran file "${f.name}" melebihi batas maksimal ${maxMB} MB.`;
        }
      }
    } else {
      const v = el.type === "checkbox" ? el.checked : el.value.trim();
      if (el.required && !v) {
        err = el.type === "checkbox" ? "Centang pernyataan untuk melanjutkan." : "Lengkapi kolom yang wajib diisi.";
      } else if (rules[el.name]) {
        const r = rules[el.name](el.value.trim());
        if (r !== true) err = r;
      }
    }

    if (err) {
      el.classList.add("bad");
      el.focus();
      msg.textContent = err;
      return false;
    }
  }
  return true;
}

next.onclick = () => check(cur) && show(cur + 1);
prev.onclick = () => show(cur - 1);

// Simpan draf teks di perangkat (file tidak bisa disimpan di localStorage)
const KEY = "ppdb_draft";
try {
  const d = JSON.parse(localStorage.getItem(KEY) || "{}");
  for (const [k, v] of Object.entries(d)) {
    const el = form.elements[k];
    if (el && el.type !== "checkbox" && el.type !== "file") el.value = v;
  }
  metodeVideo.dispatchEvent(new Event("change"));
} catch (e) { }

form.addEventListener("input", () => {
  try {
    const d = {};
    new FormData(form).forEach((v, k) => {
      if (!(v instanceof File) && !["setuju", "website"].includes(k)) d[k] = v;
    });
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch (e) { }
});

// Helper baca file menjadi Base64
// function readFileBase64(file) {
//   return new Promise((resolve, reject) => {
//     if (!file) return resolve(null);
//     const reader = new FileReader();
//     reader.onload = () => {
//       const base64 = reader.result.split(",")[1];
//       resolve({ name: file.name, type: file.type || "application/octet-stream", data: base64 });
//     };
//     reader.onerror = () => reject(new Error("Gagal membaca file: " + file.name));
//     reader.readAsDataURL(file);
//   });
// }

function compressImageFile(file, maxWidth = 1280, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        blob => {
          if (!blob) return reject(new Error("Gagal mengompres gambar: " + file.name));
          const reader = new FileReader();
          reader.onload = () => {
            const base64 = reader.result.split(",")[1];
            const cleanName = file.name.replace(/\.[a-zA-Z0-9]+$/, ".jpg");
            resolve({ name: cleanName, type: "image/jpeg", data: base64 });
          };
          reader.onerror = () => reject(new Error("Gagal membaca hasil kompresi: " + file.name));
          reader.readAsDataURL(blob);
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("File gambar tidak dapat diproses: " + file.name));
    };
    img.src = url;
  });
}

async function readFileBase64(file) {
  if (!file) return null;
  if (file.type && file.type.startsWith("image/")) {
    return compressImageFile(file, 1280, 0.75);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(",")[1];
      resolve({ name: file.name, type: file.type || "application/octet-stream", data: base64 });
    };
    reader.onerror = () => reject(new Error("Gagal membaca file: " + file.name));
    reader.readAsDataURL(file);
  });
}

async function api(opts, qs = "") {
  if (CONFIG.API_URL.startsWith("PASTE")) throw new Error("API_URL belum diisi.");
  const res = await fetch(CONFIG.API_URL + qs, opts);
  return res.json();
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  for (let i = 0; i < steps.length; i++) if (!check(i)) return show(i), check(i);

  kirim.disabled = true;
  kirim.textContent = "Memproses berkas…";
  msg.textContent = "";

  try {
    const fd = new FormData(form);
    const data = {};
    for (const [k, v] of fd.entries()) {
      if (!(v instanceof File) && k !== "setuju") data[k] = v;
    }

    // Konversi file ke payload Base64
    const fileFields = ["file_ktp", "file_sekolah", "file_sktm", "foto_depan", "foto_tengah", "foto_dapur", "file_video"];
    data.files = {};
    for (const field of fileFields) {
      const inputEl = form.elements[field];
      if (inputEl && inputEl.files && inputEl.files[0]) {
        data.files[field] = await readFileBase64(inputEl.files[0]);
      }
    }

    kirim.textContent = "Mengunggah ke server…";
    const r = await api({
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(data)
    });

    if (!r.ok) throw new Error(r.error || "Gagal menyimpan data.");
    last = { ...data, no: r.no, waktu: new Date().toLocaleString("id-ID") };
    localStorage.removeItem(KEY);
    form.hidden = true;
    $("#sukses").hidden = false;
    $("#nomor").textContent = r.no;
    $("#sukses").scrollIntoView();
  } catch (err) {
    msg.textContent = err.message || "Koneksi bermasalah atau file terlalu besar. Coba lagi.";
  } finally {
    kirim.disabled = false;
    kirim.textContent = "Kirim pendaftaran";
  }
});

// Cetak bukti pendaftaran
$("#cetak").onclick = () => {
  if (!last) return window.print();
  const old = $("#bukti"); if (old) old.remove();
  const d = document.createElement("div");
  d.id = "bukti";
  d.innerHTML = `<p>Nama: <b>${esc(last.nama)}</b></p><p>Jenjang: ${esc(last.jenjang)}</p><p>Dikirim: ${esc(last.waktu)}</p>`;
  $("#sukses").insertBefore(d, $("#sukses .cta"));
  window.print();
};

$("#baru").onclick = () => {
  form.reset();
  metodeVideo.dispatchEvent(new Event("change"));
  form.hidden = false;
  $("#sukses").hidden = true;
  show(0);
};

// Cek status
$("#cek").addEventListener("submit", async e => {
  e.preventDefault();
  const out = $("#hasil"), no = e.target.no.value.trim().toUpperCase();
  out.className = "msg"; out.textContent = "";
  if (!no) { out.textContent = "Masukkan nomor pendaftaran."; return; }
  out.textContent = "Mencari…";
  try {
    const r = await api({}, "?no=" + encodeURIComponent(no));
    if (!r.ok) throw new Error(r.error || "Nomor tidak ditemukan.");
    out.className = "msg good";
    out.textContent = `${r.nama} (${r.jenjang}): ${r.status}`;
  } catch (err) { out.textContent = err.message || "Koneksi bermasalah."; }
});

// ===== GENERATOR TEMPLATE SURAT (.DOC) =====
function downloadDoc(filename, htmlBody) {
  const fullHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><title>${filename}</title>
    <style>body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.5;margin:2cm;} h3{text-align:center;text-decoration:underline;margin-bottom:2px;} .sub{text-align:center;margin-top:0;} table{width:100%;border-collapse:collapse;margin:10px 0;} td{padding:3px 5px;vertical-align:top;}</style>
    </head><body>${htmlBody}</body></html>`;
  const blob = new Blob(["\ufeff", fullHtml], { type: "application/msword" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

$("#dlSktm").onclick = () => {
  downloadDoc("Template_SKTM_PPDB.doc", `
    <p style="text-align:center;font-weight:bold;border-bottom:2px solid #000;padding-bottom:8px;">
      [KOP SURAT KELURAHAN / DESA ATAU DKM MASJID SETEMPAT]<br>
      <span style="font-weight:normal;font-size:10pt;">Alamat Lengkap Kantor Kelurahan / Sekretariat DKM Masjid</span>
    </p>
    <h3>SURAT KETERANGAN TIDAK MAMPU (SKTM)</h3>
    <p class="sub">Nomor: ....... / ....... / ....... / 2027</p>
    <p>Yang bertanda tangan di bawah ini, Ketua DKM Masjid / Lurah / Kepala Desa ................................. menerangkan dengan sesungguhnya bahwa:</p>
    <table>
      <tr><td width="180">Nama Orang Tua / Wali</td><td width="10">:</td><td>...........................................................................</td></tr>
      <tr><td>NIK</td><td>:</td><td>...........................................................................</td></tr>
      <tr><td>Pekerjaan</td><td>:</td><td>...........................................................................</td></tr>
      <tr><td>Alamat Lengkap</td><td>:</td><td>...........................................................................</td></tr>
    </table>
    <p>Adalah benar warga / jamaah kami yang tergolong keluarga kurang mampu (pra-sejahtera). Surat keterangan ini diberikan sebagai persyaratan pendaftaran santri baru (PPDB) di <b>Pondok Pesantren Kreatif Sukamakmur</b> bagi putra/putri yang bersangkutan:</p>
    <table>
      <tr><td width="180">Nama Calon Santri</td><td width="10">:</td><td>...........................................................................</td></tr>
      <tr><td>Tempat, Tanggal Lahir</td><td>:</td><td>...........................................................................</td></tr>
      <tr><td>Asal Sekolah</td><td>:</td><td>...........................................................................</td></tr>
    </table>
    <p>Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
    <br>
    <table style="margin-top:20px;">
      <tr>
        <td width="55%"></td>
        <td style="text-align:center;">
          ......................., .................... 2027<br>
          Ketua DKM Masjid / Lurah,<br><br><br><br>
          <u><b>( .............................................. )</b></u><br>
          <i>Cap &amp; Stempel Resmi</i>
        </td>
      </tr>
    </table>
  `);
};

$("#dlSuket").onclick = () => {
  downloadDoc("Template_Surat_Keterangan_Siswa_Aktif_PPDB.doc", `
    <p style="text-align:center;font-weight:bold;border-bottom:2px solid #000;padding-bottom:8px;">
      [KOP SURAT RESMI SEKOLAH / MADRASAH ASAL]<br>
      <span style="font-weight:normal;font-size:10pt;">Alamat Lengkap Sekolah, NPSN, Nomor Telepon</span>
    </p>
    <h3>SURAT KETERANGAN SISWA AKTIF</h3>
    <p class="sub">Nomor: ....... / ....... / ....... / 2027</p>
    <p>Yang bertanda tangan di bawah ini, Kepala Sekolah / Madrasah ..................................................................... menerangkan bahwa:</p>
    <table>
      <tr><td width="180">Nama Lengkap</td><td width="10">:</td><td>...........................................................................</td></tr>
      <tr><td>NISN</td><td>:</td><td>...........................................................................</td></tr>
      <tr><td>Tempat, Tanggal Lahir</td><td>:</td><td>...........................................................................</td></tr>
      <tr><td>Kelas</td><td>:</td><td>IX (Sembilan) SMP / MTs Sederajat</td></tr>
      <tr><td>Nama Orang Tua / Wali</td><td>:</td><td>...........................................................................</td></tr>
    </table>
    <p>Adalah benar peserta didik aktif pada kelas IX Tahun Ajaran 2026/2027 di sekolah/madrasah kami dan berkelakuan baik. Surat keterangan ini dibuat sebagai persyaratan pendaftaran masuk di <b>Pondok Pesantren Kreatif Sukamakmur</b>.</p>
    <p>Demikian surat keterangan ini diberikan untuk dipergunakan sebagaimana mestinya.</p>
    <br>
    <table style="margin-top:20px;">
      <tr>
        <td width="55%"></td>
        <td style="text-align:center;">
          ......................., .................... 2027<br>
          Kepala Sekolah / Madrasah,<br><br><br><br>
          <u><b>( .............................................. )</b></u><br>
          NIP. ........................................
        </td>
      </tr>
    </table>
  `);
};

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
show(0);
