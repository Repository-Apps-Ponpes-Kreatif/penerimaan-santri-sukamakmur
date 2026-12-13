# PPDB Pondok Pesantren Kreatif Sukamakmur

Situs statis (HTML, CSS, JS tanpa framework, tanpa font/pustaka luar). Data pendaftar masuk ke Google Sheets lewat Google Apps Script.

## 1. Siapkan Google Sheets + backend (±5 menit)
1. Buat Google Sheets baru, misalnya "PPDB Sukamakmur".
2. Menu **Ekstensi > Apps Script**. Hapus isi default, tempel seluruh isi `Code.gs`, simpan.
3. Ubah `PREFIX` di `Code.gs` bila tahun ajaran berbeda.
4. **Deploy > Deployment baru > Jenis: Aplikasi web**
   - Jalankan sebagai: **Saya**
   - Yang memiliki akses: **Siapa saja**
5. Izinkan akses saat diminta, lalu salin **URL Web App** (berakhiran `/exec`).
id penerapan : AKfycbx-wz1YfEWU2XxMGhETkPktWnZ-W1Op2qe38rM6ezCHQhVk9D59B5twkG5UL8dx7aE
https://script.google.com/macros/s/AKfycbx-wz1YfEWU2XxMGhETkPktWnZ-W1Op2qe38rM6ezCHQhVk9D59B5twkG5UL8dx7aE/exec
6. Buka `app.js`, isi `CONFIG.API_URL` dengan URL tersebut. Sesuaikan juga `WA_PANITIA`, `TAHUN_AJARAN`, dan `JADWAL`.

Sheet "Pendaftar" dibuat otomatis saat pendaftar pertama masuk. Panitia mengubah kolom **Status** langsung di Sheets (misalnya: Terverifikasi, Lulus, Tidak lulus). Pendaftar melihat perubahan itu lewat "Cek status".

Setiap kali `Code.gs` diubah, pilih **Deploy > Kelola deployment > Edit > Versi baru**, supaya URL tetap sama.

## 2. Deploy ke GitHub Pages
1. Buat repository baru di GitHub, unggah semua file di folder ini (`index.html`, `style.css`, `app.js`, `logo.webp`, `README.md`). `Code.gs` boleh ikut, tidak dipakai browser.
2. **Settings > Pages > Source: Deploy from a branch > main / (root)** > Save.
3. Situs aktif di `https://<username>.github.io/<nama-repo>/`.

## Catatan penghematan bandwidth
- Total aset statis sekitar 25 KB (tanpa logo) dan logo WebP kecil; tanpa font web, tanpa pustaka.
- GitHub Pages memakai CDN dan kompresi otomatis, jadi lonjakan pengunjung tidak membebani server pesantren.
- Pengiriman formulir hanya satu permintaan teks kecil ke Apps Script.

## Batasan yang perlu diketahui
- Apps Script punya kuota harian (akun Google gratis kira-kira 20.000 pemanggilan/hari). Cukup untuk pendaftaran pesantren, tapi jangan dibagikan sebagai tautan ke ribuan orang sekaligus dalam waktu singkat.
- Data pribadi anak (NIK, alamat) tersimpan di Google Sheets Anda. Batasi siapa yang bisa membuka Sheets, dan hanya bagikan ke panitia yang perlu.
- Cek status hanya menampilkan nama, jenjang, dan status. Nomor pendaftaran berurutan, jadi nama pendaftar bisa ditebak orang lain. Bila ini mengganggu, minta pendaftar memasukkan nomor + 4 digit terakhir NIK (bisa saya tambahkan).
- Berkas pendukung (KTP ortu, sekolah/SKL, SKTM, foto rumah, video) diunggah ke Google Drive. Data formulir dikirim lebih dulu dan nomor pendaftaran langsung terbit; berkas menyusul di latar belakang dan dicoba ulang otomatis bila gagal. Batas: 5 MB per dokumen/foto, 25 MB untuk video (video juga bisa berupa link Drive).
- Folder Drive dibuat otomatis ("Berkas PPDB Sukamakmur"); isi `DRIVE_FOLDER_ID` di `Code.gs` bila ingin memakai folder lain.
