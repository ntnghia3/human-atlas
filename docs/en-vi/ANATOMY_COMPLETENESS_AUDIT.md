# Báo cáo Kiểm toán Độ đủ & Độ chi tiết Giải phẫu (Anatomy Completeness Audit)

> **Nguồn dữ liệu (100% từ Git, không phụ thuộc `.local-sources/`):**
> - `public/models/atlas.json`
> - `data/pro-inspect/curated-muscle-tables.json` (134 cơ giáo trình Giải phẫu người YHN 2025)
> - `data/terminology/research/m04b2i/localization-catalog.json`
> - Sinh tự động bởi: `node scripts/audit-anatomy-completeness.mjs`

## Tóm tắt Điều hành (Executive Summary)

- **Tổng số mảnh 3D (`atlas.parts`):** **2,234** mảnh thuộc **3,432** khái niệm giải phẫu.
- **Tổng số tam giác:** **2,288,268** (trung bình **1,024** tam giác/mảnh, trung vị **519** tam giác/mảnh).
- **Số mảnh quá thô (`< 300` tam giác):** **580** / 2,234 (26.0%).
- **Số mảnh quá phẳng (tỷ lệ độ dày BB < 0.10):** **86** mảnh (**< 0.15:** **259** mảnh).
- **Hệ Cơ (`muscular`):** **413** mảnh; đối chiếu 134 cơ YHN 2025: **110** đủ cặp trực tiếp, **3** biểu diễn qua cụm cơ thành phần, **0** thiếu 1 bên, **1** bị gộp chung, **20** chưa có mesh riêng.
- **Phát hiện trọng yếu vùng Đầu – Cổ:** Thiếu hoàn toàn **9** nhóm/cơ chuẩn (chủ yếu **cơ mặt** & **cơ nhai**); **cơ dài cổ (`longus colli`)** bị **thiếu hoàn toàn bên Phải**; **cơ trâm–hầu** lệch tam giác **5.8×** giữa 2 bên; **cơ hai bụng** lệch số mảnh (3 Trái / 2 Phải).

---

## Bảng 1 — Thống kê mật độ tam giác & độ phẳng theo 15 hệ cơ quan

*Công thức tỷ lệ độ phẳng bounding box:* `flatness = min(dx, dy, dz) / max(dx, dy, dz)` (giá trị càng gần `0`, lưới càng mỏng/dẹt dạng lá).

| Hệ cơ quan | Số mảnh | Tổng tam giác | Trung bình (tris/mảnh) | Trung vị (tris/mảnh) | Quá thô (`< 300` tris) | Phẳng (`< 0.10`) | Mỏng (`< 0.15`) | Ưu tiên hình học |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| Hệ cơ (`muscular`) | 413 | 688,052 | 1,666 | 824 | 12 (2.9%) | 18 | 84 | Rất cao (thiếu cơ mặt/nhai/bụng/lưng rộng, nhiều mảnh phẳng) |
| Hệ xương (`skeletal`) | 243 | 277,682 | 1,143 | 636 | 35 (14.4%) | 2 | 4 | Trung bình |
| Tim (`cardiac`) | 23 | 42,540 | 1,850 | 1,286 | 0 (0.0%) | 0 | 0 | Trung bình |
| Động mạch (`arterial`) | 639 | 333,798 | 522 | 384 | 224 (35.1%) | 33 | 81 | Cao (nhiều mảnh < 300 tam giác) |
| Tĩnh mạch (`venous`) | 395 | 274,250 | 694 | 372 | 152 (38.5%) | 22 | 61 | Cao (nhiều mảnh < 300 tam giác) |
| Hệ thần kinh (`nervous`) | 146 | 218,600 | 1,497 | 901 | 32 (21.9%) | 1 | 8 | Trung bình |
| Hệ hô hấp (`respiratory`) | 127 | 68,156 | 537 | 292 | 65 (51.2%) | 0 | 2 | Cao (nhiều mảnh < 300 tam giác) |
| Hệ tiêu hóa (`digestive`) | 137 | 151,046 | 1,103 | 466 | 53 (38.7%) | 0 | 2 | Cao (nhiều mảnh < 300 tam giác) |
| Cơ quan giác quan (`sensory`) | 31 | 90,360 | 2,915 | 1,522 | 2 (6.5%) | 1 | 1 | Trung bình |
| Mô liên kết (`connective`) | 50 | 64,386 | 1,288 | 1,238 | 0 (0.0%) | 8 | 14 | Trung bình–Cao (nhiều mảnh dẹt) |
| Hệ tiết niệu (`urinary`) | 6 | 5,100 | 850 | 789 | 1 (16.7%) | 1 | 1 | Trung bình–Cao (nhiều mảnh dẹt) |
| Hệ sinh dục (`reproductive`) | 12 | 6,386 | 532 | 402 | 4 (33.3%) | 0 | 0 | Trung bình |
| Hệ nội tiết (`endocrine`) | 4 | 4,756 | 1,189 | 1,299 | 0 (0.0%) | 0 | 0 | Trung bình |
| Hệ bạch huyết (`lymphatic`) | 3 | 2,794 | 931 | 824 | 0 (0.0%) | 0 | 0 | Trung bình |
| Bề mặt cơ thể (da) (`integumentary`) | 5 | 60,362 | 12,072 | 5,592 | 0 (0.0%) | 0 | 1 | Trung bình |
| **Tổng cộng (15 hệ)** | **2,234** | **2,288,268** | **1,024** | **519** | **580 (26.0%)** | **86** | **259** | — |

---

## Bảng 2 — Kiểm toán riêng nhóm Cơ vùng Đầu – Cổ

### Bảng 2A — Đối chiếu danh sách cơ Đầu – Cổ chuẩn (YHN 2025 / Netter)

| Nhóm cơ | Tên tiếng Việt (YHN 2025) | Tên tiếng Anh | Cặp L/R | Số mảnh (T/P) | Tam giác (T/P) | Flatness nhỏ nhất | Đánh giá |
| :--- | :--- | :--- | :--- | :---: | :---: | ---: | :--- |
| Cơ nông vùng cổ | Cơ bám da cổ | platysma | Đủ cặp L/R | 1 / 1 | 3,500 / 3,914 | 0.83 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ nông vùng cổ | Cơ ức - đòn - chũm | sternocleidomastoid | Đủ cặp L/R | 1 / 1 | 2,248 / 2,274 | 0.30 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trên móng (4) | Cơ hai bụng | digastric | Đủ cặp L/R | 3 / 2 | 1,578 / 1,350 | 0.14 | ⚠️ **Lệch số mảnh (3T / 2P)** |
| Cơ trên móng (4) | Cơ trâm - móng | stylohyoid | Đủ cặp L/R | 1 / 1 | 596 / 576 | 0.50 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trên móng (4) | Cơ hàm - móng | mylohyoid | Đủ cặp L/R | 1 / 1 | 1,278 / 1,334 | 0.66 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trên móng (4) | Cơ cằm - móng | geniohyoid | Đủ cặp L/R | 1 / 1 | 470 / 452 | 0.19 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới móng (4) | Cơ ức - móng | sternohyoid | Đủ cặp L/R | 1 / 1 | 804 / 918 | 0.19 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới móng (4) | Cơ ức - giáp | sternothyroid | Đủ cặp L/R | 1 / 1 | 574 / 620 | 0.17 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới móng (4) | Cơ giáp - móng | thyrohyoid | Đủ cặp L/R | 1 / 1 | 904 / 886 | 0.40 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới móng (4) | Cơ vai - móng | omohyoid | Đủ cặp L/R | 1 / 1 | 1,178 / 1,270 | 0.85 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ bậc thang (3) | Cơ bậc thang trước | scalenus anterior | Đủ cặp L/R | 1 / 1 | 784 / 792 | 0.21 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ bậc thang (3) | Cơ bậc thang giữa | scalenus medius | Đủ cặp L/R | 1 / 1 | 1,266 / 1,332 | 0.14 | 🟡 **Rất mỏng/phẳng** |
| Cơ bậc thang (3) | Cơ bậc thang sau | scalenus posterior | Đủ cặp L/R | 1 / 1 | 1,170 / 1,204 | 0.41 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trước & bên sống cổ | Cơ dài đầu | longus capitis | Đủ cặp L/R | 1 / 1 | 856 / 938 | 0.16 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trước & bên sống cổ | Cơ dài cổ | longus colli | Chỉ có Trái | 3 / 0 | 2,108 / 0 | 0.11 | ⚠️ **Thiếu bên Phải** (chỉ có 1 bên) |
| Cơ trước & bên sống cổ | Cơ thẳng đầu trước | rectus capitis anterior | Đủ cặp L/R | 1 / 1 | 644 / 506 | 0.20 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ trước & bên sống cổ | Cơ thẳng đầu bên | rectus capitis lateralis | Đủ cặp L/R | 1 / 1 | 622 / 552 | 0.61 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ thang (phần xuống) | descending part of trapezius | Đủ cặp L/R | 1 / 1 | 2,622 / 2,618 | 0.56 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ nâng vai | levator scapulae | Đủ cặp L/R | 1 / 1 | 1,316 / 1,314 | 0.38 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ gối đầu | splenius capitis | Đủ cặp L/R | 1 / 1 | 1,716 / 1,716 | 0.30 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ gối cổ | splenius cervicis | Đủ cặp L/R | 1 / 1 | 1,376 / 1,376 | 0.17 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ bán gai đầu | semispinalis capitis | Đủ cặp L/R | 1 / 1 | 1,340 / 1,336 | 0.34 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ bán gai cổ | semispinalis cervicis | Đủ cặp L/R | 1 / 1 | 1,390 / 1,402 | 0.21 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ dài đầu (cực dài) | longissimus capitis | Đủ cặp L/R | 1 / 1 | 792 / 780 | 0.22 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ gáy & vùng cổ sau | Cơ dài cổ (cực dài) | longissimus cervicis | Đủ cặp L/R | 1 / 1 | 912 / 916 | 0.10 | 🟡 **Rất mỏng/phẳng** |
| Cơ gáy & vùng cổ sau | Cơ chậu - sườn cổ | iliocostalis cervicis | Đủ cặp L/R | 1 / 1 | 898 / 902 | 0.28 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới chẩm (4) | Cơ thẳng đầu sau lớn | rectus capitis posterior major | Đủ cặp L/R | 1 / 1 | 926 / 1,002 | 0.54 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới chẩm (4) | Cơ thẳng đầu sau bé | rectus capitis posterior minor | Đủ cặp L/R | 1 / 1 | 710 / 770 | 0.88 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới chẩm (4) | Cơ chéo đầu trên | obliquus capitis superior | Đủ cặp L/R | 1 / 1 | 948 / 958 | 0.27 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ dưới chẩm (4) | Cơ chéo đầu dưới | obliquus capitis inferior | Đủ cặp L/R | 1 / 1 | 684 / 710 | 0.79 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ hầu (Pharyngeal) | Cơ khít hầu trên | superior pharyngeal constrictor | Đủ cặp L/R | 1 / 1 | 3,378 / 3,418 | 0.61 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ hầu (Pharyngeal) | Cơ khít hầu giữa | middle pharyngeal constrictor | Đủ cặp L/R | 1 / 1 | 2,536 / 2,508 | 0.46 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ hầu (Pharyngeal) | Cơ khít hầu dưới | inferior pharyngeal constrictor | Đủ cặp L/R | 1 / 1 | 2,178 / 2,216 | 0.27 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ hầu (Pharyngeal) | Cơ trâm - hầu | stylopharyngeus | Đủ cặp L/R | 1 / 1 | 978 / 5,664 | 0.36 | ⚠️ **Bất đối xứng L/R (5.8×)** |
| Cơ thanh quản (Laryngeal) | Cơ nhẫn - giáp | cricothyroid | Đủ cặp L/R | 2 / 2 | 4,594 / 3,620 | 0.30 | ✅ Đủ (cần soi độ nét thớ) |
| Cơ thanh quản (Laryngeal) | Cơ thanh âm | vocalis | Đủ cặp L/R | 1 / 1 | 252 / 252 | 0.10 | ⚠️ **Ít tam giác (< 300)** |
| Cơ đầu — Cơ mặt | Cơ chẩm - trán | occipitofrontalis | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ mặt | Cơ vòng mắt | orbicularis oculi | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ mặt | Cơ vòng miệng | orbicularis oris | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ mặt | Cơ mút | buccinator | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ mặt | Cơ gò má lớn | zygomaticus major | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ nhai | Cơ cắn | masseter | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ nhai | Cơ thái dương | temporalis | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ nhai | Cơ chân bướm trong | medial pterygoid | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |
| Cơ đầu — Cơ nhai | Cơ chân bướm ngoài | lateral pterygoid | Thiếu cả 2 bên | 0 / 0 | 0 / 0 | — | ❌ **Thiếu hoàn toàn** |

### Bảng 2B — Danh sách toàn bộ mảnh cơ vùng Cổ hiện có trong `atlas.json`

Tổng số mảnh cơ vùng cổ phát hiện được: **84** mảnh.

| Part ID | Concept ID | Tên tiếng Anh | Tên tiếng Việt | Tam giác | Kích thước BB (mm: W×H×D) | Flatness | Cặp L/R |
| :--- | :--- | :--- | :--- | ---: | :---: | ---: | :--- |
| `FJ1521M` | `FMA33587` | Descending part of left trapezius | phần xuống cơ thang trái | 2,622 | 134×166×93 | 0.56 | Đủ L/R |
| `FJ1521` | `FMA33586` | Descending part of right trapezius | phần xuống cơ thang phải | 2,618 | 134×166×93 | 0.56 | Đủ L/R |
| `FJ1557` | `FMA46288` | Inferior oblique part of left longus colli | phần chéo dưới cơ dài cổ trái | 498 | 21×80×21 | 0.26 | ⚠️ Chỉ T |
| `FJ1524M` | `FMA81753` | Left cervical rotator | cơ xoay cổ trái | 2,246 | 29×111×24 | 0.22 | Đủ L/R |
| `FJ1555` | `FMA46293` | Left digastric | Cơ hai bụng trái | 436 | 10×5×35 | 0.14 | Đủ L/R |
| `FJ1560` | `FMA46293` | Left digastric | Cơ hai bụng trái | 380 | 6×8×7 | 0.78 | Đủ L/R |
| `FJ1578` | `FMA46293` | Left digastric | Cơ hai bụng trái | 762 | 45×63×59 | 0.72 | Đủ L/R |
| `FJ1559` | `FMA46327` | Left geniohyoid | Cơ cằm-móng trái | 470 | 8×14×39 | 0.19 | Đủ L/R |
| `FJ1526M` | `FMA22745` | Left iliocostalis cervicis | Cơ chậu-sườn cổ trái | 898 | 51×180×75 | 0.28 | Đủ L/R |
| `FJ2740` | `FMA46636` | Left inferior pharyngeal constrictor | cơ khít hầu dưới trái | 2,178 | 20×65×17 | 0.27 | Đủ L/R |
| `FJ1532M` | `FMA32541` | Left levator scapulae | Cơ nâng vai trái | 1,316 | 60×159×70 | 0.38 | Đủ L/R |
| `FJ1533M` | `FMA22756` | Left longissimus capitis | Cơ dài đầu trái | 792 | 36×165×44 | 0.22 | Đủ L/R |
| `FJ1534M` | `FMA22758` | Left longissimus cervicis | Cơ dài cổ trái | 912 | 20×196×67 | 0.10 | Đủ L/R |
| `FJ1561` | `FMA46310` | Left longus capitis | Cơ dài đầu trái | 856 | 24×111×18 | 0.16 | Đủ L/R |
| `FJ2742` | `FMA46634` | Left middle pharyngeal constrictor | cơ khít hầu giữa trái | 2,536 | 18×40×32 | 0.46 | Đủ L/R |
| `FJ1562` | `FMA46322` | Left mylohyoid | Cơ hàm-móng trái | 1,278 | 26×24×37 | 0.66 | Đủ L/R |
| `FJ1563` | `FMA32537` | Left obliquus capitis inferior | cơ chéo đầu dưới trái | 684 | 42×33×36 | 0.79 | Đủ L/R |
| `FJ1564` | `FMA32535` | Left obliquus capitis superior | Cơ chéo đầu trên trái | 948 | 14×25×50 | 0.27 | Đủ L/R |
| `FJ1565` | `FMA13349` | Left omohyoid | Cơ vai-móng trái | 1,178 | 93×109×96 | 0.85 | Đủ L/R |
| `FJ1558` | `FMA45740` | Left platysma | Cơ bám da cổ trái | 3,500 | 146×149×124 | 0.83 | Đủ L/R |
| `FJ1566` | `FMA46314` | Left rectus capitis anterior | Cơ thẳng đầu trước trái | 644 | 26×22×10 | 0.40 | Đủ L/R |
| `FJ1569` | `FMA46318` | Left rectus capitis lateralis | Cơ thẳng đầu bên trái | 622 | 14×23×16 | 0.61 | Đủ L/R |
| `FJ1567` | `FMA32531` | Left rectus capitis posterior major | Cơ thẳng đầu sau lớn trái | 926 | 36×48×26 | 0.54 | Đủ L/R |
| `FJ1568` | `FMA32533` | Left rectus capitis posterior minor | Cơ thẳng đầu sau nhỏ trái | 710 | 24×27×26 | 0.90 | Đủ L/R |
| `FJ1570` | `FMA13393` | Left scalenus anterior | cơ bậc thang trước trái | 784 | 34×87×18 | 0.21 | Đủ L/R |
| `FJ1571` | `FMA13391` | Left scalenus medius | Cơ bậc thang giữa trái | 1,266 | 33×105×15 | 0.14 | Đủ L/R |
| `FJ1572` | `FMA13389` | Left scalenus posterior | cơ bậc thang sau trái | 1,170 | 49×62×25 | 0.41 | Đủ L/R |
| `FJ1538M` | `FMA22877` | Left semispinalis capitis | Cơ bán gai-đầu trái | 1,340 | 40×119×54 | 0.34 | Đủ L/R |
| `FJ1539M` | `FMA22875` | Left semispinalis cervicis | Cơ bán gai-cổ trái | 1,390 | 31×149×46 | 0.21 | Đủ L/R |
| `FJ1545M` | `FMA22729` | Left splenius capitis | Cơ gối đầu trái | 1,716 | 63×214×74 | 0.30 | Đủ L/R |
| `FJ1546M` | `FMA22727` | Left splenius cervicis | Cơ gối cổ trái | 1,376 | 43×254×82 | 0.17 | Đủ L/R |
| `FJ1573` | `FMA13409` | Left sternocleidomastoid | Cơ ức-đòn-chũm trái | 2,248 | 61×201×119 | 0.30 | Đủ L/R |
| `FJ1574` | `FMA13347` | Left sternohyoid | Cơ ức-móng trái | 804 | 23×116×30 | 0.19 | Đủ L/R |
| `FJ1575` | `FMA13351` | Left sternothyroid | Cơ ức-giáp trái | 574 | 19×114×45 | 0.17 | Đủ L/R |
| `FJ1576` | `FMA45827` | Left stylohyoid | Cơ trâm móng trái | 596 | 30×60×39 | 0.50 | Đủ L/R |
| `FJ2746` | `FMA46668` | Left stylopharyngeus | Cơ trâm-hầu trái | 978 | 27×54×24 | 0.44 | Đủ L/R |
| `FJ2747` | `FMA46632` | Left superior pharyngeal constrictor | cơ khít hầu trên trái | 3,378 | 33×54×33 | 0.61 | Đủ L/R |
| `FJ1577` | `FMA13353` | Left thyrohyoid | Cơ giáp-móng trái | 904 | 12×31×26 | 0.40 | Đủ L/R |
| `FJ2788` | `FMA46593` | Left vocalis | Cơ thanh âm trái | 252 | 2×1×14 | 0.10 | Đủ L/R |
| `FJ2781` | `FMA46614` | Oblique part of left cricothyroid | phần chéo cơ nhẫn - giáp trái | 2,498 | 8×13×16 | 0.51 | Đủ L/R |
| `FJ2799` | `FMA46613` | Oblique part of right cricothyroid | phần chéo cơ nhẫn - giáp phải | 2,460 | 8×13×16 | 0.51 | Đủ L/R |
| `FJ1524` | `FMA81752` | Right cervical rotator | cơ xoay cổ phải | 2,252 | 29×111×24 | 0.22 | Đủ L/R |
| `FJ1556` | `FMA46292` | Right digastric | Cơ hai bụng phải | 464 | 11×6×35 | 0.18 | Đủ L/R |
| `FJ1579` | `FMA46292` | Right digastric | Cơ hai bụng phải | 886 | 45×62×61 | 0.73 | Đủ L/R |
| `FJ1580` | `FMA46326` | Right geniohyoid | Cơ cằm-móng phải | 452 | 8×14×39 | 0.19 | Đủ L/R |
| `FJ1526` | `FMA22744` | Right iliocostalis cervicis | Cơ chậu-sườn cổ phải | 902 | 51×180×75 | 0.28 | Đủ L/R |
| `FJ2752` | `FMA46635` | Right inferior pharyngeal constrictor | cơ khít hầu dưới phải | 2,216 | 20×65×17 | 0.27 | Đủ L/R |
| `FJ1532` | `FMA32540` | Right levator scapulae | Cơ nâng vai phải | 1,314 | 60×159×70 | 0.38 | Đủ L/R |
| `FJ1533` | `FMA22754` | Right longissimus capitis | Cơ dài đầu phải | 780 | 36×165×44 | 0.22 | Đủ L/R |
| `FJ1534` | `FMA22757` | Right longissimus cervicis | Cơ dài cổ phải | 916 | 20×196×67 | 0.10 | Đủ L/R |
| `FJ1582` | `FMA46309` | Right longus capitis | Cơ dài đầu phải | 938 | 24×111×18 | 0.16 | Đủ L/R |
| `FJ2754` | `FMA46633` | Right middle pharyngeal constrictor | cơ khít hầu giữa phải | 2,508 | 19×40×32 | 0.46 | Đủ L/R |
| `FJ1583` | `FMA46321` | Right mylohyoid | Cơ hàm-móng phải | 1,334 | 26×24×37 | 0.66 | Đủ L/R |
| `FJ1584` | `FMA32536` | Right obliquus capitis inferior | cơ chéo đầu dưới phải | 710 | 39×34×37 | 0.87 | Đủ L/R |
| `FJ1585` | `FMA32534` | Right obliquus capitis superior | Cơ chéo đầu trên phải | 958 | 14×23×51 | 0.27 | Đủ L/R |
| `FJ1586` | `FMA13348` | Right omohyoid | Cơ vai-móng phải | 1,270 | 93×109×96 | 0.85 | Đủ L/R |
| `FJ1587` | `FMA45739` | Right platysma | Cơ bám da cổ phải | 3,914 | 150×149×124 | 0.83 | Đủ L/R |
| `FJ1588` | `FMA46313` | Right rectus capitis anterior | Cơ thẳng đầu trước phải | 506 | 49×21×10 | 0.20 | Đủ L/R |
| `FJ1591` | `FMA46317` | Right rectus capitis lateralis | Cơ thẳng đầu bên phải | 552 | 13×22×16 | 0.61 | Đủ L/R |
| `FJ1589` | `FMA32530` | Right rectus capitis posterior major | Cơ thẳng đầu sau lớn phải | 1,002 | 37×48×26 | 0.54 | Đủ L/R |
| `FJ1590` | `FMA32532` | Right rectus capitis posterior minor | Cơ thẳng đầu sau nhỏ phải | 770 | 24×27×27 | 0.88 | Đủ L/R |
| `FJ1592` | `FMA13392` | Right scalenus anterior | cơ bậc thang trước phải | 792 | 34×87×18 | 0.21 | Đủ L/R |
| `FJ1593` | `FMA13390` | Right scalenus medius | Cơ bậc thang giữa phải | 1,332 | 33×105×15 | 0.14 | Đủ L/R |
| `FJ1594` | `FMA13388` | Right scalenus posterior | cơ bậc thang sau phải | 1,204 | 49×62×25 | 0.41 | Đủ L/R |
| `FJ1538` | `FMA22876` | Right semispinalis capitis | Cơ bán gai-đầu phải | 1,336 | 40×119×54 | 0.34 | Đủ L/R |
| `FJ1539` | `FMA22874` | Right semispinalis cervicis | Cơ bán gai-cổ phải | 1,402 | 31×149×46 | 0.21 | Đủ L/R |
| `FJ1545` | `FMA22728` | Right splenius capitis | Cơ gối đầu phải | 1,716 | 63×214×74 | 0.30 | Đủ L/R |
| `FJ1546` | `FMA22726` | Right splenius cervicis | Cơ gối cổ phải | 1,376 | 43×254×82 | 0.17 | Đủ L/R |
| `FJ1595` | `FMA13408` | Right sternocleidomastoid | Cơ ức-đòn-chũm phải | 2,274 | 124×201×120 | 0.59 | Đủ L/R |
| `FJ1596` | `FMA13346` | Right sternohyoid | Cơ ức-móng phải | 918 | 22×116×30 | 0.19 | Đủ L/R |
| `FJ1597` | `FMA13350` | Right sternothyroid | Cơ ức-giáp phải | 620 | 19×114×45 | 0.17 | Đủ L/R |
| `FJ1598` | `FMA45826` | Right stylohyoid | Cơ trâm móng phải | 576 | 30×60×39 | 0.51 | Đủ L/R |
| `FJ2758` | `FMA46667` | Right stylopharyngeus | Cơ trâm-hầu phải | 5,664 | 28×67×24 | 0.36 | Đủ L/R |
| `FJ2759` | `FMA46631` | Right superior pharyngeal constrictor | cơ khít hầu trên phải | 3,418 | 33×54×33 | 0.61 | Đủ L/R |
| `FJ1599` | `FMA13352` | Right thyrohyoid | Cơ giáp-móng phải | 886 | 38×31×26 | 0.70 | Đủ L/R |
| `FJ2806` | `FMA46592` | Right vocalis | Cơ thanh âm phải | 252 | 2×1×14 | 0.10 | Đủ L/R |
| `FJ1552` | `FMA71309` | set of interspinales cervicis | tập hợp các cơ gian gai cổ | 626 | 8×94×19 | 0.08 | Chưa rõ |
| `FJ1552M` | `FMA71309` | Set of interspinales cervicis | tập hợp các cơ gian gai cổ | 640 | 8×94×19 | 0.08 | Chưa rõ |
| `FJ2783` | `FMA46612` | Straight part of left cricothyroid | phần thẳng cơ nhẫn - giáp trái | 2,096 | 10×10×7 | 0.67 | Đủ L/R |
| `FJ2801` | `FMA46611` | Straight part of right cricothyroid | phần thẳng cơ nhẫn - giáp phải | 1,160 | 22×10×7 | 0.30 | Đủ L/R |
| `FJ1600` | `FMA46284` | Superior oblique part of left longus colli | phần chéo trên cơ dài cổ trái | 950 | 25×67×17 | 0.25 | ⚠️ Chỉ T |
| `FJ1554M` | `FMA33585` | Transverse part of left trapezius | phần ngang cơ thang trái | 1,962 | 167×78×80 | 0.47 | Đủ L/R |
| `FJ1554` | `FMA33584` | Transverse part of right trapezius | phần ngang cơ thang phải | 1,960 | 167×78×80 | 0.47 | Đủ L/R |
| `FJ1601` | `FMA46286` | Vertical intermediate part of left longus colli | phần thẳng cơ dài cổ trái | 660 | 15×138×17 | 0.11 | ⚠️ Chỉ T |

---

## Bảng 3 — Đối chiếu 134 cơ giáo trình YHN 2025 (`curated-muscle-tables.json`) với `atlas.json`

- **Đủ mesh riêng & đối xứng L/R:** **110** cơ
- **Biểu diễn qua cụm cơ thành phần (composite):** **3** cơ
- **Thiếu 1 bên (Trái hoặc Phải):** **0** cơ
- **Bị gộp thành 1 mảnh chung (mất phân tách L/R hoặc nông/sâu):** **1** cơ
- **Chưa có mesh riêng trong `atlas.json`:** **20** cơ

### Danh sách chi tiết các cơ YHN 2025 thiếu mesh riêng / bị gộp / thiếu 1 bên

| Trạng thái | Tên tiếng Việt (YHN 2025) | Tên tiếng Anh | Vùng / Bảng giáo trình (tr.) | Ghi chú đối chiếu `atlas.json` |
| :--- | :--- | :--- | :--- | :--- |
| 🟡 Bị gộp chung | Cơ ngang đáy chậu nông | superficial transverse perineal muscle | Bảng 4. Các cơ của đáy chậu (tr.176) | Bị gộp thành 1 mảnh chung (`FJ1450`: superficial perineal muscle) |
| ❌ Thiếu mesh riêng | Cơ lưng rộng | latissimus dorsi | Bảng 1. Các cơ ở vai và nách (tr.130) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ vuông gan chân | quadratus plantae | Bảng 6. Các cơ vùng gan chân (tr.154) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ duỗi các ngón chân ngắn | extensor digitorum brevis | Các cơ ở mu chân (tr.152) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ chẩm - trán | occipitofrontalis | Bảng 1. Các cơ mặt (tr.157) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ vòng mắt | orbicularis oculi | Bảng 1. Các cơ mặt (tr.157) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ vòng miệng | orbicularis oris | Bảng 1. Các cơ mặt (tr.157) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ mút | buccinator | Bảng 1. Các cơ mặt (tr.157) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ gò má lớn | zygomaticus major | Bảng 1. Các cơ mặt (tr.157) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ cắn | masseter | Các cơ nhai (tr.160) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ thái dương | temporalis | Các cơ nhai (tr.160) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ chân bướm trong | medial pterygoid | Các cơ nhai (tr.160) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ chân bướm ngoài | lateral pterygoid | Các cơ nhai (tr.160) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ vuông thắt lưng | quadratus lumborum | Các cơ thành bụng sau (tr.175) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ thẳng bụng | rectus abdominis | Bảng 3. Các cơ thành bụng trước - bên (tr.170) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ chéo bụng trong | internal oblique | Bảng 3. Các cơ thành bụng trước - bên (tr.170) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ ngang bụng | transversus abdominis | Bảng 3. Các cơ thành bụng trước - bên (tr.170) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ hành xốp | bulbospongiosus | Bảng 4. Các cơ của đáy chậu (tr.176) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ ngồi - hang | ischiocavernosus | Bảng 4. Các cơ của đáy chậu (tr.176) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ ngang đáy chậu sâu | deep transverse perineal muscle | Bảng 4. Các cơ của đáy chậu (tr.176) | Chưa có mesh và chưa có concept riêng |
| ❌ Thiếu mesh riêng | Cơ thắt niệu đạo ngoài | external urethral sphincter | Bảng 4. Các cơ của đáy chậu (tr.176) | Chưa có mesh và chưa có concept riêng |
| 🔵 Cụm cơ thành phần | Cơ tứ đầu đùi | quadriceps femoris | Bảng 2. Các cơ vùng đùi trước (tr.145) | Biểu diễn qua 8 mảnh cơ thành phần (rectus femoris, vastus lateralis, vastus medialis...) |
| 🔵 Cụm cơ thành phần | Cơ dựng sống | erector spinae | Các cơ nội tại của lưng (tr.166) | Biểu diễn qua 18 mảnh cơ thành phần (iliocostalis cervicis, iliocostalis thoracis, iliocostalis lumborum...) |
| 🔵 Cụm cơ thành phần | Cơ nâng hậu môn | levator ani | Các cơ hoành chậu hông (tr.174) | Biểu diễn qua 9 mảnh cơ thành phần (pubococcygeus, iliococcygeus, puborectalis...) |

---

## Bảng 4 — Top 30 ưu tiên nâng cấp lưới 3D (High-LOD & Bổ sung hình học)

| Hạng | Cấu trúc / Vùng (VI & EN) | Hệ | Vấn đề định lượng trong `atlas.json` | Đề xuất hành động |
| ---: | :--- | :--- | :--- | :--- |
| 1 | **Cơ dài cổ (bên Phải)** (Right longus colli) | `muscular` | Chỉ có 3 mảnh bên Trái (`FJ1557`, `FJ1600`, `FJ1601`), thiếu hoàn toàn bên Phải | Đối xứng gương X (Mirror X) từ bên Trái & kiểm tra khớp đốt sống |
| 2 | **Cơ lưng rộng** (Latissimus dorsi) | `muscular` | Thiếu hoàn toàn trong `atlas.json` (cơ nông lớn nhất vùng lưng) | Bổ sung mesh High-LOD cặp Trái/Phải |
| 3 | **Cơ thẳng bụng** (Rectus abdominis) | `muscular` | Thiếu hoàn toàn mesh cơ thành bụng trước trong `atlas.json` | Bổ sung mesh High-LOD cặp Trái/Phải (kèm bao cơ/trẽ gân) |
| 4 | **Cơ chéo bụng trong** (Internal oblique) | `muscular` | Thiếu hoàn toàn mesh riêng (chỉ có cơ chéo bụng ngoài/khái niệm chung) | Bổ sung mesh High-LOD cặp Trái/Phải |
| 5 | **Cơ ngang bụng** (Transversus abdominis) | `muscular` | Thiếu hoàn toàn mesh lớp sâu thành bụng trong `atlas.json` | Bổ sung mesh High-LOD cặp Trái/Phải |
| 6 | **Cơ vuông thắt lưng** (Quadratus lumborum) | `muscular` | Thiếu hoàn toàn mesh thành bụng sau trong `atlas.json` | Bổ sung mesh High-LOD cặp Trái/Phải |
| 7 | **Cơ cắn** (Masseter) | `muscular` | Thiếu hoàn toàn (nhóm cơ nhai chính vùng đầu–mặt) | Bổ sung mesh High-LOD cặp Trái/Phải |
| 8 | **Cơ thái dương** (Temporalis) | `muscular` | Thiếu hoàn toàn (nhóm cơ nhai chính vùng đầu–mặt) | Bổ sung mesh High-LOD cặp Trái/Phải |
| 9 | **Cơ chân bướm trong** (Medial pterygoid) | `muscular` | Thiếu hoàn toàn (nhóm cơ nhai sâu) | Bổ sung mesh cặp Trái/Phải |
| 10 | **Cơ chân bướm ngoài** (Lateral pterygoid) | `muscular` | Thiếu hoàn toàn (nhóm cơ nhai sâu) | Bổ sung mesh cặp Trái/Phải |
| 11 | **Cơ chẩm - trán** (Occipitofrontalis) | `muscular` | Thiếu hoàn toàn (cơ vùng sọ–trán) | Bổ sung mesh cặp bụng trán/chẩm + cân trên sọ |
| 12 | **Cơ vòng mắt** (Orbicularis oculi) | `muscular` | Thiếu hoàn toàn (cơ mặt chính) | Bổ sung mesh cặp Trái/Phải |
| 13 | **Cơ vòng miệng** (Orbicularis oris) | `muscular` | Thiếu hoàn toàn (cơ mặt chính) | Bổ sung mesh vùng môi quanh miệng |
| 14 | **Cơ mút** (Buccinator) | `muscular` | Thiếu hoàn toàn (cơ thành bên khoang miệng) | Bổ sung mesh cặp Trái/Phải |
| 15 | **Cơ gò má lớn** (Zygomaticus major) | `muscular` | Thiếu hoàn toàn (cơ biểu cảm mặt) | Bổ sung mesh cặp Trái/Phải |
| 16 | **Cơ vuông gan chân** (Quadratus plantae) | `muscular` | Thiếu hoàn toàn (lớp giữa gan chân) | Bổ sung mesh cặp Trái/Phải |
| 17 | **Cơ hành xốp** (Bulbospongiosus) | `muscular` | Thiếu hoàn toàn (cơ đáy chậu nông) | Bổ sung mesh High-LOD vùng đáy chậu |
| 18 | **Cơ ngồi - hang** (Ischiocavernosus) | `muscular` | Thiếu hoàn toàn (cơ đáy chậu nông) | Bổ sung mesh cặp Trái/Phải |
| 19 | **Cơ ngang đáy chậu nông & sâu** (Transverse perineal muscles) | `muscular` | Bị gộp thành 1 mảnh `superficial perineal muscle`; thiếu cơ ngang sâu | Tách mesh riêng nông/sâu đúng YHN 2025 |
| 20 | **Cơ thắt niệu đạo ngoài** (External urethral sphincter) | `muscular` | Thiếu hoàn toàn trong `atlas.json` | Bổ sung mesh vòng cơ đáy chậu sâu |
| 21 | **Cơ trâm - hầu (Trái/Phải)** (Stylopharyngeus) | `muscular` | Bất đối xứng lưới nặng: Trái 978 vs Phải 5,664 tam giác | Đồng bộ/thay thế lưới đối xứng L/R High-LOD |
| 22 | **Cơ hai bụng (Trái/Phải)** (Digastric) | `muscular` | Lệch số mảnh: Trái 3 mảnh vs Phải 2 mảnh; cần tách rõ bụng trước/sau & gân trung gian | Chuẩn hóa tách bụng trước–gân trung gian–bụng sau đối xứng |
| 23 | **Cơ thanh âm (Trái/Phải)** (Vocalis) | `muscular` | Quá thô & dẹt: 252 tris, flat=0.10 / 252 tris, flat=0.10 | Thay mesh High-LOD vùng thanh quản (> 1,500 tam giác) |
| 24 | **Cơ quạ - cánh tay** (Coracobrachialis) | `muscular` | Quá thô (< 300 tam giác): 280 tris / 276 tris | Subdivide / thay mesh High-LOD |
| 25 | **Cơ ức - đòn - chũm** (Sternocleidomastoid) | `muscular` | Bề mặt nổi bật vùng cổ, lệch độ dày BB (Trái flat=0.30, Phải flat=0.59); cần tách rõ đầu ức & đầu đòn | Thay mesh High-LOD có rãnh tách đầu ức/đầu đòn rõ nét |
| 26 | **Nhóm 4 cơ dưới móng** (Infrahyoid strap muscles) | `muscular` | Mảnh mỏng dẹt vùng cổ trước (nhỏ nhất 574 tris, flat=0.17) | Tăng mật độ lưới & tách rãnh rõ giữa các dải cơ |
| 27 | **Mạng lưới động mạch nhỏ (< 300 tam giác)** (Small arterial branches) | `arterial` | 224/639 mảnh (35.1%) < 300 tam giác; trung vị 384 tris | Lọc ưu tiên nhánh lâm sàng để thay mesh High-LOD |
| 28 | **Mạng lưới tĩnh mạch nhỏ (< 300 tam giác)** (Small venous tributaries) | `venous` | 152/395 mảnh (38.5%) < 300 tam giác; trung vị 372 tris | Lọc ưu tiên nhánh lâm sàng để thay mesh High-LOD |
| 29 | **Đường dẫn khí / phế quản nhánh nhỏ** (Lower respiratory branches) | `respiratory` | 65/127 mảnh (51.2%) < 300 tam giác; trung vị 292 tris | Lọc ưu tiên nhánh lâm sàng để thay mesh High-LOD |
| 30 | **Xương bàn tay/chân & mảnh xương nhỏ** (Small skeletal bones) | `skeletal` | 35/243 mảnh (14.4%) < 300 tam giác; trung vị 636 tris | Lọc ưu tiên nhánh lâm sàng để thay mesh High-LOD |
