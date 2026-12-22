# Vệ Sinh Care

Website của công ty Vệ Sinh Care, dùng [Astro](https://astro.build), đang chuyển từ Netlify sang Vercel. Cùng một mã nguồn chạy được ở cả hai nơi: khi build trên Vercel (có biến `VERCEL`) thì dùng Postgres trong `DATABASE_URL` và Vercel Blob, còn lại dùng Netlify Database và Netlify Blobs.

## Chạy trên máy

Cần Node.js 24, cùng phiên bản với Netlify (xem `.nvmrc`).

```bash
npm install
ADMIN_PASSWORD=mat-khau-thu npm run dev
```

Lệnh `dev` tự mở một database trên máy. Lần đầu, chạy `npx netlify database migrations apply` để tạo bảng và nội dung ban đầu.

Kiểm tra lỗi kiểu dữ liệu: `npm run check`.

## Cấu trúc

- `src/pages/`: các trang web, `src/pages/admin/` là trang quản trị, `src/pages/api/` là nơi nhận form và ảnh
- `src/lib/`: đọc và lưu dữ liệu, đăng nhập, bộ nhớ đệm
- `src/pages/api/health.ts`: `/api/health` kiểm tra kết nối database
- `netlify/database/migrations/`: thay đổi cấu trúc database, Netlify tự áp dụng khi deploy, trên Vercel do `scripts/migrate.mjs` áp dụng khi build bản chính thức. Không sửa tệp đã deploy, hãy thêm tệp mới

Nội dung trang web được sửa ở `/admin`, không sửa trong mã nguồn.

## Tài khoản quản trị

Lần đăng nhập đầu tiên tạo tài khoản `admin` với mật khẩu trong biến `ADMIN_PASSWORD` đặt trên Netlify hoặc Vercel. Sau đó mật khẩu được đổi tại `/admin/cai-dat` và biến này không còn tác dụng. Không ghi mật khẩu vào mã nguồn, vì kho mã này công khai.

## Deploy

Netlify và Vercel tự build và deploy mỗi khi nhánh `main` thay đổi. Cấu hình nằm trong `netlify.toml` và `vercel.json`.

### Đặt web trên Vercel

1. Import kho mã này vào Vercel và đặt biến `ADMIN_PASSWORD`.
2. Trong mục Storage của dự án, tạo và kết nối một database Neon (vùng Singapore) và một kho Blob loại Public.
3. Deploy lại. Bước build tạo bảng và nội dung ban đầu.
4. Ở trang cũ vào `/admin/cai-dat`, tải bản sao lưu. Ở trang mới cũng vào `/admin/cai-dat`, đưa tệp đó vào. Tài khoản quản trị không nằm trong tệp.

Function trên Netlify không cho phép `require()` một ES module. Khi thêm thư viện có dùng cách này, hãy thêm nó và mọi gói nó cần vào `noExternal` trong `astro.config.mjs`, nếu không trang sẽ báo lỗi 500 dù chạy trên máy vẫn bình thường.
