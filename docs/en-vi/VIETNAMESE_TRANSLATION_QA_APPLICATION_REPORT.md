# Vietnamese Translation QA Application Report

Input: translated.txt; canonical current dataset: data/terminology/research/m04b2i/localization-records.jsonl.

## 1. Input report count

| Measure | Count |
|---|---:|
| Report-declared reviewed concepts | 2260 |
| Report-declared WEB_VERIFIED_VARIANT | 1627 |
| Report-declared WEB_VERIFIED_EXACT | 633 |
| Recomputed unique report concept IDs | 2307 |
| Recomputed A ∩ B matched provisional concepts | 2307 |

The report declarations were treated as non-authoritative accounting hints. Grouped expressions were resolved against the current dataset; sparse or semantically ambiguous groups were not guessed.

## 2. Matched concepts

Current A contains 2505 PROVISIONAL_TRANSLATED / GENERATED_TRANSLATION records. Report B contains 2307 current concept IDs, of which 2307 are in A. The exact missing set A − B contains 198 concepts.

## 3. Corrected concepts

1263 Vietnamese values changed under VARIANT_CORRECTED patches. 1263 variant patch records were normalized, including no-op records where the current value already matched the report correction.

## 4. Exact unchanged concepts

626 EXACT_UNCHANGED patch records were emitted with newVietnamese equal to oldVietnamese.

## 5. Unresolved grouped concepts

418 current provisional concepts remain in unresolved-grouped-corrections.jsonl because their grouped wording did not identify a unique per-concept Vietnamese value or they were not eligible for production mutation. FMA9558 was removed from this artifact because it is already represented by an EXACT_UNCHANGED patch.

## 6. Missing concepts

198 current provisional concepts are written to missing-from-report.jsonl; this is the exact input for the next missing-coverage QA pass.

## 7. Corrected accounting partition

The three final sets are pairwise disjoint and partition all 2,505 current PROVISIONAL_TRANSLATED / GENERATED_TRANSLATION concepts: PATCH = 1,889, UNRESOLVED = 418, MISSING = 198, union = 2,505. There are no IDs outside the current generated set and no uncovered generated IDs. The final review input contains 616 concepts and is split into four deterministic chunks of 200, 200, 200, and 16 records.

## 8. Examples of major corrections

- FMA9248 — fourth thoracic vertebra: **ngực Đốt sống tư** → **đốt sống ngực IV (thứ tư)**
- FMA9291 — cavity of right ventricle: **khoang của phải tâm thất** → **buồng tâm thất phải**
- FMA9311 — subsegmental pulmonary artery: **dưới phân đoạn động mạch phổi** → **động mạch phổi dưới phân thùy**
- FMA9338 — anatomical conduit space: **giải phẫu ống dẫn khoang** → **khoang ống dẫn giải phẫu**
- FMA9411 — segmental pulmonary vein: **phân đoạn phổi đình sau** → **tĩnh mạch phổi phân thùy**
- FMA9413 — subsegmental pulmonary vein: **dưới phân đoạn phổi đình sau** → **tĩnh mạch phổi dưới phân thùy**
- FMA9419 — subsegmental part of lateral segmental vein: **dưới phân đoạn phần của bên phân đoạn đình sau** → **phần dưới phân thùy của tĩnh mạch phân thùy bên**
- FMA9421 — subsegmental part of medial segmental vein: **dưới phân đoạn phần của giữa phân đoạn đình sau** → **phần dưới phân thùy của tĩnh mạch phân thùy giữa**

## 9. Evidence and status invariants

- Verified status changes: **0**.
- VERIFIED, PROVISIONAL_SOURCED, and PROVISIONAL_TRANSLATED counts remain 841, 86, and 2505; English-only fallback remains 0.
- Every changed production record remains PROVISIONAL_TRANSLATED, GENERATED_TRANSLATION, verified=false, and sourceRefs=[] .
- Atlas total remains 3432; Vietnamese coverage remains 3432/3432; release remains 'UNRELEASED'.

## 10. Tests run

The requested regression commands were run after application: npm run test:terminology, npm run test:localization, npm run test:m04b2i:final-qa, npm run check, npm run build, and git diff --check.

## 11. Files changed

- package.json
- data/terminology/research/m04b2i-qa-translation/translation-review-patches.jsonl
- data/terminology/research/m04b2i-qa-translation/unresolved-grouped-corrections.jsonl
- data/terminology/research/m04b2i-qa-translation/missing-from-report.jsonl
- data/terminology/research/m04b2i-qa-translation/summary.json
- data/terminology/research/m04b2i-qa-translation/final-review-needed.jsonl
- data/terminology/research/m04b2i-qa-translation/final-review-manifest.json
- data/terminology/research/m04b2i-qa-translation/final-review-chunks/
- data/terminology/research/m04b2i/localization-records.jsonl
- data/terminology/research/m04b2i/localization-catalog.json
- data/terminology/research/m04b2i/provisional-translations.jsonl
- data/terminology/research/m04b2i/quality-review.jsonl
- data/terminology/research/m04b2i/run-manifest.json
- data/terminology/research/m04b2i-qa/qa-decisions.jsonl
- data/terminology/research/m04b2i-qa/qa-summary.json
- data/terminology/research/m04b2i-qa/repaired-translations.jsonl
- data/terminology/research/m04b2i-qa/residual-human-review.jsonl
- data/terminology/research/m04b2i-qa/run-manifest.json
- docs/en-vi/VIETNAMESE_LOCALIZATION_FINAL_QA_REPORT.md
- scripts/m04b2i-final-qa.mjs
- scripts/m04b2i-translation-qa.mjs
- scripts/audit-m04b2i-translation-qa.mjs
- docs/en-vi/VIETNAMESE_TRANSLATION_QA_APPLICATION_REPORT.md

No commit was created.
