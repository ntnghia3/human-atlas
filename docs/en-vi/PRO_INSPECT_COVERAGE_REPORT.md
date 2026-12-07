# Pro-Inspect 15-System Coverage Report (HMU 2025 + Tier B)

Generated deterministically at `2026-12-07T16:26:02.387Z` from `.local-sources/ocr-cache/`, `.local-sources/hmu-2025-glossary.jsonl`, `public/models/atlas.json`, and `localization-catalog.json` (without re-running OCR).

## Safety Guarantees
- **No fake 3D coordinates:** Single-mesh structures without manual surface painting use `placementStatus: "unplaced"` and omit `faceRegionRle` / `pinLocalPos`.
- **Starter preservation:** All 6 starter files (`FMA24474`, `FMA24475`, `FMA37684`, `FMA37685`, `FMA7088`, `FMA3768`) keep their original `faceRegionRle`, pins, and curated annotations intact.
- **Copyright & bundle safety:** Structured facts and summaries are concise metadata (<= 220 chars) and all JSONs are lazy-loaded outside `dist/assets/index-*.js`.

## Coverage by System (Before vs After)

| System ID | System Name | Total Concepts | Before JSON | After JSON | Coverage % | `surface_mapped` | `subpart_interactive` | `textbook_structured` | With `structuredFacts` | `subpart_mesh` details | `unplaced` landmarks |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `skeletal` | Skeleton | 529 | 2 | 357 | 67.5% | 2 | 242 | 113 | 188 | 3508 | 804 |
| `muscular` | Muscles | 713 | 2 | 585 | 82.0% | 2 | 340 | 243 | 397 | 3905 | 0 |
| `cardiac` | Heart | 90 | 1 | 60 | 66.7% | 0 | 60 | 0 | 3 | 303 | 0 |
| `sensory` | Sensory organs | 86 | 0 | 58 | 67.4% | 0 | 57 | 1 | 7 | 345 | 0 |
| `arterial` | Arteries | 825 | 1 | 545 | 66.1% | 1 | 527 | 17 | 65 | 27515 | 0 |
| `venous` | Veins | 378 | 0 | 263 | 69.6% | 0 | 234 | 29 | 52 | 3020 | 0 |
| `nervous` | Nervous system | 302 | 0 | 195 | 64.6% | 0 | 180 | 15 | 42 | 1558 | 0 |
| `respiratory` | Respiratory | 132 | 0 | 115 | 87.1% | 0 | 104 | 11 | 20 | 3030 | 71 |
| `digestive` | Digestive | 192 | 0 | 118 | 61.5% | 0 | 107 | 11 | 19 | 1196 | 13 |
| `urinary` | Urinary | 12 | 0 | 11 | 91.7% | 0 | 6 | 5 | 7 | 16 | 0 |
| `lymphatic` | Lymphatic | 9 | 0 | 7 | 77.8% | 0 | 6 | 1 | 2 | 13 | 19 |
| `endocrine` | Endocrine | 8 | 0 | 6 | 75.0% | 0 | 3 | 3 | 5 | 14 | 0 |
| `reproductive` | Reproductive | 21 | 0 | 13 | 61.9% | 0 | 6 | 7 | 11 | 12 | 12 |
| `integumentary` | Body surface | 18 | 0 | 5 | 27.8% | 0 | 5 | 0 | 1 | 10 | 0 |
| `connective` | Connective tissue | 117 | 0 | 48 | 41.0% | 0 | 48 | 0 | 0 | 207 | 0 |
| **TOTAL** | **All 15 Systems** | **3432** | **6** | **2386** | **69.5%** | **5** | **1925** | **456** | **819** | **44652** | **919** |

