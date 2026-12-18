# Task Log — Backend Marketplace (`backend-marketplace`)

Catatan pekerjaan harian yang telah dikerjakan setelah prompt / perubahan kode.

---

## 2026-12-14

### 1. Initial Commit & Pembuatan Backend API (`Yuuhao /` & `Fachri Alfarizky` / Fachri)
- **Commit:**
  - `532fe41` — `Initial commit`
  - `9c4388c` — `Backend API`
- **File terkait:** `package.json`, `tsconfig.json`, `prisma/schema.prisma`, `prisma/seed.ts`, `src/app.ts`, `src/server.ts`, `src/docs/openapi.ts`, `src/lib/http.ts`, `src/lib/prisma.ts`, `src/middleware/errorHandler.ts`, `src/middleware/validate.ts`, `src/modules/catalog/catalog.routes.ts`, `src/modules/flash-sale/flashSale.routes.ts`, `src/modules/live-video/liveVideo.routes.ts`, `src/modules/ai-seller/ai.routes.ts`, `src/modules/ai-seller/ai.service.ts`, `tests/api.test.ts`
- **Ringkasan:**
  - Inisialisasi repo `backend-marketplace` dan membangun API backend lengkap dengan Express, TypeScript, Prisma, Zod, OpenAPI/Swagger (`/api-docs`), serta unit/integration test Vitest.
  - Menyediakan endpoint CRUD untuk Catalog (Sellers & Products), Live Sessions & Short Videos, Flash Sales & Claim, serta AI Seller Assistant.

### 2. Update AI Consultation, Konfigurasi Supabase & Fixes (`Fachri Alfarizky` / Fachri)
- **Commit:** `321b377` — `Update AI consultation, Supabase config, and fixes`
- **File terkait:** `.env.example`, `package.json`, `prisma.config.ts`, `prisma/schema.prisma`, `src/app.ts`, `src/routes/chat.ts`, `src/modules/ai-seller/ai.routes.ts`, `src/modules/ai-seller/ai.service.ts`, `tests/api.test.ts`
- **Ringkasan:**
  - Menambahkan konfigurasi database Supabase (`prisma.config.ts`, update `schema.prisma` & `.env.example`).
  - Menambahkan route `src/routes/chat.ts` dan mendaftarkannya di `src/app.ts`.
  - Memperbaiki layanan AI (`ai.service.ts`) termasuk fallback model Gemini serta pembaruan `ai.routes.ts` dan `tests/api.test.ts`.

### 3. Penyediaan API Key Gemini (`Sam`)
- **Ringkasan:**
  - Membuat dan menyediakan **API Key Gemini** (`GEMINI_API_KEY`) agar layanan AI Seller Assistant pada backend dapat terhubung ke Google Gemini API secara live.

---

## 2026-12-15

### 1. Investigasi Error `404` pada `DELETE /api/ai/logs/:id`
- **File terkait:** `src/modules/ai-seller/ai.routes.ts`
- **Ringkasan:**
  - Memverifikasi endpoint `DELETE /api/ai/logs/:id` berjalan normal dan mengembalikan HTTP `404` (`{"success":false,"error":{"message":"AI generation log not found"}}`) ketika ID log sudah tidak ada di database (terhapus sebelumnya / klik ganda dari frontend).

### 2. Penambahan Data Seller & Produk Kompetitor Marketplace
- **File diubah:** `prisma/seed.ts`
- **Ringkasan:**
  - Menambahkan 3 seller kompetitor beserta 9 produk pembanding menggunakan `upsert` agar aman dijalankan berulang:
    - **Kopi Kenangan Senja - BSD** (`seller-comp-1`): `Kopi Susu Gula Aren Premium`, `Americano Iced Double`, `Matcha Latte Uji`.
    - **Roastery Serpong - Cisauk** (`seller-comp-2`): `Es Kopi Susu Gula Aren Roast Harian`, `Butter Croissant French Butter`, `Paket WFC Hemat (Americano + Croissant)`.
    - **Bakery & Brew Hub** (`seller-comp-3`): `Kopi Susu Aren Ekonomis`, `Classic Butter Croissant`, `Paket Nongkrong Berdua Hemat`.
  - Menjalankan `npm run db:seed` untuk mengisi database.

### 3. Endpoint Konsultasi AI Full-Katalog (`POST /api/ai/consult`)
- **File diubah:**
  - `src/modules/ai-seller/ai.service.ts`
  - `src/modules/ai-seller/ai.routes.ts`
- **Ringkasan:**
  - Menambahkan fungsi `generateSellerConsult` pada `ai.service.ts` dan endpoint `POST /api/ai/consult` pada `ai.routes.ts`.
  - Endpoint membaca **seluruh produk dari semua seller** (`prisma.product.findMany({ include: { seller: true } })`), memisahkan produk toko sendiri dan produk kompetitor, lalu mengirimkan ringkasan katalog lengkap ke Gemini (dengan fallback deterministik jika Gemini tidak tersedia).
  - Mengembalikan jawaban analisis (`answer`), daftar kartu perbandingan produk kompetitor (`cards` berisi toko, harga, stok, dan selisih harga vs produk kita), serta 3 saran pertanyaan lanjutan (`followUpSuggestions`).
- **Verifikasi:**
  - `npx tsc --noEmit` lolos tanpa error.
  - Pengujian `POST /api/ai/consult` via `tsx` + `supertest` mengembalikan status `201` dengan `provider: "GEMINI"`, kartu kompetitor, dan saran lanjutan.
  - `npm test` (`vitest run`): `GET /health` dan `3. AI Seller Assistant` lolos; 3 test CRUD lainnya terkena timeout default `5000ms` karena latensi koneksi database remote.

---

## 2026-12-16

### 1. Filter Perbandingan Kompetitor pada AI Konsultan (`POST /api/ai/consult`)
- **File diubah:**
  - `src/modules/ai-seller/ai.routes.ts`
  - `src/modules/ai-seller/ai.service.ts`
- **Ringkasan:**
  - Menambahkan deteksi `includeComparison` pada pertanyaan seller sehingga kartu perbandingan (`cards`) dan konteks katalog kompetitor hanya dimunculkan ketika seller memintanya (misal kata kunci perbandingan, kompetitor, toko/seller lain, siapa saja yang jual, harga pasar).
  - Memperbarui prompt Gemini dan fallback deterministik agar tidak memunculkan perbandingan kompetitor saat tidak diminta.
- **Verifikasi:**
  - `npx tsc --noEmit` lolos tanpa error.

### 2. Endpoint Upload Video Shorts & Integrasi Supabase Storage
- **File ditambahkan / diubah:**
  - `package.json`, `package-lock.json` (menambahkan `multer` dan `@types/multer`)
  - `src/lib/storage.ts`
  - `src/app.ts`
  - `src/modules/live-video/liveVideo.routes.ts`
  - `.env`, `.env.example`, `.gitignore`
- **Ringkasan:**
  - Menambahkan endpoint `POST /api/short-videos/upload` (`multipart/form-data`, field `video`, batas 50 MB, filter mimetype `video/*`) untuk mengunggah file video `.mp4`, `.webm`, atau `.mov`.
  - Mengimplementasikan `uploadShortVideoBuffer` di `src/lib/storage.ts` untuk mengunggah video ke **Supabase Storage** (bucket `short-videos`), dengan fallback otomatis ke folder lokal `uploads/short-videos/` (disajikan statis lewat `/uploads` di `src/app.ts`) apabila `SUPABASE_SERVICE_ROLE_KEY` belum dikonfigurasi.
- **Verifikasi:**
  - `npm.cmd run build` (`tsc`) lulus tanpa error.
  - `npm.cmd test` (`vitest run`) lulus **5/5 test passed** (`Health Check`, `Live Sessions CRUD`, `Short Videos CRUD`, `Flash Sale CRUD + claim`, `AI Seller Assistant + logs`).

---

## 2026-12-17 (`Fachri`)

### 1. Kotak Saran / Feedback User & Sistem Akun Terpisah (`Admin` & `User`)
- **File ditambahkan / diubah:**
  - `prisma/schema.prisma` (model `Admin`, `User`, `Feedback`, dan enum `FeedbackStatus`)
  - `prisma/create-admin.ts` & `package.json` (script `npm run admin:create`)
  - `src/lib/auth.ts` (`scrypt` password hashing & HMAC Bearer token)
  - `src/modules/auth/auth.routes.ts` (`POST /api/auth/admin/login`, `GET /api/auth/admin/me`, `POST /api/auth/user/register`, `POST /api/auth/user/login`)
  - `src/modules/feedback/feedback.routes.ts` (`POST /api/feedback`, `GET /api/feedback/status/:id`, serta `GET/PATCH/DELETE /api/feedback` khusus Admin)
  - `src/app.ts`, `.env`, `.env.example`, `tests/api.test.ts`
- **Ringkasan:**
  - Membuat tabel terpisah di Supabase (schema `marketplace`) untuk akun `Admin` dan `User` biasa.
  - Mendaftarkan 3 akun Admin secara manual (`fachriadmin@toco.id`, `fadhliadmin@toco.id`, `samudraadmin@toco.id`) via `npm run admin:create`.
  - Menyediakan endpoint `POST /api/feedback` untuk user mengirim saran, `GET /api/feedback/status/:id` untuk melacak status saran (`NEW`, `REVIEWED`, `RESOLVED`), serta membatasi pembacaan/pengelolaan daftar saran hanya untuk Admin terautentikasi.

### 2. Fitur Follow Toko/Seller & TikTok-style Live Selling Room
- **File diubah:**
  - `prisma/schema.prisma` (menambah `followerCount` pada `Seller`, tabel `SellerFollow`, `likeCount` pada `LiveSession`, dan tabel `LiveComment`)
  - `src/modules/catalog/catalog.routes.ts` (`GET /api/sellers/:id/follow-status`, `POST/DELETE /api/sellers/:id/follow`)
  - `src/modules/live-video/liveVideo.routes.ts` (`POST /api/live-sessions/:id/like`, `GET/POST /api/live-sessions/:id/comments`, `PATCH /api/live-sessions/:id/products/:productId`)
  - `tests/api.test.ts`
- **Verifikasi:**
  - `npm.cmd run build` (`tsc`) lulus tanpa error.
  - `npm.cmd test` (`vitest run`) lulus **6/6 test passed** (termasuk auth Admin/User, feedback status, follow/unfollow seller, like live, dan komentar live).

### 3. Persiapan & Deployment ke Vercel + Perbaikan CORS Production
- **File ditambahkan / diubah:**
  - `api/index.ts` *(baru)* — entrypoint serverless Vercel untuk Express (`createApp()`)
  - `vercel.json` *(baru)* — rewrite seluruh route `/(.*)` ke `/api`
  - `src/app.ts` — perbaikan parsing `CORS_ORIGIN` (strip tanda kutip/trailing slash, izinkan `*.vercel.app`, `localhost`, dan header `x-admin-key` serta `OPTIONS` preflight)
- **Commit:**
  - `ddeca2f` — `Add Vercel serverless entrypoint and config`
  - `d045c29` — `Fix CORS origin matching for Vercel deployments`
- **Verifikasi:**
  - `npm.cmd run build` (`tsc`) lulus tanpa error.
  - Endpoint live `https://backend-marketplace-theta.vercel.app/health` & `https://backend-marketplace-theta.vercel.app/api/sellers` (`GET` `200`, `OPTIONS` `204`) terverifikasi mengembalikan header `Access-Control-Allow-Origin: https://frontend-marketplace-lac.vercel.app`.

---

## 2026-12-18 (`Fachri`)

### 1. Perbaikan Live WebRTC Signaling (Persisten di Supabase) & Komentar Live Terbaru
- **File diubah:**
  - `prisma/schema.prisma` (menambahkan model `LiveSignal` dan relasi `signals` pada `LiveSession`)
  - `src/modules/live-video/liveVideo.routes.ts`
- **Ringkasan:**
  - Memindahkan penyimpanan sinyal WebRTC (`offer`, `answer`, `candidate`, `leave`) dari memori proses (`Map`) ke tabel `LiveSignal` di PostgreSQL Supabase agar berfungsi stabil di lingkungan serverless Vercel (lintas instance).
  - Memperbarui `GET /api/live-sessions/:id/comments` agar mengambil 50 komentar **terbaru** (`orderBy: { createdAt: 'desc' }` lalu dibalik urutannya) sehingga komentar baru selalu muncul.
- **Verifikasi:**
  - `npx.cmd prisma db push` & `npx.cmd prisma generate` berhasil menyinkronkan tabel `LiveSignal` ke Supabase.
  - `npm.cmd run build` (`tsc`) lulus tanpa error.
  - `npm.cmd test` (`vitest run`) lulus **6/6 test passed**.
