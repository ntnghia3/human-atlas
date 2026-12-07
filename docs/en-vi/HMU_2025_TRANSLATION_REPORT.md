# Báo cáo Chuẩn hóa & Đối chiếu Thuật ngữ Giải phẫu HMU 2025 (`HMU_2025`) — Chặng 1 đến Chặng 4

**Ngày cập nhật:** 2026-12-07  
**Nguồn sách đối chiếu:** *Giải phẫu người (Dùng cho sinh viên hệ bác sĩ)* — Chủ biên: Nguyễn Văn Huy, Bộ môn Giải phẫu, Trường Đại học Y Hà Nội, NXB Y học, xuất bản lần thứ 3 có sửa chữa (2025, 730 trang, local-only PDF).  
**Trạng thái phát hành chính thức:** `UNRELEASED` (`data/terminology/reviewers.json` = 0 reviewer; `data/terminology/release.json` giữ nguyên `UNRELEASED`).

---

## 1. Tổng hợp Chặng 1 → Chặng 3 (Nguồn, OCR & Làm sạch Glossary)

1. **Chặng 1 — Đăng ký & Kiểm tra pháp lý/biên mục nguồn:**
   - Đăng ký `HMU_2025` trong `data/terminology/sources.json` (`revision: HMU-2025-3E-730P`, `class: vietnamese-authoritative`, `authorityTier: authoritative`, `accessStatus: FULL_ACCESS`, `locatorCapability: PAGE`).
   - Toàn bộ PDF gốc và cache OCR được cô lập trong `.local-sources/` (đã nằm trong `.gitignore`, không commit vào Git).
2. **Chặng 2 & Bước 3.0 — Trích xuất song ngữ Hybrid (Tesseract TSV + VietOCR) & Làm sạch `--extract-only`:**
   - Xử lý **722/730** trang nội dung từ cache OCR cục bộ (`ocr_pages_run: 0`, `failed_pages_count: 0`, `cache_hits: 722`).
   - Bảo toàn cụm từ ghép giải phẫu có gạch ngang (`ống lệ - mũi`, `Phình thắt lưng - cùng`, `Khớp ức - đòn`, `Khớp cùng vai - đòn`, `dây chằng cùng vai - đòn`, `dây chằng quạ - đòn`).
   - Cắt sạch từ nối đầu dòng (`hay`, `hoặc`, `tức`, `tức là`, `là`, `như`, `gọi là`, `còn gọi là`, `và`), chặn dính tiêu đề (`fibrous skeleton of the heart` → `khung sợi của tim`, `external nasal nerve` → `thần kinh mũi ngoài`), loại bỏ nhiễu cột `en` (số La Mã `VII`/`VIII`/`VIH`, ký hiệu `C4 - NI`, `H.1 va H.2`).
   - Hậu kiểm 1 dấu thanh có điều kiện theo ngữ cảnh `en` (giữ `vi_raw` để audit) và gắn cờ `is_context_dependent: true` cho các tiểu mục phụ thuộc cơ quan cha (`head`, `neck`, `body`, `base`, `apex`, `right crus`, `scrotal part`, `preprostatic part`, `pars posterior`, `medial border`...).
   - **Kết quả `hmu-2025-glossary.jsonl`:** **3.511** cặp sạch (**3.202** thuật ngữ `en` duy nhất, **328** ca hậu kiểm, **277** mục `is_context_dependent: true`).

---

## 2. Thống kê Trước vs Sau Chặng 3–4 (Toàn bộ 3.432 Concept Atlas)

| Chỉ tiêu | Trước Chặng 3 | Sau Chặng 3–4 | Ghi chú |
|---|---:|---:|---|
| `VERIFIED` | 841 | **841** | Bất biến (`0` ghi đè, `0` hạ cấp) |
| `PROVISIONAL_SOURCED` | 86 | **212** | **+126** mục khớp trực tiếp an toàn từ `HMU_2025` |
| `PROVISIONAL_TRANSLATED` | 2.505 | **2.379** | Đã sửa trật tự từ, số thứ tự `thứ`, loại `của` thừa |
| `NO_TRANSLATION_AVAILABLE` | 0 | **0** | Phủ 100% 3.432 concept |
| Khớp trực tiếp `HMU_2025` | 0 | **133** | 126 nâng cấp mới + 7 đồng kiểm `PROVISIONAL_SOURCED` |
| Làm sạch vỏ bọc SNOMED (`NATIONAL_BODY_TERMS_2025`) | 0 | **77** | Gọt `Cấu trúc ... (cấu trúc cơ thể)`, giữ raw ở `componentEvidence` |
| Nhãn ALL-CAPS ở nhóm chưa `VERIFIED` | — | **0** | Chuẩn hóa về chữ thường/câu thường (giữ từ viết tắt/La Mã) |
| **Cờ QA tự động (`quality.flaggedRecords`)** | **271** | **0** | `MALFORMED_VIETNAMESE_WORD_ORDER`: 270 → **0**; `DUPLICATED_ANATOMICAL_HEAD`: 3 → **0** |

### Kiểm tra chéo 3 nhóm trọng tâm
- **Hệ Xương (296 part / 698 concept):** `VERIFIED: 120`, `PROVISIONAL_SOURCED: 43` (**13** khớp `HMU_2025`), `PROVISIONAL_TRANSLATED: 535`, cờ QA = **0**.
- **Hệ Cơ (402 part / 775 concept):** `VERIFIED: 312`, `PROVISIONAL_SOURCED: 15` (**11** khớp `HMU_2025`), `PROVISIONAL_TRANSLATED: 448`, cờ QA = **0**.
- **Nội tạng cốt lõi:** `heart` → `Tim` (`HMU_2025` p.202), `liver` → `Gan` (`HMU_2025` p.683), `stomach` → `Dạ dày` (`HMU_2025` p.656), `right lung` / `left lung` (`Phổi phải` / `Phổi trái`, `VERIFIED`), `kidney` (`THẬN`, `VERIFIED`), `right/left kidney` (`thận phải` / `thận trái`), `brain` (`não`), `cerebellum` (`tiểu não`), `brainstem` (`Thân não`, `VERIFIED`), `trachea` (`Khí quản`, `VERIFIED` `HMU2022`).

---

## 3. Quyết định chốt cho 7 `SOURCE_CONFLICT` & 2 `SOURCE_VARIANT`

| Concept ID | English | Nhãn hiển thị chốt | Biến thể giữ lại để tìm kiếm | Xử lý chi tiết |
|---|---|---|---|---|
| `FMA50723` | `vein` | **Tĩnh mạch** | `Tĩnh mạch` | Khớp `HMU_2025` p.204; loại mảnh nhiễu `đình sau` khỏi UI/tìm kiếm (lưu ở `suppressedRawVariants`) |
| `FMA22534` | `extensor digitorum longus` | **Cơ duỗi các ngón chân dài** | `Cơ duỗi các ngón chân dài` | Loại mảnh cụt `các ngón chân dài` khỏi UI/tìm kiếm (lưu ở `suppressedRawVariants`) |
| `FMA24499` | `navicular bone of foot` | **Xương thuyền** | `Xương thuyền`, `Xương ghe` | Đồng nhất `HMU_2025` p.78 & `HMU2022`; giữ `Xương ghe` trong `variants` để tìm kiếm vùng miền |
| `FMA9600` | `prostate` | **Tuyến tiền liệt** | `Tuyến tiền liệt` | Loại câu chú thích `Từ prostatic gland...` khỏi UI/tìm kiếm (lưu ở `suppressedRawVariants`) |
| `FMA16585` | `hip bone` | **Xương chậu** | `Xương chậu`, `Xương hông` | Giữ biến thể vùng miền `Xương hông`, bổ sung `HMU_2025` p.63 |
| `FMA7154` | `head` | **Đầu** | 9 biến thể (`Đầu`, `Chỏm sườn`, ...) | Giữ nguyên |
| `FMA7155` | `neck` | **Cổ** | 6 biến thể (`Cổ`, `Cổ sườn`, ...) | Giữ nguyên |
| `FMA9625` | `stylohyoid` | **Cơ trâm-móng** | `Cơ trâm-móng`, `Cơ trâm - móng`, `Cơ trâm móng` | Giữ nguyên (`SOURCE_VARIANT`) |
| `FMA46472` | `nose` | **Mũi** | `Mũi`, `MŨI` | Giữ nguyên (`SOURCE_VARIANT`), bổ sung `HMU_2025` p.585 |

Ngoài ra, 3 concept `FMA13394` (`scapula`), `FMA13395` (`right scapula`), `FMA13396` (`left scapula`) giữ nguyên hiển thị `VERIFIED` (`Xương vai` / `Xương vai phải` / `Xương vai trái`) và được gắn alias tìm kiếm không hiển thị (`xương bả vai`, `xương bả vai phải`, `xương bả vai trái`) trong `app/terminology.ts`.

---

## 4. Kết quả Kiểm thử, Tìm kiếm & Production Build

- **Kiểm tra tĩnh & Governance (`exit code 0`):**
  - `npm run check` (`tsc --noEmit`) — PASS
  - `node scripts/validate-terminology.mjs` — PASS (`0` errors)
  - `node scripts/test-hmu2025-stage3.mjs` — PASS (bất biến 841 `VERIFIED`, `0` cờ QA, `0` ALL-CAPS non-VERIFIED, `133` khớp `HMU_2025`, tính tất định SHA-256)
  - `npm run test:terminology` — PASS
  - `npm run test:localization` — PASS
  - `npm run test:search-ranking` — PASS
  - `npm run test:m03c` — PASS
  - `npm run test:m04b2i` — PASS
  - `npm run test:m04b2i:final-qa` — PASS
- **Production Build (`npm run build`):**
  - `dist/index.html` (0.62 kB), `dist/assets/index-BsJj61D7.js` (2,028,915 bytes), `dist/assets/terminology-evidence-data-BRQWiumt.js` (6,230,164 bytes).
  - `node scripts/validate-dist-evidence.mjs` — PASS (3,432 records).
- **Kiểm tra HTTP 200 trên `dist/`:**
  - `GET /` → HTTP 200 (627 bytes)
  - `GET /assets/index-BsJj61D7.js` → HTTP 200 (2,028,915 bytes)
  - `GET /assets/terminology-evidence-data-BRQWiumt.js` → HTTP 200 (6,230,164 bytes)
  - Mở evidence của `Trachea` (`FMA7394`, `Khí quản`, nguồn `HMU2022`) và `Heart` (`FMA7088`, `Tim`, nguồn `HMU_2025` p.202) đều trả đầy đủ provenance, không lỗi 404.
- **Kiểm tra tìm kiếm không dấu & xuyên ngôn ngữ trên startup catalog:**
  - `tim` → `FMA7088` (`Tim`)
  - `heart` → `FMA7088` (`Tim`)
  - `than trai` → `FMA7205` (`thận trái`)
  - `xuong vai` → `FMA13394` (`Xương vai`)
  - `xuong ba vai` → `FMA13394` (`Xương vai`)
  - `khi quan` → `FMA7394` (`Khí quản`)
  - `tinh mach` → `FMA50723` (`Tĩnh mạch`)
  - `xuong thuyen` → `FMA23709` (`Xương thuyền` - cổ tay) & `FMA24499` (`Xương thuyền` - cổ chân, trong top 2)
  - `xuong ghe` → `FMA24499` (`Xương thuyền`)
  - `co duoi cac ngon chan dai` → `FMA22534` (`Cơ duỗi các ngón chân dài`)

---

## 5. Hàng đợi Thẩm định Bác sĩ Nội trú (`docs/en-vi/CLINICIAN_REVIEW_QUEUE.csv`)

File [CLINICIAN_REVIEW_QUEUE.csv](file:///d:/Nghia/human-atlas/docs/en-vi/CLINICIAN_REVIEW_QUEUE.csv) (mã hóa UTF-8 có BOM, mở trực tiếp trên Excel không lỗi dấu) gồm **2.615** dòng chia theo 4 tầng ưu tiên:

| Tầng ưu tiên | Số lượng | Nội dung |
|---|---:|---|
| `P1_VERIFIED_DIFF` | **24** | 21 ca `VERIFIED_VS_HMU2025_DIFF` + 4 ca `VERIFIED` ALL-CAPS (`THẬN`, `THÂN ĐỘNG MẠCH PHỔI`, `TĨNH MẠCH CHỦ DƯỚI`, `TĨNH MẠCH CỬA CỦA GAN`) |
| `P2_SKELETAL_UPPER_LIMB` | **72** | Toàn bộ concept Hệ Xương Chi trên còn ở nhóm provisional (phục vụ ra mắt Pilot Pro đầu tiên) |
| `P3_SKELETAL_MUSCULAR_CORE` | **1.231** | Các concept Hệ Xương, Hệ Cơ và Nội tạng cốt lõi còn ở `PROVISIONAL_SOURCED` / `PROVISIONAL_TRANSLATED` |
| `P4_REMAINING_PROVISIONAL` | **1.288** | Phần còn lại (mạch máu, thần kinh, mô liên kết...) rà soát theo đợt sau |
