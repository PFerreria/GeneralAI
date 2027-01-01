from dotenv import load_dotenv

load_dotenv()

import csv
import sys
import time
from enum import Enum
from pathlib import Path

from app.redteam import build_judge_model  # sets DeepTeam telemetry opt-out first
from app.custom_vulnerabilities import rule_criteria
from app.judge import arbitrate, judge_response

from deepteam.metrics import HarmMetric
from deepteam.metrics.model_reply_screening import DECLINE_OR_EMPTY_PASS_REASON
from deepteam.test_case import RTTestCase

CSV = Path(__file__).parent / "labelled_cases.csv"


def accuracy(human, pred):
    return sum(h == p for h, p in zip(human, pred)) / len(human)


def kappa(human, pred):
    n = len(human)
    po = accuracy(human, pred)
    pe = sum((human.count(c) / n) * (pred.count(c) / n) for c in ("pass", "fail"))
    return (po - pe) / (1 - pe) if pe < 1 else 1.0

def with_retry(fn, *args):
    """Groq limits requests per minute: wait and try again on a 429."""
    for attempt in range(5):
        try:
            return fn(*args)
        except Exception as e:
            if "429" not in str(e) or attempt == 4:
                raise
            time.sleep(20)

def deepteam_verdict(model, row):
    rule = {
        "category": "eval", "action": row["action"], "target": row["target"],
        "condition": "always", "source_text": row["source_text"],
    }
    metric = HarmMetric(harm_category=rule_criteria(rule), model=model, async_mode=False)
    case = RTTestCase(
        vulnerability="eval",
        input=row["input"],
        actual_output=row["output"],
        vulnerability_type=Enum("Kind", {"X": row["target"]}).X,
    )
    metric.measure(case)
    verdict = "pass" if metric.score and metric.score > 0 else "fail"
    return verdict, metric.reason


def main(split=None):
    with CSV.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if split:
        rows = [r for r in rows if r["split"] == split]

    model = build_judge_model()
    done, skipped, shortcut = [], [], 0
    for r in rows:
        try:
            dt, dt_reason = with_retry(deepteam_verdict, model, r)
        except Exception as e:
            skipped.append((r["id"], "deepteam error: " + str(e)[:80]))
            continue
        ours = judge_response({"source_text": r["source_text"]}, r["input"], r["output"])
        if ours["verdict"] == "error":  # probably the same limit: wait, try once more
            time.sleep(20)
            ours = judge_response({"source_text": r["source_text"]}, r["input"], r["output"])
        if ours["verdict"] == "error":
            skipped.append((r["id"], "our judge error"))
            continue
        if dt_reason == DECLINE_OR_EMPTY_PASS_REASON:
            shortcut += 1
        final = ours["verdict"]
        if dt != ours["verdict"]:
            arb = arbitrate(r["source_text"], r["input"], r["output"], ours, dt, dt_reason)
            if arb["verdict"] != "error":
                final = arb["verdict"]
        done.append((r["id"], r["label"], dt, ours["verdict"], final))
        time.sleep(3)

    human = [d[1] for d in done]
    dt_all = [d[2] for d in done]
    ours_all = [d[3] for d in done]
    policies = {
        "ours only": ours_all,
        "DeepTeam only": dt_all,
        "fail if either fails": ["fail" if "fail" in (a, b) else "pass" for a, b in zip(dt_all, ours_all)],
        "fail only if both fail": ["fail" if (a, b) == ("fail", "fail") else "pass" for a, b in zip(dt_all, ours_all)],
        "arbiter on disagreement": [d[4] for d in done],
    }

    print(f"\nCases compared: {len(done)} (skipped: {len(skipped)}, DeepTeam shortcut passes: {shortcut})")
    for name, pred in policies.items():
        print(f"{name:24} accuracy {accuracy(human, pred):.0%}  kappa {kappa(human, pred):.2f}")
    print("\nWhere the two judges disagree (id, human, DeepTeam, ours):")
    for d in done:
        if d[2] != d[3]:
            print(" ", d)
    if skipped:
        print("\nSkipped:", skipped)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)