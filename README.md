# Internal Request (IR)

Aplikasi web pengajuan pembelian internal: IR → approval berjenjang → PO → BAPB → nomor aset (WS) → input ERP (Aset On Balance Sheet) → pembayaran Finance.

- `web/`: aplikasi web (React + Vite), memakai Supabase untuk login, database, dan lampiran.
- `supabase/migrations/`: skema database, aturan akses (RLS), dan seluruh logika alur sebagai fungsi PostgreSQL.
- `supabase/tests/`: uji skenario alur lengkap di PostgreSQL lokal.

## Peran
| Peran | Tugas |
| --- | --- |
| Karyawan | Membuat IR (Konsumtif), BAPB, approve IR bawahan |
| Work Space (WS) | Membuat IR aset (On / Off Balance Sheet), memberi nomor aset, register aset |
| Procurement | Membuat dan menerbitkan PO (gabung / pecah IR), kelola vendor |
| Accounting | Input Aset On Balance Sheet ke QAD dan mencatat referensinya |
| Finance | Pembayaran: uang muka, termin, pelunasan dengan 3-way match |
| Admin | Master data: pengguna, departemen, jabatan, kategori, matriks approval |

User pertama yang mendaftar otomatis menjadi Admin.

## Menjalankan
```
cd web
cp .env.example .env.local   # isi URL dan publishable key Supabase
npm install
npm run dev
```

## Database
Jalankan file di `supabase/migrations/` berurutan di project Supabase (SQL editor atau `supabase db push`).

Uji lokal: `PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh`

## Online
- Supabase project: `internal-request` (ap-southeast-1). Kunci publik ada di `web/.env.production`.
- Hosting web (gratis, repo tetap private): impor repo ini di Vercel, set **Root Directory** = `web`, framework Vite. Build: `npm run build`, output `dist`.
- Setelah web online, isi URL-nya di Supabase: Authentication → URL Configuration → Site URL.
