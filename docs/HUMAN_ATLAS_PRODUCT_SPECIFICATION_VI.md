# Human Atlas — Đặc tả sản phẩm toàn diện

> **Phạm vi khảo sát:** tài liệu này mô tả repository và ứng dụng production tại https://human-atlas-blue.vercel.app theo trạng thái quan sát ngày 06-12-2026. Repository đang ở commit `dc354035a2ab13dca5d7169704469f19e2ba0df6`, trùng mã commit production gần nhất do yêu cầu cung cấp; tuy vậy production không công khai SHA để đối chiếu độc lập. Manifest cục bộ và production khớp nhau về phiên bản, số lượng và cấu trúc dữ liệu. Những hành vi giao diện được ghi là quan sát trực tiếp; chi tiết nội bộ được đối chiếu với mã nguồn. Các bài kiểm tra có trong repository không được chạy lại trong cuộc khảo sát này.

Human Atlas là một ứng dụng web xem và tra cứu mô hình giải phẫu nam trưởng thành dạng 3D. Ứng dụng chạy trong trình duyệt, tải manifest cùng các khối hình học tĩnh, rồi cho người học tìm cấu trúc, chọn từng mesh hoặc khái niệm, bật/tắt hệ cơ quan, đổi góc nhìn và lưu hoặc chia sẻ trạng thái học tập. Đây là công cụ giáo dục và khám phá dữ liệu; không phải hệ thống chẩn đoán, hướng dẫn điều trị hay lập kế hoạch phẫu thuật.

## 1. Tổng quan sản phẩm

### Human Atlas là gì?

Human Atlas là trình xem giải phẫu tương tác dựa trên một atlas 3D nam trưởng thành. Mô hình gồm các mesh giải phẫu có thể hiện đồng thời, lọc theo 15 hệ, tìm bằng thuật ngữ tiếng Anh hoặc tiếng Việt, chọn từ điển khái niệm hoặc từng phần hình học, và quan sát ở các hướng tiêu chuẩn. Người dùng có thể phóng to, xoay mô hình, tách mô hình, cô lập cấu trúc, ẩn phần đang cản tầm nhìn, lưu cấu trúc trên thiết bị và tạo liên kết để mở lại một phần trạng thái.

Sản phẩm giảm ma sát của việc tra cứu giải phẫu bằng hình ảnh tĩnh hoặc danh sách thuật ngữ: người dùng có thể định vị một tên trong cơ thể 3D, thay đổi mức chi tiết và xem thành viên hình học của một khái niệm ngay trên cùng màn hình. Đây là giá trị quan sát được từ chức năng hiện có; tài liệu không khẳng định hiệu quả học tập đã được đo lường.

### Người dùng và mục đích phù hợp

- **Sinh viên và người tự học:** tìm tên, định vị cấu trúc, xem các mesh tạo nên một khái niệm và đối chiếu cách gọi Anh–Việt.
- **Giảng viên:** dùng mô hình như phương tiện minh họa trực quan; hiện không có bộ công cụ soạn bài, lớp học hay đánh giá.
- **Người khám phá giải phẫu:** bật/tắt hệ, xoay mô hình, xem cấu trúc từ nhiều phía và lưu các mục muốn quay lại.
- **Nhà phát triển hoặc tác nhân tương thích WebMCP:** có thể gọi hai công cụ tra cứu/chọn cấu trúc nếu trình duyệt cung cấp API `document.modelContext`.

Không nên dùng Human Atlas để diễn giải triệu chứng, quyết định chăm sóc sức khỏe, xác định biến thể cá nhân, hay thay thế tài liệu và giảng dạy chuyên môn.

### Nền tảng, truy cập và mô hình hoạt động

Ứng dụng là website tĩnh triển khai trên Vercel, viết bằng React/TypeScript và dùng Three.js/WebGL. Quan sát trực tiếp xác nhận giao diện desktop rộng, bố cục điện thoại dọc và các điều khiển cảm ứng. Repository không có ma trận cam kết hỗ trợ phiên bản trình duyệt; do đó ứng dụng cần trình duyệt hỗ trợ WebGL và các API web mà mã sử dụng, nhưng chưa có bằng chứng kiểm thử tương thích trên mọi trình duyệt, thiết bị hoặc chế độ landscape.

Người dùng truy cập URL, không cần cài ứng dụng, tạo tài khoản, đăng nhập hay trả phí theo cấu hình hiện tại. Mô hình hình học, dữ liệu thuật ngữ và mã giao diện được phân phối dưới dạng tài nguyên web. Không tìm thấy dịch vụ backend hoặc API ứng dụng riêng cho đăng nhập, đồng bộ cloud hay dữ liệu người dùng. Mục đã lưu và lựa chọn ngôn ngữ được lưu trong localStorage của trình duyệt; đây là lưu cục bộ trên thiết bị, không phải tài khoản đồng bộ.

Khi mở trang, người dùng thấy viewer 3D, bảng hệ cơ quan, tìm kiếm, các điều khiển camera và nút đổi ngôn ngữ. Hình học tải theo từng chunk, nên có thể tương tác khi một phần dữ liệu đã sẵn sàng; trạng thái trên production không phải lời hứa về thời gian tải cụ thể.

### Giá trị và cách tiếp cận hiện tại

Điểm nổi bật là một mô hình toàn thân được chia thành các phần hình học chọn được, với thao tác học tập tích hợp ngay trong viewer: lọc theo hệ, tìm bằng hai ngôn ngữ, xem quan hệ concept–part, cô lập, tách, ẩn, lưu và chia sẻ một trạng thái giới hạn. Sản phẩm ưu tiên khám phá trực quan và danh mục thuật ngữ; nó không mô phỏng giải phẫu động, không cá nhân hóa mô hình cho người dùng và không cung cấp nội dung lâm sàng.

**Bằng chứng chính:** `README.md`, `package.json`, `vite.config.ts`, `vercel.json`, `app/page.tsx`, `app/scene.tsx`, `app/localization.ts`, `app/saved-anatomy.ts`; giao diện production tại URL nêu trên.

## 2. Dữ liệu giải phẫu

### Thống kê đã xác minh

Manifest `public/models/atlas.json` tại repository và production khai báo **BodyParts3D 4.0**, model có giới tính dữ liệu là nam, 2.234 phần hình học, 3.432 khái niệm, 15 hệ cơ quan và **2.288.268 tam giác sau giản lược**. Manifest ghi **6.681.030 tam giác nguồn** trước bước giản lược. Chênh lệch tương ứng giảm khoảng 65,75% số tam giác; đây là phép tính từ hai số manifest, không phải phép đo tốc độ hay chất lượng hình ảnh.

| Hệ trong dữ liệu | Tên tiếng Việt trong giao diện | Số part | Ví dụ cấu trúc (tên nguồn) | Cách khám phá |
|---|---|---:|---|---|
| Arterial | Động mạch | 639 | Abdominal aorta; trunk of anterior interventricular branch of left coronary artery | Bật/tắt hệ, tìm tên hoặc chọn part trên mô hình |
| Cardiac | Tim | 23 | Anterior leaflet of mitral valve; posterior leaflet of mitral valve | Bật hệ Tim, tìm concept Heart hoặc duyệt thành viên |
| Connective | Mô liên kết | 40 | Check ligaments of lateral rectus | Bật hệ hoặc tìm cấu trúc |
| Digestive | Hệ tiêu hóa | 97 | Stomach; Appendix; Caudate lobe of liver | Preset Organs hoặc bật hệ Tiêu hóa |
| Endocrine | Hệ nội tiết | 4 | Pituitary gland; left/right adrenal gland | Bật hệ hoặc tìm tên |
| Integumentary | Bề mặt cơ thể | 5 | Skin; Eyebrow; Lip | Bật hệ; mặc định ban đầu các part của hệ này đang ẩn |
| Lymphatic | Hệ bạch huyết | 3 | Spleen; left/right lobes of thymus | Bật hệ hoặc tìm tên |
| Muscular | Hệ cơ | 402 | Các phần của deltoid | Tắt/bật để xem quan hệ với cấu trúc bên dưới |
| Nervous | Hệ thần kinh | 139 | Central canal of spinal cord; các cấu trúc forebrain | Bật hệ, tìm tên hoặc dùng preset |
| Reproductive | Hệ sinh sản | 12 | Corpus cavernosum; corpus spongiosum; glans penis | Preset Organs hoặc bật hệ riêng |
| Respiratory | Hệ hô hấp | 119 | Bronchial trees; trachea | Preset Organs, tìm Trachea hoặc chọn part |
| Sensory | Cơ quan cảm giác | 45 | Các khoang eyeball; retina | Bật hệ riêng; không nằm trong preset Organs |
| Skeletal | Hệ xương | 296 | Atlas; Axis; body of sternum | Preset Skeleton hoặc tắt hệ để xem cấu trúc bên trong |
| Urinary | Hệ tiết niệu | 6 | Left/right kidney; ureters | Preset Organs hoặc tìm từng thận |
| Venous | Tĩnh mạch | 404 | Great cardiac vein; inferior vena cava; internal jugular vein | Bật/tắt hệ, tìm tên hoặc chọn trên mô hình |

Tổng số part của 15 hàng là 2.234. Con số theo hệ đếm các part được phân loại vào từng hệ; nó không phải số concept. Ví dụ, concept Heart (FMA7088 trong dữ liệu) có 83 mesh thành viên, trong khi hệ Cardiac có 23 part: hai con số đo hai cách tổ chức khác nhau và không thể thay thế cho nhau.

### Concept, part và định danh

- **Concept** là mục giải phẫu có id, tên và danh sách elements; nó gom các phần hình học được gán vào mục đó.
- **Part** là một mesh cụ thể, có định danh mesh, tên, conceptId, system, chunk chứa dữ liệu, các offset geometry và bounds dùng cho chọn/định khung.
- Quan hệ concept–part trong manifest thể hiện thành viên hình học để duyệt và chọn. Không nên suy ra từ elements rằng app cung cấp đầy đủ cây ontology, quan hệ cha–con giải phẫu hoặc quan hệ sinh lý.
- ID dạng FMA là định danh khái niệm trong tập dữ liệu. Một số giao diện có thể hiển thị ID tham chiếu, nhưng chính sách dữ liệu hiện tại không xác nhận một mapping độc lập, đã phát hành tới ontology ngoài atlas. Không nên coi việc có chuỗi FMA là bằng chứng rằng toàn bộ khái niệm đã được đối chiếu hoặc phê chuẩn độc lập với nguồn dữ liệu.

### Phạm vi mô hình, nguồn và tổ chức hình học

Chỉ có **một model** trong atlas production hiện tại: tham chiếu nam trưởng thành. Không thấy selector cho model nữ, trẻ em, độ tuổi khác, biến thể giải phẫu hoặc dữ liệu cá nhân. Tệp ghi công nhắc model nữ lịch sử nhưng nêu rõ không có trong model đang phát hành. Dữ liệu này không bao phủ toàn bộ biến thể giải phẫu hoặc mọi cấu trúc có thể có.

Hình học bắt nguồn từ BodyParts3D 4.0 của DBCLS, từ bộ `isa_BP3D_4.0_obj_99.zip`; `public/ATTRIBUTION.md` mô tả việc điều chỉnh trục/đơn vị, giản lược mesh, lượng tử hóa normal, đóng gói binary và gán nhóm/màu để xem. Mô hình nguồn dựa trên MRI TARO cùng minh họa giải phẫu. Đây là geometry đã xử lý cho web, không phải dữ liệu gốc nguyên trạng.

Atlas manifest lập chỉ mục 15 chunk nén `.bin.gz`. Tổng dung lượng nén khai báo theo chunk là **32.956.129 byte** (xấp xỉ 32,96 MB thập phân); tổng byte giải nén khai báo là **59.546.744 byte**. Có **69 nhóm batch (chunk × system)** để dựng geometry. Manifest bản thân có kích thước 1.335.285 byte và kích thước gzip được ghi nhận là 221.192 byte. Các con số dung lượng là kích thước tệp, không trực tiếp dự đoán thời gian tải trên mạng.

### Giấy phép và ghi công

`public/ATTRIBUTION.md` yêu cầu ghi công dữ liệu BodyParts3D theo **CC BY 4.0**, ghi nguồn DBCLS Japan và công bố các chuyển đổi liên quan; mã ứng dụng được ghi giấy phép MIT. Khi tái sử dụng hình học hoặc dữ liệu, cần tuân thủ nội dung attribution đi kèm và điều kiện của nguồn tương ứng. Hai giấy phép này áp dụng cho tài sản khác nhau, không nên gộp thành một giấy phép chung cho toàn bộ nội dung.

**Bằng chứng chính:** `public/models/atlas.json`, `public/ATTRIBUTION.md`, `app/anatomy.ts`, `README.md`.

## 3. Danh mục toàn bộ chức năng

Phần này mô tả hành vi trong giao diện hiện tại và giới hạn đã quan sát. Tên tiếng Việt trong giao diện được giữ theo bản production tại thời điểm khảo sát.

### 3.1. Trình xem giải phẫu 3D

Viewer hiển thị mô hình toàn thân bằng WebGL. Người dùng có thể dùng chuột để kéo xoay quỹ đạo camera (orbit), lăn bánh xe để zoom, và kéo theo chế độ pan khi camera đang ở trạng thái tách cao. Trên cảm ứng, chạm một part để chọn, kéo một ngón để xoay camera và pinch để zoom. Dữ liệu part được dựng thành geometry theo batch hệ/chunk, còn các mesh pick riêng cho phép chọn anatomy cụ thể.

Khi chọn part hoặc concept, cấu trúc được tô sáng và có thể được đưa vào khung hình bằng lệnh focus. Nút reset đưa camera về khung mặc định; nút auto rotate bật/tắt tự xoay. Có chỉ báo định hướng giúp hiểu trái/phải theo giải phẫu. Trong trạng thái mặc định, bên trái cơ thể mô hình hiện ở phía phải màn hình người xem; vì vậy “trái giải phẫu” không nhất thiết là trái theo vị trí màn hình.

Ở chế độ exploded, các part được bố trí tách khỏi vị trí ban đầu; việc chọn dùng vùng chiếu/bounds để tiếp tục chọn anatomy. Các thao tác camera thay đổi theo ngưỡng tách: khi trên 80%, chỉ còn hướng anterior, camera orbit chuyển sang pan; auto rotate bị vô hiệu từ mức tách 40%. Một số preset góc nhìn khác bị khóa ở trạng thái tách cao.

### 3.2. Hệ thống cơ quan

Bảng hệ cơ quan cho phép bật/tắt từng trong 15 nhóm, ẩn toàn bộ, chọn nhanh preset **All**, **Skeleton**, **Organs**, và xem số part đang hiển thị. Preset Organs bật cardiac, respiratory, digestive, urinary, endocrine và reproductive; nó không bật sensory. Preset Skeleton tập trung hệ xương. Ban đầu 2.229/2.234 part được bật vì 5 part của hệ Bề mặt cơ thể bị ẩn theo `DEFAULT_VISIBLE`; chọn All đưa tất cả 2.234 part vào trạng thái hiển thị.

Bộ lọc hệ tác động tới visibility chứ không xóa dữ liệu hoặc thay đổi danh sách concept. Part đang chọn có thể trở thành không nhìn thấy khi tắt hệ tương ứng; việc hiển thị một hệ và trạng thái isolate/hide riêng là các lớp trạng thái riêng trong app. Các trạng thái này cần được cân nhắc khi người dùng không thấy part sau khi chọn.

### 3.3. Tìm kiếm giải phẫu

Ô tìm kiếm hỗ trợ tên tiếng Anh, thuật ngữ tiếng Việt có dấu hoặc không dấu, và ID khái niệm. Chỉ mục được tạo một lần từ catalog rồi tìm trên các thuật ngữ chuẩn hóa. Chuỗi được đưa về dạng bỏ dấu Unicode và ánh xạ đ/Đ, nên ví dụ truy vấn `than trai` trả về **thận trái / left kidney**. Tìm `heart` khi giao diện tiếng Việt vẫn trả **tim / heart**. Các ví dụ này đã được quan sát trên production.

Mã xếp hạng ưu tiên: ID khớp chính xác, tên chính xác giữ dấu, tên chính xác sau chuẩn hóa dấu, tiền tố, rồi chuỗi con; ties được sắp theo concept ID. UI hiển thị tối đa 80 kết quả. Các gợi ý đầu tiên gồm heart, brain, liver, stomach, spleen, pancreas, urinary bladder và trachea. Chọn một kết quả mở chi tiết và định vị concept trong viewer.

Alias, Latin và thuật ngữ nguồn không tự động được coi là từ đồng nghĩa có thẩm quyền: chúng chỉ được thêm vào search terms nếu claim tương ứng được policy/release cho phép. Tuy vậy tên bản dịch nghiên cứu hiện có vẫn được dùng cho tìm kiếm và hiển thị, với nhãn trạng thái. Điều này giải thích vì sao tìm được một thuật ngữ không đồng nghĩa thuật ngữ đó đã được phát hành chính thức.

### 3.4. Thông tin chi tiết cấu trúc

Panel chi tiết có thể trình bày tên Anh–Việt, ID, số part được chọn, loại đối tượng (concept hoặc part), danh sách thành viên và thông tin thuật ngữ/nguồn khi có. Một số concept phổ biến có đoạn giới thiệu ngắn; cấu trúc còn lại thường dùng mô tả hệ hoặc thông tin tên/ID. Các đoạn này không tạo thành bộ mô tả y khoa có hệ thống, không cung cấp hướng dẫn lâm sàng, và không phải mọi câu đều có trích dẫn gắn ngay bên cạnh.

Panel hiển thị trạng thái thuật ngữ như “Bản dịch tạm” hoặc “Đã xác minh nguồn” theo catalog. Khi người dùng mở phần chi tiết nguồn, ứng dụng tải catalog bằng dynamic import. Trên production, mở chi tiết nguồn của Trachea đã gọi `/data/terminology/research/m04b2i/localization-catalog.json` và nhận **404**. Tóm tắt nguồn vẫn hiện “Đại học Y Hà Nội (2022)” và “Đã xác minh nguồn”, nhưng phần mở rộng báo chưa có thông tin chi tiết. Vì vậy không thể mặc định rằng citation/evidence mở rộng khả dụng cho mọi mục.

### 3.5. Duyệt thành phần giải phẫu

Một concept có thể đại diện cho nhiều mesh. Ví dụ Heart có 83 part thành viên; panel cho thấy danh sách một phần và nút “Xem thêm 33”, tức danh sách ban đầu hiển thị 50 phần rồi mở rộng phần còn lại. Bộ lọc thành viên giúp thu hẹp danh sách; chọn part mở detail cấp part và làm nổi bật một mesh. Liên kết quay về concept cha giữ ngữ cảnh duyệt.

Các thành phần lưu trong React state gồm query/bộ lọc, độ dài danh sách đã mở rộng và vị trí cuộn được khôi phục khi đi từ concept tới part rồi quay lại. Đây là khôi phục trong phiên duyệt, không phải dữ liệu chia sẻ qua link. Có thể dùng danh sách để xem cấu trúc nào đang được gom vào một khái niệm, nhưng membership không chứng minh quan hệ giải phẫu phân cấp ngoài những gì catalog mã hóa.

### 3.6. Các góc nhìn giải phẫu

Có năm hướng camera: Three-quarter, Anterior, Posterior, Left lateral và Right lateral. Chọn preset sẽ đổi camera theo hướng đó. Chỉ báo orientation cho biết hướng và quy ước trái/phải giải phẫu. “Left lateral” là nhìn từ bên trái giải phẫu của model; nó không có nghĩa camera đặt bên trái màn hình. Khi exploded vượt ngưỡng cao, các preset khác bị khóa để phù hợp với layout tách.

### 3.7. Cô lập cấu trúc

Lệnh isolate trên concept hoặc part làm mờ/ẩn phần anatomy xung quanh để tập trung vào đối tượng và định khung camera quanh bounds của nó. Nút đổi thành hành động hiện lại cấu trúc xung quanh. Viewer lưu trạng thái camera trước isolate và khôi phục khi thoát isolate. Có thể isolate Heart và chuyển giữa concept/part để xem riêng đối tượng hoặc một mesh thành viên.

Isolate không đồng nghĩa tắt hệ cơ quan: nó là chế độ tập trung tạm thời. Bộ lọc hệ, trạng thái hide riêng và isolate có thể tương tác; nếu cấu trúc vốn đang ẩn bởi một trạng thái khác, lệnh hiện anatomy xung quanh không nhất thiết làm mọi phần trở lại trạng thái ban đầu. Dữ liệu và danh sách lưu không bị isolate sửa đổi.

### 3.8. Tách mô hình giải phẫu

Thanh exploded chạy từ 0 đến 100 theo bước 1. Ở 0, mô hình ở trạng thái lắp ráp. Kéo slider tách các part dần; 100 tạo bố cục phân tách dạng lưới/inventory, giúp nhận diện và chọn các phần riêng lẻ. Caption trong UI đổi theo trạng thái. Chọn vẫn hoạt động trong exploded nhờ vùng pick chiếu theo bố cục mới.

Ở trạng thái tách cao, camera đổi từ orbit sang pan để điều hướng mặt phẳng inventory và chỉ còn góc anterior. Reset đưa slider về trạng thái lắp ráp theo điều khiển reset của ứng dụng. Exploded là bố trí phục vụ khám phá, không phải mô phỏng lực, trình tự phẫu tích hay vị trí không gian giải phẫu chính xác ở mức tách 100%.

### 3.9. Ẩn riêng cấu trúc và hoàn tác

Từ detail của part, người dùng có thể ẩn part đó; thao tác ghi nhận vào lịch sử undo và cho phép khôi phục theo thứ tự. Sau khi ẩn, context concept và lựa chọn còn lại được bảo toàn, UI hiện “Hoàn tác ẩn”. Lệnh này áp dụng cho part đã chọn, không phải công tắc bật/tắt cả hệ. Muốn ẩn nhiều part, lặp lại trên từng part; không thấy lệnh bulk-hide nhiều lựa chọn riêng.

Ẩn riêng part tách biệt với tắt hệ: tắt hệ đổi visibility cho cả nhóm, còn hide lưu ngoại lệ part cụ thể. Các mesh khác phía dưới có thể tiếp tục chọn khi part trước mặt bị ẩn. Trạng thái hide tương thích với exploded layout vì visibility được điều khiển riêng khỏi vị trí. Undo khôi phục lần ẩn gần nhất; đây không phải lịch sử chỉnh sửa bền vững sau tải lại.

### 3.10. Lưu cấu trúc giải phẫu

Người dùng có thể lưu concept hoặc part vào panel Saved anatomy, mở lại mục đã lưu để chọn trong viewer và xóa mục khỏi danh sách. Dữ liệu được ghi vào localStorage với khóa `human-atlas.saved-structures`, định danh gồm concept ID và tùy chọn part ID; khi đọc, app kiểm tra ID tồn tại trong atlas và loại phần tử trùng. Việc lưu gắn với ID anatomy, không gắn với ngôn ngữ hiển thị; đổi ngôn ngữ không tạo bản lưu khác.

Dữ liệu chỉ tồn tại trên trình duyệt/thiết bị đó và có thể mất nếu người dùng xóa site data hoặc trình duyệt chặn/giới hạn storage. Không có đồng bộ giữa thiết bị hay tài khoản. Một lần thử production ở kích thước 1440×900 cho thấy nút xóa ngay trong panel Saved bị camera rail chặn pointer; xóa qua detail hoạt động. Đây là vấn đề bố cục ở trạng thái/kích thước đã thử, không phải bằng chứng mọi màn hình đều gặp lỗi.

### 3.11. Chia sẻ góc nhìn

Lệnh chia sẻ tạo URL hash mang version flag `ha=1`, concept ID, tùy chọn part ID, một trong năm camera preset và cờ isolate. App sao chép liên kết vào clipboard và hiển thị xác nhận khi thành công. Khi mở, app kiểm tra tham số và định danh, chọn concept/part hợp lệ, phục hồi camera preset và isolate theo thông tin trong URL. Kiểm tra dữ liệu không hợp lệ tránh chọn tùy ý một ID không có trong atlas.

Liên kết có thể mở trên thiết bị khác nếu truy cập website, nhưng chỉ khôi phục trạng thái được mã hóa trong link; ngôn ngữ của người nhận theo lựa chọn/persistence của trình duyệt nhận. URL không mã hóa language, hệ đang bật, slider exploded, các mục đã lưu, phần hide riêng, bộ lọc/danh sách, cuộn panel hay góc camera tự do. Nếu camera không thuộc preset được hỗ trợ, app trở về Three-quarter. Vì vậy “chia sẻ góc nhìn” là chia sẻ một trạng thái chọn/khung giới hạn, không phải snapshot toàn phiên.

### 3.12. Giao diện song ngữ

Có giao diện tiếng Anh và tiếng Việt, với nút chuyển ngôn ngữ. Chuyển ngôn ngữ trong khi Heart đang mở giữ concept được chọn và dịch các nhãn giao diện/thuật ngữ có trong catalog; tên tiếng Anh có thể vẫn xuất hiện cạnh bản dịch. App lưu lựa chọn trong localStorage `human-atlas.language` và xử lý trường hợp truy cập storage lỗi.

Nhãn trạng thái quan trọng được thể hiện trong UI, ví dụ “Bản dịch tạm”. Các tên tiếng Việt được lập chỉ mục để tìm kiếm dù giao diện đang ở tiếng Anh, và truy vấn tiếng Anh vẫn hoạt động ở giao diện tiếng Việt. Đây là khả năng tìm kiếm xuyên ngôn ngữ, không phải xác nhận rằng mọi mục đã có bản dịch chất lượng đồng đều.

### 3.13. Trải nghiệm điện thoại

Ở màn hình dọc 390×844, header xếp gọn, các hành động dùng biểu tượng, camera được gom vào menu riêng và hệ cơ quan mở qua dock dưới. Search, Saved và bảng hệ hiển thị như panel/drawer thay vì chiếm bố cục desktop. Các vùng chạm quan sát được có kích thước khoảng 44 px trở lên. Menu camera trên điện thoại gom các hướng nhìn và hành động viewer.

Mã xử lý touch cho tap chọn, kéo xoay và pinch zoom; khi exploded cao, tương tác chuyển sang pan. Giao diện landscape chưa được xác nhận riêng. Ở viewport 1042×654, chỉ báo định hướng chồng lên vùng nút đổi ngôn ngữ và chặn pointer; nhấn đổi Anh/Việt không thành công trong lần thử. Ở 1440×900 và 390×844, đổi ngôn ngữ dùng được. Đây là giới hạn bố cục đã tái hiện, không phải ma trận mọi breakpoint.

### 3.14. Tải mô hình và xử lý lỗi

Geometry được tải progressive theo 15 chunk. Tối đa ba worker tải/giải mã song song; chunk cần cho lựa chọn được ưu tiên trong danh sách đang chờ. Trạng thái tiến trình dựa trên số chunk đã tải trên tổng chunk, không phải tỷ lệ byte chính xác. Detail có thể báo số part đã tải trong phạm vi đang chọn.

Mỗi chunk có thể retry độc lập, với giới hạn tối đa ba lần thử tổng cộng theo `MAX_CHUNK_ATTEMPTS`; các chunk khác không cần tải lại chỉ vì một chunk lỗi. Decoder xử lý response đã giải nén bởi HTTP và có thể dùng `DecompressionStream('gzip')`; nếu API này không có thì thử URL chunk raw theo fallback. Kích thước byte giải mã được đối chiếu với metadata. Trên production trong phiên khảo sát, cả manifest và 15 chunk trả HTTP 200.

Nếu WebGL renderer không khởi tạo được, app trình bày lỗi; nếu WebGL context bị mất, app hiển thị thông báo và lựa chọn tải lại. Không có benchmark thiết bị thật, số FPS hay thời gian tải thực đo trong nhiệm vụ này. Việc tất cả chunk trả 200 trong một lượt không chứng minh tỷ lệ thành công dưới mạng yếu.

### 3.15. WebMCP và tích hợp AI

Mã `app/agent-tools.ts` khai báo hai tool:

| Tool | Input | Hành vi và output |
|---|---|---|
| `find_anatomy` | `{ query: string }` | Tìm thuật ngữ, trả tối đa 30 kết quả dạng `{ id, name, pieces }` |
| `inspect_anatomical_structure` | `{ id: string }` | Kiểm tra ID atlas; chọn cấu trúc/mở detail và trả `{ id, name, selectedPieces }`; ID không hợp lệ phát sinh lỗi |

App đăng ký tool qua `document.modelContext.registerTool` nếu API có sẵn. Khi không có API, hàm đăng ký không làm gì; trong phiên browser khảo sát `document.modelContext` không tồn tại. Vì thế đã xác minh triển khai trong source, nhưng chưa xác minh một host WebMCP thật có thể gọi tool end-to-end. Tác nhân tương thích có thể tìm và mở một cấu trúc; không có tool để ẩn, cô lập, đổi hệ, chỉnh camera, lưu, chia sẻ hay hỏi đáp tự do. Human Atlas không có trợ lý AI tích hợp sẵn.

### 3.16. Các chức năng khác và khả năng tiếp cận

- Panel About giải thích model nam trưởng thành, số part/concept, giản lược geometry, giới hạn phạm vi, mục đích giáo dục và liên kết ghi công/tải nguồn.
- Có nút phóng to/thu nhỏ, reset camera, focus đối tượng, bật/tắt tự xoay, đổi camera, mở/đóng panel tìm kiếm/hệ/saved và trạng thái chọn.
- Phím `/` mở tìm kiếm; Escape đóng menu camera. Khi đóng panel con, focus được trả về phần tử mở panel. Các nút có nhãn trợ năng; `prefers-reduced-motion` tắt damping của OrbitControls.
- Lỗi thiếu WebGL và lỗi context loss có thông điệp trong UI. Không thấy thông báo chung cho mọi lỗi tải thuật ngữ; lỗi catalog evidence 404 được phát hiện trong network/console và phần chi tiết hiển thị trạng thái thiếu nguồn.
- Không tìm thấy chế độ xem lát cắt, mô phỏng chuyển động, đo đạc, quiz, chú giải do người dùng tạo, tài khoản, đồng bộ cloud hoặc chat AI trong giao diện hiện tại.

**Bằng chứng chức năng:** `app/page.tsx`, `app/scene.tsx`, `app/anatomy.ts`, `app/terminology.ts`, `app/terminology-data.ts`, `app/model-download.ts`, `app/camera-state.ts`, `app/explosion-layout.ts`, `app/saved-anatomy.ts`, `app/share-link.ts`, `app/search-normalization.ts`, `app/localization.ts`, `app/agent-tools.ts`, cùng quan sát production trên desktop và điện thoại.

## 4. Hướng dẫn sử dụng theo tình huống

Các bước dưới đây dựa trên điều khiển hiện có. Tên nhãn có thể đổi theo ngôn ngữ đang chọn.

### 4.1. Người mới bắt đầu khám phá cơ thể

1. Mở website và chờ các phần geometry đầu tiên xuất hiện.
2. Xoay mô hình bằng kéo chuột hoặc một ngón tay; zoom bằng wheel hoặc pinch.
3. Mở bảng Systems để xem tên hệ và số part.
4. Chọn preset Skeleton hoặc Organs, hoặc bật/tắt một hệ.
5. Chọn một vùng trên cơ thể để mở detail; dùng Reset camera để quay lại khung ban đầu.

### 4.2. Sinh viên tìm hiểu cấu trúc của tim

1. Gõ `heart` trong tìm kiếm; ở giao diện tiếng Việt, kết quả hiển thị `tim / heart`.
2. Chọn concept Heart. Detail cho biết ID FMA7088 và 83 part thành viên.
3. Dùng `Xem thêm 33` để mở toàn bộ danh sách; lọc danh sách nếu cần.
4. Chọn một part, quan sát highlight và dùng focus/isolate để tập trung.
5. Dùng nút quay lại tim để trở về concept, giữ ngữ cảnh duyệt.

Danh sách member là quan hệ concept–mesh được mã hóa trong atlas; không phải luận giải sinh lý hoặc cây ontology đầy đủ.

### 4.3. So sánh thận trái và thận phải

1. Tìm `than trai` hoặc `left kidney` rồi chọn kết quả.
2. Ghi nhận tên, ID và vị trí; chọn góc Anterior hoặc xoay mô hình nếu cần.
3. Tìm `than phai` hoặc `right kidney` để mở cấu trúc còn lại.
4. Dùng camera preset/reset để so sánh theo cùng hướng.

Thận trái và phải là các mục riêng. App không có chế độ side-by-side hoặc công cụ đo đối xứng; việc so sánh dựa trên chuyển đổi qua lại trong cùng viewer.

### 4.4. Khám phá riêng một hệ cơ quan

1. Mở Systems.
2. Chọn Skeleton hoặc Organs, hoặc tắt các hệ không cần.
3. Xem visible-part count để biết số part đang hiển thị.
4. Bật lại các hệ cần thiết hoặc chọn All để khôi phục toàn bộ hệ, kể cả 5 part bề mặt đang ẩn ban đầu.

### 4.5. Quan sát cấu trúc nằm dưới cơ hoặc xương

1. Chọn cấu trúc che khuất nếu có thể chọn, mở detail của part.
2. Dùng lệnh hide và lặp lại với các part cản tầm nhìn.
3. Chọn cấu trúc bên dưới; dùng Undo hide theo thứ tự để phục hồi các lớp.
4. Có thể thay bằng tắt toàn bộ hệ cơ hoặc hệ xương nếu mục tiêu là xem nhiều phần bên dưới cùng lúc.

Hide từng part và tắt một hệ là hai điều khiển khác nhau; undo chỉ phục hồi các lần hide theo lịch sử phiên.

### 4.6. Sử dụng chế độ tách giải phẫu

1. Kéo slider exploded từ 0 lên một mức trung gian để mở khoảng cách giữa các part.
2. Tiếp tục tới 100 để xem bố cục phân tách dạng inventory.
3. Chọn một part trong bố cục tách; detail và highlight vẫn hoạt động.
4. Ở mức trên 80, pan để di chuyển trong mặt phẳng; các góc camera khác bị khóa.
5. Đưa slider về 0 để trở lại hình thể lắp ráp.

### 4.7. Tra cứu thuật ngữ Anh–Việt

1. Tìm bằng tên tiếng Anh, chẳng hạn `heart`, hoặc tiếng Việt, chẳng hạn `tim`.
2. Thử bỏ dấu, ví dụ `than trai`.
3. Chọn kết quả để xem cả tên tiếng Anh và tên tiếng Việt khi có.
4. Để tìm tên bằng ngôn ngữ kia, không cần đổi ngôn ngữ giao diện; việc tìm kiếm xuyên ngôn ngữ vẫn được hỗ trợ.
5. Đọc nhãn trạng thái bản dịch trước khi dùng thuật ngữ như một tên đã được kiểm chứng.

### 4.8. Kiểm tra nguồn của một thuật ngữ

1. Mở một concept có nhãn nguồn, ví dụ Trachea.
2. Xem dòng tóm tắt nguồn trước.
3. Mở phần chi tiết evidence.
4. Trong lần kiểm tra production hiện tại, yêu cầu catalog chi tiết trả 404; panel báo chưa có thông tin chi tiết về nguồn. Có thể xem nguồn tóm tắt nhưng không thể dùng phần mở rộng bị lỗi làm bằng chứng citation đầy đủ.

### 4.9. Lưu cấu trúc để học lại

1. Chọn concept hoặc một part.
2. Dùng hành động Save để thêm vào danh sách.
3. Mở panel Saved và chọn mục để quay lại anatomy.
4. Xóa từ detail hoặc panel Saved; nếu nút xóa trong panel bị che ở một viewport, detail vẫn là đường xóa đã hoạt động trong lần khảo sát.
5. Mục lưu nằm trên trình duyệt hiện tại, không đồng bộ sang thiết bị khác.

### 4.10. Chia sẻ cấu trúc với người khác

1. Mở concept hoặc part và chọn camera preset muốn người nhận thấy.
2. Nếu cần, bật isolate.
3. Dùng Share link; app sao chép URL và hiển thị trạng thái thành công.
4. Người nhận mở URL để phục hồi selection, part (nếu có), camera preset và isolate.
5. Người nhận dùng ngôn ngữ riêng của trình duyệt; các trạng thái khác như exploded, bộ lọc hệ hoặc Saved không nằm trong URL.

### 4.11. Sử dụng Human Atlas trên điện thoại

1. Mở trang ở portrait; dùng các nút biểu tượng ở header.
2. Mở menu camera để chọn hướng nhìn, reset, focus hoặc auto rotate.
3. Mở dock dưới để vào Systems, Search hoặc Saved.
4. Chạm một mesh để chọn; kéo để xoay; pinch để zoom.
5. Nếu exploded đang cao, kéo để pan. Mã có hỗ trợ touch nhưng landscape chưa được kiểm chứng riêng.

### 4.12. Sử dụng WebMCP

1. Mở Human Atlas trong một browser host đã triển khai WebMCP và cung cấp `document.modelContext`.
2. Host có thể gọi `find_anatomy({ query })` để nhận tối đa 30 kết quả.
3. Gọi `inspect_anatomical_structure({ id })` để chọn cấu trúc và lấy tên/số part.
4. Nếu API WebMCP không có trong browser, các tool không được đăng ký; phiên browser khảo sát thuộc trường hợp này nên quy trình end-to-end chưa được xác nhận.

## 5. Chất lượng thuật ngữ Anh–Việt

### Nguồn và phương pháp

Repository có policy, registry nguồn, research catalog và lớp release riêng. Các tệp chính là `data/terminology/sources.json`, `data/terminology/entries.json`, `data/terminology/reviewers.json`, `data/terminology/release.json` và thư mục `data/terminology/research/m04b2i/`. Registry nguồn có 13 mục, bao gồm TA2/FIPAT, FMA/UW, BodyParts3D, HMU 2022 và các nguồn y khoa/đại học khác. Chính sách phân biệt tên trực tiếp từ nguồn, tên suy dẫn có kiểm soát, ứng viên có nguồn và bản dịch tự động.

### Coverage hiện tại

| Trạng thái trong coverage catalog | Số mục | Ý nghĩa thực tế |
|---|---:|---|
| VERIFIED | 841 | Được xếp loại verified trong catalog theo phương pháp/đối chiếu của pipeline; không có nghĩa là mọi mục đã được bác sĩ duyệt hoặc release |
| PROVISIONAL_SOURCED | 86 | Có ứng viên/nguồn nhưng còn trạng thái tạm |
| PROVISIONAL_TRANSLATED | 2.505 | Bản dịch được tạo tự động hoặc cấu thành, cần QA; gồm 30 mục ghép thành phần và 2.475 mục best-effort |
| NO_TRANSLATION | 0 | Catalog báo không có mục nào thuộc trạng thái này |
| **Tổng** | **3.432** | Bao phủ toàn bộ concept count trong catalog; coverage hiển thị 100% |

Trong 841 trạng thái VERIFIED, phương pháp thống kê gồm 395 DIRECT_SOURCE, 14 MULTI_AUTHORITY và 432 CONTROLLED_DERIVED. Trong 2.505 bản PROVISIONAL_TRANSLATED, pipeline báo 271 bản ghi bị gắn cờ kiểm tra tự động: 270 lỗi trật tự từ và 3 phát hiện trùng phần đầu thuật ngữ. Các phát hiện có thể chồng lấp, không cộng thành số bản ghi duy nhất. Coverage-summary cũng ghi 7 xung đột nguồn và 2 biến thể nguồn.

Các nhãn này mô tả trạng thái dữ liệu theo quy trình dự án; không phải xếp hạng an toàn y tế. “VERIFIED” trong catalog không đồng nghĩa thẩm định lâm sàng, đồng thuận chuyên gia cho mọi ngữ cảnh, hoặc release công khai.

### Trạng thái release và hành vi giao diện

`data/terminology/release.json` đang có `releaseStatus: UNRELEASED`, policy version M02B và `entryRevisions` rỗng. `data/terminology/entries.json` có 50 mục trong research queue; `reviewers.json` có 0 reviewer. Lớp production overlay chỉ đưa mục vào khi release được đánh dấu RELEASED. Tuy nhiên ứng dụng hiện đọc `startup-catalog.json` làm catalog tra cứu và cho phép hiển thị/tìm các bản dịch nghiên cứu, kể cả provisional, kèm nhãn trạng thái. Vì vậy số `productionSafety.searchableVietnamese: 0` phản ánh release overlay rỗng theo policy, không mô tả việc người dùng thực tế không thể tìm tiếng Việt.

Ví dụ trực tiếp: `tim / heart` hiện nhãn “Bản dịch tạm”; Trachea hiện dòng “Đã xác minh nguồn”. Cách trình bày này giữ trạng thái cạnh thuật ngữ, nhưng chi tiết citation đầy đủ của Trachea đang không tải được do URL JSON trả 404. Tìm kiếm bản dịch provisional được phép trong giao diện không biến chúng thành thuật ngữ đã phát hành.

### Evidence, alias và kiểm định

Tên tiếng Anh, tên tiếng Việt cùng ID là lõi search terms. Alias, tên Latin, variant và claims từ nguồn chỉ được thêm khi dữ liệu/policy cho phép; quy tắc conflict không tùy tiện trộn hai tên nguồn. Source policy và data schema quy định cách lưu nguồn, status và claim. Nhiều thông tin evidence được tải trễ để giảm payload khởi động, nhưng tệp evidence đầy đủ 9.275.017 byte (gzip 332.603 byte) không khả dụng trên URL production đã thử; startup catalog là 1.038.164 byte (gzip 61.637 byte).

Báo cáo queue QA tại checkpoint `fe16a8c` ghi 616 bản provisional translation đã được rà soát và 1.889 còn lại; báo cáo translation QA không ghi nhận thay đổi sang trạng thái verified và release vẫn UNRELEASED. Checkpoint đó cũ hơn lần tích hợp sau; không có manifest QA mới hơn chứng minh trạng thái từng mục đã được cập nhật toàn diện kể từ đó. Nên xem đây là ảnh chụp tiến độ lịch sử, không phải con số QA hiện thời đã xác nhận.

**Bằng chứng chính:** `coverage-summary.json`, `startup-catalog.json`, `localization-catalog.json`, `remaining-qa-manifest.json`, `m04b2i-qa-translation/summary.json`, `TERMINOLOGY_POLICY.md`, `SOURCE_POLICY.md`, `DATA_SCHEMA.md`, `app/terminology.ts`, quan sát production.

## 6. Kiến trúc và công nghệ

### Các thành phần

Frontend dùng React 19 và TypeScript 5.9; Vite 8 đóng gói ứng dụng trong thư mục `web`, lấy asset từ `public` và build ra `dist`. Three.js 0.159 dựng viewer bằng `WebGLRenderer`, perspective camera, OrbitControls, hemisphere light và directional lights. Deployment được cấu hình như ứng dụng Vite static trên Vercel.

Manifest JSON mô tả model, concept, part, chunk, system, bounds và offset geometry. Client tải chunk, giải mã dữ liệu binary thành typed arrays, gom geometry theo chunk × system, rồi đưa buffer/material lên GPU. Material shader đọc hai GPU data texture để điều khiển vị trí/visibility và highlight. Picking dùng mesh riêng theo part. Chỉ mục search được tạo từ catalog lúc khởi tạo; UI state quản lý ngôn ngữ, panel, selection, camera, visibility, isolate, exploded, undo và Saved.

Ứng dụng không cần backend cho các luồng chính đã khảo sát. Ngôn ngữ và Saved dùng localStorage; share link dùng URL hash. Catalog khởi động được tải tĩnh, còn chi tiết evidence dùng dynamic import. WebMCP là tích hợp tùy chọn dựa trên API trình duyệt/host, không phải một dịch vụ AI phía máy chủ.

### Sơ đồ 1 — Kiến trúc tổng thể

~~~mermaid
flowchart LR
  U[Người dùng] --> B[Trình duyệt]
  B --> UI[React và TypeScript]
  UI --> V[Three.js Viewer]
  V --> GPU[WebGL và GPU]
  UI --> S[Search index và thuật ngữ]
  UI --> STATE[Trạng thái phiên]
  B --> STATIC[Vercel static assets]
  STATIC --> MAN[atlas.json]
  STATIC --> GEO[15 geometry chunks]
  STATIC --> CAT[startup terminology catalog]
  STATIC --> EVI[Lazy evidence catalog]
  STATE --> LS[localStorage: language và Saved]
  STATE --> HASH[URL hash share state]
  B -. nếu host hỗ trợ .-> WM[document.modelContext]
  WM --> TOOL[find và inspect tools]
~~~

### Sơ đồ 2 — Khởi động và tải geometry

~~~mermaid
flowchart TD
  A[Mở ứng dụng] --> M[Tải atlas.json]
  M --> P[Đọc concept, part, bounds và chunk map]
  P --> Q[Tạo hàng đợi 15 chunk]
  Q --> W[Ba worker tải song song]
  SEL[Người dùng chọn cấu trúc] --> PRI[Ưu tiên chunk đang chờ có part được chọn]
  PRI --> Q
  W --> D[Giải mã gzip hoặc fallback raw]
  D --> V{Kích thước đúng metadata?}
  V -- Có --> G[Nhóm geometry theo chunk và system]
  G --> B[69 batch geometry]
  B --> R[Three.js buffers và GPU textures]
  R --> PICK[Part picker và highlight]
  V -- Không hoặc lỗi --> RET[Retry chunk riêng, tối đa 3 lần thử]
  RET --> W
~~~

### Sơ đồ 3 — Tìm kiếm và chọn anatomy

~~~mermaid
flowchart LR
  C[Startup terminology catalog] --> IDX[Tạo search index]
  Q[Query Anh, Việt, không dấu hoặc ID] --> N[Chuẩn hóa query]
  IDX --> MATCH[So khớp và xếp hạng]
  N --> MATCH
  MATCH --> RES[Tối đa 80 kết quả UI]
  RES --> CH[Người dùng chọn concept]
  CH --> PIECES[Ánh xạ concept tới member parts]
  PIECES --> LOAD[Ưu tiên tải chunk cần thiết]
  LOAD --> H[Highlight và focus trong viewer]
  CH --> DETAIL[Detail panel]
  DETAIL --> MEMBER[Chọn part hoặc duyệt member]
~~~

### Sơ đồ 4 — Thuật ngữ và evidence

~~~mermaid
flowchart TD
  SRC[Registry nguồn và research queue] --> PIPE[Coverage và QA pipeline]
  PIPE --> START[startup-catalog.json]
  REL[Release registry: hiện UNRELEASED] --> OVERLAY[Production release overlay]
  START --> LOOKUP[Tra cứu và hiển thị có nhãn status]
  OVERLAY --> CLAIMS[Claims đã release nếu có]
  LOOKUP --> SUM[Tóm tắt nguồn trong detail]
  SUM --> LAZY[Yêu cầu localization-catalog.json]
  LAZY -->|Production trả 404 trong lần khảo sát| MISSING[Evidence mở rộng không tải]
~~~

### Sơ đồ 5 — Saved và share link

~~~mermaid
flowchart LR
  USER[Concept hoặc part đang chọn] --> SAVE[Lưu anatomy]
  SAVE --> LS[localStorage theo ID atlas]
  LS --> PANEL[Panel Saved]
  PANEL --> OPEN[Mở lại cấu trúc]
  USER --> LINK[Tạo share URL hash]
  LINK --> STATE[Concept, part, view preset, isolate]
  STATE --> CLIP[Clipboard]
  CLIP --> RECIP[Người nhận mở link]
  RECIP --> PARSE[Parse và xác thực ID]
  PARSE --> RESTORE[Khôi phục selection và view]
  LANG[Ngôn ngữ người nhận] -. đọc local preference riêng .-> RESTORE
  OMIT[Systems, exploded, Saved, hidden parts, camera tự do] -. không nằm trong URL .-> STATE
~~~

### Kiểm tra và validation có sẵn

`package.json` khai báo các script check, test và validation dữ liệu/tương tác/định hạng. Báo cáo lịch sử `docs/en-vi/BILINGUAL_V1_REPORT.md` ghi các lần chạy check, validate và build trước đây; đây là chứng cứ lịch sử trong repository, không phải kết quả được chạy lại trong nhiệm vụ tài liệu này. Không có kiểm thử mới được thực hiện.

**Bằng chứng chính:** `package.json`, `vite.config.ts`, `vercel.json`, `app/scene.tsx`, `app/model-download.ts`, `app/terminology.ts`, `app/terminology-data.ts`, `app/agent-tools.ts`, `app/camera-state.ts`, `app/share-link.ts`, `app/saved-anatomy.ts`, các báo cáo trong `docs/en-vi/`.

## 7. Hiệu năng và tối ưu hóa

### Những tối ưu hóa nhìn thấy trong implementation

- Geometry được giản lược từ 6.681.030 xuống 2.288.268 tam giác, giảm khoảng 65,75% theo metadata.
- 15 chunk nén cho phép tải theo phần; tối đa ba worker chạy đồng thời và chunk cần để phục vụ selection được đưa lên trước trong hàng đợi.
- Geometry được gom theo 69 nhóm chunk × system thay vì dựng mọi part như một draw batch riêng; mesh picking vẫn có per-part identity.
- Normal được lượng tử hóa và geometry đóng gói binary; decoder kiểm tra kích thước sau giải nén.
- Search index được tạo một lần từ catalog đã tải; truy vấn xếp hạng trên terms chuẩn hóa. Không có benchmark thời gian tìm kiếm.
- Startup terminology catalog gzip 61.637 byte; evidence catalog gzip 332.603 byte và được tải trễ. Payload production cho evidence hiện có lỗi 404.
- Shader dùng GPU data textures để cập nhật trạng thái vị trí/visibility/highlight. Render loop theo RAF vẫn tồn tại nhưng chỉ render khi trạng thái đánh dấu dirty; không có số FPS đo được.
- Không tìm thấy service worker hoặc logic cache/offline riêng trong repository. Cache header do CDN/Vercel áp dụng không được xác minh trong khảo sát này.

### Số đo, lịch sử và mục tiêu

| Loại bằng chứng | Giá trị | Cách diễn giải |
|---|---:|---|
| Manifest hiện tại | 2.288.268 triangle; 6.681.030 triangle nguồn | Đã đọc trực tiếp; phép giảm khoảng 65,75% |
| Geometry chunks | 15; 32.956.129 byte gzip tổng; 59.546.744 byte raw khai báo | Kích thước dữ liệu, không phải thời gian tải |
| Batch | 69 nhóm chunk × system | Đếm từ manifest |
| Workers | 3 đồng thời | Đọc từ implementation, không phải benchmark |
| Startup terminology | 61.637 byte gzip | Kích thước catalog |
| Evidence catalog | 332.603 byte gzip | Tài nguyên lazy; URL production đã trả 404 |
| Production network | Manifest và 15 chunk trả 200 trong phiên | Một phiên truy cập, không phải reliability test |
| Roadmap mục tiêu | First pick P75 mobile ≤8s; search P95 ≤100ms; frame P95 ≤33ms phone/≤20ms desktop | Mục tiêu đề xuất trong roadmap, chưa đo trong nhiệm vụ này |

## 8. Ưu điểm của sản phẩm

Các điểm mạnh sau đây dựa trên chức năng đã thấy trong source hoặc giao diện; chúng không hàm ý so sánh với sản phẩm khác.

- **Khám phá anatomy nhiều mức:** chuyển nhanh giữa toàn thân, hệ cơ quan, concept và từng mesh; có thể isolate, hide, undo hoặc exploded để xử lý các cấu trúc che nhau.
- **Tìm song ngữ:** tìm bằng tiếng Anh, tiếng Việt, tiếng Việt bỏ dấu hoặc ID; vẫn tìm được term khác ngôn ngữ giao diện.
- **Minh bạch trạng thái thuật ngữ:** nhãn provisional/nguồn cho biết mức độ dữ liệu, và catalog tách startup lookup khỏi evidence mở rộng. Tuy vậy endpoint evidence hiện có lỗi.
- **Trải nghiệm học tập tích hợp:** list member, lựa chọn part, highlight, camera preset và saved anatomy nằm trong cùng một luồng, giảm việc chuyển giữa mô hình và danh sách riêng.
- **Dễ truy cập:** website static không yêu cầu tài khoản hay cài đặt; responsive portrait và điều khiển touch đã được quan sát; người dùng có thể lưu tại máy.
- **Tái sử dụng trạng thái:** share link mang concept/part, một camera preset và isolate; Saved giữ ID anatomy độc lập với ngôn ngữ.
- **Có tối ưu cho trình duyệt:** dữ liệu chia chunk, gzip, progressive loading, batch theo hệ và GPU texture cho trạng thái hiển thị/highlight.
- **Mở cho tích hợp:** hai WebMCP tools cung cấp đường tìm/inspect cho host tương thích; hiện chưa xác minh trên host WebMCP thực.
- **Có cơ sở kiểm soát thay đổi:** repository có manifest, policy dữ liệu, validation scripts và lịch sử cải tiến; độ tin cậy hiện tại vẫn cần xét theo trạng thái release và báo cáo QA.

## 9. Giới hạn hiện tại

### Được xác nhận

- **Chỉ một model tham chiếu:** nam trưởng thành; không có lựa chọn model khác hay dữ liệu cá nhân hóa. Dataset không bao phủ mọi cấu trúc/biến thể giải phẫu.
- **Không phải sản phẩm lâm sàng:** không có chẩn đoán, khuyến nghị điều trị, hướng dẫn phẫu thuật, measurement workflow hay xác nhận độ chính xác cho quyết định y tế.
- **Thuật ngữ chưa release:** 2.505 bản dịch tự động/cấu thành còn provisional; release registry UNRELEASED, research queue có 50 mục, reviewers registry hiện không có reviewer.
- **Evidence chi tiết hỏng trên production:** dynamic request cho localization catalog nhận 404; người dùng không thể mở phần evidence đầy đủ theo luồng hiện tại.
- **Lỗi bố cục đã tái hiện:** nút ngôn ngữ bị orientation indicator che tại viewport 1042×654; nút xóa trong Saved bị camera rail chặn trong lần thử 1440×900.
- **Lưu cục bộ:** Saved/ngôn ngữ gắn với storage trình duyệt, không có đồng bộ tài khoản; xóa site data có thể xóa mục đã lưu.
- **Chia sẻ trạng thái giới hạn:** không mang theo system visibility, exploded value, hide history, Saved list, ngôn ngữ hoặc camera tự do.
- **Không có offline mode được triển khai trong repository:** không tìm thấy service worker hoặc bộ dữ liệu offline. Cache CDN/host chưa được kiểm tra.
- **Hiệu năng thiết bị chưa đo:** không có benchmark FPS, memory, thời gian tải hoặc thử nghiệm thiết bị vật lý; roadmap targets chưa phải kết quả.
- **Tương thích browser chưa được lập ma trận:** WebGL cần thiết; kiểm thử mọi browser, thiết bị và landscape chưa có bằng chứng. document.modelContext không tồn tại trong browser đã khảo sát.
- **Không có cross-section:** tài liệu roadmap đánh dấu lát cắt giải phẫu là deferred; chức năng này không có trong giao diện hiện tại.
- **Không có trợ lý AI tích hợp:** chỉ có hai tool tùy chọn; host phải cung cấp WebMCP và hiện chưa thử end-to-end.

Những điểm trên là giới hạn đã tìm thấy hoặc phạm vi chưa xác minh. Chúng không dự đoán rằng lỗi sẽ xuất hiện trên mọi thiết bị hoặc mọi lần truy cập.

## 10. Lịch sử cải tiến sản phẩm

Các mốc dưới đây rút từ Git history và roadmap, được nhóm theo giá trị với người dùng thay vì liệt kê từng commit. Repository hiện ở `dc35403`, commit này nằm sau các mốc nêu dưới.

| Giai đoạn | Commit tham chiếu | Thay đổi chính và giá trị người dùng |
|---|---|---|
| P0 | `e156511` | Cải thiện tìm kiếm, khôi phục camera và progressive loading; người dùng tìm/định vị và bắt đầu xem trước khi toàn bộ geometry sẵn sàng. |
| P1.1 | `f23ce89` | Thu nhỏ payload thuật ngữ ban đầu và lazy-load evidence; hướng tới giảm phần dữ liệu phải tải lúc khởi động. Endpoint evidence trên production hiện 404 nên lợi ích của phần tải trễ không hoàn chỉnh ở thời điểm khảo sát. |
| P1.2 | `443bc5e` | Hoàn thiện duyệt part, lọc và danh sách concept; giúp đi từ một concept nhiều mesh tới part cụ thể. |
| P1.3 | `fe12f9c` | Bổ sung/củng cố preset camera và khả dụng trên thiết bị nhỏ; đưa các hướng xem vào workflow. |
| P1.4 | `653b2f5` | Ẩn part riêng và undo; cho phép tạm bỏ lớp che để nhìn cấu trúc bên dưới. |
| P2.1 | `abbe131` | Saved anatomy và share-view; giữ mục học tập ở local và mở lại một trạng thái chọn/camera giới hạn. |
| Ổn định phát hành | `1ce5238` | Cải thiện giữ thông tin lỗi renderer và phạm vi validation M03C; giảm tình trạng mất thông tin khi renderer lỗi. |
| Hotfix giao diện mobile | `77a5a64` | Sửa bố cục chuyển ngôn ngữ trên mobile theo lịch sử commit. |
| Sửa responsive/header | `dc35403` | Xử lý chồng lấn header và điều khiển trên viewport nhỏ; tuy vậy khảo sát hiện tại vẫn tái hiện vùng chồng lấn ở 1042×654. |

Roadmap `docs/KE_HOACH_CAI_TIEN_HUMAN_ATLAS.md` còn chứa mục tiêu đo đạc và công việc deferred; không phải mọi mục trong roadmap đều đã được phát hành. Báo cáo validation lịch sử không được xem là kết quả chạy mới trong tài liệu này.

## 11. Bảng tổng hợp chức năng

**Quy ước trạng thái:** *Implemented* = có trong ứng dụng; *Partially implemented* = luồng hoạt động nhưng thiếu một phần hoặc có lỗi tái hiện; *Experimental* = phụ thuộc API/host chưa xác minh end-to-end; *Deferred* = roadmap ghi hoãn; *Not available* = không có; *Unverified* = chưa đủ bằng chứng. Desktop/Mobile mô tả bố cục/phương thức có trong code, không chứng nhận mọi thiết bị. Bảng gồm 76 tính năng/tích hợp và 3 dòng kiểm kê phạm vi.

| Nhóm chức năng | Tính năng | Mô tả | Desktop | Mobile | Trạng thái | Giới hạn |
|---|---|---|---|---|---|---|
| Viewer | 01. Mô hình toàn thân | Atlas nam trưởng thành | Có | Có | Implemented | Chỉ một model |
| Viewer | 02. Dựng 3D WebGL | Render trong browser | Có | Có | Implemented | Cần WebGL |
| Camera | 03. Orbit bằng chuột | Kéo để xoay | Có | — | Implemented | Đổi sang pan khi exploded cao |
| Camera | 04. Orbit bằng touch | Kéo một ngón | — | Có | Implemented | Chưa xác nhận mọi thiết bị thật |
| Camera | 05. Zoom wheel | Zoom bằng bánh xe | Có | — | Implemented | — |
| Camera | 06. Zoom pinch | Pinch trên màn cảm ứng | — | Có | Implemented | Chưa đo thiết bị vật lý |
| Camera | 07. Pan | Dịch camera trong viewer/inventory | Có | Có | Implemented | Nổi bật ở exploded cao |
| Chọn anatomy | 08. Chọn part | Pointer hoặc tap | Có | Có | Implemented | Mesh chưa tải thì chưa chọn |
| Chọn anatomy | 09. Highlight selection | Tô sáng cấu trúc | Có | Có | Implemented | — |
| Chọn anatomy | 10. Focus selection | Đưa vào khung camera | Có | Có | Implemented | — |
| Camera | 11. Reset camera | Quay về khung mặc định | Có | Có | Implemented | — |
| Camera | 12. Auto rotate | Bật/tắt tự xoay | Có | Có | Implemented | Tắt khi exploded ≥40% |
| Camera | 13. Orientation indicator | Chỉ hướng và trái/phải | Có | Có | Implemented | Chồng lấn ngôn ngữ tại 1042×654 |
| Camera | 14. Năm camera preset | Three-quarter, anterior, posterior, left/right lateral | Có | Có | Implemented | Hạn chế khi exploded >80% |
| Hệ cơ quan | 15. Toggle từng hệ | Bật/tắt 15 hệ | Có | Có | Implemented | — |
| Hệ cơ quan | 16. Preset All | Bật toàn bộ 2.234 part | Có | Có | Implemented | — |
| Hệ cơ quan | 17. Preset Skeleton | Chuyển nhanh sang hệ xương | Có | Có | Implemented | — |
| Hệ cơ quan | 18. Preset Organs | Bật sáu hệ được định nghĩa là Organs | Có | Có | Implemented | Không gồm sensory |
| Hệ cơ quan | 19. Hide all | Ẩn mọi hệ/part | Có | Có | Implemented | — |
| Hệ cơ quan | 20. Visible-part count | Hiển thị số part đang thấy | Có | Có | Implemented | Đếm theo visibility state |
| Tìm kiếm | 21. Tìm tiếng Anh | Tìm canonical English names | Có | Có | Implemented | — |
| Tìm kiếm | 22. Tìm tiếng Việt | Tìm localized terms | Có | Có | Implemented | Nhiều term provisional |
| Tìm kiếm | 23. Tìm không dấu | Chuẩn hóa dấu và đ/Đ | Có | Có | Implemented | — |
| Tìm kiếm | 24. Tìm theo ID | Tìm ID concept/atlas | Có | Có | Implemented | Không chứng minh mapping ontology ngoài |
| Tìm kiếm | 25. Xếp hạng kết quả | Exact trước prefix/substring | Có | Có | Implemented | Không benchmark latency |
| Tìm kiếm | 26. Gợi ý và giới hạn | Suggestions; UI tối đa 80 | Có | Có | Implemented | WebMCP tối đa 30 |
| Tìm kiếm | 27. Tìm xuyên ngôn ngữ | Query không phụ thuộc UI language | Có | Có | Implemented | Alias theo policy |
| Tìm kiếm | 28. Mở từ kết quả | Mở detail và selection | Có | Có | Implemented | — |
| Chi tiết | 29. Detail concept | Tên, ID, số part và nội dung | Có | Có | Implemented | Không đủ mô tả mọi concept |
| Chi tiết | 30. Detail part | Tên/ID và selection mesh | Có | Có | Implemented | Không phải hồ sơ lâm sàng |
| Duyệt part | 31. Danh sách member | Mesh thuộc concept | Có | Có | Implemented | Không phải cây ontology |
| Duyệt part | 32. Show more | Heart thêm 33 trên 83 mục | Có | Có | Implemented | Danh sách dài |
| Duyệt part | 33. Lọc member | Thu hẹp danh sách | Có | Có | Implemented | — |
| Duyệt part | 34. Quay lại concept | Giữ trạng thái duyệt | Có | Có | Implemented | Trong phiên |
| Thuật ngữ | 35. Nhãn trạng thái | Hiện provisional/verified-source | Có | Có | Implemented | Không phải duyệt lâm sàng |
| Evidence | 36. Tóm tắt nguồn | Hiện nguồn khi có | Có | Có | Implemented | Chi tiết citation có thể thiếu |
| Evidence | 37. Lazy-load evidence | Tải catalog khi mở rộng | Có | Có | Partially implemented | URL production trả 404 |
| Isolate | 38. Cô lập concept | Tập trung concept/camera bounds | Có | Có | Implemented | Tương tác visibility |
| Isolate | 39. Cô lập part | Tập trung mesh | Có | Có | Implemented | — |
| Isolate | 40. Hiện anatomy xung quanh | Thoát isolate, khôi phục camera | Có | Có | Implemented | Không khôi phục mọi trạng thái ẩn |
| Exploded | 41. Slider tách | Điều khiển 0–100 bước 1 | Có | Có | Implemented | — |
| Exploded | 42. Bố cục inventory | 100 tách part thành lưới | Có | Có | Implemented | Không phải vị trí sinh lý |
| Exploded | 43. Chọn khi đang tách | Picking bằng projected bounds | Có | Có | Implemented | — |
| Exploded | 44. Camera theo mức tách | Hạn chế view, orbit sang pan | Có | Có | Implemented | Trên 80% |
| Ẩn/hoàn tác | 45. Hide một part | Ẩn part từ detail | Có | Có | Implemented | Khác toggle hệ |
| Ẩn/hoàn tác | 46. Hide nhiều part | Lặp trên từng part | Có | Có | Partially implemented | Không có bulk multi-select |
| Ẩn/hoàn tác | 47. Undo hide | Phục hồi theo thứ tự | Có | Có | Implemented | Không bền qua reload |
| Ẩn/hoàn tác | 48. Chọn lớp bên dưới | Chọn mesh còn thấy sau hide | Có | Có | Implemented | Cần geometry tải |
| Saved | 49. Lưu concept | Ghi concept tại máy | Có | Có | Implemented | Không đồng bộ |
| Saved | 50. Lưu part | Ghi part theo atlas ID | Có | Có | Implemented | Không đồng bộ |
| Saved | 51. Panel Saved | Mở và xóa mục lưu | Có | Có | Partially implemented | Nút xóa bị che ở viewport đã thử |
| Saved | 52. Lưu cục bộ có xác thực | localStorage, dedupe, kiểm tra ID | Có | Có | Implemented | Có thể mất khi xóa site data |
| Share | 53. Chia sẻ concept | Tạo link concept | Có | Có | Implemented | Chỉ state được mã hóa |
| Share | 54. Chia sẻ part | Tạo link part | Có | Có | Implemented | — |
| Share | 55. Khôi phục camera preset | Một trong năm preset | Có | Có | Implemented | Free camera không lưu |
| Share | 56. Khôi phục isolate | Cờ isolate trong URL | Có | Có | Implemented | Không mang mọi visibility |
| Share | 57. Clipboard feedback | Copy link và báo thành công | Có | Có | Implemented | Cần API clipboard |
| Share | 58. Kiểm tra share URL | Validate ID; fallback view | Có | Có | Implemented | Không lưu language/exploded/systems |
| Ngôn ngữ | 59. Chuyển English/Vietnamese | Đổi nhãn giao diện | Có | Có | Implemented | Có lỗi chồng lấn ở viewport cụ thể |
| Ngôn ngữ | 60. Lưu ngôn ngữ | localStorage | Có | Có | Implemented | Theo browser |
| Ngôn ngữ | 61. Giữ anatomy khi đổi ngôn ngữ | Heart vẫn được chọn | Có | Có | Implemented | Nội dung phụ thuộc catalog |
| Thông tin | 62. About panel | Giới thiệu model/phạm vi | Có | Có | Implemented | — |
| Ghi công | 63. Attribution/source links | Giấy phép, nguồn, tải dữ liệu | Có | Có | Implemented | Cần tuân thủ CC BY |
| Mobile | 64. Bố cục portrait responsive | Header, panel và dock co giãn | — | Có | Implemented | Chưa xác nhận mọi kích thước |
| Mobile | 65. Camera menu | Gom camera controls | — | Có | Implemented | — |
| Mobile | 66. Systems drawer | Mở hệ từ dock/panel | — | Có | Implemented | — |
| Mobile | 67. Search và Saved panels | Mở panel trên màn hẹp | — | Có | Implemented | — |
| Mobile | 68. Touch target | Khoảng 44 px trở lên ở layout quan sát | — | Có | Implemented | Chưa đo mọi control |
| Accessibility | 69. Keyboard và focus | /, Escape, trả focus sau đóng panel | Có | Có | Implemented | Chưa audit đầy đủ |
| Accessibility | 70. Reduced motion | Tắt damping theo preference | Có | Có | Implemented | — |
| Geometry | 71. Progressive loading | 15 chunk, tải trước khi xong toàn model | Có | Có | Implemented | Thời gian chưa đo |
| Geometry | 72. Ba worker và ưu tiên | Tối đa 3; ưu tiên chunk selection | Có | Có | Implemented | Ưu tiên chunk đang chờ |
| Geometry | 73. Retry và kiểm tra byte | Retry riêng, validate sau giải nén | Có | Có | Implemented | Tối đa 3 lần thử |
| Lỗi | 74. WebGL error/context loss | Thông báo và đường tải lại | Có | Có | Implemented | Chưa xác minh nhiều GPU |
| WebMCP | 75. `find_anatomy` | Tìm và trả tối đa 30 kết quả | Nếu host hỗ trợ | Nếu host hỗ trợ | Experimental | API không có trong browser khảo sát |
| WebMCP | 76. `inspect_anatomical_structure` | Chọn theo ID, trả tên/số part | Nếu host hỗ trợ | Nếu host hỗ trợ | Experimental | Chưa thử end-to-end |
| Offline | 77. Dùng khi mất mạng | Không tìm thấy service worker/offline data | Không | Không | Not available | Cache HTTP của host chưa kiểm tra |
| Cross-section | 78. Xem lát cắt | Roadmap deferred, không có trong UI | Không | Không | Deferred | Chưa triển khai |
| Tương thích | 79. Browser và landscape matrix | Chưa có chứng cứ kiểm thử đầy đủ | Chưa xác minh | Chưa xác minh | Unverified | Chỉ xác nhận viewport đã nêu |

Các hàng 1–76 là tính năng hoặc điểm tích hợp có trong sản phẩm, kể cả mục một phần/thử nghiệm; 77–79 ghi rõ khả năng vắng mặt hoặc chưa xác minh. Bằng chứng theo nhóm nằm ở các phần 2–10 và các tệp `app/page.tsx`, `app/scene.tsx`, `app/terminology.ts`, `app/model-download.ts`, `app/agent-tools.ts`, `app/saved-anatomy.ts`, `app/share-link.ts`, `app/localization.ts`.

## 12. Giới thiệu sản phẩm

### Mô tả ngắn

Human Atlas là ứng dụng web khám phá giải phẫu nam trưởng thành bằng mô hình 3D. Người dùng có thể tìm cấu trúc bằng tiếng Anh hoặc tiếng Việt, lọc 15 hệ cơ quan, chọn concept hoặc từng mesh, đổi góc nhìn, cô lập hay tách mô hình, lưu mục học tập trên thiết bị và chia sẻ một góc nhìn giới hạn. Sản phẩm phục vụ học tập và khám phá, không dùng cho chẩn đoán hay quyết định lâm sàng.

### Mô tả tiêu chuẩn

Human Atlas là một trình xem giải phẫu 3D chạy trên trình duyệt, xây dựng từ dữ liệu BodyParts3D 4.0. Atlas hiện có một model tham chiếu nam trưởng thành với 2.234 phần hình học, 3.432 concept, 15 hệ cơ quan và hơn 2,28 triệu tam giác sau giản lược. Người dùng có thể xoay và phóng to mô hình, chuyển giữa năm hướng nhìn, bật/tắt từng hệ, tìm tên bằng tiếng Anh, tiếng Việt hoặc ID, rồi đi từ khái niệm tới các mesh thành viên.

Các công cụ isolate, exploded, hide và undo giúp người học quan sát từng cấu trúc khi mô hình chồng lớp. Người dùng có thể lưu concept hoặc part trong trình duyệt và tạo link để chia sẻ selection, camera preset cùng trạng thái isolate. Giao diện tiếng Anh và tiếng Việt được lưu theo thiết bị; tên bản dịch mang nhãn trạng thái để phân biệt nội dung provisional với nguồn được ghi trong catalog.

Human Atlas phù hợp với sinh viên, người tự học và giảng viên cần một mô hình trực quan để khám phá hoặc minh họa anatomy. Dữ liệu được tải theo chunk và phần thuật ngữ khởi động được tách khỏi evidence chi tiết. Một số giới hạn quan trọng vẫn còn: model chỉ đại diện nam trưởng thành, phần lớn bản dịch chưa release chính thức, catalog evidence chi tiết đang trả 404 trên production, và chưa có benchmark hiệu năng trên thiết bị thật. Đây là công cụ giáo dục, không cung cấp tư vấn y khoa, chẩn đoán hoặc hướng dẫn điều trị.

### Mô tả toàn diện

Human Atlas là ứng dụng web cho phép khám phá một atlas giải phẫu 3D nam trưởng thành ngay trong trình duyệt. Mục tiêu của sản phẩm là giúp người học định vị cấu trúc trong không gian, chuyển từ tên giải phẫu sang hình ảnh có thể tương tác, và duyệt từ khái niệm tới các phần hình học cụ thể. Phiên bản hiện tại sử dụng dữ liệu BodyParts3D 4.0, gồm 2.234 mesh, 3.432 concept, 15 hệ cơ quan và 2.288.268 tam giác sau giản lược. Các nhóm dữ liệu gồm hệ xương, cơ, thần kinh, tiêu hóa, hô hấp, tiết niệu, sinh sản, tuần hoàn và những hệ khác; manifest là nguồn xác thực số lượng và chunk.

Trong viewer, người dùng có thể xoay, zoom, pan, reset camera và chọn một part để highlight hoặc focus. Năm hướng nhìn tiêu chuẩn giúp quan sát từ trước, sau, hai bên và góc ba phần tư. Bảng hệ cho phép xem từng hệ hoặc chọn preset. Tìm kiếm hỗ trợ tên Anh–Việt, truy vấn bỏ dấu và ID; kết quả có thể mở detail concept hoặc part. Với một concept có nhiều mesh, danh sách member cho phép lọc, mở thêm kết quả và quay lại concept cha trong khi giữ ngữ cảnh duyệt. Các thao tác isolate, hide, undo và exploded hỗ trợ xem các lớp chồng nhau hoặc bố trí part rời ra để chọn. Những thao tác này giúp quan sát dữ liệu theo nhiều mức, nhưng không phải mô phỏng chuyển động, công cụ đo hay bài thực hành có chấm điểm.

Ứng dụng có giao diện tiếng Anh và tiếng Việt. Danh sách Saved được lưu cục bộ trên trình duyệt và dùng ID anatomy, còn share link có thể mang theo concept, part, một camera preset và trạng thái isolate. Link không mang toàn bộ trạng thái phiên, chẳng hạn ngôn ngữ, các hệ đang bật, mức exploded, mục đã lưu hoặc các part đã ẩn. Trên điện thoại, giao diện dọc gom camera vào menu và mở hệ, tìm kiếm hoặc saved qua panel; thao tác touch được hỗ trợ trong mã. Tương thích trên mọi thiết bị và landscape chưa được xác nhận.

Danh mục thuật ngữ có nguồn và trạng thái riêng. Coverage catalog hiện ghi 841 mục VERIFIED theo phương pháp pipeline, 86 mục PROVISIONAL_SOURCED và 2.505 mục PROVISIONAL_TRANSLATED. “Verified” ở đây là trạng thái dữ liệu, không phải chứng nhận y khoa. Registry phát hành vẫn UNRELEASED; một số bản dịch provisional vẫn xuất hiện trong tìm kiếm nhưng được gắn nhãn. Catalog evidence mở rộng hiện trả 404 trên production, nên không phải mọi citation chi tiết đều xem được. Người học cần đọc trạng thái thuật ngữ và kiểm tra nguồn sẵn có trước khi trích dẫn hoặc dùng thuật ngữ trong tài liệu chuyên môn.

Về kỹ thuật, Human Atlas được xây dựng bằng React, TypeScript, Vite và Three.js/WebGL, rồi phân phối như website tĩnh. Geometry tải theo chunk, được nén và gom batch theo hệ; danh mục thuật ngữ khởi động được tách khỏi evidence đầy đủ để tránh đưa toàn bộ tài liệu nguồn vào luồng tra cứu ban đầu. Mã có hai WebMCP tools tùy chọn để tìm hoặc mở một cấu trúc khi browser host cung cấp API tương thích. Các tool này không thay thế một trợ lý AI; phiên browser khảo sát không có API WebMCP để kiểm thử thao tác end-to-end.

Human Atlas hướng đến học tập, giảng dạy và khám phá dữ liệu giải phẫu, không phải chẩn đoán, điều trị hay lập kế hoạch phẫu thuật. Model chỉ đại diện một hình thể nam trưởng thành tham chiếu và không cá nhân hóa cho cơ thể người dùng. Ứng dụng không cung cấp mọi biến thể giải phẫu, lát cắt, chế độ offline hoặc benchmark FPS/thời gian tải trên thiết bị thật. Các con số dung lượng và tam giác mô tả dữ liệu, không đảm bảo tốc độ chạy; các mục tiêu hiệu năng trong roadmap chưa được đo. Vì vậy, sản phẩm phù hợp để quan sát và học thuật ngữ cùng quan hệ mesh trong phạm vi atlas, đồng thời cần được dùng với nhận thức rõ về giới hạn dữ liệu và tình trạng xác minh thuật ngữ.


