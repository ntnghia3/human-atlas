# M04B2E-0 — Multi-Authority Source Acquisition Matrix

## Decision

The project should stop expanding terminology in tiny concept batches. The next coverage milestone is **source-first bulk ingestion** across multiple Vietnamese authorities.

The fastest safe pipeline is:

1. **Bulk candidate generation** from bilingual or ontology-linked sources: NVH2008 first, Ministry of Health 2025 body-structure terminology second, and a precisely pinned Vietnamese Netter edition if the project has it locally.
2. **Authority corroboration / conflict detection** from HMU2022, UMP2023 Tập 1, UMP2023 Tập 2, UMP System Anatomy 2023, Nguyễn Quang Quyền 2012, then independent institutional references such as Huế.
3. Run one deterministic matcher against all 3,432 atlas concepts.
4. Only ambiguous ontology/laterality/aggregate cases go to review queues.

This avoids repeating five-concept research batches.

## Priority sources

| Priority | Source | Primary role | Bulk potential | Immediate requirement |
|---:|---|---|---|---|
| 1 | NVH2008 | bilingual candidate generator + authority evidence | VERY HIGH | legally obtained local 312-page copy |
| 2 | Bộ Y tế 2025 body-structure appendix | bilingual + SNOMED bridge candidate | VERY HIGH | official/local PDF + scope bridge rules |
| 3 | HMU2022 | modern authority corroboration/conflict/gap filling | HIGH | local 730-page copy |
| 4 | UMP2023 Tập 1 | modern UMP corroboration/gap filling | HIGH | local exact 2023 edition |
| 5 | UMP2023 Tập 2 | modern UMP corroboration/gap filling | HIGH | local 437-page copy |
| 6 | UMP System Anatomy 2023 | system-organized corroboration/gap filling | HIGH if full text available | local ISBN 9786046662921 copy |
| 7 | Nguyễn Quang Quyền 2012 T1/T2 | second UMP authority / historical variants | MEDIUM-HIGH | exact local editions |
| 8 | Huế 2006 | independent corroboration | MEDIUM | local full text if used |
| 9 | Netter Vietnamese | bilingual glossary/labels | HIGH if exact edition available | exact project edition only |
| 10 | Trịnh Văn Minh | independent corroboration/gap filling | MEDIUM | exact volume/edition |

## Important architecture rule

HMU/UMP are not demoted just because they are mostly Vietnamese-only prose. They remain top-tier authorities. But they should not be forced to act as English→Vietnamese dictionaries. Bilingual sources generate candidate mappings efficiently; HMU/UMP confirm modern institutional usage, reveal variants/conflicts, and supply additional exact terms when identity can be pinned.

## Copyright / provenance handling

Do not redistribute source books or commit whole PDFs to Git. Source PDFs should live in a local ignored `source-inbox/` (or equivalent owner-controlled storage). The repository should contain only derived research records: concept/source IDs, exact term strings needed as evidence, short English/Latin anchors, page/entry locators, source revision, and provenance metadata.

## Desired coverage workflow

```text
source-inbox/
  NVH2008.pdf
  HMU2022.pdf
  UMP2023_T1.pdf
  UMP2023_T2.pdf
  UMP_SYSTEM2023.pdf
  MOH2025_BODY_STRUCTURE.pdf
  optional qualified sources...
      ↓
source-specific extractors
      ↓
normalized research evidence index
      ↓
3,432-concept deterministic matcher
      ↓
consensus / single-source / variant / conflict / scope / laterality queues
```

## Expected speedup

The previous repository corpora had only tens of Vietnamese evidence records. A 312-page bilingual terminology source plus a large Ministry body-structure list can potentially create hundreds or thousands of match candidates in one ingestion pass. HMU/UMP then improve confidence and modern-usage coverage without requiring one-by-one manual translation.

No numerical coverage gain should be promised before the full local source files are actually parsed and matched.
