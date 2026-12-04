# Kế hoạch cải thiện Human Atlas

Khảo sát ngày 04/12/2026 trên nhánh `main`, tại commit `23b186c`. Kế hoạch dành cho trình xem giải phẫu 3D Anh–Việt đang chạy bằng React, Three.js và Vite.

**Ưu tiên bản đầu tiên** là để người học chạm được vào phần mô hình vừa hiện, tìm đúng cấu trúc bằng tên và đổi góc sau khi cô lập. Cả ba việc đều có thể làm với bộ hình học hiện có. Tách dữ liệu thuật ngữ và tối ưu vòng vẽ là bước tiếp theo, sau khi đã có số đo để so sánh.

## 1. Hiện trạng làm căn cứ

| Hạng mục | Kết quả đối chiếu với repo |
| --- | --- |
| Tải mô hình | 2.234 mảnh, 3.432 khái niệm, 15 hệ, 2.288.268 tam giác. Manifest nặng 1,34 MB. Tổng 15 gói hình học là **32,96 MB gzip**, tương ứng 59,55 MB giải nén. Ba lượt tải chạy song song. Cảnh vẽ từng gói khi hoàn tất, nhưng bấm vào mô hình phải đợi cờ `ready` sau cả 15 gói. Riêng việc truyền đủ hình học ở 10 Mbit/s đã cần ít nhất khoảng 26,4 giây. [Manifest](../public/models/atlas.json) · [Luồng tải và chọn](../app/scene.tsx#L63) |
| Khởi động ứng dụng | Bản dựng Vite từ source hiện tại tạo một tệp JS **7.197.559 byte**, gzip thử tại máy còn **523.918 byte**. Catalog Việt hóa **9.275.017 byte** ở dạng JSON nguồn được import tĩnh, kể cả khi khởi động bằng tiếng Anh. Kích thước sau giải nén ảnh hưởng đến lượng dữ liệu trình duyệt phải xử lý. Thời gian xử lý cần đo trên thiết bị. [Điểm vào](../web/main.tsx) · [Các import dữ liệu](../app/terminology-data.ts#L1) |
| Tìm kiếm | Thử `gan` trên dữ liệu thật khớp **444** khái niệm. Giao diện tiếng Việt xếp **Gân** đầu tiên, **gan** thứ hai. Trong thứ tự khớp gốc, gan (`FMA7197`) đứng **415**, nên vắng khỏi 30 kết quả của `find_anatomy`. Giao diện sắp theo độ dài nhãn và lấy 80 kết quả. [Tìm trên UI](../app/page.tsx#L240) · [Bộ so khớp](../app/terminology.ts#L970) · [WebMCP](../app/agent-tools.ts#L5) |
| Góc nhìn | Có bốn nút ¾, trước, bên và sau. Góc bên chỉ có một phía. Trong chế độ cô lập, đổi preset làm chạy lại đoạn căn khung, đoạn này đặt camera theo cùng véc-tơ `(.2, .1, 1)`. Nút có thể báo “sau” trong khi camera trở về hướng chéo. Khi mô hình tách gần hết, các mảnh xếp thành bảng nhìn từ trước và thao tác kéo chuyển sang di chuyển bảng. [Nút góc nhìn](../app/page.tsx#L348) · [Căn khung](../app/scene.tsx#L119) |
| Duyệt cấu trúc | Chọn từ tìm kiếm sẽ chọn mọi mảnh trong `Concept.elements`, còn chạm trên mô hình chọn một mảnh. Bảng chi tiết chỉ liệt kê 50 mảnh đầu và báo số còn lại. **113 khái niệm** vượt giới hạn này. Riêng tim (`FMA7088`) có **83 mảnh** nằm ở hai gói số 8 và 9. [Luồng chọn](../app/page.tsx#L252) · [Danh sách mảnh](../app/page.tsx#L390) |
| Vẽ và tương tác | Hình học đã được gộp theo từng cặp gói–hệ. Manifest hiện tạo **69 lô**. GPU xử lý ẩn/hiện và tô sáng qua texture. Vòng `requestAnimationFrame` vẫn chạy khi cảnh đứng yên, dù chỉ gọi `render` lúc cảnh thay đổi. Khi tách mô hình, mỗi lần vẽ còn chiếu tám góc hộp bao của từng mảnh đang hiện để hỗ trợ chọn. [Vòng vẽ](../app/scene.tsx#L99) |

Các dung lượng dùng MB thập phân. Số liệu JS lấy từ bản dựng trong bộ nhớ và phép nén gzip cục bộ. Các mốc thời gian, độ trễ và độ mượt bên dưới là **mục tiêu nghiệm thu đề xuất**. Số đo trên điện thoại thật sẽ được thu ở đầu đợt 1.

## 2. Lộ trình và công dự kiến

Ước lượng theo **ngày công của một lập trình viên**, gồm triển khai và kiểm tra hạng mục. Có thể phát hành ngay sau P0. Công P1 và P2 được quyết định tiếp theo kết quả đo và nhu cầu sử dụng.

| Ưu tiên | Hạng mục | Phụ thuộc | Ngày công |
| --- | --- | --- | ---: |
| P0 | Đo phiên bản gốc và ghi lại ba tình huống tải, tìm, đổi góc | Bản dựng production và thiết bị tham chiếu | 1–2 |
| P0 | Cho chọn các mảnh đã tải, ưu tiên phần đang xem, thử lại gói lỗi | Số đo tải gốc | 3–5 |
| P0 | Sửa thứ tự tìm kiếm và dùng chung cách xếp hạng cho UI và WebMCP | Bộ truy vấn đối chiếu | 2–3 |
| P0 | Sửa hướng camera khi cô lập và khi quay về | Tình huống tái hiện với hai thận | 1–2 |
| P1 | Tách dữ liệu hiển thị ban đầu khỏi chi tiết bằng chứng | Hành vi tìm kiếm P0 đã chốt | 3–5 |
| P1 | Giảm việc CPU/GPU phải làm khi đứng yên và khi ẩn nhiều hệ | Bản ghi hiệu năng sau P0 | 2–4 |
| P1 | Thêm góc giải phẫu, hoàn thiện thao tác di động và duyệt đủ mảnh | Camera P0 và luồng chọn từng mảnh | 4–7 |
| P1 | Ẩn riêng mảnh đang che và hoàn tác | Bộ chọn và cách tính mảnh đang hiển thị | 2–3 |
| P2 | Lưu cấu trúc và chia sẻ góc nhìn | Quy ước góc nhìn và lựa chọn đã ổn định | 3–5 |

**P0 dự kiến 7–12 ngày công.** Nếu thời gian ngắn, hai thay đổi tìm kiếm và camera có thể phát hành riêng trong khi hoàn thiện việc tải từng phần.

## 3. P0 · Cải thiện ba thao tác chính

### Đo phiên bản gốc

Dùng bản dựng production trên cùng máy chủ tĩnh cho cả hai lần so sánh. Chạy 10 lượt cache lạnh và 10 lượt cache ấm cho bài tải ở mỗi cấu hình tham chiếu. Giữ cố định mạng 10 Mbit/s, độ trễ khứ hồi 80 ms. Ghi phiên bản trình duyệt, thiết bị, kích thước màn hình và tỷ lệ điểm ảnh. Dùng một máy tính và một điện thoại Android tầm trung để đo, kiểm tra thêm cử chỉ và khung nhìn trên Safari iPhone.

| Chỉ số | Cách đo | Đích đề xuất |
| --- | --- | --- |
| Thời gian tới mảnh đầu tiên có thể chọn | Từ lúc điều hướng tới khung hình đầu có mảnh thật đang hiển thị và đã đăng ký đối tượng bắt chạm tương ứng. Xác nhận bằng thao tác chạm mở đúng bảng chi tiết khi các gói sau còn đang tải. | P75 trên điện thoại, cache lạnh ≤ 8 giây. Thời gian tải đủ mô hình tăng tối đa 10% so với số gốc cùng cấu hình. |
| Độ trễ tìm và mở chi tiết | Đo từ sự kiện nhập/chọn đến lần vẽ danh sách/tiêu đề mới. Lặp với tên ngắn, tên dài và mã atlas. | P95 gõ → thấy kết quả ≤ 100 ms, chọn kết quả → thấy tiêu đề ≤ 150 ms khi manifest và tên đã sẵn sàng. |
| Độ mượt khung hình | Ghi khoảng cách giữa các khung hình trong 10 giây xoay toàn thân, kéo thanh tách và di chuyển bảng mảnh. Ghi riêng từng thao tác cùng số lần vẽ và số tam giác được gửi cho GPU. | P95 ≤ 33 ms trên điện thoại, ≤ 20 ms trên máy tính. Sau khi camera dừng hẳn, 10 giây đứng yên có 0 lần vẽ thêm từ cảnh. |
| Dữ liệu cần cho lần chọn đầu | Cộng dung lượng **sau giải nén** của JS và dữ liệu thuật ngữ đã đọc trước khi chọn lần đầu, kể cả module tải động. Ghi riêng manifest, hình học và số byte truyền qua mạng. | Sau khi tách catalog, mục tiêu ≤ 2,5 MB cho JS và thuật ngữ ở cả EN và VI. |

Đánh dấu thêm thời điểm manifest sẵn sàng và lúc tải đủ 15 gói để tìm nguyên nhân khi trượt đích. Nếu có dữ liệu người dùng thực, theo dõi INP ở phân vị 75 theo từng nhóm di động/máy tính, với ngưỡng tốt ≤ 200 ms. Các phép đo từng thao tác ở bảng trên phục vụ so sánh trong phòng thử. [Định nghĩa và cách đọc INP](https://web.dev/articles/inp)

### Cho tương tác trong lúc tải

1. Theo dõi trạng thái của từng gói và từng mảnh đã dựng. Cho phép chạm ngay khi mảnh đã vẽ và bộ chọn đã sẵn sàng. Cả raycast lẫn điểm chạm gần nhất trong bảng tách chỉ xét mảnh đã tải và đang hiển thị. Giữ cách phân biệt chạm, kéo, chụm hai ngón hiện có. [Bộ xử lý chạm](../app/pointer-tap.ts) · [Chọn trong cảnh](../app/scene.tsx#L92)
2. Khi người dùng chọn kết quả tìm kiếm, dùng `elements → part.chunk` để ưu tiên các gói còn thiếu trong hàng đợi. Tận dụng bảng chi tiết vốn đã mở được từ manifest. Nếu mới có một phần hình học, cho biết đã hiện bao nhiêu mảnh trong lựa chọn. Với tim, ưu tiên gói 8 và 9, giữ đủ 83 ID trong lựa chọn suốt quá trình tải.
3. Cho thử lại riêng gói lỗi và tái dùng các gói thành công. Giới hạn số lần thử, gộp yêu cầu trùng, hủy tải khi rời cảnh và kiểm tra kích thước trước khi đăng ký mesh. Hỗ trợ cả đường `.bin` và `.gz` như bộ giải mã hiện tại. Lưu mã lỗi để thông báo đổi ngôn ngữ cùng UI. [Bộ giải mã](../app/model-download.ts) · [Thông báo tiến trình/lỗi](../app/page.tsx#L360)

**Nghiệm thu** bằng cách cố tình giữ chậm một gói cuối rồi chạm một mảnh đang hiện. Sau đó cho một gói của tim lỗi đúng một lần, bấm thử lại và kiểm tra đủ 83 mảnh, đúng góc nhìn, đúng lựa chọn và mỗi gói thành công chỉ được dựng một lần. Chạy cả trường hợp trình duyệt nhận gzip đã giải nén từ máy chủ.

### Tìm đúng tên trước khi mở rộng kết quả

- Tạo tập từ tìm cho mỗi khái niệm một lần theo phiên bản dữ liệu, dùng lại tên Anh, tên Việt, ID và các bí danh đủ điều kiện từ bộ xử lý thuật ngữ hiện có. Giữ cả dạng có dấu và dạng bỏ dấu. Chỉ chuẩn hóa truy vấn một lần cho mỗi lần nhập. [Từ được phép tìm](../app/terminology.ts#L941) · [Chuẩn hóa tiếng Việt](../app/search-normalization.ts)
- Xếp theo thứ tự khớp toàn bộ ID, khớp toàn bộ tên giữ dấu, khớp toàn bộ tên bỏ dấu, tiền tố rồi mới đến khớp chuỗi con. Khi so tên, gộp chữ hoa và chữ thường. Dùng một hàm xếp hạng cho UI và `find_anatomy`, áp giới hạn 80/30 **sau** khi xếp. Kết quả của công cụ tiếp tục dùng cấu trúc dữ liệu và tên tiếng Anh mà bên gọi đang đọc.
- **Nghiệm thu** với `gan` → gan (`FMA7197`), `gân` → Gân (`FMA9721`), `than trai` → thận trái (`FMA7205`), `heart` và `FMA7088` → tim. Mỗi kết quả mong đợi phải đứng đầu ở UI và công cụ. Kiểm tra cả khi giao diện đang ở tiếng Anh và khi gõ tiếng Việt bằng bộ gõ có dấu.

### Đổi góc khi đang cô lập

- Dùng hướng của preset đang chọn để đặt camera. Hàm căn khung chỉ tính tâm, khoảng cách và vùng màn hình còn trống quanh bảng chi tiết. Khi xoay tự do rồi đổi kích thước cửa sổ, lấy hướng hiện tại của camera để căn lại. [Căn camera theo vùng hiển thị](../app/scene.tsx#L79)
- Lưu vị trí camera và tâm xoay của toàn thân trước khi cô lập. Khi người dùng chọn “Hiển thị vùng xung quanh”, khôi phục góc họ vừa rời. Nút đặt lại vẫn đưa về góc ¾ mặc định.
- **Nghiệm thu** bằng chuỗi tìm thận trái → cô lập → chọn “Sau” → bật/tắt bảng chi tiết → xoay màn hình → hiện vùng xung quanh. Kiểm tra hướng thực của camera, nhãn nút đang chọn, cấu trúc còn nằm trọn trong vùng nhìn và góc toàn thân được khôi phục.

## 4. P1 · Giảm tải và cải thiện trải nghiệm học

### Thu nhỏ dữ liệu ban đầu

Sinh một bản dữ liệu gọn cho tên hiển thị, tìm kiếm và nhãn bằng chứng. Thử trích năm trường `conceptId`, tên Anh, tên Việt, trạng thái và phương pháp dịch cho 3.432 bản ghi cho kết quả **417.665 byte JSON**, khoảng **50.256 byte gzip**. Con số này giúp ước lượng phần tên. Bản dùng thật còn cần dữ liệu để xử lý bí danh đã duyệt, xung đột và ưu tiên bản phát hành chính thức.

Đóng gói nguồn, vị trí trích dẫn và biến thể thành các tệp tải theo nhóm khi mở chi tiết. Tách import tĩnh khỏi đường khởi động và phát sinh các tệp từ cùng một phiên bản dữ liệu. Nếu dùng cache dài hạn, đặt hash nội dung vào tên tệp và cho manifest kiểm tra phiên bản khi tải lại. Khi người dùng đổi lựa chọn trong lúc tải nguồn, chi tiết trả về phải gắn đúng ID. [Nguồn catalog](../app/terminology-data.ts) · [Quy tắc lấy tên](../app/terminology.ts#L685) · [Thông tin bằng chứng](../app/terminology.ts#L892)

**Nghiệm thu** bằng cách đối chiếu đủ 3.432 ID, tên và trạng thái với bộ xử lý hiện tại. Catalog có 841 `VERIFIED`, 86 `PROVISIONAL_SOURCED` và 2.505 `PROVISIONAL_TRANSLATED`. Registry phát hành riêng đang ở `UNRELEASED`. Kiểm tra một mục có biến thể, một mục suy dẫn và một bản dịch tạm. Mỗi mục hiển thị đúng nhãn, tên Anh và nguồn tương ứng. Đổi EN/VI ở giữa phiên phải phát sinh 0 yêu cầu tải lại hình học. [Thống kê catalog](../data/terminology/research/m04b2i/coverage-summary.json) · [Trạng thái phát hành](../data/terminology/release.json)

### Giảm chi phí khi vẽ và chọn

1. So sánh toàn thân, chỉ một hệ và cô lập một mảnh. Với lô mà mọi mảnh đều ẩn, bỏ qua cả lô trước khi gửi lệnh vẽ. Một mảnh đang được chọn phải vẫn hiện được kể cả khi hệ của nó đang tắt. Đo số tam giác và thời gian khung hình ở cả ba trạng thái. [Gộp hình học và shader](../app/scene.tsx#L49)
2. Duy trì vòng cập nhật trong lúc kéo, tách, tự xoay hoặc camera còn quán tính. Lên lịch khung hình mới khi có sự kiện từ React, chuột/chạm, đổi kích thước hoặc khi một gói tải xong. Tái dùng vị trí và danh sách mảnh đang hiện trong lúc tách. Dựa trên bản ghi CPU để quyết định có cần lập chỉ mục không gian cho thao tác chọn. [Cập nhật bố cục tách](../app/scene.tsx#L99) · [Bộ xếp các mảnh](../app/explosion-layout.ts)
3. **Nghiệm thu** bằng cùng thao tác trước/sau, gồm kéo ở mức tách 0%, 50% và 100%, chọn một mạch nhỏ rồi bật/tắt hệ của nó. Ở trạng thái đứng yên, kiểm tra cả số lượt gọi vòng cập nhật ngoài số lượt vẽ. Nếu số đo vẫn vượt ngân sách khung hình, thử giảm tỷ lệ điểm ảnh trong lúc kéo rồi trả độ sắc nét khi dừng.

### Góc giải phẫu và thao tác khám phá

| Hạng mục | Thay đổi | Nghiệm thu |
| --- | --- | --- |
| Định hướng | Đặt tên rõ cho góc bên đang có và bổ sung phía đối diện. Hiển thị chỉ dấu trái/phải của **người mẫu** theo camera. Đặt các hướng bổ sung trong một menu gọn. Thử góc từ trên/dưới sau khi kiểm tra giới hạn xoay, hướng lên của camera và mặt sàn che mô hình. | Dùng cặp thận trái/phải (`FMA7205`/`FMA7204`) làm mốc. Ở góc trước, bên trái người mẫu nằm bên phải màn hình. Ở góc trái, thận trái gần camera hơn. Ở góc phải, thận phải gần hơn. Bảng mảnh ở mức tách 100% giữ góc trước và kéo để di chuyển. [Kiểu góc hiện tại](../app/anatomy.ts#L22) |
| Thao tác trên điện thoại và bàn phím | Thêm nút phóng/thu và đưa lựa chọn vào giữa khung nhìn. Cung cấp điều khiển xoay/di chuyển từng bước trong menu góc nhìn. Đặt tên truy cập của từng công tắc theo hệ, trả tiêu điểm về nút mở khi đóng bảng và áp dụng tùy chọn giảm chuyển động cả trong cảnh 3D. | Hoàn thành tìm → chọn → đổi góc → cô lập → quay về bằng bàn phím và bằng chạm đơn. Với trình đọc màn hình, phân biệt được 15 công tắc. Thử ở 320×568, 390×844, 844×390 và desktop 1440×900 với nhãn Việt dài. Nút mở bảng và phần đang chọn đều nhìn thấy. [Công tắc hệ](../app/page.tsx#L325) · [Bố cục hiện tại](../app/globals.css) · [Hướng dẫn W3C về thao tác kéo](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) |
| Duyệt một nhóm mảnh | Thêm “Xem thêm” và lọc theo tên trong danh sách. Lưu khái niệm và vị trí cuộn trước khi mở riêng một mảnh. Dùng `Concept.elements` cho danh sách thành viên và lưu riêng ID mảnh đã bấm. | Mở tim, đến được mảnh thứ 83, chọn riêng mảnh đó rồi quay lại đúng danh sách và vị trí cuộn. Thử thêm một khái niệm chứa toàn bộ 2.234 mảnh. Trình duyệt chỉ dựng số hàng cần cho trang đang xem. [Chi tiết và danh sách](../app/page.tsx#L390) |
| Ẩn mảnh đang che | Thêm “Ẩn mảnh này” khi chọn một mảnh và “Hoàn tác” để lần lượt hiện lại. Dùng cùng tập ID ẩn cho bộ vẽ, bộ chọn, bộ đếm và bố cục tách. Khi cô lập, hiển thị lựa chọn. Khi trở về toàn thân, khôi phục các mảnh người dùng đã ẩn. | Chọn và ẩn hai mảnh chồng nhau, chạm được mảnh phía dưới, hoàn tác hai lần rồi đối chiếu số mảnh, các hệ đang bật và vị trí camera với trước khi ẩn. [Trạng thái cảnh](../app/anatomy.ts#L23) · [Cách tính mảnh hiển thị](../app/page.tsx#L229) |

## 5. P2 · Chức năng cho phiên học tiếp theo

**Lưu và chia sẻ cấu trúc.** Cho đánh dấu cấu trúc vào danh sách lưu trên thiết bị. Với liên kết chia sẻ, ghi phiên bản định dạng, ID khái niệm, ID mảnh nếu chọn riêng, preset góc nhìn và trạng thái cô lập vào phần hash của URL. Khi mở link, kiểm tra ID theo manifest và ưu tiên tải gói tương ứng. Nếu ID đã thay đổi, mở trang tìm kiếm kèm thông báo. Nghiệm thu bằng cách gửi liên kết từ desktop sang điện thoại đang dùng ngôn ngữ khác, mở đúng cấu trúc, đúng mảnh và đúng góc. Dùng lại cơ chế đọc/ghi an toàn khi trình duyệt chặn lưu trữ. [Hai kiểu lựa chọn](../app/page.tsx#L252) · [Lưu trữ hiện tại](../app/localization.ts#L421)

**Thử mặt cắt khi có nhu cầu học cấu trúc bên trong.** Dành riêng 2–3 ngày cho bản thử trên một cơ quan. Đồng bộ mặt phẳng cắt với thao tác chọn để tia chọn bỏ qua phần đã khuất, kiểm tra bề mặt hở của mesh và độ mượt trên điện thoại. Chỉ đưa vào lịch phát triển chính sau khi người học nhận ra đúng cấu trúc cần tìm và hình cắt đạt yêu cầu hiển thị. Ước lượng này tách riêng khỏi hạng mục lưu/chia sẻ. [Dữ liệu hình học và nguồn](../public/ATTRIBUTION.md)

## 6. Kiểm tra trước mỗi lần phát hành

| Phần thay đổi | Kiểm tra cần chạy khi triển khai |
| --- | --- |
| Tải, bộ chọn, camera | `node scripts/validate-atlas.mjs` và `node scripts/validate-interactions.mjs`. Bổ sung kiểm tra trình duyệt cho tải chậm, lỗi một gói, chạm trúng mảnh, kéo/chụm và cô lập qua từng hướng. Lưu số đo cùng phiên bản trình duyệt và ảnh của hai tư thế điện thoại. |
| Tìm kiếm, ngôn ngữ, dữ liệu bằng chứng | `npm run test:localization`, `npm run test:terminology`, `npm run test:m04b2i`. Khi thay đổi cách đóng gói catalog, đối chiếu thêm bằng `npm run test:m04b2i:final-qa` trên bản làm việc sạch. Một số bài kiểm tra hiện đọc trực tiếp mã của trang. Khi tách component, chuyển xác nhận liên quan sang hành vi hiển thị tương đương. |
| Bản phát hành | `npm run check`, `npm run build`, sau đó chạy lại hành trình tải → tìm → cô lập → đổi góc → quay về trên **bản build tĩnh** bằng cả EN và VI. So sánh từng chỉ số với số gốc trên cùng cấu hình. [Các lệnh của dự án](../package.json) |

Nếu sau P0 mảnh đầu vẫn mất hơn 8 giây ở P75, dùng bản ghi tải trang để chọn việc tiếp theo. Khi phần lớn thời gian nằm trước yêu cầu manifest, ưu tiên tách catalog khỏi JS khởi động. Khi thời gian tập trung ở yêu cầu hình học đầu tiên, thử đóng một gói đầu nhỏ chứa các mảnh dễ nhận diện rồi đo lại. Khi đổi cách đóng gói, đối chiếu đủ 2.234 ID mảnh, 3.432 danh sách thành viên và thông tin ghi công của bộ dữ liệu. [Bộ đóng gói](../scripts/optimize-anatomy.mjs) · [Ghi công BodyParts3D](../public/ATTRIBUTION.md)
