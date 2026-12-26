# Vệ Sinh Care

Website của công ty Vệ Sinh Care, dùng [Astro](https://astro.build), chạy được trên Netlify và Vercel. Dữ liệu nằm trong Netlify Database và Netlify Blobs, hoặc trong một database riêng (xem phần Deploy).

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
- `netlify/database/migrations/`: thay đổi cấu trúc database, Netlify tự áp dụng khi deploy, với database riêng thì `scripts/migrate.mjs` áp dụng khi build bản chính thức. Không sửa tệp đã deploy, hãy thêm tệp mới

Nội dung trang web được sửa ở `/admin`, không sửa trong mã nguồn.

## Tài khoản quản trị

Lần đăng nhập đầu tiên tạo tài khoản `admin` với mật khẩu trong biến `ADMIN_PASSWORD` đặt trên Netlify hoặc Vercel. Sau đó mật khẩu được đổi tại `/admin/cai-dat` và biến này không còn tác dụng. Không ghi mật khẩu vào mã nguồn, vì kho mã này công khai.

Tài khoản quản lý chính `madmin` được tạo theo cách tương tự từ biến `MASTER_PASSWORD`. Tài khoản này có thêm nút “Bulk update” ở mục Bài viết: copy prompt cho AI, tải file JSON lên, xem lại rồi đăng nhiều bài cùng lúc (`src/lib/bulk.ts`). Ảnh trong file được máy chủ tải về (`src/lib/remote-image.ts`) và lưu lại trên web.

## Deploy

Netlify và Vercel tự build và deploy mỗi khi nhánh `main` thay đổi. Cấu hình nằm trong `netlify.toml` và `vercel.json`.

### Dùng database riêng

Khi có biến `DATABASE_URL`, web dùng Postgres đó (ví dụ Neon) thay cho Netlify Database, và lưu cả ảnh tải lên trong đó. Nhờ vậy có thể đổi giữa Vercel và Netlify mà không phải chép dữ liệu. Chỉ đặt biến này cho môi trường Production, để các bản xem thử không sửa dữ liệu thật.

1. Tạo một database Neon (vùng Singapore).
2. Trên Vercel hoặc Netlify, đặt ba biến cho Production: `DATABASE_URL`, `ADMIN_PASSWORD` và `MASTER_PASSWORD`.
3. Deploy. Bước build tạo bảng và nội dung ban đầu.
4. Để chép dữ liệu từ Netlify Database trong lúc build, đặt thêm ba biến tạm rồi deploy lại: `NETLIFY_SOURCE_DATABASE_URL` (connection string của database production trên Netlify), `NETLIFY_SOURCE_SITE_ID` và `NETLIFY_SOURCE_TOKEN` (personal access token, để chép ảnh). `scripts/import-from-netlify.mjs` chỉ đọc từ Netlify và chỉ chạy một lần. Có thể chạy khi web mới đã dùng rồi: bài mới và chỗ đã sửa trên Netlify được thêm vào, còn chỗ nào đã sửa trên web mới thì giữ nguyên. Tài khoản quản trị không được chép. Netlify phải đang còn credit, vì hết credit thì database bị khóa. Xong thì xóa ba biến và token đó.

Trang nào đã có phần “Sao lưu dữ liệu” trong `/admin/cai-dat` cũng chuyển được bằng tệp sao lưu. Tài khoản quản trị không nằm trong tệp.

### Chạy trên hosting Node.js thường (cPanel)

`npm run build:hosting` tạo thư mục `hosting-build/` chứa cả web, chạy được ngay mà không phải cài hay build gì trên hosting. Nén nội dung bên trong thư mục này thành tệp ZIP rồi tải lên.

- Cần Node.js 22.23.4 trở lên và một database PostgreSQL: của chính hosting, hoặc ở ngoài như Neon nếu hosting cho kết nối ra ngoài.
- Tệp khởi động là `app.cjs` (lệnh chạy: `node app.cjs`).
- Đặt bốn biến môi trường trong cPanel: `DATABASE_URL`, `ADMIN_PASSWORD`, `MASTER_PASSWORD` và `URL` (địa chỉ web, ví dụ `https://vesinhcarevn.net`).
- Mỗi lần khởi động, web tự tạo hoặc cập nhật các bảng còn thiếu.

Cách này không có CDN: mọi lượt xem đều do hosting và database xử lý.

Function trên Netlify không cho phép `require()` một ES module. Khi thêm thư viện có dùng cách này, hãy thêm nó và mọi gói nó cần vào `noExternal` trong `astro.config.mjs`, nếu không trang sẽ báo lỗi 500 dù chạy trên máy vẫn bình thường.
