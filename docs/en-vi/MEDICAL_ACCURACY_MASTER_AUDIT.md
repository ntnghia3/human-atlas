# Báo cáo Tổng Kiểm toán Độ Chính Xác Y Khoa Toàn Thân (15 Hệ Cơ Quan)

> **Nguồn dữ liệu kiểm toán (100% trong Git):** `public/models/atlas.json`, `public/models/body-0..14.bin`, `data/pro-inspect/index.json`, `data/pro-inspect/curated-muscle-tables.json`, `data/terminology/research/m04b2i/localization-catalog.json`.
> - Sinh tự động bởi: `node scripts/audit-medical-accuracy.mjs`
> - Danh mục kỹ thuật máy đọc (Đợt 2 Blender/Z-Anatomy): `data/audit/medical-upgrade-backlog.json`

## Tóm tắt Điều hành (Executive Summary)

- **Quy mô Atlas:** **2,234** mảnh 3D · **3,432** concepts · **2,288,268** tam giác (tâm hình học: tính từ **100% đỉnh thật** trong `body-*.bin`).
- **Trục mặt phẳng đứng dọc giữa ($X_{mid}$):** **`-0.000702 m`** (tính từ **47** xương trục không phân bên: cột sống/ức/cùng/cụt; quy ước: **Trái = `+X`, Phải = `-X`**).
- **P0 — Lỗi Sai Trái/Phải (Somatic flip / Pair swap):** **0** lỗi đảo bên xương/cơ/thần kinh + **0** cặp đối xứng bị đảo thứ tự X (**52** mục giải phẫu tạng lệch trục tự nhiên như tim/gan/dạ dày & **0** cấu trúc vắt qua đường giữa được tách riêng để duyệt y khoa).
- **P0 — Khuyết Cặp Đối Xứng (15 hệ):** **43** cấu trúc chỉ có 1 bên cần đối xứng/bổ sung (**42** cấu trúc bất đối xứng sinh lý bình thường như thùy giữa phổi phải/nhánh mạch vành/nhánh gan), **25** cặp lệch số mảnh con, **23** cặp chênh lệch số tam giác **`> 2.0×`**.
- **Phân loại hệ cần rà soát:** **23** mảnh có nhãn gán chéo nhóm mô (phần lớn là sụn sườn/sụn thanh quản cần tách vật liệu sụn, đã xử lý trong shader PBR mới).
- **Chất lượng hình học (7 vùng):** **580** mảnh `< 300` tam giác (26.0%) · **156** mảnh phẳng `flatness < 0.12` (7.0%).
- **Độ tin cậy Thuật ngữ & Pro-Inspect:** **841 / 3,432** concepts `VERIFIED` (24.5%) · **2,386** có JSON chi tiết · **819** có dữ liệu YHN 2025 (`structuredFacts`).

## Bảng Tổng quan 15 Hệ Cơ quan (P0 + Độ phủ Giáo trình + Thuật ngữ)

| Hệ cơ quan | Mảnh 3D | Concepts | P0 Khuyết 1 bên | Lệch mảnh L/R | Lệch Tris >2× | Độ phủ cốt lõi (%) | Đạt / Một phần / Thiếu | Thuật ngữ Verified (%) | Pro-Inspect JSON |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: | ---: |
| **Hệ xương** (`skeletal`) | 243 | 529 | 0 | 0 | 0 | **91.7%** | 33 / 0 / 3 | 91 (17.2%) | 357/529 |
| **Khớp / Dây chằng / Mô liên kết** (`connective`) | 50 | 117 | 2 | 0 | 0 | **45.0%** | 9 / 0 / 11 | 31 (26.5%) | 48/117 |
| **Hệ cơ** (`muscular`) | 413 | 713 | 3 | 5 | 2 | **84.7%** | 113 / 1 / 20 | 308 (43.2%) | 585/713 |
| **Hệ thần kinh** (`nervous`) | 146 | 302 | 1 | 0 | 1 | **45.7%** | 16 / 0 / 19 | 85 (28.1%) | 195/302 |
| **Tim** (`cardiac`) | 23 | 90 | 0 | 0 | 1 | **75.0%** | 9 / 0 / 3 | 1 (1.1%) | 60/90 |
| **Động mạch** (`arterial`) | 639 | 825 | 25 | 6 | 6 | **95.0%** | 19 / 0 / 1 | 178 (21.6%) | 545/825 |
| **Tĩnh mạch** (`venous`) | 395 | 378 | 10 | 10 | 8 | **86.7%** | 13 / 0 / 2 | 61 (16.1%) | 263/378 |
| **Hệ bạch huyết** (`lymphatic`) | 3 | 9 | 0 | 0 | 0 | **25.0%** | 2 / 0 / 6 | 2 (22.2%) | 7/9 |
| **Hệ hô hấp** (`respiratory`) | 127 | 132 | 2 | 4 | 3 | **36.4%** | 4 / 0 / 7 | 35 (26.5%) | 115/132 |
| **Hệ tiêu hóa** (`digestive`) | 137 | 192 | 0 | 0 | 1 | **100.0%** | 14 / 0 / 0 | 19 (9.9%) | 118/192 |
| **Hệ tiết niệu** (`urinary`) | 6 | 12 | 0 | 0 | 0 | **83.3%** | 5 / 0 / 1 | 2 (16.7%) | 11/12 |
| **Hệ sinh dục (nam)** (`reproductive`) | 12 | 21 | 0 | 0 | 1 | **75.0%** | 6 / 0 / 2 | 0 (0.0%) | 13/21 |
| **Hệ nội tiết** (`endocrine`) | 4 | 8 | 0 | 0 | 0 | **71.4%** | 5 / 0 / 2 | 1 (12.5%) | 6/8 |
| **Cơ quan giác quan** (`sensory`) | 31 | 86 | 0 | 0 | 0 | **45.0%** | 4 / 1 / 5 | 24 (27.9%) | 58/86 |
| **Bề mặt cơ thể (da)** (`integumentary`) | 5 | 18 | 0 | 0 | 0 | **75.0%** | 3 / 0 / 1 | 3 (16.7%) | 5/18 |

---

## 1. Kiểm toán P0 — Sai Trái/Phải theo Tọa Độ 3D Thật (Laterality Geometry)

- Đã quét **1,739** mảnh có nhãn `left` hoặc `right` (ngưỡng cảnh báo lệch tâm hình học: `> 5.0 mm` sang bên đối diện tính từ $X_{mid} = -0.000702\text{ m}$).
- **P0 — Đảo bên trực tiếp (somatic, không vắt đường giữa):** **0** mảnh.
- **P0 — Cặp Trái/Phải đảo thứ tự X (`meanX(left) < meanX(right)`):** **0** cặp.

### 1C. Tạng lệch trục sinh lý & vắt đường giữa cần duyệt y khoa (52 mục)

> Ghi chú y khoa: Tim nằm lệch trái (`+X`), gan nằm lệch phải (`-X`), một số nhánh mạch vành/cửa/vị mạc nối xuất phát từ bên này và vòng sang bên đối diện nên tâm hình học nằm lệch phía so với $X_{mid}$ cơ thể là **bình thường về mặt giải phẫu**; tuy nhiên các mục dưới đây vẫn được liệt kê để chuyên gia xác nhận lại nhãn.

| Loại | Part ID | Hệ | Nhãn | Tên tiếng Anh | Tâm X (m) | Vắt qua $X_{mid}$ |
| :--- | :--- | :--- | :---: | :--- | ---: | :---: |
| Tạng lệch trục | `FJ1874` | `arterial` | left | Left lobe branch of left hepatic artery | -0.0233 | Không |
| Vắt giữa | `FJ1883` | `digestive` | left | Caudate lobe tributary of left hepatic biliary tree | -0.0059 | Có |
| Vắt giữa | `FJ2404` | `venous` | left | Left portal vein | -0.02 | Có |
| Tạng lệch trục | `FJ2419` | `cardiac` | right | Anterior papillary muscle of right ventricle | 0.028 | Không |
| Vắt giữa | `FJ2423` | `cardiac` | right | Cavity of right ventricle | 0.0191 | Có |
| Tạng lệch trục | `FJ2430` | `cardiac` | right | Posterior papillary muscle of right ventricle | 0.0207 | Không |
| Tạng lệch trục | `FJ2431` | `cardiac` | right | Right posterior cusp of aortic valve | 0.0139 | Không |
| Tạng lệch trục | `FJ2434` | `cardiac` | right | Right anterior cusp of pulmonary valve | 0.0175 | Không |
| Tạng lệch trục | `FJ2437` | `cardiac` | right | Septal papillary muscle of right ventricle | 0.0207 | Không |
| Tạng lệch trục | `FJ2667` | `arterial` | right | Marginal branch of right coronary artery | 0.0248 | Không |
| Tạng lệch trục | `FJ2668` | `arterial` | right | Marginal branch of right coronary artery | 0.0303 | Không |
| Tạng lệch trục | `FJ2670` | `arterial` | right | Right conus artery | 0.0172 | Không |
| Tạng lệch trục | `FJ2671` | `arterial` | right | First anterior ventricular branch of right coronary artery | 0.0117 | Không |
| Vắt giữa | `FJ2672` | `arterial` | right | Marginal branch of right coronary artery | 0.0055 | Có |
| Tạng lệch trục | `FJ2673` | `arterial` | right | First anterior ventricular branch of right coronary artery | 0.0237 | Không |
| Tạng lệch trục | `FJ2674` | `arterial` | right | Marginal branch of right coronary artery | 0.0093 | Không |
| Tạng lệch trục | `FJ2676` | `arterial` | right | Right conus artery | 0.0253 | Không |
| Tạng lệch trục | `FJ2677` | `arterial` | right | First anterior ventricular branch of right coronary artery | 0.0276 | Không |
| Vắt giữa | `FJ2692` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0356 | Có |
| Vắt giữa | `FJ2693` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0279 | Có |
| Tạng lệch trục | `FJ2694` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0259 | Không |
| Tạng lệch trục | `FJ2695` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.042 | Không |
| Tạng lệch trục | `FJ2696` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0239 | Không |
| Tạng lệch trục | `FJ2697` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.04 | Không |
| Tạng lệch trục | `FJ2698` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0425 | Không |
| Tạng lệch trục | `FJ2699` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0641 | Không |
| Tạng lệch trục | `FJ2700` | `arterial` | right | Posterior interventricular branch of right coronary artery | 0.0586 | Không |
| Tạng lệch trục | `FJ2714` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.048 | Không |
| Tạng lệch trục | `FJ2715` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0711 | Không |
| Tạng lệch trục | `FJ2716` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0696 | Không |
| Tạng lệch trục | `FJ2717` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0341 | Không |
| Tạng lệch trục | `FJ2718` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0418 | Không |
| Tạng lệch trục | `FJ2719` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.045 | Không |
| Tạng lệch trục | `FJ2720` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0592 | Không |
| Tạng lệch trục | `FJ2721` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0671 | Không |
| Tạng lệch trục | `FJ2722` | `arterial` | right | First posterior ventricular branch of right coronary artery | 0.0622 | Không |
| Vắt giữa | `FJ2727` | `venous` | right | Right marginal vein | 0.013 | Có |
| Tạng lệch trục | `FJ2729` | `venous` | right | Right marginal vein | 0.0211 | Không |
| Tạng lệch trục | `FJ2735` | `arterial` | right | First septal branch of right posterior interventricular artery | 0.0119 | Không |
| Tạng lệch trục | `FJ2736` | `arterial` | right | Second septal branch of right posterior interventricular artery | 0.0272 | Không |
| Vắt giữa | `FJ3077` | `arterial` | left | Caudate lobe branch of left hepatic artery | -0.0064 | Có |
| Vắt giữa | `FJ3094` | `digestive` | left | Left duct of caudate lobe of liver | -0.0059 | Có |
| Vắt giữa | `FJ3095` | `arterial` | left | Trunk of left hepatic artery | -0.0101 | Có |
| Vắt giữa | `FJ3096` | `digestive` | left | Left hepatic duct | -0.0129 | Có |
| Vắt giữa | `FJ3102` | `venous` | left | Trunk of left portal vein | -0.0088 | Có |
| ... | *Xem đầy đủ 52 mục trong `data/audit/medical-upgrade-backlog.json`* | | | | | |

### 1D. Kiểm tra Gán chéo hệ / nhóm mô (23 mảnh)

| Mức | Part ID | Hệ hiện tại | Nhóm chuẩn | Tên tiếng Anh | Ghi chú |
| :---: | :--- | :--- | :--- | :--- | :--- |
| P2 | `FJ2440` | `respiratory` | `respiratory / connective-cartilage` | Cricoid cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2556` | `respiratory` | `respiratory / connective-cartilage` | Left lateral nasal cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2557` | `respiratory` | `respiratory / connective-cartilage` | Septal nasal cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2558` | `respiratory` | `respiratory / connective-cartilage` | Right lateral nasal cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2769` | `respiratory` | `respiratory / connective-cartilage` | Cricoid cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2770` | `respiratory` | `respiratory / connective-cartilage` | Epiglottis | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2775` | `respiratory` | `respiratory / connective-cartilage` | Left arytenoid cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2792` | `respiratory` | `respiratory / connective-cartilage` | Right arytenoid cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ2808` | `respiratory` | `respiratory / connective-cartilage` | Thyroid cartilage | Sụn thanh quản/mũi nằm trong hệ hô hấp (đã tách shader sụn riêng). |
| P2 | `FJ3239` | `skeletal` | `connective / skeletal-cartilage` | Left first costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3242` | `skeletal` | `connective / skeletal-cartilage` | Left second costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3245` | `skeletal` | `connective / skeletal-cartilage` | Left third costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3248` | `skeletal` | `connective / skeletal-cartilage` | Left fourth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3251` | `skeletal` | `connective / skeletal-cartilage` | Left fifth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3254` | `skeletal` | `connective / skeletal-cartilage` | Left sixth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3255` | `skeletal` | `connective / skeletal-cartilage` | Left seventh costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3333` | `skeletal` | `connective / skeletal-cartilage` | Right first costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3335` | `skeletal` | `connective / skeletal-cartilage` | Right second costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3337` | `skeletal` | `connective / skeletal-cartilage` | Right third costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3339` | `skeletal` | `connective / skeletal-cartilage` | Right fourth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3341` | `skeletal` | `connective / skeletal-cartilage` | Right fifth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3343` | `skeletal` | `connective / skeletal-cartilage` | Right sixth costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |
| P2 | `FJ3345` | `skeletal` | `connective / skeletal-cartilage` | Right seventh costal cartilage | Sụn sườn đang nằm trong hệ xương (cần tách material/nhóm sụn riêng). |

---

## 2. Kiểm toán P0 — Khuyết Cặp Đối Xứng trên cả 15 Hệ

### 2A. Cấu trúc đối xứng bị thiếu 1 bên — P0 (43 cấu trúc)

| Hệ | Cấu trúc (EN) | Tên VI | Có bên | Thiếu bên | Số mảnh | Tam giác | Part IDs |
| :--- | :--- | :--- | :---: | :---: | ---: | ---: | :--- |
| `arterial` | Left superior segmental artery | Động mạch phân thuỳ trên trái | Trái | **Phải** | 7 | 1,744 | `FJ2888, FJ2889, FJ2890, FJ2891, FJ2893, FJ2894, FJ2895` |
| `arterial` | Left posterior basal segmental artery | động mạch phân thùy đáy sau trái | Trái | **Phải** | 6 | 1,590 | `FJ2881, FJ2892, FJ2903, FJ2914, FJ2919, FJ2920` |
| `arterial` | Lateral branch of right lateral basal segmental artery | nhánh ngoài động mạch phân thùy đáy bên phải | Phải | **Trái** | 4 | 1,098 | `FJ3004, FJ3005, FJ3006, FJ3007` |
| `arterial` | Apical part of right posterior segmental artery | phần đỉnh động mạch phân thùy sau phải | Phải | **Trái** | 3 | 1,014 | `FJ2968, FJ2969, FJ3018` |
| `arterial` | Superior branch of right superior segmental artery | nhánh trên động mạch phân thùy trên phải | Phải | **Trái** | 3 | 976 | `FJ2997, FJ2998, FJ2999` |
| `arterial` | Anterior part of right apical segmental artery | phần trước động mạch phân thùy đỉnh phải | Phải | **Trái** | 4 | 974 | `FJ2978, FJ2989, FJ3000, FJ3011` |
| `arterial` | Apical part of right apical segmental artery | phần đỉnh động mạch phân thùy đỉnh phải | Phải | **Trái** | 4 | 956 | `FJ2967, FJ3015, FJ3016, FJ3017` |
| `arterial` | Medial branch of right superior segmental artery | nhánh trong động mạch phân thùy trên phải | Phải | **Trái** | 3 | 914 | `FJ2994, FJ2995, FJ2996` |
| `arterial` | Left apical segmental artery | Động mạch phân thuỳ đỉnh trái | Trái | **Phải** | 4 | 906 | `FJ2915, FJ2916, FJ2917, FJ2918` |
| `arterial` | Left lateral basal segmental artery | Động mạch phân thuỳ đáy bên trái | Trái | **Phải** | 4 | 860 | `FJ2882, FJ2921, FJ2922, FJ2923` |
| `arterial` | Posterior part of right posterior segmental artery | phần sau động mạch phân thùy sau phải | Phải | **Trái** | 3 | 758 | `FJ2970, FJ2971, FJ2972` |
| `arterial` | Left anterior basal segmental artery | Động mạch phân thuỳ đáy trước trái | Trái | **Phải** | 3 | 752 | `FJ2883, FJ2886, FJ2887` |
| `arterial` | Laterobasal branch of right posterior basal segmental artery | nhánh đáy bên động mạch phân thùy đáy sau phải | Phải | **Trái** | 2 | 744 | `FJ3013, FJ3014` |
| `arterial` | Posterior branch of right anterior segmental artery | nhánh sau động mạch phân thùy trước phải | Phải | **Trái** | 3 | 716 | `FJ2974, FJ2980, FJ2981` |
| `arterial` | Left medial basal segmental artery | Động mạch phân thuỳ đáy giữa trái | Trái | **Phải** | 2 | 650 | `FJ2884, FJ2885` |
| `arterial` | Left posterior segmental artery | Động mạch phân thuỳ sau trái | Trái | **Phải** | 3 | 638 | `FJ2911, FJ2912, FJ2913` |
| `arterial` | Anterior branch of right anterior segmental artery | nhánh trước động mạch phân thùy trước phải | Phải | **Trái** | 4 | 596 | `FJ2975, FJ2976, FJ2977, FJ2979` |
| `arterial` | Lateral branch of right superior segmental artery | nhánh ngoài động mạch phân thùy trên phải | Phải | **Trái** | 3 | 520 | `FJ2991, FJ2992, FJ2993` |
| `arterial` | Right upper lobar artery | động mạch thùy trên phải | Phải | **Trái** | 1 | 400 | `FJ2973` |
| `arterial` | Basal branch of right anterior basal segmental artery | nhánh đáy động mạch phân thùy đáy trước phải | Phải | **Trái** | 2 | 384 | `FJ3002, FJ3003` |
| `arterial` | Lateral branch of right anterior basal segmental artery | nhánh ngoài động mạch phân thùy đáy trước phải | Phải | **Trái** | 1 | 382 | `FJ3001` |
| `arterial` | Mediobasal branch of right posterior basal segmental artery | nhánh đáy giữa động mạch phân thùy đáy sau phải | Phải | **Trái** | 2 | 322 | `FJ3008, FJ3012` |
| `arterial` | Accessory subsuperior branch of right posterior basal segmental artery | nhánh phụ dưới đỉnh động mạch phân thùy đáy sau phải | Phải | **Trái** | 2 | 206 | `FJ3009, FJ3010` |
| `arterial` | Medial proper palmar digital artery of right middle finger | động mạch gan ngón tay riêng trong của ngón giữa phải | Phải | **Trái** | 1 | 180 | `FJ2367` |
| `arterial` | Medial proper palmar digital artery of right ring finger | động mạch gan ngón tay riêng trong của ngón áp út phải | Phải | **Trái** | 1 | 158 | `FJ2369` |
| `connective` | Tendon of right levator palpebrae superioris | gân cơ nâng mi trên phải | Phải | **Trái** | 1 | 1,674 | `FJ1343` |
| `connective` | Right intermediate tendon | Gân trung gian phải | Phải | **Trái** | 1 | 448 | `FJ1581` |
| `muscular` | Superior oblique part of left longus colli | phần chéo trên cơ dài cổ trái | Trái | **Phải** | 1 | 950 | `FJ1600` |
| `muscular` | Vertical intermediate part of left longus colli | phần thẳng cơ dài cổ trái | Trái | **Phải** | 1 | 660 | `FJ1601` |
| `muscular` | Inferior oblique part of left longus colli | phần chéo dưới cơ dài cổ trái | Trái | **Phải** | 1 | 498 | `FJ1557` |
| `nervous` | Left stria terminalis | Vân tận cùng trái | Trái | **Phải** | 1 | 648 | `FJ1778` |
| `respiratory` | Left main bronchus | Phế quản chính trái | Trái | **Phải** | 1 | 2,594 | `FJ2450` |
| `respiratory` | Right main bronchus proper | phế quản chính phải riêng | Phải | **Trái** | 1 | 2,346 | `FJ2539` |
| `venous` | Posterior vein of left ventricle | tĩnh mạch sau thất trái | Trái | **Phải** | 10 | 3,270 | `FJ2701, FJ2702, FJ2706, FJ2707, FJ2708, FJ2709, FJ2710, FJ2711, FJ2712, FJ2713` |
| `venous` | Left apical segmental vein | tĩnh mạch phân thùy đỉnh trái | Trái | **Phải** | 7 | 1,344 | `FJ2936, FJ2947, FJ2958, FJ2961, FJ2962, FJ2963, FJ2964` |
| `venous` | Right superior segmental vein | tĩnh mạch phân thùy trên phải | Phải | **Trái** | 6 | 1,164 | `FJ3050, FJ3051, FJ3052, FJ3063, FJ3065, FJ3066` |
| `venous` | Right internal thoracic vein | tĩnh mạch ngực trong phải | Phải | **Trái** | 1 | 668 | `FJ1993` |
| `venous` | Apical part of right apical segmental vein | phần đỉnh tĩnh mạch phân thùy đỉnh phải | Phải | **Trái** | 3 | 532 | `FJ3064, FJ3067, FJ3068` |
| `venous` | Anterior part of right apical segmental vein | phần trước tĩnh mạch phân thùy đỉnh phải | Phải | **Trái** | 2 | 366 | `FJ3042, FJ3053` |
| `venous` | Superior part of right anterior segmental vein | phần trên tĩnh mạch phân thùy trước phải | Phải | **Trái** | 1 | 298 | `FJ3027` |
| `venous` | Right medial basal segmental vein | tĩnh mạch phân thùy đáy giữa phải | Phải | **Trái** | 2 | 286 | `FJ3054, FJ3055` |
| `venous` | Trunk of right apical segmental vein | thân tĩnh mạch phân thùy đỉnh phải | Phải | **Trái** | 1 | 264 | `FJ3031` |
| `venous` | Inferior part of right anterior segmental vein | phần dưới tĩnh mạch phân thùy trước phải | Phải | **Trái** | 1 | 252 | `FJ3021` |

### 2B. Cặp lệch số lượng mảnh con L/R (25 cặp)

| Hệ | Cấu trúc | Số mảnh (T / P) | Tam giác (T / P) |
| :--- | :--- | :---: | :---: |
| `arterial` | (L/R) anterior segmental artery | 8 / 2 | 2,400 / 564 |
| `arterial` | (L/R) lobe branch of left hepatic artery | 1 / 2 | 482 / 900 |
| `arterial` | Caudate lobe branch of (L/R) hepatic artery | 1 / 2 | 344 / 704 |
| `arterial` | Posterior segmental branch of (L/R) renal artery | 2 / 1 | 766 / 474 |
| `arterial` | Ureteric segment of (L/R) renal artery | 1 / 2 | 514 / 582 |
| `arterial` | (L/R) inferior phrenic artery | 7 / 8 | 2,412 / 2,624 |
| `muscular` | (L/R) coccygeus | 2 / 1 | 2,772 / 1,396 |
| `muscular` | (L/R) iliococcygeus | 2 / 1 | 4,098 / 1,812 |
| `muscular` | (L/R) pubococcygeus | 2 / 1 | 3,458 / 1,906 |
| `muscular` | (L/R) puborectalis | 2 / 1 | 3,854 / 2,172 |
| `muscular` | (L/R) digastric | 3 / 2 | 1,578 / 1,350 |
| `respiratory` | (L/R) posterior segmental bronchial tree | 3 / 6 | 416 / 1,980 |
| `respiratory` | (L/R) apical segmental bronchial tree | 6 / 8 | 990 / 2,112 |
| `respiratory` | (L/R) superior segmental bronchial tree | 7 / 9 | 1,066 / 3,410 |
| `respiratory` | (L/R) anterior segmental bronchial tree | 8 / 7 | 1,474 / 2,686 |
| `venous` | (L/R) posterior basal segmental vein | 4 / 9 | 776 / 1,712 |
| `venous` | (L/R) posterior segmental vein | 10 / 7 | 2,240 / 1,418 |
| `venous` | (L/R) internal iliac vein | 3 / 6 | 546 / 950 |
| `venous` | (L/R) external iliac vein | 4 / 1 | 1,044 / 594 |
| `venous` | (L/R) inferior pulmonary vein | 3 / 1 | 1,156 / 196 |
| `venous` | (L/R) anterior basal segmental vein | 4 / 2 | 882 / 554 |
| `venous` | (L/R) colic vein | 3 / 1 | 844 / 992 |
| `venous` | (L/R) fibular vein | 3 / 2 | 2,920 / 2,688 |
| `venous` | (L/R) superior pulmonary vein | 2 / 1 | 862 / 324 |
| `venous` | (L/R) anterior segmental vein | 3 / 2 | 728 / 318 |

### 2C. Cặp chênh lệch số tam giác > 2.0× (23 cặp)

| Hệ | Cấu trúc | Mảnh (T / P) | Tam giác (T / P) | Tỷ lệ |
| :--- | :--- | :---: | :---: | ---: |
| `venous` | (L/R) inferior pulmonary vein | 3 / 1 | 1,156 / 196 | **5.90×** |
| `muscular` | (L/R) stylopharyngeus | 1 / 1 | 978 / 5,664 | **5.79×** |
| `arterial` | Trunk of (L/R) coronary artery | 1 / 1 | 204 / 990 | **4.85×** |
| `respiratory` | (L/R) posterior segmental bronchial tree | 3 / 6 | 416 / 1,980 | **4.76×** |
| `arterial` | (L/R) colic artery | 1 / 1 | 180 / 854 | **4.74×** |
| `venous` | (L/R) ascending lumbar vein | 1 / 1 | 1,734 / 388 | **4.47×** |
| `arterial` | (L/R) anterior segmental artery | 8 / 2 | 2,400 / 564 | **4.26×** |
| `arterial` | (L/R) common carotid artery | 1 / 1 | 164 / 688 | **4.20×** |
| `venous` | Trunk of (L/R) portal vein | 1 / 1 | 704 / 206 | **3.42×** |
| `digestive` | (L/R) hepatic duct | 1 / 1 | 736 / 226 | **3.26×** |
| `respiratory` | (L/R) superior segmental bronchial tree | 7 / 9 | 1,066 / 3,410 | **3.20×** |
| `nervous` | (L/R) lateral geniculate body | 1 / 1 | 196 / 604 | **3.08×** |
| `reproductive` | (L/R) epididymis | 1 / 1 | 230 / 76 | **3.03×** |
| `cardiac` | (L/R) posterior cusp of aortic valve | 1 / 1 | 906 / 314 | **2.89×** |
| `venous` | (L/R) superior pulmonary vein | 2 / 1 | 862 / 324 | **2.66×** |
| `venous` | (L/R) anterior segmental vein | 3 / 2 | 728 / 318 | **2.29×** |
| `muscular` | (L/R) iliococcygeus | 2 / 1 | 4,098 / 1,812 | **2.26×** |
| `venous` | (L/R) posterior basal segmental vein | 4 / 9 | 776 / 1,712 | **2.21×** |
| `venous` | (L/R) hepatic vein | 1 / 1 | 884 / 1,936 | **2.19×** |
| `venous` | (L/R) gastric vein | 1 / 1 | 986 / 456 | **2.16×** |
| `respiratory` | (L/R) apical segmental bronchial tree | 6 / 8 | 990 / 2,112 | **2.13×** |
| `arterial` | Caudate lobe branch of (L/R) hepatic artery | 1 / 2 | 344 / 704 | **2.05×** |
| `arterial` | (L/R) gastric artery | 1 / 1 | 904 / 448 | **2.02×** |

*Ghi chú: Đã tách riêng **42** cấu trúc bất đối xứng sinh lý bình thường (thùy giữa phổi phải, nhánh mạch vành, phân thùy/ống mật gan, v.v.) vào `p0Symmetry.normalAsymmetricReview` trong JSON backlog.*

---

## 3. Kiểm toán P1 — Độ phủ Giáo trình Cốt lõi theo từng Hệ (YHN 2025 / TA)

### Hệ xương (`skeletal`) — Độ phủ: **91.7%** (33 đủ / 0 một phần / 3 thiếu trên tổng 36)

**Đang thiếu (3):** Xương sàng (*Ethmoid bone*); Xương cụt (*Coccyx*); Đĩa đệm gian đốt sống (*Intervertebral discs*).

### Khớp / Dây chằng / Mô liên kết (`connective`) — Độ phủ: **45.0%** (9 đủ / 0 một phần / 11 thiếu trên tổng 20)

**Đang thiếu (11):** Đĩa đệm gian đốt sống (*Intervertebral discs*); Dây chằng cột sống (ALL/PLL/vàng) (*Spinal ligaments (ALL/PLL/flavum)*); Bao khớp & dây chằng vai (*Shoulder joint capsule & ligaments*); Dây chằng bên khuỷu / vòng quay (*Elbow collateral & annular ligaments*); Bao khớp & dây chằng chậu–đùi (*Hip capsule & iliofemoral ligament*); Dây chằng chéo trước (ACL) (*Anterior cruciate ligament*); Dây chằng chéo sau (PCL) (*Posterior cruciate ligament*); Dây chằng bên chày / bên mác (MCL/LCL) (*Tibial & fibular collateral ligaments*); Sụn chêm trong & ngoài (*Medial & lateral menisci*); Dây chằng bánh chè (*Patellar ligament*); Dây chằng cổ chân (deltoid/ATFL) (*Ankle ligaments (deltoid/talofibular)*).

### Hệ cơ (`muscular`) — Độ phủ: **84.7%** (113 đủ / 1 một phần / 20 thiếu trên tổng 134)

| Nhóm cơ (YHN 2025) | Tổng | Đủ | Một phần | Thiếu |
| :--- | ---: | ---: | ---: | ---: |
| Thành ngực & hoành | 4 | 4 | 0 | 0 |
| Vùng lưng | 6 | 5 | 0 | 1 |
| Chi trên | 32 | 31 | 0 | 1 |
| Cơ cổ | 45 | 37 | 1 | 7 |
| Chi dưới | 36 | 35 | 0 | 1 |
| Thành bụng | 2 | 1 | 0 | 1 |
| Cơ mặt | 5 | 0 | 0 | 5 |
| Cơ nhai | 4 | 0 | 0 | 4 |

**Đang thiếu (20):** Cơ lưng rộng (*latissimus dorsi*); Cơ vuông gan chân (*quadratus plantae*); Cơ duỗi các ngón chân ngắn (*extensor digitorum brevis*); Cơ chẩm - trán (*occipitofrontalis*); Cơ vòng mắt (*orbicularis oculi*); Cơ vòng miệng (*orbicularis oris*); Cơ mút (*buccinator*); Cơ gò má lớn (*zygomaticus major*); Cơ cắn (*masseter*); Cơ thái dương (*temporalis*); Cơ chân bướm trong (*medial pterygoid*); Cơ chân bướm ngoài (*lateral pterygoid*); Cơ vuông thắt lưng (*quadratus lumborum*); Cơ thẳng bụng (*rectus abdominis*); Cơ chéo bụng trong (*internal oblique*); Cơ ngang bụng (*transversus abdominis*); Cơ hành xốp (*bulbospongiosus*); Cơ ngồi - hang (*ischiocavernosus*); Cơ ngang đáy chậu sâu (*deep transverse perineal muscle*); Cơ thắt niệu đạo ngoài (*external urethral sphincter*).

**Một phần / cần hoàn thiện (1):** Cơ ngang đáy chậu nông (Bị gộp 1 mảnh).

### Hệ thần kinh (`nervous`) — Độ phủ: **45.7%** (16 đủ / 0 một phần / 19 thiếu trên tổng 35)

**Đang thiếu (19):** CN I — Thần kinh khứu giác (*Olfactory nerve (CN I)*); CN VI — Thần kinh vận nhãn ngoài (*Abducent nerve (CN VI)*); CN VII — Thần kinh mặt (*Facial nerve (CN VII)*); CN VIII — Thần kinh tiền đình–ốc tai (*Vestibulocochlear nerve (CN VIII)*); CN IX — Thần kinh thiệt hầu (*Glossopharyngeal nerve (CN IX)*); CN X — Thần kinh lang thang (*Vagus nerve (CN X)*); CN XI — Thần kinh phụ (*Accessory nerve (CN XI)*); CN XII — Thần kinh hạ thiệt (*Hypoglossal nerve (CN XII)*); Thần kinh hoành / đám rối cổ (*Phrenic nerve / cervical plexus*); Đám rối cánh tay (*Brachial plexus*); Thần kinh giữa (*Median nerve*); Thần kinh trụ (*Ulnar nerve*); Thần kinh quay (*Radial nerve*); Thần kinh nách (*Axillary nerve*); Thần kinh đùi (*Femoral nerve*); Thần kinh bịt (*Obturator nerve*); Thần kinh tọa (ngồi) (*Sciatic nerve*); Thần kinh chày (*Tibial nerve*); Thần kinh mác chung (*Common fibular (peroneal) nerve*).

### Tim (`cardiac`) — Độ phủ: **75.0%** (9 đủ / 0 một phần / 3 thiếu trên tổng 12)

**Đang thiếu (3):** Vách liên thất / liên nhĩ (*Interventricular / interatrial septum*); Màng ngoài tim (ngoại tâm mạc) (*Pericardium*); Hệ dẫn truyền tim (nút SA/AV, bó His) (*Cardiac conduction system*).

### Động mạch (`arterial`) — Độ phủ: **95.0%** (19 đủ / 0 một phần / 1 thiếu trên tổng 20)

**Đang thiếu (1):** ĐM cảnh ngoài (T/P) (*External carotid artery*).

### Tĩnh mạch (`venous`) — Độ phủ: **86.7%** (13 đủ / 0 một phần / 2 thiếu trên tổng 15)

**Đang thiếu (2):** TM cảnh ngoài (T/P) (*External jugular vein*); Xoang TM màng cứng (*Dural venous sinuses*).

### Hệ bạch huyết (`lymphatic`) — Độ phủ: **25.0%** (2 đủ / 0 một phần / 6 thiếu trên tổng 8)

**Đang thiếu (6):** Ống ngực (*Thoracic duct*); Ống bạch huyết phải (*Right lymphatic duct*); Chuỗi hạch cổ (*Cervical lymph nodes*); Hạch nách (*Axillary lymph nodes*); Hạch bẹn (*Inguinal lymph nodes*); Hạch trung thất / mạc treo (*Mediastinal / mesenteric lymph nodes*).

### Hệ hô hấp (`respiratory`) — Độ phủ: **36.4%** (4 đủ / 0 một phần / 7 thiếu trên tổng 11)

**Đang thiếu (7):** Hầu (tỵ–khẩu–thanh hầu) (*Pharynx*); Phế quản thùy / phân thùy (*Lobar / segmental bronchi*); Thùy trên phổi phải (*Upper lobe of right lung*); Thùy giữa phổi phải (*Middle lobe of right lung*); Thùy dưới phổi phải (*Lower lobe of right lung*); Phổi trái (thùy trên & dưới) (*Left lung lobes*); Màng phổi (tạng / thành) (*Pleura*).

### Hệ tiêu hóa (`digestive`) — Độ phủ: **100.0%** (14 đủ / 0 một phần / 0 thiếu trên tổng 14)

**Đang thiếu:** Không có mục cốt lõi nào thiếu hoàn toàn.

### Hệ tiết niệu (`urinary`) — Độ phủ: **83.3%** (5 đủ / 0 một phần / 1 thiếu trên tổng 6)

**Đang thiếu (1):** Bể thận & đài thận (*Renal pelvis & calyces*).

### Hệ sinh dục (nam) (`reproductive`) — Độ phủ: **75.0%** (6 đủ / 0 một phần / 2 thiếu trên tổng 8)

**Đang thiếu (2):** Tuyến hành–niệu đạo (Cowper) (*Bulbourethral gland*); Thừng tinh (*Spermatic cord*).

### Hệ nội tiết (`endocrine`) — Độ phủ: **71.4%** (5 đủ / 0 một phần / 2 thiếu trên tổng 7)

**Đang thiếu (2):** Tuyến giáp (*Thyroid gland*); Tuyến cận giáp (*Parathyroid glands*).

### Cơ quan giác quan (`sensory`) — Độ phủ: **45.0%** (4 đủ / 1 một phần / 5 thiếu trên tổng 10)

**Đang thiếu (5):** Tai ngoài / loa tai / ống tai (*External ear / auricle*); Màng nhĩ (*Tympanic membrane*); Xương con tai giữa (búa/đe/bàn đạp) (*Auditory ossicles*); Tai trong (ốc tai / ống bán khuyên / tiền đình) (*Inner ear (cochlea/labyrinth)*); Cơ quan khứu giác / vị giác (*Olfactory / gustatory structures*).

**Một phần / cần hoàn thiện (1):** Mí mắt / sụn mi (Nằm ở hệ khác: connective (4 mảnh)).

### Bề mặt cơ thể (da) (`integumentary`) — Độ phủ: **75.0%** (3 đủ / 0 một phần / 1 thiếu trên tổng 4)

**Đang thiếu (1):** Móng tay / móng chân (*Nails*).

---

## 4. Kiểm toán P1/P2 — Chất lượng Hình học theo 7 Vùng Giải phẫu

| Vùng giải phẫu | Số mảnh | Tổng tam giác | `< 300` tris | Flat `< 0.12` | Cả 2 lỗi | Tổng gắn cờ | Ví dụ mảnh thô nhất |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Đầu–Mặt** | 449 | 566,756 | 85 (18.9%) | 22 (4.9%) | 7 | **100** | Interpeduncular fossa (58t, f=0.61), Interpeduncular fossa (76t, f=0.58), Anterior communicating artery (80t, f=0.2) |
| **Cổ** | 145 | 189,846 | 11 (7.6%) | 9 (6.2%) | 2 | **18** | Left corniculate cartilage (134t, f=0.92), Left common carotid artery (164t, f=0.18), Right cuneiform cartilage (170t, f=0.55) |
| **Ngực** | 416 | 424,782 | 162 (38.9%) | 13 (3.1%) | 3 | **172** | Superior branch of medial segmental artery (64t, f=0.33), Posterior branch of lateral segmental artery (66t, f=0.61), Superior lingular bronchial tree (70t, f=0.56) |
| **Bụng–Chậu** | 394 | 400,792 | 110 (27.9%) | 22 (5.6%) | 8 | **124** | Posterior cecal artery (74t, f=0.33), Right internal iliac vein (74t, f=0.39), Right epididymis (76t, f=0.39) |
| **Lưng–Cột sống** | 245 | 246,246 | 97 (39.6%) | 13 (5.3%) | 0 | **110** | Lateral branch of right superior segmental artery (52t, f=0.27), Left superior segmental bronchial tree (58t, f=0.24), Left lateral basal segmental artery (58t, f=0.26) |
| **Chi trên** | 300 | 199,616 | 76 (25.3%) | 34 (11.3%) | 9 | **101** | Distal phalanx of right ring finger (112t, f=0.53), Proper palmar digital vein of left index finger (126t, f=0.31), Lateral proper palmar digital artery of left little finger (132t, f=0.25) |
| **Chi dưới** | 285 | 260,230 | 39 (13.7%) | 43 (15.1%) | 4 | **78** | Sesamoid bone of right foot (80t, f=0.67), Sesamoid bone of left foot (100t, f=0.7), Middle phalanx of right little toe (136t, f=0.74) |

---

## 5. Kiểm toán Độ Tin Cậy Thuật Ngữ & Hồ sơ Pro-Inspect (`3,432` Concepts)

| Hệ cơ quan | Concepts | `VERIFIED` | `PROV_SOURCED` | `PROV_TRANSLATED` | Có JSON Pro-Inspect | Có YHN 2025 Facts | Surface / Subpart / Textbook | Chưa có JSON |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: | ---: |
| **Hệ xương** (`skeletal`) | 529 | 91 (17.2%) | 38 | 400 | 357 | 188 | 2 / 242 / 113 | 172 |
| **Khớp / Dây chằng / Mô liên kết** (`connective`) | 117 | 31 (26.5%) | 6 | 80 | 48 | 0 | 0 / 48 / 0 | 69 |
| **Hệ cơ** (`muscular`) | 713 | 308 (43.2%) | 10 | 395 | 585 | 397 | 2 / 340 / 243 | 128 |
| **Hệ thần kinh** (`nervous`) | 302 | 85 (28.1%) | 31 | 186 | 195 | 42 | 0 / 180 / 15 | 107 |
| **Tim** (`cardiac`) | 90 | 1 (1.1%) | 9 | 80 | 60 | 3 | 0 / 60 / 0 | 30 |
| **Động mạch** (`arterial`) | 825 | 178 (21.6%) | 46 | 601 | 545 | 65 | 1 / 527 / 17 | 280 |
| **Tĩnh mạch** (`venous`) | 378 | 61 (16.1%) | 32 | 285 | 263 | 52 | 0 / 234 / 29 | 115 |
| **Hệ bạch huyết** (`lymphatic`) | 9 | 2 (22.2%) | 0 | 7 | 7 | 2 | 0 / 6 / 1 | 2 |
| **Hệ hô hấp** (`respiratory`) | 132 | 35 (26.5%) | 4 | 93 | 115 | 20 | 0 / 104 / 11 | 17 |
| **Hệ tiêu hóa** (`digestive`) | 192 | 19 (9.9%) | 15 | 158 | 118 | 19 | 0 / 107 / 11 | 74 |
| **Hệ tiết niệu** (`urinary`) | 12 | 2 (16.7%) | 2 | 8 | 11 | 7 | 0 / 6 / 5 | 1 |
| **Hệ sinh dục (nam)** (`reproductive`) | 21 | 0 (0.0%) | 5 | 16 | 13 | 11 | 0 / 6 / 7 | 8 |
| **Hệ nội tiết** (`endocrine`) | 8 | 1 (12.5%) | 2 | 5 | 6 | 5 | 0 / 3 / 3 | 2 |
| **Cơ quan giác quan** (`sensory`) | 86 | 24 (27.9%) | 11 | 51 | 58 | 7 | 0 / 57 / 1 | 28 |
| **Bề mặt cơ thể (da)** (`integumentary`) | 18 | 3 (16.7%) | 1 | 14 | 5 | 1 | 0 / 5 / 0 | 13 |
| **Tổng cộng (15 hệ)** | **3,432** | **841 (24.5%)** | **212** | **2,379** | **2,386** | **819** | — | **1,046** |
