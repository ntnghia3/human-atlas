# M04B2E-2 Public-Web Multi-Authority Bulk Coverage Report

Status: **PASS — compact public-web evidence retained; blocked and metadata-only sources remain explicit.**

Starting commit: `fca340ea6d7650f589c4a67dad5730e7067514db`.

This is a deterministic, research-only public-web ingestion and matching run. Only whitelisted registry URLs and their official metadata paths were used. No AI translation, majority vote, newest-source winner, automatic conflict adjudication, laterality composition, medical review, production promotion, or UI work was performed.

## 1. Acquisition, access relation, and cache policy

Registry: `docs/en-vi/research/M04B2E2A/M04B2E2A_PUBLIC_SOURCE_ACCESS_REGISTRY.json` (retrieved 2026-09-21).
Local cache: `.local/terminology-source-cache/` — git-ignored: **yes**; full source bodies stored in the repository: **no**.
Each acquisition row records URL, retrieval date, content type, source identity, authority/access-copy relation, deterministic SHA metadata, fetch status, and retained-row count. The repository retains compact matched evidence only.

| Source | Authority metadata | Public/official access | Relation | Content | Fetched | Blocked | Status | Retained rows | SHA scope |
| --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- |
| NVH2008 | [metadata](https://images.xuatbanyhoc.vn/Files/2025-06-30/document-20250630170725501.pdf) | [access](https://www.scribd.com/document/689063262/TU-%C4%90IE-N-GIA-I-PHA-U) | public-access-copy | text/html | yes | no | `FETCHED_COMPACT_EVIDENCE_ONLY` | 36 | `6464f0c04434…` |
| HMU2022 | [metadata](https://phucvu.thuvientphcm.gov.vn/Item/ItemDetail/798605) | [access](https://it.scribd.com/document/989318314/Gi%E1%BA%A3i-Ph%E1%BA%ABu-Ng%C6%B0%E1%BB%9Di-YHN-2022) | public-access-copy | text/html | yes | no | `FETCHED_PUBLIC_ACCESS_NO_NEW_COMPACT_ROWS` | 0 | `d14de3e8e852…` |
| UMP2023_T1 | [metadata](https://library.fpt.edu.vn/SearchBook/Detail?detail_id=20733) | [access](https://www.scribd.com/document/843036645/Gi%E1%BA%A3i-Ph%E1%BA%ABu-H%E1%BB%8Dc-Ch%C6%B0%C6%A1ng-Trinh-y-%C4%90a-Khoa-%C4%90%E1%BB%95i-M%E1%BB%9Bi-T%E1%BA%ADp-1-2023) | public-access-copy | text/html | yes | no | `FETCHED_PUBLIC_ACCESS_IDENTITY_CATALOG_GAP` | 0 | `3dbff50f20d2…` |
| UMP2023_T2 | [metadata](https://lib.hpmu.edu.vn/Catalog/BibInfo.aspx?bib_id=20847) | [access](https://www.scribd.com/document/922950729/giaiphauhocchuongtrinhydakhoadoimoi-tap2-ythuquan) | public-access-copy | text/html | yes | no | `FETCHED_PUBLIC_ACCESS_NO_NEW_COMPACT_ROWS` | 0 | `56137c03ed9c…` |
| MOH2025_BODY_STRUCTURE | [metadata](https://www.ksbtkhanhhoa.vn/VanBan/ChiTiet/8847) | [access](https://syt.daknong.gov.vn/upload/2005704/20250909/03_Phu_luc_01__Danh_muc_Cau_truc_co_the__signed_6ef8a.pdf) | official-authority | application/pdf | no | yes | `ACCESS_BLOCKED_PARSER_CREDITS_OR_TIMEOUT` | 0 | `620e361401ad…` |
| UMP_SYSTEM2023 | [metadata](https://opac.nlv.gov.vn/chi-tiet-tai-lieu/giai-phau-hoc-he-thong-202510224690518142931) | — | metadata-only | metadata-only | no | no | `METADATA_ONLY_NO_PUBLIC_FULLTEXT` | 0 | `086260f8f188…` |
| HMU2004_OFFICIAL_DIGITAL | [metadata](https://opac.huemed-univ.edu.vn/DigitalDocument/Detail?fileId=12506&treeId=-1) | [access](https://opac.huemed-univ.edu.vn/DigitalDocument/Detail?fileId=12506&treeId=-1) | official-authority | text/html | no | no | `ACCESS_NOT_RETAINED_NO_COMPACT_ROWS` | 0 | `bec760b9ed05…` |
| NQQ2012 | — | [access](https://tailieuykhoamienphi.com/pdf-gian-yeu-giai-phau-nguoi-gs-nguyen-quang-quyen/) | public-access-copy | text/html | no | no | `ACCESS_LEAD_NOT_EDITION_PINNED` | 0 | `ab02da6cfb96…` |
| HUE2006 | — | [access](https://www.studocu.vn/vn/document/truong-dai-hoc-y-duoc-dai-hoc-thai-nguyen/giai-phau-hoc/giao-trinh-giai-phau-hoc-he-dieu-duong-hue-2006/143365328) | public-access-copy | text/html | no | no | `PREVIEW_NOT_SUITABLE_FOR_BULK_ROWS` | 0 | `e84709fe866f…` |

The public rendered hosts for NVH2008, HMU2022, UMP2023 Tập 1, and UMP2023 Tập 2 are access copies, not bibliographic authorities. MOH2025 remains blocked at the structured-parser/fetch step; UMP_SYSTEM2023 remains metadata-only; supplemental sources are not used to fabricate rows.

## 2. Existing local source inbox and provenance

Source inbox: `.local/terminology-source-inbox/` — exists: **no**, git-ignored: **yes**.
Files found: **none**. Missing source files are reported below; no records were fabricated.
The run consumed the existing FIPAT TA2 identity corpus, existing authority corpora, and the compact NVH2008 public-web corpus listed above. Missing canonical PDFs do not create records.

## 3. Source coverage and contribution

| Source | Canonical file | File | Repository corpus | Rows emitted | Pages | Unique Vietnamese forms | Exact English concepts | Exact Latin concepts | Eligible Vietnamese concepts | Unique contribution | Authority overlap | Variants | Conflicts | Rejected unsafe mappings |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| FIPAT_TA2 | repository identity baseline | N/A | yes | 7112 | 79 | 0 | 557 | 557 | 0 | 0 | 0 | 0 | 0 | 477 |
| NVH2008 | NVH2008.pdf | MISSING | yes | 64 | 18 | 63 | 55 | 0 | 55 | 47 | 8 | 31 | 1 | 0 |
| MOH2025_BODY_STRUCTURE | MOH2025_BODY_STRUCTURE.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| NETTER_VI | NETTER_VI.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| HMU2022 | HMU2022.pdf | MISSING | yes | 31 | 10 | 31 | 31 | 0 | 31 | 16 | 15 | 17 | 2 | 0 |
| UMP2023_T1 | UMP2023_T1.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| UMP2023_T2 | UMP2023_T2.pdf | MISSING | yes | 12 | 6 | 12 | 12 | 0 | 12 | 1 | 11 | 3 | 2 | 0 |
| UMP_SYSTEM2023 | UMP_SYSTEM2023.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| NQQ2012_T1 | NQQ2012_T1.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| NQQ2012_T2 | NQQ2012_T2.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| HUE2006 | HUE2006.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| TRINH_VAN_MINH_T1 | TRINH_VAN_MINH_T1.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| TRINH_VAN_MINH_T2 | TRINH_VAN_MINH_T2.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| TRINH_VAN_MINH_T3 | TRINH_VAN_MINH_T3.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Source extraction status is explicit: `REUSED_REPOSITORY_RESEARCH_CORPUS` for supplied records, `SOURCE_MISSING` for absent material, and `LOCAL_SOURCE_PRESENT_REQUIRES_STRUCTURED_PARSER` if a future inbox PDF is present without a checked-in extraction artifact.

## 4. Exact public-web rows retained

### NVH2008 — 36 compact rows
| Entry | Page | English source wording | Vietnamese source wording | Matched atlas concepts |
| --- | ---: | --- | --- | --- |
| `A02.1.03.001` | — | Frontal bone | Xương trán | `FMA52734` |
| `A02.1.04.001` | — | Occipital bone | Xương chẩm | `FMA52735` |
| `A02.1.06.001` | — | Temporal bone | Xương thái dương | `FMA52737` |
| `A02.1.10.001` | — | Nasal bone | Xương mũi | `FMA52745` |
| `A02.1.14.001` | — | Zygomatic bone | Xương gò má | `FMA52747` |
| `A02.3.01.005` | — | Costal cartilage | Sụn sườn | `FMA7591` |
| `A02.3.02.001` | — | Rib | Xương sườn | `FMA7574` |
| `A02.3.03.001` | — | Sternum | Xương ức | `FMA7485` |
| `A02.3.03.007` | — | Xiphoid process | Mỏm mũi kiếm | `FMA7488` |
| `A02.4.01.001` | — | Scapula | Xương vai | `FMA13394` |
| `A02.4.02.001` | — | Clavicle | Xương đòn | `FMA13321` |
| `A02.4.04.001` | — | Humerus | Xương cánh tay | `FMA13303` |
| `A02.4.05.001` | — | Radius | Xương quay | `FMA23463` |
| `A02.4.06.001` | — | Ulna | Xương trụ | `FMA23466` |
| `A02.4.08.003` | — | Scaphoid | Xương thuyền | `FMA23709` |
| `A02.4.08.005` | — | Lunate | Xương nguyệt | `FMA23712` |
| `A02.4.08.007` | — | Pisiform | Xương đậu | `FMA23718` |
| `A02.4.08.008` | — | Trapezium | Xương thang | `FMA23721` |
| `A02.4.08.010` | — | Trapezoid | Xương thê | `FMA23724` |
| `A02.4.08.011` | — | Capitate | Xương cả | `FMA23727` |
| `A02.4.08.012` | — | Hamate | Xương móc | `FMA23730` |
| `A02.5.05.001` | — | Patella | Xương bánh chè | `FMA24485` |
| `A02.5.06.001` | — | Tibia | Xương chày | `FMA24476` |
| `A02.5.07.001` | — | Fibula | Xương mác | `FMA24479` |
| `A06.2.02.002` | 198 | Thyroid cartilage | Sụn giáp | `FMA55099` |
| `A06.2.02.013` | 198 | Thyrohyoid membrane | Màng giáp-móng | `FMA55132` |
| `A06.2.02.014` | 198 | Median thyrohyoid ligament | Dây chằng giáp-móng giữa | `FMA55138` |
| `A06.2.03.001` | 198 | Cricoid cartilage | Sụn nhẫn | `FMA9615` |
| `A06.2.04.001` | 199 | Arytenoid cartilage | Sụn phễu | `FMA55109` |
| `A06.2.05.001` | 200 | Corniculate cartilage | Sụn sừng | `FMA55110` |
| `A06.2.06.001` | 200 | Cuneiform cartilage | Sụn chêm | `FMA55111` |
| `A06.2.07.005` | 200 | Thyro-epiglottic ligament | Dây chằng giáp-thượng thiệt | `FMA55230` |
| `A06.2.07.006` | 200 | Hyo-epiglottic ligament | Dây chằng móng-thượng thiệt | `FMA55227` |
| `A06.2.09.025` | 203 | Vocal ligament | Dây chằng thanh âm | `FMA55244` |
| `A06.4.01.003` | 204 | Right main bronchus | Phế quản chính phải | `FMA7395` |
| `A06.4.01.004` | 204 | Left main bronchus | Phế quản chính trái | `FMA7396` |

Rows remain source-attested and separate. No access-copy URL is promoted to authority status, no FMA/SNOMED equivalence is inferred from wording, and no laterality is synthesized.

## 5. 3,432-concept accounting

The deterministic matcher emitted **3432/3432** concepts, with **3432** unique concept IDs and **0** duplicate IDs. Missing IDs: none.

| Metric | Count |
| --- | ---: |
| Previous eligible Vietnamese-evidence concepts | 47 |
| New eligible Vietnamese-evidence concepts after this run | 80 |
| Newly added concept coverage | 33 |
| Absolute delta | 33 |
| Percentage delta from previous eligible coverage | 70.21% |
| Current eligible coverage of 3,432 concepts | 2.33% |
| Multi-authority agreement | 13 |
| Single-authority evidence | 64 |
| Variant review | 48 |
| Conflict requiring adjudication | 4 |
| Source gap | 2442 |
| Ontology/scope review | 10 |
| Aggregate/composite review | 891 |
| Laterality review | 8 |
| Identity review | 2 |

## 6. Conflicts, variants, and deterministic review queues

Conflict concepts (4): `FMA16585`, `FMA16586`, `FMA16587`, `FMA24499`.
Variant-review concepts (48): `FMA10662`, `FMA13303`, `FMA13321`, `FMA13394`, `FMA15629`, `FMA15630`, `FMA23463`, `FMA23466`, `FMA23709`, `FMA24476`, `FMA24479`, `FMA24485`, `FMA3736`, `FMA3789`, `FMA3939`, `FMA3947`, `FMA3951`, `FMA3956`, `FMA3960`, `FMA4720`, `FMA4723`, `FMA4724`, `FMA4725`, `FMA4751`, `FMA4838`, `FMA51061`, `FMA52734`, `FMA52735`, `FMA52737`, `FMA52745`, `FMA52747`, `FMA55099`, `FMA55109`, `FMA55110`, `FMA55111`, `FMA7148`, `FMA7196`, `FMA7198`, `FMA7202`, `FMA7394`, `FMA7395`, `FMA7396`, `FMA7485`, `FMA7488`, `FMA9615`, `FMA9625`, `FMA9704`, `FMA9711`.
All source forms remain attached to their source and locator. No preferred-term winner or alias was selected. Side-specific Vietnamese forms were not composed from unsided evidence, and aggregate/composite identity remained a review state.

## 7. Production safety

Production validation errors: **0**. Searchable Vietnamese: **0**; SOURCE_VERIFIED: **0**; MEDICAL_REVIEWED: **0**; release eligible: **0**; release: **UNRELEASED**; reviewers: **0**.

The production terminology, reviewer, and release files were not written. The combined output contains research evidence and deterministic review metadata only.

## 8. Artifacts and method

- `data/terminology/research/m04b2e-source-manifest.json` records canonical source presence/missing status, repository corpus provenance, and source metrics.
- Source-specific JSONL artifacts are emitted for each available Vietnamese source, plus `data/terminology/research/corpora/m04b2e2-nvh2008-public-web.jsonl` for the compact public-web rows.
- `data/terminology/research/m04b2e-bulk-match-results.json` contains one research-only result for every atlas concept.
- Matching uses the existing deterministic exact/normalized English, Latin-bearing identity, external-ID, and eligible Vietnamese-evidence gates. Free-form semantic similarity is not used.
- Vietnamese-only sources are treated as attestations/corroboration; missing PDFs and blocked public access remain explicit and do not create records.

STOP after M04B2E-2 public-web multi-authority bulk research ingestion and validation.
