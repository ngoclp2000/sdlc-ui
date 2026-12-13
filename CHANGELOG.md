# Orbit · Release Notes

Lịch sử thay đổi theo phiên bản, mới nhất ở đầu. Ngày tính theo UTC. Các phiên bản chưa có bản phát hành trên GitHub liên kết đến tag hoặc commit tương ứng.

## [v0.20.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.20.0) · 2026-12-13 · Lịch sử phiên bản ngay trong Orbit

- **Mới** Xem lịch sử Orbit từ phiên bản đầu tiên ngay trong ứng dụng, kể cả khi ngoại tuyến.
- **Mới** Tìm theo phiên bản hoặc từ khóa, lọc loại thay đổi và xem những gì có thêm sau bản bạn từng dùng.
- **Cải tiến** Mở ghi chú từ Tổng quan hoặc Cập nhật Orbit. Mỗi phiên bản có liên kết GitHub để đối chiếu.

## [v0.19.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.19.0) · 2026-12-13 · Workflow Automation

- **Mới** Kích hoạt luồng Factory khi có work item mới, spec thay đổi, testcase lỗi hoặc một luồng khác hoàn tất.
- **Mới** Chọn phạm vi theo checkout, module và phiên bản. Kiểm tra thử rồi chọn duyệt từng yêu cầu hoặc tự chạy sau Preflight.
- **Cải tiến** Lưu mốc theo dõi và nhật ký trong SQLite. Chặn lượt trùng, vòng lặp và yêu cầu có dữ liệu đã thay đổi.

## [v0.18.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.18.0) · 2026-12-13 · Project Memory

- **Mới** Lưu kiến thức của dự án theo checkout. Có thể lấy nội dung từ kết quả của một trạm và chỉnh sửa trước khi lưu.
- **Mới** Ghim phiên bản ghi chú vào từng trạm để dùng trong prompt và các vòng Auto Fix.
- **Cải tiến** Preflight kiểm tra phạm vi và trạng thái ghi chú. Lịch sử chạy giữ lại phiên bản thực tế đã dùng.

## [v0.17.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.17.0) · 2026-12-13 · Release Command Center

- **Mới** Xem mức độ sẵn sàng bàn giao của từng work item theo module và phiên bản, kèm kết quả kiểm thử và tài liệu còn thiếu.
- **Mới** Chọn nhiều work item, xem Preflight trước khi xếp hàng và xuất bảng bàn giao CSV.

## [v0.16.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.16.0) · 2026-12-13 · Auto Fix & Verify

- **Mới** Chạy các skill phân tích, sửa và kiểm thử lại khi Quality Gate phát hiện testcase lỗi.
- **Mới** Giới hạn số vòng, thời gian và token. Có thể yêu cầu duyệt từng vòng hoặc chỉ chạy lại các ca lỗi.
- **Cải tiến** Đối chiếu báo cáo Playwright sau mỗi vòng và dừng nếu kết quả không cải thiện hoặc thiếu bằng chứng.

## [v0.15.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.15.0) · 2026-12-13 · Work Item Cockpit

- **Mới** Xem tiến độ các trạm, session Claude, token, thời gian, tài liệu và lịch sử chạy của một work item trên cùng màn hình.
- **Mới** Mở kết quả Preflight, xem ca kiểm thử lỗi và so sánh báo cáo ngay trong Cockpit.

## [v0.14.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.14.0) · 2026-12-13 · Preflight Check

- **Mới** Kiểm tra môi trường Claude Code, skill, agent, tệp đầu vào và đường dẫn đầu ra trước khi chạy.
- **Cải tiến** Áp dụng cho lượt chạy tay, lịch và chạy lại. Kiểm tra lần nữa khi vào trạm để dùng được dữ liệu do bước trước tạo ra.

## [v0.13.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.13.0) · 2026-12-13 · Hướng dẫn tương tác

- **Mới** Nhấn F1 để xem hướng dẫn ngay trên màn hình đang mở hoặc khám phá 10 tour với dữ liệu mẫu.
- **Mới** Chuyển bước bằng bàn phím và tiếp tục chủ đề đã xem dở mà không gửi prompt cho Claude.

## [v0.12.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.12.0) · 2026-12-13 · Agent thực tế tại từng trạm

- **Mới** Theo dõi Claude và các agent con do skill tạo dựa trên ID session của từng trạm Factory.
- **Mới** Xem công việc, file, lệnh, token và context. Mở đúng agent trong văn phòng hoặc phát lại trạm đã kết thúc.

## [v0.11.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.11.0) · 2026-12-13 · Quality Gate

- **Mới** Đặt điều kiện qua trạm theo tỷ lệ đạt, số ca lỗi, flaky, bỏ qua và ngân sách token.
- **Mới** Yêu cầu duyệt thủ công và lưu quyết định. Trạm chờ duyệt vẫn giữ trạng thái khi mở lại Orbit.

## [v0.10.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.10.0) · 2026-12-13 · Factory 2.0 và thư viện dùng lại

- **Mới** Kéo nối các trạm theo nhánh thành công hoặc thất bại và giả lập đường đi trước khi chạy.
- **Mới** Lưu cấu hình agent, bộ skill và mẫu luồng dùng lại trong thư viện cục bộ.

## [v0.9.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.9.0) · 2026-12-13 · SDLC Factory và Spec Kit

- **Mới** Thiết kế dây chuyền riêng cho từng dự án từ mẫu Spec Kit. Sắp xếp trạm và chỉnh prompt, skill, lịch sử chat, đầu ra.
- **Mới** Theo dõi work item qua các trạm trong xưởng pixel và mở kết quả của từng bước.

## [v0.8.8](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.8) · 2026-12-11 · So sánh testcase Playwright

- **Mới** Chọn hai lần chạy của cùng work item để tìm ca đã hết lỗi, mới lỗi hoặc bị bỏ qua.
- **Mới** Xem chi tiết lỗi và mở trace Playwright khi có tệp tương ứng trong checkout.

## [v0.8.7](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.7) · 2026-12-11 · Chuyển dữ liệu SDLC sang SQLite

- **Cải tiến** Tự chuyển cấu hình luồng, lịch chạy, lịch sử chạy và phiên bản prompt, skill từ sdlc.json sang SQLite cục bộ khi nâng cấp.

## [v0.8.6](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.6) · 2026-12-11 · Lịch sử cấu hình từng bước

- **Mới** Xem các lần lưu prompt và skill, tra lại lượt chạy đã cung cấp thay đổi và khôi phục từng trường về phiên bản cũ.

## [v0.8.5](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.5) · 2026-12-11 · Lưu thay đổi từ lần chạy lại

- **Mới** Lưu riêng prompt hoặc skill đã thử thành công vào cấu hình bước ngay tại màn so sánh. Chỉ áp dụng khi bạn chủ động lưu.

## [v0.8.4](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.4) · 2026-12-11 · So sánh các lần chạy lại

- **Mới** Xem lịch sử chạy lại trên work item, nhận biết lần nào đã đổi prompt hoặc skill và so sánh kết quả với lần lỗi ban đầu.

## [v0.8.3](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.3) · 2026-12-11 · Chỉnh bước lỗi cho một lượt

- **Mới** Cập nhật prompt hoặc đổi skill ngay trên Tổng quan trước khi chạy lại. Cấu hình luồng đã lưu vẫn giữ nguyên.

## [v0.8.2](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.2) · 2026-12-11 · Chạy lại từ Tổng quan checkout

- **Mới** Chạy lại work item lỗi từ bước gặp sự cố hoặc chạy lại toàn bộ luồng mà không phải chuyển checkout.

## [v0.8.1](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.1) · 2026-12-11 · Tổng quan nhiều checkout

- **Mới** Theo dõi work item đang chạy, gặp lỗi và sắp đến lịch trên tất cả thư mục dự án đã cấu hình.

## [v0.8.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.8.0) · 2026-12-11 · Luồng SDLC cho checkout TFS

- **Mới** Đọc spec, testcase, dữ liệu kiểm thử và báo cáo theo module, phiên bản và mã work item trong checkout cục bộ.
- **Mới** Thiết kế các bước chạy bằng prompt và skill. Chọn giữ hoặc làm mới lịch sử chat, đặt lịch và tùy chỉnh báo cáo, hành động tiếp theo.

## [v0.7.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.7.0) · 2026-12-10 · Đang chờ bạn

- **Mới** Hiển thị yêu cầu chờ phản hồi ở Văn phòng nổi và Tổng quan. Mở thẳng session và agent đang cần bạn.
- **Mới** Kết nối hook Claude Code để duyệt quyền, trả lời câu hỏi, duyệt kế hoạch hoặc chuyển yêu cầu về Claude Code.

## [v0.6.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.6.0) · 2026-12-10 · Ghim và bấm xuyên Văn phòng nổi

- **Mới** Ghim một agent hoặc session để giữ đúng đối tượng cần theo dõi trên màn hình.
- **Mới** Bật tắt bấm xuyên bằng menu khay hoặc phím tắt để thao tác với ứng dụng bên dưới.

## [v0.5.1](https://github.com/ngoclp2000/sdlc-ui/tree/v0.5.1) · 2026-12-09 · Khôi phục chuyển động của agent

- **Sửa lỗi** Khôi phục hoạt ảnh trong văn phòng chính và cửa sổ nổi, bổ sung kiểm tra chuyển động trên Windows.
- **Cải tiến** Cho phép bật, tắt hoặc dùng tùy chọn giảm chuyển động của hệ điều hành cho cả hai cửa sổ.

## [v0.5.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.5.0) · 2026-12-09 · Văn phòng nổi

- **Mới** Xem những agent đang hoạt động trên cửa sổ pixel nhỏ luôn nổi khi cửa sổ chính đã ẩn.
- **Mới** Kéo cửa sổ, thu gọn, xem file hoặc lệnh và bấm vào nhân viên để mở đúng session.

## [v0.4.0](https://github.com/ngoclp2000/sdlc-ui/releases/tag/v0.4.0) · 2026-12-09 · Công cụ workspace và cập nhật Orbit

- **Mới** Thêm hộp cảnh báo, tìm kiếm xuyên session, báo cáo token theo dự án và tổng kết từng session.
- **Mới** Kiểm tra phiên bản desktop trên GitHub, tải bộ cài và xác minh kích thước cùng SHA-256.

## [v0.3.5](https://github.com/ngoclp2000/sdlc-ui/commit/aaeb8f35fdcab69928cf9dc5daed312a2df1623d) · 2026-12-09 · Tự khởi động khi đăng nhập

- **Mới** Cho phép mở Orbit ẩn trong khay hệ thống khi đăng nhập Windows, macOS hoặc Linux.
- **Sửa lỗi** Xử lý đúng các ký tự đặc biệt trong lệnh tự khởi động trên Linux.

## [v0.3.4](https://github.com/ngoclp2000/sdlc-ui/commit/55142a1ca2d49e66b14abb9a5b1e72f29a357829) · 2026-12-09 · Chạy nền trong khay hệ thống

- **Mới** Đóng cửa sổ bằng nút X để tiếp tục theo dõi và gửi thông báo. Chọn Thoát hẳn trong khay để dừng Orbit.
- **Sửa lỗi** Bỏ qua khay GTK khi Linux chạy trong môi trường không có màn hình.

## [v0.3.3](https://github.com/ngoclp2000/sdlc-ui/commit/68324366cf16cbed71c9ec6ad458ac029450d484) · 2026-12-09 · Thông báo ngưỡng sử dụng

- **Mới** Gửi thông báo desktop một lần mỗi khi agent vượt ngưỡng token hoặc context. Bấm để mở đúng session và agent.

## [v0.3.2](https://github.com/ngoclp2000/sdlc-ui/commit/283102ad5cf858146c06526218c2768d3cbee165) · 2026-12-09 · Cảnh báo token và context

- **Mới** Hiện cảnh báo trên đầu nhân viên khi gần đầy context hoặc dùng nhiều token. Đưa session vào mục Cần chú ý.

## [v0.3.1](https://github.com/ngoclp2000/sdlc-ui/commit/083c815775b5450c6c9377833aa1d2b2e6dffa10) · 2026-12-09 · Hoạt động trên đầu nhân viên

- **Mới** Hiện file đang đọc, lệnh đang chạy, mức sử dụng và thời gian làm việc của agent.
- **Cải tiến** Khi đông nhân viên, ưu tiên thông tin của agent được chọn hoặc đang được trỏ chuột.

## [v0.3.0](https://github.com/ngoclp2000/sdlc-ui/commit/c2343d7cbab10f7405efb320a85d6747bc708236) · 2026-12-09 · Văn phòng pixel

- **Cải tiến** Thay không gian 3D bằng văn phòng pixel 2D. Nhân viên di chuyển giữa các khu làm việc theo hoạt động thực tế trong log.

## [v0.2.4](https://github.com/ngoclp2000/sdlc-ui/commit/c804b09fde0e8f9322535d184693086c77cbe792) · 2026-12-09 · Token, context và Skills & Tools

- **Mới** Theo dõi mức tiêu thụ token và context của Claude cùng các agent con.
- **Mới** Tra cứu skill và công cụ đang được dùng trong các session.

## [v0.2.3](https://github.com/ngoclp2000/sdlc-ui/commit/79b8a09f20eed10086b6a19541d0b3379f1f1200) · 2026-12-09 · Chọn nguồn Claude Code

- **Mới** Đổi thư mục Claude Code khi dùng WSL hoặc CLAUDE_CONFIG_DIR riêng và xem đường dẫn Orbit đang quét.
- **Sửa lỗi** Giữ chính xác đường dẫn cấu hình đã lưu và làm rõ ví dụ đường dẫn WSL.

## [v0.2.2](https://github.com/ngoclp2000/sdlc-ui/commit/b33dff14569eff1e6e7a954af293453e1936838d) · 2026-12-09 · Phát lại session

- **Mới** Kéo thanh thời gian để xem đồng bộ trạng thái agent và nội dung hội thoại tại từng thời điểm.

## [v0.2.1](https://github.com/ngoclp2000/sdlc-ui/commit/1f3a6e9e5568682f41ecbe18fcc9d5100947075f) · 2026-12-09 · Session cần chú ý

- **Mới** Ghim session và mở thẳng agent hoặc tin nhắn liên quan khi có lỗi, phiên hoàn tất hoặc phản hồi mới.

## [v0.2.0](https://github.com/ngoclp2000/sdlc-ui/commit/217562b0f5b2b7f1fb09f6370480139c5cebf611) · 2026-12-09 · Orbit Desktop và Tổng quan

- **Mới** Mở ứng dụng desktop để tự tìm session Claude Code trên máy và chọn phiên cần theo dõi từ Tổng quan workspace.

## [v0.1.0](https://github.com/ngoclp2000/sdlc-ui/commit/5c84934d9c765567f29bd0e39baa377afab364a4) · 2026-12-09 · Bảng theo dõi Claude Code đầu tiên

- **Mới** Hiển thị Claude và các agent con trong không gian làm việc 3D theo log session cục bộ.
- **Cải tiến** Thêm chuyển động tương tác, cải thiện nhãn khi có nhiều agent và hiển thị hội thoại Claude theo thời gian thực.
