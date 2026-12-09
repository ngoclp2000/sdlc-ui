# Orbit · SDLC UI

Orbit quan sát một session Claude Code trên máy cục bộ. Trong không gian làm việc 3D, Claude và các subagent di chuyển giữa khu đọc mã, chỉnh sửa, terminal, điều phối và khu nghỉ theo hoạt động ghi trong log. Chọn một agent để xem nhiệm vụ, công cụ đang gọi và các sự kiện gần nhất. Có thể xoay, thu phóng, chọn một khu hoặc bật camera theo dõi agent đã chọn. Chế độ danh sách cũng hỗ trợ chọn và xem chi tiết agent.

## Chạy trên máy có Claude Code

Cần Node.js 20.19+ hoặc 22.12+ và trình duyệt hỗ trợ WebGL 2 để xem bản đồ 3D.

```sh
git clone https://github.com/ngoclp2000/sdlc-ui.git
cd sdlc-ui
npm ci
npm run dev
```

Mở [http://127.0.0.1:3000](http://127.0.0.1:3000). Mở Claude Code và gửi một yêu cầu để tạo transcript, rồi chọn session trong Orbit. Session mới nhất được chọn mặc định. Có thể mở lại một session đã ghi hoặc chọn **Dữ liệu mẫu** để xem một lượt mô phỏng có thể tạm dừng và chạy lại.

Để chạy bản build, dùng `npm run build` rồi `npm start`. Chạy kiểm thử đọc transcript bằng `npm test`.

## Dữ liệu và trạng thái

- Orbit đọc `~/.claude/projects/<project>/<session-id>.jsonl` và transcript trong `<session-id>/subagents/`. Nếu Claude Code dùng thư mục cấu hình khác, hãy chạy Orbit với cùng giá trị biến môi trường `CLAUDE_CONFIG_DIR`.
- Giao diện theo dõi một session mỗi lần và làm mới khoảng mỗi hai giây. Subagent được phát hiện từ log riêng hoặc lời gọi công cụ `Agent` và `Task` trong transcript của session. Agent Teams có session độc lập nằm ngoài phạm vi màn hình này.
- Trạng thái phản ánh sự kiện đã ghi. **Đang hoạt động** biểu thị công việc được quan sát gần đây. **Chờ / nghỉ** biểu thị đã kết thúc lượt hoặc đã qua 90 giây kể từ tín hiệu hoạt động cuối. **Hoàn tất** và **Có lỗi** dựa vào kết quả hoặc thông báo của lượt chạy subagent.
- Orbit chỉ đọc log. API session mặc định phục vụ qua loopback trên máy đang chạy ứng dụng. Bản xem giao diện trên máy khác có thể dùng chế độ mẫu, trong đó ứng dụng không truy cập thư mục log.

## Bản xem trước với dữ liệu mẫu

```sh
npm run build
ORBIT_DEMO_ONLY=1 npm start -- --host 0.0.0.0
```
