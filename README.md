# Cukup

**Live:** https://cukup-livid.vercel.app (hanya akun terdaftar yang bisa masuk)

Aplikasi budgeting bulanan untuk dipakai bersama di desktop dan mobile. Susun budget per kategori, catat pengeluaran, lihat sisa uang, lalu dapatkan rekomendasi budget untuk bulan berikutnya.

| Terang | Gelap |
| --- | --- |
| ![Halaman budget mode terang](docs/screenshots/budget-light.png) | ![Halaman budget mode gelap](docs/screenshots/budget-dark.png) |

<p>
  <img src="docs/screenshots/mobile-light.png" width="260" alt="Tampilan mobile mode terang">
  <img src="docs/screenshots/mobile-dark.png" width="260" alt="Tampilan mobile mode gelap">
</p>

*Semua angka di gambar adalah data contoh.*

## Fitur

- **Budget per kategori**: jumlah budget, terpakai, sisa, dan daftar pemakaiannya.
- **Transaksi**: catat, ubah, hapus, dan saring pengeluaran per kategori.
- **Duplikat budget**: salin pemasukan dan semua budget ke bulan lain. Transaksi tidak ikut, dan bulan yang sudah terisi hanya ditimpa setelah dikonfirmasi.
- **Analitik bulanan**: total budget, pengeluaran, uang yang bisa ditabung, tren enam bulan, dan kategori terbesar.
- **Rekomendasi bulan depan**: saran naik, turun, atau tetap untuk tiap kategori, lengkap dengan alasannya.
- **Login Google** yang hanya menerima akun terdaftar. Semua akun terdaftar melihat dan mengubah data yang sama.
- **Mode terang dan gelap** dengan warna pastel.

![Halaman analitik](docs/screenshots/analytics.png)

## Tech stack

| Bagian | Teknologi |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, TanStack Query, React Router, Lucide, CSS biasa dengan design token |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2, Pydantic |
| Database | PostgreSQL di produksi, SQLite untuk lokal |
| Auth | Google Identity Services, cookie sesi HttpOnly yang ditandatangani |
| Test | pytest, Ruff |
| Deploy | Vercel Services: satu project berisi frontend dan backend |

```
frontend/src/
  pages/          Budget, Transaksi, Analitik
  dialogs.tsx     Semua form
  api.ts          Tipe data, fetch, dan query
  styles.css      Token warna dan tampilan
backend/
  main.py         Route API
  auth.py         Login Google dan sesi
  insights.py     Perhitungan tabungan dan rekomendasi
  db.py           Model dan koneksi database
vercel.json       Routing: /api/* ke backend, sisanya ke frontend
```

## Cara pakai

1. Masuk dengan akun Google yang terdaftar.
2. Isi **Pemasukan** bulan ini, lalu tekan **Tambah** untuk memberi budget pada tiap kategori.
3. Setiap belanja, tekan **Catat pengeluaran** (tombol **+** di mobile).
4. Buka sebuah kategori untuk melihat uangnya dipakai untuk apa saja.
5. Buka **Analitik** untuk melihat ringkasan dan rekomendasi.
6. Akhir bulan, tekan **Duplikat** supaya bulan berikutnya tidak perlu diisi ulang.

### Cara angkanya dihitung

- **Bisa ditabung** (bulan berjalan) = pemasukan dikurangi pengeluaran dan sisa budget yang belum terpakai.
- **Berhasil ditabung** (bulan selesai) = pemasukan dikurangi pengeluaran.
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

Buka http://localhost:5173. Tabel dan kategori awal dibuat otomatis. Dokumentasi API ada di http://localhost:8000/api/docs.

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
