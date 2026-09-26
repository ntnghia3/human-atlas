# All Existing Gemini Vietnamese Translation QA Integration Report

## Result

**PASS** — existing completed translation-QA output was discovered, validated, and passed through the established deterministic M04B2I pipeline. No new translation, terminology research, or Gemini request was performed.

The requested locked checkpoint was **fe16a8c**. The working tree was already at later commit **6925303** (with fe16a8c in its history); no reset or overwrite was performed.

## Baseline and final accounting

| Measure | Before | After |
|---|---:|---:|
| Total localization concepts | 3432 | 3432 |
| VERIFIED | 841 | 841 |
| PROVISIONAL_SOURCED | 86 | 86 |
| PROVISIONAL_TRANSLATED | 2505 | 2505 |
| English-only | 0 | 0 |
| Official release | UNRELEASED | UNRELEASED |

## Files inspected and classification

| Artifact | Parsed records | Completed review records | Input-only records | Malformed | Classification |
|---|---:|---:|---:|---:|---|
| data/terminology/research/m04b2i-qa-translation/translation-review-patches.jsonl | 1889 | 1889 | 0 | 0 | PRIMARY_NON_616 |
| .local/translation-qa/final_review_616_CHECKED.jsonl | 616 | 616 | 0 | 0 | AUTHORITATIVE_616 |
| translated2.txt | 216 | 216 | 0 | 0 | HISTORICAL |
| .local/translation-qa/final_review_01_02_CHECKED.jsonl | 400 | 400 | 0 | 0 | LINEAGE |
| .local/translation-qa/final_review_03_AUDIT_OVERRIDES_33.jsonl | 33 | 33 | 0 | 0 | LINEAGE |
| .local/translation-qa/provisional_translated_patch_01_02_313.jsonl | 313 | 313 | 0 | 0 | LINEAGE |
| .local/translation-qa/provisional_translated_patch_REMAINING_FINAL_193.jsonl | 193 | 193 | 0 | 0 | LINEAGE |
| translated.txt | 0 | 0 | 0 | 0 | REPORT_ONLY |
| docs/en-vi/research/gemini_translation_chunks_200/*.jsonl | 2505 | 0 | 2505 | 0 | INPUT_ONLY |
| data/terminology/research/m04b2i-qa-translation/final-review-needed.jsonl | 616 | 0 | 616 | 0 | INPUT_ONLY |
| data/terminology/research/m04b2i-qa-translation/unresolved-grouped-corrections.jsonl | 418 | 0 | 418 | 0 | INPUT_ONLY |
| data/terminology/research/m04b2i-qa-translation/missing-from-report.jsonl | 198 | 0 | 198 | 0 | INPUT_ONLY |
| data/terminology/research/m04b2i-qa-translation/chunks/*.jsonl | 1889 | 0 | 1889 | 0 | INPUT_ONLY |
| data/terminology/research/m04b2i-qa-translation/final-review-chunks/*.jsonl | 616 | 0 | 616 | 0 | INPUT_ONLY |

The extracted gemini_translation_chunks_200 directory and the ZIP archive were treated as input material. Records with only conceptId, English, and current Vietnamese were not treated as reviews. The final-review queue, unresolved grouped corrections, missing-from-report records, and remaining queue were likewise input-only and were not mutation sources.

## Authoritative review accounting

| Selected source | Records | CORRECT | KEEP | Status |
|---|---:|---:|---:|---|
| translation-review-patches.jsonl | 1889 | 1263 | 626 | SELECTED_NON_616 |
| final_review_616_CHECKED.jsonl | 616 | 498 | 118 | PROTECTED_AUTHORITATIVE |

The selected authoritative set contains **2505 unique conceptIds**: 1889 non-616 concepts from the completed translation-review patch artifact plus the protected **616** concepts from final_review_616_CHECKED.jsonl. The selected set covers all current PROVISIONAL_TRANSLATED concepts, but this accounting is based on the discovered completed artifacts rather than an assumption that every concept was manually reviewed.

The completed 616-concept campaign remains authoritative over every older output. The historical translated2.txt output contributed 216 valid review records; all 216 were within the protected 616 set, and 17 disagreed with the current protected wording. Those historical values were skipped.

Gemini-reviewed wording remains PROVISIONAL_TRANSLATED and unverified unless independent source evidence exists.

The completed Gemini translation QA improves localization quality but does not constitute medical/source verification.

## Application accounting

- Valid review-like rows discovered across primary, historical, and lineage artifacts: **3660**.
- Unique conceptIds represented after deduplication and precedence: **2505**.
- Protected by the current 616-concept campaign: **616** concepts; **498 CORRECT**, **118 KEEP**.
- Non-616 completed patch set: **1889** concepts; **1263 CORRECT**, **626 KEEP**.
- Newly applied corrections in this run: **0**.
- Corrections already present before this run: **1761**.
- KEEP records requiring no change: **744**.
- Duplicate/lineage rows: **1155**; these were not treated as new independent corrections.
- Malformed or incomplete structured review records used: **0**.
- Non-616 review conflicts: **0**.
- Drift conflicts: **0**.
- Protected historical disagreements skipped because the current 616 campaign was newer: **17**.

## Preservation and synchronization checks

- All affected records remain evidenceStatus: PROVISIONAL_TRANSLATED and verified: false.
- No sourceRefs, provenance, source evidence, or release eligibility were added.
- English values and non-Vietnamese localization metadata were preserved.
- Vietnamese values changed by the pipeline: **0**; unrelated changed conceptIds: **0**.
- Production artifact synchronization: **PASS**.
- Deterministic rerun idempotence: **PASS**.

## Validation

All required validation completed successfully:

- npm run terminology:m04b2i:provisional-translation-final-integration — PASS; 193 rows already present, with 0 drift conflicts.
- npm run test:m04b2i:final-qa — PASS.
- npm run test:m04b2i — PASS.
- npm run test:terminology — PASS.
- npm run test:localization — PASS.
- npm run check — PASS.
- npm run build — PASS; terminology validation passed. Existing terminology/Vite size warnings did not fail the build.
- git diff --check — PASS; Git emitted only repository LF/CRLF normalization warnings.

No historical Gemini input, ZIP, .local bundle, translated.txt, or translated2.txt was modified. No push was performed.
