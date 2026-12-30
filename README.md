# Dompet Bulanan

**Live:** https://dompet.abimanyubhamakerti.my.id (hanya akun terdaftar yang bisa masuk)

Aplikasi budgeting bulanan untuk dipakai bersama di desktop dan mobile. Bagi uang ke kantong, catat pengeluaran, pantau target tabungan, lalu dapatkan rekomendasi budget untuk bulan berikutnya.

| Terang | Gelap |
| --- | --- |
| ![Halaman budget mode terang](docs/screenshots/budget-light.png) | ![Halaman budget mode gelap](docs/screenshots/budget-dark.png) |

<p>
  <img src="docs/screenshots/mobile-light.png" width="260" alt="Tampilan mobile mode terang">
  <img src="docs/screenshots/mobile-dark.png" width="260" alt="Tampilan mobile mode gelap">
</p>

*Semua angka di gambar adalah data contoh.*

## Fitur

- **Kantong**: uang dibagi ke kantong seperti "Masak mingguan" di dalam kategori seperti "Makanan". Tiap kantong punya budget, terpakai, sisa, dan daftar pemakaiannya. Kantong bisa dihapus dari satu bulan saja; transaksi yang ikut terhapus ditampilkan dulu.
- **Tabungan**: target jumlah dan tanggal, milestone, serta riwayat setoran dan penarikan. Setoran mengurangi uang yang masih bisa ditabung, tapi tidak dihitung sebagai pengeluaran.
- **Pindah uang** antar kantong tanpa mengubah total budget.
- **Aman per minggu**: uang yang masih boleh dipakai per minggu di tiap kantong, setelah disisihkan untuk tagihan rutin yang belum dibayar. Kantong yang lewat atau terlalu cepat habis ditandai.
- **Pengeluaran rutin**: sewa, wifi, atau langganan ditawarkan untuk dicatat saat tanggalnya tiba, satu per satu atau sekaligus.
- **Periode gajian**: bulan bisa dimulai pada tanggal gajian, bukan selalu tanggal 1.
- **Sumber pemasukan**: beberapa pemasukan per bulan, misalnya dua gaji dan bonus.
- **Tampilan card atau tabel** untuk semua daftar, dengan detail di popup.
- **Cari dan saring kantong** berdasarkan nama, kategori, atau kondisinya: lewat budget, hampir habis, atau belum dipakai.
- **Transaksi**: catat, ubah, hapus, dan saring pengeluaran per kategori atau kantong, lengkap dengan siapa yang mencatat. Pencarian mencakup semua bulan, dan tiap bulan bisa diunduh sebagai Excel.
- **Duplikat budget**: salin pemasukan dan semua kantong ke bulan lain. Transaksi tidak ikut, dan bulan yang sudah terisi hanya ditimpa setelah dikonfirmasi.
- **Analitik bulanan**: total budget, pengeluaran, uang yang bisa ditabung, tren enam bulan, dan pengeluaran per kategori.
- **Rekomendasi bulan depan**: saran naik, turun, atau tetap untuk tiap kantong, lengkap dengan alasannya, dan bisa langsung dipakai sebagai budget bulan depan.
- **Login Google** yang hanya menerima akun terdaftar. Semua akun terdaftar melihat dan mengubah data yang sama.
- **Bisa dipasang di layar utama HP**, dengan petunjuk untuk iPhone dan Android, dan pintasan untuk langsung mencatat pengeluaran.
- **Tema**: mode terang dan gelap, dengan lima pilihan warna pastel.

![Halaman tabungan](docs/screenshots/savings.png)

![Halaman analitik](docs/screenshots/analytics.png)

## Tech stack

| Bagian | Teknologi |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, TanStack Query, React Router, Lucide, CSS biasa dengan design token |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2, Pydantic, openpyxl |
| Database | PostgreSQL di produksi, SQLite untuk lokal |
| Auth | Google Identity Services, cookie sesi HttpOnly yang ditandatangani |
| Test | pytest, Ruff |
| Deploy | Vercel Services: satu project berisi frontend dan backend |

```
frontend/src/
  pages/          Budget, Transaksi, Tabungan, Analitik
  *Dialog.tsx, dialogs.tsx   Form
  appearance.tsx  Pilihan mode dan warna tema
  api.ts          Tipe data, fetch, dan query
  styles.css      Token warna dan tampilan
backend/
  main.py         Route API
  auth.py         Login Google dan sesi
  insights.py     Perhitungan periode, tabungan, dan rekomendasi
  db.py           Model, koneksi, dan migrasi database
vercel.json       Routing: /api/* ke backend, sisanya ke frontend
```

## Cara pakai

1. Masuk dengan akun Google yang terdaftar.
2. Isi **Pemasukan** bulan ini, lalu tekan **+ Kantong** untuk membuat kantong: isi nama, kategori, dan budgetnya.
3. Setiap belanja, tekan **Catat pengeluaran** (tombol **+** di mobile).
4. Tekan sebuah kantong untuk melihat uangnya dipakai untuk apa saja.
5. Buka **Tabungan** untuk membuat target dan milestone, lalu catat setiap setoran.
6. Buka **Transaksi > Rutin** untuk mendaftarkan tagihan bulanan.
7. Kalau gajian bukan tanggal 1, tekan nama bulan di kiri atas lalu **Ubah tanggal gajian**.
8. Akhir bulan, buka **Analitik** dan tekan **Pakai untuk** bulan depan, atau tekan **Duplikat** di halaman Budget untuk menyalin budget apa adanya.

### Cara angkanya dihitung

- **Bisa ditabung** (bulan berjalan) = pemasukan dikurangi pengeluaran dan sisa budget yang belum terpakai, lalu dikurangi setoran tabungan bulan itu. Penarikan menambahnya kembali. Setoran tidak bisa melebihi angka ini, kecuali untuk saldo dari sebelum aplikasi dipakai: bulan lampau yang belum punya pemasukan.
- **Sisa untuk ditabung** (bulan selesai) = pemasukan dikurangi pengeluaran dan setoran tabungan.
- **Nama bulan** mengikuti bulan yang memuat hari terbanyak. Dengan gajian tanggal 25, "Januari" berjalan dari 25 Desember sampai 24 Januari.
- **Rekomendasi** = rata-rata pengeluaran dari bulan yang sudah selesai (paling banyak tiga bulan terakhir), ditambah cadangan 5%, dibulatkan ke atas ke Rp10.000. Budget yang sudah pas tidak diubah. Bulan berjalan hanya bisa menaikkan saran, karena pengeluarannya belum lengkap.
- **Target menabung** = 20% dari pemasukan.

## Menjalankan di komputer

Butuh Node.js 22+, Python 3.12+, dan [uv](https://docs.astral.sh/uv/).

### 1. Buat Google Client ID

1. Buka [Google Cloud Console](https://console.cloud.google.com/), buat project, lalu isi **OAuth consent screen** (External). Selama statusnya *Testing*, tambahkan akun yang boleh masuk sebagai **Test users**.
2. Buka **Credentials > Create credentials > OAuth client ID**, pilih **Web application**.
3. Isi **Authorized JavaScript origins** dengan `http://localhost` dan `http://localhost:5173`.
4. Salin Client ID. Client secret tidak dipakai.

### 2. Isi environment

Salin `.env.example` menjadi `backend/.env`, lalu isi:

| Variabel | Isi |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Client ID dari langkah 1 |
| `ALLOWED_EMAILS` | Akun Google yang boleh masuk, dipisah koma |
| `SESSION_SECRET` | Minimal 32 karakter acak |
| `DATABASE_URL` | Kosongkan untuk SQLite, atau isi URL PostgreSQL |

### 3. Jalankan

Terminal pertama:

```bash
cd backend
uv sync
uv run uvicorn main:app --reload --env-file .env
```

Terminal kedua:

```bash
cd frontend
npm install
npm run dev
```

Buka http://localhost:5173. Tabel dan kategori awal dibuat otomatis, dan database versi lama dimigrasikan saat backend pertama kali jalan. Dokumentasi API ada di http://localhost:8000/api/docs.

### Test

```bash
cd backend && uv run pytest && uv run ruff check .
cd frontend && npm run build
```

Set `TEST_DATABASE_URL` untuk menjalankan test di PostgreSQL. Pakai database kosong, karena test menghapus semua tabelnya.

## Deploy ke Vercel

1. Import repo ini di [vercel.com/new](https://vercel.com/new), atau jalankan `npx vercel` dari root repo. `vercel.json` sudah mengatur kedua service.
2. Di tab **Storage**, tambahkan database Postgres (misalnya Neon) dan hubungkan ke project. Pilih region Singapura, karena `vercel.json` menjalankan backend di `sin1`. Pastikan variabel `DATABASE_URL` terisi.
3. Di **Settings > Environment Variables**, isi `GOOGLE_CLIENT_ID`, `ALLOWED_EMAILS`, dan `SESSION_SECRET`. Pakai `SESSION_SECRET` yang berbeda dari lokal.
4. Tambahkan domain Vercel, misalnya `https://nama-app.vercel.app`, ke **Authorized JavaScript origins** di Google.
5. Deploy ulang supaya variabelnya terbaca.

Menghapus email dari `ALLOWED_EMAILS` lalu deploy ulang langsung mencabut akses akun itu, termasuk sesi yang masih aktif.
