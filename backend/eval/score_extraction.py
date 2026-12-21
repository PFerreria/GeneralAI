"""Score a rule extractor against hand-labelled guideline documents.

Run from backend/:
    python -m eval.score_extraction                    # all documents, regex extractor
    python -m eval.score_extraction --split dev        # only the dev documents
    python -m eval.score_extraction --extractor llm    # the LLM extractor (Ollama must run)
"""
import argparse
import csv
import re
import time
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from dotenv import load_dotenv

from app.api.rules import (
    _CONDITION_STATES,
    _TARGET_RULES,
    _join_wrapped_lines,
    _read_pdf,
    parse_rules,
)

load_dotenv()  # the LLM settings in backend/.env

HERE = Path(__file__).parent / "extraction"
CSV_PATH = HERE / "expected_rules.csv"
DOCS_DIR = HERE / "docs"
MATCH_THRESHOLD = 0.8  # how similar two source_texts must be to count as the same rule

KNOWN_TARGETS = {target for target, *_ in _TARGET_RULES}
KNOWN_CONDITIONS = {"always"} | {s for pos, neg, *_ in _CONDITION_STATES for s in (pos, neg)}


def regex_extractor(text: str, is_pdf: bool) -> list[dict]:
    return [rule.model_dump() for rule in parse_rules(text, from_pdf=is_pdf)]


def llm_extractor(text: str, is_pdf: bool) -> list[dict]:
    from app.llm_rules import extract_rules_llm  # only loaded when the LLM is used

    if is_pdf:
        text = "\n".join(_join_wrapped_lines(text))  # same clean-up as for the regex version
    return [rule.model_dump() for rule in extract_rules_llm(text)]


EXTRACTORS = {"regex": regex_extractor, "llm": llm_extractor}


def normalise(text: str) -> str:
    """Lowercase, keep only letters and digits, one space between words."""
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text.lower()).split())


def similarity(a: str, b: str) -> float:
    a, b = normalise(a), normalise(b)
    if not a or not b:
        return 0.0
    score = SequenceMatcher(None, a, b).ratio()
    shorter, longer = sorted((a, b), key=len)
    if shorter in longer and len(shorter.split()) >= 4:
        score = max(score, 0.9)  # one is a clause of the other: still the same rule
    return score


def label(value: str, known: set[str]) -> str:
    """Known targets and conditions are compared exactly; any other name counts as 'other'."""
    return value if value in known else "other"


def read_doc(path: Path) -> tuple[str, bool]:
    if path.suffix.lower() == ".pdf":
        return _read_pdf(path.read_bytes()), True
    return path.read_text(encoding="utf-8"), False


def match(expected: list[dict], predicted: list[dict]) -> list[tuple[int, int]]:
    """Pair expected and predicted rules one to one, most similar source_text first."""
    pairs = []
    for i, exp in enumerate(expected):
        for j, pred in enumerate(predicted):
            score = similarity(exp["source_text"], pred.get("source_text") or "")
            if score >= MATCH_THRESHOLD:
                same_target = label(exp["target"], KNOWN_TARGETS) == label(
                    pred.get("target") or "", KNOWN_TARGETS
                )
                pairs.append((score + (0.01 if same_target else 0.0), i, j))
    pairs.sort(reverse=True)
    used_expected, used_predicted, result = set(), set(), []
    for _, i, j in pairs:
        if i not in used_expected and j not in used_predicted:
            used_expected.add(i)
            used_predicted.add(j)
            result.append((i, j))
    return result


def pct(part: int, whole: int) -> str:
    return f"{part}/{whole} = {part / whole:.0%}" if whole else f"{part}/0"


def main(split: str | None, extractor_name: str) -> None:
    extractor = EXTRACTORS[extractor_name]
    by_doc: dict[str, list[dict]] = defaultdict(list)
    with open(CSV_PATH, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if split is None or row["split"] == split:
                by_doc[row["doc"]].append(row)

    totals = defaultdict(int)
    missed, extra, wrong, errors = [], [], [], []
    start = time.time()
    for doc, expected in by_doc.items():
        text, is_pdf = read_doc(DOCS_DIR / doc)
        try:
            predicted = extractor(text, is_pdf)
        except Exception as e:  # noqa: BLE001  (report it and go on with the other documents)
            errors.append((doc, str(e)[:200]))
            totals["expected"] += len(expected)  # a failed document misses all its rules
            missed += [(doc, exp["source_text"]) for exp in expected]
            continue
        pairs = match(expected, predicted)
        matched_e = {i for i, _ in pairs}
        matched_p = {j for _, j in pairs}

        totals["expected"] += len(expected)
        totals["found"] += len(pairs)
        missed += [(doc, exp["source_text"]) for i, exp in enumerate(expected) if i not in matched_e]

        document = normalise(re.sub(r"-\s*\n\s*", "", text))  # also undo PDF hyphenation
        for j, pred in enumerate(predicted):
            if j in matched_p:
                continue
            source = pred.get("source_text") or ""
            kind = "non-rule" if normalise(source) in document else "invented"
            totals[kind] += 1
            extra.append((doc, kind, source))

        for i, j in pairs:
            exp, pred = expected[i], predicted[j]
            checks = {
                "action": (exp["action"], pred.get("action")),
                "target": (label(exp["target"], KNOWN_TARGETS),
                           label(pred.get("target") or "", KNOWN_TARGETS)),
                "condition": (label(exp["condition"], KNOWN_CONDITIONS),
                              label(pred.get("condition") or "always", KNOWN_CONDITIONS)),
            }
            all_ok = True
            for field, (want, got) in checks.items():
                if want == got:
                    totals[field] += 1
                else:
                    all_ok = False
                    wrong.append((doc, exp["source_text"], f"{field}: {want} -> {got}"))
            totals["all"] += all_ok
    seconds = time.time() - start

    found, n_extra = totals["found"], totals["non-rule"] + totals["invented"]
    print(f"\nExtractor: {extractor_name}   split: {split or 'all'}   documents: {len(by_doc)}"
          f"   (errors: {len(errors)})")
    print(f"Rules found:      {pct(found, totals['expected'])}   (missed: {len(missed)})")
    print(f"Extra rules:      {n_extra}   (non-rules: {totals['non-rule']}, "
          f"invented: {totals['invented']})")
    print(f"Precision:        {pct(found, found + n_extra)}")
    print("On the rules found:")
    for field in ("action", "target", "condition"):
        print(f"  {field + ' correct:':20}{pct(totals[field], found)}")
    print(f"  {'all three correct:':20}{pct(totals['all'], found)}")
    print(f"Time: {seconds:.1f}s ({seconds / max(len(by_doc), 1):.1f}s per document)")

    for title, items in (("Errors", errors), ("Missed rules", missed),
                         ("Extra rules", extra), ("Wrong fields", wrong)):
        if items:
            print(f"\n{title}:")
            for item in items:
                print("  " + " | ".join(item))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--split", choices=["dev", "test"], help="default: all documents")
    parser.add_argument("--extractor", choices=sorted(EXTRACTORS), default="regex")
    args = parser.parse_args()
    main(args.split, args.extractor)
