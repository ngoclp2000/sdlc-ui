<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/orbit.png">
  <img alt="Orbit SDLC — Văn phòng pixel hiển thị Claude và các agent đang đọc mã, sửa file và chạy lệnh" src="docs/images/orbit.gif" width="100%">
</picture>
</p>

<p align="center">
  <a href="https://github.com/ngoclp2000/sdlc-ui/releases/latest"><img alt="Bản phát hành mới nhất" src="https://img.shields.io/github/v/release/ngoclp2000/sdlc-ui?label=Orbit&amp;color=cef986&amp;labelColor=232832"></a>
  <a href="https://github.com/ngoclp2000/sdlc-ui/actions/workflows/verify.yml"><img alt="Kiểm thử" src="https://github.com/ngoclp2000/sdlc-ui/actions/workflows/verify.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/ngoclp2000/sdlc-ui/actions/workflows/desktop.yml"><img alt="Đóng gói desktop" src="https://github.com/ngoclp2000/sdlc-ui/actions/workflows/desktop.yml/badge.svg?branch=main"></a>
</p>

<p align="center">
  <strong><a href="https://github.com/ngoclp2000/sdlc-ui/releases/latest">Tải Orbit</a></strong> ·
  <a href="docs/guide.md">Hướng dẫn</a> ·
  <a href="CHANGELOG.md">Release Notes</a> ·
  <a href="https://github.com/ngoclp2000/sdlc-ui/issues">Phản hồi</a> ·
  <a href="docs/README.en.md">English</a>
</p>

**Orbit SDLC** là ứng dụng desktop giúp bạn theo dõi Claude Code trên máy và tự động hóa quy trình phát triển phần mềm. Mở một session để xem từng agent đang làm gì, phát lại thời điểm xảy ra lỗi hoặc duyệt bước tiếp theo ngay trong Orbit.

## Bắt đầu trong vài phút

1. **[Tải bộ cài mới nhất](https://github.com/ngoclp2000/sdlc-ui/releases/latest)** cho hệ điều hành của bạn. Bản desktop đã có sẵn Electron, không cần cài Node.js hay chạy npm.
2. Mở Orbit. Chọn một session Claude Code có sẵn hoặc bấm **Xem demo** để thử với 5 hay 96 agent.
3. Nhấn **F1** để khám phá từng màn hình. Nếu bạn dùng WSL hoặc cấu hình riêng, vào **Nguồn dữ liệu** để [chọn thư mục Claude Code](docs/guide.md#chọn-thư-mục-claude-code).

| Windows x64 | macOS Apple Silicon | macOS Intel | Linux x64 |
| :---: | :---: | :---: | :---: |
| [Tải .exe](https://github.com/ngoclp2000/sdlc-ui/releases/download/v0.20.0/Orbit-SDLC-0.20.0-win-x64.exe) | [Tải .dmg · arm64](https://github.com/ngoclp2000/sdlc-ui/releases/download/v0.20.0/Orbit-SDLC-0.20.0-mac-arm64.dmg) | [Tải .dmg · x64](https://github.com/ngoclp2000/sdlc-ui/releases/download/v0.20.0/Orbit-SDLC-0.20.0-mac-x64.dmg) | [Tải .AppImage](https://github.com/ngoclp2000/sdlc-ui/releases/download/v0.20.0/Orbit-SDLC-0.20.0-linux-x86_64.AppImage) |

Các liên kết trực tiếp trên dành cho [v0.20.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.20.0). Windows chưa có chữ ký nhà phát hành, macOS chưa được Apple notarize. Trên Linux, cấp quyền thực thi cho AppImage trước khi mở.

## Từ session đến work item

**Work Item Cockpit** đặt tiến độ từng trạm, các agent đang chạy, thời gian, token và kết quả Playwright cạnh nhau. Chọn một trạm để xem prompt, phản hồi và bằng chứng kiểm thử của chính lần chạy đó.

[![Work Item Cockpit với 6 trạm Spec Kit, 5 agent và kết quả kiểm thử Playwright trên dữ liệu mẫu](docs/images/cockpit.png)](docs/guide.md#work-item-cockpit)

| Bạn muốn làm gì? | Mở trong Orbit |
| --- | --- |
| Biết agent đang sửa file nào hoặc cần bạn duyệt gì | [Văn phòng nổi](docs/guide.md#ứng-dụng-desktop) · [Đang chờ bạn](docs/guide.md#đang-chờ-bạn) |
| Tìm lại phản hồi của Claude và kiểm tra lượng token đã dùng | [Hội thoại](docs/guide.md#theo-dõi-hội-thoại) · [Báo cáo token](docs/guide.md#công-cụ-ở-tổng-quan) |
| Chọn work item và thử chạy lần đầu | [Bắt đầu luồng SDLC](docs/guide.md#bắt-đầu-luồng-sdlc) |
| Tạo luồng theo dự án, chọn skill và giữ hoặc làm mới lịch sử chat | [Factory 2.0](docs/guide.md#sdlc-factory-20) · [Project Memory](docs/guide.md#project-memory) |
| Xác minh điều kiện chạy, so sánh testcase, sửa và kiểm thử lại | [Preflight](docs/guide.md#preflight-check) · [Quality Gate](docs/guide.md#quality-gate-và-duyệt-thủ-công) · [Auto Fix & Verify](docs/guide.md#auto-fix--verify) |
| Theo dõi nhiều checkout TFS, đặt lịch và kiểm tra trước bàn giao | [Checkout](docs/guide.md#luồng-sdlc-với-checkout-tfs) · [Release Command Center](docs/guide.md#release-command-center) |

## Khám phá giao diện

<details>
<summary><strong>Văn phòng pixel</strong> · Theo dõi agent và phát lại session</summary>

Claude Code và skill quyết định khi nào cần thêm agent. Orbit đọc hoạt động từ transcript để hiển thị nhân viên tương ứng. Bấm vào từng người để xem tác vụ, context và hội thoại.

![Văn phòng pixel hiển thị hoạt động của từng agent](docs/images/office.png)

</details>

<details>
<summary><strong>SDLC Factory</strong> · Thiết kế nhánh thành công và thất bại</summary>

Ví dụ, khi kiểm thử đạt, chuyển sang bàn giao. Khi có lỗi, chuyển sang phân tích. Bạn có thể giả lập đường đi của từng nhánh trước khi gọi Claude.

![Sơ đồ kiểm thử rẽ nhánh sang bàn giao hoặc phân tích lỗi](docs/images/graph.png)

</details>

<details>
<summary><strong>Workflow Automation</strong> · Kích hoạt luồng khi spec thay đổi</summary>

Chọn checkout và phạm vi theo module, phiên bản. Kiểm tra thử quy tắc rồi bật chế độ duyệt trước hoặc tự chạy sau Preflight. [Xem hướng dẫn về giới hạn và chống lặp](docs/guide.md#workflow-automation).

![Quy tắc rà soát khi spec thay đổi và hàng đợi duyệt](docs/images/automation.png)

</details>

## Dữ liệu và quyền chạy

- **Theo dõi** — Orbit đọc log Claude Code cục bộ. Cấu hình, lịch chạy và lịch sử SDLC nằm trong SQLite trên máy. Ảnh trên dùng dữ liệu mẫu.
- **Tương tác** — Bật [hook Claude Code](docs/guide.md#đang-chờ-bạn) nếu muốn duyệt quyền và trả lời từ Orbit.
- **Chạy luồng** — Cần Claude Code CLI đã đăng nhập. Claude có thể tiêu tốn token và sửa tệp theo quyền được cấp. Quy tắc Automation mới mặc định tạm dừng. TFS cần được đồng bộ xuống checkout cục bộ.

## Chạy thử từ mã nguồn

Dùng Git và Node.js 22.13 trở lên trên máy có Claude Code.

```sh
git clone https://github.com/ngoclp2000/sdlc-ui.git
cd sdlc-ui
npm ci
npm run dev
```

Mở [localhost:3000](http://127.0.0.1:3000). Trong **Nguồn dữ liệu**, dán đường dẫn Claude Code để đổi nơi quét session và skill. Mở **Luồng SDLC → Chọn checkout**, dán đường dẫn tới dự án rồi bấm **Lưu checkout**. Thanh điều hướng trên cùng cho phép chuyển giữa Work items, Factory, Cockpit, Release, Memory và Automation.

Web cục bộ và Desktop (`npm run desktop`) đều hỗ trợ thiết kế, chạy và hẹn giờ luồng. Hai bản dùng hồ sơ SQLite riêng. Giữ máy chủ web chạy để thực hiện lịch trên web. Chế độ `npm run demo` chỉ dùng dữ liệu mẫu, không đọc tệp trên máy.

[Đóng góp](CONTRIBUTING.md) · [Báo lỗi](https://github.com/ngoclp2000/sdlc-ui/issues/new/choose) · [Hướng dẫn đầy đủ](docs/guide.md) · [Lịch sử từ v0.1.0](CHANGELOG.md)
