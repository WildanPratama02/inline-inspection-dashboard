# Inline Inspection Dashboard

Dashboard inspeksi internal (React + Vite + Tailwind CSS v4) untuk tab **PSI LV.2**, **PSI LV.1**, **CFA**, **3rd Party T1QM**, dan **DLL.** dengan KPI, chart defect, foto defect, dan ekspor PDF.

## Sumber Data

| Tab | Sumber |
| --- | --- |
| PSI LV.1 dan PSI LV.2 | API Mobile 100% Inspection melalui server dashboard |
| 3rd Party T1QM, CFA, DLL. | Google Spreadsheet |

- Jika API gagal untuk satu level, dashboard memakai spreadsheet untuk level tersebut. Supporting Report PSI LV.2 tetap mengambil data AppSheet.

## Setup

```bash
npm install
```

Buat file `.env` di root project dengan URL API dan kunci yang sama dengan konfigurasi server M100.

```env
M100_API_BASE_URL=https://m100.qdms.web.id
INLINE_DASHBOARD_API_KEY=<kunci-server-M100>
VITE_PSI_API_BASE=
PSI_API_PORT=3011
PSI_API_CACHE_SECONDS=60
```

## Menjalankan

### Development

```bash
npm run psi-server   # API + foto PSI di http://localhost:3011
npm run dev          # dashboard di http://localhost:5173
```

Dev server Vite meneruskan `/api/psi` dan `/photos` ke `PSI_API_PORT` (default `3011`).

### Production

```bash
npm run build
npm run psi-server   # menyajikan dist/ + endpoint API/foto pada PSI_API_PORT
```

> **Penting**: untuk production sekarang gunakan `npm run psi-server` (bukan `npm start` / `serve -s dist`), karena static server polos tidak bisa menyajikan endpoint `/api/psi` dan `/photos`.

## API Server (`server/index.mjs`)

| Endpoint | Deskripsi |
| --- | --- |
| `GET /api/psi/health` | Cek respons server sumber data PSI |
| `GET /api/psi/rows?level=lv2\|lv1\|all` | Submissions M100, dengan cache 60 detik per level |
| `GET /photos/m100/{source}/{id}` | Foto defect efektif dari API M100 |
| `/*` (statis) | Melayani hasil build `dist/` |

- API baca-saja M100 menyediakan submission aktif, koreksi terbaru, CTQ, Area Soiling, dan foto PSI Lv.2. Server dashboard memetakan data ke format dashboard untuk tabel, KPI, dan ekspor.
- Kunci API tersedia untuk server Node melalui `INLINE_DASHBOARD_API_KEY`. Browser memanggil server dashboard melalui URL relatif.
- NBSP (`U+00A0`) di teks DB otomatis dinormalisasi ke spasi biasa.

## Struktur Penting

```
server/index.mjs                    # server Node dan proxy API PSI
server/m100-api.mjs                 # klien M100 dengan autentikasi server
src/services/psiApiService.js       # fetch PSI rows & health check dari frontend
src/services/googleSheetService.js  # Google Sheets + merge/fallback untuk kedua level PSI
src/pages/Dashboard.jsx             # state, filter tanggal, resolve type
src/components/DashboardContentView.jsx  # KPI, tabel defect, foto, PDF export
vite.config.js                      # proxy dev /api/psi & /photos
```

## Catatan

- File `.env` berada di `.gitignore`; konfigurasi server PSI di-override lewat `PSI_API_PORT` / `PSI_API_CACHE_SECONDS`.
- Port dev default: Vite di `5173`, API PSI di `3011`. Keduanya dapat diubah via env.

## Deploy lintas server

Dashboard bisa di-host di server dengan IP berbeda, sementara DB dan foto m100 tetap di mesin m100.

1. Pasang versi M100 yang menyediakan `/v1/integrations/inline-inspection`. Buat kunci dengan `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`, simpan sebagai `INLINE_DASHBOARD_API_KEY` di kedua server, dan restart API M100.
2. Pada server dashboard, isi `M100_API_BASE_URL` dengan origin HTTPS M100, kosongkan `VITE_PSI_API_BASE`, lalu jalankan `npm run build` dan `npm run psi-server`.
3. Cek `/api/psi/rows?level=lv1` dan `/api/psi/rows?level=lv2` melalui alamat dashboard.

Mode lama melalui `DATABASE_URL` dan `PHOTO_DIR` tetap tersedia jika `M100_API_BASE_URL` kosong.
