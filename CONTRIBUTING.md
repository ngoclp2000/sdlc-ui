# Đóng góp cho Orbit SDLC

## Báo lỗi hoặc đề xuất tính năng

Mở [GitHub Issues](https://github.com/ngoclp2000/sdlc-ui/issues/new/choose) và chọn mẫu phù hợp. Ghi rõ phiên bản Orbit, hệ điều hành và màn hình liên quan. Nếu có thể, hãy thử tái hiện bằng **Xem demo**.

Issue và pull request ở đây công khai. Hãy che tên khách hàng, đường dẫn dự án và thông tin tài khoản. Không đăng token, tệp .env, transcript Claude, cơ sở dữ liệu SQLite hay trace Playwright của dự án thật.

## Chạy dự án

Cần Git và Node.js 22.13 trở lên. Từ thư mục dự án, chạy `npm ci` để cài các phiên bản phụ thuộc trong package-lock.json.

| Lệnh | Mục đích |
| --- | --- |
| `npm run demo` | Mở bản web chỉ dùng dữ liệu mẫu tại [localhost:3000](http://127.0.0.1:3000) |
| `npm run dev` | Đọc session cục bộ trong môi trường phát triển |
| `npm run desktop` | Build giao diện và chạy ứng dụng Electron |
| `npm test` | Chạy bộ kiểm thử Node.js |
| `npm run build` | Kiểm tra bản build Vite |
| `npm run package` | Tạo gói cho nền tảng hiện tại trong thư mục release |

## Gửi thay đổi

- Tạo nhánh từ `main`. Mô tả vấn đề, hành vi mong đợi và cách kiểm tra trong pull request.
- Với giao diện, dùng dữ liệu mẫu để chụp màn hình. Với thay đổi xử lý session, dùng fixture đã loại bỏ thông tin riêng tư.
- Chạy `npm test` và `npm run build`. Ghi lại nền tảng đã kiểm tra và những phần chưa kiểm tra được.
- [Hướng dẫn sử dụng](docs/guide.md) mô tả các luồng hiện có. Khi thay đổi hành vi, cập nhật phần liên quan. Khi phát hành, xem [quy trình ghi chú phiên bản](docs/guide.md#release-notes).
