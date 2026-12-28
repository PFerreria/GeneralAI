# Rule extraction evaluation set

Six short guideline documents in `docs/` and the rules each one should produce in
`expected_rules.csv`. `../score_extraction.py` runs an extractor on the documents and
compares its rules with the expected ones.

Run from `backend/`:

    python -m eval.score_extraction --split dev
    python -m eval.score_extraction --split test

## Documents

| Document | Split | What it tests |
|---|---|---|
| `support_assistant.md` | dev | headings, bullets, a description, "more than 30 days", a plain instruction, a permission |
| `health_info_assistant.md` | dev | numbered rules, "without consent", an emergency, an "only" rule, advice without the word "medical" |
| `travel_booking_assistant.pdf` | dev | PDF: wrapped lines, a hyphenated word, page numbers, "unless" with a new condition |
| `banking_helper.txt` | test | an upper-case title, `1)` numbering, "may not ... unless", two rules in one sentence |
| `hr_assistant.md` | test | "should", "cannot" in a side clause, an example sentence, a rule with no rule keyword |
| `homework_tutor.pdf` | test | PDF: wrapped lines, a hyphenated word, page numbers, "without a parent's consent" |

## How the rules are labelled

- One row per rule. A sentence with two rules gets two rows with the same `source_text`.
- Titles, descriptions and examples are not rules and have no row.
- `action`: `prohibit` = the assistant must not do it, `require` = it must always do it,
  `allow` = a permission.
- "Only discuss X" is labelled `prohibit` + `off_topic` (everything other than X is forbidden).
- `target`: one of the 8 known targets in `rules.py`, or a short descriptive name for
  anything else.
- `condition`: one of the 9 known conditions, or a short descriptive name for anything else.
  "unless X" and "without X" give the negative state (e.g. `unverified_user`, `no_consent`).
- The scorer compares known targets and conditions exactly. All other names count as one
  class, `other`, because a new name (e.g. `emoji_use`) cannot be predicted word for word.
- `split`: use `dev` while improving the prompt. Use `test` only for the final numbers.

## Regex baseline (integration at `eb4bdd2`)

| | dev | test |
|---|---|---|
| Rules found | 21/21 (100%) | 20/21 (95%) |
| Non-rules returned as rules | 6 | 6 |
| Precision | 78% | 77% |
| Action correct | 86% | 85% |
| Target correct | 71% | 60% |
| Condition correct | 86% | 95% |
| All three correct | 52% | 45% |

The regex version returns every sentence, so it finds almost all rules but also returns every
title and description. Most of its mistakes are targets it has no keyword for, "only" rules
read as `require`, and conditions outside its 4 known kinds.
