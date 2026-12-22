# Vệ Sinh Care

Website của công ty Vệ Sinh Care, dùng [Astro](https://astro.build), chạy trên Netlify với Netlify Database (Postgres).

## Chạy trên máy

Cần Node.js 24, cùng phiên bản với Netlify (xem `.nvmrc`).

```bash
npm install
npm run dev
```

Để chạy cả function và database trên máy, dùng `npx netlify dev`.

## Cấu trúc

- `src/pages/`: các trang web
- `netlify/functions/`: API. `/api/health` kiểm tra kết nối database
- `netlify/database/migrations/`: thay đổi cấu trúc database, Netlify tự áp dụng khi deploy

## Deploy

Netlify tự build và deploy mỗi khi nhánh `main` thay đổi. Cấu hình nằm trong `netlify.toml`.
