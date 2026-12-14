# Hướng dẫn sử dụng Orbit SDLC

[Trang chủ](../README.md) · [Tải ứng dụng](https://github.com/ngoclp2000/sdlc-ui/releases/latest) · [Lịch sử phiên bản](../CHANGELOG.md)

[Session và desktop](#ứng-dụng-desktop) · [Nguồn dữ liệu](#chọn-thư-mục-claude-code) · [Checkout TFS](#luồng-sdlc-với-checkout-tfs) · [Factory](#sdlc-factory-20) · [Automation](#workflow-automation) · [Kiểm thử](#auto-fix--verify)

Orbit quan sát một session Claude Code trên máy cục bộ. Trong văn phòng pixel 2D, Claude và các subagent là nhân viên di chuyển qua hành lang giữa khu đọc mã, chỉnh sửa, terminal, điều phối và phòng nghỉ theo hoạt động trong log. Chọn một nhân viên để xem nhiệm vụ, công cụ đang gọi và các sự kiện gần nhất. Chọn tên phòng để phóng to hoặc dùng **Theo dõi** để đi theo agent sang phòng họ đang làm việc. Mỗi phòng hiển thị tổng số agent và ưu tiên chỗ cho agent đang chọn. Dùng **Danh sách** để tìm theo tên, vai trò hoặc ID và lọc theo phòng hoặc trạng thái.

Nhãn trên đầu nhân viên hiển thị tác vụ và tệp hoặc lệnh liên quan. Từ 9 agent trở lên, nhãn chỉ hiện khi rê chuột, dùng bàn phím để lấy tiêu điểm hoặc chọn một nhân viên. Nhãn mở rộng có token, context, thời lượng từ lúc agent bắt đầu và thời gian của lần gọi tool hiện tại. Khi phát lại, các chỉ số dừng tại mốc đang xem.

## [Release Notes](../CHANGELOG.md)

Chọn **Release Notes** ở thanh điều hướng, Tổng quan hoặc **Cập nhật Orbit → Xem lịch sử phiên bản**. Danh sách có từ v0.1.0 đến bản đang dùng, đọc được khi ngoại tuyến. Tìm theo số phiên bản hoặc từ khóa có dấu hay không dấu. Lọc **Mới**, **Cải tiến** hoặc **Sửa lỗi**. Chọn **Sau v0.17.0** để chỉ xem các thay đổi kể từ khi nâng cấp từ bản đó.

Mở trực tiếp bằng `?workspace=release-notes` hoặc `?workspace=release-notes&version=0.8.7`. Mỗi mục liên kết đến GitHub Release, tag hoặc commit của phiên bản đó. **Luồng SDLC → Release** vẫn dành cho việc kiểm tra bàn giao work item của dự án.

Khi phát hành, thêm mục mới nhất vào đầu [CHANGELOG.md](../CHANGELOG.md) theo mẫu hiện có và đồng bộ phiên bản với package.json. Chạy `npm test` và `node build/release-notes.mjs` để kiểm tra nội dung trước khi tạo tag. GitHub Actions dùng chính mục này khi tạo bản phát hành.

## Hướng dẫn tương tác

Bấm **Hướng dẫn** trên thanh trên cùng hoặc nhấn **F1** trong cửa sổ chính.

- **Hướng dẫn màn này** tô sáng các mục đang có trên màn hình. Thoát tour để thao tác trên dự án. Bản nháp và vị trí cuộn được giữ lại.
- **Khám phá theo chủ đề** gồm 15 tour với dữ liệu mẫu, từ Tổng quan, Văn phòng, Phát lại và Skills & Tools đến checkout TFS, work item, lịch chạy, Cockpit, Factory, Quality Gate, Auto Fix, so sánh testcase, Release, Project Memory và Workflow Automation. Các tour không gửi prompt cho Claude, duyệt quyền, lưu luồng hay chạy lịch.
- Dùng **←** và **→** để đổi bước, bấm vào thanh tiến trình để nhảy đến một bước, hoặc nhấn **Esc** để thoát. Mở lại **Hướng dẫn → Tiếp tục** để xem tiếp chủ đề gần nhất. Chọn trực tiếp tên chủ đề để xem từ đầu.

Tiến độ tour lưu cục bộ trong hồ sơ ứng dụng hoặc trình duyệt, chỉ gồm mã chủ đề đã hoàn tất và vị trí đang xem. Trên web, mở `?tour=menu` để vào danh sách, `?tour=design` để học thiết kế luồng hoặc `?tour=factory` để xem cách theo dõi agent.

## Ứng dụng desktop

Tải gói phù hợp từ [Orbit Releases](https://github.com/ngoclp2000/sdlc-ui/releases/latest) và mở trên máy.

| Hệ điều hành | Gói |
| --- | --- |
| Windows x64 | `.exe` |
| macOS | `.dmg` cho Apple Silicon hoặc Intel |
| Linux x64 | `.AppImage` |

App đã chứa Electron. Khi mở lần đầu, **Tổng quan workspace** tự quét các session của tài khoản đang chạy app. Chọn session theo tiêu đề, project hoặc ID để vào màn hình theo dõi. Orbit đọc log cục bộ bằng giao thức nội bộ của app.

Bấm **X** để ẩn cửa sổ. Orbit tiếp tục theo dõi và gửi thông báo từ khay hệ thống hoặc thanh menu trên macOS. Chọn **Mở Orbit** từ biểu tượng khay để quay lại cửa sổ, hoặc mở Orbit từ launcher. Chọn **Thoát hẳn** trong menu Orbit hoặc menu khay để dừng theo dõi. Trên Linux, biểu tượng khay phụ thuộc vào desktop environment.

Bật **Tự khởi động ẩn khi đăng nhập** trong menu khay hoặc menu **Orbit** để bắt đầu theo dõi ngay khi đăng nhập Windows, macOS hoặc Linux. Bạn có thể bỏ chọn mục này để tắt tự khởi động.

Bật **Văn phòng nổi** ở Tổng quan, trong menu **Orbit** hoặc trong khay hệ thống. Cửa sổ nhỏ nằm trên các ứng dụng khác và cập nhật cả khi cửa sổ chính đã ẩn. Nó hiện ba agent có hoạt động mới nhất và đếm các agent còn lại. Rê chuột hoặc dùng phím Tab để xem tool, file hoặc lệnh. Bấm nhân viên để mở đúng session và agent. Kéo phần tiêu đề để di chuyển, bấm **–** để thu gọn hoặc **×** để tắt. Orbit nhớ tùy chọn này khi mở lại. Vị trí và thứ tự cửa sổ trên Linux phụ thuộc trình quản lý cửa sổ, đặc biệt khi dùng Wayland.

Ở văn phòng chính và văn phòng nổi, mục **Chuyển động văn phòng** mặc định theo tùy chọn giảm chuyển động của hệ điều hành. Chọn **Bật hoạt ảnh** hoặc **Tắt hoạt ảnh** để đặt riêng cho Orbit. Hai cửa sổ dùng chung lựa chọn. Hoạt ảnh chạy khi agent có hoạt động ghi trong transcript. Khi dừng ở một mốc phát lại, hình ảnh đứng tại mốc đang xem.

Mở **Ghim** ở chân cửa sổ nổi để chọn một agent hoặc session. Trong màn session, dùng danh sách **Ghim vào văn phòng nổi** để ghim session hoặc agent đang chọn. Ghim agent giữ một bàn cho họ kể cả khi đã nghỉ. Ghim session chỉ hiện nhân viên của session đó. Orbit nhớ một mục ghim cho tới khi bạn thay hoặc chọn **Bỏ ghim**.

Chọn **Bấm xuyên cửa sổ nổi** trong menu khay hoặc menu **Orbit** để chuột đi thẳng tới ứng dụng bên dưới. Bật hoặc tắt bằng **Ctrl+Alt+Shift+O** trên Windows/Linux hoặc **⌘+⌥+⇧+O** trên macOS. Nếu hệ điều hành không đăng ký được phím tắt, menu vẫn dùng được. Chế độ bấm xuyên tắt khi mở lại cửa sổ nổi hoặc khởi động lại Orbit.

### Đang chờ bạn

Trong Orbit Desktop, mở **Nguồn dữ liệu → Bật tương tác Claude Code**. Orbit thêm hook vào `settings.json` cá nhân của nguồn hiện tại và giữ các hook đã có. Mở lại session Claude Code nếu session đang chạy chưa nhận các hook mới. Có thể gỡ hook của Orbit từ cùng màn hình. [Tài liệu hook Claude Code](https://code.claude.com/docs/en/hooks)

- Khi Claude chờ người dùng, mục **Đang chờ bạn** hiện trên Văn phòng nổi và đưa session lên **Session cần chú ý**. Bấm để mở đúng yêu cầu, kèm tên session và agent.
- Trong Orbit, bạn có thể duyệt quyền một lần, từ chối, trả lời câu hỏi của Claude, duyệt kế hoạch và điền biểu mẫu MCP có các trường đơn giản. Orbit gửi đúng quyết định cho lần gọi đó và giữ nguyên quy tắc quyền đã lưu của Claude Code.
- Chọn **Chuyển về Claude Code** để Claude hiện hộp thoại ở nơi session đang chạy. Orbit cũng nhường lại hộp thoại khi đóng app hoặc sau khoảng 4 phút 30 giây. Các hộp thoại xác thực qua URL và dạng biểu mẫu MCP ngoài phạm vi hỗ trợ được xử lý trong Claude Code.
- Các hook kết nối qua địa chỉ loopback của máy chạy Orbit. Với Claude Code trong WSL và Orbit chạy trên Windows, WSL cần kết nối được tới loopback Windows, chẳng hạn khi dùng mạng mirrored. Cài đặt hoặc chính sách của Claude Code có thể giới hạn HTTP hook. Các thông báo nghỉ thông thường không tạo yêu cầu cần xử lý.

Trong **Session cần chú ý**, session đã ghim luôn ở đầu. Tổng quan cũng đưa lỗi, lượt hoàn tất và phản hồi Claude chưa đọc trong 24 giờ gần đây lên trước. Bấm vào một trạng thái để mở đúng agent hoặc tin nhắn. Ghim và dấu đã đọc được lưu trong hồ sơ Orbit trên máy.

Bản Windows chưa có chữ ký nhà phát hành và bản macOS chưa được Apple notarize. Trên Linux, cấp quyền thực thi cho tệp AppImage trước khi mở.

Orbit kiểm tra bản phát hành mới và hiện nhắc trong app khi có bộ cài phù hợp. Vào **Cập nhật Orbit** để chọn tải. Orbit xác minh kích thước và SHA-256 của bộ cài trước khi cho mở. Trên Windows và macOS, mở bộ cài để cập nhật. Trên Linux, Orbit mở thư mục chứa AppImage mới để bạn thay tệp đang dùng.

## Công cụ ở Tổng quan

- **Hộp cảnh báo** ghi lại các lần vượt ngưỡng token hoặc context và lỗi trong transcript. Khi khởi động hoặc đổi nguồn, Orbit Desktop bổ sung lịch sử 24 giờ gần nhất mà không gửi lại thông báo cũ. Bấm vào cảnh báo để nhảy thẳng tới agent và mốc phát lại. Bạn có thể đánh dấu đã xem và tạm tắt thông báo hệ điều hành của một session trong một giờ. Các cảnh báo vẫn được lưu vào hộp trong thời gian đó.
- **Tìm xuyên session** tìm theo tên hoặc đường dẫn file, lệnh, tool và nội dung hội thoại. Chọn kết quả để mở transcript ở đúng mốc và agent liên quan.
- **Báo cáo token** lọc theo dự án, nhóm theo ngày hoặc tuần trong 7 hoặc 30 ngày theo múi giờ của máy. Báo cáo tách input mới, output, cache đọc, cache ghi và liệt kê các session dùng nhiều token nhất.
- **Tổng kết** trong một session hiển thị thời gian, token, phản hồi gần nhất, các file được tool xác nhận đã sửa và các lỗi có trong transcript. Bấm vào file hoặc lỗi để mở mốc tương ứng trong phát lại.

## Theo dõi hội thoại

Trong một session, chọn **Phát lại** để xem lại lịch sử đã ghi. Kéo timeline hoặc nhảy tới mốc trước và sau để xem công cụ đang chạy, agent đã xuất hiện và nội dung hội thoại tính đến thời điểm đó. Có thể phát tự động ở 1×, 4×, 16× hoặc 64× và chọn **Về trực tiếp** để xem dữ liệu mới. Nội dung được tái dựng theo mốc Claude Code ghi xuống transcript.

Mở **Hội thoại** cạnh bản đồ để đọc tin nhắn của bạn và phản hồi của Claude trong session đang chọn. Có thể mở rộng bảng, tải tin nhắn cũ, sao chép khối mã và quay về tin nhắn mới nhất. Nội dung cập nhật khoảng mỗi hai giây theo những gì Claude đã ghi xuống transcript.

## Chạy trên Windows, macOS và Linux

Cài Git và Node.js 22 LTS (từ 22.13). Có thể chạy các lệnh dưới đây trong PowerShell, Terminal trên macOS hoặc shell Linux. Văn phòng dùng Canvas 2D và hỗ trợ tùy chọn giảm chuyển động của hệ điều hành.

```sh
git clone https://github.com/ngoclp2000/sdlc-ui.git
cd sdlc-ui
npm ci
npm run dev
```

Mở [http://127.0.0.1:3000](http://127.0.0.1:3000). Mở Claude Code và gửi một yêu cầu để tạo transcript, rồi chọn session từ **Tổng quan workspace**. Có thể mở lại một session đã ghi hoặc chọn **Xem demo**, với hai kịch bản 5 và 96 agent.

Để chạy bản web đã build, dùng `npm run build` rồi `npm start`. Với mã nguồn desktop, `npm run desktop` chạy app và `npm run package` tạo gói cho nền tảng hiện tại trong `release/`. Chạy kiểm thử đọc transcript bằng `npm test`.

### Chọn thư mục Claude Code

Trong Orbit Desktop, mở **Nguồn dữ liệu** từ Tổng quan. Ứng dụng hiển thị đường dẫn `projects` đang quét. Dùng **Duyệt…** hoặc dán đường dẫn tới thư mục cấu hình Claude Code hay thư mục `projects`, sau đó bấm **Áp dụng**. Lựa chọn được lưu trong hồ sơ Orbit.

Nếu Claude Code chạy trong WSL và Orbit Desktop chạy trên Windows, dùng đường dẫn UNC theo tên distro và tài khoản Linux. Đường dẫn dưới đây dùng distro `Ubuntu` và tài khoản `mai`.

```text
\\wsl.localhost\Ubuntu\home\mai\.claude
```

**Về mặc định** dùng lại `CLAUDE_CONFIG_DIR` nếu biến này đã được đặt, hoặc `.claude` trong thư mục người dùng.

Trên **web cục bộ** (`npm run dev` hoặc `npm run build` rồi `npm start`), mở [localhost](http://127.0.0.1:3000), chọn **Nguồn dữ liệu** hoặc bấm đường dẫn **Claude Code** trong Luồng SDLC. Dán đường dẫn tuyệt đối hoặc `~/.claude`, rồi bấm **Áp dụng**. Orbit kiểm tra thư mục `projects` trước khi đổi. Nếu kiểm tra thất bại, nguồn trước đó vẫn được giữ nguyên.

Máy chủ web lưu lựa chọn tại `~/.orbit-sdlc/web/claude-source.json`, tách biệt với Desktop và dùng chung cho các tab kết nối tới máy chủ đó. **Về mặc định** khôi phục nguồn lúc máy chủ khởi động. Các đường dẫn được hiểu trên máy chạy Orbit. Bản demo và bản xem trước từ xa không thể đổi nguồn.

```powershell
$env:CLAUDE_CONFIG_DIR = 'C:\Work\Claude Config'
npm run dev
```

```sh
CLAUDE_CONFIG_DIR="$HOME/Claude Config" npm run dev
```

Nếu chạy bản web trong WSL, khởi động Orbit trong cùng distro với Claude Code để dùng chung thư mục log.

## Dữ liệu và trạng thái

- Orbit mặc định đọc `~/.claude/projects/<project>/<session-id>.jsonl` (Windows dùng `%USERPROFILE%\.claude\projects`) và transcript trong `<session-id>/subagents/`.
- Giao diện theo dõi một session mỗi lần và làm mới khoảng mỗi hai giây. Subagent được phát hiện từ log riêng hoặc lời gọi công cụ `Agent` và `Task` trong transcript của session. Agent Teams có session độc lập nằm ngoài phạm vi màn hình này.
- Trạng thái phản ánh sự kiện đã ghi. **Đang hoạt động** biểu thị công việc được quan sát gần đây. **Chờ / nghỉ** biểu thị đã kết thúc lượt hoặc đã qua 90 giây kể từ tín hiệu hoạt động cuối. **Hoàn tất** và **Có lỗi** dựa vào kết quả hoặc thông báo của lượt chạy subagent.
- API session mặc định phục vụ qua loopback trên máy đang chạy ứng dụng. Bản xem giao diện trên máy khác có thể dùng chế độ mẫu với dữ liệu giả lập.

### Token, context, skill và công cụ

- **Token & Context** tách input mới, output, cache đọc và cache ghi theo session và theo agent. Context là tổng token đầu vào của lần gọi gần nhất có ghi số liệu cho agent đã chọn. Orbit hiển thị phần trăm khi có giới hạn từ log hoặc khi bạn chọn giới hạn tham chiếu. Kéo timeline phát lại để xem số liệu tích lũy đến thời điểm đó.
- Văn phòng gắn cảnh báo trên đầu agent từ **80% context** hoặc **250.000 token ghi nhận** trong session. Các cảnh báo có số liệu trong 24 giờ gần nhất đưa session vào **Session cần chú ý** của Tổng quan và mở đúng agent khi bấm. Mở **Ngưỡng cảnh báo** trong **Token & Context** để đổi hai mốc. Sau khi compact, cảnh báo context được tính lại từ lần gọi kế tiếp.
- Orbit Desktop gửi thông báo hệ điều hành khi agent vượt ngưỡng, kể cả khi cửa sổ đã ẩn xuống khay. Bấm thông báo để mở session và agent liên quan. Một lần vượt ngưỡng gửi một thông báo. Cảnh báo context có thể gửi lại sau khi context giảm xuống dưới ngưỡng hoặc sau khi compact rồi tăng trở lại.
- **Skills & Tools** liệt kê skill và lệnh cá nhân, tài nguyên của dự án được chọn, số lần gọi ghi trong session và tên các server MCP trong `.mcp.json`. Trong Orbit Desktop, có thể đổi chế độ hiển thị skill hoặc thêm và gỡ quy tắc chặn theo tên tool trong `settings.json` cá nhân của nguồn đang chọn. Các quy tắc của dự án hiển thị theo chế độ chỉ đọc.

### Skill từ plugin Claude Code

1. Mở **Skills & Tools** và chọn đúng session nếu plugin chỉ bật trong một dự án. Bấm **Quét lại Skills & Tools** sau khi cài hoặc cập nhật plugin.
2. Bấm **Chỉ plugin** để lọc các skill và lệnh từ plugin. Tìm theo tên lệnh, mô tả hoặc mã plugin như `qa@tools`. Mỗi dòng ghi tên gọi đầy đủ, nguồn, phiên bản nếu có và phạm vi cài đặt.
3. Trong **Factory → Thiết kế** hoặc **Work items → Luồng chạy**, nhập tên đầy đủ vào ô **Skill hoặc lệnh Claude**, ví dụ `qa:check`. Khi chạy, Orbit gửi `/qa:check` cùng prompt. Bấm **Preflight** để kiểm tra trong checkout đang dùng. Nếu vừa đổi plugin, bấm nút làm mới work item để đọc lại danh sách.
4. Để bật hoặc tắt plugin, dùng `/plugin` trong Claude Code. Các mục chỉ có trong log hoặc cấu hình cũ vẫn hiện trong Skills & Tools để đối chiếu lịch sử và được loại khỏi gợi ý chạy.

Orbit đọc `plugins/installed_plugins.json` trong nguồn Claude Code đã chọn và đối chiếu `enabledPlugins` theo từng plugin, ưu tiên cấu hình cục bộ của dự án, tiếp đến cấu hình dự án rồi cấu hình cá nhân. Orbit đọc `.claude-plugin/plugin.json`, các thư mục skill và lệnh của bản cài phù hợp, kể cả plugin đặt trong thư mục `skills`. Nếu dùng `CLAUDE_CODE_PLUGIN_CACHE_DIR` hoặc `CLAUDE_CODE_PLUGIN_DIRS`, hãy mở Orbit trong môi trường có các biến này.

Phần kiểm tra dựa trên tệp cục bộ. Plugin chỉ nạp qua `--plugin-dir` trong một phiên terminal riêng, plugin đồng bộ trực tuyến hoặc chính sách do tổ chức quản lý có thể khác với danh sách mà Orbit đọc được. Xem [cách Claude Code nạp plugin](https://code.claude.com/docs/en/plugins/loading) khi cần đối chiếu.

## Bản xem trước với dữ liệu mẫu

Chạy `npm run demo` để mở dữ liệu mẫu cục bộ. Để chạy bản build với dữ liệu mẫu, dùng `npm run build` rồi `npm run preview:demo`.

## Bắt đầu luồng SDLC

Mở **Luồng SDLC → Chọn checkout**. Chọn thư mục gốc của dự án chứa `.specify`. Kiểm tra đường dẫn Orbit sẽ quét. Nếu dự án lưu tài liệu ở nơi khác, mở **Tùy chỉnh thư mục và liên kết TFS**. Đường dẫn **Claude Code** ở đầu trang dành cho session và skill.

[**Web cục bộ**](images/sdlc-start.png) và **Orbit Desktop** có cùng thanh điều hướng SDLC. Trên web, dán đường dẫn tuyệt đối trên máy chạy Orbit rồi bấm **Lưu checkout**. Sau khi cập nhật từ bản web chỉ đọc, bạn cần kết nối lại lần đầu vì phiên bản cũ chỉ giữ đường dẫn trong tab. Web ghi cấu hình, lịch sử và lịch chạy vào `~/.orbit-sdlc/web/sdlc.sqlite`, tách biệt với hồ sơ Desktop. Các tab dùng chung checkout đang chọn. Nếu tab khác đã đổi dự án, tải lại trang trước khi lưu.

Web dùng Claude Code CLI trên máy chạy Orbit. Chỉ mở checkout tin cậy. Giữ máy chủ web chạy để thực hiện lịch và Automation kể cả khi đã đóng tab. Chỉ chạy một máy chủ web cho cùng hồ sơ và tránh đặt trùng lịch giữa Desktop và web. Bản web tải trace Playwright dạng ZIP và xuất CSV qua trình duyệt. Dùng Desktop nếu cần mở thư mục trực tiếp, mở trình xem trace hoặc chạy ở khay hệ thống. Bản demo không truy cập dữ liệu hoặc chạy tác vụ cục bộ.

**Bắt đầu** hướng dẫn lần chạy đầu tiên theo ba bước.

![Kết nối thư mục dự án trong Orbit Desktop](images/sdlc-welcome.png)

1. **Work item** — Kiểm tra đường dẫn dưới tiêu đề. Đổi checkout nếu có nhiều dự án. Tìm mã, module hoặc bản phát hành rồi bấm **Chọn**. Các mục đang bận mở thẳng vào Cockpit.
2. **Luồng chạy** — Kiểm tra tên và tài liệu của mục đang chọn. Bấm **Xem tài liệu và kết quả** để đối chiếu nội dung. Chọn luồng đã lưu, dùng **Rà soát đặc tả** hoặc mở Factory cho nhiều bước. Với **Tạo luồng một bước**, đặt tên, chọn skill nếu cần và nhập prompt. Bấm **Spec**, **Testcase** hoặc **Test data** để chèn đường dẫn tại con trỏ. Nhập tên tệp báo cáo nếu cần, rồi bấm **Xem trước**.
3. **Kiểm tra** — Mở từng bước để xem prompt theo work item, skill, chế độ session và tệp đầu ra. Biến phụ thuộc vào kết quả chạy sẽ được thay khi đến bước. Bấm **Tùy chỉnh** để sửa hoặc **Kiểm tra trước khi chạy** để mở Preflight. Bạn có thể đóng bảng mà chưa lưu hoặc chạy. Sau khi bạn xác nhận, Orbit lưu bản nháp nếu có, xếp hàng và mở đúng lượt trong Cockpit. Lượt chạy thật sử dụng Claude Code và có thể tiêu tốn token.

Bấm bước có dấu tích để đổi lựa chọn. Mục **Hoạt động dự án** đưa yêu cầu duyệt và lỗi lên trước, sau đó là các lượt đang chạy và lịch sắp tới. Dùng **Tổng quan checkout** nếu cần xem nhiều dự án cùng lúc. Các khu vực chuyên sâu có nút **Bắt đầu** để trở về trang này.

## Luồng SDLC với checkout TFS

Orbit Desktop lưu checkout, luồng, lịch, lần chạy và lịch sử prompt/skill trong `sdlc.sqlite` ở thư mục dữ liệu của ứng dụng. Khi mở bản 0.8.7 lần đầu, Orbit tự nhập dữ liệu từ `sdlc.json` nếu có và giữ tệp cũ làm bản sao. Sau khi nhập thành công, SQLite tiếp nhận các thay đổi mới.

Mở **Luồng SDLC → Chọn checkout** và chọn thư mục gốc của dự án đã tải về máy. Mặc định, Orbit tìm work item trong `.specify/specs/<module>/<release>/<id>` và test data trong `.specify/tests/testdata/<module>/<release>/<id>.json`. Có thể đổi hai đường dẫn tương đối. Các release và work item hiện có được giữ theo cấu trúc thư mục. URL dự án TFS hoặc Azure DevOps cho phép mở trực tiếp work item trong trình duyệt.

Nếu chưa có work item, kiểm tra đường dẫn spec hiển thị, đồng bộ thư mục về máy rồi bấm **Quét lại**. Orbit nhận thư mục mã số ở dạng `<module>/<release>/<id>` hoặc `<module>/<id>`. Dùng **Đổi thư mục spec** nếu dự án lưu spec ở vị trí khác.

- **Tổng quan checkout** gom lần đang chạy hoặc xếp hàng, lỗi hoặc gián đoạn gần nhất của từng luồng, và các lịch đang bật từ tất cả checkout. Tìm theo mã, module hoặc tên luồng, hoặc lọc theo checkout. Bấm vào một mục để mở đúng lần chạy hay lịch. Nếu chạy lại thành công, lỗi trước đó của cùng luồng và work item được gỡ khỏi tổng quan.
- **Chạy lại** trên thẻ lỗi sẽ xếp hàng ở chính checkout của lần lỗi và dùng bản luồng của lần đó. Bạn có thể chạy cả luồng hoặc bắt đầu ở bước lỗi đầu tiên và dùng lại kết quả những bước đã hoàn tất trước đó. Khi bước đó dùng chế độ giữ lịch sử, Claude Code tạo session riêng từ lịch sử trước. Các báo cáo của lần chạy lại nằm trong thư mục riêng.
- Sửa **Prompt của bước lỗi** hoặc **Skill của bước lỗi** ngay trong mục **Chạy lại**. Thay đổi được áp dụng cho riêng bước đó trong lần chạy lại kế tiếp, với cả hai cách chạy. Để trống skill nếu muốn chạy chỉ với prompt.
- Trong work item, mở **Lần chạy → Chạy lại** để xem các lần thử lại và bước đã sửa prompt hoặc skill. Chọn **So sánh với lần lỗi** để đối chiếu hai lần chạy theo từng bước, xem prompt và skill khác nhau, và mở báo cáo đã ghi của mỗi bên.
- Từ màn so sánh, bấm **Lưu prompt** hoặc **Lưu skill** để đưa giá trị đã thử vào đúng bước của luồng. Orbit dùng cấu hình mới cho lần chạy mới và lịch đặt mới. Lịch đã đặt giữ bản cấu hình được lưu khi đặt lịch.
- Trong **Điều phối → Luồng chạy**, mở bước rồi chọn **Lịch sử prompt và skill**. Mỗi thay đổi đã lưu hiện giá trị trước và sau, thời điểm lưu và nguồn. Lượt lưu từ màn so sánh còn ghi mã work item và lần chạy lại. **Khôi phục** lấy giá trị trước của trường bạn chọn và ghi thêm một mục lịch sử. Orbit bắt đầu ghi các thay đổi từ phiên bản 0.8.6.
- **Tài liệu** gom spec, testcase, kế hoạch, tài liệu contract và test data. **Kết quả** đọc các thư mục `report` theo lần chạy, hiện thống kê và ca lỗi nếu tệp JSON có cấu trúc Playwright. Dùng **Mở tệp** hoặc **Mở thư mục** để làm việc với tệp trong ứng dụng mặc định của máy.
- Mở **Kết quả → So sánh testcase** và chọn hai báo cáo từ Playwright JSON reporter của cùng một work item. Orbit ghép ca theo tệp, tên và project Playwright, rồi hiện các ca hết lỗi, mới lỗi, bỏ qua và vắng mặt ở lần mới. Mở một ca để xem lỗi ở hai lần chạy và mở Trace Viewer cục bộ nếu tệp ZIP đính kèm còn trong checkout. Giữ trace cùng thư mục report của từng lần chạy để xem lại về sau.
- **Luồng chạy** lưu nhiều bước có thứ tự. Điền prompt và tên skill hoặc slash command nếu có, ví dụ `speckit.plan`. Bước đầu bắt đầu session mới. Các bước tiếp theo có thể dùng session mới hoặc tiếp tục session trước.
- **Báo cáo và hành động sau bước** ghi đầu ra theo mẫu trong `report/<lần-chạy>/`, chọn chạy bước tiếp hoặc dừng theo kết quả và đưa ghi chú bàn giao vào prompt của bước kế tiếp. Mục **Biến dùng trong prompt và báo cáo** liệt kê các biến có thể dùng, gồm `{{workItem}}`, `{{specPath}}`, `{{previousResult}}` và `{{result}}`. Orbit tạo `orbit-run.md` để tập hợp kết quả và session của từng bước.
- **Lịch chạy** lưu bản luồng tại lúc đặt lịch. Hỗ trợ một lần hoặc hằng ngày theo múi giờ lúc tạo lịch. Orbit chạy lịch khi còn mở trong khay. Nếu mở lại sau khi đã đến hạn, Orbit xếp hàng một lần chạy bù. Lần chạy bị ngắt khi thoát hẳn có trạng thái riêng để dễ kiểm tra trước khi chạy lại.

### Workflow Automation

Trong **Luồng SDLC → Automation**, mỗi checkout có bộ quy tắc riêng. Orbit theo dõi tất cả checkout đã bật quy tắc khi ứng dụng chạy, kể cả trong khay hệ thống. Dữ liệu đến từ bản checkout trên máy và các lượt chạy Factory. Hãy đồng bộ thay đổi từ TFS xuống máy để Orbit thấy chúng. Ứng dụng không đăng ký webhook hay tự đồng bộ với TFS.

1. Lưu luồng đích trong **Factory**. Ví dụ, tạo luồng rà soát đặc tả, sinh testcase rồi dừng tại Quality Gate để duyệt.
2. Chọn **Tạo quy tắc → Spec thay đổi**, nhập module `QLTruyenThong` và phiên bản `RC5`. Để trống một ô để theo dõi mọi giá trị của ô đó. Có thể nhập trước tên phiên bản chưa có trong checkout.
3. Chọn luồng đích và **Duyệt trước khi chạy**. Quy tắc mới lưu luôn tạm dừng. Mở **Xem luồng đã ghim** để kiểm tra prompt, skill và các trạm. Chọn một work item rồi bấm **Kiểm tra thử** để chạy Preflight mà không gửi prompt, tạo sự kiện hay xếp hàng.
4. Bấm **Bật quy tắc**. Orbit lấy dữ liệu hiện tại làm mốc. Thử sửa nội dung `QLTruyenThong/RC5/1301382/spec.md` trong thư mục spec. Orbit quét khoảng 15 giây một lần, đợi hai lần quan sát giống nhau cách ít nhất 5 giây. Nút quét thủ công chỉ kiểm tra checkout đang chọn.
5. Mở **Chờ duyệt** từ thông báo desktop, Tổng quan checkout hoặc quy tắc. Đọc lại luồng đã ghim, chọn **Xem và duyệt** để xem Preflight, sau đó xác nhận xếp hàng hoặc từ chối. Trong **Nhật ký**, lọc theo quy tắc, trạng thái hoặc từ khóa rồi mở **Cockpit** để xem lần chạy khi còn lịch sử.

| Sự kiện | Khi nào Orbit tạo yêu cầu |
| --- | --- |
| Work item mới | Xuất hiện thư mục có mã số mới dưới module hoặc module/phiên bản. Mỗi đường dẫn chỉ được tính một lần kể từ khi bật. |
| Spec thay đổi | Nội dung `spec.md` của work item đã biết đổi, kể cả khi bổ sung spec còn thiếu. Lưu lại cùng nội dung không tạo sự kiện. Giới hạn 4 MiB. |
| Testcase lỗi | Số ca lỗi đạt ngưỡng ở Quality Gate kiểm thử cuối sau Auto Fix & Verify. Có thể chọn một luồng nguồn. Với mọi nguồn, Orbit còn đọc tệp `results.json` ngoài Factory được sửa gần nhất trong `report` hoặc thư mục con trực tiếp. Giới hạn 32 MiB. Báo cáo hỏng hoặc chưa đầy đủ có cảnh báo. |
| Luồng hoàn tất | Luồng nguồn đã chọn kết thúc thành công, kể cả khi phải đợi duyệt tại trạm. Chọn một luồng khác làm đích. |

**Tự chạy sau Preflight** có thể dùng token và sửa tệp khi không có người ngồi trước máy. Chỉ bật cho checkout và luồng tin cậy. Orbit kiểm tra lại điều kiện đầu vào trước khi gửi prompt, dùng hàng đợi chung của Factory và giữ các bước duyệt của Quality Gate. Agent con do Claude Code và skill quyết định.

- Mặc định nghỉ 15 phút cho mỗi work item và tối đa 5 lượt trong 60 phút cho mỗi quy tắc. Có thể đặt 0–1.440 phút và 1–25 lượt. Mục đang bận, vượt hạn mức, lặp lại luồng trong chuỗi hoặc vượt 5 luồng được ghi là **Bỏ qua**. Orbit không tự chạy bù những mục này.
- Khi thay đổi tệp trong lúc Automation đang chạy trên cùng work item, Orbit có thể bỏ qua sự kiện để tránh tự kích hoạt. Nếu tệp đổi trong lúc chờ, Preflight chặn việc chạy từ bằng chứng cũ. Kết quả kiểm thử mới hết lỗi có thể làm yêu cầu cũ hết hiệu lực.
- Quy tắc ghim bản sao cấu hình luồng đích lúc lưu. Khi sửa luồng trong Factory, mở quy tắc và lưu lại để cập nhật. Sửa, tạm dừng hoặc xóa quy tắc làm hết hiệu lực các yêu cầu chưa duyệt. Các lượt đã xếp hàng vẫn tiếp tục. Dùng **Dừng** ở lần chạy tương ứng nếu cần.
- SQLite lưu quy tắc, mốc theo dõi và nhật ký qua lần mở lại ứng dụng. Mỗi checkout giữ tối đa 100 yêu cầu đang chờ cùng 200 sự kiện đã kết thúc, bên cạnh các lượt đang xử lý. Khi mở lại, Orbit đối chiếu trạng thái tệp hiện có với mốc đã lưu nên có thể bỏ lỡ các thay đổi trung gian trong lúc tắt máy.

Mở `?tour=automation` để xem hướng dẫn sáu bước.

### Project Memory

Mở **Luồng SDLC → Memory** trong checkout đang làm việc. Mở `?tour=memory` để xem hướng dẫn.

1. Bấm **Thêm ghi chú** để lưu kiến trúc, quy tắc nghiệp vụ, quy ước, lỗi từng gặp hoặc kinh nghiệm. Chọn toàn checkout hoặc một module. Phạm vi module dùng tên thư mục chính xác và áp dụng cho mọi phiên bản của module đó.
2. Từ **Cockpit** hoặc **Factory → Theo dõi**, chọn trạm rồi bấm **Lưu vào Memory**. Orbit mở kết quả đã ghi nhận để bạn rút gọn, bỏ dữ liệu nhạy cảm và chọn phạm vi. Bấm liên kết trong ghi chú để quay lại trạm gốc nếu lần chạy vẫn còn trong lịch sử.
3. Trong **Factory → Thiết kế** hoặc **Work items → Luồng chạy**, mở **Project Memory** của trạm, chọn ghi chú và lưu luồng. Mỗi ghi chú tối đa 4.000 ký tự. Mỗi trạm nhận tối đa 5 ghi chú, tổng phần ghép vào prompt tối đa 6.000 ký tự tính cả định dạng. Preflight hiển thị tên, phiên bản, dung lượng và các mục bị bỏ qua do khác module.
4. Khi chạy, Orbit thêm nội dung đã chọn dưới dạng dữ liệu tham khảo vào prompt của trạm và các pha Auto Fix của trạm đó. Ghi chú giữ nguyên chữ như `{{workItem}}`. Nếu giữ session, Claude có thể tiếp tục nhìn thấy ngữ cảnh từ bước trước. Mở **Project Memory** trong kết quả trạm để xem lại phần đã ghép.
5. Sửa ghi chú tạo phiên bản mới. Luồng, lịch và lần chạy lại giữ phiên bản đã ghim. Chọn **Cập nhật lên v…** ở từng trạm và lưu luồng để đổi bản. Muốn cập nhật lịch cũ, hãy đặt lại lịch. Trong Memory, chọn bản cũ rồi bấm **Khôi phục bản này** để tạo bản mới từ nội dung đó.
6. **Lưu trữ** ẩn ghi chú khỏi danh sách chọn. Trạm cần ghi chú đã lưu trữ sẽ bị chặn ở Preflight khi kiểm tra, kể cả lịch tự chạy. Với nhánh chỉ chạy khi lỗi, Orbit kiểm tra lại khi vào trạm. Khôi phục ghi chú hoặc bỏ chọn ở trạm để tiếp tục. Thao tác lưu trữ không xóa nội dung cũ hay dừng CLI đã chạy.

Dữ liệu nằm trong bảng `project_memory` của SQLite cục bộ. Orbit phân tách theo checkout và bỏ liên kết Memory khi lưu mẫu dùng chung. Chỉ các ghi chú được chọn mới được ghép vào yêu cầu gửi Claude. Không lưu mật khẩu, khóa API hoặc thông tin khách hàng.

### Release Command Center

Mở **Luồng SDLC → Release**, chọn checkout, phiên bản và module. Màn hình lấy dữ liệu từ thư mục đã đồng bộ trên máy. Sau khi cập nhật source hoặc báo cáo bên ngoài Orbit, bấm **Làm mới work items**. Mở `?tour=release` để xem hướng dẫn.

- Bấm một nhóm trạng thái để lọc, bấm lại để bỏ lọc. Số đếm phía trên tính theo phiên bản và module. Ô tìm kiếm thu hẹp bảng theo mã, module hoặc tiêu đề. Bấm tên work item để xem lý do, nguồn báo cáo, lịch kế tiếp và liên kết TFS nếu đã cấu hình. Mũi tên cuối dòng mở Cockpit.
- **Sẵn sàng** cần spec.md và testcase.md có nội dung, bằng chứng triển khai, kết quả kiểm thử hợp lệ với 0 ca lỗi và ít nhất 95% ca đạt. Tổng số ca gồm cả flaky và bỏ qua. Chọn **Tiêu chí** để thay đổi ngưỡng cho bảng và CSV trong phiên xem. Quality Gate của luồng giữ nguyên.
- **Code** ghi nhận trạm Implement hoặc Triển khai đã đạt trong lần chạy đang xét, hoặc tệp implement.report.md có nội dung trong report hay thư mục con của report. Hãy kiểm tra changeset và trạng thái check-in trực tiếp trên TFS trước khi bàn giao.
- Orbit ưu tiên lần đang hoạt động, sau đó tới lần gần nhất. Khi có lịch sử, Orbit dùng tệp Quality Gate cuối cùng, kể cả sau Verify, hoặc results.json trong đúng thư mục lần chạy nếu không có tệp Gate. Khi chưa có lịch sử, Orbit đọc results.json có thời gian sửa mới nhất trong report và các thư mục con một cấp. Tệp cũ hơn spec hoặc testcase, tệp lỗi, kết quả thiếu số liệu hoặc không khớp danh sách ca đều không đạt. Khi dọn lịch sử từ phiên bản này, SQLite giữ bản tóm tắt cuối của work item trong bảng release_archive, không lưu prompt hoặc phản hồi vào bảng này.
- Chọn tối đa 25 work item chưa bận và một luồng đã lưu. Bấm **Kiểm tra & chạy** để xem Preflight từng mục. Có thể bỏ chọn thêm trước khi xác nhận. Preflight dùng một lần và hết hạn sau 5 phút. Orbit kiểm tra lại khi xác nhận và lúc thực thi. Mục bị chặn được bỏ qua. Mỗi mục được xếp hàng thành một lượt Factory riêng, dùng cùng checkout và có thể thay đổi tệp. Mở dòng để hủy xếp hàng hoặc dừng một lượt, vào Cockpit để duyệt trạm.
- **Xuất CSV** lưu toàn bộ dòng khớp bộ lọc, kể cả các trang khác. Ô chọn chỉ áp dụng cho chạy hàng loạt. CSV UTF-8 có tiêu đề work item, số ca, lý do, ngưỡng, tên luồng, mã lần chạy và đường dẫn tương đối của báo cáo.

### Work Item Cockpit

Trong **Luồng SDLC**, bấm một lần chạy ở **Tổng quan checkout** hoặc chọn **Work items → Mở Cockpit**. Bấm mã work item để tìm theo module, bản phát hành hoặc mã. Chế độ tự động ưu tiên lần đang chạy, chờ duyệt, xếp hàng rồi mới tới lần gần nhất. Chọn một dòng lịch sử để giữ nguyên lần đó khi có dữ liệu mới. Mở `?tour=cockpit` để xem hướng dẫn.

- Bấm trạm để xem prompt, phản hồi, bàn giao và agent do Claude ghi nhận trong khoảng thời gian của trạm. **Mở session** hoặc **Phát lại** đi tới agent đã chọn. **Về Cockpit** trở về lần chạy vừa xem.
- Thời gian tính từ lúc bắt đầu, gồm cả lúc chờ duyệt. Token tính cả đầu vào, đầu ra và cache. Trạm đang chạy dùng số tạm tính từ transcript. Khi hoàn tất, Orbit dùng số CLI trả về. Từ 0.15.0, mọi trạm đều lưu số này nếu có. Lần chạy cũ thiếu số liệu sẽ có nhãn báo thiếu. Trạm dùng lại từ lần trước không bị tính hai lần.
- **Preflight Check** hiển thị kết quả lưu khi bắt đầu và khi vào trạm. **Kiểm tra bản đã lưu** quét lại môi trường hiện tại với cấu hình đang lưu của luồng. Thao tác này giữ nguyên lịch sử và chưa chạy Claude. Bấm số bước trong kết quả để sửa điều kiện. **Chạy mới** cho phép chọn luồng đã lưu và xác nhận sau khi kiểm tra. Bản nháp chưa lưu được giữ riêng.
- Duyệt hoặc từ chối tại **Quality Gate**. Nếu lần chạy lỗi vẫn cần xử lý, mở **Chạy lại** để sửa tạm prompt hoặc skill. Trong **Lịch sử chạy**, bấm **Xem chi tiết** để so sánh với lần lỗi và lưu thay đổi nếu muốn.
- **Kiểm thử** ưu tiên báo cáo của trạm hoặc thư mục lần chạy. Nếu chỉ có báo cáo khác của work item, nhãn nguồn sẽ ghi rõ. Tỷ lệ đạt dùng tổng số ca kể cả ca bỏ qua. Bấm nhóm kết quả để lọc ca, xem lỗi và trace. Tệp chỉ có thống kê sẽ thiếu danh sách chi tiết. Nút **So sánh** cần hai nhóm báo cáo.
- Tài liệu và báo cáo đọc từ tệp hiện có trên máy. Chọn **Làm mới work items** để cập nhật sau khi sửa bên ngoài Orbit. TFS mở theo URL đã cấu hình. Mục **Lịch chạy** chỉ liệt kê lịch đang bật của đúng work item và checkout.

### Preflight Check

Trong **Work items → Điều phối** hoặc **Factory → Thiết kế**, chọn **Preflight** để kiểm tra cả bản nháp trước khi lưu. Chọn nhãn trạng thái để lọc, bấm số bước để mở đúng cấu hình và chọn **Kiểm tra lại** sau khi sửa. Khi bấm chạy, chạy lại hoặc đặt lịch, Orbit mở bảng kiểm tra để bạn xác nhận. Đóng bảng sẽ giữ nguyên bản nháp. Bạn cũng có thể kiểm tra bản cấu hình riêng của từng lịch bằng biểu tượng danh sách bên cạnh lịch đó.

Orbit kiểm tra thư mục work item, quyền tạo hoặc ghi báo cáo, luồng đang chạy trên cùng work item trong checkout và trạng thái đăng nhập bằng `claude auth status`. Lệnh này chạy trong môi trường của checkout, gồm cả WSL. Preflight không gửi prompt, tạo báo cáo hoặc chạy Playwright. Orbit không lưu đầu ra của lệnh xác thực vào kết quả. Nếu CLI không hỗ trợ truy vấn hoặc không trả về trạng thái rõ ràng, Orbit hiện cảnh báo. CLI thiếu hoặc xác nhận chưa đăng nhập sẽ chặn chạy. Kiểm tra quyền thư mục không đảm bảo ổ đĩa còn chỗ hay quyền không thay đổi sau đó.

Mở **Preflight Check** trong từng bước để cấu hình spec, testcase, JSON test data, cấu hình Playwright, skill và agent chính. Claude và skill tự quyết định việc sinh subagent.

| Mức | Khi thiếu điều kiện |
| --- | --- |
| Tự động | Cảnh báo về tài liệu. Kiểm tra skill và agent khi đã chỉ định, kiểm tra Playwright khi có nhắc đến hoặc Quality Gate yêu cầu báo cáo. |
| Bắt buộc từ đầu | Chặn trước khi chạy đường thành công. Với nhánh chỉ chạy khi lỗi, kiểm tra bắt buộc khi đi vào trạm. |
| Bắt buộc khi tới bước | Báo trước và kiểm tra lại ngay trước bước tương ứng. Dùng khi trạm trước tạo tệp đầu vào. |
| Cảnh báo | Luôn kiểm tra điều kiện này, cho phép chạy tiếp. |
| Bỏ qua | Bỏ kiểm tra tùy chọn này tại bước đã chọn. |

Orbit tìm `playwright.config.*` trong thư mục gốc, `tests`, `.specify/tests` và thư mục cha của test data. Chỉ kiểm tra tệp cấu hình, không kiểm tra trình duyệt đã cài hay kết quả kiểm thử. Orbit đọc JSON tối đa 4 MiB để kiểm tra cú pháp. Nếu thiếu skill từ plugin, kiểm tra nguồn Claude Code, checkout và tên đầy đủ theo [hướng dẫn plugin](#skill-từ-plugin-claude-code).

- Lần chạy lại dùng đúng checkout, cấu hình và chỉnh sửa tạm của lần thử. Khi chạy từ bước lỗi, Orbit bỏ qua đầu vào của các bước đã hoàn tất và kiểm tra những báo cáo cần dùng lại.
- Khi tới lượt, sau khi duyệt Quality Gate và trước mỗi trạm, Orbit kiểm tra lại các điều kiện liên quan. Nếu bị chặn, Orbit dừng trước khi gửi prompt của bước đó. Các bước đã chạy vẫn giữ kết quả.
- Luồng đang chạy hoặc xếp hàng trên cùng work item chặn lượt trùng. Luồng chờ duyệt chỉ gây cảnh báo. Nếu một lịch hằng ngày còn lượt trước đang chờ duyệt, Orbit giữ lượt đó và bỏ qua kỳ trùng.
- Mỗi lịch giữ bản cấu hình lúc đặt. Lượt bị chặn xuất hiện trong **Tổng quan checkout**, có thông báo desktop nếu hệ điều hành cho phép và không tự thử lại ngay. Lịch hằng ngày vẫn chạy vào kỳ tiếp theo. Mở **Lần chạy → Preflight** để xem kết quả lưu trong SQLite.

### SDLC Factory 2.0

Trong **Luồng SDLC → Factory**, chọn checkout và work item. **Thiết kế** cho phép sửa luồng của checkout, nhân bản hoặc **Tạo từ Spec Kit** để bắt đầu bản nháp gồm Đặc tả, Lập kế hoạch, Chia việc, Triển khai, Kiểm thử và Bàn giao. Orbit ưu tiên lệnh `speckit.<tên>` hoặc `speckit-<tên>` có trong danh sách skill. Nếu chỉ có một lệnh Spec Kit từ plugin phù hợp, Orbit giữ nguyên tên đầy đủ khi tạo trạm. Nếu nhiều plugin cùng cung cấp lệnh đó, hãy chọn thủ công. Trạm chưa có lệnh hiển thị **Chỉ prompt**. Kiểm thử và Bàn giao dùng prompt mặc định.

- **Sơ đồ** cho phép kéo trạm để thay đổi vị trí, phóng to, thu nhỏ và xếp lại bố cục. Đổi thứ tự bằng mũi tên trong phần cấu hình trạm hoặc kéo thả trên **Xưởng pixel**. Một luồng có 1–25 trạm, chạy từng trạm một.
- Kéo từ chấm xanh (thành công) hoặc đỏ (lỗi) vào chấm trắng của trạm có số lớn hơn. Hoặc chọn **Khi thành công** và **Khi lỗi**. Chọn dây rồi bấm **Ngắt liên kết** để dừng ở nhánh đó. **Chạy bước sau** theo thứ tự danh sách, còn **Tới** giữ đích đã chọn khi đổi thứ tự nếu vẫn hợp lệ.
- Dùng **Giả lập nhánh** để xem đường đi khi mọi trạm thành công hoặc một trạm gặp lỗi. Giả lập không gọi Claude hay ghi tệp. Khi chạy thật, lỗi CLI, từ chối quyền hoặc lỗi ghi báo cáo sẽ kích hoạt nhánh lỗi. Nếu nhánh xử lý hoàn tất, lần chạy có lỗi vẫn hiện trong Tổng quan để bạn xem lại. Một testcase thất bại được đề cập trong văn bản phản hồi chưa tự kích hoạt nhánh này.
- Chọn trạm để sửa prompt, skill, session, đầu ra và điều kiện dừng. Xem lại bước Triển khai trước khi chạy vì Claude có thể sửa mã nguồn trong checkout theo quyền đã cấp.
- **Lưu luồng** chỉ lưu cấu hình. **Lưu và chạy** lưu bản nháp và xếp hàng cho work item đã chọn. Luồng đã lưu cũng xuất hiện trong **Work items → Điều phối** để đặt lịch.
- **Theo dõi** hiển thị trạm hiện tại, thời lượng, tiến độ và hàng đợi trong checkout. Chọn trạm khác để đọc kết quả, lỗi, thông tin session và mở báo cáo nếu có. Bấm **Theo trạm đang chạy** để trở về trạm hiện tại. **Dừng** áp dụng cho lần đang xem.
- Để xem lại cấu hình đúng thời điểm chạy, chọn một lần trong danh sách **Lần chạy** hoặc vào **Work items → Lần chạy → Xem trong Factory**. Lần chạy lại hiển thị rõ trạm dùng lại kết quả và prompt hoặc skill tạm thời đã dùng. Trạng thái trạm phản ánh việc chạy Claude và ghi báo cáo. Xem **Kết quả** để kiểm tra từng testcase.

#### Theo dõi agent của từng trạm

Từ bản 0.12.0, **Factory → Theo dõi** dùng ID session Claude Code đã ghi cho từng trạm. Mỗi trạm chỉ gọi CLI một lần theo cấu hình prompt, skill và agent chính. Skill và Claude quyết định có giao việc cho subagent nào, số lượng bao nhiêu và lúc nào chúng chạy song song. Orbit đọc transcript của session chính cùng các tệp trong `subagents` để cập nhật xưởng.

- Chọn một nhân viên trong danh sách để xem công việc, file hoặc lệnh, token và context. Các số liệu dựa trên log trong khoảng thời gian của trạm. Thiếu dữ liệu thì chỉ số hiện dấu gạch. Khi đông, xưởng ưu tiên hiển thị Claude chính, người đang chọn và các agent đang hoạt động. Dùng ô tìm kiếm để lọc theo tên, ID, công việc hoặc file.
- **Mở session** đưa bạn đến đúng agent trong văn phòng Claude. **Về Factory** quay lại lần chạy. Chọn trạm đã kết thúc để xem lại trạng thái lúc kết thúc hoặc bấm **Phát lại** để mở timeline session tại thời điểm đó. Khi nhiều trạm giữ chung session, mỗi trạm chỉ liệt kê agent có hoạt động trong thời gian của trạm.
- Nếu chưa có log hoặc có nhiều transcript trùng ID, Orbit sẽ báo tình trạng và chờ có dữ liệu phù hợp. Với WSL hoặc cấu hình riêng, hãy chọn đúng thư mục Claude Code đã dùng cho lần chạy ở **Nguồn dữ liệu**.

#### Quality Gate và duyệt thủ công

Trong **Factory → Thiết kế**, bật **Quality Gate** ở trạm cần kiểm tra. Hoặc mở **Thư viện → Kiểm thử trước bàn giao → Tạo luồng** để dùng mẫu có nhánh phân tích lỗi. Luồng và lịch cũ giữ nguyên cấu hình. Nếu muốn áp dụng thay đổi cho lịch đã tạo, hãy tạo lại lịch từ luồng mới.

- **Kiểm tra Playwright** yêu cầu Claude dùng JSON reporter, ghi vào `{{reportDir}}/results.json` của lần chạy. Có thể đổi tên tệp cho từng trạm. Dùng tên riêng, khác tệp đầu ra do Orbit ghi. Orbit kiểm tra tệp sau khi Claude kết thúc. Lỗi CLI, tệp có sẵn trước trạm, thiếu báo cáo, JSON không hợp lệ, báo cáo trên 32 MB hoặc không có ca nào chạy đều đi theo nhánh lỗi.
- Mặc định cần ít nhất **95% đạt** và **0 ca lỗi**. Tỷ lệ bằng số ca `expected` chia tổng số ca, gồm cả ca flaky và bỏ qua trong mẫu số. Có thể đặt thêm giới hạn flaky và bỏ qua. Các điều kiện phải đồng thời thỏa mãn.
- **Duyệt thủ công** có ba chế độ. Chọn tự động, chờ khi kiểm thử dưới ngưỡng, hoặc luôn chờ sau khi trạm thực hiện thành công. Tắt Playwright và chọn **Luôn chờ duyệt** để duyệt spec, kế hoạch hay mã nguồn. Ngân sách token tính riêng cho trạm, gồm input, output và cache. Vượt mức hoặc thiếu số liệu khi đã đặt ngân sách sẽ yêu cầu duyệt sau trạm. Đây không phải giới hạn chi tiêu theo thời gian thực.
- Bấm thông báo desktop hoặc mở **Tổng quan checkout → Chờ bạn duyệt**. Kiểm tra kết quả, thêm ghi chú rồi **Duyệt** để đi nhánh thành công hoặc **Từ chối** để đi nhánh lỗi. **Dừng** kết thúc lần chạy mà không chạy nhánh nào. Quyết định được lưu trong SQLite, chuyển cho trạm tiếp theo và ghi vào `orbit-run.md` khi kết thúc. Tệp đầu ra riêng của trạm được ghi trước khi duyệt nên `{{status}}` có thể là `waiting`.
- Trong lúc chờ, hàng đợi tiếp tục xử lý công việc khác. Orbit giữ lần chạy qua lần khởi động sau và bỏ qua kỳ lịch trùng nếu lần trước của cùng lịch vẫn chờ. Trạm tiếp theo dùng cấu hình tại lúc xếp hàng và tùy chọn lịch sử session đã chọn.

#### Auto Fix & Verify

Mở **Factory → Thiết kế → Thư viện → Auto Fix & Verify → Tạo luồng** hoặc bật **Quality Gate → Kiểm tra Playwright → Auto Fix & Verify** ở trạm kiểm thử. Lưu luồng sau khi cấu hình. Tính năng này mặc định tắt với luồng cũ. Mở `?tour=repair` để xem hướng dẫn.

1. Orbit yêu cầu báo cáo Playwright mới. Chỉ khi có ca lỗi và kết quả dưới ngưỡng thì vòng sửa mới được kích hoạt. Lỗi CLI, thiếu báo cáo hoặc chỉ có ca bỏ qua không kích hoạt sửa mã.
2. Mặc định Orbit chờ **Duyệt vòng sửa** trước mỗi vòng. Kiểm tra checkout, ca lỗi và skill, rồi ghi chỉ dẫn nếu cần. **Không sửa** đi theo nhánh lỗi đã cấu hình. **Dừng** kết thúc lần chạy. Vòng chờ duyệt được lưu trong SQLite, giữ chỗ cho work item này và nhường hàng đợi cho việc khác. Khi duyệt, Orbit kiểm tra lại điều kiện trước khi tiếp tục.
3. **Phân tích → Sửa code → Kiểm thử lại** là ba lần gọi Claude Code. Mỗi pha có thể chọn một skill hoặc dùng prompt mặc định. Chọn giữ session kiểm thử hoặc mở session mới từng pha. Orbit chuyển phân tích và tóm tắt thay đổi qua prompt. Claude và skill tự điều phối subagent.
4. **Toàn bộ testcase** là mặc định. Với **Chỉ các ca lỗi**, Orbit yêu cầu đúng tệp, tên, project của các ca lỗi, giữ nguyên ca khác rồi tính lại ngưỡng trên toàn bộ tập gốc. Chọn toàn bộ nếu có ca trùng định danh hoặc cần kiểm tra hồi quy. Orbit không coi ca lỗi bị bỏ qua là đã sửa. Nếu danh sách ca không khớp hoặc báo cáo gốc đã thay đổi, vòng sửa dừng.
5. Mở **Cockpit → Kiểm thử** hoặc **Factory** và chọn trạm để xem số ca hết lỗi, mới lỗi, báo cáo trước và sau, từng phản hồi và session nếu có transcript. Báo cáo JSON mỗi vòng có tên riêng trong thư mục lần chạy. Tệp kết thúc bằng `-merged.json` là bản ghép khi chỉ chạy lại ca lỗi. Nút **So sánh** cho phép xem các ca và trace còn trên máy.

Giới hạn mặc định là **2 vòng, 15 phút chạy Claude và 500.000 token** cộng dồn cho các pha sửa, tách khỏi lần kiểm thử đầu. Thời gian chờ duyệt được loại trừ. Orbit dừng khi số lỗi không giảm, thiếu số liệu token hoặc chạm giới hạn. Token tính cả cache và được kiểm tra sau mỗi lần CLI trả lời nên lần cuối có thể vượt mức. Ngân sách của Quality Gate áp dụng cho cả trạm. Duyệt vòng sửa và duyệt kết quả cuối là hai quyết định riêng.

**Lưu ý về checkout** — Claude thao tác trực tiếp trên mã nguồn theo quyền Claude Code hiện có. Nếu tắt duyệt vòng, cả lịch chạy nền cũng có thể sửa tệp. Nên lưu lại thay đổi đang làm trước khi chạy, kiểm tra diff và chạy toàn bộ kiểm thử trước khi check-in. Orbit không tự hoàn tác khi dừng. Không có bước tự check-in TFS trong vòng sửa.

#### Thư viện agent và bộ skill

Trong **Factory → Thiết kế**, chọn trạm và bấm **Lưu agent**, hoặc bấm **Lưu bộ skill** để giữ toàn bộ dây chuyền. Mẫu mặc định thuộc checkout hiện tại. Chọn **Mọi checkout trên máy** để dùng chung trên máy. Orbit tự bổ sung bảng `factory_presets` vào SQLite từ bản 0.10.0. Mẫu lưu cấu hình và tên tham chiếu, không sao chép tệp cài đặt skill hay agent.

- Mở **Thư viện** để tìm, ghim, chỉnh sửa hoặc xóa mẫu. Dùng **Luồng riêng** để tạo bản nháp một trạm, **Thêm trạm** để nối vào cuối hoặc **Gán trạm** để thay vai trò, tên agent Claude Code, prompt và skill của trạm đang chọn. Các liên kết và cấu hình đầu ra của trạm được gán vẫn giữ nguyên.
- Vai trò được thêm trước prompt. Nếu nhập tên agent đã cài, Orbit chuyển tên qua `claude --agent`. Gợi ý lấy từ tệp Markdown trực tiếp trong `.claude/agents` của checkout và `agents` của thư mục cấu hình Claude đang chọn. Có thể để trống tên và chỉ dùng vai trò, prompt.
- **Tạo luồng** từ bộ skill tạo bản sao gồm các trạm, liên kết và bố cục. Thay đổi mẫu không cập nhật các luồng, lịch và lần chạy đã lưu. Mẫu có sẵn **Rà soát trước check-in** minh họa hai nhánh sau trạm Kiểm thử. Thử giả lập lỗi tại trạm 2 để xem trạm Phân tích lỗi.
- Để chạy hằng ngày, lưu luồng, rồi vào **Work items → Điều phối → Lịch chạy**, chọn luồng và đặt lịch **Hằng ngày**.

Chạy luồng cần Claude Code CLI đã cài và đăng nhập trên máy. Orbit dùng CLI gốc từ PATH hoặc thư mục cài thông dụng. Với checkout WSL mở bằng đường dẫn UNC, Orbit chạy CLI trong distro tương ứng. Các yêu cầu duyệt quyền áp dụng theo cấu hình Claude Code của bạn. Để duyệt trong Orbit, bật **Tương tác Claude Code** cho nguồn đang dùng.

Orbit làm việc trên checkout cục bộ. Các file báo cáo xuất hiện dưới work item để bạn có thể review và check-in bằng TFS.
