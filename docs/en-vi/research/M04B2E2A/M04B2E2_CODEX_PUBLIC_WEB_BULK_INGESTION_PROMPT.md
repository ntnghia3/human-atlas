# M04B2E-2 — PUBLIC-WEB MULTI-AUTHORITY BULK COVERAGE EXPANSION

Repository:
D:\Nghia\human-atlas

Objective:
Increase Vietnamese authority-evidence coverage across ALL 3,432 atlas concepts
without requiring the owner to manually supply source PDFs.

This run is source-first and bulk.
Do NOT process fixed 5/20/50-concept batches.

## Inputs

Copy this acquisition pack into:
docs/en-vi/research/M04B2E2A/

Read:
- M04B2E2A_PUBLIC_SOURCE_ACCESS_REGISTRY.json
- M04B2E2A_SOURCE_ACQUISITION_REPORT.md
- existing M04B2E-1 manifest/results/report
- existing source catalog and all research corpora

## Before work

Run:
git branch --show-current
git rev-parse HEAD
git status

Do not reset.
Do not clean.
Do not overwrite unrelated work.
Do not commit.

## WEB ACCESS IS EXPLICITLY AUTHORIZED FOR THIS MILESTONE

You MAY access ONLY the whitelisted URLs in
M04B2E2A_PUBLIC_SOURCE_ACCESS_REGISTRY.json plus direct links reached from those
official metadata/download pages.

You MAY:
- fetch publicly rendered/read-online source text;
- fetch official public PDF files;
- follow direct official download links;
- cache retrieved source material locally.

You MUST NOT:
- log in;
- bypass a paywall;
- bypass CAPTCHA;
- use stolen credentials/cookies;
- defeat download restrictions;
- use an unlisted pirate/mirror source discovered independently;
- expand to unrelated web research.

If a whitelisted source is not publicly readable without circumvention:
mark ACCESS_BLOCKED and continue.

## LOCAL CACHE

Create and git-ignore:

.local/terminology-source-cache/

The cache may contain fetched HTML/PDF/text snapshots.
Never commit full copyrighted books/access copies.

Record:
- acquisition URL
- retrieval timestamp
- content SHA-256
- content type
- source identity
- access-copy relation
- fetch status

## PRIORITY 1 — NVH2008

Use the registered NVH2008 authority identity.

Use the whitelisted public read-online access copy only as an access path.

Do NOT mirror/copy the complete dictionary into Git.

Instead:

1. Load all 3,432 atlas English identities and existing external identity data.
2. Search the locally cached/rendered NVH text for exact English terminology entries.
3. Recover every safely parseable exact matched entry.
4. For each match retain only the compact evidence record:
   - conceptId
   - atlas English
   - sourceId NVH2008
   - source revision NVH-2008-312P
   - raw English entry
   - raw Vietnamese entry/form(s)
   - printed terminology code/entry ID where available
   - source page where recoverable
   - access URL
   - authority/access-copy distinction
5. Preserve all Vietnamese forms if one English entry has multiple forms.
6. Do not choose a preferred form.

The target is EVERY exact atlas/source match discoverable in the source,
not a manually chosen batch.

## PRIORITY 1 — MOH2025 BODY STRUCTURE

Fetch the official public body-structure appendix from the whitelisted official URL.

Parse the complete structured table to LOCAL STAGING.

Fields should include:
- common code
- Vietnamese term
- SNOMED CT reference
- English term
- terminology group
- page/row locator when recoverable

For repository evidence:
retain only rows that:
A. have a pinned external ID bridge; OR
B. have an exact compatible English match to an atlas concept; OR
C. are required as a review candidate with an explicit scope blocker.

Do NOT equate FMA and SNOMED by string similarity alone.

Never strip:
- Entire
- body structure
- right
- left
- bilateral
- part
- branch
- region
- segment
or other scope qualifiers.

## PRIORITY 2 — HMU2022 / UMP2023_T1 / UMP2023_T2

Fetch only the whitelisted publicly rendered read-online access pages.

Do not copy full books into Git.

Candidate-driven corroboration:

1. Build Vietnamese candidate forms ONLY from already source-attested evidence,
   especially NVH2008 and MOH2025.
2. Exact-search those candidate strings in HMU/UMP source text.
3. Accept an attestation only when context identifies the anatomical entity clearly:
   - explicit structure heading;
   - figure/table/label;
   - direct definitional naming;
   - direct anatomical description where identity is unambiguous.
4. Record page/section/context locator.
5. Do not treat arbitrary word occurrence as terminology evidence.
6. Preserve source-specific punctuation/hyphenation.

HMU2022, UMP2023_T1 and UMP2023_T2 are distinct authorities/revisions.
Never collapse them.

## PRIORITY 3/4 SOURCES

Process metadata-only/supplemental sources only when the registry says access is
public and usable without circumvention.

UMP_SYSTEM2023:
- currently metadata-only;
- do not fabricate full text.

HMU2004:
- may be used as separate historical authority if its official digital-library
  download is accessible.

NQQ2012/HUE2006:
- supplemental only;
- exact edition/source identity must remain explicit.

## MATCH ALL 3,432

Evidence acquisition is independent from release eligibility.

A concept classified as:
- LATERALITY_TARGET
- AGGREGATE_OR_COMPOSITE_TARGET
- ONTOLOGY_SCOPE_TARGET
- IDENTITY_TARGET
may still collect valid evidence.

Do not promote it past its blocker.

Re-run deterministic matching over exactly 3,432 concepts.

## CONSENSUS / CONFLICT

Per concept preserve evidence by independent authority.

Allowed research dispositions include:
- MULTI_AUTHORITY_AGREEMENT
- SINGLE_AUTHORITY_EVIDENCE
- VARIANT_REVIEW
- CONFLICT_REQUIRES_ADJUDICATION
- ONTOLOGY_SCOPE_REVIEW
- LATERALITY_REVIEW
- IDENTITY_REVIEW
- SOURCE_GAP

No majority vote.
No newest-source winner.
No institution-based winner.

## OUTPUT

Create/update:
data/terminology/research/m04b2e-source-manifest.json
data/terminology/research/m04b2e-bulk-match-results.json

Create source-specific compact matched-evidence corpora as needed under:
data/terminology/research/corpora/

Do NOT store complete cached books in Git.

Create:
docs/en-vi/M04B2E2_PUBLIC_WEB_BULK_REPORT.md
scripts/test-m04b2e2.mjs

The report must include:
- each acquisition URL and fetch status
- sources successfully rendered/fetched
- blocked sources
- exact matched rows per source
- unique contribution per source
- multi-authority overlap
- variants/conflicts
- coverage BEFORE
- coverage AFTER
- absolute delta
- percentage of 3,432 with eligible Vietnamese evidence

## DETERMINISTIC GUARDS

Tests must prove:
- exactly 3,432 atlas concepts once
- no duplicate IDs
- every Vietnamese evidence string has source provenance
- access-copy host is not registered as an authority
- raw source wording is preserved
- no AI-generated Vietnamese terminology
- no laterality composition
- no FMA↔SNOMED equivalence inferred from string similarity
- full copyrighted source cache is not tracked by git
- single-source evidence is not mislabeled as multi-authority agreement
- conflicts have no winner
- missing/blocked sources fabricate nothing

## PRODUCTION SAFETY

Must remain:
searchable Vietnamese = 0
SOURCE_VERIFIED = 0
MEDICAL_REVIEWED = 0
releaseEligible = 0
release = UNRELEASED

Do not modify:
data/terminology/entries.json
data/terminology/reviewers.json
data/terminology/release.json

## REGRESSION

Run:
npm run test:m03c
npm run test:m04a
npm run test:m04b2a
npm run test:m04b2c
node scripts/test-m04b2d-targeting.mjs
node scripts/test-m04b2d-batch1.mjs
npm run test:m04b2e
node scripts/test-m04b2e2.mjs
npm run test:terminology
npm run test:localization
npm run check
git diff --check

STOP after public-web bulk acquisition, matching and validation.

Do not start UI.
Do not medical-review.
Do not commit.

Return:
1. source acquisition statuses
2. matched evidence rows per source
3. coverage before/after
4. unique contribution per authority
5. overlap/variants/conflicts
6. remaining source gaps
7. files changed
8. tests
9. production safety state
10. git diff summary
