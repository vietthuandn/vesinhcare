# Vệ Sinh Care

Website của công ty Vệ Sinh Care, dùng [Astro](https://astro.build), chạy trên Netlify với Netlify Database (Postgres). Ảnh tải lên được lưu trong Netlify Blobs.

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
- `netlify/functions/`: `/api/health` kiểm tra kết nối database
- `netlify/database/migrations/`: thay đổi cấu trúc database, Netlify tự áp dụng khi deploy. Không sửa tệp đã deploy, hãy thêm tệp mới

Nội dung trang web được sửa ở `/admin`, không sửa trong mã nguồn.

## Tài khoản quản trị

Lần đăng nhập đầu tiên tạo tài khoản `admin` với mật khẩu trong biến `ADMIN_PASSWORD` đặt trên Netlify. Sau đó mật khẩu được đổi tại `/admin/cai-dat` và biến này không còn tác dụng. Không ghi mật khẩu vào mã nguồn, vì kho mã này công khai.

Tài khoản quản lý chính `madmin` được tạo theo cách tương tự từ biến `MASTER_PASSWORD`. Tài khoản này có thêm nút “Bulk update” ở mục Bài viết: copy prompt cho AI, tải file JSON lên, xem lại rồi đăng nhiều bài cùng lúc (`src/lib/bulk.ts`). Ảnh trong file được máy chủ tải về (`src/lib/remote-image.ts`) và lưu lại trên web.

## Deploy

Netlify tự build và deploy mỗi khi nhánh `main` thay đổi. Cấu hình nằm trong `netlify.toml`.

Function trên Netlify không cho phép `require()` một ES module. Khi thêm thư viện có dùng cách này, hãy thêm nó và mọi gói nó cần vào `noExternal` trong `astro.config.mjs`, nếu không trang sẽ báo lỗi 500 dù chạy trên máy vẫn bình thường.
