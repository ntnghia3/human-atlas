WHAT TO GIVE CODEX

Required:
- provisional_translated_patch_01_02_313.jsonl
- CODEX_INTEGRATION_PROMPT.txt

Recommended audit/guardrail files:
- final_review_01_02_CHECKED.jsonl
- final_review_01_02_SOURCE_SENSITIVE_11.jsonl
- final_review_01_02_QA_SUMMARY.json

DO NOT GIVE CODEX AS PATCH INPUT:
- translated2.txt
- final_review_03_of_04.jsonl
- final_review_04_of_04.jsonl
- final_review_03_04_INPUT_216.jsonl

Those unresolved 03/04 records are a separate future translation-QA task.

Suggested local placement:
D:\Nghia\human-atlas\.local\translation-qa\

Then update the prompt INPUT FILE paths if needed.

Do not commit the .local input bundle.
