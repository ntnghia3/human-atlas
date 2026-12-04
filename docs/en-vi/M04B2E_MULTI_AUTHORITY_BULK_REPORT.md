# M04B2E-1 Multi-Authority Bulk Ingestion Report

Status: **PASS — repository research corpora ingested; no local source PDFs were present.**

Starting commit: `fca340ea6d7650f589c4a67dad5730e7067514db`.

This is a deterministic, research-only ingestion and matching run. No AI translation, majority vote, newest-source winner, automatic conflict adjudication, laterality composition, medical review, production promotion, or UI work was performed.

## 1. Source inbox and provenance

Source inbox: `.local/terminology-source-inbox/` — exists: **no**, git-ignored: **yes**.
Files found: **none**. Missing source files are reported below; no records were fabricated.
The run consumed only already supplied repository corpora. The existing FIPAT TA2 corpus was used for identity evidence; NVH2008, HMU2022, and UMP2023_T2 were used as supplied research evidence.

## 2. Source coverage

| Source | Canonical file | File | Repository corpus | Rows emitted | Pages | Unique Vietnamese forms | Exact English concepts | Exact Latin concepts | Eligible Vietnamese concepts | Unique contribution | Authority overlap | Variants | Conflicts | Rejected unsafe mappings |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| FIPAT_TA2 | repository identity baseline | N/A | yes | 7112 | 79 | 0 | 557 | 557 | 0 | 0 | 0 | 0 | 0 | 477 |
| NVH2008 | NVH2008.pdf | MISSING | yes | 28 | 14 | 28 | 19 | 0 | 19 | 14 | 5 | 8 | 1 | 0 |
| MOH2025_BODY_STRUCTURE | MOH2025_BODY_STRUCTURE.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| NETTER_VI | NETTER_VI.pdf | MISSING | no | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| HMU2022 | HMU2022.pdf | MISSING | yes | 31 | 10 | 31 | 31 | 0 | 31 | 19 | 12 | 17 | 2 | 0 |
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

## 3. 3,432-concept accounting

The deterministic matcher emitted **3432/3432** concepts, with **3432** unique concept IDs and **0** duplicate IDs. Missing IDs: none.

| Metric | Count |
| --- | ---: |
| Previous eligible Vietnamese-evidence concepts | 47 |
| New eligible Vietnamese-evidence concepts after this run | 47 |
| Newly added concept coverage | 0 |
| Absolute delta | 0 |
| Percentage delta | 0.00% |
| Multi-authority agreement | 10 |
| Single-authority evidence | 34 |
| Variant review | 28 |
| Conflict requiring adjudication | 4 |
| Source gap | 2473 |
| Ontology/scope review | 10 |
| Aggregate/composite review | 891 |
| Laterality review | 8 |
| Identity review | 2 |

## 4. Conflicts, variants, and deterministic review queues

Conflict concepts (4): `FMA16585`, `FMA16586`, `FMA16587`, `FMA24499`.
Variant-review concepts (28): `FMA10662`, `FMA15629`, `FMA15630`, `FMA3736`, `FMA3789`, `FMA3939`, `FMA3947`, `FMA3951`, `FMA3956`, `FMA3960`, `FMA4720`, `FMA4723`, `FMA4724`, `FMA4725`, `FMA4751`, `FMA4838`, `FMA51061`, `FMA7148`, `FMA7196`, `FMA7198`, `FMA7202`, `FMA7394`, `FMA7396`, `FMA7488`, `FMA9615`, `FMA9625`, `FMA9704`, `FMA9711`.
All source forms remain attached to their source and locator. No preferred-term winner or alias was selected. Side-specific Vietnamese forms were not composed from unsided evidence, and aggregate/composite identity remained a review state.

## 5. Production safety

Production validation errors: **0**. Searchable Vietnamese: **0**; SOURCE_VERIFIED: **0**; MEDICAL_REVIEWED: **0**; release eligible: **0**; release: **UNRELEASED**; reviewers: **0**.

The production terminology, reviewer, and release files were not written. The combined output contains research evidence and deterministic review metadata only.

## 6. Artifacts and method

- `data/terminology/research/m04b2e-source-manifest.json` records canonical source presence/missing status, repository corpus provenance, and source metrics.
- Source-specific JSONL artifacts are emitted for each available Vietnamese source: NVH2008 bulk rows, HMU2022 attestations, and UMP2023_T2 attestations.
- `data/terminology/research/m04b2e-bulk-match-results.json` contains one research-only result for every atlas concept.
- Matching uses the existing deterministic exact/normalized English, Latin-bearing identity, external-ID, and eligible Vietnamese-evidence gates. Free-form semantic similarity is not used.
- Vietnamese-only sources are treated as attestations/corroboration; missing PDFs remain missing and do not create records.

STOP after M04B2E-1 multi-authority bulk research ingestion and validation.
