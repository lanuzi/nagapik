# my-cloudflare-app

Web app sederhana untuk Cloudflare Pages (Direct Upload, Advanced Mode / `_worker.js`).

## Struktur

```
my-cloudflare-app/
├── _worker.js          # Router + API backend (harus di root)
├── index.html          # Landing page publik
└── login/
    ├── index.html       # Halaman login admin
    └── dashboard.html   # Panel admin (proteksi via localStorage token)
```

## Cara Deploy (Direct Upload)

1. Buka **Cloudflare Dashboard** → **Workers & Pages** → **Create application** → tab **Pages** → **Upload assets** (Direct Upload).
2. Beri nama project, lalu upload seluruh isi folder `my-cloudflare-app/` (bukan folder itu sendiri, tapi isinya) — pastikan `_worker.js` ikut terupload di root.
3. Setelah project dibuat, buka **Settings → Functions → KV namespace bindings**.
4. Klik **Add binding**:
   - **Variable name**: `REDIRECT_KV`
   - **KV namespace**: buat baru (mis. `redirect-kv`) atau pilih yang sudah ada.
5. Klik **Save**, lalu **redeploy** (Direct Upload ulang atau trigger deployment baru) agar binding aktif di deployment terbaru.

## Kredensial Default

Jika KV key `ADMIN_CREDS` belum diisi, login menggunakan:

- Username: `admin`
- Password: `adminpassword`

Untuk mengganti kredensial, simpan JSON berikut ke KV key **`ADMIN_CREDS`** lewat dashboard Cloudflare (Workers & Pages → KV → namespace kamu → tambah key):

```json
{ "username": "admin_baru", "password": "password_baru" }
```

## Menyimpan Konfigurasi Awal (Opsional)

KV key **`APP_CONFIG`** menyimpan:

```json
{ "domains": ["contoh1.com", "contoh2.com"], "whatsapp": ["6281234567890"] }
```

Jika belum ada, endpoint publik akan mengembalikan `{"domains": [], "whatsapp": []}` secara default — kamu juga bisa langsung mengisinya lewat dashboard admin (`/login/index.html`) setelah login.

## Endpoint API

| Method | Path                 | Keterangan                                      |
|--------|----------------------|--------------------------------------------------|
| GET    | `/api/public-config` | Data publik: `{ domains, whatsapp }`             |
| POST   | `/api/login`         | Body: `{ username, password }` → `{ token }`     |
| GET    | `/api/get-config`    | Konfigurasi lengkap (untuk dashboard admin)      |
| POST   | `/api/update-config` | Body: `{ domains: [], whatsapp: [] }` → simpan   |

Semua endpoint sudah dilengkapi header CORS (`Access-Control-Allow-Origin: *`) dan menangani `OPTIONS` (preflight).

## Catatan

- Token login adalah base64 sederhana (bukan JWT) — cukup untuk proteksi ringan sisi client (redirect halaman). Untuk kebutuhan keamanan produksi yang lebih tinggi, pertimbangkan menambahkan validasi token di sisi Worker pada endpoint `/api/get-config` dan `/api/update-config`.
- Jika `REDIRECT_KV` belum di-bind, endpoint `update-config` akan mengembalikan error yang jelas, dan `login`/`public-config`/`get-config` tetap berfungsi dengan nilai fallback.
