# backend-marketplace

Backend API (Node.js + TypeScript + Express + Prisma + SQLite) untuk 3 fitur fokus seller:
1. **Live & Short Video** (`/api/live-sessions`, `/api/short-videos`)
2. **Flash Sale** (`/api/flash-sales`)
3. **AI Seller Assistant** (`/api/ai/*`)

*(Dilengkapi endpoint pendukung minimal `/api/sellers` dan `/api/products` + data seed demo).*

## Cara Menjalankan

```bash
# 1. Jalankan dev server
npm run dev

# 2. Buka Swagger UI untuk test API tanpa Frontend
# http://localhost:3000/api-docs
```

## Konfigurasi AI (Opsional)
- Secara default tanpa `GEMINI_API_KEY`, endpoint AI berjalan dalam mode **MOCK** (tetap mengembalikan JSON terstruktur dalam Bahasa Indonesia).
- Untuk mengaktifkan AI sungguhan, isi `GEMINI_API_KEY` di file `.env`.

## Database & Seed
```bash
npm run db:push
npm run db:seed
```
Data demo yang tersedia:
- `sellerId`: `seller-demo-1`
- `productId`: `prod-demo-1`, `prod-demo-2`, `prod-demo-3`

## Testing & Build
```bash
npm run build
npm test
```
