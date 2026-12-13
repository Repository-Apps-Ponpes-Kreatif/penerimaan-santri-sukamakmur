/* ===== PENGATURAN: ubah di sini saja ===== */
const CONFIG = {
  // Tempel URL Web App dari Google Apps Script (lihat README.md)
  API_URL: "https://script.google.com/macros/s/AKfycbx-wz1YfEWU2XxMGhETkPktWnZ-W1Op2qe38rM6ezCHQhVk9D59B5twkG5UL8dx7aE/exec",
  TAHUN_AJARAN: "2027/2028",
  WA_PANITIA: "6285691228095", // format 62..., tanpa + atau spasi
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

// Isi konten dari CONFIG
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

// Validasi tiap langkah
const rules = {
  nik: v => /^\d{16}$/.test(v) || "NIK harus 16 digit angka.",
  wa: v => /^(0|62|\+62)8\d{7,12}$/.test(v.replace(/[\s-]/g, "")) || "Nomor WhatsApp tidak valid. Contoh: 08123456789.",
  lulus: v => (/^\d{4}$/.test(v) && v >= 2000 && v <= 2100) || "Tahun lulus harus 4 digit.",
  juz: v => v === "" || (/^\d{1,2}$/.test(v) && v <= 30) || "Hafalan juz antara 0 sampai 30.",
  tgl_lahir: v => (v && v < new Date().toISOString().slice(0, 10)) || "Tanggal lahir tidak valid.",
  email: v => v === "" || /^\S+@\S+\.\S+$/.test(v) || "Format email tidak valid."
};

function check(i) {
  for (const el of steps[i].querySelectorAll("input,select,textarea")) {
    el.classList.remove("bad");
    const v = el.type === "checkbox" ? el.checked : el.value.trim();
    let err = "";
    if (el.required && !v) err = el.type === "checkbox" ? "Centang pernyataan untuk melanjutkan." : "Lengkapi kolom yang wajib diisi.";
    else if (rules[el.name]) { const r = rules[el.name](el.value.trim()); if (r !== true) err = r; }
    if (err) { el.classList.add("bad"); el.focus(); msg.textContent = err; return false; }
  }
  return true;
}

next.onclick = () => check(cur) && show(cur + 1);
prev.onclick = () => show(cur - 1);

// Simpan draf di perangkat agar data tidak hilang saat halaman dimuat ulang
const KEY = "ppdb_draft";
try {
  const d = JSON.parse(localStorage.getItem(KEY) || "{}");
  for (const [k, v] of Object.entries(d)) { const el = form.elements[k]; if (el && el.type !== "checkbox" && v && !["jk", "jenjang"].includes(k)) el.value = v; }
} catch (e) {}
form.addEventListener("input", () => {
  try {
    const d = {};
    new FormData(form).forEach((v, k) => { if (!["setuju", "website"].includes(k)) d[k] = v; });
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch (e) {}
});

async function api(opts, qs = "") {
  if (CONFIG.API_URL.startsWith("PASTE")) throw new Error("API_URL belum diisi. Lihat README.md.");
  const res = await fetch(CONFIG.API_URL + qs, opts);
  return res.json();
}

form.addEventListener("submit", async e => {
  e.preventDefault();
  for (let i = 0; i < steps.length; i++) if (!check(i)) return show(i), check(i);
  const data = Object.fromEntries(new FormData(form));
  delete data.setuju;
  kirim.disabled = true; kirim.textContent = "Mengirim…"; msg.textContent = "";
  try {
    // text/plain menghindari preflight CORS di Apps Script
    const r = await api({ method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(r.error || "Gagal menyimpan data.");
    last = { ...data, no: r.no, waktu: new Date().toLocaleString("id-ID") };
    localStorage.removeItem(KEY);
    form.hidden = true; $("#sukses").hidden = false; $("#nomor").textContent = r.no;
    $("#sukses").scrollIntoView();
  } catch (err) {
    msg.textContent = err.message || "Koneksi bermasalah. Coba lagi.";
  } finally {
    kirim.disabled = false; kirim.textContent = "Kirim pendaftaran";
  }
});

// Cetak bukti pendaftaran (tanpa pustaka tambahan)
$("#cetak").onclick = () => {
  if (!last) return window.print();
  const old = $("#bukti"); if (old) old.remove();
  const d = document.createElement("div");
  d.id = "bukti";
  d.innerHTML = `<p>Nama: <b>${esc(last.nama)}</b></p><p>Jenjang: ${esc(last.jenjang)}</p><p>Dikirim: ${esc(last.waktu)}</p>`;
  $("#sukses").insertBefore(d, $("#sukses .cta"));
  window.print();
};
$("#baru").onclick = () => { form.reset(); form.hidden = false; $("#sukses").hidden = true; show(0); };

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

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
show(0);
