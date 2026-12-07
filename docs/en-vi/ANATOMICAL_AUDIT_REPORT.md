# Báo cáo Kiểm toán Toàn diện Phân loại Hệ & Sai sót Giải phẫu (`atlas.json`)

> **Trạng thái:** Đã áp bản vá xác định qua `scripts/fix-atlas-anatomy.mjs` và kiểm toán lại toàn diện (`CRITICAL_WRONG_SYSTEM = 0`, `LATERALITY_3D = 0`, `TRANSLATION_TYPE_MISMATCH = 0`). 15 tệp nhị phân `.bin.gz` giữ nguyên.
> **Nguồn dữ liệu kiểm toán:** `public/models/atlas.json` (2,234 parts, 3,432 concepts, 15 chunks), `data/terminology/research/m04b2i/localization-catalog.json` (3,432 records), `.local-sources/hmu-2025-glossary.jsonl` (3,511 mục từ).

---

## 1. Tổng quan kết quả kiểm toán (5 lớp)

| Mức độ (`severity`) | Số dòng gắn cờ | Ý nghĩa |
|---|---:|---|
| `CRITICAL_WRONG_SYSTEM` | **0** | Sai hệ chắc chắn về bản chất mô học / giải phẫu |
| `LATERALITY_3D` | **0** | Nhãn Trái/Phải bị đảo chiều so với tọa độ 3D thực tế |
| `BILATERAL_MISMATCH` | **13** | Bất đối xứng hệ Trái–Phải hoặc cấu trúc đối xứng chỉ có 1 bên / thiếu nhãn bên đối diện |
| `TRANSLATION_TYPE_MISMATCH` | **0** | Tên tiếng Việt dịch sai loại mô hoặc đảo Trái–Phải so với tiếng Anh |
| `BORDERLINE_POLICY` | **121** | Cấu trúc giao thoa giữa 2 hệ cần chốt quy ước phân hệ thống nhất |
| **Tổng cộng** | **134** | Lưu đầy đủ trong `docs/en-vi/ANATOMICAL_SYSTEM_AUDIT.csv` |

### Phân bố theo 15 hệ giải phẫu hiện tại

| Hệ (`system`) | Tổng part | `CRITICAL_WRONG_SYSTEM` | `LATERALITY_3D` | `BORDERLINE_POLICY` |
|---|---:|---:|---:|---:|
| `arterial` | 639 | 0 | 0 | 0 |
| `muscular` | 413 | 0 | 0 | 3 |
| `venous` | 395 | 0 | 0 | 0 |
| `skeletal` | 243 | 0 | 0 | 37 |
| `nervous` | 146 | 0 | 0 | 0 |
| `digestive` | 137 | 0 | 0 | 31 |
| `respiratory` | 127 | 0 | 0 | 11 |
| `connective` | 50 | 0 | 0 | 38 |
| `sensory` | 31 | 0 | 0 | 0 |
| `cardiac` | 23 | 0 | 0 | 0 |
| `reproductive` | 12 | 0 | 0 | 0 |
| `urinary` | 6 | 0 | 0 | 0 |
| `integumentary` | 5 | 0 | 0 | 1 |
| `endocrine` | 4 | 0 | 0 | 0 |
| `lymphatic` | 3 | 0 | 0 | 0 |

### Nguyên nhân gốc rễ phát hiện được
Bộ gán hệ ban đầu cho dữ liệu BodyParts3D đã phân loại dựa trên khớp chuỗi/từ khóa thô nên gây ra các cụm lỗi hệ thống:
- Khớp gốc xương (`ilio`/`tibi`/`fibul`/`scapul`/`jaw`) kéo nhầm **dải chậu-chày**, **7 cặp cơ chi dưới & vai**, **lợi hàm**, và **11 sụn thanh quản/mũi** vào `skeletal`.
- Khớp từ khóa `ventricle` kéo nhầm **5 cấu trúc não thất** (`Third/Fourth/Left & Right lateral ventricle`, `Interventricular foramen`) vào `cardiac`.
- Khớp chuỗi con `venous` trong `Hepatovenous` kéo nhầm **9 phân thùy nhu mô gan Couinaud** vào `venous`.
- Khớp từ khóa `retin` (`retina`), `choroid`, `lacrimal` kéo nhầm **mạc giữ gân gấp cổ tay**, **đám rối mạch mạc não**, và **xương lệ** vào `sensory`.
- Khớp từ khóa `nasal`, `pharyn` kéo nhầm **xương xoăn mũi dưới** và **12 cơ vùng hầu** vào `respiratory`.
- Khớp từ khóa `fascia` kéo nhầm **cơ căng mạc đùi** (`tensor fasciae latae`) vào `connective`.
- Khớp từ khóa `muscle` kéo nhầm **5 cơ nhú tâm thất tim** (`papillary muscle of ventricle`) vào `muscular` thay vì `cardiac`.

---

## 2. Phân tích tác động kỹ thuật khi sửa `part.system` trong `atlas.json`

### 2.1. Runtime 3D & giải mã 15 file `.bin.gz` — AN TOÀN 100%, KHÔNG cần rebuild geometry
1. **`app/model-download.ts` (`decodeModelResponse`, `nextModelChunk`, dòng 4–16):**
   - Chỉ giải nén gzip (nếu trình duyệt chưa tự giải nén theo `Content-Encoding`) và kiểm tra đúng `chunk.bytes`. Không đọc hay phụ thuộc trường `system`.
   - `nextModelChunk` chỉ tra bảng `part.id -> part.chunk` để ưu tiên tải chunk chứa bộ phận đang chọn.
2. **15 file nhị phân `public/models/body-0..14.bin(.gz)`:**
   - Mỗi file `.bin` chỉ chứa 3 buffer thuần hình học cho từng `part`: `positions` (`Float32Array`), `normals` (`Int16Array`), `indices` (`Uint32Array`) theo offset byte trong `atlas.json`. Không lưu bất kỳ metadata `system` nào trong file nhị phân.
   - Do đó đổi `part.system` trong `atlas.json` **không làm lệch offset**, **không thay đổi `chunk.bytes`/`gzipBytes`**, và **không cần chạy lại `optimize-anatomy.mjs` hay `compress-models.mjs`**.
3. **`app/scene.tsx` (`loadChunk` dòng 77–96, `animate` dòng 142–146, picking dòng 124–125 & 163):**
   - Gom nhóm batch `chunk × system` được tính **hoàn toàn động tại runtime** khi tải từng chunk: `atlas.parts.forEach((p, i) => ... const list = groups.get(p.system) ?? []; list.push(g); groups.set(p.system, list))`, sau đó `mergeGeometries(gs, false)` và gán vật liệu `mats.get(system)`.
   - Góc bung chế độ tách lớp (`explode` dòng 144–145), độ trong suốt & bỏ qua raycast cho `integumentary` (dòng 62, 124–125, 163) đều đọc trực tiếp từ `p.system` trên `atlas.json` vừa tải.
4. **`app/anatomy.ts`, `app/explosion-layout.ts`, `app/page.tsx`:**
   - `createPartVisibility` (`app/anatomy.ts:24–31`), đếm số mảnh theo hệ (`app/page.tsx:354–355`), nhãn màu/hệ trong Inspector (`app/page.tsx:359,695–696`) và mô tả mặc định theo hệ (`app/anatomy.ts:44`) đều tính động từ `part.system`.
   - `createExplosionLayout` (`app/explosion-layout.ts:4–14`) dùng `p.bounds` và `p.id`, không phụ thuộc thứ tự cố định của `p.system`.

### 2.2. Build & Kiểm thử tự động — Các điểm cần lưu ý
- **An toàn ngay lập tức (không bị vỡ khi đổi `part.system`):** `npm run build` (`validate-terminology.mjs` -> `vite build` -> `validate-dist-evidence.mjs`), `npm run check`, `scripts/validate-atlas.mjs`, `scripts/validate-interactions.mjs`, `npm run test:localization`, `npm run test:terminology`.
- **`scripts/validate-m03a-pilot.mjs` (dòng 58, 126–128):** Sử dụng `CATEGORY_SYSTEM_FALLBACKS = {Muscle: new Set(['muscular'])}`. Việc chuyển `FJ1439/FJ1439M` (`tibialis anterior`) và `FJ1411/FJ1411M` (`fibularis tertius`) từ `skeletal` về `muscular` thậm chí giúp concept pilot `FMA22472` (`muscle of anterior compartment of leg`) nhất quán 100% trong `muscular`.
- **CẢNH BÁO — 5 test mốc nghiên cứu cũ ghim SHA-256 của `atlas.json`:**
  - `scripts/test-m04b2f.mjs:128`
  - `scripts/test-m04b2g.mjs:98`
  - `scripts/test-m04b2h.mjs:82`
  - `scripts/test-m04b2i.mjs:96`
  - `scripts/test-m04b2i-final-qa.mjs:83`
  - Các script này kiểm tra `sha256(public/models/atlas.json)` khớp đúng hash đóng băng trong `baseline.json` / `run-manifest.json` của giai đoạn nghiên cứu M04B2. Khi áp dụng bản vá `atlas.json`, ta cần chủ động cập nhật hoặc tách cờ hash mốc nghiên cứu cho 5 test lịch sử này.
- **Lưu ý riêng khi sửa lỗi `LATERALITY_3D`:**
  - Khác với lỗi sai `system` (chỉ sửa trường `part.system`), sửa lỗi đảo Trái–Phải 3D (`LATERALITY_3D`) có thể liên quan đến hoán đổi `part.name` và `part.conceptId` giữa cặp part trái–phải (và cập nhật `concept.elements` tương ứng), nên cần tách thành một bước vá riêng và chạy `validate-atlas.mjs` + `validate-interactions.mjs` + `validate-localization.mjs` ngay sau khi sửa.

---

## 3. Kết quả Lớp 1 — Kiểm tra sai hệ theo bản chất mô học / giải phẫu

### 3.1. Nhóm `CRITICAL_WRONG_SYSTEM` (0 part)

> **Không còn lỗi `CRITICAL_WRONG_SYSTEM` (0 ca).** Toàn bộ 70 ca sai hệ trước đó đã được sửa về đúng hệ giải phẫu.

### 3.2. Nhóm `BORDERLINE_POLICY` cần chốt quy ước (121 part)

| Hiện tại & Nhóm cấu trúc | Số part | Phương án quy ước cần chốt |
|---|---:|---|
| connective \| Dây chằng hãm cơ vận nhãn (Connective) | 4 | connective (đã chốt giữ ở connective) — Orbital fascial check ligament unified under Connective per approved policy. |
| connective \| Cấu trúc mô liên kết mắt (Orbital fibrous -> Connective) | 8 | connective (đã chốt chuyển về connective) — Fibrous orbital/eyelid connective structures unified under Connective per approved policy. |
| connective \| Gân, đường trắng, đường đan & ròng rọc (Connective) | 14 | connective (đã chốt giữ ở connective) — Fibrous muscle attachments/aponeuroses unified under Connective per approved policy. |
| connective \| Gân, dây chằng & màng (Connective) | 12 | connective (đã chốt giữ ở connective) — Dense fibroelastic connective tissue unified under Connective per approved policy. |
| digestive \| Răng vĩnh viễn (Teeth: Digestive) | 28 | digestive (đã chốt chuyển về digestive) — Permanent dentition is anatomically part of the oral/digestive system (HMU Ch. Tiêu hóa). |
| digestive \| Tụy (Pancreas: Digestive) | 2 | digestive (đã chốt giữ ở digestive) — Mixed exocrine-endocrine organ; retained in Digestive per approved policy. |
| digestive \| Cơ vân đặc biệt (Uvular muscle -> Digestive) | 1 | digestive (đã chốt chuyển cơ nội tại lưỡi gà về digestive) — Intrinsic striated muscle of soft palate/uvula grouped with digestive oral cavity. |
| integumentary \| Môi (Lip: Integumentary) | 1 | integumentary (đã chốt giữ ở integumentary) — External body surface / mucocutaneous junction; retained in Integumentary per approved policy. |
| muscular \| Cơ vân đặc biệt (External anal sphincter -> Muscular) | 3 | muscular (đã chốt giữ ở muscular) — Striated perineal/pelvic-floor skeletal muscle; retained in Muscular per approved policy. |
| respiratory \| Cơ vân đặc biệt (Cơ nội tại thanh quản -> Respiratory) | 11 | respiratory (đã chốt chuyển cơ nội tại thanh quản về respiratory) — Intrinsic striated muscles of the larynx grouped under Respiratory organ system per approved policy. |
| skeletal \| Đĩa gian đốt sống (Intervertebral disks: Skeletal) | 23 | skeletal (đã chốt giữ ở skeletal) — Fibrocartilaginous symphysis joint; retained in Skeletal to keep axial spine intact per approved policy. |
| skeletal \| Sụn sườn (Costal cartilages: Skeletal) | 14 | skeletal (đã chốt giữ ở skeletal) — Hyaline cartilage connecting ribs to sternum; retained in Skeletal to keep thoracic cage intact per approved policy. |

### 3.3. Danh sách đầy đủ 100% của 7 hệ ít part để rà soát bằng mắt

#### Hệ `connective` (50 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ1284` | `FMA49145` | Check ligament of left lateral rectus | dây chằng hãm cơ thẳng ngoài trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1291` | `FMA49073` | Left common tendinous ring | vòng gân chung trái | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1292` | `FMA49148` | Check ligament of left medial rectus | dây chằng hãm cơ thẳng trong trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1320` | `FMA58840` | Suspensory ligament of left lens | dây chằng treo thủy tinh thể trái | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1324` | `FMA59092` | Tarsal plate of left upper eyelid | sụn mi trên trái | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1328` | `FMA59090` | Tarsal plate of left lower eyelid | sụn mi dưới trái | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1329` | `FMA49068` | Trochlea of left superior oblique | ròng rọc cơ chéo trên trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1334` | `FMA49144` | Check ligament of right lateral rectus | dây chằng hãm cơ thẳng ngoài phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1335` | `FMA49147` | Check ligament of right medial rectus | dây chằng hãm cơ thẳng trong phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1342` | `FMA49072` | Right common tendinous ring | vòng gân chung phải | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1343` | `FMA54159` | Tendon of right levator palpebrae superioris | gân cơ nâng mi trên phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1371` | `FMA58839` | Suspensory ligament of right lens | dây chằng treo thủy tinh thể phải | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1375` | `FMA59091` | Tarsal plate of right upper eyelid | sụn mi trên phải | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1379` | `FMA59089` | Tarsal plate of right lower eyelid | sụn mi dưới phải | BORDERLINE (connective (đã chốt chuyển về connective)) |
| `FJ1380` | `FMA49067` | Trochlea of right superior oblique | ròng rọc cơ chéo trên phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1392` | `FMA35192` | Interosseous membrane of right leg | màng gian cốt cẳng chân phải | OK |
| `FJ1392M` | `FMA35193` | Interosseous membrane of left leg | màng gian cốt cẳng chân trái | OK |
| `FJ1405` | `FMA258847` | Right calcaneal tendon | Gân gót phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1405M` | `FMA264844` | Left calcaneal tendon | Gân gót trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1423` | `FMA58776` | Right iliotibial tract | dải chậu-chày bên phải | OK |
| `FJ1423M` | `FMA58777` | Left iliotibial tract | dải chậu-chày bên trái | OK |
| `FJ1424` | `FMA44249` | Right long plantar ligament | Dây chằng gan chân dài phải | OK |
| `FJ1424M` | `FMA44250` | Left long plantar ligament | Dây chằng gan chân dài trái | OK |
| `FJ1448` | `FMA11336` | Linea alba | Đường trắng | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1465` | `FMA46442` | tendinous arch of levator ani | cung gân cơ nâng hậu môn | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1465M` | `FMA46442` | Tendinous arch of levator ani | cung gân cơ nâng hậu môn | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ1471` | `FMA40120` | Flexor retinaculum of right wrist | mạc giữ gân gấp cổ tay phải | OK |
| `FJ1471M` | `FMA40121` | Flexor retinaculum of left wrist | mạc giữ gân gấp cổ tay trái | OK |
| `FJ1476` | `FMA23707` | Interosseous membrane of right forearm | Màng gian cốt của cẳng tay phải | OK |
| `FJ1476M` | `FMA23708` | Interosseous membrane of left forearm | Màng gian cốt của cẳng tay trái | OK |
| `FJ1581` | `FMA258850` | Right intermediate tendon | Gân trung gian phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2552` | `FMA46442` | Tendinous arch of levator ani | cung gân cơ nâng hậu môn | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2553` | `FMA46442` | Tendinous arch of levator ani | cung gân cơ nâng hậu môn | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2744` | `FMA55620` | Left pterygomandibular raphe | Đường đan chân bướm-hàm dưới trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2749` | `FMA55077` | Pharyngeal raphe | Đường đan hầu | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2756` | `FMA55619` | Right pterygomandibular raphe | Đường đan chân bướm-hàm dưới phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2763` | `FMA72311` | Left stylohyoid ligament | Dây chằng trâm-móng trái | OK |
| `FJ2764` | `FMA72309` | Right stylohyoid ligament | Dây chằng trâm-móng phải | OK |
| `FJ2771` | `FMA55227` | Hyo-epiglottic ligament | Dây chằng móng-thượng thiệt | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2777` | `FMA55252` | Left conus elasticus | nón đàn hồi trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2779` | `FMA55141` | Left lateral thyrohyoid ligament | Dây chằng giáp-móng bên trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2786` | `FMA55134` | Left thyrohyoid membrane | Màng giáp-móng trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2787` | `FMA55246` | Left vocal ligament | dây chằng thanh âm trái | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2789` | `FMA55237` | Median cricothyroid ligament | Dây chằng nhẫn-giáp giữa | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2790` | `FMA55138` | Median thyrohyoid ligament | Dây chằng giáp-móng giữa | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2794` | `FMA55251` | Right conus elasticus | nón đàn hồi phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2797` | `FMA55140` | Right lateral thyrohyoid ligament | Dây chằng giáp-móng bên phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2804` | `FMA55133` | Right thyrohyoid membrane | Màng giáp-móng phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2805` | `FMA55245` | Right vocal ligament | dây chằng thanh âm phải | BORDERLINE (connective (đã chốt giữ ở connective)) |
| `FJ2807` | `FMA55230` | Thyro-epiglottic ligament | Dây chằng giáp-thượng thiệt | BORDERLINE (connective (đã chốt giữ ở connective)) |

#### Hệ `cardiac` (23 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ2417` | `FMA7247` | Left anterior cusp of pulmonary valve | lá trước trái của van động mạch phổi | OK |
| `FJ2418` | `FMA7265` | Anterolateral head of lateral papillary muscle of left ventricle | đầu trước-bên cơ nhú bên tâm thất trái | OK |
| `FJ2419` | `FMA7260` | Anterior papillary muscle of right ventricle | cơ nhú trước tâm thất phải | OK |
| `FJ2420` | `FMA7242` | Anterior leaflet of mitral valve | lá trước của van hai lá | OK |
| `FJ2421` | `FMA7238` | Anterior leaflet of tricuspid valve | lá trước của van ba lá | OK |
| `FJ2422` | `FMA9466` | Cavity of left ventricle | buồng tâm thất trái | OK |
| `FJ2423` | `FMA9291` | Cavity of right ventricle | buồng tâm thất phải | OK |
| `FJ2424` | `FMA11359` | Cavity of right atrium | khoang của tâm nhĩ phải | OK |
| `FJ2425` | `FMA9465` | Cavity of left atrium | khoang của tâm nhĩ trái | OK |
| `FJ2426` | `FMA7254` | Left posterior cusp of aortic valve | lá sau trái của van động mạch chủ | OK |
| `FJ2427` | `FMA7250` | Posterior cusp of pulmonary valve | lá sau của van động mạch phổi | OK |
| `FJ2428` | `FMA13884` | Wall of ventricle | thành của tâm thất | OK |
| `FJ2429` | `FMA7264` | Lateral papillary muscle of left ventricle | cơ nhú bên tâm thất trái | OK |
| `FJ2430` | `FMA7261` | Posterior papillary muscle of right ventricle | cơ nhú sau thất phải | OK |
| `FJ2431` | `FMA7252` | Right posterior cusp of aortic valve | lá sau phải của van động mạch chủ | OK |
| `FJ2432` | `FMA7243` | Posterior leaflet of mitral valve | lá sau của van hai lá | OK |
| `FJ2433` | `FMA7239` | Posterior leaflet of tricuspid valve | lá sau van ba lá | OK |
| `FJ2434` | `FMA7249` | Right anterior cusp of pulmonary valve | lá trước phải của van động mạch phổi | OK |
| `FJ2435` | `FMA7253` | Anterior cusp of aortic valve | lá trước của van động mạch chủ | OK |
| `FJ2436` | `FMA7240` | Septal leaflet of tricuspid valve | lá vách của van ba lá | OK |
| `FJ2437` | `FMA7262` | Septal papillary muscle of right ventricle | cơ nhú vách thất phải | OK |
| `FJ2438` | `FMA9531` | Wall of left atrium | thành của tâm nhĩ trái | OK |
| `FJ2439` | `FMA9457` | Wall of right atrium | thành của tâm nhĩ phải | OK |

#### Hệ `endocrine` (4 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ1795` | `FMA62033` | Pineal body | Thể tùng | OK |
| `FJ1796` | `FMA13889` | Pituitary gland | Tuyến yên | OK |
| `FJ3129` | `FMA15630` | Left adrenal gland | tuyến thượng thận trái | OK |
| `FJ3130` | `FMA15629` | Right adrenal gland | tuyến thượng thận phải | OK |

#### Hệ `lymphatic` (3 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ2561` | `FMA7196` | Spleen | Tỳ; Lách | OK |
| `FJ3150` | `FMA71195` | Left lobe of thymus | thùy trái tuyến ức | OK |
| `FJ3151` | `FMA71194` | Right lobe of thymus | thùy phải tuyến ức | OK |

#### Hệ `urinary` (6 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ3144` | `FMA15572` | Left ureter | niệu quản trái | OK |
| `FJ3145` | `FMA7205` | Left kidney | thận trái | OK |
| `FJ3146` | `FMA15571` | Right ureter | niệu quản phải | OK |
| `FJ3147` | `FMA7204` | Right kidney | thận phải | OK |
| `FJ3148` | `FMA19667` | Urethra | Niệu đạo | OK |
| `FJ3149` | `FMA15900` | Urinary bladder | Bàng quang | OK |

#### Hệ `reproductive` (12 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ3132` | `FMA19618` | Corpus cavernosum of penis | thể hang của dương vật | OK |
| `FJ3133` | `FMA19617` | Corpus spongiosum of penis | thể xốp dương vật | OK |
| `FJ3134` | `FMA18247` | Glans penis | Quy đầu dương vật | OK |
| `FJ3135` | `FMA19236` | Left deferent duct | ống dẫn tinh trái | OK |
| `FJ3136` | `FMA18257` | Left epididymis | mào tinh trái | OK |
| `FJ3137` | `FMA19388` | Left seminal vesicle | túi tinh trái | OK |
| `FJ3138` | `FMA7212` | Left testis | tinh hoàn trái | OK |
| `FJ3139` | `FMA9600` | Prostate | Tuyến tiền liệt | OK |
| `FJ3140` | `FMA19235` | Right deferent duct | ống dẫn tinh phải | OK |
| `FJ3141` | `FMA18256` | Right epididymis | mào tinh phải | OK |
| `FJ3142` | `FMA7211` | Right testis | tinh hoàn phải | OK |
| `FJ3143` | `FMA19387` | Right seminal vesicle | túi tinh phải | OK |

#### Hệ `integumentary` (5 part)

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Trạng thái kiểm toán |
|---|---|---|---|---|
| `FJ2810` | `FMA7163` | Skin | da | OK |
| `FJ2812` | `FMA54237` | Eyebrow | Lông mày | OK |
| `FJ2813` | `FMA54241` | Hair of head | Tóc | OK |
| `FJ2814` | `FMA59816` | Lip | môi | BORDERLINE (integumentary (đã chốt giữ ở integumentary)) |
| `FJ2815` | `FMA54319` | Pubic hair | lông mu | OK |

---

## 4. Kết quả Lớp 2 — Bất đối xứng Trái–Phải về phân hệ (`Bilateral System Mismatch`)

- **Cặp Trái–Phải có cùng tên gốc nhưng khác `system`:** **0** cặp.
- **Cấu trúc mang nhãn `left`/`right` chỉ xuất hiện 1 bên (tổng thô):** 85 nhóm tên gốc, trong đó 73 nhóm thuộc cơ quan/mạch bất đối xứng tự nhiên (mạch vành, phế quản/mạch phân thùy phổi 2 thùy trái vs 3 thùy phải, nhánh động mạch đại tràng, mạch vị mạc nối, mạch gan-mật).
- **Cấu trúc đối xứng giải phẫu bị thiếu/lệch nhãn bên đối diện (`BILATERAL_MISMATCH`):** **13** part:

| `part_id` | `concept_id` | Tên tiếng Anh | Tên tiếng Việt | Hệ | Nhận xét |
|---|---|---|---|---|---|
| `FJ2367` | `FMA85112` | Medial proper palmar digital artery of right middle finger | động mạch gan ngón tay riêng trong của ngón giữa phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ2369` | `FMA23052` | Medial proper palmar digital artery of right ring finger | động mạch gan ngón tay riêng trong của ngón áp út phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ2670` | `FMA3807` | Right conus artery | động mạch nón phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ2676` | `FMA3807` | Right conus artery | động mạch nón phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ2735` | `FMA3847` | First septal branch of right posterior interventricular artery | nhánh vách thứ nhất động mạch gian thất sau phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ2736` | `FMA3848` | Second septal branch of right posterior interventricular artery | nhánh vách thứ hai động mạch gian thất sau phải | `arterial` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1343` | `FMA54159` | Tendon of right levator palpebrae superioris | gân cơ nâng mi trên phải | `connective` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1581` | `FMA258850` | Right intermediate tendon | Gân trung gian phải | `connective` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1557` | `FMA46288` | Inferior oblique part of left longus colli | phần chéo dưới cơ dài cổ trái | `muscular` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1600` | `FMA46284` | Superior oblique part of left longus colli | phần chéo trên cơ dài cổ trái | `muscular` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1601` | `FMA46286` | Vertical intermediate part of left longus colli | phần thẳng cơ dài cổ trái | `muscular` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |
| `FJ1778` | `FMA72940` | Left stria terminalis | Vân tận cùng trái | `nervous` | Unlabeled contralateral mesh FJ1825 ("Stria terminalis") spans X [-28.8mm..+26.2mm] without "Right" label. |
| `FJ1993` | `FMA4758` | Right internal thoracic vein | tĩnh mạch ngực trong phải | `venous` | Paired anatomical structure present on only one side in atlas.json (missing contralateral counterpart). |

---

## 5. Kết quả Lớp 3 — Kiểm tra chiều Trái–Phải theo tọa độ 3D (`3D Bounds Laterality Check`)

### 5.1. Hiệu chuẩn dấu trục X từ mốc giải phẫu chuẩn

| Cấu trúc mốc | `part_id` | Tâm X (mm) | Khoảng X `[min, max]` (mm) |
|---|---|---:|---|
| Left kidney | `FJ3145` | +61.6 | [32.8, 90.4] |
| Right kidney | `FJ3147` | -59.0 | [-87.6, -30.4] |
| Left femur | `FJ3259` | +91.1 | [32.0, 150.2] |
| Right femur | `FJ3365` | -91.0 | [-150.1, -31.9] |
| Left humerus | `FJ3262` | +190.4 | [140.1, 240.8] |
| Right humerus | `FJ3368` | -190.5 | [-240.8, -140.1] |

-> **Kết luận hệ tọa độ 3D:** Bên **Trái giải phẫu (Left)** nằm ở **X dương (`+X`)**, bên **Phải giải phẫu (Right)** nằm ở **X âm (`-X`)**.

### 5.2. Các ca đảo chiều Trái–Phải thực sự (`LATERALITY_3D`: 0 part)

> **Không còn lỗi `LATERALITY_3D` (0 ca).** Toàn bộ 9 ca đảo chiều Trái–Phải theo tọa độ 3D đã được chuẩn hóa.

### 5.3. Tham chiếu: Cơ quan bất đối xứng sinh lý lệch >20 mm (32 part — KHÔNG phải lỗi đảo chiều)
Tim lệch sang trái ngực (`+X`), gan nằm hạ sườn phải (`-X`), bờ cong lớn dạ dày và cung mạch vị mạc nối phải đi sát vùng giữa/lệch trái (`+X`), nên các nhánh mạch vành, buồng tim phải, nhánh gan trái và mạch vị mạc nối phải có tâm X vượt ngưỡng ±20 mm một cách hoàn toàn bình thường về giải phẫu:

| Nhóm cơ quan bất đối xứng sinh lý | Số part | Giải thích |
|---|---:|---|
| Tim, van tim, cơ nhú & mạch vành phải (`coronary`, `ventricle`, `valve`, `marginal vein`) | 28 | Mỏm tim và tâm thất phải hướng sang trái lồng ngực (+X) |
| Nhánh động mạch gan trái / đường mật trái (`hepatic`, `biliary`) | 2 | Thùy trái gan nằm ở vùng thượng vị hơi lệch phải (-X) |
| Động/tĩnh mạch vị mạc nối phải (`gastro-epiploic` / `gastroepiploic`) | 2 | Vòng nối dọc bờ cong lớn dạ dày hướng sang trái (+X) |

---

## 6. Kết quả Lớp 4 — Mâu thuẫn `Concept × Part` & bản dịch Anh–Việt

### 6.1. Concept có `elements` trải trên ≥ 2 `system`
- **Tổng số concept đa hệ:** 186 / 3,432.
- **Concept đa hệ tự nhiên / vùng cơ thể / tổng hợp (>50 part hoặc không chứa part lỗi Lớp 1):** 186 concept (ví dụ `FMA7088 heart`, `FMA7195 lung`, phân thùy phổi gồm phế quản + động/tĩnh mạch, `body`, `pelvis`).
- **Concept nhỏ (≤50 part) bị chia tách hệ trực tiếp do lỗi Lớp 1:** **0** concept (trong đó **0** concept sẽ gom về đúng **1 hệ duy nhất** sau khi sửa Lớp 1):

> **Không còn concept nhỏ nào bị chia tách hệ do lỗi Lớp 1 (0 ca).**

### 6.2. Kiểm tra dịch sai loại mô hoặc đảo Trái–Phải giữa tiếng Anh và tiếng Việt
- **Kết quả quét Unicode word-boundary trên toàn bộ 2,234 part và 3,432 concept:** **0** lỗi `TRANSLATION_TYPE_MISMATCH`.
- Ghi chú: các bản dịch Anh–Việt trong `localization-catalog.json` bảo toàn đúng loại mô (`động mạch` / `tĩnh mạch` / `dây chằng` / `gân` / `sụn` / `cơ` / `xương` / `dải`) và đúng chiều `trái` / `phải` so với nhãn tiếng Anh trong `atlas.json` — kể cả ở những part mà `atlas.json` đang xếp nhầm `system` (ví dụ `Left iliotibial tract` dịch đúng là *"dải chậu-chày bên trái"*, `Left flexor pollicis brevis` dịch khớp với tên tiếng Anh là *"cơ gấp ngón cái ngắn trái"* nên lỗi gốc ở `FJ1469`/`FJ1469M` là nhãn tiếng Anh bị đảo với mesh 3D).

---

## 7. Kết quả Lớp 5 — Đối chiếu Giáo trình Giải phẫu người ĐH Y Hà Nội 2025
- Đã đối chiếu toàn bộ 134 dòng gắn cờ với `.local-sources/hmu-2025-glossary.jsonl` (3,511 mục từ).
- Số dòng gắn cờ khớp được trích dẫn trực tiếp từ HMU 2025: **20/134** dòng (riêng nhóm `CRITICAL_WRONG_SYSTEM`: **0/0** part có trích dẫn chương/trang trực tiếp; phần còn lại là các cấu trúc chi tiết hơn mục lục sách như tên các nhánh sụn thanh quản/cơ nhú/phân thùy Couinaud).
- Một số căn cứ tiêu biểu từ YHN 2025:
  - `iliotibial tract` (`dải chậu chày`): nằm trong chương *Giải phẫu chi dưới* (nhóm mạc/cân cơ vùng đùi), không thuộc chương *Xương*.
  - `fibularis brevis/longus`, `tibialis anterior/posterior`, `subscapularis`, `levator scapulae`: nằm trong các chương *Cơ chi trên / Cơ chi dưới*.
  - `cricoid cartilage`, `thyroid cartilage`, `arytenoid cartilage`, `major alar cartilage`: thuộc chương *Hệ hô hấp* (Thanh quản, Mũi).
  - `third ventricle`, `fourth ventricle`, `lateral ventricle`: thuộc chương *Hệ thần kinh* (Não thất).
  - `lacrimal bone`, `inferior nasal concha`: thuộc chương *Xương đầu mặt cổ*.
  - `tensor fasciae latae`: thuộc chương *Cơ chi dưới*.

---

## 8. Nhật ký áp bản vá & đối chiếu sau chỉnh sửa (`ATLAS_ANATOMY_FIX_LOG.json`)

- **SHA-256 trước vá:** `c359f4bcd2cba90b7411d66d5e9fc04dc81294d46cd5c1e8b212c824f2e5bbee`
- **SHA-256 sau vá:** `dc5c2fa7dd8472ebbc9c248b54869ebf923c66d4070b137a552ce4862e3f9826`
- **Nhật ký chi tiết:** `docs/en-vi/ATLAS_ANATOMY_FIX_LOG.json`

### 8.1. Bảng phân bố 15 hệ Trước vs Sau khi vá

| Hệ (`system`) | Trước vá | Sau vá | Chênh lệch |
|---|---:|---:|---:|
| `arterial` | 639 | 639 | 0 |
| `muscular` | 402 | 413 | +11 |
| `venous` | 404 | 395 | -9 |
| `skeletal` | 296 | 243 | -53 |
| `nervous` | 139 | 146 | +7 |
| `digestive` | 97 | 137 | +40 |
| `respiratory` | 119 | 127 | +8 |
| `connective` | 40 | 50 | +10 |
| `sensory` | 45 | 31 | -14 |
| `cardiac` | 23 | 23 | 0 |
| `reproductive` | 12 | 12 | 0 |
| `urinary` | 6 | 6 | 0 |
| `integumentary` | 5 | 5 | 0 |
| `endocrine` | 4 | 4 | 0 |
| `lymphatic` | 3 | 3 | 0 |
| **Tổng cộng** | **2234** | **2234** | **0** |

### 8.2. Quyết định chi tiết cho 15 cơ vân đặc biệt trong `BORDERLINE_POLICY`

| `part_id` | `concept_id` | Tên tiếng Anh | Hệ cũ | Hệ mới | Quyết định | Lý do |
|---|---|---|---|---|---|---|
| `FJ1450M` | `FMA21930` | External anal sphincter | `muscular` | `muscular` | **KEEP** | BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular. |
| `FJ2543` | `FMA21930` | External anal sphincter | `muscular` | `muscular` | **KEEP** | BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular. |
| `FJ2548` | `FMA21930` | External anal sphincter | `muscular` | `muscular` | **KEEP** | BORDERLINE_POLICY (Perineum/pelvic floor): External anal sphincter is striated skeletal pelvic-floor/perineal muscle -> keep in muscular. |
| `FJ2762` | `FMA46733` | Uvular muscle | `muscular` | `digestive` | **MOVE** | BORDERLINE_POLICY (Oral/palatal organ): Uvular muscle is an intrinsic soft-palate muscle belonging to digestive oral cavity -> move to digestive. |
| `FJ2778` | `FMA46581` | Left lateral crico-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Left lateral crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2780` | `FMA46585` | Left oblique arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Left oblique arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2782` | `FMA46578` | Left posterior crico-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Left posterior crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2784` | `FMA46590` | Left thyro-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Left thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2785` | `FMA46590` | Left thyro-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Left thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2796` | `FMA46580` | Right lateral crico-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Right lateral crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2798` | `FMA46584` | Right oblique arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Right oblique arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2800` | `FMA46577` | Right posterior crico-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Right posterior crico-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2802` | `FMA46589` | Right thyro-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Right thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2803` | `FMA46589` | Right thyro-arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Right thyro-arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |
| `FJ2809` | `FMA46582` | Transverse arytenoid | `muscular` | `respiratory` | **MOVE** | BORDERLINE_POLICY (Larynx): Transverse arytenoid is an intrinsic laryngeal muscle -> move to respiratory. |

