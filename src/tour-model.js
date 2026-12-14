// The same instructions work against an open view or a read-only example.
// Selectors are scoped to one surface. No step dispatches an action to a control.
const step = (scene, target, title, text, expand) => ({ scene, target, title, text, expand });
export const tours = [
  { id: 'overview', name: 'Làm quen với Orbit', steps: [
    step('home', '.source-path', 'Kết nối Claude Code', 'Orbit tự tìm transcript trên máy. Nếu thiếu session, mở Nguồn dữ liệu và chọn thư mục Claude đang dùng, kể cả thư mục WSL hoặc CLAUDE_CONFIG_DIR riêng.'),
    step('home', '.attention-panel', 'Ưu tiên việc cần bạn xử lý', 'Mở một thông báo để đến đúng agent hoặc tin nhắn. Với yêu cầu chờ duyệt, hãy đọc kỹ quyền Claude xin trước khi quyết định.'),
    step('home', '.attention-panel .attention-notice.waiting', 'Trả lời khi Claude đang chờ', 'Trên Desktop, vào Nguồn dữ liệu → Bật tương tác Claude Code rồi mở lại session. Bấm yêu cầu trong Tổng quan hoặc Văn phòng nổi để trả lời câu hỏi hay duyệt quyền cho đúng session.'),
    step('home', '.overview-directory', 'Tìm và ghim session', 'Chọn một session để vào văn phòng. Bấm ghim ở cuối dòng để giữ session trong mục cần chú ý. Bấm lại để bỏ ghim.'),
    step('home', 'nav.workspace-tools-nav', 'Tìm lại việc đã làm', 'Dùng Tìm xuyên session để tra file, lệnh hay tin nhắn. Mở Báo cáo token để xem mức sử dụng theo dự án trong 7 hoặc 30 ngày.'),
    step('home', '.overview-heading .heading-actions', 'Theo dõi khi đang viết code', 'Trên Desktop, bật Văn phòng nổi để xem agent bên cạnh IDE. Trong menu khay, bật bấm xuyên hoặc tự khởi động ẩn. Đóng cửa sổ chính vẫn giữ theo dõi.'),
  ] },
  { id: 'office', name: 'Văn phòng & hội thoại', steps: [
    step('office', '.office-rooms', 'Chọn khu vực làm việc', 'Mỗi phòng nhóm các agent theo hoạt động gần nhất. Chọn Terminal để tìm agent đang chạy lệnh, hoặc Toàn cảnh để xem cả văn phòng.'),
    step('office', '.office-stage', 'Xem Claude giao việc', 'Mỗi nhân viên đại diện cho một agent trong session. Claude và skill quyết định số agent. Từ 9 agent trở lên, rê chuột hoặc chọn nhân viên để xem nhãn tác vụ.'),
    step('office', '.inspector .current-card', 'Xác định file hoặc lệnh', 'Chọn nhân viên rồi xem mục Đang làm. Khi agent đã dừng, khung này hiển thị hoạt động gần nhất trong transcript.'),
    step('chat', '.observer-panel .observer-tabs', 'Đọc câu trả lời của Claude', 'Chuyển sang Hội thoại để theo dõi prompt và phản hồi. Cuộn lên để đọc tin cũ rồi dùng Đến mới nhất để tiếp tục theo dõi.'),
    step('chat', '.timeline-heading', 'Lần theo sự kiện', 'Lọc nhật ký theo agent để xem thứ tự đọc file, chạy lệnh và nhận kết quả. Chọn một sự kiện để tìm nhân viên tương ứng.'),
  ] },
  { id: 'replay', name: 'Phát lại & token', steps: [
    step('replay', '.replay-track', 'Quay về thời điểm có lỗi', 'Trong session, bấm Phát lại rồi kéo thanh thời gian. Bản đồ, hội thoại và token cùng trở về mốc đã chọn.'),
    step('replay', '.replay-actions', 'Đi từng sự kiện', 'Dùng hai nút cạnh nút phát để lùi hoặc tiến một sự kiện. Chọn tốc độ cao hơn khi cần rà nhanh một session dài.'),
    step('replay', '.replay-live', 'Trở về trực tiếp', 'Bấm Về trực tiếp để theo dõi hoạt động mới. Phát lại chỉ đọc nhật ký, không chạy lại bất kỳ lệnh nào.'),
    step('replay', '.context-box', 'Phân biệt token và context', 'Tổng token cộng dồn trong session. Context phản ánh lượng token đầu vào gần nhất của agent được chọn. Nếu log thiếu giới hạn, bạn có thể đặt mức tham chiếu.'),
    step('replay', '.usage-alert-settings', 'Đặt ngưỡng cảnh báo', 'Mở Ngưỡng cảnh báo để chỉnh phần trăm context và tổng token mỗi agent. Các mức này áp dụng cho mọi session. Desktop có thể báo khi ứng dụng ở khay.', '.usage-alert-settings'),
  ] },
  { id: 'skills', name: 'Skills & Tools', steps: [
    step('skills', '.library-source', 'Kiểm tra phạm vi', 'Mở Skills & Tools ở thanh bên. Trên Desktop, chọn session để xem thêm tài nguyên của dự án. Các thay đổi cấu hình cá nhân ảnh hưởng đến mọi dự án.'),
    step('skills', '.library-toolbar', 'Tra cứu skill', 'Tìm theo tên hoặc mô tả. Nếu có plugin, chọn Chỉ plugin để lọc. Dùng tên đầy đủ dạng plugin:skill trong Factory.'),
    step('skills', '.library-row', 'Chọn cách gọi skill', 'Với skill có thể chỉnh sửa, cột cuối cho phép đổi chế độ hiển thị hoặc chỉ gọi thủ công. Tên skill có thể dùng trong mục Skill hoặc lệnh Claude của trạm.'),
    step('tools', '.library-toolbar', 'Kiểm tra quyền dùng tool', 'Chọn Tools để xem các công cụ đã gọi. Chặn hoặc gỡ chặn trên Desktop sẽ sửa quy tắc cá nhân. Quy tắc của dự án vẫn có thể hạn chế tool.'),
    step('tools', '.library-mcp', 'Nhận biết công cụ MCP', 'Đối chiếu danh sách máy chủ MCP với tên công cụ dạng mcp__… trước khi dùng một skill phụ thuộc vào dịch vụ bên ngoài.'),
  ] },
  { id: 'checkout', name: 'Tổng quan checkout', steps: [
    step('checkout', '.sdlc-header-controls:has([data-tour=checkout])', 'Thêm checkout TFS', 'Dùng Chọn checkout cho dự án đầu tiên hoặc Thêm checkout cho dự án tiếp theo. Chọn thư mục chứa .specify. Mở Tùy chỉnh thư mục và liên kết TFS để đổi đường dẫn.'),
    step('checkout', '.sdlc-overview-filters', 'Tìm trên nhiều checkout', 'Gõ mã work item, module hoặc tên luồng. Nếu hai checkout có cùng mã, lọc theo thư mục trước khi mở.'),
    step('checkout', '[data-queue=active]', 'Xem hàng đợi', 'Chọn work item đang chạy để mở lịch sử. Từ đó bấm Xem trong Factory để theo dõi trạm và agent.'),
    step('checkout', '[data-queue=issues]', 'Xử lý lần chạy lỗi', 'Mở Chạy lại để chọn bắt đầu từ bước lỗi hoặc chạy lại cả luồng. Có thể sửa prompt và skill riêng cho lần thử.'),
    step('checkout', '[data-queue=upcoming]', 'Kiểm tra lịch sắp tới', 'Chọn một lịch để mở đúng checkout và work item. Kiểm tra múi giờ và bản luồng đã lưu trước khi cho chạy qua đêm.'),
  ] },
  { id: 'items', name: 'Work item & đặt lịch', steps: [
    step('docs', '.sdlc-tree', 'Chọn đúng work item', 'Trong Luồng SDLC → Work items, tìm theo mã hoặc mở lần lượt module, bản phát hành và mã công việc.'),
    step('docs', '.sdlc-files', 'Đối chiếu tài liệu', 'Mở spec.md, testcase.md và dữ liệu JSON cùng mã. Kiểm tra tài liệu đầu vào trước khi giao việc cho skill.'),
    step('docs', '.sdlc-steps', 'Sắp xếp các bước', 'Ở Điều phối, chọn luồng rồi mở từng bước để sửa prompt, skill và đầu ra. Dùng mũi tên để đổi thứ tự hoặc mở Factory để thiết kế bằng sơ đồ.'),
    step('docs', '.pf-open', 'Kiểm tra trước khi chạy', 'Bấm Preflight để xem lỗi và cảnh báo của bản nháp. Chọn số bước để chỉnh điều kiện. Kiểm tra lại sau khi bổ sung tệp hoặc cài skill. Orbit tự kiểm tra khi đến giờ và khi chạy lại.'),
    step('docs', '.sdlc-primary-actions', 'Lưu trước khi chạy', 'Lưu luồng chỉ ghi cấu hình. Chạy luồng mở Preflight để bạn kiểm tra trước khi xác nhận gọi Claude. Hãy đọc kỹ những bước có thể sửa mã nguồn.'),
    step('schedule', '.sdlc-schedule-form', 'Hẹn giờ chạy', 'Chọn Lịch chạy, đặt giờ địa phương và chọn một lần hoặc hằng ngày. Lịch giữ bản luồng ở thời điểm đặt. Để áp dụng thay đổi sau này, hãy tạo lại lịch.'),
    step('schedule', '.sdlc-jobs', 'Theo dõi lịch đã đặt', 'Kiểm tra mã work item và thời điểm chạy tiếp theo. Giữ máy chủ web hoặc Orbit Desktop chạy khi đến giờ. Nút thùng rác xóa lịch đã chọn.'),
  ] },
  { id: 'cockpit', name: 'Work Item Cockpit', steps: [
    step('cockpit', '.cp-heading', 'Theo dõi một work item', 'Mở Cockpit từ Tổng quan checkout hoặc Work items. Bấm vào mã để đổi công việc. Chọn một lần chạy để giữ nguyên khi có lần mới.'),
    step('cockpit', '.cp-metrics', 'Đọc chỉ số', 'Số agent thuộc trạm đang chọn. Thời gian và token tính cho cả lần chạy. Orbit bỏ qua token của những trạm dùng lại.'),
    step('cockpit', '.production', 'Chọn trạm trong xưởng', 'Bấm một trạm để xem prompt, phản hồi, báo cáo và session Claude tương ứng.'),
    step('cockpit', '.crew-focus', 'Xem agent đang làm gì', 'Chọn agent để xem tệp hoặc lệnh, token và context. Mở session rồi bấm Về Cockpit để quay lại đúng trạm.'),
    step('cockpit', '.cp-checks', 'Xem lại Preflight', 'Đây là kết quả ghi lúc chạy. Muốn kiểm tra môi trường hiện tại, mở Chạy mới, chọn luồng đã lưu và bấm Preflight.'),
    step('cockpit', '.cp-tests', 'Xác định nguồn kết quả', 'Kiểm tra nhãn nguồn trước khi đọc tỷ lệ đạt. Bấm Lỗi để xem từng ca và trace nếu có. Chọn So sánh để đối chiếu hai báo cáo.'),
    step('cockpit', '.cp-files', 'Đọc tài liệu tại chỗ', 'Bấm vào tệp để mở nội dung hiện có trong checkout. Các báo cáo của lần chạy nằm bên dưới tài liệu.'),
    step('cockpit', '.cp-history', 'Quay lại lần chạy cũ', 'Chọn một dòng để xem lại. Xem chi tiết mở lịch sử để đối chiếu lần chạy lại với lần lỗi trước đó.'),
  ] },
  { id: 'design', name: 'Thiết kế Factory', steps: [
    step('design', '.factory-tools .factory-actions', 'Tạo luồng cho dự án', 'Vào Factory → Thiết kế. Tạo từ Spec Kit để có bộ bước ban đầu hoặc nhân bản một luồng đã có.'),
    step('design', '.factory:has(.factory-tools) .graph-stage', 'Nối các trạm', 'Kéo từ chấm xanh khi thành công hoặc chấm đỏ khi lỗi đến đầu vào của trạm phía sau. Chọn một trạm để sửa cấu hình bên dưới.'),
    step('design', '.sdlc-step-body > .sdlc-form-row:first-child', 'Giao việc cho skill', 'Điền tên bước và skill đã cài. Để trống skill nếu chỉ dùng prompt. Trong ô Prompt bên dưới, mô tả đầu vào và kết quả bạn muốn nhận.'),
    step('design', '[data-tour=role]', 'Chọn vai trò cho trạm', 'Có thể chỉ định agent chính và chỉ dẫn riêng. Không cần khai báo danh sách nhân viên. Khi skill gọi thêm subagent, Orbit sẽ hiển thị họ theo session Claude Code.', '[data-tour=role]'),
    step('design', '.sdlc-step-body > label:has(select:enabled)', 'Giữ hay làm mới session', 'Từ bước thứ hai, giữ session nếu cần ngữ cảnh trước đó. Chọn session mới để tách công việc và dùng tệp báo cáo làm đầu vào.'),
    step('design', '[data-tour=output]', 'Tùy chỉnh đầu ra', 'Đặt tên tệp và mẫu báo cáo. Dùng {{result}} cho phản hồi của bước này. Việc cần làm tiếp sẽ được chuyển vào prompt của trạm kế tiếp.', '[data-tour=output]'),
    step('design', '.pf-editor', 'Điều kiện trước mỗi trạm', 'Chọn Bắt buộc từ đầu cho tệp phải có sẵn. Nếu trạm trước tạo testcase, chọn Bắt buộc khi tới bước. Chọn Cảnh báo để vẫn cho phép chạy khi thiếu.', '.pf-editor'),
    step('design', '.factory-view .factory-actions', 'Lưu mẫu để dùng lại', 'Lưu agent để giữ một vai trò, hoặc Lưu bộ skill cho cả dây chuyền. Trong Thư viện, chọn phạm vi một checkout hoặc mọi checkout trên máy.'),
    step('design', '[aria-label="Giả lập nhánh"]', 'Thử đường đi trước khi chạy', 'Giả lập lỗi tại một trạm để kiểm tra nhánh xử lý. Giả lập không gọi Claude. Khi đã sẵn sàng, chọn Lưu luồng hoặc Lưu và chạy.'),
  ] },
  { id: 'factory', name: 'Theo dõi agent trong xưởng', steps: [
    step('factory', '.factory-controls:has([aria-label="Lần chạy"])', 'Mở đúng lần chạy', 'Ở Factory → Theo dõi, chọn work item và lần chạy. Kiểm tra tên luồng cùng thời điểm bắt đầu nếu có nhiều lần chạy lại.'),
    step('factory', '.factory-station[data-status=running]', 'Tìm trạm đang hoạt động', 'Trong Xưởng pixel, kiện hàng mang mã work item đánh dấu trạm hiện tại. Chọn trạm khác để xem lại, rồi bấm Theo trạm đang chạy để quay về.'),
    step('factory', '.crew-list', 'Chọn nhân viên', 'Danh sách lấy từ transcript trong khoảng thời gian của trạm. Khi đông, dùng ô tìm kiếm để lọc theo tên, lệnh hoặc đường dẫn file.'),
    step('factory', '.crew-focus', 'Mở session của agent', 'Xem tác vụ, token, context và thời gian của nhân viên đang chọn. Mở session đưa bạn đến đúng agent. Trạm đã kết thúc có nút Phát lại.'),
    step('factory', '.factory-progress', 'Kiểm tra tiến độ', 'Theo dõi số trạm hoàn tất và thời gian chạy. Lịch sử mở các lần chạy của work item. Dừng sẽ kết thúc lần đang xem.'),
  ] },
  { id: 'gate', name: 'Quality Gate & duyệt', steps: [
    step('gateSetup', '.gate-editor .gate-toggle', 'Bật kiểm tra sau trạm', 'Trong Thiết kế, bật Quality Gate ở trạm cần kiểm tra. Tắt kiểm tra Playwright và chọn Luôn chờ duyệt nếu chỉ cần duyệt spec hoặc kế hoạch.'),
    step('gateSetup', '.gate-fields', 'Đặt tiêu chí kiểm thử', 'Tỷ lệ đạt tính cả ca flaky và bỏ qua trong mẫu số. Mỗi trạm cần một tệp JSON mới, tên riêng trong thư mục lần chạy. Thiếu báo cáo sẽ đi theo nhánh lỗi.'),
    step('gateSetup', '.gate-editor label:has(select)', 'Chọn lúc cần duyệt', 'Bạn có thể tự động theo kết quả hoặc chờ duyệt. Nếu đặt ngân sách, Orbit cũng sẽ hỏi sau trạm khi vượt mức hoặc thiếu dữ liệu token.'),
    step('checkout', '[data-queue=waiting]', 'Tìm việc đang chờ', 'Chọn work item ở mục Chờ bạn duyệt hoặc bấm thông báo desktop. Trong lúc chờ, các lần chạy khác vẫn có thể tiếp tục.'),
    step('gate', '.gate-numbers', 'Đọc kết quả trước khi duyệt', 'Kiểm tra số ca đạt, lỗi và lý do bị giữ lại. Mở tệp JSON để xem chi tiết. Ghi chú của bạn sẽ đi vào nhật ký và được gửi cho trạm tiếp theo.'),
    step('gate', '.gate-actions', 'Chọn nhánh tiếp theo', 'Đọc đích dưới từng nút. Duyệt đi theo nhánh thành công, Từ chối theo nhánh lỗi. Dùng Dừng nếu không muốn chạy thêm bước nào.'),
  ] },
  { id: 'repair', name: 'Auto Fix & Verify', steps: [
    step('repairSetup', '.fix-editor .gate-toggle', 'Bật vòng sửa', 'Trong Factory → Thiết kế, bật Quality Gate, kiểm tra Playwright và Auto Fix & Verify. Orbit chỉ sửa khi có báo cáo hợp lệ, có ca lỗi và chưa đạt ngưỡng.'),
    step('repairSetup', '.fix-editor .fix-skill', 'Chọn skill cho ba pha', 'Điền skill phân tích, sửa code và kiểm thử lại. Để trống để dùng prompt mặc định. Claude và skill quyết định việc gọi subagent.'),
    step('repairSetup', '.fix-editor label:has(select)', 'Chọn phạm vi', 'Chạy toàn bộ giúp phát hiện lỗi mới. Chỉ chạy ca lỗi sẽ giữ kết quả cũ cho các ca khác. Có thể giữ session hoặc mở mới cho từng pha.'),
    step('repairSetup', '.fix-editor .gate-fields', 'Đặt giới hạn', 'Đặt số vòng, thời gian và token. Orbit kiểm tra token khi Claude trả lời. Khi số lỗi không giảm, vòng sửa dừng.'),
    step('repair', '.fix-progress', 'Kiểm tra trước khi sửa', 'Xem ngân sách, phạm vi và các skill. Khi vòng sửa kết thúc, mở từng vòng để xem thay đổi và đối chiếu hai báo cáo.'),
    step('repair', '.gate-actions', 'Duyệt một vòng', 'Duyệt cho phép Claude sửa mã trong checkout. Không sửa đi theo nhánh lỗi. Nếu bật duyệt kết quả cuối, Orbit sẽ hỏi riêng sau kiểm thử.'),
  ] },
  { id: 'results', name: 'Testcase & chạy lại', steps: [
    step('tests', '.sdlc-test-select', 'So sánh hai lần kiểm thử', 'Vào Work items → Kết quả → So sánh testcase. Chọn hai báo cáo Playwright của cùng work item, đặt bản cũ ở Lần đối chiếu rồi bấm So sánh.'),
    step('tests', '.sdlc-test-filters', 'Tìm ca mới lỗi', 'Lọc ca mới lỗi, hết lỗi hoặc bị bỏ qua. Mở một dòng để so sánh chi tiết và xem trace Playwright trên Desktop nếu có tệp.'),
    step('retry', '.sdlc-retry-editor', 'Thử prompt khác khi gặp lỗi', 'Trong Tổng quan checkout → Chạy lại, sửa prompt hoặc skill của bước lỗi. Lần thử dùng cấu hình tạm, các lần chạy sau vẫn dùng bản đã lưu.', '.sdlc-retry'),
    step('history', '.sdlc-compare-body > .sdlc-compare-grid', 'Đánh giá lần chạy lại', 'Ở Work items → Lần chạy, mở So sánh với lần lỗi. Đọc kết quả trước và sau để kiểm tra thay đổi có thực sự xử lý được lỗi hay không.', '.sdlc-compare'),
    step('history', '.sdlc-compare-save', 'Giữ lại thay đổi tốt hơn', 'Chỉ bấm lưu prompt hoặc skill khi muốn áp dụng cho các lần sau. Nếu cần hoàn tác, mở Lịch sử prompt và skill tại bước tương ứng để khôi phục.', '.sdlc-compare'),
  ] },
  { id: 'release', name: 'Release Command Center', steps: [
    step('release', '.rc-scope', 'Chọn phạm vi bàn giao', 'Chọn phiên bản rồi lọc theo module. Tìm theo mã hoặc tiêu đề. Dùng Làm mới khi vừa đồng bộ tài liệu từ TFS.'),
    step('release', '.rc-summary', 'Tìm việc cần xử lý', 'Bấm một nhóm trạng thái để lọc bảng. Bấm lại để xem tất cả. Đang xử lý gồm cả xếp hàng, chạy và sửa lỗi.'),
    step('release', '.rc-policy', 'Kiểm tra tiêu chí', 'Mở Tiêu chí để đổi tỷ lệ đạt. Mọi work item cần có spec, testcase, bằng chứng triển khai và kết quả không có ca lỗi.'),
    step('release', '.rc-name', 'Xem bằng chứng', 'Bấm tên để xem lý do và đường dẫn báo cáo. Dùng mũi tên cuối dòng để mở đúng Cockpit, kiểm tra lỗi hoặc duyệt vòng sửa.'),
    step('release', '.rc-batch', 'Chạy theo lô', 'Chọn tối đa 25 mục và một luồng đã lưu. Kiểm tra cảnh báo Preflight rồi xác nhận các mục được phép xếp hàng.'),
    step('release', '.rc-export', 'Xuất báo cáo bàn giao', 'CSV gồm mọi dòng khớp bộ lọc trên tất cả các trang. Ô chọn chỉ dùng để chạy luồng.'),
  ] },
  { id: 'memory', name: 'Project Memory', steps: [
    step('memory', '.pm-filters', 'Tìm kiến thức của checkout', 'Lọc theo loại hoặc phạm vi, tìm theo nội dung và mã work item. Chọn đúng checkout ở góc trên trước khi thêm ghi chú.'),
    step('memory', '.pm-list', 'Chọn ghi chú để xem', 'Mỗi ghi chú thuộc một checkout. Khi chạy, Orbit bỏ qua ghi chú của module khác và báo trong Preflight.'),
    step('memory', '.pm-detail select', 'Xem lại phiên bản', 'Chọn một bản cũ để đọc và khôi phục thành bản mới. Luồng và lịch đã lưu tiếp tục dùng phiên bản được ghim.'),
    step('memory', '.pm-source', 'Lần về kết quả gốc', 'Trong Cockpit hoặc Factory, chọn Lưu vào Memory ở một trạm. Rút gọn nội dung và bỏ dữ liệu nhạy cảm. Bấm liên kết này để xem lại lần chạy nếu còn lịch sử.'),
    step('memory', '.pm-links', 'Gắn kiến thức vào trạm', 'Mở Factory → Thiết kế, chọn trạm và mở Project Memory. Chọn tối đa 5 ghi chú rồi lưu luồng. Đọc Preflight trước khi chạy. Lưu trữ ghi chú sẽ chặn các trạm cần ghi chú đó.'),
  ] },
  { id: 'automation', name: 'Workflow Automation', steps: [
    step('automation', '.wa-toolbar .primary', 'Tạo quy tắc', 'Chọn sự kiện, phạm vi và luồng đã lưu. Dùng chế độ duyệt trước trong lần đầu. Quy tắc mới luôn tạm dừng.'),
    step('automation', '.wa-route', 'Đọc điều kiện kích hoạt', 'Orbit theo dõi checkout trên máy. Khi bật, tệp sẵn có chỉ dùng làm mốc. Sự kiện từ Factory dùng kết quả cuối sau Auto Fix.'),
    step('automation', '.wa-limits', 'Giới hạn số lần chạy', 'Thời gian nghỉ tính riêng cho từng work item. Giới hạn mỗi giờ áp dụng cho cả quy tắc. Orbit chặn vòng lặp và mục đang bận.'),
    step('automation', '.wa-try', 'Thử trước khi bật', 'Chọn work item để kiểm tra luồng đã ghim. Kiểm tra thử không gửi prompt cho Claude.'),
    step('automation', '.wa-attention', 'Duyệt yêu cầu', 'Mở Chờ duyệt, xem sự kiện và Preflight. Orbit chỉ xếp hàng sau khi bạn xác nhận.'),
    step('automation', '.wa-toolbar .sdlc-tabs', 'Tra cứu nhật ký', 'Mở Nhật ký để xem lý do bỏ qua hoặc đi tới lần chạy nguồn và lần chạy tự động trong Cockpit.'),
  ] },
];

export const localSteps = [
  step('local', '.launch-progress', 'Bắt đầu một lượt chạy', 'Chọn work item và luồng rồi kiểm tra trước khi chạy. Bấm vào bước có dấu tích để đổi lựa chọn.'),
  step('local', '.launch-search', 'Tìm việc trong dự án', 'Gõ mã, tên, module hoặc phiên bản. Công việc có thể chạy hiện trước. Mục đang bận mở lượt chạy trong Cockpit.'),
  step('local', '.launch-steps', 'Đọc trước khi chạy', 'Mở từng bước để đọc prompt và xem đầu ra. Chọn Tùy chỉnh để sửa trong Factory hoặc kiểm tra với Preflight. Chỉ khi xác nhận thì lượt chạy mới bắt đầu.'),
  step('local', '.launch-activity', 'Theo dõi dự án hiện tại', 'Mở yêu cầu duyệt, lỗi, lượt chạy hoặc lịch. Chọn Tổng quan checkout ở đầu trang để xem tất cả dự án.'),
  step('local', '.launch-context', 'Xem hồ sơ trước khi chạy', 'Kiểm tra mã số, module và phiên bản. Bấm Xem tài liệu và kết quả để đọc spec hoặc so sánh testcase.'),
  ...tours.find((tour) => tour.id === 'automation').steps,
  ...tours.find((tour) => tour.id === 'memory').steps,
  step('local', '.pm-picker', 'Chọn kiến thức cho trạm', 'Ghim phiên bản, xem nội dung và kiểm tra phạm vi trước khi lưu. Có thể cập nhật từng ghi chú nếu có bản mới.'),
  step('local', '.pm-capture', 'Lưu kinh nghiệm từ kết quả', 'Rút gọn kết quả, kiểm tra dữ liệu nhạy cảm, chọn phạm vi rồi mới lưu.'),
  ...tours.find((tour) => tour.id === 'release').steps,
  step('local', '.sdlc-start', 'Kết nối dự án đầu tiên', 'Bấm Chọn checkout và nhập đường dẫn tới thư mục gốc chứa .specify trên máy chạy Orbit. Trên Desktop có thể bấm Duyệt để chọn.'),
  step('local', '.sdlc-view-tabs', 'Chuyển khu vực SDLC', 'Tổng quan gom việc của mọi checkout. Cockpit theo dõi một work item. Work items mở tài liệu và lịch chạy. Factory dùng để thiết kế luồng hoặc theo dõi từng trạm.'),
  step('local', '[aria-label="Nội dung work item"]', 'Kiểm tra hồ sơ công việc', 'Chọn Tài liệu để đọc spec, Kết quả để so sánh testcase hoặc Lần chạy để xem lịch sử Claude.'),
  step('local', '[aria-label="Điều phối"]', 'Điều phối work item', 'Chọn Luồng chạy để sửa các bước hoặc Lịch chạy để hẹn giờ cho work item này.'),
  ...tours.find(({ id }) => id === 'cockpit').steps.map((row) => ({ ...row, scene: 'local', target: '.cockpit ' + row.target })),
  step('local', '.fix-editor', 'Cấu hình vòng sửa', 'Chọn skill, phạm vi kiểm thử, giới hạn và chế độ duyệt. Xem tour Auto Fix & Verify để thử trên ví dụ.'),
  step('local', '.fix-progress', 'Theo dõi vòng sửa', 'Xem pha đang chạy, token và kết quả. Mở từng vòng để biết ca nào đã hết lỗi hoặc mới lỗi.'),
  step('local', '.factory-view', 'Chọn cách xem xưởng', 'Dùng sơ đồ để lần theo các nhánh hoặc xem Xưởng pixel để theo dõi hoạt động. Mở Thư viện để dùng lại agent và bộ skill.'),
  step('local', '.map-heading', 'Tìm nhân viên', 'Dùng Danh sách khi có nhiều agent. Chọn một nhân viên để xem chi tiết hoạt động.'),
  step('local', '.replay-entry', 'Mở phát lại', 'Bấm Phát lại để xem các mốc cũ của session đã chọn. Bạn có thể trở về trực tiếp bất cứ lúc nào.'),
  step('local', '[aria-label="Đang chờ bạn"]', 'Trả lời Claude', 'Mở từng yêu cầu để kiểm tra nội dung hoặc quyền Claude đang đợi. Chỉ duyệt nếu bạn hiểu rõ thao tác.'),
  step('local', '.workspace-tool-panel[aria-label="Hộp cảnh báo"]', 'Xử lý cảnh báo', 'Mở một cảnh báo để xem agent tại thời điểm vượt ngưỡng. Bạn có thể đánh dấu các cảnh báo đã xem.'),
  step('local', '.workspace-tool-panel[aria-label="Tìm xuyên session"]', 'Tìm trong transcript', 'Nhập một phần tên file, lệnh hoặc câu trả lời rồi chọn loại sự kiện để thu hẹp kết quả.'),
  step('local', '.workspace-tool-panel[aria-label="Báo cáo token"]', 'Xem mức tiêu thụ', 'Chọn khoảng thời gian, chọn dự án rồi mở từng session để xem chi tiết.'),
  step('local', '.workspace-tool-panel[aria-label="Cập nhật Orbit"]', 'Kiểm tra phiên bản', 'Trên Desktop, kiểm tra phiên bản đang chạy và tải bản phát hành mới cho hệ điều hành của bạn.'),
  ...tours.flatMap(({ steps }) => steps),
  step('local', '.sdlc-step-history', 'Khôi phục prompt và skill', 'Mở lịch sử của bước, kiểm tra nguồn và nội dung trước khi lưu. Khôi phục sẽ đưa giá trị cũ vào cấu hình cho những lần chạy sau.'),
  step('local', '[data-tour=sdlc]', 'Vào Luồng SDLC', 'Thêm checkout, xem hồ sơ từng work item hoặc mở Factory để xây dựng luồng cho dự án.'),
  step('local', '[data-tour=source]', 'Đổi nguồn Claude Code', 'Kiểm tra thư mục đang quét khi không thấy session mong muốn. Trên Desktop, bạn có thể đổi đường dẫn hoặc trở về tự dò.'),
];

export function readProgress(raw) {
  let saved;
  try { saved = JSON.parse(raw); } catch { /* Ignore unreadable preferences. */ }
  const completed = tours.map((tour) => tour.id).filter((id) => Array.isArray(saved?.completed) && saved.completed.includes(id));
  const index = saved?.resume?.index;
  const topic = tours.find(({ id }) => id === saved?.resume?.id);
  const resume = topic && Number.isInteger(index) && index >= 0 && index < topic.steps.length ? { id: topic.id, index } : null;
  return { completed, resume };
}

// Prefer a complete target next to the card. On a small display keep the guide
// reachable and show the portion of an oversized panel above it.
export function placement(rect, card, width, height) {
  const gap = 14;
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const left = clamp(rect.left - 5, 4, width - 5);
  const top = clamp(rect.top - 5, 4, height - 5);
  const right = clamp(rect.right + 5, left + 1, width - 4);
  let bottom = clamp(rect.bottom + 5, top + 1, height - 4);
  const maxX = width - card.width - gap;
  const maxY = height - card.height - gap;
  let x = clamp((left + right - card.width) / 2, gap, maxX);
  let y = clamp((top + bottom - card.height) / 2, gap, maxY);
  if (bottom + gap <= maxY) y = bottom + gap;
  else if (top - gap >= card.height + gap) y = top - gap - card.height;
  else if (right + gap <= maxX) x = right + gap;
  else if (left - gap >= card.width + gap) x = left - gap - card.width;
  else {
    y = maxY;
    bottom = Math.min(bottom, y - gap);
  }
  return { spot: { top, left, width: right - left, height: Math.max(0, bottom - top) }, card: { top: y, left: x } };
}
