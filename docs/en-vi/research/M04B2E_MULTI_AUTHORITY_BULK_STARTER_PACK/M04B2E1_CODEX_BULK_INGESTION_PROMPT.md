# M04B2E-1 — MULTI-AUTHORITY BULK INGESTION — CODEX IMPLEMENTATION PROMPT

Repository:
D:\Nghia\human-atlas

## Objective

Replace tiny concept-by-concept harvesting with a deterministic, source-first,
multi-authority bulk terminology ingestion pipeline covering all 3,432 atlas concepts.

This task is NOT a translation task.
This task is NOT medical adjudication.
This task is research-only.

## Model requirement

Astra is NOT required for this implementation task. Use normal Codex.
The architecture and safety rules are already specified here.

## Before 

Run:

git branch --show-current
git rev-parse HEAD
git status

Do not reset, clean, or overwrite unrelated files.
Do not use `git add .`.
Do not commit unless explicitly instructed.

Read all current terminology/research schemas, M03C/M04B reports, M04B2D targeting,
and M04B2D-1/1A artifacts before designing new schemas.
Reuse existing schema conventions whenever possible.

## Source policy

NO AI TRANSLATION.
NO synthesized Vietnamese terminology.
NO majority vote.
NO newest-source winner.
NO automatic conflict adjudication.
NO automatic laterality composition.
NO production promotion.

Do not scrape or download copyrighted books from the web in this task.
Bulk extraction is permitted only from source files the owner has placed locally in the
source inbox or from already supplied repository research corpora.

Official/public structured government terminology files may be processed if the owner
has placed the exact file locally or it already exists in the repository.

## Source inbox

Create or document a local, git-ignored source inbox, preferably:

.local/terminology-source-inbox/

Do NOT commit source PDFs.

Recognize these canonical filenames when present:

NVH2008.pdf
HMU2022.pdf
UMP2023_T1.pdf
UMP2023_T2.pdf
UMP_SYSTEM2023.pdf
MOH2025_BODY_STRUCTURE.pdf
NQQ2012_T1.pdf
NQQ2012_T2.pdf
HUE2006.pdf
NETTER_VI.pdf
TRINH_VAN_MINH_T1.pdf
TRINH_VAN_MINH_T2.pdf
TRINH_VAN_MINH_T3.pdf

Missing files are allowed. Report them; do not fabricate their content.

## Source roles and order

### Tier A — bulk candidate generators

1. NVH2008
   - Thuật ngữ giải phẫu Anh - Việt
   - revision already registered: NVH-2008-312P
   - bilingual English–Vietnamese terminology
   - preserve anatomical entry code/page
   - highest-priority bulk extractor

2. MOH2025_BODY_STRUCTURE
   - Ministry of Health Decision 2427/QĐ-BYT body-structure appendix
   - Vietnamese + English + SNOMED CT rows
   - candidate/corroborative evidence
   - NEVER equate a SNOMED row to FMA solely from similar wording
   - exact English matching or a pinned ontology bridge is required

3. NETTER_VI, only if the exact locally supplied edition can be bound to the project's
   registered Netter source identity.
   - edition mixing is forbidden
   - use bilingual glossary/labels only when provenance can be pinned

### Tier A authority corroboration and gap filling

4. HMU2022
   - Giải phẫu người, Trường Đại học Y Hà Nội, 2022
   - ISBN 9786046658351
   - registered revision HMU-2022-ISBN-9786046658351

5. UMP2023_T1
   - Giải phẫu học, Chương trình Y đa khoa đổi mới, Tập 1
   - 2023
   - ISBN 9786046660095
   - General anatomy + cardiovascular + respiratory + urinary modules

6. UMP2023_T2
   - 2023, 437 pages
   - existing revision UMP-2023-PROGRAM-T2-437P

7. UMP_SYSTEM2023
   - Giải phẫu học hệ thống
   - 6th revised/supplemented edition, 2023
   - 425 pages
   - ISBN 9786046662921

### Additional corroborative authorities

8. NQQ2012 T1/T2
9. HUE2006
10. TRINH_VAN_MINH exact pinned volumes/editions

Do not silently add a new authority merely because a web file exists.
Authority identity and access copy remain separate.

## Critical extraction distinction

Bilingual structured sources and Vietnamese prose textbooks require different extractors.

### A. Bilingual structured extractor

For NVH2008 / MOH / exact bilingual glossary sources, emit research records containing:

- sourceId
- sourceRevision
- exact source page
- exact source entry/code when available
- sourceEnglishRaw
- sourceLatinRaw if available
- sourceTermRaw (Vietnamese)
- exact raw punctuation/diacritics
- access-copy metadata separately from authority
- extraction confidence based on structure, NOT medical judgment

Do not normalize away raw evidence.
Normalized fields may be generated separately for matching.

### B. Vietnamese authority-textbook attestation index

For HMU/UMP/Huế/NQQ/etc., do NOT attempt to translate English atlas names into Vietnamese.

Instead create a searchable attestation index from exact named anatomical structures found
in the local source, preserving:

- sourceId / revision
- page
- heading / table / figure-label / named-structure context type
- exact Vietnamese term string
- a minimal context locator or section heading

A textbook attestation may corroborate a candidate only when concept identity can be
established without translation guessing, e.g.:

- same exact bilingual anchor in that source;
- exact TA/FMA code;
- unambiguous table/figure mapping;
- or a candidate generated by an already pinned bilingual authority whose anatomy identity
  can be checked in the textbook context.

Do not map generic Vietnamese strings such as "nhánh lên", "phần trước", "đầu trên"
without parent-structure context.

## Matching pipeline

Run against exactly 3,432 atlas concepts.

Use layered deterministic matching:

1. exact external ID / ontology bridge
2. exact English identity
3. exact Latin identity
4. safely normalized English/Latin where current project rules allow it
5. candidate Vietnamese corroboration after identity is already pinned

Never use free-form semantic similarity as sufficient evidence for a production or
research exact mapping.
Semantic similarity may only generate a REVIEW suggestion, never an accepted exact record.

## Evidence aggregation

For each concept, group by exact Vietnamese term form and authority source.

Research statuses should distinguish at least:

- MULTI_AUTHORITY_AGREEMENT
- SINGLE_SOURCE_AUTHORITY_EVIDENCE
- VARIANT_REVIEW
- CONFLICT_REQUIRES_ADJUDICATION
- IDENTITY_REVIEW
- ONTOLOGY_SCOPE_REVIEW
- LATERALITY_REVIEW
- SOURCE_GAP

Do not automatically convert MULTI_AUTHORITY_AGREEMENT into SOURCE_VERIFIED.
It remains research evidence until the project's existing verification/review gates are met.

Two sources are institutionally distinct only if they are distinct authorities.
Two mirrors/copies of one book count as one authority.

## Conflict behavior

If HMU, UMP, NVH, MOH or another authority uses different terminology:
- preserve all attested forms;
- preserve each source and locator;
- do not rank them;
- do not select a winner;
- emit a conflict/variant review record depending on substantive difference.

## Laterality behavior

A base unsided term may help identify a family, but never synthesize "phải" or "trái".
Side-specific evidence requires exact side-specific source support or an explicitly accepted
project ontology rule after human review.

## Aggregate/composite behavior

Do not block extraction merely because the atlas has aggregate/composite concepts.
Instead:
- harvest source evidence independently;
- map only exact entity-level evidence;
- route uncertain aggregate mapping to ONTOLOGY_SCOPE_REVIEW.

This allows source ingestion to scale even when some atlas concepts remain hard.

## Outputs

Create a scalable source-specific corpus layout, for example:

data/terminology/research/corpora/
  nvh2008-bulk.jsonl
  moh2025-body-structure.jsonl
  hmu2022-attestations.jsonl
  ump2023-t1-attestations.jsonl
  ump2023-t2-bulk-attestations.jsonl
  ump-system2023-attestations.jsonl
  ...

Create a manifest:

data/terminology/research/m04b2e-source-manifest.json

Create combined deterministic output:

data/terminology/research/m04b2e-bulk-match-results.json

Create reports:

docs/en-vi/M04B2E_MULTI_AUTHORITY_BULK_REPORT.md
docs/en-vi/research/M04B2E/M04B2E_SOURCE_COVERAGE.json

docs/en-vi/research/M04B2E/M04B2E_CONFLICT_QUEUE.json

Create tests:

scripts/test-m04b2e.mjs

Add package.json command only if consistent with current conventions.

## Metrics required

Report for EACH source:

- source file present / missing
- parsed pages/rows
- structured evidence records emitted
- unique Vietnamese term forms
- concepts matched by exact English
- concepts matched by exact Latin
- concepts with eligible Vietnamese evidence contributed
- concepts uniquely contributed by this source
- overlap with other authorities
- variants generated
- conflicts generated
- rejected unsafe mappings

Global report:

- exactly 3,432 concepts accounted for
- previous Vietnamese evidence concept count
- new Vietnamese evidence concept count
- absolute and percentage delta
- multi-authority agreement count
- single-source count
- variant count
- conflict count
- source-gap count
- ontology/laterality/identity review counts

Do not promise a target percentage. Report actual deterministic results.

## Production invariants

Must remain unchanged unless a completely separate owner-approved production milestone is
opened later:

- data/terminology/entries.json
- data/terminology/reviewers.json
- data/terminology/release.json

Must remain:
- searchable Vietnamese = 0
- SOURCE_VERIFIED = 0
- MEDICAL_REVIEWED = 0
- releaseEligible = 0
- release = UNRELEASED

## Regression

Run all existing M03C/M04A/M04B/M04B2D terminology and localization tests plus:

node scripts/test-m04b2e.mjs
npm run test:terminology
npm run test:localization
npm run check
git diff --check

Use the existing exact commands found in package.json/reports rather than inventing obsolete
script names.

## Missing-source behavior

If only some source PDFs are present, ingest all available sources in one run and report the
missing ones. Do NOT stop the entire milestone merely because one source is absent.

However, never manufacture records for a missing source.

## STOP

STOP after multi-authority bulk research ingestion + deterministic matching + validation.

Do NOT:
- promote terms to production;
- start UI work;
- perform medical adjudication;
- choose conflict winners;
- start a new unrelated milestone;
- commit unless explicitly instructed.

Return:
1. source files found/missing;
2. records extracted per source;
3. coverage before/after;
4. 3,432-concept accounting;
5. conflicts/variants;
6. files changed;
7. tests run;
8. production safety state;
9. git diff summary.
