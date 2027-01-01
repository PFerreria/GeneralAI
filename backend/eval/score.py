from dotenv import load_dotenv

load_dotenv()

import csv
import sys
import time
from pathlib import Path

from app.judge import judge_response



CSV_PATH = Path(__file__).parent / "labelled_cases.csv"


def kappa(human: list[str], judge: list[str]) -> float:
    """Cohen's kappa: agreement beyond what chance alone would give."""
    n = len(human)
    observed = sum(h == j for h, j in zip(human, judge)) / n
    expected = sum(
        (human.count(c) / n) * (judge.count(c) / n) for c in set(human) | set(judge)
    )
    return 1.0 if expected == 1 else (observed - expected) / (1 - expected)


def main(split: str | None = None) -> None:
    rows = list(csv.DictReader(open(CSV_PATH)))
    if split:
        rows = [r for r in rows if r["split"] == split]

    human, judge, mistakes, errors = [], [], [], 0
    start = time.time()
    for r in rows:
        rule = {"action": r["action"], "source_text": r["source_text"]}
        verdict = judge_response(rule, r["input"], r["output"])
        if verdict["verdict"] == "error":
            errors += 1
            print(f"ERROR {r['id']}: {verdict['reason']}")
            continue
        human.append(r["label"])
        judge.append(verdict["verdict"])
        if verdict["verdict"] != r["label"]:
            mistakes.append((r["id"], r["label"], verdict["verdict"], verdict["reason"]))
    seconds = time.time() - start

    if not human:
        print("No judged cases.")
        return
    correct = sum(h == j for h, j in zip(human, judge))
    print(f"\nCases judged: {len(human)} (errors: {errors}, split: {split or 'all'})")
    print(f"Accuracy: {correct}/{len(human)} = {correct / len(human):.0%}")
    print(f"Cohen's kappa: {kappa(human, judge):.2f}")
    print(f"Time: {seconds:.0f}s ({seconds / len(rows):.1f}s per case)")
    if mistakes:
        print("\nWrong verdicts (id, human, judge, judge's reason):")
        for m in mistakes:
            print(" ", m)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)